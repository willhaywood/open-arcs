/**
 * The Hegemon in Act II (Fate 10, `hegemon.ts`), PR H3 of docs/26. Its setup, with the replenish
 * at the Flagship and the scrap of 4; Planting Banners, a Prelude action at the Flagship's planet;
 * the Banner as a piece, harmed, repaired, taken as a Trophy and paid for at Warlord, and destroyed
 * at the Intermission; Song of the Banner's lanes, Call Spirits and Call Bodies; the objective at a
 * chapter's end; and the Resolution card. What it carries into Act III, and a Hegemon kept for it,
 * are `happy-hosts.test.ts`'s.
 */

import {
  Continue as C,
  Location,
  SONG_OF_THE_BANNER,
  advance as engineAdvance,
  applyExternal as engineApplyExternal,
  connectedSystems,
  contentsOf,
  countResource,
  figureId,
  move,
  parseFigureId,
  parseResourceToken,
  perform,
  register,
  slotsOf,
  startGame,
  system as systemInfo,
  targetsAt,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleRegistry, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BANNERS,
  BANNERS_OF_HEGEMONY,
  FATE,
  FATE_ACTS,
  HEGEMON_OBJECTIVE,
  PLANTING_BANNERS,
  bannerLanes,
  bannerScore,
  bannersAt,
  bannersInSupply,
  bannersOnMap,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipOf,
  flagshipSystem,
  isBuilt,
  objectiveOf,
  plantable,
  withCampaignState,
} from '../src/index.js'
import { FLAGSHIP_WATCH, checkFlagships, flagshipWatch } from './watch-flagships.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry()
  .register({
    id: 'test-terminal',
    perform: (state: GameState, action: Action) =>
      action.type === 'test/stop'
        ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
        : unhandled(state),
  })
  .register(flagshipWatch)

const checked = (r: RuleResult): RuleResult => ({ ...r, state: checkFlagships(r.state) })
const advance = (state: GameState, action: Action, by: RuleRegistry = registry): RuleResult => checked(engineAdvance(state, action, by))
const applyExternal = (r: RuleResult, action: Action, by: RuleRegistry = registry): RuleResult => checked(engineApplyExternal(r, action, by))

const SCRAP = 'campaign/hegemon-scrap'
const PLANT = 'campaign/hegemon-plant'

/** A game through Act I's setup, each player taking the first building offered. */
function afterSetup(players = 4): RuleResult {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame({ ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!)
  }
  return r
}

/** A table in Act II with red the Hegemon, before its setup: Act I's opening map, made Act II's. */
function table(players = 4): GameState {
  const { state } = afterSetup(players)
  return withCampaignState(
    { ...state, act: 2, chapter: 1, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'hegemon' }, objectives: {} },
  )
}

/** The Hegemon's setup, called as the act's setup calls it, and going on to a stop. */
const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult => FATE_ACTS.hegemon[2]!.setUp(state, faction, STOP)

/** The answer to the question asked, chosen by a test of the option. */
function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('nothing is asked')
  const answer = r.continue.actions.find(pick)
  if (answer === undefined) {
    throw new Error(`not offered, among: ${r.continue.actions.map((a) => String(a['label'] ?? a.type)).join(' | ')}`)
  }
  return applyExternal(r, answer)
}
const ofType = (type: string, also: (a: Action) => boolean = () => true) => (a: Action): boolean => a.type === type && also(a)
const offered = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : [])
const asks = (r: RuleResult, type: string): Action[] => (r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === type) : [])
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const at = (s: SystemId) => (a: Action): boolean => a['system'] === s

const figures = (state: GameState, where: string, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, where).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })
const inSystem = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] =>
  figures(state, Location.system(s), color, piece)
const inSupply = (state: GameState, color: ColorId, piece: string): FigureId[] => figures(state, Location.reserve(color), color, piece)

/** A player's ships on the map, the Flagship not counted. */
const shipsOnMap = (state: GameState, color: ColorId): number =>
  state.board.systems.reduce((n, s) => n + inSystem(state, s, color, 'Ship').length, 0)

/** Every piece in a system sent back to its own supply. A Flagship has none to go to, and stays. */
function emptied(state: GameState, s: SystemId): GameState {
  let next = state.figures
  const gone = contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece !== 'Flagship')
  for (const id of gone) next = move(next, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures: next, damaged: state.damaged.filter((id) => !gone.includes(id)) }
}

