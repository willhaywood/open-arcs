/**
 * The Peacekeeper kept for Act III, PR L13 of docs/30: the setup and the two grand ambitions
 * (`peaceful-reach.ts`); the Weapon that harm in a cluster at Peace costs, at every harm
 * (`ceasefires.ts`); Empire Balks at Peace and Peace Dividends; Broker Peace in a Summit
 * (`summit.ts`); and Arms Interest, which the Act II Resolution card carries here.
 */

import {
  ARMS_INTEREST,
  ARSENAL_KEEPERS,
  BLIGHT_REAPERS,
  CourtPile,
  FREEDOM_FIGHTERS,
  Location,
  OATH_OF_PEACE,
  PIRATE_HOARD,
  PLANET_HAMMER,
  PREDICTIVE_SENSORS,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  battleTargetsAt,
  contentsOf,
  countResource,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  rulesOf,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CEASEFIRES,
  EMPIRE_BALKS_AT_PEACE,
  FATE,
  FATE_ACTS,
  Favors,
  PEACE_ACCORDS,
  PEACE_DIVIDENDS,
  brokerable,
  campaignOptions,
  campaignRegistry,
  campaignState,
  dividendsFor,
  fatesForSeats,
  favorsOf,
  grandAmbitionsNow,
  isBuilt,
  lawInForce,
  peaceAt,
  peaceful,
  resolutionApplies,
  revoltAt,
  warring,
  weaponsToSpend,
  withCampaignState,
} from '../src/index.js'
import { warriorSystems } from '../src/caretaker.js'
import { TRUST } from '../src/edicts.js'
import { ARSENAL } from '../src/peacekeeper.js'
import { HOARD } from '../src/pirate.js'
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
const types = (r: RuleResult): string[] => [...new Set(actions(r).map((a) => a.type))]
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

/** Act III with yellow the Peacekeeper kept, before the setup. Nobody is a regent. */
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
    fates: { red: 'overlord', yellow: 'peacekeeper', blue: 'guardian', white: 'judge', ...fates },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    policy: 'peace',
    council: 'decided',
    laws: [],
    edicts: [],
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.peacekeeper[3]!.setUp(state, 'yellow', STOP)
/** Set up, with these clusters at Peace and the rest at War. */
const act = (...calm: number[]): GameState => withCampaignState(setUp(table()).state, { peaceful: calm })

function onto(state: GameState, to: string, r: Resource, n = 1): GameState {
  let resources = state.resources.contents.has(to) ? state.resources : register(state.resources, to)
  for (const id of supplyOf(resources, r).slice(0, n)) resources = move(resources, id, to)
  return { ...state, resources }
}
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
    for (const id of contentsOf(figures, Location.reserve(f)).slice(0, 99)) {
      if (parseFigureId(id).piece === 'City') figures = move(figures, id, 'test:built')
    }
  }
  return { ...state, figures }
}
const count = (state: GameState, f: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, f), r)

function guild(state: GameState, f: FactionId, card: string): GameState {
  const { courtCards } = state
  const to = CourtPile.secured(f)
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, to) : place(courtCards, [card], to) }
}
const lore = (state: GameState, f: FactionId, ...cards: string[]): GameState => ({ ...state, lores: { ...state.lores, [f]: cards } })
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const at = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })
const hurt = (state: GameState, s: SystemId, color: ColorId, piece?: string): GameState => ({
  ...state,
  damaged: [...state.damaged, ...at(state, s, color, piece)],
})
const systemsIn = (cluster: number): SystemId[] => table0.board.systems.filter((s) => systemInfo(s).cluster === cluster)
const table0 = table()
const gateOf = (cluster: number): SystemId => systemsIn(cluster).find((s) => systemInfo(s).isGate)!
const planetsOf = (cluster: number): SystemId[] => systemsIn(cluster).filter((s) => !systemInfo(s).isGate)
const favors = (state: GameState, holder: FactionId, of: FactionId, n = 1): GameState => {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve(of)).filter((x) => parseFigureId(x).piece === 'Agent').slice(0, n)) {
    figures = move(figures, id, Favors(holder))
  }
  return { ...state, figures }
}
const empire = (state: GameState, firstRegent: FactionId, ...others: FactionId[]): GameState =>
  withCampaignState(state, { regents: [firstRegent, ...others], firstRegent })

const SPEND = 'Spend 1 Weapon'
const ENDED = (f: string, c: number, r = '1 Weapon'): string => `${f} spent ${r} to end the Ceasefire in cluster ${c}, which turned to War`

