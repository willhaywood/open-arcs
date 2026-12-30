/**
 * Game state. Immutable — every rule returns a new state sharing structure with the old.
 *
 * Two things here are load-bearing for phase 2:
 *
 *  - `ruleChain` is a list of module *ids*, held in state, not a static list assembled at
 *    startup. Fates attach mid-campaign (HRF: `game.expansions = fate.expansion +: ...`),
 *    so the chain has to be modifiable at runtime. Storing ids rather than functions also
 *    keeps state serializable. See docs/04 section 2.2.
 *  - `act` is carried even though phase 1 never leaves 0, so the campaign's act structure
 *    costs no save-format change. See docs/04 section 2.7.
 */

import type { Action } from './action.js'
import type { BoardVariant } from './board.js'
import type { Continue } from './continue.js'
import type { RuleResult } from './dispatch.js'
import type { DieRoll } from './dice.js'
import type { LeadersAndLoreOptions } from './leaders.js'
import type { Suit } from './cards.js'
import type { ColorId, FactionId, FigureId, LocationId, Piece, SystemId } from './ids.js'
import type { Resource } from './resources.js'
import type { Rng } from './rng.js'
import type { EntityId, Tracker } from './tracker.js'

export type RuleModuleId = string

/** Players an ambition is scored for as one (`RuleHooks.scoresAsOne`), and what they are called. */
export interface ScoringGroup {
  readonly name: string
  readonly members: readonly FactionId[]
}

/**
 * The places a mode other than the base game changes a base rule (docs/23 section 3).
 *
 * Each hook is optional and answers `undefined` for "the base rule applies", so a base game —
 * whose hooks are `{}` — runs the base rule everywhere, and no base rule names the mode that
 * might be listening. They are functions held in state, as a tracker's location rules are: a
 * game is rebuilt from its journal, never from a serialized state.
 */
