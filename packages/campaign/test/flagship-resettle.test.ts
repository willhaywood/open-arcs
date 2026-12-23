/**
 * The Flagship's Resettle (campaign rulebook p25; docs/30 section 4.4, PR T2; `flagship-resettle.ts`):
 * who is asked and when, the board cleared and a ship in the Flagship's place, the city and the
 * starport in open slots and over Free buildings, the ships up to 8, the slots settled, and Planting
 * Banners with a Flagship and without one.
 */

import {
  Location,
  RULES_VERSION,
  ResourceSlot,
  advance as engineAdvance,
  applyExternal as engineApplyExternal,
  contentsOf,
  freeSlots,
  move,
  parseFigureId,
  present,
  recordRulesVersion,
  slotsOf,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BoardSlot,
  FATE_ACTS,
  FATE_SETS,
  FLAGSHIP_RESETTLE_FROM,
  bannersInSupply,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipOf,
  flagshipSystem,
  plantable,
  withCampaignState,
} from '../src/index.js'
import type { FateId, Slot } from '../src/index.js'
import { FLAGSHIP_WATCH, checkFlagships, flagshipWatch } from './watch-flagships.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const FLAGSHIP_FATES = ['pathfinder', 'hegemon', 'planet-breaker', 'pirate'] as const
const registry = campaignRegistry().register(flagshipWatch)

const checked = (r: RuleResult): RuleResult => ({ ...r, state: checkFlagships(r.state) })
const applyExternal = (r: RuleResult, action: Action): RuleResult => checked(engineApplyExternal(r, action, registry))

const RESETTLE = 'campaign/flagship-resettle'
const KEEP = 'campaign/flagship-keep'
const BUILD = 'campaign/flagship-resettle-build'
const SHIP = 'campaign/flagship-resettle-ship'

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const types = (r: RuleResult): string[] => [...new Set(actions(r).map((a) => a.type))]
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)

function answered(r: RuleResult, type: string, also: (a: Action) => boolean = () => true): RuleResult {
  const answer = actions(r).find((a) => a.type === type && also(a))
  if (answer === undefined) throw new Error(`${type} is not offered, among: ${actions(r).map((a) => String(a['label'] ?? a.type)).join(' | ')}`)
  return applyExternal(r, answer)
}

/** A game of Act II with red a Flagship fate, its setup played through with the first of each option. */
function withFlagship(fate: FateId = 'hegemon', players = 4): GameState {
  const seats = SEATS.slice(0, players)
  const options = recordRulesVersion(
    campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats), dev: { dealUnbuiltFates: true } }),
  )
  let r: RuleResult = startGame({ ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }, registry)
  while (types(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!)
  const table = withCampaignState(
    { ...r.state, act: 2, chapter: 1 },
    { fates: { ...campaignState(r.state).fates, red: fate }, objectives: {} },
  )
  // The setup goes on to a step that asks something else of someone, where the game is left.
  let s = checked(FATE_ACTS[fate]![2]!.setUp(table, 'red', { type: 'campaign/act-arrange', faction: 'red' }))
  for (let i = 0; i < 20 && types(s)[0]!.startsWith('campaign/') && flagshipLeft(s); i++) s = applyExternal(s, actions(s)[0]!)
  expect(flagshipOf(s.state, 'red')).toBeDefined()
  return s.state
}
const flagshipLeft = (r: RuleResult): boolean => /flagship-place|pirate-|hegemon-|pathfinder-|planet-breaker-/.test(types(r)[0]!)

/** Act III's setup at red's fate, with red's new fate, every other seat a "C" fate, and red last. */
function setUpActThree(state: GameState, red: FateId = 'conspirator'): RuleResult {
  const others = FATE_SETS.C.filter((f) => f !== red)
  const fates = Object.fromEntries(state.factions.map((f, i) => [f, f === 'red' ? red : others[i]!]))
  const order = [...state.factions.filter((f) => f !== 'red'), 'red' as const]
  const table = withCampaignState({ ...state, act: 3, chapter: 0, initiativeOrder: order }, { fates, objectives: {} })
  return checked(engineAdvance(table, { type: 'campaign/act-fate-setup', faction: 'red' }, registry))
}

const at = (state: GameState, where: string, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, where).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })
const inSystem = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] => at(state, Location.system(s), color, piece)
const inSupply = (state: GameState, piece: string): FigureId[] => at(state, Location.reserve('red'), 'red', piece)
const onMap = (state: GameState, color: ColorId, piece: string): number =>
  state.board.systems.reduce((n, s) => n + inSystem(state, s, color, piece).length, 0)

