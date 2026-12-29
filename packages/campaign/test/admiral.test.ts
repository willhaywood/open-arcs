/**
 * The Admiral (Fate 7, Act I).
 *
 * The Admiral's setup is Imperial Officers, the Use Imperial Foundries edict, and the First Regent
 * tile unless the Steward is in play. Imperial Officers lifts the Presence Law for its holder on
 * their turn (control, battle and repair with any Imperial ships) and the Movement Law's one
 * Imperial ship for each Loyal ship, and is buried when an outlaw holds it. The objective starts at
 * 13: 1 for each Imperial ship anyone places while the Admiral is winning an ambition, and 1 for
 * each Trophy taken in a battle the Admiral attacks with Imperial ships, both while a regent.
 */

import {
  Continue as C,
  CourtPile,
  IMPERIAL_OFFICERS,
  Location,
  advance,
  applyExternal,
  battleFleet,
  canTake,
  connectedSystems,
  contentsOf,
  courtCard,
  hasGuild,
  move,
  parseFigureId,
  replayGame,
  rules,
  startGame,
  system as systemInfo,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ADMIRAL_OBJECTIVE,
  FATE,
  FATES,
  IMPERIAL_FOUNDRIES,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  objectiveOf,
  withCampaignState,
} from '../src/index.js'
import type { FateId } from '../src/index.js'
import { noteImperialAttack, winningAmbition } from '../src/admiral.js'
import { readOn } from './read-on.js'
import { actOneOver, atActTwo } from './act-one.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const STOP: Action = { type: 'test/stop' }

const options = (players: number, seed: number, fates: Partial<Record<FactionId, FateId>> = {}) =>
  campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), fates) })

/** Setup's placements made, the first offered each time, or a Starport where `starports` says so. */
function afterSetup(
  seed: number,
  players = 3,
  fates: Partial<Record<FactionId, FateId>> = {},
  starports = false,
): RuleResult {
  let r = startGame(options(players, seed, fates), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    const offered = r.continue.actions
    const pick = (starports ? offered.find((a) => a['piece'] === 'Starport') : undefined) ?? offered[0]!
    r = applyExternal(r, pick, registry)
  }
  return r
}

/**
 * A three-player game after setup. Yellow is the Admiral, with no Steward at the table, so it is
 * the First Regent, and it is yellow's turn.
 */
const set = (seed = 5): GameState => ({
  ...afterSetup(seed, 3, { red: 'partisan', yellow: 'admiral', blue: 'founder' }).state,
  current: 'yellow',
})

const run = (state: GameState, action: Action): RuleResult => advance(stoppable(state), action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return advance(r.state, pick, registry)
}

const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')

const piecesAt = (state: GameState, s: SystemId, color: string, piece: string): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  })

const reserveOf = (state: GameState, color: string, piece: string): FigureId[] =>
  contentsOf(state.figures, Location.reserve(color as FactionId)).filter((id) => parseFigureId(id).piece === piece)

/** `n` of `color`'s `piece`s from its reserve into `s`. */
function adding(state: GameState, s: SystemId, color: string, piece: string, n = 1): GameState {
  let figures = state.figures
  for (const id of reserveOf(state, color, piece).slice(0, n)) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}

/** Every piece of `color` taken off `s`. */
function clearing(state: GameState, s: SystemId, color: string): GameState {
  let figures = state.figures
  for (const id of contentsOf(state.figures, Location.system(s))) {
    if (parseFigureId(id).color === color) figures = move(figures, id, Location.reserve(color as FactionId))
  }
  return { ...state, figures }
}

/** A system with fresh Imperial ships and no piece of yellow's or blue's. */
function imperialAway(state: GameState): SystemId {
  const s = state.board.systems.find(
    (x) =>
      piecesAt(state, x, 'empire', 'Ship').some((id) => !state.damaged.includes(id)) &&
      !contentsOf(state.figures, Location.system(x)).some((id) => ['yellow', 'blue'].includes(parseFigureId(id).color)),
  )
  if (s === undefined) throw new Error('no Imperial system without yellow or blue')
  return s
}

/** A planet with fresh Imperial ships and nothing else, its building slots open. */
function imperialPlanet(state: GameState): { state: GameState; s: SystemId } {
  const s = state.board.systems.find(
    (x) =>
      (systemInfo(x).buildingSlots ?? 0) > 0 &&
      piecesAt(state, x, 'empire', 'Ship').some((id) => !state.damaged.includes(id)),
  )
  if (s === undefined) throw new Error('no planet with fresh Imperial ships')
  let cleared = state
  for (const color of ['red', 'yellow', 'blue', 'free', 'blights']) cleared = clearing(cleared, s, color)
  return { state: cleared, s }
}

