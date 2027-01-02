/**
 * The Advocate kept for Act II (Fate 4, `advocates-demand.ts`), PR K4 of docs/29: offered to a
 * player who completed as the Advocate; the setup, which adds an edict and a card for the Summit;
 * the objective, by the Guild cards held as a chapter ends; Advocate's Demand, with each answer
 * and each reason a card is closed to it; and Transfer Guild Support, with the Advocate's consent
 * in a deal and in the Call to Order.
 */

import {
  Continue as C,
  CourtPile,
  GUILD_INVESTIGATORS,
  GUILD_OVERSEERS,
  Location,
  ROGUE_ADMIRALS,
  RULES_VERSION,
  TAX_COLLECTORS,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  hasGuild,
  isProtected,
  locationOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  register,
  securedCards,
  startGame,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ADVOCATES_DEMAND,
  ADVOCATE_ACT_TWO_OBJECTIVE,
  Favors,
  GUILD_NEGOTIATIONS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  consentsOf,
  demandCards,
  fateInfo,
  fatesForSeats,
  favorsOf,
  forcedFrom,
  isBuilt,
  itemsFrom,
  nextFateOf,
  objectiveOf,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import { ADVOCATE_ACT_TWO } from '../src/advocates-demand.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'
import { edictInForce, lawInForce } from '../src/state.js'
import type { FateId } from '../src/state.js'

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
const stopped = (r: RuleResult): boolean => asked(r)[0]?.type === 'test/stop'
const choose = (r: RuleResult, label: string): RuleResult => {
  const pick = asked(r).find((a) => a['label'] === label)
  if (pick === undefined) throw new Error(`not offered "${label}": ${labels(r).join(' | ')}`)
  return applyExternal(r, pick, registry)
}

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/** A game after setup, under `rulesVersion` or the newest rules, with yellow the Advocate. */
function afterSetup(players = 3, rulesVersion?: number, seed = 5, others: Partial<Record<FactionId, FateId>> = {}): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, { yellow: 'advocate', ...others }) })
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

/** Act II with yellow the Advocate kept and set up, and each player holding exactly these Guild cards. */
function table(held: Partial<Record<FactionId, readonly string[]>> = {}, players = 3): GameState {
  let state: GameState = { ...afterSetup(players), act: 2, chapter: 1, round: 1 }
  for (const f of state.factions) state = guilds(state, f, [])
  for (const f of state.factions) state = guilds(state, f, held[f] ?? [])
  state = withCampaignState(state, { objectives: {} })
  return ADVOCATE_ACT_TWO.setUp(state, 'yellow', STOP).state
}

const agents = (state: GameState, f: FactionId): readonly string[] =>
  contentsOf(state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent')
const favors = (state: GameState, holder: FactionId, of: FactionId): number =>
  favorsOf(state, holder).filter((id) => parseFigureId(id).color === of).length

/** `f` with no agents in supply: they are all out of the way, in nobody's hands. */
function spent(state: GameState, ...factions: FactionId[]): GameState {
  let figures = state.figures.contents.has('test:spent') ? state.figures : register(state.figures, 'test:spent')
  for (const f of factions) for (const id of agents(state, f)) figures = move(figures, id, 'test:spent')
  return { ...state, figures }
}

/** `holder` holding `n` of `of`'s agents as Favors. */
function owed(state: GameState, holder: FactionId, of: FactionId, n: number): GameState {
  let { figures } = state
  for (const id of agents(state, of).slice(0, n)) figures = move(figures, id, Favors(holder))
  return { ...state, figures }
}

const outlawed = (state: GameState, ...factions: FactionId[]): GameState =>
  withCampaignState(state, { regents: campaignState(state).regents.filter((f) => !factions.includes(f)) })

const marker = (state: GameState): number | undefined => objectiveOf(state, 'yellow')
const since = (before: GameState, after: RuleResult | GameState): string[] =>
  ('state' in after ? after.state : after).log.slice(before.log.length)

const LOYAL_ENGINEERS = 'bc01'
const MINING_INTEREST = 'bc02'
const ADMIN_UNION = 'bc04'
const GATEKEEPERS = 'bc08'
const ARMS_UNION = 'bc11'
const LATTICE_SPIES = 'bc16'
const FARSEERS = 'bc17'
const SWORN_GUARDIANS = 'bc22'
const ELDER_BROKER = 'bc23'

// --- keeping the fate ----------------------------------------------------------------------------

describe('an Advocate who completed Act I', () => {
  const endAct = (state: GameState): RuleResult => {
    const { objectives } = campaignState(state)
    const last = withCampaignState({ ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] }, { objectives: { ...objectives, yellow: 0 } })
    return advance(last, { type: 'ambition/check-win' }, registry)
  }
  const asksYellow = (r: RuleResult): boolean => askedOf(r) === 'yellow' && asked(r)[0]!.type === 'campaign/choose-fate'

  it('is offered the fate to keep, and Act II is set up with it', () => {
    let r = endAct(afterSetup(2))
    while (!asksYellow(r)) r = applyExternal(r, asked(r)[0]!, registry)
    expect(asked(r).map((a) => a['fate'])).toContain('advocate')
    r = applyExternal(r, asked(r).find((a) => a['fate'] === 'advocate')!, registry)
    while (asked(r)[0]?.type === 'campaign/choose-fate') r = applyExternal(r, asked(r)[0]!, registry)
    expect(nextFateOf(r.state, 'yellow')).toBe('advocate')

    for (let i = 0; i < 60 && (r.state.act !== 2 || marker(r.state) === undefined); i++) r = applyExternal(r, asked(r)[0]!, registry)
    expect(r.state.act).toBe(2)
    expect(campaignState(r.state).fates['yellow']).toBe('advocate')
    expect(marker(r.state)).toBe(12)
    expect(edictInForce(r.state, ADVOCATES_DEMAND)).toBe(true)
    expect(lawInForce(r.state, GUILD_NEGOTIATIONS)).toBe(true)
    // Guild Investigators comes too. Guild Overseers went into the Court with the completed objective.
    expect(hasGuild(r.state, 'yellow', GUILD_INVESTIGATORS)).toBe(true)
    expect(hasGuild(r.state, 'yellow', GUILD_OVERSEERS)).toBe(false)
  })

  it('is not, in a game recorded before the Advocate was built for Act II', () => {
    const r = endAct(afterSetup(2, 25))
    expect(isBuilt('advocate', 2, 25)).toBe(false)
    expect(isBuilt('advocate', 2, RULES_VERSION)).toBe(true)
    expect(campaignState(r.state).nextFateDraw['yellow'] ?? []).not.toContain('advocate')
    expect(r.state.log.join('\n')).toContain('the Advocate is not built for Act II')
  })
})

