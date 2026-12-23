/**
 * The Conspirator on the screen (docs/30 PR C8): the Conspiracies in the ambition boxes and who may
 * see their colors, the secret choice of one and its cover, the Guild card that refills the Court, a
 * Rival's guess, the chapter's reveal, and an objective that goes back.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { FATE_ACTS, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { CourtPile, Location, advance, contentsOf, move, parseFigureId, place, recordRulesVersion, startGame } from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildChapterReport } from '../src/chapter-report.js'
import { AmbitionTrack, closedAmbitions, plotX } from '../src/components/AmbitionTrack.js'
import { AskModal } from '../src/components/AskModal.js'
import { Board } from '../src/components/Board.js'
import { ConspiracyRow } from '../src/components/ChapterInterlude.js'
import { conspiracyTip, seesConspiracies } from '../src/components/Conspiracy.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { SecretCover } from '../src/components/SecretCover.js'
import { fateSheet, objectiveMoves } from '../src/fates.js'
import { viewFor } from '../src/multiplayer/seat.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

// The dialogs are portals, which the server renderer has none of: drawn in place instead.
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }))

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  // The track measures itself in a layout effect, which a server render skips and warns of.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }

const HOTSEAT: SeatView = { kind: 'hotseat' }
const WATCHING: SeatView = { kind: 'spectator' }
const seat = (faction: FactionId): SeatView => ({ kind: 'seat', faction })
/** Every screen but the Conspirator's own in a joined game. */
const OTHERS: readonly SeatView[] = [seat('yellow'), seat('blue'), seat('white'), WATCHING, HOTSEAT]

/**
 * Red the Conspirator in Act III on their turn, set up, with a row of Guild cards that do nothing as
 * they are secured, and `tokens` face down.
 */
function table(...tokens: readonly (readonly [Ambition, FactionId])[]): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  let { courtCards } = state
  for (const [n, card] of [[1, 'f06-05'], [2, 'f06-06'], [3, 'f06-09']] as const) {
    for (const id of [...contentsOf(courtCards, CourtPile.slot(n))]) courtCards = move(courtCards, id, CourtPile.deck())
    courtCards = place(courtCards, [card], CourtPile.slot(n))
  }
  const before = withCampaignState(
    { ...state, courtCards, act: 3, chapter: 1, current: 'red', declared: [], ambitionable: [{ high: 5, low: 3 }] },
    { fates: { ...campaignState(state).fates, red: 'conspirator' }, objectives: {}, regents: [], firstRegent: undefined },
  )
  const after = FATE_ACTS.conspirator[3]!.setUp(before, 'red', STOP).state
  const held = campaignState(after).conspiracies!
  const supply = [...held.supply]
  for (const [, color] of tokens) supply.splice(supply.indexOf(color), 1)
  return withCampaignState(after, {
    conspiracies: { ...held, supply, placed: tokens.map(([ambition, color]) => ({ ambition, color, ruledOut: [] })) },
  })
}
const declaring = (state: GameState, ambition: Ambition): GameState => ({
  ...state,
  declared: [{ ambition, marker: { high: 5, low: 3 }, round: 1 }],
})
/** A wrong guess of `color` for each token, as everyone has seen. */
const guessed = (state: GameState, color: FactionId): GameState => {
  const held = campaignState(state).conspiracies!
  return withCampaignState(state, { conspiracies: { ...held, placed: held.placed.map((c) => ({ ...c, ruledOut: [color] })) } })
}

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
function on(r: RuleResult, type: string, more: Partial<Action> = {}): RuleResult {
  const answer = actions(r).find((a) => a.type === type && Object.entries(more).every(([k, v]) => a[k] === v))
  if (answer === undefined) throw new Error(`not offered, among: ${actions(r).map((a) => String(a['label'])).join(' | ')}`)
  return advance(r.state, answer, registry)
}
const declares = (state: GameState): RuleResult =>
  advance(state, { type: 'vox/populist', faction: 'red', ambition: 'Keeper', card: 'cc11', then: STOP }, registry)
/** A secure of the card in slot 1, with an agent of red's on it. */
function secures(state: GameState, who: FactionId): RuleResult {
  const agent = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Agent')!
  const figures = move(state.figures, agent, Location.court(1))
  return advance({ ...state, figures, current: who }, { type: 'action/secure', faction: who, slot: 1, then: STOP }, registry)
}

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
/** The tokens drawn, by the letter of the color side, or "back". */
const tokens = (html: string): string[] => [...html.matchAll(/conspiracy(?:-(\w))?\.webp/g)].map((m) => m[1] ?? 'back')
/** What the screen of `view` draws of a question. */
const modal = (r: RuleResult, view: SeatView): string => draw(AskModal, { state: r.state, cont: viewFor(r.continue, view) })

