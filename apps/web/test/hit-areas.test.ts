/**
 * The map's click areas go to the system the player means.
 *
 * A target circle is sized to the pieces in its system, and a crowded system's reached over its
 * neighbor's center: the one drawn last took the click, so a click on one reticle picked the system
 * beside it. Each area is now cut back where another target's center is nearer (`hit-areas.ts`).
 * Checked here on every board, and through the board drawn for every checked-in save.
 */

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { board, boardNames, loadGame, startGame } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Board, centreOf } from '../src/components/Board.js'
import { hitPolygon } from '../src/hit-areas.js'
import type { HitCircle } from '../src/hit-areas.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

type Point = readonly [number, number]

/** Whether a point is inside a polygon (ray casting). */
function inside(p: Point, polygon: readonly Point[]): boolean {
  let hit = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]!
    const [xj, yj] = polygon[j]!
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}

/** A game set up on a board: the base game's own, or the campaign's, which plays one at every table. */
function setUp(name: string): GameState {
  const variant = board(name)
  if (!variant.campaignOnly) return startGame({ board: name, factions: SEATS.slice(0, variant.players), seed: 1 }, registry).state
  const factions = SEATS.slice(0, 3)
  const state = startGame(campaignOptions({ factions, seed: 1, fates: fatesForSeats(factions) }), registry).state
  if (state.board.name !== name) throw new Error(`the campaign at ${factions.length} plays ${state.board.name}, not ${name}`)
  return state
}

describe('map click areas', () => {
  it('on every board, a system targeted with all the others is clicked at its own center, and nowhere else is', () => {
    let overlapped = 0
    for (const name of boardNames()) {
      const state = setUp(name)
      const targets = state.board.systems.map((id) => ({ id, ...centreOf(state, id) }))
      const areas = targets.map((t) => hitPolygon(t, targets))
      targets.forEach((t, i) => {
        const center: Point = [t.cx, t.cy]
        expect(inside(center, areas[i]!), `${name} ${t.id}`).toBe(true)
        targets.forEach((other, j) => {
          if (j === i) return
          if (Math.hypot(other.cx - t.cx, other.cy - t.cy) < other.r) overlapped++
          expect(inside(center, areas[j]!), `${name}: ${t.id}'s center in ${other.id}'s area`).toBe(false)
          // And no part of an area is nearer another target's center than its own.
          for (const p of areas[i]!) {
            const own = Math.hypot(p[0] - t.cx, p[1] - t.cy)
            expect(own, `${name}: ${t.id}'s area reaches toward ${other.id}`).toBeLessThanOrEqual(Math.hypot(p[0] - other.cx, p[1] - other.cy) + 1e-6)
          }
        })
      })
    }
    // The circles alone did cover neighbors' centers, or the cut above proved nothing.
    expect(overlapped).toBeGreaterThan(0)
  })

  it('an area keeps its whole circle with no rival near, and never grows past it', () => {
    const lone: HitCircle = { cx: 500, cy: 500, r: 100 }
    const whole = hitPolygon(lone, [lone, { cx: 900, cy: 500 }])
    expect(whole).toHaveLength(48)
    const cut = hitPolygon(lone, [{ cx: 560, cy: 500 }])
    expect(Math.max(...cut.map((p) => p[0]))).toBeCloseTo(530, 5)
    for (const p of cut) expect(Math.hypot(p[0] - 500, p[1] - 500)).toBeLessThanOrEqual(100 + 1e-9)
  })

  it('on the board drawn for every checked-in save, each target is clicked at its own center, and no other is', () => {
    const SAVES = join(import.meta.dirname, '../../../saves')
    const files = [
      'follow-demo.json',
      ...['campaigns', 'lore', 'vox'].flatMap((dir) =>
        readdirSync(join(SAVES, dir))
          .filter((f) => f.endsWith('.json'))
          .map((f) => `${dir}/${f}`),
      ),
    ]
    const checked: string[] = []
    for (const file of files) {
      const { result } = loadGame(readFileSync(join(SAVES, file), 'utf8'), registry)
      const html = renderToStaticMarkup(createElement(Board, { state: result.state, cont: result.continue }))
      // Each target: its title, its reticle's center, and its click area.
      const targets = [
        ...html.matchAll(
          /<g class="sys-hit[^"]*"[^>]*><title>([^<]*)<\/title><g class="ret[^"]*"[^>]*><circle class="ret-disc" cx="([^"]+)" cy="([^"]+)".*?<path class="sys-target" d="([^"]+)"/g,
        ),
      ].map((m) => ({
        title: m[1]!,
        center: [Number(m[2]), Number(m[3])] as Point,
        area: m[4]!
          .replace(/[MZ]/g, '')
          .split('L')
          .map((xy) => xy.split(' ').map(Number) as unknown as Point),
      }))
      if (targets.length < 2) continue
      checked.push(file)
      for (const a of targets) {
        expect(inside(a.center, a.area), `${file}: ${a.title}`).toBe(true)
        for (const b of targets) {
          // Two targets on one spot (a piece offered twice) share it; there is no nearer one.
          if (b === a || (b.center[0] === a.center[0] && b.center[1] === a.center[1])) continue
          expect(inside(a.center, b.area), `${file}: ${a.title}'s center in ${b.title}'s area`).toBe(false)
        }
      }
    }
    // The saves whose areas overlapped before they were cut: Move origins side by side (the first is
    // the save the problem was found on), Placing a Flagship, Spore Ships' Spawn, and Tax on pieces.
    expect(checked).toEqual(
      expect.arrayContaining([
        'campaigns/flagship-move.json',
        'campaigns/admiral-alone.json',
        'campaigns/advocate-recover.json',
        'campaigns/flagship-place.json',
        'campaigns/blight-speaker-spawn.json',
        'lore/lore20-empaths-bond--tax-build-catapult.json',
      ]),
    )
  })
})
