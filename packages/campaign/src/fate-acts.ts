/**
 * Each fate in each act it is built for (docs/24 section 3.2).
 *
 * A fate reads its own id in three places only: its setup, what moves its objective marker, and
 * its Resolution card. Those are what a `FateAct` holds. Everything else a fate does, it does
 * through its cards, which act through `laws.ts` and `module.ts` wherever the card is.
 *
 * Whether a fate is built for an act is whether it has an entry here, and whether the game's rules
 * are as new as the entry (`BUILT_FROM`). Each fate's file exports its entries, and this file lists
 * them. The eight "A" fates are built for Act I, and for Act II too, for a player who completes
 * their objective and keeps theirs (docs/29). The eight "B" fates are built for Act II. Of Act III,
 * docs/30, the eight "C" fates are, and of the others, kept for it as the "A" fates are for Act II,
 * the Hegemon, the Partisan, the Planet Breaker, the Blight Speaker, the Admiral, the Advocate, the
 * Believer, the Warden, the Founder, the Caretaker, the Magnate, the Pacifist, the Peacekeeper, the
 * Steward and the Pathfinder. Any other fate dealt for it is inert (`fateActOf`).
 */

import { RULES_VERSION } from '@arcs/engine'
import type { Action, AmbitionWin, FactionId, GameState, RuleResult } from '@arcs/engine'

import { ADMIRAL_ACT_ONE, ADMIRAL_RESOLVED_FROM } from './admiral.js'
import { ADVOCATE_ACT_ONE } from './advocate.js'
import { ADVOCATE_ACT_TWO } from './advocates-demand.js'
import { BELIEVER_ACT_ONE } from './believer.js'
import { BLIGHT_SPEAKER_ACT_THREE } from './blight-hunger.js'
import { BLIGHT_SPEAKER_ACT_TWO } from './blight-speaker.js'
import { CARETAKER_ACT_ONE } from './caretaker.js'
import { ADMIRAL_ACT_TWO } from './command-chaos.js'
import { FOUNDER_ACT_TWO } from './commonwealth.js'
import { BELIEVER_ACT_TWO } from './doctrine.js'
import { CONSPIRATOR_ACT_THREE } from './conspirator.js'
import { CARETAKER_ACT_THREE } from './consume-lore.js'
import { MAGNATE_ACT_THREE } from './economy.js'
import type { Effect } from './effects.js'
import { WARDEN_ACT_THREE } from './feudal-courts.js'
import { FOUNDER_ACT_ONE } from './founder.js'
import { FOUNDER_ACT_THREE } from './freedom-for-all.js'
import { GATE_WRAITH_ACT_THREE } from './gate-wraith.js'
import { GUARDIAN_ACT_THREE } from './guardian.js'
import { STEWARD_ACT_THREE } from './imperial-sponsor.js'
import { JUDGE_ACT_THREE } from './judge.js'
import type { GrandAmbition } from './grand-tests.js'
import { BELIEVER_ACT_THREE } from './guide-the-flock.js'
import { ADVOCATE_ACT_THREE } from './guild-supremacy.js'
import { HEGEMON_ACT_THREE } from './happy-hosts.js'
import { HEGEMON_ACT_TWO } from './hegemon.js'
import { CARETAKER_ACT_TWO } from './librarians.js'
import { MAGNATE_ACT_ONE } from './magnate.js'
import { MAGNATE_ACT_TWO } from './monopolies.js'
import { ADMIRAL_ACT_THREE } from './monopoly-on-force.js'
import { NATURALIST_ACT_THREE } from './naturalist.js'
import { PACIFIST_ACT_THREE } from './nonviolence.js'
import { OVERLORD_ACT_THREE } from './overlord.js'
import { PACIFIST_ACT_TWO } from './pacifist.js'
import { PARTISAN_ACT_ONE } from './partisan.js'
import { PATHFINDER_ACT_TWO } from './pathfinder.js'
import { PEACEKEEPER_ACT_THREE } from './peaceful-reach.js'
import { PEACEKEEPER_ACT_TWO } from './peacekeeper.js'
import { PARTISAN_ACT_TWO } from './peoples-hero.js'
import { PATHFINDER_ACT_THREE } from './pilgrims.js'
import { PIRATE_ACT_TWO } from './pirate.js'
import { PLANET_BREAKER_ACT_TWO } from './planet-breaker.js'
import { PLANET_BREAKER_ACT_THREE } from './planet-eater.js'
import { STEWARD_ACT_TWO } from './quorum.js'
import { REDEEMER_ACT_THREE } from './redeemer.js'
import { PARTISAN_ACT_THREE } from './sower.js'
import { campaignState } from './state.js'
import type { Act, FateId } from './state.js'
import { STEWARD_ACT_ONE, STEWARD_RESOLVED_FROM } from './steward.js'
import { SURVIVALIST_ACT_THREE } from './survivalist.js'
import { WARDEN_ACT_TWO } from './warden.js'

