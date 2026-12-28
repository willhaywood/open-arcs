/**
 * What a Resolution card's steps do when its side is applied (docs/27 section 2.2), and the rules
 * version that turns a fate's side on (section 2.1). The steps are applied here directly, on a
 * campaign table.
 */

import { CourtPile, GOLEM_BEACON, applyExternal, contentsOf, locationOf, startGame } from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { FATES, campaignOptions, campaignRegistry, campaignState, fatesForSeats, notApplied, resolutionApplies } from '../src/index.js'
import type { FateId } from '../src/index.js'
import { LORE_TAKEN } from '../src/court.js'
import { COURT_SCRAP, SET_ASIDE, applyEffects, scrapSetAside } from '../src/effects.js'
import type { Effect } from '../src/effects.js'
import { FATE_ACTS, fateAct } from '../src/fate-acts.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']

function afterSetup(fates: Partial<Record<FactionId, FateId>>): GameState {
  let r: RuleResult = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, fates) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

const TABLE = afterSetup({ red: 'caretaker', yellow: 'partisan', blue: 'founder' })
const pile = (s: GameState, card: string): string | undefined => locationOf(s.courtCards, card)
const apply = (effects: readonly Effect[], state: GameState = TABLE): GameState =>
  applyEffects(state, 'blue', 'founder', effects)

describe('the steps of a Resolution card', () => {
  it('add cards to the Court deck, whether never dealt or held', () => {
    const held = apply([{ kind: 'gain', card: 'bc25', named: 'Galactic Bards' }])
    const next = apply([{ kind: 'to-court-deck', cards: ['bc25', 'f06-05'], named: 'x' }], held)
    expect(pile(next, 'bc25')).toBe(CourtPile.deck())
    expect(pile(next, 'f06-05')).toBe(CourtPile.deck())
  })

  it('gain a Guild card into the secured pile, and a lore card into the hand of lore', () => {
    const next = apply([
      { kind: 'gain', card: 'bc25', named: 'Galactic Bards' },
      { kind: 'gain', card: 'lore01', named: 'Tool Priests' },
    ])
    expect(contentsOf(next.courtCards, CourtPile.secured('blue'))).toContain('bc25')
    // A lore card held as one taken from the Court is: in `state.lores`, where every lore rule
    // looks, and not in the secured pile, where it could be stolen.
    expect(next.lores['blue']).toContain('lore01')
    expect(pile(next, 'lore01')).toBe(LORE_TAKEN)
  })

  it('scrap a card, and a lore card leaves the hand that holds it', () => {
    // The Caretaker holds Golem Beacon as lore from setup.
    expect(TABLE.lores['red']).toContain(GOLEM_BEACON)
    const next = apply([
      { kind: 'scrap', cards: [GOLEM_BEACON, 'f06-13'], named: 'x' },
    ])
    expect(next.lores['red']).not.toContain(GOLEM_BEACON)
    expect(pile(next, GOLEM_BEACON)).toBe(COURT_SCRAP)
    expect(pile(next, 'f06-13')).toBe(COURT_SCRAP)
  })

  it("set cards aside for the fate's next Resolution card, scrapped if its player takes another fate", () => {
    const next = apply([{ kind: 'set-aside', cards: ['f02-08', 'f02-09'], named: 'x', forAct: 2 }])
    expect(contentsOf(next.courtCards, SET_ASIDE('founder'))).toEqual(['f02-08', 'f02-09'])
    const scrapped = scrapSetAside(next, 'founder')
    expect(contentsOf(scrapped.courtCards, SET_ASIDE('founder'))).toEqual([])
    expect(pile(scrapped, 'f02-08')).toBe(COURT_SCRAP)
    // A fate with nothing set aside scraps nothing.
    expect(scrapSetAside(TABLE, 'magnate')).toBe(TABLE)
  })

  it('apply a step that reads the table by its own rule, and log a record with nothing to move', () => {
    const marked: Effect = {
      kind: 'custom',
      text: 'mark',
      cards: [],
      apply: (s) => ({ ...s, log: [...s.log, 'marked'] }),
    }
    const next = apply([marked, { kind: 'record', text: 'scrap Partisan Seizing' }])
    expect(next.log.at(-1)).toBe('marked')
    expect(next.courtCards).toBe(TABLE.courtCards)
  })

  it('bring a law into force, once', () => {
    const law = { kind: 'law', id: 'f01-08', on: true, named: 'Imperial Protectors' } as const
    expect(campaignState(apply([law, law])).laws).toEqual(['f01-08'])
  })

  it('scrap an edict from the rules booklet, once', () => {
    const edict = { kind: 'edict', id: 'f07-03', on: false, named: 'Use Imperial Foundries' } as const
    expect(campaignState(apply([edict, edict])).scrappedEdicts).toEqual(['f07-03'])
    expect(campaignState(TABLE).scrappedEdicts).toBeUndefined()
  })

  it('bring an edict into the rules booklet, once', () => {
    const edict = { kind: 'edict', id: 'f06-19', on: true, named: 'Guilds Decry Terror' } as const
    expect(campaignState(apply([edict, edict])).edicts).toEqual(['f06-19'])
  })

  it('take a law out of force, once, and leave the others', () => {
    const [on, other] = ['f08-23', 'f01-08'].map((id) => ({ kind: 'law', id, on: true, named: id }) as const)
    const off = { ...on!, on: false }
    expect(campaignState(apply([on!, other!, off, off])).laws).toEqual(['f01-08'])
    expect(campaignState(apply([off])).laws).toBeUndefined()
  })

  it('refuse a step with no rule to apply it by', () => {
    expect(() => apply([{ kind: 'custom', text: 'unwritten', cards: [] }])).toThrow(/no rules/)
  })
})

