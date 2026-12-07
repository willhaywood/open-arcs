/**
 * Imperial Movement: a regent's fleet may bring Imperial ships along.
 *
 * "Regents can only move 1 Imperial ship for each Loyal ship they bring along to the same
 * system." (law 15, `assets/images/empire/aid15`)
 *
 * The base move is not copied. When a regent's ships are about to leave a system that holds
 * Imperial ships, this module asks first how many of those come too, and where some are damaged,
 * how many of them are damaged ones. Then it hands the original move to the base rules untouched
 * and sets the Imperial ships down beside the fleet. The same question is asked again at every
 * leg of a catapult run, since the fleet may pick up or drop Imperial ships at each gate.
 *
 * Imperial Officers' holder ignores the Movement Law (`admiral.ts`): any number of Imperial ships
 * come along, and Imperial ships move with no Loyal ship at all. That second move is this module's
 * own, offered beside the holder's fleets on a Move. Its opening leg is made here, catapult
 * included, and further legs go by the base rules' catapult, as a fleet's do.
 */

import {
  Continue as C,
  Location,
  StandardActionsModule,
  connectedSystems,
  contentsOf,
  move,
  offerMoveMore,
  parseFigureId,
  present,
  rules,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { escortsAny } from './admiral.js'
import { isRegent, withCampaignState } from './state.js'

/**
 * A regent's answer: `imperial` ships go with the move it was about to make, `damaged` of them
 * damaged ones.
 *
 * Which ships go is the regent's choice, as it is for its own fleet: leaving a fresh Imperial ship
 * behind keeps the Empire's control where it stands, and taking one carries that control along.
 * `damaged` is given wherever a damaged Imperial ship stands to choose from. Without it, fresh
 * ships go first, which is how every move saved before the choice existed replays.
 *
 * The move is carried without its label. The journal drops an action's own label, so a move that
 * comes back from a save has none; carrying the label here made the same question read
 * differently in a loaded game than in the game that was saved.
 */
export const Escort = (
  faction: FactionId,
  to: SystemId,
  imperial: number,
  moving: Action,
  damaged?: number,
): Action => ({
  type: 'campaign/escort',
  faction,
  to,
  imperial,
  ...(damaged === undefined ? {} : { damaged }),
  move: unlabelled(moving),
  label: imperial === 0 ? 'No Imperial ships' : `Bring ${imperialShips(imperial, damaged)}`,
})

/** "2 Imperial ships", "2 fresh Imperial ships", "2 Imperial ships (1 fresh, 1 damaged)". */
function imperialShips(n: number, damaged: number | undefined): string {
  const ships = `Imperial ship${n === 1 ? '' : 's'}`
  if (damaged === undefined) return `${n} ${ships}`
  if (damaged === 0) return `${n} fresh ${ships}`
  if (damaged === n) return `${n} damaged ${ships}`
  return `${n} ${ships} (${n - damaged} fresh, ${damaged} damaged)`
}

function unlabelled(action: Action): Action {
  const { label: _label, ...rest } = action
  return rest as Action
}

const isMove = (action: Action): boolean =>
  action.type === 'action/move-ships' || action.type === 'action/move-more-go'

/** Where the ships of this move are leaving from. */
function originOf(state: GameState, moving: Action): SystemId | undefined {
  if (moving.type === 'action/move-ships') return moving['from'] as SystemId
  // A catapult leg names its ships, not their system: they stand where the last leg left them.
  const first = (moving['group'] as readonly FigureId[])[0]
  const at = first === undefined ? undefined : state.figures.at.get(first)
  return at?.startsWith('system:') === true ? at.slice('system:'.length) : undefined
}

/** How many of the faction's own ships this move will actually carry. */
function loyalShipsMoving(state: GameState, moving: Action, from: SystemId): number {
  const asked = moving['count'] as number
  const here = contentsOf(state.figures, Location.system(from))
  const mine =
    moving.type === 'action/move-ships'
      ? here.filter((id) => {
          const f = parseFigureId(id)
          return f.color === moving['faction'] && f.piece === 'Ship'
        })
      : (moving['group'] as readonly FigureId[]).filter((id) => here.includes(id))
  return Math.min(asked, mine.length)
}

/** The Imperial ships in a system, fresh ones first — the order the base rules move a fleet in. */
function imperialShipsAt(state: GameState, s: SystemId): FigureId[] {
  const ships = contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === 'empire' && f.piece === 'Ship'
  })
  return [
    ...ships.filter((id) => !state.damaged.includes(id)),
    ...ships.filter((id) => state.damaged.includes(id)),
  ]
}

