/**
 * The Believer kept for Act III on the screen (docs/30 PR L7): why Dominant Faith and Repressed
 * Faith close an ambition, and to whom it is said; the Ideal's words; the laws and the edicts on
 * the Empire sheet, on both sides of the Resolution card; Set Lay Doctrine's window; and the fate
 * reader.
 *
 * Each is the rules' own state, rendered to markup with no browser.
 */

import {
  BREAKING_THE_FAITH,
  DOCTRINAL_FAITH,
  DOMINANT_FAITH,
  FATE_ACTS,
  REPRESSED_FAITH,
  SET_DOCTRINE,
  SET_LAY_DOCTRINE,
  campaignOptions,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '@arcs/campaign'
import { AMBITIONS, Continue, recordRulesVersion, startGame } from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, RoundPlay } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { closedAmbitions, idealTip } from '../src/components/AmbitionTrack.js'
import { AskModal } from '../src/components/AskModal.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { fateFaces } from '../src/components/FateReader.js'
import { fateSheet } from '../src/fates.js'
import { gameRegistry } from '../src/registry.js'

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const noop = (): void => {}

const IDEALS = { Tycoon: 'Zeal', Keeper: 'Wisdom' } as const
/** Act III with these laws and edicts, Zeal up, and the Ideals of Act II, with nobody the Believer. */
function table(laws: readonly string[], edicts: readonly string[]): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), gameRegistry())
  return withCampaignState(
    { ...state, act: 3, chapter: 1, current: 'red', initiativeOrder: SEATS },
    { fates: { ...campaignState(state).fates, white: 'overlord' }, objectives: {}, laws, edicts, faith: { doctrine: 'Zeal', ideals: IDEALS } },
  )
}
/** With red the Believer kept, set up. */
function guiding(): GameState {
  const ready = table([DOCTRINAL_FAITH], [SET_DOCTRINE])
  const red = withCampaignState(ready, { fates: { ...campaignState(ready).fates, red: 'believer' } })
  return FATE_ACTS.believer[3]!.setUp(red, 'red', STOP).state
}
/** Where they failed Act II. */
const lay = (): GameState => table([REPRESSED_FAITH], [SET_LAY_DOCTRINE])

const played = (state: GameState, cardId: string, kind: RoundPlay['kind'] = 'lead'): GameState => ({
  ...state,
  roundPlays: [{ faction: 'yellow', cardId, kind }],
})
const asks = (type: string, ...ambitions: Ambition[]) =>
  Continue.ask('yellow', [...ambitions.map((ambition) => ({ type, faction: 'yellow', ambition })), { type: 'ambition/skip-declare', faction: 'yellow' }], 'declare')

describe('why an ambition is closed', () => {
  const TYCOON = ['Tycoon', 'Tycoon closed: it has an Ideal, and your card is not Faithful']
  const KEEPER = ['Keeper', 'Keeper closed: it has an Ideal, and your card is not Faithful']
  const open: Ambition[] = ['Tyrant', 'Warlord', 'Empath']

  it('by Dominant Faith, to a card that is not Faithful and could have named it', () => {
    expect(closedAmbitions(played(guiding(), 'Aggression-7'), asks('ambition/declare', ...open))).toEqual([TYCOON, KEEPER])
    // By a card's own number, no other ambition is said to be closed.
    expect(closedAmbitions(played(guiding(), 'Aggression-3'), asks('ambition/declare', 'Tyrant'))).toEqual([])
    expect(closedAmbitions(played(guiding(), 'Aggression-2'), asks('ambition/declare', 'Edenguard'))).toEqual([TYCOON])
    // A Guild card's declaration may name any, whatever the card played.
    expect(closedAmbitions(played(guiding(), 'Aggression-3'), asks('campaign/lesser-regent-declare', ...open))).toEqual([TYCOON, KEEPER])
  })

  it('leaves a Faithful card its own reason, the side of the Doctrine', () => {
    // One Ideal of each side is a tie, so the setup turned the Doctrine to Wisdom.
    const cont = asks('ambition/declare', 'Keeper', ...open)
    expect(closedAmbitions(played(guiding(), 'Faithful-5'), cont)).toEqual([['Tycoon', 'Tycoon closed: its Ideal is Zeal']])
  })

  it('says nothing of a card played face down to anyone but its player', () => {
    const cont = asks('campaign/lesser-regent-declare', ...open)
    const state = played(guiding(), 'Aggression-3', 'copy')
    expect(closedAmbitions(state, cont)).toEqual([TYCOON, KEEPER])
    expect(closedAmbitions(state, cont, false)).toEqual([])
    // A card face up is there for everyone to see.
    expect(closedAmbitions(played(guiding(), 'Aggression-3', 'surpass'), cont, false)).toEqual(
      ['Tycoon', 'Keeper'].map((a) => [a, `${a} closed: it has an Ideal, and ${cont.faction}'s card is not Faithful`]),
    )
  })

  it('by Repressed Faith, for want of an Ideal', () => {
    expect(closedAmbitions(played(lay(), 'Faithful-5'), asks('ambition/declare', 'Tycoon'))).toEqual([
      ...(['Tyrant', 'Warlord'] as const).map((a) => [a, `${a} closed: it has no Ideal`]),
      ['Keeper', 'Keeper closed: its Ideal is Wisdom'],
      ['Empath', 'Empath closed: it has no Ideal'],
    ])
    expect(closedAmbitions(played(lay(), 'Aggression-7'), asks('ambition/declare', ...AMBITIONS))).toEqual([])
  })

  it('says nothing as an Ideal is removed, which declares nothing', () => {
    expect(closedAmbitions(played(guiding(), 'Aggression-7'), asks('campaign/remove-ideal', 'Tycoon', 'Keeper'))).toEqual([])
  })
})

