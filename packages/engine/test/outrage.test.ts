import { describe, expect, it } from 'vitest'

import {
  AGENTS_PER_FACTION,
  ANCIENT_HOLDINGS,
  CourtPile,
  Location,
  OUTRAGE_AGENT_OWED_FROM,
  OUTRAGE_SWEEPS_HOLDINGS_FROM,
  RULES_VERSION,
  ResourceSlot,
  advance,
  applyExternal,
  canSpendForPrelude,
  citiesInReserve,
  clearOutrage,
  contentsOf,
  countResource,
  defaultRegistry,
  gain,
  isOutraged,
  slotsOf,
  loadGame,
  move as moveFigure,
  outragedResources,
  provokeOutrage,
  serializeGame,
  settleOwedAgents,
  slotCapacity,
  startGame,
  supplyOf,
  system as systemInfo,
} from '../src/index.js'
import type { Action, Continue, FactionId, GameState, RuleResult } from '../src/index.js'

const THREE = ['red', 'yellow', 'blue'] as const
const FOUR = ['red', 'yellow', 'blue', 'white'] as const
const registry = defaultRegistry()

function fresh(seed = 1): GameState {
  return startGame({ board: 'Board3MixUp', factions: [...THREE], seed }, registry).state
}

/**
 * Put up to `n` tokens of `r` into a faction's slots. Setup already leaves two resources in
 * hand and capacity starts at three, so a gain can be declined for want of an open slot —
 * the count actually placed is returned rather than assumed.
 */
function give(state: GameState, faction: 'red' | 'yellow' | 'blue', r: 'Fuel' | 'Relic', n: number) {
  const capacity = slotsOf(state, faction)
  let resources = state.resources
  let placed = 0
  for (let i = 0; i < n; i++) {
    const got = gain(resources, capacity, r)
    if (!got.gained) break
    resources = got.tracker
    placed++
  }
  return { state: { ...state, resources }, placed, capacity }
}

describe('outrage state', () => {
  it('starts empty for every faction', () => {
    const state = fresh()
    for (const f of THREE) expect(outragedResources(state, f)).toEqual([])
  })

  it('marks the type and blocks it for the Prelude', () => {
    const after = provokeOutrage(fresh(), 'red', 'Fuel')
    expect(isOutraged(after, 'red', 'Fuel')).toBe(true)
    expect(canSpendForPrelude(after, 'red', 'Fuel')).toBe(false)
    // Only that type, and only that faction.
    expect(canSpendForPrelude(after, 'red', 'Relic')).toBe(true)
    expect(isOutraged(after, 'yellow', 'Fuel')).toBe(false)
  })

  it('discards every token of that resource back to the supply', () => {
    const { state, placed, capacity } = give(fresh(), 'red', 'Fuel', 2)
    expect(placed).toBeGreaterThan(0)
    const held = countResource(state.resources, capacity, 'Fuel')
    expect(held).toBe(placed)
    const supplyBefore = supplyOf(state.resources, 'Fuel').length

    const after = provokeOutrage(state, 'red', 'Fuel')

    expect(countResource(after.resources, capacity, 'Fuel')).toBe(0)
    expect(supplyOf(after.resources, 'Fuel')).toHaveLength(supplyBefore + held)
  })

  it('leaves other resources in their slots', () => {
    const base = fresh()
    const capacity = slotsOf(base, 'red')
    const before = countResource(base.resources, capacity, 'Relic')
    const { state } = give(base, 'red', 'Fuel', 1)
    const after = provokeOutrage(state, 'red', 'Fuel')
    expect(countResource(after.resources, capacity, 'Relic')).toBe(before)
    expect(countResource(after.resources, capacity, 'Fuel')).toBe(0)
  })

  it('sweeps slots beyond current capacity, which losing a city can strand', () => {
    // Place a token directly into the last slot, which capacity never reaches at setup.
    let state = fresh()
    const token = supplyOf(state.resources, 'Fuel')[0]!
    const last = ResourceSlot.citySlot('red', 5)
    state = {
      ...state,
      resources: { ...state.resources, ...moveInto(state.resources, token, last) },
    }
    expect(contentsOf(state.resources, last)).toContain(token)

    const after = provokeOutrage(state, 'red', 'Fuel')
    expect(contentsOf(after.resources, last)).toHaveLength(0)
  })

  it('provoking again still discards, as HRF does', () => {
    const first = provokeOutrage(give(fresh(), 'red', 'Fuel', 1).state, 'red', 'Fuel')
    const regained = give(first, 'red', 'Fuel', 1)
    expect(regained.placed).toBe(1)
    const capacity = regained.capacity
    expect(countResource(regained.state.resources, capacity, 'Fuel')).toBe(1)

    const after = provokeOutrage(regained.state, 'red', 'Fuel')
    expect(countResource(after.resources, capacity, 'Fuel')).toBe(0)
    // Still one entry, not two.
    expect(outragedResources(after, 'red')).toEqual(['Fuel'])
    expect(after.log.at(-1)).toMatch(/again/)
  })

  it('clears only the named types', () => {
    let state = provokeOutrage(fresh(), 'red', 'Fuel')
    state = provokeOutrage(state, 'red', 'Relic')
    const after = clearOutrage(state, 'red', ['Fuel'])
    expect(outragedResources(after, 'red')).toEqual(['Relic'])
  })
})

