/**
 * Flagships (campaign rulebook p22-25; docs/25): the piece, its board, gaining one, building and
 * taking hits.
 *
 * Some fates drawn for Act II turn their player into a Flagship. This file is PRs G1, G2 and G4 of
 * docs/25: what a Flagship is, how a player comes to have one, what they build with it, and how it
 * fights. The Control Array's reach is here too. Moving the piece is `flagship-move.ts`, and
 * trading it in as Act III begins is `flagship-resettle.ts`.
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
 * **Building** (p22). A Flagship player builds no city or starport in a building slot on the map
 * (`laws.ts` closes them), and builds on the board instead:
 *
 *   - **An Upgrade or an Armor** while the Flagship is at a planet of the type its slot shows,
 *     and the Hull's two at any planet. Either kind of building goes in any slot. Armor needs its
 *     Upgrade built and fresh. Like anything built, the piece arrives damaged where anyone else
 *     controls the Flagship's system.
 *   - **One ship a turn at the Flagship**, whatever starports are on the board, and two with a
 *     Ship Crane, fresh or damaged. Each is a Build of its own. They are counted at the Flagship
 *     alone (docs/25 ruling 3), so a Free starport the player controls in the same system still
 *     builds its ship.
 *   - **A repair** may be spent on a board piece. The base rule offers it, since it lists a
 *     player's damaged pieces wherever they are; this file gives the piece its name.
 *
 * **Battle** (p23, p24). The base rules fight it, and ask four hooks what a Flagship adds in the
 * system it stands in (`laws.ts`):
 *
 *   - **Dice**: one for each fresh starport on the board, with the player's other ships or alone.
 *     With no ship and no fresh starport the Flagship may not declare a battle. Since no hit
 *     removes it, its player always has an attacking ship left to raid with.
 *   - **Hits** land on the board's pieces: with the ships attacking, and with the buildings
 *     defending, so hits meant for ships reach the board once no other ship is left. A slot's
 *     Armor is hit before its Upgrade. A destroyed piece is a Trophy as any is (docs/25 ruling 4)
 *     and, having stood in no system, provokes no Outrage and no ransack.
 *   - **Interception**: none from the Flagship without a Defense Array, and with one a hit for
 *     each fresh starport on the board.
 *   - **Raid dice** against its player need a building or the Flagship in the battle's system, and
 *     a Tractor Beam there shuts them off.
 *
 * In a Crisis (`events.ts`) the Flagship takes hits once its player has no other fresh ship there:
 * on the rightmost Armor, then on the rightmost Upgrade.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `intermission.ts`, `next-act.ts` or
 * `module.ts`: they import it.
 */

import {
  Continue as C,
  HIDDEN_HARBORS,
  Location,
  contentsOf,
  figureId,
  hasLore,
  move,
  overflowThen,
  parseFigureId,
  place,
  planetResource,
  present,
  register,
  rules,
  system as systemInfo,
} from '@arcs/engine'
import type {
  Action,
  ColorId,
  FactionId,
  FigureId,
  GameState,
  LocationId,
  Resource,
  RuleResult,
  SystemId,
  Tracker,
} from '@arcs/engine'

import { campaignState, judgeFor } from './state.js'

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

export const BUILDINGS = ['City', 'Starport'] as const
export type Building = (typeof BUILDINGS)[number]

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

/** A player's one Flagship figure, in no location until they gain it and once they Resettle it. */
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

/**
 * Control Array (p25): "While your Flagship is in a gate, you may tax any cities in its cluster
 * like they are Loyal." Whether that reaches a system: the Upgrade is built, fresh or damaged,
 * the Flagship stands in a gate, and the system is in the gate's cluster. The gate is in its own
 * cluster, so a city standing in it is reached too (docs/25 ruling 7).
 */
export function controlArrayReaches(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId, s: SystemId): boolean {
  if (!hasUpgrade(state, faction, 'control')) return false
  const at = flagshipSystem(state, faction)
  if (at === undefined) return false
  const gate = systemInfo(at)
  return gate.isGate && systemInfo(s).cluster === gate.cluster
}

// --- Battle and Crises ---------------------------------------------------------------------------

/**
 * For the `battleDice` hook: the dice a Flagship collects attacking in the system it stands in,
 * one for each fresh starport on its board (p23). Undefined where the player has no Flagship.
 */
export function flagshipDice(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId, s: SystemId): number | undefined {
  return flagshipSystem(state, faction) === s ? freshBoardStarports(state, faction) : undefined
}

