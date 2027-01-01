/**
 * Fates (campaign rulebook p6 and p8).
 *
 * "Each player draws 2 'A' Fate cards and chooses one", sets up from the setup side of its
 * objective card, and places an objective marker on the Power track. The marker moves down as
 * the objective card says; at 0 the objective is complete.
 *
 * The fates are drawn when the game's options ask for it (`drawFates`, below). Otherwise the
 * options name a fate for every player: no one plays without one (docs/24 decision 2).
 *
 * What each fate does in each act it is built for is its `FateAct` (`fate-acts.ts`): its setup,
 * what moves its objective marker, and its Resolution card, which `resolution.ts` resolves when
 * the act ends. This file is what the table reads of every fate, and the setup and the objective
 * markers of the fates in play.
 */

import {
  BLIGHT_SOCIETY,
  BOOK_OF_LIBERATION,
  CALL_TO_PILGRIMAGE,
  CATAPULT_OVERDRIVE,
  CONSPIRATOR_FARSEERS,
  CLAIMS_OF_NOBILITY,
  COMMAND_CHAOS,
  ADVOCATE_GUILD_LOYALTY,
  Continue as C,
  DEALMAKERS,
  FAITHFUL_DISCIPLES,
  FREEDOM_FIGHTERS,
  GOLEM_BEACON,
  GOLEM_HEARTH,
  GREEN_VAULT,
  GUILDS_WITHDRAW,
  GUILD_FAIR,
  GUILD_INVESTIGATORS,
  GUILD_OVERSEERS,
  HAMMER_FRAGMENTS,
  HAPPY_HOSTS,
  IMPERIAL_AUTHORITY,
  HONOR_GUARD,
  IMPERIAL_OFFICERS,
  INFORMANTS,
  IRE_OF_THE_KEEPERS,
  IRE_OF_THE_TYCOONS,
  LIBRARIANS,
  MERCHANT_LEAGUE,
  MIND_MANAGERS,
  PARADE_FLEETS,
  PASSAGE_STORMS,
  ARSENAL_KEEPERS,
  BLIGHT_FURY,
  BLIGHT_HUNGER,
  OATH_OF_PEACE,
  PEOPLES_HERO,
  OVERLORD_SYCOPHANTS,
  PIRATE_FLEET,
  PIRATE_SMUGGLERS,
  PIRATE_HOARD,
  PLANET_EATER_LOOSE,
  PLANET_HAMMER,
  PORTAL_SEEKERS,
  REDEEMER_RELIC_FENCE,
  REFUGEES,
  SONG_OF_THE_BANNER,
  SOWER_OF_DIVISION,
  SPORE_GUIDES,
  SPORE_SHIPS,
  SPIRIT_OF_FREEDOM,
  SPREADING_THE_FAITH,
  THE_ARBITER,
  THE_PRODIGAL_ONE,
  THE_PROPHET,
  THE_YOUNG_LIGHT,
  VOW_OF_FAIRNESS,
  VOW_OF_SURVIVAL,
  PLOT_TO_KIDNAP,
  PROSPECTORS,
  SEEK_THE_PORTAL,
  STONE_SPEAKERS,
  SYCOPHANTS,
  WARDENS_LEVY,
  WELL_OF_EMPATHY,
  courtCard,
  shuffle,
} from '@arcs/engine'
import type { Action, Ask, FactionId, GameState, RuleResult } from '@arcs/engine'

import { IMPERIAL_FOUNDRIES } from './admiral.js'
import { IMPERIAL_PROTECTORS } from './control.js'
import { ADVOCATES_DEMAND, GUILD_NEGOTIATIONS } from './advocates-demand.js'
import {
  ARMISTICES,
  CALL_FOR_ARMISTICE,
  COMMONWEALTH_AMBITION,
  COMMONWEALTH_MEMBERSHIP,
  FOUNDER_OF_THE_COMMONWEALTH,
  MASS_CALL_FOR_ARMISTICE,
  MEMBER_TITLES,
  UNIONS,
} from './commonwealth.js'
import { GOLEMS_SATE_THEIR_APPETITE } from './consume-lore.js'
import { DOCTRINAL_FAITH, DOMINANT_FAITH, REPRESSED_FAITH, SET_DOCTRINE, SET_LAY_DOCTRINE } from './doctrine.js'
import { CLOSED_AND_OPEN_ECONOMY } from './economy.js'
import { AUTHORITY, IMPERIAL_QUORUM, IMPERIAL_SPONSOR, POLICY_NAME } from './edicts.js'
import { fateAct, fateActOf, isBuilt } from './fate-acts.js'
import { KNOWLEDGE_SET_FREE } from './librarians.js'
import { WITNESSES_ABILITY } from './pacifist.js'
import { REACH_REJECTS_OVERLORD } from './overlord.js'
import { PARTISAN_SEIZING, PARTISAN_SEIZING_LAW } from './partisan.js'
import { CONSPIRACIES, FOILING_CONSPIRACIES, SCORING_CONSPIRACIES } from './conspirator.js'
import { MARTIAL_LAW } from './control.js'
import { BREAKING_GATES } from './gate-wraith.js'
import { EDENGUARD_AMBITION } from './guardian.js'
import { BANNERS_OF_HEGEMONY, PLANTING_BANNERS } from './hegemon.js'
import { BREAKING_THE_FAITH } from './guide-the-flock.js'
import { GUILD_SUPREMACY } from './guild-supremacy.js'
import { GUILDMASTERS } from './guildmasters.js'
import { GAIN_MONOPOLIES, MONOPOLIES, MONOPOLY_CONSENT, WAR_PROFITEERING } from './monopolies.js'
import { PASSAGES_LAW, THE_DEAD_LIVE } from './passages.js'
import { CLUES_TO_THE_PORTAL, UNCOVERING_CLUES } from './pathfinder.js'
import { PILGRIMS_ABILITY } from './pilgrims.js'
import { RUMORS_OF_THE_HAVEN, SHARING_RUMORS } from './rumors.js'
import { BREAKING_WORLDS } from './planet-breaker.js'
import { BLIGHTKIN_AMBITION } from './naturalist.js'
import { REBUKE_OF_THE_KEEPERS } from './redeemer.js'
import { FATES, FATE_SETS, POLICIES, campaignState, withCampaignState } from './state.js'
import type { Act, FateId } from './state.js'
import { JUDGES_CHOSEN, JUDGE_SETS_AGENDA } from './judge.js'
import { BUILDING_BUNKERS, BUNKERS_LAW, CAPTIVE_RELEASE } from './survivalist.js'
import { GUILDS_DECRY_TERROR } from './terror.js'
import { FEUDAL_COURTS, LORDS_GAIN_POWER } from './feudal-courts.js'
import { EMPATHY_FOR_ALL } from './harm.js'
import { REBUKE_OF_THE_EMPATHS, RECONCILE_WITH_THE_OUTRAGED } from './nonviolence.js'
import { CEASEFIRES, PEACE_ACCORDS } from './ceasefires.js'
import { EMPIRE_BALKS_AT_PEACE, PEACE_DIVIDENDS } from './peaceful-reach.js'
import { FEUDAL_LAW, LORD_TITLES, SEATS_AND_FIEFS } from './warden.js'

