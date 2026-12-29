/**
 * Moving a Flagship (campaign rulebook p22 and p25; docs/25 section 6.3). PR G3 of docs/25.
 *
 * A Flagship "is a fresh Loyal ship", so it moves as a ship does: one system on a Move, and on
 * along the gates when it leaves a system with a starport its player may use. Their own starports
 * are on its board and launch nothing (p22), so that is a Free starport in a system they control
 * (p15), or a starport a lore card let them build on the map again.
 *
 * The base rules move a number of ships and never name one, and the piece is not a `Ship`, so no
 * fleet of theirs holds it. This file adds it to a move, and hands every ship to the base rules
 * untouched:
 *
 *   - **With a fleet.** When ships are about to leave the system the Flagship stands in, their
 *     player is asked whether it goes too. The base move is made, and the Flagship is set down
 *     beside the ships. A catapult run asks again at each further leg, of a Flagship still with
 *     the run: a run drops pieces at a gate and picks none up.
 *   - **Alone.** Where its player has ships beside it, their fleet's "how many?" question also
 *     offers "Only your Flagship". Where they have none, the Move itself offers it
 *     (`moveExtras`). Its run goes on by the base rules' catapult legs, as a group of one.
 *   - **By the Slipstream Drive** (p25): once a turn, in the Prelude, a Catapult move of the
 *     Flagship alone or of other ships from its system. A Catapult move launches with no
 *     starport, as the Seeker Golem's does (`caretaker.ts`), and its first leg is a catapult leg.
 *     The holder of Judge's Chosen may use the Judge's Drive so, and the Judge's ships are among
 *     the other ships of either (`chosen.ts`).
 *
 * What the Flagship's own move shares with a ship's, read from the base rules' functions: the
 * starport that launches a run and the gate that ends one, Gate Ports' toll on a move into a
 * rival's gate, and the further move of Sprinter Drives, which names it among the ships (p25).
 * And where a move's first leg may go: the systems next to it, and for the Hegemon the other
 * planets with Banners (`moveDestinations`, `hegemon.ts`).
 *
 * A regent's Flagship is a Loyal ship they bring along, so the Imperial Movement law counts it
 * (`movement.ts`): one Imperial ship may go with a Flagship that moves alone.
 *
 * This file imports none of `movement.ts`, `laws.ts` or `module.ts`: they import it.
 */

import {
  BACK,
  Continue as C,
  Location,
  StandardActionsModule,
  canCatapult,
  cancelOr,
  contentsOf,
  endsCatapult,
  gatePortsCapture,
  move,
  moveDestinations,
  offerMoveMore,
  offerSprint,
  parseFigureId,
  system as systemInfo,
  thenSprint,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { judgesPieces, mixes, namePieces } from './chosen.js'
import { flagshipOf, flagshipSystem, hasUpgrade } from './flagship.js'
import { judgeFor } from './state.js'

/** The Flagship alone, one system: the opening leg of a move of its own. */
export const FLAGSHIP_MOVE = 'campaign/flagship-move'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const ships = (n: number): string => `${n} ship${n === 1 ? '' : 's'}`

/** The journal drops an action's own label, so a move carried inside an answer goes without it. */
export function unlabelled(action: Action): Action {
  const { label: _label, ...rest } = action
  return rest as Action
}

const isFleetMove = (action: Action): boolean =>
  action.type === 'action/move-ships' || action.type === 'action/move-more-go'

/** The system a piece stands in, or undefined when it is off the map. */
export function standsIn(state: GameState, id: FigureId | undefined): SystemId | undefined {
  const at = id === undefined ? undefined : state.figures.at.get(id)
  return at?.startsWith('system:') === true ? at.slice('system:'.length) : undefined
}

/** A player's own ships in a system, fresh ones first: the order the base rules move a fleet in. */
function shipsAt(state: GameState, faction: FactionId, s: SystemId): FigureId[] {
  const mine = contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })
  return [...mine.filter((id) => !state.damaged.includes(id)), ...mine.filter((id) => state.damaged.includes(id))]
}

/** A catapult leg whose group is the mover's Flagship and nothing else. */
function isAloneLeg(moving: Action): boolean {
  if (moving.type !== 'action/move-more-go') return false
  const group = moving['group'] as readonly FigureId[]
  if (group.length !== 1) return false
  const f = parseFigureId(group[0]!)
  return f.piece === 'Flagship' && f.color === moving['faction']
}

