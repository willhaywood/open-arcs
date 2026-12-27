/**
 * The Caretaker kept for Act III (`consume-lore.ts`), PR L10 of docs/30: the setup; the two grand
 * ambitions they choose at a chapter's end, with what each lore card scrapped and each Golem
 * scrapped takes with it; Golems Sate Their Appetite; and Golem Worship (`golem-worship.ts`), which
 * the Act II Resolution card carries here.
 */

import {
  ANCIENT_HOLDINGS,
  ARSENAL_KEEPERS,
  BLIGHT_HUNGER,
  CLAIMS_OF_NOBILITY,
  CourtPile,
  GATE_PORTS,
  GATE_STATIONS,
  GOLEM_HEARTH,
  GREEN_VAULT,
  LIBRARIANS,
  Location,
  MERCHANT_LEAGUE,
  PIRATE_HOARD,
  ResourceSlot,
  UNHANDLED,
  WELL_OF_EMPATHY,
  advance,
  applyExternal,
  canCatapult,
  contentsOf,
  courtCard,
  gateCityTypes,
  hasLore,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  securedCards,
  slotsOf,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Ambition, ColorId, FactionId, GameState, Resource, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COURT_SCRAP,
  FATE,
  FATE_ACTS,
  GOLEMS_SATE_THEIR_APPETITE,
  HEARTH,
  JUDGE_SETS_AGENDA,
  ON_BLIGHT_HUNGER,
  campaignOptions,
  campaignRegistry,
  campaignState,
  edictInForce,
  fatesForSeats,
  golemToken,
  golemsHeld,
  grandAmbitionsNow,
  grandChoosing,
  grandResults,
  isAwake,
  isBuilt,
  loreToConsume,
  loyalCities,
  withCampaignState,
} from '../src/index.js'
import type { GolemKind } from '../src/index.js'
import { GOLEM_SCRAP, golemsInPlay, loreDeck, setAwake } from '../src/caretaker.js'
import { performEdicts } from '../src/edict-order.js'
import { ARSENAL } from '../src/peacekeeper.js'
import { WELL } from '../src/pacifist.js'
import { HOARD } from '../src/pirate.js'
import { LEAGUE } from '../src/magnate.js'
import { resolveFate } from '../src/resolution.js'
import { readOn, rolled } from './read-on.js'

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
const labels = (r: RuleResult): unknown[] => actions(r).map((a) => a['label'])
const askedOf = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.faction : undefined)
const prompt = (r: RuleResult): string | undefined => (r.continue.kind === 'ask' ? r.continue.prompt : undefined)
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const said = (before: GameState, after: GameState): readonly string[] => after.log.slice(before.log.length)
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/**
 * The figures of a color's off the map, the Guild cards out of hands, and the resources put back.
 */
function cleared(state: GameState): GameState {
  let { figures, resources, courtCards } = state
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...securedCards(state, f)]) courtCards = move(courtCards, id, CourtPile.discard())
  return { ...state, figures, resources, courtCards, damaged: [] }
}

/** Act III with yellow the Caretaker kept, before the setup: Golems on the Hearth, all Sleeping. */
function table(rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'caretaker' }) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let state = cleared(r.state)
  for (const g of golemsInPlay(state)) state = { ...state, resources: move(state.resources, g, HEARTH) }
  state = {
    ...state,
    act: 3,
    chapter: 2,
    declared: [],
    lores: { yellow: [GOLEM_HEARTH] },
    outraged: {},
    power: Object.fromEntries(SEATS.map((f) => [f, 0])),
    initiativeOrder: SEATS,
    current: 'red',
    ruleChain: [...state.ruleChain, 'test-terminal'],
  }
  for (const [i, card] of ['bc01', 'bc02', 'bc07', 'bc09'].entries()) state = row(state, i + 1, card)
  return withCampaignState(state, {
    fates: { red: 'overlord', yellow: 'caretaker', blue: 'guardian', white: 'judge' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    council: 'decided',
  })
}
const setUp = (state: GameState): RuleResult => FATE_ACTS.caretaker[3]!.setUp(state, 'yellow', STOP)
/** The table set up, with the Hearth emptied of all but the Golems named, which are Awake. */
function act(...kept: GolemKind[]): GameState {
  let { state } = setUp(table())
  const out = state.resources.contents.has(GOLEM_SCRAP) ? state.resources : register(state.resources, GOLEM_SCRAP)
  state = { ...state, resources: out }
  for (const g of [...golemsInPlay(state)]) {
    if (kept.map(golemToken).includes(g)) state = setAwake(state, g, true)
    else state = { ...state, resources: move(state.resources, g, GOLEM_SCRAP) }
  }
  return state
}

