/**
 * The Caretaker kept for Act II (Fate 5, `librarians.ts`), PR K5 of docs/29: offered to a player who
 * completed as the Caretaker; the setup, which gives Librarians, a card for the Summit and one more
 * Event card; the objective, by lore secured, given and held; Librarians' draw after a secure and
 * its Crisis; and Transfer Lore and Transfer Golem, with what each fate's lore does in the hands of
 * a player who was given it.
 */

import {
  ANCIENT_HOLDINGS,
  BOOK_OF_LIBERATION,
  CLAIMS_OF_NOBILITY,
  Continue as C,
  CourtPile,
  CardLocation,
  GOLEM_BEACON,
  GOLEM_HEARTH,
  GUILD_OVERSEERS,
  IMPERIAL_AUTHORITY,
  LIBRARIANS,
  Location,
  MERCHANT_LEAGUE,
  OATH_OF_PEACE,
  PEOPLES_HERO,
  PIRATE_HOARD,
  PLANET_HAMMER,
  REFUGEES,
  RULES_VERSION,
  ResourceSlot,
  SONG_OF_THE_BANNER,
  WELL_OF_EMPATHY,
  advance,
  applyExternal,
  attachedCards,
  contentsOf,
  courtCard,
  courtSlots,
  hasGuild,
  hasLore,
  isProtected,
  locationOf,
  move,
  moveAll,
  openSlots,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  securedCards,
  slotsOf,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CARETAKERS_EVENT,
  CARETAKER_ACT_TWO_OBJECTIVE,
  COURT_SCRAP,
  EVENT_CARDS,
  Favors,
  HEARTH,
  KNOWLEDGE_SET_FREE,
  campaignDeck,
  campaignOptions,
  campaignRegistry,
  campaignState,
  eventCardCount,
  fateInfo,
  fatesForSeats,
  favorsOf,
  forcedFrom,
  golemToken,
  golemsHeld,
  isBuilt,
  isEventCard,
  itemsFrom,
  loreDeck,
  nextFateOf,
  objectiveOf,
  notApplied,
  resolutionApplies,
  withCampaignState,
} from '../src/index.js'
import { COUNCIL_SLOT } from '../src/court.js'
import { CARETAKER_ACT_TWO } from '../src/librarians.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { FOR_A_BREAK, breakReady, preparePlanets } from '../src/planet-breaker.js'
import { lawInForce } from '../src/state.js'
import type { FateId } from '../src/state.js'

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
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Caretaker. */
function afterSetup(players = 3, rulesVersion?: number, seed = 5, others: Partial<Record<FactionId, FateId>> = {}): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, { yellow: 'caretaker', ...others }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** Exactly these lore cards held, with any of them taken out of the Court. */
function lore(state: GameState, held: Partial<Record<FactionId, readonly string[]>>): GameState {
  let { courtCards } = state
  for (const id of Object.values(held).flatMap((cards) => cards ?? [])) {
    if (courtCards.at.has(id)) courtCards = move(courtCards, id, CourtPile.lore())
  }
  return { ...state, courtCards, lores: held }
}

/** Act II with yellow the Caretaker kept and set up, each player with these lore cards and no Guild card but Librarians. */
function table(held: Partial<Record<FactionId, readonly string[]>> = {}, players = 3, others: Partial<Record<FactionId, FateId>> = {}): GameState {
  let state: GameState = { ...afterSetup(players, undefined, 5, others), act: 2, chapter: 1, round: 1 }
  let { courtCards } = state
  for (const f of state.factions) courtCards = moveAll(courtCards, [...contentsOf(courtCards, CourtPile.secured(f))], CourtPile.discard())
  state = withCampaignState(lore({ ...state, courtCards }, held), { objectives: {} })
  return CARETAKER_ACT_TWO.setUp(state, 'yellow', STOP).state
}

/** `card` in court slot `slot`, with `attached` attached to it. What was there is discarded. */
function inSlot(state: GameState, slot: number, card: string, ...attached: string[]): GameState {
  const { lores } = state
  let { courtCards } = state
  const put = (id: string, pile: string): void => {
    if (!courtCards.contents.has(pile)) courtCards = register(courtCards, pile)
    courtCards = courtCards.at.has(id) ? move(courtCards, id, pile) : place(courtCards, [id], pile)
  }
  const there = contentsOf(courtCards, CourtPile.slot(slot))[0]
  if (there !== undefined && there !== card) put(there, CourtPile.discard())
  put(card, CourtPile.slot(slot))
  for (const id of attached) put(id, CourtPile.attached(slot))
  return { ...state, courtCards, lores }
}

const guild = (state: GameState, faction: FactionId, ...cards: string[]): GameState => {
  let { courtCards } = state
  const pile = CourtPile.secured(faction)
  for (const id of cards) courtCards = courtCards.at.has(id) ? move(courtCards, id, pile) : place(courtCards, [id], pile)
  return { ...state, courtCards }
}

const topOfDeck = (state: GameState): string => contentsOf(state.courtCards, CourtPile.deck())[0]!
const cardIn = (state: GameState, slot: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(slot))[0]
const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')
const since = (before: GameState, after: RuleResult | GameState): string[] =>
  ('state' in after ? after.state : after).log.slice(before.log.length)
const secure = (state: GameState, faction: FactionId, slot = 1): RuleResult => run(state, { type: 'action/secure', faction, slot, then: STOP })
const ransack = (state: GameState, faction: FactionId, slot = 1): RuleResult =>
  run(state, { type: 'action/ransack', faction, slot, then: STOP })

