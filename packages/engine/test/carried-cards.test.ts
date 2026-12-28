/**
 * The cards an Act I Resolution card carries into Act II (docs/27 section 2.3). A printing of a
 * base card keeps its own id, for its art, and plays by the card it prints; each test runs a base
 * card's own check on its printing. These are the Partisan's (f06-04): the five Loyal cards,
 * Galactic Bards, the two Unions and the two Outrage Spreads; the Magnate's (f03-03): Elder
 * Broker, Relic Fence, Prison Wardens, the Material and Fuel Cartels, and three new Cartels; and
 * the Founder's (f02-03): the two Construction Unions and the two Admin Unions; and the
 * Believer's (f08-15): Secret Order. The Caretaker's (f05-07) four Unstable cards, the
 * Believer's The Young Light, The Prodigal One and Plot to Kidnap, and the Advocate's (f04-04)
 * five Liaisons are cards of their own, with rules in the campaign package. So are the Advocate's
 * printings of Diplomatic Fiasco, a campaign card, and of Guild Struggle, with a Crisis there.
 */

import { describe, expect, it } from 'vitest'

import {
  AMBITIONS,
  BASE_COURT,
  CAMPAIGN_VOX,
  CARRIED_GUILD,
  CARRIED_VOX,
  CARTELS,
  CardLocation,
  Continue as C,
  CourtPile,
  Location,
  REDEEMER_RELIC_FENCE,
  UNION_SUITS,
  advance,
  altsFor,
  cartelSupply,
  contentsOf,
  countResource,
  courtCard,
  defaultRegistry,
  gain,
  guildPreludes,
  hasGuild,
  hasResource,
  isOutraged,
  loyalSuits,
  metric,
  move,
  parseCardId,
  parseFigureId,
  preludeOffers,
  provokeOutrage,
  rulesOf,
  securedCards,
  slotsOf,
  startGame,
  supplyOf,
  system as boardSystem,
  unhandled,
  weaponReach,
} from '../src/index.js'
import type { Ambition, Continue, FactionId, GameState, Resource } from '../src/index.js'

const THREE: readonly FactionId[] = ['red', 'yellow', 'blue']
const registry = defaultRegistry()

function fresh(seed = 1): GameState {
  return startGame({ board: 'Board3MixUp', factions: [...THREE], seed }, registry).state
}

/** A card to a pile, from wherever it is. */
function put(state: GameState, card: string, pile: string): GameState {
  const contents = new Map(state.courtCards.contents)
  const at = new Map(state.courtCards.at)
  const from = at.get(card)
  if (from !== undefined) contents.set(from, (contents.get(from) ?? []).filter((c) => c !== card))
  contents.set(pile, [...(contents.get(pile) ?? []), card])
  at.set(card, pile)
  return { ...state, courtCards: { ...state.courtCards, contents, at } }
}

const holding = (state: GameState, faction: FactionId, card: string): GameState => put(state, card, CourtPile.secured(faction))

/** Only `n` tokens of `r` in a faction's slots. */
function onlyHolding(state: GameState, faction: FactionId, r: Resource, n = 1): GameState {
  let resources = state.resources
  for (let i = 0; i < 6; i++) {
    for (const token of contentsOf(resources, `cityslot:${faction}:${i}`)) {
      resources = move(resources, token, `supply:${token.slice(0, token.indexOf('#'))}`)
    }
  }
  for (let i = 0; i < n; i++) {
    const got = gain(resources, slotsOf(state, faction), r)
    if (!got.gained) break
    resources = got.tracker
  }
  return { ...state, resources }
}

const STOP = { type: 'test/stop' } as const
const terminal = defaultRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: { type: string }) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const stoppable = (state: GameState): GameState => ({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] })
const labels = (c: Continue): string[] => (c.kind === 'ask' ? c.actions.map((a) => (a.label as string | undefined) ?? '') : [])
const actionsFor = (offers: ReturnType<typeof preludeOffers>): string[] =>
  offers.filter((o) => o.kind === 'action').map((o) => (o as { action: string }).action)

