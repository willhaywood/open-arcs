/**
 * The Flagship's Resettle (campaign rulebook p25; docs/30 section 4.4): a player who has a
 * Flagship and takes a "C" fate for Act III may trade it for a fleet and two buildings.
 *
 * Every "C" fate's setup card opens with it, so the act's setup asks it once, in the player's
 * place in turn order and before the card's own steps (`next-act.ts`). A player who keeps a "B"
 * fate keeps its Flagship and is not asked. The rest of the code says `flagship-resettle`, as
 * plain "Resettle" is the action of the Planet Breaker's Refugees cards (`planet-breaker.ts`).
 *
 *   1. **The Flagship.** Each Upgrade and Armor goes to the player's supply as the city or starport
 *      it is, repaired on the way, and the board and the piece go back to the box. A ship from the
 *      supply stands where the Flagship stood.
 *   2. **The buildings.** One city and one starport from the supply, each in an empty building slot
 *      anywhere on the map. Only while no slot is empty does one replace a Free building.
 *   3. **The ships.** While fewer than 8 Loyal ships are on the map, one at a time from the supply,
 *      in any system with a Loyal piece.
 *
 * Read from the rulebook, where it leaves a choice (docs/30 section 4.4):
 *
 *   - **The ship is fresh**, as the Flagship is a fresh ship. With none in the supply, none stands.
 *   - **The city and the starport are placed one at a time**, in the order the player likes, so the
 *     second reads the map after the first. Neither needs a Loyal piece or control in its system,
 *     and both arrive fresh, as they are placed and not built.
 *   - **A replaced Free building** goes to the Free supply, repaired. What replaces it stands as it
 *     stood, beside the slots where it was a Cloud City.
 *   - **The new pieces count.** The ship of step 1 is one of the 8, and the buildings of step 2 are
 *     Loyal pieces to place ships beside. So are Banners, which are Loyal pieces too.
 *   - **The slots are settled at the end of it**, once the last city has left the supply or gone
 *     back to it, as they are when a Flagship is gained.
 *
 * What a player loses with their Flagship: Planting Banners is scrapped (`hegemon.ts`). No other
 * card of the four Flagship fates that names a Flagship is still in play to be read without one.
 */

import {
  Continue as C,
  Location,
  contentsOf,
  freeSlots,
  move,
  overflowThen,
  parseFigureId,
  present,
  remove,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { actDrawnFor } from './fates.js'
import { BUILDINGS, boardPieces, flagshipOf, flagshipSystem, supplied } from './flagship.js'
import type { Building } from './flagship.js'
import { hasPlantingBanners } from './hegemon.js'
import { FLEET_REPLENISHED, fleetOnMap } from './replenish.js'
import { campaignState } from './state.js'

/** The rules version the Resettle is asked from. Under an older one the Flagship is kept. */
export const FLAGSHIP_RESETTLE_FROM = 34

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** "a", "a and b": what is left to place, or what was not. */
const named = (pieces: readonly Building[]): string => pieces.map((p) => `a ${p.toLowerCase()}`).join(' and ')

// --- Asking ----------------------------------------------------------------------------------------

/** Whether a player's fate setup opens with the Resettle: they have a Flagship and a "C" fate. */
export function mayResettleFlagship(state: GameState, faction: FactionId): boolean {
  if (state.rulesVersion < FLAGSHIP_RESETTLE_FROM || flagshipOf(state, faction) === undefined) return false
  const fate = campaignState(state).fates[faction]
  return fate !== undefined && actDrawnFor(fate) === 3
}

/** Resettle or keep the Flagship, and then the fate's setup, which is `then`. */
export function resettleFlagshipAsk(state: GameState, faction: FactionId, then: Action): RuleResult {
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/flagship-resettle', faction, then, label: 'Resettle your Flagship' },
        { type: 'campaign/flagship-keep', faction, then, label: 'Keep your Flagship' },
      ],
      `Resettle: trade your Flagship for a ship, a city and a starport, and ships up to ${FLEET_REPLENISHED}, or keep it`,
    ),
  }
}

