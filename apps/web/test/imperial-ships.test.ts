/**
 * How many Imperial ships are left, where it is told: the Empire sheet, and the questions on the map
 * that place some (`imperial-ships.ts`).
 */

import { IMPERIAL_SHIPS, ON_BLIGHT_HUNGER, campaignOptions, fatesForSeats } from '@arcs/campaign'
import { Location, contentsOf, move, parseFigureId, register, startGame } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, LocationId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../src/components/Board.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { imperialShips } from '../src/imperial-ships.js'
import { showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'

const SEATS: FactionId[] = ['red', 'yellow', 'blue']
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const SUPPLY = Location.reserve('empire')

/** A campaign as it is dealt, with an Imperial ship in each of the Empire's 8 systems. */
const dealt = (): GameState =>
  startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, {}) }), gameRegistry()).state
/** `n` of the ships in the supply put somewhere else. */
function sent(state: GameState, n: number, to: LocationId): GameState {
  let figures = state.figures.contents.has(to) ? state.figures : register(state.figures, to)
  const ships = contentsOf(figures, SUPPLY).filter((id) => parseFigureId(id).piece === 'Ship')
  expect(ships.length).toBeGreaterThanOrEqual(n)
  for (const id of ships.slice(0, n)) figures = move(figures, id, to)
  return { ...state, figures }
}
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const noop = (): void => {}
/** The sheet's section on the ships. */
const told = (state: GameState): string =>
  /Imperial Ships.*?(?= Imperial Policy)/.exec(plain(renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop }))))![0].trim()

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  // The board measures itself in a layout effect, which a server render skips and warns of.
  vi.spyOn(console, 'error').mockImplementation(noop)
})
afterEach(() => {
  showNames(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the Empire sheet', () => {
  it('says how many ships are left, and that the rest are on the map', () => {
    expect(told(dealt())).toBe('Imperial Ships 7 of 15 left 8 on the map. A card that places Imperial ships places no more than are left.')
  })

  it('says where each of the others is, and what brings a Trophy back', () => {
    let state = sent(dealt(), 1, Location.trophies('red'))
    expect(told(state)).toContain('6 of 15 left 8 on the map, 1 held as a Trophy. ')
    expect(told(state)).toContain('Trophies come back once Warlord is scored, or the act ends.')
    state = sent(sent(state, 1, Location.trophies('blue')), 1, Location.captives('blue'))
    state = sent(sent(state, 1, Location.scrap()), 2, ON_BLIGHT_HUNGER)
    expect(told(state)).toContain('1 of 15 left 8 on the map, 2 held as Trophies, 1 held as a Captive, 2 on a card, 1 out of the game. ')
  })

  it('has every ship somewhere', () => {
    const state = sent(sent(dealt(), 2, 'a place of a later card'), 1, Location.captives('yellow'))
    expect(Object.values(imperialShips(state)).reduce((a, b) => a + b)).toBe(IMPERIAL_SHIPS)
    expect(imperialShips(state).cards).toBe(2)
  })
})

describe('a question on the map that places Imperial ships', () => {
  const hint = (type: string, left: number): string => {
    const state = sent(dealt(), 7 - left, Location.trophies('red'))
    const actions = [{ type, faction: 'red', system: state.board.systems[0]!, then: STOP }]
    return plain(renderToStaticMarkup(createElement(Board, { state, cont: { kind: 'ask', faction: 'red', prompt: '', actions } as unknown as Continue })))
  }

  it('says how many it will place, which is no more than are left', () => {
    expect(hint('campaign/requisition', 7)).toContain('click a system to place 2 Imperial ships')
    expect(hint('campaign/requisition', 1)).toMatch(/click a system to place 1 Imperial ship(?!s)/)
    expect(hint('campaign/rogue-admirals-place', 7)).toContain('click a system you control to place 3 Imperial ships')
    expect(hint('campaign/rogue-admirals-place', 1)).toMatch(/click a system you control to place 1 Imperial ship(?!s)/)
  })
})

describe("the count of a player's own ships and agents", () => {
  it("says whose supply it is, on everyone's board", () => {
    showNames({ factions: SEATS, names: { yellow: 'Alex' } })
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state: dealt(), current: 'red' }))
    for (const name of ['red', 'Alex', 'blue']) {
      for (const pieces of ['ships', 'agents']) expect(markup).toMatch(new RegExp(`title="\\d+ of \\d+ ${pieces} left in ${name}&#x27;s supply"`))
    }
    expect(markup).not.toContain('your supply')
  })
})
