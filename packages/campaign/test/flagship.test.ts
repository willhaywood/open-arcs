/**
 * Flagships, PRs G1 to G5 of docs/25 (`flagship.ts`, `flagship-move.ts`): the piece and its
 * board, gaining one, and the four places the rules already had to count it as a ship: control,
 * the end-of-turn fleet rule, the Intermission and Act II's Blight at the gates. Then building:
 * the map's slots closed, the board's twelve, the ship a turn at the Flagship, and a repair. Then
 * moving: with a fleet, alone and along a catapult run, the Slipstream Drive, and the Control
 * Array's taxes. Then battle: the Flagship's dice, the hits its board takes, interception, raid
 * dice, and a Blight Crisis. Then each lore card, the Summit and the Edicts.
 *
 * Every step of every game here is watched: a Flagship is in a system and never damaged, and its
 * board holds its player's own buildings, one to a slot (`watch-flagships.ts`).
 *
 * No fate grants a Flagship yet, so a table is given one by calling `gainFlagship`, and the
 * development option that does the same at the end of Act I's setup is tested last.
 */

import {
  CLOUD_CITIES,
  Continue as C,
  CourtPile,
  FORCE_BEAMS,
  GALACTIC_RIFLES,
  GATE_PORTS,
  GATE_STATIONS,
  HIDDEN_HARBORS,
  IMPERIAL_OFFICERS,
  LIVING_STRUCTURES,
  Location,
  MIRROR_PLATING,
  PREDICTIVE_SENSORS,
  RAIDER_EXOSUITS,
  RAILGUN_ARRAYS,
  REPAIR_DRONES,
  RESOURCES,
  RULES_VERSION,
  SEEKER_TORPEDOES,
  SIGNAL_BREAKER,
  SPRINTER_DRIVES,
  SURVIVAL_OVERRIDES,
  TOOL_PRIESTS,
  advance as engineAdvance,
  applyExternal as engineApplyExternal,
  canBattle,
  connectedSystems,
  contentsOf,
  freeSlots,
  gain,
  gateCityTypes,
  interceptionRisk,
  martyrPairs,
  move,
  parseFigureId,
  place,
  planetResource,
  rules,
  slotsOf,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleRegistry, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BoardSlot,
  ROWS,
  SLOTS,
  boardPieceLabel,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  controlArrayReaches,
  fatesForSeats,
  flagshipOf,
  flagshipSites,
  flagshipSystem,
  freshBoardStarports,
  gainFlagship,
  hasUpgrade,
  isShiplike,
  itemsFrom,
  openSlots,
  shipsLeftAtFlagship,
  slipstreamReady,
  slotLabel,
  withCampaignState,
} from '../src/index.js'
import type { FateId, Row, Slot, StartingPieces } from '../src/index.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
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

/*
 * The engine's two ways on, with the Flagships checked where they come to rest. The steps between
 * are checked by the watch, at the front of every chain here (`afterSetup`).
 */
const checked = (r: RuleResult): RuleResult => ({ ...r, state: checkFlagships(r.state) })
const advance = (state: GameState, action: Action, by: RuleRegistry): RuleResult => checked(engineAdvance(state, action, by))
const applyExternal = (r: RuleResult, action: Action, by: RuleRegistry): RuleResult => checked(engineApplyExternal(r, action, by))

const PLACE = 'campaign/flagship-place'

/** A game through Act I's setup, each player taking the first building offered. */
function afterSetup(players = 4): RuleResult {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame({ ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** The table as Act I opens, with the stop the tests send a setup on to. */
function table(players = 4): GameState {
  const { state } = afterSetup(players)
  return { ...state, ruleChain: [...state.ruleChain, 'test-terminal'] }
}

const figures = (state: GameState, at: string, color: ColorId, piece?: string): FigureId[] =>
  contentsOf(state.figures, at).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })

const inSystem = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] =>
  figures(state, Location.system(s), color, piece)
const inSupply = (state: GameState, color: ColorId, piece: string): FigureId[] => figures(state, Location.reserve(color), color, piece)

/** A player's buildings on the map, each with its system. */
const buildings = (state: GameState, faction: ColorId): [SystemId, FigureId][] =>
  state.board.systems.flatMap((s) =>
    inSystem(state, s, faction)
      .filter((id) => ['City', 'Starport'].includes(parseFigureId(id).piece))
      .map((id): [SystemId, FigureId] => [s, id]),
  )

/** Every piece in a system sent back to its own supply, fresh. A Flagship has none to go to, and stays. */
function emptied(state: GameState, s: SystemId): GameState {
  let next = state.figures
  const gone = contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece !== 'Flagship')
  for (const id of gone) next = move(next, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures: next, damaged: state.damaged.filter((id) => !gone.includes(id)) }
}

/** `n` of a color's pieces of a kind moved from its supply to a system. */
function sent(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let next = state.figures
  for (const id of inSupply(state, color, piece).slice(0, n)) next = move(next, id, Location.system(s))
  return { ...state, figures: next }
}

/** A player's ships and starports taken off the map. Their cities, and a Flagship, stay. */
function swept(state: GameState, faction: FactionId): GameState {
  let next = state.figures
  for (const s of state.board.systems) {
    for (const id of [...inSystem(state, s, faction, 'Ship'), ...inSystem(state, s, faction, 'Starport')]) {
      next = move(next, id, Location.reserve(faction))
    }
  }
  return { ...state, figures: next }
}

/** The answer to the Flagship's question, for a system or the first offered. */
function placed(r: RuleResult, s?: SystemId): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('not asked where the Flagship goes')
  const answer = r.continue.actions.find((a) => a.type === PLACE && (s === undefined || a['system'] === s))
  if (answer === undefined) throw new Error(`the Flagship is not offered ${s ?? 'a system'}`)
  return applyExternal(r, answer, registry)
}

/** A table where a player has gained a Flagship, in the first system offered. */
function withFlagship(faction: FactionId = 'red', start: StartingPieces = {}, from: GameState = table()): GameState {
  return placed(gainFlagship(from, faction, start, STOP)).state
}

/** The Flagship set down in a system, for a test that is not about how it got there. */
function flagshipTo(state: GameState, faction: FactionId, s: SystemId): GameState {
  return { ...state, figures: move(state.figures, flagshipOf(state, faction)!, Location.system(s)) }
}

const offered = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => a.type) : [])

describe('a Flagship before it is gained', () => {
  it('is in no location, and the player has no board', () => {
    const state = table()
    expect(flagshipOf(state, 'red')).toBeUndefined()
    expect(flagshipSystem(state, 'red')).toBeUndefined()
    expect(boardPieces(state, 'red')).toEqual([])
    expect(hasUpgrade(state, 'red', 'hull')).toBe(false)
    expect(freshBoardStarports(state, 'red')).toBe(0)
    for (const row of ROWS) for (const slot of SLOTS) expect(state.figures.contents.has(BoardSlot[row]('red', slot))).toBe(false)
    expect([...state.figures.at.keys()].some((id) => parseFigureId(id).piece === 'Flagship')).toBe(false)
  })

  it('counts as a ship where a rule counts ships, and a building does not', () => {
    expect(isShiplike('red/Flagship/1')).toBe(true)
    expect(isShiplike('red/Ship/3')).toBe(true)
    expect(isShiplike('red/Starport/1')).toBe(false)
    expect(isShiplike('blights/Blight/2')).toBe(false)
  })
})

describe('gaining a Flagship', () => {
  it('asks for a system with the player\'s pieces', () => {
    const state = table()
    const r = gainFlagship(state, 'red', {}, STOP)
    if (r.continue.kind !== 'ask') throw new Error('not asked')
    expect(r.continue.faction).toBe('red')
    expect(r.continue.actions.every((a) => a.type === PLACE)).toBe(true)
    const held = state.board.systems.filter((s) => inSystem(state, s, 'red').length > 0)
    expect(held.length).toBeGreaterThan(0)
    expect(r.continue.actions.map((a) => a['system'])).toEqual(held)
    expect(flagshipSites(state, 'red')).toEqual(held)
  })

  it('offers a system that holds only a building of theirs, since the piece goes down before the swap', () => {
    const [s] = buildings(table(), 'red')[0]!
    const alone = swept(table(), 'red')
    expect(inSystem(alone, s, 'red', 'Ship')).toEqual([])
    expect(flagshipSites(alone, 'red')).toContain(s)
  })

  it('offers any gate to a player with nothing on the map', () => {
    let state = table()
    for (const s of state.board.systems) {
      let next = state.figures
      for (const id of inSystem(state, s, 'red')) next = move(next, id, Location.reserve('red'))
      state = { ...state, figures: next }
    }
    const gates = state.board.systems.filter((s) => system(s).isGate)
    expect(flagshipSites(state, 'red')).toEqual(gates)
  })

  it('places the piece, fresh, and it is the player\'s one Flagship', () => {
    const state = table()
    const s = flagshipSites(state, 'red')[1]!
    const after = placed(gainFlagship(state, 'red', {}, STOP), s)
    expect(flagshipOf(after.state, 'red')).toBe('red/Flagship/1')
    expect(flagshipSystem(after.state, 'red')).toBe(s)
    expect(inSystem(after.state, s, 'red', 'Flagship')).toEqual(['red/Flagship/1'])
    expect(after.state.damaged).not.toContain('red/Flagship/1')
    expect(after.state.log).toContain(`red gained a Flagship and placed it in ${s}`)
    expect(offered(after)).toEqual(['test/stop'])
    expect(() => gainFlagship(after.state, 'red', {}, STOP)).toThrow(/has a Flagship already/)
  })

  it('refuses a system the player has no piece in', () => {
    const state = table()
    const elsewhere = state.board.systems.find((s) => !flagshipSites(state, 'red').includes(s))!
    const r = gainFlagship(state, 'red', {}, STOP)
    if (r.continue.kind !== 'ask') throw new Error('not asked')
    const answer = { ...r.continue.actions[0]!, system: elsewhere }
    expect(() => advance(state, answer, registry)).toThrow(/may not place a Flagship/)
  })

  describe('the swap', () => {
    it('replaces each Loyal building with a Free one of its kind, where it stood', () => {
      // A starport beside the cities the setup placed, so both kinds are swapped.
      const base = table()
      const port = buildings(base, 'red')[0]![0]
      const state = sent(base, 'red', 'Starport', port)
      const before = buildings(state, 'red')
      const kinds = before.map(([s, id]) => `${s} ${parseFigureId(id).piece}`).sort()
      expect(kinds.some((k) => k.endsWith('Starport'))).toBe(true)
      expect(kinds.some((k) => k.endsWith('City'))).toBe(true)
      const free = buildings(state, 'free').map(([s, id]) => `${s} ${parseFigureId(id).piece}`)

      const after = withFlagship('red', {}, state)
      expect(buildings(after, 'red')).toEqual([])
      const now = buildings(after, 'free').map(([s, id]) => `${s} ${parseFigureId(id).piece}`)
      expect(now.sort()).toEqual([...free, ...kinds].sort())
      // Every city and starport of theirs is back in the supply.
      expect(inSupply(after, 'red', 'City')).toHaveLength(5)
      expect(inSupply(after, 'red', 'Starport')).toHaveLength(5)
      // No rival's building is touched.
      expect(buildings(after, 'yellow')).toEqual(buildings(state, 'yellow'))
    })

    it('keeps a building\'s damage and its Cloud City mark', () => {
      // A damaged starport, and a city standing beside the slots as a Cloud City does.
      const base = sent(table(), 'red', 'Starport', buildings(table(), 'red')[0]![0])
      const worn = buildings(base, 'red').find(([, id]) => parseFigureId(id).piece === 'Starport')!
      const cloud = buildings(base, 'red').find(([, id]) => parseFigureId(id).piece === 'City')!
      const state: GameState = { ...base, damaged: [...base.damaged, worn[1]], unslotted: [...base.unslotted, cloud[1]] }
      const freeBefore = new Set(buildings(state, 'free').map(([, id]) => id))

      const after = withFlagship('red', {}, state)
      const arrived = buildings(after, 'free').filter(([, id]) => !freeBefore.has(id))
      const port = arrived.find(([at, id]) => at === worn[0] && parseFigureId(id).piece === 'Starport')![1]
      const city = arrived.find(([at, id]) => at === cloud[0] && parseFigureId(id).piece === 'City')![1]
      expect(after.damaged).toContain(port)
      expect(after.damaged).not.toContain(worn[1])
      expect(after.damaged).not.toContain(city)
      expect(after.unslotted).toContain(city)
      expect(after.unslotted).not.toContain(cloud[1])
      expect(after.unslotted).not.toContain(port)
      // Only those two were marked: every other building that arrived is fresh and in a slot.
      const others = arrived.map(([, id]) => id).filter((id) => id !== port && id !== city)
      expect(others.some((id) => after.damaged.includes(id) || after.unslotted.includes(id))).toBe(false)
      expect(after.log.some((l) => l.includes('became Free') && l.includes(`the damaged starport in ${worn[0]}`))).toBe(true)
    })

    it('uses a proxy piece when the Free supply has none of the kind', () => {
      const base = sent(table(), 'red', 'Starport', buildings(table(), 'red')[0]![0])
      // The Free starports are all on the map somewhere else, or out of the game.
      let next = base.figures
      for (const id of inSupply(base, 'free', 'Starport')) next = move(next, id, Location.trophies('yellow'))
      const state = { ...base, figures: next }
      expect(inSupply(state, 'free', 'Starport')).toEqual([])
      const known = new Set(state.figures.at.keys())

      const after = withFlagship('red', {}, state)
      const proxies = buildings(after, 'free').filter(([, id]) => !known.has(id))
      expect(proxies).toHaveLength(1)
      expect(parseFigureId(proxies[0]![1]).piece).toBe('Starport')
      expect(buildings(after, 'red')).toEqual([])
    })

    it('says so when the player has no building on the map', () => {
      let state = table()
      let next = state.figures
      for (const [, id] of buildings(state, 'red')) next = move(next, id, Location.reserve('red'))
      state = { ...state, figures: next }
      const after = withFlagship('red', {}, state)
      expect(after.log).toContain('red has no city or starport on the map to replace')
    })

    it('covers the resource slots the cities had opened, and asks the player to settle them', () => {
      // Two cities on the map open the third slot, which the swap covers again.
      let state = table()
      const cities = buildings(state, 'red').filter(([, id]) => parseFigureId(id).piece === 'City')
      expect(cities.length).toBeGreaterThan(0)
      const slots = slotsOf(state, 'red')
      let resources = state.resources
      for (let i = 0; i < slots.length; i++) resources = gain(resources, slots, 'Fuel').tracker
      state = { ...state, resources }
      const after = placed(gainFlagship(state, 'red', {}, STOP))
      expect(slotsOf(after.state, 'red').length).toBeLessThan(slots.length)
      expect(after.continue.kind).toBe('ask')
      expect(offered(after)).not.toContain('test/stop')
      expect(after.continue.kind === 'ask' && after.continue.faction).toBe('red')
    })
  })

  describe('the board', () => {
    it('has twelve slots once the Flagship is gained, all empty without starting pieces', () => {
      const state = withFlagship('red')
      for (const row of ROWS) for (const slot of SLOTS) expect(contentsOf(state.figures, BoardSlot[row]('red', slot))).toEqual([])
      expect(boardPieces(state, 'red')).toEqual([])
      // And only for the player who gained it.
      expect(state.figures.contents.has(BoardSlot.upgrade('yellow', 'hull'))).toBe(false)
    })

    it('takes the fate\'s starting pieces, fresh, on the Upgrades named', () => {
      const state = withFlagship('red', { slipstream: 'Starport', hull: 'City' })
      expect(boardPieces(state, 'red').map((p) => `${p.slot} ${p.row} ${p.piece} ${p.damaged}`)).toEqual([
        'slipstream upgrade Starport false',
        'hull upgrade City false',
      ])
      expect(hasUpgrade(state, 'red', 'slipstream')).toBe(true)
      expect(hasUpgrade(state, 'red', 'hull')).toBe(true)
      expect(hasUpgrade(state, 'red', 'crane')).toBe(false)
      expect(freshBoardStarports(state, 'red')).toBe(1)
      expect(state.log).toContain('red placed a starport on the Slipstream Drive and a city on the Hull on their Flagship board')
      // The city on the board has left the supply, and so opens a resource slot.
      expect(inSupply(state, 'red', 'City')).toHaveLength(4)
      expect(slotsOf(state, 'red').length).toBeGreaterThan(slotsOf(withFlagship('red'), 'red').length)
    })

    it('reads an Upgrade as built when it is damaged, and counts only fresh starports', () => {
      const fresh = withFlagship('red', { slipstream: 'Starport', defense: 'Starport' })
      const id = contentsOf(fresh.figures, BoardSlot.upgrade('red', 'defense'))[0]!
      const state = { ...fresh, damaged: [...fresh.damaged, id] }
      expect(hasUpgrade(state, 'red', 'defense')).toBe(true)
      expect(freshBoardStarports(fresh, 'red')).toBe(2)
      expect(freshBoardStarports(state, 'red')).toBe(1)
      expect(boardPieces(state, 'red').find((p) => p.slot === 'defense')!.damaged).toBe(true)
    })

    it('names a slot and the Armor over it', () => {
      expect(slotLabel('crane', 'upgrade')).toBe('Ship Crane')
      expect(slotLabel('crane', 'armor')).toBe('Ship Crane Armor')
    })

    it('holds the player\'s own cities and starports and nothing else', () => {
      const state = withFlagship('red')
      const hull = BoardSlot.armor('red', 'hull')
      expect(() => move(state.figures, inSupply(state, 'red', 'Ship')[0]!, hull)).toThrow(/not allowed/)
      expect(() => move(state.figures, inSupply(state, 'yellow', 'City')[0]!, hull)).toThrow(/not allowed/)
      expect(contentsOf(move(state.figures, inSupply(state, 'red', 'City')[0]!, hull), hull)).toHaveLength(1)
    })

    it('leaves a starting piece out when the supply has none of its kind, and says so', () => {
      const base = table()
      let next = base.figures
      for (const id of inSupply(base, 'red', 'Starport')) next = move(next, id, Location.trophies('yellow'))
      const state = withFlagship('red', { slipstream: 'Starport', hull: 'City' }, { ...base, figures: next })
      expect(boardPieces(state, 'red').map((p) => p.slot)).toEqual(['hull'])
      expect(state.log).toContain('red has no piece left in their supply to place a starport for the Slipstream Drive')
    })
  })
})

describe('a Flagship counts as a fresh ship toward control', () => {
  /** A system with nothing in it, and red's Flagship moved there. */
  function alone(): { state: GameState; s: SystemId } {
    const base = withFlagship('red')
    const s = base.board.systems.find((x) => inSystem(base, x, 'red').length === 0 && inSystem(base, x, 'empire').length === 0)!
    return { state: flagshipTo(emptied(base, s), 'red', s), s }
  }

  it('alone, it controls an empty system', () => {
    const { state, s } = alone()
    expect(rules(state, 'red', s)).toBe(true)
  })

  it('is level with one fresh rival ship, and neither controls', () => {
    const { state, s } = alone()
    const contested = sent(state, 'yellow', 'Ship', s)
    expect(rules(contested, 'red', s)).toBe(false)
    expect(rules(contested, 'yellow', s)).toBe(false)
  })

  it('loses the system to two fresh rival ships', () => {
    const { state, s } = alone()
    const taken = sent(state, 'yellow', 'Ship', s, 2)
    expect(rules(taken, 'red', s)).toBe(false)
    expect(rules(taken, 'yellow', s)).toBe(true)
  })

  it('adds to the fresh ships beside it, and a damaged ship still adds nothing', () => {
    const { state, s } = alone()
    const escorted = sent(sent(state, 'red', 'Ship', s), 'yellow', 'Ship', s, 2)
    expect(rules(escorted, 'yellow', s)).toBe(false)
    const worn = { ...escorted, damaged: [...escorted.damaged, ...inSystem(escorted, s, 'red', 'Ship')] }
    expect(rules(worn, 'yellow', s)).toBe(true)
  })

  it('counts nothing in a system it is not in', () => {
    const { state, s } = alone()
    const other = state.board.systems.find((x) => x !== s && inSystem(state, x, 'red').length === 0 && inSystem(state, x, 'empire').length === 0)!
    expect(rules(emptied(state, other), 'red', other)).toBe(false)
  })
})

