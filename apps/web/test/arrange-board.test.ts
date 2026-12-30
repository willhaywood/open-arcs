/**
 * The board that a gain, or a slot covered, opens (`rules/gains.ts` in the engine): what it draws,
 * the chapter's scoring shown before one that the scoring opens, and a bot not paced through its own.
 */

import {
  ARRANGE_ON_GAIN_FROM,
  Location,
  ResourceSlot,
  advance,
  arrangeThen,
  contentsOf,
  defaultRegistry,
  gain,
  move,
  parseFigureId,
  parseResourceToken,
  slotsOf,
  startGame,
} from '@arcs/engine'
import type { FactionId, GameState, NewGameOptions, Resource, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { SlotBoard } from '../src/components/SlotBoard.js'
import { store } from '../src/store.js'

const registry = defaultRegistry()
const OPTIONS: NewGameOptions = {
  board: 'Board3MixUp',
  factions: ['red', 'yellow', 'blue'],
  seed: 5,
  rulesVersion: ARRANGE_ON_GAIN_FROM,
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  store.reset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Red holding `kinds` and nothing else; what has no slot waits for one. */
function holding(kinds: readonly Resource[]): GameState {
  const { state } = startGame(OPTIONS, registry)
  let resources = state.resources
  for (const slot of slotsOf(state, 'red')) {
    for (const token of contentsOf(resources, slot)) {
      resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
    }
  }
  for (const r of kinds) resources = gain(resources, slotsOf(state, 'red'), r, ResourceSlot.overflow('red')).tracker
  return { ...state, resources }
}

describe('the board', () => {
  const drawn = (state: GameState): string => {
    vi.stubGlobal('document', { body: {} })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const cont = arrangeThen(state, 'red', { type: 'turn/lead-main', faction: 'red' })
    return renderToStaticMarkup(createElement(SlotBoard, { state, cont }))
  }

  it('has no way to discard while everything fits', () => {
    const markup = drawn(holding(['Fuel', 'Relic']))
    expect(markup).toContain('Done')
    expect(markup).not.toContain('Return to supply')
  })

  it('has one when something has to go', () => {
    const markup = drawn(holding(['Fuel', 'Relic', 'Material', 'Psionic']))
    expect(markup).toContain('Make room first')
    expect(markup).toContain('Return to supply')
  })
})

describe('the note under it', () => {
  const note = (kinds: readonly Resource[]): string => {
    vi.stubGlobal('document', { body: {} })
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const state = holding(kinds)
    const cont = arrangeThen(state, 'red', { type: 'turn/lead-main', faction: 'red' })
    const markup = renderToStaticMarkup(createElement(SlotBoard, { state, cont }))
    return /<p class="da-note">(.*?)<\/p>/.exec(markup)![1]!
  }

  it('says what a full slot does to what lands on it: a swap, or a loss for one arriving', () => {
    const slots = slotsOf(startGame(OPTIONS, registry).state, 'red').length
    expect(note(['Fuel', 'Relic'])).toMatch(/A full slot swaps with it\.$/)
    expect(note(Array<Resource>(slots + 1).fill('Fuel'))).toMatch(/What an arriving resource lands on is discarded\.$/)
  })
})

describe('a board the scoring opens', () => {
  it('waits under the chapter report, which is shown once', () => {
    const table = holding(['Fuel', 'Relic'])
    const city = contentsOf(table.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'City')!
    const state: GameState = {
      ...table,
      figures: move(table.figures, city, Location.trophies('yellow')),
      declared: [{ ambition: 'Warlord', marker: { high: 2, low: 1 }, round: 1 }],
    }
    const prev: RuleResult = { state, continue: { kind: 'ask', faction: 'red', actions: [] } }
    store.start(OPTIONS)
    Object.assign(store, { result: advance(state, { type: 'ambition/score' }, registry) })
    ;(store as unknown as { detectInterlude: (p: RuleResult) => boolean }).detectInterlude(prev)

    const asked = store.getSnapshot()!
    expect(asked.state.chapter).toBe(1)
    const shown = store.interlude
    if (shown?.kind !== 'chapter') throw new Error('the scoring is not shown')
    expect(shown.report.results.map((r) => r.ambition)).toEqual(['Warlord'])
    store.dismissInterlude()

    if (asked.continue.kind !== 'ask') throw new Error('nobody is asked')
    const done = asked.continue.actions.find((a) => a.type === 'resources/arrange-done')
    void store.apply(done!)
    expect(store.getSnapshot()!.state.chapter).toBe(2)
    expect(store.interlude).toBeNull()
  })
})

describe('a bot asked to arrange its slots', () => {
  it('answers without the pause its other moves have', () => {
    const bots: FactionId[] = ['red', 'yellow', 'blue']
    store.start({ ...OPTIONS, bots, botLevel: 'easy' })
    const step = (): number => store.getSnapshot()!.state.journal.length
    const arranging = (): boolean => {
      const c = store.getSnapshot()!.continue
      return c.kind === 'ask' && c.actions.some((a) => a.type.startsWith('resources/arrange-'))
    }
    // Each move by the timer, until one opens a board.
    for (let i = 0; i < 400 && !arranging(); i++) {
      if (store.interlude !== null) store.dismissInterlude()
      vi.advanceTimersToNextTimer()
    }
    expect(arranging()).toBe(true)
    const before = step()
    vi.advanceTimersByTime(1)
    expect(step()).toBeGreaterThan(before)
  })
})
