/**
 * The rest of slice 1: Imperial ships in a battle, repairs, Free starports, the raid on the Free
 * States and the two-player ambition tokens (campaign rulebook p5, p10-11 and p15; law 16).
 *
 * Positions are set up by hand on an emptied planet, and each rule is driven through the base
 * action it changes — the battle's target, hit and settle steps, the Repair and Build menus, a
 * move — so what is tested is the rule as the game reaches it.
 */

import {
  Location,
  RESOURCES,
  ResourceSlot,
  advance,
  applyExternal,
  battleFleet,
  canBattle,
  connected,
  contentsOf,
  countResource,
  gain,
  heldTokens,
  interceptionRisk,
  move,
  parseFigureId,
  parseResourceToken,
  phantomHolding,
  planetResource,
  rng,
  rules,
  slotsOf,
  startGame,
  supplyOf,
  system,
  AMBITIONS,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '../src/index.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' } as const

function afterSetup(seed: number, players = 4): RuleResult {
  let r = startGame(campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players)) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r
}

type Color = 'red' | 'yellow' | 'empire' | 'free' | 'blights'

const at = (state: GameState, color: string, s: SystemId, piece?: string): string[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && (piece === undefined || f.piece === piece)
  })

/** Put `n` of a color's pieces from its reserve into a system. */
function put(state: GameState, color: Color, piece: string, s: SystemId, n = 1): GameState {
  let figures = state.figures
  const found = contentsOf(figures, Location.reserve(color))
    .filter((id) => parseFigureId(id).piece === piece)
    .slice(0, n)
  if (found.length < n) throw new Error(`${color} has only ${found.length} ${piece} in reserve`)
  for (const id of found) figures = move(figures, id, Location.system(s))
  return { ...state, figures }
}

function clear(state: GameState, s: SystemId): GameState {
  let figures = state.figures
  const here = contentsOf(figures, Location.system(s))
  for (const id of here) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures, damaged: state.damaged.filter((id) => !here.includes(id)) }
}

const outlawed = (state: GameState, faction: FactionId): GameState =>
  withCampaignState(state, {
    regents: campaignState(state).regents.filter((f) => f !== faction),
    firstRegent:
      campaignState(state).firstRegent === faction ? undefined : campaignState(state).firstRegent,
  })

const base = { ...afterSetup(5).state, current: 'red' as FactionId }
/** A planet with two building slots, emptied, for each test to furnish. */
const planet = base.board.systems.find((s) => (system(s).buildingSlots ?? 0) >= 2)!
const empty = clear(base, planet)

const hitsOn = (r: RuleResult): string[] =>
  r.continue.kind === 'ask'
    ? r.continue.actions.filter((a) => a.type === 'battle/hit').map((a) => String(a['target']))
    : []

const ctxFor = (enemy: string, counts: { self?: number; ships?: number; buildings?: number; keys?: number }) => ({
  faction: 'red',
  system: planet,
  enemy,
  self: counts.self ?? 0,
  ships: counts.ships ?? 0,
  buildings: counts.buildings ?? 0,
  keys: counts.keys ?? 0,
  razed: false,
  then: STOP,
})

