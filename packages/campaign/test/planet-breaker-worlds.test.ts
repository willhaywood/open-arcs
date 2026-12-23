/**
 * The Planet Breaker in Act II (Fate 11, `planet-breaker.ts`), PR H5 of docs/26: Breaking Worlds.
 * The Planet Hammer's Prepare and Break World; each rival's battle at the Hammer token's planet
 * before it breaks; the break with control kept and lost, its Outrage for every player, its
 * buildings on the card, its Refugees card on the Court deck and its Guild cards scrapped from the
 * Court; a Broken World's closed slots; the Refugees' Resettle, and their scrap when the Planet
 * Breaker gains one.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PLANET_HAMMER,
  REFUGEES,
  RULES_VERSION,
  SYCOPHANTS,
  advance as engineAdvance,
  applyExternal as engineApplyExternal,
  attachedTo,
  contentsOf,
  courtCard,
  freeSlots,
  hasGuild,
  locationOf,
  move,
  parseFigureId,
  place,
  planetResource,
  provokeOutrage,
  slotsInCourt,
  slotsOf,
  startGame,
  system as systemInfo,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleRegistry, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ARMISTICES,
  BREAKER_ENDS_WITH_ACT_TWO_FROM,
  BREAKING_WORLDS_FROM,
  COURT_SCRAP,
  FATE_ACTS,
  FOR_A_BREAK,
  ON_BREAKING_WORLDS,
  UNDER_BREAKING_WORLDS,
  brokenWorlds,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  hammerToken,
  membersOf,
  objectiveOf,
  preparePlanets,
  resettlePlanets,
  withCampaignState,
} from '../src/index.js'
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

const PREPARE = 'campaign/planet-breaker-prepare'
const HOLD = 'campaign/planet-breaker-hold'
const RESETTLE = 'campaign/planet-breaker-resettle'
const DECLINE = 'campaign/planet-breaker-decline'

/** A game through Act I's setup, each player taking the first building offered. */
function afterSetup(players = 4, seed = 5): RuleResult {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame(
    { ...options, rulesVersion: RULES_VERSION, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] },
    registry,
  )
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!)
  }
  return r
}

/** Red as the Planet Breaker in Act II, set up through its Flagship, placed in the first system offered. */
function breaker(players = 4, seed = 5): GameState {
  const { state } = afterSetup(players, seed)
  const table = withCampaignState(
    // An act is set up before its first chapter, when a slot covered or a resource dealt asks nothing.
    { ...state, act: 2, chapter: 0, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'planet-breaker' }, objectives: {} },
  )
  const r = answered(FATE_ACTS['planet-breaker'][2]!.setUp(table, 'red', STOP), ofType('campaign/flagship-place'))
  expect(stopped(r)).toBe(true)
  return { ...r.state, chapter: 1 }
}

/** The Planet Breaker with every Fragment taken: the Planet Hammer held, as the sixth Fragment gives it. */
function hammered(players = 4, seed = 5): GameState {
  const state = breaker(players, seed)
  const hammer = campaignState(state).hammer!
  return withCampaignState(
    { ...state, lores: { ...state.lores, red: [...(state.lores['red'] ?? []), PLANET_HAMMER] } },
    { hammer: { ...hammer, fragments: [] } },
  )
}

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
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const at = (s: SystemId) => (a: Action): boolean => a['system'] === s
const alt = (id: string) => (a: Action): boolean => a.type === 'action/guild-alt' && a['alt'] === id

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

/** A system emptied and given to `color`: `n` of its fresh ships there, so it controls it. */
const held = (state: GameState, s: SystemId, color: ColorId = 'red', n = 2): GameState => sent(emptied(state, s), color, 'Ship', s, n)

