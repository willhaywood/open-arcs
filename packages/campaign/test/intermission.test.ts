/**
 * The Intermission after Resolve Fate (campaign rulebook p28-29): Clear Court, Clear Pieces,
 * Repair & Destroy Pieces, the fleet for a player with nothing on the map, and Shift Initiative &
 * Power, when Act I ends, each step its own action.
 */

import {
  CourtPile,
  Location,
  RESOURCES,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  courtSlots,
  move,
  parseFigureId,
  parseResourceToken,
  perform,
  phantomHolding,
  register,
  slotsOf,
  startGame,
  supplyOf,
  system,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COUNCIL_SLOT,
  COURT_SCRAP,
  LEAGUE,
  TRUST,
  actPowerOf,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

import { chooseOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const FOUR: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate', white: 'admiral' }

/**
 * A game set up under the development option, so the draw at the Intermission's end deals the whole
 * set and every player has a choice to make: with four "B" fates built, a table of four is dealt
 * only those, one each (`next-act.test.ts`).
 */
function afterSetup(players = 4, seed = 5): GameState {
  const fates = players === 4 ? FOUR : {}
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, fates), dev: { dealUnbuiltFates: true } })
  let r: RuleResult = startGame(options, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/**
 * The last chapter's win check, with every objective complete so no Power is lost to it, and each
 * fate player keeping their fate for Act II.
 */
function endAct(state: GameState): RuleResult {
  const done: Partial<Record<FactionId, number>> = {}
  for (const f of Object.keys(campaignState(state).objectives) as FactionId[]) done[f] = 0
  const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: done })
  return chooseOn(advance(last, { type: 'ambition/check-win' }, registry), registry)
}

/** The act is over, and the game stops before the next act's setup. */
const stopsBetweenActs = (r: RuleResult): boolean =>
  !r.state.isOver && r.continue.kind === 'ask' && r.continue.actions.every((a) => a.type === 'campaign/act-setup')

/** The first piece of a kind in a color's supply. */
function fromSupply(state: GameState, color: ColorId, piece: string): FigureId {
  const id = contentsOf(state.figures, Location.reserve(color)).find((f) => parseFigureId(f).piece === piece)
  if (id === undefined) throw new Error(`no ${color} ${piece} in the supply`)
  return id
}

/** Put pieces in a system, damaged or fresh. */
function put(state: GameState, s: SystemId, ids: readonly FigureId[], damaged = false): GameState {
  let figures = state.figures
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}

/** Every piece in a system sent back to its supply, so a test can lay the system out itself. */
function empty(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures, damaged: state.damaged.filter((id) => !contentsOf(state.figures, Location.system(s)).includes(id)) }
}

const lineStarting = (state: GameState, start: string): string | undefined => state.log.find((l) => l.startsWith(start))

/** The last chapter's win check, as `endAct` makes it, before it is checked. */
function lastChapter(state: GameState): GameState {
  const done: Partial<Record<FactionId, number>> = {}
  for (const f of Object.keys(campaignState(state).objectives) as FactionId[]) done[f] = 0
  return withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: done })
}

/** A player's pieces of the kinds given taken off the map, back to their supply and fresh. */
function strip(state: GameState, faction: FactionId, pieces: readonly string[]): GameState {
  const gone = state.board.systems.flatMap((s) =>
    contentsOf(state.figures, Location.system(s)).filter((id) => {
      const p = parseFigureId(id)
      return p.color === faction && pieces.includes(p.piece)
    }),
  )
  let figures = state.figures
  for (const id of gone) figures = move(figures, id, Location.reserve(faction))
  return { ...state, figures, damaged: state.damaged.filter((id) => !gone.includes(id)) }
}

/** A player's pieces of a kind on the map. */
const onTheMap = (state: GameState, faction: FactionId, piece: string): FigureId[] =>
  state.board.systems.flatMap((s) =>
    contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === faction && parseFigureId(id).piece === piece),
  )

const GATES = (state: GameState): SystemId[] => state.board.systems.filter((s) => system(s).isGate)

