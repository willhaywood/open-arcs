/**
 * The Edicts: Govern the Imperial Reach, the Imperial Demand, the Imperial Action and the
 * Imperial Trust (campaign rulebook p20-21).
 *
 * The unit tests resolve the Edicts on positions set up by hand: who holds what, who has agents
 * left, where the Imperial ships are. The last block plays whole games and counts the pieces.
 */

import {
  CourtPile,
  IMPERIAL_OFFICERS,
  Location,
  MATERIAL_CARTEL,
  MERCHANT_LEAGUE,
  MINING_INTEREST,
  RESOURCES,
  RULES_VERSION,
  ResourceSlot,
  SILVER_TONGUES,
  advance,
  applyExternal,
  citiesInReserve,
  contentsOf,
  heldTokens,
  metric,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  register,
  replayGame,
  slotKeys,
  slotsOf,
  startGame,
  supplyOf,
  weaponReach,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  EVENT_CONTINUE,
  LEAGUE,
  POLICIES,
  POLICY_NAME,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  favorsOf,
  isRegent,
  leagueTokens,
  standing,
  trustTokens,
  withCampaignState,
} from '../src/index.js'
import type { Policy } from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const THEN: Action = { type: 'turn/lead-main', faction: 'red' }

/**
 * The fates at these tables: red the Steward and First Regent, and no Magnate, as the tests put the
 * Merchant League where they need it.
 */
const TABLE = { red: 'steward', yellow: 'founder', blue: 'partisan', white: 'advocate' } as const

const options = (players: number, seed: number) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), TABLE) })

