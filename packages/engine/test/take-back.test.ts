/**
 * The lock on taking an action back in a joined game (docs/17 section 7a), over whole games.
 *
 * Each game is played by a seeded walk that never picks an escape (Back, Cancel, Skip) while
 * anything else is offered, so it reaches battles, Court draws and chapter ends. Every action is
 * checked both ways: whatever left something to chance or brought a hidden card out is locked,
 * and nothing else is.
 */

import { describe, expect, it } from 'vitest'

import { CardLocation, CourtPile, applyExternal, contentsOf, defaultRegistry, replayGame, startGame, takeBackLock } from '../src/index.js'
import type { Action, FactionId, GameState, NewGameOptions, RuleResult } from '../src/index.js'

const registry = defaultRegistry()
const ESCAPES = ['action/back', 'battle/cancel', 'action/skip']

interface Step {
  readonly before: GameState
  readonly action: Action
  readonly after: GameState
}

const optionsOf = (seed: number): NewGameOptions => ({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed })

/** Every step with an actor of a game played by a seeded walk. */
function walk(seed: number, limit = 3000): Step[] {
  let r: RuleResult = startGame(optionsOf(seed), registry)
  let pick = seed * 7919
  const steps: Step[] = []
  for (let i = 0; i < limit && !r.state.isOver; i++) {
    const c = r.continue
    const options: readonly Action[] =
      c.kind === 'ask' ? c.actions : c.kind === 'multiAsk' ? c.asks[0]!.actions : c.kind === 'milestone' ? [c.action] : []
    if (options.length === 0) break
    const forward = options.filter((o) => !ESCAPES.includes(o.type))
    const from = forward.length > 0 ? forward : options
    pick = (Math.imul(pick, 1103515245) + 12345) >>> 0
    const action = from[pick % from.length]!
    const next = applyExternal(r, action, registry)
    if (typeof action['faction'] === 'string') steps.push({ before: r.state, action, after: next.state })
    r = next
  }
  return steps
}

const STEPS = [3, 8, 21].flatMap((seed) => walk(seed))
const lockOf = (s: Step): string | undefined => takeBackLock(s.before, s.after, s.action['faction'] as FactionId)

/** Whether anything at `at` in `before` is elsewhere in `after`. */
const leftFrom = (before: GameState['cards'], after: GameState['cards'], at: string): boolean =>
  contentsOf(before, at).some((id) => after.at.get(id) !== at)

/** The causes the lock is for, worked out here without `takeBackLock`. */
function causes(s: Step): boolean {
  const actor = s.action['faction'] as FactionId
  const rivals = s.before.factions.filter((f) => f !== actor)
  return (
    s.before.rng.seed !== s.after.rng.seed ||
    leftFrom(s.before.cards, s.after.cards, CardLocation.deck()) ||
    leftFrom(s.before.cards, s.after.cards, CardLocation.discard()) ||
    rivals.some((f) => leftFrom(s.before.cards, s.after.cards, CardLocation.hand(f))) ||
    leftFrom(s.before.courtCards, s.after.courtCards, CourtPile.deck()) ||
    s.before.unusedLore.some((l) => !s.after.unusedLore.includes(l))
  )
}

describe('taking an action back in a joined game', () => {
  it('plays enough to see dice, Court draws and chapter ends', () => {
    const types = new Set(STEPS.map((s) => s.action.type))
    for (const type of ['battle/roll', 'battle/hit', 'action/secure', 'action/move-ships', 'action/build', 'turn/lead']) {
      expect(types, type).toContain(type)
    }
    expect(STEPS.filter((s) => lockOf(s) === 'the action cards were shuffled').length).toBeGreaterThan(0)
  })

  it('locks every action that left something to chance or brought a hidden card out', () => {
    const missed = STEPS.filter((s) => causes(s) && lockOf(s) === undefined).map((s) => s.action.type)
    expect(missed).toEqual([])
  })

  it('locks nothing else', () => {
    const extra = STEPS.filter((s) => !causes(s) && lockOf(s) !== undefined).map((s) => `${s.action.type}: ${lockOf(s)}`)
    expect(extra).toEqual([])
  })

  it('locks a Battle at its roll and not before or after, so hits placed can still be moved', () => {
    for (const s of STEPS.filter((x) => x.action.type === 'battle/roll')) expect(lockOf(s)).toBe('the dice were rolled')
    for (const s of STEPS.filter((x) => ['battle/system', 'battle/hit'].includes(x.action.type))) {
      expect(lockOf(s)).toBeUndefined()
    }
  })

  it('says the same when the state before was replayed, which is how a joined game has it', () => {
    // Equal states that share no objects: the dice still showing are not a new roll.
    const inBattle = ['battle/roll', 'battle/hit']
    const steps = walk(3).filter((s) => inBattle.includes(s.action.type)).slice(0, 12)
    expect(new Set(steps.map((s) => s.action.type))).toEqual(new Set(inBattle))
    for (const s of steps) {
      const before = replayGame(optionsOf(3), s.before.journal, registry).state
      expect(lockOf({ ...s, before }), s.action.type).toBe(lockOf(s))
    }
  })

  it('leaves a Move, a Build and a card played open, unless the chapter ended with them', () => {
    const open = ['action/move-ships', 'action/build', 'turn/lead', 'turn/copy', 'turn/pivot', 'turn/surpass']
    for (const s of STEPS.filter((x) => open.includes(x.action.type))) {
      expect([undefined, 'the action cards were shuffled'], s.action.type).toContain(lockOf(s))
    }
  })

  it('locks a Secure that draws the Court a new card', () => {
    // One that also ended the chapter says the cards were shuffled, which is the bigger news.
    const secures = STEPS.filter(
      (s) =>
        s.action.type === 'action/secure' &&
        s.before.rng.seed === s.after.rng.seed &&
        leftFrom(s.before.courtCards, s.after.courtCards, CourtPile.deck()),
    )
    expect(secures.length).toBeGreaterThan(0)
    for (const s of secures) expect(lockOf(s)).toBe('a new Court card was drawn')
  })
})
