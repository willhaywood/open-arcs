/**
 * The Founder kept for Act III, on the screen (docs/30 PR L9): Incite Revolt on the map with what
 * it will destroy, its warning of Feudal Law's Outrage; Mass Call for Armistice on the Empire sheet
 * and over the shelf; and a tie Spirit of Freedom's holder may secure, on the row and in its
 * reader.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import {
  ARMISTICES,
  CALL_FOR_ARMISTICE,
  COMMONWEALTH_AMBITION,
  COMMONWEALTH_MEMBERSHIP,
  FEUDAL_LAW,
  MASS_CALL_FOR_ARMISTICE,
  SEATS_AND_FIEFS,
  UNDER_CALL_FOR_ARMISTICE,
  campaignOptions,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '@arcs/campaign'
import {
  CourtPile,
  FREEDOM_FIGHTERS,
  Location,
  SPIRIT_OF_FREEDOM,
  advance,
  contentsOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../src/components/Board.js'
import { CardShelf } from '../src/components/CardShelf.js'
import { CourtPanel } from '../src/components/CourtPanel.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { readSlot } from '../src/court-slot.js'
import { leadWords } from '../src/feudal-courts.js'
import { revoltHint, revoltWords, spiritNote } from '../src/freedom.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const registry = gameRegistry()
const noop = (): void => {}
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const [HERE, THERE, SEAT] = ['2-Arrow', '5-Arrow', '2-Hex'] as const

/** Red the Founder in Act III, white no Member, a bare map and four Guild cards in the Court. */
function table(): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  let next: GameState = { ...state, figures, damaged: [], act: 3, chapter: 2, current: 'red', lores: {} }
  for (const [i, card] of ['bc01', 'bc02', 'bc07', 'bc09'].entries()) next = row(next, i + 1, card)
  const courtCards = register(place(next.courtCards, [FREEDOM_FIGHTERS], CourtPile.secured('red')), UNDER_CALL_FOR_ARMISTICE, {
    contents: [...ARMISTICES],
  })
  return withCampaignState(
    { ...next, courtCards },
    {
      fates: { ...campaignState(next).fates, red: 'founder', yellow: 'overlord' },
      objectives: {},
      regents: [],
      firstRegent: undefined,
      laws: [COMMONWEALTH_AMBITION, COMMONWEALTH_MEMBERSHIP],
      edicts: [MASS_CALL_FOR_ARMISTICE],
      commonwealth: { members: ['red', 'yellow', 'blue'], marker: undefined },
    },
  )
}
const on = (s: SystemId): string => Location.system(s)
function put(state: GameState, where: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  expect(ids).toHaveLength(n)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}
const agent = (state: GameState, slot: number, color: FactionId, n = 1): GameState => put(state, Location.court(slot), color, 'Agent', n)

const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const plain = (html: string): string => html.replace(/&#x27;/g, "'")
const map = (r: RuleResult): string => plain(renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue })))
const shelf = (r: RuleResult): string => plain(renderToStaticMarkup(createElement(CardShelf, { state: r.state, cont: r.continue })))
const sheet = (state: GameState): string => plain(renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop })))

describe('Incite Revolt', () => {
  const damaged = (state: GameState, s: SystemId): GameState =>
    put(put(put(state, on(s), 'free', 'City'), on(s), 'yellow', 'Ship', 2, true), on(s), 'empire', 'Ship', 1, true)
  const revolt = (state: GameState): RuleResult => run(state, { type: 'action/guild-alt', faction: 'red', alt: 'revolt', then: STOP })

  it('is a system to click on the map, whose hint says what it will destroy, with a Cancel', () => {
    const r = revolt(damaged(table(), HERE))
    expect(surfaceFor(r.continue)).toBe('map')
    const html = map(r)
    expect(html).toContain('Incite Revolt — click 2-Arrow to destroy 2 yellow ships and 1 Imperial ship')
    expect(html).toContain('<title>Incite Revolt at 2-Arrow: destroy 2 yellow ships and 1 Imperial ship</title>')
    expect(html).toMatch(/<button class="hint-out"[^>]*>Cancel<\/button>/)
  })

  it('says it in general where there is more than one, and what each would come to on its tip', () => {
    const state = put(damaged(damaged(table(), HERE), THERE), on(THERE), 'white', 'Ship', 1, true)
    expect(map(revolt(state))).toContain('Incite Revolt — click a system to destroy every damaged ship but yours')
    expect([HERE, THERE].map((s) => revoltWords(state, 'red', s))).toEqual([
      '2 yellow ships and 1 Imperial ship',
      '2 yellow ships, 1 white ship and 1 Imperial ship',
    ])
    expect(revoltWords(state, 'red', SEAT)).toBe('')
  })

  it("says whose ships are spared, as a Member's are under an Armistice", () => {
    const state = put(damaged(table(), HERE), on(HERE), 'white', 'Ship', 1, true)
    const pile = CourtPile.attached(1)
    const under = { ...state, courtCards: move(register(state.courtCards, pile), ARMISTICES[0]!, pile) }
    expect(revoltWords(under, 'red', HERE)).toBe("1 white ship and 1 Imperial ship (yellow's are spared)")
    expect(map(revolt(under))).toContain("click 2-Arrow to destroy 1 white ship and 1 Imperial ship (yellow's are spared)")
  })

  it('puts its hint over the top of the map where the systems are all at its foot', () => {
    const hint = (state: GameState): string => /class="(board-hint[^"]*)"/.exec(map(revolt(state)))![1]!
    expect(hint(damaged(table(), THERE))).toBe('board-hint battle wide top')
    expect(hint(damaged(damaged(table(), HERE), THERE))).toBe('board-hint battle wide')
  })

  it('warns of the Outrage it would provoke under Feudal Law', () => {
    const lord = put(put(put(damaged(table(), HERE), on(SEAT), 'red', 'City'), on(SEAT), 'red', 'Ship', 2), on('2-Crescent'), 'yellow', 'City')
    const seat = contentsOf(lord.figures, on(SEAT)).find((id) => id.startsWith('red/City/'))!
    const fief = withCampaignState(lord, { seats: { 2: seat }, laws: [...campaignState(lord).laws!, SEATS_AND_FIEFS, FEUDAL_LAW] })
    expect(map(revolt(fief))).toContain('to destroy 2 yellow ships and 1 Imperial ship. Outrage in 2-Arrow')
    expect(revoltHint(new Map([[HERE, 'a'], [THERE, 'b']]), [HERE, THERE])).toMatch(/\. Outrage in 2-Arrow, 5-Arrow$/)
  })
})