/** `n` of a color's pieces of a kind moved from its supply to a system. */
function sent(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let next = state.figures
  const from = inSupply(state, color, piece)
  if (from.length < n) throw new Error(`${color} has ${from.length} ${piece} in their supply, not ${n}`)
  for (const id of from.slice(0, n)) next = move(next, id, Location.system(s))
  return { ...state, figures: next }
}

/** All but `keep` of a color's pieces of a kind in its supply taken out of the game. */
function scrapped(state: GameState, color: ColorId, piece: string, keep: number): GameState {
  let next = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  for (const id of inSupply(state, color, piece).slice(keep)) next = move(next, id, Location.scrap())
  return { ...state, figures: next }
}

/** Every one of a color's ships on the map sent back to its supply. */
function grounded(state: GameState, color: ColorId): GameState {
  let next = state.figures
  for (const s of state.board.systems) for (const id of inSystem(state, s, color, 'Ship')) next = move(next, id, Location.reserve(color))
  return { ...state, figures: next, damaged: state.damaged.filter((id) => next.at.get(id)?.startsWith('system:') === true) }
}

/** Every slot of a player's emptied back to the supply. */
function stripped(state: GameState, faction: FactionId): GameState {
  let resources = state.resources
  for (const slot of slotsOf(state, faction)) {
    for (const token of contentsOf(resources, slot)) resources = move(resources, token, `supply:${parseResourceToken(token).resource}`)
  }
  return { ...state, resources }
}

const held = (state: GameState, faction: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, faction), r)

/** Red's Flagship moved to a system, as a move would. */
const flown = (state: GameState, s: SystemId, faction: FactionId = 'red'): GameState => ({
  ...state,
  figures: move(state.figures, flagshipOf(state, faction)!, Location.system(s)),
})

/** A Banner of red's supply planted at `s`, as Planting Banners would. */
function planted(state: GameState, s: SystemId, faction: FactionId = 'red'): GameState {
  const banner = bannersInSupply(state, faction)[0]
  if (banner === undefined) throw new Error(`${faction} has no Banner left`)
  return { ...state, figures: move(state.figures, banner, Location.system(s)) }
}

/** Red as the Hegemon, set up through its Flagship and its scrap, each taking the first offered. */
function hegemon(players = 4): GameState {
  let r = answered(setUp(table(players)), ofType('campaign/flagship-place'))
  while (asks(r, SCRAP).length > 0) r = answered(r, ofType(SCRAP))
  expect(stopped(r)).toBe(true)
  return r.state
}

/** A Prelude, as a played card opens it. */
const prelude = (state: GameState, faction: FactionId = 'red'): RuleResult =>
  advance({ ...state, current: faction }, { type: 'turn/prelude', faction, suit: 'Mobilization', pips: 2 })

/** A standard action taken, as a pip opens it. */
const taking = (state: GameState, action: string, faction: FactionId = 'red'): RuleResult =>
  advance({ ...state, current: faction }, { type: 'action/take', faction, action, then: STOP })

/*
 * Planets of the map at every table. 5-Hex and 2-Hex are in different clusters and not next to
 * each other; 5-Hex is a Psionic planet and 2-Hex a Relic one.
 */
const HERE: SystemId = '5-Hex'
const THERE: SystemId = '2-Hex'

describe('the Hegemon is built for Act II', () => {
  it('has an entry for Act II and none for Act I, and a table to read', () => {
    expect(isBuilt('hegemon', 2)).toBe(true)
    expect(isBuilt('hegemon', 1)).toBe(false)
    expect(FATE.hegemon.objective).toBe('Plant Banners of the New Order')
    expect(FATE.hegemon.cards).toEqual([SONG_OF_THE_BANNER])
    expect(FATE.hegemon.laws).toEqual([{ id: BANNERS_OF_HEGEMONY, name: 'Banners of Hegemony' }])
    expect(FATE.hegemon.abilities).toEqual([{ id: PLANTING_BANNERS, name: 'Planting Banners' }])
  })
})

