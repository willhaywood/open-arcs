/**
 * The end of the campaign (docs/30 section 4.8, `campaign-end.ts`): Act III's last chapter ends the
 * game with no Intermission after it, and the most Power wins, then the letter of the fate held,
 * then the turn order. The four chapters before it are played in `next-act.test.ts`.
 */

import { advance, startGame } from '@arcs/engine'
import type { FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry, campaignState, fatesForSeats, finalRanking, withCampaignState } from '../src/index.js'
import type { FateId } from '../src/index.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** Act III in play, with these fates, this Power, and white, blue, yellow, red in turn order. */
function actThree(fates: Record<string, FateId>, power: Partial<Record<FactionId, number>>, chapter = 4): GameState {
  const { state } = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  return withCampaignState(
    { ...state, act: 3, chapter, power, initiativeOrder: ['white', 'blue', 'yellow', 'red'], ambitionWins: [] },
    { fates, objectives: {} },
  )
}

const chapterEnds = (state: GameState): RuleResult => advance(state, { type: 'ambition/check-win' }, registry)

const reasonOf = (r: RuleResult): string => {
  if (r.continue.kind !== 'gameOver') throw new Error('the campaign has not ended')
  return r.continue.reason
}

/** One of each letter, and a second "C": red "A", yellow "B", blue and white "C". */
const MIXED = { red: 'steward', yellow: 'pirate', blue: 'judge', white: 'overlord' } as const

describe("the campaign's end", () => {
  it('comes after the fourth chapter of Act III, with no Intermission and no halved Power', () => {
    const power = { red: 9, yellow: 23, blue: 4, white: 11 }
    const third = chapterEnds(actThree(MIXED, power, 3))
    expect(third.continue.kind).not.toBe('gameOver')
    expect(third.state.act).toBe(3)

    const r = chapterEnds(actThree(MIXED, power))
    expect(r.continue).toEqual({
      kind: 'gameOver',
      winners: ['yellow'],
      reason: 'Act III ended after 4 chapters; yellow wins the campaign with 23 power',
    })
    expect(r.state.isOver).toBe(true)
    expect(r.state.winners).toEqual(['yellow'])
    expect(r.state.power).toEqual(power)
    expect(campaignState(r.state).actPower).toEqual({})
    expect(finalRanking(r.state)).toEqual(['yellow', 'white', 'red', 'blue'])
  })

  it('may be won below 0', () => {
    expect(reasonOf(chapterEnds(actThree(MIXED, { red: -9, yellow: -4, blue: -20, white: -5 })))).toBe(
      'Act III ended after 4 chapters; yellow wins the campaign with -4 power',
    )
  })

  it('is decided between players level by the letter of their fate, "A" then "B" then "C"', () => {
    // Red is last in turn order throughout.
    expect(reasonOf(chapterEnds(actThree(MIXED, { red: 12, yellow: 3, blue: 12, white: 4 })))).toMatch(
      /; red wins the campaign with 12 power, level with blue and ahead by fate, an "A" before a "C"$/,
    )
    expect(reasonOf(chapterEnds(actThree(MIXED, { red: 3, yellow: 12, blue: 12, white: 12 })))).toMatch(
      /; yellow wins the campaign with 12 power, level with white and blue and ahead by fate, a "B" before a "C"$/,
    )
    const all = chapterEnds(actThree(MIXED, { red: 7, yellow: 7, blue: 7, white: 7 }))
    expect(reasonOf(all)).toMatch(/level with white, blue and yellow and ahead by fate, an "A" before a "B" and a "C"$/)
    expect(finalRanking(all.state)).toEqual(['red', 'yellow', 'white', 'blue'])
  })

  it('is decided between players level with the same letter by the turn order', () => {
    expect(reasonOf(chapterEnds(actThree(MIXED, { red: 1, yellow: 2, blue: 12, white: 12 })))).toMatch(
      /; white wins the campaign with 12 power, level with blue and ahead in turn order$/,
    )
  })

  it('says both when one tie takes both to decide', () => {
    const fates = { ...MIXED, blue: 'founder' } as const
    expect(reasonOf(chapterEnds(actThree(fates, { red: 8, yellow: 2, blue: 8, white: 8 })))).toMatch(
      /; blue wins the campaign with 8 power, level with white and red and ahead by fate, an "A" before a "C", and in turn order$/,
    )
  })
})
