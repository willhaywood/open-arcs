/**
 * Moving the Judge's ships, for the Rival who holds Judge's Chosen (`chosen.ts`; docs/30 section
 * 6.8).
 *
 * The base rules move the mover's own ships and name no other, so this file adds the Judge's to a
 * move, as `witness-move.ts` does the Pacifist's Witnesses:
 *
 *   - **With the holder's own.** When their ships or their Flagship are about to leave a system the
 *     Judge's stand in, they are asked which of those go too. The base move is made, and the pieces
 *     are set down beside it. A Catapult run asks again at each further leg, of those still with
 *     it: a run drops pieces at a gate and picks none up.
 *   - **Alone.** Where the holder has something of their own to move, that piece's question also
 *     offers "Only red ships". Where they have nothing, the Move itself offers it (`moveExtras`).
 *
 * A move is the holder's whoever's ships are in it: it launches from a starport they may use, and
 * their Rivals' control of a gate ends it, the Judge's too. Gate Ports captures an agent of the
 * piece's owner, so the Judge's as their ships go in, and it may be the holder's own card that does
 * (FAQ).
 *
 * This file imports none of `movement.ts`, `laws.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  StandardActionsModule,
  UNHANDLED,
  canCatapult,
  cancelOr,
  contentsOf,
  endsCatapult,
  gatePortsCapture,
  move,
  moveDestinations,
  offerMoveMore,
  parseFigureId,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { judgesPieces, mixes, namePieces } from './chosen.js'
import { FLAGSHIP_MOVE, beforeTheWayOut, shipsGoing, standsIn, unlabelled } from './flagship-move.js'
import { judgeFor } from './state.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const isLeg = (action: Action): boolean => action.type === 'action/move-more' || action.type === 'action/move-more-go'

/**
 * A move of the holder's own ships or Flagship. Sprinter Drives moves Loyal ships and no others.
 */
const isMove = (action: Action): boolean =>
  action.type === 'action/move-ships' || action.type === 'action/move-more-go' || action.type === FLAGSHIP_MOVE

/** Where a move leaves from. A leg names its ships, which stand where the last left them. */
const originOf = (state: GameState, moving: Action): SystemId | undefined =>
  moving.type === 'action/move-more-go'
    ? standsIn(state, (moving['group'] as readonly FigureId[])[0])
    : (moving['from'] as SystemId)

/** Whether a leg's group is the Judge's ships and nothing of the mover's. */
function isJudgesRun(state: GameState, action: Action): boolean {
  const judge = judgeFor(state, action['faction'] as FactionId)
  const group = action['group'] as readonly FigureId[] | undefined
  return judge !== undefined && group !== undefined && group.length > 0 && parseFigureId(group[0]!).color === judge
}

/** Set `pieces`, the Judge's, down in `to`. */
function land(state: GameState, pieces: readonly FigureId[], to: SystemId): GameState {
  let { figures } = state
  for (const id of pieces) figures = move(figures, id, Location.system(to))
  return { ...state, figures }
}

// --- With the holder's own -----------------------------------------------------------------------

/**
 * The Judge's ships that may go with a move from `from`. On a further leg of a run, those still
 * with it (`withJudges`). Otherwise the move begins there, and it is every one there.
 */
function goingWith(state: GameState, moving: Action, from: SystemId): FigureId[] {
  const there = judgesPieces(state, moving['faction'] as FactionId, from)
  const run = moving['withJudges'] as readonly FigureId[] | undefined
  return run === undefined ? there : there.filter((id) => run.includes(id))
}

/**
 * The question to put before a move, or undefined when there is none to ask: the mover does not
 * hold Judge's Chosen, none of the Judge's ships may go, or the question is answered already.
 */
export function judgesAsk(state: GameState, moving: Action): Continue | undefined {
  if (!isMove(moving) || moving['judges'] !== undefined) return undefined
  const faction = moving['faction'] as FactionId
  const judge = judgeFor(state, faction)
  const from = judge === undefined ? undefined : originOf(state, moving)
  if (from === undefined) return undefined
  const count = moving.type === FLAGSHIP_MOVE ? 1 : shipsGoing(state, moving)
  const pool = goingWith(state, moving, from)
  if (count === 0 || pool.length === 0) return undefined
  const to = moving['to'] as SystemId
  const answer = (pieces: readonly FigureId[]): Action => ({
    type: 'campaign/judge-along',
    faction,
    to,
    pieces,
    count,
    move: unlabelled(moving),
    label: pieces.length === 0 ? `Leave the ${judge} ships` : `Bring ${namePieces(state, pieces, pool)}`,
  })
  return C.ask(
    faction,
    [...mixes(state, pool), []].map(answer),
    `Judge's Chosen: which of ${judge}'s ships go to ${to} too?`,
  )
}

