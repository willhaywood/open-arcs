/**
 * One Durable Object per game.
 *
 * This is the whole reason Cloudflare was chosen (docs/17 section 4a): a Durable Object is
 * single-threaded, so two players appending at once are serialised by the platform and the
 * compare-and-set costs nothing to implement.
 *
 * **It is still written as an explicit check** — rule 3. Single-threading is what makes it *free*
 * here, not what makes it *correct*. Postgres does the same job with
 * `WHERE array_length(journal, 1) = $expected` and a row-count test, and it can only do that if the
 * caller states the length it expects. Letting "the object is single-threaded" stand in for the
 * check would work perfectly until the day it had to be ported.
 *
 * ## Storage shape
 *
 * Ordinary SQL tables, because they are ordinary Postgres tables with a `game_id` column added.
 * This replaced a key-value layout whose journal keys were `j:` plus a zero-padded index;
 * `types.ts` has the full argument for why that was the harder thing to port, not the easier one,
 * and why it could not be read from the dashboard at all. The fourth table, `take_back`, came with
 * undo (docs/17 section 7a). It is created as the others are, so a game started before it existed
 * gains it, empty, the next time its object wakes, and an empty table is a game with no take-backs.
 * The fifth, `seat_name`, came with player names (section 7b) and reaches older games the same way,
 * as do `device` and `ping`, which came with turn notifications (section 7c).
 *
 * Nothing is cached in memory. `sql.exec` is synchronous against a database local to the object, so
 * the `loaded`/`length`/`meta` fields the KV version needed are gone — and with them the class of
 * bug where a cached count and the stored rows disagree. That matters more than it looks now that
 * the object **hibernates**: an evicted object re-runs its constructor with empty fields, so any
 * state not in the database is state that quietly resets mid-game.
 *
 * ## What is deliberately absent
 *
 * No transactional storage API (rule 5). WebSocket hibernation and one alarm *are* used, which that
 * rule named as decisions to take deliberately rather than discover; docs/17 sections 4d and 7c are
 * where they were taken and why.
 */

import { actorOf } from '../actor.js'
import { isTaken } from '../names.js'
import type { Names } from '../names.js'
import { PING_DELAY, sendPing, webPush, withDevice } from '../push.js'
import type { Device } from '../push.js'
import type {
  AppendResult,
  GameTail,
  NotifyResult,
  RenameResult,
  Seat,
  SeenResult,
  TakeBack,
  UndoResult,
} from '../store.js'
import type { DurableObjectState, Env, SqlStorage, WebSocketLike } from './types.js'

/**
 * What a client is told when the journal or a name changes. `session.ts` is the receiving half.
 *
 * An append sends the entries from `from`. A take-back sends no entries, only the new count: a
 * client whose count differs reads from the start. Pages loaded before take-backs existed ignore
 * a push without `from`, and are kept honest by `append` refusing them instead. A rename sends
 * every name and nothing else, so those pages ignore it too.
 *
 * `ping` is the seat whose devices will be told unless it says it has `seen` the game, or a list of
 * such seats. It is there only when that will happen, so a page that is looking spends a request only
 * when it saves one.
 */
type Push =
  | {
      readonly from: number
      readonly entries: readonly string[]
      readonly takeBacks: number
      readonly ping?: string | readonly string[]
    }
  | { readonly length: number; readonly takeBacks: number }
  | { readonly names: Names }

