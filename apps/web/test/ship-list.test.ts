/**
 * "How many carry on?" on the map (docs/10, "Moving by clicking the map"): a ship drawn for each
 * one that goes, and where that is too big for the map, each kind once with its number.
 *
 * Rendered to markup with no browser, which draws the map at its first size, 800x562.
 */
import { Location, advance, connectedSystems, contentsOf, move, parseFigureId, startGame } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Board } from '../src/components/Board.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow']

/** The rows of Red's move of a fleet this big: how many ships each draws, and the number it has. */
function rows(count: number): (number | string)[][] {
  const start = startGame({ board: 'Board2Frontiers', factions: SEATS, seed: 1 }, registry).state
  let { figures } = start
  for (const s of start.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const from = start.board.systems.find((s) => !s.endsWith('Gate'))!
  const to = connectedSystems(start.board, from)[0]!
  const ships = contentsOf(figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Ship').slice(0, count)
  expect(ships).toHaveLength(count)
  for (const id of ships) figures = move(figures, id, Location.system(from))
  const state: GameState = { ...start, figures, current: 'red' }
  const then = { type: 'turn/lead-main', faction: 'red' }
  const picking = advance(state, { type: 'action/take', faction: 'red', action: 'Move', then }, registry)
  const leg = picking.continue.kind === 'ask' ? picking.continue.actions : []
  const pick = leg.find((a) => a.type === 'action/move-pick' && a['from'] === from && a['to'] === to)!
  const r = advance(picking.state, pick, registry)
  const map = renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))
  return [...map.matchAll(/<g class="fp-row">(.*?)<\/g>/g)].map(([, row]) => [
    row!.match(/<image/g)?.length ?? 0,
    ...[...row!.matchAll(/<text[^>]*>(.*?)<\/text>/g)].map(([, n]) => n!),
  ])
}

describe('the ships that carry on', () => {
  it('are drawn one by one, with how many at the end of the row', () => {
    expect(rows(4)).toEqual([[4, '4'], [3, '3'], [2, '2'], [1, '1']])
  })

  it('are counted where the longest row would be wider than the map', () => {
    expect(rows(15)).toEqual(Array.from({ length: 15 }, (_, i) => [1, `×${15 - i}`]))
  })
})
