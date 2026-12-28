/**
 * The Pathfinder in Act II (Fate 9, `pathfinder.ts`), PR H2 of docs/26. Its setup, whose secret
 * planet is asked of the player to its right; Uncovering Clues, a Prelude action that answers with
 * the Portal, a Check or an X, and its payment and gains; the six Clue tokens; the objective, which
 * a Check never completes; and the Resolution card, whose cards are Act III's.
 */

import {
  Continue as C,
  Location,
  advance as engineAdvance,
  applyExternal as engineApplyExternal,
  contentsOf,
  countResource,
  gain,
  move,
  parseFigureId,
  parseResourceToken,
  register,
  replayGame,
  slotsOf,
  startGame,
  supplyOf,
  takeBackLock,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleRegistry, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BoardSlot,
  CLUES_TO_THE_PORTAL,
  CLUE_TOKENS,
  FATE,
  FATE_ACTS,
  PATHFINDER_ACT_TWO,
  PATHFINDER_OBJECTIVE,
  UNCOVERING_CLUES,
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipOf,
  flagshipSystem,
  isBuilt,
  objectiveOf,
  planetsInPlay,
  playerToTheRight,
  portalSearch,
  resolutionOf,
  searchPayments,
  searchable,
  tokenFor,
  typesFromElsewhere,
  withCampaignState,
} from '../src/index.js'
import type { Clue } from '../src/index.js'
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

const SECRET = 'campaign/pathfinder-secret'
const SEARCH = 'campaign/pathfinder-search'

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

/** A table in Act II with red the Pathfinder, before its setup: Act I's opening map, made Act II's. */
function table(players = 4): GameState {
  const { state } = afterSetup(players)
  return withCampaignState(
    { ...state, act: 2, chapter: 1, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'pathfinder' }, objectives: {} },
  )
}

/** The Pathfinder's setup, called as the act's setup calls it, and going on to a stop. */
const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult => FATE_ACTS.pathfinder[2]!.setUp(state, faction, STOP)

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
const labels = (r: RuleResult): string[] => (r.continue.kind === 'ask' ? r.continue.actions.map((a) => String(a['label'])) : [])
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

/** All but `keep` of a color's pieces of a kind taken out of the game. */
function scrapped(state: GameState, color: ColorId, piece: string, keep: number): GameState {
  let next = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  for (const id of inSupply(state, color, piece).slice(keep)) next = move(next, id, Location.scrap())
  return { ...state, figures: next }
}

/** Every slot of a player's emptied back to the supply, then the resources given, one a slot. */
function holding(state: GameState, faction: FactionId, ...rs: Resource[]): GameState {
  let resources = state.resources
  for (const slot of slotsOf(state, faction)) {
    for (const token of contentsOf(resources, slot)) resources = move(resources, token, `supply:${parseResourceToken(token).resource}`)
  }
  for (const r of rs) resources = gain(resources, slotsOf(state, faction), r).tracker
  return { ...state, resources }
}

const held = (state: GameState, faction: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, faction), r)

/** The Pathfinder's Flagship moved to a system, as a move would. */
const flown = (state: GameState, s: SystemId, faction: FactionId = 'red'): GameState => ({
  ...state,
  figures: move(state.figures, flagshipOf(state, faction)!, Location.system(s)),
})

/** The search's record, set as a test needs it. */
const searched = (state: GameState, clues: readonly Clue[], also: { found?: boolean } = {}): GameState =>
  withCampaignState(state, { portal: { ...portalSearch(state)!, clues, ...also } })

/** Red as the Pathfinder, its Flagship at the first system offered and the Portal hidden at `planet`. */
function pathfinder(planet: SystemId = PORTAL, players = 4): GameState {
  let r = answered(setUp(table(players)), ofType('campaign/flagship-place'))
  r = answered(r, ofType(SECRET, at(planet)))
  expect(stopped(r)).toBe(true)
  return r.state
}

