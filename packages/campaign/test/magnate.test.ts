/**
 * The Magnate (Fate 3, Act I).
 *
 * The Magnate's setup is one card, Merchant League, which gains 2 resources when its holder
 * declares an ambition. Those resources are frozen: they count toward ambitions and can leave
 * only by Transfer Asset in a Summit, or by the card's Crisis, which discards them. The objective
 * starts at 10 and moves only in a Summit's Negotiations: 2 for each Favor or resource a rival
 * gives the Magnate, except one the Magnate gave them during the Summit, and 2 for each export
 * of 3 resources.
 */

import {
  Continue as C,
  CourtPile,
  KEEPERS_SOLIDARITY,
  KEEPERS_TRUST,
  Location,
  MERCHANT_LEAGUE,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  hasGuild,
  heldTokens,
  locationOf,
  metric,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  provokeOutrage,
  replayGame,
  slotsOf,
  startGame,
  supplyOf,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CAMPAIGN_HOOKS,
  EVENT_CONTINUE,
  FATE,
  FATES,
  Favors,
  LEAGUE,
  MAGNATE_OBJECTIVE,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  favorsOf,
  golemToken,
  itemsFrom,
  leagueTokens,
  objectiveOf,
  withCampaignState,
} from '../src/index.js'
import type { EventStep, FateId } from '../src/index.js'
import { pauseOnRoll } from '../src/steps.js'
import { forceCost } from '../src/summit.js'
import { readOn, rolled } from './read-on.js'
import { actOneOver, atActTwo } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** Where a test's chain of actions stops: an ask nothing in the game would make. */
const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const stopped = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'test/stop'

/** A three-player table without the Magnate. */
const NO_MAGNATE = { red: 'steward', yellow: 'founder', blue: 'advocate' } as const

const options = (players: number, seed: number, fates: Partial<Record<FactionId, FateId>> = {}) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) })

function afterSetup(seed: number, players = 3, fates: Partial<Record<FactionId, FateId>> = {}): RuleResult {
  let r = startGame(options(players, seed, fates), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A three-player game after setup. Yellow is the Magnate; red is the First Regent. */
const traded = (seed = 5): GameState => afterSetup(seed, 3, { yellow: 'magnate' }).state

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)

/** One of `faction`'s ships moved into `s`, since a raid needs an attacking ship left (base rulebook p14). */
function raider(state: GameState, faction: FactionId, s: SystemId): GameState {
  const ship = contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Ship')!
  return { ...state, figures: move(state.figures, ship, Location.system(s)) }
}
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return advance(r.state, pick, registry)
}
/** Choose each label in turn. */
const chooseAll = (r: RuleResult, ...picks: string[]): RuleResult => picks.reduce(choose, r)

const marker = (r: RuleResult | GameState, f: FactionId = 'yellow'): number | undefined =>
  objectiveOf('state' in r ? r.state : r, f)
const league = (state: GameState): Resource[] =>
  leagueTokens(state)
    .map((id) => parseResourceToken(id).resource)
    .sort()
const held = (state: GameState, f: FactionId): Resource[] =>
  heldTokens(state.resources, slotsOf(state, f))
    .map((id) => parseResourceToken(id).resource)
    .sort()
const total = (state: GameState): number => state.resources.at.size

