/**
 * The Steward (Fate 1, Act I), and the setup option that gives a player a fate.
 *
 * A fate is a setup, cards and an objective. The Steward's are: two cards and the First Regent
 * tile; an objective marker that advances by the Power of each ambition won as First Regent;
 * Imperial Authority, which taxes any city the Empire controls; and Dealmakers, whose Bargain has
 * a rival secure a card so that the Steward may influence and secure.
 */

import {
  CourtPile,
  DEALMAKERS,
  IMPERIAL_AUTHORITY,
  Location,
  ResourceSlot,
  advance,
  applyExternal,
  bargainSlots,
  contentsOf,
  courtCard,
  courtSlots,
  hasGuild,
  hasLore,
  heldTokens,
  loreCard,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  register,
  replayGame,
  rules,
  slotsOf,
  startGame,
  supplyOf,
  system,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ARMISTICES,
  COUNCIL_SLOT,
  FATE,
  FATES,
  STEWARD_OBJECTIVE,
  UNDER_CALL_FOR_ARMISTICE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fateOf,
  fatesForSeats,
  isRegent,
  objectiveOf,
  withCampaignState,
} from '../src/index.js'
import { noSummit } from './no-summit.js'
import { chooseOn, readOn } from './read-on.js'
import { atActTwo } from './act-one.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const THEN: Action = { type: 'turn/lead-main', faction: 'yellow' }

/** A fate for every seat and no Steward or Admiral among them, so the first player takes the tile. */
const NO_STEWARD = { red: 'founder', yellow: 'magnate', blue: 'advocate', white: 'partisan' } as const

/**
 * The fates beside a Steward, in seating order. None is a Material or Fuel card, so Tycoon goes to
 * whoever a test gives the most Material, and none is the Magnate, whose Merchant League would sit
 * among the cards a test counts.
 */
const RIVALS = ['partisan', 'advocate', 'admiral'] as const

const options = (players: number, seed: number, steward?: FactionId) => {
  const seats = SEATS.slice(0, players)
  const rivals = seats.filter((f) => f !== steward)
  const fates =
    steward === undefined
      ? NO_STEWARD
      : { [steward]: 'steward' as const, ...Object.fromEntries(rivals.map((f, i) => [f, RIVALS[i]!])) }
  return campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, fates) })
}

function afterSetup(seed: number, players = 4, steward?: FactionId): RuleResult {
  let r = startGame(options(players, seed, steward), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

/** A four-player game after setup. Yellow, second in turn order, is the Steward. */
const stewarded = (seed = 5): GameState => afterSetup(seed, 4, 'yellow').state

const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const deckOf = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())
const securedBy = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.courtCards, CourtPile.secured(f))
const agentsLeft = (state: GameState, f: FactionId): number =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent').length
const captivesOf = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.figures, Location.captives(f))

/** The row holding exactly `cards`, left to right. Whatever was there goes under the deck. */
function withRow(state: GameState, cards: readonly string[]): GameState {
  let courtCards = state.courtCards
  const slots = courtSlots(state.factions.length)
  for (const n of slots) {
    for (const id of contentsOf(courtCards, CourtPile.slot(n))) courtCards = move(courtCards, id, CourtPile.deck())
  }
  cards.forEach((id, i) => {
    courtCards = move(courtCards, id, CourtPile.slot(slots[i]!))
  })
  return { ...state, courtCards }
}

function agentsTo(state: GameState, faction: FactionId, slot: number, n: number): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}

/** `n` pieces of `color` from its reserve into `s`, the last `damaged` of them damaged. */
function bring(state: GameState, color: ColorId, s: SystemId, piece: string, n: number, damaged = 0): GameState {
  const reserve = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)
  if (reserve.length < n) throw new Error(`${color} has ${reserve.length} ${piece} in reserve`)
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

