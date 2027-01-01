/**
 * The store: everything the multiplayer server needs to keep, as a handful of methods.
 *
 * docs/17 section 4b is the contract this file exists to satisfy — Cloudflare Durable Objects for
 * v1, and a move to a small Node + Postgres box must stay a swap rather than a rewrite. That is a
 * property of how this is written, so two things are deliberately absent here:
 *
 *   - **No platform types.** Nothing in this file or in `api.ts` imports anything Cloudflare-shaped.
 *     A Durable Object is one implementation of `GameStore`; `MemoryStore` is another; Postgres
 *     would be a third. (Rule 4.)
 *   - **No engine types.** The server never runs the engine, so a journal entry is a string and
 *     `options` is opaque JSON it stores and hands back. That is what keeps the server a few hundred
 *     lines instead of a second copy of the rules — and it means the engine can change freely
 *     without redeploying the server.
 *
 * ## Why the journal is the only thing persisted
 *
 * Rule 1, and the one most likely to be broken by a well-meaning optimisation. A game *is* its
 * journal (docs/11): replaying `{ options, journal }` reproduces the state byte for byte. The moment
 * this stores something derived — a cached board, a materialised score, whose turn it is — that
 * derived thing has to be rebuilt identically by whatever runs next, and the pivot stops being a
 * swap. It is also unnecessary: replay is the design, and a 466-action game is 73 KB.
 *
 * ## Why `expectedLength` is a parameter rather than an assumption
 *
 * Rule 3. Durable Objects are single-threaded per object, so a compare-and-set is free there and it
 * is tempting to let "the object is single-threaded" *be* the concurrency control. Postgres has no
 * such property; it needs `WHERE array_length(journal, 1) = $expected` and a row-count check. Making
 * the caller state the length it expects is what lets both honour the same rule, and it is why a
 * double-tap or a stale tab is a no-op rather than a duplicated action.
 *
 * ## Take-backs
 *
 * The journal grows by `append` and, since docs/17 section 7a, shrinks by `undo`: a seat may remove
 * the last entry when it is its own. The removed entries are kept, oldest first, as the take-back
 * record. That is the one thing besides the journal that is stored, and it does not break rule 1:
 * the record holds the strings the clients sent, not anything worked out from them, so it moves to
 * Postgres as a second plain table. Whether an action was fair to take back is the client's call,
 * made from the record, because only the engine can tell (the server never runs it).
 *
 * ## Names
 *
 * What each player calls themselves, by seat (docs/17 section 7b). Not derived from the journal
 * and no part of the game: a third plain table, which a replay never reads.
 *
 * ## Devices, and the one ping that is waiting
 *
 * Where to tell a player it is their turn (docs/17 section 7c): a fourth plain table. Beside it is
 * the seat that is about to be told, which comes closest to breaking rule 1, since whose turn it is
 * is derived. It is what a client said, not something worked out here; it is gone in seconds; and
 * nothing asks it whose turn it is. Losing it loses one notification.
 */

import type { Names } from './names.js'
import type { Device } from './push.js'

/** Which game. Unlisted rather than secret — anyone with it may watch. */
export type GameId = string

/** Which player. Secret: it is the only proof that a caller may act as its faction. */
export type SeatToken = string

/**
 * A seat handed out at creation.
 *
 * `faction` is a plain string here on purpose. The engine's `FactionId` is the authority on what
 * factions exist, and importing it would make the server depend on the rules it is meant not to
 * know.
 */
export interface Seat {
  readonly faction: string
  readonly seatToken: SeatToken
}

export interface CreatedGame {
  readonly gameId: GameId
  readonly seats: readonly Seat[]
}

