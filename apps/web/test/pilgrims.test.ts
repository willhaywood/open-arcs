/**
 * The Pathfinder kept into Act III on the screen (docs/30 PR L15): the Pilgrims on the map and on
 * the player's board, Pilgrims' Prelude and Use the Portal, Seek the Portal and Call to Pilgrimage,
 * what Portal Seekers adds to its holder's grand ambitions, and the build its Act II Resolution
 * card gives.
 *
 * Each is the rules' own state or question, rendered to markup with no browser.
 */

import { FATE_ACTS, PILGRIMS_DELIVERED, SEEKERS_ASK, campaignOptions, campaignRegistry, fatesForSeats, pilgrimsAt, withCampaignState } from '@arcs/campaign'
import type { FateId } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  PORTAL_SEEKERS,
  ResourceSlot,
  SEEK_THE_PORTAL,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AskModal } from '../src/components/AskModal.js'
import { Board, moveGraph, portalUse, seekHint } from '../src/components/Board.js'
import { FateReaderBody } from '../src/components/FateReader.js'
import { flagshipPicks } from '../src/components/FlagshipPanel.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { CRISIS_RULE } from '../src/event-step.js'
import { fateSheet, grandFulfilled, grandPays, pilgrimLine, progressOf } from '../src/fates.js'
import { preludeTiles } from '../src/prelude-tiles.js'
import { surfaceFor } from '../src/surfaces.js'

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
const STOP: Action = { type: 'turn/lead-main', faction: 'yellow' }
const PORTAL: SystemId = '5-Hex'
const BESIDE: SystemId = '5-Crescent'
const FAR: SystemId = '2-Hex'

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, pick: (a: Action) => boolean): RuleResult => {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${actions(r).map((a) => a['label']).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/**
 * Act III with the map bare, yellow the Pathfinder set up, and the Pilgrims in the systems named.
 */
function table(...where: SystemId[]): GameState {
  const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }))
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
  const bare = withCampaignState(
    { ...r.state, figures, resources, courtCards, damaged: [], act: 3, chapter: 2, declared: [], lores: {}, outraged: {}, initiativeOrder: SEATS, current: 'yellow' },
    {
      fates: { red: 'overlord', yellow: 'pathfinder', blue: 'hegemon', white: 'judge' },
      objectives: { red: 12 },
      regents: [],
      firstRegent: undefined,
      laws: [],
      edicts: [],
      portal: { pathfinder: 'yellow', chooser: 'red', planet: PORTAL, clues: [], found: true },
    },
  )
  const { state } = FATE_ACTS.pathfinder[3]!.setUp(bare, 'yellow', STOP)
  let moved = state.figures
  state.board.systems.flatMap((s) => pilgrimsAt(state, s)).forEach((id, i) => {
    moved = move(moved, id, where[i] === undefined ? Location.reserve('yellow') : Location.system(where[i]!))
  })
  return { ...state, figures: moved }
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve(color)).filter((f) => parseFigureId(f).piece === piece).slice(0, n)) {
    figures = move(figures, id, Location.system(s))
  }
  return { ...state, figures }
}
/** `n` of the Pilgrims in the supply put on the objective card. */
function delivered(state: GameState, n: number): GameState {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve('yellow')).filter((f) => parseFigureId(f).piece === 'Pilgrim').slice(0, n)) {
    figures = move(figures, id, PILGRIMS_DELIVERED)
  }
  return { ...state, figures }
}
const holding = (state: GameState, f: FactionId, card: string): GameState => ({
  ...state,
  courtCards: state.courtCards.at.has(card)
    ? move(state.courtCards, card, CourtPile.secured(f))
    : place(state.courtCards, [card], CourtPile.secured(f)),
})

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
const at = (r: RuleResult): { state: GameState; cont: Continue } => ({ state: r.state, cont: r.continue })
const count = (html: string, what: string): number => html.split(what).length - 1

