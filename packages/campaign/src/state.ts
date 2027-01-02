/**
 * What the campaign keeps in the game state, under its own module id.
 *
 * The engine carries `ext` for exactly this and never reads it, so nothing here is visible to a
 * base rule except through a hook (`laws.ts`).
 */

import type {
  Ambition,
  Ask,
  ColorId,
  Continue,
  DieRoll,
  FactionId,
  FaithfulSide,
  FigureId,
  GameState,
  Resource,
  SystemId,
} from '@arcs/engine'

export const CAMPAIGN_MODULE = 'campaign'

/** The planet symbols on the event die. Gates carry none. */
export const PLANET_SYMBOLS = ['Arrow', 'Crescent', 'Hex'] as const
export type PlanetSymbol = (typeof PLANET_SYMBOLS)[number]

/**
 * The Fate cards, by the act whose draw deals them: the "A" fates at setup (p6), the "B" fates at
 * the Intermission after Act I and the "C" fates after Act II (p29, step F). A fate is the role a
 * player takes for an act: a setup of its own, cards of its own and an objective. A fate kept from
 * one act to the next plays on. Which acts a fate is built for is `FATE_ACTS` (`fate-acts.ts`).
 */
export const FATE_SETS = {
  A: ['steward', 'founder', 'magnate', 'advocate', 'caretaker', 'partisan', 'admiral', 'believer'],
  B: ['pathfinder', 'hegemon', 'planet-breaker', 'pirate', 'blight-speaker', 'pacifist', 'peacekeeper', 'warden'],
  C: ['overlord', 'survivalist', 'redeemer', 'guardian', 'naturalist', 'gate-wraith', 'conspirator', 'judge'],
} as const
export type FateId = (typeof FATE_SETS)['A' | 'B' | 'C'][number]

/** Each act's set of Fate cards. */
export const SET_OF_ACT = { 1: 'A', 2: 'B', 3: 'C' } as const
export type Act = keyof typeof SET_OF_ACT

/** How many chapters each act is: three, three and four (p7). */
export const CHAPTERS_IN_ACT: Readonly<Record<Act, number>> = { 1: 3, 2: 3, 3: 4 }

/** "I", "II", "III": an act as the cards and the rulebook number it. */
export const ACT_NAME: Readonly<Record<Act, string>> = { 1: 'I', 2: 'II', 3: 'III' }

/** The "A" fates, which Act I is played with, all of them built. */
export const FATES = FATE_SETS.A

/** The "B" fates, drawn for Act II. The ones built for it are in `FATE_ACTS` (`fate-acts.ts`). */
export const ACT_TWO_FATES = FATE_SETS.B

/** The three Govern the Imperial Reach cards. The one on top is the Imperial Policy (`edicts.ts`). */
export const POLICIES = ['peace', 'escalation', 'war'] as const
export type Policy = (typeof POLICIES)[number]

/** What the event dice showed, kept so the table can see it and later rules can read it. */
export interface EventRoll {
  readonly chapter: number
  readonly round: number
  readonly roller: FactionId
  readonly outcome: 'crises' | 'edicts'
  /** The number die. */
  readonly cluster: number
  /** The event die's planet symbol. */
  readonly symbol: PlanetSymbol
}

/** One color's ships in a Blight Crisis: what stood in the system, and what the hits did to them. */
export interface BlightStrike {
  /** The Empire, or the player whose Loyal ships these are. */
  readonly whose: ColorId
  /** The ships that stood there before the hits, fresh and damaged. */
  readonly fresh: number
  readonly damaged: number
  /**
   * The hits they took: every hit offered, or as many as it took to destroy them all. A
   * Flagship's board takes hits for its player too, and those are counted here.
   */
  readonly hits: number
  /** How many the hits damaged, and how many they destroyed. */
  readonly nowDamaged: number
  readonly destroyed: number
  /** The ships left standing there after the hits, fresh and damaged. */
  readonly freshLeft: number
  readonly damagedLeft: number
  /**
   * Present where this player's Flagship stands there, which is no ship counted above: the pieces
   * of its board the hits damaged and destroyed, by slot, and how many are left on it.
   */
  readonly flagship?: { readonly nowDamaged: readonly string[]; readonly destroyed: readonly string[]; readonly left: number }
}

/**
 * One step of an event, resolved and held for the table to read (`steps.ts`).
 *
 * An event used to resolve between two questions, with nobody asked anything. Each step is now
 * a stop: the state is the step's result, this says what happened and by which numbers, and the
 * player who rolled sends the game on.
 */
