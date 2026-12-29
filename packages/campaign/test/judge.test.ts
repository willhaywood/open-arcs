/**
 * The Judge in Act III (docs/30 section 6.8, PR C6; `judge.ts`, `chosen.ts`, `chosen-move.ts` and
 * the attack in `regent-battle.ts`): the setup, the objective's ties, The Arbiter's gifts, Judge
 * Sets Agenda, Vow of Fairness's raid, and what the holder of Judge's Chosen does with the Judge's
 * ships and Flagship.
 */

import {
  CourtPile,
  GREEN_VAULT,
  Location,
  ResourceSlot,
  SPRINTER_DRIVES,
  THE_ARBITER,
  UNHANDLED,
  VOW_OF_FAIRNESS,
  WELL_OF_EMPATHY,
  advance,
  applyExternal,
  battleTargetsAt,
  canBattle,
  connectedSystems,
  contentsOf,
  isResourceToken,
  move,
  openSlots,
  parseFigureId,
  parseResourceToken,
  recordRulesVersion,
  register,
  rules,
  slotsOf,
  startGame,
  supplyOf,
  system,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE,
  FATE_ACTS,
  JUDGES_CHOSEN,
  JUDGE_OBJECTIVE,
  JUDGE_SETS_AGENDA,
  agendaAmbitions,
  arbiter,
  balanced,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipSystem,
  gainFlagship,
  isBuilt,
  judgeFor,
  objectiveOf,
  slipstreamReady,
  tiedForFirst,
  withCampaignState,
} from '../src/index.js'
import type { StartingPieces } from '../src/index.js'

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
const step = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

type Piece = 'Ship' | 'City' | 'Starport' | 'Blight' | 'Agent' | 'Flagship'
const pieces = (state: GameState, at: string, color: ColorId, piece: Piece): string[] =>
  !state.figures.contents.has(at)
    ? []
    : contentsOf(state.figures, at).filter((id) => {
        const f = parseFigureId(id)
        return f.color === color && f.piece === piece
      })
const inSystem = (state: GameState, s: SystemId, color: ColorId, piece: Piece = 'Ship'): number =>
  pieces(state, Location.system(s), color, piece).length

/**
 * Act III with red the Judge, before its setup: every piece and resource in supply, and everyone an
 * Outlaw.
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
    lores: Object.fromEntries(seats.map((f) => [f, []])),
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'judge' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

const setUp = (state: GameState): RuleResult => FATE_ACTS.judge[3]!.setUp(state, 'red', STOP)
const judging = (players = 4): GameState => setUp(table(players)).state
/** The same, with yellow holding Judge's Chosen on their turn. */
const chosen = (state = judging()): GameState => ({ ...withCampaignState(state, { chosen: 'yellow' }), current: 'yellow' })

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

/** Resources from the supply into a player's open slots. */
function holding(state: GameState, who: FactionId, ...rs: readonly Resource[]): GameState {
  let { resources } = state
  for (const r of rs) resources = move(resources, supplyOf(resources, r)[0]!, openSlots(resources, slotsOf(state, who))[0]!)
  return { ...state, resources }
}
const held = (state: GameState, who: FactionId): string[] =>
  slotsOf(state, who)
    .flatMap((s) => contentsOf(state.resources, s))
    .map((t) => t.split('#')[0]!)
    .sort()

/** The Judge's or another's Flagship, with its board, in a system. */
function flagship(state: GameState, who: FactionId, s: SystemId, start: StartingPieces = {}): GameState {
  let r = gainFlagship(put(state, s, who, 'Ship'), who, start, STOP)
  if (r.continue.kind === 'ask') r = answered(r, (a) => a['system'] === s)
  let { figures } = r.state
  for (const id of pieces(r.state, Location.system(s), who, 'Ship')) figures = move(figures, id, Location.reserve(who))
  const next = { ...r.state, figures: move(figures, `${who}/Flagship/1`, Location.system(s)) }
  return { ...next, log: state.log }
}

const declaring = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 })),
})
const powerOf = (state: GameState, who: FactionId): number => state.power[who] ?? 0

const take = (state: GameState, action: string, faction: FactionId = 'yellow'): RuleResult =>
  step(state, { type: 'action/take', faction, action, then: STOP })

const PLANETS = table().board.systems.filter((s) => !s.endsWith('Gate'))
const HOME = PLANETS[0]!
const GATE = connectedSystems(table().board, HOME).find((s) => s.endsWith('Gate'))!
const NEXT_GATE = connectedSystems(table().board, GATE).find((s) => s.endsWith('Gate'))!

