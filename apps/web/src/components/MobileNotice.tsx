import { useEffect, useRef, useState } from 'react'

/**
 * A warning for phones and tablets: the game is laid out for a wide screen and a mouse, and is
 * not designed for touch devices yet. It shows once a browser session, over whatever screen is up,
 * and "Continue anyway" lets the player go on regardless.
 *
 * A touch device is one whose primary pointer is coarse and cannot hover. That holds for phones
 * and tablets, and not for a touch-screen laptop, whose primary pointer is still the trackpad.
 * The window's width is not the test: a narrow desktop window is still a desktop.
 */
export const TOUCH_QUERY = '(hover: none) and (pointer: coarse)'

const KEY = 'arcs:mobile-notice-seen'

/** Whether to show the notice: on a touch device, and not yet dismissed in this session. */
export function shouldWarn(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  if (!window.matchMedia(TOUCH_QUERY).matches) return false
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
        <p>
          Arcs is not designed for phones or tablets yet. The board, cards and dialogs are laid out for
          a wide screen and a mouse, so parts of the game may not fit or respond to touch.
        </p>
        <p>For the best game, play in a desktop browser.</p>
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