/** What the table reads of a fate in one act, off its cards for that act. */
export interface FateActInfo {
  /** The objective on the act's objective card. Absent for a fate not built for the act. */
  readonly objective?: string
  /** The cards the fate's setup gives its player, for a table that wants to read them. None for a fate not built. */
  readonly cards: readonly string[]
  /**
   * The laws the fate brings into force, printed as cards of its set: `fNN-xx` and the law's name.
   * `when` is for a law its Resolution card brings in, as the Steward's Imperial Protectors;
   * absent for one its setup does. `failed` is for one that comes only with the objective failed,
   * so that a fate kept for the next act never has it. Absent for a fate that adds none.
   */
  readonly laws?: readonly { readonly id: string; readonly name: string; readonly when?: string; readonly failed?: true }[]
  /**
   * The title cards of its set, which a law of it gives to whichever player meets it: the Warden's
   * six Lords, one for each cluster, and the kept Founder's two. `held` says who has it. Absent for
   * a fate with none.
   */
  readonly titles?: readonly { readonly id: string; readonly name: string; readonly held: string }[]
  /**
   * The edicts the fate adds to the rules booklet, printed as cards of its set, and until when,
   * where a Resolution card scraps one. `when` is for one its Resolution card adds, as the
   * Partisan's Guilds Decry Terror; absent for one its setup does. `failed` is as for a law.
   * Absent for a fate that adds none.
   */
  readonly edicts?: readonly {
    readonly id: string
    readonly name: string
    readonly until?: string
    readonly when?: string
    readonly failed?: true
  }[]
  /**
   * The cards the fate's setup adds to the Summit's rules, printed as cards of its set: the kept
   * Advocate's Guild Negotiations, the kept Caretaker's Knowledge Set Free, the kept Magnate's
   * Monopoly Consent and the kept Pacifist's Reconcile with the Outraged. Absent for a fate that
   * adds none.
   */
  readonly summits?: readonly { readonly id: string; readonly name: string }[]
  /**
   * The fate's own ability cards, which are not Court cards: the fate holds them, so nothing can
   * take them. Printed as cards of its set. Absent for a fate with none.
   */
  readonly abilities?: readonly {
    readonly id: string
    readonly name: string
    /** Who holds it, where that is not the fate's player: the Pathfinder's Clues to the Portal. */
    readonly held?: string
  }[]
  /**
   * Cards of its set the fate gains in play rather than at its setup, and when: the Planet
   * Breaker's Planet Hammer, with the sixth Hammer Fragment. Absent for a fate with none.
   */
  readonly gained?: readonly { readonly id: string; readonly name: string; readonly when: string }[]
  /**
   * Cards of its set that go into the Court in play, and when: the Planet Breaker's Refugees, each
   * on the Court deck when a planet of its type is broken. Absent for a fate with none.
   */
  readonly toCourt?: readonly { readonly id: string; readonly name: string; readonly when: string }[]
  /**
   * Cards of its set in play from its setup that any player may come to have, by an edict of its
   * own: the kept Magnate's five Monopolies. Absent for a fate with none.
   */
  readonly shared?: readonly { readonly id: string; readonly name: string }[]
  /**
   * What moves the objective marker, one short line each, in this project's words: a table's
   * summary of the objective card, which stays the rule. `when` is the condition on all of them.
   * Absent with `objective`.
   */
  readonly advances?: readonly string[]
  readonly when?: string
}

/**
 * What the table reads of a fate. Every fate has a name and a set. The rest is read off the cards
 * of the act the fate is drawn for, and is absent until the fate is built for it: Act I's for the
 * "A" fates, and Act II's for a "B" fate. `fateInfo` reads it for an act.
 */
export interface FateInfo extends FateActInfo {
  readonly name: string
  /** The Fate Set's number. Its cards are `fNN-xx`. */
  readonly set: number
  /**
   * The number in its set of the objective card it plays Act II with, `fNN-xx`: the setup for Act
   * II on one side and the objective on the other. An "A" fate kept turns to a card further on in
   * its set, and a "B" fate plays the first, as every fate does in the act it is drawn for. Absent
   * for a "C" fate, which is drawn after Act II. Read off the cards.
   */
  readonly actTwo?: number
  /** The same for Act III, further on again. Absent for a "C" fate, which plays its first. */
  readonly actThree?: number
  /**
   * The numbers in its set of the Resolution cards it resolves as Acts I and II end. Absent for a
   * "C" fate, as Act III has none.
   */
  readonly resolutions?: Readonly<Partial<Record<Act, number>>>
  /** Act II's, for an "A" fate built for a player who keeps it (docs/29). Absent for any other. */
  readonly kept?: FateActInfo
  /** Act III's, for an "A" or a "B" fate built for a player who keeps it (docs/30). */
  readonly last?: FateActInfo
}

