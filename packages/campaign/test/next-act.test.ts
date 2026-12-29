/**
 * The act turns over (docs/24 section 5, steps 7 to 14, PR F4): the gated draw, the stop between
 * acts, the next act's setup, the chapter's ambition markers by act, and Act II's end. And Act III,
 * played from rules version 33 to the campaign's end (docs/30 PR T1; `campaign-end.test.ts`).
 *
 * Five fates are built for Act II, the Pathfinder, the Hegemon, the Planet Breaker, the Pirate and
 * the Blight Speaker (`pathfinder.test.ts`, `hegemon.test.ts`, `planet-breaker.test.ts`,
 * `pirate.test.ts`, `blight-speaker.test.ts`). That is enough for every table, so every game goes
 * on into Act II. The development option deals the whole set instead, and plays every other fate
 * inert (section 7.1). With too few built, as a test sets up by withdrawing two
 * (`withThreeBuilt`), a game of four ends after Act I.
 */

import {
  CourtPile,
  Location,
  RULES_VERSION,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  courtSlots,
  metric,
  move,
  parseFigureId,
  pick,
  rivalHoldings,
  rng,
  startGame,
  system,
} from '@arcs/engine'
import type { Action, Ambition, AmbitionMarker, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ACT_THREE_FROM,
  COUNCIL_SLOT,
  EVENT_CONTINUE,
  FATE_ACTS,
  FATE_SETS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  chapterMarkers,
  fatesForSeats,
  isBuilt,
  lastAct,
  nextActPlayable,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import type { FateAct, FateId } from '../src/index.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { PLANET_SYMBOLS } from '../src/state.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const DEV = { dealUnbuiltFates: true } as const

const marks = (markers: readonly AmbitionMarker[]): string[] => markers.map((m) => `${m.high}/${m.low}`)

/**
 * The Hegemon's and the Planet Breaker's entries for Act II withdrawn for the length of `body`:
 * three fates built, too few for a table of four, as the game stood before the Hegemon was built.
 */
function withThreeBuilt<T>(body: () => T): T {
  const acts = FATE_ACTS as Record<FateId, Partial<Record<number, FateAct>>>
  const hegemon = acts.hegemon[2]
  const breaker = acts['planet-breaker'][2]
  delete acts.hegemon[2]
  delete acts['planet-breaker'][2]
  try {
    return body()
  } finally {
    acts.hegemon[2] = hegemon
    acts['planet-breaker'][2] = breaker
  }
}

/** A game set up, under the development option unless `dev` is false. */
function afterSetup(players = 4, seed = 5, dev = true): RuleResult {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats), ...(dev ? { dev: DEV } : {}) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/**
 * Act I's last chapter scored, with the objectives given, and then every question up to the stop
 * between acts answered with its first option: the fleet, the slots, and each fate chosen.
 */
function endActOne(state: GameState, objectives: Partial<Record<FactionId, number>> = {}): RuleResult {
  const left: Partial<Record<FactionId, number>> = {}
  for (const f of state.factions) left[f] = objectives[f] ?? 0
  const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: left })
  let r = advance(last, { type: 'ambition/check-win' }, registry)
  while (r.continue.kind === 'ask' && !r.continue.actions.some((a) => a.type === 'campaign/act-setup')) {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** The answer to the stop between acts. */
function begin(r: RuleResult): RuleResult {
  if (r.continue.kind !== 'ask') throw new Error('the game is not stopped between acts')
  const go = r.continue.actions.find((a) => a.type === 'campaign/act-setup')
  if (go === undefined) throw new Error('the game is not stopped between acts')
  return applyExternal(r, go, registry)
}

/** Press on through the setup's stops and the arrangements, to the first question of the act's first chapter. */
function toChapter(r: RuleResult): RuleResult {
  let next = r
  while (next.continue.kind === 'ask' && next.state.chapter === 0) {
    const ask = next.continue
    const on = ask.actions.find((a) => a.type === EVENT_CONTINUE || a.type === 'resources/arrange-done')
    next = applyExternal(next, on ?? ask.actions[0]!, registry)
  }
  return next
}

const blightIn = (state: GameState, s: SystemId): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece === 'Blight')