const agents = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent')
/** `holder` holding `n` of `of`'s agents as Favors. */
function owed(state: GameState, holder: FactionId, of: FactionId, n: number): GameState {
  let { figures } = state
  for (const id of agents(state, of).slice(0, n)) figures = move(figures, id, Favors(holder))
  return { ...state, figures }
}
const favors = (state: GameState, holder: FactionId, of: FactionId): number =>
  favorsOf(state, holder).filter((id) => parseFigureId(id).color === of).length

const FARSEERS = 'bc17'
const ARMS_UNION = 'bc11'
const TOOL_PRIESTS = 'lore01'
const GALACTIC_RIFLES = 'lore02'
const SPRINTER_DRIVES = 'lore03'
const MIRROR_PLATING = 'lore04'

// --- keeping the fate ----------------------------------------------------------------------------

describe('a Caretaker who completed Act I', () => {
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }
  const asksYellow = (r: RuleResult): boolean => askedOf(r) === 'yellow' && asked(r)[0]!.type === 'campaign/choose-fate'

  it.each([2, 3, 4])('is offered the fate to keep, and Act II is set up with it, at %i players', (players) => {
    let r = endAct(afterSetup(players))
    while (!asksYellow(r)) r = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('caretaker')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'caretaker')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('caretaker')

    for (let i = 0; i < 80 && !(r.state.act === 2 && r.state.chapter > 0 && contentsOf(r.state.cards, CardLocation.hand('yellow')).length > 0); i++) {
      r = applyExternal(r, asked(r)[0]!, registry)
    }
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('caretaker')
    expect(marker(r.state)).toBe(CARETAKER_ACT_TWO_OBJECTIVE[players])
    expect(hasGuild(r.state, 'yellow', LIBRARIANS)).toBe(true)
    expect(lawInForce(r.state, KNOWLEDGE_SET_FREE)).toBe(true)
    // Golem Hearth comes too, and the act's own setup woke the Golems.
    expect(hasLore(r.state, 'yellow', GOLEM_HEARTH)).toBe(true)
    expect(campaignState(r.state).awakeGolems).toHaveLength(4)
    // The extra Event card was shuffled in with the chapter's deal.
    const dealt = [...r.state.cards.at.keys()].filter(isEventCard)
    expect(dealt.sort()).toEqual([...EVENT_CARDS.slice(0, eventCardCount(players)), CARETAKERS_EVENT])
  })

  it('is not, in a game recorded before the Caretaker was built for Act II', () => {
    const r = endAct(afterSetup(2, 26))
    expect(isBuilt('caretaker', 2, 26)).toBe(false)
    expect(isBuilt('caretaker', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('caretaker')
    expect(r.state.log.join('\n')).toContain('the Caretaker is not built for Act II')
  })
})

describe('the setup', () => {
  it('gives Librarians, adds the Summit card and sets the marker, and nothing else', () => {
    expect(CARETAKER_ACT_TWO_OBJECTIVE).toEqual({ 2: 7, 3: 8, 4: 9 })
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      const r = CARETAKER_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(marker(r.state)).toBe(CARETAKER_ACT_TWO_OBJECTIVE[players])
      expect(r.continue).toEqual(C.then(STOP))
      const { laws, objectives: _marker, ...rest } = campaignState(r.state)
      const { laws: _none, objectives: _was, ...was } = campaignState(before)
      expect(laws).toEqual([KNOWLEDGE_SET_FREE])
      expect(rest).toEqual(was)
      expect(locationOf(r.state.courtCards, LIBRARIANS)).toBe(CourtPile.secured('yellow'))
      expect(locationOf(r.state.cards, CARETAKERS_EVENT)).toBe(CardLocation.deck())
      expect({ ...r.state, ext: before.ext, log: before.log, courtCards: before.courtCards, cards: before.cards }).toEqual(before)
    }
  })

  it('tells the table of the Summit card and of the Event card', () => {
    const before = afterSetup()
    expect(since(before, CARETAKER_ACT_TWO.setUp(before, 'yellow', STOP)).slice(1, 4)).toEqual([
      'yellow gained Librarians',
      'Knowledge Set Free is in play: a Summit may move lore cards and Golems',
      'One more Event card is in the action deck from now on',
    ])
  })

  it('Librarians is a protected Relic Guild card', () => {
    expect(courtCard(LIBRARIANS)).toMatchObject({ kind: 'guild', name: 'Librarians', suit: 'Relic', keys: 0 })
    expect(isProtected(LIBRARIANS)).toBe(true)
  })

  it.each([
    [2, 3],
    [3, 3],
    [4, 4],
  ])('at %i players each later chapter is dealt from a deck with %i Event cards', (players, count) => {
    const before = afterSetup(players)
    expect(campaignDeck(before).filter(isEventCard)).toHaveLength(count - 1)
    let state = table({}, players)
    for (let chapter = 1; chapter <= 3; chapter++) {
      expect(campaignDeck(state).filter(isEventCard)).toHaveLength(count)
      state = run({ ...state, ruleChain: before.ruleChain }, { type: 'chapter/start' }).state
      expect([...state.cards.at.keys()].filter(isEventCard)).toHaveLength(count)
      expect(state.cards.at.has(CARETAKERS_EVENT)).toBe(true)
    }
  })

  it('has its information by act', () => {
    expect(fateInfo('caretaker', 1).objective).toBe('Find the Golems')
    expect(fateInfo('caretaker', 2)).toMatchObject({
      objective: "Collect the Galaxy's Knowledge",
      cards: [LIBRARIANS],
      summits: [{ id: KNOWLEDGE_SET_FREE, name: 'Knowledge Set Free' }],
    })
  })
})

// --- the objective ---------------------------------------------------------------------------------

