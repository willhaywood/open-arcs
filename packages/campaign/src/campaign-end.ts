/**
 * The end of the campaign (campaign rulebook p8; docs/30 section 4.8): Act III's fourth chapter is
 * scored and no Intermission follows it.
 *
 * The player with the most Power wins. Power is one running total from Act I, halved at each
 * Intermission, and may be below 0. Between players level on it, the fate each plays in Act III
 * decides: an "A" fate comes before a "B" fate, and a "B" fate before a "C" fate. If that leaves
 * them level too, the earlier in turn order wins, as the turn order stands when the chapter ends.
 *
 * Why the winner won is the reason the game ends with, which every screen that names it shows.
 */

import { Continue as C } from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'

import { list } from './effects.js'
import { actDrawnFor, fateHeld } from './fates.js'
import { ACT_NAME, CHAPTERS_IN_ACT, SET_OF_ACT } from './state.js'

const powerOf = (state: GameState, faction: FactionId): number => state.power[faction] ?? 0

/** The letter of the fate a player plays, as the last tie-break reads it: "A" first. */
const letterOf = (state: GameState, faction: FactionId): string => SET_OF_ACT[actDrawnFor(fateHeld(state, faction))]

/** Every player as the campaign ranks them at its end, the winner first. */
export function finalRanking(state: GameState): readonly FactionId[] {
  const byLetter = (a: FactionId, b: FactionId): number => letterOf(state, a).localeCompare(letterOf(state, b))
  // The sort is stable, so what is still level stays in turn order.
  return [...state.initiativeOrder].sort((a, b) => powerOf(state, b) - powerOf(state, a) || byLetter(a, b))
}

/** What put the winner ahead of the players level with them on Power, or nothing if nobody was. */
function tieBreak(state: GameState, winner: FactionId): string {
  const level = state.initiativeOrder.filter((f) => f !== winner && powerOf(state, f) === powerOf(state, winner))
  if (level.length === 0) return ''
  const mine = letterOf(state, winner)
  const later = [...new Set(level.map((f) => letterOf(state, f)).filter((l) => l !== mine))].sort()
  const byTurn = level.some((f) => letterOf(state, f) === mine)
  const byLetter = `by fate, ${mine === 'A' ? 'an' : 'a'} "${mine}" before ${later.map((l) => `a "${l}"`).join(' and ')}`
  const how = later.length === 0 ? 'in turn order' : byTurn ? `${byLetter}, and in turn order` : byLetter
  return `, level with ${list(level)} and ahead ${how}`
}

/** Act III's last chapter is scored: the campaign ends, and the most Power wins it. */
export function endCampaign(state: GameState): RuleResult {
  const winner = finalRanking(state)[0]!
  return {
    state: { ...state, isOver: true, winners: [winner] },
    continue: C.gameOver(
      [winner],
      `Act ${ACT_NAME[3]} ended after ${CHAPTERS_IN_ACT[3]} chapters; ${winner} wins the campaign with ` +
        `${powerOf(state, winner)} power${tieBreak(state, winner)}`,
    ),
  }
}
