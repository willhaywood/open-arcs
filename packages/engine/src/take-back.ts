/**
 * Whether an action may be taken back in a joined game (docs/17 section 7a).
 *
 * Beside `observe.ts` because both draw the hidden-information boundary. That file decides what a
 * seat may see; this one decides when an action showed a seat something it could undo its way
 * around. An action is **locked** when it left something to chance, or brought a hidden card out.
 * Re-rolling is not the risk: the random state is part of the game state, so a Battle taken back
 * and fought again rolls the same dice. Acting on what was seen is the risk, and both checks
 * close it.
 *
 * Whether the seat taking an action back is the seat that made it is not checked here. That is
 * an identity check, which the server makes (`actorOf`) and the client mirrors; this compares two
 * states, and neither says who is asking.
 *
 * Read-only, and never called by the rules, so it changes no game and no save. A zone that is
 * hidden belongs in the lists below as well as in `observe.ts`; a mode's own hidden zones come in
 * through `RuleHooks.takeBackLock`.
 */

import { CourtPile } from './court.js'
import { CardLocation } from './ids.js'
import type { FactionId } from './ids.js'
import type { GameState } from './state.js'
import type { Tracker } from './tracker.js'

/**
 * Why the action that turned `before` into `after` cannot be taken back by `actor`, or
 * `undefined` when it can.
 *
 * The reason is a clause written to follow both "Can't undo:" and "took back a Battle after", so
 * the toolbar and the log line that flags a take-back can share it.
 */
export function takeBackLock(before: GameState, after: GameState, actor: FactionId): string | undefined {
  const shuffled = after.rng.seed !== before.rng.seed
  /*
   * A Battle's roll is the common case, so it gets the plainest words. The dice stay in `lastRoll`
   * until the hits are confirmed, so what tells a roll from a hit placed after it is that a roll
   * draws on the random state. Comparing the two `lastRoll`s would not do: `before` is often a
   * replay, where the same dice are another object.
   */
  if (shuffled && after.lastRoll !== undefined) return 'the dice were rolled'

  const deck = left(before.cards, after.cards, (at) => at === CardLocation.deck())
  const discard = left(before.cards, after.cards, (at) => at === CardLocation.discard())
  // The end of a chapter, most often: the action cards are gathered, shuffled and dealt.
  if ((deck || discard) && shuffled) return 'the action cards were shuffled'
  if (deck) return 'an action card was drawn'
  if (discard) return 'a card came out of the discard'
  for (const rival of before.factions) {
    if (rival === actor) continue
    const hand = CardLocation.hand(rival)
    if (left(before.cards, after.cards, (at) => at === hand)) return `a card came out of ${rival}'s hand`
  }
  if (left(before.courtCards, after.courtCards, (at) => at === CourtPile.deck())) {
    return 'a new Court card was drawn'
  }
  if (before.unusedLore.some((lore) => !after.unusedLore.includes(lore))) return 'a Lore card was drawn'

  const mode = after.hooks.takeBackLock?.(before, after, actor)
  if (mode !== undefined) return mode

  // Any other draw on the random state: a shuffle, or a die that is not a Battle's.
  if (shuffled) return 'a die or a shuffle decided something'
  return undefined
}

/** Whether anything that was at a location `hidden` accepts is somewhere else afterwards. */
function left(before: Tracker, after: Tracker, hidden: (at: string) => boolean): boolean {
  if (before === after) return false
  for (const [at, ids] of before.contents) {
    if (!hidden(at)) continue
    for (const id of ids) if (after.at.get(id) !== at) return true
  }
  return false
}