/** The mover's ships that a fleet's move will take. */
function fleetGoing(state: GameState, moving: Action): readonly FigureId[] {
  const asked = moving['count'] as number
  if (moving.type === 'action/move-ships') {
    return shipsAt(state, moving['faction'] as FactionId, moving['from'] as SystemId).slice(0, asked)
  }
  const group = moving['group'] as readonly FigureId[]
  const home = state.figures.at.get(group[0]!)
  return group.filter((id) => state.figures.at.get(id) === home).slice(0, asked)
}

/** How many of them there are. */
export const shipsGoing = (state: GameState, moving: Action): number => fleetGoing(state, moving).length

/** `actions` with `added` set before the way out of the question, or last where it has none. */
export function beforeTheWayOut(actions: readonly Action[], added: Action): Action[] {
  const out = actions.findIndex((a) => a.type === 'action/skip' || a.type === BACK)
  const at = out === -1 ? actions.length : out
  return [...actions.slice(0, at), added, ...actions.slice(at)]
}

// --- With a fleet --------------------------------------------------------------------------------

/**
 * A player's answer: their Flagship goes with the move they were about to make, or stays. `count`
 * is the ships that move, for the table to draw.
 */
const Along = (faction: FactionId, to: SystemId, bring: boolean, count: number, moving: Action): Action => ({
  type: 'campaign/flagship-along',
  faction,
  to,
  bring,
  count,
  move: unlabelled(moving),
  label: bring ? 'Bring your Flagship' : 'Leave your Flagship',
})

/**
 * The question to put before a fleet's move, or undefined when there is none to ask: the mover
 * has no Flagship where the ships are leaving from, the question is answered already, or the
 * move is a further leg of a run their Flagship is not with.
 */
export function alongAsk(state: GameState, moving: Action): Continue | undefined {
  if (!isFleetMove(moving) || moving['flagship'] !== undefined || isAloneLeg(moving)) return undefined
  const faction = moving['faction'] as FactionId
  const flagship = flagshipOf(state, faction)
  if (flagship === undefined) return undefined
  const here = standsIn(state, flagship)
  if (moving.type === 'action/move-ships') {
    if (moving['from'] !== here) return undefined
  } else {
    // A further leg takes only what came with the run.
    if (moving['withFlagship'] !== true) return undefined
    if (standsIn(state, (moving['group'] as readonly FigureId[])[0]) !== here) return undefined
  }
  const n = shipsGoing(state, moving)
  if (n === 0) return undefined
  const to = moving['to'] as SystemId
  return C.ask(
    faction,
    [Along(faction, to, true, n, moving), Along(faction, to, false, n, moving)],
    `Your Flagship — does it go to ${to} with ${n === 1 ? 'the ship' : `the ${n} ships`}?`,
  )
}

/** The answer, given: the move goes ahead, saying whether the Flagship is with it. */
export function performAlong(state: GameState, action: Action): RuleResult {
  return { state, continue: C.then({ ...(action['move'] as Action), flagship: action['bring'] === true }) }
}

/** `c` with each catapult leg it offers, or goes on to, saying the Flagship is with the run. */
function withTheRun(c: Continue): Continue {
  const mark = (a: Action): Action => (a.type === 'action/move-more' ? { ...a, withFlagship: true } : a)
  if (c.kind === 'ask') return { ...c, actions: c.actions.map(mark) }
  if (c.kind === 'then') return { ...c, action: mark(c.action) }
  return c
}

/**
 * The base rules move the ships, and the Flagship is set down beside them. A move that does not run
 * on goes to Sprinter Drives, and the base rules ask of the ships they moved, so it is asked again
 * here of the Flagship too.
 */
function performAlongside(state: GameState, faction: FactionId, flagship: FigureId, moving: Action): RuleResult {
  const sprints =
    moving.type === 'action/move-ships' &&
    !canCatapult(state, faction, moving['from'] as SystemId, moving['to'] as SystemId)
  const group = [...fleetGoing(state, moving), flagship]
  const then = moving['then'] as Action
  // A run says what may sprint once it ends as it begins, so the Flagship is named before the base
  // rules move the ships.
  const base = StandardActionsModule.perform(state, { ...moving, then: sprints ? then : thenSprint(state, faction, group, then) })
  if (base.continue.kind === 'unhandled') throw new Error(`the base rules did not move: ${moving.type}`)
  // No ship moved, so the offer was a stale one: the Flagship stays with them.
  if (base.state.figures === state.figures) return base
  const to = moving['to'] as SystemId
  const next = said(
    { ...base.state, figures: move(base.state.figures, flagship, Location.system(to)) },
    `${faction}'s Flagship went with them to ${to}`,
  )
  if (sprints) {
    return { state: next, continue: offerSprint(next, faction, to, group, then) }
  }
  return { state: next, continue: withTheRun(base.continue) }
}