/** A Court card in a slot of the row, with what was there under the deck. */
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  courtCards = courtCards.at.has(card) ? move(courtCards, card, CourtPile.slot(slot)) : place(courtCards, [card], CourtPile.slot(slot))
  return { ...state, courtCards }
}
const cardAt = (state: GameState, slot: number): string => contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
function pile(state: GameState, card: string, to: string): GameState {
  const { courtCards } = state
  return { ...state, courtCards: courtCards.at.has(card) ? move(courtCards, card, to) : place(courtCards, [card], to) }
}
const guild = (state: GameState, f: FactionId, ...cards: string[]): GameState => cards.reduce((s, c) => pile(s, c, CourtPile.secured(f)), state)
/** Lore a player has, the Hearth's holder keeping it. */
const lore = (state: GameState, f: FactionId, ...cards: string[]): GameState => ({
  ...state,
  lores: { ...state.lores, [f]: [...(state.lores[f] ?? []), ...cards] },
})

function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const planets = (state: GameState): SystemId[] => state.board.systems.filter((s) => !systemInfo(s).isGate)
const citiesAt = (state: GameState, color: string, s: SystemId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => id.startsWith(`${color}/City/`)).length
function agents(state: GameState, color: FactionId, slot: number, n = 1): GameState {
  let { figures } = state
  const ids = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Agent').slice(0, n)
  for (const id of ids) figures = move(figures, id, Location.court(slot))
  return { ...state, figures }
}
const agentsHome = (state: GameState, color: FactionId): number =>
  contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Agent').length

/** A token, from wherever it is, to a pile of the resource tracker. */
function token(state: GameState, id: string, to: string): GameState {
  const resources = state.resources.contents.has(to) ? state.resources : register(state.resources, to)
  return { ...state, resources: move(resources, id, to) }
}
const supplied = (state: GameState, r: Resource): number => contentsOf(state.resources, ResourceSlot.supply(r)).length
const resource = (state: GameState, r: Resource, to: string): GameState => token(state, contentsOf(state.resources, ResourceSlot.supply(r))[0]!, to)
const holding = ResourceSlot.cardSlot('yellow', ANCIENT_HOLDINGS)

const declared = (state: GameState, ambition: Ambition): GameState => ({
  ...state,
  declared: [...state.declared, { ambition, marker: { high: 5, low: 3 }, round: 1 }],
})
const score = (state: GameState): RuleResult => run(state, { type: 'ambition/score' })
const ended = (state: GameState): boolean => state.chapter === 3
const grandLine = (state: GameState): string => state.log.filter((l) => /^yellow fulfilled .*grand ambition/.test(l)).at(-1)!

const NO_LORE = 'Scrap no lore card'
const NO_GOLEM = 'Scrap no Golem'
const GATE = '2-Gate'
const HOME = '2-Arrow'

describe('the Caretaker kept for Act III', () => {
  it('is built from version 54, with an objective and an edict to read', () => {
    expect([53, 54].map((v) => isBuilt('caretaker', 3, v))).toEqual([false, true])
    expect(FATE.caretaker.last).toEqual({
      objective: 'Consume Dangerous Lore',
      cards: [],
      edicts: [{ id: GOLEMS_SATE_THEIR_APPETITE, name: 'Golems Sate Their Appetite' }],
    })
    expect(FATE.caretaker.kept?.toCourt?.map(({ id, name }) => [id, name])).toEqual([
      ['f05-17', 'Golem Worship'],
      ['f05-18', 'Golem Worship'],
      ['f05-19', 'Golem Worship'],
    ])
  })

  it('sets up by adding the edict, and has no objective marker', () => {
    const before = table()
    expect(edictInForce(before, GOLEMS_SATE_THEIR_APPETITE)).toBe(false)
    const r = setUp(before)
    expect(edictInForce(r.state, GOLEMS_SATE_THEIR_APPETITE)).toBe(true)
    expect(campaignState(r.state).objectives['yellow']).toBeUndefined()
    expect(said(before, r.state)).toEqual([
      'yellow is the Caretaker: Consume Dangerous Lore with the Golems, and Silence Them',
      'Golems Sate Their Appetite joins the Edicts: a Guild card scrapped for each Awake Golem, and then every Golem wakes',
    ])
  })

  it('shows what it could fulfill as the table stands', () => {
    const now = (state: GameState): unknown[] => grandAmbitionsNow(state, 'yellow')!.map(({ met, why }) => [met, why])
    expect(now(act())).toEqual([[false, 'no Golem'], [false, 'no Golem']])
    expect(now(act('warrior'))).toEqual([
      [false, 'no lore card but the Golem Hearth'],
      [true, 'theirs to choose, with 1 Golem to scrap'],
    ])
    expect(now(lore(act('warrior', 'seeker'), 'yellow', GATE_PORTS))).toEqual([
      [true, 'theirs to choose, with 2 Golems and 1 lore card to scrap'],
      [true, 'theirs to choose, with 2 Golems to scrap'],
    ])
  })
})

