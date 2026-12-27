/**
 * The Warden in Act II (Fate 16, `warden.ts`), PR B3 of docs/28: its setup, which gains Claims of
 * Nobility and puts its two laws in force; Claim Fief, by action and by Crisis, and the card's
 * return by a secure; Seats, their Lords and Vassals, and a Seat returned with its city; a Lord's
 * tax; the Outrage Feudal Law provokes, and a Vassal's razing that provokes none; the objective;
 * and the Resolution card.
 */

import {
  CLAIMS_OF_NOBILITY,
  Continue as C,
  CourtPile,
  Location,
  MERCHANT_LEAGUE,
  RAILGUN_ARRAYS,
  advance,
  applyExternal,
  attachedCards,
  contentsOf,
  courtCard,
  courtSlots,
  figureId,
  hasLore,
  isOutraged,
  move,
  outragedResources,
  parseFigureId,
  place,
  planetResource,
  recordRulesVersion,
  register,
  replayGame,
  rng,
  rules,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COURT_SCRAP,
  EVENT_CONTINUE,
  FATE,
  FATE_ACTS,
  FEUDAL_LAW,
  LORD_TITLES,
  SEATS_AND_FIEFS,
  WARDEN_OBJECTIVE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  claimSlots,
  fatesForSeats,
  fiefCities,
  fiefsOf,
  fleetOnMap,
  harmOutsideProvokes,
  harmProvokes,
  isBuilt,
  isVassal,
  lordOf,
  objectiveOf,
  resolutionOf,
  seatCities,
  seatsOnMap,
  vassalsIn,
  wardenScore,
  withCampaignState,
} from '../src/index.js'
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

/** A table in Act II with red the Warden, before its setup: Act I's opening map, made Act II's. */
function table(players = 4): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(
    recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })),
    registry,
  )
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return withCampaignState(
    { ...r.state, act: 2, chapter: 1, ruleChain: [...r.state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(r.state).fates, red: 'warden' }, objectives: {} },
  )
}

const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult => FATE_ACTS.warden[2]!.setUp(state, faction, STOP)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('nothing is asked')
  const answer = r.continue.actions.find(pick)
  if (answer === undefined) {
    throw new Error(`not offered, among: ${r.continue.actions.map((a) => String(a['label'] ?? a.type)).join(' | ')}`)
  }
  return applyExternal(r, answer, registry)
}
const ofType = (type: string, also: (a: Action) => boolean = () => true) => (a: Action): boolean => a.type === type && also(a)
const asks = (r: RuleResult, type: string): Action[] => (r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === type) : [])
const offered = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : [])
const labels = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => String(a['label'])) : [])
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

/** Red as the Warden with their setup done, each ship placed in the first system offered. */
function warden(players = 4): GameState {
  let r = setUp(table(players))
  while (!stopped(r)) r = answered(r, () => true)
  return { ...r.state, current: 'red' }
}

const figures = (state: GameState, at: string, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, at).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })

/** Every piece on the map sent home, but for the Empire's reserve: a map a test puts everything on. */
function bare(state: GameState): GameState {
  let figs = state.figures
  for (const s of state.board.systems) {
    for (const id of contentsOf(figs, Location.system(s))) figs = move(figs, id, Location.reserve(parseFigureId(id).color))
  }
  return { ...state, figures: figs, damaged: [] }
}

/** `n` fresh pieces of a color's from their supply into a system. */
function put(state: GameState, s: SystemId, color: ColorId, piece: string, n = 1): GameState {
  let figs = state.figures
  const supply = figures(state, Location.reserve(color), color, piece).slice(0, n)
  if (supply.length < n) throw new Error(`${color} has not ${n} ${piece} in supply`)
  for (const id of supply) figs = move(figs, id, Location.system(s))
  return { ...state, figures: figs }
}

const cityAt = (state: GameState, s: SystemId, color: ColorId): FigureId => figures(state, Location.system(s), color, 'City')[0]!

/** The planets of a cluster in play, in the board's order. */
const planetsOf = (state: GameState, cluster: number): SystemId[] =>
  state.board.systems.filter((s) => system(s).cluster === cluster && !system(s).isGate)
const clustersOf = (state: GameState): number[] => [...new Set(state.board.systems.map((s) => system(s).cluster))].sort((a, b) => a - b)

/** A Seat put above a color's city in a system, as Claim Fief leaves it. */
function seated(state: GameState, s: SystemId, color: ColorId): GameState {
  return withCampaignState(state, { seats: { ...campaignState(state).seats, [system(s).cluster]: cityAt(state, s, color) } })
}

/**
 * A map with one Fief: red Lord of the first cluster from a city in its first planet, which they
 * control, and yellow's city in the second planet, which nobody controls.
 */
function fief(players = 4): { state: GameState; cluster: number; seat: SystemId; vassal: SystemId; third: SystemId } {
  let state = bare(warden(players))
  const cluster = clustersOf(state)[0]!
  const [seat, vassal, third] = planetsOf(state, cluster) as [SystemId, SystemId, SystemId]
  state = put(put(state, seat, 'red', 'City'), seat, 'red', 'Ship', 2)
  state = put(state, vassal, 'yellow', 'City')
  return { state: seated(state, seat, 'red'), cluster, seat, vassal, third }
}

/** The Court's slots, the Council's first. */
const row = (state: GameState): number[] => [0, ...courtSlots(state.factions.length)]

/** A Guild card of the Court deck attached in a slot, as Recover leaves one. */
function attachedIn(state: GameState, slot: number): GameState {
  const card = contentsOf(state.courtCards, CourtPile.deck()).find((id) => courtCard(id).kind === 'guild')!
  const pile = CourtPile.attached(slot)
  const piled = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: move(piled, card, pile) }
}

