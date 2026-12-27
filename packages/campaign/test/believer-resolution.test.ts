/**
 * The Believer's Act I Resolution card (f08-15), applied from rules version 12 (docs/27 section
 * 10), and the cards it carries into Act II.
 *
 * Completed: gain The Young Light, add Plot to Kidnap to the Court deck, and scrap Spreading the
 * Faith, The Prodigal One and Secret Order. Failed: scrap Spreading the Faith, The Young Light and
 * Plot to Kidnap, and add The Prodigal One and Secret Order to the Court deck. Both: add the
 * Faithful action cards left in the stack to the Court deck.
 *
 * The Young Light and The Prodigal One: "Prelude: you may discard 1 non-Event action card to put
 * this card next to a played Faithful card, including one that is face down. When the round ends,
 * draw that Faithful card into your hand and take this card back."
 *
 * Plot to Kidnap: "Crisis: attach The Young Light or The Prophet to this card. Each player
 * discards their highest-number Faithful action card. When Secured: search the action discard
 * pile and draw the highest-number Faithful action card in it, then shuffle that pile. Discard
 * Plot to Kidnap."
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  Location,
  PLOT_TO_KIDNAP,
  SPREADING_THE_FAITH,
  THE_PRODIGAL_ONE,
  THE_PROPHET,
  THE_YOUNG_LIGHT,
  advance,
  applyExternal,
  attachedCards,
  attachedTo,
  contentsOf,
  courtSlots,
  drawCourtCard,
  locationOf,
  move,
  moveAll,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  rng,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RoundPlay, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { FAITHFUL_IDS, FAITHFUL_STACK, campaignOptions, campaignRegistry, campaignState, fatesForSeats, withCampaignState } from '../src/index.js'
import type { FateId } from '../src/index.js'
import { COURT_SCRAP } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { PLACED, kidnapSecured } from '../src/young-light.js'

import { readOn } from './read-on.js'

const STOP: Action = { type: 'test/stop' }
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const FATES: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'believer', blue: 'magnate' }
const SECRET_ORDER = 'f08-19'

/** A game after setup, under `rulesVersion` or the newest rules. Yellow is the Believer. */
function afterSetup(rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, FATES) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The last chapter's win check, with the Believer's marker on `marker`: 0 completes it. */
function endAct(state: GameState, marker: number): GameState {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, yellow: marker } },
  )
  return advance(last, { type: 'ambition/check-win' }, registry).state
}

const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const handOf = (state: GameState, faction: FactionId): readonly string[] => contentsOf(state.cards, CardLocation.hand(faction))
const securedBy = (state: GameState, faction: FactionId): readonly string[] =>
  state.courtCards.contents.get(CourtPile.secured(faction)) ?? []

describe("the Believer's Resolution card (f08-15)", () => {
  it('completed: The Young Light is gained, Plot to Kidnap and the stack go to the Court deck, and three cards are scrapped', () => {
    const out = endAct(afterSetup(), 0)
    expect(securedBy(out, 'yellow')).toContain(THE_YOUNG_LIGHT)
    expect(at(out, PLOT_TO_KIDNAP)).toBe(CourtPile.deck())
    for (const card of [SPREADING_THE_FAITH, THE_PRODIGAL_ONE, SECRET_ORDER]) expect(at(out, card), card).toBe(COURT_SCRAP)
    for (const id of FAITHFUL_IDS) expect(at(out, id), id).toBe(CourtPile.deck())
    expect(out.courtCards.contents.get(FAITHFUL_STACK)).toEqual([])
  })

  it('failed: The Prodigal One, Secret Order and the stack go to the Court deck, and The Young Light and the Plot are scrapped', () => {
    const out = endAct(afterSetup(), 3)
    for (const card of [SPREADING_THE_FAITH, THE_YOUNG_LIGHT, PLOT_TO_KIDNAP]) expect(at(out, card), card).toBe(COURT_SCRAP)
    for (const card of [THE_PRODIGAL_ONE, SECRET_ORDER]) expect(at(out, card), card).toBe(CourtPile.deck())
    for (const id of FAITHFUL_IDS) expect(at(out, id), id).toBe(CourtPile.deck())
  })

  it('adds only the Faithful cards still in the stack, and says so when none is', () => {
    const start = afterSetup()
    const [taught, ...left] = FAITHFUL_IDS
    const partial = { ...start, courtCards: move(start.courtCards, taught!, CourtPile.drawn()) }
    const out = endAct(partial, 0)
    expect(at(out, taught!)).toBe(CourtPile.drawn())
    for (const id of left) expect(at(out, id), id).toBe(CourtPile.deck())

    const emptied = FAITHFUL_IDS.reduce((s, id) => ({ ...s, courtCards: move(s.courtCards, id, CourtPile.drawn()) }), start)
    expect(endAct(emptied, 0).log).toContain("yellow's Resolution: no Faithful card was left in the stack to add to the Court deck")
  })

  it('a game recorded under rules version 11 applies nothing, and says why', () => {
    const out = endAct(afterSetup(11), 0)
    for (const card of [THE_YOUNG_LIGHT, PLOT_TO_KIDNAP, THE_PRODIGAL_ONE, SECRET_ORDER]) expect(at(out, card), card).toBeUndefined()
    expect(out.courtCards.contents.get(FAITHFUL_STACK)).toHaveLength(9)
    expect(out.log).toContain("yellow's Resolution: not applied, as this game began before its cards were built")
  })
})

