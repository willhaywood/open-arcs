/**
 * The cards of the campaign's Fate sets, as far as the base rules know them.
 *
 * A fate's cards are data here and rules in the campaign, the way the campaign's Vox cards and the
 * Imperial Council are: the engine has to be able to name a held card, count it and put its
 * alternative on a menu, and it resolves none of what the card says. So these tests are about the
 * edges of that split: that the cards exist by name, that no base game can come to hold one, that
 * the menu offers the Bargain exactly when there is a card to bargain over, and that the base
 * rules refuse to resolve it rather than quietly doing nothing.
 *
 * No campaign here. A card is put in a player's hand by the test, as a mode would.
 */

import { describe, expect, it } from 'vitest'

import {
  AGAINST_HEGEMONY,
  ARSENAL_KEEPERS,
  BASE_COURT,
  BOOK_OF_LIBERATION,
  CAMPAIGN_VOX,
  CATAPULT_OVERDRIVE,
  CLAIMS_OF_NOBILITY,
  CONSPIRATOR_FARSEERS,
  Continue as C,
  CourtPile,
  DEALMAKERS,
  FATE_ALTS,
  FATE_GUILD,
  FATE_LORE,
  FREEDOM_FIGHTERS,
  GOLEM_BEACON,
  GOLEM_HEARTH,
  GUILD_INVESTIGATORS,
  BLIGHT_FURY,
  BLIGHT_HUNGER,
  ADVOCATE_GUILD_LOYALTY,
  BLIGHT_SOCIETY,
  VOW_OF_FAIRNESS,
  SOWER_OF_DIVISION,
  VOW_OF_SURVIVAL,
  GREEN_VAULT,
  GUILD_OVERSEERS,
  HAMMER_FRAGMENTS,
  HAPPY_HOSTS,
  IMPERIAL_AUTHORITY,
  IMPERIAL_COUNCIL,
  IRE_OF_THE_KEEPERS,
  IRE_OF_THE_TYCOONS,
  isProtected,
  LIBRARIANS,
  LORE,
  Location,
  MERCHANT_LEAGUE,
  MIND_MANAGERS,
  MINING_INTEREST,
  PARADE_FLEETS,
  PASSAGE_STORMS,
  ResourceSlot,
  STONE_SPEAKERS,
  IMPERIAL_OFFICERS,
  INFORMANTS,
  FAITHFUL_DISCIPLES,
  SPORE_GUIDES,
  SPORE_SHIPS,
  OATH_OF_PEACE,
  OVERLORD_SYCOPHANTS,
  PIRATE_FLEET,
  PIRATE_HOARD,
  PEOPLES_HERO,
  PLANET_HAMMER,
  REDEEMER_RELIC_FENCE,
  REFUGEES,
  SONG_OF_THE_BANNER,
  SPIRIT_OF_FREEDOM,
  SPREADING_THE_FAITH,
  SYCOPHANTS,
  THE_ARBITER,
  THE_PROPHET,
  THE_YOUNG_LIGHT,
  WARDENS_LEVY,
  WELL_OF_EMPATHY,
  advance,
  altsFor,
  attachedTo,
  bargainSlots,
  canTake,
  contentsOf,
  courtCard,
  defaultRegistry,
  findLore,
  freeSlots,
  gain,
  guildAlt,
  guildPreludes,
  hasGuild,
  locationOf,
  loreCard,
  lorePool,
  mayBattle,
  metric,
  move,
  parseFigureId,
  place,
  placesInDeclared,
  provokeOutrage,
  recoverSlots,
  rules,
  register,
  slotsInCourt,
  slotsOf,
  startGame,
  topDiscardedGuild,
  unhandled,
  wouldPlace,
} from '../src/index.js'
import type { Action, FactionId, GameState, RuleResult } from '../src/index.js'

const THREE = ['red', 'yellow', 'blue'] as const
const THEN: Action = { type: 'turn/end', faction: 'red' }
const registry = defaultRegistry()

const base = (): GameState => startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1 }).state

/** Hand a faction a card no deck holds, as its mode would at setup. */
const holding = (state: GameState, faction: FactionId, cardId: string): GameState => ({
  ...state,
  courtCards: place(state.courtCards, [cardId], CourtPile.secured(faction)),
})

