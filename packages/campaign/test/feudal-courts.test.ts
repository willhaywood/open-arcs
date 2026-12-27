/**
 * The Warden kept for Act III (`feudal-courts.ts`), PR L8 of docs/30: the setup; the two grand
 * ambitions; the Court tokens of Feudal Courts, placed, refused to a stranger, kept by a Vassal,
 * returned by a Lord and with their Seat; a Ransack in the Fief and out of it; the edict Lords Gain
 * Power in cluster order, with each of its answers; and both sides of the Act II Resolution card.
 * The cards that one carries over are in `warden-cards.test.ts`.
 */

import {
  CLAIMS_OF_NOBILITY,
  CourtPile,
  FEAST_DAY,
  GUILD_FAIR,
  Location,
  PLANET_EATER_LOOSE,
  ResourceSlot,
  UNHANDLED,
  WARDENS_LEVY,
  advance,
  applyExternal,
  bargainSlots,
  canSecure,
  contentsOf,
  influenceSlots,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COURT_SCRAP,
  FATE,
  FATE_ACTS,
  FEUDAL_COURTS,
  FEUDAL_LAW,
  LORDS_GAIN_POWER,
  LORD_TITLES,
  SEATS_AND_FIEFS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  courtTokenAt,
  edictInForce,
  fatesForSeats,
  grandAmbitionsNow,
  isBuilt,
  placeableTokens,
  resolutionOf,
  slotOfToken,
  withCampaignState,
} from '../src/index.js'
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
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

const LAWS = [SEATS_AND_FIEFS, FEUDAL_LAW]

