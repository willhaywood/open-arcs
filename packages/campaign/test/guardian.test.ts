/**
 * The Guardian in Act III (docs/30 section 6.4, PR C3; `guardian.ts`): its setup, Edenguard by each
 * way of declaring and as it is scored, what Ire of the Tycoons forbids, Green Vault on each way of
 * taking a resource, in Tyrant's count and Tycoon's and in another player's hands, and the final
 * objective's two counts. How a final objective wins is `campaign-end.test.ts`'s.
 */

import {
  CardLocation,
  CourtPile,
  FUEL_LIAISONS,
  GALACTIC_BARDS,
  GREEN_VAULT,
  IRE_OF_THE_TYCOONS,
  Location,
  MATERIAL_LIAISONS,
  ResourceSlot,
  UNHANDLED,
  WEAPONS_LIAISONS,
  advance,
  applyExternal,
  captiveTokens,
  contentsOf,
  countResource,
  gain,
  isResourceToken,
  mayDeclare,
  metric,
  move,
  moveAll,
  outragedResources,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  recordRulesVersion,
  register,
  replayGame,
  resourcesHad,
  rules,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  DOCTRINAL_FAITH,
  EDENGUARD_AMBITION,
  FATE,
  FATE_ACTS,
  GUARDIAN_OBJECTIVE,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  greenPlanets,
  guardedNow,
  isBuilt,
  objectiveOf,
  withCampaignState,
} from '../src/index.js'
import { atActThree } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const GO: Action = { type: 'test/go' }
const terminal: RuleModule = {
  id: 'test-terminal',
  perform: (state, action) =>
    action.type === 'test/stop'
      ? { state, continue: { kind: 'ask', faction: 'red', actions: [{ ...STOP, label: 'Stop' }] } }
      : action.type === 'test/go'
        ? { state, continue: { kind: 'then', action: STOP } }
        : action.type === 'test/move'
          ? {
              state: { ...state, resources: move(state.resources, action['token'] as string, action['to'] as string) },
              continue: { kind: 'then', action: STOP },
            }
          : { state, continue: UNHANDLED },
}
const registry = campaignRegistry().register(terminal)

const VAULT = 'campaign/vault'

/**
 * Act III with red the Guardian, before its setup, and nobody holding a resource or a Guild card.
 */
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
    // White is no kept fate with grand ambitions, whose Power would be beside what is tested.
    fates: { ...campaignState(state).fates, red: 'guardian', white: 'naturalist' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const offered = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
/** The ambitions a question offers to declare. */
const declares = (r: RuleResult): unknown[] => actions(r).flatMap((a) => (a['ambition'] === undefined ? [] : [a['ambition']]))

const setUp = (state: GameState): RuleResult => FATE_ACTS.guardian[3]!.setUp(state, 'red', STOP)
function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/**
 * Red the Guardian with the setup done, and one step played, so the vault has noted what they hold.
 */
const guarding = (players = 4): GameState => advance(setUp(table(players)).state, GO, registry).state

const planets = (state: GameState, r: Resource): SystemId[] => state.board.systems.filter((s) => planetResource(state, s) === r)

function given(state: GameState, who: FactionId, r: Resource, n = 1): GameState {
  let { resources } = state
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, who), r, ResourceSlot.overflow(who)).tracker
  return { ...state, resources }
}

/** Resources to a player's Captives, as Green Vault puts them there. */
function vaulted(state: GameState, who: FactionId, r: Resource, n = 1): GameState {
  let { resources } = state
  for (const id of supplyOf(resources, r).slice(0, n)) resources = move(resources, id, Location.captives(who))
  return { ...state, resources }
}

/** Rival agents to a player's Captives. */
function captured(state: GameState, who: FactionId, from: FactionId, n = 1): GameState {
  let { figures } = state
  const agents = contentsOf(figures, Location.reserve(from)).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.captives(who))
  return { ...state, figures }
}

/** A Guild card to a player, from wherever it is or isn't. */
function holding(state: GameState, who: FactionId, card: string): GameState {
  const pile = CourtPile.secured(who)
  const at = state.courtCards.at.has(card)
  return { ...state, courtCards: at ? move(state.courtCards, card, pile) : place(state.courtCards, [card], pile) }
}

const inSlots = (state: GameState, who: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, who), r)
const tokensOf = (state: GameState, r: Resource): number =>
  [...state.resources.at.keys()].filter((id) => isResourceToken(id) && parseResourceToken(id).resource === r).length
const inVault = (state: GameState, who: FactionId): string[] =>
  captiveTokens(state.resources, who).map((id) => parseResourceToken(id).resource).sort()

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

/**
 * The Material and Fuel planets emptied, and then these many of them held by each player's one
 * ship.
 */