const ENGINEERS = 'f06-05'
const PILOTS = 'f06-06'
const MARINES = 'f06-07'
const EMPATHS = 'f06-08'
const KEEPERS = 'f06-09'
const BARDS = 'f06-10'
const SPACING_UNION = 'f06-11'
const ARMS_UNION = 'f06-12'
const OUTRAGE_SPREADS = ['f06-13', 'f06-14']
const ELDER_BROKER = 'f03-04'
const RELIC_FENCE = 'f03-05'
const PRISON_WARDENS = 'f03-06'
/** The Magnate's five Cartels, as held, and the resource each keeps. */
const MAGNATE_CARTELS: readonly (readonly [string, Resource])[] = [
  ['f03-07', 'Material'],
  ['f03-08', 'Fuel'],
  ['f03-09', 'Weapon'],
  ['f03-10', 'Psionic'],
  ['f03-11', 'Relic'],
]

describe('the printings, as cards', () => {
  it('each is the card it prints, under its own id', () => {
    // The Advocate's Diplomatic Fiasco and the Steward's Council Intrigue print campaign Court
    // cards, and the Steward's second Lesser Regent the first. The Admiral's Court Enforcers print
    // the base card, and its second Rogue Admirals the first.
    const printable = [...BASE_COURT, ...CAMPAIGN_VOX, ...CARRIED_GUILD, ...CARRIED_VOX]
    for (const card of [...CARRIED_GUILD, ...CARRIED_VOX].filter((c) => c.printingOf !== undefined)) {
      const printed = printable.find((c) => c.id === card.printingOf)!
      expect(printed).toBeDefined()
      expect({ ...card, id: printed.id, printingOf: undefined }).toEqual({ ...printed, printingOf: undefined })
      expect(rulesOf(card.id)).toBe(printed.id)
      expect(courtCard(card.id).name).toBe(printed.name)
    }
    // The Believer's second Secret Order prints the base card, as its first does.
    expect(CARRIED_GUILD.map((c) => c.printingOf ?? c.id)).toEqual([
      ...['bc01', 'bc07', 'bc15', 'bc19', 'bc21', 'bc25', 'bc10', 'bc11'],
      ...['bc23', 'bc24', 'bc12', 'bc03', 'bc06', 'f03-09', 'f03-10', 'f03-11'],
      ...['bc05', 'bc05', 'bc04', 'bc04'],
      ...['f08-16', 'f08-18', 'bc18'],
      ...['f04-05', 'f04-06', 'f04-07', 'f04-08', 'f04-09'],
      ...['f01-06', 'f01-07', 'f01-10', 'f01-10'],
      ...['f07-05', 'f07-06', 'f07-06', 'bc14', 'bc14'],
      ...['f10-06', 'bc12', 'bc12'],
      ...['bc10', 'bc11'],
      ...['f13-05', 'f13-06'],
      ...['f04-17', 'f04-18', 'f04-19', 'f04-20', 'f04-21'],
      ...['f08-25', 'bc18'],
      ...['bc13', 'bc22'],
      ...['f03-22'],
      ...['f04-09'],
      ...['f15-05', 'f15-05'],
      ...['f01-16', 'bc25', 'f01-10', 'f01-10'],
      ...['f09-06'],
      ...['f12-05', 'bc20'],
    ])
    // The Founder's Political Intrigue is a card of its own, and its two copies print it. The
    // Caretaker's four Unstable cards and the Believer's Plot to Kidnap are each a card of its own.
    // The Advocate's Diplomatic Fiasco prints the campaign Court's, and its Guild Struggle the base
    // card. The Steward's Council Intrigue prints the campaign Court's, and Empire Falls is a card
    // of its own, as are the Admiral's Imperial Defectors, the Hegemon's Against Hegemony and the
    // Partisan's Terror Strike, each printed twice, the Planet Breaker's Planet-Eater Loose, and
    // the Blight Speaker's Blight Purge, printed three times, and Blight Panic, whose Blight Looms
    // prints the campaign Court's. The Admiral's last four are two more Imperial Defectors and two
    // of the base Mass Uprising. The Advocate's Guild Fair and Guilds Withdraw are each a card of
    // its own, and so are the Warden's Feast Day, printed twice, the Caretaker's Golem Worship,
    // printed three times, the Magnate's Extortion, printed twice, the Pacifist's Itinerant
    // Empaths, printed twice, the Steward's Navy Reprisal and the Pathfinder's Call to Pilgrimage.
    // The Steward's last two print the Admiral's Imperial Defectors again, and the Pirate's Call to
    // Action the base card.
    expect(CARRIED_VOX.map((c) => c.printingOf ?? c.id)).toEqual([
      ...['bc28', 'bc28', 'f02-05', 'f02-05', 'f02-05'],
      ...['f05-08', 'f05-09', 'f05-10', 'f05-11', 'f08-17'],
      ...['cc13', 'bc30'],
      ...['cc12', 'f01-09'],
      ...['f07-10', 'f07-10'],
      ...['f10-09', 'f10-09'],
      ...['f06-20', 'f06-20'],
      'f11-11',
      ...['f13-07', 'f13-07', 'f13-07', 'f13-10', 'cc15'],
      ...['f07-10', 'f07-10', 'bc26', 'bc26'],
      ...['f04-16', 'f04-22'],
      ...['f16-13', 'f16-13'],
      ...['f05-17', 'f05-17', 'f05-17'],
      ...['f03-23', 'f03-23'],
      ...['f14-06', 'f14-06'],
      ...['f01-15', 'f07-10', 'f07-10'],
      ...['f09-05'],
      ...['bc31'],
    ])
  })

  /** The Weapon, Psionic and Relic Cartels print no base card: each is a Guild card of its own. */
  it('the three new Cartels are Guild cards of their resource, with 2 keys', () => {
    for (const [card, r] of MAGNATE_CARTELS.slice(2)) {
      expect(courtCard(card)).toMatchObject({ kind: 'guild', name: `${r} Cartel`, suit: r, keys: 2 })
      expect(rulesOf(card)).toBe(card)
    }
    expect(CARTELS.map(([card]) => card)).toEqual(['bc03', 'bc06', 'f03-09', 'f03-10', 'f03-11'])
  })
})