/** A player's slots emptied, then filled with `resources` from the first slot on. */
function holding(state: GameState, f: FactionId, resources: readonly Resource[]): GameState {
  let tracker = state.resources
  for (const id of heldTokens(tracker, slotsOf(state, f))) {
    tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  resources.forEach((r, i) => {
    tracker = move(tracker, supplyOf(tracker, r).at(-1)!, ResourceSlot.citySlot(f, i))
  })
  return { ...state, resources: tracker }
}

/** The Merchant League holding exactly `resources`, from the supply. */
function stocked(state: GameState, resources: readonly Resource[]): GameState {
  let tracker = state.resources
  for (const id of contentsOf(tracker, LEAGUE)) {
    tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const r of resources) tracker = move(tracker, supplyOf(tracker, r).at(-1)!, LEAGUE)
  return { ...state, resources: tracker }
}

/** `holder` holding `n` Favors of `of`, from `of`'s supply. */
function owed(state: GameState, holder: FactionId, of: FactionId, n = 1): GameState {
  const agents = contentsOf(state.figures, Location.reserve(of)).filter((id) => parseFigureId(id).piece === 'Agent')
  let figures = state.figures
  for (const id of agents.slice(0, n)) figures = move(figures, id, Favors(holder))
  return { ...state, figures }
}
const favors = (state: GameState, holder: FactionId, of: FactionId): number =>
  favorsOf(state, holder).filter((id) => parseFigureId(id).color === of).length

/** A Summit called by `caller`, with the Negotiations open and the floor theirs. */
const negotiating = (state: GameState, caller: FactionId = 'red'): RuleResult =>
  choose(run(state, { type: 'campaign/summit-call', faction: caller, then: STOP }), 'Open the Negotiations')

/** A deal `by` draws up with `rival`, holding `items` by their labels, offered and accepted. */
function deal(r: RuleResult, by: FactionId, rival: FactionId, ...items: string[]): RuleResult {
  const drawn = chooseAll(r, `Offer ${rival} a deal`, ...items, `Offer the deal to ${rival}`)
  expect(askedOf(drawn)).toBe(rival)
  return settled(choose(drawn, 'Accept the deal'))
}

/** See any player through the slots board, then back to the floor. */
function settled(r: RuleResult): RuleResult {
  let next = r
  for (let i = 0; i < 20 && asked(next).some((a) => a.type.startsWith('resources/arrange')); i++) {
    const done = asked(next).find((a) => a.type === 'resources/arrange-done')
    const discard = asked(next).find((a) => a.type === 'resources/arrange-discard')
    next = advance(next.state, done ?? discard ?? asked(next)[0]!, registry)
  }
  return next
}

/** Force `rival` to give `resource`: the option for it, whatever its price. */
function forcing(r: RuleResult, rival: FactionId, resource: Resource, league = false): RuleResult {
  const into = asked(r).find((a) => a.type === 'campaign/summit-return' && a['rival'] === rival)
  if (into === undefined) throw new Error(`no Favors of ${rival} to return: ${labels(r).join(' | ')}`)
  const offers = advance(r.state, into, registry)
  const pick = asked(offers).find((a) => {
    const item = a['item'] as { kind: string; resource?: string; league?: true } | undefined
    return item?.kind === 'resource' && item.resource === resource && (item.league === true) === league
  })
  if (pick === undefined) throw new Error(`not offered ${resource}: ${labels(offers).join(' | ')}`)
  return settled(advance(offers.state, pick, registry))
}

/** The floor passed on until `faction` has it. */
function floorTo(r: RuleResult, faction: FactionId): RuleResult {
  let next = r
  for (let i = 0; i < 4 && askedOf(next) !== faction; i++) next = choose(next, 'Pass')
  expect(askedOf(next)).toBe(faction)
  return next
}

// --- setup -------------------------------------------------------------------------------------

describe('the Magnate\'s setup', () => {
  it('the Magnate is the third fate built, and it is Fate Set 3', () => {
    expect(FATES.slice(0, 3)).toEqual(['steward', 'founder', 'magnate'])
    // The table's summary of what moves the marker is the web app's to check (`fates.test.ts`).
    expect(FATE.magnate).toMatchObject({ name: 'Magnate', objective: 'Close Deals with Rivals', set: 3, cards: [MERCHANT_LEAGUE] })
    // A protected Guild card of the Fuel suit, numbered 02 in its set.
    expect(MERCHANT_LEAGUE).toBe('f03-02')
    expect(courtCard(MERCHANT_LEAGUE)).toMatchObject({ name: 'Merchant League', kind: 'guild', suit: 'Fuel', keys: 0 })
  })

  it('gains Merchant League with nothing on it, and starts a regent like everyone', () => {
    const state = traded()
    expect(contentsOf(state.courtCards, CourtPile.secured('yellow'))).toEqual([MERCHANT_LEAGUE])
    expect(hasGuild(state, 'yellow', MERCHANT_LEAGUE)).toBe(true)
    expect(league(state)).toEqual([])
    expect(campaignState(state).regents).toEqual(['red', 'yellow', 'blue'])
    expect(state.log).toEqual(
      expect.arrayContaining([
        'yellow is the Magnate: Close Deals with Rivals',
        'yellow gained Merchant League',
        'yellow\'s objective marker starts at 10',
      ]),
    )
  })

  it('the objective marker starts at 10 at two, three or four players', () => {
    for (const players of [2, 3, 4]) {
      expect(MAGNATE_OBJECTIVE[players]).toBe(10)
      expect(marker(afterSetup(3, players, { yellow: 'magnate' }))).toBe(10)
    }
  })

  it('sits beside the Steward and the Founder: each sets up its own', () => {
    const state = afterSetup(5, 3, { red: 'steward', yellow: 'magnate', blue: 'founder' }).state
    expect(campaignState(state).objectives).toEqual({ red: 17, yellow: 10, blue: 16 })
    expect(hasGuild(state, 'yellow', MERCHANT_LEAGUE)).toBe(true)
  })

  it('a game without the Magnate has no Merchant League and nothing on it', () => {
    const state = afterSetup(5, 3, NO_MAGNATE).state
    expect(leagueTokens(state)).toEqual([])
    expect(locationOf(state.courtCards, MERCHANT_LEAGUE)).toBeUndefined()
  })
})

// --- Merchant League ---------------------------------------------------------------------------

describe('Merchant League', () => {
  it('acts when its holder declares an ambition, and for nobody else\'s declaration', () => {
    const state = traded()
    expect(CAMPAIGN_HOOKS.afterDeclare!(state, 'yellow', STOP)).toEqual({
      type: 'campaign/league',
      faction: 'yellow',
      gained: 0,
      then: STOP,
    })
    expect(CAMPAIGN_HOOKS.afterDeclare!(state, 'red', STOP)).toBeUndefined()
  })

  it('a real declaration leads to it: the Magnate declares, and is offered the resources', () => {
    let r = afterSetup(5, 3, { yellow: 'magnate' })
    // Play on until yellow is asked whether to declare an ambition, and declare it.
    for (let i = 0; i < 400; i++) {
      const declare = asked(r).find((a) => a.type === 'ambition/declare' && a['faction'] === 'yellow')
      if (declare !== undefined) {
        r = applyExternal(r, declare, registry)
        break
      }
      const lead = asked(r).find((a) => a.type === 'turn/lead' && a['faction'] === 'yellow')
      const pass = asked(r).find((a) => a.type !== 'turn/lead' || a['faction'] !== 'yellow')
      r = readOn(applyExternal(r, lead ?? pass ?? asked(r)[0]!, registry), registry)
    }
    expect(askedOf(r)).toBe('yellow')
    expect(prompt(r)).toBe('Merchant League: you may gain any 2 resources onto it')
    expect(labels(r)).toEqual(['Gain Material', 'Gain Fuel', 'Gain Weapon', 'Gain Relic', 'Gain Psionic', 'Gain nothing'])
  })

  it('gains any 2 resources, one at a time and of any type, onto the card and not into a slot', () => {
    const state = holding(traded(), 'yellow', [])
    const before = total(state)
    const first = run(state, { type: 'campaign/league', faction: 'yellow', gained: 0, then: STOP })
    const second = choose(first, 'Gain Relic')
    expect(prompt(second)).toBe('Merchant League: you may gain 1 resource onto it more')
    expect(labels(second).at(-1)).toBe('Gain no more')
    const done = choose(second, 'Gain Relic')
    expect(stopped(done)).toBe(true)
    expect(league(done.state)).toEqual(['Relic', 'Relic'])
    expect(held(done.state, 'yellow')).toEqual([])
    expect(total(done.state)).toBe(before)
    expect(done.state.log.slice(-2)).toEqual([
      'yellow gained Relic onto the Merchant League',
      'yellow gained Relic onto the Merchant League',
    ])
  })

  it('each gain is a may: none, or one and then no more', () => {
    const state = traded()
    const none = choose(run(state, { type: 'campaign/league', faction: 'yellow', gained: 0, then: STOP }), 'Gain nothing')
    expect(stopped(none)).toBe(true)
    expect(league(none.state)).toEqual([])
    const one = chooseAll(
      run(state, { type: 'campaign/league', faction: 'yellow', gained: 0, then: STOP }),
      'Gain Fuel',
      'Gain no more',
    )
    expect(stopped(one)).toBe(true)
    expect(league(one.state)).toEqual(['Fuel'])
  })

  it('offers only the types the supply still holds, and says so when it holds none', () => {
    let state = traded()
    let tracker = state.resources
    for (const id of supplyOf(tracker, 'Relic')) tracker = move(tracker, id, TRUST)
    state = { ...state, resources: tracker }
    const asking = run(state, { type: 'campaign/league', faction: 'yellow', gained: 0, then: STOP })
    expect(labels(asking)).not.toContain('Gain Relic')
    expect(labels(asking)).toContain('Gain Fuel')

    for (const r of ['Material', 'Fuel', 'Weapon', 'Psionic'] as const) {
      for (const id of supplyOf(tracker, r)) tracker = move(tracker, id, TRUST)
    }
    const dry = run({ ...state, resources: tracker }, { type: 'campaign/league', faction: 'yellow', gained: 0, then: STOP })
    expect(stopped(dry)).toBe(true)
    expect(dry.state.log.at(-1)).toBe('Merchant League: the supply holds no resources')
  })

  it('refuses a gain for a player who does not hold the card', () => {
    expect(() =>
      run(traded(), { type: 'campaign/league-gain', faction: 'red', resource: 'Fuel', gained: 0, then: STOP }),
    ).toThrow('red does not hold the Merchant League')
  })

  it('its resources are frozen, and still count toward their holder\'s ambitions', () => {
    const state = stocked(holding(traded(), 'yellow', ['Material']), ['Material', 'Relic'])
    expect(CAMPAIGN_HOOKS.alsoHolds!(state, 'yellow', 'Material')).toBe(1)
    expect(CAMPAIGN_HOOKS.alsoHolds!(state, 'yellow', 'Relic')).toBe(1)
    expect(CAMPAIGN_HOOKS.alsoHolds!(state, 'yellow', 'Fuel')).toBe(0)
    // Nobody else's.
    expect(CAMPAIGN_HOOKS.alsoHolds!(state, 'blue', 'Relic')).toBeUndefined()
    // Tycoon counts Material and Fuel: the one in a slot, the one on the card, and the card's own Fuel icon.
    expect(metric(state, 'yellow', 'Tycoon')).toBe(3)
    expect(metric(state, 'yellow', 'Keeper')).toBe(1)
    // The base rules see only the slots, so a spend or a discard never reaches the card.
    expect(held(state, 'yellow')).toEqual(['Material'])
  })

  it('counts beside the Imperial Trust for a Magnate who is First Regent', () => {
    let state = stocked(traded(), ['Relic'])
    state = withCampaignState(state, { firstRegent: 'yellow' })
    state = { ...state, resources: move(state.resources, supplyOf(state.resources, 'Relic').at(-1)!, TRUST) }
    expect(CAMPAIGN_HOOKS.alsoHolds!(state, 'yellow', 'Relic')).toBe(2)
  })

  it('its resources are ones its holder has, for Keeper\'s Solidarity against a raid', () => {
    // The official FAQ on Keeper's Solidarity: what you have includes frozen resources on cards.
    // Yellow holds Gatekeepers (Fuel) and no Fuel in a slot; a Fuel on the card shields it.
    const GATEKEEPERS = 'bc08'
    let state = holding(traded(), 'yellow', ['Relic'])
    const from = locationOf(state.courtCards, GATEKEEPERS)
    state = {
      ...state,
      courtCards:
        from === undefined
          ? place(state.courtCards, [GATEKEEPERS], CourtPile.secured('yellow'))
          : move(state.courtCards, GATEKEEPERS, CourtPile.secured('yellow')),
      lores: { ...state.lores, yellow: [...(state.lores['yellow'] ?? []), KEEPERS_SOLIDARITY] },
      declared: [...state.declared, { ambition: 'Keeper', marker: { high: 6, low: 3 }, round: 0 }],
    }
    const raided = (s: GameState): string[] =>
      asked(
        run(raider(s, 'red', '2-Arrow'), {
          type: 'battle/finish',
          ctx: { faction: 'red', system: '2-Arrow', enemy: 'yellow', self: 0, intercepted: 0,
                 ships: 0, buildings: 0, keys: 4, razed: false, then: STOP },
        }),
      )
        .filter((a) => a.type === 'battle/raid-take' && a['kind'] === 'card')
        .map((a) => String(a['target']))
    expect(raided(stocked(state, ['Relic']))).toContain(GATEKEEPERS)
    expect(raided(stocked(state, ['Fuel']))).not.toContain(GATEKEEPERS)
  })

  it('its resources are ones its holder has, for a rival\'s Keeper\'s Trust against a raid', () => {
    // The official FAQ on Keeper's Trust: a player has the resources on cards. Yellow raids red,
    // who holds Keeper's Trust with Keeper declared, and holds no resource in a slot itself.
    let state = holding(holding(traded(), 'yellow', []), 'red', ['Relic', 'Fuel'])
    state = {
      ...state,
      lores: { ...state.lores, red: [...(state.lores['red'] ?? []), KEEPERS_TRUST] },
      declared: [...state.declared, { ambition: 'Keeper', marker: { high: 6, low: 3 }, round: 0 }],
    }
    const raided = (s: GameState): string[] =>
      asked(
        run(raider(s, 'yellow', '2-Arrow'), {
          type: 'battle/finish',
          ctx: { faction: 'yellow', system: '2-Arrow', enemy: 'red', self: 0, intercepted: 0,
                 ships: 0, buildings: 0, keys: 4, razed: false, then: STOP },
        }),
      )
        .filter((a) => a.type === 'battle/raid-take' && a['kind'] === 'resource')
        .map((a) => parseResourceToken(String(a['target'])).resource)
        .sort()
    expect(raided(stocked(state, []))).toEqual(['Fuel', 'Relic'])
    expect(raided(stocked(state, ['Relic']))).toEqual(['Fuel'])
    expect(raided(stocked(state, ['Fuel']))).toEqual(['Relic'])
  })
})

// --- the Fate Crisis ---------------------------------------------------------------------------

/** The kinds of stop an event's Crises make, from the dice on, and the state they end in. */
function crisesFrom(state: GameState): { steps: EventStep[]; end: RuleResult } {
  let r = run(rolled(state), { type: 'campaign/crises', then: STOP })
  const steps: EventStep[] = []
  for (let i = 0; i < 40 && !stopped(r); i++) {
    const on = asked(r).find((a) => a.type === EVENT_CONTINUE)
    if (on === undefined) {
      // A Vox card's own question: its first answer.
      r = advance(r.state, asked(r)[0]!, registry)
      continue
    }
    steps.push(campaignState(r.state).step!)
    r = advance(r.state, on, registry)
  }
  return { steps, end: r }
}

describe('the Merchant League\'s Crisis', () => {
  it('is a Fate Crisis: after the Blight\'s and before the Court\'s, a stop of its own', () => {
    const state = stocked(traded(), ['Fuel', 'Psionic'])
    const { steps, end } = crisesFrom(state)
    const kinds = steps.map((s) => s.kind)
    const fate = kinds.indexOf('fate')
    expect(fate).toBeGreaterThanOrEqual(0)
    expect(kinds.lastIndexOf('blight')).toBeLessThan(fate)
    expect(kinds.indexOf('court') === -1 || kinds.indexOf('court') > fate).toBe(true)
    expect(steps[fate]).toEqual({
      kind: 'fate',
      card: MERCHANT_LEAGUE,
      holder: 'yellow',
      at: 1,
      of: 1,
      lines: ['Merchant League: a crisis, and yellow discarded Fuel, Psionic from it'],
    })
    expect(stopped(end)).toBe(true)
  })

  it('discards every resource on the card to the supply, and nothing else', () => {
    const state = holding(stocked(traded(), ['Fuel', 'Psionic', 'Relic']), 'yellow', ['Material', 'Weapon'])
    const supplied = supplyOf(state.resources, 'Relic').length
    const { end } = crisesFrom(state)
    expect(league(end.state)).toEqual([])
    expect(held(end.state, 'yellow')).toEqual(['Material', 'Weapon'])
    expect(supplyOf(end.state.resources, 'Relic').length).toBe(supplied + 1)
    expect(total(end.state)).toBe(total(state))
  })

  it('stops even with nothing on the card, and says so', () => {
    const { steps } = crisesFrom(traded())
    expect(steps.find((s) => s.kind === 'fate')).toMatchObject({
      lines: ['Merchant League: a crisis, and yellow had no resources on it'],
    })
  })

  it('the stop on the dice says it is coming, and whose card it is', () => {
    const dice = pauseOnRoll(rolled(traded()), 'event', STOP)
    expect(campaignState(dice.state).step).toMatchObject({ kind: 'roll', fate: [{ card: MERCHANT_LEAGUE, holder: 'yellow' }] })
    // Without the Magnate there is no Fate Crisis.
    const plain = afterSetup(5, 3, NO_MAGNATE).state
    expect(campaignState(pauseOnRoll(rolled(plain), 'event', STOP).state).step).toMatchObject({ kind: 'roll', fate: [] })
    expect(crisesFrom(plain).steps.some((s) => s.kind === 'fate')).toBe(false)
  })

  it('the player who rolled sends it on', () => {
    const state = rolled(stocked(traded(), ['Fuel']), 'blue')
    let r = run(state, { type: 'campaign/fate-crises', at: 1, of: 1, then: STOP })
    expect(askedOf(r)).toBe('blue')
    expect(labels(r)).toEqual(['Continue'])
    expect(prompt(r)).toBe('The Fate Crisis: Merchant League')
    r = advance(r.state, asked(r)[0]!, registry)
    expect(stopped(r)).toBe(true)
    expect(campaignState(r.state).step).toBeUndefined()
  })
})

// --- the objective, in a Summit ----------------------------------------------------------------

describe('the Merchant League lost to a Fuel Outrage', () => {
  const discarded = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.discard())

  it('discards the card, and its resources go back to the supply with it', () => {
    const state = holding(stocked(traded(), ['Fuel', 'Relic']), 'yellow', ['Fuel', 'Material'])
    const fuel = supplyOf(state.resources, 'Fuel').length
    const relic = supplyOf(state.resources, 'Relic').length
    const next = provokeOutrage(state, 'yellow', 'Fuel')
    expect(hasGuild(next, 'yellow', MERCHANT_LEAGUE)).toBe(false)
    expect(discarded(next)).toContain(MERCHANT_LEAGUE)
    expect(league(next)).toEqual([])
    // The Fuel in a slot is discarded by the Outrage; the Fuel and Relic on the card leave with it.
    expect(held(next, 'yellow')).toEqual(['Material'])
    expect(supplyOf(next.resources, 'Fuel').length).toBe(fuel + 2)
    expect(supplyOf(next.resources, 'Relic').length).toBe(relic + 1)
    expect(total(next)).toBe(total(state))
    expect(next.log.slice(-2)).toEqual([
      'yellow lost Merchant League to the outrage',
      "yellow's Fuel, Relic on the Merchant League went back to the supply",
    ])
  })

  it('another Outrage leaves the card and its frozen resources alone', () => {
    const state = holding(stocked(traded(), ['Fuel', 'Relic']), 'yellow', ['Relic'])
    const next = provokeOutrage(state, 'yellow', 'Relic')
    expect(hasGuild(next, 'yellow', MERCHANT_LEAGUE)).toBe(true)
    expect(league(next)).toEqual(['Fuel', 'Relic'])
    expect(held(next, 'yellow')).toEqual([])
    expect(CAMPAIGN_HOOKS.alsoHolds!(next, 'yellow', 'Relic')).toBe(1)
  })

  it('with nothing on the card, only the card goes', () => {
    const next = provokeOutrage(traded(), 'yellow', 'Fuel')
    expect(discarded(next)).toContain(MERCHANT_LEAGUE)
    expect(next.log.at(-1)).toBe('yellow lost Merchant League to the outrage')
  })
})

