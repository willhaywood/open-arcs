/**
 * The hidden-information boundary.
 *
 * HRF has a hook for this — `cleanFor(faction)` — but it is `def cleanFor(f) = this`, a
 * no-op, so its rollout bot sees every hand (docs/03 section 1). The fix is not to
 * remember to redact; it is to make the redacted type the only thing a bot can accept, so
 * cheating is a compile error.
 *
 * ## What is hidden, and why each
 *
 * | Hidden | Why |
 * | --- | --- |
 * | `rng` | A bot holding the seed can predict every future die roll and shuffle |
 * | `journal` | Replaying it reconstructs the seed — the same leak by another route |
 * | Rivals' hands | Held in hand, and the largest hidden zone in the base game |
 * | The card behind a rival's Copy | Played face down (rulebook 5.2.2): `roundPlays` keeps the play, not the card |
 * | `unusedLore` | The box's leftovers in shuffled order; the Archivist draws off the top |
 * | The court deck's order | Face down; a bot reading it knows the next card into the court |
 *
 * Everything else in Arcs is on the table and is passed through: the court, resource slots,
 * declared ambitions, drafted leaders and lore, power, who played what this round (a rival's Copy
 * as a Copy, without its card). Redacting those would model a game nobody is playing.
 *
 * The action discard and the action deck are hidden too, by never being passed: `cards` is not a
 * field here, for the reason given under `hand` below. The court deck's order is hidden inside
 * `courtCards` (`courtAsSeen`).
 *
 * ## `hand` is your own, and only your own
 *
 * The one *self*-scoped field. It exists because without it a bot cannot lead a card, which is most
 * of a turn in Arcs. Deliberately a flat list of ids rather than the `cards` Tracker: handing over
 * the Tracker would carry every rival's hand with it, and the type could not stop it.
 */

import { CourtPile } from './court.js'
import { CardLocation } from './ids.js'
import { contentsOf } from './tracker.js'
import type { BoardVariant } from './board.js'
import type { ColorId, FactionId, SystemId } from './ids.js'
import type { Resource } from './resources.js'
import type { DieRoll } from './dice.js'
import type {
  Ambition,
  AmbitionMarker,
  Declaration,
  GameState,
  Lead,
  RoundPlay,
} from './state.js'
import type { Tracker } from './tracker.js'

declare const observed: unique symbol

/**
 * A play of this round as one faction sees it.
 *
 * The same as `RoundPlay` except that `cardId` may be missing: a Copy is played face down (rulebook
 * 5.2.2), so a rival's Copy is seen as a Copy and nothing more. Your own Copy keeps its card, since
 * you laid it. A distinct type rather than a placeholder string, so a reader that needs the card has
 * to say what it does without one; nothing in the bots reads it today.
 */
export type ObservedRoundPlay = Omit<RoundPlay, 'cardId'> & { readonly cardId: string | undefined }

export interface ObservedState {
  readonly [observed]: true
  /** Whose view this is. */
  readonly self: FactionId
  readonly board: BoardVariant
  readonly factions: readonly FactionId[]
  readonly colors: readonly ColorId[]
  readonly act: number
  readonly chapter: number
  readonly round: number
  readonly current: FactionId | undefined
  readonly figures: Tracker
  readonly log: readonly string[]
  readonly isOver: boolean
  readonly winners: readonly FactionId[]

  /**
   * **Your** hand, by card id — never anyone else's.
   *
   * Empty for a faction that has played out, which is an observation rather than a redaction: an
   * empty hand is public in Arcs.
   */
  readonly hand: readonly string[]
  /** How many cards each faction holds. Public — a hand's size is visible, its contents are not. */
  readonly handSizes: Readonly<Partial<Record<FactionId, number>>>

  // --- public zones ---------------------------------------------------------
  readonly resources: Tracker
  /** The court, its deck in no particular order (`courtAsSeen`). */
  readonly courtCards: Tracker
  readonly damaged: readonly string[]
  readonly unslotted: readonly string[]
  readonly planetTypes: Readonly<Partial<Record<SystemId, Resource>>>
  readonly outraged: Readonly<Partial<Record<FactionId, readonly Resource[]>>>
  readonly power: Readonly<Partial<Record<FactionId, number>>>

  // --- the round ------------------------------------------------------------
  readonly initiativeOrder: readonly FactionId[]
  readonly lead: Lead | undefined
  /** This round's plays, in order. A rival's Copy is face down, so its `cardId` is absent. */
  readonly roundPlays: readonly ObservedRoundPlay[]
  readonly seized: FactionId | undefined
  readonly passed: number
  readonly anyBattle: boolean
  readonly lastRoll: { readonly dice: readonly DieRoll[] } | undefined

  // --- ambitions ------------------------------------------------------------
  readonly ambitions: readonly Ambition[]
  readonly ambitionable: readonly AmbitionMarker[]
  readonly declared: readonly Declaration[]

  // --- leaders and lore -----------------------------------------------------
  readonly leaders: Readonly<Partial<Record<FactionId, string>>>
  readonly lores: Readonly<Partial<Record<FactionId, readonly string[]>>>

