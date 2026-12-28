/**
 * The Pathfinder kept for Act III, PR L15 of docs/30 (`pilgrims.ts`): the setup and the two grand
 * ambitions, the Pilgrims' move in the Prelude, and Use the Portal. The cards that turn on the
 * Portal are in `seek-the-portal.test.ts`.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  canBattle,
  contentsOf,
  isResourceToken,
  move,
  moveDestinations,
  parseFigureId,
  parseResourceToken,
  recordRulesVersion,
  rules,
  securedCards,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATE_ACTS,
  GRAND_POWER,
  PILGRIMS_ABILITY,
  PILGRIMS_DELIVERED,
  UNDER_PILGRIMS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  grandAmbitionsNow,
  hasPilgrims,
  isBuilt,
  pilgrimMoves,
  pilgrimsAt,
  pilgrimsDelivered,
  portalToUse,
  resolutionApplies,
  seeksTucked,
  withCampaignState,
} from '../src/index.js'
import { flagshipOf, gainFlagship } from '../src/flagship.js'

/** What chapter 2 pays for one grand ambition, and for both. */
const [ONE, BOTH] = GRAND_POWER[2]!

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
const labels = (r: RuleResult): string[] => actions(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/** Every figure off the map, the Guild cards out of hands, and the resources in the supply. */
function cleared(state: GameState): GameState {
  let { figures, resources, courtCards } = state
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...securedCards(state, f)]) courtCards = move(courtCards, id, CourtPile.discard())
  return { ...state, figures, resources, courtCards, damaged: [] }
}

const PORTAL: SystemId = '5-Hex'
const BESIDE: SystemId = '5-Crescent'

