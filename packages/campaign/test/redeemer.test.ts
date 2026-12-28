/**
 * The Redeemer in Act III (docs/30 section 6.3, PR C2; `redeemer.ts`): its setup, what Ire of the
 * Keepers forbids, its final objective's two counts, the Relics it scraps and the Relic Cartel
 * before and after them, and Rebuke of the Keepers with Keeper won, tied, lost and not declared.
 * How a final objective wins is `campaign-end.test.ts`'s.
 */

import {
  CourtPile,
  FARSEERS,
  IRE_OF_THE_KEEPERS,
  Location,
  MERCHANT_LEAGUE,
  PIRATE_HOARD,
  REDEEMER_RELIC_FENCE,
  RELIC_CARTEL,
  ResourceSlot,
  STONE_SPEAKERS,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  courtCard,
  gain,
  guildPreludes,
  isResourceToken,
  mayDeclare,
  move,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  recordRulesVersion,
  register,
  replayGame,
  rules,
  rulesOf,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  DOCTRINAL_FAITH,
  FATE,
  FATE_ACTS,
  LEAGUE,
  REBUKE_OF_THE_KEEPERS,
  REDEEMER_OBJECTIVE,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  edictInForce,
  fatesForSeats,
  isBuilt,
  keeperByEdict,
  keepersRebuke,
  objectiveOf,
  relicsHeld,
  subduedNow,
  withCampaignState,
} from '../src/index.js'
import { atActThree } from './act-one.js'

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

const SCRAP = 'campaign/redeemer-scrap'
const CARTEL_FIRST = 'campaign/redeemer-cartel-first'
const REDEEMER_FIRST = 'campaign/redeemer-first'
const DECLARE = 'campaign/rebuke-declare'
const DONE = 'campaign/redeemer-scrapped'
const SKIP = 'action/skip'

/** Act III with red the Redeemer, before its setup, and nobody holding a resource or a Guild card. */
function table(players = 4): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })), registry)
  while (offered(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { resources, courtCards } = r.state
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of seats) for (const id of securedCards(r.state, f)) courtCards = move(courtCards, id, CourtPile.discard())
  const state = { ...r.state, resources, courtCards, act: 3, chapter: 1, declared: [], ruleChain: [...r.state.ruleChain, 'test-terminal'] }
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'redeemer' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const offered = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])

