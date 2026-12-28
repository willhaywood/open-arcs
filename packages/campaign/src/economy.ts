/**
 * The Magnate kept for Act III (Fate 3; docs/30 section 8.3), and Prospectors, the card their Act
 * II Resolution card gives them with the objective completed. The Monopolies are in
 * `monopolies.ts`, and Extortion, which the failed side carries here, in `extortion.ts`.
 *
 *   - **Setup** (objective card, `f03-25`): the Economy card goes by the map, Closed side up if the
 *     Magnate is a Regent and Open if an Outlaw. Add Closed & Open Economy to the rules booklet.
 *   - **Grand ambitions** (`grand-ambitions.ts`): have a Monopoly, and have at least 2.
 *   - **After scoring** they must scrap 1 Monopoly they have, and every resource of its type they
 *     have, wherever it is. With no Monopoly, nothing.
 *   - **Closed Economy** (`f03-26a`), while the Magnate is a Regent: any other Regent may tax a
 *     city the Empire controls, one of their own too, only with the Monopoly of its type.
 *   - **Open Economy** (`f03-26b`), while the Magnate is an Outlaw: every player may tax their own
 *     cities more than once a turn, and the Magnate may tax Rival and Free cities so too.
 *   - **Prospectors** (Guild, Material, protected, `f03-22`): its holder may build a city on any
 *     planet whose Monopoly they do not have, with no Loyal piece there.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 8.3 settles:
 *
 *   - **The Magnate is exempt from Closed Economy.** The Economy card says so, and the law does
 *     not.
 *   - **The Empire controls** a system with a fresh Imperial ship, though a Regent there commands
 *     the fleet on their turn: the card has a Regent's own cities in it, and they command wherever
 *     they have one.
 *   - **A city at a gate** has the types Gate Stations gives it, and any one's Monopoly will do.
 *     One with no type matches none.
 *   - **Imperial Authority and Feudal Law** tax what Closed Economy leaves open, and no more.
 *   - **Only their own cities** are the ones a player may tax again. One they tax "like" their own,
 *     by Empath's Bond or a Control Array, is taxed once a turn, but by the Magnate.
 *   - **The side turns at once** as the Magnate becomes an Outlaw or a Regent, and the taxes
 *     already made stand.
 *   - **A scrapped Monopoly** is out of the game, with the supply on it. The resources of its type
 *     that Rivals have go back to an ordinary supply as they are spent.
 *   - **With one Monopoly there is nothing to choose**, so the scrap is made without a question.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, PROSPECTORS, gateCityTypes, hasGuild, parseFigureId, planetResource, remove } from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { empireControls } from './control.js'
import { applyEffects, list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import type { GrandAmbition } from './grand-tests.js'
import { resourcesHeld } from './held.js'
import { isMagnate } from './magnate.js'
import { MONOPOLIES, monopoliesOf, monopolist } from './monopolies.js'
import { campaignState, isRegent, lawInForce, withCampaignState } from './state.js'

/** Closed & Open Economy, the law the Magnate's setup brings. */
export const CLOSED_AND_OPEN_ECONOMY = 'f03-27'

/** The two sides of the Economy card, which goes by the map. */
export type Economy = 'closed' | 'open'
export const ECONOMY: Readonly<Record<Economy, { readonly id: string; readonly name: string }>> = {
  closed: { id: 'f03-26a', name: 'Closed Economy' },
  open: { id: 'f03-26b', name: 'Open Economy' },
}

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const nameOf = (resource: Resource): string => MONOPOLIES.find((m) => m.resource === resource)!.name

// --- the Economy ---------------------------------------------------------------------------------

/** The side of the Economy card that is up, or undefined in a game without it. */
export function economyOf(state: Pick<GameState, 'ext' | 'factions'>): Economy | undefined {
  if (!lawInForce(state, CLOSED_AND_OPEN_ECONOMY)) return undefined
  const magnate = state.factions.find((f) => isMagnate(state, f))
  if (magnate === undefined) return undefined
  return isRegent(state, magnate) ? 'closed' : 'open'
}

/**
 * The types of a city in `system`, where Closed Economy keeps `faction` from taxing one: they have
 * the Monopoly of none of them. Undefined where it bars nothing.
 */
export function closedTo(state: GameState, faction: FactionId, system: SystemId): readonly Resource[] | undefined {
  if (economyOf(state) !== 'closed' || isMagnate(state, faction) || !isRegent(state, faction)) return undefined
  if (!empireControls(state, system)) return undefined
  const printed = planetResource(state, system) as Resource | undefined
  const types = printed === undefined ? gateCityTypes(state, system) : [printed]
  return types.some((r) => monopolist(state, r) === faction) ? undefined : types
}

/** For the `mayTax` and `mayTaxLoyal` hooks: Closed Economy lifts no tax, and bars some. */
export const closedForbidsTax = (state: GameState, faction: FactionId, system: SystemId): false | undefined =>
  closedTo(state, faction, system) === undefined ? undefined : false

