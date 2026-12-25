/**
 * The Blight Speaker in Act II (Fate 13, `blight-speaker.ts`): the first fate that is not there at
 * Act I (docs/24 PR F5). Its setup, which asks; its objective, on an ambition won and on a Spawn;
 * its Guild card, Spore Ships; and its Resolution card, whose cards are Act III's.
 *
 * The draw is random and one built fate is too few to gate it, so a table is given its Blight
 * Speaker by naming the fate as the one chosen at the stop between the acts.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  SPORE_SHIPS,
  advance,
  altsFor,
  applyExternal,
  connected,
  contentsOf,
  hasGuild,
  isProtected,
  move,
  parseFigureId,
  rules,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BLIGHT_SPEAKER_OBJECTIVE,
  EVENT_CONTINUE,
  FATE,
  FATE_ACTS,
  FLEET_REPLENISHED,
  blightBesideShips,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  isBuilt,
  objectiveOf,
  resolutionOf,
  spawnSystems,
  withCampaignState,
} from '../src/index.js'
import { advanceForWins } from '../src/fates.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const DEV = { dealUnbuiltFates: true } as const

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})

const OWN = 'campaign/blight-speaker-'

/** A game set up under the development option, which lets it reach Act II. */
function afterSetup(players = 4, seed = 5): RuleResult {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats), dev: DEV }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/**
 * Act I played out with every objective complete, to the stop between the acts, where `speaker`
 * is given the Blight Speaker as the fate they chose.
 */
function betweenActs(players = 4, speaker: FactionId = 'red'): RuleResult {
  const { state } = afterSetup(players)
  const done = Object.fromEntries(state.factions.map((f) => [f, 0]))
  const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: done })
  let r = advance(last, { type: 'ambition/check-win' }, registry)
  while (r.continue.kind === 'ask' && !r.continue.actions.some((a) => a.type === 'campaign/act-setup')) {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  const nextFates = { ...campaignState(r.state).nextFates, [speaker]: 'blight-speaker' as const }
  return { ...r, state: withCampaignState(r.state, { nextFates }) }
}

/** On from the stop between the acts through the act's setup, to the Blight Speaker's first question. */
function toSetUp(r: RuleResult): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('the game is not stopped between acts')
  let next = applyExternal(r, r.continue.actions.find((a) => a.type === 'campaign/act-setup')!, registry)
  while (next.continue.kind === 'ask' && !next.continue.actions.some((a) => a.type.startsWith(OWN))) {
    const ask = next.continue
    next = applyExternal(next, ask.actions.find((a) => a.type === EVENT_CONTINUE) ?? ask.actions[0]!, registry)
  }
  return next
}

/** A table in Act II with red the Blight Speaker, before its setup: Act I's opening map, made Act II's. */
function table(players = 4): GameState {
  const { state } = afterSetup(players)
  return withCampaignState(
    { ...state, act: 2, chapter: 1, ruleChain: [...state.ruleChain, 'test-terminal'] },
    { fates: { ...campaignState(state).fates, red: 'blight-speaker' }, objectives: {} },
  )
}

/** The Blight Speaker's setup, called as the act's setup calls it, and going on to a stop. */
const setUp = (state: GameState, faction: FactionId = 'red'): RuleResult =>
  FATE_ACTS['blight-speaker'][2]!.setUp(state, faction, STOP)

const pieces = (state: GameState, at: string, color: ColorId, piece: string): FigureId[] =>
  contentsOf(state.figures, at).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  })

const shipsIn = (state: GameState, s: SystemId, faction: FactionId = 'red'): FigureId[] =>
  pieces(state, Location.system(s), faction, 'Ship')
const supply = (state: GameState, faction: FactionId = 'red'): FigureId[] => pieces(state, Location.reserve(faction), faction, 'Ship')
const onMap = (state: GameState, faction: FactionId = 'red'): number =>
  state.board.systems.reduce((n, s) => n + shipsIn(state, s, faction).length, 0)
