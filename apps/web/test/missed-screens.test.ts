/**
 * The end of a chapter or an act, shown to a player of an online game who was away for it (docs/10
 * section 2cb). A recorded campaign is played on the server, and this browser is there for part.
 */

import { readFileSync } from 'node:fs'

import { MemoryStore, actorOf, handle } from '@arcs/server'
import { applyExternal, decodeAction, startGame } from '@arcs/engine'
import type { NewGameOptions } from '@arcs/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { pastScreens, placeOf } from '../src/past-screens.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

const API = 'https://arcs.test'
const { options, journal } = JSON.parse(
  readFileSync(new URL('../../../saves/campaigns/act-two-chapter-one.json', import.meta.url), 'utf8'),
) as { options: NewGameOptions; journal: string[] }

/** How many actions it takes to end Act I's chapters, to reach its stop, and to begin Act II. */
const at = ((): { one: number; two: number; stop: number; begun: number } => {
  const registry = gameRegistry()
  let r = startGame(options, registry)
  const ends: number[] = []
  let begun = 0
  journal.forEach((entry, i) => {
    r = applyExternal(r, decodeAction(entry), registry)
    while (ends.length < pastScreens(r).length) ends.push(i + 1)
    if (begun === 0 && r.state.act === 2) begun = i + 1
  })
  return { one: ends[0]!, two: ends[1]!, stop: ends[2]!, begun }
})()

let server: MemoryStore
let gameId: string
let token: (faction: string) => string
let sent: number
let takenBack: number

beforeEach(async () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  })
  server = new MemoryStore()
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input as string, init), server))
  const created = await server.create(options, options.factions)
  gameId = created.gameId
  token = (faction) => created.seats.find((s) => s.faction === faction)!.seatToken
  sent = 0
  takenBack = 0
})

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.unstubAllGlobals()
})

/** The other players take the game as far as its first `upTo` actions. */
async function play(upTo: number): Promise<void> {
  for (; sent < upTo; sent++) {
    const seat = token(actorOf(journal[sent]!) ?? options.factions[0]!)
    expect((await server.append(gameId, seat, sent, journal[sent]!, takenBack)).ok).toBe(true)
  }
}

const open = (): Promise<void> => store.joinSession(API, { gameId, seatToken: token('red') })
/** What happened while the page was open, as its next read of the server brings it. */
const catchUp = (): Promise<void> => (store as unknown as { session: { poll(): Promise<void> } }).session.poll()

describe('a chapter that ended while its player was away', () => {
  it('is shown when they come back, until they close it', async () => {
    await play(at.one - 1)
    await open()
    expect(store.interlude).toBeNull()
    store.leaveSession()

    await play(at.one + 3)
    await open()
    expect(store.interlude).toMatchObject({ kind: 'chapter', report: { act: 1, chapter: 1 } })
    // A phone may drop the page with the screen still up.
    store.leaveSession()
    await open()
    expect(store.interlude?.kind).toBe('chapter')

    store.dismissInterlude()
    store.leaveSession()
    await open()
    expect(store.interlude).toBeNull()
  })

  it('is not shown again if they saw it end', async () => {
    await play(at.one - 1)
    await open()
    await play(at.one)
    await catchUp()
    expect(store.interlude?.kind).toBe('chapter')
    store.dismissInterlude()
    store.leaveSession()
    await open()
    expect(store.interlude).toBeNull()
  })

  it('is the last of them, if more than one did', async () => {
    await open()
    store.leaveSession()
    await play(at.two)
    await open()
    expect(store.interlude).toMatchObject({ kind: 'chapter', report: { act: 1, chapter: 2 } })
    store.dismissInterlude()
    expect(store.interlude).toBeNull()
  })

  it('is not shown to a browser that has not been in the game before', async () => {
    await play(at.one + 3)
    await open()
    expect(store.interlude).toBeNull()
    // It has been now, so it is told of the next.
    store.leaveSession()
    await play(at.two)
    await open()
    expect(store.interlude).toMatchObject({ report: { chapter: 2 } })
  })

  it('is shown when it ends again, after the first end was taken back', async () => {
    await play(at.one - 1)
    await open()
    await play(at.one)
    await catchUp()
    store.dismissInterlude()
    store.leaveSession()

    const actor = actorOf(journal[at.one - 1]!) ?? options.factions[0]!
    expect((await server.undo(gameId, token(actor), sent, 0)).ok).toBe(true)
    sent -= 1
    takenBack += 1
    await open()
    expect(store.interlude).toBeNull()
    store.leaveSession()
    await play(at.one)
    await open()
    expect(store.interlude).toMatchObject({ report: { chapter: 1 } })
  })
})

describe('an act that ended while its player was away', () => {
  it('is shown once the next has begun, with nothing left to begin', async () => {
    await play(at.two)
    await open()
    store.leaveSession()
    await play(at.begun + 2)
    await open()
    expect(store.interlude).toMatchObject({ kind: 'past', shown: { kind: 'act', end: { state: { act: 1 } } }, under: null })
    store.dismissInterlude()
    store.leaveSession()
    await open()
    expect(store.interlude).toBeNull()
  })

  it('stays on screen when another player begins the next', async () => {
    await play(at.stop)
    await open()
    expect(store.interlude?.kind).toBe('actOver')
    await play(at.begun)
    await catchUp()
    expect(store.getSnapshot()?.state.act).toBe(2)
    expect(store.interlude).toMatchObject({ kind: 'past', shown: { kind: 'act' } })
    store.dismissInterlude()
    expect(store.interlude).toBeNull()
    store.leaveSession()
    await open()
    expect(store.interlude).toBeNull()
  })
})

it('a local game remembers nothing of the kind, and is not told on loading', () => {
  store.load(JSON.stringify({ version: 1, options, journal: journal.slice(0, at.one) }))
  expect(store.interlude).toBeNull()
  expect(localStorage.getItem(`arcs:told:${gameId}`)).toBeNull()
})

it('places a later screen after an earlier one', () => {
  const inOrder = [undefined, { act: 1, chapter: 1 }, { act: 1, chapter: 2 }, { act: 1, chapter: null }, { act: 2, chapter: 1 }]
  const places = inOrder.map(placeOf)
  expect(places).toEqual([...places].sort((a, b) => a - b))
  expect(new Set(places).size).toBe(places.length)
})
