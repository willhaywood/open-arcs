/**
 * The Pacifist in Act II (Fate 14, `pacifist.ts`, `witness-move.ts`), PR B2 of docs/28: its setup,
 * which clears Outrage, sets out the Witnesses and replenishes the fleet; the Witnesses, which move
 * alone or with ships, are turned to Psionic in the Prelude and cannot be harmed; the Well of
 * Empathy, which sends Trophies home for Psionic and holds any number of it; the objective, moved
 * by each Psionic spent and before each chapter is scored; and the Resolution card.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  Prelude,
  ResourceSlot,
  SPRINTER_DRIVES,
  ScoreAmbitions,
  WELL_OF_EMPATHY,
  advance,
  applyExternal,
  arrangeThen,
  battleTargetsAt,
  connectedSystems,
  contentsOf,
  countResource,
  figureId,
  gain,
  hasLore,
  move,
  moveDestinations,
  openSlots,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  present,
  provokeOutrage,
  recordRulesVersion,
  register,
  replayGame,
  resourceToken,
  rules,
  slotsOf,
  startGame,
  supplyOf,
  system,
  targetsAt,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATE_ACTS,
  PACIFIST_OBJECTIVE,
  WELL,
  WITNESSES_ABILITY,
  WITNESS_PSIONIC,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  fleetOnMap,
  isBuilt,
  objectiveOf,
  onlyWitnesses,
  resolutionOf,
  wellTokens,
  withCampaignState,
  witnessSystems,
  witnessesAt,
  witnessesOnMap,
  witnessesToFlip,
} from '../src/index.js'
import type { FateAct } from '../src/index.js'
import { actTwoOver, atActThree } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
/** An action that goes on to the stop, so play is between steps once. */
const GO: Action = { type: 'test/go' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : action.type === 'test/go'
        ? { state, continue: C.then(STOP) }
        : unhandled(state),
})

/** A game through Act I's setup, each player taking the first building offered. */
function afterSetup(players = 4): RuleResult {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(
    recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })),
    registry,
  )
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A table in Act II with red the Pacifist, before its setup: Act I's opening map, made Act II's. */
function table(players = 4): GameState {
  const { state } = afterSetup(players)
  return withCampaignState(
    { ...state, act: 2, chapter: 1, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'pacifist' }, objectives: {} },
  )
}

/** The Pacifist's setup, called as the act's setup calls it, and going on to a stop. */
const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult => FATE_ACTS.pacifist[2]!.setUp(state, faction, STOP)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('nothing is asked')
  const answer = r.continue.actions.find(pick)
  if (answer === undefined) {
    throw new Error(`not offered, among: ${r.continue.actions.map((a) => String(a['label'] ?? a.type)).join(' | ')}`)
  }
  return applyExternal(r, answer, registry)
}
const ofType = (type: string, also: (a: Action) => boolean = () => true) => (a: Action): boolean => a.type === type && also(a)
const offered = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : [])
const labels = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => String(a['label'])) : [])
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')

/** Red as the Pacifist with their setup done, each ship placed in the first system offered. */
function pacifist(players = 4): GameState {
  let r = setUp(table(players))
  while (!stopped(r)) r = answered(r, () => true)
  return r.state
}

const figures = (state: GameState, at: string, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, at).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })

/** Resources of a type given to a player's slots, from the supply. */
function given(state: GameState, faction: FactionId, r: Resource, n = 1): GameState {
  let resources = state.resources
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, faction), r).tracker
  return { ...state, resources }
}

/** Every slot of a player's emptied back to the supply. */
function stripped(state: GameState, faction: FactionId): GameState {
  let resources = state.resources
  for (const slot of slotsOf(state, faction)) {
    for (const token of contentsOf(resources, slot)) resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
  }
  return { ...state, resources }
}

/** Every open slot of a player's filled, with `r` while the supply has it and then with others. */
function filled(state: GameState, faction: FactionId, r: Resource = 'Material'): GameState {
  let next = state
  for (const kind of [r, 'Material', 'Fuel', 'Relic', 'Psionic'] as const) {
    const open = openSlots(next.resources, slotsOf(next, faction)).length
    next = given(next, faction, kind, Math.min(open, supplyOf(next.resources, kind).length))
  }
  return next
}

/** A Court card into a player's secured cards, from wherever it is, or from the box. */
function secure(state: GameState, faction: FactionId, card: string): GameState {
  const at = CourtPile.secured(faction)
  const courtCards = state.courtCards.at.has(card) ? move(state.courtCards, card, at) : place(state.courtCards, [card], at)
  return { ...state, courtCards }
}

/** Every piece in a system sent home. */
function bare(state: GameState, s: SystemId): GameState {
  let figs = state.figures
  const here = contentsOf(figs, Location.system(s))
  for (const id of here) figs = move(figs, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures: figs, damaged: state.damaged.filter((id) => !here.includes(id)) }
}

/** `n` fresh ships of a color's from their supply into a system. */
function ships(state: GameState, color: ColorId, s: SystemId, n: number): GameState {
  let figs = state.figures
  const supply = figures(state, Location.reserve(color), color, 'Ship').slice(0, n)
  if (supply.length < n) throw new Error(`${color} has not ${n} ships in supply`)
  for (const id of supply) figs = move(figs, id, Location.system(s))
  return { ...state, figures: figs }
}

