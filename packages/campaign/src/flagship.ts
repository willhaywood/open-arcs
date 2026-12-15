/**
 * Flagships (campaign rulebook p22-25; docs/25): the piece, its board, and gaining one.
 *
 * Some fates drawn for Act II turn their player into a Flagship. This file is PR G1 of docs/25:
 * what a Flagship is and how a player comes to have one. Building on the board, moving the piece
 * and battling with it are the PRs after.
 *
 *   - **The piece** is a figure of a kind of its own, `Flagship`, one a player. It is a fresh
 *     Loyal ship that cannot be removed from the map, and the second half holds because no rule
 *     that damages, destroys, scraps or picks a ship can name it: each asks for a `Ship`. Where
 *     it counts as a ship, the rule says so (`isShiplike`).
 *   - **The board** is twelve locations a player: six Upgrade slots, left to right, and an Armor
 *     slot over each. A slot holds one of the player's own cities or starports. Built is "not
 *     empty", and damaged is the figure in `state.damaged`, as for any piece. A piece there is in
 *     no system, so nothing that reads a system's buildings sees it: no tax, no shipyard, no
 *     catapult, no Outrage. A city there has left the supply, and so opens a resource slot.
 *   - **Gaining one** is the back of the board: the piece goes in a system with the player's
 *     Loyal pieces, and then each Loyal city and starport on the map is replaced with a Free one
 *     of its kind. The fate's own setup card places the starting pieces on the board.
 *
 * Read from the board and the rulebook, where they leave a choice (docs/25 section 6.1):
 *
 *   - **A player with no piece on the map** places the Flagship at any gate in play. The
 *     Intermission gives a player with no ships and no starports 3 ships before any fate sets
 *     up, so this is a player whose supply had none.
 *   - **The swap keeps what the building was**: a damaged building is replaced with a damaged
 *     one, and a Cloud City, which stands beside the slots, with a Free city beside them.
 *   - **The Free supply cannot run out**: "use a proxy piece" (p15). A Free building is made
 *     when the supply has none.
 *   - **A starting piece is fresh**, and one whose kind the player's supply lacks is not placed.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `intermission.ts`, `next-act.ts` or
 * `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  contentsOf,
  figureId,
  move,
  overflowThen,
  parseFigureId,
  place,
  present,
  register,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, LocationId, RuleResult, SystemId, Tracker } from '@arcs/engine'

import { campaignState } from './state.js'

/** The six Upgrades, left to right as the board prints them. */
export const SLOTS = ['slipstream', 'tractor', 'control', 'defense', 'crane', 'hull'] as const
export type Slot = (typeof SLOTS)[number]

/** A slot's two rows: the Upgrade, and the Armor over it. */
export const ROWS = ['upgrade', 'armor'] as const
export type Row = (typeof ROWS)[number]

export const SLOT_NAME: Readonly<Record<Slot, string>> = {
  slipstream: 'Slipstream Drive',
  tractor: 'Tractor Beam',
  control: 'Control Array',
  defense: 'Defense Array',
  crane: 'Ship Crane',
  hull: 'Hull',
}

/** Where a board piece stands: one location a slot and row, for each Flagship player. */
export const BoardSlot = {
  upgrade: (f: FactionId, slot: Slot): LocationId => `flagship:${f}:${slot}:upgrade`,
  armor: (f: FactionId, slot: Slot): LocationId => `flagship:${f}:${slot}:armor`,
} as const

/** "Ship Crane", and "Ship Crane Armor" for the slot over it. */
export const slotLabel = (slot: Slot, row: Row): string => (row === 'armor' ? `${SLOT_NAME[slot]} Armor` : SLOT_NAME[slot])

type Building = 'City' | 'Starport'

/** The pieces a fate's setup places on the board: a city or a starport on each Upgrade named. */
export type StartingPieces = Readonly<Partial<Record<Slot, Building>>>

/** A piece on a Flagship board. */
export interface BoardPiece {
  readonly slot: Slot
  readonly row: Row
  readonly id: FigureId
  readonly piece: Building
  readonly damaged: boolean
}

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** "a, b and c". */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const isBuilding = (piece: string): piece is Building => piece === 'City' || piece === 'Starport'

// --- Queries -------------------------------------------------------------------------------------

/** The one Flagship figure a player may come to have. It is in no location until they gain it. */
const flagshipId = (faction: FactionId): FigureId => figureId(faction, 'Flagship', 1)