/**
 * A move of the objective marker: by how many spaces, and what for, as the log says it. At a
 * scoring it may be below 0, which moves the marker away from 0 (the Conspirator).
 */
export interface Advance {
  readonly by: number
  readonly why: string
}

/**
 * One fate in one act: its objective card's two sides, and in Acts I and II its Resolution card.
 */
export interface FateAct {
  /**
   * The setup side of the objective card, the objective marker's start included. It may stop to
   * ask, and goes on to `then`.
   */
  readonly setUp: (state: GameState, faction: FactionId, then: Action) => RuleResult
  /** What a first place is worth to the objective, or undefined for nothing. */
  readonly onWin?: (state: GameState, faction: FactionId, win: AmbitionWin) => Advance | undefined
  /**
   * What the table is worth to the objective as a chapter ends, before its ambitions are scored and
   * the Trophies and Captives of a scored one go back.
   */
  readonly beforeScoring?: (state: GameState, faction: FactionId) => Advance | undefined
  /** What the map as it stands is worth to the objective at the end of a chapter. */
  readonly onChapterEnd?: (state: GameState, faction: FactionId) => Advance | undefined
  /**
   * What a chapter's end is worth to a final objective, a "C" fate's in Act III: read on the table
   * as the scoring began, with the wins and the places it came out with (docs/30 section 4.5).
   */
  readonly atScoring?: (
    table: GameState,
    faction: FactionId,
    scored: Pick<GameState, 'ambitionWins' | 'ambitionPlaces'>,
  ) => Advance | undefined
  /**
   * What the fate does in Act III once the chapter is scored and the final objectives have
   * advanced, before they are tested (docs/30 section 4.5). It may stop to ask, and goes on to
   * `then`.
   */
  readonly afterScoring?: (state: GameState, faction: FactionId, then: Action) => RuleResult
  /**
   * The two grand ambitions of an "A" or a "B" fate in Act III, where it has no objective marker
   * (docs/30 section 4.6). Scored for Power at every chapter's end (`grand-ambitions.ts`).
   */
  readonly grandAmbitions?: readonly [GrandAmbition, GrandAmbition]
  /**
   * The Resolution card for a completed or a failed objective, as the table stands when the act
   * ends. Act III has none (p9).
   */
  readonly resolve?: (state: GameState, faction: FactionId, completed: boolean) => readonly Effect[]
  /**
   * What a Resolution card asks of its player, once its steps are applied. Not called where the
   * card is not applied. It goes on to `then`.
   */
  readonly afterResolve?: (state: GameState, faction: FactionId, completed: boolean, then: Action) => RuleResult
}