/** `n` of red's Witnesses in a system, from wherever they are. */
function witnessesTo(state: GameState, s: SystemId, n: number): GameState {
  let figs = state.figures
  const all = Array.from({ length: 4 }, (_, i) => figureId('red', 'Witness', i + 1))
  const there = witnessesAt(state, 'red', s)
  for (const id of all.filter((w) => !there.includes(w)).slice(0, n - there.length)) figs = move(figs, id, Location.system(s))
  return { ...state, figures: figs }
}

/** Red's fleet called home, so that only what a test places is on the map. */
function fleetHome(state: GameState): GameState {
  let figs = state.figures
  for (const s of state.board.systems) {
    for (const id of figures(state, Location.system(s), 'red', 'Ship')) figs = move(figs, id, Location.reserve('red'))
  }
  return { ...state, figures: figs, current: 'red' }
}

/** Psionic put on the Well of Empathy, from the supply. */
function welled(state: GameState, n: number): GameState {
  let resources = state.resources
  for (const token of supplyOf(resources, 'Psionic').slice(-n)) resources = move(resources, token, WELL)
  return { ...state, resources }
}

const psionicIn = (state: GameState, faction: FactionId): number => countResource(state.resources, slotsOf(state, faction), 'Psionic')

const planetsOf = (state: GameState, r: Resource): SystemId[] => state.board.systems.filter((s) => planetResource(state, s) === r)

const EMPATH = { ambition: 'Empath', marker: { high: 5, low: 3 }, round: 0 } as const

/** Loyal Empaths. */
const LOYAL_EMPATHS = 'bc19'

describe('the Pacifist is built for Act II', () => {
  it('has an entry for Act II and none for Act I, under rules version 19 and later', () => {
    expect(isBuilt('pacifist', 2)).toBe(true)
    expect(isBuilt('pacifist', 2, 18)).toBe(false)
    expect(isBuilt('pacifist', 1)).toBe(false)
    expect(FATE.pacifist.cards).toEqual([WELL_OF_EMPATHY])
    expect(FATE.pacifist.abilities).toEqual([{ id: WITNESSES_ABILITY, name: 'Witnesses' }])
  })
})

describe("the Pacifist's setup", () => {
  it('starts the objective marker at 16, 14 or 12 by the number of players', () => {
    expect(PACIFIST_OBJECTIVE).toEqual({ 2: 16, 3: 14, 4: 12 })
    for (const players of [2, 3, 4]) expect(objectiveOf(pacifist(players), 'red')).toBe(PACIFIST_OBJECTIVE[players])
  })

  it('places a Witness at each of the 4 Weapon planets, gains the Well, and sets 4 Psionic aside', () => {
    for (const players of [2, 3, 4]) {
      const state = pacifist(players)
      const planets = planetsOf(state, 'Weapon')
      expect(planets).toHaveLength(4)
      expect(witnessSystems(state, 'red')).toEqual(planets)
      expect(witnessesOnMap(state)).toBe(4)
    }
    const state = pacifist()
    expect(hasLore(state, 'red', WELL_OF_EMPATHY)).toBe(true)
    expect(wellTokens(state, 'red')).toEqual([])
    expect(contentsOf(state.resources, WITNESS_PSIONIC)).toEqual([6, 7, 8, 9].map((n) => resourceToken('Psionic', n)))
  })

  it('clears every Outrage, and replenishes the fleet to 8 Loyal ships', () => {
    let r = setUp(provokeOutrage(provokeOutrage(table(), 'red', 'Material'), 'red', 'Weapon'))
    expect(outragedResources(r.state, 'red')).toEqual([])
    expect(r.continue.kind === 'ask' && r.continue.prompt).toMatch(/^Pacifist: replenish your fleet, a ship in any system \(\d of 8 on the map\)$/)
    while (!stopped(r)) r = answered(r, () => true)
    expect(fleetOnMap(r.state, 'red')).toBe(8)
  })
})

describe('a Witness as a piece', () => {
  /** A Weapon planet with red's Witness and nothing else, and nothing of anyone's. */
  const lone = (): { state: GameState; s: SystemId } => {
    const state = fleetHome(pacifist())
    const s = planetsOf(state, 'Weapon')[0]!
    return { state: witnessesTo(bare(state, s), s, 1), s }
  }

  it('is Loyal there, and adds nothing to control', () => {
    const { state, s } = lone()
    expect(present(state, 'red', s)).toBe(true)
    expect(rules(state, 'red', s)).toBe(false)
    expect(rules(ships(state, 'yellow', s, 1), 'yellow', s)).toBe(true)
  })

  it('is not battled where it stands without other pieces, and is with one', () => {
    const { state, s } = lone()
    const yellow = { ...ships(state, 'yellow', s, 2), current: 'yellow' as FactionId }
    expect(onlyWitnesses(yellow, 'red', s)).toBe(true)
    expect(targetsAt(yellow, s, 'yellow')).not.toContain('red')
    expect(battleTargetsAt(yellow, s, 'yellow')).not.toContain('red')
    const joined = ships(yellow, 'red', s, 1)
    expect(battleTargetsAt(joined, s, 'yellow')).toContain('red')
    // Nor is it hit: the hits go to the ship, and there are no more once it is gone.
    const ship = figures(joined, Location.system(s), 'red', 'Ship')[0]!
    const ctx = { faction: 'yellow', system: s, enemy: 'red', self: 0, intercepted: 0, ships: 3, buildings: 0, keys: 0, razed: false, then: STOP }
    let r = advance(joined, { type: 'battle/hit', faction: 'yellow', ctx, phase: 'ships', target: ship }, registry)
    r = r.continue.kind === 'ask' && offered(r).includes('battle/hit') ? answered(r, ofType('battle/hit')) : r
    expect(contentsOf(r.state.figures, Location.trophies('yellow'))).toEqual([ship])
    expect(witnessesAt(r.state, 'red', s)).toHaveLength(1)
    expect(offered(r)).not.toContain('battle/hit')
  })

  it('lets red build beside it, with no other Loyal piece there', () => {
    const { state } = lone()
    const s = planetsOf(state, 'Weapon').find((x) => (system(x).buildingSlots ?? 0) > 0)!
    const alone = witnessesTo(bare(state, s), s, 1)
    const builds = (from: GameState): SystemId[] => {
      const r = advance(from, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, registry)
      return r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a['system'] === s).map((a) => a['system'] as SystemId) : []
    }
    expect(builds(alone).length).toBeGreaterThan(0)
    expect(builds(bare(state, s))).toEqual([])
  })

  it('lets red, a regent, command the Imperial ships there', () => {
    const { state, s } = lone()
    const regent = withCampaignState(ships(state, 'empire', s, 1), { regents: ['red'], firstRegent: undefined })
    expect(rules(regent, 'red', s)).toBe(true)
    const none = { ...regent, figures: move(regent.figures, witnessesAt(regent, 'red', s)[0]!, Location.reserve('red')) }
    expect(rules(none, 'red', s)).toBe(false)
  })
})