/** A planet with two building slots and a type, away from red's Flagship. */
function planetFor(state: GameState, not: readonly SystemId[] = []): SystemId {
  const found = state.board.systems.find(
    (s) =>
      !systemInfo(s).isGate &&
      (systemInfo(s).buildingSlots ?? 0) >= 2 &&
      planetResource(state, s) !== undefined &&
      !not.includes(s) &&
      !contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).piece === 'Flagship'),
  )
  if (found === undefined) throw new Error('no planet with two slots')
  return found
}

/** A standard action taken, as a pip opens it. */
const taking = (state: GameState, action: string, faction: FactionId = 'red'): RuleResult =>
  advance({ ...state, current: faction }, { type: 'action/take', faction, action, then: STOP })

/** Prepare taken at `s`, from the Build's menu. */
const prepareAt = (state: GameState, s: SystemId): RuleResult => answered(answered(taking(state, 'Build'), alt('prepare')), ofType(PREPARE, at(s)))

/** The Hammer token at `s`, Prepared on an earlier turn: Break World is open this turn. */
const readied = (state: GameState, s: SystemId): GameState => ({ ...prepareAt(state, s).state, usedThisTurn: [] })

/** Sycophants' offer declined wherever it is asked, and play run on to a stop. */
function settled(r: RuleResult): RuleResult {
  let next = r
  while (offered(next).includes(DECLINE)) next = answered(next, ofType(DECLINE))
  return next
}

/** The board that a gain opened left as it is, and play run on. */
const kept = (r: RuleResult): RuleResult => (offered(r).includes('resources/arrange-done') ? answered(r, ofType('resources/arrange-done')) : r)

/** A Court slot made to hold `card`, which comes out of the deck. The card that was there goes back to the deck. */
function inSlot(state: GameState, n: number, card: string): GameState {
  let courtCards = state.courtCards
  for (const id of contentsOf(courtCards, CourtPile.slot(n))) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = locationOf(courtCards, card) === undefined ? place(courtCards, [card], CourtPile.slot(n)) : move(courtCards, card, CourtPile.slot(n))
  return { ...state, courtCards }
}

/** `n` of a faction's agents from its supply onto Court slot `slot`. */
function agentsOn(state: GameState, faction: FactionId, slot: number, n: number): GameState {
  let next = state.figures
  for (const id of inSupply(state, faction, 'Agent').slice(0, n)) next = move(next, id, Location.court(slot))
  return { ...state, figures: next }
}

/** A base Guild card of `type`, out of every slot now. */
function guildOf(state: GameState, type: Resource): string {
  const deck = contentsOf(state.courtCards, CourtPile.deck())
  const card = deck.find((id) => courtCard(id).kind === 'guild' && courtCard(id).suit === type)
  if (card === undefined) throw new Error(`no ${type} Guild card in the deck`)
  return card
}

const refugeesOf = (type: Resource): string => REFUGEES.find((c) => courtCard(c).suit === type)!

