/**
 * The cards an Act I Resolution card carries into Act II that print a base card (docs/27 section
 * 2.3). Each keeps its own id, for its art, and plays by the card it prints. These are the
 * Partisan's (f06-04): the five Loyal cards, Galactic Bards, the two Unions and the two Outrage
 * Spreads. Each test runs a base card's own check on its printing.
 */

import { describe, expect, it } from 'vitest'

import {
  BASE_COURT,
  CARRIED_GUILD,
  CARRIED_VOX,
  CardLocation,
  Continue as C,
  CourtPile,
  UNION_SUITS,
  advance,
  contentsOf,
  courtCard,
  defaultRegistry,
  gain,
  guildPreludes,
  hasGuild,
  isOutraged,
  loyalSuits,
  move,
  parseCardId,
  preludeOffers,
  provokeOutrage,
  rulesOf,
  securedCards,
  slotsOf,
  startGame,
  unhandled,
} from '../src/index.js'
import type { Continue, FactionId, GameState, Resource } from '../src/index.js'

const THREE: readonly FactionId[] = ['red', 'yellow', 'blue']
const registry = defaultRegistry()

function fresh(seed = 1): GameState {
  return startGame({ board: 'Board3MixUp', factions: [...THREE], seed }, registry).state
}

/** A card to a pile, from wherever it is. */
function put(state: GameState, card: string, pile: string): GameState {
  const contents = new Map(state.courtCards.contents)
  const at = new Map(state.courtCards.at)
  const from = at.get(card)
  if (from !== undefined) contents.set(from, (contents.get(from) ?? []).filter((c) => c !== card))
  contents.set(pile, [...(contents.get(pile) ?? []), card])
  at.set(card, pile)
  return { ...state, courtCards: { ...state.courtCards, contents, at } }
}

const holding = (state: GameState, faction: FactionId, card: string): GameState => put(state, card, CourtPile.secured(faction))

/** Only `n` tokens of `r` in a faction's slots. */
function onlyHolding(state: GameState, faction: FactionId, r: Resource, n = 1): GameState {
  let resources = state.resources
  for (let i = 0; i < 6; i++) {
    for (const token of contentsOf(resources, `cityslot:${faction}:${i}`)) {
      resources = move(resources, token, `supply:${token.slice(0, token.indexOf('#'))}`)
    }
  }
  for (let i = 0; i < n; i++) {
    const got = gain(resources, slotsOf(state, faction), r)
    if (!got.gained) break
    resources = got.tracker
  }
  return { ...state, resources }
}

const STOP = { type: 'test/stop' } as const
const terminal = defaultRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: { type: string }) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const labels = (c: Continue): string[] => (c.kind === 'ask' ? c.actions.map((a) => (a.label as string | undefined) ?? '') : [])
const actionsFor = (offers: ReturnType<typeof preludeOffers>): string[] =>
  offers.filter((o) => o.kind === 'action').map((o) => (o as { action: string }).action)

const ENGINEERS = 'f06-05'
const PILOTS = 'f06-06'
const MARINES = 'f06-07'
const EMPATHS = 'f06-08'
const KEEPERS = 'f06-09'
const BARDS = 'f06-10'
const SPACING_UNION = 'f06-11'
const ARMS_UNION = 'f06-12'
const OUTRAGE_SPREADS = ['f06-13', 'f06-14']

describe('the printings, as cards', () => {
  it('each is the card it prints, under its own id', () => {
    for (const card of [...CARRIED_GUILD, ...CARRIED_VOX]) {
      const printed = BASE_COURT.find((c) => c.id === card.printingOf)!
      expect(printed).toBeDefined()
      expect({ ...card, id: printed.id, printingOf: undefined }).toEqual({ ...printed, printingOf: undefined })
      expect(rulesOf(card.id)).toBe(printed.id)
      expect(courtCard(card.id).name).toBe(printed.name)
    }
    expect(CARRIED_GUILD.map((c) => c.printingOf)).toEqual(['bc01', 'bc07', 'bc15', 'bc19', 'bc21', 'bc25', 'bc10', 'bc11'])
    expect(CARRIED_VOX.map((c) => c.printingOf)).toEqual(['bc28', 'bc28'])
  })
})

