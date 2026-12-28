/**
 * The cards that put agents on a kept Pirate's Rumors, PR L16 of docs/30 (`rumors.ts`): an agent on
 * a Rumor as a piece, Rumors Spread, the battle line of Rumors of the Haven, and Share Rumor. The
 * setup, the grand ambitions and the last guesses are in `haven.test.ts`.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PIRATE_HOARD,
  RUMORS_SPREAD,
  ResourceSlot,
  UNHANDLED,
  VoxTrigger,
  advance,
  applyExternal,
  canBattle,
  contentsOf,
  courtCard,
  isResourceToken,
  move,
  moveAll,
  parseFigureId,
  parseResourceToken,
  present,
  recordRulesVersion,
  register,
  rules,
  securedCards,
  startGame,
  supplyOf,
  system as systemInfo,
  takeBackLock,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  FATE_ACTS,
  HOARD,
  agentsOnRumor,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  forcedFrom,
  itemsFrom,
  rumorsOf,
  rumorsPlaced,
  withCampaignState,
} from '../src/index.js'
import type { RumorFace, SummitItem } from '../src/index.js'
import { Favors } from '../src/edicts.js'
import { applyItem, describe as inWords } from '../src/summit.js'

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
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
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
  return { ...state, figures, resources: register(resources, HOARD), courtCards, damaged: [] }
}

/** Where the Rumors are: the Haven is 3-Hex. Two of them share cluster 5. */
const FACES: Readonly<Partial<Record<SystemId, RumorFace>>> = { '3-Arrow': 'cluster', '5-Hex': 'symbol', '5-Arrow': 'false', '1-Hex': 'false' }
const [CLUSTER, SYMBOL, FALSE_FIVE, FALSE_ONE] = ['3-Arrow', '5-Hex', '5-Arrow', '1-Hex'] as const satisfies readonly SystemId[]

/** Act III with yellow the Pirate, set up, with `on` resources on their Hoard. */
function act(on: readonly Resource[] = []): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })
  let r: RuleResult = startGame(recordRulesVersion(options), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  const bare = cleared(r.state)
  let { resources } = bare
  for (const type of on) resources = move(resources, supplyOf(resources, type).at(-1)!, HOARD)
  const state = withCampaignState(
    {
      ...bare,
      resources,
      act: 3,
      chapter: 2,
      declared: [],
      lores: { yellow: [PIRATE_HOARD] },
      outraged: {},
      power: Object.fromEntries(SEATS.map((f) => [f, 0])),
      initiativeOrder: SEATS,
      current: 'blue',
      ruleChain: [...r.state.ruleChain, 'test-terminal'],
    },
    {
      fates: { red: 'overlord', yellow: 'pirate', blue: 'guardian', white: 'judge' },
      objectives: {},
      regents: [],
      firstRegent: undefined,
      laws: [],
      edicts: [],
    },
  )
  let placing = FATE_ACTS.pirate[3]!.setUp(state, 'yellow', STOP)
  for (const s of [CLUSTER, SYMBOL, FALSE_FIVE, FALSE_ONE]) placing = chose(placing, `Place it at ${s}`)
  return placing.state
}

function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}
/** Every agent in a player's supply put out of the game. */
function agentless(state: GameState, faction: FactionId): GameState {
  let figures = register(state.figures, 'test:gone')
  for (const id of [...contentsOf(figures, Location.reserve(faction))]) {
    if (parseFigureId(id).piece === 'Agent') figures = move(figures, id, 'test:gone')
  }
  return { ...state, figures }
}
const turnedUp = (state: GameState, ...where: readonly SystemId[]): GameState =>
  withCampaignState(state, {
    rumors: { ...rumorsOf(state)!, placed: rumorsPlaced(state).map((r) => (where.includes(r.system) ? { ...r, up: true } : r)) },
  })
const on = (state: GameState, s: SystemId): ColorId[] => agentsOnRumor(state, s).map((id) => parseFigureId(id).color).sort()
const agentsLeft = (state: GameState, f: FactionId): number =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent').length

