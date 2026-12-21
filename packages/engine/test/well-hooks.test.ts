/**
 * Two hooks a mode may answer, first for the campaign's Pacifist (docs/28 section 2):
 *
 *   - `arrangePlaces`, a place to keep resources in beside the slots, which the arrange step offers
 *     with them;
 *   - `takesNoTrophies`, a defender whose battle sends destroyed attacking pieces home.
 *
 * With no answer, each leaves the base game as it was.
 */

import { describe, expect, it } from 'vitest'

import {
  ARRANGE_MOVE_CAP,
  Continue as C,
  Location,
  Prelude,
  ResourceSlot,
  advance,
  applyExternal,
  arrangeThen,
  contentsOf,
  defaultRegistry,
  gain,
  move,
  openSlots,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  register,
  slotsOf,
  startGame,
  supplyOf,
  unhandled,
} from '../src/index.js'
import type { Action, FactionId, GameState, Resource, RuleHooks, RuleResult } from '../src/index.js'

const THREE = ['red', 'yellow', 'blue'] as const
const STOP: Action = { type: 'test/stop' }
const registry = defaultRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})

const WELL = 'test-well'
const well: RuleHooks = {
  arrangePlaces: (_s, f) => (f === 'red' ? [{ at: WELL, name: 'Well', accepts: ['Psionic'], keys: 2 }] : undefined),
}

/** A fresh game, red's slots emptied, with a pile for the mode's place. */
function fresh(hooks: RuleHooks = {}): GameState {
  const s = startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1 }, registry).state
  let resources = register(s.resources, WELL)
  for (const slot of slotsOf(s, 'red')) {
    for (const token of contentsOf(resources, slot)) {
      resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
    }
  }
  return { ...s, resources, ruleChain: [...s.ruleChain, 'test-terminal'], hooks: { ...s.hooks, ...hooks } }
}

function given(state: GameState, faction: FactionId, r: Resource, n = 1): GameState {
  let resources = state.resources
  for (let i = 0; i < n; i++) {
    resources = gain(resources, slotsOf(state, faction), r, ResourceSlot.overflow(faction)).tracker
  }
  return { ...state, resources }
}

/** `n` Psionic onto the mode's place, from the supply. */
function welled(state: GameState, n: number): GameState {
  let resources = state.resources
  for (const token of supplyOf(resources, 'Psionic').slice(-n)) resources = move(resources, token, WELL)
  return { ...state, resources }
}

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => actions(r).map((a) => String(a['label']))
const arranging = (state: GameState): RuleResult => ({ state, continue: arrangeThen(state, 'red', STOP) })

