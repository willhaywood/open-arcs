/**
 * Slice 0 of the campaign: the boundary, the setup, and the stop after Act I.
 *
 * Everything here goes through the same entry points a real game does — `startGame`,
 * `applyExternal`, `loadGame` — under `campaignRegistry()`, so what is tested is what the app runs.
 */

import {
  Location,
  applyExternal,
  contentsOf,
  createGame,
  defaultRegistry,
  freeSlots,
  loadGame,
  parseFigureId,
  serializeGame,
  startGame,
  system,
  undo,
} from '@arcs/engine'
import type { Action, FactionId, GameState, NewGameOptions, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  ACT_ONE_CHAPTERS,
  CAMPAIGN_MODULE,
  CampaignModule,
  EMPIRE_CLUSTER_PAIRS,
  campaignOptions,
  campaignRegistry,
  campaignState,
  fatesForSeats,
  golemGate,
  golemsInPlay,
  isBuilt,
  isCampaign,
} from '../src/index.js'
import type { CampaignSetup } from '../src/index.js'
import { noSummit } from './no-summit.js'
import { readOn } from './read-on.js'

const registry = campaignRegistry()
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']

const options = (players: number, seed: number, extra: Partial<CampaignSetup> = {}): NewGameOptions => {
  const factions = SEATS.slice(0, players)
  const fates = extra.drawFates === true ? {} : { fates: fatesForSeats(factions, extra.fates) }
  return campaignOptions({ factions, seed, ...extra, ...fates })
}

type Ask = Extract<RuleResult['continue'], { kind: 'ask' }>

function ask(r: RuleResult): Ask {
  if (r.continue.kind !== 'ask') throw new Error(`expected an ask, got ${r.continue.kind}`)
  return r.continue
}

const isPlacement = (r: RuleResult): boolean =>
  r.continue.kind === 'ask' && r.continue.actions.every((a) => a.type === 'campaign/place')

/** Answer every setup placement with the option `choose` picks, and stop at the first turn. */
function setUp(
  players: number,
  seed: number,
  choose: (a: Ask, i: number) => Action = (a) => a.actions[0]!,
  extra: Partial<CampaignSetup> = {},
): { result: RuleResult; placers: FactionId[] } {
  let result = startGame(options(players, seed, extra), registry)
  const placers: FactionId[] = []
  for (let i = 0; isPlacement(result); i++) {
    const a = ask(result)
    placers.push(a.faction)
    result = applyExternal(result, choose(a, i), registry)
  }
  return { result, placers }
}

const ESCAPEY = /skip|cancel|pass|turn\/end/

/**
 * Play on with a fixed, seed-varied policy: mostly real actions, an escape every fifth step so
 * turns end and chapters turn over.
 */
function playOut(start: RuleResult, seed: number, steps = 6000): RuleResult {
  let r = start
  for (let i = 0; i < steps && r.continue.kind === 'ask'; i++) {
    const a = r.continue
    const real = a.actions.filter((x) => !ESCAPEY.test(x.type))
    const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : a.actions
    r = readOn(noSummit(applyExternal(r, pool[(seed * 7 + i * 13) % pool.length]!, registry), registry), registry)
  }
  return r
}

const at = (state: GameState, s: string) =>
  contentsOf(state.figures, Location.system(s)).map((id) => ({ id, ...parseFigureId(id) }))

const empireSystems = (state: GameState): string[] =>
  state.board.systems.filter((s) => at(state, s).some((f) => f.color === 'empire'))

