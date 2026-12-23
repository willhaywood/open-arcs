/**
 * Hooks a mode may answer. Two were first for the campaign's kept Founder (docs/29 section 9):
 *
 *   - `scoresAsOne`, by which an ambition is scored for several players as one (`scoreAsOne`);
 *   - `buildsFresh`, by which what a player builds is fresh where a rival controls the system.
 *
 * And two for the Survivalist (docs/30 section 6.2):
 *
 *   - `firstPaysSecond`, by which first place pays a player what second does;
 *   - `keepsCaptives`, by which a player keeps some of their Captives as Tyrant is scored.
 *
 * With no answer, each leaves the base game as it was.
 */

import { describe, expect, it } from 'vitest'

import {
  Location,
  ResourceSlot,
  ScoreAmbitions,
  advance,
  contentsOf,
  defaultRegistry,
  move,
  parseFigureId,
  register,
  scoreAsOne,
  startGame,
  supplyOf,
} from '../src/index.js'
import type { Ambition, AmbitionMarker, FactionId, GameState, Resource, RuleHooks, SystemId } from '../src/index.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const BOARDS = { 2: 'Board2Frontiers', 3: 'Board3MixUp', 4: 'Board4MixUp1' } as const

/**
 * A new game with every resource in the supply, those of the two-player ambition boxes too. Nobody
 * has built enough cities to be due bonus city Power.
 */
function bare(players: 2 | 3 | 4 = 4): GameState {
  const s = startGame({ board: BOARDS[players], factions: SEATS.slice(0, players), seed: 1 }, defaultRegistry()).state
  let { resources } = s
  for (const [id, at] of s.resources.at) if (!at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(id.split('#')[0] as Resource))
  return { ...s, resources }
}

/** `f` holding `n` of a resource, in the first slots of their board that are empty. */
function having(state: GameState, f: FactionId, r: Resource, n: number): GameState {
  let { resources } = state
  let placed = 0
  for (let slot = 0; placed < n; slot++) {
    const pile = ResourceSlot.citySlot(f, slot)
    if (contentsOf(resources, pile).length > 0) continue
    resources = move(resources, supplyOf(resources, r)[0]!, pile)
    placed += 1
  }
  return { ...state, resources }
}

/** Every city off `f`'s board, so that a win pays them 5 bonus city Power. */
function built(state: GameState, f: FactionId): GameState {
  let figures = state.figures.contents.has('test:built') ? state.figures : register(state.figures, 'test:built')
  for (const id of contentsOf(figures, Location.reserve(f))) if (parseFigureId(id).piece === 'City') figures = move(figures, id, 'test:built')
  return { ...state, figures }
}

const five: AmbitionMarker = { high: 5, low: 3 }
const three: AmbitionMarker = { high: 3, low: 2 }
const declared = (state: GameState, ambition: Ambition, ...markers: AmbitionMarker[]): GameState => ({
  ...state,
  declared: [...state.declared, ...markers.map((marker) => ({ ambition, marker, round: 1 }))],
})
const hooked = (state: GameState, hooks: RuleHooks): GameState => ({ ...state, hooks: { ...state.hooks, ...hooks } })
const group = (state: GameState, members: readonly FactionId[], ambition: Ambition = 'Tycoon'): GameState =>
  hooked(state, { scoresAsOne: (_s, a) => (a === ambition ? { name: 'Group', members } : undefined) })

const score = (state: GameState): GameState => advance(state, ScoreAmbitions(), defaultRegistry()).state
const gains = (before: GameState, after: GameState): Partial<Record<FactionId, number>> =>
  Object.fromEntries(before.factions.map((f) => [f, (after.power[f] ?? 0) - (before.power[f] ?? 0)]).filter(([, n]) => n !== 0))
const since = (before: GameState, after: GameState): string[] => after.log.slice(before.log.length)