/** A Prelude, as a played card opens it. */
const prelude = (state: GameState, faction: FactionId = 'red'): RuleResult =>
  advance({ ...state, current: faction }, { type: 'turn/prelude', faction, suit: 'Mobilization', pips: 2 })

/** Red's search of a planet: the Flagship flown there, a resource of a type from elsewhere paid. */
function search(state: GameState, s: SystemId, pay: Resource): RuleResult {
  return answered(prelude(flown(state, s)), ofType(SEARCH, (a) => a['resource'] === pay))
}

/*
 * The map, at every table: six clusters, each with an Arrow, a Crescent and a Hex planet.
 * Cluster 4 has Relic, Fuel and Material, so Weapon and Psionic pay for a search there; cluster 5
 * has Weapon, Relic and Psionic, so Material and Fuel pay there; cluster 2 has Psionic, Weapon and
 * Relic.
 */
const PORTAL: SystemId = '5-Hex'
const SAME_CLUSTER: SystemId = '5-Arrow'
const SAME_SYMBOL: SystemId = '2-Hex'
const NEITHER: SystemId = '4-Arrow'

describe('the Pathfinder is built for Act II', () => {
  it('has an entry for Act II and none for Act I, and a table to read', () => {
    expect(isBuilt('pathfinder', 2)).toBe(true)
    expect(isBuilt('pathfinder', 1)).toBe(false)
    expect(FATE.pathfinder.objective).toBe('Find the Portal')
    expect(FATE.pathfinder.abilities?.map((a) => a.id)).toEqual([UNCOVERING_CLUES, CLUES_TO_THE_PORTAL])
    expect(FATE.pathfinder.abilities?.[1]?.held).toBe("the player to the Pathfinder's right")
  })
})

