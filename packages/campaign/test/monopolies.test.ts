/**
 * The Magnate kept for Act II (Fate 3, `monopolies.ts`), PR K7 of docs/29: offered to a player who
 * completed as the Magnate; the setup; Gain Monopolies, with what is in play and what a player has;
 * a Monopoly's supply, wherever a rule reads it; the objective; War Profiteering, in who is ahead
 * and in the scoring; and Monopoly Consent, in a deal and in the Call to Order.
 */

import {
  AMBITIONS,
  Continue as C,
  CourtPile,
  Location,
  MERCHANT_LEAGUE,
  OATH_OF_PEACE,
  RESOURCES,
  RULES_VERSION,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  hasResource,
  isResourceToken,
  keepersTrustBars,
  metric,
  move,
  parseFigureId,
  parseResourceToken,
  phantomHolding,
  place,
  recordRulesVersion,
  register,
  resourceToken,
  resourcesHad,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  unhandled,
  weaponReach,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  Favors,
  GAIN_MONOPOLIES,
  GUILD_NEGOTIATIONS,
  LEAGUE,
  MAGNATE_ACT_TWO_OBJECTIVE,
  MONOPOLIES,
  MONOPOLY_CONSENT,
  WAR_PROFITEERING,
  WITNESS_PSIONIC,
  campaignOptions,
  campaignRegistry,
  campaignState,
  consentsOf,
  fateInfo,
  fatesForSeats,
  favorsOf,
  hasTheMost,
  inPlay,
  isBuilt,
  itemsFrom,
  monopoliesOf,
  monopolist,
  nextFateOf,
  notApplied,
  objectiveOf,
  resolutionApplies,
  resolutionOf,
  warProfiteering,
  weaponsHeld,
  withCampaignState,
} from '../src/index.js'
import { advanceForChapterEnd } from '../src/fates.js'
import { describeEffect } from '../src/effects.js'
import { MAGNATE_ACT_TWO } from '../src/monopolies.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { TRUST } from '../src/edicts.js'
import type { FateId } from '../src/state.js'

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const run = (state: GameState, action: Action): RuleResult =>
  advance({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] }, action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return applyExternal(r, pick, registry)
}

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Magnate. */
function afterSetup(players = 3, rulesVersion?: number, seed = 5, others: Partial<Record<FactionId, FateId>> = {}): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, { yellow: 'magnate', ...others }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/**
 * Every resource back in the supply, whoever had it and wherever it was, but for the ambition
 * boxes.
 */
function cleared(state: GameState): GameState {
  let { resources } = state
  for (const [id, at] of state.resources.at) {
    if (!isResourceToken(id) || at === ResourceSlot.ambitionBoxes() || at.startsWith('supply:')) continue
    resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  return { ...state, resources }
}

/**
 * Act II with yellow the Magnate kept and set up, all six slots open to everyone, no resources or
 * Guild cards held.
 */
function table(players = 3): GameState {
  let state: GameState = cleared({ ...afterSetup(players), act: 2, chapter: 1, round: 1 })
  let { courtCards } = state
  let figures = register(state.figures, 'test:built')
  for (const f of state.factions) {
    for (const id of securedCards(state, f)) courtCards = move(courtCards, id, CourtPile.discard())
    for (const id of contentsOf(figures, Location.reserve(f))) {
      if (parseFigureId(id).piece === 'City') figures = move(figures, id, 'test:built')
    }
  }
  state = withCampaignState({ ...state, courtCards, figures }, { objectives: {} })
  return MAGNATE_ACT_TWO.setUp(state, 'yellow', STOP).state
}

/** `faction` given these resources from the supply, into its open slots. */
function having(state: GameState, faction: FactionId, ...kinds: Resource[]): GameState {
  let { resources } = state
  for (const r of kinds) {
    const slot = slotsOf(state, faction).find((s) => contentsOf(resources, s).length === 0)!
    resources = move(resources, supplyOf(resources, r)[0]!, slot)
  }
  return { ...state, resources }
}
const times = (n: number, r: Resource): Resource[] => Array.from({ length: n }, () => r)

/** `n` of `r` from the supply onto a pile of the resource tracker. */
function onto(state: GameState, pile: string, r: Resource, n: number): GameState {
  let resources = state.resources.contents.has(pile) ? state.resources : register(state.resources, pile)
  for (const id of supplyOf(resources, r).slice(0, n)) resources = move(resources, id, pile)
  return { ...state, resources }
}

/** These Monopolies already held. */
const held = (state: GameState, monopolies: Partial<Record<Resource, FactionId>>): GameState => withCampaignState(state, { monopolies })

const guild = (state: GameState, faction: FactionId, card: string): GameState => {
  const pile = CourtPile.secured(faction)
  const { courtCards } = state
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
}

const agents = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent')
/** `holder` holding `n` of `of`'s agents as Favors. */
function owed(state: GameState, holder: FactionId, of: FactionId, n: number): GameState {
  let { figures } = state
  for (const id of agents(state, of).slice(0, n)) figures = move(figures, id, Favors(holder))
  return { ...state, figures }
}
const favors = (state: GameState, holder: FactionId, of: FactionId): number =>
  favorsOf(state, holder).filter((id) => parseFigureId(id).color === of).length
/** `n` of blue's ships in `f`'s Trophies. */
function trophies(state: GameState, f: FactionId, n: number): GameState {
  let { figures } = state
  const ships = contentsOf(figures, Location.reserve('blue')).filter((id) => parseFigureId(id).piece === 'Ship')
  for (const id of ships.slice(0, n)) figures = move(figures, id, Location.trophies(f))
  return { ...state, figures }
}

const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')
const monopolies = (state: GameState): unknown => campaignState(state).monopolies
const since = (before: GameState, after: RuleResult | GameState): string[] =>
  ('state' in after ? after.state : after).log.slice(before.log.length)
const slotCount = (state: GameState, f: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, f), r)