describe('Clear Court', () => {
  it('returns the Court cards and what is attached to them to the deck, keeps the Council, sends the agents home and scraps the discard pile', () => {
    let state = afterSetup()
    const row = courtSlots(4)
    const dealt = row.map((n) => contentsOf(state.courtCards, CourtPile.slot(n))[0]!)
    const [attached, discarded] = contentsOf(state.courtCards, CourtPile.deck()).slice(0, 2) as [string, string]
    let courtCards = register(state.courtCards, CourtPile.attached(2))
    courtCards = move(move(courtCards, attached, CourtPile.attached(2)), discarded, CourtPile.discard())
    const redAgent = fromSupply(state, 'red', 'Agent')
    const blueAgent = fromSupply(state, 'blue', 'Agent')
    const figures = move(move(state.figures, redAgent, Location.court(3)), blueAgent, Location.court(COUNCIL_SLOT))
    state = withCampaignState({ ...state, courtCards, figures }, { council: 'in session' })

    const r = endAct(state)
    expect(stopsBetweenActs(r)).toBe(true)
    const after = r.state
    for (const n of row) expect(contentsOf(after.courtCards, CourtPile.slot(n))).toEqual([])
    expect(contentsOf(after.courtCards, CourtPile.slot(COUNCIL_SLOT))).toEqual(['aid01'])
    expect(contentsOf(after.courtCards, CourtPile.attached(2))).toEqual([])
    expect(contentsOf(after.courtCards, CourtPile.deck())).toEqual(expect.arrayContaining([...dealt, attached]))
    expect(contentsOf(after.courtCards, CourtPile.discard())).toEqual([])
    expect(contentsOf(after.courtCards, COURT_SCRAP)).toEqual([discarded])
    for (const n of [COUNCIL_SLOT, ...row]) expect(contentsOf(after.figures, Location.court(n))).toEqual([])
    expect(contentsOf(after.figures, Location.reserve('red'))).toContain(redAgent)
    expect(contentsOf(after.figures, Location.reserve('blue'))).toContain(blueAgent)
    // The Council's face is Act II's setup to change.
    expect(campaignState(after).council).toBe('in session')
    expect(after.log).toContain(
      'Intermission: the Court is cleared. 5 cards back to the Court deck, 2 agents back to their players, ' +
        'and 1 card from the Court discard pile scrapped',
    )
  })
})

describe('Clear Pieces', () => {
  it('returns trophies and captives to their players, and frozen resources to the supply', () => {
    let state = afterSetup()
    const ship = fromSupply(state, 'yellow', 'Ship')
    const imperial = fromSupply(state, 'empire', 'Ship')
    const blight = fromSupply(state, 'blights', 'Blight')
    const agent = fromSupply(state, 'white', 'Agent')
    let figures = move(state.figures, ship, Location.trophies('red'))
    figures = move(move(figures, imperial, Location.trophies('red')), blight, Location.trophies('blue'))
    figures = move(figures, agent, Location.captives('yellow'))
    // The Magnate's Merchant League holds a Fuel, and the Imperial Trust a Material.
    const fuel = supplyOf(state.resources, 'Fuel')[0]!
    const material = supplyOf(state.resources, 'Material')[0]!
    const resources = move(move(state.resources, fuel, LEAGUE), material, TRUST)
    state = { ...state, figures, resources }

    const after = endAct(state).state
    for (const f of SEATS) {
      expect(contentsOf(after.figures, Location.trophies(f))).toEqual([])
      expect(contentsOf(after.figures, Location.captives(f))).toEqual([])
    }
    expect(contentsOf(after.figures, Location.reserve('yellow'))).toContain(ship)
    expect(contentsOf(after.figures, Location.reserve('empire'))).toContain(imperial)
    expect(contentsOf(after.figures, Location.reserve('blights'))).toContain(blight)
    expect(contentsOf(after.figures, Location.reserve('white'))).toContain(agent)
    expect(contentsOf(after.resources, LEAGUE)).toEqual([])
    expect(contentsOf(after.resources, TRUST)).toEqual([])
    expect(supplyOf(after.resources, 'Fuel')).toContain(fuel)
    expect(supplyOf(after.resources, 'Material')).toContain(material)
    expect(lineStarting(after, 'Intermission: trophies')).toBe(
      'Intermission: trophies and captives go back to their players: 1 yellow ship, 1 Imperial ship, 1 white agent and 1 Blight',
    )
    expect(after.log).toContain('Intermission: 2 frozen resources back to the supply')
    // The ambition boxes are a two-player rule.
    expect(lineStarting(after, 'Intermission: the ambition boxes')).toBeUndefined()
    expect(campaignState(after).imperialClusters).toEqual(campaignState(state).imperialClusters)
  })

  it('at two players, empties the ambition boxes back into the supply', () => {
    const state = afterSetup(2)
    const boxed = (s: GameState) => (['Tycoon', 'Tyrant', 'Warlord', 'Keeper', 'Empath'] as const).map((a) => phantomHolding(s, a))
    expect(boxed(state).reduce((a, b) => a + b)).toBe(6)
    const tokens = contentsOf(state.resources, ResourceSlot.ambitionBoxes())
    const after = endAct(state).state
    expect(boxed(after)).toEqual([0, 0, 0, 0, 0])
    for (const token of tokens) {
      expect(contentsOf(after.resources, ResourceSlot.supply(parseResourceToken(token).resource))).toContain(token)
    }
    expect(after.log).toContain('Intermission: the ambition boxes are emptied, 6 resources back to the supply')
  })
})

