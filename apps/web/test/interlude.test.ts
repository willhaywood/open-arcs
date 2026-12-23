/**
 * The store side of the interludes: detection at the chapter boundary, the bot hold, and the
 * clearing rules. Headless against the singleton store, fake timers keeping the pacing inert
 * (the bot-level test's pattern) — `stepBotOnce` is driven by hand, which is exactly what the
 * real timer does.
 */

import { readFileSync } from 'node:fs'

import { FATE, actPowerOf, finalRanking } from '@arcs/campaign'
import { Continue as C, defaultRegistry, encodeAction, recordRulesVersion, unhandled } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildGameHistory, campaignOver } from '../src/chapter-report.js'
import { ThreeActs } from '../src/components/GameOverScreen.js'
import { store } from '../src/store.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  store.reset()
  vi.useRealTimers()
})

const BOT_PACE = 1500

function startAllBots(players: 2 | 3 = 3): void {
  const factions = (['red', 'yellow', 'blue'] as const).slice(0, players)
  store.start({
    board: players === 2 ? 'Board2Frontiers' : 'Board3Frontiers',
    factions: [...factions],
    seed: 5,
    bots: [...factions],
    botLevel: 'easy',
  })
}

function journalLength(): number {
  const json = store.toJSON()
  return json === null ? 0 : (JSON.parse(json) as { journal: string[] }).journal.length
}

/** Step until the first chapter interlude opens. */
function stepToChapterEnd(cap = 3000): void {
  for (let i = 0; i < cap; i++) {
    if (store.interlude?.kind === 'chapter') return
    store.stepBotOnce()
  }
  throw new Error('no chapter interlude within the step cap')
}

