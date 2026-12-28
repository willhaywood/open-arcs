/**
 * The Magnate kept for Act III (`economy.ts`), PR L11 of docs/30: the setup; the two grand
 * ambitions; the Monopoly scrapped after each scoring, with all that goes with it; both sides of
 * the Economy; and Prospectors and Extortion (`extortion.ts`), which the Act II Resolution card
 * carries here.
 */

import {
  CLOUD_CITIES,
  CourtPile,
  EXTORTION,
  GATE_STATIONS,
  GREEN_VAULT,
  Location,
  LIVING_STRUCTURES,
  MERCHANT_LEAGUE,
  PIRATE_HOARD,
  PROSPECTORS,
  ResourceSlot,
  UNHANDLED,
  WELL_OF_EMPATHY,
  advance,
  altsFor,
  applyExternal,
  contentsOf,
  countResource,
  courtCard,
  gateCityTypes,
  isProtected,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  resourcesHad,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CLOSED_AND_OPEN_ECONOMY,
  COURT_SCRAP,
  FATE,
  FATE_ACTS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  closedTo,
  economyOf,
  fatesForSeats,
  grandAmbitionsNow,
  hasTheMost,
  inPlay,
  isBuilt,
  lawInForce,
  monopoliesOf,
  monopolist,
  monopolyScrapped,
  mostOf,
  resolutionApplies,
  resourcesHeld,
  withCampaignState,
} from '../src/index.js'
import { TRUST } from '../src/edicts.js'
import { LEAGUE } from '../src/magnate.js'
import { WELL } from '../src/pacifist.js'
import { HOARD } from '../src/pirate.js'
import { resolveFate } from '../src/resolution.js'
import { readOn, rolled } from './read-on.js'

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
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const askedOf = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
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

/** Act III with yellow the Magnate kept, a Regent or not, before the setup. */
function table(regents: readonly FactionId[] = ['yellow', 'red'], fates: object = {}): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'magnate' }) })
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
    fates: { red: 'overlord', yellow: 'magnate', blue: 'guardian', white: 'judge', ...fates },
    objectives: {},
    regents: [...regents],
    firstRegent: undefined,
    council: 'decided',
    monopolies: {},
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.magnate[3]!.setUp(state, 'yellow', STOP)
const act = (regents?: readonly FactionId[], fates?: object): GameState => setUp(table(regents, fates)).state
const REGENT = ['yellow', 'red'] as const
const OUTLAW = ['red'] as const

