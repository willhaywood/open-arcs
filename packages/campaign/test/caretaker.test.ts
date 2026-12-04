/**
 * The Caretaker (Fate 5, Act I).
 *
 * The Caretaker's setup is three cards, Golem Beacon, Golem Hearth and Stone-Speakers, and four
 * Sleeping Golems at the gates of the clusters without Imperial ships. Beacon's Awaken, taken in
 * place of an Influence, brings the Golems at gates the Caretaker controls onto the Hearth, Awake
 * if they are winning a declared ambition. The Hearth's Crisis wakes every Golem off the map. Any
 * player may spend an Awake Golem in their Prelude and take its action; a Golem spent or
 * discarded goes, Sleeping, to a rival's empty slot. The objective starts at 18: 2 for each Golem
 * the Caretaker has on each ambition they win, and 2 each time anyone spends a Golem.
 */

import {
  Continue as C,
  CourtPile,
  GOLEM_BEACON,
  GOLEM_HEARTH,
  Location,
  RESOURCES,
  ResourceSlot,
  STONE_SPEAKERS,
  advance,
  altsFor,
  applyExternal,
  contentsOf,
  hasGuild,
  hasLore,
  heldTokens,
  move,
  openSlots,
  parseFigureId,
  rules,
  slotsOf,
  slotTokens,
  spendToken,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  CARETAKER_OBJECTIVE,
  FATE,
  FATES,
  GOLEMS,
  HEARTH,
  campaignOptions,
  campaignRegistry,
  campaignState,
  golemGate,
  golemToken,
  golemsInPlay,
  isAwake,
  objectiveOf,
  withCampaignState,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { hearthRaidable, winningDeclared } from '../src/caretaker.js'
import { advanceForWins } from '../src/fates.js'
import { readOn, rolled } from './read-on.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })

const options = (players: number, seed: number, fates: Partial<Record<FactionId, FateId>> = {}) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates })

function afterSetup(seed: number, players = 3, fates: Partial<Record<FactionId, FateId>> = {}): RuleResult {
  let r = startGame(options(players, seed, fates), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A three-player game after setup. Yellow is the Caretaker; red is the First Regent. */
const set = (seed = 5): GameState => afterSetup(seed, 3, { yellow: 'caretaker' }).state

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const prompt = (r: RuleResult): string => (r.continue.kind === 'ask' ? (r.continue.prompt ?? '') : '')
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return advance(r.state, pick, registry)
}
const marker = (r: RuleResult | GameState, f: FactionId = 'yellow'): number | undefined =>
  objectiveOf('state' in r ? r.state : r, f)

const WARRIOR = golemToken('warrior')
const PROTECTOR = golemToken('protector')
const SEEKER = golemToken('seeker')
const HARVESTER = golemToken('harvester')

/** Put `golem` in `faction`'s first empty slot, Awake or not. */
function holding(state: GameState, faction: FactionId, golem: string, awake = true): GameState {
  const slot = openSlots(state.resources, slotsOf(state, faction))[0]
  if (slot === undefined) throw new Error(`${faction} has no empty slot`)
  return wake({ ...state, resources: move(state.resources, golem, slot) }, golem, awake)
}

function wake(state: GameState, golem: string, awake = true): GameState {
  const was = campaignState(state).awakeGolems.filter((g) => g !== golem)
  return withCampaignState(state, { awakeGolems: awake ? [...was, golem] : was })
}

const onHearth = (state: GameState, golem: string, awake = true): GameState =>
  wake({ ...state, resources: move(state.resources, golem, HEARTH) }, golem, awake)

/** Fill every empty slot `faction` has with whatever the supply has. */
function filled(state: GameState, faction: FactionId): GameState {
  let resources = state.resources
  for (const slot of openSlots(resources, slotsOf(state, faction))) {
    const token = RESOURCES.map((r) => contentsOf(resources, ResourceSlot.supply(r)).at(-1)).find((t) => t !== undefined)
    if (token === undefined) throw new Error('the supply is empty')
    resources = move(resources, token, slot)
  }
  return { ...state, resources }
}

/** Return every resource in `faction`'s slots to the supply. */
function emptied(state: GameState, faction: FactionId): GameState {
  let resources = state.resources
  for (const token of heldTokens(resources, slotsOf(state, faction))) resources = spendToken(resources, token)
  return { ...state, resources }
}

function bring(state: GameState, color: ColorId, s: SystemId, n: number, damaged = 0): GameState {
  const reserve = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship')
  if (reserve.length < n) throw new Error(`${color} has ${reserve.length} ships in reserve`)
  let figures = state.figures
  const brought = reserve.slice(0, n)
  for (const id of brought) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: [...state.damaged, ...brought.slice(n - damaged)] }
}