export type EventStep =
  /** The dice (`CampaignState.lastEvent`), and what they lead to as the table stands. */
  | {
      readonly kind: 'roll'
      /**
       * Why they were rolled: an Event card was played, the Council's securer chose the Crises, or
       * the Caretaker ended their turn with Stone-Speakers, which resolves no Edicts.
       */
      readonly from: 'event' | 'council' | 'stone-speakers'
      /** For the Crises: the systems where ships stand with Blight, in the order they resolve. */
      readonly struck: readonly SystemId[]
      /** For the Crises: the systems with Blight and no ship beside it, where nothing happens. */
      readonly quiet: readonly SystemId[]
      /**
       * For the Crises: the systems with ships and Blight that Imperial Protectors spares, as the
       * Empire controls them. Absent when there are none.
       */
      readonly spared?: readonly SystemId[]
      /** For the Crises: the cards players hold whose Crisis resolves, in turn order, and whose they are. */
      readonly fate: readonly { readonly card: string; readonly holder: FactionId }[]
      /** For the Crises: the Vox cards in the Court whose Crisis resolves, left to right. */
      readonly vox: readonly string[]
    }
  /** A Blight Crisis: the Blight in one system, and the ships it hit. */
  | {
      readonly kind: 'blight'
      readonly system: SystemId
      /** Which of the Blight Crises this is, from 1, and how many there are. */
      readonly at: number
      readonly of: number
      /** The Blight there, fresh and damaged, and the hits it deals. */
      readonly fresh: number
      readonly damaged: number
      readonly hits: number
      /** The Imperial ships first, if any stood there, then each player with ships there. */
      readonly strikes: readonly BlightStrike[]
      /** The hits left once the Imperial ships had taken theirs: what each player's ships faced. */
      readonly left: number
      /** The buildings in the system, which a Blight Crisis does not hit. */
      readonly buildings: number
      /** The pieces it destroyed that went onto Blight Hunger, where any did (`blight-hunger.ts`). */
      readonly eaten?: number
      /** Who used Blight Fury's Anger, where that and no event brought the Crisis. */
      readonly anger?: FactionId
    }
  /** A Fate Crisis: one card a player holds, and what its Crisis did (`magnate.ts`). */
  | {
      readonly kind: 'fate'
      readonly card: string
      readonly holder: FactionId
      /** Which of the Fate Crises this is, from 1, and how many there are. */
      readonly at: number
      readonly of: number
      /** What the Crisis did, in the log's words. Empty while it waits on its holder's choice. */
      readonly lines: readonly string[]
    }
  /**
   * A Court Crisis: one Vox card's. It is opened when the card's Crisis begins, so that what
   * the card does can mark it, and is filled and shown when the Crisis is done.
   */
  | {
      readonly kind: 'court'
      readonly card: string
      readonly slot: number
      /** What the Crisis did, in the log's words. Empty until it is done. */
      readonly lines: readonly string[]
      /** The systems it changed, for the map to mark. */
      readonly systems: readonly SystemId[]
    }
  /**
   * The skirmish dice for Planet-Eater Loose as it is secured or ransacked (`planet-eater.ts`),
   * before what they lead to. `faction` rolled them, and sends the game on.
   */
  | {
      readonly kind: 'subdue'
      readonly card: string
      readonly faction: FactionId
      readonly rolls: readonly DieRoll[]
      /** The dice rolled again with Empath's Vision, by their places in the roll. Absent before that. */
      readonly again?: readonly number[]
      readonly hits: number
      /** The hits it takes. */
      readonly needs: number
    }
  /**
   * The Blight a new act's setup spreads (`next-act.ts`), shown a part at a time: one damaged
   * Blight at each gate with no Blight and no ships (step C), then one at the rolled symbol's
   * planet in each cluster, or at the cluster's other planets where that one has Blight (step D).
   * The player with the initiative sends the game on.
   */
  | {
      readonly kind: 'act-blight'
      readonly part: 'gates' | 'planets'
      /** The act being set up. */
      readonly act: Act
      /** For the planets: the symbol the event die showed. */
      readonly symbol: PlanetSymbol | undefined
      /** What the part did, in the log's words. */
      readonly lines: readonly string[]
      /** Where it placed Blight, for the map to mark. */
      readonly systems: readonly SystemId[]
    }
  /**
   * A part of the Edicts (`edicts.ts`): the Imperial Policy changed, the Imperial Demand
   * collected, or the Imperial Action taken. Opened when the part begins, so that ships it places
   * can mark it, and filled and shown when it is done. Whoever did the part sends the game on.
   */
  | {
      readonly kind: 'edict'
      readonly part: 'change' | 'demand' | 'action'
      readonly firstRegent: FactionId
      /**
       * Who did this part under the Imperial Quorum (`quorum.ts`), which gives each to a Regent of
       * its own. Absent under Govern the Imperial Reach, whose parts are all the First Regent's.
       */
      readonly by?: FactionId
      /** The Policy in force: after a change, the new one. */
      readonly policy: Policy
      /** What the part did, in the log's words. Empty until it is done. */
      readonly lines: readonly string[]
      /** Where it placed Imperial ships, for the map to mark. */
      readonly systems: readonly SystemId[]
    }

/**
 * One Negotiation action in a Summit (`summit.ts`): what `from` does, and the rival, `to`, it
 * affects. Each is the rulebook's (p17), with Transfer Asset split by what is handed over.
 */
