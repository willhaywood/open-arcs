/**
 * The dialogs, as the whole app draws them for the player being asked and for everyone waiting.
 *
 * A waiting player had the Influence dialog full-screen over the game, with cards that lit up and
 * took clicks. `App` had it inside `Watching`, but it portaled itself to `body`, and `inert` and the
 * docking styles go by the DOM. So what is checked is the markup, from the panel down to the dialog.
 * `createPortal` is not mocked here: the server renderer throws on a portal, which is the point.
 */

import { readFileSync } from 'node:fs'

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { startGame } from '@arcs/engine'
import type { Action, FactionId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../src/App.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'
import { surfaceFor } from '../src/surfaces.js'

const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const ASKED: FactionId = 'red'
/** A campaign, for the Summit; the other dialogs are drawn alike in either game. */
const OPTIONS = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, {}) })

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

/** Enough of an ask of red to open each dialog, by the surface that draws it. */
const ASKS = {
  shelf: [{ type: 'action/influence', faction: ASKED, slot: 1 }],
  slots: [{ type: 'resources/arrange-move', faction: ASKED, token: 'Fuel-1', to: 'slot:red:1' }],
  raid: [
    { type: 'battle/raid-take', faction: ASKED, kind: 'resource', target: 'Fuel-1', cost: 1, ctx: { faction: ASKED, enemy: 'yellow', keys: 2 } },
    { type: 'battle/settle', faction: ASKED },
  ],
  modal: [{ type: 'campaign/doctrine', faction: ASKED, label: 'A doctrine' }],
  summit: [{ type: 'campaign/summit-pass', faction: ASKED, label: 'Pass' }],
} as unknown as Readonly<Record<string, readonly Action[]>>

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  store.reset()
  vi.useRealTimers()
})

/** The app from the box round its dialogs on, as `view` sees red asked for one of `actions`. */
function dialogs(actions: readonly Action[], view: SeatView): string {
  store.start(OPTIONS)
  const { state } = startGame(OPTIONS, gameRegistry())
  Object.assign(store, { result: { state, continue: { kind: 'ask', faction: ASKED, actions } } })
  vi.spyOn(store, 'seatView').mockReturnValue(view)
  const html = renderToStaticMarkup(createElement(App))
  return html.slice(html.indexOf('<div class="dialogs">'))
}

describe.each(Object.entries(ASKS))('the %s dialog', (surface, actions) => {
  it('is the one this ask opens', () => {
    expect(surfaceFor({ kind: 'ask', faction: ASKED, actions })).toBe(surface)
  })

  it('is inert for a player waiting and for a spectator, inside the panel that scrolls', () => {
    for (const view of [{ kind: 'seat', faction: 'yellow' }, { kind: 'spectator' }] as const) {
      expect(dialogs(actions, view)).toMatch(/^<div class="dialogs"><div class="surfaces watching" inert=""><div class="da-backdrop/)
    }
  })

  it('is live and has no panel for the player being asked', () => {
    for (const view of [{ kind: 'seat', faction: ASKED }, { kind: 'hotseat' }] as const) {
      expect(dialogs(actions, view)).toMatch(/^<div class="dialogs"><div class="surfaces"><div class="da-backdrop/)
    }
  })
})

describe('what a watcher is shown', () => {
  it('docks in a panel that scrolls, since nothing inert can be scrolled from inside', () => {
    const styles = read('../src/styles.css')
    expect(styles).toMatch(/\.dialogs:has\(> \.watching > \.da-backdrop\) \{[^}]*overflow: auto;/)
    // The box is there for the player too, whose dialog covers the screen.
    expect(styles).toMatch(/\.dialogs,[^{}]*\{\s*display: contents;/)
  })

  it('has declare flags that take the wrapper with them onto the page', () => {
    // They wait for the track to be measured, which the server renderer never does.
    expect(read('../src/components/AmbitionTrack.tsx')).toMatch(/createPortal\(\s*<Watching canAct=\{mayDeclare\}>/)
  })
})
