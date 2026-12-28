/**
 * The Planet Breaker (Fate 11, Act II): a fate drawn for Act II, who gives up their buildings for a
 * Flagship and gathers the Hammer Fragments to repair the Planet Hammer.
 *
 *   - **Setup** (objective card, setup side): gain a Flagship with a fresh starport on its
 *     Slipstream Drive. Gain Sycophants and the Hammer Fragments card, with the Planet Hammer and
 *     the 5 Refugees cards under it. Roll the event die, and place a Hammer Fragment on each planet
 *     of the symbol rolled.
 *   - **Objective**, 12: 1 for each Hammer Fragment taken from the map, and 6 for a planet broken
 *     with the Planet Hammer.
 *   - **Repair Hammer** (Hammer Fragments, on a Repair): take a Hammer Fragment you control and
 *     place a fresh ship at its planet. With all 6 taken, gain the Planet Hammer, warn everyone what
 *     it does, and turn the card over to Breaking Worlds.
 *   - **Sycophants** (a Guild card, Weapon, protected): when its holder Provokes Outrage they keep
 *     it, and once a turn may place 2 fresh ships at a planet of that type. Its Prelude: discard it
 *     to place 3 ships in a system they control.
 *   - **Planet Hammer** (lore): Prepare, on a Build, places the Hammer token at a planet the
 *     Planet Breaker controls. Break World, on a Battle in a turn with no Prepare, resolves
 *     Breaking Worlds at the token's planet.
 *   - **Breaking Worlds**: each rival in turn order may battle the Planet Breaker there first.
 *     Then, if the Planet Breaker controls it, the planet breaks: the token turns to a Broken
 *     World, with no building slots; every player Provokes Outrage of its type; its buildings go
 *     onto the card; the Refugees card of the type goes on top of the Court deck; and the Court's
 *     Guild cards of the type are scrapped. The objective advances 6.
 *   - **Refugees** (five Guild cards, one a type): Resettle, on a Build, builds a Free city at a
 *     planet of the type its holder controls, clears that Outrage, fills their empty slots with the
 *     resource and tucks the card back under Breaking Worlds. The Planet Breaker, holding the
 *     Planet Hammer, scraps one gained.
 *
 * Where the cards leave a choice, this file reads them as follows (docs/26 section 5):
 *
 *   - **A Fragment "you control"** is one in a system the Planet Breaker controls (ruling 1). Repair
 *     Hammer places what the supply holds, up to 1 ship, and is offered with none.
 *   - **The roll** is the event die's symbol alone. The campaign plays all six clusters, so it
 *     places six Fragments, one in each.
 *   - **Sycophants is once a turn**, however many Outrages (ruling 6). It is offered once play has
 *     settled the step that provoked the Outrage, at a planet of any type provoked since, and a
 *     decline does not use it. It places what the supply holds, up to 2 ships, and is not offered
 *     with none. Its Prelude is the base game's ship placers' (`prelude.ts`), with its discard. The
 *     Overlord's Sycophants is the same card, and a player who has both places ships with each.
 *   - **The warning** at the sixth Fragment is a line in the log.
 *   - **One Hammer token** (ruling 2). Prepare is not offered at its own planet or at a Broken
 *     World, and every planet broken stays broken.
 *   - **Break World needs the token**, and every building at its planet harmable (rulings 3 and
 *     4): the Imperial Truce closes it beside a rival regent's building. With control lost after
 *     the battles, nothing breaks and the token stays.
 *   - **A rival's battle** (ruling 5) is offered to each rival `mayBattle` lets battle the Planet
 *     Breaker there, in turn order after them, with Decline. It is a battle of their own, with no
 *     action spent, and a regent chooses whether the Imperial ships come as on a Battle.
 *   - **A Refugees card already out**, held, discarded or in the Court, stays where it is
 *     (ruling 7).
 *   - **Every building** is every color's, Free and Imperial too, and the Banners (ruling 8). A
 *     Flagship board's buildings are not on the planet.
 *   - **The Planet Hammer in other hands**, given in a Summit once a kept Caretaker has set lore free
 *     (`librarians.ts`): whoever holds it may Prepare and Break World, is the one the rivals battle,
 *     and scraps their own Refugees. The 6 for a planet broken is the Planet Breaker's own objective,
 *     so another holder's break moves nobody's marker.
 *
 *   - **Six tokens, six Broken Worlds** (docs/30 section 7.3). Each token turned over stays on its
 *     planet, across Acts II and III, so with six there is none left to Prepare with.
 *
 * The Resolution card is `PLANET_BREAKER_ACT_TWO.resolve`. The Planet Breaker of Act III, and
 * Planet-Eater Loose, which the failed side adds to the Court deck, are `planet-eater.ts`.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PLANET_EATER_LOOSE,
  PLANET_HAMMER,
  REFUGEES,
  SYCOPHANTS,
  attachedCards,
  attachedTo,
  cancelOr,
  clearOutrage,
  colorWord,
  contentsOf,
  courtCard,
  freeSlots,
  gain,
  has,
  hasGuild,
  hasLore,
  locationOf,
  mayBattle,
  move,
  openSlots,
  parseFigureId,
  pick,
  place,
  planetResource,
  provokeOutrage,
  register,
  rules,
  rulesOf,
  securedCards,
  sideName,
  slotsInCourt,
  slotsOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { disgrace, harmDisgraces } from './commonwealth.js'
import { COURT_SCRAP, onTop } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { gainFlagship } from './flagship.js'
import type { StartingPieces } from './flagship.js'
import { BreakFaith, faithfulCity } from './guide-the-flock.js'
import { provokeEmpathy } from './harm.js'
import { aloneAsk } from './regent-battle.js'
import { PLANET_SYMBOLS, campaignState, withCampaignState } from './state.js'
import { harmOutside, harmOutsideProvokes } from './warden.js'

/** Where the objective marker starts: 12 at any table. */
export const PLANET_BREAKER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 12, 3: 12, 4: 12 }

