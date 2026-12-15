/**
 * Flagships, PR G1 of docs/25 (`flagship.ts`): the piece and its board, gaining one, and the four
 * places the rules already had to count it as a ship: control, the end-of-turn fleet rule, the
 * Intermission and Act II's Blight at the gates. Building, moving and battle are later PRs.
 *
 * No fate grants a Flagship yet, so a table is given one by calling `gainFlagship`, and the
 * development option that does the same at the end of Act I's setup is tested last.
 */

import {
  Continue as C,
  Location,
  advance,
  applyExternal,
  contentsOf,
  gain,
  move,
  parseFigureId,
  rules,
  slotsOf,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BoardSlot,
  DEV_START,
  ROWS,
  SLOTS,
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
  slotLabel,
  withCampaignState,
} from '../src/index.js'
import type { StartingPieces } from '../src/index.js'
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
