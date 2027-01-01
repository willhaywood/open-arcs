/**
 * What the Crises would do as the board stands (docs/10 section 2cc): worked out by playing them
 * forward (`crisis-forecast.ts`), and told in the table under the map (`ForecastTable.tsx`), by the
 * marks on it and in a system's tip.
 *
 * The positions are from recorded games, so that what is told is beside what the engine did.
 */

import { CAMPAIGN_MODULE, EVENT_CONTINUE, campaignOptions, campaignState, withCampaignState } from '@arcs/campaign'
import {
  BLIGHT_SOCIETY,
  CourtPile,
  PASSAGE_STORMS,
  PLANET_EATER_LOOSE,
  PLOT_TO_KIDNAP,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  decodeAction,
  isResourceToken,
  move,
  parseResourceToken,
  place,
  rng,
  startGame,
  usableSlots,
} from '@arcs/engine'
import type { Action, FactionId, GameState, SystemId } from '@arcs/engine'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AmbitionTrack } from '../src/components/AmbitionTrack.js'
import { Board } from '../src/components/Board.js'
import { CrisisTable } from '../src/components/CrisisTable.js'
import { SystemFacts } from '../src/components/SystemTip.js'
import { blightCrisisIn, canForecast, crisisForecast } from '../src/crisis-forecast.js'
import type { CrisisForecast, CrisisRow, Effect } from '../src/crisis-forecast.js'
import { CRISIS_RULE } from '../src/event-step.js'
import { showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const noop = (): void => {}

/** A recorded game after `n` of its actions. */
function recorded(name: string, n: number): GameState {
  const save = JSON.parse(readFileSync(join(import.meta.dirname, `../../../saves/campaigns/${name}.json`), 'utf8'))
  let r = startGame(save.options, registry)
  for (const line of save.journal.slice(0, n)) r = applyExternal(r, decodeAction(line), registry)
  return r.state
}
/** Three players in Act II, with three Blight Crises, three Fate Crises and Blight Looms in the Court. */
const three = recorded('consume-lore-court', 749)
/** Four in Act III, with Blight Crises in twelve systems, one of them on a Flagship. */
const four = recorded('judge-move', 1240)

/** The Court with `card` in `slot`, and what was there back in the deck. */
function inCourt(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}
const rowOf = (state: GameState, id: string): CrisisRow | undefined => crisisForecast(state).rows.find((r) => r.id === id)
const says = (effects: readonly Effect[] | undefined): string[] => (effects ?? []).map((e) => (e.on === undefined ? e.says : `${e.on}: ${e.says}`))
/** What a row or the total says, by side. */
const told = (effects: CrisisRow['effects'] | CrisisForecast['total']): Record<string, string[]> =>
  Object.fromEntries(Object.entries(effects).map(([who, list]) => [who, says(list)]))

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  // The board measures itself in a layout effect, which a server render skips and warns of.
  vi.spyOn(console, 'error').mockImplementation(noop)
})
afterEach(() => {
  showNames(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the Blight Crises', () => {
  /** What the engine reports of each, as `EventStop` shows it, when they are really resolved. */
  function resolved(state: GameState): Record<string, Record<string, string[]>> {
    const out: Record<string, Record<string, string[]>> = {}
    const roller = state.initiativeOrder[0]!
    const rolled = withCampaignState(state, {
      lastEvent: { chapter: state.chapter, round: state.round, roller, outcome: 'crises', cluster: 1, symbol: 'Arrow' },
    })
    let at = advance(rolled, { type: 'campaign/crises', then: { type: 'turn/lead-main', faction: roller } }, registry)
    for (;;) {
      const step = campaignState(at.state).step
      if (step?.kind !== 'blight') return out
      const count = (n: number, what: string): string[] => (n === 0 ? [] : [`${n} ship${n === 1 ? '' : 's'} ${what}`])
      out[step.system] = Object.fromEntries(
        step.strikes
          .map((s) => [s.whose, [...count(s.destroyed, 'lost'), ...count(s.nowDamaged, 'damaged')]] as const)
          .filter(([, list]) => list.length > 0),
      )
      const go = at.continue.kind === 'ask' ? at.continue.actions.find((a) => a.type === EVENT_CONTINUE) : undefined
      at = advance(at.state, go!, registry)
    }
  }

  it.each([
    ['three players', three],
    ['four players', four],
  ])('are told as the engine resolves them, with %s', (_, state) => {
    const real = resolved(state)
    const rows = crisisForecast(state).rows.filter((r) => r.hits !== undefined)
    expect(rows.map((r) => r.id)).toEqual(Object.keys(real))
    for (const row of rows) {
      // A Flagship's hits are on its board, where the engine counts pieces and the row names them.
      const ships = Object.fromEntries(Object.entries(told(row.effects)).filter(([, list]) => list.some((x) => /ships? /.test(x))))
      const theirs = Object.fromEntries(Object.entries(real[row.id]!).filter(([who]) => who in ships || row.effects[who] === undefined))
      expect(ships, row.id).toEqual(theirs)
    }
    expect(crisisForecast(state).systems).toEqual(rows.map((r) => r.id))
  })

  it('have the hits of the Blight there, 3 from a fresh one and 1 from a damaged one', () => {
    expect(rowOf(three, '2-Crescent')).toMatchObject({ hits: 3 })
    expect(rowOf(three, '2-Hex')).toMatchObject({ hits: 1 })
  })

  it('name what is hit on the board of a Flagship', () => {
    expect(told(rowOf(four, '5-Arrow')!.effects)).toEqual({ white: ['Hull Armor lost', 'Hull damaged'] })
  })

  it('say who may prevent one', () => {
    // Blue has a ship in 2-Crescent and in 2-Hex, and a Psionic to spend on Blight Society.
    const slot = usableSlots('blue', 6)[0]!
    const psionic = [...three.resources.at.keys()].find((id) => isResourceToken(id) && parseResourceToken(id).resource === 'Psionic')!
    const holder: GameState = {
      ...three,
      resources: move(three.resources, psionic, slot),
      lores: { ...three.lores, blue: [...(three.lores.blue ?? []), BLIGHT_SOCIETY] },
    }
    const blights = (state: GameState): CrisisRow[] => crisisForecast(state).rows.filter((r) => r.hits !== undefined)
    expect(blights(holder).map((r) => [r.id, r.prevents])).toEqual([
      ['2-Crescent', ['blue']],
      ['2-Hex', ['blue']],
      ['3-Crescent', []],
    ])
    expect(blights(three).flatMap((r) => r.prevents)).toEqual([])
    // What it does is told as if nobody did.
    expect(blights(holder).map((r) => told(r.effects))).toEqual(blights(three).map((r) => told(r.effects)))
    expect(cells(table(holder), '2-Hex 1 hit')[3]).toBe('1 damaged may prevent')
  })
})

/** The same game with the Planet Breaker's tokens in it, as it is where Planet-Eater Loose is. */
const breakable = withCampaignState(three, { hammer: {} })

describe("the cards' Crises", () => {
  it('follow the Blight, the Fate cards first and then the Court', () => {
    expect(crisisForecast(three).rows.map((r) => r.name)).toEqual([
      '2-Crescent',
      '2-Hex',
      '3-Crescent',
      'Golem Hearth',
      'Librarians',
      'Merchant League',
      'Blight Looms',
    ])
  })

  it('say what they do to each side, and who chooses', () => {
    expect(told(rowOf(three, 'f05-03')!.effects)).toEqual({ red: ['3 Golems awake'], yellow: ['1 Golem awake'] })
    expect(told(rowOf(three, 'f03-02')!.effects)).toEqual({ yellow: ['−1 Weapon'] })
    expect(rowOf(three, 'f05-13')).toMatchObject({ chooses: ['red'] })
    expect(told(rowOf(three, 'f05-13')!.effects)).toEqual({ red: ['loses Librarians'] })
  })

  it('say which dice it takes, where it turns on them', () => {
    expect(told(rowOf(three, 'cc15')!.effects)).toEqual({
      table: ['Arrow: Blight in 2-Arrow, 3-Arrow', 'Hex: Blight in 3-Hex', 'cluster 2: Blight repaired'],
    })
  })

  it('are told by their rule where something hidden decides', () => {
    for (const card of [PLANET_EATER_LOOSE, PLOT_TO_KIDNAP]) {
      const row = rowOf(inCourt(breakable, 4, card), card)
      expect(row, card).toMatchObject({ effects: {}, chooses: [], rule: CRISIS_RULE[card] })
      expect(row!.rule!.length, card).toBeGreaterThan(20)
    }
  })

  it('tell nothing of the order of the Court deck', () => {
    // Diplomatic Fiasco leaves the Court, and the next card comes in for it, which nobody has seen.
    // With Passage Storms there, a player would be asked something.
    const state = recorded('consume-lore-court', 1200)
    expect(crisisForecast(state).rows.map((r) => r.name)).toContain('Diplomatic Fiasco')
    const deck = contentsOf(state.courtCards, CourtPile.deck())
    const rest = deck.filter((card) => card !== PASSAGE_STORMS)
    expect(rest).toHaveLength(deck.length - 1)
    const withDeck = (cards: readonly string[]): CrisisForecast => {
      const contents = new Map(state.courtCards.contents)
      contents.set(CourtPile.deck(), cards)
      return crisisForecast({ ...state, courtCards: { ...state.courtCards, contents } })
    }
    expect(withDeck([PASSAGE_STORMS, ...rest])).toEqual(withDeck([...rest, PASSAGE_STORMS]))
  })

  it('go on from before one that something hidden decides, whatever it will do', () => {
    const without = crisisForecast(breakable)
    for (const card of [PLANET_EATER_LOOSE, PLOT_TO_KIDNAP]) {
      for (let seed = 1; seed <= 6; seed++) {
        const { rows, total } = crisisForecast({ ...inCourt(breakable, 1, card), rng: rng(seed) })
        expect(rows.filter((r) => r.id !== card), `${card} ${seed}`).toEqual(without.rows)
        expect(total, `${card} ${seed}`).toEqual(without.total)
      }
    }
  })
})

describe('the total', () => {
  it('is what every row comes to, without what turns on the dice', () => {
    expect(told(crisisForecast(three).total)).toEqual({
      empire: ['1 ship lost', '3 ships damaged'],
      red: ['2 ships damaged', 'loses Librarians', '3 Golems awake'],
      yellow: ['1 ship lost', '−1 Weapon', '1 Golem awake'],
      blue: ['1 ship damaged'],
    })
  })
})

describe('whether there is a forecast', () => {
  it('there is in a campaign, and not while an event is being resolved or when the game is over', () => {
    expect(canForecast(three)).toBe(true)
    const stopped = withCampaignState(three, {
      step: { kind: 'blight', system: '2-Hex', at: 1, of: 1, fresh: 0, damaged: 1, hits: 1, strikes: [] },
    })
    expect(canForecast(stopped)).toBe(false)
    expect(blightCrisisIn(stopped, '2-Hex')).toBeUndefined()
    expect(canForecast({ ...three, isOver: true })).toBe(false)
    const base = startGame({ factions: ['red', 'yellow', 'blue'], seed: 3, board: 'Board3Frontiers' }).state
    expect(base.ruleChain).not.toContain(CAMPAIGN_MODULE)
    expect(canForecast(base)).toBe(false)
    // Nor is one tried for.
    expect(console.error).not.toHaveBeenCalled()
    expect(blightCrisisIn(base, '2-Hex')).toBeUndefined()
  })

  it('there is none, and the game goes on, where the Crises cannot be played', () => {
    const broken: GameState = { ...three, figures: { ...three.figures, contents: new Map() } }
    expect(canForecast(broken)).toBe(false)
    expect(crisisForecast(broken)).toEqual({ rows: [], total: {}, systems: [] })
    expect(blightCrisisIn(broken, '2-Hex')).toBeUndefined()
  })

  it('there is one of nothing where no Blight is by a ship and no card has a Crisis', () => {
    const fates = { red: 'steward', yellow: 'founder', blue: 'admiral' } as const
    let { state } = startGame(campaignOptions({ factions: ['red', 'yellow', 'blue'], seed: 5, fates }), registry)
    for (const slot of [1, 2, 3, 4]) {
      const guild = contentsOf(state.courtCards, CourtPile.deck()).find((id) => courtCard(id).kind === 'guild')!
      state = inCourt(state, slot, guild)
    }
    expect(crisisForecast(state).rows.map((r) => r.name)).toEqual([])
    expect(crisisForecast(state).total).toEqual({})
    expect(text(table(state))).toMatch(/Nothing$/)
  })
})

const table = (state: GameState): string => renderToStaticMarkup(createElement(CrisisTable, { state, onClose: noop }))
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()
/** The cells of the row that starts with `name`, from left to right. */
function cells(html: string, name: string): string[] {
  const row = html.split('<tr').find((r) => text(`<${r.slice(r.indexOf('<th') + 1)}`).startsWith(name))!
  return row.split('<td').slice(1).map((c) => text(`<${c}`))
}

describe('the table', () => {
  it('is titled in a few words, with a column to each side by name', () => {
    showNames({ factions: three.factions, names: { red: 'Ada' } })
    const head = text(table(three).split('</tr>')[0]!)
    expect(head).toBe('Close Crisis (if resolved) Empire Ada yellow blue')
  })

  it('has the total, and then a row to a Crisis with each side in its column', () => {
    const html = table(three)
    expect(cells(html, 'Total')).toEqual(['1 lost 3 damaged', '2 damaged loses Librarians 3 Golems awake', '1 lost −1 Weapon 1 Golem awake', '1 damaged'])
    expect(cells(html, '2-Hex 1 hit')).toEqual(['', '1 damaged', '', '1 damaged'])
    expect(cells(html, '3-Crescent 3 hits')).toEqual(['1 lost', '1 damaged', '1 lost', ''])
    expect(cells(html, 'Librarians')).toEqual(['', 'loses Librarians chooses', '', ''])
    expect(html.indexOf('>Total<')).toBeLessThan(html.indexOf('>2-Crescent<'))
  })

  it('puts each under what it is from: Blight, the Fate cards players hold, or the Court', () => {
    const names = (html: string): string[] => html.split('<tr').map((r) => text(`<${r.slice(r.indexOf('<th') + 1).split('</th>')[0]}`))
    expect(names(table(three)).slice(2)).toEqual([
      'Total',
      'Blight',
      '2-Crescent 3 hits',
      '2-Hex 1 hit',
      '3-Crescent 3 hits',
      'Fate cards',
      'Golem Hearth',
      'Librarians',
      'Merchant League',
      'Court cards',
      'Blight Looms',
    ])
    // The one card in the Court here does nothing, so there is nothing to put under it.
    expect(table(four)).toContain('>Fate cards<')
    expect(table(four)).not.toContain('>Court cards<')
  })

  it("says a count in words for who cannot see the piece's art", () => {
    const html = table(three)
    expect(html).toContain('title="3 ships damaged"')
    expect(html.match(/title="1 ship lost"/g)!.length).toBe(4)
  })

  it('has what is nobody’s, and a rule, across the columns', () => {
    expect(cells(table(three), 'Blight Looms')).toEqual(['Arrow Blight in 2-Arrow, 3-Arrow Hex Blight in 3-Hex cluster 2 Blight repaired'])
    expect(table(three)).toContain(`<td class="cr-wide" colSpan="4">`)
    const loose = inCourt(breakable, 4, PLANET_EATER_LOOSE)
    expect(cells(table(loose), 'Planet-Eater Loose')).toEqual([CRISIS_RULE[PLANET_EATER_LOOSE]])
  })

  it('names the Crises that would do nothing in one line at the end', () => {
    const html = table(four)
    expect(cells(html, 'Nothing')).toEqual(['Guild Struggle'])
    expect(html.match(/Guild Struggle/g)).toHaveLength(1)
    expect(table(three)).not.toContain('>Nothing<')
    // One that asks somebody something is not nothing.
    expect(cells(html, 'Claims of Nobility')).toEqual(['', '', 'chooses', '', ''])
  })

  it('says each side beside what is its, for a phone, where there are no columns', () => {
    const row = table(three).split('<tr').find((r) => r.includes('>2-Hex<'))!
    expect([...row.matchAll(/<td data-side="([^"]*)"( class="none")?/g)].map((m) => [m[1], m[2] === undefined])).toEqual([
      ['Empire', false],
      ['red', true],
      ['yellow', false],
      ['blue', true],
    ])
  })
})