/** The setup card's piece: a fresh starport on the Slipstream Drive. */
export const PLANET_BREAKER_START: StartingPieces = { slipstream: 'Starport' }

/** The Hammer Fragment tokens. Turned over, each is a Hammer token and then a Broken World. */
export const FRAGMENTS = 6

/** Repair Hammer's ship, and Sycophants' ships. */
export const HAMMER_SHIPS = 1
export const SYCOPHANT_SHIPS = 2

/** The back of Hammer Fragments, turned up with the sixth Fragment. */
export const BREAKING_WORLDS = 'f11-03b'

/**
 * The mark a Sycophants leaves in `usedThisTurn` once its ships are placed, which the turn's end
 * clears.
 */
const sycophantsUsed = (card: string): string => `${card}/ships`

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })

// --- The Hammer Fragments ------------------------------------------------------------------------

/**
 * The rules version the Planet Breaker's Act II cards stop moving an objective in Act III from
 * (`RULES_VERSION`). Before it, a player who had been the Planet Breaker took Fragments in Act III
 * and broke planets for the objective of the fate they had by then.
 */
export const BREAKER_ENDS_WITH_ACT_TWO_FROM = 43

/** Whether the Planet Breaker's Act II objective card is still being played. */
const actTwoObjective = (state: Pick<GameState, 'act' | 'rulesVersion'>): boolean =>
  state.act === 2 || state.rulesVersion < BREAKER_ENDS_WITH_ACT_TWO_FROM

/**
 * The planets with a Hammer Fragment on them, in the board's order. Empty with no Planet Breaker,
 * and after Act II. A player who completed the objective took all six, and one who failed gives up
 * the card and the tokens at the Intermission, so there is none to take in Act III.
 */
export function fragmentsOnMap(state: Pick<GameState, 'ext' | 'act' | 'rulesVersion'>): readonly SystemId[] {
  return actTwoObjective(state) ? (campaignState(state).hammer?.fragments ?? []) : []
}

/** The Planet Breaker of the game, if there is one. */
export function planetBreakerOf(state: Pick<GameState, 'ext'>): FactionId | undefined {
  return campaignState(state).hammer?.planetBreaker
}

/** The planets of a symbol, in the board's order. A gate's symbol is its own, never rolled. */
function planetsOf(state: GameState, symbol: string): SystemId[] {
  return state.board.systems.filter((s) => systemInfo(s).symbol === symbol)
}

/** The setup side of the objective card. It stops for the Flagship's system. */
function setUpPlanetBreaker(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = PLANET_BREAKER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Planet Breaker has no objective for ${state.factions.length} players`)
  const [symbol, rng] = pick(state.rng, PLANET_SYMBOLS)
  const fragments = planetsOf(state, symbol)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Planet Breaker: Repair the Planet Hammer`,
      `${faction} gained Sycophants and Hammer Fragments, with the Planet Hammer and the 5 Refugees cards under it`,
      `${faction} rolled the event die: ${symbol}. A Hammer Fragment goes on each ${symbol} planet: ${fragments.join(', ')}`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    rng,
    courtCards: place(state.courtCards, [SYCOPHANTS], CourtPile.secured(faction)),
  }
  const marked = withCampaignState(next, {
    objectives: { ...campaignState(next).objectives, [faction]: start },
    hammer: { planetBreaker: faction, fragments },
  })
  return gainFlagship(marked, faction, PLANET_BREAKER_START, then)
}

/** The Fragments the Planet Breaker may take now: those in systems they control. */
export function takeableFragments(state: GameState, faction: FactionId): SystemId[] {
  if (planetBreakerOf(state) !== faction) return []
  return fragmentsOnMap(state).filter((s) => rules(state, faction, s))
}

/** Whether Repair Hammer is open: a Fragment in a system its holder controls. Undefined for any other alt. */
export function hammerReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'hammer') return undefined
  return takeableFragments(state, faction).length > 0
}

/** Whether a card's alternative is Repair Hammer. */
export function takesHammer(action: Action): boolean {
  return action.type === 'action/guild-alt' && action['alt'] === 'hammer'
}

