/**
 * The fates as data (docs/24 sections 3.1 and 3.2): the 24 Fate cards by set, which acts each is
 * built for, and what each Resolution card built does, as effects, for a completed and a failed
 * objective. The steps those effects read as are `resolution.test.ts`'s; here it is the cards
 * each effect moves, against the cards' own numbers.
 */

import { Continue as C, CourtPile, applyExternal, move, startGame } from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATES,
  FATE_ACTS,
  FATE_SETS,
  SET_OF_ACT,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  isBuilt,
} from '../src/index.js'
import type { Effect, FateId } from '../src/index.js'
import { faithfulStack } from '../src/believer.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

function afterSetup(fates: Partial<Record<FactionId, FateId>>): GameState {
  let r: RuleResult = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, fates) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** Two tables between them seat all eight "A" fates. */
const ONE = afterSetup({ red: 'steward', yellow: 'magnate', blue: 'advocate', white: 'admiral' })
const TWO = afterSetup({ red: 'caretaker', yellow: 'partisan', blue: 'founder', white: 'believer' })

function seated(fate: FateId): { state: GameState; faction: FactionId } {
  for (const state of [ONE, TWO]) {
    const faction = SEATS.find((f) => campaignState(state).fates[f] === fate)
    if (faction !== undefined) return { state, faction }
  }
  throw new Error(`no table seats the ${fate}`)
}

/** What an effect moves, without the words it is logged in. */
function moves(effect: Effect): unknown {
  switch (effect.kind) {
    case 'gain':
      return { kind: 'gain', cards: [effect.card] }
    case 'law':
    case 'edict':
      return { kind: effect.kind, cards: [effect.id], on: effect.on }
    case 'set-aside':
      return { kind: 'set-aside', cards: effect.cards, forAct: effect.forAct }
    case 'record':
      return { kind: 'record', cards: [] }
    default:
      return { kind: effect.kind, cards: effect.cards }
  }
}

function resolved(fate: FateId, completed: boolean, state?: GameState): unknown[] {
  const at = seated(fate)
  return FATE_ACTS[fate][1]!.resolve!(state ?? at.state, at.faction, completed).map(moves)
}

/** An Act II fate's Resolution card. None built reads the table, so any table and seat will do. */
function resolvedActTwo(fate: FateId, completed: boolean): unknown[] {
  return FATE_ACTS[fate][2]!.resolve!(ONE, 'red', completed).map(moves)
}

const ids = (set: string, ...n: number[]): string[] => n.map((i) => `${set}-${String(i).padStart(2, '0')}`)

