/**
 * The Steward's Bargain on the card shelf (`components/CardShelf.tsx`): Dealmakers' Influences are
 * asked one at a time, so the shelf says how many are still to place.
 */

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { advance, applyExternal, startGame } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { bargainInfluences } from '../src/components/CardShelf.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const STOP = { type: 'turn/lead-main', faction: 'red' } as const

function afterSetup(): GameState {
  let r = startGame(campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed: 5, fates: fatesForSeats(['red', 'yellow', 'blue', 'white']) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return { ...r.state, current: 'red' as FactionId }
}

const influences = (r: RuleResult): Action[] =>
  r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'action/influence') : []

describe("the Steward's Bargain", () => {
  it('each of its Influences says how many are still to place, this one included', () => {
    let r = advance(afterSetup(), { type: 'campaign/bargain-influence', faction: 'red', left: 3, then: STOP }, registry)
    const counts: (number | undefined)[] = []
    for (let i = 0; i < 3; i++) {
      const offered = influences(r)
      expect(offered.length).toBeGreaterThan(0)
      // Every card on the shelf says the same.
      expect(new Set(offered.map(bargainInfluences)).size).toBe(1)
      counts.push(bargainInfluences(offered[0]!))
      r = advance(r.state, offered[0]!, registry)
    }
    expect(counts).toEqual([3, 2, 1])
  })

  it('an ordinary Influence says nothing of a Bargain', () => {
    const r = advance(afterSetup(), { type: 'action/take', faction: 'red', action: 'Influence', then: STOP }, registry)
    expect(influences(r).length).toBeGreaterThan(0)
    expect(influences(r).map(bargainInfluences).every((n) => n === undefined)).toBe(true)
  })
})
