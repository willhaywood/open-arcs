/**
 * When the resource slots may be rearranged (rulebook p17): on taking a resource, and when a
 * returned city covers a slot, and at no other time. `rules/gains.ts` says how, and
 * `ARRANGE_ON_GAIN_FROM` keeps a game begun before it on what it had.
 */

import { describe, expect, it } from 'vitest'

import {
  ARRANGE_MOVE_CAP,
  ARRANGE_ON_GAIN_FROM,
  ARRANGE_WITH_ROOM_FROM,
  Continue as C,
  Location,
  Prelude,
  ResourceSlot,
  StartChapter,
  advance,
  applyExternal,
  boardsFor,
  contentsOf,
  defaultRegistry,
  move,
  openSlots,
  parseFigureId,
  parseResourceToken,
  recordRulesVersion,
  register,
  replayGame,
  slotKeys,
  slotsOf,
  startGame,
  supplyOf,
  unhandled,
} from '../src/index.js'
import type { Action, FactionId, GameState, Resource, RuleHooks, RuleResult } from '../src/index.js'

const THREE: readonly FactionId[] = ['red', 'yellow', 'blue']
const STOP: Action = { type: 'test/stop' }
/** A step that takes `resource` for `faction`, as any rule's gain does, and goes on to the stop. */
const Take = (faction: FactionId, resource: Resource): Action => ({ type: 'test/take', faction, resource })

const registry = defaultRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) => {
    if (action.type === 'test/stop') {
      return { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
    }
    if (action.type !== 'test/take') return unhandled(state)
    const taken = given(state, action['faction'] as FactionId, action['resource'] as Resource)
    return { state: taken, continue: C.then(STOP) }
  },
})

/** A resource from the supply into the first open slot, or to wait for one. */
function given(state: GameState, faction: FactionId, r: Resource): GameState {
  const token = supplyOf(state.resources, r).at(-1)!
  const to = openSlots(state.resources, slotsOf(state, faction))[0] ?? ResourceSlot.overflow(faction)
  return { ...state, resources: move(state.resources, token, to) }
}

/** The first chapter of a three-player game with everyone's slots emptied. */
function table(rulesVersion = ARRANGE_ON_GAIN_FROM, hooks: RuleHooks = {}): GameState {
  const { state } = startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 5, rulesVersion }, registry)
  let resources = state.resources
  for (const f of THREE) {
    for (const slot of slotsOf(state, f)) {
      for (const token of contentsOf(resources, slot)) {
        resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
      }
    }
  }
  expect(state.chapter).toBe(1)
  return { ...state, resources, ruleChain: [...state.ruleChain, 'test-terminal'], hooks: { ...state.hooks, ...hooks } }
}

/** `n` of a faction's cities from its supply onto the map, which opens slots. */
function built(state: GameState, faction: FactionId, n: number): GameState {
  let figures = state.figures
  const cities = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'City')
  for (const id of cities.slice(0, n)) figures = move(figures, id, Location.system(state.board.systems[0]!))
  return { ...state, figures }
}

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const types = (r: RuleResult): string[] => [...new Set(actions(r).map((a) => a.type))]
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const isBoard = (r: RuleResult): boolean => types(r).some((t) => t.startsWith('resources/arrange'))
const stopped = (r: RuleResult): boolean => types(r).includes('test/stop')
const answered = (r: RuleResult, type: string): RuleResult => {
  const answer = actions(r).find((a) => a.type === type)
  if (answer === undefined) throw new Error(`${type} is not offered, among ${types(r).join(', ')}`)
  return applyExternal(r, answer, registry)
}
const slotOf = (state: GameState, faction: FactionId, r: Resource): string | undefined =>
  slotsOf(state, faction).find((s) => contentsOf(state.resources, s).some((t) => parseResourceToken(t).resource === r))