describe('the Fate cards', () => {
  it('are 24, eight to a set, one set to an act', () => {
    const all = [...FATE_SETS.A, ...FATE_SETS.B, ...FATE_SETS.C]
    expect(all).toHaveLength(24)
    expect(new Set(all).size).toBe(24)
    expect(SET_OF_ACT).toEqual({ 1: 'A', 2: 'B', 3: 'C' })
    expect(Object.keys(FATE).sort()).toEqual([...all].sort())
    expect(Object.keys(FATE_ACTS).sort()).toEqual([...all].sort())
    // Each set's Fate Sets are numbered on from the last: 1 to 8, 9 to 16, 17 to 24.
    expect(all.map((f) => FATE[f].set)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1))
  })

  it('name the "C" fates as their cards do', () => {
    expect(FATE_SETS.C.map((f) => FATE[f].name)).toEqual([
      'Overlord',
      'Survivalist',
      'Redeemer',
      'Guardian',
      'Naturalist',
      'Gate Wraith',
      'Conspirator',
      'Judge',
    ])
  })

  it('are built for Act I if they are "A" fates, for Act II if they are "A" or "B" fates, and for Act III every one', () => {
    for (const fate of FATES) expect(isBuilt(fate, 1), fate).toBe(true)
    for (const fate of [...FATE_SETS.B, ...FATE_SETS.C]) expect(isBuilt(fate, 1), fate).toBe(false)
    const all: readonly FateId[] = [...FATE_SETS.A, ...FATE_SETS.B, ...FATE_SETS.C]
    expect(all.filter((fate) => isBuilt(fate, 2))).toEqual(['steward', 'founder', 'magnate', 'advocate', 'caretaker', 'partisan', 'admiral', 'believer', ...FATE_SETS.B])
    const kept = all.filter((fate) => isBuilt(fate, 3) && !(FATE_SETS.C as readonly FateId[]).includes(fate))
    expect([...kept].sort()).toEqual(['admiral', 'advocate', 'believer', 'blight-speaker', 'caretaker', 'founder', 'hegemon', 'magnate', 'pacifist', 'partisan', 'pathfinder', 'peacekeeper', 'pirate', 'planet-breaker', 'steward', 'warden'])
    expect([...kept].sort()).toEqual([...FATE_SETS.A, ...FATE_SETS.B].sort())
    expect(kept.filter((fate) => !isBuilt(fate, 3, 59))).toEqual(['pirate'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 58))).toEqual(['pathfinder', 'pirate'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 57))).toEqual(['steward', 'pathfinder', 'pirate'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 56))).toEqual(['steward', 'pathfinder', 'pirate', 'peacekeeper'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 55))).toEqual(['steward', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 54))).toEqual(['steward', 'magnate', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 53))).toEqual(['steward', 'magnate', 'caretaker', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 52))).toEqual(['steward', 'founder', 'magnate', 'caretaker', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 51))).toEqual(['steward', 'founder', 'magnate', 'caretaker', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper', 'warden'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 50))).toEqual(['steward', 'founder', 'magnate', 'caretaker', 'believer', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper', 'warden'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 49))).toEqual(['steward', 'founder', 'magnate', 'advocate', 'caretaker', 'believer', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper', 'warden'])
    expect(kept.filter((fate) => !isBuilt(fate, 3, 48))).toEqual(['steward', 'founder', 'magnate', 'advocate', 'caretaker', 'admiral', 'believer', 'pathfinder', 'pirate', 'pacifist', 'peacekeeper', 'warden'])
    expect(all.filter((fate) => isBuilt(fate, 3, 47))).toEqual(['partisan', 'hegemon', 'planet-breaker', ...FATE_SETS.C])
    expect(all.filter((fate) => isBuilt(fate, 3, 46))).toEqual(['partisan', 'hegemon', ...FATE_SETS.C])
    expect(all.filter((fate) => isBuilt(fate, 3, 45))).toEqual(['hegemon', ...FATE_SETS.C])
    expect(all.filter((fate) => isBuilt(fate, 3, 44))).toEqual(FATE_SETS.C)
    expect(all.filter((fate) => isBuilt(fate, 3, 43))).toEqual(FATE_SETS.C.filter((fate) => fate !== 'conspirator'))
    expect(all.filter((fate) => isBuilt(fate, 3, 40))).toEqual(['overlord', 'survivalist', 'redeemer', 'guardian', 'naturalist', 'judge'])
    expect(all.filter((fate) => isBuilt(fate, 3, 39))).toEqual(['overlord', 'survivalist', 'redeemer', 'guardian', 'naturalist'])
    expect(all.filter((fate) => isBuilt(fate, 3, 38))).toEqual(['overlord', 'redeemer', 'guardian', 'naturalist'])
    expect(all.filter((fate) => isBuilt(fate, 3, 37))).toEqual(['overlord', 'redeemer', 'guardian'])
    expect(all.filter((fate) => isBuilt(fate, 3, 36))).toEqual(['overlord', 'redeemer'])
    expect(all.filter((fate) => isBuilt(fate, 3, 35))).toEqual(['overlord'])
    expect(all.filter((fate) => isBuilt(fate, 3, 34))).toEqual([])
    expect(isBuilt('judge', 1)).toBe(false)
    expect(isBuilt('nobody' as FateId, 1)).toBe(false)
  })
})

