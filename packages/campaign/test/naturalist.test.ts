/**
 * The Naturalist in Act III (docs/30 section 6.5, PR C4; `naturalist.ts` and `blight-move.ts`): its
 * setup, Blightkin declared and scored, Blight moved with ships, with a Flagship and alone, and
 * never by Catapult, Blight repaired, the agent each harm to Blight costs, the Crises prevented in
 * some systems and not in others, Seed with each change of its roll, and the final objective.
 */

import {
  BLIGHT_SOCIETY,
  CardLocation,
  CourtPile,
  EMPATHS_VISION,
  GALACTIC_RIFLES,
  Location,
  PSIONIC_LIAISONS,
  ResourceSlot,
  SPORE_GUIDES,
  SPORE_SHIPS,
  SPRINTER_DRIVES,
  UNHANDLED,
  advance,
  applyExternal,
  connectedSystems,
  contentsOf,
  countResource,
  courtCard,
  courtSlots,
  gain,
  isResourceToken,
  move,
  moveAll,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  replayGame,
  roll,
  slotsOf,
  startGame,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BLIGHTKIN_AMBITION,
  FATE,
  FATE_ACTS,
  NATURALIST_OBJECTIVE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  gardens,
  isBuilt,
  objectiveOf,
  tendedNow,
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
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

type Piece = 'Ship' | 'City' | 'Starport' | 'Blight' | 'Agent'
const pieces = (state: GameState, at: string, color: ColorId, piece: Piece): string[] =>
  contentsOf(state.figures, at).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  })

/**
 * Act III with red the Naturalist, before its setup: every piece and resource in supply, and
 * everyone an Outlaw.
 */
function table(players = 4): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })), registry)
  while (offered(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  let { courtCards } = r.state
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
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    // White is no kept fate with grand ambitions, whose Power would be beside what is tested.
    fates: { ...campaignState(state).fates, red: 'naturalist', white: 'guardian' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

const setUp = (state: GameState): RuleResult => FATE_ACTS.naturalist[3]!.setUp(state, 'red', STOP)
const tending = (players = 4): GameState => setUp(table(players)).state

/** `n` pieces of a color put in a system from its supply, damaged if asked. */
function put(state: GameState, s: SystemId, color: ColorId, piece: Piece, n = 1, damaged = false): GameState {
  const ids = pieces(state, Location.reserve(color), color, piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}

/** "1 fresh, 2 damaged", of the Blight in a system. */
const blight = (state: GameState, s: SystemId): [fresh: number, damaged: number] => {
  const there = pieces(state, Location.system(s), 'blights', 'Blight')
  const worn = there.filter((id) => state.damaged.includes(id)).length
  return [there.length - worn, worn]
}
const ships = (state: GameState, s: SystemId, color: ColorId = 'red'): number => pieces(state, Location.system(s), color, 'Ship').length
const agents = (state: GameState, at: string, who: FactionId = 'red'): number =>
  state.figures.contents.has(at) ? pieces(state, at, who, 'Agent').length : 0

function given(state: GameState, who: FactionId, r: Resource, n = 1): GameState {
  let { resources } = state
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, who), r, ResourceSlot.overflow(who)).tracker
  return { ...state, resources }
}
const has = (state: GameState, who: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, who), r)

/** A Guild card to a player, from wherever it is or isn't. */
function holding(state: GameState, who: FactionId, card: string): GameState {
  const pile = CourtPile.secured(who)
  const at = state.courtCards.at.has(card)
  return { ...state, courtCards: at ? move(state.courtCards, card, pile) : place(state.courtCards, [card], pile) }
}
const lored = (state: GameState, who: FactionId, card: string): GameState => ({
  ...state,
  lores: { ...state.lores, [who]: [...(state.lores[who] ?? []), card] },
})

/** An agent of a player's on a Court slot. */
function influencing(state: GameState, slot: number, who: FactionId = 'red'): GameState {
  return { ...state, figures: move(state.figures, pieces(state, Location.reserve(who), who, 'Agent')[0]!, Location.court(slot)) }
}

const declaring = (state: GameState, ...ambitions: Ambition[]): GameState => ({
  ...state,
  declared: ambitions.map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 })),
})
const scoring = (state: GameState): GameState => registry.get('campaign').perform(state, { type: 'ambition/score' }).state
const power = (before: GameState, after: GameState): Record<string, number> =>
  Object.fromEntries(before.factions.map((f) => [f, (after.power[f] ?? 0) - (before.power[f] ?? 0)]).filter(([, n]) => n !== 0))

const take = (state: GameState, action: string, faction: FactionId = 'red'): RuleResult =>
  advance(state, { type: 'action/take', faction, action, then: STOP }, registry)

