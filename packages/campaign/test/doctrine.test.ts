/**
 * The Believer kept for Act II (Fate 8, `doctrine.ts`), PR K6 of docs/29: offered to a player who
 * completed as the Believer; the setup, which turns the Doctrine by the initiative; the side a
 * Faithful card is played on; the Ideal each way of declaring places, and the ambitions an Ideal
 * closes; the objective, by the Power of each win with an Ideal on it; and Set Doctrine.
 *
 * And, from PR L7 of docs/30, what Act III has of them: Dominant Faith, Repressed Faith and Set Lay
 * Doctrine. The Believer's own Act III is in `guide-the-flock.test.ts`.
 */

import {
  AMBITIONS,
  CardLocation,
  Continue as C,
  CourtPile,
  GALACTIC_BARDS,
  Location,
  RULES_VERSION,
  SECRET_ORDER,
  THE_PROPHET,
  THE_YOUNG_LIGHT,
  WEAPONS_LIAISONS,
  advance,
  applyExternal,
  contentsOf,
  drawCourtCard,
  move,
  moveAll,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, FaithfulSide, GameState, Lead, RoundPlay, RuleResult, Suit } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BELIEVER_ACT_TWO_OBJECTIVE,
  DOCTRINAL_FAITH,
  DOCTRINE_CARD,
  DOMINANT_FAITH,
  FAITHFUL_IDS,
  FATE,
  REPRESSED_FAITH,
  SET_DOCTRINE,
  SET_LAY_DOCTRINE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  closedByIdeal,
  closedToUnfaithful,
  closedWithoutIdeal,
  faithInForce,
  fateInfo,
  fatesForSeats,
  isBuilt,
  nextFateOf,
  notApplied,
  objectiveOf,
  resolutionApplies,
  withCampaignState,
  youngLightHolder,
} from '../src/index.js'
import { BELIEVER_ACT_TWO } from '../src/doctrine.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import type { Faith, FateId } from '../src/state.js'
import { PLACED } from '../src/young-light.js'
import { readOn } from './read-on.js'

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const run = (state: GameState, action: Action): RuleResult =>
  advance({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] }, action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return applyExternal(r, pick, registry)
}
/** The ambitions a question offers to declare. */
const declares = (r: RuleResult): Ambition[] => asked(r).flatMap((a) => (a['ambition'] === undefined ? [] : [a['ambition'] as Ambition]))

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Believer. */
function afterSetup(players = 3, rulesVersion?: number, others: Partial<Record<FactionId, FateId>> = {}): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats, { yellow: 'believer', ...others }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The initiative with `faction`, the others after them. */
const leads = (state: GameState, faction: FactionId): GameState => ({
  ...state,
  initiativeOrder: [faction, ...state.factions.filter((f) => f !== faction)],
})

/** `faction` holding these Guild cards, wherever they were. */
function guild(state: GameState, faction: FactionId, ...cards: string[]): GameState {
  let { courtCards } = state
  const pile = CourtPile.secured(faction)
  for (const id of cards) courtCards = courtCards.at.has(id) ? move(courtCards, id, pile) : place(courtCards, [id], pile)
  return { ...state, courtCards }
}

/** Act II with yellow the Believer kept and set up, nobody with a Guild card but yellow's The Young Light, and this faith. */
function table(faith: Partial<Faith> = {}, players = 3): GameState {
  let state: GameState = { ...afterSetup(players), act: 2, chapter: 1, round: 1 }
  let { courtCards } = state
  for (const f of state.factions) courtCards = moveAll(courtCards, [...contentsOf(courtCards, CourtPile.secured(f))], CourtPile.discard())
  state = guild(withCampaignState({ ...state, courtCards }, { objectives: {} }), 'yellow', THE_YOUNG_LIGHT)
  const { state: ready } = BELIEVER_ACT_TWO.setUp(state, 'yellow', STOP)
  return withCampaignState(ready, { faith: { ...campaignState(ready).faith!, ...faith } })
}

const handOf = (state: GameState, f: FactionId): readonly string[] => contentsOf(state.cards, CardLocation.hand(f))

/** `faction`'s hand made exactly `cards`. A Faithful card is drawn from the stack. */
function withHand(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let next = state
  for (const id of handOf(state, faction)) next = { ...next, cards: move(next.cards, id, CardLocation.deck()) }
  for (const id of cards) {
    next =
      FAITHFUL_IDS.includes(id) && !next.cards.at.has(id)
        ? { ...next, ...drawCourtCard(next, id, faction) }
        : { ...next, cards: move(next.cards, id, CardLocation.hand(faction)) }
  }
  return next
}

/** `faction` about to lead, with these cards in hand. */
const leading = (state: GameState, faction: FactionId, ...cards: string[]): GameState => ({
  ...leads(withHand(state, faction, cards), faction),
  current: faction,
  lead: undefined,
  roundPlays: [],
  seized: undefined,
})

const led = (faction: FactionId, cardId: string, suit: Suit, strength = 3): Lead => ({
  faction,
  cardId,
  suit,
  strength,
  pips: 3,
  zeroed: false,
})

/** Red has led `lead`, and `faction` is about to follow with these cards in hand. */
const following = (state: GameState, faction: FactionId, lead: Lead, ...cards: string[]): GameState => ({
  ...leads(withHand(state, faction, cards), 'red'),
  current: faction,
  lead,
  roundPlays: [{ faction: 'red', cardId: lead.cardId, kind: 'lead' }],
  seized: undefined,
})

