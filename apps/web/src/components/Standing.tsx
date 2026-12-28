/**
 * An ambition's standing beside its box on the ambition track: a flag with every count toward it in
 * its player's color, the most nearest the box, and the detail a mouse gets by resting on it
 * (docs/10 section 2c). What it says is `standings.ts`'s.
 *
 * A finger gets the same words as a tip (`TapTip`), from the flag's `data-tip`.
 */

import type { MouseEvent } from 'react'

import { chipColors, standingText } from '../standings.js'
import type { AmbitionStanding, StandingRow } from '../standings.js'

function Chip({ row }: { row: StandingRow }): JSX.Element {
  return (
    <span className={`amb-count ${row.rank}`} style={chipColors(row.who)}>
      {row.value}
    </span>
  )
}

export function StandingFlag({
  standing,
  top,
  onEnter,
  onLeave,
}: {
  standing: AmbitionStanding
  /** The middle of the ambition's box, down the panel. */
  top: string
  onEnter: (e: MouseEvent<HTMLElement>) => void
  onLeave: () => void
}): JSX.Element {
  return (
    <span className="amb-standing" style={{ top }} data-tip={standingText(standing)} onMouseEnter={onEnter} onMouseLeave={onLeave}>
      {standing.rows.map((row) => (
        <Chip key={row.who} row={row} />
      ))}
    </span>
  )
}

/** The detail, to the left of the flag it is about: `x` is its right edge, `y` its middle. */
export function StandingCard({ standing, x, y }: { standing: AmbitionStanding; x: number; y: number }): JSX.Element {
  return (
    <div className="amb-card" style={{ left: x, top: y }}>
      <div className="amb-card-head">
        {standing.ambition}
        <span>{standing.declared ? 'if scored now' : 'not declared'}</span>
      </div>
      {standing.rows.map((row) => (
        <div key={row.who} className="amb-card-row">
          <Chip row={row} />
          <span>
            <b>{row.name}</b> {row.says}
          </span>
          <span className="amb-card-pays">{row.pays}</span>
        </div>
      ))}
      {standing.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </div>
  )
}
