/**
 * The cards that turn on the Portal in Act III, PR L15 of docs/30 (`seek-the-portal.ts`): Seek the
 * Portal, Call to Pilgrimage and Portal Seekers, and the two sides of the Pathfinder's Act II
 * Resolution card, which brings the last two (`pathfinder.ts`).
 */

import {
  CALL_TO_PILGRIMAGE,
  CourtPile,
  Location,
  PARADE_FLEETS,
  PORTAL_SEEKERS,
  ResourceSlot,
  SEEK_THE_PORTAL,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  rulesOf,
  securedCards,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  GRAND_POWER,
  SEEKERS_ASK,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  grandAmbitionsNow,
  grandResults,
  portalSearch,
  portalSystem,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { BoardSlot, boardPieces, flagshipSystem, gainFlagship } from '../src/flagship.js'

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
const askedOf = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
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
  return { ...state, figures, resources, courtCards, damaged: [] }
}

const PORTAL: SystemId = '5-Hex'
const HERE: SystemId = '2-Hex'
const THERE: SystemId = '4-Arrow'

/** Act III with the Portal on the map, a bare one, and an Arrow rolled. */
function table(campaign: object = {}): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })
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
    initiativeOrder: ['blue', 'white', 'red', 'yellow'],
    current: 'blue',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { red: 'overlord', yellow: 'pathfinder', blue: 'guardian', white: 'judge' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    council: 'in session',
    laws: [],
    edicts: [],
    portal: { pathfinder: 'yellow', chooser: 'red', planet: PORTAL, clues: [], found: true },
    lastEvent: { chapter: 2, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' },
    ...campaign,
  })
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const shipsAt = (state: GameState, s: SystemId, color: ColorId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color && parseFigureId(id).piece === 'Ship')
const damage = (state: GameState, s: SystemId, color: ColorId, n = 1): GameState => ({
  ...state,
  damaged: [...state.damaged, ...shipsAt(state, s, color).slice(0, n)],
})
const scrap = (state: GameState): readonly string[] =>
  state.figures.contents.has(Location.scrap()) ? contentsOf(state.figures, Location.scrap()) : []

/** `card` in a Court slot, in place of what is there. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}
const holding = (state: GameState, f: FactionId, ...cards: string[]): GameState => {
  let { courtCards } = state
  for (const card of cards) {
    courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.secured(f)) : place(courtCards, [card], CourtPile.secured(f))
  }
  return { ...state, courtCards }
}
const agentOn = (state: GameState, f: FactionId, slot: number): GameState => {
  const agent = contentsOf(state.figures, Location.reserve(f)).find((id) => parseFigureId(id).piece === 'Agent')!
  return { ...state, figures: move(state.figures, agent, Location.court(slot)) }
}
const secure = (state: GameState, f: FactionId, slot: number): RuleResult =>
  run(agentOn({ ...state, current: f }, f, slot), { type: 'action/secure', faction: f, slot, then: STOP })
const crisis = (state: GameState, card: string): RuleResult => run(row(state, 1, card), { type: 'campaign/court-crises', slots: [1], then: STOP })
/** On past the Crisis's own stop, to the test's. */
const past = (r: RuleResult): RuleResult => {
  let next = r
  for (let i = 0; i < 5 && !stopped(next); i++) next = applyExternal(next, actions(next)[0]!, registry)
  if (!stopped(next)) throw new Error(`still asked: ${labels(next).join(' | ')}`)
  return next
}
const inDeck = (state: GameState, card: string): boolean => contentsOf(state.courtCards, CourtPile.deck()).includes(card)
const power = (state: GameState, f: FactionId): number => state.power[f] ?? 0
const guildCards = (suit: string, state: GameState = table()): string[] =>
  [...state.courtCards.at.keys()].filter((id) => /^bc/.test(id) && courtCard(id).kind === 'guild' && courtCard(id).suit === suit)

