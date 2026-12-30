/**
 * The other players' moves, marked on the board as they arrive in a joined game (docs/10 section
 * 2ba). A recorded campaign is played on the server, and this browser holds red's seat.
 */

import { readFileSync } from 'node:fs'

import { MemoryStore, actorOf, handle } from '@arcs/server'
import { applyExternal, decodeAction, startGame } from '@arcs/engine'
import type { Action, NewGameOptions, RuleResult } from '@arcs/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { isShown, isTold, moveOf, takenBy } from '../src/move-events.js'
import type { Move } from '../src/move-events.js'
import { pastScreens } from '../src/past-screens.js'
import { gameRegistry } from '../src/registry.js'
import { MARK_GAP, MOST_WAITING, store } from '../src/store.js'

const API = 'https://arcs.test'
const saved = (name: string): { options: NewGameOptions; journal: string[] } =>
  JSON.parse(readFileSync(new URL(`../../../saves/campaigns/${name}.json`, import.meta.url), 'utf8'))
const { options, journal } = saved('act-two-chapter-one')

/** Every action of a save as a move, with who took it. */
function movesOf(save: { options: NewGameOptions; journal: string[] }): readonly Move[] {
  const registry = gameRegistry()
  let r = startGame(save.options, registry)
  return save.journal.map((entry) => {
    const prev = r
    const action = decodeAction(entry)
    r = applyExternal(prev, action, registry)
    return moveOf(takenBy(prev, action)!, action, prev, r)
  })
}
const moves = movesOf(saved('act-two-chapter-one'))
const isMarked = (m: Move): boolean => m.faction !== 'red' && isTold(m) && isShown(m)

/** A stretch of the game with `count` moves in it that red is shown: the first, or from `from`. */
function stretch(
  count: number,
  from = moves.findIndex((m) => m.action.type === 'turn/lead'),
): { from: number; to: number; lines: string[] } {
  const shown: Move[] = []
  let to = from
  while (shown.length < count) if (isMarked(moves[to++]!)) shown.push(moves[to - 1]!)
  return { from, to, lines: shown.map((m) => m.lines[0]!) }
}

let server: MemoryStore
let gameId: string
let token: (faction: string) => string
let sent: number

beforeEach(async () => {
  server = new MemoryStore()
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input as string, init), server))
  const created = await server.create(options, options.factions)
  gameId = created.gameId
  token = (faction) => created.seats.find((s) => s.faction === faction)!.seatToken
  sent = 0
  vi.useFakeTimers()
})

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The game goes on, as far as its first `upTo` actions. */
async function play(upTo: number): Promise<void> {
  for (; sent < upTo; sent++) {
    const seat = token(actorOf(journal[sent]!) ?? options.factions[0]!)
    expect((await server.append(gameId, seat, sent, journal[sent]!, 0)).ok).toBe(true)
  }
}

const open = (): Promise<void> => store.joinSession(API, { gameId, seatToken: token('red') })
/** The moves made since, as this browser's next read of the server brings them, all together. */
const catchUp = (): Promise<void> => (store as unknown as { session: { poll(): Promise<void> } }).session.poll()
const marked = (): (string | undefined)[] => store.moveEvents.map((e) => e.lines[0])

