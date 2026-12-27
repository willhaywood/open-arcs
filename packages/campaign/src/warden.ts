/**
 * The Warden (Fate 16, Act II): a fate drawn for Act II, who claims whole clusters as Fiefs, taxes
 * them as their Lord, and binds the players who live there as Vassals (docs/28 section 4).
 *
 *   - **Setup** (objective card, setup side): take the 6 Seat tokens, one for each cluster; gain
 *     Claims of Nobility; add the laws Seats & Fiefs and Feudal Law; replenish the fleet.
 *   - **Objective**, 22: at the end of each chapter, 2 for each Seat they control, and 1 for each
 *     city on the map in the Fiefs they are Lord of, Free cities and Seat cities included.
 *   - **Claims of Nobility** (lore). "Claim Fief (Tax)": attach the card to a Court card; if you do,
 *     place a Seat above a Loyal city you control in a cluster with no Seat. Its Crisis makes its
 *     holder take that action. Whoever secures the Court card takes it.
 *   - **Seats & Fiefs** (law): the player of a city with a Seat is Lord of its cluster, their Fief,
 *     and has its title. Rivals with a Loyal city or a Flagship there are their Vassals, there
 *     alone. A Seat city removed from the map returns its Seat and its title.
 *   - **Feudal Law** (law): a Lord may tax any city in their Fief, ignoring control, and still takes
 *     Captives from Vassals. A Lord who harms their Vassal there, or a Vassal their Lord, provokes
 *     Outrage with all the Fief's cities, after a battle's hits and before its raid, hits or none. A
 *     Vassal who destroys a rival Vassal's city there provokes none.
 *
 * Where the cards leave a choice, this file reads them as docs/28 section 4 settles:
 *
 *   - **A Seat is state**, kept by its cluster with the city it stands above. Lord, Fief and Vassal
 *     are read off it, and the titles are shown to the table rather than held as cards.
 *   - **Any way a city leaves the map** takes its Seat off, a city replaced by another player's
 *     among them. It is looked for once after each step the rules take (`settleSeats`).
 *   - **Harm** in an attack, a battle's or Galactic Rifles', is the attacker's: the defender's
 *     interception is not the defender harming. Lord and Vassal are read as the dice are rolled,
 *     since the battle may destroy what made them so (`noteFeudal`).
 *   - **Harm outside a battle** is to destroy a piece of theirs, by a Martyr (Survival Overrides),
 *     a Warrior Golem or Break World, from rules version 31 (`harmOutside`). They are read as they
 *     stood before it, and one action is one harm, however many Vassals it reaches.
 *   - **"All the Fief's cities"** is one Outrage for each type of planet there with a city.
 *
 * The Resolution card is `WARDEN_ACT_TWO.resolve`. The cards it carries into Act III are
 * `warden-cards.ts`, and the Warden kept for that act is `feudal-courts.ts`.
 *
 * This file imports none of `laws.ts`, `court.ts`, `events.ts`, `fates.ts` or `module.ts`: they
 * import it.
 */