describe("an Ideal's words", () => {
  const FAITHFUL = 'Ideal of Zeal. On a turn you play a Faithful card, you may declare Tycoon only while the Doctrine is Zeal.'

  it('say what it does under the laws in force', () => {
    expect(idealTip(guiding(), 'Tycoon', 'Zeal')).toBe(
      `${FAITHFUL} On a turn you play any other card, you cannot declare it. Each marker on it counts toward red's grand ambitions.`,
    )
    expect(idealTip(lay(), 'Tycoon', 'Zeal')).toBe(FAITHFUL)
  })
})

describe('the laws and the edicts on the Empire sheet', () => {
  const sheetOf = (state: GameState): string =>
    renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop }))
  const cards = (state: GameState): string[] => [...new Set([...sheetOf(state).matchAll(/f08-\d+[ab]?/g)].map((m) => m[0]))].sort()

  it('with a kept Believer: Dominant Faith over Doctrinal Faith, and Breaking the Faith', () => {
    expect(cards(guiding())).toEqual([SET_DOCTRINE, 'f08-22b', DOMINANT_FAITH, BREAKING_THE_FAITH])
  })

  it('where they failed: Repressed Faith and Set Lay Doctrine, by their names', () => {
    expect(cards(lay())).toEqual(['f08-22a', SET_LAY_DOCTRINE, REPRESSED_FAITH])
    for (const name of ['Repressed Faith', 'Set Lay Doctrine']) expect(sheetOf(lay())).toContain(`<span class="es-card-name">${name}</span>`)
  })
})

describe("the Doctrine's question", () => {
  it('has a foot only where there is a way out of it', () => {
    const foot = (more: readonly Action[]): boolean =>
      renderToStaticMarkup(createElement(AskModal, { state: lay(), cont: Continue.ask('yellow', [...sides, ...more], 'why') })).includes('da-actions')
    expect(foot([])).toBe(false)
    expect(foot([{ type: 'vox/done', faction: 'yellow', label: 'Skip' }])).toBe(true)
  })

  const sides = (['Zeal', 'Wisdom'] as const).map((side) => ({ type: 'campaign/doctrine', faction: 'yellow', side, label: side }))
  const title = (state: GameState): string | undefined =>
    /class="da-title">([^<]*)</.exec(renderToStaticMarkup(createElement(AskModal, { state, cont: Continue.ask('yellow', sides, 'why') })))?.[1]

  it('is headed by the edict that asks it', () => {
    expect(title(guiding())).toBe('Set Doctrine')
    expect(title(lay())).toBe('Set Lay Doctrine')
  })
})

describe('the Believer kept for Act III', () => {
  it('has the objective, the laws and The Prophet in the fate reader, and nothing of a failed Act II', () => {
    const sheet = fateSheet(guiding(), 'red')
    expect(sheet).toMatchObject({ act: 3, objective: 'Guide the Flock', doctrine: 'Wisdom' })
    const faces = fateFaces('believer', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, '')])
    expect(faces.slice(0, 5)).toEqual([
      ['Objective', 'f08/f08-29b.webp'],
      ['Setup', 'f08/f08-29a.webp'],
      ['Fate card', 'fate/fate08.webp'],
      ['Dominant Faith', 'f08/f08-30.webp'],
      ['Breaking the Faith', 'f08/f08-31.webp'],
    ])
    const names = faces.map(([name]) => name)
    expect(names).toEqual(expect.arrayContaining(['Doctrinal Faith', 'Doctrine', 'Set Doctrine', 'The Prophet']))
    for (const name of ['Repressed Faith', 'Set Lay Doctrine', 'Secret Order']) expect(names).not.toContain(name)
    expect(sheet?.grand?.tests.map((t) => t.why)).toEqual(['0 markers on ambitions with an Ideal', '0 markers on ambitions with an Ideal'])
  })
})