describe('moving Witnesses', () => {
  /** Red with 2 ships and `n` Witnesses in a planet beside its gate, and nothing else there. */
  function stack(n: number, fleet = 2): { state: GameState; s: SystemId; gate: SystemId } {
    let state = fleetHome(pacifist())
    const s = planetsOf(state, 'Weapon')[0]!
    const gate = connectedSystems(state.board, s).find((x) => system(x).isGate)!
    state = bare(bare(state, s), gate)
    return { state: ships(witnessesTo(state, s, n), 'red', s, fleet), s, gate }
  }
  const pick = (state: GameState, from: SystemId, to: SystemId): RuleResult =>
    advance(state, { type: 'action/move-pick', faction: 'red', from, to, then: STOP }, registry)

  it('asks how many go with the ships, and those named go', () => {
    const { state, s, gate } = stack(3)
    const count = pick(state, s, gate)
    const asked = answered(count, (a) => a.type === 'action/move-ships' && a['count'] === 2)
    expect(labels(asked)).toEqual(['Bring 3 Witnesses', 'Bring 2 Witnesses', 'Bring your Witness', 'Leave your Witnesses'])
    expect(asked.continue.kind === 'ask' && asked.continue.prompt).toBe(`Your Witnesses: how many go to ${gate} with the 2 ships?`)
    const two = answered(asked, (a) => a['carry'] === 2)
    expect(witnessesAt(two.state, 'red', gate)).toHaveLength(2)
    expect(witnessesAt(two.state, 'red', s)).toHaveLength(1)
    expect(figures(two.state, Location.system(gate), 'red', 'Ship')).toHaveLength(2)
    expect(two.state.log).toContain(`red's 2 Witnesses went with them to ${gate}`)
    expect(stopped(two)).toBe(true)
    const none = answered(asked, (a) => a['carry'] === 0)
    expect(witnessesAt(none.state, 'red', gate)).toHaveLength(0)
  })

  it('asks a yes or a no of one Witness', () => {
    const { state, s, gate } = stack(1, 1)
    const asked = answered(pick(state, s, gate), ofType('action/move-ships'))
    expect(labels(asked)).toEqual(['Bring your Witness', 'Leave your Witness'])
    expect(asked.continue.kind === 'ask' && asked.continue.prompt).toBe(`Your Witness: does it go to ${gate} with the ship?`)
  })

  it('asks nothing where red does not control the system', () => {
    const { state, s, gate } = stack(2)
    const contested = ships(state, 'yellow', s, 2)
    const count = pick(contested, s, gate)
    expect(labels(count).some((l) => l.includes('Witness'))).toBe(false)
    const moved = answered(count, ofType('action/move-ships'))
    expect(stopped(moved)).toBe(true)
    expect(witnessesAt(moved.state, 'red', s)).toHaveLength(2)
  })

  it('moves them alone, one system, from a fleet\'s "how many?"', () => {
    const { state, s, gate } = stack(2)
    const count = pick(state, s, gate)
    expect(labels(count).slice(0, 4)).toEqual([`Move 2 ships to ${gate}`, `Move 1 ship to ${gate}`, 'Only 2 Witnesses', 'Only your Witness'])
    const one = answered(count, (a) => a.type === 'campaign/witness-move' && a['count'] === 1)
    expect(witnessesAt(one.state, 'red', gate)).toHaveLength(1)
    expect(figures(one.state, Location.system(s), 'red', 'Ship')).toHaveLength(2)
    expect(one.state.log).toContain(`red moved a Witness ${s} → ${gate}`)
    expect(stopped(one)).toBe(true)
  })

  it('does not Catapult them alone, from a system with red\'s starport', () => {
    const { state, s, gate } = stack(1)
    const port = figures(state, Location.reserve('red'), 'red', 'Starport')[0]!
    const launch = { ...state, figures: move(state.figures, port, Location.system(s)) }
    const alone = answered(pick(launch, s, gate), ofType('campaign/witness-move'))
    expect(stopped(alone)).toBe(true)
    expect(witnessesAt(alone.state, 'red', gate)).toHaveLength(1)
  })

  it('is offered by the Move itself where a regent has no ship: Imperial ships give them control', () => {
    const { state, s } = stack(1, 0)
    const regent = withCampaignState(ships(state, 'empire', s, 1), { regents: ['red'], firstRegent: undefined })
    const moves = advance(regent, { type: 'action/take', faction: 'red', action: 'Move', then: STOP }, registry)
    const picks = moves.continue.kind === 'ask' ? moves.continue.actions.filter((a) => a.type === 'campaign/witness-pick') : []
    expect(picks.map((a) => a['to'])).toEqual(moveDestinations(regent, 'red', s))
    const asked = answered(moves, ofType('campaign/witness-pick'))
    expect(labels(asked)[0]).toMatch(/^Move your Witness to /)
    const moved = answered(asked, ofType('campaign/witness-move'))
    expect(witnessesAt(moved.state, 'red', picks[0]!['to'] as SystemId)).toHaveLength(1)
    // No Imperial ship goes with it.
    expect(figures(moved.state, Location.system(s), 'empire', 'Ship')).toHaveLength(1)
    // An Outlaw there controls nothing, and is offered none.
    const outlaw = withCampaignState(regent, { regents: [] })
    const none = advance(outlaw, { type: 'action/take', faction: 'red', action: 'Move', then: STOP }, registry)
    expect(offered(none)).not.toContain('campaign/witness-pick')
  })

  it('goes along with a regent\'s fleet and its Imperial ships, each asked in turn', () => {
    const { state, s, gate } = stack(2)
    const regent = withCampaignState(ships(state, 'empire', s, 1), { regents: ['red'], firstRegent: undefined })
    let r = answered(pick(regent, s, gate), (a) => a.type === 'action/move-ships' && a['count'] === 2)
    r = answered(r, (a) => a.type === 'campaign/witness-along' && a['carry'] === 2)
    r = answered(r, (a) => a.type === 'campaign/escort' && a['imperial'] === 1)
    expect(witnessesAt(r.state, 'red', gate)).toHaveLength(2)
    expect(figures(r.state, Location.system(gate), 'empire', 'Ship')).toHaveLength(1)
    expect(stopped(r)).toBe(true)
  })

  it('carries two of three from one system on a Catapult, drops one at a gate, and picks none up', () => {
    const { state, s, gate } = stack(3)
    const port = figures(state, Location.reserve('red'), 'red', 'Starport')[0]!
    let launch: GameState = { ...state, figures: move(state.figures, port, Location.system(s)) }
    const next = connectedSystems(launch.board, gate).find((x) => system(x).isGate)!
    launch = bare(launch, next)
    // The fourth Witness waits at the first gate, and no run may take it on.
    const waiting = figureId('red', 'Witness', 4)
    expect(witnessesAt(launch, 'red', s)).not.toContain(waiting)
    launch = { ...launch, figures: move(launch.figures, waiting, Location.system(gate)) }
    let r = answered(pick(launch, s, gate), (a) => a.type === 'action/move-ships' && a['count'] === 2)
    r = answered(r, (a) => a['carry'] === 2)
    expect(witnessesAt(r.state, 'red', gate)).toHaveLength(3)
    // Onward: the two with the run are asked about again, and not the one that stood there.
    r = answered(r, (a) => a.type === 'action/move-more' && a['to'] === next)
    r = answered(r, (a) => a.type === 'action/move-more-go' && a['count'] === 2)
    expect(labels(r)).toEqual(['Bring 2 Witnesses', 'Bring your Witness', 'Leave your Witnesses'])
    r = answered(r, (a) => a['carry'] === 1)
    expect(witnessesAt(r.state, 'red', next)).toHaveLength(1)
    expect(witnessesAt(r.state, 'red', gate)).toHaveLength(2)
    expect(witnessesAt(r.state, 'red', gate)).toContain(waiting)
    // And on again, one ship and the one Witness left with it.
    const on = r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === 'action/move-more') : undefined
    expect(on?.['withWitnesses']).toEqual(witnessesAt(r.state, 'red', next))
  })

  it('names none to a run that left them, so it takes none up at a gate', () => {
    const { state, s, gate } = stack(1)
    const port = figures(state, Location.reserve('red'), 'red', 'Starport')[0]!
    let launch: GameState = { ...state, figures: move(state.figures, port, Location.system(s)) }
    launch = { ...launch, figures: move(launch.figures, figureId('red', 'Witness', 4), Location.system(gate)) }
    let r = answered(pick(launch, s, gate), (a) => a.type === 'action/move-ships' && a['count'] === 1)
    r = answered(r, (a) => a['carry'] === 0)
    const to = r.continue.kind === 'ask' ? (r.continue.actions.find((a) => a.type === 'action/move-more')!['to'] as SystemId) : ''
    r = answered(r, ofType('action/move-more'))
    // One ship, so the base rules ask nothing, and there is no Witness to ask about.
    expect(offered(r)).not.toContain('campaign/witness-along')
    expect(figures(r.state, Location.system(to), 'red', 'Ship').length).toBeGreaterThan(0)
    expect(witnessesAt(r.state, 'red', gate)).toHaveLength(1)
  })

  it('goes on with a sprint, a further move of Loyal ships', () => {
    const { state, s, gate } = stack(1, 1)
    const drives = { ...state, lores: { ...state.lores, red: [...(state.lores.red ?? []), SPRINTER_DRIVES] } }
    let r = answered(pick(drives, s, gate), ofType('action/move-ships'))
    r = answered(r, (a) => a['carry'] === 1)
    r = answered(r, ofType('action/lore-sprint'))
    expect(labels(r)).toEqual(['Bring your Witness', 'Leave your Witness'])
    const to = r.continue.kind === 'ask' ? (r.continue.actions[0]!['to'] as SystemId) : ''
    r = answered(r, (a) => a['carry'] === 1)
    expect(witnessesAt(r.state, 'red', to)).toHaveLength(1)
    expect(stopped(r)).toBe(true)
  })
})