/** `n` of red's pieces of a kind moved from its supply to a location. */
function sent(state: GameState, piece: string, where: string, n = 1): GameState {
  let figures = state.figures
  const from = inSupply(state, piece)
  if (from.length < n) throw new Error(`red has ${from.length} ${piece} in their supply, not ${n}`)
  for (const id of from.slice(0, n)) figures = move(figures, id, where)
  return { ...state, figures }
}

/** Every one of red's pieces of a kind left in its supply given to yellow as Trophies. */
function without(state: GameState, piece: string, keep = 0): GameState {
  let figures = state.figures
  for (const id of inSupply(state, piece).slice(keep)) figures = move(figures, id, Location.trophies('yellow'))
  return { ...state, figures }
}

/** Every empty slot on the map filled with a Free city from the supply, or a made one. */
function filled(state: GameState): GameState {
  let figures = state.figures
  const free = (['City', 'Starport'] as const).flatMap((piece) => at(state, Location.reserve('free'), 'free', piece))
  const rivals = (['yellow', 'blue', 'white'] as const).flatMap((f) =>
    (['City', 'Starport'] as const).flatMap((piece) => at(state, Location.reserve(f), f, piece)),
  )
  const spare = [...free, ...rivals]
  for (const s of state.board.systems) {
    for (let n = freeSlots(state, s); n > 0; n--) {
      const id = spare.shift()
      if (id === undefined) throw new Error('no building is left to fill the map with')
      figures = move(figures, id, Location.system(s))
    }
  }
  return { ...state, figures }
}

describe('who is asked to Resettle', () => {
  for (const fate of FLAGSHIP_FATES) {
    it(`asks a former ${fate} with a "C" fate, before that fate's setup, and once`, () => {
      const r = setUpActThree(withFlagship(fate))
      expect(types(r)).toEqual([RESETTLE, KEEP])
      expect(r.continue.kind === 'ask' && r.continue.faction).toBe('red')
      expect(prompt(r)).toBe('Resettle: trade your Flagship for a ship, a city and a starport, and ships up to 8, or keep it')
      expect(r.state.log.some((l) => l.includes('is not built for Act III'))).toBe(false)
      const kept = answered(r, KEEP)
      expect(kept.state.log).toContain('red kept their Flagship')
      expect(kept.state.log).toContain('Act III setup: the Conspirator is not built for Act III, so red plays it inert: no setup and no objective')
      expect(types(kept)).not.toContain(RESETTLE)
    })
  }

  it('keeps the Flagship and all that is on its board when it is refused', () => {
    const state = withFlagship('pirate')
    const kept = answered(setUpActThree(state), KEEP).state
    expect(flagshipSystem(kept, 'red')).toBe(flagshipSystem(state, 'red'))
    expect(boardPieces(kept, 'red')).toEqual(boardPieces(state, 'red'))
  })

  it('does not ask a player who kept their "B" fate, or one with no Flagship', () => {
    const state = withFlagship('hegemon')
    expect(types(setUpActThree(state, 'hegemon'))).not.toContain(RESETTLE)
    expect(flagshipOf(state, 'yellow')).toBeUndefined()
    const table = setUpActThree(state).state
    const yellow = engineAdvance(table, { type: 'campaign/act-fate-setup', faction: 'yellow' }, registry)
    // Yellow has none and is passed over, down to red, who has one.
    expect(yellow.continue.kind === 'ask' && yellow.continue.faction).toBe('red')
  })

  it('asks from its own rules version, and under the one before it keeps the Flagship', () => {
    expect(FLAGSHIP_RESETTLE_FROM).toBe(34)
    expect(RULES_VERSION).toBeGreaterThanOrEqual(FLAGSHIP_RESETTLE_FROM)
    const old = setUpActThree({ ...withFlagship('hegemon'), rulesVersion: FLAGSHIP_RESETTLE_FROM - 1 })
    expect(types(old)).not.toContain(RESETTLE)
    expect(flagshipOf(old.state, 'red')).toBeDefined()
  })
})