describe('Mass Call for Armistice', () => {
  it('is on the Empire sheet in place of Call for Armistice', () => {
    const html = sheet(table())
    expect(html).toContain('f02/f02-26.webp')
    expect(html).not.toContain('f02/f02-15.webp')
    expect(html.match(/Mass Call for Armistice/g)?.length).toBeGreaterThan(0)
    const before = sheet(withCampaignState(table(), { edicts: [CALL_FOR_ARMISTICE] }))
    expect(before).toContain('f02/f02-15.webp')
    expect(before).not.toContain('Mass Call for Armistice')
  })

  it("heads the shelf with its name, and says when it is the Founder's turn at it", () => {
    const state = { ...table(), power: { red: 5, yellow: 1, blue: 4, white: 9 } }
    const member = run(state, { type: 'campaign/mass-armistice', then: STOP })
    expect(surfaceFor(member.continue)).toBe('shelf')
    expect(shelf(member)).toContain('<span class="da-title">Mass Call for Armistice</span>')
    const founder = shelf(run(state, { type: 'campaign/founder-armistice', then: STOP }))
    expect(founder).toContain('as Founder, you may attach an Armistice to a Court card')
    expect(founder.match(/Mass Call for Armistice/g)).toHaveLength(1)
  })
})

describe('Spirit of Freedom', () => {
  const holding = (state: GameState): GameState => ({ ...state, lores: { red: [SPIRIT_OF_FREEDOM] } })
  const tied = (state: GameState, other: FactionId): GameState => agent(agent(state, 1, 'red', 2), 1, other, 2)

  it('rings its holder on a tie with a player who is no Member, and nobody on any other', () => {
    expect(readSlot(tied(holding(table()), 'white'), 1).leader).toBe('red')
    expect(readSlot(tied(holding(table()), 'yellow'), 1).leader).toBeUndefined()
    expect(readSlot(tied(table(), 'white'), 1).leader).toBeUndefined()
    const pips = (state: GameState): number =>
      renderToStaticMarkup(createElement(CourtPanel, { state })).match(/court-pip leads/g)?.length ?? 0
    expect([pips(tied(holding(table()), 'white')), pips(tied(table(), 'white'))]).toEqual([1, 0])
  })

  it('is why, in the reader of a card', () => {
    expect(leadWords(tied(holding(table()), 'white'), 1, 'red')).toBe('red is tied for the most agents, and may secure it with Spirit of Freedom.')
    expect(leadWords(agent(holding(table()), 1, 'red'), 1, 'red')).toBe('red leads and may secure it.')
  })

  it('tells its holder on the shelf whom they may be tied with', () => {
    const r = run(holding(table()), { type: 'action/take', faction: 'red', action: 'Influence', then: STOP })
    expect(shelf(r)).toContain('With Spirit of Freedom you may secure a card you are tied on with white.')
    const offered = r.continue.kind === 'ask' ? r.continue.actions : []
    expect(spiritNote(table(), 'red', offered)).toBe('')
    const all = withCampaignState(holding(table()), { commonwealth: { members: SEATS, marker: undefined } })
    expect(spiritNote(all, 'red', offered)).toBe(' Spirit of Freedom has no use now: every Rival is a Member of the Commonwealth.')
  })
})