describe('Prepare', () => {
  it('is offered on a Build once the Planet Hammer is held, at the planets the Planet Breaker controls', () => {
    const before = breaker()
    const p = planetFor(before)
    expect(asks(taking(held(before, p), 'Build'), 'action/guild-alt').filter(alt('prepare'))).toEqual([])
    const state = held(hammered(), p)
    expect(preparePlanets(state, 'red')).toContain(p)
    expect(preparePlanets(state, 'red').every((s) => !systemInfo(s).isGate)).toBe(true)
    const pick = answered(taking(state, 'Build'), alt('prepare'))
    expect(asks(pick, PREPARE).map((a) => a['system'])).toEqual(preparePlanets(state, 'red'))
    expect(offered(pick)).toContain('action/skip')
    // Not to a rival who controls a planet.
    expect(preparePlanets(held(state, p, 'yellow', 3), 'yellow')).toEqual([])
  })

  it('places the Hammer token, and Break World waits for a later turn', () => {
    const state = held(hammered(), planetFor(hammered()))
    const p = planetFor(state)
    const r = prepareAt(state, p)
    expect(stopped(r)).toBe(true)
    expect(hammerToken(r.state)).toBe(p)
    expect(r.state.log).toContain(`red prepared the Planet Hammer at ${p}: it may break the planet on a later turn`)
    expect(asks(taking(r.state, 'Battle'), 'action/guild-alt').filter(alt('break'))).toEqual([])
    expect(asks(taking({ ...r.state, usedThisTurn: [] }, 'Battle'), 'action/guild-alt').filter(alt('break'))).toHaveLength(1)
  })

  it('and Break World are closed in a game begun under the rules before them, where the Planet Hammer does nothing', () => {
    const base = hammered()
    const p = planetFor(base)
    const older = (state: GameState): GameState => ({ ...state, rulesVersion: BREAKING_WORLDS_FROM - 1 })
    expect(asks(taking(held(base, p), 'Build'), 'action/guild-alt').filter(alt('prepare'))).toHaveLength(1)
    expect(offered(taking(older(held(base, p)), 'Build'))).not.toContain('action/guild-alt')
    const ready = readied(held(base, p), p)
    expect(asks(taking(ready, 'Battle'), 'action/guild-alt').filter(alt('break'))).toHaveLength(1)
    expect(offered(taking(older(ready), 'Battle'))).not.toContain('action/guild-alt')
  })

  it('takes the token back from the map first, and is not offered where it stands', () => {
    const base = hammered()
    const p = planetFor(base)
    const q = planetFor(base, [p])
    const state = readied(held(held(base, p), q), p)
    expect(preparePlanets(state, 'red')).not.toContain(p)
    const r = prepareAt(state, q)
    expect(hammerToken(r.state)).toBe(q)
    expect(r.state.log).toContain(`red took the Hammer token back from ${p}. red prepared the Planet Hammer at ${q}: it may break the planet on a later turn`)
  })
})

