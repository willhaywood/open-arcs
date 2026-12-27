/**
 * The Founder kept for Act II (Fate 2, `commonwealth.ts`), PR K8 of docs/29: offered to a player who
 * completed as the Founder; the setup; the objective; the Commonwealth Ambition marker, from the
 * declaration to the scoring; Commonwealth Membership, in what a Member may do by a Free building
 * and in what loses the title; Call for Armistice; and an Armistice, standing and secured.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  OATH_OF_PEACE,
  RULES_VERSION,
  ResourceSlot,
  SPIRIT_OF_FREEDOM,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  courtSlots,
  isResourceToken,
  locationOf,
  metric,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  recordRulesVersion,
  register,
  rng,
  rules,
  scoreAsOne,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
  takeAmbitionMarker,
  unhandled,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ARMISTICES,
  CALL_FOR_ARMISTICE,
  COMMONWEALTH_AMBITION,
  COMMONWEALTH_MEMBERSHIP,
  COUNCIL_SLOT,
  FOUNDER_ACT_TWO_OBJECTIVE,
  FOUNDER_OF_THE_COMMONWEALTH,
  MEMBER_TITLES,
  UNDER_CALL_FOR_ARMISTICE,
  armisticeStands,
  armisticesLeft,
  callerForArmistice,
  campaignOptions,
  campaignRegistry,
  campaignState,
  commonwealthOn,
  fateInfo,
  fatesForSeats,
  founderOfCommonwealth,
  freedCities,
  harmDisgraces,
  isBuilt,
  membersOf,
  nextFateOf,
  objectiveOf,
  resolutionApplies,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { FOUNDER_ACT_TWO } from '../src/commonwealth.js'
import { empireControls } from '../src/control.js'
import { COURT_SCRAP, describeEffect } from '../src/effects.js'
import { advanceForChapterEnd } from '../src/fates.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import type { FateId } from '../src/state.js'
import { hasCrisis } from '../src/steps.js'
import { noSummit } from './no-summit.js'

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
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const types = (r: RuleResult): string[] => [...new Set(asked(r).map((a) => a.type))]
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return applyExternal(r, pick, registry)
}
/** The first answer to each question, until the test's stop. */
function finished(r: RuleResult): RuleResult {
  let next = r
  for (let i = 0; i < 60 && !stopped(next); i++) next = applyExternal(next, asked(next)[0]!, registry)
  expect(stopped(next)).toBe(true)
  return next
}
const since = (before: GameState, after: RuleResult | GameState): string[] =>
  ('state' in after ? after.state : after).log.slice(before.log.length)

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Founder. */
function afterSetup(players = 3, rulesVersion?: number, seed = 5, others: Partial<Record<FactionId, FateId>> = {}): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, { yellow: 'founder', ...others }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/**
 * Act II with yellow the Founder kept and set up, and everyone an Outlaw, so that no Truce keeps
 * them from each other. The map is bare, every resource is in the supply, those of the two-player
 * ambition boxes too, and nobody holds a card or has agents on the Court.
 */
function table(players = 3): GameState {
  const start = afterSetup(players)
  let { resources, figures, courtCards } = start
  for (const [id, at] of start.resources.at) {
    if (!isResourceToken(id) || at.startsWith('supply:')) continue
    resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of start.factions) for (const id of securedCards(start, f)) courtCards = move(courtCards, id, CourtPile.discard())
  for (const s of start.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  const state = { ...start, resources, figures, courtCards, lores: {}, damaged: [], act: 2, chapter: 1, round: 1 }
  const outlaws = withCampaignState(state, { objectives: {}, regents: [], firstRegent: undefined })
  return FOUNDER_ACT_TWO.setUp(outlaws, 'yellow', STOP).state
}

const inReserve = (state: GameState, color: ColorId, piece: string): FigureId[] =>
  contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)
/** `n` fresh pieces of a color's from their supply into a system. */
function put(state: GameState, s: SystemId, color: ColorId, piece: string, n = 1): GameState {
  let { figures } = state
  const supply = inReserve(state, color, piece).slice(0, n)
  if (supply.length < n) throw new Error(`${color} has not ${n} ${piece} in supply`)
  for (const id of supply) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const at = (state: GameState, s: SystemId, color: ColorId, piece: string): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color && parseFigureId(id).piece === piece)
const damage = (state: GameState, ...ids: FigureId[]): GameState => ({ ...state, damaged: [...state.damaged, ...ids] })

/** Planets with two building slots or more, in the board's order. */
const planets = (state: GameState): SystemId[] =>
  state.board.systems.filter((s) => !systemInfo(s).isGate && (systemInfo(s).buildingSlots ?? 0) >= 2 && planetResource(state, s) !== undefined)

/** `f` given `n` of a resource from the supply, in the first slots of theirs that are empty. */
function having(state: GameState, f: FactionId, r: Resource, n: number): GameState {
  let { resources } = state
  for (let i = 0, slot = 0; i < n; slot++) {
    const pile = ResourceSlot.citySlot(f, slot)
    if (contentsOf(resources, pile).length > 0) continue
    resources = move(resources, supplyOf(resources, r)[0]!, pile)
    i += 1
  }
  return { ...state, resources }
}

const marked = (state: GameState, marker: Ambition | undefined, members = membersOf(state)): GameState =>
  withCampaignState(state, { commonwealth: { members, marker } })
const declared = (state: GameState, ambition: Ambition, high = 5, low = 3): GameState => ({
  ...state,
  declared: [...state.declared, { ambition, marker: { high, low }, round: 1 }],
})
const powered = (state: GameState, power: Partial<Record<FactionId, number>>): GameState => ({ ...state, power: { ...state.power, ...power } })
const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')

