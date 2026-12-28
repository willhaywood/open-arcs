/**
 * The Intermission (campaign rulebook p28-29), from Resolve Fate to Choose Fate, a step at a time.
 *
 * An act's last chapter is scored, and then each step is its own action, so a step may stop to ask
 * and the next goes on from what it left. In order (docs/24 section 5, steps 2 to 7):
 *
 *   - **Resolve Fate**, one player at a time in turn order (`resolution.ts`). A Resolution card may
 *     ask its player something once its steps are applied, before the next player's.
 *   - **Clear Court, Clear Pieces, and Repair & Destroy Pieces**, with the act's result kept
 *     first.
 *   - **The fleet.** A player with no ships and no starports on the map places 3 fresh ships in a
 *     gate of their choice, in turn order. It comes after Repair & Destroy, which is what can
 *     leave a player with nothing.
 *   - **Settle.** A player whose slots a returned city covered arranges them, in turn order.
 *   - **Shift Initiative & Power**, once every player's slots are settled.
 *   - **Choose Fate** (`choose-fate.ts`), and then the act is over: the next one is set up, or
 *     the game ends there (`next-act.ts`).
 *
 * The act's result is the Power Resolve Fate leaves. It is kept (`CampaignState.actPower`) before
 * the Power is halved, so the screen between acts names the act's leader and can show the Power
 * each player starts the next act with beside it.
 *
 *   - **Clear Court.** Every card in the Court but the Imperial Council goes back to the Court deck,
 *     with the cards attached to them, the agents in the Court go back to their players, and the
 *     Court discard pile is scrapped. The next act's setup shuffles the deck and flips the Council.
 *   - **Clear Pieces.** Trophies and captives go back to their players, and frozen resources, those
 *     in the Imperial Trust (`edicts.ts`) and on the Merchant League (`magnate.ts`), to the supply.
 *     At two players the ambition boxes are emptied.
 *   - **Repair & Destroy Pieces.** Damaged Blight is repaired, then damaged ships and buildings are
 *     destroyed, those on a Flagship board with them, then the buildings in systems with Blight
 *     and no ships. A Flagship is a ship there (`flagship.ts`). A Banner goes as a building does,
 *     as Banners of Hegemony has it (`hegemon.ts`).
 *   - **The fleet.** Any gate in play may take it, as with the base game's rule for a player swept
 *     from the map at the end of their turn (rulebook p22), and fewer than 3 are placed if fewer
 *     are in the player's supply. A city alone does not hold the map, and a Flagship does.
 *   - A city that goes back to its player covers one of their resource slots. A player left holding
 *     more than their slots allow arranges them, as the base rules have it, in turn order.
 *   - **Shift Initiative & Power.** The player with the most Power takes the initiative, and each
 *     player with more than 1 Power loses half of it, rounding to lose less.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  ResourceSlot,
  contentsOf,
  courtSlots,
  isResourceToken,
  move,
  moveAll,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  register,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { dealNextFates } from './choose-fate.js'
import { COUNCIL_SLOT } from './court.js'
import { TRUST } from './edicts.js'
import { boardPieces, isShiplike, slotLabel } from './flagship.js'
import { LEAGUE } from './magnate.js'
import { ARSENAL } from './peacekeeper.js'
import { COURT_SCRAP } from './effects.js'
import { actOf, fateActOf } from './fate-acts.js'
import { resolutionOf, resolveFate } from './resolution.js'
import { campaignState, withCampaignState } from './state.js'

/** One player's Resolve Fate. */
const ResolveFate = (faction: FactionId): Action => ({ type: 'campaign/resolve-fate', faction })

/** Clear Court, Clear Pieces, and Repair & Destroy Pieces. */
const Clear = (): Action => ({ type: 'campaign/intermission-clear' })

/** Look for the next player with no ships and no starports on the map. */
const Fleet = (): Action => ({ type: 'campaign/intermission-fleet' })

/** A player with nothing on the map places their fleet in a gate. */
const PlaceFleet = (faction: FactionId, system: SystemId): Action => ({
  type: 'campaign/intermission-fleet-place',
  faction,
  system,
  label: `Place ships in ${system}`,
})

/** Sent back to once a player has arranged their slots, to look for the next who must. */
export const Settle = (): Action => ({ type: 'campaign/intermission-settle' })

/** How many fresh ships a player with nothing on the map places. */
const FLEET = 3

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** "a, b and c". */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** "no cards", "1 card", "3 cards". */
const count = (n: number, one: string, many = `${one}s`): string => `${n === 0 ? 'no' : n} ${n === 1 ? one : many}`