/** For the `taxesAgain` hook. */
export function openTaxesAgain(state: GameState, faction: FactionId, city: FigureId): true | undefined {
  if (economyOf(state) !== 'open') return undefined
  return parseFigureId(city).color === faction || isMagnate(state, faction) ? true : undefined
}

// --- Prospectors ---------------------------------------------------------------------------------

/** For the `mayBuildCityIn` hook: any planet whose Monopoly the card's holder does not have. */
export function prospects(state: GameState, faction: FactionId, system: SystemId): true | undefined {
  if (!hasGuild(state, faction, PROSPECTORS)) return undefined
  const type = planetResource(state, system) as Resource | undefined
  return type !== undefined && monopolist(state, type) !== faction ? true : undefined
}

// --- the act -------------------------------------------------------------------------------------

function setUpMagnate(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { laws } = campaignState(state)
  const regent = isRegent(state, faction)
  const next = said(
    state,
    `${faction} is the Magnate: Escape the Reach, Content with Your Riches`,
    'Closed & Open Economy was added to the rules booklet',
    `${faction} is ${regent ? 'a Regent' : 'an Outlaw'}, so ${ECONOMY[regent ? 'closed' : 'open'].name} is in force`,
  )
  return {
    state: withCampaignState(next, { laws: [...(laws ?? []), CLOSED_AND_OPEN_ECONOMY] }),
    continue: C.then(then),
  }
}

/** "The Fuel and Relic Monopolies", or the one, or none, for a test's reason. */
const held = (resources: readonly Resource[]): string =>
  resources.length === 0
    ? 'no Monopoly'
    : `the ${list(resources)} ${resources.length === 1 ? 'Monopoly' : 'Monopolies'}`

const having =
  (n: number): GrandAmbition['fulfilled'] =>
  (table, faction) => {
    const mine = monopoliesOf(table, faction)
    return { met: mine.length >= n, why: held(mine) }
  }

/** What the Magnate has of `resource`, all told. */
const total = (state: GameState, faction: FactionId, resource: Resource): number =>
  resourcesHeld(state, faction, resource).reduce((n, { tokens }) => n + tokens.length, 0)

/**
 * The step after scoring: one Monopoly and every resource of its type the Magnate has, out of the
 * game. They choose which, where they have more than one.
 */
function afterScoring(state: GameState, faction: FactionId, then: Action): RuleResult {
  const mine = monopoliesOf(state, faction)
  if (mine.length === 0) return { state: said(state, `${faction} has no Monopoly to scrap`), continue: C.then(then) }
  if (mine.length === 1) return { state: scrapMonopoly(state, faction, mine[0]!), continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      faction,
      mine.map((resource) => ({
        type: 'campaign/scrap-monopoly',
        faction,
        resource,
        then,
        label: `Scrap the ${nameOf(resource)}, and the ${total(state, faction, resource)} ${resource} you have`,
      })),
      'You must scrap 1 of your Monopolies, and every resource of its type you have, out of the game',
    ),
  }
}

/** The Monopoly of `resource` scrapped, with the supply on it and all of `faction`'s of that type. */
function scrapMonopoly(state: GameState, faction: FactionId, resource: Resource): GameState {
  const name = nameOf(resource)
  const places = resourcesHeld(state, faction, resource)
  const gone = places.flatMap(({ tokens }) => tokens)
  // Their slots are listed one by one, and are one place in the log.
  const at = [...new Set(places.map(({ place }) => place))].map((place) => {
    const n = places.filter((p) => p.place === place).reduce((sum, { tokens }) => sum + tokens.length, 0)
    return `${n} from ${place}`
  })
  const what = gone.length === 0 ? `, and had no ${resource}` : ` and ${gone.length} ${resource}, out of the game: ${list(at)}`
  const { [resource]: _scrapped, ...monopolies } = campaignState(state).monopolies ?? {}
  const { id } = MONOPOLIES.find((m) => m.resource === resource)!
  return applyEffects(
    withCampaignState(
      {
        ...said(state, `${faction} scrapped the ${name}${what}`),
        resources: gone.reduce((resources, token) => remove(resources, token), state.resources),
      },
      { monopolies },
    ),
    faction,
    'magnate',
    [{ kind: 'scrap', cards: [id], named: name }],
  )
}

/** The Magnate in Act III: its setup, its two grand ambitions, and the scrap after each scoring. */
export const MAGNATE_ACT_THREE: FateAct = {
  setUp: setUpMagnate,
  grandAmbitions: [
    { asks: 'Have a Monopoly', fulfilled: having(1) },
    { asks: 'Have at least 2 Monopolies', fulfilled: having(2) },
  ],
  afterScoring,
}

/** This file's own action, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type !== 'campaign/scrap-monopoly') return undefined
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource
  if (monopolist(state, resource) !== faction) throw new Error(`${faction} does not have the ${resource} Monopoly to scrap`)
  return { state: scrapMonopoly(state, faction, resource), continue: C.then(action['then'] as Action) }
}
