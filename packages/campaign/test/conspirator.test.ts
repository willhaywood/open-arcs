/**
 * The Conspirator in Act III (docs/30 section 6.7, PR C8; `conspirator.ts`): the setup, a
 * declaration with a Conspiracy and no marker, the Court refilled with a Guild card, a Rival's
 * guess, and what a scoring reveals and is worth.
 */

import {
  CONSPIRATOR_FARSEERS,
  CourtPile,
  LIBRARIANS,
  Location,
  PASSAGE_STORMS,
  PARADE_FLEETS,
  ResourceSlot,
  TWISTED_PASSAGE,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  hasGuild,
  isResourceToken,
  mayDeclare,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  replayGame,
  securedCards,
  startGame,
  takeBackLock,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, RuleModule, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ARMISTICES,
  CONSPIRACIES,
  CONSPIRATOR_OBJECTIVE,
  FATE,
  FATE_ACTS,
  FOILING_CONSPIRACIES,
  SCORING_CONSPIRACIES,
  UNDER_CALL_FOR_ARMISTICE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  conspiraciesLeft,
  conspiraciesUnscored,
  conspirator,
  fatesForSeats,
  guessesFor,
  isBuilt,
  objectiveOf,
  placedConspiracies,
  withCampaignState,
} from '../src/index.js'
import { finalObjectiveWinner } from '../src/campaign-end.js'
import { conspiracyLock } from '../src/conspirator.js'
import { DOCTRINAL_FAITH } from '../src/doctrine.js'
import { atActThree } from './act-one.js'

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
const offered = (r: RuleResult): string[] => [...new Set(actions(r).map((a) => a.type))]
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const step = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, type: string, more: Partial<Action> = {}): RuleResult =>
  answered(r, (a) => a.type === type && Object.entries(more).every(([k, v]) => a[k] === v))

const PLACE = 'campaign/conspiracy-place'
const CARD = 'campaign/conspirator-card'
const BOX = 'campaign/conspirator-box'
const DRAW = 'campaign/conspirator-draw'
const GUESS = 'campaign/foil-guess'
const PASS = 'campaign/foil-pass'

/** Two Guild cards that are not protected, a Weapon's and a Psionic's, and one that is. */
const [LOYAL_MARINES, LOYAL_EMPATHS] = ['f06-07', 'f06-08']

/**
 * Act III with red the Conspirator, before its setup: every resource and piece in supply, nobody
 * holding a card, and a row of Guild cards in the Court that do nothing when secured.
 */
function table(players = 4): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })), registry)
  while (offered(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  let state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act: 3,
    chapter: 1,
    round: 2,
    ambitionable: [
      { high: 2, low: 0 },
      { high: 5, low: 3 },
      { high: 9, low: 4 },
    ],
    declared: [],
    power: Object.fromEntries(seats.map((f) => [f, 0])),
    lores: {},
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  for (const [n, card] of [[1, 'f06-05'], [2, 'f06-06'], [3, 'f06-09']] as const) state = row(state, n, card)
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'conspirator' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

/** A card in a court slot, from wherever it is or isn't, with what was there under the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  const pile = CourtPile.slot(slot)
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
}
/** A card attached to the one in a court slot. */
function attached(state: GameState, slot: number, card: string): GameState {
  const pile = CourtPile.attached(slot)
  let { courtCards } = state
  if (!courtCards.contents.has(pile)) courtCards = register(courtCards, pile)
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
}
function holding(state: GameState, who: FactionId, ...cards: string[]): GameState {
  let { courtCards } = state
  for (const card of cards) {
    const pile = CourtPile.secured(who)
    courtCards = courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile)
  }
  return { ...state, courtCards }
}
/** Agents of a player's on a court slot's card. */
function agents(state: GameState, slot: number, who: FactionId, n = 1): GameState {
  let { figures } = state
  const supply = contentsOf(figures, Location.reserve(who)).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of supply.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}
/** The card in slot 1 with Passage Storms attached to it, and no ship in the Twisted Passage. */
function stormy(state: GameState): GameState {
  const figures = register(state.figures, Location.system(TWISTED_PASSAGE))
  return withCampaignState(attached({ ...state, figures }, 1, PASSAGE_STORMS), {
    passages: { exit: 'Arrow', stopping: false, storming: undefined, stormsAttached: true, stormsResume: undefined },
  })
}
/** Trophies to a player: the ships of the next color round, for Warlord. */
function trophies(state: GameState, who: FactionId, n: number): GameState {
  const from = who === 'yellow' ? 'red' : 'yellow'
  let { figures } = state
  const ships = contentsOf(figures, Location.reserve(from)).filter((id) => parseFigureId(id).piece === 'Ship')
  for (const id of ships.slice(0, n)) figures = move(figures, id, Location.trophies(who))
  return { ...state, figures }
}

const setUp = (state: GameState): RuleResult => FATE_ACTS.conspirator[3]!.setUp(state, 'red', STOP)
/** Red the Conspirator, with the setup done. */
const conspiring = (players = 4): GameState => setUp(table(players)).state

/** Conspiracies face down, out of the supply, with no question asked. */
function plotted(state: GameState, ...tokens: readonly (readonly [Ambition, FactionId])[]): GameState {
  const held = campaignState(state).conspiracies!
  const supply = [...held.supply]
  for (const [, color] of tokens) supply.splice(supply.indexOf(color), 1)
  const placed = [...held.placed, ...tokens.map(([ambition, color]) => ({ ambition, color, ruledOut: [] }))]
  return withCampaignState(state, { conspiracies: { ...held, supply, placed } })
}
const declaring = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 })),
})
const at = (state: GameState, objective: number): GameState =>
  withCampaignState(state, { objectives: { ...campaignState(state).objectives, red: objective } })
