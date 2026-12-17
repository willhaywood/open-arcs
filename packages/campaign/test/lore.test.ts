/**
 * Lore in the campaign Court (campaign rulebook p5, setup J), and the fourteen base lore cards
 * held under the Imperial laws.
 *
 * A campaign deals lore into the Court deck instead of drafting it, so two things are checked
 * here: that a lore card in the Court is taken like any other card and is then the taker's lore;
 * and that the lore cards' own rules still read correctly beside Imperial ships. Every lore card
 * that counts ships says *Loyal* ships, and an Imperial ship a regent commands is not Loyal, so
 * the cards count the holder's own ships and nothing else.
 */

import {
  CourtPile,
  LORE,
  Location,
  advance,
  applyExternal,
  connected,
  contentsOf,
  courtCard,
  courtSlots,
  hasLore,
  heldTokens,
  martyrPairs,
  move,
  parseFigureId,
  parseResourceToken,
  replayGame,
  riflesSources,
  rules,
  slotsOf,
  startGame,
  supplyOf,
  system,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { COUNCIL_SLOT, campaignOptions, campaignRegistry, campaignState, fatesForSeats, isRegent, withCampaignState } from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn, rolled } from './read-on.js'
import { atActTwo } from './act-one.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/**
 * The fates at these tables: none with lore of its own (the Steward's Imperial Authority, the
 * Caretaker's Golem cards), and none that takes the First Regent tile, so red holds it.
 */
const TABLE = { red: 'founder', yellow: 'magnate', blue: 'advocate', white: 'partisan' } as const

const THEN: Action = { type: 'turn/lead-main', faction: 'red' }
const BASE_LORE = LORE.filter((c) => c.set === 'base').map((c) => c.id)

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
const isLore = (id: string | undefined): boolean => id !== undefined && courtCard(id).kind === 'lore'
const rowOf = (state: GameState): (string | undefined)[] =>
  courtSlots(state.factions.length).map((n) => contentsOf(state.courtCards, CourtPile.slot(n))[0])
const deckOf = (state: GameState): readonly string[] => contentsOf(state.courtCards, CourtPile.deck())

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

const agentsLeft = (state: GameState, f: FactionId): number =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent').length

const withLore = (state: GameState, faction: FactionId, ...ids: string[]): GameState => ({
  ...state,
  lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), ...ids] },
})

/** A four-player game after setup with a lore card from its deck in the row's first slot. */
function loreInRow(seed = 5): { state: GameState; card: string } {
  const state = afterSetup(seed).state
  const card = deckOf(state).find(isLore)!
  return { state: withRow(state, [card, 'bc02', 'bc05', 'bc08']), card }
}

describe('setup: lore in the Court deck', () => {
  it('one lore card a player is shuffled into the deck, after the row is dealt', () => {
    for (const players of [2, 3, 4]) {
      const { state } = afterSetup(7, players)
      const inDeck = deckOf(state).filter(isLore)
      expect(inDeck).toHaveLength(players)
      expect(new Set(inDeck).size).toBe(players)
      // The row was dealt first, so no lore starts in it.
      expect(rowOf(state).filter(isLore)).toEqual([])
      expect(state.lores).toEqual({})
      expect(state.log).toContain(`${players} lore cards were shuffled into the Court deck`)
    }
  })

  it('they come from the base game\'s fourteen, and which they are is not announced', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 30; seed++) {
      const { state } = afterSetup(seed)
      for (const id of deckOf(state).filter(isLore)) {
        expect(BASE_LORE).toContain(id)
        seen.add(id)
        expect(state.log.join('\n')).not.toContain(courtCard(id).name)
      }
    }
    expect(BASE_LORE).toHaveLength(14)
    // Thirty games of four cards reach all, or all but one or two, of the fourteen.
    expect(seen.size).toBeGreaterThan(11)
  })

  it('they are shuffled in, not stacked on the bottom', () => {
    const tops = new Set<number>()
    for (let seed = 1; seed <= 30; seed++) {
      const deck = deckOf(afterSetup(seed).state)
      tops.add(deck.findIndex(isLore))
    }
    expect(tops.size).toBeGreaterThan(4)
  })
})

