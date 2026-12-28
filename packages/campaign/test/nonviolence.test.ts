/**
 * The Pacifist kept for Act III, PR L12 of docs/30: the setup and the two grand ambitions; Empathy
 * for All at every harm (`harm.ts`); Forgive, in a deal and in the Call to Order
 * (`nonviolence.ts`, `summit.ts`); Rebuke of the Empaths; and Itinerant Empaths
 * (`itinerant-empaths.ts`) and the second Psionic Liaisons, which the Act II Resolution card
 * carries here.
 */

import {
  BLIGHT_REAPERS,
  CourtPile,
  FREEDOM_FIGHTERS,
  GREEN_VAULT,
  ITINERANT_EMPATHS,
  Location,
  PLANET_HAMMER,
  PSIONIC_LIAISONS,
  RAILGUN_ARRAYS,
  ResourceSlot,
  SPORE_SHIPS,
  UNHANDLED,
  WELL_OF_EMPATHY,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  isResourceToken,
  locationOf,
  move,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  place,
  provokeOutrage,
  recordRulesVersion,
  register,
  rng,
  rulesOf,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, FigureId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COURT_SCRAP,
  EMPATHY_FOR_ALL,
  FATE,
  FATE_ACTS,
  Favors,
  FEUDAL_LAW,
  REBUKE_OF_THE_EMPATHS,
  RECONCILE_WITH_THE_OUTRAGED,
  SEATS_AND_FIEFS,
  WITNESS_PSIONIC,
  breakProvokes,
  campaignOptions,
  campaignRegistry,
  campaignState,
  empathyProvokes,
  fatesForSeats,
  favorsOf,
  forgivable,
  grandAmbitionsNow,
  harmedProvokes,
  isBuilt,
  lawInForce,
  leastPower,
  psionicToGive,
  resolutionApplies,
  warriorProvokes,
  withCampaignState,
  witnessesOnMap,
} from '../src/index.js'
import { TRUST } from '../src/edicts.js'
import { WELL } from '../src/pacifist.js'
import { resolveFate } from '../src/resolution.js'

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
/** Past the slots board each gain opens, with the slots as they are. */
function arranged(r: RuleResult): RuleResult {
  let next = r
  for (let done; (done = actions(next).find((a) => a.type === 'resources/arrange-done')) !== undefined; ) next = applyExternal(next, done, registry)
  return next
}
/** The first answer each time, until the test's stop. */
function finished(r: RuleResult): RuleResult {
  let next = r
  for (let i = 0; i < 60 && !stopped(next); i++) next = applyExternal(next, actions(next)[0]!, registry)
  if (!stopped(next)) throw new Error('it never stopped')
  return next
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

/** Act III with yellow the Pacifist kept, before the setup. Nobody is a regent. */
function table(fates: object = {}): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'founder' }) })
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
    fates: { red: 'overlord', yellow: 'pacifist', blue: 'guardian', white: 'judge', ...fates },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    council: 'decided',
    laws: [],
    edicts: [],
    monopolies: {},
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.pacifist[3]!.setUp(state, 'yellow', STOP)
const act = (fates?: object): GameState => setUp(table(fates)).state

/** `n` of `r` from the supply to a pile of the resource tracker. */
function onto(state: GameState, to: string, r: Resource, n = 1): GameState {
  let resources = state.resources.contents.has(to) ? state.resources : register(state.resources, to)
  for (const id of supplyOf(resources, r).slice(0, n)) resources = move(resources, id, to)
  return { ...state, resources }
}
/** To a player's slots, of which two are open with no city built (`roomy`). */
function having(state: GameState, f: FactionId, ...kinds: Resource[]): GameState {
  let next = state
  for (const r of kinds) {
    const slot = [0, 1, 2, 3, 4, 5].map((i) => ResourceSlot.citySlot(f, i)).find((s) => contentsOf(next.resources, s).length === 0)!
    next = onto(next, slot, r)
  }
  return next
}
/** Every city off the boards, so that all six slots are open to everyone. */
function roomy(state: GameState): GameState {
  let figures = register(state.figures, 'test:built')
  for (const f of SEATS) {
    for (const id of contentsOf(figures, Location.reserve(f))) if (parseFigureId(id).piece === 'City') figures = move(figures, id, 'test:built')
  }
  return { ...state, figures }
}
const count = (state: GameState, f: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, f), r)
const supplied = (state: GameState, r: Resource): number => supplyOf(state.resources, r).length

function guild(state: GameState, f: FactionId, card: string): GameState {
  const { courtCards } = state
  const to = CourtPile.secured(f)
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, to) : place(courtCards, [card], to) }
}
const lore = (state: GameState, f: FactionId, ...cards: string[]): GameState => ({ ...state, lores: { ...state.lores, [f]: cards } })
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const home = color === 'blight' as ColorId ? 'blights' : color
  const ids = contentsOf(state.figures, Location.reserve(home)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
/** A Blight, from its supply. */
function blighted(state: GameState, s: SystemId, damaged: boolean): GameState {
  const id = contentsOf(state.figures, Location.reserve('blights'))[0]!
  return { ...state, figures: move(state.figures, id, Location.system(s)), damaged: damaged ? [...state.damaged, id] : state.damaged }
}
const at = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })
const planet = (state: GameState, r: Resource, nth = 0): SystemId =>
  state.board.systems.filter((s) => !systemInfo(s).isGate && systemInfo(s).resource === r)[nth]!
const gate = (state: GameState): SystemId => state.board.systems.find((s) => systemInfo(s).isGate)!
const outrage = (state: GameState, f: FactionId): Resource[] => [...outragedResources(state, f)].sort()
/** `f` Outraged of each type, with an agent of theirs on it. */
const outraged = (state: GameState, f: FactionId, ...types: Resource[]): GameState =>
  types.reduce((next, r) => provokeOutrage(next, f, r), state)
