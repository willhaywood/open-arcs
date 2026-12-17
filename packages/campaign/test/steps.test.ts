/**
 * An event's stops: the dice, each Blight Crisis and each Court Crisis (`src/steps.ts`).
 *
 * What a Crisis does is tested where it always was (`events.test.ts`, `court.test.ts`), with
 * the stops pressed through. Here the stops are the subject: that each step is resolved and held
 * before the next one starts, who is asked, what the step says happened, and that what it says
 * is what the board shows.
 */

import {
  CourtPile,
  Location,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  courtSlots,
  move,
  parseFigureId,
  replayGame,
  startGame,
  system,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { CAMPAIGN_GUILDS, EVENT_CONTINUE, campaignOptions, campaignRegistry, campaignState, fatesForSeats, withCampaignState } from '../src/index.js'
import type { EventStep } from '../src/index.js'
import { markStep } from '../src/steps.js'
import { noSummit } from './no-summit.js'
import { rolled } from './read-on.js'
import { atActTwo } from './act-one.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const THEN: Action = { type: 'turn/lead-main', faction: 'red' }

/**
 * The fates at these tables: none with a Fate Crisis of its own (the Magnate's, the Caretaker's),
 * so the event's steps are the Blight's, the Court's and the dice's alone.
 */
const TABLE = { red: 'steward', yellow: 'founder', blue: 'partisan', white: 'advocate' } as const

function afterSetup(seed: number, players = 4): RuleResult {
  let r = startGame(campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), TABLE) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stepOf = (r: RuleResult): EventStep | undefined => campaignState(r.state).step
const isStop = (r: RuleResult): boolean => asked(r).some((a) => a.type === EVENT_CONTINUE)

/** Send a stop on. It offers one thing, and this is it. */
function on(r: RuleResult): RuleResult {
  expect(asked(r).map((a) => [a.type, a['label']])).toEqual([[EVENT_CONTINUE, 'Continue']])
  return applyExternal(r, asked(r)[0]!, registry)
}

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

const GUILDS = CAMPAIGN_GUILDS.slice(0, 4)

/** A four-player game after setup with no Vox card in the row. */
const quiet = (seed = 5): GameState => withRow(afterSetup(seed).state, GUILDS)

const piecesAt = (state: GameState, color: string, s: SystemId, piece: string): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  })

const blighted = (state: GameState): SystemId[] =>
  state.board.systems.filter((s) => piecesAt(state, 'blights', s, 'Blight').length > 0)

/** Make every Blight in a system fresh, or every one damaged. */
function blightIs(state: GameState, s: SystemId, as: 'fresh' | 'damaged'): GameState {
  const here = piecesAt(state, 'blights', s, 'Blight')
  const damaged = state.damaged.filter((id) => !here.includes(id))
  return { ...state, damaged: as === 'damaged' ? [...damaged, ...here] : damaged }
}

/** Bring ships of a color into a system from its reserve. */
function bring(state: GameState, color: ColorId, s: SystemId, n: { fresh: number; damaged?: number }): GameState {
  const reserve = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship')
  const brought = reserve.slice(0, n.fresh + (n.damaged ?? 0))
  let figures = state.figures
  for (const id of brought) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: [...state.damaged, ...[...brought].sort().slice(0, n.damaged ?? 0)] }
}

const count = (state: GameState, color: string, s: SystemId): { fresh: number; damaged: number } => {
  const here = piecesAt(state, color, s, 'Ship')
  return {
    fresh: here.filter((id) => !state.damaged.includes(id)).length,
    damaged: here.filter((id) => state.damaged.includes(id)).length,
  }
}

const crises = (state: GameState): RuleResult => advance(rolled(state), { type: 'campaign/crises', then: THEN }, registry)

const courtCrises = (state: GameState): RuleResult =>
  advance(rolled(state), { type: 'campaign/court-crises', slots: courtSlots(state.factions.length), then: THEN }, registry)

// --- the dice ----------------------------------------------------------------------------------

