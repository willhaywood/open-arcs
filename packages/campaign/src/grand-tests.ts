/**
 * What a fate's file says its two grand ambitions are (`grand-ambitions.ts` scores them), and the
 * tests more than one fate has. Apart from the scoring, which reads every fate's.
 */

import type { Ambition, FactionId, GameState } from '@arcs/engine'

import type { GrandTest } from './state.js'

/** The wins and places a scoring came out with, which some tests read. */
export type Scored = Pick<GameState, 'ambitionWins' | 'ambitionPlaces'>

/** One of a fate's two grand ambitions. */
export interface GrandAmbition {
  /** What it asks, in this project's words. The card's text stays the rule. */
  readonly asks: string
  /** Whether it is fulfilled on `table`, as the scoring began, and why or why not. */
  readonly fulfilled: (table: GameState, faction: FactionId, scored: Scored) => Omit<GrandTest, 'asks'>
}

/**
 * "No Rival won" an ambition, or who did: in words for a scoring and for the table as it stands.
 */
export function noRivalWon(ambition: Ambition, faction: FactionId, scored: Scored): Omit<GrandTest, 'asks'> {
  const rival = scored.ambitionWins.find((w) => w.ambition === ambition && w.faction !== faction)
  return rival === undefined
    ? { met: true, why: `no Rival first in ${ambition}` }
    : { met: false, why: `${rival.faction} first in ${ambition}` }
}