function performKeep(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  return { state: said(state, `${faction} kept their Flagship`), continue: C.then(action['then'] as Action) }
}

// --- 1. The Flagship -------------------------------------------------------------------------------

function performResettle(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const flagship = flagshipOf(state, faction)
  const s = flagshipSystem(state, faction)
  if (flagship === undefined || s === undefined || !mayResettleFlagship(state, faction)) {
    throw new Error(`${faction} has no Flagship to Resettle`)
  }
  const built = boardPieces(state, faction)
  let figures = state.figures
  for (const { id } of built) figures = move(figures, id, Location.reserve(faction))
  figures = remove(figures, flagship)
  const cleared: GameState = {
    ...state,
    figures,
    damaged: state.damaged.filter((id) => !built.some((p) => p.id === id)),
  }
  const ship = supplied(cleared, faction, 'Ship')
  const next = said(
    ship === undefined ? cleared : { ...cleared, figures: move(cleared.figures, ship, Location.system(s)) },
    `${faction} Resettled their Flagship in ${s}: ` +
      (ship === undefined ? 'no ship was left in their supply to stand there' : 'a ship stands there in its place'),
    built.length === 0
      ? `${faction}'s Flagship board had nothing built on it`
      : `${faction}'s Flagship board was cleared: ${built.length} of its slots, back to their supply`,
    ...(hasPlantingBanners(state, faction) ? [`${faction} has no Flagship, so Planting Banners was scrapped`] : []),
  )
  return buildingsNext(next, faction, BUILDINGS, action['then'] as Action)
}

// --- 2. The buildings ------------------------------------------------------------------------------

/** The Free buildings a player's may replace, those alike in one system as one choice. */
function freeBuildings(state: GameState): { system: SystemId; id: FigureId; piece: Building; damaged: boolean }[] {
  return state.board.systems.flatMap((system) => {
    const alike = new Map<string, { system: SystemId; id: FigureId; piece: Building; damaged: boolean }>()
    for (const id of contentsOf(state.figures, Location.system(system))) {
      const { color, piece } = parseFigureId(id)
      if (color !== 'free' || (piece !== 'City' && piece !== 'Starport')) continue
      const damaged = state.damaged.includes(id)
      const key = `${piece}/${damaged}/${state.unslotted.includes(id)}`
      if (!alike.has(key)) alike.set(key, { system, id, piece, damaged })
    }
    return [...alike.values()]
  })
}

/** Where a building may go: every system with an empty slot, or the Free buildings when none has one. */
function buildingChoices(state: GameState, faction: FactionId, left: readonly Building[], then: Action): Action[] {
  const place = (system: SystemId, piece: Building): Action => ({
    type: 'campaign/flagship-resettle-build',
    faction,
    system,
    piece,
    left,
    then,
    label: `Place ${piece} in ${system}`,
  })
  const open = state.board.systems.filter((s) => freeSlots(state, s) > 0)
  if (open.length > 0) return open.flatMap((s) => left.map((piece) => place(s, piece)))
  return freeBuildings(state).flatMap((free) =>
    left.map((piece) => ({
      ...place(free.system, piece),
      replaces: free.id,
      label: `Place ${piece} in ${free.system} for a ${free.damaged ? 'damaged ' : ''}Free ${free.piece}`,
    })),
  )
}

