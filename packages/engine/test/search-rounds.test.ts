/**
 * Cross-round foresight (`ForeseeOptions.rounds`, `replies.rounds` — search-v5).
 *
 * The reply drive historically stopped at the first return of control; `rounds: 2` plays through
 * the actor's own next turn (by the same reply policy) and the rivals' answer to it. Built for the
 * docs/19 section 18 game, where the winning card play's entire value lives in the next round —
 * initiative retained into a lead that declares Empath and consumes the last worthwhile marker —
 * and section 19 proved no end-of-turn feature can substitute.
 *
 * The pin here was the section 18 position itself, adjudicated by the section 17 oracle: at game
 * 44 step 505, `Pass` and `Lead Mobilization-5` rolled out 12/12 for red and
 * `Lead Administration-4` 0/12, with every same-horizon configuration preferring the 0/12 move.
 *
 * **Re-derived twice since.** The docs/21 A1+A2 build rules and then the docs/22 round-end
 * discard fix each re-dealt every driven game, so the historical position is unreachable. The
 * same 12-salted-rollout oracle re-adjudicated every late red lead menu in the current drive: the
 * game now resolves early — one chapter-4 menu is lost whatever red leads (all 0-1/12), the
 * rest are won whatever red leads (12/12) — and the least vacuous is **step 429, chapter 4**,
 * where `Lead Mobilization-2` and `Lead Administration-4` roll out 12/12 and `Pass` 11/12. The
 * plain-horizon bot also picks a winning move there, so the original v4-blunder contrast no
 * longer reproduces in this game — the feature's discriminating evidence stays in docs/19
 * sections 18-19; this test is its regression floor: the shipped cross-round bot must keep
 * choosing an oracle-winning move.
 *
 * **Re-derived a third time** for the raid-overflow rules fix (a raided resource stolen into a
 * full row now waits in overflow instead of vanishing to the supply). Game 44 stopped holding any
 * adjudicable position at all: its one remaining late menu is lost whatever red leads (0/12
 * across the board), and its chapter-2 menus are contested middlegames (best option 16/48) where
 * a standard-bot rollout oracle is not an authority — near-decided positions are the only ones
 * whose adjudication is continuation-policy-proof. The same protocol swept the neighboring
 * arena games and found the pin in **game 41: step 283, chapter 3, the hard seat is yellow**
 * (seat rotation), where the menu splits cleanly at 48 salts — `Lead Construction-5` 40/48 and
 * `Pass` 40/48 against `Lead Aggression-6` and `Lead Aggression-4` at 3/48 each.
 *
 * **That oracle was not honest about hidden information** (docs/19 section 22): each rollout was
 * re-salted dice on the *true* state, so the continuations knew the rivals' real hands and the
 * court deck's real order. Re-run with rival hands re-dealt, the same position comes out
 * Construction-5 5/16, Pass 3/16, Aggression-6 2/16 — no longer decided. So this is a regression
 * floor for the search code — the shipped cross-round bot keeps choosing what it chose — and not
 * evidence that the choice is right.
 *
 * **Re-derived a fourth time** when the two-player ambition boxes took their six tokens out of the
 * supply, which re-dealt every two-player game. Game 41 now ends in chapter 2, and its one clear
 * menu (step 117) is not a clean split at 48 salts: Administration-4 and -3 37/48, Pass 33/48,
 * Construction-2 23/48, Aggression-5 18/48, Aggression-3 2/48, with the cross-round bot choosing
 * Aggression-5. The same 12-salt screen over games 36-47 (chapter 2 on) found no split as clean as
 * the last pin's. Of its two best, game 42 step 345 (chapter 4, red) went Administration-3 and -2
 * 38/48, Aggression-6 23/48, Aggression-3 12/48, Pass 2/48, with the bot choosing Aggression-6;
 * and **game 45 step 290** (chapter 3, the hard seat yellow) went Mobilization-6 and -5 41/48
 * against Pass 28/48, with the bot choosing Mobilization-6. The pin is game 45. That the bot chose
 * a middling lead at the other two is recorded here, not tested: with the oracle as it is, it is
 * not evidence either way.
 */