describe('the Judge is built for Act III', () => {
  it('from rules version 40, with an objective, two cards, a title and an edict to read', () => {
    expect(isBuilt('judge', 3)).toBe(true)
    expect(isBuilt('judge', 3, 39)).toBe(false)
    expect(isBuilt('judge', 2)).toBe(false)
    expect(FATE.judge).toMatchObject({
      objective: 'Balance the Reach',
      cards: [VOW_OF_FAIRNESS, THE_ARBITER],
      titles: [{ id: JUDGES_CHOSEN, name: "Judge's Chosen" }],
      edicts: [{ id: JUDGE_SETS_AGENDA, name: 'Judge Sets Agenda' }],
    })
    expect(FATE_ACTS.judge[3]!.resolve).toBeUndefined()
  })
})

describe("the Judge's setup", () => {
  it('gives the lore, The Arbiter and the edict, with nobody the Chosen yet, at any table', () => {
    expect(JUDGE_OBJECTIVE).toEqual({ 2: 6, 3: 6, 4: 6 })
    for (const players of [2, 3, 4]) {
      const before = table(players)
      const r = setUp(before)
      expect(r.continue).toEqual({ kind: 'then', action: STOP })
      const { state } = r
      expect(state.lores['red']).toEqual([VOW_OF_FAIRNESS])
      expect(contentsOf(state.courtCards, CourtPile.secured('red'))).toEqual([THE_ARBITER])
      expect(arbiter(state)).toBe('red')
      expect(campaignState(state).edicts).toEqual([JUDGE_SETS_AGENDA])
      expect(objectiveOf(state, 'red')).toBe(6)
      expect(campaignState(state).chosen).toBeUndefined()
      expect(state.factions.map((f) => judgeFor(state, f))).toEqual(state.factions.map(() => undefined))
      expect(said(before, state)).toEqual([
        'red is the Judge: Balance the Reach',
        "red gained Vow of Fairness, The Arbiter and Judge's Chosen",
        'Judge Sets Agenda joined the Edicts',
        "red's objective marker starts at 6",
      ])
    }
  })
})

describe('Balance the Reach', () => {
  it('counts each declared ambition players are level in first for, with more than nothing', () => {
    const none = declaring(judging(), 'Tycoon', 'Keeper')
    expect([tiedForFirst(none), balanced(none)]).toEqual([[], undefined])
    // Two level in first, and two level in second: The Arbiter is a Relic card, and red's count is
    // 1.
    const both = holding(holding(holding(none, 'yellow', 'Fuel', 'Relic'), 'blue', 'Material'), 'white', 'Relic', 'Relic')
    expect(tiedForFirst(both)).toEqual(['Tycoon'])
    // The Judge may be one of them, and an ambition nobody declared does not count.
    const level = holding(both, 'red', 'Relic')
    expect(balanced(level)).toEqual({ by: 2, why: 'players tied for first in Tycoon and Keeper' })
    expect(tiedForFirst(declaring(level, 'Keeper'))).toEqual(['Keeper'])
  })

  it('counts an ambition once however many markers are on it', () => {
    const state = holding(holding(declaring(judging(), 'Empath', 'Empath'), 'yellow', 'Psionic'), 'blue', 'Psionic')
    expect(tiedForFirst(state)).toEqual(['Empath'])
  })

  it("counts the resources on an ambition's box at two players as a player's", () => {
    const boxed = (state: GameState, r: Resource): GameState => ({
      ...state,
      resources: move(state.resources, supplyOf(state.resources, r)[0]!, ResourceSlot.ambitionBoxes()),
    })
    const state = boxed(declaring(judging(2), 'Empath'), 'Psionic')
    const boxes = contentsOf(state.resources, ResourceSlot.ambitionBoxes()).length
    expect([boxes, tiedForFirst(state)]).toEqual([1, []])
    expect(tiedForFirst(holding(state, 'yellow', 'Psionic'))).toEqual(['Empath'])
    // Two players level behind the box are not first.
    const behind = holding(holding(boxed(state, 'Psionic'), 'yellow', 'Psionic'), 'red', 'Psionic')
    expect(tiedForFirst(behind)).toEqual([])
  })

  it('moves the marker as the chapter is scored, by the counts the gifts leave', () => {
    const state = holding(declaring(judging(), 'Empath'), 'red', 'Psionic', 'Psionic')
    const r = step(state, { type: 'ambition/score' })
    expect(asked(r)).toBe('red')
    const board = chose(chose(r, 'Give yellow 1 Psionic'), 'Done giving')
    // What a Rival gained opens their board before the ambitions are scored, as any gain does.
    expect([asked(board), offered(board).at(-1)]).toEqual(['yellow', 'resources/arrange-done'])
    const after = answered(board, (a) => a.type === 'resources/arrange-done')
    expect(after.state.log).toContain('red gave yellow 1 Psionic (The Arbiter)')
    expect(objectiveOf(after.state, 'red')).toBe(5)
    // Kept, Red is first alone.
    expect(objectiveOf(chose(r, 'Done giving').state, 'red')).toBe(6)
  })
})

