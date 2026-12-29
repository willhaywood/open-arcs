/**
 * The Blight Speaker kept for Act III, both sides of its Act II Resolution card, and the cards
 * those add (`blight-hunger.ts` and `blight-cards.ts`), PR L4 of docs/30: pieces of each kind on
 * Blight Hunger and back, with The Dead Live in play too, and Anger, Blight Hunters, Harvest,
 * Blight Purge, Blight Panic and Blight Looms.
 */

import {
  BLIGHT_FURY,
  BLIGHT_HUNGER,
  BLIGHT_HUNTERS,
  BLIGHT_PANIC,
  BLIGHT_PURGE,
  BLIGHT_REAPERS,
  BLIGHT_SOCIETY,
  CourtPile,
  EMPATHS_VISION,
  GALACTIC_RIFLES,
  Location,
  RESOURCES,
  ResourceSlot,
  UNHANDLED,
  advance,
  applyExternal,
  contentsOf,
  countResource,
  gain,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  recordRulesVersion,
  register,
  rng,
  roll,
  slotsOf,
  startGame,
} from '@arcs/engine'
import type { Action, AmbitionWin, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  BLIGHT_SPEAKER_ACT_THREE,
  COURT_SCRAP,
  DEAD_LIVE,
  FATE,
  FATE_ACTS,
  ON_BLIGHT_HUNGER,
  THE_DEAD_LIVE,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  gainFlagship,
  grandAmbitionsNow,
  isBuilt,
  onBlightHunger,
  resolutionOf,
  withCampaignState,
} from '../src/index.js'
import type { StartingPieces } from '../src/index.js'
import { resolveFate } from '../src/resolution.js'

import { readOn, rolled } from './read-on.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
/** Two planets and the gate of cluster 2, and a planet of cluster 3. */
const A = '2-Arrow'
const B = '2-Crescent'
const GATE = '2-Gate'
const OTHER = '3-Arrow'
const PURGES = [BLIGHT_PURGE, 'f13-08', 'f13-09']
const LOOMS = 'f13-11'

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
const offered = (r: RuleResult): string[] => actions(r).map((a) => a.type)
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const asked = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const stopped = (r: RuleResult): boolean => offered(r).includes('test/stop')
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const step = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const on = (s: SystemId): string => Location.system(s)
const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

/** What stands somewhere, as "red Ship" for each piece. */
const pieces = (state: GameState, where: string): string[] =>
  state.figures.contents.has(where)
    ? contentsOf(state.figures, where)
        .map((id) => `${parseFigureId(id).color} ${parseFigureId(id).piece}`)
        .sort()
    : []
const supply = (state: GameState, color: ColorId, piece: string): number =>
  pieces(state, Location.reserve(color)).filter((p) => p === `${color} ${piece}`).length

/** `act` with red the Blight Speaker, before any setup: every piece and resource in supply. */
function table(act = 3, rulesVersion?: number, players = 4): GameState {
  const seats = SEATS.slice(0, players)
  const options = campaignOptions({ factions: seats, seed: 5, fates: fatesForSeats(seats) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (offered(r)[0] === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, on(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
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
    fates: { ...campaignState(state).fates, red: 'blight-speaker' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
  })
}

/** Act III set up, so red holds Blight Hunger. */
const hungry = (players = 4): GameState => FATE_ACTS['blight-speaker'][3]!.setUp(table(3, undefined, players), 'red', STOP).state

/** `n` pieces from a color's supply, somewhere, damaged if asked. */
function put(state: GameState, where: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color))
    .filter((id) => parseFigureId(id).piece === piece)
    .slice(0, n)
  if (ids.length < n) throw new Error(`${color} has ${ids.length} ${piece} in supply, not ${n}`)
  let figures = state.figures.contents.has(where) ? state.figures : register(state.figures, where)
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}

/** A player's Flagship with its board, in a system. */
function flagship(state: GameState, who: FactionId, s: SystemId, start: StartingPieces = {}): GameState {
  let r = gainFlagship(put(state, on(s), who, 'Ship'), who, start, STOP)
  if (r.continue.kind === 'ask') r = answered(r, (a) => a['system'] === s)
  let { figures } = r.state
  for (const id of contentsOf(figures, on(s)).filter((id) => id.startsWith(`${who}/Ship/`))) figures = move(figures, id, Location.reserve(who))
  return { ...r.state, figures: move(figures, `${who}/Flagship/1`, on(s)), log: state.log }
}

function given(state: GameState, who: FactionId, r: Resource, n = 1): GameState {
  let { resources } = state
  for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, who), r, ResourceSlot.overflow(who)).tracker
  return { ...state, resources }
}
const has = (state: GameState, who: FactionId, r: Resource): number => countResource(state.resources, slotsOf(state, who), r)

