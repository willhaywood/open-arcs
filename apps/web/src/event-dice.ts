/**
 * The campaign's two dice, and which of them a stop throws.
 *
 * The event die has the Crises or the Edicts on a side, with one of the three planet symbols in it,
 * and the number die has a cluster. The engine rolls both and holds what came of it
 * (`CampaignState.lastEvent`); this says which side of which die that is, for the screen to throw
 * (`components/EventDice.tsx`).
 */

import { campaignState } from '@arcs/campaign'
import type { EventRoll } from '@arcs/campaign'
import { decodeAction } from '@arcs/engine'
import type { Continue, GameState } from '@arcs/engine'

import { THROW_LIMIT_MS } from './dice-throw.js'
import type { RolledAt } from './dice-throw.js'
import { stepShown } from './event-step.js'

export type EventSide = Pick<EventRoll, 'outcome' | 'symbol'>

/**
 * What is on each side of the event die, in the order the sides are pasted onto a cube
 * (`FACE_NORMALS`). The first, third and fifth are where the rulebook's pictures have them. The
 * rest are the sides left, placed so as to agree with a photo of the die.
 */
export const EVENT_SIDES: readonly EventSide[] = [
  { outcome: 'crises', symbol: 'Arrow' },
  { outcome: 'edicts', symbol: 'Arrow' },
  { outcome: 'edicts', symbol: 'Crescent' },
  { outcome: 'crises', symbol: 'Hex' },
  { outcome: 'crises', symbol: 'Crescent' },
  { outcome: 'edicts', symbol: 'Hex' },
]
/** And of the number die, whose opposite sides come to 7. */
export const NUMBER_SIDES: readonly number[] = [2, 5, 4, 3, 1, 6]

/** A die by the side on top, 1 to 6. */
export interface SideUp {
  readonly die: 'Event' | 'Number'
  readonly face: number
}

export const eventDie = ({ outcome, symbol }: EventSide): SideUp => ({
  die: 'Event',
  face: EVENT_SIDES.findIndex((side) => side.outcome === outcome && side.symbol === symbol) + 1,
})

/** Both dice as a roll left them. */
export const diceOf = (roll: EventRoll): readonly SideUp[] => [
  eventDie(roll),
  { die: 'Number', face: NUMBER_SIDES.indexOf(roll.cluster) + 1 },
]

/** The dice a stop is shown with, and which of them were rolled for it. */
export interface StopThrow {
  /** Across the map, before the panel opens, or in the panel itself. */
  readonly where: 'map' | 'panel'
  readonly dice: readonly { readonly die: string; readonly face: number }[]
  readonly at: RolledAt
}

/** Which of the two dice the journal's last entry rolled: both, or those of Empath's Vision's reroll. */
function thrownNow(made: string | undefined): readonly number[] {
  const which = made?.startsWith('campaign/event-reroll(') === true ? decodeAction(made)['dice'] : 'both'
  return which === 'event' ? [0] : which === 'number' ? [1] : [0, 1]
}

/** What is thrown at the stop on show, if it is one the dice were rolled for. */
export function stopThrow(state: GameState, cont: Continue): StopThrow | undefined {
  const step = stepShown(state, cont)
  const entry = state.journal.length - 1
  if (step?.kind === 'roll') {
    const roll = campaignState(state).lastEvent
    if (roll === undefined) return undefined
    return { where: 'map', dice: diceOf(roll), at: { entry, thrown: thrownNow(state.journal[entry]) } }
  }
  if (step?.kind === 'subdue') {
    return { where: 'panel', dice: step.rolls, at: { entry, thrown: step.again ?? step.rolls.map((_, i) => i) } }
  }
  // A new act's setup rolls the event die for its symbol alone, so the side is one of two. The
  // Crises' is shown, as it is Blight that is placed.
  if (step?.kind === 'act-blight' && step.symbol !== undefined) {
    return { where: 'panel', dice: [eventDie({ outcome: 'crises', symbol: step.symbol })], at: { entry, thrown: [0] } }
  }
  return undefined
}

/** How long what was rolled stays over the map before the panel opens, and how long it takes to go. */
export const SAYS_MS = 1100
export const AWAY_MS = 400

/** Longest the dice at this stop may take, which is what a table of bots waits for (`store.ts`). */
export function stopThrowMs(state: GameState, cont: Continue): number {
  const thrown = stopThrow(state, cont)
  if (thrown === undefined || thrown.at.thrown.length === 0) return 0
  return THROW_LIMIT_MS + (thrown.where === 'map' ? SAYS_MS + AWAY_MS : 0)
}
