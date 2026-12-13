/**
 * Resolve Fate, the Intermission's first step (campaign rulebook p28): each fate player's Act I
 * Resolution card when Act I ends, and the Power a failed objective costs.
 */

import { CourtPile, applyExternal, advance, move, startGame } from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  actPowerOf,
  campaignOptions,
  campaignRegistry,
  campaignState,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { HEARTH, golemToken } from '../src/caretaker.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

import { chooseOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

function afterSetup(fates: Partial<Record<FactionId, FateId>>, seed = 5): GameState {
  let r: RuleResult = startGame(campaignOptions({ factions: SEATS, seed, fates }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The last chapter's win check, with each fate player's objective marker on the space given. */
function endAct(state: GameState, objectives: Partial<Record<FactionId, number>>): RuleResult {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, ...objectives } },
  )
  return chooseOn(advance(last, { type: 'ambition/check-win' }, registry), registry)
}

const FOUR: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate', white: 'admiral' }
const THREE: Partial<Record<FactionId, FateId>> = { red: 'caretaker', yellow: 'partisan', blue: 'founder' }

describe('Resolve Fate', () => {
  it('a failed objective costs the Power its marker stands on, below 0 if need be, and the leader is named after', () => {
    const base = afterSetup(FOUR)
    const powered = { ...base, power: { red: 10, yellow: 6, blue: 3, white: 0 } }
    const r = endAct(powered, { red: 9, yellow: 0, blue: 2, white: 4 })
    expect(r.state.isOver).toBe(true)
    // Red led by 4 and failed by 9; yellow completed theirs and keeps all 6. White, 4 short with
    // no Power, goes to -4, as the rulebook's example (p28) goes below 0. That is the act's
    // result; the Intermission then halves yellow's 6 and leaves the others, none above 1.
    expect(actPowerOf(r.state)).toEqual({ red: 1, yellow: 6, blue: 1, white: -4 })
    expect(r.state.power).toEqual({ red: 1, yellow: 3, blue: 1, white: -4 })
    expect(r.continue.kind === 'gameOver' && r.continue.winners).toEqual(['yellow'])
    expect(r.state.winners).toEqual(['yellow'])
    expect(resolutionOf(r.state, 'red')).toMatchObject({ fate: 'steward', completed: false, short: 9, powerLost: 9 })
    expect(resolutionOf(r.state, 'yellow')).toMatchObject({ fate: 'magnate', completed: true, short: 0, powerLost: 0 })
    expect(resolutionOf(r.state, 'white')).toMatchObject({ fate: 'admiral', completed: false, short: 4, powerLost: 4 })
    expect(r.state.log).toContain('red, the Steward, failed their objective by 9 and lost 9 Power')
    expect(r.state.log).toContain('yellow, the Magnate, completed their objective')
    expect(r.state.log).toContain('white, the Admiral, failed their objective by 4 and lost 4 Power')
    expect(r.state.log).toContain("white's Resolution: scrap the Use Imperial Foundries edict from the rules booklet")
  })

  it('a player with no fate resolves nothing and keeps their Power', () => {
    const base = afterSetup(THREE)
    const r = endAct({ ...base, power: { red: 2, yellow: 2, blue: 2, white: 5 } }, { red: 3, yellow: 3, blue: 3 })
    expect(resolutionOf(r.state, 'white')).toBeUndefined()
    expect(actPowerOf(r.state)?.['white']).toBe(5)
    expect(Object.keys(campaignState(r.state).resolutions).sort()).toEqual(['blue', 'red', 'yellow'])
  })

  it('nothing is resolved before the act ends', () => {
    const base = afterSetup(FOUR)
    const r = advance({ ...base, chapter: 1, ambitionWins: [] }, { type: 'ambition/check-win' }, registry)
    expect(r.state.isOver).toBe(false)
    expect(campaignState(r.state).resolutions).toEqual({})
  })

  it("each fate's card, completed and failed", () => {
    const four = afterSetup(FOUR)
    const three = afterSetup(THREE)
    const done = { ...endAct(four, { red: 0, yellow: 0, blue: 0, white: 0 }).state }
    const failed = { ...endAct(four, { red: 1, yellow: 1, blue: 1, white: 1 }).state }
    const doneB = endAct(three, { red: 0, yellow: 0, blue: 0 }).state
    const failedB = endAct(three, { red: 1, yellow: 1, blue: 1 }).state
    const of = (s: GameState, f: FactionId) => resolutionOf(s, f)!.steps

    expect(of(done, 'red')).toEqual([
      'add Council Intrigue, Tax Collectors and Hunter Squads to the Court deck',
      'add the Imperial Protectors law to the rules booklet',
      'scrap Empire Falls and the 2 Lesser Regents',
    ])
    expect(of(failed, 'red')).toContain('add Dealmakers to the Court deck')
    expect(of(done, 'white')).toEqual([
      'gain Honor Guard',
      'add the 2 Rogue Admirals and 2 Court Enforcers to the Court deck',
      'scrap the 2 Imperial Defectors',
    ])
    expect(of(failed, 'white')).toEqual([
      'scrap the Use Imperial Foundries edict from the rules booklet',
      'scrap Honor Guard and the 2 Rogue Admirals',
      'add the 2 Court Enforcers and 2 Imperial Defectors to the Court deck',
    ])
    expect(of(done, 'blue')[0]).toBe('add Guild Overseers, the 5 Liaisons and Diplomatic Fiasco to the Court deck')
    expect(of(failed, 'blue')).toContain('add Guild Struggle to the Court deck')
    expect(of(done, 'yellow')).toContain("set the 5 Cartels aside for the Magnate's Act II Resolution card")
    expect(of(failed, 'yellow')).toEqual([
      'scrap Elder Broker, Relic Fence and Prison Wardens',
      'add the 5 Cartels to the Court deck',
    ])
    expect(of(doneB, 'blue')[0]).toBe('gain Book of Liberation')
    expect(of(failedB, 'blue')).toContain('add the 2 Construction Unions and 2 Admin Unions to the Court deck')
    expect(of(doneB, 'yellow')).toContain('gain Galactic Bards')
    expect(of(failedB, 'yellow')).toContain(
      'add Galactic Bards, Spacing Union, Arms Union and the 2 Outrage Spreads to the Court deck',
    )
    expect(of(doneB, 'red')).toContain('add 4 lore cards, 1 per player, at random from the lore deck to the Court deck')
    expect(of(failedB, 'red')).toContain('add Stone-Speakers to the Court deck')
  })
})

describe('the steps that read the table', () => {
  it("the Magnate's Interests come back only from the discard pile", () => {
    const base = afterSetup(FOUR)
    const none = resolutionOf(endAct(base, { yellow: 0 }).state, 'yellow')!.steps
    expect(none.some((s) => s.startsWith('return'))).toBe(false)
    const discarded = { ...base, courtCards: move(base.courtCards, 'bc09', CourtPile.discard()) }
    expect(resolutionOf(endAct(discarded, { yellow: 0 }).state, 'yellow')!.steps).toContain(
      'return Shipping Interest from the Court discard pile to the Court deck',
    )
  })

  it("the Advocate's Liaisons go to the suits they hold more of than each rival", () => {
    const base = afterSetup(FOUR)
    const secure = (s: GameState, f: FactionId, ids: string[]): GameState => ({
      ...s,
      courtCards: ids.reduce((t, id) => move(t, id, CourtPile.secured(f)), s.courtCards),
    })
    const strip = (s: GameState): GameState =>
      SEATS.reduce(
        (acc, f) => ({
          ...acc,
          courtCards: (acc.courtCards.contents.get(CourtPile.secured(f)) ?? []).reduce(
            (t, id) => move(t, id, CourtPile.discard()),
            acc.courtCards,
          ),
        }),
        s,
      )
    const liaisons = (s: GameState): string => resolutionOf(endAct(s, { blue: 1 }).state, 'blue')!.steps[1]!
    // Blue: Mining Interest and Construction Union (both Material) and Guild Overseers (Relic).
    // Red: one Material card, Admin Union. Blue holds more Material than each rival. Overseers is
    // back in the Court deck by step 1, so it does not make Relic blue's.
    let s = strip(base)
    s = secure(s, 'blue', ['bc02', 'bc05', 'f04-03'])
    s = secure(s, 'red', ['bc04'])
    expect(liaisons(s)).toBe(
      'add Material Liaisons to the Court deck and scrap Fuel Liaisons, Weapons Liaisons, Relic Liaisons and Psionic Liaisons',
    )
    // A Relic Guild card of blue's own does.
    s = secure(s, 'blue', ['bc22'])
    expect(liaisons(s)).toBe(
      'add Material Liaisons and Relic Liaisons to the Court deck and scrap Fuel Liaisons, Weapons Liaisons and Psionic Liaisons',
    )
    // Guild Investigators (Psionic) stays with the Advocate, so it counts.
    expect(liaisons(secure(s, 'blue', ['f04-02']))).toBe(
      'add Material Liaisons, Relic Liaisons and Psionic Liaisons to the Court deck and scrap Fuel Liaisons and Weapons Liaisons',
    )
    // A tie is not more: red's second Material card leaves blue only Relic.
    expect(liaisons(secure(s, 'red', ['bc03']))).toBe(
      'add Relic Liaisons to the Court deck and scrap Material Liaisons, Fuel Liaisons, Weapons Liaisons and Psionic Liaisons',
    )
    // Red's one Relic card levels blue's, Overseers not counting: blue keeps only Material.
    expect(liaisons(secure(s, 'red', ['bc21']))).toBe(
      'add Material Liaisons to the Court deck and scrap Fuel Liaisons, Weapons Liaisons, Relic Liaisons and Psionic Liaisons',
    )
    expect(resolutionOf(endAct(strip(base), { blue: 1 }).state, 'blue')!.steps[1]).toBe(
      'scrap the 5 Liaisons, holding the most Guild cards of no suit',
    )
  })

  it("the Caretaker's Golems: the ones on the map, and the ones still in play", () => {
    const base = afterSetup(THREE)
    const warrior = golemToken('warrior')
    const seeker = golemToken('seeker')
    const held = { ...base, resources: move(move(base.resources, warrior, HEARTH), seeker, HEARTH) }
    const failed = resolutionOf(endAct(held, { red: 2 }).state, 'red')!.steps
    expect(failed[2]).toBe('scrap Protector Golem and Harvester Golem from the map')
    expect(failed[3]).toBe('add Unstable Warrior and Unstable Seeker to the Court deck and scrap the other Unstable cards')
    const done = resolutionOf(endAct(held, { red: 0 }).state, 'red')!.steps
    expect(done[1]).toBe('place Protector Golem and Harvester Golem from the map onto the Golem Hearth')
    // With every Golem on the map, a failure scraps them all and every Unstable card with them.
    const all = resolutionOf(endAct(base, { red: 2 }).state, 'red')!.steps
    expect(all[3]).toBe('scrap the 4 Unstable cards, with no Golem still in play')
  })

  it("the Partisan clears the Outrage they had", () => {
    const base = afterSetup(THREE)
    const none = resolutionOf(endAct(base, { yellow: 1 }).state, 'yellow')!.steps
    expect(none[2]).toBe('scrap Partisan Seizing and clear their Outrage, of which they had none')
    const outraged = { ...base, outraged: { ...base.outraged, yellow: ['Fuel', 'Relic'] as const } }
    expect(resolutionOf(endAct(outraged, { yellow: 1 }).state, 'yellow')!.steps[2]).toBe(
      'scrap Partisan Seizing and clear their Outrage (Fuel and Relic)',
    )
  })
})
