/**
 * The Admiral kept for Act II (Fate 7, `command-chaos.ts`), PR K1 of docs/29: offered to a player
 * who completed as the Admiral; the setup, which puts Command Chaos in the Court deck; the
 * objective, moved only while a Regent, by the planets the Empire controls as a chapter ends, by
 * Outlaw pieces taken as Trophies in battle, and by Regent agents captured; Command Chaos's Crisis,
 * and its text when secured; and the Resolution card. That none of Act I's steps moves the marker
 * of a fate kept for Act II is tested beside each step, in that fate's own tests.
 */

import {
  COMMAND_CHAOS,
  Continue as C,
  CourtPile,
  IMPERIAL_OFFICERS,
  Location,
  ROGUE_ADMIRALS,
  RULES_VERSION,
  advance,
  applyExternal,
  attachedCards,
  contentsOf,
  courtSlots,
  locationOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  rules,
  startGame,
  system as systemInfo,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ADMIRAL_ACT_TWO_OBJECTIVE,
  COUNCIL_SLOT,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fateInfo,
  fatesForSeats,
  isBuilt,
  nextFateOf,
  objectiveOf,
  officersAt,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { ADMIRAL_ACT_TWO } from '../src/command-chaos.js'
import { empireControls } from '../src/control.js'
import { advanceForChapterEnd } from '../src/fates.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { hasCrisis } from '../src/steps.js'
import { applyItem } from '../src/summit.js'

import { readOn, rolled } from './read-on.js'

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const run = (state: GameState, action: Action): RuleResult => readOn(advance(stoppable(state), action, registry), registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return readOn(advance(r.state, pick, registry), registry)
}

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Admiral. */
function afterSetup(players = 3, rulesVersion?: number): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats, { red: 'partisan', yellow: 'admiral' }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/**
 * Act II, with yellow the Admiral kept and set up, and every player a Regent but those in
 * `outlaws`.
 */
function table(outlaws: readonly FactionId[] = [], players = 3): GameState {
  const state = { ...afterSetup(players), act: 2, chapter: 1, current: 'yellow' as FactionId }
  const kept = withCampaignState(state, { objectives: {}, imperialAttack: false })
  const set = ADMIRAL_ACT_TWO.setUp(kept, 'yellow', STOP).state
  return empire(set, set.factions.filter((f) => !outlaws.includes(f)))
}

/** Only `regents` inside the Empire, `first` the First Regent. */
const empire = (state: GameState, regents: readonly FactionId[], first: FactionId | undefined = regents.includes('yellow') ? 'yellow' : regents[0]): GameState =>
  withCampaignState(state, { regents, firstRegent: first })

const marker = (r: RuleResult | GameState): number | undefined => objectiveOf('state' in r ? r.state : r, 'yellow')
const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const deck = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())

/** `card` in `pile`, whether or not this game has met either yet. */
function put(state: GameState, card: string, pile: string): GameState {
  let courtCards = state.courtCards
  if (!courtCards.contents.has(pile)) courtCards = register(courtCards, pile)
  if (!courtCards.at.has(card)) courtCards = place(courtCards, [card], CourtPile.deck())
  return { ...state, courtCards: move(courtCards, card, pile) }
}

/** The Court's row holding `cards`, from its first slot. */
function withRow(state: GameState, ...cards: string[]): GameState {
  const slots = courtSlots(state.factions.length)
  let next = state
  for (const n of slots) for (const id of contentsOf(next.courtCards, CourtPile.slot(n))) next = put(next, id, CourtPile.deck())
  cards.forEach((id, i) => (next = put(next, id, CourtPile.slot(slots[i]!))))
  return next
}

/** `n` of `faction`'s agents from supply to `where`. */
function agentsTo(state: GameState, faction: FactionId, where: string, n = 1): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  if (agents.length < n) throw new Error(`${faction} has ${agents.length} agents`)
  for (const id of agents.slice(0, n)) figures = move(figures, id, where)
  return { ...state, figures }
}
const agentsOn = (state: GameState, slot: number): string[] =>
  contentsOf(state.figures, Location.court(slot)).map((id) => parseFigureId(id).color)

const piecesAt = (state: GameState, s: SystemId, color: ColorId, piece: string): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  })

