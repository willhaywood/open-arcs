/**
 * What is true of every Flagship at every step of a game, for the tests that play one.
 *
 * A Flagship is a piece of a kind of its own, and the rules that move, hit, destroy or take a
 * ship each had to be told what to do with it (docs/25). A rule that was missed would take the
 * piece off the map or mark it damaged, with no error. So the tests put this module ahead of the
 * rules, where it sees the state before each action, and takes none.
 */

import { contentsOf, parseFigureId, unhandled } from '@arcs/engine'
import type { GameState, RuleModule } from '@arcs/engine'

import { BoardSlot, ROWS, SLOTS, flagshipOf } from '../src/index.js'

export const FLAGSHIP_WATCH = 'flagship-watch'

/** What is wrong with a Flagship or its board, or undefined when nothing is. */
export function flagshipFault(state: GameState): string | undefined {
  for (const faction of state.factions) {
    const flagship = flagshipOf(state, faction)
    if (flagship === undefined) continue
    const at = state.figures.at.get(flagship)
    if (at?.startsWith('system:') !== true) return `${faction}'s Flagship is in ${at}, not a system`
    if (state.damaged.includes(flagship)) return `${faction}'s Flagship is damaged`
    for (const slot of SLOTS) {
      for (const row of ROWS) {
        const there = contentsOf(state.figures, BoardSlot[row](faction, slot))
        if (there.length > 1) return `${faction}'s ${slot} ${row} holds ${there.join(' and ')}`
        const odd = there.find((id) => {
          const f = parseFigureId(id)
          return f.color !== faction || (f.piece !== 'City' && f.piece !== 'Starport')
        })
        if (odd !== undefined) return `${faction}'s ${slot} ${row} holds ${odd}`
      }
    }
  }
  return undefined
}

/** `state`, checked. */
export function checkFlagships(state: GameState): GameState {
  const fault = flagshipFault(state)
  if (fault !== undefined) throw new Error(fault)
  return state
}

/** A module for the front of a rule chain. */
export const flagshipWatch: RuleModule = {
  id: FLAGSHIP_WATCH,
  perform: (state) => unhandled(checkFlagships(state)),
}
