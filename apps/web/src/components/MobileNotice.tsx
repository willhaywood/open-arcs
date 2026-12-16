import { useEffect, useRef, useState } from 'react'

/**
 * A warning for phones and small tablets: the game is laid out for a wide screen, and does not fit
 * them yet. It shows once a browser session, over whatever screen is up, and "Continue anyway"
 * lets the player go on regardless.
 *
 * Two tests, both needed:
 *   - A touch device: its primary pointer is coarse and cannot hover. That holds for phones and
 *     tablets, and not for a touch-screen laptop, whose primary pointer is still the trackpad.
 *   - A small screen: the screen's shorter side is under `SMALL_SCREEN_SIDE`. A standard iPad's is
 *     768 CSS pixels or more (810, 820, 834, 1024), and the game plays well there. An iPad mini's
 *     is 744, and a phone's under 500. The screen, not the window, so turning the device or
 *     narrowing the window changes nothing: a narrow desktop window is still a desktop.
 */
export const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'

/** The shorter screen side, in CSS pixels, from which a touch device is not warned. */
export const SMALL_SCREEN_SIDE = 768

const KEY = 'arcs:mobile-notice-seen'

/** Whether to show the notice: on a small touch device, and not yet dismissed in this session. */
export function shouldWarn(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  if (!window.matchMedia(TOUCH_QUERY).matches) return false
  const { width, height } = window.screen
  if (Math.min(width, height) >= SMALL_SCREEN_SIDE) return false
  try {
    return sessionStorage.getItem(KEY) === null
  } catch {
    return true
  }
}

function dismiss(): void {
  try {
    sessionStorage.setItem(KEY, '1')
  } catch {
    /* no storage: the notice shows again on the next load, which is harmless */
  }
}

/** `open` overrides the device check, for tests. */
export function MobileNotice({ open }: { open?: boolean }): JSX.Element | null {
  const [shown, setShown] = useState(() => open ?? shouldWarn())
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (shown) button.current?.focus()
  }, [shown])
  if (!shown) return null
  return (
    <div className="mobile-notice" role="alertdialog" aria-modal="true" aria-labelledby="mobile-notice-title">
      <div className="mobile-notice-panel">
        <h2 id="mobile-notice-title" className="mobile-notice-title">
          Made for desktop
        </h2>
        <p>Open-Arcs is not currently designed for phones or small tablets.</p>
        <button
          ref={button}
          className="mobile-notice-continue"
          onClick={() => {
            dismiss()
            setShown(false)
          }}
        >
          Continue anyway
        </button>
      </div>
    </div>
  )
}
