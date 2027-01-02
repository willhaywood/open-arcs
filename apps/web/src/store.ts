/**
 * The engine is the store. The UI holds no rules knowledge — it renders whatever
 * `Ask(faction, actions)` the engine hands back and calls `apply` when the user picks one.
 * Wired to React with a single useSyncExternalStore. See docs/02 section 6.
 *
 * Undo, save and load are the journal design paying off (docs/11): the store keeps the
 * game options, drives the engine through `applyExternal` so every choice is recorded, and
 * defers undo/save/load to the engine's replay functions.
 */

import {
  UpdateRules,
  applyExternal,
  asksOf,
  botToAct,
  canUpdateRules,
  decodeAction,
  loadGame,
  serializeGame,
  NO_ASKS,
  recordRulesVersion,
  startGame,
  stepBot,
  takeBackLock,
  turnKey,
  undo as engineUndo,
} from '@arcs/engine'
import type {
  Action,
  AskedThisTurn,
  Continue,
  FactionId,
  GameState,
  NewGameOptions,
  RuleResult,
} from '@arcs/engine'
import { EVENT_CONTINUE } from '@arcs/campaign'
import { useSyncExternalStore } from 'react'

import { Session } from './multiplayer/session.js'
import type { RenameOutcome } from './multiplayer/client.js'
import type { SeatView } from './multiplayer/seat.js'
import { keepSeen, keepTold, remember, seenOf, toStartScreen, toldUpTo } from './multiplayer/link.js'
import { dismiss } from './multiplayer/notify.js'
import type { NotifySeat } from './multiplayer/notify.js'
import { takeBackHistory } from './multiplayer/take-backs.js'
import type { TakenBack } from './multiplayer/take-backs.js'
import type { GameLink, Seen } from './multiplayer/link.js'
import { actionKey } from './bot-decision.js'
import { THROW_LIMIT_MS, rolledAt } from './dice-throw.js'
import { stopThrowMs } from './event-dice.js'
import type { BotReply, BotRequest } from './bot-decision.js'
import { isShown, isTold, moveOf, takenBy } from './move-events.js'
import type { Move, MoveEvent } from './move-events.js'
import { ScoringWatch, betweenActs, buildGameHistory, chapterFollows, replayPast, scoringOpen } from './chapter-report.js'
import { cleanNames, playerName, showNames, shownNames, withNames } from './names.js'
import type { PlayerNames } from './names.js'
import { clearAutosave, readAutosave, saveAutosave } from './persist.js'
import { botFor, gameRegistry } from './registry.js'
import { isOwnAffair, isPrivateAsk } from './surfaces.js'
import type { ActEnd, ChapterReport, GameHistory, GamePast } from './chapter-report.js'
import { pastScreens, placeOf } from './past-screens.js'
import type { PastScreen } from './past-screens.js'
import { beatsAfter, beatsSinceTurn, dwell, toTheirs, withMove } from './replay.js'
import type { Beat } from './replay.js'

type Listener = () => void

/**
 * The full-screen moment between chapters or at the game's end, when one is showing.
 *
 * `prevState` rides along with the chapter report because the scoring step destroys its own
 * evidence — the pre-scoring holdings the screen draws (resource tokens, trophies) exist only
 * in the snapshot from before the boundary.
 */
export type Interlude =
  | ChapterScreen
  | { kind: 'gameOver' }
  /** Campaign: the stop between two acts, where the next act is begun (`GameOverScreen`). */
  | { kind: 'actOver' }
  /** One from earlier in the game, opened again, and the one that was showing, to go back to. */
  | { kind: 'past'; shown: PastShown; under: Interlude | null }

type PastShown = ChapterScreen | { readonly kind: 'act'; readonly end: ActEnd }

interface ChapterScreen {
  readonly kind: 'chapter'
  readonly report: ChapterReport
  readonly prevState: GameState
}

/** Milliseconds between bot actions — slow enough that each on-board event reads. */
const BOT_PACE = 1500

/** Milliseconds between two marks of other players' moves that arrive together. */
export const MARK_GAP = 1200

/** How many of other players' moves wait to be marked. For more, a replay is offered instead. */
export const MOST_WAITING = 8

/**
 * Decisions a bot seat may take in one turn before the store stops trusting it.
 *
 * Some bot configurations can livelock: the easy mirror on three-player seed 126 bounces between
 * the Prelude's Arrange and the arrange board's Done forever, and the arena has caught catapult
 * loops in standard play. `runBots` has a stuck cap; the store had none, so in a browser such a
 * game simply never ended. The longest real turn measured is 36 decisions (26 games, every level,
 * two to four players), so 200 cannot fire on legitimate play.
 */
export const BOT_TURN_CAP = 200

/** The ways on from something the table reads (`toBeRead`). */
const TO_READ: readonly string[] = [EVENT_CONTINUE, 'campaign/act-setup']

/**
 * The exits a capped turn takes, in order — each one ends the step it is offered at without
 * choosing anything new. Once a turn passes the cap every later ask in it takes an exit when one is
 * offered, so a loop with several entry points still drains to the end of the turn.
 */
const STUCK_EXITS = [
  'turn/prelude-done',
  'resources/arrange-done',
  'action/skip',
  'battle/cancel',
  'action/back',
  'ambition/skip-declare',
  'turn/end',
  'turn/pass',
]

/** The exit a capped bot turn should take at this ask, if it offers one. */
export function stuckExit(result: RuleResult): Action | undefined {
  const c = result.continue
  if (c.kind !== 'ask') return undefined
  for (const type of STUCK_EXITS) {
    const exit = c.actions.find((a) => a.type === type)
    if (exit !== undefined) return exit
  }
  return undefined
}

/** Moves made while a joined game's player was away, which they are offered a replay of. */
export interface Missed {
  readonly beats: readonly Beat[]
  /** What they last saw: the game as they looked at it here, a move of their own, or nothing. */
  readonly since: 'looked' | 'moved' | 'start'
}

/** A replay that is on: the beat on screen, and whether it goes on to the next by itself. */
export interface Replay {
  readonly beats: readonly Beat[]
  readonly at: number
  readonly playing: boolean
}

/** A take-back to announce over the map, keyed so the notice can tell the new from the shown. */
export interface TakeBackNotice {
  readonly key: number
  readonly taken: TakenBack
}