const declared = (state: GameState, ambition: Ambition): GameState => ({
  ...state,
  declared: [...state.declared, { ambition, marker: { high: 5, low: 3 }, round: 1 }],
})
/** A pile of a player's with `n` of a color's pieces from the supply in it. */
function held(state: GameState, pile: string, color: FactionId, piece: string, n = 1): GameState {
  let { figures } = state
  if (!figures.contents.has(pile)) figures = register(figures, pile)
  for (const id of contentsOf(figures, Location.reserve(color)).filter((x) => parseFigureId(x).piece === piece).slice(0, n)) {
    figures = move(figures, id, pile)
  }
  return { ...state, figures }
}
const LAW = (f: string, r: string, s: string): string => `Empathy for All: ${f} has ${r} and did harm at ${s}, which provokes Outrage`

describe('the Pacifist kept for Act III', () => {
  it('is built from version 56, with an objective, a law, an edict and a Summit card to read', () => {
    expect([55, 56].map((v) => isBuilt('pacifist', 3, v))).toEqual([false, true])
    expect([55, 56].map((v) => resolutionApplies('pacifist', 2, v))).toEqual([false, true])
    expect(FATE.pacifist.last).toEqual({
      objective: 'Demonstrate Nonviolence',
      cards: [],
      laws: [{ id: EMPATHY_FOR_ALL, name: 'Empathy for All' }],
      edicts: [{ id: REBUKE_OF_THE_EMPATHS, name: 'Rebuke of the Empaths' }],
      summits: [{ id: RECONCILE_WITH_THE_OUTRAGED, name: 'Reconcile with the Outraged' }],
    })
    expect(FATE.pacifist.toCourt?.map(({ id, name }) => [id, name])).toEqual([
      ['f14-05', 'Psionic Liaisons'],
      ['f14-06', 'Itinerant Empaths'],
      ['f14-07', 'Itinerant Empaths'],
    ])
  })

  it('sets up with the law, the Summit card and the edict, and no objective marker', () => {
    const before = table()
    const { state, continue: next } = setUp(before)
    expect(next).toEqual({ kind: 'then', action: STOP })
    expect(campaignState(state).laws).toEqual([EMPATHY_FOR_ALL, RECONCILE_WITH_THE_OUTRAGED])
    expect(campaignState(state).edicts).toEqual([REBUKE_OF_THE_EMPATHS])
    expect(lawInForce(state, EMPATHY_FOR_ALL)).toBe(true)
    expect(campaignState(state).objectives['yellow']).toBeUndefined()
    expect(said(before, state)).toEqual([
      'yellow is the Pacifist: Demonstrate Nonviolence',
      'Empathy for All, Reconcile with the Outraged and Rebuke of the Empaths were added to the rules booklet',
    ])
  })
})

describe('their grand ambitions', () => {
  const now = (state: GameState): unknown[] => grandAmbitionsNow(state, 'yellow')!.map(({ met, why }) => [met, why])

  it('are to have no Trophies and no Captives, of any color', () => {
    const base = act()
    expect(now(base)[0]).toEqual([true, 'no Trophies and no Captives'])
    expect(now(held(base, Location.trophies('yellow'), 'red', 'Ship'))[0]).toEqual([false, '1 Trophy'])
    const both = held(held(base, Location.trophies('yellow'), 'red', 'Ship', 2), Location.captives('yellow'), 'blue', 'Agent')
    expect(now(both)[0]).toEqual([false, '2 Trophies and 1 Captive'])
    // A Rival's are theirs, and a Favor is neither.
    const rival = held(held(base, Location.trophies('red'), 'yellow', 'Ship'), Favors('yellow'), 'red', 'Agent')
    expect(now(rival)[0]).toEqual([true, 'no Trophies and no Captives'])
  })

  it('and for the Rivals to have more Psionic together, where level is not more', () => {
    const base = roomy(act())
    expect(now(base)[1]).toEqual([false, '0 Psionic with their Rivals to 0 of theirs'])
    expect(now(having(base, 'red', 'Psionic'))[1]).toEqual([true, '1 Psionic with their Rivals to 0 of theirs'])
    const level = having(having(having(base, 'red', 'Psionic'), 'blue', 'Psionic'), 'yellow', 'Psionic', 'Psionic')
    expect(now(level)[1]).toEqual([false, '2 Psionic with their Rivals to 2 of theirs'])
    // The Well of Empathy is the holder's, and the Trust the First Regent's.
    const well = onto(lore(having(base, 'red', 'Psionic'), 'yellow', WELL_OF_EMPATHY), WELL, 'Psionic')
    expect(now(well)[1]).toEqual([false, '1 Psionic with their Rivals to 1 of theirs'])
    const trust = withCampaignState(onto(base, TRUST, 'Psionic'), { regents: ['blue'], firstRegent: 'blue' })
    expect(now(trust)[1]).toEqual([true, '1 Psionic with their Rivals to 0 of theirs'])
  })
})

