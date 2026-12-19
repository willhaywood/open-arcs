/**
 * The Steward's Act I Resolution card (f01-04), applied from rules version 14 (docs/27 section 8),
 * and the cards it carries into Act II.
 *
 * Completed: Council Intrigue, Tax Collectors and Hunter Squads go into the Court deck, Imperial
 * Protectors into the rules booklet, and Empire Falls and the 2 Lesser Regents are scrapped.
 * Failed: those four are scrapped, and Empire Falls, the 2 Lesser Regents and the Steward's
 * Dealmakers go into the Court deck.
 *
 * In this project's words, the cards:
 *   - Tax Collectors: buried by a holder who is an Outlaw; taxing an Outlaw's city may take the
 *     resource from their board (FAQ: however the tax was allowed).
 *   - Hunter Squads: attacking an Outlaw, reroll assault dice up to your Weapons, once (FAQ).
 *     Prelude: discard it to place 3 ships in a system you control.
 *   - Lesser Regent: Prelude, discard it to declare any ambition, with no zero marker (errata),
 *     and it may be discarded with no marker left (FAQ).
 *   - Empire Falls: Crisis, on an Arrow, every Regent becomes an Outlaw and every Imperial ship
 *     takes a hit, and it is discarded. Secured: move your Loyal agents from it to other Court
 *     cards, and bury it.
 *   - Imperial Protectors, a law: no Blight Crisis in a system with a fresh Imperial ship.
 */

import {
  Continue as C,
  CourtPile,
  DEALMAKERS,
  EMPIRE_FALLS,
  GUILD_OVERSEERS,
  HUNTER_SQUADS,
  LESSER_REGENT,
  Location,
  ResourceSlot,
  SWORN_GUARDIANS,
  TAX_COLLECTORS,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  courtSlots,
  gain,
  hasGuild,
  heldTokens,
  locationOf,
  move,
  parseResourceToken,
  place,
  planetResource,
  recordRulesVersion,
  slotsOf,
  spendToken,
  startGame,
  supplyOf,
  unhandled,
  weaponReach,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry, campaignState, fatesForSeats, withCampaignState } from '../src/index.js'
import { IMPERIAL_PROTECTORS } from '../src/control.js'
import { COURT_SCRAP } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { blightGround, hasCrisis } from '../src/steps.js'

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
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return readOn(advance(r.state, pick, registry), registry)
}

const COUNCIL_INTRIGUE = 'f01-05'
const LESSER_REGENTS = [LESSER_REGENT, 'f01-11']

/** A game after setup, under `rulesVersion` or the newest rules. Red is the Steward and First Regent. */
function afterSetup(rulesVersion?: number): GameState {
  const seats: FactionId[] = ['red', 'yellow', 'blue']
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats, { red: 'steward' }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** The last chapter's win check, with the Steward's marker on `marker`: 0 completes it. */
function endAct(state: GameState, marker: number): GameState {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, red: marker } },
  )
  return advance(last, { type: 'ambition/check-win' }, registry).state
}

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

/** `n` of `faction`'s agents onto court slot `slot`. */
function agentsTo(state: GameState, faction: FactionId, slot: number, n = 1): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => id.includes('/Agent/'))
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}

/** One `resource` from the supply onto `faction`'s board. */
const giving = (state: GameState, faction: FactionId, resource: Resource): GameState => ({
  ...state,
  resources: gain(state.resources, slotsOf(state, faction), resource, ResourceSlot.overflow(faction)).tracker,
})

/** The row with `card` second, and the Crises resolved, on the event die's `symbol`. */
function crisisOf(state: GameState, card: string, symbol: 'Arrow' | 'Crescent' | 'Hex' = 'Arrow'): RuleResult {
  const rowed = withRow(state, ['bc02', card, 'bc05'])
  const roll = campaignState(rolled(rowed)).lastEvent!
  const thrown = withCampaignState(rolled(rowed), { lastEvent: { ...roll, symbol } })
  return readOn(advance(stoppable(thrown), { type: 'campaign/court-crises', slots: courtSlots(3), then: STOP }, registry), registry)
}

// --- the Resolution card -------------------------------------------------------------------------