export const FATE: Readonly<Record<FateId, FateInfo>> = {
  steward: {
    name: 'Steward',
    objective: 'Consolidate Your Imperial Power',
    set: 1,
    actTwo: 12,
    actThree: 22,
    resolutions: { 1: 4, 2: 14 },
    cards: [IMPERIAL_AUTHORITY, DEALMAKERS],
    // What its Act I Resolution card carries into Act II (`steward-cards.ts`). Dealmakers goes to
    // the Court deck too, with the objective failed, while the Steward holds it.
    laws: [{ id: IMPERIAL_PROTECTORS, name: 'Imperial Protectors', when: 'from the end of Act I, with the objective complete' }],
    toCourt: [
      ...['f01-05', 'f01-06', 'f01-07'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective complete',
      })),
      ...['f01-09', 'f01-10', 'f01-11'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective failed',
      })),
    ],
    advances: ['the Power of each ambition won'],
    when: 'while First Regent',
    kept: {
      objective: 'Expand the Empire',
      cards: [],
      edicts: [{ id: IMPERIAL_QUORUM, name: 'Imperial Quorum' }],
      // What its Act II Resolution card carries into Act III (`quorum.ts`).
      toCourt: [
        ...['f01-15', 'f01-16', 'f01-17'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective complete',
        })),
        ...['f01-18', 'f01-19', 'f01-20', 'f01-21'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective failed',
        })),
      ],
      advances: [
        "1 for each cluster the Empire controls a system in, at each chapter's end while First Regent",
        "1 for each resource in the Imperial Trust, at each chapter's end, whoever is First Regent",
      ],
    },
    last: {
      objective: 'Entrench the Empire in the Reach',
      cards: [],
      edicts: [
        { id: IMPERIAL_SPONSOR, name: 'Imperial Sponsor' },
        ...POLICIES.map((policy) => ({ id: AUTHORITY[policy], name: `Govern with Authority: ${POLICY_NAME[policy]}` })),
      ],
    },
  },
  founder: {
    name: 'Founder',
    objective: 'Inspire Confidence in the Cause',
    set: 2,
    actTwo: 12,
    actThree: 25,
    resolutions: { 1: 3, 2: 23 },
    cards: [PARADE_FLEETS],
    // What its Act I Resolution card carries into Act II (`founder.ts`).
    gained: [{ id: BOOK_OF_LIBERATION, name: 'Book of Liberation', when: 'at the end of Act I, with the objective complete' }],
    toCourt: [
      ...['f02-05', 'f02-06', 'f02-07'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective complete',
      })),
      ...UNIONS.map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective failed',
      })),
    ],
    advances: ['3 for each ambition won', '1 for each system controlled at a chapter\'s end'],
    when: 'while an Outlaw',
    kept: {
      objective: 'Distribute Power Fairly',
      cards: [],
      laws: [
        { id: COMMONWEALTH_AMBITION, name: 'Commonwealth Ambition' },
        { id: COMMONWEALTH_MEMBERSHIP, name: 'Commonwealth Membership' },
      ],
      titles: [
        { id: FOUNDER_OF_THE_COMMONWEALTH, name: 'Founder of the Commonwealth', held: 'by the Founder' },
        // One for each player. The four are the same card.
        { id: MEMBER_TITLES[0]!, name: 'Member of the Commonwealth', held: 'by every player until they harm a Free building' },
      ],
      edicts: [{ id: CALL_FOR_ARMISTICE, name: 'Call for Armistice' }],
      // What its Act II Resolution card carries into Act III (`freedom-for-all.ts`).
      gained: [{ id: SPIRIT_OF_FREEDOM, name: 'Spirit of Freedom', when: 'at the end of Act II, with the objective complete' }],
      toCourt: [
        ...ARMISTICES.map((id) => ({ id, name: courtCard(id).name, when: 'when a Member attaches it, by Call for Armistice' })),
        ...UNIONS.map((id) => ({ id, name: courtCard(id).name, when: 'at the end of Act II, with the objective failed' })),
      ],
      advances: [
        '2 for each Member of the Commonwealth, when it wins the ambition with its marker',
        "1 for each Free city the Empire does not control, at each chapter's end",
      ],
      when: 'at any time',
    },
    last: {
      objective: 'Secure Freedom for All',
      cards: [FREEDOM_FIGHTERS],
      edicts: [{ id: MASS_CALL_FOR_ARMISTICE, name: 'Mass Call for Armistice' }],
      toCourt: ARMISTICES.map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'when a Member or the Founder attaches it, by Mass Call for Armistice',
      })),
    },
  },
  magnate: {
    name: 'Magnate',
    objective: 'Close Deals with Rivals',
    set: 3,
    actTwo: 12,
    actThree: 25,
    resolutions: { 1: 3, 2: 21 },
    cards: [MERCHANT_LEAGUE],
    // What its Act I Resolution card carries into Act II (`magnate.ts`).
    toCourt: [
      ...['f03-04', 'f03-05', 'f03-06'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective complete',
      })),
      ...['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective failed',
      })),
    ],
    advances: ['2 for each Favor or resource a rival gives', '2 for each export of 3 resources'],
    when: 'in a Summit\'s Negotiations',
    kept: {
      objective: 'Corner the Market',
      cards: [],
      shared: MONOPOLIES,
      laws: [{ id: WAR_PROFITEERING, name: 'War Profiteering' }],
      edicts: [{ id: GAIN_MONOPOLIES, name: 'Gain Monopolies' }],
      summits: [{ id: MONOPOLY_CONSENT, name: 'Monopoly Consent' }],
      // What its Act II Resolution card carries into Act III (`economy.ts`, `extortion.ts`).
      gained: [{ id: PROSPECTORS, name: 'Prospectors', when: 'at the end of Act II, with the objective complete' }],
      toCourt: [
        ...['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective failed while nobody has its Monopoly',
        })),
        ...['f03-23', 'f03-24'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective failed',
        })),
      ],
      advances: [
        '1 for each Monopoly gained from the supply, and none for one taken from a rival',
        "1 for each Monopoly they have, at each chapter's end",
      ],
      when: 'at any time',
    },
    last: {
      objective: 'Escape the Reach, Content with Your Riches',
      cards: [],
      laws: [{ id: CLOSED_AND_OPEN_ECONOMY, name: 'Closed & Open Economy' }],
    },
  },
  advocate: {
    name: 'Advocate',
    objective: 'Prove Yourself to the Overseers',
    set: 4,
    actTwo: 12,
    actThree: 23,
    resolutions: { 1: 4, 2: 15 },
    cards: [GUILD_INVESTIGATORS, GUILD_OVERSEERS],
    // What its Act I Resolution card carries into Act II (`advocate.ts`, `liaisons.ts`). Guild
    // Overseers goes to the Court deck too, whichever the outcome.
    toCourt: [
      ...['f04-05', 'f04-06', 'f04-07', 'f04-08', 'f04-09'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective complete, or failed while holding the most Guild cards of its suit',
      })),
      { id: 'f04-10', name: 'Diplomatic Fiasco', when: 'at the end of Act I, with the objective complete' },
      { id: 'f04-11', name: 'Guild Struggle', when: 'at the end of Act I, with the objective failed' },
    ],
    advances: ['3 for each Guild card Prelude that discards the card', '2 for each Recover'],
    when: 'while holding Guild Overseers',
    kept: {
      objective: 'Connect with the Guilds',
      cards: [],
      edicts: [{ id: ADVOCATES_DEMAND, name: "Advocate's Demand" }],
      summits: [{ id: GUILD_NEGOTIATIONS, name: 'Guild Negotiations' }],
      // What its Act II Resolution card carries into Act III (`guildmasters.ts`).
      toCourt: [
        ...[GUILD_FAIR, ...GUILDMASTERS.map((g) => g.id)].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective complete',
        })),
        { id: GUILDS_WITHDRAW, name: 'Guilds Withdraw', when: 'at the end of Act II, with the objective failed' },
      ],
      advances: ['1 for each different suit of Guild card they have', '1 for each rival with fewer Guild cards'],
      when: "at each chapter's end",
    },
    last: {
      objective: 'Consolidate Guild Supremacy',
      cards: [ADVOCATE_GUILD_LOYALTY],
      laws: [{ id: GUILD_SUPREMACY, name: 'Guild Supremacy' }],
    },
  },
  caretaker: {
    name: 'Caretaker',
    objective: 'Find the Golems',
    set: 5,
    actTwo: 12,
    actThree: 20,
    resolutions: { 1: 7, 2: 16 },
    cards: [GOLEM_BEACON, GOLEM_HEARTH, STONE_SPEAKERS],
    laws: [
      { id: 'f05-05', name: 'Golems' },
      { id: 'f05-06', name: 'Golem Actions' },
    ],
    // What its Act I Resolution card carries into Act II (`caretaker.ts`).
    toCourt: ['f05-08', 'f05-09', 'f05-10', 'f05-11'].map((id) => ({
      id,
      name: courtCard(id).name,
      when: 'at the end of Act I, with the objective complete, or failed while its Golem is in play',
    })),
    advances: ['2 for each Golem held, on each ambition won', '2 each time any player spends a Golem in their Prelude'],
    when: 'at any time',
    kept: {
      objective: "Collect the Galaxy's Knowledge",
      cards: [LIBRARIANS],
      summits: [{ id: KNOWLEDGE_SET_FREE, name: 'Knowledge Set Free' }],
      // What its Act II Resolution card carries into Act III (`golem-worship.ts`).
      toCourt: ['f05-17', 'f05-18', 'f05-19'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act II, with the objective complete',
      })),
      advances: [
        '2 for each lore card secured',
        '1 for each lore card a rival gives them in Negotiations',
        '1 for each rival with fewer lore cards, at the end of a chapter',
      ],
      when: 'at any time',
    },
    last: {
      objective: 'Consume Dangerous Lore',
      cards: [],
      edicts: [{ id: GOLEMS_SATE_THEIR_APPETITE, name: 'Golems Sate Their Appetite' }],
    },
  },
  partisan: {
    name: 'Partisan',
    objective: 'Sow Division in the Reach',
    set: 6,
    actTwo: 15,
    actThree: 24,
    resolutions: { 1: 4, 2: 18 },
    cards: [INFORMANTS],
    abilities: [{ id: PARTISAN_SEIZING, name: 'Partisan Seizing' }],
    // What its Act I Resolution card carries into Act II (`partisan.ts`).
    gained: [
      {
        id: 'f06-10',
        name: 'Galactic Bards',
        when: 'at the end of Act I if the objective is complete, and into the Court deck if not',
      },
    ],
    toCourt: [
      ...['f06-05', 'f06-06', 'f06-07', 'f06-08', 'f06-09'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective complete',
      })),
      ...['f06-11', 'f06-12', 'f06-13', 'f06-14'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective failed',
      })),
    ],
    advances: ['1 each time they get the initiative', '2 for each ambition won without its Outrage'],
    when: 'at any time',
    kept: {
      objective: 'Show Your Leadership',
      cards: [PEOPLES_HERO],
      laws: [{ id: PARTISAN_SEIZING_LAW, name: 'Partisan Seizing' }],
      advances: [
        '1 for each action card played while they have the initiative',
        "1 for each Guild card they have, when they return an Outrage with People's Hero",
      ],
      when: 'at any time',
      // What its Act II Resolution card carries into Act III (`terror.ts`).
      edicts: [
        { id: GUILDS_DECRY_TERROR, name: 'Guilds Decry Terror', when: 'from the end of Act II, with the objective complete' },
      ],
      toCourt: [
        ...['f06-20', 'f06-21'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective complete',
        })),
        ...['f06-22', 'f06-23'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective failed',
        })),
      ],
    },
    last: { objective: 'Form a Dominant Power Bloc', cards: [SOWER_OF_DIVISION] },
  },
  admiral: {
    name: 'Admiral',
    objective: 'Prove Yourself as a New Admiral',
    set: 7,
    actTwo: 12,
    actThree: 19,
    resolutions: { 1: 4, 2: 14 },
    cards: [IMPERIAL_OFFICERS],
    edicts: [{ id: IMPERIAL_FOUNDRIES, name: 'Use Imperial Foundries', until: 'the end of Act I, with the objective failed' }],
    // What its Act I Resolution card carries into Act II (`admiral-cards.ts`). The Court Enforcers
    // go to the Court deck whichever the outcome.
    gained: [{ id: HONOR_GUARD, name: 'Honor Guard', when: 'at the end of Act I, with the objective complete' }],
    toCourt: [
      ...['f07-06', 'f07-07'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective complete',
      })),
      ...['f07-08', 'f07-09'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective complete or failed',
      })),
      ...['f07-10', 'f07-11'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective failed',
      })),
    ],
    advances: [
      '1 for each Imperial ship placed while winning an ambition',
      '1 for each Trophy taken attacking with Imperial ships',
    ],
    when: 'while a Regent',
    kept: {
      objective: "Expand the Navy's Holdings",
      cards: [],
      // Command Chaos, and what its Act II Resolution card carries into Act III
      // (`admiral-cards.ts`).
      toCourt: [
        { id: COMMAND_CHAOS, name: 'Command Chaos', when: 'at the setup of Act II' },
        ...['f07-17', 'f07-18'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective complete',
        })),
        ...['f07-15', 'f07-16'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'at the end of Act II, with the objective failed',
        })),
      ],
      advances: [
        "1 for each planet the Empire controls, at each chapter's end",
        '2 for each Outlaw piece taken as a Trophy in battle',
        '2 for each Regent agent captured',
      ],
      when: 'while a Regent',
    },
    last: {
      objective: 'Keep the Monopoly on Force',
      cards: [],
      laws: [{ id: MARTIAL_LAW, name: 'Martial Law' }],
    },
  },
  believer: {
    name: 'Believer',
    objective: 'Spread the Good Word',
    set: 8,
    actTwo: 20,
    actThree: 29,
    resolutions: { 1: 15, 2: 24 },
    cards: [FAITHFUL_DISCIPLES],
    abilities: [{ id: SPREADING_THE_FAITH, name: 'Spreading the Faith' }],
    laws: [
      { id: 'f08-13', name: 'Faithful Cards' },
      { id: 'f08-14', name: 'Pluralistic Faith' },
    ],
    // What its Act I Resolution card carries into Act II (`believer.ts`, `young-light.ts`). The
    // Faithful cards left in the stack go to the Court deck too, whichever the outcome.
    gained: [{ id: THE_YOUNG_LIGHT, name: 'The Young Light', when: 'at the end of Act I, with the objective complete' }],
    toCourt: [
      { id: PLOT_TO_KIDNAP, name: 'Plot to Kidnap', when: 'at the end of Act I, with the objective complete' },
      ...[THE_PRODIGAL_ONE, 'f08-19'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act I, with the objective failed',
      })),
    ],
    advances: ["the action pips on the top Faithful card of the stack, for each ambition won (10 once it is empty)"],
    when: 'at any time',
    kept: {
      objective: 'Develop the Ideals of your Faith',
      cards: [],
      laws: [
        { id: DOCTRINAL_FAITH, name: 'Doctrinal Faith' },
        {
          id: REPRESSED_FAITH,
          name: 'Repressed Faith',
          when: 'from the end of Act II, with the objective failed, in place of Doctrinal Faith',
          failed: true,
        },
      ],
      edicts: [
        { id: SET_DOCTRINE, name: 'Set Doctrine' },
        {
          id: SET_LAY_DOCTRINE,
          name: 'Set Lay Doctrine',
          when: 'from the end of Act II, with the objective failed, in place of Set Doctrine',
          failed: true,
        },
      ],
      // What its Act II Resolution card carries into Act III (`doctrine.ts`).
      gained: [
        { id: THE_PROPHET, name: 'The Prophet', when: 'at the end of Act II, with the objective complete, for The Young Light' },
      ],
      toCourt: [{ id: 'f08-26', name: 'Secret Order', when: 'at the end of Act II, with the objective failed' }],
      advances: ['the Power of each ambition won that has an Ideal on it'],
      when: 'at any time',
    },
    last: {
      objective: 'Guide the Flock',
      cards: [],
      laws: [
        { id: DOMINANT_FAITH, name: 'Dominant Faith' },
        { id: BREAKING_THE_FAITH, name: 'Breaking the Faith' },
      ],
    },
  },

  // The "B" fates, drawn for Act II (p29). One not built is a name and a set to read.
  pathfinder: {
    name: 'Pathfinder',
    objective: 'Find the Portal',
    set: 9,
    actTwo: 1,
    actThree: 7,
    resolutions: { 2: 4 },
    cards: [],
    abilities: [
      { id: UNCOVERING_CLUES, name: 'Uncovering Clues' },
      { id: CLUES_TO_THE_PORTAL, name: 'Clues to the Portal', held: "the player to the Pathfinder's right" },
    ],
    // What its Act II Resolution card carries into Act III (`seek-the-portal.ts`).
    toCourt: [
      { id: CALL_TO_PILGRIMAGE, name: courtCard(CALL_TO_PILGRIMAGE).name, when: 'at the end of Act II, with the objective complete' },
      { id: PORTAL_SEEKERS, name: courtCard(PORTAL_SEEKERS).name, when: 'at the end of Act II, with the objective failed' },
    ],
    advances: ['1 for each Check Clue placed, but never the last 1', '8 when the Portal token is placed'],
    when: 'at any time',
    last: {
      objective: 'See the Pilgrims Delivered',
      cards: [],
      abilities: [{ id: PILGRIMS_ABILITY, name: 'Pilgrims' }],
      toCourt: [
        { id: SEEK_THE_PORTAL, name: courtCard(SEEK_THE_PORTAL).name, when: 'at the Act III setup' },
        ...['f09-10', 'f09-11'].map((id) => ({
          id,
          name: courtCard(id).name,
          when: 'as the Pathfinder uses the Portal, from under Pilgrims',
        })),
      ],
    },
  },
  hegemon: {
    name: 'Hegemon',
    objective: 'Plant Banners of the New Order',
    set: 10,
    actTwo: 1,
    actThree: 11,
    resolutions: { 2: 5 },
    cards: [SONG_OF_THE_BANNER],
    laws: [{ id: BANNERS_OF_HEGEMONY, name: 'Banners of Hegemony' }],
    abilities: [{ id: PLANTING_BANNERS, name: 'Planting Banners' }],
    // What its Act II Resolution card carries into Act III (`happy-hosts.ts`).
    gained: [{ id: MIND_MANAGERS, name: courtCard(MIND_MANAGERS).name, when: 'at the end of Act II, with the objective complete' }],
    toCourt: [
      ...['f10-07', 'f10-08'].map((id) => ({ id, name: courtCard(id).name, when: 'at the end of Act II' })),
      ...['f10-09', 'f10-10'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act II, with the objective failed',
      })),
    ],
    advances: ['1 for each Banner on the map', 'the same again if they won an ambition'],
    when: 'at the end of each chapter',
    last: { objective: 'Form One Body, One Mind', cards: [HAPPY_HOSTS] },
  },
  'planet-breaker': {
    name: 'Planet Breaker',
    objective: 'Repair the Planet Hammer',
    set: 11,
    actTwo: 1,
    actThree: 12,
    resolutions: { 2: 10 },
    cards: [SYCOPHANTS],
    abilities: [
      { id: HAMMER_FRAGMENTS, name: 'Hammer Fragments' },
      // Its back, turned up with the sixth Fragment.
      { id: BREAKING_WORLDS, name: 'Breaking Worlds' },
    ],
    gained: [{ id: PLANET_HAMMER, name: 'Planet Hammer', when: 'with the sixth Hammer Fragment' }],
    toCourt: [
      ...REFUGEES.map((id) => ({
        id,
        name: courtCard(id).name,
        when: `when a ${courtCard(id).suit ?? ''} planet is broken`,
      })),
      // What its Act II Resolution card carries into Act III (`planet-eater.ts`).
      {
        id: PLANET_EATER_LOOSE,
        name: courtCard(PLANET_EATER_LOOSE).name,
        when: 'at the end of Act II, with the objective failed',
      },
    ],
    advances: ['1 for each Hammer Fragment taken from the map', '6 for a planet broken with the Planet Hammer'],
    when: 'at any time',
    // Its setup gives it no card.
    last: { objective: 'Break the Worlds of the Reach', cards: [] },
  },
  pirate: {
    name: 'Pirate',
    objective: 'Grow Your Hoard of Resources',
    set: 12,
    actTwo: 1,
    actThree: 8,
    resolutions: { 2: 4 },
    cards: [PIRATE_HOARD, PIRATE_FLEET],
    // What its Act II Resolution card gives them, or adds to the Court deck, for Act III
    // (`pirate.ts`).
    gained: [
      {
        id: PIRATE_SMUGGLERS,
        name: courtCard(PIRATE_SMUGGLERS).name,
        when: 'at the end of Act II if the objective is complete, and into the Court deck if not',
      },
    ],
    toCourt: ['f12-06', 'f12-07'].map((id) => ({
      id,
      name: courtCard(id).name,
      when: 'at the end of Act II, with the objective failed',
    })),
    advances: [
      '1 for each resource on their Pirate Hoard',
      '2 for each type of which their Hoard holds more than every rival',
    ],
    when: 'at the end of each chapter',
    last: {
      objective: "Laugh at Your Rivals' Folly",
      cards: [],
      laws: [{ id: RUMORS_OF_THE_HAVEN, name: 'Rumors of the Haven' }],
      summits: [{ id: SHARING_RUMORS, name: 'Sharing Rumors' }],
      toCourt: ['f12-09', 'f12-10'].map((id) => ({ id, name: courtCard(id).name, when: 'at the Act III setup' })),
    },
  },
  'blight-speaker': {
    name: 'Blight Speaker',
    objective: 'Contact an Ancient Intelligence',
    set: 13,
    actTwo: 1,
    actThree: 12,
    resolutions: { 2: 3 },
    cards: [SPORE_SHIPS],
    // What its Act II Resolution card gives them and adds to the Court deck for Act III
    // (`blight-hunger.ts`, `blight-cards.ts`).
    gained: [{ id: BLIGHT_FURY, name: 'Blight Fury', when: 'at the end of Act II, with the objective complete' }],
    toCourt: [
      ...['f13-05', 'f13-06', 'f13-07', 'f13-08'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act II, with the objective complete',
      })),
      { id: 'f13-09', name: courtCard('f13-09').name, when: 'at the end of Act II' },
      ...['f13-10', 'f13-11'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act II, with the objective failed',
      })),
    ],
    advances: [
      '1 for each Blight in a system with their ships, on each ambition won',
      '1 for each Spawn',
    ],
    when: 'at any time',
    last: { objective: 'Gorge the Blight with Bodies', cards: [BLIGHT_HUNGER] },
  },
  pacifist: {
    name: 'Pacifist',
    objective: 'Commit to Pacifism and Spread Empathy',
    set: 14,
    actTwo: 1,
    actThree: 8,
    resolutions: { 2: 4 },
    cards: [WELL_OF_EMPATHY],
    abilities: [{ id: WITNESSES_ABILITY, name: 'Witnesses' }],
    // What its Act II Resolution card carries into Act III (`itinerant-empaths.ts`).
    toCourt: ['f14-05', 'f14-06', 'f14-07'].map((id) => ({
      id,
      name: courtCard(id).name,
      when: 'at the end of Act II, with the objective failed',
    })),
    advances: [
      "2 for no Trophies and 1 for no Captives, at each chapter's end",
      '1 for each Psionic spent in their Prelude while Empath is declared',
    ],
    when: 'at any time',
    last: {
      objective: 'Demonstrate Nonviolence',
      cards: [],
      laws: [{ id: EMPATHY_FOR_ALL, name: 'Empathy for All' }],
      edicts: [{ id: REBUKE_OF_THE_EMPATHS, name: 'Rebuke of the Empaths' }],
      summits: [{ id: RECONCILE_WITH_THE_OUTRAGED, name: 'Reconcile with the Outraged' }],
    },
  },
  peacekeeper: {
    name: 'Peacekeeper',
    objective: 'Restrict the Weapons Supply and Control the Arms Manufacturers',
    set: 15,
    actTwo: 1,
    actThree: 7,
    resolutions: { 2: 4 },
    cards: [OATH_OF_PEACE, ARSENAL_KEEPERS],
    // What its Act II Resolution card carries into Act III (`peacekeeper.ts`). The failed side
    // carries Arsenal Keepers, which is among their cards already.
    toCourt: ['f15-05', 'f15-06'].map((id) => ({
      id,
      name: courtCard(id).name,
      when: 'at the end of Act II, with the objective complete',
    })),
    advances: ['1 for each Weapon they have', '1 for each Weapons planet they control'],
    when: 'at the end of each chapter',
    last: {
      objective: 'A Peaceful Reach',
      cards: [],
      laws: [{ id: CEASEFIRES, name: 'Ceasefires' }],
      edicts: [
        { id: EMPIRE_BALKS_AT_PEACE, name: 'Empire Balks at Peace' },
        { id: PEACE_DIVIDENDS, name: 'Peace Dividends' },
      ],
      summits: [{ id: PEACE_ACCORDS, name: 'Peace Accords' }],
    },
  },
  warden: {
    name: 'Warden',
    objective: "Control the Fiefs' Seats and Lord Over the Fiefs",
    set: 16,
    actTwo: 1,
    actThree: 17,
    resolutions: { 2: 11 },
    cards: [CLAIMS_OF_NOBILITY],
    laws: [
      { id: SEATS_AND_FIEFS, name: 'Seats & Fiefs' },
      { id: FEUDAL_LAW, name: 'Feudal Law' },
    ],
    titles: Object.values(LORD_TITLES).map((title) => ({ ...title, held: 'by the player whose city has the Seat of its cluster' })),
    // What its Act II Resolution card gives them and adds to the Court deck for Act III
    // (`warden-cards.ts`).
    gained: [{ id: WARDENS_LEVY, name: "Warden's Levy", when: 'at the end of Act II, with the objective complete' }],
    toCourt: [
      ...['f16-13', 'f16-14'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act II, with the objective complete',
      })),
      ...['f16-15', 'f16-16'].map((id) => ({
        id,
        name: courtCard(id).name,
        when: 'at the end of Act II, with the objective failed',
      })),
    ],
    advances: ['2 for each Seat they control', '1 for each city on the map in the Fiefs they are Lord of'],
    when: 'at the end of each chapter',
    last: {
      objective: 'Return to the Old Ways',
      cards: [],
      laws: [{ id: FEUDAL_COURTS, name: 'Feudal Courts' }],
      edicts: [{ id: LORDS_GAIN_POWER, name: 'Lords Gain Power' }],
    },
  },

  // The "C" fates, drawn for Act III. One not built has a name and a set, read off the Fate cards.
  overlord: {
    name: 'Overlord',
    objective: 'Rule and Control by Fear Alone',
    set: 17,
    cards: [OVERLORD_SYCOPHANTS],
    edicts: [{ id: REACH_REJECTS_OVERLORD, name: 'Reach Rejects Overlord' }],
    advances: [
      '1 for each resource type they have that matches their Outrage',
      '2 for each planet type they control that matches their Outrage',
    ],
    when: 'at the end of each chapter',
  },
  survivalist: {
    name: 'Survivalist',
    objective: 'Keep the People Safe and Protect Against the Blight',
    set: 18,
    cards: [VOW_OF_SURVIVAL],
    abilities: [{ id: BUILDING_BUNKERS, name: 'Building Bunkers' }],
    laws: [{ id: BUNKERS_LAW, name: 'Bunkers' }],
    edicts: [{ id: CAPTIVE_RELEASE, name: 'Captive Release' }],
    advances: [
      'the lower of the Captives they have and the Bunkers on the map, for each ambition they win',
      '1 for each Blight Crisis at a planet with a Bunker',
    ],
    when: 'as each chapter is scored, and as a Blight Crisis happens',
  },
  redeemer: {
    name: 'Redeemer',
    objective: 'Subdue the Keepers and Shatter the Relics',
    set: 19,
    cards: [IRE_OF_THE_KEEPERS],
    edicts: [{ id: REBUKE_OF_THE_KEEPERS, name: 'Rebuke of the Keepers' }],
    toCourt: [{ id: REDEEMER_RELIC_FENCE, name: 'Relic Fence', when: 'at the setup of Act III, on top of the deck' }],
    advances: [
      '3 if they win Keeper, or it is not declared',
      '2 for each Relic they scrap, any number of them, if they win any ambition',
    ],
    when: 'after each chapter is scored',
  },
  guardian: {
    name: 'Guardian',
    objective: "Give Back to the Land and Guard the Reach's Splendor",
    set: 20,
    cards: [GREEN_VAULT, IRE_OF_THE_TYCOONS],
    laws: [{ id: EDENGUARD_AMBITION, name: 'Edenguard Ambition' }],
    advances: [
      '1 for each Material or Fuel in their Captives, if they win Tyrant, or it is not declared',
      '1 for each Material and Fuel planet they control, if they win Edenguard, or it is not declared',
    ],
    when: 'at the end of each chapter',
  },
  naturalist: {
    name: 'Naturalist',
    objective: 'Live in the Garden',
    set: 21,
    cards: [BLIGHT_SOCIETY, SPORE_GUIDES],
    laws: [{ id: BLIGHTKIN_AMBITION, name: 'Blightkin Ambition' }],
    advances: ['1 for each system they control that has fresh Blight, if they win Blightkin, or it is not declared'],
    when: 'at the end of each chapter',
  },
  'gate-wraith': {
    name: 'Gate Wraith',
    objective: 'Collapse the Gates of the Reach and Control the Twisted Passage',
    set: 22,
    cards: [CATAPULT_OVERDRIVE],
    abilities: [{ id: BREAKING_GATES, name: 'Breaking Gates & Placing Passages' }],
    laws: [
      { id: PASSAGES_LAW, name: 'Passages & The Twisted Passage' },
      { id: THE_DEAD_LIVE, name: 'The Dead Live' },
    ],
    toCourt: [{ id: PASSAGE_STORMS, name: 'Passage Storms', when: 'at the setup of Act III, on top of the deck' }],
    advances: [
      '1 for each Passage on the map, for each ambition they win',
      '1 for each Passage on the map, if they control the Twisted Passage',
    ],
    when: 'at the end of each chapter',
  },
  conspirator: {
    name: 'Conspirator',
    objective: 'Control the Proceedings',
    set: 23,
    cards: [CONSPIRATOR_FARSEERS],
    abilities: [{ id: CONSPIRACIES, name: 'Conspiracies' }],
    laws: [
      { id: SCORING_CONSPIRACIES, name: 'Scoring Conspiracies' },
      { id: FOILING_CONSPIRACIES, name: 'Foiling Conspiracies' },
    ],
    advances: [
      '1 for each Conspiracy still face down, at the end of each chapter',
      '1 for each one revealed that names a player first or tied for first, and 1 back for each other',
      '1 for each wrong guess by a rival, at once',
    ],
    when: 'as the ambitions are scored',
  },
  judge: {
    name: 'Judge',
    objective: 'Balance the Reach',
    set: 24,
    cards: [VOW_OF_FAIRNESS, THE_ARBITER],
    edicts: [{ id: JUDGE_SETS_AGENDA, name: 'Judge Sets Agenda' }],
    titles: [{ id: JUDGES_CHOSEN, name: "Judge's Chosen", held: 'by the rival the Judge names in each Edicts phase' }],
    advances: ['1 for each ambition scored with players tied for first in it'],
    when: 'as each chapter is scored',
  },
}

