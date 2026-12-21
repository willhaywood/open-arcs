/**
 * Moving the Pacifist's Witnesses (docs/28 section 2; `pacifist.ts`).
 *
 * "You may move Witnesses you control. When you Catapult move ships, you may move Witnesses along
 * with them." The FAQ adds that a Witness may go with Loyal ships on any move, and only one they
 * control. A Witness is no ship, so the base rules' fleets never hold one, and this file adds them:
 *
 *   - **With ships.** When Loyal ships are about to leave a system whose Witnesses their player
 *     controls, they are asked how many go too. The base move is made, and those are set down
 *     beside the ships. Alike, so it is a count, and the move names which they are. A further leg
 *     of a Catapult asks again of the ones still with the run: a run drops pieces at a gate and
 *     picks none up. Control is read where the move begins, and not again at each gate of a run.
 *     Sprinter Drives' further move is a move of Loyal ships of its own, and asks as one.
 *   - **Alone.** With the Move action, one system and no Catapult, any number from one system their
 *     player controls. Where they have ships there, that fleet's "how many?" question offers it;
 *     where they have none, the Move itself does (`moveExtras`): a regent who commands the
 *     Imperial ships there controls it with no ship of their own (`laws.ts`).
 *
 * A Witness brings no Imperial ship, pays no toll at a rival's gate (Gate Ports takes it from
 * ships) and launches nothing. The Flagship's moves are the pattern (`flagship-move.ts`); that is
 * one piece, asked about with a yes or a no.
 *
 * This file imports none of `movement.ts`, `laws.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  StandardActionsModule,
  cancelOr,
  contentsOf,
  move,
  moveDestinations,
  parseFigureId,
  rules,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { beforeTheWayOut, shipsGoing, standsIn, unlabelled } from './flagship-move.js'
import { witnessSystems, witnessesAt } from './pacifist.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** "your Witness", "2 Witnesses". */
const witnesses = (n: number): string => (n === 1 ? 'your Witness' : `${n} Witnesses`)

const isLeg = (action: Action): boolean => action.type === 'action/move-more' || action.type === 'action/move-more-go'

/** A move of ships the base rules make: a fleet's, a further leg of its run, or Sprinter Drives'. */
const movesShips = (action: Action): boolean =>
  action.type === 'action/move-ships' || action.type === 'action/move-more-go' || action.type === 'action/lore-sprint'

/** Where the ships of a move are leaving from. A leg names its ships, which stand where the last left them. */
function originOf(state: GameState, moving: Action): SystemId | undefined {
  if (moving.type !== 'action/move-more-go') return moving['from'] as SystemId
  return standsIn(state, (moving['group'] as readonly FigureId[])[0])
}

/** The Witnesses a player may move from a system: every one there, if they control it. */
function movable(state: GameState, faction: FactionId, s: SystemId): FigureId[] {
  const there = witnessesAt(state, faction, s)
  return there.length > 0 && rules(state, faction, s) ? there : []
}

// --- With ships ----------------------------------------------------------------------------------

/**
 * The Witnesses that may go with a move from `from`. On a further leg of a run, those still with
 * it (`withWitnesses`). Otherwise the move begins there, and it is every one they control.
 */
function goingWith(state: GameState, moving: Action, from: SystemId): FigureId[] {
  const faction = moving['faction'] as FactionId
  const run = moving['withWitnesses'] as readonly FigureId[] | undefined
  if (run === undefined) return movable(state, faction, from)
  return witnessesAt(state, faction, from).filter((id) => run.includes(id))
}

/**
 * A player's answer: how many of their Witnesses go with the move they were about to make.
 * `count` is the ships that move, for the table to draw.
 */
const Along = (faction: FactionId, to: SystemId, carry: number, of: number, count: number, moving: Action): Action => ({
  type: 'campaign/witness-along',
  faction,
  to,
  carry,
  count,
  move: unlabelled(moving),
  label: carry === 0 ? `Leave ${of === 1 ? 'your Witness' : 'your Witnesses'}` : `Bring ${witnesses(carry)}`,
})

/**
 * The question to put before a move of ships, or undefined when there is none to ask: no Witness
 * of the mover's may go, or the question is answered already.
 */
export function witnessAsk(state: GameState, moving: Action): Continue | undefined {
  if (!movesShips(moving) || moving['witnesses'] !== undefined) return undefined
  const faction = moving['faction'] as FactionId
  const from = originOf(state, moving)
  if (from === undefined || witnessesAt(state, faction, from).length === 0) return undefined
  const n = goingWith(state, moving, from).length
  const ships =
    moving.type === 'action/lore-sprint' ? (moving['ships'] as readonly FigureId[]).length : shipsGoing(state, moving)
  if (n === 0 || ships === 0) return undefined
  const to = moving['to'] as SystemId
  const answers = Array.from({ length: n + 1 }, (_, i) => Along(faction, to, n - i, n, ships, moving))
  const fleet = ships === 1 ? 'the ship' : `the ${ships} ships`
  return C.ask(
    faction,
    answers,
    n === 1 ? `Your Witness: does it go to ${to} with ${fleet}?` : `Your Witnesses: how many go to ${to} with ${fleet}?`,
  )
}

/** The answer, given: the move goes ahead, naming the Witnesses that go with it. */
function performAlong(state: GameState, action: Action): RuleResult {
  const moving = action['move'] as Action
  const from = originOf(state, moving)
  const carry = action['carry'] as number
  const pool = from === undefined ? [] : goingWith(state, moving, from)
  if (carry > pool.length) throw new Error(`${action['faction'] as string} has no ${carry} Witnesses there to bring`)
  return { state, continue: C.then({ ...moving, witnesses: pool.slice(0, carry) }) }
}