describe('Break World', () => {
  it('is not offered with no Hammer token on the map', () => {
    const state = held(hammered(), planetFor(hammered()))
    expect(asks(taking(state, 'Battle'), 'action/guild-alt').filter(alt('break'))).toEqual([])
  })

  it('is not offered where a building belongs to a player the Planet Breaker may not harm (the Imperial Truce)', () => {
    const base = hammered()
    const p = planetFor(base)
    const state = readied(sent(held(base, p, 'red', 3), 'yellow', 'City', p), p)
    expect(asks(taking(state, 'Battle'), 'action/guild-alt').filter(alt('break'))).toHaveLength(1)
    // Both regents, and an Imperial ship there: the Truce protects yellow's city.
    const truce = sent(state, 'empire', 'Ship', p)
    expect(campaignState(truce).regents).toEqual(expect.arrayContaining(['red', 'yellow']))
    expect(asks(taking(truce, 'Battle'), 'action/guild-alt').filter(alt('break'))).toEqual([])
  })

  it('asks each rival with ships there in turn order whether to battle the Planet Breaker first; the others are passed', () => {
    const base = hammered()
    const p = planetFor(base)
    let state = readied(held(base, p, 'red', 4), p)
    state = sent(sent(state, 'blue', 'Ship', p), 'white', 'Ship', p)
    state = { ...state, initiativeOrder: ['yellow', 'red', 'blue', 'white'] }
    const r = answered(taking(state, 'Battle'), alt('break'))
    expect(r.state.log).toContain(`red used Break World on ${p}: each rival in turn order may battle them there first`)
    // Blue first, as the next in turn order; yellow has no ship there and is passed.
    expect(askedOf(r)).toBe('blue')
    const battle = asks(r, 'battle/target')
    expect(battle.map((a) => [a['faction'], a['system'], a['enemy']])).toEqual([['blue', p, 'red']])
    expect(offered(r)).toContain(HOLD)
    const next = answered(r, ofType(HOLD))
    expect(next.state.log).toContain(`blue did not battle at ${p}`)
    expect(askedOf(next)).toBe('white')
  })

  it('asks a regent with a ship there, with or without the Imperial ships; with Imperial ships alone it is passed (the Presence Law)', () => {
    const base = hammered()
    const p = planetFor(base)
    const ready = withCampaignState(sent(readied(held(base, p, 'red', 4), p), 'empire', 'Ship', p, 2), { regents: ['yellow'] })
    // Yellow commands no Imperial ship where it has no piece, so is not asked. And the fresh
    // Imperial ships control the system, so the outlaw Planet Breaker breaks nothing.
    const passed = answered(taking(ready, 'Battle'), alt('break'))
    expect(passed.state.log).not.toContain(`yellow did not battle at ${p}`)
    expect(stopped(passed)).toBe(true)
    expect(brokenWorlds(passed.state)).toEqual([])
    const r = answered(taking(sent(ready, 'yellow', 'Ship', p), 'Battle'), alt('break'))
    expect(askedOf(r)).toBe('yellow')
    expect(asks(r, 'battle/target').map((a) => [a['enemy'], a['alone']])).toEqual([
      ['red', false],
      ['red', true],
    ])
    expect(offered(r)).toContain(HOLD)
  })

  it("a rival's battle is the Battle's own, against the Planet Breaker, and the break follows it", () => {
    const base = hammered()
    const p = planetFor(base)
    const state = sent(readied(held(base, p, 'red', 4), p), 'yellow', 'Ship', p)
    const battle = answered(answered(taking(state, 'Battle'), alt('break')), ofType('battle/target'))
    // The dice question of yellow's battle, with its Cancel back to Breaking Worlds.
    expect(askedOf(battle)).toBe('yellow')
    expect(offered(battle)).toContain('battle/roll')
    const after = settled(answered(battle, ofType('battle/cancel')))
    expect(brokenWorlds(after.state)).toEqual([p])
    expect(stopped(after)).toBe(true)
  })

  it('with control kept: the token turns to a Broken World, and the objective advances 6', () => {
    const base = hammered()
    const p = planetFor(base)
    const state = readied(held(base, p, 'red', 3), p)
    const before = objectiveOf(state, 'red')!
    const r = settled(answered(taking(state, 'Battle'), alt('break')))
    expect(stopped(r)).toBe(true)
    expect(brokenWorlds(r.state)).toEqual([p])
    expect(hammerToken(r.state)).toBeUndefined()
    expect(objectiveOf(r.state, 'red')).toBe(before - FOR_A_BREAK)
    expect(r.state.log).toContain(`The Planet Hammer breaks ${p}: its Hammer token turns to a Broken World`)
    // The token is back for another Prepare, but never at a Broken World.
    expect(preparePlanets(r.state, 'red')).not.toContain(p)
  })

  it('in Act III breaks the planet all the same, and does not advance the objective of the fate its holder has then', () => {
    const base = hammered()
    const p = planetFor(base)
    const broken = (rulesVersion: number): GameState => {
      const state = withCampaignState(
        { ...readied(held(base, p, 'red', 3), p), act: 3, rulesVersion },
        { fates: { ...campaignState(base).fates, red: 'judge' }, objectives: { red: 9 } },
      )
      return settled(answered(taking(state, 'Battle'), alt('break'))).state
    }
    const next = broken(BREAKER_ENDS_WITH_ACT_TWO_FROM)
    expect(brokenWorlds(next)).toEqual([p])
    expect(objectiveOf(next, 'red')).toBe(9)
    // A game begun under the rules before goes on as it was.
    const before = broken(BREAKER_ENDS_WITH_ACT_TWO_FROM - 1)
    expect(brokenWorlds(before)).toEqual([p])
    expect(objectiveOf(before, 'red')).toBe(9 - FOR_A_BREAK)
  })

  it('with control lost after the battles: nothing breaks, and the token stays', () => {
    const base = hammered()
    const p = planetFor(base)
    // Yellow has moved in with more ships than red since the Prepare.
    const state = sent(readied(held(base, p, 'red', 2), p), 'yellow', 'Ship', p, 4)
    const r = settled(answered(answered(taking(state, 'Battle'), alt('break')), ofType(HOLD)))
    expect(brokenWorlds(r.state)).toEqual([])
    expect(hammerToken(r.state)).toBe(p)
    expect(r.state.outraged['yellow'] ?? []).toEqual(state.outraged['yellow'] ?? [])
    expect(r.state.log).toContain(`red does not control ${p} after the battles: it does not break, and the Hammer token stays`)
  })

  it('makes every player Provoke Outrage of the planet’s type', () => {
    const base = hammered()
    const p = planetFor(base)
    const type = planetResource(base, p)!
    const r = settled(answered(taking(readied(held(base, p, 'red', 3), p), 'Battle'), alt('break')))
    for (const f of r.state.factions) expect(r.state.outraged[f], f).toContain(type)
  })

  it('puts every building there on the card, not in Trophies, and the planet has no slots after', () => {
    const base = hammered()
    const p = planetFor(base)
    let state = readied(held(base, p, 'red', 3), p)
    state = sent(sent(state, 'yellow', 'City', p), 'free', 'Starport', p)
    state = { ...state, damaged: [...state.damaged, inSystem(state, p, 'yellow', 'City')[0]!] }
    const city = inSystem(state, p, 'yellow', 'City')[0]!
    const port = inSystem(state, p, 'free', 'Starport')[0]!
    const r = settled(answered(taking(state, 'Battle'), alt('break')))
    expect(contentsOf(r.state.figures, ON_BREAKING_WORLDS)).toEqual([city, port])
    expect(r.state.damaged).not.toContain(city)
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual(contentsOf(state.figures, Location.trophies('red')))
    expect(r.state.log).toContain(`Destroyed at ${p} and placed on Breaking Worlds, not as Trophies: yellow city, Free starport`)
    expect(freeSlots(r.state, p)).toBe(0)
    // Ships stay.
    expect(inSystem(r.state, p, 'red', 'Ship')).toHaveLength(3)
    // The Build offers nothing on a Broken World.
    const build = taking(r.state, 'Build')
    expect(asks(build, 'action/build').filter((a) => a['system'] === p)).toEqual([])
  })

  it("scraps a Member of the Commonwealth's title where a Free building was destroyed, and an Armistice keeps it from being offered", () => {
    const base = hammered()
    const p = planetFor(base)
    const members = (state: GameState): GameState => withCampaignState(state, { commonwealth: { members: ['red', 'blue'], marker: undefined } })
    const broken = (state: GameState): GameState => settled(answered(taking(state, 'Battle'), alt('break'))).state
    const none = members(readied(held(base, p, 'red', 3), p))
    expect(membersOf(broken(none))).toEqual(['red', 'blue'])
    const free = sent(none, 'free', 'City', p)
    expect(membersOf(broken(free))).toEqual(['blue'])
    // An Armistice in the Court: a Member harms no Free building, so the break is not offered
    // there.
    const armistice = inSlot(free, 1, ARMISTICES[0]!)
    expect(asks(taking(armistice, 'Battle'), 'action/guild-alt').filter(alt('break'))).toEqual([])
    expect(asks(taking(inSlot(none, 1, ARMISTICES[0]!), 'Battle'), 'action/guild-alt').filter(alt('break'))).toHaveLength(1)
  })

  it('puts the Refugees card of the type on top of the Court deck, and none where it is already out', () => {
    const base = hammered()
    const p = planetFor(base)
    const type = planetResource(base, p)!
    const card = refugeesOf(type)
    const r = settled(answered(taking(readied(held(base, p, 'red', 3), p), 'Battle'), alt('break')))
    const inCourt = slotsInCourt(r.state).some((n) => contentsOf(r.state.courtCards, CourtPile.slot(n)).includes(card))
    // On the deck's top, or already in the Court where a slot was refilled.
    expect(inCourt || contentsOf(r.state.courtCards, CourtPile.deck())[0] === card).toBe(true)
    expect(r.state.log).toContain(`${courtCard(card).name} went on top of the Court deck`)
    // Out of play already, here in the Court discard: nothing goes on the deck.
    const out = readied(held(base, p, 'red', 3), p)
    const discarded = { ...out, courtCards: place(out.courtCards, [card], CourtPile.discard()) }
    const again = settled(answered(taking(discarded, 'Battle'), alt('break')))
    expect(locationOf(again.state.courtCards, card)).toBe(CourtPile.discard())
    expect(again.state.log).toContain(`${courtCard(card).name} is not under Breaking Worlds, so no card goes on the Court deck`)
    // A rival holding it loses it to the break's own Outrage, as any Guild card of the suit.
    const holding = { ...out, courtCards: place(out.courtCards, [card], CourtPile.secured('yellow')) }
    expect(hasGuild(settled(answered(taking(holding, 'Battle'), alt('break'))).state, 'yellow', card)).toBe(false)
  })

  it('scraps the Court’s Guild cards of the type, returning their agents, and refills the slot', () => {
    const base = hammered()
    const p = planetFor(base)
    const type = planetResource(base, p)!
    const slot = slotsInCourt(base).find((n) => n > 0)!
    const guild = guildOf(base, type)
    let state = agentsOn(agentsOn(inSlot(readied(held(base, p, 'red', 3), p), slot, guild), 'yellow', slot, 2), 'blue', slot, 1)
    const agents = { yellow: inSupply(state, 'yellow', 'Agent').length, blue: inSupply(state, 'blue', 'Agent').length }
    const r = settled(answered(taking(state, 'Battle'), alt('break')))
    expect(contentsOf(r.state.courtCards, COURT_SCRAP)).toContain(guild)
    expect(contentsOf(r.state.figures, Location.court(slot))).toEqual([])
    // Home to the supply, less the one each player's new Outrage of the type covers its slot with.
    expect(inSupply(r.state, 'yellow', 'Agent').length).toBe(agents.yellow + 2 - 1)
    expect(inSupply(r.state, 'blue', 'Agent').length).toBe(agents.blue + 1 - 1)
    // Refilled from the deck's top, which is now the Refugees card of the type.
    expect(contentsOf(r.state.courtCards, CourtPile.slot(slot))).toEqual([refugeesOf(type)])
    const line = r.state.log.find((l) => l.startsWith('Scrapped from the Court, their agents returned: '))
    expect(line).toContain(courtCard(guild).name)
    // Every other card stays.
    const ofType = (n: number): boolean => contentsOf(state.courtCards, CourtPile.slot(n)).some((c) => courtCard(c).kind === 'guild' && courtCard(c).suit === type)
    for (const n of slotsInCourt(state).filter((n) => !ofType(n))) {
      expect(contentsOf(r.state.courtCards, CourtPile.slot(n))).toEqual(contentsOf(state.courtCards, CourtPile.slot(n)))
    }
    expect(attachedTo(r.state, slot)).toBeUndefined()
  })

  it("offers Sycophants' ships after the break, for the Planet Breaker's own Outrage", () => {
    const base = hammered()
    const p = planetFor(base)
    const r = answered(taking(readied(held(base, p, 'red', 3), p), 'Battle'), alt('break'))
    expect(hasGuild(r.state, 'red', SYCOPHANTS)).toBe(true)
    expect(offered(r)).toContain('campaign/planet-breaker-sycophants')
    expect(askedOf(r)).toBe('red')
  })
})