/** The act a fate is drawn for, by its set: what `FATE` holds of it is read off that act's cards. */
export function actDrawnFor(fate: FateId): Act {
  if ((FATE_SETS.A as readonly FateId[]).includes(fate)) return 1
  return (FATE_SETS.B as readonly FateId[]).includes(fate) ? 2 : 3
}

/**
 * What the table reads of a fate in `act`: Act II's own for an "A" fate kept and built for it, and
 * for any other what is read of it in the act it is drawn for. In Act III, a fate drawn before it
 * has its own for that act, and nothing until it is built.
 */
export function fateInfo(fate: FateId, act: Act): FateActInfo {
  const info = FATE[fate]
  if (act === 3 && actDrawnFor(fate) !== 3) return info.last ?? { cards: [] }
  return act === 2 ? (info.kept ?? info) : info
}

/**
 * The number in its set of the objective card a fate plays `act` with: the first card of the set in
 * the act the fate is drawn for, and one further on in an act it is kept for.
 */
export function objectiveCard(fate: FateId, act: Act): number {
  if (act <= actDrawnFor(fate)) return 1
  return (act === 2 ? FATE[fate].actTwo : FATE[fate].actThree)!
}

/** The Resolution card a fate resolves as `act` ends, `fNN-xx`, or undefined for an act with none. */
export function resolutionCard(fate: FateId, act: Act): string | undefined {
  const { set, resolutions } = FATE[fate]
  const n = resolutions?.[act]
  const two = (x: number): string => String(x).padStart(2, '0')
  return n === undefined ? undefined : `f${two(set)}-${two(n)}`
}

