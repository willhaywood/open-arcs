/**
 * A mode may give the court a slot of its own (`RuleHooks.courtSlots`) holding a card that stays
 * when it is secured, and may deal Vox cards the base decks do not hold. The base rules offer
 * such a slot for Influence and Secure, count its agents as they count any, and leave what
 * securing it *does* to the mode.
 *
 * No campaign here: the slot is set up by hand and the hook is a constant.
 */

import { describe, expect, it } from 'vitest'

import {
  BASE_COURT,
  CAMPAIGN_VOX,
  CourtPile,
  IMPERIAL_COUNCIL,
  Location,
  abductableSlots,
  advance,
  contentsOf,
  courtCard,
  defaultRegistry,
  move,
  parseFigureId,
  place,
  register,
  slotsInCourt,
  startGame,
} from '../src/index.js'
import type { Action, FactionId, GameState, RuleResult } from '../src/index.js'

const THREE = ['red', 'yellow', 'blue'] as const
const THEN: Action = { type: 'turn/end', faction: 'red' }
const registry = defaultRegistry()

const base = (): GameState => startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1 }).state

/** The same game with the Council set in a slot 0, and the hook that opens it. */
function withSlotZero(state: GameState, open = true): GameState {
  return {
    ...state,
    courtCards: place(register(state.courtCards, CourtPile.slot(0)), [IMPERIAL_COUNCIL.id], CourtPile.slot(0)),
    figures: register(state.figures, Location.court(0)),
    hooks: { ...state.hooks, courtSlots: () => (open ? [0, 1, 2, 3, 4] : undefined) },
  }
}

function agentsTo(state: GameState, faction: FactionId, slot: number, n: number): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}

const menu = (state: GameState, which: 'Influence' | 'Secure'): RuleResult =>
  advance(state, { type: 'action/take', faction: 'red', action: which, then: THEN }, registry)
const slotsOffered = (r: RuleResult, type: string): unknown[] =>
  r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === type).map((a) => a['slot']) : []
const labels = (r: RuleResult): string[] =>
  r.continue.kind === 'ask' ? r.continue.actions.map((a) => String(a['label'])) : []

describe('the court\'s slots', () => {
  it('are the row for the player count, unless a mode says otherwise', () => {
    const state = base()
    expect(slotsInCourt(state)).toEqual([1, 2, 3, 4])
    expect(slotsInCourt({ ...state, hooks: { courtSlots: () => [0, 1, 2, 3, 4] } })).toEqual([0, 1, 2, 3, 4])
    // `undefined` is the base rule.
    expect(slotsInCourt({ ...state, hooks: { courtSlots: () => undefined } })).toEqual([1, 2, 3, 4])
  })

  it('a slot a mode adds is offered for Influence, and takes an agent like any other', () => {
    const state = withSlotZero(base())
    const offered = menu(state, 'Influence')
    expect(slotsOffered(offered, 'action/influence')).toEqual([0, 1, 2, 3, 4])
    expect(labels(offered)[0]).toBe('Influence Imperial Council')

    const placed = advance(state, { type: 'action/influence', faction: 'red', slot: 0, then: THEN }, registry)
    expect(contentsOf(placed.state.figures, Location.court(0))).toHaveLength(1)
    expect(placed.state.log).toContain('red influenced Imperial Council')
  })

  it('it is offered for Secure on the same strict majority', () => {
    const tied = agentsTo(agentsTo(withSlotZero(base()), 'red', 0, 1), 'yellow', 0, 1)
    expect(slotsOffered(menu(tied, 'Secure'), 'action/secure')).not.toContain(0)

    const ahead = agentsTo(tied, 'red', 0, 1)
    expect(slotsOffered(menu(ahead, 'Secure'), 'action/secure')).toContain(0)
    expect(labels(menu(ahead, 'Secure'))).toContain('Secure Imperial Council')
  })

  it('a mode may close its slot again, and the base rules stop offering it', () => {
    const closed = agentsTo(withSlotZero(base(), false), 'red', 0, 2)
    expect(slotsOffered(menu(closed, 'Influence'), 'action/influence')).toEqual([1, 2, 3, 4])
    expect(slotsOffered(menu(closed, 'Secure'), 'action/secure')).not.toContain(0)
  })

  it('Court Enforcers reaches a slot a mode adds', () => {
    // Two Weapon-suited Guild cards give red a reach of two; one rival agent is within it.
    let state = agentsTo(withSlotZero(base()), 'yellow', 0, 1)
    let courtCards = state.courtCards
    for (const id of ['bc14', 'bc12']) courtCards = move(courtCards, id, CourtPile.secured('red'))
    state = { ...state, courtCards }
    expect(abductableSlots(state, 'red')).toContain(0)
    // With the slot closed, or with no such hook, the reach stops at the row.
    expect(abductableSlots({ ...state, hooks: {} }, 'red')).not.toContain(0)
  })
})

