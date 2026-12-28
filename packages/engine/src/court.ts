/**
 * The court: the row of face-up cards Influence and Secure operate on.
 *
 * Transcribed from haunt-roll-fail `arcs/game-base.scala:115-149` (the base deck) and
 * `arcs/game-common.scala:1074-1210` (Influence, Secure, capture, replenish). Card art is in
 * `game-assets/court/bc01..bc31.webp`, matching HRF's ids exactly.
 *
 * Structure:
 *   - **31 cards**: 25 Guild cards (bc01-bc25) and 6 Vox cards (bc26-bc31).
 *   - **4 display slots** in the base game (`market = 1.to(4)`; the campaign adds slot 0,
 *     the Imperial Council).
 *   - **10 agents** per faction, which is the real limit on how much you can influence.
 *
 * Two rules here are the whole point of the subsystem:
 *
 *   - **Securing needs a strict majority.** HRF disables the option when your agent count on
 *     a card is `<=` the best any single rival has (`game-common.scala:1170`). A tie is not
 *     enough.
 *   - **Securing takes prisoners.** Your own agents go back to your reserve, but every rival
 *     agent on the card becomes **your captive** (`CaptureAgentsCourtCardAction`). That is
 *     the base game's source of captives, and so of the Tyrant ambition.
 */

import { isFaithfulCard, parseCardId } from './cards.js'
import { CardLocation } from './ids.js'
import type { FactionId, LocationId } from './ids.js'
import { findLore } from './lore.js'
import type { Resource } from './resources.js'
import type { GameState } from './state.js'
import { locationOf, move, place } from './tracker.js'

/**
 * Cards whose effects are referenced by name elsewhere in the rules. Named so the guards
 * read as rules rather than as magic strings.
 */
export const SKIRMISHERS = 'bc13'
export const SWORN_GUARDIANS = 'bc22'
export const SECRET_ORDER = 'bc18'
export const LATTICE_SPIES = 'bc16'
export const GALACTIC_BARDS = 'bc25'
export const RELIC_FENCE = 'bc24'
export const SILVER_TONGUES = 'bc20'
export const FARSEERS = 'bc17'
export const MINING_INTEREST = 'bc02'
export const SHIPPING_INTEREST = 'bc09'
/**
 * The Peacekeeper's Arms Interest (docs/30 section 5.2), Mining Interest's twin for Weapons. It is
 * printed twice, f15-05 and 06.
 */
export const ARMS_INTEREST = 'f15-05'
export const MATERIAL_CARTEL = 'bc03'
export const FUEL_CARTEL = 'bc06'
/** The Magnate's three Cartels with no base card (docs/27 section 4). */
export const WEAPON_CARTEL = 'f03-09'
export const PSIONIC_CARTEL = 'f03-10'
export const RELIC_CARTEL = 'f03-11'
/**
 * The Founder's Political Intrigue (docs/27 section 5). It is printed three times, f02-05 to 07,
 * and the other two play as this one.
 */
export const POLITICAL_INTRIGUE = 'f02-05'
/** The Caretaker's four Unstable cards, one for each Golem (docs/27 section 6). */
export const UNSTABLE_HARVESTER = 'f05-08'
export const UNSTABLE_SEEKER = 'f05-09'
export const UNSTABLE_PROTECTOR = 'f05-10'
export const UNSTABLE_WARRIOR = 'f05-11'
/**
 * The Believer's carried cards (docs/27 section 10). The Young Light and The Prodigal One print
 * the same Prelude; Plot to Kidnap names The Young Light alone, so neither plays as the other.
 * The Prophet, which takes The Young Light's place in Act III, prints it too, and Plot to Kidnap
 * names it as well.
 */
export const THE_YOUNG_LIGHT = 'f08-16'
export const PLOT_TO_KIDNAP = 'f08-17'
export const THE_PRODIGAL_ONE = 'f08-18'
export const THE_PROPHET = 'f08-25'
/**
 * The Advocate's five Liaisons (docs/27 section 7), each a card of its own: one for each suit, with
 * the same Copy gain and Prelude on an action, a resource and an ambition of its own.
 */
export const MATERIAL_LIAISONS = 'f04-05'
export const FUEL_LIAISONS = 'f04-06'
export const WEAPONS_LIAISONS = 'f04-07'
export const RELIC_LIAISONS = 'f04-08'
export const PSIONIC_LIAISONS = 'f04-09'
/** The Advocate's printing of Guild Struggle, which has a Crisis the base card does not. */
export const GUILD_STRUGGLE = 'bc30'
/**
 * The Steward's carried cards (docs/27 section 8). Council Intrigue (f01-05) prints the campaign
 * Court's, and the second Lesser Regent (f01-11) plays as the first. The rules of the rest are the
 * mode's: each turns on who is an Outlaw, or on the ambition track.
 */
export const TAX_COLLECTORS = 'f01-06'
export const HUNTER_SQUADS = 'f01-07'
export const EMPIRE_FALLS = 'f01-09'
export const LESSER_REGENT = 'f01-10'
/**
 * The Admiral's carried cards (docs/27 section 9). The two Court Enforcers (f07-08, f07-09) print
 * the base game's, the second Rogue Admirals (f07-07) and Imperial Defectors (f07-11) play as the
 * first, and Honor Guard is checked wherever Keeper's Solidarity is (`honorGuardBars`). The rest
 * of their rules are the mode's: each turns on the Empire's laws, or on who is an Outlaw.
 */
export const HONOR_GUARD = 'f07-05'
export const ROGUE_ADMIRALS = 'f07-06'
export const IMPERIAL_DEFECTORS = 'f07-10'
/**
 * Mass Uprising, the base game's. The Admiral's two for Act III (f07-17, f07-18) print it, with a
 * Crisis of their own, which is the mode's to resolve.
 */
export const MASS_UPRISING = 'bc26'

/**
 * Command Chaos, the Admiral's Vox card for Act II. It is shuffled into the Court deck as a kept
 * Admiral sets up, and what it does is the mode's to resolve.
 */
export const COMMAND_CHAOS = 'f07-13'
/**
 * The Founder's Armistice (docs/29 section 9). It is printed twice, and the other, f02-17, plays as
 * this one.
 */
