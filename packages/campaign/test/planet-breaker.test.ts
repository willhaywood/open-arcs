/**
 * The Planet Breaker in Act II (Fate 11, `planet-breaker.ts`), PR H4 of docs/26: the Fragments. Its
 * setup, with the roll's six Hammer Fragments; Repair Hammer on a Repair, for a Fragment in a
 * system the Planet Breaker controls, and the sixth Fragment's Planet Hammer and warning;
 * Sycophants, kept on Outrage, its ships once a turn and its Prelude; the objective's first six;
 * and the Resolution card, whose cards are Act III's.
 */

import {
  Continue as C,
  CourtPile,
  HAMMER_FRAGMENTS,
  Location,
  PLANET_HAMMER,
  SYCOPHANTS,
  advance as engineAdvance,
  applyExternal as engineApplyExternal,
  contentsOf,
  courtCard,
  hasGuild,
  move,
  parseFigureId,
  planetResource,
  provokeOutrage,
  register,
  securedCards,
  startGame,
  system as systemInfo,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleRegistry, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BREAKER_ENDS_WITH_ACT_TWO_FROM,
  BREAKING_WORLDS,
  FATE,
  FATE_ACTS,
  FRAGMENTS,
  PLANET_BREAKER_OBJECTIVE,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipOf,
  fragmentsOnMap,
  isBuilt,
  objectiveOf,
  planetBreakerOf,
  sycophantPlanets,
  takeableFragments,
  withCampaignState,
} from '../src/index.js'
import { PLANET_SYMBOLS } from '../src/state.js'
import type { FateId } from '../src/state.js'
import { FLAGSHIP_WATCH, checkFlagships, flagshipWatch } from './watch-flagships.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry()
  .register({
    id: 'test-terminal',
    perform: (state: GameState, action: Action) =>
      action.type === 'test/stop'
        ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
        : unhandled(state),
  })
  .register(flagshipWatch)

const checked = (r: RuleResult): RuleResult => ({ ...r, state: checkFlagships(r.state) })
const advance = (state: GameState, action: Action, by: RuleRegistry = registry): RuleResult => checked(engineAdvance(state, action, by))
const applyExternal = (r: RuleResult, action: Action, by: RuleRegistry = registry): RuleResult => checked(engineApplyExternal(r, action, by))

const REPAIR = 'campaign/planet-breaker-repair'
const PLACE = 'campaign/planet-breaker-sycophants'
const DECLINE = 'campaign/planet-breaker-decline'

/** A game through Act I's setup, each player taking the first building offered. */
function afterSetup(players = 4, seed = 5): RuleResult {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame({ ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!)
  }
  return r
}

/** A table in Act II with red the Planet Breaker, before its setup: Act I's opening map, made Act II's. */
function table(players = 4, seed = 5): GameState {
  const { state } = afterSetup(players, seed)
  return withCampaignState(
    { ...state, act: 2, chapter: 1, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'planet-breaker' }, objectives: {} },
  )
}

/** The Planet Breaker's setup, called as the act's setup calls it, and going on to a stop. */
const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult => FATE_ACTS['planet-breaker'][2]!.setUp(state, faction, STOP)

/** The answer to the question asked, chosen by a test of the option. */
function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('nothing is asked')
  const answer = r.continue.actions.find(pick)
  if (answer === undefined) {
    throw new Error(`not offered, among: ${r.continue.actions.map((a) => String(a['label'] ?? a.type)).join(' | ')}`)
  }
  return applyExternal(r, answer)
}
const ofType = (type: string, also: (a: Action) => boolean = () => true) => (a: Action): boolean => a.type === type && also(a)
const offered = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : [])
const asks = (r: RuleResult, type: string): Action[] => (r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === type) : [])
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const at = (s: SystemId) => (a: Action): boolean => a['system'] === s
const isHammer = (a: Action): boolean => a.type === 'action/guild-alt' && a['alt'] === 'hammer'

const figures = (state: GameState, where: string, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, where).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })
const inSystem = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] =>
  figures(state, Location.system(s), color, piece)