const placed = (state: GameState): string[] => placedConspiracies(state).map((c) => `${c.ambition} ${c.color}`)
const inSlot = (state: GameState, slot: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(slot))[0]
const top = (state: GameState): string => contentsOf(state.courtCards, CourtPile.deck())[0]!

/** Red leads a card of `strength`, and is asked what to declare. */
const leads = (state: GameState, strength: number): RuleResult =>
  step(
    { ...state, lead: { cardId: `Administration-${strength}`, suit: 'Administration', strength, faction: 'red', zeroed: false } as unknown as NonNullable<GameState['lead']> },
    { type: 'ambition/check-declare', faction: 'red', suit: 'Administration', strength, pips: 3 },
  )
const secures = (state: GameState, who: FactionId, slot: number, type = 'action/secure'): RuleResult =>
  step({ ...state, current: who }, { type, faction: who, slot, then: STOP })
const scores = (state: GameState): RuleResult => step(state, { type: 'ambition/score' })

describe('the Conspirator is built for Act III', () => {
  it('from rules version 44, with an objective, a Guild card, an ability and two laws to read', () => {
    expect(isBuilt('conspirator', 3)).toBe(true)
    expect(isBuilt('conspirator', 3, 43)).toBe(false)
    expect(isBuilt('conspirator', 2)).toBe(false)
    expect(FATE.conspirator).toMatchObject({
      cards: [CONSPIRATOR_FARSEERS],
      abilities: [{ id: CONSPIRACIES }],
      laws: [{ id: SCORING_CONSPIRACIES }, { id: FOILING_CONSPIRACIES }],
    })
    expect(FATE_ACTS.conspirator[3]!.resolve).toBeUndefined()
  })
})

describe("the Conspirator's setup", () => {
  it('gives Farseers and two tokens of each color, and adds the two laws, at any table', () => {
    expect(CONSPIRATOR_OBJECTIVE).toEqual({ 2: 12, 3: 9, 4: 6 })
    for (const players of [2, 3, 4]) {
      const before = table(players)
      expect(conspirator(before)).toBeUndefined()
      const r = setUp(before)
      expect(r.continue).toMatchObject({ kind: 'then', action: STOP })
      expect(conspirator(r.state)).toBe('red')
      expect(securedCards(r.state, 'red')).toEqual([CONSPIRATOR_FARSEERS])
      expect(hasGuild(r.state, 'red', 'bc17')).toBe(true)
      // The colors nobody is playing are among them.
      expect(conspiraciesLeft(r.state)).toEqual(['red', 'red', 'yellow', 'yellow', 'blue', 'blue', 'white', 'white'])
      expect(placedConspiracies(r.state)).toEqual([])
      expect(campaignState(r.state).laws).toEqual(expect.arrayContaining([SCORING_CONSPIRACIES, FOILING_CONSPIRACIES]))
      expect(objectiveOf(r.state, 'red')).toBe(CONSPIRATOR_OBJECTIVE[players])
    }
  })
})