describe('the Loyal cards (f06-05 to f06-09)', () => {
  /** "If you Provoke Outrage, keep this card." Each is Loyal to its own resource. */
  it('are kept when their holder provokes Outrage of their suit, and give their suit', () => {
    for (const card of [ENGINEERS, PILOTS, MARINES, EMPATHS, KEEPERS]) {
      const suit = courtCard(card).suit!
      const state = holding(fresh(), 'red', card)
      expect(loyalSuits(state, 'red')).toEqual([suit])
      expect(securedCards(provokeOutrage(state, 'red', suit), 'red')).toContain(card)
    }
  })

  /** Loyal Engineers: "You may spend any resources as Material." A Fuel buys Build. */
  it('let any resource be spent as theirs', () => {
    const state = onlyHolding(fresh(), 'red', 'Fuel')
    expect(actionsFor(preludeOffers(state, 'red', 'Mobilization', 'Mobilization'))).not.toContain('Build')
    expect(actionsFor(preludeOffers(holding(state, 'red', ENGINEERS), 'red', 'Mobilization', 'Mobilization'))).toContain('Build')
  })

  /** Outrage of their suit stops nothing in the Prelude. */
  it('ignore Outrage of their suit', () => {
    let state = provokeOutrage(onlyHolding(fresh(), 'red', 'Material'), 'red', 'Material')
    state = onlyHolding(state, 'red', 'Material')
    expect(actionsFor(preludeOffers(state, 'red', 'Construction', 'Construction'))).toEqual([])
    expect(actionsFor(preludeOffers(holding(state, 'red', ENGINEERS), 'red', 'Construction', 'Construction'))).toContain('Build')
  })

  /** Loyal Marines: "Prelude: discard this to place 3 ships in a system you control." */
  it('Loyal Marines places its 3 ships, and buys the Battle option with any resource', () => {
    const state = holding(onlyHolding(fresh(), 'red', 'Fuel'), 'red', MARINES)
    expect(guildPreludes(state, 'red').filter((g) => g.kind === 'ships')).toHaveLength(1)
    expect(preludeOffers(state, 'red', 'Mobilization', 'Mobilization').some((o) => o.kind === 'battle-option')).toBe(true)
  })
})