/** A player's Flagship, or undefined while they have none. */
export function flagshipOf(state: Pick<GameState, 'figures'>, faction: FactionId): FigureId | undefined {
  const id = flagshipId(faction)
  return state.figures.at.has(id) ? id : undefined
}

/** The system a player's Flagship stands in, or undefined while they have none. */
export function flagshipSystem(state: Pick<GameState, 'figures'>, faction: FactionId): SystemId | undefined {
  const at = state.figures.at.get(flagshipId(faction))
  return at?.startsWith('system:') === true ? at.slice('system:'.length) : undefined
}

/**
 * Whether a piece counts where a rule counts ships: a ship, or a Flagship, which "is a fresh
 * Loyal ship". The rules that damage, destroy, move or count ships one at a time still ask for a
 * `Ship`.
 */
export function isShiplike(id: FigureId): boolean {
  const { piece } = parseFigureId(id)
  return piece === 'Ship' || piece === 'Flagship'
}

/** The pieces on a player's board, Upgrades left to right and then Armor. None without a Flagship. */
export function boardPieces(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId): BoardPiece[] {
  if (flagshipOf(state, faction) === undefined) return []
  return ROWS.flatMap((row) =>
    SLOTS.flatMap((slot): BoardPiece[] => {
      const id = contentsOf(state.figures, BoardSlot[row](faction, slot))[0]
      if (id === undefined) return []
      const { piece } = parseFigureId(id)
      if (!isBuilding(piece)) throw new Error(`${id} is on a Flagship board and is not a building`)
      return [{ slot, row, id, piece, damaged: state.damaged.includes(id) }]
    }),
  )
}

/** Whether an Upgrade is built. It gives its benefit fresh or damaged (p22). */
export function hasUpgrade(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId, slot: Slot): boolean {
  return boardPieces(state, faction).some((p) => p.row === 'upgrade' && p.slot === slot)
}

/** The fresh starports on a player's board, Upgrades and Armor alike: its dice in battle (p23). */
export function freshBoardStarports(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId): number {
  return boardPieces(state, faction).filter((p) => p.piece === 'Starport' && !p.damaged).length
}

// --- Gaining a Flagship --------------------------------------------------------------------------

const PlaceFlagship = (faction: FactionId, s: SystemId, start: StartingPieces, then: Action): Action => ({
  type: 'campaign/flagship-place',
  faction,
  system: s,
  start,
  then,
  label: `Place your Flagship in ${s}`,
})

/** The systems a new Flagship may be placed in: those with the player's pieces, or any gate. */
export function flagshipSites(state: GameState, faction: FactionId): SystemId[] {
  const held = state.board.systems.filter((s) => present(state, faction, s))
  return held.length > 0 ? held : state.board.systems.filter((s) => systemInfo(s).isGate)
}

/**
 * A player gains a Flagship: they are asked for its system, and the rest follows the answer.
 * `start` is what the fate's setup card places on the board, and `then` is what the setup goes on
 * to once the player's resource slots are settled.
 */
export function gainFlagship(state: GameState, faction: FactionId, start: StartingPieces, then: Action): RuleResult {
  if (flagshipOf(state, faction) !== undefined) throw new Error(`${faction} has a Flagship already`)
  return {
    state,
    continue: C.ask(
      faction,
      flagshipSites(state, faction).map((s) => PlaceFlagship(faction, s, start, then)),
      'Flagship: place it in a system with your pieces',
    ),
  }
}

/** A Free building of a kind from the supply, or a proxy made for the purpose when it has none. */
function freeBuilding(figures: Tracker, piece: Building): { figures: Tracker; id: FigureId } {
  const supplied = contentsOf(figures, Location.reserve('free')).find((id) => parseFigureId(id).piece === piece)
  if (supplied !== undefined) return { figures, id: supplied }
  let most = 0
  for (const id of figures.at.keys()) {
    const f = parseFigureId(id)
    if (f.color === 'free' && f.piece === piece) most = Math.max(most, f.index)
  }
  const id = figureId('free', piece, most + 1)
  return { figures: place(figures, [id], Location.reserve('free')), id }
}

/**
 * "Replace all Loyal cities and starports on the map with Free cities and starports,
 * respectively." Each goes back to its player's supply, and the Free one stands as it stood.
 */