import {
  BattleModule,
  CLAIMS_OF_NOBILITY,
  Continue as C,
  CourtPile,
  Location,
  StandardActionsModule,
  attachedCards,
  cancelOr,
  contentsOf,
  courtCard,
  courtSlots,
  hasLore,
  isFaction,
  move,
  parseFigureId,
  place,
  planetResource,
  provokeOutrage,
  register,
  rules,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { controls } from './control.js'
import type { FateAct } from './fate-acts.js'
import { flagshipSystem } from './flagship.js'
import { afterVolley } from './regent-battle.js'
import { replenishNext } from './replenish.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts: 22 at any table. */
export const WARDEN_OBJECTIVE: Readonly<Record<number, number>> = { 2: 22, 3: 22, 4: 22 }

/** "Advance 2 for each Seat you control", at the end of a chapter. */
export const FOR_A_SEAT = 2

/** "Advance 1 for each city on the map in all Fiefs you are Lord of", at the end of a chapter. */
export const FOR_A_FIEF_CITY = 1

/** The Warden's two laws, in force from their setup. */
export const SEATS_AND_FIEFS = 'f16-09'
export const FEUDAL_LAW = 'f16-10'

/** The Lord titles, by their cluster: the card and its name. */
export const LORD_TITLES: Readonly<Record<number, { readonly id: string; readonly name: string }>> = {
  1: { id: 'f16-03', name: 'Lord of the 1st Cluster' },
  2: { id: 'f16-04', name: 'Lord of the 2nd Cluster' },
  3: { id: 'f16-05', name: 'Lord of the 3rd Cluster' },
  4: { id: 'f16-06', name: 'Lord of the 4th Cluster' },
  5: { id: 'f16-07', name: 'Lord of the 5th Cluster' },
  6: { id: 'f16-08', name: 'Lord of the 6th Cluster' },
}

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const isCity = (id: FigureId): boolean => parseFigureId(id).piece === 'City'

const clusterOf = (s: SystemId): number => systemInfo(s).cluster

/** The systems of a cluster in play, in the board's order. */
const systemsOf = (state: Pick<GameState, 'board'>, cluster: number): SystemId[] =>
  state.board.systems.filter((s) => clusterOf(s) === cluster)

/** The system a piece stands in, or undefined when it is off the map. */
function standsIn(state: Pick<GameState, 'figures'>, piece: FigureId): SystemId | undefined {
  const at = state.figures.at.get(piece)
  return at?.startsWith('system:') === true ? at.slice('system:'.length) : undefined
}

// --- Seats, Lords, Fiefs and Vassals ---------------------------------------------------------------

/** A Seat on the map: its cluster, the city it stands above, and where that is. */
export interface Seat {
  readonly cluster: number
  readonly city: FigureId
  readonly system: SystemId
}

/** The Seats on the map, by cluster. None in a game with no Warden. */
export function seatsOnMap(state: Pick<GameState, 'ext' | 'figures'>): Seat[] {
  return Object.entries(campaignState(state).seats ?? {}).flatMap(([cluster, city]) => {
    const system = city === undefined ? undefined : standsIn(state, city)
    return city === undefined || system === undefined ? [] : [{ cluster: Number(cluster), city, system }]
  })
}

/** Seats & Fiefs: the player of the cluster's Seat city, its Lord. Undefined where there is no Seat. */
export function lordOf(state: Pick<GameState, 'ext'>, cluster: number): FactionId | undefined {
  const city = campaignState(state).seats?.[cluster]
  const color = city === undefined ? undefined : parseFigureId(city).color
  return color !== undefined && isFaction(color) ? color : undefined
}

/** The clusters `faction` is Lord of, their Fiefs, lowest first. Each is a title they have. */
export function fiefsOf(state: Pick<GameState, 'ext'>, faction: FactionId): number[] {
  return Object.keys(campaignState(state).seats ?? {})
    .map(Number)
    .filter((cluster) => lordOf(state, cluster) === faction)
    .sort((a, b) => a - b)
}

/** Whether `faction` is Lord of the cluster `s` is in, so `s` is in their Fief. */
export function inFiefOf(state: Pick<GameState, 'ext'>, faction: FactionId, s: SystemId): boolean {
  return lordOf(state, clusterOf(s)) === faction
}

/** The cities on the map in a cluster, any color, Free and Seat cities among them. Not a Flagship's. */
function citiesIn(state: GameState, cluster: number): [SystemId, FigureId][] {
  return systemsOf(state, cluster).flatMap((s) =>
    contentsOf(state.figures, Location.system(s))
      .filter(isCity)
      .map((id): [SystemId, FigureId] => [s, id]),
  )
}

/** Whether `faction` is a Vassal in a cluster: a rival of its Lord with a Loyal city or a Flagship there. */
export function isVassal(state: GameState, faction: FactionId, cluster: number): boolean {
  const lord = lordOf(state, cluster)
  if (lord === undefined || lord === faction) return false
  const flagship = flagshipSystem(state, faction)
  if (flagship !== undefined && clusterOf(flagship) === cluster) return true
  return citiesIn(state, cluster).some(([, id]) => parseFigureId(id).color === faction)
}

/** The Vassals in a cluster, in seat order. None where it is nobody's Fief. */
export function vassalsIn(state: GameState, cluster: number): FactionId[] {
  return state.factions.filter((f) => isVassal(state, f, cluster))
}

/**
 * For the `interrupt` hook: each Seat whose city is no longer in a system of its cluster is
 * returned, and its title with it. "When a city with a Seat is removed, by any means" (the errata),
 * and a city replaced counts as removed (the official FAQ): battle, Ruthless, Annex, Prune, Song of
 * Freedom, a Summit's cede, a broken world, the Intermission and a Flagship gained each remove one,
 * and no one rule does it for them, so it is looked for after every step.
 *
 * Its Court token, in Act III, goes back with it (the errata, `feudal-courts.ts`).
 */
export function settleSeats(state: GameState, next: Continue): RuleResult | undefined {
  const { seats, courts } = campaignState(state)
  if (seats === undefined) return undefined
  const gone = Object.entries(seats).filter(([cluster, city]) => {
    const at = city === undefined ? undefined : standsIn(state, city)
    return at === undefined || clusterOf(at) !== Number(cluster)
  })
  if (gone.length === 0) return undefined
  const left = Object.fromEntries(Object.entries(seats).filter((entry) => !gone.some(([cluster]) => cluster === entry[0])))
  const lines = gone.map(
    ([cluster, city]) =>
      `The Seat of Cluster ${cluster} was returned with its city: ${parseFigureId(city!).color} is no longer ${LORD_TITLES[Number(cluster)]!.name}`,
  )
  const settled = withCampaignState(said(state, ...lines), { seats: left })
  const tokens = Object.entries(courts ?? {}).filter(([, cluster]) => gone.some(([of]) => Number(of) === cluster))
  if (tokens.length === 0) return { state: settled, continue: next }
  const kept = Object.fromEntries(Object.entries(courts ?? {}).filter(([slot]) => !tokens.some(([at]) => at === slot)))
  const returned = tokens.map(([, cluster]) => `The Court token of Cluster ${cluster} was returned with its Seat`)
  return { state: withCampaignState(said(settled, ...returned), { courts: kept }), continue: next }
}

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card. It stops to ask for each ship placed. */
function setUpWarden(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = WARDEN_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Warden has no objective for ${state.factions.length} players`)
  const gained: GameState = {
    ...said(
      state,
      `${faction} is the Warden: Control the Fiefs' Seats and Lord Over the Fiefs`,
      `${faction} gained Claims of Nobility and the 6 Seats`,
      'The laws Seats & Fiefs and Feudal Law are in force for every player',
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), CLAIMS_OF_NOBILITY] },
  }
  const { objectives, laws } = campaignState(gained)
  const marked = withCampaignState(gained, {
    objectives: { ...objectives, [faction]: start },
    laws: [...(laws ?? []), SEATS_AND_FIEFS, FEUDAL_LAW],
    seats: {},
  })
  return replenishNext(marked, faction, 'campaign/replenish', 'Warden', then)
}

