/**
 * The Founder kept for Act III (`freedom-for-all.ts`), PR L9 of docs/30: the setup; the two grand
 * ambitions, with the Commonwealth first, tied, beaten and not scored, and Free cities under each
 * kind of control; Mass Call for Armistice, in each of its two halves; Freedom Fighters' Incite
 * Revolt; Spirit of Freedom's tie; and both sides of the Act II Resolution card.
 */

import {
  CLAIMS_OF_NOBILITY,
  CourtPile,
  FREEDOM_FIGHTERS,
  Location,
  ResourceSlot,
  SPIRIT_OF_FREEDOM,
  UNHANDLED,
  advance,
  applyExternal,
  bargainSlots,
  canSecure,
  contentsOf,
  courtCard,
  isProtected,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  securedCards,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ARMISTICES,
  CALL_FOR_ARMISTICE,
  COMMONWEALTH_AMBITION,
  COMMONWEALTH_MEMBERSHIP,
  COURT_SCRAP,
  FATE,
  FATE_ACTS,
  FEUDAL_LAW,
  MASS_CALL_FOR_ARMISTICE,
  SEATS_AND_FIEFS,
  UNDER_CALL_FOR_ARMISTICE,
  armisticesLeft,
  campaignOptions,
  campaignRegistry,
  campaignState,
  citiesFreed,
  commonwealthOn,
  edictInForce,
  fatesForSeats,
  founderOfCommonwealth,
  grandAmbitionsNow,
  grandResults,
  isBuilt,
  isMember,
  membersOf,
  objectiveOf,
  resolutionOf,
  revoltAt,
  revoltProvokes,
  withCampaignState,
} from '../src/index.js'
import { resolveFate } from '../src/resolution.js'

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
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const askedOf = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

/**
 * Act II with red the Founder kept and set up, everyone an Outlaw, no piece on the map, no Guild
 * card held, and four Guild cards that ask nothing in the Court.
 */
