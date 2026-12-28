/**
 * The Steward kept for Act III, PR L14 of docs/30: the setup and the two grand ambitions, Imperial
 * Sponsor and declaring the Sponsored ambition (`imperial-sponsor.ts`), and Govern with Authority
 * under each Policy (`edicts.ts`). The two new cards that its Act II Resolution card carries here
 * are in `steward-last-cards.test.ts`.
 */

import {
  CourtPile,
  Location,
  OATH_OF_PEACE,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  recordRulesVersion,
  register,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  AUTHORITY,
  EVENT_CONTINUE,
  FATE,
  FATE_ACTS,
  IMPERIAL_QUORUM,
  IMPERIAL_SPONSOR,
  POLICY_NAME,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  favorsOf,
  governsWithAuthority,
  grandAmbitionsNow,
  isBuilt,
  resolutionApplies,
  sponsoredAmbition,
  trustTokens,
  withCampaignState,
} from '../src/index.js'
import type { Policy } from '../src/index.js'
import { empireControls } from '../src/control.js'
import { gainFlagship } from '../src/flagship.js'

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

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => actions(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const askedOf = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
/** Past the board of slots that a gain opens, where nothing has to go. */
const settled = (r: RuleResult): RuleResult => {
  const done = actions(r).find((a) => a.type === 'resources/arrange-done')
  return done === undefined ? r : applyExternal(r, done, registry)
}
/** Go on from the edict's stops, answering nothing else. */
const on = (r: RuleResult): RuleResult => {
  const go = actions(r).find((a) => a.type === EVENT_CONTINUE)
  if (go === undefined) throw new Error(`not at a stop: ${labels(r).join(' | ')}`)
  return applyExternal(r, go, registry)
}

/** Every figure off the map, the Guild cards out of hands, and the resources in the supply. */
function cleared(state: GameState): GameState {
  let { figures, resources, courtCards } = state
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...securedCards(state, f)]) courtCards = move(courtCards, id, CourtPile.discard())
  return { ...state, figures, resources, courtCards, damaged: [] }
}

/**
 * Act III with yellow the Steward kept, before the setup: red First Regent, blue and white Outlaws.
 */
