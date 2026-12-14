/**
 * The Empire sheet's door at the foot of the ambition column.
 *
 * It was a toolbar button; it moved under the ambition track to keep the header to one row
 * (docs/10 section 2ca). The column draws it only when given somewhere to send the click, which
 * the app does for a game with an Empire, so a base game has no panel.
 *
 * Rendered to markup, with no browser.
 */

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { startGame } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { AmbitionTrack } from '../src/components/AmbitionTrack.js'
import { hasEmpire } from '../src/components/EmpireSheet.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()

// The track positions its tooltips in a layout effect, which a server render warns about and
// skips. The warning says nothing about the markup asserted here.
const quiet = vi.spyOn(console, 'error')
beforeAll(() => {
  quiet.mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return
    process.stderr.write(`${args.map(String).join(' ')}\n`)
  })
})
afterAll(() => quiet.mockRestore())

function campaign(): GameState {
  return startGame(campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed: 3, fates: fatesForSeats(['red', 'yellow', 'blue', 'white']) }), registry).state
}

describe('the ambition column', () => {
  it('ends with the Empire panel when it has somewhere to open the sheet', () => {
    const state = campaign()
    expect(hasEmpire(state)).toBe(true)
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state, onEmpire: () => {} }))
    expect(markup).toContain('class="empire-panel"')
    expect(markup).toMatch(/class="empire-panel"[^>]*>Empire<\/button><\/div>$/)
  })

  it('has no Empire panel without one, as in a base game', () => {
    const state = startGame({ factions: ['red', 'yellow', 'blue', 'white'], seed: 3, board: 'Board4MixUp1' }).state
    expect(hasEmpire(state)).toBe(false)
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state }))
    expect(markup).not.toContain('empire-panel')
  })
})
