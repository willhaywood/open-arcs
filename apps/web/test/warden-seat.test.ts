/**
 * The Warden on the screens (docs/28 section 4), read off its saves in `saves/campaigns`: a city
 * with a Seat drawn as one, the cities Claim Fief may take ringed on the map, a Vassal's city ringed
 * for its Lord's Tax, and the dice window's warning of what Feudal Law provokes.
 *
 * Rendered to markup, with no browser.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { harmProvokes, seatsOnMap } from '@arcs/campaign'
import { applyExternal, loadGame } from '@arcs/engine'
import type { ColorId, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Battle } from '../src/components/Battle.js'
import { Board } from '../src/components/Board.js'
import { noSeatNote } from '../src/components/CardShelf.js'
import { gameRegistry } from '../src/registry.js'
import { SEAT_ART, figureArt } from '../src/theme.js'

const registry = gameRegistry()
const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../saves/campaigns')
const load = (file: string): RuleResult => loadGame(readFileSync(join(DIR, file), 'utf8'), registry).result
const map = (r: RuleResult): string => renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))

describe('the Warden on the screens', () => {
  it('rings each city a Seat may go above, and draws the one taken with its Seat', () => {
    const r = load('warden-seat.json')
    if (r.continue.kind !== 'ask') throw new Error('not parked on a question')
    const before = map(r)
    expect(before).toContain('Claim Fief — click your city to take its cluster’s Seat')
    for (const a of r.continue.actions) expect(before).toContain(`<title>${String(a['label']).replace(/'/g, '&#x27;')}</title>`)
    const art = figureArt(r.continue.faction, SEAT_ART)
    const drawn = (html: string): number => html.split(art).length - 1
    const after = applyExternal(r, r.continue.actions[0]!, registry)
    expect(seatsOnMap(after.state)).toHaveLength(seatsOnMap(r.state).length + 1)
    expect(drawn(map(after))).toBe(drawn(before) + 1)
  })

  it('says on the shelf where no city can take a Seat, before the card is given up', () => {
    const note = (file: string): string => {
      const r = load(file)
      if (r.continue.kind !== 'ask') throw new Error('not parked on a question')
      return noSeatNote(r.state, r.continue.actions[0]!)
    }
    // The Crisis comes with no city to take one, and the claim by choice with one that can.
    expect(note('warden-crisis.json')).toContain('You control no city now that can take a Seat')
    expect(note('warden-claim.json')).toBe('')
    expect(note('warden-seat.json')).toBe('')
  })

  it("rings a Vassal's city for its Lord's Tax, as it does a Loyal one", () => {
    const r = load('warden-tax.json')
    if (r.continue.kind !== 'ask') throw new Error('not parked on a question')
    const html = map(r)
    for (const a of r.continue.actions.filter((x) => x.type === 'action/tax-city')) {
      expect(html).toContain(`<title>${String(a['label']).replace(/'/g, '&#x27;')}</title>`)
    }
  })

  it('warns in the dice window of the Outrage an attack between Lord and Vassal provokes', () => {
    const r = load('warden-harm.json')
    if (r.continue.kind !== 'ask') throw new Error('not parked on a question')
    const roll = r.continue.actions.find((a) => a.type === 'battle/roll')!
    const types = harmProvokes(r.state, r.continue.faction, roll['enemy'] as ColorId, roll['system'] as SystemId)!
    const html = renderToStaticMarkup(createElement(Battle, { state: r.state, cont: r.continue }))
    expect(html).toContain('Feudal Law: a Lord and their Vassal.')
    expect(html).toContain(`${types.join(', ')}.`)
    // An attack elsewhere, on a Flagship or none, has no such line.
    const none = load('flagship-attack.json')
    expect(renderToStaticMarkup(createElement(Battle, { state: none.state, cont: none.continue }))).not.toContain('Feudal Law')
  })
})
