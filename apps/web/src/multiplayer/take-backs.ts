/**
 * What each take-back in a joined game was, rebuilt from the server's record (docs/17 section 7a).
 *
 * The server keeps only the removed entries and where they stood, because it never runs the
 * engine. Everything a player is shown about a take-back is worked out here, on every client,
 * from the record and the journal: the words of the option it was chosen from, the log lines it
 * wrote, where in the log it goes, and whether it should have been allowed. Replay is
 * deterministic, so every seat writes the same words, and one who joins later sees what the
 * others saw.
 *
 * ## Rebuilding the journal as it was
 *
 * Take-back `k` removed the last entry of the journal as it stood then. Every earlier position
 * still holds what it held then, unless a later take-back removed it and a new action took its
 * place. So position `p` before take-back `k` held the entry of the first later take-back at
 * `p`, or else what the journal holds at `p` now. Played forward, that is one replay of the whole
 * history: each stretch of actions, then a step back, then the next.
 */

import { applyExternal, asksOf, decodeAction, encodeAction, startGame, takeBackLock } from '@arcs/engine'
import type { Continue, FactionId, NewGameOptions, RuleRegistry, RuleResult } from '@arcs/engine'

import { isPrivateAsk } from '../surfaces.js'
import type { TakeBack } from './client.js'

export interface TakenBack {
  /** Who took it back. The server lets a seat take back only its own action, so its actor. */
  readonly faction: string | undefined
  /** What was taken back, as the option it was chosen from was worded, if it was no secret. */
  readonly label: string
  /** The log lines it wrote, which the game no longer has. */
  readonly lines: readonly string[]
  /**
   * Why it should not have been allowed, as `takeBackLock` words it; `undefined` when it was
   * fair. An honest client never sends a locked one, so this is the table catching one that did.
   */
  readonly lock: string | undefined
  /** How many lines of the game's log now come before it, which is where it is shown. */
  readonly logAt: number
}

export function takeBackHistory(
  options: NewGameOptions,
  journal: readonly string[],
  record: readonly TakeBack[],
  registry: RuleRegistry,
): TakenBack[] {
  if (record.length === 0) return []

  /*
   * The lowest position any take-back from `k` on reaches. Below it, nothing changes after `k`,
   * so a state there is the same in the journal as it was and as it is: that is where the line
   * goes, and states below it are not needed again.
   */
  const floor: number[] = []
  let low = Number.POSITIVE_INFINITY
  for (let k = record.length - 1; k >= 0; k--) {
    low = Math.min(low, record[k]!.at)
    floor[k] = low
  }
  const entryAt = (k: number, p: number): string | undefined => {
    for (let j = k + 1; j < record.length; j++) if (record[j]!.at === p) return record[j]!.entry
    return journal[p]
  }

  // `states[i]` is the game after `i` entries; `length` is how many are applied.
  const states: (RuleResult | undefined)[] = [startGame(options, registry)]
  let length = 0
  const out: TakenBack[] = []
  try {
    for (let k = 0; k < record.length; k++) {
      const { at, entry } = record[k]!
      // A record that does not fit the journal is a bug elsewhere; show what was understood.
      if (at < 0 || length > at + 1) break
      for (let p = length; p <= at; p++) {
        const next = p === at ? entry : entryAt(k, p)
        if (next === undefined) return out
        states[p + 1] = applyExternal(states[p]!, decodeAction(next), registry)
        length = p + 1
      }
      const before = states[at]!
      const after = states[at + 1]!
      const actor = decodeAction(entry)['faction']
      const faction = typeof actor === 'string' ? actor : undefined
      out.push({
        faction,
        label: labelOf(before.continue, entry),
        lines: after.state.log.slice(before.state.log.length),
        lock: faction === undefined ? undefined : takeBackLock(before.state, after.state, faction as FactionId),
        logAt: states[floor[k]!]!.state.log.length,
      })
      // Step back, and let go of what no later take-back reaches.
      states.length = at + 1
      length = at
      const keep = Math.min(floor[k + 1] ?? length, length)
      for (let i = 0; i < keep; i++) states[i] = undefined
    }
  } catch {
    // An entry that no longer replays: the lines before it are still right.
  }
  return out
}

/**
 * The words of the option `entry` was chosen from, or its type when it was not one offered. A choice
 * only its maker may know stays one, such as a fate while others still choose theirs.
 */
function labelOf(cont: Continue, entry: string): string {
  if (isPrivateAsk([decodeAction(entry)])) return 'a secret choice'
  for (const ask of asksOf(cont)) {
    for (const option of ask.actions) {
      if (typeof option['label'] === 'string' && encodeAction(option) === entry) return option['label']
    }
  }
  const type = decodeAction(entry).type
  return type.slice(type.lastIndexOf('/') + 1).replace(/-/g, ' ')
}