const setUp = (state: GameState): RuleResult => FATE_ACTS.redeemer[3]!.setUp(state, 'red', STOP)
function answered(r: RuleResult, type: string): RuleResult {
  const answer = actions(r).find((a) => a.type === type)
  if (answer === undefined) throw new Error(`${type} is not offered, among: ${offered(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/** Red the Redeemer, with the setup done. */
const redeemed = (players = 4): GameState => setUp(table(players)).state

const planets = (state: GameState, r: Resource): SystemId[] => state.board.systems.filter((s) => planetResource(state, s) === r)

function given(state: GameState, who: FactionId, r: Resource, n = 1): GameState {
  let { resources } = state
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, who), r).tracker
  return { ...state, resources }
}

/** Relics to a place that is not a slot. */
function relicsTo(state: GameState, where: string, n = 1): GameState {
  let resources = state.resources.contents.has(where) ? state.resources : register(state.resources, where)
  for (const id of supplyOf(resources, 'Relic').slice(0, n)) resources = move(resources, id, where)
  return { ...state, resources }
}

/** A Guild card to a player, from wherever it is or isn't. */
function holding(state: GameState, who: FactionId, card: string): GameState {
  const pile = CourtPile.secured(who)
  const at = state.courtCards.at.has(card)
  return { ...state, courtCards: at ? move(state.courtCards, card, pile) : place(state.courtCards, [card], pile) }
}

const relics = (state: GameState, who: FactionId): number => countResource(state.resources, slotsOf(state, who), 'Relic')
const inTheGame = (state: GameState): number =>
  [...state.resources.at.keys()].filter((id) => isResourceToken(id) && parseResourceToken(id).resource === 'Relic').length

/** Ambitions declared, each with one marker of 5 and 3. */
const declaring = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 })),
})

const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)

/** A system with nothing in it but one fresh piece of each color named. */
function heldBy(state: GameState, s: SystemId, ...pieces: [ColorId, 'Ship' | 'City'][]): GameState {
  let figures = state.figures.contents.has('test:gone') ? state.figures : register(state.figures, 'test:gone')
  for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, 'test:gone')
  const put: string[] = []
  for (const [color, piece] of pieces) {
    const id = contentsOf(figures, Location.reserve(color)).find((f) => parseFigureId(f).piece === piece)!
    figures = move(figures, id, Location.system(s))
    put.push(id)
  }
  return { ...state, figures, damaged: state.damaged.filter((id) => !put.includes(id)) }
}

describe('the Redeemer is built for Act III', () => {
  it('from rules version 36, with an objective, a lore, an edict and a Court card to read', () => {
    expect(isBuilt('redeemer', 3)).toBe(true)
    expect(isBuilt('redeemer', 3, 35)).toBe(false)
    expect(isBuilt('redeemer', 2)).toBe(false)
    expect(FATE.redeemer).toMatchObject({
      objective: 'Subdue the Keepers and Shatter the Relics',
      cards: [IRE_OF_THE_KEEPERS],
      edicts: [{ id: REBUKE_OF_THE_KEEPERS, name: 'Rebuke of the Keepers' }],
      toCourt: [{ id: REDEEMER_RELIC_FENCE, name: 'Relic Fence' }],
    })
    // Act III has no Resolution card.
    expect(FATE_ACTS.redeemer[3]!.resolve).toBeUndefined()
  })
})

describe("the Redeemer's setup", () => {
  it('provokes Relic Outrage, gives Ire, adds the edict and tops the Court deck, at any table', () => {
    expect(REDEEMER_OBJECTIVE).toEqual({ 2: 16, 3: 14, 4: 12 })
    for (const players of [2, 3, 4]) {
      const before = given(given(table(players), 'red', 'Relic'), 'red', 'Fuel')
      const r = setUp(before)
      expect(r.continue).toEqual({ kind: 'then', action: STOP })
      const { state } = r
      expect(outragedResources(state, 'red')).toEqual(['Relic'])
      expect([relics(state, 'red'), countResource(state.resources, slotsOf(state, 'red'), 'Fuel')]).toEqual([0, 1])
      expect(state.lores['red']).toEqual([...(before.lores['red'] ?? []), IRE_OF_THE_KEEPERS])
      expect(edictInForce(before, REBUKE_OF_THE_KEEPERS)).toBe(false)
      expect(edictInForce(state, REBUKE_OF_THE_KEEPERS)).toBe(true)
      expect(contentsOf(state.courtCards, CourtPile.deck())).toEqual([
        REDEEMER_RELIC_FENCE,
        ...contentsOf(before.courtCards, CourtPile.deck()),
      ])
      expect(objectiveOf(state, 'red')).toBe(REDEEMER_OBJECTIVE[players])
      expect(said(before, state)).toEqual([
        'red is the Redeemer: Subdue the Keepers and Shatter the Relics',
        expect.stringMatching(/Outrage|outrage/),
        'red gained Ire of the Keepers',
        'Rebuke of the Keepers joined the Edicts',
        'Relic Fence went on top of the Court deck',
        ...(players === 2 ? ['The Keeper box holds no Relics'] : []),
        `red's objective marker starts at ${REDEEMER_OBJECTIVE[players]}`,
      ])
    }
  })

  it('empties the Keeper box of its Relics with two players, and of nothing else', () => {
    const boxes = ResourceSlot.ambitionBoxes()
    let before = relicsTo(table(2), boxes, 2)
    before = { ...before, resources: move(before.resources, supplyOf(before.resources, 'Psionic')[0]!, boxes) }
    const { state } = setUp(before)
    expect(contentsOf(state.resources, boxes).map((id) => parseResourceToken(id).resource)).toEqual(['Psionic'])
    expect(supplyOf(state.resources, 'Relic')).toHaveLength(supplyOf(before.resources, 'Relic').length + 2)
    expect(state.log).toContain('2 Relics on the Keeper box went back to the supply')
  })
})

