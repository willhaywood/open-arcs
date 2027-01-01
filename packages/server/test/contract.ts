/**
 * The endpoint contract — what *any* `GameStore` implementation has to satisfy.
 *
 * docs/17 section 4b rule 2: both platforms serve exactly these routes with exactly these
 * semantics, so the client cannot tell what is behind it. That is a claim about more than one
 * implementation, so this file is a **suite parameterised by store** rather than a test of a
 * backend — and it is run twice, against `MemoryStore` and against the Durable Object adapter.
 *
 * A Postgres store should pass it unchanged. If it ever does not, the pivot described in docs/17 has
 * quietly become a rewrite, and this is where that would show up.
 *
 * Every case goes through `handle`; nothing touches a store directly. The compare-and-set cases are
 * the ones that matter, and everything else is plumbing.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { DEVICES_MAX, PING_DELAY, handle } from '../src/index.js'
import type { CreatedGame, Device, GameStore, PushService } from '../src/index.js'

const BASE = 'https://arcs.test'

const post = (path: string, body: unknown): Request =>
  new Request(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })

const get = (path: string): Request => new Request(`${BASE}${path}`)

/**
 * A store is made fresh per test, so the suite can be run against any implementation. `push` is
 * where it sends notifications, and without one it sends none.
 */
export type MakeStore = (push?: PushService) => GameStore

/** A push service that keeps what it was sent, and knows which devices are no more. */
class FakePush implements PushService {
  readonly key = 'public-key'
  readonly sent: { readonly to: string; readonly message: string }[] = []
  readonly gone = new Set<string>()

  async send(device: Device, message: string): Promise<boolean> {
    this.sent.push({ to: device.endpoint, message })
    return !this.gone.has(device.endpoint)
  }

  /** Who has been told since the last look. */
  told(): string[] {
    return this.sent.splice(0).map((s) => s.to.replace('https://fcm.googleapis.com/fcm/send/', ''))
  }
}

/** A `PushSubscription` as a browser writes it. The keys are the right length and nothing more. */
export const subscription = (name: string): unknown => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  expirationTime: null,
  keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
})

