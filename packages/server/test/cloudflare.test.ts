/**
 * The same contract, satisfied by the Durable Object adapter.
 *
 * **This is the test that makes docs/17's portability claim measurable.** `api.test.ts` runs the
 * suite against `MemoryStore`; this runs the identical suite against `DurableObjectStore` and
 * `GameObject` — the real adapter code, including its storage layout and its compare-and-set. One
 * specification, two implementations. A Postgres store would be the third, and would add one file
 * here rather than changing anything.
 *
 * ## Why a fake runtime rather than `wrangler dev` or `vitest-pool-workers`
 *
 * Those run the real `workerd`, and for the *adapter's own* concerns — bindings resolving,
 * migrations applying, hibernation actually evicting — they are the right tool, and the live checks
 * in `scripts/` cover those. They are the wrong tool for this file, for two reasons:
 *
 *   - `@cloudflare/vitest-pool-workers` pins to particular Vitest versions. This workspace is on
 *     2.1.9 and 850-odd other tests depend on that, so taking the pin here would put a platform tool
 *     in the path of the whole suite.
 *   - The claim under test is *portability*, and checking it inside Cloudflare's own runner would be
 *     a strange way to prove code is not Cloudflare-shaped.
 *
 * ## The fake runs real SQLite
 *
 * `node:sqlite` is built into Node 22, so `FakeStorage` is a thin wrapper over an actual database
 * rather than a simulation of one. That is a stronger test than the hand-rolled key-value fake it
 * replaced: the object's SQL is genuinely parsed and executed, so a typo or a wrong `ORDER BY` fails
 * here instead of in production.
 *
 * It is also the portability claim, made concrete. The same statements run unchanged on stock
 * SQLite and on the Durable Object, which is most of the distance to running them on Postgres.
 */

import { createRequire } from 'node:module'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { GameObject } from '../src/cloudflare/game-object.js'
import { DurableObjectStore } from '../src/cloudflare/store.js'
import type {
  DurableObjectId,
  DurableObjectNamespace,
  DurableObjectStorage,
  DurableObjectStub,
  SqlStorage,
  WebSocketLike,
} from '../src/cloudflare/types.js'
import { PING_DELAY, deviceFrom } from '../src/push.js'
import type { PushService } from '../src/push.js'
import type { GameTail } from '../src/store.js'
import { describeStoreContract, subscription } from './contract.js'

/*
 * `node:sqlite` reached through `createRequire` rather than imported.
 *
 * Vite strips the `node:` prefix from builtins it knows and hands the rest to Node; it does not yet
 * know this one, so a static import resolves to a bare `sqlite` package that does not exist. Going
 * through `createRequire` asks Node directly and never involves the bundler. Types come from
 * `node-sqlite.d.ts` beside this file.
 */
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite')


/** Real SQLite, standing in for the object's embedded database. */
class FakeStorage implements DurableObjectStorage {
  private readonly db = new DatabaseSync(':memory:')

  readonly sql: SqlStorage = {
    exec: <T,>(query: string, ...bindings: unknown[]) => {
      const rows = this.db.prepare(query).all(...(bindings as never[])) as T[]
      return {
        toArray: () => rows,
        one: () => {
          if (rows.length !== 1) throw new Error(`expected one row, got ${rows.length}`)
          return rows[0]!
        },
      }
    },
  }

  /** What an alarm calls. The runtime calls the object, waking it if need be. */
  onAlarm: () => Promise<void> = async () => {}
  private timer: ReturnType<typeof setTimeout> | undefined

  /** One alarm at a time: a second takes the place of the first. */
  async setAlarm(time: number): Promise<void> {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.onAlarm(), time - Date.now())
  }
}

class FakeState {
  readonly storage = new FakeStorage()
  /** Sockets the object has accepted. The contract suite opens none; the push tests do. */
  private readonly sockets: WebSocketLike[] = []

  async blockConcurrencyWhile<T>(fn: () => Promise<T>): Promise<T> {
    return fn()
  }

  acceptWebSocket(ws: WebSocketLike): void {
    this.sockets.push(ws)
  }

  getWebSockets(): readonly WebSocketLike[] {
    return this.sockets
  }
}

/**
 * Objects addressed by name, created on first touch — which is how the real namespace behaves and
 * is why `create` in the adapter can treat a fresh id as a fresh object.
 */