describe('Relic Fence', () => {
  it("is the base Court's card by another number", () => {
    expect(rulesOf(REDEEMER_RELIC_FENCE)).toBe('bc24')
    expect(courtCard(REDEEMER_RELIC_FENCE)).toMatchObject({ name: 'Relic Fence', suit: 'Relic', keys: courtCard('bc24').keys })
    const state = given(holding(redeemed(), 'yellow', REDEEMER_RELIC_FENCE), 'yellow', 'Fuel')
    expect(guildPreludes(state, 'yellow')).toContainEqual({ kind: 'relic-fence', card: REDEEMER_RELIC_FENCE, spend: 'Fuel' })
  })
})

describe('Ire of the Keepers', () => {
  it('forbids its holder to declare Keeper, and nothing else', () => {
    const state = redeemed()
    expect(mayDeclare(state, 'red', 'Keeper')).toBe(false)
    expect(mayDeclare(state, 'red', 'Empath')).toBe(true)
    expect(mayDeclare(state, 'yellow', 'Keeper')).toBe(true)
    expect(mayDeclare(table(), 'red', 'Keeper')).toBe(true)
  })

  it('forbids the tax of a Loyal city on a Relic planet they do not control', () => {
    const start = redeemed()
    const [relic, ruled] = planets(start, 'Relic') as [SystemId, SystemId]
    const fuel = planets(start, 'Fuel')[0]!
    // Each has a city of red's. A rival's ship controls the first and the Fuel planet.
    let state = heldBy(start, relic, ['red', 'City'], ['yellow', 'Ship'])
    state = heldBy(state, ruled, ['red', 'City'], ['red', 'Ship'])
    state = heldBy(state, fuel, ['red', 'City'], ['yellow', 'Ship'])
    expect([relic, ruled, fuel].map((s) => rules(state, 'red', s))).toEqual([false, true, false])
    const taxes = (s: GameState): unknown[] => {
      const r = advance({ ...s, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP }, registry)
      return actions(r).filter((a) => a.type === 'action/tax-city').map((a) => a['system'])
    }
    expect(taxes(state)).toEqual(expect.arrayContaining([ruled, fuel]))
    expect(taxes(state)).not.toContain(relic)
    // Without the lore the city can be taxed, as any of a player's own can.
    expect(taxes({ ...state, lores: { ...state.lores, red: [] } })).toContain(relic)
  })
})

/** One step of the scoring, so what follows it is not what is read here. */
const scoring = (state: GameState): RuleResult => registry.get('campaign').perform(state, { type: 'ambition/score' })

describe('Subdue the Keepers', () => {
  it('is 3 when Keeper is not declared, in the action that scores', () => {
    const state = redeemed()
    expect(subduedNow(state, 'red')).toEqual({ by: 3, why: 'Keeper not being declared' })
    for (const at of [state, declaring(state, 'Tycoon')]) {
      const { state: after } = scoring(at)
      expect(objectiveOf(after, 'red')).toBe(9)
      expect(after.log).toContain('red advanced their objective 3 for Keeper not being declared: 9 to go')
    }
  })

  it('is 3 when they win Keeper, and nothing when they tie or lose it', () => {
    const start = declaring(redeemed(), 'Keeper')
    for (const [mine, theirs, to] of [[1, 0, 9], [1, 1, 12], [0, 1, 12], [0, 0, 12]] as const) {
      const state = given(given(start, 'red', 'Relic', mine), 'yellow', 'Relic', theirs)
      expect(subduedNow(state, 'red')?.by, `${mine} to ${theirs}`).toBe(to === 9 ? 3 : undefined)
      expect(objectiveOf(scoring(state).state, 'red'), `${mine} to ${theirs}`).toBe(to)
    }
  })

  it('is nothing under the rules before, where the fate is not built', () => {
    const state = { ...redeemed(), rulesVersion: 35 }
    expect(objectiveOf(scoring(state).state, 'red')).toBe(12)
  })
})

