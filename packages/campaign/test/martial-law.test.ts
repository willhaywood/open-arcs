/**
 * The Admiral kept for Act III, Martial Law, and both sides of their Act II Resolution card
 * (`monopoly-on-force.ts`, `control.ts` and `admiral-cards.ts`), PR L5 of docs/30: each of the
 * law's three rules for a Regent it binds, for one with Imperial Officers or Rogue Admirals and for
 * the Admiral; nine planets, with the First Regent's and without; the fleets, with damaged ships
 * and a Flagship; and Mass Uprising's Crisis.
 */

import {
  CourtPile,
  IMPERIAL_AUTHORITY,
  IMPERIAL_DEFECTORS,
  IMPERIAL_OFFICERS,
  Location,
  MASS_UPRISING,
  ROGUE_ADMIRALS,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  battleFleet,
  contentsOf,
  courtCard,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  rules,
  rulesOf,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COURT_SCRAP,
  FATE,
  FATE_ACTS,
  MARTIAL_LAW,
  PLANETS_TO_HOLD,
  barredFrom,
  boundByMartialLaw,
  campaignOptions,
  campaignRegistry,
  campaignState,
  commandersOf,
  commandsFleet,
  controls,
  fatesForSeats,
  gainFlagship,
  grandAmbitionsNow,
  isBuilt,
  planetsHeld,
  resolutionOf,
  shipsOnMap,
  withCampaignState,
} from '../src/index.js'
import type { StartingPieces } from '../src/index.js'
import { resolveFate } from '../src/resolution.js'

import { readOn, rolled } from './read-on.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
/** A planet, the next planet and the gate of cluster 2, and the next gate. */
const A = '2-Arrow'
const B = '2-Crescent'
const GATE = '2-Gate'
const NEXT = '3-Gate'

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
const offered = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const step = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const on = (s: SystemId): string => Location.system(s)
const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

/** What stands somewhere, as "red Ship" for each piece. */
const pieces = (state: GameState, where: string): string[] =>
  state.figures.contents.has(where)
    ? contentsOf(state.figures, where)
        .map((id) => `${parseFigureId(id).color} ${parseFigureId(id).piece}`)
        .sort()
    : []
const supply = (state: GameState, color: ColorId, piece: string): number =>
  pieces(state, Location.reserve(color)).filter((p) => p === `${color} ${piece}`).length

/** `act` with red the Admiral, before any setup: every piece and resource in supply. */
function table(act = 3, rulesVersion?: number, players = 4): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (offered(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, on(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of r.state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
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
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'admiral' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

/** `n` pieces from a color's supply, somewhere, damaged if asked. */
function put(state: GameState, where: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color))
    .filter((id) => parseFigureId(id).piece === piece)
    .slice(0, n)
  if (ids.length < n) throw new Error(`${color} has ${ids.length} ${piece} in supply, not ${n}`)
  let figures = state.figures.contents.has(where) ? state.figures : register(state.figures, where)
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}

/** A player's Flagship with its board, in a system. */
function flagship(state: GameState, who: FactionId, s: SystemId, start: StartingPieces = {}): GameState {
  let r = gainFlagship(put(state, on(s), who, 'Ship'), who, start, STOP)
  if (r.continue.kind === 'ask') r = answered(r, (a) => a['system'] === s)
  let { figures } = r.state
  for (const id of contentsOf(figures, on(s)).filter((id) => id.startsWith(`${who}/Ship/`))) figures = move(figures, id, Location.reserve(who))
  return { ...r.state, figures: move(figures, `${who}/Flagship/1`, on(s)), log: state.log }
}

/** A Court card to a pile, from wherever it is or isn't. */
function to(state: GameState, pile: string, card: string): GameState {
  const held = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: held.at.has(card) ? move(held, card, pile) : place(held, [card], pile) }
}
/** A Court card in a slot of the row, with what was there under the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  return to({ ...state, courtCards }, CourtPile.slot(slot), card)
}
/** Act III set up with red the Admiral, `regents` in the Empire and `first` the First Regent. */
function lawful(regents: readonly FactionId[], first: FactionId | undefined = regents[0], players = 4): GameState {
  const { state } = FATE_ACTS.admiral[3]!.setUp(table(3, undefined, players), 'red', STOP)
  return withCampaignState(state, { regents, firstRegent: first })
}
const holding = (state: GameState, who: FactionId, ...cards: string[]): GameState =>
  cards.reduce((s, card) => to(s, CourtPile.secured(who), card), state)
