/**
 * Driving a bot seat.
 *
 * One function, used by three callers that must not diverge: the hotseat loop, the arena, and
 * (later) whichever multiplayer client notices it is a bot's turn. If each wrote its own loop they
 * would drift on the details that matter — when to stop, what counts as a bot seat, whether the
 * action goes through `applyExternal`.
 *
 * **Decisions land through `applyExternal` like any other.** That is what keeps a bot's game
 * replayable: the journal records the action, not who chose it, so a bot game and a human game of
 * the same moves are the same file (docs/03 section 9a).
 */

import { CardLocation, advance, applyExternal, defaultRegistry, encodeAction, rng } from '../index.js'
import { contentsOf, locationOf, moveAll } from '../tracker.js'
import { shuffle } from '../rng.js'
import { observe } from '../observe.js'
import { refuses } from './heuristic.js'
import { standardBot } from './goal.js'
import { ARRANGE_ON_GAIN_FROM } from '../rules/standard-actions.js'

import type { RuleRegistry, RuleResult } from '../dispatch.js'
import type { FactionId } from '../ids.js'
import type { Action } from '../action.js'
import type { Continue } from '../continue.js'
import type { GameState } from '../state.js'
import type { Tracker } from '../tracker.js'
import type { ObservedState } from '../observe.js'
import type { Bot, BotDecision, Explore, Foresee, PathProbe, Probe, RolloutOptions } from './bot.js'

/** Is this seat played by a bot? */
export function isBotSeat(bots: readonly FactionId[] | undefined, faction: FactionId): boolean {
  return bots?.includes(faction) === true
}

/**
 * Which bot plays which seat, when they are not all the same one.
 *
 * The arena needs this and nothing else does yet — a head-to-head is meaningless if both sides are
 * the same bot. It is a widening rather than a second loop because the alternative is the arena
 * owning its own copy of `runBots`, and the moment those two diverge the thing being measured is no
 * longer the thing that plays.
 */
export type BotSeats = Readonly<Partial<Record<FactionId, Bot>>>

/**
 * Resolve the bot for a seat, accepting either one bot for every seat or a table.
 *
 * Discriminated on `decide` rather than on shape: a `BotSeats` is a plain record whose values are
 * bots, so nothing about its keys distinguishes it, but only a `Bot` can decide.
 */
export function botFor(bot: Bot | BotSeats, faction: FactionId): Bot {
  if (typeof (bot as Bot).decide === 'function') return bot as Bot
  const seat = (bot as BotSeats)[faction]
  if (seat === undefined) {
    // A seat marked as a bot with no bot to play it is a setup fault, and silently substituting one
    // would quietly measure the wrong matchup.
    throw new Error(`botFor: no bot assigned to ${faction}`)
  }
  return seat
}

/**
 * Should a bot act on this result, and if so, whose turn is it?
 *
 * Returns `undefined` when the game is waiting on a human, is over, or is mid-resolution. Callers
 * poll this rather than tracking turn state themselves.
 */
export function botToAct(
  result: RuleResult,
  bots: readonly FactionId[] | undefined,
): FactionId | undefined {
  if (result.continue.kind !== 'ask') return undefined
  const faction = result.continue.faction
  return isBotSeat(bots, faction) ? faction : undefined
}

/**
 * The questions already put to the acting faction this turn, in the order they were first asked.
 *
 * **The prompt turns out to be the right key rather than a convenient one.** The engine writes
 * progress into it — `red — action 2 of 3 (Aggression)` — so spending a pip asks a *different*
 * question and is never mistaken for going in circles, while `red — arrange your resource slots` is
 * byte-identical every time you re-enter it, which is exactly the loop this catches.
 *
 * **The order is what makes it usable, and that took two wrong versions to see.** A plain set says
 * "you have been here before" and nothing else — so it condemned `Done` (which returns to the
 * Prelude, also already asked) exactly as hard as the pointless swap that never leaves. Both
 * re-enter; only one is going backwards. Positions give the difference: unwinding to an *earlier*
 * question is how a sub-decision ends, and re-entering one at the same depth or deeper is how a bot
 * goes in circles.
 *
 * **Scoped to the turn, and that scope is load-bearing.** Kept for the whole game it would mark
 * every prompt a faction has ever seen, and since most pip actions lead to a prompt some earlier
 * turn also produced, the bot would start preferring whatever ends its turn — feeding the very
 * passing bug this work exists to fix. Within one turn, prompts either carry progress or genuinely
 * repeat, so the signal is clean.
 *
 * **The turn it belongs to is carried here, and `stepBot` resets on its own.** Leaving that to
 * callers is what makes the scope silently wrong: the obvious boundary — the acting seat changing —
 * is not one. A faction whose turn ends a round then *leads* the next, so two of its turns run
 * back to back with nobody else asked between them. That version merged them, marked a prompt from
 * the previous turn as already-seen, and left the bot with nothing eligible. Three callers thread
 * this; none of them should have to know that.
 */
export interface AskedThisTurn {
  /** Which turn these belong to; a different one starts over. */
  readonly turn: string
  /** Prompt to the position it was first asked at, within this turn. */
  readonly prompts: ReadonlyMap<string, number>
  /**
   * Movement legs already taken this turn, oldest first. What a "don't undo your own move" term
   * reads: the prompts above encode which *questions* were asked, never which systems the fleet
   * came from, and the circling bug lived exactly in that blindness. Catapult continuations are
   * legs too (`legOf`).
   */
  readonly moves: readonly { from: string; to: string }[]
  /**
   * What this seat did from each position it came *back* to this turn: the position (`positionKey`)
   * to the actions taken from it, by name. A position met a second time has gone full circle, and
   * `stepBot` does not offer the bot the way round again.
   *
   * Optional so a caller holding an older value — a Worker's request, a test's literal — still
   * means "nothing yet".
   */
  readonly taken?: ReadonlyMap<string, readonly string[]>
}

export const NO_ASKS: AskedThisTurn = { turn: '', prompts: new Map(), moves: [] }

/** The parts of the state that only record how the position was reached. */
const NOT_THE_POSITION = new Set<string>(['log', 'journal'])

/** A tracker's locations and what each holds, both sorted. */
function trackerKey(tracker: Tracker): string {
  return [...tracker.contents.entries()]
    .filter(([, held]) => held.length > 0)
    .map(([location, held]) => `${location}=${[...held].sort().join(',')}`)
    .sort()
    .join('|')
}

/**
 * A question and the position it is asked in, as one string: equal for two asks exactly when the
 * game is in the same place — the same state, the same question, the same answers on offer.
 *
 * **Everything the game goes on from is in it.** The state, less the log and the journal, which
 * only record how it got here; and the answers, because the pips a turn has left ride in them and
 * not in the state. A first version read the board alone, and a battle whose dice all missed left
 * the board as it was: the battle after it was not on offer, with a pip to spend and new dice to
 * roll. That changed 762 games in 2,848 (docs/19 section 28). So the generator is in the key, and
 * a turn that has rolled since is somewhere new.
 *
 * Trackers are read as what each location holds, in no order, because a ship that left a system
 * and came back sits last in its list and is the same fleet. **Tokens keep their names**: reading a
 * resource token as its resource would call two arrangements of the same resources one position,
 * and a bot shuffling like tokens between slots — which the bots do, a few times, and then stop —
 * would be cut short, in a turn that was going to end. A real cycle comes back token for token: a
 * trade through the supply returns the token it sent.
 *
 * Hashed (cyrb53) so the turn's memory stays a few bytes a position: it crosses to the web app's
 * Worker with every decision. Two positions sharing a hash would cost a bot one option for the
 * rest of one turn, at odds of one in 2^53.
 */