function agentsTo(state: GameState, faction: FactionId, slot: number, n: number): GameState {
  let figures = state.figures
  const agents = contentsOf(figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent')
  if (agents.length < n) throw new Error(`${faction} has only ${agents.length} agents in reserve`)
  for (const id of agents.slice(0, n)) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}

const secureMenu = (state: GameState): RuleResult =>
  advance(state, { type: 'action/take', faction: 'red', action: 'Secure', then: THEN }, registry)
const offered = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const bargains = (r: RuleResult): readonly Action[] =>
  offered(r).filter((a) => a.type === 'action/guild-alt' && a['alt'] === 'bargain')

describe('the Fate sets’ cards are known by name and held by no deck', () => {
  it('Dealmakers is a Psionic Guild card with no key cost', () => {
    expect(courtCard(DEALMAKERS)).toMatchObject({
      id: 'f01-03',
      name: 'Dealmakers',
      kind: 'guild',
      suit: 'Psionic',
      keys: 0,
    })
    expect(FATE_GUILD.map((c) => c.id)).toEqual([
      DEALMAKERS,
      PARADE_FLEETS,
      MERCHANT_LEAGUE,
      GUILD_INVESTIGATORS,
      GUILD_OVERSEERS,
      STONE_SPEAKERS,
      LIBRARIANS,
      INFORMANTS,
      IMPERIAL_OFFICERS,
      FAITHFUL_DISCIPLES,
      SPORE_SHIPS,
      PIRATE_FLEET,
      ARSENAL_KEEPERS,
      SYCOPHANTS,
      ...REFUGEES,
      OVERLORD_SYCOPHANTS,
      REDEEMER_RELIC_FENCE,
      CONSPIRATOR_FARSEERS,
      SPORE_GUIDES,
      THE_ARBITER,
      HAPPY_HOSTS,
      FREEDOM_FIGHTERS,
    ])
  })

  it('Merchant League is a Fuel Guild card with no key cost', () => {
    expect(courtCard(MERCHANT_LEAGUE)).toMatchObject({
      id: 'f03-02',
      name: 'Merchant League',
      kind: 'guild',
      suit: 'Fuel',
      keys: 0,
    })
    // What it does, it does on a declaration and in a Summit: nothing for a menu to offer.
    expect(FATE_ALTS.map((a) => a.card)).not.toContain(MERCHANT_LEAGUE)
  })

  it('Guild Investigators is a Psionic Guild card and Guild Overseers a Relic one, neither with a key cost', () => {
    expect(courtCard(GUILD_INVESTIGATORS)).toMatchObject({
      id: 'f04-02',
      name: 'Guild Investigators',
      kind: 'guild',
      suit: 'Psionic',
      keys: 0,
    })
    expect(courtCard(GUILD_OVERSEERS)).toMatchObject({
      id: 'f04-03',
      name: 'Guild Overseers',
      kind: 'guild',
      suit: 'Relic',
      keys: 0,
    })
    // Overseers' limit is the mode's to apply, through a hook: nothing for a menu to offer.
    expect(FATE_ALTS.map((a) => a.card)).not.toContain(GUILD_OVERSEERS)
  })

  it('the Caretaker\'s cards: Golem Beacon and Golem Hearth are lore, Stone-Speakers a Material Guild card with no key cost', () => {
    expect(loreCard(GOLEM_BEACON)).toEqual({ id: 'f05-02', name: 'Golem Beacon', set: 'fate' })
    expect(loreCard(GOLEM_HEARTH)).toEqual({ id: 'f05-03', name: 'Golem Hearth', set: 'fate' })
    expect(courtCard(STONE_SPEAKERS)).toMatchObject({
      id: 'f05-04',
      name: 'Stone-Speakers',
      kind: 'guild',
      suit: 'Material',
      keys: 0,
    })
    // Awaken is the Beacon's, on Influence, and only a mode can say when it is open.
    expect(FATE_ALTS.find((a) => a.id === 'awaken')).toMatchObject({ card: GOLEM_BEACON, source: 'lore', on: 'Influence' })
  })

  it('Informants, the Partisan\'s, is a Psionic Guild card with no key cost and Spy in place of Influence', () => {
    expect(courtCard(INFORMANTS)).toMatchObject({
      id: 'f06-02',
      name: 'Informants',
      kind: 'guild',
      suit: 'Psionic',
      keys: 0,
    })
    // Spy is open once a turn with a numbered card in hand, which only a mode can say.
    expect(FATE_ALTS.find((a) => a.id === 'spy')).toMatchObject({ card: INFORMANTS, on: 'Influence' })
  })

  it('Informants\' Spy is refused by the base rules, which do not know what it does', () => {
    const take: Action = { type: 'action/guild-alt', faction: 'red', alt: 'spy', then: THEN }
    expect(() => advance(holding(base(), 'red', INFORMANTS), take, registry)).toThrow('Spy is not resolved by the base rules')
  })

  it('Imperial Officers, the Admiral\'s, is a Weapon Guild card with no key cost and no action of its own', () => {
    expect(courtCard(IMPERIAL_OFFICERS)).toMatchObject({
      id: 'f07-02',
      name: 'Imperial Officers',
      kind: 'guild',
      suit: 'Weapon',
      keys: 0,
    })
    // What it does is lift two of the Empire's laws, which only a mode has.
    expect(FATE_ALTS.map((a) => a.card)).not.toContain(IMPERIAL_OFFICERS)
  })

  it("Faithful Disciples, the Believer's, is a Relic Guild card with no key cost and no action of its own", () => {
    expect(courtCard(FAITHFUL_DISCIPLES)).toMatchObject({
      id: 'f08-02',
      name: 'Faithful Disciples',
      kind: 'guild',
      suit: 'Relic',
      keys: 0,
    })
    expect(FATE_ALTS.map((a) => a.card)).not.toContain(FAITHFUL_DISCIPLES)
  })

  it("Spreading the Faith's Teach joins Influence, open only where the mode says so", () => {
    const teach = FATE_ALTS.find((a) => a.id === 'teach')!
    expect(teach).toMatchObject({ card: SPREADING_THE_FAITH, source: 'fate', on: 'Influence' })
  })

  it("Spore Ships, the Blight Speaker's, is a Psionic Guild card with no key cost and Spawn in place of Build", () => {
    expect(courtCard(SPORE_SHIPS)).toMatchObject({
      id: 'f13-02',
      name: 'Spore Ships',
      kind: 'guild',
      suit: 'Psionic',
      keys: 0,
    })
    // Spawn is open while its holder controls a fresh Blight, and only a mode has Blight.
    expect(FATE_ALTS.find((a) => a.id === 'spawn')).toMatchObject({ card: SPORE_SHIPS, on: 'Build' })
    expect(altsFor(holding(base(), 'red', SPORE_SHIPS), 'red', 'Build').map((a) => a.id)).not.toContain('spawn')
  })

  it("Spore Ships' Spawn is refused by the base rules, which do not know what it does", () => {
    const take: Action = { type: 'action/guild-alt', faction: 'red', alt: 'spawn', then: THEN }
    expect(() => advance(holding(base(), 'red', SPORE_SHIPS), take, registry)).toThrow('Spawn is not resolved by the base rules')
  })

  it("the Naturalist's cards: Spore Guides, a protected Psionic Guild card, and Blight Society, lore", () => {
    expect(courtCard(SPORE_GUIDES)).toMatchObject({ id: 'f21-03', name: 'Spore Guides', kind: 'guild', suit: 'Psionic', keys: 0 })
    expect(isProtected(SPORE_GUIDES)).toBe(true)
    expect(loreCard(BLIGHT_SOCIETY)).toEqual({ id: 'f21-02', name: 'Blight Society', set: 'fate' })
    // Seed is a Build, open where a mode has Blight to place, and the mode's to resolve.
    expect(FATE_ALTS.find((a) => a.id === 'seed')).toMatchObject({ card: SPORE_GUIDES, on: 'Build' })
    expect(altsFor(holding(base(), 'red', SPORE_GUIDES), 'red', 'Build').map((a) => a.id)).not.toContain('seed')
    const take: Action = { type: 'action/guild-alt', faction: 'red', alt: 'seed', then: THEN }
    expect(() => advance(holding(base(), 'red', SPORE_GUIDES), take, registry)).toThrow('Seed is not resolved by the base rules')
  })

  it("the Hegemon's cards for Act III: Happy Hosts and Mind Managers, protected Guild cards, and Against Hegemony", () => {
    expect(courtCard(HAPPY_HOSTS)).toMatchObject({ id: 'f10-12', name: 'Happy Hosts', kind: 'guild', suit: 'Weapon', keys: 0 })
    expect(courtCard(MIND_MANAGERS)).toMatchObject({ id: 'f10-06', name: 'Mind Managers', kind: 'guild', suit: 'Psionic', keys: 0 })
    expect([HAPPY_HOSTS, MIND_MANAGERS].map(isProtected)).toEqual([true, true])
    expect(courtCard(AGAINST_HEGEMONY)).toMatchObject({ id: 'f10-09', name: 'Against Hegemony', kind: 'vox' })
    // Pacify is a Secure and Manipulate an Influence, each open where a mode says so, and the mode's to resolve.
    for (const [id, card, on] of [['pacify', HAPPY_HOSTS, 'Secure'], ['manipulate', MIND_MANAGERS, 'Influence']] as const) {
      expect(FATE_ALTS.find((a) => a.id === id)).toMatchObject({ card, on })
      expect(altsFor(holding(base(), 'red', card), 'red', on).map((a) => a.id)).not.toContain(id)
      const take: Action = { type: 'action/guild-alt', faction: 'red', alt: id, then: THEN }
      expect(() => advance(holding(base(), 'red', card), take, registry)).toThrow(/is not resolved by the base rules/)
    }
  })

  it("the Believer's card for Act III: The Prophet, a protected Psionic Guild card", () => {
    expect(courtCard(THE_PROPHET)).toMatchObject({ id: 'f08-25', name: 'The Prophet', kind: 'guild', suit: 'Psionic', keys: 0 })
    expect([THE_PROPHET, THE_YOUNG_LIGHT].map(isProtected)).toEqual([true, false])
  })

  it("the Founder's cards for Act III: Freedom Fighters, a protected Weapon Guild card, and Spirit of Freedom, lore", () => {
    expect(courtCard(FREEDOM_FIGHTERS)).toMatchObject({ id: 'f02-27', name: 'Freedom Fighters', kind: 'guild', suit: 'Weapon', keys: 0 })
    expect(isProtected(FREEDOM_FIGHTERS)).toBe(true)
    expect(loreCard(SPIRIT_OF_FREEDOM)).toEqual({ id: 'f02-24', name: 'Spirit of Freedom', set: 'fate' })
    // Incite Revolt is a Battle, open where a mode says so and the mode's to resolve.
    expect(FATE_ALTS.find((a) => a.id === 'revolt')).toMatchObject({ card: FREEDOM_FIGHTERS, on: 'Battle' })
    expect(altsFor(holding(base(), 'red', FREEDOM_FIGHTERS), 'red', 'Battle').map((a) => a.id)).not.toContain('revolt')
    const take: Action = { type: 'action/guild-alt', faction: 'red', alt: 'revolt', then: THEN }
    expect(() => advance(holding(base(), 'red', FREEDOM_FIGHTERS), take, registry)).toThrow('Incite Revolt is not resolved by the base rules')
  })

  it("the Survivalist's card: Vow of Survival, lore", () => {
    expect(loreCard(VOW_OF_SURVIVAL)).toEqual({ id: 'f18-02', name: 'Vow of Survival', set: 'fate' })
  })

  it("the Judge's cards: The Arbiter, a protected Relic Guild card, and Vow of Fairness, lore", () => {
    expect(courtCard(THE_ARBITER)).toMatchObject({ id: 'f24-03', name: 'The Arbiter', kind: 'guild', suit: 'Relic', keys: 0 })
    expect(isProtected(THE_ARBITER)).toBe(true)
    expect(loreCard(VOW_OF_FAIRNESS)).toEqual({ id: 'f24-02', name: 'Vow of Fairness', set: 'fate' })
  })

  it("the Gate Wraith's cards: Catapult Overdrive, lore, and Passage Storms, a Vox card", () => {
    expect(loreCard(CATAPULT_OVERDRIVE)).toEqual({ id: 'f22-02', name: 'Catapult Overdrive', set: 'fate' })
    expect(courtCard(CATAPULT_OVERDRIVE)).toEqual({ id: CATAPULT_OVERDRIVE, name: 'Catapult Overdrive', kind: 'lore' })
    expect(courtCard(PASSAGE_STORMS)).toMatchObject({ id: 'f22-06', name: 'Passage Storms', kind: 'vox' })
  })

  it("the Pirate's cards: the Pirate Fleet, a protected Weapon Guild card, and the Pirate Hoard, lore", () => {
    expect(courtCard(PIRATE_FLEET)).toMatchObject({ id: 'f12-03', name: 'Pirate Fleet', kind: 'guild', suit: 'Weapon', keys: 0 })
    expect(isProtected(PIRATE_FLEET)).toBe(true)
    expect(loreCard(PIRATE_HOARD)).toEqual({ id: 'f12-02', name: 'Pirate Hoard', set: 'fate' })
    expect(courtCard(PIRATE_HOARD)).toEqual({ id: PIRATE_HOARD, name: 'Pirate Hoard', kind: 'lore' })
  })

  it("the Peacekeeper's cards: Arsenal Keepers, a protected Weapon Guild card, and Oath of Peace, lore", () => {
    expect(courtCard(ARSENAL_KEEPERS)).toMatchObject({ id: 'f15-03', name: 'Arsenal Keepers', kind: 'guild', suit: 'Weapon', keys: 0 })
    expect(isProtected(ARSENAL_KEEPERS)).toBe(true)
    expect(loreCard(OATH_OF_PEACE)).toEqual({ id: 'f15-02', name: 'Oath of Peace', set: 'fate' })
    expect(courtCard(OATH_OF_PEACE)).toEqual({ id: OATH_OF_PEACE, name: 'Oath of Peace', kind: 'lore' })
  })

  it("the Pacifist's card: the Well of Empathy, lore", () => {
    expect(loreCard(WELL_OF_EMPATHY)).toEqual({ id: 'f14-03', name: 'Well of Empathy', set: 'fate' })
    expect(courtCard(WELL_OF_EMPATHY)).toEqual({ id: WELL_OF_EMPATHY, name: 'Well of Empathy', kind: 'lore' })
  })

  it("the Warden's card: Claims of Nobility, lore", () => {
    expect(loreCard(CLAIMS_OF_NOBILITY)).toEqual({ id: 'f16-02', name: 'Claims of Nobility', set: 'fate' })
    expect(courtCard(CLAIMS_OF_NOBILITY)).toEqual({ id: CLAIMS_OF_NOBILITY, name: 'Claims of Nobility', kind: 'lore' })
  })

  it("the Warden's card for Act III: Warden's Levy, lore", () => {
    expect(loreCard(WARDENS_LEVY)).toEqual({ id: 'f16-12', name: "Warden's Levy", set: 'fate' })
    expect(courtCard(WARDENS_LEVY)).toEqual({ id: WARDENS_LEVY, name: "Warden's Levy", kind: 'lore' })
  })

  it("the Hegemon's card: Song of the Banner, lore", () => {
    expect(loreCard(SONG_OF_THE_BANNER)).toEqual({ id: 'f10-04', name: 'Song of the Banner', set: 'fate' })
    expect(courtCard(SONG_OF_THE_BANNER)).toEqual({ id: SONG_OF_THE_BANNER, name: 'Song of the Banner', kind: 'lore' })
  })

  it('Parade Fleets is a Fuel Guild card with no key cost', () => {
    expect(courtCard(PARADE_FLEETS)).toMatchObject({
      id: 'f02-02',
      name: 'Parade Fleets',
      kind: 'guild',
      suit: 'Fuel',
      keys: 0,
    })
  })

  it('Imperial Authority is lore, by either lookup, and reads as lore in the court', () => {
    expect(loreCard(IMPERIAL_AUTHORITY)).toEqual({ id: 'f01-02', name: 'Imperial Authority', set: 'fate' })
    expect(findLore(IMPERIAL_AUTHORITY)).toBe(loreCard(IMPERIAL_AUTHORITY))
    expect(FATE_LORE.map((c) => c.id)).toEqual([
      IMPERIAL_AUTHORITY,
      GOLEM_BEACON,
      GOLEM_HEARTH,
      PIRATE_HOARD,
      WELL_OF_EMPATHY,
      OATH_OF_PEACE,
      CLAIMS_OF_NOBILITY,
      SONG_OF_THE_BANNER,
      PLANET_HAMMER,
      BOOK_OF_LIBERATION,
      PEOPLES_HERO,
      IRE_OF_THE_KEEPERS,
      GREEN_VAULT,
      IRE_OF_THE_TYCOONS,
      BLIGHT_SOCIETY,
      VOW_OF_SURVIVAL,
      CATAPULT_OVERDRIVE,
      VOW_OF_FAIRNESS,
      SOWER_OF_DIVISION,
      BLIGHT_FURY,
      BLIGHT_HUNGER,
      ADVOCATE_GUILD_LOYALTY,
      WARDENS_LEVY,
      SPIRIT_OF_FREEDOM,
    ])
    expect(courtCard(IMPERIAL_AUTHORITY)).toEqual({ id: IMPERIAL_AUTHORITY, name: 'Imperial Authority', kind: 'lore' })
  })

  it('findLore answers undefined for a card that is not lore, where loreCard throws', () => {
    for (const id of [DEALMAKERS, 'bc01', IMPERIAL_COUNCIL.id, 'nothing']) {
      expect(findLore(id), id).toBeUndefined()
      expect(() => loreCard(id)).toThrow('unknown lore card')
    }
    // And it finds the ordinary lore as well as the fates'.
    expect(findLore('lore06')?.name).toBe('Signal Breaker')
  })

  it('none of them is in a base deck, a lore pool or the campaign’s Vox cards', () => {
    const decks = [...BASE_COURT, ...CAMPAIGN_VOX].map((c) => c.id)
    expect(decks).not.toContain(DEALMAKERS)
    expect(decks).not.toContain(PARADE_FLEETS)
    expect(decks).not.toContain(MERCHANT_LEAGUE)
    expect(decks).not.toContain(GUILD_INVESTIGATORS)
    expect(decks).not.toContain(GUILD_OVERSEERS)
    expect(decks).not.toContain(IMPERIAL_AUTHORITY)
    expect(LORE.map((c) => c.id)).not.toContain(IMPERIAL_AUTHORITY)
    // Every pool a draft can be dealt from, the widest included.
    for (const [expansion, unofficial] of [[false, false], [true, false], [true, true]] as const) {
      expect(lorePool(expansion, unofficial).map((c) => c.id)).not.toContain(IMPERIAL_AUTHORITY)
    }
  })

  it('no base game has any of them anywhere', () => {
    for (const [board, factions] of [
      ['Board2Frontiers', ['red', 'blue']],
      ['Board3MixUp', ['red', 'yellow', 'blue']],
      ['Board4MixUp1', ['red', 'yellow', 'blue', 'white']],
    ] as const) {
      const state = startGame({ board, factions: [...factions], seed: 3 }).state
      expect(locationOf(state.courtCards, DEALMAKERS), board).toBeUndefined()
      expect(locationOf(state.courtCards, PARADE_FLEETS), board).toBeUndefined()
      expect(locationOf(state.courtCards, MERCHANT_LEAGUE), board).toBeUndefined()
      expect(locationOf(state.courtCards, GUILD_INVESTIGATORS), board).toBeUndefined()
      expect(locationOf(state.courtCards, GUILD_OVERSEERS), board).toBeUndefined()
      expect(locationOf(state.courtCards, IMPERIAL_AUTHORITY), board).toBeUndefined()
      // And no card is attached anywhere: the pile is a mode's, registered when it first attaches.
      expect([...state.courtCards.contents.keys()].filter((l) => l.startsWith('court:attached:')), board).toEqual([])
      for (const f of factions) {
        expect(hasGuild(state, f, DEALMAKERS)).toBe(false)
        expect(hasGuild(state, f, PARADE_FLEETS)).toBe(false)
      }
    }
  })

  it('a held Dealmakers counts as the Psionic it is', () => {
    const state = base()
    const before = metric(state, 'red', 'Empath')
    const held = holding(state, 'red', DEALMAKERS)
    expect(hasGuild(held, 'red', DEALMAKERS)).toBe(true)
    expect(hasGuild(held, 'yellow', DEALMAKERS)).toBe(false)
    expect(metric(held, 'red', 'Empath')).toBe(before + 1)
  })

  it('a held Parade Fleets counts as the Fuel it is', () => {
    const state = base()
    const before = metric(state, 'red', 'Tycoon')
    const held = holding(state, 'red', PARADE_FLEETS)
    expect(hasGuild(held, 'red', PARADE_FLEETS)).toBe(true)
    expect(metric(held, 'red', 'Tycoon')).toBe(before + 1)
    // It has no alternative for a menu to offer: what it does, it does on a declaration.
    expect(FATE_ALTS.map((a) => a.card)).not.toContain(PARADE_FLEETS)
  })
})

describe('bargainSlots: the court cards a rival could secure', () => {
  it('is empty while nobody has agents in the court', () => {
    expect(bargainSlots(base(), 'red')).toEqual([])
  })

  it('names the rival with more agents on a card than anyone else, and how many', () => {
    let state = agentsTo(base(), 'yellow', 2, 2)
    state = agentsTo(state, 'red', 2, 1)
    expect(bargainSlots(state, 'red')).toEqual([{ slot: 2, rival: 'yellow', agents: 2 }])
  })

  it('never names the asker: a card you lead yourself is yours to secure', () => {
    let state = agentsTo(base(), 'red', 3, 2)
    state = agentsTo(state, 'yellow', 3, 1)
    expect(bargainSlots(state, 'red')).toEqual([])
    // The same card, asked for the player who trails on it.
    expect(bargainSlots(state, 'yellow')).toEqual([{ slot: 3, rival: 'red', agents: 2 }])
    expect(bargainSlots(state, 'blue')).toEqual([{ slot: 3, rival: 'red', agents: 2 }])
  })

  it('names nobody on a tie, between rivals or with the asker', () => {
    let rivals = agentsTo(base(), 'yellow', 1, 2)
    rivals = agentsTo(rivals, 'blue', 1, 2)
    expect(bargainSlots(rivals, 'red')).toEqual([])

    let withAsker = agentsTo(base(), 'yellow', 1, 2)
    withAsker = agentsTo(withAsker, 'red', 1, 2)
    expect(bargainSlots(withAsker, 'red')).toEqual([])
    // Blue is not level with anyone and still cannot be named: it does not lead.
    expect(bargainSlots(agentsTo(withAsker, 'blue', 1, 1), 'red')).toEqual([])
  })

  it('needs a strict lead over every other player, not only over the asker', () => {
    let state = agentsTo(base(), 'yellow', 4, 3)
    state = agentsTo(state, 'blue', 4, 2)
    state = agentsTo(state, 'red', 4, 1)
    expect(bargainSlots(state, 'red')).toEqual([{ slot: 4, rival: 'yellow', agents: 3 }])
  })

  it('lists each card once, in court order', () => {
    let state = agentsTo(base(), 'blue', 4, 1)
    state = agentsTo(state, 'yellow', 1, 2)
    expect(bargainSlots(state, 'red')).toEqual([
      { slot: 1, rival: 'yellow', agents: 2 },
      { slot: 4, rival: 'blue', agents: 1 },
    ])
  })

  it('skips a slot with no card in it, whoever stands there', () => {
    let state = agentsTo(base(), 'yellow', 2, 2)
    const card = contentsOf(state.courtCards, CourtPile.slot(2))[0]!
    state = { ...state, courtCards: move(state.courtCards, card, CourtPile.discard()) }
    expect(bargainSlots(state, 'red')).toEqual([])
  })

  it('reads the court a mode has widened, and only that court', () => {
    // A slot 0 holding the Council, as the campaign sets it. Without the hook it is not court.
    const set: GameState = {
      ...base(),
      courtCards: place(register(base().courtCards, CourtPile.slot(0)), [IMPERIAL_COUNCIL.id], CourtPile.slot(0)),
      figures: register(base().figures, Location.court(0)),
    }
    const stood = agentsTo(set, 'yellow', 0, 1)
    expect(slotsInCourt(stood)).not.toContain(0)
    expect(bargainSlots(stood, 'red')).toEqual([])

    const opened: GameState = { ...stood, hooks: { ...stood.hooks, courtSlots: () => [0, 1, 2, 3, 4] } }
    expect(bargainSlots(opened, 'red')).toEqual([{ slot: 0, rival: 'yellow', agents: 1 }])
  })
})

describe('the Bargain: Dealmakers’ alternative to Secure', () => {
  /** Red holds Dealmakers and yellow leads the card in slot 2. */
  const ready = (): GameState => agentsTo(holding(base(), 'red', DEALMAKERS), 'yellow', 2, 1)

  it('is the Fate sets\' alternative on Secure, printed on Dealmakers', () => {
    // Pacify too, a mode's own on Happy Hosts.
    expect(FATE_ALTS.filter((a) => a.on === 'Secure').map((a) => a.id)).toEqual(['bargain', 'pacify'])
    expect(guildAlt('bargain')).toMatchObject({ id: 'bargain', card: DEALMAKERS, on: 'Secure' })
    // A Guild card's alt: the holder is found among secured cards, not held lore.
    expect(guildAlt('bargain').source).toBeUndefined()
  })

  it('is offered to the holder when a rival leads a card', () => {
    expect(altsFor(ready(), 'red', 'Secure').map((a) => a.id)).toEqual(['bargain'])
    const menu = secureMenu(ready())
    expect(bargains(menu)).toHaveLength(1)
    expect(bargains(menu)[0]).toMatchObject({ faction: 'red', then: THEN })
    expect(String(bargains(menu)[0]!['label'])).toContain('Bargain')
  })

  it('makes Secure worth taking when it is the only thing Secure could do', () => {
    // Red leads nothing, so the plain Secure has no card to take.
    const state = ready()
    expect(offered(secureMenu(state)).filter((a) => a.type === 'action/secure')).toEqual([])
    expect(canTake(state, 'red', 'Secure', THEN)).toBe(true)
    // Without the card the same position has nothing to secure.
    expect(canTake(agentsTo(base(), 'yellow', 2, 1), 'red', 'Secure', THEN)).toBe(false)
  })

  it('is not offered with no card to bargain over', () => {
    const idle = holding(base(), 'red', DEALMAKERS)
    expect(altsFor(idle, 'red', 'Secure')).toEqual([])
    expect(bargains(secureMenu(idle))).toEqual([])

    // A card red leads is red's to secure and nobody's to bargain over.
    const leading = agentsTo(idle, 'red', 2, 1)
    expect(altsFor(leading, 'red', 'Secure')).toEqual([])
    expect(offered(secureMenu(leading)).filter((a) => a.type === 'action/secure')).toHaveLength(1)
  })

  it('is not offered to a player who does not hold the card', () => {
    const elsewhere = agentsTo(holding(base(), 'yellow', DEALMAKERS), 'blue', 2, 1)
    expect(altsFor(elsewhere, 'red', 'Secure')).toEqual([])
    expect(bargains(secureMenu(elsewhere))).toEqual([])
    // Nor to anyone in a game where nobody holds it.
    expect(bargains(secureMenu(agentsTo(base(), 'yellow', 2, 1)))).toEqual([])
  })

  it('is an alternative to Secure and to nothing else', () => {
    for (const on of ['Influence', 'Tax', 'Build', 'Move', 'Repair', 'Battle'] as const) {
      expect(altsFor(ready(), 'red', on).map((a) => a.id), on).not.toContain('bargain')
    }
  })

  it('is refused by the base rules, which do not know what it does', () => {
    const take: Action = { type: 'action/guild-alt', faction: 'red', alt: 'bargain', then: THEN }
    expect(() => advance(ready(), take, registry)).toThrow('Bargain is not resolved by the base rules')
  })
})

describe('Dealmakers cannot be raided away', () => {
  const STOP: Action = { type: 'test/stop' }
  const terminal = defaultRegistry().register({
    id: 'test-terminal',
    perform: (state: GameState, action: { type: string }) =>
      action.type === 'test/stop'
        ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
        : unhandled(state),
  })

  /** The raid red is offered after a battle against yellow that rolled `keys` keys. */
  function raid(state: GameState, keys: number): readonly Action[] {
    const ctx = {
      faction: 'red',
      system: state.board.systems[0],
      enemy: 'yellow',
      self: 0,
      intercepted: 0,
      ships: 0,
      buildings: 0,
      keys,
      razed: false,
      then: STOP,
    }
    // A red ship in the system, since a raid needs an attacking ship left (p14).
    const ship = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Ship')!
    const figures = move(state.figures, ship, Location.system(state.board.systems[0]!))
    const stoppable: GameState = { ...state, figures, ruleChain: [...state.ruleChain, 'test-terminal'] }
    const out = advance(stoppable, { type: 'battle/finish', ctx } as never, terminal)
    return out.continue.kind === 'ask' ? out.continue.actions.filter((a) => a.type === 'battle/raid-take') : []
  }

  /** Yellow with Dealmakers, a Guild card that has a key cost, and a resource to take. */
  function victim(): { state: GameState; other: string } {
    const other = MINING_INTEREST
    let state = holding(base(), 'yellow', DEALMAKERS)
    state = { ...state, courtCards: move(state.courtCards, other, CourtPile.secured('yellow')) }
    state = {
      ...state,
      resources: gain(state.resources, slotsOf(state, 'yellow'), 'Fuel', ResourceSlot.overflow('yellow')).tracker,
    }
    return { state, other }
  }

  it('a raid with every key there is offers the victim’s other cards and never Dealmakers', () => {
    const { state, other } = victim()
    const takes = raid(state, 6)
    const cards = takes.filter((a) => a['kind'] === 'card').map((a) => a['target'])

    // The raid is real: it reaches yellow's other card and its resources.
    expect(cards).toContain(other)
    expect(takes.some((a) => a['kind'] === 'resource')).toBe(true)
    expect(cards).not.toContain(DEALMAKERS)
    expect(takes.every((a) => (a['cost'] as number) > 0)).toBe(true)
  })

  it('a victim holding only Dealmakers has no card to lose', () => {
    const state = holding(base(), 'yellow', DEALMAKERS)
    expect(raid(state, 6).filter((a) => a['kind'] === 'card')).toEqual([])
  })

  it('and neither can the other Fate sets’ Guild cards, which are printed with the same X', () => {
    for (const card of [PARADE_FLEETS, MERCHANT_LEAGUE, GUILD_INVESTIGATORS, GUILD_OVERSEERS]) {
      const { state, other } = victim()
      const cards = raid(holding(state, 'yellow', card), 6)
        .filter((a) => a['kind'] === 'card')
        .map((a) => a['target'])
      expect(cards, card).toEqual([other])
      expect(raid(holding(base(), 'yellow', card), 6).filter((a) => a['kind'] === 'card'), card).toEqual([])
    }
  })
})

// --- Guild Investigators, Recover: the pieces the engine keeps ---------------------------------

/** The base deck's Guild cards, from the top. */
const deckGuilds = (state: GameState): string[] =>
  contentsOf(state.courtCards, CourtPile.deck()).filter((id) => courtCard(id).kind === 'guild')

/** Discard `ids` from the deck, in that order, so the last is the pile's top. */
const discarding = (state: GameState, ...ids: string[]): GameState => ({
  ...state,
  courtCards: ids.reduce((t, id) => move(t, id, CourtPile.discard()), state.courtCards),
})

/** Attach `card` to the card in `slot`, as a mode does: the pile is registered when first used. */
const attaching = (state: GameState, slot: number, card: string): GameState => {
  const pile = CourtPile.attached(slot)
  const courtCards = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: move(courtCards, card, pile) }
}

