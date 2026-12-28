/**
 * The Peacekeeper in Act II (Fate 15, `peacekeeper.ts`), PR B1 of docs/28: its setup, which clears
 * and provokes Outrage and replenishes the fleet; Oath of Peace, which returns Trophies, refuses
 * Warlord and pays nothing for it, and keeps the Policy from War; Arsenal Keepers, which takes a
 * Weapon its holder takes, frozen, raided at 2 keys; the objective at a chapter's end; and the
 * Resolution card, whose cards are Act III's.
 */

import {
  ARSENAL_KEEPERS,
  Continue as C,
  CourtPile,
  LESSER_REGENT,
  Location,
  MATERIAL_LIAISONS,
  OATH_OF_PEACE,
  ResourceSlot,
  ScoreAmbitions,
  WEAPONS_LIAISONS,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  gain,
  hasGuild,
  hasLore,
  isOutraged,
  isProtected,
  move,
  openSlots,
  outragedResources,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  provokeOutrage,
  recordRulesVersion,
  register,
  replayGame,
  resourceToken,
  slotsOf,
  startGame,
  supplyOf,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ARSENAL,
  FATE,
  FATE_ACTS,
  PEACEKEEPER_OBJECTIVE,
  arsenalTokens,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  fleetOnMap,
  isBuilt,
  objectiveOf,
  resolutionOf,
  weaponsHeld,
  weaponsPlanets,
  withCampaignState,
} from '../src/index.js'
import { TRUST } from '../src/edicts.js'
import { controls } from '../src/control.js'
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
  let r: RuleResult = startGame(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A table in Act II with red the Peacekeeper, before its setup: Act I's opening map, made Act II's. */
function table(players = 4): GameState {
  const { state } = afterSetup(players)
  return withCampaignState(
    { ...state, act: 2, chapter: 1, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'peacekeeper' }, objectives: {} },
  )
}

/** The Peacekeeper's setup, called as the act's setup calls it, and going on to a stop. */
const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult => FATE_ACTS.peacekeeper[2]!.setUp(state, faction, STOP)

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