// --- Claims of Nobility: Claim Fief ----------------------------------------------------------------

/** The Court slots with a card in them, the Council's among them. */
export const courtSlotsHeld = (state: GameState): number[] =>
  [0, ...courtSlots(state.factions.length)].filter((n) => (state.courtCards.contents.get(CourtPile.slot(n)) ?? []).length > 0)

/**
 * The Court slots Claims of Nobility may attach to: the ones whose card has none attached (campaign
 * rulebook p27), whatever agents stand on them. A Crisis forces the attach, and "if you are forced to
 * attach a card but you cannot fulfill all of the requirements to attach it, you still attach it": so
 * where every card has one, to any of them, beside the one there.
 */
export function claimSlots(state: GameState, forced = false): number[] {
  const held = courtSlotsHeld(state)
  const free = held.filter((n) => attachedCards(state, n).length === 0)
  return free.length === 0 && forced ? held : free
}

/**
 * The cities a Seat may go above: `faction`'s Loyal cities in systems they control, in clusters with
 * no Seat. Cities alike in one system are one choice. A Flagship's cities stand on its board and in
 * no system, so they take none.
 *
 * Control is the rules' own on a turn. In a Crisis it is an event's: a system the Empire controls is
 * the First Regent's (law 14, `control.ts`).
 */
