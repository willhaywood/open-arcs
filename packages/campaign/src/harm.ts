/**
 * Harm: "battle, hit, damage or destroy" (campaign rulebook p27), and what the laws make of it.
 *
 * Every harm with a player behind it comes through this file, so that a law about harm is written
 * once (docs/30 section 7.6). Two are:
 *
 *   - **Feudal Law** (the Warden's, `warden.ts`): harm between a Lord and their Vassal.
 *   - **Empathy for All** (the Pacifist's for Act III, `f14-09`): a player who harms anything at a
 *     planet of a type they have a resource of Provokes Outrage of that type.
 *
 * In an attack the harm is resolved once the hits are dealt and before the raid, "even if no hits
 * are dealt" (the official FAQ). Outside one it is resolved as the pieces are hit or destroyed.
 *
 * Where the card leaves a choice, this file reads Empathy for All as follows:
 *
 *   - **It binds everybody**, the Pacifist too, and counts harm to anything: Rivals', Imperial and
 *     Free pieces, Blight, and the player's own.
 *   - **What a player has** is what counts toward their ambitions (`resourcesHad`), read as the
 *     harm is resolved. A system harmed later in the same action is read after the Outrage of the
 *     first.
 *   - **A gate has no type**, and neither has a broken planet, so harm there provokes nothing.
 *   - **A Crisis is nobody's harm**, whoever rolled it. Nor is a piece moved, returned, replaced or
 *     captured.
 *   - **Break World** provokes as the action is taken, whether or not the planet breaks (the FAQ).
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  BattleModule,
  StandardActionsModule,
  UNHANDLED,
  parseFigureId,
  planetResource,
  provokeOutrage,
  resourcesHad,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { lawInForce } from './state.js'
import { harmOutside, harmOutsideProvokes } from './warden.js'

/** The law, by its card. */
export const EMPATHY_FOR_ALL = 'f14-09'

/** What harm by `faction` in `s` would Provoke Outrage of under Empathy for All, if anything. */
export function empathyProvokes(state: GameState, faction: FactionId, s: SystemId): Resource | undefined {
  if (!lawInForce(state, EMPATHY_FOR_ALL)) return undefined
  const type = planetResource(state, s)
  return type !== undefined && resourcesHad(state, faction, type) > 0 ? type : undefined
}

/** Empathy for All, for harm `faction` has done in each of `systems`, one after the other. */
export function provokeEmpathy(state: GameState, faction: FactionId, systems: readonly SystemId[]): GameState {
  return systems.reduce((next, s) => {
    const type = empathyProvokes(next, faction, s)
    if (type === undefined) return next
    const line = `Empathy for All: ${faction} has ${type} and did harm at ${s}, which provokes Outrage`
    return provokeOutrage({ ...next, log: [...next.log, line] }, faction, type)
  }, state)
}

/**
 * Pieces hit or destroyed outside a battle: `after` is `before` once `faction` has harmed pieces of
 * `owners` in `s`.
 */
export function harmed(
  before: GameState,
  after: GameState,
  faction: FactionId,
  owners: readonly ColorId[],
  s: SystemId,
): GameState {
  return provokeEmpathy(harmOutside(before, after, faction, owners, s), faction, [s])
}

/**
 * Every type `harmed` would Provoke Outrage of, under either law, for a table that warns of it.
 * Undefined where neither has anything to say.
 */
export function harmedProvokes(
  state: GameState,
  faction: FactionId,
  owners: readonly ColorId[],
  s: SystemId,
): Resource[] | undefined {
  const feudal = harmOutsideProvokes(state, faction, owners, s)
  const empathy = empathyProvokes(state, faction, s)
  if (feudal === undefined && empathy === undefined) return undefined
  return [...new Set([...(empathy === undefined ? [] : [empathy]), ...(feudal ?? [])])]
}

/** What a `battle/finish` carries that the harm of the attack turns on. */
interface Attack {
  readonly faction: FactionId
  readonly system: SystemId
  readonly railgun?: boolean
  readonly then: Action
}

/**
 * For `battle/finish`, by which battles and Galactic Rifles both end once the hits are dealt:
 * Empathy for All, and then `finish`, which is everything else that comes of it.
 *
 * Railgun Arrays' volley ends by the same action, before the attacker's dice, so its harm waits for
 * the battle's own finish. Where the volley leaves the attacker nothing to roll with, the battle
 * ends there, and choosing the defender was the harm (p27).
 */
export function finishHarm(state: GameState, action: Action, finish: (state: GameState) => RuleResult): RuleResult {
  if (!lawInForce(state, EMPATHY_FOR_ALL)) return finish(state)
  const ctx = action['ctx'] as Attack
  if (ctx.railgun !== true) {
    const provoked = provokeEmpathy(state, ctx.faction, [ctx.system])
    const result = finish(provoked)
    return result.continue === UNHANDLED ? BattleModule.perform(provoked, action) : result
  }
  const volley = finish(state)
  const result = volley.continue === UNHANDLED ? BattleModule.perform(state, action) : volley
  const over = result.continue.kind === 'then' && result.continue.action === ctx.then
  return over ? { ...result, state: provokeEmpathy(result.state, ctx.faction, [ctx.system]) } : result
}

/** Survival Overrides' Martyr, by the base rules, and the harm of the ship it destroys. */
export function performMartyr(state: GameState, action: Action): RuleResult {
  const result = StandardActionsModule.perform(state, action)
  // An offer gone stale destroys nothing, and harms nobody.
  if (result.state.figures === state.figures) return result
  const owner = parseFigureId(action['victim'] as FigureId).color
  return { ...result, state: harmed(state, result.state, action['faction'] as FactionId, [owner], action['system'] as SystemId) }
}