describe('the objective', () => {
  it('is 2 for a lore card secured from the row, and for each one attached to the card secured', () => {
    const state = inSlot(table(), 1, TOOL_PRIESTS)
    const row = choose(secure(state, 'yellow'), 'Draw nothing')
    expect(marker(row.state)).toBe(8 - 2)
    expect(hasLore(row.state, 'yellow', TOOL_PRIESTS)).toBe(true)

    const attached = choose(secure(inSlot(table(), 1, ARMS_UNION, GALACTIC_RIFLES), 'yellow'), 'Draw nothing')
    expect(marker(attached.state)).toBe(8 - 2)
    expect(hasLore(attached.state, 'yellow', GALACTIC_RIFLES)).toBe(true)

    const both = secure(inSlot(table(), 1, TOOL_PRIESTS, GALACTIC_RIFLES), 'yellow')
    expect(marker(both.state)).toBe(8 - 4)
    expect(both.state.log.join('\n')).toContain('advanced their objective 4 for securing 2 lore cards')
  })

  it('counts a ransack, and one attached to the Imperial Council', () => {
    expect(marker(ransack(inSlot(table(), 1, TOOL_PRIESTS), 'yellow').state)).toBe(6)
    const council = withCampaignState(inSlot(table(), COUNCIL_SLOT, cardIn(table(), COUNCIL_SLOT)!, SPRINTER_DRIVES), { council: 'in session' })
    expect(marker(secure(council, 'yellow', COUNCIL_SLOT).state)).toBe(6)
  })

  it('counts Imperial Authority taken by an Outlaw, who buries it at once', () => {
    const state = withCampaignState(inSlot(table(), 1, IMPERIAL_AUTHORITY), { regents: ['red'] })
    const r = secure(state, 'yellow')
    expect(hasLore(r.state, 'yellow', IMPERIAL_AUTHORITY)).toBe(false)
    expect(marker(r.state)).toBe(6)
  })

  it('is nothing for a Guild card, for a rival, or in Act I', () => {
    expect(marker(secure(inSlot(table(), 1, ARMS_UNION), 'yellow').state)).toBe(8)
    expect(marker(secure(inSlot(table(), 1, TOOL_PRIESTS), 'red').state)).toBe(8)
    const actOne = inSlot(afterSetup(), 1, TOOL_PRIESTS)
    expect(marker(secure(actOne, 'yellow').state)).toBe(marker(actOne))
  })

  it("is 1 for each rival with fewer lore cards at a chapter's end", () => {
    const worth = (held: Partial<Record<FactionId, readonly string[]>>, players = 3) =>
      CARETAKER_ACT_TWO.onChapterEnd!(table(held, players), 'yellow')
    // The fate's own two count like any other.
    expect(worth({ yellow: [GOLEM_BEACON, GOLEM_HEARTH], red: [TOOL_PRIESTS] })).toEqual({ by: 2, why: '2 rivals with fewer lore cards' })
    expect(worth({ yellow: [GOLEM_BEACON, GOLEM_HEARTH], red: [TOOL_PRIESTS, GALACTIC_RIFLES] })).toEqual({
      by: 1,
      why: '1 rival with fewer lore cards',
    })
    expect(worth({ yellow: [TOOL_PRIESTS] }, 4)).toMatchObject({ by: 3 })
    expect(worth({ red: [TOOL_PRIESTS] })).toBeUndefined()
    expect(worth({})).toBeUndefined()
    // Lore attached to a Court card is nobody's.
    const attached = inSlot(table({ yellow: [TOOL_PRIESTS] }), 1, ARMS_UNION, GALACTIC_RIFLES, SPRINTER_DRIVES)
    expect(CARETAKER_ACT_TWO.onChapterEnd!(attached, 'yellow')).toMatchObject({ by: 2 })
  })
})

// --- Librarians ------------------------------------------------------------------------------------

