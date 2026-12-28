/**
 * The Pacifist kept into Act III on the screen (docs/30 PR L12): Empathy for All by the map, on the
 * Empire sheet, in the map's hover and wherever a harm is about to provoke Outrage; Forgive in the
 * Summit's window; and who gains the last of the Psionic by Rebuke of the Empaths.
 *
 * Each is the rules' own state or question, rendered to markup with no browser.
 */

import { FATE_ACTS, campaignOptions, campaignRegistry, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  provokeOutrage,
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
import { AmbitionTrack } from '../src/components/AmbitionTrack.js'
import { AskModal } from '../src/components/AskModal.js'
import { AskStrip } from '../src/components/AskStrip.js'
import { Battle } from '../src/components/Battle.js'
import { Board } from '../src/components/Board.js'
import { EmpathyPanel, empathyNote } from '../src/components/Empathy.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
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

/** Yellow the Pacifist in Act III, nobody a regent, the map and the boards bare. */
function table(setUp = true): GameState {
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
      fates: { red: 'overlord', yellow: 'pacifist', blue: 'guardian', white: 'judge' },
      objectives: {},
      regents: [],
      firstRegent: undefined,
      council: 'decided',
      laws: [],
      edicts: [],
      monopolies: {},
    },
  )
  return setUp ? FATE_ACTS.pacifist[3]!.setUp(before, 'yellow', STOP).state : before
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
const planet = (state: GameState, r: Resource): SystemId => state.board.systems.find((s) => !systemInfo(s).isGate && systemInfo(s).resource === r)!
const shipOf = (state: GameState, s: SystemId, color: ColorId): string =>
  contentsOf(state.figures, Location.system(s)).find((id) => parseFigureId(id).color === color)!

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
const noop = (): void => {}

/** Red, with a Fuel, and blue at a Fuel planet. */
function near(ships = 2): { state: GameState; s: SystemId } {
  const base = having(table(), 'red', 0, 'Fuel')
  const s = planet(base, 'Fuel')
  return { state: put(put(base, 'red', 'Ship', s, ships), 'blue', 'Ship', s), s }
}

describe('Empathy for All, to read', () => {
  it('has a button by the map while it is in force, and what it does', () => {
    expect(empathyNote(table(false))).toBeUndefined()
    expect(draw(EmpathyPanel, { state: table(false) })).toBe('')
    expect(draw(EmpathyPanel, { state: table() })).toContain('Empathy for All')
    expect(empathyNote(table())).toMatch(/^A player who battles, hits, damages or destroys anything at a planet provokes Outrage of its type/)
    expect(draw(AmbitionTrack, { state: table(), onEmpire: noop })).toContain('Empathy for All')
    expect(draw(AmbitionTrack, { state: table(false), onEmpire: noop })).not.toContain('Empathy for All')
  })

  it('is with the laws on the Empire sheet, and Reconcile with the Outraged is a card for the Summit there', () => {
    const sheet = draw(EmpireSheetBody, { state: table(), onArt: noop, onFate: noop })
    expect(sheet).toContain('f14/f14-09.webp')
    expect(sheet).toContain('f14/f14-11.webp')
    expect(sheet).toContain('Reconcile with the Outraged')
    expect(draw(EmpireSheetBody, { state: table(false), onArt: noop, onFate: noop })).not.toContain('f14/f14-09.webp')
  })

  it("is in the map's hover, by whose harm there provokes Outrage", () => {
    const { state, s } = near()
    expect(systemControl(state, s).empathic).toEqual(['red'])
    expect(plain(draw(SystemFacts, { state, system: s }))).toContain('Harm here Outrages')
    const none = planet(state, 'Relic')
    expect(systemControl(state, none).empathic).toBeUndefined()
    expect(plain(draw(SystemFacts, { state, system: none }))).not.toContain('Outrages')
    expect(systemControl(having(table(false), 'red', 0, 'Fuel'), s).empathic).toBeUndefined()
  })
})

describe('Empathy for All, before the harm', () => {
  const NOTE = 'Empathy for All: you have Fuel , the type of this planet. This attack provokes Fuel Outrage, hits or none.'
  const window = (r: RuleResult): string => plain(draw(Battle, { state: r.state, cont: r.continue })).replace('Fuel,', 'Fuel ,')

  it('is said as the dice are gathered, and as the enemy is chosen', () => {
    const { state, s } = near()
    const dice = run(state, { type: 'battle/target', faction: 'red', system: s, enemy: 'blue', then: STOP })
    expect(actions(dice)[0]!.type).toBe('battle/roll')
    expect(window(dice)).toContain(NOTE)
    const two = run(put(state, 'white', 'Ship', s), { type: 'battle/system', faction: 'red', system: s, then: STOP })
    expect(actions(two)[0]!.type).toBe('battle/target')
    expect(window(two)).toContain(NOTE)
    // Blue has no Fuel.
    const theirs = run({ ...state, current: 'blue' }, { type: 'battle/target', faction: 'blue', system: s, enemy: 'red', then: STOP })
    expect(window(theirs)).not.toContain('Empathy for All')
  })

  const ask = (...offers: Action[]): Continue => ({ kind: 'ask', faction: 'red', actions: offers, prompt: 'Choose' }) as Continue

  it("is on a Martyr's button, with the law that provokes it", () => {
    const { state, s } = near()
    const martyr = { type: 'action/martyr', faction: 'red', system: s, martyr: shipOf(state, s, 'red'), victim: shipOf(state, s, 'blue'), label: 'Theirs', then: STOP }
    const strip = draw(AskStrip, { state, cont: ask(martyr), onNewGame: noop })
    expect(strip).toContain('title="Theirs — Outrage: Fuel (Empathy for All)">Theirs — Outrage: Fuel</button>')
  })

  it("is on Break World's row, and in the hints for a Harvest and Galactic Rifles", () => {
    const { state, s } = near()
    const hammer = withCampaignState(state, { hammer: { token: s, repaired: [] } as never })
    expect(altCost(hammer, 'red', { id: 'break', on: 'Battle' })).toBe('instead of a Battle, and Empathy for All provokes Outrage: Fuel')
    expect(altCost(hammer, 'blue', { id: 'break', on: 'Battle' })).toBe('instead of a Battle')
    const reap = { type: 'campaign/reap', faction: 'red', system: s, label: s, then: STOP }
    expect(plain(draw(Board, { state, cont: ask(reap) }))).toContain(`Harvest — click a system. Outrage in ${s}, before the gain`)
    const from = state.board.systems.find((x) => systemInfo(x).isGate)!
    const fire = { type: 'rifles/roll', faction: 'red', from, at: s, system: s, enemy: 'blue', label: 'blue', then: STOP }
    const hint = plain(draw(Board, { state, cont: ask(fire) }))
    expect(hint).toContain(`Galactic Rifles — click a system. Outrage in ${s}`)
  })
})