describe('the Loyal cards (f06-05 to f06-09)', () => {
  /** "If you Provoke Outrage, keep this card." Each is Loyal to its own resource. */
  it('are kept when their holder provokes Outrage of their suit, and give their suit', () => {
    for (const card of [ENGINEERS, PILOTS, MARINES, EMPATHS, KEEPERS]) {
      const suit = courtCard(card).suit!
      const state = holding(fresh(), 'red', card)
      expect(loyalSuits(state, 'red')).toEqual([suit])
      expect(securedCards(provokeOutrage(state, 'red', suit), 'red')).toContain(card)
    }
  })

  /** Loyal Engineers: "You may spend any resources as Material." A Fuel buys Build. */
  it('let any resource be spent as theirs', () => {
    const state = onlyHolding(fresh(), 'red', 'Fuel')
    expect(actionsFor(preludeOffers(state, 'red', 'Mobilization', 'Mobilization'))).not.toContain('Build')
    expect(actionsFor(preludeOffers(holding(state, 'red', ENGINEERS), 'red', 'Mobilization', 'Mobilization'))).toContain('Build')
  })

  /** Outrage of their suit stops nothing in the Prelude. */
  it('ignore Outrage of their suit', () => {
    let state = provokeOutrage(onlyHolding(fresh(), 'red', 'Material'), 'red', 'Material')
    state = onlyHolding(state, 'red', 'Material')
    expect(actionsFor(preludeOffers(state, 'red', 'Construction', 'Construction'))).toEqual([])
    expect(actionsFor(preludeOffers(holding(state, 'red', ENGINEERS), 'red', 'Construction', 'Construction'))).toContain('Build')
  })

  /** Loyal Marines: "Prelude: discard this to place 3 ships in a system you control." */
  it('Loyal Marines places its 3 ships, and buys the Battle option with any resource', () => {
    const state = holding(onlyHolding(fresh(), 'red', 'Fuel'), 'red', MARINES)
    expect(guildPreludes(state, 'red').filter((g) => g.kind === 'ships')).toHaveLength(1)
    expect(preludeOffers(state, 'red', 'Mobilization', 'Mobilization').some((o) => o.kind === 'battle-option')).toBe(true)
  })
})

describe('Galactic Bards (f06-10)', () => {
  /**
   * "Once per turn, after you Surpass or Pivot, if an ambition has not been declared yet this
   * round, you may declare an ambition matching the number on your card."
   */
  it('offers the declaration, once per turn, by its printed rules', () => {
    const played = { faction: 'red' as const, cardId: 'Aggression-4', kind: 'surpass' as const }
    const state = { ...holding(fresh(), 'red', BARDS), roundPlays: [played], ambitionable: [{ high: 5, low: 3 }], declared: [] }
    expect(hasGuild(state, 'red', 'bc25')).toBe(true)
    const check = { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' }
    const offered = labels(advance(stoppable(state), check, terminal).continue)
    expect(offered.some((l) => l.includes('Galactic Bards') && l.startsWith('Declare'))).toBe(true)
    // The mark is the printed card's, so the printing shares its once a turn.
    const used = { ...state, usedThisTurn: ['bc25'] }
    expect(labels(advance(stoppable(used), check, terminal).continue).join()).not.toMatch(/Galactic Bards/)
  })
})

describe('the Unions (f06-11, f06-12)', () => {
  /** "Prelude: take a face-up Mobilization (Aggression) card played this round by a rival." */
  it('take a card of their suit played this round by a rival', () => {
    for (const union of [SPACING_UNION, ARMS_UNION]) {
      const suit = UNION_SUITS[rulesOf(union)]!
      const base = fresh()
      const card = `${suit}-3`
      expect(parseCardId(card).suit).toBe(suit)
      const state = {
        ...holding(base, 'red', union),
        cards: move(base.cards, card, CardLocation.played('yellow')),
        roundPlays: [{ faction: 'yellow' as const, cardId: card, kind: 'pivot' as const }],
      }
      expect(guildPreludes(state, 'red').some((g) => g.kind === 'take-played' && g.taken === card && g.card === union)).toBe(true)
    }
  })
})

describe('Outrage Spreads (f06-13, f06-14), secured', () => {
  /**
   * "When secured: you may choose an Outrage type. Every player, including you, must Provoke
   * Outrage of that type. Discard this card." The Crisis is the campaign's (`court.ts`).
   */
  it('offers each type, and every player provokes the one chosen', () => {
    for (const card of OUTRAGE_SPREADS) {
      const state = stoppable(put(fresh(), card, CourtPile.discard()))
      const c = advance(state, { type: 'vox/trigger', faction: 'red', card, then: STOP }, terminal).continue
      expect(labels(c)).toEqual(expect.arrayContaining(['Spread Material outrage', 'Spread Psionic outrage']))
      const step = advance(state, { type: 'vox/outrage', faction: 'red', resource: 'Relic', card, then: STOP }, terminal)
      for (const f of THREE) expect(isOutraged(step.state, f, 'Relic')).toBe(true)
      expect(step.state.log).toContain('Outrage Spreads discarded')
    }
  })
})
