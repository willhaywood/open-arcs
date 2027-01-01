/**
 * Player names on screen (docs/10, "Names"): what a name may be, how it reads in the engine's
 * sentences, and that a named player's color is printed nowhere.
 *
 * The last is a sweep over real games, for the reason `surfaces.test.ts` is one: about sixty places
 * print a player, and a list of them would be missing the one that was forgotten. The whole app is
 * rendered at each kind of question, and at each scoring screen, with every seat named.
 */

import { MemoryStore, handle } from '@arcs/server'
import {
  UNRECORDED_RULES_VERSION,
  applyExternal,
  decodeAction,
  encodeAction,
  recordRulesVersion,
  startGame,
} from '@arcs/engine'
import type { Continue, FactionId, NewGameOptions, RuleResult } from '@arcs/engine'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../src/App.js'
import { NamesForm } from '../src/components/NamesForm.js'
import { sharedOptions } from '../src/components/NewGame.js'
import { SeatBadge } from '../src/components/SeatBadge.js'
import { MultiplayerClient } from '../src/multiplayer/client.js'
import { POLL_MS } from '../src/multiplayer/session.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import {
  cleanNames,
  named,
  namedAsk,
  playerName,
  repeatedName,
  showNames,
  shownNames,
  withNames,
} from '../src/names.js'
import type { PlayerNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'
import { colorName, piecesName } from '../src/theme.js'

// The dialogs are portals, which the server renderer has none of: drawn in place instead.
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }))

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const ALL: PlayerNames = { red: 'Ada', yellow: 'Ben', blue: 'Cleo', white: 'Dev' }
const OPTIONS: NewGameOptions = { board: 'Board4MixUp1', factions: SEATS, seed: 5 }

const show = (names: PlayerNames): void => showNames({ factions: SEATS, names })

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  store.leaveSession()
  store.reset()
  showNames(null)
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('what a name may be', () => {
  it('is trimmed, cut to 16 characters, and left out when blank', () => {
    expect(cleanNames({ red: '  Alex  P ', yellow: '   ', blue: 'Maximilian the Second' }, SEATS)).toEqual({
      red: 'Alex P',
      blue: 'Maximilian the S',
    })
  })

  it('drops one that repeats another seat, and anything that is not a name', () => {
    expect(cleanNames({ red: 'Sam', yellow: 'sam', blue: 'White', green: 'Kim' }, SEATS)).toEqual({ red: 'Sam' })
    for (const raw of [undefined, null, 'Sam', 7, ['Sam'], { red: 7 }]) expect(cleanNames(raw, SEATS)).toEqual({})
  })

  it('finds the seat to change when two are typed the same', () => {
    expect(repeatedName({ red: 'Sam', yellow: 'Kim' }, SEATS)).toBeUndefined()
    expect(repeatedName({ red: 'Sam', blue: ' SAM ' }, SEATS)).toBe('blue')
    expect(repeatedName({ red: 'Blue' }, SEATS)).toBe('red')
    // White is nobody's color in a game of three.
    expect(repeatedName({ red: 'White' }, ['red', 'yellow', 'blue'])).toBeUndefined()
    expect(repeatedName({}, SEATS)).toBeUndefined()
  })
})