describe('Seek the Portal, the Crisis', () => {
  it('has each player in turn order pick one of their ships on the map to scrap, and stays in the Court', () => {
    let state = put(put(table(), 'blue', 'Ship', HERE, 2), 'blue', 'Ship', THERE)
    state = damage(state, HERE, 'blue')
    state = put(put(state, 'red', 'Ship', HERE, 3), 'yellow', 'Ship', HERE)
    state = put(state, 'yellow', 'Ship', THERE)
    const r = crisis(state, SEEK_THE_PORTAL)
    expect([askedOf(r), prompt(r)]).toEqual(['blue', 'Seek the Portal: scrap 1 of your ships on the map'])
    expect(labels(r).sort()).toEqual([`Scrap a damaged ship in ${HERE}`, `Scrap a fresh ship in ${HERE}`, `Scrap a fresh ship in ${THERE}`])
    const next = chose(r, `Scrap a damaged ship in ${HERE}`)
    // White has none, and red's three alike are no choice.
    expect(askedOf(next)).toBe('yellow')
    const done = past(chose(next, `Scrap a fresh ship in ${THERE}`))
    expect(said(state, done.state)).toEqual(
      expect.arrayContaining([
        `Seek the Portal: blue scrapped a damaged ship in ${HERE}`,
        'Seek the Portal: white has no ship on the map to scrap',
        `Seek the Portal: red scrapped a fresh ship in ${HERE}`,
        `Seek the Portal: yellow scrapped a fresh ship in ${THERE}`,
      ]),
    )
    expect(scrap(done.state).map((id) => parseFigureId(id).color).sort()).toEqual(['blue', 'red', 'yellow'])
    expect(done.state.damaged).toEqual([])
    expect(contentsOf(done.state.courtCards, CourtPile.slot(1))).toEqual([SEEK_THE_PORTAL])
    // Nobody harmed anybody.
    expect(SEATS.flatMap((f) => contentsOf(done.state.figures, Location.trophies(f)))).toEqual([])
  })

  it('takes no Flagship, and no Imperial ship', () => {
    const ask = gainFlagship(put(table(), 'blue', 'Ship', HERE), 'blue', { hull: 'City' }, STOP)
    const here = actions(ask).find((a) => a['system'] === HERE)
    const flying = here === undefined ? ask.state : applyExternal(ask, here, registry).state
    let { figures } = flying
    for (const id of shipsAt(flying, HERE, 'blue')) figures = move(figures, id, Location.reserve('blue'))
    const state = put({ ...flying, figures }, 'empire', 'Ship', HERE, 2)
    const done = past(crisis(state, SEEK_THE_PORTAL))
    expect(said(state, done.state)).toContain('Seek the Portal: blue has no ship on the map to scrap')
    expect([scrap(done.state), flagshipSystem(done.state, 'blue')]).toEqual([[], HERE])
  })

  it('is printed three times, each the same card', () => {
    for (const id of ['f09-10', 'f09-11']) {
      expect([rulesOf(id), courtCard(id).name]).toEqual([SEEK_THE_PORTAL, 'Seek the Portal'])
      const done = past(crisis(put(table(), 'red', 'Ship', HERE), id))
      expect(scrap(done.state)).toHaveLength(1)
    }
  })
})

