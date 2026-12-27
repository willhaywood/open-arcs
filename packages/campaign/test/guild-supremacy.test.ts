/**
 * The Advocate kept for Act III and Guild Supremacy (`guild-supremacy.ts`), PR L6 of docs/30: the
 * setup; the suits and the Court, with the Council and attached cards; Guild cards counting twice
 * for each ambition, for every player and for the Commonwealth, and nowhere else; Outrage with
 * Guild Loyalty; both sides of the Act II Resolution card; and Advocate's Demand scrapped with
 * nobody the Advocate.
 */

import {
  ADVOCATE_GUILD_LOYALTY,
  CourtPile,
  GUILDS_WITHDRAW,
  GUILD_FAIR,
  Location,
  RULES_VERSION,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  isResourceToken,
  locationOf,
  metric,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  provokeOutrage,
  recordRulesVersion,
  register,
  scoreAsOne,
  securedCards,
  startGame,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ADVOCATES_DEMAND,
  COUNCIL_SLOT,
  COURT_SCRAP,
  FATE,
  FATE_ACTS,
  GUILDMASTERS,
  GUILD_NEGOTIATIONS,
  GUILD_SUPREMACY,
  WAR_PROFITEERING,
  campaignOptions,
  campaignRegistry,
  campaignState,
  edictInForce,
  fatesForSeats,
  grandAmbitionsNow,
  guildSuits,
  guildsInCourt,
  isBuilt,
  resolutionApplies,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { performActSetup } from '../src/next-act.js'
import { resolveFate } from '../src/resolution.js'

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
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)

/** `act` with red the Advocate, no piece on the map, no resource and no Court card held. */
function table(act = 3, rulesVersion?: number, players = 4): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of r.state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of seats) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act,
    chapter: 1,
    declared: [],
    lores: {},
    outraged: {},
    power: Object.fromEntries(seats.map((f) => [f, 0])),
    initiativeOrder: seats,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'advocate', yellow: 'survivalist' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}
const supreme = (state: GameState = table()): GameState => FATE_ACTS.advocate[3]!.setUp(state, 'red', STOP).state

function to(state: GameState, pile: string, card: string): GameState {
  const held = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: held.at.has(card) ? move(held, card, pile) : place(held, [card], pile) }
}
/** The Court's row as given, left to right, with what was there under the deck. */
function row(state: GameState, ...cards: string[]): GameState {
  let { courtCards } = state
  cards.forEach((_, i) => {
    for (const id of [...contentsOf(courtCards, CourtPile.slot(i + 1))]) courtCards = move(courtCards, id, CourtPile.deck())
  })
  return cards.reduce((s, card, i) => to(s, CourtPile.slot(i + 1), card), { ...state, courtCards })
}
const holding = (state: GameState, who: FactionId, ...cards: string[]): GameState =>
  cards.reduce((s, card) => to(s, CourtPile.secured(who), card), state)

/** One Guild card of each suit, by suit. */
const ONE = { Material: 'bc02', Fuel: 'bc09', Weapon: 'bc13', Relic: 'bc23', Psionic: 'bc16' } as const

describe('the Advocate kept for Act III', () => {
  it('is built from version 50, with an objective, Guild Loyalty and Guild Supremacy to read', () => {
    expect([49, 50].map((v) => isBuilt('advocate', 3, v))).toEqual([false, true])
    expect(FATE.advocate.last).toEqual({
      objective: 'Consolidate Guild Supremacy',
      cards: [ADVOCATE_GUILD_LOYALTY],
      laws: [{ id: GUILD_SUPREMACY, name: 'Guild Supremacy' }],
    })
  })

  it('sets up with the lore and the law, beside those there are, and no objective marker', () => {
    const state = withCampaignState({ ...table(), lores: { red: ['lore01'] } }, { laws: [GUILD_NEGOTIATIONS] })
    const after = supreme(state)
    expect(after.lores['red']).toEqual(['lore01', ADVOCATE_GUILD_LOYALTY])
    expect(campaignState(after).laws).toEqual([GUILD_NEGOTIATIONS, GUILD_SUPREMACY])
    expect(campaignState(after).objectives).toEqual({})
    expect(said(state, after)).toEqual([
      'red is the Advocate: Consolidate Guild Supremacy',
      'red gained Guild Loyalty',
      'Guild Supremacy was added to the rules booklet: when scoring, Guild cards count twice',
    ])
  })
})