describe('topDiscardedGuild: the card Recover attaches', () => {
  it('is undefined while the Court discard holds no Guild card', () => {
    expect(topDiscardedGuild(base())).toBeUndefined()
    const vox = contentsOf(base().courtCards, CourtPile.deck()).find((id) => courtCard(id).kind === 'vox')!
    expect(topDiscardedGuild(discarding(base(), vox))).toBeUndefined()
  })

  it('is the Guild card discarded last, past any Vox card on top of it', () => {
    const [a, b] = deckGuilds(base())
    const vox = contentsOf(base().courtCards, CourtPile.deck()).find((id) => courtCard(id).kind === 'vox')!
    expect(topDiscardedGuild(discarding(base(), a!, b!))).toBe(b)
    expect(topDiscardedGuild(discarding(base(), b!, a!))).toBe(a)
    expect(topDiscardedGuild(discarding(base(), a!, b!, vox))).toBe(b)
  })
})

describe('recoverSlots: the Court cards a card can be attached to', () => {
  it('is every card in the row while nobody has agents in the court', () => {
    expect(recoverSlots(base())).toEqual([1, 2, 3, 4])
  })

  it('leaves out a card with an agent on it, anyone’s', () => {
    expect(recoverSlots(agentsTo(base(), 'yellow', 2, 1))).toEqual([1, 3, 4])
    expect(recoverSlots(agentsTo(base(), 'red', 4, 1))).toEqual([1, 2, 3])
  })

  it('leaves out a card that already has one attached, and an empty slot', () => {
    const [card] = deckGuilds(base())
    expect(recoverSlots(attaching(base(), 3, card!))).toEqual([1, 2, 4])
    const host = contentsOf(base().courtCards, CourtPile.slot(1))[0]!
    const emptied: GameState = { ...base(), courtCards: move(base().courtCards, host, CourtPile.discard()) }
    expect(recoverSlots(emptied)).toEqual([2, 3, 4])
  })

  it('includes a mode’s slot 0 with a card in it, whether or not it is open to agents', () => {
    const set: GameState = {
      ...base(),
      courtCards: place(register(base().courtCards, CourtPile.slot(0)), [IMPERIAL_COUNCIL.id], CourtPile.slot(0)),
      figures: register(base().figures, Location.court(0)),
    }
    expect(slotsInCourt(set)).not.toContain(0)
    expect(recoverSlots(set)).toEqual([0, 1, 2, 3, 4])
    expect(recoverSlots(agentsTo(set, 'blue', 0, 1))).toEqual([1, 2, 3, 4])
  })

  it('attachedTo reads the card above a slot, and nothing where none was ever attached', () => {
    const [card] = deckGuilds(base())
    expect(attachedTo(base(), 2)).toBeUndefined()
    const attached = attaching(base(), 2, card!)
    expect(attachedTo(attached, 2)).toBe(card)
    expect(attachedTo(attached, 3)).toBeUndefined()
  })
})

