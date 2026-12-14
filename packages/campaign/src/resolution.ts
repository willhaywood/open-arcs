/**
 * The Intermission's first step, Resolve Fate (campaign rulebook p28).
 *
 * "Each player resolves the Resolution card in their Fate Set for the current Act": one list of
 * steps if they completed their objective, another if they failed it. A player who failed also
 * loses Power equal to the space their objective marker stands on (p8, p28), below 0 if need be.
 *
 * Act I's Resolution card is the first of the two in each Fate Set (`fNN-04` for the Admiral).
 * Each fate's `resolve` (`fate-acts.ts`) says what its card does as effects, worked out from the
 * table as it stands when the act ends. Most of the cards they move are Act II's, which is not
 * built, so none is applied yet: what each says is kept in `CampaignState.resolutions` and
 * logged, and only the Power is taken.
 *
 * The steps are this project's words for each card's, and the cards' text stays the rule.
 */

import type { FactionId, GameState } from '@arcs/engine'

import { describeEffect } from './effects.js'
import { actOf, fateAct } from './fate-acts.js'
import { FATE, fateHeld, objectiveOf } from './fates.js'
import { campaignState, withCampaignState } from './state.js'
import type { Resolution } from './state.js'

/**
 * Resolve Fate: each player, in turn order, resolves their Resolution card, and a player who
 * failed loses the Power their objective marker stands on, below 0 if need be: the rulebook's
 * example (p28) takes a player from 2 Power to -3. A fate with no objective marker has nothing to
 * resolve: none does yet, and an unbuilt fate dealt for a later act will not (docs/24 section 7.1).
 */
export function resolveFates(state: GameState): GameState {
  let next = state
  const resolutions: Partial<Record<FactionId, Resolution>> = {}
  for (const faction of state.factions) {
    const fate = fateHeld(state, faction)
    const left = objectiveOf(state, faction)
    if (left === undefined) continue
    const completed = left === 0
    const power = next.power[faction] ?? 0
    const effects = fateAct(fate, actOf(state)).resolve(state, faction, completed)
    const resolution: Resolution = {
      fate,
      completed,
      short: left,
      powerLost: left,
      steps: effects.map((e) => describeEffect(e, FATE[fate].name)),
    }
    resolutions[faction] = resolution
    const who = `${faction}, the ${FATE[fate].name}`
    next = {
      ...next,
      power: completed ? next.power : { ...next.power, [faction]: power - resolution.powerLost },
      log: [
        ...next.log,
        completed
          ? `${who}, completed their objective`
          : `${who}, failed their objective by ${left} and lost ${resolution.powerLost} Power`,
        ...resolution.steps.map((s) => `${faction}'s Resolution: ${s}`),
      ],
    }
  }
  return withCampaignState(next, { resolutions })
}

/** A player's resolved Resolution card, once the act has ended. */
export function resolutionOf(state: Pick<GameState, 'ext'>, faction: FactionId): Resolution | undefined {
  return campaignState(state).resolutions[faction]
}