describe('their grand ambitions', () => {
  const tests = (state: GameState) => grandAmbitionsNow(state, 'red')!

  it("asks for more different suits than the chapter's number", () => {
    const two = holding(supreme(), 'red', ONE.Material, 'bc05', ONE.Fuel)
    expect(guildSuits(two, 'red')).toBe(2)
    expect(tests(two)[0]).toMatchObject({ met: true, why: "2 suits of Guild card to the chapter's 1" })
    expect(tests({ ...two, chapter: 2 })[0]).toMatchObject({ met: false, why: "2 suits of Guild card to the chapter's 2" })
    const all = holding(supreme(), 'red', ...Object.values(ONE))
    expect([1, 2, 3, 4].map((chapter) => tests({ ...all, chapter })[0]!.met)).toEqual([true, true, true, true])
  })

  it("counts their own play area, protected cards too, and not a Rival's or one attached in the Court", () => {
    const own = holding(supreme(), 'red', 'bc22')
    expect(guildSuits(own, 'red')).toBe(1)
    expect(guildSuits(holding(own, 'yellow', ONE.Fuel), 'red')).toBe(1)
    expect(guildSuits(to(row(own, 'cc11'), CourtPile.attached(1), ONE.Fuel), 'red')).toBe(1)
  })

  it('asks for more than half of the Court, with the Council and every attached card in it', () => {
    // Four in the row and the Council: 3 of 5 is more than half, and 2 of 5 is not.
    const three = row(supreme(), ONE.Material, ONE.Fuel, ONE.Relic, 'cc11')
    expect(guildsInCourt(three)).toEqual({ guilds: 3, cards: 5 })
    expect(tests(three)[1]).toMatchObject({ met: true, why: "3 Guild cards of the Court's 5" })
    expect(tests(row(supreme(), ONE.Material, ONE.Fuel, 'cc12', 'cc11'))[1]!.met).toBe(false)
    // The card's own example: 6 cards need 4.
    const six = to(three, CourtPile.attached(COUNCIL_SLOT), 'cc13')
    expect(tests(six)[1]).toMatchObject({ met: false, why: "3 Guild cards of the Court's 6" })
    const four = to(three, CourtPile.attached(4), ONE.Psionic)
    expect(tests(four)[1]).toMatchObject({ met: true, why: "4 Guild cards of the Court's 6" })
  })

  it('counts the row of a two-player Court, and no agents', () => {
    const two = row(supreme(table(3, undefined, 2)), ONE.Material, ONE.Fuel, 'cc11')
    expect(guildsInCourt(two)).toEqual({ guilds: 2, cards: 4 })
    expect(tests(two)[1]!.met).toBe(false)
    expect(tests(row(two, ONE.Material, ONE.Fuel, ONE.Relic))[1]!.met).toBe(true)
  })

  it('are not doubled by the law, and are read by nobody else', () => {
    const state = row(holding(supreme(), 'red', ONE.Material), ONE.Fuel, ONE.Relic, 'cc12', 'cc11')
    expect(tests(state).map((t) => t.met)).toEqual([false, false])
    expect(grandAmbitionsNow(state, 'yellow')).toBeUndefined()
  })
})

describe('Guild Supremacy', () => {
  const counted: readonly (readonly [Ambition, readonly string[], number])[] = [
    ['Tycoon', [ONE.Material, ONE.Fuel], 2],
    ['Keeper', [ONE.Relic], 1],
    ['Empath', [ONE.Psionic], 1],
    ['Warlord', [ONE.Weapon], 0],
    ['Tyrant', Object.values(ONE), 0],
  ]

  it.each(counted)('counts a Guild card twice for %s, for every player', (ambition, cards, once) => {
    for (const who of SEATS) {
      const base = holding(table(), who, ...cards)
      expect(metric(base, who, ambition)).toBe(once)
      expect(metric(withCampaignState(base, { laws: [GUILD_SUPREMACY] }), who, ambition)).toBe(once * 2)
    }
  })

  it('leaves resources at one each', () => {
    const token = ResourceSlot.supply('Relic')
    let state = holding(supreme(), 'yellow', ONE.Relic)
    const relic = contentsOf(state.resources, token)[0]!
    state = { ...state, resources: move(state.resources, relic, ResourceSlot.citySlot('yellow', 1)) }
    expect(metric(state, 'yellow', 'Keeper')).toBe(3)
  })

  it('counts Weapon cards twice for Warlord where War Profiteering has them count', () => {
    const state = holding(supreme(), 'blue', ONE.Weapon)
    expect(metric(withCampaignState(state, { laws: [WAR_PROFITEERING] }), 'blue', 'Warlord')).toBe(1)
    expect(metric(withCampaignState(state, { laws: [WAR_PROFITEERING, GUILD_SUPREMACY] }), 'blue', 'Warlord')).toBe(2)
  })

  /** Yellow has 3 Relics, with cities out to hold them, and blue 2 Relic Guild cards. */
  const keeper = (state: GameState): GameState => {
    let { resources, figures } = state
    for (const n of [1, 2, 3]) figures = move(figures, `yellow/City/${n}`, Location.system(`${n}-Arrow` as SystemId))
    for (const [i, id] of contentsOf(resources, ResourceSlot.supply('Relic')).slice(0, 3).entries()) {
      resources = move(resources, id, ResourceSlot.citySlot('yellow', i + 1))
    }
    return { ...holding({ ...state, figures, resources }, 'blue', ONE.Relic, 'bc24'), declared: [{ ambition: 'Keeper', marker: { high: 5, low: 3 }, round: 1 }] }
  }

  it('is what an ambition is scored by', () => {
    const paid = (state: GameState): unknown[] => {
      const { power } = advance(keeper(state), { type: 'ambition/score' }, registry).state
      return [power['yellow'], power['blue']]
    }
    expect(paid(table())).toEqual([5, 3])
    expect(paid(supreme())).toEqual([3, 5])
  })

  it("is in the Commonwealth's count as one player", () => {
    const members = (state: GameState): GameState =>
      withCampaignState(holding(state, 'white', 'bc22'), { commonwealth: { members: ['blue', 'white'], marker: 'Keeper' } })
    // Three Relic Guild cards between the two only tie yellow's 3 Relics, until they are 6.
    expect(scoreAsOne(members(keeper(table())), 'Keeper')).toMatchObject({ total: 3, first: 'tied' })
    expect(scoreAsOne(members(keeper(supreme())), 'Keeper')).toMatchObject({ total: 6, first: 'group' })
  })

  it('is in no base game', () => {
    const { state } = startGame(recordRulesVersion({ board: 'Board4Frontiers', factions: SEATS, seed: 3 }))
    expect(state.hooks?.guildsCountTwice).toBeUndefined()
    expect(metric(holding(state, 'red', ONE.Relic), 'red', 'Keeper')).toBe(1)
  })
})