export function describeStoreContract(label: string, makeStore: MakeStore): void {
  /** A game with three seats, in a fresh store. */
  async function seeded(): Promise<{ store: GameStore; game: CreatedGame }> {
    const store = makeStore()
    const res = await handle(
      post('/games', { options: { board: 'Board3MixUp', seed: 7 }, factions: ['red', 'yellow', 'blue'] }),
      store,
    )
    expect(res.status).toBe(201)
    return { store, game: (await res.json()) as CreatedGame }
  }

describe(label, () => {
  describe('POST /games', () => {
    it('mints a game and one secret seat per faction', async () => {
      const { game } = await seeded()
      expect(game.gameId).toBeTruthy()
      expect(game.seats.map((s) => s.faction)).toEqual(['red', 'yellow', 'blue'])
      // The token is the credential (docs/17 section 3), so seats must not share one.
      expect(new Set(game.seats.map((s) => s.seatToken)).size).toBe(3)
    })

    it('rejects a request with no factions', async () => {
      const store = makeStore()
      expect((await handle(post('/games', { options: {} }), store)).status).toBe(400)
      expect((await handle(post('/games', { options: {}, factions: [] }), store)).status).toBe(400)
    })
  })

  describe('GET /games/:id', () => {
    it('returns the options it was given, verbatim and uninspected', async () => {
      // The server never runs the engine, so `options` is opaque JSON it stores and hands back.
      const { store, game } = await seeded()
      const body = (await (await handle(get(`/games/${game.gameId}`), store)).json()) as {
        options: unknown
        entries: string[]
        length: number
      }
      expect(body.options).toEqual({ board: 'Board3MixUp', seed: 7 })
      expect(body.entries).toEqual([])
      expect(body.length).toBe(0)
    })

    it('returns only the tail from ?since=N, which is what makes polling cheap', async () => {
      const { store, game } = await seeded()
      const token = game.seats[0]!.seatToken
      for (let i = 0; i < 3; i++) {
        await handle(
          post(`/games/${game.gameId}/actions`, { seatToken: token, expectedLength: i, action: `a${i}` }),
          store,
        )
      }
      const body = (await (await handle(get(`/games/${game.gameId}?since=2`), store)).json()) as {
        entries: string[]
        length: number
      }
      // The usual poll returns nothing at all; `length` is what the caller needs either way.
      expect(body.entries).toEqual(['a2'])
      expect(body.length).toBe(3)
    })

    it('tells a seat which faction it is, and tells a spectator nothing', async () => {
      /*
       * The client cannot answer this for itself — a seat token is opaque — so without it a player
       * who follows their link has no way to know which of the four they are, which hand to show, or
       * which actions are theirs. Carried on the tail rather than as a fourth endpoint so joining
       * stays one round trip, and so Postgres can answer it in the same query.
       */
      const { store, game } = await seeded()
      const yellow = game.seats[1]!
      expect(yellow.faction).toBe('yellow')

      const seated = await handle(
        new Request(`${BASE}/games/${game.gameId}?since=0`, {
          headers: { 'x-seat-token': yellow.seatToken },
        }),
        store,
      )
      expect(((await seated.json()) as { yourFaction?: string }).yourFaction).toBe('yellow')

      // No token: a spectator read, which is a supported case rather than a failure.
      const watching = await handle(get(`/games/${game.gameId}`), store)
      expect(((await watching.json()) as { yourFaction?: string }).yourFaction).toBeUndefined()

      /*
       * A wrong token reads as a spectator rather than 403. A 403 would confirm to a guesser that
       * the game exists, and there is nothing to protect: the journal is the same for everyone.
       */
      const wrong = await handle(
        new Request(`${BASE}/games/${game.gameId}?since=0`, {
          headers: { 'x-seat-token': 'not-a-real-token' },
        }),
        store,
      )
      expect(wrong.status).toBe(200)
      expect(((await wrong.json()) as { yourFaction?: string }).yourFaction).toBeUndefined()
    })

    it('404s an unknown game rather than inventing an empty one', async () => {
      const store = makeStore()
      expect((await handle(get('/games/nope'), store)).status).toBe(404)
    })
  })

  describe('POST /games/:id/actions — the compare-and-set', () => {
    it('appends when the expected length matches', async () => {
      const { store, game } = await seeded()
      const res = await handle(
        post(`/games/${game.gameId}/actions`, {
          seatToken: game.seats[0]!.seatToken,
          expectedLength: 0,
          action: 'turn/lead(card="X")',
        }),
        store,
      )
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, length: 1 })
    })

    it('makes a double-tap a no-op rather than a duplicated action', async () => {
      /*
       * The reason `expectedLength` exists. The same request sent twice — a retried fetch, an
       * impatient click — must not append twice, because the journal *is* the game and a duplicated
       * action is a corrupted one.
       */
      const { store, game } = await seeded()
      const body = {
        seatToken: game.seats[0]!.seatToken,
        expectedLength: 0,
        action: 'turn/lead(card="X")',
      }
      expect((await handle(post(`/games/${game.gameId}/actions`, body), store)).status).toBe(200)

      const second = await handle(post(`/games/${game.gameId}/actions`, body), store)
      expect(second.status).toBe(409)
      expect(await second.json()).toEqual({ error: 'conflict', length: 1 })

      const tail = (await (await handle(get(`/games/${game.gameId}`), store)).json()) as {
        entries: string[]
      }
      expect(tail.entries).toEqual(['turn/lead(card="X")'])
    })

    it('tells a loser of a race where to resume', async () => {
      // 409 carries the current length so the caller re-reads from there instead of guessing.
      const { store, game } = await seeded()
      await handle(
        post(`/games/${game.gameId}/actions`, {
          seatToken: game.seats[0]!.seatToken,
          expectedLength: 0,
          action: 'first',
        }),
        store,
      )
      const stale = await handle(
        post(`/games/${game.gameId}/actions`, {
          seatToken: game.seats[1]!.seatToken,
          expectedLength: 0,
          action: 'second',
        }),
        store,
      )
      expect(stale.status).toBe(409)
      expect(((await stale.json()) as { length: number }).length).toBe(1)
    })

    it('refuses a seat token from another game', async () => {
      const a = await seeded()
      const b = await seeded()
      const res = await handle(
        post(`/games/${a.game.gameId}/actions`, {
          seatToken: b.game.seats[0]!.seatToken,
          expectedLength: 0,
          action: 'x',
        }),
        a.store,
      )
      expect(res.status).toBe(403)
    })

    it('refuses an action that says it was taken by a different faction', async () => {
      /*
       * The identity check, and the distinction from the test below is the whole design: reading
       * `faction=` off an encoded action says *who*, which needs no rules; deciding whether it is
       * their turn says *when*, which needs the engine. Only the first is done here.
       */
      const { store, game } = await seeded()
      const red = game.seats[0]!
      expect(red.faction).toBe('red')

      const forged = await handle(
        post(`/games/${game.gameId}/actions`, {
          seatToken: red.seatToken,
          expectedLength: 0,
          action: 'turn/lead(card="Aggression-4",faction="blue",suit="Aggression")',
        }),
        store,
      )
      expect(forged.status).toBe(403)

      // Nothing landed, so a rejected forgery cannot desync anyone by consuming a length.
      const tail = await handle(get(`/games/${game.gameId}`), store)
      expect(((await tail.json()) as { length: number }).length).toBe(0)

      // The same action from the seat it actually belongs to goes through.
      const honest = await handle(
        post(`/games/${game.gameId}/actions`, {
          seatToken: game.seats[2]!.seatToken, // blue
          expectedLength: 0,
          action: 'turn/lead(card="Aggression-4",faction="blue",suit="Aggression")',
        }),
        store,
      )
      expect(honest.status).toBe(200)
    })

    it('stores an action with no readable faction, because it holds opaque strings', async () => {
      /*
       * The identity check is silent rather than strict when it cannot tell. Refusing here would
       * couple the server to the engine's encoding — rule 4 in reverse — and buys nothing: the
       * engine routes on `faction`, so an action without one does not replay as a legal move for
       * anybody.
       */
      const { store, game } = await seeded()
      const res = await handle(
        post(`/games/${game.gameId}/actions`, {
          seatToken: game.seats[0]!.seatToken,
          expectedLength: 0,
          action: 'an opaque string',
        }),
        store,
      )
      expect(res.status).toBe(200)
    })

    it('does NOT check whose turn it is — that would mean running the engine', async () => {
      /*
       * Deliberate, and stated here so nobody "fixes" it. The server stores strings; turns are
       * strictly sequential, so a client cannot produce a legal action out of turn, and an illegal one
       * fails on every client's replay rather than corrupting the journal. Checking turn order here
       * would put a second copy of the rules in the server and end its portability.
       *
       * Note the action below carries no faction, so the identity check above stays out of it. The
       * two are independent: this one is about *when*, that one about *who*.
       */
      const { store, game } = await seeded()
      const outOfTurn = await handle(
        post(`/games/${game.gameId}/actions`, {
          seatToken: game.seats[2]!.seatToken,
          expectedLength: 0,
          action: 'blue acts first',
        }),
        store,
      )
      expect(outOfTurn.status).toBe(200)
    })

    it('rejects a malformed body rather than storing nonsense', async () => {
      const { store, game } = await seeded()
      const cases = [
        { expectedLength: 0, action: 'x' }, // no seat
        { seatToken: game.seats[0]!.seatToken, action: 'x' }, // no expectedLength
        { seatToken: game.seats[0]!.seatToken, expectedLength: 0 }, // no action
        { seatToken: game.seats[0]!.seatToken, expectedLength: -1, action: 'x' },
      ]
      for (const body of cases) {
        expect((await handle(post(`/games/${game.gameId}/actions`, body), store)).status).toBe(400)
      }
    })
  })

  /*
   * docs/17 section 7a. The server's part is small on purpose: the seat's own last entry, at the
   * length and take-back count the caller states. Whether the action was fair to take back is the
   * clients' call, from the record.
   */
  describe('POST /games/:id/undo — taking back your own last action', () => {
    const RED = 'turn/lead(card="Aggression-4",faction="red",suit="Aggression")'
    const BLUE = 'turn/lead(card="Construction-3",faction="blue",suit="Construction")'

    type Tail = { entries: string[]; length: number; takeBacks: number; record?: { at: number; entry: string }[] }
    const tailOf = async (store: GameStore, gameId: string, since = 0): Promise<Tail> =>
      (await (await handle(get(`/games/${gameId}?since=${since}`), store)).json()) as Tail

    /** A game where red has made the one entry. */
    async function redActed(): Promise<{ store: GameStore; game: CreatedGame; red: string; blue: string }> {
      const { store, game } = await seeded()
      const red = game.seats[0]!.seatToken
      const blue = game.seats[2]!.seatToken
      const res = await handle(post(`/games/${game.gameId}/actions`, { seatToken: red, expectedLength: 0, action: RED }), store)
      expect(res.status).toBe(200)
      return { store, game, red, blue }
    }

    it('reads no take-backs on a game that has had none', async () => {
      const { store, game } = await seeded()
      const tail = await tailOf(store, game.gameId)
      expect(tail.takeBacks).toBe(0)
      expect(tail.record).toEqual([])
    })

    it("removes the seat's own last entry and records it", async () => {
      const { store, game, red } = await redActed()
      const res = await handle(post(`/games/${game.gameId}/undo`, { seatToken: red, expectedLength: 1, takeBacks: 0 }), store)
      expect(res.status).toBe(200)
      expect(await res.json()).toEqual({ ok: true, length: 0, takeBacks: 1 })

      const tail = await tailOf(store, game.gameId)
      expect(tail.entries).toEqual([])
      expect(tail.takeBacks).toBe(1)
      expect(tail.record).toEqual([{ at: 0, entry: RED }])
    })

    it('counts on every read, and sends the record only from the start', async () => {
      const { store, game, red } = await redActed()
      await handle(post(`/games/${game.gameId}/actions`, { seatToken: red, expectedLength: 1, action: RED }), store)
      await handle(post(`/games/${game.gameId}/undo`, { seatToken: red, expectedLength: 2, takeBacks: 0 }), store)
      const poll = await tailOf(store, game.gameId, 1)
      expect(poll.takeBacks).toBe(1)
      expect(poll.record).toBeUndefined()
      expect((await tailOf(store, game.gameId)).record).toEqual([{ at: 1, entry: RED }])
    })

    it("refuses another seat's entry, one with no actor, and an empty journal", async () => {
      const { store, game, blue } = await redActed()
      const theirs = await handle(post(`/games/${game.gameId}/undo`, { seatToken: blue, expectedLength: 1, takeBacks: 0 }), store)
      expect(theirs.status).toBe(403)

      const anon = await seeded()
      const seat = anon.game.seats[0]!.seatToken
      await handle(post(`/games/${anon.game.gameId}/actions`, { seatToken: seat, expectedLength: 0, action: 'x' }), anon.store)
      const nobody = await handle(post(`/games/${anon.game.gameId}/undo`, { seatToken: seat, expectedLength: 1, takeBacks: 0 }), anon.store)
      expect(nobody.status).toBe(403)

      const empty = await seeded()
      const none = await handle(
        post(`/games/${empty.game.gameId}/undo`, { seatToken: empty.game.seats[0]!.seatToken, expectedLength: 0, takeBacks: 0 }),
        empty.store,
      )
      expect(none.status).toBe(403)

      // Nothing was removed and nothing recorded.
      expect((await tailOf(store, game.gameId)).entries).toEqual([RED])
      expect((await tailOf(store, game.gameId)).takeBacks).toBe(0)
    })

    it('refuses a stale length or a stale take-back count, as an append is refused', async () => {
      const { store, game, red } = await redActed()
      const stale = await handle(post(`/games/${game.gameId}/undo`, { seatToken: red, expectedLength: 0, takeBacks: 0 }), store)
      expect(stale.status).toBe(409)
      expect(await stale.json()).toEqual({ error: 'conflict', length: 1 })
      const missed = await handle(post(`/games/${game.gameId}/undo`, { seatToken: red, expectedLength: 1, takeBacks: 3 }), store)
      expect(missed.status).toBe(409)
      expect((await tailOf(store, game.gameId)).entries).toEqual([RED])
    })

    it('refuses an append that missed a take-back, and one from a page older than take-backs', async () => {
      /*
       * The case the count exists for: an undo and a new action leave the length where it was, so
       * a client that missed the undo would append to a journal it has wrong. A page loaded before
       * take-backs sends no count at all, which reads as none seen.
       */
      const { store, game, red, blue } = await redActed()
      await handle(post(`/games/${game.gameId}/undo`, { seatToken: red, expectedLength: 1, takeBacks: 0 }), store)
      await handle(post(`/games/${game.gameId}/actions`, { seatToken: red, expectedLength: 0, action: RED, takeBacks: 1 }), store)

      const old = await handle(post(`/games/${game.gameId}/actions`, { seatToken: blue, expectedLength: 1, action: BLUE }), store)
      expect(old.status).toBe(409)
      const missed = await handle(
        post(`/games/${game.gameId}/actions`, { seatToken: blue, expectedLength: 1, action: BLUE, takeBacks: 0 }),
        store,
      )
      expect(missed.status).toBe(409)
      const current = await handle(
        post(`/games/${game.gameId}/actions`, { seatToken: blue, expectedLength: 1, action: BLUE, takeBacks: 1 }),
        store,
      )
      expect(current.status).toBe(200)
      expect((await tailOf(store, game.gameId)).entries).toEqual([RED, BLUE])
    })

    it('rejects a malformed body, a bad seat and an unknown game', async () => {
      const { store, game, red } = await redActed()
      for (const body of [{}, { seatToken: red, expectedLength: 1 }, { seatToken: red, expectedLength: -1, takeBacks: 0 }]) {
        expect((await handle(post(`/games/${game.gameId}/undo`, body), store)).status).toBe(400)
      }
      const forged = { seatToken: 'nope', expectedLength: 1, takeBacks: 0 }
      expect((await handle(post(`/games/${game.gameId}/undo`, forged), store)).status).toBe(403)
      const lost = { seatToken: red, expectedLength: 0, takeBacks: 0 }
      expect((await handle(post('/games/nope/undo', lost), store)).status).toBe(404)
      const badCount = { seatToken: red, expectedLength: 1, action: RED, takeBacks: 'one' }
      expect((await handle(post(`/games/${game.gameId}/actions`, badCount), store)).status).toBe(400)
    })
  })

  /*
   * docs/17 section 7b. A name is a seat's own to set, at any point in the game, and never reaches
   * the journal or the options.
   */
  describe('player names', () => {
    const SEATS = { options: { board: 'Board3MixUp', seed: 7 }, factions: ['red', 'yellow', 'blue'] }
    const namesOf = async (store: GameStore, gameId: string, since = 0): Promise<unknown> =>
      ((await (await handle(get(`/games/${gameId}?since=${since}`), store)).json()) as { names: unknown }).names
    const rename = (store: GameStore, game: CreatedGame, seat: number, name: unknown): Promise<Response> =>
      handle(post(`/games/${game.gameId}/name`, { seatToken: game.seats[seat]!.seatToken, name }), store)

    it('has none on a game created without them', async () => {
      const { store, game } = await seeded()
      expect(await namesOf(store, game.gameId)).toEqual({})
    })

    it("keeps the creator's names, cleaned, and leaves the options as they were sent", async () => {
      const store = makeStore()
      const res = await handle(post('/games', { ...SEATS, names: { red: '  Alex   P ', blue: 'Sam', yellow: ' ' } }), store)
      expect(res.status).toBe(201)
      const game = (await res.json()) as CreatedGame
      expect(await namesOf(store, game.gameId)).toEqual({ red: 'Alex P', blue: 'Sam' })
      const tail = (await (await handle(get(`/games/${game.gameId}`), store)).json()) as { options: unknown }
      expect(tail.options).toEqual(SEATS.options)
    })

    it('refuses to create a game with names that are not names for its seats', async () => {
      const store = makeStore()
      const bad = [
        ['red'],
        'Alex',
        { green: 'Alex' }, // not a seat of this game
        { red: 7 },
        { red: 'x'.repeat(17) },
        { red: 'Sam', blue: 'sam' }, // two seats, one name
        { red: 'Yellow' }, // another seat's color
      ]
      for (const names of bad) {
        expect((await handle(post('/games', { ...SEATS, names }), store)).status, JSON.stringify(names)).toBe(400)
      }
    })

    it('lets a seat set, change and clear its own name, and tells every read', async () => {
      const { store, game } = await seeded()
      const set = await rename(store, game, 0, ' Alex ')
      expect(set.status).toBe(200)
      expect(await set.json()).toEqual({ ok: true, names: { red: 'Alex' } })
      await rename(store, game, 2, 'Sam')
      expect(await (await rename(store, game, 0, 'Alexis')).json()).toEqual({ ok: true, names: { red: 'Alexis', blue: 'Sam' } })
      // A poll carries them, not only the read from the start.
      expect(await namesOf(store, game.gameId, 5)).toEqual({ red: 'Alexis', blue: 'Sam' })
      expect(await (await rename(store, game, 0, '')).json()).toEqual({ ok: true, names: { blue: 'Sam' } })
      expect(await namesOf(store, game.gameId)).toEqual({ blue: 'Sam' })
    })

    it("refuses a name another seat has, whoever set it, and another seat's color", async () => {
      const store = makeStore()
      const game = (await (await handle(post('/games', { ...SEATS, names: { red: 'Alex' } }), store)).json()) as CreatedGame
      expect((await rename(store, game, 1, 'ALEX')).status).toBe(409)
      expect((await rename(store, game, 1, 'Blue')).status).toBe(409)
      // Its own name again, or its own color, is nobody else's.
      expect((await rename(store, game, 0, 'alex')).status).toBe(200)
      expect((await rename(store, game, 1, 'Yellow')).status).toBe(200)
      expect(await namesOf(store, game.gameId)).toEqual({ red: 'alex', yellow: 'Yellow' })
    })

    it('refuses an offensive name, on creating a game and from a seat', async () => {
      const { store, game } = await seeded()
      const res = await handle(post('/games', { ...SEATS, names: { red: 'Alex', blue: 'sh1t' } }), store)
      expect(res.status).toBe(422)
      // The seat, because the creator typed several.
      expect(await res.json()).toEqual({ error: "The name for blue isn't allowed" })

      await rename(store, game, 0, 'Alex')
      // Checked as it would be shown, so an invisible character does not hide it.
      for (const name of ['sh1t', 's\u200bhit']) expect((await rename(store, game, 0, name)).status, name).toBe(422)
      expect(await namesOf(store, game.gameId)).toEqual({ red: 'Alex' })
    })

    it('counts a name in characters, and drops the invisible ones', async () => {
      const { store, game } = await seeded()
      expect((await rename(store, game, 0, '🚀'.repeat(16))).status).toBe(200)
      expect((await rename(store, game, 0, '🚀'.repeat(17))).status).toBe(400)
      // U+202E turns the rest of the line back to front; U+200B is a space nobody can see.
      expect(await (await rename(store, game, 0, 'A\u202Ele\u200Bx\n B')).json()).toEqual({ ok: true, names: { red: 'Alex B' } })
    })

    it('does not touch the journal or the take-back count', async () => {
      const { store, game } = await seeded()
      await rename(store, game, 0, 'Alex')
      const res = await handle(
        post(`/games/${game.gameId}/actions`, { seatToken: game.seats[0]!.seatToken, expectedLength: 0, action: 'x' }),
        store,
      )
      expect(res.status).toBe(200)
    })

    it('rejects a malformed body, a bad seat and an unknown game', async () => {
      const { store, game } = await seeded()
      expect((await rename(store, game, 0, 7)).status).toBe(400)
      expect((await handle(post(`/games/${game.gameId}/name`, { name: 'Alex' }), store)).status).toBe(400)
      expect((await handle(post(`/games/${game.gameId}/name`, { seatToken: 'nope', name: 'Alex' }), store)).status).toBe(403)
      expect((await handle(post('/games/nope/name', { seatToken: 'nope', name: 'Alex' }), store)).status).toBe(404)
    })
  })

  /*
   * docs/17 section 7c. The client says whose turn it is, and the server waits before it tells
   * them. Time is the test's own: only the timers and the clock are faked, so requests still run.
   */
  describe('turn notifications', () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] }))
    afterEach(() => void vi.useRealTimers())

    interface Table {
      readonly push: FakePush
      readonly send: (path: string, body: unknown) => Promise<Response>
      /** `seat` acts, saying the game now asks `next`. */
      readonly act: (seat: string, next?: string | readonly string[]) => Promise<void>
      readonly undo: (seat: string) => Promise<void>
      readonly notify: (seat: string, device: string, on?: boolean) => Promise<Response>
      readonly token: (seat: string) => string
    }

    /** Three seats, and the two that are not acting each with a device. */
    async function table(): Promise<Table> {
      const push = new FakePush()
      const store = makeStore(push)
      const created = await handle(post('/games', { options: {}, factions: ['red', 'yellow', 'blue'] }), store)
      const game = (await created.json()) as CreatedGame
      const token = (seat: string): string => game.seats.find((s) => s.faction === seat)!.seatToken
      const send = (path: string, body: unknown): Promise<Response> =>
        handle(post(`/games/${game.gameId}${path}`, body), store)
      let length = 0
      let takeBacks = 0
      const at: Table = {
        push,
        send,
        token,
        act: async (seat, next) => {
          const action = `turn/move(faction="${seat}")`
          const res = await send('/actions', { seatToken: token(seat), expectedLength: length, action, takeBacks, next })
          expect(res.status).toBe(200)
          length++
        },
        undo: async (seat) => {
          const res = await send('/undo', { seatToken: token(seat), expectedLength: length, takeBacks })
          expect(res.status).toBe(200)
          length--
          takeBacks++
        },
        notify: (seat, device, on = true) =>
          send('/notify', { seatToken: token(seat), device: subscription(device), on }),
      }
      expect((await at.notify('blue', 'blue-phone')).status).toBe(200)
      expect((await at.notify('yellow', 'yellow-phone')).status).toBe(200)
      return at
    }

    const wait = (ms = PING_DELAY): Promise<unknown> => vi.advanceTimersByTimeAsync(ms)

    it('tells the seat the game now asks, once, and only after the delay', async () => {
      const { push, act } = await table()
      await act('red', 'blue')
      await wait(PING_DELAY - 1)
      expect(push.told()).toEqual([])
      await wait(1)
      expect(push.told()).toEqual(['blue-phone'])
      await wait(PING_DELAY * 10)
      expect(push.told()).toEqual([])
    })

    it('says whose turn it is, and opens the game with no seat token in the link', async () => {
      const { push, act, send, token } = await table()
      await act('red', 'yellow')
      await wait()
      await send('/name', { seatToken: token('yellow'), name: 'Alex' })
      await act('yellow', 'red')
      await act('red', 'yellow')
      await wait()
      const [color, name] = push.sent.map(({ message }) => JSON.parse(message) as { notification: Record<string, unknown> })
      expect(color!.notification['body']).toBe('Yellow, the table is waiting for you.')
      expect(name!.notification['body']).toBe('Alex, the table is waiting for you.')
      expect(name!.notification['navigate']).toMatch(/^https:\/\/arcs\.test\/#\/g\/[\w-]+$/)
      for (const { message } of push.sent) expect(message).not.toContain(token('yellow'))
    })

    it('tells nobody while the same seat goes on acting, or when the page did not say', async () => {
      const { push, act } = await table()
      await act('blue', 'blue')
      await wait()
      expect(push.told()).toEqual([])
      await act('red')
      await wait()
      expect(push.told()).toEqual([])
    })

    it('tells nobody for a seat with no device, or a seat that is not in the game', async () => {
      const { push, act } = await table()
      await act('blue', 'red')
      await wait()
      await act('red', 'green')
      await wait()
      expect(push.told()).toEqual([])
    })

    it('tells only the last seat asked when play moves on inside the delay', async () => {
      const { push, act } = await table()
      await act('red', 'blue')
      await wait(PING_DELAY / 2)
      await act('blue', 'yellow')
      // Blue's delay is up here, and yellow's is not.
      await wait(PING_DELAY / 2)
      expect(push.told()).toEqual([])
      await wait(PING_DELAY / 2)
      expect(push.told()).toEqual(['yellow-phone'])
    })

    it('tells nobody when the move is taken back inside the delay', async () => {
      const { push, act, undo } = await table()
      await act('red', 'blue')
      await undo('red')
      await wait()
      expect(push.told()).toEqual([])
    })

    it('tells every seat asked at once, each of them once as the others answer', async () => {
      const { push, act } = await table()
      await act('red', ['yellow', 'blue'])
      await wait(PING_DELAY / 2)
      // Red is asked as well, and answers. The two are still waited on, from when they were asked.
      await act('red', ['yellow', 'blue'])
      await wait(PING_DELAY / 2)
      expect(push.told().sort()).toEqual(['blue-phone', 'yellow-phone'])
      await act('yellow', 'blue')
      await wait()
      expect(push.told()).toEqual([])
      // Blue's answer ends it, so the next question is news to both.
      await act('blue', ['yellow', 'red'])
      await wait()
      expect(push.told()).toEqual(['yellow-phone'])
    })

    it('tells a seat asked later than the others when its own delay is up', async () => {
      const { push, act } = await table()
      await act('red', 'blue')
      await wait(PING_DELAY / 2)
      await act('red', ['blue', 'yellow'])
      await wait(PING_DELAY / 2)
      expect(push.told()).toEqual(['blue-phone'])
      await wait(PING_DELAY / 2)
      expect(push.told()).toEqual(['yellow-phone'])
    })

    it('leaves out of several the one that answered, and the one that is looking', async () => {
      const { push, act, send, token } = await table()
      await act('red', ['yellow', 'blue'])
      await act('yellow', ['red', 'blue'])
      await wait()
      expect(push.told()).toEqual(['blue-phone'])

      await act('blue', ['yellow', 'red'])
      await send('/seen', { seatToken: token('yellow') })
      // Nor is it told as another of them answers.
      await act('red', 'yellow')
      await wait()
      expect(push.told()).toEqual([])
    })

    it('tells nobody when the seat says it is looking, and only that seat can say so', async () => {
      const { push, act, send, token } = await table()
      await act('red', 'blue')
      expect((await send('/seen', { seatToken: token('yellow') })).status).toBe(200)
      await wait()
      expect(push.told()).toEqual(['blue-phone'])

      await act('blue', 'yellow')
      expect((await send('/seen', { seatToken: token('yellow') })).status).toBe(200)
      await wait()
      expect(push.told()).toEqual([])
    })

    it('tells every device of the seat, one asked for twice only once, and a removed one not at all', async () => {
      const { push, act, notify } = await table()
      await notify('blue', 'blue-laptop')
      await notify('blue', 'blue-phone')
      await act('red', 'blue')
      await wait()
      expect(push.told().sort()).toEqual(['blue-laptop', 'blue-phone'])

      expect((await notify('blue', 'blue-phone', false)).status).toBe(200)
      await act('blue', 'red')
      await act('red', 'blue')
      await wait()
      expect(push.told()).toEqual(['blue-laptop'])
    })

    it('keeps the newest devices of a seat that has too many', async () => {
      const { push, act, notify } = await table()
      for (let i = 0; i < DEVICES_MAX; i++) await notify('blue', `blue-${i}`)
      await act('red', 'blue')
      await wait()
      expect(push.told()).toEqual(Array.from({ length: DEVICES_MAX }, (_, i) => `blue-${i}`))
    })

    it('forgets a device its push service says is gone', async () => {
      const { push, act } = await table()
      push.gone.add('https://fcm.googleapis.com/fcm/send/blue-phone')
      await act('red', 'blue')
      await wait()
      expect(push.told()).toEqual(['blue-phone'])
      await act('blue', 'red')
      await act('red', 'blue')
      await wait()
      expect(push.told()).toEqual([])
    })

    it('gives a browser the key on a read from the start, and only if it sends', async () => {
      const keyOf = async (store: GameStore, since: number): Promise<unknown> => {
        const game = (await (await handle(post('/games', { options: {}, factions: ['red'] }), store)).json()) as CreatedGame
        const tail = (await (await handle(get(`/games/${game.gameId}?since=${since}`), store)).json()) as { pushKey?: string }
        return tail.pushKey
      }
      expect(await keyOf(makeStore(new FakePush()), 0)).toBe('public-key')
      expect(await keyOf(makeStore(), 0)).toBeUndefined()
    })

    it('refuses a device when it sends none, and plays on', async () => {
      const { store, game } = await seeded()
      const seatToken = game.seats[0]!.seatToken
      const res = await handle(post(`/games/${game.gameId}/notify`, { seatToken, device: subscription('x'), on: true }), store)
      expect(res.status).toBe(501)
      const move = { seatToken, expectedLength: 0, action: 'x', next: 'blue' }
      expect((await handle(post(`/games/${game.gameId}/actions`, move), store)).status).toBe(200)
    })

    it('rejects a malformed body, a bad seat and an unknown game', async () => {
      const { send, token } = await table()
      const seatToken = token('red')
      const device = subscription('x')
      for (const body of [{}, { seatToken, device }, { seatToken, on: true }, { device, on: true }]) {
        expect((await send('/notify', body)).status, JSON.stringify(body)).toBe(400)
      }
      expect((await send('/seen', {})).status).toBe(400)
      for (const next of [7, ['blue', 7], { blue: true }]) {
        expect((await send('/actions', { seatToken, expectedLength: 0, action: 'x', next })).status).toBe(400)
      }
      expect((await send('/notify', { seatToken: 'nope', device, on: true })).status).toBe(403)
      expect((await send('/seen', { seatToken: 'nope' })).status).toBe(403)
      const store = makeStore(new FakePush())
      expect((await handle(post('/games/nope/notify', { seatToken, device, on: true }), store)).status).toBe(404)
      expect((await handle(post('/games/nope/seen', { seatToken }), store)).status).toBe(404)
    })
  })

  describe('cross-origin, because the client is served from elsewhere', () => {
    it('answers the preflight and allows the request', async () => {
      const store = makeStore()
      const pre = await handle(new Request(`${BASE}/games`, { method: 'OPTIONS' }), store)
      expect(pre.status).toBe(204)
      expect(pre.headers.get('access-control-allow-origin')).toBe('*')

      const { game } = await seeded()
      const res = await handle(get(`/games/${game.gameId}`), store)
      expect(res.headers.get('access-control-allow-origin')).toBe('*')
    })
  })

})
}