describe('Galactic Bards (f06-10)', () => {
  /**
   * "Once per turn, after you Surpass or Pivot, if an ambition has not been declared yet this
   * round, you may declare an ambition matching the number on your card."
   */
  it('offers the declaration, once per turn, by its printed rules', () => {
    const played = { faction: 'red' as const, cardId: 'Aggression-4', kind: 'surpass' as const }
    const state = { ...holding(fresh(), 'red', BARDS), roundPlays: [played], ambitionable: [{ high: 5, low: 3 }], declared: [] }
    expect(hasGuild(state, 'red', 'bc25')).toBe(true)
    const check = { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' }
    const offered = labels(advance(stoppable(state), check, terminal).continue)
    expect(offered.some((l) => l.includes('Galactic Bards') && l.startsWith('Declare'))).toBe(true)
    // The mark is the printed card's, so the printing shares its once a turn.
    const used = { ...state, usedThisTurn: ['bc25'] }
    expect(labels(advance(stoppable(used), check, terminal).continue).join()).not.toMatch(/Galactic Bards/)
  })
})

describe('the Unions (f06-11, f06-12)', () => {
  /** "Prelude: take a face-up Mobilization (Aggression) card played this round by a rival." */
  it('take a card of their suit played this round by a rival', () => {
    for (const union of [SPACING_UNION, ARMS_UNION]) {
      const suit = UNION_SUITS[rulesOf(union)]!
      const base = fresh()
      const card = `${suit}-3`
      expect(parseCardId(card).suit).toBe(suit)
      const state = {
        ...holding(base, 'red', union),
        cards: move(base.cards, card, CardLocation.played('yellow')),
        roundPlays: [{ faction: 'yellow' as const, cardId: card, kind: 'pivot' as const }],
      }
      expect(guildPreludes(state, 'red').some((g) => g.kind === 'take-played' && g.taken === card && g.card === union)).toBe(true)
    }
  })
})

describe("the Founder's Unions (f02-08 to f02-11)", () => {
  /**
   * "Prelude: You may place this card beside a face-up played Construction (Administration) card,
   * without a Union placed by it" (errata). The campaign deals the base Construction Union too, so
   * a player may hold more than one: each is discarded as it takes its card, and the card taken
   * leaves the played pile, so no other Union takes it.
   */
  it('take a card of their suit, each card once', () => {
    for (const [union, copy] of [
      ['f02-08', 'f02-09'],
      ['f02-10', 'f02-11'],
    ] as const) {
      const suit = UNION_SUITS[rulesOf(union)]!
      const base = fresh()
      const [first, second] = [`${suit}-3`, `${suit}-4`]
      const state = {
        ...holding(holding(base, 'red', union), 'red', copy),
        cards: move(move(base.cards, first, CardLocation.played('yellow')), second, CardLocation.played('blue')),
        roundPlays: [
          { faction: 'yellow' as const, cardId: first, kind: 'pivot' as const },
          { faction: 'blue' as const, cardId: second, kind: 'pivot' as const },
        ],
      }
      const takes = (s: GameState) =>
        guildPreludes(s, 'red').flatMap((g) => (g.kind === 'take-played' ? [[g.card, g.taken]] : []))
      const offered = takes(state)
      expect(offered.map(([, taken]) => taken)).toEqual([first, second])
      const [user] = offered[0]!
      expect([union, copy]).toContain(user)

      // One Union took the first card: it is discarded, and the card is set aside for the round.
      const used = {
        ...put(state, user!, CourtPile.discard()),
        cards: move(state.cards, first, CardLocation.pending('red')),
      }
      const other = user === union ? copy : union
      expect(takes(used)).toEqual([[other, second]])
    }
  })
})

describe('Outrage Spreads (f06-13, f06-14), secured', () => {
  /**
   * "When secured: you may choose an Outrage type. Every player, including you, must Provoke
   * Outrage of that type. Discard this card." The Crisis is the campaign's (`court.ts`).
   */
  it('offers each type, and every player provokes the one chosen', () => {
    for (const card of OUTRAGE_SPREADS) {
      const state = stoppable(put(fresh(), card, CourtPile.discard()))
      const c = advance(state, { type: 'vox/trigger', faction: 'red', card, then: STOP }, terminal).continue
      expect(labels(c)).toEqual(expect.arrayContaining(['Spread Material outrage', 'Spread Psionic outrage']))
      const step = advance(state, { type: 'vox/outrage', faction: 'red', resource: 'Relic', card, then: STOP }, terminal)
      for (const f of THREE) expect(isOutraged(step.state, f, 'Relic')).toBe(true)
      expect(step.state.log).toContain('Outrage Spreads discarded')
    }
  })
})

/** `n` of `from`'s agents taken as `faction`'s captives. */
function withCaptives(state: GameState, faction: FactionId, from: FactionId, n: number): GameState {
  const agents = contentsOf(state.figures, Location.reserve(from)).filter((id) => parseFigureId(id).piece === 'Agent')
  const figures = agents.slice(0, n).reduce((f, id) => move(f, id, Location.captives(faction)), state.figures)
  return { ...state, figures }
}

/**
 * A system red rules, with one of yellow's cities in it; yellow holds that planet's resource and
 * red one that yellow does not: a table where Trade has a target.
 */
function tradeTable(state: GameState): GameState {
  const system = state.board.systems.find((s) => boardSystem(s).resource !== null && boardSystem(s).buildingSlots !== null)!
  const resource = boardSystem(system).resource as Resource
  let figures = state.figures
  for (const id of contentsOf(figures, Location.system(system))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  const pick = (who: FactionId, piece: string, n: number): string[] =>
    contentsOf(figures, Location.reserve(who)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  for (const id of [...pick('red', 'Ship', 4), ...pick('yellow', 'City', 1)]) figures = move(figures, id, Location.system(system))
  const given: Resource = resource === 'Relic' ? 'Psionic' : 'Relic'
  return onlyHolding(onlyHolding({ ...state, figures }, 'yellow', resource), 'red', given)
}

describe('Elder Broker (f03-04)', () => {
  /** "Prelude: You may discard this to gain 1 Material, 1 Fuel and 1 Weapon." */
  it('is discarded for its three resources', () => {
    const state = holding(fresh(), 'red', ELDER_BROKER)
    expect(guildPreludes(state, 'red')).toContainEqual({ kind: 'gain-three', card: ELDER_BROKER })
  })

  /**
   * "Trade (Tax): Choose a Rival's city you control. Swap 1 resource with that Rival." The campaign
   * deals the base card too, so a player may hold both: Trade is one option, and each card is
   * discarded for its own three resources.
   */
  it('offers Trade, once for a player holding both printings', () => {
    const table = tradeTable(fresh())
    const trades = (s: GameState): number => altsFor(s, 'red', 'Tax').filter((a) => a.id === 'trade').length
    expect(trades(table)).toBe(0)
    expect(trades(holding(table, 'red', ELDER_BROKER))).toBe(1)
    const both = holding(holding(table, 'red', 'bc23'), 'red', ELDER_BROKER)
    expect(trades(both)).toBe(1)
    expect(guildPreludes(both, 'red').filter((g) => g.kind === 'gain-three')).toHaveLength(1)
    const spent = put(both, 'bc23', CourtPile.discard())
    expect(guildPreludes(spent, 'red')).toContainEqual({ kind: 'gain-three', card: ELDER_BROKER })
  })
})

describe('Relic Fence (f03-05)', () => {
  /** "Prelude: Once per turn, you may discard 1 resource to gain 1 Relic." */
  it('trades a resource for a Relic, once a turn', () => {
    const state = holding(onlyHolding(fresh(), 'red', 'Material'), 'red', RELIC_FENCE)
    const fences = (s: GameState) => guildPreludes(s, 'red').filter((g) => g.kind === 'relic-fence')
    expect(fences(state).map((g) => g.card)).toEqual([RELIC_FENCE])
    expect(fences({ ...state, usedThisTurn: [RELIC_FENCE] })).toEqual([])
  })

  it('each copy one player holds is used once a turn, the Redeemer\'s among them', () => {
    const held = [RELIC_FENCE, 'bc24', REDEEMER_RELIC_FENCE].reduce(
      (s, card) => holding(s, 'red', card),
      onlyHolding(fresh(), 'red', 'Material'),
    )
    const fences = (s: GameState) => guildPreludes(s, 'red').filter((g) => g.kind === 'relic-fence').map((g) => g.card)
    expect(fences(held)).toEqual([RELIC_FENCE, 'bc24', REDEEMER_RELIC_FENCE])
    expect(fences({ ...held, usedThisTurn: ['bc24'] })).toEqual([RELIC_FENCE, REDEEMER_RELIC_FENCE])
  })
})

describe('Prison Wardens (f03-06)', () => {
  /**
   * "Pressgang (Build): Return any number of your Captives to gain any 1 resource for each.
   * Execute (Influence): Move any number of your Captives to your Trophies. Prelude: You may
   * discard this to place 3 ships in a system you control."
   */
  it('offers Pressgang and Execute with captives, and places its 3 ships', () => {
    const state = holding(fresh(), 'red', PRISON_WARDENS)
    expect(altsFor(state, 'red', 'Build').map((a) => a.id)).not.toContain('pressgang')
    const armed = withCaptives(state, 'red', 'yellow', 2)
    expect(altsFor(armed, 'red', 'Build').map((a) => a.id)).toContain('pressgang')
    expect(altsFor(armed, 'red', 'Influence').map((a) => a.id)).toContain('execute')
    expect(guildPreludes(state, 'red')).toContainEqual({ kind: 'ships', card: PRISON_WARDENS })
  })
})

describe('the Cartels (f03-07 to f03-11)', () => {
  /** The ambition each Cartel's supply counts toward. The Weapon Cartel's counts toward none. */
  const COUNTS: Readonly<Partial<Record<Resource, Ambition>>> = {
    Material: 'Tycoon',
    Fuel: 'Tycoon',
    Psionic: 'Empath',
    Relic: 'Keeper',
  }

  /**
   * "You keep the <resource> supply on here. (You add it to <ambition> but can't spend it.)" By
   * the official FAQ the holder has those resources, for Keeper's cards too. The Weapon Cartel's
   * errata cuts its note to "you can't spend it": it counts toward Warlord only while War
   * Profiteering is in force, which no game has yet. Its holder still has those Weapons.
   */
  it('keep their supply for their holder, counted toward their ambition', () => {
    for (const [card, r] of MAGNATE_CARTELS) {
      const bare = onlyHolding(onlyHolding(fresh(), 'red', r, 0), 'yellow', r, 0)
      const state = holding(bare, 'red', card)
      const supply = supplyOf(state.resources, r).length
      expect(supply).toBeGreaterThan(0)
      expect(cartelSupply(state, 'red', r)).toBe(supply)
      expect(cartelSupply(state, 'yellow', r)).toBe(0)
      expect(hasResource(bare, 'red', r)).toBe(false)
      expect(hasResource(state, 'red', r)).toBe(true)
      for (const a of AMBITIONS) {
        // The card's own suit icon counts where its resource does, and the supply with it.
        const added = COUNTS[r] === a ? 1 + supply : 0
        expect(metric(state, 'red', a), `${card} on ${a}`).toBe(metric(bare, 'red', a) + added)
      }
      // Weapons held: the Weapon Cartel's suit icon, and the supply it keeps.
      const reach = weaponReach(state, 'red') - weaponReach(bare, 'red')
      expect(reach).toBe(r === 'Weapon' ? 1 + supply : 0)
    }
  })

  /**
   * "Prelude: You may discard this to steal 1 <resource>." By the FAQ it may be discarded with
   * nothing to steal.
   */
  it('steal 1 of their resource from a rival, or are discarded for nothing', () => {
    for (const [card, r] of MAGNATE_CARTELS) {
      const nobody = holding(onlyHolding(onlyHolding(onlyHolding(fresh(), 'red', r, 0), 'yellow', r, 0), 'blue', r, 0), 'red', card)
      expect(guildPreludes(nobody, 'red').filter((g) => g.kind === 'cartel')).toEqual([])
      expect(guildPreludes(nobody, 'red')).toContainEqual({ kind: 'discard-card', card })

      const state = onlyHolding(nobody, 'yellow', r)
      expect(guildPreludes(state, 'red').filter((g) => g.kind === 'cartel')).toEqual([
        { kind: 'cartel', card, rival: 'yellow', resource: r },
      ])
      const prelude = { type: 'turn/prelude-guild', faction: 'red', suit: 'Aggression', pips: 1 }
      const step = advance(stoppable(state), { ...prelude, ability: 'cartel', card, rival: 'yellow', resource: r }, terminal)
      expect(countResource(step.state.resources, slotsOf(step.state, 'red'), r)).toBe(1)
      expect(countResource(step.state.resources, slotsOf(step.state, 'yellow'), r)).toBe(0)
      expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain(card)
    }
  })

  /**
   * "After scoring, Rivals discard all <resource>." Every scoring while the card is held, the
   * ambition scored or not (the FAQ), from the rivals' slots only.
   */
  it('make rivals discard all of their resource after scoring', () => {
    for (const [card, r] of MAGNATE_CARTELS) {
      let state = holding(fresh(), 'red', card)
      for (const f of THREE) state = onlyHolding(state, f, r)
      const staged: GameState = {
        ...state,
        power: { red: 0, yellow: 0, blue: 0 },
        ambitions: ['Tyrant'],
        declared: [{ ambition: 'Tyrant', marker: { high: 6, low: 3 }, round: 0 }],
      }
      const after = advance(staged, { type: 'ambition/score' }, registry).state
      const held = (f: FactionId) => countResource(after.resources, slotsOf(after, f), r)
      expect([held('red'), held('yellow'), held('blue')], card).toEqual([1, 0, 0])
      expect(after.log.filter((l) => l.endsWith(`discarded 1 ${r} (${r} Cartel)`))).toHaveLength(2)
    }
  })
})

describe('Secret Order (f08-19)', () => {
  /** "When you declare Keeper or Empath, the zero marker is not placed." Red declares. */
  const declaring = (state: GameState, ambition: Ambition): GameState =>
    advance(
      stoppable({
        ...state,
        ambitionable: [{ high: 5, low: 3 }],
        lead: { faction: 'red', cardId: 'Aggression-4', suit: 'Aggression', strength: 4, pips: 2, zeroed: false },
      }),
      { type: 'ambition/declare', faction: 'red', ambition, suit: 'Aggression', pips: 2 },
      terminal,
    ).state

  it('leaves the lead card unzeroed for Keeper and Empath only, as the base card does', () => {
    const held = holding(fresh(), 'red', 'f08-19')
    expect(declaring(held, 'Keeper').lead?.zeroed).toBe(false)
    expect(declaring(held, 'Empath').lead?.zeroed).toBe(false)
    expect(declaring(held, 'Tycoon').lead?.zeroed).toBe(true)
    expect(declaring(fresh(), 'Keeper').lead?.zeroed).toBe(true)
  })
})
