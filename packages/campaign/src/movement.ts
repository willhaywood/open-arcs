/**
 * Imperial Movement: a regent's fleet may bring Imperial ships along.
 *
 * "Regents can only move 1 Imperial ship for each Loyal ship they bring along to the same
 * system." (law 15, `assets/images/empire/aid15`)
 *
 * The base move is not copied. When a regent's ships are about to leave a system that holds
 * Imperial ships, this module asks first how many of those come too, then hands the original move
 * to the base rules untouched and sets the Imperial ships down beside the fleet. The same question
 * is asked again at every leg of a catapult run, since the fleet may pick up or drop Imperial
 * ships at each gate.
 */

import {
  Continue as C,
  Location,
  StandardActionsModule,
  contentsOf,
  move,
  parseFigureId,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { escortsAny } from './admiral.js'
import { isRegent, withCampaignState } from './state.js'

/**
 * A regent's answer: `imperial` ships go with the move it was about to make.
 *
 * The move is carried without its label. The journal drops an action's own label, so a move that
 * comes back from a save has none; carrying the label here made the same question read
 * differently in a loaded game than in the game that was saved.
 */
export const Escort = (faction: FactionId, to: SystemId, imperial: number, moving: Action): Action => ({
  type: 'campaign/escort',
  faction,
  to,
  imperial,
  move: unlabelled(moving),
  label:
    imperial === 0
      ? 'No Imperial ships'
      : `Bring ${imperial} Imperial ship${imperial === 1 ? '' : 's'}`,
})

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
  for (let n = most; n >= 0; n--) options.push(Escort(faction, to, n, moving))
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
  const escort = from === undefined ? [] : imperialShipsAt(state, from).slice(0, imperial)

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
