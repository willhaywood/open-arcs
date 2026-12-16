/**
 * The Pathfinder's secret on screen (docs/26 section 2, ruling 2): the planet where the Portal is,
 * drawn for the seat of the player who chose it and for no one else, and the cover a game played
 * on one screen puts up while it is chosen.
 *
 * Rendered to markup, with no browser.
 */

import { campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import type { PortalSearch } from '@arcs/campaign'
import { startGame } from '@arcs/engine'
import type { Continue, FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PortalSecret, SecretCover, portalSecretFor } from '../src/components/SecretCover.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'

const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A campaign game in Act II with red the Pathfinder and white, to their right, holding the secret. */
function searching(also: Partial<PortalSearch> = {}): GameState {
  const { state } = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), gameRegistry())
  return withCampaignState(
    { ...state, act: 2 },
    {
      fates: { ...campaignState(state).fates, red: 'pathfinder' },
      portal: { pathfinder: 'red', chooser: 'white', planet: '5-Hex', clues: [], found: false, ...also },
    },
  )
}

const HOTSEAT: SeatView = { kind: 'hotseat' }
const WATCHING: SeatView = { kind: 'spectator' }
const seat = (faction: FactionId): SeatView => ({ kind: 'seat', faction })

const chip = (state: GameState, view: SeatView): string => renderToStaticMarkup(createElement(PortalSecret, { state, view }))

describe("the Portal's planet on screen", () => {
  it("is drawn for the chooser's own seat", () => {
    expect(portalSecretFor(searching(), seat('white'))).toBe('5-Hex')
    expect(chip(searching(), seat('white'))).toContain('5-Hex')
  })

  it('is drawn for no one else: not the Pathfinder, a rival, a spectator, or a game on one screen', () => {
    for (const view of [seat('red'), seat('yellow'), seat('blue'), WATCHING, HOTSEAT]) {
      expect(portalSecretFor(searching(), view)).toBeUndefined()
      expect(chip(searching(), view)).toBe('')
    }
  })

  it('is gone once the Portal is found, and before the planet is chosen there is none to draw', () => {
    expect(portalSecretFor(searching({ found: true }), seat('white'))).toBeUndefined()
    expect(chip(searching({ planet: undefined }), seat('white'))).toBe('')
  })

  it('is nowhere in a game with no Pathfinder', () => {
    const { state } = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), gameRegistry())
    expect(portalSecretFor(state, seat('white'))).toBeUndefined()
  })
})

describe('the cover while the Portal is hidden', () => {
  const secretAsk = {
    kind: 'ask',
    faction: 'white',
    prompt: "Clues to the Portal: choose in secret the planet where red's Portal is",
    actions: [
      { type: 'campaign/pathfinder-secret', faction: 'white', pathfinder: 'red', system: '5-Hex', label: 'Hide the Portal at 5-Hex' },
    ],
  } as unknown as Continue
  const cover = (cont: Continue, view: SeatView): string => renderToStaticMarkup(createElement(SecretCover, { cont, view }))

  it('asks the table to pass the screen to the chooser, in a game on one screen', () => {
    const html = cover(secretAsk, HOTSEAT)
    expect(html).toContain('Clues to the Portal')
    expect(html).toContain('Pass the screen to <b')
    expect(html).toContain('>white</b>')
    expect(html).toContain('I am white: show the map')
    // The cover names no planet.
    expect(html).not.toContain('5-Hex')
  })

  it('is not drawn online, where only the chooser is offered the pick', () => {
    for (const view of [seat('white'), seat('red'), WATCHING]) expect(cover(secretAsk, view)).toBe('')
  })

  it('is not drawn for any other ask', () => {
    const other = { ...secretAsk, actions: [{ type: 'campaign/flagship-place', faction: 'white', system: '5-Hex' }] } as unknown as Continue
    expect(cover(other, HOTSEAT)).toBe('')
  })
})