/** What `faction` is offered to build in `s`, by piece. */
function buildsIn(state: GameState, faction: FactionId, s: SystemId): unknown[] {
  const r = run(state, { type: 'action/take', faction, action: 'Build', then: STOP })
  return asked(r).filter((a) => a.type === 'action/build' && a['system'] === s).map((a) => a['piece'])
}

/** `faction` holds `n` Trophies (red's ships), which is their Warlord. */
function trophies(state: GameState, faction: FactionId, n: number): GameState {
  let figures = state.figures
  for (const id of reserveOf(state, 'red', 'Ship').slice(0, n)) figures = move(figures, id, Location.trophies(faction))
  return { ...state, figures }
}

/** Warlord declared, with yellow leading it alone. */
const winning = (state: GameState): GameState => ({
  ...trophies(state, 'yellow', 2),
  declared: [{ ambition: 'Warlord', marker: state.ambitionable[0]!, round: 1 }],
})

const outlaw = (state: GameState, faction: FactionId): GameState =>
  withCampaignState(state, { regents: campaignState(state).regents.filter((f) => f !== faction) })

// --- setup -------------------------------------------------------------------------------------

describe('the Admiral\'s setup', () => {
  it('the Admiral is the seventh fate built, and it is Fate Set 7', () => {
    expect(FATES).toContain('admiral')
    expect(FATE.admiral).toMatchObject({ name: 'Admiral', objective: 'Prove Yourself as a New Admiral', set: 7 })
    expect(FATE.admiral.cards).toEqual([IMPERIAL_OFFICERS])
    expect(FATE.admiral.edicts).toEqual([
      { id: IMPERIAL_FOUNDRIES, name: 'Use Imperial Foundries', until: 'the end of Act I, with the objective failed' },
    ])
  })

  it('gains Imperial Officers, which cannot be raided', () => {
    const state = set()
    expect(hasGuild(state, 'yellow', IMPERIAL_OFFICERS)).toBe(true)
    expect(contentsOf(state.courtCards, CourtPile.secured('yellow'))).toContain(IMPERIAL_OFFICERS)
    expect(courtCard(IMPERIAL_OFFICERS).keys).toBe(0)
    expect(state.log).toContain('Use Imperial Foundries was added to the rules booklet')
  })

  it('the objective marker starts at 13 at any count of players', () => {
    expect(ADMIRAL_OBJECTIVE).toEqual({ 2: 13, 3: 13, 4: 13 })
    for (const players of [2, 3, 4]) expect(objectiveOf(afterSetup(5, players, { yellow: 'admiral' }).state, 'yellow')).toBe(13)
  })

  it('takes the First Regent tile, unless the Steward is in play, before or after it', () => {
    expect(campaignState(set()).firstRegent).toBe('yellow')
    expect(campaignState(afterSetup(5, 3, { red: 'steward', yellow: 'admiral' }).state).firstRegent).toBe('red')
    expect(campaignState(afterSetup(5, 3, { yellow: 'admiral', blue: 'steward' }).state).firstRegent).toBe('blue')
  })
})

// --- Imperial Officers ---------------------------------------------------------------------------

