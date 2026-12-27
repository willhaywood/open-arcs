/**
 * The Believer kept for Act III (`guide-the-flock.ts`), PR L7 of docs/30: the setup, which turns
 * the Doctrine by the Ideals and keeps them across the turnover; the two grand ambitions, by the
 * markers on ambitions with an Ideal; Breaking the Faith, for a city destroyed in battle and by
 * Break World and for nothing else; and both sides of the Act II Resolution card. Dominant Faith,
 * Repressed Faith and Set Lay Doctrine are in `doctrine.test.ts`, with every way of declaring.
 */

import {
  CourtPile,
  GALACTIC_RIFLES,
  Location,
  PLANET_HAMMER,
  ResourceSlot,
  THE_PROPHET,
  THE_YOUNG_LIGHT,
  UNHANDLED,
  advance,
  applyExternal,
  connectedSystems,
  contentsOf,
  courtCard,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  securedCards,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BREAKING_THE_FAITH,
  COURT_SCRAP,
  DOCTRINAL_FAITH,
  DOMINANT_FAITH,
  FATE,
  FATE_ACTS,
  REPRESSED_FAITH,
  SET_DOCTRINE,
  SET_LAY_DOCTRINE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  edictInForce,
  fatesForSeats,
  grandAmbitionsNow,
  isBuilt,
  markersOfFaith,
  removableIdeals,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { resolveFate } from '../src/resolution.js'
import type { Faith } from '../src/state.js'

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

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

const LAWS = [DOCTRINAL_FAITH]
const EDICTS = [SET_DOCTRINE]

/** `act` with red the Believer and the faith of Act II, no piece on the map and no Guild card held. */
function table(faith: Partial<Faith> = {}, act = 3, rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of r.state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act,
    chapter: 1,
    declared: [],
    lores: {},
    outraged: {},
    initiativeOrder: SEATS,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'believer', yellow: 'overlord' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    laws: LAWS,
    edicts: EDICTS,
    faith: { doctrine: 'Zeal', ideals: {}, ...faith },
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.believer[3]!.setUp(state, 'red', STOP)

/** The planet everything here happens at. */
const HOME: SystemId = table().board.systems.find((s) => !s.endsWith('Gate') && (systemInfo(s).buildingSlots ?? 0) === 2)!

const guiding = (ideals: Faith['ideals'] = {}): GameState => setUp(table({ ideals })).state
const ideals = (state: GameState): Faith['ideals'] => campaignState(state).faith!.ideals

/** `n` pieces of a color from its supply at HOME, or at `s`, damaged if asked. */
function put(state: GameState, color: ColorId, piece: string, n = 1, damaged = false, s: SystemId = HOME): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
/** A marker of the chapter's on each of these, by yellow. */
const declaring = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition, i) => ({ ambition, marker: { high: 2 + i, low: 1 }, round: 1 })),
})

describe('the Believer kept for Act III', () => {
  it('is built from version 51, with an objective and two laws to read', () => {
    expect([50, 51].map((v) => isBuilt('believer', 3, v))).toEqual([false, true])
    expect(FATE.believer.last).toEqual({
      objective: 'Guide the Flock',
      cards: [],
      laws: [
        { id: DOMINANT_FAITH, name: 'Dominant Faith' },
        { id: BREAKING_THE_FAITH, name: 'Breaking the Faith' },
      ],
    })
  })

  it('sets up with both laws beside Doctrinal Faith, the Ideals where they were, and no objective marker', () => {
    const state = table({ doctrine: 'Wisdom', ideals: { Tycoon: 'Zeal', Keeper: 'Wisdom', Empath: 'Zeal' } })
    const r = setUp(state)
    const after = campaignState(r.state)
    expect(after.laws).toEqual([DOCTRINAL_FAITH, DOMINANT_FAITH, BREAKING_THE_FAITH])
    expect(after.edicts).toEqual([SET_DOCTRINE])
    expect(after.objectives).toEqual({})
    expect(after.faith).toEqual({ doctrine: 'Zeal', ideals: { Tycoon: 'Zeal', Keeper: 'Wisdom', Empath: 'Zeal' } })
    expect(said(state, r.state)).toEqual([
      'red is the Believer: Guide the Flock',
      'Dominant Faith went over Doctrinal Faith: a card that is not Faithful declares no ambition with an Ideal',
      'Breaking the Faith was added to the rules booklet',
      'The Doctrine is Zeal, with 2 of Zeal and 1 of Wisdom on the ambitions',
      'The Ideals are where Act II left them: Zeal on Tycoon, Wisdom on Keeper and Zeal on Empath',
    ])
  })

  it.each([
    [{ Tycoon: 'Wisdom', Tyrant: 'Wisdom', Empath: 'Zeal' }, 'Wisdom'],
    [{ Tycoon: 'Wisdom', Empath: 'Zeal' }, 'Wisdom'],
    [{}, 'Wisdom'],
    [{ Empath: 'Zeal' }, 'Zeal'],
  ] as const)('turns the Doctrine to the side with more Ideals, and to Wisdom on a tie: %o', (placed, side) => {
    for (const doctrine of ['Zeal', 'Wisdom'] as const) {
      expect(campaignState(setUp(table({ doctrine, ideals: placed })).state).faith!.doctrine).toBe(side)
    }
  })

  it('keeps the Ideals across the turnover, through the Resolution card and the new act', () => {
    const before = withCampaignState(table({ doctrine: 'Wisdom', ideals: { Tycoon: 'Zeal', Warlord: 'Zeal' } }, 2), { objectives: { red: 0 } })
    const resolved = resolveFate(before, 'red')
    const next = withCampaignState(resolved, {
      nextFates: { red: 'believer', yellow: 'redeemer', blue: 'guardian', white: 'naturalist' },
    })
    let r = advance(next, { type: 'campaign/act-setup', faction: 'red' }, registry)
    while (!r.state.log.includes('red is the Believer: Guide the Flock')) r = applyExternal(r, actions(r)[0]!, registry)
    expect(campaignState(r.state).faith).toEqual({ doctrine: 'Zeal', ideals: { Tycoon: 'Zeal', Warlord: 'Zeal' } })
  })
})