/** Which Fragment Repair Hammer takes, picked on the map, or Cancel. */
export function hammerAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const cancel: Action = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  const options: Action[] = takeableFragments(state, faction).map((system) => ({
    type: 'campaign/planet-breaker-repair',
    faction,
    system,
    then,
    label: `Repair Hammer at ${system}: take its Hammer Fragment and place a fresh ship`,
  }))
  return C.ask(faction, [...options, cancel], 'Repair Hammer: take a Hammer Fragment in a system you control')
}

function performRepair(state: GameState, action: Action, advance: Advance): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const hammer = campaignState(state).hammer
  if (hammer === undefined || !takeableFragments(state, faction).includes(system)) {
    throw new Error(`${faction} cannot take a Hammer Fragment at ${system} now`)
  }
  const fragments = hammer.fragments.filter((s) => s !== system)
  const ships = shipsInSupply(state, faction).slice(0, HAMMER_SHIPS)
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(system))
  let next = withCampaignState(
    said(
      { ...state, figures },
      `${faction} took the Hammer Fragment at ${system}` +
        (ships.length > 0 ? ' and placed a fresh ship there' : '; their supply had no ship to place') +
        `: ${count(FRAGMENTS - fragments.length, 'Fragment')} of ${FRAGMENTS} on the card`,
    ),
    { hammer: { ...hammer, fragments } },
  )
  next = advance(next, faction, 1, 'a Hammer Fragment taken')
  if (fragments.length === 0) next = repaired(next, faction)
  return { state: next, continue: C.then(action['then'] as Action) }
}

/** All 6 Fragments on the card: the Planet Hammer, the warning, and the card turned over. */
function repaired(state: GameState, faction: FactionId): GameState {
  return said(
    { ...state, lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), PLANET_HAMMER] } },
    `${faction} has all ${FRAGMENTS} Hammer Fragments and gained the Planet Hammer`,
    `${faction} warns everyone: the Planet Hammer can break a planet, and breaking one makes every player Provoke Outrage of its type`,
    `${faction} turned Hammer Fragments over to Breaking Worlds`,
  )
}

// --- Sycophants ----------------------------------------------------------------------------------

/**
 * The Sycophants a player has whose ships are still to place this turn. The Planet Breaker's and
 * the Overlord's are one card by its rules (`rulesOf`), and each is once a turn.
 */
const sycophantsLeft = (state: GameState, faction: FactionId): string[] =>
  securedCards(state, faction).filter((id) => rulesOf(id) === SYCOPHANTS && !state.usedThisTurn.includes(sycophantsUsed(id)))

/**
 * Its holder has provoked Outrage of `r`: note the offer of Sycophants' ships, unless they have
 * placed them this turn. The offer is asked once play has settled the step (`askSycophants`).
 */
export function noteSycophants(state: GameState, faction: FactionId, r: Resource): GameState | undefined {
  if (sycophantsLeft(state, faction).length === 0) return undefined
  const offer = campaignState(state).sycophants
  const types = offer === undefined ? [r] : offer.types.includes(r) ? offer.types : [...offer.types, r]
  return withCampaignState(state, { sycophants: { faction, types, resume: offer?.resume } })
}

/** The planets of the types provoked, in the board's order. */
export function sycophantPlanets(state: GameState, types: readonly Resource[]): SystemId[] {
  return state.board.systems.filter((s) => {
    const type = planetResource(state, s)
    return type !== undefined && types.includes(type)
  })
}

/**
 * Before play goes on: Sycophants' ships, offered to the holder who provoked Outrage, at a planet
 * of a type provoked. While the offer waits, `resume` holds what it interrupted and this answers
 * nothing, so the question is asked rather than asked again.
 */
export function askSycophants(state: GameState, next: Continue): RuleResult | undefined {
  const offer = campaignState(state).sycophants
  if (offer === undefined || offer.resume !== undefined) return undefined
  const { faction, types } = offer
  const planets = sycophantPlanets(state, types)
  if (shipsInSupply(state, faction).length === 0 || planets.length === 0) {
    return {
      state: said(withCampaignState(state, { sycophants: undefined }), `${faction} has no ship in their supply for Sycophants to place`),
      continue: next,
    }
  }
  const options: Action[] = planets.map((system) => ({
    type: 'campaign/planet-breaker-sycophants',
    faction,
    system,
    label: `Place ${SYCOPHANT_SHIPS} fresh ships at ${system}, a ${planetResource(state, system) as string} planet`,
  }))
  const decline: Action = { type: 'campaign/planet-breaker-decline', faction, label: 'Decline' }
  return {
    state: withCampaignState(state, { sycophants: { ...offer, resume: next } }),
    continue: C.ask(
      faction,
      [...options, decline],
      `Sycophants: you provoked ${types.join(' and ')} Outrage. Place ${SYCOPHANT_SHIPS} fresh ships at a planet of that type, once this turn`,
    ),
  }
}

/** The offer being answered: its holder's, and asked. */
function askedOffer(state: GameState, faction: FactionId): { types: readonly Resource[]; resume: Continue } {
  const offer = campaignState(state).sycophants
  if (offer === undefined || offer.resume === undefined || offer.faction !== faction) {
    throw new Error(`${faction} has no offer of Sycophants' ships to answer`)
  }
  return { types: offer.types, resume: offer.resume }
}