describe('outrage and the resource on Ancient Holdings (lore13)', () => {
  const card = ResourceSlot.cardSlot('red', ANCIENT_HOLDINGS)

  /**
   * Red holds Ancient Holdings with a token of `r` on the card, in a game begun under
   * `rulesVersion`. With no version, the game records none, as every game did at first.
   */
  function holding(r: 'Fuel' | 'Relic', rulesVersion: number | undefined): GameState {
    const options = { board: 'Board3MixUp' as const, factions: [...THREE], seed: 1 }
    const state = startGame(rulesVersion === undefined ? options : { ...options, rulesVersion }, registry).state
    const got = gain(state.resources, [card], r)
    expect(got.gained).toBe(true)
    return {
      ...state,
      lores: { ...state.lores, red: [...(state.lores['red'] ?? []), ANCIENT_HOLDINGS] },
      resources: got.tracker,
    }
  }

  it('discards a matching resource on the card, as it does one in a city slot', () => {
    // A second Fuel in a city slot, so the sweep is seen to take both.
    const { state, placed } = give(holding('Fuel', RULES_VERSION), 'red', 'Fuel', 1)
    expect(state.rulesVersion).toBeGreaterThanOrEqual(OUTRAGE_SWEEPS_HOLDINGS_FROM)
    expect(placed).toBe(1)
    const slots = slotsOf(state, 'red')
    expect(slots).toContain(card)
    const had = countResource(state.resources, slots, 'Fuel')
    expect(had).toBeGreaterThanOrEqual(2)
    const supplyBefore = supplyOf(state.resources, 'Fuel').length

    const after = provokeOutrage(state, 'red', 'Fuel')

    expect(contentsOf(after.resources, card)).toEqual([])
    expect(countResource(after.resources, slots, 'Fuel')).toBe(0)
    expect(supplyOf(after.resources, 'Fuel')).toHaveLength(supplyBefore + had)
    expect(after.log.at(-1)).toContain(`discarding ${had} Fuel`)
  })

  it('leaves a resource of another type on the card', () => {
    const state = holding('Relic', RULES_VERSION)
    const onCard = contentsOf(state.resources, card)
    expect(onCard).toHaveLength(1)

    const after = provokeOutrage(state, 'red', 'Fuel')

    expect(contentsOf(after.resources, card)).toEqual(onCard)
  })

  it("leaves a rival's card alone", () => {
    const state = holding('Fuel', RULES_VERSION)
    const onCard = contentsOf(state.resources, card)

    const after = provokeOutrage(state, 'yellow', 'Fuel')

    expect(contentsOf(after.resources, card)).toEqual(onCard)
  })

  const OLDER: [string, number | undefined][] = [
    ['the version before the fix', OUTRAGE_SWEEPS_HOLDINGS_FROM - 1],
    ['no recorded version', undefined],
  ]

  it.each(OLDER)('a game begun under %s keeps the resource on the card, so it replays', (_name, rulesVersion) => {
    const { state, placed } = give(holding('Fuel', rulesVersion), 'red', 'Fuel', 1)
    expect(state.rulesVersion).toBeLessThan(OUTRAGE_SWEEPS_HOLDINGS_FROM)
    expect(placed).toBe(1)
    const onCard = contentsOf(state.resources, card)
    expect(onCard).toHaveLength(1)
    const city = slotsOf(state, 'red').filter((slot) => slot !== card)
    const inCity = countResource(state.resources, city, 'Fuel')
    expect(inCity).toBeGreaterThanOrEqual(1)
    const supplyBefore = supplyOf(state.resources, 'Fuel').length

    const after = provokeOutrage(state, 'red', 'Fuel')

    // The Outrage and the city slots are as ever. Only the card's slot is passed over.
    expect(isOutraged(after, 'red', 'Fuel')).toBe(true)
    expect(countResource(after.resources, city, 'Fuel')).toBe(0)
    expect(contentsOf(after.resources, card)).toEqual(onCard)
    expect(supplyOf(after.resources, 'Fuel')).toHaveLength(supplyBefore + inCity)
  })
})

