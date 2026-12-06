/**
 * Undo is off in a joined game (docs/17 section 7).
 *
 * The journal of a joined game is the server's. A local undo would truncate only this client's
 * copy: the next poll puts the action back, and a move made before that poll is refused for its
 * stale length and dropped by the resync. Until the real rule is built — undo your own action until
 * the next player acts — the store refuses, and the buttons read that refusal from `canUndo`.
 *
 * Runs against `handle` + `MemoryStore`, as multiplayer.test.ts does, so the joined store speaks
 * the real protocol.
 */

import { MemoryStore, handle } from '@arcs/server'
import { startGame, defaultRegistry } from '@arcs/engine'
import type { Action, NewGameOptions } from '@arcs/engine'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { store } from '../src/store.js'

const API = 'https://arcs.test'
const OPTIONS: NewGameOptions = { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 5 }

/** The first move on offer, and the faction that takes it. */
function firstMove(): { action: Action; faction: string } {
  const offered = startGame(OPTIONS, defaultRegistry()).continue as { actions: Action[] }
  const action = offered.actions[0]!
  return { action, faction: action['faction'] as string }
}

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.unstubAllGlobals()
})

describe('Undo in a joined game', () => {
  it('is off, and leaves both journals alone', async () => {
    const server = new MemoryStore()
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      handle(new Request(input as string, init), server),
    )
    const { action, faction } = firstMove()
    const created = await server.create(OPTIONS, OPTIONS.factions)
    const seat = created.seats.find((s) => s.faction === faction)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: seat.seatToken })

    store.apply(action)
    await vi.waitFor(async () => expect((await server.read(created.gameId, 0))?.entries).toHaveLength(1))

    expect(store.canUndo()).toBe(false)
    store.undo()
    expect(store.getSnapshot()?.state.journal).toHaveLength(1)
    expect((await server.read(created.gameId, 0))?.entries).toHaveLength(1)
  })

  it('still works in a hotseat game', () => {
    store.start(OPTIONS)
    store.apply(firstMove().action)
    expect(store.canUndo()).toBe(true)
    store.undo()
    expect(store.getSnapshot()?.state.journal).toHaveLength(0)
  })
})
