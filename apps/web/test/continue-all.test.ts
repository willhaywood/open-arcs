/**
 * "Continue all" at an event's stops (docs/23 section 17).
 *
 * Played on the heavy save: the dice of a whole Crisis, with ships beside Blight in several systems
 * and two Vox cards in the Court. What "Continue all" must do is what pressing Continue at every
 * stop does, in one press, and in a joined game it must reach the server in the same order.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { EVENT_CONTINUE, campaignState } from '@arcs/campaign'
import { applyExternal, decodeAction, loadGame } from '@arcs/engine'
import type { Action, Continue, NewGameOptions, RuleResult } from '@arcs/engine'
import { MemoryStore, handle } from '@arcs/server'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { EventStopBody } from '../src/components/EventStop.js'
import { stopFollows } from '../src/event-step.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

const registry = gameRegistry()
const API = 'https://arcs.test'
const HEAVY = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), '../../../saves/campaigns/crises-heavy-fates.json'),
  'utf8',
)

type Ask = Extract<Continue, { kind: 'ask' }>

const goOn = (r: RuleResult): Action | undefined =>
  r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === EVENT_CONTINUE) : undefined

/** The heavy save's event with Continue pressed at each stop: every stop, then where it ends. */
function pressEach(): { stops: RuleResult[]; end: RuleResult } {
  let r = loadGame(HEAVY, registry).result
  const stops: RuleResult[] = []
  for (let go = goOn(r); go !== undefined; go = goOn(r)) {
    stops.push(r)
    r = applyExternal(r, go, registry)
  }
  return { stops, end: r }
}

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.unstubAllGlobals()
})

describe('Continue all', () => {
  it('is offered at every stop but the last, where it would be Continue under another name', () => {
    const { stops } = pressEach()
    // The dice, three Blight Crises or more, and the two Vox cards' Crises at least.
    expect(stops.length).toBeGreaterThanOrEqual(6)
    stops.forEach((r, i) => {
      const last = i === stops.length - 1
      expect(stopFollows(r.state, r.continue, registry), `stop ${i}`).toBe(!last)
      const html = renderToStaticMarkup(createElement(EventStopBody, { state: r.state, cont: r.continue as Ask }))
      expect(html.includes('Continue all'), `stop ${i}`).toBe(!last)
    })
  })

  it('ends where pressing Continue at every stop ends, with each step in the journal and the log', async () => {
    const { stops, end } = pressEach()
    store.load(HEAVY)
    await store.continueAll()
    const after = store.getSnapshot()!
    expect(after.state.journal).toEqual(end.state.journal)
    expect(after.state.log).toEqual(end.state.log)
    expect(after.state.journal.length - stops[0]!.state.journal.length).toBe(stops.length)
    // It ends at a question, which here is Song of Freedom's: the city to free, asked before its stop.
    expect(goOn(after)).toBeUndefined()
    expect(after.continue.kind).toBe('ask')
  })

  it('does nothing for a seat that may not send the game on', async () => {
    const server = new MemoryStore()
    const { options, journal } = JSON.parse(HEAVY) as { options: NewGameOptions; journal: string[] }
    const created = await server.create(options, options.factions)
    const token = (faction: string): string => created.seats.find((s) => s.faction === faction)!.seatToken
    for (const [i, entry] of journal.entries()) {
      const actor = decodeAction(entry)['faction']
      expect((await server.append(created.gameId, token(typeof actor === 'string' ? actor : 'red'), i, entry)).ok).toBe(true)
    }
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input as string, init), server))

    const roller = campaignState(loadGame(HEAVY, registry).result.state).lastEvent!.roller
    const other = options.factions.find((f) => f !== roller)!
    await store.joinSession(API, { gameId: created.gameId, seatToken: token(other) })
    await store.continueAll()
    expect((await server.read(created.gameId, 0))!.entries).toHaveLength(journal.length)
  })

  it('in a joined game, sends each Continue once the server has taken the one before', async () => {
    const server = new MemoryStore()
    const { options, journal } = JSON.parse(HEAVY) as { options: NewGameOptions; journal: string[] }
    const created = await server.create(options, options.factions)
    const token = (faction: string): string => created.seats.find((s) => s.faction === faction)!.seatToken
    for (const [i, entry] of journal.entries()) {
      const actor = decodeAction(entry)['faction']
      expect((await server.append(created.gameId, token(typeof actor === 'string' ? actor : 'red'), i, entry)).ok).toBe(true)
    }
    /*
     * Each request reaches the server sooner than the one sent before it: sent together, the
     * Continues would land in reverse and all but one be refused for its length.
     */
    let sent = 0
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const wait = Math.max(0, 60 - 10 * sent++)
      await new Promise((r) => setTimeout(r, wait))
      return handle(new Request(input as string, init), server)
    })

    const roller = campaignState(loadGame(HEAVY, registry).result.state).lastEvent!.roller
    await store.joinSession(API, { gameId: created.gameId, seatToken: token(roller) })
    await store.continueAll()

    const { end } = pressEach()
    expect((await server.read(created.gameId, 0))!.entries).toEqual(end.state.journal)
    expect(store.getSnapshot()!.state.journal).toEqual(end.state.journal)
  })
})
