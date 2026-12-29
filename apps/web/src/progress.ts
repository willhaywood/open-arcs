/**
 * How far a game has got and how much there is of it: the top bar, the list of a player's games and
 * the end of each chapter (docs/10 section 2cb).
 *
 * Every count is the most there can be. A base game ends sooner on Power, and a campaign's Act III
 * on a final objective, which `toGo` says.
 */

import { CHAPTERS_IN_GAME } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { CHAPTERS_IN_ACT, lastAct } from '@arcs/campaign'
import type { Act } from '@arcs/campaign'

/** "Chapter 2 of 5", as its parts. The setup has a name alone, and a round no known last. */
export interface Step {
  readonly name: 'Act' | 'Chapter' | 'Round' | 'Setup'
  readonly now?: number
  readonly of?: number
}

/** The most chapters there are in `act`, or in the whole of a base game, which is at act 0. */
export const chaptersIn = (act: number): number => (act === 0 ? CHAPTERS_IN_GAME : CHAPTERS_IN_ACT[act as Act])

/** The act, which a base game has none of, and the chapter, which none has begun during a setup. */
export function placeIn(state: GameState): readonly Step[] {
  const { act, chapter } = state
  return [
    ...(act === 0 ? [] : [{ name: 'Act', now: act, of: lastAct(state) } as const]),
    chapter === 0 ? { name: 'Setup' } : { name: 'Chapter', now: chapter, of: chaptersIn(act) },
  ]
}

/** `placeIn` in words. */
export const placeWords = (state: GameState): readonly string[] =>
  placeIn(state).map(({ name, now, of }) => [name, ...(now === undefined ? [] : [now]), ...(of === undefined ? [] : [`of ${of}`])].join(' '))

/** What is left after the chapter being played, and what would end the game before that. */
export function toGo(state: GameState): string | undefined {
  if (state.isOver) return undefined
  const { act, chapter } = state
  const left = chaptersIn(act) - chapter
  const more = `${left} ${chapter === 0 ? '' : 'more '}chapter${left === 1 ? '' : 's'}`
  if (act === 0) {
    const threshold = 39 - state.factions.length * 3
    return left === 0
      ? 'This is the last chapter.'
      : `At most ${more} to go. The game ends sooner if a player has ${threshold} Power at a chapter's end.`
  }
  if (act === 3) {
    return left === 0
      ? 'This is the last chapter of the campaign.'
      : `At most ${more} to go. The campaign ends sooner if a player has completed their final objective at a chapter's end.`
  }
  const later = act === lastAct(state) ? '' : act + 1 === lastAct(state) ? `, then Act ${act + 1}` : `, then Acts ${act + 1} and ${lastAct(state)}`
  return `${left === 0 ? 'This is the last chapter of this act' : `${more} to go in this act`}${later}.`
}
