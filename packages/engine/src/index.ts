/**
 * @arcs/engine — rules, state and serialization for Arcs.
 *
 * Contract (docs/02-technology-choice.md section 4.1):
 *   - zero runtime dependencies
 *   - no DOM: runs identically in a browser, in Node and in a Worker
 *   - pure: (state, action) => Continue, no IO, no clock, no global randomness
 *   - immutable state with structural sharing
 */

export * from './ids.js'
export * from './rng.js'
export * from './tracker.js'
export * from './board.js'
export * from './action.js'
export * from './continue.js'
export * from './state.js'
export * from './dispatch.js'
export * from './observe.js'
export * from './take-back.js'
export * from './ai/bot.js'
export * from './ai/intent.js'
export * from './ai/value.js'
export * from './ai/income.js'
export * from './ai/feasibility.js'
export * from './ai/declare-ready.js'
export * from './ai/heuristic.js'
export * from './ai/baseline.js'
export * from './ai/goal.js'
export * from './ai/mobile.js'
export * from './ai/declarer.js'
export * from './ai/menu.js'
export * from './ai/guard.js'
export * from './ai/rival.js'
export * from './ai/weapon.js'
export * from './ai/hand.js'
export * from './ai/threat.js'
export * from './ai/easy.js'
export * from './ai/levels.js'
export * from './ai/play.js'
export * from './ai/rollout.js'
export * from './ai/search.js'
export * from './ai/arena.js'
export * from './cards.js'
export * from './resources.js'
export * from './outrage.js'
export * from './prelude.js'
export * from './court.js'
export * from './leaders.js'
export * from './lore.js'
export * from './guild-actions.js'
export * from './control.js'
export * from './dice.js'
export {
  CITIES_PER_FACTION,
  SHIPS_PER_FACTION,
  STARPORTS_PER_FACTION,
  SetupModule,
  StartSetup,
} from './rules/setup.js'
export {
  BARDS_SURPASS_OR_PIVOT_FROM,
  CheckSeize,
  PASS_SKIPS,
  StartChapter,
  StartRound,
  TurnModule,
  goBack,
  startsPassSkips,
} from './rules/turn.js'
export {
  ARRANGE_MOVE_CAP,
  ARRANGE_ON_GAIN_FROM,
  ARRANGE_WITH_ROOM_FROM,
  StandardActionsModule,
  arrangePlaces,
  arrangeThen,
  canCatapult,
  canSecure,
  canTake,
  captured,
  catapultPorts,
  endsCatapult,
  gatePortsCapture,
  hasShipyard,
  influenceSlots,
  moveDestinations,
  offerMoveMore,
  offerSprint,
  overflowThen,
  RANSACK_DUE_FROM,
  SPRINT_CATAPULT_FROM,
  thenSprint,
} from './rules/standard-actions.js'
export {
  AmbitionsModule,
  CHAPTERS_IN_GAME,
  MARKERS,
  AMBITION_STRENGTH,
  PHANTOM_AMBITION,
  ScoreAmbitions,
  afterDeclarePeek,
  ambitionBonuses,
  ambitionStandings,
  cartelDiscard,
  chapterAmbitionable,
  ambitionsForStrength,
  mayDeclare,
  metric,
  phantomHolding,
  placesInDeclared,
  rivalHoldings,
  scoreAsOne,
  takeAmbitionMarker,
  wouldPlace,
} from './rules/ambitions.js'
export {
  BattleModule,
  battleFleet,
  battleTargetsAt,
  canBattle,
  interceptionRisk,
  mayBattle,
  riflesSources,
  stillAttacking,
  targetsAt,
} from './rules/battle.js'
export { BACK, cancelOr, cancelable, isCancelable, underWay } from './rules/cancel.js'
export { LeadersModule } from './rules/leaders.js'
export { VoxModule, VoxTrigger, settleSlots } from './rules/vox.js'