const ARMS_UNION = 'bc11'
const MINING_INTEREST = 'bc02'

// --- keeping the fate ----------------------------------------------------------------------------

describe('a Magnate who completed Act I', () => {
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }
  const asksYellow = (r: RuleResult): boolean => askedOf(r) === 'yellow' && asked(r)[0]!.type === 'campaign/choose-fate'

  it('is offered the fate to keep, and Act II is set up with it', () => {
    let r = endAct(afterSetup(2))
    while (!asksYellow(r)) r = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('magnate')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'magnate')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('magnate')

    for (let i = 0; i < 60 && (r.state.act !== 2 || marker(r.state) === undefined); i++) r = applyExternal(r, asked(r)[0]!, registry)
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('magnate')
    expect(marker(r.state)).toBe(12)
    expect(monopolies(r.state)).toEqual({})
    expect(warProfiteering(r.state)).toBe(true)
    // Merchant League comes too, and the Cartels wait for Act II's own Resolution card.
    expect(securedCards(r.state, 'yellow')).toContain(MERCHANT_LEAGUE)
    expect(contentsOf(r.state.courtCards, 'campaign:set-aside:magnate')).toHaveLength(5)
  })

  it('is not, in a game recorded before the Magnate was built for Act II', () => {
    const r = endAct(afterSetup(2, 28))
    expect(isBuilt('magnate', 2, 28)).toBe(false)
    expect(isBuilt('magnate', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('magnate')
    expect(r.state.log.join('\n')).toContain('the Magnate is not built for Act II')
  })
})

describe('the setup', () => {
  it('puts the Monopolies, the edict, the law and the Summit card in play and the marker on 12, and nothing else', () => {
    expect(MAGNATE_ACT_TWO_OBJECTIVE).toEqual({ 2: 12, 3: 12, 4: 12 })
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      expect(campaignState(before)).toMatchObject({ laws: undefined, edicts: undefined, monopolies: undefined })
      const r = MAGNATE_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(marker(r.state)).toBe(12)
      expect(r.continue).toEqual(C.then(STOP))
      const { laws, edicts, monopolies: cards, objectives: _marker, ...rest } = campaignState(r.state)
      const { laws: _none, edicts: _nor, monopolies: _yet, objectives: _was, ...was } = campaignState(before)
      expect([laws, edicts, cards]).toEqual([[MONOPOLY_CONSENT, WAR_PROFITEERING], [GAIN_MONOPOLIES], {}])
      expect(rest).toEqual(was)
      expect({ ...r.state, ext: before.ext, log: before.log }).toEqual(before)
    }
  })

  it('keeps the laws and the edicts already in force', () => {
    const before = withCampaignState({ ...afterSetup(), act: 2 }, { laws: ['f01-04'], edicts: ['f01-13'] })
    const { laws, edicts } = campaignState(MAGNATE_ACT_TWO.setUp(before, 'yellow', STOP).state)
    expect([laws, edicts]).toEqual([['f01-04', MONOPOLY_CONSENT, WAR_PROFITEERING], ['f01-13', GAIN_MONOPOLIES]])
  })

  it('has its information by act', () => {
    expect(fateInfo('magnate', 1).objective).toBe('Close Deals with Rivals')
    expect(fateInfo('magnate', 2)).toMatchObject({
      objective: 'Corner the Market',
      cards: [],
      laws: [{ id: WAR_PROFITEERING, name: 'War Profiteering' }],
      edicts: [{ id: GAIN_MONOPOLIES, name: 'Gain Monopolies' }],
      summits: [{ id: MONOPOLY_CONSENT, name: 'Monopoly Consent' }],
    })
    expect(fateInfo('magnate', 2).shared?.map((c) => c.id)).toEqual(['f03-13', 'f03-14', 'f03-15', 'f03-16', 'f03-17'])
    expect(MONOPOLIES.map((m) => m.resource).sort()).toEqual([...RESOURCES].sort())
  })
})

// --- Gain Monopolies -----------------------------------------------------------------------------

