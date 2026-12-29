/**
 * Chapter scoring, reconstructed for the interlude and game-over screens.
 *
 * The engine keeps no structured scoring record: `performScore` folds power into `state.power`,
 * narrates everything into `state.log`, and the same step wipes the declarations and the
 * trophy/captive piles it scored. The scoring never surfaces as a continue either, so what can be
 * seen of it is `state.ambitionWins`, written anew between two snapshots (`scoringReport`).
 *
 * This module turns that into data: the log lines appended between the snapshots are parsed
 * against the engine's exact formats (`rules/ambitions.ts`), and the *previous* snapshot supplies
 * the context the scoring destroyed — declared markers, holdings, power before. The regexes are
 * built from the closed FactionId/Ambition sets so the other lines sharing the delta (Lavish and
 * Cartel discards, Union draws, the next chapter's deal) can never false-match, and a line that
 * matches nothing is ignored: a format drift degrades a row to "no awards", never a crash.
 *
 * Presentation-only throughout: nothing here writes state or touches the journal.
 */

import { COMMONWEALTH, FATE, actPowerOf, commonwealthOn, finalRanking, fateOf, grandChoosing, grandResults, keepsBy, objectiveOf, resolutionOf } from '@arcs/campaign'
import type { Act, FateId, GrandResult } from '@arcs/campaign'
import {
  ADDED_AMBITIONS,
  AMBITIONS,
  FACTION_IDS,
  StartChapter,
  applyExternal,
  decodeAction,
  metric,
  scoreAsOne,
  startGame,
} from '@arcs/engine'
import type {
  Action,
  Ambition,
  Continue,
  FactionId,
  GameState,
  NewGameOptions,
  RuleRegistry,
  RuleResult,
} from '@arcs/engine'

import { fateSheet, fateSheets } from './fates.js'

/** One faction's outcome in one scored ambition. */
export interface AmbitionAward {
  readonly faction: FactionId
  /** `share` is a Member's part of what the Commonwealth won. */
  readonly place: 'first' | 'second' | 'tied' | 'share'
  readonly power: number
  /** The "(their leader)" suffix: a demotion (Just/Violent/Academic) or Proud's zero. */
  readonly demoted: boolean
  /** Campaign: set for a first place that Vow of Survival paid as second. */
  readonly asSecond?: true
}

/**
 * Campaign: how an ambition with the Commonwealth Ambition marker came out, its Members counted as
 * one player (docs/29 section 9).
 */
export interface CommonwealthResult {
  /**
   * `won` by the Commonwealth, and shared among its Members; `beaten` by a player outside it, who
   * is paid double; `tied` for first, which pays nobody; or `none`, where nobody counted anything
   * or the out-of-play resources led.
   */
  readonly outcome: 'won' | 'beaten' | 'tied' | 'none'
  /** What its Members came to together. */
  readonly total: number
  /** First and second place together, which it splits. Set where it won. */
  readonly pot: number | undefined
  /**
   * Who won it by their own count, for everything but its Power. Set where the Power went
   * otherwise.
   */
  readonly ownWin: FactionId | undefined
}

/** Campaign: the Captives a player kept as the rest went back. */
export interface CaptivesKept {
  readonly faction: FactionId
  readonly n: number
  /** The card that keeps them: Vow of Survival, or Happy Hosts. */
  readonly by: string
}

/** Campaign: a Conspiracy that was on a scored ambition, revealed. */
export interface ConspiracyResult {
  /** The player color it named, one nobody may be playing. */
  readonly color: FactionId
  /** Whether that player was first or tied for first. */
  readonly right: boolean
}

export interface AmbitionResult {
  readonly ambition: Ambition
  /** The declared markers, for drawing `ambition-values-H-L.webp` per declaration. */
  readonly markers: readonly { high: number; low: number }[]
  readonly awards: readonly AmbitionAward[]
  /** Places the two-player out-of-play resources occupied. */
  readonly phantom: readonly ('first' | 'second' | 'tied')[]
  readonly noOneScored: boolean
  /** Pre-scoring holdings, `metric` per faction, zeros dropped. */
  readonly holdings: readonly { faction: FactionId; value: number }[]
  /** Campaign: set for the ambition the Commonwealth Ambition marker was on. */
  readonly commonwealth: CommonwealthResult | undefined
  /** Campaign: the Conspiracies revealed on it, in the order they were placed. */
  readonly conspiracies: readonly ConspiracyResult[]
}

