import { describe, expect, it } from 'vitest'

import {
  AMBITIONS,
  CLOUD_CITIES,
  COLOR_IDS,
  Continue,
  CourtPile,
  FACTION_IDS,
  Location,
  RESOURCES,
  ResourceSlot,
  RuleRegistry,
  advance,
  allSystems,
  areConnected,
  board,
  boardNames,
  battleFleet,
  boardsFor,
  canBattle,
  catapultPorts,
  colorWord,
  connected,
  contentsOf,
  createGame,
  decodeAction,
  defaultRegistry,
  digest,
  alsoBuildings,
  alsoShips,
  connectedSystems,
  encodeAction,
  guidable,
  guideLanes,
  hasFreshStarport,
  offerSprint,
  prunable,
  figureId,
  freeSlots,
  gain,
  heldTokens,
  interceptionRisk,
  isFaction,
  move,
  martyrPairs,
  metric,
  nextInt,
  observe,
  parseFigureId,
  parseResourceToken,
  phantomHolding,
  pieceName,
  planetResource,
  prependRuleModule,
  registerAll,
  rng,
  ruleValue,
  rules,
  shuffle,
  sideName,
  slotsOf,
  startGame,
  stillAttacking,
  supplyOf,
  takeAmbitionMarker,
  SPRINTER_DRIVES,
  SWORN_GUARDIANS,
  TYRANTS_AUTHORITY,
  targetsAt,
  unhandled,
  withArticle,
} from '../src/index.js'
import type { Action, ColorId, FactionId, GameState, RuleModule } from '../src/index.js'

const THREE = ['red', 'yellow', 'blue'] as const
const FOUR = ['red', 'yellow', 'blue', 'white'] as const

describe('ids: Color and Faction are distinct', () => {
  it('factions are the four player colors', () => {
    expect([...FACTION_IDS]).toEqual(['red', 'yellow', 'blue', 'white'])
  })

  it('colors include rules-driven NPCs that are not factions', () => {
    expect(COLOR_IDS).toContain('blights')
    expect(isFaction('blights')).toBe(false)
    expect(isFaction('red')).toBe(true)
  })

  it('figure ids round-trip', () => {
    const id = figureId('red', 'Ship', 3)
    expect(id).toBe('red/Ship/3')
    expect(parseFigureId(id)).toEqual({ color: 'red', piece: 'Ship', index: 3 })
  })

  it('the log names a player by color and the rules-driven colors by name', () => {
    expect(COLOR_IDS.map(sideName)).toEqual(['red', 'yellow', 'blue', 'white', 'the Empire', 'the Blight', 'the Free States'])
    expect(COLOR_IDS.map(colorWord)).toEqual(['red', 'yellow', 'blue', 'white', 'Imperial', 'Blight', 'Free'])
    expect(pieceName('blue', 'Ship')).toBe('blue Ship')
    expect(pieceName('empire', 'Ship')).toBe('Imperial Ship')
    expect(pieceName('free', 'City')).toBe('Free City')
    expect(pieceName('blights', 'Blight')).toBe('Blight')
    expect(withArticle(pieceName('red', 'Ship'))).toBe('a red Ship')
    expect(withArticle(pieceName('empire', 'Ship'))).toBe('an Imperial Ship')
    expect(withArticle(pieceName('blights', 'Blight'))).toBe('a Blight')
  })
})

describe('board topology', () => {
  it('exposes every board variant', () => {
    expect([...boardNames()].sort()).toEqual([
      'Board2Frontiers',
      'Board2Homelands',
      'Board2MixUp1',
      'Board2MixUp2',
      'Board3CoreConflict',
      'Board3Frontiers',
      'Board3Homelands',
      'Board3MixUp',
      'Board4Frontiers',
      'Board4MixUp1',
      'Board4MixUp2',
      'Board4MixUp3',
      'BoardFull',
    ])
  })

  it('offers all four printed setups at each of 2, 3 and 4 players', () => {
    expect(boardsFor(2)).toHaveLength(4)
    expect(boardsFor(3)).toHaveLength(4)
    expect(boardsFor(4)).toHaveLength(4)
  })

  it('2p and 3p boards use 4 clusters, 4p boards use 5, campaign uses 6', () => {
    // Setup J: two clusters go out of play at 2-3 players, one at 4.
    for (const b of boardsFor(2)) expect(b.clusters).toHaveLength(4)
    for (const b of boardsFor(3)) expect(b.clusters).toHaveLength(4)
    for (const b of boardsFor(4)) expect(b.clusters).toHaveLength(5)
    expect(board('BoardFull').clusters).toHaveLength(6)
  })

  /*
   * Starting positions had no coverage at all, which is how a bad port would have gone unnoticed:
   * a seat pointing at an out-of-play cluster, or two players sharing a home system, produces a
   * board that looks fine and deals an illegal setup.
   */
  it('every seat starts on real, in-play, distinct systems', () => {
    for (const name of boardNames()) {
      const b = board(name)
      if (b.starting.length === 0) continue // campaign board deals no seats

      expect(b.starting, `${name} seats`).toHaveLength(b.players)

      const claimed = new Set<string>()
      for (const [city, starport, fleets] of b.starting) {
        for (const home of [city, starport]) {
          expect(b.systems, `${name}: ${home} is on the board`).toContain(home)
          expect(home.endsWith('-Gate'), `${name}: ${home} is a planet, not a gate`).toBe(false)
          // Two seats sharing a home system would be an illegal deal.
          expect(claimed.has(home), `${name}: ${home} claimed twice`).toBe(false)
          claimed.add(home)
        }
        for (const fleet of fleets) {
          expect(b.systems, `${name}: ${fleet} is on the board`).toContain(fleet)
        }
        /*
         * Setup N: 2 ships go in *one* system at 3-4 players and *two* at 2 players — and the
         * second of the pair is a planet, not another gate. "Every fleet starts at a gate" held
         * for every 3-4 player seat and is exactly the wrong generalisation to carry into 2p, so
         * the shape is asserted per player count instead.
         */
        const gates = fleets.filter((f) => f.endsWith('-Gate'))
        if (b.players === 2) {
          expect(fleets, `${name}: 2p seats hold two fleet systems`).toHaveLength(2)
          expect(gates, `${name}: exactly one of the two is a gate`).toHaveLength(1)
        } else {
          expect(fleets, `${name}: 3-4p seats hold one fleet system`).toHaveLength(1)
          expect(gates, `${name}: which is a gate`).toHaveLength(1)
        }
      }
    }
  })

  it('every board deals a playable opening position', () => {
    for (const b of [...boardsFor(3), ...boardsFor(4)]) {
      const factions = ['red', 'yellow', 'blue', 'white'].slice(0, b.players) as FactionId[]
      const result = startGame({ board: b.name, factions, seed: 7 })
      expect(result.continue.kind, `${b.name} reaches a decision`).toBe('ask')

      // Setup put each seat's City and Starport on the systems the board names.
      b.starting.forEach(([city, starport], i) => {
        const faction = factions[i]!
        const at = (sys: string) => contentsOf(result.state.figures, Location.system(sys))
        expect(at(city).some((id) => id === `${faction}/City/1`), `${b.name} seat ${i + 1} city`).toBe(true)
        expect(
          at(starport).some((id) => id.startsWith(`${faction}/Starport/`)),
          `${b.name} seat ${i + 1} starport`,
        ).toBe(true)
      })
    }
  })

  it('excludes the campaign board from base-game options', () => {
    expect(boardsFor(3).map((b) => b.name)).not.toContain('BoardFull')
    expect(board('BoardFull').campaignOnly).toBe(true)
  })

  it('adjacency is symmetric on every board', () => {
    for (const name of boardNames()) {
      const b = board(name)
      for (const from of b.systems) {
        for (const to of connected(b, from)) {
          expect(areConnected(b, to, from), `${to} -> ${from} on ${name}`).toBe(true)
        }
      }
    }
  })

  it('Arrow and Hex are not directly connected within a cluster', () => {
    const b = board('BoardFull')
    expect(areConnected(b, '1-Arrow', '1-Hex')).toBe(false)
    expect(areConnected(b, '1-Arrow', '1-Crescent')).toBe(true)
  })

  it('carries the two special cross-cluster planet links', () => {
    const b = board('BoardFull')
    expect(areConnected(b, '6-Arrow', '5-Hex')).toBe(true)
    expect(areConnected(b, '3-Arrow', '2-Hex')).toBe(true)
  })

  it('closes the gate ring across out-of-play clusters', () => {
    // Board3MixUp uses 2,3,5,6 — so 3-Gate's next in the ring is 5-Gate.
    const b = board('Board3MixUp')
    expect(areConnected(b, '3-Gate', '5-Gate')).toBe(true)
  })

  it('rejects an unknown board rather than defaulting', () => {
    expect(() => board('Standard')).toThrow(/unknown board/)
  })

  it('flags the fate-only system and keeps it off every board', () => {
    const passage = allSystems().find((s) => s.id === '7-Gate')
    expect(passage?.fateOnly).toBe(true)
    for (const name of boardNames()) {
      expect(board(name).systems).not.toContain('7-Gate')
    }
  })
})