describe("the Pathfinder's setup", () => {
  it('starts the objective marker at 8 at any table', () => {
    for (const players of [2, 3, 4]) expect(objectiveOf(setUp(table(players)).state, 'red')).toBe(8)
    expect(PATHFINDER_OBJECTIVE).toEqual({ 2: 8, 3: 8, 4: 8 })
  })

  it('gives Clues to the Portal to the player to the right: the one before in seat order, the rival at two', () => {
    expect(playerToTheRight({ factions: SEATS }, 'red')).toBe('white')
    expect(playerToTheRight({ factions: SEATS }, 'yellow')).toBe('red')
    expect(playerToTheRight({ factions: SEATS.slice(0, 3) }, 'red')).toBe('blue')
    expect(playerToTheRight({ factions: SEATS.slice(0, 2) }, 'red')).toBe('yellow')
    expect(playerToTheRight({ factions: SEATS.slice(0, 2) }, 'yellow')).toBe('red')
    const r = setUp(table())
    expect(portalSearch(r.state)).toEqual({ pathfinder: 'red', chooser: 'white', planet: undefined, clues: [], found: false })
    expect(r.state.log).toContain(
      'red gained Uncovering Clues, and white, to their right, Clues to the Portal, 6 Clue tokens and the Portal token',
    )
  })

  it('places a starport on the Slipstream Drive and a city on the Hull, and asks where the Flagship goes', () => {
    expect(offered(setUp(table())).every((t) => t === 'campaign/flagship-place')).toBe(true)
    const state = pathfinder()
    const pieces = boardPieces(state, 'red')
    expect(pieces.map((p) => [p.slot, p.row, parseFigureId(p.id).piece]).sort()).toEqual([
      ['hull', 'upgrade', 'City'],
      ['slipstream', 'upgrade', 'Starport'],
    ])
    expect(contentsOf(state.figures, BoardSlot.upgrade('red', 'hull'))).toHaveLength(1)
    expect(pieces.every((p) => !state.damaged.includes(p.id))).toBe(true)
  })

  it('then asks the player to the right, alone, for any planet in play, the Flagship\'s own included', () => {
    const placed = answered(setUp(table()), ofType('campaign/flagship-place'))
    const home = flagshipSystem(placed.state, 'red')!
    expect(placed.continue.kind === 'ask' && placed.continue.faction).toBe('white')
    expect(placed.continue.kind === 'ask' && placed.continue.prompt).toBe(
      "Clues to the Portal: choose in secret the planet where red's Portal is",
    )
    const picks = asks(placed, SECRET)
    expect(picks).toHaveLength(offered(placed).length)
    expect(picks.map((a) => a['system'])).toEqual(planetsInPlay(placed.state))
    expect(picks).toHaveLength(18)
    expect(picks.every((a) => a['faction'] === 'white' && a['pathfinder'] === 'red')).toBe(true)
    expect(picks.some((a) => a['system'] === '4-Gate')).toBe(false)
    if (!home.endsWith('Gate')) expect(picks.some(at(home))).toBe(true)
  })

  it('keeps the planet out of the log, which says only that it was chosen', () => {
    const placed = answered(setUp(table()), ofType('campaign/flagship-place'))
    const chosen = answered(placed, ofType(SECRET, at(PORTAL)))
    const said = chosen.state.log.slice(placed.state.log.length)
    expect(said).toEqual(["white chose the Portal's planet in secret"])
    expect(portalSearch(chosen.state)!.planet).toBe(PORTAL)
    expect(stopped(chosen)).toBe(true)
  })

  it('takes no second planet, and no gate', () => {
    const placed = answered(setUp(table()), ofType('campaign/flagship-place'))
    const pick = asks(placed, SECRET)[0]!
    expect(() => advance(placed.state, { ...pick, system: '4-Gate' })).toThrow(/not a planet in play/)
    const chosen = applyExternal(placed, pick)
    expect(() => advance(chosen.state, pick)).toThrow(/no Portal to hide/)
    expect(() => advance(chosen.state, { ...pick, faction: 'yellow' })).toThrow(/no Portal to hide/)
  })

  it('is asked of yellow at two players, and of blue at three', () => {
    for (const [players, chooser] of [[2, 'yellow'], [3, 'blue']] as const) {
      const placed = answered(setUp(table(players)), ofType('campaign/flagship-place'))
      expect(placed.continue.kind === 'ask' && placed.continue.faction).toBe(chooser)
      expect(asks(placed, SECRET).every((a) => a['faction'] === chooser)).toBe(true)
    }
  })
})

describe('the three answers to a search', () => {
  it('reads the Portal at the planet, a Check for its cluster or its symbol, and an X for neither', () => {
    expect(tokenFor(PORTAL, PORTAL)).toBe('portal')
    expect(tokenFor(PORTAL, SAME_CLUSTER)).toBe('check')
    expect(tokenFor(PORTAL, '5-Crescent')).toBe('check')
    expect(tokenFor(PORTAL, SAME_SYMBOL)).toBe('check')
    expect(tokenFor(PORTAL, '6-Hex')).toBe('check')
    expect(tokenFor(PORTAL, NEITHER)).toBe('x')
    expect(tokenFor(PORTAL, '1-Crescent')).toBe('x')
  })

  it('places a Check at a planet in the same cluster, advancing the objective 1', () => {
    const r = search(holding(pathfinder(), 'red', 'Fuel'), SAME_CLUSTER, 'Fuel')
    expect(portalSearch(r.state)!.clues).toEqual([{ system: SAME_CLUSTER, kind: 'check' }])
    expect(objectiveOf(r.state, 'red')).toBe(7)
    expect(r.state.log).toContain(`white placed a Check Clue at ${SAME_CLUSTER}: the Portal's planet shares its cluster or its symbol`)
  })

  it('places a Check at a planet with the same symbol elsewhere', () => {
    const r = search(holding(pathfinder(), 'red', 'Material'), SAME_SYMBOL, 'Material')
    expect(portalSearch(r.state)!.clues).toEqual([{ system: SAME_SYMBOL, kind: 'check' }])
    expect(objectiveOf(r.state, 'red')).toBe(7)
  })

  it('places an X where the planet shares neither, and the objective stays', () => {
    const r = search(holding(pathfinder(), 'red', 'Weapon'), NEITHER, 'Weapon')
    expect(portalSearch(r.state)!.clues).toEqual([{ system: NEITHER, kind: 'x' }])
    expect(objectiveOf(r.state, 'red')).toBe(8)
    expect(r.state.log).toContain(`white placed an X Clue at ${NEITHER}: the Portal's planet shares neither its cluster nor its symbol`)
  })

  it('places the Portal at the planet itself, scraps the Clues and both cards, and completes the objective', () => {
    const clues: Clue[] = [{ system: NEITHER, kind: 'x' }, { system: SAME_CLUSTER, kind: 'check' }]
    const r = search(holding(searched(pathfinder(), clues), 'red', 'Material'), PORTAL, 'Material')
    expect(portalSearch(r.state)).toMatchObject({ planet: PORTAL, clues: [], found: true })
    expect(objectiveOf(r.state, 'red')).toBe(0)
    expect(r.state.log).toContain(`white placed the Portal token at ${PORTAL}: red found the Portal`)
    expect(r.state.log).toContain('The Clue tokens, Uncovering Clues and Clues to the Portal are scrapped')
  })

  it('goes back to the Prelude after a search', () => {
    const r = search(holding(pathfinder(), 'red', 'Weapon', 'Weapon'), NEITHER, 'Weapon')
    expect(offered(r)).toContain('turn/prelude-discard')
    expect(offered(r)).not.toContain(SEARCH)
  })
})

