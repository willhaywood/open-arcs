/**
 * Bot decisions taken in a Worker (`bot-decision.ts`, and the store's side of it).
 *
 * Three things are pinned. A decision taken in the Worker is the one the page's own thread takes,
 * so a save or a joined game replays the same either way. An answer that arrives after the
 * position has moved — an undo, an action, a load, leaving the game — is dropped. And a Worker
 * that fails costs the page its responsiveness, not the game its bots.
 *
 * Node has no `Worker`, so the store is given a stand-in that runs the real `decide` when the test
 * says so. Every message is structured-cloned on the way in and on the way out, as a real Worker's
 * are: a request or a reply that cannot cross the boundary fails here rather than in a browser.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { campaignOptions } from '@arcs/campaign'
import { ARRANGE_WITH_ROOM_FROM } from '@arcs/engine'
import type { NewGameOptions } from '@arcs/engine'

import { decide } from '../src/bot-decision.js'
import type { BotReply, BotRequest } from '../src/bot-decision.js'
import { THROW_LIMIT_MS } from '../src/dice-throw.js'
import { AWAY_MS, SAYS_MS } from '../src/event-dice.js'

const BOT_PACE = 1500

class FakeWorker {
  static made: FakeWorker[] = []

  onmessage: ((event: { data: BotReply }) => void) | null = null
  onerror: ((event: { message: string }) => void) | null = null
  terminated = false
  readonly asked: BotRequest[] = []
  private unanswered: BotRequest[] = []

  constructor() {
    FakeWorker.made.push(this)
  }

  postMessage(request: BotRequest): void {
    const crossed = structuredClone(request)
    this.asked.push(crossed)
    this.unanswered.push(crossed)
  }

  terminate(): void {
    this.terminated = true
  }

  /**
   * Answer what has been asked. Works after `terminate` too, on purpose: that is the reply a real
   * Worker had already sent when it was ended, which the store must not act on.
   */
  answer(reply?: BotReply): void {
    for (const request of this.unanswered.splice(0)) {
      this.onmessage?.({ data: structuredClone(reply ?? decide(request)) })
    }
  }
}

/** The Worker made most recently — the one the store is using, if it is using one. */
function worker(): FakeWorker {
  const last = FakeWorker.made.at(-1)
  if (last === undefined) throw new Error('the store has not made a Worker')
  return last
}

type Store = (typeof import('../src/store.js'))['store']
let store: Store