describe('Recover: Guild Investigators’ alternative to Move', () => {
  const moveMenu = (state: GameState): RuleResult =>
    advance(state, { type: 'action/take', faction: 'red', action: 'Move', then: THEN }, registry)
  /** Red holds Guild Investigators and a Guild card lies in the Court discard. */
  const ready = (): GameState => discarding(holding(base(), 'red', GUILD_INVESTIGATORS), deckGuilds(base())[0]!)

  it('is the Fate sets’ alternative on Move, printed on Guild Investigators', () => {
    expect(FATE_ALTS.filter((a) => a.on === 'Move').map((a) => a.id)).toEqual(['recover'])
    expect(guildAlt('recover')).toMatchObject({ id: 'recover', card: GUILD_INVESTIGATORS, on: 'Move' })
    expect(guildAlt('recover').source).toBeUndefined()
  })

  it('is offered to the holder with a Guild card discarded and a card to attach it to', () => {
    expect(altsFor(ready(), 'red', 'Move').map((a) => a.id)).toContain('recover')
    const recover = offered(moveMenu(ready())).filter((a) => a.type === 'action/guild-alt' && a['alt'] === 'recover')
    expect(recover).toHaveLength(1)
    expect(String(recover[0]!['label'])).toContain('Recover')
  })

  it('is not offered with no Guild card discarded, nor with every card held by agents', () => {
    expect(altsFor(holding(base(), 'red', GUILD_INVESTIGATORS), 'red', 'Move').map((a) => a.id)).not.toContain('recover')
    let full = ready()
    for (const slot of [1, 2, 3, 4]) full = agentsTo(full, 'blue', slot, 1)
    expect(altsFor(full, 'red', 'Move').map((a) => a.id)).not.toContain('recover')
  })

  it('is not offered to a player who does not hold the card', () => {
    const elsewhere = discarding(holding(base(), 'yellow', GUILD_INVESTIGATORS), deckGuilds(base())[0]!)
    expect(altsFor(elsewhere, 'red', 'Move').map((a) => a.id)).not.toContain('recover')
  })

  it('is refused by the base rules, which do not know what it does', () => {
    const take: Action = { type: 'action/guild-alt', faction: 'red', alt: 'recover', then: THEN }
    expect(() => advance(ready(), take, registry)).toThrow('Recover is not resolved by the base rules')
  })
})