  // --- this turn ------------------------------------------------------------
  readonly taxedThisTurn: readonly string[]
  readonly workedThisTurn: readonly string[]
  readonly usedThisTurn: readonly string[]
  readonly loreUsedThisTurn: readonly string[]

  /** What a mode adds to the table. Absent in the base game. */
  readonly mode?: ObservedMode
}

/** A mode's part of the game, as one faction may see it (`RuleHooks.seenBy`). */
export interface ObservedMode {
  /** The mode's own state, without what this faction may not know. */
  readonly ext: GameState['ext']
  readonly hooks: GameState['hooks']
  readonly ruleChain: GameState['ruleChain']
  readonly rulesVersion: number
  readonly ambitionWins: GameState['ambitionWins']
  readonly ambitionPlaces: GameState['ambitionPlaces']
}

/**
 * Project full state down to what `faction` may legitimately see.
 *
 * Absent by design: `rng`, `journal`, rivals' hands, the card behind a rival's Copy, `unusedLore`,
 * the court deck's order. Add redactions here as hidden zones are introduced — never widen this to
 * pass the full state through.
 */
export function observe(state: GameState, self: FactionId): ObservedState {
  const handSizes: Partial<Record<FactionId, number>> = {}
  for (const f of state.factions) {
    handSizes[f] = contentsOf(state.cards, CardLocation.hand(f)).length
  }

  return {
    self,
    board: state.board,
    factions: state.factions,
    colors: state.colors,
    act: state.act,
    chapter: state.chapter,
    round: state.round,
    current: state.current,
    figures: state.figures,
    log: state.log,
    isOver: state.isOver,
    winners: state.winners,

    hand: [...contentsOf(state.cards, CardLocation.hand(self))],
    handSizes,

    resources: state.resources,
    courtCards: courtAsSeen(state.courtCards),
    damaged: state.damaged,
    unslotted: state.unslotted,
    planetTypes: state.planetTypes,
    outraged: state.outraged,
    power: state.power,

    initiativeOrder: state.initiativeOrder,
    lead: state.lead,
    roundPlays: state.roundPlays.map((p) =>
      p.kind === 'copy' && p.faction !== self ? { ...p, cardId: undefined } : p,
    ),
    seized: state.seized,
    passed: state.passed,
    anyBattle: state.anyBattle,
    lastRoll: state.lastRoll,

    ambitions: state.ambitions,
    ambitionable: state.ambitionable,
    declared: state.declared,

    leaders: state.leaders,
    lores: state.lores,

    taxedThisTurn: state.taxedThisTurn,
    workedThisTurn: state.workedThisTurn,
    usedThisTurn: state.usedThisTurn,
    loreUsedThisTurn: state.loreUsedThisTurn,

    // Only through the hook: a mode that does not say what may be seen shows a bot nothing.
    ...(state.hooks.seenBy === undefined
      ? {}
      : {
          mode: {
            ext: state.hooks.seenBy(state, self),
            hooks: state.hooks,
            ruleChain: state.ruleChain,
            rulesVersion: state.rulesVersion,
            ambitionWins: state.ambitionWins,
            ambitionPlaces: state.ambitionPlaces,
          },
        }),
  } as unknown as ObservedState
}

/**
 * The court with its deck's order hidden.
 *
 * The court deck lies face down, so which card comes up next is unknown to every seat. What it
 * holds is not: the court cards are all known, and the row, the secured cards and the court
 * discard are face up, so the deck is whatever is left. Sorting keeps that set and drops the order.
 *
 * It also drops one thing the table does know: a card buried goes to the bottom of the deck in
 * plain view. No bot reads the deck, so nothing is lost today; a bot that comes to want the bottom
 * needs the buried cards tracked as state, since the order alone cannot say which part is known.
 */
function courtAsSeen(court: Tracker): Tracker {
  const deck = court.contents.get(CourtPile.deck())
  if (deck === undefined || deck.length < 2) return court
  return { ...court, contents: new Map(court.contents).set(CourtPile.deck(), [...deck].sort()) }
}

/**
 * How this faction got the pips it is spending right now: the kind of card play it made this
 * round.
 *
 * Each faction plays exactly one card per round, so its last entry in `roundPlays` is this
 * turn's play. Several leader traits key off "when you Copy or Pivot" — HRF spells this
 * `f.copy || f.pivot` (game-common.scala:766) — and deriving it from the play log means no new
 * state to keep in sync, and it stays correct through undo and replay for free.
 */
export function playKindThisRound(
  state: GameState,
  faction: FactionId,
): RoundPlay['kind'] | undefined {
  for (let i = state.roundPlays.length - 1; i >= 0; i--) {
    const play = state.roundPlays[i]!
    if (play.faction === faction) return play.kind
  }
  return undefined
}

/** True when this turn's pips came from a Copy or a Pivot, which four leader traits key off. */
export function copiedOrPivoted(state: GameState, faction: FactionId): boolean {
  const kind = playKindThisRound(state, faction)
  return kind === 'copy' || kind === 'pivot'
}