export type SummitItem =
  /** Cede Control: one of `from`'s pieces on the map is replaced by one of `to`'s. */
  | {
      readonly kind: 'cede'
      readonly from: FactionId
      readonly to: FactionId
      readonly piece: 'Ship' | 'City' | 'Starport'
      readonly system: SystemId
      readonly damaged: boolean
    }
  /** Delegate Authority: one of `from`'s agents on a Court card is replaced by one of `to`'s. */
  | { readonly kind: 'delegate'; readonly from: FactionId; readonly to: FactionId; readonly slot: number }
  /** Promise Favor: an agent from `from`'s supply becomes a Favor `to` holds. */
  | { readonly kind: 'promise'; readonly from: FactionId; readonly to: FactionId }
  /** Transfer Asset, a Favor: one `from` holds, of the player `of`. */
  | { readonly kind: 'favor'; readonly from: FactionId; readonly to: FactionId; readonly of: FactionId }
  /** Transfer Asset, a Captive or a Trophy: one `from` holds, of the color `of`. */
  | {
      readonly kind: 'captive' | 'trophy'
      readonly from: FactionId
      readonly to: FactionId
      readonly of: ColorId
      readonly piece: string
    }
  /**
   * Transfer Asset, a resource from `from`'s slots, or from their Merchant League where `league`
   * is set: its resources are frozen except for this action (`magnate.ts`).
   */
  | {
      readonly kind: 'resource'
      readonly from: FactionId
      readonly to: FactionId
      readonly resource: Resource
      readonly league?: true
    }
  /**
   * Forgive: `from`'s Outrage of a type is cleared, and the agent on it becomes a Favor `to` holds.
   * It is `to`'s action, though what is taken is `from`'s. Only with Reconcile with the Outraged in
   * play, a kept Pacifist's (`nonviolence.ts`).
   */
  | { readonly kind: 'forgive'; readonly from: FactionId; readonly to: FactionId; readonly resource: Resource }
  /**
   * Broker Peace: a cluster at War is turned to Peace, as the two control 2 of its systems between
   * them. It is `from`'s, who controls the more of it. Only with Peace Accords in play, a kept
   * Peacekeeper's (`ceasefires.ts`).
   */
  | { readonly kind: 'peace'; readonly from: FactionId; readonly to: FactionId; readonly cluster: number }
  /** Invite to Empire: `from`, the First Regent, makes the outlaw `to` a regent. */
  | { readonly kind: 'invite'; readonly from: FactionId; readonly to: FactionId }
  /**
   * Transfer Guild Support: a Guild card `from` has. Only with Guild Negotiations in play, a kept
   * Advocate's (`advocates-demand.ts`), and it needs the Advocate's consent.
   */
  | { readonly kind: 'guild'; readonly from: FactionId; readonly to: FactionId; readonly card: string }
  /**
   * Transfer Lore: a lore card `from` has. Only with Knowledge Set Free in play, a kept Caretaker's
   * (`librarians.ts`).
   */
  | { readonly kind: 'lore'; readonly from: FactionId; readonly to: FactionId; readonly card: string }
  /** Transfer Golem: a Golem in `from`'s slots or on their Golem Hearth. Only with that card too. */
  | { readonly kind: 'golem'; readonly from: FactionId; readonly to: FactionId; readonly golem: string }
  /**
   * Share Rumor: an agent from `to`'s supply goes on a Rumor that has one of `from`'s. Only between
   * Rivals of a Pirate kept for Act III, whose Sharing Rumors is in play (`rumors.ts`).
   */
  | { readonly kind: 'rumor'; readonly from: FactionId; readonly to: FactionId; readonly system: SystemId }

/** A deal in a Summit's Negotiations: what one player puts to one rival or more. */
export interface Deal {
  /** Who drew it up. */
  readonly by: FactionId
  /**
   * The rivals it is drawn up with: the first, then any brought in. Its actions are between any two
   * of these players, and each rival in one must accept all of the deal or none (`partiesTo`).
   */
  readonly with: readonly FactionId[]
  /** The Negotiation actions it is made of, in the order they are taken. */
  readonly items: readonly SummitItem[]
  /**
   * Once it is offered, the players it still waits for, in the order they are asked: each rival in
   * it, then those who are no party to it whose consent it needs (`consentsOf`). Absent until then,
   * and once it is there the deal cannot be changed.
   */
  readonly waiting?: readonly FactionId[]
}

/** A Summit in progress (`summit.ts`). */
export interface Summit {
  /** Who called it. The Call to Order is theirs, and the floor starts with them. */
  readonly caller: FactionId
  readonly stage: 'call to order' | 'negotiations'
  /** How many players in a row have passed the floor. When every player has, the Summit ends. */
  readonly quiet: number
  /** The deal being drawn up or waiting on an answer, if there is one. */
  readonly deal: Deal | undefined
  /**
   * The Favors and resources each player has given a rival during this Summit and not had back
   * from them, one entry a gift, as `from>to:what`: a Favor by whose agent it is, a resource by its
   * type. One that comes back strikes the earlier gift off and is kept as a gift of its own. The
   * Magnate's objective reads it (`magnate.ts`).
   */
  readonly given: readonly string[]
  /**
   * The lore cards each player has given a rival during this Summit, as `from>to:card`. The kept
   * Caretaker's objective reads it (`librarians.ts`). Undefined until one is given.
   */
  readonly lores?: readonly string[]
  /** Who has nothing more to offer. The floor passes them over, and counts them as passing. */
  readonly done?: readonly FactionId[]
  /** Who has had the floor in the Negotiations, or has said whether they wait for it. */
  readonly heard?: readonly FactionId[]
  /** The question of the Negotiations being asked, put again as others say if they are done. */
  readonly asking?: Ask
}