describe("the Hegemon's setup", () => {
  it('starts the objective marker at 14 at any table', () => {
    for (const players of [2, 3, 4]) expect(objectiveOf(setUp(table(players)).state, 'red')).toBe(14)
    expect(HEGEMON_OBJECTIVE).toEqual({ 2: 14, 3: 14, 4: 14 })
  })

  it('gives Song of the Banner and the 8 Banners, and asks where the Flagship goes', () => {
    const r = setUp(table())
    expect(r.state.lores.red).toContain(SONG_OF_THE_BANNER)
    expect(bannersInSupply(r.state, 'red')).toHaveLength(BANNERS)
    expect(BANNERS).toBe(8)
    expect(offered(r).every((t) => t === 'campaign/flagship-place')).toBe(true)
    expect(r.state.log).toContain(
      'red gained Planting Banners, 8 Banners and Song of the Banner, and the Banners of Hegemony law is in force',
    )
  })

  it('places a fresh starport on the Defense Array and one on the Slipstream Drive', () => {
    const state = hegemon()
    const pieces = boardPieces(state, 'red')
    expect(pieces.map((p) => [p.slot, p.row, parseFigureId(p.id).piece]).sort()).toEqual([
      ['defense', 'upgrade', 'Starport'],
      ['slipstream', 'upgrade', 'Starport'],
    ])
    expect(pieces.every((p) => !p.damaged)).toBe(true)
  })

  it('replenishes to 6 Loyal ships on the map with fresh ships at the Flagship, then scraps 4', () => {
    // Red down to 2 ships on the map before the setup.
    const base = table()
    let state = grounded(base, 'red')
    const home = base.board.systems.find((s) => inSystem(base, s, 'red').length > 0)!
    state = sent(state, 'red', 'Ship', home, 2)
    let r = answered(setUp(state), ofType('campaign/flagship-place', at(home)))
    const flag = flagshipSystem(r.state, 'red')!
    expect(shipsOnMap(r.state, 'red')).toBe(6)
    expect(inSystem(r.state, flag, 'red', 'Ship').filter((id) => !r.state.damaged.includes(id))).toHaveLength(6)
    expect(r.state.log).toContain(`red placed 4 fresh ships at their Flagship in ${flag}: 6 of 6 on the map`)
    // Then the scrap, a ship at a time, from the supply or the map.
    const supply = inSupply(r.state, 'red', 'Ship').length
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe('Hegemon: scrap 4 Loyal ships from your supply or the map')
    expect(asks(r, SCRAP).map((a) => a['label'])).toEqual(['Scrap a ship from your supply', `Scrap a fresh ship in ${flag}`])
    r = answered(r, ofType(SCRAP, (a) => a['label'] === 'Scrap a ship from your supply'))
    r = answered(r, ofType(SCRAP, (a) => a['label'] === `Scrap a fresh ship in ${flag}`))
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe('Hegemon: scrap 2 Loyal ships from your supply or the map')
    r = answered(r, ofType(SCRAP))
    r = answered(r, ofType(SCRAP))
    expect(stopped(r)).toBe(true)
    expect(contentsOf(r.state.figures, Location.scrap()).filter((id) => parseFigureId(id).color === 'red')).toHaveLength(4)
    expect(inSupply(r.state, 'red', 'Ship').length + shipsOnMap(r.state, 'red')).toBe(supply + 6 - 4)
  })

  it('places none with 6 on the map already, and what the supply holds when it is short', () => {
    const full = answered(setUp(table()), ofType('campaign/flagship-place'))
    expect(shipsOnMap(full.state, 'red')).toBeGreaterThanOrEqual(6)
    expect(full.state.log.some((l) => /places none at their Flagship/.test(l))).toBe(true)

    const base = scrapped(grounded(table(), 'red'), 'red', 'Ship', 3)
    const short = answered(setUp(base), ofType('campaign/flagship-place'))
    expect(shipsOnMap(short.state, 'red')).toBe(3)
    expect(short.state.log.some((l) => /placed 3 fresh ships at their Flagship in .*: 3 of 6 on the map; their supply had no more/.test(l))).toBe(true)
  })

  it('scraps what there is when fewer than 4 ships are left anywhere, and never the Flagship', () => {
    const base = scrapped(grounded(table(), 'red'), 'red', 'Ship', 2)
    let r = answered(setUp(base), ofType('campaign/flagship-place'))
    while (asks(r, SCRAP).length > 0) {
      expect(asks(r, SCRAP).every((a) => parseFigureId(String(a['figure'])).piece === 'Ship')).toBe(true)
      r = answered(r, ofType(SCRAP))
    }
    expect(stopped(r)).toBe(true)
    expect(r.state.log).toContain('red has no Loyal ship left in their supply or on the map to scrap')
    expect(flagshipOf(r.state, 'red')).toBeDefined()
  })
})

