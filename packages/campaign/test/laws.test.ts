/**
 * The three laws in force from the start of Act I, as far as slice 1 builds them: who controls,
 * who may be battled, who may be taxed. The card text each test holds the rules to is quoted in
 * `src/laws.ts`.
 *
 * The unit tests set a position up directly — whose turn it is, which Imperial ship is damaged,
 * who has left the Empire — because nothing in play makes an outlaw yet. The last block plays
 * whole games and checks that no ask along the way breaks a law.
 */

import {
  CourtPile,
  IMPERIAL_OFFICERS,
  Location,
  advance,
  applyExternal,
  connected,
  contentsOf,
  move,
  parseFigureId,
  place,
  present,
  rules,
  ruleValue,
  startGame,
  system,
  targetsAt,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  campaignOptions,
  campaignRegistry,
  campaignState,
  commandersOf,
  controls,
  fatesForSeats,
  isFirstRegent,
  isRegent,
  withCampaignState,
} from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

/**
 * The fates at these tables: none with lore of its own (the Steward's Imperial Authority, the
 * Caretaker's Golem cards), and none that takes the First Regent tile, so red holds it.
 */
const TABLE = { red: 'founder', yellow: 'magnate', blue: 'advocate', white: 'partisan' } as const

/**
 * A game with setup answered. `spread` 0 takes every placement's first option; other values walk
 * through the options, so players land in different systems and share them differently.
 */
function afterSetup(seed: number, players = 4, spread = 0): RuleResult {
  let r = startGame(campaignOptions({ factions: SEATS.slice(0, players), seed, fates: fatesForSeats(SEATS.slice(0, players), TABLE) }), registry)
  for (let i = 0; r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place'; i++) {
    const options = r.continue.actions
    r = applyExternal(r, options[(i * spread * 3 + spread) % options.length]!, registry)
  }
  return r
}

/** The first setup, over seeds and spreads, in which `pick` finds what a test needs. */
function setupWith<T>(pick: (state: GameState) => T | undefined): { state: GameState; found: T } {
  for (let seed = 1; seed <= 40; seed++) {
    for (const spread of [0, 1, 2]) {
      const { state } = afterSetup(seed, 4, spread)
      const found = pick(state)
      if (found !== undefined) return { state, found }
    }
  }
  throw new Error('no setup in 40 seeds fits the test')
}

const at = (state: GameState, s: SystemId) =>
  contentsOf(state.figures, Location.system(s)).map((id) => ({ id, ...parseFigureId(id) }))

const has = (state: GameState, s: SystemId, color: string, piece?: string): boolean =>
  at(state, s).some((f) => f.color === color && (piece === undefined || f.piece === piece))

const find = (state: GameState, test: (s: SystemId) => boolean): SystemId => {
  const found = state.board.systems.find(test)
  if (found === undefined) throw new Error('no system in this position fits the test')
  return found
}

const onTurn = (state: GameState, faction: FactionId): GameState => ({ ...state, current: faction })

const outlawed = (state: GameState, faction: FactionId): GameState =>
  withCampaignState(state, {
    regents: campaignState(state).regents.filter((f) => f !== faction),
  })

describe('regents', () => {
  it('everyone starts inside the Empire, and the first player is First Regent', () => {
    const { state } = afterSetup(3)
    expect(campaignState(state).regents).toEqual(['red', 'yellow', 'blue', 'white'])
    expect(SEATS.every((f) => isRegent(state, f))).toBe(true)
    expect(isFirstRegent(state, 'red')).toBe(true)
    expect(isFirstRegent(state, 'yellow')).toBe(false)
    expect(state.log).toContain('red became the First Regent')
  })

  it('the first player is First Regent before anyone places', () => {
    const started = startGame(campaignOptions({ factions: [...SEATS], seed: 3, fates: fatesForSeats([...SEATS], TABLE) }), registry)
    expect(started.continue.kind === 'ask' && started.continue.actions[0]!.type).toBe('campaign/place')
    expect(campaignState(started.state).firstRegent).toBe('red')
    expect(campaignState(started.state).regents).toEqual([...SEATS])
  })

  it('a base game has no hooks and no campaign state', () => {
    const base = startGame({ board: 'Board4MixUp1', factions: [...SEATS], seed: 3 }, registry)
    expect(base.state.hooks).toEqual({})
    expect(base.state.ext).toEqual({})
    expect(isRegent(base.state, 'red')).toBe(false)
  })
})

