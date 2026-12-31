/**
 * What opens from the Trophies, Captives and Favors on a player's board: the pieces, by whose they
 * are, on every player's board alike. What is listed is held to the count it opens from.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { Favors, campaignOptions, favorsOf, fatesForSeats } from '@arcs/campaign'
import {
  CourtPile,
  HAPPY_HOSTS,
  Location,
  MODE_PIECES,
  NPC_PIECES,
  PIECES,
  RULES_VERSION,
  applyExternal,
  captiveTokens,
  contentsOf,
  courtCard,
  figureId,
  metric,
  move,
  parseFigureId,
  place,
  register,
  replayGame,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { ColorId, FactionId, GameState, Piece, Resource } from '@arcs/engine'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'

import { HeldList } from '../src/components/HeldPieces.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { heldBy, heldColors, heldText } from '../src/held-pieces.js'
import type { Pile } from '../src/held-pieces.js'
import { showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { colorOf } from '../src/theme.js'

;(globalThis as Record<string, unknown>)['React'] = React

const FOUR: FactionId[] = ['red', 'yellow', 'blue', 'white']
const PILES: readonly Pile[] = ['Trophies', 'Captives', 'Favors']
const registry = gameRegistry()

let base: GameState
let campaign: GameState
beforeAll(() => {
  base = startGame({ board: 'Board4MixUp1', factions: FOUR, seed: 1, rulesVersion: RULES_VERSION }, registry).state
  let r = startGame(campaignOptions({ factions: FOUR, seed: 5, fates: fatesForSeats(FOUR), rulesVersion: RULES_VERSION }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  campaign = r.state
})
afterEach(() => showNames(null))

/** `state` with so many of a color's pieces moved to a pile, from wherever they are but a pile. */
function sent(state: GameState, to: string, color: ColorId, piece: Piece, n = 1): GameState {
  let { figures } = state
  const taken = /^(trophies|captives|favors)/
  const ids = [...figures.at].filter(([id, at]) => {
    const p = parseFigureId(id)
    return p.color === color && p.piece === piece && !taken.test(at)
  })
  if (ids.length < n) throw new Error(`no ${n} ${color} ${piece}`)
  for (const [id] of ids.slice(0, n)) figures = move(figures, id, to)
  return { ...state, figures }
}

function vaulted(state: GameState, by: FactionId, held: readonly Resource[]): GameState {
  let resources = register(state.resources, Location.captives(by))
  for (const r of held) resources = move(resources, supplyOf(resources, r).at(-1)!, Location.captives(by))
  return { ...state, resources }
}

const said = (state: GameState, faction: FactionId, pile: Pile): string[] =>
  (heldBy(state, faction, pile)?.rows ?? []).map((r) => `${r.name}: ${r.says}`)
const text = (html: string): string => html.replaceAll('&#x27;', "'").replaceAll('&amp;', '&')
const boards = (state: GameState, current: FactionId = 'yellow'): string =>
  text(renderToStaticMarkup(createElement(PlayerBoards, { state, current })))
const list = (state: GameState, faction: FactionId, pile: Pile): string =>
  text(renderToStaticMarkup(createElement(HeldList, { inPile: heldBy(state, faction, pile)! })))
/** Each count on the boards that opens something, by what it says. */
const buttons = (html: string): string[] =>
  [...html.matchAll(/<button [^>]*class="pb-(?:mini-)?tally" aria-label="([^"]*)"/g)].map((m) => m[1]!)

