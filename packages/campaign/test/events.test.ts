/**
 * Event cards, the event roll and the Blight Crises (campaign rulebook p4, p12-13 and p18).
 *
 * The unit tests set a position up directly: who holds an Event, what was led, what stands with
 * the Blight. The last block plays whole games and reads their logs, so that an event is shown to
 * resolve once, and only in a round that saw an Event card.
 */

import {
  CardLocation,
  CourtPile,
  Location,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  courtSlots,
  isSuitCard,
  move,
  moveAll,
  parseFigureId,
  replayGame,
  startGame,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CAMPAIGN_HOOKS,
  EVENT_CARDS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  eventCardCount,
  fatesForSeats,
  isEventCard,
} from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn, rolled } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/**
 * The fates at these tables: none with a Fate Crisis of its own (the Magnate's, the Caretaker's),
 * so the event's steps are the Blight's, the Court's and the dice's alone.
 */
const TABLE = { red: 'steward', yellow: 'founder', blue: 'advocate', white: 'partisan' } as const

const options = (players: number, seed: number) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), TABLE) })

/** A game with setup answered, standing at the first ask of chapter 1. */
function afterSetup(seed: number, players = 4): RuleResult {
  let r = startGame(options(players, seed), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

const handOf = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.cards, CardLocation.hand(f))

const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])

/** Every card the game tracks, wherever it is. */
function allCards(state: GameState): string[] {
  const piles = [
    CardLocation.deck(),
    CardLocation.discard(),
    ...state.factions.flatMap((f) => [
      CardLocation.hand(f),
      CardLocation.played(f),
      CardLocation.pending(f),
    ]),
  ]
  return piles.flatMap((p) => [...contentsOf(state.cards, p)])
}

/** `state` with `faction` holding exactly `cards`; whatever it held goes to the discard. */
function withHand(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let tracker = moveAll(state.cards, [...handOf(state, faction)], CardLocation.discard())
  for (const id of cards) tracker = move(tracker, id, CardLocation.hand(faction))
  return { ...state, cards: tracker }
}

/**
 * A four-player round in which red has led Construction-3 (three pips) and nobody has followed.
 * Red keeps one more card, so it has something to lead when the round is over. Other hands are
 * set by the caller.
 */
function ledRound(hands: Partial<Record<FactionId, readonly string[]>> = {}): GameState {
  let state = afterSetup(3).state
  state = withHand(state, 'red', ['Construction-3', 'Mobilization-2'])
  for (const [f, cards] of Object.entries(hands)) state = withHand(state, f as FactionId, cards!)
  state = { ...state, initiativeOrder: [...SEATS], current: 'red' }
  const led = advance(state, { type: 'turn/lead', faction: 'red', card: 'Construction-3', suit: 'Construction' }, registry)
  expect(led.state.lead?.pips).toBe(3)
  return led.state
}

const follow = (state: GameState, faction: FactionId): RuleResult =>
  advance(state, { type: 'turn/follow-main', faction }, registry)

const mirrorOf = (r: RuleResult): Action => {
  const found = asked(r).find((a) => a.type === 'campaign/mirror')
  if (found === undefined) throw new Error('no mirror offered')
  return found
}

/** The pips and suit the turn carries once a card is down, read off whichever step asks next. */
function carried(r: RuleResult): { pips: number; suit: string } {
  const step = asked(r).find((a) => typeof a['pips'] === 'number' && typeof a['suit'] === 'string')
  if (step === undefined) throw new Error('the turn did not carry on')
  return { pips: step['pips'] as number, suit: step['suit'] as string }
}

