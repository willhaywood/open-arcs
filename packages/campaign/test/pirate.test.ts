/**
 * The Pirate in Act II (Fate 12, `pirate.ts`), PR H1 of docs/26: the first fate whose setup gains
 * a Flagship. Its setup, which asks; the Pirate Hoard, which takes what the Pirate steals and is
 * raided, spent, counted and spared by Outrage; the Pirate Fleet's raid dice and the limit on the
 * raid that follows; the objective at a chapter's end; and what the Resolution card lists, which
 * `hoard-emptied.test.ts` applies.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  MATERIAL_CARTEL,
  PIRATE_FLEET,
  PIRATE_HOARD,
  RAIDER_EXOSUITS,
  RULES_VERSION,
  ResourceSlot,
  SILVER_TONGUES,
  advance as engineAdvance,
  applyExternal as engineApplyExternal,
  connectedSystems,
  contentsOf,
  countResource,
  gain,
  hasGuild,
  hasResource,
  isProtected,
  isResourceToken,
  move,
  openSlots,
  parseFigureId,
  parseResourceToken,
  place,
  preludeOffers,
  provokeOutrage,
  register,
  replayGame,
  slotsOf,
  spendable,
  startGame,
  supplyOf,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleRegistry, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BoardSlot,
  FATE,
  FATE_ACTS,
  HOARD,
  PIRATE_OBJECTIVE,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipSystem,
  gatesWithoutShips,
  hoardScore,
  hoardTokens,
  isBuilt,
  objectiveOf,
  resolutionOf,
  richerTypes,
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

/** A game through Act I's setup, each player taking the first building offered. */
function afterSetup(players = 4): RuleResult {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame({ ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!)
  }
  return r
}

/** A table in Act II with red the Pirate, before its setup: Act I's opening map, made Act II's. */
function table(players = 4): GameState {
  const { state } = afterSetup(players)
  return withCampaignState(
    { ...state, act: 2, chapter: 1, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'pirate' }, objectives: {} },
  )
}

/** The Pirate's setup, called as the act's setup calls it, and going on to a stop. */
const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult => FATE_ACTS.pirate[2]!.setUp(state, faction, STOP)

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
const labels = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => String(a['label'])) : [])
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')

const figures = (state: GameState, at: string, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, at).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })
const inSystem = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] =>
  figures(state, Location.system(s), color, piece)
const inSupply = (state: GameState, color: ColorId, piece: string): FigureId[] => figures(state, Location.reserve(color), color, piece)

/** Every piece in a system sent back to its own supply, fresh. A Flagship has none to go to, and stays. */
function emptied(state: GameState, s: SystemId): GameState {
  let next = state.figures
  const gone = contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece !== 'Flagship')
  for (const id of gone) next = move(next, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures: next, damaged: state.damaged.filter((id) => !gone.includes(id)) }
}

/** `n` of a color's pieces of a kind moved from its supply to a system. */
function sent(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let next = state.figures
  for (const id of inSupply(state, color, piece).slice(0, n)) next = move(next, id, Location.system(s))
  return { ...state, figures: next }
}

/** Every one of a player's ships taken off the map, back to their supply. */
function recalled(state: GameState, faction: FactionId): GameState {
  let next = state.figures
  for (const s of state.board.systems) for (const id of inSystem(state, s, faction, 'Ship')) next = move(next, id, Location.reserve(faction))
  return { ...state, figures: next }
}

const worn = (state: GameState, ...ids: readonly FigureId[]): GameState => ({ ...state, damaged: [...state.damaged, ...ids] })

/** Resources of a type given to a player's slots, from the supply. */
function given(state: GameState, faction: FactionId, r: Resource, n = 1): GameState {
  let resources = state.resources
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, faction), r).tracker
  return { ...state, resources }
}

