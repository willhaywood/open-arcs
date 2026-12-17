/**
 * A regent attacking beside Imperial ships: with them, or alone.
 *
 * The Imperial Truce (law 16): "Regents **may** add Imperial ships when attacking in battle but
 * **must** add them when defending." The rulebook's example (p11) has the regent that "may add" the
 * Imperial ship to its Loyal ones, and the reference implementation asks at every such battle,
 * "alone" or "using" the Empire, all of them or none (game-battle.scala:75).
 *
 * The choice is not only a smaller fleet. Hits beyond what the regent's own ships can take are
 * lost when it attacks alone, and must land on the Imperial ships when it does not, which can cost
 * the Empire its hold on the system.
 *
 * So a regent with ships of its own in a system holding Imperial ships is asked, of each target,
 * whether to attack with the Imperial ships or alone. With none of its own there it can only
 * attack with them, and is not asked. A Flagship with a fresh starport on its board is a ship that
 * can attack alone, and one without collects no dice and is not (`flagship.ts`). Defending, a
 * regent is never asked: the Imperial ships always fight (`laws.ts`).
 *
 * The answer is kept for that one battle (`regentAttack` in the campaign's state), which
 * `battleFleet` reads: the railgun volley, the dice, the self-hits and the Admiral's objective all
 * see the fleet the regent chose. Imperial ships it brings stay in the fleet until the battle ends,
 * as the reference implementation fixes the fleet when the battle is declared. Without the answer
 * they would leave it the moment the regent's last ship there was destroyed, since the Presence Law
 * lets a regent command them only where it has a piece, and the hits still to place would be lost.
 * Its ships are its only presence the battle can take away, and a regent with ships there is
 * always asked, so every battle in which that can happen keeps an answer. A Flagship is a presence
 * no battle takes away.
 *
 * The answer is cleared where the battle ends: when it settles, when it is cancelled, and when the
 * railgun volley leaves the regent no ship to roll for.
 */

import { BACK, BattleModule, Continue as C, Location, cancelOr, contentsOf, goBack, parseFigureId, sideName, targetsAt, unhandled } from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { flagshipDice } from './flagship.js'
import { campaignState, isRegent, withCampaignState } from './state.js'

const shipsOf = (state: GameState, color: ColorId, s: SystemId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  }).length

/**
 * What `faction` answered for the battle it is attacking in at `s`: 'alone', 'with' the Imperial
 * ships, or undefined where it was not asked (or is not attacking there).
 */
export function regentAttack(state: GameState, faction: FactionId, s: SystemId): 'alone' | 'with' | undefined {
  const attack = campaignState(state).regentAttack
  if (attack === undefined || attack.faction !== faction || attack.system !== s) return undefined
  return attack.alone ? 'alone' : 'with'
}

/**
 * In place of the base rules' target question, for a regent with ships of its own beside Imperial
 * ships: each target twice, with the Imperial ships first, as every battle was fought before.
 * Undefined where there is no choice, and the base rules ask, or skip asking of a single target.
 */
export function aloneAsk(state: GameState, action: Action): Continue | undefined {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (!isRegent(state, faction)) return undefined
  const alone = shipsOf(state, faction, system) + (flagshipDice(state, faction, system) ?? 0)
  if (alone === 0 || shipsOf(state, 'empire', system) === 0) return undefined

  const then = action['then']
  const options: Action[] = targetsAt(state, system, faction).flatMap((enemy) => [
    {
      type: 'battle/target',
      faction,
      system,
      enemy,
      then,
      alone: false,
      label: `Attack ${sideName(enemy)} with the Imperial ships`,
    },
    { type: 'battle/target', faction, system, enemy, then, alone: true, label: `Attack ${sideName(enemy)} alone` },
  ])
  if (options.length === 0) return undefined
  return C.ask(
    faction,
    [...options, cancelOr(faction, then as Action, { type: 'battle/cancel', faction, then, label: 'Cancel' })],
    `Battle in ${system} — with the Imperial ships, or alone?`,
  )
}

const clearAttack = (state: GameState): GameState =>
  campaignState(state).regentAttack === undefined ? state : withCampaignState(state, { regentAttack: undefined })

/**
 * The target chosen, and the answer kept for the battle. A target chosen with no answer, as the
 * base rules ask it or as a save from before the question has it, keeps none.
 */
export function performTarget(state: GameState, action: Action): RuleResult {
  const alone = action['alone']
  const marked =
    typeof alone === 'boolean'
      ? withCampaignState(state, {
          regentAttack: { faction: action['faction'] as FactionId, system: action['system'] as SystemId, alone },
        })
      : clearAttack(state)
  return BattleModule.perform(marked, action)
}

/** A battle's end, settled or cancelled, the pip given back or not: the answer goes with it. */
export function endBattle(state: GameState, action: Action): RuleResult {
  if (campaignState(state).regentAttack === undefined) return unhandled(state)
  if (action.type === BACK) return goBack(clearAttack(state), action)
  return BattleModule.perform(clearAttack(state), action)
}

/**
 * The railgun volley confirmed. The dice question follows, unless the volley destroyed the last
 * ship the regent attacks with, and the battle ends there with nothing rolled.
 */
export function afterVolley(state: GameState, action: Action): RuleResult {
  if (campaignState(state).regentAttack === undefined) return unhandled(state)
  if ((action['ctx'] as { railgun?: boolean }).railgun !== true) return unhandled(state)
  const result = BattleModule.perform(state, action)
  return result.continue.kind === 'ask' ? result : { ...result, state: clearAttack(result.state) }
}
