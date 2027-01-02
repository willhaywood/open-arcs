/**
 * The Planet Breaker kept for Act III, on the screen (docs/30 PR L3): Planet-Eater Loose's dice in
 * the event panel, its Crisis in words, and the two grand ambitions and the pieces on Breaking
 * Worlds in the fate reader.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'

import { ON_BREAKING_WORLDS, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  EMPATHS_VISION,
  Location,
  PLANET_EATER_LOOSE,
  PLANET_HAMMER,
  advance,
  applyExternal,
  contentsOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  rng,
  startGame,
} from '@arcs/engine'
import type { ColorId, FactionId, FigureId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { eaterNote } from '../src/components/CardShelf.js'
import { EventStop } from '../src/components/EventStop.js'
import { FateReaderBody, fateFaces } from '../src/components/FateReader.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { CRISIS_RULE } from '../src/event-step.js'
import { fateSheet } from '../src/fates.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const noop = (): void => {}

/** Red at a secure of Planet-Eater Loose in slot 2, with `agents` of theirs on it, in Act III. */
function secured(agents: number, seed: number, vision = false): RuleResult {
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') r = applyExternal(r, r.continue.actions[0]!, registry)
  let { courtCards, figures } = r.state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(2))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = place(courtCards, [PLANET_EATER_LOOSE], CourtPile.slot(2))
  const mine = contentsOf(figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of mine.slice(0, agents)) figures = move(figures, id, Location.court(2))
  const state: GameState = {
    ...r.state,
    courtCards,
    figures,
    act: 3,
    current: 'red',
    rng: rng(seed),
    lores: vision ? { red: [EMPATHS_VISION] } : {},
    declared: vision ? [{ ambition: 'Empath', marker: { high: 5, low: 3 } } as GameState['declared'][number]] : [],
  }
  return advance(state, { type: 'action/secure', faction: 'red', slot: 2, then: { type: 'turn/end', faction: 'red' } }, registry)
}
function hits(r: RuleResult): number {
  const { step } = campaignState(r.state)
  if (step?.kind !== 'subdue') throw new Error('no roll is on show')
  return step.hits
}
function rolling(agents: number, test: (n: number) => boolean, vision = false): RuleResult {
  for (let seed = 1; seed < 300; seed++) {
    const r = secured(agents, seed, vision)
    if (test(hits(r))) return r
  }
  throw new Error('no such roll')
}
const panel = (r: RuleResult): string =>
  renderToStaticMarkup(createElement(EventStop, { state: r.state, cont: r.continue }))

describe("Planet-Eater Loose's dice, in the event panel", () => {
  it('are thrown there, and what they come to waits for them to land', () => {
    const html = panel(rolling(4, (n) => n === 3))
    expect(html.match(/class="die"/g)).toHaveLength(4)
    expect(html).toContain('class="dice-finish"')
    // What they come to, and the buttons.
    expect(html.match(/class="es-(next|foot) waits"/g)).toHaveLength(2)
    expect(html).not.toMatch(/Hit|Blank/)
  })

  it('are in one box with what they come to, which a phone scrolls to clear of the foot', () => {
    const html = panel(rolling(4, (n) => n === 3))
    const from = html.indexOf('<div class="es-fell">')
    expect(html.indexOf('When Secured')).toBeLessThan(from)
    // Nothing between the two closes the box.
    const between = html.slice(from + '<div class="es-fell">'.length, html.indexOf('<p class="es-next'))
    expect(between).toContain('dice-tray')
    let open = 1
    for (const [tag] of between.matchAll(/<\/?div/g)) expect((open += tag === '<div' ? 1 : -1)).toBeGreaterThan(0)
    const css = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8')
    const room = /\.da-modal\.event-stop \{[^}]*overflow-y: auto;[^}]*scroll-padding-bottom: (\d+)px/.exec(css)
    // Its two buttons, one on two lines, and the padding around them.
    expect(Number(room?.[1])).toBeGreaterThanOrEqual(74)
  })

  it('are said in words once they have landed, with what the hits come to', () => {
    vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: q.includes('prefers-reduced-motion') }) })
    const html = panel(rolling(4, (n) => n === 3))
    expect(html).toContain('Planet-Eater Loose')
    expect(html).not.toContain('dice-finish')
    expect(html).not.toContain('waits')
    const words = /role="img" aria-label="([^"]*)"/.exec(html)![1]!.split(', ')
    expect([...words].sort()).toEqual(['Blank', 'Hit', 'Hit', 'Hit'])
    expect(html).toContain('gains 3 Power')
    expect(html).not.toContain('It stays in the Court')
    // The event's own dice are not this roll's.
    expect(html).not.toContain('es-die')

    const short = panel(rolling(4, (n) => n === 1))
    expect(short).toContain('1 hit.')
    expect(short).toContain('It stays in the Court, and the agents on it stay too.')
  })

  it('are told of before the card is secured or ransacked, and not for another card or an influence', () => {
    const { state } = secured(1, 1)
    const at = (type: string, slot: number): string => eaterNote(state, [{ type, faction: 'red', slot }])
    expect(at('action/secure', 2)).toContain('with fewer than 3 hits, it and its agents stay')
    expect(at('action/ransack', 2)).toBe(at('action/secure', 2))
    expect([at('action/secure', 1), at('action/influence', 2)]).toEqual(['', ''])
  })

  it("are answered there, Empath's Vision's reroll too", () => {
    const r = rolling(4, (n) => n === 1, true)
    if (r.continue.kind !== 'ask') throw new Error('nothing is asked')
    expect(r.continue.actions).toHaveLength(2)
    expect(surfaceFor(r.continue)).toBe('event')
    const html = panel(r)
    expect(html).toContain('roll the 3 blank dice again')
    expect(html).toContain('Continue')
  })
})

