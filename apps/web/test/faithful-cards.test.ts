/**
 * The Believer's Faithful action cards on screen: the play buttons name the side, and the play
 * rail turns a card over so the side it was played on reads upright.
 */

import { describe, expect, it } from 'vitest'

import { faithfulArt } from '../src/campaign-art.js'
import { playLabel } from '../src/components/Hand.js'
import { turnedOver } from '../src/components/PlayedCards.js'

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
