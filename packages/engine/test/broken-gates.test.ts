/**
 * Gates taken out of play, for the campaign's Gate Wraith (docs/30 section 6.6): the board without
 * them and with the map's center, where a card's "each gate" and "each system of a cluster" put
 * their pieces then, Force Beams into the center, a city there, and where a mode sends a destroyed
 * piece. A base game breaks no gate, and each of these is what it was.
 */

import { describe, expect, it } from 'vitest'

import {
  Continue as C,
  CourtPile,
  FORCE_BEAMS,
  Location,
  TWISTED_PASSAGE,
  advance,
  besideBroken,
  board,
  breakGate,
  clusterPlaces,
  contentsOf,
  defaultRegistry,
  destroyedHome,
  gateCityTypes,
  gatePlaces,
  guideLanes,
  move,
  parseFigureId,
  place,
  placedAt,
  placesLeft,
  register,
  startGame,
  system,
  unhandled,
} from '../src/index.js'
import type { Action, ColorId, GameState, Piece, SystemId } from '../src/index.js'

const STOP: Action = { type: 'test/stop' }
const registry = defaultRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop' ? { state, continue: C.ask('red', [{ ...STOP, label: 'stop' }], 'stop') } : unhandled(state),
})

const FULL = board('BoardFull')
const BROKEN = breakGate(FULL, '4-Gate')

/**
 * Three players on the whole map with every ship in supply, and cluster 4's gate broken if asked.
 */
function table(broken = true): GameState {
  const s = startGame({ board: 'BoardFull', factions: ['red', 'yellow', 'blue'], seed: 3 }, registry).state
  let figures = broken ? register(s.figures, Location.system(TWISTED_PASSAGE)) : s.figures
  for (const at of s.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(at))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  return { ...s, figures, board: broken ? BROKEN : s.board, damaged: [], ruleChain: [...s.ruleChain, 'test-terminal'] }
}

const reserve = (state: GameState, color: ColorId, piece: Piece): string[] =>
  contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)
function put(state: GameState, s: SystemId, color: ColorId, piece: Piece = 'Ship', n = 1): GameState {
  let { figures } = state
  for (const id of reserve(state, color, piece).slice(0, n)) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const ships = (state: GameState, s: SystemId, color: ColorId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => id.startsWith(`${color}/Ship/`)).length

describe('a board with a gate broken', () => {
  it('has the center in play for the gate, next to nothing, and the ring cut', () => {
    expect(BROKEN.systems).toHaveLength(FULL.systems.length)
    expect(BROKEN.systems).toContain(TWISTED_PASSAGE)
    expect(BROKEN.systems).not.toContain('4-Gate')
    expect(BROKEN.clusters).toEqual(FULL.clusters)
    expect(BROKEN.adjacency.get(TWISTED_PASSAGE)).toEqual([])
    for (const [s, next] of BROKEN.adjacency) {
      expect(next, s).not.toContain('4-Gate')
      if (s !== TWISTED_PASSAGE) expect(next, s).toEqual(FULL.adjacency.get(s)!.filter((n) => n !== '4-Gate'))
    }
    // The printed board is as it was.
    expect(FULL.systems).toContain('4-Gate')
    expect(FULL.broken).toBeUndefined()
  })

  it('knows what was beside the gate, and where a piece placed there goes', () => {
    expect(besideBroken(BROKEN)).toEqual(['3-Gate', '4-Arrow', '4-Crescent', '4-Hex', '5-Gate'])
    // A second one beside it is out of play itself, and the systems of both are listed once.
    const two = breakGate(BROKEN, '5-Gate')
    expect(besideBroken(two)).toEqual(['3-Gate', '4-Arrow', '4-Crescent', '4-Hex', '5-Arrow', '5-Crescent', '5-Hex', '6-Gate'])
    expect([placedAt(two, '4-Gate'), placedAt(two, '3-Gate'), placedAt(two, '4-Hex')]).toEqual([TWISTED_PASSAGE, '3-Gate', '4-Hex'])
    expect(two.broken).toEqual(['4-Gate', '5-Gate'])
  })

  it('gives the center a piece for itself and for each gate broken', () => {
    const two = breakGate(BROKEN, '5-Gate')
    expect(gatePlaces(two)).toEqual(['1-Gate', '2-Gate', '3-Gate', '6-Gate', TWISTED_PASSAGE, TWISTED_PASSAGE, TWISTED_PASSAGE])
    expect(clusterPlaces(two, 4)).toEqual(['4-Arrow', '4-Crescent', '4-Hex', TWISTED_PASSAGE])
    expect(clusterPlaces(two, 1)).toEqual(FULL.systems.filter((s) => system(s).cluster === 1))
    expect(placesLeft(gatePlaces(two), ['1-Gate', TWISTED_PASSAGE])).toEqual(['2-Gate', '3-Gate', '6-Gate', TWISTED_PASSAGE, TWISTED_PASSAGE])
  })

  it('cannot be a planet, the center or a gate out of play already', () => {
    for (const s of ['4-Hex', TWISTED_PASSAGE, '4-Gate']) expect(() => breakGate(BROKEN, s), s).toThrow('is not a gate to break')
  })

  it('is nothing to a printed board: its gates and clusters are its own systems', () => {
    for (const name of ['BoardFull', 'Board3MixUp'] as const) {
      const printed = board(name)
      expect(besideBroken(printed)).toEqual([])
      expect(gatePlaces(printed)).toEqual(printed.systems.filter((s) => system(s).isGate))
      for (const n of printed.clusters) expect(clusterPlaces(printed, n)).toEqual(printed.systems.filter((s) => system(s).cluster === n))
      for (const s of printed.systems) expect(placedAt(printed, s)).toBe(s)
    }
  })
})

describe('cards that place a ship in each gate or in each system of a cluster', () => {
  it('Gatekeepers: at each gate in play, the center for itself, and the center for the broken one', () => {
    let state = table()
    state = { ...state, courtCards: move(state.courtCards, 'bc08', CourtPile.secured('red')) }
    const r = advance(
      state,
      { type: 'turn/prelude-guild', faction: 'red', suit: 'Aggression', pips: 1, ability: 'gates', card: 'bc08' },
      registry,
    )
    expect(['1-Gate', '2-Gate', '3-Gate', '5-Gate', '6-Gate'].map((s) => ships(r.state, s, 'red'))).toEqual([1, 1, 1, 1, 1])
    expect(ships(r.state, TWISTED_PASSAGE, 'red')).toBe(2)
  })

  it('Mass Uprising: with a planet and the center for a cluster whose gate is broken', () => {
    const state = table()
    let r = advance(state, { type: 'vox/uprising', faction: 'red', cluster: 4, left: 4, card: 'bc26', then: STOP }, registry)
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'vox/uprising-place') r = advance(r.state, r.continue.actions[0]!, registry)
    expect(['4-Arrow', '4-Crescent', '4-Hex', TWISTED_PASSAGE].map((s) => ships(r.state, s, 'red'))).toEqual([1, 1, 1, 1])
  })
})