describe('their grand ambitions', () => {
  const tests = (state: GameState) => grandAmbitionsNow(state, 'red')!

  it('count the markers on ambitions with an Ideal: 2 or more, and all 3', () => {
    const state = guiding({ Tycoon: 'Zeal', Keeper: 'Wisdom' })
    const met = (...on: Ambition[]): boolean[] => tests(declaring(state, ...on)).map((t) => t.met)
    expect(met()).toEqual([false, false])
    expect(met('Tycoon', 'Tyrant', 'Empath')).toEqual([false, false])
    expect(met('Tycoon', 'Keeper')).toEqual([true, false])
    // Two on one ambition are two markers.
    expect(met('Tycoon', 'Tycoon', 'Tyrant')).toEqual([true, false])
    expect(met('Tycoon', 'Tycoon', 'Keeper')).toEqual([true, true])
    expect(tests(declaring(state, 'Tycoon', 'Tyrant'))[0]!.why).toBe('1 marker on ambitions with an Ideal')
    expect(markersOfFaith(declaring(state, 'Tycoon', 'Keeper', 'Empath'))).toBe(2)
  })

  it('count no Conspiracy, which is not an ambition marker', () => {
    const state = declaring(guiding({ Tycoon: 'Zeal', Keeper: 'Wisdom' }), 'Tycoon')
    const plotted = withCampaignState(state, { conspiracies: { placed: [{ ambition: 'Keeper', color: 'red' }], left: [] } as never })
    expect(tests(plotted).map((t) => t.met)).toEqual([false, false])
  })
})

