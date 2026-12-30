/**
 * The pure half of the move event surface: where an action lands, and what caption it carries.
 *
 * `derivePlacement` is a *generic field scan* rather than a per-type table, and this test is why
 * that is safe: the representative actions here pin what each family of fields must resolve to, so
 * a new action type that carries `system`/`from`/`to` gets on-board treatment for free and one
 * that renames a field fails here by name.
 */

import { describe, expect, it } from 'vitest'

import { advance, defaultRegistry, playoutChoice, startGame } from '@arcs/engine'
import type { Action } from '@arcs/engine'

import {
  EVENT_LIFE_MS,
  ambitionFlash,
  caption,
  captioned,
  courtFlashSlot,
  derivePlacement,
  liveEvents,
  liveFlash,
  placeOf,
  playedCardFlash,
  wrapped,
} from '../src/move-events.js'
import type { MoveEvent } from '../src/move-events.js'

function event(action: Action, lines: string[] = [], at = 0, id = 1): MoveEvent {
  return { id, faction: 'red', action, lines, at }
}

describe('placeOf', () => {
  const place = (type: string, line: string, fields: object = {}): unknown =>
    placeOf(event({ type, faction: 'red', ...fields } as Action, [line]))

  it('reads the log where the action names no place', () => {
    expect(place('action/repair', 'red repaired a City in 1-Hex')).toEqual({ kind: 'pulse', system: '1-Hex' })
    expect(place('action/move-more-go', 'red continued 2 ships to 6-Gate', { to: '6-Gate' })).toEqual({ kind: 'pulse', system: '6-Gate' })
    expect(place('campaign/escort', 'red moved 5 ships 6-Arrow → 5-Hex')).toEqual({ kind: 'arrow', from: '6-Arrow', to: '5-Hex' })
    expect(place('battle/raid-take', 'red raided the Free States in 4-Crescent: took 1 Fuel')).toEqual({ kind: 'battle', system: '4-Crescent' })
  })

  it('goes by the action where it does name one', () => {
    expect(place('action/build', 'red built a Ship in 2-Hex', { system: '1-Hex' })).toEqual({ kind: 'pulse', system: '1-Hex' })
  })

  it('is nowhere when neither does', () => {
    expect(place('action/influence', 'red influenced Lattice Spies', { slot: 2 })).toBeNull()
    expect(place('turn/pass', 'red passed')).toBeNull()
    expect(placeOf(event({ type: 'turn/prelude-done', faction: 'red' } as Action))).toBeNull()
  })
})

describe('captioned', () => {
  const built = (system: string, id: number): MoveEvent => event({ type: 'action/build', faction: 'red', system } as Action, [], 0, id)

  it('is the last event at each system', () => {
    const moved = event({ type: 'action/move-ships', faction: 'red', from: '1-Hex', to: '2-Gate' } as Action, [], 0, 4)
    expect(captioned([built('1-Hex', 1), built('2-Gate', 2), built('1-Hex', 3), moved])).toEqual(new Set([3, 4]))
  })

  it('leaves out an event with no place, which draws nothing', () => {
    expect(captioned([built('1-Hex', 1), event({ type: 'turn/pass', faction: 'red' } as Action, ['red passed'], 0, 2)])).toEqual(new Set([1]))
  })
})

describe('wrapped', () => {
  it('breaks a caption between words, only where it must', () => {
    expect(wrapped('blue attacks yellow in 1-Crescent', 40)).toEqual(['blue attacks yellow in 1-Crescent'])
    expect(wrapped('blue attacks yellow in 1-Crescent', 19)).toEqual(['blue attacks yellow', 'in 1-Crescent'])
    expect(wrapped('Mobilization led', 5)).toEqual(['Mobilization', 'led'])
  })
})

describe('derivePlacement', () => {
  it('a build pulses its system', () => {
    const p = derivePlacement({ type: 'action/build', faction: 'red', system: '1-Hex' } as Action)
    expect(p).toEqual({ kind: 'pulse', system: '1-Hex' })
  })

  it('a move with both ends draws an arrow', () => {
    const p = derivePlacement({
      type: 'action/move-pick',
      faction: 'red',
      from: '1-Hex',
      to: '2-Arrow',
    } as Action)
    expect(p).toEqual({ kind: 'arrow', from: '1-Hex', to: '2-Arrow' })
  })

  it('battle-family actions pulse in battle colours', () => {
    const battle = derivePlacement({
      type: 'battle/system',
      faction: 'red',
      system: '3-Gate',
    } as Action)
    expect(battle).toEqual({ kind: 'battle', system: '3-Gate' })
    const rifles = derivePlacement({ type: 'rifles/roll', faction: 'red', at: '2-Hex' } as Action)
    expect(rifles).toEqual({ kind: 'battle', system: '2-Hex' })
  })

  it('taxes, gate picks and ship picks fall out of the field scan unnamed', () => {
    for (const a of [
      { type: 'action/tax-city', faction: 'red', system: '4-Crescent' },
      { type: 'turn/gates-place', faction: 'red', system: '1-Gate' },
      { type: 'turn/ships-place', faction: 'red', system: '5-Hex' },
    ]) {
      expect(derivePlacement(a as Action)).toEqual({ kind: 'pulse', system: a.system })
    }
  })

  it('off-board actions place nothing', () => {
    for (const a of [
      { type: 'turn/prelude-done', faction: 'red' },
      { type: 'action/influence', faction: 'red', slot: 2 },
      { type: 'turn/lead', faction: 'red', card: 'Aggression-3' },
      // `from` alone is not a map pair — a Union's take names a hand, not a system.
      { type: 'guild/union-take', faction: 'red', from: 'blue' },
    ]) {
      expect(derivePlacement(a as Action)).toBeNull()
    }
  })
})