function swapBuildings(state: GameState, faction: FactionId): { state: GameState; swapped: string[] } {
  let figures = state.figures
  let damaged = state.damaged
  let unslotted = state.unslotted
  const swapped: string[] = []
  for (const s of state.board.systems) {
    for (const loyal of contentsOf(state.figures, Location.system(s))) {
      const { color, piece } = parseFigureId(loyal)
      if (color !== faction || !isBuilding(piece)) continue
      const free = freeBuilding(figures, piece)
      figures = move(move(free.figures, loyal, Location.reserve(faction)), free.id, Location.system(s))
      const worn = damaged.includes(loyal)
      if (worn) damaged = [...damaged.filter((id) => id !== loyal), free.id]
      if (unslotted.includes(loyal)) unslotted = [...unslotted.filter((id) => id !== loyal), free.id]
      swapped.push(`the ${worn ? 'damaged ' : ''}${piece.toLowerCase()} in ${s}`)
    }
  }
  return { state: { ...state, figures, damaged, unslotted }, swapped }
}

/** The board's twelve locations, each of which takes the player's own cities and starports alone. */
function registerBoard(figures: Tracker, faction: FactionId): Tracker {
  const rule = (id: FigureId): boolean => {
    const f = parseFigureId(id)
    return f.color === faction && isBuilding(f.piece)
  }
  let next = figures
  for (const row of ROWS) for (const slot of SLOTS) next = register(next, BoardSlot[row](faction, slot), { rule })
  return next
}

/** The fate's starting pieces, fresh from the supply onto the Upgrades named. */
function placeStart(state: GameState, faction: FactionId, start: StartingPieces): { state: GameState; lines: string[] } {
  let figures = state.figures
  const placed: string[] = []
  const short: string[] = []
  for (const slot of SLOTS) {
    const piece = start[slot]
    if (piece === undefined) continue
    const id = contentsOf(figures, Location.reserve(faction)).find((held) => parseFigureId(held).piece === piece)
    if (id === undefined) {
      short.push(`a ${piece.toLowerCase()} for the ${SLOT_NAME[slot]}`)
      continue
    }
    figures = move(figures, id, BoardSlot.upgrade(faction, slot))
    placed.push(`a ${piece.toLowerCase()} on the ${SLOT_NAME[slot]}`)
  }
  return {
    state: { ...state, figures },
    lines: [
      ...(placed.length === 0 ? [] : [`${faction} placed ${list(placed)} on their Flagship board`]),
      ...(short.length === 0 ? [] : [`${faction} has no piece left in their supply to place ${list(short)}`]),
    ],
  }
}

function performPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const s = action['system'] as SystemId
  const start = action['start'] as StartingPieces
  const then = action['then'] as Action
  if (flagshipOf(state, faction) !== undefined) throw new Error(`${faction} has a Flagship already`)
  if (!flagshipSites(state, faction).includes(s)) throw new Error(`${faction} may not place a Flagship in ${s}`)

  const placed: GameState = { ...state, figures: place(state.figures, [flagshipId(faction)], Location.system(s)) }
  const swap = swapBuildings(placed, faction)
  const boarded: GameState = { ...swap.state, figures: registerBoard(swap.state.figures, faction) }
  const started = placeStart(boarded, faction, start)
  const next = said(
    started.state,
    `${faction} gained a Flagship and placed it in ${s}`,
    swap.swapped.length === 0
      ? `${faction} has no city or starport on the map to replace`
      : `${faction}'s buildings on the map became Free: ${list(swap.swapped)}`,
    ...started.lines,
  )
  // A city back in the supply covers a resource slot again (`slotsOf`).
  return { state: next, continue: overflowThen(next, faction, then) }
}

// --- The development option ----------------------------------------------------------------------

/**
 * What the development option's Flagship starts with: a starport on the Slipstream Drive and a
 * city on the Hull, which is one of each kind to see on the board.
 */
export const DEV_START: StartingPieces = { slipstream: 'Starport', hull: 'City' }

/** The players the development option gives a Flagship, each in turn, and then `then`. */
export const DevFlagships = (left: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/dev-flagships',
  left: [...left],
  then,
})

/**
 * The players the development option names (`CampaignSetup.dev.flagships`), in turn order. No
 * fate grants a Flagship until the four that do are built, and this is the way in until then.
 */
export function devFlagships(state: GameState): FactionId[] {
  const named = campaignState(state).devFlagships
  return state.initiativeOrder.filter((f) => named.includes(f))
}

function performDevFlagships(state: GameState, action: Action): RuleResult {
  const [faction, ...left] = action['left'] as FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }
  return gainFlagship(state, faction, DEV_START, DevFlagships(left, then))
}

/** The Flagship's own actions. Undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/flagship-place') return performPlace(state, action)
  if (action.type === 'campaign/dev-flagships') return performDevFlagships(state, action)
  return undefined
}