describe('Gain Monopolies', () => {
  const gain = (state: GameState): RuleResult => run(state, { type: 'campaign/monopolies', then: STOP })

  it('gives each Monopoly to a player with more than half of its resource, and asks nothing', () => {
    const state = having(having(table(), 'red', ...times(3, 'Material'), 'Fuel', 'Fuel'), 'yellow', ...times(4, 'Relic'))
    const r = gain(state)
    expect(stopped(r)).toBe(true)
    expect(monopolies(r.state)).toEqual({ Material: 'red', Relic: 'yellow' })
    expect(monopoliesOf(r.state, 'red')).toEqual(['Material'])
    expect([monopolist(r.state, 'Relic'), monopolist(r.state, 'Fuel')]).toEqual(['yellow', undefined])
    expect(since(state, r)).toEqual([
      'Gain Monopolies: red took the Material Monopoly from the supply, with 3 of the 5 Material in play',
      'Gain Monopolies: yellow took the Relic Monopoly from the supply, with 4 of the 5 Relic in play',
      'yellow advanced their objective 1 for the Relic Monopoly from the supply: 11 to go',
    ])
    // No token has moved: the supply stays where everyone gains from.
    expect(r.state.resources).toEqual(state.resources)
  })

  it('says so when nothing changes hands', () => {
    const state = having(table(), 'red', 'Material', 'Material')
    const r = gain(state)
    expect(monopolies(r.state)).toEqual({})
    expect(since(state, r)).toEqual(['Gain Monopolies: no Monopoly changed hands'])
  })

  it('a holder keeps a Monopoly with less than half, until another player has more', () => {
    // Red has one Fuel and the supply of two; blue has two, and then three.
    const short = held(having(having(table(), 'red', 'Fuel'), 'blue', 'Fuel', 'Fuel'), { Fuel: 'red' })
    expect(monopolies(gain(short).state)).toEqual({ Fuel: 'red' })
    const spentAll = held(having(having(table(), 'yellow', 'Fuel', 'Fuel'), 'blue', 'Fuel', 'Fuel'), { Fuel: 'red' })
    expect(resourcesHad(spentAll, 'red', 'Fuel')).toBe(1)
    expect(monopolies(gain(spentAll).state)).toEqual({ Fuel: 'red' })
    const taken = having(short, 'blue', 'Fuel')
    const r = gain(taken)
    expect(monopolies(r.state)).toEqual({ Fuel: 'blue' })
    expect(since(taken, r)).toEqual(['Gain Monopolies: blue took the Fuel Monopoly from red, with 3 of the 5 Fuel in play'])
  })

  it('the Magnate advances for one from the supply, and not for one from a rival', () => {
    const state = held(having(table(), 'yellow', ...times(3, 'Fuel'), ...times(3, 'Psionic')), { Fuel: 'red' })
    const r = gain(state)
    expect(monopolies(r.state)).toEqual({ Fuel: 'yellow', Psionic: 'yellow' })
    expect(marker(r.state)).toBe(11)
    // And a rival's gain is nobody's advance.
    expect(marker(gain(having(table(), 'red', ...times(3, 'Fuel'))).state)).toBe(12)
  })

  it('takes a completed marker no further', () => {
    const state = withCampaignState(having(table(), 'yellow', ...times(3, 'Fuel')), { objectives: { yellow: 0 } })
    expect(marker(gain(state).state)).toBe(0)
  })

  it('counts the Imperial Trust for the First Regent, and a Merchant League for its holder', () => {
    const { firstRegent } = campaignState(table())
    const other = SEATS.slice(0, 3).find((f) => f !== firstRegent)!
    const trusted = having(onto(table(), TRUST, 'Relic', 2), firstRegent!, 'Relic')
    expect(resourcesHad(trusted, firstRegent!, 'Relic')).toBe(3)
    expect(monopolies(gain(trusted).state)).toEqual({ Relic: firstRegent })
    // Someone else with the tile has them, and nobody has while there is no First Regent.
    expect(hasTheMost(withCampaignState(having(trusted, other, 'Relic'), { firstRegent: other }), 'Relic')).toBe(other)
    expect(hasTheMost(withCampaignState(trusted, { firstRegent: undefined }), 'Relic')).toBeUndefined()

    const league = guild(onto(having(table(), 'blue', 'Weapon'), LEAGUE, 'Weapon', 2), 'blue', MERCHANT_LEAGUE)
    expect(hasTheMost(league, 'Weapon')).toBe('blue')
  })

  it('counts no Guild card as a resource', () => {
    const state = guild(having(table(), 'red', 'Weapon', 'Weapon'), 'red', ARMS_UNION)
    expect(resourcesHad(state, 'red', 'Weapon')).toBe(2)
    expect(hasTheMost(state, 'Weapon')).toBeUndefined()
  })

  it('leaves out the resources on the two-player ambition boxes', () => {
    const four = onto(table(2), ResourceSlot.ambitionBoxes(), 'Material', 5)
    const boxed = contentsOf(four.resources, ResourceSlot.ambitionBoxes()).filter((id) => id.startsWith('Material')).length
    expect(boxed).toBeGreaterThan(0)
    expect(inPlay(four, 'Material')).toBe(5 - boxed)
    // Two on the boxes leave three in play, so two are more than half.
    const bare = table(2)
    let { resources } = bare
    for (const id of contentsOf(resources, ResourceSlot.ambitionBoxes())) {
      if (isResourceToken(id)) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
    }
    const two = onto({ ...bare, resources }, ResourceSlot.ambitionBoxes(), 'Fuel', 2)
    expect(inPlay(two, 'Fuel')).toBe(3)
    const r = gain(having(two, 'red', 'Fuel', 'Fuel'))
    expect(monopolies(r.state)).toEqual({ Fuel: 'red' })
    expect(r.state.log.at(-1)).toBe('Gain Monopolies: red took the Fuel Monopoly from the supply, with 2 of the 3 Fuel in play')
  })

  it("counts a Witness's Psionic once it is in play, and not while it is set aside", () => {
    let state = table()
    const extra = [6, 7, 8, 9].map((n) => resourceToken('Psionic', n))
    state = { ...state, resources: place(register(state.resources, WITNESS_PSIONIC), extra, WITNESS_PSIONIC) }
    expect(inPlay(state, 'Psionic')).toBe(5)
    state = { ...state, resources: move(state.resources, extra[0]!, ResourceSlot.supply('Psionic')) }
    expect(inPlay(state, 'Psionic')).toBe(6)
    // Half of six is not more than half.
    expect(hasTheMost(having(state, 'red', ...times(3, 'Psionic')), 'Psionic')).toBeUndefined()
    expect(hasTheMost(having(state, 'red', ...times(4, 'Psionic')), 'Psionic')).toBe('red')
  })

  it('resolves with the Edicts, after the Policy, and only while it is in force', () => {
    const state = having(table(), 'yellow', ...times(3, 'Psionic'))
    const edicts = (from: GameState): RuleResult => {
      let r = run(from, { type: 'campaign/edicts', then: STOP })
      for (let i = 0; i < 40 && !stopped(r); i++) {
        // The Policy's own questions come first, before a Monopoly has moved.
        expect(monopolies(r.state)).toEqual(monopolies(from))
        r = applyExternal(r, asked(r)[0]!, registry)
      }
      expect(stopped(r)).toBe(true)
      return r
    }
    expect(edicts(state).state.log.filter((l) => l.startsWith('Gain Monopolies:'))).toHaveLength(1)
    const without = edicts(withCampaignState(state, { edicts: undefined }))
    expect(without.state.log.filter((l) => l.startsWith('Gain Monopolies:'))).toEqual([])
    expect(monopolies(without.state)).toEqual({})
  })
})

