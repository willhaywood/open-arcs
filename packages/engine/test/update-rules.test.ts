/**
 * A game begun under older rules, brought up to the newest partway through (docs/11 section 7).
 *
 * The update is an entry in the journal, so it reaches a joined game as a move does. What came
 * before it replays under the rules it was played by, and what comes after is played by the newest.
 */

import { describe, expect, it } from 'vitest'

import {
  Location,
  RULES_VERSION,
  UpdateRules,
  applyExternal,
  canUpdateRules,
  contentsOf,
  defaultRegistry,
  hasOlderRules,
  move,
  parseFigureId,
  replayGame,
  slotsOf,
  startGame,
  undo,
} from '../src/index.js'
import type { Action, FactionId, GameState, NewGameOptions, RuleResult } from '../src/index.js'

const registry = defaultRegistry()
const THREE: readonly FactionId[] = ['red', 'yellow', 'blue']
const begun = (rulesVersion: number): NewGameOptions => ({ board: 'Board3MixUp', factions: THREE, seed: 5, rulesVersion })

const offered = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])

/** The game where red is to lead its first card. */
function waiting(options: NewGameOptions): RuleResult {
  let r = startGame(options, registry)
  while (!offered(r).some((a) => a.type === 'turn/lead')) r = applyExternal(r, offered(r)[0]!, registry)
  return r
}

describe('updating the rules of a game', () => {
  it('changes the rules and nothing else, whoever asks, and says so in the log', () => {
    const before = waiting(begun(42))
    const after = applyExternal(before, UpdateRules('blue'), registry)
    expect(after.continue).toBe(before.continue)
    expect(after.state).toEqual({
      ...before.state,
      rulesVersion: RULES_VERSION,
      log: [...before.state.log, 'blue updated the game to the newest rules'],
      journal: [...before.state.journal, `game/update-rules(faction="blue",version=${RULES_VERSION})`],
    })
    const told = ({ state: s }: RuleResult): unknown => [s.rulesVersion, s.log, s.journal, s.figures.at, s.resources.at]
    expect(told(replayGame(begun(42), after.state.journal, registry))).toEqual(told(after))
    expect(told(undo(begun(42), after, registry))).toEqual(told(before))
  })

  it('is for a game on older rules, while it waits for a card to be played', () => {
    const lead = waiting(begun(5))
    expect([hasOlderRules(lead.state), canUpdateRules(lead)]).toEqual([true, true])

    const led = applyExternal(lead, offered(lead).find((a) => a.type === 'turn/lead')!, registry)
    expect([hasOlderRules(led.state), canUpdateRules(led)]).toEqual([true, false])

    const newest = applyExternal(lead, UpdateRules('red'), registry)
    expect([hasOlderRules(newest.state), canUpdateRules(newest)]).toEqual([false, false])
    expect(hasOlderRules({ ...lead.state, isOver: true })).toBe(false)
  })

  it('refuses a version that is not newer, or that this engine does not know', () => {
    const lead = waiting(begun(42))
    for (const version of [41, 42, RULES_VERSION + 1, 42.5, undefined]) {
      expect(() => applyExternal(lead, { ...UpdateRules('red'), version }, registry)).toThrow('cannot be updated')
    }
  })

  it('asks a player with a resource in a covered slot to see to it, once a card is played', () => {
    /** Red about to lead, with a resource in the last slot their cities left open, now covered. */
    const covered = (rulesVersion: number): RuleResult => {
      const lead = waiting(begun(rulesVersion))
      const inPlay = [...lead.state.figures.at].find(
        ([id, at]) => at.startsWith('system:') && parseFigureId(id).color === 'red' && parseFigureId(id).piece === 'City',
      )![0]
      const last = slotsOf(lead.state, 'red').at(-1)!
      const held = slotsOf(lead.state, 'red').flatMap((s) => [...contentsOf(lead.state.resources, s)])[0]!
      const resources = move(lead.state.resources, held, last)
      const figures = move(lead.state.figures, inPlay, Location.reserve('red'))
      return { ...lead, state: { ...lead.state, resources, figures } }
    }
    const asksRed = (r: RuleResult): boolean => {
      const lead = offered(r).find((a) => a.type === 'turn/lead')!
      let next = applyExternal(r, lead, registry)
      for (let i = 0; i < 3 && !offered(next).some((a) => a.type.startsWith('resources/arrange')); i++) {
        if (offered(next).some((a) => a.type === 'turn/prelude-done')) return false
        next = applyExternal(next, offered(next).find((a) => a.type === 'ambition/skip-declare') ?? offered(next)[0]!, registry)
      }
      return true
    }
    const state = (r: RuleResult): GameState => r.state
    expect(slotsOf(state(covered(22)), 'red').length).toBeLessThan(slotsOf(state(waiting(begun(22))), 'red').length)
    expect(applyExternal(covered(22), UpdateRules('red'), registry).state.arrangeOwed).toEqual({ red: [] })
    expect(asksRed(applyExternal(covered(22), UpdateRules('red'), registry))).toBe(true)
    expect(asksRed(covered(22))).toBe(false)
    // Later rules have asked already, as the city came home.
    expect(applyExternal(covered(23), UpdateRules('red'), registry).state.arrangeOwed).toBeUndefined()
  })
})