describe('Librarians, after a secure', () => {
  it('draws a lore card at random and attaches it to the card that refilled the slot', () => {
    const state = inSlot(table(), 2, ARMS_UNION)
    const refill = topOfDeck(state)
    const deck = loreDeck(state)
    const r = secure(state, 'yellow', 2)
    expect(askedOf(r)).toBe('yellow')
    expect(asked(r).map((a) => a.type)).toEqual(['campaign/librarians-draw', 'action/skip'])
    expect(asked(r)[0]).toMatchObject({ slot: 2 })
    expect(prompt(r)).toContain(courtCard(refill).name)
    // Nothing is drawn, and so nothing is shown, until it is taken.
    expect(r.state.rng).toEqual(state.rng)

    const drawn = applyExternal(r, asked(r)[0]!, registry)
    expect(stopped(drawn)).toBe(true)
    expect(cardIn(drawn.state, 2)).toBe(refill)
    const [card] = attachedCards(drawn.state, 2)
    expect(deck).toContain(card)
    expect(loreDeck(drawn.state)).toEqual(deck.filter((id) => id !== card))
    expect(drawn.state.rng).not.toEqual(state.rng)
    expect(drawn.state.log.at(-1)).toBe(
      `yellow drew ${courtCard(card!).name} from the lore deck and attached it to ${courtCard(refill).name} (Librarians)`,
    )
    // It is nobody's yet, and whoever secures the card takes it: worth 2 to the Caretaker.
    expect(Object.values(drawn.state.lores).flat()).not.toContain(card)
    const taken = secure(drawn.state, 'yellow', 2)
    expect(hasLore(taken.state, 'yellow', card!)).toBe(true)
    expect(marker(taken.state)).toBe(8 - 2 * (courtCard(refill).kind === 'lore' ? 2 : 1))
  })

  it('may draw any card of the lore deck', () => {
    const base = inSlot(table(), 1, ARMS_UNION)
    const seen = new Set<string>()
    for (let seed = 0; seed < 60; seed++) {
      const r = secure({ ...base, rng: { ...base.rng, seed: seed * 7919 + 1 } }, 'yellow')
      seen.add(attachedCards(applyExternal(r, asked(r)[0]!, registry).state, 1)[0]!)
    }
    expect(seen.size).toBeGreaterThan(8)
  })

  it('may be declined, which changes nothing', () => {
    const state = inSlot(table(), 1, ARMS_UNION)
    const r = secure(state, 'yellow')
    const declined = choose(r, 'Draw nothing')
    expect(stopped(declined)).toBe(true)
    expect(declined.state.courtCards).toEqual(r.state.courtCards)
    expect(declined.state.rng).toEqual(state.rng)
  })

  it('is offered to any holder, after a ransack too, and to nobody else', () => {
    const state = inSlot(table(), 1, ARMS_UNION)
    expect(asked(ransack(state, 'yellow'))[0]!.type).toBe('campaign/librarians-draw')
    expect(stopped(secure(state, 'red'))).toBe(true)
    const redHolds = guild(state, 'red', LIBRARIANS)
    expect(askedOf(secure(redHolds, 'red'))).toBe('red')
    expect(stopped(secure(redHolds, 'yellow'))).toBe(true)
  })

  it('is not offered for the secure that took it', () => {
    const inCourt = inSlot(table(), 1, LIBRARIANS)
    const r = secure(inCourt, 'red')
    expect(hasGuild(r.state, 'red', LIBRARIANS)).toBe(true)
    expect(stopped(r)).toBe(true)
    const attached = inSlot(table(), 1, ARMS_UNION, LIBRARIANS)
    const both = secure(attached, 'yellow')
    expect([hasGuild(both.state, 'yellow', LIBRARIANS), hasGuild(both.state, 'yellow', ARMS_UNION)]).toEqual([true, true])
    expect(stopped(both)).toBe(true)
  })

  it('is not offered once the lore deck is empty', () => {
    const state = inSlot(table(), 1, ARMS_UNION)
    const none = lore(state, { red: loreDeck(state) })
    expect(loreDeck(none)).toEqual([])
    expect(stopped(secure(none, 'yellow'))).toBe(true)
    // The last one is still drawn.
    const [last, ...rest] = loreDeck(state)
    const one = secure(lore(state, { red: rest }), 'yellow')
    expect(attachedCards(applyExternal(one, asked(one)[0]!, registry).state, 1)).toEqual([last])
  })

  it('nor with no card to refill the slot, nor after the Imperial Council, whose slot is not refilled', () => {
    const state = inSlot(table(), 1, ARMS_UNION)
    const empty = { ...state, courtCards: moveAll(state.courtCards, [...contentsOf(state.courtCards, CourtPile.deck())], CourtPile.discard()) }
    expect(stopped(secure(empty, 'yellow'))).toBe(true)
    const council = secure(withCampaignState(state, { council: 'in session' }), 'yellow', COUNCIL_SLOT)
    expect(campaignState(council.state).councilSecuredBy).toBe('yellow')
    expect(stopped(council)).toBe(true)
  })

  it("comes after a Vox card's text, on the card that refilled the slot", () => {
    // Council Intrigue moves its securer's agents first, and is buried under the deck.
    const state = inSlot(table(), 1, 'cc12')
    const refill = topOfDeck(state)
    let r = secure(state, 'yellow')
    for (let i = 0; i < 10 && asked(r)[0]!.type !== 'campaign/librarians-draw'; i++) r = applyExternal(r, asked(r).at(-1)!, registry)
    expect(campaignState(r.state).council).toBe('in session')
    expect(asked(r)[0]).toMatchObject({ type: 'campaign/librarians-draw', slot: 1 })
    expect(cardIn(r.state, 1)).toBe(refill)
  })

  it('and after the search of Guild Overseers', () => {
    const state = inSlot(table({}, 3, { red: 'advocate' }), 1, GUILD_OVERSEERS)
    const r = secure(state, 'yellow')
    expect(asked(r).some((a) => a.type === 'campaign/overseers-take')).toBe(true)
    const found = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(found)[0]!.type).toBe('campaign/librarians-draw')
  })

  it('is not offered where the refill has left the Court by then', () => {
    const state = table()
    const gone = run(state, { type: 'campaign/librarians', faction: 'yellow', card: topOfDeck(state), then: STOP })
    expect(stopped(gone)).toBe(true)
  })
})

