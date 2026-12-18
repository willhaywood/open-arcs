/**
 * The campaign Court: the deal, the Imperial Council, the Court Crises, the five Vox cards when
 * secured, and Guild Envoys Depart (campaign rulebook p5, p14, p18 and p21; the card text is
 * quoted at each rule in `src/court.ts`).
 *
 * The unit tests set the row and the agents by hand. The last block plays whole games and counts
 * the cards and the agents after every answer.
 */

import {
  BASE_COURT,
  CAMPAIGN_VOX,
  CardLocation,
  CourtPile,
  IMPERIAL_COUNCIL,
  IMPERIAL_OFFICERS,
  Location,
  MERCHANT_LEAGUE,
  PARADE_FLEETS,
  RESOURCES,
  SYCOPHANTS,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  courtSlots,
  heldTokens,
  metric,
  move,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  register,
  replayGame,
  rules,
  securedCards,
  slotsInCourt,
  slotsOf,
  startGame,
  supplyOf,
  system,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CAMPAIGN_COURT,
  CAMPAIGN_GUILDS,
  COUNCIL_SLOT,
  COURT_SCRAP,
  FATE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fateOf,
  fatesForSeats,
  favorsOf,
  trustTokens,
  withCampaignState,
} from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn, rolled } from './read-on.js'
import { atActTwo } from './act-one.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const THEN: Action = { type: 'turn/lead-main', faction: 'red' }
const COUNCIL = IMPERIAL_COUNCIL.id

/**
 * The fates at these tables. Red is the Steward and First Regent, and each of the others holds
 * one protected Guild card of its fate's: yellow Parade Fleets, blue Merchant League and white
 * Imperial Officers, which Diplomatic Fiasco counts.
 */
const TABLE = { red: 'steward', yellow: 'founder', blue: 'magnate', white: 'admiral' } as const

const options = (players: number, seed: number) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), TABLE) })

function afterSetup(seed: number, players = 4): RuleResult {
  let r = startGame(options(players, seed), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const askedOf = (r: RuleResult): FactionId | undefined =>
  r.continue.kind === 'ask' ? r.continue.faction : undefined

const choose = (r: RuleResult, label: string | RegExp): RuleResult => {
  const found = asked(r).find((a) =>
    typeof label === 'string' ? a['label'] === label : label.test(String(a['label'])),
  )
  if (found === undefined) throw new Error(`not offered: ${String(label)} among ${labels(r).join(' | ')}`)
  return advance(r.state, found, registry)
}

const rowOf = (state: GameState): (string | undefined)[] =>
  courtSlots(state.factions.length).map((n) => contentsOf(state.courtCards, CourtPile.slot(n))[0])
const deckOf = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())
const pileOf = (state: GameState, card: string): string | undefined => state.courtCards.at.get(card)

/** The row holding exactly `cards`, left to right. Whatever was there goes under the deck. */
function withRow(state: GameState, cards: readonly string[]): GameState {
  let courtCards = state.courtCards
  const slots = courtSlots(state.factions.length)
  for (const n of slots) {
    for (const id of contentsOf(courtCards, CourtPile.slot(n))) courtCards = move(courtCards, id, CourtPile.deck())
  }
  cards.forEach((id, i) => {
    courtCards = move(courtCards, id, CourtPile.slot(slots[i]!))
  })
  return { ...state, courtCards }
}

function agentsTo(state: GameState, faction: FactionId, slot: number, n: number): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  if (agents.length < n) throw new Error(`${faction} has ${agents.length} agents`)
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}

const agentsOn = (state: GameState, slot: number, faction?: FactionId): number =>
  contentsOf(state.figures, Location.court(slot)).filter(
    (id) => faction === undefined || parseFigureId(id).color === faction,
  ).length

const agentsLeft = (state: GameState, f: FactionId): number =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent').length

/** Whose agents `f` holds as Favors, in order of color. */
const favorsFrom = (state: GameState, f: FactionId): string[] =>
  favorsOf(state, f)
    .map((id) => parseFigureId(id).color)
    .sort()

/** Leave `faction` with `n` agents in its supply; the rest are held captive by another seat. */
function agentSupply(state: GameState, faction: FactionId, n: number): GameState {
  const jailer = SEATS.find((f) => f !== faction)!
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of agents.slice(n)) figures = move(figures, id, Location.captives(jailer))
  return { ...state, figures }
}

function holdingGuilds(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let courtCards = state.courtCards
  for (const id of cards) courtCards = move(courtCards, id, CourtPile.secured(faction))
  return { ...state, courtCards }
}

/** A four-player game after setup, red the First Regent, the row all Guild cards. */
function quiet(): GameState {
  const state = afterSetup(5).state
  expect(campaignState(state).firstRegent).toBe('red')
  return withRow(state, CAMPAIGN_GUILDS.slice(0, 4))
}

const secure = (state: GameState, faction: FactionId, slot: number): RuleResult =>
  advance(state, { type: 'action/secure', faction, slot, then: THEN }, registry)

/** The Court Crises through to their end, each stop read and sent on. */
const courtCrises = (state: GameState): RuleResult =>
  readOn(
    advance(
      rolled(state),
      { type: 'campaign/court-crises', slots: courtSlots(state.factions.length), then: THEN },
      registry,
    ),
    registry,
  )

/** Carry on, taking the first option, until the round's own question (a lead) comes back. */
function finish(r: RuleResult): RuleResult {
  for (let i = 0; i < 60; i++) {
    const offered = asked(r)
    if (offered.length === 0 || offered.some((a) => a.type === 'turn/lead')) return r
    r = advance(r.state, offered[0]!, registry)
  }
  throw new Error('did not finish')
}

/** `faction` with a resource in every slot it can use. */
function full(state: GameState, faction: FactionId): GameState {
  let resources = state.resources
  for (const slot of slotsOf(state, faction)) {
    if (contentsOf(resources, slot).length === 0) resources = move(resources, supplyOf(resources, 'Material')[0]!, slot)
  }
  return { ...state, resources }
}

/** The Free city in `s` that was not there in `before`. */
function freeCityIn(state: GameState, s: SystemId, before: GameState): string | undefined {
  const old = contentsOf(before.figures, Location.system(s))
  return contentsOf(state.figures, Location.system(s)).find((id) => id.startsWith('free/City/') && !old.includes(id))
}

/** A player's cities on the map, with the systems they stand in. */
const cityOf = (state: GameState, f: FactionId): [SystemId, string][] =>
  state.board.systems.flatMap((s) =>
    contentsOf(state.figures, Location.system(s))
      .filter((id) => parseFigureId(id).color === f && parseFigureId(id).piece === 'City')
      .map((id): [SystemId, string] => [s, id]),
  )

const freeCities = (state: GameState, s: SystemId): number =>
  contentsOf(state.figures, Location.system(s)).filter(
    (id) => parseFigureId(id).color === 'free' && parseFigureId(id).piece === 'City',
  ).length

describe('the deal', () => {
  it('the row is dealt from the fifteen campaign cards, with the Council ahead of it', () => {
    for (const [players, size] of [
      [2, 3],
      [3, 4],
      [4, 4],
    ] as const) {
      const { state } = afterSetup(7, players)
      const row = rowOf(state)
      expect(row).toHaveLength(size)
      for (const card of row) expect(CAMPAIGN_COURT).toContain(card)
      // Row and deck together are the fifteen, each once, and one lore card a player in the deck.
      const lore = deckOf(state).filter((id) => courtCard(id).kind === 'lore')
      expect(lore).toHaveLength(players)
      expect(new Set(lore).size).toBe(players)
      expect([...row, ...deckOf(state).filter((id) => !lore.includes(id))].sort()).toEqual([...CAMPAIGN_COURT].sort())
      expect(contentsOf(state.courtCards, CourtPile.slot(COUNCIL_SLOT))).toEqual([COUNCIL])
      expect(campaignState(state).council).toBe('in session')
    }
  })

  it('is dealt before anyone places, and the placements leave it and the Policy as they were', () => {
    for (const players of [2, 3, 4]) {
      const first = startGame(options(players, 7), registry)
      expect(asked(first).length).toBeGreaterThan(0)
      expect(asked(first).every((a) => a.type === 'campaign/place')).toBe(true)
      // What a player choosing where to start can see: the Council, the row and the Policy.
      expect(contentsOf(first.state.courtCards, CourtPile.slot(COUNCIL_SLOT))).toEqual([COUNCIL])
      expect(campaignState(first.state).council).toBe('in session')
      for (const card of rowOf(first.state)) expect(CAMPAIGN_COURT).toContain(card)
      expect(first.state.log.some((l) => l.startsWith('The Imperial Policy is '))).toBe(true)

      const { state } = afterSetup(7, players)
      expect(rowOf(state)).toEqual(rowOf(first.state))
      expect(deckOf(state)).toEqual(deckOf(first.state))
      expect(campaignState(state).policy).toBe(campaignState(first.state).policy)
    }
  })

  it('the base Court\'s other twenty-one cards are out of the game', () => {
    const { state } = afterSetup(7)
    const unused = BASE_COURT.map((c) => c.id).filter((id) => !CAMPAIGN_COURT.includes(id))
    expect(unused).toHaveLength(21)
    for (const id of unused) expect(pileOf(state, id)).toBe('court:box')
    for (const id of CAMPAIGN_COURT) expect(pileOf(state, id)).not.toBe('court:box')
  })

  it('is ten Guild cards under their base ids and the five campaign Vox cards', () => {
    expect(CAMPAIGN_GUILDS.map((id) => courtCard(id).name)).toEqual([
      'Mining Interest',
      'Construction Union',
      'Gatekeepers',
      'Shipping Interest',
      'Skirmishers',
      'Arms Union',
      'Lattice Spies',
      'Silver Tongues',
      'Sworn Guardians',
      'Elder Broker',
    ])
    expect(CAMPAIGN_VOX.map((c) => `${c.id} ${c.name} ${c.kind}`)).toEqual([
      'cc11 Populist Demands vox',
      'cc12 Council Intrigue vox',
      'cc13 Diplomatic Fiasco vox',
      'cc14 Song of Freedom vox',
      'cc15 Blight Looms vox',
    ])
  })

  it('differs from seed to seed', () => {
    const rows = new Set([1, 2, 3, 4, 5, 6].map((seed) => rowOf(afterSetup(seed).state).join(',')))
    expect(rows.size).toBeGreaterThan(3)
  })

  it('a base game under the same registry has the base Court and no Council', () => {
    const { state } = startGame({ board: 'Board4MixUp1', factions: [...SEATS], seed: 7 }, registry)
    expect(slotsInCourt(state)).toEqual([1, 2, 3, 4])
    for (const card of rowOf(state)) expect(card).toMatch(/^bc/)
  })
})

