/**
 * The Steward kept for Act II (Fate 1, `quorum.ts`), PR K2 of docs/29: offered to a player who
 * completed as the Steward; the setup, which adds Imperial Quorum to the Edicts; the objective, by
 * the clusters the Empire controls a system in and by the Imperial Trust; the Quorum's three parts,
 * each with a tie, and under each Policy; Oath of Peace; and the Edicts in order (`edict-order.ts`).
 */

import {
  Continue as C,
  Location,
  OATH_OF_PEACE,
  RULES_VERSION,
  advance,
  applyExternal,
  contentsOf,
  heldTokens,
  move,
  parseFigureId,
  parseResourceToken,
  recordRulesVersion,
  ResourceSlot,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  EVENT_CONTINUE,
  IMPERIAL_QUORUM,
  POLICY_NAME,
  STEWARD_ACT_TWO_OBJECTIVE,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  edictInForce,
  fateInfo,
  fatesForSeats,
  favorsOf,
  isBuilt,
  nextFateOf,
  objectiveOf,
  quorumCount,
  resolutionOf,
  trustTokens,
  withCampaignState,
} from '../src/index.js'
import type { Policy } from '../src/index.js'
import { empireControls } from '../src/control.js'
import { advanceForChapterEnd, advanceForWins } from '../src/fates.js'
import { BoardSlot, flagshipOf, gainFlagship } from '../src/flagship.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { STEWARD_ACT_TWO } from '../src/quorum.js'

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const run = (state: GameState, action: Action): RuleResult =>
  advance({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] }, action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return applyExternal(r, pick, registry)
}

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Steward. */
function afterSetup(players = 3, rulesVersion?: number, others: Parameters<typeof fatesForSeats>[1] = { red: 'partisan' }): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats, { ...others, yellow: 'steward' }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** What a table is set up with, for the Edicts. */
interface Table {
  readonly players?: number
  readonly policy?: Policy
  readonly first?: FactionId
  readonly outlaws?: readonly FactionId[]
  /** Cities and starports on the map, by player. None for a player left out. */
  readonly cities?: Partial<Record<FactionId, number>>
  readonly starports?: Partial<Record<FactionId, number>>
}

const pieceOf = (id: FigureId): string => parseFigureId(id).piece
const colorOf = (id: FigureId): string => parseFigureId(id).color
const planets = (state: GameState): SystemId[] => state.board.systems.filter((s) => !systemInfo(s).isGate)
const gates = (state: GameState): SystemId[] => state.board.systems.filter((s) => systemInfo(s).isGate)

/** `n` of `color`'s `piece`s from its reserve into `s`. */
function adding(state: GameState, s: SystemId, color: string, piece: string, n = 1): GameState {
  const found = contentsOf(state.figures, Location.reserve(color as FactionId)).filter((id) => pieceOf(id) === piece)
  if (found.length < n) throw new Error(`${color} has only ${found.length} ${piece} in reserve`)
  let figures = state.figures
  for (const id of found.slice(0, n)) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}

/** Every token `faction` holds back in the supply, and these resources in its slots. */
function holding(state: GameState, faction: FactionId, resources: readonly Resource[]): GameState {
  let tracker = state.resources
  for (const id of heldTokens(tracker, slotsOf(state, faction))) {
    tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  resources.forEach((r, i) => (tracker = move(tracker, supplyOf(tracker, r).at(-1)!, slotsOf(state, faction)[i]!)))
  return { ...state, resources: tracker }
}

/** These resources, from the supply, in the Imperial Trust. */
function inTrust(state: GameState, ...resources: Resource[]): GameState {
  let tracker = state.resources
  for (const r of resources) tracker = move(tracker, supplyOf(tracker, r).at(-1)!, TRUST)
  return { ...state, resources: tracker }
}

/**
 * Act II, with yellow the Steward kept and set up: the map emptied of all but what is asked for,
 * nobody holding a resource, and every player a Regent but those in `outlaws`.
 */
function table({ players = 3, policy = 'peace', first = 'red', outlaws = [], cities = {}, starports = {} }: Table = {}): GameState {
  let state: GameState = { ...afterSetup(players), act: 2, chapter: 1, current: 'yellow' }
  let figures = state.figures
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(colorOf(id) as FactionId))
  }
  state = { ...state, figures, damaged: [] }
  const spots = planets(state)
  let spot = 0
  for (const f of state.factions) {
    state = holding(state, f, [])
    for (let i = 0; i < (cities[f] ?? 0); i++) state = adding(state, spots[spot++ % spots.length]!, f, 'City')
    for (let i = 0; i < (starports[f] ?? 0); i++) state = adding(state, spots[spot++ % spots.length]!, f, 'Starport')
  }
  state = withCampaignState(state, { objectives: {}, policy, regents: state.factions.filter((f) => !outlaws.includes(f)), firstRegent: first })
  return STEWARD_ACT_TWO.setUp(state, 'yellow', STOP).state
}