describe('the Flagship and its board', () => {
  it('clears every Upgrade and Armor to the supply, repaired, and leaves a fresh ship where it stood', () => {
    const base = withFlagship('pirate')
    // Armor on the Hull's Upgrade, a city, and one piece damaged.
    let state = sent(base, 'City', BoardSlot.upgrade('red', 'hull'))
    state = sent(state, 'City', BoardSlot.armor('red', 'hull'))
    const built = boardPieces(state, 'red')
    state = { ...state, damaged: [...state.damaged, built[0]!.id] }
    const s = flagshipSystem(state, 'red')!
    const before = { ships: inSystem(state, s, 'red', 'Ship').length, cities: inSupply(state, 'City').length, ports: inSupply(state, 'Starport').length }
    const r = answered(setUpActThree(state), RESETTLE)

    expect(built).toHaveLength(4)
    expect(flagshipOf(r.state, 'red')).toBeUndefined()
    expect(flagshipSystem(r.state, 'red')).toBeUndefined()
    expect(boardPieces(r.state, 'red')).toEqual([])
    for (const { id } of built) expect(r.state.figures.at.get(id)).toBe(Location.reserve('red'))
    expect(r.state.damaged).not.toContain(built[0]!.id)
    expect(inSupply(r.state, 'City')).toHaveLength(before.cities + 2)
    expect(inSupply(r.state, 'Starport')).toHaveLength(before.ports + 2)
    const ships = inSystem(r.state, s, 'red', 'Ship')
    expect(ships).toHaveLength(before.ships + 1)
    expect(r.state.damaged).not.toContain(ships.at(-1))
    expect(contentsOf(r.state.figures, Location.system(s)).some((id) => parseFigureId(id).piece === 'Flagship')).toBe(false)
    expect(r.state.log).toContain(`red Resettled their Flagship in ${s}: a ship stands there in its place`)
    expect(r.state.log).toContain("red's Flagship board was cleared: 4 of its slots, back to their supply")
  })

  it('leaves no ship when the supply has none, and says so', () => {
    const state = without(withFlagship('hegemon'), 'Ship')
    const s = flagshipSystem(state, 'red')!
    const r = answered(setUpActThree(state), RESETTLE)
    expect(onMap(r.state, 'red', 'Ship')).toBe(onMap(state, 'red', 'Ship'))
    expect(r.state.log).toContain(`red Resettled their Flagship in ${s}: no ship was left in their supply to stand there`)
  })
})