const scrapped = (state: GameState): FigureId[] => [...contentsOf(state.figures, Location.scrap())]
const blightIn = (state: GameState, s: SystemId): FigureId[] => pieces(state, Location.system(s), 'blights', 'Blight')
const blightSupply = (state: GameState): FigureId[] => pieces(state, Location.reserve('blights'), 'blights', 'Blight')

/** Every piece of a color taken off the map, back to its supply and fresh. */
function recalled(state: GameState, color: ColorId, piece: string): GameState {
  let figures = state.figures
  const back: FigureId[] = []
  for (const s of state.board.systems) {
    for (const id of pieces(state, Location.system(s), color, piece)) {
      figures = move(figures, id, Location.reserve(color))
      back.push(id)
    }
  }
  return { ...state, figures, damaged: state.damaged.filter((id) => !back.includes(id)) }
}

/** `n` pieces of a color put in a system from its supply, damaged if asked. */
function put(state: GameState, s: SystemId, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = pieces(state, Location.reserve(color), color, piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let figures = state.figures
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}

/** A system with nothing in it. */
function emptied(state: GameState, s: SystemId): GameState {
  const here = contentsOf(state.figures, Location.system(s))
  let figures = state.figures
  for (const id of here) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures, damaged: state.damaged.filter((id) => !here.includes(id)) }
}

const offered = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const choose = (r: RuleResult, test: (a: Action) => boolean): RuleResult => {
  const action = offered(r).find(test)
  if (action === undefined) throw new Error(`nothing offered fits: ${offered(r).map((a) => a['label']).join('; ')}`)
  return applyExternal(r, action, registry)
}
const stopped = (r: RuleResult): boolean => offered(r).length === 1 && offered(r)[0]!.type === 'test/stop'

/** Red's ships all in the supply, then `fleet` put out: a system, how many, and whether damaged. */
function withFleet(state: GameState, fleet: readonly (readonly [SystemId, number, boolean?])[]): GameState {
  let next = recalled(state, 'red', 'Ship')
  for (const [s, n, damaged] of fleet) next = put(next, s, 'red', 'Ship', n, damaged ?? false)
  return next
}

/** Red with the card, as its setup gives it, and nothing else of the setup. */
const withSporeShips = (state: GameState, faction: FactionId = 'red'): GameState => {
  const held = hasGuild(state, 'red', SPORE_SHIPS) ? state : setUp(state).state
  return faction === 'red' ? held : { ...held, courtCards: move(held.courtCards, SPORE_SHIPS, CourtPile.secured(faction)) }
}

const [A, B, D] = table().board.systems.filter((s) => !system(s).isGate) as [SystemId, SystemId, SystemId]

describe('the Blight Speaker is built for Act II', () => {
  it('and not for Act I, with its objective, its card and what moves it for the table to read', () => {
    expect(isBuilt('blight-speaker', 1)).toBe(false)
    expect(isBuilt('blight-speaker', 2)).toBe(true)
    // Act III's is `blight-hunger.test.ts`.
    expect(isBuilt('blight-speaker', 3, 47)).toBe(false)
    expect(FATE['blight-speaker']).toMatchObject({ set: 13, actTwo: 1, cards: [SPORE_SHIPS], objective: 'Contact an Ancient Intelligence' })
    expect(FATE['blight-speaker'].advances).toHaveLength(2)
    expect(BLIGHT_SPEAKER_OBJECTIVE).toEqual({ 2: 18, 3: 16, 4: 14 })
  })

  it('Spore Ships is protected: no raid takes it', () => {
    expect(isProtected(SPORE_SHIPS)).toBe(true)
  })
})

