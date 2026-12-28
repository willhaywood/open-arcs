/**
 * The Hegemon kept for Act III (docs/30 section 7.2, PR L1): the setup, the two grand ambitions and
 * what they pay, Happy Hosts, and the cards the Act II Resolution card carries (`happy-hosts.ts`,
 * `grand-ambitions.ts`, `kept-captives.ts`). Act II's Hegemon is `hegemon.test.ts`'s.
 */

import {
  AGAINST_HEGEMONY,
  CardLocation,
  CourtPile,
  HAPPY_HOSTS,
  Location,
  MIND_MANAGERS,
  ResourceSlot,
  UNHANDLED,
  VOW_OF_SURVIVAL,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  isResourceToken,
  locationOf,
  move,
  moveAll,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  securedCards,
  slotsOf,
  startGame,
  takeBackLock,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, FigureId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATE_ACTS,
  GRAND_POWER,
  bannersAt,
  bannersInSupply,
  bannersOnMap,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipOf,
  grandAmbitionsNow,
  grandPower,
  grandResults,
  hostingBanners,
  isBuilt,
  pacifiable,
  resolutionApplies,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { COURT_SCRAP } from '../src/effects.js'
import { hasPlantingBanners } from '../src/hegemon.js'
import { resolveFate } from '../src/resolution.js'

import { readOn, rolled } from './read-on.js'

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
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)
const first = (r: RuleResult, type: string): RuleResult => answered(r, (a) => a.type === type)

/** Red the Hegemon in Act II, before its setup, with every piece and resource in supply and all Outlaws. */
function table(players: number, rulesVersion?: number): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (offered(r)[0] === 'campaign/place') r = first(r, 'campaign/place')
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act: 2,
    chapter: 1,
    declared: [],
    lores: {},
    power: Object.fromEntries(seats.map((f) => [f, 0])),
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    // The others have fates with no grand ambitions, whose Power would be beside the tested.
    fates: { ...campaignState(state).fates, red: 'hegemon', yellow: 'survivalist', blue: 'guardian', white: 'naturalist' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

/** A gate, for the Flagship to be out of the way at, and planets of other clusters. */
const FLAGSHIP_AT: SystemId = '1-Gate'
const HERE: SystemId = '5-Hex'
const THERE: SystemId = '2-Hex'
const AWAY: SystemId = '4-Hex'
const PLANETS = [HERE, THERE, AWAY, '3-Hex', '6-Hex'] as readonly SystemId[]

/** Red the Hegemon at the end of Act II, its ships back in supply and all 8 Banners with it. */
function actTwo(players = 4, rulesVersion?: number): GameState {
  let r = first(FATE_ACTS.hegemon[2]!.setUp(table(players, rulesVersion), 'red', STOP), 'campaign/flagship-place')
  while (offered(r).includes('campaign/hegemon-scrap')) r = first(r, 'campaign/hegemon-scrap')
  expect(stopped(r)).toBe(true)
  let { figures } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) {
      if (parseFigureId(id).piece !== 'Flagship') figures = move(figures, id, Location.reserve(parseFigureId(id).color))
    }
  }
  figures = move(figures, flagshipOf(r.state, 'red')!, Location.system(FLAGSHIP_AT))
  return { ...r.state, figures, damaged: [] }
}

const setUp = (state: GameState): RuleResult => FATE_ACTS.hegemon[3]!.setUp({ ...state, act: 3, chapter: 1 }, 'red', STOP)
/** Red the Hegemon in Act III, with the setup done. */
const hosting = (players = 4): GameState => setUp(actTwo(players)).state