/** `n` of `color`'s `piece`s from its reserve into `s`. */
function adding(state: GameState, s: SystemId, color: ColorId, piece: string, n = 1): GameState {
  const found = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)
  if (found.length < n) throw new Error(`${color} has only ${found.length} ${piece} in reserve`)
  let figures = state.figures
  for (const id of found.slice(0, n)) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}

/** Every piece in `s` back to its reserve. */
function clearing(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  const here = contentsOf(state.figures, Location.system(s))
  for (const id of here) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures, damaged: state.damaged.filter((id) => !here.includes(id)) }
}

const planets = (state: GameState): SystemId[] => state.board.systems.filter((s) => !systemInfo(s).isGate)
const gates = (state: GameState): SystemId[] => state.board.systems.filter((s) => systemInfo(s).isGate)

const secure = (state: GameState, faction: FactionId, slot: number): RuleResult =>
  run(state, { type: 'action/secure', faction, slot, then: STOP })

// --- keeping the fate ----------------------------------------------------------------------------

describe('an Admiral who completed Act I', () => {
  /** The last chapter's win check, with the Admiral's objective complete. */
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }
  const asksYellow = (r: RuleResult): boolean =>
    r.continue.kind === 'ask' && r.continue.faction === 'yellow' && r.continue.actions[0]!.type === 'campaign/choose-fate'

  it('is offered the fate to keep, with no development option, and Act II is set up with it', () => {
    let r = endAct(afterSetup(2))
    while (!asksYellow(r)) r = applyExternal(r, r.continue.kind === 'ask' ? r.continue.actions[0]! : STOP, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('admiral')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'admiral')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('admiral')

    expect(asked(r)[0]!.type).toBe('campaign/act-setup')
    r = applyExternal(r, asked(r)[0]!, registry)
    for (let i = 0; i < 60 && marker(r) === undefined; i++) r = applyExternal(r, asked(r)[0]!, registry)
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('admiral')
    expect(marker(r)).toBe(30)
    expect(r.state.log).toContain("yellow's objective marker starts at 30")
    expect(r.state.log).toContain('Command Chaos was shuffled into the Court deck')
    expect(at(r.state, COMMAND_CHAOS)).toBeDefined()
  })

  it('is not, in a game recorded before the Admiral was built for Act II', () => {
    const r = endAct(afterSetup(2, 21))
    expect(isBuilt('admiral', 2, 21)).toBe(false)
    expect(isBuilt('admiral', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('admiral')
    expect(r.state.log.join('\n')).toContain('the Admiral is not built for Act II')
  })
})

describe('the setup', () => {
  it('puts Command Chaos in the Court deck and the marker on 30, at any count of players', () => {
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      const r = ADMIRAL_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(at(before, COMMAND_CHAOS)).toBeUndefined()
      expect(deck(r.state)).toHaveLength(deck(before).length + 1)
      expect(deck(r.state)).toContain(COMMAND_CHAOS)
      expect(marker(r)).toBe(ADMIRAL_ACT_TWO_OBJECTIVE[players])
      expect(marker(r)).toBe(30)
      expect(r.continue).toEqual(C.then(STOP))
    }
  })

  it('shuffles the deck, the same way from the same state', () => {
    const before = { ...afterSetup(), act: 2 }
    const now = deck(ADMIRAL_ACT_TWO.setUp(before, 'yellow', STOP).state)
    expect(now).toEqual(deck(ADMIRAL_ACT_TWO.setUp(before, 'yellow', STOP).state))
    expect(now.filter((id) => id !== COMMAND_CHAOS)).not.toEqual(deck(before))
  })

  it('has its information by act: Act I as printed, and its own objective in Act II', () => {
    expect(fateInfo('admiral', 1).objective).toBe('Prove Yourself as a New Admiral')
    expect(fateInfo('admiral', 2).objective).toBe("Expand the Navy's Holdings")
    // What its setup puts in the Court, then what its Resolution card does, completed and failed.
    expect(fateInfo('admiral', 2).toCourt?.map((c) => c.id)).toEqual([COMMAND_CHAOS, 'f07-17', 'f07-18', 'f07-15', 'f07-16'])
    // A fate drawn for Act II has one act's information, and that is what it is given.
    expect(fateInfo('warden', 2).objective).toBe(fateInfo('warden', 1).objective)
  })
})

// --- the objective -------------------------------------------------------------------------------

