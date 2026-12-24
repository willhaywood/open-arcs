/**
 * The Partisan kept for Act III (docs/30 section 8.6, PR L2): the setup, the two grand ambitions
 * and Sower of Division (`sower.ts`). The cards the Act II Resolution card carries are
 * `terror.test.ts`'s, Act I's Partisan is `partisan.test.ts`'s and Act II's
 * `peoples-hero.test.ts`'s.
 */

import {
  CourtPile,
  Location,
  SOWER_OF_DIVISION,
  UNHANDLED,
  advance,
  applyExternal,
  canSpendForPrelude,
  clearOutrage,
  contentsOf,
  countResource,
  isOutraged,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  slotsOf,
  startGame,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleModule, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATE_ACTS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  grandAmbitionsNow,
  isBuilt,
  sowable,
  withCampaignState,
} from '../src/index.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const terminal: RuleModule = {
  id: 'test-terminal',
  perform: (state, action) =>
    action.type === 'test/stop'
      ? { state, continue: { kind: 'ask', faction: 'red', actions: [{ ...STOP, label: 'Stop' }] } }
      : { state, continue: UNHANDLED },
}
const registry = campaignRegistry().register(terminal)

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const isSow = (r: RuleResult): boolean => actions(r).some((a) => a.type === 'campaign/sow')

function chose(r: RuleResult, label: string): RuleResult {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/** Red the Partisan in Act III, set up, with nobody Outraged and red with the initiative. */
function sowing(players = 4, holder: FactionId = 'red'): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { courtCards } = r.state
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state = withCampaignState(
    {
      ...r.state,
      courtCards,
      act: 3,
      chapter: 1,
      declared: [],
      lores: {},
      outraged: {},
      initiativeOrder: seats,
      ruleChain: [...r.state.ruleChain, 'test-terminal'],
    },
    { fates: { ...campaignState(r.state).fates, red: 'partisan' }, objectives: {} },
  )
  const set = FATE_ACTS.partisan[3]!.setUp(state, 'red', STOP).state
  return holder === 'red' ? set : { ...set, lores: { [holder]: [SOWER_OF_DIVISION] } }
}

/** A round `leader`, who holds the marker, leads with Administration 2, and the plays after it. */
function round(state: GameState, leader: FactionId, plays: GameState['roundPlays'], zeroed = false): GameState {
  const at = state.factions.indexOf(leader)
  return {
    ...state,
    initiativeOrder: [...state.factions.slice(at), ...state.factions.slice(0, at)],
    lead: { faction: leader, cardId: 'Administration-2', suit: 'Administration', strength: 2, zeroed } as GameState['lead'],
    roundPlays: [{ faction: leader, cardId: 'Administration-2', kind: 'lead' }, ...plays],
    seized: undefined,
  }
}
const surpass = (faction: FactionId, n = 6): GameState['roundPlays'][number] => ({ faction, cardId: `Administration-${n}`, kind: 'surpass' })
const end = (state: GameState): RuleResult => advance(state, { type: 'round/end' }, registry)

/** `faction` Outraged in `types`, an agent of their own on each slot. */
function outraged(state: GameState, faction: FactionId, ...types: Resource[]): GameState {
  let { figures } = state
  for (const r of types) figures = move(figures, agents(state, faction, figures)[0]!, Location.outrage(faction, r))
  return { ...state, figures, outraged: { ...state.outraged, [faction]: [...(state.outraged[faction] ?? []), ...types] } }
}
const agents = (state: GameState, faction: FactionId, figures = state.figures): string[] =>
  contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')

function held(state: GameState, faction: FactionId, ...cards: string[]): GameState {
  let { courtCards } = state
  for (const card of cards) courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.secured(faction)) : place(courtCards, [card], CourtPile.secured(faction))
  return { ...state, courtCards }
}

const ALL: readonly Resource[] = ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic']