describe('the setup option: expansion lore', () => {
  const withExpansion = (players: number, seed: number) =>
    campaignOptions({ factions: SEATS.slice(0, players), seed, expansionLore: true, fates: fatesForSeats(SEATS.slice(0, players), TABLE) })

  function dealt(o: ReturnType<typeof withExpansion>): GameState {
    let r = startGame(o, registry)
    while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
      r = applyExternal(r, r.continue.actions[0]!, registry)
    }
    return r.state
  }

  it('is carried in the game\'s options, and a game set up without it has no trace of it', () => {
    expect(withExpansion(4, 7).ext).toEqual({ campaign: { expansionLore: true, fates: TABLE } })
    expect(options(4, 7).ext).toEqual({ campaign: { fates: TABLE } })
    expect(campaignOptions({ factions: [...SEATS], seed: 7, expansionLore: false, fates: fatesForSeats([...SEATS], TABLE) })).toEqual(options(4, 7))
    expect(campaignState(dealt(withExpansion(4, 7))).expansionLore).toBe(true)
    expect(campaignState(afterSetup(7).state).expansionLore).toBe(false)
    // Before setup runs the option is all that `ext` holds; every other field reads as it starts.
    expect(campaignState({ ext: { campaign: { expansionLore: true } } })).toStrictEqual({
      ...campaignState({ ext: {} }),
      expansionLore: true,
    })
  })

  it('draws the Court deck\'s lore from all twenty-eight official cards, never the fan-made two', () => {
    const official = LORE.filter((c) => c.set !== 'unofficial').map((c) => c.id)
    expect(official).toHaveLength(28)
    const seen = new Set<string>()
    for (let seed = 1; seed <= 30; seed++) {
      const state = dealt(withExpansion(4, seed))
      const inDeck = deckOf(state).filter(isLore)
      expect(inDeck).toHaveLength(4)
      for (const id of inDeck) {
        expect(official).toContain(id)
        seen.add(id)
      }
    }
    // Expansion cards do turn up, and so do base ones.
    expect([...seen].some((id) => !BASE_LORE.includes(id))).toBe(true)
    expect([...seen].some((id) => BASE_LORE.includes(id))).toBe(true)
    expect(seen.size).toBeGreaterThan(20)
  })

  it('everything else about setup is the same game: the map, the row and the Policy', () => {
    const plain = afterSetup(7).state
    const expanded = dealt(withExpansion(4, 7))
    expect(rowOf(expanded)).toEqual(rowOf(plain))
    // Every piece stands where it stands in the game without the option.
    expect([...expanded.figures.at]).toEqual([...plain.figures.at])
    expect(campaignState(expanded).policy).toBe(campaignState(plain).policy)
    // Nothing else the campaign holds differs.
    expect({ ...campaignState(expanded), expansionLore: false }).toStrictEqual(campaignState(plain))
  })

  it('survives a save: the loaded game deals the same deck', () => {
    const o = withExpansion(3, 11)
    const played = startGame(o, registry)
    const again = replayGame(JSON.parse(JSON.stringify(o)) as typeof o, played.state.journal, registry)
    expect(campaignState(again.state).expansionLore).toBe(true)
    expect(deckOf(again.state)).toEqual(deckOf(played.state))
  })
})

