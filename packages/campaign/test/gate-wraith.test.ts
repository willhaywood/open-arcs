/**
 * The Gate Wraith in Act III (docs/30 section 6.6, PR C7; `gate-wraith.ts`, `passages.ts` and
 * `passage-storms.ts`): the setup, a gate broken by a Catapult, the ways in and out of the Twisted
 * Passage and the event die, the harm it forbids, pieces placed on a broken gate, The Dead Live,
 * Passage Storms and the objective.
 */

import {
  BLIGHT_SOCIETY,
  CATAPULT_OVERDRIVE,
  CLAIMS_OF_NOBILITY,
  CourtPile,
  EMPATHS_VISION,
  Location,
  PASSAGE_STORMS,
  ResourceSlot,
  SPRINTER_DRIVES,
  TWISTED_PASSAGE,
  UNHANDLED,
  advance,
  applyExternal,
  battleTargetsAt,
  connectedSystems,
  contentsOf,
  courtSlots,
  destroyedHome,
  isResourceToken,
  mayBattle,
  locationOf,
  move,
  moveDestinations,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  rng,
  slotsOf,
  startGame,
  system,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BREAKING_GATES,
  BoardSlot,
  DEAD_LIVE,
  FATE,
  FATE_ACTS,
  GATE_WRAITH_OBJECTIVE,
  PASSAGES_LAW,
  THE_DEAD_LIVE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  controls,
  deadReturn,
  exits,
  fatesForSeats,
  flagshipSystem,
  gainFlagship,
  golemToken,
  isBuilt,
  objectiveOf,
  passagesOnMap,
  stormsAt,
  withCampaignState,
} from '../src/index.js'
import type { StartingPieces } from '../src/index.js'
import { empireFalls } from '../src/steward-cards.js'
import type { PlanetSymbol } from '../src/state.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const terminal: RuleModule = {
  id: 'test-terminal',
  perform: (state, action) =>
    action.type === 'test/stop'
      ? { state, continue: { kind: 'ask', faction: 'red', actions: [{ ...STOP, label: 'Stop' }] } }
      : { state, continue: UNHANDLED },
}
const registry = campaignRegistry().register(terminal)

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const offered = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)
const step = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

type Piece = 'Ship' | 'City' | 'Starport' | 'Blight' | 'Agent' | 'Flagship'
const pieces = (state: GameState, at: string, color: ColorId, piece: Piece): string[] =>
  !state.figures.contents.has(at)
    ? []
    : contentsOf(state.figures, at).filter((id) => {
        const f = parseFigureId(id)
        return f.color === color && f.piece === piece
      })
const inSystem = (state: GameState, s: SystemId, color: ColorId, piece: Piece = 'Ship'): number =>
  pieces(state, Location.system(s), color, piece).length
const inCenter = (state: GameState, color: ColorId, piece: Piece = 'Ship'): number => inSystem(state, TWISTED_PASSAGE, color, piece)

/**
 * Act III with red the Gate Wraith, before its setup: every piece in supply, and everyone an
 * Outlaw.
 */
