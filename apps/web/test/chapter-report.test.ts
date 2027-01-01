/**
 * The chapter report's parsing: the engine's exact scoring prose in, structured results out.
 *
 * The parser is deliberately coupled to the log formats in `rules/ambitions.ts` — the engine
 * keeps no structured scoring record, so the prose is the record. These tests pin every line
 * shape the scorer can emit, and the noise case pins the property that makes the coupling safe:
 * a line that matches nothing is ignored, and the section ends at the next chapter's deal.
 */

import { BLIGHTKIN_AMBITION, EDENGUARD_AMBITION, GUILD_SUPREMACY, WAR_PROFITEERING, campaignOptions, fatesForSeats, gardens, greenPlanets, withCampaignState } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  ResourceSlot,
  StartChapter,
  contentsOf,
  defaultRegistry,
  move,
  moveAll,
  parseFigureId,
  parseResourceToken,
  register,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Ambition, Continue, FactionId, GameState, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { buildChapterReport, chapterFollows, scoringReport } from '../src/chapter-report.js'
import { Holdings } from '../src/components/ChapterInterlude.js'
import { gameRegistry } from '../src/registry.js'

const registry = defaultRegistry()
const THREE: readonly FactionId[] = ['red', 'yellow', 'blue']

/** A real engine state to hang the crafted fields on — `metric` needs genuine internals. */
function base(): GameState {
  return startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1 }, registry).state
}

/** A prev/next pair around a crafted scoring delta. */
function boundary(
  scoringLines: string[],
  edit: {
    declared?: GameState['declared']
    powerBefore?: Record<string, number>
    powerAfter?: Record<string, number>
  } = {},
): { prev: GameState; next: GameState } {
  const s = base()
  const prev: GameState = {
    ...s,
    chapter: 2,
    declared: edit.declared ?? [
      { ambition: 'Tycoon', marker: { high: 5, low: 3 }, round: 2 },
    ],
    power: edit.powerBefore ?? { red: 3, yellow: 1, blue: 0 },
  }
  const next: GameState = {
    ...s,
    chapter: 3,
    declared: [],
    power: edit.powerAfter ?? { red: 8, yellow: 4, blue: 0 },
    log: [
      ...s.log,
      ...scoringLines,
      'Chapter 3: dealt 6 cards each',
      // Lines after the deal belong to the next chapter and must not parse into this report.
      'red won Empath for 99 power',
    ],
  }
  return { prev, next }
}

describe('chapter boundaries', () => {
  it('the next chapter follows a bump, or a question asked before it; not standing still', () => {
    const { prev, next } = boundary([])
    const idle: Continue = { kind: 'ask', faction: 'red', actions: [{ type: 'turn/lead', faction: 'red' }] }
    expect(chapterFollows(prev, { state: next, continue: idle })).toBe(true)
    expect(chapterFollows(prev, { state: prev, continue: idle })).toBe(false)
    // A city home from the scoring covered a slot, and its owner sees to it before the next deal.
    const done = { type: 'resources/arrange-done', faction: 'red', then: StartChapter() }
    expect(chapterFollows(prev, { state: prev, continue: { kind: 'ask', faction: 'red', actions: [done] } })).toBe(true)
  })

  it('is scored once, whether the counter bumps then or after a question', () => {
    const { prev, next } = boundary([])
    const scored = { ...prev, ambitionWins: [] }
    expect(scoringReport(prev, scored)?.chapter).toBe(2)
    expect(scoringReport(scored, { ...next, ambitionWins: scored.ambitionWins })).toBeNull()
  })

  it('the final chapter never bumps — the scoring itself is its boundary', () => {
    const s = base()
    const prev = { ...s, chapter: 5 }
    const next = { ...s, chapter: 5, isOver: true, ambitionWins: [] }
    expect(scoringReport(prev, next)).not.toBeNull()
    expect(scoringReport(prev, prev)).toBeNull()
    // A campaign act's last chapter: scored, and the game goes on into the Intermission.
    const intermission = { ...s, chapter: 3, ambitionWins: [] }
    expect(scoringReport({ ...s, chapter: 3 }, intermission)?.chapter).toBe(3)
    // The answer that ends the game after the Intermission's questions scores nothing.
    expect(scoringReport(intermission, { ...intermission, isOver: true })).toBeNull()
  })
})

