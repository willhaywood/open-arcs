/**
 * The replay of what the others did while a joined game's player was away (docs/10 section 2ba):
 * the offer of one, and the bar it is run from. The board shows the position itself, which `App`
 * draws in place of the game's own.
 */

import { named, playerName } from '../names.js'
import { store } from '../store.js'
import type { Missed, Replay } from '../store.js'
import { colorOf } from '../theme.js'

const SINCE = {
  looked: 'since you last looked',
  moved: 'since your last one',
  start: 'so far',
} as const

/** Offered beside the hint, and never forced: the game can be played on with it there. */
export function ReplayOffer({ missed }: { missed: Missed }): JSX.Element {
  const n = missed.beats.length
  return (
    <div className="replay-offer" role="status">
      <span>
        {n} move{n === 1 ? '' : 's'} {SINCE[missed.since]}
      </span>
      <button type="button" onClick={() => store.replayMissed()}>
        Replay
      </button>
      <button
        type="button"
        className="replay-no"
        aria-label="No replay"
        title="No replay"
        onClick={() => store.dismissMissed()}
      >
        ✕
      </button>
    </div>
  )
}

/** In the hand's place, as none of it could be played: the board is not the game as it is now. */
export function ReplayBar({ replay: { beats, at, playing } }: { replay: Replay }): JSX.Element {
  const { faction, lines } = beats[at]!
  return (
    <div className="replay-bar" role="region" aria-label="Replay">
      <div className="replay-head">
        <span className="replay-title">Replay</span>
        <span className="replay-who" style={{ color: colorOf(faction) }}>
          {playerName(faction)}
        </span>
        <span className="replay-count">
          {at + 1} of {beats.length}
        </span>
      </div>
      <div className="replay-said" aria-live="polite">
        {lines.map((line, i) => (
          <div key={i}>{named(line)}</div>
        ))}
      </div>
      <div className="replay-keys">
        <button
          type="button"
          aria-label="The move before"
          title="The move before"
          disabled={at === 0}
          onClick={() => store.stepReplay(-1)}
        >
          <Icon d="M10 2 4 7l6 5zM2 2h1.6v10H2z" />
        </button>
        <button
          type="button"
          aria-label={playing ? 'Pause' : 'Play'}
          title={playing ? 'Pause' : 'Play'}
          onClick={() => store.toggleReplay()}
        >
          <Icon d={playing ? 'M3 2h3v10H3zM8 2h3v10H8z' : 'M4 2l7 5-7 5z'} />
        </button>
        <button
          type="button"
          aria-label="The move after"
          title="The move after"
          disabled={at === beats.length - 1}
          onClick={() => store.stepReplay(1)}
        >
          <Icon d="M4 2l6 5-6 5zM10.4 2H12v10h-1.6z" />
        </button>
        <button type="button" className="replay-end" onClick={() => store.endReplay()}>
          Back to the game
        </button>
      </div>
    </div>
  )
}

function Icon({ d }: { d: string }): JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  )
}