describe('the Partisan in Act III', () => {
  it('is built from version 46, and its setup gives it Sower of Division and no marker', () => {
    expect([45, 46].map((v) => isBuilt('partisan', 3, v))).toEqual([false, true])
    const state = sowing()
    expect(state.lores['red']).toEqual([SOWER_OF_DIVISION])
    expect(campaignState(state).objectives).toEqual({})
    expect(state.log.slice(-2)).toEqual(['red is the Partisan: Form a Dominant Power Bloc', 'red gained Sower of Division'])
    expect(FATE.partisan.last).toEqual({ objective: 'Form a Dominant Power Bloc', cards: [SOWER_OF_DIVISION] })
  })

  it('has the most Guild cards only with more than each Rival, and counts no other card', () => {
    const met = (state: GameState): unknown => grandAmbitionsNow(state, 'red')![0]
    const state = sowing()
    expect(met(state)).toEqual({ asks: 'More Guild cards than each Rival', met: false, why: "0 Guild cards to a Rival's 0" })
    const one = held(state, 'red', 'bc01')
    expect(met(one)).toMatchObject({ met: true, why: "1 Guild card to a Rival's 0" })
    expect(met(held(one, 'white', 'bc02'))).toMatchObject({ met: false, why: "1 Guild card to a Rival's 1" })
    expect(met(held(held(one, 'white', 'bc02'), 'red', 'bc03'))).toMatchObject({ met: true })
    // A Vox card in a play area is no Guild card.
    expect(met(held(one, 'white', 'cc13'))).toMatchObject({ met: true })
  })

  it('has the initiative marker by the order of play, or from a seize this round', () => {
    const met = (state: GameState): unknown => grandAmbitionsNow(state, 'red')![1]
    const state = sowing()
    expect(met(state)).toEqual({ asks: 'Hold the initiative marker', met: true, why: 'the initiative marker held' })
    expect(met({ ...state, seized: 'blue' })).toMatchObject({ met: false, why: 'the initiative marker with blue' })
    const away: GameState = { ...state, initiativeOrder: ['yellow', 'blue', 'white', 'red'] }
    expect(met(away)).toMatchObject({ met: false, why: 'the initiative marker with yellow' })
    expect(met({ ...away, seized: 'red' })).toMatchObject({ met: true })
  })
})