describe('rng is seeded, immutable and deterministic', () => {
  it('same seed gives the same sequence', () => {
    const a = draw(rng(42))
    const b = draw(rng(42))
    expect(a).toEqual(b)
  })

  it('different seeds diverge', () => {
    expect(draw(rng(1))).not.toEqual(draw(rng(2)))
  })

  it('does not mutate the generator it was given', () => {
    const start = rng(7)
    nextInt(start, 100)
    nextInt(start, 100)
    const [first] = nextInt(start, 100)
    const [again] = nextInt(start, 100)
    expect(first).toBe(again)
  })

  it('shuffle is a permutation and leaves the input alone', () => {
    const input = [1, 2, 3, 4, 5, 6, 7, 8]
    const [out] = shuffle(rng(9), input)
    expect(out.sort((x, y) => x - y)).toEqual(input)
  })

  function draw(seed: ReturnType<typeof rng>): number[] {
    const out: number[] = []
    let current = seed
    for (let i = 0; i < 12; i++) {
      const [n, next] = nextInt(current, 1000)
      out.push(n)
      current = next
    }
    return out
  }
})

describe('rule chain lives in state and is modifiable at runtime', () => {
  const Interceptor: RuleModule = {
    id: 'interceptor',
    perform(state, action) {
      if (action.type === 'chapter/start') {
        return { state: { ...state, chapter: 99 }, continue: Continue.gameOver([], 'intercepted') }
      }
      return unhandled(state)
    },
  }

  it('is a list of ids on the state, not a static list', () => {
    const state = createGame({ board: 'Board3MixUp', factions: THREE, seed: 1 })
    expect(state.ruleChain).toEqual([
      'setup',
      'turn',
      'ambitions',
      'standard-actions',
      'battle',
      'vox',
    ])
  })

  it('options can name modules that go ahead of the base chain', () => {
    const base = { board: 'Board3MixUp', factions: THREE, seed: 1 }
    const plain = createGame(base).ruleChain

    // Absent and empty are the base chain exactly, so a base game is unchanged by the option.
    expect(createGame({ ...base, modules: [] }).ruleChain).toEqual(plain)
    expect(createGame({ ...base, modules: ['interceptor'] }).ruleChain).toEqual([
      'interceptor',
      ...plain,
    ])
    // Ahead of Leaders and Lore's module as well, which still leads the base modules.
    const lore = { ...base, leadersAndLore: { expansion: false, lorePerPlayer: 1 } }
    expect(createGame(lore).ruleChain).toEqual(['leaders', ...plain])
    expect(createGame({ ...lore, modules: ['interceptor'] }).ruleChain).toEqual([
      'interceptor',
      'leaders',
      ...plain,
    ])
  })

  it('a named module handles its actions from the first step of the game', () => {
    const registry = defaultRegistry().register(Interceptor)
    const started = startGame(
      { board: 'Board3MixUp', factions: THREE, seed: 1, modules: ['interceptor'] },
      registry,
    )
    // Setup ran under the base rules; the first chapter start was the interceptor's.
    expect(started.state.chapter).toBe(99)
    expect(started.continue.kind).toBe('gameOver')
  })

  it('options may give a named module what it starts with, and the engine only carries it', () => {
    const registry = defaultRegistry().register(Interceptor)
    const started = startGame(
      { board: 'Board3MixUp', factions: THREE, seed: 1, modules: ['interceptor'], ext: { interceptor: { depth: 3 } } },
      registry,
    )
    expect(started.state.ext).toEqual({ interceptor: { depth: 3 } })
    // A game given none starts with none, exactly as before the option existed.
    expect(startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 }).state.ext).toEqual({})
  })

  it('a game naming a module the registry lacks fails with that module named', () => {
    expect(() =>
      startGame({ board: 'Board3MixUp', factions: THREE, seed: 1, modules: ['interceptor'] }),
    ).toThrow('rule module not registered: interceptor')
  })

  it('a module prepended mid-game intercepts ahead of existing rules', () => {
    // This is what a fate does when it attaches during a campaign.
    const registry = defaultRegistry().register(Interceptor)
    const before = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 })
    expect(before.state.chapter).toBe(1)

    const patched = prependRuleModule(before.state, 'interceptor')
    const after = advance(patched, { type: 'chapter/start' }, registry)
    expect(after.state.chapter).toBe(99)
    expect(after.continue.kind).toBe('gameOver')
  })

  it('throws a legible error when nothing handles an action', () => {
    const state = createGame({ board: 'Board3MixUp', factions: THREE, seed: 1 })
    expect(() => advance(state, { type: 'nonsense/action' }, defaultRegistry())).toThrow(
      /no rule module handled action: nonsense\/action/,
    )
  })

  it('registry rejects duplicate module ids', () => {
    const registry = new RuleRegistry().register(Interceptor)
    expect(() => registry.register(Interceptor)).toThrow(/already registered/)
  })
})

describe('setup runs as actions', () => {
  it('reaches a decision point with pieces on the board', () => {
    const { state, continue: c } = startGame({
      board: 'Board4MixUp1',
      factions: FOUR,
      seed: 5,
    })

    expect(c.kind).toBe('ask')
    expect(state.chapter).toBe(1)
    expect(state.current).toBe('red')

    // 4 seats x (1 city + 3 ships + 1 starport + 3 ships + 2 ships) = 40 pieces placed.
    const onBoard = state.board.systems.flatMap((s) => [
      ...state.figures.contents.get(Location.system(s))!,
    ])
    expect(onBoard).toHaveLength(40)
  })

  it('places each faction per the board starting positions', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 5 })
    const [city] = board('Board3MixUp').starting[0]!
    const there = state.figures.contents.get(Location.system(city))!
    expect(there.filter((id) => id.startsWith('red/City/'))).toHaveLength(1)
    expect(there.filter((id) => id.startsWith('red/Ship/'))).toHaveLength(3)
  })

  it('leaves unplaced pieces in reserve', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 5 })
    const reserve = state.figures.contents.get(Location.reserve('red'))!
    expect(reserve.filter((id) => id.startsWith('red/City/'))).toHaveLength(4)
    expect(reserve.filter((id) => id.startsWith('red/Ship/'))).toHaveLength(15 - 8)
  })

  it('rejects a faction count the board cannot seat', () => {
    expect(() => createGame({ board: 'Board3MixUp', factions: FOUR, seed: 1 })).toThrow(
      /seats 3 factions, got 4/,
    )
  })

  it('is deterministic — same seed, same final state digest', () => {
    const a = startGame({ board: 'Board4MixUp2', factions: FOUR, seed: 11 })
    const b = startGame({ board: 'Board4MixUp2', factions: FOUR, seed: 11 })
    expect(digest(a.state.figures)).toBe(digest(b.state.figures))
  })
})

describe('tracker', () => {
  it('refuses to move a piece that is not registered', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 })
    expect(() => moveVia(state, 'red/Ship/999', Location.scrap())).toThrow(/not registered/)
  })

  it('refuses to move to an unregistered location', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 })
    expect(() => moveVia(state, 'red/Ship/1', Location.system('9-Gate'))).toThrow(
      /not registered/,
    )
  })

  it('does not mutate the tracker it was given', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 })
    const before = digest(state.figures)
    moveVia(state, 'red/Ship/1', Location.scrap())
    expect(digest(state.figures)).toBe(before)
  })

  function moveVia(state: GameState, id: string, to: string) {
    return move(state.figures, id, to)
  }
})

describe('action encoding round-trips', () => {
  const cases: Action[] = [
    { type: 'setup/start' },
    { type: 'setup/seat', seat: 2 },
    { type: 'move', from: '1-Hex', to: '1-Gate', figures: ['red/Ship/1', 'red/Ship/2'] },
    { type: 'declare', ambition: 'Tycoon', value: null },
    { type: 'note', text: 'has, a comma and "quotes"' },
  ]

  for (const action of cases) {
    it(`round-trips ${action.type}`, () => {
      expect(decodeAction(encodeAction(action))).toEqual(action)
    })
  }

  it('is stable regardless of field order', () => {
    expect(encodeAction({ type: 'x', b: 1, a: 2 })).toBe(encodeAction({ type: 'x', a: 2, b: 1 }))
  })
})

