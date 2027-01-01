/**
 * What a rule returns. Rules never mutate and return a value — they return the next step.
 *
 * This is the vocabulary the whole engine is built on, so it is closed and small.
 */

import type { Action } from './action.js'
import type { FactionId } from './ids.js'

export interface Ask {
  readonly kind: 'ask'
  readonly faction: FactionId
  readonly actions: readonly Action[]
  readonly prompt?: string
  /**
   * What other factions are asked at the same time, and may answer first: a campaign's fate
   * choices. Whoever takes one question at a time, as the bots and one screen do, may leave it
   * alone, and the others are asked in their turn. So a rule that emits it must take the answers in
   * any order, and ask whoever is left again after each.
   */
  readonly also?: readonly Ask[]
}

export interface Then {
  readonly kind: 'then'
  readonly action: Action
}

/** A checkpoint boundary — a natural place to snapshot or stop a rollout. */
export interface Milestone {
  readonly kind: 'milestone'
  readonly action: Action
  readonly label: string
}

export interface Log {
  readonly kind: 'log'
  readonly message: string
  readonly then: Continue
}

export interface GameOver {
  readonly kind: 'gameOver'
  readonly winners: readonly FactionId[]
  readonly reason: string
}

/** "Not my rule" — the dispatcher moves to the next module in the chain. */
export interface Unhandled {
  readonly kind: 'unhandled'
}

export type Continue = Ask | Then | Milestone | Log | GameOver | Unhandled

export const Continue = {
  ask: (faction: FactionId, actions: readonly Action[], prompt?: string): Ask =>
    prompt === undefined ? { kind: 'ask', faction, actions } : { kind: 'ask', faction, actions, prompt },
  /** Ask several factions at once, in the order they are asked where they answer one at a time. */
  askAll: ([first, ...also]: readonly [Ask, ...Ask[]]): Ask => (also.length === 0 ? first : { ...first, also }),
  then: (action: Action): Then => ({ kind: 'then', action }),
  milestone: (label: string, action: Action): Milestone => ({ kind: 'milestone', action, label }),
  log: (message: string, then: Continue): Log => ({ kind: 'log', message, then }),
  gameOver: (winners: readonly FactionId[], reason: string): GameOver => ({
    kind: 'gameOver',
    winners,
    reason,
  }),
  unhandled: (): Unhandled => ({ kind: 'unhandled' }),
} as const

export const UNHANDLED: Unhandled = { kind: 'unhandled' }

/** True when the engine is waiting on a decision rather than able to step itself. */
export function isWaiting(c: Continue): c is Ask {
  return c.kind === 'ask'
}

/** Everything being asked, and of whom. Empty when the engine is not waiting. */
export function asksOf(c: Continue): readonly Ask[] {
  return c.kind === 'ask' ? [c, ...(c.also ?? [])] : []
}

export function isTerminal(c: Continue): c is GameOver {
  return c.kind === 'gameOver'
}
