/**
 * The Partisan kept for Act II (Fate 6, `peoples-hero.ts`), PR K3 of docs/29: offered to a player
 * who completed as the Partisan; the setup, which makes Partisan Seizing a law and gives People's
 * Hero; the law's seize, asked of every player; the objective, by the cards led with the
 * initiative and by the Outrage People's Hero returns; and People's Hero after each kind of
 * declaration.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  GALACTIC_BARDS,
  INFORMANTS,
  LATTICE_SPIES,
  LESSER_REGENT,
  Location,
  PEOPLES_HERO,
  RULES_VERSION,
  STONE_SPEAKERS,
  SYCOPHANTS,
  advance,
  applyExternal,
  chapterAmbitionable,
  contentsOf,
  hasGuild,
  hasLore,
  isOutraged,
  move,
  outragedResources,
  parseFigureId,
  place,
  provokeOutrage,
  recordRulesVersion,
  securedCards,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  PARTISAN_ACT_TWO_OBJECTIVE,
  PARTISAN_SEIZING_LAW,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fateInfo,
  fatesForSeats,
  heroOutrages,
  isBuilt,
  nextFateOf,
  objectiveOf,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { PARTISAN_ACT_TWO } from '../src/peoples-hero.js'
import { lawInForce } from '../src/state.js'

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const run = (state: GameState, action: Action): RuleResult =>
  advance({ ...state, ruleChain: [...state.ruleChain, 'test-terminal'] }, action, registry)
const asked = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const askedOf = (r: RuleResult): FactionId | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const labels = (r: RuleResult): string[] => asked(r).map((a) => String(a['label']))
const types = (r: RuleResult): string[] => asked(r).map((a) => a.type)
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return applyExternal(r, pick, registry)
}

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Partisan. */
function afterSetup(players = 3, rulesVersion?: number, seed = 5): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, { yellow: 'partisan' }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** These Guild cards, and no others, secured by `faction`. */
function guilds(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let { courtCards } = state
  for (const id of securedCards(state, faction)) courtCards = move(courtCards, id, CourtPile.discard())
  const pile = CourtPile.secured(faction)
  for (const id of cards) courtCards = courtCards.at.has(id) ? move(courtCards, id, pile) : place(courtCards, [id], pile)
  return { ...state, courtCards }
}

/** `faction`'s hand made exactly `cards`, the rest back to the deck. */
function withHand(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
  let next = state.cards
  for (const id of contentsOf(next, CardLocation.hand(faction))) next = move(next, id, CardLocation.deck())
  for (const id of cards) next = move(next, id, CardLocation.hand(faction))
  return { ...state, cards: next }
}

/** What a table is set up with. */
interface Table {
  readonly players?: number
  /** The Guild cards each player holds. None for a player left out. */
  readonly guilds?: Partial<Record<FactionId, readonly string[]>>
  /** The Outrage each player comes to Act II with. */
  readonly outrage?: Partial<Record<FactionId, readonly Resource[]>>
}

/** Act II with yellow the Partisan kept and set up, holding no Guild card or Outrage but those asked for. */
function table({ players = 3, guilds: held = {}, outrage = {} }: Table = {}): GameState {
  let state: GameState = { ...afterSetup(players), act: 2, chapter: 1, round: 1, current: 'yellow', usedThisTurn: [], declared: [], seized: undefined }
  for (const f of state.factions) {
    state = guilds(state, f, [])
    for (const r of outrage[f] ?? []) state = provokeOutrage(state, f, r)
  }
  for (const f of state.factions) state = guilds(state, f, held[f] ?? [])
  state = withCampaignState(state, { objectives: {} })
  return PARTISAN_ACT_TWO.setUp(state, 'yellow', STOP).state
}

const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')
const inSupply = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent')