describe('turning a Witness to Psionic', () => {
  /** Red with their slots empty and in control of a Psionic planet with `n` Witnesses. */
  function atPsionic(n = 1): { state: GameState; s: SystemId } {
    let state = stripped(fleetHome(pacifist()), 'red')
    const s = planetsOf(state, 'Psionic')[0]!
    state = ships(witnessesTo(bare(state, s), s, n), 'red', s, 1)
    return { state: { ...state, lead: { faction: 'red', cardId: 'Construction-2', suit: 'Construction', strength: 2, pips: 3, zeroed: false } }, s }
  }
  const prelude = (state: GameState): RuleResult => advance(state, Prelude('red', 'Construction', 3), registry)

  it('is offered at a Psionic planet red controls, and nowhere else', () => {
    const { state, s } = atPsionic()
    expect(witnessesToFlip(state, 'red')).toEqual([s])
    expect(witnessesToFlip(ships(state, 'yellow', s, 1), 'red')).toEqual([])
    const flips = prelude(state)
    expect(offered(flips).filter((t) => t === 'campaign/witness-flip')).toHaveLength(1)
    expect(labels(flips)).toContain(`Witnesses: turn the Witness at ${s} to Psionic and take it`)
  })

  it('takes a Psionic set aside, then may declare Empath with no zero marker; twice in one Prelude', () => {
    const { state } = atPsionic(2)
    const supply = supplyOf(state.resources, 'Psionic').length
    const markers = state.ambitionable.length
    let r = answered(prelude(state), ofType('campaign/witness-flip'))
    expect(psionicIn(r.state, 'red')).toBe(1)
    // A resource taken, which the Well could hold instead of a slot.
    r = answered(r, ofType('resources/arrange-done'))
    expect(supplyOf(r.state.resources, 'Psionic')).toHaveLength(supply)
    expect(contentsOf(r.state.resources, WITNESS_PSIONIC)).toHaveLength(3)
    expect(witnessesOnMap(r.state)).toBe(3)
    expect(labels(r)).toEqual(['Declare Empath with Witnesses', 'Declare nothing'])
    r = answered(r, ofType('campaign/witness-declare'))
    expect(r.state.declared.map((d) => d.ambition)).toEqual(['Empath'])
    expect(r.state.ambitionable).toHaveLength(markers - 1)
    expect(r.state.lead?.zeroed).toBe(false)
    // Back in the Prelude, the other one, which may declare Empath again.
    r = answered(answered(r, ofType('campaign/witness-flip')), ofType('resources/arrange-done'))
    expect(offered(r)).toEqual(['campaign/witness-declare', 'action/skip'])
    r = answered(r, ofType('action/skip'))
    expect(psionicIn(r.state, 'red')).toBe(2)
    expect(witnessesOnMap(r.state)).toBe(2)
    expect(offered(r)).not.toContain('campaign/witness-flip')
    expect(r.state.declared).toHaveLength(1)
  })

  it('gains with the supply empty, and asks nothing with no marker left', () => {
    const { state } = atPsionic()
    let resources = state.resources
    for (const token of supplyOf(resources, 'Psionic')) resources = move(resources, token, ResourceSlot.overflow('yellow'))
    let r = answered(prelude({ ...state, resources, ambitionable: [] }), ofType('campaign/witness-flip'))
    expect(psionicIn(r.state, 'red')).toBe(1)
    r = answered(r, ofType('resources/arrange-done'))
    expect(offered(r)).not.toContain('campaign/witness-declare')
    expect(offered(r)).toContain('turn/prelude-done')
  })

  it('settles a Psionic with no slot first, which may go on the Well', () => {
    const { state } = atPsionic()
    const full = filled(state, 'red')
    let r = answered(prelude(full), ofType('campaign/witness-flip'))
    expect(labels(r)).toContain('Put the Psionic on the Well of Empathy')
    r = answered(r, (a) => a['to'] === WELL)
    r = answered(r, ofType('resources/arrange-done'))
    expect(wellTokens(r.state, 'red')).toHaveLength(1)
    expect(offered(r)).toEqual(['campaign/witness-declare', 'action/skip'])
  })
})