describe('the Planet Breaker in Act III, to read', () => {
  it("has Planet-Eater Loose's Crisis in words", () => {
    expect(CRISIS_RULE[PLANET_EATER_LOOSE]).toContain('On the same symbol, the rolled planet breaks')
  })

  it('has two grand ambitions as they stand, and no card gained for the act', () => {
    const { state } = secured(1, 1)
    const kept = withCampaignState(
      { ...state, chapter: 1, outraged: { red: ['Fuel'] } },
      { fates: { ...campaignState(state).fates, red: 'planet-breaker' }, objectives: {} },
    )
    const sheet = fateSheet(kept, 'red')!
    expect(sheet).toMatchObject({ act: 3, objective: 'Break the Worlds of the Reach', left: undefined })
    const faces = fateFaces('planet-breaker', sheet)
    expect(faces.slice(0, 3).map((f) => f.art.replace(/^.*game-assets\//, ''))).toEqual(['f11/f11-12b.webp', 'f11/f11-12a.webp', 'fate/fate11.webp'])
    expect(faces.map((f) => f.label)).toContain('Planet Hammer')
    const html = renderToStaticMarkup(createElement(FateReaderBody, { fate: 'planet-breaker', sheet, face: PLANET_HAMMER, onFace: noop, onClose: noop }))
    expect(html).toContain('Every player Outraged, and no Rival first in Warlord')
    expect(html).toContain('no Outrage for yellow, blue and white')
  })

  it('has the pieces on Breaking Worlds by its name, a kind at a time, in either act', () => {
    const { state } = secured(1, 1)
    const of = (color: ColorId, piece: string, n: number): FigureId[] =>
      contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
    const gone = [...of('free', 'Starport', 1), ...of('yellow', 'City', 2), ...of('red', 'City', 1)]
    const table = (act: number, pieces: readonly FigureId[]): GameState => {
      let figures = register(state.figures, ON_BREAKING_WORLDS)
      for (const id of pieces) figures = move(figures, id, ON_BREAKING_WORLDS)
      return withCampaignState({ ...state, act, figures }, { fates: { ...campaignState(state).fates, red: 'planet-breaker' }, objectives: {} })
    }
    // And on the Planet Hammer's pill, whatever the fate of its holder.
    const board = (from: GameState): string => {
      const holding: GameState = { ...from, lores: { ...from.lores, blue: [PLANET_HAMMER] } }
      return renderToStaticMarkup(createElement(PlayerBoards, { state: holding, current: 'red' }))
    }
    const tokens = (from: GameState): (string | undefined)[] =>
      [...board(from).matchAll(/class="pb-card-token[^"]*"[^>]*alt="([^"]*)"/g)].map((m) => m[1])
    expect(tokens(table(3, gone))).toEqual(['1 red city', '2 yellow cities', '1 Free starport'])
    expect(board(table(3, gone))).toContain('Pieces on Breaking Worlds, out of play')
    expect(tokens(table(3, []))).toEqual([])
    expect(tokens(state)).toEqual([])

    const note = (from: GameState): string | undefined =>
      fateFaces('planet-breaker', fateSheet(from, 'red')).find((f) => f.label === 'Breaking Worlds')!.note
    for (const act of [2, 3]) {
      expect(note(table(act, gone))).toBe("the Planet Breaker's own ability. On it: 1 red city, 2 yellow cities, 1 Free starport")
      expect(note(table(act, []))).toBe("the Planet Breaker's own ability")
    }
  })
})
