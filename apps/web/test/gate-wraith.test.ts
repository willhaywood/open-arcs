/**
 * The Gate Wraith on the screen (docs/30 PR C7): the Passages and the ways out drawn on the map,
 * the gate for the first of them, what launches a Catapult that breaks one, Passage Storms on the
 * Court and its moves, the center by its name, its hover, and the fate's own panel.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { DEAD_LIVE, FATE_ACTS, campaignOptions, campaignState, fatesForSeats, gainFlagship, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  EMPATHS_VISION,
  Location,
  PASSAGE_STORMS,
  RULES_VERSION,
  TWISTED_PASSAGE,
  advance,
  contentsOf,
  courtSlots,
  move,
  parseFigureId,
  register,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../src/components/Board.js'
import { CardShelf } from '../src/components/CardShelf.js'
import { attachedNote } from '../src/components/CourtPanel.js'
import { fateSheet } from '../src/fates.js'
import { named, namedAsk, showNames, systemName } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'
import { systemControl } from '../src/system-control.js'

beforeEach(() => void vi.stubGlobal('document', { body: {} }))
afterEach(() => {
  vi.unstubAllGlobals()
  showNames(null)
})

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }

/** Red the Gate Wraith in Act III on their turn, before the setup, with nothing on the map. */
function table(): GameState {
  const { state } = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  return withCampaignState(
    { ...state, figures, damaged: [], act: 3, chapter: 1, current: 'red', declared: [] },
    { fates: { ...campaignState(state).fates, red: 'gate-wraith' }, objectives: {}, regents: [], firstRegent: undefined },
  )
}
const setUp = (state = table()): RuleResult => FATE_ACTS['gate-wraith'][3]!.setUp(state, 'red', STOP)

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
function on(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${actions(r).map((a) => String(a['label'])).join(' | ')}`)
  return advance(r.state, answer, registry)
}
const showing = (state: GameState, exit: 'Arrow' | 'Crescent' | 'Hex'): GameState =>
  withCampaignState(state, { passages: { ...campaignState(state).passages!, exit } })
const broken = (gate = '4-Gate', exit: 'Arrow' | 'Crescent' | 'Hex' = 'Arrow'): GameState =>
  showing(on(setUp(), (a) => a['system'] === gate).state, exit)

function sent(state: GameState, at: string, color: ColorId, piece: string, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  expect(ids).toHaveLength(n)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, at)
  return { ...state, figures }
}
const put = (state: GameState, s: SystemId, color: ColorId, piece: string, n = 1): GameState => sent(state, Location.system(s), color, piece, n)

const drawn = (component: unknown, state: GameState, cont: Continue): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { state, cont }))
const draw = (component: unknown, r: RuleResult): string => drawn(component, r.state, namedAsk(r.continue))
const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'")
/** The hint bar: its words, then its buttons. */
function hint(r: RuleResult): [text: string, buttons: string[]] {
  const [, inside] = /<div class="board-hint[^"]*"[^>]*>(.*?)<\/div>/.exec(draw(Board, r))!
  return [
    plain(inside!.split('<button')[0]!),
    [...inside!.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, label]) => plain(label!)),
  ]
}
const titles = (r: RuleResult): string[] => [...draw(Board, r).matchAll(/<title>(.*?)<\/title>/g)].map(([, t]) => plain(t!))

const quiet: Continue = { kind: 'ask', faction: 'red', actions: [{ ...STOP, label: 'Go on' }] }
const layers = (state: GameState): string[] => [...drawn(Board, state, quiet).matchAll(/(map-(?:twisted|broken)[a-z0-9-]*)\.webp/g)].map(([, name]) => name!)
const arrows = (state: GameState): string[] => [...drawn(Board, state, quiet).matchAll(/class="passage-exit" data-system="([^"]+)"/g)].map(([, s]) => s!)

describe('the Passages on the map', () => {
  it("are the board's own overlays, by the event die, with an arrow out where no overlay has one", () => {
    expect([layers(table()), arrows(table())]).toEqual([[], []])
    const one = broken()
    expect(layers(one)).toEqual(['map-twisted-passage', 'map-broken-gate-4-arrow'])
    expect(arrows(one)).toEqual(['1-Arrow', '2-Arrow', '3-Arrow', '5-Arrow', '6-Arrow'])
    const hex = showing(one, 'Hex')
    expect(layers(hex)).toEqual(['map-twisted-passage', 'map-broken-gate-4-hex'])
    expect(arrows(hex)).toEqual(['1-Hex', '2-Hex', '3-Hex', '5-Hex', '6-Hex'])
  })

  it('start with a gate to click, on the map', () => {
    const r = setUp()
    expect(surfaceFor(r.continue)).toBe('map')
    expect(hint(r)).toEqual(['Placing Passages — click a gate to break it', []])
    expect(titles(r)).toContain('Place a Passage on 4-Gate')
  })
})

describe('what launches a Catapult that breaks a gate', () => {
  const ready = (cluster: number): GameState => {
    const at = `${cluster}-Arrow`
    return put(put(put(broken('4-Gate'), at, 'red', 'Starport'), at, 'red', 'Ship', 3), at, 'yellow', 'Starport')
  }
  const going = (state: GameState, cluster: number): RuleResult =>
    advance(state, { type: 'action/move-ships', faction: 'red', from: `${cluster}-Arrow`, to: `${cluster}-Gate`, count: 1, then: STOP }, registry)

  it('is asked on the hint bar, a button for each, and one to break nothing', () => {
    const r = going(ready(1), 1)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(hint(r)).toEqual([
      'red. Breaking Gates — break 1-Gate? Your ships stop in the Twisted Passage',
      ['Lose your starport', "Lose yellow's starport", 'Only move there', 'Cancel'],
    ])
    showNames({ factions: SEATS, names: { yellow: 'Alex' } })
    expect(hint(r)[1]).toContain("Lose Alex's starport")
  })

  it('names the Slipstream Drive', () => {
    const base = put(broken(), '1-Arrow', 'red', 'Ship')
    const gained = gainFlagship(base, 'red', { slipstream: 'Starport' }, STOP)
    const at = gained.continue.kind === 'ask' ? on(gained, (a) => a['system'] === '1-Arrow').state : gained.state
    const drive = at.hooks.preludeExtras!(at, 'red', STOP)!.find((a) => a.type === 'campaign/slipstream')!
    const where = on(advance(at, drive, registry), (a) => a['to'] === '1-Gate')
    const r = on(where, (a) => a.type === 'campaign/slipstream-go')
    expect(hint(r)[1]).toEqual(['Lose the Slipstream Drive', 'Cancel'])
  })
})

describe("Empath's Vision after a move out of the Twisted Passage", () => {
  it('is asked on the hint bar, which says where the Passage leads now, with the exits on the map', () => {
    const base = put(broken(), TWISTED_PASSAGE, 'yellow', 'Ship')
    const state: GameState = {
      ...base,
      rulesVersion: RULES_VERSION,
      current: 'yellow',
      lores: { yellow: [EMPATHS_VISION] },
      declared: [{ ambition: 'Empath', marker: { high: 5, low: 3 }, by: 'blue' }] as unknown as GameState['declared'],
    }
    const r = advance(state, { type: 'action/move-ships', faction: 'yellow', from: TWISTED_PASSAGE, to: '2-Arrow', count: 1, then: STOP }, registry)
    const exit = campaignState(r.state).passages!.exit
    expect(surfaceFor(r.continue)).toBe('map')
    expect(hint(r)).toEqual([
      `yellow. Empath's Vision — the Twisted Passage leads to ${exit} planets now`,
      ['Roll again', `Keep ${exit}`],
    ])
    expect(draw(Board, r)).toContain('class="passages"')
    showNames({ factions: SEATS, names: { yellow: 'Alex' } })
    expect(hint(r)[0]).toMatch(/^Alex\. Empath's Vision/)
  })
})