/** The answer, given: the move goes ahead, naming the Judge's ships that go with it. */
function performAlong(state: GameState, action: Action): RuleResult {
  const moving = action['move'] as Action
  const from = originOf(state, moving)
  const pool = from === undefined ? [] : goingWith(state, moving, from)
  const pieces = action['pieces'] as readonly FigureId[]
  if (!pieces.every((id) => pool.includes(id))) {
    throw new Error(`${action['faction'] as string} may not bring ${pieces.join(', ')}`)
  }
  return { state, continue: C.then({ ...moving, judges: pieces }) }
}

/**
 * `result` with each Catapult leg it offers, or goes on to, naming the Judge's ships with the run.
 */
function withTheRun(result: RuleResult, run: readonly FigureId[]): RuleResult {
  const mark = (a: Action): Action => (isLeg(a) ? { ...a, withJudges: run } : a)
  const c = result.continue
  if (c.kind === 'ask') return { ...result, continue: { ...c, actions: c.actions.map(mark) } }
  if (c.kind === 'then') return { ...result, continue: { ...c, action: mark(c.action) } }
  return result
}

/**
 * The holder's own move, made by `own`, and the Judge's ships that go set down beside it. A run
 * names them to its next leg, or names none, so that it picks none up. Gate Ports' toll on them is
 * taken first, as it is on a fleet's (`gatePortsCapture`).
 */
export function performWithJudges(state: GameState, moving: Action, own: (state: GameState) => RuleResult): RuleResult {
  const judge = judgeFor(state, moving['faction'] as FactionId)
  if (judge === undefined || !isMove(moving)) return own(state)
  const going = (moving['judges'] as readonly FigureId[] | undefined) ?? []
  if (going.length === 0) return withTheRun(own(state), [])
  const to = moving['to'] as SystemId
  const tolled = gatePortsCapture(state, judge, to)
  const base = own(tolled)
  // No ship moved, so the offer was a stale one: the Judge's stay with them.
  if (base.state.figures === tolled.figures) return own(state)
  const next = said(land(base.state, going, to), `${namePieces(state, going)} went with them to ${to}`)
  return withTheRun({ state: next, continue: base.continue }, going)
}

/**
 * A run's "where next?", answered: the "how many?" that follows, `ran`, or the leg it goes on to,
 * names the Judge's ships with the run, and they may go on alone from here. Undefined for a run
 * that names none, whose answer stands.
 */
export function runOnWithJudges(state: GameState, action: Action, ran: RuleResult): RuleResult {
  const run = action['withJudges'] as readonly FigureId[] | undefined
  if (run === undefined) return ran
  const base = withTheRun(ran.continue === UNHANDLED ? StandardActionsModule.perform(state, action) : ran, run)
  const faction = action['faction'] as FactionId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const from = standsIn(state, (action['group'] as readonly FigureId[])[0])
  const pool = from === undefined ? [] : goingWith(state, action, from)
  if (pool.length === 0) return base
  const only: Action = { type: 'action/move-more', faction, to, group: pool, then, label: onlyTheirs(pool) }
  const c = base.continue
  if (c.kind === 'ask') return { ...base, continue: { ...c, actions: beforeTheWayOut(c.actions, only) } }
  // One ship is all the base rules have to send, so they ask nothing. Beside the Judge's it is a
  // choice.
  if (c.kind === 'then' && c.action.type === 'action/move-more-go') {
    const one: Action = { ...c.action, faction, label: `Continue 1 ship to ${to}` }
    const stop: Action = { type: 'action/skip', faction, then, label: 'Stop here' }
    return { ...base, continue: C.ask(faction, [one, only, stop], `Continue to ${to} — how many?`) }
  }
  return base
}

// --- Alone ---------------------------------------------------------------------------------------

/** "Only red ships", or "Only the red Flagship". */
function onlyTheirs(pool: readonly FigureId[]): string {
  const { color, piece } = parseFigureId(pool[0]!)
  return piece === 'Flagship' ? `Only the ${color} Flagship` : `Only ${color} ships`
}

/**
 * For the `moveExtras` hook: the holder's moves of the Judge's ships alone, from each system with
 * some where `offered`, the moves the holder has already, has none and they have no ships. In a
 * system with one, it is offered in that move's own question (`withJudgesOnly`), so the map has one
 * move for each system and destination.
 */
export function judgesMoves(state: GameState, faction: FactionId, then: Action, offered: readonly Action[]): Action[] {
  if (judgeFor(state, faction) === undefined) return []
  const taken = new Set(offered.map((a) => a['from'] as SystemId))
  const hasShips = (s: SystemId): boolean =>
    contentsOf(state.figures, Location.system(s)).some((id) => {
      const f = parseFigureId(id)
      return f.color === faction && f.piece === 'Ship'
    })
  return state.board.systems.flatMap((from) => {
    const pool = judgesPieces(state, faction, from)
    if (pool.length === 0 || taken.has(from) || hasShips(from)) return []
    return moveDestinations(state, faction, from).map((to) => ({
      type: 'campaign/judge-pick',
      faction,
      from,
      to,
      then,
      label: `Move ${namePieces(state, pool)} ${from} → ${to}` + (canCatapult(state, faction, from, to) ? ' — and further' : ''),
    }))
  })
}

