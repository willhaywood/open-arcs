/**
 * "Replenish your fleet": the last step of the setup of four of the fates drawn for Act II, the
 * Blight Speaker, the Pacifist, the Peacekeeper and the Warden (docs/28 section 1). "If you have
 * fewer than 8 Loyal ships on the map, place 1 ship each in any systems until you have 8 Loyal
 * ships on the map."
 *
 * Read as the Blight Speaker first read it (docs/24 section 8.1): fresh ships from the supply, one
 * at a time, in any system in play, the same one again if the player likes, until 8 Loyal ships
 * are on the map, damaged ones counted, or the supply is empty. It is not optional.
 *
 * The Blight Speaker's journals name its own action, `campaign/blight-speaker-replenish`, which it
 * keeps. The fates built since share `campaign/replenish`, which names the fate for the question.
 *
 * The Pirate's setup has a replenish of its own, a ship at each gate (`pirate.ts`).
 */

import { Continue as C, Location, contentsOf, move, parseFigureId } from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

/** "Until you have 8 Loyal ships on the map." */
export const FLEET_REPLENISHED = 8

/** The action a replenish places a ship with: the Blight Speaker's own, or the one the rest share. */
export type ReplenishAction = 'campaign/blight-speaker-replenish' | 'campaign/replenish'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const isShipOf = (faction: FactionId) => (id: FigureId): boolean => {
  const f = parseFigureId(id)
  return f.color === faction && f.piece === 'Ship'
}

/** A player's ships on the map, fresh and damaged. */
export function fleetOnMap(state: GameState, faction: FactionId): number {
  return state.board.systems.reduce(
    (n, s) => n + contentsOf(state.figures, Location.system(s)).filter(isShipOf(faction)).length,
    0,
  )
}

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter(isShipOf(faction))

/**
 * A ship to place in `system`. The Blight Speaker's names no fate, as its journals have it; the
 * shared one names the fate the question is asked for.
 */
function Replenish(type: ReplenishAction, faction: FactionId, system: SystemId, named: string, then: Action): Action {
  const label = `Place a ship in ${system}`
  return type === 'campaign/blight-speaker-replenish'
    ? { type, faction, system, then, label }
    : { type, faction, system, named, then, label }
}

/**
 * The next ship is asked for while fewer than 8 Loyal ships are on the map and the supply has one,
 * and then the setup goes on to `then`. `named` is the fate's name, for the question, and `placed`
 * whether a ship has been placed yet.
 */
export function replenishNext(
  state: GameState,
  faction: FactionId,
  type: ReplenishAction,
  named: string,
  then: Action,
  placed = false,
): RuleResult {
  const fleet = fleetOnMap(state, faction)
  if (fleet >= FLEET_REPLENISHED) {
    const lines = placed ? [] : [`${faction} has ${count(fleet, 'Loyal ship')} on the map and places none`]
    return { state: said(state, ...lines), continue: C.then(then) }
  }
  if (shipsInSupply(state, faction).length === 0) {
    return {
      state: said(state, `${faction} has no ship left in their supply to place, with ${fleet} on the map`),
      continue: C.then(then),
    }
  }
  return {
    state,
    continue: C.ask(
      faction,
      state.board.systems.map((s) => Replenish(type, faction, s, named, then)),
      `${named}: replenish your fleet, a ship in any system (${fleet} of ${FLEET_REPLENISHED} on the map)`,
    ),
  }
}

/** A ship placed, by either action, and the next asked for. */
export function performReplenish(state: GameState, action: Action, named: string): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (!state.board.systems.includes(system)) throw new Error(`${system} is not a system in play`)
  if (fleetOnMap(state, faction) >= FLEET_REPLENISHED) {
    throw new Error(`${faction} has ${FLEET_REPLENISHED} Loyal ships on the map`)
  }
  const ship = shipsInSupply(state, faction)[0]
  if (ship === undefined) throw new Error(`${faction} has no ship in their supply`)
  const next: GameState = { ...state, figures: move(state.figures, ship, Location.system(system)) }
  const fleet = fleetOnMap(next, faction)
  return replenishNext(
    said(next, `${faction} placed a fresh ship in ${system}: ${fleet} of ${FLEET_REPLENISHED} on the map`),
    faction,
    action.type as ReplenishAction,
    named,
    action['then'] as Action,
    true,
  )
}

/** The shared action, `campaign/replenish`, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type !== 'campaign/replenish') return undefined
  return performReplenish(state, action, action['named'] as string)
}