/*
 * A search is answered at once from the planet only the chooser knows, so in a joined game it may
 * not be taken back (docs/17 section 7a): the Clue has told the table something.
 */
describe('a search, taken back in a joined game', () => {
  it('locks once a Clue is placed', () => {
    const asked = prelude(flown(holding(pathfinder(), 'red', 'Weapon'), NEITHER))
    const r = answered(asked, ofType(SEARCH))
    expect(takeBackLock(asked.state, r.state, 'red')).toBe('a Clue was placed')
  })

  it('locks once the Portal is found', () => {
    const clues: Clue[] = [{ system: NEITHER, kind: 'x' }]
    const asked = prelude(flown(holding(searched(pathfinder(), clues), 'red', 'Material'), PORTAL))
    const r = answered(asked, ofType(SEARCH))
    expect(portalSearch(r.state)!.found).toBe(true)
    expect(takeBackLock(asked.state, r.state, 'red')).toBe('the Portal was found')
  })

  it('leaves the chooser free to take back choosing the planet, their own secret', () => {
    const chosen = pathfinder()
    const unchosen = withCampaignState(chosen, { portal: { ...portalSearch(chosen)!, planet: undefined } })
    expect(takeBackLock(unchosen, chosen, 'white')).toBeUndefined()
  })
})