describe('Imperial Officers: the Presence Law lifted', () => {
  it('on the holder\'s turn, every system the Empire controls is theirs, with no piece of theirs there', () => {
    const state = set()
    const s = imperialAway(state)
    expect(rules(state, 'yellow', s)).toBe(true)
    // Not on another's turn, and not for a regent without the card.
    expect(rules({ ...state, current: 'blue' }, 'yellow', s)).toBe(false)
    expect(rules({ ...state, current: 'blue' }, 'blue', s)).toBe(false)
  })

  it('on the holder\'s turn, the Imperial ships anywhere are a fleet to battle with', () => {
    const state = set()
    const s = imperialAway(state)
    expect(battleFleet(state, s, 'yellow')).toEqual(piecesAt(state, s, 'empire', 'Ship'))
    const offTurn: GameState = { ...state, current: 'blue' }
    expect(battleFleet(offTurn, s, 'yellow')).toEqual([])
  })

  it('on the holder\'s turn, a damaged Imperial ship anywhere may be repaired', () => {
    const state = set()
    const s = imperialAway(state)
    const ship = piecesAt(state, s, 'empire', 'Ship')[0]!
    const damaged = { ...state, damaged: [...state.damaged, ship] }
    expect(damaged.hooks.mayRepair?.(damaged, 'yellow', ship)).toBe(true)
    expect(damaged.hooks.mayRepair?.(damaged, 'blue', ship)).toBe(false)
  })

  it('on the holder\'s turn, they build at Imperial ships anywhere, and it arrives fresh', () => {
    const { state, s } = imperialPlanet(set())
    const built = choose(run(state, { type: 'action/take', faction: 'yellow', action: 'Build', then: STOP }), `Build City in ${s}`)
    const city = piecesAt(built.state, s, 'yellow', 'City')
    expect(city).toHaveLength(1)
    expect(built.state.damaged).not.toContain(city[0])
    // At a damaged Imperial ship too.
    const hurt = { ...state, damaged: [...state.damaged, ...piecesAt(state, s, 'empire', 'Ship')] }
    expect(buildsIn(hurt, 'yellow', s)).toEqual(['City', 'Starport'])
  })

  it('a regent without the card builds only where they have a piece, and the holder only on their turn', () => {
    const { state, s } = imperialPlanet(set())
    expect(buildsIn({ ...state, current: 'blue' }, 'blue', s)).toEqual([])
    expect(state.hooks.mayBuildIn?.(state, 'yellow', s)).toBe(true)
    expect(state.hooks.mayBuildIn?.({ ...state, current: 'blue' }, 'yellow', s)).toBeUndefined()
  })

  it('a fleet of the holder\'s brings any number of Imperial ships; a regent without it one for each of their own', () => {
    let state = set()
    const s = imperialAway(state)
    const imperial = piecesAt(state, s, 'empire', 'Ship').length
    state = adding(adding(state, s, 'empire', 'Ship', 4 - imperial), s, 'yellow', 'Ship')
    state = adding(state, s, 'blue', 'Ship')
    const to = state.board.systems.find((x) => x !== s)!
    const moving = (f: FactionId): Action => ({ type: 'action/move-ships', faction: f, from: s, to, count: 1, then: STOP })
    expect(labels(run(state, moving('yellow')))[0]).toBe('Bring 4 Imperial ships')
    expect(labels(run({ ...state, current: 'blue' }, moving('blue')))[0]).toBe('Bring 1 Imperial ship')
  })

  it('is buried in the Court deck when its holder becomes an Outlaw', () => {
    const r = run(set(), { type: 'campaign/leave-empire', faction: 'yellow', then: STOP })
    expect(hasGuild(r.state, 'yellow', IMPERIAL_OFFICERS)).toBe(false)
    expect(contentsOf(r.state.courtCards, CourtPile.deck()).at(-1)).toBe(IMPERIAL_OFFICERS)
    expect(r.state.log).toContain('yellow is an Outlaw: Imperial Officers was buried in the Court deck')
  })

  it('an Outlaw holding it from anywhere buries it before play goes on', () => {
    const r = run(outlaw(set(), 'yellow'), STOP)
    expect(stopped(r)).toBe(true)
    expect(hasGuild(r.state, 'yellow', IMPERIAL_OFFICERS)).toBe(false)
  })

  it('a regent who holds it has its powers, Admiral or not', () => {
    const state = { ...set(), current: 'blue' as FactionId }
    const given = { ...state, courtCards: move(state.courtCards, IMPERIAL_OFFICERS, CourtPile.secured('blue')) }
    const s = given.board.systems.find(
      (x) =>
        piecesAt(given, x, 'empire', 'Ship').some((id) => !given.damaged.includes(id)) &&
        !contentsOf(given.figures, Location.system(x)).some((id) => parseFigureId(id).color === 'blue'),
    )!
    expect(rules(given, 'blue', s)).toBe(true)
  })
})

// --- the objective -----------------------------------------------------------------------------

