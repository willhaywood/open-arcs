/**
 * Grand ambitions: what an "A" or a "B" fate kept into Act III has in place of an objective marker
 * (campaign rulebook p9, docs/30 section 4.6).
 *
 * Its objective card has two, each a test. They are scored at every chapter's end "at the same time
 * as declared ambitions", for Power by the chapter and by how many of the two are fulfilled, and
 * they come round again the next chapter.
 *
 *   - **They are tested on the table as the scoring began**, with the wins and places it came out
 *     with: read after a scored Tyrant and Warlord sent the pieces back, a test of who has none
 *     would always be met.
 *   - **"No Rival wins" an ambition** where it was not declared, where nobody was first, where first
 *     place was tied, and where the fate's own player took it. To win is to be first, untied (p8).
 *   - **Two fates fulfill theirs by choice** (`GrandAmbition.choose`). They are asked once the
 *     declared ambitions are scored, in turn order, and paid after the last answer.
 *   - **Portal Seekers adds one** for its holder, whoever they are (`seek-the-portal.ts`): tested
 *     as the rest are, and paid with them. No more than two are ever paid for.
 *   - Rivals gain nothing, and a fate that is not built has none (`fateActOf`).
 *
 * What each came to is kept until the next scoring, for the chapter's screen, and said in one log
 * line a player.
 */

import type { Action, AmbitionWin, Continue, FactionId, GameState } from '@arcs/engine'

import { fateActOf } from './fate-acts.js'
import type { FateAct } from './fate-acts.js'
import { chose, grandPower } from './grand-tests.js'
import type { Scored } from './grand-tests.js'
import { SEEKERS_ASK, seekersTest } from './seek-the-portal.js'
import { campaignState, withCampaignState } from './state.js'
import type { GrandResult, GrandTest } from './state.js'
import { isWinning } from './winning.js'

/**
 * A player's grand ambitions, tested, or undefined for a player with none: their fate's two, and
 * then the one their Portal Seekers adds.
 */
function tested(table: GameState, faction: FactionId, scored: Scored): readonly GrandTest[] | undefined {
  if (table.act !== 3) return undefined
  const both = (fateActOf(table, faction)?.grandAmbitions ?? []).map(({ asks, fulfilled }) => ({
    asks,
    ...fulfilled(table, faction, scored),
  }))
  const seekers = seekersTest(table, faction)
  const tests = seekers === undefined ? both : [...both, seekers]
  return tests.length === 0 ? undefined : tests
}

/** Why, once where both come to the same (the Founder's, with the Commonwealth's win missed). */
const list = (tests: readonly GrandTest[]): string => [...new Set(tests.map((t) => t.why))].join(', and ')

/** The same for a player with Portal Seekers, who has one grand ambition or three. */
function lineOf({ faction, power, tests }: GrandResult): string {
  const [met, missed] = [tests.filter((t) => t.met), tests.filter((t) => !t.met)]
  if (met.length === 0) return `${faction} fulfilled no grand ambition: ${list(tests)}`
  const fulfilled = ['one grand ambition for', 'two grand ambitions for', 'three grand ambitions, two of them paid, for'][met.length - 1]!
  const others = missed.length === 0 ? '' : `. Not the other${missed.length === 1 ? '' : 's'}: ${list(missed)}`
  return `${faction} fulfilled ${fulfilled} ${power} Power: ${list(met)}${others}`
}

/** The log's line for what a player's two came to. */
function line(result: GrandResult): string {
  const { faction, power, tests } = result
  if (tests.length !== 2) return lineOf(result)
  const [met, missed] = [tests.filter((t) => t.met), tests.filter((t) => !t.met)]
  if (met.length === 0) return `${faction} fulfilled neither grand ambition: ${list(tests)}`
  if (missed.length === 0) return `${faction} fulfilled both grand ambitions for ${power} Power: ${list(tests)}`
  return `${faction} fulfilled one grand ambition for ${power} Power: ${list(met)}. Not the other: ${list(missed)}`
}

/** What a player's grand ambitions came to in `chapter`, and what that pays. */
const result = (chapter: number, faction: FactionId, tests: readonly GrandTest[]): GrandResult => ({
  faction,
  tests,
  power: grandPower(chapter, tests.filter((t) => t.met).length),
})

/** Each result paid, with its line in the log. */
function paid(state: GameState, results: readonly GrandResult[]): GameState {
  const power = { ...state.power }
  for (const r of results) power[r.faction] = (power[r.faction] ?? 0) + r.power
  return { ...state, power, log: [...state.log, ...results.map(line)] }
}