export function seatCities(state: GameState, faction: FactionId, forced = false): { system: SystemId; city: FigureId }[] {
  const { seats } = campaignState(state)
  if (seats === undefined) return []
  return state.board.systems.flatMap((s) => {
    // The Twisted Passage is in no cluster, and has no Lord (`passages.ts`).
    if (LORD_TITLES[clusterOf(s)] === undefined || seats[clusterOf(s)] !== undefined) return []
    if (!(forced ? controls(state, faction, s) : rules(state, faction, s))) return []
    const mine = contentsOf(state.figures, Location.system(s)).filter((id) => isCity(id) && parseFigureId(id).color === faction)
    const fresh = mine.find((id) => !state.damaged.includes(id))
    const damaged = mine.find((id) => state.damaged.includes(id))
    return [fresh, damaged].flatMap((city) => (city === undefined ? [] : [{ system: s, city }]))
  })
}

/**
 * For the `altReady` hook: Claim Fief is open to Claims of Nobility's holder while a Court card has
 * none attached to it. Undefined for any other alternative.
 */
export function claimReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'claim') return undefined
  return hasLore(state, faction, CLAIMS_OF_NOBILITY) && claimSlots(state).length > 0
}

/** Whether a card's alternative is Claim Fief. */
export function takesClaim(action: Action): boolean {
  return action.type === 'action/guild-alt' && action['alt'] === 'claim'
}

const forcedMark = (forced: boolean): { forced?: true } => (forced ? { forced: true } : {})

function attachOptions(state: GameState, faction: FactionId, forced: boolean, then: Action): Action[] {
  return claimSlots(state, forced).map((slot) => ({
    type: 'campaign/claim-fief',
    faction,
    slot,
    ...forcedMark(forced),
    then,
    label: `Attach Claims of Nobility to ${courtCard(contentsOf(state.courtCards, CourtPile.slot(slot))[0]!).name}`,
  }))
}

/** Claim Fief, taken as an action: which Court card to attach the card to, or Cancel. */
export function claimAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  return C.ask(
    faction,
    [
      ...attachOptions(state, faction, false, then),
      cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' }),
    ],
    'Claim Fief: attach Claims of Nobility to a Court card, then place a Seat',
  )
}

/** Claims of Nobility's Crisis: its holder takes Claim Fief, with no way out of it. */
export function claimCrisis(state: GameState, holder: FactionId, then: Action): RuleResult {
  return {
    state: said(state, `Claims of Nobility: a crisis, and ${holder} must take Claim Fief`),
    continue: C.ask(
      holder,
      attachOptions(state, holder, true, then),
      'Claims of Nobility, its Crisis: you must attach it to a Court card, then place a Seat',
    ),
  }
}

/**
 * The card is attached and leaves its holder. "If you do, place a Seat token above a Loyal city you
 * control in a cluster with no Seat": which city is asked next, and one must take it where one can.
 */
function performClaimFief(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const forced = action['forced'] === true
  const then = action['then'] as Action
  if (!hasLore(state, faction, CLAIMS_OF_NOBILITY)) throw new Error(`${faction} does not hold Claims of Nobility`)
  if (!claimSlots(state, forced).includes(slot)) throw new Error(`a card cannot be attached in court slot ${slot}`)
  const pile = CourtPile.attached(slot)
  const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
  const piled = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  const attached: GameState = {
    ...said(state, `${faction} attached Claims of Nobility to ${courtCard(host).name}`),
    // Gained at the setup and never in the Court before, it is not in the Court's tracker yet.
    courtCards: piled.at.has(CLAIMS_OF_NOBILITY)
      ? move(piled, CLAIMS_OF_NOBILITY, pile)
      : place(piled, [CLAIMS_OF_NOBILITY], pile),
    lores: { ...state.lores, [faction]: (state.lores[faction] ?? []).filter((id) => id !== CLAIMS_OF_NOBILITY) },
  }
  const cities = seatCities(attached, faction, forced)
  if (cities.length === 0) {
    return { state: said(attached, `${faction} controls no city that can take a Seat, and places none`), continue: C.then(then) }
  }
  return {
    state: attached,
    continue: C.ask(
      faction,
      cities.map(({ system, city }): Action => {
        const both = cities.filter((c) => c.system === system).length > 1
        const which = !both ? 'your city' : attached.damaged.includes(city) ? 'your damaged city' : 'your fresh city'
        return {
          type: 'campaign/claim-seat',
          faction,
          system,
          city,
          ...forcedMark(forced),
          then,
          label: `Place the Seat of Cluster ${clusterOf(system)} above ${which} in ${system}`,
        }
      }),
      'Claim Fief: place a Seat above a city you control, in a cluster with no Seat',
    ),
  }
}