import { board } from './board.js'
import { RuleRegistry, advance } from './dispatch.js'
import type { RuleResult } from './dispatch.js'
import type { ColorId, FactionId } from './ids.js'
import { rng } from './rng.js'
import { AmbitionsModule } from './rules/ambitions.js'
import { LeadersModule } from './rules/leaders.js'
import { BattleModule } from './rules/battle.js'
import { SetupModule, StartSetup } from './rules/setup.js'
import { ARRANGE_ON_GAIN_FROM, StandardActionsModule, slotsSettled } from './rules/standard-actions.js'
import { TurnModule } from './rules/turn.js'
import { VoxModule } from './rules/vox.js'
import { AMBITIONS } from './state.js'
import type { BotLevel } from './ai/levels.js'
import type { LeadersAndLoreOptions } from './leaders.js'
import type { GameState, RuleModuleId } from './state.js'
import { emptyTracker } from './tracker.js'

export interface NewGameOptions {
  /** Required, never defaulted — see docs/05-board-topology.md section 2. */
  readonly board: string
  readonly factions: readonly FactionId[]
  readonly seed: number
  /** Rules-driven colors that hold pieces but are never a player: 'empire', 'blights', 'free'. */
  readonly npcColors?: readonly ColorId[]
  /**
   * Rule modules placed ahead of the base chain, by id; the first module to handle an action wins.
   *
   * How a mode that is not the base game gets its rules in without the base rules knowing it
   * exists (docs/23 section 3). Absent for a base game, whose chain is then exactly what it was.
   * The registry the game runs under must hold every module named here, so a save from a mode this
   * build does not have fails at its first action with the missing module's name.
   */
  readonly modules?: readonly RuleModuleId[]
  /**
   * What a named module starts with, keyed by its id: the starting value of `GameState.ext`. It
   * is how a mode takes options of its own, and it is here so that a save carries them. The
   * engine copies it in and never reads it.
   */
  readonly ext?: Readonly<Record<RuleModuleId, unknown>>
  /** Omitted for a base game; present to play with leaders and lore. */
  readonly leadersAndLore?: LeadersAndLoreOptions
  /**
   * Seats played by a bot.
   *
   * **Here rather than beside the save because replay needs it.** The journal records actions, not
   * who chose them, so a bot's game replays byte-for-byte as a human's — but a *loaded* game has to
   * know whether to compute blue's turn or wait for a human, and without this it stalls forever on
   * a player who is not there. It is a property of how the game was set up, which is what `options`
   * is for. See docs/19 section 2 and docs/03 section 9a.
   */
  readonly bots?: readonly FactionId[]
  /**
   * How strongly the bot seats play. Absent means 'normal', so every save made before levels
   * existed loads and replays identically; its bot seats then play on as today's normal, which is
   * not the bot they started against. One level for the whole game rather than per seat: the
   * mapping lives in `ai/levels.ts`, and the journal is unaffected either way, since it records
   * actions rather than who chose them.
   */
  readonly botLevel?: BotLevel
  /**
   * The rules version the game began under (`RULES_VERSION`), recorded when it is created
   * (`recordRulesVersion`) and read through `GameState.rulesVersion`. Absent in every game
   * created before versions were recorded, which plays as `UNRECORDED_RULES_VERSION` (docs/11
   * section 7).
   */
  readonly rulesVersion?: number
  /**
   * What the players call themselves, by seat, for the seats that have a name. Here so that a save
   * carries them. The engine never reads them: its log, its prompts and the journal go by color,
   * and the client puts the names in as it draws (docs/10, "Names").
   */
  readonly names?: Readonly<Partial<Record<FactionId, string>>>
}

