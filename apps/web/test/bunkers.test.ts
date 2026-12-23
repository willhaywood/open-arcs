/**
 * The Survivalist on the screen (docs/30 PR C5): a Bunker drawn and built on the map, the hits it
 * takes in the battle's damage panel, and the questions the map's hint bar asks: whose agent to
 * capture, which Captive to scrap or to keep, and Captive Release.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { BUNKERS_LAW, CAPTIVE_RELEASE, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  Location,
  VOW_OF_SURVIVAL,
  advance,
  contentsOf,
  figureId,
  freeSlots,
  move,
  parseFigureId,
  place,
  planetResource,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Battle } from '../src/components/Battle.js'
import { Board } from '../src/components/Board.js'
import { stepMarks } from '../src/event-step.js'
import { named, showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }

/** Red the Survivalist in Act III, an Outlaw as everyone is, with nothing on the map. */
function table(): GameState {
  const { state } = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const bunkers = Array.from({ length: 9 }, (_, i) => figureId('red', 'Bunker', i + 1))
  return withCampaignState(
    {
      ...state,
      figures: place(figures, bunkers, Location.reserve('red')),
      damaged: [],
      act: 3,
      chapter: 1,
      current: 'red',
      lores: { red: [VOW_OF_SURVIVAL] },
    },
    {
      fates: { ...campaignState(state).fates, red: 'survivalist' },
      objectives: { red: 14 },
      laws: [BUNKERS_LAW],
      edicts: [CAPTIVE_RELEASE],
      regents: [],
      firstRegent: undefined,
    },
  )
}

function sent(state: GameState, at: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  expect(ids).toHaveLength(n)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, at)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const put = (state: GameState, s: SystemId, color: ColorId, piece: string, n = 1, damaged = false): GameState =>
  sent(state, Location.system(s), color, piece, n, damaged)
const captive = (state: GameState, who: FactionId, n = 1): GameState => sent(state, Location.captives('red'), who, 'Agent', n)

const empty = table()
const PLANETS = empty.board.systems.filter((s) => !s.endsWith('Gate'))
const [HOME, THERE] = PLANETS as [SystemId, SystemId]

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const on = (r: RuleResult, pick: (a: Action) => boolean): RuleResult => advance(r.state, actions(r).find(pick)!, registry)
const building = (state: GameState): RuleResult => advance(state, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, registry)
const map = (r: RuleResult): string => renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))
const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'")
/** The hint bar: its words, then its buttons. */
function hint(r: RuleResult): [text: string, buttons: string[]] {
  const inside = /<div class="board-hint[^"]*">(.*?)<\/div>/.exec(map(r))![1]!
  return [plain(inside.split('<button')[0]!), [...inside.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, label]) => plain(label!))]
}

describe('a Bunker on the map', () => {
  it('is drawn fresh and damaged, as a token of no color', () => {
    const r = building(put(put(put(empty, HOME, 'red', 'Bunker'), THERE, 'red', 'Bunker', 1, true), HOME, 'red', 'Ship'))
    expect(map(r)).toContain('figure/bunker.webp')
    expect(map(r)).toContain('figure/bunker-damaged.webp')
  })

  it('is built by a click on its system, and then asks whose agent to capture', () => {
    // Its slots are full of cities, so the Bunker is all there is to build there.
    const r = building(put(put(empty, HOME, 'red', 'City', freeSlots(empty, HOME)), HOME, 'red', 'Ship'))
    expect(surfaceFor(r.continue)).toBe('map')
    expect(map(r)).toContain(`<title>Build Bunker in ${HOME}</title>`)
    const built = on(r, (a) => a.type === 'campaign/bunker-build')
    expect(surfaceFor(built.continue)).toBe('map')
    expect(hint(built)).toEqual([
      "red. Building Bunkers — capture an agent from a rival's supply",
      ["Capture yellow's agent", "Capture blue's agent", "Capture white's agent"],
    ])
  })
})

