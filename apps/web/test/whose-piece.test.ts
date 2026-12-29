/**
 * Two questions a Guild card puts to its holder about the rivals, as the question window draws
 * them: whom an Interest steals from once the supply is out, and whose Captive Press Gang returns.
 * Execute asks the second too, on the strip, where every option is a button with its label.
 */

import {
  CourtPile,
  Location,
  RULES_VERSION,
  advance,
  contentsOf,
  move,
  parseFigureId,
  register,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import { AskModal } from '../src/components/AskModal.js'
import { namedAsk, showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

const registry = gameRegistry()
const FACTIONS: readonly FactionId[] = ['red', 'yellow', 'blue']
/** Never reached: each question comes before it. */
const THEN: Action = { type: 'turn/lead-main', faction: 'red' }

const table = (card: string): GameState => {
  const { state } = startGame({ board: 'Board3MixUp', factions: [...FACTIONS], seed: 1 }, registry)
  return { ...state, rulesVersion: RULES_VERSION, courtCards: move(state.courtCards, card, CourtPile.secured('red')) }
}
const drawn = (r: RuleResult): string =>
  renderToStaticMarkup(createElement(AskModal, { state: r.state, cont: namedAsk(r.continue) }))
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

afterEach(() => showNames(null))

describe('an Interest that steals', () => {
  /** Red's slots empty and the Material out, but for one each of yellow's and blue's. */
  function dry(): RuleResult {
    const state = table('bc02')
    let resources = register(state.resources, 'test:aside')
    for (const f of FACTIONS) {
      for (const slot of slotsOf(state, f)) for (const id of contentsOf(resources, slot)) resources = move(resources, id, 'test:aside')
    }
    for (const id of supplyOf(resources, 'Material')) resources = move(resources, id, 'test:aside')
    const material = contentsOf(resources, 'test:aside').filter((id) => id.startsWith('Material'))
    for (const [i, f] of (['yellow', 'blue'] as const).entries()) resources = move(resources, material[i]!, slotsOf(state, f)[0]!)
    const spend = { type: 'turn/prelude-guild', faction: 'red', suit: 'Aggression', pips: 1, ability: 'fill-slots', card: 'bc02', resource: 'Material' }
    return advance({ ...state, resources }, spend, registry)
  }

  it('is asked in the question window, under the card, a tile to a rival by name', () => {
    showNames({ factions: [...FACTIONS], names: { yellow: 'Alex' } })
    const r = dry()
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = drawn(r)
    expect(plain(html)).toContain('Mining Interest')
    expect(plain(html)).toContain('Steal Material from Alex')
    expect(plain(html)).toContain('Steal Material from blue')
    expect(html.match(/icon\/material\.webp/g)).toHaveLength(2)
  })
})

describe("Prison Wardens, holding two rivals' agents", () => {
  function holding(): GameState {
    const state = table('bc12')
    let { figures } = state
    for (const f of ['yellow', 'blue'] as const) {
      const agent = contentsOf(figures, Location.reserve(f)).find((id) => parseFigureId(id).piece === 'Agent')!
      figures = move(figures, agent, Location.captives('red'))
    }
    return { ...state, figures }
  }
  const asked = (alt: string): RuleResult =>
    advance(holding(), { type: 'action/guild-alt', faction: 'red', alt, then: THEN }, registry)

  it('Press Gang draws a row of resources for each', () => {
    const text = plain(drawn(asked('pressgang')))
    expect(text).toContain('Return a yellow agent')
    expect(text).toContain('Return a blue agent')
    expect(text.match(/Gain Relic/g)).toHaveLength(2)
  })

  it('Execute names whose on each button', () => {
    const r = asked('execute')
    expect(surfaceFor(r.continue)).toBe('strip')
    const labels = r.continue.kind === 'ask' ? r.continue.actions.map((a) => a['label']) : []
    expect(labels.slice(0, 2)).toEqual(['Execute a yellow Agent → trophy', 'Execute a blue Agent → trophy'])
  })
})
