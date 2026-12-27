/**
 * The cards the Advocate's Act II Resolution card (`f04-15`) carries into Act III (docs/30 section
 * 5.2): the first six with the objective complete, and the last with it failed.
 *
 *   - **Guild Fair** (Vox, `f04-16`). Crisis: players secure all the Guild cards they currently
 *     can, then bury it. When Secured: return all Rival agents from Guild cards in the Court,
 *     secure all the Guild cards you currently can, then bury it.
 *   - **The five Guildmasters** (Guild, `f04-17` to `f04-21`): when you declare the ambition of its
 *     suit, you may steal a Guild card of that suit. Material's and Fuel's are both for Tycoon.
 *   - **Guilds Withdraw** (Vox, `f04-22`). Crisis: on a Hex or an Arrow, each player in turn order
 *     must bury 1 Guild card, and on any symbol the card is then buried. When Secured: each Rival
 *     must bury 1 Guild card, then bury it.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **"Currently can"** is read once, as Guild Fair begins to secure: a strict majority of the
 *     agents on a Guild card in a Court slot. A card that refills the Court has no agents on it, so
 *     it is not one. They are taken in turn order, and a player's from left to right.
 *   - **They are secures** in every way: agents are captured, attached cards come too, and what a
 *     card adds to a secure is added. They are not a choice.
 *   - **Rival agents returned** go to their own players' supplies, and nobody captures them.
 *   - **A card to bury** is one of the player's own that is not protected, of their choice. With
 *     none, they bury nothing.
 *   - **A Guildmasters steals from a Rival**, and what stops any other steal stops it: a protected
 *     card, Sworn Guardians, Keeper's Solidarity and Honor Guard. Sworn Guardians stolen is buried.
 *   - **It works on every way to declare** its ambition, the Conspirator's with no marker too, and
 *     not on an ambition declared in its place (Edenguard, Blightkin). Guild Overseers does not
 *     limit it, as it is no action.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  FUEL_GUILDMASTERS,
  Location,
  MATERIAL_GUILDMASTERS,
  PSIONIC_GUILDMASTERS,
  RELIC_GUILDMASTERS,
  SWORN_GUARDIANS,
  WEAPONS_GUILDMASTERS,
  canSecure,
  contentsOf,
  courtCard,
  courtSlots,
  guildCardKept,
  hasGuild,
  heldCard,
  isProtected,
  move,
  parseFigureId,
  rulesOf,
  securedCards,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { campaignState, justDeclared } from './state.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const isGuild = (id: string): boolean => courtCard(id).kind === 'guild'

const nameOf = (id: string): string => courtCard(id).name

// --- Guild Fair ----------------------------------------------------------------------------------

/** A Guild card a player can secure as the Fair begins. */
interface FairSecure {
  readonly faction: FactionId
  readonly slot: number
  readonly card: string
}

/** Each Guild card in a slot of the Court, left to right. */
const guildsInRow = (state: GameState): readonly { readonly slot: number; readonly card: string }[] =>
  courtSlots(state.factions.length).flatMap((slot) => {
    const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
    return card !== undefined && isGuild(card) ? [{ slot, card }] : []
  })

const fairSecures = (state: GameState, factions: readonly FactionId[]): readonly FairSecure[] =>
  factions.flatMap((faction) =>
    guildsInRow(state)
      .filter(({ slot }) => canSecure(state, faction, slot))
      .map((at) => ({ faction, ...at })),
  )

const Fair = (secures: readonly FairSecure[], then: Action): Action => ({ type: 'campaign/guild-fair', secures, then })

/** The secures, one after another, each through the same action as a player's own. */
function performFair(state: GameState, action: Action): RuleResult {
  const [next, ...rest] = action['secures'] as readonly FairSecure[]
  const then = action['then'] as Action
  if (next === undefined) return { state, continue: C.then(then) }
  const { faction, slot, card } = next
  // What an earlier one led to may have moved the agents, or taken the card.
  if (!guildsInRow(state).some((g) => g.slot === slot && g.card === card) || !canSecure(state, faction, slot)) {
    return {
      state: said(state, `Guild Fair: ${faction} can no longer secure ${nameOf(card)}`),
      continue: C.then(Fair(rest, then)),
    }
  }
  return { state, continue: C.then({ type: 'action/secure', faction, slot, then: Fair(rest, then) }) }
}

