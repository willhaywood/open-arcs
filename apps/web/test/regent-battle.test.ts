/**
 * A campaign regent beside Imperial ships chooses, of each target, whether to attack with them or
 * alone (`packages/campaign/src/regent-battle.ts`), and Rogue Admirals' holder how many of them
 * attack a rival regent. The battle window shows the choice under each target's name.
 *
 * Rendered to markup, with no browser: the buttons' text is the thing asserted.
 */

import { campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { CourtPile, Location, advance, applyExternal, contentsOf, move, parseFigureId, place, startGame, system } from '@arcs/engine'
import type { Action, FactionId, GameState, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Battle } from '../src/components/Battle.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }

/** Red's turn, with two red ships, two Imperial ships and a Free city on an emptied planet. */
function field(rival = false): { state: GameState; planet: SystemId } {
  let r = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  const planet = r.state.board.systems.find((s) => (system(s).buildingSlots ?? 0) >= 2)!
  let figures = r.state.figures
  for (const id of contentsOf(figures, Location.system(planet))) {
    figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const put = (color: 'red' | 'yellow' | 'empire' | 'free', piece: string, n: number): void => {
    const found = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)
    for (const id of found.slice(0, n)) figures = move(figures, id, Location.system(planet))
  }
  put('red', 'Ship', 2)
  put('empire', 'Ship', 2)
  put('free', 'City', 1)
  if (rival) put('yellow', 'Ship', 1)
  return { state: { ...r.state, current: 'red', figures, damaged: [] }, planet }
}

/** `field`, with a ship of yellow, a regent, there too, and red holding Rogue Admirals (f07-06). */
function rogueField(): { state: GameState; planet: SystemId } {
  const { state, planet } = field(true)
  const card = 'f07-06'
  const courtCards = state.courtCards.at.has(card) ? state.courtCards : place(state.courtCards, [card], CourtPile.deck())
  return { state: { ...state, courtCards: move(courtCards, card, CourtPile.secured('red')) }, planet }
}

describe('the battle window, for a regent beside Imperial ships', () => {
  it('offers the target with the Imperial ships and alone', () => {
    const { state, planet } = field()
    const declare: Action = { type: 'battle/system', faction: 'red', system: planet, then: STOP }
    const r = advance(state, declare, registry)
    const markup = renderToStaticMarkup(createElement(Battle, { state: r.state, cont: r.continue }))
    expect(markup).toContain('Attack with the Imperial ships beside you, or alone?')
    expect(markup).toContain('the Free States<span class="dg-target-note">with the Imperial ships</span>')
    expect(markup).toContain('the Free States<span class="dg-target-note">alone</span>')
    expect(markup).toContain('Cancel')
  })

  it('holding Rogue Admirals, says how many Imperial ships attack a rival regent', () => {
    const { state, planet } = rogueField()
    expect(campaignState(state).regents).toContain('yellow')
    const declare: Action = { type: 'battle/system', faction: 'red', system: planet, then: STOP }
    const r = advance(state, declare, registry)
    const markup = renderToStaticMarkup(createElement(Battle, { state: r.state, cont: r.continue }))
    expect(markup).toContain('Which Imperial ships attack with you?')
    expect(markup).toContain('yellow<span class="dg-target-note">with 2 Imperial ships</span>')
    expect(markup).toContain('yellow<span class="dg-target-note">with 1 Imperial ship</span>')
    expect(markup).toContain('yellow<span class="dg-target-note">alone</span>')
    expect(markup).toContain('the Free States<span class="dg-target-note">with the Imperial ships</span>')
  })

  it('and an outlaw\'s choice of target is as it was', () => {
    const { state, planet } = field()
    // Red's ships and the Free city stay; red is no longer a regent, so it may attack the Empire too.
    const { regents, firstRegent } = campaignState(state)
    const outlaw = withCampaignState(state, {
      regents: regents.filter((f) => f !== 'red'),
      firstRegent: firstRegent === 'red' ? undefined : firstRegent,
    })
    const declare: Action = { type: 'battle/system', faction: 'red', system: planet, then: STOP }
    const r = advance(outlaw, declare, registry)
    const markup = renderToStaticMarkup(createElement(Battle, { state: r.state, cont: r.continue }))
    expect(markup).toContain('More than one enemy is here — choose who to attack')
    expect(markup).not.toContain('dg-target-note')
  })
})