describe('the city and the starport', () => {
  it('offers both in every system with an empty slot, wherever it is, and then the one left', () => {
    let r = answered(setUpActThree(withFlagship('hegemon')), RESETTLE)
    const open = r.state.board.systems.filter((s) => freeSlots(r.state, s) > 0)
    expect(types(r)).toEqual([BUILD])
    expect(prompt(r)).toBe('Resettle: place a city and a starport, each in an empty building slot')
    expect(actions(r).map((a) => `${a['system']} ${a['piece']}`)).toEqual(open.flatMap((s) => [`${s} City`, `${s} Starport`]))
    // A planet where red has nothing and controls nothing.
    const far = open.find((s) => !present(r.state, 'red', s))!
    expect(far).toBeDefined()
    r = answered(r, BUILD, (a) => a['system'] === far && a['piece'] === 'Starport')
    const [port] = inSystem(r.state, far, 'red', 'Starport')
    expect(port).toBeDefined()
    expect(r.state.damaged).not.toContain(port)
    expect(r.state.log).toContain(`red placed a starport in ${far}`)
    expect(prompt(r)).toBe('Resettle: place a city, in an empty building slot')
    expect(actions(r).every((a) => a['piece'] === 'City')).toBe(true)
    r = answered(r, BUILD)
    expect(types(r)).not.toContain(BUILD)
    expect([onMap(r.state, 'red', 'City'), onMap(r.state, 'red', 'Starport')]).toEqual([1, 1])
  })

  it('reads the map after the first, so a last empty slot is not offered twice', () => {
    // Every slot filled, and one emptied again, by a Free building sent home.
    const full = filled(withFlagship('hegemon'))
    const s = full.board.systems.find((x) => inSystem(full, x, 'free').length > 0)!
    const gone = inSystem(full, s, 'free')[0]!
    const one = { ...full, figures: move(full.figures, gone, Location.reserve('free')), damaged: full.damaged.filter((id) => id !== gone) }
    let r = answered(setUpActThree(one), RESETTLE)
    expect(new Set(actions(r).map((a) => a['system']))).toEqual(new Set([s]))
    expect(actions(r).every((a) => a['replaces'] === undefined)).toBe(true)
    r = answered(r, BUILD, (a) => a['piece'] === 'City')
    expect(actions(r).every((a) => a.type === BUILD && a['piece'] === 'Starport' && a['replaces'] !== undefined)).toBe(true)
  })

  it('replaces a Free building only while no slot on the map is empty, and sends it home repaired', () => {
    const base = filled(withFlagship('hegemon'))
    const s = base.board.systems.find((x) => inSystem(base, x, 'free', 'City').length > 0)!
    const free = inSystem(base, s, 'free', 'City')[0]!
    // Damaged, and beside the slots, as a Cloud City made Free is.
    const state: GameState = { ...base, damaged: [...base.damaged.filter((id) => id !== free), free], unslotted: [...base.unslotted, free] }
    // Its slot is empty with the Cloud City beside it, so that slot is filled first.
    const full = filled(state)
    let r = answered(setUpActThree(full), RESETTLE)
    expect(prompt(r)).toBe('Resettle: place a city and a starport, each for a Free building, as no slot is empty')
    expect(actions(r).every((a) => parseFigureId(a['replaces'] as FigureId).color === 'free')).toBe(true)
    const pick = actions(r).find((a) => a['replaces'] === free && a['piece'] === 'Starport')!
    expect(pick['label']).toBe(`Place Starport in ${s} for a damaged Free City`)
    r = applyExternal(r, pick)
    const port = inSystem(r.state, s, 'red', 'Starport')[0]!
    expect(r.state.figures.at.get(free)).toBe(Location.reserve('free'))
    expect(r.state.damaged).not.toContain(free)
    expect(r.state.damaged).not.toContain(port)
    expect(r.state.unslotted).toContain(port)
    expect(r.state.unslotted).not.toContain(free)
    expect(r.state.log).toContain(`red placed a starport in ${s}, in place of a Free city`)
    expect(prompt(r)).toBe('Resettle: place a city, for a Free building, as no slot is empty')
  })

  it('places neither with no slot and no Free building, and only what the supply has', () => {
    const full = filled(withFlagship('hegemon'))
    let figures = full.figures
    // Every Free building on the map swapped for a rival's: the slots stay full.
    const free = full.board.systems.flatMap((s) => inSystem(full, s, 'free').map((id) => [s, id] as const))
    const rivals = (['yellow', 'blue', 'white'] as const).flatMap((f) => [...at(full, Location.reserve(f), f, 'City'), ...at(full, Location.reserve(f), f, 'Starport')])
    expect(rivals.length).toBeGreaterThanOrEqual(free.length)
    for (const [i, [s, id]] of free.entries()) figures = move(move(figures, id, Location.reserve('free')), rivals[i]!, Location.system(s))
    const none = answered(setUpActThree({ ...full, figures }), RESETTLE)
    expect(types(none)).not.toContain(BUILD)
    expect(none.state.log).toContain('No building slot is empty and no Free building is on the map, so red does not place a city and a starport')

    const noCity = answered(setUpActThree(without(withFlagship('hegemon'), 'City')), RESETTLE)
    expect(noCity.state.log).toContain('red has not a city in their supply to place')
    expect(actions(noCity).every((a) => a.type === BUILD && a['piece'] === 'Starport')).toBe(true)
  })
})

