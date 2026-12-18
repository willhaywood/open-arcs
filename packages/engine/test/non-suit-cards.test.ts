/**
 * A mode may shuffle cards of its own into the action deck (`RuleHooks.actionDeck`). The base
 * rules deal such a card and otherwise pass over it: it cannot be led, cannot surpass, copy or
 * pivot, cannot be discarded to seize, names no ambition for Galactic Bards and is not a Union's
 * to take. What it *does* is the mode's to add.
 *
 * No campaign here. The card is a stand-in called Wild-1, and the "mode" is a module that does
 * nothing but install the deck hook before the first chapter is dealt.
 */

import { describe, expect, it } from 'vitest'

import {
  CardLocation,
  CourtPile,
  FULL_DECK,
  TurnModule,
  UNION_SUITS,
  advance,
  cardId,
  contentsOf,
  deckFor,
  defaultRegistry,
  guildPreludes,
  isSuitCard,
  move,
  moveAll,
  startGame,
  unhandled,
} from '../src/index.js'
import type { Action, FactionId, GameState, RuleModule, RuleResult } from '../src/index.js'

const FOUR = ['red', 'yellow', 'blue', 'white'] as const
const WILD = 'Wild-1'

const WildDeck: RuleModule = {
  id: 'wild-deck',
  perform(state, action) {
    if (action.type !== 'chapter/start' || state.hooks.actionDeck !== undefined) return unhandled(state)
    const hooks = {
      ...state.hooks,
      actionDeck: (s: GameState) => [...deckFor(s.factions.length).map(cardId), WILD],
    }
    return TurnModule.perform({ ...state, hooks }, action)
  },
}

const registry = defaultRegistry().register(WildDeck)

const start = (seed = 3): RuleResult =>
  startGame({ board: 'Board4MixUp1', factions: [...FOUR], seed, modules: ['wild-deck'] }, registry)

const handOf = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.cards, CardLocation.hand(f))

function allCards(state: GameState): string[] {
  const piles = [
    CardLocation.deck(),
    CardLocation.discard(),
    ...state.factions.flatMap((f) => [CardLocation.hand(f), CardLocation.played(f), CardLocation.pending(f)]),
  ]
  return piles.flatMap((p) => [...contentsOf(state.cards, p)])
}

function withHand(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let tracker = moveAll(state.cards, [...handOf(state, faction)], CardLocation.discard())
  for (const id of cards) tracker = move(tracker, id, CardLocation.hand(faction))
  return { ...state, cards: tracker }
}

const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const cardsNamed = (r: RuleResult): unknown[] => asked(r).map((a) => a['card']).filter((c) => c !== undefined)

/** Red has led Construction-3 and holds one more card. */
function ledRound(hands: Partial<Record<FactionId, readonly string[]>>): GameState {
  let state = withHand(start().state, 'red', ['Construction-3', 'Mobilization-2'])
  for (const [f, cards] of Object.entries(hands)) state = withHand(state, f as FactionId, cards!)
  state = { ...state, initiativeOrder: [...FOUR], current: 'red' }
  return advance(
    state,
    { type: 'turn/lead', faction: 'red', card: 'Construction-3', suit: 'Construction' },
    registry,
  ).state
}

/** Put a court card into a faction's secured pile, wherever it was. */
function secured(state: GameState, faction: FactionId, id: string): GameState {
  const contents = new Map(state.courtCards.contents)
  const at = new Map(state.courtCards.at)
  const from = at.get(id)
  if (from !== undefined) contents.set(from, (contents.get(from) ?? []).filter((c) => c !== id))
  const pile = CourtPile.secured(faction)
  contents.set(pile, [...(contents.get(pile) ?? []), id])
  at.set(id, pile)
  return { ...state, courtCards: { ...state.courtCards, contents, at } }
}

describe('isSuitCard', () => {
  it('is true for the 28 cards of the four suits and for nothing else', () => {
    expect(FULL_DECK.map(cardId).every(isSuitCard)).toBe(true)
    for (const id of [WILD, 'Event-1', 'Construction-8', 'Construction-0', 'Construction', 'nonsense', '']) {
      expect(isSuitCard(id)).toBe(false)
    }
  })
})

describe('a deck a mode supplies', () => {
  it('is what the chapter shuffles and deals, with every card tracked once', () => {
    const { state } = start()
    const cards = allCards(state)
    expect(cards).toHaveLength(29)
    expect(new Set(cards).size).toBe(29)
    expect(cards).toContain(WILD)
    for (const f of FOUR) expect(handOf(state, f)).toHaveLength(6)

    // The next chapter gathers and deals the same 29.
    const again = advance(state, { type: 'chapter/start' }, registry).state
    expect(allCards(again).sort()).toEqual(cards.sort())
  })

  it('reaches hands: over a few seeds somebody is dealt the mode\'s card', () => {
    const dealt = [1, 2, 3, 4, 5, 6].filter((seed) => {
      const { state } = start(seed)
      return FOUR.some((f) => handOf(state, f).includes(WILD))
    })
    expect(dealt.length).toBeGreaterThan(2)
  })

  it('a game with no such hook has the suit cards alone', () => {
    const { state } = startGame({ board: 'Board4MixUp1', factions: [...FOUR], seed: 3 }, registry)
    expect(allCards(state).sort()).toEqual(FULL_DECK.map(cardId).sort())
  })
})

