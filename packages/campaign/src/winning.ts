/**
 * Winning an ambition before it is scored, as the final objectives and their edicts ask it: "you
 * win an ambition" by first place, untied (campaign rulebook p8).
 */

import { metric, rivalHoldings } from '@arcs/engine'
import type { Ambition, FactionId, GameState } from '@arcs/engine'

/**
 * Whether a player would win an ambition were it scored now: the most by their own count, untied.
 */
export function isWinning(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  const mine = metric(state, faction, ambition)
  return mine > 0 && rivalHoldings(state, faction, ambition).every((theirs) => theirs < mine)
}

/** The same, or level for the most with another player or with the resources on a two-player box. */
export function isFirstOrTied(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  const mine = metric(state, faction, ambition)
  return mine > 0 && rivalHoldings(state, faction, ambition).every((theirs) => theirs <= mine)
}