export interface CampaignState {
  /**
   * The players inside the Empire. Everyone else at the table is an outlaw.
   *
   * Every player starts as a regent. A regent leaves by an edict's expulsion, by a card that
   * lets them, or in the Call to Order of a Summit they called (`edicts.ts`, `founder.ts`,
   * `summit.ts`). An outlaw comes back by the First Regent's invitation in a Summit, or by
   * reviving an Empire with no regents. The choice between acts is not built.
   */
  readonly regents: readonly FactionId[]
  /** The regent who speaks for the Empire. Set when setup ends. */
  readonly firstRegent: FactionId | undefined
  /**
   * The two clusters the Empire was set up in. The ships move on; the clusters are remembered,
   * because the two-player setup lays its ambition tokens out by them. The Intermission clears
   * the ambition boxes, and so empties this (`intermission.ts`).
   */
  readonly imperialClusters: readonly number[]
  /**
   * True only while the base rules are moving a fleet that Imperial ships are going with
   * (`movement.ts`). Never true in a state a player is asked about.
   */
  readonly escorting: boolean
  /**
   * True only while a move that Blight goes with is being made (`blight-move.ts`), which no gate
   * lets run on. Never set in a state a player is asked about.
   */
  readonly blightAlong: true | undefined
  /** The last roll of the event dice, if there has been one (`events.ts`). */
  readonly lastEvent: EventRoll | undefined
  /** The Imperial Policy: the Govern the Imperial Reach card on top. Rolled when setup ends. */
  readonly policy: Policy
  /**
   * The Imperial Council's face (`court.ts`). In Session it may be influenced and secured;
   * Decided it is closed. It is `decided` until setup deals the Court.
   */
  readonly council: 'in session' | 'decided'
  /** Who secured the Council this round, and so is owed its decision when the round ends. */
  readonly councilSecuredBy: FactionId | undefined
  /**
   * A setup option: whether the lore shuffled into the Court deck is drawn from the Leaders &
   * Lore Pack's cards as well as the base game's fourteen ("You can add any lore cards you want
   * from expansion packs", p5). It arrives in the game's options and is never changed.
   */
  readonly expansionLore: boolean
  /**
   * The fate each player plays, every player once setup has given them one. It arrives in the
   * game's options, or is set when the drawn fates are revealed, and is never changed after.
   */
  readonly fates: Readonly<Partial<Record<FactionId, FateId>>>
  /**
   * A setup option: each player draws two Fate cards and keeps one (p6, 2B), instead of the
   * options naming the fates. It arrives in the game's options and is never changed.
   */
  readonly drawFates: boolean
  /**
   * A setup option: the initiative marker goes to a random player (p4, 1B), instead of the first
   * seat. It arrives in the game's options and is never changed.
   */
  readonly randomInitiative: boolean
  /**
   * A setup option: the table is set (step 1) before the players set up (step 2), as the rulebook
   * orders them, so the fates are drawn with the map, the Court and the Policy in view. It
   * arrives in the game's options and is never changed.
   */
  readonly tableFirst: boolean
  /**
   * A development option: the draw at an Intermission deals the next act's whole set, fates not
   * built for it included, so the next act can be played before enough fates are built (docs/24
   * section 7.1). A fate not built for the act it is played in is inert: no setup, no objective
   * marker and no Resolution. It arrives in the game's options and is never changed.
   */
  readonly dealUnbuiltFates: boolean
  /**
   * The Fate cards each player holds while the fates are drawn (`fates.ts`): the two dealt, then
   * the one kept. Empty before the deal and once the fates are revealed.
   */
  readonly fateDraw: Readonly<Partial<Record<FactionId, readonly FateId[]>>>
  /**
   * Each player's objective marker: the space of the Power track it stands on. It starts
   * where the objective card says and moves down; at 0 the objective is complete (p8).
   */
  readonly objectives: Readonly<Partial<Record<FactionId, number>>>
  /**
   * Where a Partisan's marker should stand, once a pass has stopped at them with no cards in hand
   * and advanced it (`afterPass` in `partisan.ts`): only in a game recorded before a pass skipped
   * such players, and until its marker is put right.
   */
  readonly markerOwed?: Readonly<Partial<Record<FactionId, number>>> | undefined
  /** The Summit in progress, if one is (`summit.ts`). */
  readonly summit: Summit | undefined
  /** The step of an event being read or resolved, if one is (`steps.ts`). */
  readonly step: EventStep | undefined
  /** The Golems with their Awake side up (`caretaker.ts`). Every other Golem is Sleeping. */
  readonly awakeGolems: readonly string[]
  /**
   * What play was about to do when a spent or discarded Golem had to be placed, held while its
   * player chooses where (`caretaker.ts`). Undefined at every other time.
   */
  readonly golemResume: Continue | undefined
  /**
   * Whether the battle last rolled for is one the Admiral attacks in, as a regent, with Imperial
   * ships in the fleet (`admiral.ts`). Its hits and its ransack read it.
   */
  readonly imperialAttack: boolean
  /**
   * A regent's answer, in the battle it is attacking in, to whether the Imperial ships beside it
   * join the attack, and where (`regent-battle.ts`). Kept for the length of that one battle;
   * undefined at every other time, and in a battle where it was not asked.
   *
   * `imperial` is given where Rogue Admirals' holder attacks another Regent: the Imperial ships
   * they bring, the rest defending (`regent-battle.ts`). Absent in every other battle.
   *
   * `judges` is given where the holder of Judge's Chosen attacks beside the Judge's ships: whether
   * those attack for them. `own` is false where the holder's own ships stay out of it, or there are
   * none (`chosen.ts`). Both absent in every other battle, where a holder who is no regent has no
   * answer.
   */
  readonly regentAttack:
    | {
        readonly faction: FactionId
        readonly system: SystemId
        readonly alone: boolean
        readonly imperial?: readonly FigureId[]
        readonly judges?: boolean
        readonly own?: false
      }
    | undefined
  /**
   * Each player's Resolution cards, one for each act they resolved one in, in act order
   * (`resolution.ts`). A fate with no objective marker resolves none. Empty until Act I ends.
   */
  readonly resolutions: Readonly<Partial<Record<FactionId, readonly Resolution[]>>>
  /**
   * Each player's Power as the act ended, after Resolve Fate and before the Intermission halves
   * it: the act's result (`intermission.ts`). Empty until the act ends, and again once the next
   * one begins.
   */
  readonly actPower: Readonly<Partial<Record<FactionId, number>>>
  /**
   * The Fate cards each fate player holds while choosing a fate for the next act (`choose-fate.ts`):
   * the two drawn, or the one held and the one drawn, then the one chosen. Empty before the draw
   * and once the choices are revealed.
   */
  readonly nextFateDraw: Readonly<Partial<Record<FactionId, readonly FateId[]>>>
  /** The fate each fate player chose for the next act, once the choices are revealed. */
  readonly nextFates: Readonly<Partial<Record<FactionId, FateId>>>
  /** The Pathfinder's search for the Portal in Act II (`pathfinder.ts`), from their setup on. */
  readonly portal: PortalSearch | undefined
  /** The Planet Breaker's Hammer Fragments in Act II (`planet-breaker.ts`), from their setup on. */
  readonly hammer: PlanetHammer | undefined
  /**
   * Sycophants' ships, offered once its holder has provoked Outrage, and what play was about to do
   * when the offer was asked (`planet-breaker.ts`). Undefined at every other time.
   */
  readonly sycophants: SycophantsOffer | undefined
  /**
   * The laws a fate's cards brought into force, by card, beyond the three every campaign plays
   * under: the Steward's Imperial Protectors, by its Resolution card (`effects.ts`), and by their
   * setups the Warden's Seats & Fiefs and Feudal Law (`warden.ts`), the kept Partisan's Partisan
   * Seizing (`peoples-hero.ts`), the kept Believer's Doctrinal Faith (`doctrine.ts`), the kept
   * Magnate's War Profiteering (`monopolies.ts`) and the kept Founder's Commonwealth Ambition and
   * Membership (`commonwealth.ts`). The three cards for the Summit are held here too:
   * the kept Advocate's Guild Negotiations (`advocates-demand.ts`), the kept Caretaker's Knowledge
   * Set Free (`librarians.ts`) and the kept Magnate's Monopoly Consent. Undefined while there are
   * none, as in every game begun before the first was built, so that their state is as it was.
   */
  readonly laws: readonly string[] | undefined
  /**
   * The edicts a Resolution card scrapped from the rules booklet, by card (`effects.ts`): the
   * Admiral's Use Imperial Foundries. Undefined while there are none, as in every game begun
   * before the first was built, so that their state is as it was.
   */
  readonly scrappedEdicts: readonly string[] | undefined
  /**
   * The edicts a fate's setup or a Resolution card added to the rules booklet, by card: the
   * Steward's Imperial Quorum, in Act II (`quorum.ts`), and the Partisan's Guilds Decry Terror, for
   * Act III (`terror.ts`). Undefined while there are none, as in every game begun before the first
   * was built, so that their state is as it was.
   */
  readonly edicts: readonly string[] | undefined
  /**
   * Arsenal Keepers' holder and the Weapons in their slots they did not take with the card on:
   * those they held as they gained it, and those they chose to keep (`peacekeeper.ts`). A Weapon
   * is asked about once. Undefined while nobody holds the card, as in every game without it.
   */
  readonly arsenal: ArsenalKept | undefined
  /**
   * Green Vault's holder and the Material and Fuel in their slots they are not asked about: what
   * they held as they gained the card, and what they chose to keep (`guardian.ts`). Undefined while
   * nobody holds it, as in every game without it.
   */
  readonly vault: VaultKept | undefined
  /**
   * The holder of Blight Society who has harmed Blight with the hits they are dealing, and scraps
   * an agent for it once they confirm the damage (`naturalist.ts`). Undefined at every other time.
   */
  readonly blightHarmed: FactionId | undefined
  /**
   * The Rival who has destroyed a Bunker with the hits they are dealing, and scraps one of the
   * Survivalist's Captives once they confirm the damage (`survivalist.ts`). Undefined at every
   * other time.
   */
  readonly bunkerBroken: FactionId | undefined
  /**
   * The Rival who has destroyed cities of the Believer's with the hits they are dealing, and how
   * many: each may take an Ideal off an ambition once they confirm the damage
   * (`guide-the-flock.ts`). Undefined at every other time.
   */
  readonly faithBroken: FaithBroken | undefined
  /**
   * The Captives the holders of Vow of Survival and Happy Hosts have picked to keep, as a chapter
   * that scores Tyrant is about to be scored (`kept-captives.ts`). Undefined at every other time.
   */
  readonly captivesKept: readonly string[] | undefined
  /**
   * What each player's grand ambitions came to at the last scoring in Act III
   * (`grand-ambitions.ts`). Undefined before the first, and in a game where nobody has any.
   */
  readonly grandScored: readonly GrandResult[] | undefined
  /**
   * The answers so far of the players who fulfill their grand ambitions by choice, while a scoring
   * asks them (`grand-ambitions.ts`). Undefined at every other time.
   */
  readonly grandChosen: readonly GrandChoice[] | undefined
  /**
   * The Rival who holds Judge's Chosen, by the last Edicts (`judge.ts`). Undefined while the Judge
   * has it still, as at the start of Act III, and in every game without a Judge.
   */
  readonly chosen: FactionId | undefined
  /**
   * The players whose cities the Oath of Peace sent home, to settle their slots, and what play was
   * about to do when the first was asked (`peacekeeper.ts`). Undefined at every other time.
   */
  readonly oathSettles: OathSettles | undefined
  /**
   * The Seats on the map, each by its cluster with the city it stands above (`warden.ts`): the
   * city's player is Lord of the cluster. Undefined until the Warden's setup takes the 6 Seats.
   */
  readonly seats: Readonly<Partial<Record<number, FigureId>>> | undefined
  /**
   * The Warden's Court tokens on the Court in Act III, by slot: the cluster whose Fief each is of
   * (`feudal-courts.ts`). The rest are in supply. Undefined in a game without them.
   */
  readonly courts: Readonly<Partial<Record<number, number>>> | undefined
  /**
   * How the attacker and the defender of the battle last rolled for stand under Feudal Law, as its
   * dice were rolled (`warden.ts`). Undefined where the law has nothing to say of them, and once the
   * battle's hits are dealt.
   */
  readonly feudal: FeudalNote | undefined
  /**
   * The Doctrine and the Ideals, from a kept Believer's setup on (`doctrine.ts`). Undefined until
   * then, as in every game begun before it was built, so that their state is as it was.
   */
  readonly faith: Faith | undefined
  /**
   * Who has each Monopoly, by its resource, from a kept Magnate's setup on (`monopolies.ts`): empty
   * while nobody has one. Undefined until then, as in every game begun before it was built, so that
   * their state is as it was.
   */
  readonly monopolies: Readonly<Partial<Record<Resource, FactionId>>> | undefined
  /**
   * The Commonwealth, from a kept Founder's setup on (`commonwealth.ts`). Undefined until then, as
   * in every game begun before it was built, so that their state is as it was.
   */
  readonly commonwealth: Commonwealth | undefined
  /**
   * The Twisted Passage, from the Gate Wraith's setup on (`passages.ts`). The gates broken are the
   * board's to say (`BoardVariant.broken`). Undefined until then, as in every game without one.
   */
  readonly passages: Passages | undefined
  /**
   * The Conspiracy tokens, from the Conspirator's setup on (`conspirator.ts`). Undefined until then,
   * as in every game without one.
   */
  readonly conspiracies: Conspiracies | undefined
  /**
   * The clusters at Peace, from a kept Peacekeeper's setup on (`ceasefires.ts`). Every other is at
   * War. Undefined until then, as in every game begun before it was built.
   */
  readonly peaceful: readonly number[] | undefined
  /**
   * Where the Sponsored token is, from a kept Steward's setup in Act III on: on the First Regent
   * tile or in an ambition's box (`imperial-sponsor.ts`). Undefined until then, as in every game
   * begun before it was built.
   */
  readonly sponsored: Ambition | 'tile' | undefined
  /**
   * The Rumor tokens, from a kept Pirate's setup in Act III on (`rumors.ts`). Undefined until then,
   * as in every game begun before it was built.
   */
  readonly rumors: Rumors | undefined
}