describe('Imperial Officers: Imperial ships moved alone', () => {
  /** Every piece off `s`. */
  const emptied = (state: GameState, s: SystemId): GameState =>
    ['red', 'yellow', 'blue', 'empire', 'free', 'blights'].reduce((x, c) => clearing(x, s, c), state)

  /**
   * A planet beside a gate that has a further gate beyond it, all three cleared, with `ships`
   * Imperial ships on the planet and, where `port` says so, a starport of yellow's there.
   */
  function launchpad(ships: number, port: boolean): { state: GameState; planet: SystemId; gate: SystemId; beyond: SystemId } {
    const base = set()
    for (const planet of base.board.systems) {
      if (systemInfo(planet).isGate) continue
      for (const gate of connectedSystems(base.board, planet)) {
        if (!systemInfo(gate).isGate) continue
        const beyond = connectedSystems(base.board, gate).find((x) => x !== planet && systemInfo(x).isGate)
        if (beyond === undefined) continue
        let state = [planet, gate, beyond].reduce(emptied, base)
        state = adding(state, planet, 'empire', 'Ship', ships)
        if (port) state = adding(state, planet, 'yellow', 'Starport')
        return { state, planet, gate, beyond }
      }
    }
    throw new Error('no planet beside a gate with a gate beyond')
  }

  const take = (state: GameState, faction: FactionId = 'yellow'): RuleResult =>
    run(state, { type: 'action/take', faction, action: 'Move', then: STOP })
  const picks = (r: RuleResult): Action[] => asked(r).filter((a) => a.type === 'campaign/imperial-pick')

  it('a Move offers the holder Imperial ships from a system with none of theirs; nobody else', () => {
    const { state, planet, gate } = launchpad(2, false)
    const r = take(state)
    expect(picks(r).map((a) => [a['from'], a['to']])).toContainEqual([planet, gate])
    expect(labels(r)).toContain(`Move Imperial ships ${planet} → ${gate} (2 ships)`)
    // Blue is a regent without the card.
    expect(picks(take({ ...state, current: 'blue' }, 'blue'))).toEqual([])
  })

  it('moves the number chosen, and with no starport the move ends there', () => {
    const { state, planet, gate } = launchpad(3, false)
    let r = choose(take(state), `Move Imperial ships ${planet} → ${gate} (3 ships)`)
    expect(labels(r)).toEqual(['Move 3 Imperial ships to ' + gate, 'Move 2 Imperial ships to ' + gate, 'Move 1 Imperial ship to ' + gate, 'Cancel'])
    r = choose(r, `Move 2 Imperial ships to ${gate}`)
    expect(stopped(r)).toBe(true)
    expect(piecesAt(r.state, gate, 'empire', 'Ship')).toHaveLength(2)
    expect(piecesAt(r.state, planet, 'empire', 'Ship')).toHaveLength(1)
    expect(r.state.log).toContain(`yellow moved 2 Imperial ships ${planet} → ${gate}`)
  })

  it('beside a damaged Imperial ship, the holder chooses which go', () => {
    let { state, planet, gate } = launchpad(3, false)
    const damaged = piecesAt(state, planet, 'empire', 'Ship')[0]!
    state = { ...state, damaged: [...state.damaged, damaged] }
    const asked = choose(take(state), `Move Imperial ships ${planet} → ${gate} (3 ships)`)
    expect(labels(asked)).toEqual([
      `Move 3 Imperial ships (2 fresh, 1 damaged) to ${gate}`,
      `Move 2 fresh Imperial ships to ${gate}`,
      `Move 2 Imperial ships (1 fresh, 1 damaged) to ${gate}`,
      `Move 1 fresh Imperial ship to ${gate}`,
      `Move 1 damaged Imperial ship to ${gate}`,
      'Cancel',
    ])

    const fresh = choose(asked, `Move 2 fresh Imperial ships to ${gate}`)
    expect(piecesAt(fresh.state, gate, 'empire', 'Ship')).toHaveLength(2)
    expect(piecesAt(fresh.state, planet, 'empire', 'Ship')).toEqual([damaged])

    const hurt = choose(asked, `Move 1 damaged Imperial ship to ${gate}`)
    expect(piecesAt(hurt.state, gate, 'empire', 'Ship')).toEqual([damaged])
    expect(piecesAt(hurt.state, planet, 'empire', 'Ship')).toHaveLength(2)
    expect(hurt.state.log).toContain(`yellow moved 1 Imperial ship ${planet} → ${gate}`)
  })

  it('a Move is open to the holder with Imperial ships and no ship of their own on the map', () => {
    let { state } = launchpad(2, false)
    for (const s of state.board.systems) state = clearing(state, s, 'yellow')
    expect(canTake(state, 'yellow', 'Move', STOP)).toBe(true)
    expect(canTake(withCampaignState(state, { regents: ['red', 'blue'] }), 'yellow', 'Move', STOP)).toBe(false)
  })

  it('where the holder has ships, their fleet\'s question offers the Imperial ships alone', () => {
    let { state, planet, gate } = launchpad(2, false)
    state = adding(state, planet, 'yellow', 'Ship', 2)
    const pick: Action = { type: 'action/move-pick', faction: 'yellow', from: planet, to: gate, then: STOP }
    expect(picks(take(state)).some((a) => a['from'] === planet)).toBe(false)
    let r = run(state, pick)
    expect(labels(r)).toEqual(['Move 2 ships to ' + gate, 'Move 1 ship to ' + gate, 'Only Imperial ships', 'Cancel'])
    r = choose(choose(r, 'Only Imperial ships'), `Move 2 Imperial ships to ${gate}`)
    expect(piecesAt(r.state, gate, 'empire', 'Ship')).toHaveLength(2)
    expect(piecesAt(r.state, planet, 'yellow', 'Ship')).toHaveLength(2)
    // A regent without the card is not offered it.
    const given = { ...state, courtCards: move(state.courtCards, IMPERIAL_OFFICERS, CourtPile.secured('red')) }
    expect(labels(run(given, pick))).not.toContain('Only Imperial ships')
  })

  it('from the holder\'s starport into a gate, the Imperial ships run on along the gates', () => {
    const { state, planet, gate, beyond } = launchpad(2, true)
    expect(labels(take(state))).toContain(`Move Imperial ships ${planet} → ${gate} (2 ships) — and further`)
    let r = choose(choose(take(state), `Move Imperial ships ${planet} → ${gate} (2 ships) — and further`), `Move 2 Imperial ships to ${gate}`)
    expect(labels(r)).toContain('Stop here')
    const onward = asked(r).find((a) => a.type === 'action/move-more' && a['to'] === beyond)!
    r = advance(r.state, onward, registry)
    r = choose(r, `Continue 1 ship to ${beyond} (leave 1 behind)`)
    expect(piecesAt(r.state, beyond, 'empire', 'Ship')).toHaveLength(1)
    expect(piecesAt(r.state, gate, 'empire', 'Ship')).toHaveLength(1)
    expect(r.state.log).toContain(`yellow continued 1 Imperial ship to ${beyond} (1 stayed behind)`)
    expect(campaignState(r.state).escorting).toBe(false)
  })

  describe('on a later leg of a mixed run', () => {
    /** Yellow's `own` ships and both Imperial ships at the gate, asked how many go to `beyond`. */
    const mixed = (own: number): { r: RuleResult; gate: SystemId; beyond: SystemId } => {
      const { state, planet, gate, beyond } = launchpad(2, true)
      const start = adding(state, planet, 'yellow', 'Ship', own)
      let r = run(start, { type: 'action/move-ships', faction: 'yellow', from: planet, to: gate, count: own, then: STOP })
      r = choose(r, 'Bring 2 Imperial ships')
      const onward = asked(r).find((a) => a.type === 'action/move-more' && a['to'] === beyond)!
      return { r: advance(r.state, onward, registry), gate, beyond }
    }

    it('the holder may send its Imperial ships on alone, and leave their own at the gate', () => {
      const { r, gate, beyond } = mixed(2)
      expect(labels(r)).toEqual([
        `Continue 2 ships to ${beyond}`,
        `Continue 1 ship to ${beyond} (leave 1 behind)`,
        'Only Imperial ships',
        'Stop here',
      ])
      const many = choose(r, 'Only Imperial ships')
      expect(labels(many)).toEqual([`Continue 2 ships to ${beyond}`, `Continue 1 ship to ${beyond} (leave 1 behind)`, 'Stop here'])
      const on = choose(many, `Continue 1 ship to ${beyond} (leave 1 behind)`)
      expect(piecesAt(on.state, beyond, 'empire', 'Ship')).toHaveLength(1)
      expect(piecesAt(on.state, beyond, 'yellow', 'Ship')).toEqual([])
      expect(piecesAt(on.state, gate, 'empire', 'Ship')).toHaveLength(1)
      expect(piecesAt(on.state, gate, 'yellow', 'Ship')).toHaveLength(2)
      // The run is theirs from here: the next leg is of the one that went.
      const next = asked(on).find((a) => a.type === 'action/move-more')
      expect((next?.['group'] as string[]).map((id) => parseFigureId(id).color)).toEqual(['empire'])
    })

    it('a run of one ship, asked no "how many?", is asked with the Imperial ships it brings', () => {
      const { r, gate, beyond } = mixed(1)
      expect(labels(r)).toEqual(['Bring 2 Imperial ships', 'Bring 1 Imperial ship', 'No Imperial ships', 'Only Imperial ships'])
      const on = choose(choose(r, 'Only Imperial ships'), `Continue 2 ships to ${beyond}`)
      expect(piecesAt(on.state, beyond, 'empire', 'Ship')).toHaveLength(2)
      expect(piecesAt(on.state, gate, 'yellow', 'Ship')).toHaveLength(1)
    })

    it('a regent without the card is not offered it, nor the holder once the Imperial ships are dropped', () => {
      const { r } = mixed(2)
      const given = { ...r.state, courtCards: move(r.state.courtCards, IMPERIAL_OFFICERS, CourtPile.secured('red')) }
      const { gate, beyond } = mixed(2)
      const own = piecesAt(r.state, gate, 'yellow', 'Ship')
      const along = piecesAt(r.state, gate, 'empire', 'Ship')
      const onward: Action = { type: 'action/move-more', faction: 'yellow', to: beyond, group: own, escort: along, then: STOP }
      expect(labels(run(r.state, onward))).toContain('Only Imperial ships')
      expect(labels(run(given, onward))).not.toContain('Only Imperial ships')
      expect(labels(run(r.state, { ...onward, escort: [] }))).not.toContain('Only Imperial ships')
    })
  })

  it('an Outlaw\'s gate ends the run; a rival regent\'s does not', () => {
    const { state, planet, gate } = launchpad(2, true)
    const go = (s: GameState): RuleResult =>
      choose(run(s, { type: 'campaign/imperial-pick', faction: 'yellow', from: planet, to: gate, then: STOP }), `Move 2 Imperial ships to ${gate}`)
    const regentGate = adding(state, gate, 'blue', 'Ship', 3)
    expect(stopped(go(regentGate))).toBe(false)
    const outlawGate = outlaw(adding(state, gate, 'red', 'Ship', 3), 'red')
    expect(rules(outlawGate, 'red', gate)).toBe(true)
    expect(stopped(go(outlawGate))).toBe(true)
  })
})