/** Agents of `faction` in its supply. */
const agentsInSupply = (state: GameState, faction: FactionId): number =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => id.startsWith(`${faction}/Agent/`)).length
const onSlot = (state: GameState, faction: FactionId, r: string): readonly string[] =>
  contentsOf(state.figures, Location.outrage(faction, r))

describe('the agent on an Outrage slot', () => {
  it('provoking Outrage moves one of your agents from your supply onto that slot', () => {
    const before = fresh()
    expect(agentsInSupply(before, 'red')).toBe(AGENTS_PER_FACTION)
    const after = provokeOutrage(before, 'red', 'Fuel')
    expect(agentsInSupply(after, 'red')).toBe(AGENTS_PER_FACTION - 1)
    expect(onSlot(after, 'red', 'Fuel')).toHaveLength(1)
    expect(onSlot(after, 'red', 'Fuel')[0]).toMatch(/^red\/Agent\//)
    // A rival's supply is untouched.
    expect(agentsInSupply(after, 'yellow')).toBe(AGENTS_PER_FACTION)
  })

  it('one slot holds one agent: provoking the same Outrage again places none', () => {
    const twice = provokeOutrage(provokeOutrage(fresh(), 'red', 'Fuel'), 'red', 'Fuel')
    expect(onSlot(twice, 'red', 'Fuel')).toHaveLength(1)
    expect(agentsInSupply(twice, 'red')).toBe(AGENTS_PER_FACTION - 1)
  })

  it('each type is its own slot', () => {
    const two = provokeOutrage(provokeOutrage(fresh(), 'red', 'Fuel'), 'red', 'Relic')
    expect(agentsInSupply(two, 'red')).toBe(AGENTS_PER_FACTION - 2)
    expect(onSlot(two, 'red', 'Relic')).toHaveLength(1)
  })

  it('with no agent in supply the player is outraged all the same, and nothing is placed then', () => {
    const state = fresh()
    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve('red'))) {
      if (id.startsWith('red/Agent/')) figures = moveFigure(figures, id, Location.scrap())
    }
    const after = provokeOutrage({ ...state, figures }, 'red', 'Fuel')
    expect(outragedResources(after, 'red')).toEqual(['Fuel'])
    expect(onSlot(after, 'red', 'Fuel')).toEqual([])
  })

  it('clearing an Outrage puts its agent back in the supply', () => {
    const two = provokeOutrage(provokeOutrage(fresh(), 'red', 'Fuel'), 'red', 'Relic')
    const cleared = clearOutrage(two, 'red', ['Fuel'])
    expect(onSlot(cleared, 'red', 'Fuel')).toEqual([])
    expect(onSlot(cleared, 'red', 'Relic')).toHaveLength(1)
    expect(agentsInSupply(cleared, 'red')).toBe(AGENTS_PER_FACTION - 1)
  })
})

/**
 * Rulebook p16: a player with no agent to place covers the slot with a placeholder until an agent
 * becomes available. From `OUTRAGE_AGENT_OWED_FROM` the next agent back in their supply goes onto
 * the slot, settled after every step `advance` takes; a game begun earlier keeps the empty slot.
 */