describe('Passage Storms', () => {
  it('is attached to a card on the shelf, and says what it does there', () => {
    const base = broken()
    const [slot] = courtSlots(4).filter((n) => n !== 0)
    const secure = { type: 'action/secure', faction: 'red', slot, then: STOP }
    const card = contentsOf(base.courtCards, CourtPile.slot(slot!))[0]!
    // A card with nothing of its own to ask as it is secured.
    let { courtCards } = base
    if (card !== 'bc02') courtCards = move(move(courtCards, card, CourtPile.discard()), 'bc02', CourtPile.slot(slot!))
    const r = advance(sent({ ...base, courtCards }, Location.court(slot!), 'red', 'Agent'), secure, registry)
    expect(actions(r)[0]!.type).toBe('campaign/storms-attach')
    expect(surfaceFor(r.continue)).toBe('shelf')
    const shelf = draw(CardShelf, r)
    expect(plain(shelf)).toContain('Passage Storms is attached to the card you choose.')
    expect(shelf).toContain('title="Attach Passage Storms to')
    expect(attachedNote(PASSAGE_STORMS, 'Passage Storms')).toContain('it stays in the Court')
  })

  it("asks for its moves on the map, with Done moving on the hint bar", () => {
    const state = put(broken(), TWISTED_PASSAGE, 'red', 'Ship', 2)
    const r = advance(state, { type: 'campaign/storms', faction: 'red', then: STOP }, registry)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(hint(r)).toEqual(['Passage Storms — click the center to move from it', ['Done moving']])
    expect(titles(r)).toContain('Move from the Twisted Passage')
  })
})