describe('the Well of Empathy', () => {
  /** A hit of yellow's own attack on red that destroys one of yellow's ships. */
  function hit(state: GameState, enemy: FactionId = 'red'): { r: RuleResult; ship: FigureId } {
    const s = planetsOf(state, 'Weapon')[0]!
    let fought = ships(ships(bare(state, s), 'yellow', s, 1), enemy, s, 1)
    const ship = figures(fought, Location.system(s), 'yellow', 'Ship')[0]!
    fought = { ...fought, damaged: [...fought.damaged, ship], current: 'yellow' }
    const ctx = { faction: 'yellow', system: s, enemy, self: 1, intercepted: 0, ships: 0, buildings: 0, keys: 0, razed: false, then: STOP }
    return { r: advance(fought, { type: 'battle/hit', faction: 'yellow', ctx, phase: 'self', target: ship }, registry), ship }
  }

  it('sends the Trophies its holder would take defending home, for a Psionic each', () => {
    const state = pacifist()
    const { r, ship } = hit(state)
    expect(r.state.figures.at.get(ship)).toBe(Location.reserve('yellow'))
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([])
    expect(wellTokens(r.state, 'red')).toHaveLength(1)
    expect(r.state.log).toContain('red returned a yellow Ship and gained 1 Psionic on the Well of Empathy')
    // Another defender takes theirs.
    const other = hit(state, 'blue')
    expect(contentsOf(other.r.state.figures, Location.trophies('blue'))).toEqual([other.ship])
    expect(wellTokens(other.r.state, 'red')).toEqual([])
  })

  it('gains none from an empty supply, and the Trophy goes home all the same', () => {
    const state = pacifist()
    let resources = state.resources
    for (const token of supplyOf(resources, 'Psionic')) resources = move(resources, token, WITNESS_PSIONIC)
    const { r, ship } = hit({ ...state, resources })
    expect(r.state.figures.at.get(ship)).toBe(Location.reserve('yellow'))
    expect(wellTokens(r.state, 'red')).toEqual([])
    expect(r.state.log).toContain('red returned a yellow Ship, and the supply has no Psionic to gain (Well of Empathy)')
  })

  it('does not return a Trophy taken attacking', () => {
    const state = pacifist()
    const s = planetsOf(state, 'Weapon')[0]!
    let fought = ships(ships(bare(state, s), 'yellow', s, 1), 'red', s, 1)
    const ship = figures(fought, Location.system(s), 'yellow', 'Ship')[0]!
    fought = { ...fought, damaged: [...fought.damaged, ship], current: 'red' }
    const ctx = { faction: 'red', system: s, enemy: 'yellow', self: 0, intercepted: 0, ships: 1, buildings: 0, keys: 0, razed: false, then: STOP }
    const r = advance(fought, { type: 'battle/hit', faction: 'red', ctx, phase: 'ships', target: ship }, registry)
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([ship])
    expect(wellTokens(r.state, 'red')).toEqual([])
  })

  it('holds any number of Psionic: counted, spent, and raided one at a time at 2 keys', () => {
    const state = welled(stripped(pacifist(), 'red'), 4)
    expect(state.hooks.alsoHolds!(state, 'red', 'Psionic')).toBe(4)
    expect(state.hooks.alsoHolds!(state, 'red', 'Fuel')).toBe(0)
    expect(state.hooks.alsoHolds!(state, 'yellow', 'Psionic')).toBeUndefined()
    expect(state.hooks.alsoSpendable!(state, 'red')).toEqual(wellTokens(state, 'red'))
    expect(state.hooks.alsoRaidable!(state, 'red')).toEqual([{ token: wellTokens(state, 'red')[0], keys: 2 }])
    expect(state.hooks.alsoRaidable!(state, 'yellow')).toBeUndefined()
  })

  it('is a place to arrange resources in, for its holder and for Psionic', () => {
    const state = given(given(stripped(pacifist(), 'red'), 'red', 'Psionic'), 'red', 'Fuel')
    const start: RuleResult = { state, continue: arrangeThen(state, 'red', STOP) }
    expect(labels(start).filter((l) => l.includes('Well'))).toEqual(['Put the Psionic on the Well of Empathy'])
    const onto = answered(start, (a) => a['to'] === WELL)
    expect([wellTokens(onto.state, 'red').length, psionicIn(onto.state, 'red')]).toEqual([1, 0])
    const off = answered(onto, (a) => String(a['label']).startsWith('Take the Psionic off the Well of Empathy'))
    expect([wellTokens(off.state, 'red').length, psionicIn(off.state, 'red')]).toEqual([0, 1])
  })

  it('is emptied by a Psionic Outrage, and by no other', () => {
    const state = welled(pacifist(), 3)
    const supply = supplyOf(state.resources, 'Psionic').length
    const other = provokeOutrage(state, 'red', 'Fuel')
    expect(wellTokens(other, 'red')).toHaveLength(3)
    const held = psionicIn(state, 'red')
    const outraged = provokeOutrage(state, 'red', 'Psionic')
    expect(wellTokens(outraged, 'red')).toEqual([])
    expect(supplyOf(outraged.resources, 'Psionic')).toHaveLength(supply + 3 + held)
    expect(outraged.log).toContain('red discarded 3 Psionic from the Well of Empathy')
    expect(wellTokens(provokeOutrage(state, 'yellow', 'Psionic'), 'red')).toHaveLength(3)
  })
})

