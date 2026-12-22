/**
 * The Commonwealth Ambition marker, which a kept Founder may put on an ambition they declare (docs/29
 * section 9): a scalloped disc like an Ideal's, gold, with a teal seal of three figures in a ring.
 */

import { Disc } from './Ideal.js'

/** The three figures of the seal, each a head over shoulders. */
const FIGURES = [
  { x: 50, y: 37 },
  { x: 36, y: 60 },
  { x: 64, y: 60 },
]

export function CommonwealthMark(): JSX.Element {
  return (
    <svg className="ideal" viewBox="0 0 100 100" role="img" aria-label="Commonwealth Ambition">
      <Disc fill="#f0ad2e" lobe={16.5} middle={41} />
      <Disc fill="#c98a1f" lobe={12} middle={36.5} />
      <circle cx="50" cy="51" r="30" fill="#5d8f95" stroke="#12262b" strokeWidth="3.5" />
      <circle cx="50" cy="51" r="19" fill="none" stroke="#12262b" strokeWidth="2.5" strokeDasharray="12 28" strokeDashoffset="-14" />
      {FIGURES.map(({ x, y }) => (
        <g key={`${x}-${y}`} fill="#eef6f5">
          <circle cx={x} cy={y - 5} r="5" />
          <path d={`M ${x - 8} ${y + 8} q 0 -8 8 -8 q 8 0 8 8 z`} />
        </g>
      ))}
    </svg>
  )
}
