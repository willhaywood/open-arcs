/**
 * The Prelude screen's Guild cards (`components/PreludeScreen.tsx`): a card that discards itself
 * to act may be discarded for nothing where what it does is not on offer, as the official FAQ
 * rules ("any card that says you can discard it to do something else can simply be discarded").
 */

import { CourtPile, applyExternal, contentsOf, move, slotsOf, startGame, supplyOf } from '@arcs/engine'
import type { Continue, GameState } from '@arcs/engine'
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
  it("draws the Pathfinder's Uncovering Clues as one button for each type that pays", () => {
    const start = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    const then = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }
    const search = (resource: string) => ({
      type: 'campaign/pathfinder-search',
      faction: 'red',
      system: '4-Arrow',
      resource,
      then,
      label: `Uncovering Clues: spend ${resource} to search 4-Arrow`,
    })
    const done = { type: 'turn/prelude-done', faction: 'red', label: 'Done' }
    const cont = { kind: 'ask', faction: 'red', prompt: 'Prelude', actions: [search('Weapon'), search('Psionic'), done] } as unknown as Continue
    const html = renderToStaticMarkup(createElement(PreludeScreen, { state: start.state, cont }))
    expect(html).toContain('Uncovering Clues — search 4-Arrow')
    expect(html).toContain('>Spend Weapon<')
    expect(html).toContain('>Spend Psionic<')
    expect(html).toContain('icon/weapon.webp')
  })


  it("draws the Hegemon's Planting Banners as one button, with the Banner's art and its planet", () => {
    const start = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    const then = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }
    const plant = { type: 'campaign/hegemon-plant', faction: 'red', system: '4-Arrow', then, label: 'Planting Banners: place a Banner at 4-Arrow' }
    const done = { type: 'turn/prelude-done', faction: 'red', label: 'Done' }
    const cont = { kind: 'ask', faction: 'red', prompt: 'Prelude', actions: [plant, done] } as unknown as Continue
    const html = renderToStaticMarkup(createElement(PreludeScreen, { state: start.state, cont }))
    expect(html).toContain('Planting Banners — 4-Arrow')
    expect(html).toContain('>Plant a Banner<')
    expect(html).toContain('figure/banner.webp')
    expect(html).toContain('title="Planting Banners: place a Banner at 4-Arrow"')
  })

  it('draws The Young Light as a card placed by a played Faithful card, not discarded', () => {
    const start = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    const then = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }
    const by = (taken: string, target: string) => ({
      type: 'campaign/place-by',
      faction: 'red',
      card: 'f08-16',
      taken,
      from: 'blue',
      then,
      label: `The Young Light: place it by ${target}`,
    })
    const done = { type: 'turn/prelude-done', faction: 'red', label: 'Done' }
    const offers = [by('Faithful-5', "blue's Faithful 5"), by('Faithful-2', "blue's face-down Faithful card"), done]
    const cont = { kind: 'ask', faction: 'red', prompt: 'Prelude', actions: offers } as unknown as Continue
    const html = renderToStaticMarkup(createElement(PreludeScreen, { state: start.state, cont }))
    expect(html).toContain('Guild cards — placed by a Faithful card until the round ends')
    expect(html).not.toContain('discarded to use')
    expect(html).toContain('<span class="pr-card-what">place it by blue&#x27;s Faithful 5</span>')
    expect(html).toContain('<span class="pr-card-what">place it by blue&#x27;s face-down Faithful card</span>')
    // The face-down card is not named.
    expect(html).not.toContain('Faithful 2')
  })

  it('draws a Guild card with nothing to do as a plain discard, its name said once', () => {
    const menu = preludeWithFullSlots()
    const html = renderToStaticMarkup(createElement(PreludeScreen, { state: menu.state, cont: menu.continue }))
    expect(html).toContain('<span class="pr-card-name">Mining Interest</span>')
    expect(html).toContain('<span class="pr-card-what">discard with no effect</span>')
  })
})