describe('Imperial Control & Command', () => {
  // A system red holds alone beside the Empire: an Imperial ship, red's building and three ships.
  const { state, found: home } = setupWith((st) =>
    st.board.systems.find(
      (s) =>
        has(st, s, 'empire', 'Ship') &&
        at(st, s).filter((f) => f.color === 'red' && f.piece === 'Ship').length === 3 &&
        !SEATS.some((f) => f !== 'red' && present(st, f, s)),
    ),
  )
  const imperialShip = at(state, home).find((f) => f.color === 'empire')!.id

  it('the Empire controls a system with a fresh Imperial ship, whatever fleet stands beside it', () => {
    const yellowsTurn = onTurn(state, 'yellow')
    expect(at(state, home).filter((f) => f.color === 'red' && f.piece === 'Ship')).toHaveLength(3)
    expect(rules(yellowsTurn, 'empire', home)).toBe(true)
    // Three fresh ships against one, and red still does not control it on someone else's turn.
    expect(rules(yellowsTurn, 'red', home)).toBe(false)
  })

  it('on its own turn a regent commands the Imperial fleet where it has pieces', () => {
    const redsTurn = onTurn(state, 'red')
    expect(rules(redsTurn, 'red', home)).toBe(true)
    expect(rules(redsTurn, 'empire', home)).toBe(false)
  })

  it('a regent with no piece in the system does not command it', () => {
    const empty = find(state, (s) => has(state, s, 'empire', 'Ship') && !present(state, 'red', s))
    const redsTurn = onTurn(state, 'red')
    expect(rules(redsTurn, 'red', empty)).toBe(false)
    expect(rules(redsTurn, 'empire', empty)).toBe(true)
  })

  it('a building alone is presence enough to command', () => {
    // Take red's ships off the board and leave the building.
    let figures = state.figures
    const ships = at(state, home).filter((f) => f.color === 'red' && f.piece === 'Ship')
    const contents = new Map(figures.contents)
    contents.set(
      Location.system(home),
      contentsOf(figures, Location.system(home)).filter((id) => !ships.some((x) => x.id === id)),
    )
    figures = { ...figures, contents }
    const redsTurn = onTurn({ ...state, figures }, 'red')
    expect(present(redsTurn, 'red', home)).toBe(true)
    expect(rules(redsTurn, 'red', home)).toBe(true)
  })

  it('a damaged Imperial ship controls nothing, and gives a regent nothing to command', () => {
    const damaged: GameState = { ...state, damaged: [...state.damaged, imperialShip] }
    expect(rules(onTurn(damaged, 'yellow'), 'empire', home)).toBe(false)
    // Red now controls it by its own three ships, on anyone's turn — the base rule.
    expect(ruleValue(onTurn(damaged, 'red'), 'red', home)).toBe(3)
    expect(rules(onTurn(damaged, 'yellow'), 'red', home)).toBe(true)
  })

  it('an outlaw does not command: the Empire controls the system on the outlaw\'s own turn', () => {
    const redsTurn = onTurn(outlawed(state, 'red'), 'red')
    expect(rules(redsTurn, 'red', home)).toBe(false)
    expect(rules(redsTurn, 'empire', home)).toBe(true)
  })

  it('Blight and the Free cities control nothing', () => {
    const blighted = find(state, (s) => has(state, s, 'blights'))
    const free = find(state, (s) => has(state, s, 'free'))
    expect(ruleValue(state, 'blights', blighted)).toBe(0)
    expect(rules(state, 'blights', blighted)).toBe(false)
    expect(ruleValue(state, 'free', free)).toBe(0)
  })

  // Nothing in Act I reaches this yet: the Founder's objective, its one reader, counts only for an
  // Outlaw. Red is the First Regent here; yellow is made First Regent where red must be a plain regent.
  describe('for ambitions, objectives and events', () => {
    const yellowFirst = withCampaignState(state, { firstRegent: 'yellow' })

    it("the First Regent controls every system the Empire controls, on anyone's turn and with no piece there", () => {
      const empty = find(state, (s) => has(state, s, 'empire', 'Ship') && !present(state, 'red', s))
      for (const turn of SEATS) {
        expect(controls(onTurn(state, turn), 'red', home), `${turn}'s turn`).toBe(true)
        expect(controls(onTurn(state, turn), 'red', empty), `${turn}'s turn`).toBe(true)
      }
    })

    it('no other regent does, even one in command on its own turn', () => {
      const redsTurn = onTurn(yellowFirst, 'red')
      expect(rules(redsTurn, 'red', home)).toBe(true)
      expect(controls(redsTurn, 'red', home)).toBe(false)
      expect(controls(redsTurn, 'yellow', home)).toBe(true)
    })

    it('with no First Regent, no player controls a system the Empire controls', () => {
      const none = onTurn(withCampaignState(state, { firstRegent: undefined }), 'red')
      expect(SEATS.filter((f) => controls(none, f, home))).toEqual([])
    })

    it('where the Empire does not control, it is the base rule', () => {
      const damaged = onTurn({ ...yellowFirst, damaged: [...yellowFirst.damaged, imperialShip] }, 'yellow')
      expect(controls(damaged, 'red', home)).toBe(true)
      expect(controls(damaged, 'yellow', home)).toBe(false)
    })
  })

  // For the map's hover: who commands a system's Imperial ships on their own turn.
  describe('who commands the Imperial ships', () => {
    it('each regent with a piece there, on anyone\'s turn; not an outlaw', () => {
      expect(commandersOf(state, home)).toEqual(['red'])
      expect(commandersOf(onTurn(state, 'yellow'), home)).toEqual(['red'])
      const outlawed = withCampaignState(state, { regents: campaignState(state).regents.filter((f) => f !== 'red') })
      expect(commandersOf(outlawed, home)).toEqual([])
    })

    it('a damaged Imperial ship is commanded too, though the Empire no longer controls', () => {
      const damaged = { ...state, damaged: [...state.damaged, imperialShip] }
      expect(rules(onTurn(state, 'yellow'), 'empire', home)).toBe(true)
      expect(rules(onTurn(damaged, 'yellow'), 'empire', home)).toBe(false)
      expect(commandersOf(damaged, home)).toEqual(['red'])
    })

    it('nobody where there is no Imperial ship', () => {
      // A red ship sent to a system with no Imperial ship.
      const bare = find(state, (s) => !has(state, s, 'empire') && !present(state, 'red', s))
      const ship = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Ship')!
      const sent = { ...state, figures: move(state.figures, ship, Location.system(bare)) }
      expect(present(sent, 'red', bare)).toBe(true)
      expect(commandersOf(sent, bare)).toEqual([])
    })

    it('Imperial Officers\' holder wherever the Imperial ships are', () => {
      const empty = find(state, (s) => has(state, s, 'empire', 'Ship') && !SEATS.some((f) => present(state, f, s)))
      expect(commandersOf(state, empty)).toEqual([])
      const held = { ...state, courtCards: place(state.courtCards, [IMPERIAL_OFFICERS], CourtPile.secured('yellow')) }
      expect(commandersOf(held, empty)).toEqual(['yellow'])
      expect(commandersOf(held, home)).toEqual(['red', 'yellow'])
    })
  })
})