describe('Seek the Portal, secured', () => {
  /** Blue controls the Portal, with a red ship, a damaged yellow one and an Imperial one there. */
  const contested = (): GameState => {
    let state = put(put(put(table(), 'blue', 'Ship', PORTAL, 4), 'red', 'Ship', PORTAL), 'yellow', 'Ship', PORTAL)
    state = damage(state, PORTAL, 'yellow')
    return row(put(state, 'empire', 'Ship', HERE), 1, SEEK_THE_PORTAL)
  }

  it('has who controls the Portal scrap any ships there for 2 Power each, and goes into the deck', () => {
    const state = contested()
    const r = secure(state, 'blue', 1)
    expect(prompt(r)).toBe(`Seek the Portal: scrap any ships at the Portal in ${PORTAL}, for 2 Power each`)
    expect(labels(r).sort()).toEqual(['Scrap a damaged yellow ship', 'Scrap a fresh blue ship', 'Scrap a fresh red ship', 'Scrap none'])
    const two = chose(chose(r, 'Scrap a damaged yellow ship'), 'Scrap a fresh red ship')
    expect([power(two.state, 'blue'), shipsAt(two.state, PORTAL, 'red').length]).toEqual([4, 0])
    expect(labels(two)).toEqual(['Scrap a fresh blue ship', 'Done scrapping'])
    const done = chose(two, 'Done scrapping')
    expect(stopped(done)).toBe(true)
    expect(inDeck(done.state, SEEK_THE_PORTAL)).toBe(true)
    expect(contentsOf(done.state.courtCards, CourtPile.slot(1))).toHaveLength(1)
    expect(said(state, done.state)).toEqual(
      expect.arrayContaining([
        'Seek the Portal: blue scrapped 1 damaged yellow ship at the Portal and gained 2 Power',
        'Seek the Portal: blue scrapped 1 fresh red ship at the Portal and gained 2 Power',
        'Seek the Portal was shuffled into the Court deck',
      ]),
    )
    expect(contentsOf(done.state.figures, Location.trophies('blue'))).toEqual([])
  })

  it('reads control once, so the ships that gave it may go too, down to none', () => {
    let r = secure(contested(), 'blue', 1)
    while (!stopped(r)) r = applyExternal(r, actions(r)[0]!, registry)
    expect(power(r.state, 'blue')).toBe(12)
    expect(contentsOf(r.state.figures, Location.system(PORTAL))).toEqual([])
    expect(inDeck(r.state, SEEK_THE_PORTAL)).toBe(true)
  })

  it('scraps Imperial ships as well, and leaves a Flagship, a building and the Blight', () => {
    const ask = gainFlagship(put(table(), 'blue', 'Ship', PORTAL), 'blue', { hull: 'City' }, STOP)
    const here = actions(ask).find((a) => a['system'] === PORTAL)
    let state = here === undefined ? ask.state : applyExternal(ask, here, registry).state
    // A Regent's, beside the Empire's.
    state = withCampaignState(put(put(state, 'empire', 'Ship', PORTAL), 'red', 'City', PORTAL), { regents: ['blue'], firstRegent: 'blue' })
    const r = secure(row(state, 1, SEEK_THE_PORTAL), 'blue', 1)
    expect(labels(r)).toContain('Scrap a fresh Imperial ship')
    expect(actions(r).some((a) => /Flagship|City/.test(String(a['figure'])))).toBe(false)
  })

  it('may be passed, and does nothing for who does not control the Portal, into the deck all the same', () => {
    const none = chose(secure(contested(), 'blue', 1), 'Scrap none')
    expect([power(none.state, 'blue'), inDeck(none.state, SEEK_THE_PORTAL)]).toEqual([0, true])
    const other = secure(contested(), 'white', 1)
    expect(stopped(other)).toBe(true)
    expect(other.state.log).toContain(`Seek the Portal: white does not control the Portal at ${PORTAL}, so scraps no ship`)
    expect(inDeck(other.state, SEEK_THE_PORTAL)).toBe(true)
  })
})