const turnOf = (state: GameState, who: FactionId): GameState => ({ ...state, current: who })
const take = (state: GameState, who: FactionId, action: string): RuleResult =>
  step(turnOf(state, who), { type: 'action/take', faction: who, action, then: STOP })
const planets = (state: GameState): SystemId[] => state.board.systems.filter((s) => !systemInfo(s).isGate)

describe('the Admiral kept for Act III', () => {
  it('is built from version 49, with an objective and Martial Law to read', () => {
    expect([48, 49].map((v) => isBuilt('admiral', 3, v))).toEqual([false, true])
    expect(FATE.admiral.last).toEqual({
      objective: 'Keep the Monopoly on Force',
      cards: [],
      laws: [{ id: MARTIAL_LAW, name: 'Martial Law' }],
    })
  })

  it('sets up by adding Martial Law to the laws in force, with no objective marker', () => {
    const state = withCampaignState(table(), { laws: ['f01-08'] })
    const r = FATE_ACTS.admiral[3]!.setUp(state, 'red', STOP)
    expect(campaignState(r.state).laws).toEqual(['f01-08', MARTIAL_LAW])
    expect(campaignState(r.state).objectives).toEqual({})
    expect(said(state, r.state)).toEqual([
      'red is the Admiral: Keep the Monopoly on Force',
      'Martial Law was added to the rules booklet',
    ])
  })
})

describe('their grand ambitions', () => {
  const met = (state: GameState): boolean[] => grandAmbitionsNow(state, 'red')!.map((t) => t.met)
  const why = (state: GameState): string[] => grandAmbitionsNow(state, 'red')!.map((t) => t.why)
  /** A red ship at each of the first `n` planets, with an Imperial one at the last `imperial`. */
  const spread = (state: GameState, n: number, imperial = 0): GameState =>
    planets(state)
      .slice(0, n)
      .reduce((t, s, i) => (i >= n - imperial ? put(put(t, on(s), 'red', 'Ship'), on(s), 'empire', 'Ship') : put(t, on(s), 'red', 'Ship')), state)

  it('counts 9 planets controlled, and no gate', () => {
    expect(PLANETS_TO_HOLD).toBe(9)
    const eight = spread(lawful(['red'], undefined), 8)
    expect(met(eight)[0]).toBe(false)
    expect(met(put(eight, on(GATE), 'red', 'Ship'))[0]).toBe(false)
    const nine = spread(lawful(['red'], undefined), 9)
    expect(met(nine)[0]).toBe(true)
    expect(why(nine)[0]).toBe('9 planets controlled')
  })

  it('counts a planet with a fresh Imperial ship only for the First Regent, Imperial Officers or not', () => {
    const state = spread(lawful(['red', 'blue'], 'red'), 9, 2)
    expect(planetsHeld(state, 'red')).toBe(9)
    const under = withCampaignState(state, { firstRegent: 'blue' })
    expect(planetsHeld(under, 'red')).toBe(7)
    expect(planetsHeld(holding(under, 'red', IMPERIAL_OFFICERS), 'red')).toBe(7)
    // As the First Regent it is theirs with nothing of theirs there.
    expect(planetsHeld(put(lawful(['red'], 'red'), on(A), 'empire', 'Ship'), 'red')).toBe(1)
  })

  it('counts more ships than each Rival, damaged ones and a Flagship too, on both sides, and no Imperial ones', () => {
    let state = put(put(lawful(['red', 'blue'], 'blue'), on(A), 'red', 'Ship', 2), on(B), 'red', 'Ship', 1, true)
    state = put(put(state, on(B), 'blue', 'Ship', 2, true), on(NEXT), 'empire', 'Ship', 4)
    expect([shipsOnMap(state, 'red'), shipsOnMap(state, 'blue'), shipsOnMap(state, 'white')]).toEqual([3, 2, 0])
    expect(met(state)[1]).toBe(true)
    expect(why(state)[1]).toBe("3 ships to a Rival's 2")
    const level = flagship(state, 'blue', GATE)
    expect(shipsOnMap(level, 'blue')).toBe(3)
    expect(met(level)[1]).toBe(false)
    expect(met(flagship(level, 'red', GATE))[1]).toBe(true)
  })

  it('has neither for an Outlaw', () => {
    const state = spread(lawful(['red'], 'red'), 9)
    expect(met(state)).toEqual([true, true])
    const out = withCampaignState(state, { regents: ['blue'], firstRegent: 'blue' })
    expect(met(out)).toEqual([false, false])
    expect(why(out)).toEqual(['an Outlaw', 'an Outlaw'])
  })
})