import { describe, expect, it } from 'vitest'

import {
  botToAct,
  defaultRegistry,
  searchBot,
  seatsForGame,
  seedForGame,
  standardBot,
  startGame,
} from '../src/index.js'
import { NO_ASKS, stepBot } from '../src/ai/play.js'
import type { AskedThisTurn } from '../src/ai/play.js'
import type { FactionId, RuleResult } from '../src/index.js'

const registry = defaultRegistry()
const TWO: readonly FactionId[] = ['red', 'yellow']

/** The re-derived oracle position: arena game 45, step 290, yellow (hard) to lead in chapter 3. */
function gamePosition(): { cur: RuleResult; asked: AskedThisTurn; f: FactionId } {
  const hard = searchBot({ width: 3, depth: 14, replies: { roots: 1, deals: 1 } })
  const seats = seatsForGame([hard, standardBot], TWO, 45)
  const seed = seedForGame(1, 45, TWO.length)
  let cur: RuleResult = startGame({ board: 'Board2Frontiers', factions: [...TWO], seed }, registry)
  let asked: AskedThisTurn = NO_ASKS
  for (let step = 0; step < 290; step++) {
    const f = botToAct(cur, TWO)
    expect(f, `the drive reached step ${step} with a bot to act`).toBeDefined()
    const s = stepBot(cur, (seats as never as Record<FactionId, typeof hard>)[f!], f!, registry, asked)
    cur = s.result
    asked = s.asked
  }
  const f = botToAct(cur, TWO)
  expect(f).toBe('yellow')
  return { cur, asked, f: f! }
}

describe('rounds defaults to the reply horizon', () => {
  it('an explicit rounds: 1 is the same bot as no rounds at all', () => {
    /*
     * Behaviour preservation beyond the untouched suite: `rounds: 1` must be byte-identical to
     * the pre-`rounds` v4, id included, so no shipped configuration moved.
     */
    const a = searchBot({ width: 3, depth: 14, replies: { roots: 1, deals: 1 } })
    const b = searchBot({ width: 3, depth: 14, replies: { roots: 1, deals: 1, rounds: 1 } })
    expect(b.id).toBe(a.id)
    const cur = startGame({ board: 'Board2Frontiers', factions: [...TWO], seed: 3 }, registry)
    const f = botToAct(cur, TWO)!
    const da = stepBot(cur, a, f, registry, NO_ASKS).decision
    const db = stepBot(cur, b, f, registry, NO_ASKS).decision
    expect(JSON.stringify(db.action)).toBe(JSON.stringify(da.action))
  })
})

describe('the cross-round horizon', () => {
  it('chooses the oracle-winning lead at the re-derived game-45 position', () => {
    /*
     * Adjudicated by rollout, not by taste: from this position `Lead Mobilization-6` and
     * `Lead Mobilization-5` each won 41 of 48 salted standard-bot continuations and `Pass` 28 of
     * 48 (re-run for the two-player ambition boxes — see the file docstring). The shipped
     * cross-round bot must keep picking one of the oracle-winning moves.
     */
    const { cur, asked, f } = gamePosition()
    const v5 = searchBot({ width: 3, depth: 14, replies: { roots: 3, deals: 2, rounds: 2 } })
    const decision = stepBot(cur, v5, f, registry, asked).decision
    expect(['Lead Mobilization-6', 'Lead Mobilization-5']).toContain(String(decision.action['label']))
  })

  it('is deterministic: the same position decides the same way twice', () => {
    const cur = startGame({ board: 'Board2Frontiers', factions: [...TWO], seed: 2 }, registry)
    const f = botToAct(cur, TWO)!
    const v5 = searchBot({ width: 3, depth: 14, replies: { roots: 3, deals: 2, rounds: 2 } })
    const a = stepBot(cur, v5, f, registry, NO_ASKS).decision
    const b = stepBot(cur, v5, f, registry, NO_ASKS).decision
    expect(JSON.stringify(a.action)).toBe(JSON.stringify(b.action))
  })
})