/** `n` pieces moved from a color's supply, damaged if asked. */
function sent(state: GameState, where: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  return { ...state, figures: moveAll(state.figures, ids, where), damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const put = (state: GameState, s: SystemId, color: ColorId, piece: string, n = 1, damaged = false): GameState =>
  sent(state, Location.system(s), color, piece, n, damaged)
/** Pieces of a color's among a player's Captives. */
const captive = (state: GameState, color: ColorId, piece = 'Agent', n = 1, by: FactionId = 'red'): GameState =>
  sent(state, Location.captives(by), color, piece, n)
const planted = (state: GameState, ...at: readonly SystemId[]): GameState =>
  at.reduce((next, s) => ({ ...next, figures: move(next.figures, bannersInSupply(next, 'red')[0]!, Location.system(s)) }), state)
const inBox = (state: GameState, by: FactionId = 'red'): string[] =>
  contentsOf(state.figures, Location.captives(by)).map((id) => `${parseFigureId(id).color} ${parseFigureId(id).piece}`).sort()
const inSupply = (state: GameState, color: ColorId, piece: string): number =>
  contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).length

function holding(state: GameState, who: FactionId, ...cards: string[]): GameState {
  let { courtCards } = state
  for (const card of cards) {
    const pile = CourtPile.secured(who)
    courtCards = courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile)
  }
  return { ...state, courtCards }
}
/** A card in a court slot, with what was there under the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  const pile = CourtPile.slot(slot)
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
}

const declaring = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 })),
})
const score = (state: GameState): RuleResult => registry.get('campaign').perform(state, { type: 'ambition/score' })
const gained = (before: GameState, after: GameState): Record<string, number> =>
  Object.fromEntries(before.factions.map((f) => [f, (after.power[f] ?? 0) - (before.power[f] ?? 0)]).filter(([, n]) => n !== 0))
const met = (state: GameState): boolean[] => grandResults(state).find((g) => g.faction === 'red')!.tests.map((t) => t.met)

const take = (state: GameState, action: string, who: FactionId = 'red'): RuleResult =>
  step({ ...state, current: who }, { type: 'action/take', faction: who, action, then: STOP })
const alts = (r: RuleResult): unknown[] => actions(r).filter((a) => a.type === 'action/guild-alt').map((a) => a['alt'])
const alt = (r: RuleResult, id: string): RuleResult => answered(r, (a) => a.type === 'action/guild-alt' && a['alt'] === id)

describe('the Hegemon is built for Act III', () => {
  it('from rules version 45, with a card, two grand ambitions and no Resolution card', () => {
    expect(isBuilt('hegemon', 3)).toBe(true)
    expect(isBuilt('hegemon', 3, 44)).toBe(false)
    expect(isBuilt('hegemon', 1)).toBe(false)
    expect(FATE.hegemon.last).toEqual({ objective: 'Form One Body, One Mind', cards: [HAPPY_HOSTS] })
    expect(FATE_ACTS.hegemon[3]!.grandAmbitions!.map((g) => g.asks)).toEqual([
      'No Rival wins Tyrant',
      "More Banners on the map than the chapter's number",
    ])
    expect(FATE_ACTS.hegemon[3]!.resolve).toBeUndefined()
  })
})

describe("the Hegemon's setup for Act III", () => {
  it('gives Happy Hosts and no objective marker, and leaves the Flagship and the Banners as they are', () => {
    for (const players of [2, 3, 4]) {
      const before = planted(actTwo(players), HERE)
      const r = setUp(before)
      expect(r.continue).toEqual({ kind: 'then', action: STOP })
      expect(securedCards(r.state, 'red')).toEqual([...securedCards(before, 'red'), HAPPY_HOSTS])
      expect(said(before, r.state)).toEqual(['red is the Hegemon: Form One Body, One Mind', 'red gained Happy Hosts'])
      expect(r.state.figures).toBe(before.figures)
      expect([bannersOnMap(r.state), bannersInSupply(r.state, 'red').length]).toEqual([1, 7])
      // Planting Banners is the Flagship's owner's, for as long as they have it.
      expect(hasPlantingBanners(r.state, 'red')).toBe(true)
    }
  })
})

describe('the grand ambitions', () => {
  it('pay by the chapter, for one and for both', () => {
    expect(GRAND_POWER).toEqual({ 1: [2, 4], 2: [3, 8], 3: [4, 14], 4: [5, 20] })
    expect([0, 1, 2].map((n) => grandPower(3, n))).toEqual([0, 4, 14])
    expect(() => grandPower(5, 1)).toThrow(/no chapter 5/)
  })

  it('are scored with the chapter, for one or both, in each of the four chapters', () => {
    for (const chapter of [1, 2, 3, 4]) {
      const state = { ...hosting(), chapter }
      // Nobody declared Tyrant, so no Rival won it. As many Banners as the chapter's number are not more.
      const one = score(planted(state, ...PLANETS.slice(0, chapter))).state
      expect([met(one), gained(state, one)]).toEqual([[true, false], { red: GRAND_POWER[chapter]![0] }])
      const both = score(planted(state, ...PLANETS.slice(0, chapter + 1))).state
      expect([met(both), gained(state, both)]).toEqual([[true, true], { red: GRAND_POWER[chapter]![1] }])
    }
  })

  it('are said in one log line, and kept for the screens until the next scoring', () => {
    const both = planted(hosting(), HERE, THERE)
    expect(said(both, score(both).state)).toContain(
      'red fulfilled both grand ambitions for 4 Power: no Rival first in Tyrant, and 2 Banners on the map in chapter 1',
    )
    const one = planted(hosting(), HERE)
    expect(said(one, score(one).state)).toContain(
      'red fulfilled one grand ambition for 2 Power: no Rival first in Tyrant. Not the other: 1 Banner on the map in chapter 1, which takes 2',
    )
    const neither = declaring(captive(hosting(), 'red', 'Agent', 1, 'blue'), 'Tyrant')
    const none = score(neither).state
    expect(said(neither, none)).toContain(
      'red fulfilled neither grand ambition: blue first in Tyrant, and 0 Banners on the map in chapter 1, which takes 2',
    )
    expect(grandResults(none)).toEqual([
      {
        faction: 'red',
        power: 0,
        tests: [
          { asks: 'No Rival wins Tyrant', met: false, why: 'blue first in Tyrant' },
          { asks: "More Banners on the map than the chapter's number", met: false, why: '0 Banners on the map in chapter 1, which takes 2' },
        ],
      },
    ])
    expect(grandResults(neither)).toEqual([])
  })

  it('no Rival wins Tyrant: met by a win of their own, by a tie, and with nobody first', () => {
    const rival = (state: GameState): GameState => captive(state, 'white', 'Agent', 1, 'blue')
    const tyrant = (state: GameState): boolean => met(score(declaring(state, 'Tyrant')).state)[0]!
    expect(tyrant(hosting())).toBe(true)
    expect(tyrant(rival(hosting()))).toBe(false)
    expect(tyrant(captive(rival(hosting()), 'yellow'))).toBe(true)
    expect(tyrant(captive(hosting(), 'yellow'))).toBe(true)
    // Two Rivals tied for first: neither won it.
    expect(tyrant(captive(rival(hosting()), 'red', 'Agent', 1, 'yellow'))).toBe(true)
    // A Rival's win of another ambition is none of this one's.
    expect(met(score(rival(hosting())).state)[0]).toBe(true)
  })

  it('counts a damaged Banner and two at one planet, and none among Trophies or in supply', () => {
    const state = planted(hosting(), HERE, HERE)
    const worn = { ...state, damaged: [bannersAt(state, HERE)[0]!] }
    expect(met(score(worn).state)[1]).toBe(true)
    const lost = { ...state, figures: move(state.figures, bannersAt(state, HERE)[0]!, Location.trophies('blue')) }
    expect(met(score(lost).state)[1]).toBe(false)
  })

  it('are paid beside what the ambitions pay, and never to a fate without them', () => {
    const state = declaring(captive(planted(hosting(), HERE, THERE), 'blue'), 'Tyrant')
    const after = score(state).state
    const plain = score(withCampaignState(state, { fates: { ...campaignState(state).fates, red: 'judge' } })).state
    expect(grandResults(plain)).toEqual([])
    expect(gained(plain, after)).toEqual({ red: 4 })
    // Nor in Act II, whose Hegemon has a marker instead.
    expect(grandResults(score({ ...state, act: 2 }).state)).toEqual([])
    // Nor in a game begun before the Hegemon's Act III was built.
    expect(grandResults(score({ ...state, rulesVersion: 44 }).state)).toEqual([])
  })

  it('stand now as they would be scored, for the screens', () => {
    const state = declaring(captive(planted(hosting(), HERE, THERE), 'red', 'Agent', 1, 'blue'), 'Tyrant')
    const now = grandAmbitionsNow(state, 'red')!
    expect(now.map((t) => t.met)).toEqual([false, true])
    expect(now).toEqual(grandResults(score(state).state)[0]!.tests)
    expect(grandAmbitionsNow(state, 'blue')).toBeUndefined()
  })
})

describe('Happy Hosts: Pacify', () => {
  /** Red in control of `HERE` with 3 fresh ships there. */
  const held = (state = hosting()): GameState => put(state, HERE, 'red', 'Ship', 3)

  it("captures every damaged ship that is not Loyal in the systems they control, all at once, for the Secure", () => {
    let state = put(put(held(), HERE, 'blue', 'Ship', 2, true), HERE, 'blue', 'Ship')
    state = put(put(state, HERE, 'empire', 'Ship', 1, true), HERE, 'red', 'Ship', 1, true)
    state = put(put(state, THERE, 'red', 'Ship', 2), THERE, 'yellow', 'Ship', 1, true)
    // Blue controls this one, so its damaged ship is not red's to take.
    state = put(put(state, AWAY, 'blue', 'Ship', 2), AWAY, 'yellow', 'Ship', 1, true)
    const r = alt(take(state, 'Secure'), 'pacify')
    expect(stopped(r)).toBe(true)
    expect(inBox(r.state)).toEqual(['blue Ship', 'blue Ship', 'empire Ship', 'yellow Ship'])
    expect(said(state, r.state)).toEqual([`red captured 1 yellow Ship, 2 blue Ships and 1 Imperial Ship in ${THERE} and ${HERE} (Happy Hosts)`])
    // Red's own is still there and damaged, and a Captive is not a damaged piece.
    expect(r.state.damaged.map((id) => parseFigureId(id).color).sort()).toEqual(['red', 'yellow'])
  })

  it('needs a damaged ship of theirs in a system they control', () => {
    expect(alts(take(put(held(), HERE, 'blue', 'Ship'), 'Secure'))).not.toContain('pacify')
    expect(alts(take(put(held(), THERE, 'blue', 'Ship', 1, true), 'Secure'))).not.toContain('pacify')
    expect(alts(take(put(held(), HERE, 'blue', 'City', 1, true), 'Secure'))).not.toContain('pacify')
    const ready = put(held(), HERE, 'blue', 'Ship', 1, true)
    expect(pacifiable(ready, 'red')).toHaveLength(1)
    expect(alts(take(ready, 'Secure'))).toContain('pacify')
    // The card's holder alone has it.
    expect(alts(take(put(put(hosting(), HERE, 'blue', 'Ship', 3), HERE, 'red', 'Ship', 1, true), 'Secure', 'blue'))).not.toContain('pacify')
  })

  it('makes them Captives: they count for Tyrant, and go home to their own supply', () => {
    const state = put(held(), HERE, 'blue', 'Ship', 2, true)
    const taken = declaring(alt(take(state, 'Secure'), 'pacify').state, 'Tyrant')
    const after = score(taken).state
    expect(after.ambitionWins).toEqual([expect.objectContaining({ faction: 'red', ambition: 'Tyrant' })])
    expect(inBox(after)).toEqual([])
    expect(inSupply(after, 'blue', 'Ship')).toBe(inSupply(state, 'blue', 'Ship') + 2)
  })
})