/** The next building is asked for, of those left to place, and then the ships are. */
function buildingsNext(state: GameState, faction: FactionId, left: readonly Building[], then: Action): RuleResult {
  const held = left.filter((piece) => supplied(state, faction, piece) !== undefined)
  const short = left.filter((piece) => !held.includes(piece))
  const told = short.length === 0 ? state : said(state, `${faction} has not ${named(short)} in their supply to place`)
  if (held.length === 0) return shipsNext(told, faction, then)
  const choices = buildingChoices(told, faction, held, then)
  if (choices.length === 0) {
    const none = `No building slot is empty and no Free building is on the map, so ${faction} does not place ${named(held)}`
    return shipsNext(said(told, none), faction, then)
  }
  const where = choices[0]!['replaces'] === undefined ? 'in an empty building slot' : 'for a Free building, as no slot is empty'
  return {
    state: told,
    continue: C.ask(faction, choices, `Resettle: place ${named(held)}, ${held.length > 1 ? 'each ' : ''}${where}`),
  }
}

function performBuild(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const piece = action['piece'] as Building
  const replaces = action['replaces'] as FigureId | undefined
  const left = action['left'] as readonly Building[]
  const then = action['then'] as Action
  const id = supplied(state, faction, piece)
  const offered = buildingChoices(state, faction, left, then).some(
    (a) => a['system'] === system && a['piece'] === piece && a['replaces'] === replaces,
  )
  if (id === undefined || !offered) throw new Error(`${faction} may not place a ${piece} in ${system}`)

  const placed = move(state.figures, id, Location.system(system))
  const what = `${faction} placed a ${piece.toLowerCase()} in ${system}`
  if (replaces === undefined) {
    const next = said({ ...state, figures: placed }, what)
    return buildingsNext(next, faction, left.filter((p) => p !== piece), then)
  }
  const free = parseFigureId(replaces).piece.toLowerCase()
  const next: GameState = {
    ...said(state, `${what}, in place of a Free ${free}`),
    figures: move(placed, replaces, Location.reserve('free')),
    damaged: state.damaged.filter((f) => f !== replaces),
    unslotted: state.unslotted.map((f) => (f === replaces ? id : f)),
  }
  return buildingsNext(next, faction, left.filter((p) => p !== piece), then)
}

// --- 3. The ships ----------------------------------------------------------------------------------

/**
 * The next ship is asked for while fewer than 8 Loyal ships are on the map and the supply has one.
 * Then the player settles their resource slots, and the fate's setup goes on.
 */
function shipsNext(state: GameState, faction: FactionId, then: Action): RuleResult {
  const fleet = fleetOnMap(state, faction)
  const done = (next: GameState): RuleResult => ({ state: next, continue: overflowThen(next, faction, then) })
  if (fleet >= FLEET_REPLENISHED) return done(state)
  const where = state.board.systems.filter((s) => present(state, faction, s))
  if (where.length === 0 || supplied(state, faction, 'Ship') === undefined) {
    return done(said(state, `${faction} has no ship left in their supply to place, with ${fleet} on the map`))
  }
  return {
    state,
    continue: C.ask(
      faction,
      where.map((system) => ({
        type: 'campaign/flagship-resettle-ship',
        faction,
        system,
        then,
        label: `Place a ship in ${system}`,
      })),
      `Resettle: place a ship in a system with your pieces (${fleet} of ${FLEET_REPLENISHED} on the map)`,
    ),
  }
}

function performShip(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const ship = supplied(state, faction, 'Ship')
  if (ship === undefined || fleetOnMap(state, faction) >= FLEET_REPLENISHED || !present(state, faction, system)) {
    throw new Error(`${faction} may not place a ship in ${system}`)
  }
  const placed: GameState = { ...state, figures: move(state.figures, ship, Location.system(system)) }
  const next = said(
    placed,
    `${faction} placed a fresh ship in ${system}: ${fleetOnMap(placed, faction)} of ${FLEET_REPLENISHED} on the map`,
  )
  return shipsNext(next, faction, action['then'] as Action)
}

/** The Resettle's own actions. Undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/flagship-resettle':
      return performResettle(state, action)
    case 'campaign/flagship-keep':
      return performKeep(state, action)
    case 'campaign/flagship-resettle-build':
      return performBuild(state, action)
    case 'campaign/flagship-resettle-ship':
      return performShip(state, action)
    default:
      return undefined
  }
}