describe('the payment for a search', () => {
  it('is a resource of a type no planet in the cluster has', () => {
    expect(typesFromElsewhere(pathfinder(), NEITHER)).toEqual(['Weapon', 'Psionic'])
    expect(typesFromElsewhere(pathfinder(), PORTAL)).toEqual(['Material', 'Fuel'])
    const state = flown(holding(pathfinder(), 'red', 'Material', 'Fuel', 'Weapon', 'Relic'), NEITHER)
    expect(searchPayments(state, 'red')).toEqual(['Weapon'])
    expect(labels(prelude(state)).filter((l) => l.startsWith('Uncovering Clues'))).toEqual([
      `Uncovering Clues: spend Weapon to search ${NEITHER}`,
    ])
  })

  it('offers one option for each type held that pays, not one per token', () => {
    const state = flown(holding(pathfinder(), 'red', 'Weapon', 'Weapon', 'Psionic'), NEITHER)
    expect(asks(prelude(state), SEARCH).map((a) => a['resource'])).toEqual(['Weapon', 'Psionic'])
  })

  it('is not offered when every type held is the cluster\'s own', () => {
    const state = flown(holding(pathfinder(), 'red', 'Relic', 'Fuel', 'Material'), NEITHER)
    expect(searchPayments(state, 'red')).toEqual([])
    expect(offered(prelude(state))).not.toContain(SEARCH)
  })

  it('spends the one token, back to the supply', () => {
    const before = flown(holding(pathfinder(), 'red', 'Weapon', 'Weapon'), NEITHER)
    const supply = supplyOf(before.resources, 'Weapon').length
    const r = search(before, NEITHER, 'Weapon')
    expect(held(r.state, 'red', 'Weapon')).toBe(1)
    expect(supplyOf(r.state.resources, 'Weapon')).toHaveLength(supply + 1)
    expect(r.state.log).toContain(`red spent Weapon on Uncovering Clues to search ${NEITHER}`)
  })

  it('refuses a type the cluster has, and a planet the Flagship is not at', () => {
    const state = flown(holding(pathfinder(), 'red', 'Relic', 'Weapon'), NEITHER)
    const offer = asks(prelude(state), SEARCH)[0]!
    expect(() => advance(state, { ...offer, resource: 'Relic' })).toThrow(/cannot pay for a search with Relic/)
    expect(() => advance(state, { ...offer, system: SAME_SYMBOL })).toThrow(/cannot search/)
  })
})

describe('where a search is offered', () => {
  const ready = (s: SystemId): GameState => flown(holding(pathfinder(), 'red', 'Weapon', 'Psionic', 'Material', 'Fuel'), s)

  it('is the Flagship\'s planet, in the Prelude, to the Pathfinder', () => {
    expect(searchable(ready(NEITHER), 'red')).toBe(NEITHER)
    expect(offered(prelude(ready(NEITHER)))).toContain(SEARCH)
    expect(asks(prelude(ready(NEITHER)), SEARCH).every(at(NEITHER))).toBe(true)
  })

  it('is nowhere at a gate', () => {
    expect(searchable(ready('4-Gate'), 'red')).toBeUndefined()
    expect(offered(prelude(ready('4-Gate')))).not.toContain(SEARCH)
  })

  it('is not a planet with a Clue', () => {
    const state = searched(ready(NEITHER), [{ system: NEITHER, kind: 'x' }])
    expect(searchable(state, 'red')).toBeUndefined()
    expect(offered(prelude(state))).not.toContain(SEARCH)
  })

  it('is nowhere once the Portal is found, nor before its planet is chosen', () => {
    expect(searchable(searched(ready(NEITHER), [], { found: true }), 'red')).toBeUndefined()
    const unchosen = withCampaignState(ready(NEITHER), { portal: { ...portalSearch(ready(NEITHER))!, planet: undefined } })
    expect(searchable(unchosen, 'red')).toBeUndefined()
  })

  it('is never a rival\'s, the chooser included', () => {
    const state = holding(ready(NEITHER), 'white', 'Weapon', 'Psionic')
    expect(searchable(state, 'white')).toBeUndefined()
    expect(offered(prelude(state, 'white'))).not.toContain(SEARCH)
  })

  it('is nowhere outside Act II, or for a player whose fate is another', () => {
    expect(searchable({ ...ready(NEITHER), act: 3 }, 'red')).toBeUndefined()
    const other = withCampaignState(ready(NEITHER), { fates: { ...campaignState(ready(NEITHER)).fates, red: 'pirate' } })
    expect(searchable(other, 'red')).toBeUndefined()
  })
})

