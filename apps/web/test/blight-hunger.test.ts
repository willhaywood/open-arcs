/**
 * The Blight Speaker kept for Act III, on the screen (docs/30 PR L4): the pieces on Blight Hunger,
 * Anger's roll on the hint bar and its Crises in the event panel, Harvest on the map, and Blight
 * Panic's agents and words.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { ON_BLIGHT_HUNGER, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  BLIGHT_FURY,
  BLIGHT_HUNGER,
  BLIGHT_PANIC,
  BLIGHT_REAPERS,
  EMPATHS_VISION,
  CourtPile,
  Location,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  gain,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  rng,
  roll,
  slotsOf,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { eatenTokens } from '../src/blight-hunger.js'
import { AskModal } from '../src/components/AskModal.js'
import { Board, angerBar } from '../src/components/Board.js'
import { CardShelf } from '../src/components/CardShelf.js'
import { EventStop } from '../src/components/EventStop.js'
import { FateReaderBody, fateFaces } from '../src/components/FateReader.js'
import { CardPill } from '../src/components/LeaderCardReader.js'
import { stepMarks } from '../src/event-step.js'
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
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const [HIGH, LOW, GATE] = ['2-Arrow', '4-Arrow', '2-Gate'] as const
const noop = (): void => {}

/** Red the Blight Speaker in Act III with both lores and Blight Reapers, and nothing on the map. */
function table(): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  return withCampaignState(
    {
      ...state,
      figures: register(figures, ON_BLIGHT_HUNGER),
      damaged: [],
      act: 3,
      chapter: 2,
      current: 'red',
      lores: { red: [BLIGHT_FURY, BLIGHT_HUNGER] },
      courtCards: place(state.courtCards, [BLIGHT_REAPERS], CourtPile.secured('red')),
    },
    { fates: { ...campaignState(state).fates, red: 'blight-speaker' }, objectives: {}, regents: [], firstRegent: undefined },
  )
}
function put(state: GameState, where: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  expect(ids).toHaveLength(n)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const on = (s: SystemId): string => Location.system(s)
function given(state: GameState, r: Resource): GameState {
  return { ...state, resources: gain(state.resources, slotsOf(state, 'red'), r, ResourceSlot.overflow('red')).tracker }
}
/** A Guild card to red, from wherever it is or isn't. */
const holding = (cards: GameState['courtCards'], id: string): GameState['courtCards'] =>
  cards.at.has(id) ? move(cards, id, CourtPile.secured('red')) : place(cards, [id], CourtPile.secured('red'))
const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const answered = (r: RuleResult, pick: (a: Action) => boolean): RuleResult => applyExternal(r, actions(r).find(pick)!, registry)

/** An alternative action of red's, taken from its action's menu. */
const alternative = (state: GameState, action: string, alt: string): RuleResult =>
  answered(advance(state, { type: 'action/take', faction: 'red', action, then: STOP }, registry), (a) => a['alt'] === alt)

const board = (r: RuleResult): string => renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))
const buttons = (html: string): unknown[] =>
  [...html.matchAll(/<button class="hint-out"[^>]*>(.*?)<\/button>/g)].map(([, text]) => text)

/** Anger with `n` rolled, and ships with Blight in a cluster high on the map and one low on it. */
function angry(n: number, state = table()): RuleResult {
  let ready = state
  for (const s of [HIGH, LOW]) ready = put(put(ready, on(s), 'blights', 'Blight', 2), on(s), 'blue', 'Ship', 1, true)
  for (let seed = 1; seed < 200; seed++) {
    if (roll(rng(seed), 6)[0] === n) return alternative({ ...ready, rng: rng(seed) }, 'Battle', 'anger')
  }
  throw new Error('no such roll')
}