export interface RuleHooks {
  /** What `color` is worth toward controlling `system`. Base: its fresh ships there. */
  readonly ruleValue?: (state: GameState, color: ColorId, system: SystemId) => number | undefined
  /**
   * Whether `attacker` may battle or fire on `target`'s pieces in `system`. Base: yes. `despite` is
   * a protection that what does the harm takes no notice of: the campaign's Imperial Truce.
   */
  readonly mayHarm?: (
    state: GameState,
    attacker: FactionId,
    target: ColorId,
    system: SystemId,
    despite?: 'truce',
  ) => boolean | undefined
  /**
   * Whether gate `gate` ends `faction`'s catapult run. Base: when a rival controls it. Asked of
   * the board as it stands before the fleet moves in, like the base rule.
   */
  readonly endsCatapult?: (
    state: GameState,
    faction: FactionId,
    gate: SystemId,
  ) => boolean | undefined
  /**
   * For an enemy piece that is neither a ship nor a building: how many ship-hits it takes to
   * damage it when fresh, or to destroy it when damaged. `attacker` is who is attacking in a
   * battle, and absent for the volley of Galactic Rifles, which is none. Base: such a piece cannot
   * be hit.
   */
  readonly hitsToHarm?: (state: GameState, piece: FigureId, attacker: ColorId | undefined) => number | undefined
  /**
   * The ships that fight as `color`'s in a battle in `system`: they give it dice and interception,
   * and take the hits meant for its ships. `role` says which side of the battle it is on, for ships
   * that fight for it on one side alone; it is absent where nobody's battle is meant. Base: its own
   * ships there.
   */
  readonly battleFleet?: (
    state: GameState,
    color: ColorId,
    system: SystemId,
    role?: 'attacker' | 'defender',
  ) => readonly FigureId[] | undefined
  /**
   * When the defender is not a player: who takes the attacker's destroyed pieces as trophies.
   * Base: nobody, and they return to their reserve.
   */
  readonly takesLosses?: (state: GameState, defender: ColorId, attacker: FactionId) => FactionId | undefined
  /**
   * Whether `attacker` may declare a battle on `enemy` in `system`, which `mayHarm` already allows.
   * Base: yes. Galactic Rifles is not a battle and does not ask.
   */
  readonly mayAttack?: (
    state: GameState,
    attacker: FactionId,
    enemy: ColorId,
    system: SystemId,
  ) => boolean | undefined
  /** Whether `faction` may repair a damaged piece that is not its own. Base: no. */
  readonly mayRepair?: (state: GameState, faction: FactionId, piece: FigureId) => boolean | undefined
  /**
   * Whether `faction` may build a ship at, or catapult from, a starport that is not its own. `use`
   * says which of the two is asked about. Base: no.
   */
  readonly mayUseStarport?: (
    state: GameState,
    faction: FactionId,
    starport: FigureId,
    system: SystemId,
    use: 'build' | 'catapult',
  ) => boolean | undefined
  /**
   * Whether `faction` may build in `system` with no piece of its own there, as if it had one.
   * Base: no; a Build needs a Loyal piece in the system (rulebook 7.2.1).
   */
  readonly mayBuildIn?: (state: GameState, faction: FactionId, system: SystemId) => boolean | undefined
  /**
   * Whether `faction` may build a city on the planet in `system` with no piece of its own there,
   * and only a city: in an empty building slot, or outside them where a lore card allows it. The
   * campaign's Prospectors. With no answer, it may not.
   */
  readonly mayBuildCityIn?: (state: GameState, faction: FactionId, system: SystemId) => boolean | undefined
  /**
   * Whether a `piece` that `faction` builds in `system` is fresh even where another color controls
   * it, `starport` being the one a ship is built at. The campaign's Commonwealth Membership, by a
   * Free building. With no answer, it is damaged there (rulebook 7.2.2).
   */
  readonly buildsFresh?: (
    state: GameState,
    faction: FactionId,
    piece: Piece,
    system: SystemId,
    starport?: FigureId,
  ) => boolean | undefined
  /** Whether `faction` may tax a city it does not own. Base: a rival's, in a system it rules. */
  readonly mayTax?: (
    state: GameState,
    faction: FactionId,
    city: FigureId,
    system: SystemId,
  ) => boolean | undefined
  /**
   * Whether `faction` may tax its own city in `system`, asked of each it could tax by the base
   * rules, which need no control there. `false` closes it. The campaign's Ire of the Keepers, on a
   * Relic planet its holder does not control. With no answer, they may.
   */
  readonly mayTaxLoyal?: (state: GameState, faction: FactionId, system: SystemId) => boolean | undefined
  /**
   * Whether `faction` may tax `city`, its own or another's, though it was taxed already this turn.
   * The campaign's Open Economy. With no answer, each city is taxed once a turn.
   */
  readonly taxesAgain?: (state: GameState, faction: FactionId, city: FigureId) => boolean | undefined
  /**
   * Whether taxing a rival's city takes one of its owner's agents captive. Base: yes. Asked only
   * of a city whose owner is a player.
   */
  readonly taxCaptures?: (
    state: GameState,
    faction: FactionId,
    city: FigureId,
    system: SystemId,
  ) => boolean | undefined
  /**
   * The court slots that may be influenced and secured. Base: the row for the player count. A
   * mode may add a slot of its own, for a card that stays in the court when it is secured.
   */
  readonly courtSlots?: (state: GameState) => readonly number[] | undefined
  /**
   * Whether `faction` may influence or secure the card in court slot `slot`, over the rules on
   * agents: the campaign's Court tokens keep a card for the players of one Fief. Base: yes.
   */
  readonly mayUseCourtCard?: (state: GameState, faction: FactionId, slot: number) => boolean | undefined
  /**
   * Whether `faction` may secure a court card they are tied for the most agents on with `tied`: the
   * campaign's Spirit of Freedom. Base: no, a card takes more agents than each rival has.
   */
  readonly securesTied?: (state: GameState, faction: FactionId, tied: readonly FactionId[]) => boolean | undefined
  /**
   * Whether a Ransack for a city `faction` destroyed in `system` may take the card in court slot
   * `slot`: the campaign's Court tokens again, which ask where the city was. Base: yes.
   */
  readonly mayRansack?: (state: GameState, faction: FactionId, slot: number, system: SystemId) => boolean | undefined
  /**
   * Resources of one kind a faction holds outside its own slots, which count toward an ambition
   * as its tokens do. Base: none.
   */
  readonly alsoHolds?: (state: GameState, faction: FactionId, resource: Resource) => number | undefined
  /**
   * Whether `faction` keeps the supply of `resource` as a Cartel's holder does (`cartelSupply`):
   * its tokens stay in the supply for everyone to gain, and count as theirs. The campaign's
   * Monopolies. With no answer, only a Cartel keeps one.
   */
  readonly keepsSupply?: (state: GameState, faction: FactionId, resource: Resource) => boolean | undefined
  /**
   * Whether the Cartel of `resource` waits to have its holder's Rivals discard after scoring, with
   * the ambitions of `scored` paid. The mode then resolves it itself (`cartelDiscard`). The
   * campaign's Redeemer, whose objective acts at the same time and so may go first. With no
   * answer, the discard is part of the scoring.
   */
  readonly cartelWaits?: (scored: GameState, resource: Resource) => boolean | undefined
  /**
   * Whether Warlord counts Weapons with the Trophies: each Weapon a player has and each Weapon
   * Guild card, as the other ambitions count their own. The campaign's War Profiteering. With no
   * answer, Trophies alone.
   */
  readonly warlordCountsWeapons?: (state: GameState) => boolean | undefined
  /**
   * Whether each Guild card counts twice toward the ambition its suit feeds, for every player: the
   * campaign's Guild Supremacy. With no answer, once.
   */
  readonly guildsCountTwice?: (state: GameState) => boolean | undefined
  /**
   * What `faction` counts toward an ambition the base game does not have (`ADDED_AMBITIONS`): the
   * campaign's Edenguard, the Material and Fuel planets they control, and its Blightkin, the
   * systems with fresh Blight they do. It is declared, ranked and paid as any other. With no
   * answer, nothing.
   */
  readonly ambitionCount?: (state: GameState, faction: FactionId, ambition: Ambition) => number | undefined
  /**
   * Power a mode gives `faction` as `ambition` is scored, beside what its place pays and whether or
   * not it placed: the campaign's Banners of Hegemony, 2 for each Banner in a player's Trophies as
   * Warlord is scored. `why` finishes the log's line, after "for". With no answer, none.
   */
  readonly ambitionBonus?: (
    state: GameState,
    faction: FactionId,
    ambition: Ambition,
  ) => { readonly power: number; readonly why: string } | undefined
  /**
   * Whether a place `faction` takes in `ambition` pays it Power. `false` ranks the player as ever,
   * so they still keep a rival from a place, and pays them nothing for it: the campaign's Oath of
   * Peace, on Warlord. With no answer, a place pays.
   */
  readonly scoresPower?: (state: GameState, faction: FactionId, ambition: Ambition) => boolean | undefined
  /**
   * Whether first place in `ambition` pays `faction` what second place does, with no bonus city
   * Power. They have won it all the same, so the next player is paid for second as ever, and so are
   * they when they place second: the campaign's Vow of Survival. With no answer, first place pays.
   */
  readonly firstPaysSecond?: (state: GameState, faction: FactionId, ambition: Ambition) => boolean | undefined
  /**
   * What `faction` keeps in their Captives as a scored Tyrant returns the rest, agents and the
   * resources a mode put there: the campaign's Vow of Survival. With no answer, nothing.
   */
  readonly keepsCaptives?: (state: GameState, faction: FactionId) => readonly string[] | undefined
  /**
   * The players `ambition` is scored for as if they were one (`scoreAsOne`): the campaign's
   * Commonwealth, where its marker is. Their counts are put together to rank them, only an untied
   * first place pays, and what the group wins is split evenly among `members`. With no answer,
   * every player ranks and is paid alone.
   */
  readonly scoresAsOne?: (state: GameState, ambition: Ambition) => ScoringGroup | undefined
  /**
   * Whether `faction` may declare `ambition`, wherever a declaration is offered: a played card,
   * a card that declares, or a Prelude that does. `false` leaves it out. The campaign's Oath of
   * Peace, on Warlord. With no answer, they may.
   */
  readonly mayDeclare?: (state: GameState, faction: FactionId, ambition: Ambition) => boolean | undefined
  /**
   * A question a mode asks `faction` about resources they have just taken, before their slots are
   * settled (`overflowThen`): the campaign's Arsenal Keepers, which takes a Weapon instead of a
   * slot. Its answers go back to `overflowThen` with `then`. With no answer, the slots are
   * settled as ever.
   */
  readonly beforeSettle?: (state: GameState, faction: FactionId, then: Action) => Continue | undefined
  /**
   * Places a mode gives `faction` to keep resources in beside their slots, which the arrange step
   * offers with them (`offerArrange`): the campaign's Well of Empathy, for Psionic. Each holds any
   * number of the kinds it `accepts`, and a token moves between it and an open slot either way.
   * With no answer, the slots alone.
   */
  readonly arrangePlaces?: (state: GameState, faction: FactionId) => readonly ArrangePlace[] | undefined
  /**
   * Whether `defender`, a player, takes no Trophies for the attacking pieces a battle destroys.
   * `true` sends each home to its owner: the campaign's Well of Empathy. With no answer, they do.
   */
  readonly takesNoTrophies?: (state: GameState, defender: FactionId) => boolean | undefined
  /**
   * Where a destroyed piece goes instead of its owner's supply, one spent or returned from Trophies
   * included (`destroyedHome`): the campaign's The Dead Live, for a ship. With no answer, the
   * supply.
   */
  readonly destroyedTo?: (state: GameState, piece: FigureId) => LocationId | undefined
  /**
   * Whether `faction` provokes Outrage for destroying a city of `owner`'s in `system`. `false`: none
   * is provoked, and the city is razed all the same, with the ransack that follows. The campaign's
   * Feudal Law, for a Vassal and a rival Vassal's city. With no answer, they do.
   */
  readonly razeProvokes?: (state: GameState, faction: FactionId, system: SystemId, owner: ColorId) => boolean | undefined
  /**
   * The cards of the action deck, in the canonical order a chapter shuffles from. Base: the suit
   * cards for the player count. A mode adds cards that are not suit cards (`isSuitCard`) and
   * gives them their play.
   */
  readonly actionDeck?: (state: GameState) => readonly string[] | undefined
  /**
   * What a mode adds to a declaration: an action of its own for `faction`, taken once the marker
   * is on the ambition, which goes on to `then` when it is done. Base: nothing is added.
   */
  readonly afterDeclare?: (state: GameState, faction: FactionId, then: Action) => Action | undefined
  /**
   * The table once `faction` has declared `ambition` with something of a mode's in place of an
   * ambition marker, each of which stays where it is: the campaign's Conspirator, with a
   * Conspiracy. The ambition is declared for what answers a declaration, and not for scoring. Asked
   * only while a marker is left, as any declaration needs one. With no answer, a marker is placed.
   */
  readonly declaresUnmarked?: (state: GameState, faction: FactionId, ambition: Ambition) => GameState | undefined
  /** Whether an ambition was declared this round with no marker (`declaresUnmarked`). */
  readonly declaredUnmarked?: (state: GameState) => boolean | undefined
  /**
   * What a mode does with a declaration as its marker lands, whichever way `faction` declared:
   * the campaign's Doctrinal Faith, which places an Ideal on the ambition. It asks nothing, as a
   * declaration is part of other steps; `afterDeclare` is for what asks. With no answer, nothing.
   */
  readonly markerPlaced?: (state: GameState, faction: FactionId, ambition: Ambition) => GameState | undefined
  /**
   * Whether `faction` may use the actions printed on Guild cards: their Prelude actions and the
   * new actions taken in place of a standard one. Not their other abilities. Base: yes.
   */
  readonly mayUseGuildActions?: (state: GameState, faction: FactionId) => boolean | undefined
  /**
   * Whether a card's new action that only a mode can judge is open to `faction` now: one whose
   * condition reads what the mode keeps, as Golem Beacon's Awaken reads where the Golems are.
   * Base: closed.
   */
  readonly altReady?: (state: GameState, faction: FactionId, alt: string) => boolean | undefined
  /**
   * Whether planet `s` has no building slots now: the campaign's Broken Worlds. A building that
   * stands beside the slots (a Cloud City) is not counted by them, so it may still be built.
   * Base: the board's slots.
   */
  readonly slotsClosed?: (state: GameState, s: SystemId) => boolean | undefined
  /**
   * Tokens a mode keeps for `faction` outside their slots that a raid on them can take, each at
   * its own key cost: the campaign's Golems on a Golem Hearth. The raider takes one as they would
   * a resource from a slot. With no answer, a raid sees only the slots.
   */
  readonly alsoRaidable?: (state: GameState, faction: FactionId) => readonly { token: string; keys: number }[] | undefined
  /**
   * The Trophies and Captives of `victim`'s a raid by `thief` can take, one of each kind that is
   * alike: its key cost, where it goes, and its name for the table ("a red Ship from their
   * Trophies"). The campaign's Vow of Fairness. With no answer, a raid takes none.
   */
  readonly raidPieces?: (
    state: GameState,
    thief: FactionId,
    victim: FactionId,
  ) => readonly { piece: FigureId; keys: number; to: LocationId; name: string }[] | undefined
  /**
   * Resources a mode keeps for `faction` outside their slots that a rival's steal can still
   * take, though a raid cannot: the campaign's frozen resources, on the Imperial Trust and the
   * Merchant League, which have no raid cost (campaign rulebook p21, p27). `from` names where
   * each one is, for the table. With no answer, a steal sees only the slots.
   */
  readonly alsoStealable?: (state: GameState, faction: FactionId) => readonly { token: string; from: string }[] | undefined
  /**
   * Resources a mode keeps for `faction` outside their slots that are theirs to spend as if they
   * were in a slot: the campaign's Pirate Hoard. A Prelude spends from the slots first, and a
   * rival's steal of a resource by its type takes from the slots first too. With no answer, only
   * the slots are spent.
   */
  readonly alsoSpendable?: (state: GameState, faction: FactionId) => readonly string[] | undefined
  /**
   * A resource `thief` steals, `token`, still where it is taken from, and `then`, what comes once
   * it is placed. A mode with a place of its own for stolen resources (the campaign's Pirate
   * Hoard) answers by placing it, asking the thief where if it may go to more than one place, and
   * going on to `then`. With no answer, it goes to the thief's slots as any gain does.
   */
  readonly stealInto?: (state: GameState, thief: FactionId, token: string, then: Action) => RuleResult | undefined
  /**
   * A secured card `faction` has just lost to Outrage of its suit (`outrage.ts`). A mode answers
   * with what goes with it: the campaign's Merchant League takes the resources on it back to the
   * supply. With no answer, only the card goes.
   */
  readonly cardLost?: (state: GameState, faction: FactionId, card: string) => GameState | undefined
  /**
   * Whether a city at a gate may be taxed for nothing with no Gate Stations in play. The official
   * FAQ has a gate city lose its type once that card is scrapped, and a city with no type can still
   * be taxed. With no answer it cannot: no base game takes the card out of play.
   */
  readonly taxesTypeless?: (state: GameState) => boolean | undefined
  /**
   * `faction` has just provoked Outrage of `r` (`outrage.ts`), its tokens and cards gone. A mode
   * answers with what it keeps of that: the campaign notes an offer of Sycophants' ships, which
   * `interrupt` then asks. With no answer, nothing more happens.
   */
  readonly outrageProvoked?: (state: GameState, faction: FactionId, r: Resource) => GameState | undefined
  /**
   * `captor` has just captured `agents`, which are in their Captives box: by securing a Court card,
   * by taxing, by Abduct or by Gate Ports. Not an agent that comes there any other way, as one a
   * mode hands from player to player does. The campaign's Admiral counts captures. A mode that
   * captures an agent itself makes it known with `captured`.
   */
  readonly agentsCaptured?: (state: GameState, captor: FactionId, agents: readonly FigureId[]) => GameState | undefined
  /**
   * Prelude actions a mode adds to `faction`'s Prelude, beside the base rules' own: the
   * campaign's spending of a Golem. Each comes back to `then`, the Prelude, when it is done.
   */
  readonly preludeExtras?: (state: GameState, faction: FactionId, then: Action) => readonly Action[] | undefined
  /**
   * Moves a mode adds to `faction`'s Move, beside its own fleets: the campaign's Imperial ships
   * moved alone by Imperial Officers' holder. Each comes back to `then` when it is done.
   */
  readonly moveExtras?: (state: GameState, faction: FactionId, then: Action) => readonly Action[] | undefined
  /**
   * Systems `faction` may move to from `from` as if they were adjacent, beside the lanes of the
   * board: the campaign's Song of the Banner, between planets with Banners, and its Twisted
   * Passage, where a gate is broken. Every leg of a Move reads it (`moveDestinations`), and nothing
   * else that turns on adjacency does. With no answer, the lanes alone.
   */
  readonly alsoAdjacent?: (state: GameState, faction: FactionId, from: SystemId) => readonly SystemId[] | undefined
  /**
   * Whether the card `cardId`, played, may declare any ambition, as a 7 may: the campaign's
   * Pluralistic Faith, for a Faithful action card led. With no answer, a card declares the
   * ambition of its number, and a 7 any.
   */
  readonly declaresAny?: (state: GameState, cardId: string) => boolean
  /**
   * The sides the card `cardId` may be played on now, for a lead, a Surpass and a Pivot: the
   * campaign's Doctrinal Faith, which keeps a Faithful card to the Doctrine's side. A Copy has no
   * side, and does not ask. With no answer, every side it has (`sidesOf`).
   */
  readonly playSides?: (state: GameState, cardId: string) => readonly Suit[] | undefined
  /**
   * Checked before every step the rules take. A mode with something that must be settled first
   * (the campaign's Golems, spent or discarded and waiting to be placed) answers with the result
   * that settles it, and later resumes `next`, the continuation it interrupted. With no answer,
   * the step goes ahead.
   */
  readonly interrupt?: (state: GameState, next: Continue) => RuleResult | undefined
  /**
   * Whether `faction` still has a fleet on the map, whatever its ships and starports there count
   * to. `true`: it is not swept from the map, and places no ships at the end of its turn. The
   * campaign's Flagship, which is neither. With no answer, the count decides.
   */
  readonly hasFleet?: (state: GameState, faction: FactionId) => boolean | undefined
  /**
   * Whether `faction` may build a city or a starport in a building slot of `system`, or annex one
   * there. `false`: it may not. What is built beside the slots (a Cloud City) or at a gate is not
   * in a slot and stays, and so does a ship. The campaign's Flagship player, who builds on a board
   * of their own instead. With no answer, the slots are open.
   */
  readonly mayBuildInSlots?: (state: GameState, faction: FactionId, system: SystemId) => boolean | undefined
  /**
   * Builds a mode adds to `faction`'s Build, beside the base rules' own: the campaign's Flagship
   * board and the ship built at the Flagship. Each comes back to `then` when it is done.
   */
  readonly buildExtras?: (state: GameState, faction: FactionId, then: Action) => readonly Action[] | undefined
  /**
   * How a mode names a piece that stands where the base rules have no name for it: the campaign's
   * "Ship Crane Armor", for a building on a Flagship board. It is read after "the". With no
   * answer, a piece is named by its kind and the system it stands in.
   */
  readonly pieceLabel?: (state: GameState, piece: FigureId) => string | undefined
  /**
   * What fights for `color` in `system` that is no ship of its fleet (`battleFleet`), as the dice
   * it collects attacking: the campaign's Flagship, which collects one for each fresh starport on
   * its board. A number, 0 included, says that something of the kind stands there and is left when
   * the fleet is gone. `role` is given in a battle, and absent where a card counts `color`'s own
   * ships outside one (Galactic Rifles). With no answer, nothing does.
   */
  readonly battleDice?: (state: GameState, color: ColorId, system: SystemId, role?: 'attacker') => number | undefined
  /**
   * Where `attacker` may collect raid dice against `enemy`, in place of the base limit (defending
   * buildings in the system, or a defender with no buildings on the map):
   *
   *   - `'open'`: here, as if the defender had a building in the system;
   *   - `'buildings'`: only with defending buildings in the system, however few are on the map;
   *   - `'none'`: none may be collected, whatever the attacker holds;
   *   - `'limited'`: here, as with `'open'`, but the raid that follows takes resources and nothing
   *     else, and no more than `raidCap` allows (the campaign's Pirate Fleet).
   *
   * A card that opens or shuts raid dice (Raider Exosuits, Hidden Harbors) is read after the first
   * two as it is after the base limit. With no answer, the base limit.
   */
  readonly raidDice?: (
    state: GameState,
    attacker: FactionId,
    enemy: ColorId,
    system: SystemId,
  ) => 'open' | 'buildings' | 'none' | 'limited' | undefined
  /**
   * How many resources a raid may take whose dice were collected under `raidDice`'s `'limited'`,
   * asked once the hits are dealt and before the raid: the campaign's Pirate Fleet, one for each
   * damaged defending ship. With no answer, none.
   */
  readonly raidCap?: (state: GameState, attacker: FactionId, enemy: ColorId, system: SystemId) => number | undefined
  /**
   * Rerolls `attacker` may take attacking `enemy`, after the base game's: the campaign's Hunter
   * Squads, assault dice against an Outlaw. `die` is the die type taken, and `limit` how many at
   * most; each is offered once a roll, as the base sources are (`battle.ts`). Base: none.
   */
  readonly rerolls?: (
    state: GameState,
    attacker: FactionId,
    enemy: ColorId,
    rolls: readonly DieRoll[],
  ) => readonly { readonly id: string; readonly name: string; readonly die: DieRoll['die']; readonly limit: number }[] | undefined
  /**
   * Hits an interception deals for `defender` in `system` beyond one for each fresh ship of its
   * fleet: the campaign's Defense Array. Base: none.
   */
  readonly interceptHits?: (state: GameState, defender: ColorId, system: SystemId) => number | undefined
  /**
   * Pieces that are no ship and no building and take hits for `color` in a battle in `system`: the
   * buildings on the campaign's Flagship board, which stand in no system, and the campaign's
   * Banners and Bunkers, which stand in it. They are hit beside its ships while it attacks, and
   * beside its buildings while it defends; `role` says which, so a mode may name a piece for one
   * side alone. Asked again after each hit, so a piece that is hit only once another is gone is
   * named then. Base: none.
   */
  readonly alsoHit?: (
    state: GameState,
    color: ColorId,
    system: SystemId,
    role: 'attacker' | 'defender',
  ) => readonly FigureId[] | undefined
  /**
   * Pieces that must take the hits `color` takes as the attacker in `system` before any other of
   * theirs does: the ships on the campaign's Warden's Levy, which stand in no system and roll no
   * dice. One that is destroyed goes home, and is nobody's Trophy. Asked again after each hit.
   * Base: none.
   */
  readonly hitFirst?: (state: GameState, color: ColorId, system: SystemId) => readonly FigureId[] | undefined
  /**
   * The building hits it takes to damage a fresh `piece`, and again to destroy a damaged one, for a
   * piece `alsoHit` has a defender take hits on: the campaign's Bunkers, which take 2. Fewer hits
   * than that do nothing to it. With no answer, one.
   */
  readonly buildingHitsToHarm?: (state: GameState, piece: FigureId) => number | undefined
  /**
   * Pieces of `color`'s in `system` that are no `Ship` and count as fresh ships of theirs where a
   * lore card reads or moves ships: the campaign's Flagship. The cards that destroy or repair a
   * ship do not ask, since such a piece is never damaged or destroyed. Base: none.
   */
  readonly alsoShips?: (state: GameState, color: ColorId, system: SystemId) => readonly FigureId[] | undefined
  /**
   * Buildings of `color`'s that stand in no system and count as in `system` where a lore card
   * checks for buildings there: those on the campaign's Flagship board, where the Flagship is.
   * A rule that taxes, builds at or launches from a building does not ask. Base: none.
   */
  readonly alsoBuildings?: (state: GameState, color: ColorId, system: SystemId) => readonly FigureId[] | undefined
  /**
   * The mode's own state (`GameState.ext`) as `faction` may see it, for its bot (`observe`): the
   * whole of it without what the rules keep from that player. With no answer, a bot sees none of
   * it.
   */
  readonly seenBy?: (state: GameState, faction: FactionId) => GameState['ext']
  /**
   * The game with each of the mode's secrets that `faction` may not know dealt at random from what
   * they could be, for its bot to try choices out on (`stepBot`). It must come out the same for two
   * games that look the same to `faction`.
   */
  readonly dealSecrets?: (state: GameState, faction: FactionId) => GameState
  /**
   * Why the action that turned `before` into `after` showed `actor` one of the mode's hidden zones,
   * so a joined game will not let them take it back (`take-back.ts`): the campaign's Portal
   * search. Not a rule: it is read only by the client, and changes no game. Base: nothing hidden.
   */
  readonly takeBackLock?: (before: GameState, after: GameState, actor: FactionId) => string | undefined
}