describe('the gains of a search', () => {
  /** The planet emptied, then the pieces given put there. The Flagship stays. */
  function built(state: GameState, s: SystemId, pieces: readonly [ColorId, string, number][]): GameState {
    let next = emptied(state, s)
    for (const [color, piece, n] of pieces) next = sent(next, color, piece, s, n)
    return next
  }

  it("gains 1 of the planet's type for each city there, whoever's, and 2 ships for each starport, whoever's", () => {
    const state = built(holding(pathfinder(), 'red', 'Weapon'), NEITHER, [
      ['red', 'City', 1],
      ['yellow', 'City', 1],
      ['blue', 'Starport', 1],
    ])
    const ships = inSystem(state, NEITHER, 'red', 'Ship').length
    const r = search(state, NEITHER, 'Weapon')
    expect(held(r.state, 'red', 'Relic')).toBe(2)
    expect(inSystem(r.state, NEITHER, 'red', 'Ship')).toHaveLength(ships + 2)
    expect(r.state.log).toContain(`red gained 2 Relics for the 2 cities at ${NEITHER}`)
    expect(r.state.log).toContain(`red placed 2 ships at ${NEITHER} for the 1 starport there`)
  })

  it('counts nothing on the Flagship board, which carries a city and a starport', () => {
    const state = built(holding(pathfinder(), 'red', 'Weapon'), NEITHER, [])
    const r = search(state, NEITHER, 'Weapon')
    expect(held(r.state, 'red', 'Relic')).toBe(0)
    expect(inSystem(r.state, NEITHER, 'red', 'Ship')).toHaveLength(0)
    const said = r.state.log.slice(state.log.length)
    expect(said.some((l) => l.startsWith('red gained') || l.startsWith('red placed'))).toBe(false)
  })

  it('places as many ships as the supply holds', () => {
    const state = scrapped(built(holding(pathfinder(), 'red', 'Weapon'), NEITHER, [['yellow', 'Starport', 1]]), 'red', 'Ship', 1)
    const r = search(state, NEITHER, 'Weapon')
    expect(inSystem(r.state, NEITHER, 'red', 'Ship')).toHaveLength(1)
    expect(inSupply(r.state, 'red', 'Ship')).toHaveLength(0)
    expect(r.state.log).toContain(`red placed 1 ship at ${NEITHER} for the 1 starport there; their supply had no more`)
  })

  it('gains as many resources as the supply holds', () => {
    let state = built(holding(pathfinder(), 'red', 'Weapon'), NEITHER, [['yellow', 'City', 2]])
    let resources = register(state.resources, 'test:elsewhere')
    for (const token of supplyOf(resources, 'Relic').slice(1)) resources = move(resources, token, 'test:elsewhere')
    state = { ...state, resources }
    const r = search(state, NEITHER, 'Weapon')
    expect(held(r.state, 'red', 'Relic')).toBe(1)
    expect(r.state.log).toContain(`red gained 1 Relic for the 2 cities at ${NEITHER}; the supply had no more`)
  })

  it('asks the Pathfinder to make room when the slots overflow', () => {
    const full = slotsOf(pathfinder(), 'red').length
    const state = built(holding(pathfinder(), 'red', ...Array<Resource>(full).fill('Weapon')), NEITHER, [['yellow', 'City', 3]])
    const r = search(state, NEITHER, 'Weapon')
    expect(offered(r)).toContain('resources/arrange-discard')
    expect(offered(r)).not.toContain('turn/prelude-discard')
  })

  it('comes after the Portal too', () => {
    const state = built(holding(pathfinder(), 'red', 'Material'), PORTAL, [['blue', 'City', 1], ['blue', 'Starport', 1]])
    const r = search(state, PORTAL, 'Material')
    expect(portalSearch(r.state)!.found).toBe(true)
    expect(held(r.state, 'red', 'Psionic')).toBe(1)
    expect(inSystem(r.state, PORTAL, 'red', 'Ship')).toHaveLength(2)
  })
})