describe('the boundary', () => {
  it('a campaign game names the campaign module first, on the full board, with the non-player colors', () => {
    const o = options(3, 1)
    expect(o).toEqual({
      board: 'BoardFull',
      factions: ['red', 'yellow', 'blue'],
      seed: 1,
      npcColors: ['empire', 'blights', 'free'],
      modules: ['campaign'],
      ext: { campaign: { fates: { red: 'steward', yellow: 'founder', blue: 'magnate' } } },
    })
    expect(isCampaign(o)).toBe(true)

    const state = createGame(o)
    expect(state.ruleChain[0]).toBe(CAMPAIGN_MODULE)
    expect(state.ruleChain.slice(1)).toEqual(createGame({ ...o, modules: [] }).ruleChain)
  })

  it('a base game never has the campaign module in its chain', () => {
    const base: NewGameOptions = { board: 'Board4MixUp1', factions: [...SEATS], seed: 1 }
    const lore: NewGameOptions = {
      board: 'Board3MixUp',
      factions: SEATS.slice(0, 3),
      seed: 1,
      leadersAndLore: { expansion: true, lorePerPlayer: 1 },
    }
    for (const o of [base, lore]) {
      expect(isCampaign(o)).toBe(false)
      // Under the campaign's own registry too: having the module available is not running it.
      expect(startGame(o, registry).state.ruleChain).not.toContain(CAMPAIGN_MODULE)
    }
  })

  it('a base game plays the same under the campaign registry as under the default one', () => {
    const base: NewGameOptions = { board: 'Board3MixUp', factions: SEATS.slice(0, 3), seed: 11 }
    let a = startGame(base, registry)
    let b = startGame(base, defaultRegistry())
    for (let i = 0; i < 300 && a.continue.kind === 'ask'; i++) {
      const pick = a.continue.actions[(i * 13 + 5) % a.continue.actions.length]!
      a = applyExternal(a, pick, registry)
      b = applyExternal(b, pick, defaultRegistry())
    }
    expect(a.state.log).toEqual(b.state.log)
    expect(a.state.journal).toEqual(b.state.journal)
    expect(a.continue).toEqual(b.continue)
  })

  it('a campaign game does not start in a build without the campaign module', () => {
    expect(() => startGame(options(4, 1), defaultRegistry())).toThrow(
      'rule module not registered: campaign',
    )
  })

  it('refuses a board, a color set or a variant that is not the campaign', () => {
    const o = options(4, 1)
    expect(() => startGame({ ...o, board: 'Board4MixUp1' }, registry)).toThrow('BoardFull')
    expect(() => startGame({ ...o, npcColors: ['empire', 'free'] }, registry)).toThrow('blights')
    expect(() =>
      startGame({ ...o, leadersAndLore: { expansion: false, lorePerPlayer: 1 } }, registry),
    ).toThrow('Leaders and Lore')
  })
})