describe('scoresAsOne', () => {
  it('is asked nothing in a base game, where every player ranks alone', () => {
    const state = declared(having(having(bare(), 'red', 'Fuel', 2), 'yellow', 'Fuel', 1), 'Tycoon', five)
    expect(scoreAsOne(state, 'Tycoon')).toBeUndefined()
    const after = score(state)
    expect(gains(state, after)).toEqual({ red: 5, yellow: 3 })
    // And in the mode that has it, every ambition but the one it names.
    expect(gains(state, score(group(state, ['red', 'yellow'], 'Keeper')))).toEqual({ red: 5, yellow: 3 })
  })

  it('puts the members\' counts together, and splits first and second place evenly', () => {
    // Blue has the most of anyone alone. Red, yellow and white have more between them.
    let state = declared(bare(), 'Tycoon', five)
    for (const [f, n] of [['red', 2], ['yellow', 1], ['white', 1]] as const) state = having(state, f, 'Fuel', n)
    state = group(having(state, 'blue', 'Material', 3), ['red', 'yellow', 'white'])
    expect(scoreAsOne(state, 'Tycoon')).toEqual({
      name: 'Group',
      members: ['red', 'yellow', 'white'],
      total: 4,
      first: 'group',
      pot: 8,
      tied: [],
      paid: { red: 2, yellow: 2, white: 2 },
      ownWin: 'blue',
    })
    const after = score(state)
    // Eight among three: 2 each, and the 2 left over are lost.
    expect(gains(state, after)).toEqual({ red: 2, yellow: 2, white: 2 })
    expect(since(state, after).slice(0, 5)).toEqual([
      'the Group won Tycoon with 4, for 8 power split evenly among 3',
      "red gained 2 power from the Group's Tycoon",
      "yellow gained 2 power from the Group's Tycoon",
      "white gained 2 power from the Group's Tycoon",
      'blue won Tycoon by their own count',
    ])
    expect(after.ambitionWins).toEqual([{ faction: 'blue', ambition: 'Tycoon', power: 0 }])
    // The group took first place, so no player did, and nobody is second to it.
    expect(after.ambitionPlaces).toEqual([{ ambition: 'Tycoon', first: undefined, tied: [], second: undefined }])
  })

  it('pays a member who counts nothing, and no member bonus city Power', () => {
    const state = group(built(built(declared(having(bare(), 'red', 'Fuel', 1), 'Tycoon', five), 'red'), 'yellow'), ['red', 'yellow'])
    const after = score(state)
    expect(gains(state, after)).toEqual({ red: 4, yellow: 4 })
    // Red has won it, for whatever pays for a win, and was paid their share.
    expect(after.ambitionWins).toEqual([{ faction: 'red', ambition: 'Tycoon', power: 4 }])
  })

  it('adds every marker in the box before the split', () => {
    const state = group(declared(having(bare(), 'red', 'Fuel', 1), 'Tycoon', five, three), ['red', 'yellow'])
    expect(scoreAsOne(state, 'Tycoon')).toMatchObject({ pot: 13, paid: { red: 6, yellow: 6 } })
    expect(gains(state, score(state))).toEqual({ red: 6, yellow: 6 })
  })

  it('pays a lone member all of it', () => {
    const state = group(declared(having(bare(), 'red', 'Fuel', 1), 'Tycoon', five), ['red'])
    expect(gains(state, score(state))).toEqual({ red: 8 })
  })

  it('pays a player outside the group who wins twice over, with their bonus city Power once', () => {
    let state = declared(having(having(bare(), 'red', 'Fuel', 1), 'yellow', 'Fuel', 1), 'Tycoon', five)
    state = group(having(state, 'blue', 'Material', 3), ['red', 'yellow'])
    const after = score(state)
    expect(gains(state, after)).toEqual({ blue: 16 })
    expect(since(state, after)[0]).toBe('blue won Tycoon against the Group for 16 power')
    expect(after.ambitionWins).toEqual([{ faction: 'blue', ambition: 'Tycoon', power: 16 }])
    expect(after.ambitionPlaces).toEqual([{ ambition: 'Tycoon', first: 'blue', tied: [], second: undefined }])
    expect(gains(state, score(built(state, 'blue')))).toEqual({ blue: 21 })
  })

  it('pays nobody on a tie, and nothing for second place', () => {
    let state = declared(having(having(bare(), 'red', 'Fuel', 1), 'yellow', 'Fuel', 1), 'Tycoon', five)
    state = group(having(having(state, 'blue', 'Material', 2), 'white', 'Fuel', 1), ['red', 'yellow'])
    const after = score(state)
    expect(scoreAsOne(state, 'Tycoon')).toMatchObject({ first: 'tied', paid: {} })
    // The group is level with blue, so each of its members is.
    expect(after.ambitionPlaces).toEqual([{ ambition: 'Tycoon', first: undefined, tied: ['red', 'yellow', 'blue'], second: undefined }])
    expect(gains(state, after)).toEqual({})
    expect(since(state, after).slice(0, 2)).toEqual(["the Group's Tycoon was tied, so it pays no power", 'blue won Tycoon by their own count'])
    // Two outside it who tie above the group leave it nothing either.
    const above = group(having(having(having(declared(bare(), 'Tycoon', five), 'red', 'Fuel', 1), 'blue', 'Material', 2), 'white', 'Fuel', 2), ['red'])
    expect(gains(above, score(above))).toEqual({})
    expect(score(above).ambitionWins).toEqual([])
    expect(score(above).ambitionPlaces).toEqual([{ ambition: 'Tycoon', first: undefined, tied: ['blue', 'white'], second: undefined }])
  })

  it('pays nobody when nobody counts anything', () => {
    const state = group(declared(bare(), 'Tycoon', five), ['red', 'yellow'])
    expect(scoreAsOne(state, 'Tycoon')).toMatchObject({ first: undefined, total: 0, paid: {} })
    expect(gains(state, score(state))).toEqual({})
    expect(since(state, score(state))[0]).toBe('No one scored Tycoon')
  })

  it('ranks the out-of-play resources of two players against the group', () => {
    const empty = bare(2)
    // One Relic on the boxes, which nobody holds.
    const base = { ...empty, resources: move(empty.resources, supplyOf(empty.resources, 'Relic')[0]!, ResourceSlot.ambitionBoxes()) }
    const both = (red: number, yellow: number): GameState =>
      group(having(having(declared(base, 'Keeper', five), 'red', 'Relic', red), 'yellow', 'Relic', yellow), ['red', 'yellow'], 'Keeper')
    const none = both(0, 0)
    expect(scoreAsOne(none, 'Keeper')).toMatchObject({ first: 'phantom', ownWin: undefined })
    expect(gains(none, score(none))).toEqual({})
    expect(gains(both(1, 0), score(both(1, 0)))).toEqual({})
    // One each ties the box alone, and beats it together.
    const won = both(1, 1)
    expect(gains(won, score(won))).toEqual({ red: 4, yellow: 4 })
    expect(score(won).ambitionWins).toEqual([])
  })

  it('leaves out a player a mode pays nothing, and pays nobody else more', () => {
    const state = hooked(group(declared(having(bare(), 'red', 'Fuel', 1), 'Tycoon', five), ['red', 'yellow']), {
      scoresPower: (_s, f) => (f === 'red' ? false : undefined),
    })
    const after = score(state)
    expect(gains(state, after)).toEqual({ yellow: 4 })
    expect(since(state, after)).toContain("red takes no power from the Group's Tycoon")
    const outside = hooked(group(declared(having(bare(), 'blue', 'Fuel', 1), 'Tycoon', five), ['red', 'yellow']), {
      scoresPower: (_s, f) => (f === 'blue' ? false : undefined),
    })
    expect(gains(outside, score(outside))).toEqual({})
    expect(since(outside, score(outside))[0]).toBe('blue won Tycoon against the Group but takes no power')
  })

  it('scores every other ambition declared as ever', () => {
    let state = declared(declared(having(bare(), 'red', 'Fuel', 1), 'Tycoon', five), 'Keeper', three)
    state = group(having(having(state, 'blue', 'Relic', 2), 'white', 'Relic', 1), ['red', 'yellow'])
    expect(gains(state, score(state))).toEqual({ red: 4, yellow: 4, blue: 3, white: 2 })
  })
})

