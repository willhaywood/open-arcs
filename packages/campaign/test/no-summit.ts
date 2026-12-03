/**
 * For the tests of everything that is not a Summit.
 *
 * A Summit is offered at the end of every round with an Event in it, and a player answering at
 * random would call most of them and wander through deals for hundreds of answers. These tests
 * are about something else, so the offer is declined for them, and they play the games they
 * played before Summits were built. `summit.test.ts` plays the ones that are called.
 */

import { applyExternal } from '@arcs/engine'
import type { RuleRegistry, RuleResult } from '@arcs/engine'

/** Answer "No Summit" for as long as a Summit is what is offered. */
export function noSummit(result: RuleResult, registry: RuleRegistry): RuleResult {
  let next = result
  for (;;) {
    const ask = next.continue
    if (ask.kind !== 'ask' || !ask.actions.some((a) => a.type === 'campaign/summit-call')) return next
    const decline = ask.actions.find((a) => a.type === 'action/skip')
    if (decline === undefined) throw new Error('a Summit is offered with no way to decline it')
    next = applyExternal(next, decline, registry)
  }
}