describe('Happy Hosts: the Captives kept', () => {
  const captives = (state: GameState): GameState => declaring(captive(captive(state, 'yellow', 'Agent', 2), 'blue', 'Ship'), 'Tyrant')

  it('is 1 for each Banner they control or nobody does, picked where there is a choice', () => {
    const state = captives(planted(hosting(), HERE))
    expect(hostingBanners(state, 'red')).toBe(1)
    const r = score(state)
    expect([asked(r), labels(r)]).toEqual(['red', ["Keep yellow's agent (2 there)", "Keep blue's ship"]])
    expect(prompt(r)).toBe('Happy Hosts: Tyrant is about to be scored. Keep 1 of your Captives')
    const kept = chose(r, "Keep blue's ship").state
    expect(inBox(kept)).toEqual(['blue Ship'])
    expect(kept.log).toContain("red will keep blue's ship in their Captives (Happy Hosts)")
    expect(kept.log).toContain('Chapter cleanup: all captives returned, except 1 captive red kept')
  })

  it('does not count a Banner a Rival or the Empire controls, and counts one of theirs in either', () => {
    const banners = planted(hosting(), HERE, THERE, AWAY)
    expect(hostingBanners(banners, 'red')).toBe(3)
    expect(hostingBanners(put(banners, HERE, 'blue', 'Ship', 2), 'red')).toBe(2)
    expect(hostingBanners(put(banners, HERE, 'empire', 'Ship', 2), 'red')).toBe(2)
    expect(hostingBanners(put(put(banners, HERE, 'blue', 'Ship'), HERE, 'red', 'Ship', 2), 'red')).toBe(3)
  })

  it('keeps none with no such Banner, and all with as many Banners as Captives', () => {
    expect(inBox(score(captives(hosting())).state)).toEqual([])
    expect(inBox(score(captives(planted(hosting(), HERE, THERE, AWAY))).state)).toEqual(['blue Ship', 'yellow Agent', 'yellow Agent'])
  })

  it('adds to Vow of Survival, with one question for both', () => {
    const base = planted(hosting(), HERE)
    const lores = { ...base.lores, red: [VOW_OF_SURVIVAL] }
    // A Banner and no Bunker: 1 Captive, under both names. The lore pays the win as second place.
    const r = score(captives({ ...base, lores }))
    expect(prompt(r)).toBe('Vow of Survival and Happy Hosts: Tyrant is about to be scored. Keep 1 of your Captives')
  })

  it('is asked of each holder in turn order', () => {
    // Blue holds Vow of Survival, with a Bunker on the map, and red Happy Hosts, with a Banner.
    let state = captives(planted(hosting(), HERE))
    state = captive(captive(state, 'white', 'Agent', 1, 'blue'), 'yellow', 'Agent', 1, 'blue')
    const bunker: FigureId = 'blue/Bunker/1'
    const figures = place(state.figures, [bunker], Location.system(THERE))
    const both: GameState = { ...state, figures, lores: { blue: [VOW_OF_SURVIVAL] }, initiativeOrder: ['blue', 'red', 'yellow', 'white'] }
    const one = score(both)
    expect([asked(one), prompt(one)]).toEqual(['blue', 'Vow of Survival: Tyrant is about to be scored. Keep 1 of your Captives'])
    const two = first(one, 'campaign/keep-captive')
    expect([asked(two), prompt(two)]).toEqual(['red', 'Happy Hosts: Tyrant is about to be scored. Keep 1 of your Captives'])
    const done = first(two, 'campaign/keep-captive').state
    expect([inBox(done), inBox(done, 'blue')]).toEqual([['yellow Agent'], [expect.stringContaining('Agent')]])
    expect(done.log).toContain('Chapter cleanup: all captives returned, except 1 captive red kept, except 1 captive blue kept')
  })
})

