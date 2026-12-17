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
 *     with none. Its Prelude is the base game's ship placers' (`prelude.ts`), with its discard.
 *   - **The warning** at the sixth Fragment is a line in the log.
 *
 * The Planet Hammer's Prepare and Break World, Breaking Worlds and the Refugees are PR H5's. The
 * Resolution card is `PLANET_BREAKER_ACT_TWO.resolve`. The cards it names are Act III's, so neither
 * side of it is applied yet (`effects.ts`).
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PLANET_HAMMER,
  SYCOPHANTS,
  contentsOf,
  hasGuild,
  move,
  parseFigureId,
  pick,
  place,
  planetResource,
  rules,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { gainFlagship } from './flagship.js'
import type { StartingPieces } from './flagship.js'
import { PLANET_SYMBOLS, campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts: 12 at any table. */
export const PLANET_BREAKER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 12, 3: 12, 4: 12 }

/** The setup card's piece: a fresh starport on the Slipstream Drive. */
export const PLANET_BREAKER_START: StartingPieces = { slipstream: 'Starport' }

/** The Hammer Fragment tokens. */
export const FRAGMENTS = 6

/** Repair Hammer's ship, and Sycophants' ships. */
export const HAMMER_SHIPS = 1
export const SYCOPHANT_SHIPS = 2

/** The back of Hammer Fragments, turned up with the sixth Fragment. */
export const BREAKING_WORLDS = 'f11-03b'

/** The mark Sycophants leaves in `usedThisTurn` once its ships are placed, which the turn's end clears. */
const SYCOPHANTS_USED = `${SYCOPHANTS}/ships`

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })

// --- The Hammer Fragments ------------------------------------------------------------------------

/** The planets with a Hammer Fragment on them, in the board's order. Empty with no Planet Breaker. */
export function fragmentsOnMap(state: Pick<GameState, 'ext'>): readonly SystemId[] {
  return campaignState(state).hammer?.fragments ?? []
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
  const cancel: Action = { type: 'action/skip', faction, then, label: 'Cancel' }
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
 * Its holder has provoked Outrage of `r`: note the offer of Sycophants' ships, unless they have
 * placed them this turn. The offer is asked once play has settled the step (`askSycophants`).
 */
export function noteSycophants(state: GameState, faction: FactionId, r: Resource): GameState | undefined {
  if (!hasGuild(state, faction, SYCOPHANTS) || state.usedThisTurn.includes(SYCOPHANTS_USED)) return undefined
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
  if (!sycophantPlanets(state, types).includes(system)) throw new Error(`${system} is not a planet of ${types.join(' or ')}`)
  const ships = shipsInSupply(state, faction).slice(0, SYCOPHANT_SHIPS)
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(system))
  const next = said(
    withCampaignState({ ...state, figures, usedThisTurn: [...state.usedThisTurn, SYCOPHANTS_USED] }, { sycophants: undefined }),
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

// --- The fate ------------------------------------------------------------------------------------

/** The Planet Breaker in Act II: its setup and its Resolution card (`f11-10`). */
export const PLANET_BREAKER_ACT_TWO: FateAct = {
  setUp: setUpPlanetBreaker,
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'scrap', cards: ['f11-11'], named: 'Planet-Eater Loose' },
          {
            kind: 'custom',
            text: 'record the pieces on the Breaking Worlds card on the log sheet; they stay on it in Act III',
            cards: [],
          },
        ]
      : [
          { kind: 'to-court-deck', cards: ['f11-11'], named: 'Planet-Eater Loose' },
          {
            kind: 'custom',
            text: 'if the Planet Hammer is not repaired, resolve the six Fragments steps of Hammer Fragments',
            cards: [],
          },
          {
            kind: 'custom',
            text: 'put the Breaking Worlds card and the 6 Hammer tokens in the supply, for Planet-Eater Loose in Act III',
            cards: [],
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
    default:
      return undefined
  }
}
