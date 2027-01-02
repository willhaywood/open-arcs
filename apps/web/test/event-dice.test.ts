/**
 * The campaign's event die and number die: what is on them, which are thrown at a stop and where,
 * and what waits for them to land (`event-dice.ts`, `components/EventDice.tsx`). And the die itself
 * as a solid, which the battle dice are too (`components/Dice3D.tsx`).
 *
 * Rendered to markup, with no browser, where a throw never lands. A device that asks for less
 * motion is what shows a roll that is over.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { EVENT_CONTINUE, campaignOptions, fatesForSeats, withCampaignState } from '@arcs/campaign'
import type { EventRoll, EventStep } from '@arcs/campaign'
import { applyExternal, encodeAction, startGame } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../src/components/Board.js'
import { CUT, DiceTray } from '../src/components/Dice3D.js'
import { eventCubes, useEventDice } from '../src/components/EventDice.js'
import type { EventDice } from '../src/components/EventDice.js'
import { EventStopBody } from '../src/components/EventStop.js'
import { DIE, THROW_LIMIT_MS } from '../src/dice-throw.js'
import { AWAY_MS, EVENT_SIDES, NUMBER_SIDES, SAYS_MS, diceOf, stopThrow, stopThrowMs } from '../src/event-dice.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const THEN = { type: 'turn/lead-main', faction: 'red' }
const ROLL: EventRoll = { chapter: 1, round: 2, roller: 'yellow', outcome: 'crises', cluster: 4, symbol: 'Hex' }
const ROLLED: EventStep = { kind: 'roll', from: 'event', struck: ['4-Hex', '5-Arrow'], quiet: [], fate: [], vox: [] }

let table: GameState
/** A table stopped on `step`, `made` being the last thing anyone did. */
function at(step: EventStep, roll: Partial<EventRoll> = {}, made: Action = { type: 'turn/end', faction: 'yellow' }): GameState {
  return { ...withCampaignState(table, { lastEvent: { ...ROLL, ...roll }, step }), journal: [...table.journal, encodeAction(made)] }
}
const STOP: Extract<Continue, { kind: 'ask' }> = {
  kind: 'ask',
  faction: 'yellow',
  actions: [{ type: EVENT_CONTINUE, faction: 'yellow', then: THEN, label: 'Continue' }],
  prompt: 'The event dice: the Crises',
}
const reroll = (dice: string): Action => ({ type: 'campaign/event-reroll', faction: 'yellow', dice, from: 'event', then: THEN })
const planets = (symbol: 'Arrow' | 'Crescent' | 'Hex' = 'Hex'): EventStep => ({
  kind: 'act-blight',
  part: 'planets',
  act: 2,
  symbol,
  lines: ['Act II setup: the event die shows Hex'],
  systems: ['5-Hex'],
})

const lessMotion = (): void => {
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q.includes('prefers-reduced-motion') }) })
}
const panel = (state: GameState): string => renderToStaticMarkup(createElement(EventStopBody, { state, cont: STOP }))
/** What the screen has of a stop's dice, with the throw over the map drawn. */
function screen(state: GameState | undefined, cont: Continue | null = STOP): { dice: EventDice; html: string } {
  let dice: EventDice | undefined
  const Screen = (): JSX.Element | null => {
    dice = useEventDice(state, cont)
    return dice.overlay
  }
  const html = renderToStaticMarkup(createElement(Screen))
  return { dice: dice!, html }
}

beforeEach(() => {
  let r = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  table = r.state
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the two dice', () => {
  it('have each of the Crises and the Edicts with each symbol, and the clusters so that opposite sides come to 7', () => {
    expect(new Set(EVENT_SIDES.map(({ outcome, symbol }) => `${outcome} ${symbol}`)).size).toBe(6)
    expect([...NUMBER_SIDES].sort()).toEqual([1, 2, 3, 4, 5, 6])
    for (const i of [0, 2, 4]) expect(NUMBER_SIDES[i]! + NUMBER_SIDES[i + 1]!).toBe(7)
  })

  it('show what was rolled on top', () => {
    for (const { outcome, symbol } of EVENT_SIDES) {
      for (const cluster of NUMBER_SIDES as readonly EventRoll['cluster'][]) {
        const [event, number] = diceOf({ ...ROLL, outcome, symbol, cluster })
        expect(EVENT_SIDES[event!.face - 1]).toEqual({ outcome, symbol })
        expect(NUMBER_SIDES[number!.face - 1]).toBe(cluster)
      }
    }
  })

  it('have a burst for the Crises, with the symbol cut out of it, and a scroll for the Edicts with it written on', () => {
    const [event, number] = eventCubes(diceOf(ROLL))
    event!.sides.forEach((side, i) => {
      const art = renderToStaticMarkup(createElement('i', null, side))
      const crises = EVENT_SIDES[i]!.outcome === 'crises'
      expect([art.includes('class="ed-cut"'), art.includes('class="ed-line"')]).toEqual([crises, !crises])
    })
    number!.sides.forEach((side, i) => {
      expect(renderToStaticMarkup(createElement('i', null, side))).toContain(`>${NUMBER_SIDES[i]}</text>`)
    })
  })
})

