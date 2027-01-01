/**
 * Drawing the fates (campaign rulebook p6, setup 2B): "Each player draws 2 'A' Fate cards ... and
 * chooses one secretly. After everyone chooses, reveal them."
 *
 * The draw is a setup option (`drawFates`). Without it the options name the fates, as every other
 * test here does.
 */

import { applyExternal, asksOf, replayGame, startGame, takeBackLock } from '@arcs/engine'
import type { Action, FactionId, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CAMPAIGN_MODULE,
  FATE,
  FATES,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  isFirstRegent,
  objectiveOf,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const drawn = (players: number, seed: number): RuleResult =>
  startGame(campaignOptions({ factions: SEATS.slice(0, players), seed, drawFates: true }), registry)

/** Every keep answered with the option `choose` picks, and the result once setup asks something else. */
function keepAll(r: RuleResult, choose: (options: readonly Action[]) => Action = (o) => o[0]!): RuleResult {
  let next = r
  while (next.continue.kind === 'ask' && next.continue.actions[0]!.type === 'campaign/keep-fate') {
    next = applyExternal(next, choose(next.continue.actions), registry)
  }
  return next
}

const names = (fates: readonly FateId[]) => fates.map((f) => FATE[f].name)

describe('the setup option', () => {
  it('is carried in the options, and only when asked for', () => {
    const options = campaignOptions({ factions: ['red', 'yellow'], seed: 1, drawFates: true })
    expect(options.ext).toEqual({ [CAMPAIGN_MODULE]: { drawFates: true } })
    // Named fates are carried as they are, and with no draw.
    expect(campaignOptions({ factions: ['red', 'yellow'], seed: 1, fates: fatesForSeats(['red', 'yellow']) }).ext).toEqual({
      [CAMPAIGN_MODULE]: { fates: { red: 'steward', yellow: 'founder' } },
    })
  })

  it('cannot be given with named fates', () => {
    expect(() =>
      campaignOptions({ factions: ['red', 'yellow'], seed: 1, drawFates: true, fates: { red: 'steward' } }),
    ).toThrow(/drawn or named/)
  })
})

describe('drawing the fates', () => {
  it('deals each player two Fate cards, and no card to two players', () => {
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 10; seed++) {
        const { fateDraw } = campaignState(drawn(players, seed).state)
        const dealt = SEATS.slice(0, players).flatMap((f) => fateDraw[f] ?? [])
        for (const f of SEATS.slice(0, players)) expect(fateDraw[f], `${players}p seed ${seed}: ${f}`).toHaveLength(2)
        expect(new Set(dealt).size).toBe(dealt.length)
        expect(dealt.every((fate) => (FATES as readonly string[]).includes(fate))).toBe(true)
        // At four players all eight are dealt.
        if (players === 4) expect(new Set(dealt)).toEqual(new Set(FATES))
      }
    }
  })

  it('asks everyone at once, and takes their answers in any order', () => {
    const start = drawn(4, 3)
    const { fateDraw } = campaignState(start.state)
    expect(asksOf(start.continue).map((ask) => [ask.faction, ask.actions.map((a) => a['fate'])])).toEqual(
      SEATS.map((f) => [f, fateDraw[f]]),
    )
    const last = (order: readonly FactionId[]): RuleResult => {
      let r = start
      for (const [i, faction] of order.entries()) {
        expect(asksOf(r.continue).map((ask) => ask.faction)).toEqual(SEATS.filter((f) => order.indexOf(f) >= i))
        r = applyExternal(r, asksOf(r.continue).find((ask) => ask.faction === faction)!.actions[1]!, registry)
      }
      return r
    }
    const inTurn = last(SEATS)
    const mixed = last(['blue', 'white', 'red', 'yellow'])
    const table = ({ state }: RuleResult) => ({
      campaign: campaignState(state),
      pieces: [state.figures, state.resources, state.courtCards, state.cards].map((t) => t.contents),
      rng: state.rng,
    })
    expect(table(mixed)).toEqual(table(inTurn))
    expect(mixed.continue).toEqual(inTurn.continue)
    expect([...mixed.state.log].sort()).toEqual([...inTurn.state.log].sort())
  })

  it('refuses a second choice from a player who has made theirs', () => {
    const start = drawn(3, 3)
    const [, yellow] = asksOf(start.continue)
    const r = applyExternal(start, yellow!.actions[0]!, registry)
    expect(() => applyExternal(r, yellow!.actions[1]!, registry)).toThrow(/has no choice/)
  })

  it('lets a choice be taken back until the last one shows them all', () => {
    let r = drawn(3, 3)
    const locks = ['yellow', 'red', 'blue'].map((faction) => {
      const before = r
      r = applyExternal(r, asksOf(r.continue).find((a) => a.faction === faction)!.actions[0]!, registry)
      return takeBackLock(before.state, r.state, faction as FactionId) !== undefined
    })
    expect(locks).toEqual([false, false, true])
  })

  it('asks each player in turn order where they answer one at a time, offering their own two cards', () => {
    let r = drawn(4, 3)
    const { fateDraw } = campaignState(r.state)
    const asked: FactionId[] = []
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/keep-fate') {
      const ask = r.continue
      asked.push(ask.faction)
      expect(ask.actions.map((a) => a['fate'])).toEqual(fateDraw[ask.faction])
      expect(ask.prompt).toBe('Choose your fate')
      expect(ask.actions.map((a) => a['label'])).toEqual(names(fateDraw[ask.faction]!).map((n) => `Choose the ${n}`))
      r = applyExternal(r, ask.actions[1]!, registry)
    }
    expect(asked).toEqual([...SEATS])
  })

  it('names no fate until everyone has chosen, then reveals them all', () => {
    const start = drawn(3, 5)
    const dealt = campaignState(start.state).fateDraw
    const fateNames = new RegExp(`\\b(${names(FATES).join('|')})\\b`)
    let r = start
    let kept = 0
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/keep-fate') {
      r = applyExternal(r, r.continue.actions[0]!, registry)
      kept++
      if (kept < 3) {
        expect(r.state.log.filter((line) => fateNames.test(line))).toEqual([])
        expect(campaignState(r.state).fates).toEqual({})
      }
    }
    // The reveal, then each fate's setup naming it, in turn order.
    const revealedAt = r.state.log.indexOf('Everyone has chosen, and the Fate cards are revealed')
    expect(revealedAt).toBeGreaterThan(0)
    expect(r.state.log.slice(revealedAt).filter((line) => / is the /.test(line))).toEqual(
      SEATS.slice(0, 3).map((f) => `${f} is the ${FATE[dealt[f]![0]!].name}: ${FATE[dealt[f]![0]!].objective}`),
    )
    expect(r.state.log.slice(0, revealedAt).filter((line) => / chose a Fate card$/.test(line))).toEqual([
      'red chose a Fate card',
      'yellow chose a Fate card',
      'blue chose a Fate card',
    ])
  })

  it('sets each player up from the card they kept, then goes on to the placements', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const start = drawn(4, seed)
      const dealt = campaignState(start.state).fateDraw
      // Each keeps the second card, so a table that keeps the first is not all that is tested.
      const r = keepAll(start, (o) => o[1]!)
      const { fates, fateDraw } = campaignState(r.state)
      expect(fateDraw).toEqual({})
      for (const f of SEATS) {
        expect(fates[f]).toBe(dealt[f]![1])
        expect(objectiveOf(r.state, f), `seed ${seed}: ${f}`).toBeGreaterThan(0)
      }
      // The Steward takes the First Regent tile in its setup, so whoever kept it holds the tile.
      const steward = SEATS.find((f) => fates[f] === 'steward')
      if (steward !== undefined) expect(isFirstRegent(r.state, steward)).toBe(true)
      expect(r.continue.kind === 'ask' && r.continue.actions[0]!.type).toBe('campaign/place')
    }
  })

  it('refuses to keep a card the player was not dealt', () => {
    const r = drawn(2, 4)
    const ask = r.continue
    if (ask.kind !== 'ask') throw new Error('no keep was asked')
    const notDealt = FATES.find((f) => !campaignState(r.state).fateDraw[ask.faction]!.includes(f))!
    expect(() => applyExternal(r, { ...ask.actions[0]!, fate: notDealt }, registry)).toThrow()
  })

  it('deals the same cards from the same seed, and different ones from different seeds', () => {
    const deal = (seed: number) => JSON.stringify(campaignState(drawn(4, seed).state).fateDraw)
    expect(deal(7)).toBe(deal(7))
    expect(new Set([1, 2, 3, 4, 5].map(deal)).size).toBeGreaterThan(1)
  })
})