/** A place a mode gives a player to keep resources in beside their slots (`RuleHooks.arrangePlaces`). */
export interface ArrangePlace {
  /** The pile it is, in the resource tracker. */
  readonly at: LocationId
  /** Its name, for the table. */
  readonly name: string
  /** The kinds of resource it holds, any number of each. */
  readonly accepts: readonly Resource[]
  /** What a raider pays, in keys, for each resource there. */
  readonly keys: number
}

/** The card currently leading the round, with the suit it was declared as. */
export interface Lead {
  readonly faction: FactionId
  readonly cardId: string
  readonly suit: Suit
  readonly strength: number
  readonly pips: number
  /** Set when the lead player declared an ambition — the card counts as strength 0. */
  readonly zeroed: boolean
}

/** The base game's five. The ones a game has are `GameState.ambitions`, to which a mode may add. */
export const AMBITIONS = ['Tycoon', 'Tyrant', 'Warlord', 'Keeper', 'Empath'] as const
/**
 * The ambitions a mode adds, each declared in place of one of the five: the campaign's Edenguard,
 * for Tycoon, and its Blightkin, for Empath. What a player counts toward one is the mode's to say
 * (`RuleHooks.ambitionCount`).
 */
export const ADDED_AMBITIONS = ['Edenguard', 'Blightkin'] as const
export type Ambition = (typeof AMBITIONS)[number] | (typeof ADDED_AMBITIONS)[number]