describe('Imperial Truce', () => {
  // Two regents and an Imperial ship in one system: a two-slot planet both built on.
  const { state, found: shared } = setupWith((st) =>
    st.board.systems.find(
      (s) => has(st, s, 'empire') && SEATS.filter((f) => has(st, s, f, 'Ship')).length >= 2,
    ),
  )
  const [a, b] = SEATS.filter((f) => has(state, shared, f, 'Ship')) as [FactionId, FactionId]

  it('a regent cannot battle the Empire or a rival regent beside Imperial ships', () => {
    expect(targetsAt(state, shared, a)).not.toContain('empire')
    expect(targetsAt(state, shared, a)).not.toContain(b)
  })

  it('the truce is between regents: an outlaw may battle both, and be battled', () => {
    const rogue = outlawed(state, a)
    expect(targetsAt(rogue, shared, a)).toEqual(expect.arrayContaining(['empire', b]))
    expect(targetsAt(rogue, shared, b)).toContain(a)
    // Still not the Empire, for the one who stayed.
    expect(targetsAt(rogue, shared, b)).not.toContain('empire')
  })

  it('with no Imperial ship in the system, regents may battle each other', () => {
    // Remove the Imperial ship from the shared system.
    const contents = new Map(state.figures.contents)
    contents.set(
      Location.system(shared),
      contentsOf(state.figures, Location.system(shared)).filter(
        (id) => parseFigureId(id).color !== 'empire',
      ),
    )
    const gone: GameState = { ...state, figures: { ...state.figures, contents } }
    expect(targetsAt(gone, shared, a)).toContain(b)
  })

  it('a damaged Imperial ship still holds the truce', () => {
    // "In systems with Imperial ships" — the card does not say fresh.
    const ship = at(state, shared).find((f) => f.color === 'empire')!.id
    const damaged: GameState = { ...state, damaged: [...state.damaged, ship] }
    expect(targetsAt(damaged, shared, a)).not.toContain(b)
  })

  it('a regent cannot tax a rival regent beside Imperial ships, and an outlaw can be taxed', () => {
    const mayTax = state.hooks.mayTax!
    const city = `${b}/City/1`
    expect(mayTax(state, a, city, shared)).toBe(false)
    // An outlaw's city falls back to the base rule: taxable where the taxer controls.
    expect(mayTax(outlawed(state, b), a, city, shared)).toBeUndefined()
  })

  it('the truce says nothing about the Free States or the Blight', () => {
    const blighted = find(state, (s) => has(state, s, 'blights'))
    expect(state.hooks.mayHarm!(state, a, 'blights', blighted)).toBeUndefined()
    expect(state.hooks.mayHarm!(state, a, 'free', shared)).toBeUndefined()
  })
})