/** A Court card to a pile, from wherever it is or isn't. */
function to(state: GameState, pile: string, card: string): GameState {
  const held = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: held.at.has(card) ? move(held, card, pile) : place(held, [card], pile) }
}
/** A Court card in a slot of the row, with what was there under the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  return to({ ...state, courtCards }, CourtPile.slot(slot), card)
}
const lored = (state: GameState, who: FactionId, card: string): GameState => ({
  ...state,
  lores: { ...state.lores, [who]: [...(state.lores[who] ?? []), card] },
})

/** The Blight Crises of an event red rolled, to the end of them. */
const crises = (state: GameState): GameState => {
  const r = readOn(step(rolled(withCampaignState(state, {})), { type: 'campaign/blight-crisis', systems: struckIn(state), at: 1, of: 1, then: STOP }), registry)
  if (!stopped(r)) throw new Error(`the Crises went on asking: ${labels(r).join(' | ')}`)
  return r.state
}
const struckIn = (state: GameState): SystemId[] => state.board.systems.filter((s) => pieces(state, on(s)).includes('blights Blight'))

const take = (state: GameState, action: string): RuleResult => step(state, { type: 'action/take', faction: 'red', action, then: STOP })

describe('the Blight Speaker kept for Act III', () => {
  const won = (faction: FactionId, ambition: AmbitionWin['ambition']): AmbitionWin => ({ faction, ambition, power: 3 })
  const met = (state: GameState, wins: readonly AmbitionWin[] = []): boolean[] =>
    BLIGHT_SPEAKER_ACT_THREE.grandAmbitions!.map((g) => g.fulfilled(state, 'red', { ambitionWins: wins, ambitionPlaces: [] }).met)

  it('is built from version 48, with an objective and Blight Hunger to read', () => {
    expect([47, 48].map((v) => isBuilt('blight-speaker', 3, v))).toEqual([false, true])
    expect(FATE['blight-speaker'].last).toMatchObject({ objective: 'Gorge the Blight with Bodies', cards: [BLIGHT_HUNGER] })
  })

  it('sets up with Blight Hunger, and with no objective marker', () => {
    const state = lored(table(), 'red', BLIGHT_FURY)
    const r = FATE_ACTS['blight-speaker'][3]!.setUp(state, 'red', STOP)
    expect(r.state.lores['red']).toEqual([BLIGHT_FURY, BLIGHT_HUNGER])
    expect(onBlightHunger(r.state)).toEqual([])
    expect(campaignState(r.state).objectives).toEqual({})
    expect(said(state, r.state)).toEqual(['red is the Blight Speaker: Gorge the Blight with Bodies', 'red gained Blight Hunger'])
  })

  it('has the first where no Rival won Warlord: tied, not declared, or won themselves', () => {
    const state = hungry()
    expect(met(state)[0]).toBe(true)
    expect(met(state, [won('red', 'Warlord'), won('blue', 'Tyrant')])[0]).toBe(true)
    expect(met(state, [won('blue', 'Warlord')])[0]).toBe(false)
  })

  it("counts more pieces on Blight Hunger than the chapter's number, whoever's they are", () => {
    const state = put(put(hungry(), ON_BLIGHT_HUNGER, 'red', 'Ship'), ON_BLIGHT_HUNGER, 'empire', 'Ship')
    expect([1, 2, 3].map((chapter) => met({ ...state, chapter })[1])).toEqual([true, false, false])
    expect(met(put({ ...state, chapter: 2 }, ON_BLIGHT_HUNGER, 'blue', 'City'))[1]).toBe(true)
    expect(grandAmbitionsNow({ ...state, chapter: 2 }, 'red')![1]!.why).toBe('2 pieces on Blight Hunger in chapter 2, which takes 3')
    expect(grandAmbitionsNow(state, 'red')![1]!.why).toBe('2 pieces on Blight Hunger in chapter 1')
  })
})

