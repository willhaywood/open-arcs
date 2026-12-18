/**
 * The Advocate (Fate 4, Act I): the Guilds' champion, who keeps their cards in play.
 *
 *   - **Setup** (objective card, setup side): gain Guild Investigators and Guild Overseers.
 *   - **Objective**: the marker starts at 18 at any count of players, and moves only while the
 *     Advocate has Guild Overseers. Prove Yourself to the Overseers: 3 each time they use the
 *     Prelude action of a Guild card that discards itself. Keep the Guilds in Power: 2 each time
 *     they take the Recover action of their Guild Investigators.
 *   - **Guild Investigators** (Guild, Psionic, protected): "Recover (Move)". Attach the topmost
 *     Guild card of the Court discard pile to a Court card with no agents.
 *   - **Guild Overseers** (Guild, Relic, protected): its holder uses the actions on Guild cards
 *     only while in first or second place for a declared ambition. Its When Secured is for Act II,
 *     and the setup card says not to resolve it now.
 *
 * Where the rules come from beyond the cards: attaching (campaign rulebook p27), the Council as a
 * card to attach to (p14), and the official card library's two rulings on Guild Overseers, that
 * its limit is on Prelude actions and new actions only, and that second place in an ambition
 * worth 0 Power is still second place. A fan reference's ruling that Recover cannot be taken
 * with no card to attach to is the alternative's availability (`recoverSlots`).
 *
 * The Resolution card is `ADVOCATE_ACT_ONE.resolve`. It, and the Power a failure costs, are
 * resolved when the act ends (`resolution.ts`).
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  GUILD_INVESTIGATORS,
  GUILD_OVERSEERS,
  LATTICE_SPIES,
  cancelOr,
  contentsOf,
  courtCard,
  hasGuild,
  heldCard,
  move,
  place,
  placesInDeclared,
  recoverSlots,
  register,
  securedCards,
  topDiscardedGuild,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts: the clock on the objective card, the same at any count. */
export const ADVOCATE_OBJECTIVE: Readonly<Record<number, number>> = { 2: 18, 3: 18, 4: 18 }

/** "Advance 3 each time you use the Prelude action of a Guild card that discards itself." */
export const FOR_A_PRELUDE = 3