describe('the Peacekeeper kept for Act III', () => {
  it('is built from version 57, with an objective, a law, two edicts and a Summit card to read', () => {
    expect(isBuilt('peacekeeper', 3)).toBe(true)
    expect([isBuilt('peacekeeper', 3, 56), resolutionApplies('peacekeeper', 2, 56)]).toEqual([false, false])
    expect(resolutionApplies('peacekeeper', 2)).toBe(true)
    expect(FATE.peacekeeper.last).toEqual({
      objective: 'A Peaceful Reach',
      cards: [],
      laws: [{ id: CEASEFIRES, name: 'Ceasefires' }],
      edicts: [
        { id: EMPIRE_BALKS_AT_PEACE, name: 'Empire Balks at Peace' },
        { id: PEACE_DIVIDENDS, name: 'Peace Dividends' },
      ],
      summits: [{ id: PEACE_ACCORDS, name: 'Peace Accords' }],
    })
    expect(FATE.peacekeeper.toCourt?.map(({ id, name }) => [id, name])).toEqual([
      ['f15-05', 'Arms Interest'],
      ['f15-06', 'Arms Interest'],
    ])
  })

  it('sets a cluster at Peace where the Peacekeeper controls a system, and adds its four cards', () => {
    const map = put(put(put(table(), 'yellow', 'Ship', gateOf(2)), 'yellow', 'Ship', planetsOf(5)[0]!), 'red', 'Ship', gateOf(1))
    const { state, continue: next } = setUp(map)
    expect(next).toEqual({ kind: 'then', action: STOP })
    expect([peaceful(state), warring(state)]).toEqual([[2, 5], [1, 3, 4, 6]])
    expect([lawInForce(state, CEASEFIRES), lawInForce(state, PEACE_ACCORDS)]).toEqual([true, true])
    expect(campaignState(state).edicts).toEqual([EMPIRE_BALKS_AT_PEACE, PEACE_DIVIDENDS])
    expect(campaignState(state).objectives).toEqual({})
    expect(said(map, state)).toEqual([
      'yellow is the Peacekeeper: A Peaceful Reach',
      'Ceasefires: clusters 2 and 5 at Peace, as yellow controls a system there',
      'Ceasefires: clusters 1, 3, 4 and 6 at War',
      'Ceasefires, Empire Balks at Peace, Peace Dividends and Peace Accords were added to the rules booklet',
    ])
    // The map changing after that turns nothing.
    expect(peaceful(cleared(state))).toEqual([2, 5])
    expect([peaceAt(state, gateOf(2)), peaceAt(state, gateOf(1))]).toEqual([2, undefined])
  })

  it("counts the Empire's systems for a Peacekeeper who is First Regent, and for no other Regent", () => {
    const map = put(put(table(), 'empire', 'Ship', gateOf(3)), 'yellow', 'Ship', gateOf(3), 2)
    expect(peaceful(setUp(empire(map, 'yellow')).state)).toEqual([3])
    expect(peaceful(setUp(empire(map, 'red', 'yellow')).state)).toEqual([])
  })

  it('empties the Warlord box of Weapons with two players, and not with more', () => {
    const boxed = onto(table(), ResourceSlot.ambitionBoxes(), 'Weapon', 2)
    const inBox = (state: GameState): number => contentsOf(state.resources, ResourceSlot.ambitionBoxes()).length
    expect(inBox(setUp(boxed).state)).toBe(2)
    expect(inBox(setUp({ ...boxed, factions: ['red', 'yellow'] }).state)).toBe(0)
  })

  it('has two grand ambitions: 2 or more clusters at Peace, and 5 or more', () => {
    const met = (state: GameState): boolean[] => grandAmbitionsNow(state, 'yellow')!.map((t) => t.met)
    expect([met(act()), met(act(1)), met(act(1, 4)), met(act(1, 2, 3, 4)), met(act(1, 2, 3, 4, 5))]).toEqual([
      [false, false],
      [false, false],
      [true, false],
      [true, false],
      [true, true],
    ])
    expect(grandAmbitionsNow(act(1, 4), 'yellow')![0]!.why).toBe('clusters 1 and 4 at Peace')
  })
})