export const ARMISTICE = 'f02-16'
/**
 * Passage Storms, the Gate Wraith's Vox card for Act III (docs/30 section 6.6). It goes on top of
 * the Court deck as they set up, is attached to another card when it is drawn, and stays in the
 * Court when it is secured. All of it is the mode's to resolve.
 */
export const PASSAGE_STORMS = 'f22-06'
/**
 * The cards the Hegemon's Resolution card carries into Act III (docs/30 section 5.2). Mind Managers
 * is the player's own, and its Manipulate the mode's to resolve. Against Hegemony is printed twice,
 * and the other, f10-10, plays as this one: all of it turns on where the Banners are, so it is the
 * mode's too. The two Prison Wardens (f10-07, f10-08) print the base game's.
 */
export const MIND_MANAGERS = 'f10-06'
export const AGAINST_HEGEMONY = 'f10-09'
/**
 * Terror Strike, a card the Partisan's Act II Resolution card carries into Act III (docs/30 section
 * 5.2). It is printed twice, and the other, f06-21, plays as this one: what it destroys turns on
 * every player's Outrage and on pieces only a mode has, so it is the mode's to resolve. The Spacing
 * Union and Arms Union of the other side (f06-22, f06-23) print the base game's.
 */
export const TERROR_STRIKE = 'f06-20'
/**
 * Planet-Eater Loose, a card the Planet Breaker's Act II Resolution card carries into Act III with
 * its objective failed (docs/30 section 5.2). It may stay in the Court when secured, and its Crisis
 * breaks a planet, so it is the mode's to resolve.
 */
export const PLANET_EATER_LOOSE = 'f11-11'
/**
 * The cards the Blight Speaker's Act II Resolution card carries into Act III (docs/30 section 5.2).
 * Blight Purge is printed three times, and the others, f13-08 and f13-09, play as this one. Blight
 * Looms (f13-11) prints the campaign Court's. All of them turn on the Blight, so what they do is
 * the mode's to resolve.
 */
export const BLIGHT_HUNTERS = 'f13-05'
export const BLIGHT_REAPERS = 'f13-06'
export const BLIGHT_PURGE = 'f13-07'
export const BLIGHT_PANIC = 'f13-10'
/**
 * The cards the Advocate's Act II Resolution card carries into Act III (docs/30 section 5.2). Guild
 * Fair secures cards and Guilds Withdraw buries them, and a Guildmasters steals one as its holder
 * declares, so all of them are the mode's to resolve.
 */
export const GUILD_FAIR = 'f04-16'
export const MATERIAL_GUILDMASTERS = 'f04-17'
export const FUEL_GUILDMASTERS = 'f04-18'
export const WEAPONS_GUILDMASTERS = 'f04-19'
export const RELIC_GUILDMASTERS = 'f04-20'
export const PSIONIC_GUILDMASTERS = 'f04-21'
export const GUILDS_WITHDRAW = 'f04-22'
/**
 * The cards the Steward's Act II Resolution card carries into Act III with its objective completed
 * (docs/30 section 5.2). Navy Reprisal turns on the Imperial ships and on who is an Outlaw, and
 * Council Insiders on the Imperial Council, so both are the mode's to resolve. The third of that
 * side, f01-17, prints Galactic Bards. The other side's (f01-18 to f01-21) print the Admiral's
 * Imperial Defectors and the Steward's own Lesser Regent.
 */
export const NAVY_REPRISAL = 'f01-15'
export const COUNCIL_INSIDERS = 'f01-16'
/**
 * Feast Day, a card the Warden's Act II Resolution card carries into Act III with the objective
 * completed (docs/30 section 5.2). It is printed twice, and the other, f16-14, plays as this one.
 * All of it turns on Fiefs and Seats, so it is the mode's to resolve. The Skirmishers and Sworn
 * Guardians of the other side (f16-15, f16-16) print the base game's.
 */
export const FEAST_DAY = 'f16-13'
/**
 * Golem Worship, a card the Caretaker's Act II Resolution card carries into Act III with the
 * objective completed (docs/30 section 5.2). It is printed three times, and the others, f05-18 and
 * f05-19, play as this one. All of it turns on the Golems, so it is the mode's to resolve.
 */
export const GOLEM_WORSHIP = 'f05-17'
/**
 * What the Magnate's Act II Resolution card carries into Act III (docs/30 section 5.2):
 * Prospectors, gained with the objective completed, which opens planets to its holder's cities
 * (`mayBuildCityIn`), and Extortion with it failed. Extortion is printed twice, and f03-24 plays as
 * this one. Both read the Monopolies, so they are the mode's to resolve.
 */
export const PROSPECTORS = 'f03-22'
export const EXTORTION = 'f03-23'
/**
 * Itinerant Empaths, a card the Pacifist's Act II Resolution card carries into Act III with the
 * objective failed (docs/30 section 5.2). It is printed twice, and the other, f14-07, plays as this
 * one. It goes with Psionic Liaisons (f14-05), a printing of the Advocate's.
 */
export const ITINERANT_EMPATHS = 'f14-06'
/**
 * What the Pathfinder's Act II Resolution card carries into Act III (docs/30 section 5.2): Call to
 * Pilgrimage with the objective completed, and Portal Seekers with it failed. The first has a
 * Crisis on one symbol of the event die, and the second pays in Act III's grand ambitions, so both
 * are the mode's to resolve.
 */
export const CALL_TO_PILGRIMAGE = 'f09-05'
export const PORTAL_SEEKERS = 'f09-06'
/**
 * Seek the Portal, which a Pathfinder kept for Act III puts on the Court deck as they set up, and
 * again as they use the Portal. It is printed three times, and the others, f09-10 and f09-11, play
 * as this one. All of it turns on the Portal, so it is the mode's to resolve.
 */
export const SEEK_THE_PORTAL = 'f09-09'
/**
 * Rumors Spread, which a Pirate kept for Act III shuffles into the Court deck as they set up. It is
 * printed twice, and the other, f12-10, plays as this one. All of it turns on the Rumor tokens, so
 * it is the mode's to resolve.
 */
export const RUMORS_SPREAD = 'f12-09'
/** Call to Action, which draws an action card from the bottom of the discard pile. */
export const CALL_TO_ACTION = 'bc31'
export const GATEKEEPERS = 'bc08'
export const ELDER_BROKER = 'bc23'