describe('the stop after the dice', () => {
  /** A roll for an Event card that comes up `outcome`, from the first seed that gives one. */
  function eventRoll(outcome: 'crises' | 'edicts', dress: (state: GameState) => GameState = (s) => s): RuleResult {
    for (let seed = 1; seed <= 40; seed++) {
      const state = dress(quiet(seed))
      const r = advance(state, { type: 'campaign/event-roll', faction: 'yellow', then: THEN }, registry)
      if (campaignState(r.state).lastEvent?.outcome === outcome) return r
    }
    throw new Error(`no seed rolled the ${outcome}`)
  }

  it('asks the roller one thing, with the dice rolled and nothing resolved', () => {
    let struck: SystemId | undefined
    const r = eventRoll('crises', (state) => {
      struck = blighted(state)[0]!
      return bring(withRow(state, ['bc02', 'cc15', 'bc05', 'cc11']), 'red', struck, { fresh: 2 })
    })
    expect(askedOf(r)).toBe('yellow')
    expect(asked(r)).toHaveLength(1)
    expect(asked(r)[0]).toMatchObject({ type: EVENT_CONTINUE, faction: 'yellow', label: 'Continue' })
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe('The event dice: the Crises')

    const step = stepOf(r)
    expect(step).toEqual({
      kind: 'roll',
      from: 'event',
      struck: [struck],
      quiet: blighted(r.state).filter((s) => s !== struck),
      // No player holds a card with a Fate Crisis.
      fate: [],
      // The Vox cards of the row, left to right. The Guild cards between them have no Crisis.
      vox: ['cc15', 'cc11'],
    })
    // The Blight has not struck yet: that is the next step.
    expect(count(r.state, 'red', struck!)).toEqual({ fresh: 2, damaged: 0 })
    expect(r.state.log.at(-1)).toMatch(/^yellow rolled the event dice: Crises/)

    const next = on(r)
    expect(stepOf(next)?.kind).toBe('blight')
    expect(count(next.state, 'red', struck!).fresh).toBeLessThan(2)
  })

  it('a roll of the Edicts stops too, and then the First Regent governs', () => {
    // A table the Crises would have plenty to do at: a Vox card in the row, a ship with the Blight.
    const r = eventRoll('edicts', (state) =>
      bring(withRow(state, ['cc11', 'bc02', 'bc05', 'bc08']), 'red', blighted(state)[0]!, { fresh: 1 }),
    )
    expect(askedOf(r)).toBe('yellow')
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe('The event dice: the Edicts')
    // Nothing of the Crises is told of: they do not resolve.
    expect(stepOf(r)).toEqual({ kind: 'roll', from: 'event', struck: [], quiet: [], fate: [], vox: [] })
    expect(r.state.log.some((l) => l.startsWith('Edicts:'))).toBe(false)

    const next = on(r)
    expect(stepOf(next)).toBeUndefined()
    expect(next.state.log.some((l) => l.startsWith('Edicts:'))).toBe(true)
    expect(askedOf(next)).toBe(campaignState(next.state).firstRegent)
    expect(asked(next).some((a) => a.type === 'campaign/policy-enforce')).toBe(true)
  })

  it('at the Council the securer rolls, and is the one asked at every stop', () => {
    const state = withRow(quiet(), ['cc11', 'bc02', 'bc05', 'bc08'])
    const struck = blighted(state)[0]!
    const set = bring(state, 'white', struck, { fresh: 1 })
    const r = advance(set, { type: 'campaign/council-crises', faction: 'blue', then: THEN }, registry)
    expect(askedOf(r)).toBe('blue')
    expect(stepOf(r)).toMatchObject({ kind: 'roll', from: 'council', struck: [struck], vox: ['cc11'] })
    expect(count(r.state, 'white', struck)).toEqual({ fresh: 1, damaged: 0 })

    const blight = on(r)
    expect(stepOf(blight)?.kind).toBe('blight')
    expect(askedOf(blight)).toBe('blue')
    const court = on(blight)
    expect(stepOf(court)).toMatchObject({ kind: 'court', card: 'cc11' })
    expect(askedOf(court)).toBe('blue')

    // The last stop sent on, the step is put away and the round goes on.
    const out = on(court)
    expect(stepOf(out)).toBeUndefined()
    expect(isStop(out)).toBe(false)
    expect(asked(out).some((a) => a.type === 'turn/lead')).toBe(true)
  })

  it('a stop cannot be made with no roll before it: there would be nobody to ask', () => {
    const state = bring(quiet(), 'red', blighted(quiet())[0]!, { fresh: 1 })
    expect(campaignState(state).lastEvent).toBeUndefined()
    expect(() => advance(state, { type: 'campaign/crises', then: THEN }, registry)).toThrow(/no roll of the dice/)
  })
})