/** "Players secure all Guild cards they currently can." `then` buries the card. */
export function fairCrisis(state: GameState, then: Action): RuleResult {
  const secures = fairSecures(state, state.initiativeOrder)
  const told = secures.length === 0 ? 'nobody can secure a Guild card' : 'players secure every Guild card they can'
  return { state: said(state, `Guild Fair: ${told}`), continue: C.then(Fair(secures, then)) }
}

/** Secured: Rival agents home from the Guild cards in the Court, and then all the securer can. */
export function fairSecured(state: GameState, faction: FactionId, then: Action): RuleResult {
  let { figures } = state
  let returned = 0
  for (const { slot } of guildsInRow(state)) {
    for (const id of contentsOf(state.figures, Location.court(slot))) {
      const owner = parseFigureId(id).color
      if (owner === faction) continue
      figures = move(figures, id, Location.reserve(owner))
      returned += 1
    }
  }
  const cleared = returned === 0 ? state : { ...said(state, `Guild Fair: ${returned} Rival agent(s) on Guild cards went home`), figures }
  return { state: cleared, continue: C.then(Fair(fairSecures(cleared, [faction]), then)) }
}

// --- Guilds Withdraw -----------------------------------------------------------------------------

/** Each of `factions` in turn buries a Guild card, and then `then`. */
export const Withdraw = (factions: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/guilds-withdraw',
  factions,
  then,
})

/** "If a Hex or an Arrow was rolled, each player, in turn order, must bury 1 Guild card." */
export function withdrawCrisis(state: GameState, then: Action): RuleResult {
  const symbol = campaignState(state).lastEvent?.symbol
  if (symbol === undefined) throw new Error('Guilds Withdraw has no rolled symbol')
  if (symbol === 'Crescent') {
    return { state: said(state, 'Guilds Withdraw: a Crescent was rolled, so nobody buries a Guild card'), continue: C.then(then) }
  }
  return {
    state: said(state, `Guilds Withdraw: ${symbol === 'Hex' ? 'a Hex' : 'an Arrow'} was rolled, so each player buries a Guild card`),
    continue: C.then(Withdraw(state.initiativeOrder, then)),
  }
}

/** The Guild cards `faction` may bury. */
const buriable = (state: GameState, faction: FactionId): readonly string[] =>
  securedCards(state, faction).filter((id) => isGuild(id) && !isProtected(id))

function performWithdraw(state: GameState, action: Action): RuleResult {
  const [faction, ...rest] = action['factions'] as readonly FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }
  const open = buriable(state, faction)
  if (open.length === 0) {
    const kept = securedCards(state, faction).some(isGuild) ? 'only protected Guild cards' : 'no Guild card'
    return { state: said(state, `Guilds Withdraw: ${faction} has ${kept}, and buries none`), continue: C.then(Withdraw(rest, then)) }
  }
  const options = open.map((card) => ({
    type: 'campaign/withdraw-bury',
    faction,
    card,
    factions: rest,
    then,
    label: `Bury ${nameOf(card)}`,
  }))
  if (options.length === 1) return performWithdrawBury(state, options[0]!)
  return { state, continue: C.ask(faction, options, 'Guilds Withdraw: bury 1 of your Guild cards') }
}

function performWithdrawBury(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  if (!buriable(state, faction).includes(card)) throw new Error(`${faction} has no ${card} to bury`)
  return {
    state: {
      ...said(state, `Guilds Withdraw: ${faction} buried ${nameOf(card)}`),
      courtCards: move(state.courtCards, card, CourtPile.deck()),
    },
    continue: C.then(Withdraw(action['factions'] as readonly FactionId[], action['then'] as Action)),
  }
}

// --- the Guildmasters ----------------------------------------------------------------------------

/** A Guildmasters: its card, the suit it steals, and the ambition it answers. */
interface Guildmasters {
  readonly id: string
  readonly suit: Resource
  readonly ambition: Ambition
}