function performSycophants(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const { types, resume } = askedOffer(state, faction)
  const [card, another] = sycophantsLeft(state, faction)
  if (card === undefined) throw new Error(`${faction} has no Sycophants left to use this turn`)
  if (!sycophantPlanets(state, types).includes(system)) throw new Error(`${system} is not a planet of ${types.join(' or ')}`)
  const ships = shipsInSupply(state, faction).slice(0, SYCOPHANT_SHIPS)
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(system))
  // A second Sycophants answers the same Outrages: the offer stands, and is asked again
  // (`askSycophants`).
  const sycophants = another === undefined ? undefined : { faction, types, resume: undefined }
  const next = said(
    withCampaignState({ ...state, figures, usedThisTurn: [...state.usedThisTurn, sycophantsUsed(card)] }, { sycophants }),
    `${faction} placed ${count(ships.length, 'fresh ship')} at ${system} with Sycophants` +
      (ships.length < SYCOPHANT_SHIPS ? '; their supply had no more' : ''),
  )
  return { state: next, continue: resume }
}

function performDecline(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { resume } = askedOffer(state, faction)
  return {
    state: said(withCampaignState(state, { sycophants: undefined }), `${faction} placed no ships with Sycophants`),
    continue: resume,
  }
}

// --- The Planet Hammer --------------------------------------------------------------------------

/** The mark Prepare leaves in `usedThisTurn`: Break World waits for a turn without one. */
const PREPARED = `${PLANET_HAMMER}/prepared`

/** The figures on the Breaking Worlds card: every building of a planet broken, not in Trophies. */
export const ON_BREAKING_WORLDS = 'campaign:breaking-worlds'

/**
 * The Refugees cards tucked back under Breaking Worlds by a Resettle. A card never yet in play is
 * under it too, and in no pile at all (`refugeesUnder`).
 */
export const UNDER_BREAKING_WORLDS = 'campaign:under-breaking-worlds'

/** The objective's advance for a planet broken. */
export const FOR_A_BREAK = 6

/**
 * The rules version the Planet Hammer works from (`RULES_VERSION`). Under the older rules it was
 * gained and did nothing, so a Construction pip with nothing else to build was lost, and an
 * Aggression pip with no battle. Prepare and Break World offer an action there: a question the
 * older games' journals have no answer to. A game begun under them keeps the Hammer inert, and
 * with no Prepare nothing breaks, no Refugees come and no slot closes.
 */
export const BREAKING_WORLDS_FROM = 6

/**
 * What a break destroys: every building, and the Banners and Bunkers (FAQ). A Flagship board's are
 * not on the planet.
 */
const BREAKS = ['City', 'Starport', 'Banner', 'Bunker']

/** The planet the Hammer token stands at, if Prepared. */
export function hammerToken(state: Pick<GameState, 'ext'>): SystemId | undefined {
  return campaignState(state).hammer?.token
}

/** The planets broken, in the order they broke. */
export function brokenWorlds(state: Pick<GameState, 'ext'>): readonly SystemId[] {
  return campaignState(state).hammer?.broken ?? []
}

/** Whether every token is a Broken World, so that no more planets can break. */
export const noTokenLeft = (state: Pick<GameState, 'ext'>): boolean => brokenWorlds(state).length >= FRAGMENTS

/** "Broken World planets have no building slots" (`RuleHooks.slotsClosed`). */
export function isBrokenWorld(state: Pick<GameState, 'ext'>, s: SystemId): boolean {
  return brokenWorlds(state).includes(s)
}

const isPlanet = (s: SystemId): boolean => !systemInfo(s).isGate

const holdsHammer = (state: GameState, faction: FactionId): boolean => hasLore(state, faction, PLANET_HAMMER)

/**
 * The planets Prepare may place the Hammer token at: those the Hammer's holder controls, less the one
 * it stands at, where Prepare would change nothing, and the Broken Worlds, which are broken already.
 * None once every token is a Broken World.
 */
export function preparePlanets(state: GameState, faction: FactionId): SystemId[] {
  if (!holdsHammer(state, faction) || noTokenLeft(state)) return []
  const token = hammerToken(state)
  return state.board.systems.filter((s) => isPlanet(s) && s !== token && !isBrokenWorld(state, s) && rules(state, faction, s))
}

/** The pieces a break of `s` destroys, every color's. */
export function breakable(state: GameState, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s)).filter((id) => BREAKS.includes(parseFigureId(id).piece))
}

/**
 * "This action harms all buildings on the planet", read as a test (ruling 4): Break World is closed
 * where one of them belongs to a player the Planet Breaker may not harm, as the Imperial Truce
 * protects a rival regent beside Imperial ships.
 */
function breakBlocked(state: GameState, faction: FactionId, s: SystemId): boolean {
  return breakable(state, s).some((id) => {
    const color = parseFigureId(id).color
    return color !== faction && state.hooks.mayHarm?.(state, faction, color, s) === false
  })
}