describe("Expand the Navy's Holdings: a chapter's end", () => {
  /**
   * Every system emptied, an Imperial ship at 3 planets and 1 gate, and a damaged one at a 4th
   * planet.
   */
  function holdings(outlaws: readonly FactionId[] = []): GameState {
    let state = table(outlaws)
    for (const s of state.board.systems) state = clearing(state, s)
    const [a, b, c, hurt] = planets(state) as [SystemId, SystemId, SystemId, SystemId]
    for (const s of [a, b, c, hurt, gates(state)[0]!]) state = adding(state, s, 'empire', 'Ship')
    return { ...state, damaged: [...state.damaged, piecesAt(state, hurt, 'empire', 'Ship')[0]!] }
  }

  it('is worth 1 for each planet the Empire controls, and nothing for a gate or a damaged ship', () => {
    const state = holdings()
    expect(state.board.systems.filter((s) => empireControls(state, s))).toHaveLength(4)
    expect(ADMIRAL_ACT_TWO.onChapterEnd!(state, 'yellow')).toEqual({ by: 3, why: 'planets the Empire controls' })
  })

  it('is worth nothing to an Outlaw, nor with no planet to count', () => {
    expect(ADMIRAL_ACT_TWO.onChapterEnd!(holdings(['yellow']), 'yellow')).toBeUndefined()
    let bare = holdings()
    for (const s of bare.board.systems) bare = clearing(bare, s)
    expect(ADMIRAL_ACT_TWO.onChapterEnd!(bare, 'yellow')).toBeUndefined()
  })

  it('moves the marker as the chapter ends', () => {
    const after = advanceForChapterEnd(holdings())
    expect(marker(after)).toBe(27)
    expect(after.log).toContain('yellow advanced their objective 3 for planets the Empire controls: 27 to go')
  })
})

describe("Expand the Navy's Holdings: Outlaw pieces taken as Trophies in battle", () => {
  /**
   * A battle in a planet emptied but for `victim`'s damaged ship; the action hits it for
   * `attacker`.
   */
  function hit(attacker: FactionId | 'empire', victim: ColorId, outlaws: readonly FactionId[], extra: Partial<Record<string, unknown>> = {}): { state: GameState; hit: Action } {
    let state = table(outlaws)
    const s = planets(state)[0]!
    const piece = victim === 'blights' ? 'Blight' : 'Ship'
    state = adding(clearing(state, s), s, victim, piece)
    const ship = piecesAt(state, s, victim, piece)[0]!
    state = { ...state, damaged: [...state.damaged, ship] }
    const ctx = { faction: attacker, system: s, enemy: victim, self: 0, intercepted: 0, ships: 1, buildings: 0, keys: 0, razed: false, then: STOP, ...extra }
    return { state, hit: { type: 'battle/hit', faction: attacker, ctx, phase: 'ships', target: ship } }
  }

  it('2 for each, with no Imperial ship in the fleet', () => {
    const { state, hit: action } = hit('yellow', 'blue', ['blue'])
    const r = run(state, action)
    expect(contentsOf(r.state.figures, Location.trophies('yellow'))).toEqual([action['target']])
    expect(marker(r)).toBe(28)
    expect(r.state.log).toContain('yellow advanced their objective 2 for Outlaw pieces taken as Trophies: 28 to go')
  })

  it("nothing for a Regent's piece or the Blight's, nor while the Admiral is an Outlaw", () => {
    const regent = hit('yellow', 'blue', [])
    expect(marker(run(regent.state, regent.hit))).toBe(30)
    const blight = hit('yellow', 'blights', ['blue'])
    expect(contentsOf(run(blight.state, blight.hit).state.figures, Location.trophies('yellow'))).toHaveLength(1)
    expect(marker(run(blight.state, blight.hit))).toBe(30)
    const outlaw = hit('yellow', 'blue', ['yellow', 'blue'])
    expect(contentsOf(run(outlaw.state, outlaw.hit).state.figures, Location.trophies('yellow'))).toHaveLength(1)
    expect(marker(run(outlaw.state, outlaw.hit))).toBe(30)
  })

  it("nothing for a rival's Trophy, nor for Galactic Rifles, which is no battle", () => {
    const rival = hit('red', 'blue', ['blue'])
    expect(marker(run(rival.state, rival.hit))).toBe(30)
    const rifles = hit('yellow', 'blue', ['blue'], { rifles: true })
    expect(contentsOf(run(rifles.state, rifles.hit).state.figures, Location.trophies('yellow'))).toHaveLength(1)
    expect(marker(run(rifles.state, rifles.hit))).toBe(30)
  })

  it('stops at 0, where the objective is complete', () => {
    const { state, hit: action } = hit('yellow', 'blue', ['blue'])
    const r = run(withCampaignState(state, { objectives: { yellow: 1 } }), action)
    expect(marker(r)).toBe(0)
    expect(r.state.log).toContain('yellow completed their objective')
  })

  it("a ransack takes an Outlaw's agents, 2 for each, and a Regent's on the card count for nothing", () => {
    let state = withRow(table(['blue']), 'bc02', 'bc05', 'bc08')
    state = agentsTo(agentsTo(state, 'blue', Location.court(1), 2), 'red', Location.court(1))
    const r = run(state, { type: 'action/ransack', faction: 'yellow', slot: 1, then: STOP })
    expect(contentsOf(r.state.figures, Location.trophies('yellow'))).toHaveLength(3)
    expect(marker(r)).toBe(26)
    // Not captured, so not a Regent's agent captured either.
    expect(r.state.log.filter((l) => l.includes('Regent agents captured'))).toEqual([])
  })
})

