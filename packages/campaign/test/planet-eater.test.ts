/**
 * The Planet Breaker kept for Act III, both sides of its Act II Resolution card, and Planet-Eater
 * Loose (`planet-eater.ts`), PR L3 of docs/30.
 */

import {
  CardLocation,
  CourtPile,
  EMPATHS_VISION,
  FACES,
  LIBRARIANS,
  Location,
  PASSAGE_STORMS,
  PLANET_EATER_LOOSE,
  PLANET_HAMMER,
  REFUGEES,
  TWISTED_PASSAGE,
  UNHANDLED,
  advance,
  applyExternal,
  attachedCards,
  contentsOf,
  courtCard,
  figureId,
  isOutraged,
  locationOf,
  move,
  parseFigureId,
  place,
  planetResource,
  recordRulesVersion,
  register,
  rng,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, AmbitionWin, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COURT_SCRAP,
  EATER_HITS,
  FATE,
  FATE_ACTS,
  FRAGMENTS,
  ON_BREAKING_WORLDS,
  PLANET_BREAKER_ACT_THREE,
  brokenWorlds,
  buildingsBroken,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  fragmentsOnMap,
  grandAmbitionsNow,
  hammerToken,
  isBuilt,
  membersOf,
  preparePlanets,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { BoardSlot, SLOTS } from '../src/flagship.js'
import { resolveFate } from '../src/resolution.js'

import { readOn, rolled } from './read-on.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const HEX: SystemId = '5-Hex'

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
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => actions(r).some((a) => a.type === 'test/stop')
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const deckOf = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())
const step = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const on = (s: SystemId): string => Location.system(s)
const agentsAt = (state: GameState, where: string): number =>
  contentsOf(state.figures, where).filter((id) => parseFigureId(id).piece === 'Agent').length
const pieces = (state: GameState, where: string): string[] =>
  contentsOf(state.figures, where)
    .map((id) => `${parseFigureId(id).color} ${parseFigureId(id).piece}`)
    .sort()

/** A table in `act`: red the Planet Breaker, who has taken every Fragment, and no piece on the map. */
function table(act = 3, rulesVersion?: number, players = 4): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, on(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state: GameState = {
    ...r.state,
    figures,
    courtCards,
    damaged: [],
    act,
    chapter: 1,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(seats.map((f) => [f, 0])),
    initiativeOrder: seats,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'planet-breaker' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    hammer: { planetBreaker: 'red', fragments: [] },
  })
}

/** A Court card in a slot of the row, with what was there under the deck, or in any pile. */
function row(state: GameState, slot: number, card: string): GameState {
  const pile = CourtPile.slot(slot)
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, pile)]) courtCards = move(courtCards, id, CourtPile.deck())
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
}
function to(state: GameState, pile: string, card: string): GameState {
  const held = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: held.at.has(card) ? move(held, card, pile) : place(held, [card], pile) }
}

/** `n` pieces from a color's supply, somewhere. */
function put(state: GameState, where: string, color: ColorId, piece: string, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color))
    .filter((id) => parseFigureId(id).piece === piece)
    .slice(0, n)
  if (ids.length < n) throw new Error(`${color} has ${ids.length} ${piece} in supply, not ${n}`)
  let figures = state.figures.contents.has(where) ? state.figures : register(state.figures, where)
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures }
}

const TYPE = planetResource(table(), HEX)!
const planets = table().board.systems.filter((s) => !systemInfo(s).isGate)