describe('parsing the scoring prose', () => {
  it('a win and a second place, with their powers', () => {
    const { prev, next } = boundary([
      'red won Tycoon for 7 power',
      'yellow placed second in Tycoon for 3 power',
    ])
    const r = buildChapterReport(prev, next)
    expect(r.chapter).toBe(2)
    const tycoon = r.results.find((x) => x.ambition === 'Tycoon')!
    expect(tycoon.awards).toEqual([
      { faction: 'red', place: 'first', power: 7, demoted: false },
      { faction: 'yellow', place: 'second', power: 3, demoted: false },
    ])
    expect(tycoon.markers).toEqual([{ high: 5, low: 3 }])
    expect(tycoon.noOneScored).toBe(false)
  })

  it('demotions carry their flag: a leader-limited win and a zeroed second', () => {
    const { prev, next } = boundary([
      'red won Tycoon but takes only 3 power (their leader)',
      'yellow placed second in Tycoon but takes no power (their leader)',
    ])
    const tycoon = buildChapterReport(prev, next).results[0]!
    expect(tycoon.awards).toEqual([
      { faction: 'red', place: 'first', power: 3, demoted: true },
      { faction: 'yellow', place: 'second', power: 0, demoted: true },
    ])
  })

  it('a win Vow of Survival pays as second place', () => {
    const { prev, next } = boundary(['red won Tycoon but takes only 3 power, as second place does', 'yellow placed second in Tycoon for 3 power'])
    expect(buildChapterReport(prev, next).results[0]!.awards).toEqual([
      { faction: 'red', place: 'first', power: 3, demoted: false, asSecond: true },
      { faction: 'yellow', place: 'second', power: 3, demoted: false },
    ])
  })

  it('ties, including the Proud zero', () => {
    const { prev, next } = boundary([
      'red tied Tycoon for 3 power',
      'blue tied Tycoon but takes no power (their leader)',
    ])
    const tycoon = buildChapterReport(prev, next).results[0]!
    expect(tycoon.awards).toEqual([
      { faction: 'red', place: 'tied', power: 3, demoted: false },
      { faction: 'blue', place: 'tied', power: 0, demoted: true },
    ])
  })

  it('the two-player phantom occupies places without earning awards', () => {
    const { prev, next } = boundary([
      'the out-of-play resources lead Tycoon; no one takes first',
      'red placed second in Tycoon for 3 power',
    ])
    const tycoon = buildChapterReport(prev, next).results[0]!
    expect(tycoon.phantom).toEqual(['first'])
    expect(tycoon.awards).toEqual([{ faction: 'red', place: 'second', power: 3, demoted: false }])
  })

  it('an ambition nobody qualified for', () => {
    const { prev, next } = boundary(['No one scored Tycoon'])
    const tycoon = buildChapterReport(prev, next).results[0]!
    expect(tycoon.noOneScored).toBe(true)
    expect(tycoon.awards).toEqual([])
  })

  it('cleanup kinds parse singly and together', () => {
    for (const [line, want] of [
      ['Chapter cleanup: all trophies returned', { trophies: true, captives: false, kept: [] }],
      ['Chapter cleanup: all captives returned', { trophies: false, captives: true, kept: [] }],
      ['Chapter cleanup: all trophies and captives returned', { trophies: true, captives: true, kept: [] }],
      [
        'Chapter cleanup: all captives returned, except 1 captive red kept, except 2 captives blue kept',
        { trophies: false, captives: true, kept: [{ faction: 'red', n: 1, by: 'a card of theirs' }, { faction: 'blue', n: 2, by: 'a card of theirs' }] },
      ],
      ['Chapter cleanup: all captives returned, except 1 captive blue kept', { trophies: false, captives: true, kept: [{ faction: 'blue', n: 1, by: 'a card of theirs' }] }],
    ] as const) {
      const { prev, next } = boundary([line])
      expect(buildChapterReport(prev, next).cleanup).toEqual(want)
    }
  })

  it('ignores the noise sharing the delta, and stops at the deal', () => {
    const { prev, next } = boundary([
      'red discarded 2 Fuel (their leader)',
      'red won Tycoon for 7 power',
      'yellow drew Aggression-2 (held by a Union)',
      'round over — 4 played cards discarded',
    ])
    const r = buildChapterReport(prev, next)
    // Exactly one award — none of the noise lines matched, and the post-deal
    // "red won Empath for 99 power" line never entered this chapter's report.
    expect(r.results.flatMap((x) => x.awards)).toHaveLength(1)
    expect(r.results.some((x) => x.ambition === 'Empath')).toBe(false)
  })

  it('stacked declarations keep every marker, and power rows diff before/after', () => {
    const { prev, next } = boundary(['red won Tycoon for 12 power'], {
      declared: [
        { ambition: 'Tycoon', marker: { high: 5, low: 3 }, round: 1 },
        { ambition: 'Tycoon', marker: { high: 4, low: 2 }, round: 3 },
      ],
      powerBefore: { red: 0, yellow: 2, blue: 2 },
      powerAfter: { red: 12, yellow: 2, blue: 2 },
    })
    const r = buildChapterReport(prev, next)
    expect(r.results[0]!.markers).toEqual([
      { high: 5, low: 3 },
      { high: 4, low: 2 },
    ])
    expect(r.power).toEqual([
      { faction: 'red', before: 0, after: 12 },
      { faction: 'yellow', before: 2, after: 2 },
      { faction: 'blue', before: 2, after: 2 },
    ])
  })
})