describe('the setup', () => {
  it('adds the edict and the Summit card and puts the marker on 12, and nothing else', () => {
    expect(ADVOCATE_ACT_TWO_OBJECTIVE).toEqual({ 2: 12, 3: 12, 4: 12 })
    for (const players of [2, 3, 4]) {
      const before = { ...afterSetup(players), act: 2 }
      expect(campaignState(before)).toMatchObject({ laws: undefined, edicts: undefined })
      const r = ADVOCATE_ACT_TWO.setUp(before, 'yellow', STOP)
      expect(marker(r.state)).toBe(12)
      expect(r.continue).toEqual(C.then(STOP))
      const { laws, edicts, objectives: _marker, ...rest } = campaignState(r.state)
      const { laws: _none, edicts: _nor, objectives: _was, ...was } = campaignState(before)
      expect([laws, edicts]).toEqual([[GUILD_NEGOTIATIONS], [ADVOCATES_DEMAND]])
      expect(rest).toEqual(was)
      expect({ ...r.state, ext: before.ext, log: before.log }).toEqual(before)
    }
  })

  it('keeps the laws and the edicts already in force', () => {
    const before = withCampaignState({ ...afterSetup(), act: 2 }, { laws: ['f01-04'], edicts: ['f01-13'] })
    const { laws, edicts } = campaignState(ADVOCATE_ACT_TWO.setUp(before, 'yellow', STOP).state)
    expect([laws, edicts]).toEqual([['f01-04', GUILD_NEGOTIATIONS], ['f01-13', ADVOCATES_DEMAND]])
  })

  it('has its information by act', () => {
    expect(fateInfo('advocate', 1).objective).toBe('Prove Yourself to the Overseers')
    expect(fateInfo('advocate', 2)).toMatchObject({
      objective: 'Connect with the Guilds',
      cards: [],
      edicts: [{ id: ADVOCATES_DEMAND, name: "Advocate's Demand" }],
      summits: [{ id: GUILD_NEGOTIATIONS, name: 'Guild Negotiations' }],
    })
  })
})

describe("the objective, at a chapter's end", () => {
  const worth = (held: Partial<Record<FactionId, readonly string[]>>, players = 3) =>
    ADVOCATE_ACT_TWO.onChapterEnd!(table(held, players), 'yellow')

  it('is 1 for each different suit of Guild card, protected ones too', () => {
    // Two Psionic and a Material: two suits. Both rivals have as many.
    const rivals = { red: [GATEKEEPERS, ARMS_UNION, ELDER_BROKER], blue: [LATTICE_SPIES, ADMIN_UNION, SWORN_GUARDIANS] }
    expect(worth({ yellow: [GUILD_INVESTIGATORS, FARSEERS, MINING_INTEREST], ...rivals })).toEqual({ by: 2, why: '2 suits of Guild card' })
  })

  it('and 1 for each rival with fewer Guild cards, not for one level with them', () => {
    expect(worth({ yellow: [GUILD_INVESTIGATORS, FARSEERS], red: [ARMS_UNION], blue: [GATEKEEPERS, ADMIN_UNION] })).toEqual({
      by: 2,
      why: '1 suit of Guild card and 1 rival with fewer Guild cards',
    })
    expect(worth({ yellow: [GUILD_INVESTIGATORS] }, 4)).toEqual({ by: 4, why: '1 suit of Guild card and 3 rivals with fewer Guild cards' })
  })

  it('is nothing with no Guild card', () => {
    expect(worth({ red: [ARMS_UNION] })).toBeUndefined()
    expect(worth({})).toBeUndefined()
  })
})

// --- Advocate's Demand -----------------------------------------------------------------------------

