/**
 * Cancel before an action has done anything gives the pip back, or what was paid for the action in
 * the Prelude (`rules/cancel.ts`).
 *
 * Whole games check that nothing changes on the way back (`campaign/test/cancel-back.test.ts`).
 * These check where the pip comes back, and the places it still goes: a return without the mark
 * (a recorded game, a trait's pair), and a Battle once the defender has acted. A trophy or a
 * captive paid with the lore cards is in `lore-ambition.test.ts`.
 */

import { describe, expect, it } from 'vitest'

import {
  BACK,
  CourtPile,
  Location,
  RULES_VERSION,
  ResourceSlot,
  advance,
  canTake,
  connectedSystems,
  contentsOf,
  defaultRegistry,
  move,
  parseResourceToken,
  slotsOf,
  startGame,
  supplyOf,
} from '../src/index.js'
import type { Action, Continue, FactionId, GameState, RuleResult, SystemId } from '../src/index.js'
import { refuses } from '../src/ai/heuristic.js'
import { cancelable } from '../src/rules/cancel.js'

const registry = defaultRegistry()
const THREE = ['red', 'yellow', 'blue'] as const

const fresh = (): GameState => startGame({ board: 'Board3MixUp', factions: [...THREE], seed: 1 }, registry).state

const ask = (c: Continue): Extract<Continue, { kind: 'ask' }> => {
  if (c.kind !== 'ask') throw new Error(`expected an ask, got ${c.kind}`)
  return c
}

/** Red's pip step `done` of three, on a card of `suit`. */
const pip = (suit: string, done = 0): Action => ({ type: 'turn/pips', faction: 'red', suit, done, total: 3 })

/** Red's pip menu at that step. */
const menu = (s: GameState, suit: string, done = 0): RuleResult => advance(s, pip(suit, done), registry)

function offered(r: RuleResult, test: (a: Action) => boolean, what: string): Action {
  const found = ask(r.continue).actions.find(test)
  if (found === undefined) throw new Error(`no ${what}: ${ask(r.continue).actions.map((a) => a.type).join(', ')}`)
  return found
}

const take = (r: RuleResult, action: string): RuleResult =>
  advance(r.state, offered(r, (a) => a.type === 'action/take' && a['action'] === action, action), registry)

const cancelOf = (r: RuleResult): Action => offered(r, (a) => a['label'] === 'Cancel', 'Cancel')

const withLeader = (s: GameState, faction: FactionId, id: string): GameState => ({
  ...s,
  leaders: { ...s.leaders, [faction]: id },
})

/** Red copied this round, which is when a leader's trait offers its pairs and second actions. */
const copied = (s: GameState): GameState => ({ ...s, roundPlays: [...s.roundPlays, { faction: 'red', cardId: 'x', kind: 'copy' }] })

const withLore = (s: GameState, faction: FactionId, id: string): GameState => ({
  ...s,
  lores: { ...s.lores, [faction]: [...(s.lores[faction] ?? []), id] },
})

/** Every figure on the map sent home, so a test owns what stands where. */
function emptied(s: GameState): GameState {
  let figures = s.figures
  for (const system of s.board.systems) {
    for (const id of contentsOf(figures, Location.system(system))) {
      figures = move(figures, id, `reserve:${id.slice(0, id.indexOf('/'))}`)
    }
  }
  return { ...s, figures }
}

function place(s: GameState, color: string, system: SystemId, piece: string, n: number): GameState {
  const going = contentsOf(s.figures, `reserve:${color}`)
    .filter((id) => id.startsWith(`${color}/${piece}/`))
    .slice(0, n)
  let figures = s.figures
  for (const id of going) figures = move(figures, id, Location.system(system))
  return { ...s, figures }
}