describe('campaign setup', () => {
  it('opens in Act I, asking the first player to place', () => {
    const r = startGame(options(4, 3), registry)
    expect(r.state.act).toBe(1)
    expect(r.state.chapter).toBe(0)
    expect(ask(r).faction).toBe('red')
    expect(ask(r).prompt).toBe('Place a building and 3 ships in an Imperial system')
  })

  it('the Empire holds two neighboring clusters with one ship a system, and Blight the rest', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const { state } = startGame(options(4, seed), registry)
      const clusters = [...new Set(empireSystems(state).map((s) => system(s).cluster))].sort()
      expect(clusters).toHaveLength(2)
      // Neighbors around the six-cluster ring, stated here rather than read from the rule's table.
      const [a, b] = clusters as [number, number]
      expect((a % 6) + 1 === b || (b % 6) + 1 === a, `seed ${seed}: clusters ${a} and ${b}`).toBe(true)
      seen.add(clusters.join())

      for (const s of state.board.systems) {
        const here = at(state, s)
        const imperial = here.filter((f) => f.color === 'empire')
        const blight = here.filter((f) => f.color === 'blights')
        if (clusters.includes(system(s).cluster)) {
          expect(imperial.map((f) => f.piece)).toEqual(['Ship'])
          expect(blight).toEqual([])
        } else {
          expect(imperial).toEqual([])
          expect(blight.map((f) => f.piece)).toEqual(['Blight'])
          // Blight starts damaged.
          expect(state.damaged).toContain(blight[0]!.id)
        }
      }
    }
    // The roll is a roll: forty seeds reach all six pairs of neighbors.
    expect(seen.size).toBe(6)
    expect(EMPIRE_CLUSTER_PAIRS).toHaveLength(6)
  })

  it('one planet symbol keeps a Free city on each of its planets outside the Empire', () => {
    const symbols = new Set<string>()
    for (let seed = 1; seed <= 40; seed++) {
      const { state } = startGame(options(4, seed), registry)
      const free = state.board.systems.filter((s) => at(state, s).some((f) => f.color === 'free'))
      const symbol = [...new Set(free.map((s) => system(s).symbol))]
      expect(symbol).toHaveLength(1)
      expect(symbol[0]).not.toBe('Gate')
      symbols.add(symbol[0]!)

      const imperial = empireSystems(state)
      const expected = state.board.systems.filter(
        (s) => system(s).symbol === symbol[0] && !imperial.includes(s),
      )
      expect(free).toEqual(expected)
      for (const s of free) {
        expect(at(state, s).filter((f) => f.color === 'free').map((f) => f.piece)).toEqual(['City'])
      }
    }
    expect([...symbols].sort()).toEqual(['Arrow', 'Crescent', 'Hex'])
  })

  it('players place in seating order and then in reverse', () => {
    expect(setUp(4, 5).placers).toEqual([
      'red', 'yellow', 'blue', 'white', 'white', 'blue', 'yellow', 'red',
    ])
    expect(setUp(3, 5).placers).toEqual(['red', 'yellow', 'blue', 'blue', 'yellow', 'red'])
    expect(setUp(2, 5).placers).toEqual(['red', 'yellow', 'yellow', 'red'])
  })

  it('offers a City or a Starport in each Imperial system with an open slot, and nowhere else', () => {
    let r = startGame(options(4, 9), registry)
    while (isPlacement(r)) {
      const a = ask(r)
      const open = empireSystems(r.state).filter((s) => freeSlots(r.state, s) > 0)
      expect(a.actions.map((x) => `${String(x['system'])}/${String(x['piece'])}`)).toEqual(
        open.flatMap((s) => [`${s}/City`, `${s}/Starport`]),
      )
      // Take the last option, so slots fill and the offer has to shrink with them.
      r = applyExternal(r, a.actions[a.actions.length - 1]!, registry)
    }
  })

  it('a placement puts down the building and three ships and takes the planet resource', () => {
    const start = startGame(options(4, 9), registry)
    const choice = ask(start).actions.find((x) => x['piece'] === 'City')!
    const s = String(choice['system'])
    const after = applyExternal(start, choice, registry)

    const mine = at(after.state, s).filter((f) => f.color === 'red')
    expect(mine.map((f) => f.piece).sort()).toEqual(['City', 'Ship', 'Ship', 'Ship'])
    expect(after.state.log.at(-1)).toBe(
      `red placed a City and 3 Ships in ${s}, took ${system(s).resource}`,
    )
    expect(after.state.journal).toEqual([`campaign/place(faction="red",piece="City",system="${s}")`])
  })

  it('ends with every player on two buildings and six ships, and the Empire slots full', () => {
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 12; seed++) {
        // Alternate City and Starport, and move through the systems, so shapes vary by seed.
        const { result } = setUp(players, seed, (a, i) => a.actions[(seed + i * 3) % a.actions.length]!)
        const { state } = result
        const imperial = empireSystems(state)

        for (const f of state.factions) {
          const on = state.board.systems.flatMap((s) =>
            at(state, s).filter((x) => x.color === f).map((x) => ({ ...x, s })),
          )
          expect(on.filter((x) => x.piece === 'Ship')).toHaveLength(6)
          expect(on.filter((x) => x.piece === 'City' || x.piece === 'Starport')).toHaveLength(2)
          // Everything a player starts with is in a system the Empire holds.
          expect(on.every((x) => imperial.includes(x.s))).toBe(true)
        }
        for (const s of imperial) expect(freeSlots(state, s)).toBe(0)

        // Setup is over: the base turn loop has dealt chapter 1 and asks its own first question —
        // the first player's lead, or at two players the base game's mulligan.
        expect(state.chapter).toBe(1)
        const first = ask(result)
        expect(first.actions.some((x) => x.type === 'campaign/place')).toBe(false)
        if (players > 2) {
          expect(first.faction).toBe('red')
          expect(first.actions.some((x) => x.type === 'turn/lead')).toBe(true)
        } else {
          expect(first.actions.map((x) => x.type)).toEqual(['turn/mulligan', 'turn/keep-hand'])
        }
      }
    }
  })

  it('the log sets the table before the placements, and fills the open slots after them', () => {
    for (const players of [2, 3]) {
      const { log } = setUp(players, 3).result.state
      const at = (start: string): number => log.findIndex((l) => l.startsWith(start))
      const placed = log.map((l) => / placed a (City|Starport) and 3 Ships in /.test(l))
      expect(placed.filter(Boolean)).toHaveLength(players * 2)

      for (const line of ['red became the First Regent', 'The Imperial Policy is ', 'The Court: the Imperial Council in session']) {
        expect(at(line)).toBeGreaterThan(-1)
        expect(at(line)).toBeLessThan(placed.indexOf(true))
      }
      // Two clusters hold eight or nine slots, so two or three players leave some for Free cities.
      expect(at('Free cities fill the open slots in ')).toBeGreaterThan(placed.lastIndexOf(true))
    }
  })

  it('is the same setup from the same seed', () => {
    const a = setUp(4, 21).result.state
    const b = setUp(4, 21).result.state
    expect(a.log).toEqual(b.log)
    expect(a.journal).toEqual(b.journal)
    expect(setUp(4, 22).result.state.log).not.toEqual(a.log)
  })
})

