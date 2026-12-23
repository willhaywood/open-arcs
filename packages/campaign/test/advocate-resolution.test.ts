/**
 * The Advocate's Act I Resolution card (f04-04), applied from rules version 13 (docs/27 section 7),
 * and the cards it carries into Act II.
 *
 * Completed: Guild Overseers, the 5 Liaisons and Diplomatic Fiasco go into the Court deck, and
 * Guild Struggle is scrapped. Failed: Guild Overseers goes into the Court deck; for each suit in
 * which the Advocate holds more Guild cards than each rival, that Liaison goes into the Court deck,
 * and the others are scrapped; Diplomatic Fiasco is scrapped, and Guild Struggle goes into the
 * Court deck.
 *
 * Material Liaisons: "When you Copy to build, you may gain 1 Material. Prelude: You may attach this
 * card to a Court card that has no agents on it, to declare Tycoon." The errata adds: do not place
 * the zero marker. The other four name move and Fuel, battle and Weapon, secure and Relic,
 * influence and Psionic, and Tycoon, Warlord, Keeper and Empath.
 *
 * Guild Overseers: "When Secured: search the Court deck and the Court discard pile and take any 1
 * Guild card. If the deck was searched, shuffle it."
 *
 * Guild Struggle: "Crisis: in turn order, each player gives 1 Guild card to the player on their
 * left. It may not be the card they were just given. Bury this card. When Secured: you may steal 1
 * Guild card from a Rival. Then shuffle all Guild cards in the Court discard pile into the Court
 * deck. Bury this card."
 */

import {
  Continue as C,
  CourtPile,
  FUEL_LIAISONS,
  GUILD_OVERSEERS,
  Location,
  MATERIAL_LIAISONS,
  PSIONIC_LIAISONS,
  RELIC_LIAISONS,
  WEAPONS_LIAISONS,
  advance,
  applyExternal,
  attachedTo,
  contentsOf,
  courtSlots,
  hasGuild,
  locationOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  startGame,
  takeBackLock,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RoundPlay, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry, campaignState, fatesForSeats, withCampaignState } from '../src/index.js'
import { COURT_SCRAP } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { hasCrisis } from '../src/steps.js'

import { readOn, rolled } from './read-on.js'

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const run = (state: GameState, action: Action): RuleResult => readOn(advance(stoppable(state), action, registry), registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return readOn(advance(r.state, pick, registry), registry)
}

const DIPLOMATIC_FIASCO = 'f04-10'
const GUILD_STRUGGLE = 'f04-11'
const LIAISON_IDS = [MATERIAL_LIAISONS, FUEL_LIAISONS, WEAPONS_LIAISONS, RELIC_LIAISONS, PSIONIC_LIAISONS]

/** A game after setup, under `rulesVersion` or the newest rules. Yellow is the Advocate. */
function afterSetup(rulesVersion?: number, seats: readonly FactionId[] = ['red', 'yellow', 'blue']): GameState {
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats, { yellow: 'advocate' }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The last chapter's win check, with the Advocate's marker on `marker`: 0 completes it. */
function endAct(state: GameState, marker: number): GameState {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, yellow: marker } },
  )
  return advance(last, { type: 'ambition/check-win' }, registry).state
}

const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const cardIn = (state: GameState, slot: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(slot))[0]
const deck = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())

/** `card` held by `faction`, as a secured Guild card. */
function holding(state: GameState, faction: FactionId, ...cards: string[]): GameState {
  let courtCards = state.courtCards
  for (const card of cards) {
    if (!courtCards.at.has(card)) courtCards = place(courtCards, [card], CourtPile.deck())
    courtCards = move(courtCards, card, CourtPile.secured(faction))
  }
  return { ...state, courtCards }
}