describe("other players' moves", () => {
  it('are marked as they arrive, but not what shows nowhere, or this player\'s own', async () => {
    const { from, to, lines } = stretch(6)
    const passed = moves.slice(from, to)
    // The stretch has all three kinds in it, or this proves nothing.
    expect(passed.some((m) => m.faction === 'red' && m.lines.length > 0)).toBe(true)
    expect(passed.some((m) => m.faction !== 'red' && m.lines.length === 0)).toBe(true)
    await play(from)
    await open()
    expect(marked()).toEqual([])
    for (let i = from; i < to; i++) {
      await play(i + 1)
      await catchUp()
      await vi.advanceTimersByTimeAsync(MARK_GAP)
    }
    expect(marked()).toEqual(lines)
  })

  it('are marked one at a time when several arrive together', async () => {
    const { from, to, lines } = stretch(3)
    await play(from)
    await open()
    await play(to)
    await catchUp()
    expect(marked()).toEqual(lines.slice(0, 1))
    await vi.advanceTimersByTimeAsync(MARK_GAP - 1)
    expect(marked()).toEqual(lines.slice(0, 1))
    await vi.advanceTimersByTimeAsync(1)
    expect(marked()).toEqual(lines.slice(0, 2))
    await vi.advanceTimersByTimeAsync(MARK_GAP * 5)
    expect(marked()).toEqual(lines)
  })

  it('wait while the page is out of sight', async () => {
    const page = { hidden: true }
    vi.stubGlobal('document', page)
    const { from, to, lines } = stretch(MOST_WAITING)
    await play(from)
    await open()
    await play(to)
    await catchUp()
    await vi.advanceTimersByTimeAsync(MARK_GAP * 20)
    expect(marked()).toEqual([])
    page.hidden = false
    store.here()
    expect(marked()).toEqual(lines.slice(0, 1))
    // Moving the pointer about says the same again, and hurries nothing.
    store.here()
    expect(marked()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(MARK_GAP * 20)
    expect(marked()).toEqual(lines)
    expect(store.missed).toBeNull()
  })

  it('wait under the end of a chapter, which covers the map', async () => {
    const registry = gameRegistry()
    let r = startGame(options, registry)
    const over = journal.findIndex((entry) => {
      r = applyExternal(r, decodeAction(entry), registry)
      return pastScreens(r).length > 0
    })
    const { to, lines } = stretch(2, over + 1)
    await play(over)
    await open()
    await play(to)
    await catchUp()
    expect(store.interlude?.kind).toBe('chapter')
    await vi.advanceTimersByTimeAsync(MARK_GAP * 20)
    expect(marked()).toEqual([])
    store.dismissInterlude()
    expect(marked()).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(MARK_GAP * 20)
    expect(marked().slice(-2)).toEqual(lines)
  })

  it('stop at a move of this player\'s own', async () => {
    // Where red is asked, with moves of others just before.
    const at = moves.findIndex((m, i) => i > 60 && m.faction === 'red' && moves.slice(i - 12, i).filter(isMarked).length >= 3 && moves.slice(i - 12, i).every((x) => x.faction !== 'red'))
    expect(at).toBeGreaterThan(0)
    await play(at - 12)
    await open()
    await play(at)
    await catchUp()
    expect(marked()).toHaveLength(1)
    const mine = store.apply(decodeAction(journal[at]!))
    await vi.advanceTimersByTimeAsync(MARK_GAP * 20)
    expect(marked()).toHaveLength(1)
    await mine
  })

  it('are gone when the game is read again, as after a take-back', async () => {
    const { from, to } = stretch(3)
    await play(from)
    await open()
    await play(to)
    await catchUp()
    expect(marked()).toHaveLength(1)
    await (store as unknown as { session: { resync(): Promise<void> } }).session.resync()
    store.here()
    await vi.advanceTimersByTimeAsync(MARK_GAP * 20)
    expect(marked()).toEqual([])
  })
})

describe('who took a move', () => {
  const asked = { continue: { kind: 'ask', faction: 'white', actions: [] } } as unknown as RuleResult
  it('is who its action names, or else who was asked', () => {
    expect(takenBy(asked, { type: 'battle/roll', faction: 'blue' } as Action)).toBe('blue')
    expect(takenBy(asked, { type: 'battle/raid-take' } as Action)).toBe('white')
  })
})

describe('what is not told', () => {
  it.each([
    ['pathfinder-search', 'campaign/pathfinder-secret'],
    ['conspirator-guess', 'campaign/conspiracy-place'],
    ['haven-guess', 'campaign/rumor-place'],
  ])('is a choice only its player may know: %s', (name, type) => {
    const secret = movesOf(saved(name)).filter((m) => m.action.type === type)
    expect(secret.length).toBeGreaterThan(0)
    expect(secret.filter(isTold)).toEqual([])
  })
})