// Guild cards by suit: two Weapon, two Relic and two Psionic that are no fate's own.
const ARMS_UNION = 'bc11'
const PRISON_WARDENS = 'bc12'
const SKIRMISHERS = 'bc13'
const LOYAL_MARINES = 'bc15'
const FARSEERS = 'bc17'
const SECRET_ORDER = 'bc18'
const SWORN_GUARDIANS = 'bc22'
const RELIC_FENCE = 'bc24'

// --- keeping the fate ----------------------------------------------------------------------------

describe('a Partisan who completed Act I', () => {
  /** The last chapter's win check, with the Partisan's objective complete. */
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }
  const asksYellow = (r: RuleResult): boolean => askedOf(r) === 'yellow' && asked(r)[0]!.type === 'campaign/choose-fate'

  it('is offered the fate to keep, and Act II is set up with it, their Outrage still there', () => {
    let r = endAct(provokeOutrage(provokeOutrage(afterSetup(2), 'yellow', 'Fuel'), 'yellow', 'Relic'))
    while (!asksYellow(r)) r = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('partisan')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'partisan')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('partisan')

    r = applyExternal(r, asked(r)[0]!, registry)
    for (let i = 0; i < 60 && marker(r.state) === undefined; i++) r = applyExternal(r, asked(r)[0]!, registry)
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('partisan')
    expect(marker(r.state)).toBe(18)
    expect(lawInForce(r.state, PARTISAN_SEIZING_LAW)).toBe(true)
    expect(hasLore(r.state, 'yellow', PEOPLES_HERO)).toBe(true)
    expect(outragedResources(r.state, 'yellow')).toEqual(['Fuel', 'Relic'])
    // Act I's cards come too: Informants, and Galactic Bards from the completed Resolution card.
    expect(hasGuild(r.state, 'yellow', INFORMANTS)).toBe(true)
    expect(hasGuild(r.state, 'yellow', GALACTIC_BARDS)).toBe(true)
  })

  it('is not, in a game recorded before the Partisan was built for Act II', () => {
    const r = endAct(afterSetup(2, 24))
    expect(isBuilt('partisan', 2, 24)).toBe(false)
    expect(isBuilt('partisan', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('partisan')
    expect(r.state.log.join('\n')).toContain('the Partisan is not built for Act II')
  })
})

describe('the setup', () => {
  it("puts the law in force, gives People's Hero and puts the marker on 18, 14 or 12, and nothing else", () => {
    expect(PARTISAN_ACT_TWO_OBJECTIVE).toEqual({ 2: 18, 3: 14, 4: 12 })
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      expect(campaignState(before).laws).toBeUndefined()
      const r = PARTISAN_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(marker(r.state)).toBe(PARTISAN_ACT_TWO_OBJECTIVE[players])
      expect(r.continue).toEqual(C.then(STOP))
      const { laws, objectives: _marker, ...rest } = campaignState(r.state)
      const { laws: _none, objectives: _was, ...was } = campaignState(before)
      expect(laws).toEqual([PARTISAN_SEIZING_LAW])
      expect(rest).toEqual(was)
      expect(r.state.lores['yellow']).toEqual([...(before.lores['yellow'] ?? []), PEOPLES_HERO])
      expect({ ...r.state, ext: before.ext, log: before.log, lores: before.lores }).toEqual(before)
    }
  })

  it('keeps the laws already in force', () => {
    const before = withCampaignState({ ...afterSetup(), act: 2 }, { laws: ['f01-04'] })
    expect(campaignState(PARTISAN_ACT_TWO.setUp(before, 'yellow', STOP).state).laws).toEqual(['f01-04', PARTISAN_SEIZING_LAW])
  })

  it('has its information by act', () => {
    expect(fateInfo('partisan', 1).objective).toBe('Sow Division in the Reach')
    expect(fateInfo('partisan', 2)).toMatchObject({
      objective: 'Show Your Leadership',
      cards: [PEOPLES_HERO],
      laws: [{ id: PARTISAN_SEIZING_LAW, name: 'Partisan Seizing' }],
    })
  })
})

// --- the law -------------------------------------------------------------------------------------