describe('Call to Pilgrimage', () => {
  const [FUEL, FUEL_TOO] = guildCards('Fuel') as [string, string]
  const [RELIC] = guildCards('Relic') as [string]

  it('on an Arrow has each player in turn order discard a Guild card, a protected one left out, and stays', () => {
    let state = holding(holding(table(), 'blue', FUEL, RELIC), 'red', FUEL_TOO)
    state = holding(state, 'yellow', PARADE_FLEETS)
    const r = crisis(state, CALL_TO_PILGRIMAGE)
    expect([askedOf(r), prompt(r)]).toEqual(['blue', 'Call to Pilgrimage: discard 1 of your Guild cards'])
    expect(labels(r).sort()).toEqual([FUEL, RELIC].map((id) => `Discard ${courtCard(id).name}`).sort())
    const done = past(chose(r, `Discard ${courtCard(RELIC).name}`))
    expect([securedCards(done.state, 'blue'), securedCards(done.state, 'red')]).toEqual([[FUEL], []])
    expect(contentsOf(done.state.courtCards, CourtPile.discard())).toEqual(expect.arrayContaining([RELIC, FUEL_TOO]))
    expect(done.state.log).toContain('Call to Pilgrimage: white has no Guild card, and discards none')
    expect(done.state.log).toContain('Call to Pilgrimage: yellow has only protected Guild cards, and discards none')
    expect(contentsOf(done.state.courtCards, CourtPile.slot(1))).toEqual([CALL_TO_PILGRIMAGE])
  })

  it('does nothing on another symbol', () => {
    const lastEvent = { ...campaignState(table()).lastEvent!, symbol: 'Hex' as const }
    const done = past(crisis(holding(table({ lastEvent }), 'blue', FUEL), CALL_TO_PILGRIMAGE))
    expect(securedCards(done.state, 'blue')).toEqual([FUEL])
    expect(done.state.log).toContain('Call to Pilgrimage: a Hex was rolled, so nobody discards a Guild card')
  })

  it('secured, asks for a suit they have, and every Rival discards all of it, clockwise', () => {
    const state = holding(holding(holding(table(), 'blue', FUEL, RELIC), 'red', FUEL_TOO), 'white', ...guildCards('Fuel').slice(2, 4))
    const r = secure(row(state, 1, CALL_TO_PILGRIMAGE), 'blue', 1)
    expect(prompt(r)).toBe('Call to Pilgrimage: choose a suit, and your Rivals discard their Guild cards of it')
    expect(labels(r).sort()).toEqual(['Rivals discard their Fuel Guild cards', 'Rivals discard their Relic Guild cards'])
    const done = chose(r, 'Rivals discard their Fuel Guild cards')
    expect(stopped(done)).toBe(true)
    expect(SEATS.map((f) => securedCards(done.state, f).length)).toEqual([0, 0, 2, 0])
    expect(inDeck(done.state, CALL_TO_PILGRIMAGE)).toBe(true)
    const order = said(state, done.state).flatMap((l) => /^Call to Pilgrimage: (white|red|yellow) /.exec(l)?.[1] ?? [])
    expect([...new Set(order)]).toEqual(['white', 'red', 'yellow'])
  })

  it('asks nothing for one suit, and nothing happens for a player with no Guild card', () => {
    const one = secure(row(holding(holding(table(), 'blue', FUEL), 'red', FUEL_TOO), 1, CALL_TO_PILGRIMAGE), 'blue', 1)
    expect([stopped(one), securedCards(one.state, 'red')]).toEqual([true, []])
    const none = secure(row(holding(table(), 'red', FUEL_TOO), 1, CALL_TO_PILGRIMAGE), 'blue', 1)
    expect([stopped(none), securedCards(none.state, 'red')]).toEqual([true, [FUEL_TOO]])
    expect(none.state.log).toContain('Call to Pilgrimage: blue has no Guild card, so chooses no suit')
    expect(inDeck(none.state, CALL_TO_PILGRIMAGE)).toBe(true)
  })
})