describe('what is in a pile', () => {
  it('is listed by whose it is, in the order of play and then the others, a kind at a time', () => {
    let state = sent(campaign, Location.trophies('red'), 'white', 'Agent')
    state = sent(state, Location.trophies('red'), 'free', 'Starport')
    state = sent(state, Location.trophies('red'), 'free', 'City', 2)
    state = sent(state, Location.trophies('red'), 'blights', 'Blight', 2)
    state = sent(state, Location.trophies('red'), 'empire', 'Ship')
    state = sent(state, Location.trophies('red'), 'white', 'Ship', 2)
    state = sent(state, Location.trophies('red'), 'yellow', 'City')
    expect(new Set(said(state, 'red', 'Trophies'))).toEqual(
      new Set(['Yellow: 1 city', 'White: 2 ships, 1 agent', 'The Empire: 1 ship', 'The Blight: 2 Blight', 'The Free States: 2 cities, 1 starport']),
    )
    expect(said(state, 'red', 'Trophies').slice(0, 2)).toEqual(['Yellow: 1 city', 'White: 2 ships, 1 agent'])
    expect(heldBy(state, 'red', 'Trophies')).toMatchObject({ title: "Red's Trophies", count: 10 })
    for (const f of ['yellow', 'blue', 'white'] as const) expect(heldBy(state, f, 'Trophies')).toBeUndefined()
    expect(heldBy(state, 'red', 'Captives')).toBeUndefined()
  })

  it('has an art for each piece, a color to each side, and Trophies apart from Captives and Favors', () => {
    let state = sent(campaign, Location.captives('blue'), 'red', 'Agent', 3)
    state = sent(state, Location.captives('blue'), 'yellow', 'Ship')
    state = sent(state, Favors('blue'), 'red', 'Agent', 2)
    state = sent(state, Location.trophies('blue'), 'red', 'Ship')
    const rows = heldBy(state, 'blue', 'Captives')!.rows
    expect(rows.map((r) => [r.who, r.count, r.art.length])).toEqual([
      ['red', 3, 3],
      ['yellow', 1, 1],
    ])
    expect(rows[0]!.art[0]).toMatch(/figure\/r-agent\.webp$/)
    expect(rows[1]!.art[0]).toMatch(/figure\/y-ship\.webp$/)
    expect(heldColors('red').background).toBe(colorOf('red'))
    expect(heldColors('resources').background).not.toBe(colorOf('free'))
    expect(said(state, 'blue', 'Favors')).toEqual(['Red: 2 agents'])
    expect(said(state, 'blue', 'Trophies')).toEqual(['Red: 1 ship'])
  })

  it('has a name and an art for every kind of piece there is', () => {
    for (const piece of [...PIECES, ...NPC_PIECES, ...MODE_PIECES]) {
      const color = piece === 'Blight' ? 'blights' : 'yellow'
      const ids = [90, 91].map((n) => figureId(color, piece, n))
      const figures = place(campaign.figures, ids, Location.trophies('red'))
      const held = heldBy({ ...campaign, figures }, 'red', 'Trophies')
      expect(held?.rows.map((r) => r.says.toLowerCase().slice(0, 5)), piece).toEqual([`2 ${piece.toLowerCase().slice(0, 3)}`])
      expect(held?.rows[0]!.art, piece).toHaveLength(2)
    }
  })

  it('counts the resources Green Vault put with the Captives, after the pieces', () => {
    const state = vaulted(sent(campaign, Location.captives('red'), 'blue', 'Agent'), 'red', ['Fuel', 'Material', 'Fuel'])
    expect(said(state, 'red', 'Captives')).toEqual(['Blue: 1 agent', 'Green Vault: 1 Material, 2 Fuel'])
    const pile = heldBy(state, 'red', 'Captives')!
    expect(pile.count).toBe(4)
    expect(pile.rows[1]!.art.map((src) => src.split('/').at(-1))).toEqual(['material.webp', 'fuel.webp', 'fuel.webp'])
    // With them alone there is still something to see, and they are Captives and nothing else.
    const alone = vaulted(campaign, 'red', ['Fuel'])
    expect(said(alone, 'red', 'Captives')).toEqual(['Green Vault: 1 Fuel'])
    expect(heldBy(alone, 'red', 'Trophies')).toBeUndefined()
  })

  it('says what each counts toward, and who keeps some of their Captives', () => {
    let state = sent(campaign, Location.captives('red'), 'blue', 'Agent')
    state = sent(state, Location.trophies('red'), 'blue', 'Ship')
    state = sent(state, Favors('red'), 'blue', 'Agent')
    const notes = (s: GameState, pile: Pile): string => heldBy(s, 'red', pile)!.notes.join(' ')
    expect(notes(state, 'Trophies')).toMatch(/^From destroying others\. .*Warlord/)
    expect(notes(state, 'Captives')).toMatch(/^From securing and taxing others\. .*Tyrant.*scored\.$/)
    expect(notes(state, 'Favors')).toMatch(/Imperial Demand.*Summit/)
    expect(notes(state, 'Favors')).not.toMatch(/Tyrant|Warlord/)
    const mine = CourtPile.secured('red')
    const courtCards = state.courtCards.at.has(HAPPY_HOSTS)
      ? move(state.courtCards, HAPPY_HOSTS, mine)
      : place(state.courtCards, [HAPPY_HOSTS], mine)
    const hosted = { ...state, courtCards }
    expect(notes(hosted, 'Captives')).toContain(`but for any kept by ${courtCard(HAPPY_HOSTS).name}`)
    expect(notes(hosted, 'Trophies')).not.toContain('kept by')
  })

  it('goes by the names the players chose', () => {
    showNames({ factions: FOUR, names: { red: 'Robin', blue: 'Sam' } })
    const state = sent(sent(base, Location.captives('red'), 'blue', 'Agent', 2), Location.captives('red'), 'white', 'Agent')
    expect(heldText(heldBy(state, 'red', 'Captives')!)).toBe("Robin's Captives, 3. Sam: 2 agents. White: 1 agent.")
  })
})