describe('Sower of Division', () => {
  it('asks its holder at the end of a round they took the initiative in by Surpassing', () => {
    const state = outraged(sowing(), 'blue', 'Fuel')
    const r = end(round(state, 'yellow', [surpass('red')]))
    expect(asked(r)).toBe('red')
    expect(r.state.initiativeOrder[0]).toBe('red')
    // One for each type a Rival is not Outraged in: 5 for yellow, 4 for blue, 5 for white, or none.
    expect(actions(r)).toHaveLength(15)
    expect(labels(r)).toContain("Place an agent on yellow's Fuel Outrage slot")
    expect(labels(r)).not.toContain("Place an agent on blue's Fuel Outrage slot")
    expect(labels(r).at(-1)).toBe('Decline')
  })

  it('Outrages the Rival in the type with an agent of its holder, and costs them nothing', () => {
    const before = held(sowing(), 'white', 'bc06')
    const token = [...before.resources.at].find(([id, at]) => at === 'supply:Fuel' && parseResourceToken(id).resource === 'Fuel')![0]
    const state = { ...before, resources: move(before.resources, token, slotsOf(before, 'white')[0]!) }
    const asking = end(round(state, 'yellow', [surpass('red')]))
    const done = chose(asking, "Place an agent on white's Fuel Outrage slot").state
    expect(isOutraged(done, 'white', 'Fuel')).toBe(true)
    expect(canSpendForPrelude(done, 'white', 'Fuel')).toBe(false)
    expect(contentsOf(done.figures, Location.outrage('white', 'Fuel')).map((id) => parseFigureId(id).color)).toEqual(['red'])
    expect(agents(done, 'red')).toHaveLength(agents(state, 'red').length - 1)
    expect(agents(done, 'white')).toHaveLength(agents(state, 'white').length)
    // It is not a Provoke Outrage: the Fuel and the Fuel Guild card stay.
    expect(countResource(done.resources, slotsOf(done, 'white'), 'Fuel')).toBe(1)
    expect(contentsOf(done.courtCards, CourtPile.secured('white'))).toEqual(['bc06'])
    expect(said(asking.state, done)[0]).toBe("red placed an agent on white's Fuel Outrage slot (Sower of Division)")
  })

  it('may be declined, and the next round begins either way', () => {
    const asking = end(round(sowing(), 'yellow', [surpass('red')]))
    const declined = chose(asking, 'Decline')
    expect(declined.state.outraged).toEqual({})
    const placed = chose(asking, "Place an agent on blue's Relic Outrage slot")
    for (const r of [declined, placed]) {
      expect(asked(r)).toBe('red')
      expect(isSow(r)).toBe(false)
      expect(r.state.round).toBe(asking.state.round + 1)
    }
  })

  it('is not used on a marker kept, seized or passed on', () => {
    const state = sowing()
    // Kept: they led, and nobody Surpassed, or somebody did with a lower card than their own.
    expect(isSow(end(round(state, 'red', [])))).toBe(false)
    // Seized, by its holder with a second card or a 7, and by another from under their Surpass.
    expect(isSow(end({ ...round(state, 'yellow', [surpass('red')]), seized: 'red' }))).toBe(false)
    expect(isSow(end({ ...round(state, 'yellow', [surpass('red')]), seized: 'blue' }))).toBe(false)
    // Passed to them.
    expect(isSow(advance({ ...round(state, 'white', []), current: 'white' }, { type: 'turn/pass', faction: 'white' }, registry))).toBe(false)
    // And got by Surpassing, but by a Rival.
    expect(isSow(end(round(state, 'yellow', [surpass('blue')])))).toBe(false)
  })

  it('counts a Surpass of a lead card that was zeroed, and only the highest', () => {
    const state = sowing()
    expect(isSow(end(round(state, 'yellow', [surpass('red', 3)], true)))).toBe(true)
    expect(isSow(end(round(state, 'yellow', [surpass('red', 5), surpass('blue', 6)])))).toBe(false)
  })

  it('works for whoever holds it, and not for a Partisan who does not', () => {
    const state = sowing(4, 'blue')
    const r = end(round(state, 'yellow', [surpass('blue')]))
    expect([asked(r), isSow(r)]).toEqual(['blue', true])
    expect(labels(r)).toContain("Place an agent on red's Weapon Outrage slot")
    expect(isSow(end(round(state, 'yellow', [surpass('red')])))).toBe(false)
  })

  it('needs an agent in supply, and a Rival with an empty slot', () => {
    const state = sowing()
    let { figures } = state
    for (const id of agents(state, 'red')) figures = move(figures, id, Location.captives('blue'))
    const none = end(round({ ...state, figures }, 'yellow', [surpass('red')]))
    expect(isSow(none)).toBe(false)
    expect(none.state.log).toContain('Sower of Division: red has no agent in supply to place')
    const two = sowing(2)
    const full = outraged(two, 'yellow', ...ALL)
    expect(sowable(full, 'red')).toEqual([])
    expect(isSow(end(round(full, 'yellow', [surpass('red')])))).toBe(false)
    expect(isSow(end(round(two, 'yellow', [surpass('red')])))).toBe(true)
  })

  it('is asked before the chapter is scored, when no cards are left', () => {
    const state = round(sowing(), 'yellow', [surpass('red')])
    let { cards } = state
    for (const f of state.factions) for (const id of [...contentsOf(cards, `hand:${f}`)]) cards = move(cards, id, 'deck')
    const r = end({ ...state, cards })
    expect(isSow(r)).toBe(true)
    const paid = chose(r, 'Decline').state
    expect(paid.log.some((l) => l.startsWith('red fulfilled one grand ambition for 2 Power: the initiative marker held.'))).toBe(true)
  })

  it('is asked before the Imperial Council resolves', () => {
    const state = withCampaignState(round(sowing(), 'yellow', [surpass('red')]), { council: 'decided', councilSecuredBy: 'blue' })
    const r = end(state)
    expect([asked(r), isSow(r)]).toEqual(['red', true])
    const next = chose(r, "Place an agent on blue's Psionic Outrage slot")
    expect(next.state.log).toContain('The Imperial Council has decided for blue')
    expect(asked(next)).toBe('blue')
  })

  it("gives the agent back to its owner when the Rival's Outrage is cleared", () => {
    const asking = end(round(outraged(sowing(), 'white', 'Relic'), 'yellow', [surpass('red')]))
    const sown = chose(asking, "Place an agent on white's Fuel Outrage slot").state
    const [red, white] = [agents(sown, 'red').length, agents(sown, 'white').length]
    const cleared = clearOutrage(sown, 'white', ['Fuel', 'Relic'])
    expect(cleared.outraged['white']).toEqual([])
    expect(agents(cleared, 'red')).toHaveLength(red + 1)
    expect(agents(cleared, 'white')).toHaveLength(white + 1)
  })

  it('refuses a slot that is not empty, a slot of their own, and a player without the card', () => {
    const state = outraged(sowing(), 'blue', 'Fuel')
    const sow = (more: Record<string, unknown>): (() => RuleResult) => () =>
      advance(state, { type: 'campaign/sow', faction: 'red', rival: 'blue', resource: 'Relic', then: STOP, ...more }, registry)
    expect(sow({})).not.toThrow()
    expect(sow({ resource: 'Fuel' })).toThrow("blue's Fuel Outrage slot is not one red may place an agent on")
    expect(sow({ rival: 'red' })).toThrow("red's Relic Outrage slot is not one red may place an agent on")
    expect(sow({ faction: 'white' })).toThrow('white does not hold Sower of Division')
  })
})