/**
 * The ways to take `n` of the Imperial ships in `s`, as how many of them are damaged, fewest
 * first; `undefined` where no damaged Imperial ship stands there, so there is nothing to choose.
 */
function damagedChoices(state: GameState, s: SystemId, n: number): number[] | undefined {
  const ships = imperialShipsAt(state, s)
  const hurt = ships.filter((id) => state.damaged.includes(id)).length
  if (hurt === 0) return undefined
  const fresh = ships.length - hurt
  const out: number[] = []
  for (let d = Math.max(0, n - fresh); d <= Math.min(n, hurt); d++) out.push(d)
  return out
}

/**
 * `n` of the Imperial ships in `s`, `damaged` of them damaged ones. Without `damaged`, fresh ones
 * go first: a move with no damaged ship to choose from, or one saved before there was a choice.
 */
function takeImperial(state: GameState, s: SystemId, n: number, damaged: number | undefined): FigureId[] {
  const ships = imperialShipsAt(state, s)
  const fresh = ships.filter((id) => !state.damaged.includes(id))
  const hurt = ships.filter((id) => state.damaged.includes(id))
  const d = damaged ?? Math.max(0, n - fresh.length)
  return [...fresh.slice(0, n - d), ...hurt.slice(0, d)]
}

/**
 * The question to put before a move, or undefined when there is none to ask: the mover is not a
 * regent, the move carries no ship of its own, or no Imperial ship stands where it starts.
 */
export function escortAsk(state: GameState, moving: Action): Continue | undefined {
  if (!isMove(moving)) return undefined
  const faction = moving['faction'] as FactionId
  if (!isRegent(state, faction)) return undefined
  const from = originOf(state, moving)
  if (from === undefined) return undefined

  // Imperial Officers' holder ignores the Movement Law's limit, one for each of their own (`admiral.ts`).
  const any = escortsAny(state, faction)
  const loyal = loyalShipsMoving(state, moving, from)
  if (loyal === 0) return undefined
  const imperial = imperialShipsAt(state, from).length
  const most = any ? imperial : Math.min(loyal, imperial)
  if (most === 0) return undefined

  const to = moving['to'] as SystemId
  const options: Action[] = []
  for (let n = most; n >= 0; n--) {
    const ways = damagedChoices(state, from, n)
    if (ways === undefined) options.push(Escort(faction, to, n, moving))
    else for (const d of ways) options.push(Escort(faction, to, n, moving, d))
  }
  return C.ask(faction, options, any ? `Imperial ships to ${to}` : `Imperial ships to ${to} — one for each of your own`)
}

/**
 * Make the move, with its escort.
 *
 * `escorting` is raised for the length of the base move and no longer. It is how the catapult
 * hook knows the fleet arriving at a gate is a mixed one, which a rival regent's control does not
 * stop (`laws.ts`).
 */
