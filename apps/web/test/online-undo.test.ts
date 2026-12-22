/**
 * Undo in a joined game (docs/17 section 7a), through the store.
 *
 * A seat may take back its own last action, then the one before, back to the first that another
 * seat made or that left something to chance or showed a hidden card. The server removes the
 * entry and every client replays its answer; the other seats are told, on the board and in the
 * log. Hotseat keeps the free undo it always had.
 *
 * Runs against `handle` + `MemoryStore`, as multiplayer.test.ts does, so the joined store speaks
 * the real protocol.
 */

import { MemoryStore, actorOf, handle } from '@arcs/server'
import { applyExternal, encodeAction, startGame } from '@arcs/engine'
import type { Action, NewGameOptions, RuleResult } from '@arcs/engine'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { POLL_MS } from '../src/multiplayer/session.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

const registry = gameRegistry()
const API = 'https://arcs.test'
const OPTIONS: NewGameOptions = { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 5 }
const ESCAPES = ['action/back', 'battle/cancel', 'action/skip']

/** The first move on offer, and the faction that takes it. */
function firstMove(): { action: Action; faction: string } {
  const offered = startGame(OPTIONS, registry).continue as { actions: Action[] }
  const action = offered.actions[0]!
  return { action, faction: action['faction'] as string }
}

/** Point `fetch` at an in-process server. */
function serve(): MemoryStore {
  const server = new MemoryStore()
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input as string, init), server))
  return server
}

/** Each entry appended by the seat that made it, as the players would have. */
async function appendAll(
  server: MemoryStore,
  created: Awaited<ReturnType<MemoryStore['create']>>,
  entries: readonly string[],
): Promise<void> {
  for (const [i, entry] of entries.entries()) {
    const actor = actorOf(entry) ?? created.seats[0]!.faction
    const seat = created.seats.find((s) => s.faction === actor)!
    expect((await server.append(created.gameId, seat.seatToken, i, entry)).ok).toBe(true)
  }
}

/** How many hits the engine is waiting to have placed. */
function toPlace(r: RuleResult): number {
  const hit = r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === 'battle/hit') : undefined
  const ctx = hit?.['ctx'] as { self: number; ships: number; buildings: number } | undefined
  return ctx === undefined ? 0 : ctx.self + ctx.ships + ctx.buildings
}