describe('Shatter the Relics', () => {
  /** Red has won Keeper with `n` Relics in their slots. */
  const won = (n: number, more: (state: GameState) => GameState = (s) => s): RuleResult =>
    scoring(more(given(declaring(redeemed(), 'Keeper'), 'red', 'Relic', n)))

  it('asks the winner of any ambition, one Relic at a time, 2 for each, and they leave the game', () => {
    const r = won(2)
    expect(r.continue).toMatchObject({ kind: 'ask', faction: 'red' })
    expect(offered(r)).toEqual([SCRAP, SCRAP, DONE])
    const there = inTheGame(r.state)
    const one = answered(r, SCRAP)
    expect(objectiveOf(one.state, 'red')).toBe(7)
    expect(relics(one.state, 'red')).toBe(1)
    expect(inTheGame(one.state)).toBe(there - 1)
    expect(said(r.state, one.state)).toEqual([
      'red scrapped a Relic from their slots, out of the game',
      'red advanced their objective 2 for scrapping a Relic: 7 to go',
    ])
    expect(offered(one)).toEqual([SCRAP, DONE])
    // With none left there is nothing to ask, and the scoring goes on.
    const { state } = registry.get('campaign').perform(one.state, actions(one)[0]!)
    expect([objectiveOf(state, 'red'), relics(state, 'red')]).toEqual([5, 0])
  })

  it('may be declined, and goes on to what follows a scoring', () => {
    // With no Magnate at the table, whose own step after a scoring would be next.
    const r = won(2, (s) => withCampaignState(s, { fates: { red: 'redeemer', yellow: 'overlord', blue: 'guardian', white: 'judge' } }))
    const done = actions(r).find((a) => a.type === DONE)!
    expect(done['then']).toEqual({ type: 'ambition/check-win' })
    expect(done['label']).toBe('Done')
  })

  it('may go on past the last of the objective', () => {
    const r = won(3, (s) => withCampaignState(s, { objectives: { red: 4 } }))
    const one = answered(r, SCRAP)
    expect(objectiveOf(one.state, 'red')).toBe(0)
    expect(offered(one)).toEqual([SCRAP, SCRAP, DONE])
    expect(objectiveOf(answered(one, SCRAP).state, 'red')).toBe(0)
  })

  it('counts another ambition won, and not a second place or a tie', () => {
    const start = given(declaring(redeemed(), 'Tycoon'), 'red', 'Relic')
    const tycoon = given(start, 'red', 'Fuel')
    expect(offered(scoring(tycoon))).toEqual([SCRAP, DONE])
    expect(offered(scoring(given(tycoon, 'yellow', 'Fuel')))).toEqual([])
    expect(offered(scoring(given(tycoon, 'yellow', 'Fuel', 2)))).toEqual([])
    expect(offered(scoring(start))).toEqual([])
  })

  it('is asked nothing with no Relic', () => {
    const r = scoring(given(declaring(redeemed(), 'Tycoon'), 'red', 'Fuel'))
    expect(r.continue).toEqual({ kind: 'then', action: { type: 'ambition/check-win' } })
  })

  it('takes them from the slots, the Trust, the Merchant League and the Pirate Hoard', () => {
    let state = given(redeemed(), 'red', 'Relic')
    state = relicsTo(relicsTo(state, TRUST, 2), LEAGUE)
    const places = (s: GameState): unknown[] => relicsHeld(s, 'red').map((h) => [h.place, h.tokens.length])
    // Neither is theirs: nobody is the First Regent, and nobody holds the League.
    expect(places(state)).toEqual([['their slots', 1]])
    state = withCampaignState(state, { regents: ['red'], firstRegent: 'red' })
    expect(places(state)).toEqual([['their slots', 1], ['the Imperial Trust', 2]])
    state = holding(state, 'red', MERCHANT_LEAGUE)
    expect(places(state)).toEqual([['their slots', 1], ['the Imperial Trust', 2], ['the Merchant League', 1]])
    const hoard = relicsTo({ ...state, lores: { ...state.lores, red: [PIRATE_HOARD] } }, 'hoard')
    expect(places(hoard)[3]).toEqual(['the Pirate Hoard', 1])

    const r = scoring(declaring(state, 'Keeper'))
    expect(labels(r)).toEqual([
      expect.stringMatching(/^Scrap the one in your \d-key slot$/),
      'Scrap 1 from the Imperial Trust (2 there)',
      'Scrap 1 from the Merchant League',
      'Done',
    ])
    const trust = applyExternal(r, actions(r)[1]!, registry)
    expect(trust.state.log).toContain('red scrapped a Relic from the Imperial Trust, out of the game')
    expect(labels(trust)[1]).toBe('Scrap 1 from the Imperial Trust')
  })

  it('takes the supply of the Relic Monopoly they hold', () => {
    const state = withCampaignState(redeemed(), { monopolies: { Relic: 'red' } })
    const supply = supplyOf(state.resources, 'Relic').length
    expect(relicsHeld(state, 'red')).toEqual([{ tokens: supplyOf(state.resources, 'Relic'), place: 'the Relic Monopoly' }])
    let r = scoring(declaring(state, 'Keeper'))
    expect(labels(r)).toEqual([`Scrap 1 from the Relic Monopoly (${supply} there)`, 'Done'])
    // Every Relic there is: more than the marker has left to move.
    for (let i = 0; i < supply - 1; i++) r = answered(r, SCRAP)
    const { state: after } = registry.get('campaign').perform(r.state, actions(r)[0]!)
    expect(supplyOf(after.resources, 'Relic')).toEqual([])
    expect(objectiveOf(after, 'red')).toBe(Math.max(0, 9 - 2 * supply))
  })

  it('refuses a Relic that is not theirs, and anyone who has won nothing', () => {
    const r = won(1, (s) => given(s, 'yellow', 'Fuel'))
    const scrap = actions(r)[0]!
    const other = supplyOf(r.state.resources, 'Relic')[0]!
    expect(() => advance(r.state, { ...scrap, token: other }, registry)).toThrow(/cannot scrap/)
    expect(() => advance({ ...r.state, ambitionWins: [] }, scrap, registry)).toThrow(/cannot scrap/)
    expect(() => advance(r.state, { ...scrap, faction: 'yellow' }, registry)).toThrow(/cannot scrap/)
  })
})