/** `faction` with a Flagship in the first system offered, and `start` on its board. */
function withFlagship(state: GameState, faction: FactionId, start: Parameters<typeof gainFlagship>[2]): GameState {
  const ask = gainFlagship(run(state, STOP).state, faction, start, STOP)
  return applyExternal(ask, asked(ask)[0]!, registry).state
}

const edicts = (state: GameState): RuleResult => run(state, { type: 'campaign/edicts', then: STOP })
const policy = (r: RuleResult): Policy => campaignState(r.state).policy
const stepOf = (r: RuleResult) => campaignState(r.state).step
const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')
const withOath = (state: GameState, f: FactionId): GameState => ({
  ...state,
  lores: { ...state.lores, [f]: [...(state.lores[f] ?? []), OATH_OF_PEACE] },
})

/** Press on from the stop the game is at. */
const on = (r: RuleResult): RuleResult => {
  const go = asked(r).find((a) => a.type === EVENT_CONTINUE)
  if (go === undefined) throw new Error(`not at a stop: ${labels(r).join(' | ')}`)
  return applyExternal(r, go, registry)
}

const TAKE: Readonly<Record<Policy, string>> = {
  peace: 'Take the Imperial Action: Celebrate Regency',
  escalation: 'Take the Imperial Action: Requisition Ships',
  war: 'Take the Imperial Action: Distribute Arms',
}
const PASS = 'Pass on the Imperial Action'

// --- keeping the fate ----------------------------------------------------------------------------

describe('a Steward who completed Act I', () => {
  /** The last chapter's win check, with the Steward's objective complete. */
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }
  const asksYellow = (r: RuleResult): boolean => askedOf(r) === 'yellow' && asked(r)[0]!.type === 'campaign/choose-fate'

  it('is offered the fate to keep, and Act II is set up with it', () => {
    let r = endAct(afterSetup(2))
    while (!asksYellow(r)) r = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('steward')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'steward')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('steward')

    r = applyExternal(r, asked(r)[0]!, registry)
    for (let i = 0; i < 60 && marker(r.state) === undefined; i++) r = applyExternal(r, asked(r)[0]!, registry)
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('steward')
    expect(marker(r.state)).toBe(22)
    expect(edictInForce(r.state, IMPERIAL_QUORUM)).toBe(true)
    expect(r.state.log).toContain('Imperial Quorum joined the Edicts, in place of Govern the Imperial Reach')
  })

  it('is not, in a game recorded before the Steward was built for Act II', () => {
    const r = endAct(afterSetup(2, 23))
    expect(isBuilt('steward', 2, 23)).toBe(false)
    expect(isBuilt('steward', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('steward')
    expect(r.state.log.join('\n')).toContain('the Steward is not built for Act II')
  })
})

describe('the setup', () => {
  it('adds Imperial Quorum to the Edicts and puts the marker on 22, at any count of players, and nothing else', () => {
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      expect(campaignState(before).edicts).toBeUndefined()
      const r = STEWARD_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(marker(r.state)).toBe(STEWARD_ACT_TWO_OBJECTIVE[players])
      expect(marker(r.state)).toBe(22)
      expect(r.continue).toEqual(C.then(STOP))
      const { edicts: added, objectives: _marker, ...rest } = campaignState(r.state)
      const { edicts: _none, objectives: _was, ...was } = campaignState(before)
      expect(added).toEqual([IMPERIAL_QUORUM])
      expect(rest).toEqual(was)
      expect({ ...r.state, ext: before.ext, log: before.log }).toEqual(before)
    }
  })

  it('has its information by act', () => {
    expect(fateInfo('steward', 1).objective).toBe('Consolidate Your Imperial Power')
    expect(fateInfo('steward', 2)).toMatchObject({ objective: 'Expand the Empire', cards: [], edicts: [{ id: IMPERIAL_QUORUM }] })
  })
})

