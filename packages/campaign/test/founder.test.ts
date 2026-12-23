/**
 * The Founder (Fate 2, Act I), and a regent's own way out of the Empire.
 *
 * The Founder's setup is one card, Parade Fleets. Its objective moves only while the Founder is
 * an Outlaw: 3 for each ambition won, and 1 at the end of each chapter for each system
 * controlled. Parade Fleets acts when its holder declares an ambition: two ships at a Free city,
 * and then the choice to become an Outlaw.
 *
 * Leaving is the rule a Summit will use too (p16): the First Regent's tile passes to the regent
 * with the most Power, and an Empire with no regents gives up its Trust.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PARADE_FLEETS,
  RULES_VERSION,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  hasGuild,
  heldTokens,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  replayGame,
  slotsOf,
  startGame,
  supplyOf,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CAMPAIGN_HOOKS,
  COURT_SCRAP,
  FATE,
  FATES,
  FOUNDER_OBJECTIVE,
  TRUST,
  actPowerOf,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fateOf,
  fatesForSeats,
  isRegent,
  objectiveOf,
  standing,
  trustTokens,
  withCampaignState,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { noSummit } from './no-summit.js'
import { chooseOn, readOn } from './read-on.js'
import { atActTwo } from './act-one.js'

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

const options = (players: number, seed: number, fates: Partial<Record<FactionId, FateId>> = {}) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) })

function afterSetup(seed: number, players = 4, fates: Partial<Record<FactionId, FateId>> = {}): RuleResult {
  let r = startGame(options(players, seed, fates), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/**
 * The rivals' fates beside a yellow Founder. None of them takes the First Regent tile, so the
 * first player holds it, and none is the Founder.
 */
const RIVALS = { red: 'magnate', blue: 'advocate', white: 'partisan' } as const

/** A four-player game after setup. Yellow, second in turn order, is the Founder; red is First Regent. */
const founded = (seed = 5): GameState => afterSetup(seed, 4, { ...RIVALS, yellow: 'founder' }).state

/** The same table with no Founder: yellow plays the one fate nobody else does. */
const unfounded = (seed = 5): GameState => afterSetup(seed, 4, { ...RIVALS, yellow: 'steward' }).state

/** Red the Founder, and no Steward or Admiral, so red is also the First Regent. */
const RED_FOUNDER = { red: 'founder', yellow: 'magnate', blue: 'advocate', white: 'partisan' } as const

/** `faction` out of the Empire, by hand: no card played and nothing else touched. */
const outlawed = (state: GameState, ...factions: FactionId[]): GameState =>
  withCampaignState(state, { regents: campaignState(state).regents.filter((f) => !factions.includes(f)) })

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return advance(r.state, pick, registry)
}
const securedBy = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.courtCards, CourtPile.secured(f))
const shipsIn = (state: GameState, color: ColorId, s: SystemId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  })
const supply = (state: GameState, f: FactionId): number =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Ship').length
const freeCities = (state: GameState): SystemId[] =>
  state.board.systems.filter((s) =>
    contentsOf(state.figures, Location.system(s)).some((id) => {
      const f = parseFigureId(id)
      return f.color === 'free' && f.piece === 'City'
    }),
  )

/** `n` pieces of `color` from its reserve into `s`, the last `damaged` of them damaged. */
function bring(state: GameState, color: ColorId, s: SystemId, piece: string, n: number, damaged = 0): GameState {
  const reserve = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)
  if (reserve.length < n) throw new Error(`${color} has ${reserve.length} ${piece} in reserve`)
  let figures = state.figures
  const brought = reserve.slice(0, n)
  for (const id of brought) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: [...state.damaged, ...brought.slice(n - damaged)] }
}

/** Send everything in `s` home, fresh. */
function cleared(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  let damaged = state.damaged
  for (const id of contentsOf(state.figures, Location.system(s))) {
    figures = move(figures, id, Location.reserve(parseFigureId(id).color))
    damaged = damaged.filter((d) => d !== id)
  }
  return { ...state, figures, damaged }
}

/** Every ship of `faction` off the map, so that it controls nothing. */
function withdrawn(state: GameState, faction: FactionId): GameState {
  let figures = state.figures
  for (const s of state.board.systems) {
    for (const id of shipsIn(state, faction, s)) figures = move(figures, id, Location.reserve(faction))
  }
  return { ...state, figures }
}

/** Each player holding exactly what `held` gives it, and nothing where it gives nothing. */
function holding(state: GameState, held: Partial<Record<FactionId, readonly Resource[]>>): GameState {
  let tracker = state.resources
  // Everyone's slots emptied first, so the supply has the tokens to hand out.
  for (const f of state.factions) {
    for (const id of heldTokens(tracker, slotsOf(state, f))) {
      tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
    }
  }
  for (const f of state.factions) {
    const slots = slotsOf(state, f)
    ;(held[f] ?? []).forEach((r, i) => {
      tracker = move(tracker, supplyOf(tracker, r).at(-1)!, slots[i]!)
    })
  }
  return { ...state, resources: tracker }
}

