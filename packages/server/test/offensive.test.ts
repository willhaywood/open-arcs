/**
 * The name filter (docs/17 section 7b), from both sides. That it lets real names through matters as
 * much as that it stops the rest: a player told their own name is not allowed has nowhere to go.
 */

import { describe, expect, it } from 'vitest'

import { isOffensive } from '../src/offensive.js'

describe('isOffensive', () => {
  it('refuses the plain words, inside a longer name and out', () => {
    for (const name of ['fuck', 'Fuck Blue', 'xXfuckXx', 'big cunt']) expect(isOffensive(name), name).toBe(true)
  })

  it('refuses them disguised', () => {
    for (const name of ['sh1t', '$h!t', 'fuuuuck', 'fück', 'f u c k', 'F.U.C.K', 'I f-u-c-k', 'ｆｕｃｋ', '𝓯𝓾𝓬𝓴']) {
      expect(isOffensive(name), name).toBe(true)
    }
  })

  it("refuses the hate terms the library's list leaves out", () => {
    for (const name of ['Hitler', 'H1tler', 'nazi', 'Space Nazis', 'wetback']) expect(isOffensive(name), name).toBe(true)
  })

  it('lets names and ordinary words through that have such letters in them', () => {
    const names = [
      'Dick', 'Dickson', 'Analise', 'Cummings', 'Cassandra', 'Bassett', 'Hassan', 'Hancock', 'Hitchcock', 'Nigel',
      'Nazim', 'Nazir', 'Scunthorpe', 'Essex', 'Raccoon', 'Pakistan', 'Titus', 'Van Dyke', 'J R Smith', 'A B C',
      'Commander Morgan', 'Assassin', 'Grape', 'Zoë', 'Łukasz', '李雷', 'Мария', 'Player 1', '🚀',
    ]
    expect(names.filter(isOffensive)).toEqual([])
    // Alone it is a name.
    expect(isOffensive('dick head')).toBe(true)
  })
})
