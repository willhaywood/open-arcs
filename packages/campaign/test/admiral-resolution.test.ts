/**
 * The Admiral's Act I Resolution card (f07-04), applied from rules version 15 (docs/27 section 9),
 * and the cards it carries into Act II.
 *
 * Completed: the Admiral gains Honor Guard, the 2 Rogue Admirals and 2 Court Enforcers go into
 * the Court deck, and the 2 Imperial Defectors are scrapped. Failed: Use Imperial Foundries is
 * scrapped from the rules booklet, Honor Guard and the Rogue Admirals are scrapped, and the Court
 * Enforcers and Imperial Defectors go into the Court deck.
 *
 * In this project's words, the cards:
 *   - Honor Guard: its holder's Weapon Guild cards cannot be stolen while they have any Weapons.
 *   - Rogue Admirals: buried by a holder who is an Outlaw. Its holder ignores the Empire's
 *     Presence, Movement and Truce Laws; by the FAQ, attacks the Empire alone with every Imperial
 *     ship defending, and attacks another Regent with any number of the Imperial ships there, the
 *     rest defending. Prelude: discard it to place 3 Imperial ships in a system you control.
 *   - Court Enforcers: printings of the base game's.
 *   - Imperial Defectors: Crisis, in the rolled cluster each Imperial ship is replaced with a ship
 *     of the Outlaw first in turn order, then it is buried. Secured (errata): you may resolve its
 *     Crisis in a cluster of your choice, then bury or discard it.
 *   - Use Imperial Foundries is in force by the rules booklet: from the Admiral's setup until a
 *     failed Resolution card scraps it, whoever holds the fate.
 */

import {
  Continue as C,
  CourtPile,
  HONOR_GUARD,
  IMPERIAL_DEFECTORS,
  IMPERIAL_OFFICERS,
  Location,
  ROGUE_ADMIRALS,
  ResourceSlot,
  advance,
  applyExternal,
  battleFleet,
  contentsOf,
  courtCard,
  courtSlots,
  gain,
  guildPreludes,
  hasGuild,
  heldTokens,
  honorGuardBars,
  isProtected,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  rules,
  rulesOf,
  slotsOf,
  spendToken,
  startGame,
  system as systemInfo,
  targetsAt,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  IMPERIAL_FOUNDRIES,
  campaignOptions,
  campaignRegistry,
  campaignState,
  commandersOf,
  fatesForSeats,
  withCampaignState,
} from '../src/index.js'
import { escortsAny, foundriesInForce } from '../src/admiral.js'
import { COURT_SCRAP } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { hasCrisis } from '../src/steps.js'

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
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return readOn(advance(r.state, pick, registry), registry)
}

const ROGUE_TWO = 'f07-07'
const ENFORCERS = ['f07-08', 'f07-09']
const DEFECTORS = [IMPERIAL_DEFECTORS, 'f07-11']

/**
 * A three-player game after setup, under `rulesVersion` or the newest rules. Yellow is the
 * Admiral, and with no Steward the First Regent.
 */
function afterSetup(rulesVersion?: number): GameState {
  const seats: FactionId[] = ['red', 'yellow', 'blue']
  const fates = fatesForSeats(seats, { red: 'partisan', yellow: 'admiral', blue: 'founder' })
  const options = campaignOptions({ factions: seats, seed: 5, fates })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The last chapter's win check, with the Admiral's marker on `marker`: 0 completes it. */
function endAct(state: GameState, marker: number): GameState {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, yellow: marker } },
  )
  return advance(last, { type: 'ambition/check-win' }, registry).state
}

/** As Act II has it: the Admiral's player chose another fate, which nobody else holds. */
const nextAct = (state: GameState): GameState =>
  withCampaignState(state, { fates: { ...campaignState(state).fates, yellow: 'magnate' } })

const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const deck = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())

/** `cards` held by `faction`, as secured Guild cards. */
function holding(state: GameState, faction: FactionId, ...cards: string[]): GameState {
  let courtCards = state.courtCards
  for (const card of cards) {
    if (!courtCards.at.has(card)) courtCards = place(courtCards, [card], CourtPile.deck())
    courtCards = move(courtCards, card, CourtPile.secured(faction))
  }
  return { ...state, courtCards }
}