/** A planet with a gate and a planet beside it, and a gate beside that gate. */
const [HOME, GATE, NEXT_GATE] = ((): [SystemId, SystemId, SystemId] => {
  const { board } = table()
  for (const s of board.systems) {
    const gate = connectedSystems(board, s).find((x) => x.endsWith('Gate'))
    const on = gate === undefined ? undefined : connectedSystems(board, gate).find((x) => x.endsWith('Gate') && x !== s)
    if (!s.endsWith('Gate') && gate !== undefined && on !== undefined) return [s, gate, on]
  }
  throw new Error('no such planet')
})()

describe('the Naturalist is built for Act III', () => {
  it('from rules version 38, with an objective, two cards and a law to read', () => {
    expect(isBuilt('naturalist', 3)).toBe(true)
    expect(isBuilt('naturalist', 3, 37)).toBe(false)
    expect(isBuilt('naturalist', 2)).toBe(false)
    expect(FATE.naturalist).toMatchObject({
      objective: 'Live in the Garden',
      cards: [BLIGHT_SOCIETY, SPORE_GUIDES],
      laws: [{ id: BLIGHTKIN_AMBITION, name: 'Blightkin Ambition' }],
    })
    expect(FATE_ACTS.naturalist[3]!.resolve).toBeUndefined()
  })
})

describe("the Naturalist's setup", () => {
  it('gives the lore and the Guild card and adds the law and its ambition, at any table', () => {
    expect(NATURALIST_OBJECTIVE).toEqual({ 2: 18, 3: 16, 4: 14 })
    for (const players of [2, 3, 4]) {
      const before = table(players)
      const r = setUp(before)
      expect(r.continue).toEqual({ kind: 'then', action: STOP })
      const { state } = r
      expect(state.lores['red']).toEqual([...(before.lores['red'] ?? []), BLIGHT_SOCIETY])
      expect(contentsOf(state.courtCards, CourtPile.secured('red'))).toEqual([SPORE_GUIDES])
      expect(campaignState(state).laws).toEqual([BLIGHTKIN_AMBITION])
      expect(state.ambitions).toEqual(['Tycoon', 'Tyrant', 'Warlord', 'Keeper', 'Empath', 'Blightkin'])
      expect(objectiveOf(state, 'red')).toBe(NATURALIST_OBJECTIVE[players])
      expect(said(before, state)).toEqual([
        'red is the Naturalist: Live in the Garden',
        'red gained Blight Society and Spore Guides',
        'The Blightkin Ambition law is in force: who would declare Empath may declare Blightkin instead',
        `red's objective marker starts at ${NATURALIST_OBJECTIVE[players]}`,
      ])
    }
  })
})

/** Systems, each with one Blight, fresh or not, and one ship of `who`. */
function garden(state: GameState, who: ColorId, at: readonly SystemId[], damaged = false): GameState {
  return at.reduce((next, s) => put(put(next, s, 'blights', 'Blight', 1, damaged), s, who, 'Ship'), state)
}

describe('Blightkin', () => {
  const S = table().board.systems

  it('counts the systems with fresh Blight a player controls, the Empire for the First Regent alone', () => {
    let state = garden(garden(garden(tending(), 'red', [S[0]!, S[1]!]), 'yellow', [S[2]!]), 'red', [S[3]!], true)
    // A second fresh Blight in a system adds nothing.
    state = put(state, S[0]!, 'blights', 'Blight')
    expect([gardens(state, 'red'), gardens(state, 'yellow')]).toEqual([[S[0], S[1]], [S[2]]])
    const empire = withCampaignState(put(state, S[1]!, 'empire', 'Ship'), { regents: ['red', 'blue'], firstRegent: 'blue' })
    expect([gardens(empire, 'red'), gardens(empire, 'blue')]).toEqual([[S[0]], [S[1]]])
  })

  it('is scored as any ambition: first and second place, and a tie', () => {
    const two = declaring(garden(garden(tending(), 'red', [S[0]!, S[1]!]), 'yellow', [S[2]!]), 'Blightkin')
    expect(power(two, scoring(two))).toEqual({ red: 5, yellow: 3 })
    const tied = declaring(garden(garden(tending(), 'red', [S[0]!]), 'yellow', [S[2]!]), 'Blightkin')
    expect(power(tied, scoring(tied))).toEqual({ red: 3, yellow: 3 })
  })

  /** `who` leads, with this one card in hand. */
  function leading(state: GameState, who: FactionId, card: string): unknown[] {
    let { cards } = state
    cards = moveAll(cards, [...contentsOf(cards, CardLocation.hand(who))], CardLocation.deck())
    cards = move(cards, card, CardLocation.hand(who))
    const order = [who, ...state.factions.filter((f) => f !== who)]
    const ready: GameState = { ...state, cards, initiativeOrder: order, current: who, lead: undefined, roundPlays: [], seized: undefined }
    const r = advance(ready, { type: 'turn/lead', faction: who, card }, registry)
    return actions(r).flatMap((a) => (a['ambition'] === undefined ? [] : [a['ambition']]))
  }

  it('is offered with Empath by a lead of 6, among all by a 7, and by no other lead', () => {
    const state = tending()
    for (const who of ['red', 'yellow'] as const) {
      expect(leading(state, who, 'Aggression-6')).toEqual(['Empath', 'Blightkin'])
      expect(leading(state, who, 'Aggression-2')).toEqual(['Tycoon'])
      expect(leading(state, who, 'Aggression-7')).toEqual(state.ambitions)
    }
    expect(leading(table(), 'yellow', 'Aggression-6')).toEqual(['Empath'])
  })

  it('is offered by the Psionic Liaisons, whose suit is its own', () => {
    const state = holding(tending(), 'yellow', PSIONIC_LIAISONS)
    const r = advance({ ...state, current: 'yellow' }, { type: 'turn/prelude', faction: 'yellow', suit: 'Aggression', pips: 2 }, registry)
    // The printed ambition is not named, as in every game before.
    expect(actions(r).filter((a) => a.type === 'campaign/liaison').map((a) => a['ambition'])).toEqual([undefined, 'Blightkin'])
  })
})