/**
 * The rules version a new game is played under (docs/11 section 7).
 *
 * A save, and a game on the server, is its options and its journal, replayed on whatever engine
 * is deployed. A rule that changes what a replay does breaks every game it reaches mid-play, so a
 * change of that kind takes the next version and reads `GameState.rulesVersion` to keep older
 * games on the old rule. The players of such a game may update it (`UpdateRules`), so a change must
 * also hold from the start of any turn. Each version:
 *
 * 1. Every game until the Pirate: of the Act II fates only the Blight Speaker is built.
 * 2. The Pirate is built for Act II (PR #143).
 * 3. The Pathfinder is built for Act II (PR #144).
 * 4. The Hegemon is built for Act II (PR #146).
 * 5. The Planet Breaker is built for Act II (PR #147).
 * 6. The Planet Breaker's Planet Hammer does what it says: Prepare, Break World and the Refugees
 *    (PR #155). Under 5 it did nothing, and a Construction pip with nothing to build was lost.
 * 7. Galactic Bards is offered after a Surpass or a Pivot only, as the card says
 *    (`BARDS_SURPASS_OR_PIVOT_FROM`, PR #162). Under 6 it was offered after a Copy too.
 * 8. The Partisan's Act I Resolution card is applied (`RESOLVED_FROM`, PR #164, R1 of docs/27).
 *    Under 7 it was logged and moved nothing.
 * 9. The Magnate's Act I Resolution card is applied (PR #165, R2 of docs/27). Under 8 it was
 *    logged and moved nothing.
 * 10. The Founder's Act I Resolution card is applied (PR #166, R3 of docs/27). Under 9 it was
 *    logged and moved nothing.
 * 11. The Caretaker's Act I Resolution card is applied (PR #167, R4 of docs/27). Under 10 it was
 *    logged and moved nothing.
 * 12. The Believer's Act I Resolution card is applied (PR #168, R5 of docs/27). Under 11 it was
 *    logged and moved nothing.
 * 13. The Advocate's Act I Resolution card is applied (PR #170, R6 of docs/27). Under 12 it was
 *    logged and moved nothing.
 * 14. The Steward's Act I Resolution card is applied (PR #171, R7 of docs/27). Under 13 it was
 *    logged and moved nothing.
 * 15. The Admiral's Act I Resolution card is applied (R8 of docs/27), and Use Imperial Foundries
 *    is in force by the rules booklet. Under 14 the card was logged and moved nothing, and the
 *    edict was resolved while anyone held the Admiral fate.
 * 16. Provoking Outrage discards the matching resource on Ancient Holdings too, as the rulebook
 *    says of every resource the player has (`OUTRAGE_SWEEPS_HOLDINGS_FROM`, PR #176). Under 15
 *    the sweep read the city slots only and the card's resource stayed.
 * 17. An Outrage provoked with no agent in supply takes the next agent back in that player's
 *    supply, as the rulebook's placeholder does (`OUTRAGE_AGENT_OWED_FROM`, PR #177). Under 16
 *    the slot stayed empty and the player kept the agent.
 * 18. The Peacekeeper is built for Act II (B1 of docs/28, PR #178).
 * 19. The Pacifist is built for Act II (B2 of docs/28, PR #179).
 * 20. The Warden is built for Act II (B3 of docs/28, PR #180).
 * 21. The Golems law wakes every Golem at the setup of Act II (`GOLEMS_WAKE_AT_SETUP_FROM`, K0 of
 *    docs/29, PR #182). Under 20 they began the act as Act I left them.
 * 22. The Admiral is built for Act II, for a player who keeps it (K1 of docs/29, PR #183).
 * 23. The resource slots may be rearranged when a player takes a resource or a returned city
 *    covers a slot, and at no other time, and a resource there is room for is not discarded
 *    (`ARRANGE_ON_GAIN_FROM`, PR #185). Under 22 the Prelude offered it every turn instead.
 * 24. The Steward is built for Act II, for a player who keeps it (K2 of docs/29, PR #190).
 * 25. The Partisan is built for Act II, for a player who keeps it (K3 of docs/29, PR #191).
 * 26. The Advocate is built for Act II, for a player who keeps it (K4 of docs/29, PR #192).
 * 27. The Caretaker is built for Act II, for a player who keeps it, and the Plot to Kidnap's Crisis
 *     attaches The Young Light beside a card already attached to it (K5 of docs/29, PR #193).
 * 28. The Believer is built for Act II, for a player who keeps it (K6 of docs/29, PR #194).
 * 29. The Magnate is built for Act II, for a player who keeps it (K7 of docs/29, PR #195).
 * 30. The Founder is built for Act II, for a player who keeps it (K8 of docs/29, PR #196).
 * 31. Three rules of the campaign put right: Plot to Kidnap's shuffle changes the discard pile's
 *     order (`KIDNAP_SHUFFLES_FROM`), a Faithful card declares any ambition whoever the Believer is
 *     now (`FAITH_OUTLASTS_BELIEVER_FROM`), and harm outside a battle counts under Feudal Law
 *     (`HARM_OUTSIDE_BATTLE_FROM`).
 * 32. A resource taken opens the slot board whenever there is an open slot to move one to
 *     (`ARRANGE_WITH_ROOM_FROM`). Under 31 it did not while everything held was of one kind.
 * 33. The campaign's Act III may be played, to the campaign's end (`ACT_THREE_FROM`, docs/30 PR
 *     T1). Under 32 every campaign ended after Act II.
 * 34. A player with a Flagship and a "C" fate for Act III may Resettle it as the act is set up
 *     (`FLAGSHIP_RESETTLE_FROM`, docs/30 PR T2), and Planting Banners stays with a Hegemon who
 *     takes another fate (`PLANTING_OUTLASTS_HEGEMON_FROM`). Under 33 the Flagship was kept, and
 *     Planting Banners left with the fate.
 * 35. The Overlord is built, the first fate drawn for Act III, and a final objective completed wins
 *     the campaign at a chapter's end (docs/30 PR T3). Under 34 no fate was built for Act III.
 * 36. The Redeemer is built for Act III (docs/30 PR C2).
 * 37. The Guardian is built for Act III, with an ambition of its own (docs/30 PR C3).
 * 38. The Naturalist is built for Act III, with an ambition of its own (docs/30 PR C4).
 * 39. The Survivalist is built for Act III (docs/30 PR C5).
 * 40. The Judge is built for Act III (docs/30 PR C6).
 * 41. The Gate Wraith is built for Act III, with gates that go out of play (docs/30 PR C7).
 * 42. Nine rules put right (docs/09 section 4b). Each city destroyed in a battle is ransacked for,
 *     before the raid, and no ransack is passed (`RANSACK_DUE_FROM`). A tie for first pays a leader
 *     whose card gives nothing for second place nothing. Generous gives, and a First Regent leaving
 *     the Empire hands on the tile, to the first in turn order of those tied. A Cartel's discard
 *     after scoring takes what a card like the Pirate Hoard holds. The Dead Live has the Imperial
 *     ships too. A game tied on Power goes to the first in turn order, not the first seat. And
 *     Galactic Rifles ransacks for a city it destroys.
 * 43. In Act III a player who was the Planet Breaker takes no more Hammer Fragments, and a planet
 *     they break does not advance their new fate's objective (docs/30 section 7.3).
 * 44. The Conspirator is built for Act III, who declares with no marker (docs/30 PR C8).
 * 45. The Hegemon is built for Act III, the first fate kept for it, with two grand ambitions in place
 *     of an objective, and its Act II Resolution card is applied (docs/30 PR L1).
 * 46. The Partisan is built for Act III, and its Act II Resolution card is applied (docs/30 PR L2).
 * 47. The Planet Breaker is built for Act III, and its Act II Resolution card is applied (docs/30
 *     PR L3).
 * 48. The Blight Speaker is built for Act III, and its Act II Resolution card is applied (docs/30
 *     PR L4).
 * 49. The Admiral is built for Act III, and its Act II Resolution card is applied (docs/30 PR L5).
 * 50. The Advocate is built for Act III, and its Act II Resolution card is applied (docs/30 PR L6).
 * 51. The Believer is built for Act III, and its Act II Resolution card is applied (docs/30 PR L7).
 * 52. The Warden is built for Act III, and its Act II Resolution card is applied (docs/30 PR L8).
 * 53. The Founder is built for Act III, and its Act II Resolution card is applied (docs/30 PR L9).
 * 54. The Caretaker is built for Act III, and its Act II Resolution card is applied (docs/30 PR
 *     L10).
 * 55. The Magnate is built for Act III, and its Act II Resolution card is applied (docs/30 PR L11).
 * 56. The Pacifist is built for Act III, and its Act II Resolution card is applied (docs/30 PR
 *     L12).
 * 57. The Peacekeeper is built for Act III, and its Act II Resolution card is applied (docs/30 PR
 *     L13).
 * 58. The Steward is built for Act III, and its Act II Resolution card is applied (docs/30 PR L14).
 * 59. The Pathfinder is built for Act III, and its Act II Resolution card is applied (docs/30 PR
 *     L15).
 * 60. The Pirate is built for Act III, and its Act II Resolution card is applied (docs/30 PR L16).
 * 61. Three base rules put right (docs/13, docs/14). An Interest asks whom it steals from once the
 *     supply is out (`INTEREST_ASKS_FROM`). Guild Struggle recycles the discard with nothing
 *     stolen, and buries a stolen Sworn Guardians (`STRUGGLE_WHOLE_FROM`). And Sprinter Drives is
 *     offered when a catapult run ends (`SPRINT_AFTER_RUN_FROM`).
 * 62. Rules of the campaign put right. A player with no open slot makes room for a Golem from an
 *     Unstable card or Stone-Speakers, where under 61 they did not take it
 *     (`ROOM_FOR_A_GOLEM_FROM`). And a Summit gives what the Pirate Hoard and the Well of Empathy
 *     hold (`GIVES_FROM_CARDS_FROM`).
 * 63. Sprinter Drives' further move from a starport may be a Catapult (`SPRINT_CATAPULT_FROM`). And
 *     two rules of the campaign put right. A Cartel and an Interest steal frozen resources, as
 *     Silver-Tongues does (`CARDS_STEAL_FROZEN_FROM`). And Empath's Vision rerolls the event die
 *     rolled as a move leaves the Twisted Passage (`EXIT_REROLL_FROM`).
 */
