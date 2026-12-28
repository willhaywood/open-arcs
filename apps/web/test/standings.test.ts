/**
 * Who is winning each ambition (`standings.ts`), as the flags beside the ambition track draw it:
 * the counts, their places and what those would pay, for players ranked alone, for the out-of-play
 * resources of two players, and for the Commonwealth scored as one player.
 *
 * What a flag says it would pay is checked against the engine's own scoring of the same table.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { WAR_PROFITEERING, campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import {
  AmbitionsModule,
  Location,
  ScoreAmbitions,
  contentsOf,
  loadGame,
  move,
  phantomHolding,
  scoreAsOne,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Ambition, AmbitionMarker, FactionId, GameState, Resource, RuleHooks } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { AmbitionTrack } from '../src/components/AmbitionTrack.js'
import { StandingCard } from '../src/components/Standing.js'
import { showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'
import { standingOf, standingText } from '../src/standings.js'

const registry = gameRegistry()

// The track positions its flags in a layout effect, which a server render warns about and skips.
const quiet = vi.spyOn(console, 'error')
beforeAll(() => {
  quiet.mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return
    process.stderr.write(`${args.map(String).join(' ')}\n`)
  })
})
afterAll(() => quiet.mockRestore())

const SIX: AmbitionMarker = { high: 6, low: 3 }

/** A base game with nothing on anyone's slots. */
function table(factions: readonly FactionId[]): GameState {
  const { state } = startGame({ board: factions.length === 2 ? 'Board2Frontiers' : 'Board3Frontiers', factions, seed: 1 }, registry)
  let { resources } = state
  for (const f of factions) {
    for (const slot of slotsOf(state, f)) {
      for (const token of contentsOf(resources, slot)) resources = move(resources, token, `supply:${token.slice(0, token.indexOf('#'))}`)
    }
  }
  return { ...state, resources }
}

const having = (state: GameState, faction: FactionId, resource: Resource, n: number): GameState => {
  let { resources } = state
  for (let i = 0; i < n; i++) {
    resources = move(resources, supplyOf(resources, resource)[0]!, slotsOf(state, faction).find((s) => contentsOf(resources, s).length === 0)!)
  }
  return { ...state, resources }
}

const declared = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition) => ({ ambition, marker: SIX, round: 0 })),
})

const rows = (state: GameState, ambition: Ambition): unknown[] =>
  (standingOf(state, ambition)?.rows ?? []).map((r) => [r.who, r.value, r.rank, r.says, r.pays])

describe("an ambition's standing", () => {
  const psionics = (red: number, yellow: number, blue: number): GameState =>
    [['red', red] as const, ['yellow', yellow] as const, ['blue', blue] as const].reduce(
      (s, [f, n]) => having(s, f, 'Psionic', n),
      table(['red', 'yellow', 'blue']),
    )

  it('is every count there is, the most first, with its place and what it would pay', () => {
    expect(rows(declared(psionics(1, 2, 0), 'Empath'), 'Empath')).toEqual([
      ['yellow', 2, 'first', 'first', '+6'],
      ['red', 1, 'placed', 'second', '+3'],
    ])
  })

  it('has the places and no Power while it is not declared', () => {
    const s = psionics(1, 2, 0)
    expect(rows(s, 'Empath')).toEqual([
      ['yellow', 2, 'first', 'first', undefined],
      ['red', 1, 'placed', 'second', undefined],
    ])
    expect(standingText(standingOf(s, 'Empath')!)).toMatch(/^Empath, not declared\nYellow 2: first\nRed 1: second\n/)
  })

  it('has nobody first on a tie, which pays as second', () => {
    expect(rows(declared(psionics(2, 2, 1), 'Empath'), 'Empath')).toEqual([
      ['red', 2, 'placed', 'tied for first, paid as second', '+3'],
      ['yellow', 2, 'placed', 'tied for first, paid as second', '+3'],
      ['blue', 1, 'none', 'no place', undefined],
    ])
  })

  it('is none where nobody counts anything', () => {
    expect(standingOf(declared(psionics(0, 0, 0), 'Empath'), 'Empath')).toBeUndefined()
  })

  it('says what of a win is for cities', () => {
    let s = declared(psionics(0, 1, 0), 'Empath')
    for (const id of contentsOf(s.figures, Location.reserve('yellow')).filter((i) => i.includes('City'))) {
      s = { ...s, figures: move(s.figures, id, Location.system(s.board.systems[0]!)) }
    }
    expect(rows(s, 'Empath')).toEqual([['yellow', 1, 'first', 'first, with 5 for cities', '+11']])
  })

  it('says why a mode pays a place less, and what it adds beside the places', () => {
    const s = declared(psionics(1, 2, 0), 'Empath')
    const under = (hooks: RuleHooks): GameState => ({ ...s, hooks })
    expect(rows(under({ scoresPower: (_s, f) => f !== 'yellow' }), 'Empath')[0]).toEqual(['yellow', 2, 'first', 'first, but takes no Power', '+0'])
    expect(rows(under({ firstPaysSecond: () => true }), 'Empath')[0]).toEqual(['yellow', 2, 'first', 'first, paid as second', '+3'])
    const bonus = under({ ambitionBonus: (_s, f) => (f === 'blue' ? { power: 2, why: 'a test' } : undefined) })
    expect(standingOf(bonus, 'Empath')!.notes).toContain('Blue gains 2 more, for a test.')
    // Nothing is scored in an ambition not declared, so nothing is added.
    expect(standingOf({ ...bonus, declared: [] }, 'Empath')!.notes.join(' ')).not.toContain('a test')
  })

  it('counts the out-of-play resources of two players as a third, who is never paid', () => {
    const s = declared(having(table(['red', 'yellow']), 'red', 'Fuel', 1), 'Tycoon')
    expect(phantomHolding(s, 'Tycoon')).toBe(4)
    expect(rows(s, 'Tycoon')).toEqual([
      ['phantom', 4, 'first', 'first', undefined],
      ['red', 1, 'placed', 'second', '+3'],
    ])
    const { rows: counts, notes } = standingOf(s, 'Tycoon')!
    expect(counts[0]!.name).toBe('Out of play')
    expect(notes.join(' ')).toContain('never paid')
  })

  it('counts Weapons too toward Warlord, under War Profiteering', () => {
    const base = startGame(campaignOptions({ factions: ['red', 'yellow', 'blue'], seed: 3, fates: fatesForSeats(['red', 'yellow', 'blue']) }), registry).state
    const law = withCampaignState({ ...base, act: 2 }, { laws: [WAR_PROFITEERING], fates: { ...campaignState(base).fates, yellow: 'magnate' } })
    const armed = having(law, 'red', 'Weapon', 1)
    expect(standingOf(armed, 'Warlord')!.notes).toContain('Counts Trophies and Weapons, Guild cards included.')
  })

  describe('with names', () => {
    afterEach(() => showNames(null))

    it('calls the players by them', () => {
      showNames({ factions: ['red', 'yellow', 'blue'], names: { yellow: 'alex' } })
      expect(standingText(standingOf(psionics(0, 1, 0), 'Empath')!)).toContain('Alex 1: first')
    })
  })
})

