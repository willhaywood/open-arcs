/**
 * The phone's tabs (docs/10 section 2ca): which one a question brings up, and that no part of them
 * reaches a larger screen. The styles are checked as text because vitest has no layout.
 */
import { startGame } from '@arcs/engine'
import type { Continue, FactionId } from '@arcs/engine'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SHORT_QUERY } from '../src/components/map-touch.js'
import { PhoneTabs, askedOn, inTray, tabUp } from '../src/components/PhoneTabs.js'
import type { Tab } from '../src/components/PhoneTabs.js'
import { gameRegistry } from '../src/registry.js'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const { state } = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 3 }, gameRegistry())

const ask = (...actions: { type: string; [k: string]: unknown }[]): Continue =>
  ({ kind: 'ask', faction: 'red' as FactionId, actions }) as Continue

describe('the tab a question brings up', () => {
  const cases: readonly (readonly [string, Continue, readonly Tab[]])[] = [
    ['a card to play', ask({ type: 'turn/lead' }), ['hand']],
    ['the Prelude', ask({ type: 'turn/prelude-spend' }, { type: 'turn/prelude-done' }), ['hand']],
    ['the actions', ask({ type: 'action/take' }, { type: 'turn/end' }), ['hand']],
    ['a list of choices', ask({ type: 'vox/done' }), ['hand']],
    ['a way out and nothing else', ask({ type: 'turn/end' }), ['hand']],
    ['a type no surface claims, which the list draws', ask({ type: 'not/claimed' }), ['hand']],
    ['an ambition to declare', ask({ type: 'ambition/declare' }, { type: 'ambition/skip-declare' }), ['ambitions']],
    ['a build on a Flagship', ask({ type: 'campaign/flagship-build', slot: 'hull', row: 'armor' }), ['players']],
    ['a system on the map', ask({ type: 'turn/ships-place' }), []],
    ['a battle, in its own window', ask({ type: 'battle/roll' }), []],
  ]
  it.each(cases)('%s', (_, cont, tabs) => {
    expect(askedOn(state, cont, true)).toEqual(tabs)
  })

  it('is none for a question somebody else is asked', () => {
    for (const [, cont] of cases) expect(askedOn(state, cont, false)).toEqual([])
  })

  it("is the hand's for an event's stop and the game's end, whoever is asked", () => {
    for (const mine of [true, false]) {
      expect(askedOn(state, ask({ type: 'campaign/event-continue' }), mine)).toEqual(['hand'])
      expect(askedOn(state, { kind: 'gameOver' } as unknown as Continue, mine)).toEqual(['hand'])
    }
  })
})

describe("the hand's own tab, on a screen too short for it under a tray", () => {
  const moves = ask({ type: 'action/take' }, { type: 'turn/end' })
  const next = ask({ type: 'turn/prelude-done' })

  it('is there for a tray of buttons, and for nothing else', () => {
    for (const cont of [moves, next, ask({ type: 'vox/done' }), ask({ type: 'turn/end' }), ask({ type: 'not/claimed' })]) {
      expect(inTray(cont)).toBe(true)
    }
    const others = ['turn/lead', 'turn/ships-place', 'ambition/declare', 'battle/roll', 'campaign/event-continue']
    for (const type of others) expect(inTray(ask({ type })), type).toBe(false)
    expect(inTray({ kind: 'gameOver' } as unknown as Continue)).toBe(false)
  })

  it('is beside the first, which keeps the buttons and is marked while the hand is up', () => {
    const html = renderToStaticMarkup(
      createElement(PhoneTabs, { tab: 'cards', asked: ['hand'], actions: true, apart: true, onTab: () => {} }),
    )
    expect([...html.matchAll(/<button type="button"([^>]*)>(\w+)</g)].map(([, how, name]) => `${name}${how}`)).toEqual([
      'Actions class="asked" aria-pressed="false"',
      'Hand aria-pressed="true"',
      'Court aria-pressed="false"',
      'Ambitions aria-pressed="false"',
      'Players aria-pressed="false"',
    ])
  })

  it('stays up until the next question, or until it has gone', () => {
    const looked = { tab: 'cards', during: moves } as const
    expect(tabUp(['hand'], moves, looked, true)).toBe('cards')
    // The next question brings its buttons up.
    expect(tabUp(['hand'], next, looked, true)).toBe('hand')
    // Turned upright, or with nothing asked, the first tab has the hand.
    expect(tabUp(['hand'], moves, looked, false)).toBe('hand')
    expect(tabUp([], next, looked, false)).toBe('hand')
    // The others are as they were.
    expect(tabUp(['hand'], moves, { tab: 'court', during: moves }, true)).toBe('court')
    expect(tabUp(['ambitions'], next, looked, false)).toBe('ambitions')
  })

  it('goes by the same screens as the styles that put the hand away', () => {
    const styles = read('../src/styles.css')
    expect(styles).toMatch(/\.board-col:has\(\.at-tray, \.pr-tray\) \.hand-row \{\s*display: none;/)
    const at = styles.search(/\.board-col:has\(\.at-tray, \.pr-tray\) \.hand-row \{\s*display: none;/)
    expect(styles.slice(styles.lastIndexOf('@media', at), at).trim()).toBe(`@media ${SHORT_QUERY} {`)
    // The hand's tab is the hand's with the tray away, so the styles know only the one.
    expect(read('../src/App.tsx')).toContain("data-tab={tab === 'cards' ? 'hand' : tab}")
    expect(styles).not.toContain("[data-tab='cards']")
  })
})

describe('the tab bar', () => {
  const bar = (tab: Tab, asked: readonly Tab[], actions = false): string =>
    renderToStaticMarkup(createElement(PhoneTabs, { tab, asked, actions, onTab: () => {} }))

  it('has the one that is up pressed, and marks one with a question only while another is up', () => {
    expect(bar('court', ['ambitions'])).toBe(
      '<nav class="phone-tabs"><button type="button" aria-pressed="false">Hand</button>' +
        '<button type="button" aria-pressed="true">Court</button>' +
        '<button type="button" class="asked" aria-pressed="false">Ambitions</button>' +
        '<button type="button" aria-pressed="false">Players</button></nav>',
    )
    expect(bar('ambitions', ['ambitions'])).not.toContain('asked')
  })

  it('names the first for the buttons over the hand', () => {
    expect(bar('hand', ['hand'], true)).toContain('>Actions<')
    expect(bar('hand', ['hand'])).toContain('>Hand<')
  })

  it('is open to a player who waits: outside what is closed to them, before the box it fills', () => {
    const app = read('../src/App.tsx')
    const before = app.slice(0, app.indexOf('<PhoneTabs'))
    expect(before.match(/<Watching\b/g)?.length).toBe(before.match(/<\/Watching>/g)?.length)
    expect(app.indexOf('<PhoneTabs')).toBeLessThan(app.indexOf('<div className="board-rest">'))
  })

  it('is on a phone only, and so is all that a tab hides', () => {
    const styles = read('../src/styles.css')
    const wide = styles.slice(0, styles.indexOf('/* --- phones ---'))
    expect(wide).toMatch(/\.phone-tabs\b[^{}]*\{\s*display: none;/)
    expect(wide).not.toContain('data-tab')
    expect(styles.slice(wide.length)).toContain("[data-tab='hand']")
  })

  it("draws no declare flag while its row's tab is not up", () => {
    // The flags are placed on the window, so they would be left lying over whichever tab is.
    const track = read('../src/components/AmbitionTrack.tsx')
    expect(track).toMatch(/declarable\.size === 0 \|\|[^?]*anchor\.height === 0\s*\? null/)
  })
})
