/**
 * What a Resolution card does, as data (docs/24 section 6, docs/27 section 2.2).
 *
 * A Resolution card is a short list of moves: cards into the Court deck, out of the game or into
 * the player's hands, cards set aside for a later Resolution card, and laws and edicts in or out
 * of the rules booklet. Each fate's `resolve` (`fate-acts.ts`) returns them, worked out from the
 * table as the act ends, and the Intermission logs what each says.
 *
 * A side is applied whole, and only from the rules version that built the cards it names
 * (`resolutionApplies`, `resolution.ts`). Until then it is logged and moves nothing.
 *
 * `named` is how the card names what it moves, in this project's words ("the 2 Lesser Regents"),
 * so the log reads as the card does. The card ids are what a rule would move. The cards' text
 * stays the rule.
 */

import { CourtPile, contentsOf, findLore, locationOf, move, place, register } from '@arcs/engine'
import type { FactionId, GameState, Tracker } from '@arcs/engine'

import { LORE_TAKEN } from './court.js'
import { ACT_NAME, campaignState, withCampaignState } from './state.js'
import type { Act, FateId } from './state.js'

/** The Court cards scrapped from the game, in the Court cards' tracker. */
export const COURT_SCRAP = 'campaign:court-scrap'

/**
 * The cards a fate's Resolution card set aside for its next Resolution card, in the Court cards'
 * tracker. Only that card reads them, and it is reached only by a player who keeps the fate: one
 * who takes another scraps them with the rest of the Fate Set (`choose-fate.ts`).
 */
export const SET_ASIDE = (fate: FateId): string => `campaign:set-aside:${fate}`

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
   * it says, worked out as the act ends, `cards` the cards it can put into play, and `apply` what
   * it does. A step whose `apply` is not written yet cannot be applied.
   */
  | {
      readonly kind: 'custom'
      readonly text: string
      readonly cards: readonly string[]
      readonly apply?: (state: GameState) => GameState
    }
  /**
   * A step that changes nothing the rules read: a card scrapped whose ability already ends with
   * its fate (Spreading the Faith, Partisan Seizing). It is logged, and needs no rules.
   */
  | { readonly kind: 'record'; readonly text: string }

/** `card` placed on top of a pile, wherever it was or wasn't. */
export function onTop(tracker: Tracker, card: string, pile: string): Tracker {
  const there = locationOf(tracker, card) === undefined ? place(tracker, [card], pile) : move(tracker, card, pile)
  const contents = new Map(there.contents)
  contents.set(pile, [card, ...contentsOf(there, pile).filter((c) => c !== card)])
  return { ...there, contents }
}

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
    case 'record':
      return effect.text
  }
}

/** "a, b and c". */
export function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** A card moved to a Court pile, from wherever it is, or out of the box if it was never dealt. */
function moveCard(courtCards: GameState['courtCards'], card: string, to: string): GameState['courtCards'] {
  const held = courtCards.contents.has(to) ? courtCards : register(courtCards, to)
  return held.at.has(card) ? move(held, card, to) : place(held, [card], to)
}

/**
 * A card scrapped: out of the game, and out of the hands of whoever holds it as lore (the
 * Caretaker's Golem Beacon), or they would keep what it does.
 */
function scrap(state: GameState, card: string): GameState {
  const courtCards = moveCard(state.courtCards, card, COURT_SCRAP)
  if (!Object.values(state.lores).some((held) => held?.includes(card))) return { ...state, courtCards }
  const lores = Object.fromEntries(Object.entries(state.lores).map(([f, held]) => [f, held?.filter((c) => c !== card)]))
  return { ...state, courtCards, lores }
}

/**
 * A card gained. A Guild card is secured. A lore card is held as a lore card taken from the Court
 * is (`performTakeLore`): a lore card in the secured pile would be stealable and would do nothing.
 */
function gain(state: GameState, faction: FactionId, card: string): GameState {
  if (findLore(card) === undefined) return { ...state, courtCards: moveCard(state.courtCards, card, CourtPile.secured(faction)) }
  return {
    ...state,
    courtCards: moveCard(state.courtCards, card, LORE_TAKEN),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), card] },
  }
}

/**
 * A fate's set-aside cards scrapped with the rest of its Fate Set, when its player takes another
 * fate for the next act (`SET_ASIDE`).
 */
export function scrapSetAside(state: GameState, fate: FateId): GameState {
  const aside = state.courtCards.contents.get(SET_ASIDE(fate)) ?? []
  return aside.reduce((s, card) => scrap(s, card), state)
}

/**
 * One side of a player's Resolution card, applied whole: the caller has checked that the game's
 * rules apply it (`resolutionApplies`). A card added to the Court deck goes to its bottom, and the
 * next act's setup shuffles the deck (`dealActCourt`).
 *
 * A law or an edict into the rules booklet is in force from here (`CampaignState.laws` and
 * `edicts`), and an edict out of it is not (`CampaignState.scrappedEdicts`). A law out of it, or a
 * step with no `apply`, has no rules to apply it by, and throws: a fate's Resolution is not applied
 * until every step of it is built.
 */
export function applyEffects(state: GameState, faction: FactionId, fate: FateId, effects: readonly Effect[]): GameState {
  let next = state
  for (const e of effects) {
    switch (e.kind) {
      case 'to-court-deck':
        for (const card of e.cards) next = { ...next, courtCards: moveCard(next.courtCards, card, CourtPile.deck()) }
        break
      case 'scrap':
        for (const card of e.cards) next = scrap(next, card)
        break
      case 'gain':
        next = gain(next, faction, e.card)
        break
      case 'set-aside':
        for (const card of e.cards) next = { ...next, courtCards: moveCard(next.courtCards, card, SET_ASIDE(fate)) }
        break
      case 'law': {
        if (!e.on) throw new Error(`the ${e.named} law has no rules to take it out of force yet`)
        const laws = campaignState(next).laws ?? []
        if (!laws.includes(e.id)) next = withCampaignState(next, { laws: [...laws, e.id] })
        break
      }
      case 'edict': {
        if (e.on) {
          const edicts = campaignState(next).edicts ?? []
          if (!edicts.includes(e.id)) next = withCampaignState(next, { edicts: [...edicts, e.id] })
          break
        }
        const { edicts, scrappedEdicts: scrapped = [] } = campaignState(next)
        if (!scrapped.includes(e.id)) next = withCampaignState(next, { scrappedEdicts: [...scrapped, e.id] })
        // One a fate's setup added goes from where it was added.
        if (edicts?.includes(e.id) === true) next = withCampaignState(next, { edicts: edicts.filter((id) => id !== e.id) })
        break
      }
      case 'custom':
        if (e.apply === undefined) throw new Error(`the step "${e.text}" has no rules to apply it by yet`)
        next = e.apply(next)
        break
      case 'record':
        break
    }
  }
  return next
}
