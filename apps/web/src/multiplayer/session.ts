/**
 * A joined game: publishes what you do, and replays what everyone else did.
 *
 * docs/17 section 4 calls this "two hooks in one file" — post it, and replay the tail on poll. The
 * only real decision is what happens when those two disagree.
 *
 * ## Optimistic, with replay as the fix
 *
 * A move is applied locally **immediately** and published in the background, rather than waiting for
 * the round trip. The alternative — post first, apply on success — is simpler to reason about but
 * puts a network hop between clicking a card and seeing it move, on every single action.
 *
 * Optimism normally costs you rollback machinery. It does not here, and that is the journal design
 * paying off (docs/11): when the server says someone got there first, there is nothing to unwind
 * because the authoritative journal can simply be **replayed**. `resync` throws away local state and
 * rebuilds from `{ options, journal }`, which reproduces the game byte for byte. A 466-action game
 * replays in about 23 ms at the engine's measured 0.049 ms per action, so the expensive-sounding
 * option is the cheap one.
 *
 * Conflicts are rare regardless: turns are sequential, so the realistic causes are a double-tap and a
 * stale tab. Genuine contention is two players answering what is asked of both at once, such as
 * their fates, and there the one the server heard second is sent again (`publish`).
 *
 * ## What it does not do
 *
 * It does not check whose turn it is. The engine already will not offer an action to a seat that may
 * not take it, and the server deliberately does not know the rules (docs/17 section 4). What it does
 * check is that this client *holds a seat* — a spectator publishes nothing.
 */

import { asksOf, decodeAction, encodeAction, replayCompatible } from '@arcs/engine'
import type { Action, NewGameOptions, RuleResult } from '@arcs/engine'

import { gameRegistry } from '../registry.js'
import { ApiError, MultiplayerClient } from './client.js'
import type { RenameOutcome, TakeBack } from './client.js'
import type { GameLink } from './link.js'
import { cleanNames, withNames } from '../names.js'
import type { PlayerNames } from '../names.js'

/** How often to ask for the tail. docs/17 section 4: adequate for a game where a turn takes a minute. */
export const POLL_MS = 2500

/**
 * How long to wait before trying the socket again after it drops.
 *
 * Longer than a poll on purpose: while it is down the game is still working over HTTP, so there is
 * nothing to rush, and a tight reconnect loop against an origin that is refusing sockets would cost
 * more than the polling it is trying to escape.
 */
export const RETRY_MS = 5000

export interface SessionHost {
  /** The game as this client currently has it, or `null` before it has loaded. */
  current(): RuleResult | null
  /**
   * Replace the game wholesale — used by the initial load and by `resync`. `record` is every
   * take-back so far, oldest first (docs/17 section 7a). The players' names are in `options.names`.
   */
  adopt(options: NewGameOptions, result: RuleResult, record: readonly TakeBack[]): void
  /** Apply one action that arrived from elsewhere. Must not re-publish it. */
  applyRemote(action: Action): void
  /** Take `action` as the player did, and publish it, if it is still offered to this seat. */
  again(action: Action): Promise<void>
  /** A player set, changed or cleared their name (docs/17 section 7b). These are all of them. */
  renamed(names: PlayerNames): void
}