describe('the action deck', () => {
  it('every hook the campaign names is there to be called', () => {
    // An import cycle between the campaign's files once left a hook undefined, silently: the
    // game typechecked and dealt no Event cards.
    for (const [name, hook] of Object.entries(CAMPAIGN_HOOKS)) {
      expect(typeof hook, name).toBe('function')
    }
    expect(Object.keys(CAMPAIGN_HOOKS)).toContain('actionDeck')
  })

  it('holds two Event cards at two and three players and three at four', () => {
    expect([2, 3, 4].map(eventCardCount)).toEqual([2, 2, 3])

    for (const [players, suitCards] of [
      [2, 20],
      [3, 20],
      [4, 28],
    ] as const) {
      const { state } = afterSetup(7, players)
      const cards = allCards(state)
      const events = cards.filter(isEventCard)
      expect(events.sort()).toEqual(EVENT_CARDS.slice(0, eventCardCount(players)))
      expect(cards.filter(isSuitCard)).toHaveLength(suitCards)
      expect(new Set(cards).size).toBe(cards.length)
      for (const f of state.factions) expect(handOf(state, f)).toHaveLength(6)
    }
  })

  it('deals Event cards into hands like any other card', () => {
    let dealt = 0
    for (let seed = 1; seed <= 20; seed++) {
      const { state } = afterSetup(seed)
      dealt += state.factions.flatMap((f) => handOf(state, f)).filter(isEventCard).length
    }
    // 24 of 31 cards are dealt, so about 2.3 of the 3 Events a game.
    expect(dealt).toBeGreaterThan(30)
    expect(dealt).toBeLessThan(60)
  })

  it('a base game under the same registry has no Event cards', () => {
    const r = startGame({ board: 'Board4MixUp1', factions: [...SEATS], seed: 7 }, registry)
    expect(allCards(r.state).filter((id) => !isSuitCard(id))).toEqual([])
  })
})

describe('an Event card in hand', () => {
  it('cannot be led', () => {
    const state = withHand(afterSetup(3).state, 'red', ['Event-1', 'Aggression-4'])
    const lead = advance(state, { type: 'turn/lead-main', faction: 'red' }, registry)
    const cards = asked(lead)
      .filter((a) => a.type === 'turn/lead')
      .map((a) => a['card'])
    expect(cards).toEqual(['Aggression-4'])
  })

  it('a leader holding nothing else must pass the initiative', () => {
    let state = withHand(afterSetup(3).state, 'red', ['Event-1'])
    state = { ...state, initiativeOrder: [...SEATS], current: 'red' }
    const lead = advance(state, { type: 'turn/lead-main', faction: 'red' }, registry)
    expect(lead.state.log).toContain('red passed')
    expect(lead.state.log).toContain('initiative passes to yellow')
    expect(lead.continue.kind === 'ask' && lead.continue.faction).toBe('yellow')
    // The card stays in hand for a later round.
    expect(handOf(lead.state, 'red')).toEqual(['Event-1'])
  })

  it('cannot surpass, copy, pivot or be discarded to seize', () => {
    const state = ledRound({ yellow: ['Event-1', 'Aggression-4'] })
    const options = asked(follow(state, 'yellow'))
    const named = (type: string) => options.filter((a) => a.type === type).map((a) => a['card'])
    expect(named('turn/surpass')).toEqual([])
    expect(named('turn/copy')).toEqual(['Aggression-4'])
    expect(named('turn/pivot')).toEqual(['Aggression-4'])
    expect(named('campaign/mirror')).toEqual(['Event-1'])

    // Copy with the suit card: the seize that follows may not spend the Event.
    const copied = advance(state, options.find((a) => a.type === 'turn/copy')!, registry)
    expect(asked(copied).filter((a) => a.type === 'turn/seize')).toEqual([])
    expect(handOf(copied.state, 'yellow')).toEqual(['Event-1'])
  })

  it('a follower holding only an Event is still asked, and may play it', () => {
    const state = ledRound({ yellow: ['Event-1'] })
    const options = asked(follow(state, 'yellow'))
    expect(options.map((a) => a.type)).toEqual(['campaign/mirror'])
  })
})

