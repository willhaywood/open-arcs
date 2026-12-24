/**
 * The Partisan kept for Act III, on the screen (docs/30 PR L2): Sower of Division's question on the
 * Rivals' boards, the two grand ambitions, and the cards its Act II Resolution card carries.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import {
  FATE_ACTS,
  GUILDS_DECRY_TERROR,
  PARTISAN_SEIZING_LAW,
  campaignOptions,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '@arcs/campaign'
import {
  CourtPile,
  Location,
  PEOPLES_HERO,
  SOWER_OF_DIVISION,
  advance,
  applyExternal,
  contentsOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  startGame,
} from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Board } from '../src/components/Board.js'
import { CourtPanel, attachedNote } from '../src/components/CourtPanel.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { FateReaderBody, fateFaces } from '../src/components/FateReader.js'
import { askedOn } from '../src/components/PhoneTabs.js'
import { PlayerBoards, sowPicks } from '../src/components/PlayerBoards.js'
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const draw = (component: ComponentType<any>, props: Record<string, unknown>): string =>
  renderToStaticMarkup(createElement(component, props))

/** Red the Partisan in Act III, set up, with blue Outraged in Fuel. */
function table(): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  const agent = contentsOf(state.figures, Location.reserve('blue')).find((id) => parseFigureId(id).piece === 'Agent')!
  const before = withCampaignState(
    {
      ...state,
      act: 3,
      chapter: 1,
      current: 'yellow',
      declared: [],
      lores: { red: [PEOPLES_HERO] },
      figures: move(state.figures, agent, Location.outrage('blue', 'Fuel')),
      outraged: { blue: ['Fuel'] },
    },
    { laws: [PARTISAN_SEIZING_LAW], fates: { ...campaignState(state).fates, red: 'partisan' }, objectives: {} },
  )
  return FATE_ACTS.partisan[3]!.setUp(before, 'red', { type: 'turn/lead-main', faction: 'red' }).state
}

/** Red has the initiative from Surpassing yellow, and is asked. */
function asked(): RuleResult {
  const state: GameState = {
    ...table(),
    initiativeOrder: ['yellow', 'blue', 'white', 'red'],
    lead: { faction: 'yellow', cardId: 'Administration-2', suit: 'Administration', strength: 2, zeroed: false } as GameState['lead'],
    roundPlays: [
      { faction: 'yellow', cardId: 'Administration-2', kind: 'lead' },
      { faction: 'red', cardId: 'Administration-6', kind: 'surpass' },
    ],
    seized: undefined,
  }
  return advance(state, { type: 'round/end' }, registry)
}

/** The parts of the boards that are buttons for Sower of Division, by their labels. */
const buttons = (html: string): string[] => [...html.matchAll(/<button type="button" class="pb-sow" title="([^"]*)"/g)].map((m) => m[1]!.replace(/&#x27;/g, "'"))

describe('Sower of Division', () => {
  it("is asked on the map's hint bar and the Rivals' boards, and nowhere else", () => {
    const { state, continue: cont } = asked()
    expect(surfaceFor(cont)).toBe('map')
    const hint = /<div class="(board-hint[^"]*)"[^>]*>(.*?)<\/div>/.exec(draw(Board, { state, cont }))!
    expect(hint[1]).toContain('wide')
    expect(hint[2]).toContain('Sower of Division — place an agent on an empty Outrage slot of a Rival’s board')
    expect(hint[2]).toContain('>Decline</button>')
  })

  it("makes a button of each empty slot on each Rival's board, and none on the asker's", () => {
    const { state, continue: cont } = asked()
    const on = buttons(draw(PlayerBoards, { state, current: 'red', cont }))
    // 5 of yellow's, 4 of blue's, 5 of white's.
    expect(on).toHaveLength(14)
    expect(on.filter((label) => label.includes("blue's"))).toEqual(
      ['Material', 'Weapon', 'Relic', 'Psionic'].map((r) => `Place an agent on blue's ${r} Outrage slot`),
    )
    expect(sowPicks(cont, 'red')).toBeUndefined()
    expect([...sowPicks(cont, 'blue')!.keys()].sort()).toEqual(['Material', 'Psionic', 'Relic', 'Weapon'])
  })

  it('leaves the slot already filled as it was, and every board plain with nothing asked', () => {
    const { state, continue: cont } = asked()
    expect(draw(PlayerBoards, { state, current: 'red', cont })).toContain('title="Fuel — outraged"')
    const plain = draw(PlayerBoards, { state, current: 'red' })
    expect(buttons(plain)).toEqual([])
    // A Rival with no Outrage has no strip.
    expect(plain.match(/pb-mini-outrage/g)).toHaveLength(1)
  })

  it('is answered by its button, and shown on the board after', () => {
    const r = asked()
    const pick = sowPicks(r.continue, 'white')!.get('Relic')!
    const after = applyExternal(r, pick, registry)
    expect(after.state.outraged['white']).toEqual(['Relic'])
    expect(draw(PlayerBoards, { state: after.state, current: 'red' })).toContain('title="Relic — outraged"')
  })

  it("brings up the players' tab on a phone, and only for the one asked", () => {
    const { state, continue: cont } = asked()
    expect(askedOn(state, cont, true)).toEqual(['players'])
    expect(askedOn(state, cont, false)).toEqual([])
  })
})