describe('the Planet Breaker kept for Act III', () => {
  const outraged = (state: GameState, ...who: FactionId[]): GameState => ({
    ...state,
    outraged: Object.fromEntries(who.map((f) => [f, ['Fuel'] as Resource[]])),
  })
  const won = (faction: FactionId, ambition: AmbitionWin['ambition']): AmbitionWin => ({ faction, ambition, power: 3 })
  const met = (state: GameState, wins: readonly AmbitionWin[] = []): boolean[] =>
    PLANET_BREAKER_ACT_THREE.grandAmbitions!.map((g) => g.fulfilled(state, 'red', { ambitionWins: wins, ambitionPlaces: [] }).met)
  /** Every player Outraged, and two cities on Breaking Worlds with one on the map: both met in chapter 1. */
  const both = (): GameState =>
    put(put(put(outraged(table(), ...SEATS), ON_BREAKING_WORLDS, 'blue', 'City'), ON_BREAKING_WORLDS, 'white', 'Starport'), on(HEX), 'red', 'City')

  it('is built from version 47, with an objective to read and no card gained', () => {
    expect([46, 47].map((v) => isBuilt('planet-breaker', 3, v))).toEqual([false, true])
    expect(FATE['planet-breaker'].last).toMatchObject({ objective: 'Break the Worlds of the Reach', cards: [] })
  })

  it('sets up with a reminder, keeping the pieces on Breaking Worlds, and with no objective marker', () => {
    const state = both()
    const r = FATE_ACTS['planet-breaker'][3]!.setUp(state, 'red', STOP)
    expect(r.state.figures).toEqual(state.figures)
    expect(r.state.courtCards).toEqual(state.courtCards)
    expect(campaignState(r.state).objectives).toEqual({})
    expect(said(state, r.state)).toEqual([
      'red is the Planet Breaker: Break the Worlds of the Reach',
      'Breaking Worlds has 2 buildings on it from Act II',
      "A reminder: when a Broken World token is placed, every player Provokes Outrage of that planet's type",
    ])
  })

  it('has neither where a Rival won Warlord, and both where it was tied, not declared or their own', () => {
    expect(met(both())).toEqual([true, true])
    expect(met(both(), [won('blue', 'Warlord')])).toEqual([false, false])
    expect(met(both(), [won('red', 'Warlord'), won('blue', 'Tyrant')])).toEqual([true, true])
    const tied = PLANET_BREAKER_ACT_THREE.grandAmbitions!.map((g) =>
      g.fulfilled(both(), 'red', {
        ambitionWins: [],
        ambitionPlaces: [{ ambition: 'Warlord', first: undefined, tied: ['blue', 'white'], second: undefined }],
      } as Parameters<typeof g.fulfilled>[2]).met,
    )
    expect(tied).toEqual([true, true])
  })

  it('asks Outrage of every player, their own too', () => {
    expect(met(outraged(both(), 'yellow', 'blue', 'white'))[0]).toBe(false)
    expect(met(outraged(both(), 'red', 'yellow', 'blue'))[0]).toBe(false)
    expect(grandAmbitionsNow(outraged(both(), 'red', 'blue'), 'red')![0]!.why).toBe(
      'no Outrage for yellow and white, with no Rival first in Warlord',
    )
  })

  it("counts more buildings on Breaking Worlds than the chapter's number, and no Banner or Bunker", () => {
    expect([1, 2].map((chapter) => met({ ...both(), chapter })[1])).toEqual([true, false])
    let flat = both()
    flat = { ...flat, figures: place(flat.figures, [figureId('blue', 'Banner', 1), figureId('blue', 'Bunker', 1)], ON_BREAKING_WORLDS) }
    expect(buildingsBroken(flat)).toBe(2)
    expect(met({ ...flat, chapter: 2 })[1]).toBe(false)
    expect(met(put({ ...both(), chapter: 2 }, ON_BREAKING_WORLDS, 'free', 'City'))[1]).toBe(true)
    expect(grandAmbitionsNow({ ...both(), chapter: 2 }, 'red')![1]!.why).toBe(
      "2 buildings on Breaking Worlds to the chapter's 2, with no Rival first in Warlord",
    )
  })

  it("is met with no building on the map, where a Flagship's board is not on it", () => {
    const bare = { ...table(), chapter: 4 }
    expect(met(bare)[1]).toBe(true)
    expect(met(put(bare, on(HEX), 'free', 'City'))[1]).toBe(false)
    expect(met(put(bare, on(HEX), 'white', 'Starport'))[1]).toBe(false)
    let figures = place(bare.figures, [figureId('blue', 'Flagship', 1)], on(HEX))
    for (const slot of SLOTS) figures = register(register(figures, BoardSlot.upgrade('blue', slot)), BoardSlot.armor('blue', slot))
    expect(met(put({ ...bare, figures }, BoardSlot.upgrade('blue', 'hull'), 'blue', 'City'))[1]).toBe(true)
  })
})