export interface ChapterReport {
  /** The chapter that just ended. */
  readonly chapter: number
  /** The act it ended in: a campaign counts its chapters from 1 in each act. 0 in a base game. */
  readonly act: number
  /** Declared ambitions only, in the engine's fixed order. */
  readonly results: readonly AmbitionResult[]
  /** What went back, and in a campaign the Captives players kept, if any. */
  readonly cleanup: { readonly trophies: boolean; readonly captives: boolean; readonly kept: readonly CaptivesKept[] }
  readonly power: readonly { faction: FactionId; before: number; after: number }[]
  /**
   * Campaign: each player's objective marker across the scoring, which is when a fate that
   * advances on ambitions moves. Empty in a base game.
   */
  readonly objectives: readonly { faction: FactionId; fate: string; before: number; after: number }[]
  /**
   * Campaign: what the grand ambitions of each fate kept into Act III came to, which are scored with
   * the declared ones. Empty in any other act and in a base game.
   */
  readonly grand: readonly (GrandResult & { readonly fate: string })[]
  readonly factions: readonly FactionId[]
}

/** Campaign: one player's part in one act, as the act ended. */
export interface ActPart {
  readonly faction: FactionId
  readonly fate: FateId
  /**
   * How far short of its objective the fate fell, 0 for one completed. Undefined for a fate with
   * none: one played inert, and an "A" or a "B" fate in Act III.
   */
  readonly short: number | undefined
  /** The act's result, before the Intermission halves it. */
  readonly power: number
}

export interface GameHistory {
  readonly chapters: readonly ChapterReport[]
  /** Campaign: each act that has ended, in order, with every player's part in it. */
  readonly acts: readonly { readonly act: Act; readonly parts: readonly ActPart[] }[]
  readonly winner: FactionId
  readonly reason: string
  /**
   * Final power, best first: the winner, then the others with ties in seating order. In a campaign
   * it is the act's result, before the Intermission halves it, and at the campaign's end its own
   * ranking, the winner first (`finalRanking`).
   */
  readonly standings: readonly { faction: FactionId; power: number }[]
}

/** Campaign: whether the game played Act III to its end, which ends the campaign. */
export function campaignOver(state: Pick<GameState, 'act' | 'isOver'>): boolean {
  return state.isOver && state.act === 3
}

/** The act that has ended, as it stands between it and the next, or as the game ends on it. */
function actResult(state: GameState): GameHistory['acts'][number] {
  const act = state.act as Act
  const power = actPowerOf(state) ?? state.power
  return {
    act,
    parts: state.factions.flatMap((faction) => {
      const fate = fateOf(state, faction)
      if (fate === undefined) return []
      // Act III has no Resolution card: how far a final objective got is its marker's space.
      const short = act === 3 ? objectiveOf(state, faction) : resolutionOf(state, faction, act)?.short
      return [{ faction, fate, short, power: power[faction] ?? 0 }]
    }),
  }
}

/**
 * Campaign: whether the game is stopped between two acts, asked to begin the next. The act's
 * result is read there on the screen the game's end uses.
 */
export function betweenActs(cont: Continue): boolean {
  return cont.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/act-setup')
}

/**
 * Whether the next chapter has begun since `prev`, or begins once players have seen to their slots:
 * a trophy city home from the scoring can cover one, and its owner is asked before the next deal.
 */
export function chapterFollows(prev: GameState, { state, continue: c }: RuleResult): boolean {
  if (state.chapter > prev.chapter) return true
  const next = StartChapter().type
  return c.kind === 'ask' && c.actions.some((a) => (a['then'] as Action | undefined)?.type === next)
}

const F = `(${FACTION_IDS.join('|')})`
const A = `(${[...AMBITIONS, ...ADDED_AMBITIONS].join('|')})`

