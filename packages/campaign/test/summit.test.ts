/**
 * Summits (campaign rulebook p16-17): the call, the Call to Order and the Negotiations.
 *
 * A Summit is called at the end of a round with an Event in it, by the player with the
 * initiative, or at the end of a round the Imperial Council was secured in, by its securer. The
 * caller's Call to Order comes first. Then the floor goes round the table: the player with it
 * offers a deal to a rival or more, or passes, and the Summit ends when everyone has passed in a
 * row.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  Location,
  PIRATE_HOARD,
  ResourceSlot,
  WELL_OF_EMPATHY,
  advance,
  applyExternal,
  asksOf,
  contentsOf,
  courtSlots,
  heldTokens,
  move,
  parseFigureId,
  parseResourceToken,
  register,
  replayGame,
  slotKeys,
  slotsInCourt,
  slotsOf,
  startGame,
  supplyOf,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COUNCIL_SLOT,
  DEAL_LIMIT,
  Favors,
  HOARD,
  TRUST,
  WELL,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  favorsOf,
  forcedFrom,
  isRegent,
  itemsFrom,
  trustTokens,
  withCampaignState,
} from '../src/index.js'
import type { SummitItem } from '../src/index.js'
import { GIVES_FROM_CARDS_FROM, holds } from '../src/summit.js'
import { actOneOver, atActTwo } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** Where a test's chain of actions stops: an ask nothing in the game would make. */
const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const stopped = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'test/stop'

/** The fates at these tables: no Magnate, whose marker a deal would move. */
const TABLE = { red: 'steward', yellow: 'founder', blue: 'advocate', white: 'partisan' } as const

const options = (players: number, seed: number) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), TABLE) })

