/**
 * Bring a game begun under older rules up to the newest, under the toolbar's Update rules button
 * (docs/11 section 7). For any seat, on anyone's turn, as it changes the game for the whole table.
 */

import { canUpdateRules, hasOlderRules } from '@arcs/engine'
import type { GameState, RuleResult } from '@arcs/engine'

import type { SeatView } from '../multiplayer/seat.js'

/** Whether to offer it here: in a game on older rules, to a player and not to a watcher. */
export const offersUpdate = (state: GameState, view: SeatView): boolean =>
  view.kind !== 'spectator' && hasOlderRules(state)

interface Props {
  result: RuleResult
  onUpdate: () => void
  onClose: () => void
}

export function UpdateRules({ result, onUpdate, onClose }: Props): JSX.Element {
  const ready = canUpdateRules(result)
  return (
    <div
      className="names-form update-rules"
      role="dialog"
      aria-label="Update rules"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <p>
        This game began on older rules. Updating brings in every rule, card and fix added since, for everyone at the
        table. What has been played stays as it was.
      </p>
      {ready ? null : <p className="update-wait">You can update once this turn is over.</p>}
      <div className="update-choices">
        <button
          type="button"
          className="ghost"
          disabled={!ready}
          autoFocus={ready}
          onClick={() => {
            onUpdate()
            onClose()
          }}
        >
          Update
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          Not now
        </button>
      </div>
    </div>
  )
}