export const RULES_VERSION = 63

/**
 * The rules of a game whose options record none: one created before versions were recorded, by an
 * engine whose rules were at most these. One that already went through a change is replayed under
 * the rules before it (`replayCompatible`).
 */
export const UNRECORDED_RULES_VERSION = 5

/** A new game's options, with the rules it begins under recorded unless they already are. */
export function recordRulesVersion(options: NewGameOptions): NewGameOptions {
  return options.rulesVersion === undefined ? { ...options, rulesVersion: RULES_VERSION } : options
}

export function defaultRegistry(): RuleRegistry {
  return new RuleRegistry()
    .register(LeadersModule)
    .register(SetupModule)
    .register(TurnModule)
    .register(AmbitionsModule)
    .register(StandardActionsModule)
    .register(BattleModule)
    .register(VoxModule)
}

export function createGame(options: NewGameOptions): GameState {
  const variant = board(options.board)

  if (options.factions.length === 0) throw new Error('a game needs at least one faction')
  if (variant.starting.length > 0 && options.factions.length !== variant.starting.length) {
    throw new Error(
      `board ${variant.name} seats ${variant.starting.length} factions, got ${options.factions.length}`,
    )
  }

  return {
    board: variant,
    factions: [...options.factions],
    colors: [...options.factions, ...(options.npcColors ?? [])],
    rulesVersion: options.rulesVersion ?? UNRECORDED_RULES_VERSION,
    ruleChain: [
      ...(options.modules ?? []),
      ...(options.leadersAndLore === undefined ? [] : ['leaders']),
      'setup',
      'turn',
      'ambitions',
      'standard-actions',
      'battle',
      'vox',
    ],
    hooks: {},
    ext: { ...(options.ext ?? {}) },
    act: 0,
    chapter: 0,
    round: 0,
    current: undefined,
    figures: emptyTracker(),
    cards: emptyTracker(),
    resources: emptyTracker(),
    courtCards: emptyTracker(),
    taxedThisTurn: [],
    workedThisTurn: [],
    loreUsedThisTurn: [],
    unslotted: [],
    planetTypes: {},
    unusedLore: [],
    usedThisTurn: [],
    damaged: [],
    lastRoll: undefined,
    leadersAndLore: options.leadersAndLore,
    leaders: {},
    lores: {},
    draft: undefined,
    outraged: {},
    anyBattle: false,
    rng: rng(options.seed),
    initiativeOrder: [...options.factions],
    lead: undefined,
    roundPlays: [],
    seized: undefined,
    passed: 0,
    ambitions: [...AMBITIONS],
    ambitionable: [],
    declared: [],
    power: Object.fromEntries(options.factions.map((f) => [f, 0])),
    journal: [],
    log: [],
    isOver: false,
    winners: [],
    ambitionWins: [],
    ambitionPlaces: [],
  }
}

