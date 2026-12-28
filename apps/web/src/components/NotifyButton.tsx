/**
 * The bell beside your seat: tell this browser when the game is waiting for you, with the page
 * closed (docs/17 section 7c).
 *
 * It is for the game on screen and for this browser. There is no bell where it could do nothing: in
 * a local game, for a spectator, or in a browser or on a server that has no notifications.
 */

import { useEffect, useState } from 'react'

import { canNotify, isNotified, turnOff, turnOn } from '../multiplayer/notify.js'
import type { NotifySeat } from '../multiplayer/notify.js'

export function NotifyButton({ seat }: { seat: NotifySeat | null }): JSX.Element | null {
  if (seat === null || !canNotify(seat)) return null
  return <Bell key={`${seat.link.gameId} ${seat.faction}`} seat={seat} />
}

function Bell({ seat }: { seat: NotifySeat }): JSX.Element {
  const [on, setOn] = useState(() => isNotified(seat))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  // Sent again each time the game opens, in case the browser has replaced its subscription. A
  // failure leaves what the server had, which is usually the same one.
  useEffect(() => {
    if (isNotified(seat)) turnOn(seat).catch(() => {})
  }, [])

  async function press(): Promise<void> {
    setBusy(true)
    setProblem(null)
    try {
      if (on) {
        await turnOff(seat)
        setOn(false)
      } else {
        const permission = await turnOn(seat)
        setOn(permission === 'granted')
        if (permission === 'denied') setProblem('Your browser is blocking notifications from this site')
      }
    } catch {
      setProblem(on ? "Couldn't turn notifications off" : "Couldn't turn notifications on in this browser")
    }
    setBusy(false)
  }

  return (
    <span className="notify">
      <button
        type="button"
        className="notify-bell"
        aria-label="Notify me when it's my turn"
        aria-pressed={on}
        title={on ? "This browser tells you when it's your turn. Press to stop" : "Notify me when it's my turn"}
        disabled={busy}
        onClick={() => void press()}
      >
        <svg width="14" height="15" viewBox="0 0 14 15" aria-hidden="true">
          <path d="M7 1.2a4 4 0 0 0-4 4v3.1L1.6 11h10.8L11 8.3V5.2a4 4 0 0 0-4-4Z" />
          <path d="M5.4 12.6a1.7 1.7 0 0 0 3.2 0" />
        </svg>
      </button>
      {problem === null ? null : (
        <span className="notify-problem" role="alert">
          {problem}
        </span>
      )}
    </span>
  )
}
