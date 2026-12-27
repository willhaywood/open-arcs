/**
 * The Survivalist in Act III (docs/30 section 6.2, PR C5; `survivalist.ts`): its setup, a Bunker
 * built fresh and damaged with the agent it scraps and the one it captures, a Bunker hit once,
 * twice and four times, repaired, and broken with its planet, the Captive a Rival scraps, Vow of
 * Survival's three parts, the Blight Crises at a Bunker, Captive Release with each answer, and the
 * objective.
 */

import {
  BLIGHT_SOCIETY,
  CardLocation,
  CourtPile,
  GALACTIC_RIFLES,
  GREEN_VAULT,
  Location,
  PLANET_HAMMER,
  ResourceSlot,
  UNHANDLED,
  VOW_OF_SURVIVAL,
  advance,
  applyExternal,
  captiveTokens,
  connectedSystems,
  contentsOf,
  isResourceToken,
  move,
  moveAll,
  parseFigureId,
  parseResourceToken,
  planetResource,
  recordRulesVersion,
  register,
  replayGame,
  startGame,
  supplyOf,
  targetsAt,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BUILDING_BUNKERS,
  BUNKERS,
  BUNKERS_LAW,
  CAPTIVE_RELEASE,
  FATE,
  FATE_ACTS,
  ON_BREAKING_WORLDS,
  SURVIVALIST_OBJECTIVE,
  bunkerAt,
  bunkerPlanets,
  bunkersInSupply,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  isBuilt,
  keptSafeNow,
  objectiveOf,
  survivalist,
  withCampaignState,
} from '../src/index.js'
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
const offered = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

type Piece = 'Ship' | 'City' | 'Starport' | 'Blight' | 'Agent' | 'Bunker'
const pieces = (state: GameState, at: string, color: ColorId, piece: Piece): string[] =>
  !state.figures.contents.has(at)
    ? []
    : contentsOf(state.figures, at).filter((id) => {
        const f = parseFigureId(id)
        return f.color === color && f.piece === piece
      })

/**
 * Act III with red the Survivalist, before its setup: every piece and resource in supply, and
 * everyone an Outlaw.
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
  const state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act: 3,
    chapter: 1,
    declared: [],
    power: Object.fromEntries(seats.map((f) => [f, 0])),
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    // White is no kept fate with grand ambitions, whose Power would be beside what is tested.
    fates: { ...campaignState(state).fates, red: 'survivalist', white: 'naturalist' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

const setUp = (state: GameState): RuleResult => FATE_ACTS.survivalist[3]!.setUp(state, 'red', STOP)
const surviving = (players = 4): GameState => setUp(table(players)).state

/** `n` pieces of a color moved from its supply, damaged if asked. */
function sent(state: GameState, at: string, color: ColorId, piece: Piece, n = 1, damaged = false): GameState {
  const ids = pieces(state, Location.reserve(color), color, piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, at)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const put = (state: GameState, s: SystemId, color: ColorId, piece: Piece, n = 1, damaged = false): GameState =>
  sent(state, Location.system(s), color, piece, n, damaged)
const bunkered = (state: GameState, ...at: readonly SystemId[]): GameState => at.reduce((next, s) => put(next, s, 'red', 'Bunker'), state)
/** `n` of a player's agents in red's Captives. */
const captive = (state: GameState, who: FactionId, n = 1): GameState => sent(state, Location.captives('red'), who, 'Agent', n)

const agents = (state: GameState, at: string, who: FactionId): number => pieces(state, at, who, 'Agent').length
const captives = (state: GameState): string[] => contentsOf(state.figures, Location.captives('red')).map((id) => parseFigureId(id).color).sort()
const emptied = (state: GameState, who: FactionId): GameState =>
  sent(state, Location.trophies(who), who, 'Agent', agents(state, Location.reserve(who), who))

/** A resource among red's Captives, as Green Vault puts it there. */
function vaulted(state: GameState, r: Resource): GameState {
  const box = Location.captives('red')
  const resources = state.resources.contents.has(box) ? state.resources : register(state.resources, box)
  const lores = { ...state.lores, red: [...(state.lores['red'] ?? []), GREEN_VAULT] }
  return { ...state, lores, resources: move(resources, supplyOf(resources, r)[0]!, box) }
}

const declaring = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 })),
})
const score = (state: GameState): RuleResult => registry.get('campaign').perform(state, { type: 'ambition/score' })
const power = (before: GameState, after: GameState): Record<string, number> =>
  Object.fromEntries(before.factions.map((f) => [f, (after.power[f] ?? 0) - (before.power[f] ?? 0)]).filter(([, n]) => n !== 0))