/** Create a game and run setup to the first decision point. */
export function startGame(
  options: NewGameOptions,
  registry: RuleRegistry = defaultRegistry(),
): RuleResult {
  return advance(createGame(options), StartSetup(), registry)
}

// --- journal: undo / save / load -------------------------------------------
//
// A game is its options plus the ordered list of external (player-chosen) actions. Because
// the engine is deterministic — all randomness is the seeded RNG in state — replaying that
// list from a fresh game reproduces the exact state. That single fact gives undo, save and
// load for free. See docs/01 section 3.4 and docs/11-persistence.md.

import { decodeAction, encodeAction } from './action.js'
import type { Action } from './action.js'

/**
 * Apply a player-chosen action and record it in the journal. This is the recording
 * counterpart to `advance`; the UI and the arena drive games through it so the journal
 * stays authoritative.
 */
export function applyExternal(
  result: RuleResult,
  action: Action,
  registry: RuleRegistry = defaultRegistry(),
): RuleResult {
  const next = action.type === UPDATE_RULES ? updatedRules(result, action) : advance(result.state, action, registry)
  return {
    ...next,
    state: { ...next.state, journal: [...result.state.journal, encodeAction(action)] },
  }
}

const UPDATE_RULES = 'game/update-rules'

/**
 * Bring a game begun under older rules up to the newest (docs/11 section 7), asked for by
 * `faction`, on anyone's turn. It is an entry in the journal like any move, so it reaches every
 * copy of a joined game, and what was played before it replays under the rules it was played by.
 */