describe('Secure takes the card attached to the one secured', () => {
  /** Red leads the card in slot 2, which has a Guild card attached. */
  const ready = (): { state: GameState; host: string; card: string } => {
    const card = deckGuilds(base()).at(-1)!
    const state = agentsTo(attaching(base(), 2, card), 'red', 2, 1)
    return { state, host: contentsOf(state.courtCards, CourtPile.slot(2))[0]!, card }
  }

  it('both go to the securer, and the slot is refilled from the deck as usual', () => {
    const { state, host, card } = ready()
    const top = contentsOf(state.courtCards, CourtPile.deck())[0]!
    const out = advance(state, { type: 'action/secure', faction: 'red', slot: 2, then: THEN }, registry).state
    if (courtCard(host).kind === 'guild') expect(hasGuild(out, 'red', host)).toBe(true)
    expect(hasGuild(out, 'red', card)).toBe(true)
    expect(attachedTo(out, 2)).toBeUndefined()
    expect(contentsOf(out.courtCards, CourtPile.slot(2))).toEqual([top])
    expect(out.log.some((l) => l.includes(`also took ${courtCard(card).name}`))).toBe(true)
  })

  it('a card with nothing attached is secured as before', () => {
    const state = agentsTo(base(), 'red', 3, 1)
    const out = advance(state, { type: 'action/secure', faction: 'red', slot: 3, then: THEN }, registry).state
    expect(out.log.some((l) => l.includes('also took'))).toBe(false)
  })
})