/** Whether Break World is open: the Hammer token on the map, no Prepare this turn, and every building there harmable. */
export function breakReady(state: GameState, faction: FactionId): boolean {
  const token = hammerToken(state)
  return (
    holdsHammer(state, faction) &&
    token !== undefined &&
    !state.usedThisTurn.includes(PREPARED) &&
    !breakBlocked(state, faction, token)
  )
}

/**
 * Whether Break World would now cost `faction` their title as a Member of the Commonwealth, for a
 * table that warns of it: a Free building is on the Hammer token's planet.
 */
export function breakDisgraces(state: GameState, faction: FactionId): boolean {
  const token = hammerToken(state)
  return token !== undefined && breakable(state, token).some((id) => harmDisgraces(state, faction, parseFigureId(id).color))
}

/**
 * What Break World would now Provoke Outrage with under Feudal Law, for a table that warns of it.
 */
export function breakProvokes(state: GameState, faction: FactionId): Resource[] | undefined {
  const token = hammerToken(state)
  if (token === undefined) return undefined
  return harmOutsideProvokes(state, faction, breakable(state, token).map((id) => parseFigureId(id).color), token)
}

/** The Refugees card that `alt` resettles with, or undefined for any other alt. */
const resettleCard = (alt: string): string | undefined =>
  alt.startsWith('resettle-') ? alt.slice('resettle-'.length) : undefined

const freeCityInSupply = (state: GameState): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve('free')).find((id) => parseFigureId(id).piece === 'City')

/** The planets a Refugees card's holder may Resettle at: of its type, theirs to control, with a slot open. */
export function resettlePlanets(state: GameState, faction: FactionId, card: string): SystemId[] {
  if (!hasGuild(state, faction, card) || freeCityInSupply(state) === undefined) return []
  const type = courtCard(card).suit
  return state.board.systems.filter(
    (s) => isPlanet(s) && planetResource(state, s) === type && rules(state, faction, s) && freeSlots(state, s) > 0,
  )
}

/** Whether Prepare, Break World or a Resettle is open. Undefined for any other alt. */
export function worldsReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  const card = resettleCard(alt)
  if (alt !== 'prepare' && alt !== 'break' && card === undefined) return undefined
  if (state.rulesVersion < BREAKING_WORLDS_FROM) return false
  if (alt === 'prepare') return preparePlanets(state, faction).length > 0
  if (alt === 'break') return breakReady(state, faction)
  return resettlePlanets(state, faction, card!).length > 0
}

const altIs = (action: Action, test: (alt: string) => boolean): boolean =>
  action.type === 'action/guild-alt' && test(action['alt'] as string)

/** Whether a card's alternative is the Planet Hammer's Prepare. */
export const takesPrepare = (action: Action): boolean => altIs(action, (alt) => alt === 'prepare')

/** Whether a card's alternative is the Planet Hammer's Break World. */
export const takesBreak = (action: Action): boolean => altIs(action, (alt) => alt === 'break')

/** Whether a card's alternative is a Refugees card's Resettle. */
export const takesResettle = (action: Action): boolean => altIs(action, (alt) => resettleCard(alt) !== undefined)

/** Where Prepare places the Hammer token, picked on the map, or Cancel. */
export function prepareAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const token = hammerToken(state)
  const options: Action[] = preparePlanets(state, faction).map((system) => ({
    type: 'campaign/planet-breaker-prepare',
    faction,
    system,
    then,
    label: `Prepare the Planet Hammer at ${system}` + (token === undefined ? '' : `, taking the Hammer token back from ${token}`),
  }))
  const cancel: Action = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  return C.ask(faction, [...options, cancel], 'Prepare: place the Hammer token at a planet you control')
}

function performPrepare(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const hammer = campaignState(state).hammer
  if (hammer === undefined || !preparePlanets(state, faction).includes(system)) {
    throw new Error(`${faction} cannot Prepare the Planet Hammer at ${system} now`)
  }
  const from = hammer.token
  const next = said(
    withCampaignState({ ...state, usedThisTurn: [...state.usedThisTurn, PREPARED] }, { hammer: { ...hammer, token: system } }),
    (from === undefined ? '' : `${faction} took the Hammer token back from ${from}. `) +
      `${faction} prepared the Planet Hammer at ${system}: it may break the planet on a later turn`,
  )
  return { state: next, continue: C.then(action['then'] as Action) }
}

/** The rivals of `faction` in turn order after them. */
function rivalsAfter(state: GameState, faction: FactionId): FactionId[] {
  const order = state.initiativeOrder
  const at = order.indexOf(faction)
  return [...order.slice(at + 1), ...order.slice(0, at)]
}

/** Breaking Worlds' next step: the next rival's battle, or the break once none is left. */
const RivalsStep = (faction: FactionId, system: SystemId, rivals: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/planet-breaker-rivals',
  faction,
  system,
  rivals,
  then,
})

/** Break World taken: each rival in turn order may battle the Planet Breaker at the Hammer token first. */
export function startBreak(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = hammerToken(state)
  if (system === undefined || !breakReady(state, faction)) throw new Error(`${faction} cannot Break World now`)
  return {
    // Taking the action provokes the Outrage of Empathy for All, whether or not the planet breaks
    // (the official FAQ), so it comes before the battles. Feudal Law's is at the break.
    state: provokeEmpathy(
      said(state, `${faction} used Break World on ${system}: each rival in turn order may battle them there first`),
      faction,
      [system],
    ),
    continue: C.then(RivalsStep(faction, system, rivalsAfter(state, faction), action['then'] as Action)),
  }
}

