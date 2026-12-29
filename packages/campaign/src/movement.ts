/**
 * Imperial Movement: a regent's fleet may bring Imperial ships along.
 *
 * "Regents can only move 1 Imperial ship for each Loyal ship they bring along to the same
 * system." (law 15, `assets/images/empire/aid15`)
 *
 * The base move is not copied. When a regent's ships are about to leave a system that holds
 * Imperial ships, this module asks first how many of those come too, and where some are damaged,
 * how many of them are damaged ones. Then it hands the original move to the base rules untouched
 * and sets the Imperial ships down beside the fleet.
 *
 * A catapult run carries on with the ships that moved, as the base run does with a player's own:
 * it may drop Imperial ships at a gate, and it picks none up. The rulebook's example (p11) only
 * ever drops them, and the reference implementation's next leg chooses from the ships that just
 * moved. So each leg of a regent's run names the Imperial ships still with it (`escort`, set by
 * `carrying`), and the question is asked again at every leg of those alone.
 *
 * Imperial Officers' holder ignores the Movement Law (`admiral.ts`): any number of Imperial ships
 * come along, and Imperial ships move with no Loyal ship at all. That second move is this module's
 * own, offered beside the holder's fleets on a Move. Its opening leg is made here, catapult
 * included, and further legs go by the base rules' catapult, as a fleet's do. On a later leg of a
 * mixed run the Imperial ships with it may go on alone, and the holder's own stay (`withRunOnly`).
 *
 * A regent Martial Law binds (`control.ts`) moves no Imperial ships, and is not asked.
 *
 * A regent's Flagship "is a fresh Loyal ship" (p22), so it is one of the Loyal ships the law
 * counts, with a fleet or moving alone, and the move this module hands on may be one that takes
 * it (`flagship-move.ts`).
 */