describe('Repair & Destroy Pieces', () => {
  it('repairs the Blight, destroys damaged ships and buildings, then the buildings with Blight and no ship', () => {
    let state = afterSetup()
    const [s1, s2, s3, s4] = state.board.systems.filter((s) => !s.endsWith('-Gate')).slice(0, 4) as [
      SystemId,
      SystemId,
      SystemId,
      SystemId,
    ]
    for (const s of [s1, s2, s3, s4]) state = empty(state, s)
    // s1: damaged Blight beside a red ship and city. The Blight is repaired and nothing goes.
    const b1 = fromSupply(state, 'blights', 'Blight')
    state = put(state, s1, [b1], true)
    const keep1 = [fromSupply(state, 'red', 'Ship')]
    state = put(state, s1, keep1)
    keep1.push(fromSupply(state, 'red', 'City'))
    state = put(state, s1, keep1.slice(1))
    // s2: Blight and a damaged yellow ship beside a Free city. The ship is destroyed, and then
    // the city has Blight and no ship beside it.
    const b2 = fromSupply(state, 'blights', 'Blight')
    state = put(state, s2, [b2])
    const yellowShip = fromSupply(state, 'yellow', 'Ship')
    state = put(state, s2, [yellowShip], true)
    const freeCity = fromSupply(state, 'free', 'City')
    state = put(state, s2, [freeCity])
    // s3: no Blight; a damaged blue starport and Imperial ship go, a fresh white ship stays.
    const starport = fromSupply(state, 'blue', 'Starport')
    state = put(state, s3, [starport], true)
    const imperial = fromSupply(state, 'empire', 'Ship')
    state = put(state, s3, [imperial], true)
    const whiteShip = fromSupply(state, 'white', 'Ship')
    state = put(state, s3, [whiteShip])
    // s4: Blight, an Imperial ship and a yellow city. An Imperial ship is a ship: the city stays.
    const b4 = fromSupply(state, 'blights', 'Blight')
    state = put(state, s4, [b4])
    const guard = fromSupply(state, 'empire', 'Ship')
    state = put(state, s4, [guard])
    const yellowCity = fromSupply(state, 'yellow', 'City')
    state = put(state, s4, [yellowCity])

    const after = endAct(state).state
    const at = (s: SystemId) => [...contentsOf(after.figures, Location.system(s))].sort()
    expect(at(s1)).toEqual([b1, ...keep1].sort())
    expect(after.damaged).not.toContain(b1)
    expect(at(s2)).toEqual([b2])
    expect(at(s3)).toEqual([whiteShip])
    expect(at(s4)).toEqual([b4, guard, yellowCity].sort())
    expect(contentsOf(after.figures, Location.reserve('free'))).toContain(freeCity)
    expect(contentsOf(after.figures, Location.reserve('blue'))).toContain(starport)
    expect(after.damaged.filter((id) => [yellowShip, starport, imperial].includes(id))).toEqual([])
    expect(lineStarting(after, 'Intermission: damaged pieces destroyed: ')).toContain('1 yellow ship')
    expect(lineStarting(after, 'Intermission: damaged pieces destroyed: ')).toContain('1 blue starport')
    expect(lineStarting(after, 'Intermission: damaged pieces destroyed: ')).toContain('1 Imperial ship')
    // Setup leaves Free cities beside Blight with no ship, and those go too.
    expect(lineStarting(after, 'Intermission: buildings in systems with Blight and no ships destroyed: ')).toMatch(/\d+ Free cit/)
  })

  it('asks a player to give up a resource when a city back in their supply covers its slot, then ends the act', () => {
    let state = afterSetup()
    // One of red's cities is blue's trophy; red's slots are all full.
    const city = state.board.systems
      .flatMap((s) => contentsOf(state.figures, Location.system(s)))
      .find((id) => parseFigureId(id).color === 'red' && parseFigureId(id).piece === 'City')!
    let resources = state.resources
    for (const slot of slotsOf(state, 'red')) {
      if (contentsOf(resources, slot).length > 0) continue
      const kind = RESOURCES.find((x) => supplyOf(resources, x).length > 0)!
      resources = move(resources, supplyOf(resources, kind)[0]!, slot)
    }
    state = {
      ...state,
      resources,
      figures: move(state.figures, city, Location.trophies('blue')),
      power: { red: 8, yellow: 2, blue: 0, white: 0 },
    }
    const full = slotsOf(state, 'red').length

    let r = endAct(state)
    expect(r.state.isOver).toBe(false)
    if (r.continue.kind !== 'ask') throw new Error('red was not asked')
    expect(r.continue.faction).toBe('red')
    expect(r.continue.prompt).toMatch(/can no longer hold every resource/)
    // The Power is not halved until every player's slots are settled.
    expect(r.state.power['red']).toBe(8)

    r = applyExternal(r, r.continue.actions.find((a) => a.type === 'resources/arrange-discard')!, registry)
    if (r.continue.kind === 'ask') r = applyExternal(r, r.continue.actions.find((a) => a.type === 'resources/arrange-done')!, registry)
    r = chooseOn(r, registry)
    expect(stopsBetweenActs(r)).toBe(true)
    expect(slotsOf(r.state, 'red').length).toBeLessThan(full)
    expect(r.state.power['red']).toBe(4)
  })
})