describe('in saved games', () => {
  const dir = join(process.cwd(), 'saves/campaigns')
  const NAMES = ['happy-hosts-against', 'guild-supremacy-fair', 'guardian-wins', 'haven-share', 'kept-founder-beaten', 'judge-chapter', 'pilgrims-secure']
  const art = join(process.cwd(), 'apps/web/public')

  it.each(NAMES)('%s: lists all there is and draws each', (name) => {
    expect(readdirSync(dir)).toContain(`${name}.json`)
    const save = JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8')) as Parameters<typeof replayGame>[0] & {
      options: Parameters<typeof replayGame>[0]
      journal: string[]
    }
    const { state } = replayGame(save.options, save.journal, registry)
    const listed: string[] = []
    for (const f of state.factions) {
      const had: Record<Pile, number> = {
        Trophies: contentsOf(state.figures, Location.trophies(f)).length,
        Captives: metric(state, f, 'Tyrant'),
        Favors: favorsOf(state, f).length,
      }
      expect(had.Captives).toBe(contentsOf(state.figures, Location.captives(f)).length + captiveTokens(state.resources, f).length)
      for (const pile of PILES) {
        const held = heldBy(state, f, pile)
        expect(held?.count ?? 0).toBe(had[pile])
        if (held === undefined) continue
        listed.push(heldText(held))
        for (const row of held.rows) {
          expect(row.art).toHaveLength(row.count)
          for (const src of row.art) expect(existsSync(join(art, src.slice(src.indexOf('game-assets'))))).toBe(true)
        }
      }
    }
    // Every count with anything behind it opens it, on every board, whoever's turn it is.
    for (const f of state.factions) expect(new Set(buttons(boards(state, f)))).toEqual(new Set(listed))
  })
})

describe('on the boards', () => {
  it('a count opens what is in it on the full board and on a rival’s, and one of nothing does not', () => {
    let state = sent(base, Location.captives('yellow'), 'red', 'Agent', 2)
    state = sent(state, Location.trophies('red'), 'yellow', 'Ship')
    const html = boards(state)
    expect(buttons(html)).toEqual(["Yellow's Captives, 2. Red: 2 agents.", "Red's Trophies, 1. Yellow: 1 ship."])
    // The rest are as they were, with their tips.
    expect(html.split('title="Trophies — from destroying others"')).toHaveLength(4)
    expect(html.split('title="Captives — from securing and taxing others"')).toHaveLength(4)
    expect(html.match(/aria-expanded="false"/g)?.length).toBeGreaterThanOrEqual(2)
    expect(html).not.toContain('held-panel')
  })

  it('has Favors only where there are any, and none in a base game', () => {
    expect(boards(base)).not.toContain('Favors')
    expect(boards(campaign)).not.toContain('Favors')
    const favored = boards(sent(campaign, Favors('white'), 'blue', 'Agent'))
    expect(buttons(favored)).toEqual(["White's Favors, 1. Blue: 1 agent."])
  })

  it('the panel lists a side to a row, with its count in its color', () => {
    const state = vaulted(sent(sent(campaign, Location.captives('red'), 'blue', 'Agent', 2), Location.captives('red'), 'white', 'Ship'), 'red', ['Fuel'])
    const html = list(state, 'red', 'Captives')
    expect(html).toContain("Red's Captives<span>4</span>")
    expect(html.split('class="held-row"')).toHaveLength(4)
    expect(html).toMatch(new RegExp(`background:${colorOf('blue')};[^>]*>2</span><span class="held-whose"><b>Blue</b>2 agents<`))
    expect(html).toContain('<b>Green Vault</b>1 Fuel<')
    expect(html.match(/<img /g)).toHaveLength(4)
    expect(html.match(/<p>/g)).toHaveLength(2)
  })
})

describe('its styles', () => {
  const css = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8')
  const rule = (selector: string): string => {
    const at = css.indexOf(`\n${selector} {`)
    expect(at, selector).toBeGreaterThan(0)
    return css.slice(at, css.indexOf('}', at))
  }
  const layer = (selector: string): number => Number(/z-index: (\d+)/.exec(rule(selector))![1])

  it('is over the boards and under every window', () => {
    expect(layer('.held-panel')).toBeGreaterThan(layer('.player-boards'))
    expect(layer('.held-panel')).toBeLessThan(layer('.court-modal'))
    expect(layer('.held-panel')).toBeLessThan(300)
    expect(rule('.held-panel')).toMatch(/position: fixed/)
  })

  it('lets a mouse that only rests on a count through, and takes taps once it is kept open', () => {
    expect(rule('.held-panel')).toMatch(/pointer-events: none/)
    expect(rule('.held-panel.kept')).toMatch(/pointer-events: auto/)
  })

  it('fits any screen, and a phone’s counts do not run off the board', () => {
    expect(rule('.held-panel')).toMatch(/max-width: min\(320px, calc\(100vw - 16px\)\)/)
    expect(rule('.held-panel')).toMatch(/max-height: calc\(100dvh - 16px\)/)
    expect(css).toMatch(/\n {2}\.pb-head,\n {2}\.pb-slots-row,\n {2}\.pb-lower \{\n {4}flex-wrap: wrap;/)
    expect(css).toMatch(/\(pointer: coarse\) \{\n {2}button\.pb-mini-tally::before \{[^}]*inset: -12px -6px -5px;/)
  })
})
