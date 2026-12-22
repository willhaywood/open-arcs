/**
 * The Believer (Fate 8, Act I): its setup, the Faithful stack, Spreading the Faith's Teach, the
 * two laws that let a Faithful card be played, Spread the Good Word and Faithful Disciples.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  FAITHFUL_DISCIPLES,
  Location,
  SPREADING_THE_FAITH,
  StartChapter,
  advance,
  altsFor,
  applyExternal,
  attachedTo,
  contentsOf,
  courtCard,
  drawCourtCard,
  gain,
  hasGuild,
  locationOf,
  metric,
  move,
  parseFigureId,
  replayGame,
  rivalHoldings,
  slotsOf,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, Lead, RoundPlay, RuleResult, Suit } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ACTION_SCRAP,
  BELIEVER_OBJECTIVE,
  FATE,
  FATES,
  FAITHFUL_IDS,
  campaignOptions,
  campaignRegistry,
  citySuits,
  faithfulInPlay,
  faithfulStack,
  objectiveOf,
  resolutionOf,
  scrapped,
  teachSlots,
  withCampaignState,
  campaignState,
  fatesForSeats,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { FOR_AN_EMPTY_STACK, disciplesOnDeclare } from '../src/believer.js'
import { advanceForWins } from '../src/fates.js'
import { CAMPAIGN_HOOKS } from '../src/laws.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { actOneOver, atActTwo } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const STOP: Action = { type: 'test/stop' }

function afterSetup(seed: number, players = 3, fates: Partial<Record<FactionId, FateId>> = {}): RuleResult {
  let r = startGame(campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A three-player game after setup, with hands dealt. Yellow is the Believer. */
const set = (seed = 5): GameState => afterSetup(seed, 3, { yellow: 'believer' }).state

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)

const handOf = (state: GameState, f: FactionId): readonly string[] => contentsOf(state.cards, CardLocation.hand(f))
const optionsOf = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])

/** `faction`'s hand made exactly `cards`, the rest back to the deck. A Faithful card is drawn from the stack. */
function withHand(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let next: GameState = state
  for (const id of handOf(state, faction)) next = { ...next, cards: move(next.cards, id, CardLocation.deck()) }
  for (const id of cards) {
    next = FAITHFUL_IDS.includes(id)
      ? { ...next, ...drawCourtCard(next, id, faction) }
      : { ...next, cards: move(next.cards, id, CardLocation.hand(faction)) }
  }
  return next
}

/** A Guild card whose suit matches one of yellow's city planets, set in court slot 1. */
function withTarget(state: GameState): { state: GameState; host: string } {
  const suits = citySuits(state, 'yellow')
  const host = [...state.courtCards.at.keys()].find((id) => {
    const card = courtCard(id)
    const at = locationOf(state.courtCards, id)!
    return card.kind === 'guild' && card.suit !== undefined && suits.includes(card.suit) && !at.startsWith('court:secured')
  })!
  let courtCards = state.courtCards
  for (const id of contentsOf(courtCards, CourtPile.slot(1))) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = move(courtCards, host, CourtPile.slot(1))
  return { state: { ...state, courtCards }, host }
}

/** The action discard pile made exactly `cards`, the first at the bottom. */
function withDiscard(state: GameState, cards: readonly string[]): GameState {
  let next = state.cards
  for (const id of contentsOf(next, CardLocation.discard())) next = move(next, id, CardLocation.deck())
  for (const id of cards) next = move(next, id, CardLocation.discard())
  return { ...state, cards: next }
}

const Teach = (slot: number): Action => ({ type: 'campaign/teach', faction: 'yellow', slot, then: STOP })

