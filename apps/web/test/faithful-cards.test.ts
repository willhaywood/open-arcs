/**
 * The Believer's Faithful action cards on screen: the play buttons name the side, and the play
 * rail turns a card over so the side it was played on reads upright. The Believer's stack of them
 * under the played cards in Act I. And the kept Believer's Doctrine: in the same place in Act II,
 * and as the question that turns it.
 */

import { DOCTRINAL_FAITH, campaignOptions, faithfulStack, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { CourtPile, FAITHFUL_SIDES, move, startGame } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { faithfulArt } from '../src/campaign-art.js'
import { DoctrineSides } from '../src/components/AskModal.js'
import { FaithfulReaderBody } from '../src/components/FaithfulStack.js'
import { playLabel } from '../src/components/Hand.js'
import { PlayedCards, turnedOver } from '../src/components/PlayedCards.js'
import { faithfulDisplay } from '../src/fates.js'
import { gameRegistry } from '../src/registry.js'

describe('Faithful cards on screen', () => {
  it('a Faithful card led or pivoted names its side; a surpass and a deck card do not', () => {
    expect(playLabel({ type: 'turn/lead', faction: 'red', card: 'Faithful-5', suit: 'Zeal' })).toBe('Lead as Zeal')
    expect(playLabel({ type: 'turn/pivot', faction: 'red', card: 'Faithful-5', suit: 'Wisdom' })).toBe('Pivot as Wisdom')
    expect(playLabel({ type: 'turn/surpass', faction: 'red', card: 'Faithful-5' })).toBe('Surpass')
    expect(playLabel({ type: 'turn/lead', faction: 'red', card: 'Aggression-5', suit: 'Aggression' })).toBe('Lead')
  })

  it('the rail, which lays cards a quarter turn anticlockwise, turns a Faithful card over for Zeal', () => {
    expect(turnedOver('Faithful-5', 'Zeal')).toBe(true)
    expect(turnedOver('Faithful-5', 'Wisdom')).toBe(false)
    expect(turnedOver('Aggression-5', 'Aggression')).toBe(false)
  })

  it('the 9 is the Fate Set\'s fourth card and the 1 its twelfth', () => {
    expect(faithfulArt(9)).toMatch(/f08\/f08-04\.webp$/)
    expect(faithfulArt(1)).toMatch(/f08\/f08-12\.webp$/)
  })
})

describe('the Faithful stack on screen', () => {
  const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
  const start = (fates: Parameters<typeof fatesForSeats>[1]): GameState =>
    startGame(campaignOptions({ factions: SEATS, seed: 3, fates: fatesForSeats(SEATS, fates) }), gameRegistry()).state
  const game = (): GameState => start({ red: 'steward', yellow: 'magnate', blue: 'believer' })
  /** The stack with its top `n` cards gone, each moved off it as Teach moves one. */
  const taught = (state: GameState, n: number): GameState =>
    faithfulStack(state)
      .slice(0, n)
      .reduce((s, id) => ({ ...s, courtCards: move(s.courtCards, id, CourtPile.discard()) }), state)
  const markup = (state: GameState): string => renderToStaticMarkup(createElement(PlayedCards, { state }))

  it('shows its top card, how many are left and what a win is worth, down to an empty stack', () => {
    const worths = Array.from({ length: 10 }, (_, n) => faithfulDisplay(taught(game(), n))?.worth)
    expect(worths).toEqual([1, 1, 2, 2, 3, 3, 3, 4, 4, 10])

    const full = markup(game())
    expect(full).toContain('f08-04.webp')
    expect(full).toContain('<span>9 left</span>')
    expect(full).toMatch(/>win \+1</)
    expect(full).toContain('Faithful stack: 9 cards left, Faithful 9 on top')

    const last = markup(taught(game(), 8))
    expect(last).toContain('f08-12.webp')
    expect(last).toContain('Faithful stack: 1 card left, Faithful 1 on top')
    expect(last).toMatch(/>win \+4</)

    // Emptied, it stays: that is when a win is worth the most.
    const empty = markup(taught(game(), 9))
    expect(empty).toContain('<span>Empty</span>')
    expect(empty).toMatch(/>win \+10</)
    expect(empty).not.toContain('f08-12.webp')
  })

  it('is drawn in Act I with a Believer in the game, until their Resolution card', () => {
    const drawn = (state: GameState): boolean => markup(state).includes('faith-top')
    expect(drawn(game())).toBe(true)
    expect(drawn(start({ red: 'steward', yellow: 'magnate', blue: 'admiral' }))).toBe(false)
    expect(drawn(startGame({ factions: SEATS, seed: 3, board: 'Board3Frontiers' }, gameRegistry()).state)).toBe(false)
    expect(drawn({ ...game(), act: 2 })).toBe(false)
    const resolution = { act: 1, fate: 'believer', completed: false, short: 9, powerLost: 9, steps: [] } as const
    expect(drawn(withCampaignState(game(), { resolutions: { blue: [resolution] } }))).toBe(false)
  })

  it('reads every card left, the top first with its worth, then the two laws', () => {
    const shown = faithfulDisplay(taught(game(), 5))!
    const read = (face?: string): string =>
      renderToStaticMarkup(createElement(FaithfulReaderBody, { shown, face, onFace: () => {}, onClose: () => {} }))
    expect([...read().matchAll(/<span>([^<]+)<\/span><em>([^<]+)<\/em>/g)].map((m) => `${m[1]}: ${m[2]}`)).toEqual([
      'Faithful 4: on top, win +3',
      'Faithful 3: win +3',
      'Faithful 2: win +4',
      'Faithful 1: win +4',
      'Faithful Cards: law',
      'Pluralistic Faith: law',
    ])
    // It opens on the top card, and each entry shows its own.
    expect(read()).toContain('f08-09.webp')
    expect(read('f08-14')).toContain('f08-14.webp')
  })
})

describe('the Doctrine on screen', () => {
  const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
  const game = (): GameState => startGame(campaignOptions({ factions: SEATS, seed: 3, fates: fatesForSeats(SEATS) }), gameRegistry()).state

  it('is named under the played cards, with the side Faithful cards are played on', () => {
    for (const doctrine of FAITHFUL_SIDES) {
      const state = withCampaignState({ ...game(), act: 2 }, { laws: [DOCTRINAL_FAITH], faith: { doctrine, ideals: {} } })
      const markup = renderToStaticMarkup(createElement(PlayedCards, { state }))
      expect(markup).toContain(`<span>Doctrine of</span><b>${doctrine}</b>`)
      expect(markup).toContain(`Faithful cards are played on their ${doctrine} side`)
      // The stack had this place in Act I, and is gone.
      expect(markup).not.toContain('faith-top')
    }
    expect(renderToStaticMarkup(createElement(PlayedCards, { state: game() }))).not.toContain('doctrine')
  })

  it('Set Doctrine asks with the two sides of the card, each with its answer', () => {
    const sides = [
      { type: 'campaign/doctrine', faction: 'red' as const, side: 'Zeal', label: 'Leave the Doctrine at Zeal' },
      { type: 'campaign/doctrine', faction: 'red' as const, side: 'Wisdom', label: 'Turn the Doctrine to Wisdom' },
    ]
    const state = withCampaignState(
      { ...game(), act: 2 },
      { laws: [DOCTRINAL_FAITH], faith: { doctrine: 'Zeal', ideals: { Tyrant: 'Zeal', Tycoon: 'Zeal' } } },
    )
    const markup = renderToStaticMarkup(createElement(DoctrineSides, { state, sides }))
    expect([...markup.matchAll(/f08-22[ab]\.webp/g)].map((m) => m[0])).toEqual(['f08-22a.webp', 'f08-22b.webp'])
    expect([...markup.matchAll(/>([^<]+)<\/button>/g)].map((m) => m[1])).toEqual(sides.map((a) => a.label))
    // And the ambitions each side would leave open.
    expect([...markup.matchAll(/<span class="am-closed">([^<]+)</g)].map((m) => m[1])).toEqual([
      'Ideals of Zeal: Tycoon, Tyrant',
      'Ideals of Wisdom: none',
    ])
  })
})