describe("Advocate's Demand", () => {
  const demand = (state: GameState): RuleResult => run(state, { type: 'campaign/advocates-demand', then: STOP })

  it('resolves with the Edicts, after the Policy', () => {
    const state = table({ red: [ARMS_UNION] })
    let r = run(state, { type: 'campaign/edicts', then: STOP })
    const order: string[] = []
    for (let i = 0; i < 40 && !stopped(r); i++) {
      order.push(asked(r)[0]!.type)
      const nothing = asked(r).find((a) => a['label'] === 'Demand nothing')
      r = applyExternal(r, nothing ?? asked(r)[0]!, registry)
    }
    expect(order.at(-1)).toBe('campaign/advocate-name')
    expect(order[0]).toMatch(/^campaign\/policy-/)
    // And in a game with no Advocate's Demand it is not there to resolve.
    let without = run(withCampaignState(state, { edicts: undefined }), { type: 'campaign/edicts', then: STOP })
    for (let i = 0; i < 40 && !stopped(without); i++) {
      expect(asked(without)[0]!.type).not.toBe('campaign/advocate-name')
      without = applyExternal(without, asked(without)[0]!, registry)
    }
    expect(stopped(without)).toBe(true)
  })

  it('names a Guild card a rival has, of a suit the Advocate has none of', () => {
    // Guild Investigators is Psionic, and carried from Act I.
    const state = table({ yellow: [GUILD_INVESTIGATORS, ADMIN_UNION], red: [FARSEERS, ARMS_UNION, MINING_INTEREST], blue: [GATEKEEPERS, ELDER_BROKER] })
    const r = demand(state)
    expect(askedOf(r)).toBe('yellow')
    expect(labels(r)).toEqual([
      'Demand Gatekeepers from blue',
      'Demand Elder Broker from blue',
      'Demand Arms Union from red',
      'Demand nothing',
    ])
    expect(demandCards(state, 'yellow').filter((c) => c.closed !== undefined)).toEqual([
      { rival: 'red', card: MINING_INTEREST, closed: 'yellow has a Material card', only: undefined },
      { rival: 'red', card: FARSEERS, closed: 'yellow has a Psionic card', only: undefined },
    ])
    const passed = choose(r, 'Demand nothing')
    expect(stopped(passed)).toBe(true)
    expect(passed.state.courtCards).toEqual(state.courtCards)
    expect(passed.state.figures).toEqual(state.figures)
  })

  it('the rival gives the card, and takes a Favor from the Advocate', () => {
    const state = table({ red: [ARMS_UNION] })
    const r = choose(demand(state), 'Demand Arms Union from red')
    expect(askedOf(r)).toBe('red')
    expect(labels(r)).toEqual(['Give yellow Arms Union, and take 1 Favor from them', 'Keep Arms Union, and give yellow 1 Favor'])
    const given = choose(r, 'Give yellow Arms Union, and take 1 Favor from them')
    expect(stopped(given)).toBe(true)
    expect([securedCards(given.state, 'yellow'), securedCards(given.state, 'red')]).toEqual([[ARMS_UNION], []])
    expect([favors(given.state, 'red', 'yellow'), favors(given.state, 'yellow', 'red')]).toEqual([1, 0])
    expect(agents(given.state, 'yellow')).toHaveLength(agents(state, 'yellow').length - 1)
    expect(since(state, given)).toEqual([
      "Advocate's Demand: yellow demanded Arms Union from red",
      'red gave yellow Arms Union, and took 1 Favor',
    ])
  })

  it('or keeps it, and gives the Advocate one', () => {
    const state = table({ red: [ARMS_UNION] })
    const kept = choose(choose(demand(state), 'Demand Arms Union from red'), 'Keep Arms Union, and give yellow 1 Favor')
    expect(stopped(kept)).toBe(true)
    expect(securedCards(kept.state, 'red')).toEqual([ARMS_UNION])
    expect([favors(kept.state, 'red', 'yellow'), favors(kept.state, 'yellow', 'red')]).toEqual([0, 1])
    expect(since(state, kept).at(-1)).toBe('red kept Arms Union, and gave yellow 1 Favor')
  })

  it('a protected card may be demanded, and is never given', () => {
    const state = table({ red: [TAX_COLLECTORS, GUILD_OVERSEERS] })
    expect(isProtected(GUILD_OVERSEERS)).toBe(true)
    const r = choose(demand(state), 'Demand Guild Overseers from red')
    // There is one answer, so nobody is asked.
    expect(stopped(r)).toBe(true)
    expect(securedCards(r.state, 'red')).toContain(GUILD_OVERSEERS)
    expect(favors(r.state, 'yellow', 'red')).toBe(1)
    expect(since(state, r)).toEqual([
      "Advocate's Demand: yellow demanded Guild Overseers from red",
      'Guild Overseers is protected, so red must keep it',
      'red kept Guild Overseers, and gave yellow 1 Favor',
    ])
    expect(() =>
      run(state, { type: 'campaign/advocate-give', faction: 'red', advocate: 'yellow', card: GUILD_OVERSEERS, then: STOP }),
    ).toThrow('protected')
  })

  it('with no agent of the rival\'s, the card must be given, and a protected one cannot be demanded', () => {
    const state = spent(table({ red: [ARMS_UNION, GUILD_OVERSEERS] }), 'red')
    const r = demand(state)
    expect(labels(r)).toEqual(['Demand Arms Union from red', 'Demand nothing'])
    expect(demandCards(state, 'yellow').find((c) => c.card === GUILD_OVERSEERS)?.closed).toBe(
      'Protected, and red has no agent to give as a Favor',
    )
    const given = choose(r, 'Demand Arms Union from red')
    expect(stopped(given)).toBe(true)
    expect(hasGuild(given.state, 'yellow', ARMS_UNION)).toBe(true)
    expect(favors(given.state, 'red', 'yellow')).toBe(1)
    expect(since(state, given)).toContain('red has no agent to give as a Favor, and must give the card')
  })

  it("with none of the Advocate's, it must be kept", () => {
    const state = spent(table({ red: [ARMS_UNION] }), 'yellow')
    const kept = choose(demand(state), 'Demand Arms Union from red')
    expect(stopped(kept)).toBe(true)
    expect(hasGuild(kept.state, 'red', ARMS_UNION)).toBe(true)
    expect(favors(kept.state, 'yellow', 'red')).toBe(1)
    expect(since(state, kept)).toContain('yellow has no agent to give as a Favor, so red must keep it')
  })

  it("with neither, nothing of that rival's can be demanded, and with nothing to demand nobody is asked", () => {
    const state = spent(table({ red: [ARMS_UNION], blue: [GATEKEEPERS] }), 'yellow', 'red')
    expect(labels(demand(state))).toEqual(['Demand Gatekeepers from blue', 'Demand nothing'])
    expect(demandCards(state, 'yellow').find((c) => c.card === ARMS_UNION)?.closed).toBe(
      'Neither yellow nor red has an agent to give as a Favor',
    )
    expect(() => run(state, { type: 'campaign/advocate-name', faction: 'yellow', rival: 'red', card: ARMS_UNION, then: STOP })).toThrow(
      'cannot demand',
    )
    const none = demand(spent(state, 'blue'))
    expect(stopped(none)).toBe(true)
    expect(none.state.log.at(-1)).toBe("Advocate's Demand: there is no Guild card yellow may demand")
  })

  it('says beforehand which cards have one answer', () => {
    const only = (state: GameState) => Object.fromEntries(demandCards(state, 'yellow').map((c) => [c.card, c.only]))
    const state = table({ red: [ARMS_UNION, GUILD_OVERSEERS] })
    expect(only(state)).toEqual({ [ARMS_UNION]: undefined, [GUILD_OVERSEERS]: 'keep' })
    expect(only(spent(state, 'yellow'))).toEqual({ [ARMS_UNION]: 'keep', [GUILD_OVERSEERS]: 'keep' })
    // With no agent of its holder's, the protected one is closed.
    expect(only(spent(state, 'red'))).toEqual({ [ARMS_UNION]: 'give', [GUILD_OVERSEERS]: undefined })
  })

  it('is no steal: Sworn Guardians does not stop it, for itself or for another card', () => {
    const state = table({ red: [SWORN_GUARDIANS, ARMS_UNION] })
    expect(labels(demand(state))).toEqual(['Demand Arms Union from red', 'Demand Sworn Guardians from red', 'Demand nothing'])
    const given = choose(choose(demand(state), 'Demand Sworn Guardians from red'), 'Give yellow Sworn Guardians, and take 1 Favor from them')
    // Given, it is not buried as it is when it is stolen.
    expect(securedCards(given.state, 'yellow')).toEqual([SWORN_GUARDIANS])
  })

  it.each([
    [TAX_COLLECTORS, 'Tax Collectors'],
    [ROGUE_ADMIRALS, 'Rogue Admirals'],
  ])('%s, which an Outlaw buries, is buried by an Advocate who is one, and the Favor is still paid', (card, name) => {
    const regent = table({ red: [card] })
    const outlaw = outlawed(regent, 'yellow')
    const give = (state: GameState): RuleResult =>
      choose(choose(demand(state), `Demand ${name} from red`), `Give yellow ${name}, and take 1 Favor from them`)
    expect(securedCards(give(regent).state, 'yellow')).toEqual([card])
    const buried = give(outlaw)
    expect(stopped(buried)).toBe(true)
    expect(securedCards(buried.state, 'yellow')).toEqual([])
    expect(locationOf(buried.state.courtCards, card)).toBe(CourtPile.deck())
    expect(favors(buried.state, 'red', 'yellow')).toBe(1)
  })
})