/** An ambition value box: `high` power to first place, `low` to second. */
export interface AmbitionMarker {
  readonly high: number
  readonly low: number
}

/** A marker placed on an ambition by declaring it. */
export interface Declaration {
  readonly ambition: Ambition
  readonly marker: AmbitionMarker
  /**
   * The round (within the chapter) it was declared in. Galactic Bards' window is "an ambition has
   * not been declared yet **this round**" (bc25, printed text), so the gate needs to tell this
   * round's declarations from an earlier round's — the list itself lives for the whole chapter.
   */
  readonly round: number
}

/**
 * A card played in the current round, and how. The physical board has a Lead slot and a
 * Surpass/Copy/Pivot slot; this is what fills them. Cleared at the start of each round.
 */
export interface RoundPlay {
  readonly faction: FactionId
  readonly cardId: string
  /**
   * `mirror` is a card with no suit of its own played to act as the lead card does. No base
   * rule makes that play; a mode that adds such cards does (`isSuitCard` in `cards.ts`).
   */
  readonly kind: 'lead' | 'surpass' | 'copy' | 'pivot' | 'mirror'
  /**
   * For a Pivot with a card of two sides (a Faithful card), the side it was played on. A lead and
   * a Surpass are played as the lead's suit (`GameState.lead`), and a Copy face down.
   */
  readonly suit?: Suit
}