describe('the Partisan Seizing law', () => {
  /** Red led Administration-2, and `faction` is to follow with a hand of `cards`. */
  function following(state: GameState, faction: FactionId, cards: readonly string[]): GameState {
    const dealt = withHand(withHand(state, 'red', ['Administration-2']), faction, cards)
    return {
      ...dealt,
      initiativeOrder: ['red', ...state.factions.filter((f) => f !== 'red')],
      current: faction,
      cards: move(dealt.cards, 'Administration-2', CardLocation.played('red')),
      lead: { faction: 'red', cardId: 'Administration-2', suit: 'Administration', strength: 2, pips: 4, zeroed: false },
      roundPlays: [{ faction: 'red', cardId: 'Administration-2', kind: 'lead' }],
    }
  }
  const play = (state: GameState, faction: FactionId, kind: 'surpass' | 'copy' | 'pivot', card: string): RuleResult =>
    run(state, { type: `turn/${kind}`, faction, card, suit: card.split('-')[0] })

  it.each(['yellow', 'blue'] as const)('%s, after a Surpass, a Copy or a Pivot, seizes by Outrage and never by a discard', (faction) => {
    const state = following(table({ outrage: { [faction]: ['Relic'] } }), faction, ['Administration-5', 'Aggression-3', 'Construction-4'])
    for (const [kind, card] of [
      ['surpass', 'Administration-5'],
      ['copy', 'Construction-4'],
      ['pivot', 'Aggression-3'],
    ] as const) {
      const r = play(state, faction, kind, card)
      expect(askedOf(r)).toBe(faction)
      expect(labels(r)).toEqual([
        'Seize by provoking Material Outrage',
        'Seize by provoking Fuel Outrage',
        'Seize by provoking Weapon Outrage',
        'Seize by provoking Psionic Outrage',
        'Do not seize',
      ])
    }
  })

  it('a rival who seizes provokes the Outrage, loses its Guild cards but the Loyal, and has the initiative next round', () => {
    const state = following(table({ guilds: { blue: [ARMS_UNION, LOYAL_MARINES, RELIC_FENCE] } }), 'blue', ['Aggression-3', 'Construction-4'])
    const agents = inSupply(state, 'blue').length
    const r = choose(play(state, 'blue', 'pivot', 'Aggression-3'), 'Seize by provoking Weapon Outrage')
    expect(r.state.seized).toBe('blue')
    expect(outragedResources(r.state, 'blue')).toEqual(['Weapon'])
    expect(securedCards(r.state, 'blue')).toEqual([LOYAL_MARINES, RELIC_FENCE])
    expect(inSupply(r.state, 'blue')).toHaveLength(agents - 1)
    // No card was discarded for it.
    expect(contentsOf(r.state.cards, CardLocation.hand('blue'))).toEqual(['Construction-4'])
    expect(r.state.log).toContain('blue seized the initiative with Partisan Seizing')
    expect(run(r.state, { type: 'round/end' }).state.initiativeOrder[0]).toBe('blue')
  })

  it('is not asked of a player Outraged at every type, who goes on with their turn', () => {
    const all: readonly Resource[] = ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic']
    const r = play(following(table({ outrage: { blue: all } }), 'blue', ['Aggression-3', 'Construction-4']), 'blue', 'pivot', 'Aggression-3')
    expect(r.state.seized).toBeUndefined()
    expect(types(r).some((t) => t === 'turn/seize' || t === 'campaign/partisan-seize')).toBe(false)
  })

  it('Lattice Spies still seizes, beside it', () => {
    const state = following(table({ guilds: { blue: [LATTICE_SPIES] } }), 'blue', ['Aggression-3'])
    const r = play(state, 'blue', 'pivot', 'Aggression-3')
    expect(types(r)).toContain('turn/lattice-seize')
    expect(types(r)).not.toContain('turn/seize')
    const spied = choose(r, 'Seize with Lattice Spies')
    expect(spied.state.seized).toBe('blue')
    expect(outragedResources(spied.state, 'blue')).toEqual([])
  })

  it('a 7 still seizes, and nobody is asked after it', () => {
    const state = following(table({ players: 4 }), 'blue', ['Administration-7', 'Construction-4'])
    const r = play(state, 'blue', 'surpass', 'Administration-7')
    expect(r.state.seized).toBe('blue')
    expect(types(r)).not.toContain('campaign/partisan-seize')
    const next = play({ ...following(state, 'white', ['Aggression-3', 'Construction-5']), seized: 'blue' }, 'white', 'pivot', 'Aggression-3')
    expect(types(next)).not.toContain('campaign/partisan-seize')
    expect(types(next)).not.toContain('turn/seize')
  })

  it('a player with no agent in supply still seizes, and the slot waits for one', () => {
    let state = following(table(), 'blue', ['Aggression-3', 'Construction-4'])
    let { figures } = state
    for (const id of inSupply(state, 'blue')) figures = move(figures, id, Location.captives('red'))
    state = { ...state, figures }
    const r = choose(play(state, 'blue', 'pivot', 'Aggression-3'), 'Seize by provoking Fuel Outrage')
    expect(r.state.seized).toBe('blue')
    expect(isOutraged(r.state, 'blue', 'Fuel')).toBe(true)
    expect(contentsOf(r.state.figures, Location.outrage('blue', 'Fuel'))).toEqual([])
  })

  it("offers Sycophants' ships to a holder who seizes by it", () => {
    const state = following(table({ guilds: { blue: [SYCOPHANTS] } }), 'blue', ['Aggression-3', 'Construction-4'])
    const r = choose(play(state, 'blue', 'pivot', 'Aggression-3'), 'Seize by provoking Fuel Outrage')
    expect(askedOf(r)).toBe('blue')
    expect(types(r)).toContain('campaign/planet-breaker-sycophants')
  })

  it('is not in force without a Partisan kept: a rival discards to seize, and may not provoke', () => {
    const state = following(withCampaignState(table(), { laws: undefined }), 'blue', ['Aggression-3', 'Construction-4'])
    expect(types(play(state, 'blue', 'pivot', 'Aggression-3'))).toEqual(['turn/seize', 'turn/skip-seize'])
    expect(() =>
      run(state, { type: 'campaign/partisan-seize', faction: 'blue', resource: 'Fuel', pips: 1, suit: 'Aggression' }),
    ).toThrow('does not seize by Partisan Seizing')
  })

  describe('and the objective', () => {
    it('counts a card led by a Partisan with the initiative, once', () => {
      const state = withHand({ ...table(), initiativeOrder: ['yellow', 'blue', 'red'] }, 'yellow', ['Aggression-3', 'Construction-4'])
      const r = run(state, { type: 'turn/lead', faction: 'yellow', card: 'Aggression-3', suit: 'Aggression' })
      expect(marker(r.state)).toBe(13)
      const at = r.state.log.findIndex((l) => l.startsWith('yellow led with Aggression-3'))
      expect(r.state.log[at + 1]).toBe('yellow advanced their objective 1 for playing a card with the initiative: 13 to go')
    })

    it('counts neither a rival leading, nor the play the Partisan seizes with, nor the marker coming to them', () => {
      const red = withHand({ ...table(), initiativeOrder: ['red', 'yellow', 'blue'], current: 'red' }, 'red', ['Aggression-3', 'Construction-4'])
      expect(marker(run(red, { type: 'turn/lead', faction: 'red', card: 'Aggression-3', suit: 'Aggression' }).state)).toBe(14)
      const seized = choose(play(following(table(), 'yellow', ['Aggression-3', 'Construction-4']), 'yellow', 'pivot', 'Aggression-3'), 'Seize by provoking Fuel Outrage')
      expect(marker(seized.state)).toBe(14)
      const next = run(seized.state, { type: 'round/end' })
      expect(next.state.initiativeOrder[0]).toBe('yellow')
      expect(marker(next.state)).toBe(14)
    })
  })
})

