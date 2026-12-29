/**
 * Updating a game begun under older rules, from the toolbar (docs/11 section 7).
 *
 * In a joined game the update goes to the server as a move does, so every seat's copy takes it.
 * Runs against `handle` + `MemoryStore`, as online-undo.test.ts does.
 */

import { campaignOptions } from '@arcs/campaign'
import { RULES_VERSION, UpdateRules, applyExternal, canUpdateRules, encodeAction, startGame } from '@arcs/engine'
import type { FactionId, NewGameOptions, RuleResult } from '@arcs/engine'
import { MemoryStore, actorOf, handle } from '@arcs/server'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { UpdateRules as Panel, offersUpdate } from '../src/components/UpdateRules.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

const registry = gameRegistry()
const API = 'https://arcs.test'
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const CAMPAIGN: NewGameOptions = { ...campaignOptions({ factions: SEATS, seed: 3, drawFates: true }), rulesVersion: 45 }

/** The campaign where the first card is to be led, and one move past it. */
function begun(): { waiting: RuleResult; led: RuleResult; leader: FactionId } {
  let r = startGame(CAMPAIGN, registry)
  while (!canUpdateRules(r)) {
    if (r.continue.kind !== 'ask') throw new Error('nothing asked before the first lead')
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  const ask = r.continue as Extract<RuleResult['continue'], { kind: 'ask' }>
  return { waiting: r, led: applyExternal(r, ask.actions[0]!, registry), leader: ask.faction }
}

/** A server that holds `entries`, each appended by the seat that made it, and the game's seats. */
async function serve(entries: readonly string[]): Promise<{ server: MemoryStore; gameId: string; token: (f: FactionId) => string }> {
  const server = new MemoryStore()
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input as string, init), server))
  const { gameId, seats } = await server.create(CAMPAIGN, CAMPAIGN.factions)
  const token = (f: string): string => seats.find((s) => s.faction === f)!.seatToken
  for (const [i, entry] of entries.entries()) {
    expect((await server.append(gameId, token(actorOf(entry) ?? 'red'), i, entry)).ok).toBe(true)
  }
  return { server, gameId, token }
}

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.unstubAllGlobals()
})

describe('updating a joined game', () => {
  it("reaches the other seats, from a seat whose turn it is not, and they play on by the newest rules", async () => {
    const { waiting, leader } = begun()
    const { server, gameId, token } = await serve(waiting.state.journal)
    const other = SEATS.find((f) => f !== leader)!
    await store.joinSession(API, { gameId, seatToken: token(other) })
    expect(store.getSnapshot()?.state.rulesVersion).toBe(45)
    store.updateRules()
    expect(store.getSnapshot()?.state.rulesVersion).toBe(RULES_VERSION)
    await vi.waitFor(async () => {
      expect((await server.read(gameId, 0))?.entries.at(-1)).toBe(encodeAction(UpdateRules(other)))
    })
    // Its own last action, so it may be taken back.
    expect(store.undoBlocked()).toBeUndefined()

    store.leaveSession()
    await store.joinSession(API, { gameId, seatToken: token(leader) })
    const theirs = store.getSnapshot()!
    expect(theirs.state.rulesVersion).toBe(RULES_VERSION)
    expect(theirs.state.log.at(-1)).toBe(`${other} updated the game to the newest rules`)
    expect(theirs.continue).toMatchObject({ kind: 'ask', faction: leader })
    const length = theirs.state.journal.length
    await store.apply((theirs.continue as Extract<RuleResult['continue'], { kind: 'ask' }>).actions[0]!)
    expect((await server.read(gameId, 0))?.length).toBe(length + 1)
  })

  it('is not sent by a watcher, or in the middle of a turn', async () => {
    const { waiting, led, leader } = begun()
    const watched = await serve(waiting.state.journal)
    await store.joinSession(API, { gameId: watched.gameId })
    store.updateRules()
    expect(store.getSnapshot()?.state.rulesVersion).toBe(45)

    store.leaveSession()
    const playing = await serve(led.state.journal)
    await store.joinSession(API, { gameId: playing.gameId, seatToken: playing.token(leader) })
    store.updateRules()
    expect(store.getSnapshot()?.state.rulesVersion).toBe(45)
    expect((await playing.server.read(playing.gameId, 0))?.length).toBe(led.state.journal.length)
  })
})

describe('the offer to update', () => {
  it('is made in a game on older rules, to whoever plays in it', () => {
    const { waiting } = begun()
    expect(offersUpdate(waiting.state, { kind: 'hotseat' })).toBe(true)
    expect(offersUpdate(waiting.state, { kind: 'seat', faction: 'blue' })).toBe(true)
    expect(offersUpdate(waiting.state, { kind: 'spectator' })).toBe(false)
    expect(offersUpdate({ ...waiting.state, rulesVersion: RULES_VERSION }, { kind: 'hotseat' })).toBe(false)
  })

  it('waits for the turn under way to end', () => {
    const { waiting, led } = begun()
    const panel = (result: RuleResult): string =>
      renderToStaticMarkup(createElement(Panel, { result, onUpdate: () => {}, onClose: () => {} }))
    expect(panel(waiting)).not.toContain('once this turn is over')
    expect(panel(waiting)).not.toContain('disabled')
    expect(panel(led)).toContain('once this turn is over')
    expect(panel(led)).toMatch(/<button[^>]*disabled=""[^>]*>Update</)
  })

  it('updates a local game, and its save keeps it', () => {
    const { waiting } = begun()
    store.load(JSON.stringify({ version: 1, options: CAMPAIGN, journal: waiting.state.journal }))
    store.updateRules()
    store.load(store.toJSON()!)
    expect(store.getSnapshot()?.state.rulesVersion).toBe(RULES_VERSION)
    store.undo()
    expect(store.getSnapshot()?.state.rulesVersion).toBe(45)
  })
})