beforeEach(async () => {
  vi.useFakeTimers()
  FakeWorker.made = []
  // A new store for every test: one that has given up on its Worker stays given up.
  vi.resetModules()
  store = (await import('../src/store.js')).store
})
afterEach(() => {
  store.reset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const THREE_PLAYERS: NewGameOptions = {
  board: 'Board3Frontiers',
  factions: ['red', 'yellow', 'blue'],
  seed: 3,
  bots: ['red', 'yellow', 'blue'],
  botLevel: 'easy',
}

/**
 * A Leaders & Lore game whose 140th decision is Generous's "give a card, then declare".
 *
 * That offer carries the declare its player took a step earlier, and a replayed position holds
 * that action differently from a played one (`actionKey`). Matched by `encodeAction`, the Worker's
 * choice here is not found among this thread's offers, and the store gives up on its Worker.
 */
const GENEROUS: NewGameOptions = {
  board: 'Board2Frontiers',
  factions: ['red', 'yellow'],
  seed: 11,
  bots: ['red', 'yellow'],
  botLevel: 'hard',
  leadersAndLore: { expansion: true, lorePerPlayer: 1 },
  // The rules this game's 140th decision was found under. Later ones ask more, and it plays apart.
  rulesVersion: ARRANGE_WITH_ROOM_FROM - 1,
}

/** A campaign, whose bots are its own and whose rules the Worker has to know too (docs/31). */
const CAMPAIGN: NewGameOptions = {
  ...campaignOptions({ factions: ['red', 'yellow', 'blue'], seed: 3, drawFates: true, randomInitiative: true, tableFirst: true }),
  bots: ['red', 'yellow', 'blue'],
  botLevel: 'easy',
}

function start(options: NewGameOptions = THREE_PLAYERS): void {
  store.start(options)
}

function journal(): string[] {
  const json = store.toJSON()
  return json === null ? [] : (JSON.parse(json) as { journal: string[] }).journal
}

/** Let the pacing timer fire, which puts one decision in flight. */
function beat(): void {
  // Twice the pace covers the grace delay after an undo, a load or a dismissed interlude. A
  // campaign's event dice are waited for longer, while they are over the map.
  vi.advanceTimersByTime(Math.max(BOT_PACE * 2, THROW_LIMIT_MS + SAYS_MS + AWAY_MS))
}

/** `count` bot decisions through the Worker: the timer asks, the Worker answers. */
function playThroughWorker(count: number): void {
  for (let i = 0; i < count; i++) {
    if (store.interlude !== null) store.dismissInterlude()
    beat()
    worker().answer()
  }
}

describe('a bot decision taken in the Worker', () => {
  it.each([
    ['easy', THREE_PLAYERS, 120],
    ['normal', { ...THREE_PLAYERS, botLevel: 'normal' }, 120],
    ['hard', { ...THREE_PLAYERS, botLevel: 'hard' }, 120],
    ["hard, through Generous's give", GENEROUS, 143],
    ['in a campaign', CAMPAIGN, 120],
  ] as const)('is the one this thread takes — %s', (_name, options, decisions) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    start(options)
    for (let i = 0; i < decisions; i++) {
      if (store.interlude !== null) store.dismissInterlude()
      store.stepBotOnce()
    }
    const here = journal()
    expect(here).toHaveLength(decisions)
    if (options === GENEROUS) expect(here[139]).toContain('leaders/generous-give')

    vi.stubGlobal('Worker', FakeWorker)
    start(options)
    playThroughWorker(decisions)
    expect(journal()).toEqual(here)
    // One Worker for the whole run, and every decision went through it: none fell back to this
    // thread, which would leave the journal equal and the page frozen.
    expect(FakeWorker.made).toHaveLength(1)
    expect(worker().asked).toHaveLength(decisions)
    expect(warn).not.toHaveBeenCalled()
    warn.mockRestore()
  })

  it('is not applied until it arrives, and the page is not held meanwhile', () => {
    vi.stubGlobal('Worker', FakeWorker)
    start()
    beat()
    // In flight: the timer has fired and returned, and nothing has been played.
    expect(worker().asked).toHaveLength(1)
    expect(journal()).toHaveLength(0)
    // No second decision is asked for while the first is out.
    beat()
    expect(worker().asked).toHaveLength(1)
    worker().answer()
    expect(journal()).toHaveLength(1)
    expect(store.moveEvents).toHaveLength(1)
  })
})

describe('an answer that arrives after the position has moved', () => {
  /** Three decisions played, and a fourth in flight. */
  function thinking(): FakeWorker {
    vi.stubGlobal('Worker', FakeWorker)
    start()
    playThroughWorker(3)
    beat()
    expect(journal()).toHaveLength(3)
    return worker()
  }

  it('is dropped after an undo, even once the next decision is in flight', () => {
    const first = thinking()
    store.undo()
    expect(first.terminated).toBe(true)
    first.answer()
    expect(journal()).toHaveLength(2)

    // The grace delay passes and the bot is asked again, by a new Worker.
    beat()
    const second = worker()
    expect(second).not.toBe(first)
    expect(second.asked).toHaveLength(1)
    expect(second.asked[0]?.journal).toHaveLength(2)

    // Nothing the ended Worker says counts, however late it says it.
    first.asked.forEach((request) => first.onmessage?.({ data: decide(request) }))
    expect(journal()).toHaveLength(2)
    second.answer()
    expect(journal()).toHaveLength(3)
  })

  it('is dropped after an action taken at the table', () => {
    const first = thinking()
    const asking = store.getSnapshot()?.continue
    if (asking?.kind !== 'ask') throw new Error('expected an ask')
    const taken = asking.actions.at(-1)!
    store.apply(taken)
    expect(first.terminated).toBe(true)
    first.answer()
    const after = journal()
    expect(after).toHaveLength(4)
    // The fourth entry is the action taken by hand, not the bot's answer to the same question.
    expect(store.getSnapshot()?.state.journal.at(-1)).toBe(after[3])
    expect(store.moveEvents).toHaveLength(3)
  })

  it('is dropped after a load', () => {
    const first = thinking()
    const save = JSON.stringify({ ...JSON.parse(store.toJSON()!), journal: journal().slice(0, 1) })
    store.load(save)
    expect(first.terminated).toBe(true)
    first.answer()
    expect(journal()).toHaveLength(1)
    expect(store.moveEvents).toHaveLength(0)
  })

  it('is dropped after the game is left', () => {
    const first = thinking()
    store.reset()
    expect(first.terminated).toBe(true)
    first.answer()
    expect(store.getSnapshot()).toBeNull()
    // And nothing is left ticking toward another decision.
    beat()
    expect(FakeWorker.made).toHaveLength(1)
  })
})

describe('a Worker that fails', () => {
  it('hands its decision to this thread, and is not used again', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    vi.stubGlobal('Worker', FakeWorker)
    start()
    beat()
    worker().onerror?.({ message: '' })
    // The decision it was on is taken here, at once.
    expect(journal()).toHaveLength(1)
    expect(worker().terminated).toBe(true)
    expect(String(warn.mock.calls[0]?.[0])).toContain('its script did not load')

    // Later decisions are this thread's: the timer plays one a beat without asking a Worker.
    vi.advanceTimersByTime(BOT_PACE)
    vi.advanceTimersByTime(BOT_PACE)
    expect(journal()).toHaveLength(3)
    expect(FakeWorker.made).toHaveLength(1)
    warn.mockRestore()
  })

  it('is not trusted with an action the position does not offer', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    start()
    store.stepBotOnce()
    const here = journal()

    vi.stubGlobal('Worker', FakeWorker)
    start()
    beat()
    worker().answer({ action: 'turn/not-a-real-action', asked: worker().asked[0]!.asked })
    // What reaches the journal is this thread's own decision, not the Worker's.
    expect(journal()).toEqual(here)
    expect(String(warn.mock.calls[0]?.[0])).toContain('turn/not-a-real-action is not on offer')
    warn.mockRestore()
  })

  it('reports an engine error as a reply rather than dying on it', () => {
    start()
    const reply = decide({
      options: JSON.parse(store.toJSON()!).options,
      journal: ['turn/not-a-real-action'],
      faction: 'red',
      asked: { turn: '', prompts: new Map(), moves: [] },
    })
    expect('error' in reply && reply.error).toContain('no rule module handled action')
  })
})