describe('the Partisan in Act III, read', () => {
  it('has two grand ambitions, and the cards of both acts before with the law once', () => {
    const state = table()
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({ act: 3, objective: 'Form a Dominant Power Bloc', left: undefined })
    expect(sheet.grand!.tests.map((t) => t.asks)).toEqual(['More Guild cards than each Rival', 'Hold the initiative marker'])
    const faces = fateFaces('partisan', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])
    expect(faces.slice(0, 7)).toEqual([
      ['Objective', 'f06/f06-24b.webp', undefined],
      ['Fate card', 'fate/fate06.webp', undefined],
      ['Setup', 'f06/f06-24a.webp', undefined],
      ['Sower of Division', 'f06/f06-25.webp', 'held by red'],
      ["People's Hero", 'f06/f06-17.webp', 'held by red'],
      ['Partisan Seizing', 'f06/f06-16.webp', 'a law in force for every player'],
      ['Guilds Decry Terror', 'f06/f06-19.webp', 'an edict in the rules booklet'],
    ])
    // The cards it sent into the Court are the Court's.
    expect(faces.map(([label]) => label)).not.toContain('Terror Strike')
    expect(faces.filter(([label]) => label === 'Partisan Seizing')).toHaveLength(1)
    const html = draw(FateReaderBody, { fate: 'partisan', sheet, face: SOWER_OF_DIVISION, onFace: noop, onClose: noop })
    expect(html).toContain('Now: the initiative marker held')
  })
})

describe('the cards the Partisan carries into Act III', () => {
  it('Guilds Decry Terror is on the Empire sheet while it is in the booklet', () => {
    const sheet = (state: GameState): string => draw(EmpireSheetBody, { state, onArt: noop, onFate: noop })
    expect(sheet(table())).not.toContain('Guilds Decry Terror')
    const html = sheet(withCampaignState(table(), { edicts: [GUILDS_DECRY_TERROR] }))
    expect(html).toContain('Guilds Decry Terror')
    expect(html).toContain('f06/f06-19.webp')
  })

  it('a Diplomatic Fiasco on the Imperial Council is drawn there, and says what it does', () => {
    const state = table()
    const piles = register(state.courtCards, CourtPile.attached(0))
    const cc13 = piles.at.has('cc13') ? move(piles, 'cc13', CourtPile.attached(0)) : place(piles, ['cc13'], CourtPile.attached(0))
    expect(draw(CourtPanel, { state: { ...state, courtCards: cc13 } })).toContain('Diplomatic Fiasco, attached')
    for (const id of ['cc13', 'f04-10']) {
      expect(attachedNote(id, 'Diplomatic Fiasco')).toContain('it is buried once each of their Rivals')
    }
  })

  it('both Terror Strikes have their Crisis in words', () => {
    expect(CRISIS_RULE['f06-20']).toContain('Every damaged piece at a planet of a type any player has Outraged is destroyed')
    expect(CRISIS_RULE['f06-21']).toBe(CRISIS_RULE['f06-20'])
  })
})
