/**
 * The turn badge while several players choose at once, such as their fates: a token for each who has
 * yet to, as the turn order has them. Their names side by side would push the toolbar onto a second
 * line at 1440px, so those are in the tip, and on narrow screens beside the seat (`SeatBadge`).
 */

import type { FactionId } from '@arcs/engine'

import { playerName } from '../names.js'
import { colorOf, textOn } from '../theme.js'

export function Choosing({ players }: { players: readonly FactionId[] }): JSX.Element {
  const names = players.map(playerName).join(', ')
  return (
    <span className="turn-badge choosing" role="img" aria-label={`Choosing: ${names}`} title={`Still to choose: ${names}`}>
      <span className="turn-badge-label">Choosing</span>
      {players.map((who) => (
        <span key={who} className="po-place" style={{ background: colorOf(who), color: textOn(who) }}>
          {[...playerName(who)][0]?.toUpperCase()}
        </span>
      ))}
    </span>
  )
}