describe("the Blight Speaker's setup", () => {
  it.each([
    [2, 18],
    [3, 16],
    [4, 14],
  ])('with %i players gives Spore Ships and starts the objective marker at %i', (players, start) => {
    const r = setUp(table(players))
    expect(hasGuild(r.state, 'red', SPORE_SHIPS)).toBe(true)
    expect(objectiveOf(r.state, 'red')).toBe(start)
    expect(r.state.log.slice(-3)).toEqual([
      'red is the Blight Speaker: Contact an Ancient Intelligence',
      'red gained Spore Ships',
      `red's objective marker starts at ${start}`,
    ])
  })

  it('asks for 2 ships to scrap, a ship at a time: one from the supply, or one of each kind in each system', () => {
    const r = setUp(withFleet(table(), [[A, 2], [B, 1], [B, 1, true]]))
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe('red')
    expect(prompt(r)).toBe('Blight Speaker: scrap 2 Loyal ships from your supply or the map')
    expect(offered(r).every((a) => a.type === `${OWN}scrap`)).toBe(true)
    expect(offered(r).map((a) => a['label'])).toEqual([
      'Scrap a ship from your supply',
      `Scrap a fresh ship in ${A}`,
      `Scrap a fresh ship in ${B}`,
      `Scrap a damaged ship in ${B}`,
    ])
  })

  it('scraps from the supply and from the map, and a scrapped ship is out of the game', () => {
    const before = withFleet(table(), [[A, 2], [B, 1, true]])
    const worn = shipsIn(before, B)[0]!
    expect(before.damaged).toContain(worn)

    const one = choose(setUp(before), (a) => a['label'] === 'Scrap a ship from your supply')
    expect(prompt(one)).toBe('Blight Speaker: scrap 1 Loyal ship from your supply or the map')
    expect(supply(one.state)).toHaveLength(supply(before).length - 1)
    expect(scrapped(one.state)).toHaveLength(1)
    expect(one.state.log.at(-1)).toBe('red scrapped a ship from their supply')

    const two = choose(one, (a) => a['label'] === `Scrap a damaged ship in ${B}`)
    expect(shipsIn(two.state, B)).toEqual([])
    expect(scrapped(two.state)).toContain(worn)
    expect(two.state.damaged).not.toContain(worn)
    expect(two.state.log).toContain(`red scrapped a damaged ship in ${B}`)
    // 15 ships less the 2: none is anywhere but the supply and the map.
    expect(supply(two.state).length + onMap(two.state)).toBe(13)
    // The scrap is done, and the fleet is next.
    expect(offered(two).every((a) => a.type === `${OWN}replenish`)).toBe(true)
  })

  it('scraps what there is when a player has fewer than 2 ships in the supply and on the map', () => {
    // 14 ships taken as Trophies: one left, on the map.
    let state = withFleet(table(), [[A, 1]])
    let figures = state.figures
    for (const id of supply(state)) figures = move(figures, id, Location.trophies('yellow'))
    state = { ...state, figures }
    const one = setUp(state)
    expect(offered(one).map((a) => a['label'])).toEqual([`Scrap a fresh ship in ${A}`])
    const done = applyExternal(one, offered(one)[0]!, registry)
    expect(done.state.log.slice(-2)).toEqual([
      'red has no Loyal ship left in their supply or on the map to scrap',
      'red has no ship left in their supply to place, with 0 on the map',
    ])
    expect(stopped(done)).toBe(true)
  })

  /** The setup with both ships scrapped from the supply. */
  const afterScrap = (state: GameState): RuleResult => {
    let r = setUp(state)
    for (let i = 0; i < 2; i++) r = choose(r, (a) => a['label'] === 'Scrap a ship from your supply')
    return r
  }

  it('replenishes the fleet to 8 on the map, a fresh ship at a time in any system, the same one again if wanted', () => {
    const r = afterScrap(withFleet(table(), [[A, 2], [B, 1, true]]))
    expect(prompt(r)).toBe('Blight Speaker: replenish your fleet, a ship in any system (3 of 8 on the map)')
    // Any system in play: gates, and systems a rival holds.
    expect(offered(r).map((a) => a['system'])).toEqual(r.state.board.systems)

    let next = r
    const picks = [D, D, A, B, r.state.board.systems.find((s) => system(s).isGate)!]
    for (const s of picks) next = choose(next, (a) => a['system'] === s)
    expect(onMap(next.state)).toBe(FLEET_REPLENISHED)
    expect(shipsIn(next.state, D)).toHaveLength(2)
    expect(shipsIn(next.state, D).some((id) => next.state.damaged.includes(id))).toBe(false)
    expect(next.state.log).toContain(`red placed a fresh ship in ${D}: 4 of 8 on the map`)
    expect(next.state.log.at(-1)).toMatch(/^red placed a fresh ship in \S+: 8 of 8 on the map$/)
    // 8 on the map, damaged ones counted: the setup is done.
    expect(stopped(next)).toBe(true)
  })

  it('places no ship for a player with 8 on the map already', () => {
    const r = afterScrap(withFleet(table(), [[A, 5], [B, 4]]))
    expect(r.state.log.at(-1)).toBe('red has 9 Loyal ships on the map and places none')
    expect(stopped(r)).toBe(true)
  })

  it('stops short of 8 when the supply runs out', () => {
    // 3 on the map and 3 in the supply after the scrap; the rest are a rival's Trophies.
    let state = withFleet(table(), [[A, 3]])
    let figures = state.figures
    for (const id of supply(state).slice(5)) figures = move(figures, id, Location.trophies('blue'))
    state = { ...state, figures }
    let r = afterScrap(state)
    for (let i = 0; i < 3; i++) r = choose(r, (a) => a['system'] === B)
    expect(onMap(r.state)).toBe(6)
    expect(r.state.log.at(-1)).toBe('red has no ship left in their supply to place, with 6 on the map')
    expect(stopped(r)).toBe(true)
  })

  it("is asked in the act's setup, in the Blight Speaker's place in turn order, and the act goes on to its first chapter", () => {
    for (const speaker of ['red', 'white'] as const) {
      let r = toSetUp(betweenActs(4, speaker))
      expect(r.state.act).toBe(2)
      expect(r.continue.kind === 'ask' && r.continue.faction).toBe(speaker)
      expect(campaignState(r.state).fates[speaker]).toBe('blight-speaker')
      expect(objectiveOf(r.state, speaker)).toBe(14)
      // The three other fates are Act I's kept, and are played inert.
      while (r.continue.kind === 'ask' && r.state.chapter === 0) {
        const ask = r.continue
        r = applyExternal(r, ask.actions.find((a) => a.type === 'resources/arrange-done') ?? ask.actions[0]!, registry)
      }
      expect(r.state.chapter).toBe(1)
      expect(scrapped(r.state)).toHaveLength(2)
      expect(onMap(r.state, speaker)).toBeGreaterThanOrEqual(Math.min(FLEET_REPLENISHED, 13))
      expect(r.state.log.filter((l) => l.endsWith('plays it inert: no setup and no objective'))).toHaveLength(3)
      expect(Object.keys(campaignState(r.state).objectives)).toEqual([speaker])
    }
  })
})