describe('Breaking the Faith', () => {
  const IDEALS = { Tycoon: 'Zeal', Keeper: 'Wisdom', Empath: 'Zeal' } as const

  /** `by`'s battle with `enemy` at HOME, rolled to show this many hits on ships, then buildings. */
  function rolled(state: GameState, hits: number, by: FactionId = 'yellow', enemy: ColorId = 'red'): RuleResult {
    const rolls = Array.from({ length: hits }, () => ({ die: 'Skirmish', face: 1 }))
    const pool = { skirmish: hits, assault: 0, raid: 0 }
    const battle = { type: 'battle/reroll', faction: by, system: HOME, enemy, pool, rolls, indices: [], then: STOP, used: [] }
    return advance({ ...state, current: by }, battle, registry)
  }
  /** Every hit dealt, and not yet confirmed. */
  function dealt(state: GameState, hits: number, by: FactionId = 'yellow', enemy: ColorId = 'red'): RuleResult {
    let r = rolled(state, hits, by, enemy)
    while (actions(r).some((a) => a.type === 'battle/hit')) r = answered(r, (a) => a.type === 'battle/hit')
    return r
  }
  /** The damage confirmed, and the city's Outrage and what else its loss brings answered. */
  const confirmed = (r: RuleResult): RuleResult => answered(r, (a) => a.type === 'battle/finish')
  /** Yellow's ships beside `n` damaged cities of red's. */
  const field = (state: GameState, n = 1): GameState => put(put(state, 'red', 'City', n, true), 'yellow', 'Ship', 4)

  it('asks the Rival who destroyed the city, once they confirm the damage, and takes the Ideal they pick', () => {
    const state = declaring(field(guiding(IDEALS)), 'Keeper')
    const hit = dealt(state, 1)
    expect(campaignState(hit.state).faithBroken).toEqual({ by: 'yellow', cities: 1 })
    const r = confirmed(hit)
    expect(campaignState(r.state).faithBroken).toBeUndefined()
    expect(askedOf(r)).toBe('yellow')
    expect(prompt(r)).toBe("Breaking the Faith: you destroyed a city of the Believer's, so you may remove 1 Ideal")
    // Keeper is declared, so its Ideal is safe.
    expect(labels(r)).toEqual(['Remove the Ideal of Zeal from Tycoon', 'Remove the Ideal of Zeal from Empath', 'Leave the Ideals'])
    const taken = chose(r, 'Remove the Ideal of Zeal from Empath')
    expect(ideals(taken.state)).toEqual({ Tycoon: 'Zeal', Keeper: 'Wisdom' })
    expect(taken.state.log).toContain('Breaking the Faith: yellow removed the Ideal of Zeal from Empath')
    const left = chose(r, 'Leave the Ideals')
    expect(ideals(left.state)).toEqual(IDEALS)
    expect(left.state.log).toContain('Breaking the Faith: yellow left the Ideals')
  })

  it('asks once for each city, and no more once the Ideals are left', () => {
    const r = confirmed(dealt(field(guiding(IDEALS), 2), 2))
    expect(prompt(r)).toContain('for the first of 2 cities')
    const second = chose(r, 'Remove the Ideal of Zeal from Tycoon')
    expect(labels(second)).toEqual(['Remove the Ideal of Wisdom from Keeper', 'Remove the Ideal of Zeal from Empath', 'Leave the Ideals'])
    expect(ideals(chose(second, 'Remove the Ideal of Wisdom from Keeper').state)).toEqual({ Empath: 'Zeal' })
    const left = chose(r, 'Leave the Ideals')
    expect(left.state.log.filter((l) => l.startsWith('Breaking the Faith: '))).toHaveLength(1)
    expect(actions(left).some((a) => a.type === 'campaign/remove-ideal')).toBe(false)
  })

  it('an Ideal removed may be placed again', () => {
    const gone = chose(confirmed(dealt(field(guiding(IDEALS)), 1)), 'Remove the Ideal of Zeal from Tycoon').state
    expect(removableIdeals(gone)).toEqual(['Keeper', 'Empath'])
  })

  it('with no Ideal on an undeclared ambition says so and asks nothing', () => {
    for (const state of [declaring(guiding({ Keeper: 'Zeal' }), 'Keeper'), guiding()]) {
      const r = confirmed(dealt(field(state), 1))
      expect(actions(r).some((a) => a.type === 'campaign/remove-ideal')).toBe(false)
      expect(r.state.log).toContain("Breaking the Faith: yellow destroyed a city of the Believer's, and no undeclared ambition has an Ideal")
    }
  })

  it('counts an ambition with a Conspiracy alone as undeclared', () => {
    const plotted = withCampaignState(guiding({ Keeper: 'Zeal' }), { conspiracies: { placed: [{ ambition: 'Keeper', color: 'red' }], left: [] } as never })
    expect(removableIdeals(plotted)).toEqual(['Keeper'])
  })

  it("is for no other building, no other player's city, and no city only damaged", () => {
    const nothing = (state: GameState, hits: number, by: FactionId, enemy: ColorId): void => {
      const hit = dealt(state, hits, by, enemy)
      expect(campaignState(hit.state).faithBroken).toBeUndefined()
      expect(confirmed(hit).state.log.some((l) => l.startsWith('Breaking the Faith: '))).toBe(false)
    }
    const state = guiding(IDEALS)
    nothing(put(put(state, 'red', 'Starport', 1, true), 'yellow', 'Ship', 4), 1, 'yellow', 'red')
    nothing(put(put(state, 'red', 'City'), 'yellow', 'Ship', 4), 1, 'yellow', 'red')
    nothing(put(put(state, 'blue', 'City', 1, true), 'yellow', 'Ship', 4), 1, 'yellow', 'blue')
    // The Believer destroys a Rival's.
    nothing(put(put(state, 'blue', 'City', 1, true), 'red', 'Ship', 4), 1, 'red', 'blue')
    // And with no such law: Act II, or an Act III with nobody the Believer.
    nothing(field(table({ ideals: IDEALS })), 1, 'yellow', 'red')
    nothing(field(withCampaignState(state, { fates: { ...campaignState(state).fates, red: 'overlord' } })), 1, 'yellow', 'red')
  })

  it('answers Galactic Rifles, once their hits are confirmed', () => {
    const beside = connectedSystems(table().board, HOME)[0]!
    const state = put(put(guiding(IDEALS), 'red', 'City', 1, true), 'yellow', 'Ship', 6, false, beside)
    const armed = { ...state, lores: { ...state.lores, yellow: [GALACTIC_RIFLES] }, current: 'yellow' as const }
    const volley = { type: 'rifles/roll', faction: 'yellow', from: beside, at: HOME, enemy: 'red', then: STOP }
    // Six skirmish dice, of which one hit is enough: from a few rolls, the first that has it.
    const hit = [1, 2, 3, 4, 5]
      .map((seed) => advance({ ...armed, rng: { ...armed.rng, seed } as never }, volley, registry))
      .find((r) => actions(r).some((a) => a.type === 'battle/hit'))!
    const dealt = answered(hit, (a) => a.type === 'battle/hit')
    expect(campaignState(dealt.state).faithBroken).toEqual({ by: 'yellow', cities: 1 })
    const r = answered(dealt, (a) => a.type === 'battle/finish')
    expect([askedOf(r), labels(r).length]).toEqual(['yellow', 4])
    expect(ideals(chose(r, 'Remove the Ideal of Zeal from Tycoon').state)).toEqual({ Keeper: 'Wisdom', Empath: 'Zeal' })
  })

  it('answers Break World, for every city of theirs on the planet', () => {
    let state = put(put(guiding(IDEALS), 'red', 'City', 2), 'yellow', 'Ship', 3)
    state = withCampaignState(
      { ...state, lores: { ...state.lores, yellow: [PLANET_HAMMER] }, current: 'yellow' },
      { hammer: { token: HOME, broken: [] } as never },
    )
    let r = advance(state, { type: 'action/take', faction: 'yellow', action: 'Battle', then: STOP }, registry)
    r = answered(r, (a) => a['alt'] === 'break')
    for (let i = 0; i < 20 && !stopped(r) && !labels(r).includes('Leave the Ideals'); i++) r = answered(r, (a) => a.type !== 'battle/target')
    expect(askedOf(r)).toBe('yellow')
    expect(prompt(r)).toContain('for the first of 2 cities')
    const second = chose(r, 'Remove the Ideal of Zeal from Tycoon')
    expect(prompt(second)).not.toContain('first of')
    expect(stopped(chose(second, 'Leave the Ideals'))).toBe(true)
  })
})

