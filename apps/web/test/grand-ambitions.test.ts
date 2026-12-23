/**
 * The Hegemon kept into Act III on the screen (docs/30 PR L1): grand ambitions on the board, in the
 * reader, at a chapter's end and on the end screen, and what its cards ask.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { FATE_ACTS, bannersInSupply, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  AGAINST_HEGEMONY,
  CardLocation,
  CourtPile,
  Location,
  MIND_MANAGERS,
  VOW_OF_SURVIVAL,
  advance,
  applyExternal,
  contentsOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  replayGame,
  startGame,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildChapterReport } from '../src/chapter-report.js'
import { ActionTray } from '../src/components/ActionTray.js'
import { AskModal } from '../src/components/AskModal.js'
import { Board } from '../src/components/Board.js'
import { GrandAmbitions } from '../src/components/ChapterInterlude.js'
import { FateReaderBody, fateFaces, readInFull } from '../src/components/FateReader.js'
import { ChapterWins } from '../src/components/GameOverScreen.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { shelfParts } from '../src/court-slot.js'
import { fateSheet, progressOf } from '../src/fates.js'
import { viewFor } from '../src/multiplayer/seat.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

// The dialogs are portals, which the server renderer has none of: drawn in place instead.
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }))

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  // The board measures itself in a layout effect, which a server render skips and warns of.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }
const HERE: SystemId = '5-Hex'
const THERE: SystemId = '2-Hex'

/** Red the Hegemon in Act III on their turn, with a Banner planted at each of `at` and nothing else on the map. */
function table(...at: readonly SystemId[]): GameState {
  let r = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = advance(r.state, actions(r)[0]!, registry)
  const { state } = r
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const before = withCampaignState(
    { ...state, figures, act: 2, chapter: 1, current: 'red', declared: [] },
    { fates: { ...campaignState(state).fates, red: 'hegemon' }, objectives: {}, regents: [], firstRegent: undefined },
  )
  const kept = { ...FATE_ACTS.hegemon[2]!.setUp(before, 'red', STOP).state, act: 3 }
  const { state: set } = FATE_ACTS.hegemon[3]!.setUp(kept, 'red', STOP)
  return at.reduce((next, s) => ({ ...next, figures: move(next.figures, bannersInSupply(next, 'red')[0]!, Location.system(s)) }), set)
}