/** A game's journal up to a Battle's roll that leaves `hits` or more to place, and who rolled. */
function toRoll(hits = 0): { entries: string[]; roller: string } {
  let r: RuleResult = startGame(OPTIONS, registry)
  let pick = 17
  const entries: string[] = []
  for (let i = 0; i < 3000; i++) {
    const c = r.continue
    const options = c.kind === 'ask' ? c.actions : c.kind === 'multiAsk' ? c.asks[0]!.actions : []
    const forward = options.filter((o) => !ESCAPES.includes(o.type))
    pick = (Math.imul(pick, 1103515245) + 12345) >>> 0
    const action = forward[pick % forward.length]!
    r = applyExternal(r, action, registry)
    entries.push(encodeAction(action))
    if (action.type === 'battle/roll' && toPlace(r) >= hits) return { entries, roller: action['faction'] as string }
  }
  throw new Error('no such battle in 3000 actions')
}

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Undo in a joined game', () => {
  it("takes back the seat's own actions one at a time, on the server and here", async () => {
    const server = serve()
    const { action, faction } = firstMove()
    const created = await server.create(OPTIONS, OPTIONS.factions)
    const seat = created.seats.find((s) => s.faction === faction)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: seat.seatToken })

    await store.apply(action)
    const next = (store.getSnapshot()!.continue as { actions: Action[] }).actions.find((a) => !ESCAPES.includes(a.type))!
    expect(next['faction']).toBe(faction)
    await store.apply(next)
    expect((await server.read(created.gameId, 0))?.entries).toHaveLength(2)

    expect(store.canUndo()).toBe(true)
    expect(store.undoBlocked()).toBeUndefined()
    await store.undo()
    await store.undo()

    expect(store.getSnapshot()?.state.journal).toEqual([])
    const tail = await server.read(created.gameId, 0)
    expect(tail?.entries).toEqual([])
    expect(tail?.record).toEqual([
      { at: 1, entry: encodeAction(next) },
      { at: 0, entry: encodeAction(action) },
    ])
    // In the log for everyone; no banner for the seat that pressed the button.
    expect(store.takenBack().map((t) => t.label)).toEqual([next['label'], action['label']])
    expect(store.takeBackNotices()).toEqual([])
    expect(store.undoBlocked()).toBe('Nothing to undo yet')
  })

  it('sends one take-back for a double press', async () => {
    const server = serve()
    const { action, faction } = firstMove()
    const created = await server.create(OPTIONS, OPTIONS.factions)
    const seat = created.seats.find((s) => s.faction === faction)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: seat.seatToken })
    await store.apply(action)
    const next = (store.getSnapshot()!.continue as { actions: Action[] }).actions.find((a) => !ESCAPES.includes(a.type))!
    await store.apply(next)

    await Promise.all([store.undo(), store.undo()])
    expect((await server.read(created.gameId, 0))?.record).toHaveLength(1)
    // And the button is on again afterwards, for the action before.
    expect(store.undoBlocked()).toBeUndefined()
  })

  it("will not take back another seat's action, and says why", async () => {
    const server = serve()
    const { action, faction } = firstMove()
    const created = await server.create(OPTIONS, OPTIONS.factions)
    await appendAll(server, created, [encodeAction(action)])
    const other = created.seats.find((s) => s.faction !== faction)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: other.seatToken })

    expect(store.canUndo()).toBe(false)
    expect(store.undoBlocked()).toBe(`Can't undo — ${faction} acted last`)
    await store.undo()
    expect((await server.read(created.gameId, 0))?.entries).toHaveLength(1)
  })

  it('will not take back a roll of the dice', async () => {
    const server = serve()
    const { entries, roller } = toRoll()
    const created = await server.create(OPTIONS, OPTIONS.factions)
    await appendAll(server, created, entries)
    const seat = created.seats.find((s) => s.faction === roller)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: seat.seatToken })

    expect(store.canUndo()).toBe(false)
    expect(store.undoBlocked()).toBe("Can't undo — the dice were rolled")
    await store.undo()
    expect((await server.read(created.gameId, 0))?.entries).toHaveLength(entries.length)
  })

  it('takes back the hits placed after a roll, before they are confirmed, and stops at the roll', async () => {
    const server = serve()
    const { entries, roller } = toRoll(2)
    const created = await server.create(OPTIONS, OPTIONS.factions)
    await appendAll(server, created, entries)
    const seat = created.seats.find((s) => s.faction === roller)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: seat.seatToken })
    const offered = (): Action[] => (store.getSnapshot()!.continue as { actions: Action[] }).actions
    const hit = (): Action => offered().find((a) => a.type === 'battle/hit')!
    const before = offered().map(encodeAction)

    // The battle panel's "Undo last", then its "Start over".
    await store.apply(hit())
    expect(store.undoBlocked()).toBeUndefined()
    await store.undo()
    expect(offered().map(encodeAction)).toEqual(before)
    await store.apply(hit())
    await store.apply(hit())
    await store.undo()
    await store.undo()

    expect(offered().map(encodeAction)).toEqual(before)
    expect((await server.read(created.gameId, 0))?.entries).toEqual(entries)
    expect(store.takenBack().map((t) => t.lock)).toEqual([undefined, undefined, undefined])
    expect(store.undoBlocked()).toBe("Can't undo — the dice were rolled")
  })

  it('is off for a spectator', async () => {
    const server = serve()
    const created = await server.create(OPTIONS, OPTIONS.factions)
    await appendAll(server, created, [encodeAction(firstMove().action)])
    await store.joinSession(API, { gameId: created.gameId })
    expect(store.undoBlocked()).toBe('Watching — only a seat can undo')
  })

  it('tells the other seats, on the board and in the log', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const server = serve()
    const { action, faction } = firstMove()
    const created = await server.create(OPTIONS, OPTIONS.factions)
    const taker = created.seats.find((s) => s.faction === faction)!
    const watcher = created.seats.find((s) => s.faction !== faction)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: watcher.seatToken })

    // The taker acts and takes it back between two of this client's polls.
    await appendAll(server, created, [encodeAction(action)])
    expect((await server.undo(created.gameId, taker.seatToken, 1, 0)).ok).toBe(true)
    await vi.advanceTimersByTimeAsync(POLL_MS)

    await vi.waitFor(() => expect(store.takeBackNotices()).toHaveLength(1))
    expect(store.takeBackNotices()[0]!.taken).toMatchObject({ faction, label: action['label'], lock: undefined })
    expect(store.takenBack()).toHaveLength(1)
    expect(store.getSnapshot()?.state.journal).toEqual([])
  })

  it('still works in a hotseat game', async () => {
    store.start(OPTIONS)
    await store.apply(firstMove().action)
    expect(store.canUndo()).toBe(true)
    expect(store.undoBlocked()).toBeUndefined()
    await store.undo()
    expect(store.getSnapshot()?.state.journal).toHaveLength(0)
    expect(store.takenBack()).toEqual([])
  })
})
