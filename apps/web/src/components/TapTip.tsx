/**
 * Tips for a touch screen: a tap on what has one shows it (docs/10 section 2ca).
 *
 * A mouse gets them by resting on a thing: the browser's own bubble for a `title`, and the page's
 * for a `data-tip` (`AmbitionTrack`). A finger gets neither. So this one box, for the whole page,
 * reads whichever of the two is on what was tapped, or on what that is part of.
 *
 * What a tap presses has no tip, as the tap is taken. A button that is switched off has: its tip is
 * the reason.
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

import { useGame } from '../store.js'
import { touchWords } from '../touch-words.js'
import { TAP_SLOP, TOUCH_QUERY } from './map-touch.js'

/** What a tap presses, or lifts and puts down (`SlotBoard`). */
const PRESSED =
  ':is(button, input, select, textarea):not(:disabled), label:not(:has(:disabled)), ' +
  'a[href], summary, [data-drop], [data-token]'

/** How far the tip keeps from what was tapped, and from the edges of the screen, in CSS pixels. */
const GAP = 8

const textOf = (el: HTMLElement): string => el.dataset['tip'] ?? el.title

const tipAt = (target: Element): HTMLElement | null =>
  target.closest(PRESSED) !== null ? null : target.closest<HTMLElement>('[data-tip], [title]:not([title=""])')

/** Where the tip goes: over what was tapped, where the finger does not cover it, or else under it. */
export function tipPlace(
  at: { left: number; top: number; right: number; bottom: number },
  tip: { width: number; height: number },
  screen: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.min((at.left + at.right - tip.width) / 2, screen.width - tip.width - GAP)
  const over = at.top - tip.height - GAP
  const under = Math.min(at.bottom + GAP, screen.height - tip.height - GAP)
  return { left: Math.max(GAP, left), top: over >= GAP ? over : Math.max(GAP, under) }
}

export function TapTip(): JSX.Element | null {
  const [tapped, setTapped] = useState<HTMLElement | null>(null)
  const box = useRef<HTMLDivElement>(null)
  // Drawn again as the game goes on, for the check below.
  useGame()

  /*
   * Touches and not clicks: Safari sends no click for a tap on what is not a control, and no
   * browser sends one for a button that is switched off.
   */
  useEffect(() => {
    let from: { x: number; y: number } | null = null
    const start = (e: TouchEvent): void => {
      const [finger] = e.touches
      const one = finger !== undefined && e.touches.length === 1 && window.matchMedia(TOUCH_QUERY).matches
      from = one ? { x: finger.clientX, y: finger.clientY } : null
    }
    const move = (e: TouchEvent): void => {
      const [finger] = e.touches
      if (from === null || finger === undefined) return
      if (Math.hypot(finger.clientX - from.x, finger.clientY - from.y) <= TAP_SLOP) return
      // It is scrolling, which moves what the tip is about.
      from = null
      setTapped(null)
    }
    const end = (e: TouchEvent): void => {
      if (from === null || !(e.target instanceof Element)) return
      from = null
      // The tip is gone by the time a click would follow, and it would press what the tip covered.
      if (box.current?.contains(e.target)) e.preventDefault()
      const el = tipAt(e.target)
      setTapped((was) => (was === el ? null : el))
    }
    const cancel = (): void => {
      from = null
    }
    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchmove', move, { passive: true })
    document.addEventListener('touchend', end)
    document.addEventListener('touchcancel', cancel)
    return () => {
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchmove', move)
      document.removeEventListener('touchend', end)
      document.removeEventListener('touchcancel', cancel)
    }
  }, [])

  // Each time, since another player's move can change what it says, or take away what it is about.
  useLayoutEffect(() => {
    const tip = box.current
    if (tapped === null || tip === null) return
    const at = tapped.getBoundingClientRect()
    const text = textOf(tapped)
    if (at.width === 0 || text === '') {
      setTapped(null)
      return
    }
    tip.textContent = touchWords(text)
    const { clientWidth, clientHeight } = document.documentElement
    const { left, top } = tipPlace(at, tip.getBoundingClientRect(), { width: clientWidth, height: clientHeight })
    tip.style.left = `${left}px`
    tip.style.top = `${top}px`
  })

  return tapped === null ? null : createPortal(<div ref={box} className="tap-tip" role="status" />, document.body)
}