/**
 * The Cartels, by the card whose rules each plays by, and the resource whose supply it keeps: the
 * base game's two and the three the Magnate's Resolution card adds. Each prints "You keep the
 * <resource> supply on here", "After scoring, Rivals discard all <resource>" and "You may discard
 * this to steal 1 <resource>". The supply's own rules are `cartelSupply`'s (`control.ts`).
 */
export const CARTELS: readonly (readonly [card: string, resource: Resource])[] = [
  [MATERIAL_CARTEL, 'Material'],
  [FUEL_CARTEL, 'Fuel'],
  [WEAPON_CARTEL, 'Weapon'],
  [PSIONIC_CARTEL, 'Psionic'],
  [RELIC_CARTEL, 'Relic'],
]

/** Cards whose Prelude places three ships in a system you rule (`game-common.scala:1814`). */
export const SHIP_PLACERS: readonly string[] = ['bc12', 'bc13', 'bc14', 'bc15']

/** Union cards: each takes a played card of its suit (`game-common.scala:1810`). */
export const UNION_SUITS: Readonly<Record<string, string>> = {
  bc04: 'Administration',
  bc05: 'Construction',
  bc10: 'Mobilization',
  bc11: 'Aggression',
}

/**
 * Cards face up in the court row: **3 at two players, 4 otherwise**.
 *
 * Rulebook Setup H: *Draw 3 cards (2 players) or 4 cards (3-4 players) from this deck to make a
 * face-up Court row.* One fewer card is one fewer thing to contest, which at two players is the
 * difference between a crowded court and a race.
 */
export const COURT_SLOTS = 4
export const COURT_SLOTS_TWO_PLAYER = 3
export const AGENTS_PER_FACTION = 10

/**
 * Two kinds the base decks do not hold, and a mode may put in the court:
 *
 *   - `council` is a card set in the court to stay there: it is influenced and secured like the
 *     rest, and securing it takes nothing away.
 *   - `lore` is a lore card (`lore.ts`) dealt into the court instead of drafted.
 *
 * The base rules offer both for Influence and Secure and count the agents on them. What securing
 * one *does* is its mode's to resolve.
 */
/**
 * `action` is an action card that sits in the Court: a mode's Faithful action card, attached to a
 * Court card. Whoever secures it draws it into their hand (`drawCourtCard`).
 */
export type CourtCardKind = 'guild' | 'vox' | 'council' | 'lore' | 'action'

export interface CourtCard {
  readonly id: string
  readonly name: string
  readonly kind: CourtCardKind
  /**
   * Guild cards only: the resource the guild deals in (`GuildEffect`'s suit).
   *
   * While the card is secured this icon **scores as one resource of that suit** — the rulebook's
   * "It adds to ambitions just like resources" — so Material and Fuel guilds feed Tycoon, Relic
   * guilds Keeper, and Psionic guilds Empath. Weapon guilds feed nothing, because no ambition
   * counts Weapons. See `metric` in `rules/ambitions.ts`.
   */
  readonly suit?: Resource
  /**
   * Guild cards only: the key cost to raid this card off its holder in battle
   * (`game-battle.scala:416`). This is the *raid cost* and has nothing to do with scoring — a
   * secured card is worth one `suit` icon whatever its raid cost happens to be.
   */
  readonly keys?: number
  /**
   * The five **Loyal** guilds. Holding one lets you spend *any* resource for that suit's
   * Prelude action, and ignores outrage on that suit (`game-common.scala:1683-1760`, where
   * every condition reads `(r.is(X) && !outraged(X)) || f.hasGuild(LoyalX)`).
   */
  readonly loyal?: boolean
  /**
   * Kept when its holder Provokes Outrage of its suit, as a Loyal guild is, but with none of a
   * Loyal guild's Prelude grants: the campaign's Sycophants ("When you Provoke Outrage, you keep
   * this card").
   */
  readonly keptOnOutrage?: boolean
  /**
   * The card whose rules this one plays by: a campaign printing of a base or campaign card, with
   * an id of its own for its art and so that two copies can be in one Court (docs/27 section
   * 2.3). Unset on every base card.
   */
  readonly printingOf?: string
}

const guild = (
  id: string,
  name: string,
  suit: Resource,
  keys: number,
  loyal = false,
): CourtCard => ({ id, name, kind: 'guild', suit, keys, loyal })
const vox = (id: string, name: string): CourtCard => ({ id, name, kind: 'vox' })

/** The base game's court deck, in HRF's order (`BaseCards.base`). */
export const BASE_COURT: readonly CourtCard[] = [
  guild('bc01', 'Loyal Engineers', 'Material', 3, true),
  guild('bc02', 'Mining Interest', 'Material', 2),
  guild('bc03', 'Material Cartel', 'Material', 2),
  guild('bc04', 'Admin Union', 'Material', 2),
  guild('bc05', 'Construction Union', 'Material', 2),
  guild('bc06', 'Fuel Cartel', 'Fuel', 2),
  guild('bc07', 'Loyal Pilots', 'Fuel', 3, true),
  guild('bc08', 'Gatekeepers', 'Fuel', 2),
  guild('bc09', 'Shipping Interest', 'Fuel', 2),
  guild('bc10', 'Spacing Union', 'Fuel', 2),
  guild('bc11', 'Arms Union', 'Weapon', 2),
  guild('bc12', 'Prison Wardens', 'Weapon', 2),
  guild('bc13', 'Skirmishers', 'Weapon', 2),
  guild('bc14', 'Court Enforcers', 'Weapon', 2),
  guild('bc15', 'Loyal Marines', 'Weapon', 3, true),
  guild('bc16', 'Lattice Spies', 'Psionic', 2),
  guild('bc17', 'Farseers', 'Psionic', 2),
  guild('bc18', 'Secret Order', 'Psionic', 2),
  guild('bc19', 'Loyal Empaths', 'Psionic', 3, true),
  guild('bc20', 'Silver Tongues', 'Psionic', 2),
  guild('bc21', 'Loyal Keepers', 'Relic', 3, true),
  guild('bc22', 'Sworn Guardians', 'Relic', 1),
  guild('bc23', 'Elder Broker', 'Relic', 2),
  guild('bc24', 'Relic Fence', 'Relic', 2),
  guild('bc25', 'Galactic Bards', 'Relic', 1),
  vox(MASS_UPRISING, 'Mass Uprising'),
  vox('bc27', 'Populist Demands'),
  vox('bc28', 'Outrage Spreads'),
  vox('bc29', 'Song of Freedom'),
  vox('bc30', 'Guild Struggle'),
  vox('bc31', 'Call to Action'),
]