describe('a card that stays in the court', () => {
  it('is not taken by the base rules: securing it is its mode\'s to resolve', () => {
    const state = agentsTo(withSlotZero(base()), 'red', 0, 1)
    expect(() => advance(state, { type: 'action/secure', faction: 'red', slot: 0, then: THEN }, registry)).toThrow(
      'Imperial Council is not taken from the court',
    )
  })

  it('has a name and a kind of its own, and is in no base deck', () => {
    expect(courtCard(IMPERIAL_COUNCIL.id)).toEqual({ id: 'aid01', name: 'Imperial Council', kind: 'council' })
    expect(BASE_COURT.map((c) => c.id)).not.toContain(IMPERIAL_COUNCIL.id)
  })
})

describe('a lore card in the court', () => {
  /** Tool Priests set in slot 1 by hand, as a mode that deals lore into the court would. */
  function withLoreInSlot(state: GameState): GameState {
    const inSlot = contentsOf(state.courtCards, CourtPile.slot(1))[0]!
    const courtCards = place(move(state.courtCards, inSlot, CourtPile.deck()), ['lore01'], CourtPile.slot(1))
    return { ...state, courtCards }
  }

  it('has its lore name, a kind of its own, and no suit to score', () => {
    expect(courtCard('lore01')).toEqual({ id: 'lore01', name: 'Tool Priests', kind: 'lore' })
    expect(courtCard('lore14').name).toBe('Seeker Torpedoes')
    expect(() => courtCard('lore99')).toThrow('unknown court card: lore99')
  })

  it('is offered for Influence and Secure like any card', () => {
    const state = withLoreInSlot(base())
    expect(labels(menu(state, 'Influence'))).toContain('Influence Tool Priests')
    const held = agentsTo(state, 'red', 1, 1)
    expect(labels(menu(held, 'Secure'))).toContain('Secure Tool Priests')
  })

  it('is not taken by the base rules: where it goes is its mode\'s to resolve', () => {
    const state = agentsTo(withLoreInSlot(base()), 'red', 1, 1)
    expect(() => advance(state, { type: 'action/secure', faction: 'red', slot: 1, then: THEN }, registry)).toThrow(
      'Tool Priests is lore',
    )
    // The base game holds lore from the draft, and no base deal puts one in the court.
    expect(base().lores).toEqual({})
  })
})

describe('the campaign Court\'s Vox cards', () => {
  it('have names and are Vox cards, and are in no base deck', () => {
    expect(CAMPAIGN_VOX.map((c) => c.id)).toEqual(['cc11', 'cc12', 'cc13', 'cc14', 'cc15'])
    for (const card of CAMPAIGN_VOX) {
      expect(courtCard(card.id)).toEqual(card)
      expect(card.kind).toBe('vox')
      expect(BASE_COURT.map((c) => c.id)).not.toContain(card.id)
    }
    expect(BASE_COURT).toHaveLength(31)
  })

  it('a base game never deals one', () => {
    for (const seed of [1, 2, 3]) {
      const state = startGame({ board: 'Board3MixUp', factions: [...THREE], seed }).state
      const dealt = [CourtPile.deck(), ...[1, 2, 3, 4].map((n) => CourtPile.slot(n))].flatMap((p) => [
        ...contentsOf(state.courtCards, p),
      ])
      expect(dealt).toHaveLength(31)
      for (const id of dealt) expect(id).toMatch(/^bc/)
    }
  })

  it('Populist Demands, secured, is the base card\'s effect whichever deck printed it', () => {
    // The campaign's printing in slot 1, with a red agent on it.
    let state = base()
    const inSlot = contentsOf(state.courtCards, CourtPile.slot(1))[0]!
    let courtCards = move(state.courtCards, inSlot, CourtPile.deck())
    courtCards = place(courtCards, ['cc11'], CourtPile.slot(1))
    state = agentsTo({ ...state, courtCards }, 'red', 1, 1)

    const out = advance(state, { type: 'action/secure', faction: 'red', slot: 1, then: THEN }, registry)
    expect(out.state.log).toContain('red secured Populist Demands')
    expect(out.continue.kind === 'ask' && out.continue.actions.some((a) => a.type === 'vox/populist')).toBe(true)
  })
})
