/**
 * The Magnate (Fate 3, Act I): the trader who closes deals at the Summits and ships riches out.
 *
 *   - **Setup** (objective card, setup side): gain Merchant League.
 *   - **Objective**: the marker starts at 10 at any count of players, and moves only in a
 *     Summit's Negotiations. Close Deals with Rivals: 2 each time a rival gives the Magnate a
 *     Favor or a resource, except one the Magnate gave that rival during the same Summit. Export
 *     to the Galactic Core: 2 each time the Magnate chooses to discard 3 resources.
 *   - **Merchant League** (Guild, Fuel, protected): when its holder declares an ambition they may
 *     gain any 2 resources onto it. Those resources are frozen except for Transfer Asset in a
 *     Summit. Its Crisis discards all of them.
 *
 * The Summit's half of the objective is `summit.ts`'s, which asks this module what a gift and an
 * export are worth. The resources on the card are a pile of their own in the resource tracker,
 * as the Imperial Trust's are (`edicts.ts`): frozen, because nothing in the base rules reaches a
 * token outside a faction's slots, and counted toward their holder's ambitions through the
 * `alsoHolds` hook (`laws.ts`). "Frozen resources still add to your ambitions!" (p27).
 *
 * The Resolution card is `MAGNATE_ACT_ONE.resolve`. It, and the Power a failure costs, are
 * resolved when the act ends (`resolution.ts`).
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `events.ts`, `steps.ts` or `summit.ts`:
 * they import it.
 */

import {
  Continue as C,
  CourtPile,
  CLAIMS_OF_NOBILITY,
  LIBRARIANS,
  GOLEM_HEARTH,
  MERCHANT_LEAGUE,
  MINING_INTEREST,
  RESOURCES,
  ResourceSlot,
  SHIPPING_INTEREST,
  contentsOf,
  courtCard,
  hasGuild,
  hasLore,
  move,
  parseResourceToken,
  place,
  register,
  supplyOf,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { list } from './effects.js'
import type { Effect } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, withCampaignState } from './state.js'
import type { SummitItem } from './state.js'

/** Where the objective marker starts: the clock on the objective card, the same at any count. */
export const MAGNATE_OBJECTIVE: Readonly<Record<number, number>> = { 2: 10, 3: 10, 4: 10 }

/** "Advance 2 each time a Rival gives you a Favor or resource." */
export const FOR_A_GIFT = 2

/** "Advance 2 each time you choose to discard 3 resources." */
export const FOR_AN_EXPORT = 2

/** The resources one export discards. */
export const EXPORTED = 3

/** "You may gain any 2 resources onto here." */
const GAINED_ON_DECLARE = 2

/** The resources on the Merchant League: a pile in the resource tracker. */
export const LEAGUE = 'league'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const resources = (n: number): string => `${n} resource${n === 1 ? '' : 's'}`