describe('playing an Event', () => {
  it('gives the lead card\'s actions, in the lead suit', () => {
    const state = ledRound({ yellow: ['Event-1', 'Aggression-4'] })
    const offered = follow(state, 'yellow')
    expect(mirrorOf(offered)['label']).toBe('Mirror the lead with an Event (3 pips)')

    const played = advance(offered.state, mirrorOf(offered), registry)
    expect(carried(played)).toEqual({ pips: 3, suit: 'Construction' })
    expect(contentsOf(played.state.cards, CardLocation.played('yellow'))).toEqual(['Event-1'])
    expect(played.state.roundPlays.at(-1)).toEqual({ faction: 'yellow', cardId: 'Event-1', kind: 'mirror' })
    expect(played.state.log.at(-1)).toBe('yellow played an Event, mirroring Construction-3 (3 pips)')

    // The seize on offer spends the suit card, never the Event.
    expect(asked(played).filter((a) => a.type === 'turn/seize').map((a) => a['card'])).toEqual(['Aggression-4'])
  })

  it('gives no actions once a rival has played one this round, and still a Prelude', () => {
    const state = ledRound({ yellow: ['Event-1'], blue: ['Event-2'] })
    const first = follow(state, 'yellow')
    const afterFirst = advance(first.state, mirrorOf(first), registry)
    expect(carried(afterFirst).pips).toBe(3)

    const second = follow(afterFirst.state, 'blue')
    expect(mirrorOf(second)['label']).toBe('Play an Event for no actions')
    const afterSecond = advance(second.state, mirrorOf(second), registry)
    expect(afterSecond.state.log.at(-1)).toBe(
      'blue played an Event for no actions: a rival played one earlier this round',
    )
    // The turn goes on to its Prelude with nothing to spend.
    expect(carried(afterSecond)).toEqual({ pips: 0, suit: 'Construction' })
  })

  it('does not take the initiative', () => {
    const state = ledRound({ yellow: ['Event-1'] })
    const offered = follow(state, 'yellow')
    const played = advance(offered.state, mirrorOf(offered), registry)
    const ended = advance(played.state, { type: 'round/end' }, registry)
    expect(ended.state.initiativeOrder[0]).toBe('red')
  })

  it('refuses a card the player does not hold', () => {
    const state = ledRound({ yellow: ['Aggression-4'] })
    expect(() =>
      advance(state, { type: 'campaign/mirror', faction: 'yellow', card: 'Event-1' }, registry),
    ).toThrow(/does not hold/)
  })
})

describe('the two-player mulligan', () => {
  it('keeps Event cards and draws only as many cards as were discarded', () => {
    // The seat without the initiative is asked. Give it two Events among its six.
    const start = afterSetup(5, 2)
    expect(asked(start).map((a) => a.type)).toEqual(['turn/mulligan', 'turn/keep-hand'])
    const faction = (start.continue as { faction: FactionId }).faction
    const suitCards = handOf(start.state, faction).filter(isSuitCard).slice(0, 4)
    const state = withHand(start.state, faction, [...suitCards, 'Event-1', 'Event-2'])

    const after = advance(state, { type: 'turn/mulligan', faction }, registry)
    const hand = handOf(after.state, faction)
    expect(hand).toHaveLength(6)
    expect(hand.filter(isEventCard).sort()).toEqual(['Event-1', 'Event-2'])
    expect(after.state.log.at(-1)).toBe(`${faction} kept 2 Event cards and drew 4 new cards`)
    expect(new Set(allCards(after.state)).size).toBe(22)
  })

  it('is the base mulligan for a hand with no Event', () => {
    const start = afterSetup(5, 2)
    const faction = (start.continue as { faction: FactionId }).faction
    const suitCards = allCards(start.state).filter(isSuitCard).slice(0, 6)
    const state = withHand(start.state, faction, suitCards)
    const after = advance(state, { type: 'turn/mulligan', faction }, registry)
    expect(after.state.log.at(-1)).toBe(`${faction} took a new hand of 6`)
  })
})