describe("the Believer's Act II Resolution card", () => {
  const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
  const holding = (state: GameState, who: FactionId, card: string): GameState => {
    const { courtCards } = state
    const pile = CourtPile.secured(who)
    return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, pile) : place(courtCards, [card], pile) }
  }
  const resolved = (left: number, holder: FactionId = 'red', rulesVersion?: number): GameState => {
    const state = holding(table({ ideals: { Tycoon: 'Zeal' } }, 2, rulesVersion), holder, THE_YOUNG_LIGHT)
    return resolveFate(withCampaignState(state, { objectives: { red: left } }), 'red')
  }

  it('completed: The Prophet takes The Young Light\'s place, and the law and the edict stay', () => {
    const state = resolved(0)
    expect(securedCards(state, 'red')).toEqual([THE_PROPHET])
    expect(courtCard(THE_PROPHET)).toMatchObject({ name: 'The Prophet', suit: 'Psionic', keys: 0 })
    expect([THE_YOUNG_LIGHT, 'f08-26'].map((c) => at(state, c))).toEqual([COURT_SCRAP, COURT_SCRAP])
    expect(campaignState(state).laws).toEqual([DOCTRINAL_FAITH])
    expect([SET_DOCTRINE, SET_LAY_DOCTRINE].map((e) => edictInForce(state, e))).toEqual([true, false])
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: true, applied: true })
  })

  it('completed with The Young Light in another hand: it stays there, and The Prophet is scrapped', () => {
    const state = resolved(0, 'blue')
    expect(securedCards(state, 'blue')).toEqual([THE_YOUNG_LIGHT])
    expect(at(state, THE_PROPHET)).toBe(COURT_SCRAP)
  })

  it('failed: Repressed Faith and Set Lay Doctrine take their places, and Secret Order joins the Court deck', () => {
    const state = resolved(4)
    expect(securedCards(state, 'red')).toEqual([THE_YOUNG_LIGHT])
    expect(at(state, THE_PROPHET)).toBe(COURT_SCRAP)
    expect(at(state, 'f08-26')).toBe(CourtPile.deck())
    expect(courtCard('f08-26').name).toBe('Secret Order')
    expect(campaignState(state).laws).toEqual([REPRESSED_FAITH])
    expect([SET_DOCTRINE, SET_LAY_DOCTRINE].map((e) => edictInForce(state, e))).toEqual([false, true])
    expect(ideals(state)).toEqual({ Tycoon: 'Zeal' })
  })

  it('is only said, and changes nothing, in a game begun before version 51', () => {
    const old = resolved(4, 'red', 50)
    expect([THE_PROPHET, 'f08-26'].map((c) => at(old, c))).toEqual([undefined, undefined])
    expect(campaignState(old).laws).toEqual([DOCTRINAL_FAITH])
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })
})