// --- a Monopoly's supply -------------------------------------------------------------------------

describe("a Monopoly's supply", () => {
  it('counts toward its ambition for its holder, and wherever a rule asks what a player has', () => {
    const state = held(having(table(), 'red', 'Material', 'Weapon'), { Material: 'red', Fuel: 'yellow', Psionic: 'blue', Weapon: 'red' })
    expect(metric(state, 'red', 'Tycoon')).toBe(5)
    expect(metric(state, 'yellow', 'Tycoon')).toBe(5)
    expect(metric(state, 'blue', 'Tycoon')).toBe(0)
    expect(metric(state, 'blue', 'Empath')).toBe(5)
    expect(SEATS.slice(0, 3).map((f) => metric(state, f, 'Keeper'))).toEqual([0, 0, 0])
    // One in a slot, four in the supply.
    expect([weaponReach(state, 'red'), weaponsHeld(state, 'red'), resourcesHad(state, 'red', 'Weapon')]).toEqual([5, 5, 5])
    expect(hasResource(state, 'yellow', 'Fuel')).toBe(true)
  })

  it("is had, as a Cartel's is, for Keeper's Trust", () => {
    const keeper: GameState = {
      ...having(table(), 'blue', 'Fuel'),
      lores: { blue: ['lore21'] },
      declared: [{ ambition: 'Keeper', marker: { high: 5, low: 3 }, round: 1 }],
    }
    expect(keepersTrustBars(keeper, 'blue', 'red', 'Fuel')).toBe(false)
    expect(keepersTrustBars(held(keeper, { Fuel: 'red' }), 'blue', 'red', 'Fuel')).toBe(true)
  })

  it('stays for everyone to gain from, and is not its holder\'s to give', () => {
    const state = held(having(table(), 'red', 'Relic'), { Relic: 'red', Fuel: 'red' })
    const given = itemsFrom(state, 'red', 'blue').filter((i) => i.kind === 'resource')
    expect(given).toEqual([{ kind: 'resource', from: 'red', to: 'blue', resource: 'Relic' }])
    const league = guild(state, 'blue', MERCHANT_LEAGUE)
    const declared = run({ ...league, resources: league.resources.contents.has(LEAGUE) ? league.resources : register(league.resources, LEAGUE) }, {
      type: 'campaign/league-gain',
      faction: 'blue',
      resource: 'Relic',
      gained: 1,
      then: STOP,
    })
    expect(resourcesHad(declared.state, 'blue', 'Relic')).toBe(1)
    expect(resourcesHad(declared.state, 'red', 'Relic')).toBe(4)
  })

  it('leaves the card with its holder when it is empty', () => {
    const state = held(having(having(table(), 'red', ...times(2, 'Relic')), 'blue', ...times(2, 'Relic'), 'Fuel'), { Relic: 'yellow' })
    const empty = having(state, 'red', 'Fuel')
    const none = onto(empty, 'test:gone', 'Relic', 1)
    expect(supplyOf(none.resources, 'Relic')).toEqual([])
    expect(resourcesHad(none, 'yellow', 'Relic')).toBe(0)
    expect(monopolist(run(none, { type: 'campaign/monopolies', then: STOP }).state, 'Relic')).toBe('yellow')
  })
})