describe('Prove Yourself as a New Admiral', () => {
  it('winning is first and untied in a declared ambition; an undeclared lead wins nothing', () => {
    const state = set()
    expect(winningAmbition(winning(state), 'yellow')).toBe(true)
    expect(winningAmbition(trophies(state, 'yellow', 2), 'yellow')).toBe(false)
    expect(winningAmbition(trophies(winning(state), 'blue', 2), 'yellow')).toBe(false)
  })

  it('each Imperial ship the Policy of Escalation places while the Admiral is winning advances it 1', () => {
    const state = winning(set())
    const s = imperialAway(state)
    const r = run(state, { type: 'campaign/requisition', faction: 'yellow', system: s, then: STOP })
    expect(marker(r.state)).toBe(11)
    expect(r.state.log).toContain('yellow advanced their objective 2 for Imperial ships placed while winning an ambition: 11 to go')
  })

  it('nothing while not winning, nor as an Outlaw', () => {
    const state = set()
    const s = imperialAway(state)
    const requisition: Action = { type: 'campaign/requisition', faction: 'yellow', system: s, then: STOP }
    expect(marker(run(state, requisition).state)).toBe(13)
    expect(marker(run(outlaw(winning(state), 'yellow'), requisition).state)).toBe(13)
  })

  it('nothing in Act II, where a kept Admiral has another objective card', () => {
    const state = { ...winning(set()), act: 2 }
    const s = imperialAway(state)
    expect(marker(run(state, { type: 'campaign/requisition', faction: 'yellow', system: s, then: STOP }).state)).toBe(13)
  })
})