describe("the Believer's setup", () => {
  it('the Believer is the eighth fate built, and it is Fate Set 8', () => {
    expect(FATES).toContain('believer')
    expect(FATE.believer).toMatchObject({ name: 'Believer', objective: 'Spread the Good Word', set: 8 })
    expect(FATE.believer.cards).toEqual([FAITHFUL_DISCIPLES])
    expect(FATE.believer.abilities).toEqual([{ id: SPREADING_THE_FAITH, name: 'Spreading the Faith' }])
    expect(FATE.believer.laws?.map((l) => l.name)).toEqual(['Faithful Cards', 'Pluralistic Faith'])
  })

  it('gains Faithful Disciples and stacks the 9 Faithful cards, the 9 on top', () => {
    const state = set()
    expect(hasGuild(state, 'yellow', FAITHFUL_DISCIPLES)).toBe(true)
    expect(faithfulStack(state)).toEqual(FAITHFUL_IDS)
    expect(faithfulStack(state)[0]).toBe('Faithful-9')
    expect(faithfulStack(state).at(-1)).toBe('Faithful-1')
    expect(faithfulInPlay(state)).toEqual([])
    expect(state.log).toContain('The Faithful Cards and Pluralistic Faith laws are in force')
  })

  it('the objective marker starts at 10, 9 or 8 for two, three or four players', () => {
    expect(BELIEVER_OBJECTIVE).toEqual({ 2: 10, 3: 9, 4: 8 })
    for (const players of [2, 3, 4]) {
      expect(objectiveOf(afterSetup(5, players, { yellow: 'believer' }).state, 'yellow')).toBe(BELIEVER_OBJECTIVE[players])
    }
  })

  it('without a Believer there is no stack and no Faithful card anywhere', () => {
    const state = afterSetup(5, 3, { yellow: 'partisan' }).state
    expect(faithfulStack(state)).toEqual([])
    expect(FAITHFUL_IDS.some((id) => state.cards.at.has(id) || state.courtCards.at.has(id))).toBe(false)
  })
})