describe('Blight Hunger', () => {
  /** 3 fresh Blight, so 9 hits, among red's, blue's and the Empire's ships. */
  const feast = (state: GameState): GameState =>
    put(put(put(put(state, on(A), 'blights', 'Blight', 3), on(A), 'red', 'Ship', 1, true), on(A), 'blue', 'Ship', 2, true), on(A), 'empire', 'Ship', 1, true)

  it("takes every ship a Blight Crisis destroys: a Rival's, the Empire's and their own", () => {
    const state = feast(hungry())
    const r = step(rolled(state), { type: 'campaign/blight-crisis', systems: [A], at: 1, of: 1, then: STOP })
    expect(campaignState(r.state).step).toMatchObject({ kind: 'blight', system: A, eaten: 4 })
    expect(pieces(r.state, ON_BLIGHT_HUNGER)).toEqual(['blue Ship', 'blue Ship', 'empire Ship', 'red Ship'])
    expect(pieces(r.state, on(A)).filter((p) => !p.startsWith('blights'))).toEqual([])
    for (const f of SEATS) expect(pieces(r.state, Location.trophies(f))).toEqual([])
    // Off the map, none of them is damaged any more.
    expect(r.state.damaged.filter((id) => onBlightHunger(r.state).includes(id))).toEqual([])
    expect(said(state, r.state).at(-1)).toContain('4 pieces went onto Blight Hunger')
  })

  it('leaves them to their supplies while nobody holds it, and works for whoever does', () => {
    const none = crises({ ...feast(hungry()), lores: {} })
    expect([onBlightHunger(none).length, supply(none, 'blue', 'Ship')]).toEqual([0, supply(hungry(), 'blue', 'Ship')])
    const other = crises({ ...feast(hungry()), lores: { blue: [BLIGHT_HUNGER] } })
    expect(onBlightHunger(other)).toHaveLength(4)
  })

  it("takes the Upgrades and Armor of a Flagship, whose city's slot stays open until it is returned", () => {
    const aboard = flagship(hungry(), 'blue', B, { hull: 'City', crane: 'Starport' })
    const state = put(aboard, on(B), 'blights', 'Blight', 3)
    const before = slotsOf(state, 'blue').length
    const after = crises(state)
    expect(pieces(after, ON_BLIGHT_HUNGER)).toEqual(['blue City', 'blue Starport'])
    expect(pieces(after, on(B))).toContain('blue Flagship')
    expect(slotsOf(after, 'blue')).toHaveLength(before)
    const scored = registry.get('campaign').perform(after, { type: 'ambition/score' }).state
    expect(onBlightHunger(scored)).toEqual([])
    expect(slotsOf(scored, 'blue').length).toBeLessThan(before)
  })

  it('gives every piece back to its owner once all is scored, after the grand ambitions count them', () => {
    const state = crises(feast(hungry()))
    const scored = registry.get('campaign').perform(state, { type: 'ambition/score' }).state
    expect(onBlightHunger(scored)).toEqual([])
    for (const color of ['red', 'blue', 'empire'] as const) expect(supply(scored, color, 'Ship')).toBe(supply(table(), color, 'Ship'))
    const lines = said(state, scored)
    const back = lines.findIndex((l) => l.startsWith('Blight Hunger: back to their supplies'))
    expect(lines[back]).toBe("Blight Hunger: back to their supplies, 1 ship of red's, 2 ships of blue's, 1 Imperial ship")
    const grand = lines.findIndex((l) => l.includes('4 pieces on Blight Hunger in chapter 1'))
    expect([grand >= 0, grand < back]).toEqual([true, true])
  })

  it('takes them before The Dead Live, which does not have them when they come back', () => {
    const base = feast(hungry())
    const state = withCampaignState(
      { ...base, figures: register(base.figures, DEAD_LIVE) },
      {
        laws: [...(campaignState(base).laws ?? []), THE_DEAD_LIVE],
        passages: { exit: 'Arrow', stopping: false, storming: undefined, stormsAttached: false, stormsResume: undefined },
      },
    )
    const after = crises(state)
    expect([pieces(after, DEAD_LIVE).length, onBlightHunger(after).length]).toEqual([0, 4])
    const scored = registry.get('campaign').perform(after, { type: 'ambition/score' }).state
    expect(supply(scored, 'blue', 'Ship')).toBe(supply(table(), 'blue', 'Ship'))
    // With nobody holding Blight Hunger, The Dead Live has them all.
    expect(pieces(crises({ ...state, lores: {} }), DEAD_LIVE)).toHaveLength(4)
  })
})