describe('Martial Law', () => {
  const everyone = (): GameState => lawful(['red', 'yellow', 'blue'], 'yellow')

  it('binds a Regent but the Admiral, unless they have Imperial Officers or Rogue Admirals', () => {
    const state = holding(everyone(), 'blue', IMPERIAL_OFFICERS)
    expect(SEATS.map((f) => boundByMartialLaw(state, f))).toEqual([false, true, false, false])
    expect(SEATS.map((f) => commandsFleet(state, f))).toEqual([true, false, true, false])
    for (const card of [ROGUE_ADMIRALS, 'f07-07']) {
      expect(boundByMartialLaw(holding(state, 'yellow', card), 'yellow')).toBe(false)
    }
    // It binds them with the Admiral an Outlaw, and nobody before it is a law.
    expect(boundByMartialLaw(withCampaignState(state, { regents: ['yellow', 'blue'] }), 'yellow')).toBe(true)
    expect(boundByMartialLaw(withCampaignState(state, { laws: [] }), 'yellow')).toBe(false)
  })

  it('on their turn a Regent it binds controls no system the Empire controls, and others do', () => {
    let state = put(everyone(), on(A), 'empire', 'Ship')
    for (const f of ['red', 'yellow', 'blue'] as const) state = put(state, on(A), f, 'Ship')
    const mine = (s: GameState, f: FactionId): boolean => rules(turnOf(s, f), f, A)
    expect(mine(state, 'yellow')).toBe(false)
    expect(rules(turnOf(state, 'yellow'), 'empire', A)).toBe(true)
    expect(mine(state, 'red')).toBe(true)
    expect(mine(holding(state, 'yellow', IMPERIAL_OFFICERS), 'yellow')).toBe(true)
    expect(mine(withCampaignState(state, { laws: [] }), 'yellow')).toBe(true)
    // Where the Empire controls nothing, ships decide, as they do for anyone.
    expect(mine(put(put(everyone(), on(A), 'yellow', 'Ship'), on(A), 'empire', 'Ship', 1, true), 'yellow')).toBe(true)
    // What the map's hover shows.
    expect(commandersOf(state, A)).toEqual(['red'])
    expect(barredFrom(state, A)).toEqual(['yellow', 'blue'])
    expect(barredFrom(state, B)).toEqual([])
  })

  it("keeps the Empire's systems from a First Regent it binds, for objectives, and from nobody else", () => {
    const state = put(put(everyone(), on(A), 'empire', 'Ship'), on(A), 'yellow', 'Ship', 3)
    expect(SEATS.filter((f) => controls(state, f, A))).toEqual([])
    expect(controls(holding(state, 'yellow', ROGUE_ADMIRALS), 'yellow', A)).toBe(true)
    expect(controls(withCampaignState(state, { laws: [] }), 'yellow', A)).toBe(true)
    expect(controls(withCampaignState(state, { firstRegent: 'red' }), 'red', A)).toBe(true)
  })

  it('brings none of them to an attack, asks nothing, and still has them in defense', () => {
    let state = put(put(everyone(), on(A), 'empire', 'Ship', 2), on(A), 'white', 'Ship', 2)
    for (const f of ['red', 'yellow'] as const) state = put(state, on(A), f, 'Ship')
    const colors = (s: GameState, f: FactionId, role: 'attacker' | 'defender'): string[] =>
      battleFleet(turnOf(s, f), A, f, role).map((id) => parseFigureId(id).color)
    expect(colors(state, 'yellow', 'attacker')).toEqual(['yellow'])
    expect(colors(state, 'yellow', 'defender')).toEqual(['yellow', 'empire', 'empire'])
    expect(colors(state, 'red', 'attacker')).toEqual(['red', 'empire', 'empire'])
    const battles = (s: GameState, f: FactionId): RuleResult =>
      answered(take(s, f, 'Battle'), (a) => a['system'] === A)
    expect(prompt(battles(state, 'red'))).toContain('with the Imperial ships, or alone?')
    const alone = battles(state, 'yellow')
    expect(labels(alone).join()).not.toContain('Imperial')
    expect(campaignState(alone.state).regentAttack).toBeUndefined()
    // With nothing of their own there to roll for, there is no battle.
    const bare = put(put(put(everyone(), on(A), 'empire', 'Ship', 2), on(A), 'white', 'Ship'), on(A), 'yellow', 'City')
    expect(offered(take(bare, 'yellow', 'Battle')).some((t) => t.startsWith('battle/'))).toBe(false)
    expect(actions(take(withCampaignState(bare, { laws: [] }), 'yellow', 'Battle')).some((a) => a['system'] === A)).toBe(true)
  })

  it('moves none of them, and repairs none', () => {
    const state = put(put(put(everyone(), on(A), 'empire', 'Ship', 2), on(A), 'yellow', 'Ship', 2), on(A), 'empire', 'Ship', 1, true)
    const moving = (s: GameState): RuleResult =>
      step(turnOf(s, 'yellow'), { type: 'action/move-ships', faction: 'yellow', from: A, to: GATE, count: 2, then: STOP })
    const r = moving(state)
    expect(stopped(r)).toBe(true)
    expect(pieces(r.state, on(GATE))).toEqual(['yellow Ship', 'yellow Ship'])
    expect(prompt(moving(withCampaignState(state, { laws: [] })))).toContain('Imperial ships to')
    expect(prompt(moving(holding(state, 'yellow', IMPERIAL_OFFICERS)))).toContain('Imperial ships to')
    const repairs = (s: GameState, f: FactionId): string[] =>
      actions(take(s, f, 'Repair')).filter((a) => a.type === 'action/repair').map((a) => String(a['figure']))
    expect(repairs(state, 'yellow')).toEqual([])
    expect(repairs(put(state, on(A), 'red', 'Ship'), 'red').some((id) => id.startsWith('empire'))).toBe(true)
  })

  it("ends their Catapult move at a gate the Empire controls, and nobody else's in the Empire", () => {
    const state = put(everyone(), on(GATE), 'empire', 'Ship')
    const ends = (s: GameState, f: FactionId): boolean | undefined => s.hooks.endsCatapult?.(turnOf(s, f), f, GATE)
    expect(ends(state, 'yellow')).toBe(true)
    expect(ends(state, 'red')).toBeUndefined()
    expect(ends(holding(state, 'yellow', ROGUE_ADMIRALS), 'yellow')).toBeUndefined()
    expect(ends(state, 'white')).toBe(true)
    expect(ends(withCampaignState(state, { laws: [] }), 'yellow')).toBeUndefined()
    // One with no fresh Imperial ship does not end it.
    expect(ends(put(everyone(), on(GATE), 'empire', 'Ship', 1, true), 'yellow')).toBeUndefined()
  })

  it('stops a real run there, and lets it go on past an open gate', () => {
    const port = put(put(everyone(), on(A), 'yellow', 'Starport'), on(A), 'yellow', 'Ship', 2)
    const run = (s: GameState): RuleResult =>
      step(turnOf(s, 'yellow'), { type: 'action/move-ships', faction: 'yellow', from: A, to: GATE, count: 2, then: STOP })
    expect(stopped(run(put(port, on(GATE), 'empire', 'Ship')))).toBe(true)
    expect(offered(run(port))).toContain('action/move-more')
    expect(offered(run(put(withCampaignState(port, { laws: [] }), on(GATE), 'empire', 'Ship')))).toContain('action/move-more')
  })

  it('leaves Imperial Authority and the Truce as they are', () => {
    const base = put(put(everyone(), on(A), 'empire', 'Ship'), on(A), 'blue', 'City')
    const held: GameState = { ...base, lores: { yellow: [IMPERIAL_AUTHORITY] } }
    const city = contentsOf(base.figures, on(A)).find((id) => parseFigureId(id).piece === 'City')!
    expect(held.hooks.mayTax?.(turnOf(held, 'yellow'), 'yellow', city, A)).toBe(true)
    expect(base.hooks.mayTax?.(turnOf(base, 'yellow'), 'yellow', city, A)).toBe(false)
    expect(base.hooks.mayHarm?.(turnOf(base, 'yellow'), 'yellow', 'blue', A)).toBe(false)
    expect(base.hooks.mayHarm?.(turnOf(base, 'yellow'), 'yellow', 'empire', A)).toBe(false)
  })
})