/** The fate a player plays, or undefined before setup has given them one (or in a base game). */
export function fateOf(state: Pick<GameState, 'ext'>, faction: FactionId): FateId | undefined {
  return campaignState(state).fates[faction]
}

/** The fate a player plays, once setup has given every player one. */
export function fateHeld(state: Pick<GameState, 'ext'>, faction: FactionId): FateId {
  const fate = fateOf(state, faction)
  if (fate === undefined) throw new Error(`${faction} has no fate`)
  return fate
}

/** The space a player's objective marker stands on, or undefined before setup has placed it. */
export function objectiveOf(state: Pick<GameState, 'ext'>, faction: FactionId): number | undefined {
  return campaignState(state).objectives[faction]
}

/** The fates a game's options may name: built, one for every seated player, each to one player. */
export function checkFates(
  factions: readonly FactionId[],
  fates: Readonly<Partial<Record<FactionId, FateId>>>,
): void {
  const seen = new Set<FateId>()
  for (const [faction, fate] of Object.entries(fates) as [FactionId, FateId][]) {
    if (!factions.includes(faction)) throw new Error(`${faction} has a fate and no seat`)
    if (!isBuilt(fate, 1)) throw new Error(`the fate ${String(fate)} is not built`)
    if (seen.has(fate)) throw new Error(`the ${FATE[fate].name} is given to two players`)
    seen.add(fate)
  }
  for (const faction of factions) {
    if (fates[faction] === undefined) throw new Error(`${faction} has no fate: name one for every player, or draw them`)
  }
}

