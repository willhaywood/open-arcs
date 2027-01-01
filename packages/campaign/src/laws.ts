/**
 * The laws in force from the start of Act I, as the hooks the base rules consult.
 *
 * The text is the game's own law cards (`assets/images/empire/aid14`-`aid16`), quoted at each
 * rule, and the campaign rulebook where a rule is not on a card. What is here is everything the
 * base rules have to be told: who controls, who may be harmed or taxed, where a catapult run
 * ends, who fights in whose fleet, what may be repaired or built at, and what it takes to hit a
 * Blight. Two rules are not hooks, because they are questions asked ahead of a base step:
 * Imperial ships travelling with a fleet (`movement.ts`) and the raid on the Free States
 * (`raid.ts`). docs/23 section 8 lists what is still missing.
 */

import {
  BOOK_OF_LIBERATION,
  EMPATHS_BOND,
  GUILD_OVERSEERS,
  Location,
  SPORE_SHIPS,
  contentsOf,
  hasGuild,
  hasLore,
  isFaction,
  loreActive,
  parseFigureId,
  present,
  rules,
} from '@arcs/engine'
import type { ColorId, Continue, FactionId, FigureId, GameState, RuleHooks, RuleResult, SystemId } from '@arcs/engine'

import { buryOfficersOfOutlaws, commandsAnywhere } from './admiral.js'
import { buryRogueAdmiralsOfOutlaws, ignoresTruce, rogueAdmiralsPreludes } from './admiral-cards.js'
import { dealSecrets, seenBy } from './ai/table.js'
import { overseersAllow } from './advocate.js'
import { disciplesOnDeclare, faithfulDeclaresAny, teachReady } from './believer.js'
import { huntsBlight, reapReady } from './blight-cards.js'
import { angerReady } from './blight-hunger.js'
import { spawnReady } from './blight-speaker.js'
import { awakenReady, golemPreludes, hearthRaidable, settleGolems } from './caretaker.js'
import { spyReady } from './partisan.js'
import { afterCapture, chaosPending } from './command-chaos.js'
import {
  armisticeForbids,
  commonwealthOnDeclare,
  commonwealthScores,
  memberBuildsFresh,
  memberBuildsIn,
  memberUses,
} from './commonwealth.js'
import { taxesTypeless } from './consume-lore.js'
import { blightMoves, blightTended } from './blight-move.js'
import {
  attackingBoards,
  attackingDice,
  buildsAtJudges,
  judgesArrayReaches,
  judgesAttackers,
  ownAttack,
  repairsForJudge,
} from './chosen.js'
import { judgesMoves } from './chosen-move.js'
import { campaignCourtSlots, scrapAgainstHegemony } from './court.js'
import { fatesRevealed } from './choose-fate.js'
import { doctrineSides, idealForbids, placeIdeal } from './doctrine.js'
import { frozenOf, trustHolding } from './edicts.js'
import {
  boardAsBuildings,
  boardPieceLabel,
  controlArrayReaches,
  flagshipAsShip,
  flagshipBuilds,
  flagshipDice,
  flagshipIntercept,
  flagshipOf,
  flagshipRaidLimit,
  flagshipSystem,
  hittable,
  judgesFlagshipBuilds,
} from './flagship.js'
import { askConspiracy, conspiracyLock, conspiredThisRound, conspires, noConspiracyLeft } from './conspirator.js'
import { boundByMartialLaw, commandsFleet } from './control.js'
import { flagshipMoves, slipstreamPreludes } from './flagship-move.js'
import { campaignDeck } from './events.js'
import { overseersSearch } from './fate-acts.js'
import { advance } from './fates.js'
import { freeBuilds, paradeOnDeclare } from './founder.js'
import { guildSupremacy } from './guild-supremacy.js'
import { guildmastersOnDeclare } from './guildmasters.js'
import { edenguardCount, noteVault, tycoonsForbid, tycoonsForbidTax, vaultBeforeSettle, vaultHolding } from './guardian.js'
import { revoltReady, spiritSecures } from './freedom-for-all.js'
import { bannerLanes, bannerPower, bannersHit, hegemonPreludes, songReady } from './hegemon.js'
import { leagueHolding, leagueLost, leagueOnDeclare } from './magnate.js'
import { closedForbidsTax, openTaxesAgain, prospects } from './economy.js'
import { monopolyKeeps, warProfiteering } from './monopolies.js'
import {
  onlyWitnesses,
  wellHolding,
  wellOutrage,
  wellPlace,
  wellRaidable,
  wellReturns,
  wellSpendable,
  witnessPreludes,
} from './pacifist.js'
import { pathfinderPreludes, portalSearch } from './pathfinder.js'
import { onlyPilgrims, pilgrimPreludes, portalMoves } from './pilgrims.js'
import { askSycophants, hammerReady, isBrokenWorld, noteSycophants, scrapRefugees, worldsReady } from './planet-breaker.js'
import { fleetRaidCap, fleetRaidDice, hoardHolding, hoardRaidable, hoardSpendable, smuggles, stealIntoHoard } from './pirate.js'
import { onlyAgents, rumorLock } from './rumors.js'
import {
  arsenalBeforeSettle,
  arsenalHolding,
  arsenalLost,
  arsenalRaidable,
  catchArsenal,
  keepOath,
  oathForbids,
  settleOath,
  stealIntoArsenal,
} from './peacekeeper.js'
import { endsImperialRun, imperialMoves } from './movement.js'
import { imperialFighting, regentAttack } from './regent-battle.js'
import { heroOnDeclare } from './peoples-hero.js'
import { stoneOnDeclare } from './stone-speakers.js'
import { ceasefireForbids } from './ceasefires.js'
import { sponsorOnDeclare } from './imperial-sponsor.js'
import { fairRaid } from './judge.js'
import { liaisonPreludes } from './liaisons.js'
import { blightkinCount, seedReady } from './naturalist.js'
import { overdrivePort, passageEnds, passageForbids, passageLanes, restsOnTheDeadLive } from './passages.js'
import { stormsDrawn } from './passage-storms.js'
import { ireForbids, ireForbidsTax, relicCartelWaits } from './redeemer.js'
import { buryCollectorsOfOutlaws, hunterRerolls, lesserRegentPreludes } from './steward-cards.js'
import { bunkerBuilds, bunkerToughness, bunkersHit, vowForbids, vowPaysSecond } from './survivalist.js'
import { hostsReady, manipulateLock } from './happy-hosts.js'
import { keptCaptives } from './kept-captives.js'
import { placingPreludes } from './young-light.js'
import { campaignState, isRegent, judgeFor } from './state.js'
import { authorityReaches } from './steward.js'
import { claimReady, feudalRaze, inFiefOf, settleSeats } from './warden.js'
import { feastForbids, isLevied, levyLabel, levyReady, levyTakesHits, settleLevy } from './warden-cards.js'
import { courtOpenTo, courtRansackOpen } from './feudal-courts.js'
import { witnessMoves } from './witness-move.js'

