/**
 * The Magnate kept into Act III on the screen (docs/30 PR L11): the Economy card by the map and on
 * the Empire sheet, whom Closed Economy keeps from taxing a city in the hover, the Monopolies to
 * choose from after a scoring, the chapter's report that waits for it, a scrapped Monopoly, and
 * Extortion's steal.
 *
 * Each is the rules' own state or question, rendered to markup with no browser.
 */

import { FATE_ACTS, campaignOptions, campaignRegistry, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  EXTORTION,
  Location,
  PROSPECTORS,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ScoringWatch, scoringOpen } from '../src/chapter-report.js'
import { AmbitionTrack, monopolyTip } from '../src/components/AmbitionTrack.js'
import { AskModal } from '../src/components/AskModal.js'
import { Board } from '../src/components/Board.js'
import { EconomyPanel, economyNote } from '../src/components/Economy.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { SystemFacts } from '../src/components/SystemTip.js'
import { systemControl } from '../src/system-control.js'

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  // The board measures itself in a layout effect, which a server render skips and warns of.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const registry = campaignRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])

/** Yellow the Magnate in Act III, a Regent with red or an Outlaw, the map and the boards bare. */
function table(regents: FactionId[] = ['red', 'yellow'], setUp = true): GameState {
  const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'magnate' }) }))
  let r = startGame(options, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const before = withCampaignState(
    { ...r.state, figures, resources, courtCards, damaged: [], act: 3, chapter: 1, declared: [], lores: {}, initiativeOrder: SEATS, current: 'red' },
    {
      // The others have fates with no grand ambitions, whose Power would be beside the tested.
      fates: { red: 'overlord', yellow: 'magnate', blue: 'guardian', white: 'judge' },
      objectives: {},
      regents,
      firstRegent: undefined,
      council: 'decided',
      monopolies: {},
    },
  )
  return setUp ? FATE_ACTS.magnate[3]!.setUp(before, 'yellow', STOP).state : before
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId): GameState {
  const id = contentsOf(state.figures, Location.reserve(color)).find((f) => parseFigureId(f).piece === piece)!
  return { ...state, figures: move(state.figures, id, Location.system(s)) }
}
function having(state: GameState, f: FactionId, slot: number, r: Resource): GameState {
  return { ...state, resources: move(state.resources, supplyOf(state.resources, r)[0]!, ResourceSlot.citySlot(f, slot)) }
}
const holds = (state: GameState, monopolies: Partial<Record<Resource, FactionId>>): GameState => withCampaignState(state, { monopolies })
const planet = (state: GameState, r: Resource): SystemId => state.board.systems.find((s) => !systemInfo(s).isGate && systemInfo(s).resource === r)!
const asking = (state: GameState): RuleResult => ({ state, continue: { kind: 'ask', faction: 'red', actions: [] } })
const score = (state: GameState): RuleResult => advance(state, { type: 'ambition/score' }, registry)

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
const noop = (): void => {}

describe('the Economy card', () => {
  it('is by the map with the side that is up, and what it does', () => {
    expect(economyNote(table(undefined, false))).toBeUndefined()
    expect(draw(EconomyPanel, { state: table(undefined, false) })).toBe('')
    const closed = draw(EconomyPanel, { state: table() })
    expect(closed).toContain('Closed Economy')
    expect(economyNote(table())).toMatch(/^The Magnate is a Regent, so any other Regent .* only with the Monopoly of its type\.$/)
    const open = draw(EconomyPanel, { state: table(['red']) })
    expect(open).toContain('Open Economy')
    expect(open).not.toContain('Closed Economy')
    expect(economyNote(table(['red']))).toMatch(/^The Magnate is an Outlaw, so every player may tax their own cities more than once a turn/)
    expect(draw(AmbitionTrack, { state: table(), onEmpire: noop })).toContain('Closed Economy')
    expect(draw(AmbitionTrack, { state: table(undefined, false), onEmpire: noop })).not.toContain('Closed Economy')
  })

  it('is with the laws on the Empire sheet', () => {
    expect(draw(EmpireSheetBody, { state: table(), onArt: noop, onFate: noop })).toContain('f03/f03-27.webp')
    expect(draw(EmpireSheetBody, { state: table(undefined, false), onArt: noop, onFate: noop })).not.toContain('f03/f03-27.webp')
  })
})