describe('the Conspiracies on the ambition track', () => {
  const state = guessed(declaring(table(['Tycoon', 'blue'], ['Tycoon', 'red'], ['Keeper', 'white']), 'Tycoon'), 'yellow')
  const track = (view?: SeatView): string => draw(AmbitionTrack, { state, view })

  it("show their colors to the Conspirator's own seat in a joined game, and to no other screen", () => {
    expect(tokens(track(seat('red')))).toEqual(['b', 'r', 'w'])
    expect(track(seat('red'))).toContain('It names blue, and only you see that.')
    for (const view of [...OTHERS, undefined]) {
      expect(seesConspiracies(state, view)).toBe(false)
      expect(tokens(track(view))).toEqual(['back', 'back', 'back'])
      const told = [...track(view).matchAll(/class="amb-conspiracy"[^>]*data-tip="([^"]*)"/g)].map((m) => m[1]!)
      expect(told).toHaveLength(3)
      // All that is said of a color is what a Rival guessed and was told.
      for (const tip of told) expect(tip.match(/\b(red|yellow|blue|white)\b/g)).toEqual(['red', 'yellow'])
    }
  })

  it('say what each is worth, by whether its ambition will be scored', () => {
    const [tycoon, , keeper] = campaignState(state).conspiracies!.placed
    expect(conspiracyTip(state, tycoon!, false)).toBe(
      "A Conspiracy of red's, face down: it names a player color. Tycoon will be scored, and the token then revealed. " +
        'It is worth 1 if that player is first or tied for first, and 1 back if not. It was guessed not to be yellow.',
    )
    expect(conspiracyTip(state, keeper!, false)).toContain(
      "Keeper has no marker. While that is so, the token stays face down and is worth 1 at each chapter's end.",
    )
  })

  it('stay inside their box, however many it has', () => {
    for (let n = 1; n <= 8; n++) {
      const at = Array.from({ length: n }, (_, i) => Number.parseFloat(plotX(i, n)))
      expect(at[0]).toBe(11)
      expect(at.at(-1)).toBeLessThanOrEqual(89)
    }
    expect([plotX(0, 2), plotX(1, 2), plotX(7, 8)]).toEqual(['11%', '25%', '89%'])
  })
})

describe('the choice of a Conspiracy', () => {
  const ask = declares(table(['Tycoon', 'blue'], ['Tycoon', 'blue'], ['Empath', 'red']))

  it("is a window on the Conspirator's screen alone, with the tokens left and those placed", () => {
    expect(surfaceFor(ask.continue)).toBe('modal')
    for (const view of [seat('red'), HOTSEAT]) {
      const html = modal(ask, view)
      expect(tokens(html)).toEqual(['r', 'y', 'w', 'b', 'b', 'r'])
      expect(plain(html)).toBe(
        'Conspiracies red — choose in secret the token to put face down on Keeper red 1 left yellow 2 left white 2 left Face down now: Tycoon Tycoon Empath',
      )
    }
    for (const view of [seat('yellow'), seat('blue'), WATCHING]) expect(tokens(modal(ask, view))).toEqual([])
    expect(plain(modal(declares(table()), seat('red')))).toContain('You have none face down yet.')
  })

  it('is under a cover on one screen, which names the ambition and no color but theirs', () => {
    const cover = draw(SecretCover, { cont: ask.continue, view: HOTSEAT })
    expect(cover).toContain('secret-cover opaque')
    expect(plain(cover)).toBe(
      'Conspiracies Pass the screen to red . They choose, in secret, the Conspiracy to put face down on Keeper. Everyone else looks away. I am red: show the tokens',
    )
    expect(tokens(cover)).toEqual([])
    for (const view of [seat('red'), seat('yellow'), WATCHING]) expect(draw(SecretCover, { cont: ask.continue, view })).toBe('')
  })
})

describe("the Conspirator's refill of the Court", () => {
  const ask = secures(declaring(table(), 'Tycoon'), 'red')

  it('is the Guild cards that may go, or the deck', () => {
    expect(surfaceFor(ask.continue)).toBe('modal')
    const html = modal(ask, HOTSEAT)
    expect(html).toContain('f23/f23-02.webp')
    expect(html).toContain('f06/f06-05.webp')
    expect(html.match(/Refill the Court with it/g)).toHaveLength(2)
    expect(html).toMatch(/<button class="da-ghost">Draw from the Court deck<\/button>/)
  })

  it('and then the rows with no marker, on the track', () => {
    const boxes = on(ask, 'campaign/conspirator-card', { card: 'f06-05' })
    expect(surfaceFor(boxes.continue)).toBe('ambitions')
    expect(closedAmbitions(boxes.state, boxes.continue)).toEqual([])
    const hint = /<div class="board-hint[^"]*"[^>]*>(.*?)<\/div>/.exec(draw(Board, { state: boxes.state, cont: boxes.continue }))![1]!
    expect(plain(hint)).toBe(
      'Loyal Engineers refills the Court — click the Conspiracy’s row on the track Draw from the Court deck',
    )
  })
})