function table(players = 4): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })), registry)
  while (offered(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act: 3,
    chapter: 1,
    declared: [],
    power: Object.fromEntries(seats.map((f) => [f, 0])),
    lores: Object.fromEntries(seats.map((f) => [f, []])),
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'gate-wraith' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

/** `n` pieces of a color moved from its supply, damaged if asked. */
function sent(state: GameState, at: string, color: ColorId, piece: Piece, n = 1, damaged = false): GameState {
  const ids = pieces(state, Location.reserve(color), color, piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, at)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const put = (state: GameState, s: SystemId, color: ColorId, piece: Piece = 'Ship', n = 1, damaged = false): GameState =>
  sent(state, Location.system(s), color, piece, n, damaged)

/** A player's Flagship, with its board, in a system. */
function flagship(state: GameState, who: FactionId, s: SystemId, start: StartingPieces = {}): GameState {
  let r = gainFlagship(put(state, s, who), who, start, STOP)
  if (r.continue.kind === 'ask') r = answered(r, (a) => a['system'] === s)
  let { figures } = r.state
  for (const id of pieces(r.state, Location.system(s), who, 'Ship')) figures = move(figures, id, Location.reserve(who))
  return { ...r.state, figures: move(figures, `${who}/Flagship/1`, Location.system(s)), log: state.log }
}

const FIRST = '4-Gate'
const setUp = (state: GameState): RuleResult => step2(FATE_ACTS['gate-wraith'][3]!.setUp(state, 'red', STOP))
/** A rule's own result, taken on to the next question. */
function step2(r: RuleResult): RuleResult {
  return r.continue.kind === 'then' ? step(r.state, r.continue.action) : r
}
/**
 * The Gate Wraith set up, with the first Passage on cluster 4's gate and the die showing `exit`.
 */
function broken(state = table(), exit: PlanetSymbol = 'Arrow', gate: SystemId = FIRST): GameState {
  const r = answered(setUp(state), (a) => a['system'] === gate)
  if (!stopped(r)) throw new Error('the setup went on asking')
  return showing(r.state, exit)
}
const showing = (state: GameState, exit: PlanetSymbol): GameState =>
  withCampaignState(state, { passages: { ...campaignState(state).passages!, exit } })
const dieAt = (state: GameState): PlanetSymbol | undefined => campaignState(state).passages?.exit

const going = (state: GameState, faction: FactionId, from: SystemId, to: SystemId, count = 1): RuleResult =>
  step({ ...state, current: faction }, { type: 'action/move-ships', faction, from, to, count, then: STOP })
/** A Catapult by the player's own starport, once it is asked which. */
const catapult = (state: GameState, from: SystemId, to: SystemId, count = 1): RuleResult =>
  answered(going(state, 'red', from, to, count), (a) => String(a['label']).startsWith('Catapult from your'))
const destinations = (r: RuleResult): string[] => [...new Set(actions(r).flatMap((a) => (a['to'] === undefined ? [] : [a['to'] as string])))].sort()

describe('the Gate Wraith is built for Act III', () => {
  it('from rules version 41, with an objective, a lore, an ability, a law and a Court card to read', () => {
    expect(isBuilt('gate-wraith', 3)).toBe(true)
    expect(isBuilt('gate-wraith', 3, 40)).toBe(false)
    expect(isBuilt('gate-wraith', 2)).toBe(false)
    expect(FATE['gate-wraith']).toMatchObject({
      cards: [CATAPULT_OVERDRIVE],
      abilities: [{ id: BREAKING_GATES }],
      laws: [{ id: PASSAGES_LAW }, { id: THE_DEAD_LIVE }],
      toCourt: [{ id: PASSAGE_STORMS }],
    })
    expect(FATE_ACTS['gate-wraith'][3]!.resolve).toBeUndefined()
  })
})

describe("the Gate Wraith's setup", () => {
  it('puts a Passage on any gate, rolls the die, and puts Passage Storms on the Court deck, at any table', () => {
    expect(GATE_WRAITH_OBJECTIVE).toEqual({ 2: 24, 3: 21, 4: 18 })
    for (const players of [2, 3, 4]) {
      const before = table(players)
      const ask = setUp(before)
      expect(actions(ask).map((a) => a['system'])).toEqual(['1-Gate', '2-Gate', '3-Gate', '4-Gate', '5-Gate', '6-Gate'])
      expect(asked(ask)).toBe('red')
      const { state } = answered(ask, (a) => a['system'] === FIRST)
      expect(state.lores['red']).toEqual([CATAPULT_OVERDRIVE])
      expect(state.board.broken).toEqual([FIRST])
      expect(state.board.systems).toContain(TWISTED_PASSAGE)
      expect(state.board.systems).not.toContain(FIRST)
      expect(contentsOf(state.courtCards, CourtPile.deck())[0]).toBe(PASSAGE_STORMS)
      expect(campaignState(state).laws).toEqual(expect.arrayContaining([PASSAGES_LAW, THE_DEAD_LIVE]))
      expect(objectiveOf(state, 'red')).toBe(GATE_WRAITH_OBJECTIVE[players])
      expect(['Arrow', 'Crescent', 'Hex']).toContain(dieAt(state))
      expect(state.rng).not.toEqual(before.rng)
    }
  })

  it("sends the gate's ships and tokens to the center as they were, and its buildings home", () => {
    let state = put(put(table(), FIRST, 'yellow', 'Ship', 2), FIRST, 'yellow', 'Ship', 1, true)
    state = put(put(put(state, FIRST, 'blights', 'Blight', 1, true), FIRST, 'empire', 'Ship'), FIRST, 'yellow', 'City', 1, true)
    const cities = pieces(state, Location.reserve('yellow'), 'yellow', 'City').length
    const after = broken(state)
    expect([inCenter(after, 'yellow'), inCenter(after, 'empire'), inCenter(after, 'blights', 'Blight')]).toEqual([3, 1, 1])
    // The damaged ship and Blight are damaged still, and the city is whole in its supply.
    expect(after.damaged).toHaveLength(2)
    expect(after.damaged.every((id) => locationOf(after.figures, id) === Location.system(TWISTED_PASSAGE))).toBe(true)
    expect(pieces(after, Location.reserve('yellow'), 'yellow', 'City')).toHaveLength(cities + 1)
    for (const f of SEATS) expect(contentsOf(after.figures, Location.trophies(f))).toEqual([])
  })
})

describe('Breaking Gates & Placing Passages', () => {
  const ready = (): GameState => put(put(broken(), '1-Arrow', 'red', 'Starport'), '1-Arrow', 'red', 'Ship', 3)

  it("breaks the gate of the planet's cluster, loses the starport, and stops the ships in the center", () => {
    const state = put(put(ready(), '1-Gate', 'yellow'), '1-Gate', 'yellow', 'City')
    const ask = going(state, 'red', '1-Arrow', '1-Gate', 2)
    expect(labels(ask)).toEqual([
      'Catapult from your starport, lose it, and break 1-Gate',
      'Move to 1-Gate and stop there, breaking nothing',
      'Cancel',
    ])
    const r = catapult(state, '1-Arrow', '1-Gate', 2)
    expect(stopped(r)).toBe(true)
    expect(r.state.board.broken).toEqual([FIRST, '1-Gate'])
    expect([inCenter(r.state, 'red'), inCenter(r.state, 'yellow'), inSystem(r.state, '1-Arrow', 'red')]).toEqual([2, 1, 1])
    expect(inSystem(r.state, '1-Arrow', 'red', 'Starport')).toBe(0)
    expect(pieces(r.state, Location.reserve('yellow'), 'yellow', 'City')).toHaveLength(5)
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([])
    expect(campaignState(r.state).passages?.stopping).toBe(false)
    // Going in rerolls nothing.
    expect(dieAt(r.state)).toBe('Arrow')
    expect(r.state.rng).toEqual(state.rng)
  })

  it('leaves a plain move that stops at the gate a move, and a Catapult out of another cluster', () => {
    const plain = chose(going(ready(), 'red', '1-Arrow', '1-Gate'), 'Move to 1-Gate and stop there, breaking nothing')
    expect(stopped(plain)).toBe(true)
    expect([inSystem(plain.state, '1-Gate', 'red'), inSystem(plain.state, '1-Arrow', 'red', 'Starport')]).toEqual([1, 1])
    expect(plain.state.board.broken).toEqual([FIRST])
    // With no starport there is nothing to Catapult by, and nothing to ask.
    const none = put(broken(), '1-Arrow', 'red')
    expect(stopped(going(none, 'red', '1-Arrow', '1-Gate'))).toBe(true)
    // Nor is a Rival asked, whose Catapult goes on as it always did.
    const rival = put(put(broken(), '1-Arrow', 'yellow', 'Starport'), '1-Arrow', 'yellow')
    const run = going(rival, 'yellow', '1-Arrow', '1-Gate')
    expect(destinations(run)).toEqual(expect.arrayContaining(['1-Crescent', '1-Hex']))
    expect(run.state.board.broken).toEqual([FIRST])
  })

  it('breaks a gate that a Rival controls or that has Blight on it', () => {
    const state = put(put(ready(), '1-Gate', 'yellow', 'Ship', 5), '1-Gate', 'blights', 'Blight')
    const r = catapult(state, '1-Arrow', '1-Gate')
    expect(r.state.board.broken).toEqual([FIRST, '1-Gate'])
    expect([inCenter(r.state, 'yellow'), inCenter(r.state, 'blights', 'Blight')]).toEqual([5, 1])
  })

  it('asks which starport is lost, a Rival one they control by Catapult Overdrive among them', () => {
    let state = put(put(ready(), '1-Arrow', 'yellow', 'Starport', 1, true), '1-Arrow', 'free', 'Starport')
    state = put(state, '1-Arrow', 'red', 'Starport')
    const ask = going(state, 'red', '1-Arrow', '1-Gate')
    // The two of red's are alike, and one choice.
    expect(labels(ask).slice(0, 3).sort()).toEqual([
      'Catapult from the Free starport, lose it, and break 1-Gate',
      "Catapult from yellow's damaged starport, lose it, and break 1-Gate",
      'Catapult from your starport, lose it, and break 1-Gate',
    ])
    const r = chose(ask, "Catapult from yellow's damaged starport, lose it, and break 1-Gate")
    expect(inSystem(r.state, '1-Arrow', 'yellow', 'Starport')).toBe(0)
    expect(inSystem(r.state, '1-Arrow', 'red', 'Starport')).toBe(2)
    expect(r.state.damaged).toEqual([])
    // Not one they do not control, and nobody else's lore opens it.
    const held = put(put(put(broken(), '1-Arrow', 'yellow', 'Starport'), '1-Arrow', 'yellow', 'Ship', 3), '1-Arrow', 'red')
    expect(stopped(going(held, 'red', '1-Arrow', '1-Gate'))).toBe(true)
  })

  it("loses the Slipstream Drive with its Armor, or a starport beside it, and not both", () => {
    const state = put(put(flagship(broken(), 'red', '1-Arrow', { slipstream: 'Starport' }), '1-Arrow', 'red', 'Starport'), '1-Arrow', 'red')
    const drive = state.hooks.preludeExtras!(state, 'red', STOP)!.find((a) => a.type === 'campaign/slipstream')!
    const where = answered(step(state, drive), (a) => a['to'] === '1-Gate')
    const ask = answered(where, (a) => a.type === 'campaign/slipstream-go' && a['flagship'] !== true)
    const byDrive = 'Catapult by the Slipstream Drive, lose it, and break 1-Gate'
    expect(labels(ask)).toEqual([byDrive, 'Catapult from your starport, lose it, and break 1-Gate', 'Cancel'])
    const lost = chose(ask, byDrive)
    expect(lost.state.board.broken).toEqual([FIRST, '1-Gate'])
    expect(inCenter(lost.state, 'red')).toBe(1)
    expect(inSystem(lost.state, '1-Arrow', 'red', 'Starport')).toBe(1)
    const kept = chose(ask, 'Catapult from your starport, lose it, and break 1-Gate')
    expect(inSystem(kept.state, '1-Arrow', 'red', 'Starport')).toBe(0)
    // The Drive is back in the supply in one and still on the board in the other.
    const supply = (s: GameState): number => pieces(s, Location.reserve('red'), 'red', 'Starport').length
    expect(supply(lost.state) - supply(state)).toBe(1)
    expect(supply(kept.state) - supply(state)).toBe(1)
    expect(flagshipSystem(lost.state, 'red')).toBe('1-Arrow')
  })

  it('loses the Armor over the Slipstream Drive with it', () => {
    const bare = put(flagship(broken(), 'red', '1-Arrow', { slipstream: 'Starport' }), '1-Arrow', 'red')
    const state = sent(bare, BoardSlot.armor('red', 'slipstream'), 'red', 'City')
    const drive = state.hooks.preludeExtras!(state, 'red', STOP)!.find((a) => a.type === 'campaign/slipstream')!
    const where = answered(step(state, drive), (a) => a['to'] === '1-Gate')
    const ask = chose(where, 'Catapult your Flagship alone to 1-Gate')
    const supply = (at: GameState, piece: Piece): number => pieces(at, Location.reserve('red'), 'red', piece).length
    let r = chose(ask, 'Catapult by the Slipstream Drive, lose it, and break 1-Gate')
    while (!stopped(r)) r = applyExternal(r, actions(r)[0]!, registry)
    expect([supply(r.state, 'Starport') - supply(state, 'Starport'), supply(r.state, 'City') - supply(state, 'City')]).toEqual([1, 1])
    expect([flagshipSystem(r.state, 'red'), inSystem(r.state, '1-Arrow', 'red')]).toEqual([TWISTED_PASSAGE, 1])
  })

  it('stops ships there that Sprinter Drives may then take out, by the die as it is', () => {
    const swift = { ...ready(), lores: { ...ready().lores, red: [CATAPULT_OVERDRIVE, SPRINTER_DRIVES] } }
    const r = catapult(swift, '1-Arrow', '1-Gate', 2)
    const sprints = actions(r).filter((a) => a.type === 'action/lore-sprint')
    expect(new Set(sprints.map((a) => a['from']))).toEqual(new Set([TWISTED_PASSAGE]))
    expect([...new Set(sprints.map((a) => a['to']))].sort()).toEqual([...exits(r.state)].sort())
    // Out by one of them rerolls the die, and the ship left behind goes by the new one.
    const one = answered(r, (a) => a['label'] === 'Sprint 1 ship on to 2-Arrow')
    expect([inSystem(one.state, '2-Arrow', 'red'), inCenter(one.state, 'red')]).toEqual([1, 1])
    expect(one.state.rng).not.toEqual(r.state.rng)
    const next = actions(one).filter((a) => a.type === 'action/lore-sprint')
    expect([...new Set(next.map((a) => a['to']))].sort()).toEqual([...exits(one.state)].sort())
  })

  describe("by Sprinter Drives' further move from a starport", () => {
    const CATAPULT = 'Catapult from your starport, lose it, and break 1-Gate'
    const PLAIN = 'Move to 1-Gate and stop there, breaking nothing'
    /** Three ships moved out of the gate to the planet with the starport, where the card asks. */
    const arrived = (rulesVersion?: number): RuleResult => {
      const base = put(put(broken(), '1-Arrow', 'red', 'Starport'), '1-Gate', 'red', 'Ship', 3)
      const swift = { ...base, lores: { ...base.lores, red: [CATAPULT_OVERDRIVE, SPRINTER_DRIVES] } }
      return going(rulesVersion === undefined ? swift : { ...swift, rulesVersion }, 'red', '1-Gate', '1-Arrow', 3)
    }
    const from = (r: RuleResult): unknown[] => [...new Set(actions(r).filter((a) => a.type === 'action/lore-sprint').map((a) => a['from']))]

    it('asks what launches it, with no way back from a move already made', () => {
      const ask = chose(arrived(), 'Sprint 3 ships on to 1-Gate — and further')
      expect(labels(ask)).toEqual([CATAPULT, PLAIN])
      const r = chose(ask, CATAPULT)
      expect(stopped(r)).toBe(true)
      expect(r.state.board.broken).toEqual([FIRST, '1-Gate'])
      expect([inCenter(r.state, 'red'), inSystem(r.state, '1-Arrow', 'red', 'Starport')]).toEqual([3, 0])
      expect(r.state.loreUsedThisTurn).toContain(SPRINTER_DRIVES)
    })

    it('goes on to the ships still behind, where they stand', () => {
      const ask = chose(arrived(), 'Sprint 1 ship on to 1-Gate — and further')
      const r = chose(ask, CATAPULT)
      expect([inCenter(r.state, 'red'), inSystem(r.state, '1-Arrow', 'red')]).toEqual([1, 2])
      expect(from(r)).toEqual(['1-Arrow'])
      // The starport is gone, and the gate, so theirs is a plain move by the Passage.
      const more = answered(r, (a) => a['label'] === 'Sprint 2 ships on to 7-Gate')
      expect([inCenter(more.state, 'red'), stopped(more)]).toEqual([3, true])
      // Stopping there instead breaks nothing, and the two behind may yet break it.
      const plain = chose(ask, PLAIN)
      expect([inSystem(plain.state, '1-Gate', 'red'), plain.state.board.broken]).toEqual([1, [FIRST]])
      expect(from(plain)).toEqual(['1-Arrow'])
      expect(labels(chose(plain, 'Sprint 2 ships on to 1-Gate — and further'))).toEqual([CATAPULT, PLAIN])
    })

    it('was a plain move in an older game', () => {
      const r = chose(arrived(62), 'Sprint 3 ships on to 1-Gate')
      expect(stopped(r)).toBe(true)
      expect([inSystem(r.state, '1-Gate', 'red'), r.state.board.broken]).toEqual([3, [FIRST]])
    })
  })

  it('is no Catapult for ships that bring Blight, which move into the gate and break nothing', () => {
    const tended = { ...put(ready(), '1-Arrow', 'blights', 'Blight'), damaged: [], lores: { red: [CATAPULT_OVERDRIVE, BLIGHT_SOCIETY] } }
    const asks = going(tended, 'red', '1-Arrow', '1-Gate')
    expect(labels(asks)).toEqual(['Bring 1 fresh Blight', 'Leave the Blight'])
    const brought = chose(asks, 'Bring 1 fresh Blight')
    expect(stopped(brought)).toBe(true)
    expect([brought.state.board.broken, inSystem(brought.state, '1-Gate', 'blights', 'Blight')]).toEqual([[FIRST], 1])
    // Left where it is, the ships are asked how they go.
    const left = answered(chose(asks, 'Leave the Blight'), (a) => String(a['label']).startsWith('Catapult from your'))
    expect(left.state.board.broken).toEqual([FIRST, '1-Gate'])
    expect([inCenter(left.state, 'red'), inSystem(left.state, '1-Arrow', 'blights', 'Blight')]).toEqual([1, 1])
  })

  it('costs a Seeker Golem no building, and has no move to make of it', () => {
    const SEEKER = golemToken('seeker')
    let state = put(broken(), '1-Arrow', 'red', 'Ship', 2)
    const slot = slotsOf(state, 'red')[0]!
    state = withCampaignState({ ...state, resources: place(state.resources, [SEEKER], slot) }, { awakeGolems: [SEEKER] })
    // It goes to a rival, who finds room for it, before it seeks.
    const given = answered(step(state, { type: 'campaign/golem-spend', faction: 'red', golem: SEEKER, then: STOP }), (a) => a['to'] === 'blue')
    const legs = answered(given, (a) => a.type === 'campaign/golem-seek' && a['from'] === '1-Arrow' && a['to'] === '1-Gate')
    const ask = answered(chose(legs, 'Done'), (a) => a.type === 'action/move-more-go' && a['count'] === 2)
    expect(labels(ask)).toEqual(['Catapult into 1-Gate and break it', 'Stop here'])
    let r = chose(ask, 'Catapult into 1-Gate and break it')
    while (!stopped(r)) r = applyExternal(r, actions(r)[0]!, registry)
    expect(r.state.board.broken).toEqual([FIRST, '1-Gate'])
    expect(inCenter(r.state, 'red')).toBe(2)
  })

  it('breaks the last gates too, one after another, with six Passages in all', () => {
    let state = broken()
    for (const n of [1, 2, 3, 5, 6]) {
      state = put(put(state, `${n}-Arrow`, 'red', 'Starport'), `${n}-Arrow`, 'red')
      state = catapult(state, `${n}-Arrow`, `${n}-Gate`).state
    }
    expect(passagesOnMap(state)).toBe(6)
    expect(state.board.systems.filter((s) => system(s).isGate)).toEqual([TWISTED_PASSAGE])
    expect(inCenter(state, 'red')).toBe(5)
    // Every planet is beside a Passage, and nothing is left to break.
    for (const s of state.board.systems) if (s !== TWISTED_PASSAGE) expect(moveDestinations(state, 'red', s), s).toContain(TWISTED_PASSAGE)
  })
})

describe('Passages & The Twisted Passage', () => {
  it('lets a move in from beside a Passage, and out to the planets on the die in any cluster', () => {
    const state = broken(table(), 'Hex')
    for (const beside of ['4-Arrow', '4-Crescent', '4-Hex', '3-Gate', '5-Gate']) {
      expect(moveDestinations(state, 'yellow', beside), beside).toContain(TWISTED_PASSAGE)
      expect(moveDestinations(state, 'yellow', beside), beside).not.toContain(FIRST)
    }
    expect(moveDestinations(state, 'yellow', '1-Arrow')).not.toContain(TWISTED_PASSAGE)
    expect([...moveDestinations(state, 'yellow', TWISTED_PASSAGE)].sort()).toEqual(['1-Hex', '2-Hex', '3-Hex', '4-Hex', '5-Hex', '6-Hex'])
    // It is adjacent to nothing, so nothing but a move reads it as beside anything.
    expect(connectedSystems(state.board, TWISTED_PASSAGE)).toEqual([])
  })

  it('rerolls the die after a move out, whoever makes it, and not after a move in', () => {
    const state = put(broken(table(), 'Hex'), TWISTED_PASSAGE, 'yellow', 'Ship', 2)
    const out = going(state, 'yellow', TWISTED_PASSAGE, '2-Hex', 2)
    expect(inSystem(out.state, '2-Hex', 'yellow')).toBe(2)
    expect(out.state.rng).not.toEqual(state.rng)
    expect(said(state, out.state).at(-1)).toBe(
      `The event die was rerolled as a move left the Twisted Passage: it leads to ${dieAt(out.state)} planets now`,
    )
    const home = put(broken(), '4-Arrow', 'yellow')
    const into = going(home, 'yellow', '4-Arrow', TWISTED_PASSAGE)
    expect(inCenter(into.state, 'yellow')).toBe(1)
    expect(into.state.rng).toEqual(home.rng)
  })

  describe("the die a move out rolls, and Empath's Vision", () => {
    /** Two of yellow's ships in the center, with the card and Empath declared. */
    const seeing = (seed = 1, rulesVersion?: number): GameState => {
      const state = put(broken(table(), 'Hex'), TWISTED_PASSAGE, 'yellow', 'Ship', 2)
      return {
        ...state,
        ...(rulesVersion === undefined ? {} : { rulesVersion }),
        rng: rng(seed),
        lores: { ...state.lores, yellow: [EMPATHS_VISION] },
        declared: [{ ambition: 'Empath', marker: { high: 5, low: 3 }, by: 'blue' }] as unknown as GameState['declared'],
      }
    }
    const out = (state: GameState, count = 2): RuleResult => going(state, 'yellow', TWISTED_PASSAGE, '2-Hex', count)
    const AGAIN = "Empath's Vision: roll the event die again"

    it('is rolled again once, if the mover chooses', () => {
      const showed = new Set<string>()
      for (let seed = 1; seed <= 12; seed++) {
        const state = seeing(seed)
        const ask = out(state)
        const first = dieAt(ask.state)
        expect([asked(ask), labels(ask)]).toEqual(['yellow', [AGAIN, `Keep ${first}`]])
        const kept = chose(ask, `Keep ${first}`)
        expect([stopped(kept), dieAt(kept.state)]).toEqual([true, first])
        expect(kept.state.rng).toEqual(ask.state.rng)
        const rolled = chose(ask, AGAIN)
        expect(stopped(rolled)).toBe(true)
        expect(rolled.state.rng).not.toEqual(ask.state.rng)
        expect(said(ask.state, rolled.state)).toEqual([
          `yellow rolled the event die again (Empath's Vision): the Twisted Passage leads to ${dieAt(rolled.state)} planets now`,
        ])
        showed.add(`${first} ${dieAt(rolled.state)}`)
      }
      expect(showed.size).toBeGreaterThan(3)
    })

    it('is asked of nobody without the card in play, nor in an older game', () => {
      expect(stopped(out({ ...seeing(), declared: [] }))).toBe(true)
      const rival = seeing()
      expect(stopped(out({ ...rival, lores: { blue: [EMPATHS_VISION] } }))).toBe(true)
      expect(stopped(out(seeing(1, 62)))).toBe(true)
      // Nor of a move in, which rolls nothing.
      const home = put(seeing(), '4-Arrow', 'yellow')
      expect(stopped(going(home, 'yellow', '4-Arrow', TWISTED_PASSAGE))).toBe(true)
    })

    it('comes before Sprinter Drives, and again as the ship left behind goes', () => {
      const state = put(seeing(), '4-Arrow', 'yellow', 'Ship', 2)
      const swift = { ...state, lores: { yellow: [EMPATHS_VISION, SPRINTER_DRIVES] } }
      // Into the center, and one of the two on out of it by the card.
      const into = going(swift, 'yellow', '4-Arrow', TWISTED_PASSAGE, 2)
      const one = chose(into, 'Sprint 1 ship on to 3-Hex')
      expect(labels(one)[0]).toBe(AGAIN)
      const r = chose(one, AGAIN)
      const sprints = actions(r).filter((a) => a.type === 'action/lore-sprint')
      expect([...new Set(sprints.map((a) => a['to']))].sort()).toEqual([...exits(r.state)].sort())
      const last = answered(r, (a) => a.type === 'action/lore-sprint')
      expect(labels(last)[0]).toBe(AGAIN)
      expect(stopped(chose(last, AGAIN))).toBe(true)
    })
  })

  it('is a gate: a Catapult into it goes on to the exits, unless a Rival or Blight ends it there', () => {
    const base = put(put(broken(table(), 'Crescent'), '4-Arrow', 'yellow', 'Starport'), '4-Arrow', 'yellow')
    const on = going(base, 'yellow', '4-Arrow', TWISTED_PASSAGE)
    expect(destinations(on)).toEqual(['1-Crescent', '2-Crescent', '3-Crescent', '4-Crescent', '5-Crescent', '6-Crescent'])
    for (const held of [put(base, TWISTED_PASSAGE, 'blue', 'Ship', 3), put(base, TWISTED_PASSAGE, 'blights', 'Blight')]) {
      expect(stopped(going(held, 'yellow', '4-Arrow', TWISTED_PASSAGE))).toBe(true)
    }
    // Catapult Overdrive ignores both.
    const theirs = put(put(broken(table(), 'Crescent'), '4-Arrow', 'red', 'Starport'), '4-Arrow', 'red')
    const both = put(put(theirs, TWISTED_PASSAGE, 'blue', 'Ship', 3), TWISTED_PASSAGE, 'blights', 'Blight')
    const run = going(both, 'red', '4-Arrow', TWISTED_PASSAGE)
    expect(destinations(run)).toHaveLength(6)
    const landed = answered(run, (a) => a['to'] === '6-Crescent')
    expect(inSystem(landed.state, '6-Crescent', 'red')).toBe(1)
    expect(landed.state.rng).not.toEqual(both.rng)
  })

  it('goes by the event dice when an event rolls them', () => {
    const state = broken()
    const { state: rolled } = step(state, { type: 'campaign/event-roll', faction: 'yellow', then: STOP })
    expect(dieAt(rolled)).toBe(campaignState(rolled).lastEvent?.symbol)
    expect(new Set(exits(rolled).map((s) => system(s).symbol))).toEqual(new Set([dieAt(rolled)]))
  })

  it('lets nobody harm a Rival there, and lets them harm the Blight and the Empire', () => {
    const state = put(put(broken(), TWISTED_PASSAGE, 'red', 'Ship', 2), TWISTED_PASSAGE, 'yellow')
    expect(battleTargetsAt(state, TWISTED_PASSAGE, 'red')).toEqual([])
    expect(mayBattle(state, 'red', TWISTED_PASSAGE, 'yellow')).toBe(false)
    const more = put(put(state, TWISTED_PASSAGE, 'blights', 'Blight'), TWISTED_PASSAGE, 'empire')
    expect([...battleTargetsAt(more, TWISTED_PASSAGE, 'red')].sort()).toEqual(['blights', 'empire'])
    expect([...battleTargetsAt(put(put(state, '1-Arrow', 'red'), '1-Arrow', 'yellow'), '1-Arrow', 'red')]).toEqual(['yellow'])
  })
})

describe('a piece placed where a gate was broken', () => {
  it('goes to the center: Seed, and a Mass Uprising of its cluster', () => {
    const base = broken()
    const seeded = step(base, { type: 'campaign/seed-place', faction: 'red', system: TWISTED_PASSAGE, cluster: 4, then: STOP })
    expect(inCenter(seeded.state, 'blights', 'Blight')).toBe(1)

    let r = step(base, { type: 'vox/uprising', faction: 'yellow', cluster: 4, left: 4, card: 'bc26', then: STOP })
    while (!stopped(r)) r = answered(r, (a) => a.type === 'vox/uprising-place')
    expect([inCenter(r.state, 'yellow'), ...['4-Arrow', '4-Crescent', '4-Hex'].map((s) => inSystem(r.state, s, 'yellow'))]).toEqual([1, 1, 1, 1])
  })
})

describe('The Dead Live', () => {
  it('holds the ships a Crisis destroys, Imperial ones too, and gives them back fresh with those in Trophies', () => {
    let state = put(put(put(broken(), '2-Arrow', 'yellow', 'Ship', 1, true), '2-Arrow', 'empire', 'Ship', 1, true), '2-Arrow', 'blights', 'Blight')
    const imperial = pieces(state, Location.reserve('empire'), 'empire', 'Ship').length
    state = withCampaignState(state, {
      lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 2, symbol: 'Arrow' },
    })
    const { state: hit } = step(state, { type: 'campaign/blight-crisis', systems: ['2-Arrow'], at: 1, of: 1, then: STOP })
    expect(contentsOf(hit.figures, DEAD_LIVE)).toHaveLength(2)
    expect(pieces(hit, Location.reserve('empire'), 'empire', 'Ship')).toHaveLength(imperial)
    // In anyone's Trophies too. A building there stays.
    let held = sent(sent(hit, Location.trophies('red'), 'blue', 'Ship', 2), Location.trophies('white'), 'red', 'Ship')
    held = sent(sent(held, Location.trophies('red'), 'empire', 'Ship'), Location.trophies('red'), 'blue', 'City')
    const back = deadReturn(held)
    expect([inCenter(back, 'yellow'), inCenter(back, 'blue'), inCenter(back, 'red'), inCenter(back, 'empire')]).toEqual([1, 2, 1, 2])
    expect(contentsOf(back.figures, Location.trophies('red'))).toHaveLength(1)
    expect(back.damaged.filter((id) => locationOf(back.figures, id) === Location.system(TWISTED_PASSAGE))).toEqual([])
    expect(said(held, back)).toEqual([
      "The Dead Live: back fresh in the Twisted Passage, 1 ship of red's, 1 ship of yellow's, 2 ships of blue's, 2 Imperial ships",
    ])
  })

  it("holds the Imperial ships Empire Falls destroys, and back in the center they are the Empire's hold on it", () => {
    let state = put(put(broken(), '2-Arrow', 'empire', 'Ship', 1, true), TWISTED_PASSAGE, 'red')
    expect(controls(state, 'red', TWISTED_PASSAGE)).toBe(true)
    state = withCampaignState(state, {
      lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 2, symbol: 'Arrow' },
    })
    const { state: fallen } = empireFalls(state)
    expect(pieces(fallen, DEAD_LIVE, 'empire', 'Ship')).toHaveLength(1)
    const back = deadReturn(fallen)
    expect(inCenter(back, 'empire')).toBe(1)
    expect(controls(back, 'red', TWISTED_PASSAGE)).toBe(false)
  })

  it('sends an Imperial ship to its supply in a game begun under the rules before', () => {
    const old = { ...broken(), rulesVersion: 41 }
    const [ship] = pieces(old, Location.reserve('empire'), 'empire', 'Ship')
    expect(destroyedHome(old, ship!)).toBe(Location.reserve('empire'))
    expect(destroyedHome({ ...old, rulesVersion: 42 }, ship!)).toBe(DEAD_LIVE)
    const trophy = sent(old, Location.trophies('red'), 'empire', 'Ship')
    expect(deadReturn(trophy)).toBe(trophy)
  })

  it('gives them back once the ambitions are scored, after the Trophies were counted', () => {
    const state = sent(broken(), Location.trophies('red'), 'blue', 'Ship', 2)
    const scoring: GameState = { ...state, declared: [{ ambition: 'Warlord', marker: { high: 5, low: 3 }, round: 1 }] }
    const { state: scored } = step(scoring, { type: 'ambition/score' })
    expect(scored.power['red']).toBe(5)
    expect(inCenter(scored, 'blue')).toBe(2)
    // A Passage for the ambition won, and none for a center they do not control.
    expect(objectiveOf(scored, 'red')).toBe(17)
  })
})

describe('the objective', () => {
  it('counts each Passage for each ambition won, and for control of the center before ships return', () => {
    const act = FATE_ACTS['gate-wraith'][3]!
    const one = broken()
    expect(passagesOnMap(one)).toBe(1)
    expect(act.beforeScoring!(one, 'red')).toBeUndefined()
    const two = catapult(put(put(one, '1-Arrow', 'red', 'Starport'), '1-Arrow', 'red'), '1-Arrow', '1-Gate').state
    expect(act.onWin!(two, 'red', { ambition: 'Tyrant', winner: 'red' } as never)?.by).toBe(2)
    expect(act.beforeScoring!(two, 'red')).toEqual({ by: 2, why: 'controlling the Twisted Passage, with 2 Passages on the map' })
    // Level there with a Rival controls nothing.
    expect(act.beforeScoring!(put(two, TWISTED_PASSAGE, 'blue'), 'red')).toBeUndefined()
  })
})

describe('Passage Storms', () => {
  /**
   * The Court laid with `cards` from the first slot of the row, and Passage Storms on top of the
   * deck.
   */
  function rowed(state: GameState, ...cards: readonly string[]): GameState {
    let { courtCards } = state
    courtSlots(state.factions.length).forEach((n, i) => {
      for (const id of [...contentsOf(courtCards, CourtPile.slot(n))]) courtCards = move(courtCards, id, CourtPile.discard())
      const card = cards[i]
      if (card === undefined) return
      courtCards = locationOf(courtCards, card) === undefined ? place(courtCards, [card], CourtPile.slot(n)) : move(courtCards, card, CourtPile.slot(n))
    })
    return { ...state, courtCards }
  }
  const GUILDS = ['bc02', 'bc05', 'bc08', 'bc09']
  const at = (state: GameState, n: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(n))[0]
  /** Drawn to slot 1 by a secure, and attached to the card in slot `host` by whoever is asked. */
  function drawn(host: number, start = rowed(broken(), ...GUILDS)): RuleResult {
    const secured = step(sent(start, Location.court(1), 'red', 'Agent'), { type: 'action/secure', faction: 'red', slot: 1, then: STOP })
    return answered(secured, (a) => a['slot'] === host)
  }

  it('is attached by the player with the initiative as it is drawn, and the slot is refilled', () => {
    const start = { ...rowed(broken(), ...GUILDS), initiativeOrder: ['blue', 'white', 'red', 'yellow'] as FactionId[] }
    const next = contentsOf(start.courtCards, CourtPile.deck())[1]
    const ask = step(sent(start, Location.court(1), 'red', 'Agent'), { type: 'action/secure', faction: 'red', slot: 1, then: STOP })
    expect(asked(ask)).toBe('blue')
    // Any other card in the Court, the Council's among them.
    expect(actions(ask).map((a) => a['slot'])).toEqual([0, 2, 3, 4])
    const r = answered(ask, (a) => a['slot'] === 3)
    expect(stopped(r)).toBe(true)
    expect(stormsAt(r.state)).toEqual({ slot: 3, attached: true })
    expect(at(r.state, 1)).toBe(next)
  })

  it('is attached by whoever has seized the initiative this round, if anyone has', () => {
    const start = { ...rowed(broken(), ...GUILDS), initiativeOrder: ['blue', 'white', 'red', 'yellow'] as FactionId[], seized: 'white' as FactionId }
    const ask = step(sent(start, Location.court(1), 'red', 'Agent'), { type: 'action/secure', faction: 'red', slot: 1, then: STOP })
    expect(asked(ask)).toBe('white')
  })

  it('hits each piece in the center in its Crisis, and goes under the top card of the deck', () => {
    let { state } = drawn(3)
    state = put(put(put(state, TWISTED_PASSAGE, 'yellow', 'Ship', 2), TWISTED_PASSAGE, 'blue', 'Ship', 1, true), TWISTED_PASSAGE, 'empire')
    state = put(put(state, TWISTED_PASSAGE, 'blights', 'Blight'), '1-Arrow', 'yellow')
    state = withCampaignState(state, {
      lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 2, symbol: 'Arrow' },
    })
    let r = step(state, { type: 'campaign/blight-crisis', systems: [], at: 1, of: 0, then: STOP })
    const shown: string[] = []
    while (!stopped(r)) {
      const now = campaignState(r.state).step
      if (now?.kind === 'court') shown.push(now.card)
      r = answered(r, (a) => a.type === 'campaign/event-continue')
    }
    expect(shown).toEqual([PASSAGE_STORMS])
    expect([inCenter(r.state, 'yellow'), inCenter(r.state, 'blue'), inCenter(r.state, 'empire'), inCenter(r.state, 'blights', 'Blight')]).toEqual([2, 0, 1, 1])
    expect(contentsOf(r.state.figures, DEAD_LIVE)).toHaveLength(1)
    // The two of yellow's and the Imperial one. Blight takes two hits to damage, and 1-Arrow is no
    // center.
    expect(r.state.damaged).toHaveLength(3)
    expect(contentsOf(r.state.courtCards, CourtPile.deck())[1]).toBe(PASSAGE_STORMS)
    expect(stormsAt(r.state)).toBeUndefined()
    expect(campaignState(r.state).passages?.stormsAttached).toBe(false)
  })

  it('secured with the card it is on, gives any number of moves to any planets, and stays in the Court', () => {
    let { state } = drawn(3)
    state = put(put(showing(state, 'Hex'), TWISTED_PASSAGE, 'yellow', 'Ship', 2), TWISTED_PASSAGE, 'blue')
    state = { ...sent(sent(state, Location.court(3), 'yellow', 'Agent', 2), Location.court(3), 'blue', 'Agent'), current: 'yellow' }
    const before = state.rng
    let r = step(state, { type: 'action/secure', faction: 'yellow', slot: 3, then: STOP })
    expect(locationOf(r.state.courtCards, GUILDS[2]!)).toBe(CourtPile.secured('yellow'))
    expect(stormsAt(r.state)).toEqual({ slot: 3, attached: false })
    expect(pieces(r.state, Location.captives('yellow'), 'blue', 'Agent')).toHaveLength(1)
    expect(destinations(r)).toHaveLength(18)
    r = answered(answered(r, (a) => a['to'] === '1-Arrow'), (a) => a['count'] === 1)
    r = answered(answered(r, (a) => a['to'] === '6-Crescent'), (a) => a['count'] === 1)
    // With none left to move they are done, and the die has not been rolled.
    expect(stopped(r)).toBe(true)
    expect([inSystem(r.state, '1-Arrow', 'yellow'), inSystem(r.state, '6-Crescent', 'yellow'), inCenter(r.state, 'blue')]).toEqual([1, 1, 1])
    expect(r.state.rng).toEqual(before)
    expect(campaignState(r.state).passages?.storming).toBeUndefined()
    expect(exits(r.state)).toHaveLength(6)
  })

  it('secured out of its own slot, stays there', () => {
    let { state } = drawn(3)
    state = step(sent(state, Location.court(3), 'red', 'Agent'), { type: 'action/secure', faction: 'red', slot: 3, then: STOP }).state
    expect(at(state, 3)).toBe(PASSAGE_STORMS)
    state = put(sent(sent(state, Location.court(3), 'white', 'Agent', 2), Location.court(3), 'red', 'Agent'), TWISTED_PASSAGE, 'white')
    const r = step({ ...state, current: 'white' }, { type: 'action/secure', faction: 'white', slot: 3, then: STOP })
    expect(at(r.state, 3)).toBe(PASSAGE_STORMS)
    expect(pieces(r.state, Location.captives('white'), 'red', 'Agent')).toHaveLength(1)
    const done = chose(r, 'Done moving')
    expect([stopped(done), inCenter(done.state, 'white')]).toEqual([true, 1])
  })

  it('stays attached to the Imperial Council, which stays in its slot', () => {
    const { state } = drawn(0)
    const r = step(sent(state, Location.court(0), 'red', 'Agent'), { type: 'action/secure', faction: 'red', slot: 0, then: STOP })
    expect(stopped(r)).toBe(true)
    expect(stormsAt(r.state)).toEqual({ slot: 0, attached: true })
    expect(campaignState(r.state).council).toBe('decided')
  })

  it('may share a card with another attached one only where every card has one', () => {
    let start = rowed(broken(), ...GUILDS)
    const pile = CourtPile.attached(2)
    const base = start.courtCards.contents.has(pile) ? start.courtCards : register(start.courtCards, pile)
    start = { ...start, courtCards: place(base, [CLAIMS_OF_NOBILITY], pile) }
    const ask = step(sent(start, Location.court(1), 'red', 'Agent'), { type: 'action/secure', faction: 'red', slot: 1, then: STOP })
    expect(actions(ask).map((a) => a['slot'])).toEqual([0, 3, 4])
  })
})