/** Send everything in `s` home, fresh. */
function cleared(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  let damaged = state.damaged
  for (const id of contentsOf(state.figures, Location.system(s))) {
    figures = move(figures, id, Location.reserve(parseFigureId(id).color))
    damaged = damaged.filter((d) => d !== id)
  }
  return { ...state, figures, damaged }
}

const shipsOf = (state: GameState, color: ColorId, s: SystemId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const p = parseFigureId(id)
    return p.color === color && p.piece === 'Ship'
  })

/** A Prelude, as the turn opens it. */
const prelude = (faction: FactionId): Action => ({ type: 'turn/prelude', faction, suit: 'Administration', pips: 2 })

const gateOf = (state: GameState, golem: string): SystemId => {
  const gate = golemGate(state, golem)
  if (gate === undefined) throw new Error(`${golem} is not on the map`)
  return gate
}

// --- setup --------------------------------------------------------------------------------------

describe('the Caretaker\'s setup', () => {
  it('the Caretaker is the fifth fate built, and it is Fate Set 5', () => {
    expect(FATES).toContain('caretaker')
    expect(FATE.caretaker).toMatchObject({ name: 'Caretaker', objective: 'Find the Golems', set: 5 })
    expect(FATE.caretaker.cards).toEqual([GOLEM_BEACON, GOLEM_HEARTH, STONE_SPEAKERS])
  })

  it('gains Golem Beacon, Golem Hearth and Stone-Speakers, with nothing on the Hearth', () => {
    const state = set()
    expect(hasLore(state, 'yellow', GOLEM_BEACON)).toBe(true)
    expect(hasLore(state, 'yellow', GOLEM_HEARTH)).toBe(true)
    expect(hasGuild(state, 'yellow', STONE_SPEAKERS)).toBe(true)
    expect(contentsOf(state.courtCards, CourtPile.secured('yellow'))).toContain(STONE_SPEAKERS)
    expect(contentsOf(state.resources, HEARTH)).toEqual([])
  })

  it('the objective marker starts at 18 at two, three or four players', () => {
    expect(CARETAKER_OBJECTIVE).toEqual({ 2: 18, 3: 18, 4: 18 })
    for (const players of [2, 3, 4]) {
      expect(marker(afterSetup(5, players, { yellow: 'caretaker' }).state)).toBe(18)
    }
  })

  it('one Sleeping Golem sleeps at the gate of each cluster without Imperial ships', () => {
    for (const seed of [1, 5, 9, 13]) {
      const state = set(seed)
      const imperial = campaignState(state).imperialClusters
      const gates = GOLEMS.map((k) => gateOf(state, golemToken(k)))
      expect(new Set(gates).size).toBe(4)
      for (const gate of gates) {
        expect(system(gate).isGate).toBe(true)
        expect(imperial).not.toContain(system(gate).cluster)
      }
      expect(new Set(gates.map((g) => system(g).cluster)).size).toBe(4)
      expect(campaignState(state).awakeGolems).toEqual([])
    }
  })

  it('the shuffle decides which Golem sleeps where', () => {
    const where = (seed: number): string => GOLEMS.map((k) => gateOf(set(seed), golemToken(k))).join()
    const seen = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(where))
    expect(seen.size).toBeGreaterThan(1)
  })

  it('a game without the Caretaker has no Golems', () => {
    const state = afterSetup(5, 3).state
    expect(golemsInPlay(state)).toEqual([])
    expect(state.resources.contents.has(HEARTH)).toBe(false)
  })
})

// --- Golem Beacon --------------------------------------------------------------------------------

