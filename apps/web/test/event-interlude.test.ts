/**
 * The campaign's event screen, from the store's side: it opens when the event dice are rolled,
 * says what the engine logged, queues the chapter's screen behind it, and stays shut on an undo.
 *
 * Headless against the singleton store, as `interlude.test.ts` is. The game is a hotseat campaign
 * with every answer taken by a fixed rule that plays an Event whenever one is offered, and calls
 * no Summit before the dice: the event is what these tests are about.
 */

import { campaignOptions } from '@arcs/campaign'
import type { FactionId } from '@arcs/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { store } from '../src/store.js'

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  store.reset()
  vi.useRealTimers()
})

const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const ESCAPEY = /skip|cancel|pass|turn\/end/

/** Answer the current ask. Returns false when there is nothing to answer. */
function step(i: number, seed: number): boolean {
  // A Summit offered is declined as part of the same step, so the games are the ones they were.
  const offer = store.result?.continue
  if (offer?.kind === 'ask' && offer.actions.some((a) => a.type === 'campaign/summit-call')) {
    store.apply(offer.actions.find((a) => a.type === 'action/skip')!)
  }
  const cont = store.result?.continue
  if (cont?.kind !== 'ask' || cont.actions.length === 0) return false
  const real = cont.actions.filter((a) => !ESCAPEY.test(a.type))
  const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : cont.actions
  const chosen =
    cont.actions.find((a) => a.type === 'campaign/mirror') ?? pool[(seed * 7 + i * 13) % pool.length]!
  store.apply(chosen)
  return true
}

/** Play until an event screen opens; other screens along the way are sent away. */
function playToEvent(seed: number, cap = 4000): number {
  store.start(campaignOptions({ factions: SEATS, seed }))
  for (let i = 0; i < cap; i++) {
    if (store.interlude?.kind === 'event') return i
    if (store.interlude !== null) store.dismissInterlude()
    if (!step(i, seed)) break
  }
  throw new Error(`no event within ${cap} steps of seed ${seed}`)
}

describe('the event screen', () => {
  it('opens when the dice are rolled, with the roll and what it did', () => {
    playToEvent(2)
    const it_ = store.interlude
    if (it_?.kind !== 'event') throw new Error('not an event screen')
    const { roll, lines } = it_.report
    const log = store.result!.state.log

    const rolledAt = log.findLastIndex((l) => l.includes('rolled the event dice'))
    expect(log[rolledAt]).toContain(`${roll.roller} rolled the event dice`)
    expect(log[rolledAt]).toContain(roll.outcome === 'crises' ? 'Crises' : 'Edicts')
    expect(log[rolledAt]).toContain(`cluster ${roll.cluster}, ${roll.symbol}`)
    // The lines shown are the ones the engine wrote straight after the roll.
    expect(lines.length).toBeGreaterThan(0)
    expect(log.slice(rolledAt + 1, rolledAt + 1 + lines.length)).toEqual(lines)
  })

  it('goes away when dismissed, and an undo does not bring one back', () => {
    playToEvent(2)
    const it_ = store.interlude
    if (it_?.kind !== 'event') throw new Error('not an event screen')
    store.dismissInterlude()
    // Whatever was queued behind it (a chapter's scoring, if the round ended one) is next.
    expect(store.interlude).toEqual(it_.after)
    if (store.interlude !== null) store.dismissInterlude()

    if (store.canUndo()) {
      store.undo()
      expect(store.interlude?.kind).not.toBe('event')
    }
  })

  it('shows every event of a game, both kinds among them', () => {
    const outcomes = new Set<string>()
    let screens = 0
    let rolls = 0
    for (const seed of [1, 2, 3, 4]) {
      store.start(campaignOptions({ factions: SEATS, seed }))
      for (let i = 0; i < 6000; i++) {
        const it_ = store.interlude
        if (it_?.kind === 'event') {
          screens += 1
          outcomes.add(it_.report.roll.outcome)
        }
        if (it_ !== null) {
          store.dismissInterlude()
          continue
        }
        if (!step(i, seed)) break
      }
      const rolled = store.result!.state.log.filter((l) => l.includes('rolled the event dice')).length
      expect(rolled).toBeGreaterThan(0)
      rolls += rolled
    }
    // One screen for each roll: none missed behind a chapter's end or the game's.
    expect(screens).toBe(rolls)
    expect([...outcomes].sort()).toEqual(['crises', 'edicts'])
  })
})
