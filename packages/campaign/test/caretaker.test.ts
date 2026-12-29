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
  IMPERIAL_OFFICERS,
  Location,
  RESOURCES,
  RULES_VERSION,
  ResourceSlot,
  SPRINTER_DRIVES,
  STONE_SPEAKERS,
  advance,
  altsFor,
  applyExternal,
  contentsOf,
  hasGuild,
  hasLore,
  heldTokens,
  metric,
  move,
  openSlots,
  parseFigureId,
  phantomHolding,
  place,
  rules,
  slotsOf,
  slotTokens,
  spendToken,
  startGame,
  supplyOf,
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
  boardPieces,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  flagshipOf,
  flagshipSystem,
  gainFlagship,
  golemGate,
  golemToken,
  golemsHeld,
  golemsInPlay,
  isAwake,
  isRegent,
  objectiveOf,
  withCampaignState,
} from '../src/index.js'
import type { FateId, StartingPieces } from '../src/index.js'
import { ROOM_FOR_A_GOLEM_FROM, hearthRaidable, winningDeclared } from '../src/caretaker.js'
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
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) })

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

  it("counts a 2-player game's ambition-box tokens as a rival's", () => {
    // Red the Admiral: Imperial Officers is a Weapon, and so adds to no ambition here.
    const two = afterSetup(5, 2, { red: 'admiral', yellow: 'caretaker' }).state
    const bare = emptied(emptied(two, 'red'), 'yellow')
    const open = openSlots(bare.resources, slotsOf(bare, 'yellow')).length
    // The resources that score an ambition, and its box's tokens; Weapons score nothing.
    const scoring = [
      ['Material', 'Tycoon'],
      ['Fuel', 'Tycoon'],
      ['Relic', 'Keeper'],
      ['Psionic', 'Empath'],
    ] as const
    // One whose box yellow can draw level with, and then pass, from what the supply has left: the
    // box's own tokens are out of it.
    const pick = scoring
      .map(([resource, ambition]) => ({
        resource,
        ambition,
        box: phantomHolding(bare, ambition),
        base: metric(bare, 'yellow', ambition),
        left: supplyOf(bare.resources, resource).length,
      }))
      .find(({ box, base, left }) => box > 0 && base <= box && box - base + 1 <= Math.min(open, left))
    if (pick === undefined) throw new Error('no ambition box yellow can draw level with')
    const { resource, ambition, box, base } = pick
    /** Yellow holding `n` more of the resource, with its ambition declared. */
    const holdingMore = (n: number): GameState => {
      let resources = bare.resources
      for (const slot of openSlots(resources, slotsOf(bare, 'yellow')).slice(0, n)) {
        resources = move(resources, contentsOf(resources, ResourceSlot.supply(resource)).at(-1)!, slot)
      }
      return { ...bare, resources, declared: [{ ambition, marker: { high: 3, low: 2 }, round: 1 }] }
    }
    const level = holdingMore(box - base)
    expect(metric(level, 'yellow', ambition)).toBe(box)
    // Red is behind yellow, but the box is level: not first alone.
    expect(metric(level, 'red', ambition)).toBeLessThan(box)
    expect(winningDeclared(level, 'yellow')).toBe(false)
    expect(winningDeclared(holdingMore(box - base + 1), 'yellow')).toBe(true)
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
    // Blue's slots are full, so yellow, the Caretaker, is the only rival with room and nobody is
    // asked. The Caretaker takes it onto the Golem Hearth.
    const state = filled(holding(set(), 'red', HARVESTER), 'blue')
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    expect(marker(r)).toBe(16)
    expect(r.state.log).toContain('yellow advanced their objective 2 for red spending a Golem: 16 to go')
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([HARVESTER])
    expect(isAwake(r.state, HARVESTER)).toBe(false)
    expect(prompt(r)).toBe('Harvester Golem — take its action?')
    r = choose(r, `Don't take its action`)
    expect(stopped(r)).toBe(true)
    expect(marker(r)).toBe(16)
  })

  it('a spend in Act II advances nothing, as a kept Caretaker has another objective card', () => {
    const state = { ...filled(holding(set(), 'red', HARVESTER), 'blue'), act: 2 }
    const r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([HARVESTER])
    expect(marker(r)).toBe(18)
  })

  describe('a Cancel at its question', () => {
    const PRELUDE: Action = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 2 }
    /** Red's Prelude, after leading Aggression, with an Awake Golem to spend. */
    const atPrelude = (golem: string, more: (s: GameState) => GameState = (s) => s): GameState => ({
      ...more(holding(set(), 'red', golem)),
      lead: { faction: 'red', cardId: 'Aggression-4', suit: 'Aggression', strength: 4, pips: 2, zeroed: false },
      current: 'red',
    })
    const plain = (state: GameState): Omit<GameState, 'journal'> => {
      const { journal: _, ...rest } = state
      return rest
    }

    it('gives the Golem back, with where it went and the Caretaker\'s advance, beside declining its action', () => {
      const menu = run(atPrelude(HARVESTER), PRELUDE)
      let r = choose(menu, 'Spend the Harvester Golem')
      // Two rivals have room, so where it goes is asked first.
      r = choose(r, 'Give it to blue')
      expect(labels(r).slice(-2)).toEqual(["Don't take its action", 'Cancel'])
      expect(golemsHeld(r.state, 'blue')).toEqual([HARVESTER])
      expect(marker(r)).toBe(16)
      const back = choose(r, 'Cancel')
      expect(prompt(back)).toBe(prompt(menu))
      expect(plain(back.state)).toEqual(plain(menu.state))
      expect(golemsHeld(back.state, 'red')).toEqual([HARVESTER])
      expect(isAwake(back.state, HARVESTER)).toBe(true)
      expect(marker(back)).toBe(18)
      // Declining leaves it spent.
      const declined = choose(r, "Don't take its action")
      expect(golemsHeld(declined.state, 'red')).toEqual([])
      expect(marker(declined)).toBe(16)
      expect(declined.state.beforePurchase).toBeUndefined()
    })

    it('is offered at the Seeker\'s "how many?" too, before any ship has gone', () => {
      let gate = ''
      const state = atPrelude(SEEKER, (s) => {
        gate = gateOf(s, WARRIOR)
        return bring(cleared(filled(s, 'blue'), gate), 'red', gate, 2)
      })
      const menu = run(state, PRELUDE)
      const spent = choose(menu, 'Spend the Seeker Golem')
      const leg = asked(spent).find((a) => a.type === 'campaign/golem-seek' && a['from'] === gate && system(String(a['to'])).isGate)!
      const many = advance(spent.state, leg, registry)
      expect(labels(many).at(-1)).toBe('Cancel')
      expect(labels(many)).not.toContain('Stop here')
      expect(plain(choose(many, 'Cancel').state)).toEqual(plain(menu.state))
      // Once some have gone, stopping is not going back.
      const gone = choose(many, `Continue 1 ship to ${String(leg['to'])} (leave 1 behind)`)
      expect(labels(gone).at(-1)).toBe('Stop here')
    })

    it('is not offered for a Golem spent in a game before it was', () => {
      const r = run(set(), PRELUDE)
      expect(r.continue.kind).toBe('ask')
      const spent = run(atPrelude(HARVESTER), { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: PRELUDE })
      const asking = choose(spent, 'Give it to blue')
      expect(labels(asking).at(-1)).toBe("Don't take its action")
      expect(asking.state.beforePurchase).toBeUndefined()
    })
  })

  it('with two rivals with room, the spender chooses which', () => {
    const state = holding(set(), 'red', HARVESTER)
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    expect(prompt(r)).toBe('Place the Sleeping Harvester Golem in a rival\'s empty slot')
    expect(labels(r)).toEqual(['Give it to yellow, onto the Golem Hearth', 'Give it to blue'])
    r = choose(r, 'Give it to blue')
    expect(slotTokens(r.state.resources, slotsOf(r.state, 'blue'))).toContain(HARVESTER)
    // Then its action, which was waiting.
    expect(prompt(r)).toBe('Harvester Golem — take its action?')
  })

  it('the Caretaker always has room on the Hearth for a rival\'s Golem, its slots full or not', () => {
    // The official FAQ: the Golem Hearth "has slots for" any number of Golems.
    const state = filled(filled(holding(set(), 'red', HARVESTER), 'blue'), 'yellow')
    const r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: HARVESTER, then: STOP })
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([HARVESTER])
    expect(r.state.log).toContain('red placed a Sleeping Golem on yellow\'s Golem Hearth')
  })

  it('the Caretaker\'s own Golem, with no rival room, goes back onto the Hearth', () => {
    const state = filled(filled(onHearth(set(), HARVESTER), 'red'), 'blue')
    const r = run(state, { type: 'campaign/golem-spend', faction: 'yellow', golem: HARVESTER, then: STOP })
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([HARVESTER])
    expect(isAwake(r.state, HARVESTER)).toBe(false)
    expect(r.state.log).toContain('No rival of yellow had room: the Sleeping Golem went to the Golem Hearth')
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

  it('Protector names an Imperial ship with its article, in the label and the log', () => {
    let state = filled(holding(set(), 'red', PROTECTOR), 'blue')
    const gate = gateOf(state, SEEKER)
    state = bring(bring(cleared(state, gate), 'red', gate, 1), 'empire', gate, 1, 1)
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: PROTECTOR, then: STOP })
    r = choose(r, `Repair an Imperial ship in ${gate}`)
    expect(r.state.log).toContain(`red's Protector Golem repaired an Imperial ship in ${gate}`)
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

  it('Seeker is a Catapult move, so Sprinter Drives may take on the ships it launched, and only those', () => {
    let state = filled(holding(set(), 'red', SEEKER), 'blue')
    const gate = gateOf(state, WARRIOR)
    state = bring(cleared(state, gate), 'red', gate, 3)
    state = { ...state, rulesVersion: RULES_VERSION, lores: { red: [SPRINTER_DRIVES] } }
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: SEEKER, then: STOP })
    const leg = asked(r).find((a) => a.type === 'campaign/golem-seek' && a['from'] === gate && !system(String(a['to'])).isGate)!
    const to = String(leg['to'])
    r = advance(r.state, leg, registry)
    // Whoever the Golem went to may look at their slots first.
    const settled = asked(r).find((a) => a.type === 'resources/arrange-done')
    if (settled !== undefined) r = advance(r.state, settled, registry)
    r = choose(r, `Continue 2 ships to ${to} (leave 1 behind)`)
    expect(prompt(r)).toBe(`Sprinter Drives — move again from ${to}?`)
    expect(asked(r).filter((a) => a.type === 'action/lore-sprint' && a['to'] === gate).map((a) => a['label'])).toEqual([
      `Sprint 2 ships on to ${gate}`,
      `Sprint 1 ship on to ${gate}`,
    ])
    // The ship left at the gate never moved, so it is not asked of.
    expect(stopped(choose(r, 'Stay put'))).toBe(true)
  })

  it('Seeker launches Imperial ships alone for Imperial Officers\' holder, from where they have none', () => {
    let state = filled(holding(set(), 'red', SEEKER), 'blue')
    const gate = gateOf(state, WARRIOR)
    state = bring(cleared(state, gate), 'empire', gate, 2, 1)
    expect(isRegent(state, 'red')).toBe(true)
    const seekFrom = (s: GameState): Action[] =>
      asked(run(s, { type: 'campaign/golem-spend', faction: 'red', golem: SEEKER, then: STOP })).filter(
        (a) => a.type === 'campaign/golem-seek' && a['from'] === gate,
      )
    // Without the card, Imperial ships alone are not the Seeker's to move.
    expect(seekFrom(state)).toEqual([])

    state = withOfficers(state, 'red')
    const legs = seekFrom(state)
    expect(legs.length).toBeGreaterThan(0)
    const leg = legs[0]!
    const to = String(leg['to'])
    expect(leg['imperial']).toBe(true)
    expect(leg['label']).toBe(`Catapult from ${gate} → ${to} (2 Imperial ships)`)

    const there = shipsOf(state, 'empire', to).length
    let r = run(state, { type: 'campaign/golem-spend', faction: 'red', golem: SEEKER, then: STOP })
    r = advance(r.state, leg, registry)
    expect(r.state.log).toContain(`red's Seeker Golem launched Imperial ships from ${gate}`)
    const all = asked(r).find((a) => a.type === 'action/move-more-go' && a['count'] === 2)
    expect(all).toBeDefined()
    r = advance(r.state, all!, registry)
    expect(shipsOf(r.state, 'empire', gate)).toHaveLength(0)
    expect(shipsOf(r.state, 'empire', to)).toHaveLength(there + 2)

    // With a ship of its own there, the launch is red's fleet, which asks for its escort.
    const mixed = seekFrom(bring(state, 'red', gate, 1))
    expect(mixed.every((a) => a['imperial'] === undefined)).toBe(true)
    expect(() => run(bring(state, 'red', gate, 1), leg)).toThrow(`red has ships of its own in ${gate}`)
  })
})