/** `result` with each Catapult leg it offers, or goes on to, naming the Witnesses with the run. */
function withTheRun(result: RuleResult, run: readonly FigureId[]): RuleResult {
  const mark = (a: Action): Action => (isLeg(a) ? { ...a, withWitnesses: run } : a)
  const c = result.continue
  if (c.kind === 'ask') return { ...result, continue: { ...c, actions: c.actions.map(mark) } }
  if (c.kind === 'then') return { ...result, continue: { ...c, action: mark(c.action) } }
  return result
}

/**
 * The base rules move the ships, and the Witnesses that go are set down beside them. A run names
 * them to its next leg, or names none, so that it picks none up. Undefined for a mover with no
 * Witness on the map, whose moves are the base rules' as they are.
 */
export function performWithWitnesses(state: GameState, moving: Action): RuleResult | undefined {
  const faction = moving['faction'] as FactionId
  if (!movesShips(moving) || witnessSystems(state, faction).length === 0) return undefined
  const base = StandardActionsModule.perform(state, moving)
  if (base.continue.kind === 'unhandled') throw new Error(`the base rules did not move: ${moving.type}`)
  // No ship moved, so the offer was a stale one: the Witnesses stay with them.
  if (base.state.figures === state.figures) return base
  const going = (moving['witnesses'] as readonly FigureId[] | undefined) ?? []
  if (going.length === 0) return withTheRun(base, [])
  const to = moving['to'] as SystemId
  let figures = base.state.figures
  for (const id of going) figures = move(figures, id, Location.system(to))
  const next = said(
    { ...base.state, figures },
    `${faction}'s ${going.length === 1 ? 'Witness' : `${going.length} Witnesses`} went with them to ${to}`,
  )
  return withTheRun({ state: next, continue: base.continue }, going)
}

/**
 * A run's "where next?", answered: the "how many?" the base rules ask next, `ran`, or the leg they
 * go on to, names the run's Witnesses as the answer did. Undefined for a run that names none.
 */
export function runOnWithWitnesses(state: GameState, action: Action, ran: RuleResult | undefined): RuleResult | undefined {
  const run = action['withWitnesses'] as readonly FigureId[] | undefined
  if (run === undefined) return undefined
  return withTheRun(ran ?? StandardActionsModule.perform(state, action), run)
}

// --- Alone ---------------------------------------------------------------------------------------

const WitnessMove = (faction: FactionId, from: SystemId, to: SystemId, count: number, then: Action, label: string): Action => ({
  type: 'campaign/witness-move',
  faction,
  from,
  to,
  count,
  then,
  label,
})

const hasShips = (state: GameState, faction: FactionId, s: SystemId): boolean =>
  contentsOf(state.figures, Location.system(s)).some((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })

/** Whether a player may move Witnesses from a system where they have no ship to move with them. */
export function witnessesAlone(state: GameState, faction: FactionId, s: SystemId): boolean {
  return movable(state, faction, s).length > 0 && !hasShips(state, faction, s)
}

/**
 * For the `moveExtras` hook: a move of Witnesses alone, from a system where their player has no
 * ships. Where they have some, the same move is offered in that fleet's "how many?" question
 * (`withWitnessesOnly`), so the map has one move for each system and destination.
 */
export function witnessMoves(state: GameState, faction: FactionId, then: Action): Action[] {
  return witnessSystems(state, faction)
    .filter((from) => witnessesAlone(state, faction, from))
    .flatMap((from) =>
      moveDestinations(state, faction, from).map((to) => ({
        type: 'campaign/witness-pick',
        faction,
        from,
        to,
        then,
        label: `Move ${witnesses(witnessesAt(state, faction, from).length)} ${from} → ${to}`,
      })),
    )
}

/** Where and to are chosen: how many go, and a way back. */
export function offerWitnessesAlone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const n = movable(state, faction, from).length
  if (n === 0) return { state, continue: C.then(then) }
  const options = Array.from({ length: n }, (_, i) =>
    WitnessMove(faction, from, to, n - i, then, `Move ${witnesses(n - i)} to ${to}`),
  )
  const cancel = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  return { state, continue: C.ask(faction, [...options, cancel], `Your Witnesses to ${to}: how many?`) }
}

/**
 * A fleet's "how many?" question, where its player may instead move the Witnesses beside it and
 * leave the ships. Only a Move's opening question: with no ship among them, they do not Catapult.
 */
export function withWitnessesOnly(state: GameState, action: Action, base: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const c = base.continue
  if (c.kind !== 'ask') return base
  let { actions } = c
  for (let n = movable(state, faction, from).length; n >= 1; n--) {
    const label = `Only ${witnesses(n)}`
    actions = beforeTheWayOut(actions, WitnessMove(faction, from, action['to'] as SystemId, n, action['then'] as Action, label))
  }
  return { state: base.state, continue: { ...c, actions } }
}

/** The Witnesses move one system by themselves. */
function performAlone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const count = action['count'] as number
  const pool = movable(state, faction, from)
  if (!(count >= 1 && count <= pool.length)) throw new Error(`${faction} controls no ${count} Witnesses in ${from} to move`)
  if (!moveDestinations(state, faction, from).includes(to)) throw new Error(`${to} is not next to ${from}`)
  let { figures } = state
  for (const id of pool.slice(0, count)) figures = move(figures, id, Location.system(to))
  const next = said({ ...state, figures }, `${faction} moved ${count === 1 ? 'a Witness' : `${count} Witnesses`} ${from} → ${to}`)
  return { state: next, continue: C.then(action['then'] as Action) }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/witness-along') return performAlong(state, action)
  if (action.type === 'campaign/witness-move') return performAlone(state, action)
  return undefined
}
