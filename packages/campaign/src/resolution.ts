/**
 * The Intermission's first step, Resolve Fate (campaign rulebook p28).
 *
 * "Each player resolves the Resolution card in their Fate Set for the current Act": one list of
 * steps if they completed their objective, another if they failed it. A player who failed also
 * loses Power equal to the space their objective marker stands on (p8, p28), below 0 if need be.
 *
 * Act I's Resolution card is the first of the two in each Fate Set (`fNN-04` for the Admiral).
 * Each fate's `resolve` (`fate-acts.ts`) says what its card does as effects, worked out from the
 * table as it stands when the act ends. What each says is kept in `CampaignState.resolutions`, a
 * card for each act, and logged. A side is applied only under rules that built its cards
 * (`resolutionApplies`, docs/27 section 2.1); otherwise only the Power is taken.
 *
 * The steps are this project's words for each card's, and the cards' text stays the rule.
 */

import type { FactionId, GameState } from '@arcs/engine'

import { applyEffects, describeEffect } from './effects.js'
import { actOf, fateActOf, resolutionApplies } from './fate-acts.js'
import { FATE, fateHeld, objectiveOf } from './fates.js'
import { campaignState, withCampaignState } from './state.js'
import type { Act, FateId, Resolution } from './state.js'

/**
 * One player's Resolve Fate: they resolve their Resolution card, and if they failed they lose the
 * Power their objective marker stands on, below 0 if need be: the rulebook's example (p28) takes
 * a player from 2 Power to -3. A fate with no objective marker has nothing to resolve: a fate
 * dealt inert for an act it is not built for has none (docs/24 section 7.1). The Intermission
 * resolves each player in turn order, a step each (`intermission.ts`).
 *
 * The card's side is applied whole, after the Power is taken, or not at all: a fate whose
 * carried cards are not built, or a game begun before they were, logs it as not applied.
 */
export function resolveFate(state: GameState, faction: FactionId): GameState {
  const fate = fateHeld(state, faction)
  const left = objectiveOf(state, faction)
  const record = fateActOf(state, faction)
  if (left === undefined || record?.resolve === undefined) return state
  const completed = left === 0
  const power = state.power[faction] ?? 0
  const effects = record.resolve(state, faction, completed)
  const steps = effects.map((e) => describeEffect(e, FATE[fate].name))
  const who = `${faction}, the ${FATE[fate].name}`
  const lost: GameState = {
    ...state,
    power: completed ? state.power : { ...state.power, [faction]: power - left },
    log: [
      ...state.log,
      completed ? `${who}, completed their objective` : `${who}, failed their objective by ${left} and lost ${left} Power`,
      ...steps.map((s) => `${faction}'s Resolution: ${s}`),
    ],
  }
  const act = actOf(state)
  const applied = resolutionApplies(fate, act, state.rulesVersion)
  const next = applied
    ? applyEffects(lost, faction, fate, effects)
    : { ...lost, log: [...lost.log, `${faction}'s Resolution: ${notApplied(fate, act)}`] }
  const resolution: Resolution = { act, fate, completed, short: left, powerLost: left, steps, applied }
  const resolutions = campaignState(state).resolutions
  return withCampaignState(next, { resolutions: { ...resolutions, [faction]: [...(resolutions[faction] ?? []), resolution] } })
}

/**
 * Why a fate's Resolution card for an act was not applied in a game: its cards are not built, or
 * the game began before they were.
 */
export function notApplied(fate: FateId, act: Act): string {
  return resolutionApplies(fate, act)
    ? 'not applied, as this game began before its cards were built'
    : 'not applied yet, as its cards are not built'
}

/**
 * A player's resolved Resolution card: the latest, or the one for `act`. Undefined before the act
 * has ended, and for an act their fate was inert in.
 */
export function resolutionOf(state: Pick<GameState, 'ext'>, faction: FactionId, act?: Act): Resolution | undefined {
  const all = campaignState(state).resolutions[faction] ?? []
  return act === undefined ? all.at(-1) : all.find((r) => r.act === act)
}