/**
 * The next rival who may battle the Planet Breaker at the planet, asked: battle them there, or
 * Decline (ruling 5). It is a battle of their own, with no action spent. A regent beside Imperial
 * ships chooses as on a Battle whether they come (`regent-battle.ts`). With none left, the break.
 */
function performRivals(state: GameState, action: Action, advance: Advance): RuleResult {
  const breaker = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const rivals = action['rivals'] as readonly FactionId[]
  const then = action['then'] as Action
  for (let i = 0; i < rivals.length; i++) {
    const rival = rivals[i]!
    if (!mayBattle(state, rival, system, breaker)) continue
    const next = RivalsStep(breaker, system, rivals.slice(i + 1), then)
    const regent = aloneAsk(state, { type: 'battle/system', faction: rival, system, then: next })
    const battles: Action[] =
      regent?.kind === 'ask'
        ? regent.actions.filter((a) => a.type === 'battle/target' && a['enemy'] === breaker)
        : []
    const options: Action[] =
      battles.length > 0
        ? battles
        : [{ type: 'battle/target', faction: rival, system, enemy: breaker, then: next, label: `Battle ${sideName(breaker)} at ${system}` }]
    const decline: Action = { type: 'campaign/planet-breaker-hold', faction: rival, system, then: next, label: 'Decline' }
    return {
      state,
      continue: C.ask(
        rival,
        [...options, decline],
        `Breaking Worlds: ${breaker} means to break ${system}. Battle them there first, or Decline`,
      ),
    }
  }
  return breakWorld(state, breaker, system, then, advance)
}

function performHold(state: GameState, action: Action): RuleResult {
  return {
    state: said(state, `${action['faction'] as FactionId} did not battle at ${action['system'] as SystemId}`),
    continue: C.then(action['then'] as Action),
  }
}

/**
 * After the rivals' battles: if the Planet Breaker controls the planet, the Hammer token turns to a
 * Broken World and the card's four steps follow, in the errata's order. Otherwise the token stays
 * and nothing breaks (ruling 3). Either way the turn goes on.
 */
function breakWorld(state: GameState, faction: FactionId, system: SystemId, then: Action, advance: Advance): RuleResult {
  const hammer = campaignState(state).hammer
  if (hammer === undefined) throw new Error(`${system} cannot be broken`)
  if (!rules(state, faction, system)) {
    return {
      state: said(state, `${faction} does not control ${system} after the battles: it does not break, and the Hammer token stays`),
      continue: C.then(then),
    }
  }
  const { token: _token, ...rest } = hammer
  const turned = said(
    withCampaignState(state, { hammer: rest }),
    `The Planet Hammer breaks ${system}: its Hammer token turns to a Broken World`,
  )
  // Each city of the Believer's among them is one Breaking the Faith answers
  // (`guide-the-flock.ts`).
  const faithful = breakable(turned, system).filter((id) => faithfulCity(turned, faction, id)).length
  let next = breakPlanet(turned, system, [faction, ...rivalsAfter(turned, faction)], (before) => {
    // A Free building destroyed is one harmed, which a Member of the Commonwealth is Disgraced for.
    // The Lord or a Vassal of the Planet Breaker's with a building there is harmed too, by Feudal
    // Law.
    const owners = breakable(before, system).map((id) => parseFigureId(id).color)
    const after = harmOutside(before, buildingsOntoCard(before, system), faction, owners, system)
    return owners.includes('free') ? disgrace(after, faction) : after
  })
  // The holder of the Hammer who breaks the planet is the Planet Breaker unless they gave it away.
  // The Hammer may be kept into Act III with another fate, whose objective a break does not move.
  if (planetBreakerOf(next) === faction && actTwoObjective(next)) next = advance(next, faction, FOR_A_BREAK, 'a planet broken')
  return { state: next, continue: C.then(faithful > 0 ? BreakFaith(faction, faithful, then) : then) }
}

/**
 * A planet breaks: a Broken World token on it, and Breaking Worlds' four steps, in the errata's
 * order. `order` is every player, in the order they Provoke Outrage. `destroy` is the second step,
 * as a player who breaks the planet has harmed its owners and Planet-Eater Loose's Crisis has
 * nobody who did.
 */
export function breakPlanet(
  state: GameState,
  system: SystemId,
  order: readonly FactionId[],
  destroy: (state: GameState) => GameState = (s) => buildingsOntoCard(s, system),
): GameState {
  const { hammer } = campaignState(state)
  const type = planetResource(state, system)
  if (hammer === undefined || type === undefined || isBrokenWorld(state, system) || noTokenLeft(state)) {
    throw new Error(`${system} cannot be broken`)
  }
  let next = withCampaignState(state, { hammer: { ...hammer, broken: [...(hammer.broken ?? []), system] } })
  // 1. "All players Provoke Outrage of this planet's type."
  for (const f of order) next = provokeOutrage(next, f, type)
  next = destroy(next)
  next = refugeesToCourt(next, type)
  return scrapGuilds(next, type)
}

