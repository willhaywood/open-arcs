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
 *   - Rivals gain nothing, and a fate that is not built has none (`fateActOf`).
 *
 * What each came to is kept until the next scoring, for the chapter's screen, and said in one log
 * line a player.
 */

import type { AmbitionWin, FactionId, GameState } from '@arcs/engine'

import { fateActOf } from './fate-acts.js'
import type { Scored } from './grand-tests.js'
import { campaignState, withCampaignState } from './state.js'
import type { GrandResult, GrandTest } from './state.js'
import { isWinning } from './winning.js'

/** The Power for one fulfilled and for both, by the chapter: the grand ambitions chart. */
export const GRAND_POWER: Readonly<Record<number, readonly [one: number, both: number]>> = {
  1: [2, 4],
  2: [3, 8],
  3: [4, 14],
  4: [5, 20],
}

/** What fulfilling `met` of the two pays in a chapter. */
export function grandPower(chapter: number, met: number): number {
  const pays = GRAND_POWER[chapter]
  if (pays === undefined) throw new Error(`Act III has no chapter ${chapter}`)
  return met === 0 ? 0 : pays[Math.min(met, 2) - 1]!
}

/** Both of a player's grand ambitions, tested, or undefined for a player with none. */
function tested(table: GameState, faction: FactionId, scored: Scored): readonly GrandTest[] | undefined {
  if (table.act !== 3) return undefined
  const both = fateActOf(table, faction)?.grandAmbitions
  return both?.map(({ asks, fulfilled }) => ({ asks, ...fulfilled(table, faction, scored) }))
}

/** Why, once where both come to the same (the Founder's, with the Commonwealth's win missed). */
const list = (tests: readonly GrandTest[]): string => [...new Set(tests.map((t) => t.why))].join(', and ')

/** The log's line for what a player's two came to. */
function line({ faction, power, tests }: GrandResult): string {
  const [met, missed] = [tests.filter((t) => t.met), tests.filter((t) => !t.met)]
  if (met.length === 0) return `${faction} fulfilled neither grand ambition: ${list(tests)}`
  if (missed.length === 0) return `${faction} fulfilled both grand ambitions for ${power} Power: ${list(tests)}`
  return `${faction} fulfilled one grand ambition for ${power} Power: ${list(met)}. Not the other: ${list(missed)}`
}

/**
 * The chapter's declared ambitions are scored: each player's grand ambitions are too, on the table
 * as the scoring began, `table`, and paid.
 */
export function scoreGrandAmbitions(table: GameState, scored: GameState): GameState {
  const results = table.factions.flatMap((faction): GrandResult[] => {
    const tests = tested(table, faction, scored)
    if (tests === undefined) return []
    return [{ faction, tests, power: grandPower(table.chapter, tests.filter((t) => t.met).length) }]
  })
  if (results.length === 0) return scored
  const power = { ...scored.power }
  for (const r of results) power[r.faction] = (power[r.faction] ?? 0) + r.power
  return withCampaignState({ ...scored, power, log: [...scored.log, ...results.map(line)] }, { grandScored: results })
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