describe('the end of a turn', () => {
  /** A mid-round position where it is `faction`'s turn to end. */
  const midRound = (state: GameState, faction: FactionId): GameState => ({
    ...state,
    current: faction,
    lead: { faction, suit: 'Construction', strength: 3 } as GameState['lead'],
  })
  const endTurn = (state: GameState, faction: FactionId): RuleResult =>
    advance(midRound(state, faction), { type: 'turn/end', faction }, registry)

  it('gives a Flagship player with no other ship and no starport on the map no ships', () => {
    const state = swept(withFlagship('red'), 'red')
    expect(state.board.systems.flatMap((s) => inSystem(state, s, 'red', 'Ship'))).toEqual([])
    const out = endTurn(state, 'red')
    expect(offered(out)).not.toContain('turn/reinforce')
    expect(out.state.log.some((l) => l.includes('swept from the map'))).toBe(false)
  })

  it('still gives a player without one their 3 ships', () => {
    const state = swept(withFlagship('red'), 'yellow')
    const out = endTurn(state, 'yellow')
    expect(offered(out).every((t) => t === 'turn/reinforce')).toBe(true)
    expect(offered(out).length).toBeGreaterThan(0)
  })
})

describe('the Intermission with a Flagship', () => {
  /** Act I's last chapter scored with every objective complete, and on to the Intermission's first question. */
  function clear(state: GameState): RuleResult {
    const done = Object.fromEntries(state.factions.map((f) => [f, 0]))
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: done })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }

  it('destroys a damaged board piece and leaves a fresh one', () => {
    const base = withFlagship('red', { slipstream: 'Starport', hull: 'City', crane: 'Starport' })
    const worn = contentsOf(base.figures, BoardSlot.upgrade('red', 'crane'))[0]!
    const after = clear({ ...base, damaged: [...base.damaged, worn] }).state
    expect(boardPieces(after, 'red').map((p) => p.slot)).toEqual(['slipstream', 'hull'])
    expect(after.figures.at.get(worn)).toBe(Location.reserve('red'))
    expect(after.damaged).not.toContain(worn)
    expect(after.log).toContain("Intermission: damaged Flagship Upgrades and Armor destroyed: red's Ship Crane")
  })

  it('leaves a fresh Armor over the slot of a destroyed Upgrade', () => {
    const base = withFlagship('red', { hull: 'City' })
    const upgrade = contentsOf(base.figures, BoardSlot.upgrade('red', 'hull'))[0]!
    const armor = inSupply(base, 'red', 'Starport')[0]!
    const state = { ...base, figures: move(base.figures, armor, BoardSlot.armor('red', 'hull')), damaged: [...base.damaged, upgrade] }
    const after = clear(state).state
    expect(boardPieces(after, 'red').map((p) => `${p.slot} ${p.row}`)).toEqual(['hull armor'])
  })

  it('says nothing of Flagships at a table without one', () => {
    const after = clear(table()).state
    expect(after.log.some((l) => l.includes('Flagship'))).toBe(false)
  })

  it('a lone Flagship keeps the buildings in its system from the Blight', () => {
    // A system with Blight, a Free city and no ships: razed, unless a Flagship stands there.
    const base = withFlagship('red')
    const s = base.board.systems.find(
      (x) => !system(x).isGate && inSystem(base, x, 'blights').length > 0 && inSystem(base, x, 'red').length === 0,
    )!
    const blighted = sent(emptied(base, s), 'blights', 'Blight', s)
    const bare = sent(blighted, 'free', 'City', s)
    expect(buildings(clear(bare).state, 'free').some(([at]) => at === s)).toBe(false)
    const kept = clear(flagshipTo(bare, 'red', s)).state
    expect(buildings(kept, 'free').some(([at]) => at === s)).toBe(true)
  })

  it('does not ask a Flagship player with no ships or starports for a gate, and asks a player without one', () => {
    const state = swept(swept(withFlagship('red'), 'red'), 'yellow')
    const after = clear(state)
    if (after.continue.kind !== 'ask') throw new Error('not asked')
    expect(offered(after).every((t) => t === 'campaign/intermission-fleet-place')).toBe(true)
    expect(after.continue.faction).toBe('yellow')
    const next = applyExternal(after, after.continue.actions[0]!, registry)
    expect(offered(next)).not.toContain('campaign/intermission-fleet-place')
  })
})

describe("Act II's Blight at the gates", () => {
  it('takes a gate with no Blight and no ships, and not one a Flagship stands in', () => {
    const base = withFlagship('red')
    const gates = base.board.systems.filter((s) => system(s).isGate)
    const [mine, open] = gates
    const state = flagshipTo(emptied(emptied(base, mine!), open!), 'red', mine!)
    const after = advance({ ...state, act: 2, chapter: 0 }, { type: 'campaign/act-blight', part: 'gates' }, registry).state
    expect(inSystem(after, open!, 'blights')).toHaveLength(1)
    expect(inSystem(after, mine!, 'blights')).toEqual([])
  })
})

describe('building with a Flagship', () => {
  const BUILD = 'campaign/flagship-build'
  const SHIP = 'campaign/flagship-ship'

  /** What a Build offers `faction`, on their own turn. Nothing when the action falls through. */
  function building(state: GameState, faction: FactionId = 'red'): RuleResult {
    return advance({ ...state, current: faction }, { type: 'action/take', faction, action: 'Build', then: STOP }, registry)
  }
  const menu = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' && r.continue.prompt === 'Build' ? r.continue.actions : [])
  const builds = (state: GameState, faction: FactionId = 'red'): readonly Action[] => menu(building(state, faction))
  /** The slots a Build offers, as "crane armor City". */
  const slotsOffered = (state: GameState): string[] =>
    builds(state)
      .filter((a) => a.type === BUILD)
      .map((a) => `${String(a['slot'])} ${String(a['row'])} ${String(a['piece'])}`)

  /** One answer of a Build, taken. */
  function take(state: GameState, pick: (a: Action) => boolean): GameState {
    const r = building(state)
    const answer = menu(r).find(pick)
    if (answer === undefined) throw new Error('that build is not offered')
    const after = applyExternal(r, answer, registry)
    expect(offered(after)).toEqual(['test/stop'])
    return after.state
  }
  const onBoard = (slot: Slot, row: Row, piece: string) => (a: Action): boolean =>
    a.type === BUILD && a['slot'] === slot && a['row'] === row && a['piece'] === piece
  const aShip = (a: Action): boolean => a.type === SHIP

  const planetOf = (state: GameState, type: Resource): SystemId =>
    state.board.systems.find((s) => !system(s).isGate && planetResource(state, s) === type)!
  const aGate = (state: GameState): SystemId => state.board.systems.find((s) => system(s).isGate)!
  /** Red's Flagship alone in a system, which it then controls. */
  const flagshipAloneAt = (state: GameState, s: SystemId): GameState => flagshipTo(emptied(state, s), 'red', s)
  const damage = (state: GameState, id: FigureId): GameState => ({ ...state, damaged: [...state.damaged, id] })
  const pieceAt = (state: GameState, slot: Slot, row: Row): FigureId => contentsOf(state.figures, BoardSlot[row]('red', slot))[0]!

  /** The planet type each slot is built at, as the board prints it: Upgrade, then Armor. */
  const PRINTED: Readonly<Record<Slot, readonly [Resource | 'any', Resource | 'any']>> = {
    slipstream: ['Fuel', 'Relic'],
    tractor: ['Relic', 'Weapon'],
    control: ['Psionic', 'Material'],
    defense: ['Weapon', 'Psionic'],
    crane: ['Material', 'Fuel'],
    hull: ['any', 'any'],
  }
  /** Every Upgrade built: three starports and three cities, which leaves both kinds in the supply. */
  const ALL_UPGRADES: StartingPieces = {
    slipstream: 'Starport',
    tractor: 'City',
    control: 'Starport',
    defense: 'City',
    crane: 'Starport',
    hull: 'City',
  }

  describe('the map', () => {
    /** A planet with two building slots, cleared. */
    const twoSlots = (state: GameState): SystemId => state.board.systems.find((x) => (system(x).buildingSlots ?? 0) >= 2)!
    /** That planet with a red ship sent to it: red is present, and controls it. */
    function site(state: GameState): { state: GameState; s: SystemId } {
      const s = twoSlots(state)
      const cleared = emptied(state, s)
      expect(freeSlots(cleared, s)).toBe(2)
      return { state: sent(cleared, 'red', 'Ship', s), s }
    }
    const mapBuilds = (state: GameState): string[] =>
      builds(state)
        .filter((a) => a.type === 'action/build' && a['piece'] !== 'Ship')
        .map((a) => String(a['label']))

    it('offers a player without a Flagship a city and a starport in an open slot', () => {
      const { state, s } = site(table())
      expect(mapBuilds(state)).toEqual(expect.arrayContaining([`Build City in ${s}`, `Build Starport in ${s}`]))
      expect(builds(state).some((a) => a.type === BUILD || a.type === SHIP)).toBe(false)
    })

    it('offers a Flagship player no city and no starport in a slot anywhere', () => {
      const { state } = site(withFlagship('red'))
      expect(mapBuilds(state)).toEqual([])
    })

    it('still offers a Cloud City and a gate\'s city, which are built outside the slots', () => {
      const { state: base, s } = site(withFlagship('red'))
      const gate = aGate(base)
      const ready: GameState = {
        ...sent(emptied(base, gate), 'red', 'Ship', gate),
        resources: gain(base.resources, slotsOf(base, 'red'), planetResource(base, s)!).tracker,
        lores: { red: [CLOUD_CITIES, GATE_STATIONS] },
      }
      const labels = mapBuilds(ready)
      expect(labels).toEqual(
        expect.arrayContaining([`Build Cloud City in ${s} (pay ${planetResource(base, s)!})`, `Build City on ${gate} (Gate Stations)`]),
      )
      // And nothing else on the map: every building offered is one of those two cards'.
      expect(labels.every((l) => l.startsWith('Build Cloud City in ') || l.endsWith('(Gate Stations)'))).toBe(true)
    })

    it('leaves a rival\'s slots open while one player has a Flagship', () => {
      const base = withFlagship('red')
      const s = twoSlots(base)
      const state = sent(emptied(base, s), 'yellow', 'Ship', s)
      const labels = builds(state, 'yellow').map((a) => String(a['label']))
      expect(labels).toEqual(expect.arrayContaining([`Build City in ${s}`, `Build Starport in ${s}`]))
    })
  })

  describe('the board', () => {
    it.each(RESOURCES)('at a %s planet, offers the Upgrade of that type and the Hull, and no Armor over an empty slot', (type) => {
      const base = withFlagship('red')
      const state = flagshipAloneAt(base, planetOf(base, type))
      const upgrade = SLOTS.find((slot) => PRINTED[slot][0] === type)!
      expect(slotsOffered(state)).toEqual([
        `${upgrade} upgrade City`,
        `${upgrade} upgrade Starport`,
        'hull upgrade City',
        'hull upgrade Starport',
      ])
      expect(openSlots(state, 'red')).toEqual([
        { slot: upgrade, row: 'upgrade' },
        { slot: 'hull', row: 'upgrade' },
      ])
    })

    it.each(RESOURCES)('at a %s planet with every Upgrade built, offers the Armor of that type and the Hull\'s', (type) => {
      const base = withFlagship('red', ALL_UPGRADES)
      const state = flagshipAloneAt(base, planetOf(base, type))
      const armor = SLOTS.find((slot) => PRINTED[slot][1] === type)!
      expect(boardPieces(state, 'red')).toHaveLength(6)
      expect(slotsOffered(state)).toEqual([
        `${armor} armor City`,
        `${armor} armor Starport`,
        'hull armor City',
        'hull armor Starport',
      ])
    })

    it('each of the twelve slots has one planet type, or any', () => {
      // Every type builds one Upgrade and one Armor, in different slots, and the Hull takes any.
      for (const type of RESOURCES) {
        const up = SLOTS.filter((slot) => PRINTED[slot][0] === type)
        const over = SLOTS.filter((slot) => PRINTED[slot][1] === type)
        expect(up).toHaveLength(1)
        expect(over).toHaveLength(1)
        expect(up[0]).not.toBe(over[0])
      }
    })

    it('offers nothing on the board at a gate, the Hull included', () => {
      const base = withFlagship('red', ALL_UPGRADES)
      const state = flagshipAloneAt(base, aGate(base))
      expect(slotsOffered(state)).toEqual([])
      expect(openSlots(state, 'red')).toEqual([])
      expect(slotsOffered(flagshipAloneAt(withFlagship('red'), aGate(base)))).toEqual([])
    })

    it('offers Armor only over an Upgrade that is built and fresh', () => {
      const base = withFlagship('red', { hull: 'City' })
      const state = flagshipAloneAt(base, planetOf(base, 'Fuel'))
      // Fuel builds the Slipstream Drive and the Ship Crane's Armor: no Crane, no Armor for it.
      expect(slotsOffered(state)).toEqual([
        'slipstream upgrade City',
        'slipstream upgrade Starport',
        'hull armor City',
        'hull armor Starport',
      ])
      const worn = damage(state, pieceAt(state, 'hull', 'upgrade'))
      expect(slotsOffered(worn)).toEqual(['slipstream upgrade City', 'slipstream upgrade Starport'])
      // With the Crane built, its Armor is offered; damaged, it is not.
      const craned = flagshipAloneAt(withFlagship('red', { crane: 'Starport' }), planetOf(base, 'Fuel'))
      expect(slotsOffered(craned)).toContain('crane armor City')
      expect(slotsOffered(damage(craned, pieceAt(craned, 'crane', 'upgrade')))).not.toContain('crane armor City')
    })

    it('offers only the kind of building the supply has', () => {
      const base = withFlagship('red')
      let next = base.figures
      for (const id of inSupply(base, 'red', 'City')) next = move(next, id, Location.trophies('yellow'))
      const state = flagshipAloneAt({ ...base, figures: next }, planetOf(base, 'Relic'))
      expect(slotsOffered(state)).toEqual(['tractor upgrade Starport', 'hull upgrade Starport'])
    })

    it('builds the piece in its slot, fresh where its player controls, and a slot is built in once', () => {
      const base = withFlagship('red')
      const s = planetOf(base, 'Material')
      const state = flagshipAloneAt(base, s)
      expect(rules(state, 'red', s)).toBe(true)
      const after = take(state, onBoard('crane', 'upgrade', 'Starport'))
      expect(boardPieces(after, 'red')).toEqual([
        { slot: 'crane', row: 'upgrade', id: pieceAt(after, 'crane', 'upgrade'), piece: 'Starport', damaged: false },
      ])
      expect(inSupply(after, 'red', 'Starport')).toHaveLength(4)
      expect(after.log).toContain('red built a starport on their Flagship board, as the Ship Crane')
      expect(slotsOffered(after)).toEqual(['hull upgrade City', 'hull upgrade Starport'])
      // And the piece is in no system: nothing that reads the map's buildings sees it.
      expect(buildings(after, 'red')).toEqual([])
    })

    it('places the piece damaged where a rival controls the Flagship\'s system, and fresh where nobody does', () => {
      const base = withFlagship('red')
      const s = planetOf(base, 'Material')
      const level = sent(flagshipAloneAt(base, s), 'yellow', 'Ship', s)
      expect(rules(level, 'yellow', s)).toBe(false)
      const fresh = take(level, onBoard('hull', 'upgrade', 'City'))
      expect(fresh.damaged).not.toContain(pieceAt(fresh, 'hull', 'upgrade'))

      const held = sent(level, 'yellow', 'Ship', s)
      expect(rules(held, 'yellow', s)).toBe(true)
      const after = take(held, onBoard('hull', 'upgrade', 'City'))
      expect(after.damaged).toContain(pieceAt(after, 'hull', 'upgrade'))
      expect(after.log).toContain(`red built a city on their Flagship board, as the Hull (damaged: yellow controls ${s})`)
    })

    it('places the piece damaged where the Empire controls, for an Outlaw', () => {
      const base = withFlagship('red')
      const s = planetOf(base, 'Weapon')
      const state = sent(flagshipAloneAt(base, s), 'empire', 'Ship', s)
      // A regent commands the Imperial ships where their Flagship stands, and so builds fresh.
      const loyal = take(state, onBoard('defense', 'upgrade', 'Starport'))
      expect(loyal.damaged).not.toContain(pieceAt(loyal, 'defense', 'upgrade'))
      const outlaw = withCampaignState(state, { regents: [] })
      const after = take(outlaw, onBoard('defense', 'upgrade', 'Starport'))
      expect(after.damaged).toContain(pieceAt(after, 'defense', 'upgrade'))
      expect(after.log).toContain(`red built a starport on their Flagship board, as the Defense Array (damaged: the Empire controls ${s})`)
    })

    it('opens a resource slot with a city, and not with a starport', () => {
      const base = withFlagship('red')
      const state = flagshipAloneAt(base, planetOf(base, 'Psionic'))
      const before = slotsOf(state, 'red').length
      expect(slotsOf(take(state, onBoard('control', 'upgrade', 'Starport')), 'red')).toHaveLength(before)
      expect(slotsOf(take(state, onBoard('control', 'upgrade', 'City')), 'red').length).toBeGreaterThan(before)
    })

    it('refuses a slot that is not open, and a kind the supply lacks', () => {
      const base = withFlagship('red')
      const state = flagshipAloneAt(base, planetOf(base, 'Material'))
      const answer = menu(building(state)).find(onBoard('crane', 'upgrade', 'City'))!
      expect(() => advance(state, { ...answer, slot: 'defense' }, registry)).toThrow(/may not build their Defense Array now/)
      expect(() => advance(state, { ...answer, row: 'armor' }, registry)).toThrow(/may not build their Ship Crane Armor now/)
      let next = state.figures
      for (const id of inSupply(state, 'red', 'City')) next = move(next, id, Location.trophies('yellow'))
      expect(() => advance({ ...state, figures: next }, answer, registry)).toThrow(/has no City to build/)
    })

    it('follows the rulebook\'s example: a damaged Ship Crane, repaired, and then its Armor at a Fuel planet', () => {
      // "Your Flagship is at a Material planet ... A Rival controls the system, so it is placed damaged."
      const base = withFlagship('red')
      const material = planetOf(base, 'Material')
      const held = sent(flagshipAloneAt(base, material), 'yellow', 'Ship', material, 2)
      const built = take(held, onBoard('crane', 'upgrade', 'Starport'))
      const crane = pieceAt(built, 'crane', 'upgrade')
      expect(built.damaged).toContain(crane)
      // At a Fuel planet the Armor waits for the repair.
      const fuel = flagshipAloneAt(built, planetOf(built, 'Fuel'))
      expect(slotsOffered(fuel)).not.toContain('crane armor City')
      const repaired = { ...fuel, damaged: fuel.damaged.filter((id) => id !== crane) }
      expect(slotsOffered(repaired)).toContain('crane armor City')
      const armored = take(repaired, onBoard('crane', 'armor', 'City'))
      expect(boardPieces(armored, 'red').map((p) => `${p.slot} ${p.row} ${p.piece}`)).toEqual(['crane upgrade Starport', 'crane armor City'])
    })
  })

  describe('a ship at the Flagship', () => {
    const shipsAt = (state: GameState, s: SystemId): FigureId[] => inSystem(state, s, 'red', 'Ship')

    it('builds one ship a turn in the Flagship\'s system, whatever starports the board has', () => {
      const base = withFlagship('red', { slipstream: 'Starport', defense: 'Starport' })
      const s = aGate(base)
      const state = flagshipAloneAt(base, s)
      expect(shipsLeftAtFlagship(state, 'red')).toBe(1)
      expect(builds(state).filter(aShip).map((a) => a['label'])).toEqual([`Build Ship at your Flagship in ${s}`])

      const after = take(state, aShip)
      expect(shipsAt(after, s)).toHaveLength(1)
      expect(after.damaged).not.toContain(shipsAt(after, s)[0])
      expect(after.log).toContain(`red built a ship at their Flagship in ${s}`)
      expect(shipsLeftAtFlagship(after, 'red')).toBe(0)
      expect(builds(after).some(aShip)).toBe(false)
    })

    it('builds one with no starport on the board at all', () => {
      const base = withFlagship('red')
      const state = flagshipAloneAt(base, aGate(base))
      expect(boardPieces(state, 'red')).toEqual([])
      expect(builds(state).some(aShip)).toBe(true)
    })

    it.each([false, true])('builds two with a Ship Crane, a Build each (Crane damaged: %s)', (worn) => {
      const base = withFlagship('red', { crane: 'City' })
      const s = aGate(base)
      const fresh = flagshipAloneAt(base, s)
      const state = worn ? damage(fresh, pieceAt(fresh, 'crane', 'upgrade')) : fresh
      expect(shipsLeftAtFlagship(state, 'red')).toBe(2)
      const one = take(state, aShip)
      expect(shipsLeftAtFlagship(one, 'red')).toBe(1)
      const two = take(one, aShip)
      expect(shipsAt(two, s)).toHaveLength(2)
      expect(shipsLeftAtFlagship(two, 'red')).toBe(0)
      expect(builds(two).some(aShip)).toBe(false)
    })

    it('clears the count at the turn\'s end', () => {
      const base = withFlagship('red')
      const state = take(flagshipAloneAt(base, aGate(base)), aShip)
      expect(shipsLeftAtFlagship(state, 'red')).toBe(0)
      const lead = { faction: 'red', suit: 'Construction', strength: 3 } as GameState['lead']
      const ended = advance({ ...state, current: 'red', lead }, { type: 'turn/end', faction: 'red' }, registry).state
      expect(shipsLeftAtFlagship(ended, 'red')).toBe(1)
      expect(builds(ended).some(aShip)).toBe(true)
    })

    it('places the ship damaged where a rival controls, and fresh for Hidden Harbors\' holder', () => {
      const base = withFlagship('red')
      const s = aGate(base)
      const held = sent(flagshipAloneAt(base, s), 'yellow', 'Ship', s, 2)
      const after = take(held, aShip)
      expect(after.damaged).toContain(shipsAt(after, s)[0])
      expect(after.log).toContain(`red built a ship at their Flagship in ${s} (damaged: yellow controls ${s})`)
      const harbored = take({ ...held, lores: { red: [HIDDEN_HARBORS] } }, aShip)
      expect(harbored.damaged).not.toContain(shipsAt(harbored, s)[0])
    })

    it('is not offered with no ship in the supply, or to a player without a Flagship', () => {
      const base = withFlagship('red')
      let next = base.figures
      for (const id of inSupply(base, 'red', 'Ship')) next = move(next, id, Location.trophies('yellow'))
      expect(builds(flagshipAloneAt({ ...base, figures: next }, aGate(base))).some(aShip)).toBe(false)
      expect(builds(base, 'yellow').some(aShip)).toBe(false)
      expect(shipsLeftAtFlagship(base, 'yellow')).toBe(0)
    })

    it('refuses a ship beyond the turn\'s count', () => {
      const base = withFlagship('red')
      const state = flagshipAloneAt(base, aGate(base))
      const answer = menu(building(state)).find(aShip)!
      const built = take(state, aShip)
      expect(() => advance(built, answer, registry)).toThrow(/may not build a ship at their Flagship now/)
    })

    it('leaves a Free starport the player controls its own ship, in the same system too', () => {
      // A planet with a Free starport and the Flagship alone: red controls it, and so the starport.
      const base = withFlagship('red')
      const s = planetOf(base, 'Relic')
      const state = sent(flagshipAloneAt(base, s), 'free', 'Starport', s)
      const atStarport = (a: Action): boolean => a.type === 'action/build' && a['piece'] === 'Ship' && a['system'] === s
      expect(builds(state).some(atStarport)).toBe(true)
      expect(builds(state).some(aShip)).toBe(true)
      // The Flagship's one ship is counted at the Flagship: the starport still builds its own.
      const one = take(state, aShip)
      expect(builds(one).some(aShip)).toBe(false)
      expect(builds(one).some(atStarport)).toBe(true)
      const two = take(one, atStarport)
      expect(shipsAt(two, s)).toHaveLength(2)
      expect(builds(two).some(atStarport)).toBe(false)
    })
  })

  describe('a repair', () => {
    const repairs = (state: GameState): readonly Action[] => {
      const r = advance({ ...state, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Repair', then: STOP }, registry)
      return r.continue.kind === 'ask' && r.continue.prompt === 'Repair' ? r.continue.actions.filter((a) => a.type === 'action/repair') : []
    }

    it('names a board piece by its slot', () => {
      const state = withFlagship('red', { crane: 'Starport' })
      expect(boardPieceLabel(state, pieceAt(state, 'crane', 'upgrade'))).toBe('Ship Crane')
      const armor = inSupply(state, 'red', 'City')[0]!
      const armored = { ...state, figures: move(state.figures, armor, BoardSlot.armor('red', 'crane')) }
      expect(boardPieceLabel(armored, armor)).toBe('Ship Crane Armor')
      // A piece on the map, or in a supply, is left to the base rules.
      expect(boardPieceLabel(state, inSupply(state, 'red', 'City')[0]!)).toBeUndefined()
      expect(boardPieceLabel(state, flagshipOf(state, 'red')!)).toBeUndefined()
    })

    it('is offered for a damaged board piece, by name, and repairs it', () => {
      const base = withFlagship('red', { crane: 'Starport', hull: 'City' })
      const crane = pieceAt(base, 'crane', 'upgrade')
      const state = damage(base, crane)
      const offer = repairs(state)
      expect(offer.map((a) => a['label'])).toEqual(['Repair Ship Crane'])
      expect(offer[0]!['figure']).toBe(crane)
      const after = advance({ ...state, current: 'red' }, offer[0]!, registry).state
      expect(after.damaged).not.toContain(crane)
      expect(after.log).toContain('red repaired the Ship Crane')
      expect(boardPieces(after, 'red').find((p) => p.slot === 'crane')!.damaged).toBe(false)
    })

    it('names a ship on the map as the base rules do', () => {
      const base = withFlagship('red')
      const s = base.board.systems.find((x) => inSystem(base, x, 'red', 'Ship').length > 0)!
      const ship = inSystem(base, s, 'red', 'Ship')[0]!
      expect(repairs(damage(base, ship)).map((a) => a['label'])).toEqual([`Repair Ship in ${s}`])
    })
  })
})

/** The answer to the question asked, chosen by a test of the option. */
function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('nothing is asked')
  const answer = r.continue.actions.find(pick)
  if (answer === undefined) {
    throw new Error(`not offered, among: ${r.continue.actions.map((a) => String(a['label'] ?? a.type)).join(' | ')}`)
  }
  return applyExternal(r, answer, registry)
}
const ofType = (type: string, also: (a: Action) => boolean = () => true) => (a: Action): boolean => a.type === type && also(a)
const labelled = (label: string) => (a: Action): boolean => a['label'] === label
const labels = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => String(a['label'])) : [])
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const going = (to: SystemId) => (a: Action): boolean => a['to'] === to