describe('an agent on a Rumor', () => {
  it("is its player's piece there, adds nothing to control, and is nothing to battle", () => {
    const state = put(put(act(), 'blue', 'Agent', SYMBOL), 'white', 'Ship', SYMBOL)
    expect(present(state, 'blue', SYMBOL)).toBe(true)
    expect([rules(state, 'blue', SYMBOL), rules(state, 'white', SYMBOL)]).toEqual([false, true])
    expect(canBattle(state, 'white')).toBe(false)
    expect(canBattle(put(state, 'blue', 'Ship', SYMBOL), 'white')).toBe(true)
  })

  it('stays where it is when its player moves off', () => {
    const state = put(put({ ...act(), current: 'blue' }, 'blue', 'Agent', SYMBOL), 'blue', 'Ship', SYMBOL)
    let r = run(state, { type: 'action/take', faction: 'blue', action: 'Move', then: STOP })
    r = applyExternal(r, actions(r).find((a) => a.type === 'action/move-pick')!, registry)
    for (let i = 0; i < 6 && !stopped(r); i++) r = applyExternal(r, actions(r)[0]!, registry)
    expect(contentsOf(r.state.figures, Location.system(SYMBOL)).map((id) => parseFigureId(id).piece)).toEqual(['Agent'])
  })

  it("locks a Rival's turn, as they have seen the Rumor, and not the Pirate's", () => {
    const state = act()
    const lock = (after: GameState, actor: FactionId): string | undefined => takeBackLock({ ...state, current: actor }, { ...after, current: actor }, actor)
    expect(lock(put(state, 'blue', 'Agent', SYMBOL), 'blue')).toBe('a Rumor was looked at')
    expect(lock(put(state, 'yellow', 'Agent', SYMBOL), 'yellow')).toBeUndefined()
    expect(lock(put(turnedUp(state, SYMBOL), 'blue', 'Agent', SYMBOL), 'blue')).toBeUndefined()
  })
})