function sent(state: GameState, where: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const captive = (state: GameState, color: ColorId, piece = 'Agent', n = 1, by: FactionId = 'red'): GameState =>
  sent(state, Location.captives(by), color, piece, n)
function holding(state: GameState, who: FactionId, card: string): GameState {
  const pile = CourtPile.secured(who)
  return { ...state, courtCards: state.courtCards.at.has(card) ? move(state.courtCards, card, pile) : place(state.courtCards, [card], pile) }
}
const declaring = (state: GameState, ambition: Ambition): GameState => ({
  ...state,
  declared: [{ ambition, marker: { high: 5, low: 3 }, round: 1 }],
})
const scored = (state: GameState): GameState => registry.get('campaign').perform(state, { type: 'ambition/score' }).state
const taking = (state: GameState, action: string): RuleResult =>
  advance(state, { type: 'action/take', faction: 'red', action, then: STOP }, registry)

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
function on(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${actions(r).map((a) => String(a['label'])).join(' | ')}`)
  return advance(r.state, answer, registry)
}
const alt = (id: string) => (a: Action): boolean => a.type === 'action/guild-alt' && a['alt'] === id
const type = (t: string) => (a: Action): boolean => a.type === t

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()

const ONE = 'No Rival wins Tyrant'
const TWO = "More Banners on the map than the chapter's number"

describe('grand ambitions on the boards', () => {
  it('are the sheet of a fate kept into Act III, which has no marker', () => {
    const sheet = fateSheet(table(HERE), 'red')!
    expect(sheet).toMatchObject({
      objective: 'Form One Body, One Mind',
      left: undefined,
      start: undefined,
      grand: { chapter: 1, one: 2, both: 4, tests: [{ asks: ONE, met: true }, { asks: TWO, met: false }] },
    })
    expect(sheet.grand!.last).toBeUndefined()
    expect(progressOf(sheet)).toBe('1/2 now')
    // Nobody else at the table has any, and nor has the Hegemon of Act II.
    expect(fateSheet(table(HERE), 'blue')!.grand).toBeUndefined()
    expect(fateSheet({ ...table(HERE), act: 2 }, 'red')!.grand).toBeUndefined()
  })

  it('are how many are fulfilled now on the band, and each with why in its hover', () => {
    const html = draw(PlayerBoards, { state: table(HERE), current: 'red' })
    expect(html).toContain('<span class="pb-fband-left">1/2</span>')
    expect(html).toContain(`✓ ${ONE} (no Rival first in Tyrant)`)
    expect(html).toContain(`✗ ${TWO} (1 Banner on the map in chapter 1, which takes 2)`)
    expect(html).toContain('Chapter 1 pays 2 Power for one, and 4 for both')
    expect(draw(PlayerBoards, { state: table(HERE, THERE), current: 'red' })).toContain('<span class="pb-fband-left">2/2</span>')
  })

  it('are for chapter 1 while the act is being set up, before any chapter is dealt', () => {
    expect(fateSheet({ ...table(HERE), chapter: 0 }, 'red')).toEqual(fateSheet(table(HERE), 'red'))
  })

  it('draw at every stop of a real setup, from the Hegemon being kept to the first chapter', () => {
    const save = JSON.parse(readFileSync(new URL('../../../saves/campaigns/happy-hosts-setup.json', import.meta.url), 'utf8'))
    let r = replayGame(save.options, save.journal, registry)
    let drawn = 0
    while (!(r.state.act === 3 && r.state.chapter === 1 && actions(r)[0]!.type.startsWith('turn/'))) {
      const kept = r.state.factions.find((f) => fateSheet(r.state, f)?.grand !== undefined)
      const html = draw(PlayerBoards, { state: r.state, current: r.state.current })
      if (kept !== undefined && r.state.chapter === 0) {
        expect(html).toContain('Chapter 1 pays 2 Power for one, and 4 for both')
        drawn += 1
      }
      r = applyExternal(r, actions(r)[0]!, registry)
    }
    expect(drawn).toBeGreaterThan(0)
  })
})

describe('the fate reader for Act III', () => {
  const read = (props: object): string => plain(draw(FateReaderBody, { fate: 'hegemon', act: 3, face: 'objective', onFace: () => {}, onClose: () => {}, ...props }))

  it("shows its Act III card, Happy Hosts, and below them what it keeps of Act II's", () => {
    expect(readInFull('hegemon', 3)).toBe(true)
    expect(fateFaces('hegemon', undefined, 3).map((f) => [f.label, f.art.replace(/^.*game-assets\//, '')])).toEqual([
      ['Objective', 'f10/f10-11b.webp'],
      ['Fate card', 'fate/fate10.webp'],
      ['Setup', 'f10/f10-11a.webp'],
      ['Happy Hosts', 'f10/f10-12.webp'],
      ['Song of the Banner', 'f10/f10-04.webp'],
      ['Planting Banners', 'f10/f10-02.webp'],
      ['Banners of Hegemony', 'f10/f10-03.webp'],
      ['Mind Managers', 'f10/f10-06.webp'],
    ])
  })

  it('has both grand ambitions, with a mark and why in a game, and what the chapter pays', () => {
    const state = scored(table(HERE))
    const inGame = read({ sheet: fateSheet({ ...state, chapter: 2 }, 'red') })
    expect(inGame).toContain(`✓ ${ONE} Now: no Rival first in Tyrant`)
    expect(inGame).toContain(`✗ ${TWO} Now: 1 Banner on the map in chapter 2, which takes 3`)
    expect(inGame).toContain('Chapter 2 pays 3 Power for one, and 8 for both.')
    expect(inGame).toContain('The last chapter paid 2.')
    // No marker, so nothing of one.
    expect(inGame).not.toContain('to go')
    expect(inGame).not.toContain('The objective marker moves')
    const before = read({})
    expect(before).toContain(`• ${ONE}`)
    expect(before).toContain("Scored for Power at each chapter's end, with the declared ambitions.")
    expect(before).not.toContain('Now:')
  })

  it('has none for a final objective, nor for the Hegemon in Act II', () => {
    expect(read({ fate: 'judge' })).not.toContain('Scored for Power')
    expect(read({ act: 2 })).not.toContain(ONE)
  })
})

describe('the end of a chapter with grand ambitions', () => {
  const before = declaring(captive(table(HERE, THERE), 'red', 'Agent', 1, 'blue'), 'Tyrant')
  const report = buildChapterReport(before, scored(before))

  it('reports what each came to, and what they paid', () => {
    expect(report.grand).toEqual([
      expect.objectContaining({ faction: 'red', fate: 'Hegemon', power: 2, tests: [expect.objectContaining({ met: false }), expect.objectContaining({ met: true })] }),
    ])
    const html = draw(GrandAmbitions, { report })
    expect(html).toContain('grand-ambitions-1.webp')
    expect(plain(html)).toContain(`Hegemon +2 ✗ ${ONE} (blue first in Tyrant) ✓ ${TWO} (2 Banners on the map in chapter 1)`)
  })

  it('has none in another act, or at a table with no fate kept', () => {
    expect(buildChapterReport({ ...before, act: 2 }, scored({ ...before, act: 2 })).grand).toEqual([])
    const plainTable = withCampaignState(before, { fates: { ...campaignState(before).fates, red: 'judge' } })
    expect(buildChapterReport(plainTable, scored(plainTable)).grand).toEqual([])
  })

  it('says which card kept whose Captives', () => {
    const state = declaring(captive(captive(table(HERE), 'yellow', 'Agent', 2), 'white', 'Agent', 2, 'blue'), 'Tyrant')
    const bunker: FigureId = 'blue/Bunker/1'
    const both: GameState = { ...state, figures: place(state.figures, [bunker], Location.system(THERE)), lores: { blue: [VOW_OF_SURVIVAL] } }
    expect(buildChapterReport(both, scored(both)).cleanup).toEqual({
      trophies: false,
      captives: true,
      kept: [{ faction: 'red', n: 1, by: 'Happy Hosts' }, { faction: 'blue', n: 1, by: 'Vow of Survival' }],
    })
  })

  it("is a line of the campaign's last screen, under the chapter's ambitions", () => {
    const wins = (faction: FactionId): string => plain(draw(ChapterWins, { history: { chapters: [report] }, faction, act: 3 }))
    expect(wins('red')).toBe('Chapter I — one grand ambition (+2)')
    expect(wins('blue')).toMatch(/^Chapter I — won Tyrant \(\+\d+\)$/)
    expect(wins('white')).toBe('Never scored an ambition.')
  })
})

describe('what its cards ask', () => {
  const HOTSEAT: SeatView = { kind: 'hotseat' }
  const seat = (faction: FactionId): SeatView => ({ kind: 'seat', faction })
  const modal = (r: RuleResult, view: SeatView = HOTSEAT): string => draw(AskModal, { state: r.state, cont: viewFor(r.continue, view) })
  /** Red with Mind Managers and one of yellow's agents, and two cards in each of their hands. */
  function minding(): GameState {
    const state = captive(holding(table(HERE), 'red', MIND_MANAGERS), 'yellow')
    let { cards } = state
    for (const [who, ids] of [['red', ['Administration-2', 'Administration-3']], ['yellow', ['Aggression-3', 'Mobilization-4']]] as const) {
      for (const id of [...contentsOf(cards, CardLocation.hand(who))]) cards = move(cards, id, CardLocation.deck())
      for (const id of ids) cards = move(cards, id, CardLocation.hand(who))
    }
    return { ...state, cards }
  }

  it("offers Pacify and Manipulate where Secure and Influence are taken: by their card in the tray, or a button beside the Court's cards", () => {
    const secure = taking(sent(sent(table(), Location.system(HERE), 'red', 'Ship', 2), Location.system(HERE), 'blue', 'Ship', 1, true), 'Secure')
    expect(plain(draw(ActionTray, { state: secure.state, cont: secure.continue }))).toContain('Happy Hosts')
    const influence = taking(minding(), 'Influence')
    expect(surfaceFor(influence.continue)).toBe('shelf')
    expect(shelfParts(influence.state, influence.continue).others.map((a) => a['label'])).toEqual([expect.stringContaining('Manipulate')])
  })

  it("asks Manipulate's three questions in a dialog, and shows the hands to nobody else", () => {
    const who = on(taking(minding(), 'Influence'), alt('manipulate'))
    expect(surfaceFor(who.continue)).toBe('modal')
    expect(plain(modal(who))).toContain('Mind Managers')
    const look = on(who, type('campaign/manipulate'))
    const give = on(look, type('campaign/manipulate-take'))
    const hand = contentsOf(who.state.cards, CardLocation.hand('yellow'))
    for (const r of [look, give]) {
      expect(surfaceFor(r.continue)).toBe('modal')
      expect(modal(r, seat('red'))).toContain(hand[0]!)
      const theirs = viewFor(r.continue, seat('yellow'))
      for (const card of [...hand, ...contentsOf(who.state.cards, CardLocation.hand('red'))]) {
        expect(JSON.stringify(theirs.kind === 'ask' ? theirs.actions.map((a) => a['label']) : [])).not.toContain(card)
      }
    }
  })

  it('takes a Banner for Against Hegemony on the map, by a click on its planet', () => {
    let state = sent(table(HERE, THERE), Location.system(HERE), 'red', 'Ship', 2)
    const slot = CourtPile.slot(1)
    let { courtCards } = state
    for (const id of [...contentsOf(courtCards, slot)]) courtCards = move(courtCards, id, CourtPile.deck())
    state = sent({ ...state, courtCards: place(courtCards, [AGAINST_HEGEMONY], slot) }, Location.court(1), 'red', 'Agent')
    const r = advance(state, { type: 'action/secure', faction: 'red', slot: 1, then: STOP }, registry)
    expect(actions(r).map((a) => a.type)).toEqual(['campaign/hegemony-take', 'vox/done'])
    expect(surfaceFor(r.continue)).toBe('map')
    const map = plain(draw(Board, { state: r.state, cont: r.continue }))
    expect(map).toContain('Against Hegemony — click a Banner you control to take it as a Trophy')
    expect(map).toContain('Take no more Banners')
  })

  it('asks Press Gang by the Captive returned, a row to each kind, and Execute by kind', () => {
    const boxed = captive(captive(holding(table(HERE), 'red', 'f10-07'), 'yellow', 'Agent', 2), 'blue', 'Ship')
    const press = on(taking(boxed, 'Build'), alt('pressgang'))
    const html = modal(press)
    expect(plain(html)).toContain('Return a yellow agent')
    expect(plain(html)).toContain('Return a blue ship')
    expect(html.match(/class="am-tile"/g)).toHaveLength(actions(press).length - 1)
    const execute = on(taking(boxed, 'Influence'), alt('execute'))
    expect(surfaceFor(execute.continue)).toBe('strip')
    // With agents alone the tiles are as they were.
    const agents = on(taking(captive(holding(table(HERE), 'red', 'f10-07'), 'yellow'), 'Build'), alt('pressgang'))
    expect(plain(modal(agents))).toContain('Return a captive → gain Fuel')
  })

  it('says how many of the Captives are ships, on the box that counts them', () => {
    const boards = (state: GameState): string => draw(PlayerBoards, { state, current: 'red' })
    expect(boards(captive(captive(table(HERE), 'blue', 'Ship'), 'yellow'))).toContain('Captives — from securing and taxing others, with 1 ship by Happy Hosts')
    expect(boards(captive(table(HERE), 'yellow'))).not.toContain('by Happy Hosts')
  })
})