/** Red as the Peacekeeper with their setup done, each ship placed in the first system offered. */
function peacekeeper(players = 4): GameState {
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

/** Weapons put on Arsenal Keepers, from the supply. */
function armed(state: GameState, n = 1): GameState {
  let resources = state.resources
  for (const token of supplyOf(resources, 'Weapon').slice(-n)) resources = move(resources, token, ARSENAL)
  return { ...state, resources }
}

/** A Weapon taken from the supply into a player's slots, or waiting for one when they are full. */
function took(state: GameState, faction: FactionId): { state: GameState; token: string } {
  const token = supplyOf(state.resources, 'Weapon').at(-1)!
  const open = openSlots(state.resources, slotsOf(state, faction))[0]
  return { state: { ...state, resources: move(state.resources, token, open ?? ResourceSlot.overflow(faction)) }, token }
}

const weaponsIn = (state: GameState, faction: FactionId): number => countResource(state.resources, slotsOf(state, faction), 'Weapon')

describe('the Peacekeeper is built for Act II', () => {
  it('has an entry for Act II and none for Act I, under rules version 18 and later', () => {
    expect(isBuilt('peacekeeper', 2)).toBe(true)
    expect(isBuilt('peacekeeper', 2, 17)).toBe(false)
    expect(isBuilt('peacekeeper', 1)).toBe(false)
    expect(FATE.peacekeeper.cards).toEqual([OATH_OF_PEACE, ARSENAL_KEEPERS])
  })
})

describe("the Peacekeeper's setup", () => {
  it('starts the objective marker at 18, 16 or 14 by the number of players', () => {
    expect(PEACEKEEPER_OBJECTIVE).toEqual({ 2: 18, 3: 16, 4: 14 })
    for (const players of [2, 3, 4]) expect(objectiveOf(peacekeeper(players), 'red')).toBe(PEACEKEEPER_OBJECTIVE[players])
  })

  it('gains Oath of Peace and Arsenal Keepers, and Arsenal Keepers is protected and a Weapon card', () => {
    const state = peacekeeper()
    expect(hasLore(state, 'red', OATH_OF_PEACE)).toBe(true)
    expect(hasGuild(state, 'red', ARSENAL_KEEPERS)).toBe(true)
    expect(isProtected(ARSENAL_KEEPERS)).toBe(true)
    expect(state.resources.contents.has(ARSENAL)).toBe(true)
    expect(arsenalTokens(state)).toEqual([])
  })

  it('clears every Outrage, then provokes Weapon Outrage: Weapons and Weapon Guild cards discarded', () => {
    let state = given(stripped(table(), 'red'), 'red', 'Weapon', 2)
    state = provokeOutrage(provokeOutrage(state, 'red', 'Material'), 'red', 'Psionic')
    state = secure(state, 'red', WEAPONS_LIAISONS)
    expect(outragedResources(state, 'red')).toEqual(['Material', 'Psionic'])
    let r = setUp(state)
    while (!stopped(r)) r = answered(r, () => true)
    expect(outragedResources(r.state, 'red')).toEqual(['Weapon'])
    expect(weaponsIn(r.state, 'red')).toBe(0)
    expect(hasGuild(r.state, 'red', WEAPONS_LIAISONS)).toBe(false)
    // Arsenal Keepers is gained after, so the Outrage does not take it.
    expect(hasGuild(r.state, 'red', ARSENAL_KEEPERS)).toBe(true)
    // The agents off the cleared slots went back to red's supply: one stands on the Weapon slot.
    expect(figures(r.state, Location.outrage('red', 'Weapon'), 'red')).toHaveLength(1)
    expect(figures(r.state, Location.outrage('red', 'Material'), 'red')).toHaveLength(0)
  })

  it('with two players, returns the Weapons on the Warlord box to the supply, and nothing else there', () => {
    let state = table(2)
    const boxes = ResourceSlot.ambitionBoxes()
    let resources = state.resources.contents.has(boxes) ? state.resources : register(state.resources, boxes)
    for (const r of ['Weapon', 'Weapon', 'Relic'] as const) resources = move(resources, supplyOf(resources, r).at(-1)!, boxes)
    state = { ...state, resources }
    const boxed = contentsOf(state.resources, boxes)
    const weapons = boxed.filter((t) => parseResourceToken(t).resource === 'Weapon')
    expect(weapons.length).toBeGreaterThanOrEqual(2)
    const r = setUp(state)
    expect(contentsOf(r.state.resources, boxes)).toEqual(boxed.filter((t) => !weapons.includes(t)))
    for (const t of weapons) expect(r.state.resources.at.get(t)).toBe(ResourceSlot.supply('Weapon'))
    expect(r.state.log).toContain(`${weapons.length} Weapons on the Warlord box went back to the supply`)
    // Not with three players.
    expect(setUp({ ...state, factions: ['red', 'yellow', 'blue'] }).state.log.some((l) => l.includes('Warlord box'))).toBe(false)
  })

  it('replenishes the fleet to 8 Loyal ships on the map, a ship at a time', () => {
    let r = setUp(table())
    const before = fleetOnMap(r.state, 'red')
    expect(before).toBeLessThan(8)
    expect(offered(r)).toEqual(r.state.board.systems.map(() => 'campaign/replenish'))
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe(
      `Peacekeeper: replenish your fleet, a ship in any system (${before} of 8 on the map)`,
    )
    let asked = 0
    while (!stopped(r)) {
      r = answered(r, () => true)
      asked += 1
    }
    expect(asked).toBe(8 - before)
    expect(fleetOnMap(r.state, 'red')).toBe(8)
  })
})

describe('Oath of Peace', () => {
  it('refuses Warlord to its holder alone, wherever a declaration is offered', () => {
    const state = peacekeeper()
    expect(state.hooks.mayDeclare!(state, 'red', 'Warlord')).toBe(false)
    expect(state.hooks.mayDeclare!(state, 'red', 'Tycoon')).toBeUndefined()
    expect(state.hooks.mayDeclare!(state, 'yellow', 'Warlord')).toBeUndefined()
    // A played 4 declares only Warlord, so red is not asked.
    const check = advance(state, { type: 'ambition/check-declare', faction: 'red', suit: 'Aggression', strength: 4, pips: 2 }, registry)
    expect(labels(check)).not.toContain('Declare Warlord')
    expect(offered(check)).not.toContain('ambition/declare')
  })

  it("leaves Weapons Liaisons' attach out of the Prelude, and Warlord out of the Lesser Regent's", () => {
    let state: GameState = { ...peacekeeper(), current: 'red' }
    for (const card of [WEAPONS_LIAISONS, MATERIAL_LIAISONS, LESSER_REGENT]) state = secure(state, 'red', card)
    const extras = state.hooks.preludeExtras!(state, 'red', STOP) ?? []
    const liaisons = extras.filter((a) => a.type === 'campaign/liaison').map((a) => a['card'])
    expect(liaisons).toEqual([MATERIAL_LIAISONS])
    const lesser = extras.find((a) => a.type === 'campaign/lesser-regent')!
    const asked = advance(state, lesser, registry)
    expect(offered(asked)).toContain('campaign/lesser-regent-declare')
    expect(labels(asked).some((l) => l.includes('Warlord'))).toBe(false)
  })

  it('ranks its holder in Warlord and pays them nothing, a rival still second', () => {
    let state = peacekeeper()
    let figs = state.figures
    const take = (taker: FactionId, from: FactionId, n: number): void => {
      for (const id of figures({ ...state, figures: figs }, Location.reserve(from), from, 'Ship').slice(0, n)) figs = move(figs, id, Location.trophies(taker))
    }
    // Trophies placed straight in the boxes, as a scoring would find them.
    take('red', 'blue', 3)
    take('yellow', 'blue', 2)
    state = {
      ...state,
      figures: figs,
      power: { red: 0, yellow: 0, blue: 0, white: 0 },
      declared: [{ ambition: 'Warlord', marker: { high: 5, low: 3 }, round: 0 }],
    }
    const r = advance(state, ScoreAmbitions(), registry)
    expect([r.state.power.red, r.state.power.yellow]).toEqual([0, 3])
    expect(r.state.log).toContain('red won Warlord but takes no power')
  })

  it('returns every Trophy its holder gains but Blight, before the next step', () => {
    let state = peacekeeper()
    const ship = figures(state, Location.reserve('yellow'), 'yellow', 'Ship')[0]!
    const imperial = figures(state, Location.reserve('empire'), 'empire', 'Ship')[0]!
    const blight = contentsOf(state.figures, Location.reserve('blights'))[0]!
    let figs = state.figures
    for (const id of [ship, imperial, blight]) figs = move(figs, id, Location.trophies('red'))
    const r = advance({ ...state, figures: figs }, GO, registry)
    expect(stopped(r)).toBe(true)
    expect(contentsOf(r.state.figures, Location.reserve('yellow'))).toContain(ship)
    expect(contentsOf(r.state.figures, Location.reserve('empire'))).toContain(imperial)
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([blight])
    expect(r.state.log).toContain('red returned a yellow Ship, an Imperial Ship (Oath of Peace)')
  })

  it("returns a city taken in battle, and its owner settles their slots before the raid", () => {
    let state = peacekeeper()
    const s = state.board.systems.find(
      (x) => !system(x).isGate && figures(state, Location.system(x), 'yellow', 'City').length > 0,
    )
    if (s === undefined) throw new Error('yellow has no city on the map')
    const city = figures(state, Location.system(s), 'yellow', 'City')[0]!
    // Yellow's slots full, so the slot the city covers again strands a resource.
    state = filled(stripped(state, 'yellow'), 'yellow', 'Relic')
    state = { ...state, damaged: [...state.damaged, city], current: 'red' }
    const ctx = { faction: 'red', system: s, enemy: 'yellow', self: 0, intercepted: 0, ships: 0, buildings: 1, keys: 0, razed: false, then: STOP }
    let r = advance(state, { type: 'battle/hit', faction: 'red', ctx, phase: 'buildings', target: city }, registry)
    expect(contentsOf(r.state.figures, Location.reserve('yellow'))).toContain(city)
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([])
    // Yellow is asked first, about the resource the city covers; red's Confirm waits.
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe('yellow')
    expect(offered(r)).toContain('resources/arrange-discard')
    while (r.continue.kind === 'ask' && r.continue.faction === 'yellow') {
      r = answered(r, (a) => a.type === 'resources/arrange-discard' || a.type === 'resources/arrange-done')
    }
    expect(offered(r)).toEqual(['battle/finish'])
    expect(campaignState(r.state).oathSettles).toBeUndefined()
  })

  it('keeps the Policy from War at the Edicts: no change to War, and no Enforce while War is the Policy', () => {
    const state = withCampaignState(peacekeeper(), { firstRegent: 'red', regents: ['red', 'yellow'] })
    const ask = (policy: 'peace' | 'escalation' | 'war'): string[] =>
      labels(advance(withCampaignState(state, { policy }), { type: 'campaign/edicts', then: STOP }, registry))
    expect(ask('peace')).toEqual(['Enforce A Policy of Peace', 'Change to A Policy of Escalation'])
    expect(ask('war')).toEqual(['Change to A Policy of Peace', 'Change to A Policy of Escalation'])
    // Anyone else is asked as ever.
    const yellow = withCampaignState(state, { firstRegent: 'yellow', policy: 'peace' })
    expect(labels(advance(yellow, { type: 'campaign/edicts', then: STOP }, registry))).toContain('Change to A Policy of War')
  })
})

describe('Arsenal Keepers', () => {
  /** Red the Peacekeeper with their slots emptied, and play once between steps, so the card is noted. */
  const plain = (): GameState => advance(stripped(peacekeeper(), 'red'), GO, registry).state

  it('asks about a Weapon taken, before the slots are settled: onto the card, or kept', () => {
    const { state, token } = took(plain(), 'red')
    const asked = overflowThen(state, 'red', STOP)
    expect(asked.kind === 'ask' && asked.actions.map((a) => a.type)).toEqual(['campaign/arsenal', 'campaign/arsenal'])
    const r: RuleResult = { state, continue: asked }
    const onto = answered(r, (a) => a['onto'] === true)
    expect(arsenalTokens(onto.state)).toEqual([token])
    expect(weaponsIn(onto.state, 'red')).toBe(0)
    expect(stopped(onto)).toBe(true)
    const kept = answered(r, (a) => a['onto'] === false)
    expect(arsenalTokens(kept.state)).toEqual([])
    expect(weaponsIn(kept.state, 'red')).toBe(1)
    // Kept, it is not asked about again.
    expect(stopped(advance(kept.state, GO, registry))).toBe(true)
  })

  it('asks before the arrange question when no slot is free, and the card saves the Weapon', () => {
    const { state, token } = took(filled(plain(), 'red'), 'red')
    expect(contentsOf(state.resources, ResourceSlot.overflow('red'))).toEqual([token])
    const r: RuleResult = { state, continue: overflowThen(state, 'red', STOP) }
    expect(offered(r)).toEqual(['campaign/arsenal', 'campaign/arsenal'])
    const onto = answered(r, (a) => a['onto'] === true)
    expect(arsenalTokens(onto.state)).toEqual([token])
    expect(stopped(onto)).toBe(true)
    // Kept, it waits for a slot, and the arrange question follows.
    expect(offered(answered(r, (a) => a['onto'] === false))).toContain('resources/arrange-discard')
  })

  it('asks about a Weapon taxed, through the tax', () => {
    let state = plain()
    const s = state.board.systems.find((x) => planetResource(state, x) === 'Weapon' && figures(state, Location.system(x), 'red', 'City').length > 0)
    if (s === undefined) throw new Error('red has no Weapon city to tax')
    const city = figures(state, Location.system(s), 'red', 'City')[0]!
    state = { ...state, current: 'red' }
    const r = advance(state, { type: 'action/tax-city', faction: 'red', system: s, city, then: STOP }, registry)
    expect(offered(r)).toContain('campaign/arsenal')
  })

  it('asks about a Weapon stolen, as it is placed', () => {
    const state = plain()
    const token = supplyOf(state.resources, 'Weapon').at(-1)!
    const r = state.hooks.stealInto!(state, 'red', token, STOP)!
    expect(offered(r)).toEqual(['campaign/arsenal', 'campaign/arsenal'])
    expect(arsenalTokens(answered(r, (a) => a['onto'] === true).state)).toEqual([token])
    // Not a Weapon, or not the holder: the base rules place it.
    expect(state.hooks.stealInto!(state, 'red', supplyOf(state.resources, 'Fuel').at(-1)!, STOP)).toBeUndefined()
    expect(state.hooks.stealInto!(state, 'yellow', token, STOP)).toBeUndefined()
  })

  it('asks about a Weapon given, before play goes on', () => {
    const { state, token } = took(plain(), 'red')
    const r = advance(state, GO, registry)
    expect(offered(r)).toEqual(['campaign/arsenal', 'campaign/arsenal'])
    const onto = answered(r, (a) => a['onto'] === true)
    expect(arsenalTokens(onto.state)).toEqual([token])
    expect(stopped(onto)).toBe(true)
  })

  it('does not ask about the Weapons its holder held as they gained it', () => {
    let state = given(stripped(table(), 'yellow'), 'yellow', 'Weapon')
    state = secure(state, 'yellow', ARSENAL_KEEPERS)
    const r = advance(state, GO, registry)
    expect(stopped(r)).toBe(true)
    const held = slotsOf(r.state, 'yellow').flatMap((slot) => contentsOf(r.state.resources, slot))
    expect(campaignState(r.state).arsenal).toEqual({ holder: 'yellow', kept: held.filter((t) => parseResourceToken(t).resource === 'Weapon') })
  })

  it('takes a Weapon collected for the Imperial Trust, if its holder likes', () => {
    let state = withCampaignState(plain(), { firstRegent: 'red', regents: ['red', 'yellow'], policy: 'escalation' })
    state = given(stripped(state, 'yellow'), 'yellow', 'Weapon')
    const collect: Action = { type: 'campaign/collect', faction: 'red', payer: 'yellow', resource: 'Weapon', then: STOP }
    const r = advance(state, collect, registry)
    expect(labels(r)).toEqual(['Put the Weapon on Arsenal Keepers', 'Put the Weapon in the Imperial Trust'])
    const onto = answered(r, (a) => a['arsenal'] === true)
    expect(arsenalTokens(onto.state)).toHaveLength(1)
    expect(contentsOf(onto.state.resources, TRUST)).toHaveLength(0)
    const trust = answered(r, (a) => a['arsenal'] === false)
    expect(arsenalTokens(trust.state)).toHaveLength(0)
    expect(contentsOf(trust.state.resources, TRUST)).toHaveLength(1)
    // Their own Weapon added to the Trust is not taken, and not asked about.
    const own = advance(given(state, 'red', 'Weapon'), { ...collect, payer: 'red' }, registry)
    expect(offered(own)).not.toContain('campaign/collect')
  })

  it('holds frozen Weapons: counted, raided at 2 keys each, and stolen or taken by a rival', () => {
    const state = armed(plain(), 2)
    expect(state.hooks.alsoHolds!(state, 'red', 'Weapon')).toBe(2)
    expect(state.hooks.alsoRaidable!(state, 'red')).toEqual([{ token: arsenalTokens(state)[0], keys: 2 }])
    expect(state.hooks.alsoStealable!(state, 'red')!.map((o) => o.from)).toEqual(['Arsenal Keepers', 'Arsenal Keepers'])
  })

  it('is lost to a later Weapon Outrage, and its Weapons go back to the supply', () => {
    const state = armed(plain(), 2)
    const lost = provokeOutrage(clearAll(state), 'red', 'Weapon')
    expect(hasGuild(lost, 'red', ARSENAL_KEEPERS)).toBe(false)
    expect(arsenalTokens(lost)).toEqual([])
    expect(lost.log).toContain("red's 2 Weapons on Arsenal Keepers went back to the supply")
    expect(isOutraged(lost, 'red', 'Weapon')).toBe(true)
  })
})

/** A player's Outrage cleared, so the next is provoked afresh. */
function clearAll(state: GameState): GameState {
  return { ...state, outraged: { ...state.outraged, red: [] } }
}

describe("the Peacekeeper's objective", () => {
  it('is 1 for each Weapon they have, on the card and in the Trust too, and 1 for each Weapons planet they control', () => {
    let state = armed(given(stripped(peacekeeper(), 'red'), 'red', 'Weapon'), 2)
    state = withCampaignState(state, { firstRegent: 'red', regents: ['red', 'yellow'] })
    const trust = supplyOf(state.resources, 'Weapon').at(-1)!
    state = { ...state, resources: move(state.resources, trust, TRUST) }
    expect(weaponsHeld(state, 'red')).toBe(4)
    const planets = state.board.systems.filter((s) => planetResource(state, s) === 'Weapon' && controls(state, 'red', s)).length
    expect(weaponsPlanets(state, 'red')).toBe(planets)
    expect(FATE_ACTS.peacekeeper[2]!.onChapterEnd!(state, 'red')).toEqual({
      by: 4 + planets,
      why: planets === 0 ? '4 Weapons' : `4 Weapons and ${planets} Weapons planet${planets === 1 ? '' : 's'} controlled`,
    })
  })

  it('counts nothing with no Weapon and no Weapons planet', () => {
    let state = stripped(peacekeeper(), 'red')
    for (const s of state.board.systems.filter((x) => planetResource(state, x) === 'Weapon')) {
      let figs = state.figures
      for (const id of contentsOf(figs, Location.system(s))) figs = move(figs, id, Location.reserve(parseFigureId(id).color))
      state = { ...state, figures: figs }
    }
    expect(FATE_ACTS.peacekeeper[2]!.onChapterEnd!(state, 'red')).toBeUndefined()
  })
})

describe("the Peacekeeper's Resolution", () => {
  it('names the Act III cards on both sides', () => {
    const state = peacekeeper()
    // What the steps do to the table is `peaceful-reach.test.ts`'s.
    const resolve = FATE_ACTS.peacekeeper[2]!.resolve!
    expect(resolve(state, 'red', true)).toEqual([{ kind: 'to-court-deck', cards: ['f15-05', 'f15-06'], named: 'the 2 Arms Interests' }])
    expect(resolve(state, 'red', false)).toMatchObject([
      { kind: 'scrap', cards: [OATH_OF_PEACE], named: 'Oath of Peace' },
      { kind: 'custom', cards: [ARSENAL_KEEPERS], text: 'add Arsenal Keepers to the Court deck' },
    ])
    // Arsenal Keepers lost, the failed side scraps the Oath alone.
    const lost = provokeOutrage(clearAll(state), 'red', 'Weapon')
    expect(resolve(lost, 'red', false)).toEqual([{ kind: 'scrap', cards: [OATH_OF_PEACE], named: 'Oath of Peace' }])
  })
})

describe('whole games with a Peacekeeper', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** A player who answers at random, chooses the Peacekeeper when they can, and leans on battles. */
  function player(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type && a.type !== 'turn/prelude-discard')
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = of('campaign/summit-call')[0]
    if (call !== undefined) return of('action/skip')[0] ?? call
    const pick = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'peacekeeper')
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

  it('two players play on into Act II; the Oath holds no Trophy but Blight, never declares Warlord, and every save replays', () => {
    const seen = { peacekeepers: 0, asked: 0, onto: 0, returned: 0, scored: 0 }
    const seats: readonly FactionId[] = ['red', 'yellow']
    const witnessPsionic = [6, 7, 8, 9].map((n) => resourceToken('Psionic', n))
    for (let seed = 1; seed <= 32; seed++) {
      // A new game's, under these rules: the Peacekeeper is not built under older ones.
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      // The rival may be the Pacifist, whose Witnesses' 4 Psionic are set aside at its setup.
      const tokensIn = (state: GameState): string =>
        [...state.resources.at.keys()].filter((t) => !witnessPsionic.includes(t)).sort().join(',')
      const tokens = tokensIn(r.state)
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !atActThree(r); i++) {
        if (r.continue.actions.some((a) => a.type === 'campaign/arsenal')) seen.asked += 1
        const holder = r.state.factions.find((f) => hasLore(r.state, f, OATH_OF_PEACE))
        if (holder !== undefined && r.continue.faction === holder) {
          expect(r.continue.actions.some((a) => a.type === 'ambition/declare' && a['ambition'] === 'Warlord')).toBe(false)
        }
        r = applyExternal(r, player(r.continue, random), registry)
        const { state } = r
        expect(tokensIn(state)).toBe(tokens)
        if (holder !== undefined) {
          const kept = contentsOf(state.figures, Location.trophies(holder)).filter((id) => parseFigureId(id).piece !== 'Blight')
          expect(kept, `seed ${seed}`).toEqual([])
        }
        if (state.resources.contents.has(ARSENAL)) {
          expect(contentsOf(state.resources, ARSENAL).every((t) => parseResourceToken(t).resource === 'Weapon')).toBe(true)
        }
      }
      expect(actTwoOver(r), `seed ${seed}`).toBe(true)
      const holder = r.state.factions.find((f) => campaignState(r.state).fates[f] === 'peacekeeper')
      if (holder !== undefined) {
        seen.peacekeepers += 1
        expect(resolutionOf(r.state, holder, 2)).toMatchObject({ act: 2, fate: 'peacekeeper' })
      }
      for (const line of r.state.log) {
        if (/ put a Weapon on Arsenal Keepers$/.test(line)) seen.onto += 1
        if (/ \(Oath of Peace\)$/.test(line)) seen.returned += 1
        if (/ advanced their objective \d+ for \d+ Weapons?/.test(line)) seen.scored += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    expect(seen.peacekeepers).toBeGreaterThanOrEqual(12)
    expect(seen.asked).toBeGreaterThan(0)
    expect(seen.onto).toBeGreaterThan(0)
    expect(seen.scored).toBeGreaterThan(0)
    expect(seen.returned).toBeGreaterThan(0)
  })
})