describe("the Steward's Resolution card (f01-04)", () => {
  it('completed: three cards to the Court deck, Imperial Protectors into force, and Empire Falls and the Lesser Regents scrapped', () => {
    const out = endAct(afterSetup(), 0)
    for (const card of [COUNCIL_INTRIGUE, TAX_COLLECTORS, HUNTER_SQUADS]) expect(at(out, card), card).toBe(CourtPile.deck())
    for (const card of [EMPIRE_FALLS, ...LESSER_REGENTS]) expect(at(out, card), card).toBe(COURT_SCRAP)
    expect(campaignState(out).laws).toEqual([IMPERIAL_PROTECTORS])
    expect(out.log).toContain("red's Resolution: add the Imperial Protectors law to the rules booklet")
  })

  it("failed: those four scrapped, and Empire Falls, the Lesser Regents and the Steward's Dealmakers to the Court deck", () => {
    const out = endAct(afterSetup(), 3)
    for (const card of [COUNCIL_INTRIGUE, TAX_COLLECTORS, HUNTER_SQUADS]) expect(at(out, card), card).toBe(COURT_SCRAP)
    for (const card of [EMPIRE_FALLS, ...LESSER_REGENTS, DEALMAKERS]) expect(at(out, card), card).toBe(CourtPile.deck())
    expect(campaignState(out).laws).toBeUndefined()
  })

  it("failed, with Dealmakers no longer the Steward's: it stays where it is", () => {
    // However it came to another player: the card says "your" Dealmakers (errata).
    const out = endAct(holding(afterSetup(), 'yellow', DEALMAKERS), 3)
    expect(at(out, DEALMAKERS)).toBe(CourtPile.secured('yellow'))
    expect(out.log).toContain("red's Resolution: leave Dealmakers where it is, as the Steward no longer holds it")
  })

  it('a game recorded under rules version 13 applies nothing, and says why', () => {
    const out = endAct(afterSetup(13), 0)
    for (const card of [COUNCIL_INTRIGUE, TAX_COLLECTORS, HUNTER_SQUADS]) expect(at(out, card), card).toBeUndefined()
    expect(campaignState(out).laws).toBeUndefined()
    expect(out.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })

  it('a game recorded under 13 keeps the step it had for Dealmakers, so it replays the same', () => {
    const out = endAct(holding(afterSetup(13), 'yellow', DEALMAKERS), 3)
    expect(out.log).toContain("red's Resolution: add Dealmakers to the Court deck")
    expect(at(out, DEALMAKERS)).toBe(CourtPile.secured('yellow'))
  })

  it('the two Vox cards have a Crisis', () => {
    expect(hasCrisis(COUNCIL_INTRIGUE)).toBe(true)
    expect(hasCrisis(EMPIRE_FALLS)).toBe(true)
  })
})

// --- Imperial Protectors -------------------------------------------------------------------------

/** Blight beside the fresh Imperial ship at 1-Gate, and beside blue's ships at 1-Crescent. */
function blighted(state = afterSetup()): GameState {
  const [one, two] = contentsOf(state.figures, Location.reserve('blights'))
  let figures = move(state.figures, one!, Location.system('1-Gate'))
  figures = move(figures, two!, Location.system('1-Crescent'))
  return { ...state, figures }
}
const inForce = (state: GameState): GameState => withCampaignState(state, { laws: [IMPERIAL_PROTECTORS] })

describe('Imperial Protectors (f01-08)', () => {
  it('spares a system with a fresh Imperial ship from its Blight Crisis', () => {
    const ground = blightGround(inForce(blighted()))
    expect(ground.spared).toContain('1-Gate')
    expect(ground.struck).not.toContain('1-Gate')
    // Blue's ships stand beside the Empire's at 1-Crescent: the Empire controls it all the same.
    expect(ground.spared).toContain('1-Crescent')
  })

  it('spares none with only damaged Imperial ships, and none while it is not in force', () => {
    const state = blighted()
    const damaged = inForce({ ...state, damaged: [...state.damaged, 'empire/Ship/3'] })
    expect(blightGround(damaged).struck).toContain('1-Gate')
    expect(blightGround(damaged).spared).not.toContain('1-Gate')
    const without = blightGround(state)
    expect(without.struck).toEqual(expect.arrayContaining(['1-Gate', '1-Crescent']))
    // A game without the law keeps the shape it had.
    expect('spared' in without).toBe(false)
  })

  it('the Blight Crises pass a spared system by', () => {
    const r = run(rolled(inForce(blighted())), { type: 'campaign/crises', then: STOP })
    expect(r.state.log.some((l) => l.includes('1-Gate'))).toBe(false)
    expect(r.state.damaged).not.toContain('empire/Ship/3')
  })
})

// --- Empire Falls --------------------------------------------------------------------------------

describe("Empire Falls' Crisis (f01-09)", () => {
  it('on an Arrow every Regent becomes an Outlaw, the First Regent last, every Imperial ship takes a hit, and it is discarded', () => {
    const state = afterSetup()
    const hurt = { ...state, damaged: [...state.damaged, 'empire/Ship/1'] }
    const r = crisisOf(hurt, EMPIRE_FALLS)
    expect(campaignState(r.state).regents).toEqual([])
    expect(campaignState(r.state).firstRegent).toBeUndefined()
    const log = r.state.log
    expect(log.indexOf('yellow became an Outlaw')).toBeLessThan(log.indexOf('red became an Outlaw'))
    expect(log.indexOf('blue became an Outlaw')).toBeLessThan(log.indexOf('red became an Outlaw'))
    expect(log).toContain('The Empire has no regents: the First Regent tile returned to the supply')
    // The damaged one is destroyed, the other seven damaged.
    expect(locationOf(r.state.figures, 'empire/Ship/1')).toBe(Location.reserve('empire'))
    expect(r.state.damaged.filter((id) => id.startsWith('empire/'))).toHaveLength(7)
    expect(log).toContain('Empire Falls: 7 Imperial ships were damaged and 1 destroyed')
    expect(at(r.state, EMPIRE_FALLS)).toBe(CourtPile.discard())
    // Imperial Authority leaves the Steward with the Empire.
    expect(log).toContain('red is an Outlaw: Imperial Authority was buried in the Court deck')
  })

  it('on any other symbol nothing happens, and it stays', () => {
    for (const symbol of ['Crescent', 'Hex'] as const) {
      const r = crisisOf(afterSetup(), EMPIRE_FALLS, symbol)
      expect(campaignState(r.state).regents).toHaveLength(3)
      expect(r.state.log).toContain(`Empire Falls: ${symbol} rolled, so nothing happens`)
      expect(at(r.state, EMPIRE_FALLS)).toBe(CourtPile.slot(courtSlots(3)[1]!))
    }
  })
})

describe("Empire Falls' When Secured (f01-09)", () => {
  const slot = courtSlots(3)[1]!
  const secured = (): RuleResult => {
    const state = withCampaignState(agentsTo(withRow(afterSetup(), ['bc02', EMPIRE_FALLS, 'bc05']), 'blue', slot, 2), {
      council: 'decided',
    })
    return run(state, { type: 'action/secure', faction: 'blue', slot, then: STOP })
  }

  it("moves the securer's agents to other Court cards as Council Intrigue does, leaving the Council as it is", () => {
    const r = secured()
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe('Empire Falls: move up to 2 of your agents')
    expect(asked(r).some((a) => a.type === 'campaign/intrigue-place' && a['slot'] === slot)).toBe(false)
    expect(campaignState(r.state).council).toBe('decided')
    const moved = choose(r, 'Move an agent to Mining Interest')
    expect(moved.state.log).toContain('blue moved an agent to Mining Interest')
  })

  it('is buried when the moves are done', () => {
    const r = choose(secured(), 'Move no more')
    expect(deck(r.state).at(-1)).toBe(EMPIRE_FALLS)
  })
})

describe("Council Intrigue (f01-05), a printing of the campaign Court's", () => {
  it('secured, flips the Council In Session and is buried under its own id', () => {
    const slot = courtSlots(3)[1]!
    const state = withCampaignState(agentsTo(withRow(afterSetup(), ['bc02', COUNCIL_INTRIGUE, 'bc05']), 'blue', slot), {
      council: 'decided',
    })
    const r = choose(run(state, { type: 'action/secure', faction: 'blue', slot, then: STOP }), 'Move no more')
    expect(campaignState(r.state).council).toBe('in session')
    expect(deck(r.state).at(-1)).toBe(COUNCIL_INTRIGUE)
  })
})

// --- Tax Collectors ------------------------------------------------------------------------------

const CITY = 'blue/City/1'
const SYSTEM = '1-Crescent'

/** Yellow, a Regent, holds Tax Collectors; blue, an Outlaw, has one of their city's resource. */
function collecting(state = afterSetup()): { state: GameState; resource: Resource } {
  const resource = planetResource(state, SYSTEM)!
  const held = giving(holding(state, 'yellow', TAX_COLLECTORS), 'blue', resource)
  return { state: empire(held, ['red', 'yellow']), resource }
}
const tax: Action = { type: 'action/tax-city', faction: 'yellow', system: SYSTEM, city: CITY, then: STOP }
const count = (state: GameState, faction: FactionId, resource: Resource): number =>
  countResource(state.resources, slotsOf(state, faction), resource)
const collectAsked = (r: RuleResult): boolean => asked(r).some((a) => a.type === 'campaign/tax-collectors')

describe('Tax Collectors (f01-06)', () => {
  it("taxing an Outlaw's city may take the resource from their board", () => {
    const { state, resource } = collecting()
    const ask = run(state, tax)
    expect(labels(ask)).toEqual([`Take the ${resource} from blue's board`, `Take the ${resource} from the supply`])
    const r = choose(ask, `Take the ${resource} from blue's board`)
    expect(count(r.state, 'blue', resource)).toBe(count(state, 'blue', resource) - 1)
    expect(count(r.state, 'yellow', resource)).toBe(count(state, 'yellow', resource) + 1)
    expect(supplyOf(r.state.resources, resource)).toHaveLength(supplyOf(state.resources, resource).length)
    expect(r.state.log).toContain(`yellow took blue's ${resource} with Tax Collectors`)
  })

  it('or from the supply, as the base rules have it', () => {
    const { state, resource } = collecting()
    const r = choose(run(state, tax), `Take the ${resource} from the supply`)
    expect(count(r.state, 'blue', resource)).toBe(count(state, 'blue', resource))
    expect(count(r.state, 'yellow', resource)).toBe(count(state, 'yellow', resource) + 1)
  })

  it('asks nothing of a Regent\'s city, an Outlaw with none of it, or one holding Sworn Guardians', () => {
    const { state } = collecting()
    expect(collectAsked(run(empire(state, ['red', 'yellow', 'blue']), tax))).toBe(false)
    expect(collectAsked(run(holding(state, 'blue', SWORN_GUARDIANS), tax))).toBe(false)
    const { state: some, resource } = collecting()
    const none = heldTokens(some.resources, slotsOf(some, 'blue')).filter((id) => parseResourceToken(id).resource === resource)
    const emptied = { ...some, resources: none.reduce((t, id) => spendToken(t, id), some.resources) }
    expect(collectAsked(run(emptied, tax))).toBe(false)
  })

  it('is buried by a holder who is an Outlaw', () => {
    const { state } = collecting()
    const r = run(empire(state, ['red']), STOP)
    expect(hasGuild(r.state, 'yellow', TAX_COLLECTORS)).toBe(false)
    expect(deck(r.state).at(-1)).toBe(TAX_COLLECTORS)
    expect(r.state.log).toContain('yellow is an Outlaw: Tax Collectors was buried in the Court deck')
  })
})

// --- Hunter Squads -------------------------------------------------------------------------------

const roll: Action = { type: 'battle/roll', faction: 'red', system: '1-Arrow', enemy: 'yellow', skirmish: 0, assault: 2, raid: 0, then: STOP }
const rerollAsked = (r: RuleResult): string | undefined =>
  asked(r).find((a) => a.type === 'battle/reroll' && a['source'] === 'Hunter Squads')?.['source'] as string | undefined

describe('Hunter Squads (f01-07)', () => {
  it("attacking an Outlaw, rerolls assault dice up to its holder's Weapons, once", () => {
    const state = empire(holding(afterSetup(), 'red', HUNTER_SQUADS), ['red', 'blue'])
    const r = run(state, roll)
    expect(rerollAsked(r)).toBe('Hunter Squads')
    // Red's Weapons: the card itself, and what they hold.
    expect(weaponReach(state, 'red')).toBe(2)
    expect(r.continue.kind === 'ask' && r.continue.prompt).toBe('red — Hunter Squads: reroll up to 2 assault dice?')
    const one = empire(holding(afterSetup(), 'red', HUNTER_SQUADS), ['red', 'blue'])
    const fewer = { ...one, resources: heldTokens(one.resources, slotsOf(one, 'red')).reduce((t, id) => spendToken(t, id), one.resources) }
    const capped = run(fewer, roll)
    expect(capped.continue.kind === 'ask' && capped.continue.prompt).toBe('red — Hunter Squads: reroll up to 1 assault die?')
    const kept = choose(r, 'Keep the assault dice')
    expect(rerollAsked(kept)).toBeUndefined()
  })

  it('rerolls nothing against a Regent', () => {
    const state = holding(afterSetup(), 'red', HUNTER_SQUADS)
    expect(rerollAsked(run(state, roll))).toBeUndefined()
  })

  it('its Prelude places 3 ships in a system its holder controls', () => {
    const state = { ...holding(afterSetup(), 'red', HUNTER_SQUADS), current: 'red' as FactionId }
    const r = run(state, { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 2 })
    const offer = asked(r).find((a) => a.type === 'turn/prelude-guild' && a['card'] === HUNTER_SQUADS)
    expect(offer?.['ability']).toBe('ships')
  })
})

// --- Lesser Regent -------------------------------------------------------------------------------

/** Red at their Prelude after leading Aggression, holding a Lesser Regent. */
function atPrelude(state = afterSetup()): GameState {
  return {
    ...holding(state, 'red', 'f01-11'),
    lead: { faction: 'red', cardId: 'Aggression-4', suit: 'Aggression', strength: 4, pips: 2, zeroed: false },
    current: 'red',
  }
}
const PRELUDE: Action = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 2 }
const declareOffer = (r: RuleResult): Action | undefined => asked(r).find((a) => a.type === 'campaign/lesser-regent')
const plainDiscard = (r: RuleResult): Action | undefined =>
  asked(r).find((a) => a.type === 'turn/prelude-guild' && a['ability'] === 'discard-card' && a['card'] === 'f01-11')

