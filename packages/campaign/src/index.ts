/**
 * @arcs/campaign — The Blighted Reach, as a separate mode.
 *
 * The boundary this package exists to hold (docs/23-campaign-separate-mode.md):
 *
 *   - It depends on `@arcs/engine`. The engine never imports it.
 *   - A game is a campaign game because its options name this module (`modules: ['campaign']`),
 *     which puts it at the front of that game's rule chain. A base game's chain never holds it,
 *     so no code here runs in a base game.
 *   - The base rules gain no campaign branch. This module intercepts the actions it changes and
 *     hands everything else on down the chain.
 *
 * What is built so far, by slice (docs/23 sections 7 and 8): campaign setup on the full board, the
 * base turn loop and a stop after Act I's three chapters; then regents and the three Imperial
 * laws, the Free States, and battles against the Blight. Each of those sections also lists what
 * is not built.
 */

import { NPC_COLOR_IDS, defaultRegistry } from '@arcs/engine'
import type { FactionId, NewGameOptions, RuleRegistry } from '@arcs/engine'

import { checkFates } from './fates.js'
import { CAMPAIGN_MODULE, CampaignModule } from './module.js'
import { CAMPAIGN_BOARD } from './setup.js'
import type { FateId } from './state.js'

export { ACT_ONE_CHAPTERS, CAMPAIGN_MODULE, CampaignModule } from './module.js'
export { CAMPAIGN_COURT, CAMPAIGN_GUILDS, COUNCIL_SLOT } from './court.js'
// Control for ambitions, objectives and events (law 14), beside the engine's `rules` for actions.
export { MARTIAL_LAW, barredFrom, boundByMartialLaw, commandersOf, commandsFleet, controls } from './control.js'
export {
  AUTHORITY,
  Favors,
  IMPERIAL_ACTION_NAME,
  IMPERIAL_QUORUM,
  IMPERIAL_SPONSOR,
  POLICY_NAME,
  TRUST,
  demandedOf,
  favorsOf,
  frozenOf,
  governsWithAuthority,
  shipsRequisitioned,
  trustTokens,
} from './edicts.js'
export { EVENT_CARDS, campaignDeck, eventCardCount, isEventCard } from './events.js'
export { CAMPAIGN_HOOKS } from './laws.js'
export { Escort } from './movement.js'
// `advance` writes the log line the web app's objective callout reads (`objectiveMoves`).
export { FATE, actDrawnFor, advance, fateInfo, fateOf, fatesForSeats, objectiveCard, objectiveOf, resolutionCard } from './fates.js'
export { nextFateOf } from './choose-fate.js'
export type { FateActInfo, FateInfo } from './fates.js'
export { FATE_ACTS, isBuilt, resolutionApplies } from './fate-acts.js'
export type { Advance, FateAct } from './fate-acts.js'
export { COURT_SCRAP, describeEffect } from './effects.js'
export type { Effect } from './effects.js'
export { campaignState, edictInForce, isFirstRegent, isRegent, judge, judgeFor, lawInForce, standing, withCampaignState } from './state.js'
export { ACT_NAME, ACT_TWO_FATES, CHAPTERS_IN_ACT, FATES, FATE_SETS, POLICIES, SET_OF_ACT } from './state.js'
export { ACT_THREE_FROM, chapterMarkers, lastAct, nextActPlayable } from './next-act.js'
export { finalRanking } from './campaign-end.js'
export { campaignBotForLevel } from './ai/bot.js'
export type {
  Act,
  BlightStrike,
  CampaignState,
  Clue,
  Conspiracies,
  Deal,
  EventRoll,
  EventStep,
  FateId,
  GrandResult,
  GrandTest,
  HavenGuess,
  PlacedConspiracy,
  Policy,
  PortalSearch,
  Resolution,
  Rumor,
  RumorFace,
  Rumors,
  Standing,
  Summit,
  SummitItem,
} from './state.js'
export { actPowerOf } from './intermission.js'
export { notApplied, resolutionOf } from './resolution.js'
export { EVENT_CONTINUE } from './steps.js'
export { edictsInForce, fateEdictsInForce } from './edict-order.js'
export { DEAL_LIMIT, consentOf, consentsOf, forcedFrom, itemsFrom, partiesTo } from './summit.js'
export { ADMIRAL_OBJECTIVE, IMPERIAL_FOUNDRIES } from './admiral.js'
export {
  ADMIRAL_ACT_TWO_OBJECTIVE,
  FOR_AN_OUTLAW_PIECE,
  FOR_A_PLANET,
  FOR_A_REGENT_AGENT,
  officersAt,
} from './command-chaos.js'
export { ADVOCATE_OBJECTIVE } from './advocate.js'
export {
  ACTION_SCRAP,
  BELIEVER_OBJECTIVE,
  FAITHFUL_IDS,
  FAITHFUL_STACK,
  believer,
  believerAdvance,
  citySuits,
  faithfulInPlay,
  faithfulStack,
  scrapped,
  teachSlots,
} from './believer.js'
export {
  BELIEVER_ACT_TWO_OBJECTIVE,
  DOCTRINAL_FAITH,
  DOCTRINE_CARD,
  DOMINANT_FAITH,
  REPRESSED_FAITH,
  SET_DOCTRINE,
  SET_LAY_DOCTRINE,
  closedByIdeal,
  closedToUnfaithful,
  closedWithoutIdeal,
  faithInForce,
  highestFaithfulHolder,
  youngLightHolder,
} from './doctrine.js'
export { BLIGHT_SPEAKER_OBJECTIVE, FLEET_REPLENISHED, blightBesideShips, spawnSystems } from './blight-speaker.js'
// The Blight Speaker kept for Act III, and the cards their Resolution card carries there.
export { PURGE_POWER, reapable } from './blight-cards.js'
export { BLIGHT_SPEAKER_ACT_THREE, ON_BLIGHT_HUNGER, onBlightHunger } from './blight-hunger.js'
export {
  CARETAKER_OBJECTIVE,
  GOLEMS,
  HEARTH,
  golemGate,
  golemKind,
  golemName,
  golemSeen,
  golemToken,
  golemsHeld,
  golemsInPlay,
  isAwake,
  isGolem,
  loreDeck,
  warriorProvokes,
} from './caretaker.js'
export type { GolemKind } from './caretaker.js'
export { CARETAKERS_EVENT, CARETAKER_ACT_TWO_OBJECTIVE, KNOWLEDGE_SET_FREE } from './librarians.js'
export { FOUNDER_OBJECTIVE } from './founder.js'
export { BLOCKED_BY, PARTISAN_OBJECTIVE, PARTISAN_SEIZING, PARTISAN_SEIZING_LAW, highest, provokable } from './partisan.js'
export { ADVOCATES_DEMAND, ADVOCATE_ACT_TWO_OBJECTIVE, GUILD_NEGOTIATIONS, demandCards } from './advocates-demand.js'
export type { DemandCard } from './advocates-demand.js'
export { PARTISAN_ACT_TWO_OBJECTIVE, heroOutrages } from './peoples-hero.js'
export type { HeroOutrage } from './peoples-hero.js'
export {
  BoardSlot,
  ROWS,
  SLOTS,
  SLOT_NAME,
  boardPieceLabel,
  boardPieces,
  controlArrayReaches,
  crisisOrder,
  flagshipOf,
  flagshipSites,
  flagshipSystem,
  freshBoardStarports,
  gainFlagship,
  hasUpgrade,
  isShiplike,
  openSlots,
  shipsLeftAtFlagship,
  slotLabel,
} from './flagship.js'
export type { BoardPiece, Row, Slot, StartingPieces } from './flagship.js'
export { slipstreamReady } from './flagship-move.js'
export { FLAGSHIP_RESETTLE_FROM } from './flagship-resettle.js'
export { OVERLORD_ACT_THREE, OVERLORD_OBJECTIVE, REACH_REJECTS_OVERLORD, fearAlone, overlordScore, powerRejected } from './overlord.js'
export {
  REBUKE_OF_THE_KEEPERS,
  REDEEMER_ACT_THREE,
  REDEEMER_OBJECTIVE,
  keeperByEdict,
  keepersRebuke,
  redeemer,
  relicsHeld,
  subduedNow,
} from './redeemer.js'
export { resourcesHeld } from './held.js'
export type { ResourcesHeld } from './held.js'
export { isFirstOrTied, isWinning } from './winning.js'
export {
  EDENGUARD_AMBITION,
  GUARDIAN_ACT_THREE,
  GUARDIAN_OBJECTIVE,
  greenPlanets,
  guardedNow,
  vaultHolder,
} from './guardian.js'
export {
  BUILDING_BUNKERS,
  BUNKERS,
  BUNKERS_LAW,
  BUNKER_TOUGHNESS,
  CAPTIVE_RELEASE,
  SURVIVALIST_ACT_THREE,
  SURVIVALIST_OBJECTIVE,
  bunkerAt,
  bunkerPlanets,
  bunkersInSupply,
  keptSafeNow,
  survivalist,
} from './survivalist.js'
export {
  FAIR_RAID_KEYS,
  JUDGES_CHOSEN,
  JUDGE_ACT_THREE,
  JUDGE_OBJECTIVE,
  JUDGE_SETS_AGENDA,
  agendaAmbitions,
  arbiter,
  balanced,
  giveable,
  tiedForFirst,
} from './judge.js'
export { attackingFlagships, judgesPieces } from './chosen.js'
export {
  CONSPIRACIES,
  CONSPIRATOR_ACT_THREE,
  CONSPIRATOR_OBJECTIVE,
  FOILING_CONSPIRACIES,
  SCORING_CONSPIRACIES,
  conspiraciesLeft,
  conspiraciesUnscored,
  conspiracyPlace,
  conspirator,
  guessesFor,
  placedConspiracies,
} from './conspirator.js'
export {
  BREAKING_GATES,
  GATE_WRAITH_ACT_THREE,
  GATE_WRAITH_OBJECTIVE,
  PASSAGE_TOKENS,
  deadReturn,
  gateWraith,
  launchAsk,
  passageControlled,
} from './gate-wraith.js'
export { DEAD_LIVE, NO_LAUNCH, PASSAGES_LAW, THE_DEAD_LIVE, exits, passageLanes, passagesOnMap, stormsAt } from './passages.js'
export { BLIGHTKIN_AMBITION, NATURALIST_ACT_THREE, NATURALIST_OBJECTIVE, gardens, tendedNow } from './naturalist.js'
export { EXPORTED, LEAGUE, MAGNATE_OBJECTIVE, leagueHolder, leagueTokens } from './magnate.js'
export {
  ARMISTICES,
  CALL_FOR_ARMISTICE,
  COMMONWEALTH,
  COMMONWEALTH_AMBITION,
  COMMONWEALTH_MEMBERSHIP,
  FOUNDER_ACT_TWO_OBJECTIVE,
  FOUNDER_OF_THE_COMMONWEALTH,
  MASS_CALL_FOR_ARMISTICE,
  MEMBER_TITLES,
  UNDER_CALL_FOR_ARMISTICE,
  armisticeAt,
  armisticeStands,
  armisticesLeft,
  callerForArmistice,
  commonwealthInPlay,
  commonwealthOn,
  commonwealthWins,
  founderOfCommonwealth,
  freedCities,
  harmDisgraces,
  isMember,
  membersOf,
} from './commonwealth.js'
export {
  GAIN_MONOPOLIES,
  MAGNATE_ACT_TWO_OBJECTIVE,
  MONOPOLIES,
  MONOPOLY_CONSENT,
  WAR_PROFITEERING,
  hasTheMost,
  inPlay,
  monopoliesInPlay,
  monopoliesOf,
  monopolist,
  monopolyScrapped,
  warProfiteering,
} from './monopolies.js'
export { PLANETS_TO_HOLD, planetsHeld, shipsOnMap } from './monopoly-on-force.js'
export { BREAKING_THE_FAITH, markersOfFaith, removableIdeals } from './guide-the-flock.js'
export { theLight } from './young-light.js'
export { GUILD_SUPREMACY, guildSuits, guildSupremacy, guildsInCourt } from './guild-supremacy.js'
export { GUILDMASTERS, stealableGuilds } from './guildmasters.js'
// The Founder kept for Act III, and the lore their Act II Resolution card gives them.
export {
  FOUNDER_ACT_THREE,
  FREE_CITIES_ASKED,
  citiesFreed,
  revoltAt,
  revoltProvokes,
  revoltReady,
  spiritSecures,
} from './freedom-for-all.js'
export type { Revolt } from './freedom-for-all.js'
// Grand ambitions, and the Hegemon kept for Act III, the first fate with them.
export { chooseGrandAmbitions, grandAmbitionsNow, grandChapter, grandChoosing, grandResults, scoreGrandAmbitions } from './grand-ambitions.js'
export { GRAND_POWER, grandPower } from './grand-tests.js'
export type { GrandAmbition } from './grand-tests.js'
// The Caretaker kept for Act III, and the card their Act II Resolution card carries there.
export { CARETAKER_ACT_THREE, GOLEMS_SATE_THEIR_APPETITE, loreToConsume } from './consume-lore.js'
export { loyalCities } from './golem-worship.js'
// The Magnate kept for Act III, and the cards their Act II Resolution card carries there.
export { CLOSED_AND_OPEN_ECONOMY, ECONOMY, MAGNATE_ACT_THREE, closedTo, economyOf } from './economy.js'
export type { Economy } from './economy.js'
export { mostOf } from './extortion.js'
// Harm, and what the laws make of it, and the Pacifist kept for Act III.
export { EMPATHY_FOR_ALL, empathyProvokes, harmedProvokes } from './harm.js'
export { leastPower } from './itinerant-empaths.js'
export {
  PACIFIST_ACT_THREE,
  REBUKE_OF_THE_EMPATHS,
  RECONCILE_WITH_THE_OUTRAGED,
  forgivable,
  mayForgive,
  psionicToGive,
} from './nonviolence.js'
// The Peacekeeper kept for Act III: Ceasefires, and what a cluster at Peace costs to harm.
export {
  CEASEFIRES,
  PEACE_ACCORDS,
  TO_BROKER,
  brokerable,
  brokeredBetween,
  controlledIn,
  endsCeasefire,
  peaceAt,
  peaceful,
  warring,
  weaponsToSpend,
} from './ceasefires.js'
export { EMPIRE_BALKS_AT_PEACE, PEACEKEEPER_ACT_THREE, PEACE_DIVIDENDS, balksAt, dividendsFor } from './peaceful-reach.js'
export { HEGEMON_ACT_THREE, hostingBanners, hostsReady, manipulable, pacifiable } from './happy-hosts.js'
// The Partisan kept for Act III, and the cards their Act II Resolution card carries there.
export { PARTISAN_ACT_THREE, sowable } from './sower.js'
export { DIPLOMATIC_FIASCO, GUILDS_DECRY_TERROR } from './terror.js'
export { keepsBy, keptCaptives } from './kept-captives.js'
export {
  BANNERS,
  BANNERS_OF_HEGEMONY,
  BODIES_CALLED,
  FLEET_REPLENISHED as HEGEMON_FLEET,
  HEGEMON_ACT_TWO,
  HEGEMON_OBJECTIVE,
  HEGEMON_START,
  PLANTING_BANNERS,
  POWER_PER_BANNER,
  SHIPS_SCRAPPED as HEGEMON_SCRAPPED,
  SPIRITS_CALLED,
  bannerLanes,
  bannerPower,
  bannerScore,
  bannerSystems,
  bannerTrophies,
  bannersAt,
  bannersInSupply,
  bannersOnMap,
  hegemonPreludes,
  plantable,
  songReady,
  spiritPlanets,
} from './hegemon.js'
export {
  CLUES_TO_THE_PORTAL,
  CLUE_TOKENS,
  PATHFINDER_ACT_TWO,
  PATHFINDER_OBJECTIVE,
  PATHFINDER_START,
  UNCOVERING_CLUES,
  clueAt,
  pathfinderPreludes,
  planetsInPlay,
  playerToTheRight,
  portalSearch,
  portalSystem,
  searchPayments,
  searchable,
  tokenFor,
  typesFromElsewhere,
} from './pathfinder.js'
export {
  HOARD,
  HOARD_RAID_KEYS,
  PIRATE_ACT_TWO,
  PIRATE_OBJECTIVE,
  PIRATE_START,
  fleetRaidCap,
  gatesWithoutShips,
  hoardScore,
  hoardTokens,
  richerTypes,
  smuggles,
} from './pirate.js'
export {
  ARSENAL,
  ARSENAL_RAID_KEYS,
  FOR_A_WEAPON,
  FOR_A_WEAPONS_PLANET,
  PEACEKEEPER_ACT_TWO,
  PEACEKEEPER_OBJECTIVE,
  arsenalHolder,
  arsenalOf,
  arsenalTokens,
  oathForbidsWar,
  oathHolder,
  peacekeeperScore,
  weaponsHeld,
  weaponsPlanets,
} from './peacekeeper.js'
export {
  FOR_A_PSIONIC_SPENT,
  FOR_NO_CAPTIVES,
  FOR_NO_TROPHIES,
  PACIFIST_ACT_TWO,
  PACIFIST_OBJECTIVE,
  WELL,
  WELL_RAID_KEYS,
  WITNESSES,
  WITNESSES_ABILITY,
  WITNESS_PSIONIC,
  onlyWitnesses,
  pacifistScore,
  wellTokens,
  witnessSystems,
  witnessesAt,
  witnessesOnMap,
  witnessesToFlip,
} from './pacifist.js'
export { fleetOnMap } from './replenish.js'
export {
  FEUDAL_LAW,
  FOR_A_FIEF_CITY,
  FOR_A_SEAT,
  LORD_TITLES,
  SEATS_AND_FIEFS,
  WARDEN_ACT_TWO,
  WARDEN_OBJECTIVE,
  claimReady,
  claimSlots,
  fiefCities,
  fiefsOf,
  harmOutsideProvokes,
  harmProvokes,
  inFiefOf,
  isVassal,
  lordOf,
  seatCities,
  seatsControlled,
  seatsOnMap,
  vassalsIn,
  wardenScore,
} from './warden.js'
export type { Seat } from './warden.js'
export {
  FEUDAL_COURTS,
  LORDS_GAIN_POWER,
  WARDEN_ACT_THREE,
  courtTokenAt,
  placeableTokens,
  slotOfToken,
} from './feudal-courts.js'
export { ON_WARDENS_LEVY, feastOn, feastSeats, leviable, levyLimit, onWardensLevy } from './warden-cards.js'
export {
  BREAKER_ENDS_WITH_ACT_TWO_FROM,
  BREAKING_WORLDS,
  BREAKING_WORLDS_FROM,
  FOR_A_BREAK,
  FRAGMENTS,
  HAMMER_SHIPS,
  ON_BREAKING_WORLDS,
  PLANET_BREAKER_ACT_TWO,
  PLANET_BREAKER_OBJECTIVE,
  PLANET_BREAKER_START,
  SYCOPHANT_SHIPS,
  UNDER_BREAKING_WORLDS,
  breakDisgraces,
  breakProvokes,
  breakReady,
  brokenWorlds,
  fragmentsOnMap,
  hammerReady,
  hammerToken,
  isBrokenWorld,
  noTokenLeft,
  planetBreakerOf,
  preparePlanets,
  resettlePlanets,
  sycophantPlanets,
  takeableFragments,
} from './planet-breaker.js'
// The Planet Breaker kept for Act III, and Planet-Eater Loose.
export { EATER_HITS, EATER_POWER, PLANET_BREAKER_ACT_THREE, buildingsBroken, securesEater } from './planet-eater.js'
export { STEWARD_OBJECTIVE } from './steward.js'
export { STEWARD_ACT_TWO_OBJECTIVE, quorumCount } from './quorum.js'
export type { QuorumCount } from './quorum.js'
// The Steward kept for Act III, and the card its Act II Resolution card carries there.
export { STEWARD_ACT_THREE, outlawCities, sponsoredAmbition } from './imperial-sponsor.js'
export { navyClusters, navyProvokes } from './navy-reprisal.js'
// The Pathfinder kept for Act III, and the cards that turn on the Portal there.
export {
  PATHFINDER_ACT_THREE,
  PILGRIMS,
  PILGRIMS_ABILITY,
  PILGRIMS_DELIVERED,
  UNDER_PILGRIMS,
  hasPilgrims,
  pilgrimMoves,
  pilgrimsAt,
  pilgrimsDelivered,
  portalToUse,
  seeksTucked,
} from './pilgrims.js'
export { POWER_FOR_A_SHIP, SEEKERS_ASK } from './seek-the-portal.js'
// The Pirate kept for Act III, the Haven, and the Rumors that tell of it.
export {
  FOR_THE_HAVEN,
  HOARD_TO_DECLARE,
  PIRATE_ACT_THREE,
  RUMOR_TOKENS,
  guessable,
  havenTruths,
} from './haven.js'
export {
  RUMORS_OF_THE_HAVEN,
  SHARING_RUMORS,
  agentsOnRumor,
  haven,
  havenKnownTo,
  havenOf,
  rumorSays,
  rumored,
  rumorsOf,
  rumorsPlaced,
  seesRumor,
} from './rumors.js'
export {
  BLIGHT_PIECES,
  CAMPAIGN_BOARD,
  EMPIRE_CLUSTER_PAIRS,
  FREE_CITIES,
  FREE_CITY_SYMBOLS,
  FREE_STARPORTS,
  IMPERIAL_SHIPS,
  PlaceBuilding,
} from './setup.js'