describe("a Rival's guess", () => {
  const ask = secures(guessed(table(['Tycoon', 'blue'], ['Tycoon', 'red'], ['Keeper', 'white']), 'red'), 'yellow')

  it('is a row for each token face down, with a button for each color, on every screen', () => {
    expect(surfaceFor(ask.continue)).toBe('modal')
    for (const view of [seat('yellow'), seat('red'), WATCHING, HOTSEAT]) {
      const html = modal(ask, view)
      expect(tokens(html)).toEqual(Array.from({ length: 3 }, () => ['back', 'r', 'y', 'b', 'w']).flat())
      expect(plain(html)).toContain('Tycoon, the first placed red yellow blue white Tycoon, the second placed red yellow blue white Keeper red')
      expect(html).toContain('<button class="da-ghost">Guess nothing</button>')
    }
  })

  it('fades a color guessed before and wrong, and says why', () => {
    const faded = [...modal(ask, HOTSEAT).matchAll(/class="am-act am-foil-color out" title="([^"]*)"/g)].map((m) => m[1])
    expect(faded).toEqual(Array.from({ length: 3 }, () => 'Guessed before: it does not name red'))
  })
})

describe('the scoring', () => {
  it("is on the chapter's screen, each Conspiracy by who it named and how it did", () => {
    const state = declaring(table(['Warlord', 'yellow'], ['Warlord', 'white'], ['Keeper', 'red']), 'Warlord')
    const ships = contentsOf(state.figures, Location.reserve('blue')).filter((id) => parseFigureId(id).piece === 'Ship')
    const before = { ...state, figures: move(state.figures, ships[0]!, Location.trophies('yellow')) }
    const { state: after } = advance(before, { type: 'ambition/score' }, registry)
    const report = buildChapterReport(before, after)
    expect(report.results.map((r) => [r.ambition, r.conspiracies])).toEqual([
      ['Warlord', [{ color: 'yellow', right: true }, { color: 'white', right: false }]],
    ])
    const html = draw(ConspiracyRow, { revealed: report.results[0]!.conspiracies })
    expect(tokens(html)).toEqual(['y', 'w'])
    expect(plain(html)).toBe('Conspiracies yellow, right white, wrong')
    expect(report.objectives.find((o) => o.faction === 'red')).toMatchObject({ before: 6, after: 5 })
  })

  it('is told by the banner, one that goes back too', () => {
    expect(
      objectiveMoves([
        'red advanced their objective 2 for 2 Conspiracies still face down: 4 to go',
        "red's objective went back 3 for 3 Conspiracies proved wrong: 7 to go",
      ]),
    ).toEqual([
      { faction: 'red', by: 2, why: '2 Conspiracies still face down', left: 4 },
      { faction: 'red', by: -3, why: '3 Conspiracies proved wrong', left: 7 },
    ])
  })

  it('can put the objective behind where it began, with an empty bar', () => {
    const behind = withCampaignState(table(), { objectives: { red: 7 } })
    const board = draw(PlayerBoards, { state: behind, current: 'red' })
    expect(board).toContain('<span class="pb-fband-left">−1/6</span></span><span class="pb-fband-bar" aria-hidden="true"><i style="width:0%">')
  })

  it("is foretold on the fate's sheet by what everyone knows, and no more", () => {
    const now = (state: GameState): string => fateSheet(state, 'red')!.now!
    expect(now(table())).toBe("As things stand, nothing at the chapter's end. 8 left to place")
    const right = now(declaring(table(['Tycoon', 'red'], ['Keeper', 'red'], ['Empath', 'blue']), 'Tycoon'))
    expect(right).toBe(
      "As things stand, 2 at the chapter's end: 2 on ambitions with no marker. " +
        '1 on ambitions with a marker will be revealed: 1 each if right, and 1 back if wrong. 5 left to place',
    )
    expect(now(declaring(table(['Tycoon', 'white'], ['Keeper', 'red'], ['Empath', 'blue']), 'Tycoon'))).toBe(right)
  })
})