/*
 * How much the Empire and a commanding regent are worth toward control. Only their order
 * matters: a regent in command outranks the Empire it commands, and the Empire outranks any
 * fleet a player could muster (fifteen ships). The reference uses the same two numbers.
 */
const EMPIRE_CONTROLS = 99
const REGENT_COMMANDS = 999

/** Hits it takes to damage a fresh Blight, and again to destroy a damaged one. */
const BLIGHT_TOUGHNESS = 2

function shipsOf(state: GameState, color: ColorId, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  })
}

/**
 * The Imperial ships that fight for `faction` in `s` (`battleFleet`): a regent's by the Presence
 * Law, unless they are attacking and said they do so without. A regent Martial Law binds brings
 * none to an attack, and is still defended by them: the Truce, which the law leaves alone, says
 * they must be added, and it is no action of theirs (docs/30 section 8.7, ruling 5).
 */
function imperialBeside(state: GameState, faction: FactionId, s: SystemId, role?: 'attacker' | 'defender'): FigureId[] {
  if (!isRegent(state, faction)) return []
  const answer = regentAttack(state, faction, s)
  if (answer === 'alone') return []
  if (answer === undefined && role === 'attacker' && boundByMartialLaw(state, faction)) return []
  if (answer === undefined && !present(state, faction, s) && !commandsAnywhere(state, faction)) return []
  return imperialFighting(state, faction, s)
}

function freshShips(state: GameState, color: ColorId, s: SystemId): number {
  return shipsOf(state, color, s).filter((id) => !state.damaged.includes(id)).length
}

/** A card an Outlaw buries, unless Command Chaos's text is still being resolved: then it waits. */
const afterChaos = (buried: RuleResult | undefined, next: Continue): RuleResult | undefined =>
  buried !== undefined && chaosPending(next) ? undefined : buried

/** The system a piece stands in, or undefined when it is off the map. */
function systemOf(state: GameState, piece: FigureId): SystemId | undefined {
  const at = state.figures.at.get(piece)
  return at?.startsWith('system:') === true ? at.slice('system:'.length) : undefined
}

/**
 * Both are regents and Imperial ships stand in the system: the Imperial Truce keeps `a` from
 * harming or taxing `b`. Rogue Admirals' holder ignores it for their own harm and tax
 * (`admiral-cards.ts`).
 */
function underTruce(state: GameState, a: FactionId, b: ColorId, s: SystemId): boolean {
  if (!isFaction(b) || !isRegent(state, a) || !isRegent(state, b)) return false
  return present(state, 'empire', s) && !ignoresTruce(state, a)
}

