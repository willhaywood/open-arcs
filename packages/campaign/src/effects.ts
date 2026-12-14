/**
 * What a Resolution card does, as data (docs/24 section 6).
 *
 * A Resolution card is a short list of moves: cards into the Court deck, out of the game or into
 * the player's hands, cards set aside for a later Resolution card, and laws and edicts in or out
 * of the rules booklet. Each fate's `resolve` (`fate-acts.ts`) returns them, worked out from the
 * table as the act ends, and the Intermission logs what each says.
 *
 * `applyEffects` applies one side of a card whole or not at all. Most of the cards they name are
 * carried into the next act, and those are not built: until every card one side of a Resolution
 * card names has rules, that side moves nothing and is logged as not applied yet (docs/24 section
 * 6). No side of an Act I card is ready, so none moves anything yet.
 *
 * `named` is how the card names what it moves, in this project's words ("the 2 Lesser Regents"),
 * so the log reads as the card does. The card ids are what a rule would move. The cards' text
 * stays the rule.
 */

import { CourtPile, courtCard, move, place, register } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'

import { ACT_NAME } from './state.js'
import type { Act } from './state.js'

/** The Court cards scrapped from the game, in the Court cards' tracker. */
export const COURT_SCRAP = 'campaign:court-scrap'

export type Effect =
  /** Cards into the Court deck. */
  | { readonly kind: 'to-court-deck'; readonly cards: readonly string[]; readonly named: string }
  /** Cards out of the game. */
  | { readonly kind: 'scrap'; readonly cards: readonly string[]; readonly named: string }
  /** A card into the player's hands. */
  | { readonly kind: 'gain'; readonly card: string; readonly named: string }
  /** Cards set aside until the fate's Resolution card for a later act, which says what becomes of them. */
  | { readonly kind: 'set-aside'; readonly cards: readonly string[]; readonly named: string; readonly forAct: Act }
  /** A law or an edict, by its card, into the rules booklet or out of it. */
  | { readonly kind: 'law' | 'edict'; readonly id: string; readonly on: boolean; readonly named: string }
  /**
   * A step that reads the table: which cards it moves depends on what is in play. `text` is what
   * it says, worked out as the act ends, and `cards` the cards it needs rules for.
   */
  | { readonly kind: 'custom'; readonly text: string; readonly cards: readonly string[] }

/** What an effect does, as the log and the screen between acts say it. `fate` is the fate's name. */
export function describeEffect(effect: Effect, fate: string): string {
  switch (effect.kind) {
    case 'to-court-deck':
      return `add ${effect.named} to the Court deck`
    case 'scrap':
      return `scrap ${effect.named}`
    case 'gain':
      return `gain ${effect.named}`
    case 'set-aside':
      return `set ${effect.named} aside for the ${fate}'s Act ${ACT_NAME[effect.forAct]} Resolution card`
    case 'law':
    case 'edict':
      return effect.on
        ? `add the ${effect.named} ${effect.kind} to the rules booklet`
        : `scrap the ${effect.named} ${effect.kind} from the rules booklet`
    case 'custom':
      return effect.text
  }
}

/** "a, b and c". */
export function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** Whether a card has rules: it is in the campaign's card table, which every Court rule reads. */
function hasRules(card: string): boolean {
  try {
    courtCard(card)
    return true
  } catch {
    return false
  }
}

/**
 * Whether a side of a Resolution card can be applied: every card it names has rules, and every
 * effect is a move of cards. A law, an edict, a set-aside or a step that reads the table has no
 * rule to apply it by yet, so a side with one is not ready, whatever cards it names.
 */
export function ready(effects: readonly Effect[]): boolean {
  return effects.every((e) => {
    switch (e.kind) {
      case 'to-court-deck':
      case 'scrap':
        return e.cards.every(hasRules)
      case 'gain':
        return hasRules(e.card)
      case 'set-aside':
      case 'law':
      case 'edict':
      case 'custom':
        return false
    }
  })
}

/** A card moved to a Court pile, from wherever it is, or out of the box if it was never dealt. */
function moveCard(courtCards: GameState['courtCards'], card: string, to: string): GameState['courtCards'] {
  const held = courtCards.contents.has(to) ? courtCards : register(courtCards, to)
  return held.at.has(card) ? move(held, card, to) : place(held, [card], to)
}

/**
 * One side of a player's Resolution card, applied whole, or not at all if it is not `ready`. The
 * Intermission shuffles the Court deck when the next act is set up, so a card added to it goes on
 * top for now.
 */
export function applyEffects(
  state: GameState,
  faction: FactionId,
  effects: readonly Effect[],
): { state: GameState; applied: boolean } {
  if (!ready(effects)) {
    return { state: { ...state, log: [...state.log, `${faction}'s Resolution: not applied yet, as its cards are not built`] }, applied: false }
  }
  let courtCards = state.courtCards
  for (const e of effects) {
    if (e.kind === 'to-court-deck') for (const card of e.cards) courtCards = moveCard(courtCards, card, CourtPile.deck())
    else if (e.kind === 'scrap') for (const card of e.cards) courtCards = moveCard(courtCards, card, COURT_SCRAP)
    else if (e.kind === 'gain') courtCards = moveCard(courtCards, e.card, CourtPile.secured(faction))
  }
  return { state: { ...state, courtCards }, applied: true }
}