describe('The Arbiter', () => {
  const scoring = (state: GameState): RuleResult => step(declaring(state, 'Keeper'), { type: 'ambition/score' })
  const gifts = (r: RuleResult): unknown[] => labels(r).filter((l) => l !== 'Done giving')

  it('asks nothing of a holder with nothing to give, or in a game without the card', () => {
    expect(offered(scoring(judging()))).not.toContain('campaign/arbiter-give')
    const lost = holding(judging(), 'red', 'Relic')
    const gone = { ...lost, courtCards: move(lost.courtCards, THE_ARBITER, CourtPile.discard()) }
    expect(offered(scoring(gone))).not.toContain('campaign/arbiter-give')
  })

  it('gives a resource for each empty slot a Rival has, and no more', () => {
    const state = holding(judging(3), 'red', 'Relic', 'Fuel')
    const full = holding(state, 'yellow', ...slotsOf(state, 'yellow').map((): Resource => 'Psionic'))
    const r = scoring(full)
    expect([...gifts(r)].sort()).toEqual(['Give blue 1 Fuel', 'Give blue 1 Relic'])
    const slots = slotsOf(state, 'blue').length
    const one = holding(full, 'blue', ...Array.from({ length: slots - 1 }, (): Resource => 'Psionic'))
    const given = chose(scoring(one), 'Give blue 1 Fuel')
    // Blue's last slot is filled, so there is nothing left to give and the scoring goes on.
    expect(offered(given)).not.toContain('campaign/arbiter-give')
    expect(held(given.state, 'blue')).toContain('Fuel')
    expect(held(given.state, 'red')).toEqual(['Relic'])
  })

  it('gives any Trophy and any Captive, and one Loyal to its Rival goes to their supply', () => {
    let state = sent(judging(3), Location.trophies('red'), 'blue', 'Ship', 2)
    state = sent(state, Location.trophies('red'), 'blights', 'Blight')
    state = sent(state, Location.captives('red'), 'yellow', 'Agent')
    const r = scoring(state)
    expect(gifts(r).sort()).toEqual(
      [
        "Return the blue Ship Trophy to blue's supply",
        'Give yellow 1 blue Ship Trophy',
        'Give yellow 1 Blight Trophy',
        'Give blue 1 Blight Trophy',
        "Return the yellow Agent Captive to yellow's supply",
        'Give blue 1 yellow Agent Captive',
      ].sort(),
    )
    const ships = pieces(state, Location.reserve('blue'), 'blue', 'Ship').length
    const home = chose(r, "Return the blue Ship Trophy to blue's supply")
    expect(pieces(home.state, Location.reserve('blue'), 'blue', 'Ship')).toHaveLength(ships + 1)
    const taken = chose(chose(home, 'Give yellow 1 blue Ship Trophy'), 'Give blue 1 yellow Agent Captive')
    expect(pieces(taken.state, Location.trophies('yellow'), 'blue', 'Ship')).toHaveLength(1)
    expect(pieces(taken.state, Location.captives('blue'), 'yellow', 'Agent')).toHaveLength(1)
    expect(said(r.state, taken.state)).toEqual([
      "red returned a blue Ship Trophy to blue's supply (The Arbiter)",
      'red gave yellow 1 blue Ship Trophy (The Arbiter)',
      'red gave blue 1 yellow Agent Captive (The Arbiter)',
    ])
  })

  it('has room on a card that holds the resource: the Well of Empathy, and Green Vault', () => {
    const base = holding(judging(3), 'red', 'Psionic', 'Fuel')
    const full = holding(base, 'yellow', ...slotsOf(base, 'yellow').map((): Resource => 'Relic'))
    const lored = (id: string): GameState => {
      const boxes = full.factions.map((f) => Location.captives(f)).filter((box) => !full.resources.contents.has(box))
      const resources = boxes.reduce((t, box) => register(t, box), full.resources)
      return { ...full, resources, lores: { ...full.lores, yellow: [id] } }
    }
    const well = scoring(lored(WELL_OF_EMPATHY))
    expect(gifts(well)).toContain('Give yellow 1 Psionic')
    expect(gifts(well)).not.toContain('Give yellow 1 Fuel')
    const vault = withCampaignState(lored(GREEN_VAULT), { vault: { holder: 'yellow', kept: [] } })
    const r = scoring(vault)
    expect(gifts(r)).toContain('Give yellow 1 Fuel')
    expect(gifts(r)).not.toContain('Give yellow 1 Psionic')
    const asks = chose(chose(r, 'Give yellow 1 Fuel'), 'Done giving')
    expect([asked(asks), offered(asks)[0]]).toEqual(['yellow', 'campaign/vault'])
  })
})