describe('the Relic Cartel and the scrap, which are at the same time', () => {
  /** Red wins Tycoon with 2 Relics, yellow has 1, and `holder` holds the Relic Cartel. */
  const start = (holder: FactionId): GameState => {
    let state = given(given(declaring(redeemed(), 'Tycoon'), 'red', 'Fuel', 2), 'red', 'Relic', 2)
    state = holding(given(state, 'yellow', 'Relic'), holder, RELIC_CARTEL)
    return { ...state, initiativeOrder: ['white', 'red', 'yellow', 'blue'] }
  }

  it("asks the player with the initiative, and the Cartel first takes the Redeemer's", () => {
    const r = scoring(start('blue'))
    expect(r.continue).toMatchObject({ kind: 'ask', faction: 'white' })
    expect(labels(r)).toEqual([
      'The Relic Cartel first: red discards 2 Relics and cannot scrap them',
      'The Redeemer first: red may scrap only the 2 Relics they have now',
    ])
    // Nothing is discarded until they answer.
    expect([relics(r.state, 'red'), relics(r.state, 'yellow')]).toEqual([2, 1])
    const { state, continue: next } = registry.get('campaign').perform(r.state, actions(r).find((a) => a.type === CARTEL_FIRST)!)
    expect(next).toEqual({ kind: 'then', action: { type: 'ambition/check-win' } })
    expect([relics(state, 'red'), relics(state, 'yellow')]).toEqual([0, 0])
    expect(objectiveOf(state, 'red')).toBe(9)
    expect(state.log).toContain('red discarded 2 Relic (Relic Cartel)')
  })

  it('discards what is left once a Redeemer who goes first is done', () => {
    const r = answered(scoring(start('blue')), REDEEMER_FIRST)
    expect(r.continue).toMatchObject({ kind: 'ask', faction: 'red' })
    const one = answered(r, SCRAP)
    expect([relics(one.state, 'red'), relics(one.state, 'yellow')]).toEqual([1, 1])
    const { state, continue: next } = registry.get('campaign').perform(one.state, actions(one).find((a) => a.type === DONE)!)
    expect(next).toEqual({ kind: 'then', action: { type: 'ambition/check-win' } })
    expect([relics(state, 'red'), relics(state, 'yellow')]).toEqual([0, 0])
    expect(state.log).toContain('red discarded 1 Relic (Relic Cartel)')
    expect(state.log).toContain('yellow discarded 1 Relic (Relic Cartel)')
    expect(objectiveOf(state, 'red')).toBe(7)
  })

  it("adds the others' Relics to a Cartel the Redeemer holds, or not", () => {
    const state = start('red')
    const supply = supplyOf(state.resources, 'Relic').length
    const r = scoring(state)
    expect(labels(r)).toEqual([
      "The Relic Cartel first: 1 Relic of the other players' go onto it, and red may scrap them",
      `The Redeemer first: red may scrap only the ${supply + 2} Relics they have now`,
    ])
    expect(labels(answered(r, CARTEL_FIRST))).toContain(`Scrap 1 from the Relic Cartel (${supply + 1} there)`)
    expect(labels(answered(r, REDEEMER_FIRST))).toContain(`Scrap 1 from the Relic Cartel (${supply} there)`)
  })

  it('is not asked where it makes no difference, and the discard is made', () => {
    // The Redeemer has no Relic for the Cartel to take.
    let none = holding(given(given(declaring(redeemed(), 'Tycoon'), 'red', 'Fuel'), 'yellow', 'Relic'), 'blue', RELIC_CARTEL)
    let r = scoring(none)
    expect(r.continue).toEqual({ kind: 'then', action: { type: 'ambition/check-win' } })
    expect(relics(r.state, 'yellow')).toBe(0)
    // They won nothing, so they may scrap nothing: the discard is the scoring's own.
    none = { ...start('blue'), declared: [] }
    r = scoring(none)
    expect(r.continue).toEqual({ kind: 'then', action: { type: 'ambition/check-win' } })
    expect([relics(r.state, 'red'), relics(r.state, 'yellow')]).toEqual([0, 0])
    // Nobody holds it.
    r = scoring({ ...start('blue'), courtCards: move(start('blue').courtCards, RELIC_CARTEL, CourtPile.discard()) })
    expect(offered(r)).toEqual([SCRAP, SCRAP, DONE])
    expect(relics(r.state, 'yellow')).toBe(1)
  })
})