describe('Planting Banners', () => {
  /** Red the Hegemon with its Flagship alone at `s`, a planet. */
  const alone = (s: SystemId = HERE): GameState => flown(emptied(hegemon(), s), s)

  it('places a Banner at the Flagship\'s planet in the Prelude, and goes back to the Prelude', () => {
    const r = prelude(alone())
    expect(asks(r, PLANT).map((a) => a['label'])).toEqual([`Planting Banners: place a Banner at ${HERE}`])
    const done = answered(r, ofType(PLANT))
    expect(bannersAt(done.state, HERE)).toHaveLength(1)
    expect(bannersInSupply(done.state, 'red')).toHaveLength(BANNERS - 1)
    expect(done.state.log).toContain(`red planted a Banner at ${HERE}: 1 Banner on the map`)
    expect(offered(done)).toContain('turn/prelude-discard')
    expect(offered(done)).not.toContain(PLANT)
  })

  it('may be taken again in the same Prelude once the Flagship stands at another planet', () => {
    let r = answered(prelude(alone()), ofType(PLANT))
    const moved = flown(emptied(r.state, THERE), THERE)
    r = answered(prelude(moved), ofType(PLANT))
    expect(bannersOnMap(r.state)).toBe(2)
  })

  it('is not offered at a gate, where a Banner is, or with no Banner left', () => {
    const gate = flown(emptied(hegemon(), '5-Gate'), '5-Gate')
    expect(plantable(gate, 'red')).toBeUndefined()
    expect(plantable(planted(alone(), HERE), 'red')).toBeUndefined()
    let none = alone()
    for (let i = 0; i < BANNERS; i++) none = planted(none, THERE)
    expect(bannersInSupply(none, 'red')).toHaveLength(0)
    expect(plantable(none, 'red')).toBeUndefined()
  })

  it("is blocked by another color's ship or building, Free and Imperial ones too, and not by Blight", () => {
    const base = alone()
    expect(plantable(base, 'red')).toBe(HERE)
    expect(plantable(sent(base, 'yellow', 'Ship', HERE), 'red')).toBeUndefined()
    expect(plantable(sent(base, 'yellow', 'City', HERE), 'red')).toBeUndefined()
    expect(plantable(sent(base, 'free', 'City', HERE), 'red')).toBeUndefined()
    expect(plantable(sent(base, 'empire', 'Ship', HERE), 'red')).toBeUndefined()
    expect(plantable(sent(base, 'blights', 'Blight', HERE), 'red')).toBe(HERE)
    // Red's own ships are Loyal and do not block it.
    expect(plantable(sent(base, 'red', 'Ship', HERE, 2), 'red')).toBe(HERE)
  })

  it("is the Hegemon's alone, and goes on in Act III for who plays the fate on", () => {
    const base = alone()
    expect(plantable({ ...base, act: 3 }, 'red')).toBe(HERE)
    expect(plantable(withCampaignState(base, { fates: { ...campaignState(base).fates, red: 'pirate' } }), 'red')).toBeUndefined()
    expect(() => advance(base, { type: PLANT, faction: 'red', system: THERE, then: STOP })).toThrow(/cannot plant a Banner at/)
  })
})

