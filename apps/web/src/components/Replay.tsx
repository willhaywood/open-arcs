/**
 * The replay of what the others did while a joined game's player was away (docs/10 section 2ba):
 * the offer of one, the bar it is run from, and the list of its turns. The board shows the position
 * itself, which `App` draws in place of the game's own.
 */

import { Fragment, useEffect, useMemo, useRef } from 'react'
import type { FactionId } from '@arcs/engine'

import { named, playerName } from '../names.js'
import { turnsOf } from '../replay.js'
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

/** In place of the hand, as none of it could be played: the board is not the game as it is now. */
export function ReplayBar({
  replay: { beats, at, playing },
  listed,
  onList,
}: {
  replay: Replay
  /** Whether its turns are listed, and to list them or stop. */
  listed: boolean
  onList: () => void
}): JSX.Element {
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
        <button
          type="button"
          className="replay-list-toggle"
          aria-label="Turns"
          aria-expanded={listed}
          title="Go to any of these moves"
          onClick={onList}
        >
          <Icon d="M1 2h2v2H1zM5 2h8v2H5zM1 6h2v2H1zM5 6h8v2H5zM1 10h2v2H1zM5 10h8v2H5z" />
          <span>Turns</span>
        </button>
        <button type="button" className="replay-end" onClick={() => store.endReplay()}>
          Back to the game
        </button>
      </div>
    </div>
  )
}

/** Every move of the replay by turn, the one on the board lit. Any of them can be gone to. */
export function ReplayTurns({ replay: { beats, at } }: { replay: Replay }): JSX.Element {
  const turns = useMemo(() => turnsOf(beats), [beats])
  const box = useRef<HTMLDivElement>(null)
  const lit = useRef<HTMLButtonElement>(null)
  // Kept in sight as the replay goes on. By hand, as `scrollIntoView` can move the page as well.
  useEffect(() => {
    if (box.current === null || lit.current === null) return
    const top = lit.current.offsetTop - ROOM
    const foot = lit.current.offsetTop + lit.current.offsetHeight + ROOM
    const { scrollTop, clientHeight } = box.current
    if (top < scrollTop || foot - top > clientHeight) box.current.scrollTop = top
    else if (foot > scrollTop + clientHeight) box.current.scrollTop = foot - clientHeight
  }, [at, turns])

  return (
    <div className="replay-turns" role="region" aria-label="Turns" ref={box}>
      {turns.map(({ faction, before, opens, beats }) => (
        <Fragment key={beats[0]!.at}>
          {opens ? (
            <div className="rt-round">
              Chapter {before.chapter} · Round {before.round}
            </div>
          ) : null}
          <div className="rt-turn" style={{ borderColor: colorOf(faction) }}>
            <div className="rt-who" style={{ color: colorOf(faction) }}>
              {playerName(faction)}
            </div>
            {beats.map(({ at: n, beat }) => (
              <button
                key={n}
                type="button"
                className="rt-move"
                ref={n === at ? lit : undefined}
                aria-current={n === at ? 'step' : undefined}
                onClick={() => store.toBeat(n)}
              >
                {beat.lines.map((line, i) => (
                  <span key={i}>{told(line, faction)}</span>
                ))}
              </button>
            ))}
          </div>
        </Fragment>
      ))}
    </div>
  )
}

/** What is left in sight over the move that is lit, for its player's name, and under it. */
const ROOM = 48

/** A line of the log under its player's name, which it need not begin with. */
const told = (line: string, faction: FactionId): string =>
  named(line.startsWith(`${faction} `) ? line.slice(faction.length + 1) : line)

function Icon({ d }: { d: string }): JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <path d={d} fill="currentColor" />
    </svg>
  )
}
