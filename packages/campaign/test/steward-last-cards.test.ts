/**
 * What the Steward's Act II Resolution card carries into Act III, PR L14 of docs/30: Navy Reprisal
 * (`navy-reprisal.ts`) and Council Insiders (`council-insiders.ts`), the two cards the game did not
 * have, and the card's two sides.
 */

import {
  COUNCIL_INSIDERS,
  CourtPile,
  Location,
  NAVY_REPRISAL,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  recordRulesVersion,
  register,
  rulesOf,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CEASEFIRES,
  EMPATHY_FOR_ALL,
  FATE_ACTS,
  IMPERIAL_QUORUM,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  peaceful,
  withCampaignState,
} from '../src/index.js'
import { BoardSlot, gainFlagship } from '../src/flagship.js'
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
const labels = (r: RuleResult): string[] => actions(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
/** The first answer each time, until the test's stop. */
function finished(r: RuleResult): RuleResult {
  let next = r
  for (let i = 0; i < 60 && !stopped(next); i++) next = applyExternal(next, actions(next)[0]!, registry)
  if (!stopped(next)) throw new Error('it never stopped')
  return next
}

/** Every figure off the map, the Guild cards out of hands, and the resources in the supply. */
function cleared(state: GameState): GameState {
  let { figures, resources, courtCards } = state
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...securedCards(state, f)]) courtCards = move(courtCards, id, CourtPile.discard())
  return { ...state, figures, resources, courtCards, damaged: [] }
}

/** Act III, with red First Regent, yellow the Steward and a Regent, and blue and white Outlaws. */
function table(campaign: object = {}): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'steward' }) })
  let r: RuleResult = startGame(recordRulesVersion(options), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  const state: GameState = {
    ...cleared(r.state),
    act: 3,
    chapter: 2,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(SEATS.map((f) => [f, 0])),
    initiativeOrder: SEATS,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { red: 'overlord', yellow: 'steward', blue: 'guardian', white: 'judge' },
    objectives: {},
    regents: ['red', 'yellow'],
    firstRegent: 'red',
    policy: 'peace',
    council: 'in session',
    laws: [],
    edicts: [IMPERIAL_QUORUM],
    lastEvent: { chapter: 2, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol: 'Arrow' },
    ...campaign,
  })
}

function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
const shipsAt = (state: GameState, s: SystemId, color: ColorId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color && parseFigureId(id).piece === 'Ship')
/** How many of a color's ships in a system are fresh, and how many damaged. */
const fleet = (state: GameState, s: SystemId, color: ColorId): [number, number] => {
  const here = shipsAt(state, s, color)
  const hurt = here.filter((id) => state.damaged.includes(id)).length
  return [here.length - hurt, hurt]
}
const damage = (state: GameState, s: SystemId, color: ColorId, n = 1): GameState => ({
  ...state,
  damaged: [...state.damaged, ...shipsAt(state, s, color).filter((id) => !state.damaged.includes(id)).slice(0, n)],
})
function having(state: GameState, f: FactionId, r: Resource): GameState {
  const slot = [0, 1].map((i) => ResourceSlot.citySlot(f, i)).find((s) => contentsOf(state.resources, s).length === 0)!
  return { ...state, resources: move(state.resources, supplyOf(state.resources, r)[0]!, slot) }
}
const count = (state: GameState, f: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, f), r)

const base = table()
const systemsIn = (cluster: number): SystemId[] => base.board.systems.filter((s) => systemInfo(s).cluster === cluster)
const gateOf = (cluster: number): SystemId => systemsIn(cluster).find((s) => systemInfo(s).isGate)!
const planetsOf = (cluster: number): SystemId[] => systemsIn(cluster).filter((s) => !systemInfo(s).isGate)