/**
 * A fate for every seat: the ones named, and for each seat without one the first of `FATES` that
 * nobody holds. Named fates of seats not in `seats` are dropped. The new-game screen starts its
 * picker from this, and tests name the one fate they are about and let it seat the rest.
 */
export function fatesForSeats(
  seats: readonly FactionId[],
  named: Readonly<Partial<Record<FactionId, FateId>>> = {},
): Partial<Record<FactionId, FateId>> {
  const held = new Set(seats.flatMap((f) => (named[f] === undefined ? [] : [named[f]])))
  const free = FATES.filter((fate) => !held.has(fate))
  return Object.fromEntries(seats.map((f) => [f, named[f] ?? free.shift()!]))
}

/** Where an Act I setup goes on to: it asks nothing, so it goes straight on, to this. */
const SET_UP: Action = { type: 'campaign/fate-set-up' }

/** Setup steps 2C and 2D: each player sets up from their fate's objective card, in turn order. */
export function setUpFates(state: GameState): GameState {
  const { fates } = campaignState(state)
  checkFates(state.factions, fates)
  let next = state
  for (const faction of state.factions) {
    const result = fateAct(fates[faction]!, 1).setUp(next, faction, SET_UP)
    if (result.continue.kind !== 'then' || result.continue.action !== SET_UP) {
      throw new Error(`the ${FATE[fates[faction]!].name}'s Act I setup asks, and Act I's setup cannot`)
    }
    next = result.state
  }
  return next
}