describe('Cancel on an action taken from the pip menu', () => {
  it('Influence, then Cancel: back at the same pip, with nothing changed', () => {
    const at = menu(fresh(), 'Mobilization')
    const opened = take(at, 'Influence')
    const cancel = cancelOf(opened)
    expect(cancel.type).toBe(BACK)
    const back = advance(opened.state, cancel, registry)
    expect(ask(back.continue)).toEqual(ask(at.continue))
    expect(back.state).toEqual(at.state)
  })

  it('at the last pip: two Influences, then a third cancelled, and the turn goes on (issue #156)', () => {
    let at = menu(fresh(), 'Mobilization')
    for (let n = 0; n < 2; n++) {
      const opened = take(at, 'Influence')
      at = advance(opened.state, offered(opened, (a) => a['label'] !== 'Cancel', 'a card'), registry)
    }
    expect(ask(at.continue).prompt).toMatch(/action 3 of 3/)
    const opened = take(at, 'Influence')
    const back = advance(opened.state, cancelOf(opened), registry)
    expect(ask(back.continue)).toEqual(ask(at.continue))
    expect(back.state).toEqual(at.state)
    expect(ask(back.continue).actions.some((a) => a['action'] === 'Move')).toBe(true)
  })

  it('every action that asks red anything offers it, and each goes back to the same pip', () => {
    const s = fresh()
    const seen: string[] = []
    for (const suit of ['Administration', 'Aggression', 'Construction', 'Mobilization']) {
      const at = menu(s, suit, 1)
      for (const t of ask(at.continue).actions.filter((a) => a.type === 'action/take')) {
        const opened = advance(at.state, t, registry)
        if (opened.continue.kind !== 'ask' || opened.continue.faction !== 'red') continue
        const cancel = cancelOf(opened)
        expect(cancel.type, t['action'] as string).toBe(BACK)
        expect(ask(advance(opened.state, cancel, registry).continue)).toEqual(ask(at.continue))
        seen.push(t['action'] as string)
      }
    }
    expect([...new Set(seen)].sort()).toEqual(['Build', 'Influence', 'Move', 'Tax'])
  })

  it('a return without the mark keeps the Cancel that spends the pip, as a recorded game has it', () => {
    const at = menu(fresh(), 'Mobilization')
    // A journal recorded before the mark, or a take the menu did not offer directly.
    const opened = advance(at.state, { type: 'action/take', faction: 'red', action: 'Influence', then: pip('Mobilization', 1) }, registry)
    const cancel = cancelOf(opened)
    expect(cancel.type).toBe('action/skip')
    expect(ask(advance(opened.state, cancel, registry).continue).prompt).toMatch(/action 2 of 3/)
  })

  describe('bought in the Prelude', () => {
    /** Red's Prelude, holding a Fuel and a Material in its first two slots. */
    const prelude = (): RuleResult => {
      // Today's rules, under which gaining a resource opens the board: giving one back must not.
      const options = { board: 'Board3MixUp', factions: [...THREE], seed: 1, rulesVersion: RULES_VERSION } as const
      const s: GameState = { ...startGame(options, registry).state, chapter: 1 }
      const [first, second] = slotsOf(s, 'red')
      let resources = s.resources
      for (const slot of slotsOf(s, 'red')) {
        for (const t of contentsOf(resources, slot)) {
          resources = move(resources, t, ResourceSlot.supply(parseResourceToken(t).resource))
        }
      }
      resources = move(resources, supplyOf(resources, 'Fuel')[0]!, first!)
      resources = move(resources, supplyOf(resources, 'Material')[0]!, second!)
      return advance({ ...s, resources }, { type: 'turn/prelude', faction: 'red', suit: 'Mobilization', pips: 2 }, registry)
    }
    const buys = (r: RuleResult): Action[] => ask(r.continue).actions.filter((a) => a.type === 'turn/prelude-spend')

    it('gives the resource back to its slot, and opens no board for it as a gain would', () => {
      const at = prelude()
      expect(buys(at).map((a) => a['action'])).toEqual(expect.arrayContaining(['Move', 'Build']))
      for (const buy of buys(at)) {
        const opened = advance(at.state, buy, registry)
        expect(opened.state.resources).not.toEqual(at.state.resources)
        const cancel = cancelOf(opened)
        expect(cancel.type, String(buy['label'])).toBe(BACK)
        const back = advance(opened.state, cancel, registry)
        expect(back.state, String(buy['label'])).toEqual(at.state)
        expect(back.continue, String(buy['label'])).toEqual(at.continue)
      }
    })

    it('keeps the resource spent once the action is done, with nothing left to go back to', () => {
      const at = prelude()
      const opened = advance(at.state, buys(at).find((a) => a['action'] === 'Build')!, registry)
      const built = advance(opened.state, ask(opened.continue).actions[0]!, registry)
      expect(ask(built.continue).prompt).toBe('red — Prelude')
      expect(buys(built).some((a) => a['resource'] === 'Material')).toBe(false)
      expect(built.state.beforePurchase).toBeUndefined()
    })

    describe('a Guild card discarded for its Prelude action', () => {
      const FARSEERS = 'bc17'
      /** A card discarded to place 3 ships in a system its holder controls. */
      const SHIP_PLACER = 'bc13'
      const holding = (card: string, more: (s: GameState) => GameState = (s) => s): RuleResult => {
        const at = prelude().state
        const s = more({ ...at, courtCards: move(at.courtCards, card, CourtPile.secured('red')) })
        return advance(s, { type: 'turn/prelude', faction: 'red', suit: 'Mobilization', pips: 2 }, registry)
      }
      const cardIn = (s: GameState, card: string): boolean => contentsOf(s.courtCards, CourtPile.secured('red')).includes(card)
      const use = (r: RuleResult, ability: string): RuleResult =>
        advance(r.state, offered(r, (a) => a.type === 'turn/prelude-guild' && a['ability'] === ability, ability), registry)

      it('comes back from Farseers, whatever was picked, until the hand is changed', () => {
        const at = holding(FARSEERS)
        const asking = use(at, 'farseers')
        expect(cardIn(asking.state, FARSEERS)).toBe(false)
        const picked = advance(asking.state, offered(asking, (a) => a.type === 'turn/farseers-pick', 'a card'), registry)
        for (const r of [asking, picked]) {
          const back = advance(r.state, cancelOf(r), registry)
          expect(back.state).toEqual(at.state)
          expect(back.continue).toEqual(at.continue)
        }
      })

      it('comes back from the ships it would place, before the system is picked', () => {
        const at = holding(SHIP_PLACER)
        const asking = use(at, 'ships')
        expect(cardIn(asking.state, SHIP_PLACER)).toBe(false)
        const back = advance(asking.state, cancelOf(asking), registry)
        expect(back.state).toEqual(at.state)
        const placed = advance(asking.state, offered(asking, (a) => a.type === 'turn/ships-place', 'a system'), registry)
        expect(placed.state.beforePurchase).toBeUndefined()
        expect(cardIn(placed.state, SHIP_PLACER)).toBe(false)
      })

      it('in a recorded game stays discarded', () => {
        const at = holding(FARSEERS)
        const { cancelable: _, ...recorded } = offered(at, (a) => a['ability'] === 'farseers', 'farseers')
        const asking = advance(at.state, recorded as Action, registry)
        expect(asking.state.beforePurchase).toBeUndefined()
        expect(ask(asking.continue).actions.some((a) => a.type === BACK)).toBe(false)
      })
    })

    it('keeps the old Cancel in a recorded game, whose purchase carries no mark', () => {
      const at = prelude()
      const { cancelable: _, ...recorded } = buys(at).find((a) => a['action'] === 'Move')!
      const opened = advance(at.state, recorded as Action, registry)
      expect(opened.state.beforePurchase).toBeUndefined()
      expect(cancelOf(opened).type).toBe('action/skip')
      const after = advance(opened.state, cancelOf(opened), registry)
      expect(ask(after.continue).prompt).toBe('red — Prelude')
      expect(buys(after).some((a) => a['resource'] === 'Fuel')).toBe(false)
    })
  })

  it("a trait's pair is not marked: its Cancel spends the pip", () => {
    const at = menu(copied(withLeader(fresh(), 'red', 'leader06')), 'Aggression')
    const pair = offered(at, (a) => a['label'] === 'Move, then may Battle', 'the Tactical pair')
    expect(cancelOf(advance(at.state, pair, registry)).type).toBe('action/skip')
  })

  it("the Noble's second Influence comes after the first has placed an agent: its Cancel spends the pip", () => {
    const at = menu(copied(withLeader(fresh(), 'red', 'leader12')), 'Mobilization')
    const opened = take(at, 'Influence')
    expect(cancelOf(opened).type).toBe(BACK)
    const second = advance(opened.state, offered(opened, (a) => a.type === 'action/influence', 'an Influence'), registry)
    expect(ask(second.continue).actions.some((a) => a.type === 'action/influence')).toBe(true)
    expect(cancelOf(second).type).toBe('action/skip')
  })

  it('an action with nothing to do is still not offered, with the mark on its return', () => {
    let s = fresh()
    for (const id of contentsOf(s.figures, 'reserve:red').filter((x) => x.startsWith('red/Agent/'))) {
      s = { ...s, figures: move(s.figures, id, Location.trophies('yellow')) }
    }
    expect(canTake(s, 'red', 'Influence', cancelable(pip('Mobilization', 1)))).toBe(false)
    expect(canTake(fresh(), 'red', 'Influence', cancelable(pip('Mobilization', 1)))).toBe(true)
  })

  it('bots never take it', () => {
    expect(refuses({ type: BACK, faction: 'red', then: pip('Mobilization', 1), label: 'Cancel' })).toBe(true)
    expect(refuses({ type: BACK })).toBe(true)
  })
})