const powered = (state: GameState, power: Partial<Record<FactionId, number>>): GameState => ({ ...state, power: { ...state.power, ...power } })

const take = (state: GameState, action: string, faction: FactionId = 'red'): RuleResult =>
  advance(state, { type: 'action/take', faction, action, then: STOP }, registry)

const PLANETS = table().board.systems.filter((s) => !s.endsWith('Gate'))
const [HOME, THERE, FAR] = PLANETS as [SystemId, SystemId, SystemId]
const GATE = connectedSystems(table().board, HOME).find((s) => s.endsWith('Gate'))!

describe('the Survivalist is built for Act III', () => {
  it('from rules version 39, with an objective, a lore card, an ability, a law and an edict to read', () => {
    expect(isBuilt('survivalist', 3)).toBe(true)
    expect(isBuilt('survivalist', 3, 38)).toBe(false)
    expect(isBuilt('survivalist', 2)).toBe(false)
    expect(FATE.survivalist).toMatchObject({
      objective: 'Keep the People Safe and Protect Against the Blight',
      cards: [VOW_OF_SURVIVAL],
      abilities: [{ id: BUILDING_BUNKERS, name: 'Building Bunkers' }],
      laws: [{ id: BUNKERS_LAW, name: 'Bunkers' }],
      edicts: [{ id: CAPTIVE_RELEASE, name: 'Captive Release' }],
    })
    expect(FATE_ACTS.survivalist[3]!.resolve).toBeUndefined()
  })
})

describe("the Survivalist's setup", () => {
  it('gives the lore and 9 Bunkers and adds the law and the edict, at any table', () => {
    expect(SURVIVALIST_OBJECTIVE).toEqual({ 2: 22, 3: 18, 4: 14 })
    for (const players of [2, 3, 4]) {
      const before = table(players)
      expect(survivalist(before)).toBeUndefined()
      const r = setUp(before)
      expect(r.continue).toEqual({ kind: 'then', action: STOP })
      const { state } = r
      expect(survivalist(state)).toBe('red')
      expect(state.lores['red']).toEqual([...(before.lores['red'] ?? []), VOW_OF_SURVIVAL])
      expect(bunkersInSupply(state, 'red')).toHaveLength(BUNKERS)
      expect(bunkerPlanets(state)).toEqual([])
      expect(campaignState(state).laws).toEqual([BUNKERS_LAW])
      expect(campaignState(state).edicts).toEqual([CAPTIVE_RELEASE])
      expect(objectiveOf(state, 'red')).toBe(SURVIVALIST_OBJECTIVE[players])
      expect(said(before, state)).toEqual([
        'red is the Survivalist: Keep the People Safe and Protect Against the Blight',
        'red gained Vow of Survival, and Building Bunkers with 9 Bunkers',
        'The Bunkers law is in force, and Captive Release joined the Edicts',
        `red's objective marker starts at ${SURVIVALIST_OBJECTIVE[players]}`,
      ])
    }
  })
})

const builds = (r: RuleResult): unknown[] => actions(r).filter((a) => a.type === 'campaign/bunker-build').map((a) => a['system'])
const at = (s: SystemId) => (a: Action): boolean => a.type === 'campaign/bunker-build' && a['system'] === s