describe('what follows a scoring', () => {
  it('is the scrap before the slot board of a player whose city came home', () => {
    // Red is owed a look at their slots, as after a city's return covered one with a Relic in it.
    const start = { ...given(declaring(redeemed(), 'Keeper'), 'red', 'Relic', 2), arrangeOwed: { red: [] } }
    const r = advance(start, { type: 'ambition/score' }, registry)
    expect(offered(r)).toEqual([SCRAP, SCRAP, DONE])
    // Then the chapter's end goes on, and the scrap is not asked again.
    const on = answered(answered(r, SCRAP), DONE)
    expect(offered(on)).not.toContain(SCRAP)
    expect(objectiveOf(on.state, 'red')).toBe(7)
  })

  it('is the campaign won, by the last Relic it takes', () => {
    const start = withCampaignState(given(declaring(redeemed(), 'Keeper'), 'red', 'Relic', 2), { objectives: { red: 5 } })
    const r = advance({ ...start, power: { ...start.power, red: 3 } }, { type: 'ambition/score' }, registry)
    expect(objectiveOf(r.state, 'red')).toBe(2)
    const won = answered(answered(r, SCRAP), DONE)
    expect(won.continue).toMatchObject({ kind: 'gameOver', winners: ['red'] })
    expect(won.continue.kind === 'gameOver' && won.continue.reason).toMatch(
      /red, the Redeemer, wins the campaign with their final objective complete/,
    )
    // Declined, they have 2 to go and the campaign goes on.
    expect(answered(r, DONE).continue.kind).not.toBe('gameOver')
  })
})