describe('a lore card in the Court', () => {
  it('is influenced and secured like any card, and is then the securer\'s lore', () => {
    const { state: base, card } = loreInRow()
    const name = courtCard(card).name
    const influenced = advance(base, { type: 'action/influence', faction: 'red', slot: 1, then: THEN }, registry)
    expect(influenced.state.log.at(-1)).toBe(`red influenced ${name}`)

    let state = agentsTo(agentsTo(base, 'red', 1, 2), 'yellow', 1, 1)
    const top = deckOf(state)[0]
    const red = agentsLeft(state, 'red')
    const out = advance(state, { type: 'action/secure', faction: 'red', slot: 1, then: THEN }, registry)
    state = out.state

    expect(state.lores['red']).toEqual([card])
    expect(hasLore(state, 'red', card)).toBe(true)
    expect(hasLore(state, 'yellow', card)).toBe(false)
    // The card has left the Court for good, and its slot is filled from the deck.
    expect(state.courtCards.at.get(card)).toBe('court:lore')
    expect(rowOf(state)[0]).toBe(top)
    // The agents go as on any secured card.
    expect(contentsOf(state.figures, Location.court(1))).toEqual([])
    expect(agentsLeft(state, 'red')).toBe(red + 2)
    expect(contentsOf(state.figures, Location.captives('red')).map((id) => parseFigureId(id).color)).toEqual(['yellow'])
    expect(state.log).toContain(`red secured ${name}`)
    expect(state.log).toContain('red captured 1 agent(s)')
    expect(state.log).toContain(`red now holds the lore ${name}`)
    // And the turn goes on.
    expect(asked(out).some((a) => a.type === 'turn/lead')).toBe(true)
  })

  it('may be ransacked, and the agents on it are then trophies', () => {
    const { state: base, card } = loreInRow()
    const state = agentsTo(base, 'yellow', 1, 2)
    const out = advance(state, { type: 'action/ransack', faction: 'blue', slot: 1, then: THEN }, registry).state
    expect(out.lores['blue']).toEqual([card])
    expect(contentsOf(out.figures, Location.trophies('blue')).map((id) => parseFigureId(id).color)).toEqual(['yellow', 'yellow'])
    expect(contentsOf(out.figures, Location.captives('blue'))).toEqual([])
    expect(out.log).toContain(`blue ransacked ${courtCard(card).name}`)
  })

  it('puts the card\'s rule in force: Ancient Holdings gives its holder a slot', () => {
    // A seed whose deck holds Ancient Holdings.
    let found: { state: GameState } | undefined
    for (let seed = 1; seed <= 40 && found === undefined; seed++) {
      const state = afterSetup(seed).state
      if (deckOf(state).includes('lore13')) found = { state: withRow(state, ['lore13', 'bc02', 'bc05', 'bc08']) }
    }
    const state = agentsTo(found!.state, 'red', 1, 1)
    const before = slotsOf(state, 'red').length
    const out = advance(state, { type: 'action/secure', faction: 'red', slot: 1, then: THEN }, registry).state
    expect(slotsOf(out, 'red')).toHaveLength(before + 1)
    expect(slotsOf(out, 'yellow')).toHaveLength(slotsOf(state, 'yellow').length)
  })

  it('has no Crisis, and Guild Envoys do not take it with them', () => {
    const { state, card } = loreInRow()
    const crises = readOn(
      advance(rolled(state), { type: 'campaign/court-crises', slots: courtSlots(4), then: THEN }, registry),
      registry,
    ).state
    expect(rowOf(crises)).toEqual(rowOf(state))

    // Two players: the Guild card with no agent on it is buried, and the lore card beside it stays.
    const two = afterSetup(5, 2).state
    const lore = deckOf(two).find(isLore)!
    const row = withRow(two, [lore, 'bc02', 'cc11'])
    const out = advance(row, { type: 'campaign/edicts', then: THEN }, registry).state
    expect(rowOf(out)[0]).toBe(lore)
    expect(rowOf(out)[1]).not.toBe('bc02')
    expect(rowOf(out)[2]).toBe('cc11')
  })

  it('is not a Guild card: Diplomatic Fiasco does not count it', () => {
    let state = withRow(afterSetup(5).state, ['cc13', 'bc02', 'bc05', 'bc08'])
    // Yellow holds two Guild cards, its fate's Merchant League and one more, and two lore cards,
    // with two agents in supply: nothing to discard.
    state = withLore(state, 'yellow', 'lore01', 'lore02')
    state = { ...state, courtCards: move(state.courtCards, 'bc09', CourtPile.secured('yellow')) }
    let figures = state.figures
    const agents = contentsOf(figures, Location.reserve('yellow')).filter((id) => parseFigureId(id).piece === 'Agent')
    for (const id of agents.slice(2)) figures = move(figures, id, Location.captives('red'))
    state = { ...state, figures }

    const out = readOn(
      advance(rolled(state), { type: 'campaign/court-crises', slots: courtSlots(4), then: THEN }, registry),
      registry,
    )
    expect(out.state.log.some((l) => l.includes('yellow discarded'))).toBe(false)
    expect(out.state.lores['yellow']).toEqual(['lore01', 'lore02'])
  })
})