describe("the Blight Speaker's objective", () => {
  /** Red at 14, with the map cleared of red's ships and of Blight, three systems emptied, and then arranged. */
  function arranged(): GameState {
    let state = recalled(withFleet(table(), []), 'blights', 'Blight')
    for (const s of [A, B, D]) state = emptied(state, s)
    state = withCampaignState(state, { objectives: { red: 14 } })
    state = put(put(state, A, 'blights', 'Blight', 2), A, 'blights', 'Blight', 1, true) // 3 beside red
    state = put(state, A, 'red', 'Ship', 1, true) // a damaged ship is a ship
    state = put(put(state, B, 'blights', 'Blight', 1, true), B, 'red', 'Ship', 2) // 1 beside red
    state = put(state, D, 'blights', 'Blight', 3) // none of red's ships here
    return state
  }

  it('counts every Blight, fresh or damaged, in a system with one of their ships, fresh or damaged', () => {
    const state = arranged()
    expect(blightBesideShips(state, 'red')).toBe(4)
    expect(blightBesideShips(state, 'yellow')).toBe(0)
    // A building is not a ship.
    const city = put(recalled(state, 'red', 'Ship'), D, 'red', 'City')
    expect(blightBesideShips(city, 'red')).toBe(0)
  })

  it('moves that many for each ambition they win, and not for a rival winning', () => {
    const state = arranged()
    const won = advanceForWins({ ...state, ambitionWins: [{ faction: 'red', ambition: 'Tycoon', power: 5 }] })
    expect(objectiveOf(won, 'red')).toBe(10)
    expect(won.log.at(-1)).toBe('red advanced their objective 4 for winning Tycoon with 4 Blight in systems with their ships: 10 to go')

    const twice = advanceForWins({
      ...state,
      ambitionWins: [
        { faction: 'red', ambition: 'Tycoon', power: 5 },
        { faction: 'yellow', ambition: 'Warlord', power: 3 },
        { faction: 'red', ambition: 'Empath', power: 4 },
      ],
    })
    expect(objectiveOf(twice, 'red')).toBe(6)
  })

  it('does not move for a win with no Blight beside their ships', () => {
    const state = recalled(arranged(), 'red', 'Ship')
    const won = advanceForWins({ ...state, ambitionWins: [{ faction: 'red', ambition: 'Tycoon', power: 5 }] })
    expect(objectiveOf(won, 'red')).toBe(14)
    expect(won.log).toEqual(state.log)
  })
})

