/**
 * Every game the app creates records the rules it begins under, and a joined game made before
 * versions were recorded is replayed under the ones it was played under (docs/11 section 7).
 *
 * A save and a game on the server are replayed on whatever engine is deployed, so a game that
 * records its version keeps its rules when they change. The old save is one made by the engine of
 * PR #146, which no longer replays under the rules after it (`packages/campaign/test/old-saves/`).
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { campaignState } from '@arcs/campaign'
import { RULES_VERSION } from '@arcs/engine'
import type { NewGameOptions, SavedGame } from '@arcs/engine'
import { MemoryStore, actorOf, handle } from '@arcs/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { sharedOptions } from '../src/components/NewGame.js'
import { Session } from '../src/multiplayer/session.js'
import type { SessionHost } from '../src/multiplayer/session.js'
import { store } from '../src/store.js'

const API = 'https://arcs.test'
const OPTIONS: NewGameOptions = { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 5 }
const here = dirname(fileURLToPath(import.meta.url))

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a new game records its rules', () => {
  it('a local game, in its save', () => {
    store.start(OPTIONS)
    const saved = JSON.parse(store.toJSON()!) as SavedGame
    expect(saved.options.rulesVersion).toBe(RULES_VERSION)
    expect(store.result?.state.rulesVersion).toBe(RULES_VERSION)
  })

  it('a shared game, in the options the server keeps, without its bot seats', () => {
    const shared = sharedOptions({ ...OPTIONS, bots: ['blue'] })
    expect(shared).toEqual({ ...OPTIONS, rulesVersion: RULES_VERSION })
  })
})

describe('a joined game that records no rules', () => {
  it('is replayed under the rules it was played under', async () => {
    const save = JSON.parse(
      readFileSync(join(here, '../../../packages/campaign/test/old-saves/rules-4-hegemon-setup.json'), 'utf8'),
    ) as SavedGame
    const server = new MemoryStore()
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input as string, init), server))
    const created = await server.create(save.options, save.options.factions)
    const tokenOf = (faction: string | undefined): string =>
      (created.seats.find((seat) => seat.faction === faction) ?? created.seats[0]!).seatToken
    for (const [at, entry] of save.journal.entries()) {
      expect((await server.append(created.gameId, tokenOf(actorOf(entry)), at, entry)).ok).toBe(true)
    }

    let adopted: { options: NewGameOptions; result: NonNullable<ReturnType<SessionHost['current']>> } | undefined
    const host: SessionHost = {
      current: () => adopted?.result ?? null,
      adopt: (options, result) => {
        adopted = { options, result }
      },
      applyRemote: () => {},
    }
    const session = new Session(API, { gameId: created.gameId, seatToken: created.seats[0]!.seatToken }, host)
    await session.join()
    session.leave()

    expect(adopted?.options.rulesVersion).toBe(4)
    expect(adopted?.result.state.rulesVersion).toBe(4)
    expect(adopted?.result.state.journal).toHaveLength(save.journal.length)
    expect(campaignState(adopted!.result.state).fates).toMatchObject({ yellow: 'hegemon', red: 'pirate' })
  })
})
