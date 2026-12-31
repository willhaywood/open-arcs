/**
 * What is behind the count of Trophies, Captives or Favors on a player's board (docs/10 section
 * 2bb): the pieces themselves, a row to each side they are from. What it says is from
 * `held-pieces.ts`.
 *
 * A mouse resting on a count shows it, and a click or a tap keeps it open until the next one
 * outside it, the count again, or Escape. One is open at a time: a count rested on is shown in
 * place of the one kept open, which comes back after.
 *
 * It is a fixed-position element portaled to the page, as the other tips are: a board scrolls what
 * is in it, and the boards are in a stacking context of their own.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { createPortal } from 'react-dom'

import type { FactionId, GameState } from '@arcs/engine'

import { heldBy, heldColors } from '../held-pieces.js'
import type { HeldPile, Pile } from '../held-pieces.js'
import { tipPlace } from './TapTip.js'

/** The count a panel is about: whose it is, of what, and its button. */
interface Open {
  readonly faction: FactionId
  readonly pile: Pile
  readonly button: HTMLElement
}

export interface OpenHeld {
  /** The panel to show, if any. */
  readonly open: Open | undefined
  /** Whether it was clicked open, and so stays. */
  readonly kept: boolean
  readonly close: () => void
  /** What a count's button needs to open its panel. */
  readonly opens: (
    faction: FactionId,
    pile: Pile,
  ) => {
    readonly 'aria-expanded': boolean
    readonly onPointerEnter: (e: PointerEvent<HTMLElement>) => void
    readonly onPointerLeave: () => void
    readonly onClick: (e: { currentTarget: HTMLElement }) => void
  }
}

export function useHeld(): OpenHeld {
  const [over, setOver] = useState<Open | undefined>(undefined)
  const [kept, setKept] = useState<Open | undefined>(undefined)
  const close = useCallback((): void => {
    setOver(undefined)
    setKept(undefined)
  }, [])
  return {
    open: over ?? kept,
    kept: over === undefined ? kept !== undefined : kept?.button === over.button,
    close,
    opens: (faction, pile) => ({
      'aria-expanded': kept?.faction === faction && kept.pile === pile,
      // A finger's tap enters before it clicks, and is no mouse to rest there.
      onPointerEnter: (e) => {
        if (e.pointerType === 'mouse') setOver({ faction, pile, button: e.currentTarget })
      },
      onPointerLeave: () => setOver(undefined),
      onClick: (e) => {
        const button = e.currentTarget
        setOver(undefined)
        setKept((was) => (was?.button === button ? undefined : { faction, pile, button }))
      },
    }),
  }
}

export function HeldPanel({ state, held }: { state: GameState; held: OpenHeld }): JSX.Element | null {
  const { open, kept, close } = held
  const box = useRef<HTMLDivElement>(null)
  /** Where the count was when the panel was put by it. */
  const put = useRef({ left: 0, top: 0 })
  const inPile = open === undefined ? undefined : heldBy(state, open.faction, open.pile)

  // Each time, since a move can change what is in it, or take away the count it is about: an
  // emptied one is no button, and the player to act next has their board drawn anew.
  useLayoutEffect(() => {
    if (open === undefined) return
    const at = open.button.getBoundingClientRect()
    const panel = box.current
    if (panel === null || at.width === 0) {
      close()
      return
    }
    const { clientWidth, clientHeight } = document.documentElement
    const { left, top } = tipPlace(at, panel.getBoundingClientRect(), { width: clientWidth, height: clientHeight })
    put.current = { left: at.left, top: at.top }
    panel.style.left = `${left}px`
    panel.style.top = `${top}px`
  })

  const button = open?.button
  useEffect(() => {
    if (button === undefined) return
    const inside = (target: EventTarget | null): boolean =>
      target instanceof Node && (box.current?.contains(target) === true || button.contains(target))
    const down = (e: Event): void => {
      if (!inside(e.target)) close()
    }
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    // Only a scroll that moves the count: the log scrolls itself with every move, and a scroll may
    // be told of late, after the tap that ended it.
    const scroll = (): void => {
      const { left, top } = button.getBoundingClientRect()
      if (Math.hypot(left - put.current.left, top - put.current.top) > 1) close()
    }
    document.addEventListener('pointerdown', down)
    document.addEventListener('keydown', key)
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', down)
      document.removeEventListener('keydown', key)
      document.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', close)
    }
  }, [button, close])

  if (inPile === undefined) return null
  return createPortal(
    <div ref={box} className={`held-panel${kept ? ' kept' : ''}`}>
      <HeldList inPile={inPile} />
    </div>,
    document.body,
  )
}

/** The panel's contents. */
export function HeldList({ inPile }: { inPile: HeldPile }): JSX.Element {
  return (
    <>
      <div className="held-head">
        {inPile.title}
        <span>{inPile.count}</span>
      </div>
      {inPile.rows.map((row) => (
        <div key={row.who} className="held-row">
          <span className="held-count" style={heldColors(row.who)}>
            {row.count}
          </span>
          <span className="held-whose">
            <b>{row.name}</b>
            {row.says}
          </span>
          <span className="held-art">
            {row.art.map((src, i) => (
              <img key={i} src={src} alt="" />
            ))}
          </span>
        </div>
      ))}
      {inPile.notes.map((note) => (
        <p key={note}>{note}</p>
      ))}
    </>
  )
}