export function performEscort(state: GameState, action: Action): RuleResult {
  const moving = action['move'] as Action
  const imperial = action['imperial'] as number
  const faction = action['faction'] as FactionId
  const to = action['to'] as SystemId
  const from = originOf(state, moving)
  // Chosen before the base move, from the board the question was asked of.
  const escort = from === undefined ? [] : takeImperial(state, from, imperial, action['damaged'] as number | undefined)

  const mixed = escort.length > 0
  const base = StandardActionsModule.perform(
    mixed ? withCampaignState(state, { escorting: true }) : state,
    moving,
  )
  if (base.continue.kind === 'unhandled') throw new Error(`the base rules did not move: ${moving.type}`)
  if (!mixed) return base

  let figures = base.state.figures
  for (const id of escort) figures = move(figures, id, Location.system(to))
  const n = escort.length
  return {
    state: withCampaignState(
      {
        ...base.state,
        figures,
        log: [
          ...base.state.log,
          `${faction} brought ${n} Imperial ship${n === 1 ? '' : 's'} along to ${to}`,
        ],
      },
      { escorting: false },
    ),
    continue: base.continue,
  }
}

// --- Imperial ships alone ----------------------------------------------------------------------

/**
 * Whether gate `gate` ends a regent's catapult run with Imperial ships in it, mixed or alone:
 * Blight in the gate, or an outlaw's control of it ("Outlaw control of gates ends Catapult moves of
 * Regent and/or Imperial pieces"). Neither the Empire's control nor a rival regent's stops it.
 */
export function endsImperialRun(state: GameState, faction: FactionId, gate: SystemId): boolean {
  if (present(state, 'blights', gate)) return true
  return state.factions.some((e) => e !== faction && !isRegent(state, e) && rules(state, e, gate))
}

const isImperialShip = (id: FigureId): boolean => {
  const f = parseFigureId(id)
  return f.color === 'empire' && f.piece === 'Ship'
}

/** The faction's own ships in a system. */
function ownShipsAt(state: GameState, faction: FactionId, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })
}

/**
 * Whether Imperial ships moved alone from `from` to `to` may carry on as a catapult: the holder
 * launches from a starport they may use, their own or a Free one in a system they control (the
 * base rule and `laws.ts`), into a gate their run is not stopped at.
 */
function launches(state: GameState, faction: FactionId, from: SystemId, to: SystemId): boolean {
  if (!systemInfo(to).isGate) return false
  const port = contentsOf(state.figures, Location.system(from)).some((id) => {
    const f = parseFigureId(id)
    if (f.piece !== 'Starport') return false
    return f.color === faction || (f.color === 'free' && rules(state, faction, from))
  })
  return port && !endsImperialRun(state, faction, to)
}

/**
 * Where and to: a move of Imperial ships alone. `only` marks the one offered inside a fleet's "how
 * many?" question, from a system where the holder has ships of their own.
 */
const ImperialPick = (faction: FactionId, from: SystemId, to: SystemId, then: Action, only = false): Action => ({
  type: 'campaign/imperial-pick',
  faction,
  from,
  to,
  then,
  ...(only ? { only: true } : {}),
})

/**
 * For the `moveExtras` hook: the holder's moves of Imperial ships alone, from each system with
 * Imperial ships and none of the holder's own. Where the holder has ships, the same move is offered
 * in that fleet's "how many?" question instead (`withImperialOnly`), so the map has one move for
 * each system and destination.
 */
export function imperialMoves(state: GameState, faction: FactionId, then: Action): Action[] {
  if (!escortsAny(state, faction)) return []
  const options: Action[] = []
  for (const from of state.board.systems) {
    const n = imperialShipsAt(state, from).length
    if (n === 0 || ownShipsAt(state, faction, from).length > 0) continue
    for (const to of connectedSystems(state.board, from)) {
      options.push({
        ...ImperialPick(faction, from, to, then),
        label:
          `Move Imperial ships ${from} → ${to} (${n} ship${n === 1 ? '' : 's'})` +
          (launches(state, faction, from, to) ? ' — and further' : ''),
      })
    }
  }
  return options
}

/**
 * A fleet's "how many?" question, with Imperial ships where it starts: the holder may instead move
 * the Imperial ships alone, leaving their own behind.
 */
