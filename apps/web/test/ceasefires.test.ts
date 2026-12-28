/**
 * The Peacekeeper kept into Act III on the screen (docs/30 PR L13): the Ceasefire tokens on the map
 * and in its hover, the law on the Empire sheet, the Weapon asked for before a harm, the cluster
 * Empire Balks at Peace turns to War, and Broker Peace in the Summit's window.
 *
 * Each is the rules' own state or question, rendered to markup with no browser.
 */

import { FATE_ACTS, campaignOptions, campaignRegistry, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  ResourceSlot,
  TWISTED_PASSAGE,
  advance,
  applyExternal,
  breakGate,
  contentsOf,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  recordRulesVersion,
  register,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { altCost } from '../src/components/ActionTray.js'
import { AskModal } from '../src/components/AskModal.js'
import { AskStrip } from '../src/components/AskStrip.js'
import { Board } from '../src/components/Board.js'
import { EmpireSheetBody, ceasefiresNote } from '../src/components/EmpireSheet.js'
import { SummitBody } from '../src/components/SummitModal.js'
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
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${actions(r).map((a) => a['label']).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/**
 * Yellow the Peacekeeper in Act III, nobody a regent, the map and the boards bare, and these
 * clusters at Peace.
 */
function table(...calm: number[]): GameState {
  const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'founder' }) }))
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
    { ...r.state, figures, resources, courtCards, damaged: [], act: 3, chapter: 1, declared: [], lores: {}, outraged: {}, initiativeOrder: SEATS, current: 'red' },
    {
      fates: { red: 'overlord', yellow: 'peacekeeper', blue: 'guardian', white: 'judge' },
      objectives: {},
      regents: [],
      firstRegent: undefined,
      council: 'decided',
      laws: [],
      edicts: [],
    },
  )
  return withCampaignState(FATE_ACTS.peacekeeper[3]!.setUp(before, 'yellow', STOP).state, { peaceful: calm })
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve(color)).filter((f) => parseFigureId(f).piece === piece).slice(0, n)) {
    figures = move(figures, id, Location.system(s))
  }
  return { ...state, figures }
}
function having(state: GameState, f: FactionId, slot: number, r: Resource): GameState {
  return { ...state, resources: move(state.resources, supplyOf(state.resources, r)[0]!, ResourceSlot.citySlot(f, slot)) }
}
const gateOf = (state: GameState, cluster: number): SystemId =>
  state.board.systems.find((s) => systemInfo(s).cluster === cluster && systemInfo(s).isGate)!
const planetOf = (state: GameState, cluster: number): SystemId =>
  state.board.systems.find((s) => systemInfo(s).cluster === cluster && !systemInfo(s).isGate)!
const shipOf = (state: GameState, s: SystemId, color: ColorId): string =>
  contentsOf(state.figures, Location.system(s)).find((id) => parseFigureId(id).color === color)!

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
const noop = (): void => {}

const ask = (...offers: Action[]): Continue => ({ kind: 'ask', faction: 'red', actions: offers, prompt: 'Choose' }) as Continue