describe("Blight Fury's Anger", () => {
  const armed = (state = hungry()): GameState => lored(state, 'red', BLIGHT_FURY)
  /** Ships with Blight in clusters 2 and 3, and the number die about to show `n`. */
  function showing(n: number, state = armed()): GameState {
    const ready = put(put(put(put(state, on(A), 'blights', 'Blight', 1), on(A), 'blue', 'Ship', 1, true), on(OTHER), 'blights', 'Blight'), on(OTHER), 'white', 'Ship', 1, true)
    for (let seed = 1; seed < 200; seed++) if (roll(rng(seed), 6)[0] === n) return { ...ready, rng: rng(seed) }
    throw new Error('no such roll')
  }
  const anger = (state: GameState): RuleResult => answered(take(state, 'Battle'), (a) => a.type === 'action/guild-alt' && a['alt'] === 'anger')
  const struck = (before: GameState, after: GameState): string[] => said(before, after).flatMap((l) => /^Blight crisis in (\S+):/.exec(l)?.[1] ?? [])

  it('is offered while a ship or a Flagship stands with Blight, and to its holder alone', () => {
    const open = (state: GameState): boolean => actions(take(state, 'Battle')).some((a) => a['alt'] === 'anger')
    expect(open(showing(2))).toBe(true)
    expect(open({ ...showing(2), lores: {} })).toBe(false)
    expect(open(put(armed(), on(A), 'blights', 'Blight'))).toBe(false)
    expect(open(put(flagship(armed(), 'blue', B), on(B), 'blights', 'Blight'))).toBe(true)
  })

  it('has a Blight Crisis in each system of the cluster rolled, asks once first, and feeds Blight Hunger', () => {
    const state = showing(2)
    const r = anger(state)
    expect([prompt(r), labels(r)]).toEqual([`Anger: you rolled 2. A Blight Crisis in ${A}`, ['Blight Crises in cluster 2']])
    // The roll is out: no way back from it.
    expect(offered(r)).not.toContain('action/back')
    const hit = chose(r, 'Blight Crises in cluster 2')
    expect(campaignState(hit.state).step).toMatchObject({ kind: 'blight', system: A, at: 1, of: 1, anger: 'red', eaten: 1 })
    expect([asked(hit), offered(hit)]).toEqual(['red', ['campaign/event-continue']])
    const after = readOn(hit, registry)
    expect([stopped(after), struck(state, after.state), pieces(after.state, ON_BLIGHT_HUNGER)]).toEqual([true, [A], ['blue Ship']])
    // No event was rolled, so no Fate or Court Crisis comes after.
    expect(campaignState(after.state).lastEvent).toBeUndefined()
  })

  it("is rolled again with Empath's Vision, once, and not after a Psionic is spent", () => {
    const held = lored(given(armed(), 'red', 'Psionic'), 'red', EMPATHS_VISION)
    const state = { ...showing(1, held), declared: [{ ambition: 'Empath', marker: { high: 5, low: 3 } }] as unknown as GameState['declared'] }
    const REROLL = "Empath's Vision: roll the number die again"
    const r = anger(state)
    expect(labels(r).at(-1)).toBe(REROLL)
    expect(labels(chose(r, 'Spend Psionic: cluster 2'))).not.toContain(REROLL)
    const next = chose(r, REROLL)
    const now = roll(r.state.rng, 6)[0]
    expect(next.state.log.at(-1)).toBe(`red rolled ${now} for Anger again (Empath's Vision)`)
    expect(prompt(next)).toContain(`Anger: you rolled ${now}.`)
    expect(labels(next)).not.toContain(REROLL)
    expect(labels(anger({ ...state, declared: [] }))).not.toContain(REROLL)
  })

  it('moves a cluster on or back for each Psionic spent, 6 and 1 being next to each other', () => {
    const state = showing(1, given(armed(), 'red', 'Psionic', 2))
    const r = anger(state)
    expect(prompt(r)).toBe('Anger: you rolled 1. No ship stands with Blight in cluster 1')
    expect(labels(r)).toEqual(['Cluster 1: nothing to strike', 'Spend Psionic: cluster 2', 'Spend Psionic: cluster 6'])
    const second = chose(r, 'Spend Psionic: cluster 2')
    expect(prompt(second)).toBe(`Anger: you rolled 1, now 2. A Blight Crisis in ${A}`)
    const third = chose(second, 'Spend Psionic: cluster 3')
    expect([labels(third), has(third.state, 'red', 'Psionic')]).toEqual([['Blight Crises in cluster 3'], 0])
    const after = readOn(chose(third, 'Blight Crises in cluster 3'), registry)
    expect(struck(state, after.state)).toEqual([OTHER])
    // With none left to strike, the action is over all the same.
    const missed = chose(r, 'Cluster 1: nothing to strike')
    expect([stopped(missed), missed.state.log.at(-1)]).toEqual([true, 'Blight crises: no ships stood with the Blight in cluster 1'])
  })

  it('may be prevented by Blight Society, and spares a system Imperial Protectors guards', () => {
    const society = given(lored(showing(2), 'blue', BLIGHT_SOCIETY), 'blue', 'Psionic')
    const r = chose(anger(society), 'Blight Crises in cluster 2')
    expect([asked(r), offered(r)[0]]).toEqual(['blue', 'campaign/blight-prevent'])
    const spared = answered(r, (a) => a['resource'] === 'Psionic')
    expect([stopped(spared), struck(society, spared.state)]).toEqual([true, []])

    const guarded = withCampaignState(put(showing(2), on(A), 'empire', 'Ship'), { laws: ['f01-08'] })
    expect(prompt(anger(guarded))).toBe('Anger: you rolled 2. No ship stands with Blight in cluster 2')
  })

  it('leaves the next stops of an event to whoever rolled it', () => {
    const state = rolled(showing(2), 'white')
    const hit = chose(anger(state), 'Blight Crises in cluster 2')
    expect(asked(hit)).toBe('red')
  })

  it("lets its holder move and repair Blight as Blight Society's does, with no agent scrapped", () => {
    const state = put(put(armed(), on(A), 'red', 'Ship'), on(A), 'blights', 'Blight', 1, true)
    const mended = answered(take(state, 'Repair'), (a) => a.type === 'action/repair' && String(a['figure'] ?? a['piece'] ?? a['id'] ?? '').startsWith('blights'))
    expect(mended.state.damaged).toEqual([])
    expect(take({ ...state, lores: {} }, 'Repair').state.damaged).toHaveLength(1)
    const moved = step(put(armed(), on(A), 'red', 'Ship'), { type: 'action/move-ships', faction: 'red', from: A, to: GATE, count: 1, then: STOP })
    expect(stopped(moved)).toBe(true)
    const fresh = put(put(armed(), on(A), 'red', 'Ship'), on(A), 'blights', 'Blight')
    const asks = step(fresh, { type: 'action/move-ships', faction: 'red', from: A, to: GATE, count: 1, then: STOP })
    expect(offered(asks)).toContain('campaign/blight-along')
  })
})