// --- the objective -------------------------------------------------------------------------------

describe("a chapter's end", () => {
  /** Fresh Imperial ships at two systems of one cluster and at another cluster's gate, and a damaged one in a third. */
  function holdings(set: Table = {}): GameState {
    let state = table(set)
    const inCluster = (n: number): SystemId[] => state.board.systems.filter((s) => systemInfo(s).cluster === n)
    const clusters = [...new Set(state.board.systems.map((s) => systemInfo(s).cluster))]
    const [a, b, c] = clusters as [number, number, number]
    const [a1, a2] = inCluster(a) as [SystemId, SystemId]
    const gate = gates(state).find((s) => systemInfo(s).cluster === b)!
    for (const s of [a1, a2, gate, inCluster(c)[0]!]) state = adding(state, s, 'empire', 'Ship')
    const hurt = contentsOf(state.figures, Location.system(inCluster(c)[0]!)).find((id) => colorOf(id) === 'empire')!
    return { ...state, damaged: [hurt] }
  }

  it('is worth 1 to a First Regent for each cluster with a system the Empire controls, a gate included', () => {
    const state = holdings({ first: 'yellow' })
    expect(state.board.systems.filter((s) => empireControls(state, s))).toHaveLength(3)
    expect(STEWARD_ACT_TWO.onChapterEnd!(state, 'yellow')).toEqual({ by: 2, why: '2 clusters the Empire controls a system in' })
  })

  it('is worth 1 for each resource in the Trust too, said in one line', () => {
    const state = inTrust(holdings({ first: 'yellow' }), 'Relic', 'Psionic', 'Relic')
    const after = advanceForChapterEnd(state)
    expect(marker(after)).toBe(17)
    expect(after.log.at(-1)).toBe(
      'yellow advanced their objective 5 for 2 clusters the Empire controls a system in and 3 resources in the Imperial Trust: 17 to go',
    )
  })

  it("counts a rival First Regent's Trust and no clusters, for a Regent and for an Outlaw alike", () => {
    for (const outlaws of [[], ['yellow']] as const) {
      const state = inTrust(holdings({ first: 'red', outlaws }), 'Fuel')
      expect(STEWARD_ACT_TWO.onChapterEnd!(state, 'yellow')).toEqual({ by: 1, why: '1 resource in the Imperial Trust' })
    }
  })

  it('is worth nothing with neither, as in an Empire with no Regents', () => {
    const state = withCampaignState(holdings(), { regents: [], firstRegent: undefined })
    expect(STEWARD_ACT_TWO.onChapterEnd!(state, 'yellow')).toBeUndefined()
    expect(advanceForChapterEnd(state).log).toEqual(state.log)
  })

  it("pays nothing for Act I's reason, an ambition won as First Regent", () => {
    const won = { ...table({ first: 'yellow' }), ambitionWins: [{ faction: 'yellow' as FactionId, ambition: 'Tycoon' as const, power: 5 }] }
    expect(marker(advanceForWins(won as GameState))).toBe(22)
  })
})

// --- who the Quorum names --------------------------------------------------------------------------