describe('Judge Sets Agenda', () => {
  const MARKERS = [
    { high: 2, low: 0 },
    { high: 3, low: 2 },
    { high: 5, low: 3 },
  ]
  const agenda = (state: GameState): RuleResult => step(state, { type: 'campaign/judge-sets-agenda', then: STOP })
  const left = (n: number, players = 4): GameState => ({ ...judging(players), ambitionable: MARKERS.slice(3 - n) })

  it('is resolved with the Edicts, and declares any ambition with any marker left, for its second place', () => {
    const state = left(2)
    expect(agendaAmbitions(state)).toEqual(state.ambitions)
    const r = agenda(state)
    expect([asked(r), labels(r)]).toEqual(['red', [...state.ambitions.map((a) => `Declare ${a}`), 'Do not declare']])
    const which = chose(r, 'Declare Empath')
    expect(labels(which)).toEqual([
      'Declare Empath with the 5/3 marker, and lose 3 Power',
      'Declare Empath with the 3/2 marker, and lose 2 Power',
      'Another ambition',
    ])
    expect(labels(chose(which, 'Another ambition'))).toEqual(labels(r))
    const done = chose(which, 'Declare Empath with the 3/2 marker, and lose 2 Power')
    expect(done.state.declared.map((d) => [d.ambition, d.marker.high])).toEqual([['Empath', 3]])
    expect(done.state.ambitionable).toEqual([{ high: 5, low: 3 }])
    expect(powerOf(done.state, 'red')).toBe(-2)
    // Then the title: a Rival, whom there is no declining.
    expect([asked(done), labels(done)]).toEqual([
      'red',
      ["Give yellow Judge's Chosen", "Give blue Judge's Chosen", "Give white Judge's Chosen"],
    ])
    const given = chose(done, "Give blue Judge's Chosen")
    expect([stopped(given), campaignState(given.state).chosen]).toEqual([true, 'blue'])
    expect(said(state, given.state)).toEqual([
      'red declared Empath (3/2)',
      'red lost 2 Power (Judge Sets Agenda)',
      "blue has Judge's Chosen, and may act with red's ships",
    ])
  })

  it('says what the one marker left costs with the ambition, and asks for no marker', () => {
    const r = agenda(left(1))
    expect(labels(r)[0]).toBe('Declare Tycoon with the 5/3 marker, and lose 3 Power')
    const done = answered(r, (a) => a['ambition'] === 'Tycoon')
    expect(powerOf(done.state, 'red')).toBe(-3)
    expect(offered(done)).toContain('campaign/agenda-chosen')
  })

  it('gives the title all the same with nothing declared, or no marker left', () => {
    expect(offered(chose(agenda(left(2)), 'Do not declare'))).toContain('campaign/agenda-chosen')
    const none = agenda(left(0))
    expect(offered(none)).toContain('campaign/agenda-chosen')
    expect(none.state.log.at(-1)).toBe('red, the Judge, declared nothing: no ambition marker is left')
  })

  it('may name the same Rival again, and names the only one there is', () => {
    const again = agenda(withCampaignState(left(0), { chosen: 'yellow' }))
    expect(chose(again, "Give yellow Judge's Chosen").state.log.at(-1)).toBe("yellow keeps Judge's Chosen, and may act with red's ships")
    const two = agenda(left(0, 2))
    expect([stopped(two), campaignState(two.state).chosen]).toEqual([true, 'yellow'])
  })
})

describe('Vow of Fairness', () => {
  /**
   * Yellow's raid on `enemy` at HOME, rolled to show two keys each and nothing that harms (face 2).
   */
  function raid(state: GameState, enemy: FactionId = 'red', faction: FactionId = 'yellow'): RuleResult {
    const rolls = [{ die: 'Raid', face: 2 }, { die: 'Raid', face: 2 }]
    const battle = { type: 'battle/reroll', faction, system: HOME, enemy, pool: { skirmish: 0, assault: 0, raid: 2 }, rolls, indices: [], then: STOP, used: [] }
    let r = step({ ...state, current: faction }, battle)
    while (offered(r).includes('battle/hit')) r = answered(r, (a) => a.type === 'battle/hit')
    return offered(r).includes('battle/finish') ? answered(r, (a) => a.type === 'battle/finish') : r
  }
  const field = (): GameState => {
    let state = put(put(judging(), HOME, 'red', 'City'), HOME, 'yellow', 'Ship', 4)
    state = sent(state, Location.trophies('red'), 'blue', 'Ship', 2)
    state = sent(state, Location.trophies('red'), 'yellow', 'Ship')
    return sent(state, Location.captives('red'), 'white', 'Agent')
  }
  const spoils = (r: RuleResult): unknown[] => labels(r).filter((l) => /Trophy|Captive/.test(String(l)))

  it('lets a raid take the Judge\'s Trophies and Captives, a key each, and a thief their own piece home', () => {
    const r = raid(field())
    expect(spoils(r).sort()).toEqual(
      ['Take a blue Ship Trophy (1 key)', 'Take a yellow Ship Trophy (1 key)', 'Take a white Agent Captive (1 key)'].sort(),
    )
    const home = pieces(r.state, Location.reserve('yellow'), 'yellow', 'Ship').length
    const one = chose(r, 'Take a yellow Ship Trophy (1 key)')
    expect(pieces(one.state, Location.reserve('yellow'), 'yellow', 'Ship')).toHaveLength(home + 1)
    const two = chose(r, 'Take a white Agent Captive (1 key)')
    expect(pieces(two.state, Location.captives('yellow'), 'white', 'Agent')).toHaveLength(1)
    expect(two.state.log).toContain('yellow raided a white Agent Captive from red')
  })

  it('opens nobody else to it', () => {
    let state = put(put(judging(), HOME, 'blue', 'City'), HOME, 'yellow', 'Ship', 4)
    state = sent(state, Location.trophies('blue'), 'white', 'Ship')
    expect(spoils(raid(state, 'blue'))).toEqual([])
  })
})

