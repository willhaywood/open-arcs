/**
 * The raid window's shelves: every purchase the engine offers is drawn on one of them. And its
 * purse, the dice that earned the keys.
 *
 * A player in a base game could not raid Sworn Guardians: the engine offers it alone while the
 * defender holds it (docs/20 B2), as its own kind, `'guardians'`, and the window drew resources and
 * guild cards only, so it showed nothing to take but the stop.
 */

import { CourtPile, Location, advance, contentsOf, defaultRegistry, move, parseFigureId, startGame } from '@arcs/engine'
import type { Action, Continue, DieRoll, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { RaidModal, raidShelves } from '../src/components/RaidModal.js'
import { SHORT_QUERY } from '../src/components/map-touch.js'

/** The media query that holds. Markup drawn with no browser has none. */
let holds: string | undefined
vi.mock('../src/components/map-touch.js', async (original) => ({
  ...(await original<object>()),
  useMedia: (query: string) => query === holds,
}))

const SWORN_GUARDIANS = 'bc22'
const MINING_INTEREST = 'bc02'

/** What red is asked when raiding yellow with `keys`, yellow holding the given guild cards. */
function raid(keys: number, held: readonly string[], dice?: readonly DieRoll[]): { state: GameState; cont: Continue } {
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
    ...(dice === undefined ? {} : { dice }),
    then: { type: 'turn/lead-main', faction: 'red' },
  }
  const next = advance(state, { type: 'battle/finish', ctx }, registry)
  return { state: next.state, cont: next.continue }
}
/** The raid's offers alone. */
function offers(keys: number, held: readonly string[]): Action[] {
  const { cont } = raid(keys, held)
  return cont.kind === 'ask' ? cont.actions.filter((a) => a.type === 'battle/raid-take') : []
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

describe("the raid's dice", () => {
  afterEach(() => void (holds = undefined))
  const die = (face: number, kind: DieRoll['die'] = 'Raid'): DieRoll => ({ die: kind, face })
  // Two keys, none, one, a hit of another kind of die, and one: four keys in all, on three dice.
  const ROLL = [die(2), die(1), die(3), die(1, 'Assault'), die(4)]
  const drawn = (keys: number, dice?: readonly DieRoll[]): string =>
    renderToStaticMarkup(createElement(RaidModal, raid(keys, [MINING_INTEREST], dice)))
  const dimmed = (html: string): boolean[] => [...html.matchAll(/class="die( locked)?"/g)].map((m) => m[1] !== undefined)

  it('are the ones that came up keys, as solid dice lying in a tray and not thrown again', () => {
    const html = drawn(4, ROLL)
    expect(dimmed(html)).toEqual([false, false, false])
    expect(html).toContain('dice-tray')
    expect(html).not.toContain('dice-finish')
    expect(html).toContain('role="img" aria-label="2 keys, intercept; 1 building hit, 1 key; 1 key, 1 self-hit"')
    expect(html).toContain('4 keys to spend')
    expect(html.indexOf('keys to spend')).toBeLessThan(html.indexOf('dice-tray'))
    expect(html.indexOf('dice-tray')).toBeLessThan(html.indexOf('raid-shelf'))
  })

  it('dim from the last one back, each once all of its keys are spent', () => {
    expect(dimmed(drawn(3, ROLL))).toEqual([false, false, true])
    expect(dimmed(drawn(2, ROLL))).toEqual([false, true, true])
    // One of its two is still there to spend.
    const html = drawn(1, ROLL)
    expect(dimmed(html)).toEqual([false, true, true])
    expect(html).toContain('aria-label="2 keys, intercept; 1 building hit, 1 key (spent); 1 key, 1 self-hit (spent)"')
    expect(html).toContain('1 key to spend')
  })

  it('have no tray where there are none to show', () => {
    for (const dice of [undefined, [die(1), die(1, 'Assault')]]) {
      const html = drawn(2, dice)
      expect(html).toContain('2 keys to spend')
      expect(html).not.toMatch(/dice-tray|role="img"/)
    }
  })

  it('are small on a phone held sideways, where the goods need the height', () => {
    const scale = (html: string): string => /transform:scale\(([\d.]+)\)/.exec(html)![1]!
    expect(scale(drawn(4, ROLL))).toBe('1')
    holds = SHORT_QUERY
    expect(scale(drawn(4, ROLL))).toBe('0.6')
  })
})
