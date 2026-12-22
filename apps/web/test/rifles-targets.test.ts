/**
 * Galactic Rifles on the map: every target the engine offers can be picked.
 *
 * The map drew one click per struck system, so of two rivals in one adjacent system only the last
 * could be fired at, and nothing else on screen offered the other. A system with several targets now
 * opens a menu of them, as Build's does.
 *
 * Rendered to markup, with no browser.
 */

import { Location, advance, connectedSystems, contentsOf, move, parseFigureId, startGame } from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Board, riflesSystems } from '../src/components/Board.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue']
const STOP = { type: 'turn/lead-main', faction: 'red' }

/** Red's three ships ready to fire, and a ship of each rival in the adjacent system of its index. */
function volley(rivals: readonly (readonly [FactionId, number])[]): { r: RuleResult; near: readonly SystemId[] } {
  const { state } = startGame({ board: 'Board3Frontiers', factions: SEATS, seed: 1 }, registry)
  const from = state.board.systems.find((s) => connectedSystems(state.board, s).length >= 2)!
  const near = connectedSystems(state.board, from)
  let figures = state.figures
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const put = (color: ColorId, at: SystemId, n: number): void => {
    const ships = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship')
    for (const id of ships.slice(0, n)) figures = move(figures, id, Location.system(at))
  }
  put('red', from, 3)
  for (const [color, i] of rivals) put(color, near[i]!, 1)
  const field: GameState = { ...state, current: 'red', figures, damaged: [] }
  return { r: advance(field, { type: 'rifles/target', faction: 'red', from, then: STOP }, registry), near }
}

const rolls = (r: RuleResult): readonly Action[] =>
  r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'rifles/roll') : []
const map = (r: RuleResult): string => renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))

describe('Galactic Rifles on the map', () => {
  it('keeps both of two rivals in one system, and says there is a choice', () => {
    const { r, near } = volley([['yellow', 0], ['blue', 0]])
    expect(rolls(r).map((a) => [a['at'], a['enemy']])).toEqual([[near[0], 'yellow'], [near[0], 'blue']])
    expect([...riflesSystems(r.continue).map.values()].flat()).toEqual(rolls(r))
    expect(map(r)).toContain(`<title>Fire Rifles into ${near[0]}…</title>`)
  })

  it('fires on the click where a system holds one target', () => {
    const { r, near } = volley([['yellow', 0], ['blue', 1]])
    expect([...riflesSystems(r.continue).map.entries()]).toEqual(rolls(r).map((a) => [a['at'], [a]]))
    expect(map(r)).toMatch(new RegExp(`<title>Fire at \\w+ in ${near[0]}</title>`))
    expect(map(r)).not.toContain('…</title>')
  })
})
