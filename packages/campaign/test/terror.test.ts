/**
 * The cards the Partisan's Act II Resolution card carries into Act III (docs/30 section 5.2, PR
 * L2): Guilds Decry Terror and the Diplomatic Fiasco it attaches to the Imperial Council, Terror
 * Strike, and the two Unions of the failed side (`terror.ts`, `court.ts`).
 */

import {
  CourtPile,
  Location,
  PASSAGE_STORMS,
  ResourceSlot,
  TERROR_STRIKE,
  TWISTED_PASSAGE,
  UNHANDLED,
  advance,
  applyExternal,
  attachedCards,
  contentsOf,
  figureId,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  recordRulesVersion,
  register,
  slotsOf,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COUNCIL_SLOT,
  GUILDS_DECRY_TERROR,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  resolutionApplies,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { COURT_SCRAP } from '../src/effects.js'
import { BoardSlot, SLOTS } from '../src/flagship.js'
import { resolveFate } from '../src/resolution.js'
import { edictInForce } from '../src/state.js'

import { readOn, rolled } from './read-on.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const FIASCO = 'cc13'
const HEX: SystemId = '5-Hex'

const STOP: Action = { type: 'test/stop' }
const terminal: RuleModule = {
  id: 'test-terminal',
  perform: (state, action) =>
    action.type === 'test/stop'
      ? { state, continue: { kind: 'ask', faction: 'red', actions: [{ ...STOP, label: 'Stop' }] } }
      : { state, continue: UNHANDLED },
}
const registry = campaignRegistry().register(terminal)

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => actions(r).some((a) => a.type === 'test/stop')
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const deckOf = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())
const step = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

/** A table in `act`: red the Partisan, no Outrage, all pieces in supply, no Court card held. */
function table(act = 3, rulesVersion?: number, players = 4): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, courtCards, resources } = r.state
  for (const [id, where] of r.state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state: GameState = {
    ...r.state,
    figures,
    courtCards,
    resources,
    damaged: [],
    act,
    chapter: 1,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(seats.map((f) => [f, 0])),
    initiativeOrder: seats,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, { fates: { ...campaignState(state).fates, red: 'partisan' }, objectives: {}, regents: [], firstRegent: undefined })
}

/** A Court card in a slot of the row, with what was there under the deck, or in any pile. */
function row(state: GameState, slot: number, card: string): GameState {
  const pile = CourtPile.slot(slot)
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, pile)]) courtCards = move(courtCards, id, CourtPile.deck())
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
}
function to(state: GameState, pile: string, card: string): GameState {
  const held = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: held.at.has(card) ? move(held, card, pile) : place(held, [card], pile) }
}