/** `card` in a Court slot, in place of what is there. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}
const agentOn = (state: GameState, f: FactionId, slot: number): GameState => {
  const agent = contentsOf(state.figures, Location.reserve(f)).find((id) => parseFigureId(id).piece === 'Agent')!
  return { ...state, figures: move(state.figures, agent, Location.court(slot)) }
}
const secure = (state: GameState, f: FactionId, slot: number): RuleResult =>
  run(agentOn({ ...state, current: f }, f, slot), { type: 'action/secure', faction: f, slot, then: STOP })

describe('Navy Reprisal, the Crisis', () => {
  const crisis = (state: GameState): RuleResult => finished(run(row(state, 1, NAVY_REPRISAL), { type: 'campaign/court-crises', slots: [1], then: STOP }))
  const HERE = gateOf(2)

  it("has each Imperial ship hit 1 ship of each Outlaw with it, damaged or not, and is buried", () => {
    const state = damage(put(put(put(put(table(), 'empire', 'Ship', HERE, 2), 'blue', 'Ship', HERE, 3), 'white', 'Ship', HERE), 'yellow', 'Ship', HERE), HERE, 'empire')
    const r = crisis(state)
    // Two ships of the Empire's, one damaged: two hits for each Outlaw, fresh ships first.
    expect([fleet(r.state, HERE, 'blue'), fleet(r.state, HERE, 'white'), fleet(r.state, HERE, 'yellow')]).toEqual([[1, 2], [0, 0], [1, 0]])
    expect(fleet(r.state, HERE, 'empire')).toEqual([1, 1])
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).includes(NAVY_REPRISAL)).toBe(true)
    expect(said(state, r.state)).toEqual(
      expect.arrayContaining([
        `Navy Reprisal: in ${HERE}, 2 Imperial ships damaged 2 blue ships`,
        `Navy Reprisal: in ${HERE}, 2 Imperial ships destroyed 1 white ship`,
      ]),
    )
    // What it destroys goes home, and is nobody's Trophy.
    expect(SEATS.flatMap((f) => contentsOf(r.state.figures, Location.trophies(f)))).toEqual([])
  })

  it('is over the whole map, and leaves an Outlaw with no Imperial ship alone', () => {
    const [a, b, c] = [gateOf(1), gateOf(4), gateOf(5)]
    let state = table()
    for (const s of [a, b]) state = put(put(state, 'empire', 'Ship', s), 'blue', 'Ship', s)
    const r = crisis(put(state, 'white', 'Ship', c))
    expect([fleet(r.state, a, 'blue'), fleet(r.state, b, 'blue'), fleet(r.state, c, 'white')]).toEqual([[0, 1], [0, 1], [1, 0]])
  })

  it('says so where nobody is hit', () => {
    const r = crisis(put(table(), 'empire', 'Ship', HERE))
    expect(r.state.log).toContain('Navy Reprisal: no Outlaw has a ship with an Imperial ship')
  })

  it("hits a Flagship's board after the fresh ships, and before the damaged", () => {
    const bare = put(table(), 'blue', 'Ship', HERE, 2)
    const ask = gainFlagship(bare, 'blue', { hull: 'City' }, STOP)
    const flying = applyExternal(ask, actions(ask).find((a) => a['system'] === HERE)!, registry).state
    const state = put(flying, 'empire', 'Ship', HERE, 3)
    const alongside = shipsAt(state, HERE, 'blue').filter((id) => parseFigureId(id).piece === 'Ship').length
    const r = crisis(state)
    expect(fleet(r.state, HERE, 'blue')).toEqual([0, alongside])
    const [hull] = contentsOf(r.state.figures, BoardSlot.upgrade('blue', 'hull'))
    expect(3 - alongside).toBe(1)
    expect(r.state.damaged).toContain(hull)
  })
})

describe('Navy Reprisal, secured', () => {
  const [A, B] = [gateOf(2), planetsOf(2)[0]!]
  /** An Outlaw and Imperial ships in cluster 2, and Imperial ships alone in cluster 4. */
  const map = (campaign: object = {}): GameState => {
    let state = put(put(put(table(campaign), 'empire', 'Ship', A, 2), 'empire', 'Ship', B), 'white', 'Ship', A)
    state = put(state, 'empire', 'Ship', gateOf(4))
    return row(state, 1, NAVY_REPRISAL)
  }

  it('asks an Outlaw which of the two, and then a cluster, with a way back', () => {
    const r = secure(map(), 'blue', 1)
    expect(prompt(r)).toBe('Navy Reprisal: choose what to do with it')
    expect(labels(r)).toEqual(['Resolve its Crisis in a cluster', 'Hit all the Imperial ships in a cluster', 'Do neither'])
    const crisis = chose(r, 'Resolve its Crisis in a cluster')
    expect(labels(crisis)).toEqual(['Resolve the Crisis in cluster 2', 'Back'])
    const hit = chose(chose(crisis, 'Back'), 'Hit all the Imperial ships in a cluster')
    expect(labels(hit)).toEqual(['Hit the Imperial ships in cluster 2', 'Hit the Imperial ships in cluster 4', 'Back'])
  })

  it('resolves the Crisis in one cluster alone, and is buried', () => {
    const state = put(map(), 'blue', 'Ship', gateOf(4))
    const r = finished(chose(chose(secure(state, 'blue', 1), 'Resolve its Crisis in a cluster'), 'Resolve the Crisis in cluster 2'))
    expect([fleet(r.state, A, 'white'), fleet(r.state, gateOf(4), 'blue')]).toEqual([[0, 0], [1, 0]])
    expect(contentsOf(r.state.figures, Location.trophies('blue'))).toEqual([])
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).includes(NAVY_REPRISAL)).toBe(true)
    expect(r.state.log).toContain("blue resolved Navy Reprisal's Crisis in cluster 2")
  })

  it('hits every Imperial ship in one, for Trophies of those already damaged', () => {
    const state = damage(map(), A, 'empire')
    const r = finished(chose(chose(secure(state, 'blue', 1), 'Hit all the Imperial ships in a cluster'), 'Hit the Imperial ships in cluster 2'))
    expect([fleet(r.state, A, 'empire'), fleet(r.state, B, 'empire'), fleet(r.state, gateOf(4), 'empire')]).toEqual([[0, 1], [0, 1], [1, 0]])
    expect(contentsOf(r.state.figures, Location.trophies('blue')).map((id) => parseFigureId(id).color)).toEqual(['empire'])
    expect(r.state.log).toContain(`Navy Reprisal: in ${A}, blue destroyed 1 and damaged 1 Imperial ships`)
  })

  it('has a Regent, whom the Truce keeps from the Imperial ships, go straight to the Crisis', () => {
    const r = secure(map(), 'yellow', 1)
    expect(labels(r)).toEqual(['Resolve the Crisis in cluster 2', 'Do neither'])
    const none = finished(chose(r, 'Do neither'))
    expect(fleet(none.state, A, 'white')).toEqual([1, 0])
    expect(contentsOf(none.state.courtCards, CourtPile.deck()).includes(NAVY_REPRISAL)).toBe(true)
  })

  it('asks nothing where nothing can be done, and is buried all the same', () => {
    const state = row(table(), 1, NAVY_REPRISAL)
    const r = secure(state, 'blue', 1)
    expect(stopped(r)).toBe(true)
    expect(r.state.log).toContain('Navy Reprisal: there is nothing for blue to do with it')
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).includes(NAVY_REPRISAL)).toBe(true)
  })

  it('pays for harm in a cluster at Peace once, and with no Weapon cannot do it there', () => {
    const calm = map({ laws: [CEASEFIRES], peaceful: [2] })
    const without = secure(calm, 'blue', 1)
    expect(labels(chose(without, 'Hit all the Imperial ships in a cluster'))).toEqual(['Hit the Imperial ships in cluster 4', 'Back'])
    const armed = secure(having(calm, 'blue', 'Weapon'), 'blue', 1)
    const cost = chose(chose(armed, 'Hit all the Imperial ships in a cluster'), 'Hit the Imperial ships in cluster 2')
    expect(labels(cost)).toEqual(['Spend 1 Weapon', 'Cancel'])
    const paid = finished(chose(cost, 'Spend 1 Weapon'))
    expect([count(paid.state, 'blue', 'Weapon'), peaceful(paid.state), fleet(paid.state, A, 'empire')]).toEqual([0, [], [0, 2]])
    // Given up, it asks again.
    expect(prompt(chose(cost, 'Cancel'))).toBe('Navy Reprisal: choose what to do with it')
    // Its Crisis there costs nothing: nobody does that harm.
    const crisis = finished(chose(chose(armed, 'Resolve its Crisis in a cluster'), 'Resolve the Crisis in cluster 2'))
    expect([count(crisis.state, 'blue', 'Weapon'), peaceful(crisis.state)]).toEqual([1, [2]])
  })

  it('provokes Outrage under Empathy for All, by the hits and not by the Crisis', () => {
    // Blue has a resource of the planet's type.
    const law = having(map({ laws: [EMPATHY_FOR_ALL] }), 'blue', planetResource(map(), B)!)
    const outrages = (r: RuleResult): number => (r.state.outraged['blue'] ?? []).length
    const hit = finished(chose(chose(secure(law, 'blue', 1), 'Hit all the Imperial ships in a cluster'), 'Hit the Imperial ships in cluster 2'))
    const crisis = finished(chose(chose(secure(law, 'blue', 1), 'Resolve its Crisis in a cluster'), 'Resolve the Crisis in cluster 2'))
    expect([outrages(hit) > 0, outrages(crisis)]).toEqual([true, 0])
  })
})

