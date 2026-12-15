/**
 * Flagships, PRs G1 and G2 of docs/25 (`flagship.ts`): the piece and its board, gaining one, and
 * the four places the rules already had to count it as a ship: control, the end-of-turn fleet
 * rule, the Intermission and Act II's Blight at the gates. Then building: the map's slots closed,
 * the board's twelve, the ship a turn at the Flagship, and a repair. Moving and battle are later
 * PRs.
 *
 * No fate grants a Flagship yet, so a table is given one by calling `gainFlagship`, and the
 * development option that does the same at the end of Act I's setup is tested last.
 */

import {
  CLOUD_CITIES,
  Continue as C,
  GATE_STATIONS,
  HIDDEN_HARBORS,
  Location,
  RESOURCES,
  advance,
  applyExternal,
  contentsOf,
  freeSlots,
  gain,
  move,
  parseFigureId,
  planetResource,
  rules,
  slotsOf,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BoardSlot,
  DEV_START,
  ROWS,
  SLOTS,
  boardPieceLabel,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  fatesForSeats,
  flagshipOf,
  flagshipSites,
  flagshipSystem,
  freshBoardStarports,
  gainFlagship,
  hasUpgrade,
  isShiplike,
  openSlots,
  shipsLeftAtFlagship,
  slotLabel,
  withCampaignState,
} from '../src/index.js'
import type { Row, Slot, StartingPieces } from '../src/index.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})

const PLACE = 'campaign/flagship-place'

/** A game through Act I's setup, each player taking the first building offered. */
function afterSetup(players = 4, flagships: readonly FactionId[] = []): RuleResult {
  const seats = SEATS.slice(0, players)
  const dev = flagships.length > 0 ? { dev: { flagships } } : {}
  let r: RuleResult = startGame(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats), ...dev }), registry)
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

/** Every piece in a system sent back to its own supply, fresh. */
function emptied(state: GameState, s: SystemId): GameState {
  let next = state.figures
  const gone = [...contentsOf(state.figures, Location.system(s))]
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

/** The Flagship moved to a system, as a later PR's Move will move it. */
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

describe('the development option', () => {
  it('names only players at the table', () => {
    const seats = SEATS.slice(0, 3)
    expect(() => campaignOptions({ factions: seats, seed: 1, fates: fatesForSeats(seats), dev: { flagships: ['white'] } })).toThrow(
      /white is given a Flagship and is not playing/,
    )
  })

  it('leaves a game without it as it was: no question and no Flagship', () => {
    const r = afterSetup()
    expect(offered(r)).not.toContain(PLACE)
    expect(SEATS.some((f) => flagshipOf(r.state, f) !== undefined)).toBe(false)
    expect(r.state.chapter).toBe(1)
  })

  it('gives each player named a Flagship when setup ends, in turn order, and then the chapter starts', () => {
    let r = afterSetup(4, ['blue', 'red'])
    const order = r.state.initiativeOrder.filter((f) => f === 'blue' || f === 'red')
    for (const faction of order) {
      if (r.continue.kind !== 'ask') throw new Error('not asked')
      expect(offered(r).every((t) => t === PLACE)).toBe(true)
      expect(r.continue.faction).toBe(faction)
      expect(r.state.chapter).toBe(0)
      r = placed(r)
    }
    expect(r.state.chapter).toBe(1)
    expect(offered(r)).not.toContain(PLACE)
    for (const faction of order) {
      expect(flagshipOf(r.state, faction)).toBeDefined()
      expect(buildings(r.state, faction)).toEqual([])
      expect(boardPieces(r.state, faction).map((p) => `${p.slot} ${p.piece}`)).toEqual(
        SLOTS.filter((slot) => DEV_START[slot] !== undefined).map((slot) => `${slot} ${DEV_START[slot]}`),
      )
    }
    expect(flagshipOf(r.state, 'yellow')).toBeUndefined()
    expect(flagshipOf(r.state, 'white')).toBeUndefined()
  })
})