export const FATE_ACTS: Readonly<Record<FateId, Readonly<Partial<Record<Act, FateAct>>>>> = {
  steward: { 1: STEWARD_ACT_ONE, 2: STEWARD_ACT_TWO, 3: STEWARD_ACT_THREE },
  founder: { 1: FOUNDER_ACT_ONE, 2: FOUNDER_ACT_TWO, 3: FOUNDER_ACT_THREE },
  magnate: { 1: MAGNATE_ACT_ONE, 2: MAGNATE_ACT_TWO, 3: MAGNATE_ACT_THREE },
  advocate: { 1: ADVOCATE_ACT_ONE, 2: ADVOCATE_ACT_TWO, 3: ADVOCATE_ACT_THREE },
  caretaker: { 1: CARETAKER_ACT_ONE, 2: CARETAKER_ACT_TWO, 3: CARETAKER_ACT_THREE },
  partisan: { 1: PARTISAN_ACT_ONE, 2: PARTISAN_ACT_TWO, 3: PARTISAN_ACT_THREE },
  admiral: { 1: ADMIRAL_ACT_ONE, 2: ADMIRAL_ACT_TWO, 3: ADMIRAL_ACT_THREE },
  believer: { 1: BELIEVER_ACT_ONE, 2: BELIEVER_ACT_TWO, 3: BELIEVER_ACT_THREE },
  pathfinder: { 2: PATHFINDER_ACT_TWO, 3: PATHFINDER_ACT_THREE },
  hegemon: { 2: HEGEMON_ACT_TWO, 3: HEGEMON_ACT_THREE },
  'planet-breaker': { 2: PLANET_BREAKER_ACT_TWO, 3: PLANET_BREAKER_ACT_THREE },
  pirate: { 2: PIRATE_ACT_TWO },
  'blight-speaker': { 2: BLIGHT_SPEAKER_ACT_TWO, 3: BLIGHT_SPEAKER_ACT_THREE },
  pacifist: { 2: PACIFIST_ACT_TWO, 3: PACIFIST_ACT_THREE },
  peacekeeper: { 2: PEACEKEEPER_ACT_TWO, 3: PEACEKEEPER_ACT_THREE },
  warden: { 2: WARDEN_ACT_TWO, 3: WARDEN_ACT_THREE },
  overlord: { 3: OVERLORD_ACT_THREE },
  survivalist: { 3: SURVIVALIST_ACT_THREE },
  redeemer: { 3: REDEEMER_ACT_THREE },
  guardian: { 3: GUARDIAN_ACT_THREE },
  naturalist: { 3: NATURALIST_ACT_THREE },
  'gate-wraith': { 3: GATE_WRAITH_ACT_THREE },
  conspirator: { 3: CONSPIRATOR_ACT_THREE },
  judge: { 3: JUDGE_ACT_THREE },
}

/**
 * The rules version each fate was built in, for an act, where it is later than the first
 * (`RULES_VERSION`). A game keeps the rules it began under, so a fate built since is not built in
 * it: the Act II deal draws from the fates built, and a fate added to it changed the deal of every
 * game already past it. A fate built from now on takes the next version, here.
 */
const BUILT_FROM: Readonly<Partial<Record<FateId, Readonly<Partial<Record<Act, number>>>>>> = {
  pirate: { 2: 2 },
  pathfinder: { 2: 3, 3: 59 },
  hegemon: { 2: 4, 3: 45 },
  'planet-breaker': { 2: 5, 3: 47 },
  'blight-speaker': { 3: 48 },
  peacekeeper: { 2: 18, 3: 57 },
  pacifist: { 2: 19, 3: 56 },
  warden: { 2: 20, 3: 52 },
  admiral: { 2: 22, 3: 49 },
  steward: { 2: 24, 3: 58 },
  partisan: { 2: 25, 3: 46 },
  advocate: { 2: 26, 3: 50 },
  caretaker: { 2: 27, 3: 54 },
  believer: { 2: 28, 3: 51 },
  magnate: { 2: 29, 3: 55 },
  founder: { 2: 30, 3: 53 },
  overlord: { 3: 35 },
  redeemer: { 3: 36 },
  guardian: { 3: 37 },
  naturalist: { 3: 38 },
  survivalist: { 3: 39 },
  judge: { 3: 40 },
  'gate-wraith': { 3: 41 },
  conspirator: { 3: 44 },
}