/** What a reader gets back. `length` is the *full* journal length, not the length of `entries`. */
export interface GameTail {
  readonly options: unknown
  /** Journal entries from the requested offset onward. */
  readonly entries: readonly string[]
  /** Total entries in the game, so the caller knows what to pass as `expectedLength` next. */
  readonly length: number
  /**
   * Which faction the presented seat token belongs to, when one was presented and matched.
   *
   * A player who follows their link holds an opaque token and nothing else — only the store knows
   * which seat it is. Without this the client cannot say "you are red", cannot hide rivals' hands,
   * and cannot stop you acting for someone else, because it does not know who you are.
   *
   * Absent for a spectator, for an unrecognised token, and for a plain read. Answering the tail and
   * the identity together keeps this to one round trip, and on Postgres it stays one query.
   */
  readonly yourFaction?: string
  /**
   * How many actions have been taken back in this game. On every read, because an undo followed
   * by a new action leaves the length where it was: a client that compared lengths alone would
   * keep the entry that was removed. A client that sees the count change reads from the start.
   */
  readonly takeBacks: number
  /**
   * Every take-back, oldest first. Only on a read from the start (`since` 0), which is the read a
   * client makes on joining and after a take-back, so a poll stays the size it was.
   */
  readonly record?: readonly TakeBack[]
  /**
   * The seats that have a name, by color. On every read, a poll's too, so a client without a live
   * socket learns of a rename as it learns of an action.
   */
  readonly names: Names
  /**
   * The key a browser needs to register for notifications (docs/17 section 7c). Only on a read from
   * the start, as `record` is, and absent when this server sends none.
   */
  readonly pushKey?: string
}

/** One action taken back: where it stood and what it was. */
export interface TakeBack {
  /** Its index in the journal, which is the journal's length once it was removed. */
  readonly at: number
  /** The entry as it was sent, so a client can replay to it and say what was taken back. */
  readonly entry: string
}

/**
 * Why an append was refused, as data rather than an exception.
 *
 * `conflict` is the ordinary case, not an error: two clients raced, or a tab was stale, or someone
 * double-tapped. The caller re-reads the tail and carries on.
 */
export type AppendResult =
  | { readonly ok: true; readonly length: number }
  | { readonly ok: false; readonly reason: 'conflict'; readonly length: number }
  | { readonly ok: false; readonly reason: 'no-such-game' }
  | { readonly ok: false; readonly reason: 'bad-seat' }
  /** A real seat, but the action says it was taken by a different faction. */
  | { readonly ok: false; readonly reason: 'wrong-faction' }

/** Why an undo was refused. `conflict` covers a stale take-back count as well as a stale length. */
export type UndoResult =
  | { readonly ok: true; readonly length: number; readonly takeBacks: number }
  | { readonly ok: false; readonly reason: 'conflict'; readonly length: number }
  | { readonly ok: false; readonly reason: 'no-such-game' }
  | { readonly ok: false; readonly reason: 'bad-seat' }
  /** The last entry is not the seat's: another seat's, one with no actor, or there is none. */
  | { readonly ok: false; readonly reason: 'not-yours' }

/** Why a rename was refused. `taken`: another seat goes by that name, or that name is its color. */
export type RenameResult =
  | { readonly ok: true; readonly names: Names }
  | { readonly ok: false; readonly reason: 'no-such-game' }
  | { readonly ok: false; readonly reason: 'bad-seat' }
  | { readonly ok: false; readonly reason: 'taken' }

/** Why word that a seat is looking at the game was refused. */
export type SeenResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'no-such-game' }
  | { readonly ok: false; readonly reason: 'bad-seat' }

/** Why a device was refused. `off`: this server has no key to sign a notification with. */
export type NotifyResult = SeenResult | { readonly ok: false; readonly reason: 'off' }

/**
 * Called when a game gains an entry or has one taken back. The payload is deliberately tiny — see
 * `subscribe`.
 */
export type OnAppend = (length: number) => void

export type Unsubscribe = () => void

export interface GameStore {
  /**
   * Mint a game and its seats. `options` is stored verbatim and never inspected. `names` are the
   * ones its creator gave, already checked (`namesFor`).
   */
  create(options: unknown, factions: readonly string[], names?: Names): Promise<CreatedGame>

  /**
   * The journal from `since` onward, or `undefined` if there is no such game.
   *
   * Polling calls this with the length it already has, so the usual response is empty. That is what
   * makes polling cheap in bandwidth even though it is expensive in requests (docs/17 section 4a).
   *
   * `seatToken` is optional and only ever *adds* `yourFaction` to the answer — the journal is the
   * same for everyone, including spectators. An unrecognised token is not an error: it reads as a
   * spectator, because a wrong token proves nothing and a 403 here would only tell a guesser that
   * the game exists.
   */
  read(gameId: GameId, since: number, seatToken?: SeatToken): Promise<GameTail | undefined>

