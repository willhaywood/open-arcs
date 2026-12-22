/**
 * When a player may rearrange their resource slots (rulebook p17, "Resources").
 *
 * "When you take or are given a resource you may rearrange", and the same when a city returned to
 * your board covers a slot. At no other time: spending, discarding or being raided opens nothing.
 *
 * Resources arrive from about thirty places in the rules, the campaign's fates among them, so this
 * reads the position instead of asking each one to say so. After every step the dispatcher notes
 * who has taken a token or lost a slot (`noteGains`), and before the next step begins it opens
 * their board (`owedArrange`). A step that ends in a question of its own goes on to it, and the
 * board opens after the answer: a raid that takes three resources opens it once, after the last.
 *
 * Whole for games begun at `ARRANGE_ON_GAIN_FROM`. Before it a gain with room opened nothing, and
 * the board was offered in the Prelude instead (`turn/prelude-arrange`).
 */

import type { Action } from '../action.js'
import { slotsOf } from '../control.js'
import { Continue as C } from '../continue.js'
import type { RuleResult } from '../dispatch.js'
import type { FactionId, LocationId } from '../ids.js'
import { Location } from '../ids.js'
import { openSlots, slotKeys, slotOwner, tokenName } from '../resources.js'
import type { GameState } from '../state.js'
import { contentsOf, move } from '../tracker.js'
import type { EntityId, Tracker } from '../tracker.js'
import {
  ARRANGE_ON_GAIN_FROM,
  ARRANGE_WITH_ROOM_FROM,
  arrangePlaces,
  arrangeThen,
  placeHolds,
  slotsSettled,
} from './standard-actions.js'

/**
 * Steps the board does not open before. The win check may end the game, and a player whose city
 * came home as the last chapter was scored has nothing left to arrange for.
 */
const NOT_BEFORE: readonly string[] = ['ambition/check-win']

/** `now`, with everyone who took a token or lost a slot since `before` owed a look at their slots. */
export function noteGains(before: GameState, now: GameState): GameState {
  if (now === before || now.rulesVersion < ARRANGE_ON_GAIN_FROM) return now
  // Setup deals resources out where they go. An act's setup asks everyone itself.
  if (now.chapter === 0) return now.arrangeOwed === undefined ? now : { ...now, arrangeOwed: undefined }

  let owed = now.arrangeOwed
  const owe = (f: FactionId, tokens: readonly EntityId[]): void => {
    owed = { ...owed, [f]: [...(owed?.[f] ?? []), ...tokens] }
  }

  if (now.resources !== before.resources) {
    for (const [token, at] of now.resources.at) {
      const from = before.resources.at.get(token)
      if (from === at) continue
      const f = holderOf(now, at)
      if (f === undefined || at.startsWith('released:')) continue
      // Moved along their own row, or off a card of theirs that holds resources beside it.
      if (from !== undefined && (holderOf(before, from) === f || arrangePlaces(before, f).some((p) => p.at === from))) {
        continue
      }
      owe(f, [token])
    }
  }

  for (const f of now.factions) {
    const same =
      now.courtCards === before.courtCards && sameContents(before.figures, now.figures, Location.reserve(f))
    if (!same && slotsOf(now, f).length < slotsOf(before, f).length) owe(f, [])
  }
  return owed === now.arrangeOwed ? now : { ...now, arrangeOwed: owed }
}

const holderOf = (state: GameState, at: LocationId): FactionId | undefined => {
  const f = slotOwner(at)
  return f !== undefined && state.factions.includes(f) ? f : undefined
}

const sameContents = (a: Tracker, b: Tracker, at: LocationId): boolean => a.contents.get(at) === b.contents.get(at)

/**
 * The board of the first player owed one, with `then` to follow, or undefined when nobody is. The
 * player whose turn it is goes first, then the rest in turn order. One with nothing to decide is
 * passed over.
 */
export function owedArrange(state: GameState, then: Action): RuleResult | undefined {
  const owed = state.arrangeOwed
  if (owed === undefined || NOT_BEFORE.includes(then.type)) return undefined
  const order = state.current === undefined ? state.initiativeOrder : [state.current, ...state.initiativeOrder]
  const faction = order.find((f) => owed[f] !== undefined)
  if (faction === undefined) return undefined

  const landed = land(state, faction, owed[faction]!)
  const asked = landed.hooks.beforeSettle?.(landed, faction, then)
  if (asked !== undefined) return { state: landed, continue: asked }
  return hasChoice(landed, faction, owed[faction]!)
    ? { state: landed, continue: arrangeThen(landed, faction, then) }
    : { state: arranged(landed, faction), continue: C.then(then) }
}

/** `state` once `faction` has seen to their slots. */
export function arranged(state: GameState, faction: FactionId): GameState {
  if (state.arrangeOwed?.[faction] === undefined) return state
  const { [faction]: _seen, ...rest } = state.arrangeOwed
  return { ...state, arrangeOwed: Object.keys(rest).length === 0 ? undefined : rest }
}

/**
 * Each token just taken, and any in a slot a city has covered, into the open slot that costs a
 * raider most: where nearly everyone would put it, so `Done` is usually the only click.
 */
function land(state: GameState, faction: FactionId, taken: readonly EntityId[]): GameState {
  const usable = slotsOf(state, faction)
  const loose = [...state.resources.contents]
    .filter(([at, held]) => held.length > 0 && slotOwner(at) === faction && !at.startsWith('released:'))
    .filter(([at]) => !usable.includes(at))
    .flatMap(([, held]) => held)
  let resources = state.resources
  for (const token of new Set([...taken, ...loose])) {
    const at = resources.at.get(token)
    if (at === undefined || (!usable.includes(at) && !loose.includes(token))) continue
    const best = dearest(openSlots(resources, usable))[0]
    if (best === undefined || (usable.includes(at) && slotKeys(best) <= slotKeys(at))) continue
    resources = move(resources, token, best)
  }
  return resources === state.resources ? state : { ...state, resources }
}

/** Slots from the dearest to raid to the cheapest, and of two alike the one a city covers last. */
const dearest = (slots: readonly LocationId[]): LocationId[] => [...slots].sort((a, b) => slotKeys(b) - slotKeys(a))

/**
 * Whether there is anything to decide: something to make room for, an open slot to move what was
 * `taken` or another token to, two kinds to choose between, or a card that holds resources beside
 * the slots. A full row of one kind is no choice, as every order of it is the same.
 *
 * An open slot counts from `ARRANGE_WITH_ROOM_FROM`, and only for a gain: a city that covers a slot
 * brings nothing to place, so tokens of one kind already in the dearest slots are left alone.
 */
function hasChoice(state: GameState, faction: FactionId, taken: readonly EntityId[]): boolean {
  if (!slotsSettled(state, faction)) return true
  const usable = slotsOf(state, faction)
  const full = usable.filter((s) => contentsOf(state.resources, s).length > 0)
  if (state.rulesVersion >= ARRANGE_WITH_ROOM_FROM && full.length < usable.length) {
    // What was taken may be spent already, by a question the same step went on to.
    if (taken.some((t) => usable.includes(state.resources.at.get(t)!))) return true
  }
  const held = full.flatMap((s) => [...contentsOf(state.resources, s)])
  const places = arrangePlaces(state, faction)
  if (places.some((p) => held.some((t) => placeHolds(p, t)))) return true
  if (full.length < usable.length && places.some((p) => contentsOf(state.resources, p.at).length > 0)) return true
  if (new Set(held.map(tokenName)).size > 1) return true
  const best = dearest(usable).slice(0, full.length)
  return full.some((s) => !best.includes(s))
}