// --- the Blight Crises -------------------------------------------------------------------------

describe('the stop after each Blight Crisis', () => {
  it('is one a system where ships stand with Blight, in board order, each resolved before the next', () => {
    const base = quiet()
    const [first, , third] = blighted(base)
    expect(third).toBeDefined()
    let state = blightIs(blightIs(base, first!, 'fresh'), third!, 'fresh')
    state = bring(bring(state, 'red', third!, { fresh: 1 }), 'blue', first!, { fresh: 1 })

    const one = crises(state)
    expect(stepOf(one)).toMatchObject({ kind: 'blight', system: first, at: 1, of: 2 })
    expect(one.continue.kind === 'ask' && one.continue.prompt).toBe(`The Blight Crisis in ${first}`)
    // Blue's ship in the first system is gone. Red's, in the third, has not been touched yet.
    expect(count(one.state, 'blue', first!)).toEqual({ fresh: 0, damaged: 0 })
    expect(count(one.state, 'red', third!)).toEqual({ fresh: 1, damaged: 0 })
    expect(one.state.log.filter((l) => l.startsWith('Blight crisis in'))).toHaveLength(1)

    const two = on(one)
    expect(stepOf(two)).toMatchObject({ kind: 'blight', system: third, at: 2, of: 2 })
    expect(count(two.state, 'red', third!)).toEqual({ fresh: 0, damaged: 0 })
    expect(two.state.log.filter((l) => l.startsWith('Blight crisis in'))).toHaveLength(2)

    // No third stop: the other Blight has no ship beside it. The Court has no Vox card either.
    const out = on(two)
    expect(isStop(out)).toBe(false)
    expect(stepOf(out)).toBeUndefined()
  })

  it('says what the Blight dealt and what each color took, as the board shows it', () => {
    // The rulebook's own example (p18): a fresh Blight, an Imperial ship, two red and one blue.
    const base = quiet()
    const s = blighted(base)[0]!
    expect(piecesAt(base, 'blights', s, 'Blight')).toHaveLength(1)
    let state = blightIs(base, s, 'fresh')
    state = bring(bring(bring(state, 'empire', s, { fresh: 1 }), 'red', s, { fresh: 2 }), 'blue', s, { fresh: 1 })
    const buildings = contentsOf(state.figures, Location.system(s)).filter((id) =>
      ['City', 'Starport'].includes(parseFigureId(id).piece),
    ).length

    const r = crises(state)
    expect(stepOf(r)).toEqual({
      kind: 'blight',
      system: s,
      at: 1,
      of: 1,
      fresh: 1,
      damaged: 0,
      hits: 3,
      strikes: [
        { whose: 'empire', fresh: 1, damaged: 0, hits: 2, nowDamaged: 0, destroyed: 1, freshLeft: 0, damagedLeft: 0 },
        { whose: 'red', fresh: 2, damaged: 0, hits: 1, nowDamaged: 1, destroyed: 0, freshLeft: 1, damagedLeft: 1 },
        { whose: 'blue', fresh: 1, damaged: 0, hits: 1, nowDamaged: 1, destroyed: 0, freshLeft: 0, damagedLeft: 1 },
      ],
      left: 1,
      buildings,
    })
    expect(count(r.state, 'empire', s)).toEqual({ fresh: 0, damaged: 0 })
    expect(count(r.state, 'red', s)).toEqual({ fresh: 1, damaged: 1 })
    expect(count(r.state, 'blue', s)).toEqual({ fresh: 0, damaged: 1 })
  })

  it('counts damaged Blight at one hit each, and names the players the Imperial ships shielded', () => {
    const base = quiet()
    const s = blighted(base)[0]!
    let state = blightIs(base, s, 'damaged')
    state = bring(bring(state, 'empire', s, { fresh: 1, damaged: 1 }), 'white', s, { fresh: 1, damaged: 1 })

    const step = stepOf(crises(state))
    expect(step).toMatchObject({
      fresh: 0,
      damaged: 1,
      hits: 1,
      left: 0,
      strikes: [
        // One hit, and the fresh ship takes it before the damaged one.
        { whose: 'empire', fresh: 1, damaged: 1, hits: 1, nowDamaged: 1, destroyed: 0, freshLeft: 0, damagedLeft: 2 },
        // No hit was left for white, whose ships are told of all the same.
        { whose: 'white', fresh: 1, damaged: 1, hits: 0, nowDamaged: 0, destroyed: 0, freshLeft: 1, damagedLeft: 1 },
      ],
    })
  })

  it('leaves a player with no ship there out, and counts the buildings it did not hit', () => {
    const base = quiet()
    const s = blighted(base)[0]!
    const builtOn = (state: GameState): string[] =>
      contentsOf(state.figures, Location.system(s)).filter((id) => ['City', 'Starport'].includes(parseFigureId(id).piece))
    // A city and a starport beside the Blight, on top of whatever setup left there.
    let figures = base.figures
    for (const piece of ['City', 'Starport']) {
      const spare = contentsOf(figures, Location.reserve('white')).find((id) => parseFigureId(id).piece === piece)!
      figures = move(figures, spare, Location.system(s))
    }
    const built = { ...base, figures }
    expect(builtOn(built)).toHaveLength(builtOn(base).length + 2)
    const state = bring(blightIs(built, s, 'fresh'), 'yellow', s, { fresh: 4 })

    const r = crises(state)
    const step = stepOf(r)
    expect(step).toMatchObject({ hits: 3, left: 3, buildings: builtOn(built).length })
    expect(step?.kind === 'blight' && step.strikes).toEqual([
      // Three hits on four fresh ships: three are damaged, and none is destroyed.
      { whose: 'yellow', fresh: 4, damaged: 0, hits: 3, nowDamaged: 3, destroyed: 0, freshLeft: 1, damagedLeft: 3 },
    ])
    // White's buildings stand as they did, and white, with no ship there, is not in the step.
    expect(builtOn(r.state)).toEqual(builtOn(built))
    for (const id of builtOn(r.state)) expect(r.state.damaged).not.toContain(id)
  })

  it('with no ship beside any Blight there is no Blight stop, and the log says why', () => {
    const base = withRow(quiet(), ['cc11', 'bc02', 'bc05', 'bc08'])
    // A city beside the Blight is not a ship beside it: a Blight Crisis hits ships alone.
    const s = blighted(base)[0]!
    const city = contentsOf(base.figures, Location.reserve('white')).find((id) => parseFigureId(id).piece === 'City')!
    const state = { ...base, figures: move(base.figures, city, Location.system(s)) }
    const r = crises(state)
    expect(r.state.log.some((l) => l.startsWith('Blight crisis in'))).toBe(false)
    expect(r.state.log).toContain('Blight crises: no ships stood with the Blight')
    // Straight on to the Court's first Crisis.
    expect(stepOf(r)).toMatchObject({ kind: 'court', card: 'cc11' })
  })
})

