/**
 * A game keeps the rules it began under (docs/11 section 7).
 *
 * The Act II deal draws from the fates built, so each fate built changed the deal of every game
 * already past it, and those games stopped replaying when the next one was deployed. The saves in
 * `old-saves/` were made by the engines of PR #146 (the Hegemon, rules 4) and PR #144 (the
 * Pathfinder, rules 3). Neither records a version, and neither replays under the rules after its
 * own. What each is checked against here is what its own engine made of it.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { RULES_VERSION, UNRECORDED_RULES_VERSION, applyExternal, decodeAction, loadGame, replayGame, startGame } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import type { SavedGame } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { FATE_SETS, campaignRegistry, campaignState, isBuilt, nextActPlayable } from '../src/index.js'
import { fateActOf } from '../src/fate-acts.js'

const registry = campaignRegistry()
const here = dirname(fileURLToPath(import.meta.url))
const oldSave = (name: string): string => readFileSync(join(here, 'old-saves', name), 'utf8')

/** Each old save, and what the engine it was made by made of it. */
const OLD = [
  {
    file: 'rules-4-hegemon-setup.json',
    rulesVersion: 4,
    fates: { blue: 'blight-speaker', white: 'pathfinder', red: 'pirate', yellow: 'hegemon' },
    logLength: 419,
    last: 'yellow placed 1 fresh ship at their Flagship in 5-Arrow: 6 of 6 on the map',
    ask: { faction: 'yellow', type: 'campaign/hegemon-scrap' },
  },
  {
    file: 'rules-3-pirate-setup.json',
    rulesVersion: 3,
    fates: { red: 'pirate', yellow: 'blight-speaker' },
    logLength: 270,
    last: "red's objective marker starts at 24",
    ask: { faction: 'red', type: 'campaign/flagship-place' },
  },
] as const

describe('the rules a campaign is played under', () => {
  it('builds each Act II fate from the rules it was built in, and every Act I fate from the first', () => {
    const actTwo = (v: number): string[] => FATE_SETS.B.filter((fate) => isBuilt(fate, 2, v))
    expect(actTwo(1)).toEqual(['blight-speaker'])
    expect(new Set(actTwo(2))).toEqual(new Set(['blight-speaker', 'pirate']))
    expect(new Set(actTwo(3))).toEqual(new Set(['blight-speaker', 'pirate', 'pathfinder']))
    expect(new Set(actTwo(4))).toEqual(new Set(['blight-speaker', 'pirate', 'pathfinder', 'hegemon']))
    expect(new Set(actTwo(5))).toEqual(new Set(['blight-speaker', 'pirate', 'pathfinder', 'hegemon', 'planet-breaker']))
    expect(FATE_SETS.A.every((fate) => isBuilt(fate, 1, 1))).toBe(true)
    // With no game to ask, the newest rules.
    expect(actTwo(RULES_VERSION)).toEqual(FATE_SETS.B.filter((fate) => isBuilt(fate, 2)))
  })

  for (const old of OLD) {
    it(`loads a save made under rules ${old.rulesVersion} as its own engine played it`, () => {
      const { options, result } = loadGame(oldSave(old.file), registry)
      expect(options.rulesVersion).toBe(old.rulesVersion)
      expect(result.state.rulesVersion).toBe(old.rulesVersion)
      expect(result.state.act).toBe(2)
      expect(campaignState(result.state).fates).toEqual(old.fates)
      expect(result.state.log).toHaveLength(old.logLength)
      expect(result.state.log.at(-1)).toBe(old.last)
      expect(result.continue).toMatchObject({ kind: 'ask', faction: old.ask.faction })
      expect(result.continue.kind === 'ask' && result.continue.actions[0]?.type).toBe(old.ask.type)
    })

    it(`does not replay that save under the rules after ${old.rulesVersion}, so the fallback is what loads it`, () => {
      const save = JSON.parse(oldSave(old.file)) as SavedGame
      expect(save.options.rulesVersion).toBeUndefined()
      expect(() => replayGame({ ...save.options, rulesVersion: old.rulesVersion + 1 }, save.journal, registry)).toThrow()
    })
  }

  it('replays a game that records its rules under them alone, with no fallback', () => {
    const save = JSON.parse(oldSave('rules-4-hegemon-setup.json')) as SavedGame
    const as = (rulesVersion: number): string => JSON.stringify({ ...save, options: { ...save.options, rulesVersion } })
    expect(() => loadGame(as(5), registry)).toThrow()
    expect(loadGame(as(4), registry).options.rulesVersion).toBe(4)
  })

  it('loads a game still in Act I under the unrecorded rules', () => {
    const save = readFileSync(join(here, '../../../saves/campaigns/advocate-prelude.json'), 'utf8')
    const { options, result } = loadGame(save, registry)
    expect(options.rulesVersion).toBe(UNRECORDED_RULES_VERSION)
    expect(result.state.act).toBe(1)
  })

  it('plays the next act only when every fate chosen was built under the game\'s rules', () => {
    // The four-player save at the stop between the acts, its four fates chosen.
    const save = JSON.parse(oldSave('rules-4-hegemon-setup.json')) as SavedGame
    const options = { ...save.options, rulesVersion: 4 }
    let result = startGame(options, registry)
    let between: GameState | undefined
    for (const entry of save.journal) {
      result = applyExternal(result, decodeAction(entry), registry)
      const chosen = Object.keys(campaignState(result.state).nextFates ?? {}).length
      if (result.state.act === 1 && chosen === 4) {
        between = result.state
        break
      }
    }
    expect(campaignState(between!).nextFates).toMatchObject({ yellow: 'hegemon' })
    expect(nextActPlayable(between!)).toBe(true)
    // The Hegemon was built under rules 4, so a game begun under 3 cannot play it.
    expect(nextActPlayable({ ...between!, rulesVersion: 3 })).toBe(false)
  })

  it('plays a fate built after the game began as inert', () => {
    const { result } = loadGame(oldSave('rules-3-pirate-setup.json'), registry)
    // Red is the Pirate, built from rules 2.
    expect(fateActOf(result.state, 'red')).toBeDefined()
    expect(fateActOf({ ...result.state, rulesVersion: 1 }, 'red')).toBeUndefined()
  })
})
