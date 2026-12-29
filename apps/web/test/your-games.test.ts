/**
 * One Home Screen icon for every game (docs/17 section 7c): which game the icon opens, the list of
 * a player's games, and the links pasted into it. The games are the server's own (`MemoryStore`).
 */

import { campaignOptions, fatesForSeats } from '@arcs/campaign'
import { RULES_VERSION, applyExternal, encodeAction, startGame } from '@arcs/engine'
import type { NewGameOptions } from '@arcs/engine'
import { MemoryStore, handle } from '@arcs/server'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { NewGame } from '../src/components/NewGame.js'
import { GameLines } from '../src/components/YourGames.js'
import { MultiplayerClient } from '../src/multiplayer/client.js'
import { summarize } from '../src/multiplayer/games.js'
import { hashFor, launched, linkFor, linkIn, openGame, parseLink, remember, remembered } from '../src/multiplayer/link.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

vi.mock('../src/multiplayer/config.js', () => ({ MULTIPLAYER_URL: '', multiplayerEnabled: () => true }))

const a = { gameId: 'game-a', seatToken: 'seat-a' }
const b = { gameId: 'game-b', seatToken: 'seat-b' }

beforeEach(() => {
  vi.useFakeTimers({ now: 1000 })
  // As a browser's is, its keys are its own properties, and what it is asked for is not.
  const methods = {
    getItem(this: Record<string, string>, key: string) {
      return Object.hasOwn(this, key) ? this[key] : null
    },
    setItem(this: Record<string, string>, key: string, value: string) {
      this[key] = value
    },
  }
  vi.stubGlobal('localStorage', Object.create(methods))
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

/** Opened one after the other, as `store.joinSession` remembers them. */
function play(...links: (typeof a)[]): void {
  for (const link of links) {
    vi.advanceTimersByTime(1000)
    remember(link)
  }
}

describe('the games this browser remembers', () => {
  it('has the last one opened first', () => {
    play(a, b)
    expect(remembered()).toEqual([b, a])
    play(a)
    expect(remembered()).toEqual([a, b])
  })

  it('has those from before it kept when they were opened, last', () => {
    localStorage.setItem('arcs:seat:game-b', 'seat-b')
    localStorage.setItem('arcs:notify:game-b:red', 'on')
    play(a)
    expect(remembered()).toEqual([a, b])
  })

  it('has none where there is no storage', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(remembered()).toEqual([])
  })
})

describe('what the app opens', () => {
  it("opens the icon's own game the first time, and then the last one played", () => {
    expect(launched(a)).toEqual(a)
    play(a, b)
    expect(launched(a)).toEqual(b)
    play(a)
    expect(launched(a)).toEqual(a)
  })

  it("opens a notification's game, whichever was played last", () => {
    play(a, b)
    expect(launched({ gameId: 'game-a' })).toEqual({ gameId: 'game-a' })
  })

  it('stays on the start screen for an icon made there', () => {
    play(a)
    expect(launched(undefined)).toBeUndefined()
  })

  it('goes to a game with no seat in the address, so it is not taken for the icon', () => {
    const history = { replaceState: vi.fn() }
    const location = { reload: vi.fn() }
    vi.stubGlobal('window', { history, location })
    play(a, b)
    vi.advanceTimersByTime(1000)
    openGame(a)
    expect(parseLink(history.replaceState.mock.calls[0]![2] as string)).toEqual({ gameId: 'game-a' })
    expect(location.reload).toHaveBeenCalledOnce()
    expect(remembered()[0]).toEqual(a)
  })
})

describe('a pasted link', () => {
  const link = linkFor('https://open-arcs.dev', a.gameId, a.seatToken)

  it('is found by itself or in a message', () => {
    expect(linkIn(link)).toEqual(a)
    expect(linkIn(`Yellow (Alex): ${link}. Have fun!\n`)).toEqual(a)
    expect(linkIn(hashFor(a.gameId))).toEqual({ gameId: a.gameId })
  })

  it("is not guessed at among several, which would be somebody else's seat", () => {
    expect(linkIn(`red: ${link}\nyellow: ${linkFor('https://open-arcs.dev', a.gameId, 'seat-c')}`)).toBeUndefined()
    expect(linkIn('https://open-arcs.dev')).toBeUndefined()
    expect(linkIn('')).toBeUndefined()
  })
})

describe('what the list says of a game', () => {
  const seats = ['red', 'yellow']
  const options = { board: 'Board2MixUp1', factions: seats, seed: 11 } as NewGameOptions
  let server: MemoryStore

  beforeEach(() => {
    server = new MemoryStore()
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => handle(new Request(url, init), server))
  })

  it('names the players, and says whose turn it is', async () => {
    const client = new MultiplayerClient('https://arcs.test')
    const game = await client.create(options, seats, { yellow: 'Alex' })
    const token = (seat: string): string => game.seats.find((s) => s.faction === seat)!.seatToken
    const seen = async (seat: string) => summarize(await client.read(game.gameId, 0, token(seat)))

    // Yellow has the initiative with this seed.
    expect(await seen('yellow')).toMatchObject({ turn: 'Your turn', isYourTurn: true })
    const red = await seen('red')
    expect(red).toMatchObject({ turn: "Alex's turn", isYourTurn: false })
    expect(red.about).toContain('Chapter 1 of 5')
    expect(red.about).not.toContain('Act')
    expect(red.players).toEqual([
      { seat: 'red', name: 'Red', isYou: true },
      { seat: 'yellow', name: 'Alex', isYou: false },
    ])

    let play = startGame(options, gameRegistry())
    for (let length = 0; play.continue.kind === 'ask' && play.continue.faction === 'yellow'; length++) {
      const action = play.continue.actions[0]!
      play = applyExternal(play, action, gameRegistry())
      await client.append(game.gameId, token('yellow'), length, encodeAction(action), 0)
    }
    expect(await seen('red')).toMatchObject({ turn: 'Your turn', isYourTurn: true })
  })

  it('says which act a campaign is in, and that it is being set up before the first chapter', async () => {
    const client = new MultiplayerClient('https://arcs.test')
    const newest = { ...campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) }), rulesVersion: RULES_VERSION }
    const game = await client.create(newest, seats)
    expect(summarize(await client.read(game.gameId, 0)).about).toBe('Blighted Reach · Act 1 of 3 · Setup · ')
  })

  it('draws the turn, and which one is on screen', () => {
    const game = { players: [{ seat: 'red', name: 'red', isYou: true }], about: 'Mix Up 1 · ', turn: 'Your turn', isYourTurn: true }
    const drawn = (isOpen: boolean): string => renderToStaticMarkup(createElement(GameLines, { game, isOpen }))
    expect(drawn(false)).toContain('Your turn')
    expect(drawn(true)).toContain('On screen')
  })
})