/** Setup step 2C for the Magnate: its one card, and somewhere for the card's resources to be. */
export function setUpMagnate(state: GameState, faction: FactionId): GameState {
  const start = MAGNATE_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Magnate has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Magnate: Close Deals with Rivals`,
      `${faction} gained Merchant League`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [MERCHANT_LEAGUE], CourtPile.secured(faction)),
    resources: state.resources.contents.has(LEAGUE) ? state.resources : register(state.resources, LEAGUE),
  }
  return withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
}

/** The Magnate in Act I: its setup and its Resolution card (`f03-03`). Its objective moves in a Summit. */
export const MAGNATE_ACT_ONE: FateAct = {
  setUp: (state, faction, then) => ({ state: setUpMagnate(state, faction), continue: C.then(then) }),
  resolve: (state, _faction, completed) => {
    if (!completed) {
      return [
        { kind: 'scrap', cards: ['f03-04', 'f03-05', 'f03-06'], named: 'Elder Broker, Relic Fence and Prison Wardens' },
        { kind: 'to-court-deck', cards: ['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11'], named: 'the 5 Cartels' },
      ]
    }
    return [
      { kind: 'to-court-deck', cards: ['f03-04', 'f03-05', 'f03-06'], named: 'Elder Broker, Relic Fence and Prison Wardens' },
      { kind: 'set-aside', cards: ['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11'], named: 'the 5 Cartels', forAct: 2 },
      ...interestsBack(state),
    ]
  },
}

/**
 * The step of a completed Resolution card, Act I's and Act II's, that brings Mining Interest and
 * Shipping Interest back. They come back only from the discard pile, and a step with nothing to
 * move is left out. Resolve Fate runs before Clear Court scraps the discard.
 */
export function interestsBack(state: GameState): readonly Effect[] {
  const discard = contentsOf(state.courtCards, CourtPile.discard())
  const back = [MINING_INTEREST, SHIPPING_INTEREST].filter((id) => discard.includes(id))
  if (back.length === 0) return []
  return [
    {
      kind: 'custom',
      text: `return ${list(back.map((id) => courtCard(id).name))} from the Court discard pile to the Court deck`,
      cards: back,
      apply: (s) => ({
        ...s,
        courtCards: back.reduce((cards, id) => move(cards, id, CourtPile.deck()), s.courtCards),
      }),
    },
  ]
}

/** Whether `faction` plays the Magnate. */
export function isMagnate(state: Pick<GameState, 'ext'>, faction: FactionId): boolean {
  return campaignState(state).fates[faction] === 'magnate'
}

// --- Merchant League ---------------------------------------------------------------------------

/** The resources on the Merchant League. None in a game without the card. */
export function leagueTokens(state: Pick<GameState, 'resources'>): readonly string[] {
  return state.resources.contents.has(LEAGUE) ? contentsOf(state.resources, LEAGUE) : []
}

/** The player holding the Merchant League, if anyone is. */
export function leagueHolder(state: GameState): FactionId | undefined {
  return state.factions.find((f) => hasGuild(state, f, MERCHANT_LEAGUE))
}

/** The Merchant League's resources of one type, for its holder. */
export function leagueOf(state: GameState, faction: FactionId, resource: Resource): readonly string[] {
  if (leagueHolder(state) !== faction) return []
  return leagueTokens(state).filter((id) => parseResourceToken(id).resource === resource)
}

/** What the card adds to its holder's count of a resource: frozen resources count. */
export function leagueHolding(state: GameState, faction: FactionId, resource: Resource): number | undefined {
  if (leagueHolder(state) !== faction) return undefined
  return leagueOf(state, faction, resource).length
}

/** "When you declare an ambition": what the card's holder goes on to once the marker is placed. */
export function leagueOnDeclare(state: GameState, faction: FactionId, then: Action): Action | undefined {
  return hasGuild(state, faction, MERCHANT_LEAGUE) ? { type: 'campaign/league', faction, gained: 0, then } : undefined
}

/**
 * "You may gain any 2 resources onto here." One at a time, each of any type the supply still
 * holds, and either may be let go.
 */
export function performLeague(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const gained = action['gained'] as number
  const then = action['then'] as Action
  if (gained >= GAINED_ON_DECLARE) return { state, continue: C.then(then) }
  const types = RESOURCES.filter((r) => supplyOf(state.resources, r).length > 0)
  if (types.length === 0) {
    return { state: said(state, 'Merchant League: the supply holds no resources'), continue: C.then(then) }
  }
  const left = GAINED_ON_DECLARE - gained
  const options: Action[] = types.map((resource) => ({
    type: 'campaign/league-gain',
    faction,
    resource,
    gained,
    then,
    label: `Gain ${resource}`,
  }))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'action/skip', faction, then, label: gained === 0 ? 'Gain nothing' : 'Gain no more' }],
      `Merchant League: you may gain ${left === GAINED_ON_DECLARE ? 'any ' : ''}${resources(left)} onto it${gained > 0 ? ' more' : ''}`,
    ),
  }
}

export function performLeagueGain(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource
  const gained = action['gained'] as number
  if (!hasGuild(state, faction, MERCHANT_LEAGUE)) throw new Error(`${faction} does not hold the Merchant League`)
  const token = supplyOf(state.resources, resource)[0]
  if (token === undefined) throw new Error(`the supply holds no ${resource}`)
  return {
    state: {
      ...said(state, `${faction} gained ${resource} onto the Merchant League`),
      resources: move(state.resources, token, LEAGUE),
    },
    continue: C.then({ type: 'campaign/league', faction, gained: gained + 1, then: action['then'] as Action }),
  }
}

/** Give one of the card's resources to a rival, by Transfer Asset. Into `slot`, which the caller chose. */
export function giveFromLeague(state: GameState, from: FactionId, resource: Resource, slot: string): GameState | undefined {
  const token = leagueOf(state, from, resource)[0]
  return token === undefined ? undefined : { ...state, resources: move(state.resources, token, slot) }
}

// --- the Fate Crises ---------------------------------------------------------------------------

/**
 * The cards a fate gives that carry a Crisis: two Guild cards, the Magnate's Merchant League and the
 * kept Caretaker's Librarians (`librarians.ts`), and two lore cards, the Caretaker's Golem Hearth
 * (`caretaker.ts`) and the Warden's Claims of Nobility (`warden.ts`). Claims of Nobility or
 * Librarians attached to a Court card has no holder, and so no Crisis.
 */
const WITH_A_CRISIS = [MERCHANT_LEAGUE, GOLEM_HEARTH, CLAIMS_OF_NOBILITY, LIBRARIANS] as const

/**
 * "Some Fates add cards with Crisis text that are held by players. Resolve all of these cards in
 * turn order" (p18). Turn order is the initiative's, from its holder.
 */
export function fateCrises(state: GameState): { card: string; holder: FactionId }[] {
  return state.initiativeOrder.flatMap((holder) =>
    WITH_A_CRISIS.filter((card) => hasGuild(state, holder, card) || hasLore(state, holder, card)).map((card) => ({
      card,
      holder,
    })),
  )
}

/**
 * Merchant League's Crisis: "Discard all resources from here." The state after it, and the line
 * that says what it did.
 */
export function leagueCrisis(state: GameState, holder: FactionId): { state: GameState; line: string } {
  const tokens = leagueTokens(state)
  const line =
    tokens.length === 0
      ? `Merchant League: a crisis, and ${holder} had no resources on it`
      : `Merchant League: a crisis, and ${holder} discarded ${tokens.map((id) => parseResourceToken(id).resource).join(', ')} from it`
  return { state: { ...said(state, line), resources: emptied(state) }, line }
}

/**
 * Merchant League lost to its holder's Fuel Outrage, the one way a protected card leaves play
 * (p27). The resources on it go back to the supply with it: the rulebook does not say where they
 * go, and the reference implementation returns them (game-common.scala:567-571). Left on the card
 * they would count for nobody until the Intermission cleared them. Undefined for any other card.
 */
export function leagueLost(state: GameState, faction: FactionId, card: string): GameState | undefined {
  if (card !== MERCHANT_LEAGUE) return undefined
  const tokens = leagueTokens(state)
  if (tokens.length === 0) return undefined
  const names = tokens.map((id) => parseResourceToken(id).resource).join(', ')
  return { ...said(state, `${faction}'s ${names} on the Merchant League went back to the supply`), resources: emptied(state) }
}