describe('the pieces on Blight Hunger', () => {
  const fed = put(put(put(put(table(), ON_BLIGHT_HUNGER, 'blue', 'Ship', 3), ON_BLIGHT_HUNGER, 'blue', 'City'), ON_BLIGHT_HUNGER, 'empire', 'Ship'), ON_BLIGHT_HUNGER, 'red', 'Starport')

  it('are one token for each kind of each color, with how many', () => {
    expect(eatenTokens(fed).map((t) => [t.label, t.count])).toEqual([
      ['1 red starport', 1],
      ['3 blue ships', 3],
      ['1 blue city', 1],
      ['1 Imperial ship', 1],
    ])
    expect(eatenTokens(table())).toEqual([])
  })

  it('are drawn on its pill, with the number where there are several', () => {
    const onCard = { tokens: eatenTokens(fed), note: 'Pieces on Blight Hunger' }
    const html = renderToStaticMarkup(createElement(CardPill, { id: BLIGHT_HUNGER, kind: 'lore', owner: 'red', onCard }))
    expect(html.match(/pb-card-token/g)).toHaveLength(4)
    expect(html).toContain('<span class="pb-card-count">×3</span>')
    expect(html).toContain('Pieces on Blight Hunger: 1 red starport, 3 blue ships, 1 blue city, 1 Imperial ship')
  })
})

describe('Anger, on the hint bar', () => {
  it('says the roll, marks the systems it would strike and strikes them by a button', () => {
    const r = angry(2)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(stepMarks(r.state, r.continue)).toEqual({ systems: [HIGH], mark: 'ahead' })
    const html = board(r)
    expect(html).toContain('Anger: rolled 2 — a Blight Crisis where marked')
    expect(html).toContain('class="sys-mark ahead"')
    expect(buttons(html)).toEqual(['Strike cluster 2'])
    // Over the top of the map where the systems marked are low on it.
    expect([angerBar(r.continue, null)!.top, angerBar(angry(4).continue, null)!.top]).toEqual([false, true])
  })

  it('has a button for each cluster a Psionic changes it to, and asks which resource only where several would', () => {
    const one = angry(1, given(table(), 'Psionic'))
    expect(buttons(board(one))).toEqual(['Go on', 'Psionic for cluster 2', 'Psionic for cluster 6'])
    expect(angerBar(one.continue, null)!.text).toBe('Anger: rolled 1 — no ship stands with Blight in cluster 1')
    const changed = answered(one, (a) => a['to'] === 2)
    expect(angerBar(changed.continue, null)!.text).toBe('Anger: rolled 1, now 2 — a Blight Crisis where marked')

    const loyal = given(given(table(), 'Fuel'), 'Relic')
    const two = angry(1, { ...loyal, courtCards: holding(loyal.courtCards, 'bc19') })
    expect(angerBar(two.continue, null)!.buttons.map((b) => b.label)).toEqual(['Go on', 'Spend for cluster 2', 'Spend for cluster 6'])
    expect(angerBar(two.continue, 2)).toMatchObject({
      text: 'Anger: cluster 2, spending',
      buttons: [{ label: 'Fuel' }, { label: 'Relic' }, { label: 'Back', to: null }],
    })
  })

  it("has Empath's Vision's reroll as a button of its own", () => {
    const state = table()
    const vision: GameState = {
      ...state,
      lores: { red: [...(state.lores['red'] ?? []), EMPATHS_VISION] },
      declared: [{ ambition: 'Empath', marker: { high: 5, low: 3 } }] as unknown as GameState['declared'],
    }
    const r = angry(2, vision)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(buttons(board(r))).toEqual(['Strike cluster 2', 'Roll again'])
    expect(buttons(board(answered(r, (a) => a.type === 'campaign/anger-reroll')))).not.toContain('Roll again')
  })

  it('leads to the event panel, which says who used it and what Blight Hunger took, with no event dice', () => {
    const hit = answered(angry(2), (a) => a.type === 'campaign/anger-go')
    expect(surfaceFor(hit.continue)).toBe('event')
    // An event of the chapter was rolled before, and its dice are not this roll's.
    const { step } = campaignState(hit.state)
    const state = withCampaignState(hit.state, {
      step,
      lastEvent: { chapter: 2, round: 1, roller: 'blue', outcome: 'crises', cluster: 5, symbol: 'Hex' },
    })
    const html = renderToStaticMarkup(createElement(EventStop, { state, cont: hit.continue }))
    expect(html).toContain(`Blight Crisis in ${HIGH}`)
    expect(html).toContain('1 of 1, by Anger')
    expect(html).toContain('1 piece destroyed here went onto Blight Hunger, and comes back after scoring.')
    expect(html).not.toContain('es-die')
  })
})