describe('the grand ambitions, chosen at the end of a chapter', () => {
  it('asks for the lore card and then the Golem, pays both, and goes on to the next chapter', () => {
    const before = lore(act('warrior'), 'yellow', GATE_PORTS, CLAIMS_OF_NOBILITY)
    const first = score(before)
    expect(askedOf(first)).toBe('yellow')
    expect(labels(first)).toEqual(['Scrap Gate Ports', 'Scrap Claims of Nobility', NO_LORE])
    expect(prompt(first)).toBe(
      'You have a Golem, so you may scrap 1 of your lore cards, out of the game. Chapter 2 pays 3 Power for one grand ambition, and 8 for both',
    )
    expect(grandChoosing(first.state)).toBe(true)
    const second = chose(first, 'Scrap Gate Ports')
    expect(second.state.lores['yellow']).toEqual([GOLEM_HEARTH, CLAIMS_OF_NOBILITY])
    expect(locationOf(second.state.courtCards, GATE_PORTS)).toBe(COURT_SCRAP)
    expect(second.state.power['yellow']).toBe(0)
    expect(labels(second)).toEqual(['Scrap the Awake Warrior Golem on the Golem Hearth', NO_GOLEM])

    // The one Golem was had as the lore card went, and may go after it.
    const { state } = chose(second, 'Scrap the Awake Warrior Golem on the Golem Hearth')
    expect(ended(state)).toBe(true)
    expect(grandChoosing(state)).toBe(false)
    expect(state.power['yellow']).toBe(8)
    expect(golemsInPlay(state)).toEqual([])
    expect(isAwake(state, golemToken('warrior'))).toBe(false)
    expect(grandLine(state)).toBe('yellow fulfilled both grand ambitions for 8 Power: scrapped Gate Ports, and scrapped the Warrior Golem')
    expect(grandResults(state).map(({ faction, power, tests }) => [faction, power, tests.map((t) => t.met)])).toEqual([['yellow', 8, [true, true]]])
  })

  it('pays for one, or for neither, as each is declined', () => {
    const before = lore(act('warrior', 'seeker'), 'yellow', GATE_PORTS)
    const one = chose(chose(score(before), NO_LORE), 'Scrap the Awake Seeker Golem on the Golem Hearth').state
    expect(one.power['yellow']).toBe(3)
    expect(grandLine(one)).toBe('yellow fulfilled one grand ambition for 3 Power: scrapped the Seeker Golem. Not the other: scrapped no lore card')
    const other = chose(chose(score(before), 'Scrap Gate Ports'), NO_GOLEM).state
    expect([other.power['yellow'], golemsHeld(other, 'yellow').length]).toEqual([3, 2])
    const none = chose(chose(score(before), NO_LORE), NO_GOLEM).state
    expect(none.power['yellow']).toBe(0)
    expect(grandLine(none)).toBe('yellow fulfilled neither grand ambition: scrapped no lore card, and scrapped no Golem')
    expect(hasLore(none, 'yellow', GATE_PORTS)).toBe(true)
  })

  it('asks nothing with no Golem, and nothing of the Golem Hearth', () => {
    const bare = score(lore(act(), 'yellow', GATE_PORTS))
    expect(ended(bare.state)).toBe(true)
    expect(grandLine(bare.state)).toBe('yellow fulfilled neither grand ambition: no Golem')
    const hearth = score(act('harvester'))
    expect(labels(hearth)).toEqual(['Scrap the Awake Harvester Golem on the Golem Hearth', NO_GOLEM])
  })

  it('may be fulfilled again in the next chapter', () => {
    const before = lore(act('warrior', 'seeker'), 'yellow', GATE_PORTS, CLAIMS_OF_NOBILITY)
    const once = chose(chose(score(before), 'Scrap Gate Ports'), 'Scrap the Awake Warrior Golem on the Golem Hearth').state
    const again = score({ ...once, chapter: 3 })
    expect(labels(again)).toEqual(['Scrap Claims of Nobility', NO_LORE])
    const done = chose(chose(again, 'Scrap Claims of Nobility'), 'Scrap the Awake Seeker Golem on the Golem Hearth').state
    expect(done.power['yellow']).toBe(8 + 14)
  })

  it('counts a Golem in a slot or on Ancient Holdings, and does not say which a Sleeping one is', () => {
    let state = lore(act('warrior', 'seeker', 'protector', 'harvester'), 'yellow', ANCIENT_HOLDINGS)
    state = token(state, golemToken('warrior'), ResourceSlot.citySlot('yellow', 0))
    state = token(state, golemToken('seeker'), holding)
    for (const kind of ['warrior', 'protector', 'harvester'] as const) state = setAwake(state, golemToken(kind), false)
    expect(labels(chose(score(state), NO_LORE))).toEqual([
      'Scrap the Awake Seeker Golem on Ancient Holdings',
      'Scrap a Sleeping Golem in your 3-key slot',
      'Scrap a Sleeping Golem on the Golem Hearth (2 there)',
      NO_GOLEM,
    ])
  })

  it('comes after the declared ambitions are scored, so the scoring still counts the lore card', () => {
    // Two Relics, one on Ancient Holdings, are first in Keeper.
    let state = declared(lore(act('warrior'), 'yellow', ANCIENT_HOLDINGS), 'Keeper')
    state = resource(resource(state, 'Relic', holding), 'Relic', ResourceSlot.citySlot('yellow', 0))
    state = resource(state, 'Relic', ResourceSlot.citySlot('blue', 0))
    const first = score(state)
    expect(first.state.ambitionWins.map((w) => [w.faction, w.ambition])).toEqual([['yellow', 'Keeper']])
    expect(first.state.power['yellow']).toBe(5)
    expect(chose(chose(first, 'Scrap Ancient Holdings'), NO_GOLEM).state.power['yellow']).toBe(5 + 3)
  })

  it("is the Caretaker's alone, and is refused at any other time", () => {
    const state = lore(act('warrior'), 'yellow', GATE_PORTS)
    const answer = { type: 'campaign/consume-lore', faction: 'yellow', card: GATE_PORTS, then: STOP }
    expect(() => run(state, answer)).toThrow(/no grand ambition to choose/)
    const open = score(state).state
    expect(() => run(open, { ...answer, faction: 'red' })).toThrow(/no grand ambition to choose/)
    expect(() => run(open, { ...answer, card: GOLEM_HEARTH })).toThrow(/cannot scrap/)
    expect(() => run(open, { type: 'campaign/silence-golem', faction: 'yellow', golem: golemToken('seeker'), then: STOP })).toThrow(/has no/)
  })
})