describe('observed state is the bot boundary', () => {
  it('redacts the rng so a bot cannot predict dice', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 3 })
    const view = observe(state, 'red')
    expect('rng' in view).toBe(false)
    expect('journal' in view).toBe(false)
  })

  it('carries whose view it is', () => {
    const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 3 })
    expect(observe(state, 'yellow').self).toBe('yellow')
  })
})

describe('rule hooks: where a mode changes a base rule', () => {
  const { state } = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 })
  const fleetOf = (st: GameState, faction: FactionId, s: string): string[] =>
    contentsOf(st.figures, Location.system(s)).filter((id) => {
      const f = parseFigureId(id)
      return f.color === faction && f.piece === 'Ship'
    })
  // A system red controls at the start: its ships and nobody else's.
  const home = state.board.systems.find((s) => fleetOf(state, 'red', s).length > 0)!

  it('a base game has no hooks and no module state', () => {
    expect(state.hooks).toEqual({})
    expect(state.ext).toEqual({})
  })

  it('ruleValue: a hook answers for a color, and undefined leaves the base rule', () => {
    const hooked: GameState = {
      ...state,
      hooks: { ruleValue: (_state, color) => (color === 'yellow' ? 50 : undefined) },
    }
    expect(rules(state, 'red', home)).toBe(true)
    expect(ruleValue(hooked, 'yellow', home)).toBe(50)
    // Red is still worth its fresh ships; it is outranked, not changed.
    expect(ruleValue(hooked, 'red', home)).toBe(ruleValue(state, 'red', home))
    expect(rules(hooked, 'red', home)).toBe(false)
    expect(rules(hooked, 'yellow', home)).toBe(true)
  })

  it('mayHarm: a protected color is not a target, and a battle with no target is not offered', () => {
    // Put one yellow ship beside red's fleet, so there is a battle to offer.
    const yellowShip = state.board.systems.flatMap((s) => fleetOf(state, 'yellow', s))[0]!
    const met: GameState = {
      ...state,
      figures: move(state.figures, yellowShip, Location.system(home)),
    }
    expect(targetsAt(met, home, 'red')).toEqual(['yellow'])
    expect(canBattle(met, 'red')).toBe(true)

    const asked: string[] = []
    const truce: GameState = {
      ...met,
      hooks: {
        mayHarm: (_state, attacker, target, s) => {
          asked.push(`${attacker} on ${target} in ${s}`)
          return target === 'yellow' ? false : undefined
        },
      },
    }
    expect(targetsAt(truce, home, 'red')).toEqual([])
    expect(canBattle(truce, 'red')).toBe(false)
    expect(asked).toContain(`red on yellow in ${home}`)
    // The other way round is not protected by this hook, and undefined means the base rule.
    expect(targetsAt(truce, home, 'yellow')).toEqual(['red'])

    // Harm is not only battle. Survival Overrides destroys a ship outright, and the same hook
    // keeps a protected color out of its victims.
    // One pairing for each of red's fresh ships there, each naming the same victims.
    const victims = (s: GameState): string[] => [
      ...new Set(
        martyrPairs(s, 'red')
          .filter((p) => p.system === home)
          .flatMap((p) => p.victims),
      ),
    ]
    expect(victims(met)).toEqual([yellowShip])
    expect(victims(truce)).toEqual([])
  })

  it('hitsToHarm: a mode may name a piece that takes ship-hits, and what it costs', () => {
    /*
     * A yellow agent standing in red's system: neither a ship nor a building, so the base rules
     * have nothing to hit. Each run starts with one self-hit, because assigning a hit is what
     * asks the next question.
     */
    const agent = contentsOf(state.figures, Location.reserve('yellow')).find((id) =>
      id.startsWith('yellow/Agent/'),
    )!
    const field: GameState = {
      ...state,
      figures: move(state.figures, agent, Location.system(home)),
    }
    const mine = fleetOf(field, 'red', home)[0]!
    const ctx = (ships: number) => ({
      faction: 'red',
      system: home,
      enemy: 'yellow',
      self: 1,
      ships,
      buildings: 0,
      keys: 0,
      razed: false,
      then: { type: 'turn/lead-main', faction: 'red' },
    })
    const afterSelfHit = (st: GameState, ships: number) =>
      advance(st, { type: 'battle/hit', ctx: ctx(ships), phase: 'self', target: mine }, defaultRegistry())
    const hitsOn = (c: Continue): string[] =>
      c.kind === 'ask' ? c.actions.filter((a) => a.type === 'battle/hit').map((a) => String(a['target'])) : []

    // Base rule: nothing to hit, so the ship-hits go nowhere.
    expect(hitsOn(afterSelfHit(field, 2).continue)).toEqual([])

    const tough: GameState = {
      ...field,
      hooks: { hitsToHarm: (_state, piece) => (piece === agent ? 2 : undefined) },
    }
    // Two hits reach it; one does not.
    expect(hitsOn(afterSelfHit(tough, 1).continue)).toEqual([])
    const offered = afterSelfHit(tough, 3)
    expect(hitsOn(offered.continue)).toEqual([agent])

    // Taking it spends two of the three, and the one left cannot harm it again.
    const hit = offered.continue.kind === 'ask' ? offered.continue.actions[0]! : undefined
    const after = advance(offered.state, hit!, defaultRegistry())
    expect(after.state.damaged).toContain(agent)
    expect(hitsOn(after.continue)).toEqual([])
    expect(after.continue.kind === 'ask' && after.continue.actions[0]!.type).toBe('battle/finish')
  })

  it('hitsToHarm: is told who attacks in a battle, and of nobody for the volley of Galactic Rifles', () => {
    const agent = contentsOf(state.figures, Location.reserve('yellow')).find((id) => id.startsWith('yellow/Agent/'))!
    const told: unknown[] = []
    const field: GameState = {
      ...state,
      figures: move(state.figures, agent, Location.system(home)),
      hooks: { hitsToHarm: (_state, piece, attacker) => (piece === agent ? (told.push(attacker), 1) : undefined) },
    }
    const ctx = { faction: 'red', system: home, enemy: 'yellow', self: 0, ships: 2, buildings: 0, keys: 0, razed: false, then: { type: 'turn/lead-main', faction: 'red' } }
    const hit = (extra: object) =>
      advance(field, { type: 'battle/hit', ctx: { ...ctx, ...extra }, phase: 'ships', target: agent }, defaultRegistry())
    expect(hit({}).state.damaged).toContain(agent)
    expect(new Set(told)).toEqual(new Set(['red']))
    told.length = 0
    hit({ rifles: true })
    expect(new Set(told)).toEqual(new Set([undefined]))
  })

  describe('the later hooks', () => {
    const STOP = { type: 'turn/lead-main', faction: 'red' } as const
    const reserveOf = (st: GameState, color: string, piece: string): string =>
      contentsOf(st.figures, Location.reserve(color as FactionId)).find((id) => id.startsWith(`${color}/${piece}/`))!
    // Red's fleet at home, joined by one yellow ship and one blue ship.
    const yellowShip = reserveOf(state, 'yellow', 'Ship')
    const blueShip = reserveOf(state, 'blue', 'Ship')
    const crowd: GameState = {
      ...state,
      figures: move(move(state.figures, yellowShip, Location.system(home)), blueShip, Location.system(home)),
    }
    const mine = fleetOf(crowd, 'red', home)

    it('battleFleet: a mode may add ships to a side, for its dice and for the hits it takes', () => {
      const allied: GameState = {
        ...crowd,
        hooks: { battleFleet: (_state, color, s) => (color === 'red' && s === home ? [...mine, blueShip] : undefined) },
      }
      expect(battleFleet(crowd, home, 'red')).toEqual(mine)
      expect(battleFleet(allied, home, 'red')).toEqual([...mine, blueShip])
      // Yellow's side is not the hook's business, and stays its own ship.
      expect(battleFleet(allied, home, 'yellow')).toEqual([yellowShip])

      const most = (st: GameState): number => {
        const c = advance(st, { type: 'battle/target', faction: 'red', system: home, enemy: 'yellow', then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask'
          ? Math.max(...c.actions.filter((a) => a.type === 'battle/roll').map((a) => (a['skirmish'] as number) + (a['assault'] as number) + (a['raid'] as number)))
          : 0
      }
      expect(most(allied)).toBe(most(crowd) + 1)

      // A self-hit may land on the added ship. Destroyed, it is the defender's trophy like any other.
      const ctx = { faction: 'red', system: home, enemy: 'yellow', self: 2, ships: 0, buildings: 0, keys: 0, razed: false, then: STOP }
      const hurt: GameState = { ...allied, damaged: [...allied.damaged, blueShip] }
      const opened = advance(hurt, { type: 'battle/hit', ctx, phase: 'self', target: mine[0]! }, defaultRegistry())
      const onAlly = opened.continue.kind === 'ask' ? opened.continue.actions.find((a) => a['target'] === blueShip) : undefined
      expect(onAlly).toBeDefined()
      const after = advance(opened.state, onAlly!, defaultRegistry())
      expect(contentsOf(after.state.figures, Location.trophies('yellow'))).toContain(blueShip)
    })

    it('battleFleet and battleDice: say which side a color is on, so a mode may add to an attack alone', () => {
      const attack: GameState = {
        ...crowd,
        hooks: {
          battleFleet: (_state, color, s, role) => (color === 'red' && s === home && role === 'attacker' ? [...mine, blueShip] : undefined),
          battleDice: (_state, color, s, role) => (color === 'red' && s === home && role === 'attacker' ? 1 : undefined),
        },
      }
      expect(battleFleet(attack, home, 'red', 'attacker')).toEqual([...mine, blueShip])
      expect(battleFleet(attack, home, 'red', 'defender')).toEqual(mine)
      expect(battleFleet(attack, home, 'red')).toEqual(mine)
      const roll = (st: GameState, faction: FactionId, enemy: ColorId): number => {
        const c = advance(st, { type: 'battle/target', faction, system: home, enemy, then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask' ? Math.max(...c.actions.filter((a) => a.type === 'battle/roll').map((a) => (a['skirmish'] as number) + (a['assault'] as number))) : 0
      }
      // The added ship and the added die attack, and neither intercepts for red.
      expect(roll(attack, 'red', 'yellow')).toBe(roll(crowd, 'red', 'yellow') + 2)
      expect(interceptionRisk(attack, home, 'red', 1, 0).hits).toBe(interceptionRisk(crowd, home, 'red', 1, 0).hits)
    })

    it('takeAmbitionMarker: declares with the best marker left, or with the one a mode picks', () => {
      const markers = [{ high: 2, low: 0 }, { high: 5, low: 3 }, { high: 3, low: 2 }]
      const state: GameState = { ...crowd, ambitionable: markers, declared: [] }
      const best = takeAmbitionMarker(state, 'red', 'Tycoon')
      expect([best.declared.map((d) => d.marker), best.ambitionable]).toEqual([[markers[1]], [markers[0], markers[2]]])
      const picked = takeAmbitionMarker(state, 'red', 'Tycoon', { high: 3, low: 2 })
      expect([picked.declared.map((d) => d.marker), picked.ambitionable]).toEqual([[markers[2]], [markers[0], markers[1]]])
      expect(() => takeAmbitionMarker(picked, 'red', 'Tyrant', { high: 3, low: 2 })).toThrow('no 3/2 ambition marker is left')
    })

    it('declaresUnmarked: a mode may have a player declare with no marker, and the rest goes on', () => {
      const markers = [{ high: 2, low: 0 }]
      const state: GameState = {
        ...crowd,
        ambitionable: markers,
        declared: [],
        hooks: {
          ...crowd.hooks,
          declaresUnmarked: (s, faction, ambition) => (faction === 'red' ? { ...s, log: [...s.log, `a token on ${ambition}`] } : undefined),
          markerPlaced: (s, faction, ambition) => ({ ...s, log: [...s.log, `${faction} and ${ambition}`] }),
        },
      }
      const red = takeAmbitionMarker(state, 'red', 'Tycoon')
      expect([red.declared, red.ambitionable]).toEqual([[], markers])
      expect(red.log.slice(state.log.length)).toEqual(['a token on Tycoon', 'red and Tycoon'])
      expect(takeAmbitionMarker(state, 'yellow', 'Tycoon').declared.map((d) => d.ambition)).toEqual(['Tycoon'])
      // Everyone is out of markers together, whatever they would place.
      expect(takeAmbitionMarker({ ...state, ambitionable: [] }, 'red', 'Tycoon').log.slice(state.log.length)).not.toContain('a token on Tycoon')
    })

    it('a destroyed ally goes home to its own reserve when the defender is not a player', () => {
      // The defender is a color with no seat, so nobody takes trophies: the base rule sends the
      // piece home, and home is the piece's own reserve, not the attacker's.
      const game = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1, npcColors: ['empire'] }).state
      const sys = game.board.systems.find((s) => fleetOf(game, 'red', s).length > 0)!
      const ally = reserveOf(game, 'blue', 'Ship')
      const field: GameState = {
        ...game,
        figures: move(move(game.figures, ally, Location.system(sys)), reserveOf(game, 'empire', 'Ship'), Location.system(sys)),
        damaged: [...game.damaged, ally],
        hooks: { battleFleet: (st, color, s) => (color === 'red' && s === sys ? [...fleetOf(st, 'red', s), ally] : undefined) },
      }
      const ctx = { faction: 'red', system: sys, enemy: 'empire', self: 1, ships: 0, buildings: 0, keys: 0, razed: false, then: STOP }
      const after = advance(field, { type: 'battle/hit', ctx, phase: 'self', target: ally }, defaultRegistry()).state
      expect(contentsOf(after.figures, Location.reserve('blue'))).toContain(ally)
      expect(contentsOf(after.figures, Location.reserve('red'))).not.toContain(ally)

      // takesLosses: a mode may name a player who takes them instead.
      const taken = advance(
        { ...field, hooks: { ...field.hooks, takesLosses: (_st, defender) => (defender === 'empire' ? 'yellow' : undefined) } },
        { type: 'battle/hit', ctx, phase: 'self', target: ally },
        defaultRegistry(),
      ).state
      expect(contentsOf(taken.figures, Location.trophies('yellow'))).toContain(ally)

      // The ally's own player taking them has a piece of theirs back, and no Trophy.
      const back = advance(
        { ...field, hooks: { ...field.hooks, takesLosses: (_st, defender) => (defender === 'empire' ? 'blue' : undefined) } },
        { type: 'battle/hit', ctx, phase: 'self', target: ally },
        defaultRegistry(),
      ).state
      expect(contentsOf(back.figures, Location.reserve('blue'))).toContain(ally)
      expect(contentsOf(back.figures, Location.trophies('blue'))).not.toContain(ally)
    })

    it('mayRepair: a mode may let a faction repair a piece that is not its own', () => {
      const hurt: GameState = { ...crowd, damaged: [...crowd.damaged, yellowShip] }
      const repairs = (st: GameState): string[] => {
        const c = advance(st, { type: 'action/take', faction: 'red', action: 'Repair', then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask' ? c.actions.filter((a) => a.type === 'action/repair').map((a) => String(a['figure'])) : []
      }
      expect(repairs(hurt)).not.toContain(yellowShip)
      expect(repairs({ ...hurt, hooks: { mayRepair: (_st, faction, piece) => faction === 'red' && piece === yellowShip } })).toContain(yellowShip)
    })

    it('mayUseStarport: a mode may open another color\'s starport', () => {
      const port = reserveOf(state, 'yellow', 'Starport')
      const withPort: GameState = { ...state, figures: move(state.figures, port, Location.system(home)) }
      const shipAt = (st: GameState): Action | undefined => {
        const c = advance(st, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask'
          ? c.actions.find((a) => a.type === 'action/build' && a['piece'] === 'Ship' && a['starport'] === port)
          : undefined
      }
      expect(shipAt(withPort)).toBeUndefined()
      expect(shipAt({ ...withPort, hooks: { mayUseStarport: (_st, _f, starport) => starport === port } })).toBeDefined()
      // For one use and not the other, if it says so.
      const catapults: GameState = { ...withPort, hooks: { mayUseStarport: (_st, _f, _port, _s, use) => use === 'catapult' } }
      expect([shipAt(catapults), catapultPorts(catapults, 'red', home), catapultPorts(withPort, 'red', home)]).toEqual([undefined, [port], []])
    })

    it('mayBuildIn: a mode may let a faction build where it has no piece', () => {
      const away = state.board.systems.find(
        (s) => freeSlots(state, s) > 0 && !contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).color === 'red'),
      )!
      const buildsAt = (st: GameState): unknown[] => {
        const c = advance(st, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask' ? c.actions.filter((a) => a.type === 'action/build' && a['system'] === away).map((a) => a['piece']) : []
      }
      expect(buildsAt(state)).toEqual([])
      expect(buildsAt({ ...state, hooks: { mayBuildIn: (_st, f, s) => f === 'red' && s === away } })).toEqual(['City', 'Starport'])
      // `undefined` is the base rule: a piece of one's own in the system.
      expect(buildsAt({ ...state, hooks: { mayBuildIn: () => undefined } })).toEqual([])
    })

    it('mayBuildInSlots: a mode may close the building slots, and what is built beside them stays', () => {
      // A planet with two open slots: a red ship controls it, and a yellow city stands in one slot.
      const site = state.board.systems.find((s) => freeSlots(state, s) >= 2 && contentsOf(state.figures, Location.system(s)).length === 0)!
      const type = planetResource(state, site)!
      const placed = move(move(state.figures, reserveOf(state, 'red', 'Ship'), Location.system(site)), reserveOf(state, 'yellow', 'City'), Location.system(site))
      // Red holds Tyrant's Authority with Tyrant declared, and Cloud Cities with a resource to pay for one.
      const ready: GameState = {
        ...state,
        figures: placed,
        resources: gain(state.resources, slotsOf(state, 'red'), type).tracker,
        lores: { red: [TYRANTS_AUTHORITY, CLOUD_CITIES] },
        declared: [{ ambition: 'Tyrant', marker: { high: 5, low: 3 }, round: 1 }],
      }
      const builds = (st: GameState): Action[] => {
        const c = advance(st, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask' ? c.actions.filter((a) => a.type === 'action/build') : []
      }
      const at = (st: GameState): string[] => builds(st).filter((a) => a['system'] === site).map((a) => String(a['label']))
      const ships = (st: GameState): string[] => builds(st).filter((a) => a['piece'] === 'Ship').map((a) => String(a['label']))
      expect(at(ready)).toEqual([
        `Build City in ${site}`,
        `Build Starport in ${site}`,
        `Annex yellow's City in ${site} (Tyrant's Authority)`,
        `Build Cloud City in ${site} (pay ${type})`,
      ])
      expect(ships(ready).length).toBeGreaterThan(0)

      const closed: GameState = { ...ready, hooks: { mayBuildInSlots: (_st, f) => (f === 'red' ? false : undefined) } }
      expect(at(closed)).toEqual([`Build Cloud City in ${site} (pay ${type})`])
      // No city or starport in a slot anywhere, and every ship that was offered still is.
      expect(builds(closed).filter((a) => a['piece'] !== 'Ship' && a['cloud'] !== true)).toEqual([])
      expect(ships(closed)).toEqual(ships(ready))
      // `undefined` and `true` are the base rule.
      expect(at({ ...ready, hooks: { mayBuildInSlots: () => undefined } })).toEqual(at(ready))
      expect(at({ ...ready, hooks: { mayBuildInSlots: () => true } })).toEqual(at(ready))
    })

    it('buildExtras: a mode adds builds of its own to a Build, ahead of the way out', () => {
      // The Build's own question, or nothing when the action falls through to what is next.
      const take = (st: GameState): Action[] => {
        const c = advance(st, { type: 'action/take', faction: 'red', action: 'Build', then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask' && c.prompt === 'Build' ? [...c.actions] : []
      }
      const base = take(state)
      const extra = (then: Action): Action => ({ type: 'test/extra-build', faction: 'red', then, label: 'Build on a board of my own' })
      const more = take({ ...state, hooks: { buildExtras: (_st, f, then) => (f === 'red' ? [extra(then)] : []) } })
      expect(more.map((a) => a.type)).toEqual([...base.slice(0, -1).map((a) => a.type), 'test/extra-build', 'action/skip'])
      // It comes back to the same place the base builds do.
      expect(more.find((a) => a.type === 'test/extra-build')!['then']).toEqual(base[0]!['then'])

      // A player with nothing in their supply has no base build, and is still asked for the mode's own.
      let figures = state.figures
      for (const id of contentsOf(state.figures, Location.reserve('red'))) figures = move(figures, id, Location.trophies('yellow'))
      const bare: GameState = { ...state, figures }
      expect(take(bare)).toEqual([])
      expect(take({ ...bare, hooks: { buildExtras: (_st, _f, then) => [extra(then)] } }).map((a) => a.type)).toEqual([
        'test/extra-build',
        'action/skip',
      ])
    })

    it('pieceLabel: a mode names a piece the base rules have no name for', () => {
      const ship = fleetOf(state, 'red', home)[0]!
      const hurt: GameState = { ...state, damaged: [...state.damaged, ship] }
      const repair = (st: GameState): Action => {
        const c = advance(st, { type: 'action/take', faction: 'red', action: 'Repair', then: STOP }, defaultRegistry()).continue
        if (c.kind !== 'ask') throw new Error('no Repair was offered')
        return c.actions.find((a) => a.type === 'action/repair' && a['figure'] === ship)!
      }
      expect(repair(hurt)['label']).toBe(`Repair Ship in ${home}`)
      expect(advance(hurt, repair(hurt), defaultRegistry()).state.log).toContain(`red repaired a Ship in ${home}`)

      const named: GameState = { ...hurt, hooks: { pieceLabel: (_st, piece) => (piece === ship ? 'Ship Crane Armor' : undefined) } }
      expect(repair(named)['label']).toBe('Repair Ship Crane Armor')
      const after = advance(named, repair(named), defaultRegistry()).state
      expect(after.log).toContain('red repaired the Ship Crane Armor')
      expect(after.damaged).not.toContain(ship)
    })

    describe('a mode\'s own piece in a battle, and pieces off the map that take its hits', () => {
      const gather = (st: GameState, faction: FactionId = 'red', enemy: ColorId = 'yellow'): readonly Action[] => {
        const c = advance(st, { type: 'battle/target', faction, system: home, enemy, then: STOP }, defaultRegistry()).continue
        return c.kind === 'ask' ? c.actions.filter((a) => a.type === 'battle/roll') : []
      }
      const dice = (st: GameState, ...kinds: readonly string[]): number =>
        Math.max(0, ...gather(st).map((a) => kinds.reduce((n, k) => n + (a[k] as number), 0)))
      const all = (st: GameState): number => dice(st, 'skirmish', 'assault', 'raid')
      /** The crowd with none of red's ships on the map. */
      let without = crowd.figures
      for (const s of crowd.board.systems) for (const id of fleetOf(crowd, 'red', s)) without = move(without, id, Location.reserve('red'))
      const shipless: GameState = { ...crowd, figures: without }

      it('battleDice: adds dice to the fleet\'s, and with none of either no battle may be declared', () => {
        const one: GameState = { ...crowd, hooks: { battleDice: (_st, color, s) => (color === 'red' && s === home ? 1 : undefined) } }
        expect(all(one)).toBe(all(crowd) + 1)

        const may = (n: number | undefined): boolean => {
          const st: GameState = { ...shipless, hooks: { battleDice: (_st, color, s) => (color === 'red' && s === home ? n : undefined) } }
          return canBattle(st, 'red')
        }
        expect([may(undefined), may(0), may(1)]).toEqual([false, false, true])
      })

      it('battleDice: any answer, 0 included, is something left to raid with', () => {
        expect(stillAttacking(crowd, home, 'red')).toBe(true)
        expect(stillAttacking(shipless, home, 'red')).toBe(false)
        expect(stillAttacking({ ...shipless, hooks: { battleDice: () => 0 } }, home, 'red')).toBe(true)
      })

      it('raidDice: opens them with no building here, holds them to buildings here, or shuts them off', () => {
        const limited = (st: GameState, limit?: 'open' | 'buildings' | 'none'): number =>
          dice({ ...st, hooks: { raidDice: () => limit } }, 'raid')
        // Yellow has a ship here, no building here, and buildings elsewhere.
        expect([limited(crowd), limited(crowd, 'open'), limited(crowd, 'buildings'), limited(crowd, 'none')]).toEqual([0, all(crowd), 0, 0])

        // With no building anywhere the base limit opens them, and neither of the others does.
        let figures = crowd.figures
        for (const s of crowd.board.systems) {
          for (const id of contentsOf(crowd.figures, Location.system(s))) {
            const f = parseFigureId(id)
            if (f.color === 'yellow' && f.piece !== 'Ship') figures = move(figures, id, Location.reserve('yellow'))
          }
        }
        const homeless: GameState = { ...crowd, figures }
        expect([limited(homeless), limited(homeless, 'buildings'), limited(homeless, 'none')]).toEqual([all(crowd), 0, 0])

        // A building here opens them, unless the mode shuts them off.
        const built: GameState = { ...homeless, figures: move(figures, reserveOf(homeless, 'yellow', 'City'), Location.system(home)) }
        expect([limited(built), limited(built, 'buildings'), limited(built, 'none')]).toEqual([all(crowd), all(crowd), 0])
      })

      it("raidDice 'limited' and raidCap: open them, and the raid after takes resources alone, as many as the cap", () => {
        const limit: GameState = { ...crowd, hooks: { raidDice: () => 'limited' } }
        const pools = gather(limit)
        expect(dice(limit, 'raid')).toBe(all(crowd))
        // The pools with raid dice carry the terms to the raid; the others have none to carry.
        expect(pools.filter((a) => (a['raid'] as number) > 0).every((a) => a['limited'] === true)).toBe(true)
        expect(pools.filter((a) => a['raid'] === 0).some((a) => 'limited' in a)).toBe(false)

        // The raid itself: yellow holds two resources and a Guild card, and red has three keys.
        let resources = crowd.resources
        for (const r of ['Fuel', 'Relic'] as const) resources = gain(resources, slotsOf(crowd, 'yellow'), r).tracker
        const card = contentsOf(crowd.courtCards, 'court:deck').find((id) => id === 'bc13') ?? 'bc13'
        const held: GameState = { ...crowd, resources, courtCards: move(crowd.courtCards, card, 'court:secured:yellow') }
        const ctx = { faction: 'red', system: home, enemy: 'yellow', self: 0, intercepted: 0, ships: 0, buildings: 0, keys: 3, razed: false, then: STOP }
        const raid = (st: GameState, terms: Record<string, unknown>) => advance(st, { type: 'battle/finish', ctx: { ...ctx, ...terms } }, defaultRegistry())
        const takes = (c: Continue) => (c.kind === 'ask' ? c.actions.filter((a) => a.type === 'battle/raid-take') : [])

        // Unlimited, the card is on offer beside the resources.
        const open = takes(raid(held, {}).continue).map((a) => a['kind'])
        expect(open).toContain('card')
        const resourcesOffered = open.filter((k) => k === 'resource').length
        expect(resourcesOffered).toBeGreaterThanOrEqual(2)
        // Limited, resources alone, and with no answer from raidCap, none of them.
        const capped = (cap: number | undefined): GameState => ({ ...held, hooks: { raidCap: () => cap } })
        expect(takes(raid(held, { limited: true }).continue)).toEqual([])
        expect(raid(held, { limited: true }).state.log).toContain('red may raid no more resources here')
        const one = raid(capped(1), { limited: true })
        expect(takes(one.continue).map((a) => a['kind'])).toEqual(Array(resourcesOffered).fill('resource'))
        // One taken, and the raid stops with keys still to spend.
        const cheap = takes(one.continue).reduce((a, b) => ((a['cost'] as number) <= (b['cost'] as number) ? a : b))
        const after = advance(one.state, cheap, defaultRegistry())
        expect(takes(after.continue)).toEqual([])
        expect(after.state.log).toContain('red may raid no more resources here')

        // What a mode keeps for yellow outside the slots (`alsoRaidable`): a Fuel, and a token that
        // is no resource. A limited raid takes the Fuel and not the other.
        const fuel = supplyOf(crowd.resources, 'Fuel').at(-1)!
        const kept = (st: GameState): GameState => ({
          ...st,
          hooks: {
            alsoRaidable: (_st, f) => (f === 'yellow' ? [{ token: fuel, keys: 2 }, { token: 'Golem#1', keys: 2 }] : undefined),
            raidCap: () => 3,
          },
        })
        const targets = (st: GameState, terms: Record<string, unknown>) => takes(raid(kept(st), terms).continue).map((a) => a['target'])
        expect(targets(crowd, {})).toEqual(expect.arrayContaining([fuel, 'Golem#1']))
        expect(targets(crowd, { limited: true })).toContain(fuel)
        expect(targets(crowd, { limited: true })).not.toContain('Golem#1')
        // Keeper's Trust guards the Fuel there as it guards one in a slot, from a thief with Fuel.
        const keeper: GameState = {
          ...crowd,
          resources: gain(crowd.resources, slotsOf(crowd, 'red'), 'Fuel').tracker,
          lores: { ...crowd.lores, yellow: [...(crowd.lores.yellow ?? []), 'lore21'] },
          declared: [...crowd.declared, { ambition: 'Keeper', marker: { high: 6, low: 3 }, round: 0 }],
        }
        expect(targets(keeper, {})).not.toContain(fuel)
        expect(targets(keeper, {})).toContain('Golem#1')
      })

      it('raidPieces: opens Trophies and Captives to a raid, at their own keys, past Sworn Guardians', () => {
        const trophy = reserveOf(crowd, 'blue', 'Ship')
        const ours = reserveOf(crowd, 'red', 'Agent')
        const held: GameState = {
          ...crowd,
          figures: move(move(crowd.figures, trophy, Location.trophies('yellow')), ours, Location.captives('yellow')),
          hooks: {
            raidPieces: (st, thief, victim) => {
              if (victim !== 'yellow') return undefined
              const at = (id: string, pile: string) => st.figures.at.get(id) === pile
              return [
                ...(at(trophy, Location.trophies('yellow')) ? [{ piece: trophy, keys: 1, to: Location.trophies(thief), name: 'a blue Ship Trophy' }] : []),
                ...(at(ours, Location.captives('yellow')) ? [{ piece: ours, keys: 3, to: Location.reserve('red'), name: 'a red Agent Captive' }] : []),
              ]
            },
          },
        }
        const raid = (st: GameState, keys: number, limited = false) => {
          const ctx = { faction: 'red', system: home, enemy: 'yellow', self: 0, ships: 0, buildings: 0, keys, razed: false, then: STOP, ...(limited ? { limited } : {}) }
          return advance(st, { type: 'battle/finish', ctx }, defaultRegistry())
        }
        const pieces = (c: ReturnType<typeof raid>['continue']): Action[] =>
          c.kind === 'ask' ? c.actions.filter((a) => a.type === 'battle/raid-take' && a['kind'] === 'piece') : []
        const names = (st: GameState, keys: number, limited = false): unknown[] => pieces(raid(st, keys, limited).continue).map((a) => a['label'])
        expect(names({ ...held, hooks: {} }, 4)).toEqual([])
        expect(names(held, 1)).toEqual(['Take a blue Ship Trophy (1 key)'])
        expect(names(held, 4)).toEqual(['Take a blue Ship Trophy (1 key)', 'Take a red Agent Captive (3 keys)'])
        // A raid held to resources takes neither.
        expect(names(held, 4, true)).toEqual([])
        const open = raid(held, 4)
        const one = advance(open.state, pieces(open.continue)[1]!, defaultRegistry())
        expect(contentsOf(one.state.figures, Location.reserve('red'))).toContain(ours)
        expect(one.state.log).toContain('red raided a red Agent Captive from yellow')
        // 1 key is left, which the other costs.
        expect(pieces(one.continue).map((a) => a['target'])).toEqual([trophy])
        const guarded: GameState = {
          ...held,
          courtCards: move(held.courtCards, SWORN_GUARDIANS, CourtPile.secured('yellow')),
        }
        const kinds = raid(guarded, 1).continue
        expect(kinds.kind === 'ask' ? kinds.actions.map((a) => a['kind']) : []).toEqual(['guardians', 'piece', undefined])
        expect(kinds.kind === 'ask' && kinds.prompt).toContain('Sworn Guardians shields their resources and other Guild cards')
      })

      it('interceptHits: adds to the hits an interception deals', () => {
        const base = interceptionRisk(crowd, home, 'red', 1, 0).hits
        expect(base).toBe(mine.length)
        const more: GameState = { ...crowd, hooks: { interceptHits: (_st, color, s) => (color === 'red' && s === home ? 2 : undefined) } }
        expect(interceptionRisk(more, home, 'red', 1, 0).hits).toBe(base + 2)
        expect(interceptionRisk(more, home, 'yellow', 1, 0).hits).toBe(1)
      })

      describe('alsoHit', () => {
        // Red's city, set aside off the map, takes hits for red at home.
        const city = reserveOf(state, 'red', 'City')
        const aside = (st: GameState): GameState => ({
          ...st,
          figures: move(registerAll(st.figures, ['aside:red']), city, 'aside:red'),
          hooks: {
            alsoHit: (s, color, at) => (color === 'red' && at === home && s.figures.at.get(city) === 'aside:red' ? [city] : []),
            pieceLabel: (s, piece) => (s.figures.at.get(piece) === 'aside:red' ? 'Keep' : undefined),
          },
        })
        const ctx = (faction: FactionId, enemy: ColorId, n: { self?: number; ships?: number; buildings?: number }) => ({
          faction, system: home, enemy, self: 0, ships: 0, buildings: 0, keys: 0, razed: false, then: STOP, ...n,
        })
        /** The next hit to place, after one is placed on `target`. */
        const placed = (st: GameState, c: ReturnType<typeof ctx>, phase: string, target: string) =>
          advance(st, { type: 'battle/hit', ctx: c, phase, target }, defaultRegistry())
        const offers = (r: ReturnType<typeof placed>): readonly Action[] =>
          r.continue.kind === 'ask' ? r.continue.actions.filter((a) => a.type === 'battle/hit') : []

        it('is offered beside the attacker\'s ships, by the mode\'s name for it', () => {
          const r = placed(aside(crowd), ctx('red', 'yellow', { self: 2 }), 'self', mine[0]!)
          expect(offers(r).map((a) => a['target'])).toEqual([...mine, city])
          expect(offers(r).at(-1)!['label']).toBe('Damage red\'s Keep')
          const hurt = advance(r.state, offers(r).at(-1)!, defaultRegistry()).state
          expect(hurt.damaged).toContain(city)
          expect(hurt.log).toContain('red damaged red\'s Keep')
          const lost = placed(hurt, ctx('red', 'yellow', { self: 1 }), 'self', city).state
          expect(contentsOf(lost.figures, Location.trophies('yellow'))).toContain(city)
          expect(lost.log).toContain('red lost their Keep (yellow trophy)')
        })

        it('takes building hits while the defender has ships, and ship hits only once it has none', () => {
          const defended = aside(crowd)
          const open = (st: GameState, n: { ships?: number; buildings?: number }): unknown[][] =>
            offers(placed(st, ctx('yellow', 'red', { self: 1, ...n }), 'self', yellowShip)).map((a) => [a['phase'], a['target']])
          expect(open(defended, { buildings: 1 }).filter(([, id]) => id === city)).toEqual([['buildings', city]])
          expect(open(defended, { ships: 1 })).toEqual(mine.map((id) => ['ships', id]))
          const bare: GameState = { ...defended, figures: mine.reduce((f, id) => move(f, id, Location.reserve('red')), defended.figures) }
          const spilled = open(bare, { ships: 1 })
          expect(spilled).toContainEqual(['buildings', city])
          expect(spilled.every(([phase]) => phase === 'buildings')).toBe(true)
        })

        it('takes as many building hits as a mode says, and none it cannot be harmed by', () => {
          // A yellow agent at home beside yellow's ship and city, which takes 2 for each step.
          const agent = reserveOf(state, 'yellow', 'Agent')
          const town = reserveOf(state, 'yellow', 'City')
          const st: GameState = {
            ...crowd,
            figures: move(move(crowd.figures, agent, Location.system(home)), town, Location.system(home)),
            hooks: {
              alsoHit: (_s, color, _at, role) => (color === 'yellow' && role === 'defender' ? [agent] : []),
              buildingHitsToHarm: (_s, piece) => (piece === agent ? 2 : undefined),
            },
          }
          const opened = (n: { ships?: number; buildings?: number }) => placed(st, ctx('red', 'yellow', { self: 1, ...n }), 'self', mine[0]!)
          const names = (r: ReturnType<typeof placed>) => offers(r).map((a) => [a['phase'], a['target']])
          // One hit leaves it alone, and a ship hit is not one of its hits while a ship is there.
          expect(names(opened({ buildings: 1 }))).toEqual([['buildings', town]])
          expect(names(opened({ ships: 2 }))).toEqual([['ships', yellowShip]])
          const two = opened({ buildings: 3 })
          expect(names(two)).toEqual([['buildings', town], ['buildings', agent]])
          // It takes 2 of the 3, and the one left is the city's alone.
          const hurt = advance(two.state, offers(two)[1]!, defaultRegistry())
          expect(hurt.state.damaged).toContain(agent)
          expect(names(hurt)).toEqual([['buildings', town]])
          const gone = placed(hurt.state, ctx('red', 'yellow', { buildings: 2 }), 'buildings', agent)
          expect(contentsOf(gone.state.figures, Location.trophies('red'))).toContain(agent)
          expect(offers(gone)).toEqual([])
          // A building's cost is the base game's, whatever the mode says.
          const all: GameState = { ...st, hooks: { ...st.hooks, buildingHitsToHarm: () => 2 } }
          expect(names(placed(all, ctx('red', 'yellow', { self: 1, buildings: 1 }), 'self', mine[0]!))).toEqual([['buildings', town]])
        })

        it('a city that stood in no system is a trophy, and provokes no Outrage', () => {
          // At a planet, as a gate has no resource to be outraged over.
          const world = crowd.board.systems.find((s) => planetResource(crowd, s) !== undefined)!
          const outraged = (st: GameState): readonly string[] => st.outraged['yellow'] ?? []
          const finish = (st: GameState): GameState => {
            const c = { ...ctx('yellow', 'red', { buildings: 1 }), system: world }
            const r = placed({ ...st, damaged: [...st.damaged, city] }, c, 'buildings', city)
            const confirm = r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === 'battle/finish') : undefined
            return advance(r.state, confirm!, defaultRegistry()).state
          }
          const off = finish(aside(crowd))
          expect(contentsOf(off.figures, Location.trophies('yellow'))).toContain(city)
          expect(outraged(off)).toEqual([])
          const on = finish({ ...crowd, figures: move(crowd.figures, city, Location.system(world)) })
          expect(contentsOf(on.figures, Location.trophies('yellow'))).toContain(city)
          expect(outraged(on)).toEqual([planetResource(crowd, world)])
        })

        it('sees to the attacker\'s resource slots only where a city of their own went back to its supply', () => {
          // Trophies that go home at a chapter's end can cover a slot that holds a resource, and the
          // base rules leave it to the next gain (docs/15 section 1). A battle does not ask.
          const shut = Array.from({ length: 6 }, (_, i) => ResourceSlot.citySlot('yellow', i)).find((x) => !slotsOf(crowd, 'yellow').includes(x))!
          const held: GameState = { ...crowd, resources: move(crowd.resources, supplyOf(crowd.resources, 'Fuel')[0]!, shut) }
          const finished = (st: GameState, faction: FactionId, enemy: ColorId, phase: 'self' | 'buildings') => {
            const r = placed({ ...st, damaged: [...st.damaged, city] }, ctx(faction, enemy, { [phase]: 1 }), phase, city)
            const confirm = r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === 'battle/finish') : undefined
            const c = advance(r.state, confirm!, defaultRegistry()).continue
            return c.kind === 'ask' ? c.actions.map((a) => a.type) : []
          }
          expect(finished(aside(held), 'yellow', 'red', 'buildings').some((t) => t.startsWith('resources/'))).toBe(false)

          // Red's own city, lost to a defender with no Trophies, covers a slot of red's.
          const open = slotsOf(aside(crowd), 'red')
          const full = open.reduce((t, slot) => (contentsOf(t, slot).length > 0 ? t : move(t, supplyOf(t, 'Fuel')[0] ?? supplyOf(t, 'Material')[0]!, slot)), crowd.resources)
          const asked = finished(aside({ ...crowd, resources: full }), 'red', 'blights', 'self')
          expect(asked.length > 0 && asked.every((t) => t.startsWith('resources/'))).toBe(true)
        })
      })
  
    describe('pieces a mode counts where a lore card reads ships or buildings', () => {
      // Red's starport and an agent of red's, set aside off the map, counted at home.
      const port = reserveOf(state, 'red', 'Starport')
      const agent = reserveOf(state, 'red', 'Agent')
      const counted = (st: GameState): GameState => ({
        ...st,
        figures: move(move(registerAll(st.figures, ['aside:red']), port, 'aside:red'), agent, Location.system(home)),
        hooks: {
          alsoShips: (_s, color, at) => (color === 'red' && at === home ? [agent] : undefined),
          alsoBuildings: (_s, color, at) => (color === 'red' && at === home ? [port] : undefined),
        },
      })
      const bare: GameState = { ...crowd, figures: move(crowd.figures, agent, Location.system(home)) }

      it('alsoShips and alsoBuildings: none in a base game, and what the mode names where it names them', () => {
        expect([alsoShips(bare, 'red', home), alsoBuildings(bare, 'red', home)]).toEqual([[], []])
        const st = counted(crowd)
        expect([alsoShips(st, 'red', home), alsoBuildings(st, 'red', home)]).toEqual([[agent], [port]])
        expect([alsoShips(st, 'yellow', home), alsoBuildings(st, 'red', connectedSystems(st.board, home)[0]!)]).toEqual([[], []])
      })

      it('alsoBuildings: a fresh starport for the cards that check for one, and one to Prune', () => {
        const away = (st: GameState): GameState => {
          let figures = st.figures
          for (const id of contentsOf(st.figures, Location.system(home))) {
            if (parseFigureId(id).piece === 'Starport') figures = move(figures, id, Location.reserve(parseFigureId(id).color))
          }
          return { ...st, figures }
        }
        expect(hasFreshStarport(away(bare), 'red', home)).toBe(false)
        const st = counted(away(crowd))
        expect(hasFreshStarport(st, 'red', home)).toBe(true)
        expect(hasFreshStarport({ ...st, damaged: [port] }, 'red', home)).toBe(false)
        expect(guideLanes(away(bare), 'red').some((l) => l.from === home || l.to === home)).toBe(false)
        expect(guideLanes(st, 'red').some((l) => l.from === home)).toBe(true)
        expect(prunable(st, 'red')).toContain(port)
        expect(prunable(away(bare), 'red')).not.toContain(port)
      })

      it('alsoShips: carried by Guide and sprinted by name, beside the ships by number', () => {
        const st = counted(crowd)
        expect(guidable(bare, home)).not.toContain(agent)
        expect(guidable(st, home)).toContain(agent)
        const next = connectedSystems(st.board, home)[0]!
        const ships = fleetOf(st, 'red', home).slice(0, 2)
        const c = offerSprint({ ...st, lores: { red: [SPRINTER_DRIVES] } }, 'red', home, [...ships, agent], STOP)
        const sprints = c.kind === 'ask' ? c.actions.filter((a) => a.type === 'action/lore-sprint' && a['to'] === next).map((a) => a['label']) : []
        expect(sprints).toEqual([
          `Sprint 2 ships and the Agent on to ${next}`,
          `Sprint 2 ships on to ${next}`,
          `Sprint 1 ship and the Agent on to ${next}`,
          `Sprint 1 ship on to ${next}`,
          `Sprint the Agent on to ${next}`,
        ])
      })
    })
  })

    it('two players: setup sets out the out-of-play planets\' resources on the ambition boxes (Setup K)', () => {
      const two = startGame({ board: 'Board2Frontiers', factions: ['red', 'yellow'], seed: 1 }).state
      const boxed = contentsOf(two.resources, ResourceSlot.ambitionBoxes())
      const inPlay = new Set(two.board.clusters)
      const covered = allSystems()
        .filter((s) => !s.isGate && !s.fateOnly && !inPlay.has(s.cluster) && s.resource !== null)
        .map((s) => String(s.resource))
      expect(covered).toHaveLength(6)
      expect(boxed.map((id) => parseResourceToken(id).resource).sort()).toEqual([...covered].sort())
      expect(two.log).toContain(`On the ambition boxes, out of play: ${covered.join(', ')}`)
      // Out of the supply: each kind's five tokens are on the boxes, in a player's slots, or there.
      for (const r of RESOURCES) {
        const of = (ids: readonly string[]) => ids.filter((id) => parseResourceToken(id).resource === r).length
        const held = two.factions.reduce((n, f) => n + of(heldTokens(two.resources, slotsOf(two, f))), 0)
        expect(supplyOf(two.resources, r).length).toBe(5 - of(boxed) - held)
      }
      // They count as the third player's, each for the ambition of its kind.
      expect(AMBITIONS.reduce((n, a) => n + phantomHolding(two, a), 0)).toBe(6)
      expect(phantomHolding(two, 'Tyrant')).toBe(0)
      // Above two players nothing is set out.
      const three = startGame({ board: 'Board3Frontiers', factions: ['red', 'yellow', 'blue'], seed: 1 }).state
      expect(contentsOf(three.resources, ResourceSlot.ambitionBoxes())).toEqual([])
      expect(AMBITIONS.reduce((n, a) => n + phantomHolding(three, a), 0)).toBe(0)
    })

    it('alsoHolds: a mode may have a faction hold resources outside its slots', () => {
      const state = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 }).state
      const hooked: GameState = {
        ...state,
        hooks: { alsoHolds: (_st, f, r) => (f === 'red' && r === 'Relic' ? 2 : undefined) },
      }
      // They count toward the ambition that resource scores, for that faction alone.
      expect(metric(hooked, 'red', 'Keeper')).toBe(metric(state, 'red', 'Keeper') + 2)
      expect(metric(hooked, 'yellow', 'Keeper')).toBe(metric(state, 'yellow', 'Keeper'))
      expect(metric(hooked, 'red', 'Tycoon')).toBe(metric(state, 'red', 'Tycoon'))
      expect(metric(hooked, 'red', 'Empath')).toBe(metric(state, 'red', 'Empath'))
    })
  })

  it('ambitionBonus: a mode pays a faction as an ambition is scored, placed or not', () => {
    const base = startGame({ board: 'Board3MixUp', factions: THREE, seed: 1 }).state
    // Yellow leads Warlord alone with two of red's ships; blue holds none.
    let figures = base.figures
    for (const id of contentsOf(base.figures, Location.reserve('red')).filter((id) => parseFigureId(id).piece === 'Ship').slice(0, 2)) {
      figures = move(figures, id, Location.trophies('yellow'))
    }
    const declared: GameState = { ...base, figures, declared: [{ ambition: 'Warlord', marker: base.ambitionable[0]!, round: 1 }] }
    const score = (st: GameState) => advance(st, { type: 'ambition/score' }, defaultRegistry()).state
    const plain = score(declared)
    const asked: string[] = []
    const hooked = score({
      ...declared,
      hooks: {
        ambitionBonus: (_st, f, ambition) => {
          asked.push(`${f} ${ambition}`)
          return f === 'blue' ? { power: 3, why: 'a test' } : undefined
        },
      },
    })
    expect(asked).toEqual(['red Warlord', 'yellow Warlord', 'blue Warlord'])
    expect((hooked.power.blue ?? 0) - (plain.power.blue ?? 0)).toBe(3)
    expect(hooked.power.yellow).toBe(plain.power.yellow)
    expect(hooked.log).toContain('blue gained 3 power as Warlord was scored, for a test')
    // Paid beside the places: the winner is the same, and nothing else moves.
    expect(hooked.ambitionWins).toEqual(plain.ambitionWins)
    // And paid when no one places at all.
    const empty: GameState = { ...base, declared: declared.declared }
    const nobody = score({ ...empty, hooks: { ambitionBonus: (_st, f) => (f === 'blue' ? { power: 3, why: 'a test' } : undefined) } })
    expect(nobody.log).toContain('No one scored Warlord')
    expect((nobody.power.blue ?? 0) - (score(empty).power.blue ?? 0)).toBe(3)
  })

  it('alsoAdjacent: a mode opens a move to a system that is not next to the fleet', () => {
    const far = state.board.systems.find((s) => s !== home && !connectedSystems(state.board, home).includes(s))!
    const destinations = (st: GameState): string[] => {
      const r = advance(
        { ...st, current: 'red' },
        { type: 'action/take', faction: 'red', action: 'Move', then: { type: 'turn/lead-main', faction: 'red' } },
        defaultRegistry(),
      )
      return r.continue.kind === 'ask'
        ? r.continue.actions.filter((a) => a.type === 'action/move-pick' && a['from'] === home).map((a) => String(a['to']))
        : []
    }
    expect(destinations(state)).toEqual([...connectedSystems(state.board, home)])
    const hooked: GameState = { ...state, hooks: { alsoAdjacent: (_st, f, from) => (f === 'red' && from === home ? [far, home] : undefined) } }
    // The lanes, then the mode's systems, without the fleet's own.
    expect(destinations(hooked)).toEqual([...connectedSystems(state.board, home), far])
    // Sprinter Drives' further move reads the same.
    const sprints = (st: GameState): string[] => {
      const c = offerSprint({ ...st, lores: { red: [SPRINTER_DRIVES] } }, 'red', home, fleetOf(st, 'red', home), {
        type: 'turn/lead-main',
        faction: 'red',
      })
      return c.kind === 'ask' ? [...new Set(c.actions.filter((a) => a.type === 'action/lore-sprint').map((a) => String(a['to'])))] : []
    }
    expect(sprints(state)).toEqual([...connectedSystems(state.board, home)])
    expect(sprints(hooked)).toEqual([...connectedSystems(state.board, home), far])
  })
})