export interface CampaignSetup {
  /** Seating order, two to four players. */
  readonly factions: readonly FactionId[]
  readonly seed: number
  /**
   * Draw the Court deck's lore from the Leaders & Lore Pack's cards as well as the base game's.
   * Off unless asked for.
   */
  readonly expansionLore?: boolean
  /**
   * The fate each player plays: one for every player, each fate to one player at most. Either
   * this or `drawFates`; a game without fates is not played (docs/24 decision 2).
   */
  readonly fates?: Readonly<Partial<Record<FactionId, FateId>>>
  /**
   * Each player draws two Fate cards and keeps one, as the rulebook has it (p6, 2B), instead of
   * `fates` naming them. Not with `fates`.
   */
  readonly drawFates?: boolean
  /**
   * Give the initiative marker to a random player, as the rulebook has it (p4, 1B), instead of
   * the first seat. Off unless asked for, so a game saved without it replays as it was.
   */
  readonly randomInitiative?: boolean
  /**
   * Set the table before the players, as the rulebook orders setup (p4-6): the Court, the Policy,
   * the Empire, the Free cities and the Blight, and then the fates. Off unless asked for, so a
   * game saved without it replays as it was.
   */
  readonly tableFirst?: boolean
  /**
   * Options for development builds and the save script, never offered to players (docs/24
   * decision 7). `dealUnbuiltFates`: the draw at an Intermission deals the next act's whole set,
   * fates not built for it included, and an unbuilt fate is played inert.
   */
  readonly dev?: { readonly dealUnbuiltFates?: boolean }
}