/** The Imperial Trust holding exactly `resources`, taken from the supply. */
function entrusted(state: GameState, resources: readonly Resource[]): GameState {
  let tracker = state.resources
  for (const r of resources) tracker = move(tracker, supplyOf(tracker, r).at(-1)!, TRUST)
  return { ...state, resources: tracker }
}

const powered = (state: GameState, power: Partial<Record<FactionId, number>>): GameState => ({
  ...state,
  power: { ...state.power, ...power },
})

// --- setup -------------------------------------------------------------------------------------

describe('the Founder\'s setup', () => {
  it('the Founder is the second fate built, and it is Fate Set 2', () => {
    expect(FATES[1]).toBe('founder')
    // The table's summary of what moves the marker is the web app's to check (`fates.test.ts`).
    expect(FATE.founder).toMatchObject({
      name: 'Founder',
      objective: 'Inspire Confidence in the Cause',
      set: 2,
      // The one card its setup gives, by the number printed on it.
      cards: [PARADE_FLEETS],
    })
  })

  it('gains Parade Fleets, and nothing else changes: the Founder starts a regent like everyone', () => {
    const state = founded()
    expect(fateOf(state, 'yellow')).toBe('founder')
    expect(securedBy(state, 'yellow')).toEqual([PARADE_FLEETS])
    expect(hasGuild(state, 'yellow', PARADE_FLEETS)).toBe(true)
    expect(state.lores['yellow'] ?? []).toEqual([])
    expect(campaignState(state).regents).toEqual(['red', 'yellow', 'blue', 'white'])
    // The tile is the first player's, as it is when no fate takes it.
    expect(campaignState(state).firstRegent).toBe('red')
    expect(standing(state, 'yellow')).toBe('Regent')
    expect(state.log).toContain('yellow is the Founder: Inspire Confidence in the Cause')
    expect(state.log).toContain('yellow gained Parade Fleets')
    expect(state.log).toContain('yellow\'s objective marker starts at 14')
    // The rivals set up their own fates, and none of them holds Parade Fleets.
    for (const f of ['red', 'blue', 'white'] as const) {
      expect(fateOf(state, f)).toBe(RIVALS[f])
      expect(securedBy(state, f)).not.toContain(PARADE_FLEETS)
    }
  })

  it('the objective marker starts at 18, 16 or 14 for two, three or four players', () => {
    expect(FOUNDER_OBJECTIVE).toEqual({ 2: 18, 3: 16, 4: 14 })
    expect(objectiveOf(afterSetup(3, 2, { red: 'founder' }).state, 'red')).toBe(18)
    expect(objectiveOf(afterSetup(3, 3, { blue: 'founder' }).state, 'blue')).toBe(16)
    expect(objectiveOf(afterSetup(3, 4, { white: 'founder' }).state, 'white')).toBe(14)
  })

  it('changes nothing else: the same seed places the same pieces and deals the same Court', () => {
    const plain = unfounded()
    const fated = founded()
    expect([...fated.figures.at]).toEqual([...plain.figures.at])
    expect(contentsOf(fated.courtCards, CourtPile.deck())).toEqual(contentsOf(plain.courtCards, CourtPile.deck()))
    // Parade Fleets is given from the Fate Set, and a game with no Founder has it nowhere.
    expect(contentsOf(fated.courtCards, CourtPile.deck())).not.toContain(PARADE_FLEETS)
    expect(plain.courtCards.at.has(PARADE_FLEETS)).toBe(false)
  })

  it('sits beside the Steward: each sets up its own, and the Steward takes the tile', () => {
    const state = afterSetup(5, 4, { red: 'founder', blue: 'steward' }).state
    expect(securedBy(state, 'red')).toEqual([PARADE_FLEETS])
    expect(campaignState(state).firstRegent).toBe('blue')
    expect(campaignState(state).objectives).toEqual({ red: 14, yellow: 10, blue: 14, white: 18 })
  })

  it('survives a save: the loaded game has the same Founder', () => {
    const o = options(3, 11, { blue: 'founder' })
    const played = afterSetup(11, 3, { blue: 'founder' })
    const again = replayGame(JSON.parse(JSON.stringify(o)) as typeof o, played.state.journal, registry)
    expect(fateOf(again.state, 'blue')).toBe('founder')
    expect(objectiveOf(again.state, 'blue')).toBe(16)
    expect(securedBy(again.state, 'blue')).toEqual([PARADE_FLEETS])
    expect(again.state.log).toEqual(played.state.log)
  })
})

// --- the objective -----------------------------------------------------------------------------

/** The chapter scored with the ambitions as `declared`, each won by whoever holds most. */
function scored(state: GameState, ambitions: readonly ('Tycoon' | 'Keeper')[] = []): GameState {
  const marker = state.ambitionable[0]!
  const declared = ambitions.map((ambition) => ({ ambition, marker, round: 1 }))
  // At the act's end, through the choice of fate for Act II.
  return chooseOn(advance({ ...state, declared }, { type: 'ambition/score' }, registry), registry).state
}