describe('caption', () => {
  it('prefers the engine log line the action produced', () => {
    const e = event({ type: 'action/build', faction: 'red' } as Action, [
      'red built a Ship in 1-Hex',
    ])
    expect(caption(e)).toBe('red built a Ship in 1-Hex')
  })

  it('falls back to the action label, owned by the faction', () => {
    const e = event({ type: 'turn/lead', faction: 'red', label: 'Play Aggression-3' } as Action)
    expect(caption(e)).toBe('red: Play Aggression-3')
  })

  /*
   * A Copy is played face down (rulebook 5.2.2), so a bot's copy must not be captioned with its card.
   * The lines come from the engine itself rather than a literal, so the test reads what a real copy
   * logs: a hand-written line would pass however the engine names the card.
   */
  it('names no card for a bot’s copy', () => {
    const registry = defaultRegistry()
    let cur = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    for (let i = 0; i < 500; i++) {
      const c = cur.continue
      if (c.kind !== 'ask') break
      const copy = c.actions.find((a) => a.type === 'turn/copy')
      if (copy !== undefined) {
        const card = copy['card'] as string
        const after = advance(cur.state, copy, registry)
        const lines = after.state.log.slice(cur.state.log.length)
        const text = caption({ id: 1, faction: c.faction, action: copy, lines, at: 0 })
        expect(text).toBe(`${c.faction} copied, face down`)
        expect(text).not.toContain(card)
        return
      }
      cur = advance(cur.state, playoutChoice(c.actions), registry)
    }
    throw new Error('no copy was offered: the fixture broke')
  })
})

describe('surface flashes', () => {
  it('court actions name their slot, everything else does not', () => {
    expect(courtFlashSlot({ type: 'action/influence', faction: 'red', slot: 3 } as Action)).toBe(3)
    expect(courtFlashSlot({ type: 'action/secure', faction: 'red', slot: 1 } as Action)).toBe(1)
    expect(courtFlashSlot({ type: 'action/build', faction: 'red', system: '1-Hex' } as Action)).toBeUndefined()
  })

  it('declarations name their ambition', () => {
    expect(
      ambitionFlash({ type: 'ambition/declare', faction: 'red', ambition: 'Tycoon' } as Action),
    ).toBe('Tycoon')
    expect(ambitionFlash({ type: 'turn/lead', faction: 'red', card: 'x' } as Action)).toBeUndefined()
  })

  it('card plays name their card', () => {
    for (const type of ['turn/lead', 'turn/surpass', 'turn/copy', 'turn/pivot']) {
      expect(playedCardFlash({ type, faction: 'red', card: 'Construction-2' } as Action)).toBe(
        'Construction-2',
      )
    }
    expect(playedCardFlash({ type: 'turn/pass', faction: 'red' } as Action)).toBeUndefined()
  })

  it('liveFlash returns the newest live match and its event id', () => {
    const events = [
      event({ type: 'action/influence', faction: 'red', slot: 1 } as Action, [], 0, 1),
      event({ type: 'action/build', faction: 'red', system: '1-Hex' } as Action, [], 100, 2),
      event({ type: 'action/influence', faction: 'red', slot: 4 } as Action, [], 200, 3),
    ]
    expect(liveFlash(events, 300, courtFlashSlot)).toEqual({ value: 4, id: 3 })
    // Once the slot-4 event has aged out, nothing older revives — it aged out too.
    expect(liveFlash(events, 200 + EVENT_LIFE_MS, courtFlashSlot)).toBeUndefined()
  })
})

describe('liveEvents', () => {
  it('keeps events younger than the life and drops the rest', () => {
    const events = [event({ type: 'x' } as Action, [], 0, 1), event({ type: 'x' } as Action, [], 1000, 2)]
    expect(liveEvents(events, EVENT_LIFE_MS + 1).map((e) => e.id)).toEqual([2])
  })
})