describe('arrangePlaces', () => {
  it('offers the place for what it accepts, and nothing else', () => {
    const state = given(given(fresh(well), 'red', 'Psionic'), 'red', 'Fuel')
    const onto = actions(arranging(state)).filter((a) => a['to'] === WELL)
    expect(onto.map((a) => a['label'])).toEqual(['Put the Psionic on the Well'])
    // Not in a game with no such place, and not to another player.
    expect(actions(arranging({ ...state, hooks: {} })).some((a) => a['to'] === WELL)).toBe(false)
    const yellow = given(fresh(well), 'yellow', 'Psionic')
    const asked = arrangeThen(yellow, 'yellow', STOP)
    expect(asked.kind === 'ask' && asked.actions.some((a) => a['to'] === WELL)).toBe(false)
  })

  it('moves a resource onto the place, and off it into an open slot, one of each kind offered', () => {
    const start = arranging(given(fresh(well), 'red', 'Psionic'))
    const onto = applyExternal(start, actions(start).find((a) => a['to'] === WELL)!, registry)
    expect(contentsOf(onto.state.resources, WELL)).toHaveLength(1)
    expect(onto.state.log.at(-1)).toBe('red put Psionic on the Well')
    const full = arranging(welled(onto.state, 2))
    const off = labels(full).filter((l) => l.startsWith('Take the Psionic off the Well'))
    // Three alike on the place are one choice for each open slot.
    expect(off).toHaveLength(openSlots(full.state.resources, slotsOf(full.state, 'red')).length)
    const back = applyExternal(full, actions(full).find((a) => String(a['label']).startsWith('Take the Psionic'))!, registry)
    expect(contentsOf(back.state.resources, WELL)).toHaveLength(2)
    expect(back.state.log.at(-1)).toMatch(/^red took Psionic off the Well, into a \d-key slot$/)
  })

  it('takes an arriving resource with no slot for it, and so settles the slots', () => {
    let state = fresh(well)
    state = given(state, 'red', 'Fuel', slotsOf(state, 'red').length)
    state = given(state, 'red', 'Psionic')
    const asked: RuleResult = { state, continue: overflowThen(state, 'red', STOP) }
    expect(labels(asked)).toContain('Put the Psionic on the Well')
    expect(labels(asked)).not.toContain('Done')
    const onto = applyExternal(asked, actions(asked).find((a) => a['to'] === WELL)!, registry)
    expect(contentsOf(onto.state.resources, ResourceSlot.overflow('red'))).toEqual([])
    expect(labels(onto)).toContain('Done')
  })

  it('counts a move between the slots and the place toward the cap, and an arriving one is still settled', () => {
    let r = arranging(given(fresh(well), 'red', 'Psionic'))
    for (let i = 0; i < ARRANGE_MOVE_CAP; i++) {
      const next = actions(r).find((a) => (i % 2 === 0 ? a['to'] === WELL : String(a['label']).startsWith('Take the Psionic')))
      expect(next, `move ${i + 1}`).toBeDefined()
      r = applyExternal(r, next!, registry)
    }
    expect(actions(r).some((a) => a.type === 'resources/arrange-move')).toBe(false)
    const waiting = given(given(r.state, 'red', 'Fuel', slotsOf(r.state, 'red').length - 1), 'red', 'Psionic')
    expect(contentsOf(waiting.resources, ResourceSlot.overflow('red'))).toHaveLength(1)
    const asked = overflowThen(waiting, 'red', STOP)
    const onto = asked.kind === 'ask' ? asked.actions.filter((a) => a['to'] === WELL) : []
    expect(onto.map((a) => a['token'])).toEqual(contentsOf(waiting.resources, ResourceSlot.overflow('red')))
  })

  it('opens the arranging in a Prelude to a player with resources in the place alone', () => {
    // The place's resources are theirs to spend too, so the Prelude is not skipped.
    const spend: RuleHooks = { ...well, alsoSpendable: (s, f) => (f === 'red' ? contentsOf(s.resources, WELL) : undefined) }
    const state = welled(fresh(spend), 1)
    const r = advance(state, Prelude('red', 'Administration', 1), registry)
    expect(actions(r).some((a) => a.type === 'turn/prelude-arrange')).toBe(true)
    const none = advance({ ...state, hooks: { alsoSpendable: spend.alsoSpendable! } }, Prelude('red', 'Administration', 1), registry)
    expect(actions(none).some((a) => a.type === 'turn/prelude-arrange')).toBe(false)
  })
})

describe('takesNoTrophies', () => {
  /** Red attacks yellow with a damaged ship, and a hit of the attack's own destroys it. */
  function lost(hooks: RuleHooks): { state: GameState; ship: string } {
    let state = fresh(hooks)
    const s = state.board.systems.find((x) =>
      contentsOf(state.figures, Location.system(x)).some((id) => parseFigureId(id).color === 'red' && parseFigureId(id).piece === 'Ship'),
    )!
    const ship = contentsOf(state.figures, Location.system(s)).find((id) => {
      const f = parseFigureId(id)
      return f.color === 'red' && f.piece === 'Ship'
    })!
    state = { ...state, damaged: [...state.damaged, ship] }
    const ctx = { faction: 'red', system: s, enemy: 'yellow', self: 1, intercepted: 0, ships: 0, buildings: 0, keys: 0, razed: false, then: STOP }
    const r = advance(state, { type: 'battle/hit', faction: 'red', ctx, phase: 'self', target: ship }, registry)
    return { state: r.state, ship }
  }

  it('sends a destroyed attacking piece home rather than to the defender', () => {
    const { state, ship } = lost({ takesNoTrophies: (_s, f) => f === 'yellow' })
    expect(state.figures.at.get(ship)).toBe(Location.reserve('red'))
    expect(state.log).toContain('red lost a red Ship')
  })

  it('leaves it the defender\'s Trophy with no answer, or one for another player', () => {
    for (const hooks of [{}, { takesNoTrophies: (_s: GameState, f: FactionId) => f === 'blue' }]) {
      const { state, ship } = lost(hooks)
      expect(state.figures.at.get(ship)).toBe(Location.trophies('yellow'))
    }
  })
})