/** `faction` in the middle of a turn they played `cardId` on, as `kind`. */
const playing = (state: GameState, faction: FactionId, cardId = 'Faithful-5', kind: RoundPlay['kind'] = 'surpass'): GameState => ({
  ...state,
  current: faction,
  lead: led('red', 'Aggression-3', 'Aggression'),
  roundPlays: [
    { faction: 'red', cardId: 'Aggression-3', kind: 'lead' },
    { faction, cardId, kind },
  ],
})

const ideals = (state: GameState): Faith['ideals'] => campaignState(state).faith!.ideals
const doctrine = (state: GameState): FaithfulSide => campaignState(state).faith!.doctrine
const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')
const since = (before: GameState, after: GameState): string[] => after.log.slice(before.log.length)

// --- keeping the fate ----------------------------------------------------------------------------

describe('a Believer who completed Act I', () => {
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }

  it.each([2, 3, 4])('is offered the fate to keep, and Act II is set up with it, at %i players', (players) => {
    let r = endAct(afterSetup(players))
    while (!(askedOf(r) === 'yellow' && asked(r)[0]!.type === 'campaign/choose-fate')) r = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('believer')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'believer')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('believer')

    for (let i = 0; i < 80 && !(r.state.act === 2 && r.state.chapter > 0 && handOf(r.state, 'yellow').length > 0); i++) {
      r = applyExternal(r, asked(r)[0]!, registry)
    }
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('believer')
    expect(marker(r.state)).toBe(BELIEVER_ACT_TWO_OBJECTIVE[players])
    expect(youngLightHolder(r.state)).toBe('yellow')
    expect(faithInForce(r.state)).toEqual({ doctrine: r.state.initiativeOrder[0] === 'yellow' ? 'Zeal' : 'Wisdom', ideals: {} })
    // The Faithful cards still act as a 7 to declare with, for whoever plays one.
    expect(r.state.hooks.declaresAny?.(r.state, 'Faithful-2')).toBe(true)
  })

  it('is not, in a game recorded before the Believer was built for Act II', () => {
    const r = endAct(afterSetup(2, 27))
    expect(isBuilt('believer', 2, 27)).toBe(false)
    expect(isBuilt('believer', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('believer')
    expect(r.state.log.join('\n')).toContain('the Believer is not built for Act II')
  })
})

describe('the setup', () => {
  it('sets the law, the edict, the Doctrine and the marker, and nothing else', () => {
    expect(BELIEVER_ACT_TWO_OBJECTIVE).toEqual({ 2: 20, 3: 18, 4: 16 })
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      const r = BELIEVER_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(marker(r.state)).toBe(BELIEVER_ACT_TWO_OBJECTIVE[players])
      expect(r.continue).toEqual(C.then(STOP))
      const { laws, edicts, faith, objectives: _marker, ...rest } = campaignState(r.state)
      const { laws: _none, edicts: _nor, faith: older, objectives: _was, ...was } = campaignState(before)
      expect([laws, edicts]).toEqual([[DOCTRINAL_FAITH], [SET_DOCTRINE]])
      expect([older, faith?.ideals]).toEqual([undefined, {}])
      expect(rest).toEqual(was)
      expect({ ...r.state, ext: before.ext, log: before.log }).toEqual(before)
    }
  })

  it('turns the Doctrine to Zeal if the Believer has the initiative, and to Wisdom if not', () => {
    const base = { ...afterSetup(), act: 2 }
    const zeal = BELIEVER_ACT_TWO.setUp(leads(base, 'yellow'), 'yellow', STOP).state
    expect(doctrine(zeal)).toBe('Zeal')
    expect(since(base, zeal)).toEqual([
      'yellow is the Believer: Develop the Ideals of your Faith',
      'Set Doctrine joined the Edicts',
      'The Doctrinal Faith law is in force for every player',
      'The Doctrine is Zeal, as yellow has the initiative',
      "yellow's objective marker starts at 18",
    ])
    const wisdom = BELIEVER_ACT_TWO.setUp(leads(base, 'blue'), 'yellow', STOP).state
    expect(doctrine(wisdom)).toBe('Wisdom')
    expect(since(base, wisdom)).toContain('The Doctrine is Wisdom, as yellow does not have the initiative')
  })

  it('keeps the laws and the edicts already in force', () => {
    const before = withCampaignState({ ...afterSetup(), act: 2 }, { laws: ['f01-04'], edicts: ['f01-13'] })
    const { laws, edicts } = campaignState(BELIEVER_ACT_TWO.setUp(before, 'yellow', STOP).state)
    expect([laws, edicts]).toEqual([['f01-04', DOCTRINAL_FAITH], ['f01-13', SET_DOCTRINE]])
  })

  it('has its information by act', () => {
    expect(fateInfo('believer', 1).objective).toBe('Spread the Good Word')
    expect(fateInfo('believer', 2)).toMatchObject({
      objective: 'Develop the Ideals of your Faith',
      cards: [],
      // The second of each comes only with the objective failed.
      laws: [{ id: DOCTRINAL_FAITH }, { id: REPRESSED_FAITH, failed: true }],
      edicts: [{ id: SET_DOCTRINE }, { id: SET_LAY_DOCTRINE, failed: true }],
    })
    expect(FATE.believer.kept?.objective).toBe('Develop the Ideals of your Faith')
    expect(DOCTRINE_CARD).toEqual({ Zeal: 'f08-22a', Wisdom: 'f08-22b' })
  })
})

// --- the side a Faithful card is played on ---------------------------------------------------------