describe("Expand the Navy's Holdings: Regent agents captured", () => {
  /**
   * Red's and blue's agents on the first card of the row, with 3 of yellow's there to secure it.
   */
  function contested(outlaws: readonly FactionId[] = [], card = 'bc02'): GameState {
    let state = withRow(table(outlaws), card, 'bc05', 'bc08')
    state = agentsTo(state, 'yellow', Location.court(1), 3)
    return agentsTo(agentsTo(state, 'red', Location.court(1)), 'blue', Location.court(1))
  }

  it('by securing a card, 2 for each, once', () => {
    const r = secure(contested(), 'yellow', 1)
    expect(contentsOf(r.state.figures, Location.captives('yellow'))).toHaveLength(2)
    expect(marker(r)).toBe(26)
    expect(r.state.log.filter((l) => l.includes('Regent agents captured'))).toEqual([
      'yellow advanced their objective 4 for Regent agents captured: 26 to go',
    ])
  })

  it("nothing for an Outlaw's agent, nor for an Outlaw Admiral", () => {
    expect(marker(secure(contested(['blue']), 'yellow', 1))).toBe(28)
    expect(marker(secure(contested(['yellow']), 'yellow', 1))).toBe(30)
  })

  it("nothing for a rival's capture, or in Act I", () => {
    let state = withRow(table(), 'bc02', 'bc05', 'bc08')
    state = agentsTo(agentsTo(state, 'red', Location.court(1), 2), 'blue', Location.court(1))
    expect(marker(secure(state, 'red', 1))).toBe(30)
    expect(marker(secure({ ...contested(), act: 1 }, 'yellow', 1))).toBe(30)
  })

  it('nothing for a captive a Summit gives, or the War Demand collects, which someone else captured', () => {
    const held = agentsTo(table(['blue']), 'red', Location.captives('blue'))
    const given = applyItem(held, { kind: 'captive', from: 'blue', to: 'yellow', of: 'red', piece: 'Agent' })
    expect(contentsOf(given.figures, Location.captives('yellow'))).toHaveLength(1)
    expect(marker(given)).toBe(30)

    const owed = agentsTo(table(['blue']), 'blue', Location.captives('red'))
    const piece = contentsOf(owed.figures, Location.captives('red'))[0]!
    const collected = run(owed, { type: 'campaign/collect', faction: 'yellow', payer: 'red', piece, then: STOP })
    expect(contentsOf(collected.state.figures, Location.captives('yellow'))).toEqual([piece])
    expect(marker(collected)).toBe(30)
  })

  it('by securing the Imperial Council, and a lore card in the Court', () => {
    let council = withCampaignState(table(), { council: 'in session' })
    council = agentsTo(agentsTo(council, 'yellow', Location.court(COUNCIL_SLOT), 2), 'red', Location.court(COUNCIL_SLOT))
    expect(marker(secure(council, 'yellow', COUNCIL_SLOT))).toBe(28)
    expect(marker(secure(contested([], 'lore08'), 'yellow', 1))).toBe(26)
  })

  it("by taxing a rival's city", () => {
    let state = table()
    const s = planets(state).find((x) => systemInfo(x).resource !== null && (systemInfo(x).buildingSlots ?? 0) > 0)!
    state = adding(adding(clearing(state, s), s, 'yellow', 'Ship', 2), s, 'red', 'City')
    expect(rules(state, 'yellow', s)).toBe(true)
    const r = run(state, { type: 'action/tax-city', faction: 'yellow', system: s, city: piecesAt(state, s, 'red', 'City')[0]!, then: STOP })
    expect(contentsOf(r.state.figures, Location.captives('yellow'))).toHaveLength(1)
    expect(marker(r)).toBe(28)
  })

  it('by Abduct', () => {
    const state = agentsTo(agentsTo(withRow(table(), 'bc02', 'bc05', 'bc08'), 'red', Location.court(1), 2), 'yellow', Location.court(1))
    const r = run(state, { type: 'action/abduct', faction: 'yellow', slot: 1, then: STOP })
    expect(contentsOf(r.state.figures, Location.captives('yellow'))).toHaveLength(2)
    expect(marker(r)).toBe(26)
  })

  it('by Gate Ports, from a Regent who moves into the gate', () => {
    let state = table()
    const gate = gates(state)[0]!
    const from = planets(state).find((s) => systemInfo(s).cluster === systemInfo(gate).cluster)!
    state = clearing(clearing(state, gate), from)
    state = adding(adding(adding(state, gate, 'yellow', 'Starport'), gate, 'yellow', 'Ship', 2), from, 'red', 'Ship')
    state = { ...state, lores: { ...state.lores, yellow: ['lore08'] } }
    const r = run(state, { type: 'action/move-ships', faction: 'red', from, to: gate, count: 1, then: STOP })
    expect(r.state.log).toContain('yellow captured a red agent (Gate Ports)')
    expect(marker(r)).toBe(28)
  })
})