describe('the table set before the players (p4-6)', () => {
  const TABLE = { tableFirst: true } as const
  const isFate = (r: RuleResult): boolean =>
    r.continue.kind === 'ask' && r.continue.actions.every((a) => a.type === 'campaign/keep-fate')

  /** Keep the first Fate card offered and take the first placement, to the first turn. */
  function seated(players: number, seed: number, extra: Partial<CampaignSetup>): RuleResult {
    let r = startGame(options(players, seed, extra), registry)
    while (isFate(r) || isPlacement(r)) r = applyExternal(r, ask(r).actions[0]!, registry)
    return r
  }
  const line = (log: readonly string[], start: string): number => log.findIndex((l) => l.startsWith(start))

  it('the fates are drawn with the Court, the Policy, the Empire, the Free cities and the Blight on the table', () => {
    for (const players of [2, 3, 4]) {
      const r = startGame(options(players, 3, { ...TABLE, drawFates: true }), registry)
      expect(isFate(r)).toBe(true)
      const { log } = r.state
      const order = [
        'The Imperial Policy is ',
        'The Court: the Imperial Council in session',
        'The Empire controls clusters ',
        'Blight spreads through the rest of the map',
        'Free cities remain on the ',
        'Each player drew two Fate cards',
      ].map((start) => line(log, start))
      expect(order.every((at) => at > -1)).toBe(true)
      expect(order).toEqual([...order].sort((a, b) => a - b))
      expect(empireSystems(r.state)).toHaveLength(8)
      expect(campaignState(r.state).firstRegent).toBeUndefined()
    }
  })

  it('the First Regent tile goes out once every fate is set up, and then the placements begin', () => {
    const r = startGame(options(4, 3, { ...TABLE, drawFates: true }), registry)
    let s = r
    while (isFate(s)) s = applyExternal(s, ask(s).actions[0]!, registry)
    expect(isPlacement(s)).toBe(true)
    const { log } = s.state
    const regent = log.findIndex((l) => l.endsWith(' became the First Regent'))
    expect(regent).toBeGreaterThan(line(log, 'Everyone has chosen, and the Fate cards are revealed'))
    expect(regent).toBeGreaterThan(line(log, 'Free cities remain on the '))
  })

  it('named fates set up after the table too, and a Steward still takes the tile', () => {
    const { log } = seated(4, 3, { ...TABLE, fates: { blue: 'steward', yellow: 'magnate' } }).state
    expect(line(log, 'blue is the Steward')).toBeGreaterThan(line(log, 'Free cities remain on the '))
    expect(line(log, 'yellow is the Magnate')).toBeGreaterThan(line(log, 'The Court: the Imperial Council'))
    expect(log.filter((l) => l.endsWith(' became the First Regent'))).toEqual(['blue became the First Regent'])
  })

  it("the Caretaker's Golems sleep at the gates outside the Empire, placed at its setup", () => {
    for (const fates of [{ white: 'caretaker' as const }, { red: 'caretaker' as const }]) {
      const { state } = seated(4, 7, { ...TABLE, fates })
      const golems = golemsInPlay(state)
      expect(golems).toHaveLength(4)
      const imperial = campaignState(state).imperialClusters
      for (const g of golems) {
        const gate = golemGate(state, g)!
        expect(system(gate).isGate).toBe(true)
        expect(imperial).not.toContain(system(gate).cluster)
      }
      const { log } = state
      expect(state.log.filter((l) => l.startsWith('Sleeping Golems were placed at '))).toHaveLength(1)
      expect(line(log, 'Sleeping Golems were placed at ')).toBeGreaterThan(line(log, 'The Empire controls clusters '))
    }
  })

  it('whole games set up this way play to the end of Act I', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const start = seated(4, seed, { ...TABLE, drawFates: true, randomInitiative: true })
      const end = playOut(start, seed)
      expect(end.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(end.state.chapter).toBe(3)
    }
  })
})