describe("the Hegemon's Act II Resolution card", () => {
  const resolved = (left: number, state = planted(actTwo(), HERE, THERE)): GameState =>
    resolveFate(withCampaignState(state, { objectives: { red: left } }), 'red')
  const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)

  it('completed: gains Mind Managers, puts the Prison Wardens in the Court deck and scraps the rest', () => {
    const state = resolved(0)
    expect(resolutionOf(state, 'red')).toMatchObject({ fate: 'hegemon', act: 2, completed: true, applied: true })
    expect(securedCards(state, 'red')).toContain(MIND_MANAGERS)
    expect(['f10-07', 'f10-08'].map((card) => at(state, card))).toEqual([CourtPile.deck(), CourtPile.deck()])
    expect([AGAINST_HEGEMONY, 'f10-10'].map((card) => at(state, card))).toEqual([COURT_SCRAP, COURT_SCRAP])
    // Every Banner is still theirs, on the map or off it.
    expect([bannersOnMap(state), bannersInSupply(state, 'red').length]).toEqual([2, 6])
    expect(state.power['red']).toBe(0)
  })

  it('failed: loses the Power, puts four cards in the Court deck, and scraps every Banner not on the map', () => {
    const before = planted(actTwo(), HERE, THERE, AWAY)
    const lost = { ...before, figures: move(before.figures, bannersAt(before, AWAY)[0]!, Location.trophies('blue')) }
    const state = resolved(5, lost)
    expect(resolutionOf(state, 'red')).toMatchObject({ completed: false, applied: true })
    expect(state.power['red']).toBe(-5)
    expect(at(state, MIND_MANAGERS)).toBe(COURT_SCRAP)
    for (const card of ['f10-07', 'f10-08', AGAINST_HEGEMONY, 'f10-10']) expect(at(state, card), card).toBe(CourtPile.deck())
    expect([bannersOnMap(state), bannersInSupply(state, 'red').length]).toEqual([2, 0])
    expect(contentsOf(state.figures, Location.trophies('blue'))).toEqual([])
    expect(state.log).toContain('6 Banners not on the map were scrapped')
  })

  it('is applied from version 45, and only said in a game begun before', () => {
    expect([44, 45].map((v) => resolutionApplies('hegemon', 2, v))).toEqual([false, true])
    const old = resolved(0, planted(actTwo(4, 44), HERE))
    expect(securedCards(old, 'red')).not.toContain(MIND_MANAGERS)
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })
})