export class Session {
  private readonly client: MultiplayerClient
  private timer: ReturnType<typeof setInterval> | null = null
  private options: NewGameOptions | null = null
  /** Guards against a poll overlapping itself on a slow connection. */
  private busy = false
  /**
   * Which faction this client's seat token belongs to, as told by the server on join.
   *
   * `null` until the first read completes, and for a spectator. Only the server can answer this —
   * a seat token is opaque — and it is what lets the UI say who you are, hide rivals' hands and
   * refuse to act for anyone else.
   */
  private seatFaction: string | null = null
  /** The live socket, or `null` while falling back to polling. */
  private socket: WebSocket | null = null
  private retry: ReturnType<typeof setTimeout> | null = null
  /**
   * Set when the server says the game does not exist.
   *
   * A 404 on a game id is permanent — nothing here ever creates one — so retrying is asking the
   * same question forever. Without this a tab left open on a deleted game polls *and* reconnects
   * indefinitely, which was visible in the dev log as a steady drip of 404s, and would be a real
   * bill against the very budget this file exists to protect.
   */
  private gone = false
  /**
   * How many actions the server says have been taken back, as of the last full read or undo.
   *
   * Sent with every append and undo, and compared on every read and push: an undo followed by a
   * new action leaves the journal the length it was, so the length alone cannot tell this client
   * its copy is stale (docs/17 section 7a).
   */
  private takeBacks = 0
  /** What to subscribe to turn notifications with, or `undefined` while the server sends none. */
  private key: string | undefined
  /**
   * Whether this seat's devices may be about to be told that the game waits on it (docs/17 section
   * 7c). `here` answers for the player, once there is a sign of them at this screen.
   */
  private pinged = false

  constructor(
    baseUrl: string,
    readonly link: GameLink,
    private readonly host: SessionHost,
  ) {
    this.client = new MultiplayerClient(baseUrl)
  }

  get isSpectator(): boolean {
    return this.link.seatToken === undefined
  }

  /** Which faction you are, or `null` if you are watching (or have not loaded yet). */
  get faction(): string | null {
    return this.seatFaction
  }

  /** What a browser needs to subscribe to turn notifications, where the server sends them. */
  get pushKey(): string | undefined {
    return this.key
  }

  /** Load the game, then listen for what everyone else does. */
  async join(): Promise<void> {
    await this.resync()
    this.pinged = this.mayBePinged()
    this.openSocket()
  }

  leave(): void {
    this.stopPolling()
    if (this.retry !== null) clearTimeout(this.retry)
    this.retry = null
    const ws = this.socket
    this.socket = null
    try {
      ws?.close()
    } catch {
      /* already gone */
    }
  }

  // --- push -----------------------------------------------------------------

  /**
   * Open the live socket, and fall back to polling if it will not.
   *
   * Failure is not exceptional: a proxy that blocks WebSockets, an origin that has not deployed the
   * route, a `WebSocket` that does not exist in whatever is running this. Every one of those ends in
   * `onclose`, and every one of them is survivable — polling is slower and dearer, not broken. The
   * game must never depend on the socket, which is why `poll` stays.
   */
  private openSocket(): void {
    if (this.gone) return
    if (typeof WebSocket === 'undefined' || typeof location === 'undefined') {
      this.startPolling()
      return
    }
    let ws: WebSocket
    try {
      ws = new WebSocket(this.client.liveUrl(this.link.gameId, location.href))
    } catch {
      this.startPolling()
      return
    }
    this.socket = ws

    ws.onopen = () => {
      if (this.socket !== ws) return
      /*
       * One catch-up read, then stop paying for the timer. This covers the gap between the join
       * read and the socket being live, and — on a reconnect — everything missed while it was down.
       */
      void this.poll().then(() => {
        if (this.socket === ws) this.stopPolling()
      })
    }
    ws.onmessage = (event: MessageEvent) => {
      if (this.socket === ws) this.applyPush(String(event.data))
    }
    ws.onclose = () => {
      if (this.socket !== ws) return
      this.socket = null
      /*
       * Keep the game working first, then try to get the cheap path back. A blip on a three-hour
       * game should not cost the socket for the rest of it, and a reopen that succeeds stops the
       * polling again in `onopen`.
       */
      this.startPolling()
      this.retry = setTimeout(() => this.openSocket(), RETRY_MS)
    }
  }