describe('Use Imperial Foundries', () => {
  /** Yellow with a starport and a fresh and a damaged ship in a system of its own. */
  function foundry(): { state: GameState; s: SystemId } {
    let state = set()
    const s = state.board.systems.find((x) => piecesAt(state, x, 'yellow', 'Ship').length > 0)!
    if (piecesAt(state, s, 'yellow', 'Starport').length === 0) state = adding(state, s, 'yellow', 'Starport')
    state = clearing(state, s, 'yellow')
    state = adding(adding(state, s, 'yellow', 'Starport'), s, 'yellow', 'Ship', 2)
    const ships = piecesAt(state, s, 'yellow', 'Ship')
    return { state: { ...state, damaged: [...state.damaged, ships[1]!] }, s }
  }

  it('the holder may replace a fresh or a damaged ship at each starport, or keep them', () => {
    const { state, s } = foundry()
    const r = run(state, { type: 'campaign/foundries', then: STOP })
    expect(labels(r)).toEqual([
      `Replace a fresh ship in ${s} with an Imperial ship`,
      `Replace a damaged ship in ${s} with an Imperial ship`,
      `Keep your ships in ${s}`,
    ])
    expect(stopped(choose(r, `Keep your ships in ${s}`))).toBe(true)
  })

  it('a replaced ship goes home and an Imperial ship takes its place as it stood, here damaged', () => {
    const { state, s } = foundry()
    const damaged = piecesAt(state, s, 'yellow', 'Ship').find((id) => state.damaged.includes(id))!
    const r = choose(run(state, { type: 'campaign/foundries', then: STOP }), `Replace a damaged ship in ${s} with an Imperial ship`)
    expect(stopped(r)).toBe(true)
    expect(contentsOf(r.state.figures, Location.reserve('yellow'))).toContain(damaged)
    expect(r.state.damaged).not.toContain(damaged)
    const placed = piecesAt(r.state, s, 'empire', 'Ship').filter((id) => !piecesAt(state, s, 'empire', 'Ship').includes(id))
    expect(placed).toHaveLength(1)
    expect(r.state.damaged).toContain(placed[0])
    // Not winning an ambition: nothing to the objective.
    expect(marker(r.state)).toBe(13)
  })

  it('a fresh ship is replaced by a fresh one; placed while the Admiral is winning, it advances 1', () => {
    const { state, s } = foundry()
    const r = choose(run(winning(state), { type: 'campaign/foundries', then: STOP }), `Replace a fresh ship in ${s} with an Imperial ship`)
    const placed = piecesAt(r.state, s, 'empire', 'Ship').filter((id) => !piecesAt(state, s, 'empire', 'Ship').includes(id))
    expect(r.state.damaged).not.toContain(placed[0])
    expect(marker(r.state)).toBe(12)
  })

  it('with nobody holding Imperial Officers, nothing happens', () => {
    const { state } = foundry()
    const gone = { ...state, courtCards: move(state.courtCards, IMPERIAL_OFFICERS, CourtPile.deck()) }
    const r = run(gone, { type: 'campaign/foundries', then: STOP })
    expect(stopped(r)).toBe(true)
    expect(r.state.log).toContain('Use Imperial Foundries: nobody has Imperial Officers')
  })

  it('resolves after Govern the Imperial Reach', () => {
    const { state, s } = foundry()
    let r = run(state, { type: 'campaign/edicts', then: STOP })
    expect(asked(r)[0]?.type).toBe('campaign/policy-enforce')
    const change = asked(r).find((a) => a.type === 'campaign/policy-switch')!
    // The changed Policy is a stop of its own, and the Foundries follow it.
    r = readOn(advance(r.state, change, registry), registry)
    expect(labels(r)).toContain(`Keep your ships in ${s}`)
  })

  it('is not in a game without the Admiral', () => {
    const state = afterSetup(5, 3, { yellow: 'partisan' }).state
    const r = run(state, { type: 'campaign/edicts', then: STOP })
    const change = asked(r).find((a) => a.type === 'campaign/policy-switch')!
    expect(stopped(readOn(advance(r.state, change, registry), registry))).toBe(true)
  })
})