describe('whole games with drawn fates', () => {
  it('end, and replay to the same game', () => {
    for (const players of [2, 3, 4]) {
      for (const seed of [1, 2]) {
        const options = campaignOptions({ factions: SEATS.slice(0, players), seed, drawFates: true })
        let r = startGame(options, registry)
        for (let i = 0; i < 3000 && r.continue.kind === 'ask'; i++) {
          r = readOn(noSummit(r, registry), registry)
          if (r.continue.kind !== 'ask') break
          const actions = r.continue.actions
          const real = actions.filter((a) => !/skip|cancel|back|pass|turn\/end/.test(a.type))
          const pool = real.length > 0 && i % 5 !== 0 ? real : actions
          r = applyExternal(r, pool[(seed * 7 + i * 13) % pool.length]!, registry)
        }
        const at = `${players}p seed ${seed}`
        expect(r.continue.kind, at).toBe('gameOver')
        expect(Object.keys(campaignState(r.state).fates).sort(), at).toEqual(SEATS.slice(0, players).sort())
        // Each chose a fate for Act II at the Intermission (`choose-fate.test.ts`).
        expect(Object.keys(campaignState(r.state).nextFates).sort(), at).toEqual(SEATS.slice(0, players).sort())
        const again = replayGame(options, r.state.journal, registry)
        expect(again.state.log, at).toEqual(r.state.log)
        expect(campaignState(again.state), at).toEqual(campaignState(r.state))
      }
    }
  })
})