describe('the center itself', () => {
  it('takes ships by Force Beams, and gives none', () => {
    const lore = (s: GameState): GameState => ({ ...s, lores: { ...s.lores, red: [FORCE_BEAMS] } })
    const near = lore(put(put(put(table(), '4-Hex', 'red', 'Starport'), '4-Hex', 'yellow'), TWISTED_PASSAGE, 'yellow'))
    const lanes = guideLanes(near, 'red')
    expect(lanes).toContainEqual({ from: '4-Hex', to: TWISTED_PASSAGE })
    expect(lanes.filter((l) => l.from === TWISTED_PASSAGE)).toEqual([])
    // The starport may be the one in the center, and with neither there is no lane.
    const inside = lore(put(put(table(), TWISTED_PASSAGE, 'red', 'Starport'), '4-Hex', 'yellow'))
    expect(guideLanes(inside, 'red')).toEqual([{ from: '4-Hex', to: TWISTED_PASSAGE }])
    expect(guideLanes(lore(put(table(), '4-Hex', 'yellow')), 'red')).toEqual([])
  })

  it('makes a city there Psionic', () => {
    expect(gateCityTypes(table(), TWISTED_PASSAGE)).toEqual(['Psionic'])
    expect(gateCityTypes(table(), '4-Hex')).toEqual([])
  })
})

describe('destroyedTo: where a mode sends a destroyed piece', () => {
  const REST = 'test-rest'
  const resting = (state: GameState): GameState => ({
    ...state,
    figures: register(state.figures, REST),
    hooks: { ...state.hooks, destroyedTo: (_s, id) => (parseFigureId(id).piece === 'Ship' ? REST : undefined) },
  })

  it('is asked of the piece, and with no answer it is the supply', () => {
    const state = table()
    const [ship, city] = [reserve(state, 'red', 'Ship')[0]!, reserve(state, 'red', 'City')[0]!]
    expect([destroyedHome(state, ship), destroyedHome(state, city)]).toEqual([Location.reserve('red'), Location.reserve('red')])
    expect([destroyedHome(resting(state), ship), destroyedHome(resting(state), city)]).toEqual([REST, Location.reserve('red')])
  })

  it('has the ship martyred, the Trophy spent for an action, and the Trophies returned at scoring', () => {
    const here = put(put(table(), '1-Hex', 'red'), '1-Hex', 'yellow')
    const [mine, theirs] = ['red', 'yellow'].map((c) => contentsOf(here.figures, Location.system('1-Hex')).find((id) => id.startsWith(c))!)
    const martyred = (state: GameState): GameState =>
      advance(state, { type: 'action/martyr', faction: 'red', system: '1-Hex', martyr: mine!, victim: theirs!, then: STOP }, registry).state
    expect(martyred(here).figures.at.get(mine!)).toBe(Location.reserve('red'))
    expect(martyred(resting(here)).figures.at.get(mine!)).toBe(REST)
    // The one destroyed for it is a Trophy whatever the mode says.
    expect(martyred(resting(here)).figures.at.get(theirs!)).toBe(Location.trophies('red'))

    const won = { ...martyred(resting(here)), declared: [] }
    const scored = advance(won, { type: 'ambition/score' }, registry).state
    expect(scored.figures.at.get(theirs!)).toBe(Location.trophies('red'))
    const warlord: GameState = { ...won, declared: [{ ambition: 'Warlord', marker: { high: 5, low: 3 }, round: 1 }] }
    const back = (state: GameState): string | undefined => advance(state, { type: 'ambition/score' }, registry).state.figures.at.get(theirs!)
    expect([back(warlord), back({ ...warlord, hooks: here.hooks })]).toEqual([REST, Location.reserve('yellow')])
  })
})
