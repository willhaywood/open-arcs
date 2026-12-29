/**
 * Cancel before an action has done anything gives the pip back, or what was paid for the action in
 * the Prelude (`rules/cancel.ts` in the engine).
 *
 * The promise is that nothing happened, so it is checked as a property of whole games rather than
 * question by question: random players who back out of their actions often, in campaign games
 * with every fate drawn and in base games with Leaders & Lore. After each such Cancel the game is
 * at the pip or the Prelude the action was taken in, in the state it was in there, journal aside.
 * A step on the way that marks or moves anything shows up here, whichever card or fate took it.
 * A Prelude's Cancel returns to a kept position, which would hide such a step, so the state is also
 * compared at the Cancel with the one just after the payment.
 * And the other way round: a Cancel whose return is still marked must give the cost back, so a
 * question that kept the old Cancel shows up too.
 */

import {
  BACK,
  RULES_VERSION,
  UNRECORDED_RULES_VERSION,
  applyExternal,
  defaultRegistry,
  isCancelable,
  replayGame,
  startGame,
} from '@arcs/engine'
import type { Action, GameState, NewGameOptions, RuleRegistry, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry } from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const SEATS = ['red', 'yellow', 'blue', 'white'] as const
/** The rules a game begun now plays, and those of the oldest still going, which gets this too. */
const VERSIONS = [RULES_VERSION, UNRECORDED_RULES_VERSION]
const ESCAPEY = /skip|cancel|back|pass|turn\/end/
/** The two menus an action's cost is paid from: a pip, and the Prelude. */
const MENU = / — (action \d+ of \d+ \(|Prelude$)/
const BOUGHT = ['turn/prelude-spend', 'turn/prelude-spoils', 'turn/prelude-guild', 'campaign/golem-spend']
/** What else a payment sets off before the action asks: slots seen to, and where a Golem goes. */
const PAYING = /^(resources\/arrange|campaign\/golem-place)/

/** Mulberry32, so a failure here is the same failure next time. */
function randomOf(seed: number): () => number {
  let x = Math.imul(seed, 0x9e3779b1) >>> 0
  return () => {
    x = (x + 0x6d2b79f5) >>> 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const withoutJournal = (state: GameState): Omit<GameState, 'journal'> => {
  const { journal: _, ...rest } = state
  return rest
}

/** All an action can do, without what a mode marks as one begins (`BACK` clears that, above). */
const done = (state: GameState): Omit<GameState, 'journal' | 'ext'> => {
  const { journal: _, ext: __, ...rest } = state
  return rest
}

/** What a Cancel was backed out of: the question's first answer that is not a way out. */
const whereFrom = (actions: readonly Action[]): string =>
  actions.find((a) => !ESCAPEY.test(a.type))?.type ?? 'nothing'

/**
 * Play `options` at random for up to `steps` answers, backing out often, and check every Cancel
 * that gives the cost back. Returns where the Cancels were taken, what the Prelude's gave back, and
 * the game for a replay.
 */
function play(options: NewGameOptions, registry: RuleRegistry, seed: number, steps: number) {
  const random = randomOf(seed)
  const any = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!
  const from = new Map<string, number>()
  const refunds = new Map<string, number>()
  let bought = ''
  let paid: GameState | undefined
  let r: RuleResult = startGame(options, registry)
  let menu: { state: GameState; prompt: string } | undefined
  let arranged = 0
  for (let i = 0; i < steps && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
    const ask = r.continue
    if (ask.prompt !== undefined && MENU.test(ask.prompt)) menu = { state: r.state, prompt: ask.prompt }
    const back = ask.actions.find((a) => a.type === BACK)
    // A return still marked means nothing has happened, so a Cancel going on to one gives the cost
    // back. One that keeps it there is a question that kept the old Cancel.
    for (const a of ask.actions) {
      if (a['label'] === 'Cancel' && a['then'] !== undefined && isCancelable(a['then'] as Action)) {
        expect(a.type, `seed ${seed} step ${i}: ${ask.prompt}`).toBe(BACK)
      }
    }
    // The way out is drawn last, whatever a mode adds to the question.
    if (back !== undefined) expect(ask.actions.at(-1), `seed ${seed} step ${i}: ${ask.prompt}`).toBe(back)
    // The Prelude offers Arrange again after each Done, a cycle a random player can stay in.
    const open = ask.actions.filter((a) => arranged < 2 || a.type !== 'turn/prelude-arrange')
    const takes = open.filter((a) => a.type === 'action/take' || BOUGHT.includes(a.type))
    const real = open.filter((a) => !ESCAPEY.test(a.type))
    const chosen =
      back !== undefined && random() < 0.4
        ? back
        : takes.length > 0 && random() < 0.7
          ? any(takes)
          : any(real.length > 0 && random() < 0.8 ? real : open)
    if (chosen.type === 'turn/prelude-arrange') arranged += 1
    else if (!chosen.type.startsWith('resources/arrange')) arranged = 0
    if (BOUGHT.includes(chosen.type)) bought = String(chosen['pile'] ?? chosen['ability'] ?? (chosen['golem'] === undefined ? 'resource' : 'golem'))
    const asked = r.state
    r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
    // The payment, and what the owner of a city sent home then does with their slots.
    if (BOUGHT.includes(chosen.type) || PAYING.test(chosen.type)) paid = r.state
    if (chosen.type !== BACK) continue

    const where = whereFrom(ask.actions)
    from.set(where, (from.get(where) ?? 0) + 1)
    if ((chosen['then'] as Action).type === 'turn/prelude') {
      refunds.set(bought, (refunds.get(bought) ?? 0) + 1)
      expect(done(asked), `seed ${seed} step ${i}, from ${where}: only the payment made`).toEqual(done(paid!))
    }
    expect(menu, `seed ${seed} step ${i}`).toBeDefined()
    expect(r.continue.kind === 'ask' && r.continue.prompt, `seed ${seed} step ${i}, from ${where}`).toBe(menu!.prompt)
    expect(withoutJournal(r.state), `seed ${seed} step ${i}, from ${where}`).toEqual(withoutJournal(menu!.state))
  }
  return { from, refunds, result: r }
}

describe('a Cancel before the action has done anything', () => {
  it('gives the pip back with nothing changed, in campaign games with every fate', () => {
    const registry = campaignRegistry()
    const from = new Map<string, number>()
    const refunds = new Map<string, number>()
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 6; seed++) {
        const rulesVersion = VERSIONS[seed % 2]!
        const options = { ...campaignOptions({ factions: SEATS.slice(0, players), seed, drawFates: true }), rulesVersion }
        const game = play(options, registry, seed * 10 + players, 2500)
        for (const [k, n] of game.from) from.set(k, (from.get(k) ?? 0) + n)
        // A journal with these Cancels in it replays to the same game.
        for (const [k, n] of game.refunds) refunds.set(k, (refunds.get(k) ?? 0) + n)
        const again = replayGame(options, game.result.state.journal, registry)
        expect(again.state.log).toEqual(game.result.state.log)
      }
    }
    // The Cancels were taken all over: the standard actions, a Battle at each of its three
    // questions, the regent's battles, Guild alternatives and the fates' own actions.
    expect([...from.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(1000)
    // Purchases of the Prelude among them, and the resource given back.
    expect(refunds.get('resource')).toBeGreaterThan(100)
    // And a Guild card that asks where to place its ships. An Awake Golem comes up too seldom to
    // count on: `caretaker.test.ts` has those.
    expect(refunds.get('ships')).toBeGreaterThan(0)
    expect(from.size).toBeGreaterThanOrEqual(15)
    for (const where of ['action/move-pick', 'action/influence', 'battle/system', 'battle/target', 'battle/roll']) {
      expect(from.get(where), where).toBeGreaterThan(0)
    }
    expect([...from.keys()].filter((k) => k.startsWith('campaign/')).length).toBeGreaterThanOrEqual(5)
  })

  it('gives the pip back with nothing changed, in base games with Leaders & Lore', () => {
    const registry = defaultRegistry()
    const from = new Map<string, number>()
    const refunds = new Map<string, number>()
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 4; seed++) {
        const options: NewGameOptions = {
          board: players === 2 ? 'Board2MixUp1' : players === 3 ? 'Board3MixUp' : 'Board4MixUp1',
          factions: [...SEATS.slice(0, players)],
          seed,
          leadersAndLore: { expansion: true, lorePerPlayer: 3 },
          rulesVersion: VERSIONS[seed % 2]!,
        }
        const game = play(options, registry, seed * 10 + players, 2500)
        for (const [k, n] of game.from) from.set(k, (from.get(k) ?? 0) + n)
        for (const [k, n] of game.refunds) refunds.set(k, (refunds.get(k) ?? 0) + n)
        const again = replayGame(options, game.result.state.journal, registry)
        expect(again.state.log).toEqual(game.result.state.log)
      }
    }
    expect([...from.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(500)
    // A trophy or a captive comes up too seldom to count on: `lore-ambition.test.ts` has those.
    expect(refunds.get('resource')).toBeGreaterThan(60)
    expect(refunds.get('ships')).toBeGreaterThan(0)
    expect(refunds.get('farseers')).toBeGreaterThan(0)
    expect(from.size).toBeGreaterThanOrEqual(10)
  })
})