describe('a Faithful card is played on the side of the Doctrine', () => {
  it.each(['Zeal', 'Wisdom'] as const)("led, by any player: %s", (side) => {
    for (const faction of ['yellow', 'red'] as const) {
      const r = run(leading(table({ doctrine: side }), faction, 'Faithful-5', 'Construction-3'), { type: 'turn/lead-main', faction })
      const led = asked(r).filter((a) => a['card'] === 'Faithful-5')
      expect(led.map((a) => [a['suit'], a['label']])).toEqual([[side, `Lead Faithful-5 as ${side}`]])
      expect(asked(r).some((a) => a['card'] === 'Construction-3')).toBe(true)
    }
  })

  it("pivoted against a deck suit's lead", () => {
    const state = following(table({ doctrine: 'Wisdom' }), 'yellow', led('red', 'Administration-3', 'Administration'), 'Faithful-6')
    const r = labels(run(state, { type: 'turn/follow-main', faction: 'yellow' }))
    expect(r).toContain('Pivot with Faithful-6 as Wisdom')
    expect(r).not.toContain('Pivot with Faithful-6 as Zeal')
    expect(r).not.toContain('Surpass with Faithful-6')
  })

  it('surpassing a Faithful lead, or as a Copy, and never a pivot there', () => {
    const state = following(table({ doctrine: 'Zeal' }), 'yellow', led('red', 'Faithful-3', 'Zeal'), 'Faithful-6', 'Faithful-1', 'Aggression-6')
    const r = labels(run(state, { type: 'turn/follow-main', faction: 'yellow' }))
    expect(r.filter((l) => l.includes('Faithful-6')).map((l) => l.split(' ')[0]).sort()).toEqual(['Copy', 'Surpass'])
    // Too low to surpass, so all it can do is Copy.
    expect(r.filter((l) => l.includes('Faithful-1')).map((l) => l.split(' ')[0])).toEqual(['Copy'])
    expect(r).toContain('Pivot with Aggression-6')
  })

  it('on either side in a game with no Doctrine', () => {
    const r = run(leading(afterSetup(), 'yellow', 'Faithful-5'), { type: 'turn/lead-main', faction: 'yellow' })
    expect(asked(r).filter((a) => a['card'] === 'Faithful-5').map((a) => a['suit'])).toEqual(['Zeal', 'Wisdom'])
  })
})

// --- the Ideals ------------------------------------------------------------------------------------

/** Yellow or a rival leads a Faithful card on the Doctrine's side and is asked what to declare. */
function leadFaithful(state: GameState, faction: FactionId = 'yellow', card = 'Faithful-5'): RuleResult {
  return run(leading(state, faction, card), { type: 'turn/lead', faction, card, suit: doctrine(state) })
}

const PRELUDE = (faction: FactionId): Action => ({ type: 'turn/prelude', faction, suit: 'Aggression', pips: 2 })
const LESSER_REGENT = 'f01-11'
const POPULIST_DEMANDS = 'bc27'
const TYCOONS_AMBITION = 'lore27'

/**
 * Each way to declare an ambition that is not the lead's: `ask` gets `faction`, in their turn, to
 * the question or the Prelude where it is offered, and `take` answers it for `ambition`.
 */
const WAYS: readonly {
  readonly name: string
  /** The one ambition it declares, where it has no choice. */
  readonly only?: Ambition
  readonly ask: (state: GameState, faction: FactionId) => RuleResult
  readonly offers: (r: RuleResult) => readonly Action[]
  /** The offer's own ambition, or the one it leads to. */
  readonly take: (r: RuleResult, offer: Action) => RuleResult
}[] = [
  {
    name: 'Galactic Bards',
    ask: (state, faction) => run(guild(state, faction, GALACTIC_BARDS), { type: 'turn/check-seize', faction, pips: 2, suit: 'Aggression' }),
    offers: (r) => asked(r).filter((a) => a.type === 'turn/bards-declare'),
    take: (r, offer) => applyExternal(r, offer, registry),
  },
  {
    name: 'Lesser Regent',
    ask: (state, faction) => {
      const r = run(guild(state, faction, LESSER_REGENT), PRELUDE(faction))
      return applyExternal(r, asked(r).find((a) => a.type === 'campaign/lesser-regent')!, registry)
    },
    offers: (r) => asked(r).filter((a) => a.type === 'campaign/lesser-regent-declare'),
    take: (r, offer) => applyExternal(r, offer, registry),
  },
  {
    name: 'Populist Demands',
    ask: (state, faction) => run(guild(state, faction, POPULIST_DEMANDS), { type: 'vox/trigger', faction, card: POPULIST_DEMANDS, then: STOP }),
    offers: (r) => asked(r).filter((a) => a.type === 'vox/populist'),
    take: (r, offer) => applyExternal(r, offer, registry),
  },
  {
    name: "Tycoon's Ambition",
    ask: (state, faction) => {
      // Its holder reads it while Tycoon is declared, by a player with no Faithful card.
      const { high, low } = state.ambitionable.reduce((a, b) => (b.high < a.high ? b : a))
      const declared = [{ ambition: 'Tycoon' as const, marker: { high, low }, round: 1 }]
      return run({ ...state, declared, lores: { ...state.lores, [faction]: [TYCOONS_AMBITION] } }, PRELUDE(faction))
    },
    offers: (r) => asked(r).filter((a) => a.type === 'turn/prelude-tycoon'),
    take: (r, offer) => applyExternal(r, offer, registry),
  },
  {
    name: 'Weapons Liaisons',
    only: 'Warlord',
    ask: (state, faction) => run(guild(state, faction, WEAPONS_LIAISONS), PRELUDE(faction)),
    offers: (r) => asked(r).filter((a) => a.type === 'campaign/liaison').map((a) => ({ ...a, ambition: 'Warlord' })),
    take: (r, offer) => {
      const { ambition: _named, ...liaison } = offer
      const host = applyExternal(r, liaison as Action, registry)
      return applyExternal(host, asked(host).find((a) => a.type === 'campaign/liaison-attach')!, registry)
    },
  },
  {
    name: 'Witnesses',
    only: 'Empath',
    ask: (state, faction) => run(state, { type: 'campaign/witness-empath', faction, then: STOP }),
    offers: (r) => asked(r).filter((a) => a.type === 'campaign/witness-declare'),
    take: (r, offer) => applyExternal(r, offer, registry),
  },
]