describe('Cancel in a Battle', () => {
  /** Red's three ships against yellow's one in a system; `blue` adds a second target. */
  function arena(blue = false): { s: GameState; system: SystemId; next: SystemId } {
    const base = fresh()
    const system = base.board.systems[0]!
    const next = connectedSystems(base.board, system)[0]!
    let s = emptied(base)
    s = place(s, 'red', system, 'Ship', 3)
    s = place(s, 'yellow', system, 'Ship', 1)
    if (blue) s = place(s, 'blue', system, 'Ship', 1)
    return { s, system, next }
  }

  /** Red's Aggression menu, Battle taken, the system chosen. */
  function inBattle(s: GameState, system: SystemId): { at: RuleResult; r: RuleResult } {
    const at = menu(s, 'Aggression')
    const declared = take(at, 'Battle')
    const chosen = offered(declared, (a) => a.type === 'battle/system' && a['system'] === system, 'the system')
    return { at, r: advance(declared.state, chosen, registry) }
  }

  /** Answer with the first option until red is asked for its dice. */
  function toDice(r: RuleResult): RuleResult {
    let at = r
    for (let i = 0; i < 20 && !ask(at.continue).actions.some((a) => a.type === 'battle/roll'); i++) {
      at = advance(at.state, ask(at.continue).actions[0]!, registry)
    }
    return at
  }

  it('gives the pip back at the system, the target and the dice', () => {
    const { s, system } = arena(true)
    const at = menu(s, 'Aggression')
    const declared = take(at, 'Battle')
    expect(cancelOf(declared).type).toBe(BACK)
    const { r: targets } = inBattle(s, system)
    expect(ask(targets.continue).actions.some((a) => a.type === 'battle/target')).toBe(true)
    expect(cancelOf(targets).type).toBe(BACK)
    const dice = advance(targets.state, offered(targets, (a) => a.type === 'battle/target', 'a target'), registry)
    expect(ask(dice.continue).actions.some((a) => a.type === 'battle/roll')).toBe(true)
    const back = advance(dice.state, cancelOf(dice), registry)
    expect(cancelOf(dice).type).toBe(BACK)
    expect(ask(back.continue)).toEqual(ask(at.continue))
    expect(back.state).toEqual(at.state)
  })

  it("spends the pip once the defender's Predictive Sensors have been asked", () => {
    let { s, system, next } = arena()
    s = withLore(place(s, 'yellow', next, 'Ship', 2), 'yellow', 'lore15')
    const { r } = inBattle(s, system)
    expect(ask(r.continue).faction).toBe('yellow')
    const dice = toDice(r)
    expect(ask(dice.continue).faction).toBe('red')
    const cancel = cancelOf(dice)
    expect(cancel.type).toBe('battle/cancel')
    expect(ask(advance(dice.state, cancel, registry).continue).prompt).toMatch(/action 2 of 3/)
  })

  it("spends the pip once the defender's Railgun Arrays have fired", () => {
    const { s, system } = arena()
    const { r } = inBattle(withLore(s, 'yellow', 'lore12'), system)
    const dice = toDice(r)
    expect(dice.state.log.some((l) => l.includes('Railgun Arrays'))).toBe(true)
    expect(cancelOf(dice).type).toBe('battle/cancel')
  })
})
