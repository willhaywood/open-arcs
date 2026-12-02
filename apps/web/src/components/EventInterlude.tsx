/**
 * The campaign's event, announced: what the dice showed and what it did.
 *
 * An event resolves between two questions, with nobody asked anything, so without this screen a
 * Blight Crisis is ships quietly missing from the map and a line in the log. Same shell as the
 * chapter interlude and for the same reason: every seat and every watcher reads it and sends it
 * away, and play holds underneath until someone does.
 */

import { createPortal } from 'react-dom'

import { store, useInterlude } from '../store.js'
import { FactionChip } from './ChapterInterlude.js'

export function EventInterlude(): JSX.Element | null {
  useInterlude()
  const it = store.interlude
  if (it?.kind !== 'event') return null
  const { roll, lines } = it.report
  const crises = roll.outcome === 'crises'

  return createPortal(
    <div className="draft interlude event-il" role="dialog" aria-label="Event">
      <div className="il-col">
        <header className="il-head">
          <div>
            <h1 className="draft-title">{crises ? 'Crises' : 'Edicts'}</h1>
            <span className="il-sub">
              <FactionChip faction={roll.roller} /> rolled the event dice
            </span>
          </div>
        </header>

        <div className="il-body">
          <p className="event-dice">
            <span className={`event-die ${roll.outcome}`}>{crises ? 'Crises' : 'Edicts'}</span>
            <span className="event-die">Cluster {roll.cluster}</span>
            <span className="event-die">{roll.symbol}</span>
          </p>
          {lines.length === 0 ? (
            <p className="il-none">Nothing came of it.</p>
          ) : (
            <ul className="event-lines">
              {lines.map((line, i) => (
                <li key={i}>{line}</li>
              ))}
            </ul>
          )}
        </div>

        <footer className="il-foot">
          <button className="il-continue" onClick={() => store.dismissInterlude()}>
            Continue
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
