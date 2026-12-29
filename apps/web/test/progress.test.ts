/** How far a game has got and what is left of it (docs/10 section 2cb). */

import { ACT_THREE_FROM, campaignOptions, fatesForSeats } from '@arcs/campaign'
import { CHAPTERS_IN_GAME, RULES_VERSION, startGame } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TurnMeta } from '../src/components/TurnMeta.js'
import { chaptersIn, placeWords, toGo } from '../src/progress.js'
import { gameRegistry } from '../src/registry.js'

const seats = ['red', 'yellow', 'blue'] as const
const newest = { rulesVersion: RULES_VERSION }
const base = startGame({ factions: seats, board: 'Board3MixUp', seed: 1, ...newest }, gameRegistry()).state
const campaign = startGame(
  { ...campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) }), ...newest },
  gameRegistry(),
).state

const at = (state: GameState, place: Partial<GameState>): GameState => ({ ...state, ...place })
const caption = (state: GameState): string => renderToStaticMarkup(createElement(TurnMeta, { state, past: [], open: false, setOpen: () => {}, onPick: () => {} }))
/** The caption as it reads where the bar has room, or where it has little. */
const wide = (state: GameState): string => caption(state).replace(/<span class="turn-slash">.*?<\/span>/g, '').replace(/<[^>]*>/g, '')
const tight = (state: GameState): string => caption(state).replace(/<span class="turn-of">.*?<\/span>/g, '').replace(/<[^>]*>/g, '')

describe('where a game is', () => {
  it('says a base game has five chapters, and names no act', () => {
    expect(placeWords(at(base, { chapter: 2 }))).toEqual(['Chapter 2 of 5'])
    expect([wide(at(base, { chapter: 2, round: 3 })), tight(at(base, { chapter: 2, round: 3 }))]).toEqual([
      'Chapter 2 of 5 · Round 3',
      'Chapter 2/5 · Round 3',
    ])
  })

  it('says how many acts a campaign has, and how many chapters the act has', () => {
    expect([1, 2, 3].map((act) => placeWords(at(campaign, { act, chapter: 2 })).join(', '))).toEqual([
      'Act 1 of 3, Chapter 2 of 3',
      'Act 2 of 3, Chapter 2 of 3',
      'Act 3 of 3, Chapter 2 of 4',
    ])
    expect(wide(at(campaign, { act: 3, chapter: 4, round: 1 }))).toBe('Act 3 of 3 · Chapter 4 of 4 · Round 1')
    expect(tight(at(campaign, { act: 3, chapter: 4, round: 1 }))).toBe('Act 3/3 · Chapter 4/4 · Round 1')
  })

  it('has no third act for a game whose rules have none, until they are updated', () => {
    const before = at(campaign, { act: 2, chapter: 1, rulesVersion: ACT_THREE_FROM - 1 })
    expect(placeWords(before)).toEqual(['Act 2 of 2', 'Chapter 1 of 3'])
    expect(toGo(before)).toBe('2 more chapters to go in this act.')
    expect(placeWords(at(before, { rulesVersion: ACT_THREE_FROM }))).toEqual(['Act 2 of 3', 'Chapter 1 of 3'])
  })

  it('is the setup before a first chapter, with no round left over from the act before', () => {
    expect(campaign.chapter).toBe(0)
    expect(wide(campaign)).toBe('Act 1 of 3 · Setup')
    expect(wide(at(campaign, { act: 2, chapter: 0, round: 5 }))).toBe('Act 2 of 3 · Setup')
    expect(wide(at(base, { chapter: 0 }))).toBe('Setup')
  })
})

describe('what is left', () => {
  it('counts the chapters of a base game, and names the Power that ends it sooner', () => {
    expect([0, 1, 4, 5].map((chapter) => toGo(at(base, { chapter })))).toEqual([
      "At most 5 chapters to go. The game ends sooner if a player has 30 Power at a chapter's end.",
      "At most 4 more chapters to go. The game ends sooner if a player has 30 Power at a chapter's end.",
      "At most 1 more chapter to go. The game ends sooner if a player has 30 Power at a chapter's end.",
      'This is the last chapter.',
    ])
    expect(chaptersIn(base.act)).toBe(CHAPTERS_IN_GAME)
  })

  it('counts the chapters of a campaign act, and the acts after it', () => {
    const said = (act: number, chapter: number) => toGo(at(campaign, { act, chapter }))
    expect([said(1, 0), said(1, 2), said(1, 3), said(2, 1), said(2, 3)]).toEqual([
      '3 chapters to go in this act, then Acts 2 and 3.',
      '1 more chapter to go in this act, then Acts 2 and 3.',
      'This is the last chapter of this act, then Acts 2 and 3.',
      '2 more chapters to go in this act, then Act 3.',
      'This is the last chapter of this act, then Act 3.',
    ])
    expect([said(3, 2), said(3, 4)]).toEqual([
      "At most 2 more chapters to go. The campaign ends sooner if a player has completed their final objective at a chapter's end.",
      'This is the last chapter of the campaign.',
    ])
  })

  it('says nothing once the game is over', () => {
    expect(toGo(at(base, { chapter: 3, isOver: true }))).toBeUndefined()
  })
})