class GameStore {
  private result: RuleResult | null = null
  private options: NewGameOptions | null = null
  private readonly registry = gameRegistry()
  private readonly listeners = new Set<Listener>()

  /**
   * The multiplayer session, when this game is a joined one.
   *
   * `null` for a local hotseat game, which stays the default and the way the rules are tested
   * (docs/17 section 7). Multiplayer is a second mode, not a replacement — so everything below has
   * to behave identically when this is null, and the two hooks that use it are the only places that
   * know it exists.
   */
  private session: Session | null = null

  /** Every take-back in the joined game, rebuilt from the server's record (`take-backs.ts`). */
  private takeBackList: readonly TakenBack[] = []
  /** Take-backs by other seats that arrived while this client watched, for the notice. */
  private noticeList: readonly TakeBackNotice[] = []
  private noticeKey = 0
  /**
   * Set while this client's own take-back is with the server, so a double-click cannot send it
   * twice. Not shown: the screen redraws when the game changes, and this clears after that.
   */
  private takingBack = false
  /** The lock on the last action, worked out once per game state: it costs a replay. */
  private lockOfLast: { readonly result: RuleResult; readonly lock: string | undefined } | null = null

  subscribe = (cb: Listener): (() => void) => {
    this.listeners.add(cb)
    return () => this.listeners.delete(cb)
  }

  getSnapshot = (): RuleResult | null => this.result

  /**
   * How many games have been started this session.
   *
   * Two games from the same seed are identical in state, so nothing the engine holds can tell them
   * apart — which is a problem for anything that should replay per game rather than per position.
   * The draft's deal animation keys off this; see `DraftScreen`.
   */
  generation = 0

  // --- bot seats ------------------------------------------------------------

  /**
   * Bot turns always run, paced so a human can follow (docs/19 section 2a) — the step/take-over
   * panel is gone; the pacing plus the on-board event visuals (`move-events.ts`) are the whole
   * presentation. Presentation only — none of it reaches the journal, so a paced game and a
   * skipped one produce identical saves.
   */
  /**
   * The last few moves of a bot, or in a joined game of the other players, drawn on the board and
   * the side surfaces as they happen.
   */
  moveEvents: MoveEvent[] = []
  private nextEventId = 1

  /**
   * Other players' moves that are not on the board yet, and how many entries the journal had before
   * each. A few can arrive at once, as when a phone wakes, and all drawn together none could be
   * read. They also wait while the map cannot be seen (`unseen`).
   */
  private toMark: readonly (Move & { readonly after: number })[] = []
  /** Set while a mark has been up for less than `MARK_GAP`. */
  private marking: ReturnType<typeof setTimeout> | null = null

  /** Put a move on the board. The caller tells the surfaces (`emitMoves`). */
  private mark(move: Move): void {
    this.moveEvents = [...this.moveEvents.slice(-7), { ...move, id: this.nextEventId++, at: performance.now() }]
  }

  /** The map can be seen again: go on with the moves that wait, or with the replay. */
  private goOnShowing(): void {
    this.markNext()
    if (this.replayTimer === null) this.runReplay()
  }

  /** Mark the next of the moves that wait, if the player can see it. */
  private markNext(): void {
    if (this.unseen() || this.replay !== null) return
    const [move, ...rest] = this.toMark
    if (move !== undefined && this.marking === null) {
      this.toMark = rest
      this.mark(move)
      this.emitMoves()
      this.marking = setTimeout(() => {
        this.marking = null
        this.markNext()
      }, MARK_GAP)
    }
    this.noteSeen()
  }

  /** Whether the map cannot be seen, with the page hidden or the end of a chapter over it. */
  private unseen(): boolean {
    return this.interlude !== null || (typeof document !== 'undefined' && document.hidden)
  }

  /**
   * Take every mark off the board, and end a replay: the position they were made in is not the game
   * any more.
   */
  private clearMarks(): void {
    this.moveEvents = []
    this.toMark = []
    if (this.marking !== null) clearTimeout(this.marking)
    this.marking = null
    this.missed = null
    this.replay = null
    this.holdReplay()
  }

  // --- replay ---------------------------------------------------------------

  /*
   * A joined game's player is away for most of it. What the others did meanwhile can be played on
   * the board, from the journal (`replay.ts`): it is offered when they come back, and asked for at
   * any time. Presentation only, and only here: the game goes on underneath, and nothing about it
   * is sent.
   */
  missed: Missed | null = null
  replay: Replay | null = null
  private replayTimer: ReturnType<typeof setTimeout> | null = null

  /** How much of the joined game this player has seen, here or by making a move of their own. */
  private seen: Seen | null = null

  /** All that has happened by now is seen, but for what waits to be marked or is on offer. */
  private noteSeen(): void {
    if (this.session === null || this.result === null || this.missed !== null) return
    const entries = this.toMark[0]?.after ?? this.result.state.journal.length
    const takeBacks = this.takeBackList.length
    if (this.seen?.entries === entries && this.seen.takeBacks === takeBacks) return
    this.seen = { entries, takeBacks }
    keepSeen(this.session.link.gameId, this.seen)
  }

  /**
   * Offer what the others did since this player last saw the game, if they did anything. `record`
   * is its take-backs: what was seen and then taken back is seen as far as the first of them.
   */
  private lookForMissed(gameId: string, record: readonly { readonly at: number }[]): void {
    if (this.result === null || this.options === null) return
    const { journal } = this.result.state
    const seat = this.seatFaction()
    const kept = this.seen ?? seenOf(gameId)
    const looked = kept === undefined ? 0 : Math.min(kept.entries, ...record.slice(kept.takeBacks).map((t) => t.at))
    // A move of their own, wherever they made it, was made with what came before it on screen.
    let moved = journal.length
    while (moved > 0 && decodeAction(journal[moved - 1]!)['faction'] !== seat) moved--
    // Somebody who has never been here and holds no seat has missed nothing.
    if (seat !== null || kept !== undefined) {
      this.offer(Math.max(looked, moved), moved > looked ? 'moved' : kept === undefined ? 'start' : 'looked')
    }
    this.markNext()
  }

  /** Offer the moves after the journal's first `from` entries, if any is another player's. */
  private offer(from: number, since: Missed['since']): void {
    if (this.result === null || this.options === null) return
    const { journal } = this.result.state
    const beats = from < journal.length ? beatsAfter(this.options, journal, from, this.registry) : []
    this.missed = toTheirs(beats, this.seatFaction()).length === 0 ? null : { beats, since }
    this.emit()
  }