describe('Ceasefires, in a battle', () => {
  const HERE = planetsOf(2)[0]!
  /** Red and a rival at a planet of cluster 2, which is at Peace. */
  const facing = (color: ColorId = 'blue', ...kinds: Resource[]): GameState =>
    having(put(put(roomy(act(2)), 'red', 'Ship', HERE, 2), color, 'Ship', HERE), 'red', ...kinds)
  const battle = (state: GameState, faction: FactionId = 'red'): RuleResult =>
    run(state, { type: 'battle/system', faction, system: HERE, then: STOP })

  it('keeps a player with no Weapon from harming a Rival, the Empire or the Free States', () => {
    const state = put(facing(), 'empire', 'Ship', HERE)
    const free = put(state, 'free', 'City', HERE)
    expect(battleTargetsAt(free, HERE, 'red')).toEqual([])
    const armed = having(free, 'red', 'Weapon')
    expect([...battleTargetsAt(armed, HERE, 'red')].sort()).toEqual(['blue', 'empire', 'free'])
    // At War it is as it was.
    expect([...battleTargetsAt(withCampaignState(free, { peaceful: [] }), HERE, 'red')].sort()).toEqual(['blue', 'empire', 'free'])
  })

  it('and spares Blight, which costs nothing to battle', () => {
    const state = put(facing(), 'blights', 'Blight', HERE)
    expect(battleTargetsAt(state, HERE, 'red')).toEqual(['blights'])
    expect(types(battle(state))).not.toContain('campaign/end-ceasefire')
    // Nor is one asked for beside a Weapon, where the Blight is what they choose.
    const armed = battle(having(state, 'red', 'Weapon'))
    const blight = applyExternal(armed, actions(armed).find((a) => a['enemy'] === 'blights')!, registry)
    expect(types(blight)).toContain('battle/roll')
    expect([count(blight.state, 'red', 'Weapon'), peaceful(blight.state)]).toEqual([1, [2]])
  })

  it('costs a Weapon, asked for before the dice, and the cluster turns to War', () => {
    const state = facing('blue', 'Weapon', 'Weapon', 'Fuel')
    const r = battle(state)
    expect([askedOf(r), labels(r)]).toEqual(['red', [SPEND, 'Cancel']])
    expect(prompt(r)).toBe(`Cluster 2 is at Peace. To do harm at ${HERE}, spend 1 Weapon, and the cluster turns to War`)
    const paid = chose(r, SPEND)
    expect(types(paid)).toContain('battle/roll')
    expect([count(paid.state, 'red', 'Weapon'), peaceful(paid.state)]).toEqual([1, []])
    expect(said(state, paid.state)).toEqual([ENDED('red', 2)])
    // Once at War, harm there costs nothing more.
    const again = battle(paid.state)
    expect(types(again)).toContain('battle/roll')
    expect(count(again.state, 'red', 'Weapon')).toBe(1)
  })

  it('is asked once the defender is chosen, where there is a choice of them', () => {
    const state = put(facing('blue', 'Weapon'), 'white', 'Ship', HERE)
    const r = battle(state)
    expect(labels(r)).toEqual(['Attack blue', 'Attack white', 'Cancel'])
    const white = chose(r, 'Attack white')
    expect(labels(white)).toEqual([SPEND, 'Cancel'])
    const paid = chose(white, SPEND)
    expect(actions(paid).find((a) => a.type === 'battle/roll')?.['enemy']).toBe('white')
  })

  it('gives the pip back on Cancel before the Weapon is spent, and not after', () => {
    const cancelable = { ...STOP, cancelable: true }
    const state = facing('blue', 'Weapon')
    const r = run(state, { type: 'battle/system', faction: 'red', system: HERE, then: cancelable })
    expect(actions(r).at(-1)!.type).toBe('action/back')
    const paid = chose(r, SPEND)
    const cancel = actions(paid).find((a) => a['label'] === 'Cancel')!
    expect(cancel.type).toBe('battle/cancel')
    const after = applyExternal(paid, cancel, registry)
    expect([stopped(after), count(after.state, 'red', 'Weapon'), peaceful(after.state)]).toEqual([true, 0, []])
  })

  it("asks before the defender's Predictive Sensors", () => {
    const beside = put(facing('blue', 'Weapon'), 'blue', 'Ship', gateOf(2), 2)
    const r = battle(lore(beside, 'blue', PREDICTIVE_SENSORS))
    expect([askedOf(r), labels(r)]).toEqual(['red', [SPEND, 'Cancel']])
    expect(askedOf(chose(r, SPEND))).toBe('blue')
  })

  it('is asked of the Peacekeeper too, and of a Regent who chose which ships attack', () => {
    const mine = having(put(put(roomy(act(2)), 'yellow', 'Ship', HERE), 'red', 'Ship', HERE), 'yellow', 'Weapon')
    expect(labels(battle(mine, 'yellow'))).toEqual([SPEND, 'Cancel'])
    const regent = put(empire(facing('blue', 'Weapon'), 'red'), 'empire', 'Ship', HERE)
    const alone = chose(battle(regent), 'Attack blue alone')
    expect(labels(alone)).toEqual([SPEND, 'Cancel'])
    const paid = chose(alone, SPEND)
    expect(campaignState(paid.state).regentAttack?.alone).toBe(true)
  })

  it('says nothing before the law, or in an older game', () => {
    const lawless = withCampaignState(facing(), { laws: [], peaceful: undefined })
    expect(peaceful(lawless)).toBeUndefined()
    expect(battleTargetsAt(lawless, HERE, 'red')).toEqual(['blue'])
    expect(types(battle(lawless))).toContain('battle/roll')
  })
})