export interface GameState {
  readonly board: BoardVariant
  /** Seating order. */
  readonly factions: readonly FactionId[]
  /** Every color with pieces, including rules-driven NPC colors in the campaign. */
  readonly colors: readonly ColorId[]
  /**
   * The rules version the game is played under, from its options (`RULES_VERSION`). A game keeps
   * the rules it began with unless its players update it (`UpdateRules`), so a rule that changes
   * later reads this to play an older game the old way, and its save and its journal on the server
   * still replay (docs/11 section 7).
   */
  readonly rulesVersion: number

  readonly ruleChain: readonly RuleModuleId[]
  /** Where a mode other than the base game changes a base rule. Empty in a base game. */
  readonly hooks: RuleHooks
  /** State a rule module owns, keyed by its id. The engine never reads it. Empty in a base game. */
  readonly ext: Readonly<Record<RuleModuleId, unknown>>

  readonly act: number
  readonly chapter: number
  readonly round: number

  readonly current: FactionId | undefined
  readonly figures: Tracker
  readonly cards: Tracker
  readonly resources: Tracker
  /** Court cards: the deck, the four display slots, each faction's secured pile, discard. */
  readonly courtCards: Tracker
  readonly rng: Rng

  /**
   * Cities taxed this turn, as figure ids — each City is taxed at most once per turn.
   * Tracked per city, not per system: 8 of the 18 planets have two building slots, so a
   * faction can hold two Cities in one system and may tax each. Mirrors HRF's
   * `f.taxed.cities` (game-common.scala:730, set at :744). Reset at end of turn.
   */
  readonly taxedThisTurn: readonly string[]