// --- Alone ---------------------------------------------------------------------------------------

const FlagshipMove = (faction: FactionId, from: SystemId, to: SystemId, then: Action): Action => ({
  type: FLAGSHIP_MOVE,
  faction,
  from,
  to,
  then,
})

/**
 * For the `moveExtras` hook: the Flagship's move alone from a system where its player has no
 * ships. Where they have some, the same move is offered in that fleet's "how many?" question
 * (`withFlagshipOnly`), so the map has one move for each system and destination.
 */
export function flagshipMoves(state: GameState, faction: FactionId, then: Action): Action[] {
  const from = flagshipSystem(state, faction)
  if (from === undefined || shipsAt(state, faction, from).length > 0) return []
  return moveDestinations(state, faction, from).map((to) => ({
    type: 'campaign/flagship-pick',
    faction,
    from,
    to,
    then,
    label: `Move your Flagship ${from} → ${to}` + (canCatapult(state, faction, from, to) ? ' — and further' : ''),
  }))
}

/** Where and to are chosen: the move itself, and a way back. */
export function offerFlagshipAlone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  if (flagshipSystem(state, faction) !== from) return { state, continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      faction,
      [
        { ...FlagshipMove(faction, from, to, then), label: `Move your Flagship to ${to}` },
        cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' }),
      ],
      `Your Flagship to ${to}?`,
    ),
  }
}

/**
 * A fleet's "how many?" question, where the Flagship may go by itself and leave the ships: the
 * opening leg from its system, and each further leg of a run it is with. On a run of one ship
 * the base rules ask nothing, since that ship is all there is to send, and with a Flagship
 * beside it there is a choice, so the question is put together here.
 */
export function withFlagshipOnly(state: GameState, action: Action, base: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  const flagship = flagshipOf(state, faction)
  if (flagship === undefined) return base
  const here = standsIn(state, flagship)
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const c = base.continue

  if (action.type === 'action/move-pick') {
    if (c.kind !== 'ask' || action['from'] !== here) return base
    const only: Action = { ...FlagshipMove(faction, here as SystemId, to, then), label: 'Only your Flagship' }
    return { state: base.state, continue: { ...c, actions: beforeTheWayOut(c.actions, only) } }
  }

  if (action.type !== 'action/move-more' || action['withFlagship'] !== true) return base
  if (standsIn(state, (action['group'] as readonly FigureId[])[0]) !== here) return base
  const escort = action['escort']
  const leg = (a: Action): Action => (a.type === 'action/move-more-go' ? { ...a, withFlagship: true } : a)
  const only: Action = {
    type: 'action/move-more-go',
    faction,
    to,
    group: [flagship],
    count: 1,
    then,
    // A regent's run names the Imperial ships still with it to each leg (`movement.ts`).
    ...(escort === undefined ? {} : { escort }),
    label: 'Only your Flagship',
  }
  if (c.kind === 'ask') {
    return { state: base.state, continue: { ...c, actions: beforeTheWayOut(c.actions.map(leg), only) } }
  }
  if (c.kind === 'then' && c.action.type === 'action/move-more-go') {
    const one: Action = { ...leg(c.action), faction, label: `Continue 1 ship to ${to}` }
    const stop: Action = { type: 'action/skip', faction, then, label: 'Stop here' }
    return { state: base.state, continue: C.ask(faction, [one, only, stop], `Continue to ${to} — how many?`) }
  }
  return base
}

/** The Flagship moves one system by itself, and runs on if a starport there launches it. */
function performAlone(state: GameState, faction: FactionId, flagship: FigureId, moving: Action): RuleResult {
  const from = moving['from'] as SystemId
  const to = moving['to'] as SystemId
  const then = moving['then'] as Action
  if (standsIn(state, flagship) !== from) throw new Error(`${faction}'s Flagship is not in ${from}`)
  if (!moveDestinations(state, faction, from).includes(to)) throw new Error(`${to} is not next to ${from}`)
  // Read before the piece lands, as the base rules read a fleet's.
  const onward = canCatapult(state, faction, from, to)
  const tolled = gatePortsCapture(state, faction, to)
  const next = said(
    { ...tolled, figures: move(tolled.figures, flagship, Location.system(to)) },
    `${faction} moved their Flagship ${from} → ${to}`,
  )
  return {
    state: next,
    continue: onward
      ? offerMoveMore(next, faction, to, [flagship], thenSprint(next, faction, [flagship], then))
      : offerSprint(next, faction, to, [flagship], then),
  }
}