function table(campaign: object = {}): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'steward' }) })
  let r: RuleResult = startGame(recordRulesVersion(options), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  const state: GameState = {
    ...cleared(r.state),
    act: 3,
    chapter: 2,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(SEATS.map((f) => [f, 0])),
    initiativeOrder: SEATS,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { red: 'overlord', yellow: 'steward', blue: 'guardian', white: 'judge' },
    objectives: {},
    regents: ['red', 'yellow'],
    firstRegent: 'red',
    policy: 'peace',
    council: 'decided',
    laws: [],
    edicts: [IMPERIAL_QUORUM],
    ...campaign,
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.steward[3]!.setUp(state, 'yellow', STOP)
/** The setup, answered with the Policy on top. */
function act(policy: Policy = 'peace', campaign: object = {}): GameState {
  const r = setUp(table(campaign))
  return withCampaignState(r.state, { policy })
}

function onto(state: GameState, to: string, r: Resource, n = 1): GameState {
  let resources = state.resources.contents.has(to) ? state.resources : register(state.resources, to)
  for (const id of supplyOf(resources, r).slice(0, n)) resources = move(resources, id, to)
  return { ...state, resources }
}
const inTrust = (state: GameState, ...kinds: Resource[]): GameState => kinds.reduce((s, r) => onto(s, TRUST, r), state)
function having(state: GameState, f: FactionId, ...kinds: Resource[]): GameState {
  let next = state
  for (const r of kinds) {
    const slot = [0, 1, 2, 3, 4, 5].map((i) => ResourceSlot.citySlot(f, i)).find((s) => contentsOf(next.resources, s).length === 0)!
    next = onto(next, slot, r)
  }
  return next
}
/** The supply of each type left with this many, the rest out of the way. */
function supplies(state: GameState, left: Partial<Record<Resource, number>>): GameState {
  let resources = register(state.resources, 'test:gone')
  for (const r of ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'] as const) {
    for (const id of [...supplyOf(resources, r)].slice(left[r] ?? 0)) resources = move(resources, id, 'test:gone')
  }
  return { ...state, resources }
}
const count = (state: GameState, f: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, f), r)
const trust = (state: GameState): string[] => trustTokens(state).map((id) => parseResourceToken(id).resource).sort()

function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const systems = table().board.systems
const planets = systems.filter((s) => !systemInfo(s).isGate)
const gates = systems.filter((s) => systemInfo(s).isGate)
const ships = (state: GameState, color: ColorId, s: SystemId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color && parseFigureId(id).piece === 'Ship').length
const agentless = (state: GameState, f: FactionId): GameState => {
  let figures = register(state.figures, 'test:agents')
  for (const id of [...contentsOf(figures, Location.reserve(f))]) if (parseFigureId(id).piece === 'Agent') figures = move(figures, id, 'test:agents')
  return { ...state, figures }
}
/** `n` of a player's cities out of the supply, off the map, so their player board shows it. */
function built(state: GameState, f: FactionId, n: number): GameState {
  const gone = `test:built:${f}`
  let figures = register(state.figures, gone)
  for (const id of contentsOf(figures, Location.reserve(f)).filter((x) => parseFigureId(x).piece === 'City').slice(0, n)) figures = move(figures, id, gone)
  return { ...state, figures }
}
const withFlagship = (state: GameState, f: FactionId, s: SystemId): GameState => {
  const ask = gainFlagship(put(state, f, 'Ship', s), f, { hull: 'City' }, STOP)
  const here = actions(ask).find((a) => a['system'] === s)
  return here === undefined ? ask.state : applyExternal(ask, here, registry).state
}
const power = (state: GameState, f: FactionId): number => state.power[f] ?? 0
const markers = (high: number, low: number, ambition: Ambition): GameState['declared'][number] =>
  ({ ambition, marker: { high, low } }) as GameState['declared'][number]

describe('the Steward kept for Act III', () => {
  it('is built from version 58, with its edicts to read, and so is its Act II Resolution card', () => {
    expect([isBuilt('steward', 3), isBuilt('steward', 3, 57)]).toEqual([true, false])
    expect([resolutionApplies('steward', 2), resolutionApplies('steward', 2, 57)]).toEqual([true, false])
    expect(FATE.steward.last?.objective).toBe('Entrench the Empire in the Reach')
    expect(FATE.steward.last?.edicts?.map(({ id }) => id)).toEqual([IMPERIAL_SPONSOR, AUTHORITY.peace, AUTHORITY.escalation, AUTHORITY.war])
  })

  it('adds Imperial Sponsor, puts the token on the tile, and has the First Regent choose the Policy', () => {
    const before = table()
    const r = setUp(before)
    expect(campaignState(r.state).edicts).toEqual([IMPERIAL_QUORUM, IMPERIAL_SPONSOR])
    expect([campaignState(r.state).sponsored, sponsoredAmbition(r.state)]).toEqual(['tile', undefined])
    expect([governsWithAuthority(before), governsWithAuthority(r.state)]).toEqual([false, true])
    expect(campaignState(r.state).objectives).toEqual({})
    expect(askedOf(r)).toBe('red')
    expect(labels(r).sort()).toEqual((['war', 'peace', 'escalation'] as const).map((p) => `Put ${POLICY_NAME[p]} on top`).sort())
    const picked = chose(r, `Put ${POLICY_NAME.escalation} on top`)
    expect(campaignState(picked.state).policy).toBe('escalation')
    expect(stopped(picked)).toBe(true)
    expect(said(before, picked.state)).toEqual([
      'yellow is the Steward: Entrench the Empire in the Reach',
      'Imperial Sponsor was added to the rules booklet, and the Sponsored token put on the First Regent tile',
      'Govern with Authority took the place of Govern the Imperial Reach',
      `red put ${POLICY_NAME.escalation} on top of Govern with Authority`,
    ])
  })

  it('has the Steward choose where nobody is First Regent, and no War for a holder of Oath of Peace', () => {
    const none = setUp(table({ regents: [], firstRegent: undefined }))
    expect(askedOf(none)).toBe('yellow')
    const sworn = setUp({ ...table(), lores: { red: [OATH_OF_PEACE] } })
    expect(labels(sworn)).not.toContain(`Put ${POLICY_NAME.war} on top`)
    expect(labels(sworn)).toHaveLength(2)
  })
})

describe('the grand ambitions', () => {
  const now = (state: GameState): { met: boolean; why: string }[] => grandAmbitionsNow(state, 'yellow')!.map(({ met, why }) => ({ met, why }))

  it('the first: a Regent, with every Outlaw city on the map in a system the Empire controls', () => {
    const [a, b] = planets as [SystemId, SystemId]
    const cities = put(put(act(), 'blue', 'City', a), 'white', 'City', b)
    expect(now(cities)[0]).toEqual({ met: false, why: '2 Outlaw cities the Empire does not control' })
    const one = put(cities, 'empire', 'Ship', a)
    expect(now(one)[0]).toEqual({ met: false, why: '1 Outlaw city the Empire does not control' })
    const both = put(one, 'empire', 'Ship', b)
    expect(now(both)[0]).toEqual({ met: true, why: 'the Empire controls every Outlaw city' })
    // A Regent's city anywhere is nothing to it.
    expect(now(put(both, 'red', 'City', planets[5]!))[0]!.met).toBe(true)
  })

  it('and it is met with no Outlaw, or no Outlaw city on the map, one on a Flagship board included', () => {
    expect(now(act())[0]).toEqual({ met: true, why: 'no Outlaw city on the map' })
    expect(now(withFlagship(act(), 'blue', planets[0]!))[0]).toEqual({ met: true, why: 'no Outlaw city on the map' })
    const all = put(act('peace', { regents: SEATS }), 'blue', 'City', planets[0]!)
    expect(now(all)[0]).toEqual({ met: true, why: 'no player is an Outlaw' })
  })

  it('but never by a Steward who is an Outlaw', () => {
    expect(now(act('peace', { regents: ['red'] }))[0]).toEqual({ met: false, why: 'not a Regent' })
  })

  it("the second: First Regent, with more in the Trust than the chapter's number", () => {
    const two = inTrust(act(), 'Fuel', 'Relic')
    expect(now(inTrust(two, 'Relic'))[1]).toEqual({ met: false, why: 'not the First Regent' })
    const first = withCampaignState(two, { firstRegent: 'yellow' })
    expect(now(first)[1]).toEqual({ met: false, why: '2 resources in the Imperial Trust in chapter 2' })
    expect(now(inTrust(first, 'Relic'))[1]).toEqual({ met: true, why: '3 resources in the Imperial Trust in chapter 2' })
    expect(now({ ...first, chapter: 1 })[1]!.met).toBe(true)
  })
})

describe('Imperial Sponsor, the edict', () => {
  const resolve = (state: GameState): RuleResult => run(state, { type: 'campaign/imperial-sponsor', then: STOP })

  it('has the First Regent put the token on an undeclared ambition', () => {
    const state = { ...act(), declared: [markers(5, 3, 'Tycoon')] }
    const r = resolve(state)
    expect([askedOf(r), prompt(r)]).toEqual(['red', 'Imperial Sponsor: which ambition has the Sponsored token?'])
    expect(labels(r)).toEqual(['Sponsor Tyrant', 'Sponsor Warlord', 'Sponsor Keeper', 'Sponsor Empath'])
    const put = chose(r, 'Sponsor Keeper')
    expect(sponsoredAmbition(put.state)).toBe('Keeper')
    expect(said(state, put.state)).toEqual(['Imperial Sponsor: red put the Sponsored token on Keeper'])
    // With nothing to add, the question of the Trust is not asked.
    expect(stopped(put)).toBe(true)
  })

  it('lets them leave it where it is, on an ambition declared since too', () => {
    const state = withCampaignState({ ...act(), declared: [markers(5, 3, 'Keeper')] }, { sponsored: 'Keeper' })
    const r = resolve(state)
    expect(labels(r)).toEqual(['Sponsor Tycoon', 'Sponsor Tyrant', 'Sponsor Warlord', 'Leave it on Keeper', 'Sponsor Empath'])
    const left = chose(r, 'Leave it on Keeper')
    expect(sponsoredAmbition(left.state)).toBe('Keeper')
    expect(said(state, left.state)).toEqual(['Imperial Sponsor: red left the Sponsored token on Keeper'])
  })

  it('leaves the token on the tile with every ambition declared, and still takes a resource', () => {
    const full = act()
    const state = having({ ...full, declared: full.ambitions.map((a) => markers(5, 3, a)) }, 'red', 'Fuel')
    const r = resolve(state)
    expect(campaignState(r.state).sponsored).toBe('tile')
    expect(said(state, r.state)).toEqual(['Imperial Sponsor: every ambition is declared, so the token stays where it is'])
    expect(labels(r)).toEqual(['Add your Fuel', 'Add nothing'])
  })

  it('then lets them add 1 of their resources to the Trust, or none', () => {
    const state = having(act(), 'red', 'Relic', 'Fuel')
    const r = chose(resolve(state), 'Sponsor Tycoon')
    expect(prompt(r)).toBe('Imperial Sponsor: you may add 1 resource to the Imperial Trust')
    expect(labels(r)).toEqual(['Add your Fuel', 'Add your Relic', 'Add nothing'])
    const added = chose(r, 'Add your Relic')
    expect([trust(added.state), count(added.state, 'red', 'Relic')]).toEqual([['Relic'], 0])
    expect(stopped(added)).toBe(true)
    const kept = chose(r, 'Add nothing')
    expect(trust(kept.state)).toEqual([])
    expect(said(state, kept.state).at(-1)).toBe('Imperial Sponsor: red added nothing to the Imperial Trust')
  })

  it('does nothing with no First Regent, and resolves after the Policy', () => {
    const none = act('peace', { regents: [], firstRegent: undefined })
    const r = resolve(none)
    expect(stopped(r)).toBe(true)
    expect(said(none, r.state)).toEqual(['Imperial Sponsor: the Empire has no First Regent, so nothing happens'])
    // The whole of the Edicts, the Quorum's three parts first.
    const state = act()
    let all = run(state, { type: 'campaign/edicts', then: STOP })
    while (actions(all)[0]?.type !== 'campaign/sponsor') all = applyExternal(all, actions(all).at(-1)!, registry)
    expect(said(state, all.state).some((l) => l.startsWith('Imperial Quorum'))).toBe(true)
  })
})

describe('declaring the Sponsored ambition', () => {
  const marked = { high: 5, low: 3 }
  /** Tycoon sponsored, and `faction` as they have just declared it, or another. */
  const declares = (state: GameState, faction: FactionId, ambition: Ambition = 'Tycoon'): RuleResult => {
    const set = withCampaignState({ ...state, current: faction }, { sponsored: 'Tycoon' })
    const down = { ...set, declared: [...set.declared, { ambition, marker: marked } as GameState['declared'][number]] }
    const then = down.hooks.afterDeclare?.(down, faction, STOP) ?? STOP
    return run(down, then)
  }

  it('takes 1 resource from the Trust, pays the marker as second place, and returns the token', () => {
    const state = inTrust(act(), 'Fuel', 'Relic', 'Relic')
    const r = declares(state, 'yellow')
    expect([askedOf(r), labels(r)]).toEqual(['yellow', ['Take Fuel', 'Take Relic']])
    const took = settled(chose(r, 'Take Relic'))
    expect([trust(took.state), count(took.state, 'yellow', 'Relic'), power(took.state, 'yellow')]).toEqual([['Fuel', 'Relic'], 1, 3])
    expect(campaignState(took.state).sponsored).toBe('tile')
    expect(said(state, took.state)).toEqual([
      'Imperial Sponsor: yellow declared the Sponsored ambition, Tycoon',
      'Imperial Sponsor: yellow took Relic from the Imperial Trust',
      'Imperial Sponsor: yellow gained 3 Power, second place on the marker placed',
      'Imperial Sponsor: the Sponsored token went back to the First Regent tile',
    ])
    expect(stopped(took)).toBe(true)
  })

  it('asks nothing with one type to take, and still pays with the Trust empty', () => {
    const one = settled(declares(inTrust(act(), 'Fuel', 'Fuel'), 'red'))
    expect([stopped(one), count(one.state, 'red', 'Fuel'), trust(one.state)]).toEqual([true, 1, ['Fuel']])
    const state = act()
    const none = declares(state, 'red')
    expect([stopped(none), power(none.state, 'red')]).toEqual([true, 3])
    expect(said(state, none.state)).toContain('Imperial Sponsor: the Imperial Trust has nothing to take')
  })

  it('makes an Outlaw a Regent, and the First Regent where there was no Regent', () => {
    const state = inTrust(act(), 'Fuel')
    const r = declares(state, 'blue')
    expect(campaignState(r.state)).toMatchObject({ regents: ['red', 'yellow', 'blue'], firstRegent: 'red' })
    expect(said(state, r.state).at(-1)).toBe('blue became a Regent (Imperial Sponsor)')
    const empty = declares(act('peace', { regents: [], firstRegent: undefined }), 'blue')
    expect(campaignState(empty.state)).toMatchObject({ regents: ['blue'], firstRegent: 'blue' })
    expect(empty.state.log.at(-1)).toBe('blue became the First Regent')
  })

  it('is nothing for another ambition, and the token stays', () => {
    const state = inTrust(act(), 'Fuel')
    const r = declares(state, 'blue', 'Keeper')
    expect([stopped(r), power(r.state, 'blue'), sponsoredAmbition(r.state)]).toEqual([true, 0, 'Tycoon'])
    expect(said(state, r.state)).toEqual([])
  })

  it('makes room for the resource, where the slots are full', () => {
    const full = having(built(inTrust(act(), 'Relic'), 'yellow', 5), 'yellow', 'Fuel', 'Fuel', 'Fuel', 'Fuel', 'Fuel', 'Fuel')
    const r = declares(full, 'yellow')
    expect(askedOf(r)).toBe('yellow')
    expect(actions(r).every((a) => a.type.startsWith('resources/arrange'))).toBe(true)
  })
})

describe('Govern with Authority, the Demand', () => {
  const [a, b] = planets as [SystemId, SystemId]
  /** Blue an Outlaw with a city beside an Imperial ship, and white one beside none. */
  const held = (policy: Policy): GameState =>
    put(put(put(built(act(policy), 'red', 0), 'blue', 'City', a), 'empire', 'Ship', a), 'white', 'City', b)
  const demand = (state: GameState): RuleResult => run(state, { type: 'campaign/edicts', then: STOP })

  it('falls on an Outlaw with a city in a system the Empire controls, and on no other Outlaw', () => {
    const state = having(having(held('peace'), 'blue', 'Relic'), 'white', 'Relic')
    expect(empireControls(state, a)).toBe(true)
    const r = demand(state)
    expect(trust(r.state)).toEqual(['Relic'])
    expect(said(state, r.state)).toContain('red collected Relic from blue for the Imperial Trust')
    expect([count(r.state, 'blue', 'Relic'), count(r.state, 'white', 'Relic')]).toEqual([0, 1])
  })

  it('and on one whose Flagship is in such a system', () => {
    const flying = having(withFlagship(act('escalation'), 'blue', a), 'blue', 'Fuel')
    expect(trust(demand(flying).state)).toEqual([])
    expect(trust(demand(put(flying, 'empire', 'Ship', a)).state)).toEqual(['Fuel'])
  })

  it('does not fall on them without the card', () => {
    const state = withCampaignState(having(held('peace'), 'blue', 'Relic'), { edicts: [IMPERIAL_QUORUM] })
    expect(trust(demand(state).state)).toEqual([])
  })

  it('takes a Favor of an Outlaw with nothing, and has nothing to take of one with no agents', () => {
    const state = held('escalation')
    const r = demand(state)
    expect(favorsOf(r.state, 'red').some((id) => parseFigureId(id).color === 'blue')).toBe(true)
    const bare = agentless(state, 'blue')
    const none = demand(bare)
    expect(said(bare, none.state)).toContain('blue had nothing the Demand asks for, and no agent to give as a Favor')
    expect(campaignState(none.state).regents).toEqual(['red', 'yellow'])
  })

  it('under War, takes a trophy or captive of a rival Outlaw, and none of the First Regent', () => {
    let state = held('war')
    const ship = contentsOf(state.figures, Location.reserve('white')).find((id) => parseFigureId(id).piece === 'Ship')!
    state = { ...state, figures: move(state.figures, ship, Location.trophies('blue')) }
    const r = demand(state)
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([ship])
    expect(contentsOf(r.state.figures, Location.trophies('blue'))).toEqual([])
  })
})

describe('Govern with Authority, the Action', () => {
  /**
   * Under a Policy, with no Quorum, so that the First Regent enforces it: past the Demand's stop.
   */
  const enforced = (state: GameState): RuleResult => {
    const alone = withCampaignState(state, { edicts: [IMPERIAL_SPONSOR] })
    const asked = run(alone, { type: 'campaign/edicts', then: STOP })
    const stop = applyExternal(asked, actions(asked).find((a) => a.type === 'campaign/policy-enforce')!, registry)
    return [1, 2].reduce(settled, on(stop))
  }

  it("doubles each Regent's city bonus under Peace, and no Outlaw's", () => {
    const state = built(built(built(act('peace'), 'red', 5), 'yellow', 4), 'blue', 5)
    const r = enforced(state)
    expect([power(r.state, 'red'), power(r.state, 'yellow'), power(r.state, 'blue')]).toEqual([10, 4, 0])
    expect(said(state, r.state)).toContain('red gained 10 power for its cities, doubled')
  })

  it('places 4 ships under Escalation, or as many as there are', () => {
    const s = gates[0]!
    const state = put(act('escalation'), 'empire', 'Ship', s)
    expect(ships(enforced(state).state, 'empire', s)).toBe(5)
    let few = state
    let figures = register(few.figures, 'test:navy')
    for (const id of contentsOf(figures, Location.reserve('empire')).filter((x) => parseFigureId(x).piece === 'Ship').slice(3)) figures = move(figures, id, 'test:navy')
    few = { ...few, figures }
    expect(ships(enforced(few).state, 'empire', s)).toBe(4)
  })

  it('gives each Regent a Weapon under War, and then any 1 resource, chosen by whoever takes it', () => {
    const state = act('war')
    const r = enforced(state)
    expect([count(r.state, 'red', 'Weapon'), count(r.state, 'yellow', 'Weapon'), count(r.state, 'blue', 'Weapon')]).toEqual([1, 1, 0])
    expect([askedOf(r), prompt(r)]).toEqual(['red', 'Distribute Arms: give yourself any 1 resource'])
    expect(labels(r)).toEqual(['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'].map((x) => `Give yourself ${x}`))
    const next = settled(chose(r, 'Give yourself Relic'))
    expect([askedOf(next), prompt(next)]).toEqual(['red', 'Distribute Arms: give yellow any 1 resource'])
    const done = settled(chose(next, 'Give yellow Fuel'))
    expect([count(done.state, 'red', 'Relic'), count(done.state, 'yellow', 'Fuel')]).toEqual([1, 1])
    expect(said(state, done.state)).toEqual(
      expect.arrayContaining(['red was given a Weapon from the supply', 'red was given a Relic from the supply', 'yellow was given Fuel from the supply']),
    )
  })

  it('gives from the Trust where a supply is empty, each of its type', () => {
    const state = supplies(inTrust(act('war'), 'Weapon', 'Relic'), { Weapon: 1, Fuel: 1 })
    const r = enforced(state)
    // The Weapon of the supply, and then the Trust's.
    expect(said(state, r.state)).toEqual(expect.arrayContaining(['red was given a Weapon from the supply', 'yellow was given a Weapon from the Imperial Trust']))
    expect(labels(r)).toEqual(['Give yourself Fuel', 'Give yourself Relic from the Imperial Trust'])
    const done = settled(chose(r, 'Give yourself Relic from the Imperial Trust'))
    expect([count(done.state, 'red', 'Relic'), count(done.state, 'yellow', 'Fuel'), trust(done.state)]).toEqual([1, 1, []])
  })

  it('gives as much as there is, and lets a Regent be passed over for another', () => {
    const state = supplies(act('war'), { Fuel: 1 })
    const r = enforced(state)
    expect(said(state, r.state)).toContain('There are no Weapons to distribute')
    expect(labels(r)).toEqual(['Give yourself Fuel', 'Give yourself nothing'])
    const passed = chose(r, 'Give yourself nothing')
    expect([count(passed.state, 'red', 'Fuel'), count(passed.state, 'yellow', 'Fuel')]).toEqual([0, 1])
    const kept = settled(chose(r, 'Give yourself Fuel'))
    expect(said(state, kept.state)).toContain('There are no more resources to distribute')
    const bare = enforced(supplies(act('war'), {}))
    expect(said(state, bare.state)).toContain('There are no more resources to distribute')
  })
})
