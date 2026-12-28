/**
 * The Sponsored token, which the First Regent puts on an ambition by the Steward's Imperial Sponsor
 * (docs/30 section 8.1): a scalloped disc like an Ideal's, purple with a gold edge, with a red wax
 * seal of a four-pointed star.
 */

import { Disc } from './Ideal.js'

/** The seal's edge, uneven as pressed wax is. */
const WAX =
  'M 50 21 C 60 18 68 24 72 31 C 80 35 81 44 78 51 C 81 60 76 69 68 72 C 62 80 52 80 46 77 C 37 79 28 74 26 66 C 19 59 20 49 24 43 C 24 33 32 26 40 26 C 43 23 46 21 50 21 z'

export function SponsoredToken(): JSX.Element {
  return (
    <svg className="ideal" viewBox="0 0 100 100" role="img" aria-label="Sponsored token">
      <Disc fill="#e2a83a" lobe={16.5} middle={41} />
      <Disc fill="#6f4580" lobe={12} middle={36.5} />
      <path d={WAX} fill="#c4452a" stroke="#1d1013" strokeWidth="3" />
      <circle cx="50" cy="50" r="20" fill="#d95f38" />
      <path d="M 50 31 Q 53 47 68 50 Q 53 53 50 69 Q 47 53 32 50 Q 47 47 50 31 z" fill="#fff3e4" />
    </svg>
  )
}