/** The Seat goes above the city, and its player is Lord of the cluster. */
function performClaimSeat(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const city = action['city'] as FigureId
  const cluster = clusterOf(system)
  if (!seatCities(state, faction, action['forced'] === true).some((c) => c.city === city && c.system === system)) {
    throw new Error(`${faction} cannot place a Seat above ${city} in ${system}`)
  }
  const next = withCampaignState(state, { seats: { ...campaignState(state).seats, [cluster]: city } })
  const vassals = vassalsIn(next, cluster)
  return {
    state: said(
      next,
      `${faction} placed the Seat of Cluster ${cluster} above their city in ${system}, and is ${LORD_TITLES[cluster]!.name}` +
        (vassals.length === 0 ? '' : `. Their ${vassals.length === 1 ? 'Vassal' : 'Vassals'} there: ${vassals.join(', ')}`),
    ),
    continue: C.then(action['then'] as Action),
  }
}

// --- Feudal Law ------------------------------------------------------------------------------------

/**
 * What Feudal Law makes of `faction` attacking `enemy` in `s`: harm where one is the other's Lord
 * there, "vassals" where both are Vassals of another, and nothing anywhere else.
 */
function feudalTie(state: GameState, faction: FactionId, enemy: ColorId, s: SystemId): 'harm' | 'vassals' | undefined {
  const cluster = clusterOf(s)
  const lord = lordOf(state, cluster)
  if (lord === undefined || !isFaction(enemy)) return undefined
  if (lord === faction) return isVassal(state, enemy, cluster) ? 'harm' : undefined
  if (!isVassal(state, faction, cluster)) return undefined
  if (lord === enemy) return 'harm'
  return isVassal(state, enemy, cluster) ? 'vassals' : undefined
}

/**
 * As the dice of a battle or of Galactic Rifles are rolled: how attacker and defender stand under
 * Feudal Law, kept until the attack is over. The hits may destroy the city that made one of them a
 * Vassal, or the Lord's Seat city, and the law reads them as they were.
 */
export function noteFeudal(state: GameState, faction: FactionId, enemy: ColorId, system: SystemId): GameState {
  const { seats, feudal } = campaignState(state)
  if (seats === undefined) return state
  const tie = feudalTie(state, faction, enemy, system)
  if (tie === undefined) return feudal === undefined ? state : withCampaignState(state, { feudal: undefined })
  return withCampaignState(state, { feudal: { faction, enemy, system, tie } })
}

/** "All the Fief's cities": each type of planet in the cluster with a city, once. */
function fiefTypes(state: GameState, cluster: number): Resource[] {
  const types = citiesIn(state, cluster).flatMap(([s]) => planetResource(state, s) ?? [])
  return [...new Set(types)]
}

/**
 * What `faction` would Provoke Outrage with by attacking `enemy` in `s`, as the Fief's cities stand
 * now: for a table that warns of it before the dice. Undefined where the attack is no harm.
 */
export function harmProvokes(state: GameState, faction: FactionId, enemy: ColorId, s: SystemId): Resource[] | undefined {
  return feudalTie(state, faction, enemy, s) === 'harm' ? fiefTypes(state, clusterOf(s)) : undefined
}

/**
 * "The one doing the harm Provokes Outrage with all the Fief's cities": one Outrage for each type of
 * planet in the cluster with a city, as razing a city reads its planet's type.
 */
