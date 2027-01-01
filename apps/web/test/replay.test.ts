/**
 * The replay of what the others did while a joined game's player was away (docs/10 section 2ba).
 * A recorded campaign is played on the server, and this browser holds red's seat.
 */

import { readFileSync } from 'node:fs'

import { MemoryStore, actorOf, handle } from '@arcs/server'
import { applyExternal, decodeAction, startGame } from '@arcs/engine'
import type { FactionId, GameState, NewGameOptions, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { App } from '../src/App.js'
import { ReplayBar, ReplayTurns } from '../src/components/Replay.js'
import { isShown, isTold, moveOf, takenBy } from '../src/move-events.js'
import type { Move } from '../src/move-events.js'
import { named, showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { beatsAfter, beatsSinceTurn, dwell, turnsOf } from '../src/replay.js'
import type { Beat } from '../src/replay.js'
import { MARK_GAP, MOST_WAITING, store } from '../src/store.js'

const API = 'https://arcs.test'
const registry = gameRegistry()

interface Saved {
  readonly options: NewGameOptions
  readonly journal: string[]
}
const saved = (name: string): Saved =>
  JSON.parse(readFileSync(new URL(`../../../saves/campaigns/${name}.json`, import.meta.url), 'utf8'))

/** Every position of a save, the first before any action, and every action as a move. */
function played({ options, journal }: Saved): { at: readonly RuleResult[]; moves: readonly Move[] } {
  const at = [startGame(options, registry)]
  const moves = journal.map((entry) => {
    const prev = at.at(-1)!
    const action = decodeAction(entry)
    const next = applyExternal(prev, action, registry)
    at.push(next)
    return moveOf(takenBy(prev, action)!, action, prev, next)
  })
  return { at, moves }
}

const game = saved('act-two-chapter-one')
const { options, journal } = game
const { at, moves } = played(game)
const saidIn = (beats: readonly Beat[]): string[] => beats.flatMap((b) => b.lines)
const toldIn = (some: readonly Move[]): string[] => some.filter(isTold).flatMap((m) => m.lines)
const isMarked = (m: Move): boolean => isTold(m) && isShown(m)
const roundOf = ({ act, chapter, round }: GameState): string => `${act}/${chapter}/${round}`

/** After red's own move at `mine`, the `away` actions by the others until red's next. */
const { mine, away } = ((): { mine: number; away: number } => {
  for (let i = 60; i < moves.length; i++) {
    if (moves[i]!.faction !== 'red') continue
    let n = 0
    while (moves[i + 1 + n] !== undefined && moves[i + 1 + n]!.faction !== 'red') n++
    if (toldIn(moves.slice(i + 1, i + 1 + n)).length > 5) return { mine: i, away: n }
  }
  throw new Error('no such wait in the save')
})()
const from = mine + 1
const end = from + away
const missedBeats = beatsAfter(options, journal.slice(0, end), from, registry)

describe('the beats of a replay', () => {
  it.each(['act-two-chapter-one', 'pathfinder-search', 'conspirator-guess', 'crises-heavy-fates'])(
    'are each a position the game was in, and say all that its log does: %s',
    (name) => {
      const save = saved(name)
      const { at: positions, moves: all } = played(save)
      const beats = beatsAfter(save.options, save.journal, 0, registry)
      expect(saidIn(beats)).toEqual(toldIn(all))
      const journals = new Set(positions.map((p) => p.state.journal.length))
      let last = -1
      for (const b of beats) {
        const n = b.result.state.journal.length
        expect(journals.has(n)).toBe(true)
        expect(n).toBeGreaterThan(last)
        expect(JSON.stringify(b.result.state)).toBe(JSON.stringify(positions[n]!.state))
        last = n
      }
    },
  )

  it("have what shows nowhere with the same player's move before it, and a player's first by itself", () => {
    const beats = beatsAfter(options, journal, 0, registry)
    expect(beats.some((b) => b.lines.length > 1)).toBe(true)
    // What is marked is never lost in another's beat.
    expect(beats.filter(isShown).map((b) => b.action)).toEqual(moves.filter(isMarked).map((m) => m.action))
    // A pass has no mark, and is still that player's move.
    beats.forEach((b, i) => {
      if (i > 0 && beats[i - 1]!.faction !== b.faction) expect(b.lines.length).toBeGreaterThan(0)
    })
    const lines = toldIn(moves.filter((m) => m.faction === 'yellow'))
    expect(saidIn(beats.filter((b) => b.faction === 'yellow'))).toEqual(lines)
  })

  it.each(['red', null] as const)('since a turn begin where it ended, and end with somebody else: %s', (seat) => {
    const theirs = (m: Move): boolean => m.faction !== seat && isTold(m)
    const endedAt = (i: number): boolean =>
      seat === null
        ? roundOf(at[i]!.state) !== roundOf(at[i + 1]!.state)
        : at[i]!.state.current === seat && at[i + 1]!.state.current !== seat
    for (const upTo of [end, end + 1, Math.floor(journal.length / 2), journal.length]) {
      let first = 0
      for (let i = 0; i < upTo; i++) if (endedAt(i) && moves.slice(i + 1, upTo).some(theirs)) first = i + 1
      let last = upTo
      while (!theirs(moves[last - 1]!)) last--
      const said = saidIn(beatsSinceTurn(options, journal.slice(0, upTo), seat, registry))
      expect(said.length).toBeGreaterThan(0)
      expect(said).toEqual(toldIn(moves.slice(first, last)))
    }
    // Red's own move changes nothing: what is replayed is still what the others did before it.
    expect(saidIn(beatsSinceTurn(options, journal.slice(0, end + 1), 'red', registry))).toEqual(
      saidIn(beatsSinceTurn(options, journal.slice(0, end), 'red', registry)),
    )
  })

  it('since a turn are those before it until somebody else has moved', () => {
    // Red's turn is the last of an act, and red is the first to choose a fate for the next one.
    const save = saved('kept-believer-doctrine')
    const { at: positions, moves: all } = played(save)
    const isTurn = (i: number): boolean => positions[i]?.state.current === 'red'
    const chosen = all.findIndex(
      (m, i) => m.faction === 'red' && m.action.type === 'campaign/choose-fate' && isTurn(i - 1),
    )
    expect(isTurn(chosen)).toBe(false)
    const since = (upTo: number): string[] =>
      saidIn(beatsSinceTurn(save.options, save.journal.slice(0, upTo), 'red', registry))
    expect(since(chosen).length).toBeGreaterThan(0)
    expect(since(chosen + 1)).toEqual(since(chosen))
  })

  it('take longer the more there is to read, up to a point', () => {
    const beat = missedBeats[0]!
    const of = (n: number): number => dwell({ ...beat, lines: Array.from({ length: n }, () => 'x') })
    expect(of(2)).toBeGreaterThan(of(1))
    expect(of(40)).toBe(of(20))
  })
})

describe('the turns of a replay', () => {
  const SAVES = ['act-two-chapter-one', 'pathfinder-search', 'conspirator-guess', 'crises-heavy-fates']

  it.each(SAVES)('have every beat once and in order, each under who made it and in its round: %s', (name) => {
    const save = saved(name)
    const beats = beatsAfter(save.options, save.journal, 0, registry)
    const turns = turnsOf(beats)
    const listed = turns.flatMap((t) => t.beats)
    expect(listed.map((b) => b.at)).toEqual(beats.map((_, i) => i))
    expect(listed.every((b) => b.beat === beats[b.at])).toBe(true)
    turns.forEach((turn, i) => {
      const last = turns[i - 1]
      const round = roundOf(turn.before)
      for (const { beat } of turn.beats) expect([beat.faction, roundOf(beat.before)]).toEqual([turn.faction, round])
      expect(turn.opens).toBe(last === undefined || roundOf(last.before) !== round)
      // A player's beats in a row are one turn, unless a round ended between them.
      if (last?.faction === turn.faction) expect(turn.opens).toBe(true)
    })
    expect(turns.some((t) => t.beats.length > 1 && !t.opens)).toBe(true)
  })

  it('begin again in the same round of a later chapter, or of a later act', () => {
    const beat = missedBeats[0]!
    const later = (more: Partial<GameState>): Beat => ({ ...beat, before: { ...beat.before, ...more } })
    const { act, chapter } = beat.before
    expect(turnsOf([beat, beat])).toHaveLength(1)
    expect(turnsOf([beat, later({ chapter: chapter + 1 })]).map((t) => t.opens)).toEqual([true, true])
    expect(turnsOf([beat, later({ act: (act + 1) as typeof act })]).map((t) => t.opens)).toEqual([true, true])
  })

  it.each(SAVES)('have nothing of one round in a beat of another: %s', (name) => {
    const save = saved(name)
    const { at: positions, moves: all } = played(save)
    let i = 0
    for (const beat of beatsAfter(save.options, save.journal, 0, registry)) {
      expect(beat.before.journal.length).toBeLessThan(beat.result.state.journal.length)
      for (; i < beat.result.state.journal.length; i++) {
        if (isTold(all[i]!)) expect(roundOf(positions[i]!.state)).toBe(roundOf(beat.before))
      }
    }
  })

  describe('as they are listed', () => {
    const beats = beatsAfter(options, journal, 0, registry)
    const list = (n: number): string =>
      renderToStaticMarkup(createElement(ReplayTurns, { replay: { beats, at: n, playing: false } }))
    const text = (html: string): string => html.replace(/<[^>]*>/g, '')
    const rows = (html: string): string[] => html.match(/<button[\s\S]*?<\/button>/g)!

    afterEach(() => showNames(null))

    it('are a heading for each round and player, with a button for each move', () => {
      const html = list(0)
      const turns = turnsOf(beats)
      const count = (cls: string): number => html.split(`class="${cls}"`).length - 1
      expect(count('rt-move')).toBe(beats.length)
      expect(count('rt-turn')).toBe(turns.length)
      expect(count('rt-round')).toBe(turns.filter((t) => t.opens).length)
      const { chapter, round } = beats[0]!.before
      expect(text(html)).toMatch(new RegExp(`^Chapter ${chapter} · Round ${round}${turns[0]!.faction}`))
    })

    it('have the one on the board lit, and no other', () => {
      for (const n of [0, 7, beats.length - 1]) {
        const lit = rows(list(n)).map((row) => row.includes('aria-current="step"'))
        expect(lit.filter(Boolean)).toHaveLength(1)
        expect(lit[n]).toBe(true)
      }
    })

    it("leave out the name a move's lines are under, and give everyone else's", () => {
      showNames({ factions: options.factions, names: { red: 'Alex', yellow: 'Sam' } })
      const html = rows(list(0))
      const escaped = (line: string): string => line.replace(/'/g, '&#x27;').replace(/"/g, '&quot;')
      let own = 0
      let others = 0
      beats.forEach(({ faction, lines }, i) => {
        const said = lines.map((line) => {
          const isOwn = line.startsWith(`${faction} `)
          if (isOwn) own++
          else if (/^(red|yellow|blue|white) /.test(line)) others++
          return named(isOwn ? line.slice(faction.length + 1) : line)
        })
        expect(html[i]!.match(/<span>[^<]*/g)!.map((s) => s.slice(6))).toEqual(said.map(escaped))
      })
      expect(own).toBeGreaterThan(0)
      expect(others).toBeGreaterThan(0)
    })
  })

  it('are opened and closed from the bar, which says which they are', () => {
    const replay = { beats: missedBeats, at: 0, playing: false }
    const button = (listed: boolean): string =>
      /<button[^>]*replay-list-toggle[^>]*>/.exec(
        renderToStaticMarkup(createElement(ReplayBar, { replay, listed, onList: () => {} })),
      )![0]
    expect(button(false)).toContain('aria-expanded="false"')
    expect(button(true)).toContain('aria-expanded="true"')
  })

  it('are closed until asked for, and have the room of a tab on a phone', () => {
    const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
    const app = read('../src/App.tsx')
    expect(app).toContain('const [turnsOpen, setTurnsOpen] = useState(false)')
    expect(app).toContain('{replay !== null && turnsOpen ? <ReplayTurns replay={replay} /> : null}')
    // A tab shows what it is for, so it closes them.
    expect(app).toMatch(/onTab=\{\(t\) => \{[^}]*\}\)[^}]*setTurnsOpen\(false\)/)
    const places = [...read('../src/styles.css').matchAll(/\.replay-turns \{\s*grid-area: (\w+);/g)].map((m) => m[1])
    expect(places).toEqual(['ambitions', 'rest'])
  })
})

describe('the bar of a replay', () => {
  it('is at the foot of the window with the boards above it, so that what they do cannot move it', () => {
    const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8')
    const at = /\n@media \(min-width: 641px\) and \(min-height: 501px\)[^{]*\{\n  \.replay-bar \{/.exec(styles)?.index ?? -1
    expect(at).toBeGreaterThan(-1)
    const wide = styles.slice(at, styles.indexOf('\n}', at))
    // Out of the grid's flow, at the bottom of its last row.
    expect(wide).toMatch(/grid-area: boards;\s*position: absolute;\s*inset: auto 0 0;\s*height: 96px;/)
    expect(wide).toMatch(/\.board-col:has\(\.replay-bar\) \.player-boards \{\s*top: calc\(-96px - 10px\);/)
    // Every layout has the hand's row over the boards', as high as the bar, and the same gap.
    const rows = [...styles.matchAll(/grid-template-rows: minmax\(var\(--map-min\), 1fr\)(.*);/g)].map((m) => m[1]!)
    expect(rows.length).toBeGreaterThan(1)
    for (const row of rows) expect(row).toMatch(/ 96px minmax\(0, auto\)$/)
    expect(/\n\.board-col \{[\s\S]*?\n\}/.exec(styles)![0]).toContain('gap: 10px;')
    // A phone's is over the tabs.
    expect(styles).toMatch(/\.replay-offer,\s*\.replay-bar \{\s*grid-area: replay;/)
  })
})

let server: MemoryStore
let gameId: string
let token: (faction: string) => string
let sent: string[]
let takenBack: number
let page: { hidden: boolean }

beforeEach(async () => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  })
  page = { hidden: false }
  vi.stubGlobal('document', page)
  server = new MemoryStore()
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
    handle(new Request(input as string, init), server),
  )
  const created = await server.create(options, options.factions)
  gameId = created.gameId
  token = (faction) => created.seats.find((s) => s.faction === faction)!.seatToken
  sent = []
  takenBack = 0
  vi.useFakeTimers()
})

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The game goes on, as far as the save's first `upTo` actions. */
async function play(upTo: number): Promise<void> {
  while (sent.length < upTo) {
    const entry = journal[sent.length]!
    const seat = token(actorOf(entry) ?? options.factions[0]!)
    expect((await server.append(gameId, seat, sent.length, entry, takenBack)).ok).toBe(true)
    sent.push(entry)
  }
}

const open = (faction: FactionId | null = 'red'): Promise<void> =>
  store.joinSession(API, faction === null ? { gameId } : { gameId, seatToken: token(faction) })
const session = (): { poll(): Promise<void> } => (store as unknown as { session: { poll(): Promise<void> } }).session
/** As a page that is closed: the browser keeps what it kept. */
const close = (): void => store.leaveSession()
const offered = (): string[] | undefined => (store.missed === null ? undefined : saidIn(store.missed.beats))

describe('the offer of a replay', () => {
  it('is of what the others did since the player last looked, until it is closed', async () => {
    await play(from + 3)
    await open()
    store.here()
    expect(store.missed?.since).not.toBe('looked')
    store.dismissMissed()
    close()

    await play(end - 1)
    await open()
    expect(store.missed?.since).toBe('looked')
    expect(offered()).toEqual(toldIn(moves.slice(from + 3, end - 1)))
    // Neither watched nor closed: it is there again, with what has been done since.
    close()
    await play(end)
    await open()
    expect(offered()).toEqual(toldIn(moves.slice(from + 3, end)))
    store.dismissMissed()
    expect(store.missed).toBeNull()
    close()
    await open()
    expect(store.missed).toBeNull()
  })

  it("begins at the player's own last move in a browser that has not seen the game", async () => {
    await play(end)
    await open()
    expect(store.missed?.since).toBe('moved')
    expect(offered()).toEqual(toldIn(moves.slice(from, end)))
  })

  it("begins at the player's own last move if that is later than this browser's last look", async () => {
    await play(mine)
    await open()
    store.dismissMissed()
    close()
    await play(end)
    await open()
    expect(store.missed?.since).toBe('moved')
    expect(offered()).toEqual(toldIn(moves.slice(from, end)))
  })

  it('is made to a spectator who has been here before, and to no other', async () => {
    await play(from)
    await open(null)
    expect(store.missed).toBeNull()
    close()
    await play(end)
    await open(null)
    expect(offered()).toEqual(toldIn(moves.slice(from, end)))
  })

  it('goes with a move of their own, here or elsewhere', async () => {
    await play(end)
    await open()
    expect(store.missed).not.toBeNull()
    const sending = store.apply(decodeAction(journal[end]!))
    expect(store.missed).toBeNull()
    await sending
  })

  it('goes with a move made on another device', async () => {
    await play(end)
    await open()
    expect(store.missed).not.toBeNull()
    await play(end + 1)
    await session().poll()
    expect(store.missed).toBeNull()
  })

  it('takes in what is done after it is made', async () => {
    await play(end - 2)
    await open()
    await play(end)
    await session().poll()
    expect(offered()).toEqual(toldIn(moves.slice(from, end)))
  })

  it('is made in place of marks where more moves wait than would be marked', async () => {
    const lead = moves.findIndex((m) => m.action.type === 'turn/lead')
    await play(lead)
    await open(null)
    page.hidden = true
    await play(journal.length)
    await session().poll()
    expect(store.missed?.beats.length).toBeGreaterThan(MOST_WAITING)
    expect(offered()).toEqual(toldIn(moves.slice(lead)))
    page.hidden = false
    // The chapters that ended meanwhile have their screen over the board first.
    store.dismissInterlude()
    await vi.advanceTimersByTimeAsync(MARK_GAP * 20)
    expect(store.moveEvents).toEqual([])
  })

  it('takes in what had come and was not marked yet', async () => {
    const two = moves.findIndex((m, i) => i > 60 && isMarked(m) && isMarked(moves[i + 1]!))
    await play(two)
    await open(null)
    await play(two + 2)
    await session().poll()
    expect(store.moveEvents).toMatchObject([{ lines: moves[two]!.lines }])
    close()
    await open(null)
    expect(offered()).toEqual(moves[two + 1]!.lines)
  })

  it('begins again where a move that was seen has been taken back', async () => {
    const back = from + moves.slice(from, end - 1).map(isTold).lastIndexOf(true)
    await play(back + 1)
    await open()
    store.dismissMissed()
    close()
    // The last thing seen is taken back, and done again with more after it.
    expect((await server.undo(gameId, token(actorOf(sent[back]!)!), sent.length, 0)).ok).toBe(true)
    sent.pop()
    takenBack = 1
    await play(end)
    await open()
    expect(offered()).toEqual(toldIn(moves.slice(back, end)))
  })
})

describe('a replay', () => {
  /** Enough of the wait's last actions for one of them to be marked. */
  const AFTER = moves.slice(from, end).reverse().findIndex(isMarked) + 1

  const beatOn = (): number | undefined => store.replay?.at
  const start = async (): Promise<readonly Beat[]> => {
    await play(end)
    await open()
    store.replayMissed()
    return store.replay!.beats
  }

  it('goes through the beats by itself, each marked for as long as it is up, and then stops', async () => {
    const beats = await start()
    expect(beats.length).toBeGreaterThan(2)
    for (const [i, beat] of beats.entries()) {
      expect(beatOn()).toBe(i)
      expect(store.moveEvents).toMatchObject([{ faction: beat.faction, lines: beat.lines }])
      await vi.advanceTimersByTimeAsync(dwell(beat) - 1)
      expect(beatOn()).toBe(i)
      await vi.advanceTimersByTimeAsync(1)
    }
    expect(store.replay).toBeNull()
    expect(store.missed).toBeNull()
    expect(store.moveEvents).toEqual([])
    // All of it has been seen.
    close()
    await open()
    expect(store.missed).toBeNull()
  })

  it('waits when it is stepped or paused, and goes on when played', async () => {
    const beats = await start()
    store.stepReplay(1)
    expect(store.replay).toMatchObject({ at: 1, playing: false })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(beatOn()).toBe(1)
    store.stepReplay(-1)
    store.stepReplay(-1)
    expect(beatOn()).toBe(0)
    store.toggleReplay()
    await vi.advanceTimersByTimeAsync(dwell(beats[0]!))
    expect(store.replay).toMatchObject({ at: 1, playing: true })
    store.toggleReplay()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(beatOn()).toBe(1)
    for (let i = 0; i < beats.length + 3; i++) store.stepReplay(1)
    expect(beatOn()).toBe(beats.length - 1)
  })

  it('goes straight to a beat that is picked, and waits there until it is played', async () => {
    const beats = await start()
    const last = beats.length - 1
    store.toBeat(last)
    expect(store.replay).toMatchObject({ at: last, playing: false })
    expect(store.moveEvents).toMatchObject([{ faction: beats[last]!.faction, lines: beats[last]!.lines }])
    store.toBeat(1)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(store.replay).toMatchObject({ at: 1, playing: false })
    expect(store.moveEvents).toMatchObject([{ lines: beats[1]!.lines }])
    store.toBeat(beats.length)
    store.toBeat(-1)
    expect(beatOn()).toBe(1)
    store.toggleReplay()
    await vi.advanceTimersByTimeAsync(dwell(beats[1]!))
    expect(store.replay).toMatchObject({ at: 2, playing: true })
    // Once it is over there is nothing to go to.
    store.endReplay()
    store.toBeat(0)
    expect(store.replay).toBeNull()
  })

  it('waits while the page is out of sight', async () => {
    const beats = await start()
    page.hidden = true
    await vi.advanceTimersByTimeAsync(60_000)
    expect(beatOn()).toBe(0)
    page.hidden = false
    store.here()
    await vi.advanceTimersByTimeAsync(dwell(beats[0]!))
    expect(beatOn()).toBe(1)
    // One begun out of sight has all of its time once it is seen.
    store.endReplay()
    page.hidden = true
    store.replayTurn()
    const time = dwell(store.replay!.beats[0]!)
    await vi.advanceTimersByTimeAsync(time - 1)
    page.hidden = false
    store.here()
    await vi.advanceTimersByTimeAsync(time - 1)
    expect(beatOn()).toBe(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(beatOn()).toBe(1)
  })

  it("leaves the game alone, and what is done meanwhile is marked after it", async () => {
    await play(end - AFTER)
    await open()
    store.replayMissed()
    const { beats } = store.replay!
    await play(end)
    await session().poll()
    expect(store.replay!.beats).toBe(beats)
    expect(store.getSnapshot()!.state.journal).toHaveLength(end)
    expect((await server.read(gameId, 0))!.entries).toEqual(sent)
    const later = moves.slice(end - AFTER, end).filter(isMarked)
    expect(later.length).toBeGreaterThan(0)
    expect(store.moveEvents).toMatchObject([{ lines: beats[0]!.lines }])
    store.endReplay()
    expect(store.replay).toBeNull()
    for (const { lines } of later) {
      expect(store.moveEvents.at(-1)).toMatchObject({ lines })
      await vi.advanceTimersByTimeAsync(MARK_GAP)
    }
  })

  it('has an offer after it of what was done meanwhile, if that is more than would be marked', async () => {
    await play(from)
    await open(null)
    let first = from
    for (let n = 0; n <= MOST_WAITING; first++) if (isMarked(moves[first]!)) n++
    page.hidden = true
    await play(first)
    await session().poll()
    page.hidden = false
    store.dismissInterlude()
    store.replayMissed()
    expect(store.replay).not.toBeNull()
    await play(journal.length)
    await session().poll()
    store.dismissInterlude()
    store.endReplay()
    expect(offered()).toEqual(toldIn(moves.slice(moves.findIndex((m, i) => i >= first && isMarked(m)))))
    expect(store.moveEvents).toEqual([])
  })

  it('can be asked for again after it is over, and not in a local game', async () => {
    await start()
    store.endReplay()
    expect(store.canReplay()).toBe(true)
    store.replayTurn()
    expect(saidIn(store.replay!.beats)).toEqual(saidIn(beatsSinceTurn(options, sent, 'red', registry)))
    store.leaveSession()
    expect(store.canReplay()).toBe(false)
    store.load(JSON.stringify({ version: 1, ...game }))
    expect(store.replay).toBeNull()
    expect(store.canReplay()).toBe(false)
  })

  it('shows its position with nothing asked, and the game as it is before and after', async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
    await play(end)
    await open()
    const before = renderToStaticMarkup(createElement(App))
    expect(before).toContain('class="replay-offer"')
    expect(before).toContain('class="hand-row"')
    store.replayMissed()
    const during = renderToStaticMarkup(createElement(App))
    expect(during).toContain('class="replay-bar"')
    for (const gone of ['replay-offer', 'hand-row', 'board-hint', 'at-tray', 'pr-tray', 'da-modal', 'ask-strip']) {
      expect(during, gone).not.toContain(`class="${gone}`)
    }
    // Whether the table waits on this player is the game's to say, and not the position's.
    const badge = (html: string): string => /<span class="seat-badge[\s\S]*?<\/button>/.exec(html)![0]
    expect(badge(before)).toContain('seat-active')
    expect(badge(during)).toBe(badge(before))
    store.endReplay()
    expect(renderToStaticMarkup(createElement(App))).not.toMatch(/class="replay-(bar|offer)"/)
  })

  it('has nothing to answer with at any of its beats', async () => {
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) })
    await play(end)
    await open()
    // For a closer look: the Court's cards, a player's own and what they have taken, the standings,
    // the Empire's sheet.
    const looks = /^(court-slot|pb-(portrait|guild|fband|standing|tally|mini-tally)|empire-panel)\b/
    for (const beat of beatsAfter(options, journal, 0, registry)) {
      store.replay = { beats: [beat], at: 0, playing: false }
      const html = renderToStaticMarkup(createElement(App))
      const table = html.slice(html.indexOf('</header>'), html.indexOf('class="replay-bar"'))
      const rest = html.slice(html.indexOf('class="board-rest"')).split('</section>')[0]!
      expect(rest.length).toBeGreaterThan(0)
      // Closed to the player as to any watcher, though the position may be one that asked them.
      expect(table).toContain('class="map-glass"')
      const buttons = [...(table + rest).matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag)
      expect(buttons.filter((tag) => !looks.test(/class="([^"]*)"/.exec(tag)?.[1] ?? ''))).toEqual([])
      expect(html).not.toContain('class="hand-card')
    }
  })
})