/** Only `regents` inside the Empire, `first` the First Regent. */
const empire = (state: GameState, regents: readonly FactionId[], first: FactionId | undefined = regents[0]): GameState =>
  withCampaignState(state, { regents, firstRegent: first })

/** One `resource` from the supply onto `faction`'s board. */
const giving = (state: GameState, faction: FactionId, resource: Resource): GameState => ({
  ...state,
  resources: gain(state.resources, slotsOf(state, faction), resource, ResourceSlot.overflow(faction)).tracker,
})

/** Every `resource` of `faction`'s spent. */
function without(state: GameState, faction: FactionId, resource: Resource): GameState {
  const held = heldTokens(state.resources, slotsOf(state, faction)).filter((id) => parseResourceToken(id).resource === resource)
  return { ...state, resources: held.reduce((t, id) => spendToken(t, id), state.resources) }
}

const piecesAt = (state: GameState, s: SystemId, color: ColorId, piece = 'Ship'): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  })

const reserveOf = (state: GameState, color: ColorId, piece = 'Ship'): FigureId[] =>
  contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)

/** `n` of `color`'s `piece`s from its reserve into `s`. */
function adding(state: GameState, s: SystemId, color: ColorId, piece = 'Ship', n = 1): GameState {
  const found = reserveOf(state, color, piece).slice(0, n)
  if (found.length < n) throw new Error(`${color} has only ${found.length} ${piece} in reserve`)
  let figures = state.figures
  for (const id of found) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}

/** Every piece in `s` back to its reserve. */
function clearing(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  const here = contentsOf(state.figures, Location.system(s))
  for (const id of here) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures, damaged: state.damaged.filter((id) => !here.includes(id)) }
}

// --- the Resolution card -------------------------------------------------------------------------

describe("the Admiral's Resolution card (f07-04)", () => {
  it('completed: Honor Guard gained, the Rogue Admirals and Court Enforcers to the Court deck, the Defectors scrapped', () => {
    const out = endAct(afterSetup(), 0)
    expect(at(out, HONOR_GUARD)).toBe(CourtPile.secured('yellow'))
    for (const card of [ROGUE_ADMIRALS, ROGUE_TWO, ...ENFORCERS]) expect(at(out, card), card).toBe(CourtPile.deck())
    for (const card of DEFECTORS) expect(at(out, card), card).toBe(COURT_SCRAP)
    expect(campaignState(out).scrappedEdicts).toBeUndefined()
    expect(out.log).toContain("yellow's Resolution: gain Honor Guard")
  })

  it('failed: Use Imperial Foundries scrapped, Honor Guard and the Rogue Admirals too, the rest to the Court deck', () => {
    const out = endAct(afterSetup(), 4)
    expect(campaignState(out).scrappedEdicts).toEqual([IMPERIAL_FOUNDRIES])
    for (const card of [HONOR_GUARD, ROGUE_ADMIRALS, ROGUE_TWO]) expect(at(out, card), card).toBe(COURT_SCRAP)
    for (const card of [...ENFORCERS, ...DEFECTORS]) expect(at(out, card), card).toBe(CourtPile.deck())
    expect(out.log).toContain("yellow's Resolution: scrap the Use Imperial Foundries edict from the rules booklet")
  })

  it('a game recorded under rules version 14 applies nothing, and says why', () => {
    const out = endAct(afterSetup(14), 4)
    for (const card of [HONOR_GUARD, ROGUE_ADMIRALS, ...ENFORCERS, ...DEFECTORS]) expect(at(out, card), card).toBeUndefined()
    expect(campaignState(out).scrappedEdicts).toBeUndefined()
    expect(out.log).toContain("yellow's Resolution: not applied, as this game began before its cards were built")
  })

  it('the Defectors have a Crisis, and the cards play as they print', () => {
    expect(DEFECTORS.every(hasCrisis)).toBe(true)
    expect(rulesOf(ROGUE_TWO)).toBe(ROGUE_ADMIRALS)
    expect(rulesOf('f07-11')).toBe(IMPERIAL_DEFECTORS)
    for (const card of ENFORCERS) {
      expect(rulesOf(card)).toBe('bc14')
      expect(courtCard(card).name).toBe('Court Enforcers')
    }
  })
})