describe('a Free city beside a player', () => {
  // A Free city in an Imperial system where some player also has ships.
  const { state, found } = setupWith((st) => {
    for (const s of st.board.systems) {
      const who = SEATS.find((f) => has(st, s, f, 'Ship'))
      if (who !== undefined && has(st, s, 'free', 'City') && has(st, s, 'empire')) {
        return { s, who }
      }
    }
    return undefined
  })
  const { s: withFree, who } = found
  const other = SEATS.find((f) => f !== who && !present(state, f, withFree))!
  const freeCity = at(state, withFree).find((f) => f.color === 'free')!.id

  it('may be battled', () => {
    expect(targetsAt(state, withFree, who)).toContain('free')
  })

  it('is taxed by whoever controls the system', () => {
    const mayTax = state.hooks.mayTax!
    // The player commands the Imperial fleet here on its own turn, and so controls the system.
    expect(mayTax(onTurn(state, who), who, freeCity, withFree)).toBe(true)
    // Not on someone else's turn: the Empire controls it then.
    expect(mayTax(onTurn(state, other), who, freeCity, withFree)).toBe(false)
    // And not for a regent with no piece there to command the fleet through.
    expect(mayTax(onTurn(state, other), other, freeCity, withFree)).toBe(false)
  })
})

describe('Imperial Movement: where a catapult run ends', () => {
  const { state } = afterSetup(5)
  const gates = state.board.systems.filter((s) => system(s).isGate)
  const blightedGate = gates.find((g) => has(state, g, 'blights'))!
  const imperialGate = gates.find((g) => has(state, g, 'empire', 'Ship'))!

  /** Red's ships arrive at `gate` mid-run, from a neighboring system, and may or may not go on. */
  const runsOn = (st: GameState, gate: SystemId): boolean => {
    const from = connected(st.board, gate)[0]!
    let figures = st.figures
    const group = contentsOf(figures, Location.reserve('red'))
      .filter((id) => parseFigureId(id).piece === 'Ship')
      .slice(0, 2)
    for (const id of group) figures = move(figures, id, Location.system(from))
    let out = advance(
      { ...st, figures },
      {
        type: 'action/move-more-go',
        faction: 'red',
        to: gate,
        group,
        count: 2,
        then: { type: 'turn/lead-main', faction: 'red' },
      },
      registry,
    )
    // A regent leaving Imperial ships behind is asked whether they come. Here they do not: this
    // is the fleet alone (`movement.test.ts` has the mixed one).
    if (out.continue.kind === 'ask') {
      const alone = out.continue.actions.find(
        (a) => a.type === 'campaign/escort' && a['imperial'] === 0,
      )
      if (alone !== undefined) out = advance(out.state, alone, registry)
    }
    // The ships arrived either way; what differs is whether the run may continue.
    expect(at(out.state, gate).filter((f) => f.color === 'red')).toHaveLength(2)
    return out.continue.kind === 'ask' && out.continue.actions.some((a) => a.type === 'action/move-more')
  }

  it('the Empire\'s control of a gate does not stop a regent', () => {
    expect(rules(onTurn(state, 'yellow'), 'empire', imperialGate)).toBe(true)
    expect(runsOn(onTurn(state, 'red'), imperialGate)).toBe(true)
  })

  it('it stops an outlaw', () => {
    expect(runsOn(onTurn(outlawed(state, 'red'), 'red'), imperialGate)).toBe(false)
  })

  it('Blight in a gate stops anyone', () => {
    expect(runsOn(onTurn(state, 'red'), blightedGate)).toBe(false)
    expect(runsOn(onTurn(outlawed(state, 'red'), 'red'), blightedGate)).toBe(false)
  })

  it('a gate cleared of Blight is open again', () => {
    const contents = new Map(state.figures.contents)
    contents.set(
      Location.system(blightedGate),
      contentsOf(state.figures, Location.system(blightedGate)).filter(
        (id) => parseFigureId(id).color !== 'blights',
      ),
    )
    const cleared: GameState = { ...state, figures: { ...state.figures, contents } }
    expect(runsOn(onTurn(cleared, 'red'), blightedGate)).toBe(true)
  })
})

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

