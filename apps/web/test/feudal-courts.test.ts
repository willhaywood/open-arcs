/**
 * The Warden kept for Act III, on the screen (docs/30 PR L8): the Court tokens on the row, in its
 * reader and on the shelf; the token a card is given, in the question's window; the edict Lords
 * Gain Power as one card with its answers under it; Warden's Levy on its pill, in the window its
 * Tax asks in and in the battle; and Feast Day's Seat on the map and its bar in the system's tip.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { FEUDAL_COURTS, LORDS_GAIN_POWER, ON_WARDENS_LEVY, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  FEAST_DAY,
  Location,
  WARDENS_LEVY,
  advance,
  applyExternal,
  contentsOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  startGame,
  system,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AskModal } from '../src/components/AskModal.js'
import { Battle } from '../src/components/Battle.js'
import { Board } from '../src/components/Board.js'
import { CardShelf } from '../src/components/CardShelf.js'
import { CourtPanel } from '../src/components/CourtPanel.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { courtTokenNote, fiefWords, leadWords, leviedTokens } from '../src/feudal-courts.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'
import { systemControl } from '../src/system-control.js'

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
const [SEAT, BESIDE, THIRD, FIELD] = ['2-Arrow', '2-Crescent', '2-Hex', '5-Arrow'] as const

/**
 * Red the Warden in Act III and Lord of cluster 2, with yellow and blue their Vassals there and
 * white a stranger; nothing else on the map, and four Guild cards in the Court.
 */