// --- Use Imperial Foundries ----------------------------------------------------------------------

describe('Use Imperial Foundries, by the rules booklet', () => {
  it('stays in force into Act II after the Admiral completed, with nobody holding the fate', () => {
    expect(foundriesInForce(nextAct(endAct(afterSetup(), 0)))).toBe(true)
  })

  it('is scrapped by a failure: out of force, whoever holds the fate', () => {
    const failed = endAct(afterSetup(), 4)
    expect(foundriesInForce(failed)).toBe(false)
    expect(foundriesInForce(nextAct(failed))).toBe(false)
  })

  it('in Act I it is in force while the fate is held, under any rules', () => {
    expect(foundriesInForce(afterSetup())).toBe(true)
    expect(foundriesInForce(afterSetup(14))).toBe(true)
  })

  it('a game recorded under 14 resolves it only while anyone holds the Admiral fate, as before', () => {
    expect(foundriesInForce(nextAct(endAct(afterSetup(14), 0)))).toBe(false)
  })

  it('the Edicts resolve it after Govern the Imperial Reach while it is in force, and not after', () => {
    const resolved = (state: GameState): boolean => {
      const r = run(state, { type: 'campaign/edicts', then: STOP })
      const change = asked(r).find((a) => a.type === 'campaign/policy-switch')!
      return readOn(advance(r.state, change, registry), registry).state.log.includes(
        'Use Imperial Foundries: yellow resolves it',
      )
    }
    const officers = (state: GameState): GameState => holding(state, 'yellow', IMPERIAL_OFFICERS)
    expect(resolved(officers(nextAct(endAct(afterSetup(), 0))))).toBe(true)
    expect(resolved(officers(nextAct(endAct(afterSetup(), 4))))).toBe(false)
  })
})

// --- Honor Guard ---------------------------------------------------------------------------------

/** Yellow holds Honor Guard and a Rogue Admirals (Weapon cards) and Mining Interest (Material). */
const guarded = (weapons: boolean): GameState => {
  const held = holding(afterSetup(), 'yellow', HONOR_GUARD, ROGUE_ADMIRALS, 'bc02')
  return weapons ? giving(without(held, 'yellow', 'Weapon'), 'yellow', 'Weapon') : without(held, 'yellow', 'Weapon')
}

describe('Honor Guard (f07-05)', () => {
  it('keeps its holder\'s Weapon Guild cards while they have a Weapon, and no other', () => {
    // Honor Guard has an X for its raid cost, as Imperial Officers does: it is never taken.
    expect(isProtected(HONOR_GUARD)).toBe(true)
    expect(honorGuardBars(guarded(true), 'yellow', ROGUE_ADMIRALS)).toBe(true)
    expect(honorGuardBars(guarded(true), 'yellow', HONOR_GUARD)).toBe(true)
    expect(honorGuardBars(guarded(true), 'yellow', 'bc02')).toBe(false)
    expect(honorGuardBars(guarded(false), 'yellow', ROGUE_ADMIRALS)).toBe(false)
    // Not a card held by someone else.
    expect(honorGuardBars(guarded(true), 'red', ROGUE_ADMIRALS)).toBe(false)
  })

  it('a raid takes none of them', () => {
    const raided = (state: GameState): unknown[] => {
      const s = state.board.systems.find((x) => piecesAt(state, x, 'yellow').length > 0)!
      const ctx = { faction: 'red', system: s, enemy: 'yellow', self: 0, intercepted: 0, ships: 0, buildings: 0, keys: 4, razed: false, then: STOP }
      const r = run(state, { type: 'battle/finish', ctx })
      return asked(r)
        .filter((a) => a.type === 'battle/raid-take' && a['kind'] === 'card')
        .map((a) => a['target'])
        .sort()
    }
    expect(raided(guarded(true))).toEqual(['bc02'])
    expect(raided(guarded(false))).toEqual(['bc02', ROGUE_ADMIRALS])
  })

  it('Silver Tongues takes none of them', () => {
    const stolen = (state: GameState): unknown[] =>
      guildPreludes(holding(state, 'red', 'bc20'), 'red')
        .filter((o) => o.kind === 'silver-tongues-card' && 'rival' in o && o.rival === 'yellow')
        .map((o) => ('stolen' in o ? o.stolen : undefined))
    expect(stolen(guarded(true))).toEqual(['bc02'])
    expect(stolen(guarded(false)).sort()).toEqual(['bc02', ROGUE_ADMIRALS])
  })

  it('Guild Struggle steals none of them', () => {
    const offered = (state: GameState): string[] => {
      const placed = state.courtCards.at.has('bc30') ? state.courtCards : place(state.courtCards, ['bc30'], CourtPile.deck())
      const cards = { ...state, courtCards: move(placed, 'bc30', CourtPile.discard()) }
      return labels(run(cards, { type: 'vox/trigger', faction: 'red', card: 'bc30', then: STOP }))
    }
    expect(offered(guarded(true))).toContain('Steal Mining Interest from yellow')
    expect(offered(guarded(true)).join()).not.toMatch(/Honor Guard|Rogue Admirals/)
    expect(offered(guarded(false))).toContain('Steal Rogue Admirals from yellow')
  })
})

