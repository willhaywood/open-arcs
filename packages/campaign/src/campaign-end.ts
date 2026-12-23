/**
 * The end of the campaign (campaign rulebook p8 and p9; docs/30 sections 4.7 and 4.8).
 *
 * It ends at the end of any chapter of Act III at which a player has completed the final objective
 * of a "C" fate and has at least 1 Power. That player wins, whatever anyone's Power. Of several,
 * the one with the most Power wins, and of those level on it, the earlier in turn order. A player
 * with no Power has not won, and wins at the first later chapter's end at which they have 1.
 *
 * Otherwise it ends when Act III's fourth chapter is scored, with no Intermission after it. The
 * player with the most Power wins. Power is one running total from Act I, halved at each
 * Intermission, and may be below 0. Between players level on it, the fate each plays in Act III
 * decides: an "A" fate comes before a "B" fate, and a "B" fate before a "C" fate. If that leaves
 * them level too, the earlier in turn order wins, as the turn order stands when the chapter ends.
 *
 * Why the winner won is the reason the game ends with, which every screen that names it shows.
 */

import { Continue as C } from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'

import { list } from './effects.js'
import { FATE, actDrawnFor, fateHeld, objectiveOf } from './fates.js'
import { ACT_NAME, SET_OF_ACT } from './state.js'

const powerOf = (state: GameState, faction: FactionId): number => state.power[faction] ?? 0

/** The letter of the fate a player plays, as the last tie-break reads it: "A" first. */
const letterOf = (state: GameState, faction: FactionId): string => SET_OF_ACT[actDrawnFor(fateHeld(state, faction))]

/**
 * The players whose final objective wins as an Act III chapter ends, the winner first. In Act III
 * only a "C" fate has an objective marker.
 */
function completed(state: GameState): readonly FactionId[] {
  const done = state.initiativeOrder.filter((f) => objectiveOf(state, f) === 0 && powerOf(state, f) >= 1)
  // The sort is stable, so players level on Power stay in turn order.
  return done.sort((a, b) => powerOf(state, b) - powerOf(state, a))
}

/**
 * The player who wins the campaign by their final objective as an Act III chapter ends, if any
 * does.
 */
export function finalObjectiveWinner(state: GameState): FactionId | undefined {
  return completed(state)[0]
}

/** Every player as the campaign ranks them at its end, the winner first. */
export function finalRanking(state: GameState): readonly FactionId[] {
  const byLetter = (a: FactionId, b: FactionId): number => letterOf(state, a).localeCompare(letterOf(state, b))
  // The sort is stable, so what is still level stays in turn order.
  const onPower = [...state.initiativeOrder].sort((a, b) => powerOf(state, b) - powerOf(state, a) || byLetter(a, b))
  const winner = finalObjectiveWinner(state)
  return winner === undefined ? onPower : [winner, ...onPower.filter((f) => f !== winner)]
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

/**
 * What put the winner ahead of the others who completed their final objectives, or nothing if none
 * did.
 */
function aheadOfCompleted(state: GameState): string {
  const [winner, ...others] = completed(state)
  if (others.length === 0) return ''
  const level = others.filter((f) => powerOf(state, f) === powerOf(state, winner!))
  return level.length === 0
    ? `, ahead on Power of ${list(others)}, who completed theirs too`
    : `, level with ${list(level)}, who completed theirs too, and ahead in turn order`
}

/**
 * An Act III chapter is scored and the campaign ends with it: by a final objective, or on Power
 * after the last.
 */
export function endCampaign(state: GameState): RuleResult {
  const winner = finalRanking(state)[0]!
  const { chapter } = state
  const ended = `Act ${ACT_NAME[3]} ended after ${chapter} chapter${chapter === 1 ? '' : 's'}`
  const won =
    finalObjectiveWinner(state) === undefined
      ? `${winner} wins the campaign with ${powerOf(state, winner)} power${tieBreak(state, winner)}`
      : `${winner}, the ${FATE[fateHeld(state, winner)].name}, wins the campaign with their final objective complete ` +
        `and ${powerOf(state, winner)} power${aheadOfCompleted(state)}`
  return { state: { ...state, isOver: true, winners: [winner] }, continue: C.gameOver([winner], `${ended}; ${won}`) }
}