  /**
   * Buildings used to build a Ship this turn (figure ids). A Starport may produce at most
   * one Ship per turn — HRF's `worked` set, disabled with "built this turn"
   * (game-common.scala:916, set at :1019, cleared at :2142). Reset at end of turn.
   */
  readonly workedThisTurn: readonly string[]
  /**
   * Lore cards whose once-per-turn use is spent, cleared at end of turn.
   *
   * Separate from `workedThisTurn` (which tracks *buildings*) because these are cards, and HRF
   * keeps the same split — `f.used` for effects, `f.worked` for the things they act on.
   */
  readonly loreUsedThisTurn: readonly string[]
  /**
   * City figure ids standing **outside** their planet's building slots, which only Cloud Cities
   * (lore09) can produce. They are ordinary cities in every other respect — they rule, they can be
   * razed, they come off your player board — they just do not consume a slot, and they are how the
   * card's "max 1 per planet" is counted.
   */
  readonly unslotted: readonly string[]

  /**
   * Planets whose type has been changed by Mythic (Shaper, leader14), overriding the resource
   * printed on the board: "From now on, its planet type is the placed resource."
   *
   * A system present here has already been changed, which is also how the card's "cannot be
   * changed again with *Mythic*" is enforced — no separate used-list is needed. Read through
   * `planetResource`, never off `system(id).resource` directly.
   */
  readonly planetTypes: Readonly<Partial<Record<SystemId, Resource>>>