const inSupply = (state: GameState, color: ColorId, piece: string): FigureId[] => figures(state, Location.reserve(color), color, piece)

/** Every piece in a system sent back to its own supply. A Flagship has none to go to, and stays. */
function emptied(state: GameState, s: SystemId): GameState {
  let next = state.figures
  const gone = contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece !== 'Flagship')
  for (const id of gone) next = move(next, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures: next, damaged: state.damaged.filter((id) => !gone.includes(id)) }
}

/** `n` of a color's pieces of a kind moved from its supply to a system. */
function sent(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let next = state.figures
  const from = inSupply(state, color, piece)
  if (from.length < n) throw new Error(`${color} has ${from.length} ${piece} in their supply, not ${n}`)
  for (const id of from.slice(0, n)) next = move(next, id, Location.system(s))
  return { ...state, figures: next }
}

/** All but `keep` of a color's pieces of a kind in its supply taken out of the game. */
function scrapped(state: GameState, color: ColorId, piece: string, keep: number): GameState {
  let next = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  for (const id of inSupply(state, color, piece).slice(keep)) next = move(next, id, Location.scrap())
  return { ...state, figures: next }
}

/** A system emptied and given to `color`: 2 of its fresh ships there, so it controls it. */
const held = (state: GameState, s: SystemId, color: ColorId = 'red'): GameState => sent(emptied(state, s), color, 'Ship', s, 2)

/** Every one of a color's ships on the map sent back to its supply. */
function grounded(state: GameState, color: ColorId): GameState {
  let next = state.figures
  for (const s of state.board.systems) for (const id of inSystem(state, s, color, 'Ship')) next = move(next, id, Location.reserve(color))
  return { ...state, figures: next, damaged: state.damaged.filter((id) => next.at.get(id)?.startsWith('system:') === true) }
}

/** Red's Flagship moved to a planet with no Fragment, and every Fragment's system emptied: none held. */
function noneHeld(state: GameState): GameState {
  const fragments = fragmentsOnMap(state)
  const away = state.board.systems.find((s) => !systemInfo(s).isGate && !fragments.includes(s))!
  let next: GameState = { ...state, figures: move(state.figures, flagshipOf(state, 'red')!, Location.system(away)) }
  for (const s of fragments) next = emptied(next, s)
  return next
}

/** Red as the Planet Breaker, set up through its Flagship, placed in the first system offered. */
function breaker(players = 4, seed = 5): GameState {
  const r = answered(setUp(table(players, seed)), ofType('campaign/flagship-place'))
  expect(stopped(r)).toBe(true)
  return r.state
}

/** A standard action taken, as a pip opens it. */
const taking = (state: GameState, action: string, faction: FactionId = 'red'): RuleResult =>
  advance({ ...state, current: faction }, { type: 'action/take', faction, action, then: STOP })

/** A Prelude, as a played card opens it. */
const prelude = (state: GameState, faction: FactionId = 'red'): RuleResult =>
  advance({ ...state, current: faction }, { type: 'turn/prelude', faction, suit: 'Mobilization', pips: 2 })

/** Repair Hammer taken at `s`, from the Repair's menu. */
function repairAt(state: GameState, s: SystemId): RuleResult {
  return answered(answered(taking(state, 'Repair'), isHammer), ofType(REPAIR, at(s)))
}

/** Red provokes Outrage of `r`, and play goes on to a stop. */
const provoked = (state: GameState, r: Resource, faction: FactionId = 'red'): RuleResult =>
  advance(provokeOutrage(state, faction, r), STOP)

