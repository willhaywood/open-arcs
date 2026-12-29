/** The screens at the end of each chapter and act, opened again later (docs/10 section 2cb). */

import { readFileSync } from 'node:fs'

import { decodeAction } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TurnMeta } from '../src/components/TurnMeta.js'
import { pastScreens } from '../src/past-screens.js'
import type { PastScreen } from '../src/past-screens.js'
import { store } from '../src/store.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  store.reset()
  vi.useRealTimers()
})

const save = (name: string): string =>
  readFileSync(new URL(`../../../saves/campaigns/${name}`, import.meta.url), 'utf8')

const label = (s: PastScreen): string => `${s.act}.${s.chapter ?? 'end'}`
const listed = (): string[] => pastScreens(store.getSnapshot()!).map(label)

/**
 * What is on screen: a chapter's scoring, or an act's end with the game as it was then. A Map is
 * told by its entries, without the rule functions that each start of a game makes anew.
 */
function onScreen(): unknown {
  const it = store.interlude
  const shown = it?.kind === 'past' ? it.shown : it
  const told =
    shown?.kind === 'chapter'
      ? { report: shown.report, state: shown.prevState }
      : shown?.kind === 'act'
        ? { state: shown.end.state, history: shown.end.history }
        : { state: store.getSnapshot()!.state, history: store.history() }
  return JSON.parse(JSON.stringify(told, (_, v: unknown) => (v instanceof Map ? [...v] : v)))
}

/** Play a save from its first action, with every screen noted as it opened. */
function playThrough(json: string): Map<string, unknown> {
  const { options, journal } = JSON.parse(json) as { options: unknown; journal: string[] }
  store.load(JSON.stringify({ version: 1, options, journal: [] }))
  const shown = new Map<string, unknown>()
  for (const action of journal) {
    void store.apply(decodeAction(action))
    const it = store.interlude
    if (it === null) continue
    const { act } = store.getSnapshot()!.state
    shown.set(it.kind === 'chapter' ? label(it.report) : label({ act, chapter: null }), onScreen())
    store.dismissInterlude()
    expect(listed()).toEqual([...shown.keys()])
  }
  return shown
}

/** A base game of two easy bots, stopped as its first chapter ends. */
function toChapterEnd(): void {
  store.start({ board: 'Board2Frontiers', factions: ['red', 'yellow'], seed: 5, bots: ['red', 'yellow'], botLevel: 'easy' })
  for (let i = 0; i < 3000 && store.interlude === null; i++) store.stepBotOnce()
  expect(store.interlude?.kind).toBe('chapter')
}

describe('the screens of chapters and acts that have ended', () => {
  it('are listed as they are shown, and open again as they were', () => {
    const shown = playThrough(save('act-three-end.json'))
    // The last chapter of an act is told on the act's screen.
    expect([...shown.keys()]).toEqual(['1.1', '1.2', '1.end', '2.1', '2.2', '2.end', '3.1', '3.2', '3.3'])
    for (const screen of pastScreens(store.getSnapshot()!)) {
      store.openPast(screen)
      expect(store.interlude?.kind).toBe('past')
      expect(onScreen(), label(screen)).toEqual(shown.get(label(screen)))
      store.dismissInterlude()
      expect(store.interlude).toBeNull()
    }
  })

  it("has the game's own end too, on the screen that the end opens", () => {
    store.load(save('act-three-end.json'))
    const ask = store.getSnapshot()!.continue
    if (ask.kind !== 'ask') throw new Error('not on the last question')
    void store.apply(ask.actions[0]!)
    store.dismissInterlude()
    expect(listed().slice(-2)).toEqual(['3.3', '3.end'])
    store.openPast({ act: 3, chapter: null })
    expect(store.interlude?.kind).toBe('gameOver')
  })

  it('leaves the screen that was up to go back to', () => {
    store.load(save('act-two-begin.json'))
    expect(store.interlude?.kind).toBe('actOver')
    store.openPast({ act: 1, chapter: 1 })
    store.openPast({ act: 1, chapter: 2 })
    expect(store.interlude).toMatchObject({ kind: 'past', shown: { report: { chapter: 2 } } })
    store.dismissInterlude()
    expect(store.interlude?.kind).toBe('actOver')
  })

  it('does not go back to an act that is over once another player has begun the next', () => {
    store.load(save('act-two-begin.json'))
    store.openPast({ act: 1, chapter: 1 })
    const ask = store.getSnapshot()!.continue
    if (ask.kind !== 'ask') throw new Error('not stopped between the acts')
    void store.apply(ask.actions[0]!)
    expect(store.interlude?.kind).toBe('past')
    store.dismissInterlude()
    expect(store.interlude).toBeNull()
  })

  it('holds the bots while one is read, and lets them play on after', () => {
    toChapterEnd()
    store.dismissInterlude()
    const taken = (): number => store.getSnapshot()!.state.journal.length
    const before = taken()
    store.openPast({ act: 0, chapter: 1 })
    vi.advanceTimersByTime(20_000)
    expect(taken()).toBe(before)
    store.dismissInterlude()
    vi.advanceTimersByTime(20_000)
    expect(taken()).toBeGreaterThan(before)
  })

  it('forgets a chapter that Undo took back, and tells it as it ended the second time', () => {
    toChapterEnd()
    store.openPast({ act: 0, chapter: 1 })
    store.dismissInterlude()
    for (let i = 0; i < 40 && listed().length > 0; i++) store.undo()
    expect(listed()).toEqual([])
    store.openPast({ act: 0, chapter: 1 })
    expect(store.interlude).toBeNull()

    for (let i = 0; i < 3000 && store.interlude === null; i++) store.stepBotOnce()
    const again = onScreen()
    store.dismissInterlude()
    store.openPast({ act: 0, chapter: 1 })
    expect(store.interlude?.kind).toBe('past')
    expect(onScreen()).toEqual(again)
  })
})

describe('the way in', () => {
  const draw = (state: GameState, past: readonly PastScreen[], open: boolean): string =>
    renderToStaticMarkup(createElement(TurnMeta, { state, past, open, setOpen: () => {}, onPick: () => {} }))
  const text = (html: string): string[] => html.split(/<[^>]*>/).filter((t) => t !== '')

  it('is the caption, which is plain text until a chapter has ended', () => {
    store.load(save('act-three-end.json'))
    const { state } = store.getSnapshot()!
    expect(draw(state, [], false)).not.toContain('<button')
    const closed = draw(state, pastScreens(store.getSnapshot()!), false)
    expect(closed.match(/<button/g)).toHaveLength(1)
    expect(closed).toContain('aria-expanded="false"')
  })

  it('lists the chapters under their acts, and a base game with no act', () => {
    store.load(save('act-three-end.json'))
    const result = store.getSnapshot()!
    const list = (html: string): string[] => text(html.slice(html.indexOf('past-list')))
    expect(list(draw(result.state, pastScreens(result), true)).slice(1)).toEqual([
      'Act I', 'Chapter I', 'Chapter II', 'End of the act',
      'Act II', 'Chapter I', 'Chapter II', 'End of the act',
      'Act III', 'Chapter I', 'Chapter II', 'Chapter III',
    ])
    const over = { ...result.state, act: 0, isOver: true }
    const base = [{ act: 0, chapter: 1 }, { act: 0, chapter: null }]
    expect(list(draw(over, base, true)).slice(1)).toEqual(['Chapter I', 'End of the game'])
  })
})