describe('the most built', () => {
  it('is one Regent, and a tie at the top is nobody', () => {
    const state = table({ starports: { red: 1, yellow: 3, blue: 2 }, cities: { red: 2, yellow: 1, blue: 2 } })
    expect(quorumCount(state, 'Starport')).toEqual({
      regents: [
        { faction: 'yellow', built: 3 },
        { faction: 'blue', built: 2 },
        { faction: 'red', built: 1 },
      ],
      most: 'yellow',
    })
    expect(quorumCount(state, 'City').most).toBeUndefined()
  })

  it('compares only Regents', () => {
    const set = { starports: { red: 1, yellow: 3, blue: 2 } }
    expect(quorumCount(table({ ...set, outlaws: ['yellow'] }), 'Starport')).toEqual({
      regents: [
        { faction: 'blue', built: 2 },
        { faction: 'red', built: 1 },
      ],
      most: 'blue',
    })
  })

  it('is nobody where none is built, for a Regent alone in the Empire too', () => {
    const lone = table({ outlaws: ['yellow', 'blue'] })
    expect(quorumCount(lone, 'Starport')).toEqual({ regents: [{ faction: 'red', built: 0 }], most: undefined })
    expect(quorumCount(table({ outlaws: ['yellow', 'blue'], starports: { red: 1 } }), 'Starport').most).toBe('red')
  })

  it('counts a damaged building', () => {
    const state = table({ starports: { red: 1 } })
    const port = state.board.systems.flatMap((s) => contentsOf(state.figures, Location.system(s))).find((id) => pieceOf(id) === 'Starport')!
    expect(quorumCount({ ...state, damaged: [port] }, 'Starport').most).toBe('red')
  })

  it("counts the buildings on a Flagship's board, Upgrades and Armor", () => {
    let state = withFlagship(table({ starports: { red: 2 }, cities: { red: 1 } }), 'blue', { slipstream: 'Starport', hull: 'Starport', defense: 'City' })
    expect(quorumCount(state, 'Starport').regents.slice(0, 2)).toEqual([
      { faction: 'red', built: 2 },
      { faction: 'blue', built: 2 },
    ])
    // A starport more, as Armor, and blue has the most.
    const spare = contentsOf(state.figures, Location.reserve('blue')).find((id) => pieceOf(id) === 'Starport')!
    state = { ...state, figures: move(state.figures, spare, BoardSlot.armor('blue', 'hull')) }
    expect(quorumCount(state, 'Starport').most).toBe('blue')
    expect(quorumCount(state, 'City')).toMatchObject({ most: undefined })
  })
})

// --- the edict -------------------------------------------------------------------------------------

