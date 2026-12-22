/**
 * The War Profiteer marker, which a kept Magnate's law puts on the Warlord box (docs/29 section 8):
 * a scalloped disc like an Ideal's, black with a gold edge, and the Weapon it says that box counts.
 */

import { asset } from '../assets.js'
import { Disc } from './Ideal.js'

export function WarProfiteer(): JSX.Element {
  return (
    <svg className="ideal" viewBox="0 0 100 100" role="img" aria-label="War Profiteer">
      <Disc fill="#d9a441" lobe={16.5} middle={41} />
      <Disc fill="#14120f" lobe={12} middle={36.5} />
      <image href={asset('game-assets/icon/weapon.webp')} x="22" y="22" width="56" height="56" />
    </svg>
  )
}