describe('an Outrage owed its agent', () => {
  const THEN: Action = { type: 'turn/end', faction: 'red' }
  const at = (rulesVersion: number): GameState =>
    startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1, rulesVersion }, registry).state

  /** Every agent in `faction`'s supply onto court slot 1, so none is left to place. */
  function allToCourt(state: GameState, faction: FactionId): GameState {
    let figures = state.figures
    for (const id of contentsOf(figures, Location.reserve(faction))) {
      if (id.startsWith(`${faction}/Agent/`)) figures = moveFigure(figures, id, Location.court(1))
    }
    return { ...state, figures }
  }

  /** `n` of `faction`'s agents from court slot 1 back to its supply, as a rule returns them. */
  function back(state: GameState, faction: FactionId, n: number): GameState {
    let figures = state.figures
    const there = contentsOf(figures, Location.court(1)).filter((id) => id.startsWith(`${faction}/Agent/`))
    for (const id of there.slice(0, n)) figures = moveFigure(figures, id, Location.reserve(faction))
    return { ...state, figures }
  }

  /** Red, with every agent on court slot 1, provokes Fuel Outrage under `rulesVersion`. */
  const owing = (rulesVersion = RULES_VERSION): GameState =>
    provokeOutrage(allToCourt(at(rulesVersion), 'red'), 'red', 'Fuel')

  const secure = (state: GameState): GameState =>
    advance(state, { type: 'action/secure', faction: 'red', slot: 1, then: THEN }, registry).state

  it('the next agent back in supply goes onto the slot', () => {
    const state = owing()
    expect(onSlot(state, 'red', 'Fuel')).toEqual([])
    const settled = settleOwedAgents(back(state, 'red', 2))
    expect(onSlot(settled, 'red', 'Fuel')).toHaveLength(1)
    expect(onSlot(settled, 'red', 'Fuel')[0]).toMatch(/^red\/Agent\//)
    expect(agentsInSupply(settled, 'red')).toBe(1)
    expect(agentsInSupply(settled, 'yellow')).toBe(AGENTS_PER_FACTION)
    expect(settled.log.at(-1)).toBe('red covered their Fuel Outrage with an agent back in supply')
  })

  it('securing a card brings the agents back, and the step that does it pays the slot', () => {
    const out = secure(owing())
    expect(out.log).toContain('red covered their Fuel Outrage with an agent back in supply')
    expect(onSlot(out, 'red', 'Fuel')).toHaveLength(1)
    expect(agentsInSupply(out, 'red')).toBe(AGENTS_PER_FACTION - 1)
  })

  it('a game begun under older rules keeps the slot empty and the agent', () => {
    const out = secure(owing(OUTRAGE_AGENT_OWED_FROM - 1))
    expect(isOutraged(out, 'red', 'Fuel')).toBe(true)
    expect(onSlot(out, 'red', 'Fuel')).toEqual([])
    expect(agentsInSupply(out, 'red')).toBe(AGENTS_PER_FACTION)
    const returned = back(owing(OUTRAGE_AGENT_OWED_FROM - 1), 'red', 1)
    expect(settleOwedAgents(returned)).toBe(returned)
  })

  it('pays each owed slot once, in the order provoked, while agents last', () => {
    const state = provokeOutrage(provokeOutrage(allToCourt(at(RULES_VERSION), 'red'), 'red', 'Relic'), 'red', 'Fuel')
    const one = settleOwedAgents(back(state, 'red', 1))
    expect(onSlot(one, 'red', 'Relic')).toHaveLength(1)
    expect(onSlot(one, 'red', 'Fuel')).toEqual([])
    expect(agentsInSupply(one, 'red')).toBe(0)

    const all = settleOwedAgents(back(one, 'red', 3))
    expect(onSlot(all, 'red', 'Relic')).toHaveLength(1)
    expect(onSlot(all, 'red', 'Fuel')).toHaveLength(1)
    expect(agentsInSupply(all, 'red')).toBe(2)
    // Nothing is owed any more.
    expect(settleOwedAgents(all)).toBe(all)
  })

  it('clearing an Outrage still owed its agent returns nothing and ends the debt', () => {
    const cleared = clearOutrage(owing(), 'red', ['Fuel'])
    expect(agentsInSupply(cleared, 'red')).toBe(0)
    const returned = back(cleared, 'red', 1)
    expect(settleOwedAgents(returned)).toBe(returned)
  })

  it('a cleared slot\'s agent goes back to the supply, and from there to a slot still owed', () => {
    // One agent in supply: Fuel takes it, and Relic is owed.
    let state = back(allToCourt(at(RULES_VERSION), 'red'), 'red', 1)
    state = provokeOutrage(provokeOutrage(state, 'red', 'Fuel'), 'red', 'Relic')
    expect(onSlot(state, 'red', 'Fuel')).toHaveLength(1)
    expect(onSlot(state, 'red', 'Relic')).toEqual([])

    const cleared = clearOutrage(state, 'red', ['Fuel'])
    expect(agentsInSupply(cleared, 'red')).toBe(1)
    const settled = settleOwedAgents(cleared)
    expect(onSlot(settled, 'red', 'Relic')).toHaveLength(1)
    expect(agentsInSupply(settled, 'red')).toBe(0)
  })
})

