/**
 * Empath's Vision at the campaign's event dice (`src/steps.ts`): while Empath is declared, whoever
 * rolled them may roll any of them again, once, at the stop after the dice.
 *
 * Its rerolls elsewhere are tested beside their cards: Planet-Eater Loose's secure in
 * `planet-eater.test.ts`, Anger in `blight-hunger.test.ts` and Seed in `naturalist.test.ts`.
 */

import { EMPATHS_VISION, UNHANDLED, advance, applyExternal, rng, startGame } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleModule, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { RollForCrises } from '../src/events.js'
import { EVENT_CONTINUE, campaignOptions, campaignRegistry, campaignState, fatesForSeats } from '../src/index.js'
import type { EventRoll } from '../src/state.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const STOP: Action = { type: 'test/stop' }
const terminal: RuleModule = {
  id: 'test-terminal',
  perform: (state, action) =>
    action.type === 'test/stop'
      ? { state, continue: { kind: 'ask', faction: 'red', actions: [{ ...STOP, label: 'Stop' }] } }
      : { state, continue: UNHANDLED },
}
const registry = campaignRegistry().register(terminal)

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => actions(r).map((a) => String(a['label']))
const dice = (r: RuleResult): EventRoll => campaignState(r.state).lastEvent!
const go = (r: RuleResult): Action => actions(r).find((a) => a.type === EVENT_CONTINUE)!['then'] as Action

/** A table after setup with Empath declared, and red holding Empath's Vision. */
function table(): GameState {
  let r = startGame(campaignOptions({ factions: [...SEATS], seed: 5, fates: fatesForSeats(SEATS) }), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  return {
    ...r.state,
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
    lores: { red: [EMPATHS_VISION] },
    declared: [{ ambition: 'Empath', marker: { high: 5, low: 3 }, by: 'yellow' }] as unknown as GameState['declared'],
  }
}

const EVENT = (faction: FactionId): Action => ({ type: 'campaign/event-roll', faction, then: STOP })
const COUNCIL: Action = { type: 'campaign/council-crises', faction: 'red', then: STOP }

/** `action` performed on the first seed whose roll is what is asked for. */
function rolling(state: GameState, action: Action, outcome: EventRoll['outcome']): RuleResult {
  for (let seed = 1; seed < 60; seed++) {
    const r = advance({ ...state, rng: rng(seed) }, action, registry)
    if (dice(r).outcome === outcome) return r
  }
  throw new Error('no such roll')
}

const again = (r: RuleResult, which: string): RuleResult =>
  advance(r.state, actions(r).find((a) => a['dice'] === which)!, registry)

/** What `which` shows on the reroll, over enough seeds to see each face that can change. */
const over = (r: RuleResult, which: string): EventRoll[] =>
  Array.from({ length: 40 }, (_, i) => dice(again({ ...r, state: { ...r.state, rng: rng(i + 1) } }, which)))
const faces = (rolls: readonly EventRoll[], of: 'outcome' | 'cluster' | 'symbol'): number => new Set(rolls.map((x) => x[of])).size

describe("Empath's Vision at the event dice", () => {
  it('offers either die or both, with the Crises, and not the number die alone with the Edicts', () => {
    const crises = rolling(table(), EVENT('red'), 'crises')
    expect(labels(crises)).toEqual([
      'Continue',
      "Empath's Vision: roll the event die again",
      "Empath's Vision: roll the number die again",
      "Empath's Vision: roll both dice again",
    ])
    expect(labels(rolling(table(), EVENT('red'), 'edicts'))).toEqual([
      'Continue',
      "Empath's Vision: roll the event die again",
      "Empath's Vision: roll both dice again",
    ])
  })

  it('is for whoever rolled the dice, while Empath is declared', () => {
    expect(labels(rolling(table(), EVENT('yellow'), 'crises'))).toEqual(['Continue'])
    expect(labels(rolling({ ...table(), declared: [] }, EVENT('red'), 'crises'))).toEqual(['Continue'])
  })

  it('rolls the dice named and no other', () => {
    const r = rolling(table(), EVENT('red'), 'crises')
    const [event, number, both] = ['event', 'number', 'both'].map((which) => over(r, which))
    // The event die has the Crises or the Edicts, and the symbol. The number die has the cluster.
    expect(['outcome', 'cluster', 'symbol'].map((of) => faces(event!, of as 'outcome'))).toEqual([2, 1, 3])
    expect(['outcome', 'cluster', 'symbol'].map((of) => faces(number!, of as 'outcome'))).toEqual([1, 6, 1])
    expect(['outcome', 'cluster', 'symbol'].map((of) => faces(both!, of as 'outcome'))).toEqual([2, 6, 3])
    expect(number![0]).toMatchObject({ outcome: 'crises', symbol: dice(r).symbol, roller: 'red' })
  })

  it('rolls once, and goes on to what the dice show then', () => {
    const r = rolling(table(), EVENT('red'), 'crises')
    expect(go(r)).toEqual({ type: 'campaign/crises', then: STOP })
    const seen = new Set<string>()
    for (let seed = 1; seed < 20; seed++) {
      const next = again({ ...r, state: { ...r.state, rng: rng(seed) } }, 'event')
      const { outcome, cluster, symbol } = dice(next)
      seen.add(outcome)
      expect(labels(next)).toEqual(['Continue'])
      expect(campaignState(next.state).step).toMatchObject({ kind: 'roll', from: 'event' })
      expect(go(next)).toEqual({ type: `campaign/${outcome}`, then: STOP })
      expect(next.state.log.at(-1)).toBe(
        `red rolled the event die again (Empath's Vision): ${outcome === 'crises' ? 'Crises' : 'Edicts'} (cluster ${cluster}, ${symbol})`,
      )
    }
    expect(seen.size).toBe(2)
  })

  it("at the Council's Crises, which were chosen, the event die changes the symbol alone", () => {
    const r = advance(table(), COUNCIL, registry)
    expect(labels(r)).toHaveLength(4)
    const rolls = over(r, 'event')
    expect([faces(rolls, 'outcome'), faces(rolls, 'symbol')]).toEqual([1, 3])
    expect(go(again(r, 'both'))).toEqual({ type: 'campaign/crises', then: STOP })
  })

  it('at Stone-Speakers, Edicts rolled again to Crises resolve, and Crises to Edicts do not', () => {
    const r = rolling(table(), RollForCrises('red', STOP), 'edicts')
    expect(go(r)).toEqual(STOP)
    const ends = Array.from({ length: 12 }, (_, i) => again({ ...r, state: { ...r.state, rng: rng(i + 1) } }, 'both'))
    for (const end of ends) {
      expect(go(end)).toEqual(dice(end).outcome === 'crises' ? { type: 'campaign/crises', then: STOP } : STOP)
      expect(campaignState(end.state).step).toMatchObject({ kind: 'roll', from: 'stone-speakers' })
    }
    expect(new Set(ends.map((e) => dice(e).outcome)).size).toBe(2)
  })
})