/** Act III with yellow the Pathfinder kept, before the setup, and the Portal at `at`. */
function table(at: SystemId | undefined = PORTAL): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })
  let r: RuleResult = startGame(recordRulesVersion(options), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  const state: GameState = {
    ...cleared(r.state),
    act: 3,
    chapter: 2,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(SEATS.map((f) => [f, 0])),
    initiativeOrder: SEATS,
    current: 'yellow',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { red: 'overlord', yellow: 'pathfinder', blue: 'guardian', white: 'judge' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    laws: [],
    edicts: [],
    portal: { pathfinder: 'yellow', chooser: 'red', planet: at, clues: [], found: at !== undefined },
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.pathfinder[3]!.setUp(state, 'yellow', STOP)

/** The setup, with every Pilgrim then put in the systems named, and the rest out of the way. */
function act(...where: SystemId[]): GameState {
  const { state } = setUp(table())
  const all = state.board.systems.flatMap((s) => pilgrimsAt(state, s))
  let { figures } = state
  all.forEach((id, i) => {
    figures = move(figures, id, where[i] === undefined ? Location.reserve('yellow') : Location.system(where[i]!))
  })
  return { ...state, figures }
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const withFlagship = (state: GameState, s: SystemId): GameState => {
  const ask = gainFlagship(put(state, 'yellow', 'Ship', s), 'yellow', { hull: 'City' }, STOP)
  const here = actions(ask).find((a) => a['system'] === s)
  const next = here === undefined ? ask.state : applyExternal(ask, here, registry).state
  return { ...next, figures: move(next.figures, flagshipOf(next, 'yellow')!, Location.system(s)) }
}
/** `n` of the Pilgrims in the supply put on the objective card. */
const delivered = (state: GameState, n: number): GameState => {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve('yellow')).filter((x) => parseFigureId(x).piece === 'Pilgrim').slice(0, n)) {
    figures = move(figures, id, PILGRIMS_DELIVERED)
  }
  return { ...state, figures }
}
const prelude = (state: GameState): RuleResult => run(state, { type: 'turn/prelude', faction: 'yellow', suit: 'Mobilization', pips: 2 })
const theMove = (state: GameState): RuleResult => run(state, { type: 'action/take', faction: 'yellow', action: 'Move', then: STOP })

describe('the Pathfinder kept for Act III', () => {
  it('is built from version 59, with its card to read, and so is its Act II Resolution card', () => {
    expect([isBuilt('pathfinder', 3), isBuilt('pathfinder', 3, 58)]).toEqual([true, false])
    expect([resolutionApplies('pathfinder', 2), resolutionApplies('pathfinder', 2, 58)]).toEqual([true, false])
    expect(FATE.pathfinder.last?.objective).toBe('See the Pilgrims Delivered')
    expect(FATE.pathfinder.last?.abilities?.map(({ id }) => id)).toEqual([PILGRIMS_ABILITY])
    expect(FATE.pathfinder.last?.toCourt?.map(({ id }) => id)).toEqual(['f09-09', 'f09-10', 'f09-11'])
    expect(FATE.pathfinder.toCourt?.map(({ id }) => id)).toEqual(['f09-05', 'f09-06'])
  })

  it('rolls a symbol, and places a Pilgrim at each of its six planets, the Portal and all', () => {
    const before = table()
    const r = setUp(before)
    expect(r.continue).toEqual(C.then(STOP))
    const symbol = systemInfo(r.state.board.systems.find((s) => pilgrimsAt(r.state, s).length > 0)!).symbol
    const planets = r.state.board.systems.filter((s) => systemInfo(s).symbol === symbol)
    expect(planets).toHaveLength(6)
    for (const s of r.state.board.systems) expect(pilgrimsAt(r.state, s), s).toHaveLength(planets.includes(s) ? 1 : 0)
    expect(campaignState(r.state).objectives).toEqual({})
    expect(said(before, r.state)).toEqual([
      'yellow is the Pathfinder: See the Pilgrims Delivered',
      'yellow gained Pilgrims, with 2 Seek the Portal cards under it and a third on top of the Court deck',
      `The event die shows ${symbol}: yellow placed a Pilgrim at each ${symbol} planet, ${planets.join(', ')}`,
    ])
  })

  it('puts one Seek the Portal on top of the Court deck, and tucks the other two under Pilgrims', () => {
    expect(hasPilgrims(table(), 'yellow')).toBe(false)
    const { state } = setUp(table())
    expect(contentsOf(state.courtCards, CourtPile.deck())[0]).toBe('f09-09')
    expect(contentsOf(state.courtCards, UNDER_PILGRIMS)).toEqual(['f09-10', 'f09-11'])
    expect(SEATS.map((f) => hasPilgrims(state, f))).toEqual([false, true, false, false])
  })

  it('places fewer on a map with fewer clusters', () => {
    const { state } = setUp({ ...table(), board: { ...table().board, systems: table().board.systems.filter((s) => systemInfo(s).cluster < 5) } })
    expect(state.board.systems.reduce((n, s) => n + pilgrimsAt(state, s).length, 0)).toBe(4)
  })
})

describe('the Pilgrims', () => {
  it('are pieces of the Pathfinder: they are present, and add nothing to control', () => {
    const state = act(PORTAL)
    expect(rules(state, 'yellow', PORTAL)).toBe(false)
    // A Rival with one ship there controls the system over any number of them.
    expect(rules(put(state, 'blue', 'Ship', PORTAL), 'blue', PORTAL)).toBe(true)
  })

  it('cannot be harmed: a system with nothing else of the Pathfinder has no battle in it', () => {
    const state = put(act(PORTAL), 'blue', 'Ship', PORTAL, 2)
    expect(canBattle(state, 'blue')).toBe(false)
    expect(canBattle(put(state, 'yellow', 'Ship', PORTAL), 'blue')).toBe(true)
  })

  it('do not go with a fleet that leaves them', () => {
    const state = put(act(PORTAL), 'yellow', 'Ship', PORTAL)
    const pick = actions(theMove(state)).find((a) => a.type === 'action/move-pick' && a['from'] === PORTAL)!
    let r = applyExternal(theMove(state), pick, registry)
    for (let i = 0; i < 6 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(contentsOf(r.state.figures, Location.system(PORTAL)).map((id) => parseFigureId(id).piece)).toEqual(['Pilgrim'])
  })
})

describe("Pilgrims' Prelude", () => {
  const OPEN = 'Pilgrims: move each Pilgrim once'

  it('moves one a step, into a system they control or their Flagship is in', () => {
    const state = put(act(BESIDE), 'yellow', 'Ship', PORTAL)
    expect(moveDestinations(state, 'yellow', BESIDE)).toContain(PORTAL)
    expect(pilgrimMoves(state, 'yellow')).toEqual([{ from: BESIDE, to: PORTAL }])
    // Lost to a Rival, it is no more to be entered, but for the Flagship.
    const lost = put(state, 'blue', 'Ship', PORTAL, 2)
    expect(pilgrimMoves(lost, 'yellow')).toEqual([])
    expect(pilgrimMoves(withFlagship(put(act(BESIDE), 'blue', 'Ship', PORTAL, 6), PORTAL), 'yellow')).toEqual([{ from: BESIDE, to: PORTAL }])
  })

  it('is offered once a turn, and only where a Pilgrim can move', () => {
    expect(labels(prelude(act(BESIDE)))).not.toContain(OPEN)
    const state = put(act(BESIDE), 'yellow', 'Ship', PORTAL)
    const asked = prelude(state)
    expect(labels(asked)).toContain(OPEN)
    const r = chose(asked, OPEN)
    expect(prompt(r)).toBe('Pilgrims: move each one once, into a system you control or with your Flagship')
    expect(labels(r)).toEqual([`Move a Pilgrim ${BESIDE} → ${PORTAL}`, 'Cancel'])
    // Left at once, it is there to be opened again.
    expect(labels(chose(r, 'Cancel'))).toContain(OPEN)
    // The only one moved, it goes back to the Prelude by itself, and is used.
    const moved = chose(r, `Move a Pilgrim ${BESIDE} → ${PORTAL}`)
    expect(pilgrimsAt(moved.state, PORTAL)).toHaveLength(1)
    expect(said(state, moved.state).at(-1)).toBe(`yellow moved a Pilgrim ${BESIDE} → ${PORTAL}`)
    expect(actions(moved).some((a) => a.type === 'campaign/pilgrims' || a.type === 'campaign/pilgrim-move')).toBe(false)
    expect(actions(moved).length).toBeGreaterThan(0)
  })

  it('moves each one once, one that has moved not again, and may stop before the last', () => {
    const gate = systemsBeside(PORTAL).find((s) => systemInfo(s).isGate)!
    let state = act(BESIDE, BESIDE, PORTAL)
    for (const s of [PORTAL, BESIDE, gate]) state = put(state, 'yellow', 'Ship', s)
    const first = chose(chose(prelude(state), OPEN), `Move a Pilgrim ${BESIDE} → ${PORTAL}`)
    // One of the two at the Portal has moved, and the other has not.
    expect(labels(first)).toContain(`Move a Pilgrim ${PORTAL} → ${BESIDE}`)
    const second = chose(first, `Move a Pilgrim ${PORTAL} → ${BESIDE}`)
    expect(labels(second)).not.toContain(`Move a Pilgrim ${PORTAL} → ${BESIDE}`)
    expect(labels(second)).toContain('Done moving Pilgrims')
    const done = chose(second, 'Done moving Pilgrims')
    expect([pilgrimsAt(done.state, PORTAL).length, pilgrimsAt(done.state, BESIDE).length]).toEqual([1, 2])
    expect(labels(done)).not.toContain(OPEN)
  })

  it('refuses a move that is not one of them', () => {
    const state = put(act(BESIDE), 'yellow', 'Ship', PORTAL)
    const go = { type: 'campaign/pilgrim-move', faction: 'yellow', from: PORTAL, to: BESIDE, moved: [], then: STOP }
    expect(() => run(state, go)).toThrow(/no Pilgrim to move/)
  })

  it('is nobody else\'s', () => {
    const state = put(act(BESIDE), 'blue', 'Ship', PORTAL)
    expect(pilgrimMoves(state, 'blue')).toEqual([])
  })
})

const systemsBeside = (s: SystemId): readonly SystemId[] => moveDestinations(table(), 'yellow', s)

describe('Use the Portal', () => {
  const uses = (r: RuleResult): Action[] => actions(r).filter((a) => a.type === 'campaign/use-portal')

  it('is a Move while they control it: every Pilgrim there delivered, and a Seek the Portal brought out', () => {
    const state = put(act(PORTAL, PORTAL, BESIDE), 'yellow', 'Ship', PORTAL)
    const asked = theMove(state)
    expect(uses(asked).map((a) => a['label'])).toEqual([`Use the Portal at ${PORTAL}: deliver 2 Pilgrims`])
    const r = applyExternal(asked, uses(asked)[0]!, registry)
    expect(stopped(r)).toBe(true)
    expect(pilgrimsDelivered(r.state)).toBe(2)
    expect([pilgrimsAt(r.state, PORTAL).length, pilgrimsAt(r.state, BESIDE).length]).toEqual([0, 1])
    expect(contentsOf(r.state.courtCards, CourtPile.deck())[0]).toBe('f09-10')
    expect(seeksTucked(r.state)).toEqual(['f09-11'])
    expect(said(state, r.state)).toEqual([
      `yellow used the Portal at ${PORTAL}: 2 Pilgrims delivered, 2 in all`,
      'Seek the Portal went from under Pilgrims to the top of the Court deck',
    ])
  })

  it('needs control of it, and the Portal on the map', () => {
    expect(uses(theMove(act(PORTAL)))).toEqual([])
    const contested = put(put(act(PORTAL), 'yellow', 'Ship', PORTAL), 'blue', 'Ship', PORTAL)
    expect(uses(theMove(contested))).toEqual([])
    const lost = withCampaignState(put(act(PORTAL), 'yellow', 'Ship', PORTAL), {
      portal: { pathfinder: 'yellow', chooser: 'red', planet: PORTAL, clues: [], found: false },
    })
    expect(uses(theMove(lost))).toEqual([])
  })

  it('brings a card out with no Pilgrim there, and with none tucked still takes the Pilgrims', () => {
    const empty = put(act(BESIDE), 'yellow', 'Ship', PORTAL)
    const [no] = uses(theMove(empty))
    expect(no!['label']).toBe(`Use the Portal at ${PORTAL}: no Pilgrim to deliver`)
    const once = applyExternal(theMove(empty), no!, registry).state
    const twice = applyExternal(theMove(once), uses(theMove(once))[0]!, registry).state
    expect(seeksTucked(twice)).toEqual([])
    expect(contentsOf(twice.courtCards, CourtPile.deck()).slice(0, 3)).toEqual(['f09-11', 'f09-10', 'f09-09'])
    // With neither there is nothing to do, until a Pilgrim comes.
    expect(portalToUse(twice, 'yellow')).toBeUndefined()
    const [pilgrim] = pilgrimsAt(twice, BESIDE) as [FigureId]
    const come = { ...twice, figures: move(twice.figures, pilgrim, Location.system(PORTAL)) }
    const last = applyExternal(theMove(come), uses(theMove(come))[0]!, registry).state
    expect(pilgrimsDelivered(last)).toBe(1)
    expect(said(come, last)).toEqual([`yellow used the Portal at ${PORTAL}: 1 Pilgrim delivered, 1 in all`])
  })

  it('refuses another system, and a player who is not the Pathfinder', () => {
    const state = put(act(PORTAL), 'blue', 'Ship', PORTAL)
    expect(() => run(state, { type: 'campaign/use-portal', faction: 'blue', system: PORTAL, then: STOP })).toThrow(/may not use the Portal/)
  })
})

describe('the grand ambitions', () => {
  const now = (state: GameState): { met: boolean; why: string }[] => grandAmbitionsNow(state, 'yellow')!.map(({ met, why }) => ({ met, why }))
  const score = (state: GameState): GameState => run(state, { type: 'ambition/score', then: STOP }).state

  it('the first: control of the Portal, a Rival elsewhere nothing to it', () => {
    expect(now(act())[0]).toEqual({ met: false, why: `no control of the Portal at ${PORTAL}` })
    expect(now(put(act(), 'yellow', 'Ship', PORTAL))[0]).toEqual({ met: true, why: `control of the Portal at ${PORTAL}` })
    expect(now(put(put(act(), 'yellow', 'Ship', PORTAL), 'blue', 'Ship', PORTAL, 2))[0]!.met).toBe(false)
  })

  it("the second: more Pilgrims delivered than the chapter's number", () => {
    expect(now(delivered(act(), 2))[1]).toEqual({ met: false, why: "2 Pilgrims delivered to the chapter's 2" })
    expect(now(delivered(act(), 3))[1]).toEqual({ met: true, why: "3 Pilgrims delivered to the chapter's 2" })
    expect(now({ ...delivered(act(), 3), chapter: 3 })[1]!.met).toBe(false)
  })

  it('pays for one, and for both', () => {
    const one = score(put(act(), 'yellow', 'Ship', PORTAL))
    expect(one.power['yellow']).toBe(ONE)
    expect(one.log).toContain(
      `yellow fulfilled one grand ambition for ${ONE} Power: control of the Portal at ${PORTAL}. Not the other: 0 Pilgrims delivered to the chapter's 2`,
    )
    expect(score(delivered(put(act(), 'yellow', 'Ship', PORTAL), 3)).power['yellow']).toBe(BOTH)
  })
})