describe("the Survivalist's questions on the hint bar", () => {
  it('ask which Captives Vow of Survival keeps', () => {
    const state = put(captive(captive(empty, 'yellow', 2), 'blue'), HOME, 'red', 'Bunker')
    const r = advance({ ...state, declared: [{ ambition: 'Tyrant', marker: { high: 5, low: 3 }, round: 1 }] }, { type: 'ambition/score' }, registry)
    expect(hint(r)).toEqual([
      'red. Vow of Survival — Tyrant is about to be scored. Keep 1 of your Captives',
      ["Keep yellow's agent (2 there)", "Keep blue's agent"],
    ])
  })

  it('ask the Rival who destroyed a Bunker which Captive to scrap', () => {
    const state = put(put(captive(captive(empty, 'yellow'), 'blue'), HOME, 'red', 'Bunker', 1, true), HOME, 'yellow', 'Ship', 2)
    const rolls = [1, 1].map((face) => ({ die: 'Skirmish', face }))
    const battle = { type: 'battle/reroll', faction: 'yellow', system: HOME, enemy: 'red', pool: { skirmish: 2, assault: 0, raid: 0 }, rolls, indices: [], then: STOP, used: [] }
    const r = on(on(advance({ ...state, current: 'yellow' }, battle, registry), (a) => a.type === 'battle/hit'), (a) => a.type === 'battle/finish')
    expect(hint(r)).toEqual(["yellow. Bunkers — you destroyed one. Scrap 1 of red's Captives, out of the game", ["Scrap yellow's agent", "Scrap blue's agent"]])
  })

  it("ask a player to name a Bunker on the map, and then what is done about it, with its planet marked", () => {
    const state = put(put(captive(empty, 'yellow', 2), HOME, 'red', 'Bunker'), HOME, 'yellow', 'Ship')
    const r = advance({ ...state, power: { red: 0, yellow: 3, blue: 0, white: 0 } }, { type: 'campaign/captive-release', then: STOP }, registry)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(hint(r)).toEqual(['Captive Release — yellow, click a Bunker you control to name it', ['Name none']])
    const type = planetResource(state, HOME)!
    expect(map(r)).toContain(`<title>Name the Bunker at ${HOME} (${type})</title>`)
    const answer = on(r, (a) => a.type === 'campaign/release-name')
    expect(hint(answer)).toEqual([
      `red. Captive Release — yellow named the Bunker at ${HOME}. Return their 2 agents, or Provoke Outrage`,
      ["Return yellow's 2 agents", `Provoke ${type} Outrage`],
    ])
    expect(stepMarks(answer.state, answer.continue)).toEqual({ systems: [HOME], mark: 'changed' })
  })
})

describe('a Bunker in the damage panel', () => {
  const field = put(put(put(empty, HOME, 'red', 'Bunker'), THERE, 'red', 'City'), HOME, 'yellow', 'Ship', 3)
  const panel = (hits: number, state = field): string => {
    const rolls = Array.from({ length: hits }, () => ({ die: 'Skirmish', face: 1 }))
    const pool = { skirmish: hits, assault: 0, raid: 0 }
    const r = advance({ ...state, current: 'yellow' }, { type: 'battle/reroll', faction: 'yellow', system: HOME, enemy: 'red', pool, rolls, indices: [], then: STOP, used: [] }, registry)
    // With no roll to tumble, the panel is open at once.
    return renderToStaticMarkup(createElement(Battle, { state: { ...r.state, lastRoll: undefined }, cont: r.continue }))
  }

  it('says it takes 2 hits, and is clicked as a building is', () => {
    const html = panel(2)
    expect(html).toContain('title="Damage red Bunker (2 hits)"')
    expect(html).toMatch(/<span class="da-badge cost">2 hits<\/span>/)
    expect(panel(2, put(put(put(empty, HOME, 'red', 'Bunker', 1, true), THERE, 'red', 'City'), HOME, 'yellow', 'Ship', 2))).toContain('title="Destroy red Bunker (2 hits)"')
  })

  it('says why 1 hit does nothing to it', () => {
    const html = panel(1)
    expect(html).toContain('No effect — it takes 2 hits to harm a Bunker')
    expect(html).not.toContain('da-badge cost')
  })
})

describe('a named player’s Bunker', () => {
  it('is theirs by name', () => {
    showNames({ factions: SEATS, names: { red: 'Alex' } })
    expect(named('yellow destroyed red Bunker (trophy)')).toBe("yellow destroyed Alex's Bunker (trophy)")
    showNames(null)
  })
})
