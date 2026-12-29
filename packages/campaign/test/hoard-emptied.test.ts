/**
 * Both sides of the Pirate's Act II Resolution card, applied from version 60 (`pirate.ts`), and the
 * three Court cards they bring: Pirate Smugglers, Call to Action and Silver-Tongues. The Pirate in
 * Act II is in `pirate.test.ts`, and kept for Act III in `haven.test.ts`.
 */

import {
  CALL_TO_ACTION,
  CardLocation,
  CourtPile,
  Location,
  PIRATE_FLEET,
  PIRATE_HOARD,
  PIRATE_SMUGGLERS,
  ResourceSlot,
  SILVER_TONGUES,
  UNHANDLED,
  VoxTrigger,
  advance,
  applyExternal,
  canTake,
  contentsOf,
  countResource,
  courtCard,
  gain,
  hasGuild,
  isResourceToken,
  move,
  moveAll,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  rules,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  HOARD,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  hoardTokens,
  resolutionOf,
  smuggles,
  withCampaignState,
} from '../src/index.js'
import { gainFlagship } from '../src/flagship.js'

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
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const holding = (state: GameState, f: FactionId, card: string): GameState => {
  const { courtCards } = state
  const at = CourtPile.secured(f)
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, at) : place(courtCards, [card], at) }
}
const given = (state: GameState, f: FactionId, ...types: Resource[]): GameState => {
  let { resources } = state
  for (const type of types) resources = gain(resources, slotsOf(state, f), type).tracker
  return { ...state, resources }
}
const slotted = (state: GameState, f: FactionId, type: Resource): number => countResource(state.resources, slotsOf(state, f), type)
const inDeck = (state: GameState, card: string): boolean => contentsOf(state.courtCards, CourtPile.deck()).includes(card)
const shipsAt = (state: GameState, s: SystemId, f: FactionId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === f && parseFigureId(id).piece === 'Ship').length

const PORT: SystemId = '5-Hex'

/** The table with yellow the Pirate, `on` on their Hoard, in `act`. */
function table(on: readonly Resource[], act: 2 | 3 = 2): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })
  let r: RuleResult = startGame(recordRulesVersion(options), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  const bare = cleared(r.state)
  let { resources } = bare
  for (const type of on) resources = move(resources, supplyOf(resources, type).at(-1)!, HOARD)
  return withCampaignState(
    {
      ...bare,
      resources,
      act,
      chapter: act === 2 ? 3 : 2,
      declared: [],
      lores: { yellow: [PIRATE_HOARD] },
      outraged: {},
      power: Object.fromEntries(SEATS.map((f) => [f, 0])),
      initiativeOrder: ['blue', 'yellow', 'white', 'red'],
      current: 'blue',
      ruleChain: [...r.state.ruleChain, 'test-terminal'],
    },
    {
      fates: { red: 'steward', yellow: 'pirate', blue: 'hegemon', white: 'pathfinder' },
      objectives: {},
      regents: [],
      firstRegent: undefined,
      laws: [],
      edicts: [],
    },
  )
}

/** The end of Act II, with the Flagship at `PORT` and the marker at `left`. */
function end(left: number, on: readonly Resource[], also = (s: GameState): GameState => s): GameState {
  const ask = gainFlagship(put(holding(table(on), 'yellow', PIRATE_FLEET), 'yellow', 'Ship', PORT), 'yellow', { hull: 'City' }, STOP)
  const here = actions(ask).find((a) => a['system'] === PORT)
  const flying = here === undefined ? ask.state : applyExternal(ask, here, registry).state
  return also(withCampaignState(flying, { objectives: { yellow: left } }))
}
const resolve = (state: GameState): RuleResult => run(state, { type: 'campaign/resolve-fate', faction: 'blue' })
const emptying = (r: RuleResult): boolean => /^Pirate Hoard: spend/.test(prompt(r) ?? '')