describe('Rebuke of the Keepers', () => {
  const edicts = (state: GameState): RuleResult => advance(state, { type: 'campaign/edicts', then: STOP }, registry)
  const power = { red: 4, yellow: 7, blue: 0, white: 2 }
  const table4 = (): GameState => ({ ...redeemed(), power })

  it('with Keeper declared, costs its first place unless they are winning it', () => {
    const start = declaring(table4(), 'Keeper', 'Keeper', 'Tyrant')
    for (const [mine, theirs, left] of [[1, 0, 4], [1, 1, -6], [0, 1, -6], [0, 0, -6]] as const) {
      const state = given(given(start, 'red', 'Relic', mine), 'yellow', 'Relic', theirs)
      const r = edicts(state)
      expect(stopped(r)).toBe(true)
      expect(r.state.power, `${mine} to ${theirs}`).toEqual({ ...power, red: left })
      expect(keepersRebuke(state, 'red')).toBe(4 - left)
      expect(r.state.log.at(-1)).toBe(
        left === 4
          ? 'red, the Redeemer, is winning Keeper and lost no Power (Rebuke of the Keepers)'
          : 'red, the Redeemer, is not winning Keeper and lost 10 Power (Rebuke of the Keepers)',
      )
    }
  })

  it('counts the two-player boxes against them', () => {
    const boxes = ResourceSlot.ambitionBoxes()
    const state = given({ ...declaring(redeemed(2), 'Keeper'), power }, 'red', 'Relic')
    expect(edicts(state).state.power['red']).toBe(4)
    expect(edicts(relicsTo(state, boxes)).state.power['red']).toBe(-1)
  })

  it('with Keeper not declared, asks the player with the most Relics, who declares it with the highest marker', () => {
    const state = given(given(given(table4(), 'yellow', 'Relic', 2), 'blue', 'Relic'), 'red', 'Relic')
    const r = edicts(state)
    expect(r.continue).toMatchObject({ kind: 'ask', faction: 'yellow' })
    expect(offered(r)).toEqual([DECLARE, SKIP])
    const best = Math.max(...state.ambitionable.map((m) => m.high))
    const done = answered(r, DECLARE)
    expect(stopped(done)).toBe(true)
    expect(done.state.declared).toEqual([expect.objectContaining({ ambition: 'Keeper', marker: expect.objectContaining({ high: best }) })])
    expect(done.state.ambitionable).toHaveLength(state.ambitionable.length - 1)
    // The Edict does one or the other: a Keeper it had declared costs nothing yet.
    expect(done.state.power).toEqual(power)
    expect(answered(r, SKIP).state.declared).toEqual([])
  })

  it('asks nobody on a tie, with no Relics, or with the Redeemer ahead, and says why', () => {
    const last = (state: GameState): string => {
      const r = edicts(state)
      expect(stopped(r)).toBe(true)
      expect(r.state.declared).toEqual([])
      return r.state.log.at(-1)!
    }
    const start = table4()
    const nobody = 'Rebuke of the Keepers: no player has the most Relics, so nobody may declare Keeper'
    expect(last(start)).toBe(nobody)
    expect(last(given(given(start, 'yellow', 'Relic'), 'blue', 'Relic'))).toBe(nobody)
    expect(last(given(given(start, 'yellow', 'Relic'), 'red', 'Relic', 2))).toBe(
      'Rebuke of the Keepers: red, the Redeemer, has the most Relics, so nobody may declare Keeper',
    )
    expect(last({ ...given(start, 'yellow', 'Relic'), ambitionable: [] })).toBe(
      'Rebuke of the Keepers: no ambition marker is left to declare Keeper with',
    )
  })

  it('counts Relic tokens and no Relic cards, a Monopoly’s supply among them', () => {
    // Blue's Relic card would tie them on the ambition.
    const card = [...table4().courtCards.at.keys()].find((id) => courtCard(id).kind === 'guild' && courtCard(id).suit === 'Relic')!
    const state = given(holding(table4(), 'blue', card), 'yellow', 'Relic')
    expect(keeperByEdict(state)).toEqual({ faction: 'yellow' })
    expect(keeperByEdict(withCampaignState(state, { monopolies: { Relic: 'blue' } }))).toEqual({ faction: 'blue' })
  })

  it('is on nobody’s turn: Stone-Speakers is not offered, and Farseers is', () => {
    const state = { ...given(table4(), 'yellow', 'Relic'), current: 'yellow' as FactionId }
    const stones = answered(edicts(holding(state, 'yellow', STONE_SPEAKERS)), DECLARE)
    expect(stopped(stones)).toBe(true)
    const seers = answered(edicts(holding(state, 'yellow', FARSEERS)), DECLARE)
    expect(seers.continue).toMatchObject({ kind: 'ask', faction: 'yellow' })
    expect(stopped(seers)).toBe(false)
  })

  it('is on no card: one who last played a Faithful card places no Ideal and is barred by none', () => {
    const laid = (ideals: { Keeper?: 'Wisdom' }): GameState => ({
      ...withCampaignState(given(table4(), 'yellow', 'Relic'), { laws: [DOCTRINAL_FAITH], faith: { doctrine: 'Zeal', ideals } }),
      current: 'yellow',
      roundPlays: [{ faction: 'yellow', cardId: 'Faithful-5', kind: 'lead' }],
    })
    // On their turn the Ideal would bar them, and with none their declaration would place one.
    expect(mayDeclare(laid({ Keeper: 'Wisdom' }), 'yellow', 'Keeper')).toBe(false)
    const barred = answered(edicts(laid({ Keeper: 'Wisdom' })), DECLARE)
    expect(barred.state.declared.map((d) => d.ambition)).toEqual(['Keeper'])
    expect(campaignState(answered(edicts(laid({})), DECLARE).state).faith!.ideals).toEqual({})
    // The question leaves the round's plays on the table, for the screen to draw.
    expect(edicts(laid({})).state.roundPlays).toHaveLength(1)
  })

  it('takes no declaration from anyone else, or once Keeper is declared', () => {
    const r = edicts(given(table4(), 'yellow', 'Relic'))
    const declare = actions(r)[0]!
    expect(() => advance(r.state, { ...declare, faction: 'blue' }, registry)).toThrow(/may not declare/)
    expect(() => advance(declaring(r.state, 'Keeper'), declare, registry)).toThrow(/may not declare/)
  })

  it('is not among the Edicts of a game with no Redeemer', () => {
    const state = declaring({ ...table(), power }, 'Keeper')
    expect(edicts(state).state.power).toEqual(power)
    expect(stopped(edicts(given(table(), 'yellow', 'Relic')))).toBe(true)
  })
})

