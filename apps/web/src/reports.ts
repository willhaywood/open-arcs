/** Sends a crash, and what a player writes in the report window (`instrument.ts`, docs/33). */

import * as Sentry from '@sentry/react'
import type { SavedGame } from '@arcs/engine'

import { withNames } from './names.js'
import { store } from './store.js'

/** The crash on screen, for the report the player may write about it. */
let crash: string | undefined

/** Report a page that could not be drawn. Errors outside drawing report themselves. */
export function reportCrash(error: unknown, componentStack: string | null | undefined): void {
  crash = Sentry.captureReactException(error, { componentStack: componentStack ?? '' })
}

/** The game on screen as its save, with each player by color alone, or `null` for no game. */
export function gameToSend(): string | null {
  const json = store.toJSON()
  if (json === null) return null
  const save = JSON.parse(json) as SavedGame
  return JSON.stringify({ ...save, options: withNames(save.options, {}) }, null, 2)
}

/** Send what a player wrote, with the game they are in. It rejects if it did not arrive. */
export async function sendReport(message: string): Promise<void> {
  const game = gameToSend()
  const view = store.seatView()
  await Sentry.sendFeedback(
    {
      message,
      ...(crash === undefined ? {} : { associatedEventId: crash }),
      tags: {
        screen: `${window.innerWidth}x${window.innerHeight}`,
        seat: view.kind === 'seat' ? view.faction : view.kind,
      },
    },
    {
      includeReplay: false,
      attachments: game === null ? [] : [{ filename: 'game.json', data: game, contentType: 'application/json' }],
    },
  )
}