describe('the six Clue tokens', () => {
  const SIX: readonly Clue[] = [
    { system: '1-Arrow', kind: 'x' },
    { system: '1-Crescent', kind: 'x' },
    { system: '1-Hex', kind: 'check' },
    { system: '2-Arrow', kind: 'x' },
    { system: '2-Crescent', kind: 'x' },
    { system: '3-Arrow', kind: 'x' },
  ]

  it('places the sixth from the supply', () => {
    const r = search(holding(searched(pathfinder(), SIX.slice(0, 5)), 'red', 'Weapon'), NEITHER, 'Weapon')
    expect(portalSearch(r.state)!.clues).toHaveLength(CLUE_TOKENS)
    expect(r.state.log.some((l) => l.includes('took back'))).toBe(false)
  })

  it('takes back the oldest on the map for the seventh search, and that planet may be searched again', () => {
    const r = search(holding(searched(pathfinder(), SIX), 'red', 'Weapon', 'Psionic'), NEITHER, 'Weapon')
    expect(portalSearch(r.state)!.clues).toEqual([...SIX.slice(1), { system: NEITHER, kind: 'x' }])
    expect(r.state.log).toContain('white had no Clue token left and took back the one at 1-Arrow')
    expect(searchable(flown(r.state, '1-Arrow'), 'red')).toBe('1-Arrow')
    expect(searchable(flown(r.state, '1-Crescent'), 'red')).toBeUndefined()
  })
})

describe("the Pathfinder's objective", () => {
  const marked = (state: GameState, at: number): GameState =>
    withCampaignState(state, { objectives: { ...campaignState(state).objectives, red: at } })

  it('moves 1 for a Check down to 1, and no further: a Check cannot complete it', () => {
    const two = search(holding(marked(pathfinder(), 2), 'red', 'Fuel'), SAME_CLUSTER, 'Fuel')
    expect(objectiveOf(two.state, 'red')).toBe(1)
    const one = search(holding(marked(pathfinder(), 1), 'red', 'Fuel'), SAME_CLUSTER, 'Fuel')
    expect(objectiveOf(one.state, 'red')).toBe(1)
    expect(one.state.log).toContain("red's objective does not advance: a Check Clue cannot complete it")
    expect(portalSearch(one.state)!.clues).toEqual([{ system: SAME_CLUSTER, kind: 'check' }])
  })

  it('completes on the Portal from wherever the marker is', () => {
    for (const from of [8, 1]) {
      const r = search(holding(marked(pathfinder(), from), 'red', 'Material'), PORTAL, 'Material')
      expect(objectiveOf(r.state, 'red')).toBe(0)
    }
  })
})

describe("the Pathfinder's Resolution", () => {
  it('adds Call to Pilgrimage and scraps Portal Seekers when completed, and builds on the Flagship board', () => {
    const state = pathfinder()
    expect(PATHFINDER_ACT_TWO.resolve!(state, 'red', true)).toEqual([
      { kind: 'to-court-deck', cards: ['f09-05'], named: 'Call to Pilgrimage' },
      { kind: 'scrap', cards: ['f09-06'], named: 'Portal Seekers' },
      { kind: 'custom', text: 'build 1 Upgrade or Armor on the Flagship board, wherever the Flagship is', cards: [], apply: expect.any(Function) },
    ])
  })

  it('does the reverse when failed, and places the Portal at the planet chosen, now no secret', () => {
    expect(PATHFINDER_ACT_TWO.resolve!(pathfinder(), 'red', false)).toEqual([
      { kind: 'scrap', cards: ['f09-05'], named: 'Call to Pilgrimage' },
      { kind: 'to-court-deck', cards: ['f09-06'], named: 'Portal Seekers' },
      { kind: 'custom', text: `place the Portal token at ${PORTAL}, the planet chosen at setup`, cards: [], apply: expect.any(Function) },
      {
        kind: 'scrap',
        cards: [UNCOVERING_CLUES, CLUES_TO_THE_PORTAL],
        named: 'every Clue token, Uncovering Clues and Clues to the Portal',
      },
    ])
  })
})