describe("Librarians' Crisis", () => {
  /** The Fate Crises from the last Blight Crisis on, in initiative order from yellow. */
  const crises = (state: GameState): RuleResult =>
    run(
      withCampaignState(
        { ...state, initiativeOrder: ['yellow', 'red', 'blue'] },
        { lastEvent: { chapter: 1, round: 1, roller: 'yellow', outcome: 'crises', cluster: 1, symbol: 'Arrow' } },
      ),
      { type: 'campaign/blight-crisis', systems: [], at: 1, of: 0, then: STOP },
    )
  /** The Court cards one may be attached to: the Imperial Council, In Session at setup, and the row. */
  const COURT = [COUNCIL_SLOT, ...courtSlots(3)]

  it('has its holder attach it to a Court card, and whoever secures that takes it', () => {
    const state = inSlot(table(), 2, ARMS_UNION)
    const r = crises(state)
    expect(askedOf(r)).toBe('yellow')
    expect(asked(r).map((a) => [a.type, a['slot']])).toEqual(COURT.map((n) => ['campaign/librarians-attach', n]))
    const done = choose(r, 'Attach Librarians to Arms Union')
    expect(prompt(done)).toBe('The Fate Crisis: Librarians')
    expect(attachedCards(done.state, 2)).toEqual([LIBRARIANS])
    expect(hasGuild(done.state, 'yellow', LIBRARIANS)).toBe(false)
    const rival = secure(done.state, 'red', 2)
    expect(securedCards(rival.state, 'red')).toEqual(expect.arrayContaining([ARMS_UNION, LIBRARIANS]))
  })

  it('leaves out a card with one attached, unless every card has one', () => {
    const state = inSlot(table(), 2, ARMS_UNION, TOOL_PRIESTS)
    expect(asked(crises(state)).map((a) => a['slot'])).toEqual(COURT.filter((n) => n !== 2))
    const spare = [...loreDeck(state)]
    let full = state
    for (const n of COURT) if (n !== 2) full = inSlot(full, n, cardIn(full, n)!, spare.pop()!)
    const r = crises(full)
    expect(asked(r).map((a) => a['slot'])).toEqual(COURT)
    expect(attachedCards(choose(r, 'Attach Librarians to Arms Union').state, 2)).toEqual([TOOL_PRIESTS, LIBRARIANS])
  })

  it('may be the Imperial Council, and its securer takes Librarians', () => {
    const state = withCampaignState(table(), { council: 'in session' })
    const r = choose(crises(state), 'Attach Librarians to Imperial Council')
    expect(attachedCards(r.state, COUNCIL_SLOT)).toEqual([LIBRARIANS])
    const taken = secure(r.state, 'blue', COUNCIL_SLOT)
    expect(hasGuild(taken.state, 'blue', LIBRARIANS)).toBe(true)
  })

  it('is one of the Fate Crises the round counts, with those after it still to come', () => {
    const r = crises(guild(table({ red: [GOLEM_HEARTH] }), 'blue', MERCHANT_LEAGUE))
    const first = applyExternal(r, asked(r)[0]!, registry)
    expect(campaignState(first.state).step).toMatchObject({ card: LIBRARIANS, holder: 'yellow', at: 1, of: 3 })
    const second = applyExternal(first, asked(first)[0]!, registry)
    expect(campaignState(second.state).step).toMatchObject({ card: GOLEM_HEARTH, holder: 'red', at: 2, of: 3 })
    const third = applyExternal(second, asked(second)[0]!, registry)
    expect(campaignState(third.state).step).toMatchObject({ card: MERCHANT_LEAGUE, holder: 'blue', at: 3, of: 3 })
  })

  it('has none once it is attached', () => {
    const attached = choose(crises(inSlot(table(), 2, ARMS_UNION)), 'Attach Librarians to Arms Union')
    const again = crises({ ...attached.state, ruleChain: table().ruleChain })
    expect(asked(again).some((a) => a.type === 'campaign/librarians-attach')).toBe(false)
  })
})

// --- Knowledge Set Free ------------------------------------------------------------------------------

const called = (state: GameState, caller: FactionId): RuleResult => run(state, { type: 'campaign/summit-call', faction: caller, then: STOP })
const deal = (r: RuleResult, rival: FactionId, ...items: string[]): RuleResult => {
  let next = choose(r, `Offer ${rival} a deal`)
  for (const item of items) next = choose(next, item)
  return choose(choose(next, `Offer the deal to ${rival}`), 'Accept the deal')
}
/** The floor passed on until it is `faction`'s. */
const floorOf = (r: RuleResult, faction: FactionId): RuleResult => {
  let next = r
  while (askedOf(next) !== faction) next = choose(next, 'Pass')
  return next
}
/** `by` and `rival` having done a deal of these actions, by their labels, in a Summit `by` called. */
const dealt = (state: GameState, by: FactionId, rival: FactionId, ...items: string[]): RuleResult =>
  deal(choose(called(state, by), 'Open the Negotiations'), rival, ...items)

const golem = (state: GameState, kind: 'warrior' | 'protector' | 'seeker' | 'harvester', at: string, awake = true): GameState => {
  const token = golemToken(kind)
  const held = campaignState(state).awakeGolems.filter((g) => g !== token)
  return withCampaignState({ ...state, resources: move(state.resources, token, at) }, { awakeGolems: awake ? [...held, token] : held })
}