describe('what a stop throws', () => {
  const thrown = (state: GameState): unknown => {
    const { where, at: rolled } = stopThrow(state, STOP) ?? { at: { thrown: [] } }
    return [where, rolled.thrown]
  }

  it('is both dice over the map after a roll, and those rolled again after a reroll', () => {
    expect(thrown(at(ROLLED))).toEqual(['map', [0, 1]])
    expect(thrown(at(ROLLED, {}, reroll('event')))).toEqual(['map', [0]])
    expect(thrown(at(ROLLED, {}, reroll('number')))).toEqual(['map', [1]])
    expect(thrown(at(ROLLED, {}, reroll('both')))).toEqual(['map', [0, 1]])
  })

  it("is in the panel for Planet-Eater Loose's dice, and for the die of a new act's setup", () => {
    const rolls = [2, 1, 3].map((face) => ({ die: 'Skirmish' as const, face }))
    const subdue: EventStep = { kind: 'subdue', card: 'f11-22', faction: 'yellow', rolls, hits: 1, needs: 3 }
    expect(thrown(at(subdue))).toEqual(['panel', [0, 1, 2]])
    expect(thrown(at({ ...subdue, again: [0, 2] }))).toEqual(['panel', [0, 2]])
    expect(thrown(at(planets()))).toEqual(['panel', [0]])
    const [die] = stopThrow(at(planets('Crescent')), STOP)!.dice
    expect(EVENT_SIDES[die!.face - 1]!.symbol).toBe('Crescent')
  })

  it('is nothing where nothing was rolled for it', () => {
    const gates: EventStep = { kind: 'act-blight', part: 'gates', act: 2, symbol: undefined, lines: [], systems: [] }
    const court: EventStep = { kind: 'court', card: 'cc13', slot: 1, lines: [], systems: [] }
    for (const step of [gates, court]) expect(stopThrow(at(step), STOP)).toBeUndefined()
    // Some other question, with the step still open.
    expect(stopThrow(at(ROLLED), { kind: 'ask', faction: 'yellow', actions: [THEN] })).toBeUndefined()
  })

  it('is waited for by a table of bots, with the time it stays over the map', () => {
    expect(stopThrowMs(at(ROLLED), STOP)).toBe(THROW_LIMIT_MS + SAYS_MS + AWAY_MS)
    expect(stopThrowMs(at(planets()), STOP)).toBe(THROW_LIMIT_MS)
    expect(stopThrowMs(at({ kind: 'court', card: 'cc13', slot: 1, lines: [], systems: [] }), STOP)).toBe(0)
  })
})

describe('the throw over the map', () => {
  it('comes before the panel and the marks, and does not say what was rolled until it has landed', () => {
    const { dice, html } = screen(at(ROLLED))
    expect([dice.throwing, dice.marks]).toEqual(['map', 'held'])
    expect(html).toContain('class="map-throw"')
    expect(html).not.toMatch(/Crises|Cluster/)
  })

  it('is left out for less motion, in a replay, and under the end of a chapter', () => {
    const none = { throwing: undefined, marks: undefined, overlay: null }
    expect(screen(undefined).dice).toMatchObject(none)
    expect(screen(at(ROLLED), null).dice).toMatchObject(none)
    lessMotion()
    expect(screen(at(ROLLED)).dice).toMatchObject(none)
  })

  it('leaves a throw in the panel to the panel, and holds its marks back the same', () => {
    expect(screen(at(planets())).dice).toMatchObject({ throwing: 'panel', marks: 'held', overlay: null })
  })
})

describe('the marks on the map', () => {
  const marks = (how: EventDice['marks']): string =>
    renderToStaticMarkup(createElement(Board, { state: at(ROLLED), cont: STOP, marks: how }))

  it('are held back while the dice are in the air, and light up one after another as they land', () => {
    expect(marks(undefined).match(/class="sys-mark ahead"/g)).toHaveLength(2)
    expect(marks('held')).not.toContain('sys-mark')
    const lit = marks('in turn')
    expect(lit.match(/class="sys-mark ahead lights"/g)).toHaveLength(2)
    expect(lit).toContain('animation-delay:0ms')
    expect(lit).toContain('animation-delay:110ms')
  })
})