/** A system emptied, its pieces back to their supplies and fresh. */
function emptied(state: GameState, s: SystemId): GameState {
  const here = contentsOf(state.figures, Location.system(s))
  let figures = state.figures
  for (const id of here) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures, damaged: state.damaged.filter((id) => !here.includes(id)) }
}

/** One fresh piece of a color put in a system. */
function put(state: GameState, s: SystemId, color: ColorId, piece: string): GameState {
  const id = contentsOf(state.figures, Location.reserve(color)).find((f) => parseFigureId(f).piece === piece)
  if (id === undefined) throw new Error(`no ${color} ${piece} in the supply`)
  return { ...state, figures: move(state.figures, id, Location.system(s)) }
}

/** A state whose next pick of the event die shows `symbol`. */
function rolling(state: GameState, symbol: (typeof PLANET_SYMBOLS)[number]): GameState {
  for (let seed = 1; ; seed++) {
    const next = rng(seed)
    if (pick(next, PLANET_SYMBOLS)[0] === symbol) return { ...state, rng: next }
  }
}

const planetsOf = (state: GameState, cluster: number): SystemId[] =>
  state.board.systems.filter((s) => !system(s).isGate && system(s).cluster === cluster)

/**
 * The seeded player of `fates-together.test.ts`, cut down: it answers at random, declares what it
 * is ahead in, calls no Summit, and ends any it is asked into.
 */
function player(state: GameState, ask: { faction: FactionId; actions: readonly Action[] }, seed: number, i: number): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const any = (list: readonly Action[], salt: number): Action => list[roll(list.length, salt)]!
  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return of('action/skip')[0] ?? call
  const leave = of('campaign/summit-negotiate')[0] ?? of('campaign/summit-pass')[0] ?? of('campaign/summit-drop')[0]
  if (leave !== undefined) return leave
  const declares = of('ambition/declare')
  const ahead = (a: Action): boolean => {
    const ambition = a['ambition'] as Ambition
    const mine = metric(state, ask.faction, ambition)
    return mine > 0 && rivalHoldings(state, ask.faction, ambition).every((v) => v < mine)
  }
  if (declares.length > 0 && roll(3, 15) !== 0) return declares.find(ahead) ?? any(declares, 16)
  const real = ask.actions.filter((a) => !/skip|cancel|back|pass|turn\/end/.test(a.type))
  return any(roll(5, 17) !== 0 && real.length > 0 ? real : ask.actions, 18)
}

describe('the ambition markers by act', () => {
  it("are the base game's in Act I, and start a marker further along for each act played", () => {
    expect([1, 2, 3].map((c) => marks(chapterMarkers(c, 1)))).toEqual([
      ['2/0', '3/2', '5/3'],
      ['3/2', '5/3', '4/2'],
      ['5/3', '4/2', '6/3'],
    ])
    expect([1, 2, 3].map((c) => marks(chapterMarkers(c, 2)))).toEqual([
      ['3/2', '5/3', '4/2'],
      ['5/3', '4/2', '6/3'],
      ['4/2', '6/3', '9/4'],
    ])
  })

  it("give Act III's four chapters three markers each, the last three the same set", () => {
    const act3 = [1, 2, 3, 4].map((c) => marks(chapterMarkers(c, 3)))
    for (const markers of act3) expect(markers).toHaveLength(3)
    const set = (m: readonly string[]): string[] => [...m].sort()
    expect(set(act3[2]!)).toEqual(set(act3[1]!))
    expect(set(act3[3]!)).toEqual(set(act3[1]!))
    expect(set(act3[1]!)).toEqual(['4/2', '6/3', '9/4'])
  })
})

