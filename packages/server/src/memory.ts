/**
 * A `GameStore` that keeps everything in memory.
 *
 * Two jobs, and neither is production: it is what the endpoint tests run against, and it is what
 * `npm run serve` uses for local development so a second player can be tried without a Cloudflare
 * account.
 *
 * It is also the cheapest possible check on docs/17 rule 4. If `api.ts` ever reaches for something
 * only a Durable Object has, the tests here stop compiling — which is a better alarm than noticing
 * during a migration.
 */

import { actorOf } from './actor.js'
import { randomId } from './ids.js'
import { isTaken } from './names.js'
import type { Names } from './names.js'
import { PING_DELAY, sendPing, withDevice } from './push.js'
import type { Device, PushService } from './push.js'
import type {
  AppendResult,
  CreatedGame,
  GameId,
  GameStore,
  GameTail,
  NotifyResult,
  OnAppend,
  RenameResult,
  Seat,
  SeatToken,
  SeenResult,
  TakeBack,
  UndoResult,
  Unsubscribe,
} from './store.js'

interface Game {
  readonly options: unknown
  readonly seats: readonly Seat[]
  readonly journal: string[]
  /** What `undo` removed, oldest first. */
  readonly record: TakeBack[]
  /** The seats that have a name. */
  names: Names
  /** The devices to tell, by the seat they are for. */
  readonly devices: Map<string, readonly Device[]>
  /** The seats being waited on that have devices: the timer that will tell each, until it has. */
  readonly pings: Map<string, ReturnType<typeof setTimeout> | undefined>
  readonly watchers: Set<OnAppend>
}

export class MemoryStore implements GameStore {
  private readonly games = new Map<GameId, Game>()

  constructor(private readonly push?: PushService) {}

  async create(options: unknown, factions: readonly string[], names: Names = {}): Promise<CreatedGame> {
    const gameId = randomId()
    const seats = factions.map((faction) => ({ faction, seatToken: randomId() }))
    this.games.set(gameId, {
      options,
      seats,
      journal: [],
      record: [],
      names,
      devices: new Map(),
      pings: new Map(),
      watchers: new Set(),
    })
    return { gameId, seats }
  }

  async read(gameId: GameId, since: number, seatToken?: SeatToken): Promise<GameTail | undefined> {
    const game = this.games.get(gameId)
    if (game === undefined) return undefined
    // A negative or oversized `since` is a caller bug, not a reason to fail: clamp and answer.
    const from = Math.max(0, Math.min(since, game.journal.length))
    const seat = game.seats.find((s) => s.seatToken === seatToken)
    return {
      options: game.options,
      entries: game.journal.slice(from),
      length: game.journal.length,
      takeBacks: game.record.length,
      names: game.names,
      // The record only from the start: see `GameTail.record`.
      ...(from === 0 ? { record: [...game.record] } : {}),
      ...(from === 0 && this.push !== undefined ? { pushKey: this.push.key } : {}),
      // Spread rather than assign: `exactOptionalPropertyTypes` makes an explicit `undefined`
      // different from an absent key, and the wire form should simply not carry it.
      ...(seat === undefined ? {} : { yourFaction: seat.faction }),
    }
  }

  async append(
    gameId: GameId,
    seatToken: SeatToken,
    expectedLength: number,
    action: string,
    takeBacks = 0,
    next: readonly string[] = [],
  ): Promise<AppendResult> {
    const game = this.games.get(gameId)
    if (game === undefined) return { ok: false, reason: 'no-such-game' }
    const seat = game.seats.find((s) => s.seatToken === seatToken)
    if (seat === undefined) return { ok: false, reason: 'bad-seat' }
    // An identity check, not a rules check — see `actorOf`. Silent on actions with no actor.
    const actor = actorOf(action)
    if (actor !== undefined && actor !== seat.faction) {
      return { ok: false, reason: 'wrong-faction' }
    }
    /*
     * The compare-and-set. Free here because JavaScript is single-threaded, exactly as it is free on
     * a Durable Object — which is why it is written out rather than assumed. On Postgres this same
     * line is a `WHERE array_length(journal, 1) = $expected` and a row-count check.
     */
    if (expectedLength !== game.journal.length || takeBacks !== game.record.length) {
      return { ok: false, reason: 'conflict', length: game.journal.length }
    }
    game.journal.push(action)
    const length = game.journal.length
    this.nowAsking(game, next.filter((faction) => faction !== seat.faction))
    // Notified after the append, so a watcher that immediately reads sees the entry it was told of.
    for (const watcher of game.watchers) watcher(length)
    return { ok: true, length }
  }

