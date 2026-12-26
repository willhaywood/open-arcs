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

import { Location, contentsOf, parseFigureId, present, rules } from '@arcs/engine'
import type { FactionId, GameState, SystemId } from '@arcs/engine'

import { admiral, ignoresPresence } from './admiral.js'
import { isFirstRegent, isRegent, lawInForce } from './state.js'

/** "The Empire controls all systems that have any number of fresh Imperial ships." */
export function empireControls(state: GameState, s: SystemId): boolean {
  return contentsOf(state.figures, Location.system(s)).some((id) => {
    const f = parseFigureId(id)
    return f.color === 'empire' && f.piece === 'Ship' && !state.damaged.includes(id)
  })
}

/** Imperial Protectors, a law the Steward's Act I Resolution card brings into force (docs/27 section 8). */
export const IMPERIAL_PROTECTORS = 'f01-08'

/**
 * Imperial Protectors, while in force: "Blight Crises do not occur in systems the Empire controls",
 * one with a fresh Imperial ship. The other things Blight does go on there: Blight Looms, and the
 * Intermission's (docs/27 section 8).
 */
export function sparedBlightCrisis(state: GameState, s: SystemId): boolean {
  return lawInForce(state, IMPERIAL_PROTECTORS) && empireControls(state, s)
}

/** Martial Law, which a kept Admiral's setup brings into force for Act III (docs/30 section 8.7). */
export const MARTIAL_LAW = 'f07-20'

/**
 * Whether Martial Law binds `faction`: a Regent other than the Admiral, with neither Imperial
 * Officers nor a Rogue Admirals. Its three rules are read where each is asked about:
 *
 *   - "You cannot Command the Imperial Fleet": `commandsFleet`, below.
 *   - A bound First Regent does not control the Empire's systems for ambitions, objectives and
 *     events: `controls`, below.
 *   - The Empire's control of a gate ends their Catapult move: `endsCatapult` in `laws.ts`.
 *
 * It lifts nothing: Imperial Authority still taxes the Empire's cities, and the Truce holds (the
 * official FAQ). An Admiral who is an Outlaw is no Regent, and the law binds the others all the
 * same.
 */
export function boundByMartialLaw(state: GameState, faction: FactionId): boolean {
  if (!lawInForce(state, MARTIAL_LAW) || !isRegent(state, faction)) return false
  return admiral(state) !== faction && !ignoresPresence(state, faction)
}

/**
 * Whether `faction` is a Regent who may command the Imperial Fleet, where the Presence Law has it:
 * control the Empire's systems on their turn, and move, attack with, repair and build at its ships.
 */
export function commandsFleet(state: GameState, faction: FactionId): boolean {
  return isRegent(state, faction) && !boundByMartialLaw(state, faction)
}

/**
 * Does `faction` control system `s` for an ambition, an objective or an event? A system the
 * Empire controls is the First Regent's, whoever has ships there, and no other player's: a
 * regent's command is for actions on its own turn. With no First Regent, or one Martial Law binds,
 * no player controls it. Anywhere else it is the base rule, more fresh ships than each rival.
 */
export function controls(state: GameState, faction: FactionId, s: SystemId): boolean {
  if (empireControls(state, s)) return isFirstRegent(state, faction) && !boundByMartialLaw(state, faction)
  return rules(state, faction, s)
}

/**
 * The regents who command the Imperial ships in `s` on their own turn, by the Presence Law: each
 * regent with a Loyal piece there, and Imperial Officers' or a Rogue Admirals' holder wherever the
 * ships are. None is a regent Martial Law binds. A damaged Imperial ship is commanded too (moved,
 * repaired, battled with); only the Empire's control needs a fresh one. In seat order, and none
 * where there is no Imperial ship.
 *
 * For the map's hover. The rules themselves are the hooks in `laws.ts`, which give a regent this
 * command on its own turn only.
 */
export function commandersOf(state: GameState, s: SystemId): FactionId[] {
  if (!present(state, 'empire', s)) return []
  return state.factions.filter((f) => commandsFleet(state, f) && (present(state, f, s) || ignoresPresence(state, f)))
}

/**
 * The Regents who would command the Imperial ships in `s` (`commandersOf`) but for Martial Law, for
 * the map's hover to say why they do not.
 */
export function barredFrom(state: GameState, s: SystemId): FactionId[] {
  if (!present(state, 'empire', s)) return []
  return state.factions.filter((f) => boundByMartialLaw(state, f) && present(state, f, s))
}
