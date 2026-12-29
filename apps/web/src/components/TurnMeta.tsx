/**
 * The top bar's caption: the act, the chapter and the round, and how many there are of the first
 * two. Where the bar has little to spare, "2 of 5" is "2/5" (`styles.css`).
 */

import { Fragment } from 'react'
import type { GameState } from '@arcs/engine'

import { placeIn, toGo } from '../progress.js'
import type { Step } from '../progress.js'

export function TurnMeta({ state }: { state: GameState }): JSX.Element {
  // The round is the last act's until the next one's first chapter is dealt.
  const steps: readonly Step[] = [...placeIn(state), ...(state.chapter === 0 ? [] : [{ name: 'Round', now: state.round } as const])]
  return (
    <span className="turn-meta" title={toGo(state)}>
      {steps.map(({ name, now, of }, i) => (
        <Fragment key={name}>
          {i === 0 ? '' : ' · '}
          {name}
          {now === undefined ? '' : ` ${now}`}
          {of === undefined ? null : (
            <>
              <span className="turn-of"> of </span>
              <span className="turn-slash">/</span>
              {of}
            </>
          )}
        </Fragment>
      ))}
    </span>
  )
}