describe('the initiative at setup (p4, 1B)', () => {
  const RANDOM = { randomInitiative: true } as const
  const first = (r: RuleResult): FactionId => r.state.initiativeOrder[0]!

  it('goes to the first seat when the game does not ask for a random player, and draws nothing', () => {
    const { result } = setUp(4, 5)
    expect(result.state.initiativeOrder).toEqual(SEATS)
    expect(result.state.log.some((l) => l.endsWith('takes the initiative'))).toBe(false)
    expect(options(4, 5).ext).toEqual({ campaign: { fates: fatesForSeats(SEATS) } })
    expect(options(4, 5, RANDOM).ext).toEqual({ campaign: { randomInitiative: true, fates: fatesForSeats(SEATS) } })
  })

  it('goes to a random player, each seat in some game, and turn order goes on clockwise from them', () => {
    const held = new Set<FactionId>()
    for (let seed = 1; seed <= 24; seed++) {
      const r = startGame(options(4, seed, RANDOM), registry)
      const holder = first(r)
      held.add(holder)
      const at = SEATS.indexOf(holder)
      expect(r.state.initiativeOrder).toEqual([...SEATS.slice(at), ...SEATS.slice(0, at)])
      expect(r.state.log[0]).toBe(`${holder} takes the initiative`)
    }
    expect([...held].sort()).toEqual([...SEATS].sort())
  })

  it('the holder is First Regent, places first, and the rest place in turn order and then in reverse', () => {
    // With no Steward or Admiral at the table, which would take the tile themselves.
    const fates = { red: 'founder', yellow: 'magnate', blue: 'advocate', white: 'partisan' } as const
    for (const players of [2, 3, 4]) {
      for (let seed = 1; seed <= 6; seed++) {
        const { result, placers } = setUp(players, seed, undefined, { ...RANDOM, fates })
        const order = result.state.initiativeOrder
        expect(placers).toEqual([...order, ...[...order].reverse()])
        expect(campaignState(result.state).firstRegent).toBe(order[0])
        expect(result.state.log).toContain(`${order[0]} became the First Regent`)
      }
    }
  })

  it('the holder leads the first round, and with two players the other may draw a new hand', () => {
    const led = new Set<FactionId>()
    for (let seed = 1; seed <= 8; seed++) {
      const four = setUp(4, seed, undefined, RANDOM).result
      expect(ask(four).faction).toBe(first(four))
      led.add(first(four))

      const two = setUp(2, seed, undefined, RANDOM).result
      expect(ask(two).prompt).toBe('Keep this hand, or draw a new six?')
      expect(ask(two).faction).toBe(two.state.initiativeOrder[1])
    }
    expect(led.size).toBeGreaterThan(1)
  })

  it('a fate that brings the First Regent tile keeps it, whoever holds the initiative', () => {
    for (let seed = 1; seed <= 8; seed++) {
      const { result } = setUp(4, seed, undefined, { ...RANDOM, fates: { white: 'steward' } })
      expect(campaignState(result.state).firstRegent).toBe('white')
    }
  })
})