/**
 * The campaign Court's five Vox cards. They are in no base deck: a mode deals them and resolves
 * them. They are listed here because a card in the court has to have a name and a kind.
 */
export const CAMPAIGN_VOX: readonly CourtCard[] = [
  vox('cc11', 'Populist Demands'),
  vox('cc12', 'Council Intrigue'),
  vox('cc13', 'Diplomatic Fiasco'),
  vox('cc14', 'Song of Freedom'),
  vox('cc15', 'Blight Looms'),
]

/** The Imperial Council, which the campaign sets in a court slot of its own. */
export const IMPERIAL_COUNCIL: CourtCard = { id: 'aid01', name: 'Imperial Council', kind: 'council' }

/** Dealmakers, the Steward's Guild card. Its Bargain is the mode's to resolve. */
export const DEALMAKERS = 'f01-03'

/** Parade Fleets, the Founder's Guild card. What it adds to a declaration is the mode's to resolve. */
export const PARADE_FLEETS = 'f02-02'

/** Merchant League, the Magnate's Guild card. The resources it holds are the mode's to keep. */
export const MERCHANT_LEAGUE = 'f03-02'

/** Guild Investigators, the Advocate's Guild card. Its Recover is the mode's to resolve. */
export const GUILD_INVESTIGATORS = 'f04-02'

/** Guild Overseers, the Advocate's other Guild card. Its limit is the mode's to apply. */
export const GUILD_OVERSEERS = 'f04-03'

/** Stone-Speakers, the Caretaker's Guild card. Its ability is the mode's to resolve. */
export const STONE_SPEAKERS = 'f05-04'

/** Librarians, the Guild card of a Caretaker kept for Act II. Its draw is the mode's to resolve. */
export const LIBRARIANS = 'f05-13'

/** Informants, the Partisan's Guild card. Its Spy is the mode's to resolve. */
export const INFORMANTS = 'f06-02'

/** Imperial Officers, the Admiral's Guild card. What it lifts of the Empire's laws is the mode's to say. */
export const IMPERIAL_OFFICERS = 'f07-02'

/** Faithful Disciples, the Believer's Guild card. Its extra action is the mode's to give. */
export const FAITHFUL_DISCIPLES = 'f08-02'

/**
 * Spreading the Faith, the Believer's ability card. It is not a Court card: the fate holds it, so
 * whether a player has it is the mode's to say. Its Teach is the mode's to resolve.
 */
export const SPREADING_THE_FAITH = 'f08-03'

/**
 * Spore Ships, the Blight Speaker's Guild card. Its Spawn, and what it lifts of the Blight's hold
 * on a Catapult move, are the mode's to resolve.
 */
export const SPORE_SHIPS = 'f13-02'

/** Spore Guides, the Naturalist's Guild card. Its Seed is the mode's to resolve. */
export const SPORE_GUIDES = 'f21-03'

/**
 * The Arbiter, the Judge's Guild card. What its holder may give as scoring begins is the mode's.
 */
export const THE_ARBITER = 'f24-03'

/**
 * Happy Hosts, the Hegemon's Guild card for Act III. Its Pacify, and the Captives it keeps, are the
 * mode's to resolve.
 */
export const HAPPY_HOSTS = 'f10-12'

/**
 * Freedom Fighters, the Founder's protected Guild card for Act III. Its Incite Revolt is a Battle
 * action the mode resolves.
 */
export const FREEDOM_FIGHTERS = 'f02-27'

/** Pirate Fleet, the Pirate's Guild card. The raid dice it opens are the mode's to allow. */
export const PIRATE_FLEET = 'f12-03'
/**
 * Pirate Smugglers, which the Pirate's Act II Resolution card gives them, or puts on the Court deck
 * with the objective failed. The taxes it allows are the mode's to say.
 */
export const PIRATE_SMUGGLERS = 'f12-05'

/**
 * Arsenal Keepers, the Peacekeeper's Guild card. The Weapons it holds, and the question of what
 * goes on it, are the mode's.
 */
export const ARSENAL_KEEPERS = 'f15-03'

/**
 * Sycophants, the Planet Breaker's Guild card. Its holder keeps it when they Provoke Outrage, and
 * the ships it places then are the mode's to offer. Its Prelude places 3 ships, as a ship
 * placer's does (`prelude.ts`).
 */
export const SYCOPHANTS = 'f11-02'

/** The Overlord's Sycophants: the same card in another Fate set, so its printing (`rulesOf`). */
export const OVERLORD_SYCOPHANTS = 'f17-02'

/** The Redeemer's Relic Fence: the base game's card, which their setup puts on the Court deck. */
export const REDEEMER_RELIC_FENCE = 'f19-04'

/** The Conspirator's Farseers: the base game's card, which their setup gives them. */
export const CONSPIRATOR_FARSEERS = 'f23-02'

/**
 * Hammer Fragments, the Planet Breaker's ability card, by the side its Repair Hammer is printed
 * on. It is not a Court card: the fate holds it, so whether a player has it is the mode's to say.
 * Its Repair Hammer is the mode's to resolve.
 */
export const HAMMER_FRAGMENTS = 'f11-03a'

/**
 * The Planet Breaker's five Refugees cards, one for each resource type, 2 keys each. They are in no
 * deck: one goes on top of the Court deck when a planet of its type is broken. Their Resettle is
 * the mode's to resolve.
 */
export const FORGEWORLD_REFUGEES = 'f11-05'
export const BLAZEWORLD_REFUGEES = 'f11-06'
export const DEADWORLD_REFUGEES = 'f11-07'
export const LOSTWORLD_REFUGEES = 'f11-08'
export const HEARTWORLD_REFUGEES = 'f11-09'

/** The Refugees cards, in their set's order. */
export const REFUGEES: readonly string[] = [
  FORGEWORLD_REFUGEES,
  BLAZEWORLD_REFUGEES,
  DEADWORLD_REFUGEES,
  LOSTWORLD_REFUGEES,
  HEARTWORLD_REFUGEES,
]

