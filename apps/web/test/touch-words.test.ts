/**
 * What the page says to do on a touch screen (docs/10 section 2ca): a finger taps what a mouse
 * clicks, and the words follow. They are written once, for a mouse.
 */
import { Location, advance, connectedSystems, figureId, move, startGame } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { readFileSync, readdirSync } from 'node:fs'
import { createElement } from 'react'
import type { ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../src/components/Board.js'
import { PHONE_QUERY, TOUCH_QUERY } from '../src/components/map-touch.js'
import { gameRegistry } from '../src/registry.js'
import { touchText, touchWords } from '../src/touch-words.js'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const registry = gameRegistry()

/** A screen on which these media queries hold, and no other. */
const screen = (...queries: string[]): void => {
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: queries.includes(q) }) })
}
afterEach(() => vi.unstubAllGlobals())

describe('the words', () => {
  it('change with the screen, and keep their capital', () => {
    const said = 'Click a card. Then click its row, or clicks and Clicker'
    expect(touchWords(said, true)).toBe('Tap a card. Then tap its row, or clicks and Clicker')
    expect(touchWords(said, false)).toBe(said)
  })

  it('go by touch and not by size: a tablet is told to tap, and a narrow window to click', () => {
    expect(touchWords('click')).toBe('click')
    screen(TOUCH_QUERY)
    expect(touchWords('click')).toBe('tap')
    screen(PHONE_QUERY)
    expect(touchWords('click')).toBe('click')
  })

  it('change all through a piece of the page, and nothing else in it does', () => {
    const page = (): ReactNode =>
      createElement(
        'div',
        { className: 'click' },
        'Click one',
        createElement('b', { title: 'click' }, 'or ', 'click two'),
        ['a', 'b'].map((k) => createElement('i', { key: k }, `click ${k}`)),
        null,
        3,
      )
    const html = renderToStaticMarkup(createElement('p', null, touchText(page(), true)))
    expect(html).toBe(
      '<p><div class="click">Tap one<b title="click">or tap two</b><i>tap a</i><i>tap b</i>3</div></p>',
    )
    const same = page()
    expect(touchText(same, false)).toBe(same)
  })

  it('raise no complaint about keys, for what was written out or made in a loop', () => {
    const complaint = vi.spyOn(console, 'error').mockImplementation(() => {})
    // React complains once for each kind of parent, so this one is in no other test here.
    const list = createElement('section', null, 'click', createElement('b', null, '1'), createElement('b', null, '2'))
    renderToStaticMarkup(createElement('p', null, touchText(list, true)))
    expect(complaint).not.toHaveBeenCalled()
    complaint.mockRestore()
  })
})

describe('where they are drawn', () => {
  const STOP: Action = { type: 'test/stop' }
  const start = startGame({ board: 'Board3Frontiers', factions: ['red', 'yellow', 'blue'], seed: 5 }, registry).state
  const HOME = start.board.systems.find((s) => !s.endsWith('Gate'))!
  const NEXT = connectedSystems(start.board, HOME)[0]!
  const ships = (n: number): GameState => {
    let { figures } = start
    for (let i = 0; i < n; i++) figures = move(figures, figureId('red', 'Ship', i + 1), Location.system(HOME))
    return { ...start, figures }
  }
  const hint = (r: RuleResult): string =>
    /<div class="board-hint[^"]*">(.*?)<\/div>/.exec(
      renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue })),
    )?.[1] ?? ''
  const ask = (state: GameState, action: Action): RuleResult =>
    advance(state, { faction: 'red' as FactionId, then: STOP, ...action }, registry)

  it("is the map's hint, whichever it is", () => {
    const r = ask(ships(2), { type: 'action/take', action: 'Move' })
    expect(hint(r)).toContain('Click a system to move from')
    screen(TOUCH_QUERY)
    expect(hint(r)).toContain('Tap a system to move from')
  })

  it('says ships carry on only once they have moved', () => {
    const state = ships(3)
    const opening = ask(state, { type: 'action/move-pick', from: HOME, to: NEXT })
    expect(hint(opening)).toContain(`Click the ships to move to ${NEXT} — the rest stay behind`)
    const group = [1, 2, 3].map((n) => figureId('red', 'Ship', n))
    const further = ask(state, { type: 'action/move-more', to: NEXT, group })
    expect(hint(further)).toContain(`Click the ships that carry on to ${NEXT} — the rest stay behind`)
  })

  it('is every text on the page that says to click', () => {
    // A `title` is a mouse's own, and a tap shows it through `TapTip`, which has the words changed.
    expect(read('../src/components/TapTip.tsx')).toContain('tip.textContent = touchWords(text)')
    expect(read('../src/components/Board.tsx').match(/inSlot = [\s\S]*?touchText\(hint\) : createPortal\(touchText\(hint\)/)).not.toBeNull()
    expect(read('../src/components/CardShelf.tsx')).toContain('{touchWords(copy.note)}')
    const dir = new URL('../src/components/', import.meta.url)
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.tsx'))) {
      const bare = readFileSync(new URL(file, dir), 'utf8').match(/^\s+Click [a-z].*$/gm) ?? []
      expect(bare, file).toEqual([])
    }
  })
})