  /**
   * Court cards whose once-per-turn ability has been used (HRF's `f.used`). Reset with the
   * other per-turn limits at end of turn.
   */
  readonly usedThisTurn: readonly string[]

  /** Figure ids currently damaged (a fresh piece takes one hit to damage, another to destroy). */
  readonly damaged: readonly string[]

  // --- Leaders and Lore (docs/14) ---
  /** The variant's settings, or undefined for a base game. */
  readonly leadersAndLore: LeadersAndLoreOptions | undefined
  /** The leader each faction drafted, by card id. */
  readonly leaders: Readonly<Partial<Record<FactionId, string>>>
  /** The lore cards each faction drafted and holds. */
  readonly lores: Readonly<Partial<Record<FactionId, readonly string[]>>>
  /**
   * Cards dealt for the draft and not yet taken. Present only while drafting, and cleared when
   * it ends — the leftovers are returned to the box, as HRF does (`game-leaders.scala`).
   */
  /**
   * Lore that reached nobody: the shuffled remainder of the deck after dealing, plus whatever the
   * draft ended on. Kept because Learned (Archivist) draws from it after setup — HRF's
   * `unusedLores`. Empty in a base game and for a variant nobody drafts the Archivist in.
   */
  readonly unusedLore: readonly string[]

  readonly draft:
    | { readonly leaders: readonly string[]; readonly lores: readonly string[] }
    | undefined

  /**
   * The most recent battle roll, kept only so the UI can show the dice and animate them. It
   * is a *view* of what the seeded RNG already produced during `battle/roll`, set there and
   * cleared when the battle finishes; nothing in the rules reads it. Survives replay because
   * it is recomputed on the same roll.
   */
  readonly lastRoll: { readonly dice: readonly DieRoll[] } | undefined