function positionKey(prompt: string, offered: readonly Action[], state: GameState): string {
  const parts: string[] = [prompt, JSON.stringify(offered)]
  for (const [field, value] of Object.entries(state)) {
    if (NOT_THE_POSITION.has(field)) continue
    const tracker = value as Partial<Tracker> | null | undefined
    if (tracker?.contents instanceof Map) {
      parts.push(field, trackerKey(tracker as Tracker))
    } else {
      parts.push(field, JSON.stringify(value) ?? '')
    }
  }
  const text = parts.join('\u0000')
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)
}

/** What an action is called in the turn's memory: its label, which names what it does. */
const nameOf = (action: Action): string => String(action['label'] ?? action.type)

/**
 * The movement leg an action chooses, or undefined: a Move's destination (`action/move-pick`) or a
 * catapult continuation's (`action/move-more`). Each is the step that picks where the fleet goes —
 * the fleet-size answer after it moves the same leg, so it is not counted again.
 *
 * **The catapult leg was missing, and a chain bounced between two gates for it.** Four-player
 * seed 77 on Board4MixUp1 ran 2-Gate to 4-Gate and back until `runBots` gave up (docs/19 section
 * 23): staying in the chain out-scores "Stop here" by the phantom pip, the 2-to-4 leg gained on
 * position, and the 4-to-2 leg won its tie on offer order. The prompt-repeat guard cannot see it,
 * because 4-to-2 lands on an *earlier* prompt — which is what unwinding looks like. A continuation
 * names only its destination, so the origin is read from where the moving group stands; adding
 * `from` to the action would change the journal's encoding.
 */
function legOf(state: GameState, action: Action): { from: string; to: string } | undefined {
  if (action.type === 'action/move-pick') {
    return { from: String(action['from']), to: String(action['to']) }
  }
  if (action.type !== 'action/move-more') return undefined
  const first = (action['group'] as readonly string[] | undefined)?.[0]
  const at = first === undefined ? undefined : locationOf(state.figures, first)
  if (at === undefined || !at.startsWith('system:')) return undefined
  return { from: at.slice('system:'.length), to: String(action['to']) }
}

/**
 * Which turn a position is in.
 *
 * Act, chapter, round and whose turn it is — the four things that change exactly when a turn does
 * and never during one.
 */
export function turnKey(state: GameState): string {
  return `${state.act}:${state.chapter}:${state.round}:${state.current ?? '-'}`
}

export interface BotStep {
  readonly result: RuleResult
  readonly decision: BotDecision
  /** Pass back into the next `stepBot` for the same faction's turn; drop it when the seat changes. */
  readonly asked: AskedThisTurn
}

/**
 * Actions that decline an optional step between choosing a card and spending its pips.
 *
 * **This couples the harness to two rule-module action types, knowingly.** The alternative is
 * recognising "the step is optional" structurally, which the engine does not express — and the cost
 * of being wrong here is small and self-limiting: `settle` only advances past an ask that offers one
 * of these, so a renamed or missing type makes it stop early and score where it used to. Degraded,
 * never incorrect.
 */
const DECLINE = ['ambition/skip-declare', 'turn/prelude-done']

/** "Keep the dice": the reroll that rerolls nothing (`offerReroll` in `rules/battle.ts`). */
const keepsDice = (action: Action): boolean =>
  action.type === 'battle/reroll' && (action['indices'] as readonly unknown[] | undefined)?.length === 0

/** A roll is offered one reroll for each source in `rerollSources`, and there are four. */
const REROLL_SOURCES = 4

/**
 * A hypothetical position moved past any reroll its faction is offered, with the dice kept
 * (`Bot.settleKeepsDice`).
 *
 * **A reroll is an optional step, and a probe took it for something else each time it met one.**
 * Skirmishers, Seeker Torpedoes, Tricky and Empath's Vision put an ask between a roll and its hits,
 * and its options carry the turn's pips. Three probes land on it:
 *
 *   - **`settle`, for a bot that stops at the first ask with pips ahead**, read it as that horizon.
 *     A pool the holder could reroll was scored before a hit landed, beside pools scored on what
 *     they did: holding Skirmishers, normal chose two assault dice where, the dice kept, it chooses
 *     five skirmish.
 *   - **`settle`, settling through actions**, answered it by one-ply probes in every sample, each
 *     landing before a hit is placed, so on nothing: about 26,000 probes at one 153-pool menu, 8 s.
 *   - **The one-ply probe inside a sub-flow** (`resolve`) counted the pips those options carry. With
 *     pips left, the pool a Battle was imagined with was the first the holder could reroll, not the
 *     first offered.
 *
 * Keeping the dice is declining, as `DECLINE` declines: the bot is asked the real question when it
 * really rolls and answers it then, on a settled lookahead. A holder's probe then takes the steps a
 * probe without the card takes, and scores every pool the same (`battle-dice.test.ts`,
 * `menu.test.ts`). Not one of `settle`'s counted steps: the hits behind a kept roll get the budget
 * any roll's do. And a kept roll is one log line past the decision's position, which is what
 * `BattleMemo` shares.
 *
 * The same knowing coupling to a rule module's action type as `DECLINE`, degraded the same way: a
 * renamed type leaves a probe where it used to stop. Measured in docs/19 section 27.
 */
function diceKept(result: RuleResult, faction: FactionId, reg: RuleRegistry): RuleResult {
  let current = result
  for (let i = 0; i < REROLL_SOURCES; i++) {
    const c = current.continue
    const keep = c.kind === 'ask' && c.faction === faction ? c.actions.find(keepsDice) : undefined
    if (keep === undefined) break
    current = advance(current.state, keep, reg)
  }
  return current
}

/**
 * Advance a hypothetical position to the point where this turn's actions actually begin.
 *
 * **The lead decision is scored at the wrong moment, and this is the fix.** `advance` stops at the
 * next ask, so probing "lead Mobilization-5" lands on the declare prompt or the Prelude — before the
 * board has moved. The card has left your hand and bought nothing yet, so every card scores as pure
 * cost while `Pass` scores as free. Measured over 12 three-player games, that produced 8 passes for
 * every lead and 2.5 mean power against the trivial bot's 10.7 (docs/19 section 2g).
 *
 * The real defect is subtler than "not far enough ahead": candidates were compared **at different
 * points in the game**. `Pass` ends your turn, so it was scored after your turn; a card was scored
 * three decisions before yours had happened. Settling puts every candidate on the same horizon —
 * the moment the turn's pips are about to be spent — which is what makes the comparison mean
 * anything.
 *
 * It declines the optional steps on the way rather than playing them well. That is deliberate: the
 * bot will be asked those questions for real and will evaluate them then, so choosing here would
 * pre-empt a decision with a guess. Declining values a card at what it is *guaranteed* to buy.
 *
 * **This is honestly no longer one-ply**, and calling it that would be a fiction (docs/19 section 2f
 * option 2). It is one decision, evaluated at a comparable horizon.
 */
/**
 * How many action pips the faction still has to spend at this ask, or 0.
 *
 * Dug out of the `turn/pips` continuation the pip options carry, the same way the action tray finds
 * it — and for the same reason: **it is not in the state**. `state.lead.pips` is the round's lead,
 * not the acting player's own card, which is exactly the mix-up that once labelled a pivoted
 * Aggression turn "Construction 2".
 *
 * `total - done + 1` because `then` describes the state *after* the pip about to be taken.
 *
 * **That `+ 1` is only right at the pip menu.** At a sub-ask of an action — "Move — choose a
 * destination", a catapult's "continue?" — the pip is already being spent, yet the sub-ask's `then`
 * carries the same `done`, so the count includes a pip that is gone: half a point at `PIP_VALUE`
 * for stopping inside a sub-flow rather than finishing it. `exact` counts it honestly. Off for
 * every bot but the ones that settle through actions (`Bot.settleActions`), because the phantom is
 * part of every shipped bot's arithmetic and the frozen baseline's.
 *
 * `exact` also counts the Prelude, where none of the card's pips is spent yet and every option —
 * or, on the arrange board and a resource spend's sub-asks, the `then` back to the Prelude —
 * carries them. Uncounted, a probe that stops in the Prelude prices an Arrange at its card's pips x
 * 0.5 below Begin, which the review found in every one of 116 Preludes it logged.
 */