describe('whole games with a Pathfinder', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /**
   * A player who answers at random, takes the Pathfinder when dealt it, and searches when they can.
   * Hiding the Portal, they choose the Flagship's own planet one time in two, so that whole games
   * find it often enough to count: a search at random finds it about one time in eighteen.
   */
  function seeker(state: GameState, ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = of('campaign/summit-call')[0]
    if (call !== undefined) return of('action/skip')[0] ?? call
    const fate = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'pathfinder')
    if (fate !== undefined) return fate
    const secret = of(SECRET)
    if (secret.length > 0) {
      const home = flagshipSystem(state, portalSearch(state)!.pathfinder)
      return (random() < 1 / 2 ? secret.find((a) => a['system'] === home) : undefined) ?? any(secret)
    }
    const search = of(SEARCH)
    if (search.length > 0 && random() < 0.9) return any(search)
    const slip = of('campaign/slipstream')
    if (slip.length > 0 && random() < 0.6) return slip[0]!
    const move = of('action/take').find((a) => a['action'] === 'Move')
    if (move !== undefined && random() < 0.5) return move
    const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
    const real = choices.filter((a) => !ESCAPEY.test(a.type))
    return any(real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : ask.actions)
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

  it('every table plays on into Act II; the Clues follow the cards, the marker only moves down, and every save replays', () => {
    const seen = { games: 0, searches: 0, checks: 0, xs: 0, found: 0 }
    for (const players of [2, 3, 4]) {
      const seats = SEATS.slice(0, players)
      for (let seed = 1; seed <= 10; seed++) {
        const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) })
        const o = { ...options, modules: [FLAGSHIP_WATCH, ...(options.modules ?? [])] }
        const random = randomOf(seed * 10 + players)
        let r: RuleResult = startGame(o, registry)
        let marker: number | undefined
        for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
          const ask = r.continue
          // The secret is asked of the player to the Pathfinder's right, alone.
          if (ask.actions.some((a) => a.type === SECRET)) {
            const search = portalSearch(r.state)!
            expect(ask.faction).toBe(playerToTheRight(r.state, search.pathfinder))
            expect(ask.actions.every((a) => a.type === SECRET && a['faction'] === ask.faction)).toBe(true)
          }
          r = applyExternal(r, seeker(r.state, ask, random))
          const search = portalSearch(r.state)
          if (search === undefined || search.planet === undefined) continue
          // At most six Clues, never two at a planet, none at the Portal's, and none once it is found.
          expect(search.clues.length, `${players}p seed ${seed}`).toBeLessThanOrEqual(CLUE_TOKENS)
          expect(new Set(search.clues.map((c) => c.system)).size).toBe(search.clues.length)
          for (const c of search.clues) expect(c.kind).toBe(tokenFor(search.planet, c.system))
          if (search.found) expect(search.clues).toEqual([])
          const now = objectiveOf(r.state, search.pathfinder)
          if (now !== undefined) {
            if (marker !== undefined) expect(now, `${players}p seed ${seed}`).toBeLessThanOrEqual(marker)
            // Only the Portal completes it.
            if (now === 0) expect(search.found).toBe(true)
            marker = now
          }
        }
        expect(r.continue.kind, `${players}p seed ${seed}`).toBe('gameOver')
        expect(r.state.act).toBe(2)
        const search = portalSearch(r.state)
        if (search === undefined) continue
        seen.games += 1
        expect(resolutionOf(r.state, search.pathfinder, 2)).toMatchObject({ act: 2, fate: 'pathfinder' })
        for (const line of r.state.log) {
          if (/ on Uncovering Clues to search /.test(line)) seen.searches += 1
          if (/ placed a Check Clue at /.test(line)) seen.checks += 1
          if (/ placed an X Clue at /.test(line)) seen.xs += 1
          if (/ found the Portal$/.test(line)) seen.found += 1
        }

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    }
    // Five fates are built for Act II, so the fates drawn at the Intermission can leave the
    // Pathfinder in the deck: five of these tables of two do.
    expect(seen.games).toBe(25)
    expect(seen.searches).toBeGreaterThan(0)
    expect(seen.checks).toBeGreaterThan(0)
    expect(seen.xs).toBeGreaterThan(0)
    expect(seen.found).toBeGreaterThan(0)
  })
})