/** `faction` holding exactly `resources`. */
function holding(state: GameState, faction: FactionId, resources: readonly Resource[]): GameState {
  let tracker = state.resources
  for (const id of heldTokens(tracker, slotsOf(state, faction))) {
    tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  const slots = slotsOf(state, faction)
  resources.forEach((r, i) => {
    tracker = move(tracker, supplyOf(tracker, r).at(-1)!, slots[i]!)
  })
  return { ...state, resources: tracker }
}

// --- the setup option --------------------------------------------------------------------------

describe('the setup option: a fate for a seat', () => {
  it('is carried in the game\'s options, a fate for every seat', () => {
    expect(options(4, 7, 'yellow').ext).toEqual({
      campaign: { fates: { yellow: 'steward', red: 'partisan', blue: 'advocate', white: 'admiral' } },
    })
    // The two setup options travel together.
    expect(
      campaignOptions({ factions: [...SEATS], seed: 7, expansionLore: true, fates: fatesForSeats([...SEATS], { blue: 'steward' }) }).ext,
    ).toEqual({
      campaign: { expansionLore: true, fates: { red: 'founder', yellow: 'magnate', blue: 'steward', white: 'advocate' } },
    })
  })

  it('refuses a seat without a fate, a fate for an empty seat, a fate that is not built, and one fate for two players', () => {
    const setup = (fates: Record<string, string>) => () =>
      campaignOptions({ factions: ['red', 'yellow'], seed: 1, fates: fates as Record<FactionId, 'steward'> })
    // No game is played without a fate (docs/24 decision 2): name one for every seat, or draw them.
    expect(setup({})).toThrow('red has no fate: name one for every player, or draw them')
    expect(setup({ red: 'steward' })).toThrow('yellow has no fate: name one for every player, or draw them')
    expect(() => campaignOptions({ factions: ['red', 'yellow'], seed: 1 })).toThrow('red has no fate')
    expect(setup({ red: 'steward', yellow: 'founder', blue: 'magnate' })).toThrow('blue has a fate and no seat')
    expect(setup({ red: 'judge', yellow: 'founder' })).toThrow('the fate judge is not built')
    expect(setup({ red: 'steward', yellow: 'steward' })).toThrow('the Steward is given to two players')
    // The same holds for options that did not come through `campaignOptions`.
    const smuggled = { ...options(2, 1), ext: { campaign: { fates: { red: 'steward', yellow: 'steward' } } } }
    expect(() => startGame(smuggled, registry)).toThrow('the Steward is given to two players')
    const unnamed = { ...options(2, 1), ext: { campaign: { fates: { red: 'steward' } } } }
    expect(() => startGame(unnamed, registry)).toThrow('yellow has no fate')
    const { ext: _, ...bare } = options(2, 1)
    expect(() => startGame(bare, registry)).toThrow('red has no fate')
  })

  it('the Steward is the first fate built, and it is Fate Set 1', () => {
    expect(FATES[0]).toBe('steward')
    // The table's summary of what moves the marker is the web app's to check (`fates.test.ts`).
    expect(FATE.steward).toMatchObject({
      name: 'Steward',
      objective: 'Consolidate Your Imperial Power',
      set: 1,
      // The two cards its setup gives, by the numbers printed on them.
      cards: [IMPERIAL_AUTHORITY, DEALMAKERS],
    })
  })
})

// --- setup -------------------------------------------------------------------------------------

describe('the Steward\'s setup', () => {
  it('gains Imperial Authority and Dealmakers, and takes the First Regent tile from the first player', () => {
    const state = stewarded()
    expect(fateOf(state, 'yellow')).toBe('steward')
    expect(state.lores['yellow']).toEqual([IMPERIAL_AUTHORITY])
    expect(loreCard(IMPERIAL_AUTHORITY).name).toBe('Imperial Authority')
    expect(securedBy(state, 'yellow')).toEqual([DEALMAKERS])
    expect(hasGuild(state, 'yellow', DEALMAKERS)).toBe(true)
    // Red has the initiative and would have had the tile.
    expect(state.initiativeOrder[0]).toBe('red')
    expect(campaignState(state).firstRegent).toBe('yellow')
    expect(state.log.filter((l) => l.endsWith('became the First Regent'))).toEqual(['yellow became the First Regent'])
    expect(state.log).toContain('yellow is the Steward: Consolidate Your Imperial Power')
    // The others play their own fates, and none of them has a Steward's card.
    expect(campaignState(state).fates).toEqual({ red: 'partisan', yellow: 'steward', blue: 'advocate', white: 'admiral' })
    for (const f of ['red', 'blue', 'white'] as const) {
      expect(state.lores[f] ?? []).toEqual([])
      expect(securedBy(state, f)).not.toContain(DEALMAKERS)
    }
  })

  it('the objective marker starts at 20, 17 or 14 for two, three or four players', () => {
    expect(STEWARD_OBJECTIVE).toEqual({ 2: 20, 3: 17, 4: 14 })
    expect(objectiveOf(afterSetup(3, 2, 'red').state, 'red')).toBe(20)
    expect(objectiveOf(afterSetup(3, 3, 'blue').state, 'blue')).toBe(17)
    expect(objectiveOf(afterSetup(3, 4, 'white').state, 'white')).toBe(14)
  })

  it('with no Steward or Admiral at the table the first player takes the tile, as before', () => {
    const state = afterSetup(5).state
    expect(campaignState(state).firstRegent).toBe('red')
    expect(campaignState(state).fates).toEqual(NO_STEWARD)
    expect(state.log).toContain('red became the First Regent')
  })

  it('changes nothing else: the same seed places the same pieces and deals the same Court', () => {
    const plain = afterSetup(5).state
    const fated = afterSetup(5, 4, 'red').state
    expect([...fated.figures.at]).toEqual([...plain.figures.at])
    expect(deckOf(fated)).toEqual(deckOf(plain))
    expect(campaignState(fated).policy).toBe(campaignState(plain).policy)
    // Dealmakers is given from the Fate Set and is not one of the Court's cards.
    expect(deckOf(fated)).not.toContain(DEALMAKERS)
    expect(deckOf(fated)).not.toContain(IMPERIAL_AUTHORITY)
  })

  it('survives a save: the loaded game has the same Steward', () => {
    const o = options(3, 11, 'blue')
    const played = afterSetup(11, 3, 'blue')
    const again = replayGame(JSON.parse(JSON.stringify(o)) as typeof o, played.state.journal, registry)
    expect(fateOf(again.state, 'blue')).toBe('steward')
    expect(objectiveOf(again.state, 'blue')).toBe(17)
    expect(again.state.lores).toEqual(played.state.lores)
    expect(securedBy(again.state, 'blue')).toEqual([DEALMAKERS])
    expect(again.state.log).toEqual(played.state.log)
  })
})

// --- the objective -----------------------------------------------------------------------------

/** Tycoon declared once, and the chapter scored. `holdings` is each player's Material. */
function scoreTycoon(state: GameState, holdings: Partial<Record<FactionId, number>>): GameState {
  // The marker that pays most for second place, so that a second place and a tie are worth Power.
  const marker = [...state.ambitionable].sort((a, b) => b.low - a.low)[0]!
  let next: GameState = { ...state, declared: [{ ambition: 'Tycoon', marker, round: 1 }] }
  // Everyone's slots emptied first, so the supply has the Material to hand out.
  for (const f of state.factions) next = holding(next, f, [])
  for (const f of state.factions) next = holding(next, f, Array<Resource>(holdings[f] ?? 0).fill('Material'))
  // At the act's end, through the choice of fate for Act II.
  return chooseOn(advance(next, { type: 'ambition/score' }, registry), registry).state
}

describe('the Steward\'s objective: Consolidate Your Imperial Power', () => {
  it('advances 1 for each Power an ambition won as First Regent pays', () => {
    const before = stewarded()
    const after = scoreTycoon(before, { yellow: 2, red: 1 })
    const gained = (after.power['yellow'] ?? 0) - (before.power['yellow'] ?? 0)
    expect(gained).toBeGreaterThan(0)
    expect(after.ambitionWins).toEqual([{ faction: 'yellow', ambition: 'Tycoon', power: gained }])
    expect(objectiveOf(after, 'yellow')).toBe(14 - gained)
    expect(after.log).toContain(`yellow advanced their objective ${gained} for winning Tycoon: ${14 - gained} to go`)
  })

  it('counts the bonus Power for cities built', () => {
    const base = stewarded()
    const plain = scoreTycoon(base, { yellow: 2 })
    // Every city off the board and onto the map: both city bonuses are paid.
    const home = base.board.systems.find((id) => !system(id).isGate)!
    const cities = contentsOf(base.figures, Location.reserve('yellow')).filter((id) => parseFigureId(id).piece === 'City')
    let figures = base.figures
    for (const id of cities) figures = move(figures, id, Location.system(home))
    const built = scoreTycoon({ ...base, figures }, { yellow: 2 })
    const win = (s: GameState): number => s.ambitionWins[0]!.power
    expect(win(built)).toBe(win(plain) + 5)
    expect(objectiveOf(built, 'yellow')).toBe(14 - win(built))
  })

  it('does not advance for second place, for a tie, or for a rival\'s win', () => {
    const base = stewarded()
    const second = scoreTycoon(base, { yellow: 1, red: 2 })
    expect(second.power['yellow']).toBeGreaterThan(0)
    expect(objectiveOf(second, 'yellow')).toBe(14)
    // "Winning an ambition means you get first place, so you're not tied."
    const tied = scoreTycoon(base, { yellow: 2, red: 2 })
    expect(tied.power['yellow']).toBeGreaterThan(0)
    expect(tied.ambitionWins).toEqual([])
    expect(objectiveOf(tied, 'yellow')).toBe(14)
  })

  it('does not advance when the Steward wins while someone else is First Regent', () => {
    const base = withCampaignState(stewarded(), { firstRegent: 'red' })
    const after = scoreTycoon(base, { yellow: 2, red: 1 })
    expect(after.ambitionWins.map((w) => w.faction)).toEqual(['yellow'])
    expect(objectiveOf(after, 'yellow')).toBe(14)
  })

  it('stops at 0, where the objective is complete', () => {
    const base = stewarded()
    const near = withCampaignState(base, { objectives: { yellow: 2 } })
    const after = scoreTycoon(near, { yellow: 2 })
    expect(objectiveOf(after, 'yellow')).toBe(0)
    expect(after.log).toContain('yellow completed their objective')
    // A marker at 0 does not move again or announce itself twice.
    const again = scoreTycoon({ ...after, ambitionable: base.ambitionable }, { yellow: 2 })
    expect(objectiveOf(again, 'yellow')).toBe(0)
    expect(again.log.filter((l) => l === 'yellow completed their objective')).toHaveLength(1)
  })

  it('a rival\'s win does not move the Steward\'s marker', () => {
    const after = scoreTycoon(stewarded(), { red: 2 })
    expect(after.ambitionWins.map((w) => w.faction)).toEqual(['red'])
    expect(objectiveOf(after, 'yellow')).toBe(14)
  })

  it('the act ends by resolving the fate: a failure costs the marker\'s space in Power, below 0 if need be', () => {
    const last = { ...stewarded(), chapter: 3 }
    const short = scoreTycoon(last, { red: 2 })
    // The act is over, and the game stops before Act II.
    expect(short.log).toContain('Act I is over')
    // The whole of the marker's space, whatever yellow had: Power can go below 0 (rulebook p28).
    expect(short.log).toContain('yellow, the Steward, failed their objective by 14 and lost 14 Power')
    expect(short.power['yellow']).toBe((last.power['yellow'] ?? 0) - 14)
    const done = scoreTycoon(withCampaignState(last, { objectives: { ...campaignState(last).objectives, yellow: 1 } }), { yellow: 2 })
    expect(done.log).toContain('yellow, the Steward, completed their objective')
  })
})

// --- Imperial Authority ------------------------------------------------------------------------

/** The cities `faction` is offered to tax, as `owner@system`. */
function taxable(state: GameState, faction: FactionId): string[] {
  const menu = advance(state, { type: 'action/take', faction, action: 'Tax', then: THEN }, registry)
  return asked(menu)
    .filter((a) => a.type === 'action/tax-city')
    .map((a) => `${parseFigureId(String(a['city'])).color}@${String(a['system'])}`)
}

function taxCity(state: GameState, faction: FactionId, owner: ColorId, s: SystemId): GameState {
  const menu = advance(state, { type: 'action/take', faction, action: 'Tax', then: THEN }, registry)
  const pick = asked(menu).find(
    (a) => a.type === 'action/tax-city' && a['system'] === s && parseFigureId(String(a['city'])).color === owner,
  )
  if (pick === undefined) throw new Error(`${faction} is not offered ${owner}'s city in ${s}`)
  return advance(menu.state, pick, registry).state
}

/**
 * One planet, emptied, on yellow's turn, with a fresh Imperial ship, a Free city and blue's city
 * in it and nothing of yellow's. Yellow is the Steward.
 */
function province(): { state: GameState; s: SystemId } {
  const base = stewarded()
  const s = base.board.systems.find((id) => (system(id).buildingSlots ?? 0) >= 2)!
  let state = cleared({ ...base, current: 'yellow' }, s)
  state = bring(bring(bring(state, 'empire', s, 'Ship', 1), 'free', s, 'City', 1), 'blue', s, 'City', 1)
  return { state, s }
}

describe('Imperial Authority', () => {
  it('taxes a Free city and a rival regent\'s city the Empire controls, with no piece of its holder\'s there', () => {
    const { state, s } = province()
    // The Presence Law: with no Loyal piece in the system yellow does not command it.
    expect(rules(state, 'yellow', s)).toBe(false)
    expect(isRegent(state, 'blue')).toBe(true)
    expect(taxable(state, 'yellow')).toEqual(expect.arrayContaining([`free@${s}`, `blue@${s}`]))
    // Without the card neither is offered: no control for the one, the truce over the other.
    const without = { ...state, lores: {} }
    expect(taxable(without, 'yellow')).not.toContain(`free@${s}`)
    expect(taxable(without, 'yellow')).not.toContain(`blue@${s}`)
    // And it is the holder's card, not the table's.
    expect(taxable(state, 'red')).not.toContain(`free@${s}`)
    expect(taxable(state, 'red')).not.toContain(`blue@${s}`)
  })

  it('takes no captive for a city only the card lets it tax', () => {
    const { state, s } = province()
    const agents = agentsLeft(state, 'blue')
    const after = taxCity(state, 'yellow', 'blue', s)
    expect(captivesOf(after, 'yellow')).toEqual([])
    expect(agentsLeft(after, 'blue')).toBe(agents)
    expect(after.log.some((l) => l.startsWith(`yellow taxed ${s}`))).toBe(true)
  })

  it('reaches only where the Empire controls: a damaged Imperial ship controls nothing', () => {
    const { state, s } = province()
    const ship = contentsOf(state.figures, Location.system(s)).find((id) => parseFigureId(id).color === 'empire')!
    const battered = { ...state, damaged: [...state.damaged, ship] }
    expect(taxable(battered, 'yellow')).not.toContain(`free@${s}`)
    expect(taxable(battered, 'yellow')).not.toContain(`blue@${s}`)
    // And with no Imperial ship at all.
    const empty = cleared(state, s)
    const alone = bring(bring(empty, 'free', s, 'City', 1), 'blue', s, 'City', 1)
    expect(taxable(alone, 'yellow')).not.toContain(`free@${s}`)
    // Nor is another player's fleet the Empire's: red's fresh ships there open nothing for yellow.
    const rivals = bring(alone, 'red', s, 'Ship', 2)
    expect(taxable(rivals, 'yellow')).not.toContain(`free@${s}`)
    expect(taxable(rivals, 'yellow')).not.toContain(`blue@${s}`)
  })

  it('takes no captive from a rival regent under the truce, though its holder commands the system', () => {
    const { state, s } = province()
    const moved = bring(state, 'yellow', s, 'Ship', 1)
    expect(rules(moved, 'yellow', s)).toBe(true)
    // Control is not enough here: the truce covers blue's city, so only the card allows the tax.
    expect(taxable({ ...moved, lores: {} }, 'yellow')).not.toContain(`blue@${s}`)
    const after = taxCity(moved, 'yellow', 'blue', s)
    expect(captivesOf(after, 'yellow')).toEqual([])
  })

  it('changes nothing for a player without it: a rival\'s city taxed gives up a captive', () => {
    const { state, s } = province()
    // Red holds the system with its own ships and no Imperial ship beside them, so no truce
    // covers blue's city: the tax every regent has always had.
    const held = bring(bring(cleared(state, s), 'red', s, 'Ship', 2), 'blue', s, 'City', 1)
    expect(rules(held, 'red', s)).toBe(true)
    const after = taxCity(held, 'red', 'blue', s)
    expect(captivesOf(after, 'red').map((id) => parseFigureId(id).color)).toEqual(['blue'])
  })

  it('an ordinary tax still takes its captive: an outlaw\'s city in a system its holder controls', () => {
    const { state, s } = province()
    // Yellow moves in, commands the Imperial ship and so controls the system; blue is an outlaw.
    const outlawed = withCampaignState(bring(state, 'yellow', s, 'Ship', 1), { regents: ['red', 'yellow', 'white'] })
    expect(rules(outlawed, 'yellow', s)).toBe(true)
    const after = taxCity(outlawed, 'yellow', 'blue', s)
    expect(captivesOf(after, 'yellow').map((id) => parseFigureId(id).color)).toEqual(['blue'])
  })

  /** Yellow no longer First Regent, and then expelled by red, who is. */
  function expelled(): GameState {
    const base = withCampaignState(stewarded(), { firstRegent: 'red' })
    return advance(base, { type: 'campaign/expel', faction: 'red', payer: 'yellow', then: THEN }, registry).state
  }

  it('is buried in the Court deck when its holder becomes an Outlaw', () => {
    const before = stewarded()
    const after = expelled()
    expect(isRegent(after, 'yellow')).toBe(false)
    expect(hasLore(after, 'yellow', IMPERIAL_AUTHORITY)).toBe(false)
    expect(deckOf(after).at(-1)).toBe(IMPERIAL_AUTHORITY)
    expect(deckOf(after)).toHaveLength(deckOf(before).length + 1)
    expect(after.log).toContain('yellow is an Outlaw: Imperial Authority was buried in the Court deck')
    // Dealmakers is not lost with it.
    expect(hasGuild(after, 'yellow', DEALMAKERS)).toBe(true)
    // Another regent's expulsion buries nothing.
    const other = advance(
      withCampaignState(before, { firstRegent: 'yellow' }),
      { type: 'campaign/expel', faction: 'yellow', payer: 'blue', then: THEN },
      registry,
    ).state
    expect(hasLore(other, 'yellow', IMPERIAL_AUTHORITY)).toBe(true)
  })

  it('once buried it is a lore card in the Court: a regent who secures it holds it, and an outlaw buries it again', () => {
    const buried = withRow(expelled(), [IMPERIAL_AUTHORITY, 'bc02', 'bc05', 'bc08'])
    expect(courtCard(IMPERIAL_AUTHORITY)).toEqual({ id: IMPERIAL_AUTHORITY, name: 'Imperial Authority', kind: 'lore' })

    const regent = advance(agentsTo(buried, 'blue', 1, 1), { type: 'action/secure', faction: 'blue', slot: 1, then: THEN }, registry).state
    expect(hasLore(regent, 'blue', IMPERIAL_AUTHORITY)).toBe(true)
    expect(deckOf(regent)).not.toContain(IMPERIAL_AUTHORITY)

    const top = deckOf(buried)[0]!
    const outlaw = advance(agentsTo(buried, 'yellow', 1, 1), { type: 'action/secure', faction: 'yellow', slot: 1, then: THEN }, registry).state
    expect(hasLore(outlaw, 'yellow', IMPERIAL_AUTHORITY)).toBe(false)
    expect(deckOf(outlaw).at(-1)).toBe(IMPERIAL_AUTHORITY)
    // The slot was refilled from the top of the deck, not with the card that was just buried.
    expect(contentsOf(outlaw.courtCards, CourtPile.slot(1))).toEqual([top])
  })
})

// --- Dealmakers --------------------------------------------------------------------------------

/** The Steward's game with a known row, and each of `on` with agents on the first row slot. */
function court(on: Partial<Record<FactionId, number>>, row: readonly string[] = ['bc02', 'bc05', 'bc08', 'bc09']): GameState {
  let state = withRow({ ...stewarded(), current: 'yellow' }, row)
  for (const [f, n] of Object.entries(on) as [FactionId, number][]) state = agentsTo(state, f, 1, n)
  return state
}

const secureMenu = (state: GameState): RuleResult =>
  advance(state, { type: 'action/take', faction: 'yellow', action: 'Secure', then: THEN }, registry)
const bargainAlt = (r: RuleResult): Action | undefined =>
  asked(r).find((a) => a.type === 'action/guild-alt' && a['alt'] === 'bargain')

/** Yellow takes the Bargain and names the only card on offer. */
function bargained(state: GameState): RuleResult {
  const menu = secureMenu(state)
  const picks = advance(menu.state, bargainAlt(menu)!, registry)
  const pick = asked(picks).find((a) => a.type === 'campaign/bargain')!
  return advance(picks.state, pick, registry)
}

describe('Dealmakers', () => {
  it('is a Psionic Guild card that cannot be raided', () => {
    expect(courtCard(DEALMAKERS)).toMatchObject({ name: 'Dealmakers', kind: 'guild', suit: 'Psionic', keys: 0 })
  })

  it('Bargain is offered on Secure where a rival has more agents on a card than anyone else', () => {
    const state = court({ blue: 2, red: 1 })
    expect(bargainSlots(state, 'yellow')).toEqual([{ slot: 1, rival: 'blue', agents: 2 }])
    const menu = secureMenu(state)
    expect(bargainAlt(menu)).toBeDefined()
    const picks = advance(menu.state, bargainAlt(menu)!, registry)
    expect(labels(picks)).toEqual(['blue secures Mining Interest, and you influence 2 times', 'Cancel'])
  })

  it('is not offered where the rivals are tied, where only its holder leads, or to a player without the card', () => {
    expect(bargainSlots(court({ blue: 1, red: 1 }), 'yellow')).toEqual([])
    expect(bargainAlt(secureMenu(court({ blue: 1, red: 1 })))).toBeUndefined()
    // Yellow leads the card itself: that is a Secure, not a Bargain.
    const mine = court({ yellow: 2, blue: 1 })
    expect(bargainSlots(mine, 'yellow')).toEqual([])
    expect(labels(secureMenu(mine))).toContain('Secure Mining Interest')
    // Red is offered no Bargain on the same court.
    const menu = advance(court({ blue: 2 }), { type: 'action/take', faction: 'red', action: 'Secure', then: THEN }, registry)
    expect(asked(menu).some((a) => a.type === 'action/guild-alt')).toBe(false)
  })

  it('the rival secures the card and captures no one: every other agent on it goes home', () => {
    const state = court({ blue: 2, red: 1, yellow: 1 })
    const [red, yellow, blue] = [agentsLeft(state, 'red'), agentsLeft(state, 'yellow'), agentsLeft(state, 'blue')]
    const after = bargained(state)
    // Beside the cards blue's own fate gave it.
    expect(securedBy(after.state, 'blue')).toEqual([...securedBy(state, 'blue'), 'bc02'])
    expect(captivesOf(after.state, 'blue')).toEqual([])
    expect(agentsLeft(after.state, 'red')).toBe(red + 1)
    expect(agentsLeft(after.state, 'blue')).toBe(blue + 2)
    // Yellow's own agent came home too, and is free to be placed again.
    expect(agentsLeft(after.state, 'yellow')).toBe(yellow + 1)
    expect(contentsOf(after.state.figures, Location.court(1))).toEqual([])
    // The slot was refilled.
    expect(contentsOf(after.state.courtCards, CourtPile.slot(1))).toHaveLength(1)
    expect(after.state.log).toContain('yellow struck a bargain: blue secures Mining Interest')
  })

  it('its holder then influences once for each agent the rival had, and secures once', () => {
    let r = bargained(court({ blue: 2, red: 1 }))
    // Two Influences, each a real Influence: a card to choose, or none.
    for (let i = 0; i < 2; i++) {
      expect(r.continue.kind === 'ask' && r.continue.faction).toBe('yellow')
      const place = asked(r).find((a) => a.type === 'action/influence' && a['slot'] === 2)!
      expect(place).toBeDefined()
      r = advance(r.state, place, registry)
    }
    expect(contentsOf(r.state.figures, Location.court(2)).map((id) => parseFigureId(id).color)).toEqual(['yellow', 'yellow'])
    // Then one Secure, and the card those agents were placed on can be had.
    const secure = asked(r).find((a) => a.type === 'action/secure' && a['slot'] === 2)!
    expect(secure).toBeDefined()
    r = advance(r.state, secure, registry)
    expect(securedBy(r.state, 'yellow')).toEqual([DEALMAKERS, 'bc05'])
    // And the turn goes on from where the Secure was taken.
    expect(r.continue.kind).not.toBe('unhandled')
    expect(r.state.log.filter((l) => l.includes('struck a bargain'))).toHaveLength(1)
  })

  it('an Influence may be declined, and the Secure is skipped when nothing can be secured', () => {
    let r = bargained(court({ blue: 1 }))
    const skip = asked(r).find((a) => a.type === 'action/skip')!
    expect(asked(r).some((a) => a.type === 'action/influence')).toBe(true)
    r = advance(r.state, skip, registry)
    // Yellow has no agent on any card, so there is no Secure to offer, and none is opened to say
    // so: the turn goes straight on.
    expect(asked(r).some((a) => a.type === 'action/secure')).toBe(false)
    expect(r.continue.kind === 'ask' ? r.continue.prompt : '').not.toContain('controls no court card')
  })

  it('leaves every agent on a card with an Armistice for the rival to move', () => {
    const before = withCampaignState(court({ blue: 2, red: 1, yellow: 1 }), { commonwealth: { members: [...SEATS], marker: undefined } })
    const piled = register(register(before.courtCards, CourtPile.attached(1)), UNDER_CALL_FOR_ARMISTICE)
    const state = { ...before, courtCards: place(piled, [ARMISTICES[0]!], CourtPile.attached(1)) }
    let r = bargained(state)
    // Blue is asked where each goes, all four of them, and none has gone home.
    for (let left = 4; left > 0; left--) {
      expect(r.continue.kind === 'ask' && [r.continue.faction, asked(r)[0]!.type]).toEqual(['blue', 'campaign/armistice-move'])
      expect(contentsOf(r.state.figures, Location.court(1))).toHaveLength(left)
      r = advance(r.state, asked(r)[0]!, registry)
    }
    expect(captivesOf(r.state, 'blue')).toEqual([])
    expect(agentsLeft(r.state, 'red')).toBe(agentsLeft(state, 'red'))
    expect(securedBy(r.state, 'blue')).toContain('bc02')
    // Yellow then influences twice, for the agents blue had.
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe('yellow')
    expect(asked(r).some((a) => a.type === 'action/influence')).toBe(true)
  })

  it('with no agent left to place, the Influences are passed over and the Secure still comes', () => {
    // Yellow leads the second card and has nothing left in reserve to influence with.
    let state = agentsTo(court({ blue: 1 }), 'yellow', 2, 1)
    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve('yellow'))) {
      if (parseFigureId(id).piece === 'Agent') figures = move(figures, id, Location.captives('red'))
    }
    state = { ...state, figures }
    expect(agentsLeft(state, 'yellow')).toBe(0)

    const r = bargained(state)
    expect(securedBy(r.state, 'blue')).toEqual([...securedBy(state, 'blue'), 'bc02'])
    expect(r.continue.kind === 'ask' && r.continue.faction).toBe('yellow')
    expect(asked(r).some((a) => a.type === 'action/influence')).toBe(false)
    expect(asked(r).find((a) => a.type === 'action/secure' && a['slot'] === 2)).toBeDefined()
  })

  it('leaves every other Guild card\'s alternative to the base rules', () => {
    // Mining Interest's Manufacture, in the Steward's own hands beside Dealmakers.
    let state = holding(court({ blue: 1 }), 'yellow', [])
    state = { ...state, courtCards: move(state.courtCards, 'bc02', CourtPile.secured('yellow')) }
    const r = advance(state, { type: 'action/guild-alt', faction: 'yellow', alt: 'manufacture', then: THEN }, registry)
    expect(heldTokens(r.state.resources, slotsOf(r.state, 'yellow')).map((id) => parseResourceToken(id).resource)).toEqual([
      'Material',
    ])
    expect(r.continue.kind === 'ask' ? r.continue.prompt : '').not.toBe('choose a Court card a rival could secure')
  })

  it('a Vox card resolves for the rival who secures it, and the Council is theirs', () => {
    // Song of Freedom is secured by blue and resolved: it is shuffled back into the Court deck.
    const before = court({ blue: 1 }, ['cc14', 'bc05', 'bc08', 'bc09'])
    const vox = bargained(before)
    expect(vox.state.log).toContain('blue secured Song of Freedom')
    expect(securedBy(vox.state, 'blue')).toEqual(securedBy(before, 'blue'))
    expect(deckOf(vox.state)).toContain('cc14')

    let state: GameState = { ...stewarded(), current: 'yellow' }
    state = agentsTo(agentsTo(state, 'blue', COUNCIL_SLOT, 2), 'red', COUNCIL_SLOT, 1)
    expect(bargainSlots(state, 'yellow')).toContainEqual({ slot: COUNCIL_SLOT, rival: 'blue', agents: 2 })
    const menu = secureMenu(state)
    const picks = advance(menu.state, bargainAlt(menu)!, registry)
    const council = asked(picks).find((a) => a['slot'] === COUNCIL_SLOT)!
    const after = advance(picks.state, council, registry)
    expect(campaignState(after.state).councilSecuredBy).toBe('blue')
    expect(captivesOf(after.state, 'blue')).toEqual([])
    expect(after.state.log).toContain('yellow struck a bargain: blue secures Imperial Council')
  })
})

