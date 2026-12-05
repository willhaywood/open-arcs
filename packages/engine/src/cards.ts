/**
 * The action deck. Transcribed from haunt-roll-fail/arcs/game.scala:229-320.
 *
 * 28 cards: four suits x strengths 1-7, each with a fixed pip count (the number of
 * actions the card grants). At three players the strength-1 and strength-7 cards are
 * removed, leaving 20. See docs/06-turn-structure.md.
 */

import type { EntityId } from './tracker.js'

export const SUITS = ['Administration', 'Aggression', 'Construction', 'Mobilization'] as const
/** The four suits of the action deck. */
export type DeckSuit = (typeof SUITS)[number]

/**
 * The two sides a Faithful action card is played on (the campaign's Faithful Cards law): "place
 * the card on either its Zeal or Wisdom side". No base card has them; a mode deals the cards.
 */
export const FAITHFUL_SIDES = ['Zeal', 'Wisdom'] as const
export type FaithfulSide = (typeof FAITHFUL_SIDES)[number]

/** The suit a card is played as: its own for a deck card, a side for a Faithful card. */
export type Suit = DeckSuit | FaithfulSide

/**
 * The seven standard actions a pip can buy. Which are available depends on the played
 * card's suit — see SUIT_ACTIONS.
 */
export const STANDARD_ACTIONS = [
  'Tax',
  'Build',
  'Repair',
  'Move',
  'Influence',
  'Secure',
  'Battle',
] as const
export type StandardAction = (typeof STANDARD_ACTIONS)[number]

/**
 * Suit -> the actions its pips may buy. Verified against game-common.scala:2082-2111. Zeal and
 * Wisdom are the Faithful card's sides, as printed on it.
 */
export const SUIT_ACTIONS: Readonly<Record<Suit, readonly StandardAction[]>> = {
  Construction: ['Build', 'Repair'],
  Administration: ['Tax', 'Repair', 'Influence'],
  Mobilization: ['Move', 'Influence'],
  Aggression: ['Battle', 'Move', 'Secure'],
  Zeal: ['Move', 'Influence', 'Battle', 'Tax'],
  Wisdom: ['Build', 'Repair', 'Secure'],
}

export interface ActionCard {
  /** One of the deck's four suits, or 'Faithful' for a Faithful action card. */
  readonly suit: DeckSuit | 'Faithful'
  readonly strength: number
  readonly pips: number
}

export function cardId(card: ActionCard): EntityId {
  return `${card.suit}-${card.strength}`
}

function findCard(id: EntityId): ActionCard | undefined {
  const dash = id.lastIndexOf('-')
  if (dash === -1) return undefined
  const suit = id.slice(0, dash)
  const strength = Number(id.slice(dash + 1))
  return [...FULL_DECK, ...FAITHFUL_CARDS].find((c) => c.suit === suit && c.strength === strength)
}

export function parseCardId(id: EntityId): ActionCard {
  const card = findCard(id)
  if (card === undefined) throw new Error(`unknown card id: ${id}`)
  return card
}

/**
 * True for a card with a suit, a number and pips: one of the deck's four suits, or a Faithful
 * action card.
 *
 * A mode may shuffle other cards into the action deck (`RuleHooks.actionDeck`). Such a card has
 * no suit, strength or pips, so it cannot be led, used to surpass, copy or pivot, or discarded
 * to seize the initiative; the base rules pass over it and the mode gives it its own play. In a
 * base game every card is a suit card.
 */
export function isSuitCard(id: EntityId): boolean {
  return findCard(id) !== undefined
}

export function isFaithfulCard(id: EntityId): boolean {
  return findCard(id)?.suit === 'Faithful'
}

/**
 * The suits a card can be played as: its own, or a Faithful card's two sides. Leading, a
 * Surpass and a Pivot each play it as one of these.
 */
export function sidesOf(id: EntityId): readonly Suit[] {
  const card = parseCardId(id)
  return card.suit === 'Faithful' ? FAITHFUL_SIDES : [card.suit]
}

// game.scala:289-320. Pip counts are per card, not derivable from strength.
const PIPS: Readonly<Record<DeckSuit, readonly number[]>> = {
  //          str: 1  2  3  4  5  6  7
  Administration: [4, 4, 3, 3, 3, 2, 1],
  Aggression: [3, 3, 2, 2, 2, 2, 1],
  Construction: [4, 4, 3, 3, 2, 2, 1],
  Mobilization: [4, 4, 3, 3, 2, 2, 1],
}

export const FULL_DECK: readonly ActionCard[] = SUITS.flatMap((suit) =>
  [1, 2, 3, 4, 5, 6, 7].map((strength) => ({
    suit,
    strength,
    pips: PIPS[suit][strength - 1]!,
  })),
)

/**
 * The nine Faithful action cards of the campaign's Fate Set 8, numbered 1 to 9, the same pips on
 * both sides. No deck holds them: the Believer's setup stacks them, and they reach a hand only by
 * being secured from the Court.
 */
export const FAITHFUL_CARDS: readonly ActionCard[] = [
  [1, 4],
  [2, 4],
  [3, 3],
  [4, 3],
  [5, 3],
  [6, 2],
  [7, 2],
  [8, 1],
  [9, 1],
].map(([strength, pips]) => ({ suit: 'Faithful' as const, strength: strength!, pips: pips! }))

/**
 * The deck actually used, by player count. At three players the 1s and 7s are dropped
 * (game.scala:1330-1331). Four players use the full 28.
 */
export function deckFor(playerCount: number): readonly ActionCard[] {
  if (playerCount >= 4) return FULL_DECK
  return FULL_DECK.filter((c) => c.strength > 1 && c.strength < 7)
}

export const CHAPTER_HAND_SIZE = 6
