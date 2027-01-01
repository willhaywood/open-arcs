/**
 * The phone layout's hooks (docs/10 section 2ca).
 *
 * The layout is in the style sheet, and these are what it hangs on: the hand says how many gaps its
 * fan has, so that the fan can fit any width, and the four things that are read, not answered, share
 * the one box that scrolls. The styles are checked as text because vitest has no layout.
 */
import { readFileSync } from 'node:fs'

import { startGame } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Hand } from '../src/components/Hand.js'
import { OPEN_QUERY, PHONE_QUERY } from '../src/components/map-touch.js'
import { gameRegistry } from '../src/registry.js'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const styles = read('../src/styles.css')
/** Every query of the style sheet, on one line each, with where it is. */
const queries = [...styles.matchAll(/@media ([^{]+)\{/g)].map((m) => ({
  at: m.index,
  is: m[1]!.replace(/\s+/g, ' ').trim(),
}))

describe('the phone layout', () => {
  it('gives the fan its number of gaps, and each card its place from the middle', () => {
    const r = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 3 }, gameRegistry())
    const html = renderToStaticMarkup(createElement(Hand, { state: r.state, cont: r.continue }))
    const places = [...html.matchAll(/--off:(-?[\d.]+)/g)].map((m) => Number(m[1]))
    expect(places).toEqual([-2.5, -1.5, -0.5, 0.5, 1.5, 2.5])
    expect(html).toContain('--gaps:5')
  })

  it('has what is read in the one box that scrolls, and the map and the choices outside it', () => {
    const app = read('../src/App.tsx')
    const [before, after] = app.split('<div className="board-rest">')
    const rest = after!.slice(0, after!.indexOf('</div>'))
    for (const name of ['CourtPanel', 'PlayedCards', 'AmbitionTrack', 'PlayerBoards']) expect(rest).toContain(`<${name}`)
    for (const name of ['Board', 'Hand', 'ActionTray', 'PreludeScreen']) expect(before).toMatch(new RegExp(`<${name}\\b`))
  })

  it('leaves that box out of the layout on anything larger', () => {
    const phones = styles.indexOf('/* --- phones ---')
    expect(styles.slice(0, phones)).toMatch(/\.board-rest \{\s*display: contents;/)
    // Last in the file, or a wider screen's rules would have the last word over it.
    expect(queries.filter((q) => q.at > phones).map((q) => q.is)).toContain(PHONE_QUERY)
    expect(styles.slice(phones)).not.toContain('/* --- the notice')
  })

  it('leaves the frame of the map, its sheet and the row under it out of anything larger too', () => {
    const wide = styles.slice(0, styles.indexOf('/* --- phones ---'))
    expect(wide).toMatch(/\.map-view[^{}]*\{\s*display: contents;/)
    for (const name of ['map-glass', 'map-whole', 'sys-pick']) {
      expect(wide).toMatch(new RegExp(`\\.${name}\\b[^{}]*\\{\\s*display: none;`))
    }
  })

  it('gives the played cards their whole height, and the hand what is left', () => {
    const phone = styles.slice(styles.indexOf('/* --- phones ---'))
    const [plain, asked] = [...phone.matchAll(/--hand-row: ([^;]+);/g)].map((m) => m[1])
    expect(plain).toBe('minmax(0, 1fr)')
    // Its tops stay while it is asked for a card, and only then: they came out of the played cards.
    expect(asked).toBe('minmax(56px, 1fr)')
    expect(phone).toMatch(/\.hand-card\.playable\)[^{]*\{\s*--hand-row: minmax\(56px/)
    // A row of `auto` is as tall as the cards only if their box may ask how tall they are.
    const free = "\\.board-col\\[data-tab='hand'\\]:has\\(\\.hand\\):not\\(:has\\(\\.at-tray, \\.pr-tray\\)\\)"
    expect(phone).toMatch(new RegExp(`${free} \\{\\s*--rest-row: minmax\\(0, auto\\);`))
    expect(phone).toMatch(new RegExp(`${free} \\.board-rest \\{[^}]*container-type: inline-size;`))
    // With room for both, they halve it, less the map upright and with none of it sideways.
    expect(phone).toContain('min-height: calc((100dvh - 145px - var(--map-h)) / 2);')
    expect([...phone.matchAll(/--map-h: ([^;]+);/g)].map((m) => m[1])).toEqual([
      'min(100vw * 1776 / 2528, var(--map-most))',
      '0px',
    ])
    // Upright and sideways have the row.
    expect(phone.match(/grid-template-rows:\s*[^;]*var\(--rest-row, minmax\(0, 1fr\)\) var\(--hand-row/g)).toHaveLength(2)
    // And what little is left is drawn, unless a tray has taken the room.
    expect(phone).toMatch(/@container rest \(max-height: 40px\) \{\s*\.board-col:has\(\.at-tray, \.pr-tray\) \.play-rail/)
  })

  it('leaves room under the map of a short page held upright', () => {
    const phone = styles.slice(styles.indexOf('/* --- phones ---'))
    expect(phone).toContain('--map-most: clamp(30dvh, 100dvh - 318px, 50dvh);')
    expect(phone).toMatch(/\.map-view \{[^}]*max-height: var\(--map-most\);/)
  })

  it('is sideways on a short page and on a foldable phone held open', () => {
    const side = queries.filter((q) => /^\s*:root \{\s*--map: /.test(styles.slice(styles.indexOf('{', q.at) + 1)))
    expect(side.map((q) => q.is)).toEqual([`(min-width: 521px) and (max-height: 500px), ${OPEN_QUERY}`])
  })

  it('has that phone in each query that is for a phone, and out of each that is not', () => {
    // For a phone: the layout itself, sideways, and the played cards' flat strip.
    const open = queries.filter((q) => q.is.split(', ').includes(OPEN_QUERY))
    expect(open).toHaveLength(3)
    // Every part of a query that leaves phones out by both their sizes leaves this one out too.
    const others = queries.flatMap((q) => q.is.split(', ')).filter((q) => /min-width: \d+px\) and \(min-height: 501px/.test(q))
    expect(others.length).toBeGreaterThan(6)
    for (const q of others) expect(q).toMatch(/ and \(not \(/)
    for (const q of others) expect(q.endsWith(` and (not (${OPEN_QUERY}))`)).toBe(true)
    // It is written out each time, and never by halves.
    expect(queries.flatMap((q) => q.is.split(OPEN_QUERY)).join().includes('4/3')).toBe(false)
    // A finger, and not only the size: a window as small with a mouse keeps its layout.
    expect(OPEN_QUERY).toContain('(hover: none) and (pointer: coarse)')
  })

  it("puts a fate's objective under its name where the boards are beside the map", () => {
    const side = styles.slice(styles.indexOf('/* Sideways: the map on the left'))
    expect(side).toMatch(/\.pb-fband-top \{\s*flex-wrap: wrap;/)
    expect(side).toMatch(/\.pb-fband-obj \{\s*order: 1;\s*flex-basis: 100%;/)
  })

  it('has the sheet that takes the fingers of a watcher outside what is closed to them', () => {
    const cell = read('../src/App.tsx').split('className="board-cell"')[1]!
    const [closed, open] = cell.split('</Watching>')
    expect(closed).toContain('<Board ')
    expect(closed).not.toContain('map-glass')
    expect(open).toContain('{acting ? null : <div className="map-glass" />}')
  })

  it('lights a system under a pointer only where there is one', () => {
    // A finger leaves `:hover` on what it last touched, which would light a system nobody chose.
    const outside = styles.replace(/@media \(hover: hover\) \{[\s\S]*?\n\}/g, '')
    expect(styles).toContain('.sys-hit:hover .ret')
    expect(outside).toContain('.sys-hit.picked .ret')
    expect(outside).not.toMatch(/\.sys-hit(\.battle)?:hover|\.sys-target:hover/)
  })
})