/** `n` pieces from a color's supply, somewhere, damaged or not. */
function put(state: GameState, where: string, color: ColorId, piece: string, damaged = false, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color))
    .filter((id) => parseFigureId(id).piece === piece && !state.damaged.includes(id))
    .slice(0, n)
  if (ids.length < n) throw new Error(`${color} has ${ids.length} ${piece} in supply, not ${n}`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const on = (s: SystemId): string => Location.system(s)
const outrage = (state: GameState, faction: FactionId, ...types: Resource[]): GameState => ({
  ...state,
  outraged: { ...state.outraged, [faction]: types },
})
const pieces = (state: GameState, s: SystemId): string[] =>
  contentsOf(state.figures, on(s))
    .map((id) => `${parseFigureId(id).color} ${parseFigureId(id).piece}`)
    .sort()
const worn = (state: GameState): FigureId[] => state.damaged.filter((id) => state.figures.at.get(id)?.startsWith('system:') === true)

/** The type of `HEX`, a planet of another type, and a gate. */
const TYPE = planetResource(table(), HEX)!
const ELSEWHERE = table().board.systems.find((s) => ![undefined, TYPE].includes(planetResource(table(), s)))!
const OTHER_TYPE = planetResource(table(), ELSEWHERE)!
const GATE: SystemId = '5-Gate'

const crises = (state: GameState, slots: readonly number[]): RuleResult =>
  step(rolled(state), { type: 'campaign/court-crises', slots, then: STOP })

describe("the Partisan's Act II Resolution card", () => {
  const resolved = (left: number, rulesVersion?: number): GameState =>
    resolveFate(withCampaignState(table(2, rulesVersion), { objectives: { red: left } }), 'red')

  it('completed: adds the edict and two Terror Strikes, and scraps the Unions', () => {
    const state = resolved(0)
    expect(resolutionOf(state, 'red')).toMatchObject({ fate: 'partisan', act: 2, completed: true, applied: true })
    expect(edictInForce(state, GUILDS_DECRY_TERROR)).toBe(true)
    expect([TERROR_STRIKE, 'f06-21'].map((card) => at(state, card))).toEqual([CourtPile.deck(), CourtPile.deck()])
    expect(['f06-22', 'f06-23'].map((card) => at(state, card))).toEqual([COURT_SCRAP, COURT_SCRAP])
  })

  it('failed: loses the Power, adds the Unions, and scraps the rest', () => {
    const state = resolved(4)
    expect(resolutionOf(state, 'red')).toMatchObject({ completed: false, applied: true })
    expect(state.power['red']).toBe(-4)
    expect(edictInForce(state, GUILDS_DECRY_TERROR)).toBe(false)
    expect(['f06-22', 'f06-23'].map((card) => at(state, card))).toEqual([CourtPile.deck(), CourtPile.deck()])
    expect([GUILDS_DECRY_TERROR, TERROR_STRIKE, 'f06-21'].map((card) => at(state, card))).toEqual([COURT_SCRAP, COURT_SCRAP, COURT_SCRAP])
  })

  it('is applied from version 46, and only said in a game begun before', () => {
    expect([45, 46].map((v) => resolutionApplies('partisan', 2, v))).toEqual([false, true])
    const old = resolved(0, 45)
    expect(edictInForce(old, GUILDS_DECRY_TERROR)).toBe(false)
    expect(at(old, TERROR_STRIKE)).toBeUndefined()
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })
})

describe('Guilds Decry Terror', () => {
  const inForce = (state: GameState): GameState =>
    withCampaignState(state, { edicts: [GUILDS_DECRY_TERROR], council: 'decided' })
  const decry = (state: GameState): RuleResult => step(state, { type: 'campaign/guilds-decry-terror', then: STOP })

  it('finds Diplomatic Fiasco in the deck, attaches it to the Council in session, and shuffles', () => {
    const state = inForce(to(table(), CourtPile.deck(), FIASCO))
    const r = decry(state)
    expect(stopped(r)).toBe(true)
    expect(attachedCards(r.state, COUNCIL_SLOT)).toEqual([FIASCO])
    expect(campaignState(r.state).council).toBe('in session')
    expect([...deckOf(r.state)].sort()).toEqual(deckOf(state).filter((id) => id !== FIASCO).sort())
    expect(deckOf(r.state)).not.toEqual(deckOf(state).filter((id) => id !== FIASCO))
    expect(said(state, r.state)).toEqual([
      'Guilds Decry Terror: Diplomatic Fiasco was found in the Court deck and attached to the Imperial Council, which is in session',
      'Guilds Decry Terror: the Court deck was shuffled',
    ])
  })

  it("does nothing with it in the Court, on a card there, on the Council, or as the Advocate's printing", () => {
    const others = [
      row(table(), 2, FIASCO),
      to(row(table(), 2, 'bc01'), CourtPile.attached(2), FIASCO),
      to(table(), CourtPile.attached(COUNCIL_SLOT), FIASCO),
      row(to(table(), CourtPile.deck(), FIASCO), 1, 'f04-10'),
    ]
    for (const before of others) {
      const state = inForce(before)
      const after = decry(state).state
      expect(said(state, after)).toEqual(['Guilds Decry Terror: Diplomatic Fiasco is in the Court, so nothing happens'])
      expect(campaignState(after).council).toBe('decided')
      expect(after.courtCards).toEqual(state.courtCards)
    }
  })

  it('does nothing with it in the discard pile or scrapped', () => {
    for (const pile of [CourtPile.discard(), COURT_SCRAP]) {
      const state = inForce(to(table(), pile, FIASCO))
      const after = decry(state).state
      expect(said(state, after)).toEqual(['Guilds Decry Terror: Diplomatic Fiasco is not in the Court deck, so nothing happens'])
      expect([at(after, FIASCO), campaignState(after).council]).toEqual([pile, 'decided'])
    }
  })

  it("keeps a card attached to the Council already, and finds the Advocate's printing in the deck", () => {
    const state = to(to(table(), CourtPile.discard(), FIASCO), CourtPile.deck(), 'f04-10')
    const after = decry(inForce(to(state, CourtPile.attached(COUNCIL_SLOT), 'bc01'))).state
    expect(attachedCards(after, COUNCIL_SLOT)).toEqual(['bc01', 'f04-10'])
  })

  it('resolves among the Edicts by its number, 75, and only while it is in the booklet', () => {
    const base = to(table(3, undefined, 2), CourtPile.deck(), FIASCO)
    const edicts = (state: GameState): RuleResult => readOn(step(state, { type: 'campaign/edicts', then: STOP }), registry)
    const both = withCampaignState(base, { edicts: [GUILDS_DECRY_TERROR, 'f18-07'], council: 'decided' })
    expect(edicts(both).state.log.some((l) => l.startsWith('Guilds Decry Terror: '))).toBe(true)
    expect(edicts(withCampaignState(base, { council: 'decided' })).state.log.some((l) => l.startsWith('Guilds Decry Terror: '))).toBe(false)
  })
})

describe('Diplomatic Fiasco attached to the Imperial Council', () => {
  /** White has 2 Guild cards and 1 agent in supply, red 1 and none; blue has an agent there. */
  function attached(): GameState {
    let state = to(table(), CourtPile.attached(COUNCIL_SLOT), FIASCO)
    for (const [f, cards] of [['white', ['bc01', 'bc02']], ['red', ['bc03']]] as const) {
      for (const card of cards) state = to(state, CourtPile.secured(f), card)
    }
    for (const [f, keep] of [['white', 1], ['red', 0]] as const) {
      const agents = contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent')
      let { figures } = state
      for (const id of agents.slice(keep)) figures = move(figures, id, Location.captives('yellow'))
      state = { ...state, figures }
    }
    return withCampaignState(put(state, Location.court(COUNCIL_SLOT), 'blue', 'Agent', false, 2), { council: 'in session' })
  }

  it('has its Crisis with the others, first, and is buried with the agents left on the Council', () => {
    const state = attached()
    const r = step(rolled(state), { type: 'campaign/crises', struck: [], then: STOP })
    const steps: string[] = []
    let next = r
    while (!stopped(next)) {
      const now = campaignState(next.state).step
      if (now?.kind === 'court' && steps.at(-1) !== now.card) steps.push(now.card)
      const discard = actions(next).find((a) => a.type === 'campaign/fiasco-discard')
      if (discard !== undefined) expect(asked(next)).toBe('white')
      next = applyExternal(next, discard ?? actions(next)[0]!, registry)
    }
    expect(steps[0]).toBe(FIASCO)
    expect(at(next.state, FIASCO)).toBe(CourtPile.deck())
    expect(attachedCards(next.state, COUNCIL_SLOT)).toEqual([])
    expect(contentsOf(next.state.courtCards, CourtPile.secured('white'))).toHaveLength(1)
    expect(contentsOf(next.state.courtCards, CourtPile.secured('red'))).toEqual([])
    expect(contentsOf(next.state.figures, Location.court(COUNCIL_SLOT))).toHaveLength(2)
    expect(campaignState(next.state).council).toBe('in session')
  })

  it('goes before Passage Storms, attached there too, whichever came first', () => {
    for (const order of [[FIASCO, PASSAGE_STORMS], [PASSAGE_STORMS, FIASCO]]) {
      const base = table()
      let state: GameState = { ...base, figures: register(base.figures, on(TWISTED_PASSAGE)) }
      for (const card of order) state = to(state, CourtPile.attached(COUNCIL_SLOT), card)
      state = withCampaignState(rolled(state), {
        passages: { exit: 'Arrow', stopping: false, storming: undefined, stormsAttached: true, stormsResume: undefined },
      })
      const seen: string[] = []
      let r = step(state, { type: 'campaign/court-crises', slots: [COUNCIL_SLOT], storms: true, then: STOP })
      while (!stopped(r)) {
        const now = campaignState(r.state).step
        if (now?.kind === 'court') seen.push(now.card)
        r = applyExternal(r, actions(r)[0]!, registry)
      }
      expect(seen).toEqual([FIASCO, PASSAGE_STORMS])
    }
  })

  it.each(['action/secure', 'action/ransack'])('is taken with the Council by %s: the Rivals resolve it, and it is buried', (type) => {
    const state = { ...attached(), current: 'blue' as FactionId }
    const r = step(state, { type, faction: 'blue', slot: COUNCIL_SLOT, then: STOP })
    // White has one more Guild card than agents, and picks. Red has none to keep, and is not asked.
    expect(asked(r)).toBe('white')
    expect(labels(r).every((l) => String(l).startsWith('Discard '))).toBe(true)
    const done = applyExternal(r, actions(r)[0]!, registry)
    expect(stopped(done)).toBe(true)
    expect(done.state.log).toContain('blue also took Diplomatic Fiasco, attached to it')
    expect(done.state.log.some((l) => l.startsWith('Diplomatic Fiasco: blue has '))).toBe(false)
    expect(deckOf(done.state).at(-1)).toBe(FIASCO)
    expect(campaignState(done.state)).toMatchObject({ council: 'decided', councilSecuredBy: 'blue' })
  })
})

describe('Terror Strike', () => {
  /** Damaged and fresh pieces at a planet of blue's Outraged type, at another, and at a gate. */
  function struck(): GameState {
    let state = outrage(row(table(), 2, TERROR_STRIKE), 'blue', TYPE)
    for (const s of [HEX, ELSEWHERE, GATE]) {
      for (const f of ['red', 'white'] as const) state = put(put(state, on(s), f, 'Ship', true, 2), on(s), f, 'Ship')
      state = put(put(state, on(s), 'empire', 'Ship', true), on(s), 'blights', 'Blight', true)
    }
    return put(put(state, on(HEX), 'red', 'City', true), on(HEX), 'white', 'Starport', true)
  }

  it('destroys every damaged piece at planets of an Outraged type, for nobody, and goes back in the deck', () => {
    const state = struck()
    const r = readOn(crises(state, [2]), registry)
    expect(stopped(r)).toBe(true)
    expect(pieces(r.state, HEX)).toEqual(['red Ship', 'white Ship'])
    for (const s of [ELSEWHERE, GATE]) expect(pieces(r.state, s)).toEqual(pieces(state, s))
    expect(r.state.damaged).toEqual(state.damaged.filter((id) => state.figures.at.get(id) !== on(HEX)))
    for (const f of SEATS) expect(contentsOf(r.state.figures, Location.trophies(f))).toEqual([])
    expect(r.state.outraged).toEqual(state.outraged)
    expect(contentsOf(r.state.courtCards, CourtPile.slot(2))).toHaveLength(1)
    expect([...deckOf(r.state), ...contentsOf(r.state.courtCards, CourtPile.slot(2))]).toContain(TERROR_STRIKE)
    expect(r.state.log).toContain(
      `Terror Strike: at the ${TYPE} planets, destroyed 2 red ships, 2 white ships, Imperial ship, Blight, red city, white starport in ${HEX}`,
    )
    expect(r.state.log).toContain('Terror Strike was shuffled into the Court deck')
  })

  it('reads the Outrage of every player, together', () => {
    const state = outrage(struck(), 'white', OTHER_TYPE)
    const r = readOn(crises(state, [2]), registry)
    expect([HEX, ELSEWHERE].map((s) => pieces(r.state, s))).toEqual([['red Ship', 'white Ship'], ['red Ship', 'white Ship']])
    expect(worn(r.state).every((id) => r.state.figures.at.get(id) === on(GATE))).toBe(true)
  })

  it('does nothing to the map with no Outrage, or no damaged piece, and is shuffled in all the same', () => {
    const calm = { ...struck(), outraged: {} }
    const r = readOn(crises(calm, [2]), registry)
    expect(r.state.figures).toEqual(calm.figures)
    expect(r.state.log).toContain('Terror Strike: no player has Outrage, so nothing is destroyed')
    expect(r.state.log).toContain('Terror Strike was shuffled into the Court deck')
    const fresh = readOn(crises({ ...struck(), damaged: [] }, [2]), registry)
    expect(fresh.state.log).toContain(`Terror Strike: no damaged piece at the ${TYPE} planets to destroy`)
  })

  it('stops on what it did, with the systems marked', () => {
    const r = crises(struck(), [2])
    expect(actions(r).map((a) => a.type)).toEqual(['campaign/event-continue'])
    expect(campaignState(r.state).step).toMatchObject({ kind: 'court', card: TERROR_STRIKE, slot: 2, systems: [HEX] })
  })

  it('has the owner of a city it destroyed see to their slots, in the Crisis and secured', () => {
    // Red's city covers a slot again, and there is a resource in each of their open ones.
    const state = struck()
    const open = slotsOf(state, 'red')
    let { resources } = state
    for (const slot of open) resources = move(resources, contentsOf(resources, ResourceSlot.supply('Fuel'))[0]!, slot)
    const full: GameState = { ...state, resources }
    const crisis = crises(full, [2])
    expect(asked(crisis)).toBe('red')
    expect(actions(crisis).every((a) => a.type.startsWith('resources/'))).toBe(true)
    const secured = step({ ...full, current: 'white' }, { type: 'action/secure', faction: 'white', slot: 2, then: STOP })
    expect(asked(secured)).toBe('red')
    expect(actions(secured).every((a) => a.type.startsWith('resources/'))).toBe(true)
  })

  it('sends the agents on it home', () => {
    const state = put(struck(), Location.court(2), 'white', 'Agent', false, 2)
    const r = readOn(crises(state, [2]), registry)
    expect(contentsOf(r.state.figures, Location.court(2))).toEqual([])
    expect(contentsOf(r.state.figures, Location.reserve('white')).filter((id) => parseFigureId(id).piece === 'Agent')).toHaveLength(
      contentsOf(state.figures, Location.reserve('white')).filter((id) => parseFigureId(id).piece === 'Agent').length + 2,
    )
  })

  it.each([TERROR_STRIKE, 'f06-21'])("secured (%s), spares the securer's own pieces, and is not discarded", (card) => {
    const state = { ...put(row(struck(), 2, card), Location.court(2), 'red', 'Agent'), current: 'red' as FactionId }
    const r = step(state, { type: 'action/secure', faction: 'red', slot: 2, then: STOP })
    expect(stopped(r)).toBe(true)
    expect(pieces(r.state, HEX)).toEqual(['red City', 'red Ship', 'red Ship', 'red Ship', 'white Ship'])
    for (const s of [ELSEWHERE, GATE]) expect(pieces(r.state, s)).toEqual(pieces(state, s))
    // Nobody harmed anyone: no Trophies, and no Outrage for the pieces.
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([])
    expect(r.state.outraged).toEqual(state.outraged)
    expect(deckOf(r.state)).toContain(card)
  })

  it("counts the securer's own Outrage, and says so when only their own pieces are damaged", () => {
    const alone = outrage(put(row(table(), 2, TERROR_STRIKE), on(HEX), 'red', 'Ship', true), 'red', TYPE)
    const r = step({ ...alone, current: 'red' }, { type: 'action/secure', faction: 'red', slot: 2, then: STOP })
    expect(pieces(r.state, HEX)).toEqual(['red Ship'])
    expect(r.state.log).toContain(`Terror Strike: no damaged piece but red's own at the ${TYPE} planets to destroy`)
    const other = step({ ...alone, current: 'white' }, { type: 'action/secure', faction: 'white', slot: 2, then: STOP })
    expect(pieces(other.state, HEX)).toEqual([])
  })

  it("destroys a Flagship's damaged Upgrades and Armor there, but not the securer's own", () => {
    let state = outrage(row(table(), 2, TERROR_STRIKE), 'blue', TYPE)
    for (const [f, s] of [['yellow', HEX], ['white', ELSEWHERE], ['red', HEX]] as const) {
      const hull = BoardSlot.upgrade(f, 'hull')
      const armor = BoardSlot.armor(f, 'hull')
      let figures = place(state.figures, [figureId(f, 'Flagship', 1)], on(s))
      for (const slot of SLOTS) figures = register(register(figures, BoardSlot.upgrade(f, slot)), BoardSlot.armor(f, slot))
      state = { ...state, figures }
      state = put(put(state, hull, f, 'City', true), armor, f, 'Starport')
    }
    const boards = (after: GameState): boolean[] =>
      (['yellow', 'white', 'red'] as const).map((f) => contentsOf(after.figures, BoardSlot.upgrade(f, 'hull')).length === 1)
    const crisis = readOn(crises(state, [2]), registry).state
    expect(boards(crisis)).toEqual([false, true, false])
    expect(contentsOf(crisis.figures, BoardSlot.armor('yellow', 'hull'))).toHaveLength(1)
    expect(crisis.log.some((l) => l.includes("yellow's Hull"))).toBe(true)
    const mine = step({ ...state, current: 'red' }, { type: 'action/secure', faction: 'red', slot: 2, then: STOP }).state
    expect(boards(mine)).toEqual([false, true, true])
  })
})