describe('the end of Act I', () => {
  it('ends the game, without the development option, when too few fates are built for the table', () => {
    const r = withThreeBuilt(() => endActOne(afterSetup(4, 5, false).state))
    expect(r.continue.kind).toBe('gameOver')
    if (r.continue.kind !== 'gameOver') return
    expect(r.continue.reason).toMatch(/^Act I ended after 3 chapters; \w+ leads with -?\d+ power\. The campaign preview stops here$/)
    // The "B" fates were dealt from the whole set, as before, and each player completed and kept their own.
    const { fates, nextFates } = campaignState(r.state)
    for (const f of SEATS) expect(nextFates[f]).toBe(fates[f])
    expect(r.state.log.filter((l) => l.endsWith('completed their objective and draws a Fate card'))).toHaveLength(4)
  })

  it('stops between acts under the option, and the player with the initiative begins Act II', () => {
    const r = endActOne(afterSetup().state)
    expect(r.continue.kind).toBe('ask')
    if (r.continue.kind !== 'ask') return
    const holder = r.state.initiativeOrder[0]!
    expect(r.continue.faction).toBe(holder)
    expect(r.continue.actions).toEqual([{ type: 'campaign/act-setup', faction: holder, label: 'Begin Act II' }])
    expect(r.state.isOver).toBe(false)
    expect(r.state.act).toBe(1)
  })

  it('applies no side of a Resolution card in a game that records no rules version', () => {
    const r = endActOne(afterSetup().state, { red: 3 })
    for (const f of SEATS) expect(resolutionOf(r.state, f, 1)).toMatchObject({ act: 1, applied: false })
    // Each says why: its cards are not built, or, for one built since (the Magnate's, blue's
    // here), the game began before they were.
    expect(r.state.log.filter((l) => /Resolution: not applied(?: yet)?, as /.test(l))).toHaveLength(4)
    expect(r.state.log).toContain("blue's Resolution: not applied, as this game began before its cards were built")
  })
})

