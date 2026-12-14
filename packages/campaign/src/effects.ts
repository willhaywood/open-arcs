/**
 * What a Resolution card does, as data (docs/24 section 6).
 *
 * A Resolution card is a short list of moves: cards into the Court deck, out of the game or into
 * the player's hands, cards set aside for a later Resolution card, and laws and edicts in or out
 * of the rules booklet. Each fate's `resolve` (`fate-acts.ts`) returns them, worked out from the
 * table as the act ends, and the Intermission logs what each says.
 *
 * Nothing applies them yet. Most of the cards they name are carried into the next act, and those
 * are not built: until every card one side of a Resolution card names has rules, that side moves
 * nothing (docs/24 section 6).
 *
 * `named` is how the card names what it moves, in this project's words ("the 2 Lesser Regents"),
 * so the log reads as the card does. The card ids are what a rule would move. The cards' text
 * stays the rule.
 */

import type { Act } from './state.js'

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

const ROMAN: Readonly<Record<Act, string>> = { 1: 'I', 2: 'II', 3: 'III' }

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
      return `set ${effect.named} aside for the ${fate}'s Act ${ROMAN[effect.forAct]} Resolution card`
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