const PIECE_NAMES: Readonly<Record<string, readonly [string, string]>> = {
  Ship: ['ship', 'ships'],
  City: ['city', 'cities'],
  Starport: ['starport', 'starports'],
  Agent: ['agent', 'agents'],
  Blight: ['Blight', 'Blight'],
  Banner: ['Banner', 'Banners'],
}

const COLOR_NAMES: Readonly<Record<string, string>> = { empire: 'Imperial', free: 'Free', blights: '' }

/** Pieces counted by color and kind: "2 Imperial ships, 1 red city and 3 Blight". */
function tally(ids: readonly FigureId[]): string {
  const counts = new Map<string, number>()
  for (const id of ids) {
    const { color, piece } = parseFigureId(id)
    const key = `${color} ${piece}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return list(
    [...counts].map(([key, n]) => {
      const [color, piece] = key.split(' ') as [string, string]
      const [one, many] = PIECE_NAMES[piece] ?? [piece, piece]
      return [String(n), COLOR_NAMES[color] ?? color, n === 1 ? one : many].filter((w) => w !== '').join(' ')
    }),
  )
}

/** Each piece sent home to its own color's supply, and so no longer damaged. */
function sendHome(state: GameState, ids: readonly FigureId[]): GameState {
  let figures = state.figures
  for (const id of ids) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  const gone = new Set(ids)
  return {
    ...state,
    figures,
    damaged: state.damaged.filter((id) => !gone.has(id)),
    unslotted: state.unslotted.filter((id) => !gone.has(id)),
  }
}

/** The pieces on the map, with the system each stands in. */
const onMap = (state: GameState): [SystemId, FigureId][] =>
  state.board.systems.flatMap((s) => contentsOf(state.figures, Location.system(s)).map((id): [SystemId, FigureId] => [s, id]))

const isShip = (id: FigureId): boolean => parseFigureId(id).piece === 'Ship'
const isBuilding = (id: FigureId): boolean => ['City', 'Starport'].includes(parseFigureId(id).piece)

/**
 * A building, or a Banner, which Banners of Hegemony has "harmed and repaired like buildings" and
 * destroyed by Blight "in the Intermission if no ships are in their system".
 */
const isBuildinglike = (id: FigureId): boolean => isBuilding(id) || parseFigureId(id).piece === 'Banner'

/**
 * B. Clear Court: "Return all cards in the Court except the Imperial Council to the Court deck",
 * attached cards with them; "Return all agents from the Court to their players"; "Scrap the Court
 * discard pile."
 */
function clearCourt(state: GameState): GameState {
  const slots = [COUNCIL_SLOT, ...courtSlots(state.factions.length)]
  let courtCards = state.courtCards
  let back = 0
  for (const n of slots) {
    // The Council stays in its slot. A card attached to it goes back with the others.
    const piles = n === COUNCIL_SLOT ? [CourtPile.attached(n)] : [CourtPile.slot(n), CourtPile.attached(n)]
    for (const pile of piles) {
      if (!courtCards.contents.has(pile)) continue
      const cards = contentsOf(courtCards, pile)
      back += cards.length
      courtCards = moveAll(courtCards, [...cards], CourtPile.deck())
    }
  }
  if (!courtCards.contents.has(COURT_SCRAP)) courtCards = register(courtCards, COURT_SCRAP)
  const discard = contentsOf(courtCards, CourtPile.discard())
  courtCards = moveAll(courtCards, [...discard], COURT_SCRAP)

  const agents = slots.flatMap((n) => (state.figures.contents.has(Location.court(n)) ? contentsOf(state.figures, Location.court(n)) : []))
  return said(
    sendHome({ ...state, courtCards }, agents),
    `Intermission: the Court is cleared. ${count(back, 'card')} back to the Court deck, ` +
      `${count(agents.length, 'agent')} back to their players, and ${count(discard.length, 'card')} ` +
      'from the Court discard pile scrapped',
  )
}

/**
 * C. Clear Pieces: "Return all Trophies and Captives to their players. Return all frozen resources
 * ..., including from the Imperial Trust on the First Regent tile, to the supply. 2 Players Only:
 * Return all resources from ambition boxes to the supply."
 */
function clearPieces(state: GameState): GameState {
  const held = state.factions.flatMap((f) => [
    ...contentsOf(state.figures, Location.trophies(f)),
    ...contentsOf(state.figures, Location.captives(f)),
  ])
  let next = said(
    sendHome(state, held),
    `Intermission: trophies and captives go back to their players: ${held.length === 0 ? 'none were held' : tally(held)}`,
  )

  let resources = next.resources
  let frozen = 0
  // Arsenal Keepers' pile is registered at the Peacekeeper's setup, so an older game has none.
  for (const pile of [TRUST, LEAGUE, ARSENAL]) {
    if (!resources.contents.has(pile)) continue
    for (const token of contentsOf(resources, pile).filter(isResourceToken)) {
      resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
      frozen += 1
    }
  }
  next = said({ ...next, resources }, `Intermission: ${count(frozen, 'frozen resource')} back to the supply`)

  // The two-player ambition boxes hold the resources of the Empire's two clusters (`setup.ts`).
  const boxes = ResourceSlot.ambitionBoxes()
  const boxed = next.resources.contents.has(boxes) ? contentsOf(next.resources, boxes) : []
  if (state.factions.length === 2) {
    let emptied = next.resources
    for (const token of boxed) emptied = move(emptied, token, ResourceSlot.supply(parseResourceToken(token).resource))
    next = said(
      { ...next, resources: emptied },
      `Intermission: the ambition boxes are emptied, ${count(boxed.length, 'resource')} back to the supply`,
    )
  }
  return next
}

/**
 * D. Repair & Destroy Pieces: "Repair all damaged Blight. Destroy all damaged ships, buildings,
 * and Flagship Upgrades and Armor. Destroy all buildings in systems that have Blight and no ships."
 * A Flagship is a ship, and so keeps the buildings in its system. A fresh Armor is left over the
 * slot of a destroyed Upgrade, which may be built under it again: the rulebook pairs them only
 * when one is built. A Banner is destroyed as a building is, and kept by a Flagship as one is.
 */
function repairAndDestroy(state: GameState): GameState {
  const blight = state.damaged.filter((id) => parseFigureId(id).piece === 'Blight')
  let next = said(
    { ...state, damaged: state.damaged.filter((id) => !blight.includes(id)) },
    `Intermission: ${count(blight.length, 'damaged Blight', 'damaged Blight')} repaired`,
  )

  const damaged = onMap(next)
    .map(([, id]) => id)
    .filter((id) => next.damaged.includes(id) && (isShip(id) || isBuildinglike(id)))
  next = said(
    sendHome(next, damaged),
    `Intermission: damaged pieces destroyed: ${damaged.length === 0 ? 'none' : tally(damaged)}`,
  )

  // Said only of a table with a Flagship, so that an act without one reads as it did.
  const boards = next.factions.map((f) => [f, boardPieces(next, f)] as const).filter(([, held]) => held.length > 0)
  if (boards.length > 0) {
    const worn = boards.flatMap(([f, held]) => held.filter((p) => p.damaged).map((p) => ({ f, ...p })))
    next = said(
      sendHome(next, worn.map((p) => p.id)),
      `Intermission: damaged Flagship Upgrades and Armor destroyed: ${
        worn.length === 0 ? 'none' : list(worn.map((p) => `${p.f}'s ${slotLabel(p.slot, p.row)}`))
      }`,
    )
  }

  const pieces = onMap(next)
  const bare = next.board.systems.filter((s) => {
    const here = pieces.filter(([at]) => at === s).map(([, id]) => id)
    return here.some((id) => parseFigureId(id).piece === 'Blight') && !here.some(isShiplike)
  })
  const razed = pieces.filter(([s, id]) => bare.includes(s) && isBuildinglike(id)).map(([, id]) => id)
  return said(
    sendHome(next, razed),
    `Intermission: buildings in systems with Blight and no ships destroyed: ${razed.length === 0 ? 'none' : tally(razed)}`,
  )
}

/** Clear Court, Clear Pieces, and Repair & Destroy Pieces, with the act's result kept first. */
function clearForNextAct(state: GameState): GameState {
  const actPower: Partial<Record<FactionId, number>> = {}
  for (const f of state.factions) actPower[f] = state.power[f] ?? 0
  return repairAndDestroy(clearPieces(clearCourt(withCampaignState(state, { actPower }))))
}

/**
 * The first player in turn order whose slots no longer hold what they did, asked to arrange them,
 * or undefined once every player's are settled.
 */
function unsettled(state: GameState): Continue | undefined {
  for (const f of state.initiativeOrder) {
    const next = overflowThen(state, f, Settle())
    if (next.kind !== 'then') return next
  }
  return undefined
}

/**
 * E. Shift Initiative & Power: "Give the initiative marker to the player with the most Power", the
 * earliest in turn order of those level; "Each player who has more than 1 Power loses half their
 * Power, rounding to lose less Power."
 */
function shiftInitiativeAndPower(state: GameState): GameState {
  const power = (f: FactionId): number => state.power[f] ?? 0
  const holder = state.initiativeOrder.reduce((a, b) => (power(b) > power(a) ? b : a))
  const level = state.initiativeOrder.filter((f) => f !== holder && power(f) === power(holder))
  const at = state.factions.indexOf(holder)
  const initiativeOrder = [...state.factions.slice(at), ...state.factions.slice(0, at)]

  const halved: Partial<Record<FactionId, number>> = { ...state.power }
  const changes: string[] = []
  for (const f of state.factions) {
    if (power(f) <= 1) continue
    halved[f] = power(f) - Math.floor(power(f) / 2)
    changes.push(`${f} ${power(f)} to ${halved[f]}`)
  }
  return said(
    { ...state, initiativeOrder, power: halved },
    `Intermission: ${holder} has the most Power, ${power(holder)}` +
      (level.length > 0 ? `, level with ${list(level)} and ahead in turn order` : '') +
      ', and takes the initiative',
    changes.length === 0 ? 'Intermission: nobody has more than 1 Power to halve' : `Intermission: Power is halved: ${changes.join(', ')}`,
  )
}

/** Whether a player has a ship or a starport on the map. A Flagship is a ship (docs/25). */
function holdsTheMap(state: GameState, faction: FactionId): boolean {
  return onMap(state).some(([, id]) => {
    const { color, piece } = parseFigureId(id)
    return color === faction && (isShiplike(id) || piece === 'Starport')
  })
}

/** The ships in a player's supply, all fresh: a ship sent home is repaired on the way. */
const freshShips = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter(isShip)

/** The act's last chapter is scored: the Intermission begins with the first player in turn order. */
export function beginIntermission(state: GameState): RuleResult {
  return { state, continue: C.then(ResolveFate(state.initiativeOrder[0]!)) }
}

/** One player's Resolve Fate, then the next player's in turn order, then the table is cleared. */
export function performResolveFate(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const at = state.initiativeOrder.indexOf(faction)
  if (at === -1) throw new Error(`${faction} is not in the turn order`)
  const after = state.initiativeOrder[at + 1]
  const then = after === undefined ? Clear() : ResolveFate(after)
  const resolved = resolveFate(state, faction)
  const card = resolutionOf(resolved, faction, actOf(state))
  const asks = card?.applied === true ? fateActOf(state, faction)?.afterResolve : undefined
  return asks === undefined ? { state: resolved, continue: C.then(then) } : asks(resolved, faction, card!.completed, then)
}

/** Clear Court, Clear Pieces, and Repair & Destroy Pieces, then the fleet. */
export function performClear(state: GameState): RuleResult {
  return { state: clearForNextAct(state), continue: C.then(Fleet()) }
}

/**
 * The first player in turn order with no ships and no starports on the map is asked for a gate,
 * any gate in play. Once there is nobody left to ask, the players settle their slots.
 */
export function performFleet(state: GameState): RuleResult {
  const swept = state.initiativeOrder.find((f) => !holdsTheMap(state, f) && freshShips(state, f).length > 0)
  if (swept === undefined) return { state, continue: C.then(Settle()) }
  const gates = state.board.systems.filter((s) => systemInfo(s).isGate)
  return {
    state,
    continue: C.ask(
      swept,
      gates.map((g) => PlaceFleet(swept, g)),
      'You have no ships or starports on the map: place 3 fresh ships in a gate',
    ),
  }
}

/** The fleet placed, 3 ships or as many as the supply holds, and then the next player is looked for. */
export function performFleetPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const target = action['system'] as SystemId
  if (holdsTheMap(state, faction)) throw new Error(`${faction} has ships or starports on the map`)
  if (!state.board.systems.includes(target) || !systemInfo(target).isGate) {
    throw new Error(`${target} is not a gate in play`)
  }
  const ships = freshShips(state, faction).slice(0, FLEET)
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(target))
  return {
    state: said(
      { ...state, figures },
      `Intermission: ${faction} has no ships or starports on the map and places ${count(ships.length, 'fresh ship')} in ${target}`,
    ),
    continue: C.then(Fleet()),
  }
}

/**
 * The first player in turn order whose slots need arranging is asked to, and sent back here. Once
 * every player's are settled, the initiative and the Power shift and each player chooses a fate
 * for the next act (`choose-fate.ts`).
 */
export function performSettleSlots(state: GameState): RuleResult {
  const arrange = unsettled(state)
  if (arrange !== undefined) return { state, continue: arrange }
  return dealNextFates(shiftInitiativeAndPower(state))
}

/** Each player's Power as the act ended, before the Intermission halved it, once it has. */
export function actPowerOf(state: Pick<GameState, 'ext'>): Readonly<Partial<Record<FactionId, number>>> | undefined {
  const { actPower } = campaignState(state)
  return Object.keys(actPower).length === 0 ? undefined : actPower
}