describe('the Weapon it costs', () => {
  const HERE = planetsOf(2)[0]!
  const facing = (): GameState => put(put(roomy(act(2)), 'red', 'Ship', HERE, 2), 'blue', 'Ship', HERE)
  const battle = (state: GameState): RuleResult => run(state, { type: 'battle/system', faction: 'red', system: HERE, then: STOP })

  it('is one to spend: not a frozen one, on Arsenal Keepers or in the Imperial Trust', () => {
    const keepers = onto(guild(facing(), 'red', ARSENAL_KEEPERS), ARSENAL, 'Weapon', 2)
    expect([weaponsToSpend(keepers, 'red'), battleTargetsAt(keepers, HERE, 'red')]).toEqual([[], []])
    const trust = empire(onto(facing(), TRUST, 'Weapon'), 'red')
    expect([weaponsToSpend(trust, 'red'), battleTargetsAt(trust, HERE, 'red')]).toEqual([[], []])
  })

  it('is spent from the Pirate Hoard too, which is their holder’s to spend', () => {
    const state = onto(lore(facing(), 'red', PIRATE_HOARD), HOARD, 'Weapon')
    expect(weaponsToSpend(state, 'red')).toEqual(['Weapon'])
    expect(contentsOf(chose(battle(state), SPEND).state.resources, HOARD)).toEqual([])
  })

  it('may be spent with Weapon Outrage', () => {
    const state = having({ ...facing(), outraged: { red: ['Weapon'] } }, 'red', 'Weapon')
    expect(labels(battle(state))).toEqual([SPEND, 'Cancel'])
  })

  it.each(['bc15', 'f06-07'])('may be any resource with Loyal Marines (%s)', (marines) => {
    const state = having(guild(facing(), 'red', marines), 'red', 'Relic', 'Weapon', 'Fuel')
    const r = battle(state)
    expect(labels(r)).toEqual([SPEND, 'Spend 1 Fuel as a Weapon (Loyal Marines)', 'Spend 1 Relic as a Weapon (Loyal Marines)', 'Cancel'])
    const paid = chose(r, 'Spend 1 Relic as a Weapon (Loyal Marines)').state
    expect(['Relic', 'Weapon', 'Fuel'].map((k) => count(paid, 'red', k as Resource))).toEqual([0, 1, 1])
    expect(said(state, paid)).toEqual([ENDED('red', 2, '1 Relic as a Weapon (Loyal Marines)')])
    // Another suit's Loyal card does not.
    expect(weaponsToSpend(having(guild(facing(), 'red', 'bc07'), 'red', 'Fuel'), 'red')).toEqual([])
  })

  it('is besides one spent in the Prelude to battle with a card', () => {
    // One Weapon: spent for the action, there is none left for the Ceasefire.
    const one = having(facing(), 'red', 'Weapon')
    const spent = { ...one, resources: cleared(one).resources }
    expect([battleTargetsAt(one, HERE, 'red'), battleTargetsAt(spent, HERE, 'red')]).toEqual([['blue'], []])
  })
})

describe('Ceasefires, for harm outside a battle', () => {
  const HERE = planetsOf(2)[0]!
  const base = (): GameState => having(roomy(act(2)), 'red', 'Weapon')

  it('asks for Galactic Rifles by the cluster fired into', () => {
    const from = planetsOf(1)[0]!
    const guns = (state: GameState, to: SystemId): RuleResult =>
      run(state, { type: 'rifles/roll', faction: 'red', from, at: to, enemy: 'blue', then: STOP })
    const state = put(put(put(base(), 'red', 'Ship', from), 'blue', 'Ship', HERE), 'blue', 'Ship', from)
    const r = guns(state, HERE)
    expect(labels(r)).toEqual([SPEND, 'Cancel'])
    const { state: after } = finished(chose(r, SPEND))
    expect(peaceful(after)).toEqual([])
    expect(after.log.some((l) => l.startsWith('red fired rifles'))).toBe(true)
    expect(peaceful(finished(guns(state, from)).state)).toEqual([2])
  })

  it('asks for a Martyr, and Cancel leaves everything as it was', () => {
    const state = put(put(base(), 'red', 'Ship', HERE), 'blue', 'Ship', HERE)
    const martyr = { type: 'action/martyr', faction: 'red', system: HERE, martyr: at(state, HERE, 'red')[0]!, victim: at(state, HERE, 'blue')[0]!, then: STOP }
    const r = run(state, martyr)
    expect(labels(r)).toEqual([SPEND, 'Cancel'])
    const { state: after } = chose(r, SPEND)
    expect([at(after, HERE, 'blue'), peaceful(after), count(after, 'red', 'Weapon')]).toEqual([[], [], 0])
    const { state: back } = chose(r, 'Cancel')
    expect([at(back, HERE, 'blue').length, peaceful(back), count(back, 'red', 'Weapon')]).toEqual([1, [2], 1])
  })

  it("asks for a Warrior Golem, but not where only the player's own ships are damaged", () => {
    const golem = (state: GameState): RuleResult => run(state, { type: 'campaign/golem-warrior', faction: 'red', system: HERE, then: STOP })
    const mine = hurt(put(base(), 'red', 'Ship', HERE), HERE, 'red')
    expect(stopped(golem(mine))).toBe(true)
    expect(peaceful(golem(mine).state)).toEqual([2])
    const both = hurt(put(mine, 'blue', 'Ship', HERE), HERE, 'blue')
    const r = golem(both)
    expect(labels(r)).toEqual([SPEND, 'Cancel'])
    expect(at(chose(r, SPEND).state, HERE, 'blue')).toEqual([])
    // With no Weapon it is not a system the Golem may strike.
    const bare = { ...both, resources: cleared(both).resources }
    expect([warriorSystems(both, 'red'), warriorSystems(bare, 'red')]).toEqual([[HERE], []])
  })

  it('asks for Incite Revolt, though that ignores the Truce', () => {
    const placed = put(put(guild(base(), 'red', FREEDOM_FIGHTERS), 'free', 'City', HERE), 'blue', 'Ship', HERE)
    const state = hurt(placed, HERE, 'blue')
    const r = run(state, { type: 'campaign/revolt', faction: 'red', system: HERE, then: STOP })
    expect(labels(r)).toEqual([SPEND, 'Cancel'])
    expect(at(chose(r, SPEND).state, HERE, 'blue')).toEqual([])
    expect(revoltAt({ ...state, resources: cleared(state).resources }, 'red', HERE)).toBeUndefined()
  })

  it('asks nothing for a Harvest, which harms Blight', () => {
    const placed = put(put(guild(roomy(act(2)), 'red', BLIGHT_REAPERS), 'red', 'Ship', HERE), 'blights', 'Blight', HERE)
    const after = finished(run(hurt(placed, HERE, 'blights'), { type: 'campaign/reap', faction: 'red', system: HERE, then: STOP })).state
    expect([at(after, HERE, 'blights'), peaceful(after)]).toEqual([[], [2]])
  })

  describe('by Break World', () => {
    const armed = (state: GameState): GameState =>
      withCampaignState(lore(put(state, 'red', 'Ship', HERE, 3), 'red', PLANET_HAMMER), { hammer: { token: HERE, repaired: [] } as never })
    const menu = (state: GameState): RuleResult => run(state, { type: 'action/take', faction: 'red', action: 'Battle', then: STOP })
    const breaks = (r: RuleResult): Action | undefined => actions(r).find((a) => a.type === 'action/guild-alt' && a['alt'] === 'break')

    it("asks as the action is taken, before the rivals' battles", () => {
      const state = armed(put(put(base(), 'blue', 'Starport', HERE), 'blue', 'Ship', HERE))
      const r = menu(state)
      const asked = applyExternal(r, breaks(r)!, registry)
      expect([askedOf(asked), labels(asked)]).toEqual(['red', [SPEND, 'Cancel']])
      const paid = chose(asked, SPEND)
      expect([askedOf(paid), peaceful(paid.state)]).toEqual(['blue', []])
      expect(said(state, paid.state)[0]).toBe(ENDED('red', 2))
      // And is not on offer without a Weapon.
      expect(breaks(menu({ ...state, resources: cleared(state).resources }))).toBeUndefined()
    })

    it('asks nothing where no building there is a rival’s, and then a rival pays to battle', () => {
      const state = armed(having(put(roomy(act(2)), 'blue', 'Ship', HERE), 'blue', 'Weapon'))
      const r = menu(state)
      const rivals = applyExternal(r, breaks(r)!, registry)
      expect(askedOf(rivals)).toBe('blue')
      const asked = applyExternal(rivals, actions(rivals).find((a) => a.type === 'battle/target')!, registry)
      expect([askedOf(asked), labels(asked)]).toEqual(['blue', [SPEND, 'Cancel']])
      expect(peaceful(chose(asked, SPEND).state)).toEqual([])
      // A rival with no Weapon is not asked, and the planet breaks.
      const bare = menu({ ...state, resources: cleared(state).resources })
      const broken = applyExternal(bare, breaks(bare)!, registry)
      expect(broken.state.log.some((l) => l.includes(`breaks ${HERE}`))).toBe(true)
      expect(peaceful(broken.state)).toEqual([2])
    })
  })
})

