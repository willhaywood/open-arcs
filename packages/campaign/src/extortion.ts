/**
 * Extortion (Vox, `f03-23`, printed twice), which the Magnate's Act II Resolution card carries into
 * Act III with their objective failed (docs/30 section 5.2).
 *
 *   - **Crisis**: for each type of resource, the player with the most of it, or each of those tied
 *     for the most, must discard 1 of it. Then discard the card.
 *   - **When Secured**: steal 1 resource from a Rival. Then discard the card.
 *
 * Where the card leaves a choice, this file reads it as follows:
 *
 *   - **What a player has** is what counts toward their ambitions (`resourcesHad`): in their slots,
 *     on their cards, on the Trust for the First Regent, and the supply on a Monopoly or a Cartel
 *     (the official FAQ).
 *   - **What they discard** is one they could spend, from their slots first. A frozen resource
 *     can't be discarded, so a player whose every one is frozen discards none.
 *   - **A type nobody has** takes nothing from anyone.
 *   - **The steal is any other**: a Rival's frozen resources may be taken, those on a Monopoly may
 *     not, and Sworn Guardians and Keeper's Trust stop it. With none to steal, only the card goes.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  RESOURCES,
  ResourceSlot,
  heldTokens,
  move,
  openSlots,
  overflowThen,
  parseResourceToken,
  resourcesHad,
  slotsOf,
  spendToken,
  stealableResources,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { list } from './effects.js'

const NAME = 'Extortion'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** One `resource` that `faction` could spend, from their slots first, as a Prelude spends it. */
function tokenOf(state: GameState, faction: FactionId, resource: Resource): string | undefined {
  const open = [...heldTokens(state.resources, slotsOf(state, faction)), ...(state.hooks.alsoSpendable?.(state, faction) ?? [])]
  return open.find((token) => parseResourceToken(token).resource === resource)
}

// --- the Crisis ----------------------------------------------------------------------------------

/** Who has the most of `resource`, tied players all of them, in turn order. Nobody, of a type nobody has. */
export function mostOf(state: GameState, resource: Resource): readonly FactionId[] {
  const had = state.initiativeOrder.map((faction) => ({ faction, n: resourcesHad(state, faction, resource) }))
  const most = Math.max(...had.map(({ n }) => n))
  return most === 0 ? [] : had.filter(({ n }) => n === most).map(({ faction }) => faction)
}

/** The Crisis, but for what becomes of the card. */
export function extortionCrisis(state: GameState): GameState {
  let { resources } = state
  const lines: string[] = [`${NAME}: a crisis`]
  for (const resource of RESOURCES) {
    const most = mostOf(state, resource)
    if (most.length === 0) continue
    const paying = most.flatMap((faction) => {
      const token = tokenOf(state, faction, resource)
      return token === undefined ? [] : [{ faction, token }]
    })
    const frozen = most.filter((f) => !paying.some(({ faction }) => faction === f))
    for (const { token } of paying) resources = spendToken(resources, token)
    const who = most.length === 1 ? `${most[0]} has the most ${resource}` : `${list(most)} are tied for the most ${resource}`
    const does = [
      ...(paying.length === 0 ? [] : [`${list(paying.map(({ faction }) => faction))} discarded 1`]),
      ...(frozen.length === 0 ? [] : [`${list(frozen)} ${frozen.length === 1 ? 'has' : 'have'} none that can be discarded`]),
    ]
    lines.push(`${NAME}: ${who}, and ${does.join(', and ')}`)
  }
  if (lines.length === 1) lines.push(`${NAME}: no player has a resource`)
  return { ...said(state, ...lines), resources }
}

// --- When Secured --------------------------------------------------------------------------------

/** "Steal 1 resource from a Rival." `then` is what the card goes on to, its discard. */
export function extortionSecured(state: GameState, faction: FactionId, then: Action): RuleResult {
  const options = state.initiativeOrder
    .filter((rival) => rival !== faction)
    .flatMap((rival) =>
      stealableResources(state, faction, rival).map(
        (taking): Action => ({
          type: 'campaign/extort',
          faction,
          rival,
          ...taking,
          then,
          label: `Steal ${taking.resource} from ${taking.from === undefined ? rival : `${rival}'s ${taking.from}`}`,
        }),
      ),
    )
  if (options.length === 0) return { state: said(state, `${NAME}: no Rival has a resource to steal`), continue: C.then(then) }
  if (options.length === 1) return performExtort(state, options[0]!)
  return { state, continue: C.ask(faction, options, `${NAME}: steal 1 resource from a Rival`) }
}

function performExtort(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const resource = action['resource'] as Resource
  const named = action['token'] as string | undefined
  const then = action['then'] as Action
  const taking = stealableResources(state, faction, rival).find((o) => o.resource === resource && o.token === named)
  const token = named ?? tokenOf(state, rival, resource)
  if (taking === undefined || token === undefined) throw new Error(`${faction} cannot steal ${resource} from ${rival}`)
  const stole = said(state, `${NAME}: ${faction} stole ${resource} from ${taking.from === undefined ? rival : `${rival}'s ${taking.from}`}`)
  // A card of the thief's with a place for stolen resources says where it goes (`stealInto`).
  const placed = state.hooks.stealInto?.(stole, faction, token, then)
  if (placed !== undefined) return placed
  const to = openSlots(stole.resources, slotsOf(stole, faction))[0] ?? ResourceSlot.overflow(faction)
  const next = { ...stole, resources: move(stole.resources, token, to) }
  return { state: next, continue: overflowThen(next, faction, then) }
}

/** This file's own action, or undefined for any other. */
export const perform = (state: GameState, action: Action): RuleResult | undefined =>
  action.type === 'campaign/extort' ? performExtort(state, action) : undefined
