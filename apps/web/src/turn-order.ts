/**
 * The order the players act in this round, and how far round it play has got (docs/10 section 2b).
 *
 * The leader goes first and the rest follow in seating order, so it changes with the initiative.
 */

import { CardLocation, contentsOf } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'

import { playerName } from './names.js'

export interface Place {
  readonly who: FactionId
  /** `out` is a player with no cards left, whose turn is skipped. */
  readonly turn: 'played' | 'now' | 'next' | 'out'
}

/** The players in seating order from `first`: who acts after them, in order. */
export function seatsFrom(state: GameState, first: FactionId): readonly FactionId[] {
  const at = Math.max(0, state.factions.indexOf(first))
  return [...state.factions.slice(at), ...state.factions.slice(0, at)]
}

/**
 * Whether the round has ended and the next is still to begin. Its cards stay down until then, and
 * what is asked meanwhile (an Edict, a Summit) is no one's turn.
 */
export const isRoundOver = (state: GameState): boolean => state.lead === undefined && state.roundPlays.length > 0

/**
 * This round's order, or the next one's once it is over. Empty before the first chapter, where there
 * are no rounds, and after the game.
 */
export function turnOrder(state: GameState): readonly Place[] {
  if (state.chapter === 0 || state.isOver) return []
  const over = isRoundOver(state)
  const leader = state.lead?.faction ?? state.initiativeOrder[0]!
  return seatsFrom(state, leader).map((who): Place => {
    const played = !over && state.roundPlays.some((play) => play.faction === who)
    if (!played && contentsOf(state.cards, CardLocation.hand(who)).length === 0) return { who, turn: 'out' }
    if (!over && state.round > 0 && who === state.current) return { who, turn: 'now' }
    return { who, turn: played ? 'played' : 'next' }
  })
}

/**
 * The cards of the round and the players still to play one, where they lie in one row: a place to
 * each, numbered from the left in the order of play. Once the round is over only its cards have one,
 * since the order is the next round's by then.
 */
export function rowOf(state: GameState): { places: number; placeOf: (who: FactionId) => number } {
  const played = state.roundPlays.map((play) => play.faction)
  const order = isRoundOver(state) ? [] : turnOrder(state).map(({ who }) => who)
  return {
    places: played.length + order.filter((who) => !played.includes(who)).length,
    placeOf: (who) => (order.length === 0 ? played : order).indexOf(who),
  }
}

export const orderTitle = (state: GameState): string => (isRoundOver(state) ? 'Next round' : 'Turn order')

const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

/** `turnOrder` in words, with who has claimed the next round. */
export function orderWords(state: GameState): string {
  const places = turnOrder(state).map(({ who, turn }, i) => {
    const means = { played: i === 0 ? 'led' : 'played', now: 'now', next: undefined, out: 'out of cards' }[turn]
    return `${upper(playerName(who))}${means === undefined ? '' : ` (${means})`}`
  })
  const { seized } = state
  const claim =
    seized === undefined ? '' : ` ${upper(playerName(seized))} seized the initiative and leads the next round.`
  return `${orderTitle(state)}: ${places.join(', ')}.${claim}`
}