describe('Imperial Quorum', () => {
  it('collects the Demand with no choice, then the Action, then the Policy, each by its own Regent', () => {
    let state = table({ policy: 'peace', first: 'red', starports: { yellow: 2, blue: 1 }, cities: { blue: 3, red: 1 } })
    state = holding(state, 'yellow', ['Relic'])
    let r = edicts(state)

    // The Demand is not a choice: the first thing asked is to go on from it.
    expect(askedOf(r)).toBe('red')
    expect(stepOf(r)).toMatchObject({ kind: 'edict', part: 'demand', firstRegent: 'red', by: 'red', policy: 'peace' })
    expect(r.state.log).toContain(`Edicts: the Imperial Quorum governs the Imperial Reach under ${POLICY_NAME.peace}`)
    expect(r.state.log).toContain('red collected Relic from yellow for the Imperial Trust')
    expect(trustTokens(r.state)).toHaveLength(1)

    r = on(r)
    expect(askedOf(r)).toBe('yellow')
    expect(labels(r)).toEqual([TAKE.peace, PASS])
    r = choose(r, TAKE.peace)
    expect(askedOf(r)).toBe('yellow')
    expect(stepOf(r)).toMatchObject({ kind: 'edict', part: 'action', firstRegent: 'red', by: 'yellow', policy: 'peace' })

    r = on(r)
    expect(askedOf(r)).toBe('blue')
    expect(labels(r)[0]).toBe(`Leave ${POLICY_NAME.peace}`)
    expect(labels(r).slice(1).sort()).toEqual([`Change to ${POLICY_NAME.escalation}`, `Change to ${POLICY_NAME.war}`])
    r = choose(r, `Change to ${POLICY_NAME.war}`)
    expect(policy(r)).toBe('war')
    expect(askedOf(r)).toBe('blue')
    expect(stepOf(r)).toMatchObject({ kind: 'edict', part: 'change', firstRegent: 'red', by: 'blue', policy: 'war' })

    r = on(r)
    expect(stopped(r)).toBe(true)
    expect(stepOf(r)).toBeUndefined()
  })

  it('skips the Action on a tie for starports, and still goes to the Policy', () => {
    let r = on(edicts(table({ starports: { red: 2, blue: 2, yellow: 1 }, cities: { yellow: 1 } })))
    expect(r.state.log).toContain('Imperial Quorum: red and blue are tied for the most starports built, with 2, so the Imperial Action is skipped')
    expect(askedOf(r)).toBe('yellow')
    r = choose(r, `Leave ${POLICY_NAME.peace}`)
    expect(policy(r)).toBe('peace')
    expect(r.state.log).toContain('yellow left the Imperial Policy as it is')
    expect(stopped(r)).toBe(true)
  })

  it('leaves the Policy on a tie for cities', () => {
    let r = on(edicts(table({ starports: { blue: 1 }, cities: { red: 1, blue: 1 } })))
    expect(askedOf(r)).toBe('blue')
    r = choose(r, PASS)
    expect(r.state.log).toContain('blue passed on the Imperial Action')
    expect(r.state.log).toContain('Imperial Quorum: red and blue are tied for the most cities built, with 1, so the Imperial Policy stays as it is')
    expect(stopped(r)).toBe(true)
  })

  it('names nobody for either with none built, a Regent alone in the Empire included', () => {
    const r = on(edicts(table({ outlaws: ['yellow', 'blue'] })))
    expect(stopped(r)).toBe(true)
    expect(r.state.log).toContain('Imperial Quorum: no regent has any starports built, so the Imperial Action is skipped')
    expect(r.state.log).toContain('Imperial Quorum: no regent has any cities built, so the Imperial Policy stays as it is')
  })

  it('does not compare a Regent the Demand made an Outlaw', () => {
    let state = table({ starports: { yellow: 3, blue: 2, red: 1 } })
    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve('yellow'))) {
      if (pieceOf(id) === 'Agent') figures = move(figures, id, Location.captives('blue'))
    }
    state = { ...state, figures }
    const r = on(choose(edicts(state), 'Make yellow an Outlaw'))
    expect(askedOf(r)).toBe('blue')
  })

  it('does nothing with no First Regent', () => {
    const r = edicts(withCampaignState(table({ starports: { red: 1 } }), { regents: [], firstRegent: undefined }))
    expect(stopped(r)).toBe(true)
    expect(r.state.log.at(-1)).toBe('Edicts: the Empire has no First Regent to govern it')
  })

  describe('the Action, taken by a Regent who is not First Regent', () => {
    it('Peace pays every Regent, whoever takes it', () => {
      const state = table({ starports: { blue: 1 }, outlaws: ['yellow'], cities: { red: 4, blue: 4 } })
      const before = on(edicts(state))
      const r = choose(before, TAKE.peace)
      const gained = (f: FactionId): number => (r.state.power[f] ?? 0) - (before.state.power[f] ?? 0)
      expect(gained('red')).toBeGreaterThan(0)
      expect(gained('blue')).toBe(gained('red'))
      expect(gained('yellow')).toBe(0)
    })

    it("Escalation places at the taker's starport, one on their Flagship's board included, and never the First Regent's", () => {
      const state = withFlagship(table({ policy: 'escalation', first: 'red', starports: { red: 1 } }), 'blue', { slipstream: 'Starport', hull: 'Starport' })
      const flagship = state.figures.at.get(flagshipOf(state, 'blue')!)!.slice('system:'.length)
      expect(state.board.systems.some((s) => empireControls(state, s))).toBe(false)
      // The one system there is to choose, so nothing is asked.
      const r = choose(on(edicts(state)), TAKE.escalation)
      expect(r.state.log).toContain(`blue placed 2 Imperial ships in ${flagship}`)
      expect(stepOf(r)).toMatchObject({ part: 'action', by: 'blue', systems: [flagship] })
    })

    it('Escalation asks the taker where, with several systems the Empire controls', () => {
      let state = table({ policy: 'escalation', first: 'red', starports: { yellow: 1 } })
      const [a, b] = gates(state) as [SystemId, SystemId]
      state = adding(adding(state, a, 'empire', 'Ship'), b, 'empire', 'Ship')
      const r = choose(on(edicts(state)), TAKE.escalation)
      expect(askedOf(r)).toBe('yellow')
      expect(asked(r).map((x) => x['system']).sort()).toEqual([a, b].sort())
    })

    it('War asks the taker who goes short of a Weapon', () => {
      let state = table({ policy: 'war', first: 'red', starports: { blue: 1 } })
      // One Weapon left in the supply, and none in the Trust. The rest are in yellow's hands or gone.
      let tracker = state.resources
      const weapons = supplyOf(tracker, 'Weapon')
      for (const id of weapons.slice(1)) tracker = move(tracker, id, ResourceSlot.overflow('yellow'))
      state = { ...state, resources: tracker }
      const r = choose(on(edicts(state)), TAKE.war)
      expect(askedOf(r)).toBe('blue')
      expect(labels(r)).toEqual(['Give the Weapon to red', 'Give the Weapon to yellow', 'Give the Weapon to blue'])
    })
  })

  describe('with Oath of Peace, under War', () => {
    const set: Table = { policy: 'war', first: 'red', starports: { blue: 1 }, cities: { yellow: 1 } }

    it('a First Regent who holds it collects nothing, and the rest goes on', () => {
      let r = edicts(withOath(table(set), 'red'))
      expect(stepOf(r)).toMatchObject({ part: 'demand', by: 'red', lines: [`Oath of Peace: red cannot collect the Imperial Demand of ${POLICY_NAME.war}`] })
      expect(favorsOf(r.state, 'red')).toEqual([])
      r = on(r)
      expect(askedOf(r)).toBe('blue')
      expect(labels(r)).toEqual([TAKE.war, PASS])
    })

    it('the Regent with the most starports who holds it is not asked, and the Demand is collected', () => {
      const r = on(edicts(withOath(table(set), 'blue')))
      expect(favorsOf(r.state, 'red')).toHaveLength(2)
      expect(r.state.log).toContain(`Oath of Peace: blue cannot take the Imperial Action of ${POLICY_NAME.war}`)
      expect(askedOf(r)).toBe('yellow')
    })

    it('the Regent with the most cities who holds it may leave War, and may not change to it', () => {
      const war = choose(on(edicts(withOath(table(set), 'yellow'))), PASS)
      expect(labels(war)).toEqual([`Leave ${POLICY_NAME.war}`, `Change to ${POLICY_NAME.peace}`, `Change to ${POLICY_NAME.escalation}`])
      const peace = choose(on(edicts(withOath(table({ ...set, policy: 'peace' }), 'yellow'))), PASS)
      expect(labels(peace)).toEqual([`Leave ${POLICY_NAME.peace}`, `Change to ${POLICY_NAME.escalation}`])
    })

    it('bars neither the Demand nor the Action of another Policy', () => {
      const state = withOath(withOath(table({ ...set, policy: 'peace' }), 'red'), 'blue')
      const r = on(edicts(state))
      expect(favorsOf(r.state, 'red')).toHaveLength(2)
      expect(askedOf(r)).toBe('blue')
    })
  })
})