describe('a lore card scrapped, and what it leaves', () => {
  const scrapping = (state: GameState, name: string): RuleResult => chose(score(state), `Scrap ${name}`)

  it('is out of the lore deck too', () => {
    const { state } = scrapping(lore(act('warrior'), 'yellow', GATE_PORTS), 'Gate Ports')
    expect(loreDeck(state)).not.toContain(GATE_PORTS)
    expect(loreToConsume(state, 'yellow')).toEqual([])
  })

  it('sends the resources on Ancient Holdings, the Pirate Hoard and the Well of Empathy to the supply', () => {
    const base = lore(act('warrior'), 'yellow', ANCIENT_HOLDINGS, PIRATE_HOARD, WELL_OF_EMPATHY)
    const cases = [
      ['Ancient Holdings', holding, ['Weapon']],
      ['Pirate Hoard', HOARD, ['Fuel', 'Relic']],
      ['Well of Empathy', WELL, ['Psionic', 'Psionic']],
    ] as const
    for (const [name, on, goods] of cases) {
      const before = goods.reduce<GameState>((s, r) => resource(s, r, on), base)
      const after = scrapping(before, name).state
      expect(contentsOf(after.resources, on), name).toEqual([])
      for (const r of new Set(goods)) expect(supplied(after, r), name).toBe(supplied(base, r))
      expect(after.log, name).toContain(`${name} had ${goods.join(' and ')} on it, back to the supply`)
    }
  })

  it('discards a Golem on Ancient Holdings to a Rival, Sleeping, before the Golem is asked for', () => {
    const before = token(lore(act('warrior', 'seeker'), 'yellow', ANCIENT_HOLDINGS), golemToken('warrior'), holding)
    const placing = scrapping(before, 'Ancient Holdings')
    expect(labels(placing)).toEqual(['Give it to red', 'Give it to blue', 'Give it to white'])
    // Blue sees to where it goes, as with anything they gain, and the scoring goes on.
    const second = chose(chose(placing, 'Give it to blue'), 'Done')
    expect(golemsHeld(second.state, 'blue')).toEqual([golemToken('warrior')])
    expect(isAwake(second.state, golemToken('warrior'))).toBe(false)
    expect(labels(second)).toEqual(['Scrap the Awake Seeker Golem on the Golem Hearth', NO_GOLEM])
  })

  it('brings that Golem back to the Hearth where no Rival has room, still theirs to scrap', () => {
    let before = token(lore(act('warrior'), 'yellow', ANCIENT_HOLDINGS), golemToken('warrior'), holding)
    // No city of a Rival's is on the map, so each has 2 slots: all full.
    const goods: readonly Resource[] = ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic', 'Material']
    for (const [i, r] of goods.entries()) before = resource(before, r, ResourceSlot.citySlot((['red', 'blue', 'white'] as const)[i % 3]!, Math.floor(i / 3)))
    const second = scrapping(before, 'Ancient Holdings')
    expect(labels(second)).toEqual(['Scrap a Sleeping Golem on the Golem Hearth', NO_GOLEM])
    const { state } = chose(second, 'Scrap a Sleeping Golem on the Golem Hearth')
    expect(state.power['yellow']).toBe(8)
    expect(golemsInPlay(state)).toEqual([])
  })

  it('leaves the cities at gates with no type, taxed for nothing, once Gate Stations is gone', () => {
    let before = put(put(lore(act('warrior'), 'yellow', GATE_STATIONS), 'yellow', 'City', GATE), 'yellow', 'City', HOME)
    before = put(before, 'yellow', 'Ship', GATE)
    const taxes = (state: GameState): unknown[] =>
      actions(run({ ...state, current: 'yellow' }, { type: 'action/take', faction: 'yellow', action: 'Tax', then: STOP }))
        .filter((a) => a.type === 'action/tax-city')
        .map((a) => a['label'])
    const type = systemInfo(HOME).resource!
    expect(gateCityTypes(before, GATE)).toEqual([type])
    expect(taxes(before)).toContain(`Tax ${GATE} (+${type}, Gate Stations)`)

    const after = scrapping(before, 'Gate Stations').state
    expect(gateCityTypes(after, GATE)).toEqual([])
    expect(taxes(after)).toContain(`Tax ${GATE} (no type — nothing gained)`)
    // A game nobody has scrapped it in offers no such tax: the card is only not held.
    expect(taxes({ ...before, lores: {} })).toEqual([`Tax ${HOME} (+${type})`])
  })

  it('lets a starport at a gate still build once Gate Ports is gone', () => {
    const before = put(lore(act('warrior'), 'yellow', GATE_PORTS), 'yellow', 'Starport', GATE)
    const { state } = scrapping(before, 'Gate Ports')
    const builds = run({ ...state, current: 'yellow' }, { type: 'action/take', faction: 'yellow', action: 'Build', then: STOP })
    expect(actions(builds).some((a) => a['piece'] === 'Ship' && a['system'] === GATE)).toBe(true)
    expect(canCatapult(state, 'yellow', GATE, '3-Gate')).toBe(true)
  })

  it("keeps Green Vault's resources as Captives, frozen no longer", () => {
    const captives = Location.captives('yellow')
    const before = resource(lore(act('warrior'), 'yellow', GREEN_VAULT), 'Material', captives)
    const { state } = scrapping(before, 'Green Vault')
    expect(contentsOf(state.resources, captives)).toHaveLength(1)
    expect(state.hooks.alsoStealable?.(before, 'yellow')).toHaveLength(1)
    expect(state.hooks.alsoStealable?.(state, 'yellow')).toBeUndefined()
  })

  it('sends the pieces on Blight Hunger home in the same scoring', () => {
    let before = lore(act('warrior'), 'yellow', BLIGHT_HUNGER)
    const figures = before.figures.contents.has(ON_BLIGHT_HUNGER) ? before.figures : register(before.figures, ON_BLIGHT_HUNGER)
    const ship = contentsOf(figures, Location.reserve('blue')).find((id) => parseFigureId(id).piece === 'Ship')!
    before = { ...before, figures: move(figures, ship, ON_BLIGHT_HUNGER) }
    const { state } = chose(scrapping(before, 'Blight Hunger'), NO_GOLEM)
    expect(contentsOf(state.figures, ON_BLIGHT_HUNGER)).toEqual([])
    expect(locationOf(state.figures, ship)).toBe(Location.reserve('blue'))
  })
})