  /** Leave what was missed unwatched. */
  dismissMissed(): void {
    this.missed = null
    this.emit()
    this.markNext()
  }

  /** Whether another player has made a move, for a replay to show. A local game has none. */
  canReplay(): boolean {
    if (this.session === null || this.result === null) return false
    const seat = this.seatFaction()
    return this.result.state.journal.some((entry) => decodeAction(entry)['faction'] !== seat)
  }

  replayMissed(): void {
    if (this.missed !== null) this.playBeats(this.missed.beats)
  }

  /** Replay the moves since this player's last turn, whether or not they have seen them. */
  replayTurn(): void {
    if (this.session === null || this.result === null || this.options === null) return
    this.playBeats(beatsSinceTurn(this.options, this.result.state.journal, this.seatFaction(), this.registry))
  }

  private playBeats(beats: readonly Beat[]): void {
    if (beats.length === 0) return
    this.missed = null
    this.showBeat({ beats, at: 0, playing: true })
  }

  /** The beat before the one on screen, or after it. */
  stepReplay(by: 1 | -1): void {
    if (this.replay !== null) this.toBeat(this.replay.at + by)
  }

  /** Go to a beat of the replay. Whoever picks one has it wait for them. */
  toBeat(at: number): void {
    const { replay } = this
    if (replay?.beats[at] !== undefined) this.showBeat({ ...replay, at, playing: false })
  }

  toggleReplay(): void {
    if (this.replay === null) return
    this.replay = { ...this.replay, playing: !this.replay.playing }
    this.emit()
    this.runReplay()
  }

  /** Back to the game as it is now, with all of it seen. */
  endReplay(): void {
    this.replay = null
    this.moveEvents = []
    this.holdReplay()
    this.emitMoves()
    this.markNext()
  }

  private showBeat(replay: Replay): void {
    this.replay = replay
    const { faction, action, lines } = replay.beats[replay.at]!
    // Its mark stays for as long as the beat does.
    this.moveEvents = [{ faction, action, lines, id: this.nextEventId++, at: Infinity }]
    this.emitMoves()
    this.runReplay()
  }

  /** Set the next beat to come, if the replay is playing and can be seen. */
  private runReplay(): void {
    this.holdReplay()
    const { replay } = this
    if (replay === null || !replay.playing || this.unseen()) return
    this.replayTimer = setTimeout(() => {
      this.replayTimer = null
      if (this.unseen()) return
      if (replay.at + 1 < replay.beats.length) this.showBeat({ ...replay, at: replay.at + 1 })
      else this.endReplay()
    }, dwell(replay.beats[replay.at]!))
  }

  private holdReplay(): void {
    if (this.replayTimer !== null) clearTimeout(this.replayTimer)
    this.replayTimer = null
  }

  /** The seat this client plays in a joined game, or `null` for a spectator. */
  private seatFaction(): FactionId | null {
    const view = this.seatView()
    return view.kind === 'seat' ? view.faction : null
  }

  private timer: ReturnType<typeof setTimeout> | null = null

  /**
   * Where a bot's decision is computed: a Worker, so the page goes on animating and answering
   * clicks while a bot thinks. Most decisions take milliseconds, but a dice menu can take a bot
   * many seconds, and on this thread each of those was a frozen page.
   *
   * Made at the first decision, so a game with no bot seats never loads it, and ended whenever a
   * decision is dropped (`cancelBotStep`). One Worker, one decision at a time.
   */
  private worker: Worker | null = null

  /**
   * Set once the Worker has let the store down: its script did not load (a tab opened before a
   * deploy asks for a file the deploy replaced), it threw, or it named an action this position
   * does not offer. Bots then think here for the rest of the session — a page that freezes while
   * a bot thinks is a worse game, and one whose bots never move is not a game.
   */
  private workerFailed = false

  /** The decision the Worker is on, and the position it is for. */
  private thinking: { readonly prev: RuleResult; readonly faction: FactionId } | null = null

  /**
   * Questions already put to the seat currently acting, so a bot can tell re-entry from progress.
   *
   * Threaded here as well as in the arena's loop because a livelocked bot in the browser is a frozen
   * tab, which is the worst place to discover it. `stepBot` handles the turn boundary itself; the
   * store only has to drop it when the position is *rebuilt*, since after an undo or a load the
   * history describes a game that no longer exists.
   */
  private botAsked: AskedThisTurn = NO_ASKS

  private forgetBotTurn(): void {
    this.botAsked = NO_ASKS
    this.botTurnSteps = { turn: '', steps: 0 }
  }

  /** Bot decisions taken in the current turn, for `BOT_TURN_CAP`. */
  private botTurnSteps = { turn: '', steps: 0 }

  /**
   * Bumped whenever the event feed the surfaces draw changes.
   *
   * `getSnapshot` returns `this.result`, so `useSyncExternalStore` compares object identity and
   * bails out when the position has not moved. The feed can change without the position moving: a
   * move that waited to be marked is one the game has long since taken. A separate primitive
   * snapshot is what makes that visible.
   */
  movesVersion = 0

  private emitMoves(): void {
    this.movesVersion += 1
    this.emit()
  }

  getMovesSnapshot = (): number => this.movesVersion

  /** Whose turn it is, if a bot should take it. */
  botTurn(): FactionId | undefined {
    if (this.result === null || this.toBeRead()) return undefined
    return botToAct(this.result, this.options?.bots)
  }

  /**
   * Whether all that is asked is to go on from something the table reads: an event's stop, or the
   * screen between two acts. It waits for a person, whoever it is asked of, as a bot would turn the
   * page before they had read it. With a bot in every seat nobody is reading.
   */
  private toBeRead(): boolean {
    const c = this.result?.continue
    return c?.kind === 'ask' && c.actions.every((a) => TO_READ.includes(a.type)) && !this.allBots()
  }

  /** The seats played by bots, for surfaces that must not treat them as local players. */
  botSeats(): readonly FactionId[] {
    return this.options?.bots ?? []
  }

  // --- interludes -----------------------------------------------------------

  /*
   * Chapter scoring happens inside a single engine step — the milestone never surfaces as a
   * continue — so the store watches for the boundary itself: every path that moves the position
   * hands its before/after pair to `detectInterlude`. A scoring in Act III that asks a player
   * something is told once they have answered (`ScoringWatch`). Presentation only, like the bot
   * events: nothing here reaches the journal.
   */
  interlude: Interlude | null = null
  private interludeVersion = 0
  /** Made anew with each game opened, so that one's scoring is never told in another. */
  private scoring = new ScoringWatch()
  getInterludeSnapshot = (): number => this.interludeVersion

