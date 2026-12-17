/**
 * Battles against the Blight (campaign rulebook p19).
 *
 * The Blight is Tough: two hits damage a fresh one, two more destroy a damaged one, and one hit
 * does nothing. It takes ordinary hits and not building hits, it does not intercept, and a
 * destroyed Blight is the attacker's trophy.
 *
 * Hit assignment is driven the way the engine's battle tests drive it: a `battle/hit` with a
 * resolve context built by hand, so each test states exactly how many hits are on the table.
 */

import {
  Location,
  advance,
  applyExternal,
  contentsOf,
  interceptionRisk,
  move,
  parseFigureId,
  startGame,
  targetsAt,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BLIGHT_PIECES,
  FREE_CITIES,
  FREE_STARPORTS,
  campaignOptions,
  campaignRegistry,
  fatesForSeats,
} from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

function afterSetup(seed: number): RuleResult {
  let r = startGame(campaignOptions({ factions: [...SEATS], seed, fates: fatesForSeats([...SEATS]) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

const piecesAt = (state: GameState, color: string, s: SystemId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color)

/**
 * A blighted planet with three red ships beside its damaged Blight, and a second, fresh Blight
 * brought in from the reserve.
 */
function field(): { state: GameState; system: SystemId; damagedBlight: string; freshBlight: string; ship: string } {
  const base = afterSetup(5).state
  const system = base.board.systems.find((s) => piecesAt(base, 'blights', s).length > 0)!
  let figures = base.figures
  const ships = contentsOf(figures, Location.reserve('red'))
    .filter((id) => parseFigureId(id).piece === 'Ship')
    .slice(0, 3)
  for (const id of ships) figures = move(figures, id, Location.system(system))
  const freshBlight = contentsOf(figures, Location.reserve('blights'))[0]!
  figures = move(figures, freshBlight, Location.system(system))
  const state: GameState = { ...base, figures, current: 'red' }
  const damagedBlight = piecesAt(base, 'blights', system)[0]!
  return { state, system, damagedBlight, freshBlight, ship: ships[0]! }
}

/** Hits waiting to be assigned, opened by one self-hit: assigning a hit asks the next question. */
function assigning(counts: { ships?: number; buildings?: number }): {
  f: ReturnType<typeof field>
  opened: RuleResult
} {
  const f = field()
  const ctx = {
    faction: 'red',
    system: f.system,
    enemy: 'blights',
    self: 1,
    ships: counts.ships ?? 0,
    buildings: counts.buildings ?? 0,
    keys: 0,
    razed: false,
    then: { type: 'turn/lead-main', faction: 'red' },
  }
  const opened = advance(f.state, { type: 'battle/hit', ctx, phase: 'self', target: f.ship }, registry)
  return { f, opened }
}

const hitsOn = (r: RuleResult): string[] =>
  r.continue.kind === 'ask'
    ? r.continue.actions.filter((a) => a.type === 'battle/hit').map((a) => String(a['target']))
    : []

const hit = (r: RuleResult, target: string): Action => {
  const found =
    r.continue.kind === 'ask'
      ? r.continue.actions.find((a) => a.type === 'battle/hit' && a['target'] === target)
      : undefined
  if (found === undefined) throw new Error(`no hit offered on ${target}`)
  return found
}

const confirms = (r: RuleResult): boolean =>
  r.continue.kind === 'ask' && r.continue.actions.every((a) => a.type === 'battle/finish')

describe('the rulebook\'s pieces', () => {
  it('24 Blight, 14 Free starports, and more Free cities than the box (p15)', () => {
    expect([BLIGHT_PIECES, FREE_CITIES, FREE_STARPORTS]).toEqual([24, 60, 14])
    const { state } = afterSetup(5)
    const onMap = (color: string): number =>
      state.board.systems.reduce((n, s) => n + piecesAt(state, color, s).length, 0)
    // Sixteen systems outside the Empire's clusters each took one.
    expect(onMap('blights')).toBe(16)
    expect(contentsOf(state.figures, Location.reserve('blights'))).toHaveLength(24 - 16)
    expect(contentsOf(state.figures, Location.reserve('free'))).toHaveLength(60 + 14 - onMap('free'))
  })
})

describe('the Blight as defender', () => {
  it('may be chosen as the defender, and does not intercept', () => {
    const { state, system } = field()
    expect(targetsAt(state, system, 'red')).toContain('blights')
    expect(interceptionRisk(state, system, 'blights', 6, 6).hits).toBe(0)
  })

  it('two hits destroy a damaged Blight, and it is the attacker\'s trophy', () => {
    const { f, opened } = assigning({ ships: 2 })
    // The fresh one is offered too: two hits would damage it.
    expect(hitsOn(opened).sort()).toEqual([f.damagedBlight, f.freshBlight].sort())

    const after = advance(opened.state, hit(opened, f.damagedBlight), registry)
    expect(contentsOf(after.state.figures, Location.trophies('red'))).toContain(f.damagedBlight)
    expect(after.state.damaged).not.toContain(f.damagedBlight)
    expect(after.state.log).toContain('red destroyed Blight (trophy)')
    // Both hits are spent.
    expect(confirms(after)).toBe(true)
  })

  it('two hits damage a fresh Blight, and two more destroy it', () => {
    const { f, opened } = assigning({ ships: 4 })
    const damagedIt = advance(opened.state, hit(opened, f.freshBlight), registry)
    expect(damagedIt.state.damaged).toContain(f.freshBlight)
    expect(piecesAt(damagedIt.state, 'blights', f.system)).toContain(f.freshBlight)

    const destroyedIt = advance(damagedIt.state, hit(damagedIt, f.freshBlight), registry)
    expect(contentsOf(destroyedIt.state.figures, Location.trophies('red'))).toContain(f.freshBlight)
    expect(confirms(destroyedIt)).toBe(true)
  })

  it('one hit does nothing', () => {
    expect(hitsOn(assigning({ ships: 1 }).opened)).toEqual([])
    expect(confirms(assigning({ ships: 1 }).opened)).toBe(true)

    // And the odd hit of three is spent on nothing once the first two have landed.
    const { f, opened } = assigning({ ships: 3 })
    const after = advance(opened.state, hit(opened, f.damagedBlight), registry)
    expect(hitsOn(after)).toEqual([])
    expect(confirms(after)).toBe(true)
    expect(after.state.damaged).not.toContain(f.freshBlight)
  })

  it('building hits do not land on it', () => {
    const { opened } = assigning({ buildings: 4 })
    expect(hitsOn(opened)).toEqual([])
    expect(confirms(opened)).toBe(true)
  })
})

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games with the Blight in them', () => {
  it('Blight is battled and taken as trophies, and all 24 are always somewhere', () => {
    let battles = 0
    let trophiesSeen = 0

    for (let seed = 1; seed <= 20; seed++) {
      let r = afterSetup(seed)
      for (let i = 0; i < 5000 && r.continue.kind === 'ask'; i++) {
        const ask = r.continue
        if (ask.actions.length === 0) break // a base-game dead end (Farseers), not this slice's
        // Lean toward the Blight: attack it when it can be picked, and take every hit on offer.
        const real = ask.actions.filter((x) => !ESCAPEY.test(x.type))
        const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
        const chosen =
          ask.actions.find((x) => x.type === 'battle/target' && x['enemy'] === 'blights') ??
          ask.actions.find((x) => x.type === 'battle/hit' && String(x['target']).startsWith('blights/')) ??
          pool[(seed * 7 + i * 13) % pool.length]!
        const logged = r.state.log.length
        r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
        battles += r.state.log.slice(logged).filter((l) => /attacks the Blight/.test(l)).length

        const { state } = r
        const onMap = state.board.systems.reduce((n, s) => n + piecesAt(state, 'blights', s).length, 0)
        const inReserve = contentsOf(state.figures, Location.reserve('blights')).length
        const trophies = SEATS.reduce(
          (n, f) =>
            n +
            contentsOf(state.figures, Location.trophies(f)).filter(
              (id) => parseFigureId(id).color === 'blights',
            ).length,
          0,
        )
        trophiesSeen = Math.max(trophiesSeen, trophies)
        expect(onMap + inReserve + trophies).toBe(BLIGHT_PIECES)
      }
    }

    expect(battles).toBeGreaterThan(5)
    expect(trophiesSeen).toBeGreaterThan(0)
  })
})