function provokeFief(state: GameState, faction: FactionId, enemies: readonly ColorId[], system: SystemId): GameState {
  const cluster = clusterOf(system)
  const types = fiefTypes(state, cluster)
  const line = `Feudal Law: ${faction} harmed ${enemies.join(' and ')} in the Fief of Cluster ${cluster}`
  if (types.length === 0) return said(state, `${line}, which has no city left to provoke Outrage with`)
  const opened = said(state, `${line}, and provokes Outrage with all its cities: ${types.join(', ')}`)
  return types.reduce((next, r) => provokeOutrage(next, faction, r), opened)
}

/**
 * For `battle/finish`, which every battle reaches once its hits are dealt and before its raid:
 * "always resolved, even if no hits are dealt" (the official FAQ). Then the base rules' own finish,
 * where razing a city provokes its Outrage, or none between Vassals (`feudalRaze`).
 *
 * Railgun Arrays' volley ends by the same action, before the attacker's dice: the harm waits for the
 * battle's own finish. Where the volley leaves the attacker nothing to roll with, the battle ends
 * there, and choosing the defender was the harm (p27).
 *
 * Undefined where Feudal Law has nothing to say, so that the action goes on as it did.
 */
export function finishFeudal(state: GameState, action: Action): RuleResult | undefined {
  const { seats, feudal } = campaignState(state)
  if (seats === undefined) return undefined
  const ctx = action['ctx'] as { faction: FactionId; enemy: ColorId; system: SystemId; railgun?: boolean; then: Action }
  if (ctx.railgun === true) {
    if (feudalTie(state, ctx.faction, ctx.enemy, ctx.system) !== 'harm') return undefined
    const wrapped = afterVolley(state, action)
    const result = wrapped.continue.kind === 'unhandled' ? BattleModule.perform(state, action) : wrapped
    const over = result.continue.kind === 'then' && result.continue.action === ctx.then
    return over ? { ...result, state: provokeFief(result.state, ctx.faction, [ctx.enemy], ctx.system) } : result
  }
  if (feudal === undefined) return undefined
  const harmed = feudal.tie === 'harm' ? provokeFief(state, feudal.faction, [feudal.enemy], feudal.system) : state
  const result = BattleModule.perform(harmed, action)
  return { ...result, state: withCampaignState(result.state, { feudal: undefined }) }
}

/**
 * From this rules version harm outside a battle counts under Feudal Law too. Harm is to "battle,
 * hit, damage or destroy" (campaign rulebook p27), and before it only an attack was read as harm.
 */
const HARM_OUTSIDE_BATTLE_FROM = 31

/**
 * Whom among `owners` it is feudal harm for `faction` to destroy a piece of in `s`, outside a
 * battle.
 */
function harmedOutside(state: GameState, faction: FactionId, owners: readonly ColorId[], s: SystemId): FactionId[] {
  if (state.rulesVersion < HARM_OUTSIDE_BATTLE_FROM) return []
  return state.factions.filter((f) => owners.includes(f) && feudalTie(state, faction, f, s) === 'harm')
}

/**
 * Feudal Law for pieces destroyed outside a battle: `after` is `before` once `faction` has
 * destroyed pieces of `owners` in `s`. Lord and Vassal are read as they stood before, since the
 * harm may take what made them so, and the Fief's cities as they stand after, as a battle's hits
 * leave them.
 */
export function harmOutside(
  before: GameState,
  after: GameState,
  faction: FactionId,
  owners: readonly ColorId[],
  s: SystemId,
): GameState {
  const harmed = harmedOutside(before, faction, owners, s)
  return harmed.length === 0 ? after : provokeFief(after, faction, harmed, s)
}

/**
 * What `harmOutside` would Provoke Outrage with, as `harmProvokes` says for an attack: for a table
 * that warns of it.
 */
export function harmOutsideProvokes(
  state: GameState,
  faction: FactionId,
  owners: readonly ColorId[],
  s: SystemId,
): Resource[] | undefined {
  return harmedOutside(state, faction, owners, s).length === 0 ? undefined : fiefTypes(state, clusterOf(s))
}

/** Survival Overrides' Martyr, by the base rules, and the harm of the ship it destroys. */
export function performMartyr(state: GameState, action: Action): RuleResult {
  const result = StandardActionsModule.perform(state, action)
  // An offer gone stale destroys nothing, and harms nobody.
  if (result.state.figures === state.figures) return result
  const owner = parseFigureId(action['victim'] as FigureId).color
  return { ...result, state: harmOutside(state, result.state, action['faction'] as FactionId, [owner], action['system'] as SystemId) }
}