export class GameObject {
  constructor(
    private readonly state: DurableObjectState,
    env: Pick<Env, 'VAPID_KEYS'> = {},
    /** Given only by a test. The runtime passes the first two. */
    private readonly push = webPush(env.VAPID_KEYS),
  ) {
    /*
     * Schema only, and only here. `blockConcurrencyWhile` defers other requests until this settles,
     * which is what makes it safe to assume the tables exist everywhere below — and it is the one
     * use the DO guidance endorses. It is emphatically not the concurrency control; that is
     * `expectedLength`.
     */
    void state.blockConcurrencyWhile(async () => {
      this.sql.exec(`CREATE TABLE IF NOT EXISTS game (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        options TEXT NOT NULL
      )`)
      this.sql.exec(`CREATE TABLE IF NOT EXISTS seat (
        ord INTEGER PRIMARY KEY,
        faction TEXT NOT NULL,
        token TEXT NOT NULL
      )`)
      this.sql.exec(`CREATE TABLE IF NOT EXISTS journal (
        idx INTEGER PRIMARY KEY,
        action TEXT NOT NULL
      )`)
      // `ord` keeps the take-backs in the order they happened; `idx` is where each entry stood.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS take_back (
        ord INTEGER PRIMARY KEY,
        idx INTEGER NOT NULL,
        action TEXT NOT NULL
      )`)
      this.sql.exec(`CREATE TABLE IF NOT EXISTS seat_name (
        faction TEXT PRIMARY KEY,
        name TEXT NOT NULL
      )`)
      // `ord` keeps a seat's devices oldest first. One browser can be on two seats.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS device (
        ord INTEGER PRIMARY KEY,
        faction TEXT NOT NULL,
        endpoint TEXT NOT NULL,
        p256dh TEXT NOT NULL,
        auth TEXT NOT NULL,
        site TEXT NOT NULL,
        game_id TEXT NOT NULL
      )`)
      // The seats being waited on that have devices, and when each is to be told: 0 once it knows.
      this.sql.exec(`CREATE TABLE IF NOT EXISTS ping (
        faction TEXT NOT NULL,
        due INTEGER NOT NULL
      )`)
    })
  }

  private get sql(): SqlStorage {
    return this.state.storage.sql
  }

  /** `undefined` until `/create` has run — which is how "no such game" is answered. */
  private options(): unknown | undefined {
    const row = this.sql.exec<{ options: string }>('SELECT options FROM game WHERE id = 1').toArray()[0]
    return row === undefined ? undefined : (JSON.parse(row.options) as unknown)
  }

  /** Seats in the order they were dealt, which `ord` exists to preserve. */
  private seats(): Seat[] {
    return this.sql
      .exec<{ faction: string; token: string }>('SELECT faction, token FROM seat ORDER BY ord')
      .toArray()
      .map((r) => ({ faction: r.faction, seatToken: r.token }))
  }

  /** The seats that have a name. */
  private names(): Names {
    const rows = this.sql.exec<{ faction: string; name: string }>('SELECT faction, name FROM seat_name').toArray()
    return Object.fromEntries(rows.map((r) => [r.faction, r.name]))
  }

  /** A seat's devices, oldest first. */
  private devices(faction: string): Device[] {
    return this.sql
      .exec<{ endpoint: string; p256dh: string; auth: string; site: string; game_id: string }>(
        'SELECT endpoint, p256dh, auth, site, game_id FROM device WHERE faction = ? ORDER BY ord',
        faction,
      )
      .toArray()
      .map(({ game_id, ...row }) => ({ ...row, gameId: game_id }))
  }

  /**
   * Play has moved, and the game waits on `asked`. Any other seat is told nothing now, and one that
   * was already asked goes on as it was. The rest will be told, if they have devices. Answers with
   * every seat that is about to be.
   */
  private async nowAsking(asked: readonly string[]): Promise<readonly string[]> {
    const had = this.pings()
    for (const { faction } of had) {
      if (!asked.includes(faction)) this.sql.exec('DELETE FROM ping WHERE faction = ?', faction)
    }
    for (const faction of asked) {
      if (had.some((ping) => ping.faction === faction) || this.devices(faction).length === 0) continue
      this.sql.exec('INSERT INTO ping (faction, due) VALUES (?, ?)', faction, Date.now() + PING_DELAY)
    }
    await this.setAlarm()
    return this.pings().flatMap((ping) => (ping.due > 0 ? [ping.faction] : []))
  }

  private pings(): { faction: string; due: number }[] {
    return this.sql.exec<{ faction: string; due: number }>('SELECT faction, due FROM ping').toArray()
  }

  /**
   * Wake for the first seat due to be told. There is one alarm, and setting it moves it. One whose
   * seat need not be told after all is left to go off: it finds nobody due and does nothing.
   */
  private async setAlarm(): Promise<void> {
    const due = this.pings().flatMap((ping) => (ping.due > 0 ? [ping.due] : []))
    if (due.length > 0) await this.state.storage.setAlarm(Math.min(...due))
  }

  /** A delay is up: tell each seat that is still being waited for and does not know it. */
  async alarm(): Promise<void> {
    const due = this.pings().filter((ping) => ping.due > 0 && ping.due <= Date.now())
    // Before sending, so that an alarm run again after a failure does not tell anybody twice.
    for (const { faction } of due) this.sql.exec('UPDATE ping SET due = 0 WHERE faction = ?', faction)
    await this.setAlarm()
    const { push } = this
    if (push === undefined) return
    const names = this.names()
    const gone = await Promise.all(due.map(({ faction }) => sendPing(push, this.devices(faction), names[faction] ?? faction)))
    for (const device of gone.flat()) this.sql.exec('DELETE FROM device WHERE endpoint = ?', device.endpoint)
  }

  private length(): number {
    return this.sql.exec<{ n: number }>('SELECT count(*) AS n FROM journal').one().n
  }

  private takeBacks(): number {
    return this.sql.exec<{ n: number }>('SELECT count(*) AS n FROM take_back').one().n
  }

  private record(): TakeBack[] {
    return this.sql
      .exec<{ idx: number; action: string }>('SELECT idx, action FROM take_back ORDER BY ord')
      .toArray()
      .map((r) => ({ at: r.idx, entry: r.action }))
  }

  /**
   * Tell every connected client what was just appended.
   *
   * Outgoing messages are not billed, which is the whole reason this is cheaper than being polled:
   * one player acts, everyone else is told, and only the act cost a request. Sends are wrapped
   * because a socket can be dead without having fired `webSocketClose` yet, and one broken client
   * must not fail the append that has already been committed.
   */
  private broadcast(push: Push): void {
    const payload = JSON.stringify(push)
    for (const ws of this.state.getWebSockets()) {
      try {
        ws.send(payload)
      } catch {
        /* a client that has gone away is not this request's problem */
      }
    }
  }

  /**
   * The object's private protocol. Not the public API — that is `api.ts`, which is the same on every
   * platform (rule 2). This exists only because a Worker reaches a Durable Object by `fetch`.
   */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const json = (body: unknown, status = 200): Response =>
      new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

    switch (url.pathname) {
      case '/create': {
        const body = (await request.json()) as { options: unknown; seats: readonly Seat[]; names?: Names }
        // Idempotent: re-creating an existing game must not wipe its journal.
        if (this.options() !== undefined) return json({ ok: false, reason: 'exists' }, 409)
        this.sql.exec('INSERT INTO game (id, options) VALUES (1, ?)', JSON.stringify(body.options))
        body.seats.forEach((s, i) => {
          this.sql.exec('INSERT INTO seat (ord, faction, token) VALUES (?, ?, ?)', i, s.faction, s.seatToken)
        })
        for (const [faction, name] of Object.entries(body.names ?? {})) {
          this.sql.exec('INSERT INTO seat_name (faction, name) VALUES (?, ?)', faction, name)
        }
        return json({ ok: true })
      }

      /*
       * The live socket. Push, never pull: the client sends nothing, so there is no
       * `webSocketMessage` handler and no per-connection state to serialise across hibernation.
       *
       * `acceptWebSocket` and **not** `server.accept()`. That single choice is what lets the object
       * be evicted while the connections stay open — "Billable Duration (GB-s) charges do not
       * accrue during hibernation". With the standard API the object is held in memory for the
       * length of the game, which costs more than the polling this replaces. See docs/17 4d.
       */
      case '/connect': {
        if (this.options() === undefined) return json({ error: 'no such game' }, 404)
        if (request.headers.get('upgrade') !== 'websocket') {
          return json({ error: 'expected a websocket upgrade' }, 426)
        }
        const pair = new WebSocketPair()
        this.state.acceptWebSocket(pair[1])
        return new Response(null, { status: 101, webSocket: pair[0] })
      }

      case '/read': {
        const options = this.options()
        if (options === undefined) return json(undefined, 404)
        const length = this.length()
        const since = Math.max(0, Math.min(Number(url.searchParams.get('since') ?? 0), length))
        const entries = this.sql
          .exec<{ action: string }>('SELECT action FROM journal WHERE idx >= ? ORDER BY idx', since)
          .toArray()
          .map((r) => r.action)
        /*
         * The token rides in a header rather than the query string. It is the credential, and a
         * query string is the one part of a URL that ends up in access logs and referrers by
         * default. Same reason the client sends it that way — see `client.ts`.
         */
        const presented = request.headers.get('x-seat-token')
        const seat = this.seats().find((s) => s.seatToken === presented)
        const tail: GameTail = {
          options,
          entries,
          length,
          takeBacks: this.takeBacks(),
          names: this.names(),
          // The record only from the start: see `GameTail.record`.
          ...(since === 0 ? { record: this.record() } : {}),
          ...(since === 0 && this.push !== undefined ? { pushKey: this.push.key } : {}),
          ...(seat === undefined ? {} : { yourFaction: seat.faction }),
        }
        return json(tail)
      }

      case '/append': {
        if (this.options() === undefined) return json({ ok: false, reason: 'no-such-game' }, 404)
        const body = (await request.json()) as {
          seatToken: string
          expectedLength: number
          action: string
          takeBacks?: number
          next?: string | readonly string[]
        }
        const seat = this.seats().find((s) => s.seatToken === body.seatToken)
        if (seat === undefined) return json({ ok: false, reason: 'bad-seat' }, 403)
        // An identity check, not a rules check — see `actorOf`. Silent on actions with no actor.
        const actor = actorOf(body.action)
        if (actor !== undefined && actor !== seat.faction) {
          return json({ ok: false, reason: 'wrong-faction' }, 403)
        }
        // The compare-and-set. See the note at the top on why it is written out. Absent counts as
        // no take-backs seen (`GameStore.append`).
        const length = this.length()
        const takeBacks = this.takeBacks()
        if (body.expectedLength !== length || (body.takeBacks ?? 0) !== takeBacks) {
          const conflict: AppendResult = { ok: false, reason: 'conflict', length }
          return json(conflict, 409)
        }
        this.sql.exec('INSERT INTO journal (idx, action) VALUES (?, ?)', length, body.action)
        const pinged = await this.nowAsking([body.next ?? []].flat().filter((faction) => faction !== seat.faction))
        // One seat goes as it always has, for a page older than the list.
        const ping = pinged.length > 1 ? pinged : pinged[0]
        // After the write, so a client told of an entry can always read it back.
        this.broadcast({ from: length, entries: [body.action], takeBacks, ...(ping === undefined ? {} : { ping }) })
        const ok: AppendResult = { ok: true, length: length + 1 }
        return json(ok)
      }

      /*
       * Take back the last entry (docs/17 section 7a). The same checks as `/append`, in the same
       * order, then the identity check on the entry being removed rather than the one being added.
       */
      case '/undo': {
        if (this.options() === undefined) return json({ ok: false, reason: 'no-such-game' }, 404)
        const body = (await request.json()) as {
          seatToken: string
          expectedLength: number
          takeBacks: number
        }
        const seat = this.seats().find((s) => s.seatToken === body.seatToken)
        if (seat === undefined) return json({ ok: false, reason: 'bad-seat' }, 403)
        const length = this.length()
        const takeBacks = this.takeBacks()
        if (body.expectedLength !== length || body.takeBacks !== takeBacks) {
          const conflict: UndoResult = { ok: false, reason: 'conflict', length }
          return json(conflict, 409)
        }
        const last = this.sql
          .exec<{ action: string }>('SELECT action FROM journal WHERE idx = ?', length - 1)
          .toArray()[0]
        if (last === undefined || actorOf(last.action) !== seat.faction) {
          return json({ ok: false, reason: 'not-yours' }, 403)
        }
        this.sql.exec('DELETE FROM journal WHERE idx = ?', length - 1)
        this.sql.exec('INSERT INTO take_back (ord, idx, action) VALUES (?, ?, ?)', takeBacks, length - 1, last.action)
        // Play is back with the seat that took it back.
        await this.nowAsking([])
        this.broadcast({ length: length - 1, takeBacks: takeBacks + 1 })
        const ok: UndoResult = { ok: true, length: length - 1, takeBacks: takeBacks + 1 }
        return json(ok)
      }

      /*
       * Set the seat's own name, or clear it (docs/17 section 7b). Everyone is told, the seat that
       * sent it included: its other tabs are clients like any other.
       */
      case '/rename': {
        if (this.options() === undefined) return json({ ok: false, reason: 'no-such-game' }, 404)
        const body = (await request.json()) as { seatToken: string; name: string }
        const seats = this.seats()
        const seat = seats.find((s) => s.seatToken === body.seatToken)
        if (seat === undefined) return json({ ok: false, reason: 'bad-seat' }, 403)
        const factions = seats.map((s) => s.faction)
        if (body.name !== '' && isTaken(body.name, seat.faction, factions, this.names())) {
          return json({ ok: false, reason: 'taken' }, 409)
        }
        this.sql.exec('DELETE FROM seat_name WHERE faction = ?', seat.faction)
        if (body.name !== '') {
          this.sql.exec('INSERT INTO seat_name (faction, name) VALUES (?, ?)', seat.faction, body.name)
        }
        const ok: RenameResult = { ok: true, names: this.names() }
        this.broadcast({ names: ok.names })
        return json(ok)
      }

      /* Tell a device when the game waits on this seat, or stop telling it (docs/17 section 7c). */
      case '/notify': {
        if (this.options() === undefined) return json({ ok: false, reason: 'no-such-game' }, 404)
        const body = (await request.json()) as { seatToken: string; device: Device; on: boolean }
        const seat = this.seats().find((s) => s.seatToken === body.seatToken)
        if (seat === undefined) return json({ ok: false, reason: 'bad-seat' }, 403)
        if (body.on && this.push === undefined) return json({ ok: false, reason: 'off' }, 501)
        if (body.on) {
          const devices = withDevice(this.devices(seat.faction), body.device)
          this.sql.exec('DELETE FROM device WHERE faction = ?', seat.faction)
          for (const d of devices) {
            this.sql.exec(
              'INSERT INTO device (faction, endpoint, p256dh, auth, site, game_id) VALUES (?, ?, ?, ?, ?, ?)',
              seat.faction,
              d.endpoint,
              d.p256dh,
              d.auth,
              d.site,
              d.gameId,
            )
          }
        } else {
          this.sql.exec('DELETE FROM device WHERE faction = ? AND endpoint = ?', seat.faction, body.device.endpoint)
        }
        const ok: NotifyResult = { ok: true }
        return json(ok)
      }

      /* The seat has the game in front of it, so its devices need not be told. */
      case '/seen': {
        if (this.options() === undefined) return json({ ok: false, reason: 'no-such-game' }, 404)
        const body = (await request.json()) as { seatToken: string }
        const seat = this.seats().find((s) => s.seatToken === body.seatToken)
        if (seat === undefined) return json({ ok: false, reason: 'bad-seat' }, 403)
        this.sql.exec('UPDATE ping SET due = 0 WHERE faction = ?', seat.faction)
        const ok: SeenResult = { ok: true }
        return json(ok)
      }

      default:
        return json({ error: 'not found' }, 404)
    }
  }

  /**
   * A socket closing. Nothing to clean up — the object holds no per-connection state — but the
   * handler has to exist for the runtime to deliver the close rather than treating it as an error.
   */
  webSocketClose(ws: WebSocketLike, code: number, reason: string, wasClean: boolean): void {
    void code
    void reason
    void wasClean
    try {
      ws.close()
    } catch {
      /* already gone */
    }
  }
}