describe("the map's hover", () => {
  it('names whom Closed Economy keeps from a city, and nobody by its other side', () => {
    const at = (state: GameState): GameState => put(put(state, 'red', 'City', planet(state, 'Fuel')), 'empire', 'Ship', planet(state, 'Fuel'))
    const state = at(table())
    const s = planet(state, 'Fuel')
    expect(systemControl(state, s).untaxed).toEqual(['red'])
    expect(plain(draw(SystemFacts, { state, system: s }))).toContain('Closed Economy: no Tax')
    expect(systemControl(holds(state, { Fuel: 'red' }), s).untaxed).toBeUndefined()
    expect(systemControl(at(table(['red'])), s).untaxed).toBeUndefined()
    // With no city there is nothing to tax.
    const bare = put(table(), 'empire', 'Ship', s)
    expect(systemControl(bare, s).untaxed).toBeUndefined()
    expect(draw(SystemFacts, { state: bare, system: s })).not.toContain('no Tax')
  })
})

describe('the Monopoly to scrap', () => {
  const two = (): GameState => having(holds(table(), { Fuel: 'yellow', Relic: 'yellow' }), 'yellow', 0, 'Fuel')

  it('is chosen among the cards, each with what goes with it', () => {
    const r = score(two())
    const html = draw(AskModal, { state: r.state, cont: r.continue })
    expect(plain(html)).toContain('After scoring')
    expect(html.match(/class="am-act"[^>]*>Scrap it</g)).toHaveLength(2)
    for (const card of ['f03-14', 'f03-15']) expect(html).toContain(`f03/${card}.webp`)
    expect(plain(html)).toContain('And 5 Fuel: 1 from your slots, 4 from the Fuel Monopoly')
    expect(plain(html)).toContain('And 5 Relic: 5 from the Relic Monopoly')
  })

  it("holds the chapter's report until it is chosen", () => {
    const watch = new ScoringWatch()
    const before = asking(two())
    const asked = score(before.state)
    expect([scoringOpen(before), scoringOpen(asked)]).toEqual([false, true])
    expect(watch.step(before, asked)).toBeNull()
    const done = applyExternal(asked, actions(asked)[0]!, registry)
    const told = watch.step(asked, done)!
    expect(told.report.chapter).toBe(1)
    expect(told.report.grand.map(({ fate, power, tests }) => [fate, power, tests.map((t) => t.met)])).toEqual([['Magnate', 4, [true, true]]])
    // With one there is no question, and it is told at the scoring.
    const one = asking(holds(table(), { Fuel: 'yellow' }))
    expect(new ScoringWatch().step(one, score(one.state))?.report.grand[0]?.power).toBe(2)
  })

  it('is said to be out of the game by the ambition track once scrapped', () => {
    const { state } = score(holds(table(), { Fuel: 'yellow' }))
    expect(monopolyTip(state, 'Fuel')).toMatch(/^The Fuel Monopoly is scrapped, so nobody can have it\./)
    expect(monopolyTip(state, 'Relic')).not.toContain('scrapped')
  })
})

describe('its cards on the screen', () => {
  const dealt = (state: GameState, card: string, to: string): GameState => {
    let { courtCards } = state
    if (to !== CourtPile.secured('yellow')) for (const id of [...contentsOf(courtCards, to)]) courtCards = move(courtCards, id, CourtPile.deck())
    return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, to) : place(courtCards, [card], to) }
  }

  it("draws what Extortion may steal as tiles, with whose each is", () => {
    const state = having(having(dealt(table(), EXTORTION, CourtPile.slot(1)), 'yellow', 0, 'Fuel'), 'blue', 0, 'Relic')
    const agent = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Agent')!
    const ready = { ...state, figures: move(state.figures, agent, Location.court(1)) }
    const r = advance(ready, { type: 'action/secure', faction: 'red', slot: 1, then: STOP }, registry)
    const html = draw(AskModal, { state: r.state, cont: r.continue })
    expect(plain(html)).toContain('Extortion')
    expect(actions(r).map((a) => a['label'])).toEqual(['Steal Fuel from yellow', 'Steal Relic from blue'])
    expect(html.match(/class="am-tile[" ]/g)).toHaveLength(2)
  })

  it('offers a Prospectors city on the map, with no piece near', () => {
    const state = dealt(table(), PROSPECTORS, CourtPile.secured('yellow'))
    const r = advance({ ...state, current: 'yellow' }, { type: 'action/take', faction: 'yellow', action: 'Build', then: STOP }, registry)
    const html = draw(Board, { state: r.state, cont: r.continue })
    expect(html).toContain(`Build City in ${planet(state, 'Fuel')}`)
  })
})