describe('what each player held as an ambition was counted', () => {
  /**
   * Red with two Trophies, or as many as given, and a Weapon, in a campaign, with a declaration of each ambition named.
   */
  const table = (warProfiteering: boolean, trophies = 2): GameState => {
    const seats = [...THREE]
    const start = startGame(campaignOptions({ factions: seats, seed: 1, fates: fatesForSeats(seats, {}) }), gameRegistry()).state
    let { figures, resources } = start
    const ships = contentsOf(figures, Location.reserve('blue')).filter((id) => parseFigureId(id).piece === 'Ship')
    for (const id of ships.slice(0, trophies)) figures = move(figures, id, Location.trophies('red'))
    const slot = slotsOf(start, 'red').find((s) => contentsOf(resources, s).length === 0)!
    resources = move(resources, supplyOf(resources, 'Weapon')[0]!, slot)
    const declared = (['Warlord', 'Keeper'] as const).map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 }))
    const state = { ...start, act: 2, figures, resources, declared }
    return withCampaignState(state, warProfiteering ? { laws: [WAR_PROFITEERING], monopolies: { Relic: 'yellow' } } : {})
  }
  const rows = (prev: GameState, ambition: string): string[] => {
    const r = buildChapterReport(prev, prev).results.find((x) => x.ambition === ambition)!
    const html = renderToStaticMarkup(createElement(Holdings, { r, prev }))
    return [...html.matchAll(/class="il-holding" title="([^"]*)">(.*?)(?=<span class="il-holding"|<\/div>$)/g)].map(
      (m) => `${m[1]} | ${m[2]!.replace(/<img[^>]*alt="(\w+)"[^>]*>/g, '$1 ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}`,
    )
  }

  it('says Weapons apart from Trophies under War Profiteering, and only then', () => {
    expect(rows(table(true), 'Warlord')).toEqual(['red: 3 | 2 trophies Weapon ×1'])
    expect(rows(table(false), 'Warlord')).toEqual(['red: 2 | 2 trophies'])
  })

  it('has a word for one Trophy and for one Captive', () => {
    expect(rows(table(false, 1), 'Warlord')).toEqual(['red: 1 | 1 trophy'])
    const base = table(false)
    const fuel = supplyOf(base.resources, 'Fuel').slice(0, 1)
    const state: GameState = {
      ...base,
      resources: moveAll(register(base.resources, Location.captives('red')), fuel, Location.captives('red')),
      declared: [{ ambition: 'Tyrant', marker: { high: 5, low: 3 }, round: 1 }],
    }
    expect(rows(state, 'Tyrant')).toEqual(['red: 1 | 1 captive'])
  })

  it("reads an ambition a mode adds, and counts Edenguard in planets, and a vault's resources as Captives", () => {
    const base = table(false)
    const fuel = supplyOf(base.resources, 'Fuel').slice(0, 2)
    const state = withCampaignState(
      {
        ...base,
        ambitions: base.ambitions.flatMap((a): readonly Ambition[] => (a === 'Tycoon' ? [a, 'Edenguard'] : [a])),
        resources: moveAll(register(base.resources, Location.captives('red')), fuel, Location.captives('red')),
        declared: (['Edenguard', 'Tyrant'] as const).map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 })),
      },
      { laws: [EDENGUARD_AMBITION] },
    )
    const next = { ...state, log: [...state.log, 'red won Edenguard for 5 power', 'red won Tyrant for 5 power', 'Chapter cleanup: all captives returned'] }
    const report = buildChapterReport(state, next)
    expect(report.results.map((x) => [x.ambition, x.awards.map((a) => a.power)])).toEqual([['Edenguard', [5]], ['Tyrant', [5]]])
    const planets = greenPlanets(state, 'red').length
    expect(planets).toBeGreaterThan(0)
    expect(rows(state, 'Edenguard')).toContain(`red: ${planets} | ${planets === 1 ? '1 planet' : `${planets} planets`}`)
    expect(rows(state, 'Tyrant')).toEqual(['red: 2 | 2 captives'])
  })

  it('counts Blightkin in systems', () => {
    const base = table(false)
    const blight = contentsOf(base.figures, Location.reserve('blights'))[0]!
    const beside = (s: SystemId): GameState =>
      withCampaignState(
        {
          ...base,
          ambitions: [...base.ambitions, 'Blightkin'],
          figures: move(base.figures, blight, Location.system(s)),
          declared: [{ ambition: 'Blightkin', marker: { high: 5, low: 3 }, round: 1 }],
        },
        { laws: [BLIGHTKIN_AMBITION] },
      )
    const state = base.board.systems.map(beside).find((x) => gardens(x, 'red').length > gardens(base, 'red').length)!
    const n = gardens(state, 'red').length
    expect(rows(state, 'Blightkin')).toContain(`red: ${n} | ${n === 1 ? '1 system' : `${n} systems`}`)
  })

  /** Nobody with a resource, and red with 2 Trophies and these Guild cards. */
  const carded = (cards: readonly string[], law?: string): GameState => {
    const start = table(false)
    const held = start.factions.flatMap((f) => slotsOf(start, f)).flatMap((s) => contentsOf(start.resources, s))
    let resources = start.resources
    for (const token of held) resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
    const courtCards = moveAll(start.courtCards, cards, CourtPile.secured('red'))
    return withCampaignState({ ...start, resources, courtCards }, law === undefined ? {} : { laws: [law] })
  }

  it('says what Guild cards added, for a player with nothing else and beside a resource', () => {
    const state = carded(['bc23', 'bc24'])
    expect(rows(state, 'Keeper')).toEqual(['red: 2 | 2 from cards'])
    const slot = slotsOf(state, 'red')[0]!
    const both = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Relic')[0]!, slot) }
    expect(rows(both, 'Keeper')).toEqual(['red: 3 | Relic ×1 2 from cards'])
  })

  it('says 2 from a single Guild card under Guild Supremacy', () => {
    expect(rows(carded(['bc23'], GUILD_SUPREMACY), 'Keeper')).toEqual(['red: 2 | 2 from cards'])
  })

  it('says Weapon cards under Warlord by War Profiteering, and only then', () => {
    expect(rows(carded(['bc11'], WAR_PROFITEERING), 'Warlord')).toEqual(['red: 3 | 2 trophies 1 from cards'])
    expect(rows(carded(['bc11']), 'Warlord')).toEqual(['red: 2 | 2 trophies'])
  })

  it("counts a Monopoly's supply as its holder's", () => {
    const state = table(true)
    const left = supplyOf(state.resources, 'Relic').length
    expect(rows(state, 'Keeper').find((row) => row.startsWith('yellow'))).toMatch(new RegExp(`^yellow: \\d \\| Relic ×${left}`))
  })
})
