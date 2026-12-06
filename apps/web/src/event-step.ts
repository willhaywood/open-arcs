/**
 * An event's stop, read for the screen (`components/EventStop.tsx`).
 *
 * The engine stops after the dice, after each Blight Crisis and after each Court Crisis, holds
 * what the step did in `CampaignState.step`, and asks the player who rolled to go on
 * (`packages/campaign/src/steps.ts`). This module turns a step into the words and the marks the
 * screen shows. Nothing here decides anything: the numbers are the engine's.
 */

import { EVENT_CONTINUE, campaignState } from '@arcs/campaign'
import type { BlightStrike, EventStep } from '@arcs/campaign'
import { MAP_SIZE, applyExternal, system } from '@arcs/engine'
import type { Continue, GameState, RuleRegistry } from '@arcs/engine'

/** The step on show: the one held, when what is asked is to go on from it. */
export function stepShown(state: GameState, cont: Continue): EventStep | undefined {
  if (cont.kind !== 'ask' || !cont.actions.some((a) => a.type === EVENT_CONTINUE)) return undefined
  return campaignState(state).step
}

/**
 * Whether going on from this stop lands on another, which is when "Continue all" is offered: at
 * the last stop it would be Continue under another name.
 *
 * Found by playing the Continue forward rather than by counting the step's lists. A Blight stop
 * does not know which Fate and Court Crises follow it, and a Vox card that asks a question first
 * ends the run of stops there, as it ends `store.continueAll`.
 */
export function stopFollows(state: GameState, cont: Continue, registry: RuleRegistry): boolean {
  if (cont.kind !== 'ask') return false
  const go = cont.actions.find((a) => a.type === EVENT_CONTINUE)
  if (go === undefined) return false
  try {
    const next = applyExternal({ state, continue: cont }, go, registry).continue
    return next.kind === 'ask' && next.actions.some((a) => a.type === EVENT_CONTINUE)
  } catch {
    // A position the engine cannot go on from offers what it always did: Continue alone.
    return false
  }
}

/** How the map marks a step's systems: struck, changed, or only pointed at ahead of time. */
export type StepMark = 'struck' | 'changed' | 'ahead'

/** The systems a step is about, for the map, and how they are marked. */
export function stepMarks(state: GameState, cont: Continue): { systems: readonly string[]; mark: StepMark } | undefined {
  const step = stepShown(state, cont)
  if (step === undefined) return undefined
  switch (step.kind) {
    case 'blight':
      return { systems: [step.system], mark: 'struck' }
    case 'court':
      return { systems: step.systems, mark: 'changed' }
    case 'roll':
      return { systems: step.struck, mark: 'ahead' }
  }
}

/** How far east a system is before the panel, which starts on the right, would sit over it. */
const EAST = 0.6

/**
 * The side of the screen the panel sits on. It starts on the right and stays there, so the way
 * on is in one place from step to step, unless the step is about a system in the east of the
 * map: then it sits on the left, and the system is not under the words that describe it. The
 * dice mark systems all over the map, and leave the panel where it starts.
 */
export function stepSide(step: EventStep | undefined): 'left' | 'right' {
  const about = step?.kind === 'blight' ? [step.system] : step?.kind === 'court' ? step.systems : []
  return about.some((id) => system(id).render.anchor[0] > MAP_SIZE.width * EAST) ? 'left' : 'right'
}

const n = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/**
 * The hits a system's Blight deals, as the sum it is: 3 for each fresh Blight and 1 for each
 * damaged one (campaign rulebook p18).
 */
export function blightSum(step: Extract<EventStep, { kind: 'blight' }>): string {
  const terms: string[] = []
  if (step.fresh > 0) terms.push(`${step.fresh} fresh Blight × 3`)
  if (step.damaged > 0) terms.push(`${step.damaged} damaged Blight × 1`)
  return `${terms.join(' + ')} = ${n(step.hits, 'hit')}`
}

/** What stood in the system before the hits. */
export function stoodWords(strike: BlightStrike): string {
  const parts: string[] = []
  if (strike.fresh > 0) parts.push(`${strike.fresh} fresh`)
  if (strike.damaged > 0) parts.push(`${strike.damaged} damaged`)
  return parts.join(', ')
}

/** What is left of one color's ships after the hits. */
export function leftWords(strike: BlightStrike): string {
  const parts: string[] = []
  if (strike.freshLeft > 0) parts.push(`${strike.freshLeft} fresh`)
  if (strike.damagedLeft > 0) parts.push(`${strike.damagedLeft} damaged`)
  return parts.length === 0 ? 'none' : parts.join(', ')
}

/** What the hits did to one color's ships, verb first so it is not read as what is left. */
export function struckWords(strike: BlightStrike): string {
  if (strike.hits === 0) return 'untouched'
  const parts: string[] = []
  if (strike.nowDamaged > 0) parts.push(`damaged ${strike.nowDamaged}`)
  if (strike.destroyed > 0) parts.push(`destroyed ${strike.destroyed}`)
  return parts.join(', ')
}

/**
 * Each Crisis, in this project's words: the Vox cards', and the Fate cards' players hold. The card's own text is on its art, which the
 * panel shows beside this.
 */
export const CRISIS_RULE: Readonly<Record<string, string>> = {
  cc11: 'The declared ambition marker worth the most Power goes back to the available markers.',
  cc12: 'The Imperial Council goes back In Session, the agents on this card move to it, and the card is buried.',
  cc13: 'Each player with more Guild cards than agents in supply discards Guild cards until the two are level. Then the card is buried.',
  cc14: 'The player with the most Power replaces one of their cities with a Free city.',
  cc15: 'All Blight in the rolled cluster is repaired, and a damaged Blight is placed at each planet of the rolled symbol that has none. Then the card is buried.',
  'f03-02': 'Every resource on the card goes back to the supply.',
}

/**
 * A line of a Court Crisis without the card's name in front: the panel is headed by the card.
 * The words are left as they are, so a player's name at the front is still that player's.
 */
export function withoutName(line: string, name: string): string {
  const lead = `${name}: `
  return line.startsWith(lead) ? line.slice(lead.length) : line
}
