import { describe, expect, it } from 'vitest'

import {
  slotsOf,
  BASE_COURT,
  CourtPile,
  advance,
  citiesInReserve,
  Location,
  contentsOf,
  countResource,
  courtCard,
  defaultRegistry,
  metric,
  move,
  register,
  heldTokens,
  Continue as C,
  gain,
  unhandled,
  hasGuild,
  loyalSuits,
  preludeOffers,
  provokeOutrage,
  CardLocation,
  abductableSlots,
  UNION_SUITS,
  guildPreludes,
  isProtected,
  PARADE_FLEETS,
  altsFor,
  FORCE_BEAMS,
  parseCardId,
  rules,
  rivalAgentsOn,
  securedCards,
  slotCapacity,
  tradeGiveOptions,
  tradeTargets,
  weaponReach,
  startGame,
  supplyOf,
  BARDS_SURPASS_OR_PIVOT_FROM,
  RULES_VERSION,
  moveAll,
} from '../src/index.js'
import { system as systemInfo } from '../src/index.js'
import type { Action, Continue, FactionId, GameState, Resource, RuleResult } from '../src/index.js'

const THREE = ['red', 'yellow', 'blue'] as const
const registry = defaultRegistry()

function fresh(seed = 1): GameState {
  return startGame({ board: 'Board3MixUp', factions: [...THREE], seed }, registry).state
}

/** Put a court card into any faction's secured pile. */
function withCard2(
  state: GameState,
  faction: 'red' | 'yellow' | 'blue',
  cardId: string,
): GameState {
  const contents = new Map(state.courtCards.contents)
  const at = new Map(state.courtCards.at)
  const pile = CourtPile.secured(faction)
  const from = at.get(cardId)
  if (from !== undefined) {
    contents.set(from, (contents.get(from) ?? []).filter((c) => c !== cardId))
  }
  contents.set(pile, [...(contents.get(pile) ?? []), cardId])
  at.set(cardId, pile)
  return { ...state, courtCards: { ...state.courtCards, contents, at } }
}

/** Put a guild card straight into a faction's secured pile. */
function withCard(state: GameState, faction: 'red', cardId: string): GameState {
  const contents = new Map(state.courtCards.contents)
  const at = new Map(state.courtCards.at)
  const pile = CourtPile.secured(faction)
  const from = at.get(cardId)
  if (from !== undefined) {
    contents.set(from, (contents.get(from) ?? []).filter((c) => c !== cardId))
  }
  contents.set(pile, [...(contents.get(pile) ?? []), cardId])
  at.set(cardId, pile)
  return { ...state, courtCards: { ...state.courtCards, contents, at } }
}

function give(state: GameState, faction: 'red', r: Resource, n = 1): GameState {
  const capacity = slotsOf(state, faction)
  let resources = state.resources
  for (let i = 0; i < n; i++) {
    const got = gain(resources, capacity, r)
    if (!got.gained) break
    resources = got.tracker
  }
  return { ...state, resources }
}

/** Return every token a faction holds to the supply. */
function stripSlots(state: GameState, faction: 'red' | 'yellow' | 'blue'): GameState {
  const contents = new Map(state.resources.contents)
  const at = new Map(state.resources.at)
  for (let i = 0; i < 6; i++) {
    const slot = `cityslot:${faction}:${i}`
    for (const token of contents.get(slot) ?? []) {
      const supply = `supply:${token.slice(0, token.indexOf('#'))}`
      contents.set(supply, [...(contents.get(supply) ?? []), token])
      at.set(token, supply)
    }
    contents.set(slot, [])
  }
  return { ...state, resources: { ...state.resources, contents, at } }
}

/** Strip a faction's slots so a test controls exactly what is held. */
function onlyHolding(state: GameState, faction: 'red', r: Resource, n = 1): GameState {
  const contents = new Map(state.resources.contents)
  const at = new Map(state.resources.at)
  for (let i = 0; i < 6; i++) {
    const slot = `cityslot:${faction}:${i}`
    for (const token of contents.get(slot) ?? []) {
      const supply = `supply:${token.slice(0, token.indexOf('#'))}`
      contents.set(supply, [...(contents.get(supply) ?? []), token])
      at.set(token, supply)
    }
    contents.set(slot, [])
  }
  return give({ ...state, resources: { ...state.resources, contents, at } }, faction, r, n)
}

const actionsFor = (offers: ReturnType<typeof preludeOffers>) =>
  offers.filter((o) => o.kind === 'action').map((o) => (o as { action: string }).action)

describe('guild card data', () => {
  it('gives every guild card a suit and a raid-key cost, and no vox card either', () => {
    for (const c of BASE_COURT) {
      if (c.kind === 'guild') {
        expect(c.suit).toBeDefined()
        expect(c.keys).toBeGreaterThan(0)
      } else {
        expect(c.suit).toBeUndefined()
        expect(c.keys).toBeUndefined()
      }
    }
  })

  it('has exactly the five Loyal guilds, one per resource, each worth 3 keys', () => {
    const loyal = BASE_COURT.filter((c) => c.loyal === true)
    expect(loyal.map((c) => c.name)).toEqual([
      'Loyal Engineers',
      'Loyal Pilots',
      'Loyal Marines',
      'Loyal Empaths',
      'Loyal Keepers',
    ])
    expect(new Set(loyal.map((c) => c.suit)).size).toBe(5)
    for (const c of loyal) expect(c.keys).toBe(3)
  })
})

describe('holder queries', () => {
  it('reports nothing secured at the start', () => {
    const state = fresh()
    expect(securedCards(state, 'red')).toEqual([])
    expect(loyalSuits(state, 'red')).toEqual([])
    expect(hasGuild(state, 'red', 'bc01')).toBe(false)
  })

  it('reports a secured card and its loyal suit', () => {
    const state = withCard(fresh(), 'red', 'bc01') // Loyal Engineers, Material
    expect(hasGuild(state, 'red', 'bc01')).toBe(true)
    expect(loyalSuits(state, 'red')).toEqual(['Material'])
    // A non-loyal guild confers no suit.
    expect(loyalSuits(withCard(fresh(), 'red', 'bc02'), 'red')).toEqual([])
  })
})

/**
 * HRF writes every Prelude condition as `(r.is(X) && !outraged(X)) || f.hasGuild(LoyalX)`,
 * so a Loyal guild does two things at once: any resource buys that suit's action, and
 * outrage on that suit stops nothing.
 */
describe('Loyal guilds in the Prelude', () => {
  it('normally, a Fuel token buys only Move', () => {
    const state = onlyHolding(fresh(), 'red', 'Fuel')
    expect(actionsFor(preludeOffers(state, 'red', 'Mobilization', 'Mobilization'))).toEqual(['Move'])
  })

  it('Loyal Engineers lets a Fuel token buy Build and Repair too', () => {
    const state = withCard(onlyHolding(fresh(), 'red', 'Fuel'), 'red', 'bc01')
    const got = actionsFor(preludeOffers(state, 'red', 'Mobilization', 'Mobilization'))
    expect(got).toContain('Move') // its own grant survives
    expect(got).toContain('Build')
    expect(got).toContain('Repair')
  })

  it('and ignores outrage on its own suit', () => {
    let state = onlyHolding(fresh(), 'red', 'Material')
    state = provokeOutrage(state, 'red', 'Material')
    state = give(state, 'red', 'Material') // regain one after the discard
    // Outraged: Material buys nothing.
    expect(actionsFor(preludeOffers(state, 'red', 'Construction', 'Construction'))).toEqual([])
    // With Loyal Engineers it buys again.
    const loyal = withCard(state, 'red', 'bc01')
    expect(actionsFor(preludeOffers(loyal, 'red', 'Construction', 'Construction'))).toContain('Build')
  })

  it('names the Loyal card that lets a resource be spent as another type', () => {
    /*
     * The playtest question this answers: "I secured a Guild card with a Psionic — why was
     * that possible?" Loyal Keepers: "You may spend any resources as Relics", and a Relic's
     * Prelude action is Secure. The offer now carries `via` so the surfaces can say so; a
     * resource spending as its own type (a held Relic) carries nothing.
     */
    const state = withCard(onlyHolding(fresh(), 'red', 'Psionic'), 'red', 'bc21') // Loyal Keepers
    const offers = preludeOffers(state, 'red', 'Mobilization', 'Mobilization')
    const secure = offers.find((o) => o.kind === 'action' && o.action === 'Secure')
    expect(secure).toBeDefined()
    expect(secure!.kind === 'action' && secure!.via).toEqual({ as: 'Relic', card: 'bc21' })
    // The Psionic's own grant (the lead's Mobilization actions) carries no `via`.
    const move = offers.find((o) => o.kind === 'action' && o.action === 'Move')
    expect(move!.kind === 'action' && move!.via).toBeUndefined()

    // A held Relic's own Secure is direct, even with the card in play.
    const relic = withCard(onlyHolding(fresh(), 'red', 'Relic'), 'red', 'bc21')
    const own = preludeOffers(relic, 'red', 'Mobilization', 'Mobilization').find(
      (o) => o.kind === 'action' && o.action === 'Secure',
    )
    expect(own!.kind === 'action' && own!.via).toBeUndefined()
    // …and exactly once — the via path must not duplicate a direct grant.
    expect(
      preludeOffers(relic, 'red', 'Mobilization', 'Mobilization').filter(
        (o) => o.kind === 'action' && o.action === 'Secure',
      ),
    ).toHaveLength(1)

    // The Prelude menu label says what is happening — once there is something to secure.
    const securable = (() => {
      const contents = new Map(state.figures.contents)
      const at = new Map(state.figures.at)
      const court = Location.court(1)
      const agents = (contents.get('reserve:red') ?? []).filter((id) => id.startsWith('red/Agent/')).slice(0, 2)
      contents.set('reserve:red', (contents.get('reserve:red') ?? []).filter((id) => !agents.includes(id)))
      contents.set(court, [...(contents.get(court) ?? []), ...agents])
      for (const id of agents) at.set(id, court)
      return { ...state, figures: { ...state.figures, contents, at } }
    })()
    const menu = advance(
      stoppable(securable),
      { type: 'turn/prelude', faction: 'red', suit: 'Mobilization', pips: 1 },
      terminal,
    ).continue
    expect(labels(menu)).toContain('Psionic as Relic: Secure (Loyal Keepers)')
  })

  it('confers only its own suit, not every suit', () => {
    const state = withCard(onlyHolding(fresh(), 'red', 'Fuel'), 'red', 'bc01')
    // Loyal Engineers is Material: Build/Repair. It must not hand out Secure (Relic's).
    expect(actionsFor(preludeOffers(state, 'red', 'Mobilization', 'Mobilization'))).not.toContain(
      'Secure',
    )
  })

  it('Loyal Marines lets a non-Weapon token buy the Battle option', () => {
    const plain = onlyHolding(fresh(), 'red', 'Fuel')
    expect(preludeOffers(plain, 'red', 'Mobilization', 'Mobilization').some((o) => o.kind === 'battle-option')).toBe(
      false,
    )

    const marines = withCard(plain, 'red', 'bc15')
    const offer = preludeOffers(marines, 'red', 'Mobilization', 'Mobilization').find(
      (o) => o.kind === 'battle-option',
    )
    expect(offer).toBeDefined()
    // The offer must name the token actually spent — a Weapon is not held, and paying for
    // one that is not there throws.
    expect((offer as { resource: Resource }).resource).toBe('Fuel')
  })

  it('the Battle option a Loyal Marines player buys is actually payable', () => {
    let state = withCard(onlyHolding(fresh(), 'red', 'Fuel'), 'red', 'bc15')
    const offers = preludeOffers(state, 'red', 'Mobilization', 'Mobilization')
    const battle = offers.find((o) => o.kind === 'battle-option')!
    // Drive it through the real action, which is where a hardcoded Weapon would throw.
    const step = advance(
      state,
      {
        type: 'turn/prelude-battle',
        faction: 'red',
        resource: (battle as { resource: Resource }).resource,
        suit: 'Mobilization',
        pips: 1,
      },
      registry,
    )
    expect(step.state.anyBattle).toBe(true)
    expect(step.state.log.at(-1)).toMatch(/spent Fuel in Prelude/)
  })

  it('an Aggression card gains no Battle option — it already has one', () => {
    const state = withCard(onlyHolding(fresh(), 'red', 'Weapon'), 'red', 'bc15')
    expect(
      preludeOffers(state, 'red', 'Aggression', 'Aggression').some((o) => o.kind === 'battle-option'),
    ).toBe(false)
  })
})

describe('guild names match the art ids', () => {
  it('every id resolves to the card the deck lists', () => {
    for (const c of BASE_COURT) expect(courtCard(c.id).name).toBe(c.name)
  })
})

// --- the alt-action hook ---------------------------------------------------

/** Give a faction `n` captives taken from `from`. */
function withCaptives(state: GameState, faction: 'red', from: 'yellow' | 'blue', n: number): GameState {
  const contents = new Map(state.figures.contents)
  const at = new Map(state.figures.at)
  const reserve = `reserve:${from}`
  const pile = `captives:${faction}`
  const agents = (contents.get(reserve) ?? []).filter((id) => id.startsWith(`${from}/Agent/`)).slice(0, n)
  contents.set(reserve, (contents.get(reserve) ?? []).filter((id) => !agents.includes(id)))
  contents.set(pile, [...(contents.get(pile) ?? []), ...agents])
  for (const a of agents) at.set(a, pile)
  return { ...state, figures: { ...state.figures, contents, at } }
}

