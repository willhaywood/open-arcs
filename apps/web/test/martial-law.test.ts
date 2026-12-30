/**
 * Martial Law on the screen (docs/30 PR L5): the reminder card by the map, the Empire sheet, the
 * hover's barred Regents and a bound Regent's standing; and the kept Admiral's cards in the fate
 * reader.
 *
 * Each is the rules' own state, rendered to markup with no browser.
 */

import { FATE_ACTS, MARTIAL_LAW, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { CourtPile, IMPERIAL_OFFICERS, Location, contentsOf, move, parseFigureId, place, recordRulesVersion, startGame } from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AmbitionTrack } from '../src/components/AmbitionTrack.js'
import { EmpireSheetBody, standingMeans } from '../src/components/EmpireSheet.js'
import { fateFaces } from '../src/components/FateReader.js'
import { MartialLawPanel, martialLawNote } from '../src/components/MartialLaw.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { SystemFacts } from '../src/components/SystemTip.js'
import { fateSheet } from '../src/fates.js'
import { gameRegistry } from '../src/registry.js'
import { systemControl } from '../src/system-control.js'

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const A = '2-Arrow'
const noop = (): void => {}

/** Red the Admiral in Act III, yellow the First Regent, blue a Regent and white an Outlaw. */
function table(setUp = true): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), gameRegistry())
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const ready = withCampaignState(
    { ...state, figures, damaged: [], act: 3, chapter: 1, current: 'yellow' },
    { fates: { ...campaignState(state).fates, red: 'admiral' }, objectives: {}, regents: ['red', 'yellow', 'blue'], firstRegent: 'yellow' },
  )
  return setUp ? FATE_ACTS.admiral[3]!.setUp(ready, 'red', STOP).state : ready
}
function put(state: GameState, s: SystemId, color: ColorId, n = 1): GameState {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship').slice(0, n)) {
    figures = move(figures, id, Location.system(s))
  }
  return { ...state, figures }
}
function officers(state: GameState, who: FactionId): GameState {
  const { courtCards } = state
  const pile = CourtPile.secured(who)
  return { ...state, courtCards: courtCards.at.has(IMPERIAL_OFFICERS) ? move(courtCards, IMPERIAL_OFFICERS, pile) : place(courtCards, [IMPERIAL_OFFICERS], pile) }
}

describe("Martial Law's reminder", () => {
  it('is by the map while the law is in force, and names whom it binds', () => {
    expect(martialLawNote(table(false))).toBeUndefined()
    expect(renderToStaticMarkup(createElement(MartialLawPanel, { state: table(false) }))).toBe('')
    expect(martialLawNote(table())).toMatch(/^It binds yellow and blue: a Regent, other than the Admiral, /)
    expect(martialLawNote(officers(table(), 'blue'))).toMatch(/^It binds yellow: /)
    expect(martialLawNote(withCampaignState(table(), { regents: ['red'], firstRegent: 'red' }))).toMatch(/^It binds nobody now/)
    const track = renderToStaticMarkup(createElement(AmbitionTrack, { state: table(), onEmpire: noop }))
    expect(track).toContain('class="empire-panel law"')
    expect(renderToStaticMarkup(createElement(AmbitionTrack, { state: table(false), onEmpire: noop }))).not.toContain('empire-panel law')
  })

  it('is with the laws on the Empire sheet, where it says the same', () => {
    const html = renderToStaticMarkup(
      createElement(EmpireSheetBody, { state: table(), onArt: noop, onClose: noop, onFate: noop } as unknown as Parameters<typeof EmpireSheetBody>[0]),
    )
    expect(html).toContain('f07-20')
    expect(html).toContain('By Martial Law they do not command its ships')
  })
})

describe('a Regent whom it binds', () => {
  it('has a standing that says so, and nobody else does', () => {
    const state = table()
    expect(standingMeans(state, 'yellow')).toContain('no system it controls counts as theirs')
    expect(standingMeans(state, 'blue')).toBe('Inside the Empire: plays under its laws. By Martial Law they do not command its ships.')
    for (const f of ['red', 'white'] as const) expect(standingMeans(state, f)).not.toContain('Martial Law')
    const boards = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'yellow' }))
    expect(boards.match(/ title="[^"]*By Martial Law they do not command/g)).toHaveLength(2)
  })

  it("is dimmed on the map's hover where they stand beside Imperial ships", () => {
    let state = put(table(), A, 'empire')
    for (const f of SEATS) state = put(state, A, f)
    expect(systemControl(state, A)).toMatchObject({ controller: 'empire', commanders: ['red'], barred: ['yellow', 'blue'], scoring: null })
    const html = renderToStaticMarkup(createElement(SystemFacts, { state, system: A }))
    expect(html).toContain('Martial<br/>Law bars')
    expect(systemControl(put(table(), A, 'yellow'), A).barred).toBeUndefined()
    expect(renderToStaticMarkup(createElement(SystemFacts, { state: put(table(), A, 'yellow'), system: A }))).not.toContain('Law bars')
  })
})

describe('the Admiral kept for Act III', () => {
  it('has the objective, and Martial Law, in the fate reader', () => {
    const sheet = fateSheet(table(), 'red')
    expect(sheet).toMatchObject({ act: 3, objective: 'Keep the Monopoly on Force' })
    const faces = fateFaces('admiral', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])
    expect(faces[0]![0]).toBe('Objective')
    // Every other law binds every player.
    expect(faces).toContainEqual(['Martial Law', `f07/${MARTIAL_LAW}.webp`, 'a law in force for the Regents it binds'])
  })
})
