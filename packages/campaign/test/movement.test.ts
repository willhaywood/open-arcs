/**
 * Imperial Movement (law 15): a regent brings Imperial ships along, one for each of its own, and
 * a mixed fleet passes a gate that a rival regent's control would close to the regent alone.
 *
 * Moves are driven the way the engine's own catapult tests drive them — the move action itself,
 * through `advance` — so what is under test is the leg and its timing, not the route to it.
 */

import {
  Location,
  RULES_VERSION,
  SPRINTER_DRIVES,
  advance,
  applyExternal,
  connected,
  contentsOf,
  loadGame,
  move,
  parseFigureId,
  rules,
  serializeGame,
  startGame,
  system,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '../src/index.js'
import { Escort } from '../src/movement.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' } as const

function afterSetup(seed: number): RuleResult {
  let r = startGame(campaignOptions({ factions: [...SEATS], seed, fates: fatesForSeats([...SEATS]) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

const shipsOf = (state: GameState, color: string, s: SystemId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  })

/** Put `n` of a color's ships from its reserve into a system. */
function place(state: GameState, color: 'red' | 'yellow' | 'empire', s: SystemId, n: number): GameState {
  let figures = state.figures
  const ships = contentsOf(figures, Location.reserve(color))
    .filter((id) => parseFigureId(id).piece === 'Ship')
    .slice(0, n)
  if (ships.length < n) throw new Error(`${color} has only ${ships.length} ships in reserve`)
  for (const id of ships) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}

/** Send every piece in a system back to its owner's reserve, and clear its damage. */
function clear(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  const here = contentsOf(figures, Location.system(s))
  for (const id of here) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures, damaged: state.damaged.filter((id) => !here.includes(id)) }
}

const outlawed = (state: GameState, faction: FactionId): GameState =>
  withCampaignState(state, {
    regents: campaignState(state).regents.filter((f) => f !== faction),
  })

const escorts = (r: RuleResult): number[] =>
  r.continue.kind === 'ask'
    ? r.continue.actions.filter((a) => a.type === 'campaign/escort').map((a) => a['imperial'] as number)
    : []

const escort = (r: RuleResult, n: number): Action => {
  if (r.continue.kind !== 'ask') throw new Error('not an ask')
  const found = r.continue.actions.find((a) => a.type === 'campaign/escort' && a['imperial'] === n)
  if (found === undefined) throw new Error(`no option to bring ${n}`)
  return found
}

describe('a regent brings Imperial ships along', () => {
  // An empty planet with two red ships and a chosen number of Imperial ships, and a neighbor.
  const base = { ...afterSetup(5).state, current: 'red' as FactionId }
  const from = base.board.systems.find((s) => !system(s).isGate)!
  const to = connected(base.board, from)[0]!
  const field = (imperial: number, red = 2): GameState => {
    let s = clear(clear(base, from), to)
    s = place(s, 'red', from, red)
    if (imperial > 0) s = place(s, 'empire', from, imperial)
    return s
  }
  const moving = (count: number): Action => ({
    type: 'action/move-ships',
    faction: 'red',
    from,
    to,
    count,
    then: STOP,
  })

  it('is asked how many, up to one for each of its own ships that move', () => {
    expect(escorts(advance(field(3), moving(2), registry))).toEqual([2, 1, 0])
    expect(escorts(advance(field(3), moving(1), registry))).toEqual([1, 0])
    // Never more than the Imperial ships there.
    expect(escorts(advance(field(1), moving(2), registry))).toEqual([1, 0])
  })

  it('the ask moves nothing until it is answered', () => {
    const asked = advance(field(3), moving(2), registry)
    expect(shipsOf(asked.state, 'red', from)).toHaveLength(2)
    expect(shipsOf(asked.state, 'empire', from)).toHaveLength(3)
    expect(shipsOf(asked.state, 'red', to)).toHaveLength(0)
  })

  it('the Imperial ships it chose arrive with the fleet', () => {
    const asked = advance(field(3), moving(2), registry)
    const moved = advance(asked.state, escort(asked, 2), registry)
    expect(shipsOf(moved.state, 'red', to)).toHaveLength(2)
    expect(shipsOf(moved.state, 'empire', to)).toHaveLength(2)
    expect(shipsOf(moved.state, 'empire', from)).toHaveLength(1)
    expect(moved.state.log).toContain(`red moved 2 ships ${from} → ${to}`)
    expect(moved.state.log).toContain(`red brought 2 Imperial ships along to ${to}`)
    expect(campaignState(moved.state).escorting).toBe(false)
  })

  it('bringing none is the base move and nothing more', () => {
    const asked = advance(field(3), moving(2), registry)
    const moved = advance(asked.state, escort(asked, 0), registry)
    expect(shipsOf(moved.state, 'red', to)).toHaveLength(2)
    expect(shipsOf(moved.state, 'empire', to)).toHaveLength(0)
    expect(moved.state.log.some((l) => l.includes('Imperial ship'))).toBe(false)
    expect(campaignState(moved.state).escorting).toBe(false)
  })

  it('with only fresh Imperial ships there, there is no fresh or damaged to choose', () => {
    const asked = advance(field(3), moving(2), registry)
    expect(asked.continue.kind === 'ask' && asked.continue.actions.some((a) => a['damaged'] !== undefined)).toBe(false)
  })

  describe('beside a damaged Imperial ship', () => {
    // Two red ships, and three Imperial ships of which one is damaged.
    const mixed = (): { state: GameState; hurt: string } => {
      const s = field(3)
      const hurt = shipsOf(s, 'empire', from)[0]!
      return { state: { ...s, damaged: [...s.damaged, hurt] }, hurt }
    }
    const offers = (r: RuleResult): [number, number | undefined, string][] =>
      r.continue.kind === 'ask'
        ? r.continue.actions
            .filter((a) => a.type === 'campaign/escort')
            .map((a) => [a['imperial'] as number, a['damaged'] as number | undefined, String(a['label'])])
        : []
    const pick = (r: RuleResult, n: number, damaged: number): Action => {
      if (r.continue.kind !== 'ask') throw new Error('not an ask')
      const found = r.continue.actions.find(
        (a) => a.type === 'campaign/escort' && a['imperial'] === n && a['damaged'] === damaged,
      )
      if (found === undefined) throw new Error(`no option to bring ${n}, ${damaged} damaged`)
      return found
    }

    it('the regent chooses how many of those it brings are damaged, most fresh first', () => {
      expect(offers(advance(mixed().state, moving(2), registry))).toEqual([
        [2, 0, 'Bring 2 fresh Imperial ships'],
        [2, 1, 'Bring 2 Imperial ships (1 fresh, 1 damaged)'],
        [1, 0, 'Bring 1 fresh Imperial ship'],
        [1, 1, 'Bring 1 damaged Imperial ship'],
        [0, 0, 'No Imperial ships'],
      ])
    })

    it('the damaged ship chosen goes, and the fresh ones keep the Empire where they stand', () => {
      const { state, hurt } = mixed()
      const asked = advance(state, moving(2), registry)
      const moved = advance(asked.state, pick(asked, 1, 1), registry)
      expect(shipsOf(moved.state, 'empire', to)).toEqual([hurt])
      expect(shipsOf(moved.state, 'empire', from)).toHaveLength(2)
      const yellowsTurn = { ...moved.state, current: 'yellow' as FactionId }
      expect(rules(yellowsTurn, 'empire', from)).toBe(true)
      expect(rules(yellowsTurn, 'empire', to)).toBe(false)
    })

    it('the fresh ships chosen go, and the damaged one stays', () => {
      const { state, hurt } = mixed()
      const asked = advance(state, moving(2), registry)
      const moved = advance(asked.state, pick(asked, 2, 0), registry)
      expect(shipsOf(moved.state, 'empire', to)).toHaveLength(2)
      expect(shipsOf(moved.state, 'empire', from)).toEqual([hurt])
    })

    it('an escort saved before the choice existed brings fresh ships first, as it did', () => {
      const { state, hurt } = mixed()
      const asked = advance(state, moving(2), registry)
      const saved = Escort('red', to, 1, moving(2))
      expect(saved['damaged']).toBeUndefined()
      const moved = advance(asked.state, saved, registry)
      expect(shipsOf(moved.state, 'empire', to)).toHaveLength(1)
      expect(shipsOf(moved.state, 'empire', to)).not.toContain(hurt)
    })
  })

  it('taking the Imperial ships away takes the Empire\'s control with them', () => {
    const asked = advance(field(1), moving(2), registry)
    const yellowsTurn = (st: GameState): GameState => ({ ...st, current: 'yellow' })
    expect(rules(yellowsTurn(asked.state), 'empire', from)).toBe(true)
    const moved = advance(asked.state, escort(asked, 1), registry)
    expect(rules(yellowsTurn(moved.state), 'empire', from)).toBe(false)
    expect(rules(yellowsTurn(moved.state), 'empire', to)).toBe(true)
  })

  it('an outlaw is not asked, and neither is a regent with no Imperial ship beside it', () => {
    const rogue = advance(outlawed(field(3), 'red'), moving(2), registry)
    expect(escorts(rogue)).toEqual([])
    expect(shipsOf(rogue.state, 'red', to)).toHaveLength(2)
    expect(shipsOf(rogue.state, 'empire', to)).toHaveLength(0)

    const alone = advance(field(0), moving(2), registry)
    expect(escorts(alone)).toEqual([])
    expect(shipsOf(alone.state, 'red', to)).toHaveLength(2)
  })
})

describe('a catapult run with Imperial ships', () => {
  /*
   * A gate yellow controls with two fresh ships — no Blight and no Imperial ship in it — and
   * red's fleet one step away, mid-run, with the one Imperial ship that came along.
   */
  const base = { ...afterSetup(5).state, current: 'red' as FactionId }
  const gate = base.board.systems.find((s) => system(s).isGate)!
  const prev = connected(base.board, gate)[0]!
  const scene = (): { state: GameState; group: string[] } => {
    let s = clear(clear(base, gate), prev)
    s = place(s, 'yellow', gate, 2)
    s = place(s, 'red', prev, 2)
    s = place(s, 'empire', prev, 1)
    return { state: s, group: shipsOf(s, 'red', prev) }
  }
  const leg = (group: string[], escort?: readonly string[]): Action => ({
    type: 'action/move-more-go',
    faction: 'red',
    to: gate,
    group,
    count: 2,
    then: STOP,
    ...(escort === undefined ? {} : { escort }),
  })
  const runsOn = (r: RuleResult): boolean =>
    r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type === 'action/move-more')

  it('each leg asks again, of the Imperial ships with the run', () => {
    const { state, group } = scene()
    const imperial = shipsOf(state, 'empire', prev)
    expect(escorts(advance(state, leg(group, imperial), registry))).toEqual([1, 0])
    // A run that has dropped them all is asked nothing, though one stands beside it.
    expect(escorts(advance(state, leg(group, []), registry))).toEqual([])
    // A leg that names none — the Seeker's launch, or one saved before runs named them — is
    // asked of every Imperial ship there.
    expect(escorts(advance(state, leg(group), registry))).toEqual([1, 0])
  })

  it('a rival regent\'s gate stops the regent alone', () => {
    const { state, group } = scene()
    expect(rules(state, 'yellow', gate)).toBe(true)
    const asked = advance(state, leg(group), registry)
    const arrived = advance(asked.state, escort(asked, 0), registry)
    expect(shipsOf(arrived.state, 'red', gate)).toHaveLength(2)
    expect(runsOn(arrived)).toBe(false)
  })

  it('and does not stop a mixed regent and Imperial fleet', () => {
    const { state, group } = scene()
    const asked = advance(state, leg(group), registry)
    const arrived = advance(asked.state, escort(asked, 1), registry)
    expect(shipsOf(arrived.state, 'empire', gate)).toHaveLength(1)
    expect(runsOn(arrived)).toBe(true)
  })

  it('an outlaw\'s gate stops the mixed fleet too', () => {
    const { state, group } = scene()
    const asked = advance(outlawed(state, 'yellow'), leg(group), registry)
    const arrived = advance(asked.state, escort(asked, 1), registry)
    expect(runsOn(arrived)).toBe(false)
  })

  it('Blight in the gate stops the mixed fleet too', () => {
    const { state, group } = scene()
    // Swap yellow's ships for a Blight.
    let blighted = clear(state, gate)
    const blight = contentsOf(blighted.figures, Location.reserve('blights'))[0]!
    blighted = { ...blighted, figures: move(blighted.figures, blight, Location.system(gate)) }
    const asked = advance(blighted, leg(group), registry)
    const arrived = advance(asked.state, escort(asked, 1), registry)
    expect(runsOn(arrived)).toBe(false)
  })
})

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('a catapult run carries its Imperial ships on, and picks none up', () => {
  /*
   * A planet with a red starport and two red ships, its gate, and the next gate along. Imperial
   * ships may wait in the first gate, and may start beside red's fleet. A gate the Empire
   * controls does not end a regent's run.
   */
  const base = { ...afterSetup(5).state, current: 'red' as FactionId }
  const isGate = (s: SystemId): boolean => system(s).isGate
  const planet = base.board.systems.find((s) => !isGate(s) && connected(base.board, s).some(isGate))!
  const gate1 = connected(base.board, planet).find(isGate)!
  const gate2 = connected(base.board, gate1).find(isGate)!

  const start = (beside: number, waiting: number, red = 2): GameState => {
    let s = clear(clear(clear(base, planet), gate1), gate2)
    s = place(s, 'red', planet, red)
    const port = contentsOf(s.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Starport')!
    s = { ...s, figures: move(s.figures, port, Location.system(planet)) }
    if (beside > 0) s = place(s, 'empire', planet, beside)
    if (waiting > 0) s = place(s, 'empire', gate1, waiting)
    return s
  }
  const launch: Action = { type: 'action/move-ships', faction: 'red', from: planet, to: gate1, count: 2, then: STOP }

  const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
  /** The run's "where next?" answered with `to`, and "how many?" with both of red's ships. */
  const onTo = (r: RuleResult, to: SystemId): RuleResult => {
    const where = actions(r).find((a) => a.type === 'action/move-more' && a['to'] === to)
    if (where === undefined) throw new Error(`the run cannot go on to ${to}`)
    const sized = advance(r.state, where, registry)
    const both = actions(sized).find((a) => a.type === 'action/move-more-go' && a['count'] === 2)
    if (both === undefined) throw new Error('not asked how many go on')
    return advance(sized.state, both, registry)
  }

  it('leaves the Imperial ships waiting at a gate where they are', () => {
    const launched = advance(start(0, 2), launch, registry)
    expect(escorts(launched)).toEqual([])
    const on = onTo(launched, gate2)
    expect(escorts(on)).toEqual([])
    expect(shipsOf(on.state, 'red', gate2)).toHaveLength(2)
    expect(shipsOf(on.state, 'empire', gate1)).toHaveLength(2)
    expect(shipsOf(on.state, 'empire', gate2)).toEqual([])
  })

  it('takes on only the Imperial ships that came along', () => {
    const state = start(1, 2)
    const along = shipsOf(state, 'empire', planet)
    const launched = advance(state, launch, registry)
    expect(escorts(launched)).toEqual([1, 0])
    const atGate = advance(launched.state, escort(launched, 1), registry)
    const leaving = onTo(atGate, gate2)
    // Two more wait in the gate, but only the one that came along is asked about.
    expect(escorts(leaving)).toEqual([1, 0])
    const on = advance(leaving.state, escort(leaving, 1), registry)
    expect(shipsOf(on.state, 'empire', gate2)).toEqual(along)
    expect(shipsOf(on.state, 'empire', gate1)).toHaveLength(2)
  })

  it('a run of one ship, with no "how many?" to ask, picks none up either', () => {
    const launched = advance(start(0, 2, 1), { ...launch, count: 1 }, registry)
    const where = actions(launched).find((a) => a.type === 'action/move-more' && a['to'] === gate2)!
    const on = advance(launched.state, where, registry)
    expect(escorts(on)).toEqual([])
    expect(shipsOf(on.state, 'red', gate2)).toHaveLength(1)
    expect(shipsOf(on.state, 'empire', gate1)).toHaveLength(2)
  })

  it('having dropped its Imperial ships, takes none on, nor the dropped ones again', () => {
    // One Imperial ship comes along, and another waits in the second gate.
    const state = place(start(1, 0), 'empire', gate2, 1)
    const along = shipsOf(state, 'empire', planet)
    const waiting = shipsOf(state, 'empire', gate2)
    const launched = advance(state, launch, registry)
    const atGate1 = advance(launched.state, escort(launched, 1), registry)
    // Drop it at the first gate and go on.
    const leaving = onTo(atGate1, gate2)
    const atGate2 = advance(leaving.state, escort(leaving, 0), registry)
    expect(shipsOf(atGate2.state, 'empire', gate1)).toEqual(along)
    // Leave the second gate, past the ship waiting there, and come back past the dropped one.
    const back = onTo(atGate2, gate1)
    expect(escorts(back)).toEqual([])
    const again = onTo(back, gate2)
    expect(escorts(again)).toEqual([])
    expect(shipsOf(again.state, 'red', gate2)).toHaveLength(2)
    expect(shipsOf(again.state, 'empire', gate1)).toEqual(along)
    expect(shipsOf(again.state, 'empire', gate2)).toEqual(waiting)
  })

  it("takes none by Sprinter Drives' further move, which moves Loyal ships alone", () => {
    const state: GameState = { ...start(1, 2), rulesVersion: RULES_VERSION, lores: { red: [SPRINTER_DRIVES] } }
    const ships = shipsOf(state, 'red', planet)
    const sprint = { type: 'action/lore-sprint', faction: 'red', from: planet, to: gate1, ships, rest: [], then: STOP }
    const launched = advance(state, sprint, registry)
    expect(escorts(launched)).toEqual([])
    const on = onTo(launched, gate2)
    expect(escorts(on)).toEqual([])
    expect([planet, gate1, gate2].map((s) => shipsOf(on.state, 'empire', s).length)).toEqual([1, 2, 0])
    expect(shipsOf(on.state, 'red', gate2)).toEqual(ships)
  })
})

describe('whole games with Imperial ships on the move', () => {
  it('the fleet is asked in play, no Imperial ship is ever lost, and a save replays', () => {
    let asked = 0
    let brought = 0
    let saved = false

    for (let seed = 1; seed <= 16; seed++) {
      const options = campaignOptions({ factions: [...SEATS], seed, fates: fatesForSeats([...SEATS]) })
      let r = startGame(options, registry)
      for (let i = 0; i < 5000 && r.continue.kind === 'ask'; i++) {
        const ask = r.continue
        if (ask.actions.length === 0) break // a base-game dead end (Farseers), not this slice's
        const offers = ask.actions.filter((a) => a.type === 'campaign/escort')
        if (offers.length > 0) {
          asked++
          // Always the largest escort, so Imperial ships really do travel.
          const most = offers.reduce((a, b) => ((a['imperial'] as number) >= (b['imperial'] as number) ? a : b))
          brought += most['imperial'] as number
          r = readOn(noSummit(applyExternal(r, most, registry), registry), registry)
          if (!saved) {
            const again = loadGame(serializeGame(options, r), registry).result
            expect(again.state.log).toEqual(r.state.log)
            expect(again.continue).toEqual(r.continue)
            saved = true
          }
        } else {
          const real = ask.actions.filter((x) => !ESCAPEY.test(x.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          r = readOn(noSummit(applyExternal(r, pool[(seed * 7 + i * 13) % pool.length]!, registry), registry), registry)
        }

        // Fifteen Imperial ships, on the map, in reserve, or a trophy of an Outlaw who attacked
        // the Empire (the Founder turns Outlaw in some of these games), at every step.
        const { state } = r
        const onMap = state.board.systems.reduce((n, s) => n + shipsOf(state, 'empire', s).length, 0)
        const inReserve = contentsOf(state.figures, Location.reserve('empire')).length
        const trophies = SEATS.reduce(
          (n, f) =>
            n +
            contentsOf(state.figures, Location.trophies(f)).filter(
              (id) => parseFigureId(id).color === 'empire',
            ).length,
          0,
        )
        expect(onMap + inReserve + trophies).toBe(15)
        expect(campaignState(state).escorting).toBe(false)
      }
    }

    expect(asked).toBeGreaterThan(10)
    expect(brought).toBeGreaterThan(10)
    expect(saved).toBe(true)
  })
})