// --- Drawing the fates (p6, 2B) -------------------------------------------------------------------

/** "Each player draws 2 'A' Fate cards." */
export const FATE_CARDS_DRAWN = 2

/** A player's choice of which drawn Fate card to keep. `then` is what setup does once all are revealed. */
export const KeepFate = (faction: FactionId, fate: FateId, then: Action): Action => ({
  type: 'campaign/keep-fate',
  faction,
  fate,
  then,
  label: `Choose the ${FATE[fate].name}`,
})

/**
 * Setup step 2B, when the options ask for the fates to be drawn: "Each player draws 2 'A' Fate
 * cards ... and chooses one secretly. After everyone chooses, reveal them." The eight Act I fates
 * are shuffled and dealt two to each player in turn order, and all are asked at once which to
 * keep. The log names no fate until the last has chosen. The fates not kept go back to the box.
 */
export function dealFates(state: GameState, then: Action): RuleResult {
  const [deck, rng] = shuffle(state.rng, FATES)
  const fateDraw = Object.fromEntries(
    state.factions.map((faction, i) => [faction, deck.slice(i * FATE_CARDS_DRAWN, (i + 1) * FATE_CARDS_DRAWN)]),
  )
  const dealt = withCampaignState({ ...state, rng, log: [...state.log, 'Each player drew two Fate cards'] }, { fateDraw })
  return keepNext(dealt, then)
}

