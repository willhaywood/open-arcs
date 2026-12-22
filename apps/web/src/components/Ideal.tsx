/**
 * An Ideal marker, on the side that is up (docs/29 section 7): a scalloped disc with a gold edge and
 * the letter of the side, in the color of the Doctrine card it matches. The printed marker has the
 * word Ideal under the letter, which is too small to read on the ambition track.
 *
 * Drawn here and not cropped, as the cards picture its Wisdom side alone. The scallops are eight
 * circles round a middle, the edge the same a little larger underneath.
 */

import type { FaithfulSide } from '@arcs/engine'

/** The Doctrine cards' own red and blue. */
export const FAITH_COLOR: Readonly<Record<FaithfulSide, string>> = { Zeal: '#b8252b', Wisdom: '#3a4596' }

const LOBES = Array.from({ length: 8 }, (_, i) => {
  const turn = (i * Math.PI) / 4
  return { cx: 50 + 33 * Math.cos(turn), cy: 50 + 33 * Math.sin(turn) }
})

export const Disc = ({ fill, lobe, middle }: { fill: string; lobe: number; middle: number }): JSX.Element => (
  <g fill={fill}>
    <circle cx="50" cy="50" r={middle} />
    {LOBES.map((at, i) => (
      <circle key={i} cx={at.cx} cy={at.cy} r={lobe} />
    ))}
  </g>
)

export function Ideal({ side }: { side: FaithfulSide }): JSX.Element {
  return (
    <svg className="ideal" viewBox="0 0 100 100" role="img" aria-label={`Ideal of ${side}`}>
      <Disc fill="#d9a441" lobe={16.5} middle={41} />
      <Disc fill={FAITH_COLOR[side]} lobe={12} middle={36.5} />
      <text x="50" y="69">{side[0]}</text>
    </svg>
  )
}