describe('building a Bunker', () => {
  it('is offered by a Build at each planet with a Loyal piece and no Bunker, and at no gate', () => {
    const state = put(put(put(surviving(), HOME, 'red', 'Ship'), GATE, 'red', 'Ship'), THERE, 'red', 'City')
    expect(builds(take(state, 'Build'))).toEqual([HOME, THERE])
    // A Bunker is a Loyal piece itself, and fills no slot, and there is 1 at most.
    expect(builds(take(bunkered(state, THERE), 'Build'))).toEqual([HOME])
    // Nobody else builds one, and nobody does under the rules before.
    expect(builds(take(put(state, FAR, 'yellow', 'City'), 'Build', 'yellow'))).toEqual([])
  })

  it('is not offered with no Bunker, or no agent, in supply', () => {
    const state = put(surviving(), HOME, 'red', 'City')
    expect(builds(take(state, 'Build'))).toEqual([HOME])
    expect(builds(take(emptied(state, 'red'), 'Build'))).toEqual([])
    expect(builds(take(bunkered(state, ...PLANETS.slice(3, 3 + BUNKERS)), 'Build'))).toEqual([])
  })

  it('scraps an agent and captures one from the Rival they pick', () => {
    const state = put(surviving(), HOME, 'red', 'Ship')
    const r = answered(take(state, 'Build'), at(HOME))
    expect(state.damaged).not.toContain(bunkerAt(r.state, HOME))
    expect(bunkerAt(r.state, HOME)).toBeDefined()
    expect(r.state.damaged).toEqual([])
    expect([agents(r.state, Location.scrap(), 'red'), agents(r.state, Location.reserve('red'), 'red')]).toEqual([
      1,
      agents(state, Location.reserve('red'), 'red') - 1,
    ])
    expect([asked(r), labels(r)]).toEqual(['red', ["Capture yellow's agent", "Capture blue's agent", "Capture white's agent"]])
    const done = chose(r, "Capture blue's agent")
    expect(stopped(done)).toBe(true)
    expect(captives(done.state)).toEqual(['blue'])
    expect(said(state, done.state)).toEqual([
      `red built a Bunker in ${HOME}, and scrapped an agent from their supply`,
      "red captured an agent from blue's supply (Building Bunkers)",
    ])
  })

  it('takes from the one Rival with an agent, and is built with none to take', () => {
    const base = put(surviving(), HOME, 'red', 'Ship')
    const one = emptied(emptied(base, 'yellow'), 'white')
    const taken = answered(take(one, 'Build'), at(HOME))
    expect([stopped(taken), captives(taken.state)]).toEqual([true, ['blue']])
    const none = answered(take(emptied(one, 'blue'), 'Build'), at(HOME))
    expect([stopped(none), captives(none.state), bunkerPlanets(none.state)]).toEqual([true, [], [HOME]])
    expect(none.state.log).toContain('No rival of red had an agent in supply to capture')
  })

  it('arrives damaged where another controls the system', () => {
    const state = put(put(surviving(), HOME, 'red', 'City'), HOME, 'yellow', 'Ship')
    const r = answered(take(state, 'Build'), at(HOME))
    expect(r.state.damaged).toEqual([bunkerAt(r.state, HOME)])
    expect(r.state.log).toContain(`red built a Bunker in ${HOME}, damaged, as another controls the system, and scrapped an agent from their supply`)
  })
})

