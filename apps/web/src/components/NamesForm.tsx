/**
 * The players' names in a local game: a box each, under the toolbar's Names button.
 *
 * Everyone is at the one screen, so one form sets them all. In a joined game a seat sets its own
 * name from its badge (`SeatBadge.tsx`), and this is not offered.
 */

import { NAME_MAX } from '@arcs/server'
import type { FactionId } from '@arcs/engine'
import { useState } from 'react'

import { repeatedName, shownNames } from '../names.js'
import type { PlayerNames } from '../names.js'
import { colorOf } from '../theme.js'

interface BoxesProps {
  seats: readonly FactionId[]
  /** The names as typed, by seat. A seat left blank goes by its color. */
  typed: PlayerNames
  /** The seat whose name another has, if one does. */
  repeated: FactionId | undefined
  onType: (seat: FactionId, text: string) => void
  autoFocus?: boolean
}

/** A box a seat, edged in its color. The New Game screen draws the same ones. */
export function NameBoxes({ seats, typed, repeated, onType, autoFocus = false }: BoxesProps): JSX.Element {
  return (
    <div className="ng-names">
      {seats.map((f, i) => (
        <input
          key={f}
          className="ng-name"
          style={{ borderColor: colorOf(f), color: colorOf(f) }}
          value={typed[f] ?? ''}
          placeholder={f}
          aria-label={`Name for ${f}`}
          aria-invalid={repeated === f}
          maxLength={NAME_MAX}
          autoComplete="off"
          spellCheck={false}
          autoFocus={autoFocus && i === 0}
          onChange={(e) => onType(f, e.target.value)}
        />
      ))}
    </div>
  )
}

interface Props {
  seats: readonly FactionId[]
  onSave: (names: PlayerNames) => void
  onClose: () => void
}

export function NamesForm({ seats, onSave, onClose }: Props): JSX.Element {
  const [typed, setTyped] = useState<PlayerNames>(shownNames)
  const repeated = repeatedName(typed, seats)

  return (
    <form
      className="names-form"
      aria-label="Player names"
      onSubmit={(e) => {
        e.preventDefault()
        // Enter submits whatever the button says.
        if (repeated !== undefined) return
        onSave(typed)
        onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <NameBoxes
        seats={seats}
        typed={typed}
        repeated={repeated}
        onType={(f, text) => setTyped((cur) => ({ ...cur, [f]: text }))}
        autoFocus
      />
      {repeated === undefined ? null : (
        <em className="ng-name-note" role="alert">
          Two players can't have the same name
        </em>
      )}
      <button type="submit" className="ghost" disabled={repeated !== undefined}>
        Save
      </button>
    </form>
  )
}