describe('Empathy for All, in an attack', () => {
  /** Red and blue with ships at the first Fuel planet, and a Fuel of red's. */
  function war(color: ColorId = 'blue'): { state: GameState; s: SystemId } {
    const base = having(roomy(act()), 'red', 'Fuel', 'Fuel', 'Relic')
    const s = planet(base, 'Fuel')
    return { state: put(put(base, 'red', 'Ship', s, 3), color, 'Ship', s, 2), s }
  }
  const roll = (state: GameState, s: SystemId, enemy: ColorId = 'blue', faction: FactionId = 'red', pool: object = {}): RuleResult =>
    run(state, { type: 'battle/roll', faction, system: s, enemy, skirmish: 1, assault: 0, raid: 0, ...pool, then: STOP })

  it('provokes Outrage of the planet’s type once the hits are dealt, hits or none', () => {
    const { state, s } = war()
    expect(empathyProvokes(state, 'red', s)).toBe('Fuel')
    const rolls = Array.from({ length: 40 }, (_, seed) => roll({ ...state, rng: rng(seed + 1) }, s))
    const hit = rolls.find((r) => actions(r).some((a) => a.type === 'battle/hit'))!
    const miss = rolls.find((r) => !actions(r).some((a) => a.type === 'battle/hit'))!
    // Not as the dice are rolled.
    expect(outrage(hit.state, 'red')).toEqual([])
    for (const r of [hit, miss]) {
      const { state: after } = finished(r)
      expect([outrage(after, 'red'), outrage(after, 'blue')]).toEqual([['Fuel'], []])
      expect([count(after, 'red', 'Fuel'), count(after, 'red', 'Relic')]).toEqual([0, 1])
      expect(after.log.filter((l) => l.startsWith('Empathy for All:'))).toEqual([LAW('red', 'Fuel', s)])
    }
  })

  it('comes before the raid, so a resource raided of that type is kept', () => {
    const { state, s } = war()
    const rich = having(put({ ...state }, 'blue', 'Ship', s), 'blue', 'Fuel')
    let raid: RuleResult | undefined
    for (let seed = 1; seed < 200 && raid === undefined; seed++) {
      let r = roll({ ...rich, rng: rng(seed) }, s, 'blue', 'red', { skirmish: 0, raid: 3 })
      for (let i = 0; i < 20 && ['battle/hit', 'battle/finish'].includes(actions(r)[0]!.type); i++) r = applyExternal(r, actions(r)[0]!, registry)
      const steal = actions(r).find((a) => a.type === 'raid/steal' && a['resource'] === 'Fuel') ?? actions(r).find((a) => /Fuel/.test(String(a['label'])))
      if (steal !== undefined) {
        expect(outrage(r.state, 'red')).toEqual(['Fuel'])
        raid = finished(applyExternal(r, steal, registry))
      }
    }
    expect(raid).toBeDefined()
    expect([count(raid!.state, 'red', 'Fuel'), outrage(raid!.state, 'red')]).toEqual([1, ['Fuel']])
  })

  it('is nothing without a resource of the type, at a gate, or before the law', () => {
    const { state, s } = war()
    const without = finished(roll(having(put(put(roomy(act()), 'red', 'Ship', s), 'blue', 'Ship', s), 'red', 'Relic'), s))
    expect(outrage(without.state, 'red')).toEqual([])
    const g = gate(state)
    const there = put(put(state, 'red', 'Ship', g), 'blue', 'Ship', g)
    expect(empathyProvokes(there, 'red', g)).toBeUndefined()
    expect(outrage(finished(roll(there, g)).state, 'red')).toEqual([])
    const lawless = withCampaignState(state, { laws: [] })
    expect(empathyProvokes(lawless, 'red', s)).toBeUndefined()
    expect(outrage(finished(roll(lawless, s)).state, 'red')).toEqual([])
  })

  it('binds the Pacifist too, and counts harm to the Empire and the Blight', () => {
    const base = having(roomy(act()), 'yellow', 'Fuel')
    const s = planet(base, 'Fuel')
    const mine = put(base, 'yellow', 'Ship', s, 3)
    expect(outrage(finished(roll(put(mine, 'red', 'Ship', s), s, 'red', 'yellow')).state, 'yellow')).toEqual(['Fuel'])
    const empire = war('empire')
    expect(outrage(finished(roll(empire.state, empire.s, 'empire')).state, 'red')).toEqual(['Fuel'])
    const ill = blighted(mine, s, false)
    expect(outrage(finished(roll(ill, s, 'blights' as ColorId, 'yellow')).state, 'yellow')).toEqual(['Fuel'])
  })

  it("reads what counts toward ambitions: the Well, a Monopoly's supply and the Trust", () => {
    const base = act()
    const [fuel, psionic] = [planet(base, 'Fuel'), planet(base, 'Psionic')]
    expect(empathyProvokes(base, 'red', psionic)).toBeUndefined()
    expect(empathyProvokes(onto(lore(base, 'red', WELL_OF_EMPATHY), WELL, 'Psionic'), 'red', psionic)).toBe('Psionic')
    expect(empathyProvokes(withCampaignState(base, { monopolies: { Fuel: 'red' } }), 'red', fuel)).toBe('Fuel')
    const trust = withCampaignState(onto(base, TRUST, 'Fuel'), { regents: ['red', 'blue'], firstRegent: 'red' })
    expect(['red', 'blue'].map((f) => empathyProvokes(trust, f as FactionId, fuel))).toEqual(['Fuel', undefined])
  })

  it('is provoked by Galactic Rifles at the system fired at', () => {
    const { state, s } = war()
    const from = gate(state)
    const r = run(put(state, 'red', 'Ship', from), { type: 'rifles/roll', faction: 'red', from, at: s, enemy: 'blue', then: STOP })
    expect(outrage(finished(r).state, 'red')).toEqual(['Fuel'])
  })

  it("waits for the attacker's own dice at Railgun Arrays' volley, unless it leaves them none", () => {
    const { state, s } = war()
    const armed = lore(state, 'blue', RAILGUN_ARRAYS)
    const target = { type: 'battle/target', faction: 'red', system: s, enemy: 'blue', then: STOP }
    let r = run(armed, target)
    while (!actions(r).some((a) => a.type === 'battle/roll')) {
      expect(outrage(r.state, 'red')).toEqual([])
      r = applyExternal(r, actions(r)[0]!, registry)
    }
    expect(outrage(r.state, 'red')).toEqual([])
    expect(outrage(finished(r).state, 'red')).toEqual(['Fuel'])
    // One damaged ship, which the volley destroys. The battle ends there, and was harm all the
    // same.
    const alone = at(state, s, 'red')
    let figures = armed.figures
    for (const id of alone.slice(1)) figures = move(figures, id, Location.reserve('red'))
    const lost = finished(run({ ...armed, figures, damaged: [alone[0]!] }, target))
    expect(at(lost.state, s, 'red')).toEqual([])
    expect(outrage(lost.state, 'red')).toEqual(['Fuel'])
  })
})