describe('Close Deals with Rivals', () => {
  it('a rival giving the Magnate a resource advances it 2', () => {
    const state = holding(holding(traded(), 'red', ['Relic']), 'yellow', [])
    const r = deal(negotiating(state), 'red', 'yellow', 'red gives yellow Relic')
    expect(marker(r)).toBe(8)
    expect(held(r.state, 'yellow')).toEqual(['Relic'])
    expect(r.state.log).toContain('yellow advanced their objective 2 for Relic from red: 8 to go')
  })

  it('a rival promising the Magnate a Favor advances it 2, and so does a Favor of a third player', () => {
    const promised = deal(negotiating(traded()), 'red', 'yellow', 'red promises yellow a Favor')
    expect(marker(promised)).toBe(8)
    expect(favors(promised.state, 'yellow', 'red')).toBe(1)

    const handed = deal(negotiating(owed(traded(), 'red', 'blue')), 'red', 'yellow', 'red gives yellow a Favor of blue')
    expect(marker(handed)).toBe(8)
    expect(handed.state.log).toContain('yellow advanced their objective 2 for a Favor of blue from red: 8 to go')
  })

  it('a deal of several gifts advances it 2 for each, whoever drew the deal up', () => {
    const state = holding(holding(traded(), 'red', ['Relic', 'Fuel']), 'yellow', [])
    const r = deal(negotiating(state, 'yellow'), 'yellow', 'red', 'red gives yellow Relic', 'red gives yellow Fuel', 'red promises yellow a Favor')
    expect(marker(r)).toBe(4)
  })

  it('the Magnate\'s own Favor handed back is no Favor given, and other actions are worth nothing', () => {
    const state = owed(traded(), 'red', 'yellow')
    const r = deal(negotiating(state), 'red', 'yellow', 'red returns a Favor to yellow')
    expect(marker(r)).toBe(10)
    const invited = deal(negotiating(traded()), 'red', 'yellow', 'red promises yellow a Favor')
    expect(marker(invited)).toBe(8)
  })

  it('not for one the Magnate gave that rival during this Summit: a Relic handed back', () => {
    const state = holding(holding(traded(), 'red', []), 'yellow', ['Relic'])
    let r = deal(negotiating(state, 'yellow'), 'yellow', 'red', 'yellow gives red Relic')
    expect(marker(r)).toBe(10)
    r = floorTo(r, 'red')
    r = deal(r, 'red', 'yellow', 'red gives yellow Relic')
    expect(marker(r)).toBe(10)
    // Yellow's gift is used up, and red's gift back is kept as one of red's.
    expect(campaignState(r.state).summit!.given).toEqual(['red>yellow:resource:Relic'])
  })

  it('a Relic passed to and fro is worth 2 once, whoever gave it first', () => {
    // Red gives first. Each time yellow hands it back, the Relic red gives next is one yellow
    // gave them.
    const state = holding(holding(traded(), 'red', ['Relic']), 'yellow', [])
    const toAndFro = ['red gives yellow Relic', 'yellow gives red Relic']
    const r = deal(negotiating(state, 'yellow'), 'yellow', 'red', ...toAndFro, ...toAndFro, ...toAndFro, 'red gives yellow Relic')
    expect(marker(r)).toBe(8)
    expect(held(r.state, 'yellow')).toEqual(['Relic'])
  })

  it('a Favor promised, handed back and promised again is worth 2 once', () => {
    const toAndFro = ['red promises yellow a Favor', 'yellow returns a Favor to red']
    const r = deal(negotiating(traded(), 'yellow'), 'yellow', 'red', ...toAndFro, ...toAndFro, 'red promises yellow a Favor')
    expect(marker(r)).toBe(8)
    expect(favors(r.state, 'yellow', 'red')).toBe(1)
  })

  it('only as many as were given: a second Relic back is a gift of its own', () => {
    const state = holding(holding(traded(), 'red', ['Relic']), 'yellow', ['Relic'])
    const r = deal(negotiating(state, 'yellow'), 'yellow', 'red', 'yellow gives red Relic', 'red gives yellow Relic', 'red gives yellow Relic')
    expect(marker(r)).toBe(8)
  })

  it('a gift back of another type, or from another rival, still counts', () => {
    const state = holding(holding(traded(), 'red', ['Fuel']), 'yellow', ['Relic'])
    let r = deal(negotiating(state, 'yellow'), 'yellow', 'red', 'yellow gives red Relic', 'red gives yellow Fuel')
    expect(marker(r)).toBe(8)
    const blue = holding(holding(holding(traded(), 'red', []), 'blue', ['Relic']), 'yellow', ['Relic'])
    r = deal(negotiating(blue, 'yellow'), 'yellow', 'red', 'yellow gives red Relic')
    r = floorTo(r, 'blue')
    r = deal(r, 'blue', 'yellow', 'blue gives yellow Relic')
    expect(marker(r)).toBe(8)
  })

  it('a Favor returned to its rival and promised back is worth nothing', () => {
    const state = owed(traded(), 'yellow', 'red')
    const r = deal(negotiating(state, 'yellow'), 'yellow', 'red', 'yellow returns a Favor to red', 'red promises yellow a Favor')
    expect(marker(r)).toBe(10)
    expect(favors(r.state, 'yellow', 'red')).toBe(1)
  })

  it('a gift forced in the Call to Order does not advance it, and handed back it is worth nothing', () => {
    // Red forces yellow to give a Relic, then gives one back in the Negotiations.
    let state = holding(holding(traded(), 'red', []), 'yellow', ['Relic'])
    state = owed(state, 'red', 'yellow', 4)
    let r = forcing(run(state, { type: 'campaign/summit-call', faction: 'red', then: STOP }), 'yellow', 'Relic')
    expect(held(r.state, 'red')).toEqual(['Relic'])
    r = choose(r, 'Open the Negotiations')
    r = deal(r, 'red', 'yellow', 'red gives yellow Relic')
    expect(marker(r)).toBe(10)

    // Red forced to give yellow a Relic in yellow's Call to Order: no Negotiation, no advance.
    let other = holding(holding(traded(), 'red', ['Relic']), 'yellow', [])
    other = owed(other, 'yellow', 'red', 4)
    const o = forcing(run(other, { type: 'campaign/summit-call', faction: 'yellow', then: STOP }), 'red', 'Relic')
    expect(marker(o)).toBe(10)
    expect(held(o.state, 'yellow')).toEqual(['Relic'])
  })

  it('in a deal of three, counts what each rival gives the Magnate, and nothing the two give each other', () => {
    const state = holding(traded(), 'red', ['Relic'])
    const three = chooseAll(
      floorTo(negotiating(state), 'red'),
      'Offer yellow a deal',
      'Bring blue into the deal',
      'red gives yellow Relic',
      'blue promises yellow a Favor',
      'red promises blue a Favor',
      'Offer the deal to yellow and blue',
      'Accept the deal',
      'Accept the deal',
    )
    expect(marker(settled(three))).toBe(6)
  })

  it('a gift to a player who is not the Magnate moves no marker', () => {
    const state = holding(holding(traded(), 'yellow', ['Relic']), 'red', [])
    const r = deal(negotiating(state, 'yellow'), 'yellow', 'red', 'yellow gives red Relic')
    expect(campaignState(r.state).objectives).toEqual(campaignState(state).objectives)
  })

  it('in Act II, where a kept Magnate has another objective card, a gift moves no marker', () => {
    const state = { ...holding(traded(), 'red', ['Relic']), act: 2 }
    const r = deal(negotiating(state), 'red', 'yellow', 'red gives yellow Relic')
    expect(held(r.state, 'yellow')).toContain('Relic')
    expect(marker(r)).toBe(10)
  })

  it('stops at 0, where the objective is complete', () => {
    const state = holding(withCampaignState(traded(), { objectives: { yellow: 1 } }), 'red', ['Relic'])
    const r = deal(negotiating(state), 'red', 'yellow', 'red gives yellow Relic')
    expect(marker(r)).toBe(0)
    expect(r.state.log).toContain('yellow completed their objective')
  })
})