describe('a Banner in battle', () => {
  /** A Banner of red's alone at HERE, with yellow's ships beside it, yellow to play. */
  function field(yellow = 2): GameState {
    const base = planted(emptied(hegemon(), HERE), HERE)
    return { ...sent(base, 'yellow', 'Ship', HERE, yellow), current: 'yellow' }
  }

  /** Yellow's battle with red at HERE, rolled to show `faces`, the first offer taken at each hit. */
  function rolled(state: GameState, faces: readonly ('S1' | 'R3')[], attacker: FactionId = 'yellow', enemy: ColorId = 'red'): RuleResult {
    const rolls = faces.map((f) => ({ die: f[0] === 'S' ? 'Skirmish' : 'Raid', face: Number(f[1]) }))
    const pool = { skirmish: rolls.filter((r) => r.die === 'Skirmish').length, assault: 0, raid: rolls.filter((r) => r.die === 'Raid').length }
    return advance(state, { type: 'battle/reroll', faction: attacker, system: HERE, enemy, pool, rolls, indices: [], then: STOP, used: [] })
  }

  it('makes the Hegemon a target where it stands alone', () => {
    expect(targetsAt(field(), HERE, 'yellow')).toContain('red')
  })

  it('takes the hits that overflow from no ships, damaged and then destroyed, and is the destroyer\'s Trophy', () => {
    const state = field()
    const banner = bannersAt(state, HERE)[0]!
    let r = rolled(state, ['S1', 'S1'])
    expect(asks(r, 'battle/hit').map((a) => a['target'])).toEqual([banner])
    expect(asks(r, 'battle/hit')[0]!['label']).toBe('Damage red Banner')
    r = answered(r, ofType('battle/hit'))
    expect(r.state.damaged).toContain(banner)
    expect(asks(r, 'battle/hit')[0]!['label']).toBe('Destroy red Banner')
    r = answered(r, ofType('battle/hit'))
    expect(contentsOf(r.state.figures, Location.trophies('yellow'))).toContain(banner)
    expect(r.state.damaged).not.toContain(banner)
    expect(r.state.log).toContain('yellow destroyed red Banner (trophy)')
  })

  it('is hit as a building, after the ships beside it', () => {
    const state = sent(field(), 'red', 'Ship', HERE)
    const ship = inSystem(state, HERE, 'red', 'Ship')[0]!
    const r = rolled(state, ['S1'])
    expect(asks(r, 'battle/hit').map((a) => a['target'])).toEqual([ship])
    const raid = rolled(state, ['R3'])
    expect(asks(raid, 'battle/hit').map((a) => a['target'])).toEqual(bannersAt(state, HERE))
  })

  it('opens no raid dice: it is not a building', () => {
    const state = field()
    const r = advance(state, { type: 'battle/target', faction: 'yellow', system: HERE, enemy: 'red', then: STOP })
    const pools = asks(r, 'battle/roll')
    expect(pools.length).toBeGreaterThan(0)
    expect(pools.every((a) => a['raid'] === 0)).toBe(true)
  })

  it('takes none of the Hegemon\'s own hits when it attacks', () => {
    // Red's ships and Banner at HERE, yellow's ships there too. Red attacks, and the Raid die's
    // face 1 is a self-hit (and a building hit).
    const state = { ...sent(field(), 'red', 'Ship', HERE, 2), current: 'red' as const }
    const self = advance(state, {
      type: 'battle/reroll',
      faction: 'red',
      system: HERE,
      enemy: 'yellow',
      pool: { skirmish: 0, assault: 0, raid: 1 },
      rolls: [{ die: 'Raid', face: 1 }],
      indices: [],
      then: STOP,
      used: [],
    })
    const targets = asks(self, 'battle/hit').map((a) => String(a['target']))
    expect(targets.length).toBeGreaterThan(0)
    expect(targets.every((id) => parseFigureId(id).color === 'red' && parseFigureId(id).piece === 'Ship')).toBe(true)
  })

  it('is offered to a Repair while damaged', () => {
    const base = planted(emptied(hegemon(), HERE), HERE)
    const banner = bannersAt(base, HERE)[0]!
    const r = taking({ ...base, damaged: [...base.damaged, banner] }, 'Repair')
    const repair = asks(r, 'action/repair').find((a) => a['figure'] === banner)
    expect(repair?.['label']).toBe(`Repair Banner in ${HERE}`)
    const done = applyExternal(r, repair!)
    expect(done.state.damaged).not.toContain(banner)
  })
})