describe('a Bunker in battle', () => {
  /**
   * Yellow's battle with red at HOME, rolled to show these faces: S1 is a hit, R3 a building hit.
   */
  function rolled(state: GameState, ...faces: readonly ('S1' | 'R3')[]): RuleResult {
    const rolls = faces.map((f) => ({ die: f[0] === 'S' ? 'Skirmish' : 'Raid', face: Number(f[1]) }))
    const pool = { skirmish: rolls.filter((r) => r.die === 'Skirmish').length, assault: 0, raid: rolls.filter((r) => r.die === 'Raid').length }
    const battle = { type: 'battle/reroll', faction: 'yellow', system: HOME, enemy: 'red', pool, rolls, indices: [], then: STOP, used: [] }
    return advance({ ...state, current: 'yellow' }, battle, registry)
  }
  const hits = (r: RuleResult): unknown[] => actions(r).filter((a) => a.type === 'battle/hit').map((a) => a['label'])
  const hit = (r: RuleResult): RuleResult => answered(r, (a) => a.type === 'battle/hit')
  /** A Bunker alone at HOME with yellow's ships beside it. */
  const field = (state = surviving()): GameState => put(bunkered(state, HOME), HOME, 'yellow', 'Ship', 4)

  it('makes the Survivalist a target where it stands alone, and is no building to raid', () => {
    expect(targetsAt(field(), HOME, 'yellow')).toContain('red')
    const raids = (state: GameState): number => {
      const r = advance(state, { type: 'battle/target', faction: 'yellow', system: HOME, enemy: 'red', then: STOP }, registry)
      return Math.max(...actions(r).filter((a) => a.type === 'battle/roll').map((a) => Number(a['raid'])))
    }
    expect(raids(put(field(), FAR, 'red', 'City'))).toBe(0)
    // Nor does it shield a player with no building on the map, who is open to raids anywhere (p16).
    expect(raids(field())).toBe(4)
  })

  it('is left alone by 1 hit, damaged by 2 and destroyed by 4', () => {
    const state = field()
    const bunker = bunkerAt(state, HOME)!
    const one = rolled(state, 'S1')
    expect([hits(one), offered(one)]).toEqual([[], ['battle/finish']])
    const two = rolled(state, 'S1', 'S1')
    expect(hits(two)).toEqual(['Damage red Bunker'])
    const hurt = hit(two)
    expect([hurt.state.damaged, hits(hurt)]).toEqual([[bunker], []])
    // A third is lost, and a fourth goes with it.
    expect(hits(hit(rolled(state, 'S1', 'S1', 'S1')))).toEqual([])
    const four = hit(rolled(state, 'S1', 'S1', 'S1', 'S1'))
    expect(hits(four)).toEqual(['Destroy red Bunker'])
    const gone = hit(four)
    expect(contentsOf(gone.state.figures, Location.trophies('yellow'))).toContain(bunker)
    expect(bunkerPlanets(gone.state)).toEqual([])
    // With no Captive there is none to scrap.
    const done = answered(gone, (a) => a.type === 'battle/finish')
    expect(stopped(done)).toBe(true)
    expect(done.state.log).toContain('yellow destroyed a Bunker, and there was no Captive to scrap')
  })

  it('is hit as a building, after the ships and beside the city', () => {
    const state = put(put(field(), HOME, 'red', 'Ship'), HOME, 'red', 'City')
    expect(hits(rolled(state, 'S1', 'S1'))).toEqual(['Damage red Ship'])
    expect(hits(rolled(state, 'R3', 'R3'))).toEqual(['Damage red City', 'Damage red Bunker'])
    expect(hits(rolled(state, 'R3'))).toEqual(['Damage red City'])
  })

  it('is repaired as any Loyal piece', () => {
    const state = put(surviving(), HOME, 'red', 'Bunker', 1, true)
    const r = take(state, 'Repair')
    expect(labels(r)).toContain(`Repair Bunker in ${HOME}`)
    expect(chose(r, `Repair Bunker in ${HOME}`).state.damaged).toEqual([])
  })

  /** A damaged Bunker destroyed by yellow, the hits not yet confirmed. */
  const destroyed = (state: GameState): RuleResult =>
    hit(rolled(put(put(state, HOME, 'red', 'Bunker', 1, true), HOME, 'yellow', 'Ship', 4), 'S1', 'S1'))
  const confirm = (r: RuleResult): RuleResult => answered(r, (a) => a.type === 'battle/finish')

  it('destroyed, costs a Captive that the Rival picks, once they confirm the damage', () => {
    const state = captive(captive(captive(surviving(), 'yellow', 2), 'blue'), 'white')
    const gone = destroyed(state)
    // Not yet: the hits may still be taken back.
    expect(agents(gone.state, Location.scrap(), 'yellow')).toBe(0)
    expect(campaignState(gone.state).bunkerBroken).toBe('yellow')
    const r = confirm(gone)
    expect(asked(r)).toBe('yellow')
    expect(labels(r)).toEqual(["Scrap yellow's agent (2 there)", "Scrap blue's agent", "Scrap white's agent"])
    const done = chose(r, "Scrap blue's agent")
    expect(stopped(done)).toBe(true)
    expect([captives(done.state), agents(done.state, Location.scrap(), 'blue')]).toEqual([['white', 'yellow', 'yellow'], 1])
    expect(done.state.log).toContain("yellow destroyed a Bunker, and scrapped blue's agent from red's Captives")
    expect(campaignState(done.state).bunkerBroken).toBeUndefined()
  })

  it('takes a Captive with no question where they are all alike, and a resource where there is one', () => {
    const alike = confirm(destroyed(captive(surviving(), 'white', 2)))
    expect([stopped(alike), captives(alike.state)]).toEqual([true, ['white']])
    const r = confirm(destroyed(vaulted(captive(surviving(), 'white'), 'Fuel')))
    expect(labels(r)).toEqual(["Scrap white's agent", 'Scrap Fuel'])
    const burnt = chose(r, 'Scrap Fuel')
    expect([captives(burnt.state), captiveTokens(burnt.state.resources, 'red')]).toEqual([['white'], []])
    // Out of the game, and not back in the supply.
    expect(supplyOf(burnt.state.resources, 'Fuel')).toHaveLength(supplyOf(r.state.resources, 'Fuel').length)
  })

  it('damaged, costs nothing', () => {
    const r = confirm(hit(rolled(field(captive(surviving(), 'white')), 'S1', 'S1')))
    expect([stopped(r), captives(r.state)]).toEqual([true, ['white']])
  })

  it('is hit by Galactic Rifles too', () => {
    let state = put(captive(surviving(), 'white'), HOME, 'red', 'Bunker', 1, true)
    state = put({ ...state, lores: { ...state.lores, yellow: [GALACTIC_RIFLES] }, current: 'yellow' }, GATE, 'yellow', 'Ship', 6)
    for (let seed = 1; seed < 60; seed++) {
      let r = advance({ ...state, rng: { ...state.rng, seed } as never }, { type: 'rifles/from', faction: 'yellow', then: STOP }, registry)
      for (let i = 0; i < 20 && !stopped(r); i++) r = answered(r, (a) => a['at'] === HOME || !('at' in a) || a.type !== 'rifles/roll')
      if (bunkerPlanets(r.state).length > 0) continue
      expect([captives(r.state), agents(r.state, Location.scrap(), 'white')]).toEqual([[], 1])
      return
    }
    throw new Error('no volley destroyed the Bunker')
  })
})