function actTwo(rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { red: 'founder' }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of r.state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...securedCards(r.state, f)]) courtCards = move(courtCards, id, CourtPile.discard())
  let state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act: 2,
    chapter: 1,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(SEATS.map((f) => [f, 0])),
    initiativeOrder: SEATS,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  for (const [i, card] of ['bc01', 'bc02', 'bc07', 'bc09'].entries()) state = row(state, i + 1, card)
  state = withCampaignState(state, { objectives: {}, regents: [], firstRegent: undefined, council: 'decided' })
  return FATE_ACTS.founder[2]!.setUp(state, 'red', STOP).state
}
/** Act III, with the Founder kept again and the players in `gone` out of the Commonwealth. */
function table(...gone: FactionId[]): GameState {
  const before = { ...actTwo(), act: 3 }
  const { commonwealth } = campaignState(before)
  return withCampaignState(before, {
    fates: { red: 'founder', yellow: 'overlord', blue: 'guardian', white: 'judge' },
    objectives: {},
    commonwealth: { ...commonwealth!, members: membersOf(before).filter((f) => !gone.includes(f)) },
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.founder[3]!.setUp(state, 'red', STOP)
const act = (...gone: FactionId[]): GameState => setUp(table(...gone)).state

/** A Court card in a slot of the row, with what was there under the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}
/** An Armistice attached to the card in a slot, as the edict leaves one. */
function armistice(state: GameState, slot: number): GameState {
  const pile = CourtPile.attached(slot)
  const piled = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: move(piled, armisticesLeft(state)[0]!, pile) }
}
const attachedAt = (state: GameState, slot: number): readonly string[] =>
  state.courtCards.contents.has(CourtPile.attached(slot)) ? contentsOf(state.courtCards, CourtPile.attached(slot)) : []

/** `n` pieces of a color from its supply in a system, damaged if asked. */
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const shipsIn = (state: GameState, color: string, s: SystemId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => id.startsWith(`${color}/Ship/`)).length

function agents(state: GameState, color: FactionId, slot: number, n = 1): GameState {
  let { figures } = state
  const ids = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Agent').slice(0, n)
  for (const id of ids) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}
/** `f` given `n` of a resource from the supply, in the first slots of theirs. */
function having(state: GameState, f: FactionId, r: Resource, n: number): GameState {
  let { resources } = state
  for (let slot = 0; slot < n; slot++) {
    resources = move(resources, contentsOf(resources, ResourceSlot.supply(r))[0]!, ResourceSlot.citySlot(f, slot))
  }
  return { ...state, resources }
}

const declared = (state: GameState, ambition: Ambition): GameState => ({
  ...state,
  declared: [...state.declared, { ambition, marker: { high: 5, low: 3 }, round: 1 }],
})
const marked = (state: GameState, marker: Ambition | undefined): GameState =>
  withCampaignState(state, { commonwealth: { ...campaignState(state).commonwealth!, marker } })
const powered = (state: GameState, power: Partial<Record<FactionId, number>>): GameState => ({ ...state, power: { ...state.power, ...power } })

const planets = (state: GameState): SystemId[] => state.board.systems.filter((s) => !systemInfo(s).isGate)
/** A Free city on each of the first `n` planets. */
const freed = (state: GameState, n: number): GameState => planets(state).slice(0, n).reduce((s, p) => put(s, 'free', 'City', p), state)

const lore = (state: GameState, f: FactionId, card: string): GameState => ({ ...state, lores: { ...state.lores, [f]: [card] } })
const HOME = '2-Arrow'

describe('the Founder kept for Act III', () => {
  it('is built from version 53, with an objective, a card and an edict to read', () => {
    expect([52, 53].map((v) => isBuilt('founder', 3, v))).toEqual([false, true])
    const attached = 'when a Member or the Founder attaches it, by Mass Call for Armistice'
    expect(FATE.founder.last).toEqual({
      objective: 'Secure Freedom for All',
      cards: [FREEDOM_FIGHTERS],
      edicts: [{ id: MASS_CALL_FOR_ARMISTICE, name: 'Mass Call for Armistice' }],
      toCourt: ARMISTICES.map((id) => ({ id, name: 'Armistice', when: attached })),
    })
    expect(courtCard(FREEDOM_FIGHTERS)).toMatchObject({ name: 'Freedom Fighters', kind: 'guild', suit: 'Weapon' })
    expect(isProtected(FREEDOM_FIGHTERS)).toBe(true)
  })

  it('sets up with the edict replaced, Freedom Fighters gained and the rest of the Commonwealth as it was', () => {
    const before = armistice(table('white'), 2)
    const { state } = setUp(before)
    expect(edictInForce(state, CALL_FOR_ARMISTICE)).toBe(false)
    expect(edictInForce(state, MASS_CALL_FOR_ARMISTICE)).toBe(true)
    expect(securedCards(state, 'red')).toEqual([FREEDOM_FIGHTERS])
    expect(objectiveOf(state, 'red')).toBeUndefined()
    expect(membersOf(state)).toEqual(['red', 'yellow', 'blue'])
    expect(founderOfCommonwealth(state)).toBe('red')
    expect(campaignState(state).laws).toEqual([COMMONWEALTH_AMBITION, COMMONWEALTH_MEMBERSHIP])
    expect(armisticesLeft(state)).toHaveLength(1)
    expect(attachedAt(state, 2)).toHaveLength(1)
    expect(said(before, state)).toEqual([
      'red is the Founder: Secure Freedom for All',
      'Mass Call for Armistice took the place of Call for Armistice: the Founder may attach an Armistice too',
      'red gained Freedom Fighters',
    ])
  })

  it('adds no edict to a Commonwealth with no Members, and scraps it with the last one to leave', () => {
    const none = setUp(withCampaignState(table(...SEATS), { edicts: [] })).state
    expect(campaignState(none).edicts).toEqual([])
    expect(none.log).toContain('The Commonwealth has no Members, so Mass Call for Armistice is scrapped')

    const last = put(put(act('yellow', 'blue', 'white'), 'free', 'City', HOME), 'red', 'Ship', HOME, 3)
    let r = run(last, { type: 'battle/roll', faction: 'red', system: HOME, enemy: 'free', skirmish: 1, assault: 0, raid: 0, then: STOP })
    for (let i = 0; i < 30 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(membersOf(r.state)).toEqual([])
    expect(edictInForce(r.state, MASS_CALL_FOR_ARMISTICE)).toBe(false)
    expect(r.state.log).toContain('The Commonwealth has no Members: Mass Call for Armistice was scrapped, with its Armistices')
    expect(ARMISTICES.map((id) => locationOf(r.state.courtCards, id))).toEqual([COURT_SCRAP, COURT_SCRAP])
  })
})

describe('Secure Freedom for All', () => {
  const met = (state: GameState): boolean[] => grandAmbitionsNow(state, 'red')!.map((t) => t.met)
  const why = (state: GameState): string[] => grandAmbitionsNow(state, 'red')!.map((t) => t.why)
  /** Tycoon declared and marked, with the Commonwealth first in it and `n` Free cities. */
  const winning = (n: number, ...gone: FactionId[]): GameState => having(freed(marked(declared(act(...gone), 'Tycoon'), 'Tycoon'), n), 'yellow', 'Fuel', 2)

  it('is one grand ambition for 3 Free cities and both for 7, with the Commonwealth first', () => {
    expect([2, 3, 6, 7].map((n) => met(winning(n, 'white')))).toEqual([
      [false, false],
      [true, false],
      [true, false],
      [true, true],
    ])
    expect(why(winning(3))).toEqual([
      'the Commonwealth first in Tycoon with 3 Free cities out of the control of the Empire and players who are not Members',
      'the Commonwealth first in Tycoon with 3 Free cities out of the control of the Empire and players who are not Members, which takes 7',
    ])
    // The Founder need not be a Member.
    expect(met(winning(3, 'red', 'white'))).toEqual([true, false])
  })

  it('is neither with the Commonwealth tied, beaten or not scored, whatever the Free cities', () => {
    const tied = having(winning(7, 'white'), 'white', 'Material', 2)
    expect(met(tied)).toEqual([false, false])
    expect(why(tied)).toEqual(['the Commonwealth not first in Tycoon', 'the Commonwealth not first in Tycoon'])
    expect(met(having(winning(7, 'white'), 'white', 'Material', 3))).toEqual([false, false])
    // First in an ambition the marker is not on, and in one whose own marker was taken off.
    expect(why(marked(winning(7, 'white'), undefined))[0]).toBe('the Commonwealth Ambition marker on no ambition')
    expect(met({ ...winning(7, 'white'), declared: [] })).toEqual([false, false])
    expect(why({ ...winning(7, 'white'), declared: [] })[0]).toBe("Tycoon, which has the Commonwealth's marker, no longer declared")
  })

  it('counts a Free city by who controls its system: nobody, a Member, another player or the Empire', () => {
    const state = act('white')
    const [a, b, c, d, e] = planets(state) as [SystemId, SystemId, SystemId, SystemId, SystemId]
    let all = freed(state, 5)
    all = put(all, 'yellow', 'Ship', b)
    all = put(all, 'white', 'Ship', c)
    all = put(all, 'empire', 'Ship', d)
    // Contested with a Member, the outsider does not control it.
    all = put(put(all, 'white', 'Ship', e), 'blue', 'Ship', e)
    expect(citiesFreed(all)).toBe(3)
    // Damaged, a city counts and a ship controls nothing.
    const city = contentsOf(all.figures, Location.system(a))[0]!
    expect(citiesFreed({ ...all, damaged: [city] })).toBe(3)
    const empire = contentsOf(all.figures, Location.system(d)).find((id) => id.startsWith('empire/'))!
    expect(citiesFreed({ ...all, damaged: [empire] })).toBe(4)
    // The Empire's system is no Member's for a First Regent who is one.
    expect(citiesFreed(withCampaignState(all, { regents: ['yellow'], firstRegent: 'yellow' }))).toBe(3)
    // A Free starport is no city.
    expect(citiesFreed(put(all, 'free', 'Starport', planets(state)[5]!))).toBe(3)
  })

  it('pays the Founder as the chapter is scored, moves no objective and takes the marker back', () => {
    const before = { ...winning(3, 'white'), chapter: 2 }
    const { state } = run(before, { type: 'ambition/score' })
    const result = grandResults(state).find((g) => g.faction === 'red')!
    expect(result.tests.map((t) => t.met)).toEqual([true, false])
    // 3 for one in chapter 2, and a third of the Commonwealth's 8.
    expect(result.power).toBe(3)
    expect(state.power['red']).toBe(3 + 2)
    expect(commonwealthOn(state)).toBeUndefined()
    expect(said(before, state).filter((l) => l.includes('objective'))).toEqual([])
    expect(state.log).toContain('The Commonwealth Ambition marker went back to red')

    // Missed for the same reason, the two say it once.
    const lost = run(having(before, 'white', 'Material', 4), { type: 'ambition/score' }).state
    expect(lost.log).toContain('red fulfilled neither grand ambition: the Commonwealth not first in Tycoon')
  })
})

describe('Mass Call for Armistice', () => {
  const call = (state: GameState): RuleResult => run(state, { type: 'campaign/mass-armistice', then: STOP })

  it('asks the Member with the least Power, and then the Founder, as Edict 25', () => {
    const start = powered(act(), { red: 5, yellow: 2, blue: 6, white: 7 })
    const edicts = run(start, { type: 'campaign/edicts', then: STOP })
    expect([askedOf(edicts), actions(edicts)[0]!.type]).toEqual(['yellow', 'campaign/armistice-attach'])
    const first = call(start)
    expect(askedOf(first)).toBe('yellow')
    expect(prompt(first)).toBe('Mass Call for Armistice: you may attach an Armistice to a Court card')
    const second = chose(first, 'Attach an Armistice to Mining Interest')
    expect(attachedAt(second.state, 2)).toHaveLength(1)
    expect(askedOf(second)).toBe('red')
    expect(prompt(second)).toBe('Mass Call for Armistice: as Founder, you may attach an Armistice to a Court card')
    // Not to the card that has one now.
    expect(labels(second)).toEqual([
      'Attach an Armistice to Imperial Council',
      'Attach an Armistice to Loyal Engineers',
      'Attach an Armistice to Loyal Pilots',
      'Attach an Armistice to Shipping Interest',
      'Attach none',
    ])
    const over = chose(second, 'Attach an Armistice to Loyal Pilots')
    expect(stopped(over)).toBe(true)
    expect(armisticesLeft(over.state)).toEqual([])
    // Both in the Court, and nobody is asked.
    const again = call(over.state)
    expect(stopped(again)).toBe(true)
    expect(said(over.state, again.state)).toEqual(['Mass Call for Armistice: both Armistices are in the Court'])
  })

  it('asks the Founder after a Member who attaches none, after a tie, as no Member, and twice as the least', () => {
    const declined = chose(call(powered(act(), { red: 5, yellow: 2, blue: 6, white: 7 })), 'Attach none')
    expect(askedOf(declined)).toBe('red')

    const tied = powered(act(), { red: 5, yellow: 2, blue: 2, white: 7 })
    const afterTie = call(tied)
    expect(said(tied, afterTie.state)).toEqual([
      'Mass Call for Armistice: the Members with the least Power are tied, so nobody attaches one',
    ])
    expect(askedOf(afterTie)).toBe('red')

    const outside = chose(call(powered(act('red'), { red: 0, yellow: 2, blue: 3, white: 7 })), 'Attach none')
    expect(askedOf(outside)).toBe('red')

    const least = call(powered(act(), { red: 1, yellow: 2, blue: 3, white: 7 }))
    expect([askedOf(least), prompt(least)]).toEqual(['red', 'Mass Call for Armistice: you may attach an Armistice to a Court card'])
    const both = chose(chose(least, 'Attach an Armistice to Mining Interest'), 'Attach an Armistice to Loyal Pilots')
    expect(armisticesLeft(both.state)).toEqual([])
  })

  it('has one for the Founder only where the Member left one, and a Court card without one', () => {
    const start = armistice(powered(act(), { red: 5, yellow: 2, blue: 6, white: 7 }), 1)
    const last = chose(call(start), 'Attach an Armistice to Mining Interest')
    expect(stopped(last)).toBe(true)
    expect(last.state.log.at(-1)).toBe('Mass Call for Armistice: both Armistices are in the Court, so red attaches none')

    let full = powered(act(), { red: 5, yellow: 2, blue: 6, white: 7 })
    for (const n of [0, 1, 2, 3, 4]) {
      const pile = CourtPile.attached(n)
      full = { ...full, courtCards: place(register(full.courtCards, pile), [`${CLAIMS_OF_NOBILITY}-${n}`], pile) }
    }
    const none = call(full)
    expect(stopped(none)).toBe(true)
    expect(said(full, none.state)).toEqual(['Mass Call for Armistice: every Court card has a card attached to it'])
  })

  it('refuses an Armistice to a player who is neither, and takes one back from a secure', () => {
    const start = powered(act(), { red: 5, yellow: 2, blue: 6, white: 7 })
    const attach = (faction: FactionId, asFounder: boolean): Action => ({
      type: 'campaign/armistice-attach',
      faction,
      slot: 1,
      ...(asFounder ? { asFounder } : {}),
      then: STOP,
    })
    expect(() => run(start, attach('blue', true))).toThrow('blue has no Armistice to attach')
    expect(() => run(start, attach('red', false))).toThrow('red has no Armistice to attach')
    expect(() => run(actTwo(), attach('red', true))).toThrow('red has no Armistice to attach')

    const held = agents(armistice(start, 2), 'yellow', 2)
    let r = run({ ...held, current: 'yellow' }, { type: 'action/secure', faction: 'yellow', slot: 2, then: STOP })
    for (let i = 0; i < 9 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(r.state.log).toContain('The Armistice went back under Mass Call for Armistice')
    expect(contentsOf(r.state.courtCards, UNDER_CALL_FOR_ARMISTICE)).toHaveLength(2)
  })
})

describe('Incite Revolt', () => {
  /** Red with Freedom Fighters, and damaged ships of everyone's by a fresh Free city. */
  const risen = (state = act('white')): GameState => {
    let next = put(state, 'free', 'City', HOME)
    for (const [color, n] of [['red', 1], ['yellow', 2], ['white', 1], ['empire', 1]] as const) next = put(next, color, 'Ship', HOME, n, true)
    return put(put(next, 'yellow', 'Ship', HOME), 'yellow', 'City', '2-Crescent')
  }
  const battle = (state: GameState): RuleResult => run(state, { type: 'action/take', faction: 'red', action: 'Battle', then: STOP })
  const revolt = (state: GameState): RuleResult => run(state, { type: 'action/guild-alt', faction: 'red', alt: 'revolt', then: STOP })
  const regents = (state: GameState, ...all: FactionId[]): GameState => withCampaignState(state, { regents: all, firstRegent: all[0] })

  it('is offered with Battle, and destroys every damaged Rival and Imperial ship there', () => {
    const start = risen()
    expect(actions(battle(start)).some((a) => a['alt'] === 'revolt')).toBe(true)
    const asked = revolt(start)
    expect(labels(asked)).toEqual([
      `Incite Revolt at ${HOME}: destroy 2 yellow ships, 1 white ship and 1 Imperial ship`,
      'Cancel',
    ])
    const { state } = answered(asked, (a) => a.type === 'campaign/revolt')
    expect(['red', 'yellow', 'white', 'empire'].map((c) => shipsIn(state, c, HOME))).toEqual([1, 1, 0, 0])
    expect(contentsOf(state.figures, Location.trophies('red'))).toEqual([])
    expect(state.damaged).toHaveLength(1)
    // No Free building is harmed, so the Founder stays a Member.
    expect(isMember(state, 'red')).toBe(true)
    expect(said(start, state)).toEqual([
      `red incited a revolt at ${HOME} and destroyed 2 yellow ships, 1 white ship and 1 Imperial ship (Freedom Fighters)`,
    ])
  })

  it('needs a fresh Free city and a damaged ship, and no ship of its own', () => {
    const start = risen()
    const bare = { ...start, figures: contentsOf(start.figures, Location.system(HOME)).filter((id) => id.startsWith('red/')).reduce((t, id) => move(t, id, Location.reserve('red')), start.figures) }
    expect(revoltAt(bare, 'red', HOME)?.doomed).toHaveLength(4)
    const city = contentsOf(start.figures, Location.system(HOME)).find((id) => id.startsWith('free/'))!
    expect(revoltAt({ ...start, damaged: [...start.damaged, city] }, 'red', HOME)).toBeUndefined()
    const fresh = { ...start, damaged: [] }
    expect(revoltAt(fresh, 'red', HOME)).toBeUndefined()
    expect(actions(battle(fresh)).some((a) => a['alt'] === 'revolt')).toBe(false)
    // Nor for a player without the card.
    expect(() => run(start, { type: 'action/guild-alt', faction: 'yellow', alt: 'revolt', then: STOP })).toThrow()
  })

  it('takes no notice of the Truce, over Imperial ships and a Rival Regent both', () => {
    const start = regents(risen(), 'red', 'yellow')
    expect(start.hooks.mayHarm!(start, 'red', 'empire', HOME)).toBe(false)
    expect(start.hooks.mayHarm!(start, 'red', 'yellow', HOME)).toBe(false)
    const { state } = answered(revolt(start), (a) => a.type === 'campaign/revolt')
    expect(['yellow', 'empire'].map((c) => shipsIn(state, c, HOME))).toEqual([1, 0])
  })

  it("spares a Member's ships under an Armistice, and not another player's or the Empire's", () => {
    const start = armistice(risen(), 1)
    expect(revoltAt(start, 'red', HOME)?.spared).toEqual(['yellow'])
    const asked = revolt(start)
    expect(labels(asked)[0]).toBe(`Incite Revolt at ${HOME}: destroy 1 white ship and 1 Imperial ship. yellow's there cannot be harmed now`)
    const { state } = answered(asked, (a) => a.type === 'campaign/revolt')
    expect(['yellow', 'white', 'empire'].map((c) => shipsIn(state, c, HOME))).toEqual([3, 0, 0])
    // A holder who is no Member is not bound by it.
    expect(revoltAt(armistice(risen(act('red', 'white')), 1), 'red', HOME)?.spared).toEqual([])
    // Nothing but a Member's there, and it is not offered.
    const only = put(put(armistice(act(), 1), 'free', 'City', HOME), 'yellow', 'Ship', HOME, 1, true)
    expect(revoltAt(only, 'red', HOME)).toBeUndefined()
  })

  it('is harm to a Vassal under Feudal Law, by what it destroys', () => {
    const start = risen()
    const lord = put(put(start, 'red', 'City', '2-Hex'), 'red', 'Ship', '2-Hex', 2)
    const seat = contentsOf(lord.figures, Location.system('2-Hex')).find((id) => id.startsWith('red/City/'))!
    const fief = withCampaignState(lord, { seats: { 2: seat }, laws: [...campaignState(lord).laws!, SEATS_AND_FIEFS, FEUDAL_LAW] })
    const provokes = revoltProvokes(fief, 'red', HOME)
    expect(provokes?.length).toBeGreaterThan(0)
    const { state } = answered(revolt(fief), (a) => a.type === 'campaign/revolt')
    expect(state.outraged['red']).toEqual(expect.arrayContaining([...provokes!]))
    // Freedom Fighters is a Weapon card, and protected: only an Outrage of its suit takes it.
    expect(securedCards(state, 'red').includes(FREEDOM_FIGHTERS)).toBe(!provokes!.includes('Weapon'))
    // A Vassal's ships spared are not harmed.
    expect(revoltProvokes(armistice(fief, 1), 'red', HOME)).toBeUndefined()
    expect(revoltProvokes(start, 'red', HOME)).toBeUndefined()
  })
})

describe('Spirit of Freedom', () => {
  it('secures a card tied with a Rival who is no Member, and with no other', () => {
    const start = lore(act('white'), 'red', SPIRIT_OF_FREEDOM)
    const tied = (...with_: FactionId[]): GameState => ['red' as const, ...with_].reduce((s, f) => agents(s, f, 1, 2), start)
    expect(canSecure(tied('white'), 'red', 1)).toBe(true)
    expect(canSecure(tied('yellow'), 'red', 1)).toBe(false)
    // One Rival outside is enough in a tie of three.
    expect(canSecure(tied('yellow', 'white'), 'red', 1)).toBe(true)
    // It is the holder's alone, and no help to one behind or with no agents.
    expect(canSecure(tied('white'), 'white', 1)).toBe(false)
    expect(canSecure({ ...tied('white'), lores: {} }, 'red', 1)).toBe(false)
    expect(canSecure(agents(tied('white'), 'yellow', 1, 3), 'red', 1)).toBe(false)
    expect(canSecure(start, 'red', 1)).toBe(false)
    expect(canSecure(agents(start, 'red', 1), 'red', 1)).toBe(true)
  })

  it('takes the card and captures the agents it was tied with', () => {
    const start = agents(agents(lore(act('white'), 'red', SPIRIT_OF_FREEDOM), 'red', 1, 2), 'white', 1, 2)
    const asked = run(start, { type: 'action/take', faction: 'red', action: 'Secure', then: STOP })
    const { state } = chose(asked, 'Secure Loyal Engineers')
    expect(securedCards(state, 'red')).toContain('bc01')
    expect(contentsOf(state.figures, Location.captives('red'))).toHaveLength(2)
  })

  it('is read for a Dealmaker who strikes a bargain with its holder', () => {
    const start = agents(agents(lore(act('white'), 'red', SPIRIT_OF_FREEDOM), 'red', 1, 2), 'white', 1, 2)
    expect(bargainSlots(start, 'white')).toEqual([{ slot: 1, rival: 'red', agents: 2 }])
    expect(bargainSlots({ ...start, lores: {} }, 'white')).toEqual([])
  })
})

describe('the Act II Resolution card', () => {
  const ended = (left: number, version?: number): GameState => {
    const state = actTwo(version)
    const fates = { ...campaignState(state).fates, red: 'founder' as const }
    return resolveFate(withCampaignState(state, { fates, objectives: { red: left } }), 'red')
  }
  const UNIONS = ['f02-08', 'f02-09', 'f02-10', 'f02-11']

  it('gives Spirit of Freedom and scraps the Unions, with the objective complete', () => {
    const state = ended(0)
    expect(resolutionOf(state, 'red')?.completed).toBe(true)
    expect(state.lores['red']).toContain(SPIRIT_OF_FREEDOM)
    expect(UNIONS.map((id) => locationOf(state.courtCards, id))).toEqual(UNIONS.map(() => COURT_SCRAP))
  })

  it('adds the Unions to the Court deck with it failed, and leaves the Commonwealth in play', () => {
    const state = ended(3)
    expect(state.lores['red'] ?? []).not.toContain(SPIRIT_OF_FREEDOM)
    expect(UNIONS.map((id) => locationOf(state.courtCards, id))).toEqual(UNIONS.map(() => CourtPile.deck()))
    expect(edictInForce(state, CALL_FOR_ARMISTICE)).toBe(true)
    expect(membersOf(state)).toEqual(SEATS)
    // With another fate they are no Founder, and have no marker to place.
    const next = withCampaignState({ ...state, act: 3 }, { fates: { ...campaignState(state).fates, red: 'overlord' } })
    expect(founderOfCommonwealth(next)).toBeUndefined()
    // The Edict goes on asking the Member with the least Power, and no Founder after them.
    const asked = run(powered(next, { red: 3, yellow: 2, blue: 6, white: 7 }), { type: 'campaign/edicts', then: STOP })
    expect(prompt(asked)).toBe('Call for Armistice: you may attach an Armistice to a Court card')
    expect(stopped(chose(asked, 'Attach none'))).toBe(true)
  })

  it('is recorded and moves nothing in a game from before its cards were built', () => {
    const state = ended(0, 52)
    expect(state.lores['red'] ?? []).not.toContain(SPIRIT_OF_FREEDOM)
    expect(state.log.some((l) => l.includes('not applied, as this game began before its cards were built'))).toBe(true)
  })
})