const agentsAt = (state: GameState, slot: number): string[] => contentsOf(state.figures, Location.court(slot)).map((id) => parseFigureId(id).color)
function agents(state: GameState, f: FactionId, slot: number, n = 1): GameState {
  let { figures } = state
  for (const id of inReserve(state, f, 'Agent').slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}
const cardAt = (state: GameState, slot: number): string => contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
const attachedAt = (state: GameState, slot: number): readonly string[] =>
  state.courtCards.contents.has(CourtPile.attached(slot)) ? contentsOf(state.courtCards, CourtPile.attached(slot)) : []
/** `card` into court slot `slot`, the card that was there going to the bottom of the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of contentsOf(courtCards, CourtPile.slot(slot))) courtCards = move(courtCards, id, CourtPile.deck())
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot)) }
}
/** An Armistice attached to the card in court slot `slot`, as Call for Armistice leaves one. */
function armistice(state: GameState, slot: number): GameState {
  const pile = CourtPile.attached(slot)
  const piled = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: move(piled, armisticesLeft(state)[0]!, pile) }
}
/** The row a test knows: four Guild cards nothing here gives anything for. */
const ROW = ['bc02', 'bc05', 'bc08', 'bc09'] as const
const known = (state: GameState): GameState => courtSlots(state.factions.length).reduce((s, n, i) => row(s, n, ROW[i]!), state)
const council = (state: GameState, status: 'in session' | 'decided'): GameState => withCampaignState(state, { council: status })

const mayHarm = (state: GameState, a: FactionId, target: ColorId, s = planets(state)[0]!): boolean | undefined =>
  state.hooks.mayHarm!(state, a, target, s)
/** What an action's menu offers that is about a system: each option's type and building or piece. */
const menu = (state: GameState, faction: FactionId, action: string): readonly Action[] =>
  asked(run({ ...state, current: faction }, { type: 'action/take', faction, action, then: STOP }))

// --- keeping the fate ----------------------------------------------------------------------------

describe('a Founder who completed Act I', () => {
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }
  const asksYellow = (r: RuleResult): boolean => askedOf(r) === 'yellow' && asked(r)[0]!.type === 'campaign/choose-fate'

  it('is offered the fate to keep, and Act II is set up with it', () => {
    let r = endAct(afterSetup(2))
    while (!asksYellow(r)) r = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('founder')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'founder')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('founder')

    for (let i = 0; i < 60 && (r.state.act !== 2 || marker(r.state) === undefined); i++) r = applyExternal(r, asked(r)[0]!, registry)
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('founder')
    expect(marker(r.state)).toBe(12)
    expect(membersOf(r.state)).toEqual(['red', 'yellow'])
    expect(armisticesLeft(r.state)).toEqual(ARMISTICES)
  })

  it('is not, in a game recorded before the Founder was built for Act II', () => {
    const r = endAct(afterSetup(2, 29))
    expect(isBuilt('founder', 2, 29)).toBe(false)
    expect(isBuilt('founder', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('founder')
    expect(r.state.log.join('\n')).toContain('the Founder is not built for Act II')
  })
})

describe('the setup', () => {
  it('makes everyone a Member and puts the laws, the edict and the Armistices in play, and nothing else', () => {
    expect(FOUNDER_ACT_TWO_OBJECTIVE).toEqual({ 2: 12, 3: 14, 4: 16 })
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      expect(campaignState(before)).toMatchObject({ laws: undefined, edicts: undefined, commonwealth: undefined })
      const r = FOUNDER_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(marker(r.state)).toBe(FOUNDER_ACT_TWO_OBJECTIVE[players])
      expect(r.continue).toEqual(C.then(STOP))
      const { laws, edicts, commonwealth, objectives: _marker, ...rest } = campaignState(r.state)
      const { laws: _none, edicts: _nor, commonwealth: _yet, objectives: _was, ...was } = campaignState(before)
      expect(laws).toEqual([COMMONWEALTH_AMBITION, COMMONWEALTH_MEMBERSHIP])
      expect(edicts).toEqual([CALL_FOR_ARMISTICE])
      expect(commonwealth).toEqual({ members: SEATS.slice(0, players), marker: undefined })
      expect(rest).toEqual(was)
      expect(contentsOf(r.state.courtCards, UNDER_CALL_FOR_ARMISTICE)).toEqual(ARMISTICES)
      expect({ ...r.state, ext: before.ext, log: before.log, courtCards: before.courtCards }).toEqual(before)
      expect(founderOfCommonwealth(r.state)).toBe('yellow')
    }
  })

  it('keeps the laws and the edicts already in force', () => {
    const before = withCampaignState({ ...afterSetup(), act: 2 }, { laws: ['f01-04'], edicts: ['f01-13'] })
    const { laws, edicts } = campaignState(FOUNDER_ACT_TWO.setUp(before, 'yellow', STOP).state)
    expect([laws, edicts]).toEqual([['f01-04', COMMONWEALTH_AMBITION, COMMONWEALTH_MEMBERSHIP], ['f01-13', CALL_FOR_ARMISTICE]])
  })

  it('has its information by act', () => {
    expect(fateInfo('founder', 1).objective).toBe('Inspire Confidence in the Cause')
    expect(fateInfo('founder', 2)).toMatchObject({
      objective: 'Distribute Power Fairly',
      cards: [],
      laws: [{ id: COMMONWEALTH_AMBITION }, { id: COMMONWEALTH_MEMBERSHIP }],
      titles: [
        { id: FOUNDER_OF_THE_COMMONWEALTH, held: 'by the Founder' },
        { id: MEMBER_TITLES[0], held: 'by every player until they harm a Free building' },
      ],
      edicts: [{ id: CALL_FOR_ARMISTICE, name: 'Call for Armistice' }],
      gained: [{ id: SPIRIT_OF_FREEDOM, name: 'Spirit of Freedom' }],
      toCourt: [
        ...ARMISTICES.map((id) => ({ id, name: 'Armistice', when: 'when a Member attaches it, by Call for Armistice' })),
        ...['Construction Union', 'Construction Union', 'Admin Union', 'Admin Union'].map((name) => ({ name, when: 'at the end of Act II, with the objective failed' })),
      ],
    })
  })
})