describe('Demonstrate the Navy\'s Might', () => {
  /** Yellow attacks a damaged Free city in a system of Imperial ships; `imperial` says whether they came. */
  function battle(imperial: boolean, extra: Partial<Record<string, unknown>> = {}): { state: GameState; hit: Action } {
    let state = set()
    const s = imperialAway(state)
    state = adding(adding(state, s, 'free', 'City'), s, 'yellow', 'Ship')
    const city = piecesAt(state, s, 'free', 'City')[0]!
    state = withCampaignState({ ...state, damaged: [...state.damaged, city] }, { imperialAttack: imperial })
    const ctx = {
      faction: 'yellow',
      system: s,
      enemy: 'free',
      self: 0,
      intercepted: 0,
      ships: 0,
      buildings: 1,
      keys: 0,
      razed: false,
      then: STOP,
      ...extra,
    }
    return { state, hit: { type: 'battle/hit', faction: 'yellow', ctx, phase: 'buildings', target: city } }
  }

  it('a Trophy taken attacking with Imperial ships advances it 1', () => {
    const { state, hit } = battle(true)
    const r = run(state, hit)
    expect(contentsOf(r.state.figures, Location.trophies('yellow'))).toContain(hit['target'])
    expect(marker(r.state)).toBe(12)
    expect(r.state.log).toContain('yellow advanced their objective 1 for Trophies taken attacking with Imperial ships: 12 to go')
  })

  it('nothing without Imperial ships attacking, as an Outlaw, or by Galactic Rifles', () => {
    expect(marker(run(battle(false).state, battle(false).hit).state)).toBe(13)
    const { state, hit } = battle(true)
    expect(marker(run(withCampaignState(state, { regents: ['red', 'blue'] }), hit).state)).toBe(13)
    const rifles = battle(true, { rifles: true })
    expect(marker(run(rifles.state, rifles.hit).state)).toBe(13)
  })

  it('nothing in Act II, where a Free city taken with Imperial ships is no Outlaw piece', () => {
    const { state, hit } = battle(true)
    const r = run({ ...state, act: 2 }, hit)
    expect(contentsOf(r.state.figures, Location.trophies('yellow'))).toContain(hit['target'])
    expect(marker(r.state)).toBe(13)
  })

  it('whether Imperial ships attack is read from the Admiral\'s fleet as the dice are rolled', () => {
    const state = set()
    const s = imperialAway(state)
    const roll = (f: FactionId): Action => ({ type: 'battle/roll', faction: f, system: s, enemy: 'free' })
    expect(campaignState(noteImperialAttack(state, roll('yellow'))).imperialAttack).toBe(true)
    expect(campaignState(noteImperialAttack(outlaw(state, 'yellow'), roll('yellow'))).imperialAttack).toBe(false)
    // A regent that chose to attack alone has no Imperial ship in the fleet.
    const alone = withCampaignState(state, { regentAttack: { faction: 'yellow', system: s, alone: true } })
    expect(campaignState(noteImperialAttack(alone, roll('yellow'))).imperialAttack).toBe(false)
    const elsewhere = state.board.systems.find((x) => piecesAt(state, x, 'empire', 'Ship').length === 0)!
    const away = { ...roll('yellow'), system: elsewhere }
    expect(campaignState(noteImperialAttack(adding(state, elsewhere, 'yellow', 'Ship'), away)).imperialAttack).toBe(false)
    expect(campaignState(noteImperialAttack({ ...state, current: 'blue' }, roll('blue'))).imperialAttack).toBe(false)
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

/** A player who answers at random, battles when it can, and replaces ships at the Foundries. */
function player(ask: { actions: readonly Action[] }, seed: number, i: number): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const replace = of('campaign/foundry').filter((a) => a['ship'] !== undefined)
  if (replace.length > 0 && roll(3, 1) !== 0) return replace[0]!
  const take = of('action/take').find((a) => a['action'] === 'Battle')
  if (take !== undefined && roll(2, 2) === 0) return take
  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return of('action/skip')[0] ?? call
  const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
  const pool = roll(5, 8) !== 0 && real.length > 0 ? real : ask.actions
  return (
    of('campaign/mirror')[0] ??
    (roll(2, 10) === 0 ? of('ambition/declare')[0] : undefined) ??
    pool[(seed * 7 + i * 13) % pool.length]!
  )
}

describe('whole games with an Admiral', () => {
  it('the marker only moves down, and only while a regent; Officers is never an Outlaw\'s; every save replays', () => {
    const seen = { trophies: 0, foundries: 0, alone: 0, runs: 0 }

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 6; seed++) {
        const holder = SEATS[seed % players]!
        const fates = { [holder]: 'admiral' as const }
        const o = options(players, seed, fates)
        // Starports at setup, so the Foundries have ships to replace.
        let r = afterSetup(seed, players, fates, true)
        let now = ADMIRAL_OBJECTIVE[players]!

        for (let i = 0; i < 9000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const before = r.state
          r = applyExternal(r, player(ask, seed, i), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's
          const at = objectiveOf(r.state, holder)!
          // Every player has a marker.
          expect(Object.keys(campaignState(r.state).objectives).sort()).toEqual([...r.state.factions].sort())
          expect(at).toBeGreaterThanOrEqual(0)
          expect(at).toBeLessThanOrEqual(now)
          if (at < now) expect(campaignState(before).regents).toContain(holder)
          now = at
          for (const f of r.state.factions) {
            if (hasGuild(r.state, f, IMPERIAL_OFFICERS)) expect(campaignState(r.state).regents).toContain(f)
          }
        }
        expect(actOneOver(r), `${players}p seed ${seed}`).toBe(true)

        for (const line of r.state.log) {
          if (line.includes('for Trophies taken')) seen.trophies += 1
          if (line.includes('(Use Imperial Foundries)')) seen.foundries += 1
          if (/ moved \d+ Imperial ships? /.test(line)) seen.alone += 1
          if (/ continued \d+ Imperial ships? /.test(line)) seen.runs += 1
        }

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state)).toEqual(campaignState(r.state))
      }
    }

    expect(seen.foundries).toBeGreaterThan(3)
    // Random play seldom has the Admiral a regent and winning an ambition as Imperial ships are
    // placed: one game in these tables reached it once, and none since a Cancel gave the pip back.
    // Placing while winning has its own tests above.
    expect(seen.trophies).toBeGreaterThan(0)
    expect(seen.alone).toBeGreaterThan(0)
    expect(seen.runs).toBeGreaterThan(0)
    // Random play does not leave the Empire with the card in hand; the burial has its own tests above.
  })
})