// --- Command Chaos: the Crisis -------------------------------------------------------------------

describe("Command Chaos's Crisis", () => {
  const ROGUES = [ROGUE_ADMIRALS, 'f07-07']

  /** Command Chaos first in the row, both Rogue Admirals discarded, and the Officers in `pile`. */
  function chaos(pile: string, outlaws: readonly FactionId[] = []): GameState {
    let state = withRow(table(outlaws), COMMAND_CHAOS, 'bc05', 'bc08')
    for (const card of ROGUES) state = put(state, card, CourtPile.discard())
    return put(state, IMPERIAL_OFFICERS, pile)
  }
  const crisis = (state: GameState): RuleResult =>
    run(rolled(state), { type: 'campaign/court-crises', slots: courtSlots(state.factions.length), then: STOP })

  it('is one the stop before it shows', () => {
    expect(hasCrisis(COMMAND_CHAOS)).toBe(true)
  })

  it('takes the Officers from their holder, protected or not, and returns the Rogue Admirals; the card stays', () => {
    const state = chaos(CourtPile.secured('yellow'))
    expect(officersAt(state)).toEqual({ holder: 'yellow' })
    const r = crisis(state)
    expect(stopped(r)).toBe(true)
    expect(attachedCards(r.state, 1)).toEqual([IMPERIAL_OFFICERS])
    expect(at(r.state, COMMAND_CHAOS)).toBe(CourtPile.slot(1))
    for (const card of ROGUES) expect(at(r.state, card), card).toBe(CourtPile.deck())
    expect(r.state.log).toContain('Command Chaos: Imperial Officers was taken from yellow and attached to it')
    expect(r.state.log).toContain('Command Chaos: 2 Rogue Admirals shuffled from the Court discard pile into the Court deck')
  })

  it('takes them from a Court slot: its agents go home, the slot is refilled, and the agents on Command Chaos stay', () => {
    let state = put(chaos(CourtPile.deck()), 'bc08', CourtPile.deck())
    state = put(state, IMPERIAL_OFFICERS, CourtPile.slot(3))
    state = agentsTo(agentsTo(state, 'red', Location.court(3), 2), 'blue', Location.court(1))
    expect(officersAt(state)).toEqual({ slot: 3 })
    const r = crisis(state)
    expect(attachedCards(r.state, 1)).toEqual([IMPERIAL_OFFICERS])
    expect(agentsOn(r.state, 3)).toEqual([])
    expect(agentsOn(r.state, 1)).toEqual(['blue'])
    const drawn = contentsOf(r.state.courtCards, CourtPile.slot(3))
    expect(drawn).toHaveLength(1)
    expect(drawn).not.toContain(IMPERIAL_OFFICERS)
  })

  it('does nothing at all while they are in the Court deck or the discard pile', () => {
    for (const [pile, words] of [
      [CourtPile.deck(), 'in the Court deck'],
      [CourtPile.discard(), 'in the Court discard pile'],
    ] as const) {
      const state = chaos(pile)
      expect(officersAt(state)).toBeUndefined()
      const r = crisis(state)
      expect(attachedCards(r.state, 1)).toEqual([])
      expect(at(r.state, IMPERIAL_OFFICERS)).toBe(pile)
      for (const card of ROGUES) expect(at(r.state, card), card).toBe(CourtPile.discard())
      expect(r.state.log).toContain(`Command Chaos: Imperial Officers is ${words}, so nothing happens`)
    }
  })

  it('attached to it already, they stay and the Rogue Admirals still return', () => {
    const r = crisis(chaos(CourtPile.attached(1)))
    expect(attachedCards(r.state, 1)).toEqual([IMPERIAL_OFFICERS])
    for (const card of ROGUES) expect(at(r.state, card), card).toBe(CourtPile.deck())
    expect(r.state.log).toContain('Command Chaos: Imperial Officers is attached to it already')
  })

  it('takes them from another card they are attached to, which stays, and joins a card attached before', () => {
    const state = put(chaos(CourtPile.attached(2)), 'bc13', CourtPile.attached(1))
    expect(officersAt(state)).toEqual({ attachedTo: 2 })
    const r = crisis(state)
    expect([...attachedCards(r.state, 1)].sort()).toEqual(['bc13', IMPERIAL_OFFICERS].sort())
    expect(attachedCards(r.state, 2)).toEqual([])
    expect(at(r.state, 'bc05')).toBe(CourtPile.slot(2))
  })

  it('with no Rogue Admirals discarded, the deck keeps its order', () => {
    let state = chaos(CourtPile.secured('yellow'))
    for (const card of ROGUES) state = put(state, card, CourtPile.secured('red'))
    const r = crisis(state)
    expect(deck(r.state)).toEqual(deck(state))
    expect(attachedCards(r.state, 1)).toEqual([IMPERIAL_OFFICERS])
  })
})

