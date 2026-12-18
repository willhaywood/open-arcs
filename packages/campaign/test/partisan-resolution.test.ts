/**
 * The Partisan's Act I Resolution card (f06-04), applied from rules version 8 (docs/27 section 3).
 *
 * Completed: the 5 Loyal cards go to the Court deck, the Partisan gains Galactic Bards, and the
 * Spacing Union, the Arms Union and the 2 Outrage Spreads are scrapped. Failed: the Loyal cards are
 * scrapped, the other five go to the Court deck, and the Partisan scraps Partisan Seizing and
 * clears all their Outrage.
 */

import {
  CourtPile,
  Location,
  advance,
  applyExternal,
  contentsOf,
  locationOf,
  parseFigureId,
  provokeOutrage,
  recordRulesVersion,
  startGame,
} from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry, campaignState, fatesForSeats, withCampaignState } from '../src/index.js'
import type { FateId } from '../src/index.js'
import { COURT_SCRAP } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

import { chooseOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const FATES: Partial<Record<FactionId, FateId>> = { red: 'caretaker', yellow: 'partisan', blue: 'founder' }

const LOYAL = ['f06-05', 'f06-06', 'f06-07', 'f06-08', 'f06-09']
const BARDS = 'f06-10'
const UNIONS_AND_SPREADS = ['f06-11', 'f06-12', 'f06-13', 'f06-14']

/** A game after setup, recorded under `rulesVersion`, or the newest rules. */
function afterSetup(rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, FATES) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The last chapter's win check, with the Partisan's objective marker on `marker`: 0 completes it. */
function endAct(state: GameState, marker: number): GameState {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, yellow: marker } },
  )
  return chooseOn(advance(last, { type: 'ambition/check-win' }, registry), registry).state
}

const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const agentsOnOutrage = (state: GameState, faction: FactionId): number =>
  ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'].reduce(
    (n, r) => n + contentsOf(state.figures, Location.outrage(faction, r as 'Material')).length,
    0,
  )
const agentsHome = (state: GameState, faction: FactionId): number =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent').length

describe("the Partisan's Resolution card (f06-04)", () => {
  it('completed: the Loyal cards to the Court deck, Galactic Bards gained, the rest scrapped', () => {
    const out = endAct(afterSetup(), 0)
    for (const card of LOYAL) expect(at(out, card)).toBe(CourtPile.deck())
    expect(at(out, BARDS)).toBe(CourtPile.secured('yellow'))
    for (const card of UNIONS_AND_SPREADS) expect(at(out, card)).toBe(COURT_SCRAP)
    expect(out.log).toContain(
      "yellow's Resolution: add the 5 Loyal cards (Engineers, Pilots, Marines, Empaths and Keepers) to the Court deck",
    )
  })

  it('failed: the Loyal cards scrapped, the rest to the Court deck, and all their Outrage cleared', () => {
    let state = afterSetup()
    state = provokeOutrage(provokeOutrage(state, 'yellow', 'Material'), 'yellow', 'Fuel')
    state = provokeOutrage(state, 'red', 'Weapon')
    expect(agentsOnOutrage(state, 'yellow')).toBe(2)
    const home = agentsHome(state, 'yellow')

    const out = endAct(state, 4)
    for (const card of LOYAL) expect(at(out, card)).toBe(COURT_SCRAP)
    for (const card of [BARDS, ...UNIONS_AND_SPREADS]) expect(at(out, card)).toBe(CourtPile.deck())
    expect(out.outraged['yellow'] ?? []).toEqual([])
    // Clearing an Outrage returns the agent on its slot.
    expect(agentsOnOutrage(out, 'yellow')).toBe(0)
    expect(agentsHome(out, 'yellow')).toBe(home + 2)
    expect(out.log).toContain("yellow's Resolution: scrap Partisan Seizing and clear their Outrage (Material and Fuel)")
    expect(out.log).toContain('yellow cleared Material, Fuel outrage')
    // Only the Partisan's.
    expect(out.outraged['red']).toEqual(['Weapon'])
  })

  it('failed with no Outrage: Partisan Seizing is scrapped and there is nothing to clear', () => {
    const out = endAct(afterSetup(), 4)
    expect(out.log).toContain("yellow's Resolution: scrap Partisan Seizing and clear their Outrage, of which they had none")
  })

  it('a game recorded under rules version 7 applies nothing, and says why', () => {
    let state = afterSetup(7)
    state = provokeOutrage(state, 'yellow', 'Relic')
    const out = endAct(state, 0)
    for (const card of [...LOYAL, BARDS, ...UNIONS_AND_SPREADS]) expect(at(out, card)).toBeUndefined()
    expect(out.outraged['yellow']).toEqual(['Relic'])
    expect(out.log).toContain("yellow's Resolution: not applied, as this game began before its cards were built")
  })

  it('the cards in the Court deck are dealt with it into Act II', () => {
    const out = endAct(afterSetup(), 0)
    const r = chooseOn(advance(out, { type: 'campaign/act-setup', faction: out.initiativeOrder[0]! }, registry), registry)
    const court = [
      ...contentsOf(r.state.courtCards, CourtPile.deck()),
      ...[1, 2, 3, 4].flatMap((n) => contentsOf(r.state.courtCards, CourtPile.slot(n))),
    ]
    for (const card of LOYAL) expect(court).toContain(card)
  })
})