class FakeNamespace implements DurableObjectNamespace {
  private readonly objects = new Map<string, GameObject>()

  constructor(private readonly push?: PushService) {}

  idFromName(name: string): DurableObjectId {
    return { toString: () => name }
  }

  get(id: DurableObjectId): DurableObjectStub {
    const name = id.toString()
    let object = this.objects.get(name)
    if (object === undefined) {
      const state = new FakeState()
      const made = new GameObject(state, {}, this.push)
      state.storage.onAlarm = () => made.alarm()
      object = made
      this.objects.set(name, object)
    }
    const target = object
    return { fetch: (request: Request) => target.fetch(request) }
  }
}

describeStoreContract('DurableObjectStore', (push) => new DurableObjectStore(new FakeNamespace(push)))

/**
 * Storage-layout concerns, which belong to this adapter rather than to the shared contract.
 *
 * These were written against the key-value layout, where journal keys were `j:` plus a zero-padded
 * index and dropping the padding put `j:10` before `j:2` — every game shuffled from the tenth
 * action, and none of the contract's three-entry cases could see it. Found by mutation testing.
 *
 * **They are kept even though `idx INTEGER PRIMARY KEY` cannot fail that way.** Ordering is the
 * property that actually matters — replay of a shuffled journal is a different game — and it should
 * be pinned regardless of which storage shape is underneath. That the bug they were written for is
 * now unrepresentable is the argument for the change, not for deleting its regression test.
 */
describe('GameObject storage layout', () => {
  it('keeps journal order past ten entries', async () => {
    const store = new DurableObjectStore(new FakeNamespace())
    const created = await store.create({}, ['red'])
    const token = created.seats[0]!.seatToken

    const written: string[] = []
    for (let i = 0; i < 25; i++) {
      const action = `action-${i}`
      written.push(action)
      const res = await store.append(created.gameId, token, i, action)
      expect(res.ok, `append ${i}`).toBe(true)
    }

    const tail = await store.read(created.gameId, 0)
    // Order is the whole point: replay of a shuffled journal is a different game.
    expect(tail?.entries).toEqual(written)
    expect(tail?.length).toBe(25)
  })

  it('reads the correct tail from a mid-journal offset past ten', async () => {
    const store = new DurableObjectStore(new FakeNamespace())
    const created = await store.create({}, ['red'])
    const token = created.seats[0]!.seatToken
    for (let i = 0; i < 15; i++) await store.append(created.gameId, token, i, `a${i}`)

    const tail = await store.read(created.gameId, 12)
    expect(tail?.entries).toEqual(['a12', 'a13', 'a14'])
  })
})

/**
 * Take-backs on a Durable Object (docs/17 section 7a). The `take_back` table arrived after games
 * were live, so the case that matters most is an object whose storage was written before it.
 */
describe('GameObject take-backs', () => {
  const RED = 'turn/lead(card="Aggression-4",faction="red",suit="Aggression")'
  const post = (path: string, body: unknown): Request =>
    new Request(`https://do${path}`, { method: 'POST', body: JSON.stringify(body) })

  it('gives a game stored before take-backs existed the table, empty, and takes back from it', async () => {
    const state = new FakeState()
    // The storage of a game already in play: the three tables as they were, red's one entry in it.
    state.storage.sql.exec('CREATE TABLE game (id INTEGER PRIMARY KEY CHECK (id = 1), options TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE seat (ord INTEGER PRIMARY KEY, faction TEXT NOT NULL, token TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE journal (idx INTEGER PRIMARY KEY, action TEXT NOT NULL)')
    state.storage.sql.exec('INSERT INTO game (id, options) VALUES (1, ?)', '{"seed":7}')
    state.storage.sql.exec('INSERT INTO seat (ord, faction, token) VALUES (0, ?, ?)', 'red', 'red-token')
    state.storage.sql.exec('INSERT INTO journal (idx, action) VALUES (0, ?)', RED)

    const object = new GameObject(state)
    const before = (await (await object.fetch(new Request('https://do/read?since=0'))).json()) as GameTail
    expect(before).toMatchObject({ entries: [RED], length: 1, takeBacks: 0, record: [] })

    const res = await object.fetch(post('/undo', { seatToken: 'red-token', expectedLength: 1, takeBacks: 0 }))
    expect(await res.json()).toEqual({ ok: true, length: 0, takeBacks: 1 })
    const after = (await (await object.fetch(new Request('https://do/read?since=0'))).json()) as GameTail
    expect(after).toMatchObject({ entries: [], length: 0, takeBacks: 1, record: [{ at: 0, entry: RED }] })
  })

  it('pushes the count with each append, and a take-back as the count alone', async () => {
    const state = new FakeState()
    const object = new GameObject(state)
    await object.fetch(post('/create', { options: {}, seats: [{ faction: 'red', seatToken: 'red-token' }] }))
    const sent: string[] = []
    state.acceptWebSocket({ send: (m: string) => sent.push(m), close: () => {} })

    await object.fetch(post('/append', { seatToken: 'red-token', expectedLength: 0, action: RED }))
    await object.fetch(post('/undo', { seatToken: 'red-token', expectedLength: 1, takeBacks: 0 }))
    expect(sent.map((m) => JSON.parse(m) as unknown)).toEqual([
      { from: 0, entries: [RED], takeBacks: 0 },
      { length: 0, takeBacks: 1 },
    ])
  })
})