describe('the objective, as a chapter ends', () => {
  it('advances 1 for each Free city in a system the Empire does not control, damaged or not', () => {
    let state = table()
    const [a, b, c] = planets(state) as [SystemId, SystemId, SystemId]
    expect(advanceForChapterEnd(state)).toBe(state)
    state = put(put(put(state, a, 'free', 'City', 2), b, 'free', 'City'), c, 'free', 'City')
    // Red controls the one at b, which does not matter. The Empire controls the one at c.
    state = damage(put(put(state, b, 'red', 'Ship', 2), c, 'empire', 'Ship'), at(state, a, 'free', 'City')[0]!)
    // A Free starport is no city.
    state = put(state, b, 'free', 'Starport')
    expect(empireControls(state, c)).toBe(true)
    expect(freedCities(state)).toBe(3)
    const after = advanceForChapterEnd(state)
    expect(marker(after)).toBe(11)
    expect(after.log.at(-1)).toBe('yellow advanced their objective 3 for 3 Free cities the Empire does not control: 11 to go')
    // A damaged Imperial ship controls nothing.
    expect(freedCities(damage(state, at(state, c, 'empire', 'Ship')[0]!))).toBe(4)
  })
})

// --- Commonwealth Ambition: the marker -----------------------------------------------------------

describe('the Commonwealth Ambition marker', () => {
  /** What follows a declaration of `ambition` by `faction`, through the hook every declaration asks. */
  const declares = (state: GameState, faction: FactionId, ambition: Ambition): RuleResult => {
    const after = takeAmbitionMarker(state, faction, ambition)
    const next = after.hooks.afterDeclare?.(after, faction, STOP) ?? STOP
    return run(after, next)
  }

  it('may be put on an ambition by the Founder as they declare it', () => {
    const r = declares(table(), 'yellow', 'Keeper')
    expect(askedOf(r)).toBe('yellow')
    expect(prompt(r)).toBe('Commonwealth Ambition: you may put the marker on Keeper')
    expect(labels(r)).toEqual(['Put the Commonwealth Ambition marker on Keeper', 'Keep the marker'])
    const put = choose(r, 'Put the Commonwealth Ambition marker on Keeper')
    expect(stopped(put)).toBe(true)
    expect(commonwealthOn(put.state)).toBe('Keeper')
    expect(put.state.log.at(-1)).toBe('yellow put the Commonwealth Ambition marker on Keeper')
    const kept = choose(r, 'Keep the marker')
    expect(stopped(kept)).toBe(true)
    expect(commonwealthOn(kept.state)).toBeUndefined()
  })

  it('is not asked about once it is on a box, of a rival, or in a game without it', () => {
    expect(stopped(declares(marked(table(), 'Keeper'), 'yellow', 'Empath'))).toBe(true)
    expect(stopped(declares(table(), 'red', 'Empath'))).toBe(true)
    expect(stopped(declares(withCampaignState(table(), { commonwealth: undefined }), 'yellow', 'Empath'))).toBe(true)
    // Kept at one declaration, it is offered at the next.
    expect(types(declares(choose(declares(table(), 'yellow', 'Keeper'), 'Keep the marker').state, 'yellow', 'Empath'))).toEqual([
      'campaign/commonwealth-mark',
      'action/skip',
    ])
  })

  it("is still the Founder's when they are no longer a Member", () => {
    expect(types(declares(marked(table(), undefined, ['red', 'blue']), 'yellow', 'Keeper'))).toContain('campaign/commonwealth-mark')
  })

  it('is asked about at a declaration played from the hand', () => {
    const state = table()
    const suited = { ...state, current: 'yellow' as const }
    const r = run(suited, { type: 'ambition/declare', faction: 'yellow', ambition: 'Tycoon', suit: 'Construction', pips: 2 })
    expect(types(r)).toEqual(['campaign/commonwealth-mark', 'action/skip'])
  })
})