/**
 * The face of a Rumor token: a True Rumor that gives the Haven's cluster, the one that gives its
 * symbol, or a False Rumor.
 */
export type RumorFace = 'cluster' | 'symbol' | 'false'

/** A Rumor token on the map. */
export interface Rumor {
  readonly system: SystemId
  /**
   * The Pirate's secret while the token is face down, and that of each Rival with an agent on it.
   */
  readonly face: RumorFace
  /** Whether it is face up, for everyone to see. */
  readonly up: boolean
}

/** A Rival's last guess at the Haven, or undefined for none. */
export interface HavenGuess {
  readonly faction: FactionId
  readonly system: SystemId | undefined
}

/** What the Pirate's cards keep of the Rumor tokens (`rumors.ts`, `haven.ts`). */
export interface Rumors {
  /**
   * The four on the map, in the map's order, which tells nobody anything. None until all are
   * placed.
   */
  readonly placed: readonly Rumor[]
  /**
   * Those the Pirate has placed so far as they set up, in the order they were asked for: all of it
   * theirs alone to know. Undefined once the four are out.
   */
  readonly placing: readonly Rumor[] | undefined
  /** Who has stolen from the Pirate in this battle, until they are asked about an agent for it. */
  readonly stole: FactionId | undefined
  /** How many resources were on the Pirate Hoard as the last scoring began. */
  readonly hoarded: number | undefined
  /** The guesses made as Act III ends, in the order they were made. Undefined before then. */
  readonly guesses: readonly HavenGuess[] | undefined
  /** The Haven, once Act III has ended and it is known to all. */
  readonly known: SystemId | undefined
}