describe('a regent fights with the Imperial ships beside it', () => {
  // Two red ships, three Imperial ships and a Free city to attack.
  const field = put(put(put(empty, 'red', 'Ship', planet, 2), 'empire', 'Ship', planet, 3), 'free', 'City', planet)

  it('its fleet is its own ships and the Empire\'s', () => {
    expect(battleFleet(field, planet, 'red')).toHaveLength(5)
    // Not the Empire's on its own account, and not an outlaw's.
    expect(battleFleet(outlawed(field, 'red'), planet, 'red')).toHaveLength(2)
    expect(battleFleet(field, planet, 'empire')).toHaveLength(3)
  })

  it('so it may roll a die for each of them', () => {
    const gather = advance(field, { type: 'battle/target', faction: 'red', system: planet, enemy: 'free', then: STOP }, registry)
    const most = (r: RuleResult): number =>
      r.continue.kind === 'ask'
        ? Math.max(
            ...r.continue.actions
              .filter((a) => a.type === 'battle/roll')
              .map((a) => (a['skirmish'] as number) + (a['assault'] as number) + (a['raid'] as number)),
          )
        : 0
    expect(most(gather)).toBe(5)
    // Alone, an outlaw rolls for its own two.
    const alone = advance(outlawed(field, 'red'), { type: 'battle/target', faction: 'red', system: planet, enemy: 'free', then: STOP }, registry)
    expect(most(alone)).toBe(2)
  })

  it('a regent with only a building there battles with the Imperial ships alone', () => {
    const cityOnly = put(put(put(empty, 'red', 'City', planet), 'empire', 'Ship', planet, 2), 'free', 'City', planet)
    expect(at(cityOnly, 'red', planet, 'Ship')).toHaveLength(0)
    expect(battleFleet(cityOnly, planet, 'red')).toHaveLength(2)
    expect(canBattle(cityOnly, 'red')).toBe(true)
    // With no piece of its own in the system it commands nothing.
    const absent = put(put(empty, 'empire', 'Ship', planet, 2), 'free', 'City', planet)
    expect(battleFleet(absent, planet, 'red')).toHaveLength(0)
  })

  it('its self-hits may land on the Imperial ships, and a destroyed one goes back to the Empire', () => {
    const imperial = at(field, 'empire', planet)
    const mine = at(field, 'red', planet, 'Ship')
    // Open with one self-hit on a red ship; the next question shows where the rest may go.
    const opened = advance(field, { type: 'battle/hit', ctx: ctxFor('free', { self: 3 }), phase: 'self', target: mine[0]! }, registry)
    expect(hitsOn(opened)).toEqual(expect.arrayContaining(imperial))

    // Two hits on one Imperial ship: damaged, then destroyed.
    const pick = (r: RuleResult, id: string): Action =>
      (r.continue.kind === 'ask' ? r.continue.actions.find((a) => a['target'] === id) : undefined)!
    const damagedIt = advance(opened.state, pick(opened, imperial[0]!), registry)
    expect(damagedIt.state.damaged).toContain(imperial[0])
    const destroyedIt = advance(damagedIt.state, pick(damagedIt, imperial[0]!), registry)
    expect(contentsOf(destroyedIt.state.figures, Location.reserve('empire'))).toContain(imperial[0])
    // Nobody holds it as a trophy: the Free States are not a player.
    for (const f of SEATS) {
      expect(contentsOf(destroyedIt.state.figures, Location.trophies(f))).not.toContain(imperial[0])
    }
  })
})

