/**
 * Cancel before an action has done anything gives the pip back (`rules/cancel.ts` in the engine).
 *
 * The promise is that nothing happened, so it is checked as a property of whole games rather than
 * question by question: random players who back out of their actions often, in campaign games
 * with every fate drawn and in base games with Leaders & Lore. After each Cancel that gives the
 * pip back, the game is at the pip it was taken at, in the state it was in there, journal aside.
 * A step on the way that marks or moves anything shows up here, whichever card or fate took it.
 * And the other way round: a Cancel whose return is still marked must give the pip back, so a
 * question that kept the old Cancel shows up too.
 */

import { BACK, applyExternal, defaultRegistry, isCancelable, replayGame, startGame } from '@arcs/engine'
import type { Action, GameState, NewGameOptions, RuleRegistry, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry } from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const SEATS = ['red', 'yellow', 'blue', 'white'] as const
const ESCAPEY = /skip|cancel|back|pass|turn\/end/
const PIP = / — action \d+ of \d+ \(/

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

/** What a Cancel was backed out of: the question's first answer that is not a way out. */
const whereFrom = (actions: readonly Action[]): string =>
  actions.find((a) => !ESCAPEY.test(a.type))?.type ?? 'nothing'

/**
 * Play `options` at random for up to `steps` answers, backing out often, and check every Cancel
 * that gives the pip back. Returns where the Cancels were taken, and the game for a replay.
 */
function play(options: NewGameOptions, registry: RuleRegistry, seed: number, steps: number) {
  const random = randomOf(seed)
  const any = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)]!
  const from = new Map<string, number>()
  let r: RuleResult = startGame(options, registry)
  let menu: { state: GameState; prompt: string } | undefined
  let arranged = 0
  for (let i = 0; i < steps && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
    const ask = r.continue
    if (ask.prompt !== undefined && PIP.test(ask.prompt)) menu = { state: r.state, prompt: ask.prompt }
    const back = ask.actions.find((a) => a.type === BACK)
    // A return still marked means nothing has happened, so a Cancel going on to one gives the pip
    // back. One that spends it there is a question that kept the old Cancel.
    for (const a of ask.actions) {
      if (a['label'] === 'Cancel' && a['then'] !== undefined && isCancelable(a['then'] as Action)) {
        expect(a.type, `seed ${seed} step ${i}: ${ask.prompt}`).toBe(BACK)
      }
    }
    // The way out is drawn last, whatever a mode adds to the question.
    if (back !== undefined) expect(ask.actions.at(-1), `seed ${seed} step ${i}: ${ask.prompt}`).toBe(back)
    // The Prelude offers Arrange again after each Done, a cycle a random player can stay in.
    const open = ask.actions.filter((a) => arranged < 2 || a.type !== 'turn/prelude-arrange')
    const takes = open.filter((a) => a.type === 'action/take')
    const real = open.filter((a) => !ESCAPEY.test(a.type))
    const chosen =
      back !== undefined && random() < 0.4
        ? back
        : takes.length > 0 && random() < 0.7
          ? any(takes)
          : any(real.length > 0 && random() < 0.8 ? real : open)
    if (chosen.type === 'turn/prelude-arrange') arranged += 1
    else if (!chosen.type.startsWith('resources/arrange')) arranged = 0
    r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
    if (chosen.type !== BACK) continue

    const where = whereFrom(ask.actions)
    from.set(where, (from.get(where) ?? 0) + 1)
    expect(menu, `seed ${seed} step ${i}`).toBeDefined()
    expect(r.continue.kind === 'ask' && r.continue.prompt, `seed ${seed} step ${i}, from ${where}`).toBe(menu!.prompt)
    expect(withoutJournal(r.state), `seed ${seed} step ${i}, from ${where}`).toEqual(withoutJournal(menu!.state))
  }
  return { from, result: r }
}

describe('a Cancel before the action has done anything', () => {
  it('gives the pip back with nothing changed, in campaign games with every fate', () => {
    const registry = campaignRegistry()
    const from = new Map<string, number>()
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 6; seed++) {
        const options = campaignOptions({ factions: SEATS.slice(0, players), seed, drawFates: true })
        const game = play(options, registry, seed * 10 + players, 2500)
        for (const [k, n] of game.from) from.set(k, (from.get(k) ?? 0) + n)
        // A journal with these Cancels in it replays to the same game.
        const again = replayGame(options, game.result.state.journal, registry)
        expect(again.state.log).toEqual(game.result.state.log)
      }
    }
    // The Cancels were taken all over: the standard actions, a Battle at each of its three
    // questions, the regent's battles, Guild alternatives and the fates' own actions.
    expect([...from.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(1000)
    expect(from.size).toBeGreaterThanOrEqual(15)
    for (const where of ['action/move-pick', 'action/influence', 'battle/system', 'battle/target', 'battle/roll']) {
      expect(from.get(where), where).toBeGreaterThan(0)
    }
    expect([...from.keys()].filter((k) => k.startsWith('campaign/')).length).toBeGreaterThanOrEqual(5)
  })

  it('gives the pip back with nothing changed, in base games with Leaders & Lore', () => {
    const registry = defaultRegistry()
    const from = new Map<string, number>()
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 4; seed++) {
        const options: NewGameOptions = {
          board: players === 2 ? 'Board2MixUp1' : players === 3 ? 'Board3MixUp' : 'Board4MixUp1',
          factions: [...SEATS.slice(0, players)],
          seed,
          leadersAndLore: { expansion: true, lorePerPlayer: 3 },
        }
        const game = play(options, registry, seed * 10 + players, 2500)
        for (const [k, n] of game.from) from.set(k, (from.get(k) ?? 0) + n)
        const again = replayGame(options, game.result.state.journal, registry)
        expect(again.state.log).toEqual(game.result.state.log)
      }
    }
    expect([...from.values()].reduce((a, b) => a + b, 0)).toBeGreaterThan(500)
    expect(from.size).toBeGreaterThanOrEqual(10)
  })
})