/** A Conspiracy face down in an ambition box. */
export interface PlacedConspiracy {
  readonly ambition: Ambition
  /** The player color on its other side, one nobody may be playing. The Conspirator's secret. */
  readonly color: FactionId
  /** The colors a Rival has guessed for it and been wrong, which everyone knows. */
  readonly ruledOut: readonly FactionId[]
}

/** What the Conspirator's cards keep of the Conspiracy tokens (`conspirator.ts`). */
export interface Conspiracies {
  /** The color of each token the Conspirator has yet to place. Their secret too. */
  readonly supply: readonly FactionId[]
  /** Those face down in the ambition boxes, in the order they were placed. */
  readonly placed: readonly PlacedConspiracy[]
  /**
   * The ambition a token is to be put on, until it is. `resume` is what play was about to do, held
   * while the Conspirator picks the token.
   */
  readonly placing: { readonly ambition: Ambition; readonly resume: Continue | undefined } | undefined
  /** The round of this chapter the Conspirator last declared an ambition in, with a token for it. */
  readonly declaredIn: number | undefined
  /** How many guesses Rivals have made. */
  readonly guesses: number
}

/** What the Gate Wraith's cards keep of the Twisted Passage (`passages.ts`). */
export interface Passages {
  /** The symbol on the event die in the map's center: a move out goes to a planet with it. */
  readonly exit: PlanetSymbol
  /**
   * True only while a move that stops at the gate it reaches is being made: one that breaks it, or
   * a plain move beside a starport that could have (`gate-wraith.ts`). Never true in a state a
   * player is asked about.
   */
  readonly stopping: boolean
  /** The player making the moves Passage Storms gives, when it is secured (`passage-storms.ts`). */
  readonly storming: FactionId | undefined
  /** Whether Passage Storms is in the Court, attached when it was drawn. */
  readonly stormsAttached: boolean
  /**
   * What play was about to do when Passage Storms was drawn, held while the player with the
   * initiative chooses the card it is attached to. Undefined at every other time.
   */
  readonly stormsResume: Continue | undefined
}