// --- Command Chaos: secured ----------------------------------------------------------------------

describe('Command Chaos, secured', () => {
  /**
   * Command Chaos first in the row with 2 agents of `faction`'s on it, and the Officers attached if
   * told.
   */
  function ready(faction: FactionId, outlaws: readonly FactionId[], officers = false): GameState {
    let state = withRow(table(outlaws), COMMAND_CHAOS, 'bc05', 'bc08')
    state = put(state, IMPERIAL_OFFICERS, officers ? CourtPile.attached(1) : CourtPile.discard())
    return agentsTo({ ...state, current: faction }, faction, Location.court(1), 2)
  }

  it('influences once with no way out, and a Regent is asked nothing more: it goes back into the deck', () => {
    let r = secure(ready('red', []), 'red', 1)
    expect(prompt(r)).toBe('red — Command Chaos: influence once')
    expect(asked(r).every((a) => a.type === 'action/influence')).toBe(true)
    // The card has left the Court, and the slot it left was refilled before its text.
    expect(asked(r).map((a) => a['slot'])).toContain(1)
    expect(labels(r).join()).not.toContain('Command Chaos')
    r = readOn(advance(r.state, asked(r).find((a) => a['slot'] === 2)!, registry), registry)
    expect(stopped(r)).toBe(true)
    expect(agentsOn(r.state, 2)).toEqual(['red'])
    expect(at(r.state, COMMAND_CHAOS)).toBe(CourtPile.deck())
  })

  it('is skipped with no agent in supply', () => {
    let state = ready('red', [])
    const left = contentsOf(state.figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Agent')
    // The two on the card come home as it is secured, so they are blue's captives here with the
    // rest.
    state = { ...state, figures: [...left, ...contentsOf(state.figures, Location.court(1))].reduce((f, id) => move(f, id, Location.captives('blue')), state.figures) }
    const r = run(state, { type: 'vox/trigger', faction: 'red', card: COMMAND_CHAOS, then: STOP })
    expect(r.state.log).toContain('Command Chaos: red has no agent in supply to influence with')
    expect(stopped(r)).toBe(true)
  })

  it('an Outlaw may become a Regent, or stay one', () => {
    const r = influenced(secure(ready('red', ['red']), 'red', 1))
    expect(prompt(r)).toBe('Command Chaos: you may become a Regent')
    expect(labels(r)).toEqual(['Become a Regent', 'Stay an Outlaw'])
    const joined = choose(r, 'Become a Regent')
    expect(campaignState(joined.state).regents).toContain('red')
    expect(campaignState(joined.state).firstRegent).toBe('yellow')
    expect(joined.state.log).toContain('red became a Regent (Command Chaos)')
    expect(at(joined.state, COMMAND_CHAOS)).toBe(CourtPile.deck())
    const stayed = choose(r, 'Stay an Outlaw')
    expect(campaignState(stayed.state).regents).not.toContain('red')
    expect(at(stayed.state, COMMAND_CHAOS)).toBe(CourtPile.deck())
  })

  it('becomes the First Regent of an Empire with no Regent', () => {
    const state = withCampaignState(ready('red', ['red']), { regents: [], firstRegent: undefined })
    const r = choose(influenced(secure(state, 'red', 1)), 'Become a Regent')
    expect(campaignState(r.state).regents).toEqual(['red'])
    expect(campaignState(r.state).firstRegent).toBe('red')
    expect(r.state.log).toContain('red became the First Regent')
  })

  it('an Outlaw who takes the Officers with it keeps them by becoming a Regent, and buries them by staying one', () => {
    const asks = influenced(secure(ready('red', ['red'], true), 'red', 1))
    // Its own text first: the Officers are red's while it is resolved.
    expect(at(asks.state, IMPERIAL_OFFICERS)).toBe(CourtPile.secured('red'))
    const joined = choose(asks, 'Become a Regent')
    expect(at(joined.state, IMPERIAL_OFFICERS)).toBe(CourtPile.secured('red'))
    const stayed = choose(asks, 'Stay an Outlaw')
    expect(at(stayed.state, IMPERIAL_OFFICERS)).toBe(CourtPile.deck())
    expect(deck(stayed.state).at(-1)).toBe(IMPERIAL_OFFICERS)
    for (const r of [joined, stayed]) expect(stopped(r)).toBe(true)
  })

  it('an Outlaw Admiral who becomes a Regent by it is paid nothing for the Regent agents that were on it', () => {
    let state = agentsTo(ready('yellow', ['yellow']), 'red', Location.court(1))
    let r = choose(influenced(secure(state, 'yellow', 1)), 'Become a Regent')
    expect(contentsOf(r.state.figures, Location.captives('yellow'))).toHaveLength(1)
    expect(marker(r)).toBe(30)
    // A Regent already, the Admiral is.
    state = agentsTo(ready('yellow', []), 'red', Location.court(1))
    r = influenced(secure(state, 'yellow', 1))
    expect(marker(r)).toBe(28)
  })

  it('a ransack that takes it resolves the same text', () => {
    const state = agentsTo(ready('red', ['red']), 'blue', Location.court(1))
    const r = influenced(run(state, { type: 'action/ransack', faction: 'red', slot: 1, then: STOP }))
    expect(labels(r)).toEqual(['Become a Regent', 'Stay an Outlaw'])
  })

  /** The first card on offer influenced. */
  function influenced(r: RuleResult): RuleResult {
    expect(asked(r)[0]?.type).toBe('action/influence')
    return readOn(advance(r.state, asked(r)[0]!, registry), registry)
  }
})

// --- the Resolution card -------------------------------------------------------------------------

describe('the Resolution card (f07-14)', () => {
  it('names the Imperial Defectors and the Mass Uprisings, one pair scrapped and one to the Court deck', () => {
    const effects = (completed: boolean): string[] =>
      ADMIRAL_ACT_TWO.resolve!(table(), 'yellow', completed).map((e) => `${e.kind} ${'cards' in e ? e.cards.join(' ') : ''}`)
    expect(effects(true)).toEqual(['scrap f07-15 f07-16', 'to-court-deck f07-17 f07-18'])
    expect(effects(false)).toEqual(['to-court-deck f07-15 f07-16', 'scrap f07-17 f07-18'])
  })
})

// --- whole games ---------------------------------------------------------------------------------

describe('whole games with an Admiral kept for Act II', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** A player who answers at random, secures where they can, and influences and taxes often. */
  function player(ask: { readonly actions: readonly Action[] }, random: () => number): Action {
    const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    // The board a gain opens is left as it is, so that a game goes on to what these are for.
    const done = ask.actions.find((a) => a.type === 'resources/arrange-done')
    if (done !== undefined) return done
    const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'admiral')
    if (kept !== undefined) return kept
    const call = of('campaign/summit-call')[0]
    if (call !== undefined) return of('action/skip')[0] ?? call
    if (of('action/secure').length > 0) return any(of('action/secure'))
    const takes = of('action/take').filter((a) => ['Secure', 'Influence', 'Battle'].includes(String(a['action'])))
    if (takes.length > 0 && random() < 0.6) return any(takes)
    const real = ask.actions.filter((a) => !ESCAPEY.test(a.type) && a.type !== 'turn/prelude-discard')
    return any(real.length > 0 && random() < 0.8 ? real : ask.actions)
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

  /** What each line that moves the marker may be for. */
  const WHY = /^yellow advanced their objective (\d+) for (planets the Empire controls|Outlaw pieces taken as Trophies|Regent agents captured): \d+ to go$/

  // From a seed whose games reach every count below: an Outlaw joins by the card in about 1 in 100.
  it.each([
    [2, 1, 80],
    [3, 125, 80],
    [4, 140, 80],
  ])("%i players: the marker moves for Act II's reasons alone, an Outlaw keeps no Officers, and each game replays", (players, first, games) => {
    const seen = { planets: 0, trophies: 0, captures: 0, crises: 0, secured: 0, joined: 0 }
    for (let seed = first; seed < first + games; seed++) {
      const seats = SEATS.slice(0, players)
      const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, { red: 'partisan', yellow: 'admiral' }) }))
      const random = randomOf(seed)
      let r: RuleResult = startGame(options, registry)
      // Act I by its first answers, to its last win check, which finds the Admiral's objective
      // complete.
      while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') r = applyExternal(r, r.continue.actions[0]!, registry)
      // Red is an Outlaw in most games, as nobody here leaves the Empire in a Summit.
      const { objectives, regents } = campaignState(r.state)
      const last = withCampaignState(
        { ...r.state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
        { objectives: { ...objectives, yellow: 0 }, regents: seed % 4 === 0 ? regents : regents.filter((f) => f !== 'red') },
      )
      r = advance(last, { type: 'ambition/check-win' }, registry)
      const from = r

      const answers: Action[] = []
      let lines = 0
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const before = r.state
        const answer = player(r.continue, random)
        answers.push(answer)
        r = applyExternal(r, answer, registry)
        if (r.state.act !== 2) continue
        if (before.act === 2 && marker(before) !== undefined) expect(marker(r)!, `seed ${seed}`).toBeLessThanOrEqual(marker(before)!)
        for (const line of r.state.log.slice(lines)) {
          if (/^yellow advanced their objective /.test(line) && marker(r) !== undefined && before.act === 2) {
            const why = WHY.exec(line)
            expect(why, `seed ${seed}: ${line}`).not.toBeNull()
            seen[why![2]!.startsWith('planets') ? 'planets' : why![2]!.startsWith('Outlaw') ? 'trophies' : 'captures'] += 1
          }
          if (/^Command Chaos: Imperial Officers was taken/.test(line)) seen.crises += 1
          if (/ became a Regent \(Command Chaos\)$/.test(line)) seen.joined += 1
          if (/ (secured|ransacked) Command Chaos/.test(line)) seen.secured += 1
        }
        lines = r.state.log.length
        // An Outlaw never holds Imperial Officers once a question is asked, but Command Chaos's
        // own.
        const holder = r.state.factions.find((f) => at(r.state, IMPERIAL_OFFICERS) === CourtPile.secured(f))
        const chaos = asked(r).some((a) => a['card'] === COMMAND_CHAOS || (a['then'] as Action | undefined)?.['card'] === COMMAND_CHAOS)
        if (holder !== undefined && !chaos) expect(campaignState(r.state).regents, `seed ${seed}`).toContain(holder)
      }
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(resolutionOf(r.state, 'yellow', 2)).toMatchObject({ act: 2, fate: 'admiral' })
      // The same answers from the same position give the same game.
      let again = from
      for (const answer of answers) again = applyExternal(again, answer, registry)
      expect(again.state.log).toEqual(r.state.log)
    }
    // Two players secure Command Chaos in few games, and an Outlaw in fewer.
    for (const [what, n] of Object.entries(seen)) {
      if (players > 2 || what !== 'joined') expect(n, `${what} of ${JSON.stringify(seen)}`).toBeGreaterThan(0)
    }
  }, 120000)
})