describe('Portal Seekers', () => {
  const score = (state: GameState): GameState => run(state, { type: 'ambition/score', then: STOP }).state
  const seat = (fate: FateId, held = true): GameState => {
    const state = table({ fates: { red: 'overlord', yellow: 'redeemer', blue: fate, white: 'judge' } })
    return held ? holding(state, 'blue', PORTAL_SEEKERS) : state
  }

  it('is a Relic Guild card with 2 keys, raided and stolen as any other', () => {
    expect(courtCard(PORTAL_SEEKERS)).toMatchObject({ kind: 'guild', suit: 'Relic', keys: 2 })
  })

  it('pays a "C" player as for one, while they control the Portal', () => {
    const state = put(seat('guardian'), 'blue', 'Ship', PORTAL)
    expect(grandAmbitionsNow(state, 'blue')).toEqual([{ asks: SEEKERS_ASK, met: true, why: `control of the Portal at ${PORTAL}` }])
    expect(grandAmbitionsNow(state, 'red')).toBeUndefined()
    const after = score(state)
    expect(power(after, 'blue')).toBe(ONE)
    expect(after.log).toContain(`blue fulfilled one grand ambition for ${ONE} Power: control of the Portal at ${PORTAL}`)
    const without = score(seat('guardian'))
    expect(power(without, 'blue')).toBe(0)
    expect(without.log).toContain(`blue fulfilled no grand ambition: no control of the Portal at ${PORTAL}`)
    expect(grandResults(score(seat('guardian', false)))).toEqual([])
  })

  it('counts as one more for an "A" and a "B" player, and pays for no more than two', () => {
    // Each has one of their own fulfilled here: no Rival first in Tyrant, and Guild cards more than
    // half of the Court.
    for (const [fate, own] of [['hegemon', [true, false]], ['advocate', [false, true]]] as const) {
      const state = put(seat(fate), 'blue', 'Ship', PORTAL)
      const tests = grandAmbitionsNow(state, 'blue')!
      expect(tests.map((t) => t.met), fate).toEqual([...own, true])
      expect(tests.at(-1)!.asks, fate).toBe(SEEKERS_ASK)
      expect(power(score(state), 'blue'), fate).toBe(BOTH)
      expect(power(score(put(seat(fate, false), 'blue', 'Ship', PORTAL)), 'blue'), fate).toBe(ONE)
    }
  })

  it('never pays past two, with all three fulfilled', () => {
    const state = put(put(table(), 'yellow', 'Ship', PORTAL), 'yellow', 'Ship', HERE)
    const full = holding(state, 'yellow', PORTAL_SEEKERS)
    let figures = register(full.figures, 'campaign:pilgrims-delivered')
    figures = place(figures, [1, 2, 3].map((n) => `yellow/Pilgrim/${n}` as never), 'campaign:pilgrims-delivered')
    const after = score({ ...full, figures })
    expect(power(after, 'yellow')).toBe(BOTH)
    expect(after.log).toContain(
      `yellow fulfilled three grand ambitions, two of them paid, for ${BOTH} Power: control of the Portal at ${PORTAL}, and 3 Pilgrims delivered to the chapter's 2`,
    )
  })

  it('is paid with the two the Caretaker answers, on the table as the scoring began', () => {
    const state = put(seat('caretaker'), 'blue', 'Ship', PORTAL)
    const after = score(state)
    const grand = grandResults(after).find((g) => g.faction === 'blue')!
    expect(grand.tests).toHaveLength(3)
    expect(grand.tests.at(-1)).toMatchObject({ asks: SEEKERS_ASK, met: true })
    expect(power(after, 'blue')).toBe(ONE)
  })

  it('is nothing before Act III', () => {
    expect(grandAmbitionsNow({ ...put(seat('guardian'), 'blue', 'Ship', PORTAL), act: 2 }, 'blue')).toBeUndefined()
  })
})

