/**
 * Several players asked at once (`Ask.also`), in a joined game: a campaign's fate choices, and at a
 * Summit whether each has anything to offer. Each is shown their own and may answer first, two
 * answers at the same moment both count, and everyone is told who is still choosing.
 *
 * The games are played against `handle` and `MemoryStore`, so what counts is the server's own answer.
 */

import { campaignOptions, campaignState } from '@arcs/campaign'
import { applyExternal, asksOf, decodeAction, encodeAction, startGame } from '@arcs/engine'
import type { Action, Ask, FactionId, RuleResult } from '@arcs/engine'
import { MemoryStore, PING_DELAY, handle } from '@arcs/server'
import { readFileSync } from 'node:fs'
import { join as path } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { Choosing } from '../src/components/Choosing.js'
import { SeatBadge } from '../src/components/SeatBadge.js'
import { summarize } from '../src/multiplayer/games.js'
import { canAct, viewFor, waitedOn } from '../src/multiplayer/seat.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { POLL_MS } from '../src/multiplayer/session.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

const API = 'https://arcs.test'
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const OPTIONS = campaignOptions({ factions: SEATS, seed: 3, drawFates: true })
const registry = gameRegistry()

const seat = (faction: FactionId): SeatView => ({ kind: 'seat', faction })
const HOTSEAT: SeatView = { kind: 'hotseat' }
const WATCHING: SeatView = { kind: 'spectator' }

/** What `faction` may choose between in `r`. */
const choices = (r: RuleResult, faction: FactionId): readonly Action[] =>
  asksOf(r.continue).find((ask) => ask.faction === faction)?.actions ?? []
const start = startGame(OPTIONS, registry)
const choose = (r: RuleResult, faction: FactionId): RuleResult => applyExternal(r, choices(r, faction)[0]!, registry)

describe('what each player is shown', () => {
  it('is their own choice, whoever else is still choosing', () => {
    for (const faction of SEATS) {
      expect(canAct(start.continue, seat(faction))).toBe(true)
      const shown = viewFor(start.continue, seat(faction)) as Ask
      expect(shown.faction).toBe(faction)
      expect(shown.actions).toEqual(choices(start, faction))
      expect(shown.also).toBeUndefined()
    }
  })

  it('is nothing of the others, once theirs is made or if they only watch', () => {
    const after = choose(start, 'red')
    expect(canAct(after.continue, seat('red'))).toBe(false)
    for (const view of [seat('red'), WATCHING]) {
      expect(viewFor(after.continue, view)).toMatchObject({ faction: 'yellow', actions: [] })
      expect(JSON.stringify(viewFor(after.continue, view))).not.toContain('keep-fate')
    }
  })

  it('is the first choice on one screen, where they are made one at a time', () => {
    expect(viewFor(start.continue, HOTSEAT)).toMatchObject({ faction: 'red', actions: choices(start, 'red') })
    expect(waitedOn(start.continue, HOTSEAT)).toEqual(['red'])
    expect(viewFor(start.continue, HOTSEAT, ['red'])).toMatchObject({ faction: 'red', actions: [] })
  })
})

describe('who is waited on', () => {
  const badge = (r: RuleResult, view: SeatView): string =>
    renderToStaticMarkup(
      createElement(SeatBadge, { view, waiting: waitedOn(r.continue, view), onRename: async () => ({ ok: true, names: {} }) }),
    )

  it('is named beside the seat, all of them', () => {
    const after = choose(start, 'red')
    expect(badge(after, seat('red'))).toContain('waiting for yellow, blue')
    expect(badge(after, seat('blue'))).toContain('your turn')
    expect(badge(after, WATCHING)).toContain('yellow, blue to play')
    expect(badge(choose(after, 'yellow'), seat('red'))).toContain('waiting for blue<')
  })

  it('is a token each in the bar, with their names', () => {
    const html = renderToStaticMarkup(createElement(Choosing, { players: ['red', 'blue'] }))
    expect(html).toContain('aria-label="Choosing: red, blue"')
    expect(html.match(/class="po-place"[^>]*>./g)!.map((token) => token.at(-1))).toEqual(['R', 'B'])
  })

  it("is named in the list of a player's games", () => {
    const journal = choose(start, 'red').state.journal
    const turn = (entries: readonly string[], yourFaction: string): string =>
      summarize({ options: OPTIONS, entries, length: entries.length, yourFaction, names: { blue: 'Alex' } }).turn
    expect(turn([], 'red')).toBe('Your turn')
    expect(turn(journal, 'blue')).toBe('Your turn')
    expect(turn(journal, 'red')).toBe('Waiting for Yellow, Alex')
    expect(turn(choose(choose(start, 'red'), 'yellow').state.journal, 'red')).toBe("Alex's turn")
  })
})