describe('a declaration with a Conspiracy', () => {
  it('leaves every marker, zeroes the lead card, and puts a token down whose color the log does not name', () => {
    const state = conspiring()
    const ask = leads(state, 2)
    expect(labels(ask)).toEqual(['Declare Tycoon', 'Do not declare'])
    const pick = chose(ask, 'ambition/declare')
    expect([asked(pick), offered(pick)]).toEqual(['red', [PLACE]])
    expect(prompt(pick)).toBe('Conspiracies: choose in secret the token to put face down on Tycoon')
    expect(labels(pick)).toEqual(['red', 'yellow', 'blue', 'white'].map((c) => `Place one that names ${c} (2 left)`))
    const r = chose(pick, PLACE, { color: 'blue' })
    expect(r.state.declared).toEqual([])
    expect(r.state.ambitionable).toEqual(state.ambitionable)
    expect(r.state.lead?.zeroed).toBe(true)
    expect(placed(r.state)).toEqual(['Tycoon blue'])
    expect(conspiraciesLeft(r.state)).toEqual(['red', 'red', 'yellow', 'yellow', 'blue', 'white', 'white'])
    expect(said(state, r.state)).toEqual([
      'red declared Tycoon, and places a Conspiracy and no marker',
      'red put a Conspiracy face down on Tycoon',
    ])
  })

  it('comes before Farseers shows them a hand', () => {
    const pick = chose(leads(conspiring(), 2), 'ambition/declare')
    expect(offered(pick)).toEqual([PLACE])
    const seers = chose(pick, PLACE, { color: 'red' })
    expect(offered(seers)).toEqual(['ambition/farseers-look', 'ambition/farseers-skip'])
  })

  it('may be of an ambition with a marker, or a token, already, and with any card or edict that declares', () => {
    const state = plotted(declaring(conspiring(), 'Tycoon'), ['Tycoon', 'red'])
    const r = chose(chose(leads(state, 2), 'ambition/declare'), PLACE, { color: 'red' })
    expect(placed(r.state)).toEqual(['Tycoon red', 'Tycoon red'])
    expect(r.state.declared).toEqual(state.declared)
    const populist = step(conspiring(), { type: 'vox/populist', faction: 'red', ambition: 'Keeper', card: 'cc11', then: STOP })
    expect(offered(populist)).toEqual([PLACE])
    expect(populist.state.declared).toEqual([])
    expect(offered(step({ ...conspiring(), roundPlays: [] }, { type: 'turn/bards-declare', faction: 'red', ambition: 'Empath', pips: 1, suit: 'Mobilization' }))).toEqual([PLACE])
  })

  it('needs a marker left, and a token', () => {
    expect(offered(leads({ ...conspiring(), ambitionable: [] }, 2))).not.toContain('ambition/declare')
    const all = (['red', 'yellow', 'blue', 'white'] as const).flatMap((c) => [['Tycoon', c], ['Keeper', c]] as const)
    const none = plotted(conspiring(), ...all)
    expect(conspiraciesLeft(none)).toEqual([])
    expect(mayDeclare(none, 'red', 'Tycoon')).toBe(false)
    expect(mayDeclare(none, 'yellow', 'Tycoon')).toBe(true)
    expect(offered(leads(none, 2))).not.toContain('ambition/declare')
  })

  it('is a declaration for what answers one: Parade Fleets, an Ideal and the Commonwealth marker', () => {
    const bare = conspiring()
    const without = { ...bare, courtCards: move(bare.courtCards, CONSPIRATOR_FARSEERS, CourtPile.discard()) }
    const declares = (state: GameState): RuleResult => chose(chose(leads(state, 2), 'ambition/declare'), PLACE, { color: 'white' })
    const parade = declares(holding(without, 'red', PARADE_FLEETS))
    expect(parade.state.log).toContain('Parade Fleets: there is no Free city on the map')

    const faith = withCampaignState(
      { ...without, roundPlays: [{ faction: 'red', cardId: 'Faithful-2', kind: 'lead' }] },
      { laws: [...(campaignState(without).laws ?? []), DOCTRINAL_FAITH], faith: { doctrine: 'Zeal', ideals: {} } },
    )
    expect(campaignState(declares(faith).state).faith?.ideals).toEqual({ Tycoon: 'Zeal' })
  })

  it('is one of this round for Galactic Bards, which a Rival then has no use of', () => {
    const state: GameState = {
      ...holding(conspiring(), 'yellow', 'f06-10'),
      roundPlays: [{ faction: 'yellow', cardId: 'Mobilization-2', kind: 'surpass' }],
    }
    const seize = (s: GameState): string[] =>
      offered(step({ ...s, current: 'yellow' }, { type: 'turn/check-seize', faction: 'yellow', pips: 1, suit: 'Mobilization' }))
    expect(seize(state)).toContain('turn/bards-declare')
    const declared = chose(chose(leads(state, 2), 'ambition/declare'), PLACE, { color: 'red' }).state
    expect(seize(declared)).not.toContain('turn/bards-declare')
    expect(seize({ ...declared, round: 3 })).toContain('turn/bards-declare')
  })

  it("is not a Rival's, whose marker goes down as ever", () => {
    const r = step(conspiring(), { type: 'vox/populist', faction: 'yellow', ambition: 'Keeper', card: 'cc11', then: STOP })
    expect(r.state.declared.map((d) => d.ambition)).toEqual(['Keeper'])
    expect(placedConspiracies(r.state)).toEqual([])
  })

  it('takes no token that is not theirs to place, nor from anyone else', () => {
    const pick = chose(leads(plotted(conspiring(), ['Keeper', 'red'], ['Keeper', 'red']), 2), 'ambition/declare')
    expect(actions(pick).map((a) => a['color'])).toEqual(['yellow', 'blue', 'white'])
    const answer = actions(pick)[0]!
    expect(() => step(pick.state, { ...answer, color: 'red' })).toThrow(/no red Conspiracy/)
    expect(() => step(pick.state, { ...answer, faction: 'yellow' })).toThrow(/no yellow Conspiracy/)
    expect(() => step(conspiring(), answer)).toThrow(/no yellow Conspiracy/)
  })
})