/** An agent of a player's onto a Court card. */
function agentOn(state: GameState, faction: FactionId, slot: number): GameState {
  const agent = figures(state, Location.reserve(faction), faction, 'Agent')[0]!
  return { ...state, figures: move(state.figures, agent, Location.court(slot)) }
}

const claiming = (state: GameState, faction: FactionId = 'red'): RuleResult =>
  run(state, { type: 'action/take', faction, action: 'Tax', then: STOP })
const isClaim = ofType('action/guild-alt', (a) => a['alt'] === 'claim')

/** The dice rolled and every hit dealt to the first piece offered, to the battle's finish. */
function rolled(state: GameState, attacker: FactionId, enemy: ColorId, s: SystemId, pool = { skirmish: 1, assault: 0, raid: 0 }): RuleResult {
  return run(state, { type: 'battle/roll', faction: attacker, system: s, enemy, ...pool, then: STOP })
}
function finished(r: RuleResult): RuleResult {
  let next = r
  while (!stopped(next)) {
    next = answered(next, () => true)
  }
  return next
}

/** A state whose next roll of one die deals no hit, or one that does: found by trying seeds. */
function rolling(state: GameState, roll: (state: GameState) => RuleResult, want: (r: RuleResult) => boolean): RuleResult {
  for (let seed = 1; seed < 400; seed++) {
    const r = roll({ ...state, rng: rng(seed) })
    if (want(r)) return r
  }
  throw new Error('no seed rolls it')
}

describe('the Warden is built for Act II', () => {
  it('has an entry for Act II and none for Act I, under rules version 20 and later', () => {
    expect(isBuilt('warden', 2)).toBe(true)
    expect(isBuilt('warden', 2, 19)).toBe(false)
    expect(isBuilt('warden', 1)).toBe(false)
    expect(FATE.warden.cards).toEqual([CLAIMS_OF_NOBILITY])
    expect(FATE.warden.laws?.map((l) => l.id)).toEqual([SEATS_AND_FIEFS, FEUDAL_LAW])
    expect(FATE.warden.titles?.map((t) => t.id)).toEqual(['f16-03', 'f16-04', 'f16-05', 'f16-06', 'f16-07', 'f16-08'])
  })
})

describe("the Warden's setup", () => {
  it('starts the objective marker at 22 at any table', () => {
    expect(WARDEN_OBJECTIVE).toEqual({ 2: 22, 3: 22, 4: 22 })
    for (const players of [2, 3, 4]) expect(objectiveOf(warden(players), 'red')).toBe(22)
  })

  it('gains Claims of Nobility, takes the Seats, puts both laws in force, and replenishes the fleet', () => {
    const state = warden()
    expect(hasLore(state, 'red', CLAIMS_OF_NOBILITY)).toBe(true)
    expect(campaignState(state).seats).toEqual({})
    expect(campaignState(state).laws).toEqual([SEATS_AND_FIEFS, FEUDAL_LAW])
    expect(fleetOnMap(state, 'red')).toBe(8)
    expect(seatsOnMap(state)).toEqual([])
    // Before it, and in any game without the Warden, there are no Seats to speak of.
    expect(campaignState(table()).seats).toBeUndefined()
  })
})