describe('Blight Hunters', () => {
  /** Red's 6 ships at one Blight, until every hit is dealt. How many hits it took to harm it. */
  const toughness = (state: GameState, attacker: FactionId | undefined): number | undefined => {
    const blight = contentsOf(state.figures, on(A)).find((id) => parseFigureId(id).piece === 'Blight')!
    return state.hooks.hitsToHarm?.(state, blight, attacker)
  }

  it('needs 1 hit for each Blight when its holder attacks, and 2 for anyone else and for Galactic Rifles', () => {
    const state = to(put(hungry(), on(A), 'blights', 'Blight'), CourtPile.secured('red'), BLIGHT_HUNTERS)
    expect([toughness(state, 'red'), toughness(state, 'blue'), toughness(state, undefined)]).toEqual([1, 2, 2])
  })

  it('destroys in a battle what 2 hits would only damage, and nothing more from a volley', () => {
    const state = put(put(to(hungry(), CourtPile.secured('red'), BLIGHT_HUNTERS), on(A), 'red', 'Ship', 6), on(A), 'blights', 'Blight', 1)
    const bare = to(state, CourtPile.discard(), BLIGHT_HUNTERS)
    /** The Blight left after 2 hits of the assault dice, from the first such roll. */
    const fought = (from: GameState): string => {
      for (let seed = 1; seed < 400; seed++) {
        let r = step({ ...from, rng: rng(seed) }, { type: 'battle/system', faction: 'red', system: A, then: STOP })
        while (r.continue.kind === 'ask' && !stopped(r) && !offered(r).some((t) => t === 'battle/hit' || t === 'battle/finish')) {
          r = applyExternal(r, actions(r).find((a) => a.type === 'battle/roll' && a['skirmish'] === 2 && (a['assault'] ?? 0) === 0) ?? actions(r)[0]!, registry)
        }
        let hits = 0
        while (offered(r).includes('battle/hit')) {
          r = answered(r, (a) => a.type === 'battle/hit')
          hits++
        }
        const [left] = contentsOf(r.state.figures, on(A)).filter((id) => parseFigureId(id).piece === 'Blight')
        if (hits === 0) continue
        if (from === state && hits < 2) continue
        return left === undefined ? 'destroyed' : r.state.damaged.includes(left) ? 'damaged' : 'fresh'
      }
      throw new Error('no such roll')
    }
    expect([fought(state), fought(bare)]).toEqual(['destroyed', 'damaged'])

    // 3 ships roll 3 hits at most, which can damage a Blight at 2 each and never destroy it.
    const rifles = lored(put(put(to(hungry(), CourtPile.secured('red'), BLIGHT_HUNTERS), on(GATE), 'red', 'Ship', 3), on(A), 'blights', 'Blight'), 'red', GALACTIC_RIFLES)
    let damaged = 0
    for (let seed = 1; seed < 60; seed++) {
      let r = step({ ...rifles, rng: rng(seed) }, { type: 'rifles/from', faction: 'red', then: STOP })
      for (let i = 0; i < 20 && !stopped(r); i++) r = answered(r, (a) => a['at'] === A || !('at' in a) || a.type !== 'rifles/roll')
      expect(pieces(r.state, on(A))).toEqual(['blights Blight'])
      damaged += r.state.damaged.length
    }
    expect(damaged).toBeGreaterThan(0)
  })
})