describe('the Court refilled by the Conspirator', () => {
  it('may be with the card just secured, or Farseers, to put a token on an ambition with no marker', () => {
    const state = declaring(conspiring(), 'Tycoon', 'Warlord')
    const next = top(state)
    const ask = secures(state, 'red', 1)
    expect(asked(ask)).toBe('red')
    expect(labels(ask)).toEqual(['Refill the Court with Farseers', 'Refill the Court with Loyal Engineers', 'Draw from the Court deck'])
    // The slot is empty while they choose, and what would refill it is still on the deck.
    expect([inSlot(ask.state, 1), top(ask.state)]).toEqual([undefined, next])
    const boxes = chose(ask, CARD, { card: 'f06-05' })
    expect(actions(boxes).filter((a) => a.type === BOX).map((a) => a['ambition'])).toEqual(['Tyrant', 'Keeper', 'Empath'])
    const pick = chose(boxes, BOX, { ambition: 'Keeper' })
    expect(offered(pick)).toEqual([PLACE])
    const r = chose(pick, PLACE, { color: 'yellow' })
    expect(stopped(r)).toBe(true)
    expect([inSlot(r.state, 1), top(r.state), securedCards(r.state, 'red')]).toEqual(['f06-05', next, [CONSPIRATOR_FARSEERS]])
    expect(placed(r.state)).toEqual(['Keeper yellow'])
    expect(said(state, r.state)).toEqual([
      'red secured Loyal Engineers',
      'red refilled the Court with Loyal Engineers, to place a Conspiracy on Keeper',
      'red put a Conspiracy face down on Keeper',
    ])
  })

  it('is not a declaration: nothing answers it, and the round has had none', () => {
    const state = holding(conspiring(), 'red', PARADE_FLEETS)
    const r = chose(chose(chose(secures(state, 'red', 1), CARD), BOX), PLACE)
    expect(stopped(r)).toBe(true)
    expect(campaignState(r.state).conspiracies?.declaredIn).toBeUndefined()
  })

  it('is from the deck if they decline at either question', () => {
    const state = conspiring()
    const next = top(state)
    for (const r of [chose(secures(state, 'red', 1), DRAW), chose(chose(secures(state, 'red', 1), CARD), DRAW)]) {
      expect(stopped(r)).toBe(true)
      expect(inSlot(r.state, 1)).toBe(next)
      expect(securedCards(r.state, 'red')).toEqual([CONSPIRATOR_FARSEERS, 'f06-05'])
      expect(placedConspiracies(r.state)).toEqual([])
    }
  })

  it('is not asked with no token, no box without a marker, or no Guild card that can go', () => {
    const next = (r: RuleResult): void => {
      expect(stopped(r)).toBe(true)
      expect(inSlot(r.state, 1)).toBeDefined()
    }
    const all = (['red', 'yellow', 'blue', 'white'] as const).flatMap((c) => [['Tycoon', c], ['Keeper', c]] as const)
    next(secures(plotted(conspiring(), ...all), 'red', 1))
    next(secures(declaring(conspiring(), 'Tycoon', 'Tyrant', 'Warlord', 'Keeper', 'Empath'), 'red', 1))
    // Parade Fleets is protected, and stays with whoever has it.
    const state = conspiring()
    const bare = { ...state, courtCards: move(state.courtCards, CONSPIRATOR_FARSEERS, CourtPile.discard()) }
    next(secures(holding(row(bare, 1, 'cc15'), 'red', PARADE_FLEETS), 'red', 1))
    // And a Rival's secure is as it was.
    const theirs = secures(holding(conspiring(), 'yellow', LOYAL_MARINES), 'yellow', 1)
    next(theirs)
    expect(inSlot(theirs.state, 1)).toBe(top(conspiring()))
  })

  it('comes by a ransack too, and after all else the secure leads to', () => {
    const ransack = secures(conspiring(), 'red', 1, 'action/ransack')
    expect(offered(ransack)).toEqual([CARD, DRAW])
    // Populist Demands declares, which is a token of its own, and then the slot is refilled.
    const vox = secures(row(conspiring(), 1, 'cc11'), 'red', 1)
    expect(offered(vox)).toContain('vox/populist')
    const declared = chose(chose(vox, 'vox/populist', { ambition: 'Keeper' }), PLACE, { color: 'blue' })
    const refill = offered(declared).includes('ambition/farseers-skip') ? chose(declared, 'ambition/farseers-skip') : declared
    expect(offered(refill)).toEqual([CARD, DRAW])
    expect(inSlot(refill.state, 1)).toBeUndefined()
  })

  it('leaves the Imperial Council where it is', () => {
    const state = withCampaignState(conspiring(), { council: 'in session' })
    const r = secures(state, 'red', 0)
    expect(stopped(r)).toBe(true)
  })

  it('is not asked where an attached card slides down', () => {
    const r = secures(stormy(conspiring()), 'red', 1)
    expect(offered(r)).not.toContain(CARD)
    expect(inSlot(r.state, 1)).toBe(PASSAGE_STORMS)
  })

  it('is what Librarians may attach a lore card to', () => {
    const state = holding(conspiring(), 'red', LIBRARIANS)
    const r = chose(chose(chose(secures(state, 'red', 1), CARD, { card: CONSPIRATOR_FARSEERS }), BOX, { ambition: 'Empath' }), PLACE)
    expect(labels(r)).toContain('Draw a lore card, and attach it to Farseers')
    const drawn = chose(secures(state, 'red', 1), DRAW)
    expect(labels(drawn)).toContain(`Draw a lore card, and attach it to ${courtCard(top(state)).name}`)
  })

  it('refuses a card or a box that may not be used', () => {
    const state = declaring(holding(conspiring(), 'red', PARADE_FLEETS), 'Tycoon')
    const ask = secures(state, 'red', 1)
    const card = actions(ask)[0]!
    expect(() => step(ask.state, { ...card, card: PARADE_FLEETS })).toThrow(/cannot refill/)
    const box = actions(chose(ask, CARD)).find((a) => a.type === BOX)!
    expect(() => step(ask.state, { ...box, ambition: 'Tycoon' })).toThrow(/cannot refill/)
    expect(() => step(state, box)).toThrow(/cannot refill/)
  })
})