// --- Court Enforcers -----------------------------------------------------------------------------

describe('Court Enforcers (f07-08, f07-09)', () => {
  it("are the base game's: its Prelude places 3 ships in a system its holder controls", () => {
    const state = { ...holding(afterSetup(), 'red', 'f07-08'), current: 'red' as FactionId }
    expect(hasGuild(state, 'red', 'bc14')).toBe(true)
    const r = run(state, { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 2 })
    const offer = asked(r).find((a) => a.type === 'turn/prelude-guild' && a['card'] === 'f07-08')
    expect(offer?.['ability']).toBe('ships')
  })
})

// --- Rogue Admirals: the laws lifted -------------------------------------------------------------

/** A planet emptied, two building slots, for each test to furnish. Red holds a Rogue Admirals. */
function rogue(): { state: GameState; s: SystemId } {
  const base = { ...holding(afterSetup(), 'red', ROGUE_ADMIRALS), current: 'red' as FactionId }
  const s = base.board.systems.find((x) => (systemInfo(x).buildingSlots ?? 0) >= 2)!
  return { state: clearing(base, s), s }
}

/** Red's 2 ships, 3 Imperial ships, and yellow's ship and city, all regents. */
function standoff(): { state: GameState; s: SystemId } {
  const { state, s } = rogue()
  const furnished = adding(adding(adding(adding(state, s, 'red', 'Ship', 2), s, 'empire', 'Ship', 3), s, 'yellow'), s, 'yellow', 'City')
  return { state: furnished, s }
}

describe('Rogue Admirals (f07-06, f07-07): the Empire\'s laws lifted', () => {
  it('Presence: on the holder\'s turn, they command Imperial ships with no piece of theirs there', () => {
    const { state, s } = rogue()
    const away = adding(state, s, 'empire', 'Ship', 2)
    expect(rules(away, 'red', s)).toBe(true)
    expect(commandersOf(away, s)).toContain('red')
    expect(rules({ ...away, current: 'blue' }, 'red', s)).toBe(false)
  })

  it('Movement: a fleet of theirs brings any number of Imperial ships', () => {
    const { state } = rogue()
    expect(escortsAny(state, 'red')).toBe(true)
    expect(escortsAny(state, 'blue')).toBe(false)
  })

  it('Truce: the holder may battle the Empire and a rival regent beside Imperial ships; the rival still may not battle them', () => {
    const { state, s } = standoff()
    expect(targetsAt(state, s, 'red')).toEqual(expect.arrayContaining(['empire', 'yellow']))
    expect(targetsAt(state, s, 'yellow')).not.toContain('red')
    expect(targetsAt(state, s, 'yellow')).not.toContain('empire')
  })

  it('Truce: the holder may tax a rival regent beside Imperial ships, an ordinary tax with its captive', () => {
    const { state, s } = standoff()
    const city = piecesAt(state, s, 'yellow', 'City')[0]!
    expect(state.hooks.mayTax!(state, 'red', city, s)).toBeUndefined()
    expect(state.hooks.taxCaptures!(state, 'red', city, s)).toBeUndefined()
    // The rival still may not tax the holder's.
    const theirs = adding(state, s, 'red', 'City')
    const red = piecesAt(theirs, s, 'red', 'City')[0]!
    expect(theirs.hooks.mayTax!(theirs, 'yellow', red, s)).toBe(false)
  })

  it('is buried by a holder who is an Outlaw, each copy', () => {
    const { state } = rogue()
    const r = run(empire(holding(state, 'red', ROGUE_TWO), ['yellow', 'blue'], 'yellow'), STOP)
    expect(stopped(r)).toBe(true)
    expect(hasGuild(r.state, 'red', ROGUE_ADMIRALS)).toBe(false)
    expect(deck(r.state).slice(-2)).toEqual([ROGUE_ADMIRALS, ROGUE_TWO])
    expect(r.state.log.filter((l) => l === 'red is an Outlaw: Rogue Admirals was buried in the Court deck')).toHaveLength(2)
  })
})