function guardedBy(state: GameState, counts: Partial<Record<FactionId, number>>): GameState {
  const green = [...planets(state, 'Material'), ...planets(state, 'Fuel')]
  let next = state
  for (const s of green) next = heldBy(next, s)
  let at = 0
  for (const [who, n] of Object.entries(counts)) for (let i = 0; i < n; i++) next = heldBy(next, green[at++]!, [who as FactionId, 'Ship'])
  return next
}

/** One step of the scoring, so what follows it is not what is read here. */
const scoring = (state: GameState): GameState => registry.get('campaign').perform(state, { type: 'ambition/score' }).state
const power = (before: GameState, after: GameState): Record<string, number> =>
  Object.fromEntries(before.factions.map((f) => [f, (after.power[f] ?? 0) - (before.power[f] ?? 0)]).filter(([, n]) => n !== 0))

describe('the Guardian is built for Act III', () => {
  it('from rules version 37, with an objective, two lores and a law to read', () => {
    expect(isBuilt('guardian', 3)).toBe(true)
    expect(isBuilt('guardian', 3, 36)).toBe(false)
    expect(isBuilt('guardian', 2)).toBe(false)
    expect(FATE.guardian).toMatchObject({
      objective: "Give Back to the Land and Guard the Reach's Splendor",
      cards: [GREEN_VAULT, IRE_OF_THE_TYCOONS],
      laws: [{ id: EDENGUARD_AMBITION, name: 'Edenguard Ambition' }],
    })
    // Act III has no Resolution card.
    expect(FATE_ACTS.guardian[3]!.resolve).toBeUndefined()
  })
})

describe("the Guardian's setup", () => {
  it('provokes both Outrages, gives the two lores and adds the law and its ambition, at any table', () => {
    expect(GUARDIAN_OBJECTIVE).toEqual({ 2: 20, 3: 18, 4: 16 })
    for (const players of [2, 3, 4]) {
      const before = given(given(given(table(players), 'red', 'Material'), 'red', 'Fuel'), 'yellow', 'Fuel')
      const r = setUp(before)
      expect(r.continue).toEqual({ kind: 'then', action: STOP })
      const { state } = r
      expect([...outragedResources(state, 'red')].sort()).toEqual(['Fuel', 'Material'])
      // What they had is discarded by the Outrages, so the vault begins empty.
      expect([inSlots(state, 'red', 'Material'), inSlots(state, 'red', 'Fuel'), inSlots(state, 'yellow', 'Fuel')]).toEqual([0, 0, 1])
      expect(inVault(state, 'red')).toEqual([])
      expect(state.lores['red']).toEqual([...(before.lores['red'] ?? []), GREEN_VAULT, IRE_OF_THE_TYCOONS])
      expect([campaignState(before).laws, campaignState(state).laws]).toEqual([undefined, [EDENGUARD_AMBITION]])
      expect(before.ambitions).toEqual(['Tycoon', 'Tyrant', 'Warlord', 'Keeper', 'Empath'])
      expect(state.ambitions).toEqual(['Tycoon', 'Edenguard', 'Tyrant', 'Warlord', 'Keeper', 'Empath'])
      expect(objectiveOf(state, 'red')).toBe(GUARDIAN_OBJECTIVE[players])
      expect(said(before, state).filter((line) => !/utrage/.test(line))).toEqual([
        "red is the Guardian: Give Back to the Land and Guard the Reach's Splendor",
        ...(players === 2 ? ['The Tycoon box holds no Material or Fuel'] : []),
        'red gained Green Vault and Ire of the Tycoons',
        'The Edenguard Ambition law is in force: who would declare Tycoon may declare Edenguard instead',
        `red's objective marker starts at ${GUARDIAN_OBJECTIVE[players]}`,
      ])
    }
  })

  it('empties the Tycoon box of Material and Fuel with two players, and of nothing else', () => {
    const boxes = ResourceSlot.ambitionBoxes()
    const before = table(2)
    let { resources } = before
    for (const r of ['Material', 'Material', 'Fuel', 'Psionic'] as const) resources = move(resources, supplyOf(resources, r)[0]!, boxes)
    const { state } = setUp({ ...before, resources })
    expect(contentsOf(state.resources, boxes).map((id) => parseResourceToken(id).resource)).toEqual(['Psionic'])
    expect(supplyOf(state.resources, 'Material')).toHaveLength(supplyOf(resources, 'Material').length + 2)
    expect(state.log).toContain('2 Material and 1 Fuel on the Tycoon box went back to the supply')
  })
})