// --- The Young Light and The Prodigal One ----------------------------------------------------

/** `card` held by `faction`, as a secured Guild card. */
function holding(state: GameState, faction: FactionId, card: string): GameState {
  const courtCards = state.courtCards.at.has(card) ? state.courtCards : place(state.courtCards, [card], CourtPile.deck())
  return { ...state, courtCards: move(courtCards, card, CourtPile.secured(faction)) }
}

/** `faction`'s hand made `cards`, the rest discarded. A Faithful card is drawn from the Court. */
function hand(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let next = state
  for (const id of handOf(state, faction)) next = { ...next, cards: move(next.cards, id, CardLocation.discard()) }
  for (const id of cards) {
    next = next.courtCards.at.has(id)
      ? { ...next, ...drawCourtCard(next, id, faction) }
      : { ...next, cards: move(next.cards, id, CardLocation.hand(faction)) }
  }
  return next
}

/** `card`, from `faction`'s hand, played this round as `kind`. */
function played(state: GameState, faction: FactionId, card: string, kind: RoundPlay['kind']): GameState {
  return {
    ...state,
    cards: move(state.cards, card, CardLocation.played(faction)),
    roundPlays: [...state.roundPlays, { faction, cardId: card, kind }],
  }
}

/**
 * Yellow holds The Young Light. Red led Faithful 5, blue copied with Faithful 2 face down, and
 * yellow surpassed with Construction 6 and is at their Prelude, holding Construction 3 and an
 * Event card.
 */
function atPrelude(): GameState {
  let state = holding(afterSetup(), 'yellow', THE_YOUNG_LIGHT)
  state = hand(hand(hand(state, 'red', ['Faithful-5']), 'blue', ['Faithful-2']), 'yellow', ['Construction-6', 'Construction-3', 'Event-1'])
  state = played(played(played(state, 'red', 'Faithful-5', 'lead'), 'blue', 'Faithful-2', 'copy'), 'yellow', 'Construction-6', 'surpass')
  return { ...state, current: 'yellow' }
}

const PRELUDE: Action = { type: 'turn/prelude', faction: 'yellow', suit: 'Construction', pips: 2 }
const prelude = (state: GameState): RuleResult => advance(state, PRELUDE, registry)
const placings = (r: RuleResult): readonly Action[] => asked(r).filter((a) => a.type === 'campaign/place-by')
const labels = (actions: readonly Action[]): string[] => actions.map((a) => String(a['label']))

/** Yellow places The Young Light by red's Faithful 5, for Construction 3. */
function placed(): GameState {
  const offer = placings(prelude(atPrelude())).find((a) => a['taken'] === 'Faithful-5')!
  const ask = advance(atPrelude(), offer, registry)
  const discard = asked(ask).find((a) => a['discard'] === 'Construction-3')!
  return advance(ask.state, discard, registry).state
}