describe('the Ceasefires, to read', () => {
  const tokens = (html: string): string[] =>
    [...html.matchAll(/class="ceasefire-on-map" data-cluster="(\d)" data-side="(\w+)"/g)].map((m) => `${m[1]!} ${m[2]!}`).sort()

  it('has a token in the gate of each cluster, on its Peace or its War side', () => {
    const state = table(2, 5)
    const html = draw(Board, { state, cont: ask(STOP) })
    expect(tokens(html)).toEqual(['1 war', '2 peace', '3 war', '4 war', '5 peace', '6 war'])
    expect(html).toContain('figure/ceasefire-peace.webp')
    expect(html).toContain('Cluster 2 is at Peace: harm there costs a Weapon')
    const lawless = withCampaignState(state, { laws: [], peaceful: undefined })
    expect(tokens(draw(Board, { state: lawless, cont: ask(STOP) }))).toEqual([])
  })

  it('keeps the token of a cluster whose gate is broken', () => {
    const state = table(2)
    const board = breakGate(state.board, gateOf(state, 2))
    const broken = { ...state, board, figures: register(state.figures, Location.system(TWISTED_PASSAGE)) }
    expect(tokens(draw(Board, { state: broken, cont: ask(STOP) }))).toEqual(['1 war', '2 peace', '3 war', '4 war', '5 war', '6 war'])
  })

  it("says in the map's hover which it is, and who has the Weapon harm there costs", () => {
    const state = having(table(2), 'blue', 0, 'Weapon')
    const [calm, war] = [planetOf(state, 2), planetOf(state, 1)]
    expect([systemControl(state, calm).ceasefire, systemControl(state, war).ceasefire]).toEqual([['blue'], 'war'])
    expect(plain(draw(SystemFacts, { state, system: calm }))).toMatch(/Cluster At Peace Weapon to harm here/)
    const at = plain(draw(SystemFacts, { state, system: war }))
    expect(at).toContain('Cluster At War')
    expect(at).not.toContain('Weapon to')
    expect(plain(draw(SystemFacts, { state: table(2), system: calm }))).toMatch(/harm here —/)
    const lawless = withCampaignState(state, { laws: [], peaceful: undefined })
    expect(plain(draw(SystemFacts, { state: lawless, system: calm }))).not.toContain('Cluster')
  })

  it('is with the laws on the Empire sheet, says what is at Peace, and has its edicts and its Summit card there', () => {
    expect(ceasefiresNote(table(2, 4, 5))).toBe(
      'Clusters 2, 4 and 5 are at Peace. Harm there, except to Blight, costs a Weapon and turns the cluster to War.',
    )
    expect(ceasefiresNote(table(3))).toMatch(/^Cluster 3 is at Peace/)
    expect(ceasefiresNote(table())).toBe('No cluster is at Peace now.')
    const sheet = draw(EmpireSheetBody, { state: table(2), onArt: noop, onFate: noop })
    for (const n of ['08', '09', '10', '11']) expect(sheet, n).toContain(`f15/f15-${n}.webp`)
  })
})

describe('the Weapon that harm costs', () => {
  /** Red with ships at a planet of cluster 2, at Peace, beside blue's, and these resources. */
  function near(...kinds: Resource[]): { state: GameState; s: SystemId } {
    const base = kinds.reduce((next, r, i) => having(next, 'red', i, r), table(2))
    const s = planetOf(base, 2)
    return { state: put(put(base, 'red', 'Ship', s, 2), 'blue', 'Ship', s), s }
  }

  it('is asked for in a window that names the cluster, with a way out', () => {
    const { state, s } = near('Weapon')
    const r = run(state, { type: 'battle/system', faction: 'red', system: s, then: STOP })
    const html = draw(AskModal, { state: r.state, cont: r.continue })
    expect(plain(html)).toMatch(/Ceasefire .*Cluster 2 is at Peace/)
    expect(html).toContain('icon/weapon.webp')
    expect(plain(html)).toContain('Cancel')
  })

  it("is on a Martyr's button and on Break World's row, before either is taken", () => {
    const { state, s } = near('Weapon')
    const martyr = { type: 'action/martyr', faction: 'red', system: s, martyr: shipOf(state, s, 'red'), victim: shipOf(state, s, 'blue'), label: 'Theirs', then: STOP }
    const strip = (of: GameState): string => draw(AskStrip, { state: of, cont: ask(martyr), onNewGame: noop })
    expect(strip(state)).toContain('title="Theirs — costs 1 Weapon (Ceasefires)">Theirs — costs 1 Weapon</button>')
    expect(strip(withCampaignState(state, { peaceful: [] }))).toContain('>Theirs</button>')
    const built = withCampaignState(put(state, 'blue', 'Starport', s), { hammer: { token: s, repaired: [] } as never })
    expect(altCost(built, 'red', { id: 'break', on: 'Battle' })).toBe('instead of a Battle, and 1 Weapon, as the cluster is at Peace')
    expect(altCost(withCampaignState(built, { peaceful: [] }), 'red', { id: 'break', on: 'Battle' })).toBe('instead of a Battle')
  })
})