describe('Export to the Galactic Core', () => {
  /** The Negotiations open with the floor the Magnate's, holding `resources`. */
  const atFloor = (resources: readonly Resource[], state = traded()): RuleResult =>
    negotiating(holding(state, 'yellow', resources), 'yellow')

  it('is offered at the Magnate\'s floor while three resources are held', () => {
    expect(labels(atFloor(['Relic', 'Fuel', 'Fuel']))).toContain('Export 3 resources to the Galactic Core')
    expect(labels(atFloor(['Relic', 'Fuel']))).not.toContain('Export 3 resources to the Galactic Core')
  })

  it('a Golem in a slot is not a resource, so two and a Golem are not three', () => {
    const state = holding(traded(), 'yellow', ['Relic', 'Fuel'])
    const golem = golemToken('warrior')
    const slot = ResourceSlot.citySlot('yellow', 2)
    const resources = state.resources.at.has(golem)
      ? move(state.resources, golem, slot)
      : place(state.resources, [golem], slot)
    const r = negotiating({ ...state, resources }, 'yellow')
    expect(contentsOf(r.state.resources, slot)).toEqual([golem])
    expect(labels(r)).not.toContain('Export 3 resources to the Galactic Core')
  })

  it('not to a rival, nor once the objective is complete', () => {
    const rival = negotiating(holding(traded(), 'red', ['Relic', 'Fuel', 'Fuel']), 'red')
    expect(labels(rival)).not.toContain('Export 3 resources to the Galactic Core')
    const done = atFloor(['Relic', 'Fuel', 'Fuel'], withCampaignState(traded(), { objectives: { yellow: 0 } }))
    expect(labels(done)).not.toContain('Export 3 resources to the Galactic Core')
  })

  it('not in Act II, as Export is on Act I\'s objective card', () => {
    expect(labels(atFloor(['Relic', 'Fuel', 'Fuel'], { ...traded(), act: 2 }))).not.toContain('Export 3 resources to the Galactic Core')
  })

  it('the Merchant League\'s resources are frozen and cannot be exported', () => {
    const r = atFloor(['Relic', 'Fuel'], stocked(traded(), ['Relic', 'Relic', 'Relic']))
    expect(labels(r)).not.toContain('Export 3 resources to the Galactic Core')
  })

  it('discards the three chosen together, advances it 2, and leaves the floor with the Magnate', () => {
    const r = atFloor(['Relic', 'Fuel', 'Fuel', 'Material'])
    const quiet = campaignState(r.state).summit!.quiet
    let e = choose(r, 'Export 3 resources to the Galactic Core')
    expect(prompt(e)).toBe('Export to the Galactic Core: choose 3 more resources to discard')
    expect(labels(e)).toEqual(['Discard Material', 'Discard Fuel', 'Discard Relic', 'Back'])
    e = choose(e, 'Discard Fuel')
    expect(prompt(e)).toBe('Export to the Galactic Core: choose 2 more resources to discard (chosen: Fuel)')
    e = choose(e, 'Discard Fuel')
    // Both Fuels chosen: no more is offered.
    expect(labels(e)).toEqual(['Discard Material', 'Discard Relic', 'Back'])
    expect(held(e.state, 'yellow')).toEqual(['Fuel', 'Fuel', 'Material', 'Relic'])
    e = choose(e, 'Discard Relic')
    expect(held(e.state, 'yellow')).toEqual(['Material'])
    expect(marker(e)).toBe(8)
    expect(e.state.log.slice(-2)).toEqual([
      'yellow exported Fuel, Fuel, Relic to the Galactic Core',
      'yellow advanced their objective 2 for exporting to the Galactic Core: 8 to go',
    ])
    expect(askedOf(e)).toBe('yellow')
    expect(prompt(e)).toBe('The Summit: you have the floor')
    expect(campaignState(e.state).summit!.quiet).toBe(quiet)
    expect(total(e.state)).toBe(total(r.state))
  })

  it('may be exported again, and backed out of before the third with nothing discarded', () => {
    let r = atFloor(['Relic', 'Fuel', 'Fuel', 'Material'])
    r = chooseAll(r, 'Export 3 resources to the Galactic Core', 'Discard Relic', 'Discard Fuel', 'Back')
    expect(held(r.state, 'yellow')).toHaveLength(4)
    expect(marker(r)).toBe(10)
    expect(prompt(r)).toBe('The Summit: you have the floor')
    r = chooseAll(r, 'Export 3 resources to the Galactic Core', 'Discard Relic', 'Discard Fuel', 'Discard Fuel')
    // Three more, and the floor asked again with them.
    r = advance(holding(r.state, 'yellow', ['Material', 'Psionic', 'Weapon']), { type: 'campaign/summit-floor', faction: 'yellow', then: STOP }, registry)
    r = chooseAll(r, 'Export 3 resources to the Galactic Core', 'Discard Material', 'Discard Psionic', 'Discard Weapon')
    expect(marker(r)).toBe(6)
    expect(held(r.state, 'yellow')).toEqual([])
  })

  it('refuses an export outside the Negotiations, or of what is not held', () => {
    const state = holding(traded(), 'yellow', ['Relic', 'Fuel', 'Fuel'])
    const order = run(state, { type: 'campaign/summit-call', faction: 'yellow', then: STOP })
    expect(() =>
      advance(order.state, { type: 'campaign/summit-export', faction: 'yellow', picked: [], then: STOP }, registry),
    ).toThrow('yellow cannot export to the Galactic Core')
    const open = negotiating(state, 'yellow')
    expect(() =>
      advance(open.state, { type: 'campaign/summit-export', faction: 'yellow', picked: ['Relic', 'Relic'], then: STOP }, registry),
    ).toThrow('yellow does not hold that much Relic')
  })
})

