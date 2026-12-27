/**
 * The Caretaker kept for Act II: Librarians and Knowledge Set Free (docs/29 section 6).
 *
 *   - **Setup** (objective card `f05-12`, setup side): gain Librarians. Knowledge Set Free joins the
 *     Summit's actions, and one more Event card the action deck. The card's last step, waking every
 *     Sleeping Golem, is the Golems law's own and is done as the act is set up (`wakeAtSetup`).
 *   - **Objective**, 7, 8 or 9 at two, three or four players: 2 each time they secure a lore card, 1
 *     each time a rival gives them one in a Summit's Negotiations, and at the end of each chapter 1
 *     for each rival with fewer lore cards than they have.
 *   - **Librarians** (a Guild card, Relic, protected): once its holder has secured a card, they may
 *     draw 1 lore card from the lore deck and attach it to the card that refilled the Court. Its
 *     Crisis: its holder must attach Librarians to a Court card.
 *   - **Knowledge Set Free** (`f05-14`): two more Negotiation actions, for every player. Transfer
 *     Lore gives a lore card, and cannot be forced. Transfer Golem gives a Golem, and is forced for
 *     Favors equal to its raid cost. They are the Summit's to ask (`summit.ts`), and this file says
 *     when the card is in play.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 6 settles:
 *
 *   - **A lore card attached to a Court card is secured with it**, and so is worth 2, as is one a
 *     ransack takes. Until then it is nobody's, and nobody's count has it.
 *   - **Librarians needs both cards**: a lore card to draw, and one from the Court deck in the slot.
 *     With either missing nothing is offered. The Imperial Council's slot is not refilled, so
 *     securing the Council offers nothing.
 *   - **It must be in play as the card is secured** (the official FAQ), so securing Librarians itself
 *     offers nothing. Any holder has its power, the Caretaker or not.
 *   - **It is offered last**, after a Vox card's text and Guild Overseers' search, on the card that
 *     refilled the slot, wherever that card has gone in the Court. If it has left, nothing is.
 *   - **The card drawn is random**, and shown to nobody until it is attached.
 *   - **A gift the Caretaker gave first is worth nothing back**: "unless you gave them that same lore
 *     card during the same Summit".
 *
 * The Resolution card is `CARETAKER_ACT_TWO.resolve`. What Golem Worship, the card it adds with the
 * objective complete, does in Act III is `golem-worship.ts`'s.
 *
 * This file imports none of `laws.ts`, `events.ts`, `fates.ts`, `summit.ts` or `module.ts`: they
 * import it.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  LIBRARIANS,
  attachedCards,
  contentsOf,
  courtCard,
  hasGuild,
  move,
  pick,
  place,
  register,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, Tracker } from '@arcs/engine'

import { UNSTABLE_CARDS, loreDeck } from './caretaker.js'
import { COUNCIL_SLOT } from './court.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'
import type { SummitItem } from './state.js'
import { claimSlots } from './warden.js'

/** Knowledge Set Free, the Summit card. It is held with the laws a fate brought into force. */
export const KNOWLEDGE_SET_FREE = 'f05-14'

/**
 * The Event card the setup shuffles into the action deck (`f05-15`), the same as the others. It is in
 * the deck of every chapter from then on, at every count of players (`campaignDeck`, `events.ts`).
 */
export const CARETAKERS_EVENT = 'Event-4'

/** Where the objective marker starts, by the count of players. */
export const CARETAKER_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 7, 3: 8, 4: 9 }

/** "Advance 2 each time you secure a lore card." */
export const FOR_LORE_SECURED = 2

/** "Advance 1 each time a Rival gives you a lore card", in the Negotiations. */
export const FOR_LORE_GIVEN = 1

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Whether `faction` plays the Caretaker in Act II, so that this file's objective is theirs. */
const caretakerOfActTwo = (state: GameState, faction: FactionId): boolean =>
  state.act === 2 && campaignState(state).fates[faction] === 'caretaker'

/** Whether a Summit may move lore cards and Golems, by Knowledge Set Free. */
export const knowledgeFreed = (state: Pick<GameState, 'ext'>): boolean => lawInForce(state, KNOWLEDGE_SET_FREE)