// --- Rogue Admirals: the FAQ's battles ------------------------------------------------------------

const declare = (s: SystemId): Action => ({ type: 'battle/system', faction: 'red', system: s, then: STOP })
const targets = (r: RuleResult): Action[] => asked(r).filter((a) => a.type === 'battle/target')

describe('Rogue Admirals: the battles the official FAQ gives its holder', () => {
  it('is asked the Empire alone, and of a rival regent how many Imperial ships come', () => {
    const { state, s } = standoff()
    const r = run(state, declare(s))
    expect(labels(r)).toEqual(
      expect.arrayContaining([
        'Attack the Empire alone',
        'Attack yellow with 3 Imperial ships',
        'Attack yellow with 2 Imperial ships',
        'Attack yellow with 1 Imperial ship',
        'Attack yellow alone',
        'Cancel',
      ]),
    )
    expect(labels(r)).toHaveLength(6)
  })

  it('attacking the Empire, they fight alone and every Imperial ship there defends', () => {
    const { state, s } = standoff()
    const r = choose(run(state, declare(s)), 'Attack the Empire alone')
    expect(battleFleet(r.state, s, 'red')).toEqual(piecesAt(state, s, 'red'))
    expect(battleFleet(r.state, s, 'empire')).toEqual(piecesAt(state, s, 'empire'))
  })

  it('attacking a rival regent, the ships they bring attack, and the rest defend with the rival', () => {
    const { state, s } = standoff()
    const r = choose(run(state, declare(s)), 'Attack yellow with 2 Imperial ships')
    const brought = campaignState(r.state).regentAttack?.imperial ?? []
    expect(brought).toHaveLength(2)
    expect(battleFleet(r.state, s, 'red')).toEqual([...piecesAt(state, s, 'red'), ...brought])
    const rest = piecesAt(state, s, 'empire').filter((id) => !brought.includes(id))
    expect(battleFleet(r.state, s, 'yellow')).toEqual([...piecesAt(state, s, 'yellow'), ...rest])
  })

  it('beside a damaged Imperial ship, they choose how many of those they bring are damaged', () => {
    const { state, s } = standoff()
    const hurt = piecesAt(state, s, 'empire')[0]!
    const r = run({ ...state, damaged: [...state.damaged, hurt] }, declare(s))
    expect(labels(r)).toEqual(
      expect.arrayContaining([
        'Attack yellow with 3 Imperial ships, 1 damaged',
        'Attack yellow with 1 Imperial ship, 0 damaged',
        'Attack yellow with 1 Imperial ship, 1 damaged',
      ]),
    )
    const one = choose(r, 'Attack yellow with 1 Imperial ship, 1 damaged')
    expect(campaignState(one.state).regentAttack?.imperial).toEqual([hurt])
  })

  it('with no ship of their own there, the Empire is not offered, and every answer brings Imperial ships', () => {
    const { state, s } = rogue()
    const bare = adding(adding(adding(state, s, 'empire', 'Ship', 2), s, 'yellow'), s, 'red', 'City')
    const r = run(bare, declare(s))
    expect(targets(r).map((a) => a['label'])).toEqual(['Attack yellow with 2 Imperial ships', 'Attack yellow with 1 Imperial ship'])
  })

  it('goes straight on where there is one answer', () => {
    const { state, s } = rogue()
    const lone = adding(adding(state, s, 'empire', 'Ship', 2), s, 'red')
    const r = run(lone, declare(s))
    expect(targets(r)).toEqual([])
    expect(campaignState(r.state).regentAttack).toMatchObject({ faction: 'red', system: s, alone: true })
  })

  it('their pieces lost attacking the Empire go home; an Outlaw\'s go to the First Regent', () => {
    const { state } = standoff()
    expect(state.hooks.takesLosses!(state, 'empire', 'red')).toBeUndefined()
    const out = empire(state, ['yellow', 'blue'], 'yellow')
    expect(out.hooks.takesLosses!(out, 'empire', 'red')).toBe('yellow')
  })

  it('another regent attacking beside Imperial ships is asked as before', () => {
    const { state, s } = standoff()
    const freeCity = adding(clearing(state, s), s, 'yellow', 'Ship', 2)
    const field = adding(adding(freeCity, s, 'empire', 'Ship', 3), s, 'free', 'City')
    const r = run({ ...field, current: 'yellow' }, { type: 'battle/system', faction: 'yellow', system: s, then: STOP })
    expect(labels(r)).toEqual(['Attack the Free States with the Imperial ships', 'Attack the Free States alone', 'Cancel'])
  })
})