describe('the rules version a Resolution card is applied from', () => {
  /** The fates whose Act I card is applied under the newest rules, and the version each is from. */
  const APPLIED: Partial<Record<FateId, number>> = {
    partisan: 8,
    magnate: 9,
    founder: 10,
    caretaker: 11,
    believer: 12,
    advocate: 13,
    steward: 14,
    admiral: 15,
  }

  it('applies the cards built, each from its version, and says why the others are not', () => {
    for (const fate of Object.keys(FATE_ACTS) as FateId[]) {
      const from = APPLIED[fate]
      expect(resolutionApplies(fate, 1)).toBe(from !== undefined)
      if (from !== undefined) {
        expect(resolutionApplies(fate, 1, from)).toBe(true)
        expect(resolutionApplies(fate, 1, from - 1)).toBe(false)
      }
      // Of the Act II cards, the Hegemon's, the Partisan's, the Planet Breaker's, the Blight
      // Speaker's, the Admiral's, the Advocate's, the Believer's, the Warden's, the Founder's, the
      // Caretaker's, the Magnate's, the Pacifist's, the Peacekeeper's, the Steward's, the
      // Pathfinder's and the Pirate's are applied, each from the version that built its Act III.
      // That is every fate with one.
      const built = ['hegemon', 'partisan', 'planet-breaker', 'blight-speaker', 'admiral', 'advocate', 'believer', 'warden', 'founder', 'caretaker', 'magnate', 'pacifist', 'peacekeeper', 'steward', 'pathfinder', 'pirate']
      expect(resolutionApplies(fate, 2)).toBe(built.includes(fate))
    }
    expect([44, 45].map((version) => resolutionApplies('hegemon', 2, version))).toEqual([false, true])
    expect([45, 46].map((version) => resolutionApplies('partisan', 2, version))).toEqual([false, true])
    expect([46, 47].map((version) => resolutionApplies('planet-breaker', 2, version))).toEqual([false, true])
    expect([47, 48].map((version) => resolutionApplies('blight-speaker', 2, version))).toEqual([false, true])
    expect([48, 49].map((version) => resolutionApplies('admiral', 2, version))).toEqual([false, true])
    expect([49, 50].map((version) => resolutionApplies('advocate', 2, version))).toEqual([false, true])
    expect([50, 51].map((version) => resolutionApplies('believer', 2, version))).toEqual([false, true])
    expect([51, 52].map((version) => resolutionApplies('warden', 2, version))).toEqual([false, true])
    expect([52, 53].map((version) => resolutionApplies('founder', 2, version))).toEqual([false, true])
    expect([53, 54].map((version) => resolutionApplies('caretaker', 2, version))).toEqual([false, true])
    expect([54, 55].map((version) => resolutionApplies('magnate', 2, version))).toEqual([false, true])
    expect([55, 56].map((version) => resolutionApplies('pacifist', 2, version))).toEqual([false, true])
    expect([56, 57].map((version) => resolutionApplies('peacekeeper', 2, version))).toEqual([false, true])
    expect([57, 58].map((version) => resolutionApplies('steward', 2, version))).toEqual([false, true])
    expect([58, 59].map((version) => resolutionApplies('pathfinder', 2, version))).toEqual([false, true])
    expect([59, 60].map((version) => resolutionApplies('pirate', 2, version))).toEqual([false, true])
    for (const fate of FATES) {
      if (APPLIED[fate] === undefined) expect(notApplied(fate, 1)).toBe('not applied yet, as its cards are not built')
      else expect(notApplied(fate, 1)).toBe('not applied, as this game began before its cards were built')
    }
  })

  it("applies both sides of each card that is applied, on a table where the fate is seated", () => {
    for (const fate of (Object.keys(FATE_ACTS) as FateId[]).filter((f) => resolutionApplies(f, 1))) {
      const table = afterSetup({ red: fate, yellow: fate === 'founder' ? 'steward' : 'founder' })
      for (const completed of [true, false]) {
        const effects = fateAct(fate, 1).resolve!(table, 'red', completed)
        expect(() => applyEffects(table, 'red', fate, effects)).not.toThrow()
      }
    }
  })
})