const moves = (r: RuleResult): Action[] => actions(r).filter((a) => a['from'] !== undefined && a['to'] !== undefined)
const move1 = (state: GameState, from: SystemId, to: SystemId, faction: FactionId = 'yellow'): RuleResult =>
  answered(take(state, 'Move', faction), (a) => a['from'] === from && a['to'] === to)

describe("Judge's Chosen moves the Judge's ships", () => {
  it('for its holder alone', () => {
    const state = put(chosen(), HOME, 'red', 'Ship', 2)
    expect(moves(take(state, 'Move')).every((a) => a.type === 'campaign/judge-pick' && a['from'] === HOME)).toBe(true)
    expect(moves(take(state, 'Move'))).toHaveLength(connectedSystems(state.board, HOME).length)
    expect(moves(take({ ...state, current: 'blue' }, 'Move', 'blue'))).toEqual([])
    expect(moves(take(withCampaignState(state, { chosen: undefined }), 'Move'))).toEqual([])
  })

  it('alone, some or all of them, and with a way back', () => {
    const state = put(put(chosen(), HOME, 'red', 'Ship', 2), HOME, 'red', 'Ship', 1, true)
    const which = move1(state, HOME, GATE)
    expect(labels(which)).toEqual([
      `Move 3 red ships (2 fresh, 1 damaged) to ${GATE}`,
      `Move 2 fresh red ships to ${GATE}`,
      `Move 2 red ships (1 fresh, 1 damaged) to ${GATE}`,
      `Move 1 fresh red ship to ${GATE}`,
      `Move 1 damaged red ship to ${GATE}`,
      'Cancel',
    ])
    const done = chose(which, `Move 2 fresh red ships to ${GATE}`)
    expect([inSystem(done.state, HOME, 'red'), inSystem(done.state, GATE, 'red')]).toEqual([1, 2])
    expect(said(state, done.state)).toEqual([`yellow moved 2 red ships ${HOME} → ${GATE}`])
    expect(chose(which, 'Cancel').state.figures).toBe(state.figures)
  })

  it('with their own, asked which of them go too', () => {
    const state = put(put(chosen(), HOME, 'red', 'Ship', 1), HOME, 'yellow', 'Ship', 2)
    // One move from the system, whose question offers the Judge's by themselves.
    expect(moves(take(state, 'Move')).filter((a) => a['to'] === GATE)).toHaveLength(1)
    const count = move1(state, HOME, GATE)
    expect(labels(count)).toContain('Only red ships')
    expect(offered(chose(count, 'Only red ships'))).toContain('campaign/judge-move')
    const along = answered(count, (a) => a.type === 'action/move-ships' && a['count'] === 2)
    expect([asked(along), labels(along)]).toEqual(['yellow', ['Bring 1 red ship', 'Leave the red ships']])
    const both = chose(along, 'Bring 1 red ship')
    expect([inSystem(both.state, GATE, 'red'), inSystem(both.state, GATE, 'yellow')]).toEqual([1, 2])
    expect(both.state.log.at(-1)).toBe(`1 red ship went with them to ${GATE}`)
    const left = chose(along, 'Leave the red ships')
    expect([inSystem(left.state, GATE, 'red'), inSystem(left.state, GATE, 'yellow')]).toEqual([0, 2])
  })

  it('on a Catapult run, dropping them at gates and picking none up', () => {
    const start = put(put(put(chosen(), HOME, 'red', 'Ship', 1), HOME, 'yellow', 'Ship', 1), HOME, 'yellow', 'Starport')
    const state = put(start, GATE, 'red', 'Ship', 1, true)
    const one = move1(state, HOME, GATE)
    const along = offered(one).includes('campaign/judge-along') ? one : answered(one, (a) => a.type === 'action/move-ships')
    const launched = chose(along, 'Bring 1 red ship')
    const on = answered(launched, (a) => a.type === 'action/move-more' && a['to'] === NEXT_GATE)
    expect(labels(on)).toEqual([`Continue 1 ship to ${NEXT_GATE}`, 'Only red ships', 'Stop here'])
    // Theirs alone.
    const red = chose(on, 'Only red ships')
    expect([inSystem(red.state, NEXT_GATE, 'red'), inSystem(red.state, GATE, 'red'), inSystem(red.state, GATE, 'yellow')]).toEqual([1, 1, 1])
    // Both: only the one with the run is offered, not the one that stood at the gate.
    const again = chose(on, `Continue 1 ship to ${NEXT_GATE}`)
    expect(labels(again)).toEqual(['Bring 1 red ship', 'Leave the red ships'])
    const both = chose(again, 'Bring 1 red ship')
    expect([inSystem(both.state, NEXT_GATE, 'red'), inSystem(both.state, NEXT_GATE, 'yellow')]).toEqual([1, 1])
    // One left behind goes no further with the run.
    const dropped = chose(again, 'Leave the red ships')
    const next = actions(dropped).find((a) => a.type === 'action/move-more')
    expect(next?.['withJudges']).toEqual([])
  })

  it("not by Sprinter Drives' further move, whose Catapult picks none up either", () => {
    const start = put(put(put(chosen(), HOME, 'yellow', 'Starport'), HOME, 'red', 'Ship', 1), GATE, 'red', 'Ship', 1, true)
    const state = { ...put(start, GATE, 'yellow', 'Ship', 1), lores: { yellow: [SPRINTER_DRIVES] } }
    const one = move1(state, GATE, HOME)
    const home = answered(one, (a) => a.type === 'action/move-ships' || a.type === 'campaign/judge-along')
    const here = offered(home).includes('campaign/judge-along') ? chose(home, 'Leave the red ships') : home
    const run = chose(here, `Sprint 1 ship on to ${GATE} — and further`)
    const on = answered(run, (a) => a.type === 'action/move-more' && a['to'] === NEXT_GATE)
    const landed = offered(on).includes('action/move-more-go') ? answered(on, (a) => a.type === 'action/move-more-go') : on
    expect([inSystem(landed.state, NEXT_GATE, 'yellow'), inSystem(landed.state, NEXT_GATE, 'red')]).toEqual([1, 0])
    expect(offered(landed)).not.toContain('campaign/judge-along')
  })

  it('from a starport of their own, alone and on through gates', () => {
    const state = put(put(chosen(), HOME, 'red', 'Ship', 2), HOME, 'yellow', 'Starport')
    const launched = chose(move1(state, HOME, GATE), `Move 2 red ships to ${GATE}`)
    const on = answered(launched, (a) => a.type === 'action/move-more' && a['to'] === NEXT_GATE)
    expect(labels(on)).toEqual([`Continue 2 red ships to ${NEXT_GATE}`, `Continue 1 red ship to ${NEXT_GATE}`, 'Stop here'])
    const done = chose(on, `Continue 1 red ship to ${NEXT_GATE}`)
    expect([inSystem(done.state, NEXT_GATE, 'red'), inSystem(done.state, GATE, 'red')]).toEqual([1, 1])
    // A gate the Judge controls ends the run, as it is a Rival's.
    const held = put(state, GATE, 'red', 'Ship', 1)
    expect(rules(held, 'red', GATE)).toBe(true)
    expect(stopped(chose(move1(held, HOME, GATE), `Move 2 red ships to ${GATE}`))).toBe(true)
  })

  it('adds nothing to what they control', () => {
    const state = put(put(chosen(), HOME, 'red', 'Ship', 3), HOME, 'yellow', 'Ship', 1)
    expect([rules(state, 'red', HOME), rules(state, 'yellow', HOME)]).toEqual([true, false])
  })
})

