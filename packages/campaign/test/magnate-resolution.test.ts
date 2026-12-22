/**
 * The Magnate's Act I Resolution card (f03-03), applied from rules version 9 (docs/27 section 4).
 *
 * Completed: Elder Broker, Relic Fence and Prison Wardens go to the Court deck, the 5 Cartels are
 * set aside for the Magnate's Act II Resolution card, and Mining Interest and Shipping Interest
 * return from the Court discard pile to the Court deck. Failed: those three are scrapped and the
 * Cartels go to the Court deck.
 */

import {
  CourtPile,
  advance,
  applyExternal,
  contentsOf,
  locationOf,
  move,
  recordRulesVersion,
  startGame,
} from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry, campaignState, fatesForSeats, withCampaignState } from '../src/index.js'
import type { FateId } from '../src/index.js'
import { COURT_SCRAP, SET_ASIDE } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

import { chooseOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const FATES: Partial<Record<FactionId, FateId>> = { red: 'caretaker', yellow: 'magnate', blue: 'founder' }

const BROKER_FENCE_WARDENS = ['f03-04', 'f03-05', 'f03-06']
const CARTELS = ['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11']
const MINING_INTEREST = 'bc02'
const SHIPPING_INTEREST = 'bc09'

/** A game after setup, recorded under `rulesVersion`, or the newest rules. */
function afterSetup(rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, FATES) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/**
 * The last chapter's win check, with the Magnate's objective marker on `marker`: 0 completes it.
 * It stops where each player chooses a fate for Act II.
 */
function endAct(state: GameState, marker: number): RuleResult {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, yellow: marker } },
  )
  return advance(last, { type: 'ambition/check-win' }, registry)
}

const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)

/** Court cards moved to a pile. */
const moved = (state: GameState, cards: readonly string[], pile: string): GameState => ({
  ...state,
  courtCards: cards.reduce((c, card) => move(c, card, pile), state.courtCards),
})

describe("the Magnate's Resolution card (f03-03)", () => {
  it('completed: three cards to the Court deck, and the Cartels set aside until Choose Fate scraps them', () => {
    const ended = endAct(afterSetup(), 0)
    const out = ended.state
    for (const card of BROKER_FENCE_WARDENS) expect(at(out, card)).toBe(CourtPile.deck())
    for (const card of CARTELS) expect(at(out, card)).toBe(SET_ASIDE('magnate'))
    expect(out.log).toContain("yellow's Resolution: add Elder Broker, Relic Fence and Prison Wardens to the Court deck")
    expect(out.log).toContain("yellow's Resolution: set the 5 Cartels aside for the Magnate's Act II Resolution card")
    // No Interest was in the discard pile, so there is no step to return one.
    expect(out.log.filter((l) => l.startsWith("yellow's Resolution"))).toHaveLength(2)

    // Taking another fate for Act II scraps the rest of the Fate Set. Keeping the Magnate leaves
    // the Cartels where they are, for Act II's own Resolution card.
    for (const [kept, pile] of [[false, COURT_SCRAP], [true, SET_ASIDE('magnate')]] as const) {
      let r = ended
      while (r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate') {
        const pick = r.continue.actions.find((a) => r.continue.kind === 'ask' && r.continue.faction === 'yellow' && (a['fate'] === 'magnate') === kept)
        r = applyExternal(r, pick ?? r.continue.actions[0], registry)
      }
      for (const card of CARTELS) expect(at(r.state, card), `kept: ${kept}`).toBe(pile)
      for (const card of BROKER_FENCE_WARDENS) expect(at(r.state, card)).toBe(CourtPile.deck())
    }
  })

  /**
   * "If Mining Interest or Shipping Interest is in the Court discard pile, put it into the Court
   * deck." Resolve Fate comes before Clear Court scraps the discard pile.
   */
  it('completed: an Interest in the Court discard pile returns to the Court deck, and one held stays', () => {
    let state = moved(afterSetup(), [MINING_INTEREST], CourtPile.discard())
    state = moved(state, [SHIPPING_INTEREST], CourtPile.secured('red'))
    const out = endAct(state, 0).state
    expect(at(out, MINING_INTEREST)).toBe(CourtPile.deck())
    expect(at(out, SHIPPING_INTEREST)).toBe(CourtPile.secured('red'))
    expect(out.log).toContain("yellow's Resolution: return Mining Interest from the Court discard pile to the Court deck")

    const both = endAct(moved(afterSetup(), [MINING_INTEREST, SHIPPING_INTEREST], CourtPile.discard()), 0).state
    for (const card of [MINING_INTEREST, SHIPPING_INTEREST]) expect(at(both, card)).toBe(CourtPile.deck())
  })

  it('failed: three cards scrapped, the Cartels to the Court deck, and no Interest returned', () => {
    const out = endAct(moved(afterSetup(), [MINING_INTEREST], CourtPile.discard()), 4).state
    for (const card of BROKER_FENCE_WARDENS) expect(at(out, card)).toBe(COURT_SCRAP)
    for (const card of CARTELS) expect(at(out, card)).toBe(CourtPile.deck())
    expect(at(out, MINING_INTEREST)).not.toBe(CourtPile.deck())
    expect(out.log).toContain("yellow's Resolution: scrap Elder Broker, Relic Fence and Prison Wardens")
    expect(out.log).toContain("yellow's Resolution: add the 5 Cartels to the Court deck")
  })

  it('a game recorded under rules version 8 applies nothing, and says why', () => {
    const out = endAct(moved(afterSetup(8), [MINING_INTEREST], CourtPile.discard()), 0).state
    for (const card of [...BROKER_FENCE_WARDENS, ...CARTELS]) expect(at(out, card)).toBeUndefined()
    expect(at(out, MINING_INTEREST)).not.toBe(CourtPile.deck())
    expect(out.log).toContain("yellow's Resolution: not applied, as this game began before its cards were built")
  })

  it('the cards in the Court deck are dealt with it into Act II', () => {
    for (const [marker, cards] of [
      [0, BROKER_FENCE_WARDENS],
      [4, CARTELS],
    ] as const) {
      const out = chooseOn(endAct(afterSetup(), marker), registry).state
      const r = chooseOn(advance(out, { type: 'campaign/act-setup', faction: out.initiativeOrder[0]! }, registry), registry)
      const court = [
        ...contentsOf(r.state.courtCards, CourtPile.deck()),
        ...[1, 2, 3, 4].flatMap((n) => contentsOf(r.state.courtCards, CourtPile.slot(n))),
      ]
      for (const card of cards) expect(court).toContain(card)
    }
  })
})