describe('the center of the map', () => {
  it('goes by its name wherever text is drawn, and nothing else changes', () => {
    expect([systemName(TWISTED_PASSAGE), systemName('4-Gate')]).toEqual(['the Twisted Passage', '4-Gate'])
    expect(named('red moved 2 ships from 7-Gate to 1-Hex')).toBe('red moved 2 ships from the Twisted Passage to 1-Hex')
    showNames({ factions: SEATS, names: { red: 'Alex' } })
    expect(named('red moved 2 ships from 7-Gate to 1-Hex')).toBe('Alex moved 2 ships from the Twisted Passage to 1-Hex')
    showNames(null)
    const ask: Continue = { kind: 'ask', faction: 'red', prompt: 'Move', actions: [{ ...STOP, label: 'Move to 7-Gate', to: TWISTED_PASSAGE }] }
    expect(namedAsk(ask)).toEqual({ ...ask, actions: [{ ...STOP, label: 'Move to the Twisted Passage', to: TWISTED_PASSAGE }] })
    // A question that does not name it is left as it is.
    expect(namedAsk(quiet)).toBe(quiet)
  })

  it('has a hover with where it leads and who has ships on The Dead Live', () => {
    const state = sent(sent(put(broken('4-Gate', 'Hex'), TWISTED_PASSAGE, 'red', 'Ship'), DEAD_LIVE, 'blue', 'Ship', 2), DEAD_LIVE, 'red', 'Ship')
    const imperial = sent(state, DEAD_LIVE, 'empire', 'Ship')
    expect(systemControl(imperial, TWISTED_PASSAGE)).toMatchObject({
      controller: 'red',
      passage: { exit: 'Hex', dead: [{ color: 'red', count: 1 }, { color: 'blue', count: 2 }, { color: 'empire', count: 1 }] },
    })
    expect(systemControl(state, '4-Hex').passage).toBeUndefined()
  })
})

describe("the Gate Wraith's panel", () => {
  it('reads the objective, and what the chapter would be worth now', () => {
    const state = put(broken(), TWISTED_PASSAGE, 'red', 'Ship')
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({ act: 3, left: 18, start: 18 })
    expect(sheet.cards).toEqual([expect.objectContaining({ name: 'Catapult Overdrive', holder: 'red' })])
    expect(sheet.now).toBe(
      "As things stand, 1 at the chapter's end: controlling the Twisted Passage, with 1 Passage on the map. And 1 more for each ambition they win",
    )
    expect(fateSheet(broken(), 'red')!.now).toBe("As things stand, nothing at the chapter's end. And 1 more for each ambition they win")
  })
})
