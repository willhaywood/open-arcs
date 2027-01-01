/**
 * Choose Fate, the Intermission's last step (campaign rulebook p29, step F): "Each player who
 * completed their objective draws 1 Fate card. Each player who failed it returns their Fate card
 * to the box and draws 2 Fate cards", from the "B" fates after Act I; each chooses one in secret,
 * all are revealed at once, and a player who takes a new fate returns their Favors.
 *
 * That is the draw from the whole set. With four "B" fates built, a table of four is dealt only
 * those and has no choice to make (`next-act.test.ts`, the gated draw), so these tests play under
 * the development option, which deals the whole set, until every "B" fate is built.
 */

import { Location, advance, applyExternal, asksOf, contentsOf, move, parseFigureId, startGame, takeBackLock } from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ACT_TWO_FATES,
  FATE,
  FATES,
  FATE_SETS,
  Favors,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  favorsOf,
  nextFateOf,
  objectiveCard,
  withCampaignState,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { COURT_SCRAP, SET_ASIDE, applyEffects } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const FOUR: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate', white: 'admiral' }

function afterSetup(fates: Partial<Record<FactionId, FateId>> = FOUR, seed = 5): GameState {
  const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates), dev: { dealUnbuiltFates: true } })
  let r: RuleResult = startGame(options, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/**
 * The last chapter's win check with each fate player's objective marker on the space given: 0 is
 * completed. `leader` takes the initiative at the Intermission, with the most Power.
 */
function endAct(
  state: GameState,
  objectives: Partial<Record<FactionId, number>>,
  leader: FactionId = 'red',
): RuleResult {
  const power = { red: 0, yellow: 0, blue: 0, white: 0, [leader]: 20 }
  const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [], power }, { objectives })
  return advance(last, { type: 'ambition/check-win' }, registry)
}

/** Red and blue complete their objectives; yellow and white fail theirs. */
const MIXED = { red: 0, yellow: 3, blue: 0, white: 5 }

const asked = (r: RuleResult): { faction: FactionId; fates: FateId[]; labels: string[] } => {
  if (r.continue.kind !== 'ask') throw new Error(`nothing asked: ${r.continue.kind}`)
  return {
    faction: r.continue.faction,
    fates: r.continue.actions.map((a) => a['fate'] as FateId),
    labels: r.continue.actions.map((a) => String(a['label'])),
  }
}

/** Every choice answered with the option `choose` picks. */
function chooseAll(r: RuleResult, choose: (options: readonly Action[]) => Action = (o) => o[0]!): RuleResult {
  let next = r
  while (next.continue.kind === 'ask' && next.continue.actions[0]!.type === 'campaign/choose-fate') {
    next = applyExternal(next, choose(next.continue.actions), registry)
  }
  return next
}

/** An agent of `owner`'s, from their supply, held as a Favor by `holder`. */
function favor(state: GameState, owner: FactionId, holder: FactionId): GameState {
  const agent = contentsOf(state.figures, Location.reserve(owner)).find(
    (id) => parseFigureId(id).piece === 'Agent',
  ) as FigureId
  return { ...state, figures: move(state.figures, agent, Favors(holder)) }
}

describe('the draw', () => {
  it('deals a "B" fate to each player who completed, beside their own, and two to each who failed', () => {
    const r = endAct(afterSetup(), MIXED)
    const { nextFateDraw } = campaignState(r.state)
    expect(nextFateDraw['red']![0]).toBe('steward')
    expect(nextFateDraw['blue']![0]).toBe('advocate')
    const dealt = [nextFateDraw['red']![1]!, nextFateDraw['blue']![1]!, ...nextFateDraw['yellow']!, ...nextFateDraw['white']!]
    expect(dealt).toHaveLength(6)
    expect(new Set(dealt).size).toBe(6)
    for (const fate of dealt) expect(ACT_TWO_FATES).toContain(fate)
    expect(r.state.log).toContain('Intermission: red completed their objective and draws a Fate card')
    expect(r.state.log).toContain(
      'Intermission: yellow failed their objective, returns the Magnate to the box and draws two Fate cards',
    )
  })

  it('has enough "B" fates for four players who all failed', () => {
    const r = endAct(afterSetup(), { red: 1, yellow: 1, blue: 1, white: 1 })
    const dealt = Object.values(campaignState(r.state).nextFateDraw).flat()
    expect([...dealt].sort()).toEqual([...ACT_TWO_FATES].sort())
  })

  it('deals the same cards from the same seed, and different ones from different seeds', () => {
    const deal = (seed: number) => JSON.stringify(campaignState(endAct(afterSetup(FOUR, seed), MIXED).state).nextFateDraw)
    expect(deal(7)).toBe(deal(7))
    expect(new Set([1, 2, 3, 4, 5].map(deal)).size).toBeGreaterThan(1)
  })

  it('is for every player, and a player with no Resolution to draw by is refused', () => {
    const all = endAct(afterSetup(), MIXED)
    expect(Object.keys(campaignState(all.state).nextFateDraw).sort()).toEqual([...SEATS].sort())
    expect(Object.keys(campaignState(chooseAll(all).state).nextFates).sort()).toEqual([...SEATS].sort())

    // Every player holds a fate (docs/24 decision 2), so one with no marker at the act's end, and
    // so no Resolution, is a broken game.
    expect(() => endAct(afterSetup(), { red: 0, blue: 2 })).toThrow('yellow has no Resolution to draw by')
  })
})