/**
 * Defense Array (p25): "When your Flagship is defending in battle, it deals intercept hits equal
 * to the number of fresh starports on its Flagship board." Without one it deals none.
 */
export function flagshipIntercept(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId, s: SystemId): number {
  if (flagshipSystem(state, faction) !== s || !hasUpgrade(state, faction, 'defense')) return 0
  return freshBoardStarports(state, faction)
}

/**
 * The Raid Dice Limit against a player with a Flagship (p24): raid dice may be collected "only if
 * there are defending buildings or a defending Flagship". A player with no building on the map is
 * raidable anywhere by the base limit, and a Flagship player often has none, so the Flagship's
 * limit takes that part away. And the Tractor Beam (p25): "When your Flagship is defending in
 * battle, the attacker cannot collect raid dice."
 */
export function flagshipRaidLimit(
  state: Pick<GameState, 'figures' | 'damaged'>,
  faction: FactionId,
  s: SystemId,
): 'open' | 'buildings' | 'none' | undefined {
  const at = flagshipSystem(state, faction)
  if (at === undefined) return undefined
  if (at !== s) return 'buildings'
  return hasUpgrade(state, faction, 'tractor') ? 'none' : 'open'
}

/**
 * The board pieces a hit may land on now: each slot's Armor, and its Upgrade once the Armor is
 * gone (p23). Nothing where the Flagship is not in the system.
 */
export function hittable(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId, s: SystemId): FigureId[] {
  if (flagshipSystem(state, faction) !== s) return []
  const pieces = boardPieces(state, faction)
  const armored = new Set(pieces.filter((p) => p.row === 'armor').map((p) => p.slot))
  return pieces.filter((p) => p.row === 'armor' || !armored.has(p.slot)).map((p) => p.id)
}

/**
 * The order a Crisis hits the board in (p24): "Take each hit to your Flagship with your rightmost
 * Armor. If no Armor remains, take the hit with its rightmost Upgrade."
 */
export function crisisOrder(state: Pick<GameState, 'figures' | 'damaged'>, faction: FactionId): BoardPiece[] {
  // `boardPieces` lists the Upgrades and then the Armor, each left to right: this is its reverse.
  return boardPieces(state, faction).reverse()
}

// --- Lore ----------------------------------------------------------------------------------------

/**
 * For the `alsoShips` hook: the Flagship, in the system it stands in. "Lore that improves your
 * Loyal ships ... does improve your Flagship, since it is a fresh Loyal ship" (p25).
 */
export function flagshipAsShip(state: Pick<GameState, 'figures'>, faction: FactionId, s: SystemId): FigureId[] {
  return flagshipSystem(state, faction) === s ? [flagshipId(faction)] : []
}

/**
 * For the `alsoBuildings` hook: the board's pieces, in the system the Flagship stands in. "Lore
 * that checks for Loyal buildings in a system ... counts Upgrades and Armor as in your Flagship's
 * system unless the lore says 'on the map'" (p25).
 */
export function boardAsBuildings(
  state: Pick<GameState, 'figures' | 'damaged'>,
  faction: FactionId,
  s: SystemId,
): FigureId[] {
  return flagshipSystem(state, faction) === s ? boardPieces(state, faction).map((p) => p.id) : []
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

// --- Building ------------------------------------------------------------------------------------

/**
 * The planet type a Flagship must be at to build in a slot: for its Upgrade, and for the Armor
 * over it (p25, and the board's own art). The Hull's two are built at any planet.
 */
const BUILT_AT: Readonly<Record<Slot, Readonly<Record<Row, Resource | 'any'>>>> = {
  slipstream: { upgrade: 'Fuel', armor: 'Relic' },
  tractor: { upgrade: 'Relic', armor: 'Weapon' },
  control: { upgrade: 'Psionic', armor: 'Material' },
  defense: { upgrade: 'Weapon', armor: 'Psionic' },
  crane: { upgrade: 'Material', armor: 'Fuel' },
  hull: { upgrade: 'any', armor: 'any' },
}

/** The mark each ship built at a Flagship leaves in `usedThisTurn`, which the turn's end clears. */
const SHIP_BUILT = 'flagship-ship:'
const shipBuilt = (faction: FactionId): string => `${SHIP_BUILT}${faction}`

/**
 * The table with no ship built this turn, at a starport or at a Flagship, so that the next build
 * ignores ship build limits (`pirate.ts`).
 */
export const withoutShipLimits = (state: GameState): GameState => ({
  ...state,
  workedThisTurn: state.workedThisTurn.filter((id) => parseFigureId(id).piece !== 'Starport'),
  usedThisTurn: state.usedThisTurn.filter((mark) => !mark.startsWith(SHIP_BUILT)),
})

const BuildOnBoard = (faction: FactionId, slot: Slot, row: Row, piece: Building, then: Action, anywhere = false): Action => ({
  type: 'campaign/flagship-build',
  faction,
  slot,
  row,
  piece,
  ...(anywhere ? { anywhere } : {}),
  then,
  label: `Build ${piece} as ${slotLabel(slot, row)}`,
})

const BuildShip = (faction: FactionId, s: SystemId, then: Action): Action => ({
  type: 'campaign/flagship-ship',
  faction,
  system: s,
  then,
  label: `Build Ship at your Flagship in ${s}`,
})

/** One of a player's pieces of a kind in their supply, if any. */
export function supplied(state: GameState, faction: FactionId, piece: string): FigureId | undefined {
  return contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === piece)
}

