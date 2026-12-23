/**
 * The Overlord in Act III (docs/30 section 6.1, PR T3; `overlord.ts`): its setup and the one
 * Outrage it may provoke, its final objective's two counts, Reach Rejects Overlord at each number
 * of Outrages, and two Sycophants in one hand. How a final objective wins is
 * `campaign-end.test.ts`'s.
 */

import {
  CourtPile,
  Location,
  OVERLORD_SYCOPHANTS,
  ResourceSlot,
  RESOURCES,
  SYCOPHANTS,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  gain,
  guildPreludes,
  hasGuild,
  isProtected,
  isResourceToken,
  move,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  provokeOutrage,
  recordRulesVersion,
  register,
  rulesOf,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATE_ACTS,
  MONOPOLIES,
  OVERLORD_OBJECTIVE,
  REACH_REJECTS_OVERLORD,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  edictInForce,
  fatesForSeats,
  fearAlone,
  isBuilt,
  objectiveOf,
  overlordScore,
  powerRejected,
  withCampaignState,
} from '../src/index.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const terminal: RuleModule = {
  id: 'test-terminal',
  perform: (state, action) =>
    action.type === 'test/stop'
      ? { state, continue: { kind: 'ask', faction: 'red', actions: [{ ...STOP, label: 'Stop' }] } }
      : { state, continue: UNHANDLED },
}
const registry = campaignRegistry().register(terminal)

const PROVOKE = 'campaign/overlord-outrage'
const DECLINE = 'campaign/overlord-decline'
const PLACE = 'campaign/planet-breaker-sycophants'

/**
 * Act III with red the Overlord, before its setup, and nobody holding a resource, a Guild card or
 * an Outrage.
 */