describe('a resource taken', () => {
  it('opens the board before play goes on, with nothing to discard', () => {
    const r = advance(given(table(), 'red', 'Fuel'), Take('red', 'Relic'), registry)
    expect(askedOf(r)).toBe('red')
    expect(types(r)).toEqual(['resources/arrange-move', 'resources/arrange-done'])
    expect(actions(r).some((a) => a['eject'] !== undefined)).toBe(false)
    const swapped = applyExternal(r, actions(r).find((a) => a['swap'] !== undefined)!, registry)
    expect(slotOf(swapped.state, 'red', 'Relic')).toBe(slotOf(r.state, 'red', 'Fuel'))
    const done = answered(swapped, 'resources/arrange-done')
    expect(stopped(done)).toBe(true)
    expect(done.state.arrangeOwed).toBeUndefined()
    expect(done.state.arrangeMoves).toBe(0)
  })

  it('opens nothing in a game begun before the rule, which also discards freely', () => {
    const older = given(table(ARRANGE_ON_GAIN_FROM - 1), 'red', 'Fuel')
    const r = advance(older, Take('red', 'Relic'), registry)
    expect(stopped(r)).toBe(true)
    expect(r.state.arrangeOwed).toBeUndefined()
    const open: Action = { type: 'turn/prelude-arrange', faction: 'red', suit: 'Construction', pips: 3 }
    const prelude = advance(r.state, open, registry)
    expect(types(prelude)).toContain('resources/arrange-discard')
  })

  it('lands in the open slot that costs a raider most', () => {
    // Red's first four slots, at 3, 1, 1 and 2 keys.
    let state = built(table(), 'red', 1)
    state = given(state, 'red', 'Fuel')
    const r = advance(state, Take('red', 'Relic'), registry)
    expect(slotsOf(state, 'red').map(slotKeys)).toEqual([3, 1, 1, 2])
    expect(slotKeys(slotOf(r.state, 'red', 'Relic')!)).toBe(2)
  })

  it('opens for the first resource a player holds, which may go to any open slot', () => {
    const r = advance(table(ARRANGE_WITH_ROOM_FROM), Take('red', 'Fuel'), registry)
    expect([askedOf(r), isBoard(r)]).toEqual(['red', true])
    expect(slotKeys(slotOf(r.state, 'red', 'Fuel')!)).toBe(3)
    const cheaper = actions(r).find((a) => a['to'] !== undefined && slotKeys(a['to'] as never) === 1)!
    const moved = applyExternal(r, cheaper, registry)
    expect(slotKeys(slotOf(moved.state, 'red', 'Fuel')!)).toBe(1)
    const done = answered(moved, 'resources/arrange-done')
    expect(stopped(done)).toBe(true)
    expect(done.state.arrangeOwed).toBeUndefined()
  })

  it('opens for another of a kind while a slot is open, and not once a row of one kind is full', () => {
    const two = given(table(ARRANGE_WITH_ROOM_FROM), 'red', 'Fuel')
    const r = advance(two, Take('red', 'Fuel'), registry)
    expect(isBoard(r)).toBe(true)
    const three = advance(answered(r, 'resources/arrange-done').state, Take('red', 'Fuel'), registry)
    expect(openSlots(three.state.resources, slotsOf(three.state, 'red'))).toEqual([])
    expect(stopped(three)).toBe(true)
  })

  it('asked nothing of one kind in the dearest slots, in a game begun before that', () => {
    const one = advance(table(ARRANGE_WITH_ROOM_FROM - 1), Take('red', 'Fuel'), registry)
    expect(stopped(one)).toBe(true)
    expect(one.state.arrangeOwed).toBeUndefined()
    const two = advance(one.state, Take('red', 'Fuel'), registry)
    expect(stopped(two)).toBe(true)
  })

  it('with no slot for it, one has to go, and only one', () => {
    const full = given(given(given(table(), 'red', 'Fuel'), 'red', 'Material'), 'red', 'Weapon')
    expect(openSlots(full.resources, slotsOf(full, 'red'))).toEqual([])
    const r = advance(full, Take('red', 'Relic'), registry)
    expect(types(r)).toEqual(['resources/arrange-move', 'resources/arrange-discard'])
    const gone = answered(r, 'resources/arrange-discard')
    expect(types(gone)).not.toContain('resources/arrange-discard')
  })

  it('a trade asks both players, the one who made it first', () => {
    let state = given(given(table(), 'red', 'Fuel'), 'red', 'Material')
    state = { ...given(given(state, 'yellow', 'Relic'), 'yellow', 'Psionic'), current: 'red' }
    const sides = { faction: 'red', rival: 'yellow', take: 'Relic', give: 'Fuel' }
    const trade: Action = { type: 'action/trade', ...sides, then: STOP }
    const mine = advance(state, trade, registry)
    expect([askedOf(mine), isBoard(mine)]).toEqual(['red', true])
    const theirs = answered(mine, 'resources/arrange-done')
    expect([askedOf(theirs), isBoard(theirs)]).toEqual(['yellow', true])
    expect(stopped(answered(theirs, 'resources/arrange-done'))).toBe(true)
  })
})