/**
 * Alt flows loop back to `then` when they run out (Press Gang stops when the captives do), so
 * `then` has to be an action the registry actually handles and that halts. This module parks
 * on an ask, which `advance` stops at.
 */
const STOP = { type: 'test/stop' } as const
const terminal = defaultRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: { type: string }) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})

/** `perform` only consults modules named in `state.ruleChain`, so the stop module joins it. */
const stoppable = (state: GameState): GameState => ({
  ...state,
  ruleChain: [...state.ruleChain, 'test-terminal'],
})

const take = (state: GameState, faction: 'red', action: string) =>
  advance(stoppable(state), { type: 'action/take', faction, action, then: STOP }, terminal)

const labels = (c: Continue): string[] =>
  c.kind === 'ask' ? c.actions.map((a) => (a.label as string | undefined) ?? '') : []

describe('the alt-action hook', () => {
  it('adds nothing when the faction holds no guild card', () => {
    const c = take(fresh(), 'red', 'Build').continue
    expect(labels(c).some((l) => /Manufacture|Synthesize|Press Gang/.test(l))).toBe(false)
  })

  it('Mining Interest adds Manufacture to the Build menu, and only Build', () => {
    const state = withCard(fresh(), 'red', 'bc02')
    expect(labels(take(state, 'red', 'Build').continue)).toContain('Manufacture — gain 1 Material')
    expect(labels(take(state, 'red', 'Tax').continue).join()).not.toMatch(/Manufacture/)
  })

  it('Shipping Interest adds Synthesize', () => {
    const state = withCard(fresh(), 'red', 'bc09')
    expect(labels(take(state, 'red', 'Build').continue)).toContain('Synthesize — gain 1 Fuel')
  })

  it('Manufacture and Synthesize actually gain the resource', () => {
    for (const [card, alt, r] of [
      ['bc02', 'manufacture', 'Material'],
      ['bc09', 'synthesize', 'Fuel'],
    ] as const) {
      const state = onlyHolding(withCard(fresh(), 'red', card), 'red', 'Relic', 0)
      const capacity = slotsOf(state, 'red')
      const before = countResource(state.resources, capacity, r)
      const step = advance(
        stoppable(state),
        { type: 'action/guild-alt', faction: 'red', alt, then: STOP },
        terminal,
      )
      expect(countResource(step.state.resources, capacity, r)).toBe(before + 1)
    }
  })

  it('Prison Wardens offers Press Gang on Build and Execute on Influence — only with captives', () => {
    const noCaptives = withCard(fresh(), 'red', 'bc12')
    expect(labels(take(noCaptives, 'red', 'Build').continue).join()).not.toMatch(/Press Gang/)

    const armed = withCaptives(noCaptives, 'red', 'yellow', 2)
    expect(labels(take(armed, 'red', 'Build').continue)).toContain(
      'Press Gang — return captives for resources',
    )
    expect(labels(take(armed, 'red', 'Influence').continue)).toContain(
      'Execute — captives to trophies',
    )
  })

  it('Execute moves a captive to trophies — Tyrant points into Warlord points', () => {
    const state = withCaptives(withCard(fresh(), 'red', 'bc12'), 'red', 'yellow', 2)
    expect(metric(state, 'red', 'Tyrant')).toBe(2)
    expect(metric(state, 'red', 'Warlord')).toBe(0)

    const step = advance(
      stoppable(state),
      { type: 'action/execute', faction: 'red', then: STOP },
      terminal,
    )
    expect(metric(step.state, 'red', 'Tyrant')).toBe(1)
    expect(metric(step.state, 'red', 'Warlord')).toBe(1)
  })

  it('Press Gang returns the captive to its OWNER, and gains the chosen resource', () => {
    const state = withCaptives(withCard(fresh(), 'red', 'bc12'), 'red', 'yellow', 1)
    const capacity = slotsOf(state, 'red')
    const before = countResource(state.resources, capacity, 'Relic')
    const yellowReserve = contentsOf(state.figures, Location.reserve('yellow')).length

    const step = advance(
      stoppable(state),
      { type: 'action/pressgang', faction: 'red', resource: 'Relic', then: STOP },
      terminal,
    )

    expect(metric(step.state, 'red', 'Tyrant')).toBe(0)
    expect(countResource(step.state.resources, capacity, 'Relic')).toBe(before + 1)
    // Back to yellow, not into red's reserve — it was never red's piece.
    expect(contentsOf(step.state.figures, Location.reserve('yellow'))).toHaveLength(yellowReserve + 1)
    expect(contentsOf(step.state.figures, Location.reserve('red')).some((id) => id.startsWith('yellow/'))).toBe(
      false,
    )
  })

  it('both ask whose agent, once the captives are of two rivals', () => {
    const own = withCaptives(withCard(fresh(), 'red', 'bc12'), 'red', 'yellow', 2)
    const mixed = withCaptives(own, 'red', 'blue', 1)
    const offered = (state: GameState, alt: string): readonly Action[] => {
      const c = advance(stoppable(state), { type: 'action/guild-alt', faction: 'red', alt, then: STOP }, terminal).continue
      return c.kind === 'ask' ? c.actions.filter((a) => a.type === `action/${alt}`) : []
    }
    // One rival's agents are all alike, so there is nothing to ask of them.
    expect(offered(own, 'execute').map((a) => a['captive'])).toEqual([undefined])
    expect(offered(own, 'pressgang').every((a) => a['captive'] === undefined)).toBe(true)

    const whose = (actions: readonly Action[]): string[] => [...new Set(actions.map((a) => String(a['captive']).split('/')[0]!))]
    expect(whose(offered(mixed, 'execute'))).toEqual(['yellow', 'blue'])
    expect(whose(offered(mixed, 'pressgang'))).toEqual(['yellow', 'blue'])
    expect(offered(mixed, 'pressgang')).toHaveLength(2 * offered(own, 'pressgang').length)

    // The one named is the one that goes: blue's, though yellow's were taken first.
    const blues = offered(mixed, 'execute').find((a) => String(a['captive']).startsWith('blue/'))!
    const done = advance(stoppable(mixed), blues, terminal).state
    expect(contentsOf(done.figures, Location.trophies('red')).map((id) => id.split('/')[0])).toEqual(['blue'])
    const home = offered(mixed, 'pressgang').find((a) => String(a['captive']).startsWith('blue/'))!
    const freed = advance(stoppable(mixed), home, terminal).state
    expect(contentsOf(freed.figures, Location.captives('red')).map((id) => id.split('/')[0])).toEqual(['yellow', 'yellow'])
  })

  it('losing the card removes the option', () => {
    const armed = withCaptives(withCard(fresh(), 'red', 'bc12'), 'red', 'yellow', 1)
    expect(labels(take(armed, 'red', 'Influence').continue).join()).toMatch(/Execute/)
    // Same state, card sitting in the court instead of red's pile.
    const without = withCaptives(fresh(), 'red', 'yellow', 1)
    expect(labels(take(without, 'red', 'Influence').continue).join()).not.toMatch(/Execute/)
  })
})

// --- Abduct (Court Enforcers) and Trade (Elder Broker) ----------------------

/** Stand `n` agents of `who` on court slot `slot`. */
function agentsOnSlot(state: GameState, who: 'yellow' | 'blue' | 'red', slot: number, n: number): GameState {
  const contents = new Map(state.figures.contents)
  const at = new Map(state.figures.at)
  const reserve = `reserve:${who}`
  const court = Location.court(slot)
  const agents = (contents.get(reserve) ?? []).filter((id) => id.startsWith(`${who}/Agent/`)).slice(0, n)
  contents.set(reserve, (contents.get(reserve) ?? []).filter((id) => !agents.includes(id)))
  contents.set(court, [...(contents.get(court) ?? []), ...agents])
  for (const a of agents) at.set(a, court)
  return { ...state, figures: { ...state.figures, contents, at } }
}

describe('Abduct — Court Enforcers on Battle', () => {
  it('reach is Weapon tokens plus secured Weapon-suit cards', () => {
    const bare = onlyHolding(fresh(), 'red', 'Relic', 1)
    expect(weaponReach(bare, 'red')).toBe(0)
    // Court Enforcers is itself Weapon-suited, so holding it is worth 1 on its own.
    expect(weaponReach(withCard(bare, 'red', 'bc14'), 'red')).toBe(1)
    // A Weapon token adds to it.
    const armed = onlyHolding(withCard(fresh(), 'red', 'bc14'), 'red', 'Weapon', 1)
    expect(weaponReach(armed, 'red')).toBe(2)
  })

  it('reaches a card held by fewer rivals than that, and not one held by more', () => {
    let state = onlyHolding(withCard(fresh(), 'red', 'bc14'), 'red', 'Relic', 1) // reach 1
    state = agentsOnSlot(state, 'yellow', 1, 1) // 1 rival agent, not < 1
    expect(abductableSlots(state, 'red')).toEqual([])

    // reach 2 now clears a single defender
    const stronger = onlyHolding(state, 'red', 'Weapon', 1)
    expect(abductableSlots(stronger, 'red')).toContain(1)
  })

  it('ignores your own agents when measuring the defence', () => {
    let state = onlyHolding(withCard(fresh(), 'red', 'bc14'), 'red', 'Weapon', 1) // reach 2
    state = agentsOnSlot(state, 'red', 2, 3) // your own crowd does not block you
    state = agentsOnSlot(state, 'yellow', 2, 1)
    expect(abductableSlots(state, 'red')).toContain(2)
  })

  it('joins the Battle menu without displacing Battle itself', () => {
    // Battle already opens its own "which system" ask, so the test is what is *in* the menu.
    expect(labels(take(fresh(), 'red', 'Battle').continue).join()).not.toMatch(/Abduct/)

    let state = onlyHolding(withCard(fresh(), 'red', 'bc14'), 'red', 'Weapon', 1)
    state = agentsOnSlot(state, 'yellow', 1, 1)
    const c = take(state, 'red', 'Battle').continue
    expect(c.kind).toBe('ask')
    expect(labels(c)).toContain('Battle') // the plain action survives
    expect(labels(c).join()).toMatch(/Abduct/)
  })

  it('takes every rival agent on the card as captives, leaving yours alone', () => {
    let state = onlyHolding(withCard(fresh(), 'red', 'bc14'), 'red', 'Weapon', 2) // reach 3
    state = agentsOnSlot(state, 'yellow', 1, 2)
    state = agentsOnSlot(state, 'red', 1, 1)

    const step = advance(
      stoppable(state),
      { type: 'action/abduct', faction: 'red', slot: 1, then: STOP },
      terminal,
    )
    expect(metric(step.state, 'red', 'Tyrant')).toBe(2)
    expect(rivalAgentsOn(step.state, 'red', 1)).toHaveLength(0)
    // Red's own agent is still standing on the card.
    expect(contentsOf(step.state.figures, Location.court(1)).filter((id) => id.startsWith('red/'))).toHaveLength(1)
  })
})

