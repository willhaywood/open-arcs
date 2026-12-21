/**
 * Three hooks a mode may answer, first for the campaign's Peacekeeper (docs/28 section 3):
 *
 *   - `mayDeclare`, read wherever a declaration is offered: a played card, Galactic Bards,
 *     Tycoon's Ambition and Populist Demands in the base game;
 *   - `scoresPower`, which ranks a player in an ambition and pays them nothing for it;
 *   - `beforeSettle`, a question asked at the top of `overflowThen`, before the slots are settled.
 *
 * With no answer, each leaves the base game as it was.
 */

import { describe, expect, it } from 'vitest'

import {
  CardLocation,
  CourtPile,
  Continue as C,
  Location,
  ScoreAmbitions,
  advance,
  contentsOf,
  defaultRegistry,
  gain,
  move,
  moveAll,
  overflowThen,
  slotsOf,
  startGame,
  unhandled,
} from '../src/index.js'
import type { Action, Ambition, Continue, FactionId, GameState, RuleHooks, RuleResult } from '../src/index.js'

const THREE = ['red', 'yellow', 'blue'] as const
const STOP: Action = { type: 'test/stop' }
const registry = defaultRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})

function fresh(seed = 1): GameState {
  const s = startGame({ board: 'Board3MixUp', factions: [...THREE], seed }, registry).state
  return { ...s, ruleChain: [...s.ruleChain, 'test-terminal'] }
}

const hooked = (state: GameState, hooks: RuleHooks): GameState => ({ ...state, hooks: { ...state.hooks, ...hooks } })

/** Red may not declare Warlord. */
const noWarlord: RuleHooks = { mayDeclare: (_s, f, a) => (f === 'red' && a === 'Warlord' ? false : undefined) }

const labels = (c: Continue): string[] => (c.kind === 'ask' ? c.actions.map((a) => String(a['label'] ?? a.type)) : [])

/** A court card into a faction's secured pile. */
function secured(state: GameState, faction: FactionId, card: string): GameState {
  const contents = new Map(state.courtCards.contents)
  const at = new Map(state.courtCards.at)
  const from = at.get(card)
  if (from !== undefined) contents.set(from, (contents.get(from) ?? []).filter((c) => c !== card))
  const pile = CourtPile.secured(faction)
  contents.set(pile, [...(contents.get(pile) ?? []), card])
  at.set(card, pile)
  return { ...state, courtCards: { ...state.courtCards, contents, at } }
}

describe('mayDeclare', () => {
  it('leaves a refused ambition out of a played card', () => {
    const check: Action = { type: 'ambition/check-declare', faction: 'red', suit: 'Aggression', strength: 4, pips: 2 }
    expect(labels(advance(fresh(), check, registry).continue)).toContain('Declare Warlord')
    // A 4 declares only Warlord, so with it refused the declaration is not offered at all.
    const refused = advance(hooked(fresh(), noWarlord), check, registry)
    expect(labels(refused.continue)).not.toContain('Declare Warlord')
    expect(labels(refused.continue)).not.toContain('Do not declare')
    // A 7 offers the rest.
    const seven = advance(hooked(fresh(), noWarlord), { ...check, strength: 7 }, registry)
    expect(labels(seven.continue).filter((l) => l.startsWith('Declare '))).toEqual([
      'Declare Tycoon',
      'Declare Tyrant',
      'Declare Keeper',
      'Declare Empath',
    ])
  })

  it('leaves it out of Galactic Bards, and Bards is not asked with nothing to offer', () => {
    const followed = (hooks: RuleHooks): RuleResult => {
      let state = hooked(startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1 }, registry).state, hooks)
      let cards = moveAll(state.cards, [...contentsOf(state.cards, CardLocation.hand('red'))], CardLocation.discard())
      cards = move(cards, 'Construction-3', CardLocation.hand('yellow'))
      for (const id of ['Aggression-4', 'Administration-2']) cards = move(cards, id, CardLocation.hand('red'))
      state = secured({ ...state, cards, initiativeOrder: ['yellow', 'red', 'blue'], current: 'yellow' }, 'red', 'bc25')
      const led = advance(state, { type: 'turn/lead', faction: 'yellow', card: 'Construction-3', suit: 'Construction' }, registry)
      return advance(led.state, { type: 'turn/pivot', faction: 'red', card: 'Aggression-4', suit: 'Aggression' }, registry)
    }
    const bards = (r: RuleResult): string[] => labels(r.continue).filter((l) => l.includes('Galactic Bards'))
    expect(bards(followed({}))).toContain('Declare Warlord with Galactic Bards')
    expect(bards(followed(noWarlord))).toEqual([])
  })

  it("leaves it out of Tycoon's Ambition", () => {
    // Open while Tycoon is declared.
    const base = fresh()
    const state: GameState = {
      ...base,
      lores: { ...base.lores, red: ['lore27'] },
      declared: [{ ambition: 'Tycoon', marker: { high: 6, low: 3 }, round: 0 }],
    }
    const prelude = (s: GameState): string[] =>
      labels(advance(s, { type: 'turn/prelude', faction: 'red', suit: 'Construction', pips: 1 }, registry).continue).filter((l) =>
        l.startsWith("Tycoon's Ambition"),
      )
    expect(prelude(state).some((l) => l.includes('Warlord'))).toBe(true)
    const refused = prelude(hooked(state, noWarlord))
    expect(refused.length).toBeGreaterThan(0)
    expect(refused.some((l) => l.includes('Warlord'))).toBe(false)
  })

  it('leaves it out of Populist Demands', () => {
    const state = secured(fresh(), 'red', 'bc27')
    const fire = (s: GameState): string[] => labels(advance(s, { type: 'vox/trigger', faction: 'red', card: 'bc27', then: STOP }, registry).continue)
    expect(fire(state)).toContain('Declare Warlord')
    expect(fire(hooked(state, noWarlord))).not.toContain('Declare Warlord')
    expect(fire(hooked(state, noWarlord))).toContain('Declare Tycoon')
  })
})

