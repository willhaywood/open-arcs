/**
 * Joined games: a banner over the map when another seat takes an action back (docs/17 7a).
 *
 * A take-back changes the board under everyone else, and can take away the question a seat was
 * looking at. The banner says who took back what, in the words of the option they chose, and
 * says so plainly when the action should not have been allowed. The log keeps a line for each.
 */

import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

import { named, playerName } from '../names.js'
import type { TakeBackNotice } from '../store.js'
import { colorOf } from '../theme.js'

/** How long a banner stays up. Longer than a fate's: it explains a board that just changed. */
const SHOWN_MS = 8000

export function TakeBackCallout({ notices }: { notices: readonly TakeBackNotice[] }): JSX.Element | null {
  // Notices the store already held when this mounted are not news.
  const seen = useRef(notices[notices.length - 1]?.key ?? -1)
  const [shown, setShown] = useState<readonly TakeBackNotice[]>([])
  // Each banner's timer outlives the render that set it, as in `FateCallout`.
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const live = timers.current
    return () => live.forEach(clearTimeout)
  }, [])

  useEffect(() => {
    const added = notices.filter((n) => n.key > seen.current)
    if (added.length === 0) return
    seen.current = added[added.length - 1]!.key
    setShown((now) => [...now, ...added])
    const keys = new Set(added.map((a) => a.key))
    const timer = setTimeout(() => {
      timers.current.delete(timer)
      setShown((now) => now.filter((s) => !keys.has(s.key)))
    }, SHOWN_MS)
    timers.current.add(timer)
  }, [notices])

  if (shown.length === 0) return null
  return (
    <div className="takeback-callouts" aria-live="polite">
      {shown.map(({ key, taken }) => (
        <div
          key={key}
          className={`takeback-callout${taken.lock !== undefined ? ' flagged' : ''}`}
          style={{ '--seat-color': colorOf(taken.faction ?? '') } as CSSProperties}
        >
          <span className="takeback-callout-who">{playerName(taken.faction ?? 'A player')}</span>
          <span className="takeback-callout-what">took back: {named(taken.label)}</span>
          {taken.lock !== undefined ? <span className="takeback-callout-flag">after {named(taken.lock)}</span> : null}
        </div>
      ))}
    </div>
  )
}