describe('Edenguard', () => {
  it('counts the Material and Fuel planets a player controls, the Empire for the First Regent alone', () => {
    const state = guardedBy(guarding(), { red: 2, yellow: 1 })
    expect(['red', 'yellow', 'blue'].map((f) => metric(state, f as FactionId, 'Edenguard'))).toEqual([2, 1, 0])
    const empty = planets(state, 'Fuel').find((s) => contentsOf(state.figures, Location.system(s)).length === 0)!
    const empire = withCampaignState(heldBy(state, empty, ['empire', 'Ship']), { regents: ['yellow', 'blue'], firstRegent: 'yellow' })
    expect(greenPlanets(empire, 'yellow')).toContain(empty)
    expect(['red', 'yellow', 'blue'].map((f) => metric(empire, f as FactionId, 'Edenguard'))).toEqual([2, 2, 0])
    // Not an ambition of a game without the law, and nothing in it.
    expect(metric(table(), 'red', 'Edenguard')).toBe(0)
  })

  it('is scored as any ambition: first and second place, a tie, and at least one planet to place', () => {
    const at = (counts: Partial<Record<FactionId, number>>): Record<string, number> => {
      const state = declaring(guardedBy(guarding(), counts), 'Edenguard')
      return power(state, scoring(state))
    }
    expect(at({ red: 3, yellow: 2, blue: 1 })).toEqual({ red: 5, yellow: 3 })
    expect(at({ red: 2, yellow: 2, blue: 1 })).toEqual({ red: 3, yellow: 3 })
    expect(at({ yellow: 1 })).toEqual({ yellow: 5 })
    expect(at({})).toEqual({})
    const won = scoring(declaring(guardedBy(guarding(), { yellow: 2, red: 1 }), 'Edenguard'))
    expect(won.ambitionWins).toEqual([expect.objectContaining({ faction: 'yellow', ambition: 'Edenguard' })])
    expect(won.log).toContain('yellow won Edenguard for 5 power')
  })

  it('may be declared beside Tycoon in one chapter, each with its own marker', () => {
    const state = given(declaring(guardedBy(guarding(), { yellow: 1 }), 'Tycoon', 'Edenguard'), 'blue', 'Fuel')
    expect(power(state, scoring(state))).toEqual({ blue: 5, yellow: 5 })
  })

  it('has nothing on the two-player boxes', () => {
    const boxes = ResourceSlot.ambitionBoxes()
    let state = declaring(guardedBy(guarding(2), { yellow: 1 }), 'Edenguard')
    state = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Fuel')[0]!, boxes) }
    expect(power(state, scoring(state))).toEqual({ yellow: 5 })
  })
})