const sycophants: CourtCard = { ...guild(SYCOPHANTS, 'Sycophants', 'Weapon', 0), keptOnOutrage: true }

/**
 * Guild cards from the campaign's Fate sets. They are in no deck: a fate gives them to its
 * player, and they are listed here for the reason the campaign's Vox cards are.
 *
 * A key cost of 0 is the X in the key corner of these cards: each is protected (`isProtected`),
 * and a raid offers only cards with a cost.
 * The Refugees cards, the Redeemer's Relic Fence and the Conspirator's Farseers print 2 keys and are
 * not protected.
 */
export const FATE_GUILD: readonly CourtCard[] = [
  guild(DEALMAKERS, 'Dealmakers', 'Psionic', 0),
  guild(PARADE_FLEETS, 'Parade Fleets', 'Fuel', 0),
  guild(MERCHANT_LEAGUE, 'Merchant League', 'Fuel', 0),
  guild(GUILD_INVESTIGATORS, 'Guild Investigators', 'Psionic', 0),
  guild(GUILD_OVERSEERS, 'Guild Overseers', 'Relic', 0),
  guild(STONE_SPEAKERS, 'Stone-Speakers', 'Material', 0),
  guild(LIBRARIANS, 'Librarians', 'Relic', 0),
  guild(INFORMANTS, 'Informants', 'Psionic', 0),
  guild(IMPERIAL_OFFICERS, 'Imperial Officers', 'Weapon', 0),
  guild(FAITHFUL_DISCIPLES, 'Faithful Disciples', 'Relic', 0),
  guild(SPORE_SHIPS, 'Spore Ships', 'Psionic', 0),
  guild(PIRATE_FLEET, 'Pirate Fleet', 'Weapon', 0),
  guild(ARSENAL_KEEPERS, 'Arsenal Keepers', 'Weapon', 0),
  sycophants,
  guild(FORGEWORLD_REFUGEES, 'Forgeworld Refugees', 'Material', 2),
  guild(BLAZEWORLD_REFUGEES, 'Blazeworld Refugees', 'Fuel', 2),
  guild(DEADWORLD_REFUGEES, 'Deadworld Refugees', 'Weapon', 2),
  guild(LOSTWORLD_REFUGEES, 'Lostworld Refugees', 'Relic', 2),
  guild(HEARTWORLD_REFUGEES, 'Heartworld Refugees', 'Psionic', 2),
  { ...sycophants, id: OVERLORD_SYCOPHANTS, printingOf: SYCOPHANTS },
  printing(REDEEMER_RELIC_FENCE, RELIC_FENCE),
  printing(CONSPIRATOR_FARSEERS, FARSEERS),
  guild(SPORE_GUIDES, 'Spore Guides', 'Psionic', 0),
  guild(THE_ARBITER, 'The Arbiter', 'Relic', 0),
  guild(HAPPY_HOSTS, 'Happy Hosts', 'Weapon', 0),
  guild(FREEDOM_FIGHTERS, 'Freedom Fighters', 'Weapon', 0),
]

/** A campaign printing of a base card: its own id, and the printed card's name, kind and costs. */
function printing(id: string, of: string): CourtCard {
  const card = BASE_COURT.find((c) => c.id === of)
  if (card === undefined) throw new Error(`no card ${of} to print`)
  return { ...card, id, printingOf: of }
}

const lesserRegent = guild(LESSER_REGENT, 'Lesser Regent', 'Psionic', 2)
const rogueAdmirals = guild(ROGUE_ADMIRALS, 'Rogue Admirals', 'Weapon', 2)
const psionicLiaisons = guild(PSIONIC_LIAISONS, 'Psionic Liaisons', 'Psionic', 2)
const armsInterest = guild(ARMS_INTEREST, 'Arms Interest', 'Weapon', 2)

/**
 * Guild cards a Resolution card carries into the next act (docs/27 section 2.3, docs/30 section
 * 5.2). A printing of a base card plays by the card it prints (`rulesOf`) and keeps its own id, for
 * its art. The rest are new, with rules of their own.
 */