/* The scoring lines, verbatim from rules/ambitions.ts. */
const WON = new RegExp(`^${F} won ${A} for (\\d+) power$`)
const WON_DEMOTED = new RegExp(`^${F} won ${A} but takes only (\\d+) power \\(their leader\\)$`)
/* A win a mode pays as second place: the campaign's Vow of Survival. */
const WON_AS_SECOND = new RegExp(`^${F} won ${A} but takes only (\\d+) power, as second place does$`)
const SECOND = new RegExp(`^${F} placed second in ${A} for (\\d+) power$`)
const SECOND_DEMOTED = new RegExp(`^${F} placed second in ${A} but takes no power \\(their leader\\)$`)
const TIED = new RegExp(`^${F} tied ${A} for (\\d+) power$`)
const TIED_DEMOTED = new RegExp(`^${F} tied ${A} but takes no power \\(their leader\\)$`)
const NO_ONE = new RegExp(`^No one scored ${A}$`)
/* The same scoring with the Commonwealth's Members as one player. */
const SHARED = new RegExp(`^the ${COMMONWEALTH} won ${A} with (\\d+), for (\\d+) power split evenly among \\d+$`)
const SHARE = new RegExp(`^${F} gained (\\d+) power from the ${COMMONWEALTH}'s ${A}$`)
const NO_SHARE = new RegExp(`^${F} takes no power from the ${COMMONWEALTH}'s ${A}$`)
const BEAT = new RegExp(`^${F} won ${A} against the ${COMMONWEALTH} (?:for (\\d+) power|but takes no power)$`)
const TIED_ALL = new RegExp(`^the ${COMMONWEALTH}'s ${A} was tied, so it pays no power$`)
const OWN_WIN = new RegExp(`^${F} won ${A} by their own count$`)
const PHANTOM_FIRST = new RegExp(`^the out-of-play resources lead ${A}; no one takes first$`)
const PHANTOM_SECOND = new RegExp(`^the out-of-play resources place second in ${A}$`)
const PHANTOM_TIE = new RegExp(`^the out-of-play resources tie ${A}$`)
/* A Conspiracy revealed, once the ambitions are scored (`conspirator.ts`). */
const REVEALED = new RegExp(`^The Conspiracy on ${A} named ${F}, who is .+: (right|wrong)$`)
const CLEANUP = /^Chapter cleanup: all (trophies|captives|trophies and captives) returned((?:, except \d+ captives? \w+ kept)*)$/
/* One for each player who kept some. */
const KEPT = /, except (\d+) captives? (\w+) kept/g
const DEAL = /^Chapter \d+: dealt \d+ cards each$/

/**
 * The report for the boundary between `prev` (the state before the action that ended the
 * chapter) and `next` (after it: the scoring and the cleanup have happened, and mostly the next
 * deal).
 */