describe('declaring Edenguard in place of Tycoon', () => {
  const PRELUDE = (faction: FactionId): Action => ({ type: 'turn/prelude', faction, suit: 'Aggression', pips: 2 })

  /** `who` leads, with this one card in hand. */
  function leading(state: GameState, who: FactionId, card: string): RuleResult {
    let { cards } = state
    cards = moveAll(cards, [...contentsOf(cards, CardLocation.hand(who))], CardLocation.deck())
    cards = move(cards, card, CardLocation.hand(who))
    const order = [who, ...state.factions.filter((f) => f !== who)]
    const ready: GameState = { ...state, cards, initiativeOrder: order, current: who, lead: undefined, roundPlays: [], seized: undefined }
    return advance(ready, { type: 'turn/lead', faction: who, card }, registry)
  }

  it('is offered with Tycoon by a lead of 2, among all by a 7, and by no other lead', () => {
    const state = guarding()
    expect(declares(leading(state, 'yellow', 'Aggression-2'))).toEqual(['Tycoon', 'Edenguard'])
    expect(declares(leading(state, 'yellow', 'Aggression-3'))).toEqual(['Tyrant'])
    expect(declares(leading(state, 'yellow', 'Aggression-7'))).toEqual(state.ambitions)
    // Ire of the Tycoons closes Tycoon to its holder, and leaves Edenguard (FAQ).
    expect(declares(leading(state, 'red', 'Aggression-2'))).toEqual(['Edenguard'])
    const r = answered(leading(state, 'red', 'Aggression-2'), (a) => a['ambition'] === 'Edenguard')
    expect(r.state.declared.map((d) => d.ambition)).toEqual(['Edenguard'])
    expect(r.state.lead?.zeroed).toBe(true)
    // With no Guardian there is no such ambition.
    expect(declares(leading(table(), 'yellow', 'Aggression-2'))).toEqual(['Tycoon'])
  })

  const following = (state: GameState, who: FactionId, card: string): GameState => ({
    ...state,
    current: who,
    lead: { faction: 'white', cardId: 'Aggression-1', suit: 'Aggression', strength: 1, pips: 3, zeroed: false },
    roundPlays: [
      { faction: 'white', cardId: 'Aggression-1', kind: 'lead' },
      { faction: who, cardId: card, kind: 'surpass' },
    ],
  })

  it('is offered by Galactic Bards on a 2 and on a 7', () => {
    const bards = (who: FactionId, card: string): unknown[] =>
      declares(advance(holding(following(guarding(), who, card), who, GALACTIC_BARDS), { type: 'turn/check-seize', faction: who, pips: 2, suit: 'Aggression' }, registry))
    expect(bards('yellow', 'Aggression-2')).toEqual(['Tycoon', 'Edenguard'])
    expect(bards('red', 'Aggression-2')).toEqual(['Edenguard'])
    expect(bards('yellow', 'Aggression-7')).toEqual(guarding().ambitions)
  })

  it.each([
    ['Populist Demands', 'vox/populist', (s: GameState, f: FactionId) => advance(holding(s, f, 'bc27'), { type: 'vox/trigger', faction: f, card: 'bc27', then: STOP }, registry)],
    [
      'Lesser Regent',
      'campaign/lesser-regent-declare',
      (s: GameState, f: FactionId) => answered(advance(holding(s, f, 'f01-11'), PRELUDE(f), registry), (a) => a.type === 'campaign/lesser-regent'),
    ],
    [
      "Tycoon's Ambition",
      'turn/prelude-tycoon',
      (s: GameState, f: FactionId) => {
        const { high, low } = s.ambitionable.reduce((a, b) => (b.high < a.high ? b : a))
        const declared = [{ ambition: 'Tycoon' as const, marker: { high, low }, round: 1 }]
        return advance({ ...s, declared, lores: { ...s.lores, [f]: [...(s.lores[f] ?? []), 'lore27'] } }, PRELUDE(f), registry)
      },
    ],
  ])('is offered by %s, which declares any', (_name, type, ask) => {
    const state = guarding()
    const offers = (f: FactionId): unknown[] => actions(ask(following(state, f, 'Aggression-4'), f)).filter((a) => a.type === type).map((a) => a['ambition'])
    // Tycoon's Ambition is read with Tycoon declared, and declares one that is not.
    const declared = type === 'turn/prelude-tycoon' ? ['Tycoon'] : []
    expect([...offers('yellow')].sort()).toEqual(state.ambitions.filter((a) => !declared.includes(a)).sort())
    expect([...offers('red')].sort()).toEqual(state.ambitions.filter((a) => a !== 'Tycoon').sort())
    const r = answered(ask(following(state, 'red', 'Aggression-4'), 'red'), (a) => a.type === type && a['ambition'] === 'Edenguard')
    expect(r.state.declared.map((d) => d.ambition)).toContain('Edenguard')
  })

  it('is offered by the Material and Fuel Liaisons, on a line of its own, and by no other', () => {
    const lines = (state: GameState, f: FactionId): unknown[] =>
      actions(advance(state, PRELUDE(f), registry)).filter((a) => a.type === 'campaign/liaison').map((a) => [a['card'], a['ambition']])
    const all = (state: GameState, f: FactionId): GameState =>
      [MATERIAL_LIAISONS, FUEL_LIAISONS, WEAPONS_LIAISONS].reduce((s, card) => holding(s, f, card), following(state, f, 'Aggression-4'))
    const state = guarding()
    // The printed ambition is not named, as in every game before.
    expect(lines(all(state, 'yellow'), 'yellow')).toEqual([
      [MATERIAL_LIAISONS, undefined],
      [MATERIAL_LIAISONS, 'Edenguard'],
      [FUEL_LIAISONS, undefined],
      [FUEL_LIAISONS, 'Edenguard'],
      [WEAPONS_LIAISONS, undefined],
    ])
    expect(lines(all(state, 'red'), 'red')).toEqual([
      [MATERIAL_LIAISONS, 'Edenguard'],
      [FUEL_LIAISONS, 'Edenguard'],
      [WEAPONS_LIAISONS, undefined],
    ])
    const picked = answered(advance(all(state, 'red'), PRELUDE('red'), registry), (a) => a['card'] === FUEL_LIAISONS)
    expect(picked.continue).toMatchObject({ prompt: expect.stringContaining('to declare Edenguard') })
    const attached = answered(picked, (a) => a.type === 'campaign/liaison-attach')
    expect(attached.state.declared.map((d) => d.ambition)).toEqual(['Edenguard'])
    // Nor does a Liaison declare what it is not declared in place of.
    const cheat = { type: 'campaign/liaison', faction: 'red', card: WEAPONS_LIAISONS, ambition: 'Edenguard', then: STOP }
    expect(() => advance(all(state, 'red'), cheat, registry)).toThrow(/does not declare Edenguard/)
  })

  it('takes an Ideal while there is one, and is declared with none once all five are placed', () => {
    const faithful = (ideals: Partial<Record<Ambition, 'Zeal'>>): GameState => {
      const state = guarding()
      return following(
        withCampaignState(state, { laws: [EDENGUARD_AMBITION, DOCTRINAL_FAITH], faith: { doctrine: 'Zeal', ideals } }),
        'red',
        'Faithful-5',
      )
    }
    const declared = (state: GameState): GameState =>
      answered(advance(holding(state, 'red', 'bc27'), { type: 'vox/trigger', faction: 'red', card: 'bc27', then: STOP }, registry), (a) => a['ambition'] === 'Edenguard').state
    expect(campaignState(declared(faithful({}))).faith?.ideals).toEqual({ Edenguard: 'Zeal' })
    const five = { Tycoon: 'Zeal', Tyrant: 'Zeal', Warlord: 'Zeal', Keeper: 'Zeal', Empath: 'Zeal' } as const
    const after = declared(faithful(five))
    expect(campaignState(after).faith?.ideals).toEqual(five)
    expect(after.declared.map((d) => d.ambition)).toEqual(['Edenguard'])
  })
})