describe('Spore Ships', () => {
  const gate = table().board.systems.find((s) => system(s).isGate)!

  /** Red's ships arrive at `to` mid-run from a neighboring system, and may or may not go on. */
  const runsOn = (state: GameState, to: SystemId): boolean => {
    const from = connected(state.board, to)[0]!
    const group = supply(state).slice(0, 2)
    let figures = state.figures
    for (const id of group) figures = move(figures, id, Location.system(from))
    let out = advance(
      { ...state, figures, current: 'red' },
      { type: 'action/move-more-go', faction: 'red', to, group, count: 2, then: { type: 'turn/lead-main', faction: 'red' } },
      registry,
    )
    // A regent leaving Imperial ships behind is asked whether they come. Here they do not.
    const alone = offered(out).find((a) => a.type === 'campaign/escort' && a['imperial'] === 0)
    if (alone !== undefined) out = advance(out.state, alone, registry)
    expect(shipsIn(out.state, to)).toHaveLength(2)
    return offered(out).some((a) => a.type === 'action/move-more')
  }

  it("Blight in a gate no longer ends its holder's Catapult move, fresh or damaged", () => {
    for (const damaged of [false, true]) {
      const blighted = put(emptied(withFleet(table(), []), gate), gate, 'blights', 'Blight', 1, damaged)
      expect(runsOn(blighted, gate), `damaged ${damaged}`).toBe(false)
      expect(runsOn(withSporeShips(blighted), gate), `damaged ${damaged}`).toBe(true)
      // The card is its holder's alone.
      expect(runsOn(withSporeShips(blighted, 'yellow'), gate), `damaged ${damaged}`).toBe(false)
    }
  })

  it("a rival's control of a gate still ends it", () => {
    const held = put(put(emptied(withFleet(table(), []), gate), gate, 'blights', 'Blight'), gate, 'yellow', 'Ship', 3)
    expect(rules({ ...held, current: 'red' }, 'yellow', gate)).toBe(true)
    expect(runsOn(withSporeShips(held), gate)).toBe(false)
  })

  /** Red holding the card, the map cleared of red's ships and of Blight, and red at 14. */
  function cleared(): GameState {
    const state = recalled(withFleet(withSporeShips(table()), []), 'blights', 'Blight')
    return { ...withCampaignState(state, { objectives: { red: 14 } }), current: 'red' }
  }

  /** A system emptied, `A` unless another is named, with a Blight in it and red's ships. */
  const blighted = (state: GameState, damaged = false, ships = 1, s: SystemId = A): GameState =>
    put(put(emptied(state, s), s, 'blights', 'Blight', 1, damaged), s, 'red', 'Ship', ships)

  const spawnOffered = (state: GameState, faction: FactionId = 'red'): boolean =>
    altsFor(state, faction, 'Build').some((a) => a.id === 'spawn')

  it('Spawn is offered in place of Build while its holder controls a fresh Blight', () => {
    const state = cleared()
    expect(spawnOffered(state)).toBe(false)
    expect(spawnOffered(blighted(state))).toBe(true)
    expect(spawnSystems(blighted(state), 'red')).toEqual([A])
    // A damaged Blight is not a fresh one.
    expect(spawnOffered(blighted(state, true))).toBe(false)
    // A Blight beside their ships is not controlled where a rival has as many fresh ships.
    expect(spawnOffered(put(blighted(state), A, 'yellow', 'Ship', 1))).toBe(false)
    expect(spawnOffered(put(blighted(state, false, 2), A, 'yellow', 'Ship', 1))).toBe(true)
    // Nor by a player who does not hold the card.
    expect(spawnOffered(blighted(state), 'yellow')).toBe(false)
  })

  it('Spawn is on the Build menu, and is taken in a system chosen, or not at all', () => {
    const state = blighted(blighted(cleared()), false, 1, B)
    const menu = advance(state, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, registry)
    const alt = offered(menu).find((a) => a.type === 'action/guild-alt' && a['alt'] === 'spawn')
    expect(alt).toBeDefined()

    const ask = applyExternal(menu, alt!, registry)
    expect(prompt(ask)).toBe('Spawn: damage a fresh Blight you control to place a damaged Blight with it')
    expect(offered(ask).map((a) => [a.type, a['system'] ?? a['label']])).toEqual([
      [`${OWN}spawn`, A],
      [`${OWN}spawn`, B],
      ['action/skip', 'Cancel'],
    ])
    const out = choose(ask, (a) => a.type === 'action/skip')
    expect(out.state.damaged).toEqual(state.damaged)
    expect(objectiveOf(out.state, 'red')).toBe(14)
  })

  it('Spawn damages the fresh Blight, places a damaged one with it from the supply, and moves the objective 1', () => {
    const state = blighted(cleared())
    const [fresh] = blightIn(state, A)
    const left = blightSupply(state).length
    const r = advance(state, { type: `${OWN}spawn`, faction: 'red', system: A, then: STOP }, registry)
    expect(blightIn(r.state, A)).toHaveLength(2)
    expect(blightIn(r.state, A).every((id) => r.state.damaged.includes(id))).toBe(true)
    expect(r.state.damaged).toContain(fresh)
    expect(blightSupply(r.state)).toHaveLength(left - 1)
    expect(objectiveOf(r.state, 'red')).toBe(13)
    expect(r.state.log.slice(-2)).toEqual([
      `red spawned in ${A}: a fresh Blight was damaged, and a damaged Blight placed with it`,
      'red advanced their objective 1 for Spawn: 13 to go',
    ])
    expect(stopped(r)).toBe(true)
    // No fresh Blight is left there to Spawn from.
    expect(spawnOffered(r.state)).toBe(false)
    expect(() => advance(r.state, { type: `${OWN}spawn`, faction: 'red', system: A, then: STOP }, registry)).toThrow(
      `red controls no fresh Blight in ${A}`,
    )
  })

  /** Every Blight left in the supply given out as Trophies: `yellow` of them to yellow, the rest to blue. */
  function supplyEmptied(state: GameState, yellow: number, blue: number): GameState {
    let figures = state.figures
    const all = blightSupply(state)
    all.forEach((id, i) => {
      const to = i < yellow ? Location.trophies('yellow') : i < yellow + blue ? Location.trophies('blue') : Location.scrap()
      figures = move(figures, id, to)
    })
    return { ...state, figures }
  }

  it('with the supply empty, the Blight comes from the player with the most Blight Trophies', () => {
    const state = supplyEmptied(blighted(cleared()), 1, 2)
    expect(blightSupply(state)).toEqual([])
    expect(spawnOffered(state)).toBe(true)
    const r = advance(state, { type: `${OWN}spawn`, faction: 'red', system: A, then: STOP }, registry)
    expect(blightIn(r.state, A)).toHaveLength(2)
    expect(pieces(r.state, Location.trophies('blue'), 'blights', 'Blight')).toHaveLength(1)
    expect(pieces(r.state, Location.trophies('yellow'), 'blights', 'Blight')).toHaveLength(1)
    expect(r.state.log).toContain(
      `red spawned in ${A}: a fresh Blight was damaged, and a damaged Blight placed with it, taken from blue's Trophies as the supply was empty`,
    )
  })

  it('with the supply empty and no Blight Trophy held, Spawn is not offered', () => {
    const state = supplyEmptied(blighted(cleared()), 0, 0)
    expect(spawnOffered(state)).toBe(false)
  })

  it('moves no objective for a holder who is not the Blight Speaker, or in another act', () => {
    // Yellow holds the card and controls the Blight. Yellow's fate is Act I's.
    const base = cleared()
    const theirs = put(put(emptied(withSporeShips(base, 'yellow'), A), A, 'blights', 'Blight'), A, 'yellow', 'Ship', 1)
    const held = withCampaignState({ ...theirs, current: 'yellow' }, { objectives: { red: 14, yellow: 9 } })
    const r = advance(held, { type: `${OWN}spawn`, faction: 'yellow', system: A, then: STOP }, registry)
    expect(blightIn(r.state, A)).toHaveLength(2)
    expect(campaignState(r.state).objectives).toEqual({ red: 14, yellow: 9 })

    const actThree = advance({ ...blighted(base), act: 3 }, { type: `${OWN}spawn`, faction: 'red', system: A, then: STOP }, registry)
    expect(objectiveOf(actThree.state, 'red')).toBe(14)
  })
})