/** "Advance 2 each time you take the Recover action of your Guild Investigators." */
export const FOR_A_RECOVER = 2

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Setup step 2C for the Advocate: its two cards. */
export function setUpAdvocate(state: GameState, faction: FactionId): GameState {
  const start = ADVOCATE_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Advocate has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Advocate: Prove Yourself to the Overseers`,
      `${faction} gained Guild Investigators and Guild Overseers`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [GUILD_INVESTIGATORS, GUILD_OVERSEERS], CourtPile.secured(faction)),
  }
  return withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
}

/** The Liaison cards, by the suit each matches, as they are numbered. The card names Weapon's "Weapons". */
const LIAISONS: readonly { readonly suit: Resource; readonly id: string; readonly name: string }[] = [
  { suit: 'Material', id: 'f04-05', name: 'Material Liaisons' },
  { suit: 'Fuel', id: 'f04-06', name: 'Fuel Liaisons' },
  { suit: 'Weapon', id: 'f04-07', name: 'Weapons Liaisons' },
  { suit: 'Relic', id: 'f04-08', name: 'Relic Liaisons' },
  { suit: 'Psionic', id: 'f04-09', name: 'Psionic Liaisons' },
]

/**
 * The Advocate in Act I: its setup and its Resolution card (`f04-04`). Its objective moves as it
 * uses its Guild cards (below).
 */
export const ADVOCATE_ACT_ONE: FateAct = {
  setUp: (state, faction, then) => ({ state: setUpAdvocate(state, faction), continue: C.then(then) }),
  resolve: (state, faction, completed) => {
    if (completed) {
      return [
        {
          kind: 'to-court-deck',
          cards: [GUILD_OVERSEERS, ...LIAISONS.map((l) => l.id), 'f04-10'],
          named: 'Guild Overseers, the 5 Liaisons and Diplomatic Fiasco',
        },
        { kind: 'scrap', cards: ['f04-11'], named: 'Guild Struggle' },
      ]
    }
    // A suit counts where the Advocate holds more of its Guild cards than each rival does. The
    // first step has already put Guild Overseers back in the Court deck, so it is not counted.
    const count = (f: FactionId, suit: Resource): number =>
      securedCards(state, f).filter((id) => id !== GUILD_OVERSEERS && courtCard(id).suit === suit).length
    const rivals = state.factions.filter((f) => f !== faction)
    const added = LIAISONS.filter(({ suit }) => rivals.every((r) => count(faction, suit) > count(r, suit)))
    const scrapped = LIAISONS.filter((l) => !added.includes(l))
    const names = (liaisons: typeof LIAISONS): string => list(liaisons.map((l) => l.name))
    return [
      { kind: 'to-court-deck', cards: [GUILD_OVERSEERS], named: 'Guild Overseers' },
      {
        kind: 'custom',
        text:
          added.length === 0
            ? 'scrap the 5 Liaisons, holding the most Guild cards of no suit'
            : `add ${names(added)} to the Court deck${scrapped.length === 0 ? '' : ` and scrap ${names(scrapped)}`}`,
        cards: LIAISONS.map((l) => l.id),
      },
      { kind: 'scrap', cards: ['f04-10'], named: 'Diplomatic Fiasco' },
      { kind: 'to-court-deck', cards: ['f04-11'], named: 'Guild Struggle' },
    ]
  },
}

/** Whether `faction` plays the Advocate and still has Guild Overseers, so that its objective moves. */
export function advocateMoves(state: GameState, faction: FactionId): boolean {
  return campaignState(state).fates[faction] === 'advocate' && hasGuild(state, faction, GUILD_OVERSEERS)
}

// --- Guild Overseers -----------------------------------------------------------------------------

/**
 * "To use actions on Guild cards, you must be in first or second place for a declared ambition."
 * Undefined for anyone not holding the card, which leaves them to the base rule.
 */
export function overseersAllow(state: GameState, faction: FactionId): boolean | undefined {
  return hasGuild(state, faction, GUILD_OVERSEERS) ? placesInDeclared(state, faction) : undefined
}

/**
 * The Guild card a Prelude action would pay with: the card on a Guild card's Prelude action, and
 * Lattice Spies for its seize, which discards the card in the Prelude where the base rules ask
 * about seizing. Undefined for any other action.
 */
function preludeCard(state: GameState, action: Action): string | undefined {
  if (action.type === 'turn/lattice-seize') return heldCard(state, action['faction'] as FactionId, LATTICE_SPIES)
  return action.type === 'turn/prelude-guild' ? (action['card'] as string) : undefined
}

/**
 * Whether a Guild card's Prelude action discarded its card: held before, in the Court discard
 * after. Read from what happened rather than from the action, since Relic Fence's never pays with
 * the card and Silver-Tongues' and the Cartel's do not when the rival's resource is gone
 * (`rules/turn.ts`).
 */
export function discardedItself(before: GameState, after: GameState, action: Action): boolean {
  const card = preludeCard(before, action)
  if (card === undefined) return false
  const faction = action['faction'] as FactionId
  return (
    contentsOf(before.courtCards, CourtPile.secured(faction)).includes(card) &&
    contentsOf(after.courtCards, CourtPile.discard()).includes(card)
  )
}

// --- Guild Investigators: Recover ----------------------------------------------------------------

/** True when `action` takes Guild Investigators' Recover in place of a Move. */
export function takesRecover(action: Action): boolean {
  return action.type === 'action/guild-alt' && action['alt'] === 'recover'
}

/** "Attach the topmost Guild card from the Court discard pile to a card in the Court with no agents." */
export function recoverAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const card = topDiscardedGuild(state)
  if (card === undefined) throw new Error('there is no Guild card in the Court discard pile')
  const name = courtCard(card).name
  const options: Action[] = recoverSlots(state).map((slot) => {
    const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
    return { type: 'campaign/recover', faction, slot, then, label: `Attach ${name} to ${courtCard(host).name}` }
  })
  return C.ask(
    faction,
    [...options, cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })],
    `Recover: attach ${name} to a Court card with no agents`,
  )
}

export function performRecover(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const card = topDiscardedGuild(state)
  if (card === undefined) throw new Error('there is no Guild card in the Court discard pile')
  if (!recoverSlots(state).includes(slot)) throw new Error(`a card cannot be attached in court slot ${slot}`)
  const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
  const pile = CourtPile.attached(slot)
  const courtCards = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return {
    state: {
      ...said(state, `${faction} recovered ${courtCard(card).name} and attached it to ${courtCard(host).name}`),
      courtCards: move(courtCards, card, pile),
    },
    continue: C.then(action['then'] as Action),
  }
}
