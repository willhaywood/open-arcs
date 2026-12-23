/**
 * The Captives a player keeps as a scored Tyrant returns the rest, by the two cards that say so:
 *
 *   - Vow of Survival, 1 for each Bunker on the map (`survivalist.ts`).
 *   - Happy Hosts, 1 for each Banner its holder controls or nobody does (`happy-hosts.ts`).
 *
 * A player with both keeps for each. As many are kept as may be, since a Captive is worth having,
 * and any Captive may be: an agent, a ship, or a resource Green Vault put there. Which ones is the
 * holder's to say where it is a choice, before the scoring, as the base rules send the rest back
 * inside it.
 */

import { Continue as C, HAPPY_HOSTS, VOW_OF_SURVIVAL, courtCard, findLore, hasGuild, hasLore } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, RuleResult } from '@arcs/engine'

import { hostingBanners } from './happy-hosts.js'
import { campaignState, withCampaignState } from './state.js'
import { bunkerPlanets, captiveAnswers, captiveName, captivesOf, kindsOf } from './survivalist.js'

/** The cards a player keeps Captives by, and how many they come to. Undefined for a player with neither. */
function allowance(state: GameState, faction: FactionId): { readonly by: string; readonly n: number } | undefined {
  const cards = [
    ...(hasLore(state, faction, VOW_OF_SURVIVAL) ? [{ name: findLore(VOW_OF_SURVIVAL)!.name, n: bunkerPlanets(state).length }] : []),
    ...(hasGuild(state, faction, HAPPY_HOSTS) ? [{ name: courtCard(HAPPY_HOSTS).name, n: hostingBanners(state, faction) }] : []),
  ]
  if (cards.length === 0) return undefined
  return { by: cards.map((c) => c.name).join(' and '), n: cards.reduce((sum, c) => sum + c.n, 0) }
}

/** The card or cards a player keeps Captives by, by name, or undefined for a player with neither. */
export const keepsBy = (state: GameState, faction: FactionId): string | undefined => allowance(state, faction)?.by

/** The Captives a player has picked to keep, how many more they may, and those left to pick from. */
function keeping(
  state: GameState,
  faction: FactionId,
): { by: string; picked: readonly string[]; more: number; rest: readonly string[] } | undefined {
  const allowed = allowance(state, faction)
  if (allowed === undefined) return undefined
  const held = captivesOf(state, faction)
  const picked = (campaignState(state).captivesKept ?? []).filter((id) => held.includes(id))
  return {
    by: allowed.by,
    picked,
    more: Math.min(allowed.n, held.length) - picked.length,
    rest: held.filter((id) => !picked.includes(id)),
  }
}

/**
 * For the `keepsCaptives` hook: those picked before the scoring, and where that left nothing to
 * pick, the first of the rest.
 */
export function keptCaptives(state: GameState, faction: FactionId): readonly string[] | undefined {
  const kept = keeping(state, faction)
  return kept === undefined ? undefined : [...kept.picked, ...kept.rest.slice(0, kept.more)]
}

/**
 * As scoring begins, with Tyrant to be scored: which Captives a player keeps, one at a time, while
 * there is a choice to make. Each such player in turn order. `scoring` is the scoring, which each
 * answer goes back to.
 */
export function keepAsk(state: GameState, scoring: Action): Continue | undefined {
  if (!state.declared.some((d) => d.ambition === 'Tyrant')) return undefined
  for (const faction of state.initiativeOrder) {
    const kept = keeping(state, faction)
    if (kept === undefined) continue
    const { by, picked, more, rest } = kept
    const kinds = kindsOf(rest)
    if (more <= 0 || rest.length <= more || kinds.length === 1) continue
    return C.ask(
      faction,
      captiveAnswers(kinds, 'Keep', { type: 'campaign/keep-captive', faction, more, then: scoring }),
      `${by}: Tyrant is about to be scored. Keep ${more}${picked.length > 0 ? ' more' : ''} of your Captives`,
    )
  }
  return undefined
}

function performKeep(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const captive = action['captive'] as string
  const kept = keeping(state, faction)
  if (kept === undefined || kept.more <= 0 || !kept.rest.includes(captive)) throw new Error(`${faction} may not keep ${captive}`)
  const next: GameState = {
    ...state,
    log: [...state.log, `${faction} will keep ${captiveName(captive)} in their Captives (${kept.by})`],
  }
  const captivesKept = [...(campaignState(state).captivesKept ?? []), captive]
  return { state: withCampaignState(next, { captivesKept }), continue: C.then(action['then'] as Action) }
}

/** The chapter is scored: what was picked is forgotten. */
export const forgetKept = (state: GameState): GameState =>
  campaignState(state).captivesKept === undefined ? state : withCampaignState(state, { captivesKept: undefined })

/** This file's own action, or undefined for any other. */
export const perform = (state: GameState, action: Action): RuleResult | undefined =>
  action.type === 'campaign/keep-captive' ? performKeep(state, action) : undefined