describe('the Pilgrims', () => {
  it('stand on the map as their own token, the same whatever color the Pathfinder plays', () => {
    const html = draw(Board, { state: table(PORTAL, FAR), cont: { kind: 'over' } })
    expect(count(html, 'figure/pilgrim.webp')).toBe(2)
    // The Portal is there too, however it came to be found.
    expect(html).toContain(`<title>The Portal, at ${PORTAL}</title>`)
  })

  it('are counted on the band of their player once they are delivered', () => {
    const state = delivered(table(FAR), 3)
    const html = draw(PlayerBoards, { state, current: 'yellow' })
    expect(plain(html)).toMatch(/See the Pilgrims Delivered 3 1\/2/)
    expect(html).toContain('alt="Pilgrims delivered"')
    expect(html).toContain('3 Pilgrims delivered. 2 Seek the Portal cards still under Pilgrims')
    expect(html).toContain("✓ More Pilgrims delivered than the chapter's number (3 Pilgrims delivered to the chapter's 2)")
    expect(html).toContain(`✗ Control of the Portal (no control of the Portal at ${PORTAL})`)
    expect(pilgrimLine({ delivered: 1, tucked: 1 })).toBe('1 Pilgrim delivered. 1 Seek the Portal card still under Pilgrims')
    expect(pilgrimLine({ delivered: 6, tucked: 0 })).toBe('6 Pilgrims delivered')
  })
})

describe("Pilgrims' Prelude", () => {
  const moves = (state: GameState): RuleResult => run(state, { type: 'campaign/pilgrims', faction: 'yellow', moved: [], then: STOP })

  it('is a tile of its own in the Prelude', () => {
    const state = put(table(BESIDE), 'yellow', 'Ship', PORTAL)
    const [tile] = preludeTiles(state, 'yellow', [{ type: 'campaign/pilgrims', faction: 'yellow', moved: [], then: STOP, label: 'Pilgrims: move each Pilgrim once' }])
    expect(tile).toMatchObject({ name: 'Pilgrims', look: 'figure', choices: [{ label: 'Move them' }] })
    expect(tile!.art).toContain('figure/pilgrim.webp')
  })

  it('is chosen from and to on the map, with Cancel before the first and Done after it', () => {
    const r = moves(put(put(table(BESIDE, FAR), 'yellow', 'Ship', PORTAL), 'yellow', 'Ship', BESIDE))
    expect(surfaceFor(r.continue)).toBe('map')
    const { origins } = moveGraph(r.continue)
    expect([...origins.keys()]).toEqual([BESIDE])
    expect([...origins.get(BESIDE)!.keys()]).toEqual([PORTAL])
    const hint = plain(draw(Board, at(r)))
    expect(hint).toContain('Pilgrims — click one to move it, once each Cancel')
    const two = moves(put(put(table(BESIDE, BESIDE), 'yellow', 'Ship', PORTAL), 'yellow', 'Ship', BESIDE))
    expect(plain(draw(Board, at(chose(two, (a) => a['to'] === PORTAL))))).toContain('once each Done moving Pilgrims')
  })
})

describe('Use the Portal', () => {
  const offered = (state: GameState): RuleResult => run(state, { type: 'action/take', faction: 'yellow', action: 'Move', then: STOP })

  it('is a button on the hint bar beside the moves', () => {
    const r = offered(put(table(PORTAL, PORTAL), 'yellow', 'Ship', PORTAL))
    expect(surfaceFor(r.continue)).toBe('map')
    expect(portalUse(r.continue)!.says).toBe('Use the Portal: deliver 2 Pilgrims')
    // It goes nowhere, so nothing on the map stands for it.
    expect([...moveGraph(r.continue).origins.keys()]).toEqual([PORTAL])
    const html = draw(Board, at(r))
    expect(plain(html)).toContain('Click a system to move from Use the Portal: deliver 2 Pilgrims Cancel')
    expect(html).toContain(`title="Use the Portal at ${PORTAL}: deliver 2 Pilgrims"`)
  })

  it('may be all the Move there is, which still has its way out', () => {
    const r = offered(put(table(), 'yellow', 'Ship', PORTAL))
    const ships = actions(r).filter((a) => a.type === 'action/move-pick')
    const cont = { ...r.continue, actions: actions(r).filter((a) => !ships.includes(a)) } as Continue
    expect(surfaceFor(cont)).toBe('map')
    expect(plain(draw(Board, { state: r.state, cont }))).toContain('Move — nothing else may move Use the Portal: no Pilgrim to deliver Cancel')
  })

  it('is nothing to any other question', () => {
    expect(portalUse({ kind: 'over' } as unknown as Continue)).toBeUndefined()
    expect(portalUse({ kind: 'ask', faction: 'yellow', actions: [STOP] } as Continue)).toBeUndefined()
  })
})

