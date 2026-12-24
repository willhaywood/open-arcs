/**
 * For the tests that are not about an event's stops.
 *
 * The dice, each Blight Crisis and each Court Crisis stop the game until the player who rolled
 * presses on (`src/steps.ts`), and the Edicts' parts until the First Regent does. A test of what a Crisis does wants the state after it, and a
 * whole game walked by a seeded player wants to play the game it played before the stops were
 * built, so both press on here. `steps.test.ts` is the test of the stops themselves.
 */

import { applyExternal } from '@arcs/engine'
import type { FactionId, GameState, RuleRegistry, RuleResult } from '@arcs/engine'

import { EVENT_CONTINUE, campaignState, withCampaignState } from '../src/index.js'

/** Press Continue for as long as an event's stop is what is asked. */
export function readOn(result: RuleResult, registry: RuleRegistry): RuleResult {
  let next = result
  for (;;) {
    const ask = next.continue
    if (ask.kind !== 'ask') return next
    const on = ask.actions.find((a) => a.type === EVENT_CONTINUE)
    if (on === undefined) return next
    // Planet-Eater Loose's roll as it is secured, which is no event's, may be rolled again.
    if (ask.actions.length !== 1 && campaignState(next.state).step?.kind !== 'subdue') {
      throw new Error('a stop offers something besides going on')
    }
    next = applyExternal(next, on, registry)
  }
}

/**
 * A state with the event dice rolled, for a test that resolves Crises without the roll before
 * them: a stop is sent on by whoever rolled. A roll already in the state is kept.
 */
export function rolled(state: GameState, roller: FactionId = state.initiativeOrder[0]!): GameState {
  if (campaignState(state).lastEvent !== undefined) return state
  return withCampaignState(state, {
    lastEvent: { chapter: state.chapter, round: state.round, roller, outcome: 'crises', cluster: 1, symbol: 'Arrow' },
  })
}

/**
 * Choose a fate for Act II for as long as that is what is asked (`src/choose-fate.ts`), taking
 * the first card each time: the fate held, for a player who completed their objective. For the
 * tests of what comes before it; `choose-fate.test.ts` is the test of the choice.
 */
export function chooseOn(result: RuleResult, registry: RuleRegistry): RuleResult {
  let next = result
  while (next.continue.kind === 'ask' && next.continue.actions[0]?.type === 'campaign/choose-fate') {
    next = applyExternal(next, next.continue.actions[0], registry)
  }
  return next
}