const holds = (state: GameState, monopolies: Partial<Record<Resource, FactionId>>): GameState => withCampaignState(state, { monopolies })
const standing = (state: GameState, regents: readonly FactionId[], firstRegent?: FactionId): GameState =>
  withCampaignState(state, { regents: [...regents], firstRegent })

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
function agents(state: GameState, color: FactionId, slot: number, n = 1): GameState {
  let { figures } = state
  const ids = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Agent').slice(0, n)
  for (const id of ids) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const planet = (state: GameState, r: Resource, nth = 0): SystemId =>
  state.board.systems.filter((s) => !systemInfo(s).isGate && systemInfo(s).resource === r)[nth]!
const captives = (state: GameState, f: FactionId): number => contentsOf(state.figures, Location.captives(f)).length

const menu = (state: GameState, f: FactionId, action: string): RuleResult =>
  run({ ...state, current: f }, { type: 'action/take', faction: f, action, then: STOP })
/** The systems a player is offered a Tax in. */
const taxes = (state: GameState, f: FactionId): SystemId[] =>
  actions(menu(state, f, 'Tax')).filter((a) => a.type === 'action/tax-city').map((a) => a['system'] as SystemId)
/** A Tax made there, with the resource boards passed over. */
function taxed(state: GameState, f: FactionId, s: SystemId): GameState {
  const r = menu(state, f, 'Tax')
  let next = applyExternal(r, actions(r).find((a) => a.type === 'action/tax-city' && a['system'] === s)!, registry)
  while (labels(next).includes('Done')) next = chose(next, 'Done')
  return next.state
}

const declared = (state: GameState, ambition: Ambition): GameState => ({
  ...state,
  declared: [...state.declared, { ambition, marker: { high: 5, low: 3 }, round: 1 }],
})
const score = (state: GameState): RuleResult => run(state, { type: 'ambition/score' })

describe('the Magnate kept for Act III', () => {
  it('is built from version 55, with an objective and a law to read', () => {
    expect([54, 55].map((v) => isBuilt('magnate', 3, v))).toEqual([false, true])
    expect([54, 55].map((v) => resolutionApplies('magnate', 2, v))).toEqual([false, true])
    expect(FATE.magnate.last).toEqual({
      objective: 'Escape the Reach, Content with Your Riches',
      cards: [],
      laws: [{ id: CLOSED_AND_OPEN_ECONOMY, name: 'Closed & Open Economy' }],
    })
    expect(FATE.magnate.kept?.gained?.map(({ id, name }) => [id, name])).toEqual([[PROSPECTORS, 'Prospectors']])
    expect(FATE.magnate.kept?.toCourt?.slice(5).map(({ id, name }) => [id, name])).toEqual([[EXTORTION, 'Extortion'], ['f03-24', 'Extortion']])
  })

  it('sets up with the law, on the side their standing gives, and no objective marker', () => {
    for (const [regents, side, line] of [
      [REGENT, 'closed', 'yellow is a Regent, so Closed Economy is in force'],
      [OUTLAW, 'open', 'yellow is an Outlaw, so Open Economy is in force'],
    ] as const) {
      const before = table(regents)
      expect(economyOf(before)).toBeUndefined()
      const { state, continue: next } = setUp(before)
      expect(next).toEqual({ kind: 'then', action: STOP })
      expect([lawInForce(state, CLOSED_AND_OPEN_ECONOMY), economyOf(state)]).toEqual([true, side])
      expect(campaignState(state).objectives['yellow']).toBeUndefined()
      expect(said(before, state)).toEqual([
        'yellow is the Magnate: Escape the Reach, Content with Your Riches',
        'Closed & Open Economy was added to the rules booklet',
        line,
      ])
    }
  })

  it('is fulfilled by one Monopoly, and by two', () => {
    const now = (monopolies: Partial<Record<Resource, FactionId>>): unknown[] =>
      grandAmbitionsNow(holds(act(), monopolies), 'yellow')!.map(({ met, why }) => [met, why])
    expect(now({ Fuel: 'red' })).toEqual([[false, 'no Monopoly'], [false, 'no Monopoly']])
    expect(now({ Fuel: 'yellow' })).toEqual([[true, 'the Fuel Monopoly'], [false, 'the Fuel Monopoly']])
    expect(now({ Fuel: 'yellow', Relic: 'yellow', Weapon: 'red' })).toEqual([
      [true, 'the Fuel and Relic Monopolies'],
      [true, 'the Fuel and Relic Monopolies'],
    ])
  })
})

describe('the Monopoly scrapped after a scoring', () => {
  it('goes after the grand ambitions are paid, with every resource of its type the Magnate has', () => {
    // Fuel in two slots, on Merchant League and in the supply, and one of red's.
    let before = guild(holds(roomy(act()), { Fuel: 'yellow' }), 'yellow', MERCHANT_LEAGUE)
    before = onto(having(having(before, 'yellow', 'Fuel', 'Fuel', 'Relic'), 'red', 'Fuel'), LEAGUE, 'Fuel')
    before = onto(before, LEAGUE, 'Weapon')
    expect(inPlay(before, 'Fuel')).toBe(5)
    const r = score(before)
    const { state } = r
    // One Monopoly is no choice, so the chapter has ended.
    expect(state.chapter).toBe(3)
    expect(state.power['yellow']).toBe(3)
    expect([monopolyScrapped(state, 'Fuel'), monopolist(state, 'Fuel'), locationOf(state.courtCards, 'f03-14')]).toEqual([true, undefined, COURT_SCRAP])
    expect(state.log).toContain(
      'yellow scrapped the Fuel Monopoly and 4 Fuel, out of the game: 2 from their slots, 1 from the Merchant League and 1 from the Fuel Monopoly',
    )
    // Red's is left, and is all there is. Yellow's others stay where they were.
    expect([inPlay(state, 'Fuel'), supplied(state, 'Fuel'), resourcesHad(state, 'red', 'Fuel')]).toEqual([1, 0, 1])
    expect(resourcesHad(state, 'yellow', 'Fuel')).toBe(0)
    expect([resourcesHad(state, 'yellow', 'Relic'), contentsOf(state.resources, LEAGUE)].flat()).toHaveLength(2)
  })

  it('is asked of a Magnate with more than one, and each says how much goes with it', () => {
    const before = having(holds(act(), { Fuel: 'yellow', Relic: 'yellow', Weapon: 'blue' }), 'yellow', 'Relic', 'Relic')
    const r = score(before)
    expect([askedOf(r), r.state.chapter, r.state.power['yellow']]).toEqual(['yellow', 2, 8])
    expect(labels(r)).toEqual(['Scrap the Fuel Monopoly, and the 5 Fuel you have', 'Scrap the Relic Monopoly, and the 5 Relic you have'])
    const { state } = chose(r, 'Scrap the Relic Monopoly, and the 5 Relic you have')
    expect(state.chapter).toBe(3)
    expect(monopoliesOf(state, 'yellow')).toEqual(['Fuel'])
    expect([inPlay(state, 'Relic'), inPlay(state, 'Fuel'), inPlay(state, 'Weapon')]).toEqual([0, 5, 5])
    expect(monopolist(state, 'Weapon')).toBe('blue')
  })

  it('scraps nothing with no Monopoly', () => {
    const before = having(holds(act(), { Fuel: 'red' }), 'yellow', 'Fuel', 'Relic')
    const { state } = score(before)
    expect([state.chapter, state.power['yellow']]).toEqual([3, 0])
    expect(state.log).toContain('yellow has no Monopoly to scrap')
    expect([inPlay(state, 'Fuel'), inPlay(state, 'Relic'), monopolist(state, 'Fuel')]).toEqual([5, 5, 'red'])
  })

  it('takes what is on the Trust, the Pirate Hoard, the Well of Empathy and in Green Vault', () => {
    const wells = onto(lore(holds(act(), { Psionic: 'yellow' }), 'yellow', WELL_OF_EMPATHY), WELL, 'Psionic', 2)
    const trust = onto(standing(wells, REGENT, 'yellow'), TRUST, 'Psionic')
    expect(resourcesHeld(trust, 'yellow', 'Psionic').map(({ tokens, place: at }) => [at, tokens.length])).toEqual([
      ['the Imperial Trust', 1],
      ['the Well of Empathy', 2],
      ['the Psionic Monopoly', 2],
    ])
    expect(inPlay(score(trust).state, 'Psionic')).toBe(0)
    // A Rival who is First Regent keeps what is on the Trust.
    expect(inPlay(score(standing(trust, ['red', 'yellow'], 'red')).state, 'Psionic')).toBe(1)

    const hoard = onto(lore(holds(act(), { Fuel: 'yellow' }), 'yellow', PIRATE_HOARD), HOARD, 'Fuel', 2)
    expect(inPlay(score(hoard).state, 'Fuel')).toBe(0)
    const vault = onto(lore(holds(act(), { Fuel: 'yellow' }), 'yellow', GREEN_VAULT), Location.captives('yellow'), 'Fuel', 2)
    expect(resourcesHad(vault, 'yellow', 'Fuel')).toBe(5)
    expect(inPlay(score(vault).state, 'Fuel')).toBe(0)
  })

  it('takes a resource from a slot no city has opened', () => {
    const before = onto(holds(act(), { Fuel: 'yellow' }), ResourceSlot.citySlot('yellow', 5), 'Fuel')
    expect(inPlay(score(before).state, 'Fuel')).toBe(0)
  })

  it('leaves a type nobody can have the Monopoly of again, whose resources go back to a supply for all', () => {
    const after = score(having(holds(act(), { Fuel: 'yellow' }), 'red', 'Fuel', 'Fuel')).state
    expect(inPlay(after, 'Fuel')).toBe(2)
    expect(hasTheMost(after, 'Fuel')).toBe('red')
    const edict = run(after, { type: 'campaign/monopolies', then: STOP })
    expect(monopolist(edict.state, 'Fuel')).toBeUndefined()
    expect(said(after, edict.state)).toEqual(['Gain Monopolies: no Monopoly changed hands'])
    // The total falls: 2 of Relic's 5 is no more than half, but it is of 3.
    const relics = score(having(having(holds(act(), { Relic: 'yellow' }), 'red', 'Relic', 'Relic'), 'blue', 'Relic')).state
    expect([inPlay(relics, 'Relic'), hasTheMost(relics, 'Relic')]).toEqual([3, 'red'])
    // One spent is anyone's to gain.
    const fuel = contentsOf(after.resources, ResourceSlot.citySlot('red', 0))[0]!
    const spent = { ...after, resources: move(after.resources, fuel, ResourceSlot.supply('Fuel')) }
    const s = planet(spent, 'Fuel')
    expect(count(taxed(put(put(spent, 'blue', 'City', s), 'blue', 'Ship', s), 'blue', s), 'blue', 'Fuel')).toBe(1)
  })

  it('is made at the last chapter too', () => {
    const { state } = score({ ...holds(act(), { Fuel: 'yellow' }), chapter: 4 })
    expect(monopolyScrapped(state, 'Fuel')).toBe(true)
    expect(state.power['yellow']).toBe(5)
  })

  it('refuses a Monopoly they do not have', () => {
    expect(() => run(holds(act(), { Fuel: 'red' }), { type: 'campaign/scrap-monopoly', faction: 'yellow', resource: 'Fuel', then: STOP })).toThrow(
      /does not have the Fuel Monopoly/,
    )
  })

  it("comes in turn order with the Redeemer's scrap, with no resource board opened between", () => {
    const both = (order: readonly FactionId[]): GameState => {
      const set = act(REGENT, { red: 'redeemer' })
      const redeemed = FATE_ACTS.redeemer[3]!.setUp({ ...set, initiativeOrder: SEATS }, 'red', STOP).state
      let state = having(having(holds(redeemed, { Fuel: 'yellow', Weapon: 'yellow' }), 'red', 'Relic', 'Relic'), 'yellow', 'Fuel')
      state = declared(state, 'Keeper')
      return { ...state, initiativeOrder: order }
    }
    const first = score(both(SEATS))
    expect([askedOf(first), actions(first)[0]!.type]).toEqual(['red', 'campaign/redeemer-scrap'])
    let r = first
    while (actions(r)[0]!.type === 'campaign/redeemer-scrap') r = applyExternal(r, actions(r)[0]!, registry)
    expect([askedOf(r), actions(r)[0]!.type, r.state.chapter]).toEqual(['yellow', 'campaign/scrap-monopoly', 2])
    expect(chose(r, String(labels(r)[0])).state.chapter).toBe(3)

    const other = score(both(['yellow', 'red', 'blue', 'white']))
    expect([askedOf(other), actions(other)[0]!.type]).toEqual(['yellow', 'campaign/scrap-monopoly'])
    const then = chose(other, String(labels(other)[0]))
    expect([askedOf(then), actions(then)[0]!.type, then.state.chapter]).toEqual(['red', 'campaign/redeemer-scrap', 2])

    // With one Monopoly it is no question, and the Redeemer is asked at once.
    const one = holds(both(['yellow', 'red', 'blue', 'white']), { Fuel: 'yellow' })
    const straight = score(one)
    expect(monopolyScrapped(straight.state, 'Fuel')).toBe(true)
    expect(actions(straight)[0]!.type).toBe('campaign/redeemer-scrap')
  })
})

describe('Closed Economy, while the Magnate is a Regent', () => {
  /** Red a Regent with a city on a Fuel and on a Relic planet, each with a fresh Imperial ship. */
  function ruled(regents: readonly FactionId[] = REGENT): { state: GameState; fuel: SystemId; relic: SystemId } {
    let state = act(regents)
    const [fuel, relic] = [planet(state, 'Fuel'), planet(state, 'Relic')]
    for (const s of [fuel, relic]) state = put(put(state, 'red', 'City', s), 'empire', 'Ship', s)
    return { state, fuel, relic }
  }

  it("keeps a Regent from their own cities where the Empire controls, without the Monopoly of the type", () => {
    const { state, fuel, relic } = ruled()
    expect(taxes(state, 'red')).toEqual([])
    expect(closedTo(state, 'red', fuel)).toEqual(['Fuel'])
    expect(taxes(holds(state, { Fuel: 'red', Relic: 'yellow' }), 'red')).toEqual([fuel])
    expect(taxes(holds(state, { Fuel: 'red', Relic: 'red' }), 'red')).toEqual(expect.arrayContaining([fuel, relic]))
    // Nor does commanding the ships there, on their own turn, change who controls it.
    expect(closedTo({ ...state, current: 'red' }, 'red', fuel)).toEqual(['Fuel'])
  })

  it('binds no Outlaw, nor the Magnate, and nobody where the Empire does not control', () => {
    const { state, fuel, relic } = ruled()
    expect(taxes(standing(state, ['yellow']), 'red')).toEqual(expect.arrayContaining([fuel, relic]))
    const mine = put(state, 'yellow', 'City', planet(state, 'Material'))
    expect(taxes(put(mine, 'empire', 'Ship', planet(state, 'Material')), 'yellow')).toContain(planet(state, 'Material'))
    const free = planet(state, 'Fuel', 1)
    expect(taxes(put(state, 'red', 'City', free), 'red')).toEqual([free])
  })

  it("keeps a Regent from a Rival's city there too", () => {
    let { state } = ruled()
    const s = planet(state, 'Material')
    state = put(put(put(state, 'blue', 'City', s), 'empire', 'Ship', s), 'red', 'Ship', s)
    // Red commands the Imperial ship on their turn, and so rules the system.
    expect(taxes(state, 'red')).toEqual([])
    expect(taxes(holds(state, { Material: 'red' }), 'red')).toEqual([s])
  })

  it('reads a city at a gate by any of its types, and one with none by no Monopoly', () => {
    let { state } = ruled()
    const fuel = planet(state, 'Fuel')
    const gate = `${systemInfo(fuel).cluster}-Gate` as SystemId
    state = lore(put(put(state, 'red', 'City', gate), 'empire', 'Ship', gate), 'red', GATE_STATIONS)
    expect(gateCityTypes(state, gate)).toContain('Fuel')
    expect(taxes(state, 'red')).toEqual([])
    expect(taxes(holds(state, { Fuel: 'red' }), 'red')).toContain(gate)
    expect(closedTo(lore(holds(state, { Fuel: 'red' }), 'red'), 'red', gate)).toEqual([])
  })

  it('gives way at once as the Magnate leaves the Empire, and comes back as they return', () => {
    const { state, fuel } = ruled()
    expect(taxes(standing(state, ['red']), 'red')).toContain(fuel)
    expect(taxes(standing(standing(state, ['red']), REGENT), 'red')).toEqual([])
  })

  it('is not matched by a scrapped Monopoly', () => {
    const { state, fuel } = ruled()
    const { state: after } = score(holds(state, { Fuel: 'yellow' }))
    expect(closedTo(after, 'red', fuel)).toEqual(['Fuel'])
    expect(closedTo(act(OUTLAW), 'red', fuel)).toBeUndefined()
  })
})

describe('Open Economy, while the Magnate is an Outlaw', () => {
  /** Blue and yellow each with a city, and a Free city, all in systems yellow rules. */
  function open(regents: readonly FactionId[] = OUTLAW): { state: GameState; own: SystemId; rival: SystemId; free: SystemId } {
    let state = act(regents)
    const [own, rival, free] = [planet(state, 'Fuel'), planet(state, 'Relic'), planet(state, 'Psionic')]
    state = put(put(put(state, 'yellow', 'City', own), 'blue', 'City', rival), 'free', 'City', free)
    for (const s of [own, rival, free]) state = put(state, 'yellow', 'Ship', s)
    return { state, own, rival, free }
  }

  it('has the Magnate tax any city again, a Rival losing an agent each time', () => {
    const { state, own, rival, free } = open()
    const all = [own, rival, free]
    expect(taxes(state, 'yellow')).toEqual(expect.arrayContaining(all))
    const once = all.reduce((s, at) => taxed(s, 'yellow', at), state)
    expect(once.taxedThisTurn).toHaveLength(3)
    expect(captives(once, 'yellow')).toBe(1)
    expect(taxes(once, 'yellow')).toEqual(expect.arrayContaining(all))
    expect(captives(taxed(once, 'yellow', rival), 'yellow')).toBe(2)
  })

  it('has every other player tax only their own again', () => {
    let { state, rival } = open()
    const theirs = planet(state, 'Material')
    state = put(put(state, 'red', 'City', theirs), 'blue', 'Ship', theirs)
    state = put(state, 'blue', 'Ship', rival, 2)
    expect(taxes(state, 'blue')).toEqual(expect.arrayContaining([rival, theirs]))
    const once = taxed(taxed(state, 'blue', theirs), 'blue', rival)
    expect(taxes(once, 'blue')).toEqual([rival])
  })

  it('lets Living Structures tax a city again', () => {
    const { state, own } = open()
    const nurture = (s: GameState): boolean => altsFor({ ...s, current: 'yellow' }, 'yellow', 'Build').some((a) => a.id === 'nurture')
    const once = taxed(lore(state, 'yellow', LIVING_STRUCTURES), 'yellow', own)
    expect([nurture(once), nurture(standing(once, REGENT))]).toEqual([true, false])
  })

  it('stands on the taxes already made as the side turns, and is over at once', () => {
    const { state, own, rival } = open()
    const once = taxed(taxed(state, 'yellow', own), 'yellow', rival)
    expect(taxes(standing(once, REGENT), 'yellow')).not.toContain(own)
    expect(taxes(standing(once, REGENT), 'yellow')).not.toContain(rival)
    // And the other way: a city taxed under Closed Economy may be taxed again under Open.
    expect(taxes(standing(standing(once, REGENT), OUTLAW), 'yellow')).toEqual(expect.arrayContaining([own, rival]))
  })

  it('is not there without the law', () => {
    const { state, own } = open()
    const plain = withCampaignState(state, { laws: [] })
    expect(taxes(taxed(plain, 'yellow', own), 'yellow')).not.toContain(own)
  })
})

describe('Prospectors', () => {
  const cities = (state: GameState, f: FactionId): SystemId[] =>
    actions(menu(state, f, 'Build')).filter((a) => a.type === 'action/build' && a['piece'] === 'City' && a['cloud'] !== true).map((a) => a['system'] as SystemId)
  const all = (state: GameState, f: FactionId): Action[] => actions(menu(state, f, 'Build')).filter((a) => a.type === 'action/build')
  const planets = (state: GameState): SystemId[] => state.board.systems.filter((s) => !systemInfo(s).isGate)

  it('is a protected Material Guild card', () => {
    expect(courtCard(PROSPECTORS)).toMatchObject({ name: 'Prospectors', kind: 'guild', suit: 'Material' })
    expect(isProtected(PROSPECTORS)).toBe(true)
  })

  it('builds a city, and nothing else, on every planet whose Monopoly its holder has not', () => {
    const state = act()
    expect(all(state, 'yellow')).toEqual([])
    const open = guild(state, 'yellow', PROSPECTORS)
    expect(cities(open, 'yellow').sort()).toEqual([...planets(state)].sort())
    expect(all(open, 'yellow').every((a) => a['piece'] === 'City')).toBe(true)
    const some = holds(open, { Fuel: 'yellow', Relic: 'red' })
    expect(cities(some, 'yellow').sort()).toEqual(planets(state).filter((s) => systemInfo(s).resource !== 'Fuel').sort())
    expect(all(open, 'blue')).toEqual([])
  })

  it('needs an empty slot, and builds damaged where a Rival controls', () => {
    const base = guild(act(), 'yellow', PROSPECTORS)
    const full = planets(base).find((s) => systemInfo(s).buildingSlots === 1)!
    const s = planets(base).find((p) => p !== full)!
    const state = put(put(base, 'red', 'City', full), 'red', 'Ship', s)
    expect(cities(state, 'yellow')).not.toContain(full)
    const built = chose(menu(state, 'yellow', 'Build'), `Build City in ${s}`).state
    const city = contentsOf(built.figures, Location.system(s)).find((id) => id.startsWith('yellow/City/'))!
    expect(built.damaged).toContain(city)
  })

  it('opens a planet with full slots to Cloud Cities', () => {
    const base = having(lore(guild(act(), 'yellow', PROSPECTORS), 'yellow', CLOUD_CITIES), 'yellow', 'Fuel')
    const cloud = (state: GameState): unknown[] => all(state, 'yellow').filter((a) => a['cloud'] === true).map((a) => a['system'])
    const fuel = planets(base).filter((s) => systemInfo(s).resource === 'Fuel')
    expect(cloud(base).sort()).toEqual([...fuel].sort())
    expect(cloud(holds(base, { Fuel: 'yellow' }))).toEqual([])
  })
})

describe('Extortion', () => {
  const crisis = (state: GameState): RuleResult =>
    readOn(run(rolled(row(state, 1, EXTORTION)), { type: 'campaign/court-crises', slots: [1], then: STOP }), registry)
  const secure = (state: GameState, card = EXTORTION): RuleResult =>
    run({ ...agents(row(state, 1, card), 'red', 1), current: 'red' }, { type: 'action/secure', faction: 'red', slot: 1, then: STOP })

  it('is two cards, one the printing of the other, each with a Crisis', () => {
    expect([EXTORTION, 'f03-24'].map((id) => [courtCard(id).name, courtCard(id).kind])).toEqual(Array(2).fill(['Extortion', 'vox']))
  })

  it('has whoever has the most of each type discard 1, ties and all, and is discarded', () => {
    let before = having(having(roomy(act()), 'red', 'Fuel', 'Fuel', 'Relic'), 'yellow', 'Fuel', 'Relic')
    before = having(before, 'blue', 'Weapon')
    const { state } = crisis(before)
    expect([count(state, 'red', 'Fuel'), count(state, 'yellow', 'Fuel')]).toEqual([1, 1])
    expect([count(state, 'red', 'Relic'), count(state, 'yellow', 'Relic'), count(state, 'blue', 'Weapon')]).toEqual([0, 0, 0])
    expect([supplied(state, 'Relic'), supplied(state, 'Weapon'), supplied(state, 'Fuel')]).toEqual([5, 5, 3])
    expect(locationOf(state.courtCards, EXTORTION)).toBe(CourtPile.discard())
    expect(state.log).toEqual(
      expect.arrayContaining([
        'Extortion: a crisis',
        'Extortion: red has the most Fuel, and red discarded 1',
        'Extortion: red and yellow are tied for the most Relic, and red and yellow discarded 1',
        'Extortion: blue has the most Weapon, and blue discarded 1',
      ]),
    )
  })

  it("counts a Monopoly's supply and frozen resources, and discards only what can be spent", () => {
    // Yellow has the most Fuel by the Monopoly, with none of it to discard. So red keeps theirs.
    const monopoly = having(holds(act(), { Fuel: 'yellow' }), 'red', 'Fuel', 'Fuel')
    expect(mostOf(monopoly, 'Fuel')).toEqual(['yellow'])
    const { state } = crisis(monopoly)
    expect([count(state, 'red', 'Fuel'), supplied(state, 'Fuel')]).toEqual([2, 3])
    expect(state.log).toContain('Extortion: yellow has the most Fuel, and yellow has none that can be discarded')
    // One on the Well of Empathy can be spent, so it can go.
    const well = onto(lore(act(), 'yellow', WELL_OF_EMPATHY), WELL, 'Psionic', 2)
    expect(contentsOf(crisis(well).state.resources, WELL)).toHaveLength(1)
  })

  it('takes nothing where nobody has a resource', () => {
    expect(crisis(act()).state.log).toContain('Extortion: no player has a resource')
  })

  it('steals 1 resource from a Rival as it is secured, by type and place, and is discarded', () => {
    let before = having(having(roomy(act()), 'yellow', 'Fuel', 'Fuel', 'Relic'), 'blue', 'Weapon')
    before = onto(guild(before, 'yellow', MERCHANT_LEAGUE), LEAGUE, 'Material')
    const r = secure(before, 'f03-24')
    expect([askedOf(r), labels(r)]).toEqual([
      'red',
      ['Steal Fuel from yellow', 'Steal Relic from yellow', "Steal Material from yellow's Merchant League", 'Steal Weapon from blue'],
    ])
    let taken = chose(r, "Steal Material from yellow's Merchant League")
    while (labels(taken).includes('Done')) taken = chose(taken, 'Done')
    expect([stopped(taken), count(taken.state, 'red', 'Material'), contentsOf(taken.state.resources, LEAGUE)]).toEqual([true, 1, []])
    expect(locationOf(taken.state.courtCards, 'f03-24')).toBe(CourtPile.discard())
    expect(taken.state.log).toContain("Extortion: red stole Material from yellow's Merchant League")
  })

  it("takes the only one there is without a question, and leaves a Monopoly's supply", () => {
    const only = secure(having(holds(act(), { Fuel: 'yellow' }), 'blue', 'Relic'))
    expect(only.state.log).toContain('Extortion: red stole Relic from blue')
    expect(count(only.state, 'red', 'Relic')).toBe(1)
    const none = secure(holds(act(), { Fuel: 'yellow' }))
    expect(stopped(none)).toBe(true)
    expect(none.state.log).toContain('Extortion: no Rival has a resource to steal')
    expect(locationOf(none.state.courtCards, EXTORTION)).toBe(CourtPile.discard())
  })

  it('has a thief with full slots make room', () => {
    const full = having(having(act(), 'red', 'Fuel', 'Fuel'), 'yellow', 'Relic')
    const r = secure(full)
    expect([askedOf(r), actions(r)[0]!.type]).toEqual(['red', 'resources/arrange-move'])
    expect(locationOf(r.state.resources, supplyOf(act().resources, 'Relic')[0]!)).toBe(ResourceSlot.overflow('red'))
  })
})

describe("the Act II Resolution card's two sides", () => {
  const CARTELS = ['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11']
  const ended = (completed: boolean, monopolies: Partial<Record<Resource, FactionId>>): GameState => {
    const base = holds({ ...table(), act: 2 }, monopolies)
    return resolveFate(withCampaignState(base, { objectives: { yellow: completed ? 0 : 3 } }), 'yellow')
  }

  it('completed, gives Prospectors and scraps the Cartels and the Extortions', () => {
    const state = ended(true, { Fuel: 'yellow' })
    expect(securedCards(state, 'yellow')).toContain(PROSPECTORS)
    for (const id of [...CARTELS, EXTORTION, 'f03-24']) expect(locationOf(state.courtCards, id), id).toBe(COURT_SCRAP)
    expect(monopolyScrapped(state, 'Relic')).toBe(false)
  })

  it('failed, scraps the Monopolies nobody has for their Cartels, and puts the Extortions in the Court deck', () => {
    const state = ended(false, { Fuel: 'yellow', Weapon: 'red' })
    expect((['Material', 'Fuel', 'Relic', 'Psionic', 'Weapon'] as const).filter((r) => monopolyScrapped(state, r))).toEqual(['Material', 'Relic', 'Psionic'])
    const at = (id: string): unknown => locationOf(state.courtCards, id)
    for (const id of CARTELS) {
      const kept = ['Fuel', 'Weapon'].includes(courtCard(id).suit!)
      expect(at(id), id).toBe(kept ? COURT_SCRAP : CourtPile.deck())
    }
    expect([at(EXTORTION), at('f03-24'), at(PROSPECTORS)]).toEqual([CourtPile.deck(), CourtPile.deck(), COURT_SCRAP])
    // A scrapped one is out of Gain Monopolies' reach, and the others are not.
    const next = having(having(roomy(state), 'blue', 'Relic', 'Relic', 'Relic'), 'red', 'Fuel', 'Fuel', 'Fuel')
    const edict = run(next, { type: 'campaign/monopolies', then: STOP }).state
    expect([monopolist(edict, 'Relic'), monopolist(edict, 'Fuel')]).toEqual([undefined, 'red'])
  })
})