describe("Judge's Chosen battles with the Judge's ships", () => {
  const battle = (state: GameState): RuleResult => step(state, { type: 'battle/system', faction: 'yellow', system: HOME, then: STOP })
  const dice = (r: RuleResult): number =>
    Math.max(...actions(r).filter((a) => a.type === 'battle/roll').map((a) => Number(a['skirmish']) + Number(a['assault']) + Number(a['raid'])))
  /** 2 of the Judge's ships and 1 of the holder's beside 2 of blue's. */
  const field = (mine = 1): GameState => {
    const state = put(put(chosen(), HOME, 'red', 'Ship', 2), HOME, 'blue', 'Ship', 2)
    return mine === 0 ? state : put(state, HOME, 'yellow', 'Ship', mine)
  }

  it('beside their own, with either alone, and never against the Judge', () => {
    const r = battle(field())
    expect(labels(r)).toEqual([
      'Attack red with your ships',
      "Attack blue with your ships and red's ships",
      "Attack blue with red's ships",
      'Attack blue with your ships',
      'Cancel',
    ].sort((a, b) => labels(r).indexOf(a) - labels(r).indexOf(b)))
    expect(dice(chose(r, "Attack blue with your ships and red's ships"))).toBe(3)
    expect(dice(chose(r, "Attack blue with red's ships"))).toBe(2)
    expect(dice(chose(r, 'Attack blue with your ships'))).toBe(1)
    expect(dice(chose(r, 'Attack red with your ships'))).toBe(1)
  })

  it('with those alone where they have none of their own', () => {
    const state = field(0)
    expect(battleTargetsAt(state, HOME, 'yellow')).toEqual(['blue'])
    // One answer, so there is no question.
    expect(dice(battle(state))).toBe(2)
    // Nobody else battles with them.
    expect(canBattle(state, 'white')).toBe(false)
    expect(canBattle(state, 'yellow')).toBe(true)
  })

  /** The attack rolled to show these faces: A5 is a hit on each side. */
  function rolled(state: GameState, label: string, ...faces: number[]): RuleResult {
    const start = battle(state)
    const target = labels(start).includes(label) ? chose(start, label) : start
    const rolls = faces.map((face) => ({ die: 'Assault', face }))
    const roll = { type: 'battle/reroll', faction: 'yellow', system: HOME, enemy: 'blue', pool: { skirmish: 0, assault: faces.length, raid: 0 }, rolls, indices: [], then: STOP, used: [] }
    return step(target.state, roll)
  }

  it('taking hits on the ships that attack, which the defender keeps as Trophies', () => {
    const hurts = (r: RuleResult): string[] =>
      actions(r).filter((a) => a.type === 'battle/hit').map((a) => parseFigureId(a['target'] as string).color)
    const faces = [1, 2, 3, 4, 5, 6]
    const self = faces.find((f) => hurts(rolled(field(), "Attack blue with your ships and red's ships", f)).some((c) => c !== 'blue'))!
    const colors = (label: string): string[] => [...new Set(hurts(rolled(field(), label, self)))].filter((c) => c !== 'blue').sort()
    expect(colors("Attack blue with your ships and red's ships")).toEqual(['red', 'yellow'])
    expect(colors("Attack blue with red's ships")).toEqual(['red'])
    expect(colors('Attack blue with your ships')).toEqual(['yellow'])
    // The Judge's ship destroyed is the defender's Trophy, and theirs is the holder's.
    const worn = { ...field(), damaged: pieces(field(), Location.system(HOME), 'red', 'Ship') }
    let r = rolled(worn, "Attack blue with red's ships", self)
    while (offered(r).includes('battle/hit')) r = answered(r, (a) => a.type === 'battle/hit')
    expect(pieces(r.state, Location.trophies('blue'), 'red', 'Ship').length).toBeGreaterThan(0)
  })

  it('forgets whose attack it was once the battle is over', () => {
    const r = chose(battle(field()), "Attack blue with red's ships")
    expect(campaignState(r.state).regentAttack).toMatchObject({ faction: 'yellow', judges: true, own: false })
    const back = answered(r, (a) => String(a['label']).startsWith('Cancel'))
    expect(campaignState(back.state).regentAttack).toBeUndefined()
  })

  it("rolls the dice of the Judge's Flagship, and takes hits on its board", () => {
    const base = flagship(chosen(), 'red', HOME, { hull: 'Starport', crane: 'Starport' })
    const state = put(base, HOME, 'blue', 'Ship', 2)
    expect(battleTargetsAt(state, HOME, 'yellow')).toEqual(['blue'])
    expect(dice(battle(state))).toBe(2)
    expect(state.hooks.alsoHit!(state, 'yellow', HOME, 'attacker')).toHaveLength(2)
    expect(state.hooks.alsoHit!(state, 'yellow', HOME, 'defender')).toHaveLength(0)
  })

  it('as a regent, in every way the Imperial ships and theirs may join', () => {
    const state = withCampaignState(put(field(), HOME, 'empire', 'Ship', 1), { regents: ['yellow'], firstRegent: 'yellow' })
    const on = labels(battle(state)).filter((l) => String(l).startsWith('Attack blue'))
    expect(on).toEqual([
      "Attack blue with your ships, the Imperial ships and red's ships",
      "Attack blue with the Imperial ships and red's ships",
      'Attack blue with your ships and the Imperial ships',
      "Attack blue with your ships and red's ships",
      "Attack blue with red's ships",
      'Attack blue with your ships',
    ])
    expect(dice(chose(battle(state), "Attack blue with your ships, the Imperial ships and red's ships"))).toBe(4)
    expect(dice(chose(battle(state), "Attack blue with the Imperial ships and red's ships"))).toBe(3)
    expect(dice(chose(battle(state), "Attack blue with your ships and red's ships"))).toBe(3)
  })
})