export function buildChapterReport(prev: GameState, next: GameState): ChapterReport {
  const awards = new Map<Ambition, AmbitionAward[]>()
  const phantom = new Map<Ambition, ('first' | 'second' | 'tied')[]>()
  const noOne = new Set<Ambition>()
  const revealed = new Map<Ambition, ConspiracyResult[]>()
  const cleanup: { trophies: boolean; captives: boolean; kept: CaptivesKept[] } = { trophies: false, captives: false, kept: [] }
  /** The ambition with the Commonwealth Ambition marker, and what the log says of it. */
  const marked = commonwealthOn(prev)
  let shared: CommonwealthResult = {
    outcome: 'none',
    total: marked === undefined ? 0 : (scoreAsOne(prev, marked)?.total ?? 0),
    pot: undefined,
    ownWin: undefined,
  }

  const give = (ambition: Ambition, given: AmbitionAward): void => {
    awards.set(ambition, [...(awards.get(ambition) ?? []), given])
  }
  const award = (m: RegExpMatchArray, place: AmbitionAward['place'], demoted: boolean): void =>
    give(m[2] as Ambition, {
      faction: m[1] as FactionId,
      place,
      power: demoted && m[3] === undefined ? 0 : Number(m[3] ?? 0),
      demoted,
    })
  const occupy = (m: RegExpMatchArray, place: 'first' | 'second' | 'tied'): void => {
    const ambition = m[1] as Ambition
    phantom.set(ambition, [...(phantom.get(ambition) ?? []), place])
  }

  for (const line of next.log.slice(prev.log.length)) {
    // The deal opens the next chapter; nothing after it belongs to this one.
    if (DEAL.test(line)) break
    let m: RegExpMatchArray | null
    if ((m = line.match(WON)) !== null) award(m, 'first', false)
    else if ((m = line.match(WON_DEMOTED)) !== null) award(m, 'first', true)
    else if ((m = line.match(WON_AS_SECOND)) !== null) {
      give(m[2] as Ambition, { faction: m[1] as FactionId, place: 'first', power: Number(m[3]), demoted: false, asSecond: true })
    }
    else if ((m = line.match(SECOND)) !== null) award(m, 'second', false)
    else if ((m = line.match(SECOND_DEMOTED)) !== null) award(m, 'second', true)
    else if ((m = line.match(TIED)) !== null) award(m, 'tied', false)
    else if ((m = line.match(TIED_DEMOTED)) !== null) award(m, 'tied', true)
    else if ((m = line.match(NO_ONE)) !== null) noOne.add(m[1] as Ambition)
    else if ((m = line.match(PHANTOM_FIRST)) !== null) occupy(m, 'first')
    else if ((m = line.match(PHANTOM_SECOND)) !== null) occupy(m, 'second')
    else if ((m = line.match(PHANTOM_TIE)) !== null) occupy(m, 'tied')
    else if ((m = line.match(SHARED)) !== null) {
      shared = { ...shared, outcome: 'won', total: Number(m[2]), pot: Number(m[3]) }
    } else if ((m = line.match(SHARE)) !== null) {
      give(m[3] as Ambition, { faction: m[1] as FactionId, place: 'share', power: Number(m[2]), demoted: false })
    } else if ((m = line.match(NO_SHARE)) !== null) {
      give(m[2] as Ambition, { faction: m[1] as FactionId, place: 'share', power: 0, demoted: false })
    } else if ((m = line.match(BEAT)) !== null) {
      shared = { ...shared, outcome: 'beaten' }
      give(m[2] as Ambition, { faction: m[1] as FactionId, place: 'first', power: Number(m[3] ?? 0), demoted: false })
    } else if (TIED_ALL.test(line)) shared = { ...shared, outcome: 'tied' }
    else if ((m = line.match(OWN_WIN)) !== null) shared = { ...shared, ownWin: m[1] as FactionId }
    else if ((m = line.match(REVEALED)) !== null) {
      const ambition = m[1] as Ambition
      revealed.set(ambition, [...(revealed.get(ambition) ?? []), { color: m[2] as FactionId, right: m[3] === 'right' }])
    } else if ((m = line.match(CLEANUP)) !== null) {
      cleanup.trophies ||= m[1]!.includes('trophies')
      cleanup.captives ||= m[1]!.includes('captives')
      for (const [, n, by] of m[2]!.matchAll(KEPT)) {
        const faction = by as FactionId
        cleanup.kept.push({ faction, n: Number(n), by: keepsBy(prev, faction) ?? 'a card of theirs' })
      }
    }
    // Anything else in the delta (spends, Union draws, ordinary play) is not scoring.
  }

  const results: AmbitionResult[] = []
  for (const ambition of prev.ambitions) {
    const markers = prev.declared.filter((d) => d.ambition === ambition).map((d) => d.marker)
    if (markers.length === 0 && !awards.has(ambition) && !noOne.has(ambition)) continue
    results.push({
      ambition,
      markers,
      awards: awards.get(ambition) ?? [],
      phantom: phantom.get(ambition) ?? [],
      noOneScored: noOne.has(ambition),
      holdings: prev.factions
        .map((faction) => ({ faction, value: metric(prev, faction, ambition) }))
        .filter((h) => h.value > 0),
      commonwealth: ambition === marked ? shared : undefined,
      conspiracies: revealed.get(ambition) ?? [],
    })
  }

  return {
    chapter: prev.chapter,
    act: prev.act,
    results,
    cleanup,
    power: prev.factions.map((faction) => ({
      faction,
      before: prev.power[faction] ?? 0,
      after: next.power[faction] ?? 0,
    })),
    // A fate played inert has no objective marker to report.
    objectives: fateSheets(next).flatMap((sheet) =>
      sheet.left === undefined
        ? []
        : [{ faction: sheet.faction, fate: sheet.name, before: fateSheet(prev, sheet.faction)?.left ?? sheet.left, after: sheet.left }],
    ),
    grand: prev.act !== 3 ? [] : grandResults(next).map((r) => ({ ...r, fate: FATE[fateOf(prev, r.faction)!].name })),
    factions: prev.factions,
  }
}

/**
 * The report of the chapter scored between two snapshots, or `null` when none was.
 *
 * The scoring is the boundary, not the chapter counter. The last chapter never bumps it: the game
 * ends instead, or in a campaign the act's Intermission begins. And before any other bump a player
 * may be asked to arrange their slots. `ambitionWins` tells it: every scoring writes it anew, and
 * nothing else replaces it.
 */
export function scoringReport(prev: GameState, next: GameState): ChapterReport | null {
  if (next.ambitionWins === prev.ambitionWins) return null
  return buildChapterReport(prev, next)
}

/**
 * Campaign: whether a chapter's scoring waits on a player, in Act III: the Caretaker, who chooses
 * whether to fulfill their grand ambitions, the Redeemer, who scraps Relics, or the Magnate, who
 * scraps a Monopoly. What the chapter paid is not all known until they have answered. The last two
 * may both have a step, and the first of them goes on to the second's.
 */
export function scoringOpen({ state, continue: c }: RuleResult): boolean {
  if (grandChoosing(state)) return true
  const after = ['ambition/check-win', 'campaign/after-scoring']
  return c.kind === 'ask' && c.actions.some((a) => after.includes((a['then'] as Action | undefined)?.type ?? ''))
}