describe('Rumors Spread', () => {
  /** The table with the card in the first slot, and `cluster` rolled. */
  function crisis(state: GameState, cluster: number): { before: GameState; r: RuleResult } {
    const slot = CourtPile.slot(1)
    const out = contentsOf(state.courtCards, slot)
    const courtCards = move(moveAll(state.courtCards, [...out], CourtPile.deck()), RUMORS_SPREAD, slot)
    const before = withCampaignState(
      { ...state, courtCards },
      { lastEvent: { chapter: 2, round: 1, roller: 'red', outcome: 'crises', cluster, symbol: 'Arrow' } },
    )
    return { before, r: run(before, { type: 'campaign/court-crises', slots: [1], then: STOP }) }
  }
  const settled = (r: RuleResult): RuleResult => {
    let next = r
    for (let i = 0; i < 10 && !stopped(next); i++) next = applyExternal(next, actions(next)[0]!, registry)
    return next
  }
  const discarded = (state: GameState): boolean => contentsOf(state.courtCards, CourtPile.discard()).includes(RUMORS_SPREAD)

  it('is printed twice, a Vox card with a Crisis and no suit', () => {
    expect([RUMORS_SPREAD, 'f12-10'].map((id) => [courtCard(id).name, courtCard(id).kind, courtCard(id).printingOf])).toEqual([
      ['Rumors Spread', 'vox', undefined],
      ['Rumors Spread', 'vox', RUMORS_SPREAD],
    ])
  })

  it('its Crisis turns up every Rumor in the cluster, sends the agents on them home, and discards it', () => {
    const state = put(put(put(act(), 'blue', 'Agent', SYMBOL), 'red', 'Agent', SYMBOL), 'yellow', 'Agent', FALSE_ONE)
    const { before, r } = crisis(state, 5)
    const after = settled(r).state
    expect(rumorsPlaced(after).filter((x) => x.up).map((x) => x.system).sort()).toEqual([FALSE_FIVE, SYMBOL].sort())
    expect([on(after, SYMBOL), on(after, FALSE_ONE)]).toEqual([[], ['yellow']])
    expect(agentsLeft(after, 'blue')).toBe(agentsLeft(state, 'blue') + 1)
    expect(discarded(after)).toBe(true)
    const lines = said(before, after)
    expect(lines).toContain(`Rumors Spread: the Rumor at ${SYMBOL} was turned face up: True, the Haven has the symbol Hex`)
    expect(lines).toContain(`Rumors Spread: the Rumor at ${FALSE_FIVE} was turned face up: a False Rumor`)
    expect(lines.some((l) => /^Rumors Spread: the agents went back to supply: (blue|red)'s from 5-Hex and (blue|red)'s from 5-Hex$/.test(l))).toBe(true)
  })

  it('with none face down there, it stays in the Court', () => {
    // Cluster 2 has no Rumor, and the one of cluster 1 is face up already.
    for (const [state, cluster] of [[act(), 2], [turnedUp(act(), FALSE_ONE), 1]] as const) {
      const { before, r } = crisis(state, cluster)
      const after = settled(r).state
      expect(said(before, after)).toContain(`Rumors Spread: no Rumor is face down in cluster ${cluster}`)
      expect(contentsOf(after.courtCards, CourtPile.slot(1))).toEqual([RUMORS_SPREAD])
    }
  })

  describe('secured', () => {
    const secured = (state: GameState, faction: FactionId = 'blue', card = RUMORS_SPREAD): RuleResult =>
      run({ ...state, courtCards: move(state.courtCards, card, CourtPile.discard()) }, VoxTrigger(faction, card, STOP))

    it('puts an agent on a Rumor where they have a piece, or none, and is discarded', () => {
      const state = put(put(act(), 'blue', 'Ship', SYMBOL), 'blue', 'City', FALSE_ONE)
      for (const card of [RUMORS_SPREAD, 'f12-10']) {
        const r = secured(state, 'blue', card)
        expect(askedOf(r)).toBe('blue')
        expect(prompt(r)).toBe('Rumors Spread: you may put an agent on a Rumor where you have a piece, and look at it')
        expect([...labels(r)].sort()).toEqual(
          [`Put an agent on the Rumor at ${SYMBOL}`, `Put an agent on the Rumor at ${FALSE_ONE}`, 'Put no agent on a Rumor'].sort(),
        )
        const done = chose(r, `Put an agent on the Rumor at ${SYMBOL}`)
        expect(stopped(done)).toBe(true)
        expect(on(done.state, SYMBOL)).toEqual(['blue'])
        expect(done.state.log).toContain(`blue put an agent on the Rumor at ${SYMBOL} (Rumors Spread)`)
        expect(contentsOf(done.state.courtCards, CourtPile.discard())).toContain(card)
        expect(on(chose(r, 'Put no agent on a Rumor').state, SYMBOL)).toEqual([])
      }
    })

    it('takes one still face down, without an agent of theirs, and the Pirate may be the one', () => {
      const state = put(put(act(), 'blue', 'Ship', SYMBOL), 'blue', 'Agent', SYMBOL)
      expect(stopped(secured(state))).toBe(true)
      expect(secured(state).state.log).toContain('Rumors Spread: blue has no Rumor to put an agent on')
      expect(stopped(secured(turnedUp(put(act(), 'blue', 'Ship', SYMBOL), SYMBOL)))).toBe(true)
      expect(stopped(secured(agentless(put(act(), 'blue', 'Ship', SYMBOL), 'blue')))).toBe(true)
      const pirate = secured(put(act(), 'yellow', 'Ship', SYMBOL), 'yellow')
      expect(on(chose(pirate, `Put an agent on the Rumor at ${SYMBOL}`).state, SYMBOL)).toEqual(['yellow'])
    })
  })
})

