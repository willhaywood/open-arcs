/**
 * The Prelude screen's Guild cards (`components/PreludeScreen.tsx`): a card that discards itself
 * to act may be discarded for nothing where what it does is not on offer, as the official FAQ
 * rules ("any card that says you can discard it to do something else can simply be discarded").
 */

import { CourtPile, applyExternal, contentsOf, move, slotsOf, startGame, supplyOf } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PreludeScreen } from '../src/components/PreludeScreen.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()

/** Red's Prelude, holding Mining Interest with every slot it can use full. */
function preludeWithFullSlots() {
  const start = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
  let state: GameState = { ...start.state, courtCards: move(start.state.courtCards, 'bc02', CourtPile.secured('red')) }
  let resources = state.resources
  for (const slot of slotsOf(state, 'red')) {
    if (contentsOf(resources, slot).length === 0) resources = move(resources, supplyOf(resources, 'Fuel')[0]!, slot)
  }
  state = { ...state, resources }
  return applyExternal(
    { state, continue: start.continue },
    { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 },
    registry,
  )
}

describe('the Prelude screen', () => {
  it('draws a Guild card with nothing to do as a plain discard, its name said once', () => {
    const menu = preludeWithFullSlots()
    const html = renderToStaticMarkup(createElement(PreludeScreen, { state: menu.state, cont: menu.continue }))
    expect(html).toContain('<span class="pr-card-name">Mining Interest</span>')
    expect(html).toContain('<span class="pr-card-what">discard with no effect</span>')
  })
})
