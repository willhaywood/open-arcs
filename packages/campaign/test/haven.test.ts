/**
 * The Pirate kept for Act III, PR L16 of docs/30 (`haven.ts`): the setup and who may see a Rumor,
 * the two grand ambitions, which are declared, and the last guesses. The cards that put agents on
 * Rumors are in `rumors.test.ts`, and both sides of the Act II Resolution card in
 * `hoard-emptied.test.ts`.
 */

import {
  CourtPile,
  Location,
  PIRATE_HOARD,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  securedCards,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATE_ACTS,
  FOR_THE_HAVEN,
  GRAND_POWER,
  HOARD,
  RUMORS_OF_THE_HAVEN,
  SHARING_RUMORS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  grandAmbitionsNow,
  haven,
  havenKnownTo,
  havenTruths,
  isBuilt,
  lawInForce,
  planetsInPlay,
  resolutionApplies,
  rumored,
  rumorsOf,
  rumorsPlaced,
  seesRumor,
  withCampaignState,
} from '../src/index.js'
import type { Rumor } from '../src/index.js'

/** What chapter 2 pays for one grand ambition, and for both. */
const [ONE, BOTH] = GRAND_POWER[2]!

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
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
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
  return { ...state, figures, resources: register(resources, HOARD), courtCards, damaged: [] }
}