describe('the Imperial Council', () => {
  it('has a slot of its own while it is In Session, and none once Decided', () => {
    const state = quiet()
    expect(slotsInCourt(state)).toEqual([0, 1, 2, 3, 4])
    expect(slotsInCourt(withCampaignState(state, { council: 'decided' }))).toEqual([1, 2, 3, 4])
  })

  it('is influenced like any Court card', () => {
    const state = quiet()
    const placed = advance(state, { type: 'action/influence', faction: 'yellow', slot: COUNCIL_SLOT, then: THEN }, registry)
    expect(agentsOn(placed.state, COUNCIL_SLOT, 'yellow')).toBe(1)
    expect(placed.state.log).toContain('yellow influenced Imperial Council')
  })

  it('securing it flips it to Decided, and takes nothing from the Court', () => {
    let state = quiet()
    state = agentsTo(state, 'yellow', COUNCIL_SLOT, 2)
    state = agentsTo(state, 'blue', COUNCIL_SLOT, 1)
    const row = rowOf(state)

    const out = secure(state, 'yellow', COUNCIL_SLOT)
    expect(campaignState(out.state).council).toBe('decided')
    expect(campaignState(out.state).councilSecuredBy).toBe('yellow')
    // The card stays where it is, and so does the row.
    expect(contentsOf(out.state.courtCards, CourtPile.slot(COUNCIL_SLOT))).toEqual([COUNCIL])
    expect(rowOf(out.state)).toEqual(row)
    expect(securedCards(out.state, 'yellow')).toEqual(securedCards(state, 'yellow'))
    // The agents go as on any secured card.
    expect(agentsOn(out.state, COUNCIL_SLOT)).toBe(0)
    expect(agentsLeft(out.state, 'yellow')).toBe(agentsLeft(state, 'yellow') + 2)
    expect(contentsOf(out.state.figures, Location.captives('yellow')).map((id) => parseFigureId(id).color)).toEqual(['blue'])
    expect(out.state.log).toContain('yellow secured the Imperial Council')
    // Decided, it cannot be influenced or secured.
    expect(slotsInCourt(out.state)).not.toContain(COUNCIL_SLOT)
  })

  /** The end of a round in which `faction` secured the Council, with its Summit declined. */
  function decided(state: GameState, faction: FactionId): RuleResult {
    const led = advance(
      { ...state, initiativeOrder: [...SEATS], current: 'red' },
      { type: 'turn/lead-main', faction: 'red' },
      registry,
    )
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const secured = withCampaignState(lead.state, { council: 'decided', councilSecuredBy: faction })
    return noSummit(advance(secured, { type: 'round/end' }, registry), registry)
  }

  it('at the round\'s end a regent who secured it becomes First Regent, and the Trust goes with the tile', () => {
    let state = quiet()
    state = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Relic').at(-1)!, 'trust') }
    expect(metric(state, 'red', 'Keeper')).toBe(metric(state, 'blue', 'Keeper') + 1)

    const out = decided(state, 'blue')
    expect(out.state.log).toContain('The Imperial Council has decided for blue')
    expect(out.state.log).toContain('blue became the First Regent')
    expect(campaignState(out.state).firstRegent).toBe('blue')
    expect(campaignState(out.state).councilSecuredBy).toBeUndefined()
    expect(trustTokens(out.state)).toHaveLength(1)
    expect(metric(out.state, 'blue', 'Keeper')).toBe(metric(out.state, 'red', 'Keeper') + 1)
    // It stays Decided: one decision an act, unless something flips it back.
    expect(campaignState(out.state).council).toBe('decided')

    expect(askedOf(out)).toBe('blue')
    expect(labels(out)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])
  })

  it('a First Regent who secures it stays First Regent, and still chooses', () => {
    const out = decided(quiet(), 'red')
    expect(out.state.log.some((l) => l.endsWith('became the First Regent') && out.state.log.indexOf(l) > 40)).toBe(false)
    expect(campaignState(out.state).firstRegent).toBe('red')
    expect(askedOf(out)).toBe('red')
  })

  it('takes the place of the Event in a round that had both', () => {
    let state = quiet()
    state = { ...state, cards: move(state.cards, 'Event-1', CardLocation.hand('yellow')) }
    const led = advance(
      { ...state, initiativeOrder: [...SEATS], current: 'red' },
      { type: 'turn/lead-main', faction: 'red' },
      registry,
    )
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const follow = advance(lead.state, { type: 'turn/follow-main', faction: 'yellow' }, registry)
    const mirrored = advance(follow.state, asked(follow).find((a) => a.type === 'campaign/mirror')!, registry)
    const both = withCampaignState(mirrored.state, { council: 'decided', councilSecuredBy: 'blue' })

    // The Summit that may be called is the securer's, not the initiative holder's.
    const offer = advance(both, { type: 'round/end' }, registry)
    expect(askedOf(offer)).toBe('blue')
    expect(labels(offer)).toEqual(['Call a Summit', 'No Summit'])

    const out = noSummit(offer, registry)
    expect(out.state.log.some((l) => l.includes('rolled the event dice'))).toBe(false)
    expect(askedOf(out)).toBe('blue')
    expect(labels(out)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])
  })

  it('flipped back by Council Intrigue in the same round, it does not resolve this round', () => {
    // Blue secured the Council this round. Then yellow secures Council Intrigue.
    let state = withRow(quiet(), ['cc12', 'bc02', 'bc05', 'bc08'])
    state = agentsTo(state, 'yellow', 1, 1)
    const led = advance({ ...state, initiativeOrder: [...SEATS], current: 'red' }, THEN, registry)
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const secured = withCampaignState(lead.state, { council: 'decided', councilSecuredBy: 'blue' })
    const flipped = choose(secure(secured, 'yellow', 1), 'Move no more').state
    expect(campaignState(flipped).council).toBe('in session')

    const out = noSummit(advance(flipped, { type: 'round/end' }, registry), registry)
    expect(out.state.log.some((l) => l.startsWith('The Imperial Council has decided'))).toBe(false)
    expect(asked(out).some((a) => a.type.startsWith('campaign/council'))).toBe(false)
    expect(campaignState(out.state).firstRegent).toBe('red')
    // Nobody holds it secured into the next round.
    expect(campaignState(out.state).councilSecuredBy).toBeUndefined()
    expect(campaignState(out.state).council).toBe('in session')
  })

  it('flipped back by Council Intrigue in a round with an Event, the Event resolves instead', () => {
    let state = quiet()
    state = { ...state, cards: move(state.cards, 'Event-1', CardLocation.hand('yellow')) }
    const led = advance({ ...state, initiativeOrder: [...SEATS], current: 'red' }, THEN, registry)
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const follow = advance(lead.state, { type: 'turn/follow-main', faction: 'yellow' }, registry)
    const mirrored = advance(follow.state, asked(follow).find((a) => a.type === 'campaign/mirror')!, registry)
    // Blue secured it, and Council Intrigue flipped it back to In Session.
    const flipped = withCampaignState(mirrored.state, { council: 'in session', councilSecuredBy: 'blue' })

    // The Summit is the initiative holder's, as in any round with an Event, and then the dice.
    const offer = advance(flipped, { type: 'round/end' }, registry)
    expect(askedOf(offer)).toBe(offer.state.initiativeOrder[0])
    expect(labels(offer)).toEqual(['Call a Summit', 'No Summit'])
    const out = noSummit(offer, registry)
    expect(out.state.log.some((l) => l.includes('rolled the event dice'))).toBe(true)
    expect(out.state.log.some((l) => l.startsWith('The Imperial Council has decided'))).toBe(false)
    expect(campaignState(out.state).councilSecuredBy).toBeUndefined()
  })

  it('choosing the Crises rolls the cluster and the symbol, and the Crises resolve', () => {
    const out = readOn(choose(decided(quiet(), 'blue'), 'Resolve the Crises'), registry)
    const dice = campaignState(out.state).lastEvent
    expect(dice?.outcome).toBe('crises')
    expect(dice?.roller).toBe('blue')
    expect(out.state.log.some((l) => /^blue rolled the event dice: Crises \(cluster [1-6], \w+\)$/.test(l))).toBe(true)
    expect(out.state.log.some((l) => l.startsWith('Blight cris'))).toBe(true)
  })

  it('choosing the Edicts puts the Policy to the new First Regent', () => {
    const out = choose(decided(quiet(), 'blue'), 'Resolve the Edicts')
    expect(out.state.log).toContain('blue chose the Edicts')
    expect(askedOf(out)).toBe('blue')
    expect(labels(out)[0]).toMatch(/^Enforce A Policy of /)
  })

  describe('an outlaw at the Council', () => {
    function outlawed(trust: readonly Resource[]): GameState {
      let state = withCampaignState(quiet(), { regents: ['red', 'blue', 'white'] })
      let resources = state.resources
      for (const id of heldTokens(resources, slotsOf(state, 'yellow'))) {
        resources = move(resources, id, `supply:${parseResourceToken(id).resource}`)
      }
      for (const r of trust) resources = move(resources, supplyOf(resources, r).at(-1)!, 'trust')
      state = { ...state, resources, power: { ...state.power, red: 2 } }
      return state
    }
    const trustOf = (state: GameState): string[] =>
      trustTokens(state)
        .map((id) => parseResourceToken(id).resource)
        .sort()
    const heldBy = (state: GameState, f: FactionId): string[] =>
      heldTokens(state.resources, slotsOf(state, f))
        .map((id) => parseResourceToken(id).resource)
        .sort()

    it('steals from the Imperial Trust, and the First Regent loses a power for each', () => {
      const state = outlawed(['Relic', 'Relic', 'Fuel'])
      const asks = decided(state, 'yellow')
      // No tile changes hands: red is still First Regent.
      expect(campaignState(asks.state).firstRegent).toBe('red')
      expect(askedOf(asks)).toBe('yellow')
      expect(labels(asks)).toEqual([
        'Steal Relic from the Imperial Trust',
        'Steal Fuel from the Imperial Trust',
        'Take no more',
      ])

      const one = choose(asks, 'Steal Relic from the Imperial Trust')
      expect(heldBy(one.state, 'yellow')).toEqual(['Relic'])
      expect(trustOf(one.state)).toEqual(['Fuel', 'Relic'])
      expect(one.state.power['red']).toBe(1)
      expect(one.state.log).toContain('yellow stole Relic from the Imperial Trust')

      const two = choose(one, 'Steal Fuel from the Imperial Trust')
      expect(two.state.power['red']).toBe(0)
      // Power goes below 0 for a further steal, as the rulebook's example (p28) goes below it.
      const three = choose(two, 'Steal Relic from the Imperial Trust')
      expect(three.state.power['red']).toBe(-1)
      expect(three.state.log).toContain('red lost 1 power')
    })

    it('stops when its slots are full, when the Trust is empty, or when it chooses to', () => {
      const state = outlawed(['Relic'])
      const took = choose(decided(state, 'yellow'), 'Steal Relic from the Imperial Trust')
      // The Trust is empty, so the next question is the Council's last.
      expect(labels(took)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])

      const declined = choose(decided(outlawed(['Relic', 'Fuel']), 'yellow'), 'Take no more')
      expect(trustOf(declined.state)).toEqual(['Fuel', 'Relic'])
      expect(declined.state.power['red']).toBe(2)
      expect(labels(declined)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])

      // No empty slot: nothing can be taken.
      let full = outlawed(['Relic'])
      let resources = full.resources
      const fill: Resource[] = ['Material', 'Fuel', 'Weapon', 'Psionic', 'Material', 'Fuel']
      slotsOf(full, 'yellow').forEach((slot, i) => {
        resources = move(resources, supplyOf(resources, fill[i]!).at(-1)!, slot)
      })
      full = { ...full, resources }
      expect(labels(decided(full, 'yellow'))).toEqual(['Resolve the Crises', 'Resolve the Edicts'])
    })

    /** Red, the First Regent, holding Keeper's Trust, and Keeper declared or not. */
    const trusting = (state: GameState, declared = true): GameState => ({
      ...state,
      lores: { ...state.lores, red: [...(state.lores['red'] ?? []), 'lore21'] },
      declared: declared ? [...state.declared, { ambition: 'Keeper', marker: { high: 5, low: 3 }, round: 1 }] : state.declared,
    })
    /** Yellow holding a `r` in its first slot. */
    const having = (state: GameState, r: Resource): GameState => ({
      ...state,
      resources: move(state.resources, supplyOf(state.resources, r).at(-1)!, slotsOf(state, 'yellow')[0]!),
    })

    it('is kept by the First Regent\'s Keeper\'s Trust from each type it has already', () => {
      const asks = decided(having(trusting(outlawed(['Relic', 'Relic', 'Fuel'])), 'Fuel'), 'yellow')
      expect(labels(asks)).toEqual(['Steal Relic from the Imperial Trust', 'Take no more'])
      const fuel = asked(asks).find((a) => a.type === 'campaign/council-steal')!
      expect(() => advance(asks.state, { ...fuel, resource: 'Fuel' }, registry)).toThrow(/Keeper's Trust/)

      // One Relic taken, it has a Relic: the second is barred too, and the Council goes on.
      const one = choose(asks, 'Steal Relic from the Imperial Trust')
      expect(one.state.log.at(-1)).toBe("Keeper's Trust kept yellow from the Imperial Trust's Relic, Fuel")
      expect(trustOf(one.state)).toEqual(['Fuel', 'Relic'])
      expect(one.state.power['red']).toBe(1)
      expect(labels(one)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])
    })

    it('takes as before while Keeper is undeclared', () => {
      const asks = decided(having(trusting(outlawed(['Relic', 'Fuel']), false), 'Fuel'), 'yellow')
      expect(labels(asks)).toEqual(['Steal Relic from the Imperial Trust', 'Steal Fuel from the Imperial Trust', 'Take no more'])
    })

    it('is kept out by the First Regent\'s Sworn Guardians', () => {
      const state = holdingGuilds(outlawed(['Relic']), 'red', ['bc22'])
      const out = decided(state, 'yellow')
      expect(out.state.log).toContain('Sworn Guardians kept yellow from the Imperial Trust')
      expect(trustOf(out.state)).toEqual(['Relic'])
      expect(labels(out)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])
    })
  })

  it('a rival who secured it earlier in the round leaves an Event with no actions', () => {
    let state = quiet()
    state = { ...state, cards: move(move(state.cards, 'Event-1', CardLocation.hand('yellow')), 'Event-2', CardLocation.hand('blue')) }
    const led = advance(
      { ...state, initiativeOrder: [...SEATS], current: 'red' },
      { type: 'turn/lead-main', faction: 'red' },
      registry,
    )
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const secured = withCampaignState(lead.state, { council: 'decided', councilSecuredBy: 'blue' })

    const rival = advance(secured, { type: 'turn/follow-main', faction: 'yellow' }, registry)
    const mirror = asked(rival).find((a) => a.type === 'campaign/mirror')!
    expect(mirror['pips']).toBe(0)
    const played = advance(rival.state, mirror, registry)
    expect(played.state.log.at(-1)).toBe(
      'yellow played an Event for no actions: a rival secured the Imperial Council earlier this round',
    )
    // The securer's own Event is not spoiled by its own Council.
    const own = advance(secured, { type: 'turn/follow-main', faction: 'blue' }, registry)
    expect(asked(own).find((a) => a.type === 'campaign/mirror')!['pips']).toBe(secured.lead!.pips)
  })

  describe('ransacked', () => {
    /** Red's ships at one of yellow's cities, damaged so one building hit razes it, and yellow on the Council. */
    function siege(): { state: GameState; at: SystemId; city: string } {
      let state = agentsTo(quiet(), 'yellow', COUNCIL_SLOT, 1)
      const [at, city] = cityOf(state, 'yellow')[0]!
      let figures = state.figures
      const ships = contentsOf(figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Ship')
      for (const id of ships.slice(0, 3)) figures = move(figures, id, Location.system(at))
      state = { ...state, figures, damaged: [...state.damaged, city] }
      return { state, at, city }
    }

    /** Raze yellow's city with a building hit, and confirm the hits. */
    function raze(state: GameState, at: SystemId, city: string): RuleResult {
      const ctx = {
        faction: 'red', system: at, enemy: 'yellow',
        self: 0, intercepted: 0, ships: 0, buildings: 1, keys: 0, razed: false,
        then: THEN,
      }
      const hit = advance(state, { type: 'battle/hit', ctx, phase: 'buildings', target: city }, registry)
      return advance(hit.state, asked(hit).find((a) => a.type === 'battle/finish')!, registry)
    }

    it('razing a city offers the Council while it is In Session, and not once it is Decided', () => {
      const { state, at, city } = siege()
      const out = raze(state, at, city)
      expect(asked(out).some((a) => a.type === 'action/ransack' && a['slot'] === COUNCIL_SLOT)).toBe(true)
      expect(labels(out)).toContain('Ransack Imperial Council')

      const decided = raze(withCampaignState(state, { council: 'decided' }), at, city)
      expect(asked(decided).some((a) => a.type === 'action/ransack')).toBe(false)
    })

    it('is a secure: it flips to Decided for the ransacker, and the agents on it are trophies', () => {
      let state = agentsTo(quiet(), 'yellow', COUNCIL_SLOT, 2)
      state = agentsTo(state, 'red', COUNCIL_SLOT, 1)
      const row = rowOf(state)

      const out = advance(state, { type: 'action/ransack', faction: 'red', slot: COUNCIL_SLOT, then: THEN }, registry)
      expect(campaignState(out.state).council).toBe('decided')
      expect(campaignState(out.state).councilSecuredBy).toBe('red')
      expect(contentsOf(out.state.courtCards, CourtPile.slot(COUNCIL_SLOT))).toEqual([COUNCIL])
      expect(rowOf(out.state)).toEqual(row)
      expect(agentsOn(out.state, COUNCIL_SLOT)).toBe(0)
      expect(agentsLeft(out.state, 'red')).toBe(agentsLeft(state, 'red') + 1)
      expect(contentsOf(out.state.figures, Location.trophies('red')).map((id) => parseFigureId(id).color)).toEqual([
        'yellow',
        'yellow',
      ])
      expect(contentsOf(out.state.figures, Location.captives('red'))).toEqual([])
      expect(out.state.log).toContain('red ransacked the Imperial Council')
      expect(out.state.log).toContain('red took 2 agent(s) as trophies')
    })
  })
})