describe('the Planet Breaker is built for Act II', () => {
  it('has an entry for Act II and none for Act I, and a table to read', () => {
    expect(isBuilt('planet-breaker', 2)).toBe(true)
    expect(isBuilt('planet-breaker', 1)).toBe(false)
    // Act III's is `planet-eater.test.ts`.
    expect(isBuilt('planet-breaker', 3, 46)).toBe(false)
    expect(FATE['planet-breaker'].objective).toBe('Repair the Planet Hammer')
    expect(FATE['planet-breaker'].cards).toEqual([SYCOPHANTS])
    expect(FATE['planet-breaker'].abilities).toEqual([
      { id: HAMMER_FRAGMENTS, name: 'Hammer Fragments' },
      { id: BREAKING_WORLDS, name: 'Breaking Worlds' },
    ])
    expect(courtCard(SYCOPHANTS)).toMatchObject({ name: 'Sycophants', kind: 'guild', suit: 'Weapon', keys: 0, keptOnOutrage: true })
    expect(courtCard(SYCOPHANTS).loyal).toBe(false)
  })
})

describe("the Planet Breaker's setup", () => {
  it('starts the objective marker at 12 at any table', () => {
    for (const players of [2, 3, 4]) expect(objectiveOf(setUp(table(players)).state, 'red')).toBe(12)
    expect(PLANET_BREAKER_OBJECTIVE).toEqual({ 2: 12, 3: 12, 4: 12 })
  })

  it('gives Sycophants and asks where the Flagship goes', () => {
    const r = setUp(table())
    expect(securedCards(r.state, 'red')).toContain(SYCOPHANTS)
    expect(offered(r).every((t) => t === 'campaign/flagship-place')).toBe(true)
    expect(r.state.log).toContain('red is the Planet Breaker: Repair the Planet Hammer')
    expect(r.state.log).toContain('red gained Sycophants and Hammer Fragments, with the Planet Hammer and the 5 Refugees cards under it')
  })

  it('rolls the event die and places a Fragment on each planet of the symbol: six, one in each cluster', () => {
    const symbols = new Set<string>()
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const r = setUp(table(4, seed))
      const fragments = fragmentsOnMap(r.state)
      expect(fragments, `seed ${seed}`).toHaveLength(FRAGMENTS)
      const symbol = systemInfo(fragments[0]!).symbol
      expect(PLANET_SYMBOLS).toContain(symbol)
      for (const s of fragments) expect(systemInfo(s)).toMatchObject({ symbol, isGate: false })
      expect(new Set(fragments.map((s) => systemInfo(s).cluster)).size).toBe(FRAGMENTS)
      // Every planet of the symbol has one.
      const all = r.state.board.systems.filter((s) => !systemInfo(s).isGate && systemInfo(s).symbol === symbol)
      expect(fragments).toEqual(all)
      expect(r.state.log).toContain(`red rolled the event die: ${symbol}. A Hammer Fragment goes on each ${symbol} planet: ${fragments.join(', ')}`)
      expect(planetBreakerOf(r.state)).toBe('red')
      symbols.add(symbol)
    }
    // The die is rolled, not read off the table.
    expect(symbols.size).toBeGreaterThan(1)
  })

  it('places a fresh starport on the Slipstream Drive, and goes on', () => {
    const state = breaker()
    const pieces = boardPieces(state, 'red')
    expect(pieces.map((p) => [p.slot, p.row, parseFigureId(p.id).piece])).toEqual([['slipstream', 'upgrade', 'Starport']])
    expect(pieces.every((p) => !p.damaged)).toBe(true)
  })

  it('records the Resolution card, whose cards are Act III’s', () => {
    const resolve = FATE_ACTS['planet-breaker'][2]!.resolve!
    expect(resolve(breaker(), 'red', true).map((e) => e.kind)).toEqual(['scrap', 'record'])
    expect(resolve(breaker(), 'red', false)).toContainEqual({ kind: 'scrap', cards: [PLANET_HAMMER], named: 'the Planet Hammer' })
    expect(resolve(breaker(), 'red', false)).toContainEqual({ kind: 'to-court-deck', cards: ['f11-11'], named: 'Planet-Eater Loose' })
    // The objective moves only as Fragments are taken: no count at a win or a chapter's end.
    expect(FATE_ACTS['planet-breaker'][2]!.onWin).toBeUndefined()
    expect(FATE_ACTS['planet-breaker'][2]!.onChapterEnd).toBeUndefined()
  })
})