/**
 * The options of a campaign game.
 *
 * Built here so the three things that make a game a campaign — the full board, the non-player
 * colors and this module at the front of the chain — are never assembled by hand. Bot seats are the
 * caller's to add, as in the base game, for `campaignBotForLevel` to play (docs/31).
 */
export function campaignOptions(setup: CampaignSetup): NewGameOptions {
  const fates = setup.fates ?? {}
  if (setup.drawFates === true && Object.keys(fates).length > 0) {
    throw new Error('the fates are either drawn or named, not both')
  }
  if (setup.drawFates !== true) checkFates(setup.factions, fates)
  const asked = {
    ...(setup.expansionLore === true ? { expansionLore: true } : {}),
    ...(Object.keys(fates).length > 0 ? { fates: { ...fates } } : {}),
    ...(setup.drawFates === true ? { drawFates: true } : {}),
    ...(setup.randomInitiative === true ? { randomInitiative: true } : {}),
    ...(setup.tableFirst === true ? { tableFirst: true } : {}),
    ...(setup.dev?.dealUnbuiltFates === true ? { dealUnbuiltFates: true } : {}),
  }
  return {
    board: CAMPAIGN_BOARD,
    factions: [...setup.factions],
    seed: setup.seed,
    npcColors: [...NPC_COLOR_IDS],
    modules: [CAMPAIGN_MODULE],
    // Only what was asked for, so a game set up without an option is the options it always was.
    ...(Object.keys(asked).length > 0 ? { ext: { [CAMPAIGN_MODULE]: asked } } : {}),
  }
}

/** Whether these options describe a campaign game. */
export function isCampaign(options: Pick<NewGameOptions, 'modules'>): boolean {
  return options.modules?.includes(CAMPAIGN_MODULE) ?? false
}

/**
 * The base registry plus the campaign module.
 *
 * A registry only supplies the modules a game's chain names, so a base game run under this one
 * plays exactly as it does under `defaultRegistry()`.
 */
export function campaignRegistry(): RuleRegistry {
  return defaultRegistry().register(CampaignModule)
}