describe("the Planet Breaker's Act II Resolution card", () => {
  const resolved = (left: number, change: (state: GameState) => GameState = (s) => s, rulesVersion?: number): GameState =>
    resolveFate(change(withCampaignState(table(2, rulesVersion), { objectives: { red: left } })), 'red')
  const armed = (state: GameState): GameState => ({ ...state, lores: { red: [PLANET_HAMMER] } })

  it('completed: scraps Planet-Eater Loose, and keeps the Hammer and the pieces on Breaking Worlds', () => {
    const state = resolved(0, (s) => armed(put(s, ON_BREAKING_WORLDS, 'blue', 'City', 2)))
    expect(resolutionOf(state, 'red')).toMatchObject({ fate: 'planet-breaker', act: 2, completed: true, applied: true })
    expect(at(state, PLANET_EATER_LOOSE)).toBe(COURT_SCRAP)
    expect(state.lores['red']).toEqual([PLANET_HAMMER])
    expect(buildingsBroken(state)).toBe(2)
  })

  it('failed: Planet-Eater Loose joins the Court deck, and the Fragments and the Hammer token leave the map', () => {
    const state = resolved(9, (s) => withCampaignState(s, { hammer: { planetBreaker: 'red', fragments: [HEX, '1-Hex', '2-Hex'] } }))
    expect(resolutionOf(state, 'red')).toMatchObject({ completed: false, applied: true })
    expect(at(state, PLANET_EATER_LOOSE)).toBe(CourtPile.deck())
    expect(fragmentsOnMap(state)).toEqual([])
    expect(at(state, PLANET_HAMMER)).toBe(COURT_SCRAP)

    const prepared = resolved(6, (s) => armed(withCampaignState(s, { hammer: { planetBreaker: 'red', fragments: [], token: HEX } })))
    expect(hammerToken(prepared)).toBeUndefined()
    expect(prepared.lores['red']).toEqual([])
  })

  it('failed: takes the Planet Hammer from whoever has it by then, and a planet they broke stays broken', () => {
    const state = resolved(6, (s) => ({
      ...withCampaignState(s, { hammer: { planetBreaker: 'red', fragments: [], broken: [HEX] } }),
      lores: { blue: [PLANET_HAMMER] },
    }))
    expect(state.lores['blue']).toEqual([])
    expect(brokenWorlds(state)).toEqual([HEX])
  })

  it('is applied from version 47, and only said in a game begun before', () => {
    const old = resolved(6, armed, 46)
    expect(at(old, PLANET_EATER_LOOSE)).toBeUndefined()
    expect(old.lores['red']).toEqual([PLANET_HAMMER])
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })
})

