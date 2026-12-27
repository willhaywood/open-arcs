/**
 * The cards the Advocate's Act II Resolution card carries into Act III (`guildmasters.ts`), PR L6
 * of docs/30: Guild Fair's Crisis and when secured, Guilds Withdraw's on each symbol and when
 * secured, and what the five Guildmasters steal, on each way to declare and from whom.
 */

import {
  CourtPile,
  DEALMAKERS,
  FUEL_GUILDMASTERS,
  GUILDS_WITHDRAW,
  GUILD_FAIR,
  HONOR_GUARD,
  Location,
  MATERIAL_GUILDMASTERS,
  PEOPLES_HERO,
  PSIONIC_GUILDMASTERS,
  RELIC_GUILDMASTERS,
  ResourceSlot,
  SWORN_GUARDIANS,
  UNHANDLED,
  WEAPONS_GUILDMASTERS,
  advance,
  applyExternal,
  attachedCards,
  chapterAmbitionable,
  contentsOf,
  courtCard,
  isProtected,
  locationOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  securedCards,
  startGame,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, RuleModule, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COUNCIL_SLOT,
  GUILDMASTERS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  stealableGuilds,
  withCampaignState,
} from '../src/index.js'

import { readOn } from './read-on.js'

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
const types = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => types(r).includes('test/stop')
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const step = (state: GameState, action: Action): RuleResult => readOn(advance(state, action, registry), registry)
const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)
const held = (state: GameState, who: FactionId): readonly string[] => securedCards(state, who)
const deckEnd = (state: GameState, n = 1): readonly string[] => contentsOf(state.courtCards, CourtPile.deck()).slice(-n)

function chose(r: RuleResult, label: string): RuleResult {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return readOn(applyExternal(r, answer, registry), registry)
}

function to(state: GameState, pile: string, card: string): GameState {
  const known = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: known.at.has(card) ? move(known, card, pile) : place(known, [card], pile) }
}
const holding = (state: GameState, who: FactionId, ...cards: string[]): GameState =>
  cards.reduce((s, card) => to(s, CourtPile.secured(who), card), state)

/** Guild cards that add nothing to a secure and nothing to a declaration, of each suit. */
const MINING = 'bc02' // Material
const CONSTRUCTION = 'bc05' // Material
const GATEKEEPERS = 'bc08' // Fuel
const SHIPPING = 'bc09' // Fuel
const ARMS = 'bc11' // Weapon
const SPIES = 'bc16' // Psionic
const BROKER = 'bc23' // Relic
const MARINES = 'f06-07' // Loyal Marines, a Weapon card