describe('Empire Balks at Peace, on the map', () => {
  it('lights every system of a cluster on offer, with Leave them at Peace on the hint bar', () => {
    const base = table(2, 3)
    const ships = [gateOf(base, 2), planetOf(base, 2)].reduce((next, s) => put(next, 'empire', 'Ship', s), base)
    const state = withCampaignState(ships, { regents: ['red'], firstRegent: 'red', policy: 'war' })
    const r = run(state, { type: 'campaign/empire-balks', then: STOP })
    const html = draw(Board, { state: r.state, cont: r.continue })
    expect(plain(html)).toContain('Empire Balks at Peace — click a cluster to turn it to War')
    expect(plain(html)).toContain('Leave them at Peace')
    expect(html.match(/class="sys-target"/g)).toHaveLength(state.board.systems.filter((s) => systemInfo(s).cluster === 2).length)
  })
})

describe("Broker Peace, in the Summit's window", () => {
  const body = (r: RuleResult): string => draw(SummitBody, { state: r.state, cont: r.continue })
  /**
   * Red and blue with a system each of cluster 3, a Favor of blue's held by red, and the floor
   * red's.
   */
  function floor(): RuleResult {
    const base = table(1)
    let state = put(put(base, 'red', 'Ship', planetOf(base, 3)), 'blue', 'Ship', gateOf(base, 3))
    const pile = 'favors:red'
    let { figures } = state
    if (!figures.contents.has(pile)) figures = register(figures, pile)
    figures = move(figures, contentsOf(figures, Location.reserve('blue')).find((x) => parseFigureId(x).piece === 'Agent')!, pile)
    state = { ...state, figures }
    return chose(run(state, { type: 'campaign/summit-call', faction: 'red', then: STOP }), 'Open the Negotiations')
  }
  const BROKER = 'Broker Peace in cluster 3, with the consent of others'

  it('is at the floor, a button to a cluster', () => {
    const html = body(floor())
    expect(html).toContain(BROKER)
    expect(html).not.toContain('am-others')
  })

  it('shows who controls the cluster, with a button to ask each and one to return a Favor', () => {
    const r = chose(floor(), BROKER)
    const text = plain(body(r))
    expect(text).toMatch(/red 1 system You blue 1 system Ask Return 1 Favor/)
    expect(text).toContain('Cluster 3 turns to Peace with the consent of players who control 2 of its systems between them.')
    expect(text).toContain('Back')
    expect(body(r)).not.toContain('am-others')
    const refused = chose(chose(r, 'Ask blue for their consent'), 'Refuse your consent')
    expect(plain(body(refused))).toMatch(/blue 1 system Refused Return 1 Favor/)
    expect(plain(body(refused))).toContain('Give up')
  })

  it('shows a player asked the same, with their two answers', () => {
    const asked = chose(chose(floor(), BROKER), 'Ask blue for their consent')
    const html = body(asked)
    expect(plain(html)).toMatch(/red 1 system Asks for your consent blue 1 system You/)
    expect(html).toContain('<button class="sb-done">Consent</button>')
    expect(html).toContain('<button class="da-ghost">Refuse your consent</button>')
    expect(html).not.toContain('am-others')
  })

  it('may be put in a deal, under its own heading', () => {
    const deal = chose(floor(), 'Offer blue a deal')
    expect(plain(body(deal))).toMatch(/Broker Peace 1/)
    const added = body(chose(deal, 'red and blue broker Peace in cluster 3'))
    expect(added).toMatch(/sm-given[\s\S]*ceasefire-peace[\s\S]*Peace in cluster 3[\s\S]*sm-take/)
  })
})