function table(players = 4): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })), registry)
  while (offered(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { resources, courtCards } = r.state
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of seats) for (const id of securedCards(r.state, f)) courtCards = move(courtCards, id, CourtPile.discard())
  const state = { ...r.state, resources, courtCards, act: 3, chapter: 1, ruleChain: [...r.state.ruleChain, 'test-terminal'] }
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'overlord' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const offered = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')

const setUp = (state: GameState): RuleResult => FATE_ACTS.overlord[3]!.setUp(state, 'red', STOP)
function answered(r: RuleResult, type: string, system?: SystemId): RuleResult {
  const answer = actions(r).find((a) => a.type === type && (system === undefined || a['system'] === system))
  if (answer === undefined) throw new Error(`${type} is not offered, among: ${offered(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/** Red the Overlord with the setup done and no Outrage provoked. */
const overlord = (players = 4): GameState => answered(setUp(table(players)), DECLINE).state

const planets = (state: GameState, r: Resource): SystemId[] => state.board.systems.filter((s) => planetResource(state, s) === r)

/** Outrages, marked and nothing else: what provoking them discards is not what is tested. */
const outraged = (state: GameState, ...types: Resource[]): GameState => ({ ...state, outraged: { ...state.outraged, red: types } })

function given(state: GameState, r: Resource, n = 1): GameState {
  let { resources } = state
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, 'red'), r).tracker
  return { ...state, resources }
}

/** A system with nothing in it but `n` fresh ships of a color. */
function heldBy(state: GameState, s: SystemId, color: ColorId, n = 1): GameState {
  let figures = state.figures.contents.has('test:gone') ? state.figures : register(state.figures, 'test:gone')
  for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, 'test:gone')
  const ships = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship')
  for (const id of ships.slice(0, n)) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: state.damaged.filter((id) => !ships.slice(0, n).includes(id)) }
}

/** Every planet emptied, so that nobody controls one. */
function emptied(state: GameState): GameState {
  return state.board.systems.reduce((next, s) => heldBy(next, s, 'red', 0), state)
}

const shipsAt = (state: GameState, s: SystemId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === 'red' && parseFigureId(id).piece === 'Ship').length
const shipsLeft = (state: GameState): number =>
  contentsOf(state.figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Ship').length

const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)

describe('the Overlord is built for Act III', () => {
  it('from rules version 35, with an objective, a card and an edict to read', () => {
    expect(isBuilt('overlord', 3)).toBe(true)
    expect(isBuilt('overlord', 3, 34)).toBe(false)
    expect(isBuilt('overlord', 2)).toBe(false)
    expect(FATE.overlord).toMatchObject({
      objective: 'Rule and Control by Fear Alone',
      cards: [OVERLORD_SYCOPHANTS],
      edicts: [{ id: REACH_REJECTS_OVERLORD, name: 'Reach Rejects Overlord' }],
    })
    // Act III has no Resolution card.
    expect(FATE_ACTS.overlord[3]!.resolve).toBeUndefined()
  })
})

describe("the Overlord's setup", () => {
  it('gives Sycophants, adds the edict and starts the marker at 20 at any table', () => {
    expect(OVERLORD_OBJECTIVE).toEqual({ 2: 20, 3: 20, 4: 20 })
    for (const players of [2, 3, 4]) {
      const before = table(players)
      const { state } = setUp(before)
      expect(objectiveOf(state, 'red')).toBe(20)
      expect(securedCards(state, 'red')).toEqual([OVERLORD_SYCOPHANTS])
      expect(edictInForce(before, REACH_REJECTS_OVERLORD)).toBe(false)
      expect(edictInForce(state, REACH_REJECTS_OVERLORD)).toBe(true)
      expect(said(before, state)).toEqual([
        'red is the Overlord: Rule and Control by Fear Alone',
        'red gained Sycophants',
        'Reach Rejects Overlord joined the Edicts',
        "red's objective marker starts at 20",
      ])
    }
  })

  it('offers a player with no Outrage every planet, controlled or not, and Decline', () => {
    const r = setUp(table())
    expect(r.continue).toMatchObject({ kind: 'ask', faction: 'red' })
    const all = r.state.board.systems.filter((s) => planetResource(r.state, s) !== undefined)
    expect(actions(r).filter((a) => a.type === PROVOKE).map((a) => a['system'])).toEqual(all)
    expect(offered(r).filter((t) => t !== PROVOKE)).toEqual([DECLINE])
    const fuel = planets(r.state, 'Fuel')[0]!
    expect(actions(r).find((a) => a['system'] === fuel)!['label']).toBe(`Provoke Fuel Outrage and place 2 ships at ${fuel}`)
  })

  it('provokes an ordinary Outrage of the planet’s type and places 2 fresh ships there', () => {
    // Two Fuel and a Relic in red's slots, and a Fuel Guild card and a Weapon one.
    let state = given(given(table(), 'Fuel', 2), 'Relic')
    for (const card of ['bc07', 'bc11']) state = { ...state, courtCards: move(state.courtCards, card, CourtPile.secured('red')) }
    expect([courtCard('bc07').loyal, courtCard('bc11').suit]).toEqual([true, 'Weapon'])
    const fuelCard = [...state.courtCards.at.keys()].find((id) => courtCard(id).kind === 'guild' && courtCard(id).suit === 'Fuel' && courtCard(id).loyal !== true)!
    state = { ...state, courtCards: move(state.courtCards, fuelCard, CourtPile.secured('red')) }

    const r = setUp(state)
    const s = planets(state, 'Fuel').find((p) => shipsAt(state, p) === 0)!
    const done = answered(r, PROVOKE, s)
    expect(stopped(done)).toBe(true)
    expect(outragedResources(done.state, 'red')).toEqual(['Fuel'])
    expect(contentsOf(done.state.figures, Location.outrage('red', 'Fuel'))).toHaveLength(1)
    const held = slotsOf(done.state, 'red').flatMap((slot) => contentsOf(done.state.resources, slot)).map((t) => parseResourceToken(t).resource)
    expect(held).toEqual(['Relic'])
    // The Fuel card is lost; a Loyal one stays, as after any Outrage, and so does what is not Fuel.
    expect([...securedCards(done.state, 'red')].sort()).toEqual(['bc07', 'bc11', OVERLORD_SYCOPHANTS])
    expect(shipsAt(done.state, s)).toBe(2)
    expect(done.state.damaged.filter((id) => contentsOf(done.state.figures, Location.system(s)).includes(id))).toEqual([])
    expect(shipsLeft(done.state)).toBe(shipsLeft(r.state) - 2)
  })

  it('does not let Sycophants answer that Outrage, the Planet Breaker’s card either, nor use it up', () => {
    const start = table()
    const both = { ...start, courtCards: place(start.courtCards, [SYCOPHANTS], CourtPile.secured('red')) }
    for (const state of [start, both]) {
      const r = setUp(state)
      const done = answered(r, PROVOKE)
      expect(stopped(done)).toBe(true)
      expect(campaignState(done.state).sycophants).toBeUndefined()
      expect(shipsLeft(done.state)).toBe(shipsLeft(r.state) - 2)
      // The next Outrage of the turn is answered.
      expect(offered(advance(provokeOutrage(done.state, 'red', 'Relic'), STOP, registry))).toContain(PLACE)
    }
  })

  it('may be declined, and places nothing then', () => {
    const r = setUp(table())
    const done = answered(r, DECLINE)
    expect(stopped(done)).toBe(true)
    expect(outragedResources(done.state, 'red')).toEqual([])
    expect(done.state.figures).toBe(r.state.figures)
    expect(said(r.state, done.state)).toEqual(['red provoked no Outrage at their setup'])
  })

  it('is not offered to a player who has any Outrage already', () => {
    const r = advance(outraged(table(), 'Material'), STOP, registry)
    const done = setUp(r.state)
    expect(done.continue).toEqual({ kind: 'then', action: STOP })
    expect(outragedResources(done.state, 'red')).toEqual(['Material'])
    expect(objectiveOf(done.state, 'red')).toBe(20)
  })

  it('places what the supply holds, and still provokes the Outrage with nothing there', () => {
    for (const n of [1, 0]) {
      const start = table()
      let figures = register(start.figures, 'test:gone')
      const ships = contentsOf(figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Ship')
      for (const id of ships.slice(n)) figures = move(figures, id, 'test:gone')
      const r = setUp({ ...start, figures })
      const done = answered(r, PROVOKE)
      expect(outragedResources(done.state, 'red')).toHaveLength(1)
      expect(shipsLeft(done.state)).toBe(0)
      expect(done.state.log.at(-1)).toMatch(n === 1 ? /^red placed 1 ship at \S+ for the Outrage$/ : /^red placed 0 ships at \S+ for the Outrage$/)
    }
  })

  it('refuses the Outrage of one who is not at their setup with none', () => {
    const r = setUp(table())
    const action = actions(r)[0]!
    expect(() => advance(outraged(r.state, 'Relic'), action, registry)).toThrow(/may not provoke/)
    expect(() => advance(r.state, { ...action, faction: 'yellow' }, registry)).toThrow(/may not provoke/)
  })
})

describe('Rule by Fear Alone', () => {
  it('counts a type once, however many they have, and only where they have the Outrage', () => {
    const state = emptied(given(given(given(overlord(), 'Fuel', 2), 'Relic'), 'Material'))
    expect(overlordScore(state, 'red')).toBeUndefined()
    expect(fearAlone(outraged(state, 'Fuel'), 'red')).toEqual({ resources: ['Fuel'], planets: [] })
    expect(overlordScore(outraged(state, 'Fuel', 'Relic', 'Weapon'), 'red')).toEqual({ by: 2, why: 'having Outraged Fuel and Relic' })
  })

  it('counts the Imperial Trust for the First Regent, and for no other Regent', () => {
    const start = outraged(emptied(overlord()), 'Psionic')
    const state = { ...start, resources: move(start.resources, supplyOf(start.resources, 'Psionic')[0]!, TRUST) }
    expect(fearAlone(withCampaignState(state, { regents: ['red', 'blue'], firstRegent: 'blue' }), 'red').resources).toEqual([])
    expect(fearAlone(withCampaignState(state, { regents: ['red', 'blue'], firstRegent: 'red' }), 'red').resources).toEqual(['Psionic'])
  })

  it('counts the supply on a Monopoly they hold, while it has any', () => {
    const start = outraged(emptied(overlord()), 'Material')
    expect(MONOPOLIES.some((m) => m.resource === 'Material')).toBe(true)
    const state = withCampaignState(start, { monopolies: { Material: 'red' } })
    expect(fearAlone(start, 'red').resources).toEqual([])
    expect(fearAlone(state, 'red').resources).toEqual(['Material'])
    let resources = register(state.resources, 'test:gone')
    for (const token of supplyOf(resources, 'Material')) resources = move(resources, token, 'test:gone')
    expect(fearAlone({ ...state, resources }, 'red').resources).toEqual([])
  })
})

describe('Control by Fear Alone', () => {
  it('is 2 for a type, however many planets of it, and only where they have the Outrage', () => {
    let state = emptied(overlord())
    for (const s of planets(state, 'Weapon').slice(0, 2)) state = heldBy(state, s, 'red')
    state = heldBy(state, planets(state, 'Relic')[0]!, 'red')
    expect(overlordScore(outraged(state, 'Fuel'), 'red')).toBeUndefined()
    expect(overlordScore(outraged(state, 'Weapon'), 'red')).toEqual({ by: 2, why: 'controlling Outraged Weapon planets' })
    expect(overlordScore(outraged(state, 'Weapon', 'Relic'), 'red')).toEqual({ by: 4, why: 'controlling Outraged Weapon and Relic planets' })
    const rival = heldBy(state, planets(state, 'Relic')[0]!, 'yellow')
    expect(fearAlone(outraged(rival, 'Weapon', 'Relic'), 'red').planets).toEqual(['Weapon'])
  })

  it('counts the systems the Empire controls for the First Regent', () => {
    const start = outraged(emptied(overlord()), 'Fuel')
    const state = heldBy(start, planets(start, 'Fuel')[0]!, 'empire')
    expect(fearAlone(withCampaignState(state, { regents: ['red', 'blue'], firstRegent: 'blue' }), 'red').planets).toEqual([])
    expect(fearAlone(withCampaignState(state, { regents: ['red', 'blue'], firstRegent: 'red' }), 'red').planets).toEqual(['Fuel'])
  })
})

describe('the count at a chapter’s end', () => {
  const FIVE = [...RESOURCES]
  const scored = (state: GameState, ...declared: Ambition[]): GameState => {
    const markers = declared.map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 }))
    // One step: the chapter's end that follows the scoring is not what is read here.
    return registry.get('campaign').perform({ ...state, declared: markers }, { type: 'ambition/score' }).state
  }

  it('moves the marker for both counts at once, in the action that scores', () => {
    let state = heldBy(emptied(given(overlord(), 'Fuel')), planets(table(), 'Fuel')[0]!, 'red')
    state = outraged(state, 'Fuel')
    const after = scored(state)
    expect(objectiveOf(after, 'red')).toBe(17)
    expect(after.log).toContain('red advanced their objective 3 for having Outraged Fuel and controlling Outraged Fuel planets: 17 to go')
  })

  it('is at most 15, with all five Outrages', () => {
    let state = emptied(overlord())
    for (const r of FIVE) state = heldBy(state, planets(state, r)[0]!, 'red')
    // Four slots at most are open here, so the fifth type is a Monopoly's.
    for (const r of FIVE) state = withCampaignState(state, { monopolies: { ...campaignState(state).monopolies, [r]: 'red' } })
    const after = scored(outraged(state, ...FIVE))
    expect(objectiveOf(after, 'red')).toBe(5)
    expect(objectiveOf(scored(after), 'red')).toBe(0)
  })

  it('reads the table as the scoring began: a Cartel takes the type too late', () => {
    let state = outraged(emptied(given(overlord(), 'Fuel')), 'Fuel')
    const cartel = 'bc06'
    expect(courtCard(cartel).name).toBe('Fuel Cartel')
    const courtCards = state.courtCards.at.has(cartel)
      ? move(state.courtCards, cartel, CourtPile.secured('blue'))
      : place(state.courtCards, [cartel], CourtPile.secured('blue'))
    state = { ...state, courtCards }
    const after = scored(state)
    expect(after.log).toContain('red discarded 1 Fuel (Fuel Cartel)')
    expect(fearAlone(after, 'red').resources).toEqual([])
    expect(objectiveOf(after, 'red')).toBe(19)
  })

  it('moves nobody else’s marker, and none in a game whose rules are older', () => {
    const state = outraged(emptied(given(overlord(), 'Fuel')), 'Fuel')
    expect(campaignState(scored(state)).objectives).toEqual({ red: 19 })
    expect(campaignState(scored({ ...state, rulesVersion: 34 })).objectives).toEqual({ red: 20 })
  })
})

describe('Reach Rejects Overlord', () => {
  const edicts = (state: GameState): RuleResult => advance(state, { type: 'campaign/edicts', then: STOP }, registry)
  /** The Edicts, with a First Regent's questions passed over: there is none here. */
  const resolved = (n: number, power = 4): GameState => {
    const state = { ...outraged(overlord(), ...RESOURCES.slice(0, n)), power: { red: power, yellow: 7, blue: 0, white: 2 } }
    const r = edicts(state)
    expect(stopped(r)).toBe(true)
    return r.state
  }

  it('takes 1, 3, 6, 8 or 10 Power for 1 to 5 Outrages, below 0 if need be, and none for none', () => {
    expect([0, 1, 2, 3, 4, 5].map((n) => resolved(n).power['red'])).toEqual([4, 3, 1, -2, -4, -6])
    expect(resolved(2).power).toEqual({ red: 1, yellow: 7, blue: 0, white: 2 })
    expect(resolved(3).log.at(-1)).toBe('red, the Overlord, lost 6 Power for 3 Outrages (Reach Rejects Overlord)')
    expect(resolved(1).log.at(-1)).toBe('red, the Overlord, lost 1 Power for 1 Outrage (Reach Rejects Overlord)')
    expect(resolved(0).log.at(-1)).toBe('red, the Overlord, has no Outrage and lost no Power (Reach Rejects Overlord)')
    expect(powerRejected(outraged(overlord(), 'Fuel', 'Relic'), 'red')).toBe(3)
  })

  it('takes it from the First Regent as from an Outlaw, after the Policy', () => {
    const state = withCampaignState(
      { ...outraged(overlord(), 'Fuel', 'Relic'), power: { red: 9 } },
      { regents: ['red'], firstRegent: 'red' },
    )
    let r = edicts(state)
    for (let i = 0; i < 20 && !stopped(r); i++) {
      expect(r.state.power['red']).toBe(9)
      r = applyExternal(r, actions(r).at(-1)!, registry)
    }
    expect(stopped(r)).toBe(true)
    expect(r.state.power['red']).toBe(6)
  })

  it('is not among the Edicts of a game with no Overlord', () => {
    const state = outraged(table(), 'Fuel')
    const r = edicts(state)
    expect(stopped(r)).toBe(true)
    expect(r.state.power).toEqual(state.power)
  })
})

describe('the Overlord’s Sycophants', () => {
  it('is the Planet Breaker’s card in every rule', () => {
    expect(rulesOf(OVERLORD_SYCOPHANTS)).toBe(SYCOPHANTS)
    expect(courtCard(OVERLORD_SYCOPHANTS)).toMatchObject({ name: 'Sycophants', suit: 'Weapon', keys: 0, keptOnOutrage: true })
    expect(isProtected(OVERLORD_SYCOPHANTS)).toBe(true)
    const state = overlord()
    expect(securedCards(provokeOutrage(state, 'red', 'Weapon'), 'red')).toEqual([OVERLORD_SYCOPHANTS])
    const s = planets(state, 'Fuel')[0]!
    expect(guildPreludes(heldBy(state, s, 'red'), 'red')).toContainEqual({ kind: 'ships', card: OVERLORD_SYCOPHANTS })
  })

  it('places its ships once a turn, and with the Planet Breaker’s held too each does', () => {
    const provoked = (state: GameState, r: Resource): RuleResult => advance(provokeOutrage(state, 'red', r), STOP, registry)
    const one = overlord()
    const first = answered(provoked(one, 'Fuel'), PLACE)
    expect(stopped(first)).toBe(true)
    expect(stopped(provoked(first.state, 'Relic'))).toBe(true)

    // Both answer one Outrage, one after the other.
    const two = { ...one, courtCards: place(one.courtCards, [SYCOPHANTS], CourtPile.secured('red')) }
    const s = planets(two, 'Fuel')[0]!
    const before = shipsAt(two, s)
    const again = answered(provoked(two, 'Fuel'), PLACE, s)
    expect(offered(again)).toContain(PLACE)
    const both = answered(again, PLACE, s)
    expect(stopped(both)).toBe(true)
    expect(shipsAt(both.state, s)).toBe(before + 4)
    expect(stopped(provoked(both.state, 'Relic'))).toBe(true)

    // Or one each of two, in one turn.
    const declined = answered(again, 'campaign/planet-breaker-decline')
    expect(stopped(declined)).toBe(true)
    const later = answered(provoked(declined.state, 'Relic'), PLACE)
    expect(stopped(later)).toBe(true)
    expect(hasGuild(later.state, 'red', SYCOPHANTS)).toBe(true)
  })
})