/**
 * Another move's own question, where the holder may move the Judge's ships there and leave theirs.
 */
export function withJudgesOnly(state: GameState, action: Action, base: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const pool = judgesPieces(state, faction, from)
  const c = base.continue
  if (c.kind !== 'ask' || pool.length === 0) return base
  const only: Action = {
    type: 'campaign/judge-pick',
    faction,
    from,
    to: action['to'],
    then: action['then'],
    label: onlyTheirs(pool),
  }
  return { ...base, continue: { ...c, actions: beforeTheWayOut(c.actions, only) } }
}

/** Where and to are chosen: which of the Judge's ships go, and a way back. */
function offerAlone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const pool = judgesPieces(state, faction, from)
  if (pool.length === 0) return { state, continue: C.then(then) }
  const options = mixes(state, pool).map((pieces) => ({
    type: 'campaign/judge-move',
    faction,
    from,
    to,
    pieces,
    then,
    label: `Move ${namePieces(state, pieces, pool)} to ${to}`,
  }))
  const cancel = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  return { state, continue: C.ask(faction, [...options, cancel], `Judge's Chosen: which ships go to ${to}?`) }
}

/**
 * The Judge's ships move one system by themselves, and run on if a starport the holder may use
 * launches them. Whether they do is read before they land, as the base rules read a fleet's.
 */
function performAlone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const pieces = action['pieces'] as readonly FigureId[]
  const pool = judgesPieces(state, faction, from)
  if (pieces.length === 0 || !pieces.every((id) => pool.includes(id))) {
    throw new Error(`${faction} may not move ${pieces.join(', ')} from ${from}`)
  }
  if (!moveDestinations(state, faction, from).includes(to)) throw new Error(`${to} is not next to ${from}`)
  const onward = canCatapult(state, faction, from, to)
  const next = said(
    land(gatePortsCapture(state, judgeFor(state, faction)!, to), pieces, to),
    `${faction} moved ${namePieces(state, pieces)} ${from} → ${to}`,
  )
  return { state: next, continue: onward ? offerMoveMore(next, faction, to, pieces, then) : C.then(then) }
}

/**
 * A run of the Judge's ships alone goes on: which of them, the base rules' "how many?" for pieces
 * they do not move. One piece goes with no question, as one ship does. Undefined for any other run.
 */
export function offerJudgesRun(state: GameState, action: Action): RuleResult | undefined {
  if (!isJudgesRun(state, action)) return undefined
  const faction = action['faction'] as FactionId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const group = action['group'] as readonly FigureId[]
  const from = standsIn(state, group[0])
  const pool = from === undefined ? [] : judgesPieces(state, faction, from).filter((id) => group.includes(id))
  if (pool.length === 0) return { state, continue: C.then(then) }
  const legs = mixes(state, pool).map((pieces) => ({
    type: 'action/move-more-go',
    faction,
    to,
    group: pieces,
    count: pieces.length,
    then,
    label: `Continue ${namePieces(state, pieces, pool)} to ${to}`,
  }))
  if (legs.length === 1) return { state, continue: C.then(unlabelled(legs[0]!)) }
  const stop: Action = { type: 'action/skip', faction, then, label: 'Stop here' }
  return { state, continue: C.ask(faction, [...legs, stop], `Continue to ${to} — which ships?`) }
}

/**
 * A further leg of a run of the Judge's ships alone, or the first of one the Slipstream Drive
 * launches: the base rules' catapult leg, for pieces they do not move. Undefined for any other leg.
 */
export function performJudgesLeg(state: GameState, action: Action): RuleResult | undefined {
  if (action.type !== 'action/move-more-go' || !isJudgesRun(state, action)) return undefined
  const faction = action['faction'] as FactionId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const group = action['group'] as readonly FigureId[]
  const from = standsIn(state, group[0])
  const pieces = from === undefined ? [] : judgesPieces(state, faction, from).filter((id) => group.includes(id))
  if (pieces.length === 0) return { state, continue: C.then(then) }
  const onward = systemInfo(to).isGate && !endsCatapult(state, faction, to)
  const next = said(
    land(gatePortsCapture(state, judgeFor(state, faction)!, to), pieces, to),
    `${faction} continued ${namePieces(state, pieces)} to ${to}`,
  )
  return { state: next, continue: onward ? offerMoveMore(next, faction, to, pieces, then) : C.then(then) }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/judge-along') return performAlong(state, action)
  if (action.type === 'campaign/judge-pick') return offerAlone(state, action)
  if (action.type === 'campaign/judge-move') return performAlone(state, action)
  return undefined
}