/** Act III, with nobody holding a Court card or an agent out, and the row as given. */
function table(row: readonly string[] = [MINING, SHIPPING, ARMS, 'cc11'], players = 4): GameState {
  const seats = SEATS.slice(0, players)
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { courtCards } = r.state
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  row.forEach((_, i) => {
    for (const id of [...contentsOf(courtCards, CourtPile.slot(i + 1))]) courtCards = move(courtCards, id, CourtPile.deck())
  })
  let state: GameState = {
    ...r.state,
    courtCards,
    act: 3,
    chapter: 1,
    declared: [],
    ambitionable: chapterAmbitionable(1),
    lores: {},
    outraged: {},
    initiativeOrder: seats,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  row.forEach((card, i) => (state = to(state, CourtPile.slot(i + 1), card)))
  return withCampaignState(state, { objectives: {}, regents: [], firstRegent: undefined })
}

/** `n` of a player's agents on a slot of the Court. */
function agents(state: GameState, slot: number, who: FactionId, n: number): GameState {
  const ids = contentsOf(state.figures, Location.reserve(who)).filter((id) => parseFigureId(id).piece === 'Agent').slice(0, n)
  return { ...state, figures: ids.reduce((f, id) => move(f, id, Location.court(slot)), state.figures) }
}
const agentsOn = (state: GameState, slot: number): string[] =>
  contentsOf(state.figures, Location.court(slot)).map((id) => parseFigureId(id).color)
const captives = (state: GameState, who: FactionId): string[] =>
  contentsOf(state.figures, Location.captives(who)).map((id) => parseFigureId(id).color)
const inSupply = (state: GameState, who: FactionId): number =>
  contentsOf(state.figures, Location.reserve(who)).filter((id) => parseFigureId(id).piece === 'Agent').length

/** The Court Crises of one slot, on a symbol. */
function crisis(state: GameState, slot: number, symbol: 'Arrow' | 'Hex' | 'Crescent' = 'Arrow'): RuleResult {
  const lastEvent = { chapter: 1, round: 1, roller: 'red', outcome: 'crises', cluster: 1, symbol } as const
  return step(withCampaignState(state, { lastEvent }), { type: 'campaign/court-crises', slots: [slot], then: STOP })
}
const secure = (state: GameState, who: FactionId, slot: number): RuleResult =>
  step({ ...state, current: who }, { type: 'action/secure', faction: who, slot, then: STOP })

describe('the cards', () => {
  it('are two Vox cards and five Guild cards of three keys, one of each suit', () => {
    expect([GUILD_FAIR, GUILDS_WITHDRAW].map((id) => [courtCard(id).name, courtCard(id).kind])).toEqual([
      ['Guild Fair', 'vox'],
      ['Guilds Withdraw', 'vox'],
    ])
    expect(GUILDMASTERS.map(({ id, ambition }) => [courtCard(id).name, courtCard(id).suit, courtCard(id).keys, ambition])).toEqual([
      ['Material Guildmasters', 'Material', 3, 'Tycoon'],
      ['Fuel Guildmasters', 'Fuel', 3, 'Tycoon'],
      ['Weapons Guildmasters', 'Weapon', 3, 'Warlord'],
      ['Relic Guildmasters', 'Relic', 3, 'Keeper'],
      ['Psionic Guildmasters', 'Psionic', 3, 'Empath'],
    ])
    expect(GUILDMASTERS.every(({ id }) => !isProtected(id))).toBe(true)
  })
})

describe("Guild Fair's Crisis", () => {
  const FAIR = [MINING, SHIPPING, ARMS, GUILD_FAIR]

  it('has each player secure the Guild cards where they have the most agents, and is buried', () => {
    // Yellow leads on slot 1, red on slot 3, and slot 2 is tied.
    let state = agents(agents(table(FAIR), 1, 'yellow', 2), 1, 'blue', 1)
    state = agents(agents(agents(state, 2, 'red', 1), 2, 'blue', 1), 3, 'red', 1)
    const r = crisis(state, 4)
    expect(stopped(r)).toBe(true)
    expect([held(r.state, 'red'), held(r.state, 'yellow'), held(r.state, 'blue')]).toEqual([[ARMS], [MINING], []])
    // A secure as any other: the Rival's agent is a Captive, and the securer's own go home.
    expect(captives(r.state, 'yellow')).toEqual(['blue'])
    expect([inSupply(r.state, 'yellow'), agentsOn(r.state, 2)]).toEqual([inSupply(table(FAIR), 'yellow'), ['red', 'blue']])
    expect(at(r.state, SHIPPING)).toBe(CourtPile.slot(2))
    expect(at(r.state, GUILD_FAIR)).toBe(CourtPile.deck())
    expect(deckEnd(r.state)).toEqual([GUILD_FAIR])
    expect(said(state, r.state)).toContain('Guild Fair: players secure every Guild card they can')
    // The Court is full again, and nobody's agents are on what refilled it.
    for (const slot of [1, 2, 3, 4]) expect(contentsOf(r.state.courtCards, CourtPile.slot(slot))).toHaveLength(1)
  })

  it('goes in turn order, and takes only Guild cards', () => {
    let state: GameState = { ...table(['cc11', SHIPPING, ARMS, GUILD_FAIR]), initiativeOrder: ['blue', 'white', 'red', 'yellow'] }
    state = agents(agents(agents(state, 1, 'red', 2), 2, 'red', 1), 3, 'blue', 1)
    state = agents(state, COUNCIL_SLOT, 'red', 2)
    const r = crisis(state, 4)
    expect([held(r.state, 'red'), held(r.state, 'blue')]).toEqual([[SHIPPING], [ARMS]])
    expect(at(r.state, 'cc11')).toBe(CourtPile.slot(1))
    expect(agentsOn(r.state, COUNCIL_SLOT)).toEqual(['red', 'red'])
    const taken = said(state, r.state).filter((l) => l.includes('secured'))
    expect(taken.map((l) => l.split(' ')[0])).toEqual(['blue', 'red'])
  })

  it('takes the attached cards too', () => {
    const state = to(agents(table(FAIR), 2, 'white', 1), CourtPile.attached(2), BROKER)
    const r = crisis(state, 4)
    expect([...held(r.state, 'white')].sort()).toEqual([SHIPPING, BROKER].sort())
    expect(attachedCards(r.state, 2)).toEqual([])
  })

  it('with nothing to secure is only buried', () => {
    const state = agents(agents(table(FAIR), 1, 'red', 1), 1, 'blue', 1)
    const r = crisis(state, 4)
    expect(stopped(r)).toBe(true)
    expect(SEATS.map((f) => held(r.state, f))).toEqual([[], [], [], []])
    expect(said(state, r.state)).toContain('Guild Fair: nobody can secure a Guild card')
    expect(deckEnd(r.state)).toEqual([GUILD_FAIR])
  })
})

describe('Guild Fair secured', () => {
  it("sends the Rivals' agents on Guild cards home, and secures what is left", () => {
    let state = agents(table([GUILD_FAIR, MINING, SHIPPING, 'cc11']), 1, 'blue', 1)
    // Blue is behind on slot 2, has nothing on slot 3, and slot 4 is no Guild card.
    state = agents(agents(agents(state, 2, 'red', 3), 2, 'blue', 1), 3, 'yellow', 1)
    state = agents(agents(state, 4, 'yellow', 1), 4, 'blue', 2)
    const r = secure(state, 'blue', 1)
    expect(stopped(r)).toBe(true)
    expect(held(r.state, 'blue')).toEqual([MINING])
    expect([agentsOn(r.state, 3), agentsOn(r.state, 4)]).toEqual([[], ['yellow', 'blue', 'blue']])
    // Home, and not captured.
    expect(captives(r.state, 'blue')).toEqual([])
    expect(inSupply(r.state, 'red')).toBe(inSupply(table(), 'red'))
    expect(said(state, r.state)).toContain('Guild Fair: 4 Rival agent(s) on Guild cards went home')
    expect(at(r.state, GUILD_FAIR)).toBe(CourtPile.deck())
    for (const slot of [1, 2, 3, 4]) expect(contentsOf(r.state.courtCards, CourtPile.slot(slot))).toHaveLength(1)
  })

  it('is no more than buried with no agents on a Guild card', () => {
    const state = agents(table([GUILD_FAIR, MINING, SHIPPING, 'cc11']), 1, 'blue', 1)
    const r = secure(state, 'blue', 1)
    expect(stopped(r)).toBe(true)
    expect(held(r.state, 'blue')).toEqual([])
    expect(at(r.state, GUILD_FAIR)).toBe(CourtPile.deck())
  })
})

describe("Guilds Withdraw's Crisis", () => {
  const WITHDRAW = [GUILDS_WITHDRAW, MINING, SHIPPING, 'cc11']
  /** Red has two Guild cards, yellow one, blue only a protected one and white none. */
  const guilds = (): GameState => holding(holding(holding(table(WITHDRAW), 'red', ARMS, SPIES), 'yellow', BROKER), 'blue', DEALMAKERS)

  it.each(['Hex', 'Arrow'] as const)('on a %s has each player bury a Guild card, by choice where there is one', (symbol) => {
    const state = guilds()
    const r = crisis(state, 1, symbol)
    expect([asked(r), prompt(r)]).toEqual(['red', 'Guilds Withdraw: bury 1 of your Guild cards'])
    expect(labels(r)).toEqual(['Bury Arms Union', 'Bury Lattice Spies'])
    const done = chose(r, 'Bury Lattice Spies')
    expect(stopped(done)).toBe(true)
    expect(SEATS.map((f) => held(done.state, f))).toEqual([[ARMS], [], [DEALMAKERS], []])
    expect(deckEnd(done.state, 3)).toEqual([SPIES, BROKER, GUILDS_WITHDRAW])
    expect(said(state, done.state)).toEqual(
      expect.arrayContaining([
        'Guilds Withdraw: red buried Lattice Spies',
        'Guilds Withdraw: yellow buried Elder Broker',
        'Guilds Withdraw: blue has only protected Guild cards, and buries none',
        'Guilds Withdraw: white has no Guild card, and buries none',
      ]),
    )
  })

  it('on a Crescent buries only itself', () => {
    const state = guilds()
    const r = crisis(state, 1, 'Crescent')
    expect(stopped(r)).toBe(true)
    expect(SEATS.map((f) => held(r.state, f))).toEqual(SEATS.map((f) => held(state, f)))
    expect(deckEnd(r.state)).toEqual([GUILDS_WITHDRAW])
    expect(said(state, r.state)).toContain('Guilds Withdraw: a Crescent was rolled, so nobody buries a Guild card')
  })

  it('goes in turn order', () => {
    const state: GameState = { ...holding(guilds(), 'yellow', GATEKEEPERS), initiativeOrder: ['yellow', 'red', 'blue', 'white'] }
    const first = crisis(state, 1)
    expect(asked(first)).toBe('yellow')
    expect(asked(chose(first, 'Bury Gatekeepers'))).toBe('red')
  })
})

describe('Guilds Withdraw secured', () => {
  it('has each Rival bury a Guild card, and not the securer, and is buried', () => {
    let state = agents(table([GUILDS_WITHDRAW, MINING, SHIPPING, 'cc11']), 1, 'red', 1)
    state = holding(holding(holding(state, 'red', ARMS), 'yellow', BROKER, GATEKEEPERS), 'white', SPIES)
    const r = secure(state, 'red', 1)
    expect(asked(r)).toBe('yellow')
    const done = chose(r, 'Bury Elder Broker')
    expect(stopped(done)).toBe(true)
    expect(SEATS.map((f) => held(done.state, f))).toEqual([[ARMS], [GATEKEEPERS], [], []])
    expect(deckEnd(done.state)).toEqual([GUILDS_WITHDRAW])
  })
})

describe('the Guildmasters', () => {
  /** Red declares, by a card that lets them, and what follows. */
  const declare = (state: GameState, ambition: Ambition): RuleResult =>
    step(state, { type: 'vox/populist', faction: 'red', ambition, card: 'cc11', then: STOP })
  /** Every Rival has a Guild card or two of each suit between them. */
  const rich = (...mine: string[]): GameState =>
    holding(holding(holding(table(), 'red', ...mine), 'yellow', CONSTRUCTION, GATEKEEPERS), 'blue', MARINES, SPIES, BROKER)

  it.each([
    [MATERIAL_GUILDMASTERS, 'Tycoon', 'Material', 'Steal Construction Union from yellow'],
    [FUEL_GUILDMASTERS, 'Tycoon', 'Fuel', 'Steal Gatekeepers from yellow'],
    [WEAPONS_GUILDMASTERS, 'Warlord', 'Weapon', 'Steal Loyal Marines from blue'],
    [RELIC_GUILDMASTERS, 'Keeper', 'Relic', 'Steal Elder Broker from blue'],
    [PSIONIC_GUILDMASTERS, 'Empath', 'Psionic', 'Steal Lattice Spies from blue'],
  ] as const)('%s steals a card of its suit on its ambition', (card, ambition, suit, label) => {
    const state = rich(card)
    const r = declare(state, ambition)
    expect(asked(r)).toBe('red')
    expect(prompt(r)).toBe(`${courtCard(card).name}: you may steal a ${suit} Guild card`)
    expect(labels(r)).toEqual([label, 'Steal nothing'])
    const taken = chose(r, label)
    expect(stopped(taken)).toBe(true)
    expect(held(taken.state, 'red')).toHaveLength(2)
    expect(said(state, taken.state)).toContain(`red stole ${label.slice('Steal '.length)} (${courtCard(card).name})`)
    const kept = chose(r, 'Steal nothing')
    expect(stopped(kept)).toBe(true)
    expect(held(kept.state, 'red')).toEqual([card])
    // On another ambition it does nothing.
    expect(stopped(declare(state, 'Tyrant'))).toBe(true)
  })

  it('asks once for each held on Tycoon, Material first, and one may take the other from a Rival', () => {
    const both = declare(rich(MATERIAL_GUILDMASTERS, FUEL_GUILDMASTERS), 'Tycoon')
    expect(prompt(both)).toContain('Material Guildmasters')
    const second = chose(both, 'Steal nothing')
    expect(prompt(second)).toContain('Fuel Guildmasters')
    expect(stopped(chose(second, 'Steal Gatekeepers from yellow'))).toBe(true)

    const rival = declare(holding(table(), 'red', RELIC_GUILDMASTERS), 'Keeper')
    expect(stopped(rival)).toBe(true)
    const theirs = holding(holding(table(), 'red', MATERIAL_GUILDMASTERS), 'blue', FUEL_GUILDMASTERS)
    expect(stopped(declare(theirs, 'Tycoon'))).toBe(true)
  })

  it("is its holder's only, on their own declaration", () => {
    expect(stopped(declare(holding(rich(), 'yellow', MATERIAL_GUILDMASTERS), 'Tycoon'))).toBe(true)
  })

  it('steals no protected card, none that is kept, and Sworn Guardians before any other', () => {
    const stealable = (state: GameState, suit: 'Relic' | 'Material' | 'Weapon'): string[] =>
      stealableGuilds(state, 'red', suit).map((s) => s.card)
    const guarded = holding(rich(RELIC_GUILDMASTERS), 'blue', SWORN_GUARDIANS)
    expect(stealable(guarded, 'Relic')).toEqual([SWORN_GUARDIANS])
    // Of another suit, it shields the rest.
    expect(stealable(guarded, 'Weapon')).toEqual([])
    const r = chose(declare(guarded, 'Keeper'), 'Steal Sworn Guardians from blue')
    expect(held(r.state, 'red')).toEqual([RELIC_GUILDMASTERS])
    expect(deckEnd(r.state, 2)).toContain(SWORN_GUARDIANS)
    expect(r.state.log).toContain('red stole Sworn Guardians from blue (Relic Guildmasters), and it was buried')

    // Honor Guard keeps its holder's Weapon cards while they have a Weapon.
    const honored = holding(rich(), 'blue', HONOR_GUARD)
    expect(stealable(honored, 'Weapon')).toContain(MARINES)
    const weapon = contentsOf(honored.resources, ResourceSlot.supply('Weapon'))[0]!
    const armed = { ...honored, resources: move(honored.resources, weapon, ResourceSlot.citySlot('blue', 0)) }
    expect(stealable(armed, 'Weapon')).toEqual([])
    // Dealmakers, a protected fate card.
    const dealt = holding(table(), 'yellow', DEALMAKERS)
    expect(isProtected(DEALMAKERS)).toBe(true)
    expect(stealableGuilds(dealt, 'red', courtCard(DEALMAKERS).suit!)).toEqual([])
  })

  it("comes before People's Hero, which counts the card it stole", () => {
    const state: GameState = { ...rich(WEAPONS_GUILDMASTERS), lores: { red: [PEOPLES_HERO] }, outraged: { red: ['Weapon'] } }
    const r = declare(state, 'Warlord')
    expect(prompt(r)).toContain('Weapons Guildmasters')
    expect(types(chose(r, 'Steal Loyal Marines from blue'))).toContain('campaign/hero-clear')
  })

  it("answers a declaration with no marker, and not one made in the ambition's place", () => {
    const state = rich(MATERIAL_GUILDMASTERS)
    const after = (s: GameState): string | undefined => s.hooks.afterDeclare?.(s, 'red', STOP)?.type
    const marker = { high: 5, low: 3 }
    expect(after({ ...state, declared: [{ ambition: 'Tycoon', marker, round: 1 }] })).toBe('campaign/guildmasters')
    expect(after({ ...state, declared: [{ ambition: 'Edenguard', marker, round: 1 }] })).toBeUndefined()
    const secret = withCampaignState(state, {
      conspiracies: { ...campaignState(state).conspiracies!, placing: { ambition: 'Tycoon', resume: undefined } },
    })
    expect(after(secret)).toBe('campaign/guildmasters')
  })

  it('refuses a steal that is not open', () => {
    const state = rich(MATERIAL_GUILDMASTERS)
    const steal = { type: 'campaign/guildmasters-steal', faction: 'red', card: MATERIAL_GUILDMASTERS, from: 'blue', then: STOP }
    expect(() => step(state, { ...steal, stolen: MARINES })).toThrow('red may not steal')
    expect(() => step(rich(), { ...steal, from: 'yellow', stolen: CONSTRUCTION })).toThrow('does not hold')
  })
})
