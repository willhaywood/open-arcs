/**
 * Two hooks a mode may answer, first for the campaign's kept Magnate (docs/29 section 8):
 *
 *   - `keepsSupply`, by which a player keeps a supply as a Cartel's holder does, read by every rule
 *     that reads a Cartel's (`cartelSupply`);
 *   - `warlordCountsWeapons`, by which Warlord counts Weapons with the Trophies.
 *
 * With no answer, each leaves the base game as it was.
 */

import { describe, expect, it } from 'vitest'

import {
  AMBITIONS,
  CourtPile,
  Location,
  ResourceSlot,
  ScoreAmbitions,
  advance,
  cartelSupply,
  contentsOf,
  defaultRegistry,
  hasResource,
  metric,
  move,
  resourcesHad,
  startGame,
  supplyOf,
  weaponReach,
} from '../src/index.js'
import type { FactionId, GameState, Resource, RuleHooks } from '../src/index.js'

const MATERIAL_CARTEL = 'bc03'
const ARMS_UNION = 'bc11'

/**
 * A new game with nobody holding a resource, a Trophy or a Guild card, and all 5 of each resource
 * in the supply.
 */
function bare(): GameState {
  const s = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, defaultRegistry()).state
  let { resources, courtCards } = s
  for (const [id, at] of s.resources.at) if (!at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(id.split('#')[0] as Resource))
  for (const f of s.factions) for (const id of contentsOf(courtCards, CourtPile.secured(f))) courtCards = move(courtCards, id, CourtPile.discard())
  return { ...s, resources, courtCards }
}
const hooked = (state: GameState, hooks: RuleHooks): GameState => ({ ...state, hooks: { ...state.hooks, ...hooks } })
const inSlot = (state: GameState, f: FactionId, r: Resource, slot = 0): GameState => ({
  ...state,
  resources: move(state.resources, supplyOf(state.resources, r)[0]!, ResourceSlot.citySlot(f, slot)),
})
const guild = (state: GameState, f: FactionId, id: string): GameState => ({
  ...state,
  courtCards: move(state.courtCards, id, CourtPile.secured(f)),
})
/** `n` of blue's ships in `f`'s Trophies. */
function trophies(state: GameState, f: FactionId, n: number): GameState {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve('blue')).slice(0, n)) figures = move(figures, id, Location.trophies(f))
  return { ...state, figures }
}
const values = (state: GameState, f: FactionId): number[] => AMBITIONS.map((a) => metric(state, f, a))

describe('keepsSupply', () => {
  const keeps = (f: FactionId, r: Resource): RuleHooks => ({
    keepsSupply: (_s, faction, resource) => (faction === f && resource === r ? true : undefined),
  })

  it.each([
    ['Material', 'Tycoon'],
    ['Fuel', 'Tycoon'],
    ['Relic', 'Keeper'],
    ['Psionic', 'Empath'],
  ] as const)("gives its player the %s supply, toward %s and to every rule that asks what they have", (r, ambition) => {
    const before = inSlot(bare(), 'yellow', r)
    const state = hooked(before, keeps('red', r))
    expect(cartelSupply(state, 'red', r)).toBe(4)
    expect(metric(state, 'red', ambition)).toBe(4)
    expect(resourcesHad(state, 'red', r)).toBe(4)
    expect(hasResource(state, 'red', r)).toBe(true)
    // Nobody else's, no other resource's, and nobody's without it.
    expect(metric(state, 'yellow', ambition)).toBe(1)
    expect(values(state, 'blue')).toEqual(values(before, 'blue'))
    expect(values(before, 'red')).toEqual(AMBITIONS.map(() => 0))
    // The tokens are still in the supply for everyone to gain.
    expect(state.resources).toBe(before.resources)
  })

  it('gives the Weapon supply to the rules that count Weapons, and to no ambition', () => {
    const state = hooked(bare(), keeps('red', 'Weapon'))
    expect(weaponReach(state, 'red')).toBe(5)
    expect(values(state, 'red')).toEqual(AMBITIONS.map(() => 0))
  })

  it('adds nothing to a Cartel of the same resource, and leaves one of another as it was', () => {
    const cartel = guild(bare(), 'red', MATERIAL_CARTEL)
    // The supply of 5, and the card's own icon.
    expect(metric(cartel, 'red', 'Tycoon')).toBe(6)
    expect(metric(hooked(cartel, keeps('red', 'Material')), 'red', 'Tycoon')).toBe(6)
    expect(metric(hooked(cartel, keeps('red', 'Fuel')), 'red', 'Tycoon')).toBe(11)
  })
})

describe('warlordCountsWeapons', () => {
  const counted: RuleHooks = { warlordCountsWeapons: () => true }

  it('adds the Weapons in the slots, the Weapon Guild cards and any held elsewhere to the Trophies', () => {
    let state = trophies(bare(), 'red', 2)
    state = inSlot(inSlot(state, 'red', 'Weapon'), 'red', 'Fuel', 1)
    state = guild(state, 'red', ARMS_UNION)
    expect(metric(state, 'red', 'Warlord')).toBe(2)
    expect(metric(hooked(state, counted), 'red', 'Warlord')).toBe(4)
    const elsewhere: RuleHooks = { ...counted, alsoHolds: (_s, f, r) => (f === 'red' && r === 'Weapon' ? 3 : undefined) }
    expect(metric(hooked(state, elsewhere), 'red', 'Warlord')).toBe(7)
    const supply: RuleHooks = { ...counted, keepsSupply: (_s, f, r) => (f === 'red' && r === 'Weapon' ? true : undefined) }
    expect(metric(hooked(state, supply), 'red', 'Warlord')).toBe(8)
    // And changes no other ambition.
    const others = AMBITIONS.filter((a) => a !== 'Warlord')
    expect(others.map((a) => metric(hooked(state, counted), 'red', a))).toEqual(others.map((a) => metric(state, 'red', a)))
  })

  it('and Warlord is scored by it', () => {
    const state: GameState = {
      ...inSlot(inSlot(trophies(bare(), 'red', 1), 'yellow', 'Weapon'), 'yellow', 'Weapon', 1),
      declared: [{ ambition: 'Warlord', marker: { high: 5, low: 3 }, round: 1 }],
    }
    const power = (s: GameState): (number | undefined)[] => {
      const after = advance(s, ScoreAmbitions(), defaultRegistry()).state
      return s.factions.map((f) => (after.power[f] ?? 0) - (s.power[f] ?? 0))
    }
    expect(power(state)).toEqual([5, 0, 0])
    expect(power(hooked(state, counted))).toEqual([3, 5, 0])
  })
})