  private openInterlude(v: Interlude): void {
    this.interlude = v
    this.interludeVersion += 1
    this.emit()
  }

  private clearInterlude(): void {
    if (this.interlude === null) return
    this.interlude = null
    this.interludeVersion += 1
  }

  /** Close the screen and, after a beat, let the bots play on. */
  dismissInterlude(): void {
    const under = this.interlude?.kind === 'past' ? this.interlude.under : null
    // In a joined game the next act may have been begun meanwhile.
    if (under !== null && (under.kind !== 'actOver' || (this.result !== null && betweenActs(this.result.continue)))) {
      this.openInterlude(under)
      return
    }
    this.clearInterlude()
    this.noteTold()
    this.emit()
    this.goOnShowing()
    this.scheduleBot(BOT_PACE * 2)
  }

  /** The "View summary" path: a finished game's screen can always be brought back. */
  reopenGameOver(): void {
    if (this.result?.state.isOver === true) this.openInterlude({ kind: 'gameOver' })
    else if (this.result !== null && betweenActs(this.result.continue)) this.openInterlude({ kind: 'actOver' })
  }

  /** The last replay for `openPast`, and the game it was of. A campaign's takes half a second. */
  private past: { options: NewGameOptions; journal: readonly string[]; found: GamePast } | null = null

  /** Open a screen from earlier in the game again. The bots wait under it, as under any other. */
  openPast(screen: PastScreen): void {
    if (screen.chapter === null && screen.act === this.result?.state.act) return this.reopenGameOver()
    const shown = this.findPast(screen)
    if (shown === undefined) return
    this.cancelBotStep()
    this.openInterlude({ kind: 'past', shown, under: this.interlude?.kind === 'past' ? this.interlude.under : this.interlude })
  }

  /**
   * In a joined game, show the last chapter or act to end if it was never closed in this browser:
   * its player was away, or left with it open. A browser new to the game is not told of what ended
   * before it came.
   */
  private showMissed(gameId: string): void {
    if (this.result === null) return
    const last = pastScreens(this.result).at(-1)
    const shown = last !== undefined && placeOf(last) > (toldUpTo(gameId) ?? Infinity) ? this.findPast(last) : undefined
    if (shown === undefined) this.noteTold()
    else this.openInterlude(shown.kind === 'chapter' ? shown : { kind: 'past', shown, under: null })
  }

  /** In a joined game, remember that all that has ended by now has been shown here. */
  private noteTold(): void {
    if (this.session === null || this.result === null) return
    keepTold(this.session.link.gameId, placeOf(pastScreens(this.result).at(-1)))
  }

  /** What a screen from earlier in the game showed, or `undefined` if there was no such screen. */
  private findPast({ act, chapter }: PastScreen): PastShown | undefined {
    if (this.result === null || this.options === null) return undefined
    const { options, registry } = this
    const { state } = this.result
    const find = ({ chapters, ends }: GamePast): PastShown | undefined => {
      const scored = chapters.find(({ report: r }) => r.act === act && r.chapter === chapter)
      if (scored !== undefined) return { kind: 'chapter', report: scored.report, prevState: scored.from }
      const end = chapter === null ? ends.find((e) => e.state.act === act) : undefined
      return end === undefined ? undefined : { kind: 'act', end }
    }
    // What has been told stays told as the journal grows. An Undo may have taken some of it back.
    const { past } = this
    const kept = past !== null && past.options === options && past.journal.every((a, i) => a === state.journal[i])
    let shown = kept ? find(past.found) : undefined
    if (shown === undefined) {
      const found = replayPast(options, state.journal, registry)
      this.past = { options, journal: state.journal, found }
      shown = find(found)
    }
    return shown
  }

  /** Whether every seat is a bot — the interlude auto-dismisses then, so the show keeps rolling. */
  allBots(): boolean {
    const bots = this.botSeats()
    return this.result !== null && this.result.state.factions.every((f) => bots.includes(f))
  }

  /**
   * Every chapter's scoring, rebuilt from the journal. Only meaningful once the game is over, or
   * in a campaign between two acts.
   */
  history(): GameHistory | null {
    if (this.result === null || this.options === null) return null
    if (!this.result.state.isOver && !betweenActs(this.result.continue)) return null
    return buildGameHistory(this.options, this.result.state.journal, this.registry)
  }

  /**
   * Open the right screen for the boundary just crossed, if one was. Returns true when a chapter
   * interlude opened — the caller must then *not* re-arm the bot timer, so play holds under the
   * screen; `dismissInterlude` re-arms it.
   *
   * Game over needs no pause (there is no next bot move) and takes precedence: the final
   * chapter's scoring never bumps the counter and appears inside the game-over history instead
   * of as a second stacked screen.
   */
  private detectInterlude(prev: RuleResult, remote = false): boolean {
    const next = this.result
    if (next === null) return false
    // The screen between two acts closes as the next act is begun from it. One that another client
    // began leaves it to be read, as an act that is over.
    if (this.interlude?.kind === 'actOver' && !betweenActs(next.continue)) {
      this.clearInterlude()
      if (remote) this.openPast({ act: prev.state.act, chapter: null })
      else this.noteTold()
      this.emit()
    }
    const behind = this.boundaryCrossed(prev, next)
    if (behind === null) return false
    if (behind.kind === 'chapter') this.cancelBotStep()
    this.openInterlude(behind)
    return behind.kind === 'chapter'
  }

  /** The chapter's or the game's end between two positions, as the screen it calls for. */
  private boundaryCrossed(prev: RuleResult, next: RuleResult): Interlude | null {
    if (this.options !== null && scoringOpen(prev) && !this.scoring.waiting) {
      this.scoring = ScoringWatch.replayed(this.options, prev.state.journal, this.registry)
    }
    const scored = this.scoring.step(prev, next)
    if (next.state.isOver && !prev.state.isOver) return { kind: 'gameOver' }
    if (betweenActs(next.continue) && !betweenActs(prev.continue)) return { kind: 'actOver' }
    // An act's last chapter is told with the act's end, after what the Intermission asks.
    if (scored !== null && chapterFollows(scored.from, next)) {
      // The hold is enforced by the caller, not left to chance: any timer already armed when
      // the boundary is crossed would play a move under the screen.
      return {
        kind: 'chapter',
        report: scored.report,
        prevState: scored.from,
      }
    }
    return null
  }