describe('Claim Fief, by action', () => {
  it('attaches the card to a Court card, whatever its agents, and then places a Seat above a city red controls', () => {
    let state = bare(warden())
    const [first, second] = clustersOf(state) as [number, number]
    const [a, b] = planetsOf(state, first) as [SystemId, SystemId]
    const c = planetsOf(state, second)[0]!
    // Red controls their cities at `a` and `c`; yellow controls the one at `b`.
    state = put(put(state, a, 'red', 'City'), a, 'red', 'Ship')
    state = put(put(state, b, 'red', 'City'), b, 'yellow', 'Ship')
    state = put(put(state, c, 'red', 'City'), c, 'red', 'Ship')
    state = agentOn(state, 'yellow', 1)

    const which = answered(claiming(state), isClaim)
    expect(prompt(which)).toBe('Claim Fief: attach Claims of Nobility to a Court card, then place a Seat')
    expect(asks(which, 'campaign/claim-fief').map((x) => x['slot'])).toEqual(row(state))
    expect(labels(which).at(-1)).toBe('Cancel')

    const where = answered(which, ofType('campaign/claim-fief', (x) => x['slot'] === 1))
    expect(hasLore(where.state, 'red', CLAIMS_OF_NOBILITY)).toBe(false)
    expect(attachedCards(where.state, 1)).toEqual([CLAIMS_OF_NOBILITY])
    // The card is attached, so one must place a Seat: no way out.
    expect(offered(where)).toEqual(['campaign/claim-seat', 'campaign/claim-seat'])
    expect(asks(where, 'campaign/claim-seat').map((x) => x['system'])).toEqual([a, c])

    const done = answered(where, ofType('campaign/claim-seat', (x) => x['system'] === c))
    expect(stopped(done)).toBe(true)
    expect(seatsOnMap(done.state)).toEqual([{ cluster: second, city: cityAt(state, c, 'red'), system: c }])
    expect(lordOf(done.state, second)).toBe('red')
    expect(lordOf(done.state, first)).toBeUndefined()
    expect(fiefsOf(done.state, 'red')).toEqual([second])
    expect(done.state.log.at(-1)).toBe(
      `red placed the Seat of Cluster ${second} above their city in ${c}, and is ${LORD_TITLES[second]!.name}`,
    )
  })

  it('may be cancelled before the card is attached, and is not offered without the card or with every Court card taken', () => {
    const state = warden()
    const back = answered(answered(claiming(state), isClaim), (a) => a['label'] === 'Cancel')
    expect(stopped(back)).toBe(true)
    expect(hasLore(back.state, 'red', CLAIMS_OF_NOBILITY)).toBe(true)
    expect(asks(claiming(state, 'yellow'), 'action/guild-alt').filter(isClaim)).toEqual([])
    const full = row(state).reduce(attachedIn, state)
    expect(claimSlots(full)).toEqual([])
    expect(asks(claiming(full), 'action/guild-alt').filter(isClaim)).toEqual([])
    const one = row(state).slice(1).reduce(attachedIn, state)
    expect(claimSlots(one)).toEqual([0])
  })

  it('attaches the card and places no Seat where red controls no city that can take one', () => {
    const { state, seat } = fief()
    // Their one city already has the Seat of its cluster.
    expect(rules(state, 'red', seat)).toBe(true)
    expect(seatCities(state, 'red')).toEqual([])
    const done = answered(answered(claiming(state), isClaim), ofType('campaign/claim-fief'))
    expect(stopped(done)).toBe(true)
    expect(attachedCards(done.state, 0)).toEqual([CLAIMS_OF_NOBILITY])
    expect(done.state.log.at(-1)).toBe('red controls no city that can take a Seat, and places none')
  })

  it('asks which of two cities in one system, only where one is damaged', () => {
    let state = bare(warden())
    const s = state.board.systems.find((x) => (system(x).buildingSlots ?? 0) > 1)!
    state = put(put(state, s, 'red', 'City', 2), s, 'red', 'Ship')
    expect(seatCities(state, 'red')).toHaveLength(1)
    const damaged = { ...state, damaged: [cityAt(state, s, 'red')] }
    expect(seatCities(damaged, 'red')).toHaveLength(2)
    const where = answered(answered(claiming(damaged), isClaim), ofType('campaign/claim-fief'))
    const cluster = system(s).cluster
    expect(labels(where)).toEqual([
      `Place the Seat of Cluster ${cluster} above your fresh city in ${s}`,
      `Place the Seat of Cluster ${cluster} above your damaged city in ${s}`,
    ])
  })

  it('goes with the Court card to whoever secures it, who may then claim', () => {
    const base = bare(warden())
    const s = planetsOf(base, clustersOf(base)[1]!)[0]!
    let state = put(put(base, s, 'yellow', 'City'), s, 'yellow', 'Ship')
    const slot = row(state).find((n) => n > 0 && courtCard(contentsOf(state.courtCards, CourtPile.slot(n))[0]!).kind === 'guild')!
    state = answered(answered(claiming(state), isClaim), ofType('campaign/claim-fief', (a) => a['slot'] === slot)).state
    state = agentOn({ ...state, current: 'yellow' }, 'yellow', slot)
    const took = run(state, { type: 'action/secure', faction: 'yellow', slot, then: STOP })
    expect(stopped(took)).toBe(true)
    expect(hasLore(took.state, 'yellow', CLAIMS_OF_NOBILITY)).toBe(true)
    expect(attachedCards(took.state, slot)).toEqual([])
    expect(took.state.log).toContain('yellow also took Claims of Nobility, attached to it')

    const claimed = answered(answered(answered(claiming(took.state, 'yellow'), isClaim), ofType('campaign/claim-fief')), ofType('campaign/claim-seat'))
    expect(lordOf(claimed.state, system(s).cluster)).toBe('yellow')
  })

  it('goes with the Imperial Council too, and with a lore card in the Court', () => {
    const state = warden()
    const onCouncil = answered(answered(claiming(bare(state)), isClaim), ofType('campaign/claim-fief', (a) => a['slot'] === 0)).state
    const council = run(agentOn(onCouncil, 'blue', 0), { type: 'action/secure', faction: 'blue', slot: 0, then: STOP })
    expect(hasLore(council.state, 'blue', CLAIMS_OF_NOBILITY)).toBe(true)
    expect(attachedCards(council.state, 0)).toEqual([])

    // A lore card of the Court's into slot 1, with the card attached to it: both are blue's.
    const lore = [...state.courtCards.at.keys()].find((id) => courtCard(id).kind === 'lore' && id !== CLAIMS_OF_NOBILITY)!
    const there = contentsOf(state.courtCards, CourtPile.slot(1))[0]!
    let withLore: GameState = { ...bare(state), courtCards: move(move(state.courtCards, there, CourtPile.deck()), lore, CourtPile.slot(1)) }
    withLore = answered(answered(claiming(withLore), isClaim), ofType('campaign/claim-fief', (a) => a['slot'] === 1)).state
    const both = run(agentOn(withLore, 'blue', 1), { type: 'action/secure', faction: 'blue', slot: 1, then: STOP })
    expect(hasLore(both.state, 'blue', CLAIMS_OF_NOBILITY)).toBe(true)
    expect(hasLore(both.state, 'blue', lore)).toBe(true)
  })
})