function pipsAhead(cont: Continue, faction: FactionId, exact = false): number {
  if (cont.kind !== 'ask' || cont.faction !== faction) return 0
  const dig = (v: unknown, depth = 0): Record<string, unknown> | undefined => {
    if (depth > 6 || v === null || typeof v !== 'object') return undefined
    const o = v as Record<string, unknown>
    if (o['type'] === 'turn/pips' || (exact && o['type'] === 'turn/prelude')) return o
    return dig(o['then'], depth + 1)
  }
  for (const a of cont.actions) {
    if (exact && a.type.startsWith('turn/prelude') && typeof a['pips'] === 'number') return a['pips']
    const hit = dig(a['then'])
    if (hit === undefined) continue
    if (hit['type'] === 'turn/prelude') return Math.max(0, Number(hit['pips']) || 0)
    const done = Number(hit['done'])
    const total = Number(hit['total'])
    if (!Number.isFinite(done) || !Number.isFinite(total)) continue
    return Math.max(0, total - done + (exact && !isPipMenu(cont) ? 0 : 1))
  }
  return 0
}

/**
 * The ask that spends the next pip: the menu of actions the played card's suit can buy.
 *
 * Recognized by its forfeit, `turn/end` ("End turn (forfeit N)"), which the engine offers at that
 * menu and at no other ask. The same knowing coupling to a type string as `DECLINE`, and degraded
 * the same way: a renamed type makes `settle` play on past the menu until another exit stops it.
 */
function isPipMenu(cont: Continue): boolean {
  return cont.kind === 'ask' && cont.actions.some((a) => a.type === 'turn/end')
}

/**
 * Ways out of a sub-decision that finish it rather than abandon it: `Done` on the arrange board, the
 * declines, a catapult's `Stop here`. Taken when `settle` comes back to a prompt it already
 * answered, so a probe ends at the pip menu rather than mid-flow (`Bot.settleActions`).
 */
function finishes(action: Action): boolean {
  return (
    action.type === 'resources/arrange-done' ||
    DECLINE.includes(action.type) ||
    (action.type === 'action/skip' && !refuses(action))
  )
}

/** `Done` on a board that a gain opened, or undefined at any other ask. */
function arrangeDone({ state, continue: c }: RuleResult): Action | undefined {
  if (state.rulesVersion < ARRANGE_ON_GAIN_FROM || c.kind !== 'ask') return undefined
  return c.actions.find((a) => a.type === 'resources/arrange-done')
}

/**
 * How far `settle` will go before giving up and scoring where it got to.
 *
 * A guard against an unforeseen cycle rather than a budget: a real sub-flow is two or three asks
 * (choose a system, choose a target, gather dice), so anything approaching this is a loop.
 */
const SETTLE_LIMIT = 10

/**
 * How many times a random outcome is sampled before it is judged.
 *
 * One sample stops the cheating but replaces it with noise — the bot would pick a dice pool off a
 * single imaginary roll, which is worse than a human picking by odds. A handful of samples is enough
 * for more dice to beat fewer, which is the judgement that was missing. Only paid where randomness
 * is actually consumed, so ordinary Move and Build probes are unaffected.
 */
const SAMPLES = 5

/**
 * The same position with a generator that is *not* the one the game will use.
 *
 * Derived from the journal length rather than from `state.rng`, so it is reproducible on any client
 * holding the same journal — which is what keeps two clients running the bot in agreement — while
 * being independent of the roll that will really happen. The salt separates samples from each other.
 *
 * Every candidate at a decision is sampled with the *same* salts, deliberately: comparing options
 * under common random numbers is what lets a real difference between them show through the noise.
 */
/**
 * The same position with every rival's hand re-dealt from the unseen pool.
 *
 * Pool = deck + rivals' hands + rivals' face-down Copies + discard: exactly the cards `observe`
 * hides from `self`, so a sampled hand is any hand this faction cannot rule out. Sizes are
 * preserved everywhere — the count of a hand is public, its contents are not — and `self`'s own
 * hand never moves. The shuffle consumes the state's generator and the advanced generator is kept,
 * so the deal and the play that follows it draw from one derived stream. Exported for its tests.
 */
export function dealRivals(state: GameState, self: FactionId): GameState {
  const rivals = state.factions.filter((f) => f !== self)
  const hands = rivals.map((r) => [...contentsOf(state.cards, CardLocation.hand(r))])
  /*
   * A rival's Copy lies face down in their played pile (rulebook 5.2.2), as unseen as a card in
   * hand: `observe` shows the play and not the card. Left where it was, every sampled world knew
   * which cards had been copied, and so that none of them could be in a rival's hand. So each is
   * pooled, and its slot is dealt a pooled card like any other hidden place. Taken in `roundPlays`
   * order, which is public, so the same slot draws the same card in observer-identical worlds.
   */
  const faceDown = state.roundPlays.filter((p) => p.kind === 'copy' && p.faction !== self)
  const deck = [...contentsOf(state.cards, CardLocation.deck())]
  const discard = [...contentsOf(state.cards, CardLocation.discard())]
  /*
   * Sorted before shuffling, and the sort is the no-cheat property holding. Two states with the
   * same information set — same unseen cards, same sizes — can differ in which hidden zone each
   * card physically sits in, and a shuffle is order-sensitive: pool them in zone order and the
   * truth leaks through the indices, producing different deals for observer-identical worlds. The
   * test that caught this swapped one card between a rival's hand and the deck and watched the
   * replies change.
   */
  const pool = [...hands.flat(), ...faceDown.map((p) => p.cardId), ...deck, ...discard].sort()
  if (pool.length === 0) return state

  const [shuffled, nextRng] = shuffle(state.rng, pool)

  /*
   * **Everything is parked before anything is dealt, and that is the second half of the no-cheat
   * property.**
   *
   * `move` returns the tracker untouched when a card is already at its destination, so a dealt hand
   * built in place keeps whichever cards happened to be there in their original positions and
   * appends the rest. The *set* is then correct while the *order* still encodes where the cards
   * really were — and order is not cosmetic: it is the order `hand()` returns, so it is the order
   * the reply bot sees its options in, and ties break on it. Two observer-identical worlds produced
   * different leads through nothing but that.
   *
   * Parking the whole pool in `self`'s hand first makes every card arrive from somewhere else, so
   * each zone ends up in exactly the dealt order. Self's hand is the one card zone that is never
   * part of the pool, and every parked card is dealt back out again, so it holds precisely its own
   * cards when this returns.
   */
  let cards = moveAll(state.cards, pool, CardLocation.hand(self))
  let cursor = 0
  const take = (n: number): string[] => shuffled.slice(cursor, (cursor += n))
  for (let i = 0; i < rivals.length; i++) {
    cards = moveAll(cards, take(hands[i]!.length), CardLocation.hand(rivals[i]!))
  }
  /*
   * The play keeps its place in `roundPlays` and takes the dealt card's id, because the rules read
   * the card there as well as in the pile: Galactic Bards offers the ambitions of the played card's
   * strength. A play and its pile left disagreeing would be a world no game can reach.
   */
  const dealt = new Map(faceDown.map((p) => [p, take(1)[0]!]))
  for (const [p, card] of dealt) cards = moveAll(cards, [card], CardLocation.played(p.faction))
  cards = moveAll(cards, take(deck.length), CardLocation.deck())
  cards = moveAll(cards, take(discard.length), CardLocation.discard())
  const roundPlays =
    dealt.size === 0 ? state.roundPlays : state.roundPlays.map((p) => ({ ...p, cardId: dealt.get(p) ?? p.cardId }))
  return { ...state, cards, roundPlays, rng: nextRng }
}