describe('the end of a round with an Event in it', () => {
  function roundWith(events: number): GameState {
    const hands: Partial<Record<FactionId, readonly string[]>> = { yellow: ['Event-1'] }
    if (events > 1) hands.blue = ['Event-2']
    let state = ledRound(hands)
    for (const f of ['yellow', 'blue'].slice(0, events) as FactionId[]) {
      const offered = follow(state, f)
      state = advance(offered.state, mirrorOf(offered), registry).state
    }
    return state
  }

  const rolls = (state: GameState): string[] => state.log.filter((l) => l.includes('rolled the event dice'))

  it('the player with the initiative may call a Summit, and then rolls the event dice, once', () => {
    for (const events of [1, 2]) {
      const before = roundWith(events)
      // "The player with initiative may call the Summit. Then, they roll" (p13).
      const offer = advance(before, { type: 'round/end' }, registry)
      expect(offer.continue.kind === 'ask' && offer.continue.faction).toBe('red')
      expect(offer.continue.kind === 'ask' && offer.continue.actions.map((a) => a['label'])).toEqual([
        'Call a Summit',
        'No Summit',
      ])
      expect(rolls(offer.state)).toEqual([])

      const ended = noSummit(offer, registry)
      expect(rolls(ended.state)).toHaveLength(1)
      expect(rolls(ended.state)[0]).toMatch(/^red rolled the event dice: (Crises|Edicts) \(cluster [1-6], (Arrow|Crescent|Hex)\)$/)

      const rolled = campaignState(ended.state).lastEvent
      expect(rolled?.roller).toBe('red')
      expect(rolled?.chapter).toBe(before.chapter)
      // The round has ended as the base rules end it: the played cards are gone.
      for (const f of SEATS) expect(contentsOf(ended.state.cards, CardLocation.played(f))).toEqual([])
    }
  })

  it('a seize is settled first, and the new holder rolls', () => {
    const before = { ...roundWith(1), seized: 'blue' as FactionId }
    const offer = advance(before, { type: 'round/end' }, registry)
    // The Summit is the new holder's to call, too.
    expect(offer.continue.kind === 'ask' && offer.continue.faction).toBe('blue')
    const ended = noSummit(offer, registry)
    expect(rolls(ended.state)[0]).toMatch(/^blue rolled/)
  })

  it('no dice are rolled for a round without one', () => {
    const state = ledRound({ yellow: ['Aggression-4'] })
    const ended = advance(state, { type: 'round/end' }, registry)
    expect(rolls(ended.state)).toEqual([])
    expect(campaignState(ended.state).lastEvent).toBeUndefined()
  })

  it('rolls Crises and Edicts about as often as each other, over every cluster and symbol', () => {
    const seen = { crises: 0, edicts: 0 }
    const clusters = new Set<number>()
    const symbols = new Set<string>()
    let state = roundWith(1)
    for (let i = 0; i < 200; i++) {
      const rolled = advance(state, { type: 'campaign/event-roll', faction: 'red', then: { type: 'turn/lead-main', faction: 'red' } }, registry)
      const event = campaignState(rolled.state).lastEvent!
      seen[event.outcome] += 1
      clusters.add(event.cluster)
      symbols.add(event.symbol)
      state = { ...state, rng: rolled.state.rng }
    }
    expect(seen.crises).toBeGreaterThan(70)
    expect(seen.edicts).toBeGreaterThan(70)
    expect([...clusters].sort()).toEqual([1, 2, 3, 4, 5, 6])
    expect([...symbols].sort()).toEqual(['Arrow', 'Crescent', 'Hex'])
  })
})

// --- Blight Crises ---------------------------------------------------------------------------

/**
 * The same position with no Vox card in the Court's row, so that resolving the Crises is the
 * Blight's alone. The Court Crises have their own tests (`court.test.ts`).
 */
function quietCourt(state: GameState): GameState {
  let courtCards = state.courtCards
  for (const n of courtSlots(state.factions.length)) {
    const card = contentsOf(courtCards, CourtPile.slot(n))[0]
    if (card !== undefined && courtCard(card).kind === 'vox') courtCards = move(courtCards, card, 'court:box')
  }
  return { ...state, courtCards }
}

const THEN: Action = { type: 'turn/lead-main', faction: 'red' }

const piecesAt = (state: GameState, color: string, s: SystemId, piece?: string): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })

interface Scene {
  readonly blight: 'fresh' | 'damaged'
  readonly imperial?: { fresh: number; damaged?: number }
  readonly ships?: Partial<Record<FactionId, { fresh: number; damaged?: number }>>
}

/**
 * One system holding exactly what the scene says, and no Blight anywhere else on the map, so the
 * crisis under test is the only one.
 */