describe('Vow of Survival', () => {
  it('closes Tyrant to its holder alone', () => {
    /** What `who` may declare as they lead with a 7, whose suits are every ambition's. */
    const leading = (state: GameState, who: FactionId): unknown[] => {
      let cards = moveAll(state.cards, [...contentsOf(state.cards, CardLocation.hand(who))], CardLocation.deck())
      cards = move(cards, 'Aggression-7', CardLocation.hand(who))
      const initiativeOrder = [who, ...state.factions.filter((f) => f !== who)]
      const ready: GameState = { ...state, cards, initiativeOrder, current: who, lead: undefined, roundPlays: [], seized: undefined }
      return actions(advance(ready, { type: 'turn/lead', faction: who, card: 'Aggression-7' }, registry)).flatMap((a) => a['ambition'] ?? [])
    }
    const all = surviving().ambitions
    expect(leading(surviving(), 'yellow')).toEqual(all)
    expect(leading(surviving(), 'red')).toEqual(all.filter((a) => a !== 'Tyrant'))
  })

  it('pays first place as second, with no city bonus, and the next player second place as ever', () => {
    let state = declaring(captive(sent(surviving(), Location.captives('yellow'), 'white', 'Agent'), 'blue', 2), 'Tyrant')
    // Every city built, which pays a win the most.
    state = put(state, HOME, 'red', 'City', pieces(state, Location.reserve('red'), 'red', 'City').length)
    const after = score(state).state
    expect(power(state, after)).toEqual({ red: 3, yellow: 3 })
    expect(after.log).toContain('red won Tyrant but takes only 3 power, as second place does')
    const without = { ...state, lores: {} }
    expect(power(without, score(without).state)['red']).toBeGreaterThan(5)
  })

  /** Red's 2 of yellow's agents and 1 of blue's, with Tyrant declared and this many Bunkers. */
  const keeping = (bunkers: number): GameState => declaring(bunkered(captive(captive(surviving(), 'yellow', 2), 'blue'), ...PLANETS.slice(0, bunkers)), 'Tyrant')

  it('keeps a Captive for each Bunker, picked before the scoring where there is a choice', () => {
    const state = keeping(2)
    const first = score(state)
    expect([asked(first), labels(first)]).toEqual(['red', ["Keep yellow's agent (2 there)", "Keep blue's agent"]])
    expect(first.state.power).toEqual(state.power)
    const second = chose(first, "Keep blue's agent")
    // What is left is all yellow's, so there is no choice.
    expect([captives(second.state), agents(second.state, Location.reserve('blue'), 'blue')]).toEqual([
      ['blue', 'yellow'],
      agents(state, Location.reserve('blue'), 'blue'),
    ])
    expect(second.state.log).toContain('red will keep blue\'s agent in their Captives (Vow of Survival)')
    expect(second.state.log).toContain('Chapter cleanup: all captives returned, except 2 captives red kept')
    expect(campaignState(second.state).captivesKept).toBeUndefined()
  })

  it('asks for each one while a choice is left', () => {
    const state = declaring(bunkered(captive(captive(captive(surviving(), 'yellow'), 'blue'), 'white'), HOME, THERE), 'Tyrant')
    const next = chose(score(state), "Keep yellow's agent")
    expect([asked(next), labels(next)]).toEqual(['red', ["Keep blue's agent", "Keep white's agent"]])
    expect(captives(chose(next, "Keep white's agent").state)).toEqual(['white', 'yellow'])
  })

  it('counts a damaged Bunker, keeps all with as many Bunkers, and none with none', () => {
    const base = keeping(0)
    const worn = score(put(base, HOME, 'red', 'Bunker', 1, true))
    expect(asked(worn)).toBe('red')
    expect(captives(chose(worn, "Keep yellow's agent (2 there)").state)).toEqual(['yellow'])
    expect(captives(score(keeping(3)).state)).toEqual(['blue', 'yellow', 'yellow'])
    const none = score(base)
    expect(captives(none.state)).toEqual([])
    expect(none.state.log).toContain('Chapter cleanup: all captives returned')
  })

  it('asks nothing with Tyrant not declared, and nobody else keeps any', () => {
    const state = { ...keeping(2), declared: [] }
    expect(captives(score(state).state)).toEqual(['blue', 'yellow', 'yellow'])
    const theirs = declaring(bunkered(sent(surviving(), Location.captives('blue'), 'yellow', 'Agent', 2), HOME, THERE), 'Tyrant')
    expect(contentsOf(score(theirs).state.figures, Location.captives('blue'))).toEqual([])
  })

  it('may keep a resource Green Vault put with them', () => {
    const state = declaring(bunkered(vaulted(captive(surviving(), 'yellow'), 'Fuel'), HOME), 'Tyrant')
    const r = score(state)
    expect(labels(r)).toEqual(["Keep yellow's agent", 'Keep Fuel'])
    const kept = chose(r, 'Keep Fuel').state
    expect([captives(kept), captiveTokens(kept.resources, 'red')]).toEqual([[], captiveTokens(state.resources, 'red')])
  })
})