// --- Guild Overseers: where its holder stands in a declared ambition ---------------------------

describe('wouldPlace: first, tied for first, or second alone', () => {
  /** `n` of `of`'s agents as `f`'s captives: Tyrant counts them, and nobody starts with any. */
  const captives = (state: GameState, f: FactionId, of: FactionId, n: number): GameState => {
    let figures = state.figures
    const agents = contentsOf(figures, Location.reserve(of)).filter((id) => parseFigureId(id).piece === 'Agent')
    for (const id of agents.slice(0, n)) figures = move(figures, id, Location.captives(f))
    return { ...state, figures }
  }
  const at = (counts: Partial<Record<FactionId, number>>): GameState => {
    let state = base()
    for (const [f, n] of Object.entries(counts) as [FactionId, number][]) {
      state = captives(state, f, f === 'red' ? 'blue' : 'red', n)
    }
    return state
  }
  const placed = (state: GameState): FactionId[] => THREE.filter((f) => wouldPlace(state, f, 'Tyrant'))

  it('nobody places with nothing to count', () => {
    expect(placed(base())).toEqual([])
  })

  it('first and second place, and nobody third', () => {
    expect(placed(at({ red: 2, yellow: 1 }))).toEqual(['red', 'yellow'])
    expect(placed(at({ red: 3, yellow: 2, blue: 1 }))).toEqual(['red', 'yellow'])
  })

  it('everyone tied for first places, and nobody below them', () => {
    expect(placed(at({ red: 2, yellow: 2, blue: 1 }))).toEqual(['red', 'yellow'])
  })

  it('nobody tied for second places', () => {
    expect(placed(at({ red: 2, yellow: 1, blue: 1 }))).toEqual(['red'])
  })

  it('placesInDeclared reads only the ambitions declared', () => {
    const state = at({ red: 2, yellow: 1 })
    expect(placesInDeclared(state, 'red')).toBe(false)
    const tyrant: GameState = { ...state, declared: [{ ambition: 'Tyrant', marker: { high: 3, low: 2 }, round: 1 }] }
    expect(placesInDeclared(tyrant, 'red')).toBe(true)
    expect(placesInDeclared(tyrant, 'yellow')).toBe(true)
    expect(placesInDeclared(tyrant, 'blue')).toBe(false)
    const keeper: GameState = { ...state, declared: [{ ambition: 'Keeper', marker: { high: 3, low: 2 }, round: 1 }] }
    expect(placesInDeclared(keeper, 'red')).toBe(wouldPlace(state, 'red', 'Keeper'))
  })
})