/** `faction` holding Imperial Officers. */
function withOfficers(state: GameState, faction: FactionId): GameState {
  const courtCards = state.courtCards.at.has(IMPERIAL_OFFICERS)
    ? move(state.courtCards, IMPERIAL_OFFICERS, CourtPile.secured(faction))
    : place(state.courtCards, [IMPERIAL_OFFICERS], CourtPile.secured(faction))
  return { ...state, courtCards }
}

describe('Golems and a Flagship', () => {
  /** Red with an Awake `golem` and a Flagship in an emptied gate, with `start` on its board. */
  function flagged(golem: string, start: StartingPieces): { state: GameState; gate: SystemId } {
    const base = set()
    const gate = gateOf(base, golem === WARRIOR ? SEEKER : WARRIOR)
    // The Golem comes after the Flagship, whose swap of the cities covers slots it could be in.
    const state = filled(holding(emptied(gained(base, 'red', start), 'red'), 'red', golem), 'blue')
    return { state: flagshipAt(cleared(state, gate), 'red', gate), gate }
  }
  function gained(state: GameState, f: FactionId, start: StartingPieces): GameState {
    const ask = gainFlagship(stoppable(state), f, start, STOP)
    return { ...advance(ask.state, asked(ask)[0]!, registry).state, ruleChain: state.ruleChain }
  }
  const flagshipAt = (state: GameState, f: FactionId, s: SystemId): GameState => ({
    ...state,
    figures: move(state.figures, flagshipOf(state, f)!, Location.system(s)),
  })
  const onBoard = (state: GameState, f: FactionId): string[] => boardPieces(state, f).map((p) => p.id)
  const hurt = (state: GameState, ...ids: readonly string[]): GameState => ({ ...state, damaged: [...state.damaged, ...ids] })
  const spend = (state: GameState, golem: string): RuleResult => run(state, { type: 'campaign/golem-spend', faction: 'red', golem, then: STOP })
  const seeks = (r: RuleResult, from: SystemId): Action[] => asked(r).filter((a) => a.type === 'campaign/golem-seek' && a['from'] === from)

  it('Seeker launches a Flagship with no ship beside it, as one ship', () => {
    const { state, gate } = flagged(SEEKER, {})
    const r = spend(state, SEEKER)
    const leg = seeks(r, gate)[0]!
    const to = String(leg['to'])
    expect(leg['label']).toBe(`Catapult from ${gate} → ${to} (1 ship)`)
    const gone = advance(r.state, leg, registry).state
    expect(flagshipSystem(gone, 'red')).toBe(to)
    expect(gone.log).toContain(`red continued their Flagship to ${to}`)
  })

  it('Seeker asks of a Flagship beside the ships it launches: with them, left behind, or alone', () => {
    const { state: base, gate } = flagged(SEEKER, {})
    const state = bring(base, 'red', gate, 2)
    const r = spend(state, SEEKER)
    const leg = seeks(r, gate).find((a) => !system(String(a['to'])).isGate)!
    const to = String(leg['to'])
    expect(leg['label']).toBe(`Catapult from ${gate} → ${to} (3 ships)`)
    const size = advance(r.state, leg, registry)
    expect(labels(size)).toEqual([
      `Continue 2 ships to ${to}`,
      `Continue 1 ship to ${to} (leave 1 behind)`,
      'Only your Flagship',
      'Stop here',
    ])
    const with2 = choose(size, `Continue 2 ships to ${to}`)
    expect(labels(with2)).toEqual(['Bring your Flagship', 'Leave your Flagship'])
    const came = choose(with2, 'Bring your Flagship').state
    expect([flagshipSystem(came, 'red'), shipsOf(came, 'red', gate).length]).toEqual([to, 0])
    const left = choose(with2, 'Leave your Flagship').state
    expect([flagshipSystem(left, 'red'), shipsOf(left, 'red', gate).length]).toEqual([gate, 0])
    const alone = choose(size, 'Only your Flagship').state
    expect([flagshipSystem(alone, 'red'), shipsOf(alone, 'red', gate).length]).toEqual([to, 2])
  })

  it('Seeker does not launch Imperial ships alone from where the Flagship stands', () => {
    const { state: base, gate } = flagged(SEEKER, {})
    const state = withOfficers(bring(base, 'empire', gate, 2), 'red')
    const legs = seeks(spend(state, SEEKER), gate)
    expect(legs.length).toBeGreaterThan(0)
    expect(legs.every((a) => a['imperial'] === undefined)).toBe(true)
    expect(() => run(state, { ...legs[0]!, imperial: true })).toThrow(`red has ships of its own in ${gate}`)
  })

  it('Protector repairs a Flagship once: one Upgrade or Armor, of the spender\'s choice', () => {
    const { state: base, gate } = flagged(PROTECTOR, { crane: 'Starport', hull: 'City' })
    const [crane, hull] = onBoard(base, 'red')
    const state = hurt(bring(base, 'red', gate, 2, 2), crane!, hull!)
    let r = spend(state, PROTECTOR)
    expect(labels(r)).toEqual(expect.arrayContaining([`Repair a red ship in ${gate}`, 'Repair your Ship Crane', 'Repair your Hull']))
    r = choose(r, 'Repair your Hull')
    expect(r.state.log).toContain("red's Protector Golem repaired their Hull")
    expect([crane, hull].map((id) => r.state.damaged.includes(id!))).toEqual([true, false])
    expect(labels(r)).toEqual([`Repair a red ship in ${gate}`, 'Done repairing'])
    // The ships are ships of their own, and the Flagship stays repaired once after each of them.
    r = choose(r, `Repair a red ship in ${gate}`)
    expect(labels(r)).toEqual([`Repair a red ship in ${gate}`, 'Done repairing'])
    r = choose(r, `Repair a red ship in ${gate}`)
    expect(stopped(r)).toBe(true)
    expect(r.state.damaged).toContain(crane)
  })

  it('Protector repairs a rival\'s Flagship, since it repairs any ships', () => {
    const { state: base } = flagged(PROTECTOR, { crane: 'Starport' })
    const both = filled(gained(emptied(base, 'blue'), 'blue', { tractor: 'Starport' }), 'blue')
    const state = hurt(both, ...onBoard(both, 'red'), ...onBoard(both, 'blue'))
    let r = spend(state, PROTECTOR)
    expect(labels(r)).toEqual(expect.arrayContaining(['Repair your Ship Crane', "Repair blue's Tractor Beam"]))
    r = choose(r, "Repair blue's Tractor Beam")
    expect(r.state.log).toContain("red's Protector Golem repaired blue's Tractor Beam")
    r = choose(r, 'Repair your Ship Crane')
    expect(stopped(r)).toBe(true)
  })

  it('Warrior leaves a Flagship alone, and the damaged pieces of its board', () => {
    const { state: base, gate } = flagged(WARRIOR, { crane: 'Starport' })
    const state = hurt(bring(base, 'red', gate, 1, 1), ...onBoard(base, 'red'))
    const after = choose(spend(state, WARRIOR), `Destroy every damaged ship in ${gate}`).state
    expect(shipsOf(after, 'red', gate)).toEqual([])
    expect(flagshipSystem(after, 'red')).toBe(gate)
    expect(onBoard(after, 'red')).toEqual(onBoard(base, 'red'))
  })
})