describe('Golem Beacon: Awaken', () => {
  /** Yellow controls `golem`'s gate with two fresh ships, and nobody else has anything there. */
  function controlling(state: GameState, golem: string): GameState {
    const gate = gateOf(state, golem)
    return bring(cleared(state, gate), 'yellow', gate, 2)
  }

  it('is offered in place of an Influence only while a Golem stands at a gate the Caretaker controls', () => {
    const state = set()
    expect(altsFor(state, 'yellow', 'Influence').map((a) => a.id)).not.toContain('awaken')
    const there = controlling(state, WARRIOR)
    expect(rules(there, 'yellow', gateOf(there, WARRIOR))).toBe(true)
    expect(altsFor(there, 'yellow', 'Influence').map((a) => a.id)).toContain('awaken')
    // A rival controlling the gate cannot: Beacon is the Caretaker's.
    const gate = gateOf(state, SEEKER)
    expect(altsFor(bring(cleared(state, gate), 'red', gate, 2), 'red', 'Influence').map((a) => a.id)).not.toContain('awaken')
  })

  it('takes the Golems the Caretaker controls onto the Hearth, Sleeping when they are not winning', () => {
    const state = controlling(controlling(set(), WARRIOR), SEEKER)
    expect(winningDeclared(state, 'yellow')).toBe(false)
    const r = run(state, { type: 'action/guild-alt', faction: 'yellow', alt: 'awaken', then: STOP })
    expect(stopped(r)).toBe(true)
    expect(contentsOf(r.state.resources, HEARTH)).toEqual(expect.arrayContaining([WARRIOR, SEEKER]))
    expect(golemGate(r.state, PROTECTOR)).toBeDefined()
    expect(isAwake(r.state, WARRIOR)).toBe(false)
    expect(r.state.log.at(-1)).toContain('stay Sleeping')
  })

  it('flips them Awake while the Caretaker is first, alone, in a declared ambition', () => {
    let state = controlling(set(), HARVESTER)
    state = filled({ ...state, declared: [{ ambition: 'Tycoon', marker: { high: 3, low: 2 }, round: 1 }] }, 'yellow')
    expect(winningDeclared(state, 'yellow')).toBe(true)
    const r = run(state, { type: 'action/guild-alt', faction: 'yellow', alt: 'awaken', then: STOP })
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([HARVESTER])
    expect(isAwake(r.state, HARVESTER)).toBe(true)
    expect(r.state.log.at(-1)).toBe('yellow awakened Harvester Golem onto the Golem Hearth')
  })
})

// --- Golem Hearth ---------------------------------------------------------------------------------

describe('Golem Hearth', () => {
  it('its Crisis wakes every Sleeping Golem off the map, in slots or on the Hearth, and none on it', () => {
    let state = holding(onHearth(set(), WARRIOR, false), 'blue', PROTECTOR, false)
    state = rolled(state)
    const r = readOn(run(state, { type: 'campaign/fate-crises', at: 1, of: 1, then: STOP }), registry)
    expect(isAwake(r.state, WARRIOR)).toBe(true)
    expect(isAwake(r.state, PROTECTOR)).toBe(true)
    expect(isAwake(r.state, SEEKER)).toBe(false)
    expect(isAwake(r.state, HARVESTER)).toBe(false)
    expect(r.state.log.some((l) => l.startsWith('Golem Hearth: a crisis'))).toBe(true)
  })

  it('its Crisis is a stop, sent on by whoever rolled', () => {
    const state = rolled(onHearth(set(), WARRIOR, false), 'blue')
    const r = run(state, { type: 'campaign/fate-crises', at: 1, of: 1, then: STOP })
    expect(prompt(r)).toBe('The Fate Crisis: Golem Hearth')
    expect(campaignState(r.state).step).toMatchObject({ kind: 'fate', card: GOLEM_HEARTH, holder: 'yellow' })
  })

  it('its Golems may be raided, at 2 keys each', () => {
    const state = onHearth(onHearth(set(), WARRIOR), SEEKER, false)
    expect(hearthRaidable(state, 'yellow')).toEqual([
      { token: WARRIOR, keys: 2 },
      { token: SEEKER, keys: 2 },
    ])
    expect(hearthRaidable(state, 'red')).toBeUndefined()
  })
})