export const CARRIED_GUILD: readonly CourtCard[] = [
  // The Partisan's (f06-04).
  printing('f06-05', 'bc01'), // Loyal Engineers
  printing('f06-06', 'bc07'), // Loyal Pilots
  printing('f06-07', 'bc15'), // Loyal Marines
  printing('f06-08', 'bc19'), // Loyal Empaths
  printing('f06-09', 'bc21'), // Loyal Keepers
  printing('f06-10', 'bc25'), // Galactic Bards
  printing('f06-11', 'bc10'), // Spacing Union
  printing('f06-12', 'bc11'), // Arms Union
  // The Magnate's (f03-03).
  printing('f03-04', 'bc23'), // Elder Broker
  printing('f03-05', 'bc24'), // Relic Fence
  printing('f03-06', 'bc12'), // Prison Wardens
  printing('f03-07', 'bc03'), // Material Cartel
  printing('f03-08', 'bc06'), // Fuel Cartel
  guild(WEAPON_CARTEL, 'Weapon Cartel', 'Weapon', 2),
  guild(PSIONIC_CARTEL, 'Psionic Cartel', 'Psionic', 2),
  guild(RELIC_CARTEL, 'Relic Cartel', 'Relic', 2),
  // The Founder's (f02-03).
  printing('f02-08', 'bc05'), // Construction Union
  printing('f02-09', 'bc05'),
  printing('f02-10', 'bc04'), // Admin Union
  printing('f02-11', 'bc04'),
  // The Believer's (f08-15).
  guild(THE_YOUNG_LIGHT, 'The Young Light', 'Psionic', 3),
  guild(THE_PRODIGAL_ONE, 'The Prodigal One', 'Psionic', 1),
  printing('f08-19', 'bc18'), // Secret Order
  // The Advocate's (f04-04). The card names Weapon's Liaisons "Weapons".
  guild(MATERIAL_LIAISONS, 'Material Liaisons', 'Material', 2),
  guild(FUEL_LIAISONS, 'Fuel Liaisons', 'Fuel', 2),
  guild(WEAPONS_LIAISONS, 'Weapons Liaisons', 'Weapon', 2),
  guild(RELIC_LIAISONS, 'Relic Liaisons', 'Relic', 2),
  psionicLiaisons,
  // The Steward's (f01-04).
  guild(TAX_COLLECTORS, 'Tax Collectors', 'Relic', 3),
  guild(HUNTER_SQUADS, 'Hunter Squads', 'Weapon', 3),
  lesserRegent,
  { ...lesserRegent, id: 'f01-11', printingOf: LESSER_REGENT },
  // The Admiral's (f07-04). Honor Guard has an X where its raid cost would be.
  guild(HONOR_GUARD, 'Honor Guard', 'Weapon', 0),
  rogueAdmirals,
  { ...rogueAdmirals, id: 'f07-07', printingOf: ROGUE_ADMIRALS },
  printing('f07-08', 'bc14'), // Court Enforcers
  printing('f07-09', 'bc14'),
  // The Hegemon's (f10-05), into Act III. Mind Managers has an X where its raid cost would be.
  guild(MIND_MANAGERS, 'Mind Managers', 'Psionic', 0),
  printing('f10-07', 'bc12'), // Prison Wardens
  printing('f10-08', 'bc12'),
  // The Partisan's (f06-18), into Act III.
  printing('f06-22', 'bc10'), // Spacing Union
  printing('f06-23', 'bc11'), // Arms Union
  // The Blight Speaker's (f13-03), into Act III.
  guild(BLIGHT_HUNTERS, 'Blight Hunters', 'Weapon', 2),
  guild(BLIGHT_REAPERS, 'Blight Reapers', 'Material', 2),
  // The Advocate's (f04-15), into Act III. The card names Weapon's Guildmasters "Weapons".
  guild(MATERIAL_GUILDMASTERS, 'Material Guildmasters', 'Material', 3),
  guild(FUEL_GUILDMASTERS, 'Fuel Guildmasters', 'Fuel', 3),
  guild(WEAPONS_GUILDMASTERS, 'Weapons Guildmasters', 'Weapon', 3),
  guild(RELIC_GUILDMASTERS, 'Relic Guildmasters', 'Relic', 3),
  guild(PSIONIC_GUILDMASTERS, 'Psionic Guildmasters', 'Psionic', 3),
  // The Believer's (f08-24), into Act III.
  guild(THE_PROPHET, 'The Prophet', 'Psionic', 0),
  printing('f08-26', 'bc18'), // Secret Order
  // The Warden's (f16-11), into Act III.
  printing('f16-15', SKIRMISHERS),
  printing('f16-16', SWORN_GUARDIANS),
  // The Magnate's (f03-21), into Act III. It has an X where its raid cost would be.
  guild(PROSPECTORS, 'Prospectors', 'Material', 0),
  // The Pacifist's (f14-04), into Act III: the Advocate's card, printed again.
  { ...psionicLiaisons, id: 'f14-05', printingOf: PSIONIC_LIAISONS },
  // The Peacekeeper's (f15-04), into Act III. The other side carries Arsenal Keepers, above.
  armsInterest,
  { ...armsInterest, id: 'f15-06', printingOf: ARMS_INTEREST },
  // The Steward's (f01-14), into Act III: one side's two, and two more Lesser Regents on the other.
  guild(COUNCIL_INSIDERS, 'Council Insiders', 'Psionic', 2),
  printing('f01-17', GALACTIC_BARDS),
  { ...lesserRegent, id: 'f01-20', printingOf: LESSER_REGENT },
  { ...lesserRegent, id: 'f01-21', printingOf: LESSER_REGENT },
  // The Pathfinder's (f09-04), into Act III. The other side carries a Vox card.
  guild(PORTAL_SEEKERS, 'Portal Seekers', 'Relic', 2),
  // The Pirate's (f12-04), into Act III. The first is theirs with the objective completed.
  guild(PIRATE_SMUGGLERS, 'Pirate Smugglers', 'Weapon', 2),
  printing('f12-07', SILVER_TONGUES),
]

const politicalIntrigue = vox(POLITICAL_INTRIGUE, 'Political Intrigue')
const imperialDefectors = vox(IMPERIAL_DEFECTORS, 'Imperial Defectors')
const againstHegemony = vox(AGAINST_HEGEMONY, 'Against Hegemony')
const terrorStrike = vox(TERROR_STRIKE, 'Terror Strike')
const blightPurge = vox(BLIGHT_PURGE, 'Blight Purge')
const feastDay = vox(FEAST_DAY, 'Feast Day')
const golemWorship = vox(GOLEM_WORSHIP, 'Golem Worship')
const extortion = vox(EXTORTION, 'Extortion')
const itinerantEmpaths = vox(ITINERANT_EMPATHS, 'Itinerant Empaths')
const seekThePortal = vox(SEEK_THE_PORTAL, 'Seek the Portal')
const rumorsSpread = vox(RUMORS_SPREAD, 'Rumors Spread')

/**
 * Vox cards a Resolution card carries into the next act. Each has a Crisis, which the campaign
 * resolves; one that prints a base card is secured by its rules.
 */