describe('the objective, at a chapter\'s end', () => {
  it('is 1 for each Monopoly the Magnate has, wherever they got it', () => {
    const state = held(table(), { Fuel: 'yellow', Weapon: 'yellow', Relic: 'red' })
    const after = advanceForChapterEnd(state)
    expect(marker(after)).toBe(10)
    expect(after.log.at(-1)).toBe('yellow advanced their objective 2 for their 2 Monopolies: 10 to go')
    const one = advanceForChapterEnd(held(table(), { Fuel: 'yellow' }))
    expect(one.log.at(-1)).toBe('yellow advanced their objective 1 for their Monopoly: 11 to go')
    const none = held(table(), { Relic: 'red' })
    expect(advanceForChapterEnd(none)).toBe(none)
  })
})

// --- War Profiteering ----------------------------------------------------------------------------

describe('War Profiteering', () => {
  it('counts Weapons with the Trophies for every player: resources, Guild cards and a Monopoly', () => {
    let state = trophies(having(table(), 'red', 'Weapon', 'Weapon'), 'red', 1)
    state = guild(state, 'yellow', ARMS_UNION)
    expect(SEATS.slice(0, 3).map((f) => metric(state, f, 'Warlord'))).toEqual([3, 1, 0])
    expect(metric(held(state, { Weapon: 'yellow' }), 'yellow', 'Warlord')).toBe(4)
    // Without the law it is Trophies alone, and no other ambition is different.
    const without = withCampaignState(state, { laws: undefined })
    expect(SEATS.slice(0, 3).map((f) => metric(without, f, 'Warlord'))).toEqual([1, 0, 0])
    for (const a of AMBITIONS.filter((x) => x !== 'Warlord')) expect(metric(state, 'red', a)).toBe(metric(without, 'red', a))
  })

  const scored = (state: GameState): GameState =>
    run({ ...state, declared: [{ ambition: 'Warlord', marker: { high: 5, low: 3 }, round: 1 }] }, { type: 'ambition/score' }).state
  const winners = (state: GameState): string[] => state.ambitionWins.map((w) => w.faction)

  it('scores Warlord by it', () => {
    const state = trophies(having(table(), 'red', 'Weapon', 'Weapon'), 'yellow', 1)
    expect(winners(scored(state))).toEqual(['red'])
    expect(winners(scored(withCampaignState(state, { laws: undefined })))).toEqual(['yellow'])
  })

  it('is played beside the Weapons on the two-player Warlord box, which counted already', () => {
    const state = having(onto(table(2), ResourceSlot.ambitionBoxes(), 'Weapon', 1), 'red', 'Weapon')
    // The boxes have as many or more, so red's one Weapon is no win.
    expect(phantomHolding(state, 'Warlord')).toBeGreaterThan(0)
    expect(metric(state, 'red', 'Warlord')).toBe(1)
    expect(winners(scored(state))).toEqual([])
  })

  it('still ranks a player with the Oath of Peace, and pays them nothing', () => {
    const state: GameState = { ...having(having(table(), 'red', 'Weapon', 'Weapon'), 'blue', 'Weapon'), lores: { red: [OATH_OF_PEACE] } }
    const after = scored(state)
    expect(after.ambitionWins).toEqual([{ faction: 'red', ambition: 'Warlord', power: 0 }])
    expect([after.power['red'] ?? 0, (after.power['blue'] ?? 0) - (state.power['blue'] ?? 0)]).toEqual([state.power['red'] ?? 0, 3])
  })
})

// --- Monopoly Consent ----------------------------------------------------------------------------