describe("the Pacifist's objective", () => {
  const spend = (state: GameState, type: string, resource: Resource, action?: string): RuleResult =>
    advance(
      { ...state, current: 'red' },
      { type, faction: 'red', resource, suit: 'Construction', pips: 2, ...(action === undefined ? {} : { action }) },
      registry,
    )
  const lead = (state: GameState, suit: 'Construction' | 'Mobilization'): GameState => ({
    ...state,
    lead: { faction: 'red', cardId: `${suit}-2`, suit, strength: 2, pips: 3, zeroed: false },
    declared: [EMPATH],
  })
  const moved = (before: GameState, r: RuleResult): number => objectiveOf(before, 'red')! - objectiveOf(r.state, 'red')!

  it('spreads Empathy by 1 for a Psionic spent while Empath is declared, for an action or for nothing', () => {
    const state = lead(given(stripped(pacifist(), 'red'), 'red', 'Psionic', 2), 'Construction')
    expect(moved(state, spend(state, 'turn/prelude-discard', 'Psionic'))).toBe(1)
    expect(moved(state, spend(state, 'turn/prelude-spend', 'Psionic', 'Repair'))).toBe(1)
    // Not without Empath declared, nor for another player.
    const quiet = { ...state, declared: [] }
    expect(moved(quiet, spend(quiet, 'turn/prelude-discard', 'Psionic'))).toBe(0)
    const yellow = given(stripped(state, 'yellow'), 'yellow', 'Psionic')
    const theirs = advance(yellow, { type: 'turn/prelude-discard', faction: 'yellow', resource: 'Psionic', suit: 'Construction', pips: 2 }, registry)
    expect(objectiveOf(theirs.state, 'red')).toBe(objectiveOf(yellow, 'red'))
  })

  it('counts a Psionic spent from the Well', () => {
    const state = lead(welled(stripped(pacifist(), 'red'), 1), 'Construction')
    const r = spend(state, 'turn/prelude-discard', 'Psionic')
    expect(wellTokens(r.state, 'red')).toEqual([])
    expect(moved(state, r)).toBe(1)
  })

  it('counts a Fuel spent to Move with Loyal Empaths where the lead card would buy a Psionic the same', () => {
    const plain = given(stripped(pacifist(), 'red'), 'red', 'Fuel', 2)
    const loyal = secure(plain, 'red', LOYAL_EMPATHS)
    const on = lead(loyal, 'Mobilization')
    expect(moved(on, spend(on, 'turn/prelude-spend', 'Fuel', 'Move'))).toBe(1)
    expect(moved(on, spend(on, 'turn/prelude-discard', 'Fuel'))).toBe(1)
    // A Psionic would not buy a Move under a Construction lead, so that Fuel is spent as a Fuel.
    const off = lead(loyal, 'Construction')
    expect(moved(off, spend(off, 'turn/prelude-spend', 'Fuel', 'Move'))).toBe(0)
    // And without the card, a Fuel is a Fuel.
    const none = lead(plain, 'Mobilization')
    expect(moved(none, spend(none, 'turn/prelude-spend', 'Fuel', 'Move'))).toBe(0)
  })

  it('commits to Pacifism before Warlord is scored: a Trophy held then costs the 2', () => {
    const state = pacifist()
    const score = (from: GameState): RuleResult => advance(from, ScoreAmbitions(), registry)
    const clean = { ...state, declared: [{ ambition: 'Warlord', marker: { high: 5, low: 3 }, round: 0 }] } as GameState
    const before = objectiveOf(clean, 'red')!
    expect(objectiveOf(score(clean).state, 'red')).toBe(before - 3)
    expect(score(clean).state.log).toContain(`red advanced their objective 3 for no Trophies and no Captives: ${before - 3} to go`)
    // Warlord scored sends the Trophies home, and red had one as the chapter ended.
    const trophy = figures(clean, Location.reserve('blue'), 'blue', 'Ship')[0]!
    const held = { ...clean, figures: move(clean.figures, trophy, Location.trophies('red')) }
    const scored = score(held)
    expect(contentsOf(scored.state.figures, Location.trophies('red'))).toEqual([])
    expect(objectiveOf(scored.state, 'red')).toBe(before - 1)
    // A Blight Trophy is a Trophy, and a Captive costs the 1.
    const blight = contentsOf(clean.figures, Location.reserve('blights'))[0]!
    expect(objectiveOf(score({ ...clean, figures: move(clean.figures, blight, Location.trophies('red')) }).state, 'red')).toBe(before - 1)
    const agent = figures(clean, Location.reserve('blue'), 'blue', 'Agent')[0]!
    expect(objectiveOf(score({ ...clean, figures: move(clean.figures, agent, Location.captives('red')) }).state, 'red')).toBe(before - 2)
  })
})

