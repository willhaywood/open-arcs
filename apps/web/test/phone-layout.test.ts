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
import { PHONE_QUERY } from '../src/components/map-touch.js'
import { gameRegistry } from '../src/registry.js'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const styles = read('../src/styles.css')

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
    expect(styles.slice(phones)).toContain(`@media ${PHONE_QUERY}`)
    expect(styles.slice(phones)).not.toContain('/* --- the notice')
  })

  it('leaves the frame of the map, its sheet and the row under it out of anything larger too', () => {
    const wide = styles.slice(0, styles.indexOf('/* --- phones ---'))
    expect(wide).toMatch(/\.map-view[^{}]*\{\s*display: contents;/)
    for (const name of ['map-glass', 'map-whole', 'sys-pick']) {
      expect(wide).toMatch(new RegExp(`\\.${name}\\b[^{}]*\\{\\s*display: none;`))
    }
  })

  it('halves the room under a hint between the hand and the played cards', () => {
    // A minimum for the hand came out of the played cards, and left none of them under a long hint.
    const phone = styles.slice(styles.indexOf('/* --- phones ---'))
    const [plain, asked] = [...phone.matchAll(/--hand-row: ([^;]+);/g)].map((m) => m[1])
    expect(plain).toBe('minmax(0, 1fr)')
    expect(asked).toBe('minmax(56px, 1fr)')
    expect(phone).toMatch(/\.hand-card\.playable\)[^{]*\{\s*--hand-row: minmax\(56px/)
    // And what little is left is drawn, unless a tray has taken the room.
    expect(phone).toMatch(/@container rest \(max-height: 40px\) \{\s*\.board-col:has\(\.at-tray, \.pr-tray\) \.play-rail/)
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