describe('Rumors of the Haven, in battle', () => {
  const ctx = (enemy: FactionId, keys = 9): object => ({ faction: 'blue', system: '2-Gate', enemy, keys, then: STOP })
  /** Blue takes the Hoard's resource in a raid of the Pirate, or red's, and stops there. */
  function raided(state: GameState, enemy: FactionId = 'yellow'): RuleResult {
    const from = enemy === 'yellow' ? contentsOf(state.resources, HOARD)[0]! : contentsOf(state.resources, ResourceSlot.citySlot(enemy, 0))[0]!
    return run(state, { type: 'battle/raid-take', faction: 'blue', ctx: ctx(enemy), kind: 'resource', target: from, cost: 2 })
  }
  const PUT = `Put an agent on the Rumor at ${SYMBOL}`

  it('asks whoever stole from the Pirate about an agent on any Rumor, once the raid is over', () => {
    const state = { ...act(['Fuel', 'Relic']) }
    const noted = withCampaignState(state, { rumors: { ...rumorsOf(state)!, stole: 'blue' } })
    const r = run(noted, { type: 'battle/settle', ctx: ctx('yellow'), faction: 'blue', then: STOP })
    expect([askedOf(r), prompt(r)]).toEqual([
      'blue',
      'Rumors of the Haven: you stole from yellow, so you may put an agent on a Rumor, and look at it',
    ])
    // Wherever they are: blue has no piece on the map.
    expect(actions(r).filter((a) => a.type === 'campaign/rumor-agent')).toHaveLength(4)
    expect(rumorsOf(r.state)?.stole).toBeUndefined()
    const done = chose(r, PUT)
    expect(on(done.state, SYMBOL)).toEqual(['blue'])
    expect(done.state.log).toContain(`blue put an agent on the Rumor at ${SYMBOL} (Rumors of the Haven)`)
  })

  it('is noted as a raid takes something from the Pirate, and not from another', () => {
    const state = act(['Fuel', 'Relic'])
    expect(rumorsOf(raided(state).state)?.stole).toBe('blue')
    let { resources } = state
    resources = move(resources, supplyOf(resources, 'Fuel').at(-1)!, ResourceSlot.citySlot('red', 0))
    expect(rumorsOf(raided({ ...state, resources }, 'red').state)?.stole).toBeUndefined()
  })

  it('asks nothing with no Rumor left to look at, and the note goes all the same', () => {
    const state = turnedUp(act(['Fuel']), CLUSTER, SYMBOL, FALSE_FIVE, FALSE_ONE)
    const noted = withCampaignState(state, { rumors: { ...rumorsOf(state)!, stole: 'blue' } })
    const r = run(noted, { type: 'battle/settle', ctx: ctx('yellow'), faction: 'blue', then: STOP })
    expect(actions(r).some((a) => a.type === 'campaign/rumor-agent')).toBe(false)
    expect(rumorsOf(r.state)?.stole).toBeUndefined()
  })
})

describe('Share Rumor', () => {
  const shares = (state: GameState, from: FactionId, to: FactionId): SummitItem[] => itemsFrom(state, from, to).filter((i) => i.kind === 'rumor')

  it('is between two Rivals of the Pirate, from the one with an agent to the one without', () => {
    const state = put(put(act(), 'blue', 'Agent', SYMBOL), 'yellow', 'Agent', FALSE_ONE)
    expect(shares(state, 'blue', 'red')).toEqual([{ kind: 'rumor', from: 'blue', to: 'red', system: SYMBOL }])
    expect(shares(state, 'red', 'blue')).toEqual([])
    expect(shares(state, 'blue', 'yellow')).toEqual([])
    expect(shares(state, 'yellow', 'red')).toEqual([])
    expect(shares(put(state, 'red', 'Agent', SYMBOL), 'blue', 'red')).toEqual([])
    expect(shares(turnedUp(state, SYMBOL), 'blue', 'red')).toEqual([])
    expect(shares(agentless(state, 'red'), 'blue', 'red')).toEqual([])
  })

  it("puts the other's agent there, and leaves the first", () => {
    const state = put(act(), 'blue', 'Agent', SYMBOL)
    const [item] = shares(state, 'blue', 'red')
    const next = applyItem(state, item!)
    expect(on(next, SYMBOL)).toEqual(['blue', 'red'])
    expect(agentsLeft(next, 'red')).toBe(agentsLeft(state, 'red') - 1)
    expect(inWords(state, item!)).toBe(`blue shares the Rumor at ${SYMBOL} with red`)
  })

  it('may be forced for a Favor, by the one who puts the agent there', () => {
    const state = put(act(), 'blue', 'Agent', SYMBOL)
    const favored = { ...state, figures: move(state.figures, contentsOf(state.figures, Location.reserve('blue')).find((id) => parseFigureId(id).piece === 'Agent')!, Favors('red')) }
    const forced = (caller: FactionId, rival: FactionId): object[] => forcedFrom(favored, caller, rival).filter(({ item }) => item.kind === 'rumor')
    expect(forced('red', 'blue')).toEqual([{ item: { kind: 'rumor', from: 'blue', to: 'red', system: SYMBOL }, cost: 1 }])
    expect(forced('blue', 'red')).toEqual([])
  })
})

describe('the tables of these tests', () => {
  it('have the Rumors where they say', () => {
    const state = act()
    expect(Object.fromEntries(rumorsPlaced(state).map((r) => [r.system, r.face]))).toEqual(FACES)
    expect(systemInfo(SYMBOL).cluster).toBe(systemInfo(FALSE_FIVE).cluster)
    expect(campaignState(state).rumors?.stole).toBeUndefined()
    expect(C.then(STOP).kind).toBe('then')
  })
})