describe('Mind Managers', () => {
  const handOf = (state: GameState, who: FactionId): readonly string[] => contentsOf(state.cards, CardLocation.hand(who))
  function dealt(state: GameState, hands: Partial<Record<FactionId, readonly string[]>>): GameState {
    let { cards } = state
    for (const f of state.factions) cards = moveAll(cards, [...contentsOf(cards, CardLocation.hand(f))], CardLocation.deck())
    for (const [f, ids] of Object.entries(hands)) cards = moveAll(cards, [...ids], CardLocation.hand(f as FactionId))
    return { ...state, cards }
  }
  const HANDS = { red: ['Administration-2'], yellow: ['Aggression-3', 'Mobilization-4'], blue: ['Construction-5'] } as const
  const minding = (): GameState => dealt(captive(holding(hosting(), 'red', MIND_MANAGERS), 'yellow'), HANDS)

  it("looks at the hand of a Rival it has a Captive of, takes a card, and gives one back", () => {
    const state = minding()
    const who = alt(take(state, 'Influence'), 'manipulate')
    expect(labels(who).filter((l) => String(l).startsWith('Look'))).toEqual(["Look at yellow's hand"])
    const look = chose(who, "Look at yellow's hand")
    expect(labels(look)).toEqual(['Take Aggression-3', 'Take Mobilization-4'])
    const taken = chose(look, 'Take Mobilization-4')
    expect([...handOf(taken.state, 'red')].sort()).toEqual(['Administration-2', 'Mobilization-4'])
    expect([...labels(taken)].sort()).toEqual(['Give Administration-2', 'Give Mobilization-4 back'])
    const given = chose(taken, 'Give Administration-2')
    expect(stopped(given)).toBe(true)
    expect(handOf(given.state, 'red')).toEqual(['Mobilization-4'])
    expect([...handOf(given.state, 'yellow')].sort()).toEqual(['Administration-2', 'Aggression-3'])
    // The log names no card.
    expect(said(state, given.state)).toEqual([
      "red looked at yellow's hand (Mind Managers)",
      "red took an action card from yellow's hand (Mind Managers)",
      'red gave yellow an action card (Mind Managers)',
    ])
  })

  it('reads a captured ship as a Captive too, and needs a card in the hand', () => {
    const ship = dealt(captive(holding(hosting(), 'red', MIND_MANAGERS), 'blue', 'Ship'), HANDS)
    expect(alts(take(ship, 'Influence'))).toContain('manipulate')
    expect(alts(take(dealt(ship, { red: HANDS.red, yellow: HANDS.yellow }), 'Influence'))).not.toContain('manipulate')
    expect(alts(take(dealt(holding(hosting(), 'red', MIND_MANAGERS), HANDS), 'Influence'))).not.toContain('manipulate')
    const imperial = dealt(captive(holding(hosting(), 'red', MIND_MANAGERS), 'empire', 'Ship'), HANDS)
    expect(alts(take(imperial, 'Influence'))).not.toContain('manipulate')
  })

  it('cannot be taken back once the hand is seen, and may be used again in the turn', () => {
    const state = minding()
    const who = alt(take(state, 'Influence'), 'manipulate')
    expect(takeBackLock(state, who.state, 'red')).toBeUndefined()
    const look = chose(who, "Look at yellow's hand")
    expect(takeBackLock(who.state, look.state, 'red')).toBe("a Rival's hand was looked at")
    const done = chose(chose(look, 'Take Aggression-3'), 'Give Aggression-3 back').state
    const again = chose(alt(take(done, 'Influence'), 'manipulate'), "Look at yellow's hand")
    expect(takeBackLock(done, again.state, 'red')).toBe("a Rival's hand was looked at")
  })
})