describe('a regent may attack alone, without the Imperial ships beside it', () => {
  // Two red ships, three Imperial ships and a Free city to attack, as above.
  const field = put(put(put(empty, 'red', 'Ship', planet, 2), 'empire', 'Ship', planet, 3), 'free', 'City', planet)
  const declare: Action = { type: 'battle/system', faction: 'red', system: planet, then: STOP }
  const asked = (r: RuleResult): Action[] => (r.continue.kind === 'ask' ? [...r.continue.actions] : [])
  const targets = (r: RuleResult): Action[] => asked(r).filter((a) => a.type === 'battle/target')
  const choose = (st: GameState, alone: boolean, enemy = 'free'): RuleResult => {
    const opened = advance(st, declare, registry)
    return advance(opened.state, targets(opened).find((a) => a['enemy'] === enemy && a['alone'] === alone)!, registry)
  }
  const most = (r: RuleResult): number =>
    Math.max(
      0,
      ...asked(r)
        .filter((a) => a.type === 'battle/roll')
        .map((a) => (a['skirmish'] as number) + (a['assault'] as number) + (a['raid'] as number)),
    )
  const pick = (r: RuleResult, id: string): Action => asked(r).find((a) => a['target'] === id)!

  it('is asked, of each target, whether to attack with the Imperial ships or alone', () => {
    const r = advance(field, declare, registry)
    expect(targets(r).map((a) => [a['enemy'], a['alone'], a['label']])).toEqual([
      ['free', false, 'Attack the Free States with the Imperial ships'],
      ['free', true, 'Attack the Free States alone'],
    ])
    expect(asked(r).some((a) => a.type === 'battle/cancel')).toBe(true)
  })

  it('is not asked with no ship of its own there, with no Imperial ship there, or as an outlaw', () => {
    const cityOnly = put(put(put(empty, 'red', 'City', planet), 'empire', 'Ship', planet, 2), 'free', 'City', planet)
    const noEmpire = put(put(empty, 'red', 'Ship', planet, 2), 'free', 'City', planet)
    for (const st of [cityOnly, noEmpire]) {
      // One target, so the base rules go straight to the dice.
      expect(most(advance(st, declare, registry))).toBeGreaterThan(0)
    }
    // An outlaw may attack the Empire or the Free States, and is asked only which.
    const outlaw = targets(advance(outlawed(field, 'red'), declare, registry))
    expect(outlaw.map((a) => a['enemy']).sort()).toEqual(['empire', 'free'])
    expect(outlaw.every((a) => a['alone'] === undefined)).toBe(true)
  })

  it('alone, it rolls for its own two ships; with them, for all five', () => {
    expect(most(choose(field, true))).toBe(2)
    expect(most(choose(field, false))).toBe(5)
  })

  it('alone, its self-hits land on its own ships only, and those beyond them are lost', () => {
    const mine = at(field, 'red', planet, 'Ship') as [string, string]
    const imperial = at(field, 'empire', planet)
    // Five self-hits: four bring both red ships down, and the fifth is what the choice decides.
    const fourHits = (st: GameState): RuleResult => {
      let r = advance(st, { type: 'battle/hit', ctx: ctxFor('free', { self: 5 }), phase: 'self', target: mine[0] }, registry)
      for (const id of [mine[0], mine[1], mine[1]]) r = advance(r.state, pick(r, id), registry)
      expect(at(r.state, 'red', planet, 'Ship')).toEqual([])
      return r
    }
    const opened = advance(choose(field, true).state, { type: 'battle/hit', ctx: ctxFor('free', { self: 5 }), phase: 'self', target: mine[0] }, registry)
    expect(hitsOn(opened).sort()).toEqual([...mine].sort())

    const alone = fourHits(choose(field, true).state)
    expect(hitsOn(alone)).toEqual([])
    expect(asked(alone).map((a) => a.type)).toEqual(['battle/finish'])
    expect(alone.state.damaged.filter((id) => imperial.includes(id))).toEqual([])
  })

  it('with them, the Imperial ships stay in its fleet once it has no piece left there', () => {
    const mine = at(field, 'red', planet, 'Ship') as [string, string]
    const imperial = at(field, 'empire', planet)
    const fourHits = (st: GameState): RuleResult => {
      let r = advance(st, { type: 'battle/hit', ctx: ctxFor('free', { self: 5 }), phase: 'self', target: mine[0] }, registry)
      for (const id of [mine[0], mine[1], mine[1]]) r = advance(r.state, pick(r, id), registry)
      expect(contentsOf(r.state.figures, Location.system(planet)).some((id) => parseFigureId(id).color === 'red')).toBe(false)
      return r
    }
    // Red's ships were its only piece there, and the fifth hit still must fall on an Imperial ship.
    expect(hitsOn(fourHits(choose(field, false).state)).sort()).toEqual([...imperial].sort())
    // A target chosen with no answer, as a save from before the question has it, reads red's
    // presence as it always did: with no piece left, the fifth is lost.
    const unanswered = advance(field, { type: 'battle/target', faction: 'red', system: planet, enemy: 'free', then: STOP }, registry)
    expect(hitsOn(fourHits(unanswered.state))).toEqual([])
  })

  it('the answer lasts the one battle: it goes when the battle settles or is cancelled', () => {
    const chosen = choose(field, true)
    expect(campaignState(chosen.state).regentAttack).toEqual({ faction: 'red', system: planet, alone: true })
    expect(battleFleet(chosen.state, planet, 'red')).toHaveLength(2)
    // Only in the battle's system: elsewhere red's fleet still has the Imperial ships beside it.
    const other = chosen.state.board.systems.find((s) => s !== planet)!
    const elsewhere = put(put(clear(chosen.state, other), 'red', 'Ship', other), 'empire', 'Ship', other)
    expect(battleFleet(elsewhere, other, 'red')).toHaveLength(2)

    const settled = advance(chosen.state, { type: 'battle/settle', ctx: ctxFor('free', {}) }, registry)
    expect(campaignState(settled.state).regentAttack).toBeUndefined()
    expect(battleFleet(settled.state, planet, 'red')).toHaveLength(5)

    const cancel = asked(chosen).find((a) => a.type === 'battle/cancel')!
    expect(campaignState(advance(chosen.state, cancel, registry).state).regentAttack).toBeUndefined()

    // An answer of "with" is kept the same way, and goes the same way.
    const together = choose(field, false)
    expect(campaignState(together.state).regentAttack).toEqual({ faction: 'red', system: planet, alone: false })
    const after = advance(together.state, { type: 'battle/settle', ctx: ctxFor('free', {}) }, registry)
    expect(campaignState(after.state).regentAttack).toBeUndefined()
  })

  it('and when a railgun volley leaves it no ship to roll for', () => {
    // Yellow, an outlaw holding Railgun Arrays, with a fresh ship. Red's one ship is damaged.
    const placed = outlawed(put(put(put(empty, 'red', 'Ship', planet), 'empire', 'Ship', planet, 2), 'yellow', 'Ship', planet), 'yellow')
    const mine = at(placed, 'red', planet, 'Ship')[0]!
    const armed: GameState = {
      ...placed,
      damaged: [...placed.damaged, mine],
      lores: { ...placed.lores, yellow: [...(placed.lores['yellow'] ?? []), 'lore12'] },
    }
    const volley = choose(armed, true, 'yellow')
    // The volley lands on the fleet red chose: its own ship, not the Imperial ones.
    expect(hitsOn(volley)).toEqual([mine])
    const hit = advance(volley.state, pick(volley, mine), registry)
    const after = advance(hit.state, asked(hit).find((a) => a.type === 'battle/finish')!, registry)
    expect(at(after.state, 'red', planet, 'Ship')).toEqual([])
    expect(asked(after).some((a) => a.type === 'battle/roll')).toBe(false)
    expect(campaignState(after.state).regentAttack).toBeUndefined()
  })
})