describe('Empire Balks at Peace', () => {
  const balks = (state: GameState): RuleResult => run(state, { type: 'campaign/empire-balks', then: STOP })
  /**
   * Clusters 1 to 3 at Peace, the Empire controlling 2 systems of the first and 1 of the second.
   */
  const war = (state = act(1, 2, 3)): GameState => {
    const ships = [gateOf(1), planetsOf(1)[0]!, gateOf(2), gateOf(4), planetsOf(4)[0]!].reduce((next, s) => put(next, 'empire', 'Ship', s), state)
    return withCampaignState(empire(ships, 'red'), { policy: 'war' })
  }

  it('lets the First Regent turn one cluster to War where the Empire controls 2 systems, or none', () => {
    const r = balks(war())
    expect([askedOf(r), labels(r)]).toEqual(['red', ['Turn cluster 1 to War', 'Leave them at Peace']])
    expect(actions(r)[0]!['cluster']).toBe(1)
    const turned = chose(r, 'Turn cluster 1 to War')
    expect([stopped(turned), peaceful(turned.state)]).toEqual([true, [2, 3]])
    const left = chose(r, 'Leave them at Peace')
    expect([stopped(left), peaceful(left.state)]).toEqual([true, [1, 2, 3]])
  })

  it.each([
    ['the Imperial Policy is not War', (s: GameState) => withCampaignState(s, { policy: 'escalation' })],
    ['the Peacekeeper is no Outlaw', (s: GameState) => empire(s, 'red', 'yellow')],
    ['there is no First Regent', (s: GameState) => withCampaignState(s, { regents: [], firstRegent: undefined })],
    ['the Empire controls 2 systems in no cluster at Peace', (s: GameState) => withCampaignState(s, { peaceful: [2, 3] })],
  ])('does nothing where %s', (why, change) => {
    const state = change(war())
    const r = balks(state)
    expect([stopped(r), said(state, r.state)]).toEqual([true, [`Empire Balks at Peace: ${why}, so nothing happens`]])
  })

  it('refuses a cluster it does not reach', () => {
    expect(() => run(war(), { type: 'campaign/balk', faction: 'red', cluster: 2, then: STOP })).toThrow(/cannot turn cluster 2/)
    expect(() => run(war(), { type: 'campaign/balk', faction: 'blue', cluster: 1, then: STOP })).toThrow(/blue cannot/)
  })
})