describe('Monopoly Consent', () => {
  const called = (state: GameState, caller: FactionId): RuleResult => run(state, { type: 'campaign/summit-call', faction: caller, then: STOP })
  /** `by` offering `rival` a deal of these actions, by their labels. */
  const offered = (state: GameState, by: FactionId, rival: FactionId, ...items: string[]): RuleResult => {
    let r = choose(choose(called(state, by), 'Open the Negotiations'), `Offer ${rival} a deal`)
    for (const item of items) r = choose(r, item)
    return choose(r, `Offer the deal to ${rival}`)
  }
  const summit = (r: RuleResult) => campaignState(r.state).summit
  const gives = (state: GameState, from: FactionId, to: FactionId, r: Resource): string => {
    const all = labels(choose(choose(called(state, from), 'Open the Negotiations'), `Offer ${to} a deal`))
    const label = all.find((l) => l.startsWith(`${from} gives ${to}`) && l.includes(r))
    if (label === undefined) throw new Error(`no ${r} to give: ${all.join(' | ')}`)
    return label
  }

  it('waits for the holder once the rival has accepted, and the resource moves with their consent', () => {
    const state = held(having(table(4), 'red', 'Relic'), { Relic: 'blue' })
    const offer = offered(state, 'red', 'yellow', gives(state, 'red', 'yellow', 'Relic'), 'yellow promises red a Favor')
    expect(consentsOf(offer.state, summit(offer)!.deal!)).toEqual(['blue'])
    const accepted = choose(offer, 'Accept the deal')
    expect(askedOf(accepted)).toBe('blue')
    expect(labels(accepted)).toEqual(['Consent to the deal', 'Refuse your consent'])
    expect(accepted.state.resources).toEqual(state.resources)

    const done = choose(accepted, 'Consent to the deal')
    expect([slotCount(done.state, 'red', 'Relic'), slotCount(done.state, 'yellow', 'Relic')]).toEqual([0, 1])
    expect(favors(done.state, 'red', 'yellow')).toBe(1)

    const refused = choose(accepted, 'Refuse your consent')
    expect(refused.state.resources).toEqual(state.resources)
    expect(refused.state.figures).toEqual(state.figures)
    expect(summit(refused)!.deal).toBeUndefined()
  })

  it('is asked of each holder in turn order, for each resource in a deal of several', () => {
    const state = held(having(having(table(4), 'red', 'Relic', 'Fuel', 'Material'), 'yellow', 'Psionic'), {
      Relic: 'white',
      Fuel: 'blue',
      Psionic: 'blue',
      Weapon: 'white',
    })
    const deal = offered(
      state,
      'red',
      'yellow',
      gives(state, 'red', 'yellow', 'Relic'),
      gives(state, 'red', 'yellow', 'Fuel'),
      gives(state, 'red', 'yellow', 'Material'),
      gives(state, 'yellow', 'red', 'Psionic'),
    )
    // Blue for the Fuel and the Psionic, once; white for the Relic; nobody for the Material.
    expect(consentsOf(deal.state, summit(deal)!.deal!)).toEqual(['blue', 'white'])
    const first = choose(deal, 'Accept the deal')
    expect([askedOf(first), summit(first)!.deal!.waiting]).toEqual(['blue', ['blue', 'white']])
    const second = choose(first, 'Consent to the deal')
    expect([askedOf(second), summit(second)!.deal!.waiting]).toEqual(['white', ['white']])
    expect(second.state.resources).toEqual(state.resources)
    // One refusal ends all of it.
    expect(choose(second, 'Refuse your consent').state.resources).toEqual(state.resources)
    const done = choose(second, 'Consent to the deal')
    expect(RESOURCES.map((r) => slotCount(done.state, 'yellow', r))).toEqual([1, 1, 0, 1, 0])
    expect(slotCount(done.state, 'red', 'Psionic')).toBe(1)
  })

  it('is not needed where the holder gives or takes it, or nobody has the Monopoly', () => {
    const relic = having(table(), 'red', 'Relic')
    for (const holder of ['red', 'blue', undefined] as const) {
      const state = held(relic, holder === undefined ? { Fuel: 'yellow' } : { Relic: holder })
      const offer = offered(state, 'red', 'blue', gives(state, 'red', 'blue', 'Relic'))
      expect(consentsOf(offer.state, summit(offer)!.deal!)).toEqual([])
      expect(slotCount(choose(offer, 'Accept the deal').state, 'blue', 'Relic')).toBe(1)
    }
  })

  it('is needed for a resource off the Merchant League', () => {
    const state = held(guild(onto(table(), LEAGUE, 'Fuel', 1), 'red', MERCHANT_LEAGUE), { Fuel: 'yellow' })
    const offer = offered(state, 'red', 'blue', gives(state, 'red', 'blue', 'Fuel'))
    expect(askedOf(choose(offer, 'Accept the deal'))).toBe('yellow')
  })

  it("stands beside the Advocate's, for a deal with a Guild card in it too", () => {
    let state = held(guild(having(table(4), 'red', 'Relic'), 'red', ARMS_UNION), { Relic: 'white' })
    const { laws, fates } = campaignState(state)
    state = withCampaignState(state, { laws: [...laws!, GUILD_NEGOTIATIONS], fates: { ...fates, blue: 'advocate' } })
    const offer = offered(state, 'red', 'yellow', 'red gives yellow Arms Union', gives(state, 'red', 'yellow', 'Relic'))
    expect(consentsOf(offer.state, summit(offer)!.deal!)).toEqual(['blue', 'white'])
  })

  describe('in the Call to Order', () => {
    const forcing = (state: GameState, caller: FactionId, rival: FactionId): RuleResult => {
      const pick = asked(called(state, caller)).find((a) => a.type === 'campaign/summit-return' && a['rival'] === rival)
      if (pick === undefined) throw new Error(`${caller} cannot force ${rival}`)
      return applyExternal(called(state, caller), pick, registry)
    }
    const resourceOffers = (r: RuleResult): Action[] => asked(r).filter((a) => (a['item'] as { kind?: string } | undefined)?.kind === 'resource')

    it('is asked for, and nothing is paid until it is given', () => {
      const state = held(owed(having(table(), 'red', 'Relic'), 'blue', 'red', 3), { Relic: 'yellow' })
      const [offer, ...others] = resourceOffers(forcing(state, 'blue', 'red'))
      expect(others).toEqual([])
      expect(offer).toMatchObject({ consent: 'yellow' })
      const cost = offer!['cost'] as number
      const waiting = choose(forcing(state, 'blue', 'red'), String(offer!['label']))
      expect(askedOf(waiting)).toBe('yellow')
      expect(waiting.continue).toMatchObject({ prompt: 'The Summit: blue would force red to give up 1 Relic, and needs your consent' })
      expect(waiting.state.figures).toEqual(state.figures)
      const done = choose(waiting, 'Consent')
      expect(slotCount(done.state, 'blue', 'Relic')).toBe(1)
      expect(favors(done.state, 'blue', 'red')).toBe(3 - cost)
      const refused = choose(waiting, 'Refuse your consent')
      expect([refused.state.resources, refused.state.figures]).toEqual([state.resources, state.figures])
      expect(askedOf(refused)).toBe('blue')
    })

    it("or forced, for 1 of the holder's own Favors", () => {
      const state = held(owed(owed(having(table(), 'red', 'Relic'), 'blue', 'red', 3), 'blue', 'yellow', 2), { Relic: 'yellow' })
      const paid = resourceOffers(forcing(state, 'blue', 'red')).find((a) => a['paid'] === true)!
      const done = choose(forcing(state, 'blue', 'red'), String(paid['label']))
      expect(askedOf(done)).toBe('blue')
      expect(slotCount(done.state, 'blue', 'Relic')).toBe(1)
      expect(favors(done.state, 'blue', 'yellow')).toBe(1)
      expect(favors(done.state, 'blue', 'red')).toBe(3 - (paid['cost'] as number))
    })

    it('costs no more than the resource when the holder is the one forced to give it', () => {
      const state = held(owed(having(table(), 'yellow', 'Relic'), 'blue', 'yellow', 3), { Relic: 'yellow' })
      const offers = resourceOffers(forcing(state, 'blue', 'yellow'))
      expect(offers).toHaveLength(1)
      expect(offers[0]!['consent']).toBeUndefined()
      const done = choose(forcing(state, 'blue', 'yellow'), String(offers[0]!['label']))
      expect(slotCount(done.state, 'blue', 'Relic')).toBe(1)
      expect(favors(done.state, 'blue', 'yellow')).toBe(3 - (offers[0]!['cost'] as number))
    })
  })
})