describe('the marked ambition, scored', () => {
  const score = (state: GameState): GameState => run(state, { type: 'ambition/score' }).state
  const gains = (before: GameState, after: GameState): Partial<Record<FactionId, number>> =>
    Object.fromEntries(before.factions.map((f) => [f, (after.power[f] ?? 0) - (before.power[f] ?? 0)]).filter(([, n]) => n !== 0))

  it.each([
    [2, { red: 4, yellow: 4 }, 12 - 4],
    [3, { red: 2, yellow: 2, blue: 2 }, 14 - 6],
    [4, { red: 2, yellow: 2, blue: 2, white: 2 }, 16 - 8],
  ] as const)('at %i players, all of them Members: split evenly, and 2 to the objective for each', (players, paid, left) => {
    const state = marked(declared(having(table(players), 'red', 'Fuel', 2), 'Tycoon'), 'Tycoon')
    const after = score(state)
    expect(gains(state, after)).toEqual(paid)
    expect(marker(after)).toBe(left)
    expect(commonwealthOn(after)).toBeUndefined()
    expect(after.log).toContain(
      `yellow advanced their objective ${2 * players} for the Commonwealth winning Tycoon, with ${players} in it: ${left} to go`,
    )
    expect(after.log).toContain('The Commonwealth Ambition marker went back to yellow')
  })

  it('ranks the two-player boxes against the Commonwealth', () => {
    let state = declared(table(2), 'Keeper')
    state = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Relic')[0]!, ResourceSlot.ambitionBoxes()) }
    const beaten = marked(state, 'Keeper')
    const after = score(beaten)
    expect(gains(beaten, after)).toEqual({})
    expect(marker(after)).toBe(12)
    expect(commonwealthOn(after)).toBeUndefined()
    const won = marked(having(having(state, 'red', 'Relic', 1), 'yellow', 'Relic', 1), 'Keeper')
    expect(gains(won, score(won))).toEqual({ red: 4, yellow: 4 })
  })

  it('with a Member lost: they rank against the rest, and win it twice over', () => {
    const base = marked(declared(having(having(table(), 'red', 'Fuel', 1), 'blue', 'Material', 2), 'Tycoon'), 'Tycoon', ['red', 'yellow'])
    const after = score(base)
    expect(gains(base, after)).toEqual({ blue: 16 })
    expect(marker(after)).toBe(14)
    expect(commonwealthOn(after)).toBeUndefined()
    // Tied, it pays nobody. Beaten by the two together, it pays them, and 4 to the objective.
    const tied = having(base, 'yellow', 'Fuel', 1)
    expect(gains(tied, score(tied))).toEqual({})
    expect(marker(score(tied))).toBe(14)
    const won = having(base, 'yellow', 'Fuel', 2)
    expect(gains(won, score(won))).toEqual({ red: 4, yellow: 4 })
    expect(marker(score(won))).toBe(10)
  })

  it('moves the objective of a Founder who is no Member, and pays them nothing', () => {
    const state = marked(declared(having(table(), 'red', 'Fuel', 2), 'Tycoon'), 'Tycoon', ['red', 'blue'])
    const after = score(state)
    expect(gains(state, after)).toEqual({ red: 4, blue: 4 })
    expect(marker(after)).toBe(10)
  })

  it('is no Commonwealth with no Members: everyone ranks, and only first place pays', () => {
    const state = marked(declared(having(having(table(), 'red', 'Fuel', 2), 'blue', 'Fuel', 1), 'Tycoon'), 'Tycoon', [])
    expect(gains(state, score(state))).toEqual({ red: 16 })
    const nobody = marked(declared(table(), 'Tycoon'), 'Tycoon', [])
    expect(gains(nobody, score(nobody))).toEqual({})
    expect(marker(score(nobody))).toBe(14)
  })

  it('comes back when the ambition scores nothing, and when its own marker was taken off', () => {
    const none = marked(declared(table(), 'Tycoon'), 'Tycoon')
    expect(commonwealthOn(score(none))).toBeUndefined()
    // Yellow would win the box, if it were scored.
    const off = marked(having(table(), 'yellow', 'Fuel', 2), 'Tycoon')
    expect(commonwealthOn(off)).toBe('Tycoon')
    const after = score(off)
    expect(gains(off, after)).toEqual({})
    expect(marker(after)).toBe(14)
    expect(commonwealthOn(after)).toBeUndefined()
  })

  it('scores the other ambitions as ever, and leaves the marker with the Founder', () => {
    const state = declared(having(having(table(), 'red', 'Fuel', 2), 'blue', 'Fuel', 1), 'Tycoon')
    const both = marked(declared(having(state, 'blue', 'Relic', 1), 'Keeper', 3, 2), 'Keeper')
    expect(gains(state, score(state))).toEqual({ red: 5, blue: 3 })
    expect(score(state).log).not.toContain('The Commonwealth Ambition marker went back to yellow')
    expect(gains(both, score(both))).toEqual({ red: 5 + 1, yellow: 1, blue: 3 + 1 })
  })

  it('has been won by whoever has the most by their own count, for what else asks', () => {
    const state = marked(declared(having(having(table(), 'red', 'Fuel', 2), 'blue', 'Fuel', 1), 'Tycoon'), 'Tycoon')
    expect(score(state).ambitionWins).toEqual([{ faction: 'red', ambition: 'Tycoon', power: 2 }])
    expect(score(marked(state, 'Tycoon', ['yellow', 'blue'])).ambitionWins).toEqual([{ faction: 'red', ambition: 'Tycoon', power: 16 }])
  })

  it('leaves an Oath of Peace no Power from Warlord, and gives nobody else more', () => {
    let state = marked(declared(table(), 'Warlord'), 'Warlord')
    let { figures } = state
    for (const id of inReserve(state, 'empire', 'Ship').slice(0, 2)) figures = move(figures, id, Location.trophies('red'))
    state = { ...state, figures, lores: { blue: [OATH_OF_PEACE] } }
    expect(state.hooks.scoresPower!(state, 'blue', 'Warlord')).toBe(false)
    expect(metric(state, 'red', 'Warlord')).toBeGreaterThan(0)
    expect(scoreAsOne(state, 'Warlord')!.paid).toEqual({ red: 2, yellow: 2, blue: 0 })
    expect(gains(state, score(state))).toEqual({ red: 2, yellow: 2 })
  })
})

// --- Commonwealth Membership: what a Member may do -----------------------------------------------