// --- Guild Negotiations ----------------------------------------------------------------------------

describe('Transfer Guild Support', () => {
  const called = (state: GameState, caller: FactionId): RuleResult => run(state, { type: 'campaign/summit-call', faction: caller, then: STOP })
  /** `by` offering `rival` a deal of these actions, by their labels. */
  const offered = (state: GameState, by: FactionId, rival: FactionId, ...items: string[]): RuleResult => {
    let r = choose(choose(called(state, by), 'Open the Negotiations'), `Offer ${rival} a deal`)
    for (const item of items) r = choose(r, item)
    return choose(r, `Offer the deal to ${rival}`)
  }
  const summit = (r: RuleResult) => campaignState(r.state).summit

  it('is there to take only with Guild Negotiations in play, and never for a protected card', () => {
    const state = table({ red: [ARMS_UNION, GUILD_OVERSEERS, GATEKEEPERS] })
    const cards = (s: GameState): unknown[] => itemsFrom(s, 'red', 'blue').filter((i) => i.kind === 'guild')
    expect(cards(state)).toEqual([
      { kind: 'guild', from: 'red', to: 'blue', card: ARMS_UNION },
      { kind: 'guild', from: 'red', to: 'blue', card: GATEKEEPERS },
    ])
    expect(cards(withCampaignState(state, { laws: undefined }))).toEqual([])
  })

  describe('in the Negotiations', () => {
    it('waits for the Advocate once the rival has accepted, and is carried out with their consent', () => {
      const state = table({ red: [ARMS_UNION] })
      const offer = offered(state, 'red', 'blue', 'red gives blue Arms Union', 'blue promises red a Favor')
      expect(askedOf(offer)).toBe('blue')
      expect(consentsOf(offer.state, summit(offer)!.deal!)).toEqual(['yellow'])

      const accepted = choose(offer, 'Accept the deal')
      expect(askedOf(accepted)).toBe('yellow')
      expect(labels(accepted)).toEqual(['Consent to the deal', 'Refuse your consent'])
      expect(summit(offer)!.deal!.waiting).toEqual(['blue', 'yellow'])
      expect(summit(accepted)!.deal!.waiting).toEqual(['yellow'])
      // Nothing has moved yet.
      expect(accepted.state.courtCards).toEqual(state.courtCards)
      expect(accepted.state.figures).toEqual(state.figures)

      const done = choose(accepted, 'Consent to the deal')
      expect(securedCards(done.state, 'blue')).toEqual([ARMS_UNION])
      expect(favors(done.state, 'red', 'blue')).toBe(1)
      expect(summit(done)).toMatchObject({ deal: undefined, quiet: 0 })
      // The floor passes on from whoever drew it up.
      expect(askedOf(done)).toBe('yellow')
      expect(labels(done)).toContain('Pass')
      expect(since(offer.state, done)).toEqual(["blue accepted red's deal", "yellow consented to red's deal with blue"])
    })

    it('a refusal ends the whole deal, as the rival\'s does', () => {
      const state = table({ red: [ARMS_UNION] })
      const offer = offered(state, 'blue', 'red', 'red gives blue Arms Union', 'blue promises red a Favor')
      const refused = choose(choose(offer, 'Accept the deal'), 'Refuse your consent')
      expect(refused.state.courtCards).toEqual(state.courtCards)
      expect(refused.state.figures).toEqual(state.figures)
      expect(summit(refused)).toMatchObject({ deal: undefined, quiet: 0 })
      expect(askedOf(refused)).toBe('red')
      expect(labels(refused)).toContain('Pass')
      expect(refused.state.log.at(-1)).toBe("yellow refused their consent to blue's deal with red")
    })

    it('is not asked for when the rival refuses, or in a deal with no Guild card in it', () => {
      const state = table({ red: [ARMS_UNION] })
      const refused = choose(offered(state, 'red', 'blue', 'red gives blue Arms Union'), 'Refuse it')
      expect(labels(refused)).toContain('Pass')
      const other = choose(offered(state, 'red', 'blue', 'red promises blue a Favor'), 'Accept the deal')
      expect(favors(other.state, 'blue', 'red')).toBe(1)
      expect(labels(other)).toContain('Pass')
    })

    it('or of an Advocate who is a party to the deal, whichever side they are on', () => {
      const state = table({ red: [ARMS_UNION], yellow: [GATEKEEPERS] })
      for (const [by, rival] of [['red', 'yellow'], ['yellow', 'red']] as const) {
        const offer = offered(state, by, rival, 'red gives yellow Arms Union', 'yellow gives red Gatekeepers')
        expect(consentsOf(offer.state, summit(offer)!.deal!)).toEqual([])
        const done = choose(offer, 'Accept the deal')
        expect([securedCards(done.state, 'red'), securedCards(done.state, 'yellow')]).toEqual([[GATEKEEPERS], [ARMS_UNION]])
        expect(labels(done)).toContain('Pass')
      }
    })

    it('or at a table with nobody playing the Advocate', () => {
      const state = table({ red: [ARMS_UNION] })
      const { fates } = campaignState(state)
      const none = withCampaignState(state, { fates: { ...fates, yellow: 'pirate' } })
      const done = choose(offered(none, 'red', 'blue', 'red gives blue Arms Union'), 'Accept the deal')
      expect(securedCards(done.state, 'blue')).toEqual([ARMS_UNION])
    })

    it('a card is given once, and may be taken back out while the deal is drawn up', () => {
      const state = table({ red: [ARMS_UNION] })
      const empty = choose(choose(called(state, 'red'), 'Open the Negotiations'), 'Offer blue a deal')
      const drafted = choose(empty, 'red gives blue Arms Union')
      expect(labels(drafted)).not.toContain('red gives blue Arms Union')
      expect(labels(choose(drafted, 'Take back: red gives blue Arms Union'))).toEqual(labels(empty))
    })

    describe('among three or more', () => {
      const grouped = (state: GameState, by: FactionId, rivals: readonly FactionId[], ...items: string[]): RuleResult => {
        let r = choose(choose(called(state, by), 'Open the Negotiations'), `Offer ${rivals[0]!} a deal`)
        for (const f of rivals.slice(1)) r = choose(r, `Bring ${f} into the deal`)
        return items.reduce(choose, r)
      }

      it('asks the Advocate once every rival in it has accepted', () => {
        const state = table({ red: [ARMS_UNION] }, 4)
        const draft = grouped(state, 'red', ['blue', 'white'], 'red gives blue Arms Union', 'blue promises white a Favor')
        const offer = choose(draft, 'Offer the deal to blue and white')
        expect(summit(offer)!.deal!.waiting).toEqual(['blue', 'white', 'yellow'])
        const accepted = choose(choose(offer, 'Accept the deal'), 'Accept the deal')
        expect(askedOf(accepted)).toBe('yellow')
        expect(accepted.state.courtCards).toEqual(state.courtCards)
        const done = choose(accepted, 'Consent to the deal')
        expect(done.state.log).toContain("yellow consented to red's deal with blue and white")
        expect(securedCards(done.state, 'blue')).toEqual([ARMS_UNION])
        expect(favors(done.state, 'white', 'blue')).toBe(1)
      })

      it('asks for no consent of an Advocate who is in it, for a card two others exchange', () => {
        const state = table({ red: [ARMS_UNION] })
        // They answer the whole deal, the card in it too, and are not asked again.
        const inIt = grouped(state, 'red', ['blue', 'yellow'], 'red gives blue Arms Union', 'blue promises yellow a Favor')
        expect(consentsOf(inIt.state, summit(inIt)!.deal!)).toEqual([])
        expect(summit(choose(inIt, 'Offer the deal to yellow and blue'))!.deal!.waiting).toEqual(['yellow', 'blue'])
        // Brought in with no part in it, they are asked as one who is no party.
        const beside = grouped(state, 'red', ['blue', 'yellow'], 'red gives blue Arms Union')
        expect(consentsOf(beside.state, summit(beside)!.deal!)).toEqual(['yellow'])
        const offer = choose(beside, 'Offer the deal to blue')
        expect(labels(choose(offer, 'Accept the deal'))).toEqual(['Consent to the deal', 'Refuse your consent'])
        // And one who draws it up between two others agrees to it by offering it.
        const theirs = grouped(state, 'yellow', ['blue', 'red'], 'red gives blue Arms Union')
        expect(consentsOf(theirs.state, summit(theirs)!.deal!)).toEqual([])
      })
    })

    it('a card an Outlaw buries is buried once the deal is done, by whoever it left an Outlaw', () => {
      const state = outlawed(table({ red: [TAX_COLLECTORS] }), 'blue')
      const consented = (...items: string[]): RuleResult =>
        choose(choose(offered(state, 'red', 'blue', ...items), 'Accept the deal'), 'Consent to the deal')
      const buried = consented('red gives blue Tax Collectors', 'blue promises red a Favor')
      expect(locationOf(buried.state.courtCards, TAX_COLLECTORS)).toBe(CourtPile.deck())
      expect(favors(buried.state, 'red', 'blue')).toBe(1)
      // Red is First Regent. Invited in the same deal, blue is a Regent when it is done, and keeps it.
      const kept = consented('red gives blue Tax Collectors', 'red invites blue into the Empire')
      expect(securedCards(kept.state, 'blue')).toEqual([TAX_COLLECTORS])
    })

    it('answers are refused out of turn', () => {
      const state = table({ red: [ARMS_UNION] })
      const offer = offered(state, 'red', 'blue', 'red gives blue Arms Union')
      const accepted = choose(offer, 'Accept the deal')
      const act = (r: RuleResult, type: string, faction: FactionId) => () => advance(r.state, { type, faction, then: STOP }, registry)
      expect(act(offer, 'campaign/summit-consent', 'yellow')).toThrow('no deal is waiting')
      expect(act(accepted, 'campaign/summit-consent', 'blue')).toThrow('no deal is waiting')
      expect(act(accepted, 'campaign/summit-withhold', 'red')).toThrow('no deal is waiting')
      expect(act(accepted, 'campaign/summit-accept', 'blue')).toThrow('has been accepted')
      expect(act(accepted, 'campaign/summit-refuse', 'blue')).toThrow('has been accepted')
    })
  })

  describe('forced in the Call to Order', () => {
    const forcing = (state: GameState, caller: FactionId, rival: FactionId): RuleResult => {
      const r = called(state, caller)
      const pick = asked(r).find((a) => a.type === 'campaign/summit-return' && a['rival'] === rival)
      if (pick === undefined) throw new Error(`${caller} cannot force ${rival}: ${labels(r).join(' | ')}`)
      return applyExternal(r, pick, registry)
    }
    const cardOffers = (r: RuleResult): string[] =>
      asked(r)
        .filter((a) => (a['item'] as { kind?: string } | undefined)?.kind === 'guild')
        .map((a) => String(a['label']))

    it("costs Favors equal to the card's raid cost", () => {
      const state = table({ red: [LOYAL_ENGINEERS, ARMS_UNION, SWORN_GUARDIANS, GUILD_OVERSEERS] })
      const cost = (n: number): unknown[] =>
        forcedFrom(owed(state, 'blue', 'red', n), 'blue', 'red').flatMap(({ item, cost: c }) => (item.kind === 'guild' ? [[item.card, c]] : []))
      expect([LOYAL_ENGINEERS, ARMS_UNION, SWORN_GUARDIANS].map((id) => courtCard(id).keys)).toEqual([3, 2, 1])
      expect(cost(0)).toEqual([])
      expect(cost(1)).toEqual([[SWORN_GUARDIANS, 1]])
      expect(cost(2)).toEqual([[ARMS_UNION, 2], [SWORN_GUARDIANS, 1]])
      expect(cost(3)).toEqual([[LOYAL_ENGINEERS, 3], [ARMS_UNION, 2], [SWORN_GUARDIANS, 1]])
    })

    it("with the Advocate's consent asked for, which costs nothing more", () => {
      const state = owed(table({ red: [ARMS_UNION] }), 'blue', 'red', 3)
      const offers = forcing(state, 'blue', 'red')
      // Blue holds none of yellow's Favors, so cannot force the consent.
      expect(cardOffers(offers)).toEqual(['red gives blue Arms Union (2 Favors, if yellow consents)'])
      const waiting = choose(offers, 'red gives blue Arms Union (2 Favors, if yellow consents)')
      expect(askedOf(waiting)).toBe('yellow')
      expect(labels(waiting)).toEqual(['Consent', 'Refuse your consent'])
      // Nothing is paid until it is given.
      expect(waiting.state.figures).toEqual(state.figures)
      const done = choose(waiting, 'Consent')
      expect(securedCards(done.state, 'blue')).toEqual([ARMS_UNION])
      expect(favors(done.state, 'blue', 'red')).toBe(1)
      expect(askedOf(done)).toBe('blue')
      expect(labels(done)).toContain('Open the Negotiations')
      expect(since(state, done).slice(-3)).toEqual([
        "blue asked for yellow's consent: red gives blue Arms Union",
        'yellow consented',
        'blue returned 2 Favors to red: red gives blue Arms Union',
      ])
    })

    it('and refused, when nothing is paid and the caller goes on', () => {
      const state = owed(table({ red: [ARMS_UNION] }), 'blue', 'red', 2)
      const offers = forcing(state, 'blue', 'red')
      const refused = choose(choose(offers, 'red gives blue Arms Union (2 Favors, if yellow consents)'), 'Refuse your consent')
      expect(refused.state.figures).toEqual(state.figures)
      expect(refused.state.courtCards).toEqual(state.courtCards)
      expect(askedOf(refused)).toBe('blue')
      expect(labels(refused)).toEqual(labels(called(state, 'blue')))
      expect(refused.state.log.at(-1)).toBe('yellow refused their consent, and blue paid nothing')
    })

    it("or with it forced, for 1 of the Advocate's own Favors", () => {
      const state = owed(owed(table({ red: [ARMS_UNION] }), 'blue', 'red', 2), 'blue', 'yellow', 2)
      const offers = forcing(state, 'blue', 'red')
      expect(cardOffers(offers)).toEqual([
        'red gives blue Arms Union (2 Favors, if yellow consents)',
        "red gives blue Arms Union (2 Favors, and 1 of yellow's for their consent)",
      ])
      const done = choose(offers, "red gives blue Arms Union (2 Favors, and 1 of yellow's for their consent)")
      expect(askedOf(done)).toBe('blue')
      expect(securedCards(done.state, 'blue')).toEqual([ARMS_UNION])
      expect([favors(done.state, 'blue', 'red'), favors(done.state, 'blue', 'yellow')]).toEqual([0, 1])
      expect(agents(done.state, 'yellow')).toHaveLength(agents(state, 'yellow').length + 1)
      expect(since(state, done).slice(-2)).toEqual([
        'blue returned 1 Favor to yellow, for their consent',
        'blue returned 2 Favors to red: red gives blue Arms Union',
      ])
      // A Favor of theirs that the caller does not have cannot pay for it.
      const none = owed(table({ red: [ARMS_UNION] }), 'blue', 'red', 2)
      const forged = { ...asked(offers).find((a) => a['paid'] === true)! }
      expect(() => advance(forcing(none, 'blue', 'red').state, forged, registry)).toThrow('does not hold')
    })

    it('needs no consent of an Advocate it is forced out of, or who forces it', () => {
      const state = owed(owed(table({ red: [ARMS_UNION], yellow: [GATEKEEPERS] }), 'red', 'yellow', 2), 'yellow', 'red', 2)
      const theirs = forcing(state, 'red', 'yellow')
      expect(cardOffers(theirs)).toEqual(['yellow gives red Gatekeepers (2 Favors)'])
      const given = choose(theirs, 'yellow gives red Gatekeepers (2 Favors)')
      expect(securedCards(given.state, 'red')).toEqual([ARMS_UNION, GATEKEEPERS])
      expect(favors(given.state, 'red', 'yellow')).toBe(0)

      const own = choose(forcing(state, 'yellow', 'red'), 'red gives yellow Arms Union (2 Favors)')
      expect(askedOf(own)).toBe('yellow')
      expect(securedCards(own.state, 'yellow')).toEqual([GATEKEEPERS, ARMS_UNION])
    })

    it('a card an Outlaw buries is buried by a caller who is one, its price paid', () => {
      const state = outlawed(owed(table({ red: [ROGUE_ADMIRALS] }), 'blue', 'red', 3), 'blue')
      const cost = courtCard(ROGUE_ADMIRALS).keys!
      const done = choose(choose(forcing(state, 'blue', 'red'), `red gives blue Rogue Admirals (${cost} Favors, if yellow consents)`), 'Consent')
      expect(locationOf(done.state.courtCards, ROGUE_ADMIRALS)).toBe(CourtPile.deck())
      expect(favors(done.state, 'blue', 'red')).toBe(3 - cost)
    })
  })
})