describe('Against Hegemony', () => {
  it('is scrapped from the Court as soon as no Banner is on the map, and its place refilled', () => {
    const state = row(row(hosting(), 1, AGAINST_HEGEMONY), 2, 'f10-10')
    const r = step(state, STOP)
    expect(state.board.systems.every((s) => bannersAt(state, s).length === 0)).toBe(true)
    expect([AGAINST_HEGEMONY, 'f10-10'].map((card) => locationOf(r.state.courtCards, card))).toEqual([COURT_SCRAP, COURT_SCRAP])
    for (const n of [1, 2]) expect(contentsOf(r.state.courtCards, CourtPile.slot(n)), `slot ${n}`).toHaveLength(1)
    expect(r.state.log.filter((l) => l === 'Against Hegemony was scrapped, as no Banner is on the map')).toHaveLength(2)
    expect(stopped(r)).toBe(true)
  })

  it('stays with a Banner on the map, and while the hits of a battle may be dealt again', () => {
    const there = step(row(planted(hosting(), HERE), 1, AGAINST_HEGEMONY), STOP).state
    expect(locationOf(there.courtCards, AGAINST_HEGEMONY)).toBe(CourtPile.slot(1))
    const roll = { attacker: 'red', defender: 'blue', dice: [] } as unknown as NonNullable<GameState['lastRoll']>
    const battling = step({ ...row(hosting(), 1, AGAINST_HEGEMONY), lastRoll: roll }, STOP).state
    expect(locationOf(battling.courtCards, AGAINST_HEGEMONY)).toBe(CourtPile.slot(1))
  })

  it('is buried by its Crisis', () => {
    const state = rolled(row(planted(hosting(), HERE), 1, AGAINST_HEGEMONY))
    const r = readOn(step(state, { type: 'campaign/court-crises', slots: [1], then: STOP }), registry)
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).at(-1)).toBe(AGAINST_HEGEMONY)
    expect(stopped(r)).toBe(true)
  })

  it('secured, takes any Banners its securer controls as Trophies, and is discarded', () => {
    let state = put(put(planted(hosting(), HERE, HERE, THERE, AWAY), HERE, 'blue', 'Ship', 2), THERE, 'blue', 'Ship', 2)
    state = sent(row(state, 1, AGAINST_HEGEMONY), Location.court(1), 'blue', 'Agent')
    const r = step({ ...state, current: 'blue' }, { type: 'action/secure', faction: 'blue', slot: 1, then: STOP })
    expect(labels(r)).toEqual([`Take the Banner at ${THERE} as a Trophy`, `Take the Banner at ${HERE} as a Trophy`, 'Take no more Banners'])
    const two = chose(chose(r, `Take the Banner at ${HERE} as a Trophy`), `Take the Banner at ${HERE} as a Trophy`)
    expect(labels(two)).toEqual([`Take the Banner at ${THERE} as a Trophy`, 'Take no more Banners'])
    const done = chose(two, 'Take no more Banners')
    expect(contentsOf(done.state.figures, Location.trophies('blue'))).toHaveLength(2)
    expect(bannersOnMap(done.state)).toBe(2)
    expect(locationOf(done.state.courtCards, AGAINST_HEGEMONY)).toBe(CourtPile.discard())
    expect(stopped(done)).toBe(true)
  })

  it('secured by one who controls none, is only discarded', () => {
    const state = sent(row(planted(hosting(), HERE), 1, AGAINST_HEGEMONY), Location.court(1), 'blue', 'Agent')
    const r = step({ ...state, current: 'blue' }, { type: 'action/secure', faction: 'blue', slot: 1, then: STOP })
    expect(stopped(r)).toBe(true)
    expect(locationOf(r.state.courtCards, AGAINST_HEGEMONY)).toBe(CourtPile.discard())
  })
})