/**
 * The rule that is easy to get backwards: HRF applies `OutrageAction` to the *battling*
 * faction — the one taking trophies — not to the player whose city was razed. These games
 * are driven with a battle-seeking policy until some city falls, then the log is checked
 * line by line: the faction that provoked must be the attacker of the battle it came from,
 * and the resource must be the one that system produces.
 */
describe('outrage from battle', () => {
  const BATTLE_LINE = /^(\w+) attacks (\w+) in ([\w-]+):/
  const OUTRAGE_LINE = /^(\w+) provoked (\w+) outrage/

  function corpus(): { seed: number; outrages: number; state: GameState }[] {
    const out: { seed: number; outrages: number; state: GameState }[] = []
    for (let seed = 1; seed <= 40; seed++) {
      const result = playToEnd({ board: 'Board4MixUp1', factions: [...FOUR], seed })
      const n = result.state.log.filter((l) => OUTRAGE_LINE.test(l)).length
      out.push({ seed, outrages: n, state: result.state })
    }
    return out
  }

  const games = corpus()

  it('fires at all — a razed city outrages somebody', () => {
    const total = games.reduce((n, g) => n + g.outrages, 0)
    expect(total).toBeGreaterThan(0)
  })

  it('outrages the attacker, for the resource of the system attacked', () => {
    let checked = 0
    for (const { state } of games) {
      let lastBattle: RegExpExecArray | null = null
      for (const line of state.log) {
        const battle = BATTLE_LINE.exec(line)
        if (battle) {
          lastBattle = battle
          continue
        }
        const outrage = OUTRAGE_LINE.exec(line)
        if (!outrage) continue

        expect(lastBattle).not.toBeNull()
        const [, attacker, , where] = lastBattle!
        // The provoker is the attacker, never the defender.
        expect(outrage[1]).toBe(attacker)
        expect(outrage[2]).toBe(systemInfo(where!).resource)
        checked++
      }
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('every logged outrage is present in final state', () => {
    for (const { state } of games) {
      for (const line of state.log) {
        const m = OUTRAGE_LINE.exec(line)
        if (!m) continue
        expect(outragedResources(state, m[1] as 'red')).toContain(m[2])
      }
    }
  })

  /**
   * Outrage is not in the save file — the journal is, and outrage has to fall back out of
   * replaying it. That only works if the game was driven through `applyExternal`, which is
   * what records the journal; `advance` alone leaves it empty and the reload starts fresh.
   */
  it('survives a save/load round trip', () => {
    const withOutrage = games.find((g) => g.outrages > 0)
    expect(withOutrage).toBeDefined()

    const options = { board: 'Board4MixUp1', factions: [...FOUR], seed: withOutrage!.seed }
    const played = playToEnd(options, seekBattle, 12000, true)
    expect(played.state.journal.length).toBeGreaterThan(0)
    expect(FOUR.some((f) => outragedResources(played.state, f).length > 0)).toBe(true)

    const reloaded = loadGame(serializeGame(options, played), registry)
    for (const f of FOUR) {
      expect(outragedResources(reloaded.result.state, f)).toEqual(outragedResources(played.state, f))
    }
  })
})

// --- helpers ---------------------------------------------------------------

/** Minimal direct placement, to reach a slot the normal `gain` path never fills. */
function moveInto(tracker: GameState['resources'], token: string, to: string) {
  const at = new Map(tracker.at)
  const contents = new Map(tracker.contents)
  const from = at.get(token)
  if (from !== undefined) {
    contents.set(from, (contents.get(from) ?? []).filter((t) => t !== token))
  }
  at.set(token, to)
  contents.set(to, [...(contents.get(to) ?? []), token])
  return { at, contents }
}

type Policy = (c: Extract<Continue, { kind: 'ask' }>) => Action

/**
 * Seeks battles that actually raze buildings. Two details matter, and both cost a debugging
 * round to find: the policy has to **move ships** or opposing fleets never co-locate and no
 * battle is ever offered at all; and the dice pool is chosen *among the `battle/roll`
 * options*, so taking the first one takes the smallest pool. Raid dice are what strike
 * buildings, so the biggest raid-heavy pool is the one that reaches a city.
 */
const seekBattle: Policy = (c) => {
  const rolls = c.actions.filter((a) => a.type === 'battle/roll')
  if (rolls.length > 0) {
    const score = (x: Action) =>
      Number(x['raid'] ?? 0) * 100 +
      Number(x['skirmish'] ?? 0) +
      Number(x['assault'] ?? 0) +
      Number(x['raid'] ?? 0)
    return rolls.reduce((best, a) => (score(a) > score(best) ? a : best))
  }
  for (const t of ['battle/system', 'battle/target', 'battle/declare']) {
    const a = c.actions.find((x) => x.type === t)
    if (a) return a
  }
  const menu = c.actions.find((a) => a['label'] === 'Battle')
  if (menu) return menu
  const move = c.actions.find((a) => a.type === 'action/move-ship')
  if (move) return move
  const moveMenu = c.actions.find((a) => a['label'] === 'Move')
  if (moveMenu) return moveMenu
  const lead = c.actions.find((a) => a.type === 'turn/lead')
  if (lead) return lead
  const declare = c.actions.find((a) => a.type === 'ambition/declare')
  if (declare) return declare
  return (
    c.actions.find((a) => a.type === 'turn/end') ??
    c.actions.find((a) => a.type === 'turn/skip-seize') ??
    c.actions.find((a) => a.type === 'ambition/skip-declare') ??
    c.actions.find((a) => a.type === 'turn/pass') ??
    c.actions[0]!
  )
}

function playToEnd(
  options: Parameters<typeof startGame>[0],
  policy: Policy = seekBattle,
  limit = 12000,
  journal = false,
): RuleResult {
  let step = startGame(options, registry)
  for (let i = 0; i < limit; i++) {
    const c = step.continue
    if (c.kind === 'gameOver') return step
    if (c.kind !== 'ask') throw new Error(`unexpected ${c.kind}`)
    const action = policy(c)
    step = journal ? applyExternal(step, action, registry) : advance(step.state, action, registry)
  }
  throw new Error('game did not terminate')
}

describe('outrage costs you the Guild cards of that suit', () => {
  const registry2 = defaultRegistry()
  const start = (): GameState =>
    startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry2).state

  /** Put a court card straight into a faction's secured pile. */
  function secure(state: GameState, faction: 'red', cardId: string): GameState {
    const contents = new Map(state.courtCards.contents)
    const at = new Map(state.courtCards.at)
    const from = at.get(cardId)
    if (from !== undefined) {
      contents.set(from, (contents.get(from) ?? []).filter((c) => c !== cardId))
    }
    const pile = CourtPile.secured(faction)
    contents.set(pile, [...(contents.get(pile) ?? []), cardId])
    at.set(cardId, pile)
    return { ...state, courtCards: { ...state.courtCards, contents, at } }
  }

  const held = (s: GameState): readonly string[] => contentsOf(s.courtCards, CourtPile.secured('red'))

  it('discards a secured Guild card whose suit is outraged', () => {
    // bc02 Mining Interest is a Material guild, and not Loyal.
    const s = secure(start(), 'red', 'bc02')
    expect(held(s)).toContain('bc02')
    const after = provokeOutrage(s, 'red', 'Material')
    expect(held(after)).not.toContain('bc02')
    expect(contentsOf(after.courtCards, CourtPile.discard())).toContain('bc02')
    expect(after.log.join('\n')).toContain('lost')
  })

  it('leaves cards of other suits alone', () => {
    const s = secure(start(), 'red', 'bc02')
    expect(held(provokeOutrage(s, 'red', 'Fuel'))).toContain('bc02')
  })

  it('keeps a Loyal guild — that is the first line on all five of them', () => {
    // bc01 Loyal Engineers is a Material guild, and Loyal.
    const s = secure(start(), 'red', 'bc01')
    expect(held(provokeOutrage(s, 'red', 'Material'))).toContain('bc01')
  })

  it('keeps every guild while Guild Loyalty is held', () => {
    const s = { ...secure(start(), 'red', 'bc02'), lores: { red: ['lore29'] } }
    expect(held(provokeOutrage(s, 'red', 'Material'))).toContain('bc02')
  })

  it('takes several at once, and only the matching ones', () => {
    let s = secure(start(), 'red', 'bc02')   // Material guild
    s = secure(s, 'red', 'bc03')             // Material guild
    s = secure(s, 'red', 'bc01')             // Material, Loyal
    s = secure(s, 'red', 'bc09')             // Fuel guild
    const after = provokeOutrage(s, 'red', 'Material')
    expect(held(after)).toEqual(expect.arrayContaining(['bc01', 'bc09']))
    expect(held(after)).not.toContain('bc02')
    expect(held(after)).not.toContain('bc03')
  })
})
