/**
 * The map under a finger, on a phone: one finger moves it, two enlarge it, and a tap says which
 * system it landed on (docs/10 section 2ca).
 *
 * While fingers are down only a transform changes, which moves the drawing without painting it
 * again. When the last one lifts, the drawing is laid out at its new size, so it is sharp.
 *
 * It listens on `.board-cell` and not on the map, because a watcher's map is `inert` and gets no
 * events. A watcher has a sheet over it instead (`.map-glass`, `App`), which moves the same map and
 * reaches none of its choices.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { RefObject } from 'react'

import { WHOLE_MAP, follow, transformOf } from '../map-view.js'
import type { Finger, MapView } from '../map-view.js'

/**
 * A small touch screen wider than it is tall, however tall that is: a foldable phone held open, or
 * the smallest of tablets on its side. A window of the same size with a mouse is not one, and an
 * iPad on its side is wider. The style sheet has it word for word, in what is for a phone and in
 * what is not.
 */
export const OPEN_QUERY =
  '(min-width: 521px) and (max-width: 1000px) and (min-aspect-ratio: 4/3) and (hover: none) and (pointer: coarse)'

/** The phone layout, upright or sideways. The style sheet's own query for it. */
export const PHONE_QUERY = `(max-width: 640px), (max-height: 500px), ${OPEN_QUERY}`

/**
 * The part of it that has no room for the hand under a tray: a phone held sideways, unless it is
 * open, and the shortest upright. The style sheet's own query for it too.
 */
export const SHORT_QUERY = '(max-width: 640px) and (max-height: 600px), (max-height: 500px)'

/**
 * A touch screen: its main pointer is a finger and cannot hover. That holds for phones and tablets,
 * and not for a laptop with a touch screen, whose main pointer is still the trackpad.
 */
export const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'

/** Whether this is the phone layout, on a touch screen. A narrow window with a mouse is not. */
export const onPhone = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(PHONE_QUERY).matches &&
  window.matchMedia(TOUCH_QUERY).matches

/** Whether a media query holds, for as long as the component is drawn. Never on a page not in a browser. */
export function useMedia(query: string): boolean {
  const watch = useCallback(
    (changed: () => void) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', changed)
      return () => media.removeEventListener('change', changed)
    },
    [query],
  )
  return useSyncExternalStore(watch, () => window.matchMedia(query).matches, () => false)
}

/** How far a finger may stray and still be a tap, in CSS pixels. */
export const TAP_SLOP = 10

/** What a tap is for by itself: a choice on the map, or a list of them. */
const CHOICES = '.sys-hit, .fleet-picker, .choice-popover'

export function useMapTouch(
  frameRef: RefObject<HTMLElement>,
  svgRef: RefObject<SVGSVGElement>,
  /** A tap on the map that is not on a choice, where it landed in map units. */
  onLook: (x: number, y: number) => void,
): { view: MapView; showWhole: () => void; cell: HTMLElement | null } {
  const [view, setView] = useState(WHOLE_MAP)
  const [cell, setCell] = useState<HTMLElement | null>(null)
  const viewRef = useRef(view)
  const lookRef = useRef(onLook)
  lookRef.current = onLook

  useLayoutEffect(() => {
    viewRef.current = view
    const svg = svgRef.current
    if (svg === null) return
    const whole = view.k === 1
    svg.style.width = svg.style.height = whole ? '' : `${view.k * 100}%`
    svg.style.transform = whole ? '' : transformOf(view, view.k)
  }, [view, svgRef])

  useEffect(() => {
    const frame = frameRef.current
    const svg = svgRef.current
    const board = frame?.closest<HTMLElement>('.board-cell') ?? null
    if (frame === null || svg === null || board === null) return
    setCell(board)

    const fingers = new Map<number, Finger>()
    let start: Finger = { x: 0, y: 0 }
    let now = viewRef.current
    // The fingers have done something, so the click that may follow is not a tap.
    let moved = false

    const onMap = (e: Event): boolean => e.target instanceof Element && e.target.closest('.map-view, .map-glass') !== null
    const place = (e: PointerEvent): Finger => {
      const { left, top } = frame.getBoundingClientRect()
      return { x: e.clientX - left, y: e.clientY - top }
    }
    const down = (e: PointerEvent): void => {
      if (fingers.size === 0) moved = false
      if (e.pointerType !== 'touch' || fingers.size === 2 || !onMap(e) || !onPhone()) return
      if (fingers.size === 0) {
        start = place(e)
        now = viewRef.current
      } else {
        moved = true
      }
      fingers.set(e.pointerId, place(e))
    }
    const move = (e: PointerEvent): void => {
      if (!fingers.has(e.pointerId)) return
      const from = [...fingers.values()]
      const at = place(e)
      fingers.set(e.pointerId, at)
      if (Math.hypot(at.x - start.x, at.y - start.y) > TAP_SLOP) moved = true
      if (!moved) return
      now = follow(now, frame.getBoundingClientRect(), from, [...fingers.values()])
      svg.style.transform = transformOf(now, viewRef.current.k)
    }
    const up = (e: PointerEvent): void => {
      if (fingers.delete(e.pointerId) && fingers.size === 0 && moved) setView(now)
    }
    const swallow = (e: MouseEvent): void => {
      if (moved && onMap(e)) e.stopPropagation()
    }
    const tap = (e: MouseEvent): void => {
      const ctm = svg.getScreenCTM()
      if (ctm === null || !onMap(e) || (e.target as Element).closest(CHOICES) !== null || !onPhone()) return
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
      lookRef.current(p.x, p.y)
    }
    // A window made larger, or a tablet out of split view, has the whole map again.
    const layout = window.matchMedia(PHONE_QUERY)
    const relaid = (): void => {
      if (!layout.matches) setView(WHOLE_MAP)
    }

    board.addEventListener('pointerdown', down)
    board.addEventListener('click', swallow, true)
    board.addEventListener('click', tap)
    // On the window, since what a finger went down on may be gone before it lifts.
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    layout.addEventListener('change', relaid)
    return () => {
      board.removeEventListener('pointerdown', down)
      board.removeEventListener('click', swallow, true)
      board.removeEventListener('click', tap)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      layout.removeEventListener('change', relaid)
    }
  }, [frameRef, svgRef])

  const showWhole = useCallback(() => setView(WHOLE_MAP), [])
  return { view, showWhole, cell }
}