describe('Banners of Hegemony at Warlord', () => {
  /** Yellow holding `banners` of red's Banners and `ships` of red's ships as Trophies, Warlord declared. */
  function trophies(banners: number, ships: number, also: (state: GameState) => GameState = (s) => s): GameState {
    let state = also(hegemon())
    let figures = state.figures
    for (const id of bannersInSupply(state, 'red').slice(0, banners)) figures = move(figures, id, Location.trophies('yellow'))
    for (const id of inSupply(state, 'red', 'Ship').slice(0, ships)) figures = move(figures, id, Location.trophies('yellow'))
    state = { ...state, figures }
    return { ...state, declared: [{ ambition: 'Warlord', marker: state.ambitionable[0]!, round: 1 }] }
  }

  it('pays 2 Power for each Banner in a player\'s Trophies, besides the place they count toward', () => {
    const state = trophies(2, 0)
    const before = state.power.yellow ?? 0
    const r = perform(state, { type: 'ambition/score' }, registry)
    const won = r.state.ambitionWins.find((w) => w.faction === 'yellow')!.power
    expect((r.state.power.yellow ?? 0) - before).toBe(won + 4)
    expect(r.state.log).toContain('yellow gained 4 power as Warlord was scored, for 2 Banners in their Trophies (Banners of Hegemony)')
    // Returned with the other Trophies once Warlord is scored.
    expect(bannersInSupply(r.state, 'red')).toHaveLength(BANNERS)
  })

  it('pays a player who did not place', () => {
    // Blue leads Warlord with 3 Trophies and white is second with 2; yellow, with 1 Banner, places nowhere.
    const state = trophies(1, 0, (s) => {
      let figures = s.figures
      const ships = inSupply(s, 'red', 'Ship')
      for (const id of ships.slice(0, 3)) figures = move(figures, id, Location.trophies('blue'))
      for (const id of ships.slice(3, 5)) figures = move(figures, id, Location.trophies('white'))
      return { ...s, figures }
    })
    const before = state.power.yellow ?? 0
    const r = perform(state, { type: 'ambition/score' }, registry)
    expect((r.state.power.yellow ?? 0) - before).toBe(2)
    expect(r.state.log).toContain('yellow gained 2 power as Warlord was scored, for 1 Banner in their Trophies (Banners of Hegemony)')
  })

  it('pays nothing on another ambition', () => {
    const base = trophies(2, 0)
    const state = { ...base, declared: [{ ambition: 'Tyrant' as const, marker: base.ambitionable[0]!, round: 1 }] }
    const r = perform(state, { type: 'ambition/score' }, registry)
    expect(r.state.log.slice(state.log.length).some((l) => /Banners of Hegemony/.test(l))).toBe(false)
  })
})

describe('Banners at the Intermission', () => {
  const clear = (state: GameState): GameState => perform(state, { type: 'campaign/intermission-clear' }, registry).state

  it('destroys a damaged Banner, as a damaged building', () => {
    const base = planted(emptied(hegemon(), HERE), HERE)
    const banner = bannersAt(base, HERE)[0]!
    const after = clear({ ...base, damaged: [...base.damaged, banner] })
    expect(bannersAt(after, HERE)).toHaveLength(0)
    expect(bannersInSupply(after, 'red')).toContain(banner)
    expect(after.log.some((l) => /damaged pieces destroyed: .*1 red Banner/.test(l))).toBe(true)
  })

  it('destroys a Banner where Blight stands and no ships do', () => {
    const base = sent(planted(emptied(hegemon(), HERE), HERE), 'blights', 'Blight', HERE)
    const after = clear(base)
    expect(bannersAt(after, HERE)).toHaveLength(0)
    expect(after.log.some((l) => /buildings in systems with Blight and no ships destroyed: .*1 red Banner/.test(l))).toBe(true)
  })

  it('keeps a Banner where a ship of anyone\'s stands with the Blight, the Flagship included', () => {
    const base = sent(planted(emptied(hegemon(), HERE), HERE), 'blights', 'Blight', HERE)
    expect(bannersAt(clear(sent(base, 'yellow', 'Ship', HERE)), HERE)).toHaveLength(1)
    expect(bannersAt(clear(flown(base, HERE)), HERE)).toHaveLength(1)
  })

  it('sends Banner Trophies back to the Hegemon', () => {
    const base = hegemon()
    const banner = bannersInSupply(base, 'red')[0]!
    const after = clear({ ...base, figures: move(base.figures, banner, Location.trophies('yellow')) })
    expect(bannersInSupply(after, 'red')).toContain(banner)
  })
})