describe('Foiling Conspiracies', () => {
  const plot = (): GameState => plotted(conspiring(), ['Tycoon', 'blue'], ['Tycoon', 'red'], ['Keeper', 'white'])

  it('gives a guess for a Vox card, or a card with their agents on it, and for each Vox card attached', () => {
    const state = plot()
    expect(guessesFor(state, 1)).toBe(0)
    expect(guessesFor(agents(state, 1, 'red'), 1)).toBe(1)
    expect(guessesFor(agents(state, 1, 'blue'), 1)).toBe(0)
    expect(guessesFor(row(state, 1, 'cc15'), 1)).toBe(1)
    expect(guessesFor(agents(row(state, 1, 'cc15'), 1, 'red'), 1)).toBe(1)
    expect(guessesFor(attached(agents(state, 1, 'red'), 1, ARMISTICES[0]!), 1)).toBe(2)
    expect(guessesFor(attached(state, 1, 'f06-12'), 1)).toBe(0)
  })

  it('right, returns the token, and everyone sees what it was', () => {
    const state = agents(plot(), 1, 'red')
    const ask = secures(state, 'yellow', 1)
    expect(asked(ask)).toBe('yellow')
    expect(actions(ask).filter((a) => a.type === GUESS)).toHaveLength(12)
    expect(labels(ask)).toContain('Guess red for the Conspiracy on Tycoon, the second placed')
    expect(labels(ask)).toContain('Guess red for the Conspiracy on Keeper')
    const r = chose(ask, GUESS, { index: 1, color: 'red' })
    expect(stopped(r)).toBe(true)
    expect(placed(r.state)).toEqual(['Tycoon blue', 'Keeper white'])
    expect(conspiraciesLeft(r.state)).toEqual(['red', 'red', 'yellow', 'yellow', 'blue', 'white'])
    expect(objectiveOf(r.state, 'red')).toBe(6)
    expect(said(ask.state, r.state)).toEqual([
      'yellow guessed red for the Conspiracy on Tycoon, the second placed, and was right: it goes back to red',
    ])
  })

  it('wrong, advances the Conspirator 1, and the token stays with no more said of it', () => {
    const ask = secures(agents(plot(), 1, 'red'), 'yellow', 1)
    const r = chose(ask, GUESS, { index: 2, color: 'red' })
    expect(stopped(r)).toBe(true)
    expect(placed(r.state)).toEqual(['Tycoon blue', 'Tycoon red', 'Keeper white'])
    expect(placedConspiracies(r.state)[2]).toEqual({ ambition: 'Keeper', color: 'white', ruledOut: ['red'] })
    expect(objectiveOf(r.state, 'red')).toBe(5)
    expect(said(ask.state, r.state)).toEqual([
      'yellow guessed red for the Conspiracy on Keeper, and was wrong: it stays face down',
      'red advanced their objective 1 for a wrong guess: 5 to go',
    ])
  })

  it('comes after what a Vox card does, and by a ransack too, and may be passed', () => {
    for (const type of ['action/secure', 'action/ransack']) {
      const vox = secures(row(plot(), 1, 'cc11'), 'yellow', 1, type)
      expect(offered(vox)).toContain('vox/populist')
      const ask = chose(vox, 'vox/populist', { ambition: 'Tycoon' })
      expect(offered(ask)).toEqual([GUESS, PASS])
      const r = chose(ask, PASS)
      expect(stopped(r)).toBe(true)
      expect(placed(r.state)).toEqual(placed(plot()))
    }
  })

  it('is one guess for each card, and is not asked with no token down', () => {
    const two = secures(agents(stormy(plot()), 1, 'red'), 'yellow', 1)
    expect(prompt(two)).toMatch(/2 guesses left$/)
    const one = chose(two, GUESS, { index: 0, color: 'blue' })
    expect(offered(one)).toEqual([GUESS, PASS])
    expect(stopped(chose(one, GUESS, { index: 0, color: 'red' }))).toBe(true)
    expect(stopped(secures(agents(conspiring(), 1, 'red'), 'yellow', 1))).toBe(true)
  })

  it("is not the Conspirator's, of whom their own errata says it", () => {
    const r = secures(agents(plot(), 1, 'red', 2), 'red', 1)
    expect(offered(r)).toEqual([CARD, DRAW])
    const ask = secures(agents(plot(), 1, 'red'), 'yellow', 1)
    expect(() => step(ask.state, { ...actions(ask)[0]!, faction: 'red' })).toThrow(/no such Conspiracy/)
  })

  it('is asked once where an Armistice first sends the agents away', () => {
    const ready = plot()
    const under = { ...ready, courtCards: register(ready.courtCards, UNDER_CALL_FOR_ARMISTICE) }
    let r = secures(attached(agents(under, 1, 'red'), 1, ARMISTICES[0]!), 'yellow', 1)
    // Whoever secures it may first send the agents to other cards, or leave them.
    expect(offered(r)).not.toContain(GUESS)
    while (!offered(r).includes(GUESS)) r = applyExternal(r, actions(r)[0]!, registry)
    expect(prompt(r)).toMatch(/2 guesses left$/)
    expect(stopped(chose(r, PASS))).toBe(true)
  })

  it('cannot be taken back once it is answered', () => {
    const ask = secures(agents(plot(), 1, 'red'), 'yellow', 1)
    expect(takeBackLock(ask.state, chose(ask, PASS).state, 'yellow')).toBeUndefined()
    for (const color of ['blue', 'white'] as const) {
      expect(takeBackLock(ask.state, chose(ask, GUESS, { index: 0, color }).state, 'yellow')).toBe('a Conspiracy was guessed at')
    }
  })
})

