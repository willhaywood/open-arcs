/**
 * The cards the Warden's Act II Resolution card carries into Act III (`warden-cards.ts`), PR L8 of
 * docs/30: Warden's Levy, the ships it takes, the hits they take first and where they go, and the
 * limit on them; Feast Day, the harm it bars, its Crisis and the Seat it takes when secured; and
 * the two printings of the base game's Skirmishers and Sworn Guardians.
 */

import {
  CourtPile,
  FEAST_DAY,
  Location,
  RAILGUN_ARRAYS,
  ResourceSlot,
  SKIRMISHERS,
  SWORN_GUARDIANS,
  UNHANDLED,
  WARDENS_LEVY,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  gain,
  isResourceToken,
  locationOf,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  recordRulesVersion,
  register,
  slotsOf,
  startGame,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  COURT_SCRAP,
  DEAD_LIVE,
  LORD_TITLES,
  ON_WARDENS_LEVY,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  feastSeats,
  gainFlagship,
  leviable,
  lordOf,
  onWardensLevy,
  withCampaignState,
} from '../src/index.js'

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
const stopped = (r: RuleResult): boolean => actions(r)[0]?.type === 'test/stop'
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)

function answered(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${labels(r).join(' | ')}`)
  return applyExternal(r, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => answered(r, (a) => a['label'] === label)

/** Act III with red the Warden, no piece on the map and no Guild card or resource held. */
function table(): GameState {
  let r: RuleResult = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, where] of r.state.resources.at) {
    if (isResourceToken(id) && !where.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  let state: GameState = {
    ...r.state,
    figures,
    resources,
    courtCards,
    damaged: [],
    act: 3,
    chapter: 1,
    declared: [],
    lores: {},
    outraged: {},
    initiativeOrder: SEATS,
    current: 'red',
    ruleChain: [...r.state.ruleChain, 'test-terminal'],
  }
  for (const [i, card] of ['bc01', 'bc02', 'bc07', 'bc09'].entries()) state = row(state, i + 1, card)
  return withCampaignState(state, {
    fates: { ...campaignState(state).fates, red: 'warden', yellow: 'overlord' },
    objectives: {},
    regents: [],
    firstRegent: undefined,
    seats: {},
  })
}

/** A Court card in a pile, from wherever it is or isn't. */
function to(state: GameState, pile: string, card: string): GameState {
  const held = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  return { ...state, courtCards: held.at.has(card) ? move(held, card, pile) : place(held, [card], pile) }
}
function row(state: GameState, slot: number, card: string): GameState {
  let { courtCards } = state
  for (const id of [...contentsOf(courtCards, CourtPile.slot(slot))]) courtCards = move(courtCards, id, CourtPile.deck())
  return to({ ...state, courtCards }, CourtPile.slot(slot), card)
}

/** `n` pieces of a color from its supply somewhere, damaged if asked. */
function put(state: GameState, color: ColorId, piece: string, where: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  if (ids.length < n) throw new Error(`the supply has ${ids.length} ${color} ${piece}, and ${n} are wanted`)
  let figures = state.figures.contents.has(where) ? state.figures : register(state.figures, where)
  for (const id of ids) figures = move(figures, id, where)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const on = (s: SystemId): string => Location.system(s)
const count = (state: GameState, where: string, color: ColorId, piece: string): number =>
  state.figures.contents.has(where) ? contentsOf(state.figures, where).filter((id) => id.startsWith(`${color}/${piece}/`)).length : 0
const cityIn = (state: GameState, color: ColorId, s: SystemId): string =>
  contentsOf(state.figures, on(s)).find((id) => id.startsWith(`${color}/City/`))!

const SEAT = '2-Arrow'
const BESIDE = '2-Crescent'
const THIRD = '2-Hex'

/** A player Lord of a cluster, from a city in a planet of it. */
function lord(state: GameState, color: FactionId, s: SystemId): GameState {
  const next = put(state, color, 'City', on(s))
  return withCampaignState(next, { seats: { ...campaignState(next).seats, [systemInfo(s).cluster]: cityIn(next, color, s) } })
}

/** Red with Warden's Levy, Lord of cluster 2 with yellow and blue their Vassals, and of 3 with yellow. */
function levying(): GameState {
  let state = lord(lord(table(), 'red', SEAT), 'red', '3-Arrow')
  state = put(put(put(state, 'yellow', 'City', on(BESIDE)), 'blue', 'City', on(THIRD)), 'yellow', 'City', on('3-Crescent'))
  return { ...state, lores: { red: [WARDENS_LEVY] } }
}
/** Ships of a player's put on the card, as Levy leaves them. */
const levied = (state: GameState, color: FactionId, n = 1, damaged = false): GameState => put(state, color, 'Ship', ON_WARDENS_LEVY, n, damaged)

/** `by`'s battle with `enemy` in `s`, its dice already rolled: "Assault" 2 is two hits and a self-hit. */
function battle(state: GameState, by: FactionId, enemy: ColorId, s: SystemId, faces: readonly { die: string; face: number }[]): RuleResult {
  const of = (die: string): number => faces.filter((f) => f.die === die).length
  const pool = { skirmish: of('Skirmish'), assault: of('Assault'), raid: of('Raid') }
  const action = { type: 'battle/reroll', faction: by, system: s, enemy, pool, rolls: faces, indices: [], then: STOP, used: [] }
  return run({ ...state, current: by }, action)
}
const hits = (r: RuleResult): Action[] => actions(r).filter((a) => a.type === 'battle/hit')

describe("Warden's Levy", () => {
  const tax = (state: GameState): RuleResult => run(state, { type: 'action/take', faction: 'red', action: 'Tax', then: STOP })
  const levy = (state: GameState): RuleResult => answered(tax(state), (a) => a['alt'] === 'levy')

  it("takes a ship from a Vassal's supply as a Tax, up to one for each Fief they are a Vassal in", () => {
    const state = levying()
    expect(leviable(state, 'red')).toEqual(['yellow', 'blue'])
    const r = levy(state)
    expect([askedOf(r), labels(r)]).toEqual(['red', ["Levy a ship of yellow's", "Levy a ship of blue's", 'Cancel']])
    const one = chose(r, "Levy a ship of yellow's")
    expect(count(one.state, ON_WARDENS_LEVY, 'yellow', 'Ship')).toBe(1)
    expect(count(one.state, Location.reserve('yellow'), 'yellow', 'Ship')).toBe(count(state, Location.reserve('yellow'), 'yellow', 'Ship') - 1)
    expect(stopped(one)).toBe(true)
    // Yellow is their Vassal in two Fiefs, and blue in one.
    expect(leviable(levied(state, 'yellow', 1), 'red')).toEqual(['yellow', 'blue'])
    expect(leviable(levied(state, 'yellow', 2), 'red')).toEqual(['blue'])
    expect(leviable(levied(levied(state, 'yellow', 2), 'blue'), 'red')).toEqual([])
  })

  it('is not offered with no ship to take, and is nobody else’s', () => {
    const offered = (state: GameState): boolean => actions(tax(state)).some((a) => a['alt'] === 'levy')
    expect(offered(levying())).toBe(true)
    expect(offered(levied(levied(levying(), 'yellow', 2), 'blue'))).toBe(false)
    expect(offered({ ...levying(), lores: {} })).toBe(false)
    // A Lord of a Fief with no Vassal.
    expect(offered({ ...lord(table(), 'red', SEAT), lores: { red: [WARDENS_LEVY] } })).toBe(false)
    // No ship of theirs in supply.
    const spent = put({ ...lord(put(table(), 'blue', 'City', on(BESIDE)), 'red', SEAT), lores: { red: [WARDENS_LEVY] } }, 'blue', 'Ship', on('5-Hex'), 15)
    expect(offered(spent)).toBe(false)
  })

  it('gives nothing back to a player who cancels', () => {
    const state = levying()
    const r = chose(levy(state), 'Cancel')
    expect(onWardensLevy(r.state)).toEqual([])
  })

  it('takes the hits on its holder’s attack first, damaged ships before fresh, and then their own ships', () => {
    // Blue's ship in the battle, and white's as the enemy: a self-hit for each Assault face 2 or
    // more.
    const state = put(put(levied(levied(levying(), 'yellow'), 'blue', 1, true), 'red', 'Ship', on('5-Arrow'), 3), 'white', 'Ship', on('5-Arrow'), 3)
    const home = count(state, Location.reserve('blue'), 'blue', 'Ship')
    const faces = [1, 2, 3, 4, 5].map((face) => ({ die: 'Assault', face }))
    let r = battle(state, 'red', 'white', '5-Arrow', faces)
    const self = hits(r)
    expect(self.every((a) => a['phase'] === 'self')).toBe(true)
    // The damaged one is drawn first, and both are on the card.
    expect(self.map((a) => parseFigureId(String(a['target'])).color)).toEqual(['blue', 'yellow'])
    expect(self.map((a) => a['label'])).toEqual(["Destroy blue's Ship on Warden's Levy", "Damage yellow's Ship on Warden's Levy"])
    r = answered(r, (a) => a === self[0])
    expect(count(r.state, Location.reserve('blue'), 'blue', 'Ship')).toBe(home + 1)
    expect(count(r.state, Location.trophies('white'), 'blue', 'Ship')).toBe(0)
    expect(count(r.state, ON_WARDENS_LEVY, 'yellow', 'Ship')).toBe(1)
    // To hit a Vassal's ship there is not to harm them.
    r = answered(r, (action) => action === hits(r)[0])
    expect(r.state.log.filter((l) => l.includes('Feudal Law'))).toEqual([])
  })

  it('leaves the battle to their own ships once it is empty, and is no part of a defense', () => {
    const faces = [1, 2, 3, 4, 5].map((face) => ({ die: 'Assault', face }))
    const field = put(put(levying(), 'red', 'Ship', on('5-Arrow'), 3), 'white', 'Ship', on('5-Arrow'), 3)
    const bare = hits(battle(field, 'red', 'white', '5-Arrow', faces)).map((a) => String(a['target']))
    expect(bare.every((id) => id.startsWith('red/Ship/'))).toBe(true)
    // Red defending: the attacker's self-hits and the hits on red are on the ships that fight.
    let r = battle(levied(field, 'yellow'), 'white', 'red', '5-Arrow', faces)
    for (let i = 0; i < 20 && hits(r).length > 0; i++) {
      expect(hits(r).some((a) => String(a['target']).startsWith('yellow/'))).toBe(false)
      r = answered(r, (a) => a.type === 'battle/hit')
    }
  })

  it("takes Railgun Arrays' volley", () => {
    const state = put(put(levied(levying(), 'yellow'), 'red', 'Ship', on('5-Arrow'), 3), 'white', 'Ship', on('5-Arrow'), 3)
    const armed = { ...state, lores: { ...state.lores, white: [RAILGUN_ARRAYS] } }
    const r = run(armed, { type: 'battle/target', faction: 'red', system: '5-Arrow', enemy: 'white', then: STOP })
    expect(hits(r).map((a) => a['label'])).toEqual(["Damage yellow's Ship on Warden's Levy"])
  })

  it('sends a destroyed ship to its player and not to The Dead Live', () => {
    const state = put(put(levied(levying(), 'yellow', 1, true), 'red', 'Ship', on('5-Arrow'), 3), 'white', 'Ship', on('5-Arrow'), 3)
    const figures = state.figures.contents.has(DEAD_LIVE) ? state.figures : register(state.figures, DEAD_LIVE)
    const passages = { exit: 'Arrow', broken: [] } as never
    const wraith = withCampaignState({ ...state, figures }, { passages })
    const r = battle(wraith, 'red', 'white', '5-Arrow', [{ die: 'Assault', face: 3 }, { die: 'Assault', face: 4 }, { die: 'Assault', face: 5 }])
    const next = answered(r, (a) => String(a['target']).startsWith('yellow/'))
    expect(count(next.state, DEAD_LIVE, 'yellow', 'Ship')).toBe(0)
    expect(count(next.state, ON_WARDENS_LEVY, 'yellow', 'Ship')).toBe(0)
  })

  it('returns the ships over the limit at once, damaged first', () => {
    const state = levied(levied(levying(), 'yellow'), 'yellow', 1, true)
    const hurt = onWardensLevy(state).find((id) => state.damaged.includes(id))!
    // Yellow's city in cluster 3 goes, so they are a Vassal in one Fief.
    const gone = { ...state, figures: move(state.figures, cityIn(state, 'yellow', '3-Crescent'), Location.reserve('yellow')) }
    const r = run(gone, STOP)
    expect(onWardensLevy(r.state)).toHaveLength(1)
    expect([locationOf(r.state.figures, hurt), r.state.damaged.includes(hurt)]).toEqual([Location.reserve('yellow'), false])
    expect(r.state.log.at(-1)).toBe("Warden's Levy: 1 ship of yellow's returned, over 1 for each Fief they are a Vassal in")
    // Not while a battle's hits may be dealt again, and all of them once the Seat goes.
    const roll = { attacker: 'red', defender: 'blue', dice: [] } as unknown as NonNullable<GameState['lastRoll']>
    expect(onWardensLevy(run({ ...gone, lastRoll: roll }, STOP).state)).toHaveLength(2)
    const deposed = withCampaignState(state, { seats: {} })
    expect(onWardensLevy(run(deposed, STOP).state)).toEqual([])
  })
})

describe('Feast Day', () => {
  /** Red Lord of cluster 2, with ships of red's beside yellow's city and ships in and out of the Fief. */
  function feast(card: string | null = FEAST_DAY): GameState {
    let state = lord(table(), 'red', SEAT)
    for (const s of [BESIDE, '3-Arrow']) {
      state = put(put(put(state, 'yellow', 'City', on(s)), 'red', 'Ship', on(s), 3), 'yellow', 'Ship', on(s))
    }
    // And the Empire's, apart from them, as a player cannot be fought beside its ships.
    state = put(put(state, 'red', 'Ship', on(THIRD), 3), 'empire', 'Ship', on(THIRD))
    return card === null ? state : row(state, 1, card)
  }
  /** Who `by` may battle, by system, as the Battle action offers it. */
  function enemies(state: GameState, by: FactionId, s: SystemId): string[] {
    const r = run({ ...state, current: by }, { type: 'action/take', faction: by, action: 'Battle', then: STOP })
    const at = actions(r).find((a) => a.type === 'battle/system' && a['system'] === s)
    if (at === undefined) return []
    return actions(applyExternal(r, at, registry))
      .filter((a) => a['enemy'] !== undefined)
      .map((a) => String(a['enemy']))
  }

  it('keeps players from harming each other in a Fief, with either copy in the Court, and nowhere else', () => {
    const open = feast(null)
    expect(enemies(open, 'red', BESIDE)).toContain('yellow')
    for (const card of [FEAST_DAY, 'f16-14']) {
      expect(enemies(feast(card), 'red', BESIDE)).not.toContain('yellow')
      expect(enemies(feast(card), 'red', '3-Arrow')).toContain('yellow')
    }
  })

  it('leaves the Empire to be fought in a Fief', () => {
    expect(enemies(feast(), 'red', THIRD)).toEqual(enemies(feast(null), 'red', THIRD))
    expect(enemies(feast(), 'red', THIRD)).toContain('empire')
  })

  it('by its Crisis is scrapped with the agents on it, and its place refilled', () => {
    let state = feast()
    for (const f of ['red', 'red', 'blue'] as const) state = put(state, f, 'Agent', Location.court(1))
    const r = readOn(run(rolled(state), { type: 'campaign/court-crises', slots: [1], then: STOP }), registry)
    expect(locationOf(r.state.courtCards, FEAST_DAY)).toBe(COURT_SCRAP)
    expect(contentsOf(r.state.figures, Location.court(1))).toEqual([])
    expect([count(r.state, Location.scrap(), 'red', 'Agent'), count(r.state, Location.scrap(), 'blue', 'Agent')]).toEqual([2, 1])
    expect(contentsOf(r.state.courtCards, CourtPile.slot(1))).toHaveLength(1)
    expect(r.state.log).toContain("Feast Day: a crisis, and it is scrapped with 2 agents of red's and 1 agent of blue's")
  })

  const secured = (state: GameState, by: FactionId): RuleResult =>
    run({ ...put(state, by, 'Agent', Location.court(1)), current: by }, { type: 'action/secure', faction: by, slot: 1, then: STOP })

  it("secured, may put a Loyal city in the place of a Rival's Seat city, damage and Seat and all, and is buried", () => {
    const base = feast()
    const old = cityIn(base, 'red', SEAT)
    const state = { ...base, damaged: [...base.damaged, old] }
    const r = secured(state, 'blue')
    expect([askedOf(r), labels(r)]).toEqual(['blue', ["Replace red's Seat city in 2-Arrow", 'Replace none']])
    const taken = chose(r, "Replace red's Seat city in 2-Arrow")
    const mine = cityIn(taken.state, 'blue', SEAT)
    expect(cityIn(taken.state, 'red', SEAT)).toBeUndefined()
    expect(lordOf(taken.state, 2)).toBe('blue')
    expect([taken.state.damaged.includes(mine), taken.state.damaged.includes(old)]).toEqual([true, false])
    expect(taken.state.log).toContain(`Feast Day: red's city in 2-Arrow became blue's, who is now ${LORD_TITLES[2]!.name}`)
    expect(contentsOf(taken.state.courtCards, CourtPile.deck()).at(-1)).toBe(FEAST_DAY)
    expect(count(taken.state, Location.trophies('blue'), 'red', 'City')).toBe(0)
    const none = chose(r, 'Replace none')
    expect([lordOf(none.state, 2), contentsOf(none.state.courtCards, CourtPile.deck()).at(-1)]).toEqual(['red', FEAST_DAY])
  })

  it('offers no city of their own, none without a city in supply, and none to a player with a Flagship', () => {
    const state = feast()
    expect(feastSeats(state, 'red')).toEqual([])
    expect(stopped(secured(state, 'red'))).toBe(true)
    expect(feastSeats(state, 'blue')).toHaveLength(1)
    const spent = { ...state, figures: contentsOf(state.figures, Location.reserve('blue')).filter((id) => id.startsWith('blue/City/')).reduce((f, id) => move(f, id, on('6-Arrow')), state.figures) }
    expect(feastSeats(spent, 'blue')).toEqual([])
    const aboard = answered(gainFlagship(put(state, 'blue', 'Ship', on('5-Arrow')), 'blue', {}, STOP), () => true).state
    expect(feastSeats(aboard, 'blue')).toEqual([])
  })

  it('settles the slots of the player whose city went, who may have too many resources', () => {
    let state = feast()
    let { resources } = state
    for (let i = 0; i < slotsOf(state, 'red').length; i++) resources = gain(resources, slotsOf(state, 'red'), 'Fuel', ResourceSlot.overflow('red')).tracker
    state = { ...state, resources }
    const r = chose(secured(state, 'blue'), "Replace red's Seat city in 2-Arrow")
    expect(contentsOf(r.state.resources, ResourceSlot.overflow('red'))).toEqual([])
  })
})

describe('the printings the other side carries', () => {
  it('are the base cards', () => {
    expect(['f16-15', 'f16-16'].map((c) => courtCard(c).name)).toEqual(['Skirmishers', 'Sworn Guardians'])
    expect(['f16-15', 'f16-16'].map((c) => courtCard(c).printingOf)).toEqual([SKIRMISHERS, SWORN_GUARDIANS])
  })

  it('give a reroll for each copy of Skirmishers held', () => {
    const field = put(put(table(), 'red', 'Ship', on('5-Arrow'), 3), 'white', 'Ship', on('5-Arrow'), 3)
    const asked = (state: GameState): number => {
      const armed = { ...state, resources: gain(state.resources, slotsOf(state, 'red'), 'Weapon', ResourceSlot.overflow('red')).tracker }
      let r = battle(armed, 'red', 'white', '5-Arrow', [{ die: 'Skirmish', face: 4 }, { die: 'Skirmish', face: 5 }])
      let n = 0
      while (actions(r).some((a) => a.type === 'battle/reroll')) {
        n += 1
        r = answered(r, (a) => a.type === 'battle/reroll' && (a['indices'] as readonly number[]).length === 0)
      }
      return n
    }
    const held = CourtPile.secured('red')
    expect(asked(field)).toBe(0)
    expect(asked(to(field, held, 'f16-15'))).toBe(1)
    expect(asked(to(to(field, held, 'f16-15'), held, SKIRMISHERS))).toBe(2)
  })

  it('guard a raid as Sworn Guardians does, and the one held is the one taken', () => {
    let state = put(put(put(table(), 'red', 'Ship', on('5-Arrow'), 3), 'yellow', 'City', on('5-Arrow')), 'yellow', 'Ship', on('5-Arrow'))
    state = { ...state, resources: gain(state.resources, slotsOf(state, 'yellow'), 'Relic', ResourceSlot.overflow('yellow')).tracker }
    state = to(state, CourtPile.secured('yellow'), 'f16-16')
    // Raid dice, by every face, for the first roll with a key.
    const raids = [0, 1, 2, 3, 4, 5].map((face) => {
      let r = battle(state, 'red', 'yellow', '5-Arrow', [{ die: 'Raid', face: face + 1 }, { die: 'Raid', face: face + 1 }])
      for (let i = 0; i < 20 && !stopped(r) && !actions(r).some((a) => a.type === 'battle/raid-take'); i++) {
        r = answered(r, (a) => a.type === 'battle/hit' || a.type === 'battle/finish')
      }
      return r
    })
    const raid = raids.find((r) => actions(r).some((a) => a.type === 'battle/raid-take'))!
    const takes = actions(raid).filter((a) => a.type === 'battle/raid-take')
    expect(takes.map((a) => [a['kind'], a['target']])).toEqual([['guardians', 'f16-16']])
    const after = applyExternal(raid, takes[0]!, registry).state
    expect(contentsOf(after.courtCards, CourtPile.deck()).at(-1)).toBe('f16-16')
  })
})