describe("Judge's Chosen repairs and builds with the Judge's ships", () => {
  it('repairs a damaged one', () => {
    const state = put(chosen(), HOME, 'red', 'Ship', 1, true)
    const r = take(state, 'Repair')
    expect(actions(r).filter((a) => a.type === 'action/repair').map((a) => a['figure'])).toEqual(state.damaged)
    expect(answered(r, (a) => a.type === 'action/repair').state.damaged).toEqual([])
    // Their buildings are not ships.
    expect(offered(take(put(chosen(), HOME, 'red', 'City', 1, true), 'Repair'))).not.toContain('action/repair')
  })

  it('builds at them, damaged where another controls the system', () => {
    const state = put(chosen(), HOME, 'red', 'Ship', 1)
    const r = take(state, 'Build')
    const city = answered(r, (a) => a['system'] === HOME && a['piece'] === 'City')
    const built = pieces(city.state, Location.system(HOME), 'yellow', 'City')
    expect(built).toHaveLength(1)
    expect(city.state.damaged).toEqual(built)
    const other = take({ ...state, current: 'blue' }, 'Build', 'blue')
    expect(actions(other).filter((a) => a['system'] === HOME)).toEqual([])
  })

  it("builds one ship a turn at the Judge's Flagship, counted with the Judge's own", () => {
    const state = flagship(chosen(), 'red', HOME, { hull: 'City' })
    const ship = (r: RuleResult): Action | undefined => actions(r).find((a) => a.type === 'campaign/flagship-ship')
    const r = take(state, 'Build')
    expect(ship(r)?.['label']).toBe(`Build Ship at the red Flagship in ${HOME}`)
    const done = answered(r, (a) => a.type === 'campaign/flagship-ship')
    expect(inSystem(done.state, HOME, 'yellow')).toBe(1)
    expect(done.state.damaged).toHaveLength(1)
    expect(ship(take(done.state, 'Build'))).toBeUndefined()
    expect(ship(take({ ...done.state, current: 'red' }, 'Build', 'red'))).toBeUndefined()
  })

  it("taxes with the Judge's Control Array", () => {
    // From a gate, any city in its cluster: HOME is in this one's.
    expect(system(HOME).cluster).toBe(system(GATE).cluster)
    const state = put(flagship(chosen(), 'red', GATE, { control: 'City' }), HOME, 'blue', 'City')
    const taxes = (at: GameState, who: FactionId = 'yellow'): unknown[] =>
      state.hooks.mayTax!(at, who, pieces(at, Location.system(HOME), 'blue', 'City')[0]!, HOME) === true ? [HOME] : []
    expect(taxes(state)).toEqual([HOME])
    expect(offered(take(state, 'Tax'))).toContain('action/tax-city')
    expect(taxes(withCampaignState(state, { chosen: undefined }))).toEqual([])
    expect(taxes(state, 'white')).toEqual([])
  })
})