describe('the Refugees', () => {
  /** Yellow holding the Refugees card of `p`'s type and controlling `p`, with an Outrage of the type and an empty slot. */
  function refugee(): { state: GameState; p: SystemId; card: string; type: Resource } {
    const base = hammered()
    const p = planetFor(base)
    const type = planetResource(base, p)!
    const card = refugeesOf(type)
    // Provoked first: an Outrage of its suit would take the card, as it takes any Guild card of the suit.
    let state = provokeOutrage(held(base, p, 'yellow', 3), 'yellow', type)
    state = { ...state, courtCards: place(state.courtCards, [card], CourtPile.secured('yellow')) }
    return { state, p, card, type }
  }

  it('offers Resettle on a Build at a planet of its type the holder controls, with a slot open', () => {
    const { state, p, card } = refugee()
    expect(resettlePlanets(state, 'yellow', card)).toContain(p)
    const pick = answered(taking(state, 'Build', 'yellow'), alt(`resettle-${card}`))
    expect(asks(pick, RESETTLE).map((a) => a['system'])).toEqual(resettlePlanets(state, 'yellow', card))
    // Not to one who does not hold it, nor where the holder does not control a planet of the type.
    expect(resettlePlanets(state, 'blue', card)).toEqual([])
    expect(resettlePlanets(held(state, p, 'blue', 4), 'yellow', card)).not.toContain(p)
  })

  it('builds a Free city, clears the Outrage, fills the empty slots and tucks the card back under Breaking Worlds', () => {
    const { state, p, card, type } = refugee()
    const empty = slotsOf(state, 'yellow').filter((s) => contentsOf(state.resources, s).length === 0).length
    expect(empty).toBeGreaterThan(0)
    const r = kept(answered(answered(taking(state, 'Build', 'yellow'), alt(`resettle-${card}`)), ofType(RESETTLE, at(p))))
    expect(stopped(r)).toBe(true)
    expect(inSystem(r.state, p, 'free', 'City')).toHaveLength(1)
    expect(r.state.outraged['yellow'] ?? []).not.toContain(type)
    expect(slotsOf(r.state, 'yellow').filter((s) => contentsOf(r.state.resources, s).length === 0)).toHaveLength(0)
    expect(hasGuild(r.state, 'yellow', card)).toBe(false)
    expect(locationOf(r.state.courtCards, card)).toBe(UNDER_BREAKING_WORLDS)
  })

  it('is not offered at a Broken World, which has no slots', () => {
    const { state, p, card } = refugee()
    const broken = withCampaignState(state, { hammer: { ...campaignState(state).hammer!, broken: [p] } })
    expect(resettlePlanets(broken, 'yellow', card)).not.toContain(p)
  })

  it('a card tucked back goes on the Court deck again at the next break of its type', () => {
    const { state, p, card } = refugee()
    const r = kept(answered(answered(taking(state, 'Build', 'yellow'), alt(`resettle-${card}`)), ofType(RESETTLE, at(p))))
    const q = planetFor(r.state, [p])
    const same = r.state.board.systems.find(
      (s) => s !== p && !systemInfo(s).isGate && planetResource(r.state, s) === courtCard(card).suit && s !== q,
    )
    if (same === undefined) return
    const next = settled(answered(taking(readied(held(r.state, same, 'red', 3), same), 'Battle'), alt('break')))
    expect(next.state.log).toContain(`${courtCard(card).name} went on top of the Court deck`)
  })

  it('is scrapped when the Planet Breaker, holding the Planet Hammer, gains one', () => {
    const base = hammered()
    const card = REFUGEES[0]!
    const state = { ...base, courtCards: place(base.courtCards, [card], CourtPile.secured('red')) }
    const r = advance(state, STOP)
    expect(hasGuild(r.state, 'red', card)).toBe(false)
    expect(contentsOf(r.state.courtCards, COURT_SCRAP)).toContain(card)
    expect(r.state.log).toContain(`red has the Planet Hammer and scrapped ${courtCard(card).name}`)
    // A rival keeps theirs.
    const rival = { ...base, courtCards: place(base.courtCards, [card], CourtPile.secured('yellow')) }
    expect(hasGuild(advance(rival, STOP).state, 'yellow', card)).toBe(true)
  })
})