describe('Captive Release', () => {
  const release = (state: GameState): RuleResult => advance(state, { type: 'campaign/captive-release', then: STOP }, registry)
  /**
   * Yellow and white each with 3 Power, agents among red's Captives and control of a Bunker's
   * system.
   */
  function held(): GameState {
    let state = bunkered(captive(captive(captive(surviving(), 'yellow', 2), 'white'), 'blue'), HOME, THERE, FAR)
    state = put(put(state, HOME, 'yellow', 'Ship'), THERE, 'white', 'Ship')
    return { ...powered(state, { yellow: 3, white: 3, red: 2, blue: 3 }), initiativeOrder: ['white', 'red', 'yellow', 'blue'] }
  }

  it('asks each player who may name a Bunker, in turn order, and returns every agent of theirs', () => {
    const state = held()
    const r = release(state)
    expect([asked(r), labels(r)]).toEqual(['white', [`Name the Bunker at ${THERE} (${planetResource(state, THERE)!})`, 'Name none']])
    const named = answered(r, (a) => a.type === 'campaign/release-name')
    expect([asked(named), labels(named)]).toEqual(['red', ["Return white's 1 agent", `Provoke ${planetResource(state, THERE)!} Outrage`]])
    const next = answered(named, (a) => a.type === 'campaign/release-return')
    expect(captives(next.state)).toEqual(['blue', 'yellow', 'yellow'])
    expect(next.state.log).toContain("red returned white's 1 agent (Captive Release)")
    // Blue has the Power and an agent there, and controls no Bunker.
    expect(asked(next)).toBe('yellow')
    const all = answered(answered(next, (a) => a.type === 'campaign/release-name'), (a) => a.type === 'campaign/release-return')
    expect([stopped(all), captives(all.state)]).toEqual([true, ['blue']])
    expect(agents(all.state, Location.reserve('yellow'), 'yellow')).toBe(agents(state, Location.reserve('yellow'), 'yellow') + 2)
  })

  it("Provokes Outrage of the named Bunker's planet instead, and keeps the agents", () => {
    const r = answered(answered(release(held()), (a) => a.type === 'campaign/release-name'), (a) => a.type === 'campaign/release-outrage')
    expect(captives(r.state)).toEqual(['blue', 'white', 'yellow', 'yellow'])
    expect(r.state.outraged['red']).toContain(planetResource(r.state, THERE))
    expect(r.state.log).toContain("red kept white's agents (Captive Release)")
  })

  it('may be passed, by each in turn', () => {
    const r = chose(chose(release(held()), 'Name none'), 'Name none')
    expect([stopped(r), captives(r.state)]).toEqual([true, ['blue', 'white', 'yellow', 'yellow']])
    expect(r.state.log).toContain('white named no Bunker (Captive Release)')
  })

  it('asks nobody level with the Survivalist, with no agent there, or controlling no Bunker', () => {
    const state = held()
    const level = release(powered(state, { red: 3 }))
    expect(stopped(level)).toBe(true)
    expect(level.state.log).toContain('Captive Release: nobody may ask red for their agents')
    const mine = put(put(state, HOME, 'red', 'Ship', 2), THERE, 'red', 'Ship', 2)
    expect(stopped(release(mine))).toBe(true)
    const freed = { ...state, figures: contentsOf(state.figures, Location.captives('red')).reduce((f, id) => move(f, id, Location.reserve(parseFigureId(id).color)), state.figures) }
    expect(stopped(release(freed))).toBe(true)
  })

  it('is resolved with the Edicts, after the Rebuke and before Set Doctrine', () => {
    const r = advance(held(), { type: 'campaign/captive-release', then: STOP }, registry)
    expect(offered(r)).toContain('campaign/release-pass')
    const edicts = registry.get('campaign').perform(held(), { type: 'campaign/edicts', then: STOP })
    const steps: string[] = []
    for (let a = edicts.continue.kind === 'then' ? edicts.continue.action : undefined; a !== undefined; a = a['then'] as Action | undefined) steps.push(a.type)
    expect(steps).toEqual(['campaign/imperial-reach', 'campaign/captive-release', 'test/stop'])
  })
})

