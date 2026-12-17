/**
 * The eight Act I fates at one table.
 *
 * Each fate's own tests seat it alone, or beside the Steward. These seat them together, where they
 * share the turn's hooks (what a declaration adds, the alternatives an action offers, what a won
 * ambition is worth), and check that none of them disturbs another.
 *
 * The four-player tables seat every pair of fates together at least once: the eight are split into
 * four pairs, and each table is two of the pairs. The three- and two-player tables put each fate
 * at every player count. Each table is played twice, once with the Leaders & Lore cards.
 */

import { GUILD_OVERSEERS, IMPERIAL_OFFICERS, applyExternal, hasGuild, metric, replayGame, rivalHoldings, startGame } from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { FATES, campaignOptions, campaignRegistry, campaignState, isFirstRegent, isRegent, objectiveOf, resolutionOf } from '../src/index.js'
import { actOneOver, atActTwo } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** The fates Act I is played with. */
type FateId = (typeof FATES)[number]
const registry = campaignRegistry()

/** What each fate's objective may advance for, as its log line names it. */
const MOVES_FOR: Readonly<Record<FateId, RegExp>> = {
  steward: /^winning \w+$/,
  founder: /^(winning \w+|the systems they control as an Outlaw)$/,
  magnate: /^(a Favor \w+ promised|a Favor of \w+ from \w+|\w+ from \w+|what \w+ gave|exporting to the Galactic Core)$/,
  advocate: /^(Recover|a Guild card that discarded itself)$/,
  caretaker: /^(winning \w+ with their Golems|\w+ spending a Golem)$/,
  partisan: /^(getting the initiative|winning \w+ without its Outrage)$/,
  admiral: /^(Imperial ships placed while winning an ambition|Trophies taken attacking with Imperial ships)$/,
  believer: /^winning \w+ with (Faithful \d on top of the Faithful stack|the Faithful stack empty)$/,
}

/** When each fate's objective may advance, read from the position before the answer that moved it. */
function mayMove(fate: FateId, before: GameState, faction: FactionId, why: string): boolean {
  switch (fate) {
    case 'steward':
      return isFirstRegent(before, faction)
    case 'founder':
      return !why.startsWith('winning') || !isRegent(before, faction)
    case 'magnate':
      return campaignState(before).summit !== undefined
    case 'advocate':
      return hasGuild(before, faction, GUILD_OVERSEERS)
    case 'admiral':
      return isRegent(before, faction)
    case 'caretaker':
    case 'partisan':
    case 'believer':
      return true
  }
}

const ADVANCED = /^(\w+) advanced their objective (\d+) for (.+): (\d+) to go$/

const [A, B, C, D, E, F, G, H] = FATES
const PAIRS: readonly (readonly FateId[])[] = [
  [A, B],
  [C, D],
  [E, F],
  [G, H],
]
const TABLES: readonly (readonly FateId[])[] = [
  ...PAIRS.flatMap((p, i) => PAIRS.slice(i + 1).map((q) => [...p, ...q])),
  ...FATES.map((_, i) => [0, 3, 6].map((k) => FATES[(i + k) % FATES.length]!)),
  ...PAIRS.map((_, i) => [FATES[i]!, FATES[i + 4]!]),
]

/**
 * A player who answers at random, but takes what a fate offers half the time, declares what it is
 * ahead in, calls a Summit now and then and lets it end, so each fate's objective has its chances.
 */
function player(state: GameState, ask: { faction: FactionId; actions: readonly Action[] }, seed: number, i: number): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const any = (list: readonly Action[], salt: number): Action => list[roll(list.length, salt)]!

  // A Summit: called one time in four, and the floor passed two times in three, as in summit.test.ts.
  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return roll(4, 1) === 0 ? call : (of('action/skip')[0] ?? call)
  const open = of('campaign/summit-negotiate')[0]
  if (open !== undefined) {
    const others = ask.actions.filter((a) => a !== open)
    return others.length > 0 && roll(3, 2) !== 0 ? any(others, 3) : open
  }
  const forces = of('campaign/summit-force')
  if (forces.length > 0) return roll(4, 4) === 0 ? of('action/skip')[0]! : any(forces, 5)
  const pass = of('campaign/summit-pass')[0]
  if (pass !== undefined) return roll(3, 6) === 0 && of('campaign/summit-deal').length > 0 ? any(of('campaign/summit-deal'), 7) : pass
  const drop = of('campaign/summit-drop')[0]
  if (drop !== undefined) {
    const adds = of('campaign/summit-add')
    const sized = of('campaign/summit-unadd').length > 0
    if (adds.length > 0 && (!sized || roll(3, 8) !== 0)) return any(adds, 9)
    return of('campaign/summit-propose')[0] ?? drop
  }
  const accept = of('campaign/summit-accept')[0]
  if (accept !== undefined) return roll(3, 10) === 0 ? of('campaign/summit-refuse')[0]! : accept

  const fated = ask.actions.filter((a) => a.type.startsWith('campaign/') || a.type === 'action/guild-alt')
  if (fated.length > 0 && roll(2, 11) === 0) return any(fated, 12)
  const takes = of('action/take')
  if (takes.length > 0 && roll(3, 13) === 0) return any(takes, 14)
  const declares = of('ambition/declare')
  const ahead = (a: Action): boolean => {
    const ambition = a['ambition'] as Ambition
    const mine = metric(state, ask.faction, ambition)
    return mine > 0 && rivalHoldings(state, ask.faction, ambition).every((v) => v < mine)
  }
  if (declares.length > 0 && roll(3, 15) !== 0) return declares.find(ahead) ?? any(declares, 16)
  const real = ask.actions.filter((a) => !/skip|cancel|back|pass|turn\/end/.test(a.type))
  return any(roll(5, 17) !== 0 && real.length > 0 ? real : ask.actions, 18)
}