  /**
   * Apply what the server pushed.
   *
   * The payload is `{ from, entries }` — the entries themselves, not a nudge to go and fetch them,
   * which would put an HTTP request back on every action and give away most of the saving.
   *
   * `from` is what makes it safe to apply blind. Three cases, and the middle one is the common one:
   * a gap means something was missed and replay is the only honest answer; entries we already hold
   * are our own move coming back, since publishing is optimistic and applied locally first.
   */
  private applyPush(raw: string): void {
    let push: { from?: unknown; entries?: unknown; takeBacks?: unknown; names?: unknown; ping?: unknown }
    try {
      push = JSON.parse(raw) as typeof push
    } catch {
      return
    }
    // A rename, which comes alone: the journal is as it was.
    if (push.names !== undefined) {
      this.takeNames(push.names)
      return
    }
    // Play has moved, so whoever was about to be told no longer is, and this names who is now.
    this.pinged = (Array.isArray(push.ping) ? push.ping : [push.ping]).includes(this.seatFaction)
    // A take-back, here or before a missed push: the journal was rewritten, so read it again.
    if (typeof push.takeBacks === 'number' && push.takeBacks !== this.takeBacks) {
      void this.resync()
      return
    }
    const from = push.from
    const entries = push.entries
    if (typeof from !== 'number' || !Array.isArray(entries)) return

    const have = this.host.current()?.state.journal.length ?? 0
    if (from > have) {
      void this.resync()
      return
    }
    const already = have - from
    if (already >= entries.length) return
    for (const entry of entries.slice(already)) {
      this.host.applyRemote(decodeAction(String(entry)))
    }
  }

  private startPolling(): void {
    if (this.timer !== null || this.gone) return
    this.timer = setInterval(() => {
      void this.poll()
    }, POLL_MS)
  }

  private stopPolling(): void {
    if (this.timer !== null) clearInterval(this.timer)
    this.timer = null
  }

  /**
   * Rebuild from the authoritative journal.
   *
   * The whole recovery story, and the reason optimism is affordable. Used on join, and whenever a
   * publish conflicts — replay is exact, so there is no partial state to reconcile.
   */
  async resync(): Promise<void> {
    const tail = await this.client.read(this.link.gameId, 0, this.link.seatToken)
    // A game created before rules versions were recorded is replayed under the one it was played
    // under (`replayCompatible`); every client works out the same one from the same journal.
    const { options, result } = replayCompatible(tail.options as NewGameOptions, [...tail.entries], gameRegistry())
    // The names are the server's, which players change as they play, and never the options' own.
    this.options = withNames(options, cleanNames(tail.names, options.factions))
    this.seatFaction = tail.yourFaction ?? null
    this.takeBacks = tail.takeBacks ?? 0
    this.key = tail.pushKey
    this.host.adopt(this.options, result, tail.record ?? [])
  }

  /** Pass on the names the server gave, if they are not the ones already showing. */
  private takeNames(raw: unknown): void {
    if (this.options === null) return
    const names = cleanNames(raw, this.options.factions)
    if (JSON.stringify(names) === JSON.stringify(this.options.names ?? {})) return
    this.options = withNames(this.options, names)
    this.host.renamed(names)
  }

  /** Ask for anything new and apply it. Called on a timer; safe to call by hand. */
  async poll(): Promise<void> {
    if (this.busy || this.gone) return
    this.busy = true
    try {
      const have = this.host.current()?.state.journal.length ?? 0
      const tail = await this.client.read(this.link.gameId, have)
      this.takeNames(tail.names)
      /*
       * Shorter than we are means an action was taken back; so does a new take-back count, which
       * also covers a take-back followed by a new action at the same length. Either way the
       * journal was rewritten under us, so replay it rather than guess.
       */
      if (tail.length < have || (tail.takeBacks ?? 0) !== this.takeBacks) {
        await this.resync()
        return
      }
      for (const entry of tail.entries) this.host.applyRemote(decodeAction(entry))
      if (tail.entries.length > 0) this.pinged = this.mayBePinged()
    } catch (e) {
      /*
       * Only a 404 stops us. Anything else — a dropped connection, a 500, a proxy hiccup — is
       * transient, and giving up on it would turn a blip into a dead session; the next tick is the
       * recovery.
       *
       * Swallowed rather than rethrown because every caller is `void this.poll()`, so a rethrow
       * becomes an unhandled rejection. That was the old behaviour and it was visible as a steady
       * run of `Uncaught (in promise) ApiError` in the console — noise that said nothing actionable,
       * since the retry already handles it.
       */
      if (e instanceof ApiError && e.status === 404) this.abandon()
    } finally {
      this.busy = false
    }
  }