describe('Empathy for All, outside an attack', () => {
  const base = (): GameState => having(roomy(act()), 'red', 'Fuel', 'Fuel')
  const FUEL = (state: GameState): SystemId => planet(state, 'Fuel')

  it('is provoked by a Martyr', () => {
    const start = base()
    const s = FUEL(start)
    const state = put(put(start, 'red', 'Ship', s), 'blue', 'Ship', s)
    expect(harmedProvokes(state, 'red', ['blue'], s)).toEqual(['Fuel'])
    const after = run(state, {
      type: 'action/martyr',
      faction: 'red',
      system: s,
      martyr: at(state, s, 'red')[0]!,
      victim: at(state, s, 'blue')[0]!,
      then: STOP,
    }).state
    expect(at(after, s, 'blue')).toEqual([])
    expect([outrage(after, 'red'), count(after, 'red', 'Fuel')]).toEqual([['Fuel'], 0])
  })

  it("is provoked by a Warrior Golem, of its player's own ships too", () => {
    const start = base()
    const s = FUEL(start)
    const placed = put(start, 'red', 'Ship', s)
    const state = { ...placed, damaged: [at(placed, s, 'red')[0]!] }
    expect(warriorProvokes(state, 'red', s)).toEqual(['Fuel'])
    expect(outrage(run(state, { type: 'campaign/golem-warrior', faction: 'red', system: s, then: STOP }).state, 'red')).toEqual(['Fuel'])
  })

  it('is provoked by Incite Revolt', () => {
    const start = guild(base(), 'red', FREEDOM_FIGHTERS)
    const s = FUEL(start)
    const placed = put(put(start, 'free' as ColorId, 'City', s), 'blue', 'Ship', s)
    const state = { ...placed, damaged: [at(placed, s, 'blue')[0]!] }
    const after = run(state, { type: 'campaign/revolt', faction: 'red', system: s, then: STOP }).state
    expect(at(after, s, 'blue')).toEqual([])
    expect(outrage(after, 'red')).toEqual(['Fuel'])
  })

  it('is provoked by a Harvest before its gain, so the resource gained is kept', () => {
    const start = guild(base(), 'red', BLIGHT_REAPERS)
    const s = FUEL(start)
    const state = blighted(put(start, 'red', 'Ship', s), s, true)
    const after = finished(run(state, { type: 'campaign/reap', faction: 'red', system: s, then: STOP })).state
    expect([outrage(after, 'red'), count(after, 'red', 'Fuel')]).toEqual([['Fuel'], 1])
  })

  it('is provoked by a Spawn, which damages a Blight', () => {
    const start = guild(base(), 'red', SPORE_SHIPS)
    const s = FUEL(start)
    const state = blighted(put(start, 'red', 'Ship', s), s, false)
    const after = run(state, { type: 'campaign/blight-speaker-spawn', faction: 'red', system: s, then: STOP }).state
    expect(outrage(after, 'red')).toEqual(['Fuel'])
  })

  it('is provoked at each planet where Blight Looms destroys a Blight, read one after the other', () => {
    const start = having(roomy(act()), 'red', 'Fuel', 'Relic', 'Material', 'Weapon', 'Psionic')
    const inCluster = start.board.systems.filter((s) => systemInfo(s).cluster === systemInfo(FUEL(start)).cluster)
    const planets = inCluster.filter((s) => !systemInfo(s).isGate)
    const state = inCluster.reduce((next, s) => blighted(next, s, true), start)
    const after = run(state, { type: 'vox/uprising', faction: 'red', cluster: systemInfo(planets[0]!).cluster, card: 'cc15', then: STOP }).state
    const types = [...new Set(planets.map((s) => systemInfo(s).resource!))].sort()
    expect(outrage(after, 'red')).toEqual(types)
    // Two planets of a type provoke once: nothing of it was left at the second.
    expect(after.log.filter((l) => l.startsWith('Empathy for All:'))).toHaveLength(types.length)
  })

  it('is provoked by Break World as the action is taken, before any Rival battles', () => {
    const start = base()
    const s = FUEL(start)
    const armed = lore(put(put(start, 'red', 'Ship', s, 3), 'blue', 'Ship', s), 'red', PLANET_HAMMER)
    const state = withCampaignState(armed, { hammer: { token: s, repaired: [] } as never })
    // Feudal Law has nothing to say of it: that is the other warning.
    expect(breakProvokes(state, 'red')).toBeUndefined()
    const menu = run(state, { type: 'action/take', faction: 'red', action: 'Battle', then: STOP })
    const r = applyExternal(menu, actions(menu).find((a) => a.type === 'action/guild-alt' && a['alt'] === 'break')!, registry)
    expect([askedOf(r), outrage(r.state, 'red')]).toEqual(['blue', ['Fuel']])
  })

  it('is provoked once by Feudal Law and Empathy for All together', () => {
    // Off the boards, the cities are in the test's own pile.
    const home = having(act(), 'red', 'Fuel')
    const start = withCampaignState(home, { laws: [EMPATHY_FOR_ALL, SEATS_AND_FIEFS, FEUDAL_LAW] })
    const s = FUEL(start)
    const seat = put(put(start, 'red', 'City', s), 'red', 'Ship', s, 2)
    const vassal = start.board.systems.find((x) => x !== s && !systemInfo(x).isGate && systemInfo(x).cluster === systemInfo(s).cluster)!
    let state = put(put(seat, 'blue', 'City', vassal), 'blue', 'Ship', s)
    state = withCampaignState(state, { seats: { [systemInfo(s).cluster]: at(state, s, 'red', 'City')[0]! } })
    const warned = harmedProvokes(state, 'red', ['blue'], s)!
    expect(new Set(warned)).toEqual(new Set(['Fuel', systemInfo(vassal).resource]))
    expect(warned).toHaveLength(new Set(warned).size)
    const after = run(state, {
      type: 'action/martyr',
      faction: 'red',
      system: s,
      martyr: at(state, s, 'red', 'Ship')[0]!,
      victim: at(state, s, 'blue', 'Ship')[0]!,
      then: STOP,
    }).state
    expect(outrage(after, 'red')).toEqual([...new Set(warned)].sort())
  })
})