describe('declaring on a turn with a Faithful card', () => {
  it("places an Ideal on the Doctrine's side as the lead declares, for a rival too", () => {
    for (const [faction, side] of [['yellow', 'Zeal'], ['red', 'Wisdom']] as const) {
      const asks = leadFaithful(table({ doctrine: side }), faction)
      expect(declares(asks)).toEqual([...AMBITIONS])
      const r = applyExternal(asks, asked(asks).find((a) => a['ambition'] === 'Tyrant')!, registry)
      expect(ideals(r.state)).toEqual({ Tyrant: side })
      expect(r.state.declared.map((d) => d.ambition)).toEqual(['Tyrant'])
      expect(r.state.log).toContain(`${faction} placed an Ideal of ${side} on Tyrant`)
    }
  })

  it("closes an ambition with the other side's Ideal, and leaves one with its own side's Ideal as it was", () => {
    const state = table({ doctrine: 'Zeal', ideals: { Tycoon: 'Wisdom', Keeper: 'Zeal' } })
    const asks = leadFaithful(state)
    expect(declares(asks)).toEqual(['Tyrant', 'Warlord', 'Keeper', 'Empath'])
    const r = applyExternal(asks, asked(asks).find((a) => a['ambition'] === 'Keeper')!, registry)
    expect(ideals(r.state)).toEqual({ Tycoon: 'Wisdom', Keeper: 'Zeal' })
    expect(r.state.log.some((l) => l.includes('placed an Ideal'))).toBe(false)
    // Which one closes it, for the screen to say.
    expect(closedByIdeal(asks.state, 'yellow', 'Tycoon')).toBe('Wisdom')
    expect(closedByIdeal(asks.state, 'yellow', 'Keeper')).toBeUndefined()
    expect(closedByIdeal(asks.state, 'red', 'Tycoon')).toBeUndefined()
  })

  it('with every ambition closed goes on to the Prelude, with nothing asked', () => {
    const all = Object.fromEntries(AMBITIONS.map((a) => [a, 'Wisdom' as const]))
    const r = leadFaithful(table({ doctrine: 'Zeal', ideals: all }))
    expect(declares(r)).toEqual([])
    expect(r.state.declared).toEqual([])
  })

  it('leaves the lead zeroed as any declaration does, and Secret Order still shields it', () => {
    const declareKeeper = (state: GameState): GameState => {
      const asks = leadFaithful(state)
      return applyExternal(asks, asked(asks).find((a) => a['ambition'] === 'Keeper')!, registry).state
    }
    expect(declareKeeper(table()).lead?.zeroed).toBe(true)
    const shielded = declareKeeper(guild(table(), 'yellow', SECRET_ORDER))
    expect(shielded.lead?.zeroed).toBe(false)
    expect(ideals(shielded)).toEqual({ Keeper: doctrine(shielded) })
  })

  it.each(WAYS.map((way) => [way.name, way] as const))('%s: places one, and is closed by one', (_name, way) => {
    for (const faction of ['yellow', 'red'] as const) {
      const state = playing(table({ doctrine: 'Zeal' }), faction)
      const r = way.ask(state, faction)
      const target = way.only ?? 'Tyrant'
      expect(way.offers(r).map((a) => a['ambition'])).toContain(target)
      const taken = readOn(way.take(r, way.offers(r).find((a) => a['ambition'] === target)!), registry)
      expect(taken.state.declared.at(-1)?.ambition).toBe(target)
      expect(ideals(taken.state)).toEqual({ [target]: 'Zeal' })
      expect(taken.state.log).toContain(`${faction} placed an Ideal of Zeal on ${target}`)

      // With the other side's Ideal there, it is not offered. With its own side's, it is.
      const barred = way.ask(playing(table({ doctrine: 'Zeal', ideals: { [target]: 'Wisdom' } }), faction), faction)
      expect(way.offers(barred).map((a) => a['ambition'])).not.toContain(target)
      const matched = way.ask(playing(table({ doctrine: 'Zeal', ideals: { [target]: 'Zeal' } }), faction), faction)
      expect(way.offers(matched).map((a) => a['ambition'])).toContain(target)
    }
  })

  // A 7 of a deck suit, as Galactic Bards declares by the strength of the card.
  it.each(WAYS.map((way) => [way.name, way] as const))('%s: on a turn with no Faithful card, neither', (_name, way) => {
    const target = way.only ?? 'Tyrant'
    const state = playing(table({ doctrine: 'Zeal', ideals: { [target]: 'Wisdom' } }), 'yellow', 'Aggression-7')
    const r = way.ask(state, 'yellow')
    const taken = readOn(way.take(r, way.offers(r).find((a) => a['ambition'] === target)!), registry)
    expect(taken.state.declared.at(-1)?.ambition).toBe(target)
    expect(ideals(taken.state)).toEqual({ [target]: 'Wisdom' })

    const bare = way.ask(playing(table(), 'yellow', 'Aggression-7'), 'yellow')
    const none = readOn(way.take(bare, way.offers(bare).find((a) => a['ambition'] === target)!), registry)
    expect(ideals(none.state)).toEqual({})
  })

  /*
   * A Copy is face down and has no side (docs/29 section 10, ruling 4). Galactic Bards declares
   * after a Surpass or a Pivot alone, so it has no Copy to test.
   */
  it.each(WAYS.filter((way) => way.name !== 'Galactic Bards').map((way) => [way.name, way] as const))(
    '%s: a Faithful card played as a Copy is not bound, and places nothing',
    (_name, way) => {
      const target = way.only ?? 'Tyrant'
      const state = playing(table({ doctrine: 'Zeal', ideals: { [target]: 'Wisdom' } }), 'yellow', 'Faithful-5', 'copy')
      expect(way.offers(way.ask(state, 'yellow')).map((a) => a['ambition'])).toContain(target)
      const r = way.ask(playing(table({ doctrine: 'Zeal' }), 'yellow', 'Faithful-5', 'copy'), 'yellow')
      const taken = readOn(way.take(r, way.offers(r).find((a) => a['ambition'] === target)!), registry)
      expect(taken.state.declared.at(-1)?.ambition).toBe(target)
      expect(ideals(taken.state)).toEqual({})
    },
  )

  it("a rival's Faithful card binds nobody else", () => {
    // Red led a Faithful card, and yellow surpassed the round with a card of a deck suit.
    const state = playing(table({ doctrine: 'Zeal', ideals: { Tyrant: 'Wisdom' } }), 'yellow', 'Aggression-6')
    const after = { ...state, roundPlays: [{ faction: 'red' as const, cardId: 'Faithful-3', kind: 'lead' as const }, state.roundPlays[1]!] }
    const way = WAYS.find((w) => w.name === 'Lesser Regent')!
    expect(way.offers(way.ask(after, 'yellow')).map((a) => a['ambition'])).toContain('Tyrant')
  })

  it('stays on its ambition when the chapter ends', () => {
    const state = table({ doctrine: 'Zeal', ideals: { Tyrant: 'Wisdom', Empath: 'Zeal' } })
    const next = run({ ...state, chapter: 1 }, { type: 'chapter/start' }).state
    expect(next.chapter).toBe(2)
    expect(campaignState(next).faith).toEqual(campaignState(state).faith)
  })
})