describe("the Pacifist's Resolution", () => {
  it('names both sides, with the Witnesses left on the map', () => {
    const state = pacifist()
    // The steps in words. What they do to the table is `nonviolence.test.ts`'s.
    const resolve = (...args: Parameters<NonNullable<FateAct['resolve']>>): unknown[] =>
      FATE_ACTS.pacifist[2]!.resolve!(...args).map((effect) => ({ ...effect, ...('apply' in effect ? { apply: undefined } : {}) }))
    const cards = ['f14-05', 'f14-06', 'f14-07']
    const named = 'Psionic Liaisons and the 2 Itinerant Empaths'
    expect(resolve(state, 'red', true)).toEqual([
      { kind: 'record', text: 'scrap Witnesses' },
      { kind: 'scrap', cards, named },
      { kind: 'custom', text: 'turn the 4 Witnesses on the map to Psionic, into the supply', cards: [] },
    ])
    expect(resolve(state, 'red', false)).toEqual([
      { kind: 'record', text: 'scrap Witnesses' },
      { kind: 'to-court-deck', cards, named },
      { kind: 'custom', text: 'scrap the 4 Witnesses on the map', cards: [] },
    ])
  })
})

describe('whole games with a Pacifist', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** How many moves each system is from a Psionic planet. */
  function toPsionic(state: GameState): ReadonlyMap<SystemId, number> {
    const far = new Map(planetsOf(state, 'Psionic').map((s) => [s, 0]))
    for (const [s, n] of far) for (const x of connectedSystems(state.board, s)) if (!far.has(x)) far.set(x, n + 1)
    return far
  }

  /** What a player with Witnesses does with them: brings them to a Psionic planet, and turns them. */
  function witnessing(state: GameState, faction: FactionId, actions: readonly Action[], random: () => number): Action | undefined {
    const flip = actions.find((a) => a.type === 'campaign/witness-flip')
    if (flip !== undefined) return flip
    const declare = actions.find((a) => a.type === 'campaign/witness-declare')
    if (declare !== undefined && random() < 0.7) return declare
    const along = actions.filter((a) => a.type === 'campaign/witness-along')
    if (along.length > 0 && random() < 0.8) return along[Math.floor(random() * (along.length - 1))]
    const onto = actions.find((a) => a['to'] === WELL)
    if (onto !== undefined && random() < 0.5) return onto
    const spend = actions.find((a) => a['resource'] === 'Psionic' && /^turn\/prelude-(spend|discard)$/.test(a.type))
    if (spend !== undefined && state.declared.some((d) => d.ambition === 'Empath') && random() < 0.6) return spend
    if (witnessSystems(state, faction).length === 0) return undefined
    const take = actions.find((a) => a.type === 'action/take' && a['action'] === 'Move')
    if (take !== undefined && random() < 0.6) return take
    const far = toPsionic(state)
    const nearer = actions.filter(
      (a) =>
        /^(action\/move-pick|campaign\/witness-pick)$/.test(a.type) &&
        witnessesAt(state, faction, a['from'] as SystemId).length > 0 &&
        rules(state, faction, a['from'] as SystemId) &&
        far.get(a['to'] as SystemId)! < far.get(a['from'] as SystemId)!,
    )
    return nearer.length > 0 && random() < 0.8 ? nearer[Math.floor(random() * nearer.length)] : undefined
  }

  /** A player who answers at random, chooses the Pacifist when they can, and leans on battles. */
  function player(state: GameState, ask: { readonly faction: FactionId; readonly actions: readonly Action[] }, random: () => number): Action {
    const steered = witnessing(state, ask.faction, ask.actions, random)
    if (steered !== undefined) return steered
    const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type && a.type !== 'turn/prelude-discard')
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = of('campaign/summit-call')[0]
    if (call !== undefined) return of('action/skip')[0] ?? call
    const pick = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'pacifist')
    if (pick !== undefined) return pick
    const battle = of('action/take').find((a) => a['action'] === 'Battle')
    if (battle !== undefined && random() < 0.5) return battle
    const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
    const real = choices.filter((a) => !ESCAPEY.test(a.type))
    return any(real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : ask.actions)
  }

  function randomOf(seed: number): () => number {
    let x = Math.imul(seed, 0x9e3779b1) >>> 0
    return () => {
      x = (x + 0x6d2b79f5) >>> 0
      let t = Math.imul(x ^ (x >>> 15), 1 | x)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('two players play on into Act II; the Well holds Psionic alone, no Trophy is taken defending, and every save replays', () => {
    const seen = { pacifists: 0, defended: 0, flipped: 0, declared: 0, carried: 0, alone: 0, returned: 0, spent: 0, committed: 0, arranged: 0 }
    const seats: readonly FactionId[] = ['red', 'yellow']
    for (let seed = 1; seed <= 40; seed++) {
      // A new game's, under these rules: the Pacifist is not built under older ones.
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      let tokens = r.state.resources.at.size
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !atActThree(r); i++) {
        const answer = player(r.state, r.continue, random)
        if (answer.type === 'campaign/witness-flip') seen.flipped += 1
        if (answer.type === 'campaign/witness-declare') seen.declared += 1
        if (answer.type === 'campaign/witness-along' && answer['carry'] !== 0) seen.carried += 1
        if (answer.type === 'campaign/witness-move') seen.alone += 1
        if (answer['to'] === WELL) seen.arranged += 1
        // A hit on the attacker's own pieces, in a battle the Well's holder defends.
        const defender = answer.type === 'battle/hit' && answer['phase'] === 'self' ? (answer['ctx'] as { enemy: FactionId }).enemy : undefined
        const defending = defender !== undefined && hasLore(r.state, defender, WELL_OF_EMPATHY) ? defender : undefined
        const held = defending === undefined ? [] : contentsOf(r.state.figures, Location.trophies(defending))
        r = applyExternal(r, answer, registry)
        const { state } = r
        if (defending !== undefined) {
          seen.defended += 1
          expect(contentsOf(state.figures, Location.trophies(defending)), `seed ${seed}`).toEqual(held)
        }
        // The 4 Witnesses' Psionic join the game at the Pacifist's setup, and nothing else ever does.
        if (state.resources.at.size !== tokens) {
          expect(state.resources.at.size, `seed ${seed}`).toBe(tokens + 4)
          tokens += 4
        }
        if (state.resources.contents.has(WELL)) {
          expect(contentsOf(state.resources, WELL).every((t) => parseResourceToken(t).resource === 'Psionic')).toBe(true)
          // Every Psionic set aside is the other side of a Witness on the map, until the Resolution
          // card takes the last of them off it.
          const over = state.factions.some((f) => campaignState(state).fates[f] === 'pacifist' && resolutionOf(state, f, 2) !== undefined)
          if (!over) expect(contentsOf(state.resources, WITNESS_PSIONIC)).toHaveLength(witnessesOnMap(state))
          else expect(witnessesOnMap(state)).toBe(0)
        }
      }
      expect(actTwoOver(r), `seed ${seed}`).toBe(true)
      const holder = r.state.factions.find((f) => campaignState(r.state).fates[f] === 'pacifist')
      if (holder !== undefined) {
        seen.pacifists += 1
        expect(resolutionOf(r.state, holder, 2)).toMatchObject({ act: 2, fate: 'pacifist' })
      }
      for (const line of r.state.log) {
        if (/ on the Well of Empathy$/.test(line) && line.includes(' returned ')) seen.returned += 1
        if (/ for a Psionic spent: /.test(line)) seen.spent += 1
        if (/ for no Trophies| for no Captives/.test(line)) seen.committed += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    expect(seen.pacifists).toBeGreaterThanOrEqual(15)
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0)
  })
})