/** The five, as they are numbered. */
export const GUILDMASTERS: readonly Guildmasters[] = [
  { id: MATERIAL_GUILDMASTERS, suit: 'Material', ambition: 'Tycoon' },
  { id: FUEL_GUILDMASTERS, suit: 'Fuel', ambition: 'Tycoon' },
  { id: WEAPONS_GUILDMASTERS, suit: 'Weapon', ambition: 'Warlord' },
  { id: RELIC_GUILDMASTERS, suit: 'Relic', ambition: 'Keeper' },
  { id: PSIONIC_GUILDMASTERS, suit: 'Psionic', ambition: 'Empath' },
]

const guildmasters = (card: string): Guildmasters => {
  const found = GUILDMASTERS.find((g) => g.id === card)
  if (found === undefined) throw new Error(`${card} is not a Guildmasters`)
  return found
}

/**
 * For the `afterDeclare` hook: a step for each Guildmasters `faction` holds that answers the
 * ambition just declared, or undefined for none.
 */
export function guildmastersOnDeclare(state: GameState, faction: FactionId, then: Action): Action | undefined {
  const ambition = justDeclared(state)
  const held = GUILDMASTERS.filter((g) => g.ambition === ambition && hasGuild(state, faction, g.id))
  if (held.length === 0) return undefined
  return held.reduceRight<Action>((after, { id }) => ({ type: 'campaign/guildmasters', faction, card: id, then: after }), then)
}

/** The Guild cards of `suit` that `faction` may steal, and whose they are. */
export function stealableGuilds(
  state: GameState,
  faction: FactionId,
  suit: Resource,
): readonly { readonly rival: FactionId; readonly card: string }[] {
  return state.factions
    .filter((rival) => rival !== faction)
    .flatMap((rival) => {
      const guardians = heldCard(state, rival, SWORN_GUARDIANS)
      return (guardians === undefined ? securedCards(state, rival) : [guardians])
        .filter((id) => isGuild(id) && courtCard(id).suit === suit && !isProtected(id) && !guildCardKept(state, rival, id))
        .map((card) => ({ rival, card }))
    })
}

function performGuildmasters(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { id, suit } = guildmasters(action['card'] as string)
  const then = action['then'] as Action
  const open = hasGuild(state, faction, id) ? stealableGuilds(state, faction, suit) : []
  if (open.length === 0) return { state, continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...open.map(({ rival, card }) => ({
          type: 'campaign/guildmasters-steal',
          faction,
          card: id,
          from: rival,
          stolen: card,
          then,
          label: `Steal ${nameOf(card)} from ${rival}`,
        })),
        { type: 'action/skip', faction, then, label: 'Steal nothing' },
      ],
      `${nameOf(id)}: you may steal a ${suit} Guild card`,
    ),
  }
}

function performSteal(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { id, suit } = guildmasters(action['card'] as string)
  const from = action['from'] as FactionId
  const stolen = action['stolen'] as string
  if (!hasGuild(state, faction, id)) throw new Error(`${faction} does not hold ${nameOf(id)}`)
  if (!stealableGuilds(state, faction, suit).some((s) => s.rival === from && s.card === stolen)) {
    throw new Error(`${faction} may not steal ${stolen} from ${from}`)
  }
  // "If this card is stolen, bury it."
  const buried = rulesOf(stolen) === SWORN_GUARDIANS
  return {
    state: {
      ...said(state, `${faction} stole ${nameOf(stolen)} from ${from} (${nameOf(id)})${buried ? ', and it was buried' : ''}`),
      courtCards: move(state.courtCards, stolen, buried ? CourtPile.deck() : CourtPile.secured(faction)),
    },
    continue: C.then(action['then'] as Action),
  }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/guild-fair':
      return performFair(state, action)
    case 'campaign/guilds-withdraw':
      return performWithdraw(state, action)
    case 'campaign/withdraw-bury':
      return performWithdrawBury(state, action)
    case 'campaign/guildmasters':
      return performGuildmasters(state, action)
    case 'campaign/guildmasters-steal':
      return performSteal(state, action)
    default:
      return undefined
  }
}