describe('Guild Loyalty', () => {
  it('keeps every Guild card on Outrage, and none of the resources', () => {
    const held = [ONE.Material, 'bc05']
    const ready = (state: GameState): GameState => {
      const token = contentsOf(state.resources, ResourceSlot.supply('Material'))[0]!
      return { ...holding(state, 'red', ...held), resources: move(state.resources, token, ResourceSlot.citySlot('red', 1)) }
    }
    const loyal = provokeOutrage(ready(supreme()), 'red', 'Material')
    expect(securedCards(loyal, 'red')).toEqual(held)
    expect(loyal.outraged['red']).toEqual(['Material'])
    expect(contentsOf(loyal.resources, ResourceSlot.citySlot('red', 1))).toEqual([])
    expect(securedCards(provokeOutrage(ready(table()), 'red', 'Material'), 'red')).toEqual([])
    // Only for its holder.
    expect(securedCards(provokeOutrage(holding(supreme(), 'yellow', ...held), 'yellow', 'Material'), 'yellow')).toEqual([])
  })
})

describe("the Advocate's Act II Resolution card", () => {
  const FAIR = [GUILD_FAIR, ...GUILDMASTERS.map((g) => g.id)]
  const DECK = CourtPile.deck()
  const demand = (rulesVersion?: number): GameState =>
    withCampaignState(table(2, rulesVersion), { edicts: [ADVOCATES_DEMAND], laws: [GUILD_NEGOTIATIONS] })
  const resolved = (left: number, rulesVersion?: number): GameState =>
    resolveFate(withCampaignState(demand(rulesVersion), { objectives: { red: left } }), 'red')

  it('completed: puts Guild Fair and the Guildmasters in the Court deck, and scraps Guilds Withdraw', () => {
    const state = resolved(0)
    expect(FAIR.map((c) => at(state, c))).toEqual(FAIR.map(() => DECK))
    expect(at(state, GUILDS_WITHDRAW)).toBe(COURT_SCRAP)
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: true, applied: true })
    expect(edictInForce(state, ADVOCATES_DEMAND)).toBe(true)
  })

  it("failed: the other way about, and scraps Advocate's Demand, though not Guild Negotiations", () => {
    const state = resolved(5)
    expect(FAIR.map((c) => at(state, c))).toEqual(FAIR.map(() => COURT_SCRAP))
    expect(at(state, GUILDS_WITHDRAW)).toBe(DECK)
    expect(edictInForce(state, ADVOCATES_DEMAND)).toBe(false)
    expect(campaignState(state).laws).toEqual([GUILD_NEGOTIATIONS])
  })

  it('is applied from version 50, and only said in a game begun before', () => {
    expect([49, 50].map((v) => resolutionApplies('advocate', 2, v))).toEqual([false, true])
    const old = resolved(5, 49)
    expect([...FAIR, GUILDS_WITHDRAW].map((c) => at(old, c))).toEqual([...FAIR, GUILDS_WITHDRAW].map(() => undefined))
    expect(edictInForce(old, ADVOCATES_DEMAND)).toBe(true)
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })

  it("scraps Advocate's Demand as Act III begins with nobody the Advocate, and keeps it with one", () => {
    const begin = (fate: 'advocate' | 'overlord', rulesVersion = RULES_VERSION): GameState =>
      performActSetup(
        withCampaignState(demand(rulesVersion), {
          nextFates: { red: fate, yellow: 'redeemer', blue: 'guardian', white: 'naturalist' },
        }),
      ).state
    expect(edictInForce(begin('advocate'), ADVOCATES_DEMAND)).toBe(true)
    const former = begin('overlord')
    expect(edictInForce(former, ADVOCATES_DEMAND)).toBe(false)
    expect(former.log).toContain("Advocate's Demand was scrapped, as the Advocate is not in play")
    expect(edictInForce(begin('overlord', 49), ADVOCATES_DEMAND)).toBe(true)
  })
})