describe('The Young Light (f08-16) and The Prodigal One (f08-18)', () => {
  it("are offered in the Prelude by each played Faithful card, any player's, a face-down one too", () => {
    expect(labels(placings(prelude(atPrelude())))).toEqual([
      "The Young Light: place it by red's Faithful 5",
      "The Young Light: place it by blue's face-down Faithful card",
    ])
    // The Prodigal One has the same Prelude.
    const both = holding(atPrelude(), 'yellow', THE_PRODIGAL_ONE)
    expect(placings(prelude(both))).toHaveLength(4)
  })

  it('The Prophet has it too, in the place of The Young Light (docs/30 section 5.2)', () => {
    const base = atPrelude()
    const state = holding({ ...base, courtCards: move(base.courtCards, THE_YOUNG_LIGHT, CourtPile.discard()) }, 'yellow', THE_PROPHET)
    const offers = placings(prelude(state))
    expect(labels(offers)).toEqual([
      "The Prophet: place it by red's Faithful 5",
      "The Prophet: place it by blue's face-down Faithful card",
    ])
    const ask = advance(state, offers[0]!, registry)
    const out = advance(ask.state, asked(ask)[0]!, registry).state
    expect(contentsOf(out.cards, PLACED('yellow'))).toEqual(['Faithful-5'])
    expect(securedBy(out, 'yellow')).not.toContain(THE_PROPHET)
    // Both are back as the round ends.
    const ended = advance(out, { type: 'round/end' }, registry).state
    expect(securedBy(ended, 'yellow')).toContain(THE_PROPHET)
    expect(handOf(ended, 'yellow')).toContain('Faithful-5')
  })

  it('are not offered with no non-Event card to discard, nor with no Faithful card played', () => {
    expect(placings(prelude(hand(atPrelude(), 'yellow', ['Event-1'])))).toEqual([])
    const state = atPrelude()
    const none = { ...state, cards: move(move(state.cards, 'Faithful-5', CardLocation.discard()), 'Faithful-2', CardLocation.discard()) }
    expect(placings(prelude(none))).toEqual([])
  })

  it('discard a non-Event card of the hand to place the card, and go back to the Prelude', () => {
    const offer = placings(prelude(atPrelude()))[0]!
    const ask = advance(atPrelude(), offer, registry)
    expect(labels(asked(ask))).toEqual(['Discard Construction-3', 'Cancel'])
    const out = advance(ask.state, asked(ask)[0]!, registry)
    expect(asked(out).some((a) => a.type === 'turn/prelude-done')).toBe(true)
    const state = out.state
    expect(handOf(state, 'yellow')).toEqual(['Event-1'])
    expect(contentsOf(state.cards, CardLocation.discard()).at(-1)).toBe('Construction-3')
    expect(contentsOf(state.cards, PLACED('yellow'))).toEqual(['Faithful-5'])
    expect(contentsOf(state.courtCards, PLACED('yellow'))).toEqual([THE_YOUNG_LIGHT])
    expect(securedBy(state, 'yellow')).not.toContain(THE_YOUNG_LIGHT)
    // The log names neither card in hand.
    expect(state.log.at(-1)).toBe("yellow discarded a card and placed The Young Light by red's Faithful 5")
    // Placed, it is not offered again.
    expect(placings(out)).toEqual([])
  })

  it('Cancel goes back to the Prelude with nothing moved', () => {
    const ask = advance(atPrelude(), placings(prelude(atPrelude()))[0]!, registry)
    const back = advance(ask.state, asked(ask).find((a) => a['label'] === 'Cancel')!, registry)
    expect(placings(back)).toHaveLength(2)
    expect(handOf(back.state, 'yellow')).toEqual(['Construction-3', 'Event-1'])
  })

  it('come back when the round ends: the Faithful card into the hand, the Guild card to its holder', () => {
    const out = advance(placed(), { type: 'round/end' }, registry).state
    expect(handOf(out, 'yellow')).toEqual(['Event-1', 'Faithful-5'])
    expect(securedBy(out, 'yellow')).toContain(THE_YOUNG_LIGHT)
    expect(contentsOf(out.courtCards, PLACED('yellow'))).toEqual([])
    // The rest of the round's played cards are discarded as ever.
    expect(contentsOf(out.cards, CardLocation.discard())).toEqual(expect.arrayContaining(['Faithful-2', 'Construction-6']))
    expect(out.log).toContain('yellow took The Young Light back, and drew the Faithful card it was placed by')
  })

  it('come back before the Crises of a round an Event was played in', () => {
    // Blue's play was an Event: the round's end asks about a Summit, ahead of the event dice.
    const state = placed()
    const evented = { ...state, roundPlays: state.roundPlays.map((p) => (p.faction === 'blue' ? { ...p, kind: 'mirror' as const } : p)) }
    const ended = advance(evented, { type: 'round/end' }, registry)
    expect(asked(ended)[0]?.type).toBe('campaign/summit-call')
    expect(securedBy(ended.state, 'yellow')).toContain(THE_YOUNG_LIGHT)
    // So a Plot to Kidnap in the Court finds it held.
    const out = crises(rowWith(ended.state, PLOT_TO_KIDNAP)).state
    expect(attachedTo(out, 2)).toBe(THE_YOUNG_LIGHT)
  })
})

