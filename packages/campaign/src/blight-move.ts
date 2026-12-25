/**
 * Moving the Blight (docs/30 section 6.5): the Naturalist's Blight Society has its holder "move
 * Blight you control", and the Blight Speaker's Blight Fury the same (docs/30 section 7.5).
 *
 * Blight moves as ships do: a Move takes any number of it from a system its holder controls to one
 * next to it. The FAQ has it go beside ships, and it never Catapults, which the errata makes a
 * rule. It is no ship and not Loyal, so the base rules' fleets never hold any, and this file adds
 * it to a move:
 *
 *   - **With ships.** As a holder's ships, or their Flagship alone, are about to leave a system
 *     whose Blight they control, they are asked how much of it goes too. The base move is made, and
 *     the Blight is set down beside the ships. With Blight among them, the move is no Catapult move
 *     and ends where it lands, though ships may still move on by Sprinter Drives. It is asked of a
 *     Move's opening leg alone, never of a run's further legs, a launch with no starport (the
 *     Seeker Golem's, the Slipstream Drive's) or a sprint.
 *   - **Alone.** With the Move action, one system. Where the holder has ships, that fleet's "how
 *     many?" question offers it; where they have none, the Move itself does (`moveExtras`): a
 *     regent who commands the Imperial ships there controls it with no ship of their own.
 *
 * Fresh and damaged Blight are different things to take or leave, so the choice is of each. A
 * Blight keeps its damage as it moves, and pays no toll at a rival's gate. Control is read where
 * the move begins, before its ships leave.
 *
 * The Witnesses' moves are the pattern (`witness-move.ts`). This file imports none of
 * `movement.ts`, `laws.ts` or `module.ts`: they import it.
 */