describe("the Judge's Slipstream Drive", () => {
  const drive = (state: GameState, faction: FactionId = 'yellow'): Action[] => (state.hooks.preludeExtras!(state, faction, STOP) ?? []).filter((a) => a.type === 'campaign/slipstream')
  const field = (): GameState => put(put(flagship(chosen(), 'red', HOME, { slipstream: 'Starport' }), HOME, 'red', 'Ship', 1), HOME, 'yellow', 'Ship', 1)

  it('is used once a turn, for the Flagship alone or for other ships there', () => {
    const state = field()
    expect(slipstreamReady(state, 'red')).toBe(true)
    expect(drive(state).map((a) => a['label'])).toEqual(['Slipstream Drive: a Catapult move from the red Flagship'])
    expect(drive(state, 'blue')).toEqual([])
    const who = answered(step(state, drive(state)[0]!), (a) => a['to'] === GATE)
    expect(labels(who)).toEqual([
      `Catapult 1 ship to ${GATE}`,
      `Catapult 1 red ship to ${GATE}`,
      `Catapult the red Flagship alone to ${GATE}`,
      'Cancel',
    ])
    const alone = chose(who, `Catapult the red Flagship alone to ${GATE}`)
    expect(flagshipSystem(alone.state, 'red')).toBe(GATE)
    expect([inSystem(alone.state, HOME, 'red'), inSystem(alone.state, HOME, 'yellow')]).toEqual([1, 1])
    expect(drive(alone.state)).toEqual([])
    const red = chose(who, `Catapult 1 red ship to ${GATE}`)
    expect([flagshipSystem(red.state, 'red'), inSystem(red.state, GATE, 'red'), inSystem(red.state, GATE, 'yellow')]).toEqual([HOME, 1, 0])
    // Their own ships may take the Judge's others with them, and not the Flagship it is on.
    const mine = chose(who, `Catapult 1 ship to ${GATE}`)
    expect(labels(mine)).toEqual(['Bring 1 red ship', 'Leave the red ships'])
    const both = chose(mine, 'Bring 1 red ship')
    expect([flagshipSystem(both.state, 'red'), inSystem(both.state, GATE, 'red'), inSystem(both.state, GATE, 'yellow')]).toEqual([HOME, 1, 1])
  })
})