describe('Trade — Elder Broker on Tax', () => {
  /**
   * Clear a resource-bearing system on this board, then put red ships (to rule it) and a
   * yellow city in it. The system is chosen from the board rather than hardcoded — the
   * 3-player layouts use a subset of clusters, so a fixed id may not exist.
   */
  function contested(state: GameState): { state: GameState; system: string; resource: Resource } {
    const system = state.board.systems.find(
      (s) => systemInfo(s).resource !== null && systemInfo(s).buildingSlots !== null,
    )!
    const resource = systemInfo(system).resource as Resource
    const contents = new Map(state.figures.contents)
    const at = new Map(state.figures.at)
    const key = `system:${system}`
    // Empty it first, so nobody else's setup ships contest the rule check.
    for (const id of contents.get(key) ?? []) {
      const owner = id.slice(0, id.indexOf('/'))
      const reserve = `reserve:${owner}`
      contents.set(reserve, [...(contents.get(reserve) ?? []), id])
      at.set(id, reserve)
    }
    contents.set(key, [])
    const place = (who: string, piece: string, n: number) => {
      const reserve = `reserve:${who}`
      const picks = (contents.get(reserve) ?? []).filter((id) => id.startsWith(`${who}/${piece}/`)).slice(0, n)
      contents.set(reserve, (contents.get(reserve) ?? []).filter((id) => !picks.includes(id)))
      contents.set(key, [...(contents.get(key) ?? []), ...picks])
      for (const p of picks) at.set(p, key)
    }
    place('red', 'Ship', 4)
    place('yellow', 'City', 1)
    return { state: { ...state, figures: { ...state.figures, contents, at } }, system, resource }
  }

  /** A ruled system with a yellow city, yellow holding the planet resource, red holding one
   *  type yellow does not. */
  function ready() {
    const base = contested(withCard(fresh(), 'red', 'bc23'))
    const give: Resource = base.resource === 'Relic' ? 'Psionic' : 'Relic'
    const yCap = slotsOf(base.state, 'yellow')
    let state = stripSlots(base.state, 'yellow')
    state = { ...state, resources: gain(state.resources, yCap, base.resource).tracker }
    state = onlyHolding(state, 'red', give, 1)
    return { ...base, state, give, yCap, rCap: slotsOf(state, 'red') }
  }

  it('offers nothing without a rival city in a system you rule', () => {
    const state = withCard(fresh(), 'red', 'bc23')
    expect(tradeTargets(state, 'red')).toEqual([])
  })

  it('targets the planet resource the rival actually holds', () => {
    const base = contested(withCard(fresh(), 'red', 'bc23'))
    const stripped = stripSlots(base.state, 'yellow')
    // Yellow holds none of it yet, so there is nothing to take.
    expect(tradeTargets(stripped, 'red').some((t) => t.system === base.system)).toBe(false)

    const yCap = slotsOf(stripped, 'yellow')
    const withRes = {
      ...stripped,
      resources: gain(stripped.resources, yCap, base.resource).tracker,
    }
    const t = tradeTargets(withRes, 'red').find((x) => x.system === base.system)
    expect(t).toBeDefined()
    expect(t!.take).toBe(base.resource)
    expect(t!.rival).toBe('yellow')
  })

  it('you may only hand back a type the rival does not have', () => {
    const r = ready()
    // Red must actually hold the contested type, or the exclusion is never tested.
    const rCap = slotsOf(r.state, 'red')
    const both = { ...r.state, resources: gain(r.state.resources, rCap, r.resource).tracker }
    expect(countResource(both.resources, rCap, r.resource)).toBe(1)

    const give = tradeGiveOptions(both, 'red', 'yellow')
    expect(give).toContain(r.give)
    expect(give).not.toContain(r.resource) // yellow already has it, so it is no use to them
  })

  it('swaps both ways', () => {
    const r = ready()
    const step = advance(
      stoppable(r.state),
      {
        type: 'action/trade',
        faction: 'red',
        rival: 'yellow',
        take: r.resource,
        give: r.give,
        then: STOP,
      },
      terminal,
    )
    expect(countResource(step.state.resources, r.rCap, r.resource)).toBe(1)
    expect(countResource(step.state.resources, r.rCap, r.give)).toBe(0)
    expect(countResource(step.state.resources, r.yCap, r.give)).toBe(1)
  })
})

// --- the remaining seven ---------------------------------------------------

/** Seeks battles with the biggest raid pool, which is what actually steals resources. */
const raidPolicy = (c: Extract<Continue, { kind: 'ask' }>) => {
  const rolls = c.actions.filter((a) => a.type === 'battle/roll')
  if (rolls.length > 0) {
    const score = (x: (typeof rolls)[number]) => Number(x['raid'] ?? 0) * 100 + Number(x['skirmish'] ?? 0)
    return rolls.reduce((best, a) => (score(a) > score(best) ? a : best))
  }
  for (const t of ['battle/system', 'battle/target', 'battle/declare']) {
    const a = c.actions.find((x) => x.type === t)
    if (a) return a
  }
  return (
    c.actions.find((a) => a['label'] === 'Battle') ??
    c.actions.find((a) => a.type === 'action/move-ship') ??
    c.actions.find((a) => a['label'] === 'Move') ??
    c.actions.find((a) => a.type === 'turn/prelude-done') ??
    c.actions.find((a) => a.type === 'turn/lead') ??
    c.actions.find((a) => a.type === 'turn/surpass') ??
    c.actions.find((a) => a.type === 'turn/pivot') ??
    c.actions.find((a) => a.type === 'turn/copy') ??
    c.actions.find((a) => a.type === 'turn/end') ??
    c.actions.find((a) => a.type === 'turn/skip-seize') ??
    c.actions.find((a) => a.type === 'ambition/skip-declare') ??
    c.actions.find((a) => a.type === 'turn/pass') ??
    c.actions[0]!
  )
}

describe('Sworn Guardians (bc22) — nothing of yours is stealable', () => {
  /**
   * The raid is internal to `resolveBattle`, so this is an A/B over identical seeds. The
   * victim is **chosen from the control run** rather than assumed — fixing on one faction
   * made the test vacuous, because that faction happened never to be raided and the "never
   * raided" leg then passed with the guard deleted.
   */
  function raidVictims(protect?: string): Record<string, number> {
    const out: Record<string, number> = {}
    for (let seed = 1; seed <= 25; seed++) {
      const opts = {
        board: 'Board4MixUp1',
        factions: ['red', 'yellow', 'blue', 'white'] as const,
        seed,
      }
      let step = startGame(opts, registry)
      if (protect !== undefined) {
        step = { ...step, state: withCard2(step.state as GameState, protect as 'red', 'bc22') }
      }
      for (let i = 0; i < 12000; i++) {
        const c = step.continue
        if (c.kind === 'gameOver') break
        if (c.kind !== 'ask') break
        step = advance(step.state, raidPolicy(c), registry)
      }
      const log = step.state.log
      for (let i = 1; i < log.length; i++) {
        // Raiding is now itemised — 'red raided Fuel from yellow' — rather than counted.
        if (!/ raided .+ from /.test(log[i]!)) continue
        const prior = log.slice(0, i).reverse().find((l) => / attacks /.test(l)) ?? ''
        const atk = / attacks (\w+) in/.exec(prior)
        if (atk) out[atk[1]!] = (out[atk[1]!] ?? 0) + 1
      }
    }
    return out
  }

  it('a raid against an SG holder offers exactly the Guardians, then the shop opens', () => {
    /*
     * The card's parenthetical, tested directly at the raid ask (the driven test below cannot
     * catch an over-block restored, because with no raids happening its conditional assertions
     * are vacuous): while the victim holds SG the only purchasable thing is SG itself; buying it
     * buries it to the court deck's bottom and the SAME raid re-offers everything else.
     */
    let state = withCard2(fresh(), 'yellow', 'bc22')
    state = withCard2(state, 'yellow', 'bc02')
    state = { ...state, resources: gain(state.resources, slotsOf(state, 'yellow'), 'Fuel').tracker }
    // A red ship in the system, since a raid needs an attacking ship left (p14).
    const ship = contentsOf(state.figures, Location.reserve('red')).find((id) => id.startsWith('red/Ship/'))!
    state = { ...state, figures: move(state.figures, ship, Location.system(state.board.systems[0]!)) }
    const ctx = {
      faction: 'red',
      system: state.board.systems[0],
      enemy: 'yellow',
      self: 0,
      intercepted: 0,
      ships: 0,
      buildings: 0,
      keys: 4,
      razed: false,
      then: { type: 'turn/lead-main', faction: 'red' },
    }
    // Through the real path: finishing a battle with keys produces the raid offer.
    const offer = advance(stoppable(state), { type: 'battle/finish', ctx } as never, terminal)
    const ask1 = offer.continue
    if (ask1.kind !== 'ask') throw new Error('expected the raid ask')
    const takes = ask1.actions.filter((a) => a.type === 'battle/raid-take')
    expect(takes).toHaveLength(1)
    expect(String(takes[0]!['label'])).toContain('Sworn Guardians')

    const first = advance(offer.state, takes[0]!, terminal)
    expect(contentsOf(first.state.courtCards, CourtPile.deck()).at(-1)).toBe('bc22')
    expect(securedCards(first.state, 'red')).not.toContain('bc22')
    expect(first.state.log.some((l) => /stole Sworn Guardians from yellow — buried/.test(l))).toBe(true)
    // The re-entered offer now shops normally: yellow's other card and resources appear.
    const c = first.continue
    if (c.kind !== 'ask') throw new Error('expected the re-entered raid ask')
    const labels2 = c.actions.map((a) => String(a['label'] ?? ''))
    expect(labels2.some((l) => /Mining Interest/.test(l))).toBe(true)
  })

  it('shields a driven game until the card itself is stolen and buried', () => {
    /*
     * This used to assert an SG holder is NEVER raided — the docs/20 B2 over-block pinned as the
     * rule. The card's own parenthetical says rivals can steal SG itself first; after that the
     * raid continues normally. So the assertion is now conditional: any raid line against the
     * protected victim must be preceded, somewhere earlier in the game, by the steal-and-bury of
     * their Sworn Guardians.
     */
    const control = raidVictims()
    const entries = Object.entries(control).sort((a, b) => b[1] - a[1])
    expect(entries.length, 'the policy must raid somebody').toBeGreaterThan(0)
    const [victim, losses] = entries[0]!
    expect(losses).toBeGreaterThan(0)

    for (let seed = 1; seed <= 25; seed++) {
      const opts = { board: 'Board4MixUp1', factions: ['red', 'yellow', 'blue', 'white'] as const, seed }
      let step = startGame(opts, registry)
      step = { ...step, state: withCard2(step.state as GameState, victim as 'red', 'bc22') }
      for (let i = 0; i < 12000; i++) {
        const c = step.continue
        if (c.kind !== 'ask') break
        step = advance(step.state, raidPolicy(c), registry)
      }
      const log = step.state.log
      let buriedAt = -1
      for (let i = 0; i < log.length; i++) {
        if (new RegExp(`stole Sworn Guardians from ${victim}`).test(log[i]!)) buriedAt = i
        if (/ raided .+ from /.test(log[i]!)) {
          const prior = log.slice(0, i).reverse().find((l) => / attacks /.test(l)) ?? ''
          const atk = / attacks (\w+) in/.exec(prior)
          if (atk && atk[1] === victim) {
            expect(buriedAt, `seed ${seed}: ${victim} raided before SG was buried`).toBeGreaterThanOrEqual(0)
            expect(buriedAt).toBeLessThan(i)
          }
        }
      }
    }
  })

  it('shields the holder’s other guild cards from Guild Struggle, but not itself', () => {
    let state = withCard2(fresh(), 'yellow', 'bc22')
    state = withCard2(state, 'yellow', 'bc02')
    const c = advance(
      stoppable(state),
      { type: 'vox/trigger', faction: 'red', card: 'bc30', then: STOP },
      terminal,
    ).continue
    const ls = labels(c).join(' ')
    expect(ls).toMatch(/Sworn Guardians/) // it can be taken
    expect(ls).not.toMatch(/Mining Interest/) // the card it shields cannot
  })
})

describe('Secret Order (bc18) — Keeper and Empath do not zero your card', () => {
  const declaring = (state: GameState, ambition: string) =>
    advance(
      stoppable({
        ...state,
        ambitionable: [{ high: 5, low: 3 }],
        lead: {
          faction: 'red' as const,
          cardId: 'Aggression-4',
          suit: 'Aggression' as const,
          strength: 4,
          pips: 2,
          zeroed: false,
        },
      }),
      { type: 'ambition/declare', faction: 'red', ambition, suit: 'Aggression', pips: 2 },
      terminal,
    )

  it('normally zeroes the played card', () => {
    expect(declaring(fresh(), 'Keeper').state.lead?.zeroed).toBe(true)
  })

  it('does not, for Keeper or Empath, when held', () => {
    const held = withCard2(fresh(), 'red', 'bc18')
    expect(declaring(held, 'Keeper').state.lead?.zeroed).toBe(false)
    expect(declaring(held, 'Empath').state.lead?.zeroed).toBe(false)
  })

  it('still zeroes for the other three ambitions', () => {
    const held = withCard2(fresh(), 'red', 'bc18')
    for (const a of ['Tycoon', 'Tyrant', 'Warlord']) {
      expect(declaring(held, a).state.lead?.zeroed, a).toBe(true)
    }
  })
})