describe("Blight Reapers' Harvest", () => {
  const reaper = (state = hungry()): GameState => to(state, CourtPile.secured('red'), BLIGHT_REAPERS)
  const reap = (state: GameState): RuleResult => answered(take(state, 'Tax'), (a) => a.type === 'action/guild-alt' && a['alt'] === 'reap')
  const ripe = (state: GameState, s: SystemId, n = 1): GameState => put(put(state, on(s), 'red', 'Ship'), on(s), 'blights', 'Blight', n, true)

  it('is offered where its holder controls a damaged Blight, and nowhere else', () => {
    const open = (state: GameState): boolean => actions(take(state, 'Tax')).some((a) => a['alt'] === 'reap')
    expect(open(ripe(reaper(), A))).toBe(true)
    expect(open(ripe(hungry(), A))).toBe(false)
    expect(open(put(put(reaper(), on(A), 'red', 'Ship'), on(A), 'blights', 'Blight'))).toBe(false)
    expect(open(put(ripe(reaper(), A), on(A), 'blue', 'Ship', 2))).toBe(false)
  })

  it("destroys 1 damaged Blight for the planet's resource, to the supply and not as a Trophy", () => {
    const state = put(ripe(reaper(), A, 2), on(A), 'blights', 'Blight')
    const r = reap(state)
    const gains = planetResource(state, A)!
    expect(labels(r)).toEqual([`Harvest at ${A}: gain ${gains}`, 'Cancel'])
    const after = answered(r, (a) => a['system'] === A)
    // The slots may be arranged, as after any gain.
    expect([labels(after).at(-1), stopped(chose(after, 'Done'))]).toEqual(['Done', true])
    expect([has(after.state, 'red', gains), pieces(after.state, on(A)).filter((p) => p === 'blights Blight').length, after.state.damaged.length]).toEqual([1, 2, 1])
    expect([supply(after.state, 'blights', 'Blight'), pieces(after.state, Location.trophies('red'))]).toEqual([supply(state, 'blights', 'Blight') + 1, []])
    expect(after.state.log.at(-1)).toBe(`red destroyed a damaged Blight at ${A} and gained ${gains} (Blight Reapers)`)
  })

  it('gains any resource the supply has at a gate', () => {
    const r = answered(reap(ripe(reaper(), GATE)), (a) => a['system'] === GATE)
    expect(labels(r)).toEqual([...RESOURCES.map((x) => `Gain ${x}`), 'Cancel'])
    const after = chose(r, 'Gain Relic')
    expect([has(after.state, 'red', 'Relic'), pieces(after.state, on(GATE))]).toEqual([1, ['red Ship']])
  })

  it('may be done for a resource the supply has none of', () => {
    const state = ripe(reaper(), A)
    const gains = planetResource(state, A)!
    let { resources } = state
    for (const id of [...contentsOf(resources, ResourceSlot.supply(gains))]) resources = move(resources, id, ResourceSlot.overflow('white'))
    const after = answered(reap({ ...state, resources }), (a) => a['system'] === A)
    expect(after.state.log).toContain(`red destroyed a damaged Blight at ${A} and found no ${gains} in the supply (Blight Reapers)`)
  })

  it("costs Blight Society's holder an agent, as any harm to Blight does", () => {
    const state = lored(ripe(reaper(), A), 'red', BLIGHT_SOCIETY)
    const after = answered(reap(state), (a) => a['system'] === A).state
    expect(pieces(after, Location.scrap())).toEqual(['red Agent'])
  })
})