describe('Scoring Conspiracies', () => {
  it('counts each still down, each right and each wrong, as one move, and returns those revealed', () => {
    // Warlord: yellow 3 and blue 3 are tied for first, and white has 1.
    let state = trophies(trophies(trophies(at(conspiring(), 6), 'yellow', 3), 'blue', 3), 'white', 1)
    state = plotted(declaring(state, 'Warlord'), ['Warlord', 'yellow'], ['Warlord', 'blue'], ['Warlord', 'white'], ['Keeper', 'red'])
    expect(conspiraciesUnscored(state)).toBe(1)
    const r = scores(state)
    expect(objectiveOf(r.state, 'red')).toBe(4)
    expect(placed(r.state)).toEqual(['Keeper red'])
    expect(conspiraciesLeft(r.state)).toEqual(['red', 'yellow', 'yellow', 'blue', 'blue', 'white', 'white'])
    expect(said(state, r.state)).toEqual(
      expect.arrayContaining([
        'The Conspiracy on Warlord named yellow, who is first or tied for first: right',
        'The Conspiracy on Warlord named blue, who is first or tied for first: right',
        'The Conspiracy on Warlord named white, who is not first: wrong',
        'red advanced their objective 2 for a Conspiracy still face down, 2 Conspiracies proved right, a Conspiracy proved wrong: 4 to go',
      ]),
    )
    expect(conspiracyLock(state, r.state)).toBe('the Conspiracies were revealed')
  })

  it('moves the marker away from 0 where the wrong are more, even from 0, and with no limit', () => {
    const wrong = plotted(declaring(conspiring(), 'Warlord', 'Tyrant'), ['Warlord', 'yellow'], ['Tyrant', 'red'], ['Tyrant', 'white'])
    for (const [from, to] of [[0, 3], [2, 5], [6, 9]] as const) {
      const r = scores({ ...at(wrong, from), power: { red: 5, yellow: 0, blue: 0, white: 0 } })
      expect(objectiveOf(r.state, 'red')).toBe(to)
      expect(said(wrong, r.state)).toContain(`red's objective went back 3 for 3 Conspiracies proved wrong: ${to} to go`)
      // The win is tested after the move.
      expect(finalObjectiveWinner(r.state)).toBeUndefined()
      expect(r.continue.kind).toBe('ask')
    }
  })

  it('says nothing and moves nothing where they balance', () => {
    const state = plotted(declaring(trophies(conspiring(), 'yellow', 1), 'Warlord'), ['Warlord', 'yellow'], ['Warlord', 'blue'])
    const r = scores(state)
    expect(objectiveOf(r.state, 'red')).toBe(6)
    expect(placedConspiracies(r.state)).toEqual([])
  })

  it('stops at 0, and wins with 1 Power', () => {
    const state = plotted({ ...at(conspiring(), 1), power: { red: 1, yellow: 30, blue: 0, white: 0 } }, ['Keeper', 'red'], ['Empath', 'red'])
    const r = scores(state)
    expect(objectiveOf(r.state, 'red')).toBe(0)
    expect(r.continue).toMatchObject({ kind: 'gameOver', winners: ['red'] })
  })

  it('counts the resources on a two-player box, and nobody of a color with no player', () => {
    const boxes = (n: number): GameState => {
      const state = trophies(conspiring(2), 'yellow', 1)
      let { resources } = state
      const weapons = contentsOf(resources, ResourceSlot.supply('Weapon')).slice(0, n)
      for (const id of weapons) resources = move(resources, id, ResourceSlot.ambitionBoxes())
      return plotted(declaring({ ...state, resources }, 'Warlord'), ['Warlord', 'yellow'], ['Warlord', 'white'])
    }
    // Ahead of the box or level with it, yellow is right, which white's token undoes.
    for (const [n, to] of [[0, 12], [1, 12], [2, 14]] as const) expect(objectiveOf(scores(boxes(n)).state, 'red')).toBe(to)
  })

  it('reads a Commonwealth ambition by the count of each player', () => {
    const state = trophies(trophies(conspiring(), 'yellow', 2), 'blue', 3)
    const members = withCampaignState(plotted(declaring(state, 'Warlord'), ['Warlord', 'blue'], ['Warlord', 'yellow'], ['Warlord', 'white']), {
      commonwealth: { members: ['yellow', 'white'], marker: 'Warlord' } as unknown as NonNullable<ReturnType<typeof campaignState>['commonwealth']>,
    })
    const r = scores(members)
    expect(said(members, r.state).filter((l) => l.endsWith('right'))).toEqual([
      'The Conspiracy on Warlord named blue, who is first or tied for first: right',
    ])
    expect(objectiveOf(r.state, 'red')).toBe(7)
  })
})

