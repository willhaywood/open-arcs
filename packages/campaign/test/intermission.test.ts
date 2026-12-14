/**
 * The Intermission after Resolve Fate (campaign rulebook p28-29): Clear Court, Clear Pieces,
 * Repair & Destroy Pieces, and Shift Initiative & Power, when Act I ends.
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
  phantomHolding,
  register,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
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

function afterSetup(players = 4, seed = 5): GameState {
  const fates = players === 4 ? FOUR : {}
  let r: RuleResult = startGame(campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) }), registry)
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
    expect(r.state.isOver).toBe(true)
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
    expect(r.continue.kind).toBe('gameOver')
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
    expect(r.continue.kind === 'gameOver' && r.continue.winners).toEqual(['yellow'])
    expect(r.continue.kind === 'gameOver' && r.continue.reason).toMatch(/yellow leads with 8 power/)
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
