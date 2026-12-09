/**
 * The Intermission after Resolve Fate (campaign rulebook p28-29): Clear Court, Clear Pieces,
 * Repair & Destroy Pieces, and Shift Initiative & Power.
 *
 * They run once Act I's last chapter is scored and each fate is resolved (`resolution.ts`). The
 * last step, Choose Fate, draws from the "B" fates, which are Act II's, as Act II itself is. Neither
 * is built, so the game stops when the Power has been halved.
 *
 * The act's result is the Power Resolve Fate leaves. It is kept (`CampaignState.actPower`) before
 * the Power is halved, so the game's end names the act's leader and can show the Power each player
 * starts Act II with beside it.
 *
 *   - **Clear Court.** Every card in the Court but the Imperial Council goes back to the Court deck,
 *     with the cards attached to them, the agents in the Court go back to their players, and the
 *     Court discard pile is scrapped. Act II's setup shuffles the deck and flips the Council.
 *   - **Clear Pieces.** Trophies and captives go back to their players, and frozen resources, those
 *     in the Imperial Trust (`edicts.ts`) and on the Merchant League (`magnate.ts`), to the supply.
 *     At two players the ambition boxes are emptied.
 *   - **Repair & Destroy Pieces.** Damaged Blight is repaired, then damaged ships and buildings are
 *     destroyed, then the buildings in systems with Blight and no ships.
 *   - A city that goes back to its player covers one of their resource slots. A player left holding
 *     more than their slots allow arranges them, as the base rules have it, in turn order.
 *   - **Shift Initiative & Power.** The player with the most Power takes the initiative, and each
 *     player with more than 1 Power loses half of it, rounding to lose less.
 */

import {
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
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, SystemId } from '@arcs/engine'

import { COUNCIL_SLOT } from './court.js'
import { TRUST } from './edicts.js'
import { LEAGUE } from './magnate.js'
import { campaignState, withCampaignState } from './state.js'

/** The Court cards scrapped from the game, in the Court cards' tracker. */
export const COURT_SCRAP = 'campaign:court-scrap'

/** Sent back to once a player has arranged their slots, to look for the next who must. */
export const Settle = (): Action => ({ type: 'campaign/intermission-settle' })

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
  for (const pile of [TRUST, LEAGUE]) {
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
 * There are no Flagships before Act II.
 */
function repairAndDestroy(state: GameState): GameState {
  const blight = state.damaged.filter((id) => parseFigureId(id).piece === 'Blight')
  let next = said(
    { ...state, damaged: state.damaged.filter((id) => !blight.includes(id)) },
    `Intermission: ${count(blight.length, 'damaged Blight', 'damaged Blight')} repaired`,
  )

  const damaged = onMap(next)
    .map(([, id]) => id)
    .filter((id) => next.damaged.includes(id) && (isShip(id) || isBuilding(id)))
  next = said(
    sendHome(next, damaged),
    `Intermission: damaged pieces destroyed: ${damaged.length === 0 ? 'none' : tally(damaged)}`,
  )

  const pieces = onMap(next)
  const bare = next.board.systems.filter((s) => {
    const here = pieces.filter(([at]) => at === s).map(([, id]) => id)
    return here.some((id) => parseFigureId(id).piece === 'Blight') && !here.some(isShip)
  })
  const razed = pieces.filter(([s, id]) => bare.includes(s) && isBuilding(id)).map(([, id]) => id)
  return said(
    sendHome(next, razed),
    `Intermission: buildings in systems with Blight and no ships destroyed: ${razed.length === 0 ? 'none' : tally(razed)}`,
  )
}

/** The Intermission's steps from Clear Court to Repair & Destroy, with the act's result kept first. */
export function clearForNextAct(state: GameState): GameState {
  const actPower: Partial<Record<FactionId, number>> = {}
  for (const f of state.factions) actPower[f] = state.power[f] ?? 0
  return repairAndDestroy(clearPieces(clearCourt(withCampaignState(state, { actPower }))))
}

/**
 * The first player in turn order whose slots no longer hold what they did, asked to arrange them,
 * or undefined once every player's are settled.
 */
export function unsettled(state: GameState): Continue | undefined {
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
export function shiftInitiativeAndPower(state: GameState): GameState {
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

/** Each player's Power as the act ended, before the Intermission halved it, once it has. */
export function actPowerOf(state: Pick<GameState, 'ext'>): Readonly<Partial<Record<FactionId, number>>> | undefined {
  const { actPower } = campaignState(state)
  return Object.keys(actPower).length === 0 ? undefined : actPower
}