// --- spending a Golem ----------------------------------------------------------------------------

describe('Golem Actions: spending a Golem in the Prelude', () => {
  it('an Awake Golem in a slot is offered in its holder\'s Prelude; a Sleeping one is not', () => {
    const state = holding(holding(set(), 'red', HARVESTER), 'red', WARRIOR, false)
    const r = run(state, prelude('red'))
    expect(labels(r)).toContain('Spend the Harvester Golem')
    expect(labels(r)).not.toContain('Spend the Warrior Golem')
  })

  it('the Caretaker may spend the Awake Golems on the Hearth', () => {
    const r = run(onHearth(set(), HARVESTER), prelude('yellow'))
    expect(labels(r)).toContain('Spend the Harvester Golem')
  })

  it('a player whose only Prelude is a Golem still has a Prelude', () => {
    const state = holding(emptied(set(), 'red'), 'red', HARVESTER)
    expect(heldTokens(state.resources, slotsOf(state, 'red'))).toEqual([])
    const r = run(state, prelude('red'))
    expect(labels(r)).toContain('Spend the Harvester Golem')
  })

  it('a spend advances the Caretaker 2 even when its action is declined, and the Golem goes Sleeping to a rival', () => {
    // Blue's slots are full, so yellow is the only rival with room and nobody is asked.
    const state = filled(holding(set(), 'red', HARVESTER), 'blue')
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    expect(marker(r)).toBe(16)
    expect(r.state.log).toContain('yellow advanced their objective 2 for red spending a Golem: 16 to go')
    expect(slotTokens(r.state.resources, slotsOf(r.state, 'yellow'))).toContain(HARVESTER)
    expect(isAwake(r.state, HARVESTER)).toBe(false)
    expect(prompt(r)).toBe('Harvester Golem — take its action?')
    r = choose(r, `Don't take its action`)
    expect(stopped(r)).toBe(true)
    expect(marker(r)).toBe(16)
  })

  it('with two rivals with room, the spender chooses which', () => {
    const state = holding(set(), 'red', HARVESTER)
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    expect(prompt(r)).toBe('Place the Sleeping Harvester Golem in a rival\'s empty slot')
    expect(labels(r)).toEqual(['Give it to yellow', 'Give it to blue'])
    r = choose(r, 'Give it to blue')
    expect(slotTokens(r.state.resources, slotsOf(r.state, 'blue'))).toContain(HARVESTER)
    // Then its action, which was waiting.
    expect(prompt(r)).toBe('Harvester Golem — take its action?')
  })

  it('with no rival room it goes to the Golem Hearth', () => {
    const state = filled(filled(holding(set(), 'red', HARVESTER), 'blue'), 'yellow')
    const r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([HARVESTER])
    expect(r.state.log).toContain('No rival of red had an empty slot: the Sleeping Golem went to the Golem Hearth')
  })

  it('Harvester gains any resource', () => {
    const state = filled(holding(emptied(set(), 'red'), 'red', HARVESTER), 'blue')
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    r = choose(r, 'Gain Relic')
    while (!stopped(r) && asked(r).some((a) => a.type === 'resources/arrange-done')) {
      r = advance(r.state, asked(r).find((a) => a.type === 'resources/arrange-done')!, registry)
    }
    expect(heldTokens(r.state.resources, slotsOf(r.state, 'red')).map((t) => t.split('#')[0])).toEqual(['Relic'])
  })

  it('Warrior destroys every damaged ship in one system: rivals\' as trophies, Loyal ones home', () => {
    let state = filled(holding(set(), 'red', WARRIOR), 'blue')
    const gate = gateOf(state, SEEKER)
    state = bring(bring(bring(cleared(state, gate), 'red', gate, 2, 1), 'blue', gate, 2, 2), 'yellow', gate, 1)
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: WARRIOR, then: STOP })
    expect(labels(r)).toContain(`Destroy every damaged ship in ${gate}`)
    r = choose(r, `Destroy every damaged ship in ${gate}`)
    expect(shipsOf(r.state, 'red', gate)).toHaveLength(1)
    expect(shipsOf(r.state, 'blue', gate)).toHaveLength(0)
    expect(shipsOf(r.state, 'yellow', gate)).toHaveLength(1)
    expect(contentsOf(r.state.figures, Location.trophies('red')).map((id) => parseFigureId(id).color)).toEqual(['blue', 'blue'])
  })

  it('Warrior is not offered where the Imperial Truce protects a damaged ship', () => {
    let state = filled(holding(set(), 'red', WARRIOR), 'blue')
    const gate = gateOf(state, SEEKER)
    state = bring(bring(bring(cleared(state, gate), 'empire', gate, 1), 'blue', gate, 1, 1), 'red', gate, 1)
    const r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: WARRIOR, then: STOP })
    expect(labels(r)).not.toContain(`Destroy every damaged ship in ${gate}`)
  })

  it('Protector repairs any ships, one at a time, until done', () => {
    let state = filled(holding(set(), 'red', PROTECTOR), 'blue')
    const gate = gateOf(state, SEEKER)
    state = bring(bring(cleared(state, gate), 'red', gate, 2, 2), 'blue', gate, 1, 1)
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: PROTECTOR, then: STOP })
    r = choose(r, `Repair a red ship in ${gate}`)
    expect(prompt(r)).toBe('Protector Golem — repair another?')
    r = choose(r, `Repair a blue ship in ${gate}`)
    r = choose(r, 'Done repairing')
    expect(stopped(r)).toBe(true)
    expect(shipsOf(r.state, 'red', gate).filter((id) => r.state.damaged.includes(id))).toHaveLength(1)
    expect(shipsOf(r.state, 'blue', gate).filter((id) => r.state.damaged.includes(id))).toHaveLength(0)
  })

  it('Seeker catapults from a system without a starport', () => {
    let state = filled(holding(set(), 'red', SEEKER), 'blue')
    const gate = gateOf(state, WARRIOR)
    state = bring(cleared(state, gate), 'red', gate, 1)
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: SEEKER, then: STOP })
    const leg = asked(r).find((a) => a.type === 'campaign/golem-seek' && a['from'] === gate)
    expect(leg).toBeDefined()
    r = advance(r.state, leg!, registry)
    expect(shipsOf(r.state, 'red', gate)).toHaveLength(0)
    expect(shipsOf(r.state, 'red', String(leg!['to']))).toHaveLength(1)
  })
})

