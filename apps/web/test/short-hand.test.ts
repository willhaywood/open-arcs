/**
 * The hand on a phone too short for it under a tray (docs/10 section 2ca). The player asked has it on
 * a tab of its own, and a player who waits has theirs in place of a rival's tray.
 */
import { CardLocation, contentsOf, startGame } from '@arcs/engine'
import type { Action, FactionId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../src/App.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

/** The media queries that hold on the page, which is not in a browser and has none of its own. */
const screen = vi.hoisted(() => ({ short: false }))
vi.mock('../src/components/map-touch.js', async (original) => {
  const real = await original<typeof import('../src/components/map-touch.js')>()
  return { ...real, useMedia: (query: string) => screen.short && query === real.SHORT_QUERY }
})

const SEATS: FactionId[] = ['red', 'yellow', 'blue']
const OPTIONS = { factions: SEATS, seed: 5, board: 'Board3Frontiers' }

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  store.reset()
  vi.useRealTimers()
})

/** The app as `view` sees red asked for an action of these types. */
function app(short: boolean, view: SeatView, ...types: string[]): string {
  screen.short = short
  store.start(OPTIONS)
  const { state } = startGame(OPTIONS, gameRegistry())
  const [card] = contentsOf(state.cards, CardLocation.hand('red'))
  const actions = types.map((type) => ({ type, faction: 'red', action: 'Move', card, label: type }) as unknown as Action)
  Object.assign(store, { result: { state, continue: { kind: 'ask', faction: 'red', actions } } })
  vi.spyOn(store, 'seatView').mockReturnValue(view)
  return renderToStaticMarkup(createElement(App))
}

const red = { kind: 'seat', faction: 'red' } as const
const yellow = { kind: 'seat', faction: 'yellow' } as const
const tabs = (html: string): string[] =>
  [...html.split('<nav class="phone-tabs">')[1]!.split('</nav>')[0]!.matchAll(/>(\w+)<\/button>/g)].map((m) => m[1]!)
const tray = (html: string): boolean => /class="(at|pr)-tray/.test(html)

describe('the hand on a short screen', () => {
  const ACTIONS = ['action/take', 'turn/end']

  it('has a tab beside the buttons, for the player asked', () => {
    const html = app(true, red, ...ACTIONS)
    expect(tabs(html)).toEqual(['Actions', 'Hand', 'Court', 'Ambitions', 'Players'])
    expect(tray(html)).toBe(true)
    expect(tabs(app(false, red, ...ACTIONS))).toEqual(['Actions', 'Court', 'Ambitions', 'Players'])
  })

  it('has none for a question that leaves it in place', () => {
    expect(tabs(app(true, red, 'turn/lead'))).toEqual(['Hand', 'Court', 'Ambitions', 'Players'])
  })

  it("is in place of a rival's buttons for a player who waits, and beside them where there is room", () => {
    const html = app(true, yellow, ...ACTIONS)
    expect(tray(html)).toBe(false)
    expect(html).toContain('class="hand-card')
    expect(tabs(html)).toEqual(['Hand', 'Court', 'Ambitions', 'Players'])
    expect(tray(app(false, yellow, ...ACTIONS))).toBe(true)
  })
})