describe('Shift Initiative & Power', () => {
  it('gives the initiative to the player with the most Power, the earliest in turn order if level, then halves the Power', () => {
    const base = afterSetup()
    // Red and yellow are level. Yellow comes first in turn order, red first in seating.
    const state = { ...base, initiativeOrder: ['white', 'yellow', 'blue', 'red'] as FactionId[], power: { red: 7, yellow: 7, blue: 2, white: 1 } }
    const r = endAct(state)
    expect(r.state.initiativeOrder).toEqual(['yellow', 'blue', 'white', 'red'])
    expect(r.state.power).toEqual({ red: 4, yellow: 4, blue: 1, white: 1 })
    expect(r.state.log).toContain('Intermission: yellow has the most Power, 7, level with red and ahead in turn order, and takes the initiative')
    expect(r.state.log).toContain('Intermission: Power is halved: red 7 to 4, yellow 7 to 4, blue 2 to 1')
  })

  it('rounds to lose less, and leaves 1 Power or less alone', () => {
    const base = afterSetup()
    const r = endAct({ ...base, power: { red: 13, yellow: 6, blue: 3, white: 0 } })
    expect(r.state.power).toEqual({ red: 7, yellow: 3, blue: 2, white: 0 })
    const flat = endAct({ ...base, power: { red: 1, yellow: 0, blue: 1, white: 0 } })
    expect(flat.state.power).toEqual({ red: 1, yellow: 0, blue: 1, white: 0 })
    expect(flat.state.log).toContain('Intermission: nobody has more than 1 Power to halve')
  })

  it("names the act's leader by the Power before it was halved, and keeps it", () => {
    const base = afterSetup()
    // Yellow leads by 1; halving leaves them level with red.
    const r = endAct({ ...base, power: { red: 7, yellow: 8, blue: 0, white: 0 } })
    expect(r.state.power).toMatchObject({ red: 4, yellow: 4 })
    expect(actPowerOf(r.state)).toEqual({ red: 7, yellow: 8, blue: 0, white: 0 })
    // Yellow led the act, so holds the initiative and begins Act II.
    expect(stopsBetweenActs(r)).toBe(true)
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe('yellow')
    expect(r.state.log).toContain('Intermission: yellow has the most Power, 8, and takes the initiative')
  })
})