describe('the Edicts in order', () => {
  it('without the Quorum Govern the Imperial Reach is asked as it was, and its steps name no other Regent', () => {
    const state = withCampaignState(table({ starports: { yellow: 1 } }), { edicts: undefined })
    let r = edicts(state)
    expect(asked(r).map((a) => a.type)).toEqual(['campaign/policy-enforce', 'campaign/policy-switch', 'campaign/policy-switch'])
    r = applyExternal(r, asked(r)[0]!, registry)
    expect(stepOf(r)).toMatchObject({ part: 'demand', firstRegent: 'red' })
    expect(stepOf(r)).not.toHaveProperty('by')
  })

  it('at two players Guild Envoys Depart is first, and with the Admiral in play Use Imperial Foundries last', () => {
    const at = (state: GameState, start: string): number => state.log.findIndex((line) => line.startsWith(start))
    const two = on(edicts(table({ players: 2 })))
    expect(at(two.state, 'Guild Envoys Depart')).toBeGreaterThan(0)
    expect(at(two.state, 'Guild Envoys Depart')).toBeLessThan(at(two.state, 'Edicts: the Imperial Quorum'))

    const three = table()
    const admiral = withCampaignState(three, { fates: { ...campaignState(three).fates, red: 'admiral' } })
    const r = on(edicts(admiral))
    expect(at(r.state, 'Use Imperial Foundries')).toBeGreaterThan(at(r.state, 'Imperial Quorum: no regent has any cities'))
    expect(at(r.state, 'Guild Envoys Depart')).toBe(-1)
  })
})

describe('the Resolution card', () => {
  it("adds Act III's cards to the Court deck, by the side the objective ended on", () => {
    const effects = (completed: boolean): string[] =>
      STEWARD_ACT_TWO.resolve!(table(), 'yellow', completed).map((e) => `${e.kind} ${'cards' in e ? e.cards.join(' ') : ''}`)
    expect(effects(true)).toEqual(['to-court-deck f01-15 f01-16 f01-17', 'scrap f01-18 f01-19 f01-20 f01-21'])
    expect(effects(false)).toEqual(['scrap f01-15 f01-16 f01-17', 'to-court-deck f01-18 f01-19 f01-20 f01-21'])
  })
})

// --- whole games ---------------------------------------------------------------------------------