describe('Song of the Banner', () => {
  /** Red's Banners at HERE and THERE, red's ships at HERE, and nothing else at either. */
  function lanes(): GameState {
    const base = emptied(emptied(hegemon(), HERE), THERE)
    return sent(planted(planted(base, HERE), THERE), 'red', 'Ship', HERE, 2)
  }

  it('moves between planets with Banners as if they were adjacent', () => {
    const state = lanes()
    expect(connectedSystems(state.board, HERE)).not.toContain(THERE)
    expect(bannerLanes(state, 'red', HERE)).toEqual([THERE])
    const r = taking(state, 'Move')
    const picks = asks(r, 'action/move-pick').filter((a) => a['from'] === HERE)
    expect(picks.map((a) => a['to'])).toContain(THERE)
    let moved = applyExternal(r, picks.find((a) => a['to'] === THERE)!)
    moved = answered(moved, ofType('action/move-ships', (a) => a['count'] === 2))
    expect(inSystem(moved.state, THERE, 'red', 'Ship')).toHaveLength(2)
  })

  it('opens no lane from a planet with no Banner, and none for a player without the card', () => {
    const state = lanes()
    const plain = state.board.systems.find((s) => !systemInfo(s).isGate && bannersAt(state, s).length === 0)!
    expect(bannerLanes(state, 'red', plain)).toBeUndefined()
    expect(bannerLanes({ ...state, lores: { ...state.lores, red: [] } }, 'red', HERE)).toBeUndefined()
    expect(bannerLanes(state, 'yellow', HERE)).toBeUndefined()
  })

  it('moves the Flagship along the lanes too, by itself', () => {
    const state = flown(grounded(lanes(), 'red'), HERE)
    const r = taking(state, 'Move')
    const flag = asks(r, 'campaign/flagship-pick').filter((a) => a['from'] === HERE)
    expect(flag.map((a) => a['to'])).toContain(THERE)
  })

  describe('Call Spirits', () => {
    it('gains 2 resources of a planet with a Banner on a Tax, once a turn', () => {
      const state = stripped(lanes(), 'red')
      const type = systemInfo(THERE).resource as Resource
      let r = taking(state, 'Tax')
      r = answered(r, ofType('action/guild-alt', (a) => a['alt'] === 'spirits'))
      expect(asks(r, 'campaign/hegemon-spirits').map((a) => a['system']).sort()).toEqual([HERE, THERE].sort())
      r = answered(r, ofType('campaign/hegemon-spirits', at(THERE)))
      expect(held(r.state, 'red', type)).toBe(2)
      expect(r.state.log).toContain(`red called spirits at ${THERE} and gained 2 ${type}s`)
      expect(stopped(r)).toBe(true)
      // Once a turn.
      const again = taking(r.state, 'Tax')
      expect(asks(again, 'action/guild-alt').some((a) => a['alt'] === 'spirits')).toBe(false)
    })

    it('gives what the supply holds, and calls on no planet whose type it has none of', () => {
      const state = stripped(lanes(), 'red')
      const type = systemInfo(THERE).resource as Resource
      let resources = state.resources
      const supply = contentsOf(resources, `supply:${type}`)
      for (const token of supply.slice(1)) resources = move(resources, token, slotsOf(state, 'yellow')[0]!)
      let r = answered(taking({ ...state, resources }, 'Tax'), ofType('action/guild-alt', (a) => a['alt'] === 'spirits'))
      r = answered(r, ofType('campaign/hegemon-spirits', at(THERE)))
      expect(held(r.state, 'red', type)).toBe(1)
      expect(r.state.log).toContain(`red called spirits at ${THERE} and gained 1 ${type}; the supply had no more`)
      // With none of the type left, its planet is not called on; the other Banner's still is.
      for (const token of contentsOf(resources, `supply:${type}`)) resources = move(resources, token, slotsOf(state, 'yellow')[0]!)
      const dry = answered(taking({ ...state, resources }, 'Tax'), ofType('action/guild-alt', (a) => a['alt'] === 'spirits'))
      expect(systemInfo(HERE).resource).not.toBe(type)
      expect(asks(dry, 'campaign/hegemon-spirits').map((a) => a['system'])).toEqual([HERE])
    })
  })

  describe('Call Bodies', () => {
    it('places 2 fresh ships at a Banner on a Build, once a turn', () => {
      const state = lanes()
      let r = taking(state, 'Build')
      r = answered(r, ofType('action/guild-alt', (a) => a['alt'] === 'bodies'))
      r = answered(r, ofType('campaign/hegemon-bodies', at(THERE)))
      const ships = inSystem(r.state, THERE, 'red', 'Ship')
      expect(ships).toHaveLength(2)
      expect(ships.some((id) => r.state.damaged.includes(id))).toBe(false)
      expect(r.state.log).toContain(`red called bodies at ${THERE} and placed 2 fresh ships`)
      const again = taking(r.state, 'Build')
      expect(asks(again, 'action/guild-alt').some((a) => a['alt'] === 'bodies')).toBe(false)
    })

    it('places what the supply holds, and is not offered with none', () => {
      const one = scrapped(lanes(), 'red', 'Ship', 1)
      let r = answered(taking(one, 'Build'), ofType('action/guild-alt', (a) => a['alt'] === 'bodies'))
      r = answered(r, ofType('campaign/hegemon-bodies', at(THERE)))
      expect(inSystem(r.state, THERE, 'red', 'Ship')).toHaveLength(1)
      expect(r.state.log).toContain(`red called bodies at ${THERE} and placed 1 fresh ship; their supply had no more`)
      const none = scrapped(lanes(), 'red', 'Ship', 0)
      expect(asks(taking(none, 'Build'), 'action/guild-alt').some((a) => a['alt'] === 'bodies')).toBe(false)
    })
  })
})

