/**
 * The Planet Breaker's Hammer Fragments on the map (docs/26 section 5.1). Each was drawn at the
 * edge of its system's ring of pieces, which on the Arrow planets lay beside a neighbor's fleet, so
 * a player read three Fragments as in systems they held. Each is now drawn on its own planet's
 * disc, above the building row.
 *
 * Rendered to markup, with no browser, with a Fragment on every planet of the campaign's boards.
 */

import { campaignOptions, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { startGame, system } from '@arcs/engine'
import type { FactionId, GameState, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Board } from '../src/components/Board.js'
import { gameRegistry } from '../src/registry.js'

const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A campaign game at `players` seats, with a Fragment on every planet. */
function everywhere(players: number): GameState {
  const factions = SEATS.slice(0, players)
  const { state } = startGame(campaignOptions({ factions, seed: 1, fates: fatesForSeats(factions) }), gameRegistry())
  const planets = state.board.systems.filter((s) => !system(s).isGate)
  return withCampaignState(state, { hammer: { planetBreaker: 'red', fragments: planets } })
}

/** Each Fragment drawn: its system and the centre of its image. */
function drawn(state: GameState): { system: SystemId; x: number; y: number }[] {
  const html = renderToStaticMarkup(createElement(Board, { state, cont: { kind: 'done' } as never }))
  return [...html.matchAll(/<image class="fragment-on-map" data-system="([^"]+)"[^>]*? x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)"/g)].map(
    (m) => ({ system: m[1]!, x: Number(m[2]) + Number(m[4]) / 2, y: Number(m[3]) + Number(m[4]) / 2 }),
  )
}

const distance = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!)

describe('the Hammer Fragments on the map', () => {
  for (const players of [2, 3, 4]) {
    it(`at ${players} players, sit on their own planet, nearer it than any other system's planet or pieces`, () => {
      const state = everywhere(players)
      const fragments = drawn(state)
      expect(fragments.map((f) => f.system)).toEqual(state.board.systems.filter((s) => !system(s).isGate))
      for (const f of fragments) {
        const [px, py, pr] = system(f.system).render.planet!
        const own = distance([f.x, f.y], [px, py])
        // On the disc, or over its top edge on the smallest planets, and above the building row's tokens.
        expect(own, f.system).toBeLessThanOrEqual(pr + 5)
        expect(f.x, f.system).toBeCloseTo(px)
        expect(py - f.y, f.system).toBeGreaterThanOrEqual(70)
        for (const other of state.board.systems.filter((s) => s !== f.system)) {
          const info = system(other).render
          const points = [...(info.planet === null ? [] : [info.planet]), ...info.placements]
          for (const p of points) expect(distance([f.x, f.y], p), `${f.system} beside ${other}`).toBeGreaterThan(own)
        }
      }
    })
  }
})
