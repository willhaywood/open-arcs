/**
 * What the screens say before a harm outside a battle provokes Outrage under Feudal Law (docs/28
 * section 4, ruling 9): on a Martyr's button, in the Warrior Golem's hint and on Break World's row.
 * And before a volley of Galactic Rifles. A battle's warning is in `warden-seat.test.ts`.
 *
 * Rendered to markup, with no browser.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { breakProvokes, campaignState, hammerToken, harmProvokes, withCampaignState } from '@arcs/campaign'
import { Location, contentsOf, guildAlt, loadGame, move, parseFigureId, system } from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { altCost } from '../src/components/ActionTray.js'
import { AskStrip } from '../src/components/AskStrip.js'
import { Board, volleyProvokes } from '../src/components/Board.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../saves/campaigns')
const load = (file: string): RuleResult => loadGame(readFileSync(join(DIR, file), 'utf8'), registry).result
const html = (el: JSX.Element): string => renderToStaticMarkup(el).replaceAll('&#x27;', "'")

/** The harm save under this build's rules: the attacker, whom it attacks, and where in the Fief. */
function fief(): { state: GameState; by: FactionId; on: ColorId; at: SystemId; types: readonly string[] } {
  const r = load('warden-harm.json')
  if (r.continue.kind !== 'ask') throw new Error('not parked on a question')
  const state: GameState = { ...r.state, rulesVersion: 31 }
  for (const a of r.continue.actions) {
    const [by, on, at] = [a['faction'] as FactionId, a['enemy'] as ColorId, a['system'] as SystemId]
    const types = on === undefined ? undefined : harmProvokes(state, by, on, at)
    if (types !== undefined) return { state, by, on, at, types }
  }
  throw new Error('no attack in the save is feudal harm')
}
const shipOf = (state: GameState, at: SystemId, color: ColorId): FigureId =>
  contentsOf(state.figures, Location.system(at)).find((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  })!
const ask = (faction: FactionId, ...actions: Action[]): Continue => ({ kind: 'ask', faction, actions, prompt: 'Choose' }) as Continue

describe('a harm outside a battle is warned of', () => {
  it("on a Martyr's button, with the types it provokes, and on no other", () => {
    const { state, by, on, at, types } = fief()
    const martyr = (victim: FigureId, label: string): Action => ({
      type: 'action/martyr', faction: by, system: at, martyr: shipOf(state, at, by), victim, label, then: { type: 'test/stop' },
    })
    const empire = contentsOf(state.figures, Location.reserve('empire'))[0]!
    const strip = (from: GameState): string =>
      html(createElement(AskStrip, { state: from, cont: ask(by, martyr(shipOf(state, at, on), 'Theirs'), martyr(empire, 'Imperial')), onNewGame: () => {} }))
    expect(strip(state)).toContain(`title="Theirs — Outrage: ${types.join(', ')} (Feudal Law)">Theirs — Outrage: ${types.join(', ')}</button>`)
    expect(strip(state)).toContain('>Imperial</button>')
    // Under the older rules it provokes none, and none is said.
    expect(strip({ ...state, rulesVersion: 30 })).toContain('>Theirs</button>')
  })

  it("in the Warrior Golem's hint, naming the systems", () => {
    const { state, by, on, at } = fief()
    const hint = (damaged: readonly FigureId[]): string => {
      const cont = ask(by, { type: 'campaign/golem-warrior', faction: by, system: at, label: at, then: { type: 'test/stop' } })
      return html(createElement(Board, { state: { ...state, damaged: [...damaged] }, cont }))
    }
    expect(hint([shipOf(state, at, on)])).toContain(`Warrior Golem — click a system. Outrage in ${at}`)
    expect(hint([shipOf(state, at, by)])).toContain('Warrior Golem — click a system to destroy its damaged ships')
  })

  it('in the Galactic Rifles hint, naming the systems, whoever else is there to fire at', () => {
    const { state, by, on, at } = fief()
    const other = state.factions.find((f) => f !== by && f !== on && harmProvokes(state, by, f, at) === undefined) ?? 'empire'
    const volley = (enemy: ColorId): Action => ({ type: 'rifles/roll', faction: by, from: at, at, enemy, then: { type: 'test/stop' } })
    const hint = (...enemies: ColorId[]): string => html(createElement(Board, { state, cont: ask(by, ...enemies.map(volley)) }))
    expect(hint(on)).toContain(`Galactic Rifles — click a system. Outrage in ${at}`)
    expect(hint(other, on)).toContain(`Galactic Rifles — click a system. Outrage in ${at}`)
    expect(hint(other)).toContain('Galactic Rifles — click an adjacent system to strike')
    // The list of targets there marks the one, and not the other.
    expect([on, other].map((enemy) => volleyProvokes(state, volley(enemy)))).toEqual([true, false])
  })

  it("on Break World's row, while a Lord or a Vassal has a building there", () => {
    const r = load('planet-breaker-break.json')
    const cont = r.continue
    if (cont.kind !== 'ask') throw new Error('not parked on a question')
    const at = hammerToken(r.state)!
    const breaker = cont.faction
    const vassal = r.state.factions.find((f) => f !== breaker)!
    const city = (state: GameState, color: FactionId): FigureId =>
      contentsOf(state.figures, Location.reserve(color)).find((id) => parseFigureId(id).piece === 'City')!
    // The Planet Breaker made Lord of the cluster from a city beside the planet, with a Vassal's on it.
    const beside = r.state.board.systems.find((s) => s !== at && system(s).cluster === system(at).cluster && !system(s).isGate)!
    const seat = city(r.state, breaker)
    let figures = move(r.state.figures, seat, Location.system(beside))
    figures = move(figures, city(r.state, vassal), Location.system(at))
    const state = withCampaignState(
      { ...r.state, figures, rulesVersion: 31 },
      { seats: { ...campaignState(r.state).seats, [system(at).cluster]: seat } },
    )
    const types = breakProvokes(state, breaker)
    expect(types?.length).toBeGreaterThan(0)
    const alt = guildAlt('break')
    expect(altCost(r.state, breaker, alt)).toBe(`instead of a ${alt.on}`)
    expect(altCost(state, breaker, alt)).toBe(`instead of a ${alt.on}, and Feudal Law provokes Outrage: ${types!.join(', ')}`)
  })
})