describe("Spreading the Faith: Teach", () => {
  it('is offered in place of an Influence while the stack has a card and the Court a target', () => {
    const { state } = withTarget(set())
    expect(teachSlots(state, 'yellow')).toContain(1)
    expect(altsFor(state, 'yellow', 'Influence').map((a) => a.id)).toContain('teach')
    expect(altsFor(state, 'blue', 'Influence').map((a) => a.id)).not.toContain('teach')
    // An empty stack has nothing to teach.
    const empty = { ...state, courtCards: FAITHFUL_IDS.reduce((t, id) => move(t, id, CourtPile.drawn()), state.courtCards) }
    expect(altsFor(empty, 'yellow', 'Influence').map((a) => a.id)).not.toContain('teach')
  })

  it('a Guild card of a suit with none of the Believer\'s cities, or with a card attached, is no target', () => {
    const { state } = withTarget(set())
    // Yellow's cities gone: no suit matches.
    let figures = state.figures
    for (const s of state.board.systems) {
      for (const id of contentsOf(figures, Location.system(s))) {
        const f = parseFigureId(id)
        if (f.color === 'yellow' && f.piece === 'City') figures = move(figures, id, Location.reserve('yellow'))
      }
    }
    expect(teachSlots({ ...state, figures }, 'yellow')).toEqual([])
    // A card already attached.
    const taught = run(state, Teach(1)).state
    expect(teachSlots(taught, 'yellow')).not.toContain(1)
  })

  it('attaches the top Faithful card, then scraps the bottom action card of the discard that is not an Event', () => {
    const { state, host } = withTarget(set())
    const before = withDiscard(state, ['Event-1', 'Construction-3', 'Aggression-5'])
    const asked = run(before, { type: 'action/guild-alt', faction: 'yellow', alt: 'teach', then: STOP })
    expect(optionsOf(asked).map((a) => a['label'])).toContain(`Attach Faithful 9 to ${courtCard(host).name}`)
    expect(optionsOf(asked).at(-1)?.['label']).toBe('Cancel')
    const r = run(asked.state, optionsOf(asked).find((a) => a['slot'] === 1)!)
    expect(attachedTo(r.state, 1)).toBe('Faithful-9')
    expect(faithfulStack(r.state)[0]).toBe('Faithful-8')
    expect(scrapped(r.state)).toEqual(['Construction-3'])
    expect(contentsOf(r.state.cards, CardLocation.discard())).toEqual(['Event-1', 'Aggression-5'])
    expect(r.state.log).toContain(`yellow taught Faithful 9, attaching it to ${courtCard(host).name}`)
    expect(r.state.log).toContain('Construction-3 was scrapped from the bottom of the action discard pile')
  })

  it('with only Event cards in the discard, nothing is scrapped', () => {
    const { state } = withTarget(set())
    const r = run(withDiscard(state, ['Event-1']), Teach(1))
    expect(attachedTo(r.state, 1)).toBe('Faithful-9')
    expect(scrapped(r.state)).toEqual([])
    expect(r.state.log).toContain('The action discard pile had no card to scrap')
  })

  it('securing the card draws the attached Faithful card into the hand', () => {
    const { state, host } = withTarget(set())
    let taught = run(state, Teach(1)).state
    // Blue's agents on the card, and nobody else's.
    let figures = taught.figures
    for (const id of contentsOf(figures, Location.court(1))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
    const agents = contentsOf(figures, Location.reserve('blue')).filter((id) => parseFigureId(id).piece === 'Agent')
    for (const id of agents.slice(0, 2)) figures = move(figures, id, Location.court(1))
    taught = { ...taught, figures, current: 'blue' }
    const r = run(taught, { type: 'action/secure', faction: 'blue', slot: 1, then: STOP })
    expect(handOf(r.state, 'blue')).toContain('Faithful-9')
    expect(hasGuild(r.state, 'blue', host)).toBe(true)
    expect(locationOf(r.state.courtCards, 'Faithful-9')).toBe(CourtPile.drawn())
    expect(faithfulInPlay(r.state)).toEqual(['Faithful-9'])
  })
})

describe('the action deck', () => {
  it('a Faithful card drawn from the Court is shuffled in at the next chapter, and a scrapped card is not', () => {
    const { state } = withTarget(set())
    const scrappedOne = run(withDiscard(state, ['Construction-3']), Teach(1)).state
    const held = withHand(scrappedOne, 'yellow', [...handOf(scrappedOne, 'yellow'), 'Faithful-4'])
    const r = advance(held, StartChapter(), registry)
    expect(locationOf(r.state.cards, 'Construction-3')).toBe(ACTION_SCRAP)
    const at = locationOf(r.state.cards, 'Faithful-4')!
    expect([CardLocation.discard(), ...SEATS.slice(0, 3).map((f) => CardLocation.hand(f))]).toContain(at)
    expect(CAMPAIGN_HOOKS.actionDeck?.(r.state)).toContain('Faithful-4')
    expect(CAMPAIGN_HOOKS.actionDeck?.(r.state)).not.toContain('Construction-3')
  })

  it('a Faithful card played this chapter goes back with the rest, and the next chapter deals again', () => {
    const state = set()
    const led = run(leadingWith(state, 'Faithful-4'), { type: 'turn/lead', faction: 'yellow', card: 'Faithful-4', suit: 'Zeal' }).state
    expect(contentsOf(led.cards, CardLocation.played('yellow'))).toContain('Faithful-4')
    const r = advance(led, StartChapter(), registry)
    expect(contentsOf(r.state.cards, CardLocation.played('yellow'))).toEqual([])
    expect([CardLocation.discard(), ...SEATS.slice(0, 3).map((f) => CardLocation.hand(f))]).toContain(
      locationOf(r.state.cards, 'Faithful-4'),
    )
    // Every card of the deck is dealt or in the discard, once.
    const dealt = [CardLocation.discard(), ...SEATS.slice(0, 3).map((f) => CardLocation.hand(f))].flatMap((l) =>
      contentsOf(r.state.cards, l),
    )
    expect(dealt.slice().sort()).toEqual([...CAMPAIGN_HOOKS.actionDeck!(r.state)!].sort())
  })
})

/** Yellow holds the initiative and `card`, drawn from the stack, and is about to lead. */
function leadingWith(state: GameState, card: string): GameState {
  return {
    ...withHand(state, 'yellow', [...handOf(state, 'yellow'), card]),
    initiativeOrder: ['yellow', ...state.factions.filter((f) => f !== 'yellow')],
    current: 'yellow',
    lead: undefined,
    roundPlays: [],
    seized: undefined,
  }
}

describe('the Faithful Cards and Pluralistic Faith laws', () => {
  const leading = (state: GameState, faction: FactionId): GameState => ({
    ...state,
    initiativeOrder: [faction, ...state.factions.filter((f) => f !== faction)],
    current: faction,
    lead: undefined,
    roundPlays: [],
    seized: undefined,
  })
  const led = (faction: FactionId, cardId: string, suit: Suit, strength: number, pips: number): Lead => ({
    faction,
    cardId,
    suit,
    strength,
    pips,
    zeroed: false,
  })

  it('a Faithful card is led on its Zeal side or its Wisdom side', () => {
    const state = leading(withHand(set(), 'yellow', ['Faithful-5', 'Construction-3']), 'yellow')
    const r = run(state, { type: 'turn/lead-main', faction: 'yellow' })
    const leads = optionsOf(r).filter((a) => a.type === 'turn/lead' && a['card'] === 'Faithful-5')
    expect(leads.map((a) => a['suit'])).toEqual(['Zeal', 'Wisdom'])
    expect(leads.map((a) => a['label'])).toEqual(['Lead Faithful-5 as Zeal', 'Lead Faithful-5 as Wisdom'])
  })

  it('a Faithful card led may declare any ambition, as a 7 may', () => {
    const state = leading(withHand(set(), 'yellow', ['Faithful-2']), 'yellow')
    const r = run(state, { type: 'turn/lead', faction: 'yellow', card: 'Faithful-2', suit: 'Wisdom' })
    const declares = optionsOf(r).filter((a) => a.type !== 'ambition/skip-declare' && String(a['label']).startsWith('Declare'))
    expect(declares.map((a) => a['ambition'])).toEqual(['Tycoon', 'Tyrant', 'Warlord', 'Keeper', 'Empath'])
    expect(CAMPAIGN_HOOKS.declaresAny?.(state, 'Faithful-2')).toBe(true)
    expect(CAMPAIGN_HOOKS.declaresAny?.(state, 'Construction-2')).toBe(false)
  })

  it('it still may once the Believer has taken another fate, from rules version 31', () => {
    const led = leading(withHand(set(), 'yellow', ['Faithful-2']), 'yellow')
    const changed = withCampaignState(led, { fates: { ...campaignState(led).fates, yellow: 'pirate' } })
    const state: GameState = { ...changed, rulesVersion: 31 }
    const declared = (from: GameState): unknown[] =>
      optionsOf(run(from, { type: 'turn/lead', faction: 'yellow', card: 'Faithful-2', suit: 'Wisdom' }))
        .filter((a) => a.type !== 'ambition/skip-declare' && String(a['label']).startsWith('Declare'))
        .map((a) => a['ambition'])
    expect(declared(state)).toEqual(['Tycoon', 'Tyrant', 'Warlord', 'Keeper', 'Empath'])
    expect(CAMPAIGN_HOOKS.declaresAny?.(state, 'Construction-2')).toBe(false)
    // A game begun before keeps what it was played under: a 2 declares by its number.
    expect(declared({ ...state, rulesVersion: 30 })).toEqual(['Tycoon'])
  })

  it('only a Faithful card on the same side surpasses a Faithful card, and either side may pivot', () => {
    const base = set()
    const following = (hand: string[], lead: Lead): GameState => ({
      ...withHand(base, 'yellow', hand),
      initiativeOrder: ['red', 'yellow', 'blue'],
      current: 'yellow',
      lead,
      roundPlays: [{ faction: 'red', cardId: lead.cardId, kind: 'lead' }],
      seized: undefined,
    })
    const plays = (s: GameState): string[] =>
      optionsOf(run(s, { type: 'turn/follow-main', faction: 'yellow' })).map((a) => String(a['label']))

    // A Zeal lead: a higher Faithful card surpasses as Zeal, and pivots as Wisdom.
    const zeal = following(['Faithful-6', 'Aggression-6'], led('red', 'Faithful-3', 'Zeal', 3, 3))
    const onZeal = plays(zeal)
    expect(onZeal).toContain('Surpass with Faithful-6')
    expect(onZeal).toContain('Pivot with Faithful-6 as Wisdom')
    expect(onZeal).not.toContain('Pivot with Faithful-6 as Zeal')
    expect(onZeal).not.toContain('Surpass with Aggression-6')
    expect(onZeal).toContain('Pivot with Aggression-6')

    // A deck suit's lead: a Faithful card cannot surpass it, and pivots on either side.
    const admin = following(['Faithful-6'], led('red', 'Administration-3', 'Administration', 3, 3))
    const onAdmin = plays(admin)
    expect(onAdmin).not.toContain('Surpass with Faithful-6')
    expect(onAdmin).toEqual(expect.arrayContaining(['Pivot with Faithful-6 as Zeal', 'Pivot with Faithful-6 as Wisdom']))
  })

  it('surpassing with a Faithful 7 does not seize the initiative', () => {
    const state: GameState = {
      ...withHand(set(), 'yellow', ['Faithful-7']),
      initiativeOrder: ['red', 'yellow', 'blue'],
      current: 'yellow',
      lead: led('red', 'Faithful-3', 'Zeal', 3, 3),
      roundPlays: [{ faction: 'red', cardId: 'Faithful-3', kind: 'lead' }],
      seized: undefined,
    }
    const r = run(state, { type: 'turn/surpass', faction: 'yellow', card: 'Faithful-7' })
    expect(r.state.seized).toBeUndefined()
    expect(r.state.log).not.toContain('yellow seized the initiative (surpassed with a 7)')
  })
})

describe("the Believer's Resolution card", () => {
  it('adds the Faithful cards left in the stack to the Court deck, completed or failed', () => {
    const base = set()
    const endAct = (state: GameState, left: number): GameState =>
      advance(
        withCampaignState(
          { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
          { objectives: { ...campaignState(state).objectives, yellow: left } },
        ),
        { type: 'ambition/check-win' },
        registry,
      ).state
    expect(resolutionOf(endAct(base, 0), 'yellow')!.steps).toEqual([
      'gain The Young Light',
      'add Plot to Kidnap to the Court deck',
      'scrap Spreading the Faith, The Prodigal One and Secret Order',
      'add the Faithful cards left in the stack (Faithful 9, Faithful 8, Faithful 7, Faithful 6, Faithful 5, Faithful 4, Faithful 3, Faithful 2 and Faithful 1) to the Court deck',
    ])
    const one = { ...base, courtCards: FAITHFUL_IDS.slice(0, 8).reduce((t, id) => move(t, id, CourtPile.drawn()), base.courtCards) }
    expect(resolutionOf(endAct(one, 2), 'yellow')!.steps).toEqual([
      'scrap Spreading the Faith, The Young Light and Plot to Kidnap',
      'add The Prodigal One and Secret Order to the Court deck',
      'add the Faithful card left in the stack (Faithful 1) to the Court deck',
    ])
    const none = { ...base, courtCards: FAITHFUL_IDS.reduce((t, id) => move(t, id, CourtPile.drawn()), base.courtCards) }
    expect(resolutionOf(endAct(none, 2), 'yellow')!.steps.at(-1)).toBe(
      'no Faithful card was left in the stack to add to the Court deck',
    )
  })
})

describe('Spread the Good Word', () => {
  const marker = (state: GameState): number => campaignState(state).objectives.yellow!
  const wins = (state: GameState, ...factions: FactionId[]): GameState =>
    advanceForWins({ ...state, ambitionWins: factions.map((faction) => ({ faction, ambition: 'Tycoon' as const, power: 5 })) })
  const drawn = (state: GameState, n: number): GameState => ({
    ...state,
    courtCards: FAITHFUL_IDS.slice(0, n).reduce((t, id) => move(t, id, CourtPile.drawn()), state.courtCards),
  })

  it('each ambition the Believer wins advances it the action pips on the top Faithful card', () => {
    const won = wins(set(), 'yellow')
    expect(marker(won)).toBe(8)
    expect(won.log).toContain('yellow advanced their objective 1 for winning Tycoon with Faithful 9 on top of the Faithful stack: 8 to go')
    // The 4 is on top once five cards have gone: 3 pips.
    expect(marker(wins(drawn(set(), 5), 'yellow'))).toBe(6)
  })

  it('reads the stack once a win, and a rival\'s win advances nothing', () => {
    expect(marker(wins(drawn(set(), 7), 'yellow', 'red', 'yellow'))).toBe(1)
    expect(marker(wins(set(), 'red'))).toBe(9)
  })

  it('advances it 10, enough to complete it, once the stack is empty', () => {
    expect(FOR_AN_EMPTY_STACK).toBe(10)
    const won = wins(drawn(set(), 9), 'yellow')
    expect(marker(won)).toBe(0)
    expect(won.log.some((line) => line.includes('for winning Tycoon with the Faithful stack empty'))).toBe(true)
  })
})

describe('Faithful Disciples', () => {
  /** Yellow leads `card` as `suit` and declares `ambition`. */
  const declaring = (state: GameState, card: string, suit: Suit, ambition: string): RuleResult => {
    const led = advance(leadingWith(state, card), { type: 'turn/lead', faction: 'yellow', card, suit }, registry)
    const declare = optionsOf(led).find((a) => a['ambition'] === ambition)!
    return advance(led.state, declare, registry)
  }
  const pips = (r: RuleResult): number => optionsOf(r).find((a) => a.type === 'turn/prelude-done')!['pips'] as number
  const LINE = 'yellow gained one more action pip with Faithful Disciples'

  it('leading a Faithful card and declaring an ambition its holder is first in, untied, gives one more pip', () => {
    // Faithful Disciples is a Relic: yellow alone is in Keeper.
    const r = declaring(set(), 'Faithful-5', 'Wisdom', 'Keeper')
    expect(pips(r)).toBe(4)
    expect(r.state.log).toContain(LINE)
    expect(pips(declaring(set(), 'Faithful-1', 'Zeal', 'Keeper'))).toBe(5)
  })

  it('no extra pip for an ambition its holder is tied in or behind in', () => {
    const base = set()
    expect(metric(base, 'yellow', 'Tycoon')).toBeLessThan(Math.max(...rivalHoldings(base, 'yellow', 'Tycoon')))
    const behind = declaring(base, 'Faithful-5', 'Wisdom', 'Tycoon')
    expect(pips(behind)).toBe(3)
    expect(behind.state.log).not.toContain(LINE)
    const tied = { ...base, resources: gain(base.resources, slotsOf(base, 'red'), 'Relic').tracker }
    expect(metric(tied, 'red', 'Keeper')).toBe(metric(tied, 'yellow', 'Keeper'))
    expect(pips(declaring(tied, 'Faithful-5', 'Wisdom', 'Keeper'))).toBe(3)
  })

  it('no extra pip for a deck card led, or without Faithful Disciples', () => {
    const base = set()
    const five = declaring(base, 'Aggression-5', 'Aggression', 'Keeper')
    expect(pips(five)).toBe(2)
    expect(five.state.log).not.toContain(LINE)
    const without = { ...base, courtCards: move(base.courtCards, FAITHFUL_DISCIPLES, CourtPile.deck()) }
    expect(hasGuild(without, 'yellow', FAITHFUL_DISCIPLES)).toBe(false)
    expect(pips(declaring(without, 'Faithful-5', 'Wisdom', 'Keeper'))).toBe(3)
  })

  it('a declaration with Galactic Bards counts; one after a copy, or with no pips to give, does not', () => {
    const base = set()
    const declared = (play: RoundPlay): GameState => ({
      ...base,
      roundPlays: [{ faction: 'red', cardId: 'Faithful-3', kind: 'lead' }, play],
      declared: [{ ambition: 'Keeper', marker: { high: 5, low: 3 }, round: 1 }],
    })
    const checkSeize: Action = { type: 'turn/check-seize', faction: 'yellow', pips: 3 }
    const surpassed = declared({ faction: 'yellow', cardId: 'Faithful-5', kind: 'surpass' })
    expect(disciplesOnDeclare(surpassed, 'yellow', checkSeize)).toEqual({ type: 'campaign/disciples', faction: 'yellow', then: checkSeize })
    const copied = declared({ faction: 'yellow', cardId: 'Faithful-5', kind: 'copy' })
    expect(disciplesOnDeclare(copied, 'yellow', checkSeize)).toBeUndefined()
    expect(disciplesOnDeclare(surpassed, 'yellow', { type: 'campaign/vox-next', faction: 'yellow' })).toBeUndefined()
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/
const takesTeachAlt = (a: Action): boolean => a.type === 'action/guild-alt' && a['alt'] === 'teach'

/**
 * A player who answers at random, but leans to Influence and Secure, teaches, leads Faithful cards
 * and declares what it is ahead in, so that Faithful cards reach a hand and Faithful Disciples has a
 * chance to apply.
 */
function player(state: GameState, ask: { faction: FactionId; actions: readonly Action[] }, seed: number, i: number): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const ahead = (a: Action): boolean => {
    const ambition = a['ambition'] as Ambition
    const mine = metric(state, ask.faction, ambition)
    return mine > 0 && rivalHoldings(state, ask.faction, ambition).every((v) => v < mine)
  }
  const teach = ask.actions.find((a) => a.type === 'campaign/teach' || takesTeachAlt(a))
  if (teach !== undefined && roll(4, 1) !== 0) return teach
  const take = of('action/take').find((a) => a['action'] === (roll(2, 4) === 0 ? 'Influence' : 'Secure'))
  if (take !== undefined && roll(3, 5) !== 0) return take
  const faithful = of('turn/lead').filter((a) => FAITHFUL_IDS.includes(a['card'] as string))
  if (faithful.length > 0 && roll(3, 2) !== 0) return faithful[roll(faithful.length, 3)]!
  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return of('action/skip')[0] ?? call
  const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
  const pool = roll(5, 8) !== 0 && real.length > 0 ? real : ask.actions
  return (
    of('campaign/mirror')[0] ??
    (roll(3, 10) !== 0 ? of('ambition/declare').find(ahead) ?? of('ambition/declare')[0] : undefined) ??
    pool[(seed * 7 + i * 13) % pool.length]!
  )
}

describe('whole games with a Believer', () => {
  it('the marker only moves down, and never below 0; every save replays', () => {
    const seen = { taught: 0, advanced: 0 }

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 20; seed++) {
        const holder = SEATS[seed % players]!
        const fates = { [holder]: 'believer' as const }
        let r = afterSetup(seed, players, fates)
        let now = BELIEVER_OBJECTIVE[players]!

        for (let i = 0; i < 9000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          r = applyExternal(r, player(r.state, ask, seed, i), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's
          const at = objectiveOf(r.state, holder)!
          // Every player has a marker.
          expect(Object.keys(campaignState(r.state).objectives).sort()).toEqual([...r.state.factions].sort())
          expect(at).toBeGreaterThanOrEqual(0)
          expect(at).toBeLessThanOrEqual(now)
          now = at
        }
        expect(actOneOver(r), `${players}p seed ${seed}`).toBe(true)

        for (const line of r.state.log) {
          if (line.startsWith(`${holder} taught `)) seen.taught += 1
          if (line.includes('on top of the Faithful stack')) seen.advanced += 1
        }

        const again = replayGame(campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) }), r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    }

    expect(seen.taught).toBeGreaterThan(0)
    expect(seen.advanced).toBeGreaterThan(0)
    // Faithful Disciples is too rare in random play to count on here: the directed tests above
    // are its cover.
  })
})