describe("the Planet Breaker's cards: Sycophants and Hammer Fragments", () => {
  /** Red holds Sycophants and Arms Union, both Weapon cards. */
  function armed(): GameState {
    const state = holding(base(), 'red', SYCOPHANTS)
    return { ...state, courtCards: move(state.courtCards, 'bc11', CourtPile.secured('red')) }
  }

  it('Sycophants is a protected Weapon Guild card, kept when its holder Provokes Outrage', () => {
    expect(courtCard(SYCOPHANTS)).toMatchObject({ name: 'Sycophants', kind: 'guild', suit: 'Weapon', keys: 0, keptOnOutrage: true })
    expect(isProtected(SYCOPHANTS)).toBe(true)
    const next = provokeOutrage(armed(), 'red', 'Weapon')
    expect(hasGuild(next, 'red', SYCOPHANTS)).toBe(true)
    expect(hasGuild(next, 'red', 'bc11')).toBe(false)
    expect(next.log.at(-1)).toBe('red lost Arms Union to the outrage')
  })

  it('a mode hears of each Outrage provoked, once its cards are gone (`outrageProvoked`)', () => {
    const heard: string[] = []
    const state: GameState = {
      ...armed(),
      hooks: {
        outrageProvoked: (s, faction, r) => {
          const done = s.outraged[faction]?.includes(r) === true && !hasGuild(s, 'red', 'bc11')
          heard.push(`${faction} ${r}${done ? '' : ', too soon'}`)
          return { ...s, log: [...s.log, 'heard'] }
        },
      },
    }
    const next = provokeOutrage(provokeOutrage(state, 'red', 'Weapon'), 'yellow', 'Fuel')
    expect(heard).toEqual(['red Weapon', 'yellow Fuel'])
    expect(next.log.filter((l) => l === 'heard')).toHaveLength(2)
    // A hook with nothing to say leaves the state as the rule left it.
    const quiet = { ...armed(), hooks: { outrageProvoked: () => undefined } }
    const said = provokeOutrage(quiet, 'red', 'Weapon')
    const plain = provokeOutrage(armed(), 'red', 'Weapon')
    expect(said.log).toEqual(plain.log)
    expect(said.outraged).toEqual(plain.outraged)
    expect(contentsOf(said.courtCards, CourtPile.secured('red'))).toEqual(contentsOf(plain.courtCards, CourtPile.secured('red')))
  })

  it("Sycophants' Prelude places 3 ships as a ship placer's does, or is a plain discard with no ship to place", () => {
    const state = holding(base(), 'red', SYCOPHANTS)
    expect(state.board.systems.some((s) => rules(state, 'red', s))).toBe(true)
    expect(guildPreludes(state, 'red')).toContainEqual({ kind: 'ships', card: SYCOPHANTS })
    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Ship')) {
      figures = move(figures, id, Location.system(state.board.systems[0]!))
    }
    const none = guildPreludes({ ...state, figures }, 'red').filter((g) => g.card === SYCOPHANTS)
    expect(none).toEqual([{ kind: 'discard-card', card: SYCOPHANTS }])
  })

  it("Repair Hammer is the fate's own alternative to Repair, open where the mode says", () => {
    expect(guildAlt('hammer')).toMatchObject({ card: HAMMER_FRAGMENTS, source: 'fate', on: 'Repair' })
    expect(FATE_ALTS.map((a) => a.id)).toContain('hammer')
    const state = base()
    expect(altsFor(state, 'red', 'Repair').map((a) => a.id)).not.toContain('hammer')
    const open = { ...state, hooks: { altReady: (_s: GameState, f: FactionId, alt: string) => f === 'red' && alt === 'hammer' } }
    expect(altsFor(open, 'red', 'Repair').map((a) => a.id)).toEqual(['hammer'])
    expect(altsFor(open, 'yellow', 'Repair').map((a) => a.id)).toEqual([])
    expect(altsFor(open, 'red', 'Build').map((a) => a.id)).not.toContain('hammer')
  })
})