describe('Forgive, in a Summit', () => {
  const called = (state: GameState, caller: FactionId = 'red'): RuleResult =>
    run(state, { type: 'campaign/summit-call', faction: caller, then: STOP })
  const dealing = (state: GameState, by: FactionId, rival: FactionId): RuleResult =>
    chose(chose(called(state, by), 'Open the Negotiations'), `Offer ${rival} a deal`)
  /** Blue Outraged of Fuel and Relic, with an agent of theirs on each, and a Psionic of red's. */
  const angry = (): GameState => having(roomy(outraged(act(), 'blue', 'Fuel', 'Relic')), 'red', 'Psionic')
  const favors = (state: GameState, holder: FactionId): string[] => favorsOf(state, holder).map((id) => parseFigureId(id).color)
  const PARDON = 'Forgive blue without their consent (1 Psionic, given to them)'

  it('is a Negotiation action of the forgiver, for each Outrage of the other, that takes its agent as a Favor', () => {
    const state = angry()
    expect(forgivable(state, 'blue')).toEqual(['Fuel', 'Relic'])
    const deal = dealing(state, 'white', 'blue')
    expect(labels(deal)).toContain("white forgives blue's Fuel Outrage")
    expect(labels(deal)).toContain("white forgives blue's Relic Outrage")
    expect(labels(deal).some((l) => /blue forgives/.test(l))).toBe(false)
    let r = chose(deal, "white forgives blue's Fuel Outrage")
    expect(labels(r)).not.toContain("white forgives blue's Fuel Outrage")
    r = chose(chose(r, 'Offer the deal to blue'), 'Accept the deal')
    expect([outrage(r.state, 'blue'), favors(r.state, 'white')]).toEqual([['Relic'], ['blue']])
    expect(contentsOf(r.state.figures, Location.outrage('blue', 'Fuel'))).toEqual([])
    expect(r.state.log.some((l) => l.includes("white forgives blue's Fuel Outrage"))).toBe(true)
  })

  it('is not one without Reconcile with the Outraged, or for an Outrage with no agent on it', () => {
    const lawless = withCampaignState(angry(), { laws: [EMPATHY_FOR_ALL] })
    expect(forgivable(lawless, 'blue')).toEqual([])
    expect(labels(dealing(lawless, 'white', 'blue')).some((l) => /forgives/.test(l))).toBe(false)
    expect(labels(called(lawless))).not.toContain(PARDON)
    const bare = { ...roomy(act()), outraged: { blue: ['Fuel'] as Resource[] } }
    expect(forgivable(bare, 'blue')).toEqual([])
  })

  it("sends the agent home where it is the forgiver's own", () => {
    const state = angry()
    // Sower of Division leaves a Rival's agent on an Outrage. This one is white's.
    let { figures } = state
    figures = move(figures, contentsOf(figures, Location.outrage('blue', 'Fuel'))[0]!, Location.reserve('blue'))
    const mine = contentsOf(figures, Location.reserve('white')).find((id) => parseFigureId(id).piece === 'Agent')!
    const sown = { ...state, figures: move(figures, mine, Location.outrage('blue', 'Fuel')) }
    const deal = chose(dealing(sown, 'white', 'blue'), "white forgives blue's Fuel Outrage")
    const { state: after } = chose(chose(deal, 'Offer the deal to blue'), 'Accept the deal')
    expect([favors(after, 'white'), locationOf(after.figures, mine), outrage(after, 'blue')]).toEqual([[], Location.reserve('white'), ['Relic']])
  })

  it('may be had in the Call to Order without consent, for a Psionic given to that Rival', () => {
    const state = angry()
    const order = called(state)
    expect(labels(order)).toContain(PARDON)
    // Of the Rivals, blue alone has an Outrage.
    expect(labels(order).filter((l) => l.startsWith('Forgive '))).toEqual([PARDON])
    const which = chose(order, PARDON)
    expect(prompt(which)).toBe('Forgive blue: give them 1 Psionic, and take an Outrage of theirs as a Favor')
    expect(labels(which)).toEqual(["red forgives blue's Fuel Outrage (1 Psionic)", "red forgives blue's Relic Outrage (1 Psionic)", 'Back'])
    expect(labels(chose(which, 'Back'))).toEqual(labels(order))
    const r = arranged(chose(which, "red forgives blue's Relic Outrage (1 Psionic)"))
    expect([count(r.state, 'red', 'Psionic'), count(r.state, 'blue', 'Psionic')]).toEqual([0, 1])
    expect([outrage(r.state, 'blue'), favors(r.state, 'red')]).toEqual([['Fuel'], ['blue']])
    expect(r.state.log).toContain("red gave blue 1 Psionic: red forgives blue's Relic Outrage")
    // Back in the Call to Order, with no Psionic left to give.
    expect(askedOf(r)).toBe('red')
    expect(labels(r)).not.toContain(PARDON)
  })

  it('is given and not spent, from the slots first and then the Well, and never from Green Vault', () => {
    // Psionic Outrage stops a Psionic being spent in a Prelude, and not this.
    const own = having(roomy(outraged(act(), 'blue', 'Fuel')), 'red', 'Psionic')
    const calm = { ...own, outraged: { ...own.outraged, red: ['Psionic'] as Resource[] } }
    expect(labels(called(calm))).toContain(PARDON)
    const well = onto(lore(roomy(outraged(act(), 'blue', 'Fuel')), 'red', WELL_OF_EMPATHY), WELL, 'Psionic', 1)
    expect(psionicToGive(well, 'red')).toBe(contentsOf(well.resources, WELL)[0])
    const given = chose(chose(called(well), PARDON), "red forgives blue's Fuel Outrage (1 Psionic)")
    expect([contentsOf(given.state.resources, WELL), count(given.state, 'blue', 'Psionic')]).toEqual([[], 1])
    const vault = lore(roomy(outraged(act(), 'blue', 'Fuel')), 'red', GREEN_VAULT)
    expect(labels(called(vault))).not.toContain(PARDON)
  })

  it('has a Rival with full slots make room, as the caller waits', () => {
    const full = having(having(outraged(act(), 'blue', 'Fuel'), 'blue', 'Relic', 'Weapon'), 'red', 'Psionic')
    const r = chose(chose(called(full), PARDON), "red forgives blue's Fuel Outrage (1 Psionic)")
    expect(askedOf(r)).toBe('blue')
    expect(actions(r).every((a) => a.type.startsWith('resources/arrange'))).toBe(true)
    let next = r
    for (let i = 0; i < 10 && askedOf(next) === 'blue'; i++) {
      next = applyExternal(next, actions(next).find((a) => a.type === 'resources/arrange-done') ?? actions(next).find((a) => a.type === 'resources/arrange-discard')!, registry)
    }
    expect([askedOf(next), outrage(next.state, 'blue')]).toEqual(['red', []])
  })

  describe('with the Psionic Monopoly', () => {
    const to = (holder: FactionId): GameState => withCampaignState(angry(), { monopolies: { Psionic: holder } })
    const FUEL = "red forgives blue's Fuel Outrage"

    it("needs its holder's consent to the gift, asked for, and costs nothing if they refuse", () => {
      const which = chose(called(to('white')), PARDON)
      expect(labels(which)).toEqual([`${FUEL} (1 Psionic, if white consents)`, "red forgives blue's Relic Outrage (1 Psionic, if white consents)", 'Back'])
      const waiting = chose(which, `${FUEL} (1 Psionic, if white consents)`)
      expect([askedOf(waiting), labels(waiting)]).toEqual(['white', ['Consent', 'Refuse your consent']])
      expect(prompt(waiting)).toBe('The Summit: red would give blue 1 Psionic to Forgive them, and needs your consent')
      const agreed = arranged(chose(waiting, 'Consent'))
      expect([outrage(agreed.state, 'blue'), count(agreed.state, 'blue', 'Psionic'), askedOf(agreed)]).toEqual([['Relic'], 1, 'red'])
      expect(agreed.state.log.slice(-3)).toEqual([
        `red asked for white's consent: ${FUEL}`,
        'white consented',
        `red gave blue 1 Psionic: ${FUEL}`,
      ])
      const refused = chose(waiting, 'Refuse your consent')
      expect([outrage(refused.state, 'blue'), count(refused.state, 'red', 'Psionic'), askedOf(refused)]).toEqual([['Fuel', 'Relic'], 1, 'red'])
    })

    it("may have that consent for a Favor of the holder's", () => {
      const owed = held(to('white'), Favors('red'), 'white', 'Agent')
      const r = arranged(chose(chose(called(owed), PARDON), `${FUEL} (1 Psionic, and 1 of white's Favors for their consent)`))
      expect([askedOf(r), favors(r.state, 'red'), outrage(r.state, 'blue')]).toEqual(['red', ['blue'], ['Relic']])
      expect(r.state.log.slice(-2)).toEqual(['red returned 1 Favor to white, for their consent', `red gave blue 1 Psionic: ${FUEL}`])
    })

    it('needs none where the caller or the Rival has it', () => {
      for (const holder of ['red', 'blue'] as const) {
        expect(labels(chose(called(to(holder)), PARDON))[0], holder).toBe(`${FUEL} (1 Psionic)`)
      }
    })
  })

  it("may be had of a Rival by Return Favors, for the caller's own Outrage, at 1 Favor", () => {
    const state = held(outraged(roomy(act()), 'red', 'Fuel'), Favors('red'), 'blue', 'Agent', 2)
    const list = chose(called(state), 'Return Favors to blue (2 held)')
    expect(labels(list)).toContain("blue forgives red's Fuel Outrage (1 Favor)")
    const r = chose(list, "blue forgives red's Fuel Outrage (1 Favor)")
    expect([outrage(r.state, 'red'), favors(r.state, 'red'), favors(r.state, 'blue'), askedOf(r)]).toEqual([[], ['blue'], ['red'], 'red'])
    expect(r.state.log).toContain("red returned 1 Favor to blue: blue forgives red's Fuel Outrage")
  })

  it('refuses what the table does not allow', () => {
    const order = called(angry())
    const forgiving = (extra: object): (() => RuleResult) => () =>
      run(order.state, { type: 'campaign/summit-forgive', faction: 'red', item: { kind: 'forgive', from: 'blue', to: 'red', resource: 'Fuel' }, then: STOP, ...extra })
    expect(forgiving({ item: { kind: 'forgive', from: 'blue', to: 'red', resource: 'Weapon' } })).toThrow(/cannot Forgive/)
    expect(forgiving({ item: { kind: 'forgive', from: 'blue', to: 'white', resource: 'Fuel' } })).toThrow(/cannot Forgive/)
    expect(forgiving({ faction: 'blue' })).toThrow(/Call to Order is not blue's/)
  })
})

describe('Rebuke of the Empaths', () => {
  const edict = (state: GameState): RuleResult => run(state, { type: 'campaign/rebuke-of-the-empaths', then: STOP })
  const lines = (before: GameState, r: RuleResult): readonly string[] => said(before, r.state).filter((l) => l.startsWith('Rebuke'))
  const all = (state: GameState, r: Resource): number[] => SEATS.map((f) => count(state, f, r))

  it('does nothing unless Empath is declared', () => {
    const before = declared(having(roomy(act()), 'red', 'Fuel'), 'Tycoon')
    const r = edict(before)
    expect([stopped(r), all(r.state, 'Psionic')]).toEqual([true, [0, 0, 0, 0]])
    expect(lines(before, r)).toEqual(['Rebuke of the Empaths: Empath is not declared, so nothing happens'])
  })

  it('discards what matches an Outrage, and then gives a Psionic to each without Psionic Outrage', () => {
    // Red has both types matched, and yellow a Psionic of theirs: neither the Relic nor the Weapon
    // is.
    let before = roomy(act())
    before = { ...before, outraged: { red: ['Fuel', 'Relic'], yellow: ['Psionic'], blue: ['Weapon'] } }
    before = having(having(having(before, 'red', 'Fuel', 'Fuel', 'Relic', 'Weapon'), 'yellow', 'Psionic', 'Weapon'), 'blue', 'Fuel')
    before = declared(before, 'Empath')
    const r = arranged(edict(before))
    expect(stopped(r)).toBe(true)
    expect([all(r.state, 'Fuel'), all(r.state, 'Relic'), all(r.state, 'Weapon')]).toEqual([[0, 0, 1, 0], [0, 0, 0, 0], [1, 1, 0, 0]])
    expect(all(r.state, 'Psionic')).toEqual([1, 0, 1, 1])
    expect(lines(before, r)).toEqual([
      'Rebuke of the Empaths: red discarded 2 Fuel and 1 Relic, which match their Outrage',
      'Rebuke of the Empaths: yellow discarded 1 Psionic, which match their Outrage',
      ...['red', 'blue', 'white'].map((f) => `Rebuke of the Empaths: ${f} gained 1 Psionic`),
    ])
  })

  it('discards from the Well too, and says so when nothing matches or nobody gains', () => {
    const well = declared(onto(lore(roomy(act()), 'red', WELL_OF_EMPATHY), WELL, 'Psionic', 2), 'Empath')
    const r = edict({ ...well, outraged: { red: ['Psionic'] } })
    expect(contentsOf(r.state.resources, WELL)).toEqual([])
    const quiet = { ...well, outraged: Object.fromEntries(SEATS.map((f) => [f, ['Psionic'] as Resource[]])), resources: act().resources }
    expect(lines(quiet, edict(quiet))).toEqual([
      'Rebuke of the Empaths: no player has a resource that matches an Outrage of theirs',
      'Rebuke of the Empaths: every player has Psionic Outrage, so nobody gains a Psionic',
    ])
  })

  it('has the player with the initiative choose who gains the few left, one at a time', () => {
    // Two Psionic left for four players, with the initiative yellow's.
    const some = onto({ ...roomy(act()), initiativeOrder: ['yellow', 'blue', 'white', 'red'] }, 'test:gone', 'Psionic', 3)
    const before = declared(some, 'Empath')
    expect(supplied(before, 'Psionic')).toBe(2)
    const first = edict(before)
    expect([askedOf(first), labels(first)]).toEqual([
      'yellow',
      ['Gain 1 Psionic yourself', 'blue gains 1 Psionic', 'white gains 1 Psionic', 'red gains 1 Psionic'],
    ])
    expect(prompt(first)).toBe(
      'Rebuke of the Empaths: the supply has 2 Psionic for 4 players. You have the initiative, so choose who gains one',
    )
    const second = arranged(chose(first, 'red gains 1 Psionic'))
    expect(labels(second)).toEqual(['Gain 1 Psionic yourself', 'blue gains 1 Psionic', 'white gains 1 Psionic'])
    const done = arranged(chose(second, 'Gain 1 Psionic yourself'))
    expect([stopped(done), all(done.state, 'Psionic')]).toEqual([true, [1, 1, 0, 0]])
    expect(lines(before, done).at(-1)).toBe('Rebuke of the Empaths: the supply has no Psionic left for blue and white')
  })

  it('has a player with full slots make room before the next gains', () => {
    const before = declared(having(act(), 'red', 'Fuel', 'Fuel'), 'Empath')
    const r = edict(before)
    expect([askedOf(r), actions(r).every((a) => a.type.startsWith('resources/arrange'))]).toEqual(['red', true])
    expect(count(r.state, 'yellow', 'Psionic')).toBe(0)
  })

  it('is Edict 60, resolved only while it is in force', () => {
    const edicts = (state: GameState): RuleResult => {
      let r = run(state, { type: 'campaign/edicts', then: STOP })
      for (let i = 0; i < 40 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
      return r
    }
    const before = declared(roomy(act()), 'Empath')
    expect(all(edicts(before).state, 'Psionic')).toEqual([1, 1, 1, 1])
    expect(all(edicts(withCampaignState(before, { edicts: [] })).state, 'Psionic')).toEqual([0, 0, 0, 0])
  })
})

describe('Itinerant Empaths', () => {
  const crisis = (state: GameState, card = ITINERANT_EMPATHS): RuleResult => {
    const set = withCampaignState(row(state, 1, card), {
      lastEvent: { chapter: state.chapter, round: state.round, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' },
    })
    return finished(run(set, { type: 'campaign/court-crises', slots: [1], then: STOP }))
  }
  const powers = (state: GameState, ...n: number[]): GameState => ({ ...state, power: Object.fromEntries(SEATS.map((f, i) => [f, n[i]!])) })

  it('is two cards, one the printing of the other', () => {
    expect(['f14-06', 'f14-07'].map((id) => rulesOf(id))).toEqual([ITINERANT_EMPATHS, ITINERANT_EMPATHS])
  })

  it('fills the empty slots of the player with the least Power, and is discarded', () => {
    // Two slots are open, and blue has a Relic in one.
    const before = having(powers(act(), 5, 4, -2, 3), 'blue', 'Relic')
    const { state } = crisis(before)
    expect([count(state, 'blue', 'Psionic'), count(state, 'blue', 'Relic')]).toEqual([1, 1])
    expect(SEATS.map((f) => count(state, f, 'Psionic'))).toEqual([0, 0, 1, 0])
    expect(locationOf(state.courtCards, ITINERANT_EMPATHS)).toBe(CourtPile.discard())
    expect(state.log).toContain(
      'Itinerant Empaths: a crisis for the player with the least Power. blue has 1 empty slot and gained 1 Psionic',
    )
  })

  it('goes to the first in turn order of those tied', () => {
    const tied = { ...powers(act(), 1, 0, 0, 4), initiativeOrder: ['white', 'blue', 'red', 'yellow'] as FactionId[] }
    expect(leastPower(tied)).toBe('blue')
    expect(count(crisis(tied, 'f14-07').state, 'blue', 'Psionic')).toBe(2)
  })

  it('gives what the supply has, and nothing to full slots', () => {
    const short = onto(powers(roomy(act()), 5, 4, 0, 3), 'test:gone', 'Psionic', 3)
    expect(count(crisis(short).state, 'blue', 'Psionic')).toBe(2)
    expect(crisis(short).state.log).toContain(
      'Itinerant Empaths: a crisis for the player with the least Power. blue has 6 empty slots and gained 2 Psionic, all the supply had',
    )
    const full = having(powers(act(), 5, 4, 0, 3), 'blue', 'Fuel', 'Fuel')
    expect(crisis(full).state.log).toContain(
      'Itinerant Empaths: a crisis for the player with the least Power. blue has no empty slot and gained nothing',
    )
  })

  it('fills the slots of whoever secures it, and is discarded', () => {
    let state = row(act(), 1, 'f14-07')
    const agent = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Agent')!
    state = { ...state, figures: move(state.figures, agent, Location.court(1)) }
    const r = finished(run(state, { type: 'action/secure', faction: 'red', slot: 1, then: STOP }))
    expect(count(r.state, 'red', 'Psionic')).toBe(2)
    expect(locationOf(r.state.courtCards, 'f14-07')).toBe(CourtPile.discard())
    expect(r.state.log).toContain('Itinerant Empaths: red has 2 empty slots and gained 2 Psionic')
  })
})

describe("the Pacifist's Psionic Liaisons", () => {
  /** Blue's pip menu after Copying Administration, with these cards. */
  const copied = (...cards: string[]): RuleResult => {
    const state = cards.reduce((next, card) => guild(next, 'blue', card), row(roomy(act()), 1, 'bc01'))
    return run(
      {
        ...state,
        current: 'blue',
        lead: { faction: 'red', cardId: 'Administration-5', suit: 'Administration', strength: 5, pips: 3, zeroed: false },
        roundPlays: [
          { faction: 'red', cardId: 'Administration-5', kind: 'lead' },
          { faction: 'blue', cardId: 'Construction-2', kind: 'copy' },
        ],
      },
      { type: 'turn/pips', faction: 'blue', suit: 'Administration', done: 0, total: 1 },
    )
  }
  const influenced = (r: RuleResult): RuleResult => applyExternal(r, actions(r).find((a) => a.type === 'action/influence')!, registry)

  it("prints the Advocate's, and gains as it does on a Copy", () => {
    expect(rulesOf('f14-05')).toBe(PSIONIC_LIAISONS)
    const r = influenced(chose(copied('f14-05'), 'Influence'))
    expect([askedOf(r), labels(r)]).toEqual(['blue', ['Gain 1 Psionic', 'Gain nothing']])
    expect(count(arranged(chose(r, 'Gain 1 Psionic')).state, 'blue', 'Psionic')).toBe(1)
  })

  it('gains once for each to a player with both, and a Cancel gives the pip back', () => {
    const menu = copied(PSIONIC_LIAISONS, 'f14-05')
    const picking = chose(menu, 'Influence')
    expect(labels(chose(picking, 'Cancel'))).toEqual(labels(menu))
    const first = influenced(picking)
    const second = arranged(chose(first, 'Gain 1 Psionic'))
    expect(labels(second)).toEqual(['Gain 1 Psionic', 'Gain nothing'])
    const done = arranged(chose(second, 'Gain 1 Psionic'))
    expect(count(done.state, 'blue', 'Psionic')).toBe(2)
    expect(labels(done)).not.toContain('Gain 1 Psionic')
  })
})

describe("the Act II Resolution card's two sides", () => {
  const CARDS = ['f14-05', 'f14-06', 'f14-07']
  /**
   * Act II with yellow the Pacifist set up, a Witness of the four flipped, and the marker as given.
   */
  const ended = (completed: boolean): { before: GameState; state: GameState } => {
    const set = FATE_ACTS.pacifist[2]!.setUp({ ...table(), act: 2 }, 'yellow', STOP).state
    const before = withCampaignState(set, { objectives: { yellow: completed ? 0 : 3 } })
    return { before, state: resolveFate(before, 'yellow') }
  }

  it('completed, scraps the cards and turns each Witness on the map to a Psionic in the supply', () => {
    const { before, state } = ended(true)
    expect([witnessesOnMap(before), contentsOf(before.resources, WITNESS_PSIONIC).length]).toEqual([4, 4])
    expect([witnessesOnMap(state), contentsOf(state.resources, WITNESS_PSIONIC).length]).toEqual([0, 0])
    expect(supplied(state, 'Psionic')).toBe(supplied(before, 'Psionic') + 4)
    for (const id of CARDS) expect(locationOf(state.courtCards, id), id).toBe(COURT_SCRAP)
    // They keep the Well, which is lore.
    expect(state.lores['yellow']).toContain(WELL_OF_EMPATHY)
  })

  it('failed, puts the cards in the Court deck, and scraps each Witness with its Psionic', () => {
    const { before, state } = ended(false)
    expect(witnessesOnMap(state)).toBe(0)
    expect(supplied(state, 'Psionic')).toBe(supplied(before, 'Psionic'))
    for (const id of CARDS) expect(locationOf(state.courtCards, id), id).toBe(CourtPile.deck())
  })

  it('is only said, and changes nothing, in a game begun before version 56', () => {
    const { before } = ended(true)
    const state = resolveFate({ ...before, rulesVersion: 55 }, 'yellow')
    expect(witnessesOnMap(state)).toBe(4)
    expect(state.courtCards).toBe(before.courtCards)
  })
})