describe('scoresPower', () => {
  /** Warlord declared, and red with the most Trophies, yellow the next. */
  function warlord(hooks: RuleHooks): GameState {
    let state = hooked(fresh(), hooks)
    let figures = state.figures
    const take = (taker: FactionId, from: FactionId, n: number): void => {
      const ships = contentsOf(figures, Location.reserve(from)).filter((id) => id.includes('Ship')).slice(0, n)
      for (const id of ships) figures = move(figures, id, Location.trophies(taker))
    }
    take('red', 'blue', 3)
    take('yellow', 'blue', 2)
    state = { ...state, figures, power: { red: 0, yellow: 0, blue: 0 } }
    return { ...state, declared: [{ ambition: 'Warlord' as Ambition, marker: { high: 5, low: 3 }, round: 0 }] }
  }
  const unpaid = (who: FactionId): RuleHooks => ({ scoresPower: (_s, f, a) => (f === who && a === 'Warlord' ? false : undefined) })

  it('ranks the player first and pays them nothing, and the second place is still second', () => {
    const paid = advance(warlord({}), ScoreAmbitions(), registry).state
    expect([paid.power.red, paid.power.yellow]).toEqual([5, 3])
    const r = advance(warlord(unpaid('red')), ScoreAmbitions(), registry)
    expect([r.state.power.red, r.state.power.yellow]).toEqual([0, 3])
    expect(r.state.log).toContain('red won Warlord but takes no power')
    expect(r.state.log).toContain('yellow placed second in Warlord for 3 power')
  })

  it('pays nothing for second place either', () => {
    const r = advance(warlord(unpaid('yellow')), ScoreAmbitions(), registry)
    expect([r.state.power.red, r.state.power.yellow]).toEqual([5, 0])
    expect(r.state.log).toContain('yellow placed second in Warlord but takes no power')
  })

  it('pays no bonus to the player it refuses', () => {
    const bonus: RuleHooks = { ambitionBonus: () => ({ power: 2, why: 'a test' }) }
    const r = advance(warlord({ ...bonus, ...unpaid('red') }), ScoreAmbitions(), registry)
    expect(r.state.power.red).toBe(0)
    expect(r.state.power.yellow).toBe(3 + 2)
  })
})

describe('beforeSettle', () => {
  /** Red's slots full, and one more Fuel taken into overflow. */
  function overflowing(): GameState {
    let state = fresh()
    let resources = state.resources
    for (let i = 0; i < 8; i++) resources = gain(resources, slotsOf(state, 'red'), 'Fuel').tracker
    state = { ...state, resources }
    return state
  }

  it('is asked before the arrange question, and with no answer the slots are settled as ever', () => {
    const state = overflowing()
    const settled = overflowThen(state, 'red', STOP)
    const asked: Continue = C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'first' }], 'a question')
    const hooks: RuleHooks = { beforeSettle: (_s, f, then) => (f === 'red' ? { ...asked, prompt: String(then.type) } : undefined) }
    expect(overflowThen(hooked(state, hooks), 'red', STOP)).toEqual({ ...asked, prompt: 'test/stop' })
    expect(overflowThen(hooked(state, { beforeSettle: () => undefined }), 'red', STOP)).toEqual(settled)
  })
})