describe('a Golem scrapped, and its Unstable card', () => {
  const scrapped = (state: GameState): GameState => chose(score(state), 'Scrap the Awake Seeker Golem on the Golem Hearth').state

  it('takes the card out of the Court row, with the agents home and the slot refilled', () => {
    const before = agents(row(act('seeker'), 2, 'f05-09'), 'blue', 2, 2)
    const home = agentsHome(before, 'blue')
    const state = scrapped(before)
    expect(locationOf(state.courtCards, 'f05-09')).toBe(COURT_SCRAP)
    expect(cardAt(state, 2)).not.toBe('f05-09')
    expect(agentsHome(state, 'blue')).toBe(home + 2)
    expect(state.log).toContain('Unstable Seeker was scrapped, as the Seeker Golem is not in play')
  })

  it('takes it out of the deck or the discard, and leaves the cards of the others', () => {
    for (const from of [CourtPile.deck(), CourtPile.discard()]) {
      const before = pile(pile(act('seeker', 'warrior'), 'f05-09', from), 'f05-11', from)
      const state = scrapped(before)
      expect(locationOf(state.courtCards, 'f05-09')).toBe(COURT_SCRAP)
      expect(locationOf(state.courtCards, 'f05-11')).toBe(from)
    }
  })

  it('says nothing of a card that is not in the game', () => {
    const before = act('seeker')
    if (before.courtCards.at.has('f05-09')) throw new Error('the card is in the Court already')
    expect(scrapped(before).log.some((l) => l.includes('Unstable'))).toBe(false)
  })
})

