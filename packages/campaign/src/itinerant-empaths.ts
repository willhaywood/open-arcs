/**
 * Itinerant Empaths (Vox, `f14-06`, printed twice), which the Pacifist's Act II Resolution card
 * carries into Act III with their objective failed (docs/30 section 5.2).
 *
 *   - **Crisis**: the player with the least Power gains Psionic up to their number of empty
 *     resource slots. Then discard the card.
 *   - **When Secured**: the player who secured it gains Psionic up to their number of empty slots.
 *     Then discard the card.
 *
 * Where the card leaves a choice, this file reads it as follows:
 *
 *   - **Players tied for the least Power**: the card has no rule for a tie, so it is the first of
 *     them in turn order.
 *   - **An empty slot** is an open one that could hold a Psionic, on Ancient Holdings too. The Well
 *     of Empathy has no slots.
 *   - **The supply may run out**, and then they gain what it has.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { gain, openSlots, slotsOf, supplyOf } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'

const NAME = 'Itinerant Empaths'

/** The player with the least Power, and of those tied for it the first in turn order. */
export function leastPower(state: GameState): FactionId {
  const powerOf = (f: FactionId): number => state.power[f] ?? 0
  const least = Math.min(...state.initiativeOrder.map(powerOf))
  return state.initiativeOrder.find((f) => powerOf(f) === least)!
}

/** `faction`'s empty slots filled with Psionic, as far as the supply goes. */
function fill(state: GameState, faction: FactionId, why: string): GameState {
  const empty = openSlots(state.resources, slotsOf(state, faction)).length
  const n = Math.min(empty, supplyOf(state.resources, 'Psionic').length)
  let { resources } = state
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, faction), 'Psionic').tracker
  const slots = empty === 0 ? 'no empty slot' : `${empty} empty slot${empty === 1 ? '' : 's'}`
  const gained =
    empty === 0 ? 'gained nothing' : n === 0 ? 'the supply has no Psionic' : `gained ${n} Psionic${n < empty ? ', all the supply had' : ''}`
  return { ...state, resources, log: [...state.log, `${NAME}: ${why}${faction} has ${slots} and ${gained}`] }
}

/** The Crisis, but for what becomes of the card. */
export function empathsCrisis(state: GameState): GameState {
  const faction = leastPower(state)
  const tied = state.factions.filter((f) => (state.power[f] ?? 0) === (state.power[faction] ?? 0)).length > 1
  return fill(state, faction, `a crisis for the player with the least Power${tied ? ', the first in turn order of those tied' : ''}. `)
}

/** The securer's gain, but for what becomes of the card. */
export const empathsSecured = (state: GameState, faction: FactionId): GameState => fill(state, faction, '')