describe("Act II's setup", () => {
  it('turns the act over: the fates chosen, the objectives off, the Court dealt and the Council In Session', () => {
    const ended = endActOne(afterSetup().state)
    const chosen = campaignState(ended.state).nextFates
    const r = begin(ended)
    const now = campaignState(r.state)
    expect(r.state.act).toBe(2)
    expect(r.state.chapter).toBe(0)
    expect(now.fates).toEqual(chosen)
    expect(now.objectives).toEqual({})
    expect(now.nextFates).toEqual({})
    expect(now.nextFateDraw).toEqual({})
    expect(now.council).toBe('in session')
    expect(contentsOf(r.state.courtCards, CourtPile.slot(COUNCIL_SLOT))).toHaveLength(1)
    for (const n of courtSlots(4)) expect(contentsOf(r.state.courtCards, CourtPile.slot(n))).toHaveLength(1)
    expect(courtSlots(4)).toHaveLength(4)
  })

  it('deals 3 Court cards at two players, and fills the ambition boxes from two rolled clusters', () => {
    const r = toChapter(begin(endActOne(afterSetup(2, 7).state)))
    expect(courtSlots(2)).toHaveLength(3)
    for (const n of courtSlots(2)) expect(contentsOf(r.state.courtCards, CourtPile.slot(n))).toHaveLength(1)
    const line = r.state.log.find((l) => l.startsWith('Act II setup: the number die picks clusters'))!
    const [a, b] = line.match(/clusters (\d) and (\d)/)!.slice(1).map(Number) as [number, number]
    expect(a).not.toBe(b)
    // The planets of two clusters: six resources, all on the boxes.
    expect(contentsOf(r.state.resources, ResourceSlot.ambitionBoxes())).toHaveLength(6)
  })

  it('C: places a damaged Blight at each gate with no Blight and no ships, and none at the others', () => {
    let state = begin(endActOne(afterSetup().state)).state
    const gates = state.board.systems.filter((s) => system(s).isGate)
    const [bare, shipped, blighted] = gates as [SystemId, SystemId, SystemId]
    state = emptied(emptied(emptied(state, bare), shipped), blighted)
    state = put(state, shipped, 'red', 'Ship')
    state = put(state, blighted, 'blights', 'Blight')
    const before = state
    const r = advance(state, { type: 'campaign/act-blight', part: 'gates' }, registry)

    for (const g of gates) {
      const added = blightIn(r.state, g).filter((id) => !blightIn(before, g).includes(id))
      const empty = blightIn(before, g).length === 0 && !contentsOf(before.figures, Location.system(g)).some((id) => parseFigureId(id).piece === 'Ship')
      expect(added, g).toHaveLength(empty ? 1 : 0)
      for (const id of added) expect(r.state.damaged).toContain(id)
    }
    expect(blightIn(r.state, bare)).toHaveLength(1)
    expect(blightIn(r.state, shipped)).toHaveLength(0)
    // A stop, sent on by the player with the initiative, and marked on the map.
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe(state.initiativeOrder[0])
    expect(campaignState(r.state).step).toMatchObject({ kind: 'act-blight', part: 'gates', act: 2, systems: expect.arrayContaining([bare]) })
  })

  it("D: on a fixed roll, the symbol's planet takes a Blight, or if it has one the cluster's other planets without one do", () => {
    let state = begin(endActOne(afterSetup().state)).state
    state = rolling(state, 'Arrow')
    const arrow = (cluster: number): SystemId => planetsOf(state, cluster).find((s) => system(s).symbol === 'Arrow')!
    // Cluster 1: the Arrow planet is clear. Cluster 2: it has Blight, and so does one other planet.
    for (const s of planetsOf(state, 1)) state = emptied(state, s)
    for (const s of planetsOf(state, 2)) state = emptied(state, s)
    state = put(state, arrow(2), 'blights', 'Blight')
    const [other, blightedToo] = planetsOf(state, 2).filter((s) => s !== arrow(2)) as [SystemId, SystemId]
    state = put(state, blightedToo, 'blights', 'Blight')
    const before = state
    const r = advance(state, { type: 'campaign/act-blight', part: 'planets' }, registry)

    const gained = (s: SystemId): number => blightIn(r.state, s).length - blightIn(before, s).length
    expect(gained(arrow(1))).toBe(1)
    for (const s of planetsOf(state, 1).filter((s) => s !== arrow(1))) expect(gained(s), s).toBe(0)
    expect(gained(arrow(2))).toBe(0)
    expect(gained(other)).toBe(1)
    expect(gained(blightedToo)).toBe(0)
    // Every cluster follows the same rule.
    for (const cluster of state.board.clusters) {
      const planets = planetsOf(state, cluster)
      const rolled = arrow(cluster)
      const expected = (s: SystemId): number =>
        blightIn(before, rolled).length === 0 ? (s === rolled ? 1 : 0) : s !== rolled && blightIn(before, s).length === 0 ? 1 : 0
      for (const s of planets) expect(gained(s), `${s} in cluster ${cluster}`).toBe(expected(s))
    }
    expect(r.state.log).toContain('Act II setup: the event die shows Arrow')
    expect(campaignState(r.state).step).toMatchObject({ kind: 'act-blight', part: 'planets', symbol: 'Arrow' })
  })

  it('places Blight only while the supply has it', () => {
    let state = begin(endActOne(afterSetup().state)).state
    const gates = state.board.systems.filter((s) => system(s).isGate)
    for (const g of gates) state = emptied(state, g)
    // One Blight left in the supply.
    const supply = contentsOf(state.figures, Location.reserve('blights')).filter((id) => parseFigureId(id).piece === 'Blight')
    let figures = state.figures
    for (const id of supply.slice(1)) figures = move(figures, id, Location.system(state.board.systems.find((s) => !system(s).isGate)!))
    state = { ...state, figures }
    const r = advance(state, { type: 'campaign/act-blight', part: 'gates' }, registry)
    expect(gates.filter((g) => blightIn(r.state, g).length > 0)).toHaveLength(1)
    expect(r.state.log.some((l) => l.startsWith('Act II setup: no Blight was left in the supply to place in'))).toBe(true)
  })

  it('sets up no inert fate, and asks a player with resources whether to rearrange them', () => {
    const r = begin(endActOne(afterSetup().state))
    const inert = r.state.log.filter((l) => l.includes('is not built for Act II, so') && l.endsWith('plays it inert: no setup and no objective'))
    let next = r
    while (next.continue.kind === 'ask' && next.continue.actions.every((a) => a.type === EVENT_CONTINUE)) {
      next = applyExternal(next, next.continue.actions[0]!, registry)
    }
    expect(inert).toHaveLength(0)
    expect(next.state.log.filter((l) => l.endsWith('plays it inert: no setup and no objective'))).toHaveLength(4)
    expect(campaignState(next.state).objectives).toEqual({})
    // The first arrangement, if anyone holds a resource, is optional: Done is offered at once.
    if (next.state.chapter === 0) {
      expect(next.continue.kind === 'ask' && next.continue.actions.some((a) => a.type === 'resources/arrange-done')).toBe(true)
    }
  })
})