/** The row made `cards`, left to right, the cards it held back in the deck. */
function withRow(state: GameState, cards: readonly string[]): GameState {
  let courtCards = state.courtCards
  for (const id of cards) if (!courtCards.at.has(id)) courtCards = place(courtCards, [id], CourtPile.deck())
  const slots = courtSlots(state.factions.length)
  for (const n of slots) {
    for (const id of contentsOf(courtCards, CourtPile.slot(n))) courtCards = move(courtCards, id, CourtPile.deck())
  }
  cards.forEach((id, i) => {
    courtCards = move(courtCards, id, CourtPile.slot(slots[i]!))
  })
  return { ...state, courtCards }
}

/** `n` of `faction`'s agents onto court slot `slot`. */
function agentsTo(state: GameState, faction: FactionId, slot: number, n = 1): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}

/** `ids` discarded from wherever they are, in order. */
const discarding = (state: GameState, ...ids: string[]): GameState => ({
  ...state,
  courtCards: ids.reduce((t, id) => move(t, id, CourtPile.discard()), state.courtCards),
})

// --- the Resolution card -------------------------------------------------------------------------

describe("the Advocate's Resolution card (f04-04)", () => {
  it('completed: Guild Overseers, the 5 Liaisons and Diplomatic Fiasco go to the Court deck, and Guild Struggle is scrapped', () => {
    const out = endAct(afterSetup(), 0)
    for (const card of [GUILD_OVERSEERS, ...LIAISON_IDS, DIPLOMATIC_FIASCO]) expect(at(out, card), card).toBe(CourtPile.deck())
    expect(at(out, GUILD_STRUGGLE)).toBe(COURT_SCRAP)
  })

  it('failed: the Liaison of each suit the Advocate held most of goes in with Guild Overseers and Guild Struggle', () => {
    // Yellow holds two Material Guild cards and no rival holds one; nobody holds the most Relic,
    // as Guild Overseers left first.
    const out = endAct(holding(afterSetup(), 'yellow', 'bc02', 'bc05'), 3)
    for (const card of [GUILD_OVERSEERS, MATERIAL_LIAISONS, GUILD_STRUGGLE]) expect(at(out, card), card).toBe(CourtPile.deck())
    for (const card of [RELIC_LIAISONS, DIPLOMATIC_FIASCO]) expect(at(out, card), card).toBe(COURT_SCRAP)
    for (const card of LIAISON_IDS) expect([CourtPile.deck(), COURT_SCRAP], card).toContain(at(out, card))
  })

  it('failed, holding the most of no suit: all five Liaisons are scrapped', () => {
    // Under 13: from 14 the Steward seated here resolves first, and failed, their Dealmakers goes
    // to the Court deck, which leaves the Advocate the most Psionic (docs/27 section 8).
    const out = endAct(afterSetup(13), 3)
    for (const card of LIAISON_IDS) expect(at(out, card), card).toBe(COURT_SCRAP)
    expect(out.log.some((l) => l.includes('scrap the 5 Liaisons, holding the most Guild cards of no suit'))).toBe(true)
  })

  it('a game recorded under rules version 12 applies nothing, and says why', () => {
    const out = endAct(afterSetup(12), 0)
    for (const card of [...LIAISON_IDS, DIPLOMATIC_FIASCO, GUILD_STRUGGLE]) expect(at(out, card), card).toBeUndefined()
    expect(out.log).toContain("yellow's Resolution: not applied, as this game began before its cards were built")
  })

  it('the two Vox cards have a Crisis', () => {
    expect(hasCrisis(DIPLOMATIC_FIASCO)).toBe(true)
    expect(hasCrisis(GUILD_STRUGGLE)).toBe(true)
  })
})

// --- the Liaisons: the Copy gain -----------------------------------------------------------------

/** Red led Administration; blue played after them as `kind`, holding Psionic Liaisons. */
function after(kind: RoundPlay['kind'], card = PSIONIC_LIAISONS): GameState {
  const state = holding(afterSetup(), 'blue', card)
  return {
    ...state,
    lead: { faction: 'red', cardId: 'Administration-5', suit: 'Administration', strength: 5, pips: 3, zeroed: false },
    roundPlays: [
      { faction: 'red', cardId: 'Administration-5', kind: 'lead' },
      { faction: 'blue', cardId: 'Construction-2', kind },
    ],
    current: 'blue',
  }
}

