/**
 * Cancel, before an action has done anything: back to the pip menu with the pip unspent.
 *
 * A pip is spent when its action is taken from the menu (`action/take`), and every way out of the
 * action goes on to the menu's next pip, its `then`. So a player who took Influence and closed the
 * window lost the pip: the Cancel was `action/skip`, which reads as "done, having done nothing".
 *
 * The menu marks its return (`cancelable`) on an action taken from it directly. While the mark
 * stands, the first questions of the standard actions, their Guild and lore alternatives, a fate's
 * card actions and a Battle up to its dice offer `action/back` as their Cancel, which goes to the
 * pip step the action was taken at (`goBack` in `turn.ts`). The mark is not set on a trait's pair
 * or its follow-up, or on an action bought in the Prelude or granted by a card. Their Cancel is
 * still `action/skip` or `battle/cancel`, and the pip goes.
 *
 * **Nothing may have happened.** A flow that does something and then asks again passes the return
 * on as `underWay(then)`: a Battle once the defender has been asked anything, the Steward's
 * Bargain once struck. A mode that marks its own state as an action begins clears the mark on
 * `action/back` too (the regent's battle, `regent-battle.ts` in the campaign). Whole games check
 * this: after each `action/back` the state is the one the pip was taken in
 * (`packages/campaign/test/cancel-back.test.ts`).
 *
 * `action/skip` keeps its meaning, so a game recorded before this keeps replaying (docs/11
 * section 7): the actions in its journal carry no mark, and their Cancel is the old one.
 */

import type { Action } from '../action.js'
import type { FactionId } from '../ids.js'

/** The Cancel that gives the pip back. */
export const BACK = 'action/back'

/** The pip menu's return, for an action taken from it directly: its Cancel gives the pip back. */
export const cancelable = <T extends Action>(then: T): T => ({ ...then, cancelable: true })

/** Whether an action going on to `then` has done nothing yet that its Cancel would undo. */
export const isCancelable = (then: Action): boolean => then['cancelable'] === true

/** The return once the action is under way or someone else has answered: Cancel spends the pip. */
export function underWay<T extends Action>(then: T): T {
  if (!isCancelable(then)) return then
  const { cancelable: _, ...rest } = then
  return rest as T
}

/**
 * The Cancel of a question asked before the action has done anything: `action/back` while the
 * return carries the mark, else `otherwise`, the Cancel that spends the pip.
 */
export function cancelOr(faction: FactionId, then: Action, otherwise: Action): Action {
  return isCancelable(then) ? { type: BACK, faction, then, label: 'Cancel' } : otherwise
}