describe('Blight moved with ships', () => {
  const pick = (state: GameState, from = HOME, to = GATE): RuleResult =>
    advance(state, { type: 'action/move-pick', faction: 'red', from, to, then: STOP }, registry)
  const grown = (): GameState => put(put(put(tending(), HOME, 'red', 'Ship', 2), HOME, 'blights', 'Blight'), HOME, 'blights', 'Blight', 1, true)

  it('asks how much of each goes, and sets it down beside the ships', () => {
    const state = grown()
    const asked = answered(pick(state), (a) => a.type === 'action/move-ships' && a['count'] === 1)
    expect(prompt(asked)).toBe(`Blight: how much goes to ${GATE} with the ship?`)
    expect(labels(asked)).toEqual([
      'Bring 2 Blight (1 fresh, 1 damaged)',
      'Bring 1 fresh Blight',
      'Bring 1 damaged Blight',
      'Leave the Blight',
    ])
    const gone = chose(asked, 'Bring 1 damaged Blight')
    expect(stopped(gone)).toBe(true)
    expect([blight(gone.state, HOME), blight(gone.state, GATE)]).toEqual([[1, 0], [0, 1]])
    expect([ships(gone.state, HOME), ships(gone.state, GATE)]).toEqual([1, 1])
    expect(gone.state.log.slice(-1)).toEqual([`1 damaged Blight went with them to ${GATE}`])
    const left = chose(asked, 'Leave the Blight')
    expect([blight(left.state, HOME), blight(left.state, GATE), ships(left.state, GATE)]).toEqual([[1, 1], [0, 0], 1])
  })

  it('is asked only of its holder, and only where they control the system', () => {
    const contested = put(grown(), HOME, 'yellow', 'Ship', 2)
    expect(stopped(answered(pick(contested), (a) => a['count'] === 2))).toBe(true)
    const without = { ...grown(), lores: {} }
    expect(stopped(answered(pick(without), (a) => a['count'] === 2))).toBe(true)
  })

  it('never Catapults: with Blight the move ends at the gate, and without it runs on', () => {
    const port = put(grown(), HOME, 'red', 'Starport')
    const asked = answered(pick(port), (a) => a.type === 'action/move-ships' && a['count'] === 2)
    expect(prompt(asked)).toBe(`Blight: how much goes to ${GATE} with the 2 ships? It cannot Catapult: ships that bring any stop there`)
    expect(stopped(chose(asked, 'Bring 1 fresh Blight'))).toBe(true)
    const on = chose(asked, 'Leave the Blight')
    expect(offered(on)).toContain('action/move-more')
    // A further leg does not ask, though the ships control the gate and its Blight.
    const run = answered(on, (a) => a['to'] === NEXT_GATE)
    expect(offered(run)).not.toContain('campaign/blight-along')
    // Spore Ships lifts the stop of Blight in a gate, and not this one.
    const spores = answered(pick(holding(port, 'red', SPORE_SHIPS)), (a) => a.type === 'action/move-ships' && a['count'] === 2)
    expect(stopped(chose(spores, 'Bring 1 fresh Blight'))).toBe(true)
    // No mark of it stays in the state.
    expect(campaignState(chose(asked, 'Bring 1 fresh Blight').state).blightAlong).toBeUndefined()
  })

  it('leaves the ships free to move on by Sprinter Drives, which Blight does not', () => {
    const state = lored(grown(), 'red', SPRINTER_DRIVES)
    const landed = chose(answered(pick(state), (a) => a['count'] === 2), 'Bring 2 Blight (1 fresh, 1 damaged)')
    expect(offered(landed)).toContain('action/lore-sprint')
    const sprung = answered(landed, (a) => a.type === 'action/lore-sprint' && a['to'] === NEXT_GATE)
    expect([blight(sprung.state, GATE), blight(sprung.state, NEXT_GATE)]).toEqual([[1, 1], [0, 0]])
  })

  it('goes with a regent’s ships beside their escort', () => {
    const regent = withCampaignState(put(grown(), HOME, 'empire', 'Ship'), { regents: ['red'], firstRegent: 'red' })
    const asked = chose(answered(pick(regent), (a) => a['count'] === 1), 'Bring 1 fresh Blight')
    const gone = answered(asked, (a) => a.type === 'campaign/escort' && a['imperial'] === 1)
    expect([blight(gone.state, GATE), ships(gone.state, GATE), ships(gone.state, GATE, 'empire')]).toEqual([[1, 0], 1, 1])
    expect([campaignState(gone.state).escorting, campaignState(gone.state).blightAlong]).toEqual([false, undefined])
  })
})

