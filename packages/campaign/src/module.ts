/**
 * The campaign's rule module.
 *
 * It sits at the front of a campaign game's chain and takes two things from the base rules:
 * setup, and the check at the end of each chapter. Every other action falls through to the base
 * modules untouched, which is the whole of the "base turn loop" in slice 0.
 */

import {
  BattleModule,
  Continue as C,
  StandardActionsModule,
  StartChapter,
  TurnModule,
  UNHANDLED,
  unhandled,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'

import {
  admiral,
  afterPlacing,
  afterTrophies,
  noteImperialAttack,
  performFoundries,
  performFoundry,
  withFoundries,
} from './admiral.js'
import {
  FOR_A_PRELUDE,
  FOR_A_RECOVER,
  advocateMoves,
  discardedItself,
  performRecover,
  recoverAsk,
  takesRecover,
} from './advocate.js'
import {
  buriesWhenDone,
  departEnvoys,
  isBlightLooms,
  isCampaignSong,
  performBloomDestroy,
  performBurySlot,
  performCouncil,
  performCouncilCrises,
  performCouncilEdicts,
  performCouncilResolve,
  performCouncilSteal,
  performCouncilStealDone,
  performCourtCrises,
  performCourtReport,
  performFiasco,
  performFiascoDiscard,
  performFreeCity,
  performIntrigue,
  performIntriguePlace,
  performSecureCouncil,
  performSecureIntrigue,
  performVoxDone,
  performVoxTrigger,
  performTakeLore,
  securesCouncil,
  securesIntrigue,
  takesLore,
} from './court.js'
import {
  performArm,
  performCollect,
  performDemand,
  performEdictReport,
  performEdicts,
  performEnforce,
  performExpel,
  performFirstRegent,
  performForgive,
  performImperialAction,
  performLeave,
  performRequisition,
  performSwitch,
} from './edicts.js'
import {
  performBlightCrisis,
  performCrises,
  performEventRoll,
  performFateCrises,
  performFollowMain,
  performMirror,
  performMulligan,
  performRoundEnd,
} from './events.js'
import {
  performAwaken,
  performGolemPlace,
  performGolemSpend,
  performHarvest,
  performRepair,
  performSeek,
  performWarrior,
  takesAwaken,
} from './caretaker.js'
import {
  offerImperialCount,
  performEscort,
  performImperialLeg,
  performImperialMove,
  performRegentMove,
  performRunOn,
  withImperialOnly,
} from './movement.js'
import { performDisciples, performTeach, takesTeach, teachAsk } from './believer.js'
import { dealNextFates, performChooseFate } from './choose-fate.js'
import { advance, advanceForChapterEnd, advanceForWins, performKeepFate } from './fates.js'
import { clearForNextAct, shiftInitiativeAndPower, unsettled } from './intermission.js'
import { resolveFates } from './resolution.js'
import { performParade, performParadeLeave, performParadePlace } from './founder.js'
import { performLeague, performLeagueGain } from './magnate.js'
import {
  afterInitiative,
  partisan,
  partisanCheckSeize,
  performPartisanSeize,
  performSpy,
  performSpyGive,
  performSpyReturn,
  takesSpy,
} from './partisan.js'
import { performStoneEnd, performStoneSpeakers, performStoneTake } from './stone-speakers.js'
import { freeRaidAsk, isFreeRaid, performFreeRaid } from './raid.js'
import { afterVolley, aloneAsk, endBattle, performTarget } from './regent-battle.js'
import { CAMPAIGN_MODULE, campaignState } from './state.js'
import { performEventContinue } from './steps.js'
import { bargainAsk, performBargain, performBargainInfluence, takesBargain } from './steward.js'
import {
  performAccept,
  performAdd,
  performCall,
  performCompose,
  performDeal,
  performDrop,
  performExport,
  performFloor,
  performForce,
  performNegotiate,
  performOffer,
  performOrder,
  performPass,
  performPetition,
  performPropose,
  performRefuse,
  performReturn,
  performRevive,
  performSettle,
  performSummitLeave,
  performUnadd,
} from './summit.js'
import {
  performConvene,
  performEmpire,
  performFillFreeCities,
  performFreeCities,
  performGovern,
  performNextPlacement,
  performPlace,
  performSeatPlayers,
  performStart,
  performTakeRegency,
} from './setup.js'

export { CAMPAIGN_MODULE } from './state.js'

/** Act I is three chapters. Acts II and III are not built (docs/23 decision 3). */
export const ACT_ONE_CHAPTERS = 3

/**
 * The end of a chapter, in place of the base game's win check.
 *
 * The base check ends the game at a power threshold or after chapter five. An act has no power
 * threshold and Act I has three chapters, so both halves differ. After the third comes the
 * Intermission: each fate is resolved (`resolution.ts`), then the table is cleared for the next act
 * (`intermission.ts`).
 */
function performCheckAct(scored: GameState): RuleResult {
  // The chapter has just been scored: each first place moves its winner's objective marker, and
  // then the objectives that read the map at the end of a chapter read it.
  const state = advanceForChapterEnd(advanceForWins(scored))
  if (state.chapter < ACT_ONE_CHAPTERS) {
    return { state, continue: C.milestone('chapter end', StartChapter()) }
  }
  return endAct(clearForNextAct(resolveFates(state)))
}

/**
 * The rest of the Intermission once the table is cleared: any player whose slots a returned city
 * covered arranges them, then the initiative and the Power shift, then each fate player chooses a
 * fate for Act II (`choose-fate.ts`).
 */
function endAct(cleared: GameState): RuleResult {
  const arrange = unsettled(cleared)
  if (arrange !== undefined) return { state: cleared, continue: arrange }
  return dealNextFates(shiftInitiativeAndPower(cleared), { type: 'campaign/act-over' })
}

/**
 * After the Intermission. Act II is not built, so the game stops here and names the act's leader,
 * the way the base game's last chapter does. The act's result is the Power before it was halved.
 */
function actOver(state: GameState): RuleResult {
  const { actPower } = campaignState(state)
  const leader = state.factions.reduce((a, b) => ((actPower[b] ?? 0) > (actPower[a] ?? 0) ? b : a))
  const power = actPower[leader] ?? 0
  return {
    state: { ...state, isOver: true, winners: [leader] },
    continue: C.gameOver(
      [leader],
      `Act I ended after ${ACT_ONE_CHAPTERS} chapters; ${leader} leads with ${power} power. ` +
        'The campaign preview stops here',
    ),
  }
}

/** A campaign rule's result, or the base rules' when the campaign has nothing to add. */
function orBase(state: GameState, action: Action, result: RuleResult): RuleResult {
  return result.continue === UNHANDLED ? TurnModule.perform(state, action) : result
}

/** The Advocate's objective, moved after the action that moves it, while they have Guild Overseers. */
function afterAdvocate(result: RuleResult, action: Action, by: number, why: string): RuleResult {
  const faction = action['faction'] as FactionId
  if (!advocateMoves(result.state, faction)) return result
  return { ...result, state: advance(result.state, faction, by, why) }
}

export const CampaignModule: RuleModule = {
  id: CAMPAIGN_MODULE,
  perform(state: GameState, action: Action): RuleResult {
    switch (action.type) {
      case 'setup/start':
        return performStart(state, action)
      case 'campaign/keep-fate':
        return performKeepFate(state, action)
      case 'campaign/empire':
        return performEmpire(state)
      case 'campaign/free-cities':
        return performFreeCities(state)
      case 'campaign/convene':
        return performConvene(state)
      case 'campaign/govern':
        return performGovern(state)
      case 'campaign/players':
        return performSeatPlayers(state)
      case 'campaign/take-regency':
        return performTakeRegency(state)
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
      case 'campaign/intermission-settle':
        return endAct(state)
      case 'campaign/choose-fate':
        return performChooseFate(state, action)
      case 'campaign/act-over':
        return actOver(state)
      case 'action/move-ships':
      case 'action/move-more-go': {
        // Imperial ships moved alone by Imperial Officers' holder go on by a leg of their own.
        const leg = performImperialLeg(state, action)
        if (leg !== undefined) return leg
        // A regent leaving Imperial ships behind is asked whether they come; else the base moves.
        return performRegentMove(state, action) ?? unhandled(state)
      }
      // A regent's catapult run names the Imperial ships still with it to each leg (`movement.ts`).
      case 'action/move-more':
        return performRunOn(state, action) ?? unhandled(state)
      case 'campaign/escort':
        return performEscort(state, action)
      // Imperial Officers' holder may move Imperial ships with none of their own (`movement.ts`).
      case 'action/move-pick':
        return withImperialOnly(state, action, StandardActionsModule.perform(state, action))
      case 'campaign/imperial-pick':
        return offerImperialCount(state, action)
      case 'campaign/imperial-move':
        return performImperialMove(state, action)
      // A regent beside Imperial ships attacks with them or alone, for that battle (`regent-battle.ts`).
      case 'battle/system': {
        const ask = aloneAsk(state, action)
        return ask === undefined ? unhandled(state) : { state, continue: ask }
      }
      case 'battle/target':
        return performTarget(state, action)
      case 'battle/finish':
        return afterVolley(state, action)
      case 'battle/cancel':
        return endBattle(state, action)
      case 'battle/settle': {
        // Before a battle against the Free States settles, the raider may spend a key.
        const ask = freeRaidAsk(state, action)
        return ask === undefined ? endBattle(state, action) : { state, continue: ask }
      }
      case 'battle/raid-take':
        return isFreeRaid(action) ? performFreeRaid(state, action) : unhandled(state)
      // The Admiral's objective counts the Trophies of a battle they attack with Imperial ships in
      // (`admiral.ts`): whether they do is read as the dice are rolled, and counted at each hit.
      case 'battle/roll':
        if (admiral(state) === undefined) return unhandled(state)
        return BattleModule.perform(noteImperialAttack(state, action), action)
      case 'battle/hit':
        if (admiral(state) === undefined) return unhandled(state)
        return afterTrophies(state, action, BattleModule.perform(state, action), advance)
      // Event cards: the play, the mulligan that keeps them, and the event a round with one ends in.
      case 'turn/follow-main':
        return performFollowMain(state, action)
      case 'campaign/mirror':
        return performMirror(state, action)
      case 'turn/mulligan':
        return performMulligan(state, action)
      // A round's end and a pass may move the initiative marker, which the Partisan's objective
      // counts (`partisan.ts`). Without a Partisan, both are as they were.
      case 'round/end':
        if (partisan(state) === undefined) return performRoundEnd(state, action)
        return afterInitiative(state, orBase(state, action, performRoundEnd(state, action)), advance)
      case 'turn/pass':
        if (partisan(state) === undefined) return unhandled(state)
        return afterInitiative(state, TurnModule.perform(state, action), advance)
      case 'campaign/event-roll':
        return performEventRoll(state, action)
      case 'campaign/crises':
        return performCrises(state, action)
      // The event's stops: the dice, each Blight, Fate and Court Crisis (`steps.ts`).
      case 'campaign/blight-crisis':
        return performBlightCrisis(state, action)
      case 'campaign/fate-crises':
        return performFateCrises(state, action)
      case 'campaign/court-report':
        return performCourtReport(state, action)
      case 'campaign/event-continue':
        return performEventContinue(state, action)
      // The Edicts: the First Regent governs (`edicts.ts`).
      case 'campaign/edicts':
        // At two players Guild Envoys Depart is in force too, and resolves first. With the Admiral
        // in play, Use Imperial Foundries resolves last (`admiral.ts`).
        return performEdicts(departEnvoys(state), { ...action, then: withFoundries(state, action['then'] as Action) })
      case 'campaign/foundries':
        return performFoundries(state, action)
      // Imperial ships placed, which the Admiral's objective counts (`admiral.ts`).
      case 'campaign/foundry':
        return afterPlacing(state, performFoundry(state, action), advance)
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
      // Leaving the Empire, and the First Regent tile given on by the one who left (`edicts.ts`).
      case 'campaign/leave-empire':
        return performLeave(state, action)
      case 'campaign/first-regent':
        return performFirstRegent(state, action)
      case 'campaign/imperial-action':
        return performImperialAction(state, action)
      case 'campaign/edict-report':
        return performEdictReport(state, action)
      case 'campaign/requisition':
        return afterPlacing(state, performRequisition(state, action), advance)
      case 'campaign/arm':
        return performArm(state, action)
      // The Court: the Imperial Council, the Court Crises and the campaign's Vox cards (`court.ts`).
      case 'action/secure':
        if (securesCouncil(action)) return performSecureCouncil(state, action)
        if (securesIntrigue(state, action)) return performSecureIntrigue(state, action)
        if (takesLore(state, action)) return performTakeLore(state, action)
        return unhandled(state)
      case 'action/ransack': {
        // The Council may be ransacked while In Session, as a secure, and a lore card out of the
        // Court like any other, and is lore all the same. The agents ransacked are Trophies, which
        // the Admiral's objective may count (`admiral.ts`).
        if (securesCouncil(action)) {
          return afterTrophies(state, action, performSecureCouncil(state, action), advance)
        }
        const lore = takesLore(state, action)
        if (!lore && admiral(state) === undefined) return unhandled(state)
        const result = lore ? performTakeLore(state, action) : StandardActionsModule.perform(state, action)
        return afterTrophies(state, action, result, advance)
      }
      // The Steward's Dealmakers (`steward.ts`), the Advocate's Guild Investigators (`advocate.ts`),
      // the Caretaker's Golem Beacon, the Partisan's Informants and the Believer's Spreading the Faith.
      case 'action/guild-alt':
        if (takesBargain(action)) return { state, continue: bargainAsk(state, action) }
        if (takesRecover(action)) return { state, continue: recoverAsk(state, action) }
        if (takesAwaken(action)) return performAwaken(state, action)
        if (takesSpy(action)) return performSpy(state, action)
        if (takesTeach(action)) return { state, continue: teachAsk(state, action) }
        return unhandled(state)
      // The Believer's Spreading the Faith (`believer.ts`).
      case 'campaign/teach':
        return performTeach(state, action)
      case 'campaign/disciples':
        return performDisciples(state, action)
      case 'campaign/recover':
        return afterAdvocate(performRecover(state, action), action, FOR_A_RECOVER, 'Recover')
      // A Guild card's Prelude action that discards the card, which the Advocate's objective counts.
      case 'turn/prelude-guild':
      case 'turn/lattice-seize': {
        if (!advocateMoves(state, action['faction'] as FactionId)) return unhandled(state)
        const result = TurnModule.perform(state, action)
        if (!discardedItself(state, result.state, action)) return result
        return afterAdvocate(result, action, FOR_A_PRELUDE, 'a Guild card that discarded itself')
      }
      // The Caretaker's Golems (`caretaker.ts`): spending one in a Prelude, its action, and where
      // a spent or discarded one goes.
      case 'campaign/golem-spend':
        return performGolemSpend(state, action, advance)
      case 'campaign/golem-warrior':
        return performWarrior(state, action)
      case 'campaign/golem-repair':
        return performRepair(state, action)
      case 'campaign/golem-seek':
        return performSeek(state, action)
      case 'campaign/golem-harvest':
        return performHarvest(state, action)
      case 'campaign/golem-place':
        return performGolemPlace(state, action)
      case 'campaign/bargain':
        return performBargain(state, action)
      case 'campaign/bargain-influence':
        return performBargainInfluence(state, action)
      // The Founder's Parade Fleets, which the declare hook leads to (`founder.ts`).
      case 'campaign/parade':
        return performParade(state, action)
      case 'campaign/parade-place':
        return performParadePlace(state, action)
      case 'campaign/parade-leave':
        return performParadeLeave(state, action)
      // The Caretaker's Stone-Speakers, which the declare hook leads to (`stone-speakers.ts`).
      // The Partisan's Informants and Partisan Seizing (`partisan.ts`).
      case 'campaign/spy-give':
        return performSpyGive(state, action)
      case 'campaign/spy-return':
        return performSpyReturn(state, action)
      case 'turn/check-seize':
        return partisanCheckSeize(state, action) ?? unhandled(state)
      case 'campaign/partisan-seize':
        return performPartisanSeize(state, action)
      case 'campaign/stone-speakers':
        return performStoneSpeakers(state, action)
      case 'campaign/stone-end':
        return performStoneEnd(state, action)
      case 'campaign/stone-take':
        return performStoneTake(state, action)
      // The Magnate's Merchant League, which the declare hook leads to (`magnate.ts`).
      case 'campaign/league':
        return performLeague(state, action)
      case 'campaign/league-gain':
        return performLeagueGain(state, action)
      case 'campaign/council':
        return performCouncil(state, action)
      case 'campaign/council-resolve':
        return performCouncilResolve(state, action)
      // Summits: the call, the Call to Order and the Negotiations (`summit.ts`).
      case 'campaign/summit-offer':
        return performOffer(state, action)
      case 'campaign/summit-call':
        return performCall(state, action)
      case 'campaign/summit-order':
        return performOrder(state, action)
      case 'campaign/summit-return':
        return performReturn(state, action)
      case 'campaign/summit-force':
        return performForce(state, action)
      case 'campaign/summit-petition':
        return performPetition(state, action)
      case 'campaign/summit-leave':
        return performSummitLeave(state, action)
      case 'campaign/summit-revive':
        return performRevive(state, action)
      case 'campaign/summit-negotiate':
        return performNegotiate(state, action)
      case 'campaign/summit-floor':
        return performFloor(state, action)
      case 'campaign/summit-export':
        return performExport(state, action)
      case 'campaign/summit-pass':
        return performPass(state, action)
      case 'campaign/summit-deal':
        return performDeal(state, action)
      case 'campaign/summit-compose':
        return performCompose(state, action)
      case 'campaign/summit-add':
        return performAdd(state, action)
      case 'campaign/summit-unadd':
        return performUnadd(state, action)
      case 'campaign/summit-drop':
        return performDrop(state, action)
      case 'campaign/summit-propose':
        return performPropose(state, action)
      case 'campaign/summit-accept':
        return performAccept(state, action)
      case 'campaign/summit-refuse':
        return performRefuse(state, action)
      case 'campaign/summit-settle':
        return performSettle(state, action)
      case 'campaign/council-steal':
        return performCouncilSteal(state, action)
      case 'campaign/council-steal-done':
        return performCouncilStealDone(state, action)
      case 'campaign/council-crises':
        return performCouncilCrises(state, action)
      case 'campaign/council-edicts':
        return performCouncilEdicts(state, action)
      case 'campaign/court-crises':
        return performCourtCrises(state, action)
      case 'campaign/bury-slot':
        return performBurySlot(state, action)
      case 'campaign/fiasco':
        return performFiasco(state, action)
      case 'campaign/fiasco-discard':
        return performFiascoDiscard(state, action)
      case 'campaign/intrigue':
        return performIntrigue(state, action)
      case 'campaign/intrigue-place':
        return performIntriguePlace(state, action)
      // Four of the base Vox steps, taken only for the campaign's own cards.
      case 'vox/trigger':
        return performVoxTrigger(state, action) ?? unhandled(state)
      case 'vox/free-city':
        return isCampaignSong(action) ? performFreeCity(state, action) : unhandled(state)
      case 'vox/uprising':
        return isBlightLooms(action) ? performBloomDestroy(state, action) : unhandled(state)
      case 'vox/done':
        return buriesWhenDone(action) ? performVoxDone(state, action) : unhandled(state)
      default:
        return unhandled(state)
    }
  },
}