describe('Lattice Spies (bc16) — seize by burning the card', () => {
  it('adds the option and discards the card when taken', () => {
    const state = withCard2(fresh(), 'red', 'bc16')
    const c = advance(
      stoppable(state),
      { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' },
      terminal,
    ).continue
    expect(labels(c)).toContain('Seize with Lattice Spies')

    const step = advance(
      stoppable(state),
      { type: 'turn/lattice-seize', faction: 'red', pips: 2, suit: 'Aggression' },
      terminal,
    )
    expect(step.state.seized).toBe('red')
    expect(contentsOf(step.state.courtCards, CourtPile.secured('red'))).not.toContain('bc16')
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain('bc16')
  })
})

describe('Galactic Bards (bc25) — a free declaration before the seize', () => {
  const played = { faction: 'red' as const, cardId: 'Aggression-4', kind: 'surpass' as const }

  it('offers only ambitions matching the played card’s strength', () => {
    const state = {
      ...withCard2(fresh(), 'red', 'bc25'),
      roundPlays: [played],
      ambitionable: [{ high: 5, low: 3 }],
      declared: [],
    }
    const c = advance(
      stoppable(state),
      { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' },
      terminal,
    ).continue
    const offered = labels(c).filter((l) => l.includes('Galactic Bards') && l.startsWith('Declare'))
    expect(offered.length).toBeGreaterThan(0)
    // Strength 4 maps to Warlord in the standard mapping; never everything.
    expect(offered.length).toBeLessThan(5)
  })

  it('is once per turn', () => {
    const state = {
      ...withCard2(fresh(), 'red', 'bc25'),
      roundPlays: [played],
      ambitionable: [{ high: 5, low: 3 }],
      declared: [],
      usedThisTurn: ['bc25'],
    }
    const c = advance(
      stoppable(state),
      { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' },
      terminal,
    ).continue
    expect(labels(c).join()).not.toMatch(/Galactic Bards/)
  })

  /*
   * The window is per **round**, not per chapter — "if an ambition has not been declared yet
   * this round" (printed text). This used to be one test, `is off once anyone has declared`,
   * pinning `declared.length === 0`: a chapter-wide gate that killed the card for every later
   * round the moment anyone declared, which is what made Bards look dead in real games.
   */
  it('is off once anyone has declared this round', () => {
    const base = withCard2(fresh(), 'red', 'bc25')
    const state = {
      ...base,
      roundPlays: [played],
      ambitionable: [{ high: 5, low: 3 }],
      declared: [{ ambition: 'Tycoon' as const, marker: { high: 9, low: 4 }, round: base.round }],
    }
    const c = advance(
      stoppable(state),
      { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' },
      terminal,
    ).continue
    expect(labels(c).join()).not.toMatch(/Galactic Bards/)
  })

  it('a declaration in an earlier round of the chapter does not close the window', () => {
    const base = withCard2(fresh(), 'red', 'bc25')
    expect(base.round).toBeGreaterThan(0) // the crafted declaration below is genuinely earlier
    const state = {
      ...base,
      roundPlays: [played],
      ambitionable: [{ high: 5, low: 3 }],
      declared: [{ ambition: 'Tycoon' as const, marker: { high: 9, low: 4 }, round: base.round - 1 }],
    }
    const c = advance(
      stoppable(state),
      { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' },
      terminal,
    ).continue
    const offered = labels(c).filter((l) => l.includes('Galactic Bards') && l.startsWith('Declare'))
    expect(offered.length).toBeGreaterThan(0)
  })

  it('a pivoted 7 offers every ambition, even after an earlier round declared one', () => {
    // The reported shape: pivot a 7 mid-chapter, an ambition already on the track from an
    // earlier round. FAQ: "For '7' action cards, you may declare any ambition."
    const base = withCard2(fresh(), 'red', 'bc25')
    const state = {
      ...base,
      roundPlays: [{ faction: 'red' as const, cardId: 'Aggression-7', kind: 'pivot' as const }],
      ambitionable: [{ high: 5, low: 3 }],
      declared: [{ ambition: 'Tycoon' as const, marker: { high: 9, low: 4 }, round: base.round - 1 }],
    }
    const c = advance(
      stoppable(state),
      { type: 'turn/check-seize', faction: 'red', pips: 1, suit: 'Construction' },
      terminal,
    ).continue
    const offered = labels(c).filter((l) => l.includes('Galactic Bards') && l.startsWith('Declare'))
    expect(offered.length).toBe(5)
  })
})

describe('Galactic Bards follows a Surpass or a Pivot, not a Copy (bc25)', () => {
  /*
   * "When you Surpass or Pivot, before taking any actions, you may declare the ambition on your
   * played card if an ambition has not been declared yet this round. Do not place the zero
   * marker."
   *
   * The offer read the played card and never how it was played, so a Copy was offered it too,
   * though a Copy is played face down and the card does not name it. A game begun before
   * `BARDS_SURPASS_OR_PIVOT_FROM` keeps the old offer, so a journal that answered it replays.
   */

  /** Red leads Construction-3; yellow holds Galactic Bards and plays `play` off its hand. */
  function followed(play: Action, rulesVersion = RULES_VERSION): RuleResult {
    let state = startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1, rulesVersion }, registry).state
    // Yellow's hand: the card it plays, and a spare it could discard to seize.
    let cards = moveAll(state.cards, [...contentsOf(state.cards, CardLocation.hand('yellow'))], CardLocation.discard())
    cards = move(cards, 'Construction-3', CardLocation.hand('red'))
    for (const id of [play['card'] as string, 'Administration-2']) cards = move(cards, id, CardLocation.hand('yellow'))
    state = withCard2({ ...state, cards, initiativeOrder: [...THREE], current: 'red' }, 'yellow', 'bc25')
    const led = advance(state, { type: 'turn/lead', faction: 'red', card: 'Construction-3', suit: 'Construction' }, registry)
    return advance(led.state, play, registry)
  }

  const bards = (r: RuleResult): string[] =>
    labels(r.continue).filter((l) => l.includes('Galactic Bards') && l.startsWith('Declare'))

  it('a Surpass is offered the ambition on its card, and declaring places no zero marker', () => {
    const out = followed({ type: 'turn/surpass', faction: 'yellow', card: 'Construction-5' })
    expect(out.state.rulesVersion).toBeGreaterThanOrEqual(BARDS_SURPASS_OR_PIVOT_FROM)
    expect(bards(out)).toEqual(['Declare Keeper with Galactic Bards'])

    if (out.continue.kind !== 'ask') throw new Error('expected an ask')
    const declare = out.continue.actions.find((a) => a.type === 'turn/bards-declare')!
    const after = advance(out.state, declare, registry).state
    expect(after.declared.map((d) => d.ambition)).toEqual(['Keeper'])
    expect(after.lead?.zeroed).toBe(false)
  })

  it('a Pivot is offered the ambition on its card', () => {
    const out = followed({ type: 'turn/pivot', faction: 'yellow', card: 'Aggression-4', suit: 'Aggression' })
    expect(bards(out)).toEqual(['Declare Warlord with Galactic Bards'])
  })

  it('a Copy is not, and goes on to the seize', () => {
    const out = followed({ type: 'turn/copy', faction: 'yellow', card: 'Aggression-4' })
    expect(bards(out)).toEqual([])
    expect(labels(out.continue)).toContain('Seize by discarding Administration-2')
  })

  it('a game begun under the rules before is still offered it after a Copy', () => {
    const out = followed({ type: 'turn/copy', faction: 'yellow', card: 'Aggression-4' }, BARDS_SURPASS_OR_PIVOT_FROM - 1)
    expect(bards(out)).toEqual(['Declare Warlord with Galactic Bards'])
  })
})

describe('Guild Prelude abilities — the card is the cost', () => {
  it('Relic Fence trades a resource for a Relic and KEEPS itself', () => {
    // This test used to assert the card discarded itself — the docs/20 A4 defect, pinned as if
    // it were the rule. The card reads "Once per turn, you may discard 1 resource": the resource
    // is the whole cost.
    const state = onlyHolding(withCard2(fresh(), 'red', 'bc24'), 'red', 'Fuel', 1)
    const cap = slotsOf(state, 'red')
    const step = advance(
      stoppable(state),
      {
        type: 'turn/prelude-guild',
        faction: 'red',
        ability: 'relic-fence',
        card: 'bc24',
        spend: 'Fuel',
        suit: 'Aggression',
        pips: 1,
      },
      terminal,
    )
    expect(countResource(step.state.resources, cap, 'Relic')).toBe(1)
    expect(countResource(step.state.resources, cap, 'Fuel')).toBe(0)
    expect(securedCards(step.state, 'red')).toContain('bc24')
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).not.toContain('bc24')
  })

  it('Silver Tongues steals a resource, and Sworn Guardians blocks it', () => {
    let state = withCard2(fresh(), 'red', 'bc20')
    const offers = guildPreludes(state, 'red')
    expect(offers.some((o) => o.kind === 'silver-tongues-resource')).toBe(true)

    state = withCard2(state, 'yellow', 'bc22')
    const guarded = guildPreludes(state, 'red')
    expect(
      guarded.some((o) => o.kind === 'silver-tongues-resource' && o.rival === 'yellow'),
    ).toBe(false)
  })

  it('Silver Tongues cannot steal a protected Guild card (campaign rulebook p27)', () => {
    // Yellow holds Mining Interest and Parade Fleets, a Fate card with an X for its raid cost.
    const state = withCard2(withCard2(withCard2(fresh(), 'red', 'bc20'), 'yellow', 'bc02'), 'yellow', PARADE_FLEETS)
    expect(isProtected(PARADE_FLEETS)).toBe(true)
    expect(isProtected('bc02')).toBe(false)
    const stolen = guildPreludes(state, 'red')
      .filter((o) => o.kind === 'silver-tongues-card' && o.rival === 'yellow')
      .map((o) => (o as { stolen: string }).stolen)
    expect(stolen).toEqual(['bc02'])
  })

  it('Farseers opens a picker: any number of discards, drawn +1 from the discard bottom', () => {
    /*
     * "Discard this and any number of cards from your hand. Draw the same number (including
     * Farseers) from the bottom of the action discard pile." This test used to pin the docs/20
     * A3 defect — forced whole-hand, deck-top draws, one too few. The FAQ example is the spec:
     * discarded 2 plus Farseers, draw 3. Discarded picks are shuffled before placing (the FAQ's
     * discard-order ruling), and the draws come off the same pile's bottom.
     */
    let state = withCard2(fresh(), 'red', 'bc17')
    // Seed a known discard bottom so the first draw is predictable.
    const yHand = contentsOf(state.cards, CardLocation.hand('yellow'))
    const seedBottom = yHand[0]!
    state = { ...state, cards: move(state.cards, seedBottom, CardLocation.discard()) }
    const before = contentsOf(state.cards, CardLocation.hand('red'))

    const opened = advance(
      stoppable(state),
      { type: 'turn/prelude-guild', faction: 'red', ability: 'farseers', card: 'bc17', suit: 'Aggression', pips: 1 },
      terminal,
    )
    // The card is spent, and a picker is asked rather than the hand being swept.
    expect(contentsOf(opened.state.courtCards, CourtPile.discard())).toContain('bc17')
    expect(contentsOf(opened.state.cards, CardLocation.hand('red'))).toEqual(before)
    const ask1 = opened.continue
    if (ask1.kind !== 'ask') throw new Error('expected the picker')
    expect(ask1.actions.some((a) => a.type === 'turn/farseers-done')).toBe(true)

    // Pick two cards, then Done: the FAQ example — draw 2 + 1 = 3.
    const pickA = ask1.actions.find((a) => a.type === 'turn/farseers-pick')!
    const step2 = advance(opened.state, pickA, registry)
    const ask2 = step2.continue
    if (ask2.kind !== 'ask') throw new Error('expected the second pick')
    const pickB = ask2.actions.find((a) => a.type === 'turn/farseers-pick')!
    const step3 = advance(step2.state, pickB, registry)
    const ask3 = step3.continue
    if (ask3.kind !== 'ask') throw new Error('expected the done ask')
    const done = ask3.actions.find((a) => a.type === 'turn/farseers-done')!
    expect(String(done['label'])).toContain('draw 3')
    const final = advance(step3.state, done, registry)

    const after = contentsOf(final.state.cards, CardLocation.hand('red'))
    // Two out, three in: net +1 — and the seeded bottom card must be among the draws.
    expect(after).toHaveLength(before.length + 1)
    expect(after).toContain(seedBottom)
    expect(final.state.log.some((l) => /discarded 2 card\(s\) and drew 3 from the bottom/.test(l))).toBe(true)
  })

  it('Farseers with zero discards still draws 1 — the FAQ boundary', () => {
    let state = withCard2(fresh(), 'red', 'bc17')
    // The chapter's undealt remainder already sits in the discard (docs/22); empty it so the
    // seeded card is unambiguously the pile's bottom.
    for (const id of [...contentsOf(state.cards, CardLocation.discard())]) {
      state = { ...state, cards: move(state.cards, id, CardLocation.deck()) }
    }
    const yHand = contentsOf(state.cards, CardLocation.hand('yellow'))
    const seedBottom = yHand[0]!
    state = { ...state, cards: move(state.cards, seedBottom, CardLocation.discard()) }
    const before = contentsOf(state.cards, CardLocation.hand('red')).length

    const opened = advance(
      stoppable(state),
      { type: 'turn/prelude-guild', faction: 'red', ability: 'farseers', card: 'bc17', suit: 'Aggression', pips: 1 },
      terminal,
    )
    const ask1 = opened.continue
    if (ask1.kind !== 'ask') throw new Error('expected the picker')
    const done = ask1.actions.find((a) => a.type === 'turn/farseers-done')!
    expect(String(done['label'])).toContain('draw 1')
    const final = advance(opened.state, done, registry)
    expect(contentsOf(final.state.cards, CardLocation.hand('red'))).toHaveLength(before + 1)
    expect(contentsOf(final.state.cards, CardLocation.hand('red'))).toContain(seedBottom)
  })
})

// --- Prelude "discard this to…" abilities -----------------------------------

const preludeGuild = (state: GameState, extra: Record<string, unknown>) =>
  advance(
    stoppable(state),
    { type: 'turn/prelude-guild', faction: 'red', suit: 'Aggression', pips: 1, ...extra },
    terminal,
  )

describe('Prelude discard abilities', () => {
  it('Mining Interest fills every open slot with Material', () => {
    const state = stripSlots(withCard2(fresh(), 'red', 'bc02'), 'red')
    const cap = slotsOf(state, 'red')
    expect(countResource(state.resources, cap, 'Material')).toBe(0)

    const step = preludeGuild(state, { ability: 'fill-slots', card: 'bc02', resource: 'Material' })
    expect(countResource(step.state.resources, cap, 'Material')).toBe(cap.length)
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain('bc02')
  })

  it('…and steals instead once the supply runs dry', () => {
    let state = stripSlots(withCard2(fresh(), 'red', 'bc02'), 'red')
    // Drain the Material supply into blue, leaving one there to be taken.
    const bCap = slotsOf(state, 'blue')
    state = stripSlots(state, 'blue')
    let resources = state.resources
    for (const t of [...contentsOf(resources, 'supply:Material')]) {
      resources = { ...resources, ...(() => {
        const contents = new Map(resources.contents)
        const at = new Map(resources.at)
        contents.set('supply:Material', (contents.get('supply:Material') ?? []).filter((x) => x !== t))
        contents.set('scrap', [...(contents.get('scrap') ?? []), t])
        at.set(t, 'scrap')
        return { contents, at }
      })() }
    }
    state = { ...state, resources }
    state = { ...state, resources: gain(state.resources, bCap, 'Material').tracker }
    // Put one Material back in blue's hands by moving it from scrap.
    const scrapped = contentsOf(state.resources, 'scrap')[0]!
    {
      const contents = new Map(state.resources.contents)
      const at = new Map(state.resources.at)
      contents.set('scrap', (contents.get('scrap') ?? []).filter((x) => x !== scrapped))
      contents.set('cityslot:blue:0', [...(contents.get('cityslot:blue:0') ?? []), scrapped])
      at.set(scrapped, 'cityslot:blue:0')
      state = { ...state, resources: { ...state.resources, contents, at } }
    }
    expect(contentsOf(state.resources, 'supply:Material')).toHaveLength(0)
    expect(countResource(state.resources, bCap, 'Material')).toBeGreaterThan(0)

    const step = preludeGuild(state, { ability: 'fill-slots', card: 'bc02', resource: 'Material' })
    const rCap = slotsOf(step.state, 'red')
    expect(countResource(step.state.resources, rCap, 'Material')).toBeGreaterThan(0)
    expect(step.state.log.at(-1)).toMatch(/stealing/)
  })

  it("…but not from a rival whose Keeper's Trust bars it", () => {
    // The supply is dry, red already has a Material, and blue holds the only other one.
    let state = withCard2(fresh(), 'red', 'bc02')
    for (const f of THREE) state = stripSlots(state, f)
    const contents = new Map(state.resources.contents)
    const at = new Map(state.resources.at)
    const [mine, theirs, ...rest] = contents.get('supply:Material') ?? []
    contents.set('supply:Material', [])
    contents.set('scrap', rest)
    contents.set('cityslot:red:0', [mine!])
    contents.set('cityslot:blue:0', [theirs!])
    for (const t of rest) at.set(t, 'scrap')
    at.set(mine!, 'cityslot:red:0')
    at.set(theirs!, 'cityslot:blue:0')
    state = { ...state, resources: { ...state.resources, contents, at } }
    const trusted: GameState = {
      ...state,
      lores: { ...state.lores, blue: ['lore21'] },
      declared: [...state.declared, { ambition: 'Keeper', marker: { high: 6, low: 3 }, round: 0 }],
    }

    const fill = { ability: 'fill-slots', card: 'bc02', resource: 'Material' }
    const kept = preludeGuild(trusted, fill)
    expect(countResource(kept.state.resources, slotsOf(kept.state, 'blue'), 'Material')).toBe(1)
    expect(countResource(kept.state.resources, slotsOf(kept.state, 'red'), 'Material')).toBe(1)
    expect(kept.state.log.at(-1)).not.toMatch(/stealing/)

    const taken = preludeGuild(state, fill)
    expect(countResource(taken.state.resources, slotsOf(taken.state, 'blue'), 'Material')).toBe(0)
    expect(taken.state.log.at(-1)).toMatch(/stealing 1/)
  })

  describe('an Interest with the supply out, from version 61', () => {
    /** Red with Mining Interest and every slot open. The rivals hold all of it but `supply`. */
    function dry(held: { readonly yellow: number; readonly blue: number }, supply = 0): GameState {
      let state = withCard2(fresh(), 'red', 'bc02')
      for (const f of THREE) state = stripSlots(state, f)
      let { resources } = state
      const tokens = [...supplyOf(resources, 'Material')]
      for (const f of ['yellow', 'blue'] as const) {
        const slots = slotsOf(state, f)
        for (let i = 0; i < held[f]; i++) resources = move(resources, tokens.shift()!, slots[i]!)
      }
      resources = register(resources, 'aside')
      for (const token of tokens.slice(supply)) resources = move(resources, token, 'aside')
      return { ...state, resources, rulesVersion: RULES_VERSION }
    }
    const filled = (state: GameState) => preludeGuild(state, { ability: 'fill-slots', card: 'bc02', resource: 'Material' })
    const has = (state: GameState, f: FactionId): number => countResource(state.resources, slotsOf(state, f), 'Material')
    const steals = (r: RuleResult): readonly Action[] =>
      r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'turn/interest-steal') : []
    const from = (r: RuleResult, rival: FactionId): RuleResult =>
      advance(r.state, steals(r).find((a) => a['rival'] === rival)!, terminal)

    it('asks whom, one resource at a time, with no way to pass', () => {
      const asked = filled(dry({ yellow: 1, blue: 2 }))
      expect(asked.continue).toMatchObject({ kind: 'ask', faction: 'red', prompt: 'Steal Material from whom?' })
      expect(labels(asked.continue)).toEqual(['Steal Material from yellow', 'Steal Material from blue'])
      // The card is spent first, whatever is taken.
      expect(contentsOf(asked.state.courtCards, CourtPile.discard())).toContain('bc02')
      const one = from(asked, 'blue')
      expect([has(one.state, 'red'), has(one.state, 'yellow'), has(one.state, 'blue')]).toEqual([1, 1, 1])
      expect(one.state.log).toContain('red stole Material from blue (Mining Interest)')
      expect(steals(one)).toHaveLength(2)
    })

    it('takes from the only rival with any unasked, and stops when nobody has more', () => {
      const alone = filled(dry({ yellow: 0, blue: 1 }))
      expect(steals(alone)).toEqual([])
      expect([has(alone.state, 'red'), has(alone.state, 'blue')]).toEqual([1, 0])
      // With one each, the last is taken with nothing to ask.
      const last = from(filled(dry({ yellow: 1, blue: 1 })), 'yellow')
      expect(steals(last)).toEqual([])
      expect([has(last.state, 'red'), has(last.state, 'yellow'), has(last.state, 'blue')]).toEqual([2, 0, 0])
    })

    it('fills from the supply before it steals, and only as many slots as are open', () => {
      const state = dry({ yellow: 1, blue: 1 }, 1)
      const open = slotsOf(state, 'red').length
      const asked = filled(state)
      expect([has(asked.state, 'red'), steals(asked).length]).toEqual([1, 2])
      expect(asked.state.log).toContain('red discarded Mining Interest — filled 1 slot(s) with Material')
      const full = filled(dry({ yellow: 1, blue: 1 }, open))
      expect([has(full.state, 'red'), steals(full).length]).toEqual([open, 0])
    })

    it('refuses a rival it cannot steal from', () => {
      const guarded = withCard2(dry({ yellow: 1, blue: 1 }), 'yellow', 'bc22')
      const r = filled(guarded)
      expect(steals(r)).toEqual([])
      expect([has(r.state, 'yellow'), has(r.state, 'blue')]).toEqual([1, 0])
      const forced = { type: 'turn/interest-steal', faction: 'red', card: 'bc02', resource: 'Material', rival: 'yellow', then: STOP }
      expect(() => advance(stoppable(guarded), forced, terminal)).toThrow(/cannot steal/)
    })

    it('asks nothing in an older game, which takes from the first in seating order', () => {
      const old = filled({ ...dry({ yellow: 1, blue: 2 }), rulesVersion: 60 })
      const open = slotsOf(old.state, 'red').length
      expect(steals(old)).toEqual([])
      expect(old.state.log).toContain(`red discarded Mining Interest — filled 0 slot(s) with Material, stealing ${open}`)
      expect([has(old.state, 'yellow'), has(old.state, 'blue')]).toEqual([0, 3 - open])
    })
  })

  it('a Cartel takes its one resource off a rival', () => {
    let state = withCard2(fresh(), 'red', 'bc03')
    state = stripSlots(state, 'red')
    const bCap = slotsOf(state, 'blue')
    state = stripSlots(state, 'blue')
    state = { ...state, resources: gain(state.resources, bCap, 'Material').tracker }

    const step = preludeGuild(state, {
      ability: 'cartel',
      card: 'bc03',
      rival: 'blue',
      resource: 'Material',
    })
    expect(countResource(step.state.resources, bCap, 'Material')).toBe(0)
    expect(
      countResource(step.state.resources, slotsOf(step.state, 'red'), 'Material'),
    ).toBe(1)
  })

  it('a Union sets the taken card aside, and the round end delivers it (docs/20 B1)', () => {
    // Pick the Union to match a card yellow actually holds, so this never silently skips.
    const base = fresh()
    const card = contentsOf(base.cards, CardLocation.hand('yellow'))[0]!
    const suit = parseCardId(card).suit
    const union = Object.entries(UNION_SUITS).find(([, s]) => s === suit)![0]

    let state = withCard2(base, 'red', union)
    // Yellow played it face up this round (a Pivot) — the play record is what the offer reads.
    state = {
      ...state,
      cards: move(state.cards, card, CardLocation.played('yellow')),
      roundPlays: [...state.roundPlays, { faction: 'yellow', cardId: card, kind: 'pivot' as const }],
    }

    // It must be on offer, not just performable.
    expect(guildPreludes(state, 'red').some((g) => g.kind === 'take-played' && g.taken === card)).toBe(
      true,
    )

    const step = preludeGuild(state, {
      ability: 'take-played',
      card: union,
      taken: card,
      from: 'yellow',
    })
    /*
     * "When the round ends, draw that card into your hand" — officially ruled to mean after all
     * players have finished their turns. This test used to assert straight-to-hand, the docs/20
     * B1 divergence: a card in hand this round can fund a seize and counts publicly.
     */
    expect(contentsOf(step.state.cards, CardLocation.hand('red'))).not.toContain(card)
    expect(contentsOf(step.state.cards, CardLocation.pending('red'))).toContain(card)
    expect(contentsOf(step.state.cards, CardLocation.played('yellow'))).not.toContain(card)

    const delivered = advance(step.state, { type: 'round/end' }, registry)
    expect(contentsOf(delivered.state.cards, CardLocation.hand('red'))).toContain(card)
    expect(contentsOf(delivered.state.cards, CardLocation.pending('red'))).toHaveLength(0)
    expect(delivered.state.log.some((l) => /held by a Union/.test(l))).toBe(true)
  })

  it('a Union cannot take a card played face down (a Copy), only a face-up play (docs/22)', () => {
    /*
     * "You may place this card next to a **face-up** played X card." 5.2.2: "Copy. Play any
     * action card face down." The offer used to read the played pile alone and took Copies.
     */
    const base = fresh()
    const card = contentsOf(base.cards, CardLocation.hand('yellow'))[0]!
    const suit = parseCardId(card).suit
    const union = Object.entries(UNION_SUITS).find(([, s]) => s === suit)![0]
    const held = withCard2(base, 'red', union)
    const playedAs = (kind: 'lead' | 'surpass' | 'copy' | 'pivot'): GameState => ({
      ...held,
      cards: move(held.cards, card, CardLocation.played('yellow')),
      roundPlays: [{ faction: 'yellow', cardId: card, kind }],
    })
    const offered = (s: GameState): boolean =>
      guildPreludes(s, 'red').some((g) => g.kind === 'take-played' && g.taken === card)
    expect(offered(playedAs('copy'))).toBe(false)
    expect(offered(playedAs('lead'))).toBe(true)
    expect(offered(playedAs('surpass'))).toBe(true)
    expect(offered(playedAs('pivot'))).toBe(true)
  })

  it("a Union cannot reach back to an earlier round's play — the round end discards it (docs/22)", () => {
    /*
     * 5.4.1: "Discard all played action cards ... into the action discard pile" at every round
     * end. The played piles used to persist for the whole chapter, so a Union could take any
     * card anyone had played since the chapter began.
     */
    const base = fresh()
    const card = contentsOf(base.cards, CardLocation.hand('yellow'))[0]!
    const suit = parseCardId(card).suit
    const union = Object.entries(UNION_SUITS).find(([, s]) => s === suit)![0]
    let state = withCard2(base, 'red', union)
    state = {
      ...state,
      cards: move(state.cards, card, CardLocation.played('yellow')),
      roundPlays: [{ faction: 'yellow', cardId: card, kind: 'pivot' as const }],
    }
    expect(guildPreludes(state, 'red').some((g) => g.kind === 'take-played')).toBe(true)

    const next = advance(state, { type: 'round/end' }, registry).state
    expect(contentsOf(next.cards, CardLocation.played('yellow'))).toHaveLength(0)
    expect(contentsOf(next.cards, CardLocation.discard())).toContain(card)
    expect(guildPreludes(next, 'red').some((g) => g.kind === 'take-played')).toBe(false)
  })

  it('Gatekeepers puts a ship on every gate', () => {
    const state = withCard2(fresh(), 'red', 'bc08')
    const gates = state.board.systems.filter((s) => systemInfo(s).isGate)
    expect(gates.length).toBeGreaterThan(0)

    const step = preludeGuild(state, { ability: 'gates', card: 'bc08' })
    for (const g of gates) {
      expect(
        contentsOf(step.state.figures, Location.system(g)).filter((id) => id.startsWith('red/Ship/')).length,
        g,
      ).toBeGreaterThan(0)
    }
    // With a ship for every gate there is nothing to decide, so no gates picker appears.
    expect(
      step.continue.kind === 'ask' &&
        step.continue.actions.some((a) => a.type === 'turn/gates-place'),
    ).toBe(false)
  })

  it('Gatekeepers on a short reserve asks which gates get the ships (docs/20 B3)', () => {
    /*
     * "Place 1 ship in each gate" does not cover a reserve smaller than the gate count. The
     * engine used to fill gates in board-definition order — an accident of data layout — while
     * its own Mass Uprising docblock reasons the identical shortage out to "the player's
     * choice". The picker is that choice; the card is spent before it, not by it.
     */
    let state = withCard2(fresh(), 'red', 'bc08')
    const gates = state.board.systems.filter((s) => systemInfo(s).isGate)
    expect(gates.length).toBeGreaterThan(2)
    // Leave exactly two ships in reserve — fewer than the gates.
    const reserve = contentsOf(state.figures, Location.reserve('red')).filter((id) =>
      id.startsWith('red/Ship/'),
    )
    let figures = state.figures
    for (const id of reserve.slice(2)) figures = move(figures, id, Location.trophies('blue'))
    state = { ...state, figures }
    const shipsAt = (s: GameState, g: string) =>
      contentsOf(s.figures, Location.system(g)).filter((id) => id.startsWith('red/Ship/')).length
    const before = new Map(gates.map((g) => [g, shipsAt(state, g)]))

    const step = preludeGuild(state, { ability: 'gates', card: 'bc08' })
    const ask1 = step.continue
    if (ask1.kind !== 'ask') throw new Error('expected the gates picker')
    expect(ask1.actions.every((a) => a.type === 'turn/gates-place')).toBe(true)
    expect(ask1.actions.map((a) => a['system'])).toEqual(gates)
    // The card is already spent — the picker decides placement, it is not a way out.
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain('bc08')

    // Choose the LAST gate first: board order must not decide.
    const last = gates.at(-1)!
    const placedOne = advance(step.state, ask1.actions.at(-1)!, terminal)
    expect(shipsAt(placedOne.state, last)).toBe(before.get(last)! + 1)

    // The second ask excludes the gate already given a ship — "1 ship in EACH gate".
    const ask2 = placedOne.continue
    if (ask2.kind !== 'ask') throw new Error('expected the picker to re-ask')
    expect(ask2.actions.map((a) => a['system'])).toEqual(gates.slice(0, -1))

    const first = gates[0]!
    const placedTwo = advance(placedOne.state, ask2.actions[0]!, terminal)
    expect(shipsAt(placedTwo.state, first)).toBe(before.get(first)! + 1)
    // Reserve empty: the picker ends, and the middle gate got nothing.
    expect(
      placedTwo.continue.kind === 'ask' &&
        placedTwo.continue.actions.some((a) => a.type === 'turn/gates-place'),
    ).toBe(false)
    for (const g of gates.slice(1, -1)) expect(shipsAt(placedTwo.state, g)).toBe(before.get(g)!)
  })

  it('a ship-placer with the system inside the action still places directly (old journals)', () => {
    /*
     * The offer no longer carries a system — it is picked on the map — but journals recorded
     * before that change do. The dispatch keeps the direct path so those saves replay unchanged.
     */
    const state = withCard2(fresh(), 'red', 'bc13')
    const system = state.board.systems[0]!
    const before = contentsOf(state.figures, Location.system(system)).filter((id) =>
      id.startsWith('red/Ship/'),
    ).length

    const step = preludeGuild(state, { ability: 'ships', card: 'bc13', system })
    expect(
      contentsOf(step.state.figures, Location.system(system)).filter((id) => id.startsWith('red/Ship/')),
    ).toHaveLength(before + 3)
  })

  it('a ship-placer asks for the system on the map, controlled systems only', () => {
    /*
     * "Place 3 ships in a system you control" — the offer is one per card, and the system is a
     * `turn/ships-place` ask over exactly the controlled systems (the docs/20 B3 pattern),
     * replacing a pane button per card × system.
     */
    const state = withCard2(fresh(), 'red', 'bc13')
    const offers = guildPreludes(state, 'red').filter((g) => g.kind === 'ships')
    expect(offers).toHaveLength(1)
    expect('system' in offers[0]!).toBe(false)

    const ruled = state.board.systems.filter((s) => rules(state, 'red', s))
    expect(ruled.length).toBeGreaterThan(0)
    const shipsAt = (s: GameState, sys: string) =>
      contentsOf(s.figures, Location.system(sys)).filter((id) => id.startsWith('red/Ship/')).length

    const step = preludeGuild(state, { ability: 'ships', card: 'bc13' })
    const ask = step.continue
    if (ask.kind !== 'ask') throw new Error('expected the placement ask')
    expect(ask.actions.every((a) => a.type === 'turn/ships-place')).toBe(true)
    expect(ask.actions.map((a) => a['system'])).toEqual(ruled)
    // The card is already spent — the ask decides placement, it is not a way out.
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain('bc13')

    // Choose the LAST controlled system: board order must not decide.
    const target = ruled.at(-1)!
    const before = shipsAt(step.state, target)
    const placed = advance(step.state, ask.actions.at(-1)!, terminal)
    expect(shipsAt(placed.state, target)).toBe(before + 3)
    expect(placed.state.log.some((l) => l === `red placed 3 ships in ${target}`)).toBe(true)
    // One click placed the whole group, so no further placement ask.
    expect(
      placed.continue.kind === 'ask' &&
        placed.continue.actions.some((a) => a.type === 'turn/ships-place'),
    ).toBe(false)
  })

  it('a ship-placer on a short reserve places what remains', () => {
    let state = withCard2(fresh(), 'red', 'bc13')
    const reserve = contentsOf(state.figures, Location.reserve('red')).filter((id) =>
      id.startsWith('red/Ship/'),
    )
    let figures = state.figures
    for (const id of reserve.slice(2)) figures = move(figures, id, Location.trophies('blue'))
    state = { ...state, figures }

    const step = preludeGuild(state, { ability: 'ships', card: 'bc13' })
    const ask = step.continue
    if (ask.kind !== 'ask') throw new Error('expected the placement ask')
    expect(String(ask.actions[0]!['label'])).toContain('Place 2 ships')
    const target = String(ask.actions[0]!['system'])
    const before = contentsOf(step.state.figures, Location.system(target)).filter((id) =>
      id.startsWith('red/Ship/'),
    ).length
    const placed = advance(step.state, ask.actions[0]!, terminal)
    expect(
      contentsOf(placed.state.figures, Location.system(target)).filter((id) =>
        id.startsWith('red/Ship/'),
      ),
    ).toHaveLength(before + 2)
  })

  it('Elder Broker gains one each of Material, Fuel and Weapon', () => {
    const state = stripSlots(withCard2(fresh(), 'red', 'bc23'), 'red')
    const cap = slotsOf(state, 'red')
    const step = preludeGuild(state, { ability: 'gain-three', card: 'bc23' })
    let total = 0
    for (const r of ['Material', 'Fuel', 'Weapon'] as const) {
      total += countResource(step.state.resources, cap, r)
    }
    expect(total).toBe(Math.min(3, cap.length))
  })

  it('every one of them discards its own card', () => {
    for (const [card, extra] of [
      ['bc02', { ability: 'fill-slots', resource: 'Material' }],
      ['bc08', { ability: 'gates' }],
      ['bc23', { ability: 'gain-three' }],
    ] as const) {
      const state = withCard2(fresh(), 'red', card)
      const step = preludeGuild(state, { card, ...extra })
      expect(contentsOf(step.state.courtCards, CourtPile.discard()), card).toContain(card)
      expect(contentsOf(step.state.courtCards, CourtPile.secured('red')), card).not.toContain(card)
    }
  })
})

describe("the Cartels' supply clauses (bc03 / bc06)", () => {
  /*
   * The printed cards: "You keep the <Fuel/Material> supply on here. (You add it to Tycoon but
   * can't spend it.) After scoring, Rivals discard all <Fuel/Material>." — docs/13. Only the
   * Prelude steal was implemented for a long time; these pin the other two clauses.
   */

  it("the holder counts the entire supply toward Tycoon; a rival doesn't", () => {
    let state = withCard2(fresh(), 'red', 'bc06')
    state = stripSlots(state, 'red')
    const supply = supplyOf(state.resources, 'Fuel').length
    expect(supply).toBeGreaterThan(0)
    // Red holds no tokens: its Tycoon count is the card's own Fuel-suit icon plus the whole supply.
    expect(metric(state, 'red', 'Tycoon')).toBe(1 + supply)
    // Blue's count is whatever it holds — the supply claim is the holder's alone.
    const blueBefore = metric(stripSlots(fresh(), 'blue'), 'blue', 'Tycoon')
    expect(metric(stripSlots(state, 'blue'), 'blue', 'Tycoon')).toBe(blueBefore)
  })

  it('holding both Cartels claims both supplies', () => {
    let state = withCard2(withCard2(fresh(), 'red', 'bc06'), 'red', 'bc03')
    state = stripSlots(state, 'red')
    const fuel = supplyOf(state.resources, 'Fuel').length
    const material = supplyOf(state.resources, 'Material').length
    // Two suit icons (one per card) plus both supplies.
    expect(metric(state, 'red', 'Tycoon')).toBe(2 + fuel + material)
  })

  it('after ANY scoring, rivals discard that resource — Tycoon undeclared', () => {
    /*
     * The timing pin. The card says "After scoring", with no Tycoon gate, and the recorded
     * decision (docs/13) is the verbatim reading: every chapter scoring while held. This stages a
     * KEEPER-only scoring, so a future "only when Tycoon scored" gate fails here by name.
     */
    let state = withCard2(fresh(), 'red', 'bc06')
    for (const f of ['red', 'yellow', 'blue'] as const) {
      state = stripSlots(state, f)
      state = { ...state, resources: gain(state.resources, slotsOf(state, f), 'Fuel').tracker }
    }
    const staged: GameState = {
      ...state,
      power: { red: 0, yellow: 0, blue: 0 },
      ambitions: ['Keeper'],
      declared: [{ ambition: 'Keeper', marker: { high: 6, low: 3 }, round: 0 }],
    }
    const after = advance(staged, { type: 'ambition/score' }, registry).state
    const fuelOf = (s: GameState, f: 'red' | 'yellow' | 'blue') =>
      countResource(s.resources, slotsOf(s, f), 'Fuel')
    expect(fuelOf(after, 'yellow')).toBe(0)
    expect(fuelOf(after, 'blue')).toBe(0)
    // The holder keeps its own Fuel — the card strips Rivals only.
    expect(fuelOf(after, 'red')).toBe(1)
    expect(after.log.filter((l) => /discarded 1 Fuel \(Fuel Cartel\)/.test(l))).toHaveLength(2)
    // The snowball: the discards land in the supply, which the holder counts from now on.
    expect(metric(after, 'red', 'Tycoon')).toBe(
      1 /* held token */ + 1 /* suit icon */ + supplyOf(after.resources, 'Fuel').length,
    )
  })

  it('two Cartels under two holders strip along their own resource only', () => {
    let state = withCard2(withCard2(fresh(), 'red', 'bc06'), 'yellow', 'bc03')
    for (const f of ['red', 'yellow'] as const) {
      state = stripSlots(state, f)
      let tracker = gain(state.resources, slotsOf(state, f), 'Fuel').tracker
      tracker = gain(tracker, slotsOf(state, f), 'Material').tracker
      state = { ...state, resources: tracker }
    }
    const staged: GameState = {
      ...state,
      power: { red: 0, yellow: 0, blue: 0 },
      ambitions: ['Keeper'],
      declared: [{ ambition: 'Keeper', marker: { high: 6, low: 3 }, round: 0 }],
    }
    const after = advance(staged, { type: 'ambition/score' }, registry).state
    const count = (f: 'red' | 'yellow', r: Resource) =>
      countResource(after.resources, slotsOf(after, f), r)
    // Red holds the Fuel Cartel: keeps Fuel, loses Material to yellow's Material Cartel.
    expect(count('red', 'Fuel')).toBe(1)
    expect(count('red', 'Material')).toBe(0)
    // Yellow holds the Material Cartel: keeps Material, loses Fuel to red's Fuel Cartel.
    expect(count('yellow', 'Material')).toBe(1)
    expect(count('yellow', 'Fuel')).toBe(0)
  })
})

describe('Relic Fence keeps itself (bc24, docs/20 A4)', () => {
  /*
   * "Prelude: Once per turn, you may discard 1 resource to gain 1 Relic." The resource is the
   * whole cost — the audit found the generic guild-prelude `spent` helper burning the card, which
   * turned a reusable once-per-turn engine into a one-shot.
   */
  function fenced(): GameState {
    let state = withCard2(fresh(), 'red', 'bc24')
    state = stripSlots(state, 'red')
    state = { ...state, resources: gain(state.resources, slotsOf(state, 'red'), 'Material').tracker }
    return state
  }

  it('gains the Relic, keeps the card, and marks the turn', () => {
    const state = fenced()
    const step = preludeGuild(state, { ability: 'relic-fence', card: 'bc24', spend: 'Material' })
    expect(countResource(step.state.resources, slotsOf(step.state, 'red'), 'Relic')).toBe(1)
    expect(securedCards(step.state, 'red')).toContain('bc24')
    expect(step.state.usedThisTurn).toContain('bc24')
    expect(step.state.log.at(-1)).toMatch(/traded Material for a Relic \(Relic Fence\)/)
  })

  it('is not offered again in the same turn, and returns next turn', () => {
    const state = { ...fenced(), usedThisTurn: ['bc24'] }
    const offers = guildPreludes(state, 'red')
    expect(offers.some((o) => o.kind === 'relic-fence')).toBe(false)
    const nextTurn = { ...state, usedThisTurn: [] }
    expect(guildPreludes(nextTurn, 'red').some((o) => o.kind === 'relic-fence')).toBe(true)
  })
})

describe("usedThisTurn resets at end of turn (the Bards' once-per-game bug, docs/20 A4)", () => {
  it('performEndTurn clears the per-turn card uses', () => {
    /*
     * Found while fixing Relic Fence: the per-turn reset list in performEndTurn never included
     * usedThisTurn, so Galactic Bards' "once per turn" was once per game. Pinned via the reset
     * itself: a state carrying uses must leave turn/end without them.
     */
    const base = fresh()
    const marked: GameState = { ...base, usedThisTurn: ['bc25', 'bc24'] }
    const after = advance(marked, { type: 'turn/end', faction: 'red' }, registry)
    expect(after.state.usedThisTurn).toEqual([])
  })
})

describe('the Interests do NOT ride on Build (bc02/bc09)', () => {
  /*
   * "Manufacture (Build): Gain 1 Material." is rulebook §8.2 New Actions grammar — an action
   * taken INSTEAD of Build, already offered by the alt-action hook and pinned above ("Mining
   * Interest adds Manufacture to the Build menu"). docs/20 A2 briefly misread it as a modifier
   * and granted the resource on every ordinary Build as well; §8.3 reserves modifiers for bold
   * text, and HRF carries no such rider. These tests pin the reversion: an ordinary Build with
   * an Interest held banks nothing.
   */
  function buildInControlled(state: GameState, faction: 'red'): GameState {
    const system = state.board.systems.find((s) =>
      contentsOf(state.figures, Location.system(s)).some((id) => id.startsWith('red/')),
    )!
    return advance(
      state,
      { type: 'action/build', faction, piece: 'City', system, then: { type: 'turn/lead-main', faction } },
      registry,
    ).state
  }

  it('a held Mining Interest banks nothing on an ordinary Build', () => {
    let state = withCard2(fresh(), 'red', 'bc02')
    state = stripSlots(state, 'red')
    const after = buildInControlled(state, 'red')
    expect(countResource(after.resources, slotsOf(after, 'red'), 'Material')).toBe(0)
    expect(after.log.some((l) => /gained 1 Material \(Mining Interest\)/.test(l))).toBe(false)
  })

  it('a held Shipping Interest banks nothing on an ordinary Build', () => {
    let armed = withCard2(fresh(), 'red', 'bc09')
    armed = stripSlots(armed, 'red')
    const after = buildInControlled(armed, 'red')
    expect(countResource(after.resources, slotsOf(after, 'red'), 'Fuel')).toBe(0)
  })
})

describe("Farseers' declare-time peek (bc17, docs/20 A3)", () => {
  /*
   * "When you declare an ambition, look at a Rival's hand. You may swap 1 card with them." The
   * audit found this clause entirely absent. The look IS the ask — its options carry the rival's
   * cards — and the swap moves one card each way.
   */
  function declared(state: GameState) {
    return advance(
      { ...state, ambitionable: [{ high: 5, low: 3 }] },
      { type: 'ambition/declare', faction: 'red', ambition: 'Tycoon', suit: 'Aggression', pips: 2 },
      registry,
    )
  }

  it('offers the look after declaring, and the swap moves one card each way', () => {
    const state = withCard2(fresh(), 'red', 'bc17')
    const step = declared(state)
    const c = step.continue
    if (c.kind !== 'ask') throw new Error('expected the peek ask')
    const look = c.actions.find((a) => a.type === 'ambition/farseers-look')!
    expect(look).toBeDefined()

    const swapAsk = advance(step.state, look, registry)
    const c2 = swapAsk.continue
    if (c2.kind !== 'ask') throw new Error('expected the swap ask')
    const take = c2.actions.find((a) => a.type === 'ambition/farseers-take')!
    const their = take['their'] as string
    const rival = take['rival'] as FactionId

    const giveAsk = advance(swapAsk.state, take, registry)
    const c3 = giveAsk.continue
    if (c3.kind !== 'ask') throw new Error('expected the give ask')
    const give = c3.actions.find((a) => a.type === 'ambition/farseers-give')!
    const mine = give['mine'] as string

    const done = advance(giveAsk.state, give, registry)
    expect(contentsOf(done.state.cards, CardLocation.hand('red'))).toContain(their)
    expect(contentsOf(done.state.cards, CardLocation.hand(rival))).toContain(mine)
    expect(done.state.log.some((l) => /swapped a card with/.test(l))).toBe(true)
  })

  /** Red holding Farseers and no card, as after leading their last, looking at a rival's hand. */
  function lookingEmptyHanded() {
    const state = withCard2(fresh(), 'red', 'bc17')
    let cards = state.cards
    for (const id of contentsOf(cards, CardLocation.hand('red'))) cards = move(cards, id, CardLocation.discard())
    const step = declared({ ...state, cards })
    const look = step.continue.kind === 'ask' && step.continue.actions.find((a) => a.type === 'ambition/farseers-look')
    if (!look) throw new Error('expected the peek ask')
    return { rival: look['rival'] as FactionId, then: look['then'] as Action, looked: advance(step.state, look, registry) }
  }

  it('a declarer with no card may still look, and is not asked to swap', () => {
    const { rival, looked } = lookingEmptyHanded()
    if (looked.continue.kind !== 'ask') throw new Error('expected the look')
    expect(looked.continue.actions.map((a) => a.type)).toEqual(['ambition/farseers-skip'])
    // The look is what they came for, and no option carries it now.
    const theirs = contentsOf(looked.state.cards, CardLocation.hand(rival))
    expect(theirs.length).toBeGreaterThan(0)
    for (const card of theirs) expect(looked.continue.prompt).toContain(card)

    const on = advance(looked.state, looked.continue.actions[0]!, registry)
    if (on.continue.kind !== 'ask') throw new Error('expected the turn to go on')
    expect(on.continue.actions.length).toBeGreaterThan(0)
    expect(on.continue.actions.some((a) => a.type.startsWith('ambition/farseers'))).toBe(false)
  })

  it('a game stopped at the card they had not got goes on, with both hands as they were', () => {
    // The swap was offered to an empty hand, and the card to give back then had no options at all.
    const { rival, then, looked } = lookingEmptyHanded()
    const before = looked.state.cards
    const their = contentsOf(before, CardLocation.hand(rival))[0]!
    const on = advance(looked.state, { type: 'ambition/farseers-take', faction: 'red', rival, their, then }, registry)
    if (on.continue.kind !== 'ask') throw new Error('expected the turn to go on')
    expect(on.continue.actions.length).toBeGreaterThan(0)
    expect(contentsOf(on.state.cards, CardLocation.hand('red'))).toEqual([])
    expect(contentsOf(on.state.cards, CardLocation.hand(rival))).toEqual(contentsOf(before, CardLocation.hand(rival)))
  })

  it('declaring without the card goes straight on — no peek', () => {
    const step = declared(fresh())
    // The continue resolves onward (Prelude et al.), never a farseers ask.
    const c = step.continue
    const types = c.kind === 'ask' ? c.actions.map((a) => a.type) : []
    expect(types.some((x) => String(x).startsWith('ambition/farseers'))).toBe(false)
  })
})

describe('Sworn Guardians is itself stealable, then buried (bc22, docs/20 B2)', () => {
  /*
   * "Rivals cannot steal your resources and OTHER Guild cards. If this card is stolen, bury it.
   * (In battle, rivals can steal this card first before spending keys.)" The audit found the
   * engine over-blocking: the whole raid menu vanished, Silver Tongues skipped SG holders
   * entirely, and bury had no implementation.
   */
  it('Silver Tongues can take exactly SG from a guarded rival — and it goes to the deck bottom', () => {
    let state = withCard2(withCard2(fresh(), 'red', 'bc20'), 'yellow', 'bc22')
    state = withCard2(state, 'yellow', 'bc24') // another guild card that must stay unstealable
    const offers = guildPreludes(state, 'red').filter((o) => o.kind === 'silver-tongues-card')
    expect(offers).toHaveLength(1)
    expect((offers[0] as { stolen: string }).stolen).toBe('bc22')

    const o = offers[0] as { kind: string; card: string; rival: string; stolen: string }
    const step = preludeGuild(state, { ability: o.kind, card: o.card, rival: o.rival, stolen: o.stolen })
    // Buried: bottom of the court deck, not red's pile.
    expect(securedCards(step.state, 'red')).not.toContain('bc22')
    expect(contentsOf(step.state.courtCards, CourtPile.deck()).at(-1)).toBe('bc22')
    expect(step.state.log.some((l) => /stole Sworn Guardians from yellow — buried/.test(l))).toBe(true)
  })
})

describe('the Prelude opens for a card ability with nothing in the slots', () => {
  const prelude = (state: GameState): Continue =>
    advance(stoppable(state), { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }, terminal).continue

  it('Silver Tongues: offered to a player holding no resources, with nothing to arrange', () => {
    const state = withCard2(stripSlots(fresh(), 'red'), 'red', 'bc20')
    expect(heldTokens(state.resources, slotsOf(state, 'red'))).toEqual([])
    const offered = labels(prelude(state))
    expect(offered.some((l) => l.startsWith('Silver Tongues — steal'))).toBe(true)
    expect(offered).not.toContain('Arrange your resource slots')
  })

  it('Mining Interest: fills empty slots from the Prelude', () => {
    const state = withCard2(stripSlots(fresh(), 'red'), 'red', 'bc02')
    const c = prelude(state)
    const fill = c.kind === 'ask' ? c.actions.find((a) => a['ability'] === 'fill-slots') : undefined
    expect(fill).toBeDefined()
    const after = advance(stoppable(state), fill!, terminal).state
    expect(countResource(after.resources, slotsOf(after, 'red'), 'Material')).toBe(slotsOf(after, 'red').length)
  })

  it('a player with no resources and no ability still goes straight to the turn', () => {
    const c = prelude(stripSlots(fresh(), 'red'))
    expect(c.kind === 'ask' && c.actions.some((a) => a.type === 'turn/prelude-done')).toBe(false)
  })
})

describe('Silver Tongues and what a mode keeps outside the slots (RuleHooks.alsoStealable)', () => {
  /** Yellow keeps two Relics in a pile of a mode's, which a steal may reach. Red holds Silver Tongues. */
  const VAULT = 'test:vault'
  const vaulted = (): GameState => {
    let state = withCard2(stripSlots(fresh(), 'red'), 'red', 'bc20')
    let resources = register(state.resources, VAULT)
    for (const token of supplyOf(resources, 'Relic').slice(0, 2)) resources = move(resources, token, VAULT)
    state = { ...state, resources }
    return {
      ...state,
      hooks: {
        ...state.hooks,
        alsoStealable: (s, f) =>
          f === 'yellow' ? contentsOf(s.resources, VAULT).map((token) => ({ token, from: 'Vault' })) : undefined,
      },
    }
  }

  it('offers one steal per type there, and takes that token into the thief’s slots', () => {
    const state = vaulted()
    const [first] = contentsOf(state.resources, VAULT)
    const offers = guildPreludes(state, 'red').filter(
      (o) => o.kind === 'silver-tongues-resource' && o.rival === 'yellow' && o.token !== undefined,
    )
    expect(offers).toEqual([
      { kind: 'silver-tongues-resource', card: 'bc20', rival: 'yellow', resource: 'Relic', token: first, from: 'Vault' },
    ])

    const step = preludeGuild(state, { ability: 'silver-tongues-resource', card: 'bc20', rival: 'yellow', resource: 'Relic', token: first, from: 'Vault' })
    expect(contentsOf(step.state.resources, VAULT)).toHaveLength(1)
    expect(countResource(step.state.resources, slotsOf(step.state, 'red'), 'Relic')).toBe(1)
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain('bc20')
    expect(step.state.log.some((l) => /stole Relic from yellow's Vault/.test(l))).toBe(true)
  })

  it('takes nothing once the mode no longer offers the token', () => {
    const state = vaulted()
    const [first] = contentsOf(state.resources, VAULT)
    const closed: GameState = { ...state, hooks: { ...state.hooks, alsoStealable: () => undefined } }
    expect(guildPreludes(closed, 'red').some((o) => o.kind === 'silver-tongues-resource' && o.token !== undefined)).toBe(false)
    const step = preludeGuild(closed, { ability: 'silver-tongues-resource', card: 'bc20', rival: 'yellow', resource: 'Relic', token: first, from: 'Vault' })
    expect(contentsOf(step.state.resources, VAULT)).toHaveLength(2)
    expect(securedCards(step.state, 'red')).toContain('bc20')
  })

  it('Sworn Guardians blocks these as it blocks the slots', () => {
    const state = withCard2(vaulted(), 'yellow', 'bc22')
    expect(guildPreludes(state, 'red').some((o) => o.kind === 'silver-tongues-resource' && o.rival === 'yellow')).toBe(false)
  })

  describe('a Cartel and an Interest steal from it too, from version 63', () => {
    /** Red with one card, yellow with `held` Material in slots and two in the pile, no supply. */
    function stocked(card: string, held = 0, rulesVersion = RULES_VERSION): GameState {
      let state = withCard2(fresh(), 'red', card)
      for (const f of THREE) state = stripSlots(state, f)
      let resources = register(register(state.resources, VAULT), 'aside')
      const tokens = [...supplyOf(resources, 'Material')]
      for (const token of tokens.splice(0, 2)) resources = move(resources, token, VAULT)
      slotsOf(state, 'yellow')
        .slice(0, held)
        .forEach((slot) => (resources = move(resources, tokens.shift()!, slot)))
      for (const token of tokens) resources = move(resources, token, 'aside')
      return {
        ...state,
        resources,
        rulesVersion,
        hooks: {
          ...state.hooks,
          alsoStealable: (s, f) =>
            f === 'yellow' ? contentsOf(s.resources, VAULT).map((token) => ({ token, from: 'Vault' })) : undefined,
        },
      }
    }
    const has = (state: GameState, f: FactionId): number => countResource(state.resources, slotsOf(state, f), 'Material')
    const inVault = (state: GameState): number => contentsOf(state.resources, VAULT).length
    const cartels = (state: GameState) => guildPreludes(state, 'red').filter((o) => o.kind === 'cartel')

    it('a Cartel takes the token named', () => {
      const state = stocked('bc03', 1)
      const [token] = contentsOf(state.resources, VAULT)
      expect(cartels(state)).toEqual([
        { kind: 'cartel', card: 'bc03', rival: 'yellow', resource: 'Material' },
        { kind: 'cartel', card: 'bc03', rival: 'yellow', resource: 'Material', token, from: 'Vault' },
      ])
      const { state: after } = preludeGuild(state, { ability: 'cartel', card: 'bc03', rival: 'yellow', resource: 'Material', token, from: 'Vault' })
      expect([has(after, 'red'), has(after, 'yellow'), inVault(after)]).toEqual([1, 1, 1])
      expect(after.log.at(-1)).toMatch(/took Material from yellow's Vault$/)
      expect(contentsOf(after.courtCards, CourtPile.discard())).toContain('bc03')
    })

    it('an Interest asks from where, one resource at a time', () => {
      const fill = (state: GameState): RuleResult => preludeGuild(state, { ability: 'fill-slots', card: 'bc02', resource: 'Material' })
      const asked = fill(stocked('bc02', 1))
      expect(asked.continue).toMatchObject({ kind: 'ask', faction: 'red', prompt: 'Steal Material from where?' })
      expect(labels(asked.continue)).toEqual(['Steal Material from yellow', "Steal Material from yellow's Vault"])
      const pile = asked.continue.kind === 'ask' ? asked.continue.actions[1]! : STOP
      // With one place left to take from, the rest follows unasked.
      const after = advance(asked.state, pile, terminal)
      expect(after.state.log).toContain("red stole Material from yellow's Vault (Mining Interest)")
      expect(has(after.state, 'red') + has(after.state, 'yellow') + inVault(after.state)).toBe(3)
      const alone = fill(stocked('bc02'))
      expect([has(alone.state, 'red'), inVault(alone.state)]).toEqual([2, 0])
    })

    it('neither does in an older game', () => {
      expect(cartels(stocked('bc03', 0, 62))).toEqual([])
      expect(cartels(stocked('bc03', 1, 62))).toEqual([{ kind: 'cartel', card: 'bc03', rival: 'yellow', resource: 'Material' }])
      const old = preludeGuild(stocked('bc02', 1, 62), { ability: 'fill-slots', card: 'bc02', resource: 'Material' })
      expect([has(old.state, 'red'), has(old.state, 'yellow'), inVault(old.state)]).toEqual([1, 0, 2])
    })

    it('Sworn Guardians keeps it from both', () => {
      expect(cartels(withCard2(stocked('bc03', 1), 'yellow', 'bc22'))).toEqual([])
      const kept = preludeGuild(withCard2(stocked('bc02', 1), 'yellow', 'bc22'), { ability: 'fill-slots', card: 'bc02', resource: 'Material' })
      expect([has(kept.state, 'red'), has(kept.state, 'yellow'), inVault(kept.state)]).toEqual([0, 1, 2])
    })
  })
})

describe("a mode's pile a player spends from and steals into (RuleHooks.alsoSpendable, stealInto)", () => {
  /** A pile of a mode's that the named player spends from as their own, and that takes what they steal. */
  const PILE = 'test:pile'
  const piled = (state: GameState, owner: FactionId, r: Resource, n: number): GameState => {
    let resources = state.resources.contents.has(PILE) ? state.resources : register(state.resources, PILE)
    for (const token of supplyOf(resources, r).slice(0, n)) resources = move(resources, token, PILE)
    return {
      ...state,
      resources,
      hooks: {
        ...state.hooks,
        alsoSpendable: (s, f) => (f === owner ? contentsOf(s.resources, PILE) : undefined),
        stealInto: (s, thief, token, then) =>
          thief === owner ? { state: { ...s, resources: move(s.resources, token, PILE) }, continue: C.then(then) } : undefined,
      },
    }
  }

  it('offers the pile’s types for a Prelude, and spends the slots before the pile', () => {
    const state = piled(stripSlots(fresh(), 'red'), 'red', 'Fuel', 1)
    expect(preludeOffers(state, 'red', 'Mobilization', 'Mobilization').some((o) => o.resource === 'Fuel')).toBe(true)
    const spend = (s: GameState) =>
      advance(stoppable(s), { type: 'turn/prelude-spend', faction: 'red', resource: 'Fuel', action: 'Move', suit: 'Mobilization', pips: 1 }, terminal).state
    expect(contentsOf(spend(state).resources, PILE)).toEqual([])
    const both = give(state, 'red', 'Fuel')
    const after = spend(both)
    expect(contentsOf(after.resources, PILE)).toHaveLength(1)
    expect(countResource(after.resources, slotsOf(after, 'red'), 'Fuel')).toBe(0)
  })

  it('lets a rival steal from the pile by type, once the slots have none', () => {
    const state = withCard2(piled(stripSlots(stripSlots(fresh(), 'red'), 'yellow'), 'yellow', 'Relic', 1), 'red', 'bc20')
    expect(guildPreludes(state, 'red').some((o) => o.kind === 'silver-tongues-resource' && o.rival === 'yellow' && o.resource === 'Relic')).toBe(true)
    const step = preludeGuild(state, { ability: 'silver-tongues-resource', card: 'bc20', rival: 'yellow', resource: 'Relic' })
    expect(contentsOf(step.state.resources, PILE)).toEqual([])
    expect(countResource(step.state.resources, slotsOf(step.state, 'red'), 'Relic')).toBe(1)
  })

  it('places what its player steals, in place of their slots', () => {
    const state = withCard2(piled(stripSlots(stripSlots(fresh(), 'red'), 'yellow'), 'red', 'Material', 0), 'red', 'bc20')
    const rich = { ...state, resources: gain(state.resources, slotsOf(state, 'yellow'), 'Psionic').tracker }
    const step = preludeGuild(rich, { ability: 'silver-tongues-resource', card: 'bc20', rival: 'yellow', resource: 'Psionic' })
    expect(contentsOf(step.state.resources, PILE).map((t) => t.slice(0, t.indexOf('#')))).toEqual(['Psionic'])
    expect(countResource(step.state.resources, slotsOf(step.state, 'red'), 'Psionic')).toBe(0)
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain('bc20')
    expect(step.state.log.some((l) => /stole Psionic from yellow/.test(l))).toBe(true)
  })

  it('places what a Cartel of its player steals too, from version 63', () => {
    const took = (rulesVersion: number): number[] => {
      const state = withCard2(piled(stripSlots(stripSlots(fresh(), 'red'), 'yellow'), 'red', 'Material', 0), 'red', 'bc03')
      const rich = { ...state, rulesVersion, resources: gain(state.resources, slotsOf(state, 'yellow'), 'Material').tracker }
      const { state: after } = preludeGuild(rich, { ability: 'cartel', card: 'bc03', rival: 'yellow', resource: 'Material' })
      return [contentsOf(after.resources, PILE).length, countResource(after.resources, slotsOf(after, 'red'), 'Material')]
    }
    expect([took(RULES_VERSION), took(62)]).toEqual([[1, 0], [0, 1]])
  })
})

describe('a mode closing Guild cards’ actions (RuleHooks.mayUseGuildActions)', () => {
  /** Red holds Mining Interest and Lattice Spies, with open slots for the first's Prelude. */
  const holder = (): GameState => withCard2(withCard2(stripSlots(fresh(), 'red'), 'red', 'bc02'), 'red', 'bc16')
  const closed = (state: GameState, faction: FactionId = 'red'): GameState => ({
    ...state,
    hooks: { ...state.hooks, mayUseGuildActions: (_s, f) => (f === faction ? false : undefined) },
  })
  const seizeLabels = (state: GameState): string[] =>
    labels(
      advance(stoppable(state), { type: 'turn/check-seize', faction: 'red', pips: 2, suit: 'Aggression' }, terminal)
        .continue,
    )

  it('takes away their Prelude actions', () => {
    expect(guildPreludes(holder(), 'red').map((g) => g.kind)).toContain('fill-slots')
    expect(guildPreludes(closed(holder()), 'red')).toEqual([])
  })

  it('takes away Lattice Spies’ seize, which is its Prelude action', () => {
    expect(seizeLabels(holder())).toContain('Seize with Lattice Spies')
    expect(seizeLabels(closed(holder()))).not.toContain('Seize with Lattice Spies')
  })

  it('takes away their new actions, and leaves a lore card’s', () => {
    expect(altsFor(holder(), 'red', 'Build').map((a) => a.id)).toContain('manufacture')
    expect(altsFor(closed(holder()), 'red', 'Build').map((a) => a.id)).not.toContain('manufacture')
    const beams: GameState = { ...holder(), lores: { ...holder().lores, red: [FORCE_BEAMS] } }
    const guide = altsFor(beams, 'red', 'Move').map((a) => a.id)
    expect(guide).toContain('guide')
    expect(altsFor(closed(beams), 'red', 'Move').map((a) => a.id)).toEqual(guide)
  })

  it('closes them only for the faction it names, and an answer of undefined is the base rule', () => {
    const other = closed(holder(), 'yellow')
    expect(guildPreludes(other, 'red').map((g) => g.kind)).toContain('fill-slots')
    expect(altsFor(other, 'red', 'Build').map((a) => a.id)).toContain('manufacture')
  })
})

describe('A Guild card that discards itself to act may simply be discarded', () => {
  /** Every slot red can use holds a Fuel. */
  const fullSlots = (state: GameState): GameState => give(stripSlots(state, 'red'), 'red', 'Fuel', 6)
  const forCard = (state: GameState, card: string) => guildPreludes(state, 'red').filter((o) => o.card === card)

  it('Mining Interest with no open slot is offered as a plain discard, which costs the card and nothing else', () => {
    const state = fullSlots(withCard2(fresh(), 'red', 'bc02'))
    expect(forCard(state, 'bc02')).toEqual([{ kind: 'discard-card', card: 'bc02' }])

    const menu = advance(stoppable(state), { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }, terminal)
    expect(labels(menu.continue)).toContain('Mining Interest — discard with no effect')

    const step = preludeGuild(state, { ability: 'discard-card', card: 'bc02' })
    expect(contentsOf(step.state.courtCards, CourtPile.discard())).toContain('bc02')
    expect(securedCards(step.state, 'red')).not.toContain('bc02')
    expect(step.state.resources).toEqual(state.resources)
    expect(step.state.log.at(-1)).toBe('red discarded Mining Interest — with no effect')
    // Back to the Prelude, as after any other Prelude action.
    expect(step.continue.kind === 'ask' && step.continue.prompt).toBe('red — Prelude')
  })

  it('with its own action on offer, the card offers that and no plain discard', () => {
    const state = stripSlots(withCard2(fresh(), 'red', 'bc02'), 'red')
    expect(forCard(state, 'bc02').map((o) => o.kind)).toEqual(['fill-slots'])
  })

  it('Silver Tongues with nothing to steal, and Gatekeepers and Skirmishers with no ship in reserve', () => {
    let state = withCard2(withCard2(withCard2(fresh(), 'red', 'bc20'), 'red', 'bc08'), 'red', 'bc13')
    state = stripSlots(stripSlots(state, 'yellow'), 'blue')
    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve('red'))) {
      if (id.startsWith('red/Ship/')) figures = move(figures, id, Location.scrap())
    }
    state = { ...state, figures }
    for (const card of ['bc20', 'bc08', 'bc13']) expect(forCard(state, card)).toEqual([{ kind: 'discard-card', card }])
  })

  it('a Union "places" itself rather than discarding, so it offers nothing with no card to take', () => {
    const state = withCard2(fresh(), 'red', 'bc04')
    expect(forCard(state, 'bc04')).toEqual([])
  })
})