/** The Commonwealth a kept Founder leads in Act II (`commonwealth.ts`). */
export interface Commonwealth {
  /** Its Members, in seat order. One who harms a Free building leaves it for good. */
  readonly members: readonly FactionId[]
  /**
   * The ambition whose box has the Commonwealth Ambition marker, or undefined while the Founder has
   * it.
   */
  readonly marker: Ambition | undefined
}

/** Cities of the Believer's a Rival has destroyed with one lot of hits (`guide-the-flock.ts`). */
export interface FaithBroken {
  readonly by: FactionId
  readonly cities: number
}

/** The faith a kept Believer develops in Act II (`doctrine.ts`). */
export interface Faith {
  /** The side of the Doctrine card that is up: the side Faithful cards are played on. */
  readonly doctrine: FaithfulSide
  /** The Ideal on each ambition that has one, by the side that is up. */
  readonly ideals: Readonly<Partial<Record<Ambition, FaithfulSide>>>
}

/** Two players in an attack under Feudal Law (`warden.ts`). */
export interface FeudalNote {
  /** Who attacks, in a battle or with Galactic Rifles. */
  readonly faction: FactionId
  readonly enemy: ColorId
  readonly system: SystemId
  /** One is the other's Lord there, and the attack is harm; or both are Vassals of another. */
  readonly tie: 'harm' | 'vassals'
}

/** The Weapons Arsenal Keepers' holder has and was not asked about (`peacekeeper.ts`). */
export interface ArsenalKept {
  readonly holder: FactionId
  readonly kept: readonly string[]
}

/** The Material and Fuel Green Vault's holder has and is not asked about (`guardian.ts`). */
export interface VaultKept {
  readonly holder: FactionId
  readonly kept: readonly string[]
}

/** One grand ambition as it was tested: whether it was fulfilled, and what was on the table. */
export interface GrandTest {
  readonly asks: string
  readonly met: boolean
  /** `no Rival first in Tyrant`, or `blue first in Tyrant`. */
  readonly why: string
}

/** A grand ambition a player fulfills by choice, as they answered it. */
export interface GrandChoice extends GrandTest {
  readonly faction: FactionId
}

/** What a player's two grand ambitions came to at a scoring, and the Power they paid. */
export interface GrandResult {
  readonly faction: FactionId
  readonly tests: readonly GrandTest[]
  readonly power: number
}

/** Owners settling their slots after the Oath of Peace sent a city home (`peacekeeper.ts`). */
export interface OathSettles {
  readonly owners: readonly FactionId[]
  /** What play was about to do when the first owner was asked. Undefined until they are. */
  readonly resume: Continue | undefined
}

/** The Planet Breaker's Hammer Fragments (`planet-breaker.ts`). */
export interface PlanetHammer {
  readonly planetBreaker: FactionId
  /** The planets with a Hammer Fragment on them, in the board's order. The ones taken are on the card. */
  readonly fragments: readonly SystemId[]
  /** The planet the Hammer token stands at, once Prepared there. Undefined while it is off the map. */
  readonly token?: SystemId
  /** The planets broken, each with a Broken World token, in the order they broke. Absent before the first. */
  readonly broken?: readonly SystemId[]
}

/** Sycophants' offer of ships, noted as its holder provokes Outrage (`planet-breaker.ts`). */
export interface SycophantsOffer {
  readonly faction: FactionId
  /** The types of each Outrage provoked since it was noted: its ships go at a planet of one of them. */
  readonly types: readonly Resource[]
  /** What play was about to do when the offer was asked. Undefined until it is. */
  readonly resume: Continue | undefined
}

/** A Clue token at a planet: a Check, or an X. */
export interface Clue {
  readonly system: SystemId
  readonly kind: 'check' | 'x'
}

/**
 * The Pathfinder's search for the Portal (`pathfinder.ts`). `planet` is the secret: chosen by
 * `chooser` at the Pathfinder's setup and kept off every screen but theirs. Nothing in a client's
 * state can be kept from it, as a rival's hand cannot (docs/26 section 1).
 */
export interface PortalSearch {
  readonly pathfinder: FactionId
  /** The player to the Pathfinder's right, who holds Clues to the Portal. */
  readonly chooser: FactionId
  /** The planet the Portal is at. Undefined until it is chosen. */
  readonly planet: SystemId | undefined
  /** The Clue tokens on the map, the first placed first. */
  readonly clues: readonly Clue[]
  /** Whether the Portal token has been placed: the Clues and both ability cards are scrapped. */
  readonly found: boolean
}