describe('Transfer Asset off the Merchant League', () => {
  it('its holder may give a rival one of its resources, which lands unfrozen in their slots', () => {
    const state = holding(holding(stocked(traded(), ['Relic', 'Psionic']), 'yellow', []), 'red', [])
    const offered = itemsFrom(state, 'yellow', 'red').filter((i) => i.kind === 'resource')
    expect(offered).toEqual([
      { kind: 'resource', from: 'yellow', to: 'red', resource: 'Relic', league: true },
      { kind: 'resource', from: 'yellow', to: 'red', resource: 'Psionic', league: true },
    ])
    const r = deal(negotiating(state, 'yellow'), 'yellow', 'red', 'yellow gives red Relic from the Merchant League')
    expect(league(r.state)).toEqual(['Psionic'])
    expect(held(r.state, 'red')).toEqual(['Relic'])
    // Given back from red's slots, it is one the Magnate gave red: worth nothing.
    const back = deal(floorTo(r, 'red'), 'red', 'yellow', 'red gives yellow Relic')
    expect(marker(back)).toBe(10)
  })

  it('a rival forcing it costs 1 Favor, whatever the slot', () => {
    const state = owed(stocked(traded(), ['Relic']), 'red', 'yellow')
    expect(forceCost(state, { kind: 'resource', from: 'yellow', to: 'red', resource: 'Relic', league: true })).toBe(1)
    const r = forcing(run(state, { type: 'campaign/summit-call', faction: 'red', then: STOP }), 'yellow', 'Relic', true)
    expect(league(r.state)).toEqual([])
    expect(held(r.state, 'red')).toContain('Relic')
  })

  it('is the card holder\'s only: a rival with nothing in slots has nothing to give', () => {
    const state = holding(stocked(traded(), ['Relic']), 'red', [])
    expect(itemsFrom(state, 'red', 'yellow').filter((i) => i.kind === 'resource')).toEqual([])
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

/** A player who answers at random, calls most Summits, deals in them, and exports when it can. */
function trader(ask: { actions: readonly Action[] }, seed: number, i: number): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const any = (list: readonly Action[]): Action => list[roll(list.length, 3)]!

  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return roll(4, 1) === 0 ? of('action/skip')[0]! : call
  const open = of('campaign/summit-negotiate')[0]
  if (open !== undefined) return open
  const exporting = of('campaign/summit-export')
  if (exporting.length > 0 && exporting.some((a) => (a['picked'] as readonly string[]).length > 0)) return any(exporting)
  const pass = of('campaign/summit-pass')[0]
  if (pass !== undefined) {
    if (exporting.length > 0 && roll(2, 9) === 0) return exporting[0]!
    return roll(2, 5) === 0 ? any(of('campaign/summit-deal')) : pass
  }
  const drop = of('campaign/summit-drop')[0]
  if (drop !== undefined) {
    const adds = of('campaign/summit-add')
    const propose = of('campaign/summit-propose')[0]
    const sized = ask.actions.filter((a) => a.type === 'campaign/summit-unadd').length > 0
    if (adds.length > 0 && (!sized || roll(3, 6) !== 0)) return any(adds)
    return propose ?? drop
  }
  const accept = of('campaign/summit-accept')[0]
  if (accept !== undefined) return roll(4, 7) === 0 ? of('campaign/summit-refuse')[0]! : accept

  // Lean on the card: gain when it offers, and declare when a declaration is offered.
  const gain = of('campaign/league-gain')
  if (gain.length > 0) return any(gain)
  const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
  const pool = roll(5, 8) !== 0 && real.length > 0 ? real : ask.actions
  return (
    of('campaign/mirror')[0] ??
    (roll(3, 10) === 0 ? of('ambition/declare')[0] : undefined) ??
    pool[(seed * 7 + i * 13) % pool.length]!
  )
}

describe('whole games with a Magnate', () => {
  it('the marker only moves down and only in a Summit, every token is somewhere, and every save replays', () => {
    const seen = { gained: 0, exported: 0, gifts: 0, crises: 0, given: 0 }

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 10; seed++) {
        const magnate = SEATS[seed % players]!
        const fates = { [magnate]: 'magnate' as const }
        const o = options(players, seed, fates)
        let r = afterSetup(seed, players, fates)
        let now = MAGNATE_OBJECTIVE[players]!
        const census = (state: GameState): string => [...state.resources.at.keys()].sort().join(',')
        const all = census(r.state)

        for (let i = 0; i < 9000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const chosen = trader(ask, seed, i)
          if (chosen.type === 'campaign/league-gain') seen.gained += 1
          r = applyExternal(r, chosen, registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's

          const { state } = r
          const campaign = campaignState(state)
          // Every token is somewhere, once: the card's pile is one of the places.
          expect(census(state)).toBe(all)
          // Every player has a marker. The Magnate's never climbs, and moves only in a Summit.
          expect(Object.keys(campaign.objectives).sort()).toEqual([...state.factions].sort())
          const at = objectiveOf(state, magnate)!
          expect(at).toBeLessThanOrEqual(now)
          expect(at).toBeGreaterThanOrEqual(0)
          if (at < now) expect(campaign.summit?.stage).toBe('negotiations')
          now = at
          // The card's resources are its holder's: with no holder, the card is gone and so are they.
          const holders = state.factions.filter((f) => hasGuild(state, f, MERCHANT_LEAGUE))
          expect(holders.length).toBeLessThanOrEqual(1)
          if (campaign.summit !== undefined) seen.given = Math.max(seen.given, campaign.summit.given.length)
        }
        expect(actOneOver(r), `${players}p seed ${seed}`).toBe(true)

        for (const line of r.state.log) {
          if (line.endsWith('to the Galactic Core') && line.includes(' exported ')) seen.exported += 1
          if (/advanced their objective 2 for .+ from \w+:/.test(line) || /for a Favor \w+ promised/.test(line)) seen.gifts += 1
          if (line.startsWith('Merchant League: a crisis')) seen.crises += 1
        }

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    }

    // The games reach every part of the fate.
    expect(seen.gained).toBeGreaterThan(10)
    expect(seen.exported).toBeGreaterThan(3)
    expect(seen.gifts).toBeGreaterThan(10)
    expect(seen.crises).toBeGreaterThan(3)
    expect(seen.given).toBeGreaterThan(0)
  })
})