// --- People's Hero ---------------------------------------------------------------------------------

describe("People's Hero", () => {
  const Hero = (faction: FactionId): Action => ({ type: 'campaign/peoples-hero', faction, then: STOP })

  it('offers each Outrage the holder has more Guild cards of than each rival, and none', () => {
    const state = table({
      outrage: { yellow: ['Psionic', 'Weapon', 'Relic', 'Fuel'] },
      guilds: {
        yellow: [ARMS_UNION, PRISON_WARDENS, SWORN_GUARDIANS, INFORMANTS],
        red: [SKIRMISHERS, RELIC_FENCE],
      },
    })
    // Two Weapon to one, one Relic to one, one Psionic to none, and no Fuel at all.
    expect(heroOutrages(state, 'yellow')).toEqual([
      { resource: 'Fuel', mine: 0, most: 0, open: false },
      { resource: 'Weapon', mine: 2, most: 1, open: true },
      { resource: 'Relic', mine: 1, most: 1, open: false },
      { resource: 'Psionic', mine: 1, most: 0, open: true },
    ])
    const r = run(state, Hero('yellow'))
    expect(askedOf(r)).toBe('yellow')
    expect(labels(r)).toEqual(['Clear Weapon Outrage', 'Clear Psionic Outrage', 'Clear none'])
    for (const resource of ['Relic', 'Fuel', 'Material'] as const) {
      expect(() => run(state, { type: 'campaign/hero-clear', faction: 'yellow', resource, then: STOP })).toThrow(`cannot clear ${resource} Outrage`)
    }
  })

  it('compares with each rival alone, not with them all together', () => {
    const state = table({
      players: 4,
      outrage: { yellow: ['Weapon'] },
      guilds: { yellow: [ARMS_UNION, PRISON_WARDENS], red: [SKIRMISHERS], blue: [LOYAL_MARINES] },
    })
    expect(heroOutrages(state, 'yellow')).toEqual([{ resource: 'Weapon', mine: 2, most: 1, open: true }])
  })

  it('returns the agent, and advances the Partisan 1 for each Guild card they have, of every type', () => {
    const state = table({ outrage: { yellow: ['Weapon', 'Fuel'] }, guilds: { yellow: [ARMS_UNION, SWORN_GUARDIANS, INFORMANTS] } })
    const agents = inSupply(state, 'yellow').length
    const r = choose(run(state, Hero('yellow')), 'Clear Weapon Outrage')
    expect(stopped(r)).toBe(true)
    expect(outragedResources(r.state, 'yellow')).toEqual(['Fuel'])
    expect(inSupply(r.state, 'yellow')).toHaveLength(agents + 1)
    expect(marker(r.state)).toBe(11)
    expect(r.state.log.slice(-3)).toEqual([
      "yellow used People's Hero",
      'yellow cleared Weapon outrage',
      'yellow advanced their objective 3 for returning an Outrage with 3 Guild cards: 11 to go',
    ])
  })

  it('declined, moves nothing', () => {
    const state = table({ outrage: { yellow: ['Weapon'] }, guilds: { yellow: [ARMS_UNION] } })
    const r = choose(run(state, Hero('yellow')), 'Clear none')
    expect(stopped(r)).toBe(true)
    expect(outragedResources(r.state, 'yellow')).toEqual(['Weapon'])
    expect(marker(r.state)).toBe(14)
  })

  it('asks nothing with no Outrage, and says so with none it may clear', () => {
    const hook = (state: GameState): Action | undefined => state.hooks.afterDeclare!(state, 'yellow', STOP)
    expect(hook(table({ guilds: { yellow: [ARMS_UNION] } }))).toBeUndefined()
    const state = table({ outrage: { yellow: ['Weapon', 'Fuel'] }, guilds: { yellow: [ARMS_UNION], red: [SKIRMISHERS] } })
    expect(hook(state)).toEqual(Hero('yellow'))
    const r = run(state, Hero('yellow'))
    expect(stopped(r)).toBe(true)
    expect(r.state.log.at(-1)).toBe(
      "People's Hero: yellow has more Guild cards than each rival in no type they are Outraged at (Fuel and Weapon)",
    )
  })

  it("held by a rival, clears that rival's Outrage and moves no marker", () => {
    let state = table({ outrage: { yellow: ['Weapon'], blue: ['Weapon'] }, guilds: { yellow: [INFORMANTS], blue: [ARMS_UNION] } })
    state = { ...state, lores: { ...state.lores, yellow: [], blue: [PEOPLES_HERO] } }
    const { objectives } = campaignState(state)
    expect(state.hooks.afterDeclare!(state, 'yellow', STOP)).toBeUndefined()
    const r = choose(run(state, state.hooks.afterDeclare!(state, 'blue', STOP)!), 'Clear Weapon Outrage')
    expect(outragedResources(r.state, 'blue')).toEqual([])
    expect(outragedResources(r.state, 'yellow')).toEqual(['Weapon'])
    expect(campaignState(r.state).objectives).toEqual(objectives)
  })

  it('comes before the other cards a declaration leads to', () => {
    const state = table({ outrage: { yellow: ['Weapon'] }, guilds: { yellow: [ARMS_UNION, STONE_SPEAKERS] } })
    const first = run(state, state.hooks.afterDeclare!(state, 'yellow', STOP)!)
    expect(types(first)).toEqual(['campaign/hero-clear', 'action/skip'])
    for (const label of ['Clear Weapon Outrage', 'Clear none']) {
      expect(types(choose(first, label))).toEqual(['campaign/stone-end', 'action/skip'])
    }
  })

  describe('after each kind of declaration, once for each', () => {
    const OUTRAGE = { yellow: ['Weapon', 'Relic'] as const }
    const markers = chapterAmbitionable(1)
    /** Yellow with two Outrages open to People's Hero, and the markers to declare with. */
    const ready = (more: readonly string[] = []): GameState => ({
      ...table({ outrage: OUTRAGE, guilds: { yellow: [ARMS_UNION, SWORN_GUARDIANS, ...more] } }),
      ambitionable: markers,
      declared: [],
    })
    const offersHero = (r: RuleResult): boolean => types(r).includes('campaign/hero-clear')
    /** The hero's question answered, and not asked again of the same declaration. */
    const once = (r: RuleResult): RuleResult => {
      expect(offersHero(r)).toBe(true)
      expect(r.state.declared).toHaveLength(1)
      const cleared = choose(r, 'Clear Weapon Outrage')
      expect(offersHero(cleared)).toBe(false)
      return cleared
    }

    it('the lead card', () => {
      const state = withHand({ ...ready(), initiativeOrder: ['yellow', 'blue', 'red'] }, 'yellow', ['Aggression-3', 'Construction-4'])
      const led = run(state, { type: 'turn/lead', faction: 'yellow', card: 'Aggression-3', suit: 'Aggression' })
      const declare = asked(led).find((a) => a.type === 'ambition/declare')!
      const r = once(applyExternal(led, declare, registry))
      // 1 for the lead, then 1 for each of the 2 Guild cards.
      expect(marker(r.state)).toBe(11)
    })

    it("Galactic Bards, before the seize, so the type cleared may be provoked again", () => {
      const state = ready([GALACTIC_BARDS])
      const r = once(
        run(
          { ...state, initiativeOrder: ['red', 'yellow', 'blue'], roundPlays: [{ faction: 'yellow', cardId: 'Aggression-3', kind: 'pivot' }] },
          { type: 'turn/bards-declare', faction: 'yellow', ambition: 'Tyrant', pips: 1, suit: 'Aggression' },
        ),
      )
      expect(labels(r)).toContain('Seize by provoking Weapon Outrage')
      expect(labels(r)).not.toContain('Seize by provoking Relic Outrage')
    })

    it('Populist Demands', () => {
      const r = once(run(ready(), { type: 'vox/populist', faction: 'yellow', ambition: 'Tyrant', card: 'cc11', then: STOP }))
      expect(marker(r.state)).toBe(12)
    })

    it('a Lesser Regent, no longer counted once discarded', () => {
      const r = once(
        run(ready([LESSER_REGENT]), {
          type: 'campaign/lesser-regent-declare',
          faction: 'yellow',
          card: LESSER_REGENT,
          ambition: 'Tyrant',
          then: STOP,
        }),
      )
      expect(marker(r.state)).toBe(12)
    })

    it("a Liaison, attached to a Court card", () => {
      const state = ready(['f04-05'])
      const slot = [0, 1, 2, 3].find((s) => {
        const [host] = contentsOf(state.courtCards, CourtPile.slot(s))
        return host !== undefined && contentsOf(state.figures, Location.court(s)).length === 0
      })!
      once(run(state, { type: 'campaign/liaison-attach', faction: 'yellow', card: 'f04-05', slot, then: STOP }))
    })

    it('Witnesses', () => {
      once(run(ready(), { type: 'campaign/witness-declare', faction: 'yellow', ambition: 'Empath', then: STOP }))
    })

    it("Farseers' look comes first", () => {
      const state = ready([FARSEERS, SECRET_ORDER])
      const r = run(state, { type: 'vox/populist', faction: 'yellow', ambition: 'Tyrant', card: 'cc11', then: STOP })
      expect(types(r)).toContain('ambition/farseers-look')
      once(choose(r, 'Skip'))
    })

    it('two declarations in one turn, two offers', () => {
      const one = once(run(ready(), { type: 'vox/populist', faction: 'yellow', ambition: 'Tyrant', card: 'cc11', then: STOP }))
      const two = run(one.state, { type: 'campaign/witness-declare', faction: 'yellow', ambition: 'Empath', then: STOP })
      expect(labels(two)).toEqual(['Clear Relic Outrage', 'Clear none'])
      const r = choose(two, 'Clear Relic Outrage')
      expect(marker(r.state)).toBe(10)
      expect(outragedResources(r.state, 'yellow')).toEqual([])
    })
  })
})