// --- the Court Crises --------------------------------------------------------------------------

describe('the stop after each Court Crisis', () => {
  it('is one a Vox card, left to right, each resolved before the next and told in the log\'s words', () => {
    let state = withRow(quiet(), ['cc11', 'bc02', 'cc12', 'bc05'])
    state = withCampaignState(state, { council: 'decided' })
    const [low] = state.ambitionable
    state = { ...state, ambitionable: state.ambitionable.slice(1), declared: [{ ambition: 'Tycoon', marker: low!, round: 1 }] }

    const one = courtCrises(state)
    expect(askedOf(one)).toBe('red')
    expect(one.continue.kind === 'ask' && one.continue.prompt).toBe('The Court Crisis: Populist Demands')
    expect(stepOf(one)).toEqual({
      kind: 'court',
      card: 'cc11',
      slot: courtSlots(4)[0],
      lines: [`Populist Demands: the ${low!.high}/${low!.low} marker left Tycoon`],
      systems: [],
    })
    expect(one.state.declared).toEqual([])
    // Council Intrigue, two cards along, has not resolved.
    expect(campaignState(one.state).council).toBe('decided')

    const two = on(one)
    const step = stepOf(two)
    expect(step).toMatchObject({ kind: 'court', card: 'cc12', slot: courtSlots(4)[2], systems: [] })
    expect(campaignState(two.state).council).toBe('in session')
    // The card was buried, and the step names what was drawn to the row in its place.
    const drawn = contentsOf(two.state.courtCards, CourtPile.slot(courtSlots(4)[2]!))[0]!
    expect(drawn).not.toBe('cc12')
    expect(step?.kind === 'court' && step.lines).toEqual([
      'Council Intrigue: the Imperial Council is in session',
      'Council Intrigue was buried in the Court deck',
      `${courtCard(drawn).name} was drawn into the Court in its place`,
    ])

    const out = on(two)
    expect(isStop(out)).toBe(false)
    expect(stepOf(out)).toBeUndefined()
  })

  it('a row with no Vox card has no stop', () => {
    const r = courtCrises(quiet())
    expect(isStop(r)).toBe(false)
    expect(stepOf(r)).toBeUndefined()
  })

  it('Diplomatic Fiasco: the stop comes after the discards, and says how every player stood, once', () => {
    let state = withRow(quiet(), ['cc13', 'bc02', 'bc05', 'bc08'])
    // Blue holds three Guild cards beside its fate's Informants, with two agents in supply: two
    // must go, and blue chooses.
    let courtCards = state.courtCards
    for (const id of ['bc09', 'bc13', 'bc11']) courtCards = move(courtCards, id, CourtPile.secured('blue'))
    let figures = state.figures
    const agents = contentsOf(figures, Location.reserve('blue')).filter((id) => parseFigureId(id).piece === 'Agent')
    for (const id of agents.slice(2)) figures = move(figures, id, Location.captives('red'))
    state = { ...state, courtCards, figures }

    const first = courtCrises(state)
    // Blue is asked which card. This is the card's own question, not the stop.
    expect(askedOf(first)).toBe('blue')
    expect(isStop(first)).toBe(false)
    expect(asked(first).every((a) => a.type === 'campaign/fiasco-discard')).toBe(true)
    const second = advance(first.state, asked(first)[0]!, registry)
    expect(askedOf(second)).toBe('blue')
    expect(isStop(second)).toBe(false)
    const stop = advance(second.state, asked(second)[0]!, registry)

    expect(isStop(stop)).toBe(true)
    expect(askedOf(stop)).toBe('red')
    const step = stepOf(stop)
    const lines = step?.kind === 'court' ? step.lines : []
    // Each player's fate gave them protected Guild cards, which count.
    expect(lines.filter((l) => / has \d+ Guild cards? (\(\d+ protected\) )?to \d+ agents? in supply/.test(l))).toEqual([
      'Diplomatic Fiasco: red has 1 Guild card (1 protected) to 10 agents in supply, so none must go',
      'Diplomatic Fiasco: yellow has 1 Guild card (1 protected) to 10 agents in supply, so none must go',
      'Diplomatic Fiasco: blue has 4 Guild cards (1 protected) to 2 agents in supply, so 2 must go',
      'Diplomatic Fiasco: white has 2 Guild cards (2 protected) to 10 agents in supply, so none must go',
    ])
    expect(lines.filter((l) => l.startsWith('blue discarded'))).toHaveLength(2)
    expect(lines).toContain('Diplomatic Fiasco was buried in the Court deck')
    expect(lines.at(-1)).toMatch(/ was drawn into the Court in its place$/)
  })

  it('Song of Freedom: the stop says who had the most Power and marks the city that was freed', () => {
    let state = withRow(quiet(), ['bc02', 'cc14', 'bc05', 'bc08'])
    state = { ...state, power: { ...state.power, blue: 3, white: 3 } }
    const cities = state.board.systems.filter((s) => piecesAt(state, 'blue', s, 'City').length > 0)
    expect(cities.length).toBeGreaterThan(1)

    const ask = courtCrises(state)
    expect(askedOf(ask)).toBe('blue')
    expect(isStop(ask)).toBe(false)
    const pick = asked(ask).find((a) => a['system'] === cities[1])!
    const stop = advance(ask.state, pick, registry)

    expect(isStop(stop)).toBe(true)
    expect(askedOf(stop)).toBe('red')
    expect(stepOf(stop)).toEqual({
      kind: 'court',
      card: 'cc14',
      slot: courtSlots(4)[1],
      lines: [
        'Song of Freedom: blue has the most Power, 3, level with white and ahead of them in turn order',
        `Song of Freedom: blue's city in ${cities[1]} became a Free city`,
      ],
      systems: [cities[1]],
    })
  })

  it('Song of Freedom: a leader with no city is told of, and nothing is marked', () => {
    let state = withRow(quiet(), ['cc14', 'bc02', 'bc05', 'bc08'])
    state = { ...state, power: { ...state.power, yellow: 5 } }
    let figures = state.figures
    for (const s of state.board.systems) {
      for (const id of piecesAt(state, 'yellow', s, 'City')) figures = move(figures, id, Location.reserve('yellow'))
    }
    const stop = courtCrises({ ...state, figures })
    expect(stepOf(stop)).toMatchObject({
      lines: ['Song of Freedom: yellow has the most Power, 5', 'Song of Freedom: yellow has no city to free'],
      systems: [],
    })
  })

  it('Song of Freedom secured is not a Crisis: it opens no step and marks nothing', () => {
    const state = withRow(quiet(), ['cc14', 'bc02', 'bc05', 'bc08'])
    const city = state.board.systems.flatMap((s) => piecesAt(state, 'red', s, 'City').map((id) => [s, id] as const))[0]!
    const freed = advance(
      state,
      { type: 'vox/free-city', faction: 'red', system: city[0], city: city[1], card: 'cc14', crisis: false, then: THEN },
      registry,
    )
    expect(stepOf(freed)).toBeUndefined()
  })

  it('Blight Looms: the stop marks where Blight was repaired and placed, and says what was passed over', () => {
    const base = withRow(quiet(), ['bc02', 'bc05', 'bc08', 'cc15'])
    const mended = blighted(base)[0]!
    const cluster = system(mended).cluster
    // Blight starts on planets, so the system has a planet's symbol and not a gate's.
    const symbol = system(mended).symbol as 'Arrow' | 'Crescent' | 'Hex'
    let state = blightIs(base, mended, 'damaged')
    // Every other Blight in the cluster is fresh, so only the one is repaired.
    for (const s of blighted(base)) if (s !== mended) state = blightIs(state, s, 'fresh')
    state = withCampaignState(state, {
      lastEvent: { chapter: 1, round: 1, roller: 'white', outcome: 'crises', cluster, symbol },
    })
    const ofSymbol = state.board.systems.filter((s) => system(s).symbol === symbol)
    const had = ofSymbol.filter((s) => blighted(state).includes(s))
    const clear = ofSymbol.filter((s) => !blighted(state).includes(s))
    expect(had).toContain(mended)
    expect(clear.length).toBeGreaterThan(0)

    const stop = courtCrises(state)
    expect(askedOf(stop)).toBe('white')
    const step = stepOf(stop)
    expect(step).toMatchObject({ kind: 'court', card: 'cc15' })
    if (step?.kind !== 'court') throw new Error('not a Court step')
    expect([...step.systems].sort()).toEqual([mended, ...clear].sort())
    expect(step.lines.slice(0, 2)).toEqual([
      `Blight Looms: 1 Blight repaired in cluster ${cluster}, and damaged Blight placed in ${clear.join(', ')}`,
      `Blight Looms: ${had.join(', ')} had Blight already, and ${had.length === 1 ? 'gets' : 'get'} none`,
    ])
    expect(step.lines).toContain('Blight Looms was buried in the Court deck')
    for (const s of clear) expect(piecesAt(stop.state, 'blights', s, 'Blight')).toHaveLength(1)
    expect(stop.state.damaged).not.toContain(piecesAt(stop.state, 'blights', mended, 'Blight')[0])
  })

  it('Blight Looms: with no Blight left anywhere, the planets that got none are named', () => {
    const base = withRow(quiet(), ['cc15', 'bc02', 'bc05', 'bc08'])
    // The supply is emptied onto a system that has Blight already, and nobody holds one as a trophy.
    let figures = base.figures
    const heap = Location.system(blighted(base)[0]!)
    for (const id of contentsOf(figures, Location.reserve('blights'))) figures = move(figures, id, heap)
    const symbol = 'Hex'
    const state = withCampaignState(
      { ...base, figures },
      { lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol } },
    )
    const clear = state.board.systems.filter((s) => system(s).symbol === symbol && !blighted(state).includes(s))
    expect(clear.length).toBeGreaterThan(0)

    const step = stepOf(courtCrises(state))
    if (step?.kind !== 'court') throw new Error('not a Court step')
    expect(step.lines).toContain(`Blight Looms: no Blight was left to place in ${clear.join(', ')}`)
    for (const s of clear) expect(step.systems).not.toContain(s)
  })

  it('a mark is only ever made on a Court Crisis or a part of the Edicts that is open', () => {
    const state = quiet()
    // No step: nothing to mark, and none is made.
    expect(markStep(state, ['1-Arrow'])).toBe(state)
    // The dice's step and a Blight Crisis's are not a card's to mark.
    const dice = withCampaignState(state, { step: { kind: 'roll', from: 'event', struck: [], quiet: [], fate: [], vox: [] } })
    expect(markStep(dice, ['1-Arrow'])).toBe(dice)
    // An open Court Crisis takes each system once, in the order they came.
    const open = withCampaignState(state, { step: { kind: 'court', card: 'cc15', slot: 1, lines: [], systems: ['2-Hex'] } })
    expect(campaignState(markStep(open, ['1-Arrow', '2-Hex'])).step).toMatchObject({ systems: ['2-Hex', '1-Arrow'] })
    // So does an open part of the Edicts: the Imperial Action's ships.
    const edict = withCampaignState(state, {
      step: { kind: 'edict', part: 'action', firstRegent: 'red', policy: 'escalation', lines: [], systems: [] },
    })
    expect(campaignState(markStep(edict, ['1-Arrow'])).step).toMatchObject({ systems: ['1-Arrow'] })
  })

  it('a report with no Crisis open is refused', () => {
    expect(() => advance(rolled(quiet()), { type: 'campaign/court-report', from: 0, then: THEN }, registry)).toThrow(
      /none open/,
    )
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games, stopped at every step', () => {
  it('each stop is the roller\'s alone, or the First Regent\'s, what a Blight stop says is what the board lost, and every save replays', () => {
    const seen = new Set<string>()
    let stops = 0
    let pressed = 0
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 8; seed++) {
        const o = campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), TABLE) })
        let r = startGame(o, registry)
        let before = r.state
        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const step = campaignState(r.state).step

          if (ask.actions.some((a) => a.type === EVENT_CONTINUE)) {
            stops += 1
            expect(ask.actions).toHaveLength(1)
            if (step === undefined) throw new Error('a stop with no step to show')
            // The Edicts' stops are the First Regent's: the Council's Edicts are chosen, with no roll.
            expect(ask.faction).toBe(
              step.kind === 'edict' ? campaignState(r.state).firstRegent : campaignState(r.state).lastEvent?.roller,
            )
            seen.add(
              step.kind === 'roll'
                ? `roll ${step.from} ${campaignState(r.state).lastEvent!.outcome}`
                : step.kind === 'court'
                  ? step.card
                  : step.kind === 'edict'
                    ? `edict ${step.part}`
                    : step.kind,
            )

            if (step.kind === 'edict') {
              expect(step.firstRegent).toBe(ask.faction)
              expect(step.policy).toBe(campaignState(r.state).policy)
              expect(step.lines.length).toBeGreaterThan(0)
              expect(r.state.log.slice(-step.lines.length)).toEqual(step.lines)
            }

            if (step.kind === 'court') {
              expect(step.lines.length).toBeGreaterThan(0)
              expect(r.state.log.slice(-step.lines.length)).toEqual(step.lines)
            }
            if (step.kind === 'blight') {
              // The hits: the Imperial ships' and what was left make the Blight's.
              const imperial = step.strikes.find((x) => x.whose === 'empire')
              expect((imperial?.hits ?? 0) + step.left).toBe(step.hits)
              expect(step.hits).toBe(step.fresh * 3 + step.damaged)
              expect(step.strikes.length).toBeGreaterThan(0)
              for (const strike of step.strikes) {
                // What stood there is what the state before the step shows, and what is left
                // there now is that less what the step says was destroyed.
                expect(count(before, strike.whose, step.system)).toEqual({ fresh: strike.fresh, damaged: strike.damaged })
                const now = count(r.state, strike.whose, step.system)
                expect(now).toEqual({ fresh: strike.freshLeft, damaged: strike.damagedLeft })
                expect(now.fresh + now.damaged).toBe(strike.fresh + strike.damaged - strike.destroyed)
                expect(now.fresh).toBe(strike.fresh - Math.min(strike.fresh, strike.hits))
                if (strike.whose !== 'empire') {
                  expect(strike.hits).toBe(Math.min(step.left, strike.fresh * 2 + strike.damaged))
                }
              }
            }
          } else if (step !== undefined) {
            // The only steps open at a question that is not a stop are a Court card's own (the
            // Guild card Diplomatic Fiasco costs, or the city Song of Freedom frees) and a part of
            // the Edicts' (which kind the Demand takes, an expulsion, where ships go, who is armed).
            expect(['court', 'edict']).toContain(step.kind)
            expect((step.kind === 'court' || step.kind === 'edict') && step.lines).toEqual([])
          }

          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          const chosen =
            ask.actions.find((a) => a.type === 'campaign/mirror') ??
            ask.actions.find((a) => a.type === 'campaign/council-crises') ??
            pool[(seed * 7 + i * 13) % pool.length]!
          before = r.state
          r = noSummit(applyExternal(r, chosen, registry), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's
        }

        // Every stop is an answer in the journal, so a save holds each one.
        pressed += r.state.journal.filter((entry) => entry.includes(EVENT_CONTINUE)).length
        expect(pressed).toBe(stops)
        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state).step).toEqual(campaignState(r.state).step)
      }
    }
    expect(stops).toBeGreaterThan(100)
    expect([...seen].sort()).toEqual(
      [
        'blight',
        'cc11',
        'cc12',
        'cc13',
        'cc14',
        'cc15',
        'edict action',
        'edict change',
        'edict demand',
        'roll council crises',
        'roll event crises',
        'roll event edicts',
      ].sort(),
    )
  })
})
