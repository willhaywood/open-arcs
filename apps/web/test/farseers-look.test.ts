/**
 * Farseers' look at a rival's hand (`farseersSwapAsk` in the engine), as the whole app draws it on
 * one screen: to whoever is at the keyboard, and not while a bot is the one looking. What another
 * seat of a joined game is shown is in `seat-enforcement.test.ts`.
 */

import {
  CardLocation,
  CourtPile,
  advance,
  contentsOf,
  defaultRegistry,
  move,
  startGame,
} from '@arcs/engine'
import type { FactionId, GameState, NewGameOptions, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../src/App.js'
import { store } from '../src/store.js'

// The dialogs are portals, which the server renderer has none of: drawn in place instead.
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }))

const registry = defaultRegistry()
const FARSEERS = 'bc17'
const OPTIONS: NewGameOptions = { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 5 }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('document', { body: {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  store.reset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

/** Yellow has declared, and is looking at blue's hand with Farseers. */
function looking(emptyHanded = false): RuleResult {
  let { state } = startGame(OPTIONS, registry)
  state = { ...state, courtCards: move(state.courtCards, FARSEERS, CourtPile.secured('yellow')) }
  if (emptyHanded) {
    let cards = state.cards
    for (const id of contentsOf(cards, CardLocation.hand('yellow'))) cards = move(cards, id, CardLocation.discard())
    state = { ...state, cards }
  }
  const then = { type: 'turn/prelude', faction: 'yellow', suit: 'Aggression', pips: 2 }
  return advance(state, { type: 'ambition/farseers-look', faction: 'yellow', rival: 'blue', then }, registry)
}

/** The strip as the app draws it at `at`, or nothing. */
function strip(at: RuleResult, bots: readonly FactionId[]): string {
  store.start({ ...OPTIONS, bots })
  Object.assign(store, { result: at })
  return /<div class="at-tray ask-strip">.*?<\/button><\/div>/s.exec(renderToStaticMarkup(createElement(App)))?.[0] ?? ''
}

const handOf = (state: GameState, f: FactionId): readonly string[] => contentsOf(state.cards, CardLocation.hand(f))

describe("Farseers' look on one screen", () => {
  it('names the cards to a player, with the swap and without a card to swap', () => {
    const swap = looking()
    for (const card of handOf(swap.state, 'blue')) expect(strip(swap, [])).toContain(`Swap for ${card}`)
    const only = looking(true)
    const markup = strip(only, [])
    for (const card of handOf(only.state, 'blue')) expect(markup).toContain(card)
    expect(markup).not.toContain('Swap for')
    expect(markup).toContain('Done')
  })

  it("shows nobody a bot's look, nor the hand it gives from", () => {
    const swap = looking()
    expect(strip(swap, ['yellow'])).toBe('')
    expect(strip(looking(true), ['yellow'])).toBe('')
    const take = swap.continue.kind === 'ask' ? swap.continue.actions[0]! : undefined
    const give = advance(swap.state, take!, registry)
    expect(strip(give, [])).toContain('Give ')
    expect(strip(give, ['yellow'])).toBe('')
    // Another player's look is still theirs, with a bot at the table.
    expect(strip(swap, ['blue'])).toContain('Swap for')
  })
})
