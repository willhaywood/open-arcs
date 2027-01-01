/**
 * The store honors `options.botLevel`.
 *
 * The engine-side ladder tests pin that `botForLevel` resolves different opponents; this pins the
 * one line that could quietly undo all of it — `store.stepBotOnce` hard-coding a bot again, which
 * is exactly what it did before levels existed. Headless on purpose: the store has no browser
 * dependencies, and driving it directly is the only way to test its wiring rather than a copy.
 */

import { readFileSync } from 'node:fs'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { store } from '../src/store.js'

// Bots always run now (the step/run toggle went with the BotPanel), so the pacing timer is armed
// by `start` itself. Fake timers keep it inert: the test still drives exactly one step.
beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** The opening bot actions under a level, read back through the journal in the save file. */
function openingUnder(botLevel?: 'easy' | 'normal' | 'hard' | 'brutal'): string[] {
  store.start({
    board: 'Board3Frontiers',
    factions: ['red', 'yellow', 'blue'],
    seed: 3,
    bots: ['red', 'yellow', 'blue'],
    ...(botLevel === undefined ? {} : { botLevel }),
  })
  for (let i = 0; i < 60; i++) store.stepBotOnce()
  const json = store.toJSON()
  expect(json).not.toBeNull()
  const journal = (JSON.parse(json!) as { journal: string[] }).journal
  expect(journal.length, 'the bots took exactly sixty actions').toBe(60)
  return journal
}

describe('store.stepBotOnce', () => {
  it('plays the level the game was started with', () => {
    /*
     * Seed 3 is the established discriminator (levels.test.ts): normal and hard first choose
     * differently at decision 24. If the store ignored botLevel these would be equal — the exact
     * regression of hard-coding standardBot.
     */
    const normal = openingUnder()
    const hard = openingUnder('hard')
    expect(hard).not.toEqual(normal)
    // And absent means normal, byte for byte — a save with no level plays today's normal.
    expect(openingUnder('normal')).toEqual(normal)
  })
})

describe('the New Game screen', () => {
  it('counts only the bots whose seats are in the game', () => {
    // Three bots of four, and then two players, had "-1 played by hand". The screen's state is the
    // component's own, so what is checked is that it never counts the bots chosen.
    const screen = readFileSync(new URL('../src/components/NewGame.tsx', import.meta.url), 'utf8')
    expect(screen).toContain('const played = seats.filter((f) => bots.includes(f))')
    expect(screen).toContain('`${players - played.length} played by hand`')
    expect(screen).not.toContain('bots.length')
  })
})