describe('the Commonwealth scored as one player', () => {
  const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../saves/campaigns')
  const load = (key: string): GameState => loadGame(readFileSync(join(DIR, `kept-founder-${key}.json`), 'utf8'), registry).result.state

  it('has one count for its Members, whose win is split, and says what each has', () => {
    const state = load('score')
    const { total, paid } = scoreAsOne(state, 'Warlord')!
    const [first] = rows(state, 'Warlord')
    expect(first).toEqual(['group', total, 'first', 'first, split evenly', `+${Math.max(...Object.values(paid))} each`])
    expect(standingOf(state, 'Warlord')!.notes[0]).toMatch(/^The Commonwealth counts as one player: Red \d, Yellow \d, Blue \d\. Only an untied first place pays\.$/)
  })

  it('has a player outside it who beats it paid twice over, and a tie pay nobody', () => {
    const state = load('beaten')
    const { paid } = scoreAsOne(state, 'Empath')!
    expect(rows(state, 'Empath')[0]).toEqual(['blue', 1, 'first', 'first, against the Commonwealth', `+${paid.blue}`])
    const level = having(state, 'red', 'Psionic', 1)
    expect(scoreAsOne(level, 'Empath')!.first).toBe('tied')
    expect(rows(level, 'Empath').map((r) => (r as unknown[]).slice(2))).toEqual([
      ['placed', 'tied for first, which pays no one', undefined],
      ['placed', 'tied for first, which pays no one', undefined],
    ])
  })
})

describe('the flags and the detail', () => {
  const s = declared(having(having(table(['red', 'yellow', 'blue']), 'yellow', 'Psionic', 2), 'red', 'Relic', 1), 'Empath')

  it('are drawn for every ambition someone counts toward, declared or not', () => {
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state: s }))
    expect(markup.match(/class="amb-standing"/g)).toHaveLength(2)
    expect(markup).toContain('data-tip="Empath, if scored now\nYellow 2: first (+6)')
    expect(markup).toContain('data-tip="Keeper, not declared\nRed 1: first')
    expect(markup).toMatch(/class="amb-count first" style="background:#e0a92e;color:#fff">2</)
  })

  it('say the same', () => {
    const markup = renderToStaticMarkup(createElement(StandingCard, { standing: standingOf(s, 'Empath')!, x: 0, y: 0 }))
    expect(markup).toContain('<b>Yellow</b> first')
    expect(markup).toContain('+6')
    expect(markup).toContain('if scored now')
  })
})

describe('what a flag says it would pay', () => {
  it('is what the scoring pays', () => {
    const s = declared(
      having(having(having(having(table(['red', 'yellow', 'blue']), 'yellow', 'Psionic', 2), 'red', 'Psionic', 1), 'red', 'Relic', 1), 'blue', 'Relic', 1),
      'Empath',
      'Keeper',
    )
    const said: Partial<Record<string, number>> = {}
    for (const a of ['Empath', 'Keeper'] as const) {
      for (const r of standingOf(s, a)!.rows) said[r.who] = (said[r.who] ?? 0) + Number(r.pays ?? 0)
    }
    const after = AmbitionsModule.perform(s, ScoreAmbitions()).state.power
    expect(said).toEqual({ yellow: 6, red: 6, blue: 3 })
    for (const f of s.factions) expect((after[f] ?? 0) - (s.power[f] ?? 0), f).toBe(said[f] ?? 0)
  })
})