/** A further leg of a run of the Flagship alone: the base rules' catapult leg, for a group of one. */
function performAloneLeg(state: GameState, faction: FactionId, moving: Action): RuleResult {
  const flagship = (moving['group'] as readonly FigureId[])[0]!
  const to = moving['to'] as SystemId
  const then = moving['then'] as Action
  if (standsIn(state, flagship) === undefined) return { state, continue: C.then(then) }
  const onward = systemInfo(to).isGate && !endsCatapult(state, faction, to)
  const tolled = gatePortsCapture(state, faction, to)
  const next = said(
    { ...tolled, figures: move(tolled.figures, flagship, Location.system(to)) },
    `${faction} continued their Flagship to ${to}`,
  )
  // The Slipstream Drive's run, or a Seeker Golem's, begins with this leg.
  const after = thenSprint(next, faction, [flagship], then)
  return { state: next, continue: onward ? offerMoveMore(next, faction, to, [flagship], after) : C.then(after) }
}

// --- Performing ----------------------------------------------------------------------------------

/**
 * A move that takes a Flagship: alone, on a leg of its own run, or beside the ships the base
 * rules move. Undefined for any other move, which is the base rules' as it is.
 */
export function performFlagshipMove(state: GameState, moving: Action): RuleResult | undefined {
  const faction = moving['faction'] as FactionId
  const flagship = flagshipOf(state, faction)
  if (flagship === undefined) return undefined
  if (moving.type === FLAGSHIP_MOVE) return performAlone(state, faction, flagship, moving)
  if (isAloneLeg(moving)) return performAloneLeg(state, faction, moving)
  if (isFleetMove(moving) && moving['flagship'] === true) return performAlongside(state, faction, flagship, moving)
  return undefined
}

// --- The Slipstream Drive ------------------------------------------------------------------------

/** The mark a Slipstream move leaves in `usedThisTurn`, which the turn's end clears. */
const slipped = (faction: FactionId): string => `slipstream:${faction}`

/** Whether a player may use their Slipstream Drive now: it is built, fresh or damaged, and unused this turn. */
export function slipstreamReady(state: GameState, faction: FactionId): boolean {
  return (
    flagshipSystem(state, faction) !== undefined &&
    hasUpgrade(state, faction, 'slipstream') &&
    !state.usedThisTurn.includes(slipped(faction))
  )
}

/**
 * For the `preludeExtras` hook: the Slipstream Drive's move, beside the Prelude's own. The Judge's
 * is another, for the holder of Judge's Chosen, and its actions name the Judge as `owner`.
 */
export function slipstreamPreludes(state: GameState, faction: FactionId, then: Action): Action[] {
  const own = slipstreamReady(state, faction)
    ? [{ type: 'campaign/slipstream', faction, then, label: 'Slipstream Drive: a Catapult move from your Flagship' }]
    : []
  const owner = judgeFor(state, faction)
  if (owner === undefined || !slipstreamReady(state, owner)) return own
  const label = `Slipstream Drive: a Catapult move from the ${owner} Flagship`
  return [...own, { type: 'campaign/slipstream', faction, owner, then, label }]
}

/**
 * The Drive an action uses: whose it is, where its Flagship stands, and what names it to the next.
 */
function driveOf(state: GameState, action: Action) {
  const faction = action['faction'] as FactionId
  const judge = action['owner'] as FactionId | undefined
  const owner = judge ?? faction
  if ((judge !== undefined && judge !== judgeFor(state, faction)) || !slipstreamReady(state, owner)) {
    throw new Error(`${faction} has no Slipstream Drive to use now`)
  }
  return {
    faction,
    owner,
    from: flagshipSystem(state, owner)!,
    named: judge === undefined ? {} : { owner: judge },
    flagship: judge === undefined ? 'your Flagship' : `the ${judge} Flagship`,
  }
}

/**
 * The Judge's ships that may go from a Drive's system, as "other ships" than the Flagship it is on.
 */
const judgesOthers = (state: GameState, faction: FactionId, owner: FactionId, from: SystemId): FigureId[] =>
  judgesPieces(state, faction, from).filter((id) => id !== flagshipOf(state, owner))

/** Where to: a system next to the Flagship's. Nothing is spent until the move is made. */
function offerSlipstream(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const { faction, from, named, flagship } = driveOf(state, action)
  const options: Action[] = moveDestinations(state, faction, from).map((to) => ({
    type: 'campaign/slipstream-pick',
    faction,
    ...named,
    from,
    to,
    then,
    label: `Catapult from ${from} → ${to}`,
  }))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })],
      `Slipstream Drive — a Catapult move from ${flagship}`,
    ),
  }
}

