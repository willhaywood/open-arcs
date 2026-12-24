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
    expect(styles.slice(phones)).toContain('@media (max-width: 640px), (max-height: 500px)')
    expect(styles.slice(phones)).not.toContain('/* --- the notice')
  })
})