/** Yellow an Outlaw with nothing on the map, so that what it controls is what a test gives it. */
function exile(): { state: GameState; planets: SystemId[]; gate: SystemId } {
  const state = withdrawn(outlawed(founded(), 'yellow'), 'yellow')
  return {
    state,
    planets: state.board.systems.filter((id) => !system(id).isGate),
    gate: state.board.systems.find((id) => system(id).isGate)!,
  }
}

describe('the Founder\'s objective', () => {
  it('Inspire Confidence in the Cause: 3 for each ambition won as an Outlaw, whatever it paid', () => {
    const { state } = exile()
    // Two Relics: the Advocate's Guild Overseers is a Relic card.
    const rich = holding(state, { yellow: ['Material', 'Material', 'Relic', 'Relic'], red: ['Material'] })
    const one = scored(rich, ['Tycoon'])
    expect(one.ambitionWins.map((w) => `${w.faction} ${w.ambition}`)).toEqual(['yellow Tycoon'])
    expect(objectiveOf(one, 'yellow')).toBe(11)
    expect(one.log).toContain('yellow advanced their objective 3 for winning Tycoon: 11 to go')

    const two = scored(rich, ['Tycoon', 'Keeper'])
    expect(two.ambitionWins.map((w) => w.faction)).toEqual(['yellow', 'yellow'])
    expect(objectiveOf(two, 'yellow')).toBe(8)
  })

  it('does not move for a win while the Founder is a Regent', () => {
    const state = withdrawn(founded(), 'yellow')
    const after = scored(holding(state, { yellow: ['Material', 'Material'] }), ['Tycoon'])
    expect(after.ambitionWins.map((w) => w.faction)).toEqual(['yellow'])
    expect(objectiveOf(after, 'yellow')).toBe(14)
  })

  it('does not move for second place, for a tie, or for a rival\'s win', () => {
    const { state } = exile()
    // Parade Fleets is a Fuel card, so the Founder counts one more toward Tycoon than it holds.
    const second = scored(holding(state, { yellow: ['Material'], red: ['Material', 'Material', 'Material'] }), ['Tycoon'])
    expect(second.ambitionWins.map((w) => w.faction)).toEqual(['red'])
    expect(objectiveOf(second, 'yellow')).toBe(14)
    // And red's Merchant League is a Fuel card.
    const tied = scored(holding(state, { yellow: ['Material'], red: ['Material'] }), ['Tycoon'])
    expect(tied.ambitionWins).toEqual([])
    expect(objectiveOf(tied, 'yellow')).toBe(14)
  })

  it('Defy the Empire\'s Grip: at the end of a chapter, 1 for each system controlled as an Outlaw', () => {
    const { state, planets, gate } = exile()
    let held = state
    for (const s of [planets[0]!, planets[1]!, gate]) held = bring(cleared(held, s), 'yellow', s, 'Ship', 1)
    const after = scored(held)
    expect(objectiveOf(after, 'yellow')).toBe(11)
    expect(after.log).toContain(
      'yellow advanced their objective 3 for the systems they control as an Outlaw: 11 to go',
    )
    // The chapter ended and the next began: this is every chapter's end, not the act's alone.
    expect(after.chapter).toBe(held.chapter + 1)
  })

  it('a system is controlled with the most fresh ships there, and never under a fresh Imperial ship', () => {
    const { state, planets } = exile()
    const [alone, outnumbered, level, worn, imperial, lapsed] = planets
    let s = state
    // One ship and nobody else: controlled.
    s = bring(cleared(s, alone!), 'yellow', alone!, 'Ship', 1)
    // Two against red's three: red's.
    s = bring(bring(cleared(s, outnumbered!), 'yellow', outnumbered!, 'Ship', 2), 'red', outnumbered!, 'Ship', 3)
    // Two against two: nobody's.
    s = bring(bring(cleared(s, level!), 'yellow', level!, 'Ship', 2), 'blue', level!, 'Ship', 2)
    // Three, two of them damaged, against red's two fresh: red's.
    s = bring(bring(cleared(s, worn!), 'yellow', worn!, 'Ship', 3, 2), 'red', worn!, 'Ship', 2)
    // Four under one fresh Imperial ship: the Empire's.
    s = bring(bring(cleared(s, imperial!), 'yellow', imperial!, 'Ship', 4), 'empire', imperial!, 'Ship', 1)
    // One beside a damaged Imperial ship, which holds nothing for the Empire: controlled.
    s = bring(bring(cleared(s, lapsed!), 'yellow', lapsed!, 'Ship', 1), 'empire', lapsed!, 'Ship', 1, 1)
    expect(objectiveOf(scored(s), 'yellow')).toBe(12)
  })

  it('does not move for systems while the Founder is a Regent', () => {
    const base = withdrawn(founded(), 'yellow')
    const s = base.board.systems.find((id) => !system(id).isGate)!
    const after = scored(bring(cleared(base, s), 'yellow', s, 'Ship', 3))
    expect(objectiveOf(after, 'yellow')).toBe(14)
  })

  it('the rulebook\'s example: an Outlaw who wins 2 ambitions and controls 3 systems advances 9', () => {
    const { state, planets } = exile()
    // Two Relics to Guild Overseers' one.
    let s = holding(state, { yellow: ['Material', 'Relic', 'Relic'] })
    for (const id of planets.slice(0, 3)) s = bring(cleared(s, id), 'yellow', id, 'Ship', 1)
    const after = scored(s, ['Tycoon', 'Keeper'])
    expect(objectiveOf(after, 'yellow')).toBe(5)
    // The wins are counted before the map is read.
    const moves = after.log.filter((l) => l.startsWith('yellow advanced their objective'))
    expect(moves).toEqual([
      'yellow advanced their objective 3 for winning Tycoon: 11 to go',
      'yellow advanced their objective 3 for winning Keeper: 8 to go',
      'yellow advanced their objective 3 for the systems they control as an Outlaw: 5 to go',
    ])
  })

  it('stops at 0, where the objective is complete', () => {
    const { state, planets } = exile()
    let s = withCampaignState(state, { objectives: { yellow: 2 } })
    for (const id of planets.slice(0, 4)) s = bring(cleared(s, id), 'yellow', id, 'Ship', 1)
    const after = scored(s)
    expect(objectiveOf(after, 'yellow')).toBe(0)
    expect(after.log).toContain('yellow advanced their objective 2 for the systems they control as an Outlaw: 0 to go')
    expect(after.log.filter((l) => l === 'yellow completed their objective')).toHaveLength(1)
  })

  it('a rival Outlaw\'s systems move no marker, and the Steward\'s does not read the map', () => {
    const base = afterSetup(5, 4, { yellow: 'founder', red: 'steward' }).state
    const s = base.board.systems.find((id) => !system(id).isGate)!
    const after = scored(bring(cleared(outlawed(base, 'blue'), s), 'blue', s, 'Ship', 2))
    expect(campaignState(after).objectives).toEqual(campaignState(base).objectives)
  })

  it('the act ends by resolving the fate: a failure costs the marker\'s space in Power, below 0 if need be', () => {
    const { state, planets } = exile()
    const last = { ...bring(cleared(state, planets[0]!), 'yellow', planets[0]!, 'Ship', 1), chapter: 3 }
    const short = scored(last)
    // The act is over, and the game stops before Act II.
    expect(short.log).toContain('Act I is over')
    // The whole of the marker's space, whatever yellow had: Power can go below 0 (rulebook p28).
    expect(short.log).toContain('yellow, the Founder, failed their objective by 13 and lost 13 Power')
    expect(short.power['yellow']).toBe((last.power['yellow'] ?? 0) - 13)
    expect(scored(withCampaignState(last, { objectives: { ...campaignState(last).objectives, yellow: 1 } })).log).toContain(
      'yellow, the Founder, completed their objective',
    )
  })
})