/** A gate with a planet of its cluster and another gate beside it. */
function lane(state: GameState): { planet: SystemId; gate: SystemId; next: SystemId } {
  for (const gate of state.board.systems.filter((s) => system(s).isGate)) {
    const around = connectedSystems(state.board, gate)
    const planet = around.find((s) => !system(s).isGate && system(s).cluster === system(gate).cluster)
    const next = around.find((s) => system(s).isGate)
    if (planet !== undefined && next !== undefined) return { planet, gate, next }
  }
  throw new Error('no gate has a planet and a gate beside it')
}

/**
 * Red's Flagship at a planet with `ships` of red's ships, and that planet, its gate and the next
 * gate otherwise empty: no Imperial ship, no rival and no Blight to stop a run or ask a question.
 */
function field(ships = 0, start: StartingPieces = {}): { state: GameState; planet: SystemId; gate: SystemId; next: SystemId } {
  const base = withFlagship('red', start)
  const { planet, gate, next } = lane(base)
  const cleared = emptied(emptied(emptied(base, planet), gate), next)
  const state = sent(flagshipTo(cleared, 'red', planet), 'red', 'Ship', planet, ships)
  expect(inSystem(state, planet, 'red', 'Ship')).toHaveLength(ships)
  return { state: { ...state, current: 'red' }, planet, gate, next }
}

/** A Free starport in a system, which launches a catapult for whoever controls the system. */
function freePort(state: GameState, s: SystemId): GameState {
  const next = sent(state, 'free', 'Starport', s)
  expect(inSystem(next, s, 'free', 'Starport')).toHaveLength(1)
  return next
}