describe('the choice', () => {
  it('asks each fate player in turn order, from the initiative, with their own two cards', () => {
    // Blue takes the initiative, so turn order is not seating order.
    let r = endAct(afterSetup(), MIXED, 'blue')
    const order: FactionId[] = []
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/choose-fate') {
      const ask = asked(r)
      order.push(ask.faction)
      expect(ask.fates).toEqual(campaignState(r.state).nextFateDraw[ask.faction])
      r = applyExternal(r, r.continue.actions[0]!, registry)
    }
    expect(order).toEqual(['blue', 'white', 'red', 'yellow'])
  })

  it('asks them all at once, and takes their answers in any order', () => {
    const start = endAct(afterSetup(), MIXED, 'blue')
    expect(asksOf(start.continue).map((ask) => ask.faction)).toEqual(['blue', 'white', 'red', 'yellow'])
    const end = (order: readonly FactionId[]): RuleResult =>
      order.reduce((r, f) => applyExternal(r, asksOf(r.continue).find((ask) => ask.faction === f)!.actions[1]!, registry), start)
    const revealed = ({ state }: RuleResult): readonly string[] => state.log.slice(start.state.log.length + 4)
    const inTurn = end(['blue', 'white', 'red', 'yellow'])
    const mixed = end(['yellow', 'blue', 'red', 'white'])
    expect(campaignState(mixed.state)).toEqual(campaignState(inTurn.state))
    expect(revealed(mixed)).toEqual(revealed(inTurn))
    expect(mixed.continue).toEqual(inTurn.continue)
  })

  it('lets a choice be taken back until the last one shows them all', () => {
    let r = endAct(afterSetup(), MIXED)
    const locks = ['white', 'red', 'yellow', 'blue'].map((faction) => {
      const before = r
      r = applyExternal(r, asksOf(r.continue).find((ask) => ask.faction === faction)!.actions[0]!, registry)
      return takeBackLock(before.state, r.state, faction as FactionId)
    })
    expect(locks).toEqual([undefined, undefined, undefined, 'the Fate cards were revealed'])
  })

  it("offers a player who completed their own fate to keep, and one who failed two to take", () => {
    const r = endAct(afterSetup(), MIXED)
    const red = asked(r)
    expect(red.labels[0]).toBe('Keep the Steward')
    expect(red.labels[1]).toMatch(/^Take the /)
    let next = applyExternal(r, (r.continue as { actions: readonly Action[] }).actions[0]!, registry)
    expect(asked(next).faction).toBe('yellow')
    expect(asked(next).labels.every((l) => l.startsWith('Take the '))).toBe(true)
    next = applyExternal(next, (next.continue as { actions: readonly Action[] }).actions[0]!, registry)
    expect(asked(next).faction).toBe('blue')
  })

  it('names no fate until the last has chosen, then reveals each and ends the act', () => {
    let r = endAct(afterSetup(), MIXED)
    const drawn = campaignState(r.state).nextFateDraw
    const from = r.state.log.length
    // Red and blue take the new card; yellow and white the first of their two.
    const pick = (o: readonly Action[]): Action => (String(o[0]!['label']).startsWith('Keep') ? o[1]! : o[0]!)
    for (let i = 0; i < 3; i++) {
      r = applyExternal(r, pick((r.continue as { actions: readonly Action[] }).actions), registry)
      expect(r.state.isOver).toBe(false)
    }
    const hidden = r.state.log.slice(from)
    expect(hidden).toEqual([
      'Intermission: red chose a Fate card',
      'Intermission: yellow chose a Fate card',
      'Intermission: blue chose a Fate card',
    ])
    expect(nextFateOf(r.state, 'red')).toBeUndefined()

    r = applyExternal(r, pick((r.continue as { actions: readonly Action[] }).actions), registry)
    // The act is over, and the game stops before the next act's setup.
    expect(r.continue.kind === 'ask' && r.continue.actions.map((a) => a.type)).toEqual(['campaign/act-setup'])
    expect(r.state.isOver).toBe(false)
    expect(campaignState(r.state).nextFateDraw).toEqual({})
    expect(campaignState(r.state).nextFates).toEqual({
      red: drawn['red']![1],
      yellow: drawn['yellow']![0],
      blue: drawn['blue']![1],
      white: drawn['white']![0],
    })
    const revealed = r.state.log.slice(from + 4)
    expect(revealed[0]).toBe('Intermission: everyone has chosen, and the Fate cards are revealed')
    expect(revealed).toContainEqual(expect.stringMatching(/^Intermission: red takes the .+ for Act II and returns the Steward to the box$/))
    expect(revealed).toContainEqual(expect.stringMatching(/^Intermission: yellow takes the .+ for Act II$/))
    expect(revealed).toContainEqual(
      expect.stringMatching(/^Intermission: red scraps the rest of the Steward's Fate Set not in play, and takes the .+'s$/),
    )
    // The Act I fates are kept as they were: the act's result reads them.
    expect(campaignState(r.state).fates).toEqual(FOUR)
  })

  it('lets a player who completed keep their fate', () => {
    const r = chooseAll(endAct(afterSetup(), MIXED))
    expect(nextFateOf(r.state, 'red')).toBe('steward')
    expect(r.state.log).toContain('Intermission: red keeps the Steward for Act II')
  })

  it('refuses a card the player was not dealt', () => {
    const r = endAct(afterSetup(), MIXED)
    const other = ACT_TWO_FATES.find((f) => !campaignState(r.state).nextFateDraw['red']!.includes(f))!
    expect(() =>
      applyExternal(r, { type: 'campaign/choose-fate', faction: 'red', fate: other, then: { type: 'campaign/act-over' } }, registry),
    ).toThrow(/no choice of the fate/)
  })
})