describe('the gated draw', () => {
  const BUILT: readonly FateId[] = ['pathfinder', 'hegemon', 'planet-breaker', 'pirate', 'blight-speaker', 'pacifist', 'peacekeeper', 'warden']

  it('deals only built fates once there are enough for the table, and a player may keep only a built fate', () => {
    expect(FATE_SETS.B.filter((fate) => isBuilt(fate, 2))).toEqual(BUILT)
    // Red completed; the others failed. Five built fates for four players: one card each, and the
    // fifth to the first who failed, in turn order, as a second card to choose from.
    const r = endActOne(afterSetup(4, 5, false).state, { yellow: 2, blue: 3, white: 1 })
    const chosen = SEATS.map((f) => campaignState(r.state).nextFates[f]!)
    expect(new Set(chosen).size).toBe(4)
    for (const fate of chosen) expect(BUILT).toContain(fate)
    // Red's Steward is not built for Act II, so red takes the card drawn and is not asked.
    expect(r.state.log).toContain(`Intermission: red completed their objective and draws a Fate card, and takes it: the Steward is not built for Act II`)
    expect(r.state.log.filter((l) => / failed their objective, returns the \w+ to the box and draws a Fate card$/.test(l))).toHaveLength(2)
    expect(r.state.log.filter((l) => / failed their objective, returns the \w+ to the box and draws two Fate cards$/.test(l))).toHaveLength(1)
    expect(r.state.log.filter((l) => l.endsWith('chose a Fate card'))).toHaveLength(1)
    // Every fate chosen is built, so Act II can be played without the option.
    expect(r.continue.kind === 'ask' && r.continue.actions[0]!.type).toBe('campaign/act-setup')
  })

  it('deals the whole set to four when too few are built, and the game ends after Act I', () => {
    // Three built for a table of four: the Pathfinder, the Pirate and the Blight Speaker.
    const r = withThreeBuilt(() => endActOne(afterSetup(4, 5, false).state, { yellow: 2 }))
    expect(r.continue.kind).toBe('gameOver')
    const dealt = SEATS.flatMap((f) => campaignState(r.state).nextFates[f] ?? [])
    const three: readonly FateId[] = ['pathfinder', 'pirate', 'blight-speaker']
    expect(dealt.some((fate) => !three.includes(fate) && FATE_SETS.B.includes(fate as (typeof FATE_SETS.B)[number]))).toBe(true)
  })
})