function scene(spec: Scene): { state: GameState; system: SystemId } {
  const base = quietCourt(afterSetup(5).state)
  const system = base.board.systems.find((s) => piecesAt(base, 'blights', s).length > 0)!
  let figures = base.figures
  let damaged = [...base.damaged]

  // Clear the map of Blight but for this one, and clear this system of everything else.
  for (const s of base.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) {
      const f = parseFigureId(id)
      const keep = s === system && f.color === 'blights'
      if (s === system ? !keep : f.color === 'blights') {
        figures = move(figures, id, Location.reserve(f.color))
        damaged = damaged.filter((d) => d !== id)
      }
    }
  }
  const blight = piecesAt({ ...base, figures }, 'blights', system)[0]!
  damaged = damaged.filter((d) => d !== blight)
  if (spec.blight === 'damaged') damaged.push(blight)

  const bring = (color: ColorId, n: { fresh: number; damaged?: number }): void => {
    const reserve = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship')
    const total = n.fresh + (n.damaged ?? 0)
    const brought = reserve.slice(0, total)
    for (const id of brought) figures = move(figures, id, Location.system(system))
    // The damaged ships are the ones that sort first: a rule that took ships in their own order,
    // and not fresh ones first, would hit them first.
    damaged.push(...[...brought].sort().slice(0, n.damaged ?? 0))
  }
  if (spec.imperial !== undefined) bring('empire', spec.imperial)
  for (const [f, n] of Object.entries(spec.ships ?? {})) bring(f as FactionId, n!)

  return { state: { ...base, figures, damaged }, system }
}

function afterCrises(spec: Scene) {
  const { state, system } = scene(spec)
  const after = readOn(advance(rolled(state), { type: 'campaign/crises', then: THEN }, registry), registry).state
  const count = (color: string) => {
    const here = piecesAt(after, color, system, 'Ship')
    return {
      fresh: here.filter((id) => !after.damaged.includes(id)).length,
      damaged: here.filter((id) => after.damaged.includes(id)).length,
    }
  }
  return { before: state, after, system, count }
}

describe('a Blight Crisis', () => {
  it('a fresh Blight deals three hits: the Imperial ship twice, then one to every player there', () => {
    // The rulebook's own example (p18).
    const { after, system, count } = afterCrises({
      blight: 'fresh',
      imperial: { fresh: 1 },
      ships: { red: { fresh: 2 }, blue: { fresh: 1 } },
    })
    expect(count('empire')).toEqual({ fresh: 0, damaged: 0 })
    expect(count('red')).toEqual({ fresh: 1, damaged: 1 })
    expect(count('blue')).toEqual({ fresh: 0, damaged: 1 })
    expect(after.log.at(-1)).toBe(
      `Blight crisis in ${system}: destroyed 1 Imperial ship, damaged 1 red ship, damaged 1 blue ship`,
    )
  })

  it('a damaged Blight deals one', () => {
    const { count } = afterCrises({
      blight: 'damaged',
      imperial: { fresh: 2 },
      ships: { red: { fresh: 1 } },
    })
    expect(count('empire')).toEqual({ fresh: 1, damaged: 1 })
    expect(count('red')).toEqual({ fresh: 1, damaged: 0 })
  })

  it('a fresh ship takes the hit before a damaged one', () => {
    const { count } = afterCrises({ blight: 'damaged', imperial: { fresh: 1, damaged: 1 } })
    // One hit: the fresh ship is damaged. The damaged ship beside it is not destroyed.
    expect(count('empire')).toEqual({ fresh: 0, damaged: 2 })
  })

  it('every fresh ship is damaged before any is destroyed', () => {
    const { count } = afterCrises({ blight: 'fresh', imperial: { fresh: 2 }, ships: { red: { fresh: 1 } } })
    // Three hits on two fresh Imperial ships: both damaged, then one destroyed. None left for red.
    expect(count('empire')).toEqual({ fresh: 0, damaged: 1 })
    expect(count('red')).toEqual({ fresh: 1, damaged: 0 })
  })

  it('a damaged Imperial ship soaks one hit, and the rest go through', () => {
    const { after, count } = afterCrises({
      blight: 'fresh',
      imperial: { fresh: 0, damaged: 1 },
      ships: { red: { fresh: 1, damaged: 1 }, yellow: { fresh: 3 } },
    })
    expect(count('empire')).toEqual({ fresh: 0, damaged: 0 })
    // Two hits each: red's fresh ship is damaged first and then one of its two damaged ships goes.
    expect(count('red')).toEqual({ fresh: 0, damaged: 1 })
    expect(count('yellow')).toEqual({ fresh: 1, damaged: 2 })

    // A destroyed ship is whole again in its reserve: nothing off the map is marked damaged.
    for (const id of after.damaged) expect(after.figures.at.get(id)).toMatch(/^system:/)
  })

  it('with no Imperial ships, every player there takes all three', () => {
    const { before, after, system, count } = afterCrises({
      blight: 'fresh',
      ships: { red: { fresh: 1 }, white: { fresh: 4 } },
    })
    expect(count('red')).toEqual({ fresh: 0, damaged: 0 })
    expect(count('white')).toEqual({ fresh: 1, damaged: 3 })

    // A destroyed ship goes home. Nobody takes it as a trophy.
    const lost = piecesAt(before, 'red', system, 'Ship')[0]!
    expect(contentsOf(after.figures, Location.reserve('red'))).toContain(lost)
    expect(after.damaged).not.toContain(lost)
    for (const f of SEATS) expect(contentsOf(after.figures, Location.trophies(f))).toEqual([])
  })

  it('does not touch buildings, the Blight itself, or a system with no Blight', () => {
    const base = quietCourt(afterSetup(5).state)
    const after = readOn(advance(rolled(base), { type: 'campaign/crises', then: THEN }, registry), registry).state
    const buildings = (state: GameState) =>
      state.board.systems.flatMap((s) =>
        contentsOf(state.figures, Location.system(s)).filter((id) =>
          ['City', 'Starport', 'Blight'].includes(parseFigureId(id).piece),
        ),
      )
    expect(buildings(after)).toEqual(buildings(base))

    // Straight after setup no ship shares a system with the Blight, and the log says so.
    expect(after.figures).toEqual(base.figures)
    expect(after.log.at(-1)).toBe('Blight crises: no ships stood with the Blight')
  })

  it('hands on to whatever the round was about to do', () => {
    const { state } = scene({ blight: 'fresh' })
    const after = readOn(advance(rolled(state), { type: 'campaign/crises', then: THEN }, registry), registry)
    expect(after.continue.kind === 'ask' && after.continue.faction).toBe('red')
  })
})