const loreCount = (state: GameState, faction: FactionId): number => (state.lores[faction] ?? []).length

// --- the act ---------------------------------------------------------------------------------------

function setUpCaretaker(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = CARETAKER_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Caretaker has no Act II objective for ${state.factions.length} players`)
  const { laws, objectives } = campaignState(state)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Caretaker: Collect the Galaxy's Knowledge`,
      `${faction} gained Librarians`,
      'Knowledge Set Free is in play: a Summit may move lore cards and Golems',
      'One more Event card is in the action deck from now on',
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [LIBRARIANS], CourtPile.secured(faction)),
    // The act's first chapter shuffles the deck.
    cards: place(state.cards, [CARETAKERS_EVENT], CardLocation.deck()),
  }
  return {
    state: withCampaignState(next, {
      laws: [...(laws ?? []), KNOWLEDGE_SET_FREE],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

const GOLEM_WORSHIP = ['f05-17', 'f05-18', 'f05-19']

/** The Caretaker in Act II: its setup, what a chapter's end is worth, and its Resolution card (`f05-16`). */
export const CARETAKER_ACT_TWO: FateAct = {
  setUp: setUpCaretaker,
  onChapterEnd: (state, faction) => {
    const mine = loreCount(state, faction)
    const behind = state.factions.filter((f) => f !== faction && loreCount(state, f) < mine).length
    if (behind === 0) return undefined
    return { by: behind, why: `${behind} rival${behind === 1 ? '' : 's'} with fewer lore cards` }
  },
  resolve: (state, _faction, completed) => {
    if (completed) return [{ kind: 'to-court-deck', cards: GOLEM_WORSHIP, named: 'the 3 Golem Worship cards' }]
    const discarded = contentsOf(state.courtCards, CourtPile.discard()).filter((id) => UNSTABLE_CARDS.includes(id))
    return [
      { kind: 'scrap', cards: GOLEM_WORSHIP, named: 'the 3 Golem Worship cards' },
      { kind: 'to-court-deck', cards: discarded, named: 'every Unstable card in the Court discard pile' },
    ]
  },
}

// --- the objective: lore secured, and lore given ------------------------------------------------------

/** The lore cards a secure or a ransack of a court slot takes: its card, and any attached to it. */
function loreIn(state: GameState, slot: number): number {
  const top = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
  const cards = [...(top === undefined ? [] : [top]), ...attachedCards(state, slot)]
  return cards.filter((id) => courtCard(id).kind === 'lore').length
}

/**
 * A lore card given in the Negotiations, to the Caretaker by a rival. `returned` is one the
 * Caretaker had given that rival earlier in the same Summit, which is worth nothing.
 */
export function loreGiftAdvance(state: GameState, item: SummitItem, returned: boolean): number {
  return item.kind === 'lore' && !returned && caretakerOfActTwo(state, item.to) ? FOR_LORE_GIVEN : 0
}

// --- Librarians: after a secure -----------------------------------------------------------------------

/**
 * A secure or a ransack (`module.ts`), as `take` resolves it, with what this file adds: the
 * Caretaker's objective for the lore it took, and Librarians' offer to its taker once everything
 * else it leads to is done.
 */
export function withLibrarians(
  state: GameState,
  action: Action,
  take: (state: GameState, action: Action) => RuleResult,
  advance: Advance,
): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  // The slot is refilled from the top of the Court deck, by the base rules and this mode's own.
  const refill = slot === COUNCIL_SLOT ? undefined : contentsOf(state.courtCards, CourtPile.deck())[0]
  const offers = refill !== undefined && hasGuild(state, faction, LIBRARIANS)
  const result = take(
    state,
    offers ? { ...action, then: { type: 'campaign/librarians', faction, card: refill, then: action['then'] } } : action,
  )
  const lore = loreIn(state, slot)
  if (lore === 0 || !caretakerOfActTwo(state, faction)) return result
  const why = lore === 1 ? 'securing a lore card' : `securing ${lore} lore cards`
  return { ...result, state: advance(result.state, faction, FOR_LORE_SECURED * lore, why) }
}

/**
 * Librarians' offer, where `then` is one, for the card that did refill the Court: the Conspirator's
 * own, or one from a deck shuffled since (`conspirator.ts`). With no card there is no offer.
 */
export function refilledWith(then: Action, card: string | undefined): Action {
  if (then.type !== 'campaign/librarians') return then
  return card === undefined ? (then['then'] as Action) : { ...then, card }
}

/** The court slot `card` is in now, or undefined where it has left the row. */
const slotOf = (state: GameState, card: string): number | undefined =>
  claimSlots(state, true).find((n) => contentsOf(state.courtCards, CourtPile.slot(n))[0] === card)

/** "You may draw 1 lore card from the lore deck and attach it to the card that refilled the Court." */
function performLibrarians(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const then = action['then'] as Action
  const slot = slotOf(state, card)
  if (slot === undefined || loreDeck(state).length === 0) return { state, continue: C.then(then) }
  const { name } = courtCard(card)
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/librarians-draw', faction, slot, then, label: `Draw a lore card, and attach it to ${name}` },
        { type: 'action/skip', faction, then, label: 'Draw nothing' },
      ],
      `Librarians: you may draw a lore card and attach it to ${name}, which refilled the Court`,
    ),
  }
}