describe("a name in the engine's sentences", () => {
  it('changes nothing until somebody has one', () => {
    const text = 'red captured a blue agent by taxing'
    expect(named(text)).toBe(text)
    const cont = startGame(OPTIONS, registry).continue
    expect(namedAsk(cont)).toBe(cont)
  })

  it('stands where the color stood, and says whose a piece is', () => {
    show({ red: 'Alex', blue: 'Sam' })
    const cases = [
      ['red won Tycoon for 5 power', 'Alex won Tycoon for 5 power'],
      ["red destroyed a blue city", "Alex destroyed Sam's city"],
      ["Tax blue's city in 6-Hex", "Tax Sam's city in 6-Hex"],
      ['red lost a red Ship (blue trophy)', "Alex lost Alex's Ship (Sam's trophy)"],
      ['Damage blue City', "Damage Sam's City"],
      ['damaged 1 blue ship, 2 red cities', "damaged 1 ship of Sam's, 2 cities of Alex's"],
      ['On it: 2 red Banners, 1 blue Bunker', "On it: 2 Banners of Alex's, 1 Bunker of Sam's"],
      ['red gives blue Fuel', 'Alex gives Sam Fuel'],
      ['blue gives red an Imperial ship trophy', 'Sam gives Alex an Imperial ship trophy'],
      ['red 5, blue 4', 'Alex 5, Sam 4'],
      // A seat with no name keeps its color, in the same line.
      ['red gives yellow a blue ship trophy', "Alex gives yellow Sam's ship trophy"],
    ]
    for (const [engine, shown] of cases) expect(named(engine!)).toBe(shown)
  })

  it('puts each name in once, whatever it says', () => {
    show({ red: 'big blue', blue: '$& $1' })
    expect(named('red attacks blue')).toBe('big blue attacks $& $1')
  })

  it("names the ask's prompt and labels, and leaves the actions the engine's", () => {
    show(ALL)
    const cont: Continue = {
      kind: 'ask',
      faction: 'red',
      prompt: 'red — Influence',
      actions: [{ type: 'battle/target', faction: 'red', enemy: 'blue', label: 'Attack blue' }],
    }
    const drawn = namedAsk(cont) as Extract<Continue, { kind: 'ask' }>
    expect(drawn.prompt).toBe('Ada — Influence')
    expect(drawn.actions[0]).toEqual({ type: 'battle/target', faction: 'red', enemy: 'blue', label: 'Attack Cleo' })
    expect(encodeAction(drawn.actions[0]!)).toBe(encodeAction(cont.actions[0]!))
  })

  it("names a player's pieces, and leaves the campaign's other colors their own names", () => {
    expect(piecesName('red', 'ships')).toBe('red ships')
    show({ red: 'Alex' })
    expect(piecesName('red', 'ships')).toBe("Alex's ships")
    expect(piecesName('empire', 'ships')).toBe('Imperial ships')
    expect([colorName('red'), colorName('blue'), colorName('empire')]).toEqual(['Alex', 'blue', 'the Empire'])
  })
})

describe('names and the game they are in', () => {
  it('start with a local game, go into its save and come back out of it', () => {
    store.start(withNames(OPTIONS, { red: 'Alex' }))
    expect(playerName('red')).toBe('Alex')
    const json = store.toJSON()!
    store.reset()
    expect(shownNames()).toEqual({})
    store.load(json)
    expect(shownNames()).toEqual({ red: 'Alex' })
  })

  it('can be set, changed and cleared during a local game, which goes on where it was', () => {
    const kept = new Map<string, string>()
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    })
    // A game from before names, some moves in.
    store.start(OPTIONS)
    for (let i = 0; i < 12; i++) {
      const c = store.getSnapshot()!.continue
      if (c.kind === 'ask') void store.apply(c.actions[0]!)
    }
    const before = store.getSnapshot()!

    store.setNames({ red: ' Alex ', blue: 'Sam' })
    expect(shownNames()).toEqual({ red: 'Alex', blue: 'Sam' })
    // Red changes, blue goes back to the color, yellow gets one.
    store.setNames({ red: 'Kim', yellow: 'Jo', blue: '' })
    expect(shownNames()).toEqual({ red: 'Kim', yellow: 'Jo' })
    expect(store.getSnapshot()).toBe(before)

    // A refresh, and then an undo, which replays from the options.
    store.load([...kept.values()][0]!)
    expect(shownNames()).toEqual({ red: 'Kim', yellow: 'Jo' })
    expect(store.getSnapshot()!.state.log).toEqual(before.state.log)
    expect(store.getSnapshot()!.state.journal).toEqual(before.state.journal)
    store.undo()
    expect(store.getSnapshot()!.state.journal).toHaveLength(before.state.journal.length - 1)
    expect(shownNames()).toEqual({ red: 'Kim', yellow: 'Jo' })

    store.setNames({})
    expect(shownNames()).toEqual({})
    expect(JSON.parse(store.toJSON()!).options).not.toHaveProperty('names')
  })

  it('are set in a local game by a form with a box a seat, filled in', () => {
    const app = (): string => renderToStaticMarkup(createElement(App))
    expect(app()).not.toContain('>Names</button>')
    store.start(OPTIONS)
    expect(app()).toContain('>Names</button>')
    show({ red: 'Alex', blue: 'Sam' })
    const form = renderToStaticMarkup(createElement(NamesForm, { seats: SEATS, onSave: () => {}, onClose: () => {} }))
    expect([...form.matchAll(/aria-label="Name for (\w+)"[^>]*? value="(.*?)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ['red', 'Alex'],
      ['yellow', ''],
      ['blue', 'Sam'],
      ['white', ''],
    ])
  })

  it('change nothing in the journal, the log or the state', () => {
    const play = (options: NewGameOptions): RuleResult => {
      store.start(options)
      for (let i = 0; i < 60; i++) {
        const c = store.getSnapshot()!.continue
        if (c.kind !== 'ask') break
        // Through the named ask, as the surfaces send it.
        void store.apply((namedAsk(c) as typeof c).actions[i % c.actions.length]!)
      }
      return store.getSnapshot()!
    }
    const plain = play(OPTIONS)
    const withThem = play(withNames(OPTIONS, ALL))
    expect(plain.state.journal.length).toBe(60)
    expect(withThem.state.journal).toEqual(plain.state.journal)
    expect(withThem.state.log).toEqual(plain.state.log)
  })

  it('stay out of the options a shared game is created with', () => {
    expect(sharedOptions(withNames(OPTIONS, ALL))).not.toHaveProperty('names')
    // And out of any game nobody named: its options are what they were.
    expect(withNames(OPTIONS, {})).toEqual(OPTIONS)
  })
})