describe('completed', () => {
  it('gains Pirate Smugglers, scraps the other two, and asks about the Hoard as the Pirate', () => {
    const r = resolve(end(0, ['Fuel', 'Weapon', 'Psionic']))
    expect(resolutionOf(r.state, 'yellow')).toMatchObject({ completed: true, applied: true })
    expect(hasGuild(r.state, 'yellow', PIRATE_SMUGGLERS)).toBe(true)
    expect(['f12-06', 'f12-07'].map((id) => inDeck(r.state, id))).toEqual([false, false])
    // The Fleet stays with them, and so does the card of the Hoard.
    expect(hasGuild(r.state, 'yellow', PIRATE_FLEET)).toBe(true)
    expect(r.state.lores['yellow']).toContain(PIRATE_HOARD)
    expect([askedOf(r), emptying(r), r.state.current]).toEqual(['yellow', true, 'yellow'])
    // A Weapon and a Psionic buy nothing here.
    expect(labels(r)).toEqual([
      'Spend Fuel: Move',
      'Place what is left on your board (3 resources)',
      'Return what is left to the supply (3 resources)',
    ])
  })

  it('returns what is left, and goes on with the turn as it was', () => {
    const state = end(0, ['Weapon', 'Psionic'])
    const r = resolve(state)
    const done = chose(r, 'Return what is left to the supply (2 resources)')
    expect(hoardTokens(done.state, 'yellow')).toEqual([])
    expect(said(r.state, done.state)[0]).toBe("The Pirate Hoard's Weapon and Psionic went back to the supply")
    expect(done.state.current).not.toBe('yellow')
    expect(emptying(done)).toBe(false)
  })

  it('places what is left in the open slots', () => {
    const r = resolve(end(0, ['Weapon', 'Psionic']))
    const done = chose(r, 'Place what is left on your board (2 resources)')
    expect(said(r.state, done.state)[0]).toBe('yellow took Weapon and Psionic from the Pirate Hoard')
    // Both are in slots already, and the board is open to arrange them, as after any gain.
    expect(hoardTokens(done.state, 'yellow')).toEqual([])
    expect([slotted(done.state, 'yellow', 'Weapon'), slotted(done.state, 'yellow', 'Psionic')]).toEqual([1, 1])
    expect(contentsOf(done.state.resources, ResourceSlot.overflow('yellow'))).toEqual([])
    expect([askedOf(done), labels(done).includes('Done')]).toEqual(['yellow', true])
  })

  it('spends a Fuel for a Move, and asks again until it is empty', () => {
    const r = resolve(end(0, ['Fuel', 'Fuel']))
    let next = chose(r, 'Spend Fuel: Move')
    expect(said(r.state, next.state)[0]).toBe('yellow spent Fuel from the Pirate Hoard for Move')
    expect(hoardTokens(next.state, 'yellow')).toHaveLength(1)
    for (let i = 0; i < 8 && !emptying(next); i++) next = applyExternal(next, actions(next)[0]!, registry)
    expect(emptying(next)).toBe(true)
    expect(labels(next)).toContain('Return what is left to the supply (1 resource)')
    next = chose(next, 'Spend Fuel: Move')
    for (let i = 0; i < 8 && next.state.current === 'yellow'; i++) next = applyExternal(next, actions(next)[0]!, registry)
    expect(hoardTokens(next.state, 'yellow')).toEqual([])
    expect(emptying(next)).toBe(false)
  })

  it("gives the resource back when its action is cancelled", () => {
    const r = resolve(end(0, ['Fuel']))
    const moving = chose(r, 'Spend Fuel: Move')
    const back = actions(moving).find((a) => a.type === 'action/back')
    expect(back).toBeDefined()
    const undone = applyExternal(moving, back!, registry)
    expect(emptying(undone)).toBe(true)
    expect(hoardTokens(undone.state, 'yellow')).toHaveLength(1)
    expect(undone.state.log).toEqual(r.state.log)
  })

  it('builds a ship for each Material at one starport, past the limit on ships', () => {
    const state = end(0, ['Material', 'Material', 'Material'], (s) => put(s, 'yellow', 'Starport', '3-Hex'))
    let r = resolve(state)
    for (let n = 1; n <= 3; n++) {
      r = chose(r, 'Spend Material: Build')
      const ship = actions(r).find((a) => a['system'] === '3-Hex' && /ship/i.test(String(a['label'])))
      expect(ship, labels(r).join(' | ')).toBeDefined()
      r = applyExternal(r, ship!, registry)
      expect(shipsAt(r.state, '3-Hex', 'yellow')).toBe(n)
    }
    expect(hoardTokens(r.state, 'yellow')).toEqual([])
  })

  it('is stopped by Outrage for that type, but for one a Loyal guild answers for', () => {
    const outraged = (s: GameState): GameState => ({ ...s, outraged: { yellow: ['Fuel'] } })
    const spends = (r: RuleResult): string[] => labels(r).filter((l) => l.startsWith('Spend'))
    expect(spends(resolve(end(0, ['Fuel', 'Relic'], outraged)))).not.toContain('Spend Fuel: Move')
    const loyal = [...courtIds()].find((id) => courtCard(id).name === 'Loyal Engineers')!
    // Theirs is Material's, which is no help with the Fuel.
    expect(spends(resolve(end(0, ['Fuel'], (s) => holding(outraged(s), 'yellow', loyal))))).toEqual([])
    const pilots = [...courtIds()].find((id) => courtCard(id).name === 'Loyal Pilots')!
    expect(spends(resolve(end(0, ['Fuel'], (s) => holding(outraged(s), 'yellow', pilots))))).toEqual(['Spend Fuel: Move'])
  })

  it('asks nothing of an empty Hoard', () => {
    expect(emptying(resolve(end(0, [])))).toBe(false)
  })

  it('refuses a purchase that is not offered', () => {
    const r = resolve(end(0, ['Fuel', 'Weapon']))
    const spend = actions(r).find((a) => a.type === 'campaign/hoard-spend')!
    expect(() => run(r.state, { ...spend, resource: 'Relic', action: 'Influence' })).toThrow(/cannot spend Relic/)
    expect(() => run(r.state, { ...spend, action: 'Build' })).toThrow(/cannot spend Fuel/)
  })
})