describe("the Planet Breaker's Breaking Worlds: the Planet Hammer, the Refugees and the Broken Worlds", () => {
  const all = (state: GameState): GameState => ({ ...state, hooks: { ...state.hooks, altReady: () => true } })
  const withHammer = (state: GameState, faction: FactionId): GameState => ({
    ...state,
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), PLANET_HAMMER] },
  })

  it('the five Refugees are Guild cards of 2 keys, one of each type, in no deck and not protected', () => {
    expect(REFUGEES.map((id) => courtCard(id))).toEqual([
      expect.objectContaining({ id: 'f11-05', name: 'Forgeworld Refugees', kind: 'guild', suit: 'Material', keys: 2 }),
      expect.objectContaining({ id: 'f11-06', name: 'Blazeworld Refugees', kind: 'guild', suit: 'Fuel', keys: 2 }),
      expect.objectContaining({ id: 'f11-07', name: 'Deadworld Refugees', kind: 'guild', suit: 'Weapon', keys: 2 }),
      expect.objectContaining({ id: 'f11-08', name: 'Lostworld Refugees', kind: 'guild', suit: 'Relic', keys: 2 }),
      expect.objectContaining({ id: 'f11-09', name: 'Heartworld Refugees', kind: 'guild', suit: 'Psionic', keys: 2 }),
    ])
    for (const id of REFUGEES) {
      expect(isProtected(id)).toBe(false)
      expect(BASE_COURT.map((c) => c.id)).not.toContain(id)
      expect(locationOf(base().courtCards, id)).toBeUndefined()
    }
  })

  it("Prepare and Break World are the Planet Hammer's, on a Build and a Battle, for its holder where the mode says", () => {
    expect(guildAlt('prepare')).toMatchObject({ card: PLANET_HAMMER, source: 'lore', on: 'Build' })
    expect(guildAlt('break')).toMatchObject({ card: PLANET_HAMMER, source: 'lore', on: 'Battle' })
    const open = all(base())
    // Without the lore, nothing; with it, only its holder.
    expect(altsFor(open, 'red', 'Build').map((a) => a.id)).not.toContain('prepare')
    const held = withHammer(open, 'red')
    expect(altsFor(held, 'red', 'Build').map((a) => a.id)).toContain('prepare')
    expect(altsFor(held, 'red', 'Battle').map((a) => a.id)).toEqual(['break'])
    expect(altsFor(held, 'yellow', 'Battle').map((a) => a.id)).toEqual([])
    // Closed where the mode says, and open with no battle to declare: Break World alone puts Battle on the menu.
    const closed = withHammer(base(), 'red')
    expect(altsFor(closed, 'red', 'Battle')).toEqual([])
    expect(canTake(closed, 'red', 'Battle', THEN)).toBe(false)
    expect(canTake(held, 'red', 'Battle', THEN)).toBe(true)
  })

  it("each Refugees card's Resettle is a Build for its holder, closed with its holder's Guild actions", () => {
    for (const id of REFUGEES) expect(guildAlt(`resettle-${id}`)).toMatchObject({ card: id, on: 'Build' })
    const open = all(base())
    expect(altsFor(open, 'red', 'Build').map((a) => a.id).filter((id) => id.startsWith('resettle-'))).toEqual([])
    const held = holding(open, 'red', REFUGEES[0]!)
    expect(altsFor(held, 'red', 'Build').map((a) => a.id)).toContain(`resettle-${REFUGEES[0]}`)
    expect(altsFor(held, 'red', 'Build').map((a) => a.id)).not.toContain(`resettle-${REFUGEES[1]}`)
    const overseen = { ...held, hooks: { ...held.hooks, mayUseGuildActions: () => false } }
    expect(altsFor(overseen, 'red', 'Build').map((a) => a.id)).not.toContain(`resettle-${REFUGEES[0]}`)
  })

  it('a planet a mode closes has no building slots (`slotsClosed`), and every other keeps its own', () => {
    const state = base()
    const planet = state.board.systems.find((s) => freeSlots(state, s) > 0)!
    const others = state.board.systems.filter((s) => s !== planet).map((s) => freeSlots(state, s))
    const closed = { ...state, hooks: { ...state.hooks, slotsClosed: (_s: GameState, s: string) => s === planet } }
    expect(freeSlots(closed, planet)).toBe(0)
    expect(state.board.systems.filter((s) => s !== planet).map((s) => freeSlots(closed, s))).toEqual(others)
  })

  it('mayBattle: something to roll there and a rival it may harm', () => {
    const state = base()
    const [a, b] = state.board.systems.filter((s) => !s.endsWith('Gate'))
    let figures = state.figures
    const ship = (f: FactionId) => contentsOf(figures, Location.reserve(f)).find((id) => parseFigureId(id).piece === 'Ship')!
    figures = move(figures, ship('red'), Location.system(a!))
    figures = move(figures, ship('yellow'), Location.system(a!))
    figures = move(figures, ship('blue'), Location.system(b!))
    const set = { ...state, figures }
    expect(mayBattle(set, 'red', a!, 'yellow')).toBe(true)
    expect(mayBattle(set, 'red', a!, 'blue')).toBe(false)
    expect(mayBattle(set, 'blue', a!, 'red')).toBe(false)
    const truce = { ...set, hooks: { ...set.hooks, mayHarm: () => false } }
    expect(mayBattle(truce, 'red', a!, 'yellow')).toBe(false)
  })
})