/** Blue's pip menu: `done` of `total` spent, on Administration. */
const pips = (state: GameState, done = 0, total = 1): RuleResult =>
  run(state, { type: 'turn/pips', faction: 'blue', suit: 'Administration', done, total })

/** An Influence taken from the pip menu, onto the first Court card. */
function influence(menu: RuleResult): RuleResult {
  const onto = choose(menu, 'Influence')
  const slot = asked(onto).find((a) => a.type === 'action/influence')
  if (slot === undefined) throw new Error(`no card to influence: ${labels(onto).join(' | ')}`)
  return readOn(advance(onto.state, slot, registry), registry)
}

const gainAsked = (r: RuleResult): boolean => asked(r).some((a) => a.type === 'campaign/liaison-take')

describe('the Liaisons, when their holder Copies (f04-05 to f04-09)', () => {
  it('Psionic Liaisons: a Copy spent to influence may gain 1 Psionic', () => {
    const r = influence(pips(after('copy')))
    expect(gainAsked(r)).toBe(true)
    expect(labels(r)).toEqual(['Gain 1 Psionic', 'Gain nothing'])
    const gained = choose(r, 'Gain 1 Psionic')
    expect(gained.state.log).toContain('blue gained 1 Psionic (Psionic Liaisons)')
  })

  it('may gain nothing', () => {
    const r = choose(influence(pips(after('copy'))), 'Gain nothing')
    expect(r.state.log.some((l) => l.includes('(Psionic Liaisons)'))).toBe(false)
  })

  it('gains nothing on a Pivot or a Surpass, for another action, or with another pip', () => {
    expect(gainAsked(influence(pips(after('pivot'))))).toBe(false)
    expect(gainAsked(influence(pips(after('surpass'))))).toBe(false)
    // Weapons Liaisons is for a battle, not an influence.
    expect(gainAsked(influence(pips(after('copy', WEAPONS_LIAISONS))))).toBe(false)
    // The second pip of a turn is not the Copy's.
    expect(gainAsked(influence(pips(after('copy'), 1, 2)))).toBe(false)
  })

  it("a Cancel gives the pip back, as it did before, and gains nothing", () => {
    const onto = choose(pips(after('copy')), 'Influence')
    const back = choose(onto, 'Cancel')
    expect(labels(back)).toContain('Influence')
    expect(back.state.log.some((l) => l.includes('Liaisons'))).toBe(false)
    // The pip is still there to spend, and earns the gain.
    expect(gainAsked(influence(back))).toBe(true)
  })
})

// --- the Liaisons: the Prelude -------------------------------------------------------------------