describe('Repair Hammer', () => {
  it('is offered on a Repair with nothing damaged, while a Fragment stands in a system the Planet Breaker controls', () => {
    const base = breaker()
    const first = fragmentsOnMap(base)[0]!
    // None held: no Repair Hammer.
    let state: GameState = { ...noneHeld(base), damaged: [] }
    expect(takeableFragments(state, 'red')).toEqual([])
    expect(asks(taking(state, 'Repair'), 'action/guild-alt').filter(isHammer)).toEqual([])
    // Held: on offer, for the Fragment held alone, with Cancel.
    state = held(state, first)
    expect(takeableFragments(state, 'red')).toEqual([first])
    const menu = taking(state, 'Repair')
    expect(asks(menu, 'action/guild-alt').filter(isHammer)).toHaveLength(1)
    const pick = answered(menu, isHammer)
    expect(asks(pick, REPAIR).map((a) => a['system'])).toEqual([first])
    expect(offered(pick)).toContain('action/skip')
    expect(pick.continue.kind === 'ask' && pick.continue.prompt).toBe('Repair Hammer: take a Hammer Fragment in a system you control')
  })

  it('is not offered where a rival controls the Fragment, nor to a rival', () => {
    const base = breaker()
    const s = fragmentsOnMap(base)[0]!
    let state = sent(held(base, s), 'yellow', 'Ship', s, 3)
    expect(takeableFragments(state, 'red')).not.toContain(s)
    // The rival controls it, but Repair Hammer is not theirs.
    expect(takeableFragments(state, 'yellow')).toEqual([])
    state = held(base, s, 'yellow')
    expect(asks(taking(state, 'Repair', 'yellow'), 'action/guild-alt').filter(isHammer)).toEqual([])
  })

  it('takes the Fragment, places a fresh ship at its planet and advances the objective 1', () => {
    const base = breaker()
    const s = fragmentsOnMap(base)[0]!
    const state = held(base, s)
    const before = inSystem(state, s, 'red', 'Ship').length
    const r = repairAt(state, s)
    expect(stopped(r)).toBe(true)
    expect(fragmentsOnMap(r.state)).not.toContain(s)
    expect(fragmentsOnMap(r.state)).toHaveLength(FRAGMENTS - 1)
    const ships = inSystem(r.state, s, 'red', 'Ship')
    expect(ships).toHaveLength(before + 1)
    expect(ships.every((id) => !r.state.damaged.includes(id))).toBe(true)
    expect(objectiveOf(r.state, 'red')).toBe(11)
    expect(r.state.log).toContain(`red took the Hammer Fragment at ${s} and placed a fresh ship there: 1 Fragment of 6 on the card`)
    expect(r.state.log).toContain('red advanced their objective 1 for a Hammer Fragment taken: 11 to go')
  })

  it('takes the Fragment with no ship to place when the supply has none', () => {
    const base = breaker()
    const s = fragmentsOnMap(base)[0]!
    const state = scrapped(held(base, s), 'red', 'Ship', 0)
    const r = repairAt(state, s)
    expect(inSystem(r.state, s, 'red', 'Ship')).toHaveLength(2)
    expect(objectiveOf(r.state, 'red')).toBe(11)
    expect(r.state.log).toContain(`red took the Hammer Fragment at ${s}; their supply had no ship to place: 1 Fragment of 6 on the card`)
  })

  it('refuses a Fragment the Planet Breaker does not control', () => {
    const base = noneHeld(breaker())
    const [first, second] = fragmentsOnMap(base)
    const state = held(base, first!)
    const pick = answered(taking(state, 'Repair'), isHammer)
    expect(() => applyExternal(pick, { type: REPAIR, faction: 'red', system: second!, then: STOP })).toThrow(/cannot take a Hammer Fragment/)
  })

  it('with the sixth Fragment gains the Planet Hammer, warns everyone and turns the card over', () => {
    let state = breaker()
    const all = fragmentsOnMap(state)
    for (const [n, s] of all.entries()) {
      state = held(grounded(state, 'red'), s)
      const r = repairAt(state, s)
      state = r.state
      const repaired = state.lores.red?.includes(PLANET_HAMMER) === true
      expect(repaired, `after ${n + 1}`).toBe(n + 1 === FRAGMENTS)
    }
    expect(fragmentsOnMap(state)).toEqual([])
    expect(objectiveOf(state, 'red')).toBe(12 - FRAGMENTS)
    expect(state.log.slice(-3)).toEqual([
      'red has all 6 Hammer Fragments and gained the Planet Hammer',
      'red warns everyone: the Planet Hammer can break a planet, and breaking one makes every player Provoke Outrage of its type',
      'red turned Hammer Fragments over to Breaking Worlds',
    ])
    // Nothing more to take.
    expect(takeableFragments(state, 'red')).toEqual([])
  })

  describe('in Act III, for a player who failed as the Planet Breaker and took another fate', () => {
    /** Red in a system with a Fragment, five of them still out, in an act and with the fate they have in it. */
    const later = (act: number, fate: FateId, rulesVersion: number): { state: GameState; s: SystemId } => {
      const base = breaker()
      const s = fragmentsOnMap(base)[0]!
      const state = withCampaignState(
        { ...held(base, s), act, rulesVersion },
        { fates: { ...campaignState(base).fates, red: fate }, objectives: { red: 9 } },
      )
      return { state, s }
    }

    it('has no Fragment to take, and none is on the map', () => {
      const { state, s } = later(3, 'judge', BREAKER_ENDS_WITH_ACT_TWO_FROM)
      expect(fragmentsOnMap(state)).toEqual([])
      expect(takeableFragments(state, 'red')).toEqual([])
      expect(asks(taking(state, 'Repair'), 'action/guild-alt').filter(isHammer)).toEqual([])
      expect(() => advance(state, { type: REPAIR, faction: 'red', system: s, then: STOP })).toThrow(/cannot take a Hammer Fragment/)
    })

    it('took them for the new objective in a game begun under the rules before, which goes on as it was', () => {
      const { state, s } = later(3, 'judge', BREAKER_ENDS_WITH_ACT_TWO_FROM - 1)
      const r = repairAt(state, s)
      expect(fragmentsOnMap(r.state)).toHaveLength(FRAGMENTS - 1)
      expect(objectiveOf(r.state, 'red')).toBe(8)
    })

    it('and Act II is as it was, to its end', () => {
      const { state, s } = later(2, 'planet-breaker', BREAKER_ENDS_WITH_ACT_TWO_FROM)
      const r = repairAt(state, s)
      expect(fragmentsOnMap(r.state)).toHaveLength(FRAGMENTS - 1)
      expect(objectiveOf(r.state, 'red')).toBe(8)
    })
  })
})