// This table's rules are the first, so nothing is applied: `blight-hunger.test.ts` does that.
describe("the Blight Speaker's Resolution card, in a game begun before its cards were built", () => {
  /** Act II's last chapter scored with red's objective as given, to the end of the game. */
  function ended(left: number): GameState {
    const state = table()
    const last = withCampaignState({ ...state, chapter: 3, ambitionWins: [], power: { ...state.power, red: 20 } }, { objectives: { red: left } })
    let r = advance(last, { type: 'ambition/check-win' }, registry)
    while (r.continue.kind === 'ask') r = applyExternal(r, r.continue.actions[0]!, registry)
    return r.state
  }

  it('completed: its steps are read out, and are not applied', () => {
    const state = ended(0)
    expect(resolutionOf(state, 'red', 2)).toMatchObject({
      act: 2,
      fate: 'blight-speaker',
      completed: true,
      applied: false,
      powerLost: 0,
      steps: [
        'gain Blight Fury',
        'add Blight Hunters, Blight Reapers and the 3 Blight Purge cards to the Court deck',
        'scrap Blight Panic and Blight Looms',
      ],
    })
    expect(state.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })

  it('failed: the Power it costs is lost, and its steps are read out', () => {
    const state = ended(5)
    expect(resolutionOf(state, 'red', 2)).toMatchObject({
      completed: false,
      applied: false,
      powerLost: 5,
      short: 5,
      steps: [
        'scrap Blight Fury, Blight Hunters, Blight Reapers and 2 Blight Purge cards',
        'add 1 Blight Purge card, Blight Panic and Blight Looms to the Court deck',
      ],
    })
    expect(state.log).toContain('red, the Blight Speaker, failed their objective by 5 and lost 5 Power')
  })
})