/** docs/17 section 7b, against the real server as `multiplayer.test.ts` runs it. */
describe('names in a joined game', () => {
  const API = 'https://arcs.test'

  function serve(): MemoryStore {
    const server = new MemoryStore()
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => handle(new Request(input as string, init), server))
    return server
  }

  it("shows the creator's names on joining, and lets a seat set, change and clear its own", async () => {
    const server = serve()
    const game = await server.create(OPTIONS, SEATS, { red: 'Alex', blue: 'Kim' })
    await store.joinSession(API, { gameId: game.gameId, seatToken: game.seats[2]!.seatToken })
    expect(shownNames()).toEqual({ red: 'Alex', blue: 'Kim' })

    expect(await store.rename(' Sam ')).toMatchObject({ ok: true })
    expect(shownNames()).toEqual({ red: 'Alex', blue: 'Sam' })
    // A save of a joined game has the names in it, though the server keeps them out of the options.
    expect(JSON.parse(store.toJSON()!)).toMatchObject({ options: { names: { red: 'Alex', blue: 'Sam' } } })
    expect((await server.read(game.gameId, 0))?.options).toEqual(OPTIONS)

    expect(await store.rename('')).toMatchObject({ ok: true })
    expect(shownNames()).toEqual({ red: 'Alex' })

    // The whole table's names are a local game's to set: here each seat sets its own.
    expect(renderToStaticMarkup(createElement(App))).not.toContain('>Names</button>')
    store.setNames({ red: 'Sam' })
    expect(shownNames()).toEqual({ red: 'Alex' })
  })

  it("refuses another player's name, an offensive one, and a spectator", async () => {
    const server = serve()
    const game = await server.create(OPTIONS, SEATS, { red: 'Alex' })
    await store.joinSession(API, { gameId: game.gameId, seatToken: game.seats[2]!.seatToken })
    expect(await store.rename('alex')).toEqual({ ok: false, reason: 'taken' })
    expect(await store.rename('Yellow')).toEqual({ ok: false, reason: 'taken' })
    expect(await store.rename('sh1t')).toEqual({ ok: false, reason: 'offensive' })
    expect(shownNames()).toEqual({ red: 'Alex' })

    await store.joinSession(API, { gameId: game.gameId })
    await expect(store.rename('Sam')).rejects.toThrow('spectator')
    expect((await server.read(game.gameId, 0))?.names).toEqual({ red: 'Alex' })
  })

  it('tells the creator which name the server refused', async () => {
    serve()
    const client = new MultiplayerClient(API)
    // The message is what the New Game screen shows, so it is a sentence and not a status.
    await expect(client.create(OPTIONS, SEATS, { red: 'Alex', white: 'sh1t' })).rejects.toThrow(
      /^The name for white isn't allowed$/,
    )
    expect((await client.create(OPTIONS, SEATS, { red: 'Alex' })).seats).toHaveLength(4)
  })

  it("hears of another seat's name on the next read, and leaves the game where it was", async () => {
    const server = serve()
    const game = await server.create(OPTIONS, SEATS)
    await store.joinSession(API, { gameId: game.gameId, seatToken: game.seats[2]!.seatToken })
    const before = store.getSnapshot()
    const { generation } = store
    let redraws = 0
    const stop = store.subscribe(() => (redraws += 1))

    await server.rename(game.gameId, game.seats[0]!.seatToken, 'Alex')
    await vi.advanceTimersByTimeAsync(POLL_MS * 3)
    stop()
    expect(shownNames()).toEqual({ red: 'Alex' })
    // Told once, not at every read; and the position is the same object, so nothing was replayed.
    expect(redraws).toBe(1)
    expect(store.getSnapshot()).toBe(before)
    expect(store.generation).toBe(generation)
  })

  it('goes by color when the server is older than names', async () => {
    const server = serve()
    const game = await server.create(OPTIONS, SEATS, { red: 'Alex' })
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const { names: _names, ...old } = (await (await handle(new Request(input as string, init), server)).json()) as Record<string, unknown>
      return new Response(JSON.stringify(old))
    })
    await store.joinSession(API, { gameId: game.gameId })
    expect(shownNames()).toEqual({})
    expect(playerName('red')).toBe('red')
  })

  it('is offered to a seat and to nobody else', () => {
    const badge = (view: SeatView): string =>
      renderToStaticMarkup(createElement(SeatBadge, { view, waiting: ['red'], onRename: async () => ({ ok: true, names: {} }) }))
    expect(badge({ kind: 'seat', faction: 'blue' })).toContain('Set your name')
    expect(badge({ kind: 'spectator' })).not.toContain('<button')
    expect(badge({ kind: 'hotseat' })).toBe('')
    show({ red: 'Alex', blue: 'Sam' })
    const named = badge({ kind: 'seat', faction: 'blue' })
    expect(named).toContain('Sam')
    expect(named).toContain('Change your name')
    expect(named).toContain('waiting for Alex')
  })
})