// --- the Resolution card -------------------------------------------------------------------------

describe('the Resolution card', () => {
  it('names the cards of Act III for each outcome', () => {
    const cards = (completed: boolean): unknown[] =>
      PARTISAN_ACT_TWO.resolve!(table(), 'yellow', completed).map((e) => [e.kind, 'cards' in e ? e.cards : 'id' in e ? e.id : undefined])
    expect(cards(true)).toEqual([
      ['edict', 'f06-19'],
      ['to-court-deck', ['f06-20', 'f06-21']],
      ['scrap', ['f06-22', 'f06-23']],
    ])
    expect(cards(false)).toEqual([
      ['scrap', ['f06-19', 'f06-20', 'f06-21']],
      ['to-court-deck', ['f06-22', 'f06-23']],
    ])
  })
})

// --- whole games -----------------------------------------------------------------------------------

describe('whole games with a Partisan kept', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** A random player who keeps the Partisan, secures, declares, and seizes by Outrage now and then. */
  function player(actions: readonly Action[], random: () => number): Action {
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const first = (type: string): Action | undefined => actions.find((a) => a.type === type)
    const done = first('resources/arrange-done')
    if (done !== undefined) return done
    const kept = actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'partisan')
    if (kept !== undefined) return kept
    const call = first('campaign/summit-call')
    if (call !== undefined) return first('action/skip') ?? call
    const event = first('campaign/mirror')
    if (event !== undefined && random() < 0.7) return event
    const seizes = actions.filter((a) => a.type === 'campaign/partisan-seize')
    if (seizes.length > 0) return random() < 0.4 ? any(seizes) : (first('turn/skip-seize') ?? any(seizes))
    const clears = actions.filter((a) => a.type === 'campaign/hero-clear')
    if (clears.length > 0) return random() < 0.5 ? any(clears) : first('action/skip')!
    const declares = actions.filter((a) => a.type === 'ambition/declare' || a.type === 'turn/bards-declare')
    if (declares.length > 0 && random() < 0.7) return any(declares)
    const secures = actions.filter((a) => a.type === 'action/secure' || (a.type === 'action/take' && a['action'] === 'Secure'))
    if (secures.length > 0 && random() < 0.6) return any(secures)
    const real = actions.filter((a) => !ESCAPEY.test(a.type) && a.type !== 'turn/prelude-discard')
    return any(real.length > 0 && random() < 0.8 ? real : actions)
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
  const WHY =
    /^yellow advanced their objective \d+ for (?:(playing a card with the initiative)|returning an Outrage with (\d+) Guild cards?): \d+ to go$/

  it.each([
    [2, 1, 30],
    [3, 101, 30],
    [4, 201, 30],
  ])("%i players: the marker moves for Act II's reasons alone, nobody discards to seize, and each game replays", (players, first, games) => {
    const seen = { leads: 0, cleared: 0, declined: 0, rivalSeized: 0, partisanSeized: 0, noneOpen: 0 }
    for (let seed = first; seed < first + games; seed++) {
      const random = randomOf(seed)
      const start = afterSetup(players, undefined, seed)
      const { objectives } = campaignState(start)
      const last = withCampaignState({ ...start, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
      const from = advance(last, { type: 'ambition/check-win' }, registry)
      let r = from

      const answers: Action[] = []
      let lines = r.state.log.length
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const { actions, faction } = r.continue
        const playing = r.state.act === 2 && marker(r.state) !== undefined
        if (playing) {
          expect(actions.some((a) => a.type === 'turn/seize'), `seed ${seed}`).toBe(false)
          if (actions.some((a) => a.type === 'campaign/hero-clear')) {
            expect(hasLore(r.state, faction, PEOPLES_HERO), `seed ${seed}`).toBe(true)
          }
        }
        const answer = player(actions, random)
        const guildCards = securedCards(r.state, 'yellow').length
        const before = r.state
        answers.push(answer)
        r = applyExternal(r, answer, registry)
        for (const line of r.state.log.slice(lines)) {
          if (before.act === 2 && r.state.act === 2 && line.startsWith('yellow advanced their objective ')) {
            const why = WHY.exec(line)
            expect(why, `seed ${seed}: ${line}`).not.toBeNull()
            if (why![1] !== undefined) {
              expect(answer, `seed ${seed}`).toMatchObject({ type: 'turn/lead', faction: 'yellow' })
              expect(before.initiativeOrder[0]).toBe('yellow')
              seen.leads += 1
            } else {
              expect(answer, `seed ${seed}`).toMatchObject({ type: 'campaign/hero-clear', faction: 'yellow' })
              expect(Number(why![2])).toBe(guildCards)
            }
          }
          if (line.startsWith("People's Hero: ")) seen.noneOpen += 1
        }
        if (answer.type === 'campaign/hero-clear') seen.cleared += 1
        if (answer.type === 'action/skip' && actions.some((a) => a.type === 'campaign/hero-clear')) seen.declined += 1
        if (playing && answer.type === 'campaign/partisan-seize') {
          if (faction === 'yellow') seen.partisanSeized += 1
          else seen.rivalSeized += 1
        }
        lines = r.state.log.length
      }
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(resolutionOf(r.state, 'yellow', 2)).toMatchObject({ act: 2, fate: 'partisan' })
      // The same answers from the same position give the same game.
      let again = from
      for (const answer of answers) again = applyExternal(again, answer, registry)
      expect(again.state.log).toEqual(r.state.log)
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `${players} players: ${what}`).toBeGreaterThan(0)
  })
})
