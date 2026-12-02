/**
 * The campaign's rule module.
 *
 * It sits at the front of a campaign game's chain and takes two things from the base rules:
 * setup, and the check at the end of each chapter. Every other action falls through to the base
 * modules untouched, which is the whole of the "base turn loop" in slice 0.
 */

import { Continue as C, StartChapter, unhandled } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'

import {
  performArm,
  performCollect,
  performDemand,
  performEdicts,
  performEnforce,
  performExpel,
  performForgive,
  performImperialAction,
  performRequisition,
  performSwitch,
} from './edicts.js'
import {
  performCrises,
  performEventRoll,
  performFollowMain,
  performMirror,
  performMulligan,
  performRoundEnd,
} from './events.js'
import { escortAsk, performEscort } from './movement.js'
import { freeRaidAsk, isFreeRaid, performFreeRaid } from './raid.js'
import { CAMPAIGN_MODULE } from './state.js'
import {
  performEmpire,
  performFillFreeCities,
  performFreeCities,
  performNextPlacement,
  performPlace,
  performStart,
} from './setup.js'

export { CAMPAIGN_MODULE } from './state.js'

/** Act I is three chapters. Acts II and III are not built (docs/23 decision 3). */
export const ACT_ONE_CHAPTERS = 3

/**
 * The end of a chapter, in place of the base game's win check.
 *
 * The base check ends the game at a power threshold or after chapter five. An act has no power
 * threshold and Act I has three chapters, so both halves differ. Slice 0 stops the game where the
 * intermission will go and names the power leader, the way the base game's last chapter does.
 */
function performCheckAct(state: GameState): RuleResult {
  if (state.chapter < ACT_ONE_CHAPTERS) {
    return { state, continue: C.milestone('chapter end', StartChapter()) }
  }

  const leader = state.factions.reduce((a, b) =>
    (state.power[b] ?? 0) > (state.power[a] ?? 0) ? b : a,
  )
  const power = state.power[leader] ?? 0
  return {
    state: { ...state, isOver: true, winners: [leader] },
    continue: C.gameOver(
      [leader],
      `Act I ended after ${ACT_ONE_CHAPTERS} chapters; ${leader} leads with ${power} power. ` +
        'The campaign preview stops here',
    ),
  }
}

export const CampaignModule: RuleModule = {
  id: CAMPAIGN_MODULE,
  perform(state: GameState, action: Action): RuleResult {
    switch (action.type) {
      case 'setup/start':
        return performStart(state, action)
      case 'campaign/empire':
        return performEmpire(state)
      case 'campaign/free-cities':
        return performFreeCities(state)
      case 'campaign/place-next':
        return performNextPlacement(state)
      case 'campaign/place':
        return performPlace(
          state,
          action['faction'] as FactionId,
          action['system'] as SystemId,
          action['piece'] as 'City' | 'Starport',
        )
      case 'campaign/fill-free':
        return performFillFreeCities(state)
      case 'ambition/check-win':
        return performCheckAct(state)
      case 'action/move-ships':
      case 'action/move-more-go': {
        // A regent leaving Imperial ships behind is asked whether they come; else the base moves.
        const ask = escortAsk(state, action)
        return ask === undefined ? unhandled(state) : { state, continue: ask }
      }
      case 'campaign/escort':
        return performEscort(state, action)
      case 'battle/settle': {
        // Before a battle against the Free States settles, the raider may spend a key.
        const ask = freeRaidAsk(state, action)
        return ask === undefined ? unhandled(state) : { state, continue: ask }
      }
      case 'battle/raid-take':
        return isFreeRaid(action) ? performFreeRaid(state, action) : unhandled(state)
      // Event cards: the play, the mulligan that keeps them, and the event a round with one ends in.
      case 'turn/follow-main':
        return performFollowMain(state, action)
      case 'campaign/mirror':
        return performMirror(state, action)
      case 'turn/mulligan':
        return performMulligan(state, action)
      case 'round/end':
        return performRoundEnd(state, action)
      case 'campaign/event-roll':
        return performEventRoll(state, action)
      case 'campaign/crises':
        return performCrises(state, action)
      // The Edicts: the First Regent governs (`edicts.ts`).
      case 'campaign/edicts':
        return performEdicts(state, action)
      case 'campaign/policy-switch':
        return performSwitch(state, action)
      case 'campaign/policy-enforce':
        return performEnforce(state, action)
      case 'campaign/demand':
        return performDemand(state, action)
      case 'campaign/collect':
        return performCollect(state, action)
      case 'campaign/expel':
        return performExpel(state, action)
      case 'campaign/forgive':
        return performForgive(state, action)
      case 'campaign/imperial-action':
        return performImperialAction(state, action)
      case 'campaign/requisition':
        return performRequisition(state, action)
      case 'campaign/arm':
        return performArm(state, action)
      default:
        return unhandled(state)
    }
  },
}
