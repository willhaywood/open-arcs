/**
 * Campaign: a banner over the map each time an objective marker moves.
 *
 * A fate's marker stands on the Power track in front of everyone, and it moves on other players'
 * turns, often a bot's, where the only record was a log line. The banner shows who, by how much,
 * what for and how far is left, read off the log so it says exactly what the rules said.
 */

import type { GameState } from '@arcs/engine'
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

import { fateSheet, objectiveMoves, objectiveProgress } from '../fates.js'
import type { ObjectiveMove } from '../fates.js'
import { named, playerName } from '../names.js'
import { colorOf, numberText } from '../theme.js'

/** How long a banner stays up. */
const SHOWN_MS = 5000

interface Shown extends ObjectiveMove {
  readonly key: number
}

/**
 * A banner over the map for each objective marker that moves.
 *
 * Read off the log, as only the lines added since the last render: an undo, a load or a game
 * that is not a continuation of the one before shows nothing, and neither does the first render,
 * so loading a save does not replay its history.
 */
export function FateCallout({ state }: { state: GameState }): JSX.Element | null {
  const seen = useRef<{ length: number; last: string | undefined }>({
    length: state.log.length,
    last: state.log[state.log.length - 1],
  })
  const next = useRef(0)
  const [shown, setShown] = useState<readonly Shown[]>([])
  /*
   * Each banner's timer outlives the render that set it: a bot's next move changes the log well
   * inside five seconds, and an effect's cleanup would cancel the timer of every banner still up.
   */
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const live = timers.current
    return () => live.forEach(clearTimeout)
  }, [])

  useEffect(() => {
    const log = state.log
    const before = seen.current
    seen.current = { length: log.length, last: log[log.length - 1] }
    const continues = log.length > before.length && log[before.length - 1] === before.last
    if (!continues) return
    const moves = objectiveMoves(log.slice(before.length))
    if (moves.length === 0) return
    const added = moves.map((m) => ({ ...m, key: next.current++ }))
    setShown((now) => [...now, ...added])
    const keys = new Set(added.map((a) => a.key))
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setShown((now) => now.filter((s) => !keys.has(s.key)))
    }, SHOWN_MS)
    timers.current.add(timer)
  }, [state.log])

  if (shown.length === 0) return null
  return (
    <div className="fate-callouts" aria-live="polite">
      {shown.map((s) => {
        const sheet = fateSheet(state, s.faction)
        return (
          <div
            key={s.key}
            className={`fate-callout${s.left === 0 ? ' done' : ''}`}
            style={{ '--fate-color': colorOf(s.faction) } as CSSProperties}
          >
            <span className="fate-callout-part">
              <span className="fate-callout-who">
                {playerName(s.faction)}
                {sheet !== undefined ? ` · ${sheet.name}` : ''}
              </span>
              <span className="fate-callout-by">{s.by < 0 ? numberText(s.by) : `+${s.by}`}</span>
            </span>
            <span className="fate-callout-part">
              <span className="fate-callout-why">{named(s.why)}</span>
              {/* Progress made, as the board's band counts it. */}
              <span className="fate-callout-left">
                {sheet?.start !== undefined
                  ? `${numberText(sheet.start - s.left)}/${sheet.start}`
                  : objectiveProgress(s.left)}
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}