describe("Planet-Eater Loose's Crisis", () => {
  /** The Court row with it in slot 2, and the event dice at `HEX`. The die rolled again shows `again`. */
  function loose(again: 'Hex' | 'Arrow'): GameState {
    const base = row(table(), 2, PLANET_EATER_LOOSE)
    const state = withCampaignState(base, {
      lastEvent: { chapter: 1, round: 1, roller: 'yellow', outcome: 'crises', cluster: 5, symbol: 'Hex' },
    })
    for (let seed = 1; seed < 200; seed++) {
      const r = step({ ...state, rng: rng(seed) }, CRISES)
      if (r.state.log.some((l) => l.startsWith(`Planet-Eater Loose: the event die was rolled again: ${again}`))) return { ...state, rng: rng(seed) }
    }
    throw new Error('no such roll')
  }
  const CRISES: Action = { type: 'campaign/court-crises', slots: [2], then: STOP }
  const crisis = (state: GameState): GameState => readOn(step(state, CRISES), registry).state

  it('breaks the rolled planet on the same symbol, with nobody acting', () => {
    let state = put(put(put(loose('Hex'), on(HEX), 'red', 'City'), on(HEX), 'free', 'City'), on(HEX), 'blue', 'Ship', 3)
    state = withCampaignState(state, { commonwealth: { members: ['red', 'blue'], marker: undefined } })
    const guild = deckOf(state).find((id) => courtCard(id).kind === 'guild' && courtCard(id).suit === TYPE)!
    state = put(row(state, 1, guild), Location.court(1), 'white', 'Agent', 2)
    const r = step(state, CRISES)
    // A stop on what it did, and no Rival asked to battle first, though blue controls the planet.
    expect(actions(r).map((a) => a.type)).toEqual(['campaign/event-continue'])
    expect(asked(r)).toBe('yellow')
    expect(campaignState(r.state).step).toMatchObject({ kind: 'court', card: PLANET_EATER_LOOSE, slot: 2, systems: [HEX] })

    const after = readOn(r, registry).state
    expect(brokenWorlds(after)).toEqual([HEX])
    expect(SEATS.map((f) => isOutraged(after, f, TYPE))).toEqual([true, true, true, true])
    expect(pieces(after, ON_BREAKING_WORLDS)).toEqual(['free City', 'red City'])
    expect(pieces(after, on(HEX))).toEqual(['blue Ship', 'blue Ship', 'blue Ship'])
    for (const f of SEATS) expect(contentsOf(after.figures, Location.trophies(f))).toEqual([])
    expect(membersOf(after)).toEqual(['red', 'blue'])
    // The Refugees go on the deck and straight into the slot of the Guild card scrapped.
    const refugees = REFUGEES.find((c) => courtCard(c).suit === TYPE)!
    expect([at(after, guild), at(after, refugees)]).toEqual([COURT_SCRAP, CourtPile.slot(1)])
    // White's two agents came home from it, and one of those in supply went on white's Outrage
    // slot.
    expect(contentsOf(after.figures, Location.court(1))).toEqual([])
    expect(agentsAt(after, Location.reserve('white'))).toBe(agentsAt(state, Location.reserve('white')) + 1)
    // It stays, and nobody's objective or Power moves.
    expect(at(after, PLANET_EATER_LOOSE)).toBe(CourtPile.slot(2))
    expect(after.power).toEqual(state.power)
  })

  it('does nothing on another symbol, and stays', () => {
    const state = put(loose('Arrow'), on(HEX), 'red', 'City')
    const after = crisis(state)
    expect(said(state, after)[0]).toBe(
      'Planet-Eater Loose: the event die was rolled again: Arrow, not Hex as before, so nothing breaks',
    )
    expect([brokenWorlds(after), after.outraged, after.figures]).toEqual([[], {}, state.figures])
    expect(at(after, PLANET_EATER_LOOSE)).toBe(CourtPile.slot(2))
  })

  it("leaves the event's own roll for the Crises after it, while the die shows the new symbol", () => {
    const base = loose('Arrow')
    const state = withCampaignState(
      { ...base, figures: register(base.figures, on(TWISTED_PASSAGE)) },
      { passages: { exit: 'Hex', stopping: false, storming: undefined, stormsAttached: true, stormsResume: undefined } },
    )
    const after = crisis(state)
    expect(campaignState(after).lastEvent).toEqual(campaignState(state).lastEvent)
    expect(campaignState(after).passages?.exit).toBe('Arrow')
  })

  it('does not break a Broken World again, nor a seventh planet', () => {
    const provoked = (broken: readonly SystemId[]): GameState => {
      const state = loose('Hex')
      return crisis(withCampaignState(state, { hammer: { planetBreaker: 'red', fragments: [], broken } }))
    }
    const again = provoked([HEX])
    expect([brokenWorlds(again), again.outraged]).toEqual([[HEX], {}])
    expect(again.log).toContain(`Planet-Eater Loose: the event die was rolled again: Hex, the same symbol, but ${HEX} is a Broken World already`)
    const six = planets.filter((s) => s !== HEX).slice(0, FRAGMENTS)
    const seventh = provoked(six)
    expect([brokenWorlds(seventh), seventh.outraged]).toEqual([six, {}])
    expect(seventh.log.some((l) => l.includes(`so ${HEX} does not break`))).toBe(true)
    expect(brokenWorlds(provoked(six.slice(1)))).toEqual([...six.slice(1), HEX])
  })

  it('leaves the Hammer no token to Prepare with once six planets are broken', () => {
    const armed = (broken: readonly SystemId[]): GameState => ({
      ...withCampaignState(put(table(), on(HEX), 'red', 'Ship', 2), { hammer: { planetBreaker: 'red', fragments: [], broken } }),
      lores: { red: [PLANET_HAMMER] },
    })
    const six = planets.filter((s) => s !== HEX).slice(0, FRAGMENTS)
    expect(preparePlanets(armed(six.slice(1)), 'red')).toEqual([HEX])
    expect(preparePlanets(armed(six), 'red')).toEqual([])
  })
})