let server: MemoryStore
let game: Awaited<ReturnType<MemoryStore['create']>>
let told: string[]
/** Run just before the server hears the page's next append, as another player's would be. */
let first: (() => Promise<void>) | undefined

/** A game on a server, `opening` already played. */
async function serve(options: unknown, seats: readonly FactionId[], opening: readonly string[] = []): Promise<void> {
  told = []
  first = undefined
  server = new MemoryStore({ key: 'public-key', send: async (device) => told.push(device.endpoint) > 0 })
  game = await server.create(options, seats)
  for (const [i, entry] of opening.entries()) {
    const sent = await server.append(game.gameId, token(String(decodeAction(entry)['faction'])), i, entry, 0)
    if (!sent.ok) throw new Error(`entry ${i} was refused`)
  }
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input as string, init)
    if (request.url.endsWith('/actions') && first !== undefined) {
      const other = first
      first = undefined
      await other()
    }
    return handle(request, server)
  })
}
function close(): void {
  store.leaveSession()
  store.reset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
}

const token = (faction: string): string => game.seats.find((s) => s.faction === faction)!.seatToken
const join = (faction: string): Promise<void> => store.joinSession(API, { gameId: game.gameId, seatToken: token(faction) })
const entries = async (): Promise<readonly string[]> => (await server.read(game.gameId, 0))!.entries
const now = (): RuleResult => store.getSnapshot()!
/** A device of each of `seats`, to be told when it is their turn. */
async function devices(seats: readonly FactionId[]): Promise<void> {
  for (const faction of seats) {
    const device = { endpoint: faction, p256dh: 'k', auth: 'a', site: API, gameId: game.gameId }
    await server.notify(game.gameId, token(faction), device, true)
  }
}

describe('a joined game', () => {
  beforeEach(() => serve(OPTIONS, SEATS))
  afterEach(close)

  /** Another player's choice, straight to the server. */
  const theirs = async (faction: FactionId): Promise<void> => {
    const { length, takeBacks } = (await server.read(game.gameId, 0))!
    const entry = encodeAction(choices(start, faction)[0]!)
    expect((await server.append(game.gameId, token(faction), length, entry, takeBacks)).ok).toBe(true)
  }

  it('takes an answer before that of a player who is asked first', async () => {
    await join('blue')
    await store.apply(choices(now(), 'blue')[0]!)
    expect(await entries()).toEqual([encodeAction(choices(start, 'blue')[0]!)])
    expect(asksOf(now().continue).map((ask) => ask.faction)).toEqual(['red', 'yellow'])
  })

  it('keeps both of two answers made at the same moment', async () => {
    await join('blue')
    const mine = choices(now(), 'blue')[1]!
    first = () => theirs('yellow')
    await store.apply(mine)
    expect(await entries()).toEqual([encodeAction(choices(start, 'yellow')[0]!), encodeAction(mine)])
    expect(now().state.journal).toEqual(await entries())
    expect(asksOf(now().continue).map((ask) => ask.faction)).toEqual(['red'])
  })

  it('keeps the last answer too, when it meets the one before it', async () => {
    await theirs('red')
    await join('blue')
    first = () => theirs('yellow')
    await store.apply(choices(now(), 'blue')[1]!)
    expect(await entries()).toHaveLength(3)
    expect(campaignState(now().state).fateDraw).toEqual({})
  })

  it('sends nothing again that was already answered on another device', async () => {
    await join('blue')
    first = () => theirs('blue')
    await store.apply(choices(now(), 'blue')[1]!)
    expect(await entries()).toEqual([encodeAction(choices(start, 'blue')[0]!)])
    expect(now().state.journal).toEqual(await entries())
  })

  it('lets a choice be taken back while others choose, and not once they have all been shown', async () => {
    await join('yellow')
    await store.apply(choices(now(), 'yellow')[0]!)
    expect(store.undoBlocked()).toBeUndefined()
    await store.undo()
    expect(await entries()).toEqual([])

    await theirs('red')
    await theirs('blue')
    await store.joinSession(API, { gameId: game.gameId, seatToken: token('yellow') })
    await store.apply(choices(now(), 'yellow')[0]!)
    expect(store.canUndo()).toBe(false)
  })

  it('does not say which fate was taken back', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    await join('red')
    await theirs('yellow')
    await server.undo(game.gameId, token('yellow'), 1, 0)
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(store.takeBackNotices().map(({ taken }) => [taken.faction, taken.label])).toEqual([['yellow', 'a secret choice']])
  })

  it('tells each of the others once that they are waited on', async () => {
    vi.useFakeTimers()
    await devices(SEATS)
    await join('blue')
    await store.apply(choices(now(), 'blue')[0]!)
    await vi.advanceTimersByTimeAsync(PING_DELAY)
    expect(told.splice(0).sort()).toEqual(['red', 'yellow'])
    await join('red')
    await store.apply(choices(now(), 'red')[0]!)
    await vi.advanceTimersByTimeAsync(PING_DELAY)
    expect(told).toEqual([])
  })
})

