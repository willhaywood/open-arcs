/**
 * Bots in a campaign on one screen (docs/31): the store plays its bot seats with the campaign's own
 * bots, and a bot's secrets stay off the screen.
 */

import { EVENT_CONTINUE, campaignBotForLevel, campaignOptions, campaignState } from '@arcs/campaign'
import { botForLevel } from '@arcs/engine'
import type { Continue, FactionId, NewGameOptions } from '@arcs/engine'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { EventStopBody } from '../src/components/EventStop.js'
import { RumorLook, lookers } from '../src/components/Rumors.js'
import { SecretCover } from '../src/components/SecretCover.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { viewFor } from '../src/multiplayer/seat.js'
import { botFor } from '../src/registry.js'
import { store } from '../src/store.js'

const SAVES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'saves', 'campaigns')
const HOTSEAT: SeatView = { kind: 'hotseat' }
const FACTIONS: readonly FactionId[] = ['red', 'yellow', 'blue']

// Fake timers keep the pacing timer inert: each test takes the steps it means to.
beforeEach(() => void vi.useFakeTimers())
afterEach(() => {
  store.reset()
  vi.useRealTimers()
})

/** A saved campaign, opened with `bots` in the seats named, or in every seat. */
function open(name: string, bots?: readonly FactionId[]): void {
  const save = JSON.parse(readFileSync(join(SAVES, `${name}.json`), 'utf8')) as { options: NewGameOptions }
  store.load(JSON.stringify({ ...save, options: { ...save.options, bots: bots ?? save.options.factions, botLevel: 'easy' } }))
}

const asks = (type: string): boolean => {
  const c = store.result?.continue
  return c?.kind === 'ask' && c.actions.some((a) => a.type === type)
}

describe("a campaign's bot seats", () => {
  it('are played by the campaign bots, and those of a base game by its own', () => {
    const campaign = campaignOptions({ factions: FACTIONS, seed: 1, drawFates: true })
    const base: NewGameOptions = { board: 'Board3Frontiers', factions: FACTIONS, seed: 1 }
    for (const botLevel of ['easy', 'normal', 'hard'] as const) {
      expect(botFor({ ...campaign, botLevel }).id).toBe(campaignBotForLevel(botLevel).id)
      expect(botFor({ ...base, botLevel }).id).toBe(botForLevel(botLevel).id)
    }
    expect(botFor(campaign).id).toBe(campaignBotForLevel('normal').id)
    expect(botFor(null).id).toBe(botForLevel('normal').id)
  })

  it('play from the choice of fates on', () => {
    store.start({ ...campaignOptions({ factions: FACTIONS, seed: 4, drawFates: true, tableFirst: true }), bots: [...FACTIONS], botLevel: 'easy' })
    for (let i = 0; i < 40; i++) store.stepBotOnce()
    const { state } = store.result!
    expect(Object.keys(campaignState(state).fates)).toHaveLength(3)
    expect(state.journal).toHaveLength(40)
  })
})

describe('what the table reads', () => {
  /** Whoever the stop is asked of, and the seats beside theirs. */
  const asked = (): FactionId => {
    const c = store.result!.continue
    if (c.kind !== 'ask') throw new Error('nothing is asked')
    return c.faction
  }

  it.each([
    ["an event's stop", 'summit-offer-event-fates', EVENT_CONTINUE],
    ['the screen between two acts', 'act-end', 'campaign/act-setup'],
  ])('waits for a person, though it is asked of a bot: %s', (_name, save, type) => {
    open(save)
    // On to the stop, by the bots alone.
    for (let i = 0; i < 400 && !asks(type); i++) store.stepBotOnce()
    expect(asks(type)).toBe(true)
    // With a bot in every seat nobody reads it, and the game goes on.
    expect(store.botTurn()).toBe(asked())

    const { options, journal } = JSON.parse(store.toJSON()!) as { options: NewGameOptions; journal: string[] }
    const person = options.factions.find((f) => f !== asked())!
    store.load(JSON.stringify({ version: 1, options: { ...options, bots: options.factions.filter((f) => f !== person) }, journal }))
    expect(asked()).not.toBe(person)
    expect(store.botTurn()).toBeUndefined()
    store.stepBotOnce()
    expect(store.result!.state.journal).toHaveLength(journal.length)
    const { state, continue: c } = store.result!
    if (c.kind !== 'ask') throw new Error('nothing is asked')
    if (type === EVENT_CONTINUE) {
      const words = renderToStaticMarkup(createElement(EventStopBody, { state, cont: c }))
      expect(words).toContain('Go on when you have read it')
      expect(words).not.toContain('sends the game on')
    }
    // And they go on from it.
    void store.apply(c.actions[0]!)
    expect(store.result!.state.journal).toHaveLength(journal.length + 1)
  })

  it('is not whether a bot calls a Summit, which nobody is shown', () => {
    const call = (faction: FactionId): Continue => ({
      kind: 'ask',
      faction,
      actions: [{ type: 'campaign/summit-call', faction, label: 'Call a Summit' }, { type: 'action/skip', faction, label: 'No Summit' }],
    })
    const shown = (faction: FactionId): number => {
      const c = viewFor(call(faction), HOTSEAT, ['yellow', 'blue'])
      return c.kind === 'ask' ? c.actions.length : 0
    }
    expect(shown('yellow')).toBe(0)
    expect(shown('red')).toBe(2)
  })
})

describe("a bot's secret choice", () => {
  it('is not told over the map, and its options are not drawn', () => {
    open('conspirator-place')
    expect(asks('campaign/conspiracy-place')).toBe(true)
    const cont = viewFor(store.result!.continue, HOTSEAT, store.botSeats())
    expect(cont.kind === 'ask' && cont.actions).toEqual([])
    expect(renderToStaticMarkup(createElement(SecretCover, { cont, view: HOTSEAT }))).toBe('')
    store.stepBotOnce()
    expect(asks('campaign/conspiracy-place')).toBe(false)
    expect(store.moveEvents).toEqual([])
    store.stepBotOnce()
    expect(store.moveEvents).toHaveLength(1)
  })

  it('is no cover for the one player at a table of bots, who has nobody to hide theirs from', () => {
    open('conspirator-place', [])
    const cont = store.result!.continue
    const cover = (alone: boolean): string => renderToStaticMarkup(createElement(SecretCover, { cont, view: HOTSEAT, alone }))
    expect(cover(false)).toContain('Pass the screen to')
    expect(cover(true)).toBe('')
  })

  it("leaves a bot off the list of those who may look at the Pirate's Rumors", () => {
    open('haven-raid')
    const { state } = store.result!
    const may = lookers(state)
    expect(may.length).toBeGreaterThan(0)
    const look = (bots: readonly FactionId[]): string => renderToStaticMarkup(createElement(RumorLook, { state, view: HOTSEAT, bots }))
    expect(look([])).toContain('Rumors')
    expect(look(may)).toBe('')
  })
})
