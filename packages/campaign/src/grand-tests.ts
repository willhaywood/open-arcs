/**
 * What a fate's file says its two grand ambitions are (`grand-ambitions.ts` scores them), what they
 * pay, and the tests more than one fate has. Apart from the scoring, which reads every fate's.
 */

import type { Action, Ambition, Continue, FactionId, GameState } from '@arcs/engine'

import { campaignState, withCampaignState } from './state.js'
import type { GrandTest } from './state.js'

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

/** The wins and places a scoring came out with, which some tests read. */
export type Scored = Pick<GameState, 'ambitionWins' | 'ambitionPlaces'>

/** One of a fate's two grand ambitions. */
export interface GrandAmbition {
  /** What it asks, in this project's words. The card's text stays the rule. */
  readonly asks: string
  /**
   * Whether it is fulfilled on `table`, as the scoring began, and why or why not. For one that is
   * chosen, whether it could be as the table stands, for a screen that shows it.
   */
  readonly fulfilled: (table: GameState, faction: FactionId, scored: Scored) => Omit<GrandTest, 'asks'>
  /**
   * One its player fulfills by choosing to, as the Caretaker's are: the question, once the declared
   * ambitions are scored, or why there is nothing to choose. Each answer is noted with `chose`, and
   * goes on to the next question. Both of a fate's are chosen, or neither is.
   */
  readonly choose?: (state: GameState, faction: FactionId, then: Action) => Continue | { readonly why: string }
}

/** A chosen grand ambition answered, met or not: noted until both are, and paid then. */
export const chose = (state: GameState, faction: FactionId, test: GrandTest): GameState =>
  withCampaignState(state, { grandChosen: [...(campaignState(state).grandChosen ?? []), { faction, ...test }] })

/**
 * "No Rival won" an ambition, or who did: in words for a scoring and for the table as it stands.
 */
export function noRivalWon(ambition: Ambition, faction: FactionId, scored: Scored): Omit<GrandTest, 'asks'> {
  const rival = scored.ambitionWins.find((w) => w.ambition === ambition && w.faction !== faction)
  return rival === undefined
    ? { met: true, why: `no Rival first in ${ambition}` }
    : { met: false, why: `${rival.faction} first in ${ambition}` }
}