import {
  Continue as C,
  Location,
  StandardActionsModule,
  cancelOr,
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
import { blightAlone, performWithBlight } from './blight-move.js'
import { performWithJudges } from './chosen-move.js'
import { commandsFleet } from './control.js'
import { flagshipOf, flagshipSystem } from './flagship.js'
import { FLAGSHIP_MOVE, beforeTheWayOut, performFlagshipMove } from './flagship-move.js'
import { lanesFrom, overdrivePort, passageEnds } from './passages.js'
import { isRegent, judgeFor, withCampaignState } from './state.js'
import { performWithWitnesses, witnessesAlone } from './witness-move.js'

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
  action.type === 'action/move-ships' || action.type === 'action/move-more-go' || action.type === FLAGSHIP_MOVE

/** Where the ships of this move are leaving from. */
function originOf(state: GameState, moving: Action): SystemId | undefined {
  if (moving.type === 'action/move-ships' || moving.type === FLAGSHIP_MOVE) return moving['from'] as SystemId
  // A catapult leg names its ships, not their system: they stand where the last leg left them.
  const first = (moving['group'] as readonly FigureId[])[0]
  const at = first === undefined ? undefined : state.figures.at.get(first)
  return at?.startsWith('system:') === true ? at.slice('system:'.length) : undefined
}

/**
 * How many of the faction's own ships this move will actually carry. Their Flagship is one: by
 * itself, as the one piece of a leg's group, or brought along with a fleet (`flagship`).
 */
function loyalShipsMoving(state: GameState, moving: Action, from: SystemId): number {
  if (moving.type === FLAGSHIP_MOVE) return 1
  const asked = moving['count'] as number
  const here = contentsOf(state.figures, Location.system(from))
  const mine =
    moving.type === 'action/move-ships'
      ? here.filter((id) => {
          const f = parseFigureId(id)
          return f.color === moving['faction'] && f.piece === 'Ship'
        })
      : (moving['group'] as readonly FigureId[]).filter((id) => here.includes(id))
  return Math.min(asked, mine.length) + (moving['flagship'] === true ? 1 : 0)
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
 * The Imperial ships that may go with a move from `from`, fresh ones first. On an opening move,
 * every one there. On a further leg of a catapult run, those still with the run: a run drops ships
 * at a gate and picks none up. A leg that names none at all is the Seeker's launch (`caretaker.ts`)
 * or one saved before runs named them, and reads every one there, as such legs always did.
 */
function goingWith(state: GameState, moving: Action, from: SystemId): FigureId[] {
  const there = imperialShipsAt(state, from)
  const carried = moving.type === 'action/move-more-go' ? (moving['escort'] as readonly FigureId[] | undefined) : undefined
  return carried === undefined ? there : there.filter((id) => carried.includes(id))
}

/**
 * The ways to take `n` of `ships`, as how many of them are damaged, fewest first; `undefined`
 * where none of them is damaged, so there is nothing to choose.
 */
function damagedChoices(state: GameState, ships: readonly FigureId[], n: number): number[] | undefined {
  const hurt = ships.filter((id) => state.damaged.includes(id)).length
  if (hurt === 0) return undefined
  const fresh = ships.length - hurt
  const out: number[] = []
  for (let d = Math.max(0, n - fresh); d <= Math.min(n, hurt); d++) out.push(d)
  return out
}

/**
 * `n` of `ships`, `damaged` of them damaged ones. Without `damaged`, fresh ones go first: a move
 * with no damaged ship to choose from, or one saved before there was a choice.
 */
function takeImperial(state: GameState, ships: readonly FigureId[], n: number, damaged: number | undefined): FigureId[] {
  const fresh = ships.filter((id) => !state.damaged.includes(id))
  const hurt = ships.filter((id) => state.damaged.includes(id))
  const d = damaged ?? Math.max(0, n - fresh.length)
  return [...fresh.slice(0, n - d), ...hurt.slice(0, d)]
}

/**
 * The question to put before a move, or undefined when there is none to ask: the mover is not a
 * regent who commands the Imperial Fleet, the move carries no ship of its own, or no Imperial ship
 * that may go stands where it starts.
 */
export function escortAsk(state: GameState, moving: Action): Continue | undefined {
  if (!isMove(moving)) return undefined
  const faction = moving['faction'] as FactionId
  if (!commandsFleet(state, faction)) return undefined
  const from = originOf(state, moving)
  if (from === undefined) return undefined

  // Imperial Officers' holder ignores the Movement Law's limit, one for each of their own (`admiral.ts`).
  const any = escortsAny(state, faction)
  const loyal = loyalShipsMoving(state, moving, from)
  if (loyal === 0) return undefined
  const pool = goingWith(state, moving, from)
  const most = any ? pool.length : Math.min(loyal, pool.length)
  if (most === 0) return undefined

  const to = moving['to'] as SystemId
  const options: Action[] = []
  for (let n = most; n >= 0; n--) {
    const ways = damagedChoices(state, pool, n)
    if (ways === undefined) options.push(Escort(faction, to, n, moving))
    else for (const d of ways) options.push(Escort(faction, to, n, moving, d))
  }
  // A run of one ship is asked no "how many?", so its Imperial ships are sent on alone from here.
  if (any && moving['escort'] !== undefined && (moving['group'] as readonly FigureId[]).length === 1) {
    options.push(RunOnly(faction, from, to, pool, moving['then'] as Action))
  }
  return C.ask(faction, options, any ? `Imperial ships to ${to}` : `Imperial ships to ${to} — one for each of your own`)
}

/**
 * A player's own pieces moved, a Flagship or the Pacifist's Witnesses among them or not, and the
 * Blight and the Judge's ships that go with them: what a regent's escort goes with.
 */
export function performOwnMove(state: GameState, moving: Action): RuleResult {
  return performWithJudges(state, moving, (t) =>
    performWithBlight(
      t,
      moving,
      (s) => performFlagshipMove(s, moving) ?? performWithWitnesses(s, moving) ?? StandardActionsModule.perform(s, moving),
    ),
  )
}

/**
 * Make the move, with its escort. A catapult run's next leg is told which Imperial ships went.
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
  const escort =
    from === undefined
      ? []
      : takeImperial(state, goingWith(state, moving, from), imperial, action['damaged'] as number | undefined)

  const mixed = escort.length > 0
  const base = performOwnMove(mixed ? withCampaignState(state, { escorting: true }) : state, moving)
  if (base.continue.kind === 'unhandled') throw new Error(`the base rules did not move: ${moving.type}`)
  if (!mixed) return carrying(base, [])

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
    continue: carrying(base, escort).continue,
  }
}

/** A catapult leg's actions, the opening "where next?" and the "how many?" after it. */
const isLeg = (action: Action): boolean =>
  action.type === 'action/move-more' || action.type === 'action/move-more-go'

/**
 * `result` with each catapult leg it offers, or goes on to, naming `escort`: the Imperial ships
 * with the run, the only ones its next leg may take on.
 */
export function carrying(result: RuleResult, escort: readonly FigureId[]): RuleResult {
  const mark = (a: Action): Action => (isLeg(a) ? { ...a, escort } : a)
  const c = result.continue
  if (c.kind === 'ask') return { ...result, continue: { ...c, actions: c.actions.map(mark) } }
  if (c.kind === 'then') return { ...result, continue: { ...c, action: mark(c.action) } }
  return result
}

/**
 * Sprinter Drives' further move, `made`. Where it is a Catapult, the run says what is with it, as a
 * fleet's does: the Flagship where that went with ships, since the base rules have it in the run's
 * group and the campaign moves it beside one; and no Imperial ship and none of the Judge's, as the
 * card moves Loyal ships alone (FAQ), and a run picks none up.
 */
export function sprintRun(state: GameState, moving: Action, made: RuleResult): RuleResult {
  const c = made.continue
  if (c.kind !== 'ask') return made
  const faction = moving['faction'] as FactionId
  const flagship = flagshipOf(state, faction)
  const actions = c.actions.map((a): Action => {
    if (a.type !== 'action/move-more') return a
    const group = a['group'] as readonly FigureId[]
    return {
      ...a,
      ...(flagship !== undefined && group.length > 1 && group.includes(flagship)
        ? { group: group.filter((id) => id !== flagship), withFlagship: true }
        : {}),
      ...(isRegent(state, faction) ? { escort: [] } : {}),
      ...(judgeFor(state, faction) === undefined ? {} : { withJudges: [] }),
    }
  })
  return { ...made, continue: { ...c, actions } }
}

/**
 * A regent's move or catapult leg: the escort question where Imperial ships may go with it, or
 * else the base move, its run carrying none. Undefined for anyone else's, which the base rules
 * move as they are.
 */
export function performRegentMove(state: GameState, action: Action): RuleResult | undefined {
  const ask = escortAsk(state, action)
  if (ask !== undefined) return { state, continue: ask }
  if (!isRegent(state, action['faction'] as FactionId)) return undefined
  return carrying(performOwnMove(state, action), [])
}

/**
 * A catapult run's "where next?", answered: the base rules ask how many go, and the leg they offer
 * names the run's Imperial ships as the answer did. Undefined where it names none (a run of
 * anyone's but a regent's, or the Seeker's launch), which the base rules take as they are.
 */
export function performRunOn(state: GameState, action: Action): RuleResult | undefined {
  const escort = action['escort'] as readonly FigureId[] | undefined
  if (escort === undefined) return undefined
  return withRunOnly(state, action, carrying(StandardActionsModule.perform(state, action), escort))
}

/**
 * A mixed run's "how many?", where Imperial Officers' holder may send its Imperial ships on alone
 * and leave their own at the gate, as `withImperialOnly` does on the opening leg. A run of one ship
 * is asked no "how many?", and has the same choice in its escort question (`escortAsk`).
 */
function withRunOnly(state: GameState, action: Action, base: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  const from = originOf(state, action)
  const c = base.continue
  if (c.kind !== 'ask' || from === undefined || !escortsAny(state, faction)) return base
  const run = action['escort'] as readonly FigureId[]
  const pool = imperialShipsAt(state, from).filter((id) => run.includes(id))
  if (pool.length === 0) return base
  const only = RunOnly(faction, from, action['to'] as SystemId, pool, action['then'] as Action)
  return { ...base, continue: { ...c, actions: beforeTheWayOut(c.actions, only) } }
}

// --- Imperial ships alone ----------------------------------------------------------------------

/**
 * Whether gate `gate` ends a regent's catapult run with Imperial ships in it, mixed or alone:
 * Blight in the gate, or an outlaw's control of it ("Outlaw control of gates ends Catapult moves of
 * Regent and/or Imperial pieces"). Neither the Empire's control nor a rival regent's stops it. The
 * Gate Wraith's cards have their say first, as for any run (`passages.ts`).
 */
export function endsImperialRun(state: GameState, faction: FactionId, gate: SystemId): boolean {
  const passage = passageEnds(state, faction, gate)
  if (passage !== undefined) return passage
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
 * The starports in `from` that Imperial ships moved alone launch from: the holder's own, a Free one
 * in a system they control (the base rule and `laws.ts`), or a Rival's by Catapult Overdrive.
 */
export function imperialPorts(state: GameState, faction: FactionId, from: SystemId): readonly FigureId[] {
  return contentsOf(state.figures, Location.system(from)).filter((id) => {
    const f = parseFigureId(id)
    if (f.piece !== 'Starport') return false
    return f.color === faction || (f.color === 'free' && rules(state, faction, from)) || overdrivePort(state, faction, id, from)
  })
}

/**
 * Whether Imperial ships moved alone from `from` to `to` may carry on as a catapult: the holder
 * launches from a starport they may use, into a gate their run is not stopped at.
 */
const launches = (state: GameState, faction: FactionId, from: SystemId, to: SystemId): boolean =>
  systemInfo(to).isGate && imperialPorts(state, faction, from).length > 0 && !endsImperialRun(state, faction, to)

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

const ONLY_IMPERIAL = 'Only Imperial ships'

/**
 * For the `moveExtras` hook: the holder's moves of Imperial ships alone, from each system with
 * Imperial ships and none of the holder's own. Where the holder has ships, the same move is offered
 * in that fleet's "how many?" question instead (`withImperialOnly`), so the map has one move for
 * each system and destination. Where their Flagship stands alone, or Witnesses or Blight they may
 * move, it is offered in that piece's question, for the same reason (`flagship-move.ts`,
 * `witness-move.ts`, `blight-move.ts`).
 */
export function imperialMoves(state: GameState, faction: FactionId, then: Action): Action[] {
  if (!escortsAny(state, faction)) return []
  const options: Action[] = []
  for (const from of state.board.systems) {
    const n = imperialShipsAt(state, from).length
    if (n === 0 || ownShipsAt(state, faction, from).length > 0 || flagshipSystem(state, faction) === from) continue
    if (witnessesAlone(state, faction, from) || blightAlone(state, faction, from)) continue
    for (const to of lanesFrom(state, from)) {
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
 * the Imperial ships alone, leaving their own behind. And the question a Flagship's move alone
 * asks, the same way.
 */
export function withImperialOnly(state: GameState, action: Action, base: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  if (base.continue.kind !== 'ask' || !escortsAny(state, faction)) return base
  if (imperialShipsAt(state, from).length === 0) return base
  const only: Action = {
    ...ImperialPick(faction, from, action['to'] as SystemId, action['then'] as Action, true),
    label: ONLY_IMPERIAL,
  }
  return { state: base.state, continue: { ...base.continue, actions: beforeTheWayOut(base.continue.actions, only) } }
}

/** The same on a later leg of a mixed run: `group` is the Imperial ships still with it. */
const RunOnly = (faction: FactionId, from: SystemId, to: SystemId, group: readonly FigureId[], then: Action): Action => ({
  ...ImperialPick(faction, from, to, then, true),
  group,
  label: ONLY_IMPERIAL,
})

/** How many Imperial ships go. Those of a run go on by the base rules' catapult, which asks it. */
export function offerImperialCount(state: GameState, action: Action): RuleResult {
  if (action['group'] !== undefined) {
    const { faction, to, group, then } = action
    return { state, continue: C.then({ type: 'action/move-more', faction, to, group, then }) }
  }
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const n = imperialShipsAt(state, from).length
  if (n === 0) return { state, continue: C.then(then) }
  const options: Action[] = []
  // Which go, fresh or damaged, is chosen as an escort's are (`Escort`).
  for (let k = n; k >= 1; k--) {
    for (const d of damagedChoices(state, imperialShipsAt(state, from), k) ?? [undefined]) {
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
  options.push(cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' }))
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
  const group = takeImperial(state, imperialShipsAt(state, from), action['count'] as number, action['damaged'] as number | undefined)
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