describe('Council Insiders', () => {
  const guild = (state: GameState, f: FactionId, card: string): GameState => {
    const { courtCards } = state
    const to = CourtPile.secured(f)
    return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, to) : place(courtCards, [card], to) }
  }
  const FLIP = 'Flip the Imperial Council to In Session'
  /** Blue with the card, and a Guild card in slot 1 to secure. */
  const insider = (council: 'in session' | 'decided', card = 'bc02'): GameState => row(guild(table({ council }), 'blue', COUNCIL_INSIDERS), 1, card)

  it('lets its holder flip a Decided Council, on securing a Guild card', () => {
    const r = secure(insider('decided'), 'blue', 1)
    expect([prompt(r), labels(r)]).toEqual(['Council Insiders: you may flip the Imperial Council to In Session', [FLIP, 'Leave it Decided']])
    const flipped = chose(r, FLIP)
    expect([campaignState(flipped.state).council, stopped(flipped)]).toEqual(['in session', true])
    expect(flipped.state.log).toContain('Council Insiders: blue flipped the Imperial Council to In Session')
    expect(campaignState(chose(r, 'Leave it Decided').state).council).toBe('decided')
  })

  it('and influence it, with an agent from the supply, where it is In Session', () => {
    const agents = (state: GameState): number => contentsOf(state.figures, Location.court(0)).filter((id) => parseFigureId(id).color === 'blue').length
    const r = secure(insider('in session'), 'blue', 1)
    expect(labels(r)).toEqual(['Influence the Imperial Council', 'Do not influence it'])
    const done = finished(chose(r, 'Influence the Imperial Council'))
    expect([agents(r.state), agents(done.state)]).toEqual([0, 1])
    expect(agents(chose(r, 'Do not influence it').state)).toBe(0)
  })

  it('asks nothing with no agent in the supply to influence it with', () => {
    const state = insider('in session')
    let figures = register(state.figures, 'test:agents')
    for (const id of [...contentsOf(figures, Location.reserve('blue'))]) if (parseFigureId(id).piece === 'Agent') figures = move(figures, id, 'test:agents')
    expect(stopped(run({ ...state, figures }, { type: 'campaign/insiders', faction: 'blue', then: STOP }))).toBe(true)
  })

  it('is not set off by securing itself, by a Vox card, or for a player without it', () => {
    const own = secure(row(table({ council: 'decided' }), 1, COUNCIL_INSIDERS), 'blue', 1)
    expect([stopped(own), securedCards(own.state, 'blue').includes(COUNCIL_INSIDERS)]).toEqual([true, true])
    expect(labels(secure(insider('decided'), 'red', 1))).not.toContain(FLIP)
    const vox = secure(insider('decided', NAVY_REPRISAL), 'blue', 1)
    expect(labels(finished(vox))).toEqual(['Stop'])
    expect(vox.state.log.some((l) => l.startsWith('Council Insiders'))).toBe(false)
  })
})