describe('Sycophants', () => {
  /** Red's Guild cards, Sycophants and one other Weapon card. */
  function armed(): GameState {
    const state = breaker()
    const weapon = 'bc11'
    expect(courtCard(weapon).suit).toBe('Weapon')
    return { ...state, courtCards: move(state.courtCards, weapon, CourtPile.secured('red')) }
  }

  it('is kept when its holder Provokes Weapon Outrage, where another Weapon card is lost', () => {
    const state = armed()
    const next = provokeOutrage(state, 'red', 'Weapon')
    expect(hasGuild(next, 'red', SYCOPHANTS)).toBe(true)
    expect(hasGuild(next, 'red', 'bc11')).toBe(false)
  })

  it('offers 2 fresh ships at a planet of the type, once play settles the step, and then goes on', () => {
    const state = breaker()
    const r = provoked(state, 'Fuel')
    const options = asks(r, PLACE)
    const fuel = state.board.systems.filter((s) => planetResource(state, s) === 'Fuel')
    expect(options.map((a) => a['system'])).toEqual(fuel)
    expect(sycophantPlanets(state, ['Fuel'])).toEqual(fuel)
    expect(offered(r)).toContain(DECLINE)
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe('red')
    const s = fuel[0]!
    const before = inSystem(r.state, s, 'red', 'Ship').length
    const placed = answered(r, ofType(PLACE, at(s)))
    expect(stopped(placed)).toBe(true)
    expect(inSystem(placed.state, s, 'red', 'Ship')).toHaveLength(before + 2)
    expect(placed.state.log).toContain(`red placed 2 fresh ships at ${s} with Sycophants`)
    expect(campaignState(placed.state).sycophants).toBeUndefined()
  })

  it('is once a turn, however many Outrages', () => {
    const r = provoked(breaker(), 'Fuel')
    const placed = answered(r, ofType(PLACE))
    const again = provoked(placed.state, 'Material')
    expect(stopped(again)).toBe(true)
    // The turn's end clears the mark, and the next Outrage offers it again.
    const next = provoked({ ...placed.state, usedThisTurn: [] }, 'Material')
    expect(asks(next, PLACE).length).toBeGreaterThan(0)
  })

  it('offers the planets of every type provoked before it is asked, for one placement', () => {
    const state = breaker()
    const both = advance(provokeOutrage(provokeOutrage(state, 'red', 'Psionic'), 'red', 'Weapon'), STOP)
    expect(asks(both, PLACE).map((a) => a['system'])).toEqual(sycophantPlanets(state, ['Psionic', 'Weapon']))
    expect(both.continue.kind === 'ask' && both.continue.prompt).toBe(
      'Sycophants: you provoked Psionic and Weapon Outrage. Place 2 fresh ships at a planet of that type, once this turn',
    )
  })

  it('may be declined, which does not use it this turn', () => {
    const r = provoked(breaker(), 'Fuel')
    const declined = answered(r, ofType(DECLINE))
    expect(stopped(declined)).toBe(true)
    expect(declined.state.log).toContain('red placed no ships with Sycophants')
    expect(asks(provoked(declined.state, 'Relic'), PLACE).length).toBeGreaterThan(0)
  })

  it('places what the supply holds, and is not offered with none', () => {
    const one = provoked(scrapped(breaker(), 'red', 'Ship', 1), 'Fuel')
    const s = asks(one, PLACE)[0]!['system'] as SystemId
    const before = inSystem(one.state, s, 'red', 'Ship').length
    const placed = answered(one, ofType(PLACE, at(s)))
    expect(inSystem(placed.state, s, 'red', 'Ship')).toHaveLength(before + 1)
    expect(placed.state.log).toContain(`red placed 1 fresh ship at ${s} with Sycophants; their supply had no more`)

    const none = provoked(scrapped(breaker(), 'red', 'Ship', 0), 'Fuel')
    expect(stopped(none)).toBe(true)
    expect(none.state.log).toContain('red has no ship in their supply for Sycophants to place')
  })

  it("is not offered for a rival's Outrage, nor to a holder without it", () => {
    expect(stopped(provoked(breaker(), 'Fuel', 'yellow'))).toBe(true)
    const state = breaker()
    const without = { ...state, courtCards: move(state.courtCards, SYCOPHANTS, CourtPile.discard()) }
    expect(stopped(provoked(without, 'Fuel'))).toBe(true)
  })

  it('is discarded in a Prelude for 3 ships in a system its holder controls', () => {
    const base = breaker()
    const s = fragmentsOnMap(base)[0]!
    const state = held(base, s)
    const r = prelude(state)
    const card = (r.continue.kind === 'ask' ? r.continue.actions : []).find(
      (a) => a.type === 'turn/prelude-guild' && a['card'] === SYCOPHANTS,
    )
    expect(card).toMatchObject({ ability: 'ships', label: 'Sycophants — 3 ships in a system you control' })
    const asked = applyExternal(r, card!)
    expect(securedCards(asked.state, 'red')).not.toContain(SYCOPHANTS)
    expect(asks(asked, 'turn/ships-place').map((a) => a['system'])).toContain(s)
    const before = inSystem(asked.state, s, 'red', 'Ship').length
    const placed = answered(asked, ofType('turn/ships-place', at(s)))
    expect(inSystem(placed.state, s, 'red', 'Ship')).toHaveLength(before + 3)
  })
})
