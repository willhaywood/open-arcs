/**
 * The action tray names a Copy's card only on the screen that laid it.
 *
 * A Copy is played face down (rulebook 5.2.2). The tray's rail says what the pips came from, and the
 * tray is drawn for watchers too, a bot's turn included, so it named a rival's face-down card to the
 * table. Rendered to markup, with no browser; the store is started only so its seat answers
 * (`botSeats`, `seatView`) are the ones a real game gives.
 */

import { advance, defaultRegistry, playoutChoice, startGame } from '@arcs/engine'
import type { Continue, FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ActionTray, trayOwns } from '../src/components/ActionTray.js'
import { store } from '../src/store.js'

const SEATS: FactionId[] = ['red', 'yellow', 'blue']
const registry = defaultRegistry()

// Starting a game with bots arms the pacing timer; fake timers keep it inert.
beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** A real game at the first copier's own pip menu: the copier, the card, and the position. */
function copierAtTheTray(): { state: GameState; cont: Continue; copier: FactionId; card: string } {
  let cur = startGame({ board: 'Board3MixUp', factions: SEATS, seed: 1 }, registry)
  let copied: { copier: FactionId; card: string } | undefined
  for (let i = 0; i < 500; i++) {
    const c = cur.continue
    if (c.kind !== 'ask') break
    if (copied !== undefined && c.faction === copied.copier && trayOwns(c)) {
      return { state: cur.state, cont: c, ...copied }
    }
    const copy = copied === undefined ? c.actions.find((a) => a.type === 'turn/copy') : undefined
    if (copy !== undefined) copied = { copier: c.faction, card: copy['card'] as string }
    cur = advance(cur.state, copy ?? playoutChoice(c.actions), registry)
  }
  throw new Error('no copier reached the tray: the fixture broke')
}

const tray = (state: GameState, cont: Continue): string =>
  renderToStaticMarkup(createElement(ActionTray, { state, cont }))

describe('the action tray after a Copy', () => {
  it('names no card while a bot that copied spends its pip', () => {
    const { state, cont, copier, card } = copierAtTheTray()
    store.start({ board: 'Board3MixUp', factions: SEATS, seed: 1, bots: [copier] })
    const html = tray(state, cont)
    expect(html).toContain('face down (copy)')
    expect(html).not.toContain(card)
  })

  it('names the card to the human who laid it', () => {
    const { state, cont, copier, card } = copierAtTheTray()
    store.start({ board: 'Board3MixUp', factions: SEATS, seed: 1, bots: SEATS.filter((f) => f !== copier) })
    expect(tray(state, cont)).toContain(`${card} (copy)`)
  })
})