describe("Blight Reapers' Harvest", () => {
  const ripe = (s: SystemId): GameState => put(put(table(), on(s), 'red', 'Ship'), on(s), 'blights', 'Blight', 1, true)

  it('is a system to click on the map, and at a gate a resource in a window', () => {
    const r = alternative(ripe(GATE), 'Tax', 'reap')
    expect(surfaceFor(r.continue)).toBe('map')
    const html = board(r)
    expect(html).toContain('Harvest — click a system to destroy a damaged Blight there and gain a resource')
    expect(buttons(html)).toEqual(['Cancel'])
    const gate = answered(r, (a) => a['system'] === GATE)
    expect(surfaceFor(gate.continue)).toBe('modal')
    const modal = renderToStaticMarkup(createElement(AskModal, { state: gate.state, cont: gate.continue }))
    expect(modal).toContain('Blight Reapers')
    for (const name of ['Fuel', 'Material', 'Weapon', 'Relic', 'Psionic']) expect(modal).toContain(name)
  })
})

describe('Blight Panic, on the screen', () => {
  it("asks for its Crisis's agents on the shelf of Court cards", () => {
    let state = put(put(put(table(), on(HIGH), 'red', 'City'), on(HIGH), 'blights', 'Blight', 1), Location.court(1), 'red', 'Agent')
    state = put(state, Location.court(3), 'red', 'Agent')
    let { courtCards } = state
    for (const id of [...contentsOf(courtCards, CourtPile.slot(2))]) courtCards = move(courtCards, id, CourtPile.deck())
    courtCards = place(courtCards, [BLIGHT_PANIC], CourtPile.slot(2))
    const r = advance({ ...state, courtCards }, { type: 'campaign/court-crises', slots: [2], then: STOP }, registry)
    expect(actions(r).map((a) => [a.type, a['slot']])).toEqual([['campaign/panic-return', 1], ['campaign/panic-return', 3]])
    expect(surfaceFor(r.continue)).toBe('shelf')
    const html = renderToStaticMarkup(createElement(CardShelf, { state: r.state, cont: r.continue }))
    expect(html).toContain('Blight Panic')
    expect(html).toContain('return 1 agent from the Court')
    expect(html.match(/title="Return an agent from /g)).toHaveLength(2)
  })

  it('and its When Secured by a cluster on the map, under its own name, as Blight Looms’ copy is', () => {
    const state = put(put(table(), on(HIGH), 'red', 'Ship'), on(HIGH), 'blights', 'Blight', 1, true)
    for (const [card, name] of [[BLIGHT_PANIC, 'Blight Panic'], ['f13-11', 'Blight Looms']] as const) {
      const cont = { kind: 'ask' as const, faction: 'red' as const, actions: [{ type: 'vox/uprising', faction: 'red', cluster: 2, card, then: STOP, label: 'Cluster 2' }], prompt: '' }
      expect(renderToStaticMarkup(createElement(Board, { state, cont }))).toContain(`${name} — click a cluster to destroy the damaged Blight in it`)
    }
  })
})

describe('the Blight Speaker in Act III, to read', () => {
  it('has its objective, Blight Hunger and two grand ambitions as they stand', () => {
    const state = put(put(table(), ON_BLIGHT_HUNGER, 'blue', 'Ship', 2), ON_BLIGHT_HUNGER, 'empire', 'Ship')
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({ act: 3, objective: 'Gorge the Blight with Bodies', left: undefined })
    const faces = fateFaces('blight-speaker', sheet)
    expect(faces.slice(0, 3).map((f) => f.art.replace(/^.*game-assets\//, ''))).toEqual(['f13/f13-12b.webp', 'fate/fate13.webp', 'f13/f13-12a.webp'])
    expect(faces.map((f) => f.label)).toEqual(expect.arrayContaining(['Blight Hunger', 'Blight Fury']))
    const html = renderToStaticMarkup(createElement(FateReaderBody, { fate: 'blight-speaker', sheet, face: BLIGHT_HUNGER, onFace: noop, onClose: noop }))
    expect(html).toContain('No Rival wins Warlord')
    expect(html).toContain('3 pieces on Blight Hunger in chapter 2')
  })
})