describe('the ships up to 8', () => {
  /** Red Resettled, with its buildings placed in the first systems offered. */
  function built(state: GameState): RuleResult {
    let r = answered(setUpActThree(state), RESETTLE)
    while (types(r)[0] === BUILD) r = answered(r, BUILD)
    return r
  }

  it('places a ship at a time in systems with a Loyal piece, the new buildings among them, until 8 are on the map', () => {
    let r = built(withFlagship('hegemon'))
    const start = onMap(r.state, 'red', 'Ship')
    expect(start).toBeLessThan(8)
    for (let n = start; n < 8; n++) {
      expect(prompt(r)).toBe(`Resettle: place a ship in a system with your pieces (${n} of 8 on the map)`)
      expect(actions(r).map((a) => a['system'])).toEqual(r.state.board.systems.filter((s) => present(r.state, 'red', s)))
      r = answered(r, SHIP, (a) => inSystem(r.state, a['system'] as SystemId, 'red', 'Starport').length > 0)
    }
    expect(onMap(r.state, 'red', 'Ship')).toBe(8)
    expect(types(r)).not.toContain(SHIP)
    expect(r.state.log.some((l) => /red placed a fresh ship in .*: 8 of 8 on the map/.test(l))).toBe(true)
    expect(r.state.log).toContain('Act III setup: the Conspirator is not built for Act III, so red plays it inert: no setup and no objective')
  })

  it('asks for none with 8 on the map, damaged ones counted, and stops when the supply is empty', () => {
    const state = withFlagship('hegemon')
    const s = flagshipSystem(state, 'red')!
    const eight = sent(state, 'Ship', Location.system(s), 8 - onMap(state, 'red', 'Ship'))
    const worn = { ...eight, damaged: [...new Set([...eight.damaged, ...inSystem(eight, s, 'red', 'Ship')])] }
    expect(types(built(worn))).not.toContain(SHIP)

    // Two ships in the supply and none on the map: one for the Flagship, and one to place.
    let figures = state.figures
    for (const x of state.board.systems) for (const id of inSystem(state, x, 'red', 'Ship')) figures = move(figures, id, Location.reserve('red'))
    let r = built(without({ ...state, figures, damaged: state.damaged.filter((id) => parseFigureId(id).color !== 'red') }, 'Ship', 2))
    expect(onMap(r.state, 'red', 'Ship')).toBe(1)
    r = answered(r, SHIP)
    expect(types(r)).not.toContain(SHIP)
    expect(r.state.log).toContain('red has no ship left in their supply to place, with 2 on the map')
  })
})

describe("the player's resource slots", () => {
  it('are settled at the end of it, when the cities gone home cover one that holds a resource', () => {
    let state = withFlagship('hegemon')
    const rows: readonly Slot[] = ['tractor', 'control', 'crane', 'hull']
    for (const slot of rows) state = sent(state, 'City', BoardSlot.upgrade('red', slot))
    const slots = slotsOf(state, 'red')
    const last = slots.at(-1)!
    const fuel = contentsOf(state.resources, ResourceSlot.supply('Fuel'))[0]!
    state = { ...state, resources: move(state.resources, fuel, last) }

    let r = answered(setUpActThree(state), RESETTLE)
    expect(slotsOf(r.state, 'red')).not.toContain(last)
    while (types(r)[0] === BUILD || types(r)[0] === SHIP) r = answered(r, types(r)[0]!)
    // One city is on the map, and four were on the board: the last slot is covered.
    expect(slotsOf(r.state, 'red')).not.toContain(last)
    expect(types(r)).toEqual(['resources/arrange-move'])
    expect(actions(r).some((a) => a['token'] === fuel)).toBe(true)
    expect(r.state.log.some((l) => l.includes('is not built for Act III'))).toBe(false)
  })
})

describe('Planting Banners', () => {
  const PLANET: SystemId = '5-Hex'

  /** Red's Flagship alone at a planet. */
  function alone(state: GameState): GameState {
    let figures = state.figures
    for (const id of contentsOf(figures, Location.system(PLANET))) {
      const { piece, color } = parseFigureId(id)
      if (piece !== 'Flagship') figures = move(figures, id, Location.reserve(color))
    }
    return { ...state, figures: move(figures, flagshipOf(state, 'red')!, Location.system(PLANET)) }
  }

  it('stays with a Hegemon who takes another fate and keeps the Flagship', () => {
    const kept = answered(setUpActThree(alone(withFlagship('hegemon'))), KEEP).state
    expect(campaignState(kept).fates.red).toBe('conspirator')
    expect(plantable(kept, 'red')).toBe(PLANET)
    // Under the version before, it left with the fate.
    expect(plantable({ ...kept, rulesVersion: 33 }, 'red')).toBeUndefined()
  })

  it('is scrapped as its holder Resettles, with Banners still in their supply', () => {
    const r = answered(setUpActThree(alone(withFlagship('hegemon'))), RESETTLE)
    expect(r.state.log).toContain('red has no Flagship, so Planting Banners was scrapped')
    expect(bannersInSupply(r.state, 'red').length).toBeGreaterThan(0)
    expect(plantable(r.state, 'red')).toBeUndefined()
    const pirate = answered(setUpActThree(withFlagship('pirate')), RESETTLE)
    expect(pirate.state.log.some((l) => l.includes('Planting Banners'))).toBe(false)
    // A Flagship that never was the Hegemon's plants nothing.
    expect(plantable(answered(setUpActThree(alone(withFlagship('pirate'))), KEEP).state, 'red')).toBeUndefined()
  })
})