describe('Ire of the Tycoons', () => {
  it('forbids its holder to declare Tycoon, and nothing else', () => {
    const state = guarding()
    expect(state.ambitions.filter((a) => !mayDeclare(state, 'red', a))).toEqual(['Tycoon'])
    expect(mayDeclare(state, 'yellow', 'Tycoon')).toBe(true)
    expect(mayDeclare(table(), 'red', 'Tycoon')).toBe(true)
  })

  it('pays them no Power for Tycoon, in which they still place', () => {
    const state = given(given(declaring(guarding(), 'Tycoon'), 'red', 'Fuel', 2), 'yellow', 'Fuel')
    expect(power(state, scoring(state))).toEqual({ yellow: 3 })
    const without = { ...state, lores: { ...state.lores, red: [GREEN_VAULT] } }
    expect(power(without, scoring(without))).toEqual({ red: 5, yellow: 3 })
  })

  it('forbids the tax of a Loyal city on a Material or Fuel planet they do not control', () => {
    const start = guarding()
    const [material, fuel] = [planets(start, 'Material')[0]!, planets(start, 'Fuel')[0]!]
    const ruled = [...planets(start, 'Material'), ...planets(start, 'Fuel')].find((s) => s !== material && s !== fuel)!
    const relic = planets(start, 'Relic')[0]!
    let state = heldBy(start, material, ['red', 'City'], ['yellow', 'Ship'])
    state = heldBy(state, ruled, ['red', 'City'], ['red', 'Ship'])
    state = heldBy(state, fuel, ['red', 'City'], ['yellow', 'Ship'])
    expect([material, ruled, fuel].map((s) => rules(state, 'red', s))).toEqual([false, true, false])
    const taxes = (s: GameState): unknown[] => {
      const r = advance({ ...s, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP }, registry)
      return actions(r).filter((a) => a.type === 'action/tax-city').map((a) => a['system'])
    }
    expect(taxes(state)).toContain(ruled)
    expect(taxes(state)).not.toContain(material)
    expect(taxes(state)).not.toContain(fuel)
    expect(taxes({ ...state, lores: { ...state.lores, red: [] } })).toEqual(expect.arrayContaining([material, fuel]))
    // Another planet's is Ire of the Keepers' to forbid, or nobody's.
    expect(taxes(heldBy(start, relic, ['red', 'City'], ['yellow', 'Ship']))).toContain(relic)
  })
})