describe('Planet-Eater Loose, secured', () => {
  const SECURE: Action = { type: 'action/secure', faction: 'red', slot: 2, then: STOP }
  const hits = (r: RuleResult): number => {
    const now = campaignState(r.state).step
    if (now?.kind !== 'subdue') throw new Error('no roll is on show')
    return now.hits
  }
  /** Red with `mine` agents on it and blue with `theirs`, and cards in the action discard pile. */
  function manned(mine: number, theirs = 0): GameState {
    let state = row(table(), 2, PLANET_EATER_LOOSE)
    if (mine > 0) state = put(state, Location.court(2), 'red', 'Agent', mine)
    if (theirs > 0) state = put(state, Location.court(2), 'blue', 'Agent', theirs)
    let { cards } = state
    for (const id of contentsOf(cards, CardLocation.hand('white')).slice(0, 2)) cards = move(cards, id, CardLocation.discard())
    return { ...state, cards }
  }
  /** The same state, with the generator set so that the first roll passes `test`. */
  function rolling(state: GameState, test: (hits: number) => boolean, action: Action = SECURE): GameState {
    for (let seed = 1; seed < 500; seed++) if (test(hits(step({ ...state, rng: rng(seed) }, action)))) return { ...state, rng: rng(seed) }
    throw new Error('no such roll')
  }
  const goOn = (r: RuleResult): RuleResult => applyExternal(r, actions(r).find((a) => a.type === 'campaign/event-continue')!, registry)

  it("rolls a skirmish die for every player's agent on it, up to the six there are, and stops to show them", () => {
    for (const [mine, theirs, dice] of [[1, 0, 1], [3, 1, 4], [4, 3, 6]] as const) {
      const state = manned(mine, theirs)
      const r = step(state, SECURE)
      const now = campaignState(r.state).step
      if (now?.kind !== 'subdue') throw new Error('no roll is on show')
      expect(now.rolls).toHaveLength(dice)
      expect(now.rolls.every((d) => d.die === 'Skirmish')).toBe(true)
      expect(now.hits).toBe(now.rolls.filter((d) => FACES.Skirmish[d.face - 1]!.hits > 0).length)
      expect([asked(r), actions(r).map((a) => a.type)]).toEqual(['red', ['campaign/event-continue']])
      // Nothing has moved yet.
      expect(r.state.figures).toEqual(state.figures)
      expect(r.state.courtCards).toEqual(state.courtCards)
    }
  })

  it('with 3 hits gives 3 Power and the bottom card of the discard pile, and is buried', () => {
    const state = rolling(manned(4, 2), (n) => n >= EATER_HITS)
    const bottom = contentsOf(state.cards, CardLocation.discard())[0]!
    const next = deckOf(state)[0]!
    const r = goOn(step(state, SECURE))
    expect(stopped(r)).toBe(true)
    expect(campaignState(r.state).step).toBeUndefined()
    expect(r.state.power['red']).toBe(3)
    expect(locationOf(r.state.cards, bottom)).toBe(CardLocation.hand('red'))
    expect(deckOf(r.state).at(-1)).toBe(PLANET_EATER_LOOSE)
    expect(at(r.state, next)).toBe(CourtPile.slot(2))
    expect(contentsOf(r.state.figures, Location.court(2))).toEqual([])
    expect(agentsAt(r.state, Location.captives('red'))).toBe(2)
    expect(agentsAt(r.state, Location.reserve('red'))).toBe(agentsAt(state, Location.reserve('red')) + 4)
  })

  it('with fewer stays, with every agent on it, and gives nothing', () => {
    const state = rolling(manned(4, 2), (n) => n < EATER_HITS)
    const r = goOn(step(state, SECURE))
    expect(stopped(r)).toBe(true)
    expect([r.state.figures, r.state.courtCards, r.state.cards, r.state.power]).toEqual([
      state.figures,
      state.courtCards,
      state.cards,
      state.power,
    ])
    expect(r.state.log.at(-1)).toBe('red secured Planet-Eater Loose, with too few hits: it stays in the Court, and so do the agents on it')
  })

  it('is rolled for by a ransack too, which takes the agents as Trophies', () => {
    const RANSACK: Action = { ...SECURE, type: 'action/ransack' }
    const state = rolling(manned(1, 5), (n) => n >= EATER_HITS, RANSACK)
    const r = goOn(step(state, RANSACK))
    expect(agentsAt(r.state, Location.trophies('red'))).toBe(5)
    expect(agentsAt(r.state, Location.captives('red'))).toBe(0)
    expect([r.state.power['red'], deckOf(r.state).at(-1)]).toEqual([3, PLANET_EATER_LOOSE])
    const failed = rolling(manned(1, 5), (n) => n < EATER_HITS, RANSACK)
    expect(goOn(step(failed, RANSACK)).state.figures).toEqual(failed.figures)
  })

  it('draws nothing from an empty discard pile, and leaves the slot empty with no card to refill it', () => {
    let state = manned(5)
    let { cards, courtCards } = state
    for (const id of [...contentsOf(cards, CardLocation.discard())]) cards = move(cards, id, CardLocation.hand('white'))
    for (const id of [...deckOf(state)]) courtCards = move(courtCards, id, CourtPile.discard())
    state = rolling({ ...state, cards, courtCards }, (n) => n >= EATER_HITS)
    const after = goOn(step(state, SECURE)).state
    expect(after.log).toContain('red drew nothing, as the action discard pile is empty')
    expect([contentsOf(after.courtCards, CourtPile.slot(2)), deckOf(after)]).toEqual([[], [PLANET_EATER_LOOSE]])
  })

  it('gives up a card attached to it whichever way the roll goes', () => {
    for (const test of [(n: number) => n < EATER_HITS, (n: number) => n >= EATER_HITS]) {
      const state = rolling(to(manned(4), CourtPile.attached(2), 'bc01'), test)
      const after = goOn(step(state, SECURE)).state
      expect(at(after, 'bc01')).toBe(CourtPile.secured('red'))
    }
  })

  it('keeps Passage Storms attached where it stays, and is replaced by it where it goes', () => {
    const base = manned(4)
    const state = withCampaignState(
      { ...to(base, CourtPile.attached(2), PASSAGE_STORMS), figures: register(base.figures, on(TWISTED_PASSAGE)) },
      { passages: { exit: 'Arrow', stopping: false, storming: undefined, stormsAttached: true, stormsResume: undefined } },
    )
    const stays = goOn(step(rolling(state, (n) => n < EATER_HITS), SECURE)).state
    expect([contentsOf(stays.courtCards, CourtPile.slot(2)), attachedCards(stays, 2)]).toEqual([[PLANET_EATER_LOOSE], [PASSAGE_STORMS]])
    const goes = goOn(step(rolling(state, (n) => n >= EATER_HITS), SECURE)).state
    expect([contentsOf(goes.courtCards, CourtPile.slot(2)), attachedCards(goes, 2)]).toEqual([[PASSAGE_STORMS], []])
  })

  it('offers Librarians only where another card came into its slot', () => {
    const state = to(manned(4), CourtPile.secured('red'), LIBRARIANS)
    const offered = (test: (n: number) => boolean): boolean =>
      actions(goOn(step(rolling(state, test), SECURE))).some((a) => a.type === 'campaign/librarians-draw')
    expect([offered((n) => n < EATER_HITS), offered((n) => n >= EATER_HITS)]).toEqual([false, true])
  })

  it("rolls no die with no agent on it, as after a ransack's agents have been moved off", () => {
    const state = manned(0)
    const r = step(state, SECURE)
    expect(stopped(r)).toBe(true)
    expect(at(r.state, PLANET_EATER_LOOSE)).toBe(CourtPile.slot(2))
    expect(said(state, r.state)[0]).toBe('Planet-Eater Loose: no agent is on it, so no die is rolled')
  })

  it("lets Empath's Vision roll the blank dice once more, while Empath is declared and it could help", () => {
    const seeing = (state: GameState, declared = true): GameState => ({
      ...state,
      lores: { red: [EMPATHS_VISION] },
      declared: declared ? [{ ambition: 'Empath', marker: { high: 5, low: 3 } } as GameState['declared'][number]] : [],
    })
    const types = (r: RuleResult): string[] => actions(r).map((a) => a.type)
    const [GO, REROLL] = ['campaign/event-continue', 'campaign/planet-eater-reroll']
    const short = rolling(seeing(manned(5)), (n) => n === 1)
    const r = step(short, SECURE)
    expect(types(r)).toEqual([GO, REROLL])
    const before = campaignState(r.state).step
    const again = applyExternal(r, actions(r)[1]!, registry)
    const after = campaignState(again.state).step
    if (before?.kind !== 'subdue' || after?.kind !== 'subdue') throw new Error('no roll is on show')
    // The hit is kept, and only the blanks may differ. It is offered once.
    const hit = before.rolls.findIndex((d) => FACES.Skirmish[d.face - 1]!.hits > 0)
    expect(after.rolls[hit]).toEqual(before.rolls[hit])
    expect(after.rolls).toHaveLength(5)
    // And it says which went back in the cup, for the screen to throw those alone.
    expect([before.again, after.again]).toEqual([undefined, [0, 1, 2, 3, 4].filter((i) => i !== hit)])
    expect(types(again)).toEqual([GO])
    expect(at(goOn(again).state, PLANET_EATER_LOOSE)).toBe(after.hits >= EATER_HITS ? CourtPile.deck() : CourtPile.slot(2))

    expect(types(step(rolling(seeing(manned(5)), (n) => n >= EATER_HITS), SECURE))).toEqual([GO])
    expect(types(step(seeing(manned(2)), SECURE))).toEqual([GO])
    expect(types(step(seeing(short, false), SECURE))).toEqual([GO])
  })
})