import {
  BLIGHT_FURY,
  BLIGHT_SOCIETY,
  Continue as C,
  Location,
  canCatapult,
  cancelOr,
  contentsOf,
  hasLore,
  move,
  moveDestinations,
  parseFigureId,
  rules,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { blightIn } from './blight.js'
import { FLAGSHIP_MOVE, beforeTheWayOut, shipsGoing, unlabelled } from './flagship-move.js'
import { flagshipSystem } from './flagship.js'
import { withCampaignState } from './state.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** So many fresh Blight and so many damaged. */
interface Mix {
  readonly fresh: number
  readonly damaged: number
}

/** "1 fresh Blight", "2 damaged Blight", "3 Blight (1 fresh, 2 damaged)". */
export const mixed = ({ fresh, damaged }: Mix): string =>
  damaged === 0 ? `${fresh} fresh Blight` : fresh === 0 ? `${damaged} damaged Blight` : `${fresh + damaged} Blight (${fresh} fresh, ${damaged} damaged)`

/** Whether a player has a card that lets them move and repair the Blight they control. */
export const tendsBlight = (state: GameState, faction: FactionId): boolean =>
  hasLore(state, faction, BLIGHT_SOCIETY) || hasLore(state, faction, BLIGHT_FURY)

/** The Blight a player may move from a system or repair there: all of it, if they control it. */
export function blightTended(state: GameState, faction: FactionId, s: SystemId): readonly FigureId[] {
  if (!tendsBlight(state, faction)) return []
  const there = blightIn(state.figures, Location.system(s))
  return there.length > 0 && rules(state, faction, s) ? there : []
}

/** Every mix of some of these, most first, and of as many the most fresh first. */
function mixes(state: GameState, pool: readonly FigureId[]): readonly Mix[] {
  const damaged = pool.filter((id) => state.damaged.includes(id)).length
  const fresh = pool.length - damaged
  return Array.from({ length: pool.length }, (_, i) => pool.length - i).flatMap((n) =>
    Array.from({ length: Math.min(n, damaged) + 1 }, (_, d) => ({ fresh: n - d, damaged: d })).filter((m) => m.fresh <= fresh),
  )
}

/** The pieces of a mix an action names, from those that may go. */
function taken(state: GameState, pool: readonly FigureId[], action: Action): readonly FigureId[] {
  const mix = { fresh: action['fresh'] as number, damaged: action['damaged'] as number }
  const worn = pool.filter((id) => state.damaged.includes(id))
  const whole = pool.filter((id) => !state.damaged.includes(id))
  if (!(mix.fresh >= 0 && mix.fresh <= whole.length && mix.damaged >= 0 && mix.damaged <= worn.length)) {
    throw new Error(`${action['faction'] as string} has no ${mixed(mix)} there to move`)
  }
  return [...whole.slice(0, mix.fresh), ...worn.slice(0, mix.damaged)]
}

const mixOf = (state: GameState, ids: readonly FigureId[]): Mix => {
  const damaged = ids.filter((id) => state.damaged.includes(id)).length
  return { fresh: ids.length - damaged, damaged }
}

// --- With ships ----------------------------------------------------------------------------------

/** A move of Loyal ships that Blight may go with: a fleet's opening leg, or a Flagship's alone. */
const opens = (action: Action): boolean => action.type === 'action/move-ships' || action.type === FLAGSHIP_MOVE

/**
 * The question to put before a move of ships, or undefined when there is none to ask: no Blight
 * of the mover's may go, or the question is answered already.
 */
export function blightAsk(state: GameState, moving: Action): Continue | undefined {
  if (!opens(moving) || moving['blight'] !== undefined) return undefined
  const faction = moving['faction'] as FactionId
  const [from, to] = [moving['from'] as SystemId, moving['to'] as SystemId]
  const pool = blightTended(state, faction, from)
  const alone = moving.type === FLAGSHIP_MOVE
  const ships = alone ? 1 : shipsGoing(state, moving)
  if (pool.length === 0 || ships === 0) return undefined
  const answer = (mix: Mix, label: string): Action => ({
    type: 'campaign/blight-along',
    faction,
    to,
    ...mix,
    // What the Blight goes with, for the table to draw.
    count: alone ? 0 : ships,
    ...(alone ? { flagship: true } : {}),
    move: unlabelled(moving),
    label,
  })
  const answers = [
    ...mixes(state, pool).map((mix) => answer(mix, `Bring ${mixed(mix)}`)),
    answer({ fresh: 0, damaged: 0 }, 'Leave the Blight'),
  ]
  const fleet = alone ? 'your Flagship' : ships === 1 ? 'the ship' : `the ${ships} ships`
  const stops = canCatapult(state, faction, from, to) ? ' It cannot Catapult: ships that bring any stop there' : ''
  return C.ask(faction, answers, `Blight: how much goes to ${to} with ${fleet}?${stops}`)
}

/** The answer, given: the move goes ahead, naming the Blight that goes with it. */
function performAlong(state: GameState, action: Action): RuleResult {
  const moving = action['move'] as Action
  const pool = blightTended(state, action['faction'] as FactionId, moving['from'] as SystemId)
  return { state, continue: C.then({ ...moving, blight: taken(state, pool, action) }) }
}

/**
 * A move of a player's own pieces, `own`, with the Blight that goes set down beside them. While it
 * is made, every gate ends a run (`endsCatapult` in `laws.ts`), as none may bring Blight along.
 */
export function performWithBlight(state: GameState, moving: Action, own: (state: GameState) => RuleResult): RuleResult {
  const going = (moving['blight'] as readonly FigureId[] | undefined) ?? []
  if (going.length === 0) return own(state)
  const base = own(withCampaignState(state, { blightAlong: true }))
  const landed = withCampaignState(base.state, { blightAlong: undefined })
  // No ship moved, so the offer was a stale one: the Blight stays with them.
  if (landed.figures === state.figures) return { ...base, state: landed }
  const to = moving['to'] as SystemId
  let { figures } = landed
  for (const id of going) figures = move(figures, id, Location.system(to))
  return { ...base, state: said({ ...landed, figures }, `${mixed(mixOf(state, going))} went with them to ${to}`) }
}

// --- Alone ---------------------------------------------------------------------------------------

const BlightMove = (faction: FactionId, from: SystemId, to: SystemId, mix: Mix, then: Action, label: string): Action => ({
  type: 'campaign/blight-move',
  faction,
  from,
  to,
  ...mix,
  then,
  label,
})

/**
 * Whether a player may move Blight from a system where they have nothing else of their own to
 * move: no ship and no Flagship. (Witnesses have left the game by Act III, when anyone may.)
 */
export function blightAlone(state: GameState, faction: FactionId, s: SystemId): boolean {
  if (blightTended(state, faction, s).length === 0) return false
  if (flagshipSystem(state, faction) === s) return false
  return !contentsOf(state.figures, Location.system(s)).some((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })
}

/**
 * For the `moveExtras` hook: a move of Blight alone, from a system where its mover has nothing of
 * their own to move. Where they have something, the same move is offered in the question that
 * asks (`withBlightOnly`), so the map has one move for each system and destination.
 */
export function blightMoves(state: GameState, faction: FactionId, then: Action): Action[] {
  if (!tendsBlight(state, faction)) return []
  return state.board.systems
    .filter((from) => blightAlone(state, faction, from))
    .flatMap((from) =>
      moveDestinations(state, faction, from).map((to) => ({
        type: 'campaign/blight-pick',
        faction,
        from,
        to,
        then,
        label: `Move Blight ${from} → ${to} (${mixed(mixOf(state, blightTended(state, faction, from)))})`,
      })),
    )
}

/** Where and to are chosen: how much goes, and a way back. */
export function offerBlightAlone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const then = action['then'] as Action
  const pool = blightTended(state, faction, from)
  if (pool.length === 0) return { state, continue: C.then(then) }
  const options = mixes(state, pool).map((mix) => BlightMove(faction, from, to, mix, then, `Move ${mixed(mix)} to ${to}`))
  const cancel = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  return { state, continue: C.ask(faction, [...options, cancel], `Blight to ${to}: how much?`) }
}

/**
 * A "how many?" question of a Move's opening leg, where its player may instead move the Blight
 * there and leave what is their own.
 */
export function withBlightOnly(state: GameState, action: Action, base: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const c = base.continue
  if (c.kind !== 'ask') return base
  let { actions } = c
  for (const mix of mixes(state, blightTended(state, faction, from))) {
    const only = BlightMove(faction, from, action['to'] as SystemId, mix, action['then'] as Action, `Only ${mixed(mix)}`)
    actions = beforeTheWayOut(actions, only)
  }
  return { state: base.state, continue: { ...c, actions } }
}

/** The Blight moves one system by itself. */
function performAlone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const going = taken(state, blightTended(state, faction, from), action)
  if (going.length === 0) throw new Error(`${faction} moved no Blight`)
  if (!moveDestinations(state, faction, from).includes(to)) throw new Error(`${to} is not next to ${from}`)
  let { figures } = state
  for (const id of going) figures = move(figures, id, Location.system(to))
  return {
    state: said({ ...state, figures }, `${faction} moved ${mixed(mixOf(state, going))} ${from} → ${to}`),
    continue: C.then(action['then'] as Action),
  }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/blight-along') return performAlong(state, action)
  if (action.type === 'campaign/blight-move') return performAlone(state, action)
  return undefined
}