describe("the Hegemon's objective", () => {
  it('advances 1 for each Banner on the map at a chapter\'s end', () => {
    const state = planted(planted(hegemon(), HERE), THERE)
    expect(bannerScore(state, 'red')).toEqual({ by: 2, why: '2 Banners on the map' })
    expect(bannerScore(hegemon(), 'red')).toBeUndefined()
  })

  it('counts them twice if the Hegemon won any ambition, once however many', () => {
    const base = planted(planted(hegemon(), HERE), THERE)
    const won = { ...base, ambitionWins: [{ faction: 'red' as const, ambition: 'Tycoon' as const, power: 5 }, { faction: 'red' as const, ambition: 'Tyrant' as const, power: 3 }] }
    expect(bannerScore(won, 'red')).toEqual({ by: 4, why: '2 Banners on the map, counted twice for an ambition won' })
    const theirs = { ...base, ambitionWins: [{ faction: 'yellow' as const, ambition: 'Tycoon' as const, power: 5 }] }
    expect(bannerScore(theirs, 'red')?.by).toBe(2)
  })

  it('counts Banners on the map whoever destroyed others', () => {
    const base = planted(planted(hegemon(), HERE), THERE)
    const banner = bannersAt(base, THERE)[0]!
    const lost = { ...base, figures: move(base.figures, banner, Location.trophies('yellow')) }
    expect(bannerScore(lost, 'red')?.by).toBe(1)
  })
})

describe("the Hegemon's Resolution card", () => {
  it('names Act III cards on both sides', () => {
    const state = hegemon()
    const done = FATE_ACTS.hegemon[2]!.resolve!(state, 'red', true)
    expect(done).toEqual([
      { kind: 'gain', card: 'f10-06', named: 'Mind Managers' },
      { kind: 'to-court-deck', cards: ['f10-07', 'f10-08'], named: 'the 2 Prison Wardens' },
      { kind: 'scrap', cards: ['f10-09', 'f10-10'], named: 'the 2 Against Hegemony cards' },
    ])
    const failed = FATE_ACTS.hegemon[2]!.resolve!(state, 'red', false)
    expect(failed).toEqual([
      { kind: 'scrap', cards: ['f10-06'], named: 'Mind Managers' },
      {
        kind: 'to-court-deck',
        cards: ['f10-07', 'f10-08', 'f10-09', 'f10-10'],
        named: 'the 2 Prison Wardens and the 2 Against Hegemony cards',
      },
      { kind: 'custom', text: 'scrap every Banner that is not on the map', cards: [], apply: expect.any(Function) as unknown },
    ])
  })
})

describe('a Banner is a piece of its own', () => {
  it('is made for the Hegemon, numbered from 1', () => {
    expect(bannersInSupply(setUp(table()).state, 'red')).toEqual(Array.from({ length: 8 }, (_, i) => figureId('red', 'Banner', i + 1)))
  })
})
