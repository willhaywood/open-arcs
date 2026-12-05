/**
 * Control for the purpose of ambitions, objectives and events (law 14, Imperial Control &
 * Command, `assets/images/empire/aid14`).
 *
 * The engine's `rules` is control for actions: on its own turn a regent commands the Imperial
 * fleet where it has a Loyal piece, and so controls the system (the Presence Law, `laws.ts`).
 * The same card's second sentence is for everything else: "The First Regent controls all
 * Empire-controlled systems for the purpose of ambitions, objectives, and events." An objective,
 * an ambition or an event that asks who controls a system asks here.
 *
 * The Founder's objective is the only reader in Act I, and it counts only for an Outlaw, so the
 * First Regent's half changes nothing yet (docs/23 section 8). It is built for Act II.
 */

import { Location, contentsOf, parseFigureId, rules } from '@arcs/engine'
import type { FactionId, GameState, SystemId } from '@arcs/engine'

import { isFirstRegent } from './state.js'

/** "The Empire controls all systems that have any number of fresh Imperial ships." */
function empireControls(state: GameState, s: SystemId): boolean {
  return contentsOf(state.figures, Location.system(s)).some((id) => {
    const f = parseFigureId(id)
    return f.color === 'empire' && f.piece === 'Ship' && !state.damaged.includes(id)
  })
}

/**
 * Does `faction` control system `s` for an ambition, an objective or an event? A system the
 * Empire controls is the First Regent's, whoever has ships there, and no other player's: a
 * regent's command is for actions on its own turn. With no First Regent, no player controls it.
 * Anywhere else it is the base rule, more fresh ships than each rival.
 */
export function controls(state: GameState, faction: FactionId, s: SystemId): boolean {
  if (empireControls(state, s)) return isFirstRegent(state, faction)
  return rules(state, faction, s)
}