  /**
   * Append one action, if `expectedLength` still matches. See the note above on why it is a
   * parameter.
   *
   * Two things are checked, and the difference between them is the whole design:
   *
   *   - **The seat belongs to this game**, and **the action does not claim to be by someone else**.
   *     The second is `actorOf` reading the `faction` field off the encoded string — an identity
   *     check, not a rules check, which is why it needs no engine.
   *   - **Whose turn it is, is still not checked.** That would require running the engine. docs/17
   *     section 4 makes the case: turns are strictly sequential, so a client cannot produce a legal
   *     action out of turn, and an illegal one fails on every client's replay rather than corrupting
   *     the journal.
   *
   * An action carrying no readable faction is stored, not refused. The server holds opaque strings
   * by design, and one with no actor does not replay as a legal move for anybody — see `actor.ts`.
   *
   * `takeBacks` is the count the caller last read, checked as `expectedLength` is: a client that
   * missed a take-back is refused, and reads from the start. Absent counts as none, so a page
   * loaded before take-backs existed is refused once a game has one, rather than appending to a
   * journal it has wrong.
   *
   * `next` is the seats the game asks now, by the mover's own replay, since only the engine can
   * tell. Each but the mover's that has devices is told once `PING_DELAY` has passed, unless it says
   * it has `seen` the game, or an append leaves it out, or the move is taken back. A seat that was
   * asked before the move as well, as one of several asked at once, is not told twice: its delay runs
   * on. It is checked against nothing: the worst a false one does is send a needless message to
   * somebody at the same table. Absent, as it is from a page older than notifications, nobody is told.
   */
  append(
    gameId: GameId,
    seatToken: SeatToken,
    expectedLength: number,
    action: string,
    takeBacks?: number,
    next?: readonly string[],
  ): Promise<AppendResult>

  /**
   * Take back the last entry, if it is the seat's own and `expectedLength` and `takeBacks` still
   * match (docs/17 section 7a). The entry joins the take-back record.
   *
   * Only the last entry, and only the seat's: the same identity check `append` makes, on the entry
   * being removed. Whether it used the dice or showed a hidden card is not checked, because that
   * needs the engine; every client checks it from the record instead.
   */
  undo(gameId: GameId, seatToken: SeatToken, expectedLength: number, takeBacks: number): Promise<UndoResult>

  /**
   * Set the seat's own name, or with `''` go back to its color. The name is already clean and
   * short enough (`names.ts`); what is checked here is what needs the game, that the seat is one
   * of its seats and that no other seat has the name.
   *
   * No `expectedLength`: a name is not in the journal, and only its own seat writes it.
   */
  rename(gameId: GameId, seatToken: SeatToken, name: string): Promise<RenameResult>

  /**
   * Tell this device when the game waits on the seat, or with `on` false stop telling it. Asking
   * twice is asking once, so a page can repeat it whenever it opens.
   */
  notify(gameId: GameId, seatToken: SeatToken, device: Device, on: boolean): Promise<NotifyResult>

  /** The seat has the game in front of it, so its devices need not be told of what it was asked. */
  seen(gameId: GameId, seatToken: SeatToken): Promise<SeenResult>

  /**
   * Watch a game for appends. Returns a function that stops watching.
   *
   * **Optional, and absent on the v1 Cloudflare path — deliberately.** docs/17 section 4 says v1
   * polls; push is step 2. A Worker is stateless and per-request, so there is nowhere to keep a
   * listener, and a `DurableObjectStore.subscribe` that silently returned a no-op would satisfy the
   * type while failing the behaviour. Optionality says which stores can push instead of pretending
   * they all can. `MemoryStore` implements it because local development benefits and it costs a Set.
   *
   * When push lands it belongs **inside the Durable Object**, which is stateful and already
   * serialises every append.
   *
   * **The callback carries a length, never the entries.** Two reasons, and the second is the one
   * that matters: it keeps the payload trivial, and it maps onto Postgres `LISTEN`/`NOTIFY`, whose
   * payload caps at 8000 bytes. A listener that received entries directly would work on Durable
   * Objects and then need redesigning on Postgres — precisely the coupling rule 5 exists to prevent.
   */
  subscribe?(gameId: GameId, onAppend: OnAppend): Unsubscribe
}