describe('Transfer Lore', () => {
  it('is there to take only with Knowledge Set Free in play, for any lore card, and is never forced', () => {
    const state = owed(table({ red: [TOOL_PRIESTS, IMPERIAL_AUTHORITY] }), 'blue', 'red', 3)
    const cards = (s: GameState): unknown[] => itemsFrom(s, 'red', 'blue').filter((i) => i.kind === 'lore')
    expect(cards(state)).toEqual([
      { kind: 'lore', from: 'red', to: 'blue', card: TOOL_PRIESTS },
      { kind: 'lore', from: 'red', to: 'blue', card: IMPERIAL_AUTHORITY },
    ])
    expect(cards(withCampaignState(state, { laws: undefined }))).toEqual([])
    const forced = forcedFrom(called(state, 'blue').state, 'blue', 'red')
    expect(forced.length).toBeGreaterThan(0)
    expect(forced.some(({ item }) => item.kind === 'lore')).toBe(false)
  })

  it('moves the card, asks nobody else, and pays the Caretaker 1 for one a rival gave them', () => {
    const state = table({ red: [TOOL_PRIESTS, GALACTIC_RIFLES] })
    const r = dealt(state, 'red', 'yellow', 'red gives yellow Tool Priests', 'red gives yellow Galactic Rifles')
    expect(r.state.lores).toMatchObject({ red: [], yellow: [TOOL_PRIESTS, GALACTIC_RIFLES] })
    expect(marker(r.state)).toBe(8 - 2)
    expect(askedOf(r)).toBe('yellow')
    // A rival is paid nothing.
    expect(marker(dealt(state, 'red', 'blue', 'red gives blue Tool Priests').state)).toBe(8)
  })

  it('pays nothing for one the Caretaker gave that rival in the same Summit, and pays again in the next', () => {
    const state = table({ yellow: [TOOL_PRIESTS] })
    let r = dealt(state, 'yellow', 'red', 'yellow gives red Tool Priests')
    expect(marker(r.state)).toBe(8)
    r = deal(floorOf(r, 'red'), 'yellow', 'red gives yellow Tool Priests')
    expect(r.state.lores['yellow']).toEqual([TOOL_PRIESTS])
    expect(marker(r.state)).toBe(8)
    // In a Summit of its own, it is a gift.
    const next = { ...withCampaignState(r.state, { summit: undefined }), lores: { red: [TOOL_PRIESTS] }, ruleChain: state.ruleChain }
    expect(marker(dealt(next, 'red', 'yellow', 'red gives yellow Tool Priests').state)).toBe(7)
  })

  it('pays for one that came to them by way of another rival', () => {
    let r = dealt(table({ yellow: [TOOL_PRIESTS] }), 'yellow', 'red', 'yellow gives red Tool Priests')
    r = deal(floorOf(r, 'red'), 'blue', 'red gives blue Tool Priests')
    r = deal(floorOf(r, 'blue'), 'yellow', 'blue gives yellow Tool Priests')
    expect(marker(r.state)).toBe(7)
  })

  it('a deal gives each lore card once, so cannot pass one on, and any may be taken back out', () => {
    const state = table({ red: [TOOL_PRIESTS], yellow: [MIRROR_PLATING] })
    let r = choose(choose(called(state, 'red'), 'Open the Negotiations'), 'Offer yellow a deal')
    r = choose(r, 'red gives yellow Tool Priests')
    expect(labels(r)).toContain(`yellow gives red ${courtCard(MIRROR_PLATING).name}`)
    expect(labels(r).filter((l) => l.includes('Tool Priests'))).toEqual(['Take back: red gives yellow Tool Priests'])
    r = choose(r, 'Take back: red gives yellow Tool Priests')
    expect(labels(r)).toContain('red gives yellow Tool Priests')
  })

  it('keeps no count of lore in a Summit that gave none', () => {
    const state = table({ red: [TOOL_PRIESTS] })
    expect(campaignState(called(state, 'red').state).summit).not.toHaveProperty('lores')
    expect(campaignState(dealt(state, 'red', 'blue', 'red gives blue Tool Priests').state).summit?.lores).toEqual([`red>blue:${TOOL_PRIESTS}`])
  })
})