// --- Rogue Admirals: its Prelude -----------------------------------------------------------------

/** Red at their Prelude after leading Aggression, holding a Rogue Admirals. */
function atPrelude(state = afterSetup()): GameState {
  return {
    ...holding(state, 'red', ROGUE_TWO),
    lead: { faction: 'red', cardId: 'Aggression-4', suit: 'Aggression', strength: 4, pips: 2, zeroed: false },
    current: 'red',
  }
}
const PRELUDE: Action = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 2 }
const placeOffer = (r: RuleResult): Action | undefined => asked(r).find((a) => a.type === 'campaign/rogue-admirals')
const plainDiscard = (r: RuleResult): Action | undefined =>
  asked(r).find((a) => a.type === 'turn/prelude-guild' && a['ability'] === 'discard-card' && a['card'] === ROGUE_TWO)

describe('Rogue Admirals: discarded at the Prelude to place 3 Imperial ships', () => {
  it('is offered as that, and not as a plain discard', () => {
    const r = run(atPrelude(), PRELUDE)
    expect(placeOffer(r)?.['label']).toBe('Rogue Admirals — place 3 Imperial ships')
    expect(plainDiscard(r)).toBeUndefined()
  })

  it('places them in a system its holder controls, is discarded, and goes back to the Prelude', () => {
    const state = atPrelude()
    const ask = run(state, placeOffer(run(state, PRELUDE))!)
    const ruled = state.board.systems.filter((s) => rules(state, 'red', s))
    expect(labels(ask)).toEqual([...ruled.map((s) => `Place Imperial ships in ${s}`), 'Cancel'])
    const s = ruled[0]!
    const r = choose(ask, `Place Imperial ships in ${s}`)
    const placed = Math.min(3, reserveOf(state, 'empire').length)
    expect(piecesAt(r.state, s, 'empire')).toHaveLength(piecesAt(state, s, 'empire').length + placed)
    expect(at(r.state, ROGUE_TWO)).toBe(CourtPile.discard())
    expect(r.state.log).toContain(`red discarded Rogue Admirals to place ${placed} Imperial ships in ${s}`)
    expect(asked(r).some((a) => a.type === 'turn/prelude-done')).toBe(true)
  })

  it('places what the Empire has left, fewer than 3', () => {
    const state = atPrelude()
    const elsewhere = state.board.systems.find((s) => !rules(state, 'red', s))!
    const keep = reserveOf(state, 'empire').length - 2
    const short = keep > 0 ? adding(state, elsewhere, 'empire', 'Ship', keep) : state
    const s = state.board.systems.find((x) => rules(short, 'red', x))!
    expect(placeOffer(run(short, PRELUDE))?.['label']).toBe('Rogue Admirals — place 2 Imperial ships')
    const r = choose(run(short, placeOffer(run(short, PRELUDE))!), `Place Imperial ships in ${s}`)
    expect(r.state.log).toContain(`red discarded Rogue Admirals to place 2 Imperial ships in ${s}`)
  })

  it('is not offered with none in the Empire\'s reserve', () => {
    const state = atPrelude()
    const elsewhere = state.board.systems.find((s) => !rules(state, 'red', s))!
    const none = adding(state, elsewhere, 'empire', 'Ship', reserveOf(state, 'empire').length)
    expect(placeOffer(run(none, PRELUDE))).toBeUndefined()
  })

  it('its Cancel goes back to the Prelude, with the card kept', () => {
    const state = atPrelude()
    const back = choose(run(state, placeOffer(run(state, PRELUDE))!), 'Cancel')
    expect(placeOffer(back)).toBeDefined()
    expect(hasGuild(back.state, 'red', ROGUE_ADMIRALS)).toBe(true)
  })
})