// --- Parade Fleets -----------------------------------------------------------------------------

const Parade = (faction: FactionId): Action => ({ type: 'campaign/parade', faction, then: STOP })

describe('Parade Fleets', () => {
  it('acts when its holder declares an ambition, and for nobody else\'s declaration', () => {
    const state = founded()
    expect(CAMPAIGN_HOOKS.afterDeclare!(state, 'yellow', STOP)).toEqual({
      type: 'campaign/parade',
      faction: 'yellow',
      then: STOP,
    })
    // White's fate, the Partisan's, adds nothing to a declaration. (Red's Merchant League does.)
    expect(CAMPAIGN_HOOKS.afterDeclare!(state, 'white', STOP)).toBeUndefined()
    // And with no Founder in the game nobody holds the card.
    for (const f of SEATS) expect(CAMPAIGN_HOOKS.afterDeclare!(unfounded(), f, STOP)?.type).not.toBe('campaign/parade')
  })

  it('a real declaration leads to it: the Founder leads, declares, and is offered the Free cities', () => {
    // Red is first to lead in every game, so red is the Founder here.
    let offered: RuleResult | undefined
    for (let seed = 1; seed <= 20 && offered === undefined; seed++) {
      const start = afterSetup(seed, 4, RED_FOUNDER)
      for (const lead of asked(start).filter((a) => a.type === 'turn/lead')) {
        const led = applyExternal(start, lead, registry)
        const declare = asked(led).find((a) => a.type === 'ambition/declare')
        if (declare === undefined) continue
        offered = applyExternal(led, declare, registry)
        expect(offered.state.declared).toHaveLength(1)
        break
      }
    }
    if (offered === undefined) throw new Error('no seed let red declare on the first lead')
    const cities = freeCities(offered.state)
    expect(cities.length).toBeGreaterThan(0)
    expect(prompt(offered)).toBe('Parade Fleets: place 2 ships at a Free city')
    expect(asked(offered).map((a) => a.type)).toEqual([...cities.map(() => 'campaign/parade-place'), 'action/skip'])
    expect(asked(offered).slice(0, -1).map((a) => a['system'])).toEqual(cities)

    // Placed, then asked about the Empire.
    const placed = applyExternal(offered, asked(offered)[0]!, registry)
    expect(labels(placed)).toEqual(['Become an Outlaw', 'Stay a Regent'])
    const left = applyExternal(placed, asked(placed)[0]!, registry)
    expect(isRegent(left.state, 'red')).toBe(false)
    expect(left.continue.kind).toBe('ask')
    // Red was the First Regent and nobody has any Power yet, so red says who takes the tile.
    expect(asked(left).map((a) => a.type)).toEqual(Array(3).fill('campaign/first-regent'))
    const on = applyExternal(left, asked(left)[0]!, registry)
    expect(campaignState(on.state).firstRegent).toBe('yellow')
    // And then the Prelude the declaration was headed for, as if no card had spoken.
    expect(asked(on).every((a) => a['faction'] === 'red')).toBe(true)
    expect(asked(on).map((a) => a.type)).toContain('turn/prelude-done')
  })

  it('offers every system with a Free city, wherever its holder stands there, and a way to place none', () => {
    const state = founded()
    const cities = freeCities(state)
    const r = run(state, Parade('yellow'))
    expect(labels(r)).toEqual([...cities.map((s) => `Place 2 ships in ${s}`), 'Place no ships'])
    // A Free city under the Empire's ships, or a rival's, is a Free city all the same.
    const s = cities[0]!
    const guarded = bring(bring(state, 'empire', s, 'Ship', 1), 'red', s, 'Ship', 2)
    expect(labels(run(guarded, Parade('yellow')))).toEqual(labels(r))
    // A system whose Free city is gone is not offered.
    const gone = cleared(state, s)
    expect(asked(run(gone, Parade('yellow'))).map((a) => a['system'])).not.toContain(s)
    // A Free starport is not a Free city: a system with the one and not the other is not offered.
    const port = state.board.systems.find((id) => !cities.includes(id))!
    const harbored = bring(state, 'free', port, 'Starport', 1)
    expect(asked(run(harbored, Parade('yellow'))).map((a) => a['system'])).not.toContain(port)
  })

  it('places 2 fresh ships from the supply in the system chosen', () => {
    const state = founded()
    const s = freeCities(state)[0]!
    const before = shipsIn(state, 'yellow', s).length
    const placed = choose(run(state, Parade('yellow')), `Place 2 ships in ${s}`)
    const now = shipsIn(placed.state, 'yellow', s)
    expect(now).toHaveLength(before + 2)
    expect(supply(placed.state, 'yellow')).toBe(supply(state, 'yellow') - 2)
    expect(now.filter((id) => placed.state.damaged.includes(id))).toEqual([])
    expect(placed.state.log).toContain(`yellow placed 2 ships at the Free city in ${s} (Parade Fleets)`)
  })

  it('places the one ship a holder has left, and says one', () => {
    const base = founded()
    const s = freeCities(base)[0]!
    const elsewhere = base.board.systems.find((id) => !freeCities(base).includes(id))!
    const state = bring(base, 'yellow', elsewhere, 'Ship', supply(base, 'yellow') - 1)
    const r = run(state, Parade('yellow'))
    expect(prompt(r)).toBe('Parade Fleets: place 1 ship at a Free city')
    const placed = choose(r, `Place 1 ship in ${s}`)
    expect(supply(placed.state, 'yellow')).toBe(0)
    expect(placed.state.log).toContain(`yellow placed 1 ship at the Free city in ${s} (Parade Fleets)`)
  })

  it('then asks a Regent whether to become an Outlaw, whether ships were placed or not', () => {
    const state = founded()
    const r = run(state, Parade('yellow'))
    for (const after of [choose(r, labels(r)[0]!), choose(r, 'Place no ships')]) {
      expect(prompt(after)).toBe('Parade Fleets: you may become an Outlaw')
      expect(asked(after).map((a) => a.type)).toEqual(['campaign/leave-empire', 'action/skip'])
      expect(labels(after)).toEqual(['Become an Outlaw', 'Stay a Regent'])
    }
  })

  it('with no ship to place, or no Free city, the second half still stands', () => {
    const base = founded()
    const elsewhere = base.board.systems.find((id) => !freeCities(base).includes(id))!
    const shipless = run(bring(base, 'yellow', elsewhere, 'Ship', supply(base, 'yellow')), Parade('yellow'))
    expect(shipless.state.log.at(-1)).toBe('Parade Fleets: yellow has no ship to place')
    expect(labels(shipless)).toEqual(['Become an Outlaw', 'Stay a Regent'])

    let bare = base
    for (const s of freeCities(base)) bare = cleared(bare, s)
    const cityless = run(bare, Parade('yellow'))
    expect(cityless.state.log.at(-1)).toBe('Parade Fleets: there is no Free city on the map')
    expect(labels(cityless)).toEqual(['Become an Outlaw', 'Stay a Regent'])
  })

  it('staying leaves the Founder a Regent and the game goes on', () => {
    const state = founded()
    const stayed = choose(choose(run(state, Parade('yellow')), 'Place no ships'), 'Stay a Regent')
    expect(stopped(stayed)).toBe(true)
    expect(campaignState(stayed.state).regents).toEqual(campaignState(state).regents)
    expect(stayed.state.log).toEqual(state.log)
  })

  it('leaving makes the Founder an Outlaw and the game goes on', () => {
    const state = founded()
    const left = choose(choose(run(state, Parade('yellow')), 'Place no ships'), 'Become an Outlaw')
    expect(stopped(left)).toBe(true)
    expect(standing(left.state, 'yellow')).toBe('Outlaw')
    expect(campaignState(left.state).regents).toEqual(['red', 'blue', 'white'])
    expect(campaignState(left.state).firstRegent).toBe('red')
    expect(left.state.log.at(-1)).toBe('yellow became an Outlaw')
    // The card stays: it places ships on every declaration after.
    expect(hasGuild(left.state, 'yellow', PARADE_FLEETS)).toBe(true)
  })

  it('an Outlaw places ships and is asked nothing more', () => {
    const state = outlawed(founded(), 'yellow')
    const r = run(state, Parade('yellow'))
    expect(stopped(choose(r, labels(r)[0]!))).toBe(true)
    expect(stopped(choose(r, 'Place no ships'))).toBe(true)
  })

  it('is its holder\'s, whoever that is', () => {
    const base = founded()
    const state = { ...base, courtCards: move(base.courtCards, PARADE_FLEETS, CourtPile.secured('blue')) }
    expect(CAMPAIGN_HOOKS.afterDeclare!(state, 'yellow', STOP)).toBeUndefined()
    expect(CAMPAIGN_HOOKS.afterDeclare!(state, 'blue', STOP)).toMatchObject({ type: 'campaign/parade', faction: 'blue' })
    const left = choose(choose(run(state, Parade('blue')), 'Place no ships'), 'Become an Outlaw')
    expect(standing(left.state, 'blue')).toBe('Outlaw')
    // Leaving as someone else's fate does nothing for the Founder's objective.
    expect(objectiveOf(left.state, 'yellow')).toBe(14)
  })

  it('refuses a system with no Free city', () => {
    const state = founded()
    const s = state.board.systems.find((id) => !freeCities(state).includes(id))!
    expect(() => run(state, { type: 'campaign/parade-place', faction: 'yellow', system: s, then: STOP })).toThrow(
      `there is no Free city in ${s}`,
    )
  })
})