/** Player names on a Durable Object (docs/17 section 7b): a table added while games are live. */
describe('GameObject player names', () => {
  const post = (path: string, body: unknown): Request =>
    new Request(`https://do${path}`, { method: 'POST', body: JSON.stringify(body) })
  const read = async (object: GameObject): Promise<GameTail> =>
    (await (await object.fetch(new Request('https://do/read?since=0'))).json()) as GameTail

  it('gives a game stored before names existed the table, empty, and names a seat in it', async () => {
    const state = new FakeState()
    // The storage of a game already in play, take-backs and all, without the names table.
    state.storage.sql.exec('CREATE TABLE game (id INTEGER PRIMARY KEY CHECK (id = 1), options TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE seat (ord INTEGER PRIMARY KEY, faction TEXT NOT NULL, token TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE journal (idx INTEGER PRIMARY KEY, action TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE take_back (ord INTEGER PRIMARY KEY, idx INTEGER NOT NULL, action TEXT NOT NULL)')
    state.storage.sql.exec('INSERT INTO game (id, options) VALUES (1, ?)', '{"seed":7}')
    state.storage.sql.exec('INSERT INTO seat (ord, faction, token) VALUES (0, ?, ?)', 'red', 'red-token')
    state.storage.sql.exec('INSERT INTO journal (idx, action) VALUES (0, ?)', 'x')

    const object = new GameObject(state)
    expect(await read(object)).toMatchObject({ entries: ['x'], names: {} })
    await object.fetch(post('/rename', { seatToken: 'red-token', name: 'Alex' }))
    // A second object over the same storage is the first one woken from hibernation.
    expect(await read(new GameObject(state))).toMatchObject({ entries: ['x'], takeBacks: 0, names: { red: 'Alex' } })
  })

  it('pushes a rename as the names alone, and nothing when it is refused', async () => {
    const state = new FakeState()
    const object = new GameObject(state)
    const seats = [
      { faction: 'red', seatToken: 'red-token' },
      { faction: 'blue', seatToken: 'blue-token' },
    ]
    await object.fetch(post('/create', { options: {}, seats, names: { blue: 'Sam' } }))
    const sent: string[] = []
    state.acceptWebSocket({ send: (m: string) => sent.push(m), close: () => {} })

    await object.fetch(post('/rename', { seatToken: 'red-token', name: 'Alex' }))
    await object.fetch(post('/rename', { seatToken: 'red-token', name: 'Sam' }))
    expect(sent.map((m) => JSON.parse(m) as unknown)).toEqual([{ names: { red: 'Alex', blue: 'Sam' } }])
  })
})