export const CARRIED_VOX: readonly CourtCard[] = [
  // The Partisan's (f06-04): the base card's When Secured, and a Crisis of their own.
  printing('f06-13', 'bc28'), // Outrage Spreads
  printing('f06-14', 'bc28'),
  // The Founder's (f02-03): a card of its own, printed three times.
  politicalIntrigue,
  { ...politicalIntrigue, id: 'f02-06', printingOf: POLITICAL_INTRIGUE },
  { ...politicalIntrigue, id: 'f02-07', printingOf: POLITICAL_INTRIGUE },
  // The Caretaker's (f05-07): one for each Golem, each a card of its own.
  vox(UNSTABLE_HARVESTER, 'Unstable Harvester'),
  vox(UNSTABLE_SEEKER, 'Unstable Seeker'),
  vox(UNSTABLE_PROTECTOR, 'Unstable Protector'),
  vox(UNSTABLE_WARRIOR, 'Unstable Warrior'),
  // The Believer's (f08-15).
  vox(PLOT_TO_KIDNAP, 'Plot to Kidnap'),
  // The Advocate's (f04-04): a printing of the campaign Court's Diplomatic Fiasco, and one of the
  // base Guild Struggle, with the base card's When Secured and a Crisis of its own.
  { ...vox('f04-10', 'Diplomatic Fiasco'), printingOf: 'cc13' },
  printing('f04-11', GUILD_STRUGGLE),
  // The Steward's (f01-04): a printing of the campaign Court's Council Intrigue, and a card of its
  // own.
  { ...vox('f01-05', 'Council Intrigue'), printingOf: 'cc12' },
  vox(EMPIRE_FALLS, 'Empire Falls'),
  // The Admiral's (f07-04): a card of its own, printed twice.
  imperialDefectors,
  { ...imperialDefectors, id: 'f07-11', printingOf: IMPERIAL_DEFECTORS },
  // The Hegemon's (f10-05), into Act III: a card of its own, printed twice.
  againstHegemony,
  { ...againstHegemony, id: 'f10-10', printingOf: AGAINST_HEGEMONY },
  // The Partisan's (f06-18), into Act III: a card of its own, printed twice.
  terrorStrike,
  { ...terrorStrike, id: 'f06-21', printingOf: TERROR_STRIKE },
  // The Planet Breaker's (f11-10), into Act III.
  vox(PLANET_EATER_LOOSE, 'Planet-Eater Loose'),
  // The Blight Speaker's (f13-03), into Act III: a card of its own printed three times, one more,
  // and a printing of the campaign Court's Blight Looms.
  blightPurge,
  { ...blightPurge, id: 'f13-08', printingOf: BLIGHT_PURGE },
  { ...blightPurge, id: 'f13-09', printingOf: BLIGHT_PURGE },
  vox(BLIGHT_PANIC, 'Blight Panic'),
  { ...vox('f13-11', 'Blight Looms'), printingOf: 'cc15' },
  // The Admiral's (f07-14), into Act III: two more Imperial Defectors, and two printings of the
  // base Mass Uprising, with the base card's When Secured and a Crisis of their own.
  { ...imperialDefectors, id: 'f07-15', printingOf: IMPERIAL_DEFECTORS },
  { ...imperialDefectors, id: 'f07-16', printingOf: IMPERIAL_DEFECTORS },
  printing('f07-17', MASS_UPRISING),
  printing('f07-18', MASS_UPRISING),
  // The Advocate's (f04-15), into Act III: one for each side of the card.
  vox(GUILD_FAIR, 'Guild Fair'),
  vox(GUILDS_WITHDRAW, 'Guilds Withdraw'),
  // The Warden's (f16-11), into Act III: a card of its own, printed twice.
  feastDay,
  { ...feastDay, id: 'f16-14', printingOf: FEAST_DAY },
  // The Caretaker's (f05-16), into Act III: a card of its own, printed three times.
  golemWorship,
  { ...golemWorship, id: 'f05-18', printingOf: GOLEM_WORSHIP },
  { ...golemWorship, id: 'f05-19', printingOf: GOLEM_WORSHIP },
  // The Magnate's (f03-21), into Act III: a card of its own, printed twice.
  extortion,
  { ...extortion, id: 'f03-24', printingOf: EXTORTION },
  // The Pacifist's (f14-04), into Act III: a card of its own, printed twice.
  itinerantEmpaths,
  { ...itinerantEmpaths, id: 'f14-07', printingOf: ITINERANT_EMPATHS },
  // The Steward's (f01-14), into Act III: a card of its own, and two more Imperial Defectors.
  vox(NAVY_REPRISAL, 'Navy Reprisal'),
  { ...imperialDefectors, id: 'f01-18', printingOf: IMPERIAL_DEFECTORS },
  { ...imperialDefectors, id: 'f01-19', printingOf: IMPERIAL_DEFECTORS },
  // The Pathfinder's (f09-04), into Act III.
  vox(CALL_TO_PILGRIMAGE, 'Call to Pilgrimage'),
  // The Pirate's (f12-04), into Act III: the base card's When Secured, and a Crisis of its own.
  printing('f12-06', CALL_TO_ACTION),
]

/**
 * Vox cards a fate brings into the Court as it sets up: for Act II, one shuffled into the deck and
 * two that a law puts there one at a time, and for Act III one put on top of the deck, three put
 * there one at a time, and two shuffled in. Each is the mode's to resolve, secured or not.
 */
export const FATE_VOX: readonly CourtCard[] = [
  vox(COMMAND_CHAOS, 'Command Chaos'),
  vox(ARMISTICE, 'Armistice'),
  { ...vox('f02-17', 'Armistice'), printingOf: ARMISTICE },
  vox(PASSAGE_STORMS, 'Passage Storms'),
  seekThePortal,
  { ...seekThePortal, id: 'f09-10', printingOf: SEEK_THE_PORTAL },
  { ...seekThePortal, id: 'f09-11', printingOf: SEEK_THE_PORTAL },
  rumorsSpread,
  { ...rumorsSpread, id: 'f12-10', printingOf: RUMORS_SPREAD },
]

const BY_ID = new Map(
  [...BASE_COURT, ...CAMPAIGN_VOX, IMPERIAL_COUNCIL, ...FATE_GUILD, ...CARRIED_GUILD, ...CARRIED_VOX, ...FATE_VOX].map(
    (c) => [c.id, c],
  ),
)

export function courtCard(id: string): CourtCard {
  const found = BY_ID.get(id)
  if (found !== undefined) return found
  // A lore card in the court, where a mode has dealt one: it has its lore name and no suit.
  const lore = findLore(id)
  if (lore !== undefined) return { id, name: lore.name, kind: 'lore' }
  // A Faithful action card in the court, where a mode has put one.
  if (isFaithfulCard(id)) return { id, name: `Faithful ${parseCardId(id).strength}`, kind: 'action' }
  throw new Error(`unknown court card: ${id}`)
}

/**
 * A protected Guild card: an X where its raid cost would be, held as a key cost of 0. "Protected
 * Guild cards cannot be removed from the holder's play area unless the holder Provokes Outrage of
 * its suit" (campaign rulebook p27). So a raid, a steal or a discard passes it over, and only an
 * outrage of its suit takes it. Only the campaign's Fate cards are protected.
 */
export function isProtected(id: string): boolean {
  const card = courtCard(id)
  return card.kind === 'guild' && card.keys === 0
}