/**
 * The two a player fulfills by choice, or undefined for a player whose are tested or who has none.
 */
function chosenBy(state: GameState, faction: FactionId): FateAct['grandAmbitions'] {
  if (state.act !== 3) return undefined
  const both = fateActOf(state, faction)?.grandAmbitions
  return both?.every((g) => g.choose !== undefined) === true ? both : undefined
}

/**
 * The chapter's declared ambitions are scored: each player's grand ambitions are too, on the table
 * as the scoring began, `table`, and paid. Those a player fulfills by choice are left for
 * `chooseGrandAmbitions`, with what their Portal Seekers came to on that table noted.
 */
export function scoreGrandAmbitions(table: GameState, scored: GameState): GameState {
  const choosing = table.factions.filter((f) => chosenBy(table, f) !== undefined)
  const results = table.factions.flatMap((faction): GrandResult[] => {
    const tests = choosing.includes(faction) ? undefined : tested(table, faction, scored)
    return tests === undefined ? [] : [result(table.chapter, faction, tests)]
  })
  if (results.length === 0 && choosing.length === 0) return scored
  const seekers = choosing.flatMap((faction) => {
    const test = seekersTest(table, faction)
    return test === undefined ? [] : [{ faction, ...test }]
  })
  return withCampaignState(paid(scored, results), {
    grandScored: results,
    ...(choosing.length === 0 ? {} : { grandChosen: seekers }),
  })
}

/** Whether a scoring waits on a player who fulfills their grand ambitions by choice. */
export const grandChoosing = (state: Pick<GameState, 'ext'>): boolean => campaignState(state).grandChosen !== undefined

/**
 * The next grand ambition a player may choose to fulfill, in turn order, each player's two in the
 * order their card has them. With every one answered they are paid, and nothing is asked. A table
 * with no such player comes back as it was.
 */
export function chooseGrandAmbitions(state: GameState, then: Action): { readonly state: GameState; readonly asks?: Continue } {
  if (!grandChoosing(state)) return { state }
  const choosing = state.initiativeOrder.filter((f) => chosenBy(state, f) !== undefined)
  const answered = (s: GameState, faction: FactionId): readonly GrandTest[] =>
    (campaignState(s).grandChosen ?? []).filter((c) => c.faction === faction).map(({ asks, met, why }) => ({ asks, met, why }))

  let next = state
  for (const faction of choosing) {
    for (const { asks, choose } of chosenBy(state, faction)!) {
      if (answered(next, faction).some((t) => t.asks === asks)) continue
      const question = choose!(next, faction, then)
      if (!('why' in question)) return { state: next, asks: question }
      next = chose(next, faction, { asks, met: false, why: question.why })
    }
  }
  // Portal Seekers was noted first, and is read last.
  const inOrder = (tests: readonly GrandTest[]): readonly GrandTest[] => [
    ...tests.filter((t) => t.asks !== SEEKERS_ASK),
    ...tests.filter((t) => t.asks === SEEKERS_ASK),
  ]
  const results = choosing.map((faction) => result(state.chapter, faction, inOrder(answered(next, faction))))
  const all = [...grandResults(next), ...results]
  return {
    state: withCampaignState(paid(next, results), {
      grandChosen: undefined,
      grandScored: state.factions.flatMap((f) => all.filter((r) => r.faction === f)),
    }),
  }
}

/**
 * The chapter the grand ambitions are next scored in: this one, or an act's first while it is being
 * set up, as no chapter has begun.
 */
export const grandChapter = (state: GameState): number => Math.max(state.chapter, 1)

/**
 * How a player's grand ambitions stand now: each as if the chapter were scored on this table.
 * Undefined for a player with none.
 */
export function grandAmbitionsNow(state: GameState, faction: FactionId): readonly GrandTest[] | undefined {
  const declared = [...new Set(state.declared.map((d) => d.ambition))]
  const ambitionWins = declared.flatMap((ambition): AmbitionWin[] => {
    const winner = state.factions.find((f) => isWinning(state, f, ambition))
    return winner === undefined ? [] : [{ faction: winner, ambition, power: 0 }]
  })
  const ambitionPlaces = ambitionWins.map((w) => ({ ambition: w.ambition, first: w.faction, tied: [], second: undefined }))
  return tested({ ...state, chapter: grandChapter(state) }, faction, { ambitionWins, ambitionPlaces })
}

/** What each player's grand ambitions came to at the last scoring. None before the first in Act III. */
export const grandResults = (state: Pick<GameState, 'ext'>): readonly GrandResult[] => campaignState(state).grandScored ?? []
