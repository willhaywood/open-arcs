/**
 * The notice for phones and tablets. The device check reads `window.matchMedia` and the session's
 * storage, neither of which vitest's node environment has, so both are stubbed per test.
 */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { MobileNotice, shouldWarn, TOUCH_QUERY } from '../src/components/MobileNotice.js'

/** A screen, in CSS pixels, as the device reports it. */
const PHONE = { width: 390, height: 844 }
const IPAD_MINI = { width: 744, height: 1133 }
const IPAD = { width: 820, height: 1180 }

function device(touch: boolean, seen: string | null = null, screen = PHONE): void {
  vi.stubGlobal('window', { matchMedia: (q: string) => ({ matches: touch && q === TOUCH_QUERY }), screen })
  vi.stubGlobal('sessionStorage', { getItem: () => seen, setItem: () => undefined })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the notice for phones and tablets', () => {
  it('shows on a phone', () => {
    device(true)
    expect(shouldWarn()).toBe(true)
  })

  it('shows on a phone held sideways', () => {
    device(true, null, { width: PHONE.height, height: PHONE.width })
    expect(shouldWarn()).toBe(true)
  })

  it('shows on a small tablet', () => {
    device(true, null, IPAD_MINI)
    expect(shouldWarn()).toBe(true)
  })

  it('does not show on a standard iPad, either way up', () => {
    device(true, null, IPAD)
    expect(shouldWarn()).toBe(false)
    device(true, null, { width: IPAD.height, height: IPAD.width })
    expect(shouldWarn()).toBe(false)
    device(true, null, { width: 768, height: 1024 })
    expect(shouldWarn()).toBe(false)
  })

  it('does not show on a desktop, however narrow its window', () => {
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
    expect(html).toContain('Open-Arcs is not currently designed for phones or small tablets.')
    expect(html).toContain('Continue anyway')
    expect(html.match(/<p>/g)).toHaveLength(1)
    expect(html).toContain('role="alertdialog"')
    expect(renderToStaticMarkup(createElement(MobileNotice, { open: false }))).toBe('')
  })
})