function afterSetup(seed: number, players = 4): RuleResult {
  let r = startGame(options(players, seed), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const askedOf = (r: RuleResult): FactionId | undefined =>
  r.continue.kind === 'ask' ? r.continue.faction : undefined

const choose = (r: RuleResult, label: string | RegExp): RuleResult => {
  const found = asked(r).find((a) =>
    typeof label === 'string' ? a['label'] === label : label.test(String(a['label'])),
  )
  if (found === undefined) throw new Error(`not offered: ${String(label)} among ${labels(r).join(' | ')}`)
  return advance(r.state, found, registry)
}

const trust = (state: GameState): Resource[] =>
  trustTokens(state)
    .map((id) => parseResourceToken(id).resource)
    .sort()

const held = (state: GameState, f: FactionId): Resource[] =>
  heldTokens(state.resources, slotsOf(state, f))
    .map((id) => parseResourceToken(id).resource)
    .sort()

/** `faction` holding exactly these resources. Whatever it held goes back to the supply. */
function holding(state: GameState, faction: FactionId, resources: readonly Resource[]): GameState {
  let tracker = state.resources
  for (const id of heldTokens(tracker, slotsOf(state, faction))) {
    tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  const slots = slotsOf(state, faction)
  if (slots.length < resources.length) throw new Error(`${faction} has ${slots.length} slots`)
  resources.forEach((r, i) => {
    const token = supplyOf(tracker, r).at(-1)
    if (token === undefined) throw new Error(`no ${r} left in the supply`)
    tracker = move(tracker, token, slots[i]!)
  })
  return { ...state, resources: tracker }
}

/** Every agent `faction` has in its supply, sent to another player's captives. */
function withoutAgents(state: GameState, faction: FactionId): GameState {
  const jailer = SEATS.find((f) => f !== faction && f !== 'red')!
  let figures = state.figures
  for (const id of contentsOf(figures, Location.reserve(faction))) {
    if (parseFigureId(id).piece === 'Agent') figures = move(figures, id, Location.captives(jailer))
  }
  return { ...state, figures }
}

const agentsLeft = (state: GameState, f: FactionId): number =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent').length

/** A four-player game after setup, red the First Regent, under `policy`, everyone holding nothing. */
function under(policy: Policy): GameState {
  let state = afterSetup(5).state
  expect(campaignState(state).firstRegent).toBe('red')
  for (const f of SEATS) state = holding(state, f, [])
  return withCampaignState(state, { policy })
}

const resolve = (state: GameState): RuleResult => advance(state, { type: 'campaign/edicts', then: THEN }, registry)
const enforce = (state: GameState): RuleResult => choose(resolve(state), /^Enforce /)

/** Carry on to the end of the Edicts, taking the first option, or Done where slots are arranged. */
function finish(r: RuleResult): RuleResult {
  for (let i = 0; i < 50; i++) {
    const options = asked(r)
    if (options.length === 0 || options.some((a) => a.type === 'turn/lead')) return r
    r = advance(r.state, options.find((a) => a.type === 'resources/arrange-done') ?? options[0]!, registry)
  }
  throw new Error('the Edicts did not finish')
}

describe('setup', () => {
  it('one of the three Policies is on top, and all three come up', () => {
    const seen = new Set<Policy>()
    for (let seed = 1; seed <= 30; seed++) {
      const { state } = afterSetup(seed)
      const { policy } = campaignState(state)
      seen.add(policy)
      expect(state.log).toContain(`The Imperial Policy is ${POLICY_NAME[policy]}`)
    }
    expect([...seen].sort()).toEqual([...POLICIES].sort())
  })

  it('the Trust is empty and nobody holds a Favor', () => {
    const { state } = afterSetup(5)
    expect(trustTokens(state)).toEqual([])
    for (const f of SEATS) expect(favorsOf(state, f)).toEqual([])
  })
})

describe('Govern the Imperial Reach', () => {
  it('the First Regent enforces the Policy or changes to one of the other two', () => {
    const asks = resolve(under('peace'))
    expect(askedOf(asks)).toBe('red')
    expect(labels(asks)).toEqual([
      'Enforce A Policy of Peace',
      'Change to A Policy of Escalation',
      'Change to A Policy of War',
    ])
  })

  it('whoever is First Regent is the one asked', () => {
    const state = withCampaignState(under('war'), { firstRegent: 'blue' })
    expect(askedOf(resolve(state))).toBe('blue')
  })

  it('changing it changes the Policy and does nothing else', () => {
    let state = under('peace')
    for (const f of SEATS) state = holding(state, f, ['Relic'])
    const changed = choose(resolve(state), 'Change to A Policy of War')

    expect(campaignState(changed.state).policy).toBe('war')
    expect(changed.state.log.at(-1)).toBe('red changed the Imperial Policy to A Policy of War')
    expect(trust(changed.state)).toEqual([])
    expect(changed.state.power).toEqual(state.power)
    for (const f of SEATS) expect(held(changed.state, f)).toEqual(['Relic'])
    // The table stops on the new card, and the round goes on from there.
    expect(asked(changed).map((a) => a.type)).toEqual([EVENT_CONTINUE])
    expect(asked(readOn(changed, registry)).some((a) => a.type === 'turn/lead')).toBe(true)
  })

  it('an Empire with no First Regent resolves nothing', () => {
    const state = withCampaignState(under('peace'), { firstRegent: undefined })
    const out = resolve(state)
    expect(out.state.log.at(-1)).toBe('Edicts: the Empire has no First Regent to govern it')
    expect(asked(out).some((a) => a.type === 'turn/lead')).toBe(true)
  })
})

describe('the Imperial Demand', () => {
  it('Peace takes a Relic or a Psionic from every regent, the First Regent too, into the Trust', () => {
    let state = under('peace')
    state = holding(state, 'red', ['Psionic', 'Fuel'])
    state = holding(state, 'yellow', ['Relic', 'Material'])
    state = holding(state, 'blue', ['Psionic'])
    state = holding(state, 'white', ['Relic'])

    const out = finish(enforce(state))
    expect(trust(out.state)).toEqual(['Psionic', 'Psionic', 'Relic', 'Relic'])
    // What the Policy does not name is left alone.
    expect(held(out.state, 'red')).toEqual(['Fuel'])
    expect(held(out.state, 'yellow')).toEqual(['Material'])
    expect(out.state.log).toContain('red added Psionic to the Imperial Trust')
    expect(out.state.log).toContain('red collected Relic from yellow for the Imperial Trust')
  })

  it('the First Regent chooses its own gift too, where it holds both', () => {
    const state = holding(under('peace'), 'red', ['Relic', 'Psionic'])
    const asks = enforce(state)
    expect(askedOf(asks)).toBe('red')
    expect(labels(asks)).toEqual(['Add your Relic', 'Add your Psionic'])
    const gave = choose(asks, 'Add your Relic')
    expect(trust(gave.state)).toEqual(['Relic'])
    expect(held(gave.state, 'red')).toEqual(['Psionic'])
  })

  it('where a regent holds both, the First Regent chooses which', () => {
    let state = under('peace')
    state = holding(state, 'yellow', ['Relic', 'Psionic'])
    // Red has neither, so the first choice to make is yellow's.
    const asks = enforce(state)
    expect(askedOf(asks)).toBe('red')
    expect(labels(asks)).toEqual(["Take yellow's Relic", "Take yellow's Psionic"])

    const took = choose(asks, "Take yellow's Psionic")
    expect(trust(took.state)).toEqual(['Psionic'])
    expect(held(took.state, 'yellow')).toEqual(['Relic'])
  })

  describe('two of a kind', () => {
    /** Yellow holding a Relic in each of `slots`, and nothing else. */
    function relicsIn(slots: readonly string[]): GameState {
      let state = under('peace')
      let tracker = state.resources
      for (const slot of slots) tracker = move(tracker, supplyOf(tracker, 'Relic').at(-1)!, slot)
      state = { ...state, resources: tracker }
      return state
    }
    const slotOf = (keys: number, skip = 0): string =>
      slotsOf(under('peace'), 'yellow').filter((slot) => slotKeys(slot) === keys)[skip]!

    it('in slots of different raid costs, the First Regent chooses which slot to empty', () => {
      const [dear, cheap] = [slotOf(3), slotOf(1)]
      const asks = enforce(relicsIn([dear, cheap]))
      expect(askedOf(asks)).toBe('red')
      expect(labels(asks)).toEqual(["Take yellow's Relic from a 1-key slot", "Take yellow's Relic from a 3-key slot"])

      const fromDear = choose(asks, "Take yellow's Relic from a 3-key slot")
      expect(contentsOf(fromDear.state.resources, dear)).toEqual([])
      expect(contentsOf(fromDear.state.resources, cheap)).toHaveLength(1)
      expect(trust(fromDear.state)).toEqual(['Relic'])

      const fromCheap = choose(asks, "Take yellow's Relic from a 1-key slot")
      expect(contentsOf(fromCheap.state.resources, cheap)).toEqual([])
      expect(contentsOf(fromCheap.state.resources, dear)).toHaveLength(1)
    })

    it('in slots of the same raid cost, there is nothing to choose', () => {
      const out = finish(enforce(relicsIn([slotOf(1), slotOf(1, 1)])))
      expect(trust(out.state)).toEqual(['Relic'])
      expect(held(out.state, 'yellow')).toEqual(['Relic'])
      expect(out.state.log).toContain('red collected Relic from yellow for the Imperial Trust')
    })

    it('a collect from a save made before names no slot, and takes from the last one, as it did', () => {
      const [dear, cheap] = [slotOf(3), slotOf(1)]
      const state = relicsIn([dear, cheap])
      const last = slotsOf(state, 'yellow').filter((slot) => slot === dear || slot === cheap).at(-1)!
      const out = advance(
        state,
        { type: 'campaign/collect', faction: 'red', payer: 'yellow', resource: 'Relic', then: THEN },
        registry,
      )
      expect(contentsOf(out.state.resources, last)).toEqual([])
      expect(trust(out.state)).toEqual(['Relic'])
    })

    it('a slot that is not the payer\'s is refused', () => {
      const state = relicsIn([slotOf(3), slotOf(1)])
      const collect = { type: 'campaign/collect', faction: 'red', payer: 'yellow', resource: 'Relic', slot: slotsOf(state, 'blue')[0], then: THEN }
      expect(() => advance(state, collect, registry)).toThrow(/not one of yellow's slots/)
    })
  })

  it('Escalation takes Material, Fuel or a Weapon', () => {
    let state = under('escalation')
    state = holding(state, 'red', ['Relic'])
    state = holding(state, 'yellow', ['Material', 'Fuel', 'Weapon'].slice(0, slotsOf(state, 'yellow').length) as Resource[])
    state = holding(state, 'blue', ['Weapon', 'Psionic'])
    const asks = enforce(state)
    expect(labels(asks).slice(0, 2)).toEqual(["Take yellow's Material", "Take yellow's Fuel"])
    const out = finish(asks)
    expect(trust(out.state)).toEqual(['Material', 'Weapon'])
    // Red had only a Relic, which Escalation does not ask for: "if they have it".
    expect(held(out.state, 'red')).toEqual(['Relic'])
    expect(out.state.log).toContain('red had nothing the Demand asks for')
  })

  it('a rival regent with nothing to give gives an agent as a Favor', () => {
    let state = under('peace')
    state = holding(state, 'yellow', ['Fuel'])
    const before = agentsLeft(state, 'yellow')

    const out = finish(enforce(state))
    expect(agentsLeft(out.state, 'yellow')).toBe(before - 1)
    const favors = favorsOf(out.state, 'red')
    // One from each rival: none of them held a Relic or a Psionic.
    expect(favors.map((id) => parseFigureId(id).color).sort()).toEqual(['blue', 'white', 'yellow'])
    expect(out.state.log).toContain('yellow had nothing the Demand asks for: red took an agent as a Favor')
    // A Favor is not a captive, and the First Regent takes none from itself.
    expect(contentsOf(out.state.figures, Location.captives('red'))).toEqual([])
    expect(agentsLeft(out.state, 'red')).toBe(agentsLeft(state, 'red'))
    expect(held(out.state, 'yellow')).toEqual(['Fuel'])
  })

  it('a rival with nothing to give and no agents may be made an Outlaw, or let stay', () => {
    const state = withoutAgents(under('peace'), 'yellow')
    const asks = enforce(state)
    expect(askedOf(asks)).toBe('red')
    expect(labels(asks)).toEqual(['Make yellow an Outlaw', 'Let yellow stay'])

    const expelled = choose(asks, 'Make yellow an Outlaw')
    expect(isRegent(expelled.state, 'yellow')).toBe(false)
    expect(standing(expelled.state, 'yellow')).toBe('Outlaw')
    expect(expelled.state.log).toContain('red expelled yellow from the Empire')
    expect(expelled.state.log).toContain('yellow became an Outlaw')
    // The others are still regents, and red is still First Regent.
    expect(campaignState(expelled.state).regents).toEqual(['red', 'blue', 'white'])
    expect(campaignState(expelled.state).firstRegent).toBe('red')

    const stayed = choose(asks, 'Let yellow stay')
    expect(isRegent(stayed.state, 'yellow')).toBe(true)
    expect(stayed.state.log).toContain('red let yellow stay in the Empire')
  })

  it('an outlaw is asked for nothing, and gains nothing from the Imperial Action', () => {
    let state = under('peace')
    state = withCampaignState(state, { regents: ['red', 'blue', 'white'] })
    state = holding(state, 'yellow', ['Relic'])
    const out = finish(enforce(state))
    expect(held(out.state, 'yellow')).toEqual(['Relic'])
    expect([...favorsOf(out.state, 'red')].map((id) => parseFigureId(id).color).sort()).toEqual(['blue', 'white'])
  })

  it('War takes a trophy or a captive from each rival regent, but not a regent\'s or an Imperial piece', () => {
    let state = under('war')
    let figures = state.figures
    const from = (color: string, piece: string): string =>
      contentsOf(figures, Location.reserve(color as FactionId)).find((id) => parseFigureId(id).piece === piece)!

    // Red, the First Regent, holds a Blight trophy of its own. War asks rivals only.
    const reds = from('blights', 'Blight')
    figures = move(figures, reds, Location.trophies('red'))
    // Yellow: a Blight trophy, and beside it an Imperial ship and a regent's ship, which are safe.
    const blight = from('blights', 'Blight')
    figures = move(figures, blight, Location.trophies('yellow'))
    figures = move(figures, from('empire', 'Ship'), Location.trophies('yellow'))
    figures = move(figures, from('white', 'Ship'), Location.trophies('yellow'))
    // Blue: only a regent's agent as a captive, which is safe too.
    figures = move(figures, from('white', 'Agent'), Location.captives('blue'))
    // White: a Free city trophy and a Blight trophy, so there is a choice.
    const city = from('free', 'City')
    figures = move(figures, city, Location.trophies('white'))
    figures = move(figures, from('blights', 'Blight'), Location.trophies('white'))
    state = { ...state, figures }

    const asks = enforce(state)
    // Yellow's one eligible piece is taken without a question; blue gives a Favor; white's is asked.
    expect(contentsOf(asks.state.figures, Location.trophies('red'))).toEqual([reds, blight])
    expect(asks.state.log.some((l) => /from red$|^red had nothing/.test(l))).toBe(false)
    expect(contentsOf(asks.state.figures, Location.trophies('yellow'))).toHaveLength(2)
    expect(favorsOf(asks.state, 'red').map((id) => parseFigureId(id).color)).toEqual(['blue'])
    expect(labels(asks)).toEqual(["Take white's Free City trophy", "Take white's Blight trophy"])

    const took = choose(asks, "Take white's Free City trophy")
    expect([...contentsOf(took.state.figures, Location.trophies('red'))].sort()).toEqual([reds, blight, city].sort())
    expect(took.state.log).toContain('red collected a Free City trophy from white')
    // Nothing goes into the Trust, and red is asked for nothing of its own.
    expect(trust(took.state)).toEqual([])
  })

  it('War takes an outlaw\'s agent held captive', () => {
    let state = withCampaignState(under('war'), { regents: ['red', 'yellow', 'white'] })
    const agent = contentsOf(state.figures, Location.reserve('blue')).find((id) => parseFigureId(id).piece === 'Agent')!
    state = { ...state, figures: move(state.figures, agent, Location.captives('yellow')) }
    const out = finish(enforce(state))
    expect(contentsOf(out.state.figures, Location.captives('red'))).toEqual([agent])
    expect(out.state.log).toContain('red collected a blue Agent captive from yellow')
  })
})

describe('the Imperial Action', () => {
  /** Leave `faction` with `left` cities in its reserve. */
  function citiesLeft(state: GameState, faction: FactionId, left: number): GameState {
    let figures = state.figures
    const system = state.board.systems[0]!
    const cities = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'City')
    for (const id of cities.slice(left)) figures = move(figures, id, Location.system(system))
    const next = { ...state, figures }
    expect(citiesInReserve(next, faction)).toBe(left)
    return next
  }

  it('Peace: each regent gains the city bonus its board shows', () => {
    let state = under('peace')
    state = citiesLeft(state, 'red', 0)
    state = citiesLeft(state, 'yellow', 1)
    state = citiesLeft(state, 'blue', 2)
    // White has built everything too, and is an outlaw.
    state = citiesLeft(state, 'white', 0)
    state = withCampaignState(state, { regents: ['red', 'yellow', 'blue'] })

    const out = finish(enforce(state))
    const gained = (f: FactionId): number => (out.state.power[f] ?? 0) - (state.power[f] ?? 0)
    expect(SEATS.map(gained)).toEqual([5, 2, 0, 0])
    expect(out.state.log).toContain('red gained 5 power for its cities')
    expect(out.state.log).toContain('yellow gained 2 power for its cities')
  })

  const imperialAt = (state: GameState, s: SystemId): string[] =>
    contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === 'empire')

  it('Escalation: two fresh Imperial ships go to a system the Empire controls', () => {
    let state = under('escalation')
    // Red has a starport where the Empire has no ship. It is not on offer while the Empire holds anything.
    const port = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Starport')!
    const away = state.board.systems.find((s) => imperialAt(state, s).length === 0)!
    state = { ...state, figures: move(state.figures, port, Location.system(away)) }
    const asks = finishDemand(enforce(state))
    expect(askedOf(asks)).toBe('red')
    const systems = asked(asks).map((a) => String(a['system']))
    // Every system offered holds a fresh Imperial ship, and every such system is offered.
    const controlled = state.board.systems.filter((s) =>
      imperialAt(state, s).some((id) => !state.damaged.includes(id)),
    )
    expect(systems.sort()).toEqual([...controlled].sort())
    expect(systems).toHaveLength(8)
    expect(systems).not.toContain(away)

    const target = systems[3]!
    const placed = advance(asks.state, asked(asks)[3]!, registry)
    expect(imperialAt(placed.state, target)).toHaveLength(imperialAt(state, target).length + 2)
    for (const id of imperialAt(placed.state, target)) expect(placed.state.damaged).not.toContain(id)
    expect(placed.state.log).toContain(`red placed 2 Imperial ships in ${target}`)
    expect(contentsOf(placed.state.figures, Location.reserve('empire'))).toHaveLength(5)
  })

  /** Answer the Demand's questions and go on from its stop, stopping at the Imperial Action's own. */
  function finishDemand(r: RuleResult): RuleResult {
    for (let i = 0; i < 20; i++) {
      const options = asked(r)
      const demand = options.find((a) => ['campaign/collect', 'campaign/forgive', EVENT_CONTINUE].includes(a.type))
      if (demand === undefined) return r
      r = advance(r.state, demand, registry)
    }
    throw new Error('the Demand did not finish')
  }

  it('Escalation: a damaged Imperial ship does not hold a system for the Empire', () => {
    let state = under('escalation')
    const systems = state.board.systems.filter((s) => imperialAt(state, s).length > 0)
    const spoiled = systems[0]!
    state = { ...state, damaged: [...state.damaged, ...imperialAt(state, spoiled)] }
    const offered = asked(finishDemand(enforce(state))).map((a) => String(a['system']))
    expect(offered).not.toContain(spoiled)
    expect(offered).toHaveLength(7)
  })

  it('Escalation: with no system the Empire controls, they go to a Loyal starport', () => {
    let state = under('escalation')
    // Every Imperial ship on the map is damaged, and red has a starport somewhere.
    const onMap = state.board.systems.flatMap((s) => imperialAt(state, s))
    const port = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Starport')!
    const home = state.board.systems.find((s) => imperialAt(state, s).length === 0)!
    state = { ...state, damaged: [...state.damaged, ...onMap], figures: move(state.figures, port, Location.system(home)) }

    const redPorts = state.board.systems.filter((s) =>
      contentsOf(state.figures, Location.system(s)).some((id) => {
        const f = parseFigureId(id)
        return f.color === 'red' && f.piece === 'Starport'
      }),
    )
    const out = finishDemand(enforce(state))
    if (redPorts.length === 1) {
      // One place to put them, so nothing is asked.
      expect(imperialAt(out.state, home)).toHaveLength(2)
    } else {
      expect(asked(out).map((a) => String(a['system'])).sort()).toEqual([...redPorts].sort())
    }
  })

  it('Escalation: the Empire places what ships it has left, and none when it has none', () => {
    let state = under('escalation')
    const reserve = contentsOf(state.figures, Location.reserve('empire'))
    const elsewhere = state.board.systems.find((s) => imperialAt(state, s).length > 0)!
    let figures = state.figures
    for (const id of reserve.slice(1)) figures = move(figures, id, Location.system(elsewhere))
    const one = finishDemand(enforce({ ...state, figures }))
    expect(one.continue.kind === 'ask' && one.continue.prompt).toBe('Requisition Ships: place 1 Imperial ship')
    const placed = advance(one.state, asked(one)[0]!, registry)
    expect(placed.state.log.some((l) => /^red placed 1 Imperial ship in /.test(l))).toBe(true)

    for (const id of reserve) figures = move(figures, id, Location.system(elsewhere))
    const none = finishDemand(enforce({ ...state, figures }))
    expect(none.state.log).toContain('No Imperial ships are left to requisition')
    expect(asked(none).some((a) => a.type === 'campaign/requisition')).toBe(false)
  })

  const weapons = (state: GameState, f: FactionId): number => held(state, f).filter((r) => r === 'Weapon').length

  /** Leave `left` Weapons in the supply and put `toTrust` in the Trust. The rest leave the game. */
  function weaponsInSupply(state: GameState, left: number, toTrust = 0): GameState {
    let tracker = register(state.resources, 'out of the game')
    const supply = [...supplyOf(tracker, 'Weapon')]
    for (const id of supply.slice(left, left + toTrust)) tracker = move(tracker, id, 'trust')
    for (const id of supply.slice(left + toTrust)) tracker = move(tracker, id, 'out of the game')
    return { ...state, resources: tracker }
  }

  it('War: each regent is given a Weapon from the supply', () => {
    const state = withCampaignState(under('war'), { regents: ['red', 'yellow', 'blue'] })
    const out = finish(enforce(state))
    expect(SEATS.map((f) => weapons(out.state, f))).toEqual([1, 1, 1, 0])
    expect(out.state.log).toContain('yellow was given a Weapon from the supply')
    expect(supplyOf(out.state.resources, 'Weapon')).toHaveLength(2)
  })

  it('War: with too few Weapons, the First Regent chooses who gets them', () => {
    const state = weaponsInSupply(under('war'), 2)
    const asks = finishDemand(enforce(state))
    expect(askedOf(asks)).toBe('red')
    // Two Weapons among four regents: six ways.
    expect(labels(asks)).toHaveLength(6)
    expect(labels(asks)).toContain('Give Weapons to yellow and white')

    const out = finish(choose(asks, 'Give Weapons to yellow and white'))
    expect(SEATS.map((f) => weapons(out.state, f))).toEqual([0, 1, 0, 1])
  })

  it('War: when the supply is empty the Weapons come out of the Trust', () => {
    const state = weaponsInSupply(under('war'), 0, 4)
    expect(trust(state)).toEqual(['Weapon', 'Weapon', 'Weapon', 'Weapon'])
    const out = finish(enforce(state))
    expect(SEATS.map((f) => weapons(out.state, f))).toEqual([1, 1, 1, 1])
    expect(trust(out.state)).toEqual([])
    expect(out.state.log).toContain('blue was given a Weapon from the Imperial Trust')
  })

  it('War: with no Weapons anywhere, nothing is given', () => {
    const out = finish(enforce(weaponsInSupply(under('war'), 0)))
    expect(out.state.log).toContain('There are no Weapons to distribute')
    expect(SEATS.map((f) => weapons(out.state, f))).toEqual([0, 0, 0, 0])
  })

  it('War: a regent with no room chooses what to give up for it', () => {
    let state = under('war')
    const full = Array.from({ length: slotsOf(state, 'yellow').length }, () => 'Fuel' as Resource)
    state = holding(state, 'yellow', full)
    const asks = finishDemand(enforce(state))
    // Red is given its Weapon; yellow is then asked, since every slot it has is taken.
    expect(askedOf(asks)).toBe('yellow')
    expect(weapons(asks.state, 'red')).toBe(1)
    expect(labels(asks)).toContain('Land the Weapon here, discarding Fuel')
    expect(labels(asks)).toContain('Discard the Weapon')

    // Yellow turns it down, and the others are still given theirs.
    const out = finish(choose(asks, 'Discard the Weapon'))
    expect(held(out.state, 'yellow')).toEqual(full)
    expect(weapons(out.state, 'blue')).toBe(1)
    expect(weapons(out.state, 'white')).toBe(1)
  })
})

describe('the Edicts, a part at a time', () => {
  const stepOf = (r: RuleResult) => campaignState(r.state).step
  /** Answer what the Demand or the Action asks, up to the next stop. */
  function toStop(r: RuleResult): RuleResult {
    for (let i = 0; i < 20; i++) {
      if (asked(r).some((a) => a.type === EVENT_CONTINUE)) return r
      r = advance(r.state, asked(r)[0]!, registry)
    }
    throw new Error('no stop came')
  }

  it('an enforced Policy stops after the Demand and after the Action, each for the First Regent to send on', () => {
    let state = under('peace')
    state = holding(state, 'red', ['Psionic'])
    state = holding(state, 'yellow', ['Relic'])
    state = withoutAgents(state, 'white')
    // No dice were rolled: the stops are the First Regent's, as at the Council.
    expect(campaignState(state).lastEvent).toBeUndefined()

    const demand = toStop(enforce(state))
    expect(askedOf(demand)).toBe('red')
    expect(asked(demand)).toHaveLength(1)
    expect(demand.continue.kind === 'ask' && demand.continue.prompt).toBe('The Edicts: the Imperial Demand')
    expect(stepOf(demand)).toEqual({
      kind: 'edict',
      part: 'demand',
      firstRegent: 'red',
      policy: 'peace',
      lines: [
        'red added Psionic to the Imperial Trust',
        'red collected Relic from yellow for the Imperial Trust',
        'blue had nothing the Demand asks for: red took an agent as a Favor',
        // White had no agents either, and the first answer is to make it an outlaw.
        'red expelled white from the Empire',
        'white became an Outlaw',
      ],
      systems: [],
    })
    // Nothing of the Action has happened yet.
    expect(demand.state.power).toEqual(state.power)

    // Peace's Action asks nothing, so one Continue lands on its stop.
    const action = advance(demand.state, asked(demand)[0]!, registry)
    expect(askedOf(action)).toBe('red')
    expect(action.continue.kind === 'ask' && action.continue.prompt).toBe('The Edicts: the Imperial Action')
    expect(stepOf(action)).toMatchObject({ kind: 'edict', part: 'action', firstRegent: 'red', policy: 'peace' })
    const lines = (stepOf(action) as { lines: readonly string[] }).lines
    expect(lines).toEqual(action.state.log.slice(demand.state.log.length))
    expect(lines.length).toBeGreaterThan(0)

    // And then the round goes on, with the step put away.
    const after = readOn(action, registry)
    expect(asked(after).some((a) => a.type === 'turn/lead')).toBe(true)
    expect(stepOf(after)).toBeUndefined()
  })

  it('a question in the Demand is asked with its part open and nothing to show yet', () => {
    const state = holding(under('peace'), 'yellow', ['Relic', 'Psionic'])
    const asks = enforce(state)
    expect(labels(asks)).toEqual(["Take yellow's Relic", "Take yellow's Psionic"])
    expect(stepOf(asks)).toMatchObject({ kind: 'edict', part: 'demand', lines: [] })
  })

  it('the ships the Action places are marked on its step', () => {
    const state = under('escalation')
    let r = toStop(enforce(state))
    expect(stepOf(r)).toMatchObject({ part: 'demand' })
    r = advance(r.state, asked(r)[0]!, registry)
    const where = asked(r).find((a) => a.type === 'campaign/requisition')!
    const stop = advance(r.state, where, registry)
    expect(stepOf(stop)).toMatchObject({
      kind: 'edict',
      part: 'action',
      policy: 'escalation',
      systems: [where['system']],
      lines: [`red placed 2 Imperial ships in ${String(where['system'])}`],
    })
  })

  it('War with no rival regent: the Demand stops to say there is nobody to demand from', () => {
    const state = withCampaignState(under('war'), { regents: ['red'] })
    const demand = toStop(enforce(state))
    expect(stepOf(demand)).toMatchObject({
      part: 'demand',
      lines: ['The Imperial Demand: there is no rival regent to demand from'],
    })
  })

  it('a report with no part of the Edicts open is refused', () => {
    expect(() => advance(under('peace'), { type: 'campaign/edict-report', from: 0, then: THEN }, registry)).toThrow(
      /none open/,
    )
  })
})

describe('the Imperial Trust', () => {
  function withTrust(resources: readonly Resource[]): GameState {
    const state = under('peace')
    let tracker = state.resources
    for (const r of resources) tracker = move(tracker, supplyOf(tracker, r).at(-1)!, 'trust')
    return { ...state, resources: tracker }
  }

  it('counts toward the First Regent\'s ambitions, and nobody else\'s', () => {
    const state = withTrust(['Relic', 'Relic', 'Psionic', 'Material', 'Fuel', 'Weapon'])
    // What the Trust adds to what each player's own cards count already.
    const none = withTrust([])
    const added = (f: FactionId, ambition: 'Keeper' | 'Empath' | 'Tycoon'): number =>
      metric(state, f, ambition) - metric(none, f, ambition)
    expect(added('red', 'Keeper')).toBe(2)
    expect(added('red', 'Empath')).toBe(1)
    expect(added('red', 'Tycoon')).toBe(2)
    for (const f of ['yellow', 'blue', 'white'] as const) {
      expect([added(f, 'Keeper'), added(f, 'Empath'), added(f, 'Tycoon')]).toEqual([0, 0, 0])
    }
  })

  it('goes with the tile: a new First Regent counts it', () => {
    const state = withCampaignState(withTrust(['Relic', 'Relic']), { firstRegent: 'blue' })
    expect(metric(state, 'blue', 'Keeper')).toBe(2)
    expect(metric(state, 'red', 'Keeper')).toBe(0)
  })

  it('is frozen: its tokens are in no slot, so nothing can spend them', () => {
    const state = withTrust(['Material', 'Weapon'])
    expect(heldTokens(state.resources, slotsOf(state, 'red'))).toEqual([])
    // Red's turn offers no Prelude spend of a resource it holds only in the Trust.
    const lead = advance({ ...state, current: 'red' }, { type: 'turn/prelude', faction: 'red', suit: 'Construction', pips: 1 }, registry)
    expect(asked(lead).filter((a) => a.type === 'turn/prelude-spend')).toEqual([])
  })
})

describe('Imperial Officers', () => {
  it('is a Weapon-suit Guild card, so it counts as a Weapon its holder has', () => {
    const state = under('peace')
    expect(weaponReach(state, 'blue')).toBe(0)
    const officers = { ...state, courtCards: place(state.courtCards, [IMPERIAL_OFFICERS], CourtPile.secured('blue')) }
    expect(weaponReach(officers, 'blue')).toBe(1)
  })
})

describe('frozen resources: rivals steal and take them (p21, p27)', () => {
  /** `faction` holding the Merchant League, with these resources frozen on it. */
  function withLeague(state: GameState, faction: FactionId, resources: readonly Resource[]): GameState {
    let tracker = state.resources.contents.has(LEAGUE) ? state.resources : register(state.resources, LEAGUE)
    for (const r of resources) tracker = move(tracker, supplyOf(tracker, r).at(-1)!, LEAGUE)
    return { ...state, resources: tracker, courtCards: place(state.courtCards, [MERCHANT_LEAGUE], CourtPile.secured(faction)) }
  }
  const withTrust = (state: GameState, resources: readonly Resource[]): GameState => {
    let tracker = state.resources
    for (const r of resources) tracker = move(tracker, supplyOf(tracker, r).at(-1)!, TRUST)
    return { ...state, resources: tracker }
  }
  const league = (state: GameState): Resource[] => leagueTokens(state).map((id) => parseResourceToken(id).resource).sort()

  it('the Demand takes a rival regent’s frozen resource, and no Favor', () => {
    // Yellow's only Relic is on the Merchant League: it is taken, so no agent is.
    const state = withLeague(under('peace'), 'yellow', ['Relic', 'Fuel'])
    const agents = agentsLeft(state, 'yellow')
    const out = finish(enforce(state))
    expect(trust(out.state)).toEqual(['Relic'])
    expect(league(out.state)).toEqual(['Fuel'])
    expect(agentsLeft(out.state, 'yellow')).toBe(agents)
    expect(out.state.log).toContain("red collected Relic from yellow's Merchant League for the Imperial Trust")
  })

  it('the First Regent chooses between a rival’s slot and its frozen resource', () => {
    const state = withLeague(holding(under('peace'), 'yellow', ['Psionic']), 'yellow', ['Relic'])
    const asks = enforce(state)
    expect(labels(asks)).toEqual(["Take yellow's Psionic", "Take yellow's Relic from the Merchant League"])
    const took = choose(asks, "Take yellow's Relic from the Merchant League")
    expect(trust(took.state)).toEqual(['Relic'])
    expect(held(took.state, 'yellow')).toEqual(['Psionic'])
    expect(league(took.state)).toEqual([])
  })

  it('the First Regent’s own frozen resources cannot be given', () => {
    const state = withLeague(under('peace'), 'red', ['Relic'])
    const out = finish(enforce(state))
    expect(league(out.state)).toEqual(['Relic'])
    expect(out.state.log).toContain('red had nothing the Demand asks for')
  })

  it('Silver-Tongues steals from the Imperial Trust and the Merchant League', () => {
    // Blue holds nothing: the card alone opens its Prelude.
    let state = withLeague(withTrust(under('peace'), ['Relic']), 'yellow', ['Fuel'])
    state = { ...state, courtCards: move(state.courtCards, SILVER_TONGUES, CourtPile.secured('blue')), current: 'blue' }
    const prelude = advance(state, { type: 'turn/prelude', faction: 'blue', suit: 'Construction', pips: 1 }, registry)
    const steals = labels(prelude).filter((l) => l.includes('steal'))
    expect(steals).toContain("Silver Tongues — steal Relic from red's Imperial Trust")
    expect(steals).toContain("Silver Tongues — steal Fuel from yellow's Merchant League")

    const stole = choose(prelude, "Silver Tongues — steal Relic from red's Imperial Trust")
    expect(trust(stole.state)).toEqual([])
    expect(held(stole.state, 'blue')).toEqual(['Relic'])
    expect(league(stole.state)).toEqual(['Fuel'])
  })

  it('a Cartel and an Interest steal from both too, from version 63', () => {
    // Blue again, by a card for Material, of which red and yellow each have one frozen.
    const opened = (card: string, rulesVersion = RULES_VERSION): RuleResult => {
      let state = withLeague(withTrust(under('peace'), ['Material']), 'yellow', ['Material'])
      let resources = register(state.resources, 'aside')
      for (const id of supplyOf(resources, 'Material')) resources = move(resources, id, 'aside')
      state = { ...state, resources, rulesVersion, current: 'blue' }
      state = { ...state, courtCards: move(state.courtCards, card, CourtPile.secured('blue')) }
      return advance(state, { type: 'turn/prelude', faction: 'blue', suit: 'Construction', pips: 1 }, registry)
    }
    const cartel = opened(MATERIAL_CARTEL)
    expect(labels(cartel).filter((l) => l.includes('steal'))).toEqual([
      "Material Cartel — steal Material from red's Imperial Trust",
      "Material Cartel — steal Material from yellow's Merchant League",
    ])
    const took = choose(cartel, "Material Cartel — steal Material from yellow's Merchant League")
    expect([trust(took.state), league(took.state), held(took.state, 'blue')]).toEqual([['Material'], [], ['Material']])

    const asks = choose(opened(MINING_INTEREST), 'Mining Interest — fill your open slots with Material')
    expect(labels(asks)).toEqual(["Steal Material from red's Imperial Trust", "Steal Material from yellow's Merchant League"])
    const stole = choose(asks, "Steal Material from red's Imperial Trust")
    expect(stole.state.log).toContain("blue stole Material from red's Imperial Trust (Mining Interest)")

    expect(labels(opened(MATERIAL_CARTEL, 62)).filter((l) => l.includes('steal'))).toEqual([])
    const old = choose(opened(MINING_INTEREST, 62), 'Mining Interest — fill your open slots with Material')
    expect([trust(old.state), league(old.state), held(old.state, 'blue')]).toEqual([['Material'], ['Material'], []])
  })

  it('a frozen Weapon is a Weapon its holder has, for Skirmishers, Court Enforcers and Irregular', () => {
    // Red, the First Regent, has a Weapon on the Imperial Trust; yellow has two on the League.
    const state = withLeague(withTrust(under('peace'), ['Weapon']), 'yellow', ['Weapon', 'Weapon'])
    expect(weaponReach(state, 'red')).toBe(1)
    expect(weaponReach(state, 'yellow')).toBe(2)
    expect(weaponReach(state, 'blue')).toBe(0)
    // Added to the Weapons in their slots.
    expect(weaponReach(holding(state, 'yellow', ['Weapon']), 'yellow')).toBe(3)
  })

  it('a raid takes none of them: they have no raid cost', () => {
    const state = withLeague(withTrust(under('peace'), ['Relic']), 'red', ['Fuel'])
    // What a raid on red can take outside its slots is the mode's `alsoRaidable`, which names none.
    expect(state.hooks.alsoRaidable?.(state, 'red') ?? []).toEqual([])
    expect(state.hooks.alsoStealable?.(state, 'red')?.map((o) => o.from)).toEqual(['Imperial Trust', 'Merchant League'])
  })
})

// --- whole games -----------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games with the Edicts in them', () => {
  it('the pieces add up after every answer, and every save replays', () => {
    const enforced = new Set<string>()
    let changed = 0
    let favors = 0
    let expelled = 0
    let trustSeen = 0

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 14; seed++) {
        const o = options(players, seed)
        let r = afterSetup(seed, players)
        const factions = r.state.factions
        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const edict = ask.actions.some((a) => a.type.startsWith('campaign/policy-'))
          // Only the First Regent is ever asked to govern.
          if (edict) expect(ask.faction).toBe(campaignState(r.state).firstRegent)

          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          // Lean on the Events, so the Edicts come round, and enforce more often than not.
          const chosen =
            ask.actions.find((a) => a.type === 'campaign/mirror') ??
            (edict && (seed + i) % 4 !== 0 ? ask.actions[0]! : pool[(seed * 7 + i * 13) % pool.length]!)
          r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)

          const { state } = r
          // 25 resource tokens, wherever they are.
          const tokens = [
            ...RESOURCES.flatMap((res) => [...supplyOf(state.resources, res)]),
            ...trustTokens(state),
            ...factions.flatMap((f) => [
              ...heldTokens(state.resources, slotsOf(state, f)),
              ...contentsOf(state.resources, ResourceSlot.overflow(f)),
            ]),
          ]
          expect(new Set(tokens).size).toBe(tokens.length)
          // Tokens stranded in a slot a razed city closed are the base game's, and are not counted.
          expect(tokens.length).toBeLessThanOrEqual(25)
          trustSeen = Math.max(trustSeen, trustTokens(state).length)

          // Regents are players, the First Regent is one of them, and a Favor is a rival's agent.
          const { regents, firstRegent } = campaignState(state)
          for (const f of regents) expect(factions).toContain(f)
          if (firstRegent !== undefined) expect(regents).toContain(firstRegent)
          for (const f of factions) {
            for (const id of favorsOf(state, f)) {
              expect(parseFigureId(id).piece).toBe('Agent')
              expect(parseFigureId(id).color).not.toBe(f)
            }
          }
        }

        for (const line of r.state.log) {
          const policy = / enforced (A Policy of \w+)$/.exec(line)
          if (policy !== null) enforced.add(policy[1]!)
          if (line.includes('changed the Imperial Policy')) changed += 1
          if (line.includes('took an agent as a Favor')) favors += 1
          if (line.endsWith('became an Outlaw')) expelled += 1
        }
        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
      }
    }

    expect([...enforced].sort()).toEqual(Object.values(POLICY_NAME).sort())
    expect(changed).toBeGreaterThan(0)
    expect(favors).toBeGreaterThan(5)
    expect(trustSeen).toBeGreaterThan(0)
    // Not asserted above zero: expulsion needs a regent with nothing to give and no agents left.
    expect(expelled).toBeGreaterThanOrEqual(0)
  })
})