/** Where court *cards* live. Agents standing on a slot live in `Location.court(n)`. */
export const CourtPile = {
  deck: (): LocationId => 'court:deck',
  slot: (n: number): LocationId => `court:slot:${n}`,
  /** Guild cards a faction has secured and now holds. */
  secured: (f: FactionId): LocationId => `court:secured:${f}`,
  discard: (): LocationId => 'court:discard',
  /**
   * A card attached to the card in slot `n`: "place above a card in the Court that does not have
   * an attached card" (campaign rulebook p27). A mode registers the pile when it first attaches
   * one, so a base game has none.
   */
  attached: (n: number): LocationId => `court:attached:${n}`,
  /**
   * Action cards that have left the court for a hand (`drawCourtCard`): from then on the card is
   * in `GameState.cards`. A mode that puts action cards in the court registers the pile.
   */
  drawn: (): LocationId => 'court:drawn',
  /**
   * Lore cards taken from the court. Who holds one is `GameState.lores`, which is where every lore
   * rule looks; the pile only keeps the card out of the deck and the discard. A mode that puts lore
   * in the court registers it.
   */
  lore: (): LocationId => 'court:lore',
} as const

/**
 * Secure a court card that is an action card: it leaves the court, and `faction` draws it into
 * their hand ("When you secure one from the Court, draw it into your hand", the campaign's
 * Faithful Cards law). No base card is one.
 */
export function drawCourtCard(
  state: Pick<GameState, 'courtCards' | 'cards'>,
  id: string,
  faction: FactionId,
): Pick<GameState, 'courtCards' | 'cards'> {
  const courtCards = move(state.courtCards, id, CourtPile.drawn())
  const hand = CardLocation.hand(faction)
  const cards = locationOf(state.cards, id) === undefined ? place(state.cards, [id], hand) : move(state.cards, id, hand)
  return { courtCards, cards }
}

/** The card attached to the card in court slot `n`, if there is one: the first, if there are more. */
export function attachedTo(state: Pick<GameState, 'courtCards'>, n: number): string | undefined {
  return attachedCards(state, n)[0]
}

/**
 * Every card attached to the card in court slot `n`, the first attached first. There is one at most
 * but where a card was forced to attach and no Court card was free of one (campaign rulebook p27).
 */
export function attachedCards(state: Pick<GameState, 'courtCards'>, n: number): readonly string[] {
  return state.courtCards.contents.get(CourtPile.attached(n)) ?? []
}

/**
 * "When you secure a card, also secure its attached card" (campaign rulebook p27): each goes where
 * a secured card of its kind does. A Guild card is kept, an action card is drawn into the hand, a
 * lore card is `faction`'s lore from then on, and a Vox card is discarded, with what its When
 * Secured says left to the mode that attached it. `lines` says so, for the log.
 */
export function takeAttached(
  state: Pick<GameState, 'courtCards' | 'cards' | 'lores'>,
  slot: number,
  faction: FactionId,
): Pick<GameState, 'courtCards' | 'cards' | 'lores'> & { readonly lines: readonly string[] } {
  let { courtCards, cards, lores } = state
  const lines: string[] = []
  for (const id of attachedCards(state, slot)) {
    const { kind, name } = courtCard(id)
    if (kind === 'action') {
      ;({ courtCards, cards } = drawCourtCard({ courtCards, cards }, id, faction))
    } else if (kind === 'lore') {
      courtCards = move(courtCards, id, CourtPile.lore())
      lores = { ...lores, [faction]: [...(lores[faction] ?? []), id] }
    } else {
      courtCards = move(courtCards, id, kind === 'vox' ? CourtPile.discard() : CourtPile.secured(faction))
    }
    lines.push(`${faction} also took ${name}, attached to it`)
  }
  return { courtCards, cards, lores, lines }
}

/** How many court slots this many players use. */
export function courtSize(players: number): number {
  return players === 2 ? COURT_SLOTS_TWO_PLAYER : COURT_SLOTS
}

/**
 * The court slot numbers, 1-based.
 *
 * Takes the player count rather than reading a constant, because the row is shorter at two
 * players. Every caller has the count to hand — it is `state.factions.length`, or
 * `observed.factions.length` for a bot — so the argument costs nothing and makes the one place
 * the size varies impossible to forget.
 */
export function courtSlots(players: number): readonly number[] {
  return Array.from({ length: courtSize(players) }, (_, i) => i + 1)
}

/**
 * The court slots a player may influence and secure right now: the row for this player count,
 * unless a mode says otherwise (`RuleHooks.courtSlots`). A mode may add a slot of its own, and
 * may close it again.
 */
export function slotsInCourt(state: GameState): readonly number[] {
  return state.hooks.courtSlots?.(state) ?? courtSlots(state.factions.length)
}


// --- queries on what a faction holds ---------------------------------------

/** Guild cards `faction` has secured, as card ids. */
export function securedCards(state: GameStateLike, faction: FactionId): readonly string[] {
  return state.courtCards.contents.get(CourtPile.secured(faction)) ?? []
}

/**
 * The id a card's rules are written under: its own, or the card it is a printing of
 * (`CourtCard.printingOf`). Every test for a card by its id reads this, so a printing plays as
 * the card it prints. A card with no entry is its own.
 */
export function rulesOf(id: string): string {
  return BY_ID.get(id)?.printingOf ?? id
}

/** Whether `faction` holds `cardId`, or a printing of it. */
export function hasGuild(state: GameStateLike, faction: FactionId, cardId: string): boolean {
  return heldCard(state, faction, cardId) !== undefined
}

/**
 * The card `faction` holds that plays by `cardId`'s rules: the card itself or a printing of it.
 * A rule that spends or moves the card moves this one. With two copies held, the first.
 */
export function heldCard(state: GameStateLike, faction: FactionId, cardId: string): string | undefined {
  return securedCards(state, faction).find((id) => rulesOf(id) === cardId)
}

/**
 * The suits a faction is Loyal in. Holding Loyal Engineers means every resource you hold can
 * buy Material's Prelude action, and outrage on Material stops none of it.
 */
export function loyalSuits(state: GameStateLike, faction: FactionId): readonly Resource[] {
  const out: Resource[] = []
  for (const id of securedCards(state, faction)) {
    const card = BY_ID.get(id)
    if (card?.loyal === true && card.suit !== undefined) out.push(card.suit)
  }
  return out
}

/** Structural minimum, so this module does not have to import GameState and cycle. */
interface GameStateLike {
  readonly courtCards: { readonly contents: ReadonlyMap<string, readonly string[]> }
}