// --- the lore cards under the laws -----------------------------------------------------------

/** `n` of a color's pieces of a kind from its reserve into `s`; the last `damaged` of them damaged. */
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

/**
 * One planet, emptied, on red's turn, with yellow an outlaw so that red may battle it beside the
 * Empire. The caller brings the fleets.
 */
function battlefield(): { state: GameState; s: SystemId } {
  const base = afterSetup(5).state
  const s = base.board.systems.find((id) => !system(id).isGate)!
  const state = withCampaignState(
    { ...cleared(base, s), current: 'red', initiativeOrder: [...SEATS] },
    { regents: ['red', 'blue', 'white'] },
  )
  return { state, s }
}

const shipsAt = (state: GameState, color: string, s: SystemId): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  })
const damagedAt = (state: GameState, color: string, s: SystemId): number =>
  shipsAt(state, color, s).filter((id) => state.damaged.includes(id)).length

const roll = (state: GameState, s: SystemId, faction: FactionId, enemy: string, pool: { s: number; a: number }): RuleResult =>
  advance(
    state,
    { type: 'battle/roll', faction, system: s, enemy, skirmish: pool.s, assault: pool.a, raid: 0, then: THEN },
    registry,
  )

describe('the base lore cards beside Imperial ships', () => {
  it('Seeker Torpedoes rerolls one assault die for each fresh Loyal ship, not for each ship in the fleet', () => {
    let { state, s } = battlefield()
    state = withLore(state, 'red', 'lore14')
    // One ship of red's own and three Imperial ships beside it: a fleet of four.
    state = bring(bring(bring(state, 'red', s, 'Ship', 1), 'empire', s, 'Ship', 3), 'yellow', s, 'Ship', 2)

    const out = roll(state, s, 'red', 'yellow', { s: 0, a: 3 })
    const sizes = asked(out)
      .filter((a) => a.type === 'battle/reroll')
      .map((a) => (a['indices'] as number[]).length)
    // Three assault dice were rolled with the Imperial ships' help, and one may be rerolled.
    expect(sizes.length).toBeGreaterThan(0)
    expect(Math.max(...sizes)).toBe(1)
  })

  it('Signal Breaker asks that the holder\'s own ships be fresh; an Imperial ship\'s damage does not matter', () => {
    let { state, s } = battlefield()
    state = withLore(state, 'red', 'lore06')
    state = bring(bring(bring(state, 'red', s, 'Ship', 2), 'empire', s, 'Ship', 2, 1), 'yellow', s, 'Ship', 2)
    expect(roll(state, s, 'red', 'yellow', { s: 2, a: 1 }).state.log.at(-1)).toContain('Signal Breaker')

    // One of red's own ships damaged instead, and the Imperial ships whole: the card is silent.
    let hurt = battlefield().state
    hurt = withLore(hurt, 'red', 'lore06')
    hurt = bring(bring(bring(hurt, 'red', s, 'Ship', 2, 1), 'empire', s, 'Ship', 2), 'yellow', s, 'Ship', 2)
    expect(roll(hurt, s, 'red', 'yellow', { s: 2, a: 1 }).state.log.at(-1)).not.toContain('Signal Breaker')
  })

  /** Run a battle red started to its end, assigning whatever is offered first. */
  function through(state: GameState, s: SystemId): GameState {
    let step = roll(state, s, 'red', 'yellow', { s: 1, a: 0 })
    for (let i = 0; i < 40; i++) {
      const offered = asked(step)
      if (offered.length === 0 || offered.some((a) => a.type === 'turn/lead')) break
      const finish = offered.find((a) => a.type === 'battle/finish')
      step = advance(step.state, finish ?? offered[0]!, registry)
    }
    return step.state
  }

  it('Repair Drones repairs a Loyal ship that attacked, never an Imperial one', () => {
    let { state, s } = battlefield()
    state = withLore(state, 'red', 'lore07')
    // Red's one ship is fresh; the Imperial ship beside it is damaged. There is nothing to repair.
    state = bring(bring(bring(state, 'red', s, 'Ship', 1), 'empire', s, 'Ship', 1, 1), 'yellow', s, 'Ship', 1)
    const after = through(state, s)
    expect(after.log.join('\n')).not.toContain('Repair Drones')
    expect(damagedAt(after, 'empire', s)).toBe(damagedAt(state, 'empire', s))

    // With a damaged ship of red's own as well, that one is repaired and the Imperial ship is not.
    let both = battlefield().state
    both = withLore(both, 'red', 'lore07')
    both = bring(bring(bring(both, 'red', s, 'Ship', 3, 1), 'empire', s, 'Ship', 1, 1), 'yellow', s, 'Ship', 1)
    const mended = through(both, s)
    expect(mended.log.join('\n')).toContain('red repaired a ship (Repair Drones)')
    expect(damagedAt(mended, 'empire', s)).toBeGreaterThanOrEqual(1)
  })

  it('Railgun Arrays needs a fresh Loyal ship defending; fresh Imperial ships do not arm it', () => {
    // Yellow, the outlaw, attacks red, who holds the card and defends with Imperial ships.
    const target = (state: GameState, s: SystemId): GameState =>
      advance(
        { ...state, current: 'yellow' },
        { type: 'battle/target', faction: 'yellow', system: s, enemy: 'red', then: THEN },
        registry,
      ).state

    let { state, s } = battlefield()
    state = withLore(state, 'red', 'lore12')
    state = bring(bring(bring(state, 'red', s, 'Ship', 1), 'empire', s, 'Ship', 2), 'yellow', s, 'Ship', 3)
    expect(target(state, s).log.join('\n')).toContain('red opens with Railgun Arrays')

    // Red's only ship damaged, with two fresh Imperial ships beside it: no volley.
    let unarmed = battlefield().state
    unarmed = withLore(unarmed, 'red', 'lore12')
    unarmed = bring(bring(bring(unarmed, 'red', s, 'Ship', 1, 1), 'empire', s, 'Ship', 2), 'yellow', s, 'Ship', 3)
    expect(target(unarmed, s).log.join('\n')).not.toContain('Railgun Arrays')
  })

  it('Galactic Rifles keeps the truce: no shot at the Empire or at a regent beside it, and an outlaw is fair', () => {
    const base = afterSetup(5).state
    // Two neighboring planets, both emptied. Red's ships in one; the target in the other.
    const here = base.board.systems.find((id) => !system(id).isGate)!
    const there = connected(base.board, here).find((id) => id !== here)
    if (there === undefined) throw new Error('no neighbor')
    let state = withLore({ ...cleared(cleared(base, here), there), current: 'red' }, 'red', 'lore02')
    state = bring(state, 'red', here, 'Ship', 2)

    // Only Imperial ships next door: a regent has nothing to shoot at.
    const empire = bring(state, 'empire', there, 'Ship', 2)
    expect(riflesSources(empire, 'red')).not.toContain(here)

    // A rival regent beside Imperial ships: still nothing.
    const sheltered = bring(empire, 'blue', there, 'Ship', 1)
    expect(riflesSources(sheltered, 'red')).not.toContain(here)

    // The same rival, expelled: now a target.
    const outlawed = withCampaignState(sheltered, { regents: ['red', 'yellow', 'white'] })
    expect(riflesSources(outlawed, 'red')).toContain(here)

    // And a rival regent with no Imperial ship beside it is a target as in the base game.
    const alone = bring(state, 'blue', there, 'Ship', 1)
    expect(riflesSources(alone, 'red')).toContain(here)
  })

  it('Tool Priests builds at a Free city in a system its holder controls', () => {
    const base = afterSetup(5).state
    const s = base.board.systems.find((id) =>
      contentsOf(base.figures, Location.system(id)).some((f) => parseFigureId(f).color === 'free' && parseFigureId(f).piece === 'City'),
    )!
    let state = withLore({ ...base, current: 'red' }, 'red', 'lore01')
    state = bring(state, 'red', s, 'Ship', 2)
    expect(rules(state, 'red', s)).toBe(true)

    const menu = advance(state, { type: 'action/take', faction: 'red', action: 'Build', then: THEN }, registry)
    expect(labels(menu)).toContain(`Summon Ship in ${s} (Tool Priests)`)
    // Without control of the system, the Free city is nobody's to build at.
    const elsewhere = advance(withLore({ ...base, current: 'red' }, 'red', 'lore01'), { type: 'action/take', faction: 'red', action: 'Build', then: THEN }, registry)
    expect(labels(elsewhere)).not.toContain(`Summon Ship in ${s} (Tool Priests)`)
  })

  it('Ancient Holdings is a slot like the others: an outlaw at the Council can fill it from the Trust', () => {
    let state = withCampaignState(afterSetup(5).state, { regents: ['red', 'blue', 'white'] })
    state = withLore(state, 'yellow', 'lore13')
    // Yellow's city slots are full, and its Ancient Holdings is empty. One Relic is in the Trust.
    let resources = state.resources
    for (const id of heldTokens(resources, slotsOf(state, 'yellow'))) {
      resources = move(resources, id, `supply:${parseResourceToken(id).resource}`)
    }
    const fill = ['Material', 'Fuel', 'Weapon', 'Psionic', 'Material', 'Fuel'] as const
    slotsOf(state, 'yellow')
      .filter((slot) => slot.startsWith('cityslot:'))
      .forEach((slot, i) => {
        resources = move(resources, supplyOf(resources, fill[i]!).at(-1)!, slot)
      })
    resources = move(resources, supplyOf(resources, 'Relic').at(-1)!, 'trust')
    state = { ...state, resources }

    const asks = advance(state, { type: 'campaign/council-steal', faction: 'yellow', then: THEN }, registry)
    expect(labels(asks)).toEqual(['Steal Relic from the Imperial Trust', 'Take no more'])
    const took = advance(asks.state, asked(asks)[0]!, registry).state
    expect(contentsOf(took.resources, 'cardslot:yellow:lore13').map((id) => parseResourceToken(id).resource)).toEqual(['Relic'])
  })
})

