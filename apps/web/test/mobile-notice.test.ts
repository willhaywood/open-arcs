/**
 * The notice for phones and tablets. The device check reads `window.matchMedia` and the session's
 * storage, neither of which vitest's node environment has, so both are stubbed per test.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MobileNotice, shouldWarn, TOUCH_QUERY } from '../src/components/MobileNotice.js'

function device(touch: boolean, seen: string | null = null): void {
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: touch && q === TOUCH_QUERY }) })
  vi.stubGlobal('sessionStorage', { getItem: () => seen, setItem: () => undefined })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the notice for phones and tablets', () => {
  it('shows on a touch device', () => {
    device(true)
    expect(shouldWarn()).toBe(true)
  })

  it('does not show on a desktop', () => {
    device(false)
    expect(shouldWarn()).toBe(false)
  })

  it('does not show again once dismissed in the session', () => {
    device(true, '1')
    expect(shouldWarn()).toBe(false)
  })

  it('shows when the session has no storage', () => {
    device(true)
    vi.stubGlobal('sessionStorage', {
      getItem: () => {
        throw new Error('no storage')
      },
    })
    expect(shouldWarn()).toBe(true)
  })

  it('does not show where there is no window', () => {
    expect(shouldWarn()).toBe(false)
  })

  it('says the game is not designed for these devices, with a way on', () => {
    const html = renderToStaticMarkup(createElement(MobileNotice, { open: true }))
    expect(html).toContain('not designed for phones or tablets')
    expect(html).toContain('Continue anyway')
    expect(html).toContain('role="alertdialog"')
    expect(renderToStaticMarkup(createElement(MobileNotice, { open: false }))).toBe('')
  })
})
