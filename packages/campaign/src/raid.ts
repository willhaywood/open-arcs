/**
 * Raiding the Free States (campaign rulebook p15).
 *
 * The Free States hold no resources and no guild cards, so the base raid has nothing to offer
 * against them and goes straight to settling the battle. What the rulebook gives the raider
 * instead is one resource of the planet's type for one key, at most once a battle. This module
 * asks that question at the moment the base rules would settle, then hands the battle back.
 *
 * The option is a `battle/raid-take`, the base raid's own action and shape, so the raid window
 * draws it as it draws any resource on its shelf. The module answers that action itself when the
 * defender is the Free States, and leaves every other raid to the base rules.
 */

import {
  Continue as C,
  ResourceSlot,
  gain,
  overflowThen,
  planetResource,
  slotsOf,
  stillAttacking,
  supplyOf,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'

/** Keys one resource costs. */
const KEYS_PER_RESOURCE = 1

/** The part of the base battle's context this reads. The rest is carried through untouched. */
interface RaidContext {
  readonly faction: FactionId
  readonly system: SystemId
  readonly enemy: string
  readonly keys: number
  /** A Galactic Rifles volley is not a battle, and raids nothing. */
  readonly rifles?: boolean
  /** Set once the raider has been asked, so settling is not asked about twice. */
  readonly freeRaid?: boolean
}

/**
 * The raid to offer before this battle settles, or undefined when there is none: the defender is
 * not the Free States, no key was rolled, the question was already put, the system is a gate with
 * no planet type, or the supply has none of that resource left.
 *
 * As in any raid, the raider needs an attacking ship left after the hits (base rulebook p14 and
 * p16). Without one, the battle settles with a line in the log saying why.
 */
export function freeRaidAsk(state: GameState, settle: Action): Continue | undefined {
  const ctx = settle['ctx'] as RaidContext
  if (ctx.enemy !== 'free' || ctx.freeRaid === true || ctx.rifles === true) return undefined
  if (ctx.keys < KEYS_PER_RESOURCE) return undefined
  const resource = planetResource(state, ctx.system)
  if (resource === undefined || supplyOf(state.resources, resource).length === 0) return undefined
  if (!stillAttacking(state, ctx.system, ctx.faction)) {
    const settled: Action = { ...settle, ctx: { ...ctx, freeRaid: true } }
    return C.log(`${ctx.faction} has no attacking ships left to raid with`, C.then(settled))
  }

  const supply = supplyOf(state.resources, resource)
  const asked = { ...ctx, freeRaid: true }
  const options: Action[] = [
    {
      type: 'battle/raid-take',
      faction: ctx.faction,
      ctx: asked,
      kind: 'resource',
      // The token the gain will take: the last one in the supply.
      target: supply[supply.length - 1]!,
      cost: KEYS_PER_RESOURCE,
      label: `Take ${resource} (${KEYS_PER_RESOURCE} key)`,
    },
    { type: 'battle/settle', faction: ctx.faction, ctx: asked, label: 'Take nothing' },
  ]
  return C.ask(ctx.faction, options, `${ctx.faction} raids the Free States in ${ctx.system}`)
}

/** Whether this raid purchase is one this module offered, rather than a base raid on a player. */
export function isFreeRaid(action: Action): boolean {
  return (action['ctx'] as RaidContext).enemy === 'free'
}

/** Take the resource, then let the base rules settle the battle. */
export function performFreeRaid(state: GameState, action: Action): RuleResult {
  const ctx = action['ctx'] as RaidContext
  const resource = planetResource(state, ctx.system)
  const settle: Action = { type: 'battle/settle', ctx }
  if (resource === undefined) return { state, continue: C.then(settle) }

  // A raid is a steal, so a place of the raider's own for stolen resources may take it: the
  // Pirate Hoard, whose card reminds that Free buildings can be raided (`pirate.ts`).
  const token = supplyOf(state.resources, resource).at(-1)
  const raided = { ...state, log: [...state.log, `${ctx.faction} raided the Free States in ${ctx.system}: took 1 ${resource}`] }
  const placed = token === undefined ? undefined : state.hooks.stealInto?.(raided, ctx.faction, token, settle)
  if (placed !== undefined) return placed

  // The base rule for any gain: into an open slot, else into overflow for the player to resolve.
  const taken = gain(
    state.resources,
    slotsOf(state, ctx.faction),
    resource,
    ResourceSlot.overflow(ctx.faction),
  )
  const note = taken.gained
    ? `took 1 ${resource}`
    : taken.overflowed
      ? `took 1 ${resource} — no room, choose what to keep`
      : `found no ${resource} left in the supply`
  const next: GameState = {
    ...state,
    resources: taken.tracker,
    log: [...state.log, `${ctx.faction} raided the Free States in ${ctx.system}: ${note}`],
  }
  return { state: next, continue: overflowThen(next, ctx.faction, settle) }
}