describe("the Pathfinder's Act II Resolution card, applied", () => {
  /**
   * The end of Act II, with yellow the Pathfinder, their Flagship at `at`, and the marker at
   * `left`.
   */
  function end(left: number, at: SystemId, { found = false, also = (s: GameState): GameState => s } = {}): GameState {
    const start = { ...table({ fates: { red: 'steward', yellow: 'pathfinder', blue: 'hegemon', white: 'pirate' } }), act: 2 as const, chapter: 3 }
    const ask = gainFlagship(put(start, 'yellow', 'Ship', at), 'yellow', { hull: 'City' }, STOP)
    const here = actions(ask).find((a) => a['system'] === at)
    const flying = here === undefined ? ask.state : applyExternal(ask, here, registry).state
    const clue = { system: HERE, kind: 'check' as const }
    return also(
      withCampaignState(flying, {
        objectives: { yellow: left },
        portal: { pathfinder: 'yellow', chooser: 'red', planet: PORTAL, clues: found ? [] : [clue], found },
      }),
    )
  }
  const resolve = (state: GameState): RuleResult =>
    run({ ...state, initiativeOrder: ['blue', 'yellow', 'white', 'red'] }, { type: 'campaign/resolve-fate', faction: 'blue' })

  it('completed, brings Call to Pilgrimage, and builds in any slot whatever planet it asks for', () => {
    const state = end(0, THERE, { found: true })
    const r = resolve(state)
    expect(resolutionOf(r.state, 'yellow')).toMatchObject({ completed: true, applied: true })
    expect([inDeck(r.state, CALL_TO_PILGRIMAGE), inDeck(r.state, PORTAL_SEEKERS)]).toEqual([true, false])
    expect([askedOf(r), prompt(r)]).toEqual(['yellow', 'Pathfinder: build 1 Upgrade or Armor on your Flagship board, in any slot'])
    const slots = new Set(actions(r).map((a) => `${String(a['slot'])} ${String(a['row'])}`))
    // Every Upgrade but the Hull's, which stands, and the Hull's Armor over it: 6 slots, 2 pieces.
    expect(actions(r)).toHaveLength(slots.size * 2)
    expect([slots.has('hull upgrade'), slots.has('hull armor')]).toEqual([false, true])
    expect([...slots].filter((s) => s.endsWith('armor'))).toEqual(['hull armor'])
    const pick = actions(r).find((a) => a['slot'] === 'slipstream' && a['piece'] === 'Starport')!
    const done = applyExternal(r, pick, registry)
    const [piece] = contentsOf(done.state.figures, BoardSlot.upgrade('yellow', 'slipstream'))
    expect(parseFigureId(piece!)).toMatchObject({ color: 'yellow', piece: 'Starport' })
    expect(actions(done).some((a) => a.type === 'campaign/flagship-build')).toBe(false)
  })

  it('builds it damaged where anyone else controls the system, says so, and the Intermission destroys it', () => {
    const state = end(0, THERE, { found: true, also: (s) => put(s, 'blue', 'Ship', THERE, 5) })
    const r = resolve(state)
    expect(prompt(r)).toBe(
      `Pathfinder: build 1 Upgrade or Armor on your Flagship board, in any slot. It arrives damaged, as blue controls ${THERE}, and the Intermission destroys it`,
    )
    const pick = actions(r).find((a) => a['slot'] === 'slipstream')!
    const done = applyExternal(r, pick, registry)
    expect(done.state.log.some((l) => /blue controls/.test(l) || /damaged/.test(l))).toBe(true)
    expect(boardPieces(done.state, 'yellow').some((p) => p.slot === 'slipstream')).toBe(false)
  })

  it('asks nothing with no city or starport in the supply', () => {
    const state = end(0, THERE, { found: true })
    let figures = register(state.figures, 'test:gone')
    for (const id of [...contentsOf(figures, Location.reserve('yellow'))]) {
      if (/City|Starport/.test(parseFigureId(id).piece)) figures = move(figures, id, 'test:gone')
    }
    const r = resolve({ ...state, figures })
    expect(actions(r).some((a) => a.type === 'campaign/flagship-build')).toBe(false)
    expect(r.state.log.some((l) => /so builds no Upgrade or Armor$/.test(l))).toBe(true)
  })

  it('failed, brings Portal Seekers, and puts the Portal token at its planet with the Clues gone', () => {
    const r = resolve(end(3, THERE))
    expect(resolutionOf(r.state, 'yellow')).toMatchObject({ completed: false, applied: true })
    expect([inDeck(r.state, CALL_TO_PILGRIMAGE), inDeck(r.state, PORTAL_SEEKERS)]).toEqual([false, true])
    expect(portalSearch(r.state)).toMatchObject({ planet: PORTAL, clues: [], found: true })
    expect(portalSystem(r.state)).toBe(PORTAL)
    expect(actions(r).some((a) => a.type === 'campaign/flagship-build')).toBe(false)
  })

  it('leaves a game begun before version 59 with neither', () => {
    const old = { ...end(0, THERE, { found: true }), rulesVersion: 58 }
    const r = resolve(old)
    expect(resolutionOf(r.state, 'yellow')).toMatchObject({ completed: true, applied: false })
    expect(r.state.courtCards.at.has(CALL_TO_PILGRIMAGE)).toBe(false)
    expect(actions(r).some((a) => a.type === 'campaign/flagship-build')).toBe(false)
  })
})

describe('the map', () => {
  it('has the systems these tests use', () => {
    expect([PORTAL, HERE, THERE].every((s) => !systemInfo(s).isGate)).toBe(true)
  })
})
