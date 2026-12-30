/**
 * A replay of moves already made, for a player who was away for them (docs/10 section 2ba).
 *
 * The journal has every action of the game, so any of its positions can be made again. A replay is
 * some of them in order, a `Beat` at a time, each with the mark it would have had as it was made
 * (`move-events.ts`) and the log's lines for it.
 */

import { applyExternal, decodeAction, startGame } from '@arcs/engine'
import type { Action, FactionId, GameState, NewGameOptions, RuleRegistry, RuleResult } from '@arcs/engine'

import { isShown, isTold, moveOf, takenBy } from './move-events.js'
import type { Move } from './move-events.js'

/** One move of a replay, and what followed from it. */
export interface Beat extends Move {
  /** The position it was made in. */
  readonly before: GameState
  /** The position it led to. */
  readonly result: RuleResult
}

/**
 * `beats` with the action that took the game from `prev` to `next`.
 *
 * What the board shows nothing for joins the beat before it if the same player made both in one
 * round: a resource spent goes with the card just played. A step the log says nothing of, and a
 * choice only its player may know, is no part of any beat.
 */
export function withMove(beats: readonly Beat[], prev: RuleResult, action: Action, next: RuleResult): readonly Beat[] {
  const faction = takenBy(prev, action)
  if (faction === undefined) return beats
  const move = moveOf(faction, action, prev, next)
  if (!isTold(move)) return beats
  const last = beats.at(-1)
  const joins = last !== undefined && last.faction === faction && sameRound(last.before, prev.state) && !isShown(move)
  if (!joins) return [...beats, { ...move, before: prev.state, result: next }]
  return [...beats.slice(0, -1), { ...last, lines: [...last.lines, ...move.lines], result: next }]
}

/** `beats` up to the last by somebody other than `seat`, whose own newest moves are no news. */
export function toTheirs(beats: readonly Beat[], seat: FactionId | null): readonly Beat[] {
  let end = beats.length
  while (end > 0 && beats[end - 1]!.faction === seat) end--
  return beats.slice(0, end)
}

/** The beats of the journal after its first `from` entries. */
export function beatsAfter(
  options: NewGameOptions,
  journal: readonly string[],
  from: number,
  registry: RuleRegistry,
): readonly Beat[] {
  let result = startGame(options, registry)
  let beats: readonly Beat[] = []
  journal.forEach((entry, i) => {
    const prev = result
    const action = decodeAction(entry)
    result = applyExternal(prev, action, registry)
    if (i >= from) beats = withMove(beats, prev, action, result)
  })
  return beats
}

/**
 * The beats since the last turn of `seat` ended, or for a spectator since the round began. If
 * nobody else has moved since then, those since the one before.
 */
export function beatsSinceTurn(
  options: NewGameOptions,
  journal: readonly string[],
  seat: FactionId | null,
  registry: RuleRegistry,
): readonly Beat[] {
  let result = startGame(options, registry)
  let beats: readonly Beat[] = []
  /** Those since the turn ended, until somebody else makes one. */
  let fresh: readonly Beat[] | null = null
  for (const entry of journal) {
    const prev = result
    const action = decodeAction(entry)
    result = applyExternal(prev, action, registry)
    if (fresh === null) beats = withMove(beats, prev, action, result)
    else {
      fresh = withMove(fresh, prev, action, result)
      if (fresh.some((b) => b.faction !== seat)) {
        beats = fresh
        fresh = null
      }
    }
    if (ended(prev, result, seat)) fresh = []
  }
  return toTheirs(beats, seat)
}

/** Whether the turn of `seat`, or for a spectator the round, ended between two positions. */
function ended({ state: a }: RuleResult, { state: b }: RuleResult, seat: FactionId | null): boolean {
  if (seat !== null) return a.current === seat && b.current !== seat
  return !sameRound(a, b)
}

const sameRound = (a: GameState, b: GameState): boolean =>
  a.act === b.act && a.chapter === b.chapter && a.round === b.round

/** A player's beats in a row, with where each is in the replay. */
export interface Turn {
  readonly faction: FactionId
  /** The position it began in. */
  readonly before: GameState
  /** Whether it is the first of its round, of those in the replay. */
  readonly opens: boolean
  readonly beats: readonly { readonly at: number; readonly beat: Beat }[]
}

/**
 * A replay by turn. What a player does in another's turn, such as taking a deal, is a turn of its
 * own here: each is under the name of whoever made it.
 */
export function turnsOf(beats: readonly Beat[]): readonly Turn[] {
  const turns: Turn[] = []
  beats.forEach((beat, at) => {
    const last = turns.at(-1)
    const opens = last === undefined || !sameRound(last.before, beat.before)
    if (opens || last.faction !== beat.faction)
      turns.push({ faction: beat.faction, before: beat.before, opens, beats: [{ at, beat }] })
    else turns[turns.length - 1] = { ...last, beats: [...last.beats, { at, beat }] }
  })
  return turns
}

/** How long a beat stays up as a replay plays, in milliseconds: the more to read, the longer. */
export const dwell = ({ lines }: Beat): number => Math.min(1600 + 700 * (lines.length - 1), 5000)