describe('the Intermission, a step at a time', () => {
  /** The act's end followed one action at a time, as the rules chain it, until one asks. */
  function walk(state: GameState): { actions: Action[]; result: RuleResult } {
    const actions: Action[] = []
    let r = perform(lastChapter(state), { type: 'ambition/check-win' }, registry)
    while (r.continue.kind === 'then') {
      actions.push(r.continue.action)
      r = perform(r.state, r.continue.action, registry)
    }
    return { actions, result: r }
  }

  it('resolves each fate in turn order, then clears, then looks for a fleet, then settles, then deals the fates', () => {
    const base = afterSetup()
    const { actions, result } = walk({ ...base, initiativeOrder: ['blue', 'white', 'red', 'yellow'] })
    expect(actions).toEqual([
      { type: 'campaign/resolve-fate', faction: 'blue' },
      { type: 'campaign/resolve-fate', faction: 'white' },
      { type: 'campaign/resolve-fate', faction: 'red' },
      { type: 'campaign/resolve-fate', faction: 'yellow' },
      { type: 'campaign/intermission-clear' },
      { type: 'campaign/intermission-fleet' },
      { type: 'campaign/intermission-settle' },
    ])
    if (result.continue.kind !== 'ask') throw new Error('nobody was asked to choose a fate')
    expect(result.continue.actions[0]!.type).toBe('campaign/choose-fate')
    // Each player's Resolution is logged in turn order, all before the Court is cleared.
    const at = (start: string) => result.state.log.findIndex((l) => l.startsWith(start))
    const order = ['blue, the Advocate', 'white, the Admiral', 'red, the Steward', 'yellow, the Magnate'].map(at)
    expect(order.every((n) => n >= 0)).toBe(true)
    expect([...order].sort((a, b) => a - b)).toEqual(order)
    expect(order[3]!).toBeLessThan(at('Intermission: the Court is cleared'))
  })

  it("resolves before it clears: the Magnate's card reads the Court discard pile before Clear Court scraps it", () => {
    const base = afterSetup()
    const state = { ...base, courtCards: move(base.courtCards, 'bc09', CourtPile.discard()) }
    const after = endAct(state).state
    const line = after.log.findIndex((l) => l.startsWith("yellow's Resolution: return ") && l.endsWith(' from the Court discard pile to the Court deck'))
    expect(line).toBeGreaterThanOrEqual(0)
    expect(line).toBeLessThan(after.log.findIndex((l) => l.startsWith('Intermission: the Court is cleared')))
    expect(contentsOf(after.courtCards, COURT_SCRAP)).toContain('bc09')
  })

  it('a player with no ships and no starports on the map places 3 fresh ships in the gate they choose; a player with a starport does not', () => {
    let state = strip(afterSetup(), 'red', ['Ship', 'Starport'])
    // Red keeps their cities, which do not hold the map. Blue has a starport and no ships.
    expect(onTheMap(state, 'red', 'City').length).toBeGreaterThan(0)
    state = strip(state, 'blue', ['Ship', 'Starport'])
    // Away from Blight, which would take a starport with no ship beside it at Repair & Destroy.
    const port = fromSupply(state, 'blue', 'Starport')
    const clear = state.board.systems.find(
      (s) => !contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).piece === 'Blight'),
    )!
    state = put(state, clear, [port])

    let r = advance(lastChapter(state), { type: 'ambition/check-win' }, registry)
    if (r.continue.kind !== 'ask') throw new Error('red was not asked')
    expect(r.continue.faction).toBe('red')
    expect(r.continue.prompt).toBe('You have no ships or starports on the map: place 3 fresh ships in a gate')
    // Any gate in play.
    expect(r.continue.actions.map((a) => a['system'])).toEqual(GATES(r.state))
    expect(r.continue.actions.every((a) => a.type === 'campaign/intermission-fleet-place')).toBe(true)
    // Not before the table is cleared, and not after the Power is halved.
    expect(lineStarting(r.state, 'Intermission: buildings in systems with Blight')).toBeDefined()
    expect(lineStarting(r.state, 'Intermission: Power is halved')).toBeUndefined()

    const gate = GATES(r.state)[0]!
    r = applyExternal(r, r.continue.actions.find((a) => a['system'] === gate)!, registry)
    const placed = onTheMap(r.state, 'red', 'Ship')
    expect(placed).toHaveLength(3)
    expect(contentsOf(r.state.figures, Location.system(gate))).toEqual(expect.arrayContaining(placed))
    expect(r.state.damaged.filter((id) => placed.includes(id))).toEqual([])
    expect(r.state.log).toContain(`Intermission: red has no ships or starports on the map and places 3 fresh ships in ${gate}`)

    // Blue is not asked: the fates are dealt next, and the act ends.
    if (r.continue.kind !== 'ask') throw new Error('nobody was asked to choose a fate')
    expect(r.continue.actions[0]!.type).toBe('campaign/choose-fate')
    expect(onTheMap(r.state, 'blue', 'Ship')).toEqual([])
    expect(stopsBetweenActs(chooseOn(r, registry))).toBe(true)
  })

  it('asks each player with nothing on the map in turn order', () => {
    let state = afterSetup()
    for (const f of ['red', 'white'] as FactionId[]) state = strip(state, f, ['Ship', 'Starport'])
    let r = advance(lastChapter({ ...state, initiativeOrder: ['white', 'yellow', 'blue', 'red'] }), { type: 'ambition/check-win' }, registry)
    const asked: FactionId[] = []
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/intermission-fleet-place') {
      asked.push(r.continue.faction)
      r = applyExternal(r, r.continue.actions[0]!, registry)
    }
    expect(asked).toEqual(['white', 'red'])
  })

  it('places the fleet after Repair & Destroy, which can leave a player with nothing', () => {
    let state = strip(afterSetup(), 'red', ['Starport'])
    const ships = onTheMap(state, 'red', 'Ship')
    expect(ships.length).toBeGreaterThan(0)
    state = { ...state, damaged: [...state.damaged, ...ships] }
    const r = advance(lastChapter(state), { type: 'ambition/check-win' }, registry)
    if (r.continue.kind !== 'ask') throw new Error('red was not asked')
    expect(r.continue.faction).toBe('red')
    expect(r.continue.actions[0]!.type).toBe('campaign/intermission-fleet-place')
    expect(lineStarting(r.state, 'Intermission: damaged pieces destroyed: ')).toContain(`${ships.length} red ship`)
  })

  it('places the fleet before the slots are settled', () => {
    let state = strip(afterSetup(), 'red', ['Ship', 'Starport'])
    // One of red's cities is blue's trophy, and red's slots are all full, as above.
    const city = onTheMap(state, 'red', 'City')[0]!
    let resources = state.resources
    for (const slot of slotsOf(state, 'red')) {
      if (contentsOf(resources, slot).length > 0) continue
      const kind = RESOURCES.find((x) => supplyOf(resources, x).length > 0)!
      resources = move(resources, supplyOf(resources, kind)[0]!, slot)
    }
    state = { ...state, resources, figures: move(state.figures, city, Location.trophies('blue')) }

    let r = advance(lastChapter(state), { type: 'ambition/check-win' }, registry)
    if (r.continue.kind !== 'ask') throw new Error('red was not asked')
    expect(r.continue.actions[0]!.type).toBe('campaign/intermission-fleet-place')
    r = applyExternal(r, r.continue.actions[0]!, registry)
    if (r.continue.kind !== 'ask') throw new Error('red was not asked to arrange')
    expect(r.continue.faction).toBe('red')
    expect(r.continue.prompt).toMatch(/can no longer hold every resource/)
  })
})

describe('before the act ends', () => {
  it('none of it happens', () => {
    const base = afterSetup()
    const r = advance({ ...base, chapter: 1, ambitionWins: [] }, { type: 'ambition/check-win' }, registry)
    expect(r.state.isOver).toBe(false)
    expect(actPowerOf(r.state)).toBeUndefined()
    expect(r.state.log.filter((l) => l.startsWith('Intermission:'))).toEqual([])
  })
})
