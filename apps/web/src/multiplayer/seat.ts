/**
 * What this client is, what it may do, and what it may watch.
 *
 * ## Three states, named, because two of them look alike
 *
 * The first version of this carried the seat as `FactionId | null` and it had a hole: `null` meant
 * both "hotseat, so every seat is yours" and "spectator, so none is". Those want opposite
 * behaviour, and collapsing them showed a watching stranger the current player's hand. `SeatView`
 * exists so the compiler asks which one you meant.
 *
 * ## Acting and watching are different questions
 *
 * They were the same question here once, and that was a bug. `viewFor` used to empty the actions of
 * *any* ask not addressed to you — which stopped you acting on someone else's turn, correctly, and
 * also stopped you seeing it. Every decision surface asks `surfaceFor` which surface owns an ask,
 * and an ask with no actions is owned by nobody, so nine of twelve surfaces went blank: the battle
 * window and its dice, the court decisions, the action being taken. A watcher got the board, the log
 * and an empty prompt.
 *
 * So the two are now separate:
 *
 *   - **`canAct`** decides whether the controls work. `App` hands it to `Watching`, which makes the
 *     subtree inert — so a button that would be refused cannot be pressed, and looks it.
 *   - **`viewFor`** decides only what may be *drawn*, and now empties actions for the two surfaces
 *     that are genuinely private (`surfaces.ts` has the list and the argument).
 *
 * Neither is a security boundary. `store.mayAct` refuses the action locally and the server's
 * `actorOf` check refuses it against a tampered client; both are independent of anything here.
 */

import { isOwnAffair, isPrivateAsk, isPublicAsk, surfaceFor } from '../surfaces.js'
import { asksOf } from '@arcs/engine'
import type { Continue, FactionId } from '@arcs/engine'

export type SeatView =
  /** One browser playing every seat. The default, and how the rules are tested (docs/17 section 7). */
  | { readonly kind: 'hotseat' }
  /** A joined game, holding this faction's seat token. */
  | { readonly kind: 'seat'; readonly faction: FactionId }
  /** A joined game with no seat token: may watch, may not act, may not see a hand. */
  | { readonly kind: 'spectator' }

/** The faction this view plays, or `null` when it plays none — spectating, or not yet loaded. */
function seatOf(view: SeatView): FactionId | null {
  return view.kind === 'seat' ? view.faction : null
}

/**
 * Whether this client may answer the ask in front of it.
 *
 * Hotseat plays every seat, so it always may. A joined client may only when its own faction is
 * asked, alone or with others (`Ask.also`).
 */
export function canAct(cont: Continue, view: SeatView): boolean {
  if (view.kind === 'hotseat') return true
  const mine = seatOf(view)
  return asksOf(cont).some((ask) => ask.faction === mine)
}

/**
 * Everyone the game is waiting on, as this client has it. One browser playing every seat answers for
 * one at a time, so there it is the first of them.
 */
export function waitedOn(cont: Continue, view: SeatView): readonly FactionId[] {
  const asked = asksOf(cont).map((ask) => ask.faction)
  return view.kind === 'hotseat' ? asked.slice(0, 1) : asked
}

/** Whether this screen may say "your" of what is `faction`'s. One browser playing every seat may. */
export function isYours(faction: string, view: SeatView): boolean {
  return view.kind === 'hotseat' || seatOf(view) === faction
}

/**
 * The continuation as this client may see it.
 *
 * Passed through untouched unless the surface that would draw it is private and the ask is not
 * yours — in which case the actions are emptied, which is what makes `surfaceFor` decline to draw
 * it at all. Everything else a watcher sees, grayed and inert rather than hidden.
 *
 * On one screen every ask is somebody's at the keyboard, a bot's apart (`bots`): what a bot is
 * asked in private, Farseers' look at a rival's hand, is nobody's there to read, and what is its
 * own affair is nobody's to wait on (`isOwnAffair`).
 */
export function viewFor(cont: Continue, view: SeatView, bots: readonly FactionId[] = []): Continue {
  // Of several asked at once, this client's own, and the first for one that has none or plays all.
  if (cont.kind === 'ask' && cont.also !== undefined) {
    const { also, ...first } = cont
    return viewFor(also.find((ask) => ask.faction === seatOf(view)) ?? first, view, bots)
  }
  if (view.kind === 'hotseat') {
    const hidden = cont.kind === 'ask' && bots.includes(cont.faction) && (isPrivateAsk(cont.actions) || isOwnAffair(cont.actions))
    return hidden ? { ...cont, actions: [] } : cont
  }
  if (canAct(cont, view)) return cont

  if (cont.kind === 'ask') {
    /*
     * An ask nobody claims is **shown**, not hidden, and that default is load-bearing.
     *
     * The first cut treated `undefined` as private and blanked it, which reintroduced the very
     * regression this file was rewritten to fix — just narrowed to whatever `surfaces.ts` had not
     * got round to claiming. The two-player mulligan was exactly that: unclaimed, so a watcher sat
     * on an empty prompt for it while the actor, whose `AskStrip` draws unclaimed asks on
     * purpose, played on.
     *
     * The two failure modes are not symmetric. Defaulting to hidden costs a dead-looking screen on
     * every new action type until someone notices; defaulting to shown costs a leak only if a
     * *private* surface is added and left out of `PRIVATE` — and privacy is an explicit list that
     * has to be edited to add one. `surfaces.test.ts` forbids unclaimed asks outright, so this is
     * the behaviour when that test has already failed, not a substitute for it.
     */
    const surface = surfaceFor(cont)
    if (surface === undefined) return cont
    return isPublicAsk(cont.actions, surface) ? cont : { ...cont, actions: [] }
  }
  return cont
}

/**
 * Whose hand to fan along the bottom, or `null` for nobody's.
 *
 * Hotseat shows whoever is being asked — that is what hotseat is — **among the humans**. A bot's
 * seat is not one of the browser's players: its hand is exactly as private as a rival's in a
 * joined game, and fanning it face-up during its paced turn was a leak. So while a bot is being
 * asked, a lone human keeps their own cards on the table (you hold your cards while others play),
 * and with several humans nobody's are shown — there is no one "you" to pick.
 *
 * A seat shows its **own** cards, on its turn and off it, which is both the fix for the original
 * leak and closer to the tabletop. A spectator holds none and is shown none. `humans` only
 * matters for hotseat; joined games already refuse bot seats (`botsAvailable`).
 */
export function handOwner(
  view: SeatView,
  asked: FactionId,
  humans?: readonly FactionId[],
): FactionId | null {
  if (view.kind === 'hotseat') {
    if (humans === undefined || humans.includes(asked)) return asked
    return humans.length === 1 ? humans[0]! : null
  }
  if (view.kind === 'seat') return view.faction
  return null
}
