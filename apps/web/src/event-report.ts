/**
 * The campaign's event, reconstructed for the screen that announces it.
 *
 * An Event card's event resolves inside the engine step that ends the round, so it never
 * surfaces as a continue of its own: ships are damaged or gone when the next question arrives.
 * Like chapter scoring (`chapter-report.ts`), the store sees only a before and an after, and
 * this module turns the log lines between them into something to show.
 *
 * Presentation only: nothing here writes state or touches the journal.
 */

import { campaignState } from '@arcs/campaign'
import type { EventRoll } from '@arcs/campaign'
import type { GameState } from '@arcs/engine'

export interface EventReport {
  readonly roll: EventRoll
  /** What the event did on its own, in the engine's words. Empty when it did nothing. */
  readonly lines: readonly string[]
}

/** The engine's line for the roll (`packages/campaign/src/events.ts`). */
const ROLLED = 'rolled the event dice'
/** Lines that belong to an event's own resolution, by how the engine starts them. */
const OF_THE_EVENT = ['Blight crisis in', 'Blight crises:', 'Edicts:']

/**
 * The event rolled between two positions, if there was one.
 *
 * Read from the lines the step appended, not from the stored roll alone: an undo moves the
 * stored roll too, and must not announce an event that just un-happened.
 */
export function eventBetween(prev: GameState, next: GameState): EventReport | undefined {
  const roll = campaignState(next).lastEvent
  if (roll === undefined || next.log.length <= prev.log.length) return undefined
  const added = next.log.slice(prev.log.length)
  const at = added.findIndex((line) => line.includes(ROLLED))
  if (at === -1) return undefined

  const lines: string[] = []
  for (const line of added.slice(at + 1)) {
    if (!OF_THE_EVENT.some((start) => line.startsWith(start))) break
    lines.push(line)
  }
  return { roll, lines }
}