describe('Seek the Portal', () => {
  const rings = (html: string): number => count(html, 'class="sys-hit')

  it('has a player click one of their ships for its Crisis, and names them', () => {
    let state = put(put(table(), 'blue', 'Ship', FAR, 2), 'blue', 'Ship', PORTAL)
    state = { ...state, damaged: [contentsOf(state.figures, Location.system(FAR)).find((id) => parseFigureId(id).color === 'blue')!] }
    const r = run(state, { type: 'campaign/seek-next', factions: ['blue'], then: STOP })
    expect(surfaceFor(r.continue)).toBe('map')
    const html = draw(Board, at(r))
    // A fresh and a damaged one in the first system, and a fresh one at the Portal.
    expect(rings(html)).toBe(3)
    expect(plain(html)).toContain('Seek the Portal — blue, click one of your ships to scrap it')
    expect(html).not.toContain('hint-out')
    expect(CRISIS_RULE['f09-10']).toBe(CRISIS_RULE[SEEK_THE_PORTAL])
  })

  it('has its securer click any ships at the Portal, counting them, until they are done', () => {
    const state = put(put(table(), 'yellow', 'Ship', PORTAL, 3), 'empire', 'Ship', PORTAL)
    const ships = { type: 'campaign/seek-ships', faction: 'yellow', card: SEEK_THE_PORTAL, system: PORTAL, scrapped: 0, then: STOP }
    const r = run(state, ships)
    expect(surfaceFor(r.continue)).toBe('map')
    const html = draw(Board, at(r))
    expect(rings(html)).toBe(2)
    expect(plain(html)).toContain('Seek the Portal — click a ship at the Portal to scrap it for 2 Power Scrap none')
    const next = chose(r, (a) => a['color'] === 'empire')
    expect(seekHint(next.continue)).toBe('Seek the Portal — click a ship at the Portal to scrap it for 2 Power. 1 so far')
    expect(plain(draw(Board, at(next)))).toContain('1 so far Done scrapping')
    expect(seekHint({ kind: 'over' } as unknown as Continue)).toBeNull()
  })
})

describe('Call to Pilgrimage', () => {
  const two = (state: GameState): string[] => {
    const cards = [...state.courtCards.at.keys()].filter((id) => /^bc/.test(id) && courtCard(id).kind === 'guild')
    const first = cards[0]!
    return [first, cards.find((id) => courtCard(id).suit !== courtCard(first).suit)!]
  }

  it('has a player pick the Guild card to discard, drawn as the cards', () => {
    const base = table()
    const cards = two(base)
    const r = run(cards.reduce((s, card) => holding(s, 'blue', card), base), { type: 'campaign/call-next', factions: ['blue'], then: STOP })
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = draw(AskModal, at(r))
    expect(html).toContain('<span class="da-title">Call to Pilgrimage</span>')
    expect(count(html, 'Discard it')).toBe(2)
    for (const card of cards) expect(html).toContain(`alt="${courtCard(card).name}"`)
  })

  it('and its securer a suit, drawn as the tokens', () => {
    const base = table()
    const cards = two(base)
    const actionsOf = cards.map((card) => ({
      type: 'campaign/call-suit',
      faction: 'blue',
      resource: courtCard(card).suit,
      then: STOP,
      label: `Rivals discard their ${courtCard(card).suit} Guild cards`,
    }))
    const cont = { kind: 'ask', faction: 'blue', prompt: 'Call to Pilgrimage: choose a suit', actions: actionsOf } as unknown as Continue
    expect(surfaceFor(cont)).toBe('modal')
    const html = draw(AskModal, { state: base, cont })
    expect(html).toContain('<span class="da-title">Call to Pilgrimage</span>')
    expect(count(html, 'class="am-tile"')).toBe(2)
  })
})