describe('whole games with a Steward kept for Act II', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** A player who answers at random, builds often, and mirrors with an Event where they can. */
  function player(actions: readonly Action[], random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const first = (type: string): Action | undefined => actions.find((a) => a.type === type)
    const done = first('resources/arrange-done')
    if (done !== undefined) return done
    const kept = actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'steward')
    if (kept !== undefined) return kept
    const call = first('campaign/summit-call')
    if (call !== undefined) return first('action/skip') ?? call
    const event = first('campaign/mirror')
    if (event !== undefined && random() < 0.7) return event
    const builds = actions.filter((a) => a.type === 'action/take' && a['action'] === 'Build')
    if (builds.length > 0 && random() < 0.5) return any(builds)
    const real = actions.filter((a) => !ESCAPEY.test(a.type) && a.type !== 'turn/prelude-discard')
    return any(real.length > 0 && random() < 0.8 ? real : actions)
  }

  function randomOf(seed: number): () => number {
    let x = Math.imul(seed, 0x9e3779b1) >>> 0
    return () => {
      x = (x + 0x6d2b79f5) >>> 0
      let t = Math.imul(x ^ (x >>> 15), 1 | x)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  /** What each line that moves the marker may be for. */
  const WHY =
    /^yellow advanced their objective (\d+) for (?:(\d+) clusters? the Empire controls a system in)?(?: and )?(?:(\d+) resources? in the Imperial Trust)?: \d+ to go$/

  it.each([
    [2, 1, 30],
    [3, 101, 30],
    [4, 201, 30],
  ])("%i players: the marker moves for Act II's reasons alone, the Quorum names who has the most, and each game replays", (players, first, games) => {
    const seen = { clusters: 0, tribute: 0, taken: 0, passed: 0, changed: 0, left: 0, tied: 0, notFirst: 0 }
    for (let seed = first; seed < first + games; seed++) {
      const seats = SEATS.slice(0, players)
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, { red: 'partisan', yellow: 'steward' }) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') r = applyExternal(r, r.continue.actions[0]!, registry)
      const { objectives } = campaignState(r.state)
      const last = withCampaignState({ ...r.state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
      r = advance(last, { type: 'ambition/check-win' }, registry)
      const from = r

      const answers: Action[] = []
      let lines = r.state.log.length
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const { actions, faction } = r.continue
        if (r.state.act === 2 && marker(r.state) !== undefined) {
          // Govern the Imperial Reach is never asked, and each question goes to the Regent named.
          expect(actions.some((a) => a.type === 'campaign/policy-enforce'), `seed ${seed}`).toBe(false)
          if (actions[0]!.type === 'campaign/imperial-action') {
            expect(quorumCount(r.state, 'Starport').most, `seed ${seed}`).toBe(faction)
            if (campaignState(r.state).firstRegent !== faction) seen.notFirst += 1
          }
          if (actions[0]!.type === 'campaign/policy-leave') expect(quorumCount(r.state, 'City').most, `seed ${seed}`).toBe(faction)
        }
        const act = r.state.act
        const answer = player(actions, random)
        answers.push(answer)
        r = applyExternal(r, answer, registry)
        for (const line of r.state.log.slice(lines)) {
          if (act === 2 && r.state.act === 2 && line.startsWith('yellow advanced their objective ')) {
            const why = WHY.exec(line)
            expect(why, `seed ${seed}: ${line}`).not.toBeNull()
            if (why![2] !== undefined) seen.clusters += 1
            if (why![3] !== undefined) seen.tribute += 1
          }
          if (/ passed on the Imperial Action$/.test(line)) seen.passed += 1
          if (/ left the Imperial Policy as it is$/.test(line)) seen.left += 1
          if (/^Imperial Quorum: .* are tied /.test(line)) seen.tied += 1
        }
        if (answer.type === 'campaign/imperial-action') seen.taken += 1
        if (answer.type === 'campaign/policy-switch') seen.changed += 1
        lines = r.state.log.length
      }
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(resolutionOf(r.state, 'yellow', 2)).toMatchObject({ act: 2, fate: 'steward' })
      // The same answers from the same position give the same game.
      let again = from
      for (const answer of answers) again = applyExternal(again, answer, registry)
      expect(again.state.log).toEqual(r.state.log)
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `${players} players: ${what}`).toBeGreaterThan(0)
  })
})