describe('Act I', () => {
  it('stops after three chapters and names the power leader, at four players', () => {
    for (const players of [4]) {
      for (let seed = 1; seed <= 6; seed++) {
        const end = playOut(setUp(players, seed).result, seed)
        expect(end.continue.kind, `${players}p seed ${seed}`).toBe('gameOver')
        expect(end.state.isOver).toBe(true)
        expect(end.state.chapter).toBe(3)
        expect(ACT_ONE_CHAPTERS).toBe(3)

        const top = Math.max(...end.state.factions.map((f) => end.state.power[f] ?? 0))
        expect(end.state.winners).toHaveLength(1)
        expect(end.state.power[end.state.winners[0]!] ?? 0).toBe(top)
        if (end.continue.kind === 'gameOver') {
          expect(end.continue.reason).toContain('Act I ended after 3 chapters')
        }
      }
    }
  })

  it('goes on into Act II at two and three players, with fates built for it, and stops after its three chapters', () => {
    const played = new Set<string>()
    for (const [players, seed] of [2, 3].flatMap((p) => [1, 2, 3, 4, 5, 6].map((n) => [p, n] as const))) {
      const end = playOut(setUp(players, seed).result, seed)
      expect(end.continue.kind, `${players}p seed ${seed}`).toBe('gameOver')
      expect(end.state.act).toBe(2)
      expect(end.state.chapter).toBe(3)
      const fates = Object.values(campaignState(end.state).fates)
      expect(fates).toHaveLength(players)
      for (const fate of fates) {
        expect(isBuilt(fate, 2), `${players}p seed ${seed}: ${fate}`).toBe(true)
        played.add(fate)
      }
      const top = Math.max(...end.state.factions.map((f) => end.state.power[f] ?? 0))
      expect(end.state.winners).toHaveLength(1)
      expect(end.state.power[end.state.winners[0]!] ?? 0).toBe(top)
      if (end.continue.kind === 'gameOver') expect(end.continue.reason).toContain('Act II ended after 3 chapters')
    }
    expect([...played].sort()).toEqual(['blight-speaker', 'pathfinder', 'pirate'])
  })

  it('plays to its end from a random first player, and each player leads it in some game', () => {
    const holders = new Set<FactionId>()
    for (let seed = 1; seed <= 12; seed++) {
      const start = setUp(4, seed, undefined, { randomInitiative: true }).result
      holders.add(start.state.initiativeOrder[0]!)
      const end = playOut(start, seed)
      expect(end.continue.kind, `seed ${seed}`).toBe('gameOver')
      expect(end.state.chapter).toBe(3)
    }
    expect(holders.size).toBe(4)
  })

  it('does not end on power before the third chapter, as the base game would', () => {
    const { state } = setUp(4, 2).result
    // 99 power clears any base-game threshold; an act has none.
    const runaway: GameState = { ...state, chapter: 1, power: { ...state.power, red: 99 } }
    const check: Action = { type: 'ambition/check-win' }

    const campaign = CampaignModule.perform(runaway, check)
    expect(campaign.continue.kind).toBe('milestone')
    expect(campaign.state.isOver).toBe(false)

    // The same position one module down the chain is the base rule, and it ends the game.
    const base = registry.get('ambitions').perform(runaway, check)
    expect(base.continue.kind).toBe('gameOver')
  })

  it('leaves every action but setup and the chapter check to the base rules', () => {
    const { result } = setUp(4, 2)
    for (const action of ask(result).actions) {
      expect(CampaignModule.perform(result.state, action).continue.kind).toBe('unhandled')
    }
  })
})

describe('save, load and undo', () => {
  it('a campaign game round-trips through its save file', () => {
    const o = options(4, 8)
    const played = playOut(setUp(4, 8).result, 8, 250)
    const { options: loadedOptions, result } = loadGame(serializeGame(o, played), registry)

    expect(loadedOptions).toEqual(o)
    expect(result.state.journal).toEqual(played.state.journal)
    expect(result.state.log).toEqual(played.state.log)
    expect(result.continue).toEqual(played.continue)
  })

  it('a campaign save does not load in a build without the campaign module', () => {
    const o = options(4, 8)
    const json = serializeGame(o, setUp(4, 8).result)
    expect(() => loadGame(json, defaultRegistry())).toThrow('rule module not registered: campaign')
  })

  it('undo steps back through a setup placement', () => {
    const o = options(3, 4)
    const first = startGame(o, registry)
    const placed = applyExternal(first, ask(first).actions[0]!, registry)
    const back = undo(o, placed, registry)

    expect(back.state.journal).toEqual([])
    expect(back.continue).toEqual(first.continue)
    expect(back.state.log).toEqual(first.state.log)
  })
})