/** `act` with red the Warden, no piece on the map, no Guild card held, and four Guild cards in the Court. */
function table(act = 3, rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of r.state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  let state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act,
    chapter: 1,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(SEATS.map((f) => [f, 0])),
    initiativeOrder: SEATS,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  // Cards that ask nothing as they are secured.
  for (const [i, card] of ['bc01', 'bc02', 'bc07', 'bc09'].entries()) state = row(state, i + 1, card)
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'warden', yellow: 'overlord' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    laws: LAWS,
    edicts: [],
    seats: {},
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.warden[3]!.setUp(state, 'red', STOP)
const act = (): GameState => setUp(table()).state

/** A Court card in a slot of the row, with what was there under the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}

/** `n` pieces of a color from its supply in a system, damaged if asked. */
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const cityIn = (state: GameState, color: ColorId, s: SystemId): string =>
  contentsOf(state.figures, Location.system(s)).find((id) => id.startsWith(`${color}/City/`))!

/** `n` of a player's agents on a Court card. */
function agents(state: GameState, color: FactionId, slot: number, n = 1): GameState {
  let { figures } = state
  const ids = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Agent').slice(0, n)
  for (const id of ids) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}
const agentsOn = (state: GameState, slot: number): string[] =>
  contentsOf(state.figures, Location.court(slot)).map((id) => parseFigureId(id).color).sort()
const agentsIn = (state: GameState, where: string, color: FactionId): number =>
  contentsOf(state.figures, where).filter((id) => id.startsWith(`${color}/Agent/`)).length

/** The planets of the clusters used here. */
const SEAT = '2-Arrow'
const BESIDE = '2-Crescent'
const THIRD = '2-Hex'

/** A player Lord of a cluster, from a city in a planet of it with 2 ships. */
function lord(state: GameState, color: FactionId, s: SystemId): GameState {
  const next = put(put(state, color, 'City', s), color, 'Ship', s, 2)
  return withCampaignState(next, { seats: { ...campaignState(next).seats, [systemInfo(s).cluster]: cityIn(next, color, s) } })
}
/** Red Lord of cluster 2, with yellow and blue their Vassals there, and white a stranger. */
const fief = (state = act()): GameState => put(put(lord(state, 'red', SEAT), 'yellow', 'City', BESIDE), 'blue', 'City', THIRD)
/** The Court token of a cluster in a slot. */
const token = (state: GameState, slot: number, cluster = 2): GameState =>
  withCampaignState(state, { courts: { ...campaignState(state).courts, [slot]: cluster } })

const influence = (state: GameState, faction: FactionId, slot = 1): RuleResult =>
  run({ ...state, current: faction }, { type: 'action/influence', faction, slot, then: STOP })
const secure = (state: GameState, faction: FactionId, slot = 1): RuleResult =>
  run({ ...state, current: faction }, { type: 'action/secure', faction, slot, then: STOP })

describe('the Warden kept for Act III', () => {
  it('is built from version 52, with an objective, a law and an edict to read', () => {
    expect([51, 52].map((v) => isBuilt('warden', 3, v))).toEqual([false, true])
    expect(FATE.warden.last).toEqual({
      objective: 'Return to the Old Ways',
      cards: [],
      laws: [{ id: FEUDAL_COURTS, name: 'Feudal Courts' }],
      edicts: [{ id: LORDS_GAIN_POWER, name: 'Lords Gain Power' }],
    })
  })

  it('sets up with the law and the edict, no token placed, the Seats where they were and no objective marker', () => {
    const state = lord(table(), 'blue', SEAT)
    const r = setUp(state)
    const after = campaignState(r.state)
    expect(after.laws).toEqual([...LAWS, FEUDAL_COURTS])
    expect(after.edicts).toEqual([LORDS_GAIN_POWER])
    expect(after.courts).toEqual({})
    expect(after.seats).toEqual(campaignState(state).seats)
    expect(after.objectives).toEqual({})
    expect(said(state, r.state)).toEqual([
      'red is the Warden: Return to the Old Ways',
      'The 6 Court tokens were placed beside the Court',
      'The law Feudal Courts and the edict Lords Gain Power were added to the rules booklet',
    ])
  })
})

describe('their grand ambitions', () => {
  const met = (state: GameState): boolean[] => grandAmbitionsNow(state, 'red')!.map((t) => t.met)

  it('are more Fiefs than each Rival, where none against none is not enough', () => {
    const state = act()
    expect(met(state)[0]).toBe(false)
    const one = lord(state, 'red', SEAT)
    expect(met(one)[0]).toBe(true)
    const tied = lord(one, 'blue', '3-Arrow')
    expect(met(tied)[0]).toBe(false)
    // Each Rival has fewer, whatever they have together.
    expect(met(lord(lord(tied, 'yellow', '4-Arrow'), 'red', '5-Arrow'))[0]).toBe(true)
    expect(grandAmbitionsNow(tied, 'red')![0]!.why).toBe('Lord of 1 Fief, and no Rival of more than 1')
  })

  it("are control of more Seats than the chapter's number, whoever the Lord is", () => {
    const state = put(lord(lord(act(), 'red', SEAT), 'blue', '3-Arrow'), 'red', 'Ship', '3-Arrow', 3)
    expect([1, 2].map((chapter) => met({ ...state, chapter })[1])).toEqual([true, false])
    expect(grandAmbitionsNow({ ...state, chapter: 2 }, 'red')![1]!.why).toBe('2 Seats controlled in chapter 2, which takes 3')
  })
})

describe('Feudal Courts', () => {
  it('asks a Lord or a Vassal who influences an empty card for the token of their Fief', () => {
    for (const who of ['red', 'yellow'] as const) {
      const r = influence(fief(), who)
      expect(askedOf(r)).toBe(who)
      expect(labels(r)).toEqual(['Place the Court token of Cluster 2', 'Place no Court token'])
      const placed = chose(r, 'Place the Court token of Cluster 2')
      expect(courtTokenAt(placed.state, 1)).toBe(2)
      expect(slotOfToken(placed.state, 2)).toBe(1)
      expect(agentsOn(placed.state, 1)).toEqual([who])
      expect(stopped(placed)).toBe(true)
      const none = chose(r, 'Place no Court token')
      expect(campaignState(none.state).courts).toEqual({})
      expect([agentsOn(none.state, 1), stopped(none)]).toEqual([[who], true])
    }
  })

  it('asks for one of several, and never for one on another card', () => {
    const state = lord(put(fief(), 'red', 'City', '3-Crescent'), 'blue', '3-Arrow')
    expect(placeableTokens(state, 'red')).toEqual([2, 3])
    expect(labels(influence(state, 'red'))).toEqual([
      'Place the Court token of Cluster 2',
      'Place the Court token of Cluster 3',
      'Place no Court token',
    ])
    expect(placeableTokens(token(state, 4), 'red')).toEqual([3])
  })

  it('asks nothing of a stranger, for a card with agents, for one with a token, or for the Council', () => {
    const asksNone = (state: GameState, who: FactionId, slot = 1): void => {
      const r = influence(state, who, slot)
      expect([stopped(r), agentsOn(r.state, slot).includes(who)]).toEqual([true, true])
    }
    asksNone(fief(), 'white')
    asksNone(agents(fief(), 'white', 1), 'red')
    // The agents have gone and the token stays, as it is of the slot.
    asksNone(token(lord(put(fief(), 'red', 'City', '3-Crescent'), 'blue', '3-Arrow'), 1), 'red')
    asksNone(fief(), 'red', 0)
    // And there is no such law in Act II, or in an Act III with nobody the Warden.
    asksNone(fief(table()), 'red')
  })

  it("keeps the card for its Fief's Lord and Vassals, to influence and to secure", () => {
    const state = token(agents(agents(fief(), 'white', 1, 2), 'yellow', 2), 1)
    expect(influenceSlots(state, 'white')).not.toContain(1)
    for (const who of ['red', 'yellow', 'blue'] as const) expect(influenceSlots(state, who)).toContain(1)
    expect(canSecure(state, 'white', 1)).toBe(false)
    expect(canSecure(token(agents(fief(), 'yellow', 1), 1), 'yellow', 1)).toBe(true)
    const menu = run({ ...state, current: 'white' }, { type: 'action/take', faction: 'white', action: 'Influence', then: STOP })
    expect(actions(menu).filter((a) => a.type === 'action/influence').map((a) => a['slot'])).toEqual([0, 2, 3, 4])
    // Dealmakers gives a card to the rival who leads on it, and white may not have this one.
    expect(bargainSlots(state, 'red').map((b) => b.slot)).toEqual([2])
    // A stranger's agents still count for who has the most.
    expect(canSecure(agents(state, 'yellow', 1), 'yellow', 1)).toBe(false)
  })

  it('opens it again to one who becomes a Vassal, and shuts it to one who is no longer', () => {
    const state = token(fief(), 1)
    expect(influenceSlots(put(state, 'white', 'City', THIRD), 'white')).toContain(1)
    const home = { ...state, figures: move(state.figures, cityIn(state, 'yellow', BESIDE), Location.reserve('yellow')) }
    expect(influenceSlots(home, 'yellow')).not.toContain(1)
  })

  it("secured by the Lord returns the token and every Vassal's agents, and captures a stranger's", () => {
    let state = token(agents(agents(agents(agents(fief(), 'red', 1, 3), 'yellow', 1, 2), 'blue', 1), 'white', 1), 1)
    state = token(state, 3, 4)
    const home = (['yellow', 'blue', 'white'] as const).map((f) => agentsIn(state, Location.reserve(f), f))
    const r = secure(state, 'red')
    expect(locationOf(r.state.courtCards, 'bc01')).toBe(CourtPile.secured('red'))
    expect(campaignState(r.state).courts).toEqual({ 3: 4 })
    expect((['yellow', 'blue', 'white'] as const).map((f, i) => agentsIn(r.state, Location.reserve(f), f) - home[i]!)).toEqual([2, 1, 0])
    expect((['yellow', 'blue', 'white'] as const).map((f) => agentsIn(r.state, Location.captives('red'), f))).toEqual([0, 0, 1])
    expect(r.state.log).toContain(
      'Feudal Courts: the Court token of Cluster 2 was returned as its Lord took the card, and 3 agents of their Vassals went home',
    )
  })

  it('secured by a Vassal leaves the token for the next card, and captures as ever', () => {
    const state = token(agents(agents(agents(fief(), 'yellow', 1, 3), 'red', 1), 'blue', 1), 1)
    const r = secure(state, 'yellow')
    expect(locationOf(r.state.courtCards, 'bc01')).toBe(CourtPile.secured('yellow'))
    expect(courtTokenAt(r.state, 1)).toBe(2)
    expect((['red', 'blue'] as const).map((f) => agentsIn(r.state, Location.captives('yellow'), f))).toEqual([1, 1])
    expect(contentsOf(r.state.courtCards, CourtPile.slot(1))).toHaveLength(1)
    expect(influenceSlots(r.state, 'white')).not.toContain(1)
  })

  it('goes back with its Seat, and only that one', () => {
    const state = token(token(lord(fief(), 'blue', '3-Arrow'), 1), 2, 3)
    const gone = { ...state, figures: move(state.figures, cityIn(state, 'red', SEAT), Location.reserve('red')) }
    const r = run(gone, STOP)
    expect(campaignState(r.state).courts).toEqual({ 2: 3 })
    expect(said(gone, r.state)).toEqual([
      `The Seat of Cluster 2 was returned with its city: red is no longer ${LORD_TITLES[2]!.name}`,
      'The Court token of Cluster 2 was returned with its Seat',
    ])
    expect(influenceSlots(r.state, 'white')).toContain(1)
  })

  it('stays, with the agents, where Planet-Eater Loose does', () => {
    const state = token(agents(agents(row(fief(), 1, PLANET_EATER_LOOSE), 'red', 1, 2), 'yellow', 1), 1)
    const of = (hits: number): GameState =>
      readOn(run({ ...state, current: 'red' }, { type: 'action/secure', faction: 'red', slot: 1, then: STOP, rolled: true, hits }), registry).state
    const stays = of(0)
    expect([courtTokenAt(stays, 1), agentsOn(stays, 1)]).toEqual([2, ['red', 'red', 'yellow']])
    expect(agentsIn(of(9), Location.captives('red'), 'yellow')).toBe(0)
    expect(courtTokenAt(of(9), 1)).toBeUndefined()
  })
})

describe('a Ransack of a card with a Court token', () => {
  /** `by` destroys a damaged city of `of`'s in `s` in battle, up to the Ransack or its absence. */
  function razed(state: GameState, by: FactionId, of: FactionId, s: SystemId): RuleResult {
    const rolls = [{ die: 'Skirmish', face: 1 }]
    const pool = { skirmish: 1, assault: 0, raid: 0 }
    const battle = { type: 'battle/reroll', faction: by, system: s, enemy: of, pool, rolls, indices: [], then: STOP, used: [] }
    let r = run({ ...state, current: by }, battle)
    r = answered(r, (a) => a.type === 'battle/hit')
    return answered(r, (a) => a.type === 'battle/finish')
  }
  const slots = (r: RuleResult): unknown[] => actions(r).filter((a) => a.type === 'action/ransack').map((a) => a['slot'])

  /** Red Lord of cluster 2 with its token on the first card, and blue's agents on the first two. */
  const contested = (): GameState => {
    const state = lord(act(), 'red', SEAT)
    return token(agents(agents(agents(state, 'blue', 1), 'blue', 2), 'yellow', 1), 1)
  }

  it('is offered for a city destroyed in the Fief, to anybody, and for no other city', () => {
    const inside = put(put(contested(), 'blue', 'City', BESIDE, 1, true), 'white', 'Ship', BESIDE, 3)
    expect(slots(razed(inside, 'white', 'blue', BESIDE))).toEqual([1, 2])
    const outside = put(put(contested(), 'blue', 'City', '3-Arrow', 1, true), 'white', 'Ship', '3-Arrow', 3)
    expect(slots(razed(outside, 'white', 'blue', '3-Arrow'))).toEqual([2])
  })

  it("by the Lord returns the token and the Vassals' agents, and by another leaves it", () => {
    const cities = put(put(contested(), 'blue', 'City', BESIDE, 1, true), 'yellow', 'City', THIRD)
    const lords = answered(razed(put(cities, 'red', 'Ship', BESIDE, 3), 'red', 'blue', BESIDE), (a) => a['slot'] === 1).state
    expect(courtTokenAt(lords, 1)).toBeUndefined()
    // Yellow is still a Vassal. Blue lost their last city there, so is not one, and loses theirs.
    expect((['yellow', 'blue'] as const).map((f) => agentsIn(lords, Location.trophies('red'), f))).toEqual([0, 1])
    const strangers = answered(razed(put(cities, 'white', 'Ship', BESIDE, 3), 'white', 'blue', BESIDE), (a) => a['slot'] === 1).state
    expect(courtTokenAt(strangers, 1)).toBe(2)
    expect((['yellow', 'blue'] as const).map((f) => agentsIn(strangers, Location.trophies('white'), f))).toEqual([1, 1])
  })
})

describe('Lords Gain Power', () => {
  const edict = (state: GameState): RuleResult => run(state, { type: 'campaign/lords-gain-power', then: STOP })

  it('pays the Lord of each Fief 3 Power in cluster order, and a Lord of two twice', () => {
    const state = lord(lord(lord(act(), 'red', '5-Arrow'), 'blue', '3-Arrow'), 'red', SEAT)
    const r = edict(state)
    expect(stopped(r)).toBe(true)
    expect(SEATS.map((f) => r.state.power[f])).toEqual([6, 0, 3, 0])
    expect(said(state, r.state)).toEqual([
      `Lords Gain Power: red gained 3 Power as ${LORD_TITLES[2]!.name}`,
      `Lords Gain Power: blue gained 3 Power as ${LORD_TITLES[3]!.name}`,
      `Lords Gain Power: red gained 3 Power as ${LORD_TITLES[5]!.name}`,
    ])
  })

  it('says so with no Lord', () => {
    const state = act()
    expect(said(state, edict(state).state)).toEqual(['Lords Gain Power: nobody is Lord of a Fief'])
  })

  it('lets a Lord influence the card with their token, secure it, or do neither', () => {
    const state = token(agents(agents(fief(), 'red', 1, 2), 'yellow', 1), 1)
    const r = edict(state)
    expect([askedOf(r), r.state.power['red']]).toEqual(['red', 3])
    expect(labels(r)).toEqual(['Influence Loyal Engineers', 'Secure Loyal Engineers', 'Do neither'])
    expect(prompt(r)).toContain(LORD_TITLES[2]!.name)

    const more = chose(r, 'Influence Loyal Engineers')
    expect([agentsOn(more.state, 1), stopped(more)]).toEqual([['red', 'red', 'red', 'yellow'], true])

    const taken = chose(r, 'Secure Loyal Engineers')
    expect([locationOf(taken.state.courtCards, 'bc01'), stopped(taken)]).toEqual([CourtPile.secured('red'), true])
    expect(courtTokenAt(taken.state, 1)).toBeUndefined()

    const neither = chose(r, 'Do neither')
    expect([agentsOn(neither.state, 1), stopped(neither)]).toEqual([['red', 'red', 'yellow'], true])
    expect(neither.state.log.at(-1)).toBe('red left the Court as it was (Lords Gain Power)')
  })

  it('offers no secure without the most agents, and no influence without an agent in supply', () => {
    const tied = token(agents(agents(fief(), 'red', 1), 'yellow', 1), 1)
    expect(labels(edict(tied))).toEqual(['Influence Loyal Engineers', 'Do neither'])
    const spent = token(agents(fief(), 'red', 2, 10), 1)
    expect(agentsIn(spent, Location.reserve('red'), 'red')).toBe(0)
    expect([stopped(edict(spent)), edict(spent).state.power['red']]).toEqual([true, 3])
  })

  it("asks the Lords in cluster order, each with their own Fief's card, and takes the edict between the 75th and 85th", () => {
    const state = token(token(lord(lord(act(), 'blue', '3-Arrow'), 'red', SEAT), 4), 2, 3)
    const first = edict(state)
    expect([askedOf(first), actions(first)[0]!['slot']]).toEqual(['red', 4])
    const second = chose(first, 'Do neither')
    expect([askedOf(second), actions(second)[0]!['slot']]).toEqual(['blue', 2])
    expect(stopped(chose(second, 'Do neither'))).toBe(true)
    // And as an edict of the campaign, by its card.
    let all = run(state, { type: 'campaign/edicts', then: STOP })
    for (let i = 0; i < 30 && !stopped(all); i++) {
      all = answered(all, (a) => a['label'] === 'Do neither' || !actions(all).some((b) => b['label'] === 'Do neither'))
    }
    expect(stopped(all)).toBe(true)
    expect(all.state.log.filter((l) => l.startsWith('Lords Gain Power: '))).toHaveLength(2)
  })

  it('is not in force in Act II', () => {
    expect(edictInForce(table(), LORDS_GAIN_POWER)).toBe(false)
  })
})

describe("the Warden's Act II Resolution card", () => {
  const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
  /** The end of Act II with `left` on the marker, red holding Claims of Nobility and one Seat on the map. */
  const resolved = (left: number, rulesVersion?: number): GameState => {
    const state = lord(table(2, rulesVersion), 'blue', '3-Arrow')
    const lores = { ...state.lores, red: [CLAIMS_OF_NOBILITY] }
    return resolveFate(withCampaignState({ ...state, lores }, { objectives: { red: left } }), 'red')
  }

  it("completed: Warden's Levy, and the 2 Feast Days join the Court deck", () => {
    const state = resolved(0)
    expect(state.lores['red']).toContain(WARDENS_LEVY)
    expect(state.lores['red']).toContain(CLAIMS_OF_NOBILITY)
    expect([FEAST_DAY, 'f16-14'].map((c) => at(state, c))).toEqual([CourtPile.deck(), CourtPile.deck()])
    expect(['f16-15', 'f16-16'].map((c) => at(state, c))).toEqual([COURT_SCRAP, COURT_SCRAP])
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: true, applied: true })
  })

  it('failed: Claims of Nobility is scrapped, Skirmishers and Sworn Guardians join the Court deck, and a Seat on the map stays', () => {
    const state = resolved(4)
    expect(state.lores['red'] ?? []).toEqual([])
    expect(['f16-15', 'f16-16'].map((c) => at(state, c))).toEqual([CourtPile.deck(), CourtPile.deck()])
    expect([FEAST_DAY, 'f16-14'].map((c) => at(state, c))).toEqual([COURT_SCRAP, COURT_SCRAP])
    expect(Object.keys(campaignState(state).seats ?? {})).toEqual(['3'])
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: false, applied: true })
  })

  it('is only said, and changes nothing, in a game begun before version 52', () => {
    const old = resolved(4, 51)
    expect(old.lores['red']).toEqual([CLAIMS_OF_NOBILITY])
    expect(['f16-15', 'f16-16', FEAST_DAY].map((c) => at(old, c))).toEqual([undefined, undefined, undefined])
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })
})

// Guild Fair's own secures are tested with the Advocate's cards; here, who a token keeps from them.
describe('Guild Fair with a card that has a Court token', () => {
  it('gives it to no stranger, whatever agents they have there', () => {
    let state = token(agents(agents(fief(), 'white', 1, 2), 'yellow', 2, 2), 1)
    state = row(state, 4, GUILD_FAIR)
    const r = readOn(run(rolled(state), { type: 'campaign/court-crises', slots: [4], then: STOP }), registry)
    expect(locationOf(r.state.courtCards, 'bc01')).toBe(CourtPile.slot(1))
    expect(locationOf(r.state.courtCards, 'bc02')).toBe(CourtPile.secured('yellow'))
  })
})
