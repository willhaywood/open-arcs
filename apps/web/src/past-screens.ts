/**
 * The screens a game has been through, which can be opened again: the end of each chapter, and in a
 * campaign the end of each act (docs/10 section 2cb).
 *
 * The list is read from the position alone, so it costs nothing to draw. What a screen said is
 * replayed from the journal when one is chosen (`replayPast`).
 */

import type { RuleResult } from '@arcs/engine'

import { betweenActs, chapterFollows } from './chapter-report.js'
import { chaptersIn } from './progress.js'

/** The end of a chapter, or with `chapter` null the end of the act, or of a base game, at act 0. */
export interface PastScreen {
  readonly act: number
  readonly chapter: number | null
}

/**
 * How far into the game a screen comes, for telling which of two is the later. No screen at all is
 * before the first, and an act's end is after its chapters.
 */
export const placeOf = (screen: PastScreen | undefined): number =>
  screen === undefined ? 0 : screen.act * 10 + (screen.chapter ?? 9)

/**
 * Every screen shown so far, in order. The last chapter of an act or a game has none of its own: it
 * is told with the end it brings.
 */
export function pastScreens(result: RuleResult): readonly PastScreen[] {
  const { state, continue: cont } = result
  const upTo = (act: number, last: number): PastScreen[] =>
    Array.from({ length: Math.max(0, last) }, (_, i) => ({ act, chapter: i + 1 }))
  const screens: PastScreen[] = []
  for (let act = 1; act < state.act; act++) screens.push(...upTo(act, chaptersIn(act) - 1), { act, chapter: null })
  // A chapter has been told when a player sees to their slots before the next is dealt.
  screens.push(...upTo(state.act, chapterFollows(state, result) ? state.chapter : state.chapter - 1))
  if (state.isOver || betweenActs(cont)) screens.push({ act: state.act, chapter: null })
  return screens
}