/** Yellow, at their Prelude after leading Aggression, holding Weapons Liaisons. */
function atPrelude(state = afterSetup()): GameState {
  const held = holding(state, 'yellow', WEAPONS_LIAISONS)
  // Tyrant declared, yellow first in it, so Guild Overseers allows yellow their Guild cards.
  let figures = held.figures
  const agent = contentsOf(figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Agent')!
  figures = move(figures, agent, Location.captives('yellow'))
  return {
    ...held,
    figures,
    declared: [{ ambition: 'Tyrant', marker: { high: 3, low: 2 }, round: 1 }],
    lead: { faction: 'yellow', cardId: 'Aggression-4', suit: 'Aggression', strength: 4, pips: 2, zeroed: false },
    current: 'yellow',
  }
}

const PRELUDE: Action = { type: 'turn/prelude', faction: 'yellow', suit: 'Aggression', pips: 2 }
const attachOffer = (r: RuleResult): Action | undefined => asked(r).find((a) => a.type === 'campaign/liaison')

describe("the Liaisons' Prelude: attach to declare", () => {
  it('is offered while a marker is available and a Court card has no agents', () => {
    const offer = attachOffer(run(atPrelude(), PRELUDE))
    expect(offer?.['label']).toBe('Weapons Liaisons: attach it to a Court card with no agents to declare Warlord')
  })

  it('is not offered with no marker available, no card free of agents, or Guild Overseers closing it', () => {
    expect(attachOffer(run({ ...atPrelude(), ambitionable: [] }, PRELUDE))).toBeUndefined()
    const crowded = courtSlots(3).reduce((s, n) => agentsTo(s, 'red', n), atPrelude())
    const council = agentsTo(crowded, 'red', 0)
    expect(attachOffer(run(council, PRELUDE))).toBeUndefined()
    // Placing in no declared ambition, yellow may not use their Guild cards' actions.
    expect(attachOffer(run({ ...atPrelude(), declared: [] }, PRELUDE))).toBeUndefined()
  })

  it('attaches the card and declares its ambition with the highest marker, zeroing nothing, then goes back to the Prelude', () => {
    const state = atPrelude()
    const highest = state.ambitionable.reduce((a, b) => (b.high > a.high ? b : a))
    const slot = courtSlots(3)[0]!
    const ask = run(state, attachOffer(run(state, PRELUDE))!)
    const onto = asked(ask).find((a) => a.type === 'campaign/liaison-attach' && a['slot'] === slot)!
    const r = readOn(advance(ask.state, onto, registry), registry)
    expect(attachedTo(r.state, slot)).toBe(WEAPONS_LIAISONS)
    expect(hasGuild(r.state, 'yellow', WEAPONS_LIAISONS)).toBe(false)
    expect(r.state.declared.at(-1)).toMatchObject({ ambition: 'Warlord', marker: highest })
    expect(r.state.lead?.zeroed).toBe(false)
    expect(asked(r).some((a) => a.type === 'turn/prelude-done')).toBe(true)

    // Whoever secures the card it is attached to takes it too.
    const secured = run(agentsTo({ ...r.state, current: 'blue' }, 'blue', slot), { type: 'action/secure', faction: 'blue', slot, then: STOP })
    expect(hasGuild(secured.state, 'blue', WEAPONS_LIAISONS)).toBe(true)
  })

  it('its Cancel goes back to the Prelude, with nothing attached or declared', () => {
    const state = atPrelude()
    const back = choose(run(state, attachOffer(run(state, PRELUDE))!), 'Cancel')
    expect(attachOffer(back)).toBeDefined()
    expect(back.state.declared).toEqual(state.declared)
  })
})

// --- Guild Overseers, secured --------------------------------------------------------------------

/**
 * Guild Overseers second in the row in Act II, with blue's agent on it, and a Guild card
 * discarded.
 */
function overseersInRow(state0 = afterSetup()): GameState {
  const state = withRow({ ...state0, act: 2 }, ['bc02', GUILD_OVERSEERS, 'bc05', 'bc08'])
  const freed = { ...state, courtCards: move(state.courtCards, GUILD_OVERSEERS, CourtPile.slot(courtSlots(3)[1]!)) }
  return agentsTo(discarding(freed, 'bc13'), 'blue', courtSlots(3)[1]!)
}

describe("Guild Overseers' When Secured (f04-03)", () => {
  const slot = courtSlots(3)[1]!

  it('offers any Guild card of the Court deck or discard pile, and shuffles the deck', () => {
    const state = overseersInRow()
    const r = run(state, { type: 'action/secure', faction: 'blue', slot, then: STOP })
    expect(hasGuild(r.state, 'blue', GUILD_OVERSEERS)).toBe(true)
    expect(labels(r)).toContain('Take Skirmishers from the Court discard pile')
    const fromDeck = deck(r.state).filter((id) => id.startsWith('bc'))
    expect(asked(r).filter((a) => a['from'] === 'deck').map((a) => a['card'])).toEqual(fromDeck)
    const taken = choose(r, 'Take Skirmishers from the Court discard pile')
    expect(hasGuild(taken.state, 'blue', 'bc13')).toBe(true)
    expect(taken.state.log).toContain('blue took Skirmishers from the Court discard pile (Guild Overseers)')
    expect(taken.state.log).toContain('Guild Overseers: the Court deck was shuffled')
    expect([...deck(taken.state)].sort()).toEqual([...deck(r.state)].sort())
    expect(taken.state.rng).not.toEqual(r.state.rng)
  })

  it('goes on searching in Act III, as only the Act I setup leaves the search out', () => {
    const r = run({ ...overseersInRow(), act: 3 }, { type: 'action/secure', faction: 'blue', slot, then: STOP })
    expect(asked(r).some((a) => a.type === 'campaign/overseers-take')).toBe(true)
  })

  it('searches when ransacked too', () => {
    const r = run(overseersInRow(), { type: 'action/ransack', faction: 'blue', slot, then: STOP })
    expect(asked(r).some((a) => a.type === 'campaign/overseers-take')).toBe(true)
  })

  it('searches nothing in Act I, whose card is the same, nor in a game recorded under rules version 12', () => {
    const actOne = { ...overseersInRow(), act: 1 }
    for (const state of [actOne, overseersInRow(afterSetup(12))]) {
      const r = run(state, { type: 'action/secure', faction: 'blue', slot, then: STOP })
      expect(hasGuild(r.state, 'blue', GUILD_OVERSEERS)).toBe(true)
      expect(asked(r).some((a) => a.type === 'campaign/overseers-take')).toBe(false)
    }
  })

  it("locks the secure that took it in a joined game, as the search shows the Court deck", () => {
    // Attached to the Council, it is taken with no new Court card drawn, which would lock it anyway.
    const onCouncil = (start: GameState): GameState => {
      const pile = CourtPile.attached(0)
      const courtCards = move(register(start.courtCards, pile), GUILD_OVERSEERS, pile)
      return agentsTo({ ...start, act: 2, courtCards }, 'blue', 0)
    }
    const secure: Action = { type: 'action/secure', faction: 'blue', slot: 0, then: STOP }
    const state = onCouncil(afterSetup())
    const r = run(state, secure)
    expect(asked(r).some((a) => a.type === 'campaign/overseers-take')).toBe(true)
    expect(takeBackLock(state, r.state, 'blue')).toBe('the Court deck was searched')
    // A game with no search shows nothing.
    const older = onCouncil(afterSetup(12))
    expect(takeBackLock(older, run(older, secure).state, 'blue')).toBeUndefined()
  })

  it('a secure of any other card searches nothing', () => {
    const state = agentsTo(overseersInRow(), 'blue', courtSlots(3)[0]!)
    const r = run(state, { type: 'action/secure', faction: 'blue', slot: courtSlots(3)[0]!, then: STOP })
    expect(asked(r).some((a) => a.type === 'campaign/overseers-take')).toBe(false)
  })
})

// --- Guild Struggle and Diplomatic Fiasco --------------------------------------------------------

/** The row with `card` second, and the Crises resolved. */
function crisisOf(state: GameState, card: string): RuleResult {
  const rowed = withRow(state, ['bc02', card, 'bc05', 'bc08'].slice(0, courtSlots(state.factions.length).length))
  return readOn(advance(stoppable(rolled(rowed)), { type: 'campaign/court-crises', slots: courtSlots(state.factions.length), then: STOP }, registry), registry)
}

describe("Guild Struggle's Crisis (f04-11)", () => {
  it('each player in turn order gives a Guild card to their left, never the one just given, and the card is buried', () => {
    // Red holds two to give, yellow one, and blue none.
    const state = holding({ ...afterSetup(), initiativeOrder: ['red', 'yellow', 'blue'] }, 'red', 'bc09', 'bc13')
    const withYellow = holding(state, 'yellow', 'bc22')
    const ask = crisisOf(withYellow, GUILD_STRUGGLE)
    expect(labels(ask)).toEqual(['Give Shipping Interest to yellow', 'Give Skirmishers to yellow'])
    const r = choose(ask, 'Give Skirmishers to yellow')
    const log = r.state.log
    expect(log).toContain('Guild Struggle: red gave Skirmishers to yellow')
    // Yellow may not give Skirmishers back on: Sworn Guardians goes, as giving is not stealing.
    expect(log).toContain('Guild Struggle: yellow gave Sworn Guardians to blue')
    expect(log).toContain('Guild Struggle: blue has no Guild card to give red')
    expect(hasGuild(r.state, 'yellow', 'bc13')).toBe(true)
    expect(deck(r.state).at(-1)).toBe(GUILD_STRUGGLE)
  })

  it('at two players, the one given cannot go back, and protected cards are never given', () => {
    const state = holding(afterSetup(undefined, ['red', 'yellow']), 'red', 'bc13')
    const r = crisisOf({ ...state, initiativeOrder: ['red', 'yellow'] }, GUILD_STRUGGLE)
    expect(r.state.log).toContain('Guild Struggle: red gave Skirmishers to yellow')
    // Yellow, the Advocate, holds only protected cards besides it.
    expect(r.state.log).toContain('Guild Struggle: yellow has no Guild card to give red')
    expect(hasGuild(r.state, 'yellow', GUILD_OVERSEERS)).toBe(true)
  })
})

describe("Guild Struggle's When Secured (f04-11)", () => {
  const slot = courtSlots(3)[1]!
  const secured = (): RuleResult => {
    const state = agentsTo(discarding(withRow(holding(afterSetup(), 'red', 'bc09'), ['bc02', GUILD_STRUGGLE, 'bc05', 'bc08']), 'bc13'), 'blue', slot)
    return run(state, { type: 'action/secure', faction: 'blue', slot, then: STOP })
  }

  it('after "Steal nothing", still shuffles the discard\'s Guild cards into the deck, then buries the card', () => {
    const r = choose(secured(), 'Steal nothing')
    expect(at(r.state, 'bc13')).toBe(CourtPile.deck())
    expect(deck(r.state).at(-1)).toBe(GUILD_STRUGGLE)
    expect(r.state.log).toContain('Guild Struggle: 1 Guild card(s) went back into the Court deck, which was shuffled')
  })

  it('after a steal, shuffles once and buries the card', () => {
    const r = choose(secured(), 'Steal Shipping Interest from red')
    expect(hasGuild(r.state, 'blue', 'bc09')).toBe(true)
    expect(at(r.state, 'bc13')).toBe(CourtPile.deck())
    expect(deck(r.state).at(-1)).toBe(GUILD_STRUGGLE)
    expect(r.state.log.filter((l) => l.includes('returned to the court deck') || l.includes('went back into the Court deck'))).toHaveLength(1)
  })
})

describe("Diplomatic Fiasco (f04-10), a printing of the campaign Court's", () => {
  it("plays its Crisis as the campaign card's, and is buried", () => {
    const r = crisisOf(afterSetup(), DIPLOMATIC_FIASCO)
    expect(r.state.log).toContain('Diplomatic Fiasco: a crisis')
    expect(deck(r.state).at(-1)).toBe(DIPLOMATIC_FIASCO)
  })

  it('secured, the rivals resolve its Crisis, and it is buried under its own id', () => {
    const slot = courtSlots(3)[1]!
    const state = agentsTo(withRow(afterSetup(), ['bc02', DIPLOMATIC_FIASCO, 'bc05', 'bc08']), 'blue', slot)
    const r = run(state, { type: 'action/secure', faction: 'blue', slot, then: STOP })
    expect(deck(r.state).at(-1)).toBe(DIPLOMATIC_FIASCO)
    expect(r.state.log.some((l) => l.includes('Diplomatic Fiasco'))).toBe(true)
  })
})