/**
 * Whether a fate can be played in an act, under a game's rules (`GameState.rulesVersion`);
 * without them, the newest. A name that is no fate is built for nothing.
 */
export function isBuilt(fate: FateId, act: Act, rulesVersion: number = RULES_VERSION): boolean {
  return FATE_ACTS[fate]?.[act] !== undefined && (BUILT_FROM[fate]?.[act] ?? 1) <= rulesVersion
}

/**
 * The rules version each fate's Resolution card for an act is applied from (docs/27 section 2.1).
 * Every game that passed an Intermission before a fate's carried cards were built recorded that
 * fate's Resolution as not applied, and answered the next act's questions on that table: applied
 * on replay, it would change the Court and the journal would stop replaying. So a Resolution is
 * applied from the version that built its cards, here, and a game begun before plays it as it
 * did. The Act II Resolutions name Act III's cards, so the gate is per act.
 */
const RESOLVED_FROM: Readonly<Partial<Record<FateId, Readonly<Partial<Record<Act, number>>>>>> = {
  partisan: { 1: 8, 2: 46 },
  magnate: { 1: 9, 2: 55 },
  founder: { 1: 10, 2: 53 },
  caretaker: { 1: 11, 2: 54 },
  believer: { 1: 12, 2: 51 },
  advocate: { 1: 13, 2: 50 },
  steward: { 1: STEWARD_RESOLVED_FROM, 2: 58 },
  admiral: { 1: ADMIRAL_RESOLVED_FROM, 2: 49 },
  hegemon: { 2: 45 },
  'planet-breaker': { 2: 47 },
  'blight-speaker': { 2: 48 },
  warden: { 2: 52 },
  pacifist: { 2: 56 },
  peacekeeper: { 2: 57 },
  pathfinder: { 2: 59 },
}

/**
 * Whether a fate's Resolution card for an act is applied, under a game's rules
 * (`GameState.rulesVersion`); without them, the newest.
 */
export function resolutionApplies(fate: FateId, act: Act, rulesVersion: number = RULES_VERSION): boolean {
  const from = RESOLVED_FROM[fate]?.[act]
  return from !== undefined && from <= rulesVersion
}

/** A fate's record for an act it is built for. */
export function fateAct(fate: FateId, act: Act): FateAct {
  const entry = FATE_ACTS[fate]?.[act]
  if (entry === undefined) throw new Error(`the fate ${fate} is not built for Act ${act}`)
  return entry
}

/**
 * A player's fate's record for the act being played, or undefined if their fate is not built for
 * it. That fate is inert: no setup, no objective marker and no Resolution (docs/24 section 7.1).
 * Only the development option deals one (`CampaignState.dealUnbuiltFates`).
 */
export function fateActOf(state: GameState, faction: FactionId): FateAct | undefined {
  const fate = campaignState(state).fates[faction]
  if (fate === undefined) throw new Error(`${faction} has no fate`)
  const act = actOf(state)
  return isBuilt(fate, act, state.rulesVersion) ? FATE_ACTS[fate]?.[act] : undefined
}

/**
 * Whether securing Guild Overseers searches the Court deck and discard pile (`liaisons.ts`): the
 * card's rule from Act II on, as only the Advocate's Act I setup leaves it out (docs/23 section
 * 21), in a game whose Advocate's Resolution moves its cards. An older game took the card with no
 * search.
 */
export function overseersSearch(state: Pick<GameState, 'act' | 'rulesVersion'>): boolean {
  return actOf(state) !== 1 && resolutionApplies('advocate', 1, state.rulesVersion)
}

/** The act a campaign game is in. */
export function actOf(state: Pick<GameState, 'act'>): Act {
  const { act } = state
  if (act !== 1 && act !== 2 && act !== 3) throw new Error(`a campaign has no act ${act}`)
  return act
}