export const UpdateRules = (faction: FactionId): Action => ({ type: UPDATE_RULES, faction, version: RULES_VERSION })

/** The questions a turn begins with, a card to lead or to follow with. */
const CARD_PLAYS: readonly string[] = ['turn/lead', 'turn/pass', 'turn/surpass', 'turn/pivot', 'turn/copy']

/** Whether a game is on older rules, and may be updated now or at the next turn. */
export const hasOlderRules = (state: GameState): boolean => state.rulesVersion < RULES_VERSION && !state.isOver

/**
 * Whether it may be updated now: while the game waits for a card to be played. In the middle of a
 * turn some of the old rules are still under way. A battle has counted its razed cities by them,
 * and a Cancel returns to a position that was played by them.
 */
export function canUpdateRules(result: RuleResult): boolean {
  const c = result.continue
  return hasOlderRules(result.state) && c.kind === 'ask' && c.actions.some((a) => CARD_PLAYS.includes(a.type))
}

/**
 * The question stands as it was, and its answer is played by the new rules.
 *
 * Every rule that has changed is read as it applies, and needs nothing that a game begun before it
 * went without, but for one. Before `ARRANGE_ON_GAIN_FROM` each Prelude let a player move a
 * resource out of a slot that a city had covered, and after it a gain does, so anyone with one
 * there is owed a look at their slots. A later change that needs something laid down earlier lays
 * it down here.
 */