describe('moving a Flagship', () => {
  const PICK = 'campaign/flagship-pick'
  const ALONE = 'campaign/flagship-move'
  const ALONG = 'campaign/flagship-along'
  const FLEET = 'action/move-pick'
  const LEG = 'action/move-more'
  const ESCORT = 'campaign/escort'

  /** What a Move offers `faction`, on their own turn. */
  const moving = (state: GameState, faction: FactionId = 'red'): RuleResult =>
    advance({ ...state, current: faction }, { type: 'action/take', faction, action: 'Move', then: STOP }, registry)
  const redShips = (state: GameState, s: SystemId): number => inSystem(state, s, 'red', 'Ship').length
  /** The Imperial ships a regent may bring, as the escort question counts them. */
  const escorts = (r: RuleResult): number[] =>
    r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === ESCORT).map((a) => a['imperial'] as number) : []

  describe('with a fleet', () => {
    it('asks whether the Flagship goes too, once the ships that leave are chosen', () => {
      const { state, planet, gate } = field(2)
      const pick = answered(moving(state), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const asked = answered(pick, labelled(`Move 2 ships to ${gate}`))
      expect(offered(asked)).toEqual([ALONG, ALONG])
      expect(labels(asked)).toEqual(['Bring your Flagship', 'Leave your Flagship'])
      expect(prompt(asked)).toBe(`Your Flagship — does it go to ${gate} with the 2 ships?`)
      // Nothing has moved yet.
      expect(redShips(asked.state, planet)).toBe(2)
      expect(flagshipSystem(asked.state, 'red')).toBe(planet)
    })

    it('goes when the answer is to bring it', () => {
      const { state, planet, gate } = field(2)
      const pick = answered(moving(state), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const after = answered(answered(pick, labelled(`Move 1 ship to ${gate}`)), labelled('Bring your Flagship'))
      expect(flagshipSystem(after.state, 'red')).toBe(gate)
      expect(redShips(after.state, gate)).toBe(1)
      expect(redShips(after.state, planet)).toBe(1)
      expect(after.state.log.slice(-2)).toEqual([`red moved 1 ship ${planet} → ${gate}`, `red's Flagship went with them to ${gate}`])
      expect(offered(after)).toEqual(['test/stop'])
    })

    it('stays when the answer is to leave it', () => {
      const { state, planet, gate } = field(2)
      const pick = answered(moving(state), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const after = answered(answered(pick, labelled(`Move 2 ships to ${gate}`)), labelled('Leave your Flagship'))
      expect(flagshipSystem(after.state, 'red')).toBe(planet)
      expect(redShips(after.state, gate)).toBe(2)
      expect(after.state.log.at(-1)).toBe(`red moved 2 ships ${planet} → ${gate}`)
      expect(offered(after)).toEqual(['test/stop'])
    })

    it('asks nothing of a fleet that leaves another system', () => {
      const { state, gate, next } = field(0)
      const elsewhere = sent(state, 'red', 'Ship', next, 2)
      const pick = answered(moving(elsewhere), ofType(FLEET, (a) => a['from'] === next && a['to'] === gate))
      expect(labels(pick)).toEqual([`Move 2 ships to ${gate}`, `Move 1 ship to ${gate}`, 'Cancel'])
      const after = answered(pick, labelled(`Move 2 ships to ${gate}`))
      expect(offered(after)).toEqual(['test/stop'])
      expect(redShips(after.state, gate)).toBe(2)
    })

    it('asks nothing of a rival whose fleet leaves the Flagship\'s system', () => {
      const { state, planet, gate } = field(0)
      const shared = sent(state, 'yellow', 'Ship', planet, 2)
      const pick = answered(moving(shared, 'yellow'), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      expect(labels(pick)).toEqual([`Move 2 ships to ${gate}`, `Move 1 ship to ${gate}`, 'Cancel'])
      const after = answered(pick, labelled(`Move 2 ships to ${gate}`))
      expect(offered(after)).toEqual(['test/stop'])
      expect(flagshipSystem(after.state, 'red')).toBe(planet)
    })

    it('asks nothing of a player without a Flagship', () => {
      const base = table()
      const { planet, gate } = lane(base)
      const state = sent(emptied(emptied(base, planet), gate), 'red', 'Ship', planet, 2)
      const pick = answered(moving(state), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      expect(labels(pick)).toEqual([`Move 2 ships to ${gate}`, `Move 1 ship to ${gate}`, 'Cancel'])
      expect(offered(answered(pick, labelled(`Move 2 ships to ${gate}`)))).toEqual(['test/stop'])
    })
  })

  describe('alone', () => {
    it('is offered by the Move itself where its player has no ships beside it, to each system next to it', () => {
      const { state, planet } = field(0)
      const picks = (moving(state).continue as { actions: readonly Action[] }).actions.filter((a) => a.type === PICK)
      expect(picks.map((a) => a['from'])).toEqual(picks.map(() => planet))
      expect(picks.map((a) => String(a['to'])).sort()).toEqual([...connectedSystems(state.board, planet)].sort())
    })

    it('moves one system and stops, with no starport to launch it', () => {
      const { state, planet, gate } = field(0, { slipstream: 'Starport', hull: 'Starport' })
      const asked = answered(moving(state), ofType(PICK, going(gate)))
      expect(labels(asked)).toEqual([`Move your Flagship to ${gate}`, 'Cancel'])
      const after = answered(asked, ofType(ALONE))
      expect(flagshipSystem(after.state, 'red')).toBe(gate)
      expect(after.state.log.at(-1)).toBe(`red moved their Flagship ${planet} → ${gate}`)
      // The starports on its board launch nothing (p22): the move is over.
      expect(offered(after)).toEqual(['test/stop'])
    })

    it('is given a way back before it moves', () => {
      const { state, planet, gate } = field(0)
      const back = answered(answered(moving(state), ofType(PICK, going(gate))), labelled('Cancel'))
      expect(flagshipSystem(back.state, 'red')).toBe(planet)
      expect(offered(back)).toEqual(['test/stop'])
    })

    it('runs on through the gates from a Free starport its player controls', () => {
      const { state: bare, planet, gate, next } = field(0)
      const state = freePort(bare, planet)
      expect(rules(state, 'red', planet)).toBe(true)
      const offer = moving(state)
      expect(labels(offer)).toContain(`Move your Flagship ${planet} → ${gate} — and further`)
      const atGate = answered(answered(offer, ofType(PICK, going(gate))), ofType(ALONE))
      expect(flagshipSystem(atGate.state, 'red')).toBe(gate)
      expect(prompt(atGate)).toBe(`Catapult — continue from ${gate}?`)
      const onward = answered(atGate, ofType(LEG, going(next)))
      expect(flagshipSystem(onward.state, 'red')).toBe(next)
      expect(onward.state.log.at(-1)).toBe(`red continued their Flagship to ${next}`)
      // Still on the gates, so the run may go on again, or stop here.
      expect(prompt(onward)).toBe(`Catapult — continue from ${next}?`)
      const stopped = answered(onward, labelled('Stop here'))
      expect(flagshipSystem(stopped.state, 'red')).toBe(next)
      expect(offered(stopped)).toEqual(['test/stop'])
    })

    it('ends its run at a planet', () => {
      const { state: bare, planet, gate } = field(0)
      const state = freePort(bare, planet)
      const atGate = answered(answered(moving(state), ofType(PICK, going(gate))), ofType(ALONE))
      const back = answered(atGate, ofType(LEG, going(planet)))
      expect(flagshipSystem(back.state, 'red')).toBe(planet)
      expect(offered(back)).toEqual(['test/stop'])
    })

    it('does not run on from a Free starport a rival controls', () => {
      const { state: bare, planet, gate } = field(0)
      // Two fresh rival ships outnumber the Flagship's one.
      const state = sent(freePort(bare, planet), 'yellow', 'Ship', planet, 2)
      expect(rules(state, 'red', planet)).toBe(false)
      const after = answered(answered(moving(state), ofType(PICK, going(gate))), ofType(ALONE))
      expect(flagshipSystem(after.state, 'red')).toBe(gate)
      expect(offered(after)).toEqual(['test/stop'])
    })

    it('ends its run at a gate a rival controls', () => {
      const { state: bare, planet, gate, next } = field(0)
      // An outlaw's two ships hold the next gate; the Empire's truce is not in question.
      const held = sent(freePort(bare, planet), 'yellow', 'Ship', next, 2)
      const state = withCampaignState(held, { regents: campaignState(held).regents.filter((f) => f !== 'yellow') })
      const atGate = answered(answered(moving(state), ofType(PICK, going(gate))), ofType(ALONE))
      expect(labels(atGate)).toContain(`Continue to ${next}`)
      const stopped = answered(atGate, ofType(LEG, going(next)))
      expect(flagshipSystem(stopped.state, 'red')).toBe(next)
      expect(offered(stopped)).toEqual(['test/stop'])
    })

    it('is offered in a fleet\'s own question where its player has ships beside it', () => {
      const { state, planet, gate } = field(2)
      const offer = moving(state)
      expect(offered(offer)).not.toContain(PICK)
      const pick = answered(offer, ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      expect(labels(pick)).toEqual([`Move 2 ships to ${gate}`, `Move 1 ship to ${gate}`, 'Only your Flagship', 'Cancel'])
      const after = answered(pick, labelled('Only your Flagship'))
      expect(flagshipSystem(after.state, 'red')).toBe(gate)
      expect(redShips(after.state, planet)).toBe(2)
      expect(offered(after)).toEqual(['test/stop'])
    })

    it('pays Gate Ports\' toll as a ship does, moving into a rival\'s gate', () => {
      const { state: bare, gate } = field(0)
      const tolled: GameState = {
        ...sent(sent(bare, 'yellow', 'Starport', gate), 'yellow', 'Ship', gate, 2),
        lores: { yellow: [GATE_PORTS] },
      }
      expect(rules({ ...tolled, current: 'yellow' }, 'yellow', gate)).toBe(true)
      const after = answered(answered(moving(tolled), ofType(PICK, going(gate))), ofType(ALONE))
      expect(figures(after.state, Location.captives('yellow'), 'red', 'Agent')).toHaveLength(1)
      expect(after.state.log).toContain('yellow captured a red agent (Gate Ports)')
    })

    it('refuses a system that is not next to it', () => {
      const { state, planet } = field(0)
      const far = state.board.systems.find((s) => s !== planet && !connectedSystems(state.board, planet).includes(s))!
      const move: Action = { type: ALONE, faction: 'red', from: planet, to: far, then: STOP }
      expect(() => advance(state, move, registry)).toThrow(/is not next to/)
    })
  })

  describe('control', () => {
    it('follows the Flagship', () => {
      const { state, planet, gate } = field(0)
      expect(rules(state, 'red', planet)).toBe(true)
      expect(rules(state, 'red', gate)).toBe(false)
      const after = answered(answered(moving(state), ofType(PICK, going(gate))), ofType(ALONE)).state
      expect(rules({ ...after, current: 'red' }, 'red', gate)).toBe(true)
      expect(rules({ ...after, current: 'red' }, 'red', planet)).toBe(false)
    })
  })

  describe('a catapult run with a fleet', () => {
    /** Two ships and the Flagship launched from a Free starport into the gate. */
    function launched(ships = 2): { run: RuleResult; planet: SystemId; gate: SystemId; next: SystemId } {
      const { state: bare, planet, gate, next } = field(ships)
      const pick = answered(moving(freePort(bare, planet)), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const run = answered(answered(pick, labelled(`Move ${ships} ship${ships === 1 ? '' : 's'} to ${gate}`)), labelled('Bring your Flagship'))
      expect(flagshipSystem(run.state, 'red')).toBe(gate)
      expect(prompt(run)).toBe(`Catapult — continue from ${gate}?`)
      return { run, planet, gate, next }
    }

    it('asks again at each leg, and the Flagship goes on or is dropped at the gate', () => {
      const { run, gate, next } = launched()
      const size = answered(run, ofType(LEG, going(next)))
      expect(labels(size)).toEqual([
        `Continue 2 ships to ${next}`,
        `Continue 1 ship to ${next} (leave 1 behind)`,
        'Only your Flagship',
        'Stop here',
      ])
      const asked = answered(size, labelled(`Continue 2 ships to ${next}`))
      expect(labels(asked)).toEqual(['Bring your Flagship', 'Leave your Flagship'])

      const brought = answered(asked, labelled('Bring your Flagship'))
      expect(flagshipSystem(brought.state, 'red')).toBe(next)
      expect(redShips(brought.state, next)).toBe(2)

      const dropped = answered(asked, labelled('Leave your Flagship'))
      expect(flagshipSystem(dropped.state, 'red')).toBe(gate)
      expect(redShips(dropped.state, next)).toBe(2)
    })

    it('picks up no Flagship it left behind: later legs ask nothing', () => {
      const { run, gate, next } = launched()
      const dropped = answered(answered(answered(run, ofType(LEG, going(next))), labelled(`Continue 2 ships to ${next}`)), labelled('Leave your Flagship'))
      // The fleet turns back through the gate the Flagship was dropped at, and goes by it.
      const size = answered(dropped, ofType(LEG, going(gate)))
      expect(labels(size)).toEqual([`Continue 2 ships to ${gate}`, `Continue 1 ship to ${gate} (leave 1 behind)`, 'Stop here'])
      const back = answered(size, labelled(`Continue 2 ships to ${gate}`))
      expect(offered(back)).not.toContain(ALONG)
      const on = answered(back, ofType(LEG, going(next)))
      expect(labels(on)).not.toContain('Only your Flagship')
      expect(flagshipSystem(on.state, 'red')).toBe(gate)
    })

    it('may send the Flagship on alone and leave the ships at the gate', () => {
      const { run, gate, next } = launched()
      const alone = answered(answered(run, ofType(LEG, going(next))), labelled('Only your Flagship'))
      expect(flagshipSystem(alone.state, 'red')).toBe(next)
      expect(redShips(alone.state, gate)).toBe(2)
      expect(alone.state.log.at(-1)).toBe(`red continued their Flagship to ${next}`)
      // The run is the Flagship's now.
      expect(prompt(alone)).toBe(`Catapult — continue from ${next}?`)
    })

    it('asks how many of a run of one ship, since the Flagship may be the one to go on', () => {
      const { run, gate, next } = launched(1)
      const size = answered(run, ofType(LEG, going(next)))
      expect(labels(size)).toEqual([`Continue 1 ship to ${next}`, 'Only your Flagship', 'Stop here'])
      const asked = answered(size, labelled(`Continue 1 ship to ${next}`))
      expect(labels(asked)).toEqual(['Bring your Flagship', 'Leave your Flagship'])
      const left = answered(asked, labelled('Leave your Flagship'))
      expect(redShips(left.state, next)).toBe(1)
      expect(flagshipSystem(left.state, 'red')).toBe(gate)
    })

    it('leaves a run without the Flagship as the base rules have it: one ship goes on unasked', () => {
      const { state: bare, planet, gate, next } = field(1)
      const pick = answered(moving(freePort(bare, planet)), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const run = answered(answered(pick, labelled(`Move 1 ship to ${gate}`)), labelled('Leave your Flagship'))
      const on = answered(run, ofType(LEG, going(next)))
      expect(redShips(on.state, next)).toBe(1)
      expect(flagshipSystem(on.state, 'red')).toBe(planet)
    })
  })

  describe('a regent\'s Imperial escort', () => {
    /** Red, a regent, with their Flagship, `ships` of their own and two Imperial ships at the planet. */
    function escorted(ships: number): { state: GameState; planet: SystemId; gate: SystemId } {
      const { state: bare, planet, gate } = field(ships)
      const state = sent(bare, 'empire', 'Ship', planet, 2)
      expect(inSystem(state, planet, 'empire', 'Ship')).toHaveLength(2)
      expect(campaignState(state).regents).toContain('red')
      return { state, planet, gate }
    }

    it('is still asked, after the Flagship\'s question', () => {
      const { state, planet, gate } = escorted(1)
      const pick = answered(moving(state), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const asked = answered(pick, labelled(`Move 1 ship to ${gate}`))
      expect(offered(asked)).toEqual([ALONG, ALONG])
      const left = answered(asked, labelled('Leave your Flagship'))
      // One ship of their own moves, so one Imperial ship may.
      expect(escorts(left)).toEqual([1, 0])
    })

    it('counts a Flagship brought along as one more Loyal ship', () => {
      const { state, planet, gate } = escorted(1)
      const pick = answered(moving(state), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const brought = answered(answered(pick, labelled(`Move 1 ship to ${gate}`)), labelled('Bring your Flagship'))
      expect(escorts(brought)).toEqual([2, 1, 0])
      const after = answered(brought, ofType(ESCORT, (a) => a['imperial'] === 2))
      expect(flagshipSystem(after.state, 'red')).toBe(gate)
      expect(redShips(after.state, gate)).toBe(1)
      expect(inSystem(after.state, gate, 'empire', 'Ship')).toHaveLength(2)
    })

    it('lets a Flagship that moves alone bring one Imperial ship', () => {
      const { state, planet, gate } = escorted(0)
      const asked = answered(answered(moving(state), ofType(PICK, going(gate))), ofType(ALONE))
      expect(escorts(asked)).toEqual([1, 0])
      const after = answered(asked, ofType(ESCORT, (a) => a['imperial'] === 1))
      expect(flagshipSystem(after.state, 'red')).toBe(gate)
      expect(inSystem(after.state, gate, 'empire', 'Ship')).toHaveLength(1)
      expect(inSystem(after.state, planet, 'empire', 'Ship')).toHaveLength(1)
    })

    it('keeps both questions on each leg of a run: the Flagship first, then the Imperial ships still with it', () => {
      const { state: bare, planet, gate } = escorted(1)
      const { next } = lane(bare)
      const pick = answered(moving(freePort(bare, planet)), ofType(FLEET, (a) => a['from'] === planet && a['to'] === gate))
      const brought = answered(answered(pick, labelled(`Move 1 ship to ${gate}`)), labelled('Bring your Flagship'))
      const atGate = answered(brought, ofType(ESCORT, (a) => a['imperial'] === 2))
      expect(prompt(atGate)).toBe(`Catapult — continue from ${gate}?`)

      const size = answered(atGate, ofType(LEG, going(next)))
      expect(labels(size)).toEqual([`Continue 1 ship to ${next}`, 'Only your Flagship', 'Stop here'])
      // The ship and the Flagship go on: two Loyal ships, so both Imperial ships may.
      const asked = answered(answered(size, labelled(`Continue 1 ship to ${next}`)), labelled('Bring your Flagship'))
      expect(escorts(asked)).toEqual([2, 1, 0])
      const all = answered(asked, ofType(ESCORT, (a) => a['imperial'] === 2))
      expect(flagshipSystem(all.state, 'red')).toBe(next)
      expect(redShips(all.state, next)).toBe(1)
      expect(inSystem(all.state, next, 'empire', 'Ship')).toHaveLength(2)

      // The Flagship goes on alone: one Loyal ship, so one Imperial ship may, of the run's two.
      const alone = answered(size, labelled('Only your Flagship'))
      expect(escorts(alone)).toEqual([1, 0])
      const one = answered(alone, ofType(ESCORT, (a) => a['imperial'] === 1))
      expect(flagshipSystem(one.state, 'red')).toBe(next)
      expect(redShips(one.state, gate)).toBe(1)
      expect(inSystem(one.state, next, 'empire', 'Ship')).toHaveLength(1)
      expect(inSystem(one.state, gate, 'empire', 'Ship')).toHaveLength(1)
    })

    it('asks an outlaw with a Flagship nothing about Imperial ships', () => {
      const { state: regent, planet, gate } = escorted(0)
      const state = withCampaignState(regent, { regents: campaignState(regent).regents.filter((f) => f !== 'red') })
      const after = answered(answered(moving(state), ofType(PICK, going(gate))), ofType(ALONE))
      expect(offered(after)).toEqual(['test/stop'])
      expect(inSystem(after.state, planet, 'empire', 'Ship')).toHaveLength(2)
    })

    it('gives Imperial Officers\' holder one move a system and destination, with the Imperial ships alone inside it', () => {
      const { state: bare, planet, gate } = escorted(0)
      const state: GameState = { ...bare, courtCards: place(bare.courtCards, [IMPERIAL_OFFICERS], CourtPile.secured('red')) }
      const offer = moving(state)
      const toGate = (offer.continue as { actions: readonly Action[] }).actions.filter((a) => a['from'] === planet && a['to'] === gate)
      expect(toGate.map((a) => a.type)).toEqual([PICK])
      const asked = answered(offer, ofType(PICK, going(gate)))
      expect(labels(asked)).toEqual([`Move your Flagship to ${gate}`, 'Only Imperial ships', 'Cancel'])
      // The Officers' holder brings any number with a Loyal ship, and the Flagship is one.
      expect(escorts(answered(asked, ofType(ALONE)))).toEqual([2, 1, 0])
    })
  })
})

describe('the Slipstream Drive', () => {
  const DRIVE = 'campaign/slipstream'
  const PICK = 'campaign/slipstream-pick'
  const GO = 'campaign/slipstream-go'
  const WITH_DRIVE: StartingPieces = { slipstream: 'Starport' }

  const prelude = (state: GameState, faction: FactionId = 'red'): RuleResult =>
    advance({ ...state, current: faction }, { type: 'turn/prelude', faction, suit: 'Mobilization', pips: 2 }, registry)
  const drive = (r: RuleResult): boolean => offered(r).includes(DRIVE)
  const redShips = (state: GameState, s: SystemId): number => inSystem(state, s, 'red', 'Ship').length

  it('is offered in the Prelude to a player who has built it', () => {
    const { state } = field(0, WITH_DRIVE)
    expect(slipstreamReady(state, 'red')).toBe(true)
    const r = prelude(state)
    expect(drive(r)).toBe(true)
    expect(labels(r)).toContain('Slipstream Drive: a Catapult move from your Flagship')
  })

  it('is not offered without the Upgrade, whatever else is on the board', () => {
    const { state } = field(2, { tractor: 'Starport', control: 'City', defense: 'Starport', crane: 'City', hull: 'Starport' })
    expect(slipstreamReady(state, 'red')).toBe(false)
    expect(drive(prelude(state))).toBe(false)
  })

  it('is not offered to a rival, nor to a player without a Flagship', () => {
    const { state } = field(0, WITH_DRIVE)
    expect(drive(prelude(state, 'yellow'))).toBe(false)
    expect(drive(prelude(table()))).toBe(false)
  })

  it('works damaged, as every Upgrade does', () => {
    const { state } = field(0, WITH_DRIVE)
    const worn: GameState = { ...state, damaged: [...state.damaged, contentsOf(state.figures, BoardSlot.upgrade('red', 'slipstream'))[0]!] }
    expect(drive(prelude(worn))).toBe(true)
  })

  it('is no part of a Move: only the Prelude offers it', () => {
    const { state } = field(2, WITH_DRIVE)
    const move = advance(state, { type: 'action/take', faction: 'red', action: 'Move', then: STOP }, registry)
    expect(offered(move).filter((t) => t.startsWith('campaign/slipstream'))).toEqual([])
  })

  it('asks where to, among the systems next to the Flagship, and then who goes', () => {
    const { state, planet, gate } = field(2, WITH_DRIVE)
    const where = answered(prelude(state), ofType(DRIVE))
    expect(prompt(where)).toBe('Slipstream Drive — a Catapult move from your Flagship')
    const picks = (where.continue as { actions: readonly Action[] }).actions.filter((a) => a.type === PICK)
    expect(picks.map((a) => a['from'])).toEqual(picks.map(() => planet))
    expect(picks.map((a) => String(a['to'])).sort()).toEqual([...connectedSystems(state.board, planet)].sort())
    expect(labels(where).at(-1)).toBe('Cancel')
    const who = answered(where, ofType(PICK, going(gate)))
    expect(labels(who)).toEqual([
      `Catapult 2 ships to ${gate}`,
      `Catapult 1 ship to ${gate}`,
      `Catapult your Flagship alone to ${gate}`,
      'Cancel',
    ])
  })

  it('launches the Flagship alone with no starport, and its run goes on through the gates', () => {
    const { state, planet, gate, next } = field(2, WITH_DRIVE)
    const who = answered(answered(prelude(state), ofType(DRIVE)), ofType(PICK, going(gate)))
    const atGate = answered(who, ofType(GO, (a) => a['flagship'] === true))
    expect(flagshipSystem(atGate.state, 'red')).toBe(gate)
    expect(redShips(atGate.state, planet)).toBe(2)
    expect(atGate.state.log.slice(-2)).toEqual([
      `red's Slipstream Drive launched their Flagship from ${planet}`,
      `red continued their Flagship to ${gate}`,
    ])
    expect(prompt(atGate)).toBe(`Catapult — continue from ${gate}?`)
    const on = answered(atGate, ofType('action/move-more', going(next)))
    expect(flagshipSystem(on.state, 'red')).toBe(next)
  })

  it('launches other ships from the Flagship, which stays, and asks nothing about it', () => {
    const { state, planet, gate, next } = field(2, WITH_DRIVE)
    const who = answered(answered(prelude(state), ofType(DRIVE)), ofType(PICK, going(gate)))
    const atGate = answered(who, ofType(GO, (a) => a['count'] === 2))
    expect(redShips(atGate.state, gate)).toBe(2)
    expect(flagshipSystem(atGate.state, 'red')).toBe(planet)
    expect(atGate.state.log.slice(-2)).toEqual([`red's Slipstream Drive launched a catapult from ${planet}`, `red continued 2 ships to ${gate}`])
    // The run is the ships' own: it goes on, one may be dropped, and the Flagship is not in it.
    const size = answered(atGate, ofType('action/move-more', going(next)))
    expect(labels(size)).toEqual([`Continue 2 ships to ${next}`, `Continue 1 ship to ${next} (leave 1 behind)`, 'Stop here'])
    const on = answered(size, labelled(`Continue 1 ship to ${next} (leave 1 behind)`))
    expect(redShips(on.state, next)).toBe(1)
    expect(redShips(on.state, gate)).toBe(1)
    expect(flagshipSystem(on.state, 'red')).toBe(planet)
  })

  it('may send some of the ships and keep the rest beside the Flagship', () => {
    const { state, planet, gate } = field(3, WITH_DRIVE)
    const who = answered(answered(prelude(state), ofType(DRIVE)), ofType(PICK, going(gate)))
    const after = answered(who, ofType(GO, (a) => a['count'] === 1))
    expect(redShips(after.state, gate)).toBe(1)
    expect(redShips(after.state, planet)).toBe(2)
  })

  it('offers only the Flagship where no other ship of its player stands', () => {
    const { state, gate } = field(0, WITH_DRIVE)
    const who = answered(answered(prelude(state), ofType(DRIVE)), ofType(PICK, going(gate)))
    expect(labels(who)).toEqual([`Catapult your Flagship alone to ${gate}`, 'Cancel'])
  })

  it('is used once a turn, and comes back with the next', () => {
    const { state, gate } = field(0, WITH_DRIVE)
    const who = answered(answered(prelude(state), ofType(DRIVE)), ofType(PICK, going(gate)))
    const moved = answered(who, ofType(GO, (a) => a['flagship'] === true))
    const stopped = answered(moved, labelled('Stop here'))
    expect(slipstreamReady(stopped.state, 'red')).toBe(false)
    // Back in the Prelude, or past it where nothing else is left to spend: the Drive is not there.
    expect(drive(stopped)).toBe(false)
    expect(drive(prelude(stopped.state))).toBe(false)
    const again: Action = { type: GO, faction: 'red', to: gate, flagship: true, then: STOP }
    expect(() => advance(stopped.state, again, registry)).toThrow(/no Slipstream Drive to use now/)

    const lead = { faction: 'red', suit: 'Mobilization', strength: 3 } as GameState['lead']
    const ended = advance({ ...stopped.state, current: 'red', lead }, { type: 'turn/end', faction: 'red' }, registry).state
    expect(slipstreamReady(ended, 'red')).toBe(true)
    expect(drive(prelude(ended))).toBe(true)
  })

  it('spends nothing when the player backs out, at either question', () => {
    const { state, planet, gate } = field(1, WITH_DRIVE)
    const where = answered(prelude(state), ofType(DRIVE))
    const out = answered(where, labelled('Cancel'))
    expect(drive(out)).toBe(true)
    const later = answered(answered(where, ofType(PICK, going(gate))), labelled('Cancel'))
    expect(drive(later)).toBe(true)
    expect(flagshipSystem(later.state, 'red')).toBe(planet)
    expect(slipstreamReady(later.state, 'red')).toBe(true)
  })

  it('refuses more ships than stand beside the Flagship', () => {
    const { state, gate } = field(1, WITH_DRIVE)
    const go: Action = { type: GO, faction: 'red', to: gate, count: 2, then: STOP }
    expect(() => advance(state, go, registry)).toThrow(/has no 2 ships/)
  })

  it('asks a regent which Imperial ships go with the ships it launches, as any move of theirs does', () => {
    const { state: bare, planet, gate } = field(2, WITH_DRIVE)
    const state = sent(bare, 'empire', 'Ship', planet, 3)
    const who = answered(answered(prelude(state), ofType(DRIVE)), ofType(PICK, going(gate)))
    const asked = answered(who, ofType(GO, (a) => a['count'] === 2))
    const escorts = (asked.continue as { actions: readonly Action[] }).actions.filter((a) => a.type === 'campaign/escort')
    expect(escorts.map((a) => a['imperial'])).toEqual([2, 1, 0])
    const after = answered(asked, ofType('campaign/escort', (a) => a['imperial'] === 2))
    expect(inSystem(after.state, gate, 'empire', 'Ship')).toHaveLength(2)
    expect(redShips(after.state, gate)).toBe(2)
  })

  it('takes no Imperial ship with a Flagship it launches alone, on any leg of the run', () => {
    const { state: bare, planet, gate, next } = field(0, WITH_DRIVE)
    const state = sent(bare, 'empire', 'Ship', planet, 2)
    const who = answered(answered(prelude(state), ofType(DRIVE)), ofType(PICK, going(gate)))
    const atGate = answered(who, ofType(GO, (a) => a['flagship'] === true))
    expect(offered(atGate)).not.toContain('campaign/escort')
    expect(flagshipSystem(atGate.state, 'red')).toBe(gate)
    const on = answered(atGate, ofType('action/move-more', going(next)))
    expect(offered(on)).not.toContain('campaign/escort')
    expect(flagshipSystem(on.state, 'red')).toBe(next)
    expect(inSystem(on.state, planet, 'empire', 'Ship')).toHaveLength(2)
  })
})

describe('the Control Array', () => {
  const TAX = 'action/tax-city'
  const WITH_ARRAY: StartingPieces = { control: 'City' }

  /** What a Tax offers `faction`, on their own turn. */
  const taxes = (state: GameState, faction: FactionId = 'red'): readonly Action[] => {
    const r = advance({ ...state, current: faction }, { type: 'action/take', faction, action: 'Tax', then: STOP }, registry)
    return r.continue.kind === 'ask' && r.continue.prompt === 'Tax' ? r.continue.actions.filter((a) => a.type === TAX) : []
  }
  const cityIn = (state: GameState, s: SystemId, color: ColorId): FigureId => inSystem(state, s, color, 'City')[0]!

  /**
   * Red's Flagship in a gate with nothing else in it, and in its cluster a Free city at one planet
   * and yellow's city at another, neither of which red controls. `away` is a planet of another
   * cluster with a Free city.
   */
  function cluster(start: StartingPieces = WITH_ARRAY): {
    state: GameState
    gate: SystemId
    free: SystemId
    rival: SystemId
    away: SystemId
  } {
    const base = withFlagship('red', start)
    const gate = base.board.systems.find((s) => system(s).isGate)!
    const planets = (n: number): SystemId[] => base.board.systems.filter((s) => !system(s).isGate && system(s).cluster === n)
    const [free, rival] = planets(system(gate).cluster) as [SystemId, SystemId]
    const away = planets(base.board.systems.map((s) => system(s).cluster).find((n) => n !== system(gate).cluster)!)[0]!
    let state = [gate, free, rival, away].reduce(emptied, base)
    state = sent(sent(sent(state, 'free', 'City', free), 'yellow', 'City', rival), 'free', 'City', away)
    expect([inSystem(state, free, 'free', 'City'), inSystem(state, rival, 'yellow', 'City'), inSystem(state, away, 'free', 'City')].map((c) => c.length)).toEqual([1, 1, 1])
    return { state: flagshipTo(state, 'red', gate), gate, free, rival, away }
  }
  const taxed = (state: GameState, options: readonly Action[]): SystemId[] => options.map((a) => a['system'] as SystemId)

  it('reaches every system of the gate\'s cluster while the Flagship is in the gate, and no other', () => {
    const { state, gate, free, rival, away } = cluster()
    expect([gate, free, rival].map((s) => controlArrayReaches(state, 'red', s))).toEqual([true, true, true])
    expect(controlArrayReaches(state, 'red', away)).toBe(false)
    expect(controlArrayReaches(state, 'yellow', free)).toBe(false)
  })

  it('offers each city of the cluster once, a rival\'s and a Free one, with no ship of the player\'s there', () => {
    const { state, free, rival, away } = cluster()
    const offered = taxes(state)
    expect(taxed(state, offered).filter((s) => s === free)).toEqual([free])
    expect(taxed(state, offered).filter((s) => s === rival)).toEqual([rival])
    expect(taxed(state, offered)).not.toContain(away)
    expect(offered.find((a) => a['system'] === free)!['city']).toBe(cityIn(state, free, 'free'))
    expect(offered.find((a) => a['system'] === rival)!['city']).toBe(cityIn(state, rival, 'yellow'))
  })

  it('takes no captive, and says so in what it offers', () => {
    const { state, rival } = cluster()
    const r = advance({ ...state, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP }, registry)
    const option = (r.continue as { actions: readonly Action[] }).actions.find((a) => a.type === TAX && a['system'] === rival)!
    expect(option['label']).toBe(`Tax yellow's city in ${rival} (+${planetResource(state, rival)})`)
    const captives = (s: GameState): number => contentsOf(s.figures, Location.captives('red')).length
    const before = captives(state)
    const after = applyExternal(r, option, registry).state
    expect(captives(after)).toBe(before)
    expect(after.log.some((line) => line.includes('captured'))).toBe(false)
    expect(after.log).toContain(`red taxed ${rival} (+${planetResource(state, rival)})`)
  })

  it('offers a city it has taxed this turn no second time', () => {
    const { state, free, rival } = cluster()
    const r = advance({ ...state, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP }, registry)
    const option = (r.continue as { actions: readonly Action[] }).actions.find((a) => a.type === TAX && a['system'] === free)!
    const after = applyExternal(r, option, registry).state
    expect(after.taxedThisTurn).toContain(cityIn(state, free, 'free'))
    expect(taxed(after, taxes(after))).not.toContain(free)
    expect(taxed(after, taxes(after))).toContain(rival)
  })

  it('offers nothing while the Flagship is at a planet, in the cluster or not', () => {
    const { state, free, rival } = cluster()
    // At the planet with the Free city, red controls it and taxes that one city as anyone would.
    const atPlanet = flagshipTo(state, 'red', free)
    expect(controlArrayReaches(atPlanet, 'red', rival)).toBe(false)
    expect(taxed(atPlanet, taxes(atPlanet))).not.toContain(rival)
  })

  it('offers nothing without the Upgrade, and works with a damaged one', () => {
    const none = cluster({ hull: 'City', tractor: 'Starport' })
    expect(taxed(none.state, taxes(none.state))).not.toContain(none.free)
    expect(taxed(none.state, taxes(none.state))).not.toContain(none.rival)

    const { state, free, rival } = cluster()
    const worn: GameState = { ...state, damaged: [...state.damaged, contentsOf(state.figures, BoardSlot.upgrade('red', 'control'))[0]!] }
    expect(taxed(worn, taxes(worn))).toEqual(expect.arrayContaining([free, rival]))
  })

  it('reaches a city in the gate itself, which is in its own cluster', () => {
    const { state: base, gate } = cluster()
    // A rival's city at the gate, as Gate Stations builds one, and the planets of the cluster bare.
    const state: GameState = { ...sent(base, 'yellow', 'City', gate), lores: { yellow: [GATE_STATIONS] } }
    const city = cityIn(state, gate, 'yellow')
    expect(taxes(state).some((a) => a['city'] === city)).toBe(true)
  })

  it('leaves a rival regent\'s city under the Imperial Truce alone', () => {
    const { state: steward, free, rival } = cluster()
    // Red is this table's Steward, whose Imperial Authority lifts the Truce for its own taxes.
    const state: GameState = { ...steward, lores: { ...steward.lores, red: [] } }
    expect(campaignState(state).regents).toEqual(expect.arrayContaining(['red', 'yellow']))
    const truce = sent(state, 'empire', 'Ship', rival)
    expect(taxed(truce, taxes(truce))).not.toContain(rival)
    expect(taxed(truce, taxes(truce))).toContain(free)
    // An outlaw's city has no truce to stand behind.
    const outlaw = withCampaignState(truce, { regents: campaignState(truce).regents.filter((f) => f !== 'yellow') })
    expect(taxed(outlaw, taxes(outlaw))).toContain(rival)
  })

  it('takes a captive as any tax does where the player controls the rival\'s system', () => {
    const { state, rival } = cluster()
    const held = sent(state, 'red', 'Ship', rival, 2)
    expect(rules({ ...held, current: 'red' }, 'red', rival)).toBe(true)
    const r = advance({ ...held, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP }, registry)
    const option = (r.continue as { actions: readonly Action[] }).actions.find((a) => a.type === TAX && a['system'] === rival)!
    expect(option['label']).toBe(`Tax yellow's city in ${rival} (+${planetResource(held, rival)}, capture an agent)`)
    const after = applyExternal(r, option, registry).state
    expect(figures(after, Location.captives('red'), 'yellow', 'Agent')).toHaveLength(1)
  })

  it('gives a rival with no Control Array nothing in the cluster', () => {
    const { state, free, rival } = cluster()
    expect(taxed(state, taxes(state, 'blue'))).not.toContain(free)
    expect(taxed(state, taxes(state, 'blue'))).not.toContain(rival)
  })
})

/** Pieces from a player's supply set down on their Flagship board, fresh unless named as worn. */
type Onto = readonly [Slot, Row, 'City' | 'Starport', 'damaged'?]
function boarded(state: GameState, faction: FactionId, ...pieces: readonly Onto[]): GameState {
  let next = state
  for (const [slot, row, piece, worn] of pieces) {
    const id = inSupply(next, faction, piece)[0]!
    next = {
      ...next,
      figures: move(next.figures, id, BoardSlot[row](faction, slot)),
      damaged: worn === undefined ? next.damaged : [...next.damaged, id],
    }
  }
  return next
}
const onSlot = (state: GameState, slot: Slot, row: Row, faction: FactionId = 'red'): FigureId =>
  contentsOf(state.figures, BoardSlot[row](faction, slot))[0]!
const worn = (state: GameState, ...ids: readonly FigureId[]): GameState => ({ ...state, damaged: [...state.damaged, ...ids] })
const trophies = (state: GameState, faction: FactionId): readonly FigureId[] => contentsOf(state.figures, Location.trophies(faction))

/** A resource in every slot a player has open, so a city back in their supply leaves one stranded. */
function stocked(state: GameState, faction: FactionId): GameState {
  const empty = (s: GameState): number => slotsOf(s, faction).filter((slot) => contentsOf(s.resources, slot).length === 0).length
  let next = state
  for (let i = 0; empty(next) > 0; i++) {
    const r = RESOURCES[i % RESOURCES.length]!
    next = { ...next, resources: gain(next.resources, slotsOf(next, faction), r, `overflow:${faction}`).tracker }
  }
  return next
}

describe('a Flagship in battle', () => {
  /*
   * The dice as a test sets them, by face: S1 is a hit and S2 blank; A1 is 2 hits and a self-hit,
   * A2 blank, A4 a hit and a self-hit, A5 a hit and an intercept; R2 is 2 keys and an intercept,
   * R3 a key and a building hit, R4 a self-hit and a key, R5 an intercept.
   */
  type Face = 'S1' | 'S2' | 'A1' | 'A2' | 'A4' | 'A5' | 'R2' | 'R3' | 'R4' | 'R5'
  const DIE = { S: 'Skirmish', A: 'Assault', R: 'Raid' } as const

  /** A battle with its dice rolled, showing `faces`: kept dice go straight to the hits. */
  function rolled(state: GameState, faction: FactionId, enemy: ColorId, s: SystemId, faces: readonly Face[]): RuleResult {
    const rolls = faces.map((f) => ({ die: DIE[f[0] as 'S' | 'A' | 'R'], face: Number(f[1]) }))
    const pool = {
      skirmish: rolls.filter((r) => r.die === 'Skirmish').length,
      assault: rolls.filter((r) => r.die === 'Assault').length,
      raid: rolls.filter((r) => r.die === 'Raid').length,
    }
    return advance(
      { ...state, current: faction },
      { type: 'battle/reroll', faction, system: s, enemy, pool, rolls, indices: [], then: STOP, used: [] },
      registry,
    )
  }
  const hits = (r: RuleResult): readonly Action[] =>
    r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/hit') : []
  const targets = (r: RuleResult): FigureId[] => hits(r).map((a) => a['target'] as FigureId)
  const phase = (r: RuleResult): unknown => hits(r)[0]?.['phase']
  const onto = (r: RuleResult, id: FigureId): RuleResult => answered(r, ofType('battle/hit', (a) => a['target'] === id))
  const CONFIRM = 'battle/finish'
  const confirmed = (r: RuleResult): RuleResult => answered(r, ofType(CONFIRM))

  /** What a Battle offers `faction`, on their own turn. */
  const battling = (state: GameState, faction: FactionId = 'red'): RuleResult =>
    advance({ ...state, current: faction }, { type: 'action/take', faction, action: 'Battle', then: STOP }, registry)
  /** The dice menu of a battle in `s`. */
  function pools(state: GameState, faction: FactionId, enemy: ColorId, s: SystemId): readonly Action[] {
    const r = advance({ ...state, current: faction }, { type: 'battle/target', faction, system: s, enemy, then: STOP }, registry)
    return r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/roll') : []
  }
  const most = (options: readonly Action[], ...dice: readonly string[]): number =>
    Math.max(0, ...options.map((a) => dice.reduce((n, d) => n + (a[d] as number), 0)))
  const size = (options: readonly Action[]): number => most(options, 'skirmish', 'assault', 'raid')
  const raidDice = (options: readonly Action[]): number => most(options, 'raid')

  /** Red's Flagship and `ships` of red's ships at a planet, with `rivals` of yellow's ships. */
  function fight(ships: number, rivals: number, ...pieces: readonly Onto[]): { state: GameState; s: SystemId; away: SystemId } {
    const { state, planet, gate } = field(ships)
    return { state: boarded(sent(state, 'yellow', 'Ship', planet, rivals), 'red', ...pieces), s: planet, away: gate }
  }

  describe('its dice', () => {
    it('are one for each fresh starport on the board, beside one for each of its player\'s ships', () => {
      const { state, s } = fight(2, 1, ['crane', 'upgrade', 'Starport'], ['hull', 'upgrade', 'Starport'], ['tractor', 'upgrade', 'City'])
      expect(size(pools(state, 'red', 'yellow', s))).toBe(4)
      // A damaged one adds none, on an Upgrade or an Armor, and a fresh Armor adds one.
      expect(size(pools(worn(state, onSlot(state, 'crane', 'upgrade')), 'red', 'yellow', s))).toBe(3)
      expect(size(pools(boarded(state, 'red', ['hull', 'armor', 'Starport']), 'red', 'yellow', s))).toBe(5)
      expect(size(pools(boarded(state, 'red', ['hull', 'armor', 'Starport', 'damaged']), 'red', 'yellow', s))).toBe(4)
    })

    it('may be of any kind, as a ship\'s are', () => {
      const { state, s } = fight(0, 1, ['crane', 'upgrade', 'Starport'], ['hull', 'upgrade', 'Starport'])
      const options = pools(state, 'red', 'yellow', s)
      expect(most(options, 'skirmish')).toBe(2)
      expect(most(options, 'assault')).toBe(2)
    })

    it('are collected only where the Flagship stands, and only by its player', () => {
      const { state, s, away } = fight(2, 2, ['crane', 'upgrade', 'Starport'])
      expect(size(pools(flagshipTo(state, 'red', away), 'red', 'yellow', s))).toBe(2)
      expect(size(pools(state, 'yellow', 'red', s))).toBe(2)
    })

    it('let a Flagship with no ship beside it declare a battle, and with no fresh starport it may not', () => {
      const armed = fight(0, 1, ['crane', 'upgrade', 'Starport'])
      const at = (state: GameState): SystemId[] => {
        const r = battling(state)
        return r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/system').map((a) => a['system'] as SystemId) : []
      }
      expect(at(armed.state)).toContain(armed.s)
      expect(at(worn(armed.state, onSlot(armed.state, 'crane', 'upgrade')))).not.toContain(armed.s)
      const bare = fight(0, 1, ['crane', 'upgrade', 'City'])
      expect(at(bare.state)).not.toContain(bare.s)
      // Nor is a Battle worth a pip to a player with nothing else to fight with.
      const alone = (state: GameState): GameState => flagshipTo(swept(flagshipTo(state, 'red', bare.away), 'red'), 'red', bare.s)
      expect(canBattle(alone(bare.state), 'red')).toBe(false)
      expect(canBattle(alone(armed.state), 'red')).toBe(true)
    })
  })

  describe('attacking', () => {
    it('is the rulebook\'s example (p23): 2 assault dice for 2 fresh starports, and a self-hit on the Ship Crane by choice', () => {
      const { state, s } = fight(2, 2, ['crane', 'upgrade', 'Starport'], ['hull', 'upgrade', 'Starport'])
      const options = pools(state, 'red', 'yellow', s)
      // Two dice for the ships, and two more for the starports.
      expect(options.some((a) => a['skirmish'] === 2 && a['assault'] === 2 && a['raid'] === 0)).toBe(true)

      const r = rolled(state, 'red', 'yellow', s, ['S2', 'S2', 'A4', 'A2'])
      const crane = onSlot(state, 'crane', 'upgrade')
      expect(phase(r)).toBe('self')
      expect(targets(r).sort()).toEqual([...inSystem(state, s, 'red', 'Ship'), crane, onSlot(state, 'hull', 'upgrade')].sort())
      expect(hits(r).find((a) => a['target'] === crane)!['label']).toBe('Damage red\'s Ship Crane')
      const after = onto(r, crane)
      expect(after.state.damaged).toContain(crane)
      expect(after.state.log).toContain('red damaged red\'s Ship Crane')
      for (const ship of inSystem(after.state, s, 'red', 'Ship')) expect(after.state.damaged).not.toContain(ship)
    })

    it('must put self-hits on the board once no other attacking ship is left, Armor before its Upgrade', () => {
      const { state: fresh, s } = fight(1, 1, ['hull', 'upgrade', 'City'], ['hull', 'armor', 'Starport'])
      const ship = inSystem(fresh, s, 'red', 'Ship')[0]!
      const state = worn(fresh, ship)
      const armor = onSlot(state, 'hull', 'armor')
      const upgrade = onSlot(state, 'hull', 'upgrade')
      // Four self-hits.
      let r = rolled(state, 'red', 'yellow', s, ['R4', 'R4', 'R4', 'R4'])
      expect(targets(r)).toEqual([ship, armor])
      r = onto(r, ship)
      expect(targets(r)).toEqual([armor])
      r = onto(r, armor)
      expect(targets(r)).toEqual([armor])
      expect(hits(r)[0]!['label']).toBe('Destroy red\'s Hull Armor')
      r = onto(r, armor)
      expect(targets(r)).toEqual([upgrade])
      r = onto(r, upgrade)
      expect(offered(r)).toEqual([CONFIRM])
      // Destroyed attacking pieces are the defender's Trophies.
      expect(trophies(r.state, 'yellow')).toEqual(expect.arrayContaining([ship, armor]))
      expect(r.state.log).toContain('red lost their Hull Armor (yellow trophy)')
      expect(r.state.damaged).toContain(upgrade)
      expect(r.state.damaged).not.toContain(armor)
    })

    it('loses the self-hits left when the board is empty, and the Flagship is never a target', () => {
      const { state, s } = fight(0, 1, ['crane', 'upgrade', 'Starport', 'damaged'])
      const crane = onSlot(state, 'crane', 'upgrade')
      const r = rolled(state, 'red', 'yellow', s, ['R4', 'R4', 'R4'])
      expect(targets(r)).toEqual([crane])
      const after = onto(r, crane)
      expect(offered(after)).toEqual([CONFIRM])
      expect(flagshipSystem(after.state, 'red')).toBe(s)
      expect(after.state.damaged).not.toContain(flagshipOf(state, 'red'))
    })

    it('takes a volley of Railgun Arrays on the board where no ship stands beside it', () => {
      const { state: base, s } = fight(0, 1, ['crane', 'upgrade', 'Starport', 'damaged'], ['hull', 'upgrade', 'Starport'])
      const state: GameState = { ...base, lores: { ...base.lores, yellow: [RAILGUN_ARRAYS] } }
      const r = advance({ ...state, current: 'red' }, { type: 'battle/target', faction: 'red', system: s, enemy: 'yellow', then: STOP }, registry)
      expect(targets(r).sort()).toEqual([onSlot(state, 'crane', 'upgrade'), onSlot(state, 'hull', 'upgrade')].sort())
      // Hit on its one fresh starport, the Flagship has no dice left to collect and the battle is off.
      expect(offered(confirmed(onto(r, onSlot(state, 'hull', 'upgrade'))))).toEqual(['test/stop'])
      expect(offered(confirmed(onto(r, onSlot(state, 'crane', 'upgrade'))))).toContain('battle/roll')
    })

    it('always has an attacking ship left to raid with', () => {
      const { state: base, s } = fight(0, 1, ['crane', 'upgrade', 'Starport', 'damaged'])
      const state = { ...base, resources: gain(base.resources, slotsOf(base, 'yellow'), 'Fuel', 'overflow:yellow').tracker }
      const crane = onSlot(state, 'crane', 'upgrade')
      // A self-hit that destroys the last board piece, and 3 keys.
      const r = confirmed(onto(rolled(state, 'red', 'yellow', s, ['R4', 'R2']), crane))
      expect(boardPieces(r.state, 'red')).toEqual([])
      expect(offered(r)).toContain('battle/raid-take')

      // Ships alone that are all destroyed raid nothing, as ever.
      const { state: plain, planet } = field(1)
      const elsewhere = flagshipTo(sent({ ...plain, resources: state.resources }, 'yellow', 'Ship', planet), 'red', state.board.systems.find((x) => x !== planet)!)
      const ship = inSystem(elsewhere, planet, 'red', 'Ship')[0]!
      const lost = confirmed(onto(rolled(worn(elsewhere, ship), 'red', 'yellow', planet, ['R4', 'R2']), ship))
      expect(offered(lost)).not.toContain('battle/raid-take')
      expect(lost.state.log).toContain('red has no attacking ships left to raid with')
    })

    it('may raid the Free States once its last ship is destroyed', () => {
      const { state: base, planet: s } = field(1)
      const state = boarded(sent(base, 'free', 'City', s), 'red', ['crane', 'upgrade', 'Starport'])
      const ship = inSystem(state, s, 'red', 'Ship')[0]!
      // The one self-hit destroys the ship, and the die's key is left to spend.
      const raid = (from: GameState): RuleResult => confirmed(onto(rolled(worn(from, ship), 'red', 'free', s, ['R4']), ship))
      const r = raid(state)
      expect(inSystem(r.state, s, 'red', 'Ship')).toEqual([])
      expect(offered(r)).toContain('battle/raid-take')
      // With the Flagship elsewhere the same ship leaves nobody to raid.
      const gone = raid(flagshipTo(state, 'red', state.board.systems.find((x) => x !== s)!))
      expect(offered(gone)).not.toContain('battle/raid-take')
      expect(gone.state.log).toContain('red has no attacking ships left to raid with')
    })

    it('sends a board city home where no player takes it, and its player then sees to the slot it covers', () => {
      const { state: bare, planet: s } = field(0)
      const start = boarded(sent(bare, 'blights', 'Blight', s), 'red', ['hull', 'upgrade', 'City', 'damaged'], ['crane', 'upgrade', 'Starport'])
      const full = stocked(start, 'red')
      const city = onSlot(full, 'hull', 'upgrade')
      const r = onto(rolled(full, 'red', 'blights', s, ['R4']), city)
      expect(inSupply(r.state, 'red', 'City')).toContain(city)
      expect(r.state.log).toContain('red lost their Hull')
      const asked = confirmed(r)
      expect(asked.continue.kind === 'ask' && asked.continue.faction).toBe('red')
      expect(offered(asked).every((t) => t.startsWith('resources/'))).toBe(true)
      // Settling is not optional: a resource sits in the slot the city covers.
      expect(offered(asked)).not.toContain('resources/arrange-done')
      // As it is when another hit follows the one that sent the city home.
      const more = confirmed(onto(onto(rolled(full, 'red', 'blights', s, ['R4', 'R4']), city), onSlot(full, 'crane', 'upgrade')))
      expect(offered(more).every((t) => t.startsWith('resources/'))).toBe(true)
    })
  })

  describe('defending', () => {
    it('is the rulebook\'s example (p24): the fresh ship, and then the Hull Armor twice', () => {
      const { state, s } = fight(1, 4, ['hull', 'upgrade', 'City'], ['hull', 'armor', 'City'], ['crane', 'upgrade', 'Starport'])
      const ship = inSystem(state, s, 'red', 'Ship')[0]!
      const armor = onSlot(state, 'hull', 'armor')
      // Three hits, an intercept and a building hit.
      let r = rolled(state, 'yellow', 'red', s, ['S1', 'S1', 'A5', 'R3'])
      // One intercept hit, from the fresh ship alone: there is no Defense Array.
      expect(phase(r)).toBe('self')
      expect((hits(r)[0]!['ctx'] as { self: number }).self).toBe(1)
      r = onto(r, targets(r)[0]!)
      // The ship is the only thing a hit may land on while it stands.
      expect([phase(r), targets(r)]).toEqual(['ships', [ship]])
      r = onto(r, ship)
      expect([phase(r), targets(r)]).toEqual(['ships', [ship]])
      r = onto(r, ship)
      // The third hit and the building hit go to the board.
      expect(phase(r)).toBe('buildings')
      expect((hits(r)[0]!['ctx'] as { buildings: number }).buildings).toBe(2)
      expect(targets(r).sort()).toEqual([armor, onSlot(state, 'crane', 'upgrade')].sort())
      r = onto(onto(r, armor), armor)
      expect(trophies(r.state, 'yellow')).toEqual(expect.arrayContaining([ship, armor]))
      expect(r.state.log).toContain('yellow destroyed red\'s Hull Armor (trophy)')
      expect(offered(r)).toEqual([CONFIRM])
    })

    it('takes building hits on the board while ships stand, and hits only once none does', () => {
      const { state, s } = fight(2, 3, ['crane', 'upgrade', 'Starport'])
      const crane = onSlot(state, 'crane', 'upgrade')
      const building = rolled(state, 'yellow', 'red', s, ['R3'])
      expect([phase(building), targets(building)]).toEqual(['buildings', [crane]])
      const ships = rolled(state, 'yellow', 'red', s, ['S1'])
      expect([phase(ships), targets(ships).sort()]).toEqual(['ships', [...inSystem(state, s, 'red', 'Ship')].sort()])
      const { state: alone, s: there } = fight(0, 3, ['crane', 'upgrade', 'Starport'])
      const spilled = rolled(alone, 'yellow', 'red', there, ['S1'])
      expect([phase(spilled), targets(spilled)]).toEqual(['buildings', [onSlot(alone, 'crane', 'upgrade')]])
    })

    it('hits an Upgrade only once its Armor is gone, and another slot\'s at any time', () => {
      const { state, s } = fight(0, 3, ['hull', 'upgrade', 'City'], ['hull', 'armor', 'Starport', 'damaged'], ['crane', 'upgrade', 'City'])
      const [armor, upgrade, crane] = [onSlot(state, 'hull', 'armor'), onSlot(state, 'hull', 'upgrade'), onSlot(state, 'crane', 'upgrade')]
      const r = rolled(state, 'yellow', 'red', s, ['R3', 'R3'])
      expect(targets(r).sort()).toEqual([armor, crane].sort())
      expect(targets(onto(r, armor)).sort()).toEqual([upgrade, crane].sort())
    })

    it('hits an Armor left over an empty Upgrade slot', () => {
      const { state, s } = fight(0, 3, ['hull', 'armor', 'Starport'])
      expect(targets(rolled(state, 'yellow', 'red', s, ['R3']))).toEqual([onSlot(state, 'hull', 'armor')])
    })

    it('puts nothing on the board in a battle away from the Flagship', () => {
      const { state, s, away } = fight(1, 3, ['crane', 'upgrade', 'Starport'])
      const elsewhere = flagshipTo(state, 'red', away)
      expect(targets(rolled(elsewhere, 'yellow', 'red', s, ['R3']))).toEqual([])
      expect(targets(rolled(elsewhere, 'red', 'yellow', s, ['R4']))).toEqual(inSystem(state, s, 'red', 'Ship'))
    })

    it('offers the player\'s buildings in the system beside the board', () => {
      const { state: base, s } = fight(0, 3, ['crane', 'upgrade', 'Starport'])
      const state = sent(base, 'red', 'City', s)
      const city = inSystem(state, s, 'red', 'City')[0]!
      expect(targets(rolled(state, 'yellow', 'red', s, ['R3'])).sort()).toEqual([city, onSlot(state, 'crane', 'upgrade')].sort())
    })

    it('loses a board city as a Trophy, with no Outrage and no ransack', () => {
      const { state: base, s } = fight(0, 3, ['hull', 'upgrade', 'City', 'damaged'])
      // Red has an agent in the Court, which a ransack would reach.
      const agent = inSupply(base, 'red', 'Agent')[0]!
      const state: GameState = { ...base, figures: move(base.figures, agent, Location.court(1)) }
      const city = onSlot(state, 'hull', 'upgrade')
      // The key the die shows is kept: a ransack is asked about once the raid is over.
      const settled = (r: RuleResult): RuleResult => (offered(r).includes('battle/settle') ? answered(r, ofType('battle/settle')) : r)
      const after = settled(confirmed(onto(rolled(state, 'yellow', 'red', s, ['R3']), city)))
      expect(trophies(after.state, 'yellow')).toContain(city)
      expect(after.state.outraged['yellow'] ?? []).toEqual(state.outraged['yellow'] ?? [])
      expect(offered(after)).toEqual(['test/stop'])

      // The same city in the system provokes both.
      const home = { ...state, figures: move(state.figures, city, Location.reserve('red')), damaged: state.damaged.filter((id) => id !== city) }
      const mapped = sent(home, 'red', 'City', s)
      const there = inSystem(mapped, s, 'red', 'City')[0]!
      const razed = settled(confirmed(onto(rolled(worn(mapped, there), 'yellow', 'red', s, ['R3']), there)))
      expect(razed.state.outraged['yellow']).toContain(planetResource(state, s))
      expect(offered(razed)).toContain('action/ransack')
    })

    it('takes the hits of Galactic Rifles on the board, as buildings do', () => {
      const { state, s, away } = fight(0, 0, ['crane', 'upgrade', 'Starport'])
      const firing = sent({ ...state, lores: { ...state.lores, yellow: [GALACTIC_RIFLES] } }, 'yellow', 'Ship', away, 6)
      const r = advance({ ...firing, current: 'yellow' }, { type: 'rifles/roll', faction: 'yellow', from: away, at: s, enemy: 'red', then: STOP }, registry)
      const dealt = r.state.log.some((line) => / -> [1-9]/.test(line))
      expect(dealt).toBe(true)
      expect([phase(r), targets(r)]).toEqual(['buildings', [onSlot(state, 'crane', 'upgrade')]])
    })
  })

  describe('its interception', () => {
    /** The hits an intercept deals the attacker of red's system. */
    const struck = (state: GameState, s: SystemId): number => {
      const r = rolled(state, 'yellow', 'red', s, ['R5'])
      const ctx = (r.continue as { actions: readonly Action[] }).actions[0]!['ctx'] as { intercepted: number }
      return ctx.intercepted
    }

    it('is none without a Defense Array, whatever else is built', () => {
      const { state, s } = fight(0, 3, ['crane', 'upgrade', 'Starport'], ['hull', 'upgrade', 'Starport'])
      expect(struck(state, s)).toBe(0)
    })

    it('is a hit for each fresh starport on the board with one, fresh or damaged', () => {
      const { state, s } = fight(0, 3, ['defense', 'upgrade', 'City'], ['crane', 'upgrade', 'Starport'], ['hull', 'upgrade', 'Starport'])
      expect(struck(state, s)).toBe(2)
      expect(struck(worn(state, onSlot(state, 'defense', 'upgrade')), s)).toBe(2)
      expect(struck(worn(state, onSlot(state, 'hull', 'upgrade')), s)).toBe(1)
      // The Array's own piece counts when it is a fresh starport.
      const ported = fight(0, 3, ['defense', 'upgrade', 'Starport'])
      expect(struck(ported.state, ported.s)).toBe(1)
    })

    it('leaves the player\'s other fresh ships to intercept as they do', () => {
      const without = fight(2, 3, ['crane', 'upgrade', 'Starport'])
      expect(struck(without.state, without.s)).toBe(2)
      expect(struck(worn(without.state, inSystem(without.state, without.s, 'red', 'Ship')[0]!), without.s)).toBe(1)
      const within = fight(2, 3, ['defense', 'upgrade', 'City'], ['crane', 'upgrade', 'Starport'])
      expect(struck(within.state, within.s)).toBe(3)
      expect(interceptionRisk(within.state, within.s, 'red', 1, 0).hits).toBe(3)
    })

    it('is none in a battle the Flagship is not in', () => {
      const { state, s, away } = fight(1, 3, ['defense', 'upgrade', 'Starport'])
      expect(struck(flagshipTo(state, 'red', away), s)).toBe(1)
    })
  })

  describe('raid dice against its player', () => {
    it('may be collected where the Flagship stands, with no building there', () => {
      const { state, s } = fight(0, 3)
      expect(buildings(state, 'red')).toEqual([])
      expect(raidDice(pools(state, 'yellow', 'red', s))).toBe(3)
    })

    it('may not where neither it nor a building stands, though its player has no building on the map', () => {
      const { state, s, away } = fight(1, 3, ['crane', 'upgrade', 'Starport'])
      const elsewhere = flagshipTo(state, 'red', away)
      expect(raidDice(pools(elsewhere, 'yellow', 'red', s))).toBe(0)
      expect(size(pools(elsewhere, 'yellow', 'red', s))).toBe(3)
      // With a building of theirs there, they may.
      expect(raidDice(pools(sent(elsewhere, 'red', 'City', s), 'yellow', 'red', s))).toBe(3)
    })

    it('still follow the base limit against a player with no Flagship', () => {
      const base = emptied(table(), lane(table()).planet)
      const { planet } = lane(base)
      let state = sent(sent(base, 'red', 'Ship', planet), 'yellow', 'Ship', planet, 3)
      expect(buildings(state, 'red').length).toBeGreaterThan(0)
      expect(raidDice(pools(state, 'yellow', 'red', planet))).toBe(0)
      for (const [, id] of buildings(state, 'red')) state = { ...state, figures: move(state.figures, id, Location.reserve('red')) }
      expect(raidDice(pools(state, 'yellow', 'red', planet))).toBe(3)
    })

    it('are shut off by a Tractor Beam, fresh or damaged, where the Flagship defends', () => {
      const { state, s, away } = fight(1, 3, ['tractor', 'upgrade', 'City'])
      const beam = onSlot(state, 'tractor', 'upgrade')
      expect(raidDice(pools(state, 'yellow', 'red', s))).toBe(0)
      expect(size(pools(state, 'yellow', 'red', s))).toBe(3)
      expect(raidDice(pools(worn(state, beam), 'yellow', 'red', s))).toBe(0)
      // A building beside the Flagship does not open them again, and the beam does not reach another system.
      expect(raidDice(pools(sent(state, 'red', 'City', s), 'yellow', 'red', s))).toBe(0)
      expect(raidDice(pools(sent(flagshipTo(state, 'red', away), 'red', 'City', s), 'yellow', 'red', s))).toBe(3)
      // It is the defender's: its player attacks as anyone does.
      expect(raidDice(pools(sent(state, 'yellow', 'City', s), 'red', 'yellow', s))).toBe(1)
    })

    it('leave Raider Exosuits its one die away from the Flagship, and a Tractor Beam takes it', () => {
      const { state, s, away } = fight(1, 3, ['tractor', 'upgrade', 'City'])
      const suited: GameState = { ...state, lores: { ...state.lores, yellow: [RAIDER_EXOSUITS] } }
      expect(raidDice(pools(flagshipTo(suited, 'red', away), 'yellow', 'red', s))).toBe(1)
      expect(raidDice(pools(suited, 'yellow', 'red', s))).toBe(0)
    })
  })

  describe('a regent\'s, beside Imperial ships', () => {
    it('is asked whether to attack alone where the board gives it dice', () => {
      const { state: base, s } = fight(0, 1, ['crane', 'upgrade', 'Starport'], ['hull', 'upgrade', 'Starport'])
      const outlaw = withCampaignState(base, { regents: ['red'] })
      const state = sent(outlaw, 'empire', 'Ship', s, 3)
      const asked = answered(battling(state), ofType('battle/system', (a) => a['system'] === s))
      expect(labels(asked)).toEqual(['Attack yellow with the Imperial ships', 'Attack yellow alone', 'Cancel'])
      const dice = (r: RuleResult): number => size((r.continue as { actions: readonly Action[] }).actions.filter((a) => a.type === 'battle/roll'))
      expect(dice(answered(asked, labelled('Attack yellow alone')))).toBe(2)
      expect(dice(answered(asked, labelled('Attack yellow with the Imperial ships')))).toBe(5)
    })

    it('is not asked where only the Imperial ships can attack, and the board takes hits beside them', () => {
      const { state: base, s } = fight(0, 1, ['crane', 'upgrade', 'City'])
      const state = sent(withCampaignState(base, { regents: ['red'] }), 'empire', 'Ship', s, 2)
      const asked = answered(battling(state), ofType('battle/system', (a) => a['system'] === s))
      expect(offered(asked)).toContain('battle/roll')
      expect(targets(rolled(state, 'red', 'yellow', s, ['R4'])).sort()).toEqual(
        [...inSystem(state, s, 'empire', 'Ship'), onSlot(state, 'crane', 'upgrade')].sort(),
      )
    })
  })
})

describe('a Flagship in a Blight Crisis', () => {
  const THEN = STOP
  /** The Crises resolved, as an event's roll sends them on, up to the first stop. */
  const crises = (state: GameState): RuleResult =>
    advance(
      withCampaignState(state, {
        lastEvent: { chapter: state.chapter, round: state.round, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' },
      }),
      { type: 'campaign/crises', then: THEN },
      registry,
    )

  /** Red's Flagship at a planet with `ships` of red's and Blight that deals `hits`, and no other Blight on the map. */
  function struck(hits: number, ships: number, ...pieces: readonly Onto[]): { state: GameState; s: SystemId } {
    const { state: base, planet } = field(ships)
    let state = base
    for (const s of state.board.systems) {
      for (const id of inSystem(state, s, 'blights')) state = { ...state, figures: move(state.figures, id, Location.reserve('blights')) }
    }
    const fresh = Math.floor(hits / 3)
    const weak = hits % 3
    state = sent(state, 'blights', 'Blight', planet, fresh + weak)
    state = worn(
      { ...state, damaged: state.damaged.filter((id) => parseFigureId(id).color !== 'blights') },
      ...inSystem(state, planet, 'blights').slice(0, weak),
    )
    return { state: boarded(state, 'red', ...pieces), s: planet }
  }
  const step = (r: RuleResult): unknown => campaignState(r.state).step
  const line = (r: RuleResult): string | undefined => r.state.log.find((l) => l.startsWith('Blight crisis in'))

  it('takes no hit while a fresh ship of its player is there to take it', () => {
    const { state, s } = struck(3, 3, ['hull', 'upgrade', 'City'], ['hull', 'armor', 'Starport'])
    const r = crises(state)
    for (const id of inSystem(state, s, 'red', 'Ship')) expect(r.state.damaged).toContain(id)
    expect(boardPieces(r.state, 'red').filter((p) => p.damaged)).toEqual([])
    expect(line(r)).toBe(`Blight crisis in ${s}: damaged 3 red ships`)
  })

  it('takes the rest on its rightmost Armor, and then its rightmost Upgrade, before any damaged ship', () => {
    // One fresh ship, one damaged; Armor over the Hull (right) and the Slipstream Drive (left).
    const { state: base, s } = struck(
      6,
      2,
      ['slipstream', 'upgrade', 'City'],
      ['slipstream', 'armor', 'Starport'],
      ['crane', 'upgrade', 'Starport'],
      ['hull', 'upgrade', 'City'],
      ['hull', 'armor', 'Starport'],
    )
    const [lame] = inSystem(base, s, 'red', 'Ship') as [FigureId]
    const state = worn(base, lame)
    const r = crises(state)
    // Six hits: one on the fresh ship, two on the Hull Armor, two on the Slipstream Drive Armor,
    // and one on the rightmost Upgrade.
    const left = boardPieces(r.state, 'red').map((p) => `${slotLabel(p.slot, p.row)}${p.damaged ? ' (damaged)' : ''}`)
    expect(left).toEqual(['Slipstream Drive', 'Ship Crane', 'Hull (damaged)'])
    expect(inSystem(r.state, s, 'red', 'Ship')).toHaveLength(2)
    expect(line(r)).toBe(
      `Blight crisis in ${s}: damaged 1 red ship, destroyed red's Hull Armor and Slipstream Drive Armor, damaged red's Hull`,
    )
    // Destroyed pieces go home, and nobody takes them.
    for (const f of SEATS) expect(trophies(r.state, f)).toEqual(trophies(state, f))
    expect(inSupply(r.state, 'red', 'Starport').length).toBe(inSupply(state, 'red', 'Starport').length + 2)
    expect(step(r)).toMatchObject({
      hits: 6,
      left: 6,
      strikes: [
        {
          whose: 'red',
          fresh: 1,
          damaged: 1,
          hits: 6,
          nowDamaged: 1,
          destroyed: 0,
          freshLeft: 0,
          damagedLeft: 2,
          flagship: { nowDamaged: ['Hull'], destroyed: ['Hull Armor', 'Slipstream Drive Armor'], left: 3 },
        },
      ],
    })
  })

  it('leaves the damaged ships the hits its empty board cannot take', () => {
    const { state, s } = struck(4, 2, ['hull', 'upgrade', 'Starport', 'damaged'])
    const r = crises(state)
    // Two hits damage the ships, one destroys the Hull, and the last destroys a ship.
    expect(boardPieces(r.state, 'red')).toEqual([])
    expect(inSystem(r.state, s, 'red', 'Ship')).toHaveLength(1)
    expect(flagshipSystem(r.state, 'red')).toBe(s)
  })

  it('is struck alone, as a ship is, and an empty board takes nothing', () => {
    const { state, s } = struck(3, 0)
    const r = crises(state)
    expect(line(r)).toBe(`Blight crisis in ${s}: nothing was hit`)
    expect(step(r)).toMatchObject({
      system: s,
      strikes: [{ whose: 'red', fresh: 0, damaged: 0, hits: 0, flagship: { nowDamaged: [], destroyed: [], left: 0 } }],
    })
    expect(flagshipSystem(r.state, 'red')).toBe(s)
    expect(r.state.damaged).not.toContain(flagshipOf(state, 'red'))
  })

  it('is shielded by the Imperial ships there, which take the hits first', () => {
    const { state: base, s } = struck(3, 0, ['hull', 'upgrade', 'Starport'])
    const r = crises(sent(base, 'empire', 'Ship', s))
    // Two hits destroy the Imperial ship and the third damages the Hull.
    expect(inSystem(r.state, s, 'empire', 'Ship')).toEqual([])
    expect(boardPieces(r.state, 'red').map((p) => p.damaged)).toEqual([true])
  })

  it('takes none where its player\'s ships are struck and the Flagship is not', () => {
    const { state: base, s } = struck(3, 1, ['hull', 'upgrade', 'Starport'])
    const state = flagshipTo(base, 'red', base.board.systems.find((x) => x !== s)!)
    const r = crises(state)
    expect(boardPieces(r.state, 'red').map((p) => p.damaged)).toEqual([false])
    expect((step(r) as { strikes: readonly object[] }).strikes).toEqual([
      { whose: 'red', fresh: 1, damaged: 0, hits: 2, nowDamaged: 0, destroyed: 1, freshLeft: 0, damagedLeft: 0 },
    ])
  })

  it('covers a resource slot again with a city it destroys, which its player sees to once the stop is read', () => {
    const { state: start } = struck(3, 0, ['hull', 'upgrade', 'City', 'damaged'])
    const full = stocked(start, 'red')
    const r = crises(full)
    expect(offered(r)).toEqual(['campaign/event-continue'])
    const next = answered(r, ofType('campaign/event-continue'))
    expect(next.continue.kind === 'ask' && next.continue.faction).toBe('red')
    expect(offered(next).every((t) => t.startsWith('resources/'))).toBe(true)
    // Settling is not optional: a resource sits in the slot the city covers.
    expect(offered(next)).not.toContain('resources/arrange-done')
  })
})

describe('lore and a Flagship', () => {
  const withLore = (state: GameState, faction: FactionId, ...ids: readonly string[]): GameState => ({
    ...state,
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), ...ids] },
  })
  /** What an action offers `faction`, on their own turn. */
  const taking = (state: GameState, action: string, faction: FactionId = 'red'): RuleResult =>
    advance({ ...state, current: faction }, { type: 'action/take', faction, action, then: STOP }, registry)
  /** A card's own action, chosen from the menu of the action it is taken in place of; undefined where it is not there. */
  function alt(state: GameState, action: string, id: string, faction: FactionId = 'red'): RuleResult | undefined {
    const r = taking(state, action, faction)
    const chosen = r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === id) : undefined
    return chosen === undefined ? undefined : applyExternal(r, chosen, registry)
  }
  const ships = (state: GameState, s: SystemId, color: ColorId = 'red'): number => inSystem(state, s, color, 'Ship').length
  const stopped = (r: RuleResult): boolean => offered(r)[0] === 'test/stop'
  /** Yellow declares against red, whose Flagship is in `s`, as far as the first question. */
  const attacked = (state: GameState, s: SystemId, attacker: FactionId = 'yellow', enemy: FactionId = 'red'): RuleResult =>
    advance({ ...state, current: attacker }, { type: 'battle/target', faction: attacker, system: s, enemy, then: STOP }, registry)
  const raid = (r: RuleResult): number =>
    r.continue.kind === 'ask' ? Math.max(0, ...r.continue.actions.filter((a) => a.type === 'battle/roll').map((a) => a['raid'] as number)) : 0
  /** A roll already made, showing `dice`, as far as the next question. */
  const rolledAs = (state: GameState, faction: FactionId, enemy: ColorId, s: SystemId, dice: readonly (readonly [string, number])[]): RuleResult =>
    advance(
      { ...state, current: faction },
      {
        type: 'battle/reroll',
        faction,
        system: s,
        enemy,
        pool: {
          skirmish: dice.filter(([d]) => d === 'Skirmish').length,
          assault: dice.filter(([d]) => d === 'Assault').length,
          raid: dice.filter(([d]) => d === 'Raid').length,
        },
        rolls: dice.map(([die, face]) => ({ die, face })),
        indices: [],
        then: STOP,
        used: [],
      },
      registry,
    )
  /** The self-hits an attack has to place once the dice are read. */
  const selfHits = (r: RuleResult): { self: number; intercepted: number } => {
    const ctx = (r.continue.kind === 'ask' ? r.continue.actions[0]!['ctx'] : undefined) as { self: number; intercepted: number } | undefined
    return { self: ctx?.self ?? 0, intercepted: ctx?.intercepted ?? 0 }
  }

  describe('Force Beams', () => {
    const lanes = (r: RuleResult | undefined): string[] =>
      r?.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'action/guide-pick').map((a) => `${String(a['from'])} ${String(a['to'])}`) : []

    it('opens its lanes from a fresh starport on the board, where the Flagship is', () => {
      const { state: base, planet, gate } = field(1, { crane: 'Starport' })
      const state = withLore(base, 'red', FORCE_BEAMS)
      const open = lanes(alt(state, 'Move', 'guide'))
      expect(open).toEqual(expect.arrayContaining([`${planet} ${gate}`]))
      // Every lane has the Flagship's system at one end: red has no other starport.
      expect(open.every((l) => l.split(' ').includes(planet))).toBe(true)
      // A damaged starport opens none, and nor does a city.
      expect(alt(worn(state, onSlot(state, 'crane', 'upgrade')), 'Move', 'guide')).toBeUndefined()
      const city = withLore(field(1, { crane: 'City' }).state, 'red', FORCE_BEAMS)
      expect(alt(city, 'Move', 'guide')).toBeUndefined()
      // They move with it.
      expect(lanes(alt(flagshipTo(state, 'red', gate), 'Move', 'guide')).every((l) => l.split(' ').includes(gate))).toBe(true)
    })

    it('carries the Flagship by name, beside the ships it carries by number', () => {
      const { state: base, planet, gate } = field(2, { crane: 'Starport' })
      const r = answered(alt(withLore(base, 'red', FORCE_BEAMS), 'Move', 'guide')!, ofType('action/guide-pick', (a) => a['from'] === planet && a['to'] === gate))
      expect(labels(r)).toEqual([`Guide 2 red ships to ${gate}`, `Guide 1 red ship to ${gate}`, `Guide the red Flagship to ${gate}`, 'Cancel'])
      const one = answered(r, labelled(`Guide the red Flagship to ${gate}`))
      expect(flagshipSystem(one.state, 'red')).toBe(gate)
      expect(ships(one.state, planet)).toBe(2)
      expect(one.state.log).toContain(`red guided the red Flagship ${planet} → ${gate} (Force Beams)`)
      // The lane stays open for the ships, though the starport that opened it has left.
      expect(labels(one)).toEqual([`Guide 2 red ships to ${gate}`, `Guide 1 red ship to ${gate}`, `Send no more to ${gate}`])
      const both = answered(one, labelled(`Guide 2 red ships to ${gate}`))
      expect([ships(both.state, planet), ships(both.state, gate)]).toEqual([0, 2])
      expect(stopped(both)).toBe(true)
    })

    it('carries a rival\'s Flagship, alone or not, since it moves any ships', () => {
      const { state: base, planet, gate } = field(0, { crane: 'City' })
      // Yellow holds the card, with a starport at the gate, and red's Flagship is alone at the planet.
      const state = withLore(sent(base, 'yellow', 'Starport', gate), 'yellow', FORCE_BEAMS)
      const r = answered(alt(state, 'Move', 'guide', 'yellow')!, ofType('action/guide-pick', (a) => a['from'] === planet && a['to'] === gate))
      const after = answered(r, labelled(`Guide the red Flagship to ${gate}`))
      expect(flagshipSystem(after.state, 'red')).toBe(gate)
      expect(stopped(after)).toBe(true)
    })
  })

  describe('Gate Ports', () => {
    /** Red's Flagship in a gate red controls, and yellow with a ship at the planet beside it. */
    function toll(start: StartingPieces): { state: GameState; planet: SystemId; gate: SystemId } {
      const { state, planet, gate } = field(0, start)
      const held = sent(flagshipTo(state, 'red', gate), 'red', 'Ship', gate)
      return { state: withLore(sent(held, 'yellow', 'Ship', planet), 'red', GATE_PORTS), planet, gate }
    }
    function captured(state: GameState, planet: SystemId, gate: SystemId): number {
      const before = contentsOf(state.figures, Location.captives('red')).length
      const r = answered(taking(state, 'Move', 'yellow'), ofType('action/move-pick', (a) => a['from'] === planet && a['to'] === gate))
      const after = answered(r, ofType('action/move-ships'))
      expect(ships(after.state, gate, 'yellow')).toBe(1)
      return contentsOf(after.state.figures, Location.captives('red')).length - before
    }

    it('takes an agent of a rival who moves into the Flagship\'s gate, for a fresh starport on the board', () => {
      const { state, planet, gate } = toll({ crane: 'Starport' })
      expect(captured(state, planet, gate)).toBe(1)
      expect(captured(worn(state, onSlot(state, 'crane', 'upgrade')), planet, gate)).toBe(0)
      const city = toll({ crane: 'City' })
      expect(captured(city.state, city.planet, city.gate)).toBe(0)
      // And only in the gate the Flagship stands in.
      expect(captured(sent(flagshipTo(state, 'red', planet), 'red', 'Ship', gate), planet, gate)).toBe(0)
    })

    it('still builds a starport in the gate: the board\'s are not on the map', () => {
      const { state, gate } = toll({ crane: 'Starport' })
      const r = taking(state, 'Build')
      const ports = r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'action/build' && a['piece'] === 'Starport') : []
      expect(ports.map((a) => a['system'])).toEqual([gate])
    })
  })

  it('Hidden Harbors shuts off raid dice against the Flagship for a fresh starport on the board', () => {
    const { state: base, planet } = field(0, { crane: 'Starport' })
    const state = withLore(sent(base, 'yellow', 'Ship', planet, 2), 'red', HIDDEN_HARBORS)
    expect(raid(attacked(state, planet))).toBe(0)
    expect(raid(attacked(worn(state, onSlot(state, 'crane', 'upgrade')), planet))).toBeGreaterThan(0)
    // Armor is in its system as an Upgrade is.
    const armored = boarded(withLore(sent(field(0, { hull: 'City' }).state, 'yellow', 'Ship', planet, 2), 'red', HIDDEN_HARBORS), 'red', ['hull', 'armor', 'Starport'])
    expect(raid(attacked(armored, planet))).toBe(0)
    // It is the Flagship's system that the board is in.
    const away = sent(flagshipTo(state, 'red', field(0).gate), 'red', 'City', planet)
    expect(raid(attacked(away, planet))).toBeGreaterThan(0)
  })

  describe('Galactic Rifles', () => {
    /** The dice of a volley from `from`, or 0 where none may be fired from there. */
    function volley(state: GameState, from: SystemId): number {
      const r = alt(state, 'Battle', 'rifles')
      if (r?.continue.kind !== 'ask' || !r.continue.actions.some((a) => a['from'] === from)) return 0
      const fired = answered(answered(r, (a) => a['from'] === from), ofType('rifles/roll', (a) => a['enemy'] === 'yellow'))
      const line = fired.state.log.find((l) => l.startsWith(`red fired rifles from ${from}`))!
      return Number(/: (\d+) skirmish/.exec(line)![1])
    }

    it('collects a die for each fresh starport on the board, beside one for each fresh ship', () => {
      const { state: base, planet, gate } = field(2, { crane: 'Starport', hull: 'Starport', tractor: 'City' })
      const state = withLore(sent(base, 'yellow', 'Ship', gate), 'red', GALACTIC_RIFLES)
      expect(volley(state, planet)).toBe(4)
      expect(volley(worn(state, onSlot(state, 'hull', 'upgrade')), planet)).toBe(3)
      expect(volley(worn(state, inSystem(state, planet, 'red', 'Ship')[0]!), planet)).toBe(3)
      // Six at most, as with ships alone.
      const more = sent(state, 'red', 'Ship', planet, 4)
      expect(volley(more, planet)).toBe(6)
    })

    it('lets a Flagship with no ship beside it fire, and not with no fresh starport', () => {
      const { state: base, planet, gate } = field(0, { crane: 'Starport' })
      const state = withLore(sent(base, 'yellow', 'Ship', gate), 'red', GALACTIC_RIFLES)
      expect(volley(state, planet)).toBe(1)
      expect(volley(worn(state, onSlot(state, 'crane', 'upgrade')), planet)).toBe(0)
    })
  })

  describe('Sprinter Drives', () => {
    const SPRINT = 'action/lore-sprint'
    const sprints = (r: RuleResult, to: SystemId): string[] =>
      r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === SPRINT && a['to'] === to).map((a) => String(a['label'])) : []
    /** Two of red's ships and the Flagship moved from the planet to its gate. */
    function arrived(state: GameState, planet: SystemId, gate: SystemId): RuleResult {
      const r = answered(taking(state, 'Move'), ofType('action/move-pick', (a) => a['from'] === planet && a['to'] === gate))
      return answered(answered(r, labelled(`Move 2 ships to ${gate}`)), labelled('Bring your Flagship'))
    }

    it('moves the Flagship on with any of the ships it came with, or alone', () => {
      const { state: base, planet, gate, next } = field(2)
      const r = arrived(withLore(base, 'red', SPRINTER_DRIVES), planet, gate)
      expect(prompt(r)).toBe(`Sprinter Drives — move again from ${gate}?`)
      expect(sprints(r, next)).toEqual([
        `Sprint 2 ships and the Flagship on to ${next}`,
        `Sprint 2 ships on to ${next}`,
        `Sprint 1 ship and the Flagship on to ${next}`,
        `Sprint 1 ship on to ${next}`,
        `Sprint the Flagship on to ${next}`,
      ])
      const on = answered(r, labelled(`Sprint 1 ship and the Flagship on to ${next}`))
      expect([ships(on.state, gate), ships(on.state, next), flagshipSystem(on.state, 'red')]).toEqual([1, 1, next])
      expect(on.state.log).toContain(`red sprinted 1 ship and the Flagship to ${next} (Sprinter Drives)`)
      // The ship left behind may still go, and the Flagship has gone.
      expect(sprints(on, planet)).toEqual([`Sprint 1 ship on to ${planet}`])
    })

    it('asks of the Flagship again where it stayed while the ships went on', () => {
      const { state: base, planet, gate, next } = field(2)
      const r = arrived(withLore(base, 'red', SPRINTER_DRIVES), planet, gate)
      const on = answered(r, labelled(`Sprint 2 ships on to ${next}`))
      expect(sprints(on, planet)).toEqual([`Sprint the Flagship on to ${planet}`])
      const back = answered(on, labelled(`Sprint the Flagship on to ${planet}`))
      expect([flagshipSystem(back.state, 'red'), ships(back.state, next)]).toEqual([planet, 2])
      expect(stopped(back)).toBe(true)
      expect(back.state.loreUsedThisTurn).toContain(SPRINTER_DRIVES)
    })

    it('leaves the damaged ships of the fleet behind, and the Flagship is always fresh', () => {
      const { state: base, planet, gate, next } = field(2)
      const hurt = worn(withLore(base, 'red', SPRINTER_DRIVES), ...inSystem(base, planet, 'red', 'Ship'))
      expect(sprints(arrived(hurt, planet, gate), next)).toEqual([`Sprint the Flagship on to ${next}`])
    })

    it('moves a Flagship that moved alone once more', () => {
      const { state: base, planet, gate, next } = field(0)
      const alone = (state: GameState): RuleResult =>
        answered(answered(taking(state, 'Move'), ofType('campaign/flagship-pick', (a) => a['to'] === gate)), ofType('campaign/flagship-move'))
      expect(stopped(alone(base))).toBe(true)
      const r = alone(withLore(base, 'red', SPRINTER_DRIVES))
      expect(sprints(r, next)).toEqual([`Sprint the Flagship on to ${next}`])
      const on = answered(r, labelled(`Sprint the Flagship on to ${next}`))
      expect(flagshipSystem(on.state, 'red')).toBe(next)
      // Once a turn, as for ships.
      expect(stopped(on)).toBe(true)
      expect(stopped(alone(flagshipTo(on.state, 'red', planet)))).toBe(true)
      expect(stopped(answered(r, labelled('Stay put')))).toBe(true)
    })

    it('pays a rival\'s Gate Ports once for ships and Flagship moving on together', () => {
      const { state: base, planet, gate, next } = field(2)
      const held = withLore(sent(sent(base, 'yellow', 'Starport', next), 'yellow', 'Ship', next), 'yellow', GATE_PORTS)
      const r = arrived(withLore(held, 'red', SPRINTER_DRIVES), planet, gate)
      const before = contentsOf(r.state.figures, Location.captives('yellow')).length
      const on = answered(r, labelled(`Sprint 2 ships and the Flagship on to ${next}`))
      expect(contentsOf(on.state.figures, Location.captives('yellow'))).toHaveLength(before + 1)
    })

    it('asks nothing of a Flagship that stayed behind, or of a run that goes on as a catapult', () => {
      const { state: base, planet, gate, next } = field(2)
      const state = withLore(base, 'red', SPRINTER_DRIVES)
      const r = answered(taking(state, 'Move'), ofType('action/move-pick', (a) => a['from'] === planet && a['to'] === gate))
      const left = answered(answered(r, labelled(`Move 2 ships to ${gate}`)), labelled('Leave your Flagship'))
      expect(sprints(left, next)).toEqual([`Sprint 2 ships on to ${next}`, `Sprint 1 ship on to ${next}`])
      expect(offered(arrived(freePort(state, planet), planet, gate))).toContain('action/move-more')
    })

    it('is offered of the Flagship and its fleet where a catapult run ends', () => {
      const { state: base, planet, gate, next } = field(2)
      const start = { ...withLore(freePort(base, planet), 'red', SPRINTER_DRIVES), rulesVersion: RULES_VERSION }
      const over = answered(arrived(start, planet, gate), labelled('Stop here'))
      expect(prompt(over)).toBe(`Sprinter Drives — move again from ${gate}?`)
      expect(sprints(over, next)).toEqual([
        `Sprint 2 ships and the Flagship on to ${next}`,
        `Sprint 2 ships on to ${next}`,
        `Sprint 1 ship and the Flagship on to ${next}`,
        `Sprint 1 ship on to ${next}`,
        `Sprint the Flagship on to ${next}`,
      ])
      const older = { ...start, rulesVersion: 60 }
      expect(stopped(answered(arrived(older, planet, gate), labelled('Stop here')))).toBe(true)
    })

    it('is a Catapult from a starport, of the Flagship and its fleet together', () => {
      const { state: base, planet, gate, next } = field()
      const start = sent(flagshipTo(withLore(freePort(base, planet), 'red', SPRINTER_DRIVES), 'red', gate), 'red', 'Ship', gate, 2)
      const run = answered(arrived({ ...start, rulesVersion: RULES_VERSION }, gate, planet), labelled(`Sprint 2 ships and the Flagship on to ${gate} — and further`))
      expect(prompt(run)).toBe(`Catapult — continue from ${gate}?`)
      // The run goes on as any with a Flagship does, which may be left on the way.
      const leg = answered(run, ofType('action/move-more', (a) => a['to'] === next))
      expect(labels(leg)).toContain('Continue 2 ships to ' + next)
      const along = answered(leg, labelled('Continue 2 ships to ' + next))
      expect(labels(along)).toEqual(['Bring your Flagship', 'Leave your Flagship'])
      const both = answered(along, labelled('Bring your Flagship'))
      expect([ships(both.state, next), flagshipSystem(both.state, 'red')]).toEqual([2, next])
      expect(both.state.loreUsedThisTurn).toContain(SPRINTER_DRIVES)
    })

    it('is a Catapult of the Flagship alone', () => {
      const { state: base, planet, gate, next } = field()
      const start = { ...flagshipTo(withLore(freePort(base, planet), 'red', SPRINTER_DRIVES), 'red', gate), rulesVersion: RULES_VERSION }
      const alone = answered(answered(taking(start, 'Move'), ofType('campaign/flagship-pick', (a) => a['to'] === planet)), ofType('campaign/flagship-move'))
      const run = answered(alone, labelled(`Sprint the Flagship on to ${gate} — and further`))
      const there = answered(run, ofType('action/move-more', (a) => a['to'] === next))
      const landed = offered(there).includes('action/move-more-go') ? answered(there, ofType('action/move-more-go')) : there
      expect(flagshipSystem(landed.state, 'red')).toBe(next)
      expect(sprints(landed, gate)).toEqual([])
    })

    it('is offered of a Flagship that ran on alone', () => {
      const { state: base, planet, gate, next } = field(0)
      const start = { ...withLore(freePort(base, planet), 'red', SPRINTER_DRIVES), rulesVersion: RULES_VERSION }
      const alone = answered(answered(taking(start, 'Move'), ofType('campaign/flagship-pick', (a) => a['to'] === gate)), ofType('campaign/flagship-move'))
      expect(offered(alone)).toContain('action/move-more')
      expect(sprints(answered(alone, labelled('Stop here')), next)).toEqual([`Sprint the Flagship on to ${next}`])
    })
  })

  describe('in battle', () => {
    it('Mirror Plating adds its intercept, which hits for the Defense Array and not without one', () => {
      const assault = [['Assault', 2], ['Assault', 2]] as const
      const struck = (start: StartingPieces, ...ids: readonly string[]): number => {
        const { state, planet } = field(0, start)
        return selfHits(rolledAs(withLore(sent(state, 'yellow', 'Ship', planet, 2), 'red', ...ids), 'yellow', 'red', planet, assault)).intercepted
      }
      expect(struck({ defense: 'Starport', hull: 'Starport' })).toBe(0)
      expect(struck({ defense: 'Starport', hull: 'Starport' }, MIRROR_PLATING)).toBe(2)
      expect(struck({ crane: 'Starport', hull: 'Starport' }, MIRROR_PLATING)).toBe(0)
    })

    it('Signal Breaker ignores an intercept for a Flagship attacking alone, which is a fresh ship', () => {
      const { state: base, planet } = field(0, { crane: 'Starport' })
      const state = sent(base, 'yellow', 'Ship', planet, 2)
      const hit = (s: GameState): number => selfHits(rolledAs(s, 'red', 'yellow', planet, [['Assault', 5]])).intercepted
      expect(hit(state)).toBe(2)
      expect(hit(withLore(state, 'red', SIGNAL_BREAKER))).toBe(0)
    })

    it('Seeker Torpedoes rerolls an assault die for the Flagship, as for each fresh ship', () => {
      const { state: base, planet } = field(1, { crane: 'Starport', hull: 'Starport' })
      const state = withLore(sent(base, 'yellow', 'Ship', planet, 2), 'red', SEEKER_TORPEDOES)
      const most = (s: GameState): number => {
        const r = rolledAs(s, 'red', 'yellow', planet, [['Assault', 2], ['Assault', 2], ['Assault', 2]])
        return r.continue.kind === 'ask'
          ? Math.max(0, ...r.continue.actions.filter((a) => a.type === 'battle/reroll').map((a) => (a['indices'] as readonly number[]).length))
          : 0
      }
      expect(most(state)).toBe(2)
      expect(most(worn(state, ...inSystem(state, planet, 'red', 'Ship')))).toBe(1)
    })

    it('Railgun Arrays fires for a Flagship defending alone, which is fresh whatever its board is', () => {
      const { state: base, planet } = field(0, { crane: 'City' })
      const state = withLore(sent(base, 'yellow', 'Ship', planet, 2), 'red', RAILGUN_ARRAYS)
      const volleyed = (s: GameState): boolean => offered(attacked(s, planet)).includes('battle/hit')
      expect(volleyed(state)).toBe(true)
      expect(volleyed(worn(state, onSlot(state, 'crane', 'upgrade')))).toBe(true)
      expect(volleyed({ ...state, lores: {} })).toBe(false)
    })

    it('Predictive Sensors brings the Flagship in by name, from a system next to the battle', () => {
      const { state: base, planet, gate, next } = field(1)
      // Red's ship alone at the gate, its Flagship at the planet with another, and yellow attacking.
      const state = withLore(sent(sent(base, 'red', 'Ship', gate), 'yellow', 'Ship', gate, 2), 'red', PREDICTIVE_SENSORS)
      const r = attacked(state, gate)
      expect(r.continue.kind === 'ask' && r.continue.faction).toBe('red')
      expect(labels(r)).toEqual([`Bring 1 fresh ship from ${planet}`, `Bring the Flagship from ${planet}`, 'Bring in no more ships'])
      const came = answered(r, labelled(`Bring the Flagship from ${planet}`))
      expect(flagshipSystem(came.state, 'red')).toBe(gate)
      expect(came.state.log).toContain(`red pulled the Flagship ${planet} → ${gate} (Predictive Sensors)`)
      expect(labels(came)).toEqual([`Bring 1 fresh ship from ${planet}`, 'Bring in no more ships'])
      const fight = answered(came, labelled('Bring in no more ships'))
      expect(offered(fight)).toContain('battle/roll')
      expect(fight.continue.kind === 'ask' && fight.continue.faction).toBe('yellow')
      // Alone in the next system it may come too, and from farther off it may not.
      const lone = emptied(state, planet)
      expect(labels(attacked(flagshipTo(lone, 'red', next), gate))).toContain(`Bring the Flagship from ${next}`)
      const far = state.board.systems.find((s) => s !== gate && !connectedSystems(state.board, gate).includes(s))!
      expect(labels(attacked(flagshipTo(lone, 'red', far), gate)).some((l) => l.includes('Flagship'))).toBe(false)
    })

    describe('Repair Drones', () => {
      /** Red's attack settled, with `hurt` damaged and the card in hand. */
      function settled(state: GameState, planet: SystemId, ...hurt: readonly FigureId[]): RuleResult {
        const ctx = { faction: 'red', system: planet, enemy: 'yellow', self: 0, intercepted: 0, ships: 0, buildings: 0, keys: 0, razed: false, then: STOP }
        return advance({ ...withLore(worn(state, ...hurt), 'red', REPAIR_DRONES), current: 'red' }, { type: 'battle/settle', ctx }, registry)
      }

      it('asks which to repair where a ship and the board are both damaged', () => {
        const { state, planet } = field(2, { crane: 'Starport', hull: 'City' })
        const [ship, crane, hull] = [inSystem(state, planet, 'red', 'Ship')[0]!, onSlot(state, 'crane', 'upgrade'), onSlot(state, 'hull', 'upgrade')]
        const r = settled(state, planet, ship, crane, hull)
        expect(prompt(r)).toBe('Repair Drones — repair 1 attacking ship')
        expect(labels(r)).toEqual([`Repair Ship in ${planet}`, 'Repair Ship Crane', 'Repair Hull'])
        const after = answered(r, labelled('Repair Hull'))
        expect([ship, crane, hull].map((id) => after.state.damaged.includes(id))).toEqual([true, true, false])
        // One, and the battle goes on to its end without asking again.
        expect(stopped(after)).toBe(true)
      })

      it('repairs the one damaged piece unasked, a board piece or a ship', () => {
        const { state, planet, gate } = field(2, { crane: 'Starport' })
        const [ship, other, crane] = [...inSystem(state, planet, 'red', 'Ship'), onSlot(state, 'crane', 'upgrade')]
        const board = settled(state, planet, crane!)
        expect(stopped(board)).toBe(true)
        expect(board.state.damaged).not.toContain(crane)
        expect(board.state.log).toContain('red repaired the Ship Crane (Repair Drones)')
        // Two ships are alike, so one of them is repaired unasked.
        const fleet = settled(state, planet, ship!, other!)
        expect(stopped(fleet)).toBe(true)
        expect(fleet.state.damaged.filter((id) => id === ship || id === other)).toHaveLength(1)
        // A Flagship that is not in the battle is no attacking ship.
        const away = settled(flagshipTo(state, 'red', gate), planet, ship!, crane!)
        expect(stopped(away)).toBe(true)
        expect(away.state.damaged).toContain(crane)
      })
    })
  })

  describe('Living Structures', () => {
    const prunes = (r: RuleResult | undefined): readonly Action[] =>
      r?.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'action/lore-prune') : []

    it('Prune replaces a board piece where it stands, with the other kind', () => {
      const { state: base } = field(0, { crane: 'Starport', hull: 'City' })
      const state = withLore(base, 'red', LIVING_STRUCTURES)
      const r = alt(state, 'Repair', 'prune')!
      expect(prunes(r).map((a) => a['label'])).toEqual(['Prune Ship Crane: Starport to City', 'Prune Hull: City to Starport'])
      const after = answered(r, labelled('Prune Ship Crane: Starport to City')).state
      expect(boardPieces(after, 'red').map((p) => `${p.slot} ${p.piece}`)).toEqual(['crane City', 'hull City'])
      expect(after.log).toContain('red pruned a Starport into a City at the Ship Crane (Living Structures)')
      // The new piece is where the old one was, so no slot of the board opens or closes to a Build.
      expect(openSlots(after, 'red')).toEqual(openSlots(state, 'red'))
    })

    it('Nurture taxes none of the board\'s cities, which cannot be taxed (p22)', () => {
      const { state } = field(1, { crane: 'City' })
      expect(buildings(state, 'red')).toEqual([])
      expect(alt(withLore(state, 'red', LIVING_STRUCTURES), 'Build', 'nurture')).toBeUndefined()
    })
  })

  it('Tool-Priests builds no ship at a city on the board', () => {
    const { state: base, planet } = field(1, { hull: 'City' })
    const at = (state: GameState): number => {
      const r = taking(state, 'Build')
      return r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'action/build' && a['piece'] === 'Ship' && a['system'] === planet).length : 0
    }
    expect(at(withLore(base, 'red', TOOL_PRIESTS))).toBe(at(base))
    // A city on the map there would summon one.
    const free = sent(base, 'free', 'City', planet)
    expect(at(withLore(free, 'red', TOOL_PRIESTS))).toBe(at(free) + 1)
  })

  it('Gate Stations types a gate\'s city by the cities on the map, not those on a board', () => {
    const { state: base, planet, gate } = field(0, { hull: 'City' })
    const bare = system(gate).cluster
    const state = withLore(
      base.board.systems.filter((s) => system(s).cluster === bare).reduce((s, at) => flagshipTo(emptied(s, at), 'red', planet), base),
      'red',
      GATE_STATIONS,
    )
    expect(gateCityTypes(state, gate)).toEqual([])
    expect(gateCityTypes(sent(state, 'free', 'City', planet), gate)).toEqual([planetResource(state, planet)])
  })

  it('Survival Overrides destroys no Flagship, on either side', () => {
    const { state: base, planet } = field(0)
    const martyrs = (state: GameState, faction: FactionId): boolean => alt(withLore(state, faction, SURVIVAL_OVERRIDES), 'Move', 'martyr', faction) !== undefined
    // Red's Flagship beside yellow's ship: red has no ship to give up, and yellow none to destroy.
    const state = sent(base, 'yellow', 'Ship', planet)
    expect(martyrPairs(state, 'red').filter((p) => p.system === planet)).toEqual([])
    expect(martyrPairs(state, 'yellow').filter((p) => p.system === planet)).toEqual([])
    const beside = sent(state, 'red', 'Ship', planet)
    expect(martyrs(beside, 'red')).toBe(true)
    expect(martyrPairs(beside, 'yellow').find((p) => p.system === planet)!.victims).toEqual(inSystem(beside, planet, 'red', 'Ship'))
  })
})

describe('the Summit and the Edicts with a Flagship', () => {
  const ceded = (state: GameState, piece: string): SystemId[] =>
    itemsFrom(state, 'red', 'yellow').flatMap((i) => (i.kind === 'cede' && i.piece === piece ? [i.system] : []))

  it('Cede Control takes no building off the board, and no building where the Flagship stands', () => {
    const { state, planet, gate } = field(0, { crane: 'Starport', hull: 'City', tractor: 'City' })
    expect([ceded(state, 'City'), ceded(state, 'Starport')]).toEqual([[], []])
    // Two cities lore has put back on the map, one of them in the Flagship's system.
    const cities = sent(sent(state, 'red', 'City', planet), 'red', 'City', gate)
    expect(ceded(cities, 'City')).toEqual([gate])
    expect(ceded(flagshipTo(cities, 'red', gate), 'City')).toEqual([planet])
    // "Your last city": the board's do not stand on the map.
    expect(ceded(sent(state, 'red', 'City', gate), 'City')).toEqual([])
  })

  it('Cede Control may take the last ship beside a Flagship, which is a ship on the map and is never ceded', () => {
    const { state: base, planet, gate } = field(0)
    const bare = swept(base, 'red')
    expect(ceded(bare, 'Ship')).toEqual([])
    expect(ceded(sent(bare, 'red', 'Ship', gate), 'Ship')).toEqual([gate])
    expect(ceded(sent(bare, 'red', 'Ship', planet), 'Ship')).toEqual([planet])
    // A player without one keeps their last.
    const last = sent(swept(base, 'blue'), 'blue', 'Ship', gate)
    expect(itemsFrom(last, 'blue', 'yellow').some((i) => i.kind === 'cede' && i.piece === 'Ship')).toBe(false)
  })

  it('Requisition Ships, with no system the Empire controls, places the ships at the Flagship for a starport on the board', () => {
    const { state: base, planet } = field(0, { crane: 'Starport' })
    let state = swept(base, 'red')
    for (const s of state.board.systems) for (const id of inSystem(state, s, 'empire', 'Ship')) state = { ...state, figures: move(state.figures, id, Location.reserve('empire')) }
    const under = (s: GameState): GameState => withCampaignState(s, { firstRegent: 'red', regents: ['red'], policy: 'escalation' })
    const acted = (s: GameState): GameState => advance(under(s), { type: 'campaign/imperial-action', faction: 'red', then: STOP }, registry).state
    const after = acted(state)
    expect(inSystem(after, planet, 'empire', 'Ship')).toHaveLength(2)
    const city = acted(flagshipTo(swept(field(0, { crane: 'City' }).state, 'red'), 'red', planet))
    expect(inSystem(city, planet, 'empire', 'Ship')).toHaveLength(0)
  })

  it('Use Imperial Foundries asks once for each starport on the board, of a ship beside the Flagship and not of it', () => {
    const { state: base, planet } = field(2, { crane: 'Starport', hull: 'Starport', tractor: 'City' })
    const state: GameState = {
      ...swept(base, 'yellow'),
      courtCards: place(base.courtCards, [IMPERIAL_OFFICERS], CourtPile.secured('red')),
    }
    let r = advance(state, { type: 'campaign/foundries', then: STOP }, registry)
    expect(labels(r)).toEqual([`Replace a fresh ship in ${planet} with an Imperial ship`, `Keep your ships in ${planet}`])
    r = answered(r, labelled(`Replace a fresh ship in ${planet} with an Imperial ship`))
    r = answered(r, labelled(`Replace a fresh ship in ${planet} with an Imperial ship`))
    expect(offered(r)).toEqual(['test/stop'])
    expect([inSystem(r.state, planet, 'red', 'Ship').length, inSystem(r.state, planet, 'empire', 'Ship').length]).toEqual([0, 2])
    expect(flagshipSystem(r.state, 'red')).toBe(planet)
  })
})

// --- whole games -------------------------------------------------------------------------------

describe('whole games: Act II with the four Flagship fates and the lore between them', () => {
  const FLAGSHIP_FATES: readonly FateId[] = ['pirate', 'pathfinder', 'hegemon', 'planet-breaker']
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /**
   * A player who answers at random, and takes what names a Flagship or comes off a card more often
   * than not. At the draw for Act II they take a fate that grants a Flagship over one that does
   * not, and the first of those in `FLAGSHIP_FATES` from their seat on, so that a table of four
   * can hold all four.
   */
  function player(ask: { readonly faction?: FactionId; readonly actions: readonly Action[] }, seats: readonly FactionId[], random: () => number): Action {
    const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
    const fates = of('campaign/choose-fate')
    if (fates.length > 0) {
      const from = Math.max(0, seats.indexOf(ask.faction!))
      const order = [...FLAGSHIP_FATES.slice(from), ...FLAGSHIP_FATES.slice(0, from)]
      for (const fate of order) {
        const pick = fates.find((a) => a['fate'] === fate)
        if (pick !== undefined) return pick
      }
    }
    const call = of('campaign/summit-call')[0]
    if (call !== undefined) return of('action/skip')[0] ?? call
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const cards = ask.actions.filter((a) => a.type === 'action/guild-alt' || a.type === 'action/lore-sprint' || a['piece'] !== undefined)
    if (cards.length > 0 && random() < 0.5) return any(cards)
    const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
    return any(real.length > 0 && random() < 0.8 ? real : ask.actions)
  }

  /** Mulberry32, so a failure here is the same failure next time. */
  function randomOf(seed: number): () => number {
    let x = Math.imul(seed, 0x9e3779b1) >>> 0
    return () => {
      x = (x + 0x6d2b79f5) >>> 0
      let t = Math.imul(x ^ (x >>> 15), 1 | x)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('each plays through Act II, and no step of any takes a Flagship off the map or damages it', () => {
    const seen = { alongside: 0, sprinted: 0, guided: 0, pruned: 0, rifles: 0 }
    const held: Record<number, number[]> = { 2: [], 3: [], 4: [] }
    for (let seed = 1; seed <= 12; seed++) {
      const seats = SEATS.slice(0, 2 + (seed % 3))
      const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) })
      const o = { ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }
      const random = randomOf(seed)
      let r: RuleResult = startGame(o, registry)
      let dealt = false
      for (let i = 0; i < 30000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const answer = player(r.continue, seats, random)
        if (!dealt && r.state.act === 2 && r.state.chapter === 1) {
          dealt = true
          // Every official card but Ancient Holdings, whose slots this deal would not open.
          const lores: Partial<Record<FactionId, string[]>> = {}
          for (let n = 1; n <= 28; n++) {
            if (n === 13) continue
            const f = seats[(n + seed) % seats.length]!
            ;(lores[f] ??= []).push(`lore${String(n).padStart(2, '0')}`)
          }
          r = { ...r, state: { ...r.state, lores } }
        }
        r = applyExternal(r, answer, registry)
      }
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(r.state.act, `seed ${seed}`).toBe(2)
      // The Flagships came from the fates: each player with one holds a fate that grants it.
      const flagships = seats.filter((f) => flagshipOf(r.state, f) !== undefined)
      expect(flagships.map((f) => campaignState(r.state).fates[f]).every((fate) => FLAGSHIP_FATES.includes(fate!)), `seed ${seed}`).toBe(true)
      held[seats.length]!.push(flagships.length)
      for (const line of r.state.log) {
        if (/Flagship went with/.test(line)) seen.alongside += 1
        if (/sprinted .*the Flagship/.test(line)) seen.sprinted += 1
        if (/guided the \w+ Flagship/.test(line)) seen.guided += 1
        if (/pruned .* at the/.test(line)) seen.pruned += 1
        if (/fired rifles/.test(line)) seen.rifles += 1
      }
    }
    for (const [what, times] of Object.entries(seen)) expect(times, what).toBeGreaterThan(0)
    // At each size of table, a game in which every player had a Flagship.
    expect(held).toEqual({ 2: expect.arrayContaining([2]), 3: expect.arrayContaining([3]), 4: expect.arrayContaining([4]) })
  })
})

describe("Act I's setup", () => {
  it('asks no Flagship question and gives no player a Flagship', () => {
    const r = afterSetup()
    expect(offered(r)).not.toContain(PLACE)
    expect(SEATS.some((f) => flagshipOf(r.state, f) !== undefined)).toBe(false)
    expect(r.state.chapter).toBe(1)
  })
})