describe('Blight moved alone', () => {
  it('is one more answer to a fleet’s question, before the way out, and takes no ship', () => {
    const state = put(put(tending(), HOME, 'red', 'Ship'), HOME, 'blights', 'Blight', 2)
    const r = advance(state, { type: 'action/move-pick', faction: 'red', from: HOME, to: GATE, then: STOP }, registry)
    expect(labels(r).slice(-3)).toEqual(['Only 2 fresh Blight', 'Only 1 fresh Blight', 'Cancel'])
    const gone = chose(r, 'Only 2 fresh Blight')
    expect([blight(gone.state, GATE), ships(gone.state, HOME), stopped(gone)]).toEqual([[2, 0], 1, true])
    expect(gone.state.log.slice(-1)).toEqual([`red moved 2 fresh Blight ${HOME} → ${GATE}`])
  })

  it('is a move of its own from a system a regent commands with no ship there', () => {
    const base = put(put(put(tending(), HOME, 'red', 'City'), HOME, 'empire', 'Ship'), HOME, 'blights', 'Blight')
    const regent = withCampaignState(base, { regents: ['red'], firstRegent: 'red' })
    const moves = take(regent, 'Move')
    const out = actions(moves).filter((a) => a['from'] === HOME)
    expect(new Set(out.map((a) => a.type))).toEqual(new Set(['campaign/blight-pick']))
    expect(out.map((a) => a['to']).sort()).toEqual([...connectedSystems(regent.board, HOME)].sort())
    const gone = chose(answered(moves, (a) => a['from'] === HOME && a['to'] === GATE), `Move 1 fresh Blight to ${GATE}`)
    expect([blight(gone.state, HOME), blight(gone.state, GATE), ships(gone.state, HOME, 'empire')]).toEqual([[0, 0], [1, 0], 1])
    // An Outlaw commands nothing, and controls nothing there.
    expect(actions(take(base, 'Move')).filter((a) => a['from'] === HOME)).toEqual([])
  })

  it('refuses more than there is, a system not beside it, and one not controlled', () => {
    const state = put(put(tending(), HOME, 'red', 'Ship'), HOME, 'blights', 'Blight')
    const go = { type: 'campaign/blight-move', faction: 'red', from: HOME, to: GATE, fresh: 1, damaged: 0, then: STOP }
    expect(blight(advance(state, go, registry).state, GATE)).toEqual([1, 0])
    expect(() => advance(state, { ...go, fresh: 2 }, registry)).toThrow(/no 2 fresh Blight/)
    expect(() => advance(state, { ...go, to: NEXT_GATE }, registry)).toThrow(/not next to/)
    expect(() => advance(put(state, HOME, 'yellow', 'Ship'), go, registry)).toThrow(/no 1 fresh Blight/)
  })
})

describe('Blight repaired', () => {
  it('is offered where its holder controls the system, and nowhere else', () => {
    const state = put(put(put(tending(), HOME, 'red', 'Ship'), HOME, 'blights', 'Blight', 1, true), GATE, 'blights', 'Blight', 1, true)
    const r = take(state, 'Repair')
    expect(labels(r)).toEqual([`Repair Blight in ${HOME}`, 'Cancel'])
    const mended = answered(r, (a) => a.type === 'action/repair')
    expect([blight(mended.state, HOME), blight(mended.state, GATE)]).toEqual([[1, 0], [0, 1]])
    expect(offered(take({ ...state, lores: {} }, 'Repair'))).not.toContain('action/repair')
  })
})