/**
 * Whoever else controls a system, if anyone does: "When you build anything in a system that is
 * controlled by anyone other than you, place the piece damaged" (base rulebook 7.2.2). Read
 * before the piece lands, as the base Build reads it.
 */
function heldByAnother(state: GameState, faction: FactionId, s: SystemId): ColorId | undefined {
  return state.colors.find((c) => c !== faction && rules(state, c, s))
}

export const holderName = (color: ColorId): string => (color === 'empire' ? 'the Empire' : color)

/**
 * The slots with room for a piece, whatever planet each asks for. A slot is built in once, and
 * Armor only over an Upgrade that is built and fresh.
 */
function roomOnBoard(state: GameState, faction: FactionId): { slot: Slot; row: Row }[] {
  const built = boardPieces(state, faction)
  const standing = (slot: Slot, row: Row): BoardPiece | undefined => built.find((p) => p.slot === slot && p.row === row)
  return ROWS.flatMap((row) =>
    SLOTS.flatMap((slot) => {
      if (standing(slot, row) !== undefined) return []
      if (row === 'armor') {
        const under = standing(slot, 'upgrade')
        if (under === undefined || under.damaged) return []
      }
      return [{ slot, row }]
    }),
  )
}

/**
 * The slots a player may build in now: those of the planet type their Flagship is at, and the
 * Hull's at any planet. None at a gate, which has no type.
 */
export function openSlots(state: GameState, faction: FactionId): { slot: Slot; row: Row }[] {
  const s = flagshipSystem(state, faction)
  if (s === undefined || systemInfo(s).isGate) return []
  const type = planetResource(state, s)
  return roomOnBoard(state, faction).filter(({ slot, row }) => {
    const needs = BUILT_AT[slot][row]
    return needs === 'any' || needs === type
  })
}

/**
 * Who has a player's piece arrive damaged on their board, if anyone. Out of a turn the player who
 * builds is read as the one acting: a Regent commands the Imperial ships beside their Flagship.
 */
export const boardHeldBy = (state: GameState, faction: FactionId): ColorId | undefined => {
  const s = flagshipSystem(state, faction)
  return s === undefined ? undefined : heldByAnother({ ...state, current: faction }, faction, s)
}

/**
 * For a card that builds on the board "ignoring the need to be at a specific planet" (the
 * Pathfinder's `f09-04`): a city or a starport, whichever the supply has, in each slot with room.
 */
export function buildsAnywhere(state: GameState, faction: FactionId, then: Action): Action[] {
  if (flagshipOf(state, faction) === undefined) return []
  const kinds = BUILDINGS.filter((piece) => supplied(state, faction, piece) !== undefined)
  return roomOnBoard(state, faction).flatMap(({ slot, row }) =>
    kinds.map((piece) => BuildOnBoard(faction, slot, row, piece, then, true)),
  )
}

/** Ships a player may still build at their Flagship this turn: 1, and 2 with a Ship Crane (p25). */
export function shipsLeftAtFlagship(state: GameState, faction: FactionId): number {
  if (flagshipOf(state, faction) === undefined) return 0
  const built = state.usedThisTurn.filter((mark) => mark === shipBuilt(faction)).length
  return Math.max(0, (hasUpgrade(state, faction, 'crane') ? 2 : 1) - built)
}

/**
 * For the `buildExtras` hook: what a Flagship player's Build offers beside the base rules' own.
 * A city or a starport, whichever their supply has, in each slot open now, and a ship at the
 * Flagship while the turn's count allows one.
 */