  async undo(gameId: GameId, seatToken: SeatToken, expectedLength: number, takeBacks: number): Promise<UndoResult> {
    const game = this.games.get(gameId)
    if (game === undefined) return { ok: false, reason: 'no-such-game' }
    const seat = game.seats.find((s) => s.seatToken === seatToken)
    if (seat === undefined) return { ok: false, reason: 'bad-seat' }
    // The same compare-and-set as `append`, so an undo cannot race an action.
    if (expectedLength !== game.journal.length || takeBacks !== game.record.length) {
      return { ok: false, reason: 'conflict', length: game.journal.length }
    }
    const last = game.journal[game.journal.length - 1]
    // The identity check again, on the entry being removed. No actor is nobody's to take back.
    if (last === undefined || actorOf(last) !== seat.faction) return { ok: false, reason: 'not-yours' }
    game.journal.pop()
    game.record.push({ at: game.journal.length, entry: last })
    // Play is back with the seat that took it back.
    this.nowAsking(game, [])
    const length = game.journal.length
    for (const watcher of game.watchers) watcher(length)
    return { ok: true, length, takeBacks: game.record.length }
  }

  async rename(gameId: GameId, seatToken: SeatToken, name: string): Promise<RenameResult> {
    const game = this.games.get(gameId)
    if (game === undefined) return { ok: false, reason: 'no-such-game' }
    const seat = game.seats.find((s) => s.seatToken === seatToken)
    if (seat === undefined) return { ok: false, reason: 'bad-seat' }
    const factions = game.seats.map((s) => s.faction)
    if (name !== '' && isTaken(name, seat.faction, factions, game.names)) return { ok: false, reason: 'taken' }
    const { [seat.faction]: _old, ...others } = game.names
    game.names = name === '' ? others : { ...others, [seat.faction]: name }
    return { ok: true, names: game.names }
  }

  async notify(gameId: GameId, seatToken: SeatToken, device: Device, on: boolean): Promise<NotifyResult> {
    const game = this.games.get(gameId)
    if (game === undefined) return { ok: false, reason: 'no-such-game' }
    const seat = game.seats.find((s) => s.seatToken === seatToken)
    if (seat === undefined) return { ok: false, reason: 'bad-seat' }
    if (on && this.push === undefined) return { ok: false, reason: 'off' }
    const devices = game.devices.get(seat.faction) ?? []
    const others = devices.filter((d) => d.endpoint !== device.endpoint)
    game.devices.set(seat.faction, on ? withDevice(devices, device) : others)
    return { ok: true }
  }

  async seen(gameId: GameId, seatToken: SeatToken): Promise<SeenResult> {
    const game = this.games.get(gameId)
    if (game === undefined) return { ok: false, reason: 'no-such-game' }
    const seat = game.seats.find((s) => s.seatToken === seatToken)
    if (seat === undefined) return { ok: false, reason: 'bad-seat' }
    if (game.pings.has(seat.faction)) this.settle(game, seat.faction)
    return { ok: true }
  }

  /**
   * Play has moved, and the game waits on `asked`. Any other seat is told nothing now, and one that
   * was already asked goes on as it was. The devices of the rest are next.
   */
  private nowAsking(game: Game, asked: readonly string[]): void {
    for (const faction of [...game.pings.keys()]) {
      if (asked.includes(faction)) continue
      this.settle(game, faction)
      game.pings.delete(faction)
    }
    for (const faction of asked) {
      if (game.pings.has(faction) || (game.devices.get(faction) ?? []).length === 0) continue
      game.pings.set(faction, setTimeout(() => void this.tell(game, faction), PING_DELAY))
    }
  }

  /** The seat knows that it is waited on, so its devices are not told, now or as others answer. */
  private settle(game: Game, faction: string): void {
    clearTimeout(game.pings.get(faction))
    game.pings.set(faction, undefined)
  }

  private async tell(game: Game, faction: string): Promise<void> {
    this.settle(game, faction)
    if (this.push === undefined) return
    const gone = await sendPing(this.push, game.devices.get(faction) ?? [], game.names[faction] ?? faction)
    for (const [seat, devices] of game.devices) {
      game.devices.set(seat, devices.filter((d) => gone.every((g) => g.endpoint !== d.endpoint)))
    }
  }

  subscribe(gameId: GameId, onAppend: OnAppend): Unsubscribe {
    const game = this.games.get(gameId)
    if (game === undefined) return () => {}
    game.watchers.add(onAppend)
    return () => game.watchers.delete(onAppend)
  }
}
