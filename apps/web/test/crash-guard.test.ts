/**
 * The page that could not be drawn (`CrashGuard.tsx`): what it says, and the ways on from it.
 *
 * The server renderer has no error boundaries, so that React hands it the error is not tested here.
 * That it has the two functions React looks for, and is around everything, is.
 */

import { readFileSync } from 'node:fs'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { CrashGuard, CrashScreen } from '../src/components/CrashGuard.js'
import { store } from '../src/store.js'

const words = (error: unknown): string =>
  renderToStaticMarkup(createElement(CrashScreen, { error })).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const online = (): void => {
  vi.spyOn(store, 'sessionLink').mockReturnValue({ gameId: 'g', seatToken: 't' })
}
const local = (): void => {
  vi.spyOn(store, 'toJSON').mockReturnValue('{}')
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a page that could not be drawn', () => {
  it('is caught, whatever was thrown', () => {
    for (const thrown of [new Error('no'), 'no', undefined, null]) {
      const guard = new CrashGuard({ children: 'the game' })
      expect(guard.render()).toBe('the game')
      guard.state = CrashGuard.getDerivedStateFromError(thrown)
      expect(guard.render()).not.toBe('the game')
    }
  })

  it('has everything on the page in it', () => {
    const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8')
    const inside = main.slice(main.indexOf('<CrashGuard>'), main.indexOf('</CrashGuard>'))
    for (const name of ['App', 'TapTip']) {
      expect(inside).toContain(`<${name} />`)
      expect(main.split(`<${name} />`)).toHaveLength(2)
    }
  })

  it('says that a local game is kept, and that leaving it loses it', () => {
    local()
    const said = words(new Error('cannot read name'))
    expect(said).toContain('Your game is saved in this browser.')
    for (const way of ['Reload', 'Save a copy', 'Leave this game']) expect(said).toContain(way)
    expect(said).toContain('Leaving a local game takes it out of this browser.')
    expect(said).toContain('cannot read name')
  })

  it('says that an online game is on the server, and that its link still opens it', () => {
    online()
    const said = words('no')
    expect(said).toContain('Your game is safe on the server.')
    expect(said).toContain('Your link still opens the game.')
    expect(said).not.toContain('this browser')
  })

  it('has only the reload where there is no game', () => {
    vi.spyOn(store, 'toJSON').mockReturnValue(null)
    const said = words(new Error('no'))
    expect(said).toContain('Reload the page to try again.')
    for (const way of ['Save a copy', 'Leave this game', 'Your game']) expect(said).not.toContain(way)
  })
})
