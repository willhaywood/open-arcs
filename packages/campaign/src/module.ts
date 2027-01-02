/**
 * The campaign's rule module.
 *
 * It sits at the front of a campaign game's chain and takes two things from the base rules:
 * setup, and the check at the end of each chapter. Every other action falls through to the base
 * modules untouched, which is the whole of the "base turn loop" in slice 0.
 */

import {
  AmbitionsModule,
  BACK,
  BattleModule,
  Continue as C,
  SOWER_OF_DIVISION,
  StandardActionsModule,
  StartChapter,
  TurnModule,
  UNHANDLED,
  hasLore,
  isCancelable,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleModule, RuleResult, SystemId } from '@arcs/engine'

import {
  admiral,
  afterPlacing,
  afterTrophies,
  noteImperialAttack,
  performFoundries,
  performFoundry,
} from './admiral.js'
import { afterOutlawTrophies, performCommandChaos } from './command-chaos.js'
import {
  FOR_A_PRELUDE,
  FOR_A_RECOVER,
  advocateMoves,
  discardedItself,
  performRecover,
  recoverAsk,
  takesRecover,
} from './advocate.js'
import { performAdvocateGive, performAdvocateKeep, performAdvocateName, performAdvocatesDemand } from './advocates-demand.js'
import { perform as performBlightCards, reapAsk, takesReap } from './blight-cards.js'
import { hungerReturn, perform as performBlightHunger, performAnger, takesAnger } from './blight-hunger.js'
import { perform as performBlightSpeaker, spawnAsk, takesSpawn } from './blight-speaker.js'
import { perform as performFlagshipResettle } from './flagship-resettle.js'
import { perform as performFlagship } from './flagship.js'
import {
  FLAGSHIP_MOVE,
  alongAsk,
  offerFlagshipAlone,
  perform as performFlagshipMoves,
  performFlagshipMove,
  withFlagshipOnly,
} from './flagship-move.js'
import {
  buriesWhenDone,
  departEnvoys,
  isBlightLooms,
  isCampaignSong,
  performBloomDestroy,
  performBuryAttached,
  performBurySlot,
  performCouncil,
  performCouncilCrises,
  performCouncilEdicts,
  performCouncilResolve,
  performCouncilSteal,
  performCouncilStealDone,
  performCourtCrises,
  performCourtReport,
  performStormsCrisis,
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
import { performEdicts } from './edict-order.js'
import {
  performArm,
  performCollect,
  performDemand,
  performEdictReport,
  performEnforce,
  performExpel,
  performFirstRegent,
  performForgive,
  performImperialAction,
  performImperialReach,
  performLeave,
  performProvide,
  performProvided,
  performRequisition,
  performSwitch,
} from './edicts.js'
import {
  performBlightCrisis,
  performCrises,
  performEventReroll,
  performEventRoll,
  performFateCrises,
  performFateReport,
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
  settleGolems,
  takesAwaken,
  withLaunchCancel,
} from './caretaker.js'
import {
  offerImperialCount,
  performEscort,
  performImperialLeg,
  performImperialMove,
  performOwnMove,
  performRegentMove,
  performRunOn,
  sprintRun,
  withImperialOnly,
} from './movement.js'
import { performDisciples, performTeach, takesTeach, teachAsk } from './believer.js'
import { performDoctrine, performSetDoctrine, performSetLayDoctrine } from './doctrine.js'
import { breaksFaith, noteFaithBroken, perform as performGuideTheFlock, settleFaithBroken } from './guide-the-flock.js'
import { performMonopolies } from './monopolies.js'
import { perform as performOverlord } from './overlord.js'
import { perform as performRedeemer } from './redeemer.js'
import { perform as performConspirator, revealConspiracies, withGuess, withOwnRefill } from './conspirator.js'
import { deadReturn, perform as performGateWraith, throughPassages } from './gate-wraith.js'
import { perform as performGuardian } from './guardian.js'
import {
  hitsBlight,
  noteBlightHarmed,
  perform as performNaturalist,
  performSeed,
  settleBlightHarmed,
  takesSeed,
} from './naturalist.js'
import {
  breaksBunker,
  crisesBegun,
  crisisResolved,
  noteBunkerBroken,
  perform as performSurvivalist,
  settleBunkerBroken,
} from './survivalist.js'
import { chooseGrandAmbitions, scoreGrandAmbitions } from './grand-ambitions.js'
import { perform as performHappyHosts, performHosting } from './happy-hosts.js'
import { arbiterAsk, perform as performJudge } from './judge.js'
import { forgetKept, keepAsk, perform as performKeptCaptives } from './kept-captives.js'
import { answerGrand, perform as performConsumeLore } from './consume-lore.js'
import { perform as performGolemWorship } from './golem-worship.js'
import { perform as performEconomy } from './economy.js'
import { perform as performExtortion } from './extortion.js'
import { perform as performNonviolence } from './nonviolence.js'
import { ceasefireAsk, perform as performCeasefires } from './ceasefires.js'
import { afterInsiders, perform as performInsiders } from './council-insiders.js'
import { perform as performImperialSponsor } from './imperial-sponsor.js'
import { isNavyCluster, performNavyCluster, perform as performNavyReprisal } from './navy-reprisal.js'
import { perform as performPeacefulReach } from './peaceful-reach.js'
import { performSecureStorms, perform as performPassageStorms, securesStorms, withStorms } from './passage-storms.js'
import {
  judgesAsk,
  offerJudgesRun,
  perform as performJudgesMoves,
  performJudgesLeg,
  runOnWithJudges,
  withJudgesOnly,
} from './chosen-move.js'
import { beforeSecure, disgraceByAttack, perform as performCommonwealth, scoreCommonwealth } from './commonwealth.js'
import { perform as performFreedom, revoltAsk, takesRevolt } from './freedom-for-all.js'
import { endCampaign, finalObjectiveWinner } from './campaign-end.js'
import { performChooseFate } from './choose-fate.js'
import { actOf, fateActOf, overseersSearch } from './fate-acts.js'
import {
  advance,
  advanceAtScoring,
  advanceBeforeScoring,
  advanceForChapterEnd,
  advanceForWins,
  performKeepFate,
  setBack,
} from './fates.js'
import {
  beginIntermission,
  performClear,
  performFleet,
  performFleetPlace,
  performResolveFate,
  performSettleSlots,
} from './intermission.js'
import { performFreeBuild, performParade, performParadeLeave, performParadePlace } from './founder.js'
import { performUnstableRepair } from './unstable.js'
import {
  LIAISON_GAIN,
  afterOverseers,
  liaisonBack,
  performLiaison,
  performLiaisonAttach,
  performLiaisonGain,
  performLiaisonTake,
  performOverseers,
  performOverseersTake,
  performStruggle,
  performStruggleGive,
  withLiaisonGain,
} from './liaisons.js'
import { performLesserRegent, performLesserRegentDeclare, performTaxCollectors, taxCollectorsAsk } from './steward-cards.js'
import {
  isDefectorsCluster,
  performDefectorsCluster,
  performDefectorsDispose,
  performDefectorsReplace,
  performRogueAdmirals,
  performRogueAdmiralsPlace,
} from './admiral-cards.js'
import { performPlaceBy, performPlaceDiscard, returnPlaced } from './young-light.js'
import {
  chapterMarkers,
  performActAmbitions,
  performActArrange,
  performActBlight,
  performActOver,
  performActSetup,
  performFateSetUp,
} from './next-act.js'
import { performLeague, performLeagueGain } from './magnate.js'
import { perform as performHegemon, songAsk, takesSong } from './hegemon.js'
import { perform as performLibrarians, withLibrarians } from './librarians.js'
import { FOR_A_PSIONIC_SPENT, perform as performPacifist, spreadsEmpathy, wellGains, wellReturns } from './pacifist.js'
import { perform as performPathfinder } from './pathfinder.js'
import { perform as performPilgrims } from './pilgrims.js'
import { perform as performSeekThePortal } from './seek-the-portal.js'
import { havenDeclared, lastGuesses, noteHoard, perform as performHaven } from './haven.js'
import { hoardBack, perform as performPirate } from './pirate.js'
import { noteStolen, perform as performRumors, rumorAfterRaid } from './rumors.js'
import { perform as performPeacekeeper } from './peacekeeper.js'
import {
  performPolicyLeave,
  performQuorum,
  performQuorumAction,
  performQuorumPass,
  performQuorumPolicy,
} from './quorum.js'
import { perform as performReplenish } from './replenish.js'
import {
  hammerAsk,
  perform as performPlanetBreaker,
  prepareAsk,
  resettleAsk,
  startBreak,
  takesBreak,
  takesHammer,
  takesPrepare,
  takesResettle,
} from './planet-breaker.js'
import { perform as performGuildmasters } from './guildmasters.js'
import { eaterStays, performSecureEater, perform as performPlanetEater, rollForEater, securesEater } from './planet-eater.js'
import {
  afterInitiative,
  afterPass,
  partisan,
  partisanCheckSeize,
  performPartisanSeize,
  performSpy,
  performSpyGive,
  performSpyReturn,
  rightMarker,
  takesSpy,
} from './partisan.js'
import { afterCardPlayed, performHeroClear, performPeoplesHero } from './peoples-hero.js'
import { afterSurpassed, perform as performSower } from './sower.js'
import { perform as performTerror } from './terror.js'
import { performStoneEnd, performStoneMore, performStoneSpeakers, performStoneTake } from './stone-speakers.js'
import { freeRaidAsk, isFreeRaid, performFreeRaid } from './raid.js'
import { afterVolley, aloneAsk, endBattle, performTarget } from './regent-battle.js'
import { claimAsk, finishFeudal, noteFeudal, perform as performWarden, takesClaim } from './warden.js'
import { finishHarm, performMartyr } from './harm.js'
import { levyAsk, perform as performWardenCards, takesLevy } from './warden-cards.js'
import { influenceEmpty, lordTakes, perform as performFeudalCourts } from './feudal-courts.js'
import { CAMPAIGN_MODULE, CHAPTERS_IN_ACT } from './state.js'
import { performEventContinue } from './steps.js'
import { bargainAsk, performBargain, performBargainInfluence, takesBargain } from './steward.js'
import {
  performAccept,
  performAdd,
  performAllow,
  performCall,
  performCompose,
  performConsent,
  performDeal,
  performDone,
  performDrop,
  performBring,
  performBroker,
  performBrokerAnswer,
  performBrokerAsk,
  performBrokerDrop,
  performExport,
  performFloor,
  performForbid,
  performForgiveOutrage,
  performForce,
  performLeaveOut,
  performNegotiate,
  performOffer,
  performPardon,
  performOrder,
  performPass,
  performPetition,
  performPropose,
  performRefuse,
  performReturn,
  performRevive,
  performSettle,
  performStay,
  performSummitLeave,
  performUnadd,
  performWithhold,
} from './summit.js'
import { blightAsk, offerBlightAlone, perform as performBlightMoves, withBlightOnly } from './blight-move.js'
import {
  offerWitnessesAlone,
  perform as performWitnessMoves,
  performWithWitnesses,
  runOnWithWitnesses,
  withWitnessesOnly,
  witnessAsk,
} from './witness-move.js'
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

/** Act I is three chapters (`CHAPTERS_IN_ACT`). */
export const ACT_ONE_CHAPTERS = CHAPTERS_IN_ACT[1]

/**
 * The end of a chapter, in place of the base game's win check.
 *
 * The base check ends the game at a power threshold or after chapter five. An act has no power
 * threshold, and is three chapters, three or four by act, so both halves differ. After the act's
 * last comes the Intermission, a step at a time (`intermission.ts`), and then the next act's setup
 * or the game's end (`next-act.ts`). After Act III's last the campaign ends (`campaign-end.ts`),
 * and so it does at any chapter's end in Act III that completes a final objective.
 */
function performCheckAct(scored: GameState): RuleResult {
  // First, as Act III ends, each Rival of the Pirate may guess their Haven (`haven.ts`). It comes
  // back here once that is settled.
  const guesses = lastGuesses(scored)
  if (guesses !== undefined) return guesses
  // The chapter has just been scored: each first place moves its winner's objective marker, and
  // then the objectives that read the map at the end of a chapter read it.
  const state = advanceForChapterEnd(advanceForWins(scored))
  const act = actOf(state)
  if (act === 3 && finalObjectiveWinner(state) !== undefined) return endCampaign(state)
  if (state.chapter < CHAPTERS_IN_ACT[act]) {
    return { state, continue: C.milestone('chapter end', StartChapter()) }
  }
  return act === 3 ? endCampaign(state) : beginIntermission(state)
}

/**
 * What a fate does once the chapter is scored, in Act III (`FateAct.afterScoring`), and then what
 * the scoring goes on to. The Redeemer and the Magnate have such a step, taken in turn order. It is
 * in the scoring's own action, so nobody rearranges their resources before it, and the second is in
 * the action that ends the first (`thenAfterScoring`).
 */
function afterScoring(scored: RuleResult): RuleResult {
  const { state, continue: next } = scored
  const factions = state.initiativeOrder.filter((f) => fateActOf(state, f)?.afterScoring !== undefined)
  return next.kind === 'then' ? takeAfterScoring(state, factions, next.action) : scored
}

const AFTER_SCORING = 'campaign/after-scoring'

function takeAfterScoring(state: GameState, factions: readonly FactionId[], then: Action): RuleResult {
  const [faction, ...rest] = factions
  if (faction === undefined) return { state, continue: C.then(then) }
  const after = rest.length === 0 ? then : { type: AFTER_SCORING, factions: rest, then }
  return thenAfterScoring(fateActOf(state, faction)!.afterScoring!(state, faction, after))
}

/** A result that goes on to the next fate's step after the scoring, with that step taken. */
function thenAfterScoring(result: RuleResult): RuleResult {
  const { state, continue: next } = result
  if (next.kind !== 'then' || next.action.type !== AFTER_SCORING) return result
  return takeAfterScoring(state, next.action['factions'] as readonly FactionId[], next.action['then'] as Action)
}

/**
 * What a scoring goes on to, its declared ambitions scored and the grand ambitions that are tests
 * paid (docs/30 section 4.5). The grand ambitions a player chooses to fulfill are asked, one
 * question at a time, and paid. Then the pieces on Blight Hunger come back, now that every ambition
 * is scored (`blight-hunger.ts`), and the ships on The Dead Live (`gate-wraith.ts`), and a fate may
 * have more to do. With nobody to ask, all of it is in the scoring's own action.
 */
function afterAmbitions(scored: RuleResult): RuleResult {
  const { state, continue: next } = scored
  if (next.kind !== 'then') throw new Error('a scoring goes on to a step')
  const chosen = chooseGrandAmbitions(state, next.action)
  if (chosen.asks !== undefined) return { state: chosen.state, continue: chosen.asks }
  return afterScoring({ ...scored, state: deadReturn(hungerReturn(chosen.state)) })
}

/**
 * The Caretaker answered: the next question, or what the scoring goes on to. A Golem that was on a
 * lore card they scrapped goes to its Rival first, as they may scrap it only if it comes back.
 */
function performAnswerGrand(state: GameState, action: Action): RuleResult {
  const answered = answerGrand(state, action)
  const then = action['then'] as Action
  return settleGolems(answered, C.then({ type: 'campaign/grand-choose', then })) ?? afterAmbitions({ state: answered, continue: C.then(then) })
}

/**
 * A chapter starts as the base game's do, with the chapter's ambition markers set by the act
 * (setup A, p7): the base rules know only Act I's.
 */
function performStartChapter(state: GameState, action: Action): RuleResult {
  const started = TurnModule.perform(state, action)
  const next = started.state
  return { ...started, state: { ...next, ambitionable: chapterMarkers(next.chapter, actOf(next)) } }
}

/** A campaign rule's result, or the base rules' when the campaign has nothing to add. */
function orBase(state: GameState, action: Action, result: RuleResult): RuleResult {
  return result.continue === UNHANDLED ? TurnModule.perform(state, action) : result
}

/** A secure: the Imperial Council, Council Intrigue and a lore card are the campaign's to take. */
function secure(state: GameState, action: Action): RuleResult {
  if (securesCouncil(action)) return performSecureCouncil(state, action)
  if (securesIntrigue(state, action)) return performSecureIntrigue(state, action)
  if (securesStorms(state, action)) return performSecureStorms(state, action)
  if (securesEater(state, action)) return performSecureEater(state, action)
  if (takesLore(state, action)) return performTakeLore(state, action)
  return StandardActionsModule.perform(state, action)
}

/**
 * A ransack. The Council may be ransacked while In Session, as a secure, and a lore card out of
 * the Court like any other, and is lore all the same. The agents ransacked are Trophies, which
 * the Admiral's objective may count (`admiral.ts`).
 */
function ransack(state: GameState, action: Action): RuleResult {
  if (securesCouncil(action)) return trophiesTaken(state, action, performSecureCouncil(state, action))
  if (securesStorms(state, action)) return trophiesTaken(state, action, performSecureStorms(state, action))
  if (securesEater(state, action)) return trophiesTaken(state, action, performSecureEater(state, action))
  const lore = takesLore(state, action)
  if (!lore && admiral(state) === undefined) return StandardActionsModule.perform(state, action)
  const result = lore ? performTakeLore(state, action) : StandardActionsModule.perform(state, action)
  return trophiesTaken(state, action, result)
}

/** What the Admiral's objective is worth for the Trophies a hit or a ransack took: Act I's card, or Act II's. */
function trophiesTaken(before: GameState, action: Action, result: RuleResult): RuleResult {
  return afterOutlawTrophies(before, action, afterTrophies(before, action, result, advance), advance)
}

/** A secure or a ransack, `take`, with everything that the cards held and in the Court add to it. */
function secured(state: GameState, asked: Action, take: (state: GameState, action: Action) => RuleResult): RuleResult {
  const action = withGuess(state, asked)
  const own = (s: GameState, a: Action): RuleResult => withOwnRefill(s, a, (t, b) => overseen(t, b, take(t, b)))
  const first = beforeSecure(state, action) ?? rollForEater(state, action)
  if (first !== undefined) return first
  // Feudal Courts, unless the card and the agents on it are to stay (`feudal-courts.ts`).
  const open = eaterStays(state, action) ? state : lordTakes(state, action)
  return withStorms(open, action, (s, a) => withLibrarians(s, a, own, advance))
}

/**
 * What a Guild card secured sets off: Council Insiders' offer to whoever held it already
 * (`council-insiders.ts`), and first Guild Overseers' When Secured, in the games that have it
 * (`overseersSearch`).
 */
function overseen(state: GameState, action: Action, taken: RuleResult): RuleResult {
  const result = afterInsiders(state, action, taken)
  return overseersSearch(state) ? afterOverseers(state, action, result) : result
}

/** The Advocate's objective, moved after the action that moves it, while they have Guild Overseers. */
function afterAdvocate(result: RuleResult, action: Action, by: number, why: string): RuleResult {
  const faction = action['faction'] as FactionId
  if (!advocateMoves(result.state, faction)) return result
  return { ...result, state: advance(result.state, faction, by, why) }
}

/**
 * The fates drawn for Act II and Act III, each with a `perform` for its own actions (docs/24
 * section 3.3), those kept for Act II with a card of their own (docs/29), and the Flagship four of
 * them give (docs/25). Asked in this order for an action
 * no case below takes. A fate that wraps a base action still has a case, where the order of the
 * wrappers can be read.
 */
const FATES_OWN: readonly ((state: GameState, action: Action, move: typeof advance) => RuleResult | undefined)[] = [
  performBlightSpeaker,
  performBlightHunger,
  performBlightCards,
  performPathfinder,
  performPilgrims,
  performSeekThePortal,
  performHegemon,
  performPirate,
  performRumors,
  performHaven,
  performPlanetBreaker,
  performPlanetEater,
  performPeacekeeper,
  performPacifist,
  performWarden,
  performOverlord,
  performRedeemer,
  performGuardian,
  performNaturalist,
  performSurvivalist,
  performKeptCaptives,
  performHappyHosts,
  performSower,
  performTerror,
  performGuildmasters,
  performGuideTheFlock,
  performFeudalCourts,
  performWardenCards,
  performJudge,
  performGateWraith,
  performPassageStorms,
  performConspirator,
  performLibrarians,
  performCommandChaos,
  performCommonwealth,
  performFreedom,
  performConsumeLore,
  performGolemWorship,
  performEconomy,
  performExtortion,
  performNonviolence,
  performCeasefires,
  performPeacefulReach,
  performImperialSponsor,
  performNavyReprisal,
  performInsiders,
  performWitnessMoves,
  performBlightMoves,
  performJudgesMoves,
  performReplenish,
  performFlagship,
  performFlagshipMoves,
  performFlagshipResettle,
]

export const CampaignModule: RuleModule = {
  id: CAMPAIGN_MODULE,
  // Once a gate has a Passage, each move is asked of and settled for it (`gate-wraith.ts`).
  // And the answer that ends one fate's step after a scoring goes on to the next fate's.
  perform: (state: GameState, action: Action): RuleResult =>
    thenAfterScoring(throughPassages(state, action, ACTIONS.perform)),
}

/** Every action the campaign has a part in. */
const ACTIONS = {
  perform(state: GameState, action: Action): RuleResult {
    // Harm in a cluster at Peace waits for its Weapon, whatever does it (`ceasefires.ts`).
    const ceasefire = ceasefireAsk(state, action)
    if (ceasefire !== undefined) return { state, continue: ceasefire }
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
      // A chapter's ambitions are about to be scored, which an objective may read the table before.
      // The Commonwealth Ambition marker goes back once they are, and its win moves the Founder's
      // (`commonwealth.ts`). A final objective counts the table as it is now, with the wins and
      // places it comes out with, and its fate may have more to do before the act is checked. Grand
      // ambitions are tested on that table too, and paid (`grand-ambitions.ts`). First The Arbiter's
      // holder gives what they will (`judge.ts`), and then the players who keep Captives pick them
      // (`kept-captives.ts`).
      case 'ambition/score': {
        const gifts = arbiterAsk(state, action)
        if (gifts !== undefined) return { state, continue: gifts }
        const keep = keepAsk(state, action)
        if (keep !== undefined) return { state, continue: keep }
        // A Pirate's declarations count the Hoard as it is now (`haven.ts`).
        const before = noteHoard(advanceBeforeScoring(state))
        const scored = scoreCommonwealth(before, action, advance) ?? AmbitionsModule.perform(before, action)
        // The Conspiracies on them are revealed (`conspirator.ts`).
        const revealed = revealConspiracies(before, forgetKept(scored.state))
        const granted = scoreGrandAmbitions(before, revealed)
        return afterAmbitions({ ...scored, state: advanceAtScoring(before, granted) })
      }
      // The Caretaker's two answers, and then the next question (`consume-lore.ts`).
      case 'campaign/consume-lore':
      case 'campaign/silence-golem':
      case 'campaign/grand-decline':
        return performAnswerGrand(state, action)
      // And the Pirate's, which answers both of theirs (`haven.ts`).
      case 'campaign/haven-declare':
        return afterAmbitions({ state: havenDeclared(state, action), continue: C.then(action['then'] as Action) })
      case 'campaign/grand-choose':
        return afterAmbitions({ state, continue: C.then(action['then'] as Action) })
      case 'ambition/check-win':
        return performCheckAct(state)
      // The Intermission's steps, in the order they run (`intermission.ts`).
      case 'campaign/resolve-fate':
        return performResolveFate(state, action)
      case 'campaign/intermission-clear':
        return performClear(state)
      case 'campaign/intermission-fleet':
        return performFleet(state)
      case 'campaign/intermission-fleet-place':
        return performFleetPlace(state, action)
      case 'campaign/intermission-settle':
        return performSettleSlots(state)
      case 'campaign/choose-fate':
        return performChooseFate(state, action)
      // The act's end and the next act's setup, in the order they run (`next-act.ts`).
      case 'campaign/act-over':
        return performActOver(state)
      case 'campaign/act-setup':
        return performActSetup(state)
      case 'campaign/act-blight':
        return performActBlight(state, action)
      case 'campaign/act-ambitions':
        return performActAmbitions(state)
      case 'campaign/act-fate-setup':
        return performFateSetUp(state, action)
      case 'campaign/act-arrange':
        return performActArrange(state, action)
      case 'chapter/start':
        return performStartChapter(state, action)
      case 'action/move-ships':
      case 'action/move-more-go': {
        // Imperial ships moved alone by Imperial Officers' holder go on by a leg of their own.
        // So do the Judge's ships moved alone by the holder of Judge's Chosen.
        const leg = performImperialLeg(state, action) ?? performJudgesLeg(state, action)
        if (leg !== undefined) return leg
        // A fleet leaving its player's Flagship is asked whether that goes too (`flagship-move.ts`).
        const along = alongAsk(state, action)
        if (along !== undefined) return { state, continue: along }
        // So is a fleet leaving Witnesses its player controls, how many go (`witness-move.ts`).
        const witnesses = witnessAsk(state, action)
        if (witnesses !== undefined) return { state, continue: witnesses }
        // And one leaving Blight its player may move, how much goes (`blight-move.ts`).
        const blight = blightAsk(state, action)
        if (blight !== undefined) return { state, continue: blight }
        // And one of the holder of Judge's Chosen, leaving the Judge's ships (`chosen-move.ts`).
        const judges = judgesAsk(state, action)
        if (judges !== undefined) return { state, continue: judges }
        // A regent leaving Imperial ships behind is asked whether they come; else the move is
        // made, by the base rules or, where it takes a Flagship, Witnesses, Blight or the Judge's
        // ships, with those set down beside it.
        return performRegentMove(state, action) ?? performOwnMove(state, action)
      }
      // Sprinter Drives' further move of a fleet, which Witnesses may go with too, and which may be
      // a Catapult.
      case 'action/lore-sprint': {
        const witnesses = witnessAsk(state, action)
        if (witnesses !== undefined) return { state, continue: witnesses }
        return sprintRun(state, action, performWithWitnesses(state, action) ?? StandardActionsModule.perform(state, action))
      }
      // A Flagship moved alone is a Loyal ship moved: it may bring Blight and the Judge's ships,
      // and a regent's an Imperial ship.
      case FLAGSHIP_MOVE: {
        const ask = blightAsk(state, action) ?? judgesAsk(state, action)
        if (ask !== undefined) return { state, continue: ask }
        return performRegentMove(state, action) ?? performOwnMove(state, action)
      }
      // A regent's catapult run names the Imperial ships still with it to each leg (`movement.ts`),
      // a run a Flagship is with may send it on alone, and the Pacifist's names their Witnesses.
      // The Judge's ships with a run may be sent on alone too, and a run of theirs alone asks
      // which.
      case 'action/move-more': {
        const judges = offerJudgesRun(state, action)
        if (judges !== undefined) return judges
        const ran = performRunOn(state, action)
        if (action['withFlagship'] === true) {
          const run = withFlagshipOnly(state, action, ran ?? StandardActionsModule.perform(state, action))
          return withLaunchCancel(action, runOnWithJudges(state, action, run))
        }
        // The Seeker Golem's launch may be canceled at its "how many?" (`caretaker.ts`).
        if (isCancelable(action)) return withLaunchCancel(action, StandardActionsModule.perform(state, action))
        return runOnWithJudges(state, action, runOnWithWitnesses(state, action, ran) ?? ran ?? unhandled(state))
      }
      case 'campaign/escort':
        return performEscort(state, action)
      // Imperial Officers' holder may move Imperial ships with none of their own (`movement.ts`), a
      // Flagship's player their Flagship with none of their ships (`flagship-move.ts`), the
      // Pacifist their Witnesses (`witness-move.ts`), and Blight Society's holder Blight
      // (`blight-move.ts`). The holder of Judge's Chosen may move the Judge's ships so from any of
      // these (`chosen-move.ts`).
      case 'action/move-pick': {
        const base = withWitnessesOnly(state, action, StandardActionsModule.perform(state, action))
        const mine = withFlagshipOnly(state, action, withImperialOnly(state, action, base))
        return withJudgesOnly(state, action, withBlightOnly(state, action, mine))
      }
      case 'campaign/flagship-pick': {
        const mine = withImperialOnly(state, action, offerFlagshipAlone(state, action))
        return withJudgesOnly(state, action, withBlightOnly(state, action, mine))
      }
      case 'campaign/blight-pick':
        return withJudgesOnly(state, action, withImperialOnly(state, action, offerBlightAlone(state, action)))
      case 'campaign/witness-pick':
        return withJudgesOnly(state, action, withImperialOnly(state, action, offerWitnessesAlone(state, action)))
      case 'campaign/imperial-pick':
        return withJudgesOnly(state, action, offerImperialCount(state, action))
      case 'campaign/imperial-move':
        return performImperialMove(state, action)
      // A regent beside Imperial ships attacks with them or alone, for that battle, and the holder
      // of Judge's Chosen beside the Judge's ships says whose attack (`regent-battle.ts`).
      case 'battle/system': {
        const ask = aloneAsk(state, action)
        return ask === undefined ? unhandled(state) : { state, continue: ask }
      }
      case 'battle/target':
        return performTarget(state, action)
      // A Member of the Commonwealth who attacked the Free States is Disgraced (`commonwealth.ts`),
      // and Feudal Law and Empathy for All are resolved (`warden.ts`, `harm.ts`), with the hits
      // dealt and before the raid. And one of Blight Society who harmed Blight scraps an agent for
      // it (`naturalist.ts`). One who destroyed a Bunker scraps a Captive before all of it
      // (`survivalist.ts`), and one who destroyed a city of the Believer's is asked about the
      // Ideals (`guide-the-flock.ts`).
      case 'battle/finish': {
        const broken = settleBunkerBroken(state, action) ?? settleFaithBroken(state, action)
        if (broken !== undefined) return broken
        return finishHarm(state, action, (table) => {
          const after = settleBlightHarmed(disgraceByAttack(table, action), action)
          const result = finishFeudal(after, action) ?? afterVolley(after, action)
          return result.continue === UNHANDLED && after !== table ? BattleModule.perform(after, action) : result
        })
      }
      case 'battle/cancel':
      case BACK: {
        // A Cancel that would go on to a Liaison's gain goes back to its pip (`liaisons.ts`).
        const back = liaisonBack(action)
        if (back !== undefined) return { state, continue: C.then(back) }
        // One bought with a resource on the Pirate Hoard gives it back (`pirate.ts`).
        return hoardBack(state, action) ?? endBattle(state, action)
      }
      case 'battle/settle': {
        // Before a battle against the Free States settles, the raider may spend a key.
        const ask = freeRaidAsk(state, action)
        if (ask !== undefined) return { state, continue: ask }
        // And one who stole from the Pirate may put an agent on a Rumor (`rumors.ts`).
        return rumorAfterRaid(state, action) ?? endBattle(state, action)
      }
      case 'battle/raid-take': {
        if (isFreeRaid(action)) return performFreeRaid(state, action)
        const noted = noteStolen(state, action)
        return noted === state ? unhandled(state) : BattleModule.perform(noted, action)
      }
      // The Admiral's objective counts the Trophies of a battle they attack with Imperial ships in
      // (`admiral.ts`): whether they do is read as the dice are rolled, and counted at each hit. So
      // is how the two sides stand under Feudal Law (`warden.ts`).
      case 'battle/roll': {
        const imperial = admiral(state) === undefined ? state : noteImperialAttack(state, action)
        const noted = noteFeudal(
          imperial,
          action['faction'] as FactionId,
          action['enemy'] as ColorId,
          action['system'] as SystemId,
        )
        return noted === state ? unhandled(state) : BattleModule.perform(noted, action)
      }
      // Survival Overrides destroys a ship outside a battle, which is harm all the same.
      case 'action/martyr':
        return performMartyr(state, action)
      // Galactic Rifles harms its target too, and finishes as a battle does.
      case 'rifles/roll': {
        const noted = noteFeudal(state, action['faction'] as FactionId, action['enemy'] as ColorId, action['at'] as SystemId)
        return noted === state ? unhandled(state) : BattleModule.perform(noted, action)
      }
      // The Well of Empathy counts the pieces it sends home as they are destroyed (`pacifist.ts`),
      // and a hit on Blight by Blight Society's holder is noted (`naturalist.ts`), and one that
      // destroys a Bunker (`survivalist.ts`) or a city of the Believer's (`guide-the-flock.ts`).
      case 'battle/hit': {
        const well = state.factions.some((f) => wellReturns(state, f) === true)
        const blight = hitsBlight(state, action)
        const bunker = breaksBunker(state, action)
        const faith = breaksFaith(state, action)
        if (admiral(state) === undefined && !well && !blight && !bunker && !faith) return unhandled(state)
        const dealt = wellGains(state, action, BattleModule.perform(state, action))
        const noted = blight ? noteBlightHarmed(dealt.state, action) : dealt.state
        const faithless = faith ? noteFaithBroken(noted, action) : noted
        const hit = { ...dealt, state: bunker ? noteBunkerBroken(faithless, action) : faithless }
        return admiral(state) === undefined ? hit : trophiesTaken(state, action, hit)
      }
      // Event cards: the play, the mulligan that keeps them, and the event a round with one ends in.
      case 'turn/follow-main':
        return performFollowMain(state, action)
      case 'campaign/mirror':
        return performMirror(state, action)
      case 'turn/mulligan':
        return performMulligan(state, action)
      // A round's end and a pass may move the initiative marker, which the Partisan's objective
      // counts (`partisan.ts`). Without a Partisan, both are as they were. At a round's end The
      // Young Light and The Prodigal One come back first, before the base rules end the round and
      // so before its Crises (`young-light.ts`), and Sower of Division's holder may be asked once
      // the marker has moved (`sower.ts`).
      case 'round/end': {
        const back = returnPlaced(state)
        const ended =
          back === state ? performRoundEnd(state, action) : orBase(back, action, performRoundEnd(back, action))
        const sower = state.factions.some((f) => hasLore(state, f, SOWER_OF_DIVISION))
        if (partisan(state) === undefined && !sower) return ended
        return afterSurpassed(back, afterInitiative(back, orBase(back, action, ended), advance))
      }
      // A game recorded before a pass skipped players with no cards goes over to that at its next
      // lead or pass, and a Partisan's marker is put right there.
      case 'turn/pass': {
        if (partisan(state) === undefined) return unhandled(state)
        const righted = rightMarker(state, action, setBack)
        return afterPass(righted, TurnModule.perform(righted, action), advance)
      }
      // A card led is one played with the initiative, which the Partisan's Act II objective counts
      // (`peoples-hero.ts`).
      case 'turn/lead': {
        if (partisan(state) === undefined) return unhandled(state)
        const righted = rightMarker(state, action, setBack)
        return afterCardPlayed(righted, action, TurnModule.perform(righted, action), advance)
      }
      case 'campaign/event-roll':
        return performEventRoll(state, action)
      case 'campaign/event-reroll':
        return performEventReroll(state, action)
      case 'campaign/crises':
        return crisesBegun(performCrises(state, action), action, advance)
      // The event's stops: the dice, each Blight, Fate and Court Crisis (`steps.ts`).
      case 'campaign/blight-crisis':
        return crisisResolved(performBlightCrisis(state, action), action, advance)
      case 'campaign/fate-crises':
        return performFateCrises(state, action)
      case 'campaign/fate-report':
        return performFateReport(state, action)
      case 'campaign/court-report':
        return performCourtReport(state, action)
      case 'campaign/event-continue':
        return performEventContinue(state, action)
      // The Edicts: the First Regent governs (`edicts.ts`).
      case 'campaign/edicts':
        // Those in force, in the order of their numbers (`edict-order.ts`).
        return performEdicts(state, action)
      case 'campaign/envoys':
        return { state: departEnvoys(state), continue: C.then(action['then'] as Action) }
      case 'campaign/imperial-reach':
        return performImperialReach(state, action)
      // The Steward's Imperial Quorum, in place of Govern the Imperial Reach (`quorum.ts`).
      case 'campaign/quorum':
        return performQuorum(state, action)
      case 'campaign/quorum-action':
        return performQuorumAction(state, action)
      case 'campaign/quorum-pass':
        return performQuorumPass(state, action)
      case 'campaign/quorum-policy':
        return performQuorumPolicy(state, action)
      case 'campaign/policy-leave':
        return performPolicyLeave(state, action)
      // Gain Monopolies, which asks nothing and moves the Magnate's objective (`monopolies.ts`).
      case 'campaign/monopolies':
        return performMonopolies(state, action, advance)
      // The Advocate's Demand, and the rival's two answers to it (`advocates-demand.ts`).
      case 'campaign/advocates-demand':
        return performAdvocatesDemand(state, action)
      case 'campaign/advocate-name':
        return performAdvocateName(state, action)
      case 'campaign/advocate-give':
        return performAdvocateGive(state, action)
      case 'campaign/advocate-keep':
        return performAdvocateKeep(state, action)
      // Set Doctrine, asked of whoever has The Young Light, and Set Lay Doctrine, asked of whoever
      // reveals the highest Faithful card (`doctrine.ts`).
      case 'campaign/set-doctrine':
        return performSetDoctrine(state, action)
      case 'campaign/set-lay-doctrine':
        return performSetLayDoctrine(state, action)
      case 'campaign/doctrine':
        return performDoctrine(state, action)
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
      case 'campaign/provide':
        return performProvide(state, action)
      case 'campaign/provided':
        return performProvided(state, action)
      // The Court: the Imperial Council, the Court Crises and the campaign's Vox cards
      // (`court.ts`). Guild Overseers, taken by either in Act II, searches before play goes on
      // (`liaisons.ts`), and Librarians, held by the taker, may add lore to the card that refilled
      // the slot (`librarians.ts`). An Armistice there has its agents moved before either
      // (`commonwealth.ts`). Passage Storms, there or attached to the card, gives its moves once
      // the rest is done (`passage-storms.ts`). Planet-Eater Loose is rolled for once the agents on
      // it are settled, before all of these (`planet-eater.ts`). The Conspirator may refill the
      // slot as the secure ends, and a Rival of theirs has their guess after everything
      // (`conspirator.ts`). A Lord's returns the Court token on the card and their Vassals' agents
      // before it is taken, and an influence of an empty card may place one (`feudal-courts.ts`).
      case 'action/influence':
        return influenceEmpty(state, action) ?? unhandled(state)
      case 'action/secure':
        return secured(state, action, secure)
      case 'action/ransack':
        return secured(state, action, ransack)
      // The Advocate's Liaisons: the gain a Copy earns, and the Prelude's attach (`liaisons.ts`).
      case 'action/take': {
        const taken = withLiaisonGain(state, action)
        return taken === undefined ? unhandled(state) : StandardActionsModule.perform(state, taken)
      }
      case LIAISON_GAIN:
        return performLiaisonGain(state, action)
      case 'campaign/liaison-take':
        return performLiaisonTake(state, action)
      case 'campaign/liaison':
        return performLiaison(state, action)
      case 'campaign/liaison-attach':
        return performLiaisonAttach(state, action)
      case 'campaign/overseers':
        return performOverseers(state, action)
      case 'campaign/overseers-take':
        return performOverseersTake(state, action)
      // The Advocate's Guild Struggle: its Crisis, each giver in turn (`liaisons.ts`).
      case 'campaign/struggle':
        return performStruggle(state, action)
      case 'campaign/struggle-give':
        return performStruggleGive(state, action)
      // The Steward's Tax Collectors, asked once a city is picked, and the Lesser Regent's Prelude
      // declare (`steward-cards.ts`).
      case 'action/tax-city':
        return taxCollectorsAsk(state, action) ?? unhandled(state)
      case 'campaign/tax-collectors':
        return performTaxCollectors(state, action)
      case 'campaign/lesser-regent':
        return performLesserRegent(state, action)
      case 'campaign/lesser-regent-declare':
        return performLesserRegentDeclare(state, action)
      case 'campaign/rogue-admirals':
        return performRogueAdmirals(state, action)
      case 'campaign/rogue-admirals-place':
        return performRogueAdmiralsPlace(state, action)
      case 'campaign/defectors-replace':
        return performDefectorsReplace(state, action)
      case 'campaign/defectors-dispose':
        return performDefectorsDispose(state, action)
      // The Steward's Dealmakers (`steward.ts`), the Advocate's Guild Investigators
      // (`advocate.ts`), the Caretaker's Golem Beacon, the Partisan's Informants, the Believer's
      // Spreading the Faith, the Blight Speaker's Spore Ships, the Hegemon's Song of the Banner,
      // the Planet Breaker's Hammer Fragments, Planet Hammer and Refugees, the Warden's Claims of
      // Nobility and Warden's Levy, the Naturalist's Spore Guides, the Founder's Freedom Fighters,
      // and the Hegemon's Happy Hosts and Mind Managers.
      case 'action/guild-alt':
        if (takesBargain(action)) return { state, continue: bargainAsk(state, action) }
        if (takesRecover(action)) return { state, continue: recoverAsk(state, action) }
        if (takesAwaken(action)) return performAwaken(state, action)
        if (takesSpy(action)) return performSpy(state, action)
        if (takesTeach(action)) return { state, continue: teachAsk(state, action) }
        if (takesSpawn(action)) return { state, continue: spawnAsk(state, action) }
        if (takesSong(action)) return { state, continue: songAsk(state, action) }
        if (takesHammer(action)) return { state, continue: hammerAsk(state, action) }
        if (takesPrepare(action)) return { state, continue: prepareAsk(state, action) }
        if (takesBreak(action)) return startBreak(state, action)
        if (takesResettle(action)) return { state, continue: resettleAsk(state, action) }
        if (takesClaim(action)) return { state, continue: claimAsk(state, action) }
        if (takesLevy(action)) return { state, continue: levyAsk(state, action) }
        if (takesSeed(action)) return performSeed(state, action)
        if (takesAnger(action)) return performAnger(state, action)
        if (takesReap(action)) return { state, continue: reapAsk(state, action) }
        if (takesRevolt(action)) return { state, continue: revoltAsk(state, action) }
        return performHosting(state, action) ?? unhandled(state)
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
      // A resource spent in a Prelude, which the Pacifist's objective counts where it is a Psionic
      // and Empath is declared (`pacifist.ts`).
      case 'turn/prelude-spend':
      case 'turn/prelude-battle':
      case 'turn/prelude-discard': {
        if (!spreadsEmpathy(state, action)) return unhandled(state)
        const spent = TurnModule.perform(state, action)
        return { ...spent, state: advance(spent.state, action['faction'] as FactionId, FOR_A_PSIONIC_SPENT, 'a Psionic spent') }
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
      // The Founder's Book of Liberation, a Free building offered in a Build (`founder.ts`).
      case 'campaign/free-build':
        return performFreeBuild(state, action)
      // The Caretaker's Unstable Protector: a rival's Flagship piece, in its Crisis.
      case 'campaign/unstable-repair':
        return performUnstableRepair(state, action)
      // The Young Light and The Prodigal One: the target picked in the Prelude, then the card
      // discarded for it (`young-light.ts`).
      case 'campaign/place-by':
        return performPlaceBy(state, action)
      case 'campaign/place-discard':
        return performPlaceDiscard(state, action)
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
      // The Partisan's People's Hero, which the declare hook leads to (`peoples-hero.ts`).
      case 'campaign/peoples-hero':
        return performPeoplesHero(state, action)
      case 'campaign/hero-clear':
        return performHeroClear(state, action, advance)
      case 'campaign/stone-speakers':
        return performStoneSpeakers(state, action)
      case 'campaign/stone-end':
        return performStoneEnd(state, action)
      case 'campaign/stone-take':
        return performStoneTake(state, action)
      case 'campaign/stone-more':
        return performStoneMore(state, action)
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
      case 'campaign/summit-pardon':
        return performPardon(state, action)
      case 'campaign/summit-forgive':
        return performForgiveOutrage(state, action)
      case 'campaign/summit-allow':
        return performAllow(state, action)
      case 'campaign/summit-forbid':
        return performForbid(state, action)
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
      case 'campaign/summit-broker':
        return performBroker(state, action)
      case 'campaign/summit-broker-ask':
        return performBrokerAsk(state, action)
      case 'campaign/summit-broker-answer':
        return performBrokerAnswer(state, action)
      case 'campaign/summit-broker-drop':
        return performBrokerDrop(state, action)
      case 'campaign/summit-pass':
        return performPass(state, action)
      case 'campaign/summit-done':
        return performDone(state, action)
      case 'campaign/summit-stay':
        return performStay(state, action)
      case 'campaign/summit-deal':
        return performDeal(state, action)
      case 'campaign/summit-compose':
        return performCompose(state, action)
      case 'campaign/summit-bring':
        return performBring(state, action)
      case 'campaign/summit-leave-out':
        return performLeaveOut(state, action)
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
      case 'campaign/summit-consent':
        return performConsent(state, action)
      case 'campaign/summit-withhold':
        return performWithhold(state, action)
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
      case 'campaign/storms-crisis':
        return performStormsCrisis(state, action)
      case 'campaign/bury-slot':
        return performBurySlot(state, action)
      case 'campaign/bury-attached':
        return performBuryAttached(state, action)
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
        if (isDefectorsCluster(action)) return performDefectorsCluster(state, action)
        if (isNavyCluster(action)) return performNavyCluster(state, action)
        return isBlightLooms(action) ? performBloomDestroy(state, action) : unhandled(state)
      case 'vox/done':
        return buriesWhenDone(action) ? performVoxDone(state, action) : unhandled(state)
      default:
        for (const own of FATES_OWN) {
          const result = own(state, action, advance)
          if (result !== undefined) return result
        }
        return unhandled(state)
    }
  },
}