/** Act III with yellow the Pirate kept, before the setup, with `on` resources on their Hoard. */
function table(on: readonly Resource[] = []): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })
  let r: RuleResult = startGame(recordRulesVersion(options), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  const bare = cleared(r.state)
  let { resources } = bare
  for (const type of on) resources = move(resources, supplyOf(resources, type).at(-1)!, HOARD)
  const state: GameState = {
    ...bare,
    resources,
    act: 3,
    chapter: 2,
    declared: [],
    lores: { yellow: [PIRATE_HOARD] },
    outraged: {},
    power: Object.fromEntries(SEATS.map((f) => [f, 0])),
    initiativeOrder: SEATS,
    current: 'yellow',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { red: 'overlord', yellow: 'pirate', blue: 'guardian', white: 'judge' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    laws: [],
    edicts: [],
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.pirate[3]!.setUp(state, 'yellow', STOP)

/** Where these tests put the Rumors: the Haven is the planet of cluster 3 with a Hex. */
const [CLUSTER, SYMBOL, FALSE_ONE, FALSE_TWO] = ['3-Arrow', '5-Hex', '1-Hex', '4-Crescent'] as const satisfies readonly SystemId[]
const HAVEN: SystemId = '3-Hex'

/** The four Rumors placed, in the order asked. */
function placed(state: GameState, ...where: readonly SystemId[]): RuleResult {
  const planets = where.length === 0 ? [CLUSTER, SYMBOL, FALSE_ONE, FALSE_TWO] : where
  return planets.reduce((r, s) => chose(r, `Place it at ${s}`), setUp(state))
}
const act = (on: readonly Resource[] = []): GameState => placed(table(on)).state

function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}

describe('the Pirate kept for Act III', () => {
  it('is built from version 60, with its cards to read, and so is its Act II Resolution card', () => {
    expect([isBuilt('pirate', 3), isBuilt('pirate', 3, 59)]).toEqual([true, false])
    expect([resolutionApplies('pirate', 2), resolutionApplies('pirate', 2, 59)]).toEqual([true, false])
    const last = FATE.pirate.last!
    expect(last.objective).toBe("Laugh at Your Rivals' Folly")
    expect(last.laws?.map(({ id }) => id)).toEqual([RUMORS_OF_THE_HAVEN])
    expect(last.summits?.map(({ id }) => id)).toEqual([SHARING_RUMORS])
    expect(last.toCourt?.map(({ id }) => id)).toEqual(['f12-09', 'f12-10'])
    expect(FATE.pirate.gained?.map(({ id }) => id)).toEqual(['f12-05'])
    expect(FATE.pirate.toCourt?.map(({ id }) => id)).toEqual(['f12-06', 'f12-07'])
  })

  it('shuffles the two Rumors Spread into the Court deck, and adds its two cards to the booklet', () => {
    const before = table()
    const deck = contentsOf(before.courtCards, CourtPile.deck())
    const { state } = setUp(before)
    const after = contentsOf(state.courtCards, CourtPile.deck())
    expect([...after].sort()).toEqual([...deck, 'f12-09', 'f12-10'].sort())
    expect(state.rng).not.toEqual(before.rng)
    expect([lawInForce(state, RUMORS_OF_THE_HAVEN), lawInForce(state, SHARING_RUMORS)]).toEqual([true, true])
    expect(campaignState(state).objectives).toEqual({})
    expect(said(before, state)).toEqual([
      "yellow is the Pirate: Laugh at Your Rivals' Folly",
      'Two Rumors Spread were shuffled into the Court deck',
      'Rumors of the Haven and Sharing Rumors were added to the rules booklet',
    ])
  })

  it('has the Pirate place the four, each on another planet, and tells them their Haven once it is made', () => {
    let r = setUp(table())
    const planets = planetsInPlay(r.state)
    const prompts: (string | undefined)[] = []
    for (const [i, s] of [CLUSTER, SYMBOL, FALSE_ONE, FALSE_TWO].entries()) {
      expect(askedOf(r)).toBe('yellow')
      expect(actions(r)).toHaveLength(planets.length - i)
      prompts.push(prompt(r))
      r = chose(r, `Place it at ${s}`)
    }
    expect(stopped(r)).toBe(true)
    expect(prompts).toEqual([
      'Rumor 1 of 4: Your Haven is in the cluster of the planet you choose',
      'Rumor 2 of 4: Your Haven has the symbol of the planet you choose',
      `Rumor 3 of 4: Place a False Rumor. Your Haven is ${HAVEN}`,
      `Rumor 4 of 4: Place a False Rumor. Your Haven is ${HAVEN}`,
    ])
  })

  it('reads the Haven from the two True Rumors, one of which may be on it', () => {
    expect(haven(act())).toBe(HAVEN)
    const at = placed(table(), HAVEN, SYMBOL, FALSE_ONE, FALSE_TWO).state
    expect(haven(at)).toBe(HAVEN)
    // And a False one may be.
    expect(haven(placed(table(), CLUSTER, SYMBOL, HAVEN, FALSE_TWO).state)).toBe(HAVEN)
  })

  it('says where they are and not which is which, in the state as in the log', () => {
    const before = setUp(table())
    const { state } = placed(table())
    const inOrder = state.board.systems.filter((s) => ([CLUSTER, SYMBOL, FALSE_ONE, FALSE_TWO] as SystemId[]).includes(s))
    expect(rumorsPlaced(state).map((r) => r.system)).toEqual(inOrder)
    expect(rumorsOf(state)?.placing).toBeUndefined()
    const [first, second, third, fourth] = inOrder
    expect(said(before.state, state)).toEqual([`yellow placed 4 Rumors face down, at ${first}, ${second}, ${third} and ${fourth}`])
    expect(state.log.join(' ')).not.toMatch(new RegExp(`Haven is|${HAVEN}`))
  })

  it('refuses a planet with a Rumor already, a gate, and anyone else', () => {
    const r = chose(setUp(table()), `Place it at ${CLUSTER}`)
    const place = (over: object): (() => RuleResult) => () =>
      run(r.state, { type: 'campaign/rumor-place', faction: 'yellow', face: 'symbol', system: SYMBOL, then: STOP, ...over })
    expect(place({ system: CLUSTER })).toThrow(/cannot be placed/)
    expect(place({ system: '3-Gate' })).toThrow(/cannot be placed/)
    expect(place({ face: 'false' })).toThrow(/no such Rumor/)
    expect(place({ faction: 'blue' })).toThrow(/no such Rumor/)
  })
})

describe('who may look at a Rumor', () => {
  const at = (state: GameState, s: SystemId): Rumor => rumorsPlaced(state).find((r) => r.system === s)!
  const seers = (state: GameState, s: SystemId): FactionId[] => SEATS.filter((f) => seesRumor(state, f, at(state, s)))

  it('the Pirate at any, and a Rival at one with an agent of theirs on it', () => {
    const state = put(act(), 'blue', 'Agent', CLUSTER)
    expect(rumored(state)).toBe('yellow')
    expect(seers(state, CLUSTER)).toEqual(['yellow', 'blue'])
    expect(seers(state, SYMBOL)).toEqual(['yellow'])
    // A ship there shows nobody anything.
    expect(seers(put(state, 'red', 'Ship', SYMBOL), SYMBOL)).toEqual(['yellow'])
  })

  it('everyone at one face up', () => {
    const state = act()
    const up = withCampaignState(state, {
      rumors: { ...rumorsOf(state)!, placed: rumorsPlaced(state).map((r) => (r.system === FALSE_ONE ? { ...r, up: true } : r)) },
    })
    expect(seers(up, FALSE_ONE)).toEqual(SEATS)
  })

  it('whoever sees both True Rumors knows the Haven', () => {
    const one = put(act(), 'blue', 'Agent', CLUSTER)
    expect([havenKnownTo(one, 'yellow'), havenKnownTo(one, 'blue')]).toEqual([HAVEN, undefined])
    expect(havenKnownTo(put(one, 'blue', 'Agent', SYMBOL), 'blue')).toBe(HAVEN)
  })
})

describe('the grand ambitions', () => {
  const TWO: readonly Resource[] = ['Fuel', 'Relic']
  const now = (state: GameState): { met: boolean; why: string }[] => grandAmbitionsNow(state, 'yellow')!.map(({ met, why }) => ({ met, why }))
  const score = (state: GameState): RuleResult => run(state, { type: 'ambition/score', then: STOP })
  const BOTH_SAID = 'Declare both: no Rival piece there, and a Loyal piece there'
  const EMPTY = 'Declare that no Rival piece is there'
  const HELD = 'Declare that a Loyal piece is there'
  const NOTHING = 'Declare nothing'
  const declaring = (r: RuleResult): boolean => actions(r)[0]?.type === 'campaign/haven-declare'

  it('show the table the Hoard alone, and never whether a declaration would be true', () => {
    expect(now(act(['Fuel']))).toEqual([
      { met: false, why: '1 resource on the Pirate Hoard' },
      { met: false, why: '1 resource on the Pirate Hoard' },
    ])
    const open = { met: true, why: 'theirs to declare, with 2 resources on the Pirate Hoard' }
    for (const state of [act(TWO), put(act(TWO), 'yellow', 'Ship', HAVEN), put(act(TWO), 'blue', 'Ship', HAVEN)]) {
      expect(now(state)).toEqual([open, open])
    }
  })

  it('are not asked about with fewer than 2 resources on the Hoard', () => {
    const r = score(put(act(['Fuel']), 'yellow', 'Ship', HAVEN))
    expect(declaring(r)).toBe(false)
    expect(r.state.power['yellow']).toBe(0)
    expect(r.state.log).toContain('yellow fulfilled neither grand ambition: 1 resource on the Pirate Hoard')
  })

  it('offer each declaration only when it is true', () => {
    const state = act(TWO)
    const offers = (s: GameState): string[] => labels(score(s))
    expect(offers(state)).toEqual([EMPTY, NOTHING])
    expect(offers(put(state, 'yellow', 'Ship', HAVEN))).toEqual([BOTH_SAID, EMPTY, HELD, NOTHING])
    expect(offers(put(put(state, 'yellow', 'City', HAVEN), 'blue', 'Ship', HAVEN))).toEqual([HELD, NOTHING])
    // With neither true they are asked all the same, so that no Rival learns that it is so.
    const neither = score(put(state, 'blue', 'Ship', HAVEN))
    expect(labels(neither)).toEqual([NOTHING])
    expect([askedOf(neither), prompt(neither)]).toEqual([
      'yellow',
      `Your Haven is ${HAVEN}. There is nothing you could truthfully declare about it`,
    ])
    const ask = { type: 'campaign/haven-declare', faction: 'yellow', then: STOP }
    expect(() => applyExternal(neither, { ...ask, says: 'empty' }, registry)).toThrow()
    expect(() => run(neither.state, { ...ask, says: 'empty' })).toThrow(/cannot truthfully declare/)
  })

  it("count a player's agents and tokens as pieces, and no one's Imperial, Free or Blight", () => {
    const truths = (color: ColorId, piece: string): object => havenTruths(put(act(TWO), color, piece, HAVEN), 'yellow')
    // A Rival's agent on a Rumor in the Haven's system spoils it, and is no piece of the Pirate's.
    expect(truths('blue', 'Agent')).toEqual({ empty: false, held: false })
    expect(truths('yellow', 'Agent')).toEqual({ empty: true, held: true })
    for (const [color, piece] of [['empire', 'Ship'], ['free', 'City'], ['blights', 'Blight']] as const) {
      expect(truths(color, piece), color).toEqual({ empty: true, held: false })
    }
  })

  it('pay for one declared, for both, and for none', () => {
    const state = put(act(TWO), 'yellow', 'Ship', HAVEN)
    const said = (label: string): GameState => {
      const r = chose(score(state), label)
      // One answer is for both.
      expect(declaring(r)).toBe(false)
      return r.state
    }
    const both = said(BOTH_SAID)
    expect(both.power['yellow']).toBe(BOTH)
    expect(both.log).toContain(
      `yellow fulfilled both grand ambitions for ${BOTH} Power: declared that no Rival piece is in the Haven, and declared that a Loyal piece is in the Haven`,
    )
    const empty = said(EMPTY)
    expect(empty.power['yellow']).toBe(ONE)
    expect(empty.log).toContain(
      `yellow fulfilled one grand ambition for ${ONE} Power: declared that no Rival piece is in the Haven. Not the other: nothing declared of a Loyal piece there`,
    )
    expect(said(HELD).power['yellow']).toBe(ONE)
    const none = said(NOTHING)
    expect(none.power['yellow']).toBe(0)
    expect(none.log).toContain('yellow fulfilled neither grand ambition: nothing declared of the Haven')
    // Nothing said names the Haven.
    for (const s of [both, empty, none]) expect(s.log.join('\n')).not.toContain(HAVEN)
  })

  it("count the Hoard as the scoring began, before a Rival's Cartel takes from it", () => {
    const state = act(['Material', 'Material'])
    const cartel = CourtPile.secured('blue')
    const { courtCards } = state
    const held = { ...state, courtCards: courtCards.at.has('bc03') ? move(courtCards, 'bc03', cartel) : place(courtCards, ['bc03'], cartel) }
    const r = score(held)
    expect(contentsOf(r.state.resources, HOARD)).toEqual([])
    expect(labels(r)).toEqual([EMPTY, NOTHING])
  })
})

describe('the last guesses', () => {
  /** The act's last chapter scored, with ships where they are named. */
  const last = (...ships: readonly (readonly [FactionId, SystemId])[]): GameState =>
    ships.reduce<GameState>((s, [f, at]) => put(s, f, 'Ship', at), {
      ...act(),
      chapter: 4,
      power: { red: 30, yellow: 20, blue: 5, white: 1 },
    })
  const check = (state: GameState): RuleResult => run(state, { type: 'ambition/check-win' })
  const over = (r: RuleResult): boolean => r.continue.kind === 'gameOver'

  it('are each Rival\'s, in turn order, among the planets they control, and a gate is none', () => {
    const state = last(['red', HAVEN], ['blue', FALSE_ONE], ['blue', SYMBOL], ['blue', '2-Gate'])
    const r = check(state)
    expect([askedOf(r), labels(r)]).toEqual(['red', [`Guess ${HAVEN}`, 'Make no guess']])
    expect(prompt(r)).toBe("The Haven: you may guess a planet you control. If it is yellow's Haven, you gain 10 Power and yellow loses 10")
    const next = chose(r, 'Make no guess')
    expect(askedOf(next)).toBe('blue')
    expect([...labels(next)].sort()).toEqual([`Guess ${FALSE_ONE}`, `Guess ${SYMBOL}`, 'Make no guess'].sort())
    expect(over(next)).toBe(false)
    expect(havenKnownTo(next.state, 'blue')).toBeUndefined()
  })

  it('right, the Rival gains 10 Power and the Pirate loses 10', () => {
    const state = last(['red', HAVEN])
    const r = chose(check(state), `Guess ${HAVEN}`)
    expect(over(r)).toBe(true)
    expect(r.state.power).toEqual({ red: 30 + FOR_THE_HAVEN, yellow: 20 - FOR_THE_HAVEN, blue: 5, white: 1 })
    expect(said(state, r.state)).toEqual([
      `The Haven: red guessed ${HAVEN}`,
      'The Haven: blue controls no planet, and has no guess',
      'The Haven: white controls no planet, and has no guess',
      `The Haven: the True Rumors are shown, and yellow's Haven is ${HAVEN}`,
      'The Haven: red guessed it and gained 10 Power, and yellow lost 10',
    ])
    expect(rumorsPlaced(r.state).filter((x) => x.up).map((x) => x.face).sort()).toEqual(['cluster', 'symbol'])
    expect(rumorsOf(r.state)?.known).toBe(HAVEN)
  })

  it('wrong, or not made, the Pirate gains 10, and may win by it', () => {
    const state = last(['red', FALSE_ONE], ['white', HAVEN])
    const wrong = chose(chose(check(state), `Guess ${FALSE_ONE}`), 'Make no guess')
    expect(over(wrong)).toBe(true)
    expect(wrong.state.power).toEqual({ red: 30, yellow: 20 + FOR_THE_HAVEN, blue: 5, white: 1 })
    expect(wrong.state.log).toContain('The Haven: nobody guessed it, and yellow gained 10 Power')
    // With nobody in control of a planet nothing is asked.
    const none = check(last())
    expect(over(none)).toBe(true)
    expect(none.state.power['yellow']).toBe(30)
  })

  it('may leave the Pirate below 0', () => {
    const r = chose(check({ ...last(['red', HAVEN]), power: { red: 0, yellow: 3, blue: 0, white: 0 } }), `Guess ${HAVEN}`)
    expect(r.state.power['yellow']).toBe(-7)
  })

  it('wait for the last chapter, and are made before a final objective is looked at', () => {
    expect(rumorsOf(check({ ...last(['red', HAVEN]), chapter: 3 }).state)?.guesses).toBeUndefined()
    const done = withCampaignState(last(['red', HAVEN]), { objectives: { blue: 0 } })
    expect(askedOf(check(done))).toBe('red')
    // One that ends the campaign in an earlier chapter ends it with no guess made.
    const early = check({ ...done, chapter: 3 })
    expect([over(early), rumorsOf(early.state)?.known]).toEqual([true, undefined])
  })

  it('takes no guess of a planet the Rival does not control, or a second one', () => {
    const r = check(last(['red', FALSE_ONE], ['blue', HAVEN]))
    const guess = (faction: FactionId, system: SystemId): (() => RuleResult) => () => run(r.state, { type: 'campaign/haven-guess', faction, system })
    expect(guess('red', HAVEN)).toThrow(/does not control/)
    expect(guess('yellow', HAVEN)).toThrow(/no guess to make/)
    const next = chose(r, 'Make no guess')
    expect(() => run(next.state, { type: 'campaign/haven-guess', faction: 'red', system: FALSE_ONE })).toThrow(/no guess to make/)
  })
})

describe('the map', () => {
  it('has the systems these tests use', () => {
    expect([CLUSTER, SYMBOL, FALSE_ONE, FALSE_TWO, HAVEN].every((s) => !systemInfo(s).isGate)).toBe(true)
  })
})
