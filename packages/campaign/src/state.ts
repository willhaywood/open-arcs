/**
 * What the campaign keeps in the game state, under its own module id.
 *
 * The engine carries `ext` for exactly this and never reads it, so nothing here is visible to a
 * base rule except through a hook (`laws.ts`).
 */

import type { ColorId, FactionId, GameState, Resource, SystemId } from '@arcs/engine'

export const CAMPAIGN_MODULE = 'campaign'

/** The planet symbols on the event die. Gates carry none. */
export const PLANET_SYMBOLS = ['Arrow', 'Crescent', 'Hex'] as const
export type PlanetSymbol = (typeof PLANET_SYMBOLS)[number]

/**
 * The fates that are built (`fates.ts`). A fate is the role a player takes for an act: a setup
 * of its own, cards of its own and an objective.
 */
export const FATES = ['steward', 'founder'] as const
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
  /** Transfer Asset, a resource from `from`'s slots. */
  | { readonly kind: 'resource'; readonly from: FactionId; readonly to: FactionId; readonly resource: Resource }
  /** Invite to Empire: `from`, the First Regent, makes the outlaw `to` a regent. */
  | { readonly kind: 'invite'; readonly from: FactionId; readonly to: FactionId }

/** A deal in a Summit's Negotiations: what one player puts to one rival. */
export interface Deal {
  /** Who drew it up. */
  readonly by: FactionId
  /** The rival it is put to, who must accept all of it or none. */
  readonly with: FactionId
  /** The Negotiation actions it is made of, in the order they are taken. */
  readonly items: readonly SummitItem[]
  /** True once it is offered: from then it waits on the rival's answer and cannot be changed. */
  readonly offered: boolean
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
  /** The Summit in progress, if one is (`summit.ts`). */
  readonly summit: Summit | undefined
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
  summit: undefined,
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