  /**
   * Whether bot seats may run at all.
   *
   * **False in a joined game, deliberately.** Bot moves are applied by `playBot`, which sets
   * state directly rather than going through `apply` — so they would never reach the publish hook.
   * Every client would compute its own bot move, keep it locally, and then append the server's
   * entries on top of it: divergence, silently, with no error anywhere.
   *
   * docs/17 section 6a has the real design — whichever client notices a bot's turn computes and
   * posts it, with the `expectedLength` check making the race harmless. It also names the price:
   * the bot must be **deterministic** given observed state and a journal-derived seed, or two
   * clients disagree and the game forks by who posted first. That is true of the current evaluator
   * and not of a rollout bot, so it is a decision to make rather than an oversight to fix quietly.
   *
   * Until then, refusing to run is the honest behaviour. A missing feature is recoverable; a
   * corrupted journal is not.
   */
  botsAvailable(): boolean {
    return this.session === null
  }

  /**
   * One bot decision, taken on this thread and applied before this returns.
   *
   * The pacing timer hands the same step to the Worker; this is that step where there is none —
   * under Node, which is how the store is tested.
   */
  stepBotOnce(): void {
    this.takeBotStep(false)
  }

  private takeBotStep(offThread: boolean): void {
    if (this.result === null || !this.botsAvailable()) return
    const faction = this.botTurn()
    if (faction === undefined) return
    const prev = this.result
    const turn = turnKey(prev.state)
    const steps = this.botTurnSteps.turn === turn ? this.botTurnSteps.steps + 1 : 1
    this.botTurnSteps = { turn, steps }
    const exit = steps > BOT_TURN_CAP ? stuckExit(prev) : undefined
    if (exit !== undefined) {
      if (steps === BOT_TURN_CAP + 1) {
        console.warn(`${faction}'s bot took ${BOT_TURN_CAP} decisions in one turn; taking exits until it ends`)
      }
      this.playBot(prev, faction, exit, applyExternal(prev, exit, this.registry))
      return
    }
    const worker = offThread ? this.botWorker() : null
    if (worker === null || this.options === null) {
      this.decideHere(prev, faction)
      return
    }
    // The journal, not the position: a `GameState` cannot be posted (bot-decision.ts).
    const request: BotRequest = {
      options: this.options,
      journal: prev.state.journal,
      faction,
      asked: this.botAsked,
    }
    this.thinking = { prev, faction }
    worker.postMessage(request)
  }

  /** Decide on this thread: the call the Worker makes, on the position already held here. */
  private decideHere(prev: RuleResult, faction: FactionId): void {
    const out = stepBot(prev, botFor(this.options), faction, this.registry, this.botAsked)
    this.botAsked = out.asked
    this.playBot(prev, faction, out.decision.action, out.result)
  }

  /** Put a bot's action on the board: the position, its event, the autosave and the next beat. */
  private playBot(prev: RuleResult, faction: FactionId, action: Action, next: RuleResult): void {
    this.result = next
    // A secret choice is not told: its action names what only its chooser may know, such as the
    // planet the Pathfinder's Portal is on.
    if (!isPrivateAsk([action])) this.mark(moveOf(faction, action, prev, next))
    this.emitMoves()
    this.persist()
    // A chapter interlude holds the game: the timer re-arms when it is dismissed.
    if (!this.detectInterlude(prev)) this.scheduleBot()
  }

  /** The Worker to hand a decision to, or `null` to decide here. */
  private botWorker(): Worker | null {
    if (this.workerFailed || typeof Worker === 'undefined') return null
    if (this.worker === null) {
      const worker = new Worker(new URL('./bot-worker.ts', import.meta.url), { type: 'module' })
      // A Worker the store has ended may still deliver what it had already sent; only the
      // current one is listened to.
      worker.onmessage = (event: MessageEvent<BotReply>) => {
        if (this.worker === worker) this.onBotReply(event.data)
      }
      worker.onerror = (event) => {
        if (this.worker === worker) this.failBotWorker(event.message || 'its script did not load')
      }
      this.worker = worker
    }
    return this.worker
  }

  private onBotReply(reply: BotReply): void {
    const thinking = this.thinking
    if (thinking === null) return
    /*
     * An answer about a position that is no longer the game is dropped. Every path that moves the
     * position ends the decision in flight first (`cancelBotStep`), so this should never fire —
     * but applying a bot's action to a position the player has since left would put the old game
     * back on the board, and one comparison rules that out.
     */
    if (this.result !== thinking.prev) {
      this.thinking = null
      return
    }
    const { prev, faction } = thinking
    // The action is taken from this position's own offers, so the journal only ever gains one
    // the engine on this thread put up.
    const offered = prev.continue.kind === 'ask' ? prev.continue.actions : []
    const action = 'action' in reply ? offered.find((a) => actionKey(a) === reply.action) : undefined
    if (!('action' in reply) || action === undefined) {
      this.failBotWorker('error' in reply ? reply.error : `${reply.action} is not on offer`)
      return
    }
    this.thinking = null
    this.botAsked = reply.asked
    this.playBot(prev, faction, action, applyExternal(prev, action, this.registry))
  }

  /** Stop using the Worker, and take the decision it was on here instead. */
  private failBotWorker(reason: string): void {
    console.warn(`The bot Worker failed (${reason}); bots now think on the page's own thread`)
    this.workerFailed = true
    const thinking = this.thinking
    this.thinking = null
    this.worker?.terminate()
    this.worker = null
    if (thinking !== null && this.result === thinking.prev) this.decideHere(thinking.prev, thinking.faction)
  }

  /**
   * Queue the next bot action.
   *
   * Cleared on every state change so undo, load and a new game cannot leave a timer running into a
   * position it was not scheduled for — the bug that turns a paced bot into one that plays a move
   * you already took back.
   */
  private scheduleBot(delay: number = this.botPace()): void {
    this.cancelBotStep()
    // See `botsAvailable` — a bot seat in a joined game would diverge silently.
    if (!this.botsAvailable()) return
    if (this.botTurn() === undefined) return
    this.timer = setTimeout(() => {
      this.timer = null
      this.takeBotStep(true)
    }, delay)
  }