describe('Lesser Regent (f01-10, f01-11)', () => {
  it('is discarded to declare while a marker is available, and is not offered as a plain discard then', () => {
    const r = run(atPrelude(), PRELUDE)
    expect(declareOffer(r)?.['label']).toBe('Lesser Regent — declare any ambition')
    expect(plainDiscard(r)).toBeUndefined()
  })

  it('with no marker left, may only be discarded for nothing', () => {
    const r = run({ ...atPrelude(), ambitionable: [] }, PRELUDE)
    expect(declareOffer(r)).toBeUndefined()
    expect(plainDiscard(r)).toBeDefined()
  })

  it('declares any ambition with the highest marker, zeroing nothing, then goes back to the Prelude', () => {
    const state = atPrelude()
    const highest = state.ambitionable.reduce((a, b) => (b.high > a.high ? b : a))
    const ask = run(state, declareOffer(run(state, PRELUDE))!)
    expect(labels(ask)).toEqual([...state.ambitions.map((a) => `Declare ${a} with Lesser Regent`), 'Cancel'])
    const r = choose(ask, 'Declare Empath with Lesser Regent')
    expect(r.state.declared.at(-1)).toMatchObject({ ambition: 'Empath', marker: highest })
    expect(r.state.lead?.zeroed).toBe(false)
    expect(at(r.state, 'f01-11')).toBe(CourtPile.discard())
    expect(r.state.log).toContain('red discarded Lesser Regent to declare Empath')
    expect(asked(r).some((a) => a.type === 'turn/prelude-done')).toBe(true)
  })

  it('is closed to a holder of Guild Overseers who places in no declared ambition', () => {
    const state = { ...holding(atPrelude(), 'red', GUILD_OVERSEERS), declared: [] }
    expect(declareOffer(run(state, PRELUDE))).toBeUndefined()
  })

  it('its Cancel goes back to the Prelude, with the card kept and nothing declared', () => {
    const state = atPrelude()
    const back = choose(run(state, declareOffer(run(state, PRELUDE))!), 'Cancel')
    expect(declareOffer(back)).toBeDefined()
    expect(back.state.declared).toEqual(state.declared)
    expect(hasGuild(back.state, 'red', LESSER_REGENT)).toBe(true)
  })
})