/** 2. "Destroy all buildings on the planet and place them on this card, not in Trophies." No Ransack. */
function buildingsOntoCard(state: GameState, system: SystemId): GameState {
  const gone = breakable(state, system)
  if (gone.length === 0) return said(state, `No building stood on ${system}`)
  let figures = has(state.figures, ON_BREAKING_WORLDS) ? state.figures : register(state.figures, ON_BREAKING_WORLDS)
  for (const id of gone) figures = move(figures, id, ON_BREAKING_WORLDS)
  const names = gone.map((id) => {
    const f = parseFigureId(id)
    return `${colorWord(f.color)} ${f.piece.toLowerCase()}`
  })
  return said(
    {
      ...state,
      figures,
      damaged: state.damaged.filter((id) => !gone.includes(id)),
      unslotted: state.unslotted.filter((id) => !gone.includes(id)),
    },
    `Destroyed at ${system} and placed on Breaking Worlds, not as Trophies: ${names.join(', ')}`,
  )
}

/** Whether a Refugees card is under Breaking Worlds: never yet in play, or tucked back by a Resettle. */
function refugeesUnder(state: GameState, card: string): boolean {
  const at = locationOf(state.courtCards, card)
  return at === undefined || at === UNDER_BREAKING_WORLDS
}

/** 3. "Untuck the Refugee card of this planet's type and put it on top of the Court deck." Not if it is out (ruling 7). */
function refugeesToCourt(state: GameState, type: Resource): GameState {
  const card = REFUGEES.find((c) => courtCard(c).suit === type)
  if (card === undefined) throw new Error(`no Refugees card is of ${type}`)
  const name = courtCard(card).name
  if (!refugeesUnder(state, card)) return said(state, `${name} is not under Breaking Worlds, so no card goes on the Court deck`)
  return said({ ...state, courtCards: onTop(state.courtCards, card, CourtPile.deck()) }, `${name} went on top of the Court deck`)
}

const isGuildOf = (card: string, type: Resource): boolean => {
  const c = courtCard(card)
  return c.kind === 'guild' && c.suit === type
}

/**
 * 4. "Scrap all Guild cards in the Court of the planet's type, returning all agents from them." A
 * slot's agents stand on its card, so they go home where that card is scrapped; an attached card
 * of the type goes alone. Each slot emptied is then refilled, so a Refugees card just put on the
 * deck may come straight into the Court.
 */
function scrapGuilds(state: GameState, type: Resource): GameState {
  let courtCards = has(state.courtCards, COURT_SCRAP) ? state.courtCards : register(state.courtCards, COURT_SCRAP)
  let figures = state.figures
  const scrapped: string[] = []
  const emptied: number[] = []
  for (const n of slotsInCourt(state)) {
    for (const attached of attachedCards({ courtCards }, n)) {
      if (!isGuildOf(attached, type)) continue
      courtCards = move(courtCards, attached, COURT_SCRAP)
      scrapped.push(attached)
    }
    const top = contentsOf(courtCards, CourtPile.slot(n))[0]
    if (top === undefined || !isGuildOf(top, type)) continue
    courtCards = move(courtCards, top, COURT_SCRAP)
    scrapped.push(top)
    emptied.push(n)
    for (const agent of contentsOf(figures, Location.court(n))) figures = move(figures, agent, Location.reserve(parseFigureId(agent).color))
  }
  let next = said(
    { ...state, courtCards, figures },
    scrapped.length === 0
      ? `No ${type} Guild card was in the Court to scrap`
      : `Scrapped from the Court, their agents returned: ${scrapped.map((c) => courtCard(c).name).join(', ')}`,
  )
  for (const n of emptied) next = refillSlot(next, n)
  return next
}

/** An emptied slot refilled as `court.ts` refills one: its attached card slides down, or the deck's top comes in. */
function refillSlot(state: GameState, slot: number): GameState {
  if (contentsOf(state.courtCards, CourtPile.slot(slot)).length > 0) return state
  const attached = attachedTo(state, slot)
  if (attached !== undefined) {
    return {
      ...said(state, `${courtCard(attached).name}, attached to the card that left, slid down in its place`),
      courtCards: move(state.courtCards, attached, CourtPile.slot(slot)),
    }
  }
  const top = contentsOf(state.courtCards, CourtPile.deck())[0]
  if (top === undefined) return said(state, 'No cards left to refill the court')
  return said({ ...state, courtCards: move(state.courtCards, top, CourtPile.slot(slot)) }, `${courtCard(top).name} came into the Court`)
}

// --- The Refugees --------------------------------------------------------------------------------

/** Where Resettle builds its Free city, picked on the map, or Cancel. */
export function resettleAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const card = resettleCard(action['alt'] as string)!
  const type = courtCard(card).suit as Resource
  const options: Action[] = resettlePlanets(state, faction, card).map((system) => ({
    type: 'campaign/planet-breaker-resettle',
    faction,
    card,
    system,
    then,
    label: `Resettle at ${system}: build a Free city, clear your ${type} Outrage and fill your empty slots with ${type}`,
  }))
  const cancel: Action = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  return C.ask(faction, [...options, cancel], `Resettle: build a Free city on a ${type} planet you control`)
}