describe('Green Vault', () => {
  /** The question a gain leads to, before the slots are settled. */
  const asks = (state: GameState, who: FactionId = 'red'): RuleResult => ({ state, continue: overflowThen(state, who, STOP) })

  it('asks about a resource taken: into the Captives, or kept', () => {
    const r = asks(given(guarding(), 'red', 'Fuel'))
    expect(r.continue).toMatchObject({ faction: 'red', prompt: 'Green Vault: you took 1 Fuel. Put it in your Captives, frozen, or keep it?' })
    expect(labels(r)).toEqual(['Put the Fuel in your Captives', 'Keep the Fuel'])
    const put = answered(r, (a) => a['fuel'] === 1)
    expect([inVault(put.state, 'red'), inSlots(put.state, 'red', 'Fuel')]).toEqual([['Fuel'], 0])
    expect(said(r.state, put.state)).toContain('red put 1 Fuel in their Captives (Green Vault)')
    const kept = answered(r, (a) => a['fuel'] === 0)
    expect([inVault(kept.state, 'red'), inSlots(kept.state, 'red', 'Fuel')]).toEqual([[], 1])
    // Kept, it is not asked about again.
    expect(offered(advance(kept.state, GO, registry))).not.toContain(VAULT)
  })

  it('asks once of several taken together, the most first, and of no other resource or player', () => {
    const start = given(given(given(guarding(), 'red', 'Material'), 'red', 'Fuel'), 'red', 'Relic')
    const r = asks(start)
    expect(labels(r)).toEqual([
      'Put 1 Material and 1 Fuel in your Captives',
      'Put 1 Material in your Captives',
      'Put 1 Fuel in your Captives',
      'Keep them all',
    ])
    const one = answered(r, (a) => a['material'] === 1 && a['fuel'] === 0)
    expect(inVault(one.state, 'red')).toEqual(['Material'])
    expect(offered(advance(one.state, GO, registry))).not.toContain(VAULT)
    expect(offered(asks(given(guarding(), 'red', 'Relic')))).not.toContain(VAULT)
    expect(offered(asks(given(guarding(), 'yellow', 'Fuel'), 'yellow'))).not.toContain(VAULT)
    // What is taken later is asked about alone, with one kept from before.
    expect(labels(asks(given(answered(r, (a) => a['fuel'] === 0 && a['material'] === 0).state, 'red', 'Fuel')))).toEqual([
      'Put the Fuel in your Captives',
      'Keep the Fuel',
    ])
  })

  it('asks before the slots are settled, and takes the one with no slot first', () => {
    let state = guarding()
    const room = slotsOf(state, 'red').length
    state = advance(given(state, 'red', 'Relic', room), GO, registry).state
    while (contentsOf(state.resources, ResourceSlot.overflow('red')).length > 0) throw new Error('the slots hold more than there are')
    const r = asks(given(state, 'red', 'Fuel'))
    expect(contentsOf(r.state.resources, ResourceSlot.overflow('red'))).toHaveLength(1)
    expect(offered(r)).toEqual([VAULT, VAULT])
    const put = answered(r, (a) => a['fuel'] === 1)
    expect([inVault(put.state, 'red'), contentsOf(put.state.resources, ResourceSlot.overflow('red')).length]).toEqual([['Fuel'], 0])
    expect(stopped(put)).toBe(true)
  })

  it('asks about one taxed, one given and one stolen, whatever brought it', () => {
    const state = guarding()
    const s = planets(state, 'Fuel')[0]!
    const taxed = heldBy(state, s, ['red', 'City'], ['red', 'Ship'])
    const city = contentsOf(taxed.figures, Location.system(s)).find((id) => parseFigureId(id).piece === 'City')!
    const tax = advance({ ...taxed, current: 'red' }, { type: 'action/tax-city', faction: 'red', system: s, city, then: STOP }, registry)
    expect(offered(tax)).toContain(VAULT)
    // Moved to their slots by any step at all, as a Summit's gift and a steal are, they are asked
    // next.
    const from = given(state, 'yellow', 'Material')
    const token = slotsOf(from, 'yellow').flatMap((slot) => contentsOf(from.resources, slot))[0]!
    const r = advance(from, { type: 'test/move', token, to: slotsOf(from, 'red')[0]! }, registry)
    expect(labels(r)).toEqual(['Put the Material in your Captives', 'Keep the Material'])
    expect(captiveTokens(answered(r, (a) => a['material'] === 1).state.resources, 'red')).toEqual([token])
  })

  it('takes one collected for the Imperial Trust, if its holder likes', () => {
    let state = withCampaignState(guarding(), { firstRegent: 'red', regents: ['red', 'yellow'], policy: 'escalation' })
    state = given(state, 'yellow', 'Fuel')
    const collect: Action = { type: 'campaign/collect', faction: 'red', payer: 'yellow', resource: 'Fuel', then: STOP }
    const r = advance(state, collect, registry)
    expect(labels(r)).toEqual(['Put the Fuel in your Captives', 'Put the Fuel in the Imperial Trust'])
    const put = answered(r, (a) => a['vault'] === true)
    expect([inVault(put.state, 'red'), contentsOf(put.state.resources, TRUST).length]).toEqual([['Fuel'], 0])
    const trust = answered(r, (a) => a['vault'] === false)
    expect([inVault(trust.state, 'red'), contentsOf(trust.state.resources, TRUST).length]).toEqual([[], 1])
    // Their own added to the Trust is not taken, nor is one by a First Regent without the lore.
    const both = answered(asks(given(state, 'red', 'Fuel')), (a) => a['fuel'] === 0).state
    expect(offered(advance(both, { ...collect, payer: 'red' }, registry))).toEqual(['test/stop'])
    expect(() => advance(both, { ...collect, payer: 'red', vault: true }, registry)).toThrow(/may not put/)
    const plain = { ...state, lores: { ...state.lores, red: [IRE_OF_THE_TYCOONS] } }
    expect(contentsOf(advance(plain, collect, registry).state.resources, TRUST)).toHaveLength(1)
  })

  it('counts for Tyrant and for Tycoon, is had and spent by nobody, and can be stolen', () => {
    const state = captured(vaulted(vaulted(guarding(), 'red', 'Fuel', 2), 'red', 'Material'), 'red', 'yellow')
    expect([metric(state, 'red', 'Tyrant'), metric(state, 'red', 'Tycoon'), resourcesHad(state, 'red', 'Fuel')]).toEqual([4, 3, 2])
    const spends = actions(advance({ ...state, current: 'red' }, { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 2 }, registry))
    expect(spends.some((a) => a['resource'] === 'Fuel')).toBe(false)
    expect(state.hooks.alsoStealable!(state, 'red')!.map((o) => [parseResourceToken(o.token).resource, o.from])).toEqual([
      ['Fuel', 'Green Vault'],
      ['Fuel', 'Green Vault'],
      ['Material', 'Green Vault'],
    ])
    // It has no raid cost, so a raid takes none of it.
    expect(state.hooks.alsoRaidable!(state, 'red') ?? []).toEqual([])
  })

  it('goes back to the supply as Tyrant is scored, whoever wins it, and stays for any other', () => {
    const start = vaulted(vaulted(guarding(), 'red', 'Fuel', 2), 'red', 'Material')
    const fuel = supplyOf(start.resources, 'Fuel').length
    const stays = scoring(declaring(start, 'Warlord', 'Tycoon'))
    expect(inVault(stays, 'red')).toEqual(['Fuel', 'Fuel', 'Material'])
    // Alone in the box, with no piece taken by anyone.
    const alone = scoring(declaring(start, 'Tyrant'))
    expect([inVault(alone, 'red'), supplyOf(alone.resources, 'Fuel').length]).toEqual([[], fuel + 2])
    expect(alone.log).toContain('Chapter cleanup: all captives returned')
    expect(alone.log).toContain('red won Tyrant for 5 power')
    const lost = captured(captured(declaring(start, 'Tyrant'), 'yellow', 'blue', 3), 'yellow', 'white')
    const after = scoring(lost)
    expect(power(lost, after)).toEqual({ yellow: 5, red: 3 })
    expect(inVault(after, 'red')).toEqual([])
    // Taken again, it is asked about again.
    expect(offered(asks(given(advance(after, GO, registry).state, 'red', 'Fuel')))).toContain(VAULT)
  })

  it('may be taken by a War Demand, for the First Regent’s own Captives', () => {
    let state = withCampaignState(vaulted(vaulted(guarding(), 'red', 'Fuel', 2), 'red', 'Material'), {
      firstRegent: 'yellow',
      regents: ['red', 'yellow'],
      policy: 'war',
    })
    state = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Relic')[0]!, slotsOf(state, 'red')[0]!) }
    const r = advance(state, { type: 'campaign/demand', faction: 'yellow', from: ['red'], then: STOP }, registry)
    // One of each kind, as they are alike, and never the Relic, which is no Captive.
    const offers = actions(r).filter((a) => a['captive'] !== undefined)
    expect(offers.map((a) => a['label'])).toEqual([expect.stringContaining('Material captive'), expect.stringContaining('Fuel captive')])
    const { state: after } = answered(r, (a) => a === offers[1])
    expect([inVault(after, 'red'), inVault(after, 'yellow')]).toEqual([['Fuel', 'Material'], ['Fuel']])
    // The taker does not hold the lore: a Captive, and no Fuel of theirs.
    expect([metric(after, 'yellow', 'Tyrant'), metric(after, 'yellow', 'Tycoon')]).toEqual([1, 0])
    expect(after.log).toContain('yellow collected a Fuel captive from red')
  })

  it('in another player’s hands is theirs from then on, and what is in the Captives stays there', () => {
    let state = given(vaulted(guarding(), 'red', 'Fuel', 2), 'yellow', 'Material')
    state = { ...state, lores: { ...state.lores, red: [IRE_OF_THE_TYCOONS], yellow: [GREEN_VAULT] } }
    const r = advance(state, GO, registry)
    // What the new holder held is theirs already, and is not asked about.
    expect(stopped(r)).toBe(true)
    expect(campaignState(r.state).vault).toEqual({ holder: 'yellow', kept: slotsOf(r.state, 'yellow').flatMap((s) => contentsOf(r.state.resources, s)) })
    // Red's are Captives still, but frozen no longer: no Fuel of theirs, and nobody's to steal.
    expect([metric(r.state, 'red', 'Tyrant'), metric(r.state, 'red', 'Tycoon')]).toEqual([2, 0])
    expect(r.state.hooks.alsoStealable!(r.state, 'red') ?? []).toEqual([])
    expect(guardedNow(guardedBy(r.state, {}), 'red')).toMatchObject({ by: 2 })
    expect(labels(asks(given(r.state, 'yellow', 'Fuel'), 'yellow'))).toEqual(['Put the Fuel in your Captives', 'Keep the Fuel'])
    expect(offered(asks(given(r.state, 'red', 'Fuel')))).not.toContain(VAULT)
    // With nobody holding it, nothing is asked and nothing is kept in mind.
    const gone = advance({ ...r.state, lores: { ...r.state.lores, yellow: [] } }, GO, registry).state
    expect(campaignState(gone).vault).toBeUndefined()
  })

  it('refuses more than was taken, and anyone who does not hold it', () => {
    const r = asks(given(guarding(), 'red', 'Fuel'))
    const put = actions(r)[0]!
    expect(() => advance(r.state, { ...put, fuel: 2 }, registry)).toThrow(/has not just taken/)
    expect(() => advance(r.state, { ...put, faction: 'yellow' }, registry)).toThrow(/does not hold Green Vault/)
  })
})