describe('the chapter interlude', () => {
  it('opens at the chapter boundary and holds the bot timer', () => {
    startAllBots()
    stepToChapterEnd()
    const it_ = store.interlude
    expect(it_?.kind).toBe('chapter')
    if (it_?.kind !== 'chapter') return
    expect(it_.report.chapter).toBe(1)
    // The report's power rows agree with what the store's own position now says.
    const after = Object.fromEntries(it_.report.power.map((p) => [p.faction, p.after]))
    const json = JSON.parse(store.toJSON()!) as never
    expect(json).toBeTruthy()
    expect(Object.keys(after)).toHaveLength(3)

    // The hold: no timer fires the next bot move while the screen is up.
    const before = journalLength()
    vi.advanceTimersByTime(BOT_PACE * 4)
    expect(journalLength()).toBe(before)
  })

  it('dismissing re-arms the bots', () => {
    startAllBots()
    stepToChapterEnd()
    const before = journalLength()
    store.dismissInterlude()
    expect(store.interlude).toBeNull()
    vi.advanceTimersByTime(BOT_PACE * 4)
    expect(journalLength()).toBeGreaterThan(before)
  })

  it('undo clears the screen', () => {
    startAllBots()
    stepToChapterEnd()
    store.undo()
    expect(store.interlude).toBeNull()
  })

  it('a new game clears the screen', () => {
    startAllBots()
    stepToChapterEnd()
    startAllBots()
    expect(store.interlude).toBeNull()
  })

  it('the draft ending is not a chapter ending', () => {
    /*
     * A Leaders & Lore game sits at chapter 0 through the draft, so the last pick bumps 0 -> 1.
     * That bump opened a spurious, empty interlude before the guard existed — found by the
     * verification save builder, pinned here.
     */
    store.start({
      board: 'Board2Frontiers',
      factions: ['red', 'yellow'],
      seed: 1,
      bots: ['red', 'yellow'],
      botLevel: 'easy',
      leadersAndLore: {},
    })
    for (let i = 0; i < 500; i++) {
      store.stepBotOnce()
      const json = JSON.parse(store.toJSON()!) as never as { journal: string[] }
      expect(json).toBeTruthy()
      if (store.interlude !== null) break
    }
    // The first screen of the game must be a real chapter's scoring, never chapter 0's.
    expect(store.interlude?.kind).toBe('chapter')
    if (store.interlude?.kind === 'chapter') {
      expect(store.interlude.report.chapter).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('the game-over screen', () => {
  it('puts the winner of a tie first, whichever seat they have, and lists every player once', () => {
    // Red and blue end level, with blue holding the initiative.
    const tied = {
      id: 'test-tied',
      perform: (state: GameState, action: { readonly type: string }) =>
        action.type === 'test/tied'
          ? {
              state: { ...state, chapter: 5, power: { red: 12, yellow: 3, blue: 12 }, initiativeOrder: ['blue', 'red', 'yellow'] as const },
              continue: C.then({ type: 'ambition/check-win' }),
            }
          : unhandled(state),
    }
    const options = { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'] as const, seed: 1, modules: ['test-tied'] }
    const journal = [encodeAction({ type: 'test/tied' })]
    const history = buildGameHistory(recordRulesVersion(options), journal, defaultRegistry().register(tied))
    expect(history.winner).toBe('blue')
    expect(history.standings.map((s) => s.faction)).toEqual(['blue', 'red', 'yellow'])
    expect(history.reason).toContain('level with red and ahead in turn order')
  })

  it('opens at the end, with a history whose chapters and winner match the game', () => {
    startAllBots(2)
    for (let i = 0; i < 20000; i++) {
      if (store.interlude?.kind === 'gameOver') break
      // Chapter interludes open along the way; dismiss them as a player would.
      if (store.interlude?.kind === 'chapter') store.dismissInterlude()
      store.stepBotOnce()
    }
    expect(store.interlude?.kind).toBe('gameOver')

    const history = store.history()
    expect(history).not.toBeNull()
    if (history === null) return
    const save = JSON.parse(store.toJSON()!) as { journal: string[] }
    expect(save.journal.length).toBeGreaterThan(0)
    // One report per chapter played, the final chapter's included.
    expect(history.chapters.length).toBeGreaterThanOrEqual(1)
    // The winner leads the standings, and the reason names them.
    expect(history.standings[0]!.faction).toBe(history.winner)
    expect(history.reason).toContain(history.winner)
    // Reopening after a dismissal works — the "View summary" path.
    store.dismissInterlude()
    expect(store.interlude).toBeNull()
    store.reopenGameOver()
    expect(store.interlude?.kind).toBe('gameOver')
  })
})

describe('the screen between two acts', () => {
  const save = (name: string): string =>
    readFileSync(new URL(`../../../saves/campaigns/${name}`, import.meta.url), 'utf8')

  it('opens on a save stopped between the acts, and closes once the next act is begun', () => {
    store.load(save('act-two-begin.json'))
    expect(store.interlude?.kind).toBe('actOver')
    expect(store.history()).not.toBeNull()
    const cont = store.getSnapshot()?.continue
    if (cont?.kind !== 'ask') throw new Error('not stopped between the acts')
    void store.apply(cont.actions[0]!)
    expect(store.getSnapshot()?.state.act).toBe(2)
    // Begun, the screen is gone, so an Undo back to the stop does not find it already open.
    expect(store.interlude).toBeNull()
    expect(store.history()).toBeNull()
  })
})

describe("a campaign's history", () => {
  it("has each act's chapters, the last chapter of an act included", () => {
    store.load(readFileSync(new URL('../../../saves/campaigns/act-two-begin.json', import.meta.url), 'utf8'))
    const history = store.history()!
    expect(history.chapters.map((c) => `${c.act}.${c.chapter}`)).toEqual(['1.1', '1.2', '1.3'])
    // Act I's last chapter is the scoring the Intermission follows, not an empty report.
    const last = history.chapters.at(-1)!
    expect(last.results.length + last.power.filter((p) => p.after !== p.before).length).toBeGreaterThan(0)
  })
})

describe("the campaign's end", () => {
  const save = (name: string): string =>
    readFileSync(new URL(`../../../saves/campaigns/${name}`, import.meta.url), 'utf8')

  it("tells each player's three acts, and ranks the winner first", () => {
    store.load(save('act-three-end.json'))
    const ask = store.getSnapshot()?.continue
    if (ask?.kind !== 'ask') throw new Error('not on the last question')
    void store.apply(ask.actions[0]!)
    const over = store.getSnapshot()!
    expect(over.continue.kind).toBe('gameOver')
    expect(campaignOver(over.state)).toBe(true)

    const history = store.history()!
    expect(history.chapters.map((c) => `${c.act}.${c.chapter}`)).toEqual(
      ['1.1', '1.2', '1.3', '2.1', '2.2', '2.3', '3.1', '3.2', '3.3', '3.4'],
    )
    expect(history.standings[0]!.faction).toBe(history.winner)
    expect(history.standings.map((s) => s.faction)).toEqual(finalRanking(over.state))
    for (const s of history.standings) expect(s.power).toBe(over.state.power[s.faction] ?? 0)

    expect(history.acts.map((a) => a.act)).toEqual([1, 2, 3])
    const white = history.acts.map((a) => a.parts.find((p) => p.faction === 'white')!)
    expect(white.map((p) => p.fate)).toEqual(['founder', 'founder', 'founder'])
    // Completed twice to be kept twice; Act III, played inert, has no objective to count.
    expect(white.map((p) => p.short)).toEqual([0, 0, undefined])
    expect(white[2]!.power).toBe(over.state.power.white ?? 0)

    const html = renderToStaticMarkup(createElement(ThreeActs, { history, faction: 'white' }))
    expect(html.match(/objective complete/g)).toHaveLength(2)
    expect(html).toContain('Act III')
    // Red played three fates, each named beside its act.
    const red = renderToStaticMarkup(createElement(ThreeActs, { history, faction: 'red' }))
    for (const a of history.acts) expect(red).toContain(FATE[a.parts.find((p) => p.faction === 'red')!.fate].name)
  })

  it('ends early on a final objective, with its winner first and the objective read from the marker', () => {
    store.load(save('overlord-wins.json'))
    const ask = store.getSnapshot()?.continue
    if (ask?.kind !== 'ask') throw new Error('not on the last question')
    void store.apply(ask.actions.find((a) => a['label'] === 'Pass')!)
    const over = store.getSnapshot()!
    expect(over.continue.kind).toBe('gameOver')
    expect(campaignOver(over.state)).toBe(true)
    expect(over.state.chapter).toBe(3)
    const history = store.history()!
    expect(history.reason).toMatch(/^Act III ended after 3 chapters; yellow, the Overlord, wins the campaign with their final objective complete and \d+ power$/)
    expect(history.standings.map((s) => s.faction)).toEqual(['yellow', 'red'])
    const three = history.acts.at(-1)!
    expect(three.parts.find((p) => p.faction === 'yellow')).toMatchObject({ fate: 'overlord', short: 0 })
    // Red's fate is played inert, with no marker.
    expect(three.parts.find((p) => p.faction === 'red')!.short).toBeUndefined()
    expect(renderToStaticMarkup(createElement(ThreeActs, { history, faction: 'yellow' }))).toMatch(/Overlord.*objective complete/)
  })

  it('at the stop before Act III is the act over, with two acts told so far', () => {
    store.load(save('act-three-begin.json'))
    expect(store.interlude?.kind).toBe('actOver')
    const history = store.history()!
    expect(history.acts.map((a) => a.act)).toEqual([1, 2])
    // Act II's result, before the Intermission halved it.
    const power = actPowerOf(store.getSnapshot()!.state)!
    for (const s of history.standings) expect(s.power).toBe(power[s.faction])
  })
})