// --- whole games -----------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games with Event cards in them', () => {
  it('an event resolves once in each round that saw an Event, and in no other', () => {
    let rolled = 0
    const outcomes = new Set<string>()
    let crisisHits = 0
    let noActions = 0

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 12; seed++) {
        const o = options(players, seed)
        let r = afterSetup(seed, players)
        const deckSize = allCards(r.state).length
        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end, not this slice's
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          // Lean on the Event cards: play one whenever it is offered.
          const chosen =
            ask.actions.find((a) => a.type === 'campaign/mirror') ?? pool[(seed * 7 + i * 13) % pool.length]!
          r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)

          const cards = allCards(r.state)
          expect(cards).toHaveLength(deckSize)
          expect(new Set(cards).size).toBe(deckSize)
        }

        // Read the log: an event is owed from the first Event played until the dice are rolled,
        // and nothing may be led while one is owed. A round in which the Council was secured, or
        // ransacked, which is a secure too, owes the Council's decision instead, and that takes
        // the Event's place, unless Council Intrigue flips the Council back to In Session first.
        let owed = false
        let council = false
        let decided = false
        for (const line of r.state.log) {
          if (line.includes('played an Event')) owed = true
          if (line.includes('for no actions')) noActions += 1
          if (/ (secured|ransacked) the Imperial Council$/.test(line)) council = true
          if (line.startsWith('Council Intrigue: the Imperial Council is in session')) council = false
          if (line.startsWith('The Imperial Council has decided for')) {
            expect(council).toBe(true)
            council = false
            owed = false
            decided = true
          }
          if (line.includes('rolled the event dice')) {
            // By the initiative holder for an Event, or by the Council's securer choosing Crises.
            expect(owed || decided).toBe(true)
            owed = false
            rolled += 1
            outcomes.add(/dice: (\w+)/.exec(line)![1]!)
          }
          if (/ led with /.test(line) || /^Chapter \d/.test(line)) {
            expect(owed).toBe(false)
            expect(council).toBe(false)
            decided = false
          }
          if (line.startsWith('Blight crisis in')) crisisHits += 1
        }
        if (r.continue.kind === 'gameOver') expect(owed || council).toBe(false)

        // The save replays to the same game.
        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
      }
    }

    expect(rolled).toBeGreaterThan(40)
    expect([...outcomes].sort()).toEqual(['Crises', 'Edicts'])
    expect(crisisHits).toBeGreaterThan(5)
    expect(noActions).toBeGreaterThan(0)
  })
})
