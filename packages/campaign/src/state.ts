/**
 * What the campaign keeps in the game state, under its own module id.
 *
 * The engine carries `ext` for exactly this and never reads it, so nothing here is visible to a
 * base rule except through a hook (`laws.ts`).
 */

import type { FactionId, GameState } from '@arcs/engine'

export const CAMPAIGN_MODULE = 'campaign'

/** The planet symbols on the event die. Gates carry none. */
export const PLANET_SYMBOLS = ['Arrow', 'Crescent', 'Hex'] as const
export type PlanetSymbol = (typeof PLANET_SYMBOLS)[number]

/**
 * The fates that are built (`fates.ts`). A fate is the role a player takes for an act: a setup
 * of its own, cards of its own and an objective.
 */
export const FATES = ['steward'] as const
export type FateId = (typeof FATES)[number]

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

export interface CampaignState {
  /**
   * The players inside the Empire. Everyone else at the table is an outlaw.
   *
   * Every player starts as a regent. A regent leaves by a summit, by an edict's expulsion or by
   * the choice between acts — none of which exists yet, so until those slices land this list is
   * the whole table for the whole game.
   */
  readonly regents: readonly FactionId[]
  /** The regent who speaks for the Empire. Set when setup ends. */
  readonly firstRegent: FactionId | undefined
  /**
   * The two clusters the Empire was set up in. The ships move on; the clusters are remembered,
   * because the two-player setup lays its ambition tokens out by them.
   */
  readonly imperialClusters: readonly number[]
  /**
   * True only while the base rules are moving a fleet that Imperial ships are going with
   * (`movement.ts`). Never true in a state a player is asked about.
   */
  readonly escorting: boolean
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
   * A setup option: the fate each player plays. A player with none plays without an objective.
   * It arrives in the game's options and is never changed.
   */
  readonly fates: Readonly<Partial<Record<FactionId, FateId>>>
  /**
   * Each fate player's objective marker: the space of the Power track it stands on. It starts
   * where the objective card says and moves down; at 0 the objective is complete (p8).
   */
  readonly objectives: Readonly<Partial<Record<FactionId, number>>>
}

const NOT_STARTED: CampaignState = {
  regents: [],
  firstRegent: undefined,
  imperialClusters: [],
  escorting: false,
  lastEvent: undefined,
  policy: 'peace',
  council: 'decided',
  councilSecuredBy: undefined,
  expansionLore: false,
  fates: {},
  objectives: {},
}

/**
 * The campaign's state, or an empty one for a game that is not (yet) a campaign.
 *
 * Before setup runs, what is in `ext` is only the options the game was started with, so every
 * field not given there reads as its starting value.
 */
export function campaignState(state: Pick<GameState, 'ext'>): CampaignState {
  const held = state.ext[CAMPAIGN_MODULE] as Partial<CampaignState> | undefined
  return held === undefined ? NOT_STARTED : { ...NOT_STARTED, ...held }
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