describe('where it is offered', () => {
  const start = (): string => renderToStaticMarkup(createElement(NewGame))

  it('is on the start screen of the Home Screen app, and nowhere else', () => {
    vi.stubGlobal('navigator', { standalone: true })
    expect(start()).toContain('Paste a game link')
    vi.stubGlobal('navigator', { standalone: false })
    expect(start()).not.toContain('Your games')
    vi.stubGlobal('navigator', {})
    expect(start()).not.toContain('Your games')
  })
})

describe('New game', () => {
  const seats = ['red', 'yellow']
  const options = { board: 'Board2MixUp1', factions: seats, seed: 11 } as NewGameOptions
  let assign: ReturnType<typeof vi.fn>

  beforeEach(() => {
    assign = vi.fn()
    vi.stubGlobal('window', { location: { assign } })
  })

  it('leaves an online game, so that nobody else moving in it brings it back', async () => {
    const server = new MemoryStore()
    let socket: { onmessage?: (e: { data: string }) => void } = {}
    vi.stubGlobal('fetch', (url: string, init?: RequestInit) => handle(new Request(url, init), server))
    vi.stubGlobal('location', { href: 'https://arcs.test/' })
    vi.stubGlobal(
      'WebSocket',
      class {
        constructor() {
          socket = this
        }
        close(): void {}
      },
    )
    const game = await server.create(options, seats)
    const token = (seat: string): string => game.seats.find((s) => s.faction === seat)!.seatToken
    // One move before red joins, and one after they have left.
    let play = startGame(options, gameRegistry())
    const move = async (length: number): Promise<string> => {
      if (play.continue.kind !== 'ask') throw new Error('Nobody is asked')
      const action = play.continue.actions[0]!
      const entry = encodeAction(action)
      await server.append(game.gameId, token(play.continue.faction), length, entry, 0)
      play = applyExternal(play, action, gameRegistry())
      return entry
    }
    await move(0)
    await store.joinSession('https://arcs.test', { gameId: game.gameId, seatToken: token('red') })
    expect(store.getSnapshot()).not.toBeNull()

    store.reset()
    socket.onmessage!({ data: JSON.stringify({ from: 1, entries: [await move(1)], takeBacks: 0 }) })
    await vi.advanceTimersByTimeAsync(1000)
    expect(store.getSnapshot()).toBeNull()
    expect(store.sessionLink()).toBeNull()
    // And its address, which a reload would join again.
    expect(assign).toHaveBeenCalledExactlyOnceWith('/')
  })

  it('stays where it is in a local game', () => {
    store.start(options)
    store.reset()
    expect(store.getSnapshot()).toBeNull()
    expect(assign).not.toHaveBeenCalled()
  })
})