describe('Mass Uprising', () => {
  const TWO = ['f07-17', 'f07-18']
  /** The Court Crises with the card in slot 1, to the end of them. */
  const crisis = (state: GameState, card: string): RuleResult =>
    readOn(step(rolled(row(state, 1, card)), { type: 'campaign/court-crises', slots: [1], then: STOP }), registry)

  it('is the base card twice over', () => {
    for (const id of TWO) {
      expect(rulesOf(id)).toBe(MASS_UPRISING)
      expect(courtCard(id).name).toBe('Mass Uprising')
    }
    expect(['f07-15', 'f07-16'].map((id) => [rulesOf(id), courtCard(id).name])).toEqual(
      [0, 1].map(() => [IMPERIAL_DEFECTORS, 'Imperial Defectors']),
    )
  })

  it("destroys every damaged ship on the map, whoever's it is, and nothing else, and is buried", () => {
    let state = put(put(lawful(['red', 'yellow', 'blue'], 'yellow'), on(A), 'red', 'Ship', 2, true), on(A), 'red', 'Ship')
    state = put(put(state, on(B), 'empire', 'Ship', 1, true), on(B), 'blue', 'City', 1, true)
    const r = crisis(state, 'f07-18')
    expect(stopped(r)).toBe(true)
    expect(pieces(r.state, on(A))).toEqual(['red Ship'])
    expect(pieces(r.state, on(B))).toEqual(['blue City'])
    expect(r.state.damaged).toHaveLength(1)
    for (const f of SEATS) expect(contentsOf(r.state.figures, Location.trophies(f))).toEqual([])
    expect(supply(r.state, 'red', 'Ship')).toBe(supply(state, 'red', 'Ship') + 2)
    expect(said(state, r.state)).toContain(
      `Mass Uprising: every damaged ship was destroyed, 2 red ships in ${A}; 1 Imperial ship in ${B}`,
    )
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).at(-1)).toBe('f07-18')
  })

  it('with no ship damaged does nothing, and is buried', () => {
    const state = put(lawful(['red', 'yellow', 'blue'], 'yellow'), on(A), 'red', 'Ship')
    const r = crisis(state, 'f07-17')
    expect(r.state.figures).toEqual(state.figures)
    expect(said(state, r.state)).toContain('Mass Uprising: no ship on the map is damaged')
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).at(-1)).toBe('f07-17')
  })

  it('secured, places a ship in each system of a cluster and is discarded, as the base card is', () => {
    const state = to(lawful(['red', 'yellow', 'blue'], 'yellow'), CourtPile.discard(), 'f07-17')
    let r = step(state, { type: 'vox/trigger', faction: 'red', card: 'f07-17', then: STOP })
    expect(prompt(r)).toContain('Mass Uprising')
    r = answered(r, (a) => a['cluster'] === 2)
    expect(stopped(r)).toBe(true)
    const cluster = state.board.systems.filter((s) => systemInfo(s).cluster === 2)
    expect(cluster.map((s) => pieces(r.state, on(s)))).toEqual(cluster.map(() => ['red Ship']))
    expect(at(r.state, 'f07-17')).toBe(CourtPile.discard())
  })
})

describe("the Admiral's Act II Resolution card", () => {
  const CARDS = ['f07-15', 'f07-16', 'f07-17', 'f07-18']
  const DECK = CourtPile.deck()
  const resolved = (left: number, rulesVersion?: number): GameState =>
    resolveFate(withCampaignState(table(2, rulesVersion), { objectives: { red: left } }), 'red')

  it('completed: puts the 2 Mass Uprisings in the Court deck, and scraps the 2 Imperial Defectors', () => {
    const state = resolved(0)
    expect(CARDS.map((c) => at(state, c))).toEqual([COURT_SCRAP, COURT_SCRAP, DECK, DECK])
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: true, applied: true })
  })

  it('failed: the other way about', () => {
    const state = resolved(5)
    expect(CARDS.map((c) => at(state, c))).toEqual([DECK, DECK, COURT_SCRAP, COURT_SCRAP])
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: false, applied: true })
  })

  it('is applied from version 49, and only said in a game begun before', () => {
    const old = resolved(0, 48)
    expect(CARDS.map((c) => at(old, c))).toEqual(CARDS.map(() => undefined))
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })
})