describe("the Guardian's objective", () => {
  const start = (): GameState => guardedBy(captured(vaulted(vaulted(guarding(), 'red', 'Fuel', 2), 'red', 'Material'), 'red', 'yellow'), { red: 2, yellow: 1 })

  it('counts the resources in their Captives and the planets they control, with neither ambition declared', () => {
    const state = start()
    // The agent is a Captive, and no resource.
    const why = '1 Material and 2 Fuel in their Captives with Tyrant not declared, and controlling 2 Material and Fuel planets with Edenguard not declared'
    expect(guardedNow(state, 'red')).toEqual({ by: 5, why })
    const after = scoring(declaring(state, 'Warlord'))
    expect(objectiveOf(after, 'red')).toBe(11)
    expect(after.log).toContain(`red advanced their objective 5 for ${why}: 11 to go`)
  })

  it('counts each for its own ambition won, on the table before the Captives go back', () => {
    const won = declaring(start(), 'Tyrant', 'Edenguard')
    expect(guardedNow(won, 'red')).toMatchObject({ by: 5, why: expect.stringContaining('Tyrant won') })
    const after = scoring(won)
    expect([objectiveOf(after, 'red'), inVault(after, 'red')]).toEqual([11, []])
    // Tyrant lost, and Edenguard won.
    const outdone = captured(captured(won, 'yellow', 'blue', 4), 'yellow', 'white', 3)
    expect(guardedNow(outdone, 'red')).toMatchObject({ by: 2 })
    expect(objectiveOf(scoring(outdone), 'red')).toBe(14)
  })

  it('counts nothing for an ambition tied or lost', () => {
    for (const counts of [{ red: 2, yellow: 2 }, { red: 1, yellow: 2 }]) {
      const state = declaring(guardedBy(guarding(), counts), 'Edenguard', 'Tyrant')
      expect(guardedNow(state, 'red')).toBeUndefined()
      expect(objectiveOf(scoring(state), 'red')).toBe(16)
    }
  })

  it('is nothing under the rules before, where the fate is not built', () => {
    expect(objectiveOf(scoring({ ...start(), rulesVersion: 36 }), 'red')).toBe(16)
  })
})