describe('two expansion lore cards under the laws', () => {
  it('Survival Overrides keeps the truce: no Imperial ship, and no regent\'s ship beside one, is its victim', () => {
    let { state, s } = battlefield()
    // Red, a regent, holds the card and has a fresh ship here. Yellow is the outlaw.
    state = withLore(state, 'red', 'lore18')
    state = bring(bring(bring(bring(state, 'red', s, 'Ship', 1), 'empire', s, 'Ship', 1), 'blue', s, 'Ship', 1), 'yellow', s, 'Ship', 1)
    const victims = (st: GameState, who: FactionId): string[] =>
      martyrPairs(st, who)
        .filter((p) => p.system === s)
        .flatMap((p) => p.victims)
        .map((id) => parseFigureId(id).color)
        .sort()

    // The Imperial ship and the rival regent sheltering beside it are safe. The outlaw is not.
    expect([...new Set(victims(state, 'red'))]).toEqual(['yellow'])

    // The outlaw is bound by no truce: any ship here that is not its own may be its victim.
    const outlaw = withLore(state, 'yellow', 'lore18')
    expect([...new Set(victims(outlaw, 'yellow'))]).toEqual(['blue', 'empire', 'red'])

    // With no Imperial ship in the system, a rival regent is a victim as in the base game.
    let open = battlefield().state
    open = withLore(open, 'red', 'lore18')
    open = bring(bring(open, 'red', s, 'Ship', 1), 'blue', s, 'Ship', 1)
    expect([...new Set(victims(open, 'red'))]).toEqual(['blue'])
  })

  /** The cities `faction` is offered to tax, by owner and system. */
  function taxable(state: GameState, faction: FactionId): string[] {
    const menu = advance(state, { type: 'action/take', faction, action: 'Tax', then: THEN }, registry)
    return asked(menu)
      .filter((a) => a.type === 'action/tax-city')
      .map((a) => `${parseFigureId(String(a['city'])).color}@${String(a['system'])}`)
  }

  it('Empath\'s Bond taxes a Free city anywhere while Empath is declared, and does not lift the truce', () => {
    const base = afterSetup(5).state
    const freeAt = base.board.systems.find((id) =>
      contentsOf(base.figures, Location.system(id)).some((f) => parseFigureId(f).color === 'free' && parseFigureId(f).piece === 'City'),
    )!
    const declared = { ...base, current: 'red' as FactionId, declared: [{ ambition: 'Empath' as const, marker: base.ambitionable[0]!, round: 1 }] }

    // Red does not control the Free city's system. Without the card it cannot tax there.
    expect(rules(declared, 'red', freeAt)).toBe(false)
    expect(taxable(declared, 'red')).not.toContain(`free@${freeAt}`)

    const bonded = withLore(declared, 'red', 'lore20')
    expect(taxable(bonded, 'red')).toContain(`free@${freeAt}`)
    // The card works only while Empath is declared.
    expect(taxable({ ...bonded, declared: [] }, 'red')).not.toContain(`free@${freeAt}`)

    // A rival regent's city beside Imperial ships is still under the truce.
    const sheltered = taxable(bonded, 'red').filter((entry) => {
      const [owner, sys] = entry.split('@') as [string, SystemId]
      return owner !== 'red' && owner !== 'free' && contentsOf(bonded.figures, Location.system(sys)).some((f) => parseFigureId(f).color === 'empire')
    })
    expect(sheltered).toEqual([])
  })
})