describe('what the base rules do with a card that has no suit', () => {
  it('it is not offered as a lead', () => {
    const state = withHand(start().state, 'red', [WILD, 'Aggression-4'])
    const lead = advance(state, { type: 'turn/lead-main', faction: 'red' }, registry)
    expect(cardsNamed(lead)).toEqual(['Aggression-4'])
  })

  it('a leader holding nothing else passes', () => {
    let state = withHand(start().state, 'red', [WILD])
    state = { ...state, initiativeOrder: [...FOUR], current: 'red' }
    const lead = advance(state, { type: 'turn/lead-main', faction: 'red' }, registry)
    expect(lead.state.log).toContain('red passed')
    expect(lead.continue.kind === 'ask' && lead.continue.faction).toBe('yellow')
    expect(handOf(lead.state, 'red')).toEqual([WILD])
  })

  it('it cannot surpass, copy or pivot', () => {
    const state = ledRound({ yellow: [WILD, 'Aggression-4'] })
    const followed = advance(state, { type: 'turn/follow-main', faction: 'yellow' }, registry)
    expect(asked(followed).map((a) => a.type).sort()).toEqual(['turn/copy', 'turn/pivot'])
    expect(new Set(cardsNamed(followed))).toEqual(new Set(['Aggression-4']))
  })

  it('a follower holding nothing else is asked with no plays: the mode supplies them', () => {
    const state = ledRound({ yellow: [WILD] })
    const followed = advance(state, { type: 'turn/follow-main', faction: 'yellow' }, registry)
    expect(followed.continue.kind === 'ask' && followed.continue.faction).toBe('yellow')
    expect(asked(followed)).toEqual([])
  })

  it('it cannot be discarded to seize the initiative', () => {
    const state = ledRound({ yellow: [WILD, 'Aggression-4', 'Aggression-5'] })
    const copied = advance(state, { type: 'turn/copy', faction: 'yellow', card: 'Aggression-4' }, registry)
    const seizes = asked(copied).filter((a) => a.type === 'turn/seize')
    expect(seizes.map((a) => a['card'])).toEqual(['Aggression-5'])

    // With nothing but the mode's card left, there is no seize to offer at all.
    const bare = ledRound({ yellow: [WILD, 'Aggression-4'] })
    const then = advance(bare, { type: 'turn/copy', faction: 'yellow', card: 'Aggression-4' }, registry)
    expect(asked(then).filter((a) => a.type === 'turn/seize')).toEqual([])
    expect(asked(then).filter((a) => a.type === 'turn/skip-seize')).toEqual([])
  })

  it('played by its mode, it names no ambition for Galactic Bards', () => {
    // Yellow holds Galactic Bards and its play this round is the mode's card.
    let state = secured(ledRound({ yellow: ['Aggression-4'] }), 'yellow', 'bc25')
    state = { ...state, roundPlays: [...state.roundPlays, { faction: 'yellow', cardId: WILD, kind: 'mirror' }] }
    const out = advance(state, { type: 'turn/check-seize', faction: 'yellow', pips: 3, suit: 'Construction' }, registry)
    expect(asked(out).some((a) => a.type === 'turn/bards-declare')).toBe(false)

    // The same seat with a suit card played is offered the declare, so the guard is what stops it.
    const suited = {
      ...state,
      roundPlays: [...state.roundPlays.slice(0, -1), { faction: 'yellow' as const, cardId: 'Aggression-2', kind: 'pivot' as const }],
    }
    const offered = advance(suited, { type: 'turn/check-seize', faction: 'yellow', pips: 1, suit: 'Construction' }, registry)
    expect(asked(offered).some((a) => a.type === 'turn/bards-declare')).toBe(true)
  })

  it('in a played pile, it is not a Union\'s to take', () => {
    let state = ledRound({ yellow: [WILD] })
    state = {
      ...state,
      cards: move(state.cards, WILD, CardLocation.played('yellow')),
      roundPlays: [...state.roundPlays, { faction: 'yellow', cardId: WILD, kind: 'mirror' }],
    }
    for (const union of Object.keys(UNION_SUITS)) {
      const taken = guildPreludes(secured(state, 'blue', union), 'blue')
        .filter((g) => g.kind === 'take-played')
        .map((g) => (g as { taken: string }).taken)
      expect(taken).not.toContain(WILD)
    }
    // The Construction Union still sees the lead card beside it.
    const construction = Object.entries(UNION_SUITS).find(([, s]) => s === 'Construction')![0]
    expect(
      guildPreludes(secured(state, 'blue', construction), 'blue').some(
        (g) => g.kind === 'take-played' && (g as { taken: string }).taken === 'Construction-3',
      ),
    ).toBe(true)
  })
})