describe('whole games with a Redeemer', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** One who answers at random, takes the Redeemer and scraps Relics when they can, and calls no Summit. */
  function player(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = ask.actions.find((a) => a.type === 'campaign/summit-call')
    if (call !== undefined) return ask.actions.find((a) => a.type === 'action/skip') ?? call
    const pick = ask.actions.find((a) => a.type === SCRAP || (a.type === 'campaign/choose-fate' && a['fate'] === 'redeemer'))
    if (pick !== undefined) return pick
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

  /**
   * With two "C" fates built a table of two plays Act III to the campaign's end, with nothing
   * unbuilt in it and no development option. One is the Redeemer, wherever a player may choose it.
   */
  it('two players play Act III to the end of the campaign, and every save replays', () => {
    // A declaration by the Edict is rarer than these games can count on: it is tested above.
    const seen = { redeemers: 0, scrapped: 0, rebuked: 0, subdued: 0 }
    const pair: readonly FactionId[] = ['red', 'yellow']
    for (let seed = 1; seed <= 40; seed++) {
      const options = recordRulesVersion(campaignOptions({ factions: pair, seed, fates: fatesForSeats(pair) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      let begun = false
      for (let i = 0; i < 40000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        if (atActThree(r)) begun = true
        const answer = player(r.continue, random)
        const before = inTheGame(r.state)
        // Whoever holds Ire is offered no declaration of Keeper.
        const asked = r.continue.faction
        if ((r.state.lores[asked] ?? []).includes(IRE_OF_THE_KEEPERS)) {
          expect(r.continue.actions.some((a) => /declare/.test(a.type) && a['ambition'] === 'Keeper'), `seed ${seed}`).toBe(false)
        }
        r = applyExternal(r, answer, registry)
        // A Relic leaves the game by a scrap alone, one at a time.
        expect(inTheGame(r.state), `seed ${seed}`).toBe(before - (answer.type === SCRAP ? 1 : 0))
      }
      expect(begun, `seed ${seed}`).toBe(true)
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(r.state.act, `seed ${seed}`).toBe(3)
      const { fates } = campaignState(r.state)
      for (const f of pair) expect(isBuilt(fates[f]!, 3), `seed ${seed}`).toBe(true)
      if (pair.some((f) => fates[f] === 'redeemer')) seen.redeemers += 1
      for (const line of r.state.log) {
        if (/ scrapped a Relic from /.test(line)) seen.scrapped += 1
        if (/ is not winning Keeper and lost \d+ Power/.test(line)) seen.rebuked += 1
        if (/ advanced their objective 3 for (winning Keeper|Keeper not being declared): /.test(line)) seen.subdued += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0)
  }, 120000)
})
