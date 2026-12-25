/**
 * Build's hint bar says when an empty supply is all that stops a ship (`outOfShips`).
 *
 * A player with every ship on the map or in Trophies built a starport, was offered no ship at it,
 * and took the new starport for the reason.
 *
 * Rendered to markup, with no browser.
 */

import { readFileSync } from 'node:fs'

import { Location, advance, contentsOf, loadGame, move, parseFigureId, startGame } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Board, outOfShips } from '../src/components/Board.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue']
const NOTE = '(no ships left in supply)'
const PIPS = { type: 'turn/pips', faction: 'red', suit: 'Construction', done: 1, total: 2, cancelable: true }

const reds = (state: GameState, piece: string): string[] =>
  [...state.figures.at.keys()].filter((id) => parseFigureId(id).color === 'red' && parseFigureId(id).piece === piece)

/** Red about to Build, with so many ships in supply and the rest in yellow's Trophies. */
function red(ships: number): GameState {
  const { state } = startGame({ board: 'Board3Frontiers', factions: SEATS, seed: 1 }, registry)
  let figures = state.figures
  reds(state, 'Ship').forEach((id, i) => {
    figures = move(figures, id, i < ships ? Location.reserve('red') : Location.trophies('yellow'))
  })
  return { ...state, current: 'red', figures }
}

const build = (state: GameState): RuleResult =>
  advance(state, { type: 'action/take', action: 'Build', faction: 'red', then: PIPS }, registry)
const offers = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const offersShip = (r: RuleResult): boolean => offers(r).some((a) => a['piece'] === 'Ship')
const map = (r: RuleResult): string => renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))
const portOf = (state: GameState): string =>
  reds(state, 'Starport').find((id) => String(state.figures.at.get(id)).startsWith('system:'))!

describe('Build with no ships in supply', () => {
  it('says so where a starport stands ready', () => {
    const r = build(red(0))
    expect(offers(r).length).toBeGreaterThan(1)
    expect(offersShip(r)).toBe(false)
    expect(map(r)).toContain(NOTE)
  })

  it('says nothing with a ship in supply, which is offered', () => {
    const r = build(red(1))
    expect(offersShip(r)).toBe(true)
    expect(map(r)).not.toContain(NOTE)
  })

  it('says nothing where a ship in supply would not help', () => {
    // The starport has built its ship this turn.
    const state = red(0)
    const worked = build({ ...state, workedThisTurn: [portOf(state)] })
    expect(outOfShips(worked.state, 'red')).toBe(false)
    expect(map(worked)).not.toContain(NOTE)
    // There is no starport on the map.
    const none = build({ ...state, figures: move(state.figures, portOf(state), Location.reserve('red')) })
    expect(outOfShips(none.state, 'red')).toBe(false)
    expect(map(none)).not.toContain(NOTE)
  })

  it('counts the starport built this turn', () => {
    const start = red(0)
    // Red's one starport goes back, so that the next one built is the only one.
    const state = { ...start, figures: move(start.figures, portOf(start), Location.reserve('red')) }
    const port = offers(build(state)).find((a) => a.type === 'action/build' && a['piece'] === 'Starport')!
    const built = advance(state, port, registry).state
    const at = port['system'] as SystemId
    expect(contentsOf(built.figures, Location.system(at)).some((id) => /^red\/Starport/.test(id))).toBe(true)
    expect(outOfShips(built, 'red')).toBe(true)
  })

  it('says so for a ship built at a Flagship (campaign)', () => {
    const save = readFileSync(new URL('../../../saves/campaigns/flagship-build.json', import.meta.url), 'utf8')
    const { state, continue: asked } = loadGame(save, registry).result
    if (asked.kind !== 'ask') throw new Error('the save asks nothing')
    const f = asked.faction
    const ship = asked.actions.find((a) => a.type === 'campaign/flagship-ship')!
    expect(outOfShips(state, f)).toBe(false)

    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve(f))) {
      if (parseFigureId(id).piece === 'Ship') figures = move(figures, id, Location.trophies(state.factions.find((x) => x !== f)!))
    }
    const r = advance({ ...state, figures }, { type: 'action/take', action: 'Build', faction: f, then: ship['then'] }, registry)
    expect(offers(r).some((a) => a.type === 'campaign/flagship-ship')).toBe(false)
    expect(map(r)).toContain(NOTE)
  })
})