// --- Plot to Kidnap ----------------------------------------------------------------------------

/** The row with `card` second. Whatever was there goes under the deck. */
function rowWith(state: GameState, card: string): GameState {
  let courtCards = state.courtCards.at.has(card) ? state.courtCards : place(state.courtCards, [card], CourtPile.deck())
  const slots = courtSlots(state.factions.length)
  for (const n of slots) {
    for (const id of contentsOf(courtCards, CourtPile.slot(n))) courtCards = move(courtCards, id, CourtPile.deck())
  }
  ;['bc02', card, 'bc05', 'bc08'].forEach((id, i) => {
    courtCards = move(courtCards, id, CourtPile.slot(slots[i]!))
  })
  return withCampaignState(
    { ...state, courtCards },
    { lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' } },
  )
}

/** `card` attached to the row's second card. */
function attachedTo2(state: GameState, card: string): GameState {
  const pile = CourtPile.attached(2)
  const courtCards = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
}

const crises = (state: GameState): RuleResult =>
  readOn(advance(stoppable(state), { type: 'campaign/court-crises', slots: courtSlots(state.factions.length), then: STOP }, registry), registry)

const slotCard = (state: GameState, n: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(n))[0]

describe('Plot to Kidnap (f08-17)', () => {
  it('Crisis: The Young Light is taken from its holder and attached, and each player discards their highest Faithful card', () => {
    let state = holding(afterSetup(), 'blue', THE_YOUNG_LIGHT)
    state = hand(hand(state, 'red', ['Faithful-3', 'Faithful-7', 'Construction-2']), 'yellow', ['Faithful-1'])
    state = hand(state, 'blue', ['Aggression-4'])
    const out = crises(rowWith(state, PLOT_TO_KIDNAP)).state
    expect(attachedTo(out, 2)).toBe(THE_YOUNG_LIGHT)
    expect(securedBy(out, 'blue')).not.toContain(THE_YOUNG_LIGHT)
    expect(handOf(out, 'red')).toEqual(['Faithful-3', 'Construction-2'])
    expect(handOf(out, 'yellow')).toEqual([])
    expect(handOf(out, 'blue')).toEqual(['Aggression-4'])
    expect(contentsOf(out.cards, CardLocation.discard())).toEqual(expect.arrayContaining(['Faithful-7', 'Faithful-1']))
    // The card stays in the Court.
    expect(slotCard(out, 2)).toBe(PLOT_TO_KIDNAP)
    expect(out.log).toContain('Plot to Kidnap: The Young Light was taken from blue and attached to it')
    expect(out.log).toContain('Plot to Kidnap: red discarded their highest Faithful card')
  })

  it('Crisis: takes The Prophet where that is in play, protected as it is', () => {
    const base = afterSetup()
    const scrapped = { ...base, courtCards: place(register(base.courtCards, COURT_SCRAP), [THE_YOUNG_LIGHT], COURT_SCRAP) }
    const out = crises(rowWith(holding(scrapped, 'yellow', THE_PROPHET), PLOT_TO_KIDNAP)).state
    expect(attachedTo(out, 2)).toBe(THE_PROPHET)
    expect(out.log).toContain('Plot to Kidnap: The Prophet was taken from yellow and attached to it')
    expect(crises(out).state.log).toContain('Plot to Kidnap: The Prophet is attached to it already')
    // Scrapped, as where the Believer failed, it is The Young Light the card looks for.
    const failed = { ...base, courtCards: place(register(base.courtCards, COURT_SCRAP), [THE_PROPHET], COURT_SCRAP) }
    const other = crises(rowWith(holding(failed, 'blue', THE_YOUNG_LIGHT), PLOT_TO_KIDNAP)).state
    expect(attachedTo(other, 2)).toBe(THE_YOUNG_LIGHT)
  })

  it('Crisis: with The Young Light attached already, or held by nobody, and no Faithful card in hand', () => {
    const state = rowWith(hand(hand(hand(afterSetup(), 'red', []), 'yellow', []), 'blue', []), PLOT_TO_KIDNAP)
    const none = crises(state).state
    expect(attachedTo(none, 2)).toBeUndefined()
    expect(none.log).toContain('Plot to Kidnap: no player has The Young Light to take')
    expect(none.log).toContain('Plot to Kidnap: no player had a Faithful card in hand to discard')
    const again = crises(crises(holding(state, 'blue', THE_YOUNG_LIGHT)).state).state
    expect(attachedTo(again, 2)).toBe(THE_YOUNG_LIGHT)
    expect(again.log).toContain('Plot to Kidnap: The Young Light is attached to it already')
  })

  it('Crisis: a card attached already does not keep The Young Light with its holder', () => {
    // A lore card, as Librarians attaches one, or a Liaison.
    const state = attachedTo2(rowWith(holding(afterSetup(), 'blue', THE_YOUNG_LIGHT), PLOT_TO_KIDNAP), 'lore01')
    const out = crises(state).state
    expect(attachedCards(out, 2)).toEqual(['lore01', THE_YOUNG_LIGHT])
    expect(securedBy(out, 'blue')).not.toContain(THE_YOUNG_LIGHT)
    expect(out.log).toContain('Plot to Kidnap: The Young Light was taken from blue and attached to it')
    // The next Crisis finds it there.
    const again = crises(out).state
    expect(attachedCards(again, 2)).toEqual(['lore01', THE_YOUNG_LIGHT])
    expect(again.log).toContain('Plot to Kidnap: The Young Light is attached to it already')
    // A game begun before rules version 27 keeps the reading it was played under.
    const old = crises({ ...state, rulesVersion: 26 }).state
    expect(attachedCards(old, 2)).toEqual(['lore01'])
    expect(securedBy(old, 'blue')).toContain(THE_YOUNG_LIGHT)
  })

  it('When Secured: the highest Faithful card in the discard is drawn, the pile shuffled, the card discarded, and its securer takes The Young Light', () => {
    let state = holding(afterSetup(), 'blue', THE_YOUNG_LIGHT)
    state = crises(rowWith(hand(state, 'blue', ['Faithful-4', 'Faithful-8']), PLOT_TO_KIDNAP)).state
    expect(contentsOf(state.cards, CardLocation.discard())).toContain('Faithful-8')
    const pile = contentsOf(state.cards, CardLocation.discard())
    const agent = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Agent')!
    const ready = { ...state, figures: move(state.figures, agent, Location.court(2)) }
    const r = advance(stoppable(ready), { type: 'action/secure', faction: 'red', slot: 2, then: STOP }, registry)
    expect(asked(r)[0]?.type).toBe('test/stop')
    const out = r.state
    expect(handOf(out, 'red')).toContain('Faithful-8')
    expect(securedBy(out, 'red')).toContain(THE_YOUNG_LIGHT)
    expect(at(out, PLOT_TO_KIDNAP)).toBe(CourtPile.discard())
    // Shuffled: the same cards, less the one drawn.
    const after = contentsOf(out.cards, CardLocation.discard())
    expect([...after].sort()).toEqual(pile.filter((id) => id !== 'Faithful-8').sort())
    expect(out.log).toContain('Plot to Kidnap: red drew the highest Faithful card in the action discard pile')
    expect(out.log).toContain('Plot to Kidnap: the action discard pile was shuffled')
  })

  it('When Secured: the shuffle changes the pile\'s order, and before rules version 31 left it as it was', () => {
    const pile = ['Construction-2', 'Mobilization-3', 'Administration-4', 'Aggression-5', 'Construction-6', 'Mobilization-6']
    const base = afterSetup()
    const discard = CardLocation.discard()
    const cards = moveAll(base.cards, contentsOf(base.cards, discard), CardLocation.deck())
    const state: GameState = { ...base, cards: moveAll(cards, [...pile, 'Faithful-8'].filter((id) => cards.at.has(id)), discard) }
    const before = contentsOf(state.cards, discard)
    expect(before.length).toBeGreaterThan(4)
    const orders = Array.from({ length: 12 }, (_, i) => {
      const out = kidnapSecured({ ...state, rng: rng(i + 1) }, 'red')
      const after = contentsOf(out.cards, discard)
      expect([...after].sort()).toEqual(before.filter((id) => id !== 'Faithful-8').sort())
      return after.join()
    })
    expect(new Set(orders).size).toBeGreaterThan(6)
    // The random state moves the same either way, so nothing after it differs but the pile.
    const old = kidnapSecured({ ...state, rulesVersion: 30 }, 'red')
    expect(contentsOf(old.cards, discard)).toEqual(before.filter((id) => id !== 'Faithful-8'))
    expect(old.rng).toEqual(kidnapSecured(state, 'red').rng)
  })
})
