/**
 * The top bar's caption: the act, the chapter and the round, and how many there are of the first
 * two. Where the bar has little to spare, "2 of 5" is "2/5" (`styles.css`).
 *
 * Once a chapter has ended, the caption is a button too. It lists the chapters and acts that have,
 * and each opens its screen again (`past-screens.ts`).
 */

import { Fragment, useEffect, useRef } from 'react'
import type { GameState } from '@arcs/engine'

import { placeIn, toGo } from '../progress.js'
import type { PastScreen } from '../past-screens.js'
import type { Step } from '../progress.js'
import { roman } from './ChapterInterlude.js'

interface Props {
  state: GameState
  /** The screens to open again, in order. */
  past: readonly PastScreen[]
  /** Whether they are listed. `App` holds it, as the menu opens the list too. */
  open: boolean
  setOpen: (open: boolean) => void
  onPick: (screen: PastScreen) => void
}

export function TurnMeta({ state, past, open, setOpen, onPick }: Props): JSX.Element {
  const wrap = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent): void => {
      if (!(e.target instanceof Node) || !wrap.current?.contains(e.target)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  // The round is the last act's until the next one's first chapter is dealt.
  const steps: readonly Step[] = [...placeIn(state), ...(state.chapter === 0 ? [] : [{ name: 'Round', now: state.round } as const])]
  const caption = steps.map(({ name, now, of }, i) => (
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
  ))
  const left = toGo(state)
  if (past.length === 0) {
    return (
      <span className="turn-meta" title={left}>
        {caption}
      </span>
    )
  }

  const acts = [...new Set(past.map((s) => s.act))]
  return (
    <span className="turn-past" ref={wrap}>
      <button
        type="button"
        className="turn-meta"
        title={[left, 'Click for the chapters that have ended.'].filter(Boolean).join(' ')}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {caption}
      </button>
      {open ? (
        <div className="past-list" role="group" aria-label="Chapters that have ended">
          {acts.map((act) => (
            <Fragment key={act}>
              {act === 0 ? null : <span className="past-act">Act {roman(act)}</span>}
              {past
                .filter((s) => s.act === act)
                .map((s) => (
                  <button
                    key={s.chapter ?? 'end'}
                    type="button"
                    className="ghost"
                    onClick={() => {
                      setOpen(false)
                      onPick(s)
                    }}
                  >
                    {s.chapter !== null
                      ? `Chapter ${roman(s.chapter)}`
                      : state.isOver && act === state.act
                        ? 'End of the game'
                        : 'End of the act'}
                  </button>
                ))}
            </Fragment>
          ))}
        </div>
      ) : null}
    </span>
  )
}