/** A Vox card's Crisis from slot 2 of the Court, to the end of it. */
const CRISIS: Action = { type: 'campaign/court-crises', slots: [2], then: STOP }
const secured = (state: GameState, card: string, faction: FactionId = 'red'): RuleResult => {
  const held = put(row(state, 2, card), Location.court(2), faction, 'Agent', 2)
  return step({ ...held, current: faction }, { type: 'action/secure', faction, slot: 2, then: STOP })
}

describe('Blight Purge', () => {
  const trophies = (): GameState =>
    put(put(put(hungry(), Location.trophies('red'), 'blights', 'Blight'), Location.trophies('blue'), 'blights', 'Blight', 3), Location.trophies('blue'), 'white', 'Ship')

  it('pays every player 2 Power for each Blight Trophy in its Crisis, and is buried', () => {
    for (const card of PURGES) {
      const state = rolled(row(trophies(), 2, card))
      const after = readOn(step(state, CRISIS), registry).state
      expect(after.power).toMatchObject({ red: 2, yellow: 0, blue: 6, white: 0 })
      expect(pieces(after, Location.trophies('blue'))).toEqual(['blights Blight', 'blights Blight', 'blights Blight', 'white Ship'])
      expect(contentsOf(after.courtCards, CourtPile.deck())[0] === card || contentsOf(after.courtCards, CourtPile.deck()).at(-1) === card).toBe(true)
      expect(contentsOf(after.courtCards, CourtPile.slot(2))).not.toEqual([card])
    }
  })

  it("pays the securer alone, and takes their Rivals' Blight Trophies", () => {
    const state = trophies()
    const r = secured(state, 'f13-09')
    expect(stopped(r)).toBe(true)
    expect(r.state.power).toMatchObject({ red: 2, blue: 0 })
    expect([pieces(r.state, Location.trophies('red')), pieces(r.state, Location.trophies('blue'))]).toEqual([['blights Blight'], ['white Ship']])
    expect(supply(r.state, 'blights', 'Blight')).toBe(supply(state, 'blights', 'Blight') + 3)
    expect(at(r.state, 'f13-09')).toBe(CourtPile.discard())
    expect(r.state.log).toContain("Blight Purge: Blight Trophies returned to the supply, 3 of blue's")
  })
})

describe('Blight Panic', () => {
  /** Red owes 3: a city with 2 Blight, and a Flagship with 1. Blue owes 1. Yellow and white owe none. */
  const alarmed = (): GameState => {
    const state = flagship(hungry(), 'red', OTHER)
    const towns = put(put(put(state, on(A), 'red', 'City'), on(A), 'red', 'Starport'), on(A), 'blights', 'Blight', 2, true)
    return put(put(put(put(towns, on(OTHER), 'blights', 'Blight'), on(B), 'blue', 'Starport'), on(B), 'blights', 'Blight'), on(B), 'white', 'Ship')
  }
  const crisis = (state: GameState): RuleResult => step(rolled(row(state, 2, BLIGHT_PANIC)), CRISIS)
  const onCourt = (state: GameState, slot: number, who: FactionId, n: number): GameState => put(state, Location.court(slot), who, 'Agent', n)

  it('returns an agent for each Blight with a building or Flagship of theirs, each picking which', () => {
    const state = onCourt(onCourt(onCourt(onCourt(alarmed(), 1, 'red', 3), 3, 'red', 2), 1, 'blue', 2), 1, 'white', 1)
    let r = crisis(state)
    expect([asked(r), prompt(r), offered(r)]).toEqual(['red', 'Blight Panic: return 3 agents from the Court', ['campaign/panic-return', 'campaign/panic-return']])
    r = answered(r, (a) => a['slot'] === 3)
    expect(prompt(r)).toBe('Blight Panic: return 2 agents from the Court')
    r = answered(r, (a) => a['slot'] === 1)
    r = answered(r, (a) => a['slot'] === 1)
    // Blue's are all on one card, so nothing is asked of them.
    expect(offered(r)).toEqual(['campaign/event-continue'])
    expect([pieces(r.state, Location.court(1)), pieces(r.state, Location.court(3))]).toEqual([['blue Agent', 'red Agent', 'white Agent'], ['red Agent']])
    expect(campaignState(r.state).step).toMatchObject({ kind: 'court', card: BLIGHT_PANIC, systems: expect.arrayContaining([A, B, OTHER]) })
    expect(r.state.log).toContain('Blight Panic: white has no building or Flagship with Blight')
    const after = readOn(r, registry)
    expect([stopped(after), at(after.state, BLIGHT_PANIC)]).toEqual([true, CourtPile.deck()])
  })

  it('stops when a player has no more, and asks nothing where every one must go', () => {
    const r = crisis(onCourt(onCourt(alarmed(), 1, 'red', 1), 3, 'red', 1))
    expect(offered(r)).toEqual(['campaign/event-continue'])
    expect([pieces(r.state, Location.court(1)), pieces(r.state, Location.court(3))]).toEqual([[], []])
    expect(r.state.log).toContain('Blight Panic: blue has no agents in the Court to return')
  })

  it('secured: destroys the damaged Blight of a cluster with their pieces as Trophies, with no other answer, and is buried', () => {
    const state = put(put(alarmed(), on('5-Hex'), 'red', 'Ship'), on('5-Hex'), 'blights', 'Blight', 1, true)
    const r = secured(state, BLIGHT_PANIC)
    expect(prompt(r)).toBe('Blight Panic: destroy all damaged Blight in a cluster where you have pieces')
    expect(actions(r).map((a) => [a.type, a['cluster']])).toEqual([['vox/uprising', 2], ['vox/uprising', 5]])
    const after = answered(r, (a) => a['cluster'] === 2)
    expect([pieces(after.state, Location.trophies('red')), at(after.state, BLIGHT_PANIC)]).toEqual([['blights Blight', 'blights Blight'], CourtPile.deck()])
    expect(after.state.log).toContain('red destroyed 2 damaged Blight in cluster 2 (Blight Panic)')
  })

  it('secured with no such cluster: does nothing, and is buried', () => {
    const r = secured(hungry(), BLIGHT_PANIC)
    expect([stopped(r), at(r.state, BLIGHT_PANIC)]).toEqual([true, CourtPile.deck()])
  })
})