describe("each act's objective card", () => {
  it("for Act II is further on in an Act I fate's set, and the first card of an Act II fate's", () => {
    expect(Object.fromEntries(FATES.map((f) => [f, objectiveCard(f, 2)]))).toEqual({
      steward: 12,
      founder: 12,
      magnate: 12,
      advocate: 12,
      caretaker: 12,
      partisan: 15,
      admiral: 12,
      believer: 20,
    })
    for (const fate of FATES) expect(FATE[fate].actTwo).toBeGreaterThan(1)
    for (const fate of ACT_TWO_FATES) expect(objectiveCard(fate, 2)).toBe(1)
  })

  it('for Act III is further on again for a fate drawn before it, and the first card of an Act III fate\'s', () => {
    expect(Object.fromEntries([...FATES, ...ACT_TWO_FATES].map((f) => [f, objectiveCard(f, 3)]))).toEqual({
      steward: 22,
      founder: 25,
      magnate: 25,
      advocate: 23,
      caretaker: 20,
      partisan: 24,
      admiral: 19,
      believer: 29,
      pathfinder: 7,
      hegemon: 11,
      'planet-breaker': 12,
      pirate: 8,
      'blight-speaker': 12,
      pacifist: 8,
      peacekeeper: 7,
      warden: 17,
    })
    for (const fate of FATE_SETS.C) expect(objectiveCard(fate, 3)).toBe(1)
    // In the act a fate is drawn for it is the first card, whatever the set.
    for (const fate of FATES) expect(objectiveCard(fate, 1)).toBe(1)
  })
})

describe('the cards set aside for a fate', () => {
  /**
   * "Scrap the rest of your Fate Set not in play" (p29, step F): the cards a Resolution card set
   * aside for the fate's next one are in no play, so a player who takes another fate scraps them,
   * and one who keeps it keeps them for its next Resolution card (docs/27 section 12, ruling 2).
   */
  it('are scrapped by a player who takes another fate, and kept by one who keeps it', () => {
    const r = endAct(afterSetup(), MIXED)
    const aside = (state: GameState, faction: FactionId, fate: FateId, card: string): GameState =>
      applyEffects(state, faction, fate, [{ kind: 'set-aside', cards: [card], named: card, forAct: 2 }])
    const state = aside(aside(r.state, 'red', 'steward', 'f01-11'), 'blue', 'advocate', 'f04-11')
    // Red completed and keeps the Steward; blue completed and takes the fate drawn.
    const chosen = chooseAll({ ...r, state }, (o) => (o[0]!['faction'] === 'blue' ? o.at(-1)! : o[0]!))
    expect(nextFateOf(chosen.state, 'red')).toBe('steward')
    expect(nextFateOf(chosen.state, 'blue')).not.toBe('advocate')
    expect(contentsOf(chosen.state.courtCards, SET_ASIDE('steward'))).toEqual(['f01-11'])
    expect(contentsOf(chosen.state.courtCards, SET_ASIDE('advocate'))).toEqual([])
    expect(contentsOf(chosen.state.courtCards, COURT_SCRAP)).toContain('f04-11')
  })
})

describe('Favors', () => {
  it('go back to their players from one who takes a new fate, and stay with one who keeps theirs', () => {
    const state = favor(favor(favor(afterSetup(), 'blue', 'red'), 'blue', 'yellow'), 'white', 'yellow')
    const given = favorsOf(state, 'yellow')
    const r = chooseAll(endAct(state, MIXED))
    // Red completed and kept the Steward; yellow failed, so took a new fate.
    expect(favorsOf(r.state, 'red').map((id) => parseFigureId(id).color)).toEqual(['blue'])
    expect(favorsOf(r.state, 'yellow')).toEqual([])
    for (const id of given) {
      expect(contentsOf(r.state.figures, Location.reserve(parseFigureId(id).color))).toContain(id)
    }
    expect(r.state.log).toContain('Intermission: yellow returns their Favors, 1 to blue and 1 to white')
  })
})