describe("a lore card in another player's hands", () => {
  const give = (state: GameState, card: string, from: FactionId = 'red', to: FactionId = 'blue'): RuleResult =>
    dealt(state, from, to, `${from} gives ${to} ${courtCard(card).name}`)

  it('Ancient Holdings takes what is in its slot with it', () => {
    let state = table({ red: [ANCIENT_HOLDINGS] })
    const relic = contentsOf(state.resources, ResourceSlot.supply('Relic'))[0]!
    state = { ...state, resources: move(state.resources, relic, ResourceSlot.cardSlot('red', ANCIENT_HOLDINGS)) }
    const r = give(state, ANCIENT_HOLDINGS)
    expect(locationOf(r.state.resources, relic)).toBe(ResourceSlot.cardSlot('blue', ANCIENT_HOLDINGS))
    expect(slotsOf(r.state, 'blue')).toContain(ResourceSlot.cardSlot('blue', ANCIENT_HOLDINGS))
    expect(slotsOf(r.state, 'red')).not.toContain(ResourceSlot.cardSlot('red', ANCIENT_HOLDINGS))
  })

  it("the Golem Hearth takes its Golems, and its Crisis is its new holder's", () => {
    const state = golem(golem(table({ yellow: [GOLEM_HEARTH] }), 'warrior', HEARTH), 'seeker', HEARTH, false)
    const r = give(state, GOLEM_HEARTH, 'yellow', 'red')
    expect(golemsHeld(r.state, 'yellow')).toEqual([])
    expect([...golemsHeld(r.state, 'red')].sort()).toEqual([golemToken('seeker'), golemToken('warrior')].sort())
  })

  it('Oath of Peace is scrapped by anyone but the Peacekeeper', () => {
    const peace = (to: FactionId, state: GameState): RuleResult => give(state, OATH_OF_PEACE, 'red', to)
    const state = withCampaignState(table({ red: [OATH_OF_PEACE] }), { fates: { red: 'peacekeeper', yellow: 'caretaker', blue: 'pirate' } })
    const r = peace('blue', state)
    expect(Object.values(r.state.lores).flat()).not.toContain(OATH_OF_PEACE)
    expect(locationOf(r.state.courtCards, OATH_OF_PEACE)).toBe(COURT_SCRAP)
    expect(r.state.log).toContain('blue is not the Peacekeeper: Oath of Peace was scrapped')
    // Given to the Caretaker it is still a lore card given, and is worth 1 before it goes.
    expect(marker(peace('yellow', state).state)).toBe(7)
  })

  it('Imperial Authority is buried by an Outlaw, and kept by a Regent, one made by the same deal too', () => {
    const base = table({ red: [IMPERIAL_AUTHORITY] })
    const outlaw = withCampaignState(base, { regents: ['red', 'yellow'], firstRegent: 'red' })
    const buried = give(outlaw, IMPERIAL_AUTHORITY)
    expect(Object.values(buried.state.lores).flat()).not.toContain(IMPERIAL_AUTHORITY)
    expect(locationOf(buried.state.courtCards, IMPERIAL_AUTHORITY)).toBe(CourtPile.deck())
    const regent = give(withCampaignState(base, { regents: ['red', 'blue'], firstRegent: 'red' }), IMPERIAL_AUTHORITY)
    expect(regent.state.lores['blue']).toEqual([IMPERIAL_AUTHORITY])
    const invited = dealt(outlaw, 'red', 'blue', 'red gives blue Imperial Authority', 'red invites blue into the Empire')
    expect(invited.state.lores['blue']).toEqual([IMPERIAL_AUTHORITY])
  })

  describe('the Planet Hammer', () => {
    const hammer = (): GameState => {
      let state = table({ red: [PLANET_HAMMER] }, 3, {})
      state = guild(state, 'blue', REFUGEES[0]!, FARSEERS)
      return withCampaignState(state, { hammer: { planetBreaker: 'red', fragments: [] } })
    }

    it("has its new holder scrap their Refugees, and nobody else's", () => {
      const r = give(hammer(), PLANET_HAMMER)
      expect(securedCards(r.state, 'blue')).toEqual([FARSEERS])
      expect(locationOf(r.state.courtCards, REFUGEES[0]!)).toBe(COURT_SCRAP)
      expect(securedCards(give(hammer(), PLANET_HAMMER, 'red', 'yellow').state, 'blue')).toContain(REFUGEES[0])
    })

    it("Prepares and Breaks for whoever holds it, and only the Planet Breaker's own break moves their marker", () => {
      const broke = (holder: FactionId): RuleResult => {
        let state = withCampaignState(lore(hammer(), { [holder]: [PLANET_HAMMER] }), { objectives: { red: 12, yellow: 8 }, regents: [] })
        const other = holder === 'red' ? 'blue' : 'red'
        // A planet the holder does not control yet: it is cleared, and two of their ships put there.
        const planet = state.board.systems.find((s) => !system(s).isGate && !preparePlanets(state, holder).includes(s))
        let { figures } = state
        for (const id of contentsOf(figures, Location.system(planet!))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
        const ships = contentsOf(figures, Location.reserve(holder)).filter((id) => parseFigureId(id).piece === 'Ship')
        state = { ...state, figures: moveAll(figures, ships.slice(0, 2), Location.system(planet!)) }
        expect(preparePlanets(state, other)).toEqual([])
        expect(preparePlanets(state, holder)).toContain(planet)
        state = run(state, { type: 'campaign/planet-breaker-prepare', faction: holder, system: planet!, then: STOP }).state
        expect(campaignState(state).hammer?.token).toBe(planet)
        state = { ...state, usedThisTurn: [], ruleChain: table().ruleChain }
        expect([breakReady(state, holder), breakReady(state, other)]).toEqual([true, false])
        const r = run(state, { type: 'campaign/planet-breaker-rivals', faction: holder, system: planet!, rivals: [], then: STOP })
        expect(campaignState(r.state).hammer?.broken).toEqual([planet])
        return r
      }
      expect(objectiveOf(broke('red').state, 'red')).toBe(12 - FOR_A_BREAK)
      expect(objectiveOf(broke('blue').state, 'red')).toBe(12)
    })
  })

  it.each([
    ['Book of Liberation', BOOK_OF_LIBERATION],
    ['Golem Beacon', GOLEM_BEACON],
    ["People's Hero", PEOPLES_HERO],
    ['Song of the Banner', SONG_OF_THE_BANNER],
    ['the Pirate Hoard', PIRATE_HOARD],
    ['the Well of Empathy', WELL_OF_EMPATHY],
    ['Claims of Nobility', CLAIMS_OF_NOBILITY],
  ])('%s is simply its new holder\'s, and play goes on', (_name, card) => {
    const r = give(table({ red: [card] }), card)
    expect(r.state.lores).toMatchObject({ red: [], blue: [card] })
    expect(asked(r).map((a) => a.type)).toContain('campaign/summit-pass')
  })
})

describe('Transfer Golem', () => {
  const slot = (state: GameState, f: FactionId, n = 0): string => slotsOf(state, f)[n]!

  it('is there to take only with Knowledge Set Free in play, from a slot, the Hearth and Ancient Holdings', () => {
    let state = table({ yellow: [GOLEM_HEARTH, ANCIENT_HOLDINGS] })
    state = golem(state, 'warrior', slot(state, 'yellow'))
    state = golem(state, 'protector', HEARTH)
    state = golem(state, 'seeker', ResourceSlot.cardSlot('yellow', ANCIENT_HOLDINGS))
    const golems = itemsFrom(state, 'yellow', 'red').flatMap((i) => (i.kind === 'golem' ? [i.golem] : []))
    expect([...golems].sort()).toEqual([golemToken('protector'), golemToken('seeker'), golemToken('warrior')].sort())
    expect(itemsFrom(withCampaignState(state, { laws: undefined }), 'yellow', 'red').some((i) => i.kind === 'golem')).toBe(false)
    // The Harvester is on the map, or nobody's to give.
    expect(golems).not.toContain(golemToken('harvester'))

    for (const [kind, label] of [
      ['warrior', 'the Awake Warrior Golem'],
      ['protector', 'the Awake Protector Golem'],
      ['seeker', 'the Awake Seeker Golem'],
    ] as const) {
      const r = dealt(state, 'yellow', 'red', `yellow gives red ${label}`)
      expect(golemsHeld(r.state, 'red')).toEqual([golemToken(kind)])
      expect(golemsHeld(r.state, 'yellow')).toHaveLength(2)
    }
  })

  it('keeps its side, and a Sleeping one is not named', () => {
    let state = table()
    state = golem(state, 'warrior', slot(state, 'red'), false)
    const r = dealt(state, 'red', 'blue', 'red gives blue a Sleeping Golem')
    expect(golemsHeld(r.state, 'blue')).toEqual([golemToken('warrior')])
    expect(campaignState(r.state).awakeGolems).not.toContain(golemToken('warrior'))
    expect(since(state, r).join('\n')).not.toMatch(/Warrior/)
  })

  it('goes onto the Golem Hearth of a player who holds it, and else into a slot', () => {
    let state = table({ yellow: [GOLEM_HEARTH] })
    state = golem(state, 'warrior', slot(state, 'red'))
    const hearth = dealt(state, 'red', 'yellow', 'red gives yellow the Awake Warrior Golem')
    expect(locationOf(hearth.state.resources, golemToken('warrior'))).toBe(HEARTH)
    const open = dealt(state, 'red', 'blue', 'red gives blue the Awake Warrior Golem')
    expect(slotsOf(open.state, 'blue')).toContain(locationOf(open.state.resources, golemToken('warrior')))
    // It is no gift of a resource or of lore, so it moves no marker.
    expect(marker(hearth.state)).toBe(8)
  })

  it('waits for room where its new holder has no open slot, as a resource does', () => {
    let state = table()
    state = golem(state, 'warrior', slot(state, 'red'))
    let { resources } = state
    for (const s of openSlots(resources, slotsOf(state, 'blue'))) resources = move(resources, contentsOf(resources, ResourceSlot.supply('Fuel'))[0]!, s)
    state = { ...state, resources }
    const r = dealt(state, 'red', 'blue', 'red gives blue the Awake Warrior Golem')
    expect(askedOf(r)).toBe('blue')
    expect(asked(r).some((a) => a.type.startsWith('resources/arrange'))).toBe(true)
    expect(locationOf(r.state.resources, golemToken('warrior'))).toBe(ResourceSlot.overflow('blue'))
  })

  it("is forced for its slot's raid cost, or 2 on the Golem Hearth", () => {
    let state = table({ red: [GOLEM_HEARTH, ANCIENT_HOLDINGS] })
    state = golem(state, 'protector', HEARTH)
    state = golem(state, 'seeker', ResourceSlot.cardSlot('red', ANCIENT_HOLDINGS))
    const costs = (held: number): Record<string, number> => {
      const s = called(owed(state, 'blue', 'red', held), 'blue').state
      return Object.fromEntries(forcedFrom(s, 'blue', 'red').flatMap(({ item, cost }) => (item.kind === 'golem' ? [[item.golem, cost]] : [])))
    }
    expect(costs(4)).toEqual({ [golemToken('protector')]: 2, [golemToken('seeker')]: 4 })
    expect(costs(3)).toEqual({ [golemToken('protector')]: 2 })
    expect(costs(1)).toEqual({})

    const r = choose(called(owed(state, 'blue', 'red', 3), 'blue'), 'Return Favors to red (3 held)')
    const taken = choose(r, 'red gives blue the Awake Protector Golem (2 Favors)')
    expect(golemsHeld(taken.state, 'blue')).toEqual([golemToken('protector')])
    expect(favors(taken.state, 'blue', 'red')).toBe(1)
  })

  it('lists two Sleeping Golems of one player once, the cheaper to raid first, and both may go in a deal', () => {
    // 2 on the Hearth, and 4 on Ancient Holdings.
    let state = table({ red: [GOLEM_HEARTH, ANCIENT_HOLDINGS] })
    state = golem(golem(state, 'seeker', ResourceSlot.cardSlot('red', ANCIENT_HOLDINGS), false), 'protector', HEARTH, false)
    let r = choose(choose(called(state, 'red'), 'Open the Negotiations'), 'Offer blue a deal')
    const sleeping = (of: RuleResult): Action[] => asked(of).filter((a) => a['label'] === 'red gives blue a Sleeping Golem')
    expect(sleeping(r).map((a) => (a['item'] as { golem: string }).golem)).toEqual([golemToken('protector')])
    r = choose(r, 'red gives blue a Sleeping Golem')
    expect(sleeping(r).map((a) => (a['item'] as { golem: string }).golem)).toEqual([golemToken('seeker')])
    r = choose(r, 'red gives blue a Sleeping Golem')
    expect(sleeping(r)).toEqual([])
    // Either may come back out.
    expect(labels(r).filter((l) => l.startsWith('Take back'))).toHaveLength(2)
    expect(golemsHeld(choose(choose(r, 'Offer the deal to blue'), 'Accept the deal').state, 'blue')).toHaveLength(2)
  })
})

// --- the Resolution card ------------------------------------------------------------------------------

describe('the Resolution card', () => {
  it('adds the Golem Worship cards, or returns the discarded Unstable cards, applied from the version that built Act III', () => {
    const state = table()
    expect(CARETAKER_ACT_TWO.resolve!(state, 'yellow', true)).toEqual([
      { kind: 'to-court-deck', cards: ['f05-17', 'f05-18', 'f05-19'], named: 'the 3 Golem Worship cards' },
    ])
    let { courtCards } = state
    courtCards = place(courtCards, ['f05-08', 'f05-10'], CourtPile.discard())
    courtCards = place(courtCards, ['f05-09'], CourtPile.deck())
    const failed = CARETAKER_ACT_TWO.resolve!({ ...state, courtCards }, 'yellow', false)
    expect(failed.map((e) => [e.kind, 'cards' in e ? e.cards : []])).toEqual([
      ['scrap', ['f05-17', 'f05-18', 'f05-19']],
      ['to-court-deck', ['f05-08', 'f05-10']],
    ])
    expect([53, 54].map((version) => resolutionApplies('caretaker', 2, version))).toEqual([false, true])
    expect(notApplied('caretaker', 2)).toBe('not applied, as this game began before its cards were built')
  })
})
