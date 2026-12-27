/**
 * The cards the Warden's Act II Resolution card carries into Act III (Fate 16, docs/30 section
 * 5.2): Warden's Levy and the 2 Feast Days, with the objective completed. The Skirmishers and Sworn
 * Guardians of the other side print the base game's.
 *
 *   - **Warden's Levy** (lore, `f16-12`). "Levy (Tax)": place on the card a ship from a Vassal's
 *     supply, up to one of a Vassal's for each Fief where its holder is their Lord. While its
 *     holder attacks in battle, the ships on it must take the hits on the attacker before any other
 *     ship does. One destroyed is returned, and is no Trophy.
 *   - **Feast Day** (Vox, `f16-13` and `f16-14`). While it is in the Court no player may harm
 *     another in a Fief. Crisis: scrap it and the agents on it. When Secured: they may replace a
 *     Rival's city that has a Seat with a Loyal one, which keeps the Seat (the errata). Then it is
 *     buried.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **The hits a Levy takes** are the attacker's own and the defender's intercepts, and Railgun
 *     Arrays' volley (FAQ). Its ships roll no dice, and are in the battle for nothing else.
 *   - **A holder who is Lord of fewer Fiefs** returns the ships over the limit at once (FAQ),
 *     damaged ones first, but not while a battle's hits may still be dealt again.
 *   - **A Levy is no harm** to the Vassal, and neither are the hits its ships take. A ship
 *     destroyed goes to its player's supply, and The Dead Live does not take it.
 *   - **Feast Day is between players.** The Empire, the Free States and Blight may be harmed as
 *     ever. A Fief is any cluster with a Lord.
 *   - **The city it replaces** goes to its owner's supply, and one that was damaged is replaced
 *     with a damaged one. It is no harm. It needs a city in the securer's supply, and a player with
 *     a Flagship, who has no cities on the map, may not.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  FEAST_DAY,
  Location,
  WARDENS_LEVY,
  cancelOr,
  contentsOf,
  courtCard,
  has,
  hasLore,
  isFaction,
  move,
  parseFigureId,
  register,
  rulesOf,
  settleSlots,
  slotsInCourt,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FigureId, GameState, LocationId, RuleResult, SystemId } from '@arcs/engine'

import { COURT_SCRAP } from './effects.js'
import { flagshipOf } from './flagship.js'
import { campaignState, withCampaignState } from './state.js'
import { LORD_TITLES, fiefsOf, isVassal, lordOf, seatsOnMap } from './warden.js'
import type { Seat } from './warden.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const inSupply = (state: GameState, faction: FactionId, piece: string): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === piece)

// --- Warden's Levy -------------------------------------------------------------------------------

/** Where the ships on Warden's Levy are, once there has been one. */
export const ON_WARDENS_LEVY: LocationId = 'campaign:wardens-levy'

/** The ships on Warden's Levy. */
export const onWardensLevy = (state: Pick<GameState, 'figures'>): readonly FigureId[] =>
  has(state.figures, ON_WARDENS_LEVY) ? contentsOf(state.figures, ON_WARDENS_LEVY) : []

const shipsOf = (state: GameState, faction: FactionId): readonly FigureId[] =>
  onWardensLevy(state).filter((id) => parseFigureId(id).color === faction)

/** How many ships of `vassal` the card may have in `holder`'s hands: one for each Fief they are Lord of them in. */
export const levyLimit = (state: GameState, holder: FactionId, vassal: FactionId): number =>
  fiefsOf(state, holder).filter((cluster) => isVassal(state, vassal, cluster)).length

/** The Vassals `faction` may levy a ship of: under the limit, with a ship in supply. */
export function leviable(state: GameState, faction: FactionId): readonly FactionId[] {
  return state.factions.filter(
    (f) => f !== faction && shipsOf(state, f).length < levyLimit(state, faction, f) && inSupply(state, f, 'Ship') !== undefined,
  )
}

