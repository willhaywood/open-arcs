/**
 * The raid window's shelves: every purchase the engine offers is drawn on one of them.
 *
 * A player in a base game could not raid Sworn Guardians: the engine offers it alone while the
 * defender holds it (docs/20 B2), as its own kind, `'guardians'`, and the window drew resources and
 * guild cards only, so it showed nothing to take but the stop.
 */

import { CourtPile, Location, advance, contentsOf, defaultRegistry, move, parseFigureId, startGame } from '@arcs/engine'
import type { Action, GameState } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { raidShelves } from '../src/components/RaidModal.js'

const SWORN_GUARDIANS = 'bc22'
const MINING_INTEREST = 'bc02'

/** The raid's offers when red raids yellow with `keys`, yellow holding the given guild cards. */
function offers(keys: number, held: readonly string[]): Action[] {
  const registry = defaultRegistry()
  let state: GameState = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state
  const system = state.board.systems[0]!

  const contents = new Map(state.courtCards.contents)
  const at = new Map(state.courtCards.at)
  for (const id of held) {
    const from = at.get(id)
    if (from !== undefined) contents.set(from, (contents.get(from) ?? []).filter((c) => c !== id))
    contents.set(CourtPile.secured('yellow'), [...(contents.get(CourtPile.secured('yellow')) ?? []), id])
    at.set(id, CourtPile.secured('yellow'))
  }
  state = { ...state, courtCards: { ...state.courtCards, contents, at } }
  // A raid needs an attacking ship left.
  const ship = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Ship')!
  state = { ...state, figures: move(state.figures, ship, Location.system(system)) }

  const ctx = {
    faction: 'red',
    system,
    enemy: 'yellow',
    self: 0,
    intercepted: 0,
    ships: 0,
    buildings: 0,
    keys,
    razed: false,
    then: { type: 'turn/lead-main', faction: 'red' },
  }
  const next = advance(state, { type: 'battle/finish', ctx }, registry).continue
  return next.kind === 'ask' ? next.actions.filter((a) => a.type === 'battle/raid-take') : []
}

describe('the raid shelves', () => {
  it('draw Sworn Guardians on the card shelf, the one purchase while yellow holds it', () => {
    const takes = offers(6, [MINING_INTEREST, SWORN_GUARDIANS])
    expect(takes.map((a) => a['target'])).toEqual([SWORN_GUARDIANS])
    const { resources, cards } = raidShelves(takes)
    expect(resources).toEqual([])
    expect(cards.map((a) => a['target'])).toEqual([SWORN_GUARDIANS])
  })

  it('put every purchase the engine offers on a shelf', () => {
    for (const held of [[MINING_INTEREST], [MINING_INTEREST, SWORN_GUARDIANS]]) {
      const takes = offers(6, held)
      expect(takes.length).toBeGreaterThan(0)
      const { resources, cards } = raidShelves(takes)
      expect(resources.length + cards.length).toBe(takes.length)
    }
  })
})