function updatedRules(result: RuleResult, action: Action): RuleResult {
  const { state } = result
  const version = action['version'] as number
  if (!Number.isInteger(version) || version <= state.rulesVersion || version > RULES_VERSION) {
    throw new Error(`a game on rules version ${state.rulesVersion} cannot be updated to ${version}`)
  }
  const line = `${action['faction'] as FactionId} updated the game to the newest rules`
  const next: GameState = { ...state, rulesVersion: version, log: [...state.log, line] }
  const covered = state.rulesVersion < ARRANGE_ON_GAIN_FROM ? state.factions.filter((f) => !slotsSettled(state, f)) : []
  if (covered.length === 0) return { ...result, state: next }
  return { ...result, state: { ...next, arrangeOwed: Object.fromEntries(covered.map((f) => [f, []])) } }
}

/** Rebuild a game from its options and a journal of encoded external actions. */
export function replayGame(
  options: NewGameOptions,
  journal: readonly string[],
  registry: RuleRegistry = defaultRegistry(),
): RuleResult {
  let result = startGame(options, registry)
  for (const encoded of journal) {
    result = applyExternal(result, decodeAction(encoded), registry)
  }
  return result
}

/**
 * Replay a game whose options may record no rules version, and say which version it replays under.
 *
 * A recorded version is replayed as it is. A game that records none was created before versions
 * were, under rules no newer than `UNRECORDED_RULES_VERSION`, and it may have gone through a
 * change under the rules before it: each Act II fate built changed the deal of every game already
 * past it, so its fate choices no longer replayed. Each version is tried from the newest down, and
 * the first that replays the whole journal is the game's. The options returned record it, and play
 * goes on under it. If none replays, the newest one's error is thrown.
 *
 * Only a journal can tell the versions apart, so one that stops after the deal and before anyone
 * chooses replays under the newest: such a game is offered the newest rules' deal.
 */
export function replayCompatible(
  options: NewGameOptions,
  journal: readonly string[],
  registry: RuleRegistry = defaultRegistry(),
): { options: NewGameOptions; result: RuleResult } {
  if (options.rulesVersion !== undefined) {
    return { options, result: replayGame(options, journal, registry) }
  }
  let first: unknown
  for (let rulesVersion = UNRECORDED_RULES_VERSION; rulesVersion >= 1; rulesVersion--) {
    const tried = { ...options, rulesVersion }
    try {
      return { options: tried, result: replayGame(tried, journal, registry) }
    } catch (e) {
      first ??= e
    }
  }
  throw first
}

/** Step back one external action by replaying the journal minus its last entry. */
export function undo(
  options: NewGameOptions,
  result: RuleResult,
  registry: RuleRegistry = defaultRegistry(),
): RuleResult {
  const journal = result.state.journal
  if (journal.length === 0) return result
  return replayGame(options, journal.slice(0, -1), registry)
}

export const SAVE_VERSION = 1

export interface SavedGame {
  readonly version: number
  readonly options: NewGameOptions
  readonly journal: readonly string[]
}

/** Serialize a game to a portable, diffable JSON string. Tiny — it is the journal, not state. */
export function serializeGame(options: NewGameOptions, result: RuleResult): string {
  const save: SavedGame = {
    version: SAVE_VERSION,
    options,
    journal: result.state.journal,
  }
  return JSON.stringify(save, null, 2)
}

/** Parse and rebuild a saved game. Throws with a clear message on a bad or wrong-version file. */
export function loadGame(
  json: string,
  registry: RuleRegistry = defaultRegistry(),
): { options: NewGameOptions; result: RuleResult } {
  let save: SavedGame
  try {
    save = JSON.parse(json) as SavedGame
  } catch {
    throw new Error('not a valid save file (invalid JSON)')
  }
  if (save.version !== SAVE_VERSION) {
    throw new Error(`unsupported save version ${save.version} (expected ${SAVE_VERSION})`)
  }
  if (save.options === undefined || !Array.isArray(save.journal)) {
    throw new Error('save file is missing options or journal')
  }
  return replayCompatible(save.options, save.journal, registry)
}