describe("Claims of Nobility's Crisis", () => {
  /** The table's event dice rolled, for the stops' player, and the Fate Crises begun with no Blight struck. */
  const crises = (state: GameState): RuleResult =>
    run(
      withCampaignState(state, { lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' } }),
      { type: 'campaign/blight-crisis', systems: [], at: 1, of: 0, then: STOP },
    )
  /** The Magnate's Merchant League out of blue's cards, so that Claims of Nobility's Crisis is the one. */
  const alone = (state: GameState): GameState => ({ ...state, courtCards: move(state.courtCards, MERCHANT_LEAGUE, CourtPile.discard()) })
  /** On to the test's stop, through the Court's Crises that follow. */
  const through = (r: RuleResult): RuleResult => {
    let next = r
    while (!stopped(next)) next = answered(next, () => true)
    return next
  }

  it('makes its holder claim, with no way out, then stops on what they did', () => {
    let state = alone(bare(warden()))
    const s = planetsOf(state, clustersOf(state)[0]!)[0]!
    state = put(put(state, s, 'yellow', 'City'), s, 'yellow', 'Ship')
    // Yellow holds it now, on red's turn.
    state = { ...state, lores: { ...state.lores, red: [], yellow: [...(state.lores.yellow ?? []), CLAIMS_OF_NOBILITY] } }
    let r = crises(state)
    expect(askedOf(r)).toBe('yellow')
    expect(offered(r).every((t) => t === 'campaign/claim-fief')).toBe(true)
    r = answered(r, ofType('campaign/claim-fief', (a) => a['slot'] === 2))
    expect(askedOf(r)).toBe('yellow')
    r = answered(r, ofType('campaign/claim-seat'))
    expect(prompt(r)).toBe('The Fate Crisis: Claims of Nobility')
    expect(offered(r)).toEqual([EVENT_CONTINUE])
    const step = campaignState(r.state).step
    expect(step).toMatchObject({ kind: 'fate', card: CLAIMS_OF_NOBILITY, holder: 'yellow', at: 1, of: 1 })
    expect(step?.kind === 'fate' && step.lines).toHaveLength(3)
    expect(stopped(through(r))).toBe(true)
    expect(lordOf(r.state, system(s).cluster)).toBe('yellow')
  })

  it('attaches it beside another where every Court card has one, and whoever secures that takes both', () => {
    const full = row(warden()).reduce(attachedIn, alone(bare(warden())))
    let r = crises(full)
    expect(asks(r, 'campaign/claim-fief').map((a) => a['slot'])).toEqual(row(full))
    r = answered(r, ofType('campaign/claim-fief', (a) => a['slot'] === 1))
    const [first] = attachedCards(full, 1)
    expect(attachedCards(r.state, 1)).toEqual([first, CLAIMS_OF_NOBILITY])
    expect(prompt(r)).toBe('The Fate Crisis: Claims of Nobility')
    const r2 = run(agentOn(r.state, 'blue', 1), { type: 'action/secure', faction: 'blue', slot: 1, then: STOP })
    expect(hasLore(r2.state, 'blue', CLAIMS_OF_NOBILITY)).toBe(true)
    expect(r2.state.courtCards.at.get(first!)).toBe(CourtPile.secured('blue'))
  })

  it('is passed over while the card is in the Court, with no holder', () => {
    const attached = answered(answered(claiming(alone(bare(warden()))), isClaim), ofType('campaign/claim-fief')).state
    const r = crises(attached)
    expect(offered(r)).not.toContain('campaign/claim-fief')
    expect(campaignState(through(r).state).step?.kind).not.toBe('fate')
  })

  it('keeps the order of the Crises after it, though the card has left its holder', () => {
    // Blue's Merchant League comes after it in turn order: its Crisis is still the second.
    const state: GameState = { ...bare(warden()), initiativeOrder: [...SEATS] }
    expect(state.courtCards.at.get(MERCHANT_LEAGUE)).toBe(CourtPile.secured('blue'))
    let r = crises(state)
    expect(offered(r)[0]).toBe('campaign/claim-fief')
    r = answered(r, ofType('campaign/claim-fief'))
    expect(prompt(r)).toBe('The Fate Crisis: Claims of Nobility')
    r = answered(r, ofType(EVENT_CONTINUE))
    expect(prompt(r)).toBe('The Fate Crisis: Merchant League')
    expect(campaignState(r.state).step).toMatchObject({ kind: 'fate', at: 2, of: 2 })
  })
})

describe('Seats, Lords and Vassals', () => {
  it('make a Vassal of a rival with a Loyal city or a Flagship in the Fief, and of nobody else', () => {
    const { state, cluster, third } = fief()
    expect(vassalsIn(state, cluster)).toEqual(['yellow'])
    expect(isVassal(state, 'red', cluster)).toBe(false)
    // A ship makes no Vassal; a Flagship does.
    expect(isVassal(put(state, third, 'blue', 'Ship'), 'blue', cluster)).toBe(false)
    const flagship = figureId('blue', 'Flagship', 1)
    const flown: GameState = { ...state, figures: place(state.figures, [flagship], Location.system(third)) }
    expect(isVassal(flown, 'blue', cluster)).toBe(true)
    // Nobody is a Vassal where there is no Seat.
    const other = clustersOf(state)[1]!
    expect(vassalsIn(put(state, planetsOf(state, other)[0]!, 'yellow', 'City'), other)).toEqual([])
  })

  it('return the Seat with its city, however it leaves the map, before play goes on', () => {
    const { state, cluster, seat } = fief()
    const city = cityAt(state, seat, 'red')
    const gone = run({ ...state, figures: move(state.figures, city, Location.reserve('red')) }, GO)
    expect(campaignState(gone.state).seats).toEqual({})
    expect(gone.state.log.at(-1)).toBe(
      `The Seat of Cluster ${cluster} was returned with its city: red is no longer ${LORD_TITLES[cluster]!.name}`,
    )
    expect(stopped(gone)).toBe(true)
    expect(vassalsIn(gone.state, cluster)).toEqual([])
    // Damaged, it stays.
    expect(lordOf(run({ ...state, damaged: [city] }, GO).state, cluster)).toBe('red')
  })

  it('returns it by Song of Freedom, which makes the city a Free one', () => {
    const { state, cluster, seat } = fief()
    const city = cityAt(state, seat, 'red')
    const freed = run(state, { type: 'vox/free-city', faction: 'red', card: 'cc14', city, system: seat, then: STOP })
    expect(figures(freed.state, Location.system(seat), 'free', 'City')).toHaveLength(1)
    expect(lordOf(freed.state, cluster)).toBeUndefined()
  })

  it('returns it at the Intermission, where a damaged city is destroyed', () => {
    const { state, cluster, seat } = fief()
    const r = run({ ...state, damaged: [cityAt(state, seat, 'red')] }, { type: 'campaign/intermission-clear' })
    expect(lordOf(r.state, cluster)).toBeUndefined()
    expect(lordOf(run(state, { type: 'campaign/intermission-clear' }).state, cluster)).toBe('red')
  })
})

describe("Feudal Law: a Lord's tax", () => {
  const taxed = (state: GameState, faction: FactionId = 'red'): Action[] =>
    asks(run(state, { type: 'action/take', faction, action: 'Tax', then: STOP }), 'action/tax-city')

  it('reaches any city in the Fief, ignoring control: a Vassal\'s, with a Captive, and a Free one', () => {
    const { state, vassal, third } = fief()
    const with3 = put(put(put(state, vassal, 'yellow', 'Ship', 3), third, 'free', 'City'), third, 'yellow', 'Ship')
    expect(rules(with3, 'red', vassal)).toBe(false)
    const at = taxed(with3).map((a) => a['system'])
    expect(at).toContain(vassal)
    expect(at).toContain(third)
    // Yellow is no Lord, and controls the Free city's system but not red's.
    expect(taxed({ ...with3, current: 'yellow' }, 'yellow').map((a) => a['system'])).not.toContain(planetsOf(with3, system(vassal).cluster)[0])

    const before = figures(with3, Location.captives('red'), 'yellow').length
    const done = answered(run(with3, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP }), ofType('action/tax-city', (a) => a['system'] === vassal))
    expect(figures(done.state, Location.captives('red'), 'yellow')).toHaveLength(before + 1)
  })

  it('does not reach out of the Fief', () => {
    const { state } = fief()
    const out = planetsOf(state, clustersOf(state)[1]!)[0]!
    const there = put(put(state, out, 'yellow', 'City'), out, 'yellow', 'Ship')
    expect(taxed(there).map((a) => a['system'])).not.toContain(out)
  })

  it('is stopped by the Imperial Truce between regents', () => {
    const at = fief()
    // Red set up in Act I as the Steward, whose Imperial Authority ignores the Truce.
    const { vassal } = at
    const state: GameState = { ...at.state, lores: { ...at.state.lores, red: [CLAIMS_OF_NOBILITY] } }
    // The Truce binds two regents where Imperial ships stand, a Lord among them.
    const held = put(state, vassal, 'empire', 'Ship')
    const truce = withCampaignState(held, { regents: ['red', 'yellow'], firstRegent: 'red' })
    expect(taxed(truce).map((a) => a['system'])).not.toContain(vassal)
    const outlaw = withCampaignState(held, { regents: ['yellow'], firstRegent: 'yellow' })
    expect(taxed(outlaw).map((a) => a['system'])).toContain(vassal)
  })
})

describe('Feudal Law: harm', () => {
  /** The Fief, with ships of red's and yellow's at yellow's city, and nobody a regent. */
  function war(): ReturnType<typeof fief> {
    const at = fief()
    let state = put(put(at.state, at.vassal, 'yellow', 'Ship', 2), at.vassal, 'red', 'Ship', 3)
    state = withCampaignState(state, { regents: [], firstRegent: undefined })
    return { ...at, state }
  }
  const typesOf = (state: GameState, ...at: SystemId[]): string[] => [...new Set(at.map((s) => planetResource(state, s)!))].sort()

  it('provokes Outrage with each type of planet in the Fief that has a city, once the hits are dealt, hits or none', () => {
    const { state, seat, vassal } = war()
    expect(outragedResources(state, 'red')).toEqual([])
    expect(harmProvokes(state, 'red', 'yellow', vassal)?.slice().sort()).toEqual(typesOf(state, seat, vassal))
    const none = rolling(
      state,
      (s) => rolled(s, 'red', 'yellow', vassal),
      (r) => r.state.lastRoll !== undefined && asks(r, 'battle/hit').length === 0,
    )
    // Not as the dice are rolled: at the battle's finish.
    expect(outragedResources(stopped(none) ? state : none.state, 'red')).toEqual([])
    const done = finished(none)
    expect([...outragedResources(done.state, 'red')].sort()).toEqual(typesOf(state, seat, vassal))
    expect(outragedResources(done.state, 'yellow')).toEqual([])
    expect(campaignState(done.state).feudal).toBeUndefined()
    // Both ships and the city stand: nobody was hit.
    expect(done.state.log.some((l) => l.startsWith('Feudal Law: red harmed yellow in the Fief of Cluster'))).toBe(true)
  })

  it("is the Vassal's too, attacking their Lord, and read as the dice were rolled", () => {
    const { state, seat, vassal } = war()
    const attack = put({ ...state, current: 'yellow' }, seat, 'yellow', 'Ship', 3)
    // Red's Seat city is damaged, so a building hit takes the Seat off the map in the battle.
    const frail = { ...attack, damaged: [cityAt(attack, seat, 'red')] }
    const r = rolling(
      frail,
      (s) => rolled(s, 'yellow', 'red', seat, { skirmish: 0, assault: 0, raid: 3 }),
      (x) => {
        let next = x
        for (let i = 0; i < 20 && !stopped(next); i++) next = answered(next, () => true)
        return figures(next.state, Location.system(seat), 'red', 'City').length === 0
      },
    )
    const done = finished(r)
    expect(lordOf(done.state, system(seat).cluster)).toBeUndefined()
    // The Lord's city is gone, so its planet is provoked as a razed city's, and yellow's as the Fief's.
    expect([...outragedResources(done.state, 'yellow')].sort()).toEqual(typesOf(state, seat, vassal))
    expect(done.state.log.some((l) => l.startsWith('Feudal Law: yellow harmed red'))).toBe(true)
  })

  it('is nothing outside the Fief, between a Lord and a player who is no Vassal, or against the Empire', () => {
    const { state, third } = war()
    const out = planetsOf(state, clustersOf(state)[1]!)[0]!
    const there = put(put(state, out, 'yellow', 'Ship'), out, 'red', 'Ship')
    expect(harmProvokes(there, 'red', 'yellow', out)).toBeUndefined()
    const blue = put(put(state, third, 'blue', 'Ship'), third, 'red', 'Ship')
    expect(harmProvokes(blue, 'red', 'blue', third)).toBeUndefined()
    expect(harmProvokes(put(blue, third, 'empire', 'Ship'), 'red', 'empire', third)).toBeUndefined()
    const done = finished(rolled(blue, 'red', 'blue', third))
    expect(outragedResources(done.state, 'red')).toEqual([])
  })

  it('is provoked by Galactic Rifles, a hit or none', () => {
    const { state, seat, vassal } = war()
    const r = run(state, { type: 'rifles/roll', faction: 'red', from: seat, at: vassal, enemy: 'yellow', then: STOP })
    const done = finished(r)
    expect([...outragedResources(done.state, 'red')].sort()).toEqual(typesOf(state, seat, vassal))
  })

  it("waits for the attacker's own dice at Railgun Arrays' volley", () => {
    const { state, seat, vassal } = war()
    const armed: GameState = { ...state, lores: { ...state.lores, yellow: [...(state.lores.yellow ?? []), RAILGUN_ARRAYS] } }
    let r = run(armed, { type: 'battle/target', faction: 'red', system: vassal, enemy: 'yellow', then: STOP })
    while (!offered(r).includes('battle/roll')) {
      expect(outragedResources(r.state, 'red')).toEqual([])
      r = answered(r, (a) => a.type === 'battle/hit' || a.type === 'battle/finish')
    }
    expect(outragedResources(r.state, 'red')).toEqual([])
    const done = finished(answered(r, ofType('battle/roll')))
    expect([...outragedResources(done.state, 'red')].sort()).toEqual(typesOf(state, seat, vassal))
  })

  it("is provoked at the volley where it leaves the attacker nothing to roll", () => {
    const { state, seat, vassal } = war()
    // Red has one ship there, already damaged: the volley destroys it.
    const mine = figures(state, Location.system(vassal), 'red', 'Ship')
    let figs = state.figures
    for (const id of mine.slice(1)) figs = move(figs, id, Location.reserve('red'))
    const armed: GameState = {
      ...state,
      figures: figs,
      damaged: [mine[0]!],
      lores: { ...state.lores, yellow: [...(state.lores.yellow ?? []), RAILGUN_ARRAYS] },
    }
    let r = run(armed, { type: 'battle/target', faction: 'red', system: vassal, enemy: 'yellow', then: STOP })
    while (!stopped(r)) r = answered(r, (a) => a.type === 'battle/hit' || a.type === 'battle/finish')
    expect(figures(r.state, Location.system(vassal), 'red', 'Ship')).toEqual([])
    expect([...outragedResources(r.state, 'red')].sort()).toEqual(typesOf(state, seat, vassal))
  })

  it("excuses a Vassal who destroys a rival Vassal's city there, and no one else", () => {
    // Blue is a Vassal in the Fief too, with ships at yellow's damaged city.
    const { state, vassal, third } = war()
    const mine = figures(state, Location.system(vassal), 'red', 'Ship')
    let figs = state.figures
    for (const id of mine) figs = move(figs, id, Location.reserve('red'))
    let rivals: GameState = put(put({ ...state, figures: figs, current: 'blue' }, vassal, 'blue', 'Ship', 3), third, 'blue', 'City')
    rivals = { ...rivals, damaged: [cityAt(rivals, vassal, 'yellow')] }
    const razed = (from: GameState): RuleResult =>
      finished(
        rolling(
          from,
          (s) => rolled(s, 'blue', 'yellow', vassal, { skirmish: 0, assault: 0, raid: 3 }),
          (x) => {
            let next = x
            for (let i = 0; i < 20 && !stopped(next); i++) next = answered(next, () => true)
            return figures(next.state, Location.system(vassal), 'yellow', 'City').length === 0
          },
        ),
      )
    const excused = razed(rivals)
    expect(outragedResources(excused.state, 'blue')).toEqual([])
    expect(excused.state.log.some((l) => l.startsWith('Feudal Law'))).toBe(false)
    // With no city or Flagship in the Fief blue is no Vassal, and razing provokes as it always does.
    const outsider = { ...rivals, figures: move(rivals.figures, cityAt(rivals, third, 'blue'), Location.reserve('blue')) }
    expect(isOutraged(razed(outsider).state, 'blue', planetResource(state, vassal)!)).toBe(true)
  })
})

describe('Feudal Law: harm outside a battle', () => {
  const typesOf = (state: GameState, ...at: SystemId[]): string[] => [...new Set(at.map((s) => planetResource(state, s)!))].sort()
  const provoked = (state: GameState, faction: FactionId): string[] => [...outragedResources(state, faction)].sort()
  const harmLines = (state: GameState): string[] => state.log.filter((l) => l.startsWith('Feudal Law'))
  /** The Fief with two ships of red's and of yellow's at yellow's city, and nobody a regent. */
  function near(): ReturnType<typeof fief> {
    const at = fief()
    const state = put(put(at.state, at.vassal, 'yellow', 'Ship', 2), at.vassal, 'red', 'Ship', 2)
    return { ...at, state: withCampaignState(state, { regents: [], firstRegent: undefined }) }
  }
  const shipAt = (state: GameState, s: SystemId, color: ColorId): FigureId => figures(state, Location.system(s), color, 'Ship')[0]!
  const martyr = (state: GameState, faction: FactionId, victim: ColorId, s: SystemId): GameState =>
    run(state, { type: 'action/martyr', faction, system: s, martyr: shipAt(state, s, faction), victim: shipAt(state, s, victim), then: STOP }).state
  const warrior = (state: GameState, faction: FactionId, s: SystemId): GameState =>
    run(state, { type: 'campaign/golem-warrior', faction, system: s, then: STOP }).state

  it("is a Martyr's, a Lord's of their Vassal and a Vassal's of their Lord", () => {
    const { state, seat, vassal } = near()
    const lord = martyr(state, 'red', 'yellow', vassal)
    expect(figures(lord, Location.trophies('red'), 'yellow', 'Ship')).toHaveLength(1)
    expect(provoked(lord, 'red')).toEqual(typesOf(state, seat, vassal))
    expect(provoked(lord, 'yellow')).toEqual([])
    expect(harmLines(lord)).toHaveLength(1)
    expect(provoked(martyr(state, 'yellow', 'red', vassal), 'yellow')).toEqual(typesOf(state, seat, vassal))
  })

  it("is not a Martyr's against anyone else, or outside the Fief", () => {
    const { state, third, vassal } = near()
    const blue = put(state, vassal, 'blue', 'Ship')
    expect(harmLines(martyr(blue, 'red', 'blue', vassal))).toEqual([])
    expect(harmLines(martyr(blue, 'yellow', 'blue', vassal))).toEqual([])
    expect(harmLines(martyr(put(blue, vassal, 'empire', 'Ship'), 'red', 'empire', vassal))).toEqual([])
    // Two Vassals of red's: neither is the other's Lord.
    const two = put(blue, third, 'blue', 'City')
    expect(harmLines(martyr(two, 'yellow', 'blue', vassal))).toEqual([])
    const out = planetsOf(state, clustersOf(state)[1]!)[0]!
    expect(harmLines(martyr(put(put(state, out, 'yellow', 'Ship'), out, 'red', 'Ship'), 'red', 'yellow', out))).toEqual([])
  })

  it("is a Warrior Golem's, once however many Vassals it reaches, and not where only others are struck", () => {
    const { state, seat, vassal, third } = near()
    const two = put(put(state, vassal, 'blue', 'Ship'), third, 'blue', 'City')
    const worn = { ...two, damaged: [shipAt(two, vassal, 'yellow'), shipAt(two, vassal, 'blue'), shipAt(two, vassal, 'red')] }
    const done = warrior(worn, 'red', vassal)
    expect(provoked(done, 'red')).toEqual(typesOf(state, seat, vassal, third))
    expect(harmLines(done)).toHaveLength(1)
    expect(harmLines(done)[0]).toContain('red harmed yellow and blue in the Fief')
    // Red's own ship alone is damaged: destroying it harms no Vassal.
    expect(harmLines(warrior({ ...two, damaged: [shipAt(two, vassal, 'red')] }, 'red', vassal))).toEqual([])
  })

  it('is Break World\'s, read as Lord and Vassal stood before the buildings went', () => {
    const { state, seat, vassal } = near()
    // Yellow's one city in the Fief is on the planet that breaks, so breaking it ends their
    // Vassalage.
    const set = withCampaignState({ ...state, initiativeOrder: ['red', 'yellow', 'blue', 'white'] }, { hammer: { token: vassal, repaired: [] } as never })
    const strong = put(set, vassal, 'red', 'Ship', 1)
    const r = run(strong, { type: 'campaign/planet-breaker-rivals', faction: 'red', system: vassal, rivals: [], then: STOP })
    expect(figures(r.state, Location.system(vassal), 'yellow', 'City')).toEqual([])
    expect(isVassal(r.state, 'yellow', system(vassal).cluster)).toBe(false)
    expect(harmLines(r.state)).toHaveLength(1)
    // The planet's own type is every player's to provoke; the Fief's cities left add red's.
    expect(provoked(r.state, 'red')).toEqual(typesOf(state, seat, vassal))
    expect(provoked(r.state, 'yellow')).toEqual(typesOf(state, vassal))
  })

  it('is none of these before rules version 31', () => {
    const { state, vassal } = near()
    const old: GameState = { ...state, rulesVersion: 30 }
    expect(harmLines(martyr(old, 'red', 'yellow', vassal))).toEqual([])
    expect(harmLines(warrior({ ...old, damaged: [shipAt(old, vassal, 'yellow')] }, 'red', vassal))).toEqual([])
    // An attack was harm already.
    expect(harmLines(finished(rolled(old, 'red', 'yellow', vassal)).state)).toHaveLength(1)
  })

  it('is warned of, with the types it would provoke', () => {
    const { state, seat, vassal, third } = near()
    expect(harmOutsideProvokes(state, 'red', ['yellow', 'empire'], vassal)?.slice().sort()).toEqual(typesOf(state, seat, vassal))
    expect(harmOutsideProvokes(state, 'red', ['blue', 'red'], vassal)).toBeUndefined()
    expect(harmOutsideProvokes(state, 'yellow', ['blue'], third)).toBeUndefined()
    expect(harmOutsideProvokes({ ...state, rulesVersion: 30 }, 'red', ['yellow'], vassal)).toBeUndefined()
  })
})

describe("the Warden's objective", () => {
  it('counts 2 for each Seat controlled and 1 for each city in their Fiefs, Free and Seat cities included', () => {
    const { state, seat, third } = fief()
    // One Seat controlled, red's city and yellow's.
    expect(wardenScore(state, 'red')).toEqual({ by: 4, why: '1 Seat controlled and 2 cities in their Fiefs' })
    const free = put(state, third, 'free', 'City')
    expect(fiefCities(free, 'red')).toBe(3)
    expect(wardenScore(free, 'red')!.by).toBe(5)
    // The Seat's system lost, red is still its Lord.
    const lost = put(free, seat, 'blue', 'Ship', 5)
    expect(wardenScore(lost, 'red')).toEqual({ by: 3, why: '3 cities in their Fiefs' })
  })

  it("counts a rival's Seat the Warden controls, and no city of a rival's Fief", () => {
    const { state } = fief()
    const cluster = clustersOf(state)[1]!
    const s = planetsOf(state, cluster)[0]!
    const rival = seated(put(put(state, s, 'yellow', 'City'), s, 'red', 'Ship', 2), s, 'yellow')
    expect(wardenScore(rival, 'red')).toEqual({ by: 6, why: '2 Seats controlled and 2 cities in their Fiefs' })
    expect(wardenScore(bare(warden()), 'red')).toBeUndefined()
  })
})

describe("the Warden's Resolution", () => {
  it('records both sides, the titles of the Seats not on the map among what a failure scraps', () => {
    const { state, cluster } = fief()
    const kinds = (completed: boolean): string[] => FATE_ACTS.warden[2]!.resolve!(state, 'red', completed).map((e) => e.kind)
    expect(kinds(true)).toEqual(['gain', 'to-court-deck', 'scrap'])
    const failed = FATE_ACTS.warden[2]!.resolve!(state, 'red', false)
    expect(failed[0]).toEqual({ kind: 'scrap', cards: [CLAIMS_OF_NOBILITY], named: 'Claims of Nobility' })
    const titles = failed[1]!
    expect(titles.kind).toBe('custom')
    expect('cards' in titles && titles.cards).not.toContain(LORD_TITLES[cluster]!.id)
    expect('cards' in titles && titles.cards).toHaveLength(5)
    expect(failed.at(-1)).toMatchObject({ kind: 'to-court-deck', cards: ['f16-15', 'f16-16'] })
  })
})

describe('whole games with a Warden', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** What a player with the card or a Seat does: claims when they can, taxes, and attacks where it is harm. */
  function claiming(state: GameState, faction: FactionId, actions: readonly Action[], random: () => number): Action | undefined {
    const pick = (from: readonly Action[]): Action | undefined => from[Math.floor(random() * from.length)]
    const claim = actions.find(isClaim)
    if (claim !== undefined && random() < 0.8) return claim
    const tax = actions.find((a) => a.type === 'action/take' && a['action'] === 'Tax')
    if (tax !== undefined && random() < 0.5) return tax
    const harm = actions.filter(
      (a) => a.type === 'battle/target' && harmProvokes(state, faction, a['enemy'] as ColorId, a['system'] as SystemId) !== undefined,
    )
    return harm.length > 0 && random() < 0.8 ? pick(harm) : undefined
  }

  /** A player who answers at random, chooses the Warden when they can, and leans on battles. */
  function player(state: GameState, ask: { readonly faction: FactionId; readonly actions: readonly Action[] }, random: () => number): Action {
    const steered = claiming(state, ask.faction, ask.actions, random)
    if (steered !== undefined) return steered
    const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    // The board a gain opens is left as it is, so that a game goes on to what these are for.
    const done = ask.actions.find((a) => a.type === 'resources/arrange-done')
    if (done !== undefined) return done
    const call = of('campaign/summit-call')[0]
    if (call !== undefined) return of('action/skip')[0] ?? call
    const fate = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'warden')
    if (fate !== undefined) return fate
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

  // What every table is asked to show, and what only the two-player games are many enough for.
  const ALWAYS = ['wardens', 'attached', 'crises', 'seats', 'scored']
  it.each([
    [2, 19, 50],
    [3, 1, 12],
    [4, 1, 10],
  ])('%i players play on into Act II; every Seat stands on a city in its cluster, and every save replays', (players, first, last) => {
    const seen = { wardens: 0, attached: 0, crises: 0, seats: 0, returned: 0, harmed: 0, taken: 0, scored: 0 }
    const seats = SEATS.slice(0, players)
    for (let seed = first; seed <= last; seed++) {
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      for (let i = 0; i < 30000 && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !atActThree(r); i++) {
        const answer = player(r.state, r.continue, random)
        if (answer.type === 'campaign/claim-fief') answer['forced'] === true ? (seen.crises += 1) : (seen.attached += 1)
        r = applyExternal(r, answer, registry)
        const held = campaignState(r.state).seats
        if (held === undefined) continue
        // Every Seat is above a city in its cluster, and the card is held once or attached once.
        expect(seatsOnMap(r.state), `seed ${seed}`).toHaveLength(Object.keys(held).length)
        for (const seat of seatsOnMap(r.state)) expect(system(seat.system).cluster).toBe(seat.cluster)
        const holders = r.state.factions.filter((f) => hasLore(r.state, f, CLAIMS_OF_NOBILITY)).length
        const attached = row(r.state).filter((n) => attachedCards(r.state, n).includes(CLAIMS_OF_NOBILITY)).length
        const at = r.state.courtCards.at.get(CLAIMS_OF_NOBILITY) ?? ''
        // Or scrapped, by the Resolution card of a Warden who failed.
        const elsewhere = /court:(slot|deck|discard)/.test(at) || at === COURT_SCRAP ? 1 : 0
        expect(holders + attached + elsewhere, `seed ${seed}`).toBe(1)
      }
      expect(actTwoOver(r), `seed ${seed}`).toBe(true)
      const holder = r.state.factions.find((f) => campaignState(r.state).fates[f] === 'warden')
      if (holder !== undefined) {
        seen.wardens += 1
        expect(resolutionOf(r.state, holder, 2)).toMatchObject({ act: 2, fate: 'warden' })
      }
      for (const line of r.state.log) {
        if (/ placed the Seat of Cluster /.test(line)) seen.seats += 1
        if (/^The Seat of Cluster \d was returned/.test(line)) seen.returned += 1
        if (/^Feudal Law: /.test(line)) seen.harmed += 1
        if (/ also took Claims of Nobility/.test(line)) seen.taken += 1
        if (/ advanced their objective \d+ for .*in their Fiefs/.test(line)) seen.scored += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    for (const [what, n] of Object.entries(seen)) {
      if (players === 2 || ALWAYS.includes(what)) expect(n, `${what} of ${JSON.stringify(seen)}`).toBeGreaterThan(0)
    }
  }, 120000)
})