// --- whole games -----------------------------------------------------------------------------

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games with lore in the Court', () => {
  it('lore is taken from the Court and used, the cards add up, and every save replays', () => {
    let taken = 0
    const held = new Set<string>()
    let loreActions = 0

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 16; seed++) {
        const o = options(players, seed)
        let r = afterSetup(seed, players)
        const factions = r.state.factions
        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          const slotCard = (a: Action): string | undefined =>
            contentsOf(r.state.courtCards, CourtPile.slot(a['slot'] as number))[0]
          // Lean on the lore: secure it when it can be had, crowd it, and use what it offers.
          const chosen =
            ask.actions.find((a) => a.type === 'action/secure' && a['slot'] !== COUNCIL_SLOT && isLore(slotCard(a))) ??
            ((seed + i) % 2 === 0
              ? ask.actions.find((a) => a.type === 'action/influence' && a['slot'] !== COUNCIL_SLOT && isLore(slotCard(a)))
              : undefined) ??
            ((seed + i) % 3 === 0 ? ask.actions.find((a) => /lore|Tool Priests|Rifles/i.test(`${a.type} ${String(a['label'])}`)) : undefined) ??
            pool[(seed * 7 + i * 13) % pool.length]!
          if (/lore/i.test(chosen.type) || /Tool Priests|Galactic Rifles/.test(String(chosen['label']))) loreActions += 1
          r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's

          const { state } = r
          const piles = [
            CourtPile.deck(),
            CourtPile.discard(),
            ...courtSlots(players).map((n) => CourtPile.slot(n)),
            ...factions.map((f) => CourtPile.secured(f)),
          ]
          const inCourt = piles.flatMap((p) => [...contentsOf(state.courtCards, p)]).filter(isLore)
          const holders = factions.flatMap((f) => [...(state.lores[f] ?? [])])
          // One lore card a player, each in the Court or held by exactly one player.
          expect(inCourt.length + holders.length).toBe(players)
          expect(new Set([...inCourt, ...holders]).size).toBe(players)
          // A lore card is never in a secured pile or the discard: it is not a Guild or Vox card.
          for (const f of factions) expect(contentsOf(state.courtCards, CourtPile.secured(f)).filter(isLore)).toEqual([])
          expect(contentsOf(state.courtCards, CourtPile.discard()).filter(isLore)).toEqual([])
        }

        for (const f of factions) for (const id of r.state.lores[f] ?? []) held.add(id)
        taken += r.state.log.filter((l) => l.includes('now holds the lore')).length
        const again = replayGame(o, r.state.journal, registry)
        expect(again.state.log).toEqual(r.state.log)
        expect(again.state.lores).toEqual(r.state.lores)
        // The regents are still who the game says, and the First Regent is one of them.
        const { regents, firstRegent } = campaignState(r.state)
        if (firstRegent !== undefined) expect(regents).toContain(firstRegent)
      }
    }

    // Lore turns up only as the Court's other cards are taken, so a game sees little of it:
    // ten cards taken over these 48 games, and their rules used sixteen times.
    expect(taken).toBeGreaterThan(5)
    expect(held.size).toBeGreaterThan(3)
    expect(loreActions).toBeGreaterThan(5)
  })
})