// --- the objective ---------------------------------------------------------------------------------

/** `faction` with `n` of red's or blue's agents captive, and nobody else with any. */
function captives(state: GameState, held: Partial<Record<FactionId, number>>): GameState {
  let { figures } = state
  for (const f of state.factions) {
    for (const id of contentsOf(figures, Location.captives(f))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [f, n] of Object.entries(held) as [FactionId, number][]) {
    const from = f === 'white' ? 'blue' : 'white'
    const agents = contentsOf(figures, Location.reserve(from)).filter((id) => parseFigureId(id).piece === 'Agent')
    for (const id of agents.slice(0, n)) figures = move(figures, id, Location.captives(f))
  }
  return { ...state, figures }
}

/** Tyrant scored at 5 and 3, declared once, in a four-player game, with `ideal` on it. */
function scoreTyrant(held: Partial<Record<FactionId, number>>, ideal?: FaithfulSide, cities?: 'out'): GameState {
  let state = captives(table({ doctrine: 'Zeal', ideals: ideal === undefined ? {} : { Tyrant: ideal } }, 4), held)
  // Every city on the board or none, for the bonus of the slots they uncover.
  let { figures } = state
  const yellow = [...figures.at.keys()].filter((id) => parseFigureId(id).color === 'yellow' && parseFigureId(id).piece === 'City')
  const at = [...figures.contents.keys()].find((l) => l.startsWith('sys:')) ?? Location.system(state.board.systems[1]!)
  for (const id of yellow) figures = move(figures, id, cities === 'out' ? at : Location.reserve('yellow'))
  state = { ...state, figures, ambitionWins: [], declared: [{ ambition: 'Tyrant', marker: { high: 5, low: 3 }, round: 1 }] }
  return advance(state, { type: 'ambition/score' }, registry).state
}

describe('the objective', () => {
  it('is the Power of each win with an Ideal on it, of either side', () => {
    for (const side of ['Zeal', 'Wisdom'] as const) {
      const after = scoreTyrant({ yellow: 2, red: 1 }, side)
      expect(after.ambitionWins).toEqual([{ faction: 'yellow', ambition: 'Tyrant', power: 5 }])
      expect(marker(after)).toBe(16 - 5)
      expect(after.log).toContain(`yellow advanced their objective 5 for the Power of winning Tyrant, with its Ideal of ${side}: 11 to go`)
    }
  })

  it('counts the bonus of the city slots uncovered, as the win paid it', () => {
    const after = scoreTyrant({ yellow: 2, red: 1 }, 'Zeal', 'out')
    const [win] = after.ambitionWins
    expect(win!.power).toBeGreaterThan(5)
    expect(marker(after)).toBe(16 - win!.power)
  })

  it("is nothing with no Ideal, for second place, for a tie, or for a rival's win", () => {
    expect(marker(scoreTyrant({ yellow: 2, red: 1 }))).toBe(16)
    expect(marker(scoreTyrant({ yellow: 1, red: 2 }, 'Zeal'))).toBe(16)
    expect(marker(scoreTyrant({ yellow: 1, red: 1 }, 'Zeal'))).toBe(16)
    expect(marker(scoreTyrant({ red: 1 }, 'Zeal'))).toBe(16)
    // And a win that paid nothing.
    expect(BELIEVER_ACT_TWO.onWin!(table({ ideals: { Tyrant: 'Zeal' } }), 'yellow', { faction: 'yellow', ambition: 'Tyrant', power: 0 })).toBeUndefined()
  })
})

// --- Set Doctrine ----------------------------------------------------------------------------------

describe('Set Doctrine', () => {
  const edict = (state: GameState): RuleResult => run(state, { type: 'campaign/set-doctrine', then: STOP })

  it.each(['yellow', 'red'] as const)('asks whoever has The Young Light, here %s, to turn it or leave it', (holder) => {
    const state = guild(table({ doctrine: 'Wisdom', ideals: { Keeper: 'Wisdom' } }), holder, THE_YOUNG_LIGHT)
    const r = edict(state)
    expect(askedOf(r)).toBe(holder)
    expect(labels(r)).toEqual(['Turn the Doctrine to Zeal', 'Leave the Doctrine at Wisdom'])

    const turned = choose(r, 'Turn the Doctrine to Zeal')
    expect(stopped(turned)).toBe(true)
    expect(campaignState(turned.state).faith).toEqual({ doctrine: 'Zeal', ideals: { Keeper: 'Wisdom' } })
    expect(turned.state.log.at(-1)).toBe(`Set Doctrine: ${holder} turned the Doctrine to Zeal`)

    const left = choose(r, 'Leave the Doctrine at Wisdom')
    expect(stopped(left)).toBe(true)
    expect(campaignState(left.state)).toEqual(campaignState(state))
    expect(left.state.log.at(-1)).toBe(`Set Doctrine: ${holder} left the Doctrine at Wisdom`)
  })

  it('passes with a line when nobody has The Young Light', () => {
    const base = table({ doctrine: 'Zeal' })
    const lost = { ...base, courtCards: move(base.courtCards, THE_YOUNG_LIGHT, CourtPile.discard()) }
    const r = edict(lost)
    expect(stopped(r)).toBe(true)
    expect(doctrine(r.state)).toBe('Zeal')
    expect(r.state.log.at(-1)).toBe('Set Doctrine: nobody has The Young Light')
  })

  it('resolves last of the Edicts, and only while it is in force', () => {
    const order = (state: GameState): string[] => {
      let r = run(state, { type: 'campaign/edicts', then: STOP })
      const types: string[] = []
      for (let i = 0; i < 60 && !stopped(r); i++) {
        types.push(asked(r)[0]!.type)
        r = applyExternal(r, asked(r)[0]!, registry)
      }
      expect(stopped(r)).toBe(true)
      return types
    }
    const state = table()
    expect(order(state).at(-1)).toBe('campaign/doctrine')
    expect(order(state)).toHaveLength(order(withCampaignState(state, { edicts: undefined })).length + 1)
  })

  it('finds The Young Light back with its holder in a round it was used', () => {
    // Placed by a Faithful card, it is in nobody's play area until the round ends.
    const base = table({ doctrine: 'Wisdom' })
    const pile = PLACED('yellow')
    const used: GameState = {
      ...base,
      courtCards: move(register(base.courtCards, pile), THE_YOUNG_LIGHT, pile),
      cards: register(base.cards, pile),
      current: 'red',
      lead: led('red', 'Aggression-3', 'Aggression'),
      roundPlays: [
        { faction: 'red', cardId: 'Aggression-3', kind: 'lead' },
        { faction: 'blue', cardId: 'Event-1', kind: 'mirror' },
      ],
    }
    expect(youngLightHolder(used)).toBeUndefined()
    // The round's end returns it, and only then asks about a Summit and rolls the event dice.
    const ended = run(used, { type: 'round/end' })
    expect(asked(ended)[0]?.type).toBe('campaign/summit-call')
    expect(askedOf(edict(ended.state))).toBe('yellow')
  })
})

// --- Dominant Faith ---------------------------------------------------------------------------

/** Act III with Dominant Faith over Doctrinal Faith, as a kept Believer's setup leaves the laws. */
const dominant = (faith: Partial<Faith> = {}, players = 3): GameState =>
  withCampaignState({ ...table(faith, players), act: 3 }, { laws: [DOCTRINAL_FAITH, DOMINANT_FAITH] })

/** The ambition a way of declaring is tried for. */
const targetOf = (way: (typeof WAYS)[number]): Ambition => way.only ?? 'Tyrant'

describe('Dominant Faith', () => {
  it('closes each ambition with an Ideal, of either side, to a lead that is not Faithful', () => {
    // Four players, whose deck has the 7s.
    const state = dominant({ doctrine: 'Zeal', ideals: { Tycoon: 'Wisdom', Keeper: 'Zeal' } }, 4)
    for (const faction of ['yellow', 'red'] as const) {
      const asks = run(leading(state, faction, 'Aggression-7'), { type: 'turn/lead', faction, card: 'Aggression-7', suit: 'Aggression' })
      expect(declares(asks)).toEqual(['Tyrant', 'Warlord', 'Empath'])
      expect(state.ambitions.filter((a) => closedToUnfaithful(asks.state, faction, a))).toEqual(['Tycoon', 'Keeper'])
      // None is placed by it.
      const r = applyExternal(asks, asked(asks).find((a) => a['ambition'] === 'Tyrant')!, registry)
      expect(ideals(r.state)).toEqual({ Tycoon: 'Wisdom', Keeper: 'Zeal' })
    }
    // A card that names one ambition alone asks nothing where that one is closed.
    const two = run(leading(state, 'red', 'Aggression-2'), { type: 'turn/lead', faction: 'red', card: 'Aggression-2', suit: 'Aggression' })
    expect(declares(two)).toEqual([])
  })

  it("leaves a Faithful card's turn as Doctrinal Faith has it", () => {
    const asks = leadFaithful(dominant({ doctrine: 'Zeal', ideals: { Tycoon: 'Wisdom', Keeper: 'Zeal' } }))
    expect(declares(asks)).toEqual(['Tyrant', 'Warlord', 'Keeper', 'Empath'])
    const r = applyExternal(asks, asked(asks).find((a) => a['ambition'] === 'Tyrant')!, registry)
    expect(ideals(r.state)).toEqual({ Tycoon: 'Wisdom', Keeper: 'Zeal', Tyrant: 'Zeal' })
  })

  it.each(WAYS.map((way) => [way.name, way] as const))('%s: is closed on a turn with no Faithful card, by any Ideal', (_name, way) => {
    const target = targetOf(way)
    const offers = (ideal: FaithfulSide | undefined, card: string): (Ambition | undefined)[] => {
      const state = dominant({ doctrine: 'Zeal', ideals: ideal === undefined ? {} : { [target]: ideal } })
      return way.offers(way.ask(playing(state, 'red', card), 'red')).map((a) => a['ambition'] as Ambition)
    }
    for (const ideal of ['Zeal', 'Wisdom'] as const) expect(offers(ideal, 'Aggression-7'), ideal).not.toContain(target)
    expect(offers(undefined, 'Aggression-7')).toContain(target)
    expect(offers('Zeal', 'Faithful-5')).toContain(target)
  })

  it('is closed after an Event card, which is no Faithful card', () => {
    const way = WAYS.find((w) => w.name === 'Lesser Regent')!
    const state = playing(dominant({ ideals: { Tyrant: 'Zeal' } }), 'red', 'Event-1', 'mirror')
    expect(way.offers(way.ask(state, 'red')).map((a) => a['ambition'])).toEqual(['Tycoon', 'Warlord', 'Keeper', 'Empath'])
  })

  it('reads a card played face down for what it is', () => {
    const way = WAYS.find((w) => w.name === 'Lesser Regent')!
    const offers = (card: string): unknown[] =>
      way.offers(way.ask(playing(dominant({ doctrine: 'Zeal', ideals: { Tyrant: 'Wisdom' } }), 'red', card, 'copy'), 'red')).map((a) => a['ambition'])
    // A Faithful card is one either way up, and face down has no side for the Doctrine to close.
    expect(offers('Faithful-5')).toContain('Tyrant')
    expect(offers('Aggression-5')).not.toContain('Tyrant')
  })

  it("binds by the declarer's own card, and nobody between turns", () => {
    const state = dominant({ doctrine: 'Zeal', ideals: { Tyrant: 'Zeal' } })
    const table = {
      ...state,
      roundPlays: [
        { faction: 'red' as const, cardId: 'Faithful-3', kind: 'lead' as const },
        { faction: 'yellow' as const, cardId: 'Aggression-6', kind: 'surpass' as const },
      ],
    }
    expect(state.factions.map((f) => closedToUnfaithful(table, f, 'Tyrant'))).toEqual([false, true, false])
    // An Edict declares with no card played, as Judge Sets Agenda does.
    expect(closedToUnfaithful({ ...table, roundPlays: [] }, 'yellow', 'Tyrant')).toBe(false)
  })
})

// --- Repressed Faith and Set Lay Doctrine -----------------------------------------------------

/** Act III where the Believer failed Act II: nobody is one, and the other law and edict are on. */
function repressed(faith: Partial<Faith> = {}): GameState {
  const state = table(faith)
  return withCampaignState(
    { ...state, act: 3 },
    { laws: [REPRESSED_FAITH], edicts: [SET_LAY_DOCTRINE], fates: { ...campaignState(state).fates, yellow: 'overlord' } },
  )
}

describe('Repressed Faith', () => {
  it("closes an ambition with no Ideal, or with the other side's, to a Faithful card, and places none", () => {
    const state = repressed({ doctrine: 'Zeal', ideals: { Tycoon: 'Wisdom', Keeper: 'Zeal' } })
    const asks = leadFaithful(state, 'red')
    expect(asks.state.lead?.suit).toBe('Zeal')
    expect(declares(asks)).toEqual(['Keeper'])
    expect(state.ambitions.filter((a) => closedWithoutIdeal(asks.state, 'red', a))).toEqual(['Tyrant', 'Warlord', 'Empath'])
    expect(closedByIdeal(asks.state, 'red', 'Tycoon')).toBe('Wisdom')
    const r = applyExternal(asks, asked(asks).find((a) => a['ambition'] === 'Keeper')!, registry)
    expect(ideals(r.state)).toEqual({ Tycoon: 'Wisdom', Keeper: 'Zeal' })
  })

  it.each(WAYS.map((way) => [way.name, way] as const))('%s: needs the Ideal of the Doctrine, on a turn with a Faithful card', (_name, way) => {
    const target = targetOf(way)
    const offers = (ideals: Faith['ideals'], card: string): unknown[] =>
      way.offers(way.ask(playing(repressed({ doctrine: 'Zeal', ideals }), 'red', card), 'red')).map((a) => a['ambition'])
    expect(offers({}, 'Faithful-5')).not.toContain(target)
    expect(offers({ [target]: 'Wisdom' }, 'Faithful-5')).not.toContain(target)
    expect(offers({ [target]: 'Zeal' }, 'Faithful-5')).toContain(target)
    // Every other card declares as it would with no such law, and places no Ideal.
    expect(offers({}, 'Aggression-7')).toContain(target)
    expect(offers({ [target]: 'Wisdom' }, 'Aggression-7')).toContain(target)
  })
})

describe('Set Lay Doctrine', () => {
  const edict = (state: GameState): RuleResult => run(state, { type: 'campaign/set-lay-doctrine', then: STOP })
  const hands = (red: readonly string[], yellow: readonly string[], blue: readonly string[], faith: Partial<Faith> = {}): GameState =>
    leads(withHand(withHand(withHand(repressed(faith), 'red', red), 'yellow', yellow), 'blue', blue), 'red')

  it('shows every Faithful card in hand, and asks whoever has the highest', () => {
    const state = hands(['Faithful-4', 'Aggression-6'], ['Faithful-2', 'Faithful-6'], ['Aggression-2'], { doctrine: 'Wisdom' })
    const r = edict(state)
    expect(since(state, r.state)).toEqual([
      'Set Lay Doctrine: red revealed Faithful 4',
      'Set Lay Doctrine: yellow revealed Faithful 6 and Faithful 2',
    ])
    expect(askedOf(r)).toBe('yellow')
    expect(labels(r)).toEqual(['Turn the Doctrine to Zeal', 'Leave the Doctrine at Wisdom'])
    const turned = choose(r, 'Turn the Doctrine to Zeal')
    expect(stopped(turned)).toBe(true)
    expect(doctrine(turned.state)).toBe('Zeal')
    expect(turned.state.log.at(-1)).toBe('Set Lay Doctrine: yellow turned the Doctrine to Zeal')
    // The cards stay in their hands.
    expect(handOf(turned.state, 'yellow')).toEqual(handOf(state, 'yellow'))
  })

  it("asks nobody for The Young Light, whose holder has no say in it", () => {
    const r = edict(guild(hands([], [], ['Faithful-1']), 'yellow', THE_YOUNG_LIGHT))
    expect(askedOf(r)).toBe('blue')
  })

  it('passes with a line when nobody has one', () => {
    const r = edict(hands(['Aggression-6'], [], []))
    expect(stopped(r)).toBe(true)
    expect(r.state.log.at(-1)).toBe('Set Lay Doctrine: nobody has a Faithful card to reveal')
  })

  it("resolves last of the Edicts, in Set Doctrine's place", () => {
    let r = run(hands(['Faithful-4'], [], []), { type: 'campaign/edicts', then: STOP })
    const types: string[] = []
    for (let i = 0; i < 60 && !stopped(r); i++) {
      types.push(asked(r)[0]!.type)
      r = applyExternal(r, asked(r)[0]!, registry)
    }
    expect(stopped(r)).toBe(true)
    expect(types.at(-1)).toBe('campaign/doctrine')
    expect(r.state.log.filter((l) => l.startsWith('Set Doctrine:'))).toEqual([])
  })
})

describe('The Prophet, in The Young Light\'s place', () => {
  it('lets its holder set the Doctrine', () => {
    const base = table({ doctrine: 'Zeal' })
    const state = guild({ ...base, courtCards: move(base.courtCards, THE_YOUNG_LIGHT, CourtPile.discard()) }, 'blue', THE_PROPHET)
    const r = run(state, { type: 'campaign/set-doctrine', then: STOP })
    expect(askedOf(r)).toBe('blue')
    const lost = run({ ...state, courtCards: move(state.courtCards, THE_PROPHET, CourtPile.discard()) }, { type: 'campaign/set-doctrine', then: STOP })
    expect(lost.state.log.at(-1)).toBe('Set Doctrine: nobody has The Prophet')
  })
})

// --- the Resolution card ---------------------------------------------------------------------------

describe('the Resolution card (f08-24)', () => {
  const steps = (state: GameState, completed: boolean): string[] =>
    BELIEVER_ACT_TWO.resolve!(state, 'yellow', completed).map((e) => (e.kind === 'record' ? e.text : `${e.kind} ${'named' in e ? e.named : ''}`))

  it('completed: The Prophet takes The Young Light\'s place, for a Believer who has it', () => {
    const state = table({ ideals: { Empath: 'Zeal', Tycoon: 'Wisdom' } })
    expect(steps(state, true)).toEqual([
      'record the Ideals: Wisdom on Tycoon and Zeal on Empath',
      'scrap The Young Light',
      'gain The Prophet',
      'scrap Secret Order, Set Lay Doctrine and Repressed Faith',
    ])
    expect(steps(guild(state, 'red', THE_YOUNG_LIGHT), true).slice(1)).toEqual([
      'scrap The Prophet',
      'scrap Secret Order, Set Lay Doctrine and Repressed Faith',
    ])
  })

  it('failed: Set Lay Doctrine and Repressed Faith take the place of the edict and the law', () => {
    expect(steps(table(), false)).toEqual([
      'record that no ambition has an Ideal',
      'scrap the Ideals that are not on an ambition',
      'scrap The Prophet',
      'to-court-deck Secret Order',
      'edict Set Doctrine',
      'law Doctrinal Faith',
      'edict Set Lay Doctrine',
      'law Repressed Faith',
    ])
  })

  it('is applied, and said to be too late in a game begun before version 51', () => {
    expect([50, 51].map((version) => resolutionApplies('believer', 2, version))).toEqual([false, true])
    expect(notApplied('believer', 2)).toBe('not applied, as this game began before its cards were built')
  })
})