describe('a Blight Crisis at a Bunker', () => {
  /** The Crises, on dice red has rolled, each step taken. */
  function crises(state: GameState): GameState {
    const rolled = withCampaignState(state, { lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 6, symbol: 'Hex' } })
    let r = advance(rolled, { type: 'campaign/crises', then: STOP }, registry)
    for (let i = 0; i < 40 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    return r.state
  }

  it('advances 1 for each planet with both, ships there or not', () => {
    let state = bunkered(surviving(), HOME, THERE, FAR)
    state = put(put(state, HOME, 'blights', 'Blight'), HOME, 'red', 'Ship', 3)
    state = put(put(state, THERE, 'blights', 'Blight', 1, true), PLANETS[4]!, 'blights', 'Blight')
    const after = crises(state)
    expect(objectiveOf(after, 'red')).toBe(12)
    for (const s of [HOME, THERE]) {
      expect(after.log.filter((l) => l.includes(`a Blight Crisis at ${s}, a planet with a Bunker`))).toHaveLength(1)
    }
    expect(after.log.some((l) => l.includes(`a Blight Crisis at ${FAR}`))).toBe(false)
    // The Bunker is no ship, and is not hit.
    expect(after.damaged).not.toContain(bunkerAt(after, HOME))
  })

  it('counts none that is prevented', () => {
    let state = put(put(bunkered(surviving(), HOME), HOME, 'blights', 'Blight'), HOME, 'yellow', 'Ship', 3)
    state = { ...state, lores: { ...state.lores, yellow: [BLIGHT_SOCIETY] } }
    const psionic = supplyOf(state.resources, 'Psionic')[0]!
    state = { ...state, resources: move(state.resources, psionic, ResourceSlot.citySlot('yellow', 0)) }
    // The first answer spends the Psionic.
    expect(objectiveOf(crises(state), 'red')).toBe(14)
  })
})