// --- leaving the Empire ------------------------------------------------------------------------

const Leave = (faction: FactionId): Action => ({ type: 'campaign/leave-empire', faction, then: STOP })

describe('leaving the Empire', () => {
  it('a regent who is not the First leaves, and the tile and the Trust stay where they are', () => {
    const state = entrusted(founded(), ['Material', 'Relic'])
    const left = run(state, Leave('blue'))
    expect(stopped(left)).toBe(true)
    expect(campaignState(left.state).regents).toEqual(['red', 'yellow', 'white'])
    expect(campaignState(left.state).firstRegent).toBe('red')
    expect(trustTokens(left.state)).toEqual(trustTokens(state))
    expect(left.state.power).toEqual(state.power)
  })

  it('the First Regent gives the tile to the regent with the most Power, and the Trust stays', () => {
    const state = powered(entrusted(founded(), ['Material', 'Relic']), { red: 9, yellow: 2, blue: 5, white: 4 })
    const left = run(state, Leave('red'))
    expect(stopped(left)).toBe(true)
    expect(campaignState(left.state).firstRegent).toBe('blue')
    expect(campaignState(left.state).regents).toEqual(['yellow', 'blue', 'white'])
    expect(left.state.log.slice(-2)).toEqual(['red became an Outlaw', 'red gave the First Regent tile to blue'])
    expect(trustTokens(left.state)).toEqual(trustTokens(state))
    expect(left.state.power).toEqual(state.power)
  })

  it('an outlaw with more Power than any regent is not in line for it', () => {
    const state = powered(outlawed(founded(), 'white'), { red: 1, yellow: 2, blue: 3, white: 9 })
    expect(campaignState(run(state, Leave('red')).state).firstRegent).toBe('blue')
  })

  it('regents tied for the most Power: the first in turn order takes the tile (base rulebook p22)', () => {
    const state = { ...powered(founded(), { red: 0, yellow: 4, blue: 1, white: 4 }), rulesVersion: RULES_VERSION }
    const heir = (initiativeOrder: readonly FactionId[]): FactionId | undefined => {
      const left = run({ ...state, initiativeOrder }, Leave('red'))
      expect(stopped(left)).toBe(true)
      return campaignState(left.state).firstRegent
    }
    expect(heir(['red', 'yellow', 'blue', 'white'])).toBe('yellow')
    expect(heir(['blue', 'white', 'red', 'yellow'])).toBe('white')
  })

  it('under the rules before, the one leaving chooses among the tied', () => {
    const state = { ...powered(founded(), { red: 0, yellow: 4, blue: 1, white: 4 }), rulesVersion: 41 }
    const tied = run(state, Leave('red'))
    expect(prompt(tied)).toBe('Regents are tied for the most Power: who takes the First Regent tile?')
    expect(tied.continue.kind === 'ask' && tied.continue.faction).toBe('red')
    expect(labels(tied)).toEqual(['Give the First Regent tile to yellow', 'Give the First Regent tile to white'])
    // While the question stands the tile is in nobody's hands, and red is already out.
    expect(campaignState(tied.state).firstRegent).toBeUndefined()
    expect(standing(tied.state, 'red')).toBe('Outlaw')
    const given = choose(tied, 'Give the First Regent tile to white')
    expect(stopped(given)).toBe(true)
    expect(campaignState(given.state).firstRegent).toBe('white')
  })

  it('and at the start of a game every rival regent is tied, and all are offered', () => {
    const tied = run(founded(), Leave('red'))
    expect(labels(tied).map((l) => l.split(' ').at(-1))).toEqual(['yellow', 'blue', 'white'])
  })

  it('the last regent out returns the Trust to the supply and loses a Power for each resource', () => {
    const base = powered(entrusted(outlawed(founded(), 'yellow', 'blue', 'white'), ['Material', 'Relic', 'Relic']), {
      red: 7,
      yellow: 5,
    })
    const relics = supplyOf(base.resources, 'Relic').length
    const left = run(base, Leave('red'))
    expect(stopped(left)).toBe(true)
    expect(campaignState(left.state).regents).toEqual([])
    expect(campaignState(left.state).firstRegent).toBeUndefined()
    expect(trustTokens(left.state)).toEqual([])
    expect(supplyOf(left.state.resources, 'Relic')).toHaveLength(relics + 2)
    expect(left.state.power['red']).toBe(4)
    expect(left.state.power['yellow']).toBe(5)
    expect(left.state.log.slice(-4)).toEqual([
      'red became an Outlaw',
      'The Empire has no regents: the First Regent tile returned to the supply',
      'The Imperial Trust\'s 3 resources returned to the supply',
      'red lost 3 power',
    ])
  })

  it('loses a Power for each resource, below 0 if need be, and none for an empty Trust', () => {
    const alone = outlawed(founded(), 'yellow', 'blue', 'white')
    const poor = run(powered(entrusted(alone, ['Fuel', 'Fuel']), { red: 1 }), Leave('red'))
    expect(poor.state.power['red']).toBe(-1)
    expect(poor.state.log.at(-2)).toBe('The Imperial Trust\'s 2 resources returned to the supply')

    const one = run(powered(entrusted(alone, ['Fuel']), { red: 6 }), Leave('red'))
    expect(one.state.power['red']).toBe(5)
    expect(one.state.log.at(-2)).toBe('The Imperial Trust\'s 1 resource returned to the supply')

    const empty = run(powered(alone, { red: 6 }), Leave('red'))
    expect(empty.state.power['red']).toBe(6)
    expect(empty.state.log.at(-1)).toBe('The Empire has no regents: the First Regent tile returned to the supply')
  })

  it('a regent who is not the First, leaving last but one, dissolves nothing', () => {
    const state = entrusted(outlawed(founded(), 'blue', 'white'), ['Material'])
    const left = run(state, Leave('yellow'))
    expect(campaignState(left.state).firstRegent).toBe('red')
    expect(trustTokens(left.state)).toHaveLength(1)
  })

  it('the Steward leaving buries Imperial Authority', () => {
    const state = afterSetup(5, 4, { yellow: 'steward' }).state
    const left = run(powered(state, { blue: 3 }), Leave('yellow'))
    expect(left.state.lores['yellow']).toEqual([])
    expect(left.state.log).toContain('yellow is an Outlaw: Imperial Authority was buried in the Court deck')
    expect(campaignState(left.state).firstRegent).toBe('blue')
  })

  it('Parade Fleets tells a First Regent what leaving sets off', () => {
    const state = afterSetup(5, 4, RED_FOUNDER).state
    const ask = (s: GameState): string => prompt(choose(run(s, Parade('red')), 'Place no ships'))
    expect(ask(state)).toBe('Parade Fleets: you may become an Outlaw (the First Regent tile passes on)')
    const alone = outlawed(state, 'yellow', 'blue', 'white')
    expect(ask(alone)).toBe('Parade Fleets: you may become an Outlaw (the Empire is left with no regents)')
    expect(ask(entrusted(alone, ['Relic', 'Fuel']))).toBe(
      'Parade Fleets: you may become an Outlaw (the Empire is left with no regents, and you lose 2 power for the Imperial Trust)',
    )
  })

  it('a First Regent Founder who leaves by the card hands the tile on', () => {
    const state = powered(afterSetup(5, 4, RED_FOUNDER).state, { white: 2 })
    const left = choose(choose(run(state, Parade('red')), 'Place no ships'), 'Become an Outlaw')
    expect(stopped(left)).toBe(true)
    expect(campaignState(left.state).firstRegent).toBe('white')
    expect(standing(left.state, 'red')).toBe('Outlaw')
  })

  it('refuses an outlaw who would leave, and a tile given to one', () => {
    const state = outlawed(founded(), 'blue')
    expect(() => run(state, Leave('blue'))).toThrow('blue is not a regent')
    expect(() =>
      run(state, { type: 'campaign/first-regent', faction: 'red', to: 'blue', then: STOP }),
    ).toThrow('blue is not a regent, and cannot be the First')
  })

  it('refuses to expel the First Regent, whose own leaving is not an edict\'s to order', () => {
    expect(() =>
      run(founded(), { type: 'campaign/expel', faction: 'red', payer: 'red', then: STOP }),
    ).toThrow('the First Regent cannot be expelled')
  })

  it('an Empire nobody governs resolves no Edicts', () => {
    const left = run(outlawed(founded(), 'yellow', 'blue', 'white'), Leave('red'))
    const edicts = advance(left.state, { type: 'campaign/edicts', then: STOP }, registry)
    expect(edicts.state.log.at(-1)).toBe('Edicts: the Empire has no First Regent to govern it')
    expect(stopped(edicts)).toBe(true)
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games with a Founder', () => {
  it('the marker only moves down, the Empire always adds up, and every save replays', () => {
    let paraded = 0
    let left = 0
    let advanced = 0
    let handed = 0

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 12; seed++) {
        const founder = SEATS[seed % players]!
        const fates = { [founder]: 'founder' as const }
        const o = options(players, seed, fates)
        let r = afterSetup(seed, players, fates)
        let marker = FOUNDER_OBJECTIVE[players]!

        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          // Lean on declarations and on the card, which the objective needs. One seed in four stays.
          const chosen =
            ask.actions.find((a) => a.type === 'campaign/parade-place') ??
            (seed % 4 !== 0 ? ask.actions.find((a) => a.type === 'campaign/leave-empire') : undefined) ??
            ((seed + i) % 3 === 0 ? ask.actions.find((a) => a.type === 'ambition/declare') : undefined) ??
            pool[(seed * 7 + i * 13) % pool.length]!
          if (chosen.type === 'campaign/parade-place') paraded += 1
          if (chosen.type === 'campaign/leave-empire') left += 1
          if (chosen.type === 'campaign/first-regent') handed += 1
          const wasRegent = isRegent(r.state, founder)
          r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's

          const { state } = r
          const campaign = campaignState(state)
          // Every player has a marker, and the Founder's never climbs.
          expect(Object.keys(campaign.objectives).sort()).toEqual([...state.factions].sort())
          const now = objectiveOf(state, founder)!
          expect(now).toBeLessThanOrEqual(marker)
          expect(now).toBeGreaterThanOrEqual(0)
          // It moves only for an Outlaw.
          if (now < marker) {
            expect(wasRegent).toBe(false)
            advanced += marker - now
          }
          marker = now
          // Whoever holds the tile is a regent, and while there are regents one of them holds it,
          // except in the moment the one leaving is choosing between them.
          const { firstRegent, regents } = campaign
          if (firstRegent !== undefined) expect(regents).toContain(firstRegent)
          const choosing = r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type === 'campaign/first-regent')
          if (regents.length > 0 && !choosing) expect(firstRegent).toBeDefined()
          if (regents.length === 0) expect(trustTokens(state)).toEqual([])
          // Parade Fleets is one player's until a Fuel outrage discards it: never two's. It is
          // protected, so nothing else takes it. The Intermission scraps the discard pile. An
          // Advocate's Recover may attach it from there to a Court card, to be secured with it, and
          // then the Intermission clears it into the Court deck with the rest of the Court.
          const holders = state.factions.filter((f) => hasGuild(state, f, PARADE_FLEETS))
          expect(holders.length).toBeLessThanOrEqual(1)
          const after = actPowerOf(state) !== undefined
          const where = locationOf(state.courtCards, PARADE_FLEETS)
          if (holders.length === 0 && where?.startsWith('court:attached:') !== true) {
            expect(after ? [COURT_SCRAP, CourtPile.deck()] : [CourtPile.discard()]).toContain(where)
          }
        }

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    }

    // The games do reach the fate: ships are paraded, the Empire is left and the marker moves.
    expect(paraded).toBeGreaterThan(10)
    expect(left).toBeGreaterThan(10)
    expect(advanced).toBeGreaterThan(10)
    expect(handed).toBeGreaterThanOrEqual(0)
  })
})