describe('a game played through Act II under the development option', () => {
  it('plays three chapters of each act, turns over between them, and ends on Act II with the "C" fates chosen by name', () => {
    const options = campaignOptions({ factions: SEATS, seed: 11, fates: fatesForSeats(SEATS), dev: DEV })
    let r = startGame(options, registry)
    const chapters: { act: number; chapter: number; markers: string[] }[] = []
    let between: GameState | undefined
    let begun: GameState | undefined
    let begunAt = 0

    for (let i = 0; i < 30000 && r.continue.kind === 'ask'; i++) {
      const before = r
      const ask = r.continue
      r = applyExternal(r, player(r.state, ask, 11, i), registry)
      if (r.state.chapter !== before.state.chapter && r.state.chapter > 0) {
        chapters.push({ act: r.state.act, chapter: r.state.chapter, markers: marks(r.state.ambitionable) })
      }
      if (r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type === 'campaign/act-setup')) between = r.state
      if (before.state.act === 1 && r.state.act === 2) {
        begun = r.state
        begunAt = r.state.log.length
      }
    }

    expect(r.continue.kind).toBe('gameOver')
    expect(chapters).toEqual([
      { act: 1, chapter: 1, markers: ['2/0', '3/2', '5/3'] },
      { act: 1, chapter: 2, markers: ['3/2', '5/3', '4/2'] },
      { act: 1, chapter: 3, markers: ['5/3', '4/2', '6/3'] },
      { act: 2, chapter: 1, markers: ['3/2', '5/3', '4/2'] },
      { act: 2, chapter: 2, markers: ['5/3', '4/2', '6/3'] },
      { act: 2, chapter: 3, markers: ['4/2', '6/3', '9/4'] },
    ])

    // Between the acts: the Power halved, the initiative to the act's leader, and the Power carried.
    expect(between).toBeDefined()
    const actPower = campaignState(between!).actPower
    for (const f of SEATS) {
      const was = actPower[f] ?? 0
      expect(between!.power[f], f).toBe(was > 1 ? was - Math.floor(was / 2) : was)
    }
    const most = Math.max(...SEATS.map((f) => actPower[f] ?? 0))
    const leader = between!.initiativeOrder.find((f) => (actPower[f] ?? 0) === most)
    expect(between!.initiativeOrder[0]).toBe(leader)
    expect(begun!.power).toEqual(between!.power)

    // Act II's end. A fate played inert resolved no card and lost no Power, and its player drew two.
    // This table dealt one fate that is built, the Pirate, which resolved its own card.
    if (r.continue.kind !== 'gameOver') return
    expect(r.state.act).toBe(2)
    expect(r.continue.reason).toMatch(/^Act II ended after 3 chapters; \w+ leads with -?\d+ power\. The campaign preview stops here$/)
    const played = campaignState(begun!).fates
    // Built under the game's rules: it records none, so it plays under the oldest (`startGame`).
    const built = SEATS.filter((f) => isBuilt(played[f]!, 2, begun!.rulesVersion))
    expect(built.map((f) => played[f])).toEqual(['pirate'])
    for (const f of SEATS) {
      const resolution = resolutionOf(r.state, f, 2)
      if (built.includes(f)) expect(resolution, f).toMatchObject({ act: 2, fate: played[f], applied: false })
      else expect(resolution, f).toBeUndefined()
      expect(FATE_SETS.C).toContain(campaignState(r.state).nextFates[f])
    }
    expect(r.state.log.filter((l) => /was not built for Act II, so \w+ had no objective and counts as failing it, returns the [\w ]+ to the box and draws two Fate cards$/.test(l))).toHaveLength(SEATS.length - built.length)
    const lost = r.state.log.slice(begunAt).filter((l) => / and lost -?\d+ Power$/.test(l))
    expect(lost.every((l) => built.some((f) => new RegExp(`^${f}, the (Pathfinder|Pirate|Blight Speaker|Hegemon|Planet Breaker), failed their objective by `).test(l)))).toBe(true)
    for (const f of SEATS) {
      const was = campaignState(r.state).actPower[f] ?? 0
      expect(r.state.power[f], f).toBe(was > 1 ? was - Math.floor(was / 2) : was)
    }
  })
})