// --- the Resolution card -------------------------------------------------------------------------

describe('the Resolution card (f03-21)', () => {
  const steps = (state: GameState, completed: boolean): string[] =>
    MAGNATE_ACT_TWO.resolve!(state, 'yellow', completed).map((e) => describeEffect(e, 'Magnate'))

  it('completed: Prospectors, and the Cartels and Extortions out of the game', () => {
    const state = table()
    expect(steps(state, true)).toEqual(['gain Prospectors', 'scrap the 5 Cartels and the 2 Extortions'])
    const discarded = { ...state, courtCards: move(state.courtCards, MINING_INTEREST, CourtPile.discard()) }
    expect(steps(discarded, true).at(-1)).toBe('return Mining Interest from the Court discard pile to the Court deck')
  })

  it('failed: a Cartel into the Court for each Monopoly nobody has', () => {
    expect(steps(table(), false)).toEqual([
      'scrap Prospectors, the Material Monopoly, the Fuel Monopoly, the Relic Monopoly, the Psionic Monopoly and the Weapon Monopoly',
      'add the 5 Cartels to the Court deck',
      'add the 2 Extortions to the Court deck',
    ])
    expect(steps(held(table(), { Fuel: 'red', Relic: 'yellow', Weapon: 'red', Psionic: 'blue' }), false)).toEqual([
      'scrap Prospectors and the Material Monopoly',
      'add the Material Cartel to the Court deck',
      'scrap the Fuel Cartel, Weapon Cartel, Psionic Cartel and Relic Cartel',
      'add the 2 Extortions to the Court deck',
    ])
    const all = Object.fromEntries(RESOURCES.map((r) => [r, 'red' as FactionId]))
    expect(steps(held(table(), all), false)).toEqual([
      'scrap Prospectors',
      'scrap the 5 Cartels',
      'add the 2 Extortions to the Court deck',
    ])
  })

  it('is applied from the version that built Act III, and only told before it (`economy.test.ts`)', () => {
    expect([54, 55].map((version) => resolutionApplies('magnate', 2, version))).toEqual([false, true])
    expect(notApplied('magnate', 2)).toBe('not applied, as this game began before its cards were built')
  })
})

// --- whole games ---------------------------------------------------------------------------------