function afterSetup(seed: number, players = 4): RuleResult {
  let r = startGame(options(players, seed), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/**
 * A game after setup. Everyone is a regent, red is the First, and each player has two cities
 * and six ships on the map, four resource slots, and ten agents in supply.
 */
const table = (players = 4): GameState => afterSetup(5, players).state

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const choose = (r: RuleResult, label: string | RegExp): RuleResult => {
  const pick = asked(r).find((a) =>
    typeof label === 'string' ? a['label'] === label : label.test(String(a['label'])),
  )
  if (pick === undefined) throw new Error(`not offered "${String(label)}": ${labels(r).join(' | ')}`)
  return advance(r.state, pick, registry)
}
const summitOf = (r: RuleResult | GameState) => campaignState('state' in r ? r.state : r).summit

/** `caller`'s Summit, at its Call to Order. */
const called = (state: GameState, caller: FactionId = 'red'): RuleResult =>
  run(state, { type: 'campaign/summit-call', faction: caller, then: STOP })
/** `caller`'s Summit, with the Negotiations open and the floor theirs. */
const negotiating = (state: GameState, caller: FactionId = 'red'): RuleResult =>
  choose(called(state, caller), 'Open the Negotiations')
/** `by` drawing up a deal with `rival`, from a floor that is theirs. */
const dealing = (state: GameState, by: FactionId, rival: FactionId): RuleResult =>
  choose(negotiating(state, by), `Offer ${rival} a deal`)

const pieces = (state: GameState, pile: string, piece?: string): string[] =>
  contentsOf(state.figures, pile).filter((id) => piece === undefined || parseFigureId(id).piece === piece)
const supply = (state: GameState, f: FactionId, piece: string): number =>
  pieces(state, Location.reserve(f), piece).length
const onMap = (state: GameState, color: ColorId, piece: string, s: SystemId): string[] =>
  pieces(state, Location.system(s), piece).filter((id) => parseFigureId(id).color === color)
const systemsOf = (state: GameState, color: ColorId, piece: string): SystemId[] =>
  state.board.systems.filter((s) => onMap(state, color, piece, s).length > 0)
const favors = (state: GameState, holder: FactionId, of: FactionId): number =>
  favorsOf(state, holder).filter((id) => parseFigureId(id).color === of).length
const agentsOn = (state: GameState, slot: number, f: FactionId): number =>
  pieces(state, Location.court(slot)).filter((id) => parseFigureId(id).color === f).length
const held = (state: GameState, f: FactionId): string[] =>
  heldTokens(state.resources, slotsOf(state, f))
    .map((id) => parseResourceToken(id).resource)
    .sort()
const slotOfCard = (state: GameState, card: string): number =>
  [COUNCIL_SLOT, ...courtSlots(state.factions.length)].find(
    (n) => contentsOf(state.courtCards, CourtPile.slot(n))[0] === card,
  )!

/** `n` pieces of `color` out of its supply into `pile`. */
function take(state: GameState, color: ColorId, piece: string, pile: string, n = 1): GameState {
  const from = pieces(state, Location.reserve(color), piece)
  if (from.length < n) throw new Error(`${color} has ${from.length} ${piece} in supply`)
  let figures = state.figures
  for (const id of from.slice(0, n)) figures = move(figures, id, pile)
  return { ...state, figures }
}
/** `holder` holding `n` Favors of `of`. */
const owed = (state: GameState, holder: FactionId, of: FactionId, n = 1): GameState =>
  take(state, of, 'Agent', Favors(holder), n)
/** Every piece of `color` in `s` sent home, fresh. */
function cleared(state: GameState, color: ColorId, s: SystemId, piece: string): GameState {
  let figures = state.figures
  let damaged = state.damaged
  for (const id of onMap(state, color, piece, s)) {
    figures = move(figures, id, Location.reserve(color))
    damaged = damaged.filter((d) => d !== id)
  }
  return { ...state, figures, damaged }
}
/** A player's slots emptied, then filled with `resources` from the first slot on. */
function holding(state: GameState, f: FactionId, resources: readonly Resource[]): GameState {
  let tracker = state.resources
  for (const id of heldTokens(tracker, slotsOf(state, f))) {
    tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  resources.forEach((r, i) => {
    tracker = move(tracker, supplyOf(tracker, r).at(-1)!, ResourceSlot.citySlot(f, i))
  })
  return { ...state, resources: tracker }
}
const outlawed = (state: GameState, ...factions: FactionId[]): GameState =>
  withCampaignState(state, { regents: campaignState(state).regents.filter((f) => !factions.includes(f)) })

/** See a player through the slots board: discard what will not fit, then leave it. */
function settled(r: RuleResult): RuleResult {
  let next = r
  for (let i = 0; i < 20 && asked(next).some((a) => a.type.startsWith('resources/arrange')); i++) {
    const done = asked(next).find((a) => a.type === 'resources/arrange-done')
    const discard = asked(next).find((a) => a.type === 'resources/arrange-discard')
    next = advance(next.state, done ?? discard ?? asked(next)[0]!, registry)
  }
  return next
}

const kinds = (items: readonly SummitItem[]): string[] => [...new Set(items.map((i) => i.kind))].sort()

// --- the call --------------------------------------------------------------------------------

describe('calling a Summit', () => {
  it('is a choice: declined, play goes straight on', () => {
    const offer = run(table(), { type: 'campaign/summit-offer', faction: 'yellow', then: STOP })
    expect(askedOf(offer)).toBe('yellow')
    expect(labels(offer)).toEqual(['Call a Summit', 'No Summit'])
    expect(prompt(offer)).toBe('You may call a Summit')

    const declined = choose(offer, 'No Summit')
    expect(stopped(declined)).toBe(true)
    expect(summitOf(declined)).toBeUndefined()
    expect(declined.state.log).toEqual(offer.state.log)
  })

  it('called, it opens with the Call to Order, which is the caller\'s', () => {
    const state = table()
    const order = choose(run(state, { type: 'campaign/summit-offer', faction: 'yellow', then: STOP }), 'Call a Summit')
    expect(order.state.log.at(-1)).toBe('yellow called a Summit')
    expect(summitOf(order)).toEqual({ caller: 'yellow', stage: 'call to order', quiet: 0, deal: undefined, given: [] })
    expect(askedOf(order)).toBe('yellow')
    expect(prompt(order)).toBe('The Summit: Call to Order')
    // A game with no Summit in it has no Summit in its state.
    expect(summitOf(state)).toBeUndefined()
  })

  it('cannot be called inside another', () => {
    const order = called(table(), 'yellow')
    expect(() => advance(order.state, { type: 'campaign/summit-call', faction: 'blue', then: STOP }, registry)).toThrow(
      /already in progress/,
    )
  })

  it('after an Event the player with the initiative may call it, and the dice are rolled when it ends', () => {
    let state = table()
    state = { ...state, cards: move(state.cards, 'Event-1', CardLocation.hand('yellow')) }
    const led = advance({ ...state, initiativeOrder: [...SEATS], current: 'red' }, { type: 'turn/lead-main', faction: 'red' }, registry)
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const follow = advance(lead.state, { type: 'turn/follow-main', faction: 'yellow' }, registry)
    const mirrored = advance(follow.state, asked(follow).find((a) => a.type === 'campaign/mirror')!, registry)

    const offer = advance(mirrored.state, { type: 'round/end' }, registry)
    expect(askedOf(offer)).toBe('red')
    let r = choose(choose(offer, 'Call a Summit'), 'Open the Negotiations')
    const rolls = (s: GameState): number => s.log.filter((l) => l.includes('rolled the event dice')).length
    for (const f of SEATS) {
      expect(askedOf(r)).toBe(f)
      expect(rolls(r.state)).toBe(0)
      r = choose(r, 'Pass')
    }
    expect(summitOf(r)).toBeUndefined()
    expect(rolls(r.state)).toBe(1)
    const ended = r.state.log.indexOf('The Summit ended')
    expect(ended).toBeGreaterThan(-1)
    expect(r.state.log.findIndex((l) => l.includes('rolled the event dice'))).toBeGreaterThan(ended)
    expect(campaignState(r.state).lastEvent?.roller).toBe('red')
  })

  it('the Council\'s securer may call it, and meets the Council\'s other steps as the Summit left them', () => {
    // The rulebook's example (p14): the First Regent secures the Council, calls the Summit and
    // leaves the Empire. The tile is given on, and then they steal from the Trust as an outlaw.
    let state = holding(table(), 'red', [])
    let resources = state.resources
    for (const r of ['Relic', 'Fuel', 'Weapon'] as const) resources = move(resources, supplyOf(resources, r).at(-1)!, TRUST)
    state = { ...state, resources, power: { ...state.power, yellow: 5, blue: 2, white: 1 } }
    const led = advance({ ...state, initiativeOrder: [...SEATS], current: 'red' }, { type: 'turn/lead-main', faction: 'red' }, registry)
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const secured = withCampaignState(lead.state, { council: 'decided', councilSecuredBy: 'red' })

    const offer = advance(secured, { type: 'round/end' }, registry)
    expect(askedOf(offer)).toBe('red')
    expect(labels(offer)).toEqual(['Call a Summit', 'No Summit'])
    // Nothing of the Council's has happened yet.
    expect(labels(offer)).not.toContain('Resolve the Crises')

    const left = choose(choose(offer, 'Call a Summit'), /^Leave the Empire/)
    expect(isRegent(left.state, 'red')).toBe(false)
    expect(campaignState(left.state).firstRegent).toBe('yellow')
    expect(trustTokens(left.state)).toHaveLength(3)

    let r = choose(left, 'Open the Negotiations')
    for (let i = 0; i < SEATS.length; i++) r = choose(r, 'Pass')
    // An outlaw now: no tile for red, and the Trust is open to them.
    expect(campaignState(r.state).firstRegent).toBe('yellow')
    expect(askedOf(r)).toBe('red')
    expect(labels(r)).toEqual([
      'Steal Relic from the Imperial Trust',
      'Steal Fuel from the Imperial Trust',
      'Steal Weapon from the Imperial Trust',
      'Take no more',
    ])
    r = choose(choose(choose(r, /^Steal Relic/), /^Steal Fuel/), /^Steal Weapon/)
    expect(r.state.power['yellow']).toBe(2)
    expect(held(r.state, 'red')).toEqual(['Fuel', 'Relic', 'Weapon'])
    expect(labels(r)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])
  })

  it('a regent who secured the Council and calls no Summit takes the tile as before', () => {
    const state = table()
    const led = advance({ ...state, initiativeOrder: [...SEATS], current: 'red' }, { type: 'turn/lead-main', faction: 'red' }, registry)
    const lead = advance(led.state, asked(led).find((a) => a.type === 'turn/lead')!, registry)
    const secured = withCampaignState(lead.state, { council: 'decided', councilSecuredBy: 'blue' })
    const out = choose(advance(secured, { type: 'round/end' }, registry), 'No Summit')
    expect(campaignState(out.state).firstRegent).toBe('blue')
    expect(labels(out)).toEqual(['Resolve the Crises', 'Resolve the Edicts'])
  })
})

// --- Call to Order ---------------------------------------------------------------------------

describe('the Call to Order', () => {
  it('offers what the caller can do: a regent may leave, and anyone may open the Negotiations', () => {
    expect(labels(called(table(), 'yellow'))).toEqual(['Leave the Empire', 'Open the Negotiations'])
    // The First Regent is told what leaving sets off.
    expect(labels(called(table(), 'red'))).toEqual([
      'Leave the Empire (the First Regent tile passes on)',
      'Open the Negotiations',
    ])
    expect(labels(called(outlawed(table(), 'yellow'), 'yellow'))).toEqual(['Open the Negotiations'])
  })

  it('is nobody else\'s, and is over once the Negotiations open', () => {
    // Every Call to Order action there is, with all of them possible: no regents, a Decided
    // Council, and a Favor of blue's in each hand that might try to return one.
    let state = withCampaignState(table(), { regents: [], firstRegent: undefined, council: 'decided' })
    state = owed(owed(state, 'yellow', 'blue', 1), 'white', 'blue', 1)
    const order = called(state, 'yellow')
    const ship = (to: FactionId): SummitItem => {
      const [system] = systemsOf(state, 'blue', 'Ship')
      return { kind: 'cede', from: 'blue', to, piece: 'Ship', system: system!, damaged: false }
    }
    const actions = (faction: FactionId): Action[] => [
      { type: 'campaign/summit-order', faction, then: STOP },
      { type: 'campaign/summit-return', faction, rival: 'blue', then: STOP },
      { type: 'campaign/summit-force', faction, item: ship(faction), then: STOP },
      { type: 'campaign/summit-petition', faction, then: STOP },
      { type: 'campaign/summit-revive', faction, then: STOP },
      { type: 'campaign/summit-negotiate', faction, then: STOP },
    ]
    // The caller may take each of them. White, who did not call the Summit, may take none.
    for (const action of actions('yellow')) expect(() => advance(order.state, action, registry)).not.toThrow()
    for (const action of actions('white')) {
      expect(() => advance(order.state, action, registry), action.type).toThrow(/Call to Order is not white's/)
    }
    // Nor may the caller, once the Negotiations are open.
    const open = choose(order, 'Open the Negotiations')
    for (const action of actions('yellow')) {
      expect(() => advance(open.state, action, registry), action.type).toThrow(/Call to Order is not yellow's/)
    }

    // Leaving is a regent's, so it is tried with regents: by a regent who did not call, and late.
    const regents = called(table(), 'yellow')
    const leave = (faction: FactionId): Action => ({ type: 'campaign/summit-leave', faction, then: STOP })
    expect(() => advance(regents.state, leave('blue'), registry)).toThrow(/Call to Order is not blue's/)
    expect(isRegent(regents.state, 'blue')).toBe(true)
    expect(() => advance(choose(regents, 'Open the Negotiations').state, leave('yellow'), registry)).toThrow(
      /Call to Order is not yellow's/,
    )
  })

  describe('Petition the Council', () => {
    it('flips a Decided Council back to In Session, once', () => {
      const state = withCampaignState(table(), { council: 'decided' })
      const order = called(state, 'yellow')
      // It says what it does: nothing on the Decided card or in the Summit does.
      expect(labels(order)).toContain('Petition the Council (puts it back in session)')
      expect(slotsInCourt(order.state)).not.toContain(COUNCIL_SLOT)

      const petitioned = choose(order, /^Petition the Council/)
      expect(campaignState(petitioned.state).council).toBe('in session')
      expect(slotsInCourt(petitioned.state)).toContain(COUNCIL_SLOT)
      expect(petitioned.state.log.at(-1)).toBe('yellow petitioned the Council: the Imperial Council is in session')
      // Back at the Call to Order, with nothing left to petition for.
      expect(askedOf(petitioned)).toBe('yellow')
      expect(labels(petitioned)).toEqual(['Leave the Empire', 'Open the Negotiations'])
    })

    it('is not offered while the Council is In Session, and is refused', () => {
      const order = called(table(), 'yellow')
      expect(labels(order).filter((l) => l.startsWith('Petition'))).toEqual([])
      expect(() => advance(order.state, { type: 'campaign/summit-petition', faction: 'yellow', then: STOP }, registry)).toThrow(
        /already in session/,
      )
    })
  })

  describe('Leave the Empire', () => {
    it('makes the caller an Outlaw and comes back to the Call to Order', () => {
      const left = choose(called(table(), 'yellow'), 'Leave the Empire')
      expect(isRegent(left.state, 'yellow')).toBe(false)
      expect(left.state.log.at(-1)).toBe('yellow became an Outlaw')
      expect(askedOf(left)).toBe('yellow')
      expect(labels(left)).toEqual(['Open the Negotiations'])
      expect(campaignState(left.state).firstRegent).toBe('red')
    })

    it('a First Regent gives the tile to the regent with the most Power, choosing among a tie', () => {
      const clear = { ...table(), power: { red: 0, yellow: 1, blue: 4, white: 2 } }
      const left = choose(called(clear, 'red'), /^Leave the Empire/)
      expect(campaignState(left.state).firstRegent).toBe('blue')
      expect(labels(left)).toEqual(['Open the Negotiations'])

      const tied = choose(called(table(), 'red'), /^Leave the Empire/)
      expect(askedOf(tied)).toBe('red')
      expect(labels(tied)).toEqual([
        'Give the First Regent tile to yellow',
        'Give the First Regent tile to blue',
        'Give the First Regent tile to white',
      ])
      const given = choose(tied, 'Give the First Regent tile to white')
      expect(campaignState(given.state).firstRegent).toBe('white')
      // And then the Call to Order goes on.
      expect(askedOf(given)).toBe('red')
      expect(labels(given)).toEqual(['Open the Negotiations'])
    })
  })

  describe('Revive the Empire', () => {
    it('with no regents, the caller becomes a Regent and takes the First Regent tile', () => {
      const empty = withCampaignState(table(), { regents: [], firstRegent: undefined })
      const order = called(empty, 'blue')
      expect(labels(order)).toEqual(['Revive the Empire', 'Open the Negotiations'])

      const revived = choose(order, 'Revive the Empire')
      expect(campaignState(revived.state).regents).toEqual(['blue'])
      expect(campaignState(revived.state).firstRegent).toBe('blue')
      expect(revived.state.log.slice(-2)).toEqual(['blue revived the Empire', 'blue became the First Regent'])
      // A regent again, so leaving is back on the menu, and reviving is off it.
      expect(labels(revived)).toEqual([
        'Leave the Empire (the Empire is left with no regents)',
        'Open the Negotiations',
      ])
    })

    it('is not offered while anyone is a regent, and is refused', () => {
      const one = withCampaignState(table(), { regents: ['white'], firstRegent: 'white' })
      const order = called(one, 'blue')
      expect(labels(order)).toEqual(['Open the Negotiations'])
      expect(() => advance(order.state, { type: 'campaign/summit-revive', faction: 'blue', then: STOP }, registry)).toThrow(
        /still has regents/,
      )
    })

    it('the last regent may leave and revive it in one Call to Order, at the Trust\'s cost', () => {
      let state = withCampaignState(table(), { regents: ['red'] })
      state = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Relic').at(-1)!, TRUST), power: { ...state.power, red: 3 } }
      const left = choose(called(state, 'red'), /^Leave the Empire/)
      expect(trustTokens(left.state)).toEqual([])
      expect(left.state.power['red']).toBe(2)
      expect(labels(left)).toEqual(['Revive the Empire', 'Open the Negotiations'])
      const back = choose(left, 'Revive the Empire')
      expect(campaignState(back.state).firstRegent).toBe('red')
    })
  })

  describe('Return Favors', () => {
    it('is offered for each rival whose Favors the caller holds', () => {
      const state = owed(owed(table(), 'yellow', 'blue', 2), 'yellow', 'white', 1)
      expect(labels(called(state, 'yellow'))).toEqual([
        'Return Favors to blue (2 held)',
        'Return Favors to white (1 held)',
        'Leave the Empire',
        'Open the Negotiations',
      ])
      // Favors another player holds are theirs to return.
      expect(labels(called(state, 'red'))).not.toContain('Return Favors to blue (2 held)')
    })

    it('lists every Negotiation action the rival could be made to take, at its price', () => {
      // Blue holds a Relic in its dearest slot (3 keys) and Fuel in a 1-key slot.
      let state = holding(table(), 'blue', ['Relic', 'Fuel'])
      state = owed(state, 'yellow', 'blue', 2)
      const list = choose(called(state, 'yellow'), 'Return Favors to blue (2 held)')
      expect(prompt(list)).toBe("Return Favors: you hold 2 of blue's")
      const [a, b] = systemsOf(state, 'blue', 'Ship')
      // Ships, since blue has ships in both its systems; no building, since ships stand with each.
      // The Relic is out of reach at three Favors. Promise Favor would buy back what it cost.
      expect(labels(list)).toEqual([
        `blue cedes a ship in ${a} to yellow (1 Favor)`,
        `blue cedes a ship in ${b} to yellow (1 Favor)`,
        'blue gives yellow Fuel (1 Favor)',
        'Back',
      ])
      expect(forcedFrom(state, 'yellow', 'blue').map((o) => o.cost)).toEqual([1, 1, 1])
    })

    it('a resource costs Favors equal to its raid cost, which is its slot\'s', () => {
      // The rulebook's example (p16): two Favors returned for a Relic with a raid cost of 2.
      // Slots cost 3, 1, 1 and 2 keys: the Relic is in the fourth.
      let state = holding(table(), 'blue', ['Material', 'Fuel', 'Weapon', 'Relic'])
      state = owed(holding(state, 'yellow', []), 'yellow', 'blue', 2)
      const list = choose(called(state, 'yellow'), 'Return Favors to blue (2 held)')
      expect(labels(list)).toContain('blue gives yellow Relic (2 Favors)')
      expect(labels(list)).toContain('blue gives yellow Fuel (1 Favor)')
      // Material is in the 3-key slot: two Favors do not reach it.
      expect(labels(list).some((l) => l.includes('Material'))).toBe(false)

      const forced = choose(list, 'blue gives yellow Relic (2 Favors)')
      expect(favors(forced.state, 'yellow', 'blue')).toBe(0)
      expect(supply(forced.state, 'blue', 'Agent')).toBe(supply(state, 'blue', 'Agent') + 2)
      expect(held(forced.state, 'yellow')).toEqual(['Relic'])
      expect(held(forced.state, 'blue')).toEqual(['Fuel', 'Material', 'Weapon'])
      expect(forced.state.log.at(-1)).toBe('yellow returned 2 Favors to blue: blue gives yellow Relic')
      // The Favors are spent, so there is nothing more to return.
      expect(askedOf(forced)).toBe('yellow')
      expect(labels(forced)).toEqual(['Leave the Empire', 'Open the Negotiations'])
    })

    it('of two tokens of a resource, the one cheaper to raid is the one given', () => {
      let state = holding(table(), 'blue', ['Fuel', 'Fuel'])
      state = owed(state, 'yellow', 'blue', 1)
      const forced = choose(choose(called(state, 'yellow'), /^Return Favors to blue/), 'blue gives yellow Fuel (1 Favor)')
      // The 3-key slot still holds its Fuel; the 1-key slot is empty.
      expect(contentsOf(forced.state.resources, ResourceSlot.citySlot('blue', 0))).toHaveLength(1)
      expect(contentsOf(forced.state.resources, ResourceSlot.citySlot('blue', 1))).toHaveLength(0)
    })

    it('forces a piece off the map, and leaves the rest of the Favors to spend', () => {
      const state = owed(table(), 'yellow', 'blue', 3)
      const [s] = systemsOf(state, 'blue', 'Ship')
      const forced = choose(choose(called(state, 'yellow'), /^Return Favors to blue/), `blue cedes a ship in ${s} to yellow (1 Favor)`)
      expect(onMap(forced.state, 'blue', 'Ship', s!)).toHaveLength(2)
      expect(onMap(forced.state, 'yellow', 'Ship', s!)).toHaveLength(onMap(state, 'yellow', 'Ship', s!).length + 1)
      expect(favors(forced.state, 'yellow', 'blue')).toBe(2)
      expect(labels(forced)).toContain('Return Favors to blue (2 held)')
    })

    it('an outlaw holding the First Regent\'s Favor may force its own invitation', () => {
      const state = owed(outlawed(table(), 'yellow'), 'yellow', 'red', 1)
      const list = choose(called(state, 'yellow'), 'Return Favors to red (1 held)')
      expect(labels(list)).toContain('red invites yellow into the Empire (1 Favor)')
      const invited = choose(list, 'red invites yellow into the Empire (1 Favor)')
      expect(isRegent(invited.state, 'yellow')).toBe(true)
      expect(labels(invited)).toContain('Leave the Empire')
    })

    it('a resource forced into full slots waits until the caller makes room', () => {
      let state = holding(table(), 'blue', ['Fuel', 'Fuel'])
      state = holding(state, 'yellow', ['Material', 'Material', 'Weapon', 'Weapon'])
      state = owed(state, 'yellow', 'blue', 1)
      const forced = choose(choose(called(state, 'yellow'), /^Return Favors to blue/), 'blue gives yellow Fuel (1 Favor)')
      expect(askedOf(forced)).toBe('yellow')
      expect(asked(forced).every((a) => a.type.startsWith('resources/arrange'))).toBe(true)
      const after = settled(forced)
      expect(held(after.state, 'yellow')).toHaveLength(4)
      expect(labels(after)).toEqual(['Leave the Empire', 'Open the Negotiations'])
    })

    it('Back returns to the Call to Order with nothing spent', () => {
      const state = owed(table(), 'yellow', 'blue', 1)
      const order = called(state, 'yellow')
      const back = choose(choose(order, /^Return Favors to blue/), 'Back')
      expect(labels(back)).toEqual(labels(order))
      expect(favors(back.state, 'yellow', 'blue')).toBe(1)
    })

    it('refuses what the Favors held do not buy, and anyone who is not the caller', () => {
      let state = holding(table(), 'blue', ['Relic'])
      state = owed(owed(state, 'yellow', 'blue', 1), 'white', 'blue', 3)
      const order = called(state, 'yellow')
      const relic: SummitItem = { kind: 'resource', from: 'blue', to: 'yellow', resource: 'Relic' }
      expect(() => advance(order.state, { type: 'campaign/summit-force', faction: 'yellow', item: relic, then: STOP }, registry)).toThrow(
        /cannot force blue/,
      )
      // White holds Favors enough, and is not the one who called the Summit.
      const toWhite: SummitItem = { kind: 'resource', from: 'blue', to: 'white', resource: 'Relic' }
      expect(() => advance(order.state, { type: 'campaign/summit-force', faction: 'white', item: toWhite, then: STOP }, registry)).toThrow(
        /Call to Order is not white's/,
      )
      // Nor may the caller force an action that favors someone else.
      expect(() => advance(order.state, { type: 'campaign/summit-force', faction: 'yellow', item: toWhite, then: STOP }, registry)).toThrow(
        /yellow cannot force that/,
      )
    })

    it('is not offered when the Favors held can force nothing', () => {
      // Blue holds nothing but a Relic, three keys deep, and has one ship left on the map.
      let state = holding(table(), 'blue', ['Relic'])
      for (const s of systemsOf(state, 'blue', 'Ship').slice(1)) state = cleared(state, 'blue', s, 'Ship')
      const [home] = systemsOf(state, 'blue', 'Ship')
      for (const id of onMap(state, 'blue', 'Ship', home!).slice(1)) {
        state = { ...state, figures: move(state.figures, id, Location.reserve('blue')) }
      }
      state = owed(state, 'yellow', 'blue', 1)
      // Its other city has no ships over it now, so one Favor could still force that.
      const forcible = forcedFrom(state, 'yellow', 'blue')
      expect(forcible.map((o) => o.item.kind === 'cede' && o.item.piece)).toEqual(['City'])
      // With that city gone as well, blue is down to its last of everything.
      const bare = systemsOf(state, 'blue', 'City').find((s) => onMap(state, 'blue', 'Ship', s).length === 0)!
      const none = cleared(state, 'blue', bare, 'City')
      expect(forcedFrom(none, 'yellow', 'blue')).toEqual([])
      expect(labels(called(none, 'yellow'))).toEqual(['Leave the Empire', 'Open the Negotiations'])
    })
  })
})

// --- the Negotiation actions -----------------------------------------------------------------

describe('the Negotiation actions', () => {
  it('a player with pieces, agents and resources may cede, promise and transfer', () => {
    const items = itemsFrom(table(), 'yellow', 'blue')
    expect(kinds(items)).toEqual(['cede', 'promise', 'resource'])
    // Nothing a player does affects themself.
    expect(itemsFrom(table(), 'yellow', 'yellow')).toEqual([])
  })

  describe('Cede Control', () => {
    it('replaces a ship with the rival\'s, damaged if it was damaged', () => {
      let state = table()
      const [s] = systemsOf(state, 'yellow', 'Ship')
      const [hurt] = onMap(state, 'yellow', 'Ship', s!)
      state = { ...state, damaged: [...state.damaged, hurt!] }
      const draft = dealing(state, 'yellow', 'blue')
      expect(labels(draft)).toContain(`yellow cedes a ship in ${s} to blue`)
      expect(labels(draft)).toContain(`yellow cedes a damaged ship in ${s} to blue`)

      const done = choose(choose(choose(draft, `yellow cedes a damaged ship in ${s} to blue`), 'Offer the deal to blue'), 'Accept the deal')
      expect(onMap(done.state, 'yellow', 'Ship', s!)).toHaveLength(2)
      const placed = onMap(done.state, 'blue', 'Ship', s!).filter((id) => !onMap(state, 'blue', 'Ship', s!).includes(id))
      expect(placed).toHaveLength(1)
      // The new piece is damaged, and the one sent home is not.
      expect(done.state.damaged).toContain(placed[0])
      expect(done.state.damaged).not.toContain(hurt)
      expect(supply(done.state, 'yellow', 'Ship')).toBe(supply(state, 'yellow', 'Ship') + 1)
      expect(supply(done.state, 'blue', 'Ship')).toBe(supply(state, 'blue', 'Ship') - 1)
    })

    it('needs the rival to have a piece of that kind in supply', () => {
      let state = table()
      for (const id of pieces(state, Location.reserve('blue'), 'Ship')) {
        state = { ...state, figures: move(state.figures, id, Location.scrap()) }
      }
      expect(itemsFrom(state, 'yellow', 'blue').some((i) => i.kind === 'cede' && i.piece === 'Ship')).toBe(false)
      expect(itemsFrom(state, 'yellow', 'white').some((i) => i.kind === 'cede' && i.piece === 'Ship')).toBe(true)
    })

    it('never takes the last ship, city or starport off the map', () => {
      let state = table()
      const ships = systemsOf(state, 'yellow', 'Ship').flatMap((s) => onMap(state, 'yellow', 'Ship', s))
      for (const id of ships.slice(1)) state = { ...state, figures: move(state.figures, id, Location.reserve('yellow')) }
      expect(itemsFrom(state, 'yellow', 'blue').some((i) => i.kind === 'cede' && i.piece === 'Ship')).toBe(false)

      // One of two cities may go; the last may not. In a deal, the second is gone once the first is in it.
      const [lone] = systemsOf(state, 'yellow', 'Ship')
      state = cleared(state, 'yellow', lone!, 'Ship')
      const cities = itemsFrom(state, 'yellow', 'blue').filter((i) => i.kind === 'cede' && i.piece === 'City')
      expect(cities.length).toBeGreaterThan(0)
      const draft = choose(dealing(state, 'yellow', 'blue'), /^yellow cedes a city/)
      expect(labels(draft).some((l) => /^yellow cedes a city/.test(l))).toBe(false)
    })

    it('replaces a building only where its owner has no ships', () => {
      const state = table()
      // After setup three ships stand over each city.
      expect(itemsFrom(state, 'yellow', 'blue').some((i) => i.kind === 'cede' && i.piece === 'City')).toBe(false)
      const [s] = systemsOf(state, 'yellow', 'City')
      const open = cleared(state, 'yellow', s!, 'Ship')
      const cities = itemsFrom(open, 'yellow', 'blue').filter((i) => i.kind === 'cede' && i.piece === 'City')
      expect(cities).toEqual([{ kind: 'cede', from: 'yellow', to: 'blue', piece: 'City', system: s, damaged: false }])
      // A rival's ships there do not matter: only its owner's guard it.
      const visited = take(open, 'white', 'Ship', Location.system(s!), 2)
      expect(itemsFrom(visited, 'yellow', 'blue').filter((i) => i.kind === 'cede' && i.piece === 'City')).toEqual(cities)
    })

    it('a ceded city takes a resource slot with it, and its owner discards what no longer fits', () => {
      let state = table()
      const [s] = systemsOf(state, 'yellow', 'City')
      state = holding(cleared(state, 'yellow', s!, 'Ship'), 'yellow', ['Material', 'Fuel', 'Weapon', 'Relic'])
      expect(slotsOf(state, 'yellow')).toHaveLength(4)
      const accepted = choose(choose(choose(dealing(state, 'yellow', 'blue'), /^yellow cedes a city/), 'Offer the deal to blue'), 'Accept the deal')
      // Yellow has a city back on its board and three slots; blue has one more city out and six.
      expect(slotsOf(accepted.state, 'yellow')).toHaveLength(3)
      expect(slotsOf(accepted.state, 'blue')).toHaveLength(6)
      expect(askedOf(accepted)).toBe('yellow')
      expect(asked(accepted).some((a) => a.type.startsWith('resources/arrange'))).toBe(true)
      const after = settled(accepted)
      expect(held(after.state, 'yellow')).toHaveLength(3)
      // The floor has moved on from the one who offered.
      expect(askedOf(after)).toBe('blue')
      expect(prompt(after)).toBe('The Summit: you have the floor')
    })

    it('replaces a starport too', () => {
      let state = table()
      const [s] = systemsOf(state, 'yellow', 'City')
      state = cleared(state, 'yellow', s!, 'Ship')
      // Two starports, one of them with no ships over it.
      state = take(state, 'yellow', 'Starport', Location.system(s!), 1)
      const [guarded] = systemsOf(state, 'yellow', 'Ship')
      state = take(state, 'yellow', 'Starport', Location.system(guarded!), 1)
      const ports = itemsFrom(state, 'yellow', 'blue').filter((i) => i.kind === 'cede' && i.piece === 'Starport')
      expect(ports).toEqual([{ kind: 'cede', from: 'yellow', to: 'blue', piece: 'Starport', system: s, damaged: false }])
    })
  })

  describe('Delegate Authority', () => {
    it('replaces an agent on a Court card with the rival\'s', () => {
      const base = table()
      const slot = slotOfCard(base, 'bc05')
      const state = take(take(base, 'yellow', 'Agent', Location.court(slot), 2), 'yellow', 'Agent', Location.court(COUNCIL_SLOT), 1)
      const draft = dealing(state, 'yellow', 'blue')
      expect(labels(draft)).toContain("yellow gives blue its agent's place on Construction Union")
      // The Council is a card in the Court like any other.
      expect(labels(draft)).toContain("yellow gives blue its agent's place on Imperial Council")

      const done = choose(
        choose(choose(draft, "yellow gives blue its agent's place on Construction Union"), 'Offer the deal to blue'),
        'Accept the deal',
      )
      expect(agentsOn(done.state, slot, 'yellow')).toBe(1)
      expect(agentsOn(done.state, slot, 'blue')).toBe(1)
      expect(supply(done.state, 'yellow', 'Agent')).toBe(supply(state, 'yellow', 'Agent') + 1)
      expect(supply(done.state, 'blue', 'Agent')).toBe(supply(state, 'blue', 'Agent') - 1)
    })

    it('needs an agent there to replace, and an agent of the rival\'s in supply to replace it', () => {
      const base = table()
      const slot = slotOfCard(base, 'bc05')
      expect(itemsFrom(base, 'yellow', 'blue').some((i) => i.kind === 'delegate')).toBe(false)
      let state = take(base, 'yellow', 'Agent', Location.court(slot), 1)
      expect(itemsFrom(state, 'yellow', 'blue').filter((i) => i.kind === 'delegate')).toEqual([
        { kind: 'delegate', from: 'yellow', to: 'blue', slot },
      ])
      state = take(state, 'blue', 'Agent', Location.scrap(), supply(state, 'blue', 'Agent'))
      expect(itemsFrom(state, 'yellow', 'blue').some((i) => i.kind === 'delegate')).toBe(false)
    })
  })

  describe('Promise Favor', () => {
    it('gives the rival an agent from supply, to hold as a Favor', () => {
      const state = table()
      const done = choose(choose(choose(dealing(state, 'yellow', 'blue'), 'yellow promises blue a Favor'), 'Offer the deal to blue'), 'Accept the deal')
      expect(favors(done.state, 'blue', 'yellow')).toBe(1)
      expect(supply(done.state, 'yellow', 'Agent')).toBe(supply(state, 'yellow', 'Agent') - 1)
    })

    it('needs an agent in supply, or one the deal will send home, and each one promised is one fewer', () => {
      let state = table()
      state = take(state, 'yellow', 'Agent', Location.scrap(), supply(state, 'yellow', 'Agent') - 1)
      const one = choose(dealing(state, 'yellow', 'blue'), 'yellow promises blue a Favor')
      // The last one is promised. A deal may owe one more, and no third.
      const two = choose(one, 'yellow promises blue a Favor')
      expect(labels(two)).not.toContain('yellow promises blue a Favor')
      expect(labels(two)).not.toContain('Offer the deal to blue')
      // Blue's own promise is still there to ask for.
      expect(labels(two)).toContain('blue promises yellow a Favor')
      // Blue handing back the first sends a yellow agent home, which pays what is owed.
      const paid = choose(two, 'blue returns a Favor to yellow')
      expect(labels(paid)).toContain('Offer the deal to blue')
      const done = choose(choose(paid, 'Offer the deal to blue'), 'Accept the deal')
      expect(favors(done.state, 'blue', 'yellow')).toBe(1)
      expect(supply(done.state, 'yellow', 'Agent')).toBe(0)
    })
  })

  describe('Transfer Asset', () => {
    it('hands on a Favor, and sends it home if it is the rival\'s own', () => {
      const state = owed(owed(table(), 'yellow', 'white', 1), 'yellow', 'blue', 1)
      const draft = dealing(state, 'yellow', 'blue')
      expect(labels(draft)).toContain('yellow gives blue a Favor of white')
      expect(labels(draft)).toContain('yellow returns a Favor to blue')

      const both = choose(choose(draft, 'yellow gives blue a Favor of white'), 'yellow returns a Favor to blue')
      const done = choose(choose(both, 'Offer the deal to blue'), 'Accept the deal')
      expect(favorsOf(done.state, 'yellow')).toEqual([])
      expect(favors(done.state, 'blue', 'white')).toBe(1)
      expect(favors(done.state, 'blue', 'blue')).toBe(0)
      expect(supply(done.state, 'blue', 'Agent')).toBe(supply(state, 'blue', 'Agent') + 1)
    })

    it('hands on the Favor named, not whichever is held first', () => {
      // White's Favor is the first yellow holds; blue's is the one given.
      const state = owed(owed(table(), 'yellow', 'white', 1), 'yellow', 'blue', 1)
      const draft = choose(dealing(state, 'yellow', 'red'), 'yellow gives red a Favor of blue')
      const done = choose(choose(draft, 'Offer the deal to red'), 'Accept the deal')
      expect(favors(done.state, 'red', 'blue')).toBe(1)
      expect(favors(done.state, 'red', 'white')).toBe(0)
      expect(favors(done.state, 'yellow', 'white')).toBe(1)
      expect(favors(done.state, 'yellow', 'blue')).toBe(0)
    })

    it('hands on a Captive or a Trophy, and sends it home if it is the rival\'s own', () => {
      let state = take(table(), 'blue', 'Agent', Location.captives('yellow'), 1)
      state = take(state, 'white', 'Agent', Location.captives('yellow'), 1)
      state = take(state, 'blue', 'Ship', Location.trophies('yellow'), 2)
      state = take(state, 'empire', 'Ship', Location.trophies('yellow'), 1)
      state = take(state, 'blights', 'Blight', Location.trophies('yellow'), 1)
      const draft = dealing(state, 'yellow', 'blue')
      for (const label of [
        'yellow returns an agent captive to blue',
        'yellow gives blue a white agent captive',
        'yellow returns a ship trophy to blue',
        'yellow gives blue an empire ship trophy',
        'yellow gives blue a blights blight trophy',
      ]) {
        expect(labels(draft)).toContain(label)
      }

      let r = draft
      for (const label of [
        'yellow returns an agent captive to blue',
        'yellow gives blue a white agent captive',
        'yellow returns a ship trophy to blue',
        'yellow gives blue an empire ship trophy',
      ]) {
        r = choose(r, label)
      }
      const done = choose(choose(r, 'Offer the deal to blue'), 'Accept the deal')
      expect(pieces(done.state, Location.captives('yellow'))).toEqual([])
      expect(pieces(done.state, Location.captives('blue')).map((id) => parseFigureId(id).color)).toEqual(['white'])
      // One of blue's two ships came home; the other is still yellow's trophy.
      expect(pieces(done.state, Location.trophies('yellow')).map((id) => parseFigureId(id).color).sort()).toEqual(['blights', 'blue'])
      expect(pieces(done.state, Location.trophies('blue')).map((id) => parseFigureId(id).color)).toEqual(['empire'])
      expect(supply(done.state, 'blue', 'Ship')).toBe(supply(state, 'blue', 'Ship') + 1)
      expect(supply(done.state, 'blue', 'Agent')).toBe(supply(state, 'blue', 'Agent') + 1)
    })

    it('gives a resource into an open slot, and to a player with none it waits for room', () => {
      let state = holding(table(), 'yellow', ['Relic', 'Fuel'])
      state = holding(state, 'blue', ['Material'])
      const done = choose(choose(choose(dealing(state, 'yellow', 'blue'), 'yellow gives blue Relic'), 'Offer the deal to blue'), 'Accept the deal')
      expect(held(done.state, 'blue')).toEqual(['Material', 'Relic'])
      expect(held(done.state, 'yellow')).toEqual(['Fuel'])
      expect(askedOf(done)).toBe('blue')
      expect(prompt(done)).toBe('The Summit: you have the floor')

      const full = holding(state, 'blue', ['Material', 'Material', 'Weapon', 'Weapon'])
      const waiting = choose(choose(choose(dealing(full, 'yellow', 'blue'), 'yellow gives blue Relic'), 'Offer the deal to blue'), 'Accept the deal')
      expect(askedOf(waiting)).toBe('blue')
      expect(asked(waiting).every((a) => a.type.startsWith('resources/arrange'))).toBe(true)
      expect(held(settled(waiting).state, 'blue')).toHaveLength(4)
    })

    describe('a resource kept on a card', () => {
      /** Yellow with `n` of a type on the Pirate Hoard or Well of Empathy, and `slots` in slots. */
      const kept = (card: string, pile: string, r: Resource, n: number, slots: readonly Resource[] = []): GameState => {
        const state = holding(table(), 'yellow', slots)
        let resources = state.resources.contents.has(pile) ? state.resources : register(state.resources, pile)
        for (const token of supplyOf(resources, r).slice(-n)) resources = move(resources, token, pile)
        return { ...state, resources, lores: { ...state.lores, yellow: [card] }, rulesVersion: GIVES_FROM_CARDS_FROM }
      }
      const gift = (state: GameState, r: Resource): SummitItem | undefined =>
        itemsFrom(state, 'yellow', 'blue').find((i) => i.kind === 'resource' && i.resource === r)

      it('may be given: what the Pirate Hoard holds, and the Psionic on the Well of Empathy', () => {
        for (const [card, pile, r] of [[PIRATE_HOARD, HOARD, 'Fuel'], [WELL_OF_EMPATHY, WELL, 'Psionic']] as const) {
          const state = holding(kept(card, pile, r, 2), 'blue', [])
          const draft = choose(dealing(state, 'yellow', 'blue'), `yellow gives blue ${r}`)
          // A second of the type may go in the same deal.
          const both = choose(draft, `yellow gives blue ${r}`)
          expect(labels(both)).not.toContain(`yellow gives blue ${r}`)
          const done = choose(choose(both, 'Offer the deal to blue'), 'Accept the deal')
          expect(contentsOf(done.state.resources, pile)).toEqual([])
          expect(held(done.state, 'blue')).toEqual([r, r])
        }
      })

      it('is forced at the card\'s raid cost, or a cheaper slot\'s', () => {
        const onCard = owed(kept(PIRATE_HOARD, HOARD, 'Fuel', 1), 'red', 'yellow', 3)
        const costOf = (state: GameState): number | undefined =>
          forcedFrom(state, 'red', 'yellow').find(({ item }) => item.kind === 'resource' && item.resource === 'Fuel')?.cost
        expect(costOf(onCard)).toBe(2)
        const inSlot = owed(kept(PIRATE_HOARD, HOARD, 'Fuel', 1, ['Fuel']), 'red', 'yellow', 3)
        expect(costOf(inSlot)).toBe(Math.min(2, slotKeys(ResourceSlot.citySlot('yellow', 0))))
      })

      it('stays on it under the older rules', () => {
        expect(gift(kept(PIRATE_HOARD, HOARD, 'Fuel', 1), 'Fuel')).toBeDefined()
        expect(gift({ ...kept(PIRATE_HOARD, HOARD, 'Fuel', 1), rulesVersion: GIVES_FROM_CARDS_FROM - 1 }, 'Fuel')).toBeUndefined()
      })
    })

    it('never gives what is in the Imperial Trust', () => {
      let state = holding(table(), 'red', [])
      state = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Relic').at(-1)!, TRUST) }
      expect(itemsFrom(state, 'red', 'blue').some((i) => i.kind === 'resource')).toBe(false)
    })
  })

  describe('Invite to Empire', () => {
    it('is the First Regent\'s to give, to an outlaw', () => {
      const state = outlawed(table(), 'blue')
      expect(itemsFrom(state, 'red', 'blue').some((i) => i.kind === 'invite')).toBe(true)
      // Not to a regent, and not by a regent who is not the First.
      expect(itemsFrom(state, 'red', 'yellow').some((i) => i.kind === 'invite')).toBe(false)
      expect(itemsFrom(state, 'yellow', 'blue').some((i) => i.kind === 'invite')).toBe(false)

      const done = choose(
        choose(choose(dealing(state, 'blue', 'red'), 'red invites blue into the Empire'), 'Offer the deal to red'),
        'Accept the deal',
      )
      expect(isRegent(done.state, 'blue')).toBe(true)
      expect(campaignState(done.state).firstRegent).toBe('red')
    })

    it('once in a deal it is not offered again', () => {
      const draft = choose(dealing(outlawed(table(), 'blue'), 'blue', 'red'), 'red invites blue into the Empire')
      expect(labels(draft)).not.toContain('red invites blue into the Empire')
    })
  })
})

// --- the Negotiations ------------------------------------------------------------------------

describe('the Negotiations', () => {
  it('the floor starts with the caller: a deal with any one rival, a pass, or nothing more to offer', () => {
    const floor = negotiating(table(), 'blue')
    expect(summitOf(floor)?.stage).toBe('negotiations')
    expect(floor.state.log.at(-1)).toBe('The Summit: Negotiations')
    expect(askedOf(floor)).toBe('blue')
    expect(prompt(floor)).toBe('The Summit: you have the floor')
    expect(labels(floor)).toEqual(['Offer red a deal', 'Offer yellow a deal', 'Offer white a deal', 'Pass', "I'm done"])
  })

  it('the Summit ends when every player has passed in a row, from wherever the floor was', () => {
    for (const players of [2, 3, 4]) {
      let r = negotiating(table(players), 'yellow')
      const order = [...SEATS.slice(1, players), 'red']
      for (const f of order) {
        expect(askedOf(r)).toBe(f)
        expect(summitOf(r)).toBeDefined()
        r = choose(r, 'Pass')
      }
      expect(stopped(r)).toBe(true)
      expect(summitOf(r)).toBeUndefined()
      expect(r.state.log.at(-1)).toBe('The Summit ended')
    }
  })

  it('a deal on the table is drawn up from what either player could do for the other', () => {
    const draft = dealing(table(), 'yellow', 'blue')
    expect(askedOf(draft)).toBe('yellow')
    expect(prompt(draft)).toBe('The Summit: a deal with blue')
    expect(summitOf(draft)?.deal).toEqual({ by: 'yellow', with: ['blue'], items: [] })
    const adds = asked(draft).filter((a) => a.type === 'campaign/summit-add')
    const items = adds.map((a) => a['item'] as SummitItem)
    // Both directions, and nobody else's pieces.
    expect(items.some((i) => i.from === 'yellow' && i.to === 'blue')).toBe(true)
    expect(items.some((i) => i.from === 'blue' && i.to === 'yellow')).toBe(true)
    expect(items.every((i) => ['yellow', 'blue'].includes(i.from) && ['yellow', 'blue'].includes(i.to))).toBe(true)
    // An empty deal cannot be offered, only given up.
    expect(labels(draft).slice(-1)).toEqual(['Offer nothing'])
    expect(labels(draft)).not.toContain('Offer the deal to blue')
  })

  it('any one action can be taken back, and giving the deal up keeps the floor without passing', () => {
    const empty = dealing(table(), 'yellow', 'blue')
    const one = choose(empty, 'yellow promises blue a Favor')
    expect(summitOf(one)?.deal?.items).toEqual([{ kind: 'promise', from: 'yellow', to: 'blue' }])
    expect(labels(one).slice(-3)).toEqual([
      'Take back: yellow promises blue a Favor',
      'Offer the deal to blue',
      'Offer nothing',
    ])
    const two = choose(one, 'blue promises yellow a Favor')
    // The first as well as the last, each by its place in the deal.
    expect(asked(two).filter((a) => a.type === 'campaign/summit-unadd').map((a) => [a['index'], a['label']])).toEqual([
      [0, 'Take back: yellow promises blue a Favor'],
      [1, 'Take back: blue promises yellow a Favor'],
    ])
    const back = choose(two, 'Take back: yellow promises blue a Favor')
    expect(summitOf(back)?.deal?.items).toEqual([{ kind: 'promise', from: 'blue', to: 'yellow' }])

    const dropped = choose(back, 'Offer nothing')
    expect(summitOf(dropped)?.deal).toBeUndefined()
    expect(summitOf(dropped)?.quiet).toBe(0)
    expect(askedOf(dropped)).toBe('yellow')
    expect(prompt(dropped)).toBe('The Summit: you have the floor')
    // Nothing was promised.
    expect(favors(dropped.state, 'blue', 'yellow')).toBe(0)
    expect(favors(dropped.state, 'yellow', 'blue')).toBe(0)
  })

  it('an action a later one depends on stays in the deal until the later one is out', () => {
    // Blue holds no Favor of yellow's to return until yellow has promised one.
    const promised = choose(dealing(table(), 'yellow', 'blue'), 'yellow promises blue a Favor')
    const both = choose(promised, 'blue returns a Favor to yellow')
    const takes = (r: RuleResult): string[] => labels(r).filter((l) => l.startsWith('Take back'))
    expect(takes(both)).toEqual(['Take back: blue returns a Favor to yellow'])

    const unadd = (index: unknown, faction: FactionId = 'yellow'): Action => ({
      type: 'campaign/summit-unadd',
      faction,
      index,
      then: STOP,
    })
    expect(() => advance(both.state, unadd(0), registry)).toThrow(/cannot lose action 0/)
    // Nor an action that is not in the deal, nor any action by the rival.
    for (const index of [2, -1, 0.5, '1', undefined]) {
      expect(() => advance(both.state, unadd(index), registry), String(index)).toThrow(/cannot lose action/)
    }
    expect(() => advance(both.state, unadd(1, 'blue'), registry)).toThrow(/not blue's to draw up/)

    // What is left is checked as it would be carried out, each action after the ones before it:
    // with a second promise in the deal, the return or that promise may go and the first may not.
    const three = choose(both, 'yellow promises blue a Favor')
    expect(asked(three).filter((a) => a.type === 'campaign/summit-unadd').map((a) => a['index'])).toEqual([1, 2])

    const back = choose(both, 'Take back: blue returns a Favor to yellow')
    expect(summitOf(back)?.deal?.items).toEqual([{ kind: 'promise', from: 'yellow', to: 'blue' }])
    expect(takes(back)).toEqual(['Take back: yellow promises blue a Favor'])
  })

  it('an offered deal is the rival\'s to accept or refuse, whole', () => {
    const draft = choose(choose(dealing(table(), 'yellow', 'blue'), 'yellow promises blue a Favor'), 'blue promises yellow a Favor')
    const offered = choose(draft, 'Offer the deal to blue')
    expect(askedOf(offered)).toBe('blue')
    expect(prompt(offered)).toBe('The Summit: yellow offers you a deal')
    expect(labels(offered)).toEqual(['Accept the deal', 'Refuse it'])
    expect(summitOf(offered)?.deal?.waiting).toEqual(['blue'])
    expect(offered.state.log.slice(-3)).toEqual([
      'yellow offered blue a deal:',
      '  yellow promises blue a Favor',
      '  blue promises yellow a Favor',
    ])
    // Nothing has changed hands yet.
    expect(favors(offered.state, 'blue', 'yellow')).toBe(0)

    const refused = choose(offered, 'Refuse it')
    expect(refused.state.log.at(-1)).toBe("blue refused yellow's deal")
    expect(favors(refused.state, 'blue', 'yellow')).toBe(0)
    expect(favors(refused.state, 'yellow', 'blue')).toBe(0)
    expect(summitOf(refused)?.deal).toBeUndefined()
    // The floor moves on from the one who offered, not from the one who answered.
    expect(askedOf(refused)).toBe('blue')

    const accepted = choose(offered, 'Accept the deal')
    expect(accepted.state.log.at(-1)).toBe("blue accepted yellow's deal")
    expect(favors(accepted.state, 'blue', 'yellow')).toBe(1)
    expect(favors(accepted.state, 'yellow', 'blue')).toBe(1)
    expect(askedOf(accepted)).toBe('blue')
    expect(prompt(accepted)).toBe('The Summit: you have the floor')
  })

  it('a deal offered starts the count of passes again, accepted or refused', () => {
    // Three players. Yellow and blue pass, red offers: it then takes three more passes to end.
    for (const answer of ['Accept the deal', 'Refuse it']) {
      let r = negotiating(table(3), 'yellow')
      r = choose(choose(r, 'Pass'), 'Pass')
      expect(askedOf(r)).toBe('red')
      expect(summitOf(r)?.quiet).toBe(2)
      r = choose(choose(choose(choose(r, 'Offer yellow a deal'), 'red promises yellow a Favor'), 'Offer the deal to yellow'), answer)
      expect(summitOf(r)?.quiet).toBe(0)
      expect(askedOf(r)).toBe('yellow')
      r = choose(choose(r, 'Pass'), 'Pass')
      expect(stopped(r)).toBe(false)
      r = choose(r, 'Pass')
      expect(stopped(r)).toBe(true)
    }
  })

  it('the rulebook\'s example: an agent\'s place for two ships, all at once', () => {
    // Mikah (yellow) wants Dane (blue) to replace an agent of his with hers on Construction
    // Union. Dane wants Mikah to replace two of her ships with his (p17).
    const base = table()
    const slot = slotOfCard(base, 'bc05')
    const state = take(base, 'blue', 'Agent', Location.court(slot), 1)
    const [s] = systemsOf(state, 'yellow', 'Ship')
    let r = dealing(state, 'yellow', 'blue')
    r = choose(r, "blue gives yellow its agent's place on Construction Union")
    r = choose(r, `yellow cedes a ship in ${s} to blue`)
    r = choose(r, `yellow cedes a ship in ${s} to blue`)
    const done = choose(choose(r, 'Offer the deal to blue'), 'Accept the deal')
    expect(agentsOn(done.state, slot, 'blue')).toBe(0)
    expect(agentsOn(done.state, slot, 'yellow')).toBe(1)
    expect(onMap(done.state, 'yellow', 'Ship', s!)).toHaveLength(1)
    expect(onMap(done.state, 'blue', 'Ship', s!)).toHaveLength(onMap(state, 'blue', 'Ship', s!).length + 2)
    // "All these pieces come from and return to their supplies."
    expect(supply(done.state, 'yellow', 'Ship')).toBe(supply(state, 'yellow', 'Ship') + 2)
    expect(supply(done.state, 'blue', 'Ship')).toBe(supply(state, 'blue', 'Ship') - 2)
    expect(supply(done.state, 'blue', 'Agent')).toBe(supply(state, 'blue', 'Agent') + 1)
    expect(supply(done.state, 'yellow', 'Agent')).toBe(supply(state, 'yellow', 'Agent') - 1)
  })

  it('what may be added is what could be done once the deal so far has been, a supply one piece short at most', () => {
    // Blue has one ship in supply: it can take two of yellow's places on the map, the second owed
    // until a ship of its own comes home in the same deal, and no third.
    let state = table()
    state = take(state, 'blue', 'Ship', Location.scrap(), supply(state, 'blue', 'Ship') - 1)
    const [bs] = systemsOf(state, 'blue', 'Ship')
    const one = choose(dealing(state, 'yellow', 'blue'), /^yellow cedes a ship in /)
    expect(labels(one)).toContain('Offer the deal to blue')
    const two = choose(one, /^yellow cedes a ship in /)
    expect(labels(two).some((l) => /^yellow cedes a ship/.test(l))).toBe(false)
    expect(labels(two)).not.toContain('Offer the deal to blue')
    expect(prompt(two)).toBe("The Summit: a deal with blue. It can be offered once one of blue's ships is back in supply")
    const swapped = choose(two, `blue cedes a ship in ${bs} to yellow`)
    expect(labels(swapped)).toContain('Offer the deal to blue')
    expect(prompt(swapped)).toBe('The Summit: a deal with blue')
    expect(labels(swapped).some((l) => /^yellow cedes a ship/.test(l))).toBe(true)
  })

  describe('with a supply short of a piece', () => {
    /** Every piece of a kind both players have in supply, out of it. */
    const emptied = (state: GameState, piece: string, ...factions: FactionId[]): GameState =>
      factions.reduce((s, f) => take(s, f, piece, Location.scrap(), supply(s, f, piece)), state)
    const row = (state: GameState): number[] =>
      courtSlots(state.factions.length).filter((n) => contentsOf(state.courtCards, CourtPile.slot(n)).length > 0)

    it('two players with no agents in supply swap places on two cards, at once', () => {
      const base = table()
      const [a, b] = row(base)
      let state = take(take(base, 'yellow', 'Agent', Location.court(a!)), 'blue', 'Agent', Location.court(b!))
      state = emptied(state, 'Agent', 'yellow', 'blue')
      const draft = dealing(state, 'yellow', 'blue')
      const one = choose(draft, /^yellow gives blue its agent's place on /)
      expect(labels(one)).not.toContain('Offer the deal to blue')
      expect(prompt(one)).toBe("The Summit: a deal with blue. It can be offered once one of blue's agents is back in supply")
      const both = choose(one, /^blue gives yellow its agent's place on /)
      expect(prompt(both)).toBe('The Summit: a deal with blue')
      const done = choose(choose(both, 'Offer the deal to blue'), 'Accept the deal')
      expect(agentsOn(done.state, a!, 'yellow')).toBe(0)
      expect(agentsOn(done.state, a!, 'blue')).toBe(1)
      expect(agentsOn(done.state, b!, 'blue')).toBe(0)
      expect(agentsOn(done.state, b!, 'yellow')).toBe(1)
      expect(supply(done.state, 'yellow', 'Agent')).toBe(0)
      expect(supply(done.state, 'blue', 'Agent')).toBe(0)
    })

    it('two players with no ships in supply swap a damaged ship for a fresh one, each placed as it was', () => {
      let state = emptied(table(), 'Ship', 'yellow', 'blue')
      const [ys] = systemsOf(state, 'yellow', 'Ship')
      const [bs] = systemsOf(state, 'blue', 'Ship')
      const hurt = onMap(state, 'yellow', 'Ship', ys!)[0]!
      state = { ...state, damaged: [...state.damaged, hurt] }
      const blueThere = onMap(state, 'blue', 'Ship', ys!).length
      const yellowThere = onMap(state, 'yellow', 'Ship', bs!).length
      const draft = dealing(state, 'yellow', 'blue')
      const both = choose(choose(draft, `yellow cedes a damaged ship in ${ys} to blue`), `blue cedes a ship in ${bs} to yellow`)
      const done = choose(choose(both, 'Offer the deal to blue'), 'Accept the deal')
      const arrived = onMap(done.state, 'blue', 'Ship', ys!)
      expect(arrived).toHaveLength(blueThere + 1)
      expect(arrived.filter((id) => done.state.damaged.includes(id))).toHaveLength(1)
      const back = onMap(done.state, 'yellow', 'Ship', bs!)
      expect(back).toHaveLength(yellowThere + 1)
      expect(back.filter((id) => done.state.damaged.includes(id))).toHaveLength(0)
      expect(done.state.damaged).not.toContain(hurt)
      expect(supply(done.state, 'yellow', 'Ship')).toBe(0)
      expect(supply(done.state, 'blue', 'Ship')).toBe(0)
    })

    it('a deal that still owes a piece cannot be offered, and taking back what paid it owes it again', () => {
      const base = table()
      const [a, b] = row(base)
      let state = take(take(base, 'yellow', 'Agent', Location.court(a!)), 'blue', 'Agent', Location.court(b!))
      state = emptied(state, 'Agent', 'yellow', 'blue')
      const one = choose(dealing(state, 'yellow', 'blue'), /^yellow gives blue its agent's place on /)
      expect(() => advance(one.state, { type: 'campaign/summit-propose', faction: 'yellow', then: STOP }, registry)).toThrow(
        /cannot be carried out as it stands/,
      )
      // A second action on the same short supply is not offered.
      expect(labels(one).some((l) => /^yellow promises blue/.test(l))).toBe(true)
      expect(labels(one).filter((l) => /^yellow gives blue its agent's place/.test(l))).toEqual([])
      const both = choose(one, /^blue gives yellow its agent's place on /)
      const back = choose(both, /^Take back: blue gives yellow/)
      expect(labels(back)).not.toContain('Offer the deal to blue')
      expect(summitOf(back)?.deal?.items).toHaveLength(1)
    })

    it('a forced action is still taken on its own: none needs a piece its supply lacks', () => {
      const ships = (state: GameState): boolean =>
        forcedFrom(state, 'red', 'yellow').some((f) => f.item.kind === 'cede' && f.item.piece === 'Ship')
      const state = owed(table(), 'red', 'yellow', 3)
      expect(ships(state)).toBe(true)
      expect(ships(emptied(state, 'Ship', 'red'))).toBe(false)
    })
  })

  describe('among three or more', () => {
    const swapping = (): { state: GameState; draft: RuleResult } => {
      // Each has the one thing the next wants, so no two of them could make the exchange.
      let state = holding(table(), 'yellow', ['Relic'])
      state = holding(holding(state, 'blue', ['Material']), 'white', ['Fuel'])
      return { state, draft: choose(dealing(state, 'yellow', 'blue'), 'Bring white into the deal') }
    }
    const roundTheTable = ['yellow gives blue Relic', 'blue gives white Material', 'white gives yellow Fuel']

    it('brings in any other player at the table, and leaves out one with no part in it', () => {
      const pair = dealing(table(), 'yellow', 'blue')
      const others = (r: RuleResult): string[] => labels(r).filter((l) => /^(Bring|Leave) /.test(l))
      expect(others(pair)).toEqual(['Bring white into the deal', 'Bring red into the deal'])

      const three = choose(pair, 'Bring white into the deal')
      expect(askedOf(three)).toBe('yellow')
      expect(prompt(three)).toBe('The Summit: a deal with blue and white')
      expect(summitOf(three)?.deal).toEqual({ by: 'yellow', with: ['blue', 'white'], items: [] })
      expect(others(three)).toEqual(['Bring red into the deal', 'Leave blue out of the deal', 'Leave white out of the deal'])
      const four = choose(three, 'Bring red into the deal')
      expect(prompt(four)).toBe('The Summit: a deal with blue, white and red')
      expect(others(four)).toEqual(['blue', 'white', 'red'].map((f) => `Leave ${f} out of the deal`))

      // Either may be left out, the first as well as one brought in, but not the last of them.
      const swapped = choose(three, 'Leave blue out of the deal')
      expect(summitOf(swapped)?.deal?.with).toEqual(['white'])
      expect(others(swapped)).toEqual(['Bring blue into the deal', 'Bring red into the deal'])
      // Nor one with an action of theirs in it.
      const part = choose(three, 'white promises blue a Favor')
      expect(others(part)).toEqual(['Bring red into the deal'])
      expect(others(choose(three, 'yellow promises blue a Favor'))).toEqual([
        'Bring red into the deal',
        'Leave white out of the deal',
      ])
    })

    it('has nobody to bring in with two players, or once the deal is full', () => {
      expect(labels(dealing(table(2), 'yellow', 'red')).filter((l) => l.startsWith('Bring'))).toEqual([])
      let r = dealing(table(), 'yellow', 'blue')
      for (let i = 0; i < DEAL_LIMIT; i++) {
        expect(labels(r)).toContain('Bring white into the deal')
        r = choose(r, i % 2 === 0 ? 'yellow promises blue a Favor' : 'blue promises yellow a Favor')
      }
      expect(labels(r).filter((l) => l.startsWith('Bring'))).toEqual([])
    })

    it('is drawn up from what any of its players could do for another', () => {
      const pairs = (r: RuleResult): string[] => [
        ...new Set(
          asked(r)
            .filter((a) => a.type === 'campaign/summit-add')
            .map((a) => a['item'] as SummitItem)
            .map((i) => `${i.from}>${i.to}`),
        ),
      ]
      const three = choose(dealing(table(), 'yellow', 'blue'), 'Bring white into the deal')
      expect(pairs(three)).toEqual(['yellow>blue', 'yellow>white', 'blue>yellow', 'blue>white', 'white>yellow', 'white>blue'])
      expect(pairs(choose(three, 'Bring red into the deal'))).toHaveLength(12)
    })

    it('is each rival\'s to accept in turn order, and is carried out at once when all have', () => {
      const { state, draft } = swapping()
      const drawn = roundTheTable.reduce(choose, draft)
      const offered = choose(drawn, 'Offer the deal to blue and white')
      expect(offered.state.log.slice(-4)).toEqual([
        'yellow offered blue and white a deal:',
        ...roundTheTable.map((line) => `  ${line}`),
      ])
      expect([askedOf(offered), prompt(offered)]).toEqual(['blue', 'The Summit: yellow offers you and white a deal'])
      expect(summitOf(offered)?.deal?.waiting).toEqual(['blue', 'white'])

      const one = choose(offered, 'Accept the deal')
      expect([askedOf(one), prompt(one)]).toEqual(['white', 'The Summit: yellow offers you and blue a deal'])
      expect(labels(one)).toEqual(['Accept the deal', 'Refuse it'])
      expect(summitOf(one)?.deal?.waiting).toEqual(['white'])
      // Blue's yes moves nothing until white has given theirs.
      expect(one.state.resources).toEqual(state.resources)

      const done = choose(one, 'Accept the deal')
      expect(done.state.log.slice(-2)).toEqual(["blue accepted yellow's deal", "white accepted yellow's deal"])
      expect([held(done.state, 'yellow'), held(done.state, 'blue'), held(done.state, 'white')]).toEqual([
        ['Fuel'],
        ['Relic'],
        ['Material'],
      ])
      // The floor moves on from the player who offered it.
      expect(summitOf(done)?.deal).toBeUndefined()
      expect([askedOf(done), prompt(done)]).toEqual(['blue', 'The Summit: you have the floor'])
    })

    it('is over for all of them when one refuses', () => {
      const { state, draft } = swapping()
      const offered = choose(roundTheTable.reduce(choose, draft), 'Offer the deal to blue and white')
      for (const refused of [choose(offered, 'Refuse it'), choose(choose(offered, 'Accept the deal'), 'Refuse it')]) {
        expect(refused.state.resources).toEqual(state.resources)
        expect(summitOf(refused)).toMatchObject({ quiet: 0, deal: undefined })
        expect([askedOf(refused), prompt(refused)]).toEqual(['blue', 'The Summit: you have the floor'])
      }
    })

    it('asks only the rivals with a part in it, in turn order whatever order they were brought in', () => {
      const four = choose(choose(dealing(table(), 'yellow', 'red'), 'Bring white into the deal'), 'Bring blue into the deal')
      const without = choose(choose(four, 'red promises yellow a Favor'), 'blue promises red a Favor')
      const offered = choose(without, 'Offer the deal to blue and red')
      expect(summitOf(offered)?.deal?.waiting).toEqual(['blue', 'red'])
      // White, who has no part in it, is out of it once it is offered.
      expect([summitOf(without)?.deal?.with, summitOf(offered)?.deal?.with]).toEqual([['red', 'white', 'blue'], ['red', 'blue']])
      const done = choose(choose(offered, 'Accept the deal'), 'Accept the deal')
      expect([favors(done.state, 'yellow', 'red'), favors(done.state, 'red', 'blue')]).toEqual([1, 1])
      expect(done.state.log.some((l) => l.startsWith('white accepted'))).toBe(false)

      // It may hold actions between two rivals alone. Both must still accept.
      const between = choose(choose(four, 'blue promises red a Favor'), 'Offer the deal to blue and red')
      expect(summitOf(between)?.deal?.waiting).toEqual(['blue', 'red'])
    })

    it('three players with no agents in supply pass their places on three cards round, at once', () => {
      const base = table()
      const row = courtSlots(4).filter((n) => contentsOf(base.courtCards, CourtPile.slot(n)).length > 0)
      const at = { yellow: row[0]!, blue: row[1]!, white: row[2]! }
      let state = base
      for (const [f, slot] of Object.entries(at)) {
        state = take(state, f as FactionId, 'Agent', Location.court(slot))
        state = take(state, f as FactionId, 'Agent', Location.scrap(), supply(state, f as FactionId, 'Agent'))
      }
      let r = choose(dealing(state, 'yellow', 'blue'), 'Bring white into the deal')
      r = choose(r, /^yellow gives blue its agent's place on /)
      expect(prompt(r)).toBe("The Summit: a deal with blue and white. It can be offered once one of blue's agents is back in supply")
      r = choose(r, /^blue gives white its agent's place on /)
      expect(prompt(r)).toMatch(/once one of white's agents is back in supply$/)
      r = choose(r, /^white gives yellow its agent's place on /)
      r = choose(choose(choose(r, 'Offer the deal to blue and white'), 'Accept the deal'), 'Accept the deal')
      for (const [slot, now] of [[at.yellow, 'blue'], [at.blue, 'white'], [at.white, 'yellow']] as const) {
        expect(SEATS.filter((f) => agentsOn(r.state, slot, f) > 0)).toEqual([now])
      }
    })

    it('has each of its players make room for what they were given', () => {
      let state = holding(table(), 'yellow', ['Relic', 'Relic'])
      state = holding(state, 'blue', ['Fuel', 'Fuel', 'Fuel', 'Fuel'])
      state = holding(state, 'white', ['Material', 'Material', 'Material', 'Material'])
      let r = choose(dealing(state, 'yellow', 'blue'), 'Bring white into the deal')
      for (const label of ['yellow gives blue Relic', 'yellow gives white Relic', 'Offer the deal to blue and white']) r = choose(r, label)
      r = choose(choose(r, 'Accept the deal'), 'Accept the deal')
      for (const f of ['blue', 'white']) {
        expect(askedOf(r)).toBe(f)
        const discard = asked(r).find((a) => a.type === 'resources/arrange-discard')!
        r = advance(r.state, discard, registry)
        r = advance(r.state, asked(r).find((a) => a.type === 'resources/arrange-done')!, registry)
      }
      expect(prompt(r)).toBe('The Summit: you have the floor')
      expect([...held(r.state, 'blue'), ...held(r.state, 'white')]).toHaveLength(8)
    })

    it('refuses anyone who cannot be brought in or left out, and an answer out of turn', () => {
      const pair = dealing(table(3), 'yellow', 'blue')
      const act = (r: RuleResult, type: string, faction: FactionId, rival?: string) => () =>
        advance(r.state, { type: `campaign/summit-${type}`, faction, rival, then: STOP }, registry)
      // The player drawing it up, one already in it, and one not at the table.
      for (const rival of ['yellow', 'blue', 'white']) expect(act(pair, 'bring', 'yellow', rival)).toThrow(/cannot be brought into/)
      expect(act(pair, 'bring', 'blue', 'red')).toThrow(/not blue's to draw up/)
      // The only rival in it, one who is not, and one with a part in it.
      for (const rival of ['blue', 'red', 'yellow']) expect(act(pair, 'leave-out', 'yellow', rival)).toThrow(/cannot be left out/)
      const three = choose(choose(pair, 'Bring red into the deal'), 'blue promises red a Favor')
      expect(act(three, 'leave-out', 'yellow', 'red')).toThrow(/cannot be left out/)

      const offered = choose(three, 'Offer the deal to blue and red')
      expect(act(offered, 'accept', 'red')).toThrow(/not red's to answer/)
      expect(act(offered, 'consent', 'blue')).toThrow(/no deal is waiting for blue's consent/)
      const one = choose(offered, 'Accept the deal')
      expect(act(one, 'accept', 'blue')).toThrow(/not blue's to answer/)
      expect(act(one, 'bring', 'yellow', 'white')).toThrow(/already offered/)
    })
  })

  it(`holds at most ${DEAL_LIMIT} actions`, () => {
    let r = dealing(table(), 'yellow', 'blue')
    for (let i = 0; i < DEAL_LIMIT; i++) r = choose(r, i % 2 === 0 ? 'yellow promises blue a Favor' : 'blue promises yellow a Favor')
    expect(summitOf(r)?.deal?.items).toHaveLength(DEAL_LIMIT)
    // Nothing more to add, and nobody more to bring in: only taking back, offering and giving up.
    expect(asked(r).map((a) => a.type)).toEqual([
      ...Array.from({ length: DEAL_LIMIT }, () => 'campaign/summit-unadd'),
      'campaign/summit-propose',
      'campaign/summit-drop',
    ])
    const extra: SummitItem = { kind: 'promise', from: 'yellow', to: 'blue' }
    expect(() => advance(r.state, { type: 'campaign/summit-add', faction: 'yellow', item: extra, then: STOP }, registry)).toThrow(
      /cannot hold/,
    )
  })

  it('refuses what is out of turn or out of the deal', () => {
    const state = table()
    const draft = dealing(state, 'yellow', 'blue')
    const add = (faction: FactionId, item: SummitItem): Action => ({ type: 'campaign/summit-add', faction, item, then: STOP })
    // An action between other players, or one its player could not take.
    expect(() => advance(draft.state, add('yellow', { kind: 'promise', from: 'white', to: 'blue' }), registry)).toThrow(/cannot hold/)
    expect(() => advance(draft.state, add('yellow', { kind: 'invite', from: 'yellow', to: 'blue' }), registry)).toThrow(/cannot hold/)
    // The deal is yellow's to draw up, and nobody's to offer while it is empty.
    expect(() => advance(draft.state, add('blue', { kind: 'promise', from: 'blue', to: 'yellow' }), registry)).toThrow(/not blue's to draw up/)
    expect(() => advance(draft.state, { type: 'campaign/summit-propose', faction: 'yellow', then: STOP }, registry)).toThrow(/empty/)
    expect(() => advance(draft.state, { type: 'campaign/summit-accept', faction: 'blue', then: STOP }, registry)).toThrow(/has not been offered/)
    // A second deal cannot be opened over the first.
    expect(() => advance(draft.state, { type: 'campaign/summit-deal', faction: 'yellow', with: 'white', then: STOP }, registry)).toThrow(
      /already on the table/,
    )

    const offered = choose(choose(draft, 'yellow promises blue a Favor'), 'Offer the deal to blue')
    // Offered, it cannot be changed, and only the rival answers.
    expect(() => advance(offered.state, add('yellow', { kind: 'promise', from: 'yellow', to: 'blue' }), registry)).toThrow(/already offered/)
    expect(() => advance(offered.state, { type: 'campaign/summit-accept', faction: 'yellow', then: STOP }, registry)).toThrow(
      /not yellow's to answer/,
    )
    expect(() => advance(offered.state, { type: 'campaign/summit-refuse', faction: 'white', then: STOP }, registry)).toThrow(
      /not white's to answer/,
    )
    // Nobody deals with themself, or with a player who is not at the table.
    const floor = negotiating(table(3), 'yellow')
    expect(() => advance(floor.state, { type: 'campaign/summit-deal', faction: 'yellow', with: 'yellow', then: STOP }, registry)).toThrow(
      /cannot deal with/,
    )
    expect(() => advance(floor.state, { type: 'campaign/summit-deal', faction: 'yellow', with: 'white', then: STOP }, registry)).toThrow(
      /cannot deal with/,
    )
    // And the floor is not open before the Negotiations are.
    const order = called(state, 'yellow')
    expect(() => advance(order.state, { type: 'campaign/summit-floor', faction: 'yellow', then: STOP }, registry)).toThrow(
      /have not opened/,
    )
  })
})

// --- whole games -----------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

/** A player who answers at random, calls most Summits, and sees each one through. */
function summiteer(ask: { actions: readonly Action[] }, seed: number, i: number): Action {
  // Mixed, not a plain stride: a Summit's questions come round in a fixed cycle, and a stride
  // that divides it would give the same answer every time and never let the Summit end.
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const any = (list: readonly Action[]): Action => list[roll(list.length, 3)]!

  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return roll(4, 1) === 0 ? of('action/skip')[0]! : call

  const open = of('campaign/summit-negotiate')[0]
  if (open !== undefined) {
    const others = ask.actions.filter((a) => a !== open)
    return others.length > 0 && roll(3, 2) !== 0 ? any(others) : open
  }
  const forces = of('campaign/summit-force')
  if (forces.length > 0) return roll(4, 4) === 0 ? of('action/skip')[0]! : any(forces)

  const pass = of('campaign/summit-pass')[0]
  if (pass !== undefined) return roll(3, 5) === 0 ? any(of('campaign/summit-deal')) : pass

  const drop = of('campaign/summit-drop')[0]
  if (drop !== undefined) {
    const adds = of('campaign/summit-add')
    const bring = of('campaign/summit-bring')
    const propose = of('campaign/summit-propose')[0]
    if (bring.length > 0 && roll(4, 9) === 0) return any(bring)
    const sized = ask.actions.filter((a) => a.type === 'campaign/summit-unadd').length > 0
    if (adds.length > 0 && (!sized || roll(3, 6) !== 0)) return any(adds)
    return propose ?? drop
  }
  const accept = of('campaign/summit-accept')[0]
  if (accept !== undefined) return roll(3, 7) === 0 ? of('campaign/summit-refuse')[0]! : accept

  const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
  const pool = roll(5, 8) !== 0 && real.length > 0 ? real : ask.actions
  // Lean on the Event cards, which are what a Summit is called after.
  return of('campaign/mirror')[0] ?? pool[(seed * 7 + i * 13) % pool.length]!
}

// --- who is done -----------------------------------------------------------------------------

describe('a player with nothing more to offer', () => {
  /** `f`'s answer to what they are asked, first or alongside another player. */
  const say = (r: RuleResult, f: FactionId, label: string | RegExp): RuleResult => {
    const offers = asksOf(r.continue).find((a) => a.faction === f)?.actions ?? []
    const pick = offers.find((a) => (typeof label === 'string' ? a['label'] === label : label.test(String(a['label']))))
    if (pick === undefined) throw new Error(`${f} is not offered "${String(label)}"`)
    return applyExternal(r, pick, registry)
  }
  const everyone = (r: RuleResult): FactionId[] => asksOf(r.continue).map((a) => a.faction)
  /** Yellow's Summit, and yellow's deal with `rival` offered: a Favor promised. */
  const offer = (r: RuleResult, by: FactionId, rival: FactionId): RuleResult =>
    say(say(say(r, by, `Offer ${rival} a deal`), by, `${by} promises ${rival} a Favor`), by, `Offer the deal to ${rival}`)

  it('may say so as the Negotiations open, and with nobody left the Summit ends with the floor', () => {
    const open = negotiating(table(), 'yellow')
    // In the order the floor would find them.
    expect(everyone(open)).toEqual(['yellow', 'blue', 'white', 'red'])
    for (const ask of asksOf(open.continue).slice(1)) {
      expect(ask.actions.map((a) => a['label'])).toEqual(["I'm done", 'Stay in'])
      expect(ask.prompt).toBe('The Summit: anything to offer?')
    }
    const first = asksOf(open.continue)[0]!.actions
    let r = say(open, 'red', "I'm done")
    expect(r.state.log.at(-1)).toBe('red is done with the Summit')
    expect(everyone(r)).toEqual(['yellow', 'blue', 'white'])
    // Yellow is asked exactly what they were.
    expect(asked(r)).toEqual(first)
    r = say(say(r, 'blue', "I'm done"), 'white', "I'm done")
    expect(everyone(r)).toEqual(['yellow'])
    r = say(r, 'yellow', 'Pass')
    expect(stopped(r)).toBe(true)
    expect(r.state.log.at(-1)).toBe('The Summit ended')
  })

  it('is passed over by the floor, and the rest must still pass in a row', () => {
    let r = say(negotiating(table(), 'yellow'), 'white', "I'm done")
    r = say(say(r, 'blue', 'Stay in'), 'red', 'Stay in')
    expect(everyone(r)).toEqual(['yellow'])
    r = say(r, 'yellow', 'Pass')
    expect(everyone(r)).toEqual(['blue'])
    r = say(r, 'blue', 'Pass')
    expect(everyone(r)).toEqual(['red'])
    expect(summitOf(r)?.quiet).toBe(3)
    // Red's deal starts the count again, and white is passed over each time round.
    r = say(offer(r, 'red', 'yellow'), 'yellow', 'Refuse it')
    expect(everyone(r)).toEqual(['yellow'])
    for (const f of ['yellow', 'blue', 'red'] as const) r = say(r, f, 'Pass')
    expect(stopped(r)).toBe(true)
  })

  it('may say so at their own floor, which passes it', () => {
    for (const players of [2, 3, 4]) {
      let r = negotiating(table(players), 'yellow')
      const order = [...SEATS.slice(1, players), 'red' as const]
      for (const f of order) {
        expect(askedOf(r)).toBe(f)
        r = choose(r, "I'm done")
      }
      expect(stopped(r)).toBe(true)
      expect(summitOf(r)).toBeUndefined()
    }
  })

  it('leaves the floor with the one player who is not done, until they pass', () => {
    let r = negotiating(table(3), 'yellow')
    r = say(say(r, 'blue', "I'm done"), 'red', "I'm done")
    for (const rival of ['blue', 'red'] as const) {
      r = say(offer(r, 'yellow', rival), rival, 'Refuse it')
      expect(everyone(r)).toEqual(['yellow'])
      expect(prompt(r)).toBe('The Summit: you have the floor')
    }
    expect(stopped(say(r, 'yellow', 'Pass'))).toBe(true)
  })

  it('still answers what is put to them, and with a refusal may come back in', () => {
    const done = say(negotiating(table(), 'yellow'), 'blue', "I'm done")
    const put = offer(done, 'yellow', 'blue')
    expect(labels(put)).toEqual(['Accept the deal', 'Refuse it', 'Refuse it and rejoin'])
    expect(favors(say(put, 'blue', 'Accept the deal').state, 'blue', 'yellow')).toBe(1)

    // Refused and no more, blue is still passed over.
    const out = say(put, 'blue', 'Refuse it')
    expect(askedOf(out)).toBe('white')
    expect(summitOf(out)).toMatchObject({ done: ['blue'], quiet: 1 })
    const back = say(put, 'blue', 'Refuse it and rejoin')
    expect(back.state.log.slice(-2)).toEqual(["blue refused yellow's deal", 'blue is back in the Summit'])
    expect(askedOf(back)).toBe('blue')
    expect(labels(back)).toContain('Offer yellow a deal')

    // One who is not done has nothing to come back to.
    expect(labels(offer(negotiating(table(), 'yellow'), 'yellow', 'blue'))).toEqual(['Accept the deal', 'Refuse it'])
  })

  it('may say so whatever else is being asked, which goes on as it was', () => {
    const open = negotiating(table(), 'yellow')
    const drafting = say(say(open, 'yellow', 'Offer blue a deal'), 'yellow', 'yellow promises blue a Favor')
    const answering = say(drafting, 'yellow', 'Offer the deal to blue')
    for (const r of [open, drafting, answering]) {
      const { also: _, ...before } = asksOf(r.continue)[0]!
      const next = say(say(r, 'red', "I'm done"), 'white', 'Stay in')
      const { also = [], ...after } = asksOf(next.continue)[0]!
      expect(after).toEqual(before)
      // Blue, who is yet to have the floor, is asked that as well once the deal is not theirs to answer.
      expect(also.map((a) => a.faction)).toEqual(r === answering ? [] : ['blue'])
      expect(summitOf(next)?.deal).toEqual(summitOf(r)?.deal)
    }
  })

  it('refuses one who is not asked', () => {
    const then = STOP
    const open = negotiating(table(), 'yellow')
    const done = (f: FactionId): Action => ({ type: 'campaign/summit-done', faction: f, then })
    const stay = (f: FactionId): Action => ({ type: 'campaign/summit-stay', faction: f, then })
    const waiting = say(open, 'blue', 'Stay in')
    expect(() => advance(waiting.state, done('blue'), registry)).toThrow('blue is not asked whether they are done')
    expect(() => advance(waiting.state, stay('blue'), registry)).toThrow('blue is not asked whether they stay in')
    expect(() => advance(open.state, stay('yellow'), registry)).toThrow('yellow is not asked whether they stay in')
    const drafting = say(open, 'yellow', 'Offer blue a deal')
    expect(() => advance(drafting.state, done('yellow'), registry)).toThrow('yellow is not asked whether they are done')
    expect(() => advance(called(table()).state, done('blue'), registry)).toThrow('the Negotiations have not opened')
  })

  it('ends every Summit whoever answers first, and the same answers give the same game', () => {
    const seen = { done: 0, early: 0, stayed: 0, rejoined: 0, dealt: 0 }
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 60; seed++) {
        let x = seed * 7919 + players
        const random = (n: number): number => {
          x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff
          return (x >> 8) % n
        }
        const start = negotiating(table(players), SEATS[seed % players]!)
        let r = start
        const answers: Action[] = []
        for (let i = 0; i < 600 && !stopped(r); i++) {
          const asks = asksOf(r.continue)
          const { done = [] } = summitOf(r)!
          const ask = asks[random(asks.length)]!
          // Nobody who is done has the floor, and nobody is asked two things.
          if (asks[0]!.prompt === 'The Summit: you have the floor') expect(done).not.toContain(asks[0]!.faction)
          expect(new Set(asks.map((a) => a.faction)).size).toBe(asks.length)
          for (const a of asks.slice(1)) expect(done).not.toContain(a.faction)
          const wanted = ask.actions.filter((a) => !['campaign/summit-pass', 'campaign/summit-drop'].includes(a.type))
          const offers = ask.actions.find((a) => a.type === 'campaign/summit-propose')
          const from = random(3) > 0 && wanted.length > 0 ? wanted : ask.actions
          const action = offers !== undefined && random(2) === 0 ? offers : from[random(from.length)]!
          if (action.type === 'campaign/summit-done') seen[ask === asks[0] ? 'done' : 'early'] += 1
          if (action.type === 'campaign/summit-stay') seen.stayed += 1
          if (action['rejoin'] === true) seen.rejoined += 1
          if (action.type === 'campaign/summit-accept') seen.dealt += 1
          answers.push(action)
          r = applyExternal(r, action, registry)
        }
        expect(stopped(r), `${players}p seed ${seed}`).toBe(true)
        const again = answers.reduce((next, a) => applyExternal(next, a, registry), start)
        expect(again.state.log).toEqual(r.state.log)
      }
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(10)
  })
})

describe('whole games with Summits in them', () => {
  it('the pieces add up after every answer, a Summit always ends, and every save replays', () => {
    const seen = { called: 0, ended: 0, forced: 0, offered: 0, grouped: 0, taken: 0, refused: 0, left: 0, revived: 0, petitioned: 0 }
    const dealt = new Set<string>()

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 10; seed++) {
        const o = options(players, seed)
        let r = afterSetup(seed, players)
        const census = (state: GameState): string =>
          [...state.figures.at.keys()].sort().join(',') + '|' + [...state.resources.at.keys()].sort().join(',')
        const all = census(r.state)

        for (let i = 0; i < 9000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          r = applyExternal(r, summiteer(ask, seed, i), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's

          // Every piece and every token is somewhere, and only once.
          expect(census(r.state)).toBe(all)
          const campaign = campaignState(r.state)
          // A Favor is always another player's agent.
          for (const f of r.state.factions) {
            for (const id of favorsOf(r.state, f)) {
              expect(parseFigureId(id).piece).toBe('Agent')
              expect(parseFigureId(id).color).not.toBe(f)
            }
          }
          // The tile is held by a regent, or by nobody when there are none. (It is in nobody's
          // hands for the one question in which a departing First Regent chooses its heir.)
          const choosingHeir = r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type === 'campaign/first-regent')
          if (!choosingHeir) {
            expect(campaign.firstRegent === undefined).toBe(campaign.regents.length === 0)
            if (campaign.firstRegent !== undefined) expect(campaign.regents).toContain(campaign.firstRegent)
          }
          expect(new Set(campaign.regents).size).toBe(campaign.regents.length)
          // A deal on the table can be drawn up action by action, and one offered owes nothing.
          const deal = campaign.summit?.deal
          if (deal !== undefined) {
            expect(deal.items.length).toBeLessThanOrEqual(DEAL_LIMIT)
            const reached = holds(r.state, deal.items)
            expect(reached).toBeDefined()
            if (deal.waiting !== undefined) expect(reached!.owed).toEqual([])
          }
        }

        // The game got to its end, so no Summit held it for good, and none is left open.
        expect(actOneOver(r), `${players}p seed ${seed}`).toBe(true)
        expect(campaignState(r.state).summit).toBeUndefined()

        let open = false
        let offering = false
        // How many of the rivals in the deal on the table have yet to accept it.
        let answering = 0
        for (const line of r.state.log) {
          if (line.endsWith('called a Summit')) {
            expect(open).toBe(false)
            open = true
            seen.called += 1
          }
          if (line === 'The Summit ended') {
            expect(open).toBe(true)
            open = false
            seen.ended += 1
          }
          if (/ returned \d+ Favors? to /.test(line)) seen.forced += 1
          const rivals = / offered (.+) a deal:$/.exec(line)?.[1]
          if (rivals !== undefined) {
            expect([open, answering]).toEqual([true, 0])
            offering = true
            seen.offered += 1
            answering = rivals.split(/, | and /).length
            if (answering > 1) seen.grouped += 1
          } else if (offering && line.startsWith('  ')) {
            const kind = / cedes a /.test(line)
              ? 'cede'
              : / agent's place on /.test(line)
                ? 'delegate'
                : / promises /.test(line)
                  ? 'promise'
                  : / Favor/.test(line)
                    ? 'favor'
                    : / captive/.test(line)
                      ? 'captive'
                      : / trophy/.test(line)
                        ? 'trophy'
                        : / invites /.test(line)
                          ? 'invite'
                          : 'resource'
            dealt.add(kind)
          } else {
            offering = false
          }
          if (/ accepted \w+'s deal$/.test(line)) {
            answering -= 1
            if (answering === 0) seen.taken += 1
          }
          if (/ refused \w+'s deal$/.test(line)) {
            answering = 0
            seen.refused += 1
          }
          if (line.endsWith('petitioned the Council: the Imperial Council is in session')) seen.petitioned += 1
          if (line.endsWith('revived the Empire')) seen.revived += 1
          if (line.endsWith('became an Outlaw')) seen.left += 1
        }
        expect(open).toBe(false)

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
      }
    }

    expect(seen.called).toBeGreaterThan(40)
    expect(seen.ended).toBe(seen.called)
    expect(seen.offered).toBe(seen.taken + seen.refused)
    expect(seen.taken).toBeGreaterThan(40)
    expect(seen.grouped).toBeGreaterThan(20)
    expect(seen.refused).toBeGreaterThan(10)
    expect(seen.forced).toBeGreaterThan(5)
    expect(seen.left).toBeGreaterThan(5)
    expect(seen.petitioned).toBeGreaterThan(0)
    expect(seen.revived).toBeGreaterThan(0)
    // Every Negotiation action there is turns up in a deal somewhere.
    expect([...dealt].sort()).toEqual(['captive', 'cede', 'delegate', 'favor', 'invite', 'promise', 'resource', 'trophy'])
  }, 240_000)
})