describe('whole games with a Guardian', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** One who answers at random, takes the Guardian when they can, and calls no Summit. */
  function player(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = ask.actions.find((a) => a.type === 'campaign/summit-call')
    if (call !== undefined) return ask.actions.find((a) => a.type === 'action/skip') ?? call
    const pick = ask.actions.find((a) => (a.type === 'campaign/choose-fate' && a['fate'] === 'guardian') || a['ambition'] === 'Edenguard')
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

  /** Three "C" fates are built, so a table of three plays Act III to the campaign's end. */
  it.each([2, 3])('%i players play Act III to the end of the campaign, and every save replays', (players) => {
    const seen = { guardians: 0, asked: 0, declared: 0, scored: 0, advanced: 0 }
    const seats = SEATS.slice(0, players)
    for (let seed = 1; seed <= 16; seed++) {
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      let begun = false
      const inTheGame = (): number => ['Material', 'Fuel'].reduce((n, x) => n + tokensOf(r.state, x as Resource), 0)
      const tokens = inTheGame()
      for (let i = 0; i < 60000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        if (atActThree(r)) begun = true
        const asked = r.continue.faction
        if (r.continue.actions.some((a) => a.type === VAULT)) seen.asked += 1
        // Whoever holds Ire is offered no declaration of Tycoon.
        if ((r.state.lores[asked] ?? []).includes(IRE_OF_THE_TYCOONS)) {
          expect(r.continue.actions.some((a) => /declare|populist|tycoon/.test(a.type) && a['ambition'] === 'Tycoon'), `seed ${seed}`).toBe(false)
        }
        r = applyExternal(r, player(r.continue, random), registry)
      }
      expect(begun, `seed ${seed}`).toBe(true)
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(r.state.act, `seed ${seed}`).toBe(3)
      const { fates } = campaignState(r.state)
      if (Object.values(fates).includes('guardian')) seen.guardians += 1
      // Nothing takes a Material or Fuel out of the game.
      expect(inTheGame(), `seed ${seed}`).toBe(tokens)
      for (const line of r.state.log) {
        if (/ declared Edenguard/.test(line)) seen.declared += 1
        if (/ won Edenguard for /.test(line)) seen.scored += 1
        if (/ advanced their objective \d+ for .*(Tyrant|Edenguard) (won|not declared)/.test(line)) seen.advanced += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0)
  }, 120000)
})
