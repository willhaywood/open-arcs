/**
 * The row of player boards fits its window (docs/10 section 2bb).
 *
 * The width was measured in a browser, over saved games. What is checked here is what that rests
 * on: the boards share one row, nothing on a board is a long line that cannot break, and the
 * rivals' portraits wait for more room in a campaign. The styles are checked as text because vitest
 * has no layout.
 */
import { readFileSync } from 'node:fs'

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { startGame } from '@arcs/engine'
import type { FactionId, NewGameOptions } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { gameRegistry } from '../src/registry.js'

const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

/** The first rule with exactly this selector. */
function rule(selector: string): string {
  const at = styles.indexOf(`\n${selector} {`)
  expect(at, selector).toBeGreaterThan(-1)
  return styles.slice(at, styles.indexOf('}', at))
}

/** How many elements each board is inside. */
function depths(markup: string): number[] {
  const out: number[] = []
  let depth = 0
  for (const [tag, close, name] of markup.matchAll(/<(\/?)([a-z0-9]+)[^>]*>/gi)) {
    if (close) depth -= 1
    else {
      if (/class="pboard[ "]/.test(tag)) out.push(depth)
      if (!tag.endsWith('/>') && !['img', 'input', 'br'].includes(name!)) depth += 1
    }
  }
  expect(depth).toBe(0)
  return out
}

describe('the row of player boards', () => {
  const games: [string, NewGameOptions][] = [
    ['a base game', { board: 'Board4MixUp1', factions: SEATS, seed: 1 }],
    ['a campaign', campaignOptions({ factions: SEATS, seed: 1, fates: fatesForSeats(SEATS, {}) })],
  ]
  it.each(games)('has every board of %s side by side, so that one with less on it gives way', (_, options) => {
    const { state } = startGame(options, gameRegistry())
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    expect(depths(markup)).toEqual([1, 1, 1, 1])
  })

  it('gives way to the map in a short window, and each board scrolls under its player\'s name', () => {
    // Every layout's rows, but for a phone's: the map's least height first, the boards' none last.
    const rows = [...styles.matchAll(/grid-template-rows: (minmax\(var\(--map-min\), 1fr\).*);/g)].map(([, r]) => r!)
    expect(rows).toHaveLength(4)
    for (const r of rows) expect(r).toMatch(/ 96px minmax\(0, auto\)$/)
    expect(rule('  .pb-rest')).toContain('overflow: hidden auto')

    const { state } = startGame(games[1]![1], gameRegistry())
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    const boards = markup.split(/class="pboard[ "]/).slice(1)
    expect(boards).toHaveLength(4)
    for (const b of boards) expect(b.indexOf('</header>')).toBeLessThan(b.indexOf('class="pb-rest"'))
  })

  it('has no line on a board that holds it as wide as a sentence', () => {
    const objective = rule('.pb-fband-obj')
    expect(objective).toContain('-webkit-line-clamp: 1')
    expect(objective).toContain('word-break: break-all')
    expect(objective).not.toContain('nowrap')
    expect(rule('.pb-guilds .pb-guild-name')).toContain('white-space: normal')
  })

  it('shows the portraits of rivals later in a campaign, whose boards say more', () => {
    const from = (players: number, campaign: boolean): number => {
      const boards = `.player-boards.p${players}${campaign ? '' : ':not(:has(.pb-standing))'} .pboard`
      const at = styles.indexOf(`${boards} {\n    --rival-portrait: block;`)
      expect(at, boards).toBeGreaterThan(-1)
      return Number(/\(min-width: (\d+)px\) \{\s*$/.exec(styles.slice(0, at))![1])
    }
    for (const players of [2, 3, 4]) expect(from(players, true)).toBeGreaterThan(from(players, false))
    expect(from(3, false)).toBeGreaterThan(from(2, true))
    expect(from(4, false)).toBeGreaterThan(from(3, true))
  })

  it('hangs the strip that holds the pointer from a raised card alone, so that the page does not scroll', () => {
    expect(rule('.hand-card:hover::after')).toContain('height: 104px')
    expect(styles).not.toMatch(/\.hand-card::after/)
    // And from a card that has yet to rise it hangs past the window's foot.
    expect(rule('.app')).toContain('overflow: clip')
  })

  it('has solid cards while someone else is deciding: they overlap, and would show through', () => {
    expect(styles).not.toMatch(/\.watching \.hand/)
    expect(rule('.hand-card:not(.playable)')).toContain('brightness(0.7)')
    expect(rule('.hand-card:not(.playable)')).not.toContain('opacity')
  })

  it("has solid cards when they are picked for Farseers, darker by the face alone, so the tag is not", () => {
    expect(rule('.hand-card.picked')).not.toMatch(/opacity|brightness/)
    expect(rule('.hand-card.picked > .cardface')).toContain('brightness(0.7)')
    // One class as strong as the other: the later has the last word on the card's own filter.
    expect(styles.indexOf('\n.hand-card.picked {')).toBeGreaterThan(styles.indexOf('\n.hand-card:not(.playable) {'))
  })

  it('raises a waiting player\'s card over the tray of the rival who acts, and never from under an event', () => {
    const z = (selector: string): number => Number(/z-index: (\d+)/.exec(rule(selector))![1])
    const raised = '.board-col:has(> .watching > :is(.at-tray, .pr-tray)) .hand-row:has(.hand-card:hover)'
    expect(z(raised)).toBeGreaterThan(z('.at-tray'))
    expect(z(raised)).toBeGreaterThan(z('.pr-tray'))
    expect(z(raised)).toBeLessThan(z('.player-boards'))
    expect(rule('.board-col:has(.event-band) .hand-card')).toContain('pointer-events: none')
  })
})