describe('Golems Sate Their Appetite', () => {
  const sate = (state: GameState): RuleResult => run(state, { type: 'campaign/golems-appetite', then: STOP })
  const PAID = 'Golems Sate Their Appetite'
  const inSlots = (state: GameState, f: FactionId, ...kinds: GolemKind[]): GameState =>
    kinds.reduce((s, kind, i) => token(s, golemToken(kind), ResourceSlot.citySlot(f, i)), state)

  it('is Edict 10, before Judge Sets Agenda, and is resolved only while it is in force', () => {
    const before = guild(act('warrior'), 'yellow', 'bc10')
    const { edicts } = campaignState(before)
    const first = (state: GameState): RuleResult => performEdicts(state, { type: 'campaign/edicts', then: STOP })
    const steps = (state: GameState): string[] => {
      const next = first(state).continue
      let step = next.kind === 'then' ? next.action : undefined
      const names: string[] = []
      for (; step !== undefined && step.type !== 'test/stop'; step = step['then'] as Action | undefined) names.push(step.type)
      return names
    }
    const judged = withCampaignState(before, { edicts: [JUDGE_SETS_AGENDA, ...(edicts ?? [])] })
    expect(steps(judged)).toEqual(['campaign/imperial-reach', 'campaign/golems-appetite', 'campaign/judge-sets-agenda'])
    expect(steps(table())).toEqual(['campaign/imperial-reach'])
  })

  it('has each player in turn choose a Guild card for each Awake Golem, protected ones too', () => {
    let before = inSlots(act('warrior', 'seeker', 'protector'), 'red', 'warrior')
    before = guild(guild(before, 'red', 'bc10', 'bc11'), 'yellow', LIBRARIANS, 'bc12', 'bc13')
    const first = sate(before)
    expect([askedOf(first), labels(first)]).toEqual(['red', [`Scrap ${courtCard('bc10').name}`, 'Scrap Arms Union']])
    expect(first.state.log.at(-1)).toBe(`${PAID}: red has 1 Awake Golem and yellow has 2 Awake Golems, and each scraps as many Guild cards`)
    const second = chose(first, 'Scrap Arms Union')
    expect(askedOf(second)).toBe('yellow')
    expect(prompt(second)).toBe(`${PAID}: scrap 2 of your Guild cards, protected ones too, for your Awake Golems`)
    const third = chose(second, 'Scrap Librarians')
    expect(prompt(third)).toBe(`${PAID}: scrap 1 of your Guild cards, protected ones too, for your Awake Golems`)
    const done = chose(third, `Scrap ${courtCard('bc13').name}`)
    expect(stopped(done)).toBe(true)
    expect(securedCards(done.state, 'red')).toEqual(['bc10'])
    expect(securedCards(done.state, 'yellow')).toEqual(['bc12'])
    for (const id of ['bc11', LIBRARIANS, 'bc13']) expect(locationOf(done.state.courtCards, id), id).toBe(COURT_SCRAP)
  })

  it('takes from the Court for each Golem a player has no Guild card left for, with every agent on it', () => {
    let before = guild(act('warrior', 'seeker', 'protector'), 'yellow', 'bc10')
    before = agents(agents(agents(before, 'blue', 2, 2), 'yellow', 2), 'white', 4)
    const [second, fourth] = [cardAt(before, 2), cardAt(before, 4)]
    const home = agentsHome(before, 'blue')
    const { state } = sate(before)
    expect(securedCards(state, 'yellow')).toEqual([])
    for (const id of ['bc10', second, fourth]) expect(locationOf(state.courtCards, id), id).toBe(COURT_SCRAP)
    // Scrapped, not sent home, and both slots are full again.
    expect(agentsHome(state, 'blue')).toBe(home)
    expect(contentsOf(state.figures, Location.scrap())).toHaveLength(4)
    expect([cardAt(state, 2), cardAt(state, 4)].every((id) => id !== undefined)).toBe(true)
    expect(contentsOf(state.figures, Location.court(2))).toEqual([])
    expect(state.log).toContain(`${PAID}: yellow has 3 Awake Golems, and scraps a Guild card for each`)
    expect(state.log).toContain(
      `${PAID}: yellow has no Guild card, so ${courtCard(second).name} was scrapped from the Court with 1 agent of yellow's and 2 agents of blue's on it`,
    )
  })

  it('passes over a Court card that is no Guild card, and scraps nothing with no agents there', () => {
    const vox = agents(row(act('warrior'), 1, 'cc11'), 'red', 1)
    const { state } = sate(vox)
    expect(cardAt(state, 1)).toBe('cc11')
    expect(state.log).toContain(`${PAID}: yellow has no Guild card, and no Guild card in the Court has agents on it, so nothing is scrapped`)
  })

  it('takes nothing for a Sleeping Golem, and then wakes them all', () => {
    const before = setAwake(guild(act('warrior'), 'yellow', 'bc10'), golemToken('warrior'), false)
    const { state } = sate(before)
    expect(securedCards(state, 'yellow')).toEqual(['bc10'])
    expect(isAwake(state, golemToken('warrior'))).toBe(true)
    expect(said(before, state)).toEqual([`${PAID}: no player has an Awake Golem`, `${PAID}: Warrior Golem woke`])
  })

  it('sends what a scrapped Merchant League or Arsenal Keepers has on it to the supply', () => {
    for (const [card, on, r] of [[MERCHANT_LEAGUE, LEAGUE, 'Fuel'], [ARSENAL_KEEPERS, ARSENAL, 'Weapon']] as const) {
      const base = guild(act('warrior'), 'yellow', card)
      const { state } = sate(resource(base, r, on))
      expect(locationOf(state.courtCards, card)).toBe(COURT_SCRAP)
      expect(contentsOf(state.resources, on)).toEqual([])
      expect(supplied(state, r)).toBe(supplied(base, r))
    }
  })

  it('refuses a card its player does not hold', () => {
    const state = act('warrior')
    expect(() => run(state, { type: 'campaign/sate-guild', faction: 'yellow', card: 'bc10', owing: [], then: STOP })).toThrow(/holds no/)
  })
})