  /**
   * No wait before a bot sees to its resource slots, or decides whether to call a Summit: nothing
   * on the map moves for either.
   */
  private botPace(): number {
    const c = this.result?.continue
    const still = c?.kind === 'ask' && (isOwnAffair(c.actions) || c.actions.some((a) => a.type.startsWith('resources/arrange-')))
    if (still) return 0
    if (this.diceThrown()) return THROW_LIMIT_MS
    // A table of bots goes on from an event's stops by itself, and not with the dice in the air.
    return this.result === null ? BOT_PACE : Math.max(BOT_PACE, stopThrowMs(this.result.state, this.result.continue))
  }

  /** Whether the last action rolled dice, still in the air when a bot's next is usually due. */
  private diceThrown(): boolean {
    const state = this.result?.state
    const entry = (state?.journal.length ?? 0) - 1
    if (state?.lastRoll === undefined || !/^(battle\/(re)?roll|rifles\/roll)\(/.test(state.journal[entry] ?? '')) return false
    return rolledAt(state.journal, entry, state.lastRoll.dice.length).thrown.length > 0
  }

  /**
   * Drop the bot step that is pending: the pacing timer, or the decision the Worker is on.
   *
   * A decision in flight cannot be interrupted, so its Worker is ended and the next decision
   * starts another. Nothing then waits behind an answer nobody wants, and a slow decision the
   * player undid stops costing them a core.
   */
  private cancelBotStep(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
    if (this.thinking !== null) {
      this.thinking = null
      this.worker?.terminate()
      this.worker = null
    }
  }

  // --- multiplayer ----------------------------------------------------------

  /**
   * Join a game over the network. The session owns polling; this owns the state it writes into.
   */
  async joinSession(baseUrl: string, link: GameLink): Promise<void> {
    this.leaveSession()
    this.cancelBotStep()
    // The first read is the join; take-backs it finds are history, not news.
    let joined = false
    const session = new Session(baseUrl, link, {
      current: () => this.result,
      adopt: (options, result, record) => {
        const history = takeBackHistory(options, result.state.journal, record, this.registry)
        if (joined) {
          const fresh = history.slice(this.takeBackList.length).filter((t) => t.faction !== session.faction)
          this.noticeList = [...this.noticeList, ...fresh.map((taken) => ({ key: this.noticeKey++, taken }))]
        }
        joined = true
        this.takeBackList = history
        this.play(options)
        this.scoring = new ScoringWatch()
        this.result = result
        this.generation += 1
        this.clearMarks()
        this.clearInterlude()
        this.emit()
        // Adopting a finished game shows its summary, same as loading one.
        if (result.state.isOver) this.openInterlude({ kind: 'gameOver' })
        else if (betweenActs(result.continue)) this.openInterlude({ kind: 'actOver' })
        else this.showMissed(link.gameId)
        this.lookForMissed(link.gameId, record)
      },
      applyRemote: (action) => {
        if (this.result === null) return
        /*
         * The second hook. Identical to `apply` except that it does **not** publish — an action that
         * arrived from the server must not be sent back to it, which would append it twice.
         */
        const prev = this.result
        this.result = applyExternal(prev, action, this.registry)
        this.emit()
        const actor = takenBy(prev, action)
        if (actor === session.faction) this.caughtUp()
        else if (actor !== undefined) this.takeIn(prev, action, moveOf(actor, action, prev, this.result))
        // Screens show for every client; dismissal is local. Bots are off in joined games.
        this.detectInterlude(prev, true)
        this.markNext()
      },
      again: (action) => {
        const offers = this.result === null ? [] : asksOf(this.result.continue).flatMap((ask) => ask.actions)
        const offer = offers.find((a) => actionKey(a) === actionKey(action))
        return offer === undefined ? Promise.resolve() : this.apply(offer)
      },
      renamed: (names) => {
        if (this.options === null) return
        this.play(withNames(this.options, names))
        this.emit()
      },
    })
    this.session = session
    remember(link)
    await session.join()
  }

  /**
   * This player has made a move, here or on another of their devices, so they have seen enough of
   * what they missed.
   */
  private caughtUp(): void {
    this.toMark = []
    if (this.replay !== null) this.endReplay()
    if (this.missed !== null) {
      this.missed = null
      this.emit()
    }
    this.noteSeen()
  }

  /** Another player's move has arrived: it waits to be marked, and joins those on offer. */
  private takeIn(prev: RuleResult, action: Action, move: Move): void {
    if (this.result === null) return
    if (this.missed !== null) {
      this.missed = { ...this.missed, beats: withMove(this.missed.beats, prev, action, this.result) }
      this.emit()
    }
    // Those on offer are marked as well only if they are seen as they are made.
    const waits = this.unseen() || this.replay !== null
    if (!isTold(move) || !isShown(move) || (this.missed !== null && waits)) return
    this.toMark = [...this.toMark, { ...move, after: prev.state.journal.length }]
    if (this.toMark.length <= MOST_WAITING) return
    // Too many to mark one after another over a board that has long moved on.
    const first = this.toMark[0]!.after
    const from = this.replay === null ? (this.seen?.entries ?? first) : first
    this.toMark = []
    if (this.missed === null) this.offer(from, 'looked')
  }

  leaveSession(): void {
    this.session?.leave()
    this.session = null
    this.seen = null
    this.takeBackList = []
    this.noticeList = []
  }

  /** Every take-back in the joined game, oldest first. Empty when playing locally. */
  takenBack(): readonly TakenBack[] {
    return this.takeBackList
  }

  /** Other seats' take-backs that arrived while this client watched, oldest first. */
  takeBackNotices(): readonly TakeBackNotice[] {
    return this.noticeList
  }

  /** The joined game's link, or `null` when playing locally. */
  sessionLink(): GameLink | null {
    return this.session?.link ?? null
  }

  /** The joined game, for turning its notifications on and off (docs/17 section 7c). */
  notifySeat(): NotifySeat | null {
    return this.session
  }

  /** The player is at this screen, so nothing needs to tell them that it is their turn. */
  here(): void {
    this.goOnShowing()
    if (this.session?.here() === true) void dismiss(this.session.link.gameId)
  }

  /** A spectator holds no seat and may watch only. */
  isSpectator(): boolean {
    return this.session?.isSpectator ?? false
  }

  /**
   * What this client is: playing every seat, holding one, or watching.
   *
   * The one question the whole seat boundary is built on, and it is three-valued on purpose —
   * "hotseat" and "spectator" both mean "no single faction" and want opposite behaviour. Which
   * faction a token belongs to is answered by the server, because the token is opaque and the
   * client cannot decode it (`session.ts`).
   */
  seatView(): SeatView {
    if (this.session === null) return { kind: 'hotseat' }
    const faction = this.session.faction
    // Before the join read lands there is no seat to name; watching is the safe reading of that.
    /*
     * The one cast in the seat boundary, and the right place for it: the server answers with a
     * plain string because it must not import the engine's `FactionId` (docs/17 rule 4), so this is
     * where an untyped wire value becomes a domain type.
     */
    return faction === null ? { kind: 'spectator' } : { kind: 'seat', faction: faction as FactionId }
  }

  /**
   * Whether this client may take `action` itself.
   *
   * Always true in a hotseat game — playing every seat is the point of hotseat, and the rules are
   * tested through it. In a joined game it is true only for your own faction: a spectator may take
   * nothing, and neither may you on someone else's behalf.
   *
   * The check is here rather than only in the components because of *optimism*. A move is applied
   * locally before it is published (`session.ts`), so an action that the server would reject must
   * never be applied either — otherwise the board shows a move that no other client will ever see,
   * and it survives until the next resync. Refusing at the door keeps local and remote in step.
   */
  mayAct(action: Action): boolean {
    const view = this.seatView()
    if (view.kind === 'hotseat') return true
    if (view.kind === 'spectator') return false
    const actor = action['faction']
    // An action with no actor is engine-internal, not a player's move, so the seat says nothing.
    return typeof actor !== 'string' || actor === view.faction
  }

  start(options: NewGameOptions): void {
    // Starting a local game abandons any joined one; they are different games by definition.
    this.leaveSession()
    this.cancelBotStep()
    this.forgetBotTurn()
    // A new game keeps the rules it begins under, so its save replays after they change.
    const recorded = recordRulesVersion(options)
    this.play(recorded)
    this.scoring = new ScoringWatch()
    this.generation += 1
    this.result = startGame(recorded, this.registry)
    this.clearMarks()
    this.clearInterlude()
    this.emit()
    this.persist()
    this.scheduleBot()
  }

  /**
   * Take `action`. The promise is the publish in a joined game, settled once the server has
   * answered, and already settled otherwise. Only `continueAll` waits on it.
   */
  apply(action: Action): Promise<void> {
    if (this.result === null) return Promise.resolve()
    if (!this.mayAct(action)) return Promise.resolve()
    this.cancelBotStep()
    this.caughtUp()
    /*
     * The first hook. Read the length *before* applying: that is what the server compares against,
     * and it is what makes a double-tap or a stale tab a no-op rather than a duplicated action.
     */
    const expectedLength = this.result.state.journal.length
    const prev = this.result
    this.result = applyExternal(prev, action, this.registry)
    this.emit()
    /*
     * Published without waiting. The move is already on screen, and the only outcome needing a
     * response is a conflict — which `Session.publish` resolves by replaying the authoritative
     * journal, so there is nothing here to await or unwind.
     */
    const sent = this.session?.publish(action, expectedLength, asksOf(prev.continue).length > 1) ?? Promise.resolve()
    this.persist()
    // A human's own action can end the chapter too; the interlude then holds the bots.
    if (!this.detectInterlude(prev)) this.scheduleBot()
    return sent
  }

  /**
   * Bring the game up to the newest rules (`canUpdateRules`), for everyone in it. Any seat may, on
   * anyone's turn. Playing locally, it is put down to whoever is asked.
   */
  updateRules(): void {
    if (this.result === null || !canUpdateRules(this.result) || this.result.continue.kind !== 'ask') return
    const view = this.seatView()
    if (view.kind === 'spectator') return
    void this.apply(UpdateRules(view.kind === 'seat' ? view.faction : this.result.continue.faction))
  }

  /**
   * Every stop left in an event, sent on with one press: `EventStop`'s "Continue all".
   *
   * It takes the Continue the panel offers, stop after stop, until the engine asks anything else.
   * The journal is what pressing Continue at each stop would have made, so each step is still in
   * the log and Undo takes them back one at a time. It is not an engine action because the engine
   * would offer it to bots too, at every stop, and every bot game would change.
   *
   * In a joined game each Continue waits for the server to take the one before it: sent together,
   * they could arrive out of order and be refused for their lengths.
   */
  async continueAll(): Promise<void> {
    // A cap and not a bound anyone reaches: an event has a stop per struck system and per card.
    for (let i = 0; i < 100; i++) {
      const go = this.eventContinue()
      if (go === undefined || this.result === null) return
      const before = this.result.state.journal.length
      try {
        await this.apply(go)
      } catch {
        return
      }
      // A refused Continue leaves the journal where it was, and pressing on would repeat it.
      if ((this.result?.state.journal.length ?? 0) <= before) return
    }
  }

  /** The way on from an event's stop, when this client may take it. */
  private eventContinue(): Action | undefined {
    const cont = this.result?.continue
    if (cont?.kind !== 'ask') return undefined
    const go = cont.actions.find((a) => a.type === EVENT_CONTINUE)
    return go !== undefined && this.mayAct(go) ? go : undefined
  }

  /**
   * Take back the last action. Settled at once when playing locally; in a joined game, once the
   * server has answered (`takeBack`), which is what "Start over" waits on between steps.
   */
  undo(): Promise<void> {
    if (this.session !== null) return this.takeBack()
    this.undoLocal()
    return Promise.resolve()
  }

  private undoLocal(): void {
    if (this.result === null || this.options === null) return
    if (!this.canUndo()) return
    /*
     * Undo must not let the bot immediately replay the action you just took back. With no panel to
     * resume from, stopping outright would deadlock a bot turn instead — so the next bot step is
     * rescheduled with a grace delay: long enough to undo again (each undo re-arms it), no button
     * needed.
     */
    this.cancelBotStep()
    this.forgetBotTurn()
    this.result = engineUndo(this.options, this.result, this.registry)
    this.clearMarks()
    this.clearInterlude()
    this.emit()
    this.persist()
    this.scheduleBot(BOT_PACE * 2)
  }

  /**
   * A take-back in a joined game (docs/17 section 7a). The server removes the entry and this
   * client replays its answer; nothing is undone here first, because a take-back the server
   * refused would show on this screen and no other.
   */
  private async takeBack(): Promise<void> {
    const session = this.session
    if (session === null || this.result === null || this.takingBack || !this.canUndo()) return
    this.takingBack = true
    try {
      await session.takeBack(this.result.state.journal.length)
    } catch {
      // A dropped connection: the game is as it was, and the next read says so.
    } finally {
      this.takingBack = false
    }
  }

  /**
   * Whether Undo works. Always, with anything to undo, when playing locally. In a joined game
   * only for the seat's own last action, and only when it neither left something to chance nor
   * brought a hidden card out (docs/17 section 7a): `undoBlocked` says which.
   */
  canUndo(): boolean {
    if (this.session !== null) return this.undoBlocked() === undefined
    return (this.result?.state.journal.length ?? 0) > 0
  }

  /**
   * Why Undo is off in a joined game, for its tooltip; `undefined` when it is on, and always when
   * playing locally, where there is nothing to explain.
   */
  undoBlocked(): string | undefined {
    if (this.session === null) return undefined
    const view = this.seatView()
    if (view.kind !== 'seat') return 'Watching — only a seat can undo'
    const result = this.result
    const last = result?.state.journal[result.state.journal.length - 1]
    if (result === null || last === undefined) return 'Nothing to undo yet'
    // The server's check, made first so the button never offers what it would refuse.
    const actor = decodeAction(last)['faction']
    if (actor !== view.faction) {
      return typeof actor === 'string' ? `Can't undo — ${playerName(actor)} acted last` : "Can't undo — the game has moved on"
    }
    const lock = this.lastLock(result, view.faction)
    return lock === undefined ? undefined : `Can't undo — ${lock}`
  }

  private lastLock(result: RuleResult, faction: FactionId): string | undefined {
    if (this.lockOfLast?.result !== result) {
      const before = this.options === null ? result : engineUndo(this.options, result, this.registry)
      this.lockOfLast = { result, lock: takeBackLock(before.state, result.state, faction) }
    }
    return this.lockOfLast.lock
  }

  /**
   * Keep the local game across refreshes. Local only: a joined game is the server's to keep,
   * and its journal must never masquerade as a hotseat save. Called at the tail of every local
   * mutator; `reset` clears instead — New game is the explicit discard.
   */
  private persist(): void {
    if (this.session !== null) return
    const json = this.toJSON()
    if (json !== null) saveAutosave(json)
  }

  /**
   * Boot-time restore of the autosave, when there is one. `load` gives the right semantics for
   * free — the bot grace delay, and the game-over screen for a finished save. A blob that fails
   * to load is cleared, so a corrupt autosave costs one boot, not every boot.
   */
  restoreAutosave(): boolean {
    const json = readAutosave()
    if (json === null) return false
    try {
      this.load(json)
      return true
    } catch {
      clearAutosave()
      return false
    }
  }

  /** JSON for a save file, or null if no game is in progress. */
  toJSON(): string | null {
    if (this.result === null || this.options === null) return null
    return serializeGame(this.options, this.result)
  }

  /** Load a save file's JSON. Throws (with a clear message) on a bad file. */
  load(json: string): void {
    this.cancelBotStep()
    this.forgetBotTurn()
    const { options, result } = loadGame(json, this.registry)
    this.play(options)
    this.scoring = new ScoringWatch()
    this.result = result
    this.clearMarks()
    this.clearInterlude()
    /*
     * Firing off a bot move the instant a file opens is startling — a save parked on a bot's
     * decision is usually opened to look at it. The grace delay gives a beat to look (and Undo
     * re-arms the same delay) without needing a resume button.
     */
    this.emit()
    this.persist()
    // A finished save opens on its summary, and one stopped between acts on the act's.
    if (result.state.isOver) this.openInterlude({ kind: 'gameOver' })
    else if (betweenActs(result.continue)) this.openInterlude({ kind: 'actOver' })
    this.scheduleBot(BOT_PACE * 2)
  }

  reset(): void {
    const joined = this.session !== null
    this.leaveSession()
    this.cancelBotStep()
    this.forgetBotTurn()
    this.clearMarks()
    this.clearInterlude()
    clearAutosave()
    this.result = null
    this.play(null)
    this.emit()
    if (joined) toStartScreen()
  }

  /** The options of the game on screen, and with them its players' names. */
  private play(options: NewGameOptions | null): void {
    this.options = options
    showNames(options)
  }

  /**
   * Set this seat's own name in a joined game, or with `''` go back to its color (docs/17 section
   * 7b). It throws when the server cannot be reached.
   */
  async rename(name: string): Promise<RenameOutcome> {
    if (this.session === null) throw new Error('No joined game to set a name in')
    return this.session.rename(name)
  }

  /**
   * Set every player's name in a local game: the whole table, and a seat left out goes by its color.
   * The names go into the options, and so into the save. A joined game's go through `rename`.
   */
  setNames(typed: PlayerNames): void {
    if (this.session !== null || this.options === null) return
    this.play(withNames(this.options, cleanNames(typed, this.options.factions)))
    this.emit()
    this.persist()
  }

  private emit(): void {
    for (const cb of this.listeners) cb()
  }
}

export const store = new GameStore()

/**
 * Subscribe to the moves being marked on the board (`moveEvents`).
 *
 * Separate from `useGame` because those change without the position changing, and `useGame`'s
 * snapshot is the position. A component showing both needs both.
 */
export function useMoves(): number {
  return useSyncExternalStore(store.subscribe, store.getMovesSnapshot, store.getMovesSnapshot)
}

/** Subscribe to the replay that is on, if one is. */
export function useReplay(): Replay | null {
  const replay = (): Replay | null => store.replay
  return useSyncExternalStore(store.subscribe, replay, replay)
}

/** Subscribe to what this player is offered a replay of. */
export function useMissed(): Missed | null {
  const missed = (): Missed | null => store.missed
  return useSyncExternalStore(store.subscribe, missed, missed)
}

/** Subscribe to the interlude — the chapter/game-over screen state, separate from the position. */
export function useInterlude(): number {
  return useSyncExternalStore(store.subscribe, store.getInterludeSnapshot, store.getInterludeSnapshot)
}

/** Subscribe to the players' names, which change without the position changing. */
export function useNames(): PlayerNames {
  return useSyncExternalStore(store.subscribe, shownNames, shownNames)
}

export function useGame(): RuleResult | null {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
}