// --- discarding a Golem ------------------------------------------------------------------------------

describe('Golems: discarded', () => {
  it('a Golem the base rules discard is released and placed Sleeping in a rival\'s slot', () => {
    const state = filled(filled(holding(set(), 'red', WARRIOR), 'blue'), 'red')
    // Red discards it from the arrange board.
    const r = run(state, { type: 'resources/arrange-discard', faction: 'red', token: WARRIOR, then: STOP })
    expect(slotTokens(r.state.resources, slotsOf(r.state, 'yellow'))).toContain(WARRIOR)
    expect(isAwake(r.state, WARRIOR)).toBe(false)
    expect(campaignState(r.state).golemResume).toBeUndefined()
  })
})

// --- the objective ----------------------------------------------------------------------------------

describe('Find the Golems', () => {
  it('each ambition the Caretaker wins advances it 2 for each Golem they have, in slots and on the Hearth', () => {
    const state = onHearth(holding(set(), 'yellow', WARRIOR, false), SEEKER, false)
    const won = advanceForWins({ ...state, ambitionWins: [{ faction: 'yellow', ambition: 'Tycoon', power: 5 }] })
    expect(marker(won)).toBe(14)
    expect(won.log).toContain('yellow advanced their objective 4 for winning Tycoon with their Golems: 14 to go')
  })

  it('a win with no Golem advances nothing, and a rival\'s win nothing', () => {
    const state = holding(set(), 'red', WARRIOR)
    expect(marker(advanceForWins({ ...state, ambitionWins: [{ faction: 'yellow', ambition: 'Tycoon', power: 5 }] }))).toBe(18)
    expect(marker(advanceForWins({ ...state, ambitionWins: [{ faction: 'red', ambition: 'Tycoon', power: 5 }] }))).toBe(18)
  })
})