describe("the panel's dice", () => {
  it('lie in it once the map has had them, above what they say', () => {
    const html = panel(at(ROLLED))
    expect(html.match(/class="die"/g)).toHaveLength(2)
    expect(html).not.toContain('dice-finish')
    expect(html).not.toContain('waits')
    expect(html.indexOf('dice-tray')).toBeLessThan(html.indexOf('Cluster 4'))
  })

  it("are thrown there for a new act's Blight, which is told of once the die has landed", () => {
    const html = panel(at(planets()))
    expect(html).toContain('class="dice-finish"')
    expect(html.match(/class="es-(came|dice|foot) waits"/g)).toHaveLength(3)
    lessMotion()
    const over = panel(at(planets()))
    expect(over).not.toMatch(/dice-finish|waits/)
    expect(over).toContain('the event die shows Hex')
  })

  it('have what waits for them out of sight, and out of the room a throw needs', () => {
    const css = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8')
    expect(css).toMatch(/\n\.event-stop \.waits \{\s*visibility: hidden;/)
    expect(css).toMatch(/\n\.event-stop \.es-detail \.waits \{\s*display: none;/)
    expect(css).toMatch(/\n\.event-stop \.es-detail:has\(\.dice-finish\) \{\s*overflow: hidden;/)
  })
})

describe('a die', () => {
  type Vec = [number, number, number]
  const dot = (a: Vec, b: Vec): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const less = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  /** A flat piece: where it is, which way it faces, and whether a point of its plane is on it. */
  interface Piece {
    middle: Vec
    out: Vec
    holds: (at: Vec) => boolean
  }

  /** The strips and triangles as they are drawn, and the six sides as `styles.css` has them. */
  function pieces(): Piece[] {
    const markup = renderToStaticMarkup(
      createElement(DiceTray, { dice: eventCubes(diceOf(ROLL)).slice(0, 1), thrown: [], seed: 'x', onLanded: () => {} }),
    )
    const edges = [...markup.matchAll(/class="die-edge" style="([^"]*)"/g)].map(([, style]): Piece => {
      const size = (name: string): number => parseFloat(new RegExp(`(?:^|;)${name}:(-?[\\d.]+)px`).exec(style!)![1]!)
      const m = /matrix3d\(([^)]*)\)/.exec(style!)![1]!.split(',').map(Number)
      const axis = (i: number): Vec => [m[i]!, m[i + 1]!, m[i + 2]!]
      const [along, down, out, middle] = [axis(0), axis(4), axis(8), axis(12)]
      const [wide, high] = [size('width'), size('height')]
      // It is drawn around the die's own middle, before it is moved into its place.
      expect([size('left'), size('top')]).toEqual([expect.closeTo(-wide / 2, 1), expect.closeTo(-high / 2, 1)])
      // And is not skewed or stretched on the way.
      for (const [a, b, is] of [[along, along, 1], [down, down, 1], [out, out, 1], [along, down, 0], [down, out, 0]] as const) {
        expect(dot(a, b)).toBeCloseTo(is, 3)
      }
      const corner = style!.includes('clip-path')
      return {
        middle,
        out,
        holds: (at) => {
          const [x, y] = [dot(less(at, middle), along) / wide, dot(less(at, middle), down) / high]
          if (!corner) return Math.abs(x) <= 0.5 && Math.abs(y) <= 0.5
          // polygon(50% 0, 93.3% 75%, 6.7% 75%)
          return y <= 0.25 && y >= -0.5 + Math.abs(x) * (0.75 / 0.433)
        },
      }
    })
    const half = DIE / 2 - CUT
    const sides = [0, 1, 2].flatMap((axis) =>
      [-1, 1].map((way): Piece => {
        const out = [0, 1, 2].map((i) => (i === axis ? way : 0)) as Vec
        return {
          out,
          middle: out.map((n) => (n * DIE) / 2) as Vec,
          holds: (at) => at.every((n, i) => i === axis || Math.abs(n) <= half),
        }
      }),
    )
    return [...sides, ...edges]
  }

  it('is closed: from any way round, some piece of it that faces you is in front of all that is inside', () => {
    const all = pieces()
    expect(all).toHaveLength(6 + 12 + 8)
    let seed = 11
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647
    /** Inside the die, and just short of its surface, where a gap would be. */
    const inside = (at: Vec): boolean => all.every(({ out, middle }) => dot(less(at, middle), out) < -0.02)
    let looked = 0
    while (looked < 20_000) {
      // Every other one by a corner, which is little of a die and has the most pieces meeting.
      const near = looked % 2 === 0
      const at = [rnd(), rnd(), rnd()].map((n) => (near ? Math.sign(n - 0.5) * (DIE / 2 - rnd() * CUT) : (n - 0.5) * DIE)) as Vec
      const way = [rnd(), rnd(), rnd()].map((n) => n - 0.5) as Vec
      if (!inside(at) || dot(way, way) < 0.001) continue
      looked++
      const seen = all.some(({ out, middle, holds }) => {
        const toward = dot(way, out)
        if (toward <= 0) return false
        const far = dot(less(middle, at), out) / toward
        return far >= 0 && holds([at[0] + way[0] * far, at[1] + way[1] * far, at[2] + way[2] * far])
      })
      if (!seen) throw new Error(`seen through at ${at.join(', ')} from ${way.join(', ')}`)
    }
  })
})