describe("the Steward's Act II Resolution card, applied", () => {
  const DONE = ['f01-15', 'f01-16', 'f01-17']
  const LOST = ['f01-18', 'f01-19', 'f01-20', 'f01-21']
  /** Act II with yellow the Steward set up and the marker as given. */
  const ended = (completed: boolean, rulesVersion?: number): { before: GameState; state: GameState } => {
    const set = FATE_ACTS.steward[2]!.setUp({ ...table({ edicts: undefined }), act: 2 }, 'yellow', STOP).state
    const marked = withCampaignState(set, { objectives: { yellow: completed ? 0 : 3 } })
    const before = rulesVersion === undefined ? marked : { ...marked, rulesVersion }
    return { before, state: resolveFate(before, 'yellow') }
  }
  const inDeck = (state: GameState, id: string): boolean => state.courtCards.at.has(id) && locationOf(state.courtCards, id) === CourtPile.deck()

  it('completed, adds Navy Reprisal, Council Insiders and Galactic Bards to the Court deck', () => {
    const { state } = ended(true)
    expect([DONE, LOST].map((cards) => cards.map((id) => inDeck(state, id)))).toEqual([[true, true, true], [false, false, false, false]])
    expect(campaignState(state).edicts).toEqual([IMPERIAL_QUORUM])
  })

  it('failed, adds 2 Imperial Defectors and 2 Lesser Regents, which play as those they print', () => {
    const { state } = ended(false)
    expect([DONE, LOST].map((cards) => cards.map((id) => inDeck(state, id)))).toEqual([[false, false, false], [true, true, true, true]])
    expect([...DONE, ...LOST].map((id) => rulesOf(id))).toEqual(['f01-15', 'f01-16', 'bc25', 'f07-10', 'f07-10', 'f01-10', 'f01-10'])
  })

  it('is only said, and changes nothing, in a game begun before version 58', () => {
    const { before, state } = ended(true, 57)
    expect(state.courtCards).toBe(before.courtCards)
  })
})