export function performKeepFate(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const fate = action['fate'] as FateId
  const { fateDraw } = campaignState(state)
  const held = fateDraw[faction] ?? []
  if (held.length !== FATE_CARDS_DRAWN || !held.includes(fate)) {
    throw new Error(`${faction} has no choice of the ${FATE[fate].name} to make`)
  }
  const kept = withCampaignState(
    { ...state, log: [...state.log, `${faction} chose a Fate card`] },
    { fateDraw: { ...fateDraw, [faction]: [fate] } },
  )
  return keepNext(kept, action['then'] as Action)
}

/** Everyone still holding two Fate cards chooses; once nobody is, the fates are revealed. */
function keepNext(state: GameState, then: Action): RuleResult {
  const { fateDraw } = campaignState(state)
  const choice = (faction: FactionId): Ask =>
    C.ask(
      faction,
      fateDraw[faction]!.map((fate) => KeepFate(faction, fate, then)),
      'Choose your fate',
    )
  const [next, ...others] = state.factions.filter((faction) => fateDraw[faction]?.length === FATE_CARDS_DRAWN)
  if (next === undefined) return { state: revealFates(state), continue: C.then(then) }
  return { state, continue: C.askAll([choice(next), ...others.map(choice)]) }
}

/**
 * Each player's kept card is revealed, and each sets up from its objective card (2C and 2D). The
 * setup's own line names the fate ("red is the Steward: ..."), so the reveal adds only that it is one.
 */
function revealFates(state: GameState): GameState {
  const { fateDraw } = campaignState(state)
  const fates = Object.fromEntries(state.factions.map((faction) => [faction, fateDraw[faction]![0]!]))
  const revealed = withCampaignState(
    { ...state, log: [...state.log, 'Everyone has chosen, and the Fate cards are revealed'] },
    { fates, fateDraw: {} },
  )
  return setUpFates(revealed)
}

/** "Advance": the objective marker moves down the Power track, and stops at 0. */
export function advance(before: GameState, faction: FactionId, by: number, why: string): GameState {
  const { markerOwed } = campaignState(before)
  const owed = markerOwed?.[faction]
  // A marker that stands too low is owed its place, which moves as the marker does (`partisan.ts`).
  const state =
    owed === undefined || by <= 0
      ? before
      : withCampaignState(before, { markerOwed: { ...markerOwed, [faction]: Math.max(0, owed - by) } })
  const at = objectiveOf(state, faction)
  if (at === undefined || at === 0 || by <= 0) return state
  const to = Math.max(0, at - by)
  const lines = [`${faction} advanced their objective ${at - to} for ${why}: ${to} to go`]
  if (to === 0) lines.push(`${faction} completed their objective`)
  return withCampaignState(
    { ...state, log: [...state.log, ...lines] },
    { objectives: { ...campaignState(state).objectives, [faction]: to } },
  )
}

/**
 * The marker away from 0: by a final objective that can lose ground, the Conspirator's, or to put a
 * Partisan's marker right (`rightMarker` in `partisan.ts`).
 */
export function setBack(state: GameState, faction: FactionId, by: number, why: string): GameState {
  const at = objectiveOf(state, faction)
  if (at === undefined) return state
  return withCampaignState(
    { ...state, log: [...state.log, `${faction}'s objective went back ${by} for ${why}: ${at + by} to go`] },
    { objectives: { ...campaignState(state).objectives, [faction]: at + by } },
  )
}

/**
 * After a chapter is scored: what each first place is worth to its winner's objective.
 * "Winning an ambition means you get first place, so you're not tied" (p8). A fate with no `onWin`
 * moves in play instead: the Magnate's in a Summit (`summit.ts`), the Advocate's as they use their
 * Guild cards (`advocate.ts`), and the Admiral's as Imperial ships are placed and Trophies taken
 * (`admiral.ts`).
 */
export function advanceForWins(state: GameState): GameState {
  let next = state
  for (const win of state.ambitionWins) {
    const by = fateActOf(next, win.faction)?.onWin?.(next, win.faction, win)
    if (by !== undefined) next = advance(next, win.faction, by.by, by.why)
  }
  return next
}

/** As a chapter ends, before its ambitions are scored: each objective that reads the table then. */
export function advanceBeforeScoring(state: GameState): GameState {
  let next = state
  for (const faction of state.factions) {
    const by = fateActOf(next, faction)?.beforeScoring?.(next, faction)
    if (by !== undefined) next = advance(next, faction, by.by, by.why)
  }
  return next
}

/**
 * The chapter's ambitions are scored: what that is worth to each final objective, read on the table
 * as the scoring began, `table`, with the wins and places in `scored` (docs/30 section 4.5).
 */
export function advanceAtScoring(table: GameState, scored: GameState): GameState {
  let next = scored
  for (const faction of table.factions) {
    const by = fateActOf(table, faction)?.atScoring?.(table, faction, scored)
    if (by !== undefined) next = by.by < 0 ? setBack(next, faction, -by.by, by.why) : advance(next, faction, by.by, by.why)
  }
  return next
}

/** "At the end of a chapter": what the map as it stands is worth to each objective that reads it. */
export function advanceForChapterEnd(state: GameState): GameState {
  let next = state
  for (const faction of state.factions) {
    const by = fateActOf(next, faction)?.onChapterEnd?.(next, faction)
    if (by !== undefined) next = advance(next, faction, by.by, by.why)
  }
  return next
}