function probeFrom(state: GameState, salt: number): GameState {
  return { ...state, rng: rng((state.journal.length + 1) * 0x9e3779b1 + salt * 0x85ebca77) }
}

/**
 * A battle's resolution as already decided at one decision, shared by every probe that rolls there.
 *
 * **Why the dice menu was slow.** Every pool on offer is probed `SAMPLES` times, and every sample
 * is settled: the roll's hits are assigned one at a time, then its raid keys spent and any stolen
 * resource made room for, each through the bot's own one-ply judgement. A 226-pool menu is 1,130
 * settled rolls of up to ten asks each: tens of seconds for one decision, against a 1.5 s bot pace.
 *
 * **Why an answer can be shared without changing it.** Every sampled roll at a decision starts from
 * the decision's own board and differs only in the generator, the dice shown (`lastRoll`), the text
 * of what the roll logged, and the counts the faces produced. Two probes that then take the same
 * path hold the same state but for those, so the bot's answer depends on the path, the options
 * offered and, once the hits are placed, the raid keys left — and on nothing else:
 *
 *   - **Not the hit counts.** They decide only which ask comes next (`offerAssign`). A hit probe
 *     moves the board the same way whatever remains to assign, and lands on another hit ask or
 *     the confirm, no pips ahead.
 *   - **Not the generator.** The probes reseed it (`probeFrom`).
 *   - **Not the dice or the log's text**, which no bot reads. `easyBot` hashes the log's *length*,
 *     and the path fixes that, since every step on it logs the same lines.
 *
 * So the answer is keyed on those (`optionKey`), and another pool, another sample, or a larger roll
 * still placing its first hits reuses it.
 *
 * Kept exact by declining what that argument does not cover. The first shared ask must be the
 * battle's first resolution ask, on the decision's own board with nothing but log lines added
 * (`rolledFrom`): one for the roll and one more for each reroll before it. The count goes on the
 * path, since the log's length is read. A roll that also changed something else, such as
 * Irregular's Weapon discard, settles alone. Sharing stops the moment the generator moves: past a
 * draw, the path no longer says what the state holds. Scoped to one decision, like `exploreCache`.
 *
 * **Measured** in docs/19 section 26: the same journals with and without it, and what stays slow.
 */
interface BattleMemo {
  /** The position being decided, which every probe's roll starts from. */
  readonly root: GameState
  /** The path and the options as `optionKey` sees them, to the index chosen. */
  readonly chosen: Map<string, number>
}

/** Asks inside a battle's resolution, whose options all carry the battle's context as `ctx`. */
const RESOLUTION = new Set(['battle/hit', 'battle/finish', 'battle/raid-take', 'battle/settle'])

/**
 * How many log lines past the memo's position `state` is, when a roll is all that happened to it:
 * the same board, object for object. One line for the roll, one more for each reroll before it.
 * `undefined` when anything else moved.
 */
function rolledFrom(state: GameState, root: GameState): number | undefined {
  const lines = state.log.length - root.log.length
  if (lines < 1) return undefined
  const keys = new Set([...Object.keys(state), ...Object.keys(root)] as (keyof GameState)[])
  for (const key of keys) {
    if (key === 'rng' || key === 'lastRoll' || key === 'log') continue
    if (state[key] !== root[key]) return undefined
  }
  return lines
}

/** Which battle a shared path belongs to: its context, less everything the roll decides. */
const battleKey = (ctx: Record<string, unknown>): string =>
  JSON.stringify(
    ['faction', 'system', 'enemy', 'razed', 'cities', 'tookTrophies', 'rifles', 'railgun', 'then'].map(
      (k) => ctx[k],
    ),
  )

/** What nothing after the hits reads in the battle's context: the faces and the hit counts. */
const UNREAD = new Set(['dice', 'intercepted', 'self', 'ships', 'buildings'])

/**
 * An option as the memo sees it. A hit's battle context is dropped whole — the path carries the
 * battle, and none of the rest matters to a hit. Anywhere else the context stays, wherever it is
 * nested, less `UNREAD`: the raid keys and the turn to return to are what the later asks read.
 */
const optionKey = (action: Action, hit: boolean): string =>
  JSON.stringify(action, (k, v: unknown) => {
    if (k !== 'ctx') return v
    if (hit) return undefined
    return Object.fromEntries(Object.entries(v as object).filter(([f]) => !UNREAD.has(f)))
  })

/** The bot's answer on a shared path, from the memo when it has been decided before. */
function sharedChoice(
  memo: BattleMemo,
  path: readonly string[],
  at: RuleResult,
  options: readonly Action[],
  resolve: (result: RuleResult, actions: readonly Action[]) => Action,
): Action {
  const hit = options.every((a) => a.type === 'battle/hit')
  const key = [...path, '|', ...options.map((a) => optionKey(a, hit))].join('\n')
  const known = memo.chosen.get(key)
  if (known !== undefined) return options[known]!
  const action = resolve(at, options)
  const i = options.indexOf(action)
  if (i !== -1) memo.chosen.set(key, i)
  return action
}

/** What a bot asks `settle` to resolve rather than decline or stop at. */
interface SettleOptions {
  /** `Bot.settleDeclares`: resolve the declare prompt instead of declining it. */
  readonly declares?: boolean
  /** `Bot.settleActions`: play a pip-funded action through to the next pip menu. */
  readonly actions?: boolean
  /** `Bot.settleKeepsDice`: pass a reroll the faction is offered, the dice kept (`diceKept`). */
  readonly keepDice?: boolean
  /** The prompt being decided, counted as already answered (`actions` only). */
  readonly from?: string
  /** The turn being decided (`turnKey`); a line stops where it ends (`actions` only). */
  readonly turn?: string
}