describe('whole games with a Conspirator', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end|conspirator-draw/

  /** One who answers at random, takes the Conspirator, declares when they can, and calls no Summit. */
  function player(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = ask.actions.find((a) => a.type === 'campaign/summit-call')
    if (call !== undefined) return ask.actions.find((a) => a.type === 'action/skip') ?? call
    const pick = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'conspirator')
    if (pick !== undefined) return pick
    const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
    const real = choices.filter((a) => !ESCAPEY.test(a.type))
    return any(real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : ask.actions)
  }

  function randomOf(seed: number): () => number {
    let x = Math.imul(seed, 0x9e3779b1) >>> 0
    return () => {
      x = (x + 0x6d2b79f5) >>> 0
      let t = Math.imul(x ^ (x >>> 15), 1 | x)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('three players play Act III to the end of the campaign, eight tokens throughout, and every save replays', () => {
    const seen = { conspirators: 0, declared: 0, refilled: 0, right: 0, wrong: 0, revealed: 0, advanced: 0, back: 0 }
    const three: readonly FactionId[] = ['red', 'yellow', 'blue']
    for (let seed = 1; seed <= 24; seed++) {
      const options = recordRulesVersion(campaignOptions({ factions: three, seed, fates: fatesForSeats(three) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      let begun = false
      for (let i = 0; i < 40000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        if (atActThree(r)) begun = true
        r = applyExternal(r, player(r.continue, random), registry)
        if (conspirator(r.state) === undefined) continue
        expect(placedConspiracies(r.state).length + conspiraciesLeft(r.state).length, `seed ${seed}`).toBe(8)
        // A Conspirator never places a marker.
        const line = r.state.log.at(-1) ?? ''
        expect(line.startsWith(`${conspirator(r.state)} declared `) && line.endsWith(')'), `seed ${seed}`).toBe(false)
      }
      expect(begun, `seed ${seed}`).toBe(true)
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      const who = conspirator(r.state)
      if (who !== undefined) seen.conspirators += 1
      for (const line of r.state.log) {
        if (/ and places a Conspiracy and no marker$/.test(line)) seen.declared += 1
        if (/ refilled the Court with .+, to place a Conspiracy on /.test(line)) seen.refilled += 1
        if (/ guessed \w+ for the Conspiracy on .+, and was right: /.test(line)) seen.right += 1
        if (/ guessed \w+ for the Conspiracy on .+, and was wrong: /.test(line)) seen.wrong += 1
        if (/^The Conspiracy on \w+ named /.test(line)) seen.revealed += 1
        if (/ advanced their objective \d+ for .*Conspirac/.test(line)) seen.advanced += 1
        if (/ objective went back \d+ for .*Conspirac/.test(line)) seen.back += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0)
  }, 180000)
})