describe('firstPaysSecond', () => {
  const vow = (state: GameState, who: FactionId): GameState => hooked(state, { firstPaysSecond: (_s, f) => (f === who ? true : undefined) })

  it("pays first place the markers' second, with no city bonus, and second place to the next as ever", () => {
    const state = built(declared(having(having(bare(), 'red', 'Fuel', 2), 'yellow', 'Fuel', 1), 'Tycoon', five, three), 'red')
    expect(gains(state, score(state))).toEqual({ red: 13, yellow: 5 })
    const after = score(vow(state, 'red'))
    expect(gains(state, after)).toEqual({ red: 5, yellow: 5 })
    expect(since(state, after).slice(0, 2)).toEqual([
      'red won Tycoon but takes only 5 power, as second place does',
      'yellow placed second in Tycoon for 5 power',
    ])
    // They have won it, for whatever pays for a win.
    expect(after.ambitionWins).toEqual([{ faction: 'red', ambition: 'Tycoon', power: 5 }])
  })

  it('leaves second place and a tie as they are', () => {
    const state = declared(having(having(bare(), 'red', 'Fuel', 2), 'yellow', 'Fuel', 1), 'Tycoon', five)
    expect(gains(state, score(vow(state, 'yellow')))).toEqual({ red: 5, yellow: 3 })
    const tied = declared(having(having(bare(), 'red', 'Fuel', 1), 'yellow', 'Fuel', 1), 'Tycoon', five)
    expect(gains(tied, score(vow(tied, 'red')))).toEqual({ red: 3, yellow: 3 })
  })

  it('pays one who beats a group second place, once, and a member their share', () => {
    const state = built(group(declared(having(bare(), 'blue', 'Fuel', 1), 'Tycoon', five), ['red', 'yellow']), 'blue')
    expect(gains(state, score(state))).toEqual({ blue: 21 })
    expect(gains(state, score(vow(state, 'blue')))).toEqual({ blue: 3 })
    const member = group(declared(having(bare(), 'red', 'Fuel', 1), 'Tycoon', five), ['red', 'yellow'])
    expect(gains(member, score(vow(member, 'red')))).toEqual({ red: 4, yellow: 4 })
  })
})

