/**
 * Which seat you are, and whether the table is waiting on you.
 *
 * The first thing a joined game has to answer. A player arrives by clicking a link, and until this
 * existed there was nothing on screen that said which of the four factions was theirs — the seat
 * token is opaque, so even the client did not know until the server told it (`session.ts`).
 *
 * Renders nothing at all in a hotseat game. There is no "you" there: every seat is yours, and a
 * badge saying so would be noise on the screen the rules are tested through. A spectator gets
 * "Watching" — the one state where the answer to "which am I" is "none of them".
 *
 * ## Brand
 *
 * The topbar's existing vocabulary (docs/10 section 2ab): letterspaced caps on the display face,
 * sized to sit beside `turn-meta` rather than compete with it. The faction's own colour does the
 * identifying, the way it does on the player boards and the court rail — "which one am I" is
 * answered by the same cue as everywhere else. `--accent` stays out of it: docs/10 reserves the blue
 * for what is clickable, and this is a label.
 *
 * ## Your name
 *
 * A seat sets its own name here (docs/17 section 7b), at any point in the game: the badge is what
 * says who you are, so it is where you say it back. The token itself is the button, with a pencil
 * in it: a second control beside it pushed the toolbar onto a second line at 1440px.
 */

import { NAME_MAX } from '@arcs/server'
import type { FactionId } from '@arcs/engine'
import { useState } from 'react'

import type { RenameOutcome } from '../multiplayer/client.js'
import type { SeatView } from '../multiplayer/seat.js'
import { playerName, shownNames } from '../names.js'
import { colorOf } from '../theme.js'

interface Props {
  view: SeatView
  /** Everyone the engine is actually waiting on, seat filter or not. */
  waiting: readonly FactionId[]
  /** Set this seat's name (`store.rename`). */
  onRename: (name: string) => Promise<RenameOutcome>
}

export function SeatBadge({ view, waiting, onRename }: Props): JSX.Element | null {
  const [naming, setNaming] = useState(false)
  // Hotseat has no "you" — every seat is yours, and a badge saying so would be noise.
  if (view.kind === 'hotseat') return null
  const names = waiting.map(playerName).join(', ')

  if (view.kind === 'spectator') {
    return (
      <span className="seat-badge seat-watching">
        <span className="seat-label">Watching</span>
        {names === '' ? null : <span className="seat-wait">{names} to play</span>}
      </span>
    )
  }

  const seat = view.faction
  const yourTurn = waiting.includes(seat)
  const tint = colorOf(seat)
  const isNamed = shownNames()[seat] !== undefined

  return (
    <span className={`seat-badge${yourTurn ? ' seat-active' : ''}`}>
      <span className="seat-label">You are</span>
      <button
        type="button"
        className="seat-who"
        style={{ borderColor: tint, color: tint }}
        title={isNamed ? 'Change your name' : 'Set your name: everyone sees it in place of your color'}
        aria-expanded={naming}
        onClick={() => setNaming((v) => !v)}
      >
        <span className="seat-name">{playerName(seat)}</span>
        <span className="seat-pencil" aria-hidden="true">
          ✎
        </span>
      </button>
      {naming ? <NameForm seat={seat} onRename={onRename} onClose={() => setNaming(false)} /> : null}
      {/*
        * The waiting half is the part that stops a player sitting there wondering whether the game
        * is broken. Naming who it is waiting on is not a leak — turn order is public. Where the
        * turn badge is on screen it says this, and the styles leave this out.
        */}
      {yourTurn ? (
        <span className="seat-turn">your turn</span>
      ) : names === '' ? null : (
        <span className="seat-wait">waiting for {names}</span>
      )}
    </span>
  )
}

/** The name, under the badge. Blank goes back to the color. */
function NameForm({
  seat,
  onRename,
  onClose,
}: {
  seat: FactionId
  onRename: Props['onRename']
  onClose: () => void
}): JSX.Element {
  const [text, setText] = useState(shownNames()[seat] ?? '')
  const [sending, setSending] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  async function save(): Promise<void> {
    setSending(true)
    setProblem(null)
    try {
      const outcome = await onRename(text)
      if (outcome.ok) {
        onClose()
        return
      }
      setProblem(outcome.reason === 'taken' ? 'Another player has that name' : "That name isn't allowed")
    } catch {
      setProblem("Couldn't save it. Try again")
    }
    setSending(false)
  }

  return (
    <form
      className="seat-name-form"
      onSubmit={(e) => {
        e.preventDefault()
        void save()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <input
        className="ng-name"
        style={{ borderColor: colorOf(seat), color: colorOf(seat) }}
        value={text}
        placeholder={seat}
        aria-label="Your name"
        maxLength={NAME_MAX}
        autoComplete="off"
        spellCheck={false}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="submit" className="ghost" disabled={sending}>
        Save
      </button>
      {problem === null ? null : (
        <span className="seat-name-problem" role="alert">
          {problem}
        </span>
      )}
    </form>
  )
}