describe("a Summit's Negotiations in a joined game", () => {
  const TABLE: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
  /** A campaign as its first Summit opens: the floor is blue's, and white, red and yellow are asked too. */
  const SUMMIT = JSON.parse(
    readFileSync(path(import.meta.dirname, '../../../saves/campaigns/magnate-summit-export.json'), 'utf8'),
  ) as { options: unknown; journal: string[] }

  beforeEach(() => serve(SUMMIT.options, TABLE, SUMMIT.journal))
  afterEach(close)

  const asked = (): FactionId[] => asksOf(now().continue).map((ask) => ask.faction)
  /** What the page asks `faction`, by its button. */
  const button = (faction: FactionId, label: string): Action => {
    const pick = choices(now(), faction).find((a) => a['label'] === label)
    if (pick === undefined) throw new Error(`${faction} is not offered ${label}`)
    return pick
  }
  /** Another player says `label`, straight to the server. */
  const theirs = async (faction: FactionId, label: string): Promise<void> => {
    const { length, takeBacks } = (await server.read(game.gameId, 0))!
    expect((await server.append(game.gameId, token(faction), length, encodeAction(button(faction, label)), takeBacks)).ok).toBe(true)
  }

  it('lets each player say they are done before the floor reaches them', async () => {
    await join('red')
    expect(asked()).toEqual(['blue', 'white', 'red', 'yellow'])
    expect((viewFor(now().continue, seat('red')) as Ask).actions.map((a) => a['label'])).toEqual(["I'm done", 'Stay in'])
    await store.apply(button('red', "I'm done"))
    expect(asked()).toEqual(['blue', 'white', 'yellow'])
    // Then they watch whoever has the floor.
    expect(canAct(now().continue, seat('red'))).toBe(false)
    expect(viewFor(now().continue, seat('red'))).toMatchObject({ faction: 'blue', prompt: 'The Summit: you have the floor' })
  })

  it('keeps a deal being drawn up as others say they are done', async () => {
    await join('blue')
    await store.apply(button('blue', 'Offer white a deal'))
    const add = choices(now(), 'blue').find((a) => a.type === 'campaign/summit-add')!
    first = () => theirs('red', "I'm done")
    await store.apply(add)
    expect(campaignState(now().state).summit).toMatchObject({ deal: { by: 'blue', items: [add['item']] }, done: ['red'] })
    expect(now().state.journal).toEqual(await entries())
    expect(await entries()).toHaveLength(SUMMIT.journal.length + 3)
  })

  it('counts both of two players who say so at the same moment, and the Summit ends on the last pass', async () => {
    await join('white')
    first = () => theirs('yellow', "I'm done")
    await store.apply(button('white', "I'm done"))
    expect(asked()).toEqual(['blue', 'red'])
    await theirs('red', "I'm done")
    await join('blue')
    await store.apply(button('blue', 'Pass'))
    expect(campaignState(now().state).summit).toBeUndefined()
    expect(now().state.log).toContain('The Summit ended')
  })

  it('takes one as their floor, if it reaches them as they say so', async () => {
    await join('white')
    first = () => theirs('blue', 'Pass')
    await store.apply(button('white', "I'm done"))
    expect(campaignState(now().state).summit).toMatchObject({ done: ['white'], quiet: 2 })
    expect(asked()[0]).toBe('red')
  })

  it('tells each player once, and not again when the floor is theirs', async () => {
    vi.useFakeTimers()
    await devices(TABLE)
    await join('white')
    await store.apply(button('white', 'Stay in'))
    await vi.advanceTimersByTimeAsync(PING_DELAY)
    expect(told.splice(0).sort()).toEqual(['blue', 'red', 'yellow'])
    await join('red')
    await store.apply(button('red', 'Stay in'))
    await vi.advanceTimersByTimeAsync(PING_DELAY)
    expect(told).toEqual([])
  })
})