describe('Peace Dividends', () => {
  const pays = (state: GameState): GameState => run(state, { type: 'campaign/peace-dividends', then: STOP }).state
  const power = (state: GameState): number[] => SEATS.map((f) => state.power[f] ?? 0)

  it('gives 2 Power for each system controlled in a cluster at Peace, gates too', () => {
    let state = put(put(put(act(1, 4), 'yellow', 'Ship', gateOf(1)), 'yellow', 'Ship', planetsOf(4)[0]!), 'yellow', 'Ship', gateOf(2))
    state = put(put(state, 'blue', 'Ship', planetsOf(1)[0]!), 'blue', 'Starport', planetsOf(1)[1]!)
    expect(dividendsFor(state, 'yellow')).toHaveLength(2)
    const after = pays(state)
    expect(power(after)).toEqual([0, 4, 2, 0])
    expect(said(state, after)).toEqual([
      'Peace Dividends: yellow gained 4 Power for 2 systems in clusters at Peace',
      'Peace Dividends: blue gained 2 Power for 1 system in clusters at Peace',
    ])
    expect(said(act(), pays(act()))).toEqual(['Peace Dividends: no player controls a system in a cluster at Peace that pays them'])
  })

  it("gives the First Regent the Empire's only under a Policy of Peace, and no other Regent any", () => {
    const map = put(put(put(act(1), 'empire', 'Ship', gateOf(1)), 'blue', 'Ship', gateOf(1), 2), 'red', 'Ship', planetsOf(1)[0]!)
    const under = (policy: 'peace' | 'escalation' | 'war'): number[] => power(pays(withCampaignState(empire(map, 'red', 'blue'), { policy })))
    expect([under('peace'), under('escalation'), under('war')]).toEqual([
      [4, 0, 0, 0],
      [2, 0, 0, 0],
      [2, 0, 0, 0],
    ])
  })

  it('come as Edicts 34 and 35, only while they are in force', () => {
    const state = put(act(1), 'yellow', 'Ship', gateOf(1))
    const edicts = (s: GameState): readonly string[] => {
      let r = run(s, { type: 'campaign/edicts', then: STOP })
      for (let i = 0; i < 40 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
      return said(s, r.state).filter((l) => /^(Empire Balks|Peace Dividends)/.test(l))
    }
    expect(edicts(state)).toEqual([
      'Empire Balks at Peace: the Imperial Policy is not War, so nothing happens',
      'Peace Dividends: yellow gained 2 Power for 1 system in clusters at Peace',
    ])
    expect(edicts(withCampaignState(state, { edicts: [] }))).toEqual([])
  })
})

describe('Broker Peace, in a Summit', () => {
  const called = (state: GameState, caller: FactionId = 'red'): RuleResult => run(state, { type: 'campaign/summit-call', faction: caller, then: STOP })
  const floor = (state: GameState, by: FactionId = 'red'): RuleResult => chose(called(state, by), 'Open the Negotiations')
  /**
   * Red and blue with a system each of cluster 3, and white with one of cluster 5 beside a second.
   */
  const map = (): GameState => {
    const three = put(put(act(1), 'red', 'Ship', planetsOf(3)[0]!), 'blue', 'Ship', gateOf(3))
    return put(put(three, 'white', 'Ship', planetsOf(5)[0]!), 'white', 'Ship', gateOf(5))
  }
  const ALONE = 'Broker Peace in cluster 5'
  const WITH = (c: number): string => `Broker Peace in cluster ${c}, with the consent of others`

  it('is open to whoever has the floor, for a cluster at War whose players control 2 of its systems', () => {
    expect(brokerable(map())).toEqual([3, 5])
    expect(labels(floor(map())).filter((l) => l.startsWith('Broker'))).toEqual([WITH(3), WITH(5)])
    expect(labels(floor(map(), 'white')).filter((l) => l.startsWith('Broker'))).toEqual([WITH(3), ALONE])
    expect(brokerable(withCampaignState(map(), { laws: [CEASEFIRES] }))).toEqual([])
    // It is no Call to Order action.
    expect(labels(called(map())).some((l) => /Peace/.test(l))).toBe(false)
  })

  it('needs nobody of a player who controls 2 systems there, and the floor moves on', () => {
    const r = chose(floor(map(), 'white'), ALONE)
    expect([askedOf(r), peaceful(r.state)]).toEqual(['red', [1, 5]])
    expect(r.state.log).toContain('white brokered Peace in cluster 5')
    expect(campaignState(r.state).summit?.quiet).toBe(0)
  })

  it("needs a Rival's consent where theirs makes up the 2, asked for", () => {
    const r = chose(floor(map()), WITH(3))
    expect([askedOf(r), labels(r)]).toEqual(['red', ['Ask blue for their consent', 'Back']])
    // Back, with nobody asked, leaves the floor where it was.
    expect(askedOf(chose(r, 'Back'))).toBe('red')
    const asked = chose(r, 'Ask blue for their consent')
    expect([askedOf(asked), labels(asked)]).toEqual(['blue', ['Consent', 'Refuse your consent']])
    const agreed = chose(asked, 'Consent')
    expect([peaceful(agreed.state), askedOf(agreed)]).toEqual([[1, 3], 'yellow'])
    expect(agreed.state.log).toContain('red brokered Peace in cluster 3 with blue')
    const refused = chose(asked, 'Refuse your consent')
    expect([peaceful(refused.state), askedOf(refused)]).toEqual([[1], 'yellow'])
    expect(refused.state.log).toContain('red could not broker Peace in cluster 3')
  })

  it("or had for a Favor of theirs, whoever called the Summit, even once they have refused", () => {
    const state = favors(map(), 'red', 'blue')
    const mine = floor(state, 'yellow')
    const red = chose(chose(chose(mine, 'Pass'), 'Pass'), 'Pass')
    expect(askedOf(red)).toBe('red')
    const r = chose(red, WITH(3))
    expect(labels(r)).toEqual(['Ask blue for their consent', 'Return 1 Favor to blue for their consent', 'Back'])
    const refused = chose(chose(r, 'Ask blue for their consent'), 'Refuse your consent')
    expect(labels(refused)).toEqual(['Return 1 Favor to blue for their consent', 'Give up'])
    expect(favorsOf(refused.state, 'red')).toHaveLength(1)
    const bought = chose(refused, 'Return 1 Favor to blue for their consent')
    expect([peaceful(bought.state), favorsOf(bought.state, 'red')]).toEqual([[1, 3], []])
    const given = chose(refused, 'Give up')
    expect([peaceful(given.state), favorsOf(given.state, 'red').length, askedOf(given)]).toEqual([[1], 1, 'yellow'])
  })

  it('takes the consent of two Rivals for a broker with nothing there, and pays nothing unless both agree', () => {
    const state = favors(map(), 'white', 'blue')
    const r = chose(floor(state, 'white'), WITH(3))
    expect(labels(r)).toEqual(['Ask red for their consent', 'Ask blue for their consent', 'Return 1 Favor to blue for their consent', 'Back'])
    const half = chose(r, 'Return 1 Favor to blue for their consent')
    expect(labels(half)).toEqual(['Ask red for their consent', 'Back'])
    expect(favorsOf(half.state, 'white')).toHaveLength(1)
    const no = chose(chose(half, 'Ask red for their consent'), 'Refuse your consent')
    expect([peaceful(no.state), favorsOf(no.state, 'white').length]).toEqual([[1], 1])
    const yes = chose(chose(half, 'Ask red for their consent'), 'Consent')
    expect([peaceful(yes.state), favorsOf(yes.state, 'white').length]).toEqual([[1, 3], 0])
    expect(yes.state.log).toContain('white returned 1 Favor to blue, for their consent')
    expect(yes.state.log).toContain('white brokered Peace in cluster 3 with red and blue')
  })

  it("counts the Empire's systems for the First Regent", () => {
    const state = put(empire(act(), 'red'), 'empire', 'Ship', gateOf(6))
    expect(brokerable(state)).toEqual([])
    const two = put(state, 'empire', 'Ship', planetsOf(6)[0]!)
    expect(labels(floor(two))).toContain('Broker Peace in cluster 6')
    expect(brokerable(withCampaignState(two, { firstRegent: 'blue' }))).toEqual([6])
  })

  it('may be part of a deal between two who control 2 systems between them, offered once', () => {
    const deal = chose(floor(map()), 'Offer blue a deal')
    const peace = 'red and blue broker Peace in cluster 3'
    expect(labels(deal).filter((l) => /broker/.test(l))).toEqual([peace])
    // White alone controls 2 of cluster 5, and may give Peace there for something.
    expect(labels(chose(floor(map()), 'Offer white a deal')).filter((l) => /broker/.test(l))).toEqual(['white and red broker Peace in cluster 5'])
    const added = chose(deal, peace)
    expect(labels(added)).not.toContain(peace)
    const both = chose(added, 'red promises blue a Favor')
    const done = chose(chose(both, 'Offer the deal to blue'), 'Accept the deal')
    expect([peaceful(done.state), favorsOf(done.state, 'blue').length]).toEqual([[1, 3], 1])
  })

  it('is tested in a deal once the items before it are done: a ship ceded first can make the second system', () => {
    // Red controls the gate, and nobody the planet, where red and blue are level. Blue's last ship
    // on the map could not be ceded, so there is another.
    const [gate, planet] = [gateOf(3), planetsOf(3)[0]!]
    const mine = put(put(act(1), 'red', 'Ship', gate), 'red', 'Ship', planet)
    const level = put(put(mine, 'blue', 'Ship', planet), 'blue', 'Ship', gateOf(6))
    const peace = 'red and blue broker Peace in cluster 3'
    const deal = chose(floor(level), 'Offer blue a deal')
    expect([brokerable(level), labels(deal).includes(peace)]).toEqual([[], false])
    const cedes = labels(deal).find((l) => l.startsWith('blue cedes') && l.includes(planet))!
    const agreed = chose(chose(chose(chose(deal, cedes), peace), 'Offer the deal to blue'), 'Accept the deal')
    expect(peaceful(agreed.state)).toEqual([1, 3])
  })

  it('cannot be forced by Return Favors, and refuses what the table does not allow', () => {
    const order = chose(called(favors(map(), 'red', 'white', 1)), 'Return Favors to white (1 held)')
    expect(labels(order).some((l) => /broker/.test(l))).toBe(false)
    const { state } = floor(map())
    const broker = { type: 'campaign/summit-broker', faction: 'red', then: STOP }
    expect(() => run(state, { ...broker, cluster: 1 })).toThrow(/cannot Broker Peace in cluster 1/)
    expect(() => run(state, { ...broker, type: 'campaign/summit-broker-ask', cluster: 3, rival: 'white' })).toThrow(/cannot ask white/)
    expect(() => run(called(map()).state, { ...broker, cluster: 3 })).toThrow(/cannot Broker Peace/)
  })
})

describe('Arms Interest', () => {
  it('is two cards, one the printing of the other, that gains a Weapon with Assemble', () => {
    expect([rulesOf('f15-06'), ARMS_INTEREST]).toEqual([ARMS_INTEREST, 'f15-05'])
    const state = guild(put(roomy(act()), 'red', 'Ship', gateOf(1)), 'red', 'f15-06')
    const menu = run(state, { type: 'action/take', faction: 'red', action: 'Build', then: STOP })
    const r = applyExternal(menu, actions(menu).find((a) => a['alt'] === 'assemble')!, registry)
    expect(count(r.state, 'red', 'Weapon')).toBe(1)
  })
})

describe("the Act II Resolution card's two sides", () => {
  /** Act II with yellow the Peacekeeper set up and the marker as given. */
  const ended = (completed: boolean): { before: GameState; state: GameState } => {
    const set = FATE_ACTS.peacekeeper[2]!.setUp({ ...table(), act: 2 }, 'yellow', STOP).state
    const before = withCampaignState(set, { objectives: { yellow: completed ? 0 : 3 } })
    return { before, state: resolveFate(before, 'yellow') }
  }

  it('completed, adds the two Arms Interests to the Court deck', () => {
    const { state } = ended(true)
    for (const id of ['f15-05', 'f15-06']) expect(locationOf(state.courtCards, id), id).toBe(CourtPile.deck())
    expect(state.lores['yellow']).toContain(OATH_OF_PEACE)
    expect(securedCards(state, 'yellow')).toContain(ARSENAL_KEEPERS)
  })

  it('failed, scraps Oath of Peace and adds Arsenal Keepers to the Court deck', () => {
    const { state } = ended(false)
    for (const id of ['f15-05', 'f15-06']) expect(state.courtCards.at.has(id) && locationOf(state.courtCards, id) === CourtPile.deck(), id).toBe(false)
    expect(state.lores['yellow']).not.toContain(OATH_OF_PEACE)
    expect(locationOf(state.courtCards, ARSENAL_KEEPERS)).toBe(CourtPile.deck())
  })

  it('failed, returns the Weapons on Arsenal Keepers to the supply with it', () => {
    const { before } = ended(false)
    const armed = onto(before, ARSENAL, 'Weapon', 2)
    const state = resolveFate(armed, 'yellow')
    expect([contentsOf(armed.resources, ARSENAL).length, contentsOf(state.resources, ARSENAL).length]).toEqual([2, 0])
    expect(supplyOf(state.resources, 'Weapon').length).toBe(supplyOf(armed.resources, 'Weapon').length + 2)
    expect(said(armed, state)).toContain("yellow's Resolution: add Arsenal Keepers to the Court deck")
    expect(said(armed, state)).toContain("yellow's 2 Weapons on Arsenal Keepers went back to the supply")
    // A game begun before the card was applied says what it always said, and they stay.
    const old = resolveFate({ ...armed, rulesVersion: 56 }, 'yellow')
    expect([contentsOf(old.resources, ARSENAL).length, said(armed, old).some((l) => /2 Weapons/.test(l))]).toEqual([2, false])
  })

  it('is only said, and changes nothing, in a game begun before version 57', () => {
    const { before } = ended(true)
    const state = resolveFate({ ...before, rulesVersion: 56 }, 'yellow')
    expect(state.courtCards).toBe(before.courtCards)
  })

  it('has Oath of Peace scrapped by a Peacekeeper who takes another fate, from version 57', () => {
    const { state } = ended(true)
    const next = (rulesVersion: number): readonly string[] => {
      const turned = withCampaignState({ ...state, rulesVersion }, { nextFates: { red: 'overlord', yellow: 'redeemer', blue: 'guardian', white: 'judge' } })
      const r = advance(turned, { type: 'campaign/act-setup' }, registry)
      return r.state.lores['yellow'] ?? []
    }
    expect([next(57).includes(OATH_OF_PEACE), next(56).includes(OATH_OF_PEACE)]).toEqual([false, true])
  })
})