// --- Imperial Defectors --------------------------------------------------------------------------

/** The row made `cards`, left to right, the cards it held back in the deck. */
function withRow(state: GameState, cards: readonly string[]): GameState {
  let courtCards = state.courtCards
  for (const id of cards) if (!courtCards.at.has(id)) courtCards = place(courtCards, [id], CourtPile.deck())
  const slots = courtSlots(state.factions.length)
  for (const n of slots) {
    for (const id of contentsOf(courtCards, CourtPile.slot(n))) courtCards = move(courtCards, id, CourtPile.deck())
  }
  cards.forEach((id, i) => {
    courtCards = move(courtCards, id, CourtPile.slot(slots[i]!))
  })
  return { ...state, courtCards }
}

/** The systems of `cluster`. */
const inCluster = (state: GameState, cluster: number): SystemId[] =>
  state.board.systems.filter((s) => systemInfo(s).cluster === cluster)

const imperialIn = (state: GameState, cluster: number): FigureId[] =>
  inCluster(state, cluster).flatMap((s) => piecesAt(state, s, 'empire'))

/** A cluster with at least two Imperial ships at setup. */
const CLUSTER = ((): number => {
  const state = afterSetup()
  const found = state.board.clusters.find((c) => imperialIn(state, c).length >= 2)
  if (found === undefined) throw new Error('no cluster with two Imperial ships')
  return found
})()

/** Blue an Outlaw, the others regents. */
const blueOut = (state = afterSetup()): GameState => empire(state, ['red', 'yellow'], 'yellow')

/** Imperial Defectors second in the row, and the Crises resolved with `cluster` rolled. */
function crisisIn(state: GameState, cluster = CLUSTER): RuleResult {
  const rowed = withRow(state, ['bc02', IMPERIAL_DEFECTORS, 'bc05'])
  const roll = campaignState(rolled(rowed)).lastEvent!
  const thrown = withCampaignState(rolled(rowed), { lastEvent: { ...roll, cluster } })
  return run(thrown, { type: 'campaign/court-crises', slots: courtSlots(3), then: STOP })
}