/** Resources of a type put on the Hoard, from the supply. */
function hoarded(state: GameState, r: Resource, n = 1): GameState {
  let resources = state.resources.contents.has(HOARD) ? state.resources : register(state.resources, HOARD)
  for (const token of supplyOf(resources, r).slice(-n)) resources = move(resources, token, HOARD)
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

/** Every open slot of a player's filled with a resource. */
function filled(state: GameState, faction: FactionId, r: Resource = 'Material'): GameState {
  const open = openSlots(state.resources, slotsOf(state, faction)).length
  return given(state, faction, r, open)
}

/** Red as the Pirate with their setup done, the Flagship in the first system offered. */
function pirate(players = 4): GameState {
  let r = answered(setUp(table(players)), ofType('campaign/flagship-place'))
  while (!stopped(r)) r = answered(r, () => true)
  return r.state
}

describe("a rival's Cartel, after scoring", () => {
  /** Two Material on red's Hoard and one in their slots, and one with blue. Yellow has the Cartel. */
  const held = (rulesVersion: number): GameState => {
    const bare = { ...SEATS.reduce((s, f) => stripped(s, f), pirate()), rulesVersion, declared: [] }
    const state = given(given(hoarded(bare, 'Material', 2), 'red', 'Material'), 'blue', 'Material')
    const cartel = CourtPile.secured('yellow')
    const { courtCards } = state
    return { ...state, courtCards: courtCards.at.has('bc03') ? move(courtCards, 'bc03', cartel) : place(courtCards, ['bc03'], cartel) }
  }
  const scored = (state: GameState): GameState => advance(state, { type: 'ambition/score' }).state
  const material = (state: GameState): number[] => [
    hoardTokens(state, 'red').length,
    countResource(state.resources, slotsOf(state, 'red'), 'Material'),
    countResource(state.resources, slotsOf(state, 'blue'), 'Material'),
  ]

  it('takes what is on the Hoard with what is in the slots, as a card that holds resources has slots for them (FAQ)', () => {
    const state = held(RULES_VERSION)
    expect(material(state)).toEqual([2, 1, 1])
    const after = scored(state)
    expect(material(after)).toEqual([0, 0, 0])
    expect(after.log).toContain('red discarded 3 Material (Material Cartel)')
  })

  it('leaves the Hoard alone in a game begun under the rules before', () => {
    expect(material(scored(held(41)))).toEqual([2, 0, 0])
  })
})

describe('the Pirate is built for Act II', () => {
  it('has an entry for Act II and none for Act I, and a table to read', () => {
    expect(isBuilt('pirate', 2)).toBe(true)
    expect(isBuilt('pirate', 1)).toBe(false)
    expect(FATE.pirate.cards).toEqual([PIRATE_HOARD, PIRATE_FLEET])
    expect(FATE.pirate.objective).toBe('Grow Your Hoard of Resources')
  })
})

describe("the Pirate's setup", () => {
  it('starts the objective marker at 24, 21 or 18 by the number of players', () => {
    for (const players of [2, 3, 4]) {
      expect(objectiveOf(setUp(table(players)).state, 'red')).toBe(PIRATE_OBJECTIVE[players])
    }
    expect(PIRATE_OBJECTIVE).toEqual({ 2: 24, 3: 21, 4: 18 })
  })

  it('gains the Pirate Hoard and the Pirate Fleet, and asks where the Flagship goes', () => {
    const r = setUp(table())
    expect(r.state.lores.red).toContain(PIRATE_HOARD)
    expect(hasGuild(r.state, 'red', PIRATE_FLEET)).toBe(true)
    expect(r.state.resources.contents.has(HOARD)).toBe(true)
    expect(offered(r).every((t) => t === 'campaign/flagship-place')).toBe(true)
  })

  it('places a fresh starport on the Tractor Beam and one on the Defense Array, and nothing else', () => {
    const state = pirate()
    const pieces = boardPieces(state, 'red')
    expect(pieces.map((p) => [p.slot, p.row, parseFigureId(p.id).piece]).sort()).toEqual([
      ['defense', 'upgrade', 'Starport'],
      ['tractor', 'upgrade', 'Starport'],
    ])
    expect(pieces.every((p) => !state.damaged.includes(p.id))).toBe(true)
    expect(contentsOf(state.figures, BoardSlot.upgrade('red', 'tractor'))).toHaveLength(1)
  })

  it('places a fresh ship at the gate of each cluster without a Loyal ship, the Flagship counting', () => {
    // Red's ships all taken off the map: only the Flagship's cluster has a Loyal ship.
    const before = recalled(table(), 'red')
    let r = answered(setUp(before), ofType('campaign/flagship-place'))
    const at = flagshipSystem(r.state, 'red')!
    while (!stopped(r)) r = answered(r, () => true)
    const gates = before.board.systems.filter((s) => system(s).isGate && system(s).cluster !== system(at).cluster)
    for (const gate of gates) expect(inSystem(r.state, gate, 'red', 'Ship')).toHaveLength(1)
    expect(gates.every((g) => !r.state.damaged.some((id) => inSystem(r.state, g, 'red', 'Ship').includes(id)))).toBe(true)
    expect(gatesWithoutShips(r.state, 'red')).toEqual([])
    // Nothing at the Flagship's own cluster's gate, which it mans.
    const home = before.board.systems.find((s) => system(s).isGate && system(s).cluster === system(at).cluster)!
    expect(inSystem(r.state, home, 'red', 'Ship')).toHaveLength(inSystem(before, home, 'red', 'Ship').length)
  })

  it('places none where every cluster has a Loyal ship', () => {
    let state = table()
    for (const gate of state.board.systems.filter((s) => system(s).isGate)) state = sent(state, 'red', 'Ship', gate)
    const before = state.board.systems.reduce((n, s) => n + inSystem(state, s, 'red', 'Ship').length, 0)
    let r = answered(setUp(state), ofType('campaign/flagship-place'))
    while (!stopped(r)) r = answered(r, () => true)
    expect(r.state.board.systems.reduce((n, s) => n + inSystem(r.state, s, 'red', 'Ship').length, 0)).toBe(before)
    expect(r.state.log).toContain('red has a Loyal ship in every cluster and places none')
  })

  it('lets the Pirate choose the gates, one at a time, when the supply is short', () => {
    // No ship on the map and two in the supply, for five gates without one.
    let state = recalled(table(), 'red')
    let figures = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
    for (const id of inSupply(state, 'red', 'Ship').slice(2)) figures = move(figures, id, Location.scrap())
    state = { ...state, figures }
    let r = answered(setUp(state), ofType('campaign/flagship-place'))
    const gates = gatesWithoutShips(r.state, 'red')
    expect(gates).toHaveLength(5)
    expect(offered(r).every((t) => t === 'campaign/pirate-gate')).toBe(true)
    expect(r.continue.kind === 'ask' ? r.continue.actions.map((a) => a['system']) : []).toEqual(gates)
    const last = gates.at(-1)!
    r = answered(r, ofType('campaign/pirate-gate', (a) => a['system'] === last))
    expect(inSystem(r.state, last, 'red', 'Ship')).toHaveLength(1)
    expect(offered(r).every((t) => t === 'campaign/pirate-gate')).toBe(true)
    r = answered(r, ofType('campaign/pirate-gate'))
    expect(inSupply(r.state, 'red', 'Ship')).toEqual([])
    expect(stopped(r)).toBe(true)
  })
})

describe('the Pirate Hoard', () => {
  /** A table with red the Pirate, every slot of red's emptied. */
  const plain = (): GameState => stripped(pirate(), 'red')

  it('takes a stolen resource straight onto it when no slot is open', () => {
    const state = filled(plain(), 'red')
    const token = supplyOf(state.resources, 'Fuel').at(-1)!
    const r = state.hooks.stealInto!(state, 'red', token, STOP)!
    expect(hoardTokens(r.state, 'red')).toEqual([token])
    expect(r.state.log).toContain('red put the stolen Fuel on their Pirate Hoard')
    expect(r.continue).toEqual(C.then(STOP))
  })

  it('asks whether a stolen resource goes onto it when a slot is open, and keeps it in the slot if not', () => {
    const state = plain()
    const token = supplyOf(state.resources, 'Relic').at(-1)!
    const asked = state.hooks.stealInto!(state, 'red', token, STOP)!
    expect(labels(asked)).toEqual(['Put the Relic on your Pirate Hoard', 'Keep the Relic in your slots'])
    // While asked, it is in the slot.
    expect(slotsOf(asked.state, 'red')).toContain(asked.state.resources.at.get(token))
    const onto = answered(asked, (a) => a['into'] === 'hoard')
    expect(hoardTokens(onto.state, 'red')).toEqual([token])
    expect(countResource(onto.state.resources, slotsOf(onto.state, 'red'), 'Relic')).toBe(0)
    expect(stopped(onto)).toBe(true)
    const kept = answered(asked, (a) => a['into'] === 'slot')
    expect(hoardTokens(kept.state, 'red')).toEqual([])
    expect(countResource(kept.state.resources, slotsOf(kept.state, 'red'), 'Relic')).toBe(1)
  })

  it('takes no stolen resource of anyone but its holder, and no token that is no resource', () => {
    const state = plain()
    const token = supplyOf(state.resources, 'Fuel').at(-1)!
    expect(state.hooks.stealInto!(state, 'yellow', token, STOP)).toBeUndefined()
    expect(state.hooks.stealInto!(state, 'red', 'Golem#warrior', STOP)).toBeUndefined()
  })

  it('is raided at 2 keys a resource, a type at a time, and Keeper\'s Trust guards it as a slot', () => {
    const state = hoarded(hoarded(plain(), 'Fuel', 2), 'Relic')
    const raidable = state.hooks.alsoRaidable!(state, 'red')!
    expect(raidable.map((o) => [parseResourceToken(o.token).resource, o.keys]).sort()).toEqual([
      ['Fuel', 2],
      ['Relic', 2],
    ])
    expect(state.hooks.alsoRaidable!(state, 'yellow')).toBeUndefined()
  })

  it("is the holder's to spend, after the slots", () => {
    const spend = (state: GameState): RuleResult =>
      advance(
        { ...state, current: 'red' },
        { type: 'turn/prelude-spend', faction: 'red', resource: 'Fuel', action: 'Move', suit: 'Mobilization', pips: 1 },
      )
    const both = hoarded(given(plain(), 'red', 'Fuel'), 'Fuel')
    expect(spendable(both, 'red')).toEqual(['Fuel'])
    const fromSlot = spend(both).state
    expect(countResource(fromSlot.resources, slotsOf(fromSlot, 'red'), 'Fuel')).toBe(0)
    expect(hoardTokens(fromSlot, 'red')).toHaveLength(1)
    // With none in the slots, the Hoard's.
    const onlyHoard = hoarded(plain(), 'Fuel')
    expect(spendable(onlyHoard, 'red')).toEqual(['Fuel'])
    expect(preludeOffers(onlyHoard, 'red', 'Mobilization', 'Mobilization').length).toBeGreaterThan(0)
    expect(hoardTokens(spend(onlyHoard).state, 'red')).toEqual([])
  })

  it("counts toward its holder's ambitions and is had for Keeper's cards", () => {
    const state = hoarded(plain(), 'Weapon', 3)
    expect(state.hooks.alsoHolds!(state, 'red', 'Weapon')).toBe(3)
    expect(state.hooks.alsoHolds!(state, 'red', 'Fuel')).toBe(0)
    expect(hasResource(state, 'red', 'Weapon')).toBe(true)
  })

  it('is spared by Outrage', () => {
    const state = hoarded(given(plain(), 'red', 'Fuel'), 'Fuel', 2)
    const after = provokeOutrage(state, 'red', 'Fuel')
    expect(countResource(after.resources, slotsOf(after, 'red'), 'Fuel')).toBe(0)
    expect(hoardTokens(after, 'red')).toHaveLength(2)
  })
})

describe('the Pirate Fleet', () => {
  /** A planet with red's ships and yellow's, red the Pirate, and nothing else in it. */
  function field(red = 2, yellow = 2): { state: GameState; s: SystemId } {
    // Red's slots emptied, so a stolen resource may stay in one and the Hoard's question is asked.
    const base = stripped(pirate(), 'red')
    const at = flagshipSystem(base, 'red')!
    const s = base.board.systems.find((x) => !system(x).isGate && x !== at && connectedSystems(base.board, x).length > 0)!
    const state = sent(sent(emptied(base, s), 'red', 'Ship', s, red), 'yellow', 'Ship', s, yellow)
    return { state: { ...state, current: 'red' }, s }
  }

  /** The dice menu of red's battle with yellow in `s`. */
  function pools(state: GameState, s: SystemId): readonly Action[] {
    const r = advance(state, { type: 'battle/target', faction: 'red', system: s, enemy: 'yellow', then: STOP })
    return r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/roll') : []
  }
  const raidDice = (options: readonly Action[]): number => Math.max(0, ...options.map((a) => a['raid'] as number))

  it('is protected, a Weapon card', () => {
    expect(isProtected(PIRATE_FLEET)).toBe(true)
  })

  it('opens raid dice against a player with neither a building nor a Flagship there, on its terms', () => {
    const { state, s } = field()
    const options = pools(state, s)
    expect(raidDice(options)).toBe(2)
    expect(options.filter((a) => (a['raid'] as number) > 0).every((a) => a['limited'] === true)).toBe(true)
    expect(options.filter((a) => a['raid'] === 0).every((a) => a['limited'] === undefined)).toBe(true)
    // Without the card, none.
    const without = { ...state, courtCards: move(state.courtCards, PIRATE_FLEET, CourtPile.discard()) }
    expect(raidDice(pools(without, s))).toBe(0)
  })

  it('with Raider Exosuits held too, sets its terms on the dice: the two cards are not added', () => {
    const { state, s } = field()
    const suited = (st: GameState): GameState => ({ ...st, lores: { ...st.lores, red: [...(st.lores.red ?? []), RAIDER_EXOSUITS] } })
    // Exosuits alone: one raid die, and the raid after is the base rules'.
    const without = suited({ ...state, courtCards: move(state.courtCards, PIRATE_FLEET, CourtPile.discard()) })
    expect(raidDice(pools(without, s))).toBe(1)
    expect(pools(without, s).some((a) => a['limited'] === true)).toBe(false)
    // Both: the Fleet's dice, on its terms.
    const both = pools(suited(state), s)
    expect(raidDice(both)).toBe(2)
    expect(both.filter((a) => (a['raid'] as number) > 0).every((a) => a['limited'] === true)).toBe(true)
  })

  it('sets no terms against a defender with no building anywhere, whom the base rules open to raid dice', () => {
    const { state, s } = field()
    let figures = state.figures
    for (const t of state.board.systems) {
      for (const id of [...inSystem(state, t, 'yellow', 'City'), ...inSystem(state, t, 'yellow', 'Starport')]) {
        figures = move(figures, id, Location.reserve('yellow'))
      }
    }
    const options = pools({ ...state, figures }, s)
    expect(raidDice(options)).toBe(2)
    expect(options.some((a) => a['limited'] === true)).toBe(false)
  })

  it('is not needed, and sets no terms, where the defender has a building there', () => {
    const { state, s } = field()
    const options = pools(sent(state, 'yellow', 'City', s), s)
    expect(raidDice(options)).toBe(2)
    expect(options.some((a) => a['limited'] === true)).toBe(false)
  })

  /** Red's battle with yellow in `s`, rolled to show `faces`, every hit on ships taken first by a fresh one. */
  function rolledRaid(state: GameState, s: SystemId, faces: readonly ('S1' | 'R3')[], limited = true): RuleResult {
    const rolls = faces.map((f) => ({ die: f[0] === 'S' ? 'Skirmish' : 'Raid', face: Number(f[1]) }))
    const pool = {
      skirmish: rolls.filter((r) => r.die === 'Skirmish').length,
      assault: 0,
      raid: rolls.filter((r) => r.die === 'Raid').length,
      ...(limited ? { limited: true } : {}),
    }
    let r = advance(state, { type: 'battle/reroll', faction: 'red', system: s, enemy: 'yellow', pool, rolls, indices: [], then: STOP, used: [] })
    while (offered(r).includes('battle/hit') || offered(r).includes('battle/finish')) {
      r = answered(r, (a) => a.type === 'battle/hit' || a.type === 'battle/finish')
    }
    return r
  }

  it('limits that raid to resources, one for each damaged defending ship', () => {
    const { state: base, s } = field(2, 2)
    // Yellow with a resource in each slot, and a Guild card a raid could otherwise take.
    const state = { ...filled(stripped(base, 'yellow'), 'yellow', 'Relic'), courtCards: move(base.courtCards, 'bc13', CourtPile.secured('yellow')) }
    // One hit damages one of yellow's ships; three keys to spend.
    const r = rolledRaid(state, s, ['S1', 'R3', 'R3', 'R3'])
    const takes = r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/raid-take') : []
    expect(takes.length).toBeGreaterThan(0)
    expect(takes.every((a) => a['kind'] === 'resource')).toBe(true)
    // The cheapest, so keys are left over when the cap is reached.
    const first = answered(r, ofType('battle/raid-take', (a) => a['cost'] === 1))
    // The Hoard's question, then no more: one damaged ship, one resource.
    const on = answered(first, (a) => a['into'] === 'hoard')
    expect(hoardTokens(on.state, 'red')).toHaveLength(1)
    expect(offered(on)).not.toContain('battle/raid-take')
    expect(on.state.log).toContain('red may raid no more resources here')
  })

  it('takes nothing where no defending ship is damaged', () => {
    const { state: base, s } = field(2, 2)
    const state = filled(stripped(base, 'yellow'), 'yellow', 'Relic')
    const r = rolledRaid(state, s, ['R3', 'R3'])
    expect(offered(r)).not.toContain('battle/raid-take')
    expect(r.state.log).toContain('red may raid no more resources here')
  })

  it('counts every damaged defending ship, the ones damaged before this battle too', () => {
    const { state: base, s } = field(2, 3)
    const yellow = inSystem(base, s, 'yellow', 'Ship')
    const state = filled(stripped(worn(base, yellow[0]!, yellow[1]!), 'yellow'), 'yellow', 'Relic')
    let r = rolledRaid(state, s, ['R3', 'R3', 'R3'])
    for (let taken = 0; taken < 2; taken++) {
      r = answered(r, ofType('battle/raid-take', (a) => a['cost'] === 1))
      r = answered(r, (a) => a['into'] === 'hoard')
    }
    expect(hoardTokens(r.state, 'red')).toHaveLength(2)
    expect(offered(r)).not.toContain('battle/raid-take')
  })
})

describe("the Pirate's objective", () => {
  it('is 1 for each resource on the Hoard, and 2 for each type the Hoard holds more of than every rival', () => {
    let state = pirate()
    for (const f of state.factions) state = stripped(state, f)
    state = hoarded(hoarded(state, 'Fuel', 2), 'Relic')
    expect(richerTypes(state, 'red')).toEqual(['Fuel', 'Relic'])
    expect(hoardScore(state, 'red')).toEqual({ by: 3 + 4, why: '3 resources on their Pirate Hoard, and more Fuel and Relic on it than every rival' })
    // A rival with as many Fuel takes the Fuel's 2 away: more is strictly more.
    const matched = given(state, 'yellow', 'Fuel', 2)
    expect(richerTypes(matched, 'red')).toEqual(['Relic'])
    // The Pirate's own slots do not count on their side.
    const own = given(matched, 'red', 'Fuel', 2)
    expect(richerTypes(own, 'red')).toEqual(['Relic'])
  })

  it("counts a rival's resources on cards they hold as theirs", () => {
    let state = pirate()
    for (const f of state.factions) state = stripped(state, f)
    state = hoarded(state, 'Fuel', 2)
    expect(richerTypes(state, 'red')).toEqual(['Fuel'])
    const held = state.hooks.alsoHolds
    const carded: GameState = {
      ...state,
      hooks: { ...state.hooks, alsoHolds: (st, f, r) => (f === 'yellow' && r === 'Fuel' ? 2 : held?.(st, f, r)) },
    }
    expect(richerTypes(carded, 'red')).toEqual([])
  })

  it('counts nothing for an empty Hoard', () => {
    let state = pirate()
    state = stripped(state, 'red')
    expect(hoardScore(state, 'red')).toBeUndefined()
  })

  it('counts the ambition boxes as a rival at two players', () => {
    let state = pirate(2)
    for (const f of state.factions) state = stripped(state, f)
    const boxed = contentsOf(state.resources, ResourceSlot.ambitionBoxes()).map((id) => parseResourceToken(id).resource)
    expect(boxed.length).toBeGreaterThan(0)
    const kind = boxed[0]!
    const most = boxed.filter((r) => r === kind).length
    const level = hoarded(state, kind, most)
    expect(richerTypes(level, 'red')).not.toContain(kind)
    expect(richerTypes(hoarded(level, kind), 'red')).toContain(kind)
  })

  it('moves the marker at the end of a chapter', () => {
    let state = pirate()
    for (const f of state.factions) state = stripped(state, f)
    state = hoarded(state, 'Material', 2)
    const start = objectiveOf(state, 'red')!
    expect(FATE_ACTS.pirate[2]!.onChapterEnd!(state, 'red')).toEqual({
      by: 4,
      why: '2 resources on their Pirate Hoard, and more Material on it than every rival',
    })
    expect(start).toBe(PIRATE_OBJECTIVE[4])
  })
})

describe("the Pirate's Resolution", () => {
  it('records the Act III cards on both sides, and what becomes of the Hoard', () => {
    const state = pirate()
    const resolve = FATE_ACTS.pirate[2]!.resolve!
    expect(resolve(state, 'red', true).map((e) => e.kind)).toEqual(['gain', 'scrap', 'custom'])
    expect(resolve(state, 'red', false)).toEqual([
      {
        kind: 'to-court-deck',
        cards: [PIRATE_FLEET, 'f12-05', 'f12-06', 'f12-07'],
        named: 'Pirate Fleet, Pirate Smugglers, Call to Action and Silver-Tongues',
      },
      { kind: 'custom', text: 'return every resource on the Pirate Hoard to the supply', cards: [PIRATE_HOARD], apply: expect.any(Function) },
    ])
  })
})

describe('steals that reach the Hoard', () => {
  it('a raid of the Free States', () => {
    const base = stripped(pirate(), 'red')
    const s = base.board.systems.find((x) => !system(x).isGate && flagshipSystem(base, 'red') !== x)!
    let state = sent(sent(emptied(base, s), 'red', 'Ship', s, 1), 'free', 'City', s)
    state = filled({ ...state, current: 'red' }, 'red')
    const r = advance(state, {
      type: 'battle/raid-take',
      faction: 'red',
      ctx: { faction: 'red', system: s, enemy: 'free', keys: 1, freeRaid: true, self: 0, intercepted: 0, ships: 0, buildings: 0, razed: false, then: STOP },
      kind: 'resource',
      target: supplyOf(state.resources, 'Material').at(-1)!,
      cost: 1,
    })
    expect(hoardTokens(r.state, 'red')).toHaveLength(1)
    expect(r.state.log.some((l) => /put the stolen .* on their Pirate Hoard/.test(l))).toBe(true)
  })

  it('Silver-Tongues', () => {
    let state = stripped(pirate(), 'red')
    state = filled(given(stripped(state, 'yellow'), 'yellow', 'Psionic'), 'red')
    state = { ...state, courtCards: move(state.courtCards, SILVER_TONGUES, CourtPile.secured('red')), current: 'red' }
    const r = advance(state, {
      type: 'turn/prelude-guild',
      faction: 'red',
      suit: 'Aggression',
      pips: 1,
      ability: 'silver-tongues-resource',
      card: SILVER_TONGUES,
      rival: 'yellow',
      resource: 'Psionic',
    })
    expect(hoardTokens(r.state, 'red').map((t) => parseResourceToken(t).resource)).toEqual(['Psionic'])
    expect(countResource(r.state.resources, slotsOf(r.state, 'yellow'), 'Psionic')).toBe(0)
  })

  it('a Cartel, from version 63', () => {
    const stolen = (rulesVersion: number): Resource[] => {
      let state = stripped(pirate(), 'red')
      state = filled(given(stripped(state, 'yellow'), 'yellow', 'Material'), 'red', 'Fuel')
      state = { ...state, rulesVersion, courtCards: move(state.courtCards, MATERIAL_CARTEL, CourtPile.secured('red')), current: 'red' }
      const cartel = { ability: 'cartel', card: MATERIAL_CARTEL, rival: 'yellow', resource: 'Material' }
      const r = advance(state, { type: 'turn/prelude-guild', faction: 'red', suit: 'Aggression', pips: 1, ...cartel })
      expect(countResource(r.state.resources, slotsOf(r.state, 'yellow'), 'Material')).toBe(0)
      return hoardTokens(r.state, 'red').map((t) => parseResourceToken(t).resource)
    }
    expect([stolen(RULES_VERSION), stolen(62)]).toEqual([['Material'], []])
  })
})

describe('whole games with a Pirate', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /**
   * A player who answers at random, and leans on battles, raids and the Hoard. They never discard a
   * resource for no effect, which may empty the Hoard before the chapter's end can count it.
   */
  function raider(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type && a.type !== 'turn/prelude-discard')
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = of('campaign/summit-call')[0]
    if (call !== undefined) return of('action/skip')[0] ?? call
    // The Pirate, whenever it is one of the two Fate cards to choose between.
    const pirate = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'pirate')
    if (pirate !== undefined) return pirate
    const stash = of('campaign/pirate-stash')
    if (stash.length > 0) return random() < 0.75 ? stash.find((a) => a['into'] === 'hoard')! : any(stash)
    const take = of('battle/raid-take')
    if (take.length > 0 && random() < 0.9) return any(take)
    const battle = of('action/take').find((a) => a['action'] === 'Battle')
    if (battle !== undefined && random() < 0.5) return battle
    const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
    const real = choices.filter((a) => !ESCAPEY.test(a.type))
    return any(real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : ask.actions)
  }

  /** Mulberry32, so a failure here is the same failure next time. */
  function randomOf(seed: number): () => number {
    let x = Math.imul(seed, 0x9e3779b1) >>> 0
    return () => {
      x = (x + 0x6d2b79f5) >>> 0
      let t = Math.imul(x ^ (x >>> 15), 1 | x)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('two players play on into Act II; the Hoard holds only resources, the marker only moves down, and every save replays', () => {
    const seen = { pirates: 0, asked: 0, hoarded: 0, limited: 0, capped: 0, scored: 0 }
    const seats: readonly FactionId[] = ['red', 'yellow']
    for (let seed = 1; seed <= 32; seed++) {
      const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) })
      const o = { ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }
      const random = randomOf(seed)
      let r: RuleResult = startGame(o, registry)
      const tokens = [...r.state.resources.at.keys()].sort().join(',')
      let marker: number | undefined
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        if (r.continue.actions.some((a) => a.type === 'campaign/pirate-stash')) seen.asked += 1
        r = applyExternal(r, raider(r.continue, random))
        const { state } = r
        // Every resource token is somewhere, and only once.
        expect([...state.resources.at.keys()].sort().join(',')).toBe(tokens)
        if (state.act !== 2) continue
        const pirate = state.factions.find((f) => campaignState(state).fates[f] === 'pirate')
        if (pirate === undefined) continue
        const hoard = state.resources.contents.has(HOARD) ? contentsOf(state.resources, HOARD) : []
        expect(hoard.every(isResourceToken), `seed ${seed}`).toBe(true)
        if (hoard.length > 0) expect(hoardTokens(state, pirate)).toEqual(hoard)
        const at = objectiveOf(state, pirate)
        if (at !== undefined) {
          if (marker !== undefined) expect(at, `seed ${seed}`).toBeLessThanOrEqual(marker)
          marker = at
        }
      }
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(r.state.act).toBe(2)
      // With three fates built for two players, the Pirate is not always dealt.
      const pirate = r.state.factions.find((f) => campaignState(r.state).fates[f] === 'pirate')
      if (pirate !== undefined) {
        seen.pirates += 1
        expect(resolutionOf(r.state, pirate, 2)).toMatchObject({ act: 2, fate: 'pirate' })
      }
      for (const line of r.state.log) {
        if (/ put the stolen \w+ on their Pirate Hoard$/.test(line)) seen.hoarded += 1
        if (/ may raid no more resources here$/.test(line)) seen.capped += 1
        if (/ advanced their objective \d+ for \d+ resources? on their Pirate Hoard/.test(line)) seen.scored += 1
      }
      seen.limited += r.state.journal.filter((j) => j.includes('"limited":true')).length

      const again = replayGame(o, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    // What these games reached: the Hoard's question, steals onto it, the Fleet's raids and their
    // limit, and the chapter's end counting the Hoard.
    expect(seen.pirates).toBeGreaterThanOrEqual(24)
    expect(seen.asked).toBeGreaterThan(0)
    expect(seen.hoarded).toBeGreaterThan(0)
    expect(seen.limited).toBeGreaterThan(0)
    expect(seen.capped).toBeGreaterThan(0)
    expect(seen.scored).toBeGreaterThan(0)
  })
})