describe("a named player's color", () => {
  const SAVES = join(import.meta.dirname, '..', '..', '..', 'saves')
  const inFolder = (folder: string): string[] =>
    readdirSync(join(SAVES, folder)).filter((n) => n.endsWith('.json')).map((n) => join(SAVES, folder, n))

  /** Everything a player can read in some markup: its text, and what hovering or a reader says. */
  function readable(markup: string): string[] {
    const attributes = [...markup.matchAll(/ (?:title|alt|aria-label|data-tip|placeholder)="([^"]*)"/g)].map((m) => m[1]!)
    return [...attributes, ...markup.replace(/<[^>]*>/g, '\n').split('\n')]
  }

  type Played = { options: NewGameOptions; journal: readonly string[] }
  /** A save, under the rules loading it gives it: `store.start` would record the newest. */
  function saved(file: string): Played {
    const { options, journal } = JSON.parse(readFileSync(file, 'utf8')) as Played
    return { options: { rulesVersion: UNRECORDED_RULES_VERSION, ...options }, journal }
  }

  /** A base game played to its end by a walk through its options: no checked-in save has one. */
  function finished(): Played {
    const played = recordRulesVersion(OPTIONS)
    let r = startGame(played, registry)
    let pick = 17
    for (let i = 0; i < 20_000 && r.continue.kind === 'ask'; i++) {
      const onward = r.continue.actions.filter((a) => !['action/back', 'battle/cancel', 'action/skip'].includes(a.type))
      const options = onward.length > 0 ? onward : r.continue.actions
      pick = (Math.imul(pick, 1103515245) + 12345) >>> 0
      r = applyExternal(r, options[(pick >>> 8) % options.length]!, registry)
    }
    return { options: played, journal: r.state.journal }
  }

  /** The app at each kind of question in a game, and at each scoring screen, once per kind. */
  function colorsIn({ options, journal }: Played, seen: Set<string>): string[] {
    // Stepped by hand, not through `apply`, which would write an autosave at every action.
    store.start(withNames(options, ALL))
    Object.assign(store, { result: startGame(options, registry) })
    const found: string[] = []
    // A color nobody plays has no name to go by: the Conspirator always has tokens of all four.
    const played = new RegExp(`\\b(${options.factions.join('|')})\\b`, 'i')
    const look = (): void => {
      const c = store.getSnapshot()!.continue
      const asked = c.kind === 'ask' ? [...new Set(c.actions.map((a) => a.type))].sort().join() : c.kind
      const kind = `${store.interlude?.kind ?? ''}|${asked}`
      if (seen.has(kind)) return
      seen.add(kind)
      const markup = renderToStaticMarkup(createElement(App))
      for (const text of readable(markup)) {
        if (played.test(text)) found.push(`${kind.slice(0, 80)}: ${text.slice(0, 160)}`)
      }
    }
    look()
    for (const entry of journal) {
      const prev = store.getSnapshot()!
      Object.assign(store, { result: applyExternal(prev, decodeAction(entry), registry), interlude: null })
      ;(store as unknown as { detectInterlude: (p: RuleResult) => void }).detectInterlude(prev)
      look()
    }
    return found
  }

  it('is printed nowhere in the app', { timeout: 300_000 }, () => {
    vi.stubGlobal('document', { body: {} })
    // The renderer warns of every layout effect it skips, hundreds of times over.
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const seen = new Set<string>()
    const games = [finished(), ...['lore', 'vox', 'campaigns'].flatMap(inFolder).map(saved)]
    const found = games.flatMap((game) => colorsIn(game, seen))
    // The sweep reached the game's questions, and the screens between chapters, acts and games.
    expect(seen.size).toBeGreaterThan(200)
    expect(new Set([...seen].map((k) => k.split('|')[0]))).toEqual(new Set(['', 'chapter', 'actOver', 'gameOver']))
    expect([...new Set(found)]).toEqual([])
  })
})