/** Turn notifications on a Durable Object (docs/17 section 7c): the alarm, and what it wakes to. */
describe('GameObject turn notifications', () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }))
  afterEach(() => void vi.useRealTimers())

  const RED = 'turn/lead(card="Aggression-4",faction="red",suit="Aggression")'
  const post = (path: string, body: unknown): Request =>
    new Request(`https://do${path}`, { method: 'POST', body: JSON.stringify(body) })
  const seats = [
    { faction: 'red', seatToken: 'red-token' },
    { faction: 'blue', seatToken: 'blue-token' },
  ]
  const device = deviceFrom(subscription('blue-phone'), 'https://arcs.test', 'game')
  const toBlue = { seatToken: 'red-token', expectedLength: 0, action: RED, next: 'blue' }

  function pushing(): { push: PushService; told: string[] } {
    const told: string[] = []
    const send = async (to: { endpoint: string }): Promise<boolean> => told.push(to.endpoint) > 0
    return { push: { key: 'public-key', send }, told }
  }

  it('gives a game stored before notifications existed the tables, and tells a seat in it', async () => {
    const state = new FakeState()
    // The storage of a game already in play, names and all, without the two new tables.
    state.storage.sql.exec('CREATE TABLE game (id INTEGER PRIMARY KEY CHECK (id = 1), options TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE seat (ord INTEGER PRIMARY KEY, faction TEXT NOT NULL, token TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE journal (idx INTEGER PRIMARY KEY, action TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE take_back (ord INTEGER PRIMARY KEY, idx INTEGER NOT NULL, action TEXT NOT NULL)')
    state.storage.sql.exec('CREATE TABLE seat_name (faction TEXT PRIMARY KEY, name TEXT NOT NULL)')
    state.storage.sql.exec('INSERT INTO game (id, options) VALUES (1, ?)', '{"seed":7}')
    seats.forEach((s, i) => {
      state.storage.sql.exec('INSERT INTO seat (ord, faction, token) VALUES (?, ?, ?)', i, s.faction, s.seatToken)
    })

    const { push, told } = pushing()
    const object = new GameObject(state, {}, push)
    await object.fetch(post('/notify', { seatToken: 'blue-token', device, on: true }))
    await object.fetch(post('/append', toBlue))
    // Evicted while it waited. The alarm wakes a new object over the same storage.
    state.storage.onAlarm = () => new GameObject(state, {}, push).alarm()
    await vi.advanceTimersByTimeAsync(PING_DELAY)
    expect(told).toEqual([device!.endpoint])
  })

  it('names the seat in the push only when its devices are about to be told', async () => {
    const state = new FakeState()
    const object = new GameObject(state, {}, pushing().push)
    await object.fetch(post('/create', { options: {}, seats }))
    const sent: string[] = []
    state.acceptWebSocket({ send: (m: string) => sent.push(m), close: () => {} })

    await object.fetch(post('/append', toBlue))
    await object.fetch(post('/notify', { seatToken: 'blue-token', device, on: true }))
    await object.fetch(post('/append', { ...toBlue, expectedLength: 1 }))
    expect(sent.map((m) => JSON.parse(m) as unknown)).toEqual([
      { from: 0, entries: [RED], takeBacks: 0 },
      { from: 1, entries: [RED], takeBacks: 0, ping: 'blue' },
    ])
  })

  it('names every seat about to be told, and no longer one that knows', async () => {
    const state = new FakeState()
    const object = new GameObject(state, {}, pushing().push)
    const three = [...seats, { faction: 'yellow', seatToken: 'yellow-token' }]
    await object.fetch(post('/create', { options: {}, seats: three }))
    for (const seatToken of ['blue-token', 'yellow-token']) await object.fetch(post('/notify', { seatToken, device, on: true }))
    const sent: string[] = []
    state.acceptWebSocket({ send: (m: string) => sent.push(m), close: () => {} })
    const append = (expectedLength: number): Promise<Response> =>
      object.fetch(post('/append', { ...toBlue, expectedLength, next: ['blue', 'yellow'] }))

    await append(0)
    await object.fetch(post('/seen', { seatToken: 'blue-token' }))
    await append(1)
    await object.fetch(post('/seen', { seatToken: 'yellow-token' }))
    await append(2)
    expect(sent.map((m) => (JSON.parse(m) as { ping?: unknown }).ping)).toEqual([['blue', 'yellow'], 'yellow', undefined])
  })

  it('waits out the rest of the delay when an earlier alarm goes off in it', async () => {
    const state = new FakeState()
    const { push, told } = pushing()
    const object = new GameObject(state, {}, push)
    state.storage.onAlarm = () => object.alarm()
    await object.fetch(post('/create', { options: {}, seats }))
    await object.fetch(post('/notify', { seatToken: 'blue-token', device, on: true }))
    await object.fetch(post('/append', toBlue))
    await object.alarm()
    expect(told).toEqual([])
    await vi.advanceTimersByTimeAsync(PING_DELAY)
    expect(told).toEqual([device!.endpoint])
  })
})
