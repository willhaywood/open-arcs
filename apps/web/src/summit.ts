/**
 * How the Summit dialog words and draws a Negotiation action (campaign rulebook p17).
 *
 * The engine words one in full, for the log and for a list of options: "yellow cedes a ship in
 * 1-Arrow to blue". On a deal sheet the side it sits in already says who gives and who gets, so
 * here it is only *what* is given, with the piece or token beside it.
 */

import { golemSeen } from '@arcs/campaign'
import type { SummitItem } from '@arcs/campaign'
import { CourtPile, Location, contentsOf, courtCard, parseFigureId } from '@arcs/engine'
import type { GameState } from '@arcs/engine'

import { asset } from './assets.js'
import { tokenArt } from './golems.js'
import { named, playerName, systemName } from './names.js'
import { figureArt } from './theme.js'

/**
 * The five Negotiation actions, in the rulebook's order, then the one that a kept Advocate's Guild
 * Negotiations adds, the two that a kept Caretaker's Knowledge Set Free does, the one that a kept
 * Pacifist's Reconcile with the Outraged does, the one that a kept Peacekeeper's Peace Accords
 * does and the one that a kept Pirate's Sharing Rumors does: the headings a list of them is grouped
 * under, each with the kinds of thing it gives. `lone` marks the two a player can take only one way
 * for a given rival, which need no list under them.
 */
export const NEGOTIATION_ACTIONS: readonly {
  readonly name: string
  readonly kinds: readonly SummitItem['kind'][]
  readonly lone: boolean
}[] = [
  { name: 'Cede Control', kinds: ['cede'], lone: false },
  { name: 'Delegate Authority', kinds: ['delegate'], lone: false },
  { name: 'Promise Favor', kinds: ['promise'], lone: true },
  { name: 'Transfer Asset', kinds: ['favor', 'captive', 'trophy', 'resource'], lone: false },
  { name: 'Invite to Empire', kinds: ['invite'], lone: true },
  { name: 'Transfer Guild Support', kinds: ['guild'], lone: false },
  { name: 'Transfer Lore', kinds: ['lore'], lone: false },
  { name: 'Transfer Golem', kinds: ['golem'], lone: false },
  // It is on the side of the player whose Outrage it is, so it is not "Forgive", which is the
  // other's.
  { name: 'Outrage to Forgive', kinds: ['forgive'], lone: false },
  { name: 'Broker Peace', kinds: ['peace'], lone: false },
  { name: 'Share Rumor', kinds: ['rumor'], lone: false },
]

/** What a Negotiation action gives, without who gives it or who gets it. */
export function giftPhrase(state: Pick<GameState, 'courtCards' | 'ext'>, item: SummitItem): string {
  switch (item.kind) {
    case 'invite':
      return 'An invitation into the Empire'
    case 'cede':
      return `A ${item.damaged ? 'damaged ' : ''}${item.piece.toLowerCase()} in ${systemName(item.system)}`
    case 'delegate': {
      const card = contentsOf(state.courtCards, CourtPile.slot(item.slot))[0]
      return `An agent's place on ${card === undefined ? `court slot ${item.slot}` : courtCard(card).name}`
    }
    case 'promise':
      return 'A Favor'
    case 'favor':
      // A Favor handed to the player whose agent it is goes home to their supply.
      return item.of === item.to ? `${playerName(item.to)}'s own Favor, returned` : `A Favor of ${playerName(item.of)}`
    case 'captive':
    case 'trophy': {
      const piece = item.piece.toLowerCase()
      return item.of === item.to
        ? `${playerName(item.to)}'s own ${piece}, held as a ${item.kind}, returned`
        : `A ${item.kind}: ${named(`${item.of} ${piece}`)}`
    }
    case 'resource':
      // The Merchant League's are frozen, and this is the one way they leave it.
      return item.league === true ? `${item.resource}, from the Merchant League` : item.resource
    case 'guild':
    case 'lore':
      return courtCard(item.card).name
    case 'golem': {
      const seen = golemSeen(state, item.golem)
      return `${seen.charAt(0).toUpperCase()}${seen.slice(1)}`
    }
    case 'forgive':
      // The Outrage goes, and the agent on it is what the player who forgives it gets.
      return `${playerName(item.from)}'s ${item.resource} Outrage, and the agent on it`
    case 'peace':
      // Theirs to give, as the one of the two who controls the more of it.
      return `Peace in cluster ${item.cluster}`
    case 'rumor':
      return `A look at the Rumor at ${systemName(item.system)}, with an agent there`
  }
}

/**
 * The piece or token a Negotiation action moves, as art. Null where there is none to show. A Guild
 * card is its suit: the card itself could not be read at this size, and a lore card has none.
 */
export function giftArt(state: GameState, item: SummitItem): string | null {
  switch (item.kind) {
    case 'invite':
    case 'lore':
      return null
    case 'cede':
      return figureArt(item.from, item.piece.toLowerCase(), item.damaged)
    case 'delegate':
    case 'promise':
      return figureArt(item.from, 'agent')
    case 'favor':
      return figureArt(item.of, 'agent')
    case 'captive':
    case 'trophy':
      return figureArt(item.of, item.piece.toLowerCase())
    case 'resource':
      return asset(`game-assets/icon/${item.resource.toLowerCase()}.webp`)
    case 'guild': {
      const { suit } = courtCard(item.card)
      return suit === undefined ? null : asset(`game-assets/icon/${suit.toLowerCase()}.webp`)
    }
    case 'golem':
      return tokenArt(state, item.golem).src
    case 'forgive': {
      const agent = contentsOf(state.figures, Location.outrage(item.from, item.resource))[0]
      return agent === undefined ? null : figureArt(parseFigureId(agent).color, 'agent')
    }
    case 'peace':
      return asset('game-assets/figure/ceasefire-peace.webp')
    case 'rumor':
      return asset('game-assets/figure/rumor.webp')
  }
}