/** A chapter's scoring once it is done: the state it began from, and its report. */
export interface Scoring {
  readonly from: GameState
  readonly report: ChapterReport
}

/**
 * Follows a game step by step, and tells each chapter's scoring once: at its step, or, where a
 * player is asked something in it, at the step that answers the last of the questions.
 */
export class ScoringWatch {
  private from: GameState | undefined

  /**
   * A watch brought to the end of a journal, for a game that is taken up in the middle of a
   * scoring: a save, a page opened again, or an answer taken back once the chapter was told.
   */
  static replayed(options: NewGameOptions, journal: readonly string[], registry: RuleRegistry): ScoringWatch {
    const watch = new ScoringWatch()
    let result: RuleResult = startGame(options, registry)
    for (const encoded of journal) {
      const prev = result
      result = applyExternal(prev, decodeAction(encoded), registry)
      watch.step(prev, result)
    }
    return watch
  }

  /** Whether it has a scoring's start in hand, and waits for its last answer. */
  get waiting(): boolean {
    return this.from !== undefined
  }

  step(prev: RuleResult, next: RuleResult): Scoring | null {
    const from = scoringOpen(prev) ? this.from : prev.state
    this.from = scoringOpen(next) ? from : undefined
    if (from === undefined || this.from !== undefined) return null
    const report = scoringReport(from, next.state)
    return report === null ? null : { from, report }
  }
}

/** Campaign: the stop at the end of an act that another followed, with the game as it was then. */
export interface ActEnd {
  readonly state: GameState
  readonly cont: Continue
  readonly history: GameHistory
}

/** What a game has been through: every chapter's scoring, and every act that another followed. */
export interface GamePast {
  readonly chapters: readonly Scoring[]
  readonly ends: readonly ActEnd[]
  /** Where the journal stops. */
  readonly last: RuleResult
}

/**
 * Every chapter and act a game has been through, rebuilt by replaying the journal from the start.
 *
 * Replayed on demand rather than accumulated as the game runs: the store would otherwise have
 * to invalidate its accumulation on undo, on load and on a multiplayer resync, and the replay
 * is the same property the whole save system already rests on — the journal reproduces
 * everything. Paid once, when the game-over screen opens, or a screen seen before is opened again.
 */
export function replayPast(options: NewGameOptions, journal: readonly string[], registry: RuleRegistry): GamePast {
  let result: RuleResult = startGame(options, registry)
  const watch = new ScoringWatch()
  const chapters: Scoring[] = []
  const ends: ActEnd[] = []
  for (const encoded of journal) {
    const prev = result
    result = applyExternal(prev, decodeAction(encoded), registry)
    const scored = watch.step(prev, result)
    if (scored !== null) chapters.push(scored)
    // The stop between two acts is the last the state holds of the first. A base game is act 0.
    if (prev.state.act >= 1 && result.state.act !== prev.state.act) {
      ends.push({ state: prev.state, cont: prev.continue, history: historyAt(prev, chapters, ends) })
    }
  }
  return { chapters, ends, last: result }
}

/** The history of a game over, or stopped between two acts. */
export function buildGameHistory(
  options: NewGameOptions,
  journal: readonly string[],
  registry: RuleRegistry,
): GameHistory {
  const { chapters, ends, last } = replayPast(options, journal, registry)
  return historyAt(last, chapters, ends)
}

/** The history told at `result`, which `scorings` and the ends of the acts before it led to. */
function historyAt(result: RuleResult, scorings: readonly Scoring[], ends: readonly ActEnd[]): GameHistory {
  const state = result.state
  const chapters = scorings.map((s) => s.report)
  const acts = ends.map((end) => actResult(end.state))
  // Campaign: the act's result is the Power before the Intermission halved it for the next act.
  const final = actPowerOf(state) ?? state.power
  if (state.act >= 1) acts.push(actResult(state))
  const standing = (faction: FactionId): { faction: FactionId; power: number } => ({ faction, power: final[faction] ?? 0 })
  const ranked = campaignOver(state)
    ? finalRanking(state).map(standing)
    : state.factions.map(standing).sort((a, b) => b.power - a.power) // Array.sort is stable: seating order breaks ties.
  const over = result.continue
  // The continue is authoritative; `state.winners` holds chapter winners mid-game.
  const winner = over.kind === 'gameOver' ? over.winners[0]! : ranked[0]!.faction
  return {
    chapters,
    acts,
    winner,
    reason: over.kind === 'gameOver' ? over.reason : '',
    // The rules break a tie for the win in turn order, so the winner may not be the first by seat.
    standings: [...ranked.filter((s) => s.faction === winner), ...ranked.filter((s) => s.faction !== winner)],
  }
}