// --- whole games -------------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games with a Steward', () => {
  it('the marker only moves down, the cards are always somewhere, and every save replays', () => {
    let bargains = 0
    let advanced = 0
    let authorityTaxes = 0

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 12; seed++) {
        const steward = SEATS[seed % players]!
        const o = options(players, seed, steward)
        let r = afterSetup(seed, players, steward)
        const factions = r.state.factions
        const start = STEWARD_OBJECTIVE[players]!
        let marker = start

        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const before = r.state
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          // Lean on the Steward's cards and on ambitions, which its objective needs.
          const chosen =
            ask.actions.find((a) => a.type === 'campaign/bargain') ??
            ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'bargain') ??
            ((seed + i) % 3 === 0 ? ask.actions.find((a) => a.type === 'ambition/declare') : undefined) ??
            ((seed + i) % 4 === 0 ? ask.actions.find((a) => a.type === 'action/tax-city') : undefined) ??
            pool[(seed * 7 + i * 13) % pool.length]!
          if (chosen.type === 'campaign/bargain') bargains += 1
          if (
            chosen.type === 'action/tax-city' &&
            chosen['faction'] === steward &&
            hasLore(before, steward, IMPERIAL_AUTHORITY) &&
            parseFigureId(String(chosen['city'])).color !== steward &&
            !rules(before, steward, chosen['system'] as SystemId)
          ) {
            authorityTaxes += 1
          }
          r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's

          const { state } = r
          // Every player has a marker, and the Steward's never climbs.
          expect(Object.keys(campaignState(state).objectives).sort()).toEqual([...state.factions].sort())
          const now = objectiveOf(state, steward)!
          expect(now).toBeLessThanOrEqual(marker)
          expect(now).toBeGreaterThanOrEqual(0)
          if (now < marker) advanced += marker - now
          marker = now
          // Imperial Authority is held by one regent, or it is in the Court: never an outlaw's.
          const holders = factions.filter((f) => hasLore(state, f, IMPERIAL_AUTHORITY))
          const inCourt = [CourtPile.deck(), ...courtSlots(players).map((n) => CourtPile.slot(n))].filter((p) =>
            contentsOf(state.courtCards, p).includes(IMPERIAL_AUTHORITY),
          )
          expect(holders.length + inCourt.length).toBe(1)
          for (const f of holders) expect(isRegent(state, f)).toBe(true)
        }

        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(campaignState(again.state).objectives).toEqual(campaignState(r.state).objectives)
        expect(again.state.lores).toEqual(r.state.lores)
      }
    }

    // The games do reach the fate: bargains are struck, the card's taxes taken and the marker moved.
    expect(bargains).toBeGreaterThan(10)
    expect(authorityTaxes).toBeGreaterThan(10)
    expect(advanced).toBeGreaterThan(10)
  })
})