describe('where else it is told', () => {
  it('has a button under the map, beside the Empire’s, that says whether it is open', () => {
    const track = (props: object): string => renderToStaticMarkup(createElement(AmbitionTrack, { state: three, onEmpire: noop, ...props }))
    const button = (html: string): string => /<button[^>]*class="empire-panel crises[^>]*>Crisis<\/button>/.exec(html)![0]
    expect(button(track({ onForecast: noop }))).toContain('aria-expanded="false"')
    expect(button(track({ onForecast: noop }))).not.toContain('disabled')
    expect(button(track({ onForecast: noop, forecast: 'crises' }))).toContain('aria-expanded="true"')
    expect(button(track({ onForecast: noop, forecast: 'edicts' }))).toContain('aria-expanded="false"')
    // While an event is being resolved and in a replay there is nothing to open.
    expect(button(track({}))).toContain('disabled')
    expect(track({ onEmpire: undefined })).not.toContain('Crisis')
  })

  it('marks the systems with a Blight Crisis on the map while it is open', () => {
    const cont = { kind: 'ask' as const, faction: 'red' as FactionId, actions: [] as Action[] }
    const marks = (systems: readonly SystemId[]): number =>
      renderToStaticMarkup(createElement(Board, { state: three, cont, forecast: { systems, mark: 'struck' } })).split(
        'class="sys-mark struck',
      ).length - 1
    expect(marks([])).toBe(0)
    expect(marks(crisisForecast(three).systems)).toBe(3)
  })

  it('is in the tip of a system that has a Blight Crisis, and of no other', () => {
    const tip = (system: SystemId): string => text(renderToStaticMarkup(createElement(SystemFacts, { state: three, system })))
    expect(tip('2-Crescent')).toMatch(/Crisis 3 hits 3 damaged$/)
    expect(tip('3-Crescent')).toMatch(/Crisis 3 hits 1 lost 1 damaged 1 lost$/)
    expect(tip('2-Hex')).toMatch(/Crisis 1 hit 1 damaged 1 damaged$/)
    expect(tip('2-Arrow')).not.toContain('Crisis')
  })
})

describe('on a phone', () => {
  const css = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8')
  const phones = css.slice(css.indexOf('/* --- phones ---'))
  const sideways = phones.slice(phones.indexOf('@media (min-width: 521px) and (max-height: 500px)'))

  it('is up whichever tab is, as its button is on a tab of its own', () => {
    const hidden = /\.board-col:not\(\[data-tab='hand'\]\) :is\(([^)]*)\)/.exec(phones)![1]!
    expect(hidden).toContain('.event-band')
    expect(hidden).not.toContain('.crisis-band')
  })

  it('leaves the map in view, under it upright and beside it sideways', () => {
    expect(phones).toMatch(/\n {2}\.crisis-band \{\n {4}grid-column: 1;\n {4}grid-row: rest-start \/ tray-end;/)
    expect(sideways).toMatch(/\.crisis-band \{\n {4}grid-column: 2;/)
  })
})