describe('whole games with the expansion lore in play', () => {
  it('every expansion card is held from the first turn, and the truce outlasts Survival Overrides and Empath\'s Bond', () => {
    const expansion = LORE.filter((c) => c.set === 'expansion')
    const theirs = new RegExp(`${expansion.map((c) => c.name.replace(/'/g, '.')).join('|')}|Annex|Guide|Martyr`, 'i')
    const used = new Set<string>()
    let martyrs = 0
    let taxes = 0

    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 8; seed++) {
        let r = afterSetup(seed, players)
        const factions = r.state.factions
        // The fourteen dealt round the table, so each is some player's from the first turn.
        const lores: Record<string, string[]> = {}
        expansion.forEach((c, n) => (lores[factions[(n + seed) % factions.length]!] ??= []).push(c.id))
        r = { ...r, state: { ...r.state, lores: { ...r.state.lores, ...lores } } }

        for (let i = 0; i < 6000 && r.continue.kind === 'ask'; i++) {
          const ask = r.continue
          if (ask.actions.length === 0) break // the base game's Farseers dead end
          const { state } = r
          const sheltered = (faction: FactionId, color: ColorId, s: SystemId): boolean =>
            color !== faction &&
            factions.includes(color as FactionId) &&
            isRegent(state, color as FactionId) &&
            contentsOf(state.figures, Location.system(s)).some((f) => parseFigureId(f).color === 'empire')

          // What a regent is offered never breaks the truce, whatever lore it holds.
          for (const a of ask.actions) {
            const faction = a['faction'] as FactionId
            if (a.type === 'action/martyr' && isRegent(state, faction)) {
              const victim = parseFigureId(String(a['victim'])).color
              expect(victim).not.toBe('empire')
              expect(sheltered(faction, victim, a['system'] as SystemId)).toBe(false)
              martyrs += 1
            }
            if (a.type === 'action/tax-city' && isRegent(state, faction)) {
              const owner = parseFigureId(String(a['city'])).color
              expect(sheltered(faction, owner, a['system'] as SystemId)).toBe(false)
              taxes += 1
            }
          }

          const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
          const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
          const named = (a: Action): string | undefined => theirs.exec(`${a.type} ${String(a['label'])}`)?.[0]
          // Lean on the lore, and declare ambitions: ten of the fourteen work only while one is.
          const chosen =
            ((seed + i) % 2 === 0 ? ask.actions.find((a) => named(a) !== undefined) : undefined) ??
            ((seed + i) % 7 === 0 ? ask.actions.find((a) => a.type === 'ambition/declare') : undefined) ??
            pool[(seed * 7 + i * 13) % pool.length]!
          const name = named(chosen)
          if (name !== undefined) used.add(name.toLowerCase())
          r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
          if (atActTwo(r)) break // two players go on into Act II, which is not this test's
        }
      }
    }

    // Seven of the cards have an action of their own, and the games take all seven. Three more have
    // only a Prelude that clears an outrage of their suit, offered once a walk has provoked one, so
    // the fixed walks may or may not take them. The rest change a rule without a label to count;
    // they are held throughout, and nothing throws.
    const seven = ['annex', 'guide', 'martyr', "tycoon's ambition", "tycoon's charm", "tyrant's ego", "warlord's terror"]
    const clearers = ["empath's vision", "keeper's trust", "warlord's cruelty"]
    expect([...used]).toEqual(expect.arrayContaining(seven))
    expect([...used].filter((name) => !seven.includes(name) && !clearers.includes(name))).toEqual([])
    expect(martyrs).toBeGreaterThan(50)
    expect(taxes).toBeGreaterThan(300)
  })
})