describe('Portal Seekers', () => {
  const read = (state: GameState, faction: FactionId): string => {
    const sheet = fateSheet(state, faction)!
    return plain(draw(FateReaderBody, { fate: sheet.fate as FateId, sheet, face: 'objective', onFace: () => {}, onClose: () => {} }))
  }

  it('is a third grand ambition for a fate that has two', () => {
    const state = holding(put(table(), 'blue', 'Ship', PORTAL), 'blue', PORTAL_SEEKERS)
    const sheet = fateSheet(state, 'blue')!
    expect(sheet.grand!.tests.map((t) => t.asks)).toContain(SEEKERS_ASK)
    expect(progressOf(sheet)).toMatch(/^\d\/3 now$/)
    expect(grandPays(sheet.grand!)).toMatch(/^Chapter 2 pays \d+ Power for one, and \d+ for two or all three$/)
    expect(draw(PlayerBoards, { state, current: 'blue' })).toMatch(/<span class="pb-fband-left">\d\/3<\/span>/)
    expect(read(state, 'blue')).toContain(`${SEEKERS_ASK} Now: control of the Portal at ${PORTAL}`)
  })

  it('and the only one for a final objective, whose marker stays', () => {
    const state = holding(table(), 'red', PORTAL_SEEKERS)
    const sheet = fateSheet(state, 'red')!
    expect(sheet.grand!.tests).toHaveLength(1)
    expect([sheet.left, progressOf(sheet)]).toEqual([12, '12 to go'])
    expect(grandPays(sheet.grand!)).toMatch(/^Chapter 2 pays \d+ Power for one$/)
    const text = read(state, 'red')
    expect(text).toContain(`${SEEKERS_ASK} Now: no control of the Portal at ${PORTAL}`)
    expect(text).toContain('12 to go')
    expect(draw(PlayerBoards, { state, current: 'red' })).not.toMatch(/<span class="pb-fband-left">\d\/1<\/span>/)
  })

  it('is in the words of what a chapter paid', () => {
    const tests = (...met: boolean[]) => met.map((m, i) => ({ asks: String(i), met: m, why: '' }))
    expect(grandFulfilled(tests(true, true))).toBe('both grand ambitions')
    expect(grandFulfilled(tests(true, false))).toBe('one grand ambition')
    expect(grandFulfilled(tests(true, true, false))).toBe('two grand ambitions')
    expect(grandFulfilled(tests(true, true, true))).toBe('three grand ambitions')
    expect(grandFulfilled(tests(true))).toBe('one grand ambition')
  })
})

describe('the build of the Act II Resolution card', () => {
  it('is asked on the Flagship board, and the map says whose and what becomes of it', () => {
    const build = (slot: string, piece: string): Action => ({ type: 'campaign/flagship-build', faction: 'yellow', slot, row: 'upgrade', piece, anywhere: true, then: STOP })
    const prompt = `Pathfinder: build 1 Upgrade or Armor on your Flagship board, in any slot. It arrives damaged, as blue controls ${FAR}, and the Intermission destroys it`
    const cont = { kind: 'ask', faction: 'yellow', prompt, actions: [build('hull', 'City'), build('hull', 'Starport')] } as Continue
    expect(surfaceFor(cont)).toBe('map')
    expect(flagshipPicks(cont, 'yellow')!.builds!.size).toBe(1)
    expect(flagshipPicks(cont, 'blue')).toBeUndefined()
    const html = draw(Board, { state: table(), cont })
    expect(plain(html)).toContain(`Pathfinder — build 1 Upgrade or Armor on your Flagship board, in any slot. It arrives damaged, as blue controls ${FAR}, and the Intermission destroys it`)
    expect(html).not.toContain('hint-out')
    expect(plain(html)).not.toContain('no ships left')
  })
})