describe('the Resolution card', () => {
  it('moves the Guild cards for Act III, and scraps the edict when failed', () => {
    const state = table()
    expect(ADVOCATE_ACT_TWO.resolve!(state, 'yellow', true)).toEqual([
      expect.objectContaining({ kind: 'to-court-deck', named: 'Guild Fair and the 5 Guildmasters' }),
      expect.objectContaining({ kind: 'scrap', named: 'Guilds Withdraw' }),
    ])
    expect(ADVOCATE_ACT_TWO.resolve!(state, 'yellow', false)).toEqual([
      expect.objectContaining({ kind: 'to-court-deck', named: 'Guilds Withdraw' }),
      expect.objectContaining({ kind: 'scrap', named: 'Guild Fair and the 5 Guildmasters' }),
      expect.objectContaining({ kind: 'edict', id: ADVOCATES_DEMAND, on: false }),
    ])
  })
})

// --- whole games -----------------------------------------------------------------------------------

describe('whole games with an Advocate kept', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  /** A random player who keeps a fate they completed, secures, and calls Summits to force and deal in Guild cards. */
  function player(offers: readonly Action[], random: () => number): Action {
    // Nobody leaves a Summit for good, as the more deals there are the more consents are asked.
    const actions = offers.filter((a) => a.type !== 'campaign/summit-done')
    const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
    const first = (type: string): Action | undefined => actions.find((a) => a.type === type)
    const done = first('resources/arrange-done')
    if (done !== undefined) return done
    const kept = actions.find((a) => a.type === 'campaign/choose-fate' && ['advocate', 'steward', 'partisan'].includes(String(a['fate'])))
    if (kept !== undefined) return kept
    const event = first('campaign/mirror')
    if (event !== undefined && random() < 0.6) return event
    const call = first('campaign/summit-call')
    if (call !== undefined) return random() < 0.7 ? call : first('action/skip')!
    const returns = actions.filter((a) => a.type === 'campaign/summit-return')
    if (returns.length > 0 && random() < 0.8) return any(returns)
    const guild = actions.filter((a) => (a['item'] as { kind?: string } | undefined)?.kind === 'guild')
    if (guild.length > 0 && random() < 0.6) return any(guild)
    // Favors, for a Call to Order to come: the more a player holds, the more they can force.
    const promises = actions.filter((a) => (a['item'] as { kind?: string } | undefined)?.kind === 'promise')
    if (promises.length > 0 && random() < 0.3) return any(promises)
    const accept = first('campaign/summit-accept')
    if (accept !== undefined && random() < 0.6) return accept
    const propose = first('campaign/summit-propose')
    if (propose !== undefined && random() < 0.5) return propose
    if (first('campaign/summit-pass') !== undefined && random() < 0.6) return first('campaign/summit-pass')!
    const demands = actions.filter((a) => a.type === 'campaign/advocate-name')
    if (demands.length > 0 && random() < 0.8) return any(demands)
    const secures = actions.filter((a) => a.type === 'action/secure' || (a.type === 'action/take' && a['action'] === 'Secure'))
    if (secures.length > 0 && random() < 0.7) return any(secures)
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
    /^yellow advanced their objective \d+ for (?:\d suits? of Guild card(?: and \d rivals? with fewer Guild cards)?|\d rivals? with fewer Guild cards): \d+ to go$/

  it.each([
    [2, 1, 12],
    [3, 101, 16],
    [4, 201, 12],
  ])('%i players, others with a kept fate of their own: the agents add up, and each game replays', (players, from, games) => {
    const seen = { advanced: 0, demanded: 0, given: 0, kept: 0, dealt: 0, consented: 0, withheld: 0, forced: 0, bothKept: 0 }
    for (let seed = from; seed < from + games; seed++) {
      const random = randomOf(seed)
      const other: FateId = seed % 2 === 0 ? 'steward' : 'partisan'
      const start = afterSetup(players, undefined, seed, { red: other })
      const { objectives } = campaignState(start)
      const last = withCampaignState(
        { ...start, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
        { objectives: { ...objectives, yellow: 0, red: 0 } },
      )
      let r = advance(last, { type: 'ambition/check-win' }, registry)
      while (r.state.act === 1 || marker(r.state) === undefined || r.state.round === 0) r = applyExternal(r, player(asked(r), random), registry)
      // Everyone starts the act with Favors, so that there is something to force with from the first Summit.
      let dealtOut = r.state
      for (const f of dealtOut.factions) for (const of of dealtOut.factions) if (of !== f) dealtOut = owed(dealtOut, f, of, 2)
      const begin: RuleResult = { ...r, state: dealtOut }
      r = begin
      const answers: Action[] = []
      let lines = r.state.log.length
      // The other fates' setups may bring pieces of their own, but never an agent.
      const everyAgent = (state: GameState): string => [...state.figures.at.keys()].filter((id) => parseFigureId(id).piece === 'Agent').sort().join(',')
      const census = everyAgent(start)
      for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const { actions, faction } = r.continue
        const before = r.state
        const answer = player(actions, random)
        answers.push(answer)
        r = applyExternal(r, answer, registry)
        if (before.act === 2 && marker(before) !== undefined && r.state.act === 2) {
          expect(everyAgent(r.state), `seed ${seed}`).toBe(census)
          // A Favor is always another player's agent, whoever paid it and what for.
          for (const f of r.state.factions) {
            for (const id of favorsOf(r.state, f)) expect(parseFigureId(id).color, `seed ${seed}`).not.toBe(f)
          }
          for (const f of r.state.factions) {
            for (const id of securedCards(r.state, f)) {
              if (id === TAX_COLLECTORS || id === ROGUE_ADMIRALS) expect(campaignState(r.state).regents, `seed ${seed}`).toContain(f)
            }
          }
          for (const line of r.state.log.slice(lines)) {
            if (line.startsWith('yellow advanced their objective ')) {
              expect(line, `seed ${seed}`).toMatch(WHY)
              seen.advanced += 1
            }
            if (/^\w+ gave yellow .*, and took 1 Favor$/.test(line)) seen.given += 1
            if (/^\w+ kept .*, and gave yellow 1 Favor$/.test(line)) seen.kept += 1
          }
        }
        lines = r.state.log.length
        if (answer.type === 'campaign/advocate-name') seen.demanded += 1
        if (['consent', 'withhold', 'allow', 'forbid'].some((t) => answer.type === `campaign/summit-${t}`)) {
          expect(faction, `seed ${seed}`).toBe('yellow')
        }
        if (answer.type === 'campaign/summit-consent') seen.consented += 1
        if (answer.type === 'campaign/summit-withhold') seen.withheld += 1
        if (answer.type === 'campaign/summit-allow' || answer.type === 'campaign/summit-forbid') seen.forced += 1
        if (answer.type === 'campaign/summit-accept' && campaignState(before).summit!.deal!.items.some((i) => i.kind === 'guild')) seen.dealt += 1
      }
      expect(r.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(campaignState(r.state).summit, `seed ${seed}`).toBeUndefined()
      expect(resolutionOf(r.state, 'yellow', 2)).toMatchObject({ act: 2, fate: 'advocate' })
      if (resolutionOf(r.state, 'red', 2)?.fate === other) seen.bothKept += 1
      let again = begin
      for (const answer of answers) again = applyExternal(again, answer, registry)
      expect(again.state.log).toEqual(r.state.log)
    }
    // At two players both are parties to every deal, so nobody is there to ask.
    const never = players === 2 ? ['consented', 'withheld', 'forced'] : []
    for (const [what, n] of Object.entries(seen)) {
      if (never.includes(what)) expect(n, `${players} players: ${what}`).toBe(0)
      else expect(n, `${players} players: ${what}`).toBeGreaterThan(0)
    }
  })
})