/** For the `altReady` hook: Levy is open while there is a Vassal's ship to take. */
export function levyReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'levy') return undefined
  return hasLore(state, faction, WARDENS_LEVY) && leviable(state, faction).length > 0
}

/** Whether a card's alternative is Levy. */
export const takesLevy = (action: Action): boolean => action.type === 'action/guild-alt' && action['alt'] === 'levy'

/** Levy, taken as an action: whose ship, or Cancel. */
export function levyAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  return C.ask(
    faction,
    [
      ...leviable(state, faction).map((vassal) => ({
        type: 'campaign/levy',
        faction,
        vassal,
        then,
        label: `Levy a ship of ${vassal}'s`,
      })),
      cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' }),
    ],
    "Levy: place a ship from a Vassal's supply on Warden's Levy",
  )
}

function performLevy(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const vassal = action['vassal'] as FactionId
  const ship = inSupply(state, vassal, 'Ship')
  if (!hasLore(state, faction, WARDENS_LEVY) || ship === undefined || !leviable(state, faction).includes(vassal)) {
    throw new Error(`${faction} may not levy a ship of ${vassal}'s`)
  }
  const figures = has(state.figures, ON_WARDENS_LEVY) ? state.figures : register(state.figures, ON_WARDENS_LEVY)
  return {
    state: said({ ...state, figures: move(figures, ship, ON_WARDENS_LEVY) }, `${faction} levied a ship of ${vassal}'s (Warden's Levy)`),
    continue: C.then(action['then'] as Action),
  }
}

/** For the `hitFirst` hook: the ships on the card take the hits on its holder's attack before any other. */
export const levyTakesHits = (state: GameState, color: ColorId): readonly FigureId[] | undefined =>
  isFaction(color) && hasLore(state, color, WARDENS_LEVY) ? onWardensLevy(state) : undefined

/** Whether a piece is on the card. */
export const isLevied = (state: Pick<GameState, 'figures'>, id: FigureId): boolean =>
  state.figures.at.get(id) === ON_WARDENS_LEVY

/** For the `pieceLabel` hook: a ship on the card, by where it is. The engine says whose. */
export const levyLabel = (state: Pick<GameState, 'figures'>, id: FigureId): string | undefined =>
  isLevied(state, id) ? "Ship on Warden's Levy" : undefined

/**
 * For the `interrupt` hook: ships over the limit are returned, damaged ones first. A Seat returned,
 * a Vassal's last city there gone, or the card in other hands may each do that.
 */
export function settleLevy(state: GameState, next: Continue): RuleResult | undefined {
  if (state.lastRoll !== undefined || onWardensLevy(state).length === 0) return undefined
  const holder = state.factions.find((f) => hasLore(state, f, WARDENS_LEVY))
  const over = state.factions.flatMap((f) => {
    const ships = [...shipsOf(state, f)].sort((a, b) => Number(state.damaged.includes(b)) - Number(state.damaged.includes(a)))
    const kept = holder === undefined || holder === f ? 0 : levyLimit(state, holder, f)
    return ships.length > kept ? [{ faction: f, ships: ships.slice(0, ships.length - kept) }] : []
  })
  if (over.length === 0) return undefined
  const gone = over.flatMap(({ ships }) => ships)
  let { figures } = state
  for (const id of gone) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  const lines = over.map(
    ({ faction, ships }) => `Warden's Levy: ${count(ships.length, 'ship')} of ${faction}'s returned, over 1 for each Fief they are a Vassal in`,
  )
  return {
    state: said({ ...state, figures, damaged: state.damaged.filter((id) => !gone.includes(id)) }, ...lines),
    continue: next,
  }
}

// --- Feast Day -----------------------------------------------------------------------------------

/** Whether a Feast Day is in the Court. */
export const feastOn = (state: GameState): boolean =>
  slotsInCourt(state).some((slot) => {
    const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
    return card !== undefined && rulesOf(card) === FEAST_DAY
  })