describe('keepsCaptives', () => {
  /** Red with three of yellow's agents captive and blue with one of red's, Tyrant declared. */
  function captive(): { state: GameState; held: readonly string[] } {
    const base = declared(bare(), 'Tyrant', five)
    const agents = (f: FactionId): string[] => contentsOf(base.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent')
    const held = agents('yellow').slice(0, 3)
    let { figures } = base
    for (const id of held) figures = move(figures, id, Location.captives('red'))
    figures = move(figures, agents('red')[0]!, Location.captives('blue'))
    return { state: { ...base, figures }, held }
  }

  it('keeps those a mode names, returns the rest, and says so', () => {
    const { state, held } = captive()
    expect(contentsOf(score(state).figures, Location.captives('red'))).toEqual([])
    const keep = [held[0]!, held[2]!]
    const after = score(hooked(state, { keepsCaptives: (_s, f) => (f === 'red' ? keep : undefined) }))
    expect(contentsOf(after.figures, Location.captives('red'))).toEqual(keep)
    expect(contentsOf(after.figures, Location.captives('blue'))).toEqual([])
    expect(contentsOf(after.figures, Location.reserve('yellow'))).toContain(held[1])
    expect(since(state, after)).toContain('Chapter cleanup: all captives returned, except 2 captives red kept')
    expect(gains(state, after)).toEqual({ red: 5, blue: 3 })
  })

  it('is asked nothing while Tyrant is not scored', () => {
    const { state, held } = captive()
    const other = { ...state, declared: [] }
    const after = score(hooked(declared(other, 'Tycoon', five), { keepsCaptives: () => [held[0]!] }))
    expect(contentsOf(after.figures, Location.captives('red'))).toEqual(held)
    expect(since(other, after).join()).not.toContain('kept')
  })
})

describe('buildsFresh', () => {
  /** A system with red's starport and a yellow ship in it, which yellow controls. */
  function contested(): { state: GameState; at: SystemId; starport: string } {
    const s = bare()
    const at = s.board.systems.find((x) =>
      contentsOf(s.figures, Location.system(x)).some((id) => parseFigureId(id).color === 'red' && parseFigureId(id).piece === 'Starport'),
    )!
    let { figures } = s
    for (const id of contentsOf(figures, Location.system(at))) {
      const { color, piece } = parseFigureId(id)
      if (piece === 'Ship') figures = move(figures, id, Location.reserve(color))
    }
    const ship = contentsOf(figures, Location.reserve('yellow')).find((id) => parseFigureId(id).piece === 'Ship')!
    figures = move(figures, ship, Location.system(at))
    const starport = contentsOf(figures, Location.system(at)).find((id) => parseFigureId(id).piece === 'Starport')!
    return { state: { ...s, figures }, at, starport }
  }
  const STOP = { type: 'turn/lead-main', faction: 'red' }
  const damagedAfter = (state: GameState, at: SystemId, starport: string): boolean => {
    const after = advance(state, { type: 'action/build', faction: 'red', piece: 'Ship', system: at, starport, then: STOP }, defaultRegistry()).state
    const ship = contentsOf(after.figures, Location.system(at)).find((id) => parseFigureId(id).color === 'red' && parseFigureId(id).piece === 'Ship')!
    return after.damaged.includes(ship)
  }

  it('places a piece fresh where a rival controls the system, and only where it says so', () => {
    const { state, at, starport } = contested()
    expect(damagedAfter(state, at, starport)).toBe(true)
    const asked: unknown[] = []
    const fresh = hooked(state, {
      buildsFresh: (_s, ...args) => {
        asked.push(args)
        return true
      },
    })
    expect(damagedAfter(fresh, at, starport)).toBe(false)
    expect(asked).toEqual([['red', 'Ship', at, starport]])
    expect(damagedAfter(hooked(state, { buildsFresh: () => undefined }), at, starport)).toBe(true)
  })
})