function settle(
  result: RuleResult,
  faction: FactionId,
  reg: RuleRegistry,
  resolve: (result: RuleResult, actions: readonly Action[]) => Action,
  opts: SettleOptions = {},
  battles?: BattleMemo,
): RuleResult {
  let current = result
  const through = opts.actions === true
  /*
   * Prompts already resolved inside this settle, so a sub-flow that can be re-entered — arranging
   * resource slots, which offers value-neutral swaps forever — costs one step rather than the whole
   * budget. `stepBot`'s own history cannot help here: none of this is happening in the real game.
   *
   * Settling through actions also counts the question being decided, and a line that comes back to
   * it stops there: the candidate led back to its own question, which `stepBot` reports as a repeat
   * so the gate can rule it out unless it gained something. Without the count every candidate at
   * the arrange board re-decided that board inside its own probe, at a cost that grew with the
   * square of the options — a median 3.1 s per four-player arrange decision in the review's
   * scratch build. Without the stop, an Arrange from the Prelude played on through `Done` and Begin
   * to exactly where Begin goes, tied it, and won on offer order — forever, where Begin itself ends
   * the game (docs/19 section 24).
   */
  const visited = new Set<string>(through && opts.from !== undefined ? [opts.from] : [])
  /*
   * This settle's path since a battle's resolution began, while it can share it (`BattleMemo`):
   * `undefined` before the first resolution ask, `null` once it cannot.
   */
  let shared: { readonly path: string[]; readonly rng: GameState['rng'] } | null | undefined

  for (let i = 0; i < SETTLE_LIMIT; i++) {
    // Before the horizon below, which a reroll ask would otherwise be read as.
    if (opts.keepDice === true) current = diceKept(current, faction, reg)
    /*
     * The board a gain opens (`rules/gains.ts`), whoever took it, is passed with `Done`. The tokens
     * have landed in their dearest slots, and candidates are compared on what they gained, not on
     * how each would set it out. The arranging is decided when the board is asked for real.
     */
    const passed = arrangeDone(current)
    if (passed !== undefined) {
      if (shared !== undefined && shared !== null) shared.path.push(optionKey(passed, false))
      current = advance(current.state, passed, reg)
      continue
    }
    const c = current.continue
    if (c.kind !== 'ask' || c.faction !== faction) return current
    /*
     * Settling through actions, the turn is the outer horizon even when the same seat is asked
     * next: a two-player follower who leads the next round, or a Begin that ends a turn with no
     * legal action. Played on, such a line reached that seat's next Prelude, whose prompt is this
     * one's word for word, and read as coming back here — so Begin was ruled out with the Arrange
     * beside it, and the bot arranged and pressed Done for the rest of the game.
     */
    if (through && opts.turn !== undefined && turnKey(current.state) !== opts.turn) return current
    /*
     * The horizon: the turn's actions are about to be spent, which is what candidates are compared
     * at. Settling through actions moves it to the *next* pip menu, so Move, Build, Tax, Influence,
     * Secure and Battle are each scored on the board they leave instead of all tying on the board as
     * it was (docs/19 section 24).
     */
    if (pipsAhead(c, faction) > 0 && (!through || isPipMenu(c))) return current

    /*
     * Sharing (`BattleMemo`) starts at a battle's first resolution ask and lasts while the
     * generator stands still. Every step from there goes onto the path — the answers `choose`
     * gives, the declines, and the exit a repeated prompt takes below — so a shared path is the
     * settle's own, step for step.
     */
    const resolution = c.actions.every((a) => RESOLUTION.has(a.type))
    if (battles !== undefined && shared === undefined && resolution) {
      const ctx = c.actions[0]!['ctx'] as Record<string, unknown>
      const start = current.state
      const lines = rolledFrom(start, battles.root)
      shared = lines === undefined ? null : { path: [battleKey(ctx), `+${lines}`], rng: start.rng }
    } else if (shared !== undefined && shared !== null && shared.rng !== current.state.rng) {
      shared = null
    }
    const at = current
    const path = shared?.path
    const choose = (options: readonly Action[]): Action =>
      battles === undefined || path === undefined
        ? resolve(at, options)
        : sharedChoice(battles, path, at, options, resolve)
    const take = (action: Action): void => {
      path?.push(optionKey(action, action.type === 'battle/hit'))
      current = advance(at.state, action, reg)
    }

    if (c.prompt !== undefined && visited.has(c.prompt)) {
      /*
       * Back at a question already answered: stop — or, settling through actions and anywhere but
       * the question being decided, finish the sub-decision and carry on to the pip menu, so a swap
       * on the arrange board is scored as that swap and then `Done`.
       */
      const exit = through && c.prompt !== opts.from ? c.actions.find(finishes) : undefined
      if (exit === undefined) return current
      take(exit)
      continue
    }
    if (c.prompt !== undefined) visited.add(c.prompt)

    /*
     * `Bot.settleDeclares`. The declare prompt is resolved by the bot's own one-ply judgement, so a
     * card is valued at the better of declining and its best declaration — the probe sees the
     * marker the card would win, not only `declareReadiness`'s charge for holding it. Farseers'
     * look, which follows a declaration, is still declined: it lists a rival's real hand, which a
     * probe on the true state must not read.
     */
    if (opts.declares === true) {
      const skip = c.actions.find((a) => a.type === 'ambition/farseers-skip')
      if (skip !== undefined || c.actions.some((a) => a.type === 'ambition/declare')) {
        take(skip ?? choose(c.actions))
        continue
      }
    }

    /*
     * Decline optional steps, resolve mandatory ones.
     *
     * Declining is right for a step the bot will be asked for real and can evaluate then — the
     * declare prompt, the Prelude — where choosing here would pre-empt a real decision with a guess.
     * A *sub-flow* is different: "Battle — choose a system" is not a separate decision, it is the
     * rest of the one being scored, and stopping there is what made Battle, Move, Build and Secure
     * score identically. All of them lead to a sub-ask before the board has moved, so they tied and
     * offer order decided: the bot battled because Battle was listed first and never once secured a
     * court card, though it was offered 15 times a game.
     *
     * **For pip-funded actions this never runs.** Every sub-ask reached from the pip menu carries
     * `then` -> `turn/pips`, so the `pipsAhead` check above returns before this line, and Move,
     * Build, Tax, Influence, Secure and Battle still tie at the pip menu — the first offer wins about
     * 98% of the time. What reaches the resolution below is sub-asks with no pip continuation, such
     * as a Prelude spend's. Section 2j's secures came through that route. Changing it changes every
     * bot that shares this harness, the frozen baseline included, so the fix is an opt-in flag,
     * `Bot.settleActions` (docs/19 sections 22 and 24).
     */
    take(c.actions.find((a) => DECLINE.includes(a.type)) ?? choose(c.actions))
  }
  return current
}

/**
 * Every outcome worth weighing for one action, as this bot would see them.
 *
 * One sample unless the action actually consumed randomness — detected by the generator having
 * moved, which is exact and costs nothing, rather than by guessing from the action's type.
 */
function sampleOutcomes(
  state: GameState,
  action: Action,
  reg: RuleRegistry,
  faction: FactionId,
): readonly ObservedState[] {
  const base = probeFrom(state, 0)
  const first = advance(base, action, reg)
  const out = [observe(first.state, faction)]
  // The generator moving is what "random" means here; a Move or a Build leaves it untouched.
  if (first.state.rng.seed === base.rng.seed) return out
  for (let i = 1; i < SAMPLES; i++) {
    try {
      out.push(observe(advance(probeFrom(state, i), action, reg).state, faction))
    } catch {
      // A sample that cannot be applied is dropped rather than allowed to sink the whole candidate.
    }
  }
  return out
}

/**
 * The extra settled samples for a random action, beyond the first the caller already has.
 *
 * `random` is the caller's reading of whether the first sample consumed randomness. For every
 * shipped bot that is the candidate action alone moving the generator; settling through actions
 * reads the whole settled line, because the dice of a pip-menu Battle are rolled three asks into
 * its sub-flow. Reading only the first step, all 15 Battles among 188 logged pip-menu probes in the
 * review were judged on a single imaginary roll.
 */
function settledSamples(
  state: GameState,
  action: Action,
  faction: FactionId,
  reg: RuleRegistry,
  resolve: (result: RuleResult, actions: readonly Action[]) => Action,
  opts: SettleOptions,
  random: boolean,
  battles?: BattleMemo,
): readonly ObservedState[] {
  if (!random) return []
  const out: ObservedState[] = []
  for (let i = 1; i < SAMPLES; i++) {
    try {
      const sample = advance(probeFrom(state, i), action, reg)
      out.push(observe(settle(sample, faction, reg, resolve, opts, battles).state, faction))
    } catch {
      // As above: a failed sample is one fewer opinion, not a reason to discard the candidate.
    }
  }
  return out
}

/**
 * How a playout picks its moves: a light, ordered preference over action types.
 *
 * **A rollout is only as good as the policy inside it**, and the first version used `trivialBot` —
 * first legal action. That is not merely weak, it is *biased*: it never taxes deliberately, never
 * builds toward anything, and takes whatever the engine happens to offer first. A rollout therefore
 * scored the position an arbitrary continuation reaches, which is why V2 came out indistinguishable
 * from V1 over 120 games. There was nothing worth simulating inside the simulation.
 *
 * **It is a preference table and not an evaluation, and that is a cost decision with evidence.** The
 * obvious fix — greedy on `valueOf`, the same function the bot decides with — was written first and
 * measured: it needs an `advance` and a full evaluation *per candidate per step*, roughly twenty
 * thousand of each per card play, and a single three-player game did not finish in ten minutes. That
 * is the standard trap with playout policies: they run tens of thousands of times, so they have to
 * be cheap in a way a decision procedure does not.
 *
 * So this ranks by what the action *is*, needing no lookahead at all. Crude, but it encodes the two
 * things `trivialBot` got wrong — it builds and taxes rather than drifting, and it plays a card
 * rather than passing — which is what a rollout needs its continuation to do before the payoff of a
 * card can show up in it.
 */