/** The reasons each fate's objective moved for, across every table. */
const movedFor = new Map<FateId, Set<string>>()

describe('the eight fates together', () => {
  TABLES.forEach((table, t) => {
    const players = table.length
    const seats = SEATS.slice(0, players)
    // Each table seats its fates in a different order.
    const fates: Partial<Record<FactionId, FateId>> = Object.fromEntries(
      seats.map((seat, j) => [seat, table[(j + t) % players]!]),
    )

    it(`${players} players: ${seats.map((s) => `${s} the ${fates[s]}`).join(', ')}`, () => {
      for (const lore of [false, true]) {
        const seed = 2 * t + (lore ? 2 : 1)
        const options = campaignOptions({ factions: seats, seed, fates, ...(lore ? { expansionLore: true } : {}) })
        const at = `seed ${seed}${lore ? ' with lore' : ''}`
        let r = startGame(options, registry)

        for (let i = 0; i < 5000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          expect(ask.actions.length, `${at}, answer ${i}: ${ask.prompt}`).toBeGreaterThan(0)
          // Every option offered can be taken, checked at every fifth question.
          if (i % 5 === 0) for (const option of ask.actions) applyExternal(r, option, registry)

          const before = r.state
          r = applyExternal(r, player(r.state, ask, seed, i), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's

          const moved: Partial<Record<FactionId, number>> = {}
          for (const line of r.state.log.slice(before.log.length)) {
            const m = ADVANCED.exec(line)
            if (m === null) continue
            const faction = m[1] as FactionId
            const fate = fates[faction]!
            const why = m[3]!
            expect(why, `${at}: ${line} (the ${fate})`).toMatch(MOVES_FOR[fate])
            expect(mayMove(fate, before, faction, why), `${at}: ${line} (the ${fate})`).toBe(true)
            moved[faction] = (moved[faction] ?? 0) + Number(m[2])
            const reasons = movedFor.get(fate) ?? new Set<string>()
            movedFor.set(fate, reasons.add(why.replace(/\b(red|yellow|blue|white)\b/g, '?').replace(/^winning \w+/, 'winning')))
          }
          for (const faction of seats) {
            const was = objectiveOf(before, faction)!
            const now = objectiveOf(r.state, faction)!
            // Down only, never below 0, and by exactly what the log says.
            expect(now, `${at}: ${faction}'s objective`).toBeGreaterThanOrEqual(0)
            expect(was - now, `${at}: ${faction}'s objective moved without saying so`).toBe(moved[faction] ?? 0)
            if (hasGuild(r.state, faction, IMPERIAL_OFFICERS)) expect(isRegent(r.state, faction)).toBe(true)
          }
        }

        expect(actOneOver(r), at).toBe(true)
        expect(Object.keys(campaignState(r.state).objectives).sort()).toEqual([...seats].sort())
        for (const faction of seats) expect(resolutionOf(r.state, faction), `${at}: ${faction}`).toBeDefined()
        const again = replayGame(options, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    })
  })

  it('every fate sits at every player count, and every pair of fates at one four-player table', () => {
    for (const fate of FATES) {
      expect(new Set(TABLES.filter((t) => t.includes(fate)).map((t) => t.length))).toEqual(new Set([2, 3, 4]))
    }
    for (const [i, x] of FATES.entries()) {
      for (const y of FATES.slice(i + 1)) {
        expect(TABLES.some((t) => t.length === 4 && t.includes(x) && t.includes(y)), `${x} and ${y}`).toBe(true)
      }
    }
  })

  /*
   * The Caretaker's is left out. It moves only once a Golem is held, and a Golem is taken from a
   * gate its holder controls: in 154 games of random play, one at each table of every size, it
   * moved 4 times. Its own tests move it both ways (caretaker.test.ts).
   */
  it("every other fate's objective moved", () => {
    const expected = FATES.filter((fate) => fate !== 'caretaker')
    expect([...movedFor.keys()].filter((fate) => fate !== 'caretaker').sort()).toEqual([...expected].sort())
  })
})