describe('Court Crises', () => {
  it('a row of Guild cards has none', () => {
    const state = quiet()
    const out = courtCrises(state)
    expect(out.state.log).toEqual(state.log)
    expect(rowOf(out.state)).toEqual(rowOf(state))
  })

  it('Populist Demands: the declared marker of highest power goes back to the Available markers', () => {
    const base = withRow(quiet(), ['cc11', 'bc02', 'bc05', 'bc08'])
    const [low, mid, high] = base.ambitionable
    const state: GameState = {
      ...base,
      ambitionable: [mid!],
      declared: [
        { ambition: 'Tycoon', marker: low!, round: 1 },
        { ambition: 'Warlord', marker: high!, round: 2 },
      ],
    }
    const out = courtCrises(state).state
    expect(out.declared).toEqual([{ ambition: 'Tycoon', marker: low, round: 1 }])
    expect(out.ambitionable).toEqual([mid, high])
    expect(out.log.slice(-2)).toEqual([
      `Populist Demands: the ${high!.high}/${high!.low} marker left Warlord`,
      'Populist Demands: it was the highest of the 2 markers declared',
    ])
    // The card stays in the Court.
    expect(rowOf(out)[0]).toBe('cc11')

    const none = courtCrises({ ...base, declared: [] }).state
    expect(none.log.at(-1)).toBe('Populist Demands: no ambition is declared')
    expect(none.ambitionable).toEqual(base.ambitionable)
  })

  it('Council Intrigue: the Council is back In Session, the agents here move to it, and the card is buried', () => {
    let state = withCampaignState(withRow(quiet(), ['bc02', 'cc12', 'bc05', 'bc08']), { council: 'decided' })
    state = agentsTo(agentsTo(state, 'yellow', 2, 2), 'blue', 2, 1)
    const top = deckOf(state)[0]!

    const out = courtCrises(state).state
    expect(campaignState(out).council).toBe('in session')
    expect(agentsOn(out, COUNCIL_SLOT, 'yellow')).toBe(2)
    expect(agentsOn(out, COUNCIL_SLOT, 'blue')).toBe(1)
    expect(agentsOn(out, 2)).toBe(0)
    // Buried under the deck, and the slot filled from the top of it.
    expect(deckOf(out).at(-1)).toBe('cc12')
    expect(rowOf(out)[1]).toBe(top)
    expect(out.log).toContain('Council Intrigue was buried in the Court deck')
  })

  it('Diplomatic Fiasco: a player with more Guild cards than agents in supply discards down to them', () => {
    let state = withRow(quiet(), ['bc02', 'bc05', 'cc13', 'bc08'])
    // Each holds its fate's protected Guild card besides these. Yellow: three more and two agents,
    // so two must go, and it chooses. Blue: two more and no agents, so both go without a question.
    // White: two more and plenty of agents.
    state = agentSupply(holdingGuilds(state, 'yellow', ['bc09', 'bc13', 'bc11']), 'yellow', 2)
    state = agentSupply(holdingGuilds(state, 'blue', ['bc16', 'bc20']), 'blue', 0)
    state = holdingGuilds(state, 'white', ['bc22', 'bc23'])

    const asks = courtCrises(state)
    expect(askedOf(asks)).toBe('yellow')
    expect(labels(asks)).toEqual(['Discard Shipping Interest', 'Discard Skirmishers', 'Discard Arms Union'])
    const again = choose(asks, 'Discard Skirmishers')
    expect(askedOf(again)).toBe('yellow')
    expect(labels(again)).toEqual(['Discard Shipping Interest', 'Discard Arms Union'])

    const out = choose(again, 'Discard Arms Union').state
    expect(securedCards(out, 'yellow')).toEqual([PARADE_FLEETS, 'bc09'])
    expect(securedCards(out, 'blue')).toEqual([MERCHANT_LEAGUE])
    expect(securedCards(out, 'white')).toEqual([IMPERIAL_OFFICERS, 'bc22', 'bc23'])
    for (const id of ['bc13', 'bc11', 'bc16', 'bc20']) expect(pileOf(out, id)).toBe(CourtPile.discard())
    expect(out.log).toContain('blue discarded Lattice Spies (Diplomatic Fiasco)')
    // And the card is buried.
    expect(deckOf(out).at(-1)).toBe('cc13')
    expect(rowOf(out)[2]).not.toBe('cc13')
  })

  it('Diplomatic Fiasco: a protected Guild card counts, and is never discarded', () => {
    let state = withRow(quiet(), ['bc02', 'bc05', 'cc13', 'bc08'])
    // Each holds its fate's card. Yellow: Parade Fleets and two others to one agent. All three
    // count, so two must go, and the two others go without a question. Blue: Merchant League and
    // three others to two agents, so two of the three others go, and blue chooses. White: Imperial
    // Officers alone, no agents.
    expect([PARADE_FLEETS, MERCHANT_LEAGUE, IMPERIAL_OFFICERS]).toEqual(
      (['yellow', 'blue', 'white'] as const).flatMap((f) => securedCards(state, f)),
    )
    state = agentSupply(holdingGuilds(state, 'yellow', ['bc09', 'bc13']), 'yellow', 1)
    state = agentSupply(holdingGuilds(state, 'blue', ['bc11', 'bc16', 'bc20']), 'blue', 2)
    state = agentSupply(state, 'white', 0)

    const asks = courtCrises(state)
    expect(askedOf(asks)).toBe('blue')
    expect(labels(asks)).toEqual(['bc11', 'bc16', 'bc20'].map((id) => `Discard ${courtCard(id).name}`))
    const again = choose(asks, `Discard ${courtCard('bc11').name}`)
    expect(labels(again)).toEqual(['bc16', 'bc20'].map((id) => `Discard ${courtCard(id).name}`))

    const out = choose(again, `Discard ${courtCard('bc20').name}`).state
    expect(securedCards(out, 'yellow')).toEqual([PARADE_FLEETS])
    expect(securedCards(out, 'blue')).toEqual([MERCHANT_LEAGUE, 'bc16'])
    expect(securedCards(out, 'white')).toEqual([IMPERIAL_OFFICERS])
    expect(out.log).toContain('Diplomatic Fiasco: yellow has 3 Guild cards (1 protected) to 1 agent in supply, so 2 must go')
    expect(out.log).toContain('Diplomatic Fiasco: blue has 4 Guild cards (1 protected) to 2 agents in supply, so 2 must go')
    expect(out.log).toContain('Diplomatic Fiasco: white has 1 Guild card (1 protected) to 0 agents in supply, so none must go')
    // The discard is asked for by hand only with a card that may go.
    expect(() =>
      advance(out, { ...asked(asks)[0]!, card: MERCHANT_LEAGUE, factions: ['blue'], then: THEN }, registry),
    ).toThrow(/protected/)
  })

  it('Song of Freedom: the player with the most power replaces one of its cities with a Free city', () => {
    let state = withRow(quiet(), ['bc02', 'bc05', 'bc08', 'cc14'])
    state = { ...state, power: { ...state.power, blue: 3 } }
    const cities = cityOf(state, 'blue')
    expect(cities.length).toBeGreaterThan(1)

    const asks = courtCrises(state)
    expect(askedOf(asks)).toBe('blue')
    expect(asked(asks).map((a) => a['city']).sort()).toEqual(cities.map(([, id]) => id).sort())
    const [s, city] = cities[0]!
    const before = freeCities(state, s)
    const freed = readOn(advance(asks.state, asked(asks).find((a) => a['city'] === city)!, registry), registry)
    // A Crisis is not a secure: nobody is offered the initiative for it, and the round goes on.
    expect(asked(freed).some((a) => a.type === 'vox/free-seize')).toBe(false)
    expect(askedOf(freed)).toBe('red')
    expect(asked(freed).some((a) => a.type === 'turn/lead')).toBe(true)
    const out = freed.state
    expect(contentsOf(out.figures, Location.reserve('blue'))).toContain(city)
    expect(freeCities(out, s)).toBe(before + 1)
    expect(out.log).toContain(`Song of Freedom: blue's city in ${s} became a Free city`)
    // The card stays, and nobody is offered the initiative for a Crisis.
    expect(rowOf(out)[3]).toBe('cc14')
    expect(out.seized).toBeUndefined()
  })

  it('Song of Freedom: a damaged city is replaced damaged, and its owner discards what they can no longer hold', () => {
    let state = withRow(quiet(), ['bc02', 'bc05', 'bc08', 'cc14'])
    state = { ...state, power: { ...state.power, blue: 3 } }
    const [s, city] = cityOf(state, 'blue')[0]!
    state = { ...full(state, 'blue'), damaged: [...state.damaged, city] }
    const held = slotsOf(state, 'blue').length

    const asks = courtCrises(state)
    const freed = advance(asks.state, asked(asks).find((a) => a['city'] === city)!, registry)
    const free = freeCityIn(freed.state, s, state)
    // "If the old piece was damaged, the new piece is placed damaged" (p17).
    expect(freed.state.damaged).toContain(free)
    expect(freed.state.damaged).not.toContain(city)
    // The city back on blue's board covers a slot, so blue discards down before the round goes on.
    expect(slotsOf(freed.state, 'blue').length).toBe(held - 1)
    expect(askedOf(freed)).toBe('blue')
    expect(freed.continue.kind === 'ask' && freed.continue.prompt).toMatch(/can no longer hold every resource/)
    const settled = readOn(choose(choose(freed, /^Discard/), 'Done'), registry)
    expect(heldTokens(settled.state.resources, slotsOf(settled.state, 'blue'))).toHaveLength(held - 1)
    expect(asked(settled).some((a) => a.type === 'turn/lead')).toBe(true)

    // A fresh city is replaced fresh.
    const fresh = withRow(quiet(), ['bc02', 'bc05', 'bc08', 'cc14'])
    const [fs, fcity] = cityOf(fresh, 'blue')[0]!
    const fasks = courtCrises({ ...fresh, power: { ...fresh.power, blue: 3 } })
    const ffreed = advance(fasks.state, asked(fasks).find((a) => a['city'] === fcity)!, registry)
    expect(ffreed.state.damaged).not.toContain(freeCityIn(ffreed.state, fs, fresh))
  })

  it('Song of Freedom: a tie in power goes to the earliest in turn order, and a player with no city loses none', () => {
    const state = withRow(quiet(), ['cc14', 'bc02', 'bc05', 'bc08'])
    const tied = courtCrises({ ...state, initiativeOrder: ['white', 'red', 'yellow', 'blue'] })
    expect(askedOf(tied)).toBe('white')

    // Send every one of red's cities home.
    let figures = state.figures
    for (const [, id] of cityOf(state, 'red')) figures = move(figures, id, Location.reserve('red'))
    const none = courtCrises({ ...state, figures, power: { ...state.power, red: 4 } })
    expect(none.state.log.at(-1)).toBe('Song of Freedom: red has no city to free')
  })

  it('Blight Looms: Blight in the rolled cluster is repaired, and the rolled symbol\'s clear planets are blighted', () => {
    let state = withRow(quiet(), ['bc02', 'cc15', 'bc05', 'bc08'])
    const blightAt = (st: GameState, s: SystemId): string[] =>
      contentsOf(st.figures, Location.system(s)).filter((id) => parseFigureId(id).piece === 'Blight')
    const blighted = state.board.systems.filter((s) => blightAt(state, s).length > 0)
    const cluster = system(blighted[0]!).cluster
    state = withCampaignState(state, {
      lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster, symbol: 'Hex' },
    })
    const clear = state.board.systems.filter((s) => system(s).symbol === 'Hex' && blightAt(state, s).length === 0)
    expect(clear.length).toBeGreaterThan(0)
    const reserve = contentsOf(state.figures, Location.reserve('blights')).length

    const out = courtCrises(state).state
    for (const s of state.board.systems) {
      const here = blightAt(out, s)
      if (clear.includes(s)) {
        // One new Blight, and it is damaged.
        expect(here).toHaveLength(1)
        expect(out.damaged).toContain(here[0])
      } else {
        expect(here).toEqual(blightAt(state, s))
        if (system(s).cluster === cluster) for (const id of here) expect(out.damaged).not.toContain(id)
        // Outside the rolled cluster the Blight is as damaged as it was.
        else for (const id of here) expect(out.damaged.includes(id)).toBe(state.damaged.includes(id))
      }
    }
    expect(contentsOf(out.figures, Location.reserve('blights'))).toHaveLength(reserve - clear.length)
    expect(deckOf(out).at(-1)).toBe('cc15')
  })

  it('a card a Crisis buries sends the agents on it home, and the card that replaces it starts bare', () => {
    let state = withRow(quiet(), ['bc02', 'cc15', 'bc05', 'bc08'])
    state = withCampaignState(state, {
      lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' },
    })
    state = agentsTo(agentsTo(state, 'yellow', 2, 2), 'blue', 2, 1)
    const yellow = agentsLeft(state, 'yellow')
    const blue = agentsLeft(state, 'blue')

    const out = courtCrises(state).state
    expect(rowOf(out)[1]).not.toBe('cc15')
    expect(agentsOn(out, 2)).toBe(0)
    expect(agentsLeft(out, 'yellow')).toBe(yellow + 2)
    expect(agentsLeft(out, 'blue')).toBe(blue + 1)
  })

  it('Blight Looms: with the supply empty, the Blight comes from whoever holds the most as trophies', () => {
    let state = withRow(quiet(), ['cc15', 'bc02', 'bc05', 'bc08'])
    const reserve = contentsOf(state.figures, Location.reserve('blights'))
    let figures = state.figures
    reserve.forEach((id, i) => {
      figures = move(figures, id, Location.trophies(i < 2 ? 'yellow' : 'blue'))
    })
    const blighted = state.board.systems.find((s) => contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).piece === 'Blight'))!
    state = withCampaignState(
      { ...state, figures },
      { lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: system(blighted).cluster, symbol: 'Hex' } },
    )
    const blue = contentsOf(state.figures, Location.trophies('blue')).length
    const out = courtCrises(state).state
    expect(contentsOf(out.figures, Location.trophies('yellow'))).toHaveLength(2)
    expect(contentsOf(out.figures, Location.trophies('blue')).length).toBeLessThan(blue)
  })

  it('resolves the row left to right', () => {
    let state = withRow(quiet(), ['cc15', 'cc11', 'bc02', 'cc12'])
    state = withCampaignState(state, {
      council: 'decided',
      lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' },
    })
    const log = courtCrises(state).state.log.slice(state.log.length)
    const at = (start: string): number => log.findIndex((l) => l.startsWith(start))
    expect(at('Blight Looms:')).toBeGreaterThanOrEqual(0)
    expect(at('Blight Looms:')).toBeLessThan(at('Populist Demands:'))
    expect(at('Populist Demands:')).toBeLessThan(at('Council Intrigue:'))
  })

  it('follow the Blight Crises when the Crises resolve', () => {
    const state = withRow(quiet(), ['cc11', 'bc02', 'bc05', 'bc08'])
    const out = readOn(advance(rolled(state), { type: 'campaign/crises', then: THEN }, registry), registry).state
    const log = out.log.slice(state.log.length)
    expect(log[0]).toMatch(/^Blight cris/)
    expect(log.at(-1)).toMatch(/^Populist Demands:/)
  })

  /** Outrage Spreads, carried into Act II by the Partisan's Resolution card (f06-13, f06-14). */
  describe('Outrage Spreads', () => {
    const SPREADS = 'f06-13'

    /** The row with Outrage Spreads second, and the dice rolled on `planet`. */
    function spreading(planet: SystemId, state: GameState = quiet()): GameState {
      const dealt = { ...state, courtCards: place(state.courtCards, [SPREADS], CourtPile.deck()) }
      const { cluster, symbol } = system(planet)
      return withCampaignState(withRow(dealt, ['bc02', SPREADS, 'bc05', 'bc08']), {
        // A planet, so not a gate's symbol.
        lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster, symbol: symbol as 'Arrow' | 'Crescent' | 'Hex' },
      })
    }
    const planetOf = (state: GameState): SystemId =>
      state.board.systems.find((s) => system(s).symbol !== 'Gate' && planetResource(state, s) !== undefined)!

    /** "Crisis: every player Provokes Outrage of the rolled planet. Discard this card." */
    it('every player provokes Outrage of the rolled planet, in initiative order, and the card is discarded', () => {
      let state = spreading(planetOf(quiet()))
      const planet = planetOf(state)
      const type = planetResource(state, planet)!
      state = agentsTo(state, 'yellow', 2, 2)
      const yellow = agentsLeft(state, 'yellow')

      const out = courtCrises(state).state
      for (const f of SEATS) expect(outragedResources(out, f)).toContain(type)
      const log = out.log.slice(state.log.length)
      const provoked = log.filter((l) => l.includes(`provoked ${type} outrage`)).map((l) => l.split(' ')[0])
      expect(provoked).toEqual(state.initiativeOrder)
      expect(log).toContain(`Outrage Spreads: every player provokes ${type} Outrage, the type of ${planet}`)
      expect(pileOf(out, SPREADS)).toBe(CourtPile.discard())
      expect(rowOf(out)[1]).not.toBe(SPREADS)
      // The Outrage took an agent for its slot, then the card's two went home with it discarded.
      expect(agentsLeft(out, 'yellow')).toBe(yellow + 2 - 1)
    })

    it('reads the planet as it is now: a changed type counts', () => {
      const base = quiet()
      const planet = planetOf(base)
      const other = RESOURCES.find((r) => r !== planetResource(base, planet))!
      const state = spreading(planet, { ...base, planetTypes: { ...base.planetTypes, [planet]: other } })
      const out = courtCrises(state).state
      for (const f of SEATS) expect(outragedResources(out, f)).toEqual([other])
    })

    it('provokes nothing when the rolled cluster is out of play', () => {
      const base = quiet()
      const state = withCampaignState(spreading(planetOf(base), base), {
        lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 9, symbol: 'Arrow' },
      })
      const out = courtCrises(state).state
      for (const f of SEATS) expect(outragedResources(out, f)).toEqual([])
      expect(out.log).toContain('Outrage Spreads: cluster 9 has no Arrow planet in play')
      expect(pileOf(out, SPREADS)).toBe(CourtPile.discard())
    })

    /**
     * Sycophants: "When you Provoke Outrage, ... once per turn you may place 2 fresh ships at a
     * planet of the Outrage type." The Crisis makes its holder provoke, so the offer is made.
     */
    it("offers Sycophants' ships to its holder", () => {
      const base = quiet()
      const held = { ...base, courtCards: place(base.courtCards, [SYCOPHANTS], CourtPile.secured('blue')) }
      const r = courtCrises(spreading(planetOf(held), held))
      expect(r.continue.kind === 'ask' && r.continue.faction).toBe('blue')
      expect(r.continue.kind === 'ask' && r.continue.actions.map((a) => a.type)).toContain('campaign/planet-breaker-sycophants')
    })
  })

  /** Political Intrigue, carried into Act II by the Founder's Resolution card (f02-05 to 07). */
  describe('Political Intrigue', () => {
    const INTRIGUE = 'f02-06'

    /** The row with Political Intrigue second, and the event die on `symbol`. */
    function intrigue(symbol: 'Arrow' | 'Crescent' | 'Hex', state: GameState = quiet()): GameState {
      const dealt = { ...state, courtCards: place(state.courtCards, [INTRIGUE], CourtPile.deck()) }
      const row = ['bc02', INTRIGUE, 'bc05', 'bc08'].slice(0, courtSlots(state.factions.length).length)
      return withCampaignState(withRow(dealt, row), {
        lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol },
      })
    }

    /**
     * "Every player gives Favors by the symbol rolled. Arrow: 1 to the player on your left. Hex: 1
     * to the player on your right. Crescent: 1 to each. Bury this card." Left is the next seat.
     */
    it('an Arrow: each player gives a Favor to the player on their left, from supply, and the card is buried', () => {
      const state = intrigue('Arrow')
      const supply = SEATS.map((f) => agentsLeft(state, f))
      const out = courtCrises(state).state
      expect(SEATS.map((f) => favorsFrom(out, f))).toEqual([['white'], ['red'], ['yellow'], ['blue']])
      expect(SEATS.map((f) => agentsLeft(out, f))).toEqual(supply.map((n) => n - 1))
      expect(out.log).toContain('Political Intrigue: Arrow rolled, so each player gives a Favor to the player on their left')
      expect(out.log).toContain('Political Intrigue: red gave yellow a Favor')
      expect(deckOf(out).at(-1)).toBe(INTRIGUE)
      expect(rowOf(out)[1]).not.toBe(INTRIGUE)
    })

    it('a Hex: to the player on their right; a Crescent: to both', () => {
      const hex = courtCrises(intrigue('Hex')).state
      expect(SEATS.map((f) => favorsFrom(hex, f))).toEqual([['yellow'], ['blue'], ['white'], ['red']])
      const crescent = courtCrises(intrigue('Crescent')).state
      expect(SEATS.map((f) => favorsFrom(crescent, f))).toEqual([
        ['white', 'yellow'],
        ['blue', 'red'],
        ['white', 'yellow'],
        ['blue', 'red'],
      ])
    })

    it('a player with no agent in supply gives none, and one with a single agent gives it to the left', () => {
      const none = courtCrises(intrigue('Crescent', agentSupply(quiet(), 'blue', 0))).state
      expect(favorsFrom(none, 'white')).toEqual(['red'])
      expect(favorsFrom(none, 'yellow')).toEqual(['red'])
      expect(none.log).toContain('Political Intrigue: blue has no agent in supply to give white')

      const one = courtCrises(intrigue('Crescent', agentSupply(quiet(), 'blue', 1))).state
      expect(favorsFrom(one, 'white')).toEqual(['blue', 'red'])
      expect(favorsFrom(one, 'yellow')).toEqual(['red'])
    })

    it('at two players, a Crescent gives the one rival two Favors', () => {
      const out = courtCrises(intrigue('Crescent', afterSetup(5, 2).state)).state
      expect(favorsFrom(out, 'red')).toEqual(['yellow', 'yellow'])
      expect(favorsFrom(out, 'yellow')).toEqual(['red', 'red'])
    })
  })
})