function table(): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  let next: GameState = { ...state, figures: register(figures, ON_WARDENS_LEVY), damaged: [], act: 3, chapter: 2, current: 'red', lores: {} }
  for (const [i, card] of ['bc01', 'bc02', 'bc07', 'bc09'].entries()) next = row(next, i + 1, card)
  next = put(put(put(put(next, on(SEAT), 'red', 'City'), on(SEAT), 'red', 'Ship', 2), on(BESIDE), 'yellow', 'City'), on(THIRD), 'blue', 'City')
  return withCampaignState(next, {
    fates: { ...campaignState(next).fates, red: 'warden', yellow: 'overlord' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    laws: [FEUDAL_COURTS],
    edicts: [LORDS_GAIN_POWER],
    seats: { 2: contentsOf(next.figures, on(SEAT)).find((id) => id.startsWith('red/City/'))! },
    courts: {},
  })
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
/** The Court token of cluster 2 on a slot. */
const token = (state: GameState, slot = 1): GameState => withCampaignState(state, { courts: { [slot]: 2 } })

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const answered = (r: RuleResult, pick: (a: Action) => boolean): RuleResult => applyExternal(r, actions(r).find(pick)!, registry)
const shelf = (r: RuleResult): string => renderToStaticMarkup(createElement(CardShelf, { state: r.state, cont: r.continue }))
const modal = (r: RuleResult): string => renderToStaticMarkup(createElement(AskModal, { state: r.state, cont: r.continue }))
const map = (r: RuleResult): string => renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))
const plain = (html: string): string => html.replace(/&#x27;/g, "'")
const taking = (state: GameState, faction: FactionId, action: string): RuleResult =>
  run({ ...state, current: faction }, { type: 'action/take', faction, action, then: STOP })

describe('a Court token on the row', () => {
  it('is drawn on its card, whose tip says whom the card is for', () => {
    const html = plain(renderToStaticMarkup(createElement(CourtPanel, { state: token(table()) })))
    expect(html.match(/class="court-token"/g)).toHaveLength(1)
    expect(html).toContain('game-assets/icon/feudal-court-2.webp')
    expect(html).toContain(
      'The Court token of Cluster 2: only red, its Lord, and yellow and blue, its Vassals, may influence or secure this card. ' +
        'It may be Ransacked only for a city destroyed in that cluster.',
    )
    expect(renderToStaticMarkup(createElement(CourtPanel, { state: table() }))).not.toContain('court-token')
  })

  it("names a Fief's players, whatever number of Vassals it has", () => {
    const state = table()
    expect(fiefWords(state, 2)).toBe('red, its Lord, and yellow and blue, its Vassals')
    const gone = (f: FactionId, s: SystemId, from: GameState): GameState => ({
      ...from,
      figures: move(from.figures, contentsOf(from.figures, on(s)).find((id) => id.startsWith(`${f}/City/`))!, Location.reserve(f)),
    })
    expect(fiefWords(gone('blue', THIRD, state), 2)).toBe('red, its Lord, and yellow, its Vassal')
    expect(fiefWords(gone('yellow', BESIDE, gone('blue', THIRD, state)), 2)).toBe('red, its Lord')
  })

  it('keeps the card from a leader who is no Lord or Vassal, in its reader', () => {
    const led = (f: FactionId): GameState => agent(table(), 1, f)
    expect(leadWords(led('white'), 1, 'white')).toBe('white leads and may secure it.')
    expect(leadWords(token(led('yellow')), 1, 'yellow')).toBe('yellow leads and may secure it.')
    expect(leadWords(token(led('white')), 1, 'white')).toBe('white leads, but is neither Lord nor Vassal in Cluster 2, so nobody may secure it.')
    expect(leadWords(token(table()), 1, undefined)).toBe('Tied — nobody may secure this card.')
  })
})

describe('the shelf with a Court token', () => {
  it('draws the token, and tells a Lord what securing returns', () => {
    const r = taking(agent(agent(token(table()), 1, 'red', 2), 1, 'yellow'), 'red', 'Secure')
    expect(surfaceFor(r.continue)).toBe('shelf')
    const html = plain(shelf(r))
    expect(html).toContain('class="shelf-court"')
    expect(html).toContain("as Lord of Cluster 2 returns its Court token and your Vassals' agents, and you keep none of those.")
  })

  it('tells a stranger which card is closed and why, and a Vassal nothing', () => {
    const influences = (f: FactionId): readonly Action[] => actions(taking(token(table()), f, 'Influence'))
    expect(influences('white').map((a) => a['slot'])).not.toContain(1)
    expect(courtTokenNote(token(table()), 'white', influences('white'))).toMatch(
      / has the Court token of Cluster 2, where you are neither Lord nor Vassal, so it is closed to you\.$/,
    )
    expect(influences('yellow').map((a) => a['slot'])).toContain(1)
    expect(courtTokenNote(token(table()), 'yellow', influences('yellow'))).toBe('')
    expect(courtTokenNote(table(), 'white', influences('white'))).toBe('')
  })
})

describe('the Court token a card is given', () => {
  it('is a tile with its art and whom it would keep the card for, or none', () => {
    const r = run(table(), { type: 'action/influence', faction: 'red', slot: 1, then: STOP })
    expect(actions(r).map((a) => a.type)).toEqual(['campaign/court-token', 'campaign/court-token-none'])
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = plain(modal(r))
    expect(html).toContain('Feudal Courts')
    expect(html.match(/am-court/g)).toHaveLength(1)
    expect(html).toContain('game-assets/icon/feudal-court-2.webp')
    expect(html).toContain('For red, its Lord, and yellow and blue, its Vassals')
    expect(html).toMatch(/<button[^>]*class="da-ghost"[^>]*>Place no Court token<\/button>/)
    // The heading names the law, so the question does not again.
    expect(html).not.toContain('Feudal Courts: ')
  })
})

describe('Lords Gain Power', () => {
  const asked = (state: GameState): RuleResult => run(state, { type: 'campaign/lords-gain-power', then: STOP })

  it('is one card with its answers under it, and Do neither as the way out', () => {
    const r = asked(agent(token(table()), 1, 'red'))
    expect(actions(r).map((a) => a.type)).toEqual(['action/influence', 'action/secure', 'campaign/lord-pass'])
    expect(surfaceFor(r.continue)).toBe('shelf')
    const html = plain(shelf(r))
    expect(html).toContain('<span class="da-title">Lords Gain Power</span>')
    expect(html.match(/class="shelf-name"/g)).toHaveLength(1)
    expect([...html.matchAll(/class="am-act"[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(['Influence it', 'Secure it'])
    expect(html).toMatch(/<button[^>]*>Do neither<\/button>/)
    expect(html).not.toContain('Instead')
  })

  it('has only what the Lord may do', () => {
    const html = shelf(asked(token(table())))
    expect([...html.matchAll(/class="am-act"[^>]*>([^<]*)</g)].map((m) => m[1])).toEqual(['Influence it'])
  })

  it('is on the Empire sheet as an edict, with the law Feudal Courts', () => {
    const html = plain(renderToStaticMarkup(createElement(EmpireSheetBody, { state: table(), onArt: noop, onFate: noop })))
    expect(html).toContain('Lords Gain Power')
    expect(html).toContain('Feudal Courts')
  })
})

describe("Warden's Levy", () => {
  const holding = (state: GameState): GameState => ({ ...state, lores: { red: [WARDENS_LEVY] } })

  it("asks whose ship to take in a window, with how many of theirs are on the card", () => {
    const r = answered(taking(holding(table()), 'red', 'Tax'), (a) => a['alt'] === 'levy')
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = plain(modal(r))
    expect(html).toContain("Warden's Levy")
    expect(html.match(/am-levy/g)).toHaveLength(2)
    expect(html).toContain('<b>yellow</b>0 of 1 on the card')
    expect(html).toMatch(/<button[^>]*class="da-ghost"[^>]*>Cancel<\/button>/)
  })

  it('has its ships on its pill, each color once and the damaged apart', () => {
    const state = put(put(put(holding(table()), ON_WARDENS_LEVY, 'yellow', 'Ship', 2), ON_WARDENS_LEVY, 'yellow', 'Ship', 1, true), ON_WARDENS_LEVY, 'blue', 'Ship')
    expect(leviedTokens(state).map((t) => t.label)).toEqual(["2 ships of yellow's", "1 damaged ship of yellow's", "1 ship of blue's"])
    const html = plain(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' })))
    expect(html).toContain("Ships on the Levy, hit first when its holder attacks: 2 ships of yellow's, 1 damaged ship of yellow's, 1 ship of blue's")
    expect(leviedTokens(table())).toEqual([])
  })

  /** Red's attack on white with yellow's ship on the card, damaged if asked, and `faces` rolled. */
  function attack(damaged: boolean, faces: readonly number[]): RuleResult {
    const fleet = put(put(holding(table()), on(FIELD), 'red', 'Ship', 3), on(FIELD), 'white', 'Ship', 3)
    return run(put(fleet, ON_WARDENS_LEVY, 'yellow', 'Ship', 1, damaged), {
      type: 'battle/reroll',
      faction: 'red',
      system: FIELD,
      enemy: 'white',
      pool: { skirmish: 0, assault: faces.length, raid: 0 },
      rolls: faces.map((face) => ({ die: 'Assault', face })),
      indices: [],
      then: STOP,
      used: [],
    })
  }
  const drawn = (r: RuleResult): string =>
    plain(renderToStaticMarkup(createElement(Battle, { state: { ...r.state, lastRoll: undefined }, cont: r.continue })))
  const pieces = (html: string): string[] => [...html.matchAll(/class="da-piece[^"]*"[^>]*title="([^"]+)"/g)].map((m) => m[1]!)

  it('has a row under the force of its holder, whose ships take the self-hits first', () => {
    const r = attack(false, [1, 2, 3, 4, 5])
    const html = drawn(r)
    expect(html).toContain("On Warden's Levy, hit first")
    expect(html).toContain("the ships on Warden's Levy are hit first")
    expect(pieces(html).filter((t) => t.startsWith('Damage '))).toEqual(['Damage yellow Ship'])
    // Damaged, it is on the card still: once in its row, and not as a piece of red's destroyed.
    const again = drawn(answered(r, (a) => a.type === 'battle/hit'))
    expect(pieces(again).filter((t) => t.includes('yellow'))).toHaveLength(1)
    expect(again).not.toMatch(/yellow Ship — destroyed/)
  })

  it('leaves a ship destroyed on it in the force, and no row once it is empty', () => {
    const html = drawn(answered(attack(true, [1, 2, 3, 4, 5]), (a) => a.type === 'battle/hit'))
    expect(html).not.toContain("On Warden's Levy, hit first")
    expect(pieces(html)).toContain('yellow Ship — destroyed')
  })
})

describe('Feast Day', () => {
  it("rings the Rivals' Seat cities to put one in the place of, with Replace none on the bar", () => {
    const state = agent(row(table(), 1, FEAST_DAY), 1, 'blue')
    const r = run({ ...state, current: 'blue' }, { type: 'action/secure', faction: 'blue', slot: 1, then: STOP })
    expect(surfaceFor(r.continue)).toBe('map')
    const html = plain(map(r))
    expect(html).toContain('Feast Day — click a Rival’s Seat city to put yours in its place')
    expect(html).toContain("<title>Replace red's Seat city in 2-Arrow</title>")
    expect(html).toMatch(/<button class="hint-out"[^>]*>Replace none<\/button>/)
  })

  it('is on the tip of a system in a Fief while it is in the Court', () => {
    const state = row(table(), 3, FEAST_DAY)
    expect(systemControl(state, BESIDE).fief).toMatchObject({ lord: 'red', feast: true })
    expect(systemControl(table(), BESIDE).fief).toMatchObject({ feast: false })
    const away = state.board.systems.find((s) => system(s).cluster !== 2)!
    expect(systemControl(state, away).fief).toBeUndefined()
  })
})