/**
 * "Build a Free city on a planet of the type you control; if you do, clear your Outrage of the type,
 * gain that resource up to your number of empty resource slots, and tuck this card under Breaking
 * Worlds" (the errata's wording).
 */
function performResettle(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const system = action['system'] as SystemId
  const city = freeCityInSupply(state)
  if (city === undefined || !resettlePlanets(state, faction, card).includes(system)) {
    throw new Error(`${faction} cannot Resettle at ${system} now`)
  }
  const type = courtCard(card).suit as Resource
  let next = said(
    { ...state, figures: move(state.figures, city, Location.system(system)) },
    `${faction} resettled the ${courtCard(card).name} at ${system}: a Free city built there`,
  )
  next = clearOutrage(next, faction, [type])
  let resources = next.resources
  let gained = 0
  for (let empty = openSlots(resources, slotsOf(next, faction)).length; empty > 0; empty--) {
    const r = gain(resources, slotsOf(next, faction), type)
    if (!r.gained) break
    resources = r.tracker
    gained++
  }
  let courtCards = has(next.courtCards, UNDER_BREAKING_WORLDS) ? next.courtCards : register(next.courtCards, UNDER_BREAKING_WORLDS)
  courtCards = move(courtCards, card, UNDER_BREAKING_WORLDS)
  next = said(
    { ...next, resources, courtCards },
    `${faction} gained ${count(gained, type, type)} for their empty slots, and tucked ${courtCard(card).name} back under Breaking Worlds`,
  )
  return { state: next, continue: C.then(action['then'] as Action) }
}

/**
 * Before play goes on: "Scrap this if you have the Planet Hammer." A Refugees card the Hammer's
 * holder gains, by any route, is scrapped once the step that gave it is done, as are any that a
 * player holds who is given the Hammer.
 */
export function scrapRefugees(state: GameState, next: Continue): RuleResult | undefined {
  const holder = state.factions.find((f) => holdsHammer(state, f))
  if (holder === undefined) return undefined
  const held = REFUGEES.filter((card) => hasGuild(state, holder, card))
  if (held.length === 0) return undefined
  let courtCards = has(state.courtCards, COURT_SCRAP) ? state.courtCards : register(state.courtCards, COURT_SCRAP)
  for (const card of held) courtCards = move(courtCards, card, COURT_SCRAP)
  return {
    state: said(
      { ...state, courtCards },
      `${holder} has the Planet Hammer and scrapped ${held.map((c) => courtCard(c).name).join(' and ')}`,
    ),
    continue: next,
  }
}

// --- The fate ------------------------------------------------------------------------------------

/**
 * The Breaking Worlds card and the Hammer tokens in the supply: no Fragment and no Hammer token is
 * on the map. A planet broken, by whoever was given the Hammer, stays broken.
 */
function tokensToSupply(state: GameState): GameState {
  const { hammer } = campaignState(state)
  if (hammer === undefined) return state
  const { token: _token, ...rest } = hammer
  return withCampaignState(state, { hammer: { ...rest, fragments: [] } })
}

/** The Planet Breaker in Act II: its setup and its Resolution card (`f11-10`). */
export const PLANET_BREAKER_ACT_TWO: FateAct = {
  setUp: setUpPlanetBreaker,
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'scrap', cards: [PLANET_EATER_LOOSE], named: 'Planet-Eater Loose' },
          // Nothing moves them, so there is nothing to apply.
          { kind: 'record', text: 'record the pieces on the Breaking Worlds card on the log sheet; they stay on it in Act III' },
        ]
      : [
          { kind: 'to-court-deck', cards: [PLANET_EATER_LOOSE], named: 'Planet-Eater Loose' },
          {
            kind: 'custom',
            text: 'if the Planet Hammer is not repaired, resolve the six Fragments steps of Hammer Fragments',
            cards: [],
            // Gaining the Hammer to scrap it below, and turning the card over: nothing lasts of it.
            apply: (state) => state,
          },
          {
            kind: 'custom',
            text: 'put the Breaking Worlds card and the 6 Hammer tokens in the supply, for Planet-Eater Loose in Act III',
            cards: [],
            apply: tokensToSupply,
          },
          { kind: 'scrap', cards: [PLANET_HAMMER], named: 'the Planet Hammer' },
        ],
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action, advance: Advance): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/planet-breaker-repair':
      return performRepair(state, action, advance)
    case 'campaign/planet-breaker-sycophants':
      return performSycophants(state, action)
    case 'campaign/planet-breaker-decline':
      return performDecline(state, action)
    case 'campaign/planet-breaker-prepare':
      return performPrepare(state, action)
    case 'campaign/planet-breaker-rivals':
      return performRivals(state, action, advance)
    case 'campaign/planet-breaker-hold':
      return performHold(state, action)
    case 'campaign/planet-breaker-resettle':
      return performResettle(state, action)
    default:
      return undefined
  }
}
