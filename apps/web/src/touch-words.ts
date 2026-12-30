/**
 * What the page says to do, on a touch screen (docs/10 section 2ca): a finger taps what a mouse
 * clicks. The words are written once, for a mouse, and changed where they are drawn. A `title` is
 * changed only where a tap shows it (`TapTip`), as nothing else on a touch screen does.
 */

import { cloneElement, isValidElement } from 'react'
import type { ReactNode } from 'react'

import { TOUCH_QUERY } from './components/map-touch.js'

const onTouch = (): boolean =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(TOUCH_QUERY).matches

/** A text, for this screen. */
export const touchWords = (text: string, touch = onTouch()): string =>
  touch ? text.replace(/\b([Cc])lick\b/g, (_, c: string) => (c === 'C' ? 'Tap' : 'tap')) : text

/** Every text in a piece of the page, for this screen. */
export function touchText(node: ReactNode, touch = onTouch()): ReactNode {
  if (!touch) return node
  if (typeof node === 'string') return touchWords(node, touch)
  if (Array.isArray(node)) return node.map((n: ReactNode) => touchText(n, touch))
  if (!isValidElement<{ children?: ReactNode }>(node) || node.props.children === undefined) return node
  const { children } = node.props
  // Each child as an argument of its own, which is how React knows a list written out from one made
  // in a loop: only the second needs keys.
  return Array.isArray(children)
    ? cloneElement(node, undefined, ...children.map((n: ReactNode) => touchText(n, touch)))
    : cloneElement(node, undefined, touchText(children, touch))
}