const courtIds = (): IterableIterator<string> => table([]).courtCards.at.keys()

describe('failed', () => {
  it('sends the four cards to the Court deck and the Hoard to the supply', () => {
    const r = resolve(end(4, ['Fuel', 'Weapon', 'Weapon']))
    expect(resolutionOf(r.state, 'yellow')).toMatchObject({ completed: false, applied: true })
    expect([PIRATE_FLEET, 'f12-05', 'f12-06', 'f12-07'].map((id) => inDeck(r.state, id))).toEqual([true, true, true, true])
    expect(hoardTokens(r.state, 'yellow')).toEqual([])
    expect(r.state.log.some((l) => /^The Pirate Hoard's .* went back to the supply$/.test(l))).toBe(true)
    expect(emptying(r)).toBe(false)
  })

  it('says so of an empty Hoard', () => {
    expect(resolve(end(4, [])).state.log).toContain('The Pirate Hoard is empty')
  })
})

describe('a game begun before version 60', () => {
  it('keeps the Hoard and has none of the cards, on either side', () => {
    for (const left of [0, 4]) {
      const r = resolve({ ...end(left, ['Fuel', 'Weapon']), rulesVersion: 59 })
      expect(resolutionOf(r.state, 'yellow')).toMatchObject({ completed: left === 0, applied: false })
      expect(hoardTokens(r.state, 'yellow')).toHaveLength(2)
      expect(['f12-05', 'f12-06', 'f12-07'].some((id) => r.state.courtCards.at.has(id))).toBe(false)
      expect(emptying(r)).toBe(false)
    }
  })
})

describe('Pirate Smugglers', () => {
  const CITY: SystemId = '3-Hex'
  /** Red's city in a system blue controls, with a Weapon planet's worth of yellow ships there. */
  const base = (): GameState => ({ ...put(put(holding(table([], 3), 'yellow', PIRATE_SMUGGLERS), 'red', 'City', CITY), 'blue', 'Ship', CITY, 3), current: 'yellow' })
  const taxes = (state: GameState): Action[] => {
    if (!canTake(state, 'yellow', 'Tax', STOP)) return []
    return actions(run(state, { type: 'action/take', faction: 'yellow', action: 'Tax', then: STOP })).filter((a) => a['system'] === CITY)
  }

  it('taxes a Rival city with a Loyal ship there, whoever controls it, and takes no Captive', () => {
    const state = put(base(), 'yellow', 'Ship', CITY)
    expect(rules(state, 'yellow', CITY)).toBe(false)
    expect(smuggles(state, 'yellow', CITY)).toBe(true)
    const [tax] = taxes(state)
    expect(tax).toBeDefined()
    let r = applyExternal(run(state, { type: 'action/take', faction: 'yellow', action: 'Tax', then: STOP }), tax!, registry)
    for (let i = 0; i < 6 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(slotted(r.state, 'yellow', systemInfo(CITY).resource as Resource)).toBe(1)
    expect(contentsOf(r.state.figures, Location.captives('yellow'))).toEqual([])
  })

  it('needs the ship, the card, and a player whose city it is', () => {
    expect(taxes(base())).toEqual([])
    const without = put(base(), 'yellow', 'Ship', CITY)
    expect(taxes({ ...without, courtCards: move(without.courtCards, PIRATE_SMUGGLERS, CourtPile.discard()) })).toEqual([])
    expect([smuggles(without, 'blue', CITY), smuggles(without, 'yellow', PORT)]).toEqual([false, false])
  })

  it('takes a Captive as usual where its holder controls the system', () => {
    const state = put(put(holding(table([], 3), 'yellow', PIRATE_SMUGGLERS), 'red', 'City', CITY), 'yellow', 'Ship', CITY)
    const mine = { ...state, current: 'yellow' as const }
    expect(rules(mine, 'yellow', CITY)).toBe(true)
    let r = applyExternal(run(mine, { type: 'action/take', faction: 'yellow', action: 'Tax', then: STOP }), taxes(mine)[0]!, registry)
    for (let i = 0; i < 6 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(contentsOf(r.state.figures, Location.captives('yellow'))).toHaveLength(1)
  })
})

describe('Call to Action', () => {
  const CARD = 'f12-06'
  /**
   * The card in the first slot at a Crisis, with `n` action cards discarded, the first one lowest.
   */
  function crisis(state: GameState, n = 2): { before: GameState; after: GameState } {
    const slot = CourtPile.slot(1)
    let { courtCards, cards } = state
    courtCards = moveAll(courtCards, [...contentsOf(courtCards, slot)], CourtPile.deck())
    courtCards = courtCards.at.has(CARD) ? move(courtCards, CARD, slot) : place(courtCards, [CARD], slot)
    const pile = [...contentsOf(cards, CardLocation.discard())]
    cards = moveAll(cards, pile, CardLocation.deck())
    const some = contentsOf(cards, CardLocation.deck()).slice(0, n)
    cards = moveAll(cards, [...some], CardLocation.discard())
    const before = withCampaignState(
      { ...state, courtCards, cards },
      { lastEvent: { chapter: 2, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' } },
    )
    let r = run(before, { type: 'campaign/court-crises', slots: [1], then: STOP })
    for (let i = 0; i < 6 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    return { before, after: r.state }
  }
  const hand = (state: GameState, f: FactionId): readonly string[] => contentsOf(state.cards, CardLocation.hand(f))
  const discarded = (state: GameState): boolean => contentsOf(state.courtCards, CourtPile.discard()).includes(CARD)

  it("prints the base game's card", () => {
    expect([courtCard(CARD).name, courtCard(CARD).printingOf, courtCard('f12-07').printingOf]).toEqual(['Call to Action', CALL_TO_ACTION, SILVER_TONGUES])
  })

  it('its Crisis draws the bottom card of the action discard for the player with the most resources', () => {
    const { before, after } = crisis(given(given(table([], 3), 'blue', 'Fuel', 'Fuel'), 'red', 'Relic'))
    const bottom = contentsOf(before.cards, CardLocation.discard())[0]!
    expect(hand(before, 'blue')).not.toContain(bottom)
    expect(hand(after, 'blue')).toContain(bottom)
    expect(said(before, after)).toContain('Call to Action: blue has the most resources, 2, and drew the bottom card of the action discard pile')
    // What was drawn is not said.
    expect(discarded(after)).toBe(true)
  })

  it('counts what is on the Hoard for the Pirate', () => {
    const { after, before } = crisis(given(table(['Fuel', 'Fuel', 'Relic'], 3), 'blue', 'Fuel', 'Fuel'))
    expect(hand(after, 'yellow')).toHaveLength(hand(before, 'yellow').length + 1)
  })

  it('with players level on the most, does nothing and stays', () => {
    const { before, after } = crisis(given(given(table([], 3), 'blue', 'Fuel'), 'red', 'Relic'))
    expect(said(before, after)).toContain('Call to Action: blue and red are level on the most resources, 1, so nobody draws')
    expect([discarded(after), contentsOf(after.courtCards, CourtPile.slot(1))]).toEqual([false, [CARD]])
  })

  it('with an empty discard, is discarded all the same', () => {
    const { before, after } = crisis(given(table([], 3), 'blue', 'Fuel'), 0)
    expect(hand(after, 'blue')).toEqual(hand(before, 'blue'))
    expect(said(before, after)).toContain('Call to Action: blue has the most resources, 1, but the action discard pile is empty')
    expect(discarded(after)).toBe(true)
  })

  it('secured, draws for whoever secured it, as the base card does', () => {
    const state = table([], 3)
    const some = contentsOf(state.cards, CardLocation.deck()).slice(0, 2)
    const ready = {
      ...state,
      cards: moveAll(state.cards, [...some], CardLocation.discard()),
      courtCards: place(state.courtCards, [CARD], CourtPile.discard()),
    }
    const bottom = contentsOf(ready.cards, CardLocation.discard())[0]!
    expect(hand(run(ready, VoxTrigger('blue', CARD, STOP)).state, 'blue')).toContain(bottom)
  })
})