  /**
   * Resource types each faction is outraged at, and so cannot spend for that resource's
   * Prelude action. Destroying a City in battle outrages the **attacker** — see
   * `outrage.ts` and docs/09 section 3a. Nothing clears it in the base game.
   */
  readonly outraged: Readonly<Partial<Record<FactionId, readonly Resource[]>>>

  /**
   * A Weapon spent in the Prelude lets this turn's card Battle even when its suit cannot
   * (HRF's `f.anyBattle`). Bought at most once, and reset at end of turn.
   */
  readonly anyBattle: boolean

  // --- round / turn state ---
  /** Seating rotated so index 0 currently holds initiative. */
  readonly initiativeOrder: readonly FactionId[]
  readonly lead: Lead | undefined
  /** Cards played this round, in order — fills the board's Lead / Surpass slots. */
  readonly roundPlays: readonly RoundPlay[]
  /** Faction that has seized initiative this round, if any. */
  readonly seized: FactionId | undefined
  /** Consecutive passes by factions still holding cards. */
  readonly passed: number
  /**
   * A pass skips the players with no cards in hand (`PASS_SKIPS` in `rules/turn.ts`). Set by the
   * first lead or pass that carries the mark, so unset only while a game recorded before it plays.
   */
  readonly passSkips?: true

  // --- ambitions / scoring ---
  readonly ambitions: readonly Ambition[]
  /** Markers available to declare this chapter. */
  readonly ambitionable: readonly AmbitionMarker[]
  /** Markers placed on ambitions this chapter by declaration. */
  readonly declared: readonly Declaration[]
  /** Accumulated power per faction — the score. Only seated factions are present. */
  readonly power: Readonly<Partial<Record<FactionId, number>>>

  /**
   * Repositioning moves made in the arrange step currently open, reset when it closes.
   *
   * The arrange menu is the one place in the game whose options form a **cycle**: with a free slot
   * you may shuffle a held token between slots forever, each move a legal position the engine will
   * re-offer. Everywhere else a repeat spends something — a pip, a token, a piece — and so
   * terminates on its own.
   *
   * Bounding it here makes termination a property of the rules rather than something every bot has
   * to rediscover. Three separate bots have livelocked on this menu: `trivialBot` (which takes the
   * first option offered and so never reached `Done`), and any evaluator that finds two arrangements
   * equal — which is common, since resources of the same kind are interchangeable.
   *
   * Only *repositioning* is counted. Landing an arrival, ejecting and discarding all consume a
   * token, so they already terminate, and capping them could strand a player with an illegal row
   * and no way to make it legal — a dead end, which is worse than a loop. See `ARRANGE_MOVE_CAP`.
   */
  readonly arrangeMoves?: number

  /**
   * The players owed a look at their resource slots, because they took a resource or a returned
   * city covered a slot, each with the tokens they took (`rules/gains.ts`). Undefined when nobody
   * is, and always in a game begun before `ARRANGE_ON_GAIN_FROM`.
   */
  readonly arrangeOwed?: Readonly<Partial<Record<FactionId, readonly EntityId[]>>> | undefined

  /**
   * The position an action was bought from in the Prelude, which its Cancel returns to
   * (`rules/cancel.ts`). Only from the purchase to the next Prelude menu, so never one inside
   * another, and never for a purchase recorded before its Cancel gave the payment back.
   */
  readonly beforePurchase?: GameState | undefined

  /** Every external action applied so far — the save format. */
  readonly journal: readonly string[]
  readonly log: readonly string[]
  readonly isOver: boolean
  readonly winners: readonly FactionId[]
  /**
   * The first places of the last scoring, with the Power each paid, city bonus included. No base
   * rule reads it: it is what a mode needs to reward a win by its size.
   */
  readonly ambitionWins: readonly AmbitionWin[]
  /**
   * How each ambition of the last scoring came out, in the order they were scored. No base rule
   * reads it: it is what a mode needs where a tie, or nobody winning, counts for something.
   */
  readonly ambitionPlaces: readonly AmbitionPlaces[]
}

/** One ambition won outright: who took first place, and the Power they gained for it. */
export interface AmbitionWin {
  readonly faction: FactionId
  readonly ambition: Ambition
  readonly power: number
}

/** The places of one ambition scored. The Power they paid is `AmbitionWin`'s to say. */
export interface AmbitionPlaces {
  readonly ambition: Ambition
  /**
   * First place, untied. Undefined where it was tied, where nobody counted anything, and where the
   * out-of-play resources of two players or a group scored as one took it.
   */
  readonly first: FactionId | undefined
  /**
   * The players level for first place. One alone is level with the out-of-play resources, and a
   * group scored as one that is level is each of its members.
   */
  readonly tied: readonly FactionId[]
  /** Second place, untied. An ambition scored for a group as one has none. */
  readonly second: FactionId | undefined
}

export function withState(state: GameState, patch: Partial<GameState>): GameState {
  return { ...state, ...patch }
}

/** Push a module onto the front of the chain, so it intercepts ahead of existing rules. */
export function prependRuleModule(state: GameState, id: RuleModuleId): GameState {
  if (state.ruleChain.includes(id)) return state
  return { ...state, ruleChain: [id, ...state.ruleChain] }
}

export function appendLog(state: GameState, message: string): GameState {
  return { ...state, log: [...state.log, message] }
}

export function recordJournal(state: GameState, encoded: string): GameState {
  return { ...state, journal: [...state.journal, encoded] }
}
