/**
 * The Empire sheet's door at the foot of the ambition column.
 *
 * It was a toolbar button; it moved under the ambition track to keep the header to one row
 * (docs/10 section 2ca). The column draws it only when given somewhere to send the click, which
 * the app does for a game with an Empire, so a base game has no panel.
 *
 * And the Cartels' supply, drawn as a count on the row of the ambition it counts toward, and the
 * Ideals of a Believer kept for Act II, with the ambitions they close.
 *
 * Rendered to markup, with no browser.
 */

import { DOCTRINAL_FAITH, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { AMBITIONS, Continue, CourtPile, place, startGame } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { AmbitionTrack, closedAmbitions } from '../src/components/AmbitionTrack.js'
import { hasEmpire } from '../src/components/EmpireSheet.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()

// The track positions its tooltips in a layout effect, which a server render warns about and
// skips. The warning says nothing about the markup asserted here.
const quiet = vi.spyOn(console, 'error')
beforeAll(() => {
  quiet.mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return
    process.stderr.write(`${args.map(String).join(' ')}\n`)
  })
})
afterAll(() => quiet.mockRestore())

function campaign(): GameState {
  return startGame(campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed: 3, fates: fatesForSeats(['red', 'yellow', 'blue', 'white']) }), registry).state
}

describe('the ambition column', () => {
  it('ends with the Empire panel when it has somewhere to open the sheet', () => {
    const state = campaign()
    expect(hasEmpire(state)).toBe(true)
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state, onEmpire: () => {} }))
    expect(markup).toContain('class="empire-panel"')
    expect(markup).toMatch(/class="empire-panel"[^>]*>Empire<\/button><\/div>$/)
  })

  it('has no Empire panel without one, as in a base game', () => {
    const state = startGame({ factions: ['red', 'yellow', 'blue', 'white'], seed: 3, board: 'Board4MixUp1' }).state
    expect(hasEmpire(state)).toBe(false)
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state }))
    expect(markup).not.toContain('empire-panel')
  })
})

describe("the Cartels' supply on the ambition rows", () => {
  /**
   * The Magnate's Material, Psionic, Relic and Weapon Cartels held by red. Each count sits on the
   * row its supply counts toward: Tycoon, Empath and Keeper. The Weapon Cartel's counts toward
   * none, by its errata, so it has no count.
   */
  it('draws each on the row of its ambition, and the Weapon Cartel on none', () => {
    const base = startGame({ factions: ['red', 'yellow', 'blue'], seed: 3, board: 'Board3MixUp' }).state
    const held = ['f03-07', 'f03-09', 'f03-10', 'f03-11']
    const state = { ...base, courtCards: place(base.courtCards, held, CourtPile.secured('red')) }
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state })).replaceAll('&#x27;', "'")
    const counts = [...markup.matchAll(/<span class="amb-cartel" style="top:([\d.]+%)[^"]*" data-tip="([^"]*)"/g)]
    expect(counts.map((m) => [m[1], m[2]!.slice(0, m[2]!.indexOf(':'))])).toEqual([
      ['27.5%', "red's Material Cartel"],
      ['93.5%', "red's Psionic Cartel"],
      ['77%', "red's Relic Cartel"],
    ])
    expect(counts[1]![2]).toContain("count toward red's Empath")
  })
})

describe("the kept Believer's Ideals", () => {
  /** Act II with yellow the Believer: Zeal up, a Wisdom Ideal on Tycoon and a Zeal one on Empath. */
  const faith = (): GameState => {
    const base = campaign()
    return withCampaignState(
      { ...base, act: 2 },
      {
        laws: [DOCTRINAL_FAITH],
        fates: { ...campaignState(base).fates, yellow: 'believer' },
        faith: { doctrine: 'Zeal', ideals: { Tycoon: 'Wisdom', Empath: 'Zeal' } },
      },
    )
  }

  it('are drawn in the boxes of their ambitions, each on its side', () => {
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state: faith() })).replaceAll('&#x27;', "'")
    const drawn = [...markup.matchAll(/class="amb-ideal" style="top:([\d.]+)%" data-tip="Ideal of (\w+)\. ([^"]*)"/g)]
    // Above the middle of Tycoon's box, at 27.5%, and of Empath's, at 93.5%.
    expect(drawn.map((m) => [Math.round(Number(m[1])), m[2]])).toEqual([[25, 'Wisdom'], [91, 'Zeal']])
    expect(drawn[0]![3]).toContain('you may declare Tycoon only while the Doctrine is Wisdom')
    expect(drawn[0]![3]).toContain("Winning it advances yellow's objective by the Power it pays.")
    expect([...markup.matchAll(/aria-label="Ideal of (\w+)"/g)].map((m) => m[1])).toEqual(['Wisdom', 'Zeal'])
    expect(renderToStaticMarkup(createElement(AmbitionTrack, { state: campaign() }))).not.toContain('amb-ideal')
  })

  it("say why an ambition is closed, to a player whose Faithful card cannot declare it", () => {
    const declare = Continue.ask('yellow', AMBITIONS.slice(1).map((ambition) => ({ type: 'ambition/declare', faction: 'yellow', ambition })), 'declare')
    const played = (cardId: string): GameState => ({ ...faith(), roundPlays: [{ faction: 'yellow', cardId, kind: 'lead' }] })
    expect(closedAmbitions(played('Faithful-5'), declare)).toEqual([['Tycoon', 'Tycoon closed: its Ideal is Wisdom']])
    // Nothing is closed to a card of a deck suit, nor in a game with no Doctrine.
    expect(closedAmbitions(played('Aggression-5'), declare)).toEqual([])
    expect(closedAmbitions({ ...campaign(), roundPlays: played('Faithful-5').roundPlays }, declare)).toEqual([])
    // Witnesses declares Empath and nothing else, so it says nothing of the rest.
    const witnesses = Continue.ask('yellow', [{ type: 'campaign/witness-declare', faction: 'yellow', ambition: 'Empath' }], 'declare')
    expect(closedAmbitions(played('Faithful-5'), witnesses)).toEqual([])
  })
})