  /** The game is gone. Stop everything and stay stopped. */
  private abandon(): void {
    this.gone = true
    this.leave()
  }

  /**
   * Publish a move already applied locally.
   *
   * `expectedLength` is the journal length **before** the action, which is what makes a double-tap a
   * no-op server-side. Deliberately not awaited by callers: the move is already on screen, and the
   * only outcome that needs handling is a conflict, which resolves itself by replaying.
   *
   * `among` says that others were asked at the same time. Then a conflict is most likely one of
   * their answers, which leaves this one as good as it was, so it is sent again. Any other conflict
   * means the move was made in a game that has gone on without it.
   */
  async publish(action: Action, expectedLength: number, among = false): Promise<void> {
    if (this.link.seatToken === undefined) return
    const asked = this.asked()
    const outcome = await this.client.append(
      this.link.gameId,
      this.link.seatToken,
      expectedLength,
      encodeAction(action),
      this.takeBacks,
      // One seat goes as it always has, for a server older than the list.
      asked.length > 1 ? asked : asked[0],
    )
    if (outcome.ok) return
    await this.resync()
    if (among) await this.host.again(action)
  }

  /** The seats the game is waiting on, as this client has it. */
  private asked(): readonly string[] {
    const game = this.host.current()
    return game === null ? [] : asksOf(game.continue).map((ask) => ask.faction)
  }

  /**
   * A guess at `pinged` for a client that a push did not tell: one that has just joined, or that is
   * polling. A wrong one costs a request.
   */
  private mayBePinged(): boolean {
    return this.key !== undefined && this.seatFaction !== null && this.asked().includes(this.seatFaction)
  }

  /**
   * The player is at this screen. If their devices were about to be told, say they need not be, and
   * answer `true`.
   */
  here(): boolean {
    if (!this.pinged || this.link.seatToken === undefined) return false
    this.pinged = false
    // Failing costs a notification the player did not need.
    void this.client.seen(this.link.gameId, this.link.seatToken).catch(() => {})
    return true
  }

  /** Tell this browser when the game waits on this seat, or stop telling it. */
  async notify(device: PushSubscriptionJSON, on: boolean): Promise<void> {
    if (this.link.seatToken === undefined) throw new Error('A spectator is never waited on')
    await this.client.notify(this.link.gameId, this.link.seatToken, device, on)
  }

  /**
   * Set this seat's name, or with `''` go back to its color (docs/17 section 7b). Not optimistic,
   * as a move is: nothing waits on it, and the server may refuse it. It throws when the server
   * cannot be reached, and for a spectator, who has no seat to name.
   */
  async rename(name: string): Promise<RenameOutcome> {
    if (this.link.seatToken === undefined) throw new Error('A spectator has no name to set')
    const outcome = await this.client.rename(this.link.gameId, this.link.seatToken, name)
    if (outcome.ok) this.takeNames(outcome.names)
    return outcome
  }

  /**
   * Take back this seat's last action, then read the game again (docs/17 section 7a).
   *
   * Server first, unlike `publish`: a take-back the server refuses must never show, because the
   * other seats would never see it. The answer is replayed whether it was taken or refused,
   * since a refusal means this copy was stale. The count is set before the read so the push that
   * announces this take-back is recognized as already seen.
   */
  async takeBack(expectedLength: number): Promise<void> {
    if (this.link.seatToken === undefined) return
    const outcome = await this.client.undo(this.link.gameId, this.link.seatToken, expectedLength, this.takeBacks)
    if (outcome.ok) this.takeBacks = outcome.takeBacks
    await this.resync()
  }
}