describe('a regent defends with the Imperial ships beside it', () => {
  // Red, now an outlaw, attacks yellow: one yellow ship, two Imperial ships and a yellow city.
  const field = outlawed(
    put(put(put(put(empty, 'red', 'Ship', planet, 3), 'yellow', 'Ship', planet), 'empire', 'Ship', planet, 2), 'yellow', 'City', planet),
    'red',
  )

  it('they intercept with it', () => {
    expect(interceptionRisk(field, planet, 'yellow', 3, 0).hits).toBe(3)
    // Against the Empire itself, the Imperial ships alone defend.
    expect(interceptionRisk(field, planet, 'empire', 3, 0).hits).toBe(2)
  })

  it('and in a real roll an intercept face brings all three down on the attacker', () => {
    // Assault dice carry the intercept faces. Try seeds until one comes up, then read what the
    // roll made of it: the context every following step of the battle carries.
    let seen = 0
    for (let seed = 1; seed <= 60 && seen < 3; seed++) {
      const rolled = advance(
        { ...field, rng: rng(seed) },
        { type: 'battle/roll', faction: 'red', system: planet, enemy: 'yellow', skirmish: 0, assault: 3, raid: 0, then: STOP },
        registry,
      )
      const ctx =
        rolled.continue.kind === 'ask'
          ? (rolled.continue.actions[0]!['ctx'] as { intercepted: number })
          : undefined
      if (ctx === undefined || ctx.intercepted === 0) continue
      seen++
      // Yellow's one fresh ship and the two Imperial ships.
      expect(ctx.intercepted).toBe(3)
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('they take the hits meant for its ships, and its buildings are safe behind all of them', () => {
    const mine = at(field, 'red', planet, 'Ship')[0]!
    const opened = advance(field, { type: 'battle/hit', ctx: ctxFor('yellow', { self: 1, ships: 2 }), phase: 'self', target: mine }, registry)
    const targets = hitsOn(opened)
    expect(targets).toEqual(expect.arrayContaining([...at(field, 'yellow', planet, 'Ship'), ...at(field, 'empire', planet)]))
    expect(targets).not.toContain(at(field, 'yellow', planet, 'City')[0])

    // Yellow's own ship gone, the Imperial ships still stand between the hits and the city.
    const noYellowShip = { ...field, figures: move(field.figures, at(field, 'yellow', planet, 'Ship')[0]!, Location.reserve('yellow')) }
    const again = advance(noYellowShip, { type: 'battle/hit', ctx: ctxFor('yellow', { self: 1, ships: 2 }), phase: 'self', target: mine }, registry)
    expect(hitsOn(again).sort()).toEqual(at(field, 'empire', planet).sort())
  })

  it('an Imperial ship the outlaw destroys is the outlaw\'s trophy', () => {
    const imperial = at(field, 'empire', planet)[0]!
    const hurt: GameState = { ...field, damaged: [...field.damaged, imperial] }
    const mine = at(field, 'red', planet, 'Ship')[0]!
    const opened = advance(hurt, { type: 'battle/hit', ctx: ctxFor('yellow', { self: 1, ships: 1 }), phase: 'self', target: mine }, registry)
    const hit = opened.continue.kind === 'ask' ? opened.continue.actions.find((a) => a['target'] === imperial)! : undefined
    const after = advance(opened.state, hit!, registry)
    expect(contentsOf(after.state.figures, Location.trophies('red'))).toContain(imperial)
  })
})

describe('an outlaw battles the Empire', () => {
  // Red is the outlaw; yellow is made First Regent so the losses have somewhere to go.
  const field = withCampaignState(
    outlawed(put(put(empty, 'red', 'Ship', planet, 2), 'empire', 'Ship', planet, 2), 'red'),
    { firstRegent: 'yellow' },
  )
  const [first] = at(field, 'red', planet, 'Ship') as [string]
  const lose = (st: GameState): GameState => {
    // The ship is already damaged, so one self-hit destroys it.
    const hurt: GameState = { ...st, damaged: [...st.damaged, first] }
    return advance(hurt, { type: 'battle/hit', ctx: ctxFor('empire', { self: 1 }), phase: 'self', target: first }, registry).state
  }

  it('the First Regent takes the outlaw\'s destroyed pieces as trophies', () => {
    expect(contentsOf(lose(field).figures, Location.trophies('yellow'))).toContain(first)
  })

  it('with no First Regent they go back to the outlaw', () => {
    const none = withCampaignState(field, { firstRegent: undefined })
    const after = lose(none)
    expect(contentsOf(after.figures, Location.reserve('red'))).toContain(first)
    for (const f of SEATS) expect(contentsOf(after.figures, Location.trophies(f))).not.toContain(first)
  })
})

describe('repairs beyond a player\'s own pieces', () => {
  const repairs = (st: GameState): string[] => {
    const c = advance(st, { type: 'action/take', faction: 'red', action: 'Repair', then: STOP }, registry).continue
    return c.kind === 'ask' ? c.actions.filter((a) => a.type === 'action/repair').map((a) => String(a['figure'])) : []
  }
  const damage = (st: GameState, ids: readonly string[]): GameState => ({ ...st, damaged: [...st.damaged, ...ids] })

  it('a regent repairs an Imperial ship where it has a piece, and nowhere else', () => {
    const here = put(put(empty, 'red', 'City', planet), 'empire', 'Ship', planet)
    const ship = at(here, 'empire', planet)[0]!
    expect(repairs(damage(here, [ship]))).toContain(ship)

    const absent = put(empty, 'empire', 'Ship', planet)
    expect(repairs(damage(absent, at(absent, 'empire', planet)))).toEqual([])
    // An outlaw commands nothing, so repairs nothing of the Empire's.
    expect(repairs(outlawed(damage(here, [ship]), 'red'))).not.toContain(ship)
  })

  it('whoever controls a system repairs the Free buildings in it', () => {
    const held = put(put(empty, 'red', 'Ship', planet, 2), 'free', 'City', planet)
    const city = at(held, 'free', planet)[0]!
    expect(rules(held, 'red', planet)).toBe(true)
    expect(repairs(damage(held, [city]))).toContain(city)

    // Yellow's bigger fleet takes the control, and the repair with it.
    const lost = put(held, 'yellow', 'Ship', planet, 3)
    expect(rules(lost, 'red', planet)).toBe(false)
    expect(repairs(damage(lost, [city]))).not.toContain(city)
  })

  it('repairing one fixes it', () => {
    const here = damageOne(put(put(empty, 'red', 'City', planet), 'empire', 'Ship', planet))
    const ship = at(here, 'empire', planet)[0]!
    const c = advance(here, { type: 'action/take', faction: 'red', action: 'Repair', then: STOP }, registry)
    const pick = c.continue.kind === 'ask' ? c.continue.actions.find((a) => a['figure'] === ship)! : undefined
    const after = advance(c.state, pick!, registry)
    expect(after.state.damaged).not.toContain(ship)

    function damageOne(st: GameState): GameState {
      return damage(st, at(st, 'empire', planet))
    }
  })
})

describe('a Free starport', () => {
  const held = put(put(empty, 'red', 'Ship', planet, 2), 'free', 'Starport', planet)
  const port = at(held, 'free', planet, 'Starport')[0]!
  const builds = (st: GameState): Action[] => {
    const c = advance(st, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, registry).continue
    return c.kind === 'ask' ? c.actions.filter((a) => a.type === 'action/build' && a['system'] === planet) : []
  }

  it('builds a ship for whoever controls its system', () => {
    const ship = builds(held).find((a) => a['piece'] === 'Ship')
    expect(ship?.['starport']).toBe(port)
    const built = advance(held, ship!, registry).state
    expect(at(built, 'red', planet, 'Ship')).toHaveLength(3)
    // Once a turn, like a player's own starport.
    expect(built.workedThisTurn).toContain(port)
  })

  it('and for nobody who does not', () => {
    const contested = put(held, 'yellow', 'Ship', planet, 3)
    expect(builds(contested).some((a) => a['piece'] === 'Ship')).toBe(false)
  })

  it('launches a catapult for whoever controls its system', () => {
    // A gate next to the planet, emptied so nothing stops the run there.
    const gate = connected(held.board, planet).find((s) => system(s).isGate)!
    const open = clear(held, gate)
    const goes = (st: GameState): boolean => {
      const r = advance(st, { type: 'action/move-ships', faction: 'red', from: planet, to: gate, count: 1, then: STOP }, registry)
      return r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type === 'action/move-more')
    }
    expect(goes(open)).toBe(true)
    // Without the starport the same move simply arrives.
    const noPort = { ...open, figures: move(open.figures, port, Location.reserve('free')) }
    expect(goes(noPort)).toBe(false)
    // And not when the system is someone else's to control.
    expect(goes(put(open, 'yellow', 'Ship', planet, 3))).toBe(false)
  })
})

describe('the Presence Law: building at Imperial ships', () => {
  // Red's ship beside a fresh Imperial ship, on red's turn.
  const beside = put(put(empty, 'red', 'Ship', planet), 'empire', 'Ship', planet)
  const cityBuilt = (st: GameState): { city: string; damaged: boolean } => {
    const c = advance(st, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, registry).continue
    const pick = c.kind === 'ask' ? c.actions.find((a) => a.type === 'action/build' && a['system'] === planet && a['piece'] === 'City') : undefined
    const after = advance(st, pick!, registry).state
    const city = at(after, 'red', planet, 'City')[0]!
    return { city, damaged: after.damaged.includes(city) }
  }

  it('a regent builds fresh where the Empire controls and it has a piece', () => {
    expect(cityBuilt(beside).damaged).toBe(false)
  })

  it('an outlaw builds there damaged, the Empire controlling it', () => {
    expect(cityBuilt(outlawed(beside, 'red')).damaged).toBe(true)
  })
})

describe('raiding the Free States', () => {
  const field = put(put(empty, 'red', 'Ship', planet, 2), 'free', 'City', planet)
  const type = planetResource(field, planet)!
  const settle = (st: GameState, enemy: string, keys: number, sys = planet) =>
    advance(st, { type: 'battle/settle', ctx: { ...ctxFor(enemy, { keys }), system: sys } }, registry)
  const takes = (r: RuleResult): Action[] =>
    r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/raid-take') : []
  const held = (st: GameState): number => countResource(st.resources, slotsOf(st, 'red'), type)

  it('offers one resource of the planet\'s type for one key', () => {
    const asked = settle(field, 'free', 2)
    expect(takes(asked)).toHaveLength(1)
    expect(takes(asked)[0]).toMatchObject({ kind: 'resource', cost: 1 })
    expect(String(takes(asked)[0]!['target']).startsWith(type)).toBe(true)
    // And a way to take nothing.
    expect(asked.continue.kind === 'ask' && asked.continue.actions.some((a) => a.type === 'battle/settle')).toBe(true)
  })

  it('taking it gains the resource, once, and the battle then settles', () => {
    const asked = settle(field, 'free', 3)
    const before = held(asked.state)
    const after = advance(asked.state, takes(asked)[0]!, registry)
    expect(held(after.state)).toBe(before + 1)
    expect(after.state.log.some((l) => l.startsWith(`red raided the Free States in ${planet}: took 1 ${type}`))).toBe(true)
    // Three keys bought one resource: there is no second offer.
    expect(takes(after)).toEqual([])
  })

  it('declining takes nothing and is not asked again', () => {
    const asked = settle(field, 'free', 2)
    const decline = asked.continue.kind === 'ask' ? asked.continue.actions.find((a) => a.type === 'battle/settle')! : undefined
    const after = advance(asked.state, decline!, registry)
    expect(held(after.state)).toBe(held(field))
    expect(takes(after)).toEqual([])
  })

  it('after razing the Free city, the outrage takes what red held, and the raid\'s resource is kept', () => {
    // The city already damaged, so one building hit razes it; one key rolled.
    const city = at(field, 'free', planet)[0]!
    const holding: GameState = {
      ...field,
      damaged: [...field.damaged, city],
      resources: gain(field.resources, slotsOf(field, 'red'), type).tracker,
    }
    expect(held(holding)).toBeGreaterThan(0)
    const hit = advance(holding, { type: 'battle/hit', ctx: ctxFor('free', { buildings: 1, keys: 1 }), phase: 'buildings', target: city }, registry)
    const confirm = hit.continue.kind === 'ask' ? hit.continue.actions.find((a) => a.type === 'battle/finish') : undefined
    const asked = advance(hit.state, confirm!, registry)
    // The planet's type is outraged and red's own are gone before the raid is offered.
    expect(asked.state.outraged['red']).toContain(type)
    expect(held(asked.state)).toBe(0)
    const after = advance(asked.state, takes(asked)[0]!, registry)
    expect(held(after.state)).toBe(1)
  })

  it('needs a key, a planet type, and the Free States as the defender', () => {
    expect(takes(settle(field, 'free', 0))).toEqual([])
    expect(takes(settle(field, 'blights', 2))).toEqual([])
    const gate = base.board.systems.find((s) => system(s).isGate)!
    expect(takes(settle(field, 'free', 2, gate))).toEqual([])
  })
})

describe('a raid needs an attacking ship left (base rulebook p14 and p16)', () => {
  // Red's own ships are gone from the battle, and two Imperial ships are still there.
  const imperialOnly = put(empty, 'empire', 'Ship', planet, 2)
  const attack = (st: GameState, alone: boolean): GameState =>
    withCampaignState(st, { regentAttack: { faction: 'red', system: planet, alone } })
  const takes = (r: RuleResult): Action[] =>
    r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/raid-take') : []
  const NONE = 'red has no attacking ships left to raid with'

  it('against a player, the Imperial ships count only if they joined the attack', () => {
    let field = outlawed(put(imperialOnly, 'yellow', 'City', planet), 'yellow')
    field = { ...field, resources: gain(field.resources, slotsOf(field, 'yellow'), 'Fuel').tracker }
    const finish = (alone: boolean): RuleResult =>
      advance(attack(field, alone), { type: 'battle/finish', ctx: ctxFor('yellow', { keys: 4 }) }, registry)

    expect(takes(finish(false)).length).toBeGreaterThan(0)
    const alone = finish(true)
    expect(takes(alone)).toEqual([])
    expect(alone.state.log).toContain(NONE)
  })

  it('against the Free States, the same', () => {
    const field = put(imperialOnly, 'free', 'City', planet)
    const settle = (alone: boolean): RuleResult =>
      advance(attack(field, alone), { type: 'battle/settle', ctx: ctxFor('free', { keys: 2 }) }, registry)

    expect(takes(settle(false))).toHaveLength(1)
    const alone = settle(true)
    expect(takes(alone)).toEqual([])
    expect(alone.state.log).toContain(NONE)
    // The battle still settles, and the answer goes with it.
    expect(campaignState(alone.state).regentAttack).toBeUndefined()
  })
})

describe('two players: the tokens on the ambition boxes', () => {
  it('are the six planets of the Empire\'s clusters, by type', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { state } = afterSetup(seed, 2)
      const clusters = campaignState(state).imperialClusters
      expect(clusters).toHaveLength(2)
      const total = AMBITIONS.reduce((n, a) => n + phantomHolding(state, a), 0)
      expect(total).toBe(6)

      // Material and Fuel sit on Tycoon; nothing sits on Tyrant.
      const tycoon = state.board.systems.filter(
        (s) =>
          !system(s).isGate &&
          clusters.includes(system(s).cluster) &&
          (system(s).resource === 'Material' || system(s).resource === 'Fuel'),
      ).length
      expect(phantomHolding(state, 'Tycoon')).toBe(tycoon)
      expect(phantomHolding(state, 'Tyrant')).toBe(0)
    }
  })

  it('are out of the supply: each kind\'s five are on the boxes, in a player\'s slots, or there', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { state } = afterSetup(seed, 2)
      const boxed = contentsOf(state.resources, ResourceSlot.ambitionBoxes())
      expect(boxed).toHaveLength(6)
      expect(state.log.some((line) => line.startsWith('On the ambition boxes, out of play: '))).toBe(true)
      for (const r of RESOURCES) {
        const of = (ids: readonly string[]) => ids.filter((id) => parseResourceToken(id).resource === r).length
        const held = state.factions.reduce((n, f) => n + of(heldTokens(state.resources, slotsOf(state, f))), 0)
        expect(supplyOf(state.resources, r).length, `seed ${seed} ${r}`).toBe(5 - of(boxed) - held)
      }
    }
  })

  it('there are none at three or four players', () => {
    for (const players of [3, 4]) {
      const { state } = afterSetup(3, players)
      expect(AMBITIONS.reduce((n, a) => n + phantomHolding(state, a), 0)).toBe(0)
      expect(contentsOf(state.resources, ResourceSlot.ambitionBoxes())).toEqual([])
    }
  })

  it('the clusters are remembered after the Imperial ships have moved on', () => {
    const { state } = afterSetup(4, 2)
    const before = AMBITIONS.map((a) => phantomHolding(state, a))
    // Send every Imperial ship back to reserve.
    let figures = state.figures
    for (const s of state.board.systems) {
      for (const id of at(state, 'empire', s)) figures = move(figures, id, Location.reserve('empire'))
    }
    const emptied: GameState = { ...state, figures }
    expect(AMBITIONS.map((a) => phantomHolding(emptied, a))).toEqual(before)
  })
})