export const CAMPAIGN_HOOKS: RuleHooks = {
  // Not a law: the action deck carries the Event cards (`events.ts`).
  actionDeck: campaignDeck,

  // Not laws: what a bot is shown of the campaign's own state, without a rival's secrets, and what
  // stands for those secrets where it tries a choice out.
  seenBy,
  dealSecrets,

  /*
   * Not a law: a search for the Portal is answered at once from the planet only the chooser knows
   * (`pathfinder.ts`), so the Clue it places tells the table something. A joined game will not
   * let it be taken back (`takeBackLock` in the engine). Choosing the planet is the chooser's own
   * secret, and stays open. Guild Overseers, secured, shows its securer the Court deck's Guild
   * cards (`liaisons.ts`), so the secure that took it is not taken back either. Nor is a guess at a
   * Conspiracy, once it is answered (`conspirator.ts`), or Mind Managers' look at a Rival's hand
   * (`happy-hosts.ts`), or an agent on a Rumor, whose player may look at it (`rumors.ts`), or the
   * last choice of a fate, which shows everyone's (`choose-fate.ts`).
   */
  takeBackLock(before, after, actor) {
    if (fatesRevealed(before, after)) return 'the Fate cards were revealed'
    const conspiracies = conspiracyLock(before, after)
    if (conspiracies !== undefined) return conspiracies
    const looked = manipulateLock(before, after) ?? rumorLock(before, after)
    if (looked !== undefined) return looked
    const overseers = (state: GameState): boolean => hasGuild(state, actor, GUILD_OVERSEERS)
    if (overseersSearch(after) && !overseers(before) && overseers(after)) return 'the Court deck was searched'
    const was = portalSearch(before)
    const now = portalSearch(after)
    if (now === undefined || now === was) return undefined
    if (now.found && was?.found !== true) return 'the Portal was found'
    if (now.clues.length > (was?.clues.length ?? 0)) return 'a Clue was placed'
    return undefined
  },

  /*
   * Not a law: Parade Fleets, Merchant League and Stone-Speakers act when their holder declares an
   * ambition (`founder.ts`, `magnate.ts`, `stone-speakers.ts`). A player holds one of them at
   * most, since each is a fate's own and protected; were more held, Parade Fleets would go first
   * and Stone-Speakers last, since it may end the turn. Faithful Disciples adds a pip to the
   * card's actions (`believer.ts`), so it wraps them directly and the others come before it.
   * People's Hero is lore (`peoples-hero.ts`), so any player may come to hold it beside one of
   * them. It changes nothing the others read, and goes before them all. A Guildmasters, which any
   * player may hold too (`guildmasters.ts`), goes before it, as the Guild card it steals may be
   * what People's Hero needs. The Founder's Commonwealth Ambition marker is asked about before
   * that (`commonwealth.ts`), while the declaration is what the table is looking at. What the
   * Sponsored ambition brings its declarer comes before them all (`imperial-sponsor.ts`): it is not
   * theirs to refuse, and it may make them a Regent.
   */
  afterDeclare(state, faction, then) {
    const disciples = disciplesOnDeclare(state, faction, then)
    const inner = disciples ?? then
    const stone = stoneOnDeclare(state, faction, inner)
    const league = leagueOnDeclare(state, faction, stone ?? inner)
    const own = paradeOnDeclare(state, faction, league ?? stone ?? inner) ?? league ?? stone ?? disciples
    const hero = heroOnDeclare(state, faction, own ?? then) ?? own
    const all = guildmastersOnDeclare(state, faction, hero ?? then) ?? hero
    const marked = commonwealthOnDeclare(state, faction, all ?? then) ?? all
    return sponsorOnDeclare(state, faction, marked ?? then) ?? marked
  },

  /*
   * The Imperial Trust is on the First Regent's tile and counts as theirs (`edicts.ts`), and the
   * Merchant League's resources are its holder's (`magnate.ts`). Both are frozen, and "frozen
   * resources still add to your ambitions" (p27). Not a law: the Pirate Hoard's resources count
   * toward its holder's ambitions, as its card reminds (`pirate.ts`), so does the Psionic on the
   * Well of Empathy, held as in a slot (`pacifist.ts`), and the Weapons on Arsenal Keepers are
   * frozen and its holder's (`peacekeeper.ts`), and so are the Material and Fuel in the Captives of
   * Green Vault's (`guardian.ts`).
   */
  alsoHolds(state, faction, resource) {
    const held = [
      trustHolding(state, faction, resource),
      leagueHolding(state, faction, resource),
      hoardHolding(state, faction, resource),
      wellHolding(state, faction, resource),
      arsenalHolding(state, faction, resource),
      vaultHolding(state, faction, resource),
    ].filter((n) => n !== undefined)
    return held.length === 0 ? undefined : held.reduce((a, b) => a + b, 0)
  },

  // Not a law: a Monopoly keeps the supply of its resource for its holder, as a Cartel does. And
  // War Profiteering: "The Warlord ambition now counts the total of Trophies and Weapons icons from
  // resources and cards" (`monopolies.ts`).
  keepsSupply: monopolyKeeps,
  warlordCountsWeapons: warProfiteering,

  // Guild Supremacy: "When scoring, Guild cards count twice" (`guild-supremacy.ts`).
  guildsCountTwice: guildSupremacy,

  // Edenguard Ambition: "There is now a new ambition, Edenguard: control the most Fuel and Material
  // planets" (`guardian.ts`). And Blightkin Ambition's, of the systems with fresh Blight
  // (`naturalist.ts`).
  ambitionCount: (state, faction, ambition) =>
    edenguardCount(state, faction, ambition) ?? blightkinCount(state, faction, ambition),

  // Not a law: the Relic Cartel's discard after scoring is at the same time as the Redeemer's
  // scrap, and may come after it (`redeemer.ts`).
  cartelWaits: relicCartelWaits,

  // Not a law: Golem Beacon's Awaken is open while a Golem stands at a gate its holder controls
  // (`caretaker.ts`), Informants' Spy once a turn with a numbered card in hand (`partisan.ts`), and
  // Spreading the Faith's Teach while the Faithful stack has a card and the Court a target
  // (`believer.ts`), Spore Ships' Spawn while its holder controls a fresh Blight and there is a
  // Blight to place (`blight-speaker.ts`), Song of the Banner's Call Spirits and Call Bodies once a
  // turn each (`hegemon.ts`), and Hammer Fragments' Repair Hammer while a Fragment stands in a
  // system its holder controls, the Planet Hammer's Prepare and Break World, and the Refugees'
  // Resettle (`planet-breaker.ts`), and Claims of Nobility's Claim Fief while a Court card has none
  // attached to it (`warden.ts`), and Spore Guides' Seed while there is a Blight to place and a
  // system with none (`naturalist.ts`), and Happy Hosts' Pacify while its holder controls a damaged
  // ship to capture, and Mind Managers' Manipulate while they have a Captive of a Rival with a card
  // in hand (`happy-hosts.ts`), and Blight Fury's Anger while a Blight Crisis could strike
  // something (`blight-hunger.ts`), and Blight Reapers' Harvest while its holder controls a damaged
  // Blight (`blight-cards.ts`), and Warden's Levy's Levy while a Vassal has a ship to take
  // (`warden-cards.ts`), and Freedom Fighters' Incite Revolt while a damaged ship its holder may
  // harm stands by a fresh Free city (`freedom-for-all.ts`).
  altReady: (state, faction, alt) =>
    awakenReady(state, faction, alt) ??
    spyReady(state, faction, alt) ??
    teachReady(state, faction, alt) ??
    spawnReady(state, faction, alt) ??
    songReady(state, faction, alt) ??
    hammerReady(state, faction, alt) ??
    worldsReady(state, faction, alt) ??
    claimReady(state, faction, alt) ??
    seedReady(state, faction, alt) ??
    hostsReady(state, faction, alt) ??
    angerReady(state, faction, alt) ??
    reapReady(state, faction, alt) ??
    levyReady(state, faction, alt) ??
    revoltReady(state, faction, alt),

  // Not a law: "Broken World planets have no building slots" (`planet-breaker.ts`).
  slotsClosed: isBrokenWorld,

  // Pluralistic Faith: "Faithful cards may declare any ambition, like 7s" (`believer.ts`).
  declaresAny: (state, cardId) => faithfulDeclaresAny(state, cardId) === true,

  // Doctrinal Faith: "Faithful action cards must be played on the same side as the Doctrine", and an
  // ambition declared on the turn of one gets an Ideal where it has none (`doctrine.ts`).
  playSides: doctrineSides,
  markerPlaced: placeIdeal,

  // Not a law: Conspiracies, by which the Conspirator declares with a Conspiracy and no marker
  // (`conspirator.ts`).
  declaresUnmarked: conspires,
  declaredUnmarked: conspiredThisRound,

  // Not a law: the Golems on a Golem Hearth may be raided, 2 keys each (`caretaker.ts`), the
  // resources on the Pirate Hoard, 2 keys each (`pirate.ts`), the Psionic on the Well of Empathy, 2
  // keys each (`pacifist.ts`), and the Weapons on Arsenal Keepers, 2 keys each (`peacekeeper.ts`).
  alsoRaidable: (state, faction) => {
    const held = [
      ...(hearthRaidable(state, faction) ?? []),
      ...hoardRaidable(state, faction),
      ...wellRaidable(state, faction),
      ...arsenalRaidable(state, faction),
    ]
    return held.length === 0 ? undefined : held
  },

  // Not a law: the Pirate Hoard's resources are its holder's to spend, and a resource its holder
  // steals may go onto it (`pirate.ts`). The Well of Empathy's Psionic is its holder's to spend
  // too (`pacifist.ts`). A Weapon Arsenal Keepers' holder steals may go on it (`peacekeeper.ts`).
  alsoSpendable: (state, faction) => {
    const held = [...(hoardSpendable(state, faction) ?? []), ...wellSpendable(state, faction)]
    return held.length === 0 ? undefined : held
  },
  stealInto: (state, thief, token, then) => stealIntoHoard(state, thief, token, then) ?? stealIntoArsenal(state, thief, token, then),

  // Not a law: Vow of Fairness, by which a raid may take the Judge's Trophies and Captives
  // (`judge.ts`).
  raidPieces: fairRaid,

  // Not a law: a Weapon Arsenal Keepers' holder takes is asked onto the card before their slots are
  // settled, so that one with no slot to go to may be kept there (`peacekeeper.ts`). So are the
  // Material and Fuel Green Vault's holder takes, into their Captives (`guardian.ts`).
  beforeSettle: (state, faction, then) => arsenalBeforeSettle(state, faction, then) ?? vaultBeforeSettle(state, faction, then),

  // Not a law: Well of Empathy, "You may hold any number of Psionic on this card", so it is a place
  // to arrange them in. And "When defending in battle, if you take Trophies, return them", which
  // the hit that destroys one counts (`pacifist.ts`, `module.ts`).
  arrangePlaces: wellPlace,
  takesNoTrophies: wellReturns,

  // Feudal Law: "Vassals do not Provoke Outrage if they destroy a Rival Vassal's city in the Fief"
  // (`warden.ts`).
  razeProvokes: feudalRaze,

  // Frozen resources, on the Imperial Trust, the Merchant League and Arsenal Keepers and in Green
  // Vault: "Rivals can steal and take frozen resources" (p21, p27; `edicts.ts`). Only Arsenal
  // Keepers has a raid cost, so a raid takes none of the others'.
  alsoStealable: (state, faction) => {
    const frozen = frozenOf(state, faction)
    return frozen.length === 0 ? undefined : frozen
  },

  // Not a law: Merchant League lost to a Fuel Outrage takes its resources back to the supply
  // (`magnate.ts`), and Arsenal Keepers lost to a Weapon Outrage its Weapons (`peacekeeper.ts`).
  // Golems Sate Their Appetite may scrap either (`consume-lore.ts`).
  cardLost: (state, faction, card) => leagueLost(state, faction, card) ?? arsenalLost(state, faction, card),

  // Not a law: once a kept Caretaker has scrapped Gate Stations, a city at a gate has no type and
  // can still be taxed (`consume-lore.ts`).
  taxesTypeless,

  // Sycophants: "When you Provoke Outrage, ... once per turn you may place 2 fresh ships at a
  // planet of the Outrage type". The offer is noted here and asked by `interrupt`
  // (`planet-breaker.ts`). And not a law: a Psionic Outrage discards the Well of Empathy's Psionic
  // with the rest (`pacifist.ts`).
  outrageProvoked: (state, faction, r) => {
    const emptied = wellOutrage(state, faction, r)
    return noteSycophants(emptied ?? state, faction, r) ?? emptied
  },

  // Not a law: the Admiral's Act II objective counts the Regents' agents they capture
  // (`command-chaos.ts`).
  agentsCaptured: (state, captor, agents) => afterCapture(state, captor, agents, advance),

  // Golem Actions: "You may spend your Awake Golems to optionally take their actions"
  // (`caretaker.ts`). A Flagship's Slipstream Drive, once a turn (`flagship-move.ts`). The
  // Pathfinder's Uncovering Clues (`pathfinder.ts`), and in Act III their Pilgrims, moved
  // (`pilgrims.ts`). The Hegemon's Planting Banners (`hegemon.ts`). The Pacifist's Witnesses,
  // turned to Psionic (`pacifist.ts`). And not laws: The Young Light's and The Prodigal One's
  // Prelude, a Guild card placed by a played Faithful card (`young-light.ts`), the Liaisons', a
  // Guild card attached to declare (`liaisons.ts`), the Lesser Regent's, discarded to declare
  // (`steward-cards.ts`), and Rogue Admirals', discarded to place Imperial ships
  // (`admiral-cards.ts`).
  preludeExtras: (state, faction, then) => [
    ...(golemPreludes(state, faction, then) ?? []),
    ...slipstreamPreludes(state, faction, then),
    ...pathfinderPreludes(state, faction, then),
    ...pilgrimPreludes(state, faction, then),
    ...hegemonPreludes(state, faction, then),
    ...witnessPreludes(state, faction, then),
    ...placingPreludes(state, faction, then),
    ...liaisonPreludes(state, faction, then),
    ...lesserRegentPreludes(state, faction, then),
    ...rogueAdmiralsPreludes(state, faction, then),
  ],

  // Imperial Officers: its holder moves Imperial ships with no Loyal ship alongside
  // (`movement.ts`). And a Flagship moves with none of its player's ships (`flagship-move.ts`), and
  // so do the Pacifist's Witnesses (`witness-move.ts`) and the Blight that Blight Society's holder
  // controls (`blight-move.ts`). The Pathfinder's Use the Portal, which moves only the Pilgrims at
  // it (`pilgrims.ts`). The Judge's ships are last, where none of these is offered for the holder
  // of Judge's Chosen (`chosen-move.ts`).
  moveExtras: (state, faction, then) => {
    const own = [
      ...imperialMoves(state, faction, then),
      ...flagshipMoves(state, faction, then),
      ...witnessMoves(state, faction, then),
      ...blightMoves(state, faction, then),
      ...portalMoves(state, faction, then),
    ]
    return [...own, ...judgesMoves(state, faction, then, own)]
  },

  // Not a law: Song of the Banner, "You may move between planets with Banners as if they were
  // adjacent" (`hegemon.ts`). And Passages & The Twisted Passage: into the map's center from beside
  // a gate with a Passage, and out of it to the planets on the event die (`passages.ts`).
  alsoAdjacent: (state, faction, from) => {
    const lanes = [...(bannerLanes(state, faction, from) ?? []), ...passageLanes(state, from)]
    return lanes.length === 0 ? undefined : lanes
  },

  // The Dead Live: a ship destroyed waits on the card, and not in a supply
  // (`passages.ts`). One on Warden's Levy is returned to its player's (`warden-cards.ts`).
  destroyedTo: (state, piece) => (isLevied(state, piece) ? undefined : restsOnTheDeadLive(state, piece)),

  // Banners of Hegemony: "When scoring Warlord, gain 2 extra Power for each Banner you have in your
  // Trophies" (`hegemon.ts`).
  ambitionBonus: bannerPower,

  // Not a law: Oath of Peace, "You cannot declare Warlord, and you gain no Power from scoring it"
  // (`peacekeeper.ts`). And Doctrinal Faith: an ambition whose Ideal is not the Doctrine's cannot be
  // declared on the turn of a Faithful card, with what Dominant Faith and Repressed Faith add to it
  // in Act III (`doctrine.ts`). And Ire of the Keepers: "You cannot
  // declare the Keeper ambition" (`redeemer.ts`). And Ire of the Tycoons: "You cannot declare
  // Tycoon, and you cannot gain Power from scoring it" (`guardian.ts`). And Vow of Survival: "You
  // cannot declare the Tyrant ambition" (`survivalist.ts`). And the Conspirator cannot with no
  // Conspiracy left to place (`conspirator.ts`).
  mayDeclare: (state, faction, ambition) =>
    noConspiracyLeft(state, faction) ??
    oathForbids(state, faction, ambition) ??
    ireForbids(state, faction, ambition) ??
    tycoonsForbid(state, faction, ambition) ??
    vowForbids(state, faction, ambition) ??
    idealForbids(state, faction, ambition),
  scoresPower: (state, faction, ambition) => oathForbids(state, faction, ambition) ?? tycoonsForbid(state, faction, ambition),

  // Not a law: Vow of Survival, whose holder is paid as second for first place (`survivalist.ts`),
  // and keeps a Captive for each Bunker on the map, as Happy Hosts' does for each Banner they
  // control or nobody does (`kept-captives.ts`).
  firstPaysSecond: vowPaysSecond,
  keepsCaptives: keptCaptives,

  // Commonwealth Ambition: "All Members of the Commonwealth combine ambition values into the
  // Commonwealth to determine place for gaining Power", in the ambition its marker is on
  // (`commonwealth.ts`).
  scoresAsOne: commonwealthScores,

  // Golems: "When a Golem is spent or discarded, flip it to Sleeping and place it in a Rival's
  // empty resource slot", before play goes on (`caretaker.ts`). And Imperial Officers: "Bury this
  // if you are an Outlaw" (`admiral.ts`). And Sycophants' ships, once its holder has provoked
  // Outrage, and the Refugees: "Scrap this if you have the Planet Hammer" (`planet-breaker.ts`).
  // And Tax Collectors and Rogue Admirals, buried by an Outlaw as Imperial Officers is
  // (`steward-cards.ts`, `admiral-cards.ts`). One secured with Command Chaos waits for that card's
  // text, which may make its holder a Regent (`command-chaos.ts`). And not laws: Oath of Peace,
  // "Return every Trophy you gain, except Blight", its owner settling a city sent home, and a
  // Weapon Arsenal Keepers' holder takes without a question of slots, asked about before play goes
  // on (`peacekeeper.ts`). And the Material and Fuel Green Vault's holder has and did not take
  // (`guardian.ts`). And Seats & Fiefs: a Seat goes back with its city, however it left the map,
  // before anything reads it (`warden.ts`), and then the ships on Warden's Levy that its holder has
  // no Fief for (`warden-cards.ts`). And Passage Storms, attached when it is drawn
  // (`passage-storms.ts`). And Against Hegemony: "Scrap this if no Banners are on the map"
  // (`happy-hosts.ts`). And the Conspirator's pick of a token, before what answers a declaration
  // (`conspirator.ts`).
  interrupt: (state, next) =>
    settleSeats(state, next) ??
    settleLevy(state, next) ??
    settleGolems(state, next) ??
    afterChaos(buryOfficersOfOutlaws(state, next), next) ??
    askSycophants(state, next) ??
    scrapRefugees(state, next) ??
    afterChaos(buryCollectorsOfOutlaws(state, next), next) ??
    afterChaos(buryRogueAdmiralsOfOutlaws(state, next), next) ??
    keepOath(state, next) ??
    settleOath(state, next) ??
    catchArsenal(state, next) ??
    stormsDrawn(state, next) ??
    scrapAgainstHegemony(state, next) ??
    askConspiracy(state, next) ??
    noteVault(state, next),

  // The Imperial Council has a court slot of its own while it is In Session (`court.ts`).
  courtSlots: campaignCourtSlots,

  // Not a law: Spirit of Freedom, whose holder may secure a card tied for the most agents on it
  // with a Rival who is no Member of the Commonwealth (`freedom-for-all.ts`).
  securesTied: spiritSecures,

  // Feudal Courts: a Court card with a Fief's Court token is for its Lord and Vassals to influence
  // and secure, and to be Ransacked only for a city destroyed there (`feudal-courts.ts`).
  mayUseCourtCard: courtOpenTo,
  mayRansack: (state, _faction, slot, s) => courtRansackOpen(state, slot, s),

  // Not a law: Guild Overseers closes its holder's Guild card actions unless they place in a
  // declared ambition (`advocate.ts`).
  mayUseGuildActions: overseersAllow,

  /*
   * Imperial Control & Command: "The Empire controls all systems that have any number of fresh
   * Imperial ships." And its Presence Law: "during their turn, Regents command the Imperial Fleet
   * in systems with their Loyal pieces, inheriting Empire control as it applies." Imperial
   * Officers' holder ignores the Presence Law, and commands it with no Loyal piece there
   * (`admiral.ts`). A regent Martial Law binds commands it nowhere (`control.ts`).
   *
   * Not a law: a Flagship "is a fresh Loyal ship" (p22), and so counts as one where it stands
   * (`flagship.ts`).
   */
  ruleValue(state, color, s) {
    if (color === 'empire') return freshShips(state, 'empire', s) > 0 ? EMPIRE_CONTROLS : 0
    // Blight and the Free cities hold no ships and control nothing.
    if (!isFaction(color)) return 0
    const commands =
      commandsFleet(state, color) &&
      state.current === color &&
      freshShips(state, 'empire', s) > 0 &&
      (present(state, color, s) || commandsAnywhere(state, color))
    if (commands) return REGENT_COMMANDS
    return flagshipSystem(state, color) === s ? freshShips(state, color, s) + 1 : undefined
  },

  // Not a law: a Flagship is a ship on the map, so its player is never swept from it and places
  // no ships at the end of a turn, though their starports are on its board (`flagship.ts`).
  hasFleet: (state, faction) => (flagshipOf(state, faction) !== undefined ? true : undefined),

  /*
   * Not a law: with a Flagship, "you cannot build Loyal cities or starports on the map" (p22).
   * That closes the building slots, an annexed building's among them (docs/25 ruling 2). Lore
   * that builds outside the slots, a Cloud City or a gate's building, "does let you place Loyal
   * buildings on the map again" (p25), and the base rule asks nothing of this hook for those.
   */
  mayBuildInSlots: (state, faction) => (flagshipOf(state, faction) !== undefined ? false : undefined),

  // Instead they build on the Flagship's board, and a ship a turn at the Flagship (`flagship.ts`).
  // And Book of Liberation's holder builds Free buildings (`founder.ts`), the Survivalist Bunkers
  // (`survivalist.ts`), and the holder of Judge's Chosen a ship at the Judge's Flagship.
  buildExtras: (state, faction, then) => [
    ...flagshipBuilds(state, faction, then),
    ...judgesFlagshipBuilds(state, faction, then),
    ...freeBuilds(state, faction, then),
    ...bunkerBuilds(state, faction, then),
  ],

  // A building on a Flagship board is named by its slot, "Ship Crane Armor" (`flagship.ts`), and a
  // ship on Warden's Levy by the card (`warden-cards.ts`).
  pieceLabel: (state, id) => boardPieceLabel(state, id) ?? levyLabel(state, id),

  // A Flagship in battle (p23-25; `flagship.ts`): its dice, its Defense Array, the limit on raid
  // dice against its player, and the board that takes its hits. Not a law: the Pirate Fleet opens
  // raid dice the rest shut, on its terms (`pirate.ts`). And Banners of Hegemony: "Banners can be
  // harmed and repaired like buildings", so a defender's Banners take building hits (`hegemon.ts`),
  // and so do Bunkers, 2 for each step (`survivalist.ts`). They open no raid dice, which the base
  // rules read off cities and starports. The Judge's Flagship may attack for the holder of Judge's
  // Chosen, as its ships may (`chosen.ts`).
  battleDice: (state, color, s, role) => {
    if (!isFaction(color)) return undefined
    return role === 'attacker' ? attackingDice(state, color, s) : flagshipDice(state, color, s)
  },
  interceptHits: (state, color, s) => (isFaction(color) ? flagshipIntercept(state, color, s) : undefined),
  raidDice: (state, attacker, enemy, s) =>
    isFaction(enemy) ? fleetRaidDice(state, attacker, enemy, s, flagshipRaidLimit(state, enemy, s)) : undefined,
  raidCap: (state, _attacker, enemy, s) => (isFaction(enemy) ? fleetRaidCap(state, enemy, s) : undefined),
  // Not a law: Hunter Squads rerolls assault dice against an Outlaw (`steward-cards.ts`).
  rerolls: hunterRerolls,
  alsoHit: (state, color, s, role) =>
    isFaction(color)
      ? [
          ...(role === 'attacker' ? attackingBoards(state, color, s) : hittable(state, color, s)),
          ...bannersHit(state, color, s, role),
          ...bunkersHit(state, color, s, role),
        ]
      : undefined,
  buildingHitsToHarm: (_state, piece) => bunkerToughness(piece),
  // Not a law: Warden's Levy, whose ships take the hits on its holder's attack before any other
  // (`warden-cards.ts`).
  hitFirst: levyTakesHits,

  // Lore and a Flagship (p25; `flagship.ts`): the piece is a fresh Loyal ship, and its board's
  // buildings are in its system.
  alsoShips: (state, color, s) => (isFaction(color) ? flagshipAsShip(state, color, s) : undefined),
  alsoBuildings: (state, color, s) => (isFaction(color) ? boardAsBuildings(state, color, s) : undefined),

  /*
   * Imperial Truce: "Regents cannot harm Imperial ships ... and they cannot harm or tax Rival
   * Regents in systems with Imperial ships." Harm means "battle, hit, damage or destroy".
   *
   * The exception the card makes — "hits they take as attacking ships in battle" — is the
   * Imperial ships in a regent's own attacking fleet (`battleFleet`, below), which its self-hits
   * may land on.
   *
   * Rogue Admirals' holder ignores the Truce (`admiral-cards.ts`): they may harm Imperial ships,
   * and Rival Regents where Imperial ships stand (`underTruce`).
   *
   * Passages & The Twisted Passage: no player harms a Rival in the map's center (`passages.ts`).
   *
   * Ceasefires: nobody harms a Rival, the Empire or the Free States in a cluster at Peace without a
   * Weapon to spend (`ceasefires.ts`).
   *
   * Freedom Fighters' Incite Revolt takes no notice of the Truce, and asks `despite` it. The rest
   * here still protects (`freedom-for-all.ts`).
   */
  mayHarm(state, attacker, target, s, despite) {
    if (passageForbids(state, target, s)) return false
    // Not a law: a Witness "cannot be harmed", and there is no battle where there is nothing else
    // of the Pacifist's (`pacifist.ts`).
    if (onlyWitnesses(state, target, s)) return false
    // Nor where a player has only Pilgrims, which take no hits (`pilgrims.ts`), or nothing else but
    // an agent on a Rumor (`rumors.ts`).
    if (onlyPilgrims(state, target, s) || onlyAgents(state, target, s)) return false
    // Ceasefires: harm in a cluster at Peace costs a Weapon, which is asked for as the harm is
    // chosen (`ceasefires.ts`).
    if (ceasefireForbids(state, attacker, target, s)) return false
    const truce = despite !== 'truce'
    if (target === 'empire') return !truce || !isRegent(state, attacker) || ignoresTruce(state, attacker)
    // Book of Liberation: "You cannot harm Free buildings." The Free States have no other pieces.
    if (target === 'free' && hasLore(state, attacker, BOOK_OF_LIBERATION)) return false
    if (truce && underTruce(state, attacker, target, s)) return false
    // Not a law: an Armistice in the Court, "Members of the Commonwealth cannot harm each other or
    // Free buildings" (`commonwealth.ts`).
    if (armisticeForbids(state, attacker, target)) return false
    // And a Feast Day there: players cannot harm each other in Fiefs (`warden-cards.ts`).
    if (feastForbids(state, target, s)) return false
    return undefined
  },

  /*
   * Imperial Truce: "Regents may add Imperial ships when attacking in battle but must add them
   * when defending." And the Presence Law: a regent battles with the Imperial ships in systems
   * where it has pieces of its own.
   *
   * So a regent's fleet in such a system is its own ships and the Empire's, defending always and
   * attacking unless it chose to attack alone (`regent-battle.ts`). The choice is a real one: hits
   * beyond what its own ships can take must land on the Imperial ships it brings, and are lost
   * when it brings none. Those self-hits are the one harm a regent may do an Imperial ship.
   *
   * Imperial ships a regent chose to attack with stay in its fleet until the battle ends, with or
   * without a piece of its own left there. Rogue Admirals' holder attacking another Regent brings
   * the Imperial ships they chose, and the rest defend with that Regent (`imperialFighting`).
   *
   * Imperial Officers' holder, on their turn, battles with the Imperial ships anywhere, with or
   * without ships of their own there (`admiral.ts`). A regent Martial Law binds attacks with none
   * (`imperialBeside`).
   *
   * Not a law: Judge's Chosen's holder attacks with the Judge's ships too, or with those and none
   * of their own (`chosen.ts`). Those ships never defend for them.
   */
  battleFleet(state, color, s, role) {
    if (!isFaction(color)) return undefined
    const attacking = role === 'attacker'
    const others = [...imperialBeside(state, color, s, role), ...(attacking ? judgesAttackers(state, color, s) : [])]
    const own = !attacking || ownAttack(state, color, s)
    if (others.length === 0 && own) return undefined
    return [...(own ? shipsOf(state, color, s) : []), ...others]
  },

  /*
   * Not a law: Rogue Admirals' holder "may attack the Empire alone" (the official FAQ), so not
   * where they have nothing of their own to attack with (`regent-battle.ts`). Galactic Rifles is
   * not a battle, and fires at Imperial ships from a system beside them.
   *
   * Nor does the holder of Judge's Chosen attack the Judge with the Judge's own ships, which defend
   * then: they need ships of their own there, or Imperial ones they command. Those ships do for
   * attacking the Empire.
   */
  mayAttack(state, attacker, enemy, s) {
    const dice = (f: FactionId): number => shipsOf(state, f, s).length + (flagshipDice(state, f, s) ?? 0)
    const judge = judgeFor(state, attacker)
    if (enemy === judge) return dice(attacker) > 0 || imperialBeside(state, attacker, s, 'attacker').length > 0
    if (enemy !== 'empire' || !isRegent(state, attacker)) return undefined
    return dice(attacker) > 0 || (judge !== undefined && dice(judge) > 0)
  },

  /*
   * "If the Empire is defending, the First Regent takes any destroyed Outlaw pieces as
   * Trophies." With no First Regent they go home, which is the base rule for a defender who is
   * not a player. So do a Regent's, which Rogue Admirals' holder attacking the Empire loses.
   */
  takesLosses(state, defender, attacker) {
    return defender === 'empire' && !isRegent(state, attacker) ? campaignState(state).firstRegent : undefined
  },

  /*
   * Repairs beyond a player's own pieces (campaign rulebook p10 and p15): a regent repairs Imperial
   * ships where the Presence Law lets it command them (anywhere, for Imperial Officers' holder on
   * their turn; nowhere, under Martial Law), and whoever controls a system repairs the Free
   * buildings in it. So does a Member of the Commonwealth, wherever the Empire does not control
   * them (`commonwealth.ts`). And Blight Society's holder repairs the Blight they control
   * (`blight-move.ts`), and that of Judge's Chosen the Judge's ships (`chosen.ts`).
   */
  mayRepair(state, faction, piece) {
    const s = systemOf(state, piece)
    if (s === undefined) return undefined
    const owner = parseFigureId(piece).color
    if (owner === 'empire') {
      return commandsFleet(state, faction) && (present(state, faction, s) || commandsAnywhere(state, faction))
    }
    if (owner === 'free') return rules(state, faction, s) || memberUses(state, faction, s)
    if (owner === 'blights') return blightTended(state, faction, s).length > 0
    return repairsForJudge(state, faction, piece) ? true : undefined
  },

  /*
   * The Presence Law: a regent commanding the Imperial Fleet may "build at them" (p10). Where it
   * has a Loyal piece that is the base rule's presence, and what it builds arrives fresh because it
   * controls the system (`ruleValue`, above). Imperial Officers' holder commands the fleet with no
   * Loyal piece there, so on their turn they build at any Imperial ship, a damaged one too, as the
   * reference implementation offers it (`admiral.ts`).
   *
   * Commonwealth Membership: a Member builds beside a Free building the Empire does not control as
   * beside a Loyal one, and what they build that way is fresh (`commonwealth.ts`).
   *
   * Not a law: the holder of Judge's Chosen builds at the Judge's ships (`chosen.ts`).
   */
  mayBuildIn: (state, faction, s) =>
    commandsAnywhere(state, faction) && present(state, 'empire', s)
      ? true
      : (memberBuildsIn(state, faction, s) ?? buildsAtJudges(state, faction, s)),
  buildsFresh: memberBuildsFresh,

  // Not a law: Prospectors, whose holder builds a city on a planet with no piece there
  // (`economy.ts`). A player with a Flagship builds none on the map, whatever opens a slot.
  mayBuildCityIn: prospects,

  /*
   * A Free starport builds ships and launches catapults for whoever controls its system (p15), and
   * for a Member of the Commonwealth where the Empire does not (`commonwealth.ts`).
   *
   * Not a law: Catapult Overdrive, whose holder launches from a Rival's where they control the
   * system, and builds nothing there (`passages.ts`).
   */
  mayUseStarport(state, faction, starport, s, use) {
    if (use === 'catapult' && overdrivePort(state, faction, starport, s)) return true
    if (parseFigureId(starport).color !== 'free') return undefined
    return rules(state, faction, s) || memberUses(state, faction, s)
  },

  /*
   * The Blight is Tough (campaign rulebook p19): two hits to damage a fresh one, two more to
   * destroy a damaged one, and a single hit does nothing. It takes ordinary hits and not
   * building hits, which is where the base rules consult this hook, and a destroyed Blight is
   * the attacker's trophy, which is the base rule for any destroyed piece. An attacker with Blight
   * Hunters needs one hit for each (`blight-cards.ts`).
   */
  hitsToHarm(state, piece, attacker) {
    if (parseFigureId(piece).piece !== 'Blight') return undefined
    return huntsBlight(state, attacker) ? 1 : BLIGHT_TOUGHNESS
  },

  /*
   * Imperial Movement, the three sentences about gates:
   *
   *   "Empire control of gates ends Catapult moves of Outlaw pieces, but not Regent or Imperial
   *    pieces."
   *   "Regent control of gates ends Catapult moves of Outlaw pieces and Rival Regent pieces
   *    alone, but not Imperial nor mixed Regent - Imperial pieces."
   *   "Outlaw control of gates ends Catapult moves of Regent and/or Imperial pieces."
   *
   * A regent moving alone is left to the base rule, which reads rival players only: any rival's
   * control stops it and the Empire's never does. A regent with Imperial ships in its fleet is
   * stopped by an outlaw's control and by nothing else. Martial Law: the Empire's control stops a
   * regent it binds, who has no Imperial ships along.
   *
   * Blight in the gate, fresh or damaged, ends anyone's run (campaign rulebook p19), except Spore
   * Ships' holder's: "When you take a Catapult move, Blight no longer ends it." The card lifts the
   * Blight's stop and nothing else, so its holder's run still ends where a law above ends it. A
   * move that brings Blight along is no Catapult move, whoever makes it (`blight-move.ts`).
   *
   * A move that breaks a gate stops there, and nothing in the Twisted Passage ends the run of
   * Catapult Overdrive's holder (`passages.ts`).
   */
  endsCatapult(state, faction, gate) {
    if (campaignState(state).blightAlong === true) return true
    const passage = passageEnds(state, faction, gate)
    if (passage !== undefined) return passage
    if (present(state, 'blights', gate) && !hasGuild(state, faction, SPORE_SHIPS)) return true
    if (!commandsFleet(state, faction)) return rules(state, 'empire', gate) ? true : undefined
    if (!campaignState(state).escorting) return undefined
    return endsImperialRun(state, faction, gate)
  },

  mayTax(state, faction, city: FigureId, s) {
    const owner = parseFigureId(city).color
    // Closed Economy bars a tax, whatever else would allow it (`economy.ts`).
    if (closedForbidsTax(state, faction, s) === false) return false
    // Imperial Authority: any city the Empire controls, "like they are Loyal, ignoring the
    // Empire's Presence and Truce Laws". A Loyal city is taxed without controlling its system.
    if (authorityReaches(state, faction, s)) return true
    // Not a law: a Flagship's Control Array, from a gate, taxes "any cities in its cluster like
    // they are Loyal" (p25; `flagship.ts`). It lifts no law, so the Truce below still bars a
    // rival regent's city (docs/25 ruling 8). The Judge's does so for the holder of Judge's Chosen
    // (`chosen.ts`).
    const array = controlArrayReaches(state, faction, s) || judgesArrayReaches(state, faction, s)
    // Feudal Law: "A Lord may tax any cities in their Fief, ignoring control" (`warden.ts`). The
    // Truce binds a Regent Lord all the same (the titles' FAQ), so it is read after it.
    const fief = inFiefOf(state, faction, s)
    // A Free city is taxed by whoever controls its system, and has no agent to give up. Empath's
    // Bond taxes "any cities like they are Loyal", and a Free city is one of any. So does a Member
    // of the Commonwealth, one the Empire does not control (`commonwealth.ts`).
    if (owner === 'free') {
      return (
        rules(state, faction, s) ||
        loreActive(state, faction, EMPATHS_BOND) ||
        array ||
        fief ||
        memberUses(state, faction, s)
      )
    }
    if (underTruce(state, faction, owner, s)) return false
    // Not a law: Pirate Smugglers taxes a Rival's city where its holder has a Loyal ship, whoever
    // controls the system (`pirate.ts`).
    return array || fief || smuggles(state, faction, s) ? true : undefined
  },

  // Closed Economy, in a system the Empire controls (`economy.ts`). And not a law: Ire of the
  // Keepers, on a Relic planet its holder does not control (`redeemer.ts`), and Ire of the Tycoons,
  // on a Material or Fuel planet (`guardian.ts`).
  mayTaxLoyal: (state, faction, s) =>
    closedForbidsTax(state, faction, s) ?? ireForbidsTax(state, faction, s) ?? tycoonsForbidTax(state, faction, s),

  // Open Economy: a player's own cities, and for the Magnate anyone's (`economy.ts`).
  taxesAgain: openTaxesAgain,

  /*
   * Imperial Authority: "(Don't take Captives.)" That is said of the tax the card allows. Where
   * its holder could have taxed the city without the card, by controlling the system with no
   * truce in the way, the tax is an ordinary one and takes its captive.
   *
   * The Control Array says the same of the tax it allows (p25), and is read the same way.
   *
   * Pirate Smugglers says it of a city its holder does not control, and is read the same way.
   *
   * Feudal Law is another way to have taxed it without the card, by its Lord, who "still takes
   * Captives from Rival Vassals' cities". It does not lift the Truce, so a tax only Imperial
   * Authority allows takes none.
   */
  taxCaptures(state, faction, city: FigureId, s) {
    const array = controlArrayReaches(state, faction, s) || judgesArrayReaches(state, faction, s)
    if (!authorityReaches(state, faction, s) && !array && !smuggles(state, faction, s)) return undefined
    const allowed = rules(state, faction, s) || inFiefOf(state, faction, s)
    const ordinary = allowed && !underTruce(state, faction, parseFigureId(city).color, s)
    return ordinary ? undefined : false
  },
}