describe('Golem Worship', () => {
  /** The Crisis on its own: the Court's Crises for the one slot. */
  const crisis = (state: GameState): RuleResult =>
    readOn(run(rolled(state), { type: 'campaign/court-crises', slots: [1], then: STOP }), registry)
  const through = (r: RuleResult): RuleResult => readOn(r, registry)
  const secure = (state: GameState): RuleResult =>
    run({ ...agents(row(state, 1, 'f05-18'), 'red', 1), current: 'red' }, { type: 'action/secure', faction: 'red', slot: 1, then: STOP })

  it('is three cards, the other two printings of the first, each with a Crisis', () => {
    expect(['f05-17', 'f05-18', 'f05-19'].map((id) => [courtCard(id).name, courtCard(id).kind])).toEqual(Array(3).fill(['Golem Worship', 'vox']))
  })

  it('returns a city of each player who has a Golem as it begins, and is buried', () => {
    let before = row(act('warrior', 'seeker'), 1, 'f05-17')
    before = token(before, golemToken('seeker'), ResourceSlot.citySlot('red', 0))
    before = put(put(put(before, 'red', 'City', HOME, 1, true), 'yellow', 'City', '3-Arrow'), 'yellow', 'City', '4-Arrow')
    before = put(before, 'blue', 'City', '5-Arrow')
    const asked = crisis(before)
    // Red has one city, which is not a choice.
    expect(citiesAt(asked.state, 'red', HOME)).toBe(0)
    expect(asked.state.damaged).toEqual([])
    expect([askedOf(asked), labels(asked)]).toEqual(['yellow', ['Return your city in 3-Arrow', 'Return your city in 4-Arrow']])
    const { state } = through(chose(asked, 'Return your city in 4-Arrow'))
    expect(['3-Arrow', '4-Arrow'].map((s) => citiesAt(state, 'yellow', s))).toEqual([1, 0])
    expect(citiesAt(state, 'blue', '5-Arrow')).toBe(1)
    expect(contentsOf(state.courtCards, CourtPile.deck()).at(-1)).toBe('f05-17')
  })

  it('takes no city of a player with none, or with no Golem', () => {
    const { state } = through(crisis(row(act('warrior'), 1, 'f05-17')))
    expect(state.log).toContain('Golem Worship: yellow has no city to return')
    const none = through(crisis(row(act(), 1, 'f05-17'))).state
    expect(none.log).toContain('Golem Worship: a crisis, and no player has a Golem')
  })

  it('does not reach a player a Golem comes to as the cities go home', () => {
    // Red's Golem is in the slot that their one city covers as it comes home, and their others are
    // full. They discard it, to a Rival, who returns no city for it.
    let before = row(act('seeker'), 1, 'f05-17')
    const [mine, ...others] = planets(before) as [SystemId, ...SystemId[]]
    const bare = slotsOf(before, 'red').length
    before = put(before, 'red', 'City', mine)
    for (const s of others.slice(0, 2)) before = put(before, 'blue', 'City', s)
    const slots = slotsOf(before, 'red')
    expect(slots).toHaveLength(bare + 1)
    before = token(before, golemToken('seeker'), slots.at(-1)!)
    for (const slot of slots.slice(0, -1)) before = resource(before, 'Material', slot)

    const covered = crisis(before)
    expect([askedOf(covered), citiesAt(covered.state, 'red', mine)]).toEqual(['red', 0])
    let r = chose(covered, 'Discard the Golem')
    if (labels(r).includes('Give it to blue')) r = chose(r, 'Give it to blue')
    while (labels(r).includes('Done')) r = chose(r, 'Done')
    r = through(r)
    expect(stopped(r)).toBe(true)
    expect(golemsHeld(r.state, 'red')).toEqual([])
    expect(r.state.log.filter((l) => l.startsWith('Golem Worship: ') && l.includes('returned their city'))).toHaveLength(1)
    expect(golemsHeld(r.state, 'blue')).toEqual([golemToken('seeker')])
    expect(others.slice(0, 2).map((s) => citiesAt(r.state, 'blue', s))).toEqual([1, 1])
  })

  it("takes any Golem as it is secured, a Rival's or one of the taker's own, flips it Awake and is discarded", () => {
    let before = act('warrior', 'seeker', 'protector')
    before = token(before, golemToken('protector'), ResourceSlot.citySlot('red', 0))
    for (const kind of ['seeker', 'protector'] as const) before = setAwake(before, golemToken(kind), false)
    const asked = secure(before)
    expect(labels(asked)).toEqual(['Wake your own Sleeping Golem', "Take yellow's Awake Warrior Golem", "Take yellow's Sleeping Golem"])
    const taken = chose(asked, "Take yellow's Sleeping Golem")
    expect([...golemsHeld(taken.state, 'red')].sort()).toEqual([golemToken('protector'), golemToken('seeker')])
    expect(isAwake(taken.state, golemToken('seeker'))).toBe(true)
    expect(locationOf(taken.state.courtCards, 'f05-18')).toBe(CourtPile.discard())
    const own = chose(asked, 'Wake your own Sleeping Golem').state
    expect(isAwake(own, golemToken('protector'))).toBe(true)
    expect(golemsHeld(own, 'yellow')).toHaveLength(2)
  })

  it('may be left alone by a player who has an Awake Golem, and asks nothing with none in play', () => {
    const before = token(act('warrior', 'seeker'), golemToken('warrior'), ResourceSlot.citySlot('red', 0))
    expect(labels(secure(before))).toEqual(["Take yellow's Awake Seeker Golem", 'Choose your own Awake Golem: nothing changes'])
    const none = secure(act())
    expect(none.state.log).toContain('Golem Worship: no Golem is in play')
    expect(locationOf(none.state.courtCards, 'f05-18')).toBe(CourtPile.discard())
  })

  it('has a taker with full slots make room', () => {
    let before = act('warrior')
    for (const [i, r] of (['Material', 'Fuel'] as const).entries()) before = resource(before, r, ResourceSlot.citySlot('red', i))
    const asked = secure(before)
    expect(askedOf(asked)).toBe('red')
    expect(actions(asked)[0]!.type).toMatch(/arrange/)
    expect(locationOf(asked.state.resources, golemToken('warrior'))).toBe(ResourceSlot.overflow('red'))
  })

  it('lists the cities on the map and on a Flagship board', () => {
    const state = put(act(), 'yellow', 'City', HOME)
    expect(loyalCities(state, 'yellow').map(({ system, place: at }) => [system, at])).toEqual([[HOME, `in ${HOME}`]])
  })
})

describe("the Act II Resolution card's two sides", () => {
  it('puts the three Golem Worship in the Court deck, or scraps them and returns the discarded Unstable cards', () => {
    for (const completed of [true, false]) {
      const base = pile(table(), 'f05-08', CourtPile.discard())
      const state = withCampaignState({ ...base, act: 2 }, { objectives: { yellow: completed ? 0 : 3 } })
      const after = resolveFate(state, 'yellow')
      const at = ['f05-17', 'f05-18', 'f05-19'].map((id) => locationOf(after.courtCards, id))
      expect(at).toEqual(Array(3).fill(completed ? CourtPile.deck() : COURT_SCRAP))
      expect(locationOf(after.courtCards, 'f05-08')).toBe(completed ? CourtPile.discard() : CourtPile.deck())
    }
  })
})