/** A card attached to the one in court slot `slot`, from another Court pile or from outside the Court. */
function attach(courtCards: Tracker, slot: number, card: string): Tracker {
  const pile = CourtPile.attached(slot)
  const piled = courtCards.contents.has(pile) ? courtCards : register(courtCards, pile)
  return piled.at.has(card) ? move(piled, card, pile) : place(piled, [card], pile)
}

const hostName = (state: GameState, slot: number): string => {
  const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
  if (host === undefined) throw new Error(`no card in court slot ${slot} to attach to`)
  return courtCard(host).name
}

function performDraw(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const deck = loreDeck(state)
  if (deck.length === 0) throw new Error('the lore deck has no card to draw')
  const host = hostName(state, slot)
  const [lore, rng] = pick(state.rng, deck)
  return {
    state: {
      ...said(state, `${faction} drew ${courtCard(lore).name} from the lore deck and attached it to ${host} (Librarians)`),
      courtCards: attach(state.courtCards, slot, lore),
      rng,
    },
    continue: C.then(action['then'] as Action),
  }
}

// --- Librarians: its Crisis ------------------------------------------------------------------------------

/**
 * "The player holding this card must attach it to a card in the Court." Which one is theirs to say:
 * any with none attached, the Imperial Council among them, and where every card has one, any at all
 * (campaign rulebook p27), as Claims of Nobility's Crisis reads it (`claimSlots`).
 */
export function librariansCrisis(state: GameState, holder: FactionId, then: Action): RuleResult {
  const slots = claimSlots(state, true)
  if (slots.length === 0) {
    return { state: said(state, 'Librarians: a crisis, and no card is in the Court to attach it to'), continue: C.then(then) }
  }
  return {
    state: said(state, `Librarians: a crisis, and ${holder} must attach it to a Court card`),
    continue: C.ask(
      holder,
      slots.map((slot) => ({
        type: 'campaign/librarians-attach',
        faction: holder,
        slot,
        then,
        label: `Attach Librarians to ${hostName(state, slot)}`,
      })),
      'Librarians, its Crisis: you must attach it to a Court card',
    ),
  }
}

function performAttach(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  if (!hasGuild(state, faction, LIBRARIANS)) throw new Error(`${faction} does not have Librarians`)
  if (!claimSlots(state, true).includes(slot)) throw new Error(`a card cannot be attached in court slot ${slot}`)
  return {
    state: {
      ...said(state, `${faction} attached Librarians to ${hostName(state, slot)}`),
      courtCards: attach(state.courtCards, slot, LIBRARIANS),
    },
    continue: C.then(action['then'] as Action),
  }
}

/** Librarians' own actions: the offer after a secure, the draw, and its Crisis. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/librarians':
      return performLibrarians(state, action)
    case 'campaign/librarians-draw':
      return performDraw(state, action)
    case 'campaign/librarians-attach':
      return performAttach(state, action)
    default:
      return undefined
  }
}