describe("the Survivalist's objective", () => {
  /** Red with 2 Captives and first in Tyrant, and this many Bunkers. */
  const start = (bunkers: number): GameState => bunkered(captive(surviving(), 'yellow', 2), ...PLANETS.slice(0, bunkers))

  it('counts the lower of Captives and Bunkers for each ambition won, before any is returned', () => {
    const three = declaring(start(3), 'Tyrant')
    expect(keptSafeNow(three, 'red')).toEqual({ by: 2, why: 'winning 1 ambition with 2 Captives and 3 Bunkers on the map' })
    expect(objectiveOf(score(three).state, 'red')).toBe(12)
    const one = declaring(start(1), 'Tyrant')
    expect(keptSafeNow(one, 'red')).toMatchObject({ by: 1 })
    expect(objectiveOf(score(one).state, 'red')).toBe(13)
    // Two ambitions won count twice. Blue's ship as a Trophy wins Warlord.
    const both = declaring(sent(start(3), Location.trophies('red'), 'blue', 'Ship'), 'Tyrant', 'Warlord')
    expect(keptSafeNow(both, 'red')).toEqual({ by: 4, why: 'winning 2 ambitions with 2 Captives and 3 Bunkers on the map' })
    expect(objectiveOf(score(both).state, 'red')).toBe(10)
  })

  it('counts nothing with no ambition won, no Bunker or no Captive, or under the rules before', () => {
    expect(keptSafeNow(start(3), 'red')).toBeUndefined()
    expect(keptSafeNow(declaring(start(0), 'Tyrant'), 'red')).toBeUndefined()
    const tied = declaring(sent(start(3), Location.captives('blue'), 'white', 'Agent', 2), 'Tyrant')
    expect(keptSafeNow(tied, 'red')).toBeUndefined()
    expect(objectiveOf(score(tied).state, 'red')).toBe(14)
    const old = declaring({ ...start(3), rulesVersion: 38 }, 'Tyrant')
    expect(objectiveOf(score(old).state, 'red')).toBe(14)
  })

  it("counts a win by their own count as a Member of the Commonwealth, for the Members' Power", () => {
    const state = declaring(sent(start(3), Location.captives('blue'), 'white', 'Agent'), 'Tyrant')
    const joined = withCampaignState(state, {
      fates: { ...campaignState(state).fates, blue: 'founder' },
      objectives: { ...campaignState(state).objectives, blue: 10 },
      commonwealth: { members: ['red', 'blue'], marker: 'Tyrant' },
    })
    const after = score(joined).state
    expect(power(joined, after)).toEqual({ red: 4, blue: 4 })
    expect(objectiveOf(after, 'red')).toBe(12)
  })
})

describe('a Bunker and Breaking Worlds', () => {
  it('goes to the card with its planet, and scraps no Captive', () => {
    let state = put(put(captive(surviving(), 'yellow'), HOME, 'red', 'Bunker'), HOME, 'blue', 'Ship', 3)
    state = withCampaignState({ ...state, lores: { ...state.lores, blue: [PLANET_HAMMER] }, current: 'blue' }, { hammer: { token: HOME, broken: [] } as never })
    const bunker = bunkerAt(state, HOME)!
    let r = take(state, 'Battle', 'blue')
    r = answered(r, (a) => a['alt'] === 'break')
    for (let i = 0; i < 20 && !stopped(r); i++) r = answered(r, (a) => a.type !== 'battle/target')
    expect(contentsOf(r.state.figures, ON_BREAKING_WORLDS)).toContain(bunker)
    expect(captives(r.state)).toEqual(['yellow'])
    // One may be built there afterward, as a Broken World is a planet still.
    const back = put(r.state, HOME, 'red', 'Ship')
    expect(builds(take({ ...back, current: 'red' }, 'Build'))).toContain(HOME)
  })
})

describe('whole games with a Survivalist', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** One who answers at random, takes the Survivalist when they can, and calls no Summit. */
  function player(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = ask.actions.find((a) => a.type === 'campaign/summit-call')
    if (call !== undefined) return ask.actions.find((a) => a.type === 'action/skip') ?? call
    const pick = ask.actions.find((a) => (a.type === 'campaign/choose-fate' && a['fate'] === 'survivalist') || a.type === 'campaign/bunker-build')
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

  it.each([2, 3, 4])('%i players play Act III to the end of the campaign, and every save replays', (players) => {
    const seen = { survivalists: 0, built: 0, captured: 0, advanced: 0 }
    const seats = SEATS.slice(0, players)
    for (let seed = 1; seed <= 12; seed++) {
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      let begun = false
      for (let i = 0; i < 60000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        if (atActThree(r)) begun = true
        r = applyExternal(r, player(r.continue, random), registry)
      }
      expect(begun, `seed ${seed}`).toBe(true)
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(r.state.act, `seed ${seed}`).toBe(3)
      if (Object.values(campaignState(r.state).fates).includes('survivalist')) seen.survivalists += 1
      for (const line of r.state.log) {
        if (/ built a Bunker in /.test(line)) seen.built += 1
        if (/ captured an agent from .* \(Building Bunkers\)$/.test(line)) seen.captured += 1
        if (/ advanced their objective \d+ for .*Bunker/.test(line)) seen.advanced += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0)
  }, 180000)
})