describe('at any other time', () => {
  it('the Prelude does not offer the board, and did before', () => {
    const at = (version: number): string[] => {
      const state = given(given(table(version), 'red', 'Fuel'), 'red', 'Relic')
      return types(advance(state, Prelude('red', 'Construction', 3), registry))
    }
    expect(at(ARRANGE_ON_GAIN_FROM)).toContain('turn/prelude-done')
    expect(at(ARRANGE_ON_GAIN_FROM)).not.toContain('turn/prelude-arrange')
    expect(at(ARRANGE_ON_GAIN_FROM - 1)).toContain('turn/prelude-arrange')
  })

  it('a resource lost opens nothing', () => {
    const state = given(given(table(), 'red', 'Fuel'), 'red', 'Relic')
    const relic = contentsOf(state.resources, slotOf(state, 'red', 'Relic')!)[0]!
    const lost = { ...state, resources: move(state.resources, relic, ResourceSlot.supply('Relic')) }
    expect(stopped(advance(lost, STOP, registry))).toBe(true)
  })
})

describe('a city home that covers a slot', () => {
  /** Red's second city a trophy of yellow's, with Warlord declared, so that scoring sends it home. */
  function scored(chapter: number, held: readonly Resource[]): GameState {
    let state = table()
    const city = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'City')!
    state = { ...state, figures: move(state.figures, city, Location.trophies('yellow')) }
    for (const r of held) state = given(state, 'red', r)
    return { ...state, chapter, declared: [{ ambition: 'Warlord', marker: { high: 2, low: 1 }, round: 1 }] }
  }

  it('asks its owner before the next chapter, with what was covered moved to an open slot', () => {
    // Four slots before it, and three after.
    let state = scored(1, ['Fuel', 'Relic', 'Material', 'Psionic'])
    const before = slotsOf(state, 'red')
    // The second slot emptied, so that there is room for what is covered.
    const relic = contentsOf(state.resources, before[1]!)[0]!
    state = { ...state, resources: move(state.resources, relic, ResourceSlot.supply('Relic')) }
    const r = advance(state, { type: 'ambition/score' }, registry)
    const after = slotsOf(r.state, 'red')
    expect([before.length, after.length]).toEqual([4, 3])
    expect([askedOf(r), isBoard(r), r.state.chapter]).toEqual(['red', true, 1])
    expect(contentsOf(r.state.resources, after[1]!)).toHaveLength(1)
    expect(actions(r).every((a) => (a['then'] as Action).type === StartChapter().type)).toBe(true)
  })

  it('asks nothing of an owner who took nothing and holds one kind, in the dearest slots', () => {
    const state = { ...scored(1, ['Fuel']), rulesVersion: ARRANGE_WITH_ROOM_FROM }
    const r = advance(state, { type: 'ambition/score' }, registry)
    expect(isBoard(r)).toBe(false)
    expect(r.state.chapter).toBe(2)
  })

  it('asks nothing when the scoring ends the game', () => {
    const r = advance(scored(5, ['Fuel', 'Relic']), { type: 'ambition/score' }, registry)
    expect(r.continue.kind).toBe('gameOver')
  })

  it('stranded a resource before the rule, with nobody asked', () => {
    const state = { ...scored(1, ['Fuel', 'Relic', 'Material', 'Psionic']), rulesVersion: ARRANGE_ON_GAIN_FROM - 1 }
    const r = advance(state, { type: 'ambition/score' }, registry)
    expect(isBoard(r)).toBe(false)
    expect(r.state.chapter).toBe(2)
  })
})