const PLAYOUT_ORDER: readonly string[] = [
  // Grow the position: buildings are the engine, and taxing is what feeds it.
  'action/build',
  'action/tax-city',
  // Court cards are lasting abilities; securing beats merely reaching for one.
  'action/secure',
  'action/influence',
  // Finish fights already started rather than leaving them half-resolved.
  'battle/roll',
  'battle/hit',
  'battle/target',
  'battle/system',
  'action/battle',
  'action/repair',
  // Then ordinary board play.
  'action/move-ships',
  'action/move-pick',
  'action/take',
  // Play a card rather than sit the round out — the whole reason V1 needed pips priced.
  'turn/lead',
  'turn/pivot',
  'turn/copy',
  'turn/surpass',
]

/** Actions that end a turn or give something up; last resort in a playout. */
const PLAYOUT_LAST: readonly string[] = ['turn/pass', 'turn/end', 'action/skip']

function playoutRank(action: Action): number {
  if (refuses(action)) return 1000
  if (PLAYOUT_LAST.includes(action.type)) return 900
  const i = PLAYOUT_ORDER.indexOf(action.type)
  return i === -1 ? 500 : i
}

/** Pick a playout move: best rank, earliest offer among equals — no lookahead, no evaluation. */
export function playoutChoice(actions: readonly Action[]): Action {
  let best = actions[0]!
  let bestRank = Number.POSITIVE_INFINITY
  for (const action of actions) {
    const rank = playoutRank(action)
    if (rank < bestRank) {
      bestRank = rank
      best = action
    }
  }
  return best
}

/**
 * Play a position forward with a cheap policy and report how it looks to `self`.
 *
 * Stops at the first of: the horizon in turns, the step ceiling, or the game ending.
 *
 * **The policy is a parameter purely so it can be held constant against the default.** Testing
 * `playoutChoice` on its own leaves the single line that calls it unverified — a mutation pointing
 * this at `actions[0]` passed every test. The first attempt at a wiring test compared this against a
 * hand-rolled loop and passed for the wrong reason: the loop had no turn horizon, so the two
 * differed however the policy was wired. Same function, same horizon, different policy is the only
 * comparison that isolates it.
 */
export function playOut(
  from: RuleResult,
  self: FactionId,
  reg: RuleRegistry,
  turns: number,
  maxSteps: number,
  policy: (actions: readonly Action[]) => Action = playoutChoice,
  untilChapterEnd = false,
): ObservedState {
  let current = from
  const startedIn = turnKey(current.state)
  const startChapter = current.state.chapter
  const seen = new Set<string>([startedIn])
  let leftOwnTurn = false

  for (let i = 0; i < maxSteps; i++) {
    const c = current.continue
    if (c.kind !== 'ask') break
    /*
     * Chapter end is the point where ambitions have paid and `power` is realised, so stopping the
     * moment the chapter number moves scores the position *after* the payoff rather than before it.
     */
    if (untilChapterEnd) {
      if (current.state.chapter !== startChapter) break
    } else {
      const here = turnKey(current.state)
      if (here !== startedIn) leftOwnTurn = true
      if (leftOwnTurn) {
        seen.add(here)
        // `seen` includes your own turn, so the horizon counts turns *past* it.
        if (seen.size > turns + 1) break
      }
    }
    try {
      current = advance(current.state, policy(c.actions), reg)
    } catch {
      // A playout that cannot continue is scored where it stopped, not discarded.
      break
    }
  }
  return observe(current.state, self)
}

/**
 * Take exactly one bot decision, and apply it.
 *
 * **One action, not a whole turn.** The caller drives the loop, which is what lets the UI pace the
 * actions apart (docs/19 section 2a), the diagnostic panel pause between them (section 2e), and the
 * arena run flat out — the same function at three speeds.
 */
