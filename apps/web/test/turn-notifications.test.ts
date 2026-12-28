/**
 * Where a turn notification leads (docs/17 section 7c). The server writes the link, because Safari
 * opens it without asking the page, and `link.ts` is what reads it: this holds the two together.
 */

import { describe, expect, it } from 'vitest'

import { turnMessage } from '@arcs/server'

import { linkFor, parseLink } from '../src/multiplayer/link.js'

describe("a turn notification's link", () => {
  it('is the game link, with no seat in it', () => {
    const device = { endpoint: '', p256dh: '', auth: '', site: 'https://arcs.test', gameId: 'a-game' }
    const { notification } = JSON.parse(turnMessage(device, 'red')) as { notification: { navigate: string } }
    expect(notification.navigate).toBe(linkFor('https://arcs.test', 'a-game'))
    expect(parseLink(new URL(notification.navigate).hash)).toEqual({ gameId: 'a-game' })
  })
})