describe('a Member by a Free building', () => {
  const systemsOf = (options: readonly Action[], type: string, piece?: string): unknown[] =>
    options.filter((a) => a.type === type && (piece === undefined || a['piece'] === piece)).map((a) => a['system'])

  /** A Free city and a Free starport in one system, which yellow controls. Red has nothing on the map. */
  function town(more: (state: GameState, s: SystemId) => GameState = (x) => x): { state: GameState; s: SystemId } {
    const state = table()
    const s = planets(state)[0]!
    return { state: more(put(put(put(state, s, 'free', 'City'), s, 'free', 'Starport'), s, 'yellow', 'Ship', 2), s), s }
  }
  const imperial = (state: GameState, s: SystemId): GameState => put(state, s, 'empire', 'Ship')
  const notMember = (state: GameState): GameState => marked(state, undefined, ['yellow', 'blue'])

  it('taxes a Free city that a rival controls, without a captive, and not one the Empire controls', () => {
    const { state, s } = town()
    expect(rules(state, 'red', s)).toBe(false)
    const taxes = menu(state, 'red', 'Tax').filter((a) => a['system'] === s)
    expect(taxes).toHaveLength(1)
    expect(menu(notMember(state), 'red', 'Tax').filter((a) => a['system'] === s)).toEqual([])
    const held = imperial(state, s)
    expect(menu(held, 'red', 'Tax').filter((a) => a['system'] === s)).toEqual([])
    // Taxed, it gives its planet's resource, and takes no captive.
    const r = applyExternal(run({ ...state, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP }), taxes[0]!, registry)
    const resource = planetResource(state, s)!
    expect(slotsOf(r.state, 'red').flatMap((x) => contentsOf(r.state.resources, x)).map((id) => id.split('#')[0])).toEqual([resource])
    expect(contentsOf(r.state.figures, Location.captives('red'))).toEqual([])
  })

  it('builds ships at a Free starport and buildings beside a Free one, all fresh', () => {
    const { state, s } = town()
    const s2 = planets(state)[1]!
    const lone = put(put(state, s2, 'free', 'City'), s2, 'yellow', 'Ship')
    const options = menu(lone, 'red', 'Build')
    expect(systemsOf(options, 'action/build', 'Ship')).toEqual([s])
    // The first is full, or has a slot for one more; the second has one Free city and a slot.
    expect(systemsOf(options, 'action/build', 'City')).toContain(s2)
    expect(systemsOf(options, 'action/build', 'Starport')).toContain(s2)
    for (const [piece, where] of [['Ship', s], ['City', s2], ['Starport', s2]] as const) {
      const pick = options.find((a) => a.type === 'action/build' && a['piece'] === piece && a['system'] === where)!
      const after = applyExternal(run({ ...lone, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }), pick, registry).state
      const [built] = at(after, where, 'red', piece)
      expect(built, piece).toBeDefined()
      expect(after.damaged, piece).not.toContain(built)
    }
    for (const closed of [notMember(lone), imperial(imperial(lone, s), s2)]) {
      expect(menu(closed, 'red', 'Build').filter((a) => a.type === 'action/build')).toEqual([])
    }
  })

  it('builds damaged where a rival controls and no Free building stands, as ever', () => {
    const { state } = town()
    const s2 = planets(state)[1]!
    const rival = put(put(state, s2, 'red', 'Ship'), s2, 'yellow', 'Ship', 2)
    const r = run({ ...rival, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Build', then: STOP })
    const pick = asked(r).find((a) => a.type === 'action/build' && a['piece'] === 'City' && a['system'] === s2)!
    const after = applyExternal(r, pick, registry).state
    expect(after.damaged).toContain(at(after, s2, 'red', 'City')[0])
  })

  it('repairs a Free building a rival controls, and not one the Empire does', () => {
    const { state, s } = town()
    const city = at(state, s, 'free', 'City')[0]!
    const hurt = damage(state, city)
    const repairs = (from: GameState): unknown[] => menu(from, 'red', 'Repair').filter((a) => a.type === 'action/repair').map((a) => a['figure'])
    expect(repairs(hurt)).toEqual([city])
    expect(repairs(notMember(hurt))).toEqual([])
    expect(repairs(imperial(hurt, s))).toEqual([])
  })

  it('launches a catapult from a Free starport a rival controls', () => {
    const { state, s } = town()
    const starport = at(state, s, 'free', 'Starport')[0]!
    const uses = (from: GameState): boolean | undefined => from.hooks.mayUseStarport!(from, 'red', starport, s, 'catapult')
    expect([uses(state), uses(notMember(state)), uses(imperial(state, s))]).toEqual([true, false, false])
  })
})

// --- Commonwealth Membership: Disgrace -----------------------------------------------------------

describe('a Member who harms a Free building', () => {
  /** Red's 3 ships at a Free city, with red a Member. */
  function siege(players = 3): { state: GameState; s: SystemId } {
    const state = table(players)
    const s = planets(state)[0]!
    return { state: { ...put(put(state, s, 'free', 'City'), s, 'red', 'Ship', 3), current: 'red' }, s }
  }
  const attack = (state: GameState, s: SystemId, enemy: ColorId = 'free', faction: FactionId = 'red'): RuleResult =>
    run(state, { type: 'battle/roll', faction, system: s, enemy, skirmish: 1, assault: 0, raid: 0, then: STOP })
  const LOST = 'red harmed a Free building, and is no longer a Member of the Commonwealth'

  it('loses the title for battling the Free States, whether the dice hit or not', () => {
    const { state, s } = siege()
    const hits = new Set<boolean>()
    for (let seed = 1; seed < 30 && hits.size < 2; seed++) {
      const r = finished(attack({ ...state, rng: rng(seed) }, s))
      const city = at(state, s, 'free', 'City')[0]!
      hits.add(r.state.damaged.includes(city))
      expect(membersOf(r.state)).toEqual(['yellow', 'blue'])
      expect(r.state.log.filter((l) => l === LOST)).toHaveLength(1)
    }
    expect([...hits].sort()).toEqual([false, true])
  })

  it('loses nothing for battling a rival or the Empire by a Free building', () => {
    const { state, s } = siege()
    const rival = marked(put(put(state, s, 'yellow', 'Ship'), s, 'empire', 'Ship'), undefined, ['red', 'blue'])
    for (const enemy of ['yellow', 'empire'] as const) expect(membersOf(finished(attack(rival, s, enemy)).state)).toEqual(['red', 'blue'])
  })

  it('loses it for Galactic Rifles', () => {
    const { state, s } = siege()
    const from = planets(state)[1]!
    const armed = put(state, from, 'red', 'Ship', 2)
    const r = finished(run(armed, { type: 'rifles/roll', faction: 'red', from, at: s, enemy: 'free', then: STOP }))
    expect(membersOf(r.state)).toEqual(['yellow', 'blue'])
    expect(r.state.log).toContain(LOST)
  })

  it('is told of it once, and a player who is no Member has none to lose', () => {
    const { state, s } = siege()
    expect(harmDisgraces(state, 'red', 'free')).toBe(true)
    expect(harmDisgraces(state, 'red', 'yellow')).toBe(false)
    const lost = finished(attack(state, s)).state
    expect(harmDisgraces(lost, 'red', 'free')).toBe(false)
    const again = finished(attack(lost, s)).state
    expect(again.log.filter((l) => l === LOST)).toHaveLength(1)
  })

  it('leaves the Founder their marker and their objective', () => {
    const { state, s } = siege()
    const r = finished(attack({ ...put(state, s, 'yellow', 'Ship', 2), current: 'yellow' }, s, 'free', 'yellow'))
    expect(membersOf(r.state)).toEqual(['red', 'blue'])
    expect(founderOfCommonwealth(r.state)).toBe('yellow')
    expect(marker(r.state)).toBe(14)
  })

  it('scraps Call for Armistice and the Armistices under it when no Member is left', () => {
    const { state, s } = siege()
    const last = armistice(marked(state, undefined, ['red']), 1)
    const r = finished(attack(last, s))
    expect(membersOf(r.state)).toEqual([])
    expect(campaignState(r.state).edicts).toEqual([])
    expect(armisticesLeft(r.state)).toEqual([])
    expect(locationOf(r.state.courtCards, ARMISTICES[1]!)).toBe(COURT_SCRAP)
    // The one in the Court stays, and forbids nobody anything.
    expect(attachedAt(r.state, 1)).toEqual([ARMISTICES[0]])
    expect(r.state.log).toContain('The Commonwealth has no Members: Call for Armistice was scrapped, with its Armistices')
  })
})

// --- Call for Armistice --------------------------------------------------------------------------

describe('Call for Armistice', () => {
  const call = (state: GameState): RuleResult => run(state, { type: 'campaign/armistice', then: STOP })

  it('asks the Member with the least Power, below 0 included, for a Court card with none attached', () => {
    const state = known(powered(council(table(), 'decided'), { red: 3, yellow: -1, blue: 0 }))
    expect(callerForArmistice(state)).toBe('yellow')
    const r = call(state)
    expect(askedOf(r)).toBe('yellow')
    const names = courtSlots(3).map((n) => courtCard(cardAt(state, n)).name)
    // The Council's among them, though it is decided.
    expect(labels(r)).toEqual([...['Imperial Council', ...names].map((n) => `Attach an Armistice to ${n}`), 'Attach none'])
    const on = choose(r, `Attach an Armistice to ${names[1]}`)
    expect(stopped(on)).toBe(true)
    expect(attachedAt(on.state, 2)).toEqual([ARMISTICES[0]])
    expect(armisticesLeft(on.state)).toEqual([ARMISTICES[1]])
    expect(on.state.log.at(-1)).toBe(
      `yellow attached an Armistice to ${names[1]}: while it is in the Court, Members of the Commonwealth cannot harm each other or Free buildings`,
    )
    // The next goes to another card, and there is no third.
    const second = call(on.state)
    expect(labels(second)).not.toContain(`Attach an Armistice to ${names[1]}`)
    const both = choose(second, 'Attach an Armistice to Imperial Council')
    expect(attachedAt(both.state, COUNCIL_SLOT)).toEqual([ARMISTICES[1]])
    const third = call(both.state)
    expect(stopped(third)).toBe(true)
    expect(third.state.log.at(-1)).toBe('Call for Armistice: both Armistices are in the Court')
    // Attaching none is allowed.
    const none = choose(r, 'Attach none')
    expect(armisticesLeft(none.state)).toEqual(ARMISTICES)
  })

  it('reads the Members alone, and asks nobody on a tie', () => {
    const state = powered(table(), { red: 0, yellow: 4, blue: 6 })
    expect(callerForArmistice(marked(state, undefined, ['yellow', 'blue']))).toBe('yellow')
    const tied = powered(state, { red: 4 })
    expect(callerForArmistice(tied)).toBeUndefined()
    const r = call(tied)
    expect(stopped(r)).toBe(true)
    expect(since(tied, r)).toEqual(['Call for Armistice: the Members with the least Power are tied, so nobody attaches one'])
    expect(callerForArmistice(marked(state, undefined, []))).toBeUndefined()
  })

  it('resolves with the Edicts, after the Policy, and only while it is in force', () => {
    const state = powered(table(), { red: 3, yellow: 1, blue: 2 })
    const edicts = (from: GameState): number => {
      let r = run(from, { type: 'campaign/edicts', then: STOP })
      let calls = 0
      for (let i = 0; i < 40 && !stopped(r); i++) {
        if (prompt(r).startsWith('Call for Armistice')) calls += 1
        r = applyExternal(r, asked(r)[0]!, registry)
      }
      expect(stopped(r)).toBe(true)
      return calls
    }
    expect(edicts(state)).toBe(1)
    expect(edicts(withCampaignState(state, { edicts: undefined }))).toBe(0)
  })
})

// --- an Armistice --------------------------------------------------------------------------------

describe('an Armistice in the Court', () => {
  it('keeps Members from harming each other and Free buildings, and nobody else', () => {
    const none = table()
    expect(armisticeStands(none)).toBe(false)
    expect(mayHarm(none, 'red', 'yellow')).toBeUndefined()
    expect(mayHarm(none, 'red', 'free')).toBeUndefined()
    const alone = { ...none, courtCards: row(none, 2, ARMISTICES[0]!).courtCards }
    for (const state of [armistice(none, 1), armistice(none, COUNCIL_SLOT), alone]) {
      expect(armisticeStands(state)).toBe(true)
      expect(mayHarm(state, 'red', 'yellow')).toBe(false)
      expect(mayHarm(state, 'red', 'free')).toBe(false)
      expect(mayHarm(state, 'red', 'empire')).not.toBe(false)
      const lost = marked(state, undefined, ['yellow', 'blue'])
      expect(mayHarm(lost, 'red', 'yellow')).toBeUndefined()
      expect(mayHarm(lost, 'yellow', 'red')).toBeUndefined()
      expect(mayHarm(lost, 'red', 'free')).toBeUndefined()
      expect(mayHarm(lost, 'yellow', 'blue')).toBe(false)
    }
  })

  it('closes a battle between Members, and one with a Free building', () => {
    const state = table()
    const s = planets(state)[0]!
    const here = put(put(put(state, s, 'red', 'Ship', 2), s, 'yellow', 'Ship'), s, 'free', 'City')
    const battle = (from: GameState): RuleResult => run({ ...from, current: 'red' }, { type: 'action/take', faction: 'red', action: 'Battle', then: STOP })
    const targets = (from: GameState): unknown[] => {
      const r = choose(battle(from), `Battle in ${s}`)
      return asked(r).filter((a) => a.type === 'battle/target').map((a) => a['enemy'])
    }
    expect(targets(here)).toEqual(expect.arrayContaining(['yellow', 'free']))
    expect(types(battle(armistice(here, 1)))).not.toContain('battle/system')
  })

  it('has no Crisis', () => {
    for (const card of ARMISTICES) expect(hasCrisis(card)).toBe(false)
    expect(courtCard(ARMISTICES[1]!)).toMatchObject({ name: 'Armistice', kind: 'vox', printingOf: ARMISTICES[0] })
  })
})

describe('an Armistice secured', () => {
  const secure = (state: GameState, slot: number, faction: FactionId = 'red', type = 'action/secure'): RuleResult =>
    run({ ...state, current: faction }, { type, faction, slot, then: STOP })
  const base = (): GameState => known(council(table(), 'decided'))

  it('has every agent on its card moved, one at a time, and then the card is taken with nobody captured', () => {
    const state = agents(agents(armistice(base(), 1), 'red', 1, 2), 'blue', 1)
    const [, two, three, four] = courtSlots(3).map((n) => courtCard(cardAt(state, n)).name)
    let r = secure(state, 1)
    expect(askedOf(r)).toBe('red')
    // There is no way out of it: every agent is moved.
    expect(labels(r)).toEqual([two, three, four].map((name) => `Move red's agent to ${name}`))
    expect(prompt(r)).toContain('3 left')
    r = choose(r, `Move red's agent to ${two}`)
    expect(prompt(r)).toContain('2 left')
    r = choose(r, `Move red's agent to ${three}`)
    expect(labels(r)).toEqual([two, three, four].map((name) => `Move blue's agent to ${name}`))
    r = choose(r, `Move blue's agent to ${three}`)
    expect(stopped(r)).toBe(true)
    expect([agentsAt(r.state, 1), agentsAt(r.state, 2), agentsAt(r.state, 3)]).toEqual([[], ['red'], ['red', 'blue']])
    expect(contentsOf(r.state.figures, Location.captives('red'))).toEqual([])
    expect(contentsOf(r.state.courtCards, CourtPile.secured('red'))).toContain('bc02')
    expect(armisticesLeft(r.state)).toEqual([ARMISTICES[1], ARMISTICES[0]])
    expect(armisticeStands(r.state)).toBe(false)
    expect(since(state, r)).toEqual([
      `red moved red's agent to ${two} (Armistice)`,
      `red moved red's agent to ${three} (Armistice)`,
      `red moved blue's agent to ${three} (Armistice)`,
      'The Armistice went back under Call for Armistice',
      'red secured Mining Interest',
    ])
  })

  it('may move them to the Imperial Council while it is in session, and not once it is decided', () => {
    const state = agents(armistice(base(), 1), 'red', 1)
    expect(labels(secure(state, 1))).not.toContain("Move red's agent to Imperial Council")
    expect(labels(secure(council(state, 'in session'), 1))).toContain("Move red's agent to Imperial Council")
  })

  it('on the Council, goes back and leaves the Council to be decided', () => {
    const state = agents(agents(armistice(council(base(), 'in session'), COUNCIL_SLOT), 'red', COUNCIL_SLOT, 2), 'blue', COUNCIL_SLOT)
    let r = secure(state, COUNCIL_SLOT)
    for (let i = 0; i < 3; i++) r = applyExternal(r, asked(r)[0]!, registry)
    expect(stopped(r)).toBe(true)
    expect(agentsAt(r.state, 1).sort()).toEqual(['blue', 'red', 'red'])
    expect(campaignState(r.state)).toMatchObject({ council: 'decided', councilSecuredBy: 'red' })
    expect(armisticesLeft(r.state)).toHaveLength(2)
  })

  it('alone in a slot, is the card secured: its agents move, it goes back, and the slot is refilled', () => {
    const start = base()
    const state = agents(agents(row(start, 2, ARMISTICES[0]!), 'red', 2, 1), 'yellow', 2)
    let r = secure(state, 2)
    r = choose(r, `Move red's agent to ${courtCard(cardAt(state, 1)).name}`)
    r = choose(r, `Move yellow's agent to ${courtCard(cardAt(state, 3)).name}`)
    expect(stopped(r)).toBe(true)
    expect(armisticesLeft(r.state)).toEqual([ARMISTICES[1], ARMISTICES[0]])
    expect(cardAt(r.state, 2)).toBe(contentsOf(state.courtCards, CourtPile.deck())[0])
    expect(contentsOf(r.state.figures, Location.captives('red'))).toEqual([])
    expect(contentsOf(r.state.courtCards, CourtPile.discard())).not.toContain(ARMISTICES[0])
    expect(r.state.log).toContain('red secured Armistice')
  })

  it('sends the agents home where no other card is in the Court', () => {
    let state = agents(agents(armistice(base(), 1), 'red', 1), 'blue', 1)
    let { courtCards } = state
    for (const n of [2, 3, 4]) courtCards = move(courtCards, cardAt(state, n), CourtPile.discard())
    state = { ...state, courtCards }
    const r = secure(state, 1)
    expect(stopped(r)).toBe(true)
    expect(contentsOf(r.state.figures, Location.captives('red'))).toEqual([])
    expect(inReserve(r.state, 'blue', 'Agent')).toHaveLength(inReserve(state, 'blue', 'Agent').length + 1)
    expect(since(state, r)[0]).toBe('Armistice: no other card is in the Court, so the agents went home')
  })

  it('is secured by a ransack too, which takes no Trophies from it', () => {
    const state = agents(armistice(base(), 1), 'blue', 1)
    let r = secure(state, 1, 'red', 'action/ransack')
    expect(labels(r)[0]).toBe(`Move blue's agent to ${courtCard(cardAt(state, 2)).name}`)
    r = applyExternal(r, asked(r)[0]!, registry)
    expect(stopped(r)).toBe(true)
    expect(contentsOf(r.state.figures, Location.trophies('red'))).toEqual([])
    expect(agentsAt(r.state, 2)).toEqual(['blue'])
    expect(contentsOf(r.state.courtCards, CourtPile.secured('red'))).toContain('bc02')
  })

  it("leaves a secure of any other card as it was", () => {
    const state = agents(agents(armistice(base(), 1), 'red', 2), 'blue', 2)
    const r = secure(state, 2)
    expect(stopped(r)).toBe(true)
    expect(contentsOf(r.state.figures, Location.captives('red'))).toHaveLength(1)
    expect(attachedAt(r.state, 1)).toEqual([ARMISTICES[0]])
  })
})

// --- the Resolution card -------------------------------------------------------------------------

describe('the Resolution card (f02-23)', () => {
  const steps = (completed: boolean): string[] => FOUNDER_ACT_TWO.resolve!(table(), 'yellow', completed).map((e) => describeEffect(e, 'Founder'))

  it('is told by its steps, and applied from the version that built the Founder for Act III', () => {
    expect(steps(true)).toEqual(['gain Spirit of Freedom', 'scrap the 2 Construction Unions and 2 Admin Unions'])
    expect(steps(false)).toEqual([
      'scrap Spirit of Freedom',
      'scrap Founder of the Commonwealth and the Commonwealth Ambition marker',
      'add the 2 Construction Unions and 2 Admin Unions to the Court deck',
    ])
    expect([52, 53].map((version) => resolutionApplies('founder', 2, version))).toEqual([false, true])
  })
})

// --- whole games ---------------------------------------------------------------------------------

describe('whole games with a Founder kept', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/
  /** An answer given, and no Summit called: `summit.test.ts` plays those. */
  const play = (r: RuleResult, answer: Action): RuleResult => noSummit(applyExternal(r, answer, registry), registry)

  /** A random player who declares, marks, attaches Armistices, secures, and fights now and then. */
  function player(actions: readonly Action[], random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const some = (test: (a: Action) => boolean, chance: number): Action | undefined => {
      const found = actions.filter(test)
      return found.length > 0 && random() < chance ? any(found) : undefined
    }
    const done = actions.find((a) => a.type === 'resources/arrange-done')
    if (done !== undefined) return done
    const wanted =
      some((a) => a.type === 'campaign/choose-fate' && ['founder', 'steward', 'advocate'].includes(String(a['fate'])), 1) ??
      some((a) => a.type === 'campaign/commonwealth-mark', 0.8) ??
      some((a) => a.type === 'campaign/armistice-attach', 0.7) ??
      some((a) => a['ambition'] !== undefined, 0.6) ??
      some((a) => a.type === 'action/secure' || a['action'] === 'Secure', 0.6) ??
      some((a) => a.type === 'battle/target' && a['enemy'] === 'free', 0.5)
    if (wanted !== undefined) return wanted
    const real = actions.filter((a) => !ESCAPEY.test(a.type) && a.type !== 'turn/prelude-discard')
    return any(real.length > 0 && random() < 0.8 ? real : actions)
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

  /** What each line that moves the marker may be for. */
  const WHY =
    /^yellow advanced their objective \d+ for (?:the Commonwealth winning \w+, with [1-4] in it|\d+ Free (?:city|cities) the Empire does not control): \d+ to go$/

  /** What the games below came to between them. */
  const seen = { advanced: 0, won: 0, lost: 0, disgraced: 0, attached: 0, moved: 0, back: 0 }

  it.each([
    [2, 1, 12],
    [3, 101, 16],
    [4, 201, 12],
  ])('%i players, with others who kept theirs: the Commonwealth holds together, and each game replays', (players, from, games) => {
    for (let seed = from; seed < from + games; seed++) {
      const random = randomOf(seed)
      const start = afterSetup(players, undefined, seed, { red: seed % 2 === 0 ? 'steward' : 'advocate' })
      const { objectives } = campaignState(start)
      const last = withCampaignState(
        { ...start, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
        { objectives: { ...objectives, yellow: 0, red: 0 } },
      )
      let r = advance(last, { type: 'ambition/check-win' }, registry)
      while (r.state.act === 1 || marker(r.state) === undefined || r.state.round === 0) r = play(r, player(asked(r), random))
      const begin = r
      const answers: Action[] = []
      const wrong: string[] = []
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const before = r.state
        const answer = player(r.continue.actions, random)
        answers.push(answer)
        r = play(r, answer)
        if (r.state.act !== 2) continue
        for (const line of since(before, r)) {
          if (line.startsWith('yellow advanced their objective ')) {
            if (!WHY.test(line)) wrong.push(line)
            seen.advanced += 1
            if (line.includes('Commonwealth winning')) seen.won += 1
          }
          if (/^\w+ won \w+ against the Commonwealth/.test(line)) seen.lost += 1
          if (line.includes('is no longer a Member')) seen.disgraced += 1
          if (line.includes('attached an Armistice')) seen.attached += 1
          if (line.endsWith('(Armistice)')) seen.moved += 1
          if (line === 'The Armistice went back under Call for Armistice') seen.back += 1
        }
        // The title is never got back, and the Armistices are always somewhere.
        const members = membersOf(before)
        for (const f of membersOf(r.state)) if (!members.includes(f)) wrong.push(`${f} became a Member again`)
        for (const card of ARMISTICES) if (locationOf(r.state.courtCards, card) === undefined) wrong.push(`${card} is nowhere`)
        for (const f of r.state.factions) if (!Number.isInteger(r.state.power[f] ?? 0)) wrong.push(`${f} has ${r.state.power[f]} Power`)
      }
      expect(wrong, `seed ${seed}`).toEqual([])
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(resolutionOf(r.state, 'yellow', 2)).toMatchObject({ act: 2, fate: 'founder' })
      let again = begin
      for (const answer of answers) again = play(again, answer)
      expect(again.state.log, `seed ${seed}`).toEqual(r.state.log)
      expect(again.state.power).toEqual(r.state.power)
    }
  }, 120_000)

  it('they did everything there is to do', () => {
    for (const [what, n] of Object.entries(seen)) expect(n, `${what}: ${JSON.stringify(seen)}`).toBeGreaterThan(0)
  })
})