describe('Prison Wardens with Captives of more than one kind', () => {
  const PRISON_WARDENS = 'f10-07'
  const boxed = (state: GameState): GameState => captive(captive(holding(state, 'red', PRISON_WARDENS), 'yellow', 'Agent', 2), 'blue', 'Ship')

  it('Press Gang asks which Captive goes home for the resource, once a ship is among them', () => {
    const state = boxed(hosting())
    const r = alt(take(state, 'Build'), 'pressgang')
    expect(labels(r)).toContain('Return a yellow Agent → gain Fuel')
    expect(labels(r)).toContain('Return a blue Ship → gain Relic')
    const done = chose(r, 'Return a blue Ship → gain Relic')
    expect(inBox(done.state)).toEqual(['yellow Agent', 'yellow Agent'])
    expect(countResource(done.state.resources, slotsOf(done.state, 'red'), 'Relic')).toBe(1)
    // With agents alone, and no Mind Managers, any one is as good as another.
    expect(labels(done)).toContain('Return a captive → gain Fuel')
    const minds = alt(take(captive(holding(hosting(), 'red', PRISON_WARDENS, MIND_MANAGERS), 'yellow'), 'Build'), 'pressgang')
    expect(labels(minds)).toContain('Return a yellow Agent → gain Fuel')
  })

  it('Execute asks which is made a Trophy', () => {
    const r = alt(take(boxed(hosting()), 'Influence'), 'execute')
    expect(labels(r)).toEqual(['Execute a yellow Agent → trophy', 'Execute a blue Ship → trophy', 'Done'])
    const done = chose(r, 'Execute a blue Ship → trophy').state
    expect(contentsOf(done.figures, Location.trophies('red')).map((id) => parseFigureId(id).piece)).toEqual(['Ship'])
    expect(done.log.at(-1)).toBe('red executed a blue Ship (captive → trophy)')
  })
})
