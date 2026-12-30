/**
 * The choices worth weighing, of all that are offered.
 *
 * A bot plays each choice out to see where it leads, so a question's cost is its number of choices.
 * Three of the campaign's have far more than a base game's, or cost far more: the dice of a battle
 * with a Flagship or an Imperial fleet in it (over 200 pools), a fleet replenished a ship at a time
 * in any system, each playing the next out, and a Summit's deals, which `steps.ts` answers.
 */

import { Location, connected, contentsOf, parseFigureId } from '@arcs/engine'
import type { Action, FactionId, GameState, SystemId } from '@arcs/engine'

/** Never more pools than this are weighed. */
const POOLS = 24

/** Nor more systems than this for a ship that may go anywhere. */
const BERTHS = 6

const dice = (action: Action): readonly [assault: number, skirmish: number, raid: number] => [
  Number(action['assault'] ?? 0),
  Number(action['skirmish'] ?? 0),
  Number(action['raid'] ?? 0),
]

const total = (action: Action): number => dice(action).reduce((n, d) => n + d, 0)

/**
 * The pools that roll every die they can. A skirmish die costs its roller nothing, so a pool that
 * leaves one behind is never better than the same pool with it. Of those, an even spread.
 */
function pools(rolls: readonly Action[]): readonly Action[] {
  const most = Math.max(...rolls.map(total))
  const full = rolls.filter((a) => total(a) === most)
  if (full.length <= POOLS) return full
  const every = full.length / POOLS
  return Array.from({ length: POOLS }, (_, i) => full[Math.floor(i * every)]!)
}

/**
 * The systems worth a ship that may go anywhere: beside the most of its owner's pieces, there and a
 * move away, their buildings counting double.
 */
function berths(table: GameState, self: FactionId, offers: readonly Action[]): readonly Action[] {
  const own = (s: SystemId): number =>
    contentsOf(table.figures, Location.system(s))
      .map(parseFigureId)
      .filter((p) => p.color === self)
      .reduce((n, p) => n + (p.piece === 'Ship' ? 1 : 2), 0)
  const near = (s: SystemId): number => 2 * own(s) + connected(table.board, s).reduce((n, t) => n + own(t), 0)
  return offers
    .map((a) => ({ a, n: near(a['system'] as SystemId) }))
    .sort((x, y) => y.n - x.n)
    .slice(0, BERTHS)
    .map(({ a }) => a)
}

/** Replenish your fleet (`replenish.ts`), as two fates' setups and a Resolution ask it. */
const REPLENISH = /^campaign\/.*replenish$/

export function shortlist(table: GameState, self: FactionId, actions: readonly Action[]): readonly Action[] {
  if (actions.length > BERTHS && actions.every((a) => REPLENISH.test(a.type))) return berths(table, self, actions)
  const rolls = actions.filter((a) => a.type === 'battle/roll')
  if (rolls.length <= POOLS) return actions
  const kept = new Set(pools(rolls))
  return actions.filter((a) => a.type !== 'battle/roll' || kept.has(a))
}