describe('the agent that harm to Blight costs', () => {
  /** Red's 4 ships beside Blight, to battle it until they hurt it: hits dealt to it first. */
  function battle(state: GameState): RuleResult {
    for (let seed = 1; seed < 200; seed++) {
      let r = advance({ ...state, rng: roll({ ...state.rng, seed } as never, 6)[1] }, { type: 'battle/system', faction: 'red', system: HOME, then: STOP }, registry)
      while (r.continue.kind === 'ask' && !offered(r).some((t) => t === 'battle/hit' || t === 'battle/finish') && !stopped(r)) {
        const dice = actions(r).find((a) => a.type === 'battle/roll' && Number(a['assault'] ?? 0) + Number(a['skirmish'] ?? 0) === 4)
        r = applyExternal(r, dice ?? actions(r)[0]!, registry)
      }
      let on = r
      while (offered(on).includes('battle/hit')) on = answered(on, (a) => a.type === 'battle/hit')
      if (said(r.state, on.state).some((line) => /(damaged|destroyed) a? ?.*Blight/.test(line)) || on.state.log.some((l) => /damaged .*Blight/.test(l))) return on
    }
    throw new Error('no roll hurt the Blight')
  }
  const facing = (): GameState => put(put(tending(), HOME, 'red', 'Ship', 4), HOME, 'blights', 'Blight', 2)

  it('is scrapped once for a battle, when its hits are dealt', () => {
    const before = facing()
    let r = battle(before)
    // Not yet: the hits may still be taken back.
    expect(agents(r.state, Location.scrap())).toBe(0)
    for (let i = 0; i < 20 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(agents(r.state, Location.scrap())).toBe(1)
    expect(agents(r.state, Location.reserve('red'))).toBe(agents(before, Location.reserve('red')) - 1)
    expect(r.state.log).toContain('red harmed Blight, and scrapped an agent from their supply (Blight Society)')
    expect(campaignState(r.state).blightHarmed).toBeUndefined()
  })

  it('is none with none in supply, nor for one who does not hold Blight Society', () => {
    const base = facing()
    let { figures } = base
    for (const id of pieces(base, Location.reserve('red'), 'red', 'Agent')) figures = move(figures, id, Location.captives('yellow'))
    let r = battle({ ...base, figures })
    for (let i = 0; i < 20 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(r.state.log).toContain('red harmed Blight, and had no agent in supply to scrap (Blight Society)')
    let other = battle({ ...base, lores: {} })
    for (let i = 0; i < 20 && !stopped(other); i++) other = applyExternal(other, actions(other)[0]!, registry)
    expect(agents(other.state, Location.scrap())).toBe(0)
  })

  it('is scrapped for a Spawn, and for Blight Looms secured', () => {
    const state = put(put(holding(tending(), 'red', SPORE_SHIPS), HOME, 'red', 'Ship'), HOME, 'blights', 'Blight')
    const spawned = advance(state, { type: 'campaign/blight-speaker-spawn', faction: 'red', system: HOME, then: STOP }, registry)
    expect([blight(spawned.state, HOME), agents(spawned.state, Location.scrap())]).toEqual([[0, 2], 1])
    const cluster = Number(HOME.split('-')[0])
    const looms = { type: 'vox/uprising', faction: 'red', cluster, card: 'cc15', then: STOP }
    const cleared = registry.get('campaign').perform(spawned.state, looms)
    expect([blight(cleared.state, HOME), agents(cleared.state, Location.scrap())]).toEqual([[0, 0], 2])
  })

  it('is scrapped for Galactic Rifles', () => {
    const state = put(put(lored(tending(), 'red', GALACTIC_RIFLES), GATE, 'red', 'Ship', 6), HOME, 'blights', 'Blight', 1)
    for (let seed = 1; seed < 100; seed++) {
      const rng = roll({ ...state.rng, seed } as never, 6)[1]
      let r = advance({ ...state, rng }, { type: 'rifles/from', faction: 'red', then: STOP }, registry)
      for (let i = 0; i < 20 && !stopped(r); i++) r = answered(r, (a) => a['at'] === HOME || !('at' in a) || a.type !== 'rifles/roll')
      if (!r.state.log.some((l) => /damaged .*Blight/.test(l))) continue
      expect(agents(r.state, Location.scrap())).toBe(1)
      return
    }
    throw new Error('no volley hurt the Blight')
  })
})

describe('the Blight Crises prevented', () => {
  /** The Crises, on dice red has rolled. */
  const crises = (state: GameState): RuleResult =>
    advance(
      withCampaignState(state, { lastEvent: { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 6, symbol: 'Hex' } }),
      { type: 'campaign/crises', then: STOP },
      registry,
    )
  const [A, B, D] = ['1-Arrow', '2-Arrow', '3-Arrow'] as const
  /**
   * Fresh Blight with red's ship and yellow's, with red's Imperial neighbor, and with yellow's
   * alone.
   */
  const spread = (state: GameState): GameState =>
    put(put(put(garden(garden(garden(state, 'red', [A]), 'red', [B]), 'yellow', [D]), A, 'yellow', 'Ship'), B, 'empire', 'Ship'), D, 'yellow', 'Ship')
  const struck = (r: RuleResult): string[] => {
    let next = r
    for (let i = 0; i < 12 && offered(next).includes('campaign/event-continue'); i++) next = applyExternal(next, actions(next)[0]!, registry)
    return next.state.log.flatMap((l) => /^Blight crisis in (\S+):/.exec(l)?.[1] ?? [])
  }

  it('asks once for one Psionic, and spares everyone in the systems with their ships alone', () => {
    const state = given(spread(tending()), 'red', 'Psionic')
    const r = crises(state)
    expect(prompt(r)).toBe(`Blight Society: spend Psionic to prevent the Blight Crises in every system with your ships (${A}, ${B})?`)
    expect(labels(r)).toEqual(['Spend Psionic to prevent them', 'Let them happen'])
    const spared = chose(r, 'Spend Psionic to prevent them')
    expect(has(spared.state, 'red', 'Psionic')).toBe(0)
    expect(spared.state.log).toContain(`red spent Psionic on Blight Society: no Blight Crisis in ${A}, ${B}`)
    expect(struck(spared)).toEqual([D])
    const let_ = chose(r, 'Let them happen')
    expect([has(let_.state, 'red', 'Psionic'), struck(let_)]).toEqual([1, [A, B, D]])
  })

  it('asks nothing with no Psionic, no ship beside Blight, or no Blight Society', () => {
    for (const state of [
      given(spread(tending()), 'red', 'Fuel'),
      given(garden(tending(), 'yellow', [A]), 'red', 'Psionic'),
      { ...given(spread(tending()), 'red', 'Psionic'), lores: {} },
    ]) {
      expect(offered(crises(state))).not.toContain('campaign/blight-prevent')
    }
  })

  it('may be paid with any resource by one with Loyal Empaths', () => {
    const state = given(given(holding(spread(tending()), 'red', 'bc19'), 'red', 'Fuel'), 'red', 'Relic')
    const r = crises(state)
    expect(labels(r)).toEqual(['Spend Fuel to prevent them', 'Spend Relic to prevent them', 'Let them happen'])
    const paid = chose(r, 'Spend Relic to prevent them')
    expect([has(paid.state, 'red', 'Fuel'), has(paid.state, 'red', 'Relic'), struck(paid)]).toEqual([1, 0, [D]])
  })

  it('leaves the other Crises to happen when it prevents every one of the Blight’s', () => {
    const state = given(garden(tending(), 'red', [A]), 'red', 'Psionic')
    const r = crises(state)
    expect(labels(r)).toEqual(['Spend Psionic to prevent it', 'Let it happen'])
    const spared = chose(r, 'Spend Psionic to prevent it')
    expect([struck(spared), offered(spared)]).toEqual([[], ['campaign/event-continue']])
    expect(spared.state.log).not.toContain('Blight crises: no ships stood with the Blight')
  })
})

describe('Seed', () => {
  const inCluster = (state: GameState, n: number): SystemId[] => state.board.systems.filter((s) => s.startsWith(`${n}-`))
  /** Seed taken from the Build menu, with the roll it makes. */
  function seeding(state: GameState): [r: RuleResult, rolled: number] {
    const r = answered(take(state, 'Build'), (a) => a.type === 'action/guild-alt' && a['alt'] === 'seed')
    return [r, roll(state.rng, 6)[0]]
  }
  const agentsOnCourt = (state: GameState): number => courtSlots(4).reduce((n, slot) => n + agents(state, Location.court(slot)), 0)

  it('places a damaged Blight in a system of the rolled cluster with none, its gate too', () => {
    const base = tending()
    const rolled = roll(base.rng, 6)[0]
    const taken = inCluster(base, rolled)[1]!
    const [r] = seeding(put(base, taken, 'blights', 'Blight'))
    expect(prompt(r)).toBe(`Seed: you rolled ${rolled}. Place a damaged Blight in cluster ${rolled}`)
    expect(actions(r).map((a) => a['system'])).toEqual(inCluster(base, rolled).filter((s) => s !== taken))
    expect(offered(r)).not.toContain('action/back')
    const gate = `${rolled}-Gate`
    const placed = answered(r, (a) => a['system'] === gate)
    expect([blight(placed.state, gate), stopped(placed)]).toEqual([[0, 1], true])
    expect(placed.state.log.slice(-1)).toEqual([`red placed a damaged Blight in ${gate}`])
  })

  it("is rolled again with Empath's Vision, once, and not after an agent is returned", () => {
    const base = influencing(tending(), 1)
    const state: GameState = {
      ...base,
      lores: { ...base.lores, red: [...(base.lores['red'] ?? []), EMPATHS_VISION] },
      declared: [{ ambition: 'Empath', marker: { high: 5, low: 3 } }] as unknown as GameState['declared'],
    }
    const [r] = seeding(state)
    expect(offered(r).at(-1)).toBe('campaign/seed-reroll')
    expect(offered(answered(r, (a) => a.type === 'campaign/seed-change'))).not.toContain('campaign/seed-reroll')
    const next = answered(r, (a) => a.type === 'campaign/seed-reroll')
    const now = roll(r.state.rng, 6)[0]
    expect(next.state.log.at(-1)).toBe(`red rolled ${now} for Seed again (Empath's Vision)`)
    expect(actions(next).filter((a) => a.type === 'campaign/seed-place').map((a) => a['system'])).toEqual(inCluster(state, now))
    expect(offered(next)).not.toContain('campaign/seed-reroll')
    expect(offered(seeding({ ...state, declared: [] })[0])).not.toContain('campaign/seed-reroll')
  })

  it('changes the roll by 1, either way and round, for each agent returned from the Court', () => {
    const base = influencing(influencing(influencing(tending(), 1), 1), 2)
    const [r, rolled] = seeding(influencing(base, 3, 'yellow'))
    const up = (rolled % 6) + 1
    const down = ((rolled + 4) % 6) + 1
    const changes = actions(r).filter((a) => a.type === 'campaign/seed-change')
    // Two cards with an agent of theirs, each both ways: not one for each agent on a card.
    expect(changes.map((a) => [a['slot'], a['to']])).toEqual([[1, up], [1, down], [2, up], [2, down]])
    const once = answered(r, (a) => a['slot'] === 1 && a['to'] === up)
    expect([agentsOnCourt(once.state), prompt(once)]).toEqual([2, `Seed: you rolled ${rolled}, now ${up}. Place a damaged Blight in cluster ${up}`])
    const twice = answered(once, (a) => a['slot'] === 1 && a['to'] === (up % 6) + 1)
    const thrice = answered(twice, (a) => a['slot'] === 2)
    expect([agentsOnCourt(thrice.state), offered(thrice).includes('campaign/seed-change')]).toEqual([0, false])
    // Every cluster is reached from 1 to 6 and back.
    expect(new Set([1, 2, 3, 4, 5, 6].map((n) => (n % 6) + 1))).toEqual(new Set([1, 2, 3, 4, 5, 6]))
    expect(new Set([1, 2, 3, 4, 5, 6].map((n) => ((n + 4) % 6) + 1))).toEqual(new Set([1, 2, 3, 4, 5, 6]))
  })

  it('tells two cards of one name in the Court apart by their places', () => {
    const base = influencing(influencing(tending(), 1), 2)
    // The Founder's two printings of one union, which are in the Court deck after their Act II.
    const alike = ['f02-08', 'f02-09']
    const name = courtCard(alike[0]!).name
    expect(courtCard(alike[1]!).name).toBe(name)
    let { courtCards } = base
    for (const slot of [1, 2]) {
      for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.discard())
      courtCards = place(courtCards, [alike[slot - 1]!], CourtPile.slot(slot))
    }
    const from = (state: GameState): unknown[] => {
      const [r] = seeding(state)
      return actions(r).filter((a) => a.type === 'campaign/seed-change').map((a) => String(a['label']).replace(/: cluster \d$/, ''))
    }
    const [first, second] = [1, 2].map((slot) => `Return an agent from ${name} (Court slot ${slot})`)
    expect(from({ ...base, courtCards })).toEqual([first, first, second, second])
    // With an agent on one of them alone, its name is enough.
    const one = { ...influencing(tending(), 1), courtCards }
    expect(new Set(from(one))).toEqual(new Set([`Return an agent from ${name}`]))
  })

  it('places nothing in a full cluster, though an agent may still change the roll', () => {
    const base = influencing(tending(), 1)
    const rolled = roll(base.rng, 6)[0]
    const full = inCluster(base, rolled).reduce((next, s) => put(next, s, 'blights', 'Blight', 1, true), base)
    const [r] = seeding(full)
    expect(prompt(r)).toBe(`Seed: you rolled ${rolled}. Every system of cluster ${rolled} has Blight`)
    expect(offered(r)).toEqual(['campaign/seed-change', 'campaign/seed-change', 'campaign/seed-nothing'])
    const none = chose(r, 'Place nothing')
    expect([stopped(none), none.state.figures]).toEqual([true, r.state.figures])
    expect(offered(answered(r, (a) => a.type === 'campaign/seed-change'))).toContain('campaign/seed-place')
  })

  it('takes a Blight from the most Trophies with the supply empty, and is not offered with none at all', () => {
    const base = tending()
    const all = pieces(base, Location.reserve('blights'), 'blights', 'Blight')
    const won: GameState = { ...base, figures: moveAll(base.figures, all, Location.trophies('yellow')) }
    const [r, rolled] = seeding(won)
    const s = inCluster(won, rolled)[0]!
    const placed = answered(r, (a) => a['system'] === s)
    expect(placed.state.log.slice(-1)).toEqual([`red placed a damaged Blight in ${s}, taken from yellow's Trophies as the supply was empty`])
    expect(pieces(placed.state, Location.trophies('yellow'), 'blights', 'Blight')).toHaveLength(all.length - 1)
    const none: GameState = { ...base, figures: moveAll(base.figures, all, Location.reserve('free')) }
    expect(actions(take(none, 'Build')).some((a) => a['alt'] === 'seed')).toBe(false)
  })
})

describe("the Naturalist's objective", () => {
  const S = table().board.systems
  const start = (): GameState => garden(garden(garden(tending(), 'red', [S[0]!, S[1]!]), 'red', [S[4]!], true), 'yellow', [S[2]!])

  it('counts the systems with fresh Blight they control, with Blightkin won or not declared', () => {
    const state = start()
    expect(tendedNow(state, 'red')).toEqual({ by: 2, why: 'controlling 2 systems with fresh Blight, with Blightkin not declared' })
    expect(objectiveOf(scoring(declaring(state, 'Empath')), 'red')).toBe(12)
    const won = declaring(state, 'Blightkin')
    expect(tendedNow(won, 'red')).toMatchObject({ by: 2, why: expect.stringContaining('Blightkin won') })
    expect(objectiveOf(scoring(won), 'red')).toBe(12)
  })

  it('counts nothing for one tied or lost, or under the rules before', () => {
    const tied = declaring(garden(start(), 'yellow', [S[3]!]), 'Blightkin')
    expect(tendedNow(tied, 'red')).toBeUndefined()
    expect(objectiveOf(scoring(tied), 'red')).toBe(14)
    expect(objectiveOf(scoring({ ...start(), rulesVersion: 37 }), 'red')).toBe(14)
  })
})

describe('whole games with a Naturalist', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** One who answers at random, takes the Naturalist when they can, and calls no Summit. */
  function player(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const call = ask.actions.find((a) => a.type === 'campaign/summit-call')
    if (call !== undefined) return ask.actions.find((a) => a.type === 'action/skip') ?? call
    const pick = ask.actions.find((a) => (a.type === 'campaign/choose-fate' && a['fate'] === 'naturalist') || a['ambition'] === 'Blightkin' || a['alt'] === 'seed')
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

  /** Four "C" fates are built, so every table plays Act III to the campaign's end. */
  it.each([2, 3, 4])('%i players play Act III to the end of the campaign, and every save replays', (players) => {
    const seen = { naturalists: 0, seeded: 0, moved: 0, declared: 0, advanced: 0 }
    const seats = SEATS.slice(0, players)
    for (let seed = 1; seed <= 12; seed++) {
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      let begun = false
      const count = (state: GameState): number => [...state.figures.at.keys()].filter((id) => parseFigureId(id).piece === 'Blight').length
      const blights = count(r.state)
      for (let i = 0; i < 60000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        if (atActThree(r)) begun = true
        r = applyExternal(r, player(r.continue, random), registry)
        const { blightAlong } = campaignState(r.state)
        expect(blightAlong, `seed ${seed}`).toBeUndefined()
      }
      expect(begun, `seed ${seed}`).toBe(true)
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(r.state.act, `seed ${seed}`).toBe(3)
      expect(count(r.state), `seed ${seed}`).toBe(blights)
      if (Object.values(campaignState(r.state).fates).includes('naturalist')) seen.naturalists += 1
      for (const line of r.state.log) {
        if (/ for Seed \(Spore Guides\)$/.test(line)) seen.seeded += 1
        if (/Blight went with them to | moved \d+ .*Blight /.test(line)) seen.moved += 1
        if (/ declared Blightkin/.test(line)) seen.declared += 1
        if (/ advanced their objective \d+ for controlling \d+ systems? with fresh Blight/.test(line)) seen.advanced += 1
      }
      const again = replayGame(options, r.state.journal, registry)
      expect(again.state.log).toEqual(r.state.log)
      expect(campaignState(again.state)).toEqual(campaignState(r.state))
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0)
  }, 180000)
})