/**
 * For the `mayHarm` hook: whether a Feast Day in the Court keeps a player's piece in `s` from harm
 * by another player.
 */
export const feastForbids = (state: GameState, target: ColorId, s: SystemId): boolean =>
  isFaction(target) && lordOf(state, systemInfo(s).cluster) !== undefined && feastOn(state)

/** The first half of its Crisis: the agents on it are scrapped. The card goes after (`court.ts`). */
export function feastCrisis(state: GameState, slot: number): GameState {
  const agents = contentsOf(state.figures, Location.court(slot))
  if (agents.length === 0) return said(state, 'Feast Day: a crisis, with no agents on it')
  let figures = has(state.figures, Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  for (const id of agents) figures = move(figures, id, Location.scrap())
  const whose = state.factions
    .map((f) => ({ f, n: agents.filter((id) => parseFigureId(id).color === f).length }))
    .filter(({ n }) => n > 0)
    .map(({ f, n }) => `${count(n, 'agent')} of ${f}'s`)
  return said({ ...state, figures }, `Feast Day: a crisis, and it is scrapped with ${whose.join(' and ')}`)
}

/** The card out of the game. */
export function scrapFeast(state: GameState, card: string): GameState {
  const courtCards = has(state.courtCards, COURT_SCRAP) ? state.courtCards : register(state.courtCards, COURT_SCRAP)
  return {
    ...said(state, `${courtCard(card).name} was scrapped`),
    courtCards: move(courtCards, card, COURT_SCRAP),
  }
}

/** The Seats whose city `faction` may replace: a Rival's, while they have a city in supply for it. */
export function feastSeats(state: GameState, faction: FactionId): readonly Seat[] {
  if (inSupply(state, faction, 'City') === undefined || flagshipOf(state, faction) !== undefined) return []
  return seatsOnMap(state).filter(({ city }) => parseFigureId(city).color !== faction)
}

/** When Secured: a Rival's Seat city, or none. `done` buries the card. */
export function feastSecured(state: GameState, faction: FactionId, done: Action): RuleResult {
  const seats = feastSeats(state, faction)
  if (seats.length === 0) return { state, continue: C.then(done) }
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...seats.map(({ cluster, city, system }) => ({
          type: 'campaign/feast-seat',
          faction,
          cluster,
          system,
          city,
          then: done,
          label: `Replace ${parseFigureId(city).color}'s Seat city in ${system}`,
        })),
        { ...done, label: 'Replace none' },
      ],
      "Feast Day: you may replace a Rival's city that has a Seat with your own, and take the Seat",
    ),
  }
}

/** The city replaced, damaged where it was, with the Seat above it still. Its owner settles their slots. */
function performFeastSeat(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const cluster = action['cluster'] as number
  const seat = feastSeats(state, faction).find((s) => s.cluster === cluster && s.city === action['city'])
  const mine = inSupply(state, faction, 'City')
  if (seat === undefined || mine === undefined) throw new Error(`${faction} cannot replace the Seat city of Cluster ${cluster}`)
  const { city, system } = seat
  const owner = parseFigureId(city).color
  const swap = (ids: readonly FigureId[]): FigureId[] => ids.map((id) => (id === city ? mine : id))
  const next: GameState = {
    ...said(state, `Feast Day: ${owner}'s city in ${system} became ${faction}'s, who is now ${LORD_TITLES[cluster]!.name}`),
    figures: move(move(state.figures, city, Location.reserve(owner)), mine, Location.system(system)),
    damaged: swap(state.damaged),
    unslotted: swap(state.unslotted),
  }
  return {
    state: withCampaignState(next, { seats: { ...campaignState(state).seats, [cluster]: mine } }),
    continue: C.then(settleSlots(owner, action['then']) as Action),
  }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/levy':
      return performLevy(state, action)
    case 'campaign/feast-seat':
      return performFeastSeat(state, action)
    default:
      return undefined
  }
}