export function flagshipBuilds(state: GameState, faction: FactionId, then: Action): Action[] {
  const s = flagshipSystem(state, faction)
  if (s === undefined) return []
  const kinds = BUILDINGS.filter((piece) => supplied(state, faction, piece) !== undefined)
  const options = openSlots(state, faction).flatMap(({ slot, row }) =>
    kinds.map((piece) => BuildOnBoard(faction, slot, row, piece, then)),
  )
  if (shipsLeftAtFlagship(state, faction) > 0 && supplied(state, faction, 'Ship') !== undefined) {
    options.push(BuildShip(faction, s, then))
  }
  return options
}

/**
 * For the `buildExtras` hook: a ship of the holder of Judge's Chosen, built at the Judge's Flagship
 * (`chosen.ts`). It counts toward the ships built there this turn. Nothing goes on the Judge's
 * board, which is no ship.
 */
export function judgesFlagshipBuilds(state: GameState, faction: FactionId, then: Action): Action[] {
  const host = judgeFor(state, faction)
  const s = host === undefined ? undefined : flagshipSystem(state, host)
  if (host === undefined || s === undefined || shipsLeftAtFlagship(state, host) === 0) return []
  if (supplied(state, faction, 'Ship') === undefined) return []
  return [{ ...BuildShip(faction, s, then), host, label: `Build Ship at the ${host} Flagship in ${s}` }]
}

function performBuildOnBoard(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as Slot
  const row = action['row'] as Row
  const piece = action['piece'] as Building
  const s = flagshipSystem(state, faction)
  const open = action['anywhere'] === true ? roomOnBoard(state, faction) : openSlots(state, faction)
  if (s === undefined || !open.some((o) => o.slot === slot && o.row === row)) {
    throw new Error(`${faction} may not build their ${slotLabel(slot, row)} now`)
  }
  const id = supplied(state, faction, piece)
  if (id === undefined) throw new Error(`${faction} has no ${piece} to build`)
  const holder = boardHeldBy(state, faction)
  const next: GameState = {
    ...state,
    figures: move(state.figures, id, BoardSlot[row](faction, slot)),
    damaged: holder === undefined ? state.damaged : [...state.damaged, id],
  }
  const line =
    `${faction} built a ${piece.toLowerCase()} on their Flagship board, as the ${slotLabel(slot, row)}` +
    (holder === undefined ? '' : ` (damaged: ${holderName(holder)} controls ${s})`)
  // A city built on the board has left the supply, and so opens a resource slot (`slotsOf`).
  return { state: said(next, line), continue: C.then(action['then'] as Action) }
}

function performBuildShip(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  // Whose Flagship: their own, or the Judge's for the holder of Judge's Chosen.
  const host = (action['host'] as FactionId | undefined) ?? faction
  const s = flagshipSystem(state, host)
  const theirs = host === faction || judgeFor(state, faction) === host
  if (!theirs || s === undefined || shipsLeftAtFlagship(state, host) === 0) {
    throw new Error(`${faction} may not build a ship at ${host === faction ? 'their' : `the ${host}`} Flagship now`)
  }
  const id = supplied(state, faction, 'Ship')
  if (id === undefined) throw new Error(`${faction} has no Ship to build`)
  // Hidden Harbors: "You always build ships fresh", as the base Build reads it.
  const holder = hasLore(state, faction, HIDDEN_HARBORS) ? undefined : heldByAnother(state, faction, s)
  const next: GameState = {
    ...state,
    figures: move(state.figures, id, Location.system(s)),
    damaged: holder === undefined ? state.damaged : [...state.damaged, id],
    usedThisTurn: [...state.usedThisTurn, shipBuilt(host)],
  }
  const line =
    `${faction} built a ship at ${host === faction ? 'their' : `the ${host}`} Flagship in ${s}` +
    (holder === undefined ? '' : ` (damaged: ${holderName(holder)} controls ${s})`)
  return { state: said(next, line), continue: C.then(action['then'] as Action) }
}

/**
 * For the `pieceLabel` hook: a board piece by its slot, "Ship Crane Armor". Undefined for a piece
 * that is on no Flagship board, which the base rules name.
 */
export function boardPieceLabel(state: Pick<GameState, 'figures'>, id: FigureId): string | undefined {
  const at = state.figures.at.get(id)
  if (at?.startsWith('flagship:') !== true) return undefined
  const [, , slot, row] = at.split(':')
  return slotLabel(slot as Slot, row as Row)
}

/** The Flagship's own actions. Undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/flagship-place') return performPlace(state, action)
  if (action.type === 'campaign/flagship-build') return performBuildOnBoard(state, action)
  if (action.type === 'campaign/flagship-ship') return performBuildShip(state, action)
  return undefined
}