describe("the Blight Speaker's own Blight Looms", () => {
  it('does as the campaign Court’s does, and is the card that is buried', () => {
    const state = put(put(hungry(), on(A), 'red', 'Ship'), on(A), 'blights', 'Blight', 1, true)
    const r = secured(state, LOOMS)
    expect(labels(r)).toContain('Destroy nothing')
    const after = answered(r, (a) => a['cluster'] === 2)
    expect([pieces(after.state, Location.trophies('red')), at(after.state, LOOMS)]).toEqual([['blights Blight'], CourtPile.deck()])

    const grown = readOn(step(rolled(row(put(hungry(), on(A), 'blights', 'Blight', 1, true), 2, LOOMS)), CRISIS), registry).state
    expect(at(grown, LOOMS)).toBe(CourtPile.deck())
  })
})

describe("the Blight Speaker's Act II Resolution card", () => {
  const resolved = (left: number, rulesVersion?: number): GameState =>
    resolveFate(withCampaignState(table(2, rulesVersion), { objectives: { red: left } }), 'red')

  it('completed: gives Blight Fury, and puts Hunters, Reapers and 3 Purges in the Court deck', () => {
    const state = resolved(0)
    expect(state.lores['red']).toEqual([BLIGHT_FURY])
    for (const card of [BLIGHT_HUNTERS, BLIGHT_REAPERS, ...PURGES]) expect(at(state, card), card).toBe(CourtPile.deck())
    for (const card of [BLIGHT_PANIC, LOOMS]) expect(at(state, card), card).toBe(COURT_SCRAP)
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: true, applied: true })
  })

  it('failed: puts 1 Purge, Blight Panic and Blight Looms in the Court deck, and scraps the others', () => {
    const state = resolved(5)
    expect(state.lores['red'] ?? []).toEqual([])
    for (const card of ['f13-09', BLIGHT_PANIC, LOOMS]) expect(at(state, card), card).toBe(CourtPile.deck())
    for (const card of [BLIGHT_HUNTERS, BLIGHT_REAPERS, BLIGHT_PURGE, 'f13-08']) expect(at(state, card), card).toBe(COURT_SCRAP)
    expect(resolutionOf(state, 'red', 2)).toMatchObject({ completed: false, applied: true })
  })

  it('is applied from version 48, and only said in a game begun before', () => {
    const old = resolved(0, 47)
    expect([old.lores['red'] ?? [], at(old, BLIGHT_HUNTERS)]).toEqual([[], undefined])
    expect(old.log).toContain("red's Resolution: not applied, as this game began before its cards were built")
  })
})