/**
 * For the `razeProvokes` hook: "Vassals do not Provoke Outrage if they destroy a Rival Vassal's city
 * in the Fief." In an attack, as they stood when its dice were rolled; outside one (Ruthless), as they
 * stand with the city still there.
 */
export function feudalRaze(state: GameState, faction: FactionId, system: SystemId, owner: ColorId): boolean | undefined {
  const { feudal } = campaignState(state)
  const noted = feudal !== undefined && feudal.faction === faction && feudal.enemy === owner && feudal.system === system
  const tie = noted ? feudal.tie : feudalTie(state, faction, owner, system)
  return tie === 'vassals' ? false : undefined
}

// --- The objective -------------------------------------------------------------------------------

/** The Seats in systems `faction` controls, the Empire's the First Regent's (`controls`). */
export function seatsControlled(state: GameState, faction: FactionId): number {
  return seatsOnMap(state).filter((seat) => controls(state, faction, seat.system)).length
}

/** "Each city on the map" in the Fiefs `faction` is Lord of, Free cities and Seat cities included. */
export function fiefCities(state: GameState, faction: FactionId): number {
  return fiefsOf(state, faction).reduce((n, cluster) => n + citiesIn(state, cluster).length, 0)
}

/** What the objective is worth at the end of a chapter. */
export function wardenScore(state: GameState, faction: FactionId): { by: number; why: string } | undefined {
  const seats = seatsControlled(state, faction)
  const cities = fiefCities(state, faction)
  const by = seats * FOR_A_SEAT + cities * FOR_A_FIEF_CITY
  if (by === 0) return undefined
  const parts = [
    ...(seats === 0 ? [] : [`${count(seats, 'Seat')} controlled`]),
    ...(cities === 0 ? [] : [`${count(cities, 'city', 'cities')} in their Fiefs`]),
  ]
  return { by, why: parts.join(' and ') }
}

/** The titles whose Seats are not on the map: a failed objective scraps both. */
const unclaimedTitles = (state: GameState): string[] =>
  Object.entries(LORD_TITLES).flatMap(([cluster, title]) => (lordOf(state, Number(cluster)) === undefined ? [title.id] : []))

/**
 * The Warden in Act II: its setup, its count at each chapter's end, and its Resolution card
 * (`f16-11`). Seats on the map, their titles and both laws stay whatever the outcome.
 */
export const WARDEN_ACT_TWO: FateAct = {
  setUp: setUpWarden,
  onChapterEnd: wardenScore,
  resolve: (state, _faction, completed) => {
    if (completed) {
      return [
        { kind: 'gain', card: 'f16-12', named: "Warden's Levy" },
        { kind: 'to-court-deck', cards: ['f16-13', 'f16-14'], named: 'the 2 Feast Days' },
        { kind: 'scrap', cards: ['f16-15', 'f16-16'], named: 'Skirmishers and Sworn Guardians' },
      ]
    }
    const titles = unclaimedTitles(state)
    return [
      { kind: 'scrap', cards: [CLAIMS_OF_NOBILITY], named: 'Claims of Nobility' },
      ...(titles.length === 0
        ? []
        : [
            {
              kind: 'custom' as const,
              text: `scrap the ${count(titles.length, 'Seat')} not on the map and the matching titles`,
              cards: titles,
              // Only Claims of Nobility, scrapped above, places a Seat, so none of these comes
              // back.
              apply: (table: GameState) => table,
            },
          ]),
      { kind: 'scrap', cards: ['f16-12', 'f16-13', 'f16-14'], named: "Warden's Levy and the 2 Feast Days" },
      { kind: 'to-court-deck', cards: ['f16-15', 'f16-16'], named: 'Skirmishers and Sworn Guardians' },
    ]
  },
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/claim-fief':
      return performClaimFief(state, action)
    case 'campaign/claim-seat':
      return performClaimSeat(state, action)
    default:
      return undefined
  }
}