// --- discarding a Golem ------------------------------------------------------------------------------

describe('Golems: discarded', () => {
  it('a Golem the base rules discard is released and placed Sleeping with a rival', () => {
    const state = filled(filled(holding(set(), 'red', WARRIOR), 'blue'), 'red')
    // Red discards it from the arrange board. Blue is full, so it goes to yellow's Hearth.
    const r = run(state, { type: 'resources/arrange-discard', faction: 'red', token: WARRIOR, then: STOP })
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([WARRIOR])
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

// --- Stone-Speakers -----------------------------------------------------------------------------------

describe('Stone-Speakers: ending the turn on a declaration', () => {
  /** What a declaration by `faction` in `current`'s turn goes on to, as the campaign's hook answers it. */
  const declared = (state: GameState, faction: FactionId, current: FactionId = faction): Action => {
    const during = { ...stoppable(state), current }
    return during.hooks.afterDeclare?.(during, faction, STOP) ?? STOP
  }

  const endTurn: Action = { type: 'turn/end', faction: 'yellow' }
  const rollThen = (r: RuleResult): Action | undefined =>
    asked(r).find((a) => a.type === 'action/skip')?.['then'] as Action | undefined

  it('the Caretaker is asked on every declaration whether to end the turn; nobody else is', () => {
    const state = set()
    expect(hasGuild(state, 'yellow', STONE_SPEAKERS)).toBe(true)
    expect(declared(state, 'yellow')).toEqual({ type: 'campaign/stone-speakers', faction: 'yellow', then: STOP })
    expect(declared(state, 'red')).toEqual(STOP)
    const r = run(state, declared(state, 'yellow'))
    expect(prompt(r)).toBe('Stone-Speakers: end your turn now, take Golems from rivals and roll for Crises?')
    expect(labels(r)).toEqual(['End your turn now', 'Carry on with your turn'])
  })

  it('a declaration in a rival\'s turn asks nothing: there is no turn of the Caretaker\'s to end', () => {
    // As when the Steward's Bargain has the Caretaker secure Populist Demands and declare.
    expect(declared(set(), 'yellow', 'red')).toEqual(STOP)
  })

  it('carrying on goes on with the turn, and nothing is taken or rolled', () => {
    const state = holding(set(), 'red', WARRIOR)
    const r = choose(run(state, declared(state, 'yellow')), 'Carry on with your turn')
    expect(stopped(r)).toBe(true)
    expect(golemsInPlay(r.state).filter((g) => contentsOf(r.state.resources, HEARTH).includes(g))).toEqual([])
    expect(campaignState(r.state).lastEvent).toBeUndefined()
  })

  it('ending it takes rivals\' Golems one at a time onto the Hearth, each keeping its face', () => {
    const state = holding(holding(set(), 'red', WARRIOR), 'blue', SEEKER, false)
    let r = choose(run(state, declared(state, 'yellow')), 'End your turn now')
    expect(r.state.log).toContain('yellow ended their turn with Stone-Speakers')
    expect(prompt(r)).toBe('Stone-Speakers: take any Golems from rivals')
    // A Sleeping Golem does not show which Golem it is.
    expect(labels(r)).toEqual(["Take red's Awake Warrior Golem", "Take blue's Sleeping Golem", 'Take none'])
    r = choose(r, "Take blue's Sleeping Golem")
    expect(contentsOf(r.state.resources, HEARTH)).toEqual([SEEKER])
    expect(isAwake(r.state, SEEKER)).toBe(false)
    expect(r.state.log).toContain("yellow took blue's Sleeping Golem with Stone-Speakers, onto the Golem Hearth")
    expect(prompt(r)).toBe('Stone-Speakers: take another Golem?')
    expect(labels(r)).toEqual(["Take red's Awake Warrior Golem", 'Take no more'])
    r = choose(r, "Take red's Awake Warrior Golem")
    expect(isAwake(r.state, WARRIOR)).toBe(true)
    // Nothing left to take: on to the dice, and the turn ends after them.
    expect(campaignState(r.state).lastEvent?.roller).toBe('yellow')
  })

  describe('held by a player with no Golem Hearth and no slot open', () => {
    /** Red holds Stone-Speakers with every slot full, and blue the Warrior and the Seeker. */
    const full = (rulesVersion = ROOM_FOR_A_GOLEM_FROM): GameState => {
      const state = holding(holding(emptied(set(), 'blue'), 'blue', WARRIOR), 'blue', SEEKER)
      const held = { ...state, courtCards: move(state.courtCards, STONE_SPEAKERS, CourtPile.secured('red')) }
      return { ...filled(held, 'red'), rulesVersion }
    }
    const ended = (state: GameState): RuleResult => choose(run(state, declared(state, 'red')), 'End your turn now')

    it('they take a Golem, make room for it, and may take another', () => {
      const start = ended(full())
      const kept = slotsOf(start.state, 'red').length
      let r = choose(start, "Take blue's Awake Warrior Golem")
      expect(asked(r).every((a) => a.type.startsWith('resources/arrange'))).toBe(true)
      expect(asked(r).some((a) => a.type === 'resources/arrange-done')).toBe(false)
      r = advance(r.state, asked(r).find((a) => a.type === 'resources/arrange-move' && a['token'] === WARRIOR)!, registry)
      r = advance(r.state, asked(r).find((a) => a.type === 'resources/arrange-done')!, registry)
      expect(golemsHeld(r.state, 'red')).toEqual([WARRIOR])
      expect(heldTokens(r.state.resources, slotsOf(r.state, 'red'))).toHaveLength(kept - 1)
      expect(prompt(r)).toBe('Stone-Speakers: take another Golem?')
      expect(labels(r)).toEqual(["Take blue's Awake Seeker Golem", 'Take no more'])
    })

    it('under the older rules they take none', () => {
      expect(ended(full(ROOM_FOR_A_GOLEM_FROM - 1)).state.log).toContain('Stone-Speakers: red has no room for a Golem')
    })
  })

  it('then the dice, for the Crises only, and the end of the turn', () => {
    const state = holding(set(), 'red', WARRIOR)
    const r = choose(run(state, declared(state, 'yellow')), 'End your turn now')
    expect(rollThen(r)).toEqual({ type: 'campaign/event-roll', faction: 'yellow', then: endTurn, crisesOnly: true })
  })

  it('with no rival holding a Golem it rolls straight away', () => {
    const r = choose(run(set(), declared(set(), 'yellow')), 'End your turn now')
    expect(r.state.log).toContain('Stone-Speakers: no rival has a Golem')
    expect(campaignState(r.state).lastEvent?.roller).toBe('yellow')
  })

  it('Crises rolled resolve; Edicts rolled do nothing', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 12 && seen.size < 2; seed++) {
      const roll: Action = { type: 'campaign/event-roll', faction: 'yellow', then: STOP, crisesOnly: true }
      const r = run(set(seed), roll)
      const outcome = campaignState(r.state).lastEvent!.outcome
      seen.add(outcome)
      expect(asked(r)[0]?.type).toBe('campaign/event-continue')
      // Read on through every stop: an Edicts roll goes straight on, a Crises roll through them.
      let on = readOn(r, registry)
      for (let i = 0; i < 50 && !stopped(on); i++) {
        expect(asked(on).some((a) => a.type.startsWith('campaign/policy'))).toBe(false)
        on = readOn(advance(on.state, asked(on)[0]!, registry), registry)
      }
      expect(stopped(on)).toBe(true)
      if (outcome === 'edicts') expect(on.state.log.some((l) => /Blight crises|Golem Hearth: a crisis/.test(l))).toBe(false)
      else expect(on.state.log.some((l) => /Golem Hearth: a crisis/.test(l))).toBe(true)
    }
    expect([...seen].sort()).toEqual(['crises', 'edicts'])
  })
})