export function stepBot(
  result: RuleResult,
  bot: Bot,
  faction: FactionId,
  registry?: RuleRegistry,
  asked: AskedThisTurn = NO_ASKS,
): BotStep {
  if (result.continue.kind !== 'ask') {
    throw new Error('stepBot: called when the engine is not asking')
  }
  // A new turn starts over, decided here so no caller has to recognise a turn boundary.
  const turn = turnKey(result.state)
  const history = asked.turn === turn ? asked.prompts : new Map<string, number>()
  /*
   * One-ply lookahead, supplied here because only this function holds the full state. Each probe
   * uses `advance` rather than `applyExternal`: a considered-and-rejected move must not reach the
   * journal, and these are hypotheticals, not plays.
   */
  // Hoisted: one registry per decision, not one per candidate probed.
  const reg = registry ?? defaultRegistry()
  // What every candidate is played from: a mode's own secrets are dealt from what this faction
  // knows of them, or a guess at one would be tried out against the answer.
  const imagined = result.state.hooks.dealSecrets?.(result.state, faction) ?? result.state
  const asking = result.continue
  // The question being answered counts as asked, which is what makes a one-step loop a repeat.
  const seen =
    asking.prompt === undefined || history.has(asking.prompt)
      ? history
      : new Map([...history, [asking.prompt, history.size] as const])
  const depth = asking.prompt === undefined ? seen.size : (seen.get(asking.prompt) ?? seen.size)

  /*
   * How a sub-flow gets played out while scoring: the bot's own judgement, one ply deep.
   *
   * Reusing `bot.decide` rather than a separate policy keeps the two consistent — a bot that would
   * choose this system for real chooses it here — and it costs no new interface. The inner lookahead
   * deliberately does *not* settle again: without that, scoring one candidate would resolve a
   * sub-flow whose every candidate resolves a sub-flow, and the work would compound. One ply inside
   * the sub-flow is enough to tell a good target from a bad one, which is all this has to do.
   */
  const through = bot.settleActions === true
  const settling: SettleOptions = {
    ...(bot.settleDeclares === true ? { declares: true } : {}),
    ...(through ? { actions: true, turn } : {}),
    ...(through && asking.prompt !== undefined ? { from: asking.prompt } : {}),
    ...(bot.settleKeepsDice === true ? { keepDice: true } : {}),
  }
  const resolve = (at: RuleResult, options: readonly Action[]): Action => {
    /*
     * A lone option is the answer whatever the bot thinks of it, and only the answer is kept here.
     * Every settled roll ends on one, "confirm the damage", so asking the bot cost a probe and two
     * evaluations per sample of every pool.
     */
    if (options.length === 1) return options[0]!
    const shallow = (action: Action): Probe | undefined => {
      try {
        const samples = sampleOutcomes(at.state, action, reg, faction)
        const landed = advance(probeFrom(at.state, 0), action, reg)
        // A pool the holder could reroll counts the pips a pool it could not does: none, at a hit.
        const after = settling.keepDice === true ? diceKept(landed, faction, reg) : landed
        return {
          observed: samples[0]!,
          samples,
          repeats: false,
          // Settling through actions, a catapult's "continue" no longer outscores its "Stop here"
          // by the phantom half-pip alone (`pipsAhead`).
          actionsAhead: pipsAhead(after.continue, faction, through),
        }
      } catch {
        return undefined
      }
    }
    return bot.decide(observe(at.state, faction), options, shallow).action
  }

  /*
   * The V2 half: play a candidate out several times and hand back the positions.
   *
   * Built here for the same reason as `lookahead` — driving the engine needs the full state, which a
   * bot must never hold. Each sample is re-seeded from the journal so the playout is reproducible on
   * any client and independent of the roll the game will really make; without that a rollout would
   * be played against the actual future, which is docs/19 section 2k's oracle compounded over every
   * simulated turn rather than a single roll.
   *
   * **Offered at every ask; the bot decides where to spend it.** Which decisions deserve a rollout
   * is a bot's policy, not the harness's business — putting the test here made the bot's own guard
   * unreachable, which a mutation caught by passing every test with the guard removed. The harness
   * provides the capability and costs nothing until it is called.
   */
  const rollout = (action: Action, options: RolloutOptions): readonly ObservedState[] => {
    const out: ObservedState[] = []
    for (let s = 0; s < options.samples; s++) {
      try {
        const seeded = advance(probeFrom(imagined, s + 977), action, reg)
        out.push(
          playOut(
            seeded,
            faction,
            reg,
            options.lookaheadTurns,
            options.maxSteps,
            playoutChoice,
            options.untilChapterEnd === true,
          ),
        )
      } catch {
        // One fewer opinion, not a reason to drop the candidate.
      }
    }
    return out
  }

  /*
   * The V3 half: apply a whole line of this faction's answers and report where it lands.
   *
   * **The prefix cache is what makes a beam affordable, and it must be a pure optimisation.** A
   * search extends lines one action at a time, so without the cache every extension replays its
   * whole prefix — O(depth) advances per node instead of one. The cache keys on the encoded line,
   * which is exact: `encodeAction` is the journal's own serialisation, so two paths share a key
   * precisely when they are the same actions in the same order. The separator is `'\u0000'`
   * because encoded actions can themselves contain spaces (labels do), so a space-joined key made
   * two different paths collide — written as the escape sequence, never the raw byte, which turns
   * the file binary in the eyes of every grep. Scoped to this one decision, like everything else
   * built here, so no state leaks between decisions and purity holds.
   *
   * Randomness is handled the way `settledSamples` handles it: the salt-0 world answers first, and
   * if the line moved the generator it is re-applied whole under further salts — a salt whose line
   * throws is one fewer opinion. Re-applying whole rather than caching per-salt keeps the cache
   * from multiplying, and the expensive case (a line through a battle) is exactly the case where
   * honesty about odds is worth the replay.
   */
  const exploreCache = new Map<string, RuleResult>()
  const explore: Explore = (path: readonly Action[]): PathProbe | undefined => {
    if (path.length === 0) return undefined
    try {
      // Longest cached prefix, then advance the remainder — one advance per new node in a search.
      let start = 0
      let current: RuleResult | undefined
      const keys = path.map((a) => encodeAction(a))
      for (let i = path.length - 1; i >= 1; i--) {
        const hit = exploreCache.get(keys.slice(0, i).join('\u0000'))
        if (hit !== undefined) {
          start = i
          current = hit
          break
        }
      }
      let at = current ?? advance(probeFrom(imagined, 0), path[0]!, reg)
      if (current === undefined) {
        start = 1
        exploreCache.set(keys.slice(0, 1).join('\u0000'), at)
      }
      for (let i = start; i < path.length; i++) {
        at = advance(at.state, path[i]!, reg)
        exploreCache.set(keys.slice(0, i + 1).join('\u0000'), at)
      }

      const landed = observe(at.state, faction)
      const samples: ObservedState[] = [landed]
      // The generator moving is what "random" means here, exactly as `sampleOutcomes` reads it.
      if (at.state.rng.seed !== probeFrom(imagined, 0).rng.seed) {
        for (let s = 1; s < SAMPLES; s++) {
          try {
            let re = advance(probeFrom(imagined, s), path[0]!, reg)
            for (let i = 1; i < path.length; i++) re = advance(re.state, path[i]!, reg)
            samples.push(observe(re.state, faction))
          } catch {
            // One fewer opinion, not a reason to drop the line.
          }
        }
      }

      const c = at.continue
      const mine = c.kind === 'ask' && c.faction === faction
      return {
        observed: landed,
        samples,
        actions: mine ? c.actions : [],
        mine,
        ...(mine && c.prompt !== undefined ? { prompt: c.prompt } : {}),
      }
    } catch {
      return undefined
    }
  }

  /*
   * The V4 half: apply a line, then let the rivals answer it.
   *
   * ## Determinized BEFORE the path is applied, and the order is load-bearing
   *
   * Rivals must reply from **sampled** hands — their true hands are hidden from this faction, and
   * a reply computed from them is the section 2k oracle wearing cards instead of dice. The swap
   * happens on the base state, before the line is replayed on top, because the engine builds a
   * rival's ask *from their hand*: swap after landing and the pending ask still lists their true
   * cards, so the reply would either play a card the swapped hand does not hold or leak the truth
   * anyway. Swapping first, the whole machine downstream — asks included — sees only the sample.
   * This faction's own line replays identically on the swapped state, because nothing in its own
   * turn's legality reads a rival's hand.
   *
   * ## The pool is exactly this faction's information set
   *
   * Deck, every rival's hand, every rival's face-down Copy, and the discard, pooled and re-dealt
   * with sizes preserved. Those are precisely the cards `observe` hides; the face-up cards in the
   * `played` piles and the court are public and stay put.
   * A rival's sampled hand can therefore contain any card this faction cannot account for — which
   * is the honest meaning of "they could be holding anything".
   *
   * ## Replies are played by the shipped bot, on the ordinary machinery
   *
   * Each reply decision goes through `stepBot` with `standardBot` — the measured opponent, the
   * proven-terminating one — threading `AskedThisTurn` exactly as `runBots` does. The drive stops
   * when the ask returns to this faction, the game ends, or the step cap cuts it; a reply that
   * stalls is scored where it stopped rather than discarded.
   */
  const foresee: Foresee = (path, options) => {
    const out: ObservedState[] = []
    const cap = options.maxSteps ?? 200
    for (let d = 0; d < options.deals; d++) {
      try {
        /*
         * One generator per deal drives the shuffle, the replayed line and the replies alike —
         * derived from the journal, so any client reproduces it, and offset well away from the
         * salts `sampleOutcomes` and `rollout` use so the streams never collide.
         */
        const base = probeFrom(imagined, 4000 + d)
        const swapped = dealRivals(base, faction)
        let at: RuleResult = { ...result, state: swapped }
        for (const a of path) at = advance(at.state, a, reg)

        /*
         * The drive ends at the Nth **fresh return** of control — a transition from someone
         * else's ask (or the start) back to this faction's. Counting transitions rather than
         * self-asks is load-bearing: during this faction's own played-through turn every ask is
         * its own, and counting those would end a `rounds: 2` drive on the second prompt of its
         * own prelude instead of a round later.
         *
         * `rounds: 1` breaks before stepping this faction at all, exactly as this loop always
         * did. Deeper horizons step *everyone* with the same reply policy — a deliberately weaker
         * self-model than the beam (docs/19 section 20); recursing here would multiply cost by
         * the beam's branching for a judgement section 7 says is not the binding constraint.
         */
        const rounds = options.rounds ?? 1
        let asked: AskedThisTurn = NO_ASKS
        let returns = 0
        /*
         * Starts false so an immediate self-ask counts as return #1 — a beam line can end
         * mid-turn at its depth cap, and the old loop stopped on that ask without stepping;
         * `rounds: 1` must do exactly the same.
         */
        let prevSelf = false
        for (let i = 0; i < cap; i++) {
          const c = at.continue
          if (c.kind !== 'ask') break
          const self = c.faction === faction
          if (self && !prevSelf) {
            returns++
            if (returns >= rounds) break
          }
          prevSelf = self
          const step = stepBot(at, standardBot, c.faction, reg, asked)
          at = step.result
          asked = step.asked
        }
        out.push(observe(at.state, faction))
      } catch {
        // One fewer opinion, not a reason to drop the line.
      }
    }
    return out
  }

  // Shared by every settled probe at this decision; see `BattleMemo`.
  const battles: BattleMemo = { root: imagined, chosen: new Map() }
  const lookahead = (action: Action): Probe | undefined => {
    try {
      const leg = legOf(result.state, action)
      const next = advance(probeFrom(imagined, 0), action, reg)
      const c = next.continue
      /*
       * Going in circles is landing back on a question already put this turn **without unwinding**.
       *
       * The livelock that motivated this ran Prelude → arrange → Done → Prelude: three prompts, no
       * two consecutive ones alike, so only turn-scoped history sees it at all. But history alone
       * over-fires — `Done` returns to the Prelude, which is equally "already asked" — and gating
       * the exit left the bot with nothing but swaps. Comparing *positions* separates them: `Done`
       * goes back to something earlier and is how the sub-decision finishes; the swap returns to
       * the question being answered right now and is how it never does.
       *
       * Unprompted asks abstain. The UI words those itself, so there is nothing to compare, and a
       * wrong `true` would suppress a legitimate action where a wrong `false` costs a tie-break.
       */
      const at =
        c.kind === 'ask' && c.faction === faction && c.prompt !== undefined
          ? seen.get(c.prompt)
          : undefined
      /*
       * The two halves read different positions on purpose. `repeats` asks where the game goes
       * *next*, so it uses the immediate continuation — settling first would step over the very
       * re-entry it exists to catch. The value is read after settling, because that is the horizon
       * candidates have to share to be comparable.
       */
      const settled = settle(next, faction, reg, resolve, settling, battles)
      const unmoved = probeFrom(imagined, 0).rng.seed
      const random = (through ? settled : next).state.rng.seed !== unmoved
      // Settling through actions, a line that stops back at this question repeats it (`settle`) —
      // in this turn: the next turn's Prelude carries the same prompt.
      const home =
        through &&
        asking.prompt !== undefined &&
        settled.continue.kind === 'ask' &&
        settled.continue.faction === faction &&
        settled.continue.prompt === asking.prompt &&
        turnKey(settled.state) === turn
      /*
       * `repeats` and `actionsAhead` come from the first sample alone: both are questions about the
       * shape of the game — which question comes next, how many pips are left — and neither is
       * affected by how the dice fall.
       */
      return {
        observed: observe(settled.state, faction),
        samples: [
          observe(settled.state, faction),
          ...settledSamples(imagined, action, faction, reg, resolve, settling, random, battles),
        ],
        repeats: (at !== undefined && at >= depth) || home,
        undoes:
          leg !== undefined &&
          history === asked.prompts &&
          asked.moves.some((m) => m.from === leg.to && m.to === leg.from),
        actionsAhead: pipsAhead(settled.continue, faction, through),
      }
    } catch {
      return undefined
    }
  }
  /*
   * **A turn that has come full circle does not go round again.**
   *
   * The repeat gate in the bots asks whether a repeating action gained anything, and three turns
   * got past it and never ended (docs/19 section 28): a line read at the end of a one-pip turn was
   * credited with the action after it; a trade worth nothing came out 7e-15 ahead in the sum; and
   * a forfeit the turn had already met read as unwinding. Each is a way of misjudging a repeat, and
   * there will be others. This does not judge: when the seat is back in a position it has already
   * been back in this turn (`positionKey`), whatever it did from there last time is not on offer.
   * Every return costs an option, so a cycle runs out of ways round, and nothing changes for a turn
   * that never returns to a position — which is every turn but those.
   *
   * Only for a question already put this turn, so the key is not computed otherwise, and the first
   * return is only recorded: the second is the one that is barred. Unprompted asks abstain, as
   * they do from `repeats`. If everything on offer has been tried, everything is offered.
   */
  const offered = result.continue.actions
  const before: ReadonlyMap<string, readonly string[]> =
    (asked.turn === turn ? asked.taken : undefined) ?? new Map()
  const here =
    asking.prompt !== undefined && history.has(asking.prompt)
      ? positionKey(asking.prompt, offered, result.state)
      : undefined
  const tried = here === undefined ? undefined : before.get(here)
  const open = tried === undefined ? offered : offered.filter((a) => !tried.includes(nameOf(a)))
  const decision = bot.decide(
    observe(result.state, faction),
    open.length > 0 ? open : offered,
    lookahead,
    rollout,
    explore,
    foresee,
  )
  const moves = asked.turn === turn ? asked.moves : []
  const leg = legOf(result.state, decision.action)
  const taken =
    here === undefined
      ? before
      : new Map([...before, [here, [...(tried ?? []), nameOf(decision.action)]] as const])
  return {
    result: applyExternal(result, decision.action, registry),
    decision,
    asked: {
      turn,
      prompts: seen,
      moves: leg === undefined ? moves : [...moves, leg],
      ...(taken.size === 0 ? {} : { taken }),
    },
  }
}

