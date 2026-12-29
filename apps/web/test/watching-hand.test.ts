/**
 * The hand of a player who waits: they may raise their own cards to read them, and play none
 * (docs/10 section 2a). It is checked in the markup of the whole app, since what closes a surface
 * is the wrapper that `App` puts it in.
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

const SEATS: FactionId[] = ['red', 'yellow', 'blue']
const ASKED: FactionId = 'red'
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

/** The app as `view` sees red asked for a lead, with every card of red's a play. */
function app(view: SeatView): string {
  store.start(OPTIONS)
  const { state } = startGame(OPTIONS, gameRegistry())
  const actions = contentsOf(state.cards, CardLocation.hand(ASKED)).map(
    (card) => ({ type: 'turn/lead', faction: ASKED, card }) as unknown as Action,
  )
  Object.assign(store, { result: { state, continue: { kind: 'ask', faction: ASKED, actions } } })
  vi.spyOn(store, 'seatView').mockReturnValue(view)
  return renderToStaticMarkup(createElement(App))
}

/** Whether the first element of this class is inside one that is `inert`. */
function closed(html: string, name: string): boolean {
  const at = html.indexOf(`<div class="${name}"`)
  expect(at, name).toBeGreaterThan(-1)
  const open: boolean[] = []
  for (const [tag] of html.slice(0, at).matchAll(/<div\b[^>]*>|<\/div>/g)) {
    if (tag === '</div>') open.pop()
    else open.push(/ inert=""/.test(tag))
  }
  return open.includes(true)
}

const cards = (html: string): number => html.match(/class="hand-card/g)?.length ?? 0

describe('the hand of a player who waits', () => {
  const waiting = { kind: 'seat', faction: 'yellow' } as const

  it('is open, so that a card can be raised, beside a map that is not', () => {
    const html = app(waiting)
    expect(cards(html)).toBeGreaterThan(0)
    expect(closed(html, 'hand-row')).toBe(false)
    expect(closed(html, 'map-view')).toBe(true)
  })

  it('has nothing to press on a raised card, unlike that of the player asked', () => {
    expect(app(waiting)).not.toMatch(/class="hand-card playable|class="play-btn"/)
    expect(app({ kind: 'seat', faction: ASKED })).toMatch(/class="hand-card playable.*class="play-btn"/)
  })

  it('is nobody\'s for a spectator', () => {
    expect(cards(app({ kind: 'spectator' }))).toBe(0)
  })
})