/**
 * Who goes: "either your Flagship alone or other ships from your Flagship" (p25). The other ships
 * of the holder of Judge's Chosen are their own and the Judge's: some of theirs, with which the
 * Judge's may go as with any fleet, or some of the Judge's alone, or a Flagship of theirs that is
 * at the Judge's.
 */
function offerSlipstreamWho(state: GameState, action: Action): RuleResult {
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const { faction, owner, from, named, flagship } = driveOf(state, action)
  const go = (who: Readonly<Record<string, unknown>>, label: string): Action => ({
    type: 'campaign/slipstream-go',
    faction,
    ...named,
    to,
    ...who,
    then,
    label: `Catapult ${label} to ${to}`,
  })
  const options: Action[] = []
  for (let n = shipsAt(state, faction, from).length; n >= 1; n--) options.push(go({ count: n }, ships(n)))
  const theirs = judgesOthers(state, faction, owner, from)
  for (const pieces of mixes(state, theirs)) options.push(go({ pieces }, namePieces(state, pieces, theirs)))
  if (owner !== faction && flagshipSystem(state, faction) === from) {
    options.push(go({ pieces: [flagshipOf(state, faction)!] }, 'your Flagship'))
  }
  options.push(go({ flagship: true }, `${flagship} alone`))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })],
      `Slipstream Drive to ${to} — ${flagship} alone, or other ships from it`,
    ),
  }
}

/**
 * The move is made: the Drive is used for the turn, and the pieces leave by the base rules'
 * catapult leg. Ships that go are a fleet like any other, so a regent's are asked which Imperial
 * ships come along (docs/25 ruling 9), and the Flagship stays where it is. The Flagship "alone"
 * is alone: its run names no Imperial ship, so none may join it (`movement.ts`), and none of the
 * Judge's (`chosen-move.ts`).
 */
function performSlipstream(state: GameState, action: Action): RuleResult {
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const { faction, owner, from } = driveOf(state, action)
  if (!moveDestinations(state, faction, from).includes(to)) throw new Error(`${to} is not next to ${from}`)
  const alone = action['flagship'] === true
  const theirs = judgesOthers(state, faction, owner, from)
  const mine = flagshipSystem(state, faction) === from ? flagshipOf(state, faction) : undefined
  const pieces = action['pieces'] as readonly FigureId[] | undefined
  if (pieces !== undefined && !pieces.every((id) => theirs.includes(id) || (owner !== faction && id === mine))) {
    throw new Error(`${faction} may not catapult ${pieces.join(', ')} from ${from}`)
  }
  const group = alone ? [flagshipOf(state, owner)!] : (pieces ?? shipsAt(state, faction, from))
  const count = alone ? 1 : (pieces?.length ?? (action['count'] as number))
  if (!(count >= 1 && count <= group.length)) throw new Error(`${faction} has no ${ships(count)} in ${from} to catapult`)
  const launched = alone ? (owner === faction ? 'their Flagship' : 'it') : 'a catapult'
  const next = said(
    { ...state, usedThisTurn: [...state.usedThisTurn, slipped(owner)] },
    owner === faction
      ? `${faction}'s Slipstream Drive launched ${launched} from ${from}`
      : `${faction} used the ${owner} Flagship's Slipstream Drive to launch ${launched} from ${from}`,
  )
  // What else may go: nothing with the Drive's own Flagship or the Judge's ships by themselves, and
  // with the mover's own whatever the Drive launches beside them.
  const byThemselves = alone || (pieces !== undefined && pieces[0] !== mine)
  const leg: Action = {
    type: 'action/move-more-go',
    faction,
    to,
    group,
    count,
    then,
    ...(byThemselves ? { escort: [] } : {}),
    ...(judgeFor(state, faction) === undefined ? {} : { withJudges: byThemselves ? [] : theirs }),
    ...(owner !== faction && mine !== undefined && pieces === undefined && !alone ? { withFlagship: true } : {}),
    // What the Gate Wraith launches by, where they break the gate (`gate-wraith.ts`).
    ...(action['launch'] === undefined ? {} : { launch: action['launch'] }),
  }
  return { state: next, continue: C.then(leg) }
}

/** The Slipstream Drive's own actions, and the Flagship's pick and answer. Undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/flagship-along') return performAlong(state, action)
  if (action.type === 'campaign/slipstream') return offerSlipstream(state, action)
  if (action.type === 'campaign/slipstream-pick') return offerSlipstreamWho(state, action)
  if (action.type === 'campaign/slipstream-go') return performSlipstream(state, action)
  return undefined
}