describe("Imperial Defectors' Crisis (f07-10, f07-11)", () => {
  it("replaces each Imperial ship in the rolled cluster with the first Outlaw's, damaged for damaged, and is buried", () => {
    const state = blueOut()
    const imperial = imperialIn(state, CLUSTER)
    const hurt = { ...state, damaged: [...state.damaged, imperial[0]!] }
    const where = inCluster(state, CLUSTER).find((s) => piecesAt(state, s, 'empire').includes(imperial[0]!))!
    const r = crisisIn(hurt)
    expect(imperialIn(r.state, CLUSTER)).toEqual([])
    for (const id of imperial) expect(locationOf(r.state.figures, id)).toBe(Location.reserve('empire'))
    const blue = inCluster(r.state, CLUSTER).flatMap((s) => piecesAt(r.state, s, 'blue'))
    const before = inCluster(state, CLUSTER).flatMap((s) => piecesAt(state, s, 'blue'))
    expect(blue).toHaveLength(before.length + imperial.length)
    const fresh = piecesAt(r.state, where, 'blue').filter((id) => !before.includes(id))
    expect(fresh.filter((id) => r.state.damaged.includes(id))).toHaveLength(1)
    expect(r.state.damaged).not.toContain(imperial[0])
    expect(r.state.log).toContain(`Imperial Defectors: ${imperial.length} Imperial ships in cluster ${CLUSTER} replaced with blue's`)
    expect(deck(r.state).at(-1)).toBe(IMPERIAL_DEFECTORS)
    expect(stopped(r)).toBe(true)
  })

  it('the first Outlaw is first in turn order', () => {
    const state = empire(afterSetup(), ['yellow'], 'yellow')
    const first = state.initiativeOrder.find((f) => f !== 'yellow')!
    const r = crisisIn(state)
    expect(r.state.log).toContain(`Imperial Defectors: ${imperialIn(state, CLUSTER).length} Imperial ships in cluster ${CLUSTER} replaced with ${first}'s`)
  })

  it('with nobody an Outlaw, replaces nothing, and is still buried', () => {
    const state = afterSetup()
    const r = crisisIn(state)
    expect(imperialIn(r.state, CLUSTER)).toEqual(imperialIn(state, CLUSTER))
    expect(r.state.log).toContain('Imperial Defectors: nobody is an Outlaw, so no Imperial ship is replaced')
    expect(deck(r.state).at(-1)).toBe(IMPERIAL_DEFECTORS)
  })

  it('an Outlaw with too few ships in reserve chooses which to replace, one at a time', () => {
    const state = blueOut()
    const away = state.board.systems.find((s) => systemInfo(s).cluster !== CLUSTER)!
    const short = adding(state, away, 'blue', 'Ship', reserveOf(state, 'blue').length - 1)
    const r = crisisIn(short)
    expect(asked(r).every((a) => a.type === 'campaign/defectors-replace')).toBe(true)
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe(
      'Imperial Defectors: which Imperial ships do your ships replace? (1 left)',
    )
    const done = readOn(advance(r.state, asked(r)[0]!, registry), registry)
    expect(imperialIn(done.state, CLUSTER)).toHaveLength(imperialIn(state, CLUSTER).length - 1)
    expect(reserveOf(done.state, 'blue')).toEqual([])
    expect(deck(done.state).at(-1)).toBe(IMPERIAL_DEFECTORS)
    expect(stopped(done)).toBe(true)
  })
})

describe("Imperial Defectors, secured (f07-10, f07-11; errata)", () => {
  const slot = courtSlots(3)[1]!
  /** Red secures the Defectors, with blue an Outlaw. */
  function secured(state = blueOut()): RuleResult {
    const rowed = withRow(state, ['bc02', IMPERIAL_DEFECTORS, 'bc05'])
    const agents = contentsOf(rowed.figures, Location.reserve('red')).filter((id) => id.includes('/Agent/'))
    const figures = move(rowed.figures, agents[0]!, Location.court(slot))
    return run({ ...rowed, figures }, { type: 'action/secure', faction: 'red', slot, then: STOP })
  }
  const withImperial = (state: GameState): number[] => state.board.clusters.filter((c) => imperialIn(state, c).length > 0)

  it('offers its Crisis in any cluster with Imperial ships, or none', () => {
    const r = secured()
    expect(labels(r)).toEqual([...withImperial(r.state).map((c) => `Resolve the Crisis in cluster ${c}`), 'Resolve no Crisis'])
    expect(asked(r)[0]?.['card']).toBe(IMPERIAL_DEFECTORS)
  })

  it('resolves it in the cluster chosen, then asks to bury or discard it', () => {
    const r = choose(secured(), `Resolve the Crisis in cluster ${CLUSTER}`)
    expect(imperialIn(r.state, CLUSTER)).toEqual([])
    expect(r.state.log).toContain(`red resolved Imperial Defectors' Crisis in cluster ${CLUSTER}`)
    expect(labels(r)).toEqual(['Bury Imperial Defectors', 'Discard Imperial Defectors'])
    const buried = choose(r, 'Bury Imperial Defectors')
    expect(deck(buried.state).at(-1)).toBe(IMPERIAL_DEFECTORS)
    expect(stopped(buried)).toBe(true)
    const discarded = choose(r, 'Discard Imperial Defectors')
    expect(at(discarded.state, IMPERIAL_DEFECTORS)).toBe(CourtPile.discard())
  })

  it('with no Crisis resolved, goes straight to bury or discard', () => {
    const r = choose(secured(), 'Resolve no Crisis')
    expect(labels(r)).toEqual(['Bury Imperial Defectors', 'Discard Imperial Defectors'])
  })

  it('with nobody an Outlaw, offers no cluster', () => {
    expect(labels(secured(afterSetup()))).toEqual(['Bury Imperial Defectors', 'Discard Imperial Defectors'])
  })
})