describe('an Act I fate', () => {
  it('sets up and goes straight on, asking nothing', () => {
    // A table where the fates are being drawn, so none has set up yet.
    const bare = startGame(campaignOptions({ factions: SEATS, seed: 5, drawFates: true }), registry).state
    const then = { type: 'test/next' }
    for (const fate of FATES) {
      const r = FATE_ACTS[fate][1]!.setUp(bare, 'red', then)
      expect(r.continue, fate).toEqual(C.then(then))
      expect(campaignState(r.state).objectives['red'], fate).toBeGreaterThan(0)
    }
  })

  it('reads a win or the end of a chapter only where its objective card does', () => {
    const onWin = FATES.filter((f) => FATE_ACTS[f][1]!.onWin !== undefined)
    const onChapterEnd = FATES.filter((f) => FATE_ACTS[f][1]!.onChapterEnd !== undefined)
    expect(onWin).toEqual(['steward', 'founder', 'caretaker', 'partisan', 'believer'])
    expect(onChapterEnd).toEqual(['founder'])
  })
})

describe('the Act I Resolution cards', () => {
  it('the Steward, completed', () => {
    expect(resolved('steward', true)).toEqual([
      { kind: 'to-court-deck', cards: ids('f01', 5, 6, 7) },
      { kind: 'law', cards: ['f01-08'], on: true },
      { kind: 'scrap', cards: ids('f01', 9, 10, 11) },
    ])
  })

  it('the Steward, failed', () => {
    expect(resolved('steward', false)).toEqual([
      { kind: 'scrap', cards: ids('f01', 5, 6, 7, 8) },
      { kind: 'to-court-deck', cards: ids('f01', 9, 10, 11) },
      { kind: 'to-court-deck', cards: ['f01-03'] },
    ])
  })

  it('the Founder, completed', () => {
    expect(resolved('founder', true)).toEqual([
      { kind: 'gain', cards: ['f02-04'] },
      { kind: 'to-court-deck', cards: ids('f02', 5, 6, 7) },
      { kind: 'set-aside', cards: ids('f02', 8, 9, 10, 11), forAct: 2 },
    ])
  })

  it('the Founder, failed', () => {
    expect(resolved('founder', false)).toEqual([
      { kind: 'scrap', cards: ids('f02', 4, 5, 6, 7) },
      { kind: 'to-court-deck', cards: ids('f02', 8, 9, 10, 11) },
    ])
  })

  it('the Magnate, completed, with Mining Interest and Shipping Interest back from the discard pile if they are there', () => {
    const steps = [
      { kind: 'to-court-deck', cards: ids('f03', 4, 5, 6) },
      { kind: 'set-aside', cards: ids('f03', 7, 8, 9, 10, 11), forAct: 2 },
    ]
    expect(resolved('magnate', true)).toEqual(steps)
    const discarded = { ...ONE, courtCards: move(ONE.courtCards, 'bc09', CourtPile.discard()) }
    expect(resolved('magnate', true, discarded)).toEqual([...steps, { kind: 'custom', cards: ['bc09'] }])
  })

  it('the Magnate, failed', () => {
    expect(resolved('magnate', false)).toEqual([
      { kind: 'scrap', cards: ids('f03', 4, 5, 6) },
      { kind: 'to-court-deck', cards: ids('f03', 7, 8, 9, 10, 11) },
    ])
  })

  it('the Advocate, completed', () => {
    expect(resolved('advocate', true)).toEqual([
      { kind: 'to-court-deck', cards: ['f04-03', ...ids('f04', 5, 6, 7, 8, 9), 'f04-10'] },
      { kind: 'scrap', cards: ['f04-11'] },
    ])
  })

  it('the Advocate, failed: the Liaisons by suit', () => {
    expect(resolved('advocate', false)).toEqual([
      { kind: 'to-court-deck', cards: ['f04-03'] },
      { kind: 'custom', cards: ids('f04', 5, 6, 7, 8, 9) },
      { kind: 'scrap', cards: ['f04-10'] },
      { kind: 'to-court-deck', cards: ['f04-11'] },
    ])
  })

  it('the Caretaker, completed', () => {
    expect(resolved('caretaker', true)).toEqual([
      { kind: 'scrap', cards: ['f05-02'] },
      { kind: 'custom', cards: ['f05-03'] },
      { kind: 'custom', cards: [] },
      { kind: 'to-court-deck', cards: ids('f05', 8, 9, 10, 11) },
    ])
  })

  it('the Caretaker, failed: the Unstable cards by the Golems still in play', () => {
    expect(resolved('caretaker', false)).toEqual([
      { kind: 'scrap', cards: ['f05-02'] },
      { kind: 'to-court-deck', cards: ['f05-04'] },
      { kind: 'custom', cards: [] },
      { kind: 'custom', cards: ids('f05', 8, 9, 10, 11) },
    ])
  })

  it('the Partisan, completed', () => {
    expect(resolved('partisan', true)).toEqual([
      { kind: 'to-court-deck', cards: ids('f06', 5, 6, 7, 8, 9) },
      { kind: 'gain', cards: ['f06-10'] },
      { kind: 'scrap', cards: ids('f06', 11, 12, 13, 14) },
    ])
  })

  it('the Partisan, failed', () => {
    expect(resolved('partisan', false)).toEqual([
      { kind: 'scrap', cards: ids('f06', 5, 6, 7, 8, 9) },
      { kind: 'to-court-deck', cards: ids('f06', 10, 11, 12, 13, 14) },
      { kind: 'custom', cards: ['f06-03'] },
    ])
  })

  it('the Admiral, completed', () => {
    expect(resolved('admiral', true)).toEqual([
      { kind: 'gain', cards: ['f07-05'] },
      { kind: 'to-court-deck', cards: ids('f07', 6, 7, 8, 9) },
      { kind: 'scrap', cards: ids('f07', 10, 11) },
    ])
  })

  it('the Admiral, failed', () => {
    expect(resolved('admiral', false)).toEqual([
      { kind: 'edict', cards: ['f07-03'], on: false },
      { kind: 'scrap', cards: ids('f07', 5, 6, 7) },
      { kind: 'to-court-deck', cards: ids('f07', 8, 9, 10, 11) },
    ])
  })

  it('the Believer, completed, with the Faithful cards left in the stack', () => {
    const stack = faithfulStack(TWO)
    expect(stack).toHaveLength(9)
    expect(resolved('believer', true)).toEqual([
      { kind: 'gain', cards: ['f08-16'] },
      { kind: 'to-court-deck', cards: ['f08-17'] },
      { kind: 'scrap', cards: ['f08-03', 'f08-18', 'f08-19'] },
      { kind: 'custom', cards: stack },
    ])
  })

  it('the Believer, failed, with the Faithful cards left in the stack', () => {
    expect(resolved('believer', false)).toEqual([
      { kind: 'scrap', cards: ['f08-03', 'f08-16', 'f08-17'] },
      { kind: 'to-court-deck', cards: ['f08-18', 'f08-19'] },
      { kind: 'custom', cards: faithfulStack(TWO) },
    ])
  })
})

describe('the Act II Resolution cards', () => {
  it('the Blight Speaker, completed', () => {
    expect(resolvedActTwo('blight-speaker', true)).toEqual([
      { kind: 'gain', cards: ['f13-04'] },
      { kind: 'to-court-deck', cards: ids('f13', 5, 6, 7, 8, 9) },
      { kind: 'scrap', cards: ids('f13', 10, 11) },
    ])
  })

  it('the Blight Speaker, failed', () => {
    expect(resolvedActTwo('blight-speaker', false)).toEqual([
      { kind: 'scrap', cards: ids('f13', 4, 5, 6, 7, 8) },
      { kind: 'to-court-deck', cards: ids('f13', 9, 10, 11) },
    ])
  })

  it('name each card of the set after the Resolution card once, on either side', () => {
    for (const completed of [true, false]) {
      const cards = (resolvedActTwo('blight-speaker', completed) as { cards: string[] }[]).flatMap((e) => e.cards)
      expect([...cards].sort()).toEqual(ids('f13', 4, 5, 6, 7, 8, 9, 10, 11))
    }
  })
})