/**
 * Play consecutive bot decisions until a human is asked or the game ends.
 *
 * **`stuckAfter` is a safety net, not a budget**, and the distinction is worth keeping sharp — I
 * conflated them first time and the tests failed for the wrong reason. A bot that somehow fails to
 * advance the game would otherwise spin forever, which in the browser is a frozen tab rather than
 * an error, so reaching it *throws*. It should be far above any real run: an all-bot game runs to
 * thousands of actions perfectly legitimately.
 *
 * To play a bounded number of actions — a paced UI, a stepping panel — call `stepBot` in your own
 * loop. That is the caller's business, not a mode of this function.
 */
export function runBots(
  result: RuleResult,
  bots: readonly FactionId[] | undefined,
  bot: Bot | BotSeats,
  registry?: RuleRegistry,
  stuckAfter = 100_000,
): { result: RuleResult; decisions: readonly BotDecision[] } {
  const decisions: BotDecision[] = []
  let current = result
  let asked: AskedThisTurn = NO_ASKS
  for (let i = 0; i < stuckAfter; i++) {
    const faction = botToAct(current, bots)
    if (faction === undefined) return { result: current, decisions }
    const step = stepBot(current, botFor(bot, faction), faction, registry, asked)
    current = step.result
    asked = step.asked
    decisions.push(step.decision)
  }
  throw new BotStuckError(stuckAfter, botToAct(current, bots))
}

/**
 * `runBots` gave up: the bots took `stuckAfter` decisions without the game ending or reaching a
 * human. Carries the seat that was acting when it gave up, so an arena can say *which* bot looped
 * rather than only that a game did not finish.
 */
export class BotStuckError extends Error {
  constructor(
    readonly decisions: number,
    readonly faction: FactionId | undefined,
  ) {
    super(`runBots: ${decisions} consecutive bot actions without reaching a human — the bot is stuck`)
    this.name = 'BotStuckError'
  }
}

/**
 * Play at most `count` bot decisions, stopping early if a human is asked or the game ends.
 *
 * The bounded counterpart to `runBots`, for callers that want to advance a little: a stepping
 * diagnostic, a test that needs a game part-played. Returns quietly at the bound — reaching it is
 * the normal case, not a fault.
 */
export function stepBots(
  result: RuleResult,
  bots: readonly FactionId[] | undefined,
  bot: Bot | BotSeats,
  count: number,
  registry?: RuleRegistry,
): { result: RuleResult; decisions: readonly BotDecision[] } {
  const decisions: BotDecision[] = []
  let current = result
  let asked: AskedThisTurn = NO_ASKS
  for (let i = 0; i < count; i++) {
    const faction = botToAct(current, bots)
    if (faction === undefined) break
    const step = stepBot(current, botFor(bot, faction), faction, registry, asked)
    current = step.result
    asked = step.asked
    decisions.push(step.decision)
  }
  return { result: current, decisions }
}