describe('the Vox cards, secured', () => {
  /** Political Intrigue: "When secured: take 1 Favor from each Rival. Discard this card." */
  it('Political Intrigue: the securer takes a Favor from each rival with an agent, and the card is discarded', () => {
    const card = 'f02-05'
    let state = quiet()
    state = { ...state, courtCards: place(state.courtCards, [card], CourtPile.deck()) }
    state = agentSupply(agentsTo(withRow(state, [card, 'bc02', 'bc05', 'bc08']), 'yellow', 1, 1), 'white', 0)
    const out = finish(secure(state, 'yellow', 1)).state
    expect(favorsFrom(out, 'yellow')).toEqual(['blue', 'red'])
    expect(out.log).toContain('Political Intrigue: yellow took a Favor from red')
    expect(out.log).toContain('Political Intrigue: white has no agent in supply to give')
    expect(pileOf(out, card)).toBe(CourtPile.discard())
  })

  it('Populist Demands: any ambition may be declared, and the card is buried', () => {
    const state = agentsTo(withRow(quiet(), ['cc11', 'bc02', 'bc05', 'bc08']), 'yellow', 1, 1)
    const asks = secure(state, 'yellow', 1)
    expect(askedOf(asks)).toBe('yellow')
    expect(asked(asks).filter((a) => a.type === 'vox/populist').length).toBeGreaterThan(0)

    const out = advance(asks.state, asked(asks).find((a) => a.type === 'vox/populist')!, registry)
    const end = finish(out).state
    expect(end.declared).toHaveLength(1)
    expect(deckOf(end).at(-1)).toBe('cc11')
    expect(end.log).toContain('Populist Demands was buried in the Court deck')
  })

  it('Council Intrigue: the Council is back In Session, and the securer may move its agents back out', () => {
    let state = withCampaignState(withRow(quiet(), ['cc12', 'bc02', 'bc05', 'bc08']), { council: 'decided' })
    state = agentsTo(agentsTo(state, 'yellow', 1, 2), 'blue', 1, 1)
    const supply = agentsLeft(state, 'yellow')

    const asks = secure(state, 'yellow', 1)
    expect(campaignState(asks.state).council).toBe('in session')
    expect(askedOf(asks)).toBe('yellow')
    // Every other card in the Court, the Council among them, and a way out. The card the secure
    // drew into Council Intrigue's own slot is not one of the "other Court cards".
    expect(labels(asks)[0]).toBe('Move an agent to Imperial Council')
    expect(labels(asks)).toHaveLength(5)
    expect(labels(asks).at(-1)).toBe('Move no more')
    expect(contentsOf(asks.state.courtCards, CourtPile.slot(1))).toHaveLength(1)
    const places = asked(asks).filter((a) => a.type === 'campaign/intrigue-place')
    expect(places.map((a) => a['slot'])).not.toContain(1)
    expect(() => advance(asks.state, { ...places[0]!, slot: 1 }, registry)).toThrow(
      'Council Intrigue moves agents to other Court cards',
    )
    // The rival's agent was captured as on any secure.
    expect(contentsOf(asks.state.figures, Location.captives('yellow'))).toHaveLength(1)

    const one = choose(asks, 'Move an agent to Imperial Council')
    expect(agentsOn(one.state, COUNCIL_SLOT, 'yellow')).toBe(1)
    // Still not offered for the second move.
    expect(asked(one).filter((a) => a.type === 'campaign/intrigue-place').map((a) => a['slot'])).not.toContain(1)
    const two = choose(one, /^Move an agent to Mining Interest$/)
    expect(agentsOn(two.state, 2, 'yellow')).toBe(1)
    // Two were on the card, so two may move, and then it is done.
    expect(asked(two).some((a) => a.type === 'campaign/intrigue-place')).toBe(false)
    expect(agentsLeft(two.state, 'yellow')).toBe(supply)
    expect(deckOf(two.state).at(-1)).toBe('cc12')

    const none = finish(choose(asks, 'Move no more')).state
    expect(agentsLeft(none, 'yellow')).toBe(supply + 2)
    expect(deckOf(none).at(-1)).toBe('cc12')
  })

  it('Diplomatic Fiasco: the agents on it go home before the supply is counted (FAQ)', () => {
    // Yellow: two Guild cards, Parade Fleets and one more, its only two agents on the Fiasco card itself.
    let state = withRow(quiet(), ['cc13', 'bc02', 'bc05', 'bc08'])
    state = agentSupply(agentsTo(holdingGuilds(state, 'yellow', ['bc09']), 'yellow', 1, 2), 'yellow', 0)
    expect(agentsLeft(state, 'yellow')).toBe(0)

    const out = finish(courtCrises(state)).state
    expect(securedCards(out, 'yellow')).toEqual([PARADE_FLEETS, 'bc09'])
    expect(agentsLeft(out, 'yellow')).toBe(2)
    expect(out.log).toContain('Diplomatic Fiasco: 2 agents on it went back to their supplies before the count')
    expect(out.log).toContain('Diplomatic Fiasco: yellow has 2 Guild cards (1 protected) to 2 agents in supply, so none must go')
    expect(deckOf(out).at(-1)).toBe('cc13')
  })

  it('Diplomatic Fiasco: with a card attached, the agents stay for that card and are not counted', () => {
    let state = withRow(quiet(), ['cc13', 'bc02', 'bc05', 'bc08'])
    state = agentSupply(agentsTo(holdingGuilds(state, 'yellow', ['bc09', 'bc13']), 'yellow', 1, 2), 'yellow', 0)
    // A Guild card attached to the Fiasco, as Guild Investigators attaches one.
    const deck = deckOf(state)
    const guild = deck.find((id) => courtCard(id).kind === 'guild')!
    state = { ...state, courtCards: move(register(state.courtCards, CourtPile.attached(1)), guild, CourtPile.attached(1)) }

    const out = finish(courtCrises(state)).state
    expect(securedCards(out, 'yellow')).toEqual([PARADE_FLEETS])
    expect(out.log).toContain('Diplomatic Fiasco: yellow has 3 Guild cards (1 protected) to 0 agents in supply, so 2 must go')
    expect(out.log.some((l) => l.includes('went back to their supplies before the count'))).toBe(false)
    // The attached card slid down, and the agents are on it.
    expect(rowOf(out)[0]).toBe(guild)
    expect(agentsOn(out, 1, 'yellow')).toBe(2)
  })

  it('Diplomatic Fiasco: the rivals resolve its Crisis, and the securer does not', () => {
    let state = withRow(quiet(), ['cc13', 'bc02', 'bc05', 'bc08'])
    state = agentSupply(holdingGuilds(state, 'yellow', ['bc09', 'bc13']), 'yellow', 0)
    state = agentSupply(holdingGuilds(state, 'blue', ['bc16']), 'blue', 0)
    state = agentsTo(state, 'yellow', 1, 0)
    // Yellow has no agent in supply, so put one on the card by hand to secure with.
    const captive = contentsOf(state.figures, Location.captives('red')).find((id) => parseFigureId(id).color === 'yellow')!
    state = { ...state, figures: move(state.figures, captive, Location.court(1)) }

    const out = finish(secure(state, 'yellow', 1)).state
    // Blue had more cards than agents and discards, all but its protected one. Yellow, who
    // secured it, keeps both of its own beside Parade Fleets.
    expect(securedCards(out, 'blue')).toEqual([MERCHANT_LEAGUE])
    expect(securedCards(out, 'yellow')).toEqual([PARADE_FLEETS, 'bc09', 'bc13'])
    expect(deckOf(out).at(-1)).toBe('cc13')
  })

  it('Song of Freedom: a city the securer controls becomes a Free city, and it may seize', () => {
    let state = agentsTo(withRow(quiet(), ['cc14', 'bc02', 'bc05', 'bc08']), 'yellow', 1, 1)
    state = { ...state, current: 'yellow', initiativeOrder: [...SEATS] }
    const asks = secure(state, 'yellow', 1)
    expect(askedOf(asks)).toBe('yellow')
    const cities = asked(asks).filter((a) => a.type === 'vox/free-city')
    expect(cities.length).toBeGreaterThan(0)
    // Every city on offer stands in a system yellow controls, and belongs to a player.
    for (const a of cities) {
      expect(rules(asks.state, 'yellow', String(a['system']))).toBe(true)
      expect(parseFigureId(String(a['city'])).color).not.toBe('free')
    }
    // There are players' cities yellow does not control, and none of those is offered.
    const offered = cities.map((a) => a['city'])
    const elsewhere = SEATS.flatMap((f) => cityOf(asks.state, f)).filter(
      ([sys]) => !rules(asks.state, 'yellow', sys),
    )
    expect(elsewhere.length).toBeGreaterThan(0)
    for (const [, id] of elsewhere) expect(offered).not.toContain(id)
    expect(labels(asks).at(-1)).toBe('Skip')

    const freed = advance(asks.state, cities[0]!, registry)
    expect(freed.state.log.at(-1)).toMatch(/^Song of Freedom: \w+'s city in .* became a Free city$/)
    expect(labels(freed)).toEqual(['Seize the initiative', 'Skip'])
    const seized = choose(freed, 'Seize the initiative')
    expect(seized.state.seized).toBe('yellow')
    // "Shuffle this card into the Court deck": it is in the deck, wherever.
    expect(deckOf(seized.state)).toContain('cc14')
  })

  it('Song of Freedom, secured: the city\'s owner discards what they can no longer hold, after the seize', () => {
    let state = agentsTo(withRow(quiet(), ['cc14', 'bc02', 'bc05', 'bc08']), 'yellow', 1, 1)
    state = { ...state, current: 'yellow', initiativeOrder: [...SEATS] }
    const asks = secure(state, 'yellow', 1)
    const pick = asked(asks).find((a) => a.type === 'vox/free-city')!
    const owner = parseFigureId(String(pick['city'])).color as FactionId
    const filled = full(asks.state, owner)

    for (const answer of ['Seize the initiative', 'Skip']) {
      const freed = advance(filled, pick, registry)
      const after = choose(freed, answer)
      expect(askedOf(after)).toBe(owner)
      expect(after.continue.kind === 'ask' && after.continue.prompt).toMatch(/can no longer hold every resource/)
      expect(deckOf(after.state)).toContain('cc14')
    }
  })

  it('Song of Freedom: a Free city the securer controls is not on offer', () => {
    let state = agentsTo(withRow(quiet(), ['cc14', 'bc02', 'bc05', 'bc08']), 'yellow', 1, 1)
    // Yellow's ships beside a Free city, with nobody else there: yellow controls the system.
    const home = state.board.systems.find((s) => freeCities(state, s) > 0)!
    let figures = state.figures
    const ships = contentsOf(figures, Location.reserve('yellow')).filter((id) => parseFigureId(id).piece === 'Ship')
    for (const id of ships.slice(0, 2)) figures = move(figures, id, Location.system(home))
    state = { ...state, figures, current: 'yellow', initiativeOrder: [...SEATS] }
    expect(rules(state, 'yellow', home)).toBe(true)

    const asks = secure(state, 'yellow', 1)
    const systems = asked(asks)
      .filter((a) => a.type === 'vox/free-city')
      .map((a) => a['system'])
    expect(systems).not.toContain(home)
  })

  it('Blight Looms: the damaged Blight in a cluster where the securer has pieces is destroyed for trophies', () => {
    let state = agentsTo(withRow(quiet(), ['cc15', 'bc02', 'bc05', 'bc08']), 'yellow', 1, 1)
    // A yellow ship beside a damaged Blight, and a fresh Blight in the same cluster.
    const blightAt = (st: GameState, s: SystemId): string[] =>
      contentsOf(st.figures, Location.system(s)).filter((id) => parseFigureId(id).piece === 'Blight')
    const here = state.board.systems.find((s) => blightAt(state, s).length > 0)!
    const cluster = system(here).cluster
    const inCluster = state.board.systems.filter((s) => system(s).cluster === cluster && blightAt(state, s).length > 0)
    const ship = contentsOf(state.figures, Location.reserve('yellow')).find((id) => parseFigureId(id).piece === 'Ship')!
    const spared = blightAt(state, inCluster.at(-1)!)[0]!
    state = {
      ...state,
      figures: move(state.figures, ship, Location.system(here)),
      damaged: state.damaged.filter((id) => id !== spared),
    }
    const doomed = inCluster.flatMap((s) => blightAt(state, s)).filter((id) => state.damaged.includes(id))
    expect(doomed.length).toBeGreaterThan(0)

    const asks = secure(state, 'yellow', 1)
    expect(askedOf(asks)).toBe('yellow')
    expect(labels(asks)).toContain(`Destroy the damaged Blight in cluster ${cluster}`)
    expect(labels(asks).at(-1)).toBe('Destroy nothing')
    // Other clusters hold damaged Blight too, and yellow has no piece in them: they are not offered.
    expect(
      asked(asks)
        .filter((a) => a.type === 'vox/uprising')
        .map((a) => a['cluster']),
    ).toEqual([cluster])

    const out = finish(choose(asks, `Destroy the damaged Blight in cluster ${cluster}`)).state
    expect([...contentsOf(out.figures, Location.trophies('yellow'))].sort()).toEqual([...doomed].sort())
    for (const id of doomed) expect(out.damaged).not.toContain(id)
    // The fresh one stands.
    expect(out.figures.at.get(spared)).toMatch(/^system:/)
    expect(deckOf(out).at(-1)).toBe('cc15')

    const skipped = finish(choose(asks, 'Destroy nothing')).state
    expect(contentsOf(skipped.figures, Location.trophies('yellow'))).toEqual([])
    expect(deckOf(skipped).at(-1)).toBe('cc15')
  })
})

describe('Guild Envoys Depart', () => {
  it('at two players, Guild cards in the row with no agents on them are buried before the Policy is put', () => {
    let state = afterSetup(5, 2).state
    state = withRow(state, ['bc02', 'cc11', 'bc05'])
    state = agentsTo(state, 'yellow', 3, 1)
    const deck = deckOf(state)

    const out = advance(state, { type: 'campaign/edicts', then: THEN }, registry).state
    // Mining Interest had no agent and is gone; Populist Demands is a Vox card and stays; the
    // Construction Union has an agent on it and stays.
    expect(rowOf(out)).toEqual([deck[0], 'cc11', 'bc05'])
    expect(deckOf(out).at(-1)).toBe('bc02')
    expect(out.log).toContain('Guild Envoys Depart: 1 Guild card buried')
    expect(agentsOn(out, 3, 'yellow')).toBe(1)
  })

  it('is not in force at three or four players', () => {
    const state = quiet()
    const out = advance(state, { type: 'campaign/edicts', then: THEN }, registry).state
    expect(rowOf(out)).toEqual(rowOf(state))
    expect(out.log.some((l) => l.startsWith('Guild Envoys Depart'))).toBe(false)
  })
})

// --- whole games -----------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games with the campaign Court', () => {
  it('the cards and the agents add up after every answer, and every save replays', () => {
    let councils = 0
    let firstRegentMoved = 0
    const crises = new Set<string>()
    const securedVox = new Set<string>()

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 18; seed++) {
        const o = options(players, seed)
        let r = afterSetup(seed, players)
        const factions = r.state.factions
        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          // Lean on the Court: take the Council and the Vox cards when they can be had, crowd
          // the Council, play Events, and choose the Crises more often than not.
          const vox = (a: Action): boolean =>
            a.type === 'action/secure' &&
            a['slot'] !== COUNCIL_SLOT &&
            courtCard(contentsOf(r.state.courtCards, CourtPile.slot(a['slot'] as number))[0]!).kind === 'vox'
          const chosen =
            ask.actions.find((a) => a.type === 'action/secure' && a['slot'] === COUNCIL_SLOT) ??
            ask.actions.find(vox) ??
            ask.actions.find((a) => a.type === 'campaign/mirror') ??
            ((seed + i) % 3 === 0
              ? ask.actions.find((a) => a.type === 'action/influence' && a['slot'] === COUNCIL_SLOT)
              : undefined) ??
            ((seed + i) % 3 !== 0 ? ask.actions.find((a) => a.type === 'campaign/council-crises') : undefined) ??
            pool[(seed * 7 + i * 13) % pool.length]!
          r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's

          const { state } = r
          // The fifteen cards and the Council, each in exactly one pile of the Court, or scrapped
          // once the Intermission has scrapped the discard pile.
          const piles = [
            CourtPile.deck(),
            CourtPile.discard(),
            ...courtSlots(players).map((n) => CourtPile.slot(n)),
            ...factions.map((f) => CourtPile.secured(f)),
            ...(state.courtCards.contents.has(COURT_SCRAP) ? [COURT_SCRAP] : []),
          ]
          const inPlay = piles.flatMap((p) => [...contentsOf(state.courtCards, p)])
          // Each player's fate brings cards of its own: its Guild cards are among the Court's piles
          // with the Court's, and its lore is apart from the Court's lore.
          const fateCards = factions.flatMap((f) => FATE[fateOf(state, f)!].cards)
          const fateLore = fateCards.filter((id) => courtCard(id).kind === 'lore')
          expect(inPlay.filter((id) => courtCard(id).kind !== 'lore').sort()).toEqual(
            [...CAMPAIGN_COURT, ...fateCards.filter((id) => !fateLore.includes(id))].sort(),
          )
          // The lore: one a player, each either still in the Court or held by exactly one player.
          const loreInCourt = inPlay.filter((id) => courtCard(id).kind === 'lore' && !fateLore.includes(id))
          const loreHeld = factions.flatMap((f) => [...(state.lores[f] ?? [])]).filter((id) => !fateLore.includes(id))
          expect(new Set([...loreInCourt, ...loreHeld]).size).toBe(players)
          expect(loreInCourt.length + loreHeld.length).toBe(players)
          expect([...contentsOf(state.courtCards, 'court:lore')].sort()).toEqual([...loreHeld].sort())
          expect(contentsOf(state.courtCards, CourtPile.slot(COUNCIL_SLOT))).toEqual([COUNCIL])

          // Ten agents a player, wherever they are.
          for (const f of factions) {
            const places = [
              Location.reserve(f),
              ...[COUNCIL_SLOT, ...courtSlots(players)].map((n) => Location.court(n)),
              ...factions.flatMap((g) => [Location.captives(g), Location.trophies(g)]),
              ...RESOURCES.map((r) => Location.outrage(f, r)),
            ]
            const agents =
              places.flatMap((p) => [...contentsOf(state.figures, p)]).filter((id) => {
                const fig = parseFigureId(id)
                return fig.color === f && fig.piece === 'Agent'
              }).length + factions.flatMap((g) => [...favorsOf(state, g)]).filter((id) => parseFigureId(id).color === f).length
            expect(agents).toBe(10)
          }
          // A Decided Council holds no agents and offers no slot.
          if (campaignState(state).council === 'decided') {
            expect(agentsOn(state, COUNCIL_SLOT)).toBe(0)
            expect(slotsInCourt(state)).not.toContain(COUNCIL_SLOT)
          }
        }

        let regent: string | undefined
        for (const line of r.state.log) {
          if (line.startsWith('The Imperial Council has decided for')) councils += 1
          const became = /^(\w+) became the First Regent$/.exec(line)
          if (became !== null) {
            if (regent !== undefined && regent !== became[1]) firstRegentMoved += 1
            regent = became[1]
          }
          for (const name of ['Populist Demands', 'Council Intrigue', 'Diplomatic Fiasco', 'Song of Freedom', 'Blight Looms']) {
            if (line.startsWith(`${name}:`)) crises.add(name)
            if (line.endsWith(`secured ${name}`)) securedVox.add(name)
          }
        }
        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
      }
    }

    expect(councils).toBeGreaterThan(10)
    expect(firstRegentMoved).toBeGreaterThan(0)
    expect([...crises].sort()).toEqual(['Blight Looms', 'Council Intrigue', 'Diplomatic Fiasco', 'Populist Demands', 'Song of Freedom'])
    expect(securedVox.size).toBe(5)
  })
})