describe('whole games with a Magnate kept', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /**
   * A random player who keeps a fate they completed, gathers resources, and calls Summits to deal
   * in them.
   */
  function player(actions: readonly Action[], random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const first = (type: string): Action | undefined => actions.find((a) => a.type === type)
    const done = first('resources/arrange-done')
    if (done !== undefined) return done
    const kept = actions.find((a) => a.type === 'campaign/choose-fate' && ['magnate', 'steward', 'advocate'].includes(String(a['fate'])))
    if (kept !== undefined) return kept
    const event = first('campaign/mirror')
    if (event !== undefined && random() < 0.6) return event
    const call = first('campaign/summit-call')
    if (call !== undefined) return random() < 0.7 ? call : first('action/skip')!
    const returns = actions.filter((a) => a.type === 'campaign/summit-return')
    if (returns.length > 0 && random() < 0.8) return any(returns)
    const goods = actions.filter((a) => (a['item'] as { kind?: string } | undefined)?.kind === 'resource')
    if (goods.length > 0 && random() < 0.6) return any(goods)
    const accept = first('campaign/summit-accept')
    if (accept !== undefined && random() < 0.6) return accept
    const propose = first('campaign/summit-propose')
    if (propose !== undefined && random() < 0.5) return propose
    if (first('campaign/summit-pass') !== undefined && random() < 0.6) return first('campaign/summit-pass')!
    const gains = actions.filter((a) => a.type === 'campaign/league-gain')
    if (gains.length > 0) return any(gains)
    const taxes = actions.filter((a) => a.type.startsWith('action/tax') || a['action'] === 'Tax')
    if (taxes.length > 0 && random() < 0.6) return any(taxes)
    const real = actions.filter((a) => !ESCAPEY.test(a.type) && a.type !== 'turn/prelude-discard')
    return any(real.length > 0 && random() < 0.8 ? real : actions)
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

  /** What each line that moves the marker may be for. */
  const WHY =
    /^yellow advanced their objective \d+ for (?:the (?:Material|Fuel|Relic|Psionic|Weapon) Monopoly from the supply|their Monopoly|their [2-5] Monopolies): \d+ to go$/
  const TOOK = /^Gain Monopolies: (\w+) took the \w+ Monopoly from (the supply|\w+), with \d of the \d \w+ in play$/

  it.each([
    [2, 1, 12],
    [3, 101, 16],
    [4, 201, 12],
  ])('%i players, with others who kept theirs: the Monopolies add up, and each game replays', (players, from, games) => {
    const seen = { advanced: 0, supply: 0, rival: 0, warlord: 0, consented: 0, withheld: 0, forced: 0, bothKept: 0 }
    for (let seed = from; seed < from + games; seed++) {
      const random = randomOf(seed)
      const other: FateId = seed % 2 === 0 ? 'steward' : 'advocate'
      const start = afterSetup(players, undefined, seed, { red: other })
      const { objectives } = campaignState(start)
      const last = withCampaignState(
        { ...start, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
        { objectives: { ...objectives, yellow: 0, red: 0 } },
      )
      let r = advance(last, { type: 'ambition/check-win' }, registry)
      while (r.state.act === 1 || marker(r.state) === undefined || r.state.round === 0) r = applyExternal(r, player(asked(r), random), registry)
      // Random players seldom gather three of a type, so the act starts with most of the Fuel and
      // the Relic on yellow's Merchant League and red with a Monopoly, and everyone starts with
      // Favors.
      let ready = held(onto(onto(r.state, LEAGUE, 'Fuel', 3), LEAGUE, 'Relic', 3), { Fuel: 'red' })
      for (const f of ready.factions) for (const of of ready.factions) if (of !== f) ready = owed(ready, f, of, 2)
      const begin: RuleResult = { ...r, state: ready }
      r = begin
      const answers: Action[] = []
      let lines = r.state.log.length
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const { actions, faction } = r.continue
        const before = r.state
        const answer = player(actions, random)
        answers.push(answer)
        r = applyExternal(r, answer, registry)
        if (before.act === 2 && r.state.act === 2) {
          for (const line of r.state.log.slice(lines)) {
            if (line.startsWith('yellow advanced their objective ')) {
              expect(line, `seed ${seed}`).toMatch(WHY)
              seen.advanced += 1
            }
            if (line.startsWith('Gain Monopolies: ') && !line.endsWith('no Monopoly changed hands')) {
              const [, , whose] = TOOK.exec(line)!
              seen[whose === 'the supply' ? 'supply' : 'rival'] += 1
            }
          }
          for (const resource of RESOURCES) {
            // A Monopoly never goes back, and its supply is its holder's alone.
            const holder = monopolist(r.state, resource)
            if (monopolist(before, resource) !== undefined) expect(holder, `seed ${seed}`).toBeDefined()
            for (const f of r.state.factions) {
              const own = resourcesHad(withCampaignState(r.state, { monopolies: {} }), f, resource)
              const supply = holder === f ? supplyOf(r.state.resources, resource).length : 0
              expect(resourcesHad(r.state, f, resource), `seed ${seed}`).toBe(own + supply)
            }
          }
          for (const f of r.state.factions) {
            const taken = contentsOf(r.state.figures, Location.trophies(f)).length
            expect(metric(r.state, f, 'Warlord'), `seed ${seed}`).toBeGreaterThanOrEqual(taken + resourcesHad(r.state, f, 'Weapon'))
          }
          if (r.state.ambitionWins !== before.ambitionWins && r.state.ambitionWins.some((w) => w.ambition === 'Warlord')) seen.warlord += 1
        }
        lines = r.state.log.length
        if (['consent', 'withhold', 'allow', 'forbid'].some((t) => answer.type === `campaign/summit-${t}`)) {
          const deal = campaignState(before).summit!.deal
          const items = deal?.items ?? [answer['item'] as { kind: string; resource?: Resource }]
          const theirs = items.some((it) => (it.kind === 'resource' ? monopolist(before, (it as { resource: Resource }).resource) === faction : it.kind === 'guild'))
          expect(theirs, `seed ${seed}`).toBe(true)
        }
        if (answer.type === 'campaign/summit-consent') seen.consented += 1
        if (answer.type === 'campaign/summit-withhold') seen.withheld += 1
        if (answer.type === 'campaign/summit-allow' || answer.type === 'campaign/summit-forbid' || answer['paid'] === true) seen.forced += 1
      }
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(resolutionOf(r.state, 'yellow', 2)).toMatchObject({ act: 2, fate: 'magnate' })
      if (resolutionOf(r.state, 'red', 2)?.fate === other) seen.bothKept += 1
      let again = begin
      for (const answer of answers) again = applyExternal(again, answer, registry)
      expect(again.state.log).toEqual(r.state.log)
    }
    // At two players both are parties to every deal, so nobody is there to ask.
    const never = players === 2 ? ['consented', 'withheld', 'forced'] : []
    for (const [what, n] of Object.entries(seen)) {
      if (never.includes(what)) expect(n, `${players} players: ${what}`).toBe(0)
      else expect(n, `${players} players: ${what}`).toBeGreaterThan(0)
    }
  })
})
