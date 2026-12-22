/**
 * The Believer's Faithful action cards on screen: the play buttons name the side, and the play
 * rail turns a card over so the side it was played on reads upright. And the kept Believer's
 * Doctrine: beside the played cards, and as the question that turns it.
 */

import { DOCTRINAL_FAITH, campaignOptions, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { FAITHFUL_SIDES, startGame } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { faithfulArt } from '../src/campaign-art.js'
import { DoctrineSides } from '../src/components/AskModal.js'
import { playLabel } from '../src/components/Hand.js'
import { PlayedCards, turnedOver } from '../src/components/PlayedCards.js'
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

describe('the Doctrine on screen', () => {
  const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
  const game = (): GameState => startGame(campaignOptions({ factions: SEATS, seed: 3, fates: fatesForSeats(SEATS) }), gameRegistry()).state

  it('is named under the played cards, with the side Faithful cards are played on', () => {
    for (const doctrine of FAITHFUL_SIDES) {
      const state = withCampaignState({ ...game(), act: 2 }, { laws: [DOCTRINAL_FAITH], faith: { doctrine, ideals: {} } })
      const markup = renderToStaticMarkup(createElement(PlayedCards, { state }))
      expect(markup).toContain(`<span>Doctrine of</span><b>${doctrine}</b>`)
      expect(markup).toContain(`Faithful cards are played on their ${doctrine} side`)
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