describe("a mode's place beside the slots", () => {
  const WELL = 'test-well'
  const well: RuleHooks = {
    arrangePlaces: (_s, f) => (f === 'red' ? [{ at: WELL, name: 'Well', accepts: ['Psionic'], keys: 2 }] : undefined),
  }

  it('makes room without a discard, even with every move used', () => {
    const start = table(ARRANGE_ON_GAIN_FROM, well)
    let state: GameState = { ...start, resources: register(start.resources, WELL), arrangeMoves: ARRANGE_MOVE_CAP }
    state = given(given(given(state, 'red', 'Psionic'), 'red', 'Fuel'), 'red', 'Fuel')
    // Full, and the Relic can be held once the Psionic is on the Well.
    let r = advance(state, Take('red', 'Relic'), registry)
    expect(actions(r).map((a) => a['label'])).toEqual(['Put the Psionic on the Well'])
    r = answered(r, 'resources/arrange-move')
    expect(types(r)).toEqual(['resources/arrange-move'])
    r = answered(r, 'resources/arrange-move')
    expect(stopped(answered(r, 'resources/arrange-done'))).toBe(true)
  })
})

describe('whole games', () => {
  function randomOf(seed: number): () => number {
    let x = Math.imul(seed, 0x9e3779b1) >>> 0
    return () => {
      x = (x + 0x6d2b79f5) >>> 0
      let t = Math.imul(x ^ (x >>> 15), 1 | x)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  const holds = (state: GameState, f: FactionId): Set<string> =>
    new Set([...slotsOf(state, f), ResourceSlot.overflow(f)].flatMap((s) => [...contentsOf(state.resources, s)]))
  /** Questions a step may gain and ask at once. The board opens after the last of them. */
  const GOES_ON = ['battle/raid-take', 'battle/settle', 'action/pressgang', 'action/skip', 'vox/free-seize', 'vox/done']

  it.each(['base', 'leaders and lore'])('%s: every gain is followed by the board, or needs none', (kind) => {
    let gains = 0
    let boards = 0
    for (let seed = 1; seed <= 60; seed++) {
      const seats = (['red', 'yellow', 'blue', 'white'] as const).slice(0, 2 + (seed % 3))
      const maps = boardsFor(seats.length)
      const options = recordRulesVersion({
        board: maps[seed % maps.length]!.name,
        factions: [...seats],
        seed,
        ...(kind === 'base' ? {} : { leadersAndLore: {} }),
      })
      const reg = defaultRegistry()
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, reg)
      for (let i = 0; i < 6000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const before = r.state
        const asked = r.continue
        const real = asked.actions.filter((a) => !/skip|cancel|back|done|end|pass/.test(a.type))
        const from = real.length > 0 && random() < 0.8 ? real : asked.actions
        r = applyExternal(r, from[Math.floor(random() * from.length)]!, reg)
        if (isBoard(r)) boards += 1
        else if (r.state.arrangeOwed !== undefined) {
          expect(types(r).filter((t) => !GOES_ON.includes(t)), `seed ${seed}`).toEqual([])
        }
        for (const f of before.chapter > 0 ? seats : []) {
          gains += [...holds(r.state, f)].filter((t) => !holds(before, f).has(t)).length
        }
        // Nothing is discarded that could be held.
        const held = new Set(actions(r).filter((a) => a.type === 'resources/arrange-move').map((a) => a['token']))
        if (isBoard(r) && held.size <= slotsOf(r.state, askedOf(r)!).length) {
          expect(actions(r).some((a) => a.type === 'resources/arrange-discard' || a['eject'] !== undefined)).toBe(false)
        }
      }
      expect(replayGame(options, r.state.journal, reg).state.log).toEqual(r.state.log)
    }
    expect(gains).toBeGreaterThan(200)
    expect(boards).toBeGreaterThan(100)
  }, 60000)
})