/** The resource tracker with the Merchant League's resources back in the supply. */
function emptied(state: GameState): GameState['resources'] {
  let pile = state.resources
  for (const id of leagueTokens(state)) pile = move(pile, id, ResourceSlot.supply(parseResourceToken(id).resource))
  return pile
}

// --- the objective, in a Summit ----------------------------------------------------------------

/**
 * What a Negotiation action hands over that the Summit keeps count of: a Favor by whose agent it
 * is, a resource by its type. Undefined for anything else.
 *
 * A promised Favor is the promiser's own agent, and a Favor handed on is the agent of the player
 * it was taken from. Either way it is the same piece as far as the table can tell.
 */
export function giftOf(item: SummitItem): string | undefined {
  switch (item.kind) {
    case 'promise':
      return `Favor:${item.from}`
    case 'favor':
      return `Favor:${item.of}`
    case 'resource':
      return `resource:${item.resource}`
    default:
      return undefined
  }
}

/**
 * What a gift is worth to the Magnate's objective. `returned` is a gift the receiver had given
 * the giver earlier in the same Summit, which is worth nothing.
 *
 * "Each time a Rival gives you a Favor or resource". A Favor handed back to the player whose agent
 * it is goes to their supply and is no Favor of theirs, so it is not one given to them. Act I's
 * objective card: a Magnate kept for Act II has another.
 */
export function giftAdvance(state: GameState, item: SummitItem, returned: boolean): number {
  if (state.act !== 1 || returned || !isMagnate(state, item.to) || giftOf(item) === undefined) return 0
  if (item.kind === 'favor' && item.of === item.to) return 0
  return FOR_A_GIFT
}

/** A gift in the words the objective's log line ends with: "... 2 for Relic from red". */
export function giftWords(item: SummitItem): string {
  switch (item.kind) {
    case 'promise':
      return `a Favor ${item.from} promised`
    case 'favor':
      return `a Favor of ${item.of} from ${item.from}`
    case 'resource':
      return `${item.resource} from ${item.from}`
    default:
      return `what ${item.from} gave`
  }
}
