/**
 * The store's per-turn stuck cap (`BOT_TURN_CAP`).
 *
 * A bot that livelocks bounces between two asks that change nothing — the Prelude's Arrange and
 * the arrange board's Done were the first seen — so the same pick comes back forever. In the arena
 * `runBots` gives up; in the browser, before the cap, the game simply never ended. Driven through
 * the real store and the real loop.
 *
 * Every livelock found so far has been fixed in the bots (docs/19 sections 22, 24 and 28), so none
 * is left to borrow: the store is handed, through `botForLevel`, a bot that livelocks by
 * construction. The cap is for whatever livelocks next.
 */

import { ARRANGE_ON_GAIN_FROM } from '@arcs/engine'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { BOT_TURN_CAP, store, stuckExit } from '../src/store.js'

vi.mock('@arcs/engine', async (importOriginal) => {
  const engine = await importOriginal<typeof import('@arcs/engine')>()
  /*
   * `mobileBot`, except in the first Prelude that offers Arrange: there it arranges and presses
   * Done for as long as it is asked. Neither writes to the log, so the log's length marks that one
   * turn; once the cap has drained it the log moves on and this is `mobileBot` again.
   *
   * `stepBot` stops offering a bot the way round a position it has come back to (docs/19 section
   * 28), which would end this loop on its third lap. So this bot does what no bot should: it
   * keeps the two actions and answers with them whether or not they were offered.
   */
  let stuckAt: number | undefined
  const kept = new Map<string, Parameters<typeof engine.mobileBot.decide>[1][number]>()
  const looper: typeof engine.mobileBot = {
    ...engine.mobileBot,
    id: 'looper',
    decide(observed, actions, ...rest) {
      for (const a of actions) {
        if (a.type === 'turn/prelude-arrange' || a.type === 'resources/arrange-done') {
          kept.set(a.type, a)
        }
      }
      const arranging = actions.some((a) => a.type.startsWith('resources/arrange-'))
      const loop = kept.get(arranging ? 'resources/arrange-done' : 'turn/prelude-arrange')
      const prelude = actions.some((a) => a.type === 'turn/prelude-done')
      if (loop !== undefined && (arranging || prelude)) stuckAt ??= observed.log.length
      if (loop !== undefined && (arranging || prelude) && observed.log.length === stuckAt) {
        return { action: loop, because: 'arranging, for ever' }
      }
      return engine.mobileBot.decide(observed, actions, ...rest)
    },
  }
  return { ...engine, botForLevel: () => looper }
})

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('the bot stuck cap', () => {
  it('drains a livelocked turn and lets the game finish', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    store.start({
      board: 'Board3Frontiers',
      factions: ['red', 'yellow', 'blue'],
      seed: 126,
      bots: ['red', 'yellow', 'blue'],
      // The last rules whose Prelude offers the board, which is what this loop goes round by.
      rulesVersion: ARRANGE_ON_GAIN_FROM - 1,
    })
    // A finished game here takes under a thousand decisions; the loop adds the cap and its exits.
    for (let i = 0; i < 3_000 && store.getSnapshot()?.state.isOver !== true; i++) store.stepBotOnce()
    expect(store.getSnapshot()?.state.isOver).toBe(true)
    // It finished because the cap fired, not because the loop went away.
    expect(warn).toHaveBeenCalledTimes(1)
    expect(String(warn.mock.calls[0]?.[0])).toContain(`${BOT_TURN_CAP} decisions in one turn`)
    warn.mockRestore()
  })

  it('takes the Prelude exit over everything else on offer', () => {
    const ask = {
      state: {} as never,
      continue: {
        kind: 'ask',
        faction: 'red',
        prompt: 'red — Prelude',
        actions: [
          { type: 'turn/prelude-spend' },
          { type: 'turn/prelude-arrange' },
          { type: 'turn/prelude-done' },
        ],
      },
    } as never
    expect(stuckExit(ask)?.type).toBe('turn/prelude-done')
  })
})