describe("Forgive, in the Summit's window", () => {
  /** Blue Outraged of Fuel and Relic, and a Psionic of red's. */
  const angry = (monopolist?: FactionId): GameState => {
    const base = provokeOutrage(provokeOutrage(having(table(), 'red', 0, 'Psionic'), 'blue', 'Fuel'), 'blue', 'Relic')
    return monopolist === undefined ? base : withCampaignState(base, { monopolies: { Psionic: monopolist } })
  }
  const body = (r: RuleResult): string => draw(SummitBody, { state: r.state, cont: r.continue })
  const called = (state: GameState): RuleResult => run(state, { type: 'campaign/summit-call', faction: 'red', then: STOP })
  const PARDON = 'Forgive blue without their consent (1 Psionic, given to them)'

  it('is among the actions to add to a deal, on the side of the Outrage', () => {
    const deal = chose(chose(called(angry()), 'Open the Negotiations'), 'Offer blue a deal')
    const html = body(deal)
    expect(plain(html)).toMatch(/Outrage to Forgive 2/)
    expect(plain(html)).toContain("blue's Fuel Outrage, and the agent on it")
    const added = body(chose(deal, "red forgives blue's Fuel Outrage"))
    expect(added).toMatch(/sm-given[\s\S]*blue's Fuel Outrage, and the agent on it[\s\S]*sm-take/)
    expect(plain(added)).toMatch(/Outrage to Forgive 1/)
  })

  it('is a Call to Order action, and then each Outrage with its price', () => {
    const order = called(angry())
    expect(body(order)).toContain(PARDON)
    const which = chose(order, PARDON)
    const html = body(which)
    expect(plain(html)).toContain('red forgives blue')
    expect(html.match(/class="sm-add"/g)).toHaveLength(2)
    expect(plain(html).match(/1 Psionic/g)).toHaveLength(2)
    // Every option is drawn once, and the way back.
    expect(html).not.toContain('am-others')
    expect(plain(html)).toContain('Back')
  })

  it('says whose consent the gift needs, and shows that player the Monopoly', () => {
    const which = chose(called(angry('white')), PARDON)
    expect(plain(body(which))).toContain('1 Psionic if white consents')
    const waiting = chose(which, "red forgives blue's Fuel Outrage (1 Psionic, if white consents)")
    const html = body(waiting)
    expect(html).toContain('f03/f03-16.webp')
    expect(plain(html)).toContain('red would give blue 1 Psionic, to Forgive their Fuel Outrage and take the agent on it.')
    expect(plain(html)).toContain('It needs your consent, as you have the Psionic Monopoly. Nothing is given if you refuse.')
  })

  it('is apart from what a rival would give, where Return Favors would have them Forgive the caller', () => {
    const base = provokeOutrage(having(table(), 'blue', 1, 'Relic'), 'red', 'Fuel')
    const pile = 'favors:red'
    let { figures } = base
    if (!figures.contents.has(pile)) figures = register(figures, pile)
    for (const id of contentsOf(figures, Location.reserve('blue')).filter((x) => parseFigureId(x).piece === 'Agent').slice(0, 2)) figures = move(figures, id, pile)
    const list = chose(called({ ...base, figures }), 'Return Favors to blue (2 held)')
    const text = plain(body(list))
    expect(text).toContain('blue gives red')
    expect(text).toMatch(/blue forgives red red's Fuel Outrage, and the agent on it 1 Favor/)
  })
})

describe('Rebuke of the Empaths, on the screen', () => {
  it('asks who gains the few Psionic left, by name', () => {
    let state = table()
    let { resources } = state
    resources = register(resources, 'test:gone')
    for (const id of supplyOf(resources, 'Psionic').slice(0, 4)) resources = move(resources, id, 'test:gone')
    state = { ...state, resources, declared: [{ ambition: 'Empath', marker: { high: 5, low: 3 }, round: 1 }] }
    const r = run(state, { type: 'campaign/rebuke-of-the-empaths', then: STOP })
    const text = plain(draw(AskModal, { state: r.state, cont: r.continue }))
    expect(text).toContain('Rebuke of the Empaths')
    expect(text).toContain('Gain 1 Psionic yourself')
    expect(actions(r)).toHaveLength(4)
  })
})