describe("Act III, to the campaign's end", () => {
  /** A whole game of random play, its chapters as they begin and its last stop between two acts. */
  function played(players: number, seed: number, rulesVersion: number) {
    const seats = SEATS.slice(0, players)
    let r = startGame({ ...campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats), dev: DEV }), rulesVersion }, registry)
    const chapters: string[] = []
    let between: GameState | undefined
    let begun: GameState | undefined
    for (let i = 0; i < 40000 && r.continue.kind === 'ask'; i++) {
      const before = r.state
      if (r.continue.actions.some((a) => a.type === 'campaign/act-setup')) between = r.state
      r = applyExternal(r, player(r.state, r.continue, seed, i), registry)
      if (r.state.act !== before.act && r.state.act > 1) begun = r.state
      if (r.state.chapter !== before.chapter && r.state.chapter > 0) {
        chapters.push(`${r.state.act}.${r.state.chapter} ${marks(r.state.ambitionable).join(' ')}`)
      }
    }
    return { r, chapters, between: between!, begun: begun! }
  }

  // A game at each table that nobody wins by their final objective.
  for (const [players, seed] of [
    [2, 11],
    [3, 12],
    [4, 11],
  ] as const) {
    it(`plays four chapters after Act II to a winner on Power, at a table of ${players}`, () => {
      const { r, chapters, between, begun } = played(players, seed, RULES_VERSION)
      expect(chapters.slice(6)).toEqual([
        // From the second chapter on the three highest markers are out, whatever their order.
        '3.1 5/3 4/2 6/3',
        '3.2 4/2 6/3 9/4',
        '3.3 6/3 9/4 4/2',
        '3.4 9/4 4/2 6/3',
      ])
      // Act II's result is its own: the Power halved is what Act III begins with, and builds on.
      expect(between.act).toBe(2)
      expect(begun.act).toBe(3)
      expect(begun.power).toEqual(between.power)
      expect(campaignState(begun).fates).toEqual(campaignState(between).nextFates)
      expect(campaignState(begun).actPower).toEqual({})

      if (r.continue.kind !== 'gameOver') throw new Error('the campaign did not end')
      const seats = r.state.factions
      const most = Math.max(...seats.map((f) => r.state.power[f] ?? 0))
      const winner = r.continue.winners[0]!
      expect(r.state.power[winner]).toBe(most)
      expect(r.continue.reason).toContain(`Act III ended after 4 chapters; ${winner} wins the campaign with ${most} power`)
      expect(campaignState(r.state).nextFates).toEqual({})
    })
  }

  it('is not reached by a game begun before its rules version, the development option or not', () => {
    const { r, chapters } = played(3, 11, ACT_THREE_FROM - 1)
    expect(chapters).toHaveLength(6)
    expect(r.state.act).toBe(2)
    expect(r.continue.kind === 'gameOver' && r.continue.reason).toMatch(/\. The campaign preview stops here$/)
  })

  it('is played only when every fate chosen is built for it, unless the option deals the rest', () => {
    const { between } = played(3, 11, RULES_VERSION)
    expect(nextActPlayable(between)).toBe(true)
    expect(nextActPlayable({ ...between, rulesVersion: ACT_THREE_FROM - 1 })).toBe(false)
    expect([lastAct(between), lastAct({ rulesVersion: ACT_THREE_FROM - 1 })]).toEqual([3, 2])
    // Without the option, one fate that is not built ends the game after Act II: a fate kept from it.
    // Every fate is built now, so that is a game begun before the last of them, the Pirate, was.
    const undealt = withCampaignState(between, { dealUnbuiltFates: false })
    const { nextFates } = campaignState(undealt)
    const built = { ...nextFates, red: 'overlord', yellow: 'survivalist', blue: 'judge' } as const
    expect(nextActPlayable(withCampaignState(undealt, { nextFates: built }))).toBe(true)
    const pirates = withCampaignState(undealt, { nextFates: { ...built, blue: 'pirate' } })
    expect([nextActPlayable(pirates), nextActPlayable({ ...pirates, rulesVersion: 59 })]).toEqual([true, false])
  })
})