export function withImperialOnly(state: GameState, action: Action, base: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  if (base.continue.kind !== 'ask' || !escortsAny(state, faction)) return base
  if (imperialShipsAt(state, from).length === 0) return base
  const only: Action = {
    ...ImperialPick(faction, from, action['to'] as SystemId, action['then'] as Action, true),
    label: 'Only Imperial ships',
  }
  const actions = base.continue.actions
  const out = actions.findIndex((a) => a.type === 'action/skip')
  const at = out === -1 ? actions.length : out
  return {
    state: base.state,
    continue: { ...base.continue, actions: [...actions.slice(0, at), only, ...actions.slice(at)] },
  }
}

/** How many Imperial ships go. */
export function offerImperialCount(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const n = imperialShipsAt(state, from).length
  if (n === 0) return { state, continue: C.then(then) }
  const options: Action[] = []
  // Which go, fresh or damaged, is chosen as an escort's are (`Escort`).
  for (let k = n; k >= 1; k--) {
    for (const d of damagedChoices(state, from, k) ?? [undefined]) {
      options.push({
        type: 'campaign/imperial-move',
        faction,
        from,
        to,
        count: k,
        ...(d === undefined ? {} : { damaged: d }),
        then,
        label: `Move ${imperialShips(k, d)} to ${to}`,
      })
    }
  }
  options.push({ type: 'action/skip', faction, then, label: 'Cancel' })
  return { state, continue: C.ask(faction, options, `Imperial ships to ${to} — how many?`) }
}

/**
 * The opening leg, with the fresh and damaged ships chosen. Whether the run goes on is read from
 * the board before the ships land, as the base rules read it; further legs are the base rules' own
 * (`offerMoveMore`), with the run marked as carrying Imperial ships.
 */
export function performImperialMove(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const group = takeImperial(state, from, action['count'] as number, action['damaged'] as number | undefined)
  if (group.length === 0) return { state, continue: C.then(then) }

  const onward = launches(state, faction, from, to)
  let figures = state.figures
  for (const id of group) figures = move(figures, id, Location.system(to))
  const n = group.length
  const next: GameState = {
    ...state,
    figures,
    log: [...state.log, `${faction} moved ${n} Imperial ship${n === 1 ? '' : 's'} ${from} → ${to}`],
  }
  if (!onward) return { state: next, continue: C.then(then) }
  return { state: next, continue: offerMoveMore(withCampaignState(next, { escorting: true }), faction, to, group, then) }
}

/**
 * A further leg of a run of Imperial ships alone: `count` of the group go on to `to`, the rest
 * stay. It is the base rules' catapult leg less Gate Ports' toll, which the reference implementation
 * takes only when the mover's own ships move. Whether the run goes on is read before the ships land,
 * as the base rules read it. Undefined for a fleet of the mover's own, which goes on as before.
 */
export function performImperialLeg(state: GameState, action: Action): RuleResult | undefined {
  if (action.type !== 'action/move-more-go') return undefined
  const group = action['group'] as readonly FigureId[]
  if (!group.some(isImperialShip)) return undefined
  const faction = action['faction'] as FactionId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const home = state.figures.at.get(group[0]!)
  const going = group.filter((id) => state.figures.at.get(id) === home).slice(0, action['count'] as number)
  if (going.length === 0) return { state, continue: C.then(then) }

  const onward = systemInfo(to).isGate && !endsImperialRun(state, faction, to)
  let figures = state.figures
  for (const id of going) figures = move(figures, id, Location.system(to))
  const n = going.length
  const left = group.length - n
  const next: GameState = {
    ...state,
    figures,
    log: [
      ...state.log,
      `${faction} continued ${n} Imperial ship${n === 1 ? '' : 's'} to ${to}` + (left > 0 ? ` (${left} stayed behind)` : ''),
    ],
  }
  if (!onward) return { state: next, continue: C.then(then) }
  return { state: next, continue: offerMoveMore(withCampaignState(next, { escorting: true }), faction, to, going, then) }
}
