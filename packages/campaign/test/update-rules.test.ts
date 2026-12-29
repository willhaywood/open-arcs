/**
 * Campaigns begun under older rules and brought up to the newest partway through (docs/11 section
 * 7): the rest of the campaign is played by rules it did not begin with, to the end of Act III.
 */

import { UpdateRules, applyExternal, canUpdateRules, loadGame, serializeGame, startGame } from '@arcs/engine'
import type { Action, FactionId, NewGameOptions, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry } from '../src/index.js'

const registry = campaignRegistry()
const THREE: readonly FactionId[] = ['red', 'yellow', 'blue']
const ESCAPES = /skip|cancel|back|pass|refuse|drop/

function randomOf(seed: number): () => number {
  let x = seed
  return () => {
    x = (x + 0x6d2b79f5) >>> 0
    let t = Math.imul(x ^ (x >>> 15), 1 | x)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Slots are left as they are and Summits are passed over, and most other moves go forward. */
function choice(r: RuleResult, random: () => number): Action {
  const actions = r.continue.kind === 'ask' ? r.continue.actions : []
  const out = actions.find((a) => a.type === 'resources/arrange-done' || a.type === 'campaign/summit-pass')
  if (out !== undefined && !actions.some((a) => a.type === 'resources/arrange-discard')) return out
  const forward = actions.filter((a) => !ESCAPES.test(a.type))
  const pool = forward.length > 0 && random() < 0.8 ? forward : actions
  return pool[Math.floor(random() * pool.length)]!
}

/** A game played by chance to its end, updated at the first card played after move `at`. */
function played(options: NewGameOptions, seed: number, at: number): RuleResult {
  const random = randomOf(seed)
  let r = startGame(options, registry)
  for (let i = 0, updated = false; i < 60_000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
    const now: boolean = !updated && i >= at && canUpdateRules(r)
    r = applyExternal(r, now ? UpdateRules('yellow') : choice(r, random), registry)
    updated ||= now
  }
  return r
}

describe('a campaign updated partway through', () => {
  // The rules before version 33 have no Act III, and those before 24 fewer fates for Act II.
  it.each([
    [32, 200],
    [23, 400],
    [5, 600],
  ])('from version %i goes on to the end of Act III, and its save replays', (rulesVersion, at) => {
    const options = { ...campaignOptions({ factions: THREE, seed: 7, drawFates: true }), rulesVersion }
    const old = played(options, 7, Infinity)
    expect([old.continue.kind, old.state.act]).toEqual(['gameOver', 2])

    const over = played(options, 7, at)
    expect([over.continue.kind, over.state.act]).toEqual(['gameOver', 3])
    expect(over.state.log).toContain('yellow updated the game to the newest rules')
    expect(over.state.winners.length).toBeGreaterThan(0)
    const told = ({ state: s }: RuleResult): unknown => [s.rulesVersion, s.log, s.figures.at, s.resources.at, s.power]
    expect(told(loadGame(serializeGame(options, over), registry).result)).toEqual(told(over))
  })
})