/** A player's Resolution card for one act, as the act left it (`resolution.ts`). */
export interface Resolution {
  /** The act it ended. */
  readonly act: Act
  readonly fate: FateId
  readonly completed: boolean
  /** The space the objective marker stood on: how far short a failed objective fell. */
  readonly short: number
  /** The Power the failure cost, which is `short` and can take the player below 0. 0 if completed. */
  readonly powerLost: number
  /**
   * The card's steps for the outcome, worked out from the table, in this project's words: what
   * each of its effects says (`describeEffect`).
   */
  readonly steps: readonly string[]
  /**
   * Whether the card's side was applied: only once every card it names has rules, and not before
   * (`applyEffects`). Until then the steps are listed and change nothing.
   */
  readonly applied: boolean
}

const NOT_STARTED: CampaignState = {
  regents: [],
  firstRegent: undefined,
  imperialClusters: [],
  escorting: false,
  blightAlong: undefined,
  lastEvent: undefined,
  policy: 'peace',
  council: 'decided',
  councilSecuredBy: undefined,
  expansionLore: false,
  fates: {},
  drawFates: false,
  randomInitiative: false,
  tableFirst: false,
  dealUnbuiltFates: false,
  fateDraw: {},
  objectives: {},
  summit: undefined,
  step: undefined,
  awakeGolems: [],
  golemResume: undefined,
  imperialAttack: false,
  regentAttack: undefined,
  resolutions: {},
  actPower: {},
  nextFateDraw: {},
  nextFates: {},
  portal: undefined,
  hammer: undefined,
  sycophants: undefined,
  laws: undefined,
  scrappedEdicts: undefined,
  edicts: undefined,
  arsenal: undefined,
  vault: undefined,
  blightHarmed: undefined,
  bunkerBroken: undefined,
  faithBroken: undefined,
  captivesKept: undefined,
  grandScored: undefined,
  grandChosen: undefined,
  chosen: undefined,
  oathSettles: undefined,
  seats: undefined,
  courts: undefined,
  feudal: undefined,
  faith: undefined,
  monopolies: undefined,
  commonwealth: undefined,
  passages: undefined,
  conspiracies: undefined,
  peaceful: undefined,
  sponsored: undefined,
  rumors: undefined,
}

/**
 * What `campaignState` has read, by what it read it from. Nearly every rule asks for it, and a bot
 * asks every rule thousands of times a turn. A state is never changed in place, so one reading
 * does.
 */
const READ = new WeakMap<Partial<CampaignState>, CampaignState>()

/**
 * The campaign's state, or an empty one for a game that is not (yet) a campaign.
 *
 * Before setup runs, what is in `ext` is only the options the game was started with, so every
 * field not given there reads as its starting value.
 */
export function campaignState(state: Pick<GameState, 'ext'>): CampaignState {
  const held = state.ext[CAMPAIGN_MODULE] as Partial<CampaignState> | undefined
  if (held === undefined) return NOT_STARTED
  const read = READ.get(held)
  if (read !== undefined) return read
  const filled = { ...NOT_STARTED, ...held }
  READ.set(held, filled)
  return filled
}

export function withCampaignState(state: GameState, patch: Partial<CampaignState>): GameState {
  return {
    ...state,
    ext: { ...state.ext, [CAMPAIGN_MODULE]: { ...campaignState(state), ...patch } },
  }
}

export function isRegent(state: Pick<GameState, 'ext'>, faction: FactionId): boolean {
  return campaignState(state).regents.includes(faction)
}

/** The player who is the Judge, if anyone is (`judge.ts`). */
export const judge = (state: Pick<GameState, 'ext' | 'factions'>): FactionId | undefined =>
  state.factions.find((f) => campaignState(state).fates[f] === 'judge')

/**
 * The Judge, for the Rival who holds Judge's Chosen and so may act with their ships (`chosen.ts`).
 */
export const judgeFor = (state: Pick<GameState, 'ext' | 'factions'>, faction: FactionId): FactionId | undefined =>
  campaignState(state).chosen === faction ? judge(state) : undefined

/**
 * The ambition a declaration being answered declared: the one the Conspirator is about to put a
 * Conspiracy on, or that of the last marker placed.
 */
export const justDeclared = (state: Pick<GameState, 'ext' | 'declared'>): Ambition | undefined =>
  campaignState(state).conspiracies?.placing?.ambition ?? state.declared.at(-1)?.ambition

/** Whether the law on card `id` is in force: one a Resolution card added to the rules booklet. */
export function lawInForce(state: Pick<GameState, 'ext'>, id: string): boolean {
  return campaignState(state).laws?.includes(id) === true
}

/** Whether the edict on card `id` is in force: one a fate's setup or Resolution card added. */
export function edictInForce(state: Pick<GameState, 'ext'>, id: string): boolean {
  return campaignState(state).edicts?.includes(id) === true
}

export function isFirstRegent(state: Pick<GameState, 'ext'>, faction: FactionId): boolean {
  return campaignState(state).firstRegent === faction
}

/** Where a player stands with the Empire, or undefined in a game that is not a campaign. */
export type Standing = 'First Regent' | 'Regent' | 'Outlaw'

export function standing(
  state: Pick<GameState, 'ext' | 'ruleChain'>,
  faction: FactionId,
): Standing | undefined {
  if (!state.ruleChain.includes(CAMPAIGN_MODULE)) return undefined
  if (isFirstRegent(state, faction)) return 'First Regent'
  return isRegent(state, faction) ? 'Regent' : 'Outlaw'
}