describe('whole games under the laws', () => {
  it('no ask breaks the truce, and Free cities are taxed without a captive', () => {
    let battlesOffered = 0
    let freeTaxOffered = 0
    let freeTaxTaken = 0
    const broken: string[] = []

    for (let seed = 1; seed <= 24; seed++) {
      let r = afterSetup(seed, 2 + (seed % 3))
      for (let i = 0; i < 5000 && r.continue.kind === 'ask'; i++) {
        const ask = r.continue
        if (ask.actions.length === 0) break // a base-game dead end (Farseers), not this slice's
        const { state } = r

        for (const x of ask.actions) {
          // The truce is between regents. An edict can expel one mid-game, and then it is not
          // theirs: an outlaw may battle the Empire, and may be battled and taxed beside it.
          const regent = isRegent(state, ask.faction)
          const rivalRegent = (color: string): boolean =>
            SEATS.includes(color as FactionId) && isRegent(state, color as FactionId)
          if (x.type === 'battle/target') {
            battlesOffered++
            const target = String(x['enemy'] ?? x['target'])
            const s = String(x['system'])
            if (target === 'empire' && regent) broken.push(`battle ${target} in ${s}`)
            if (regent && rivalRegent(target) && present(state, 'empire', s)) {
              broken.push(`battle ${target} beside Imperial ships in ${s}`)
            }
          }
          if (x.type === 'action/tax-city') {
            const owner = parseFigureId(String(x['city'])).color
            const s = String(x['system'])
            if (owner === 'free') freeTaxOffered++
            else if (owner !== ask.faction && regent && rivalRegent(owner) && present(state, 'empire', s)) {
              broken.push(`tax ${owner} beside Imperial ships in ${s}`)
            }
          }
        }

        const real = ask.actions.filter((x) => !ESCAPEY.test(x.type))
        const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : ask.actions
        // Prefer a Free city tax when one is on offer, so the path is exercised every game.
        const chosen: Action =
          ask.actions.find(
            (x) => x.type === 'action/tax-city' && String(x['city']).startsWith('free/'),
          ) ?? pool[(seed * 7 + i * 13) % pool.length]!
        const logged = state.log.length
        r = readOn(noSummit(applyExternal(r, chosen, registry), registry), registry)
        if (chosen.type === 'action/tax-city' && String(chosen['city']).startsWith('free/')) {
          freeTaxTaken++
          // The tax happened, and nobody was captured for it: a Free city has no agent to give.
          const lines = r.state.log.slice(logged)
          expect(lines.some((l) => l.startsWith(`${ask.faction} taxed ${String(chosen['system'])}`))).toBe(true)
          expect(lines.some((l) => /captured|had no agent/.test(l))).toBe(false)
        }
      }
      // No log names an attack on the Empire by anyone who was a regent when it was made.
      const outlawed = new Set<string>()
      for (const line of r.state.log) {
        const left = /^(\w+) became an Outlaw$/.exec(line)
        if (left !== null) outlawed.add(left[1]!)
        const attack = /^(\w+) attacks the Empire/.exec(line)
        if (attack !== null) expect(outlawed, line).toContain(attack[1])
      }
    }

    expect(broken).toEqual([])
    // The checks above saw real cases, not an empty list.
    expect(freeTaxOffered).toBeGreaterThan(0)
    expect(freeTaxTaken).toBeGreaterThan(0)
    expect(battlesOffered + freeTaxOffered).toBeGreaterThan(10)
  })
})
