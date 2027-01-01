/** The dialogs open below the top bar, which is over them, however many rows it has (`bar-height.ts`). */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { measureBar } from '../src/bar-height.js'

const styles = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8')
const wide = styles.slice(0, styles.indexOf('/* --- phones ---'))
/** What the first rule with this selector alone says. */
function rule(selector: string): string {
  const from = wide.indexOf(`\n${selector} {`)
  expect(from, selector).toBeGreaterThan(-1)
  return wide.slice(from, wide.indexOf('}', from))
}

describe("the top bar's height", () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is said as the bar is drawn, each time it changes, and no more once the bar is gone', () => {
    const said: string[] = []
    const watching = new Set<() => void>()
    vi.stubGlobal('document', { documentElement: { style: { setProperty: (name: string, to: string) => said.push(`${name} ${to}`) } } })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly tell: () => void) {}
        observe = (): void => void watching.add(this.tell)
        disconnect = (): void => void watching.delete(this.tell)
      },
    )
    const bar = { offsetHeight: 49 }
    const drawn = (): void => watching.forEach((tell) => tell())
    measureBar(bar as HTMLElement)
    drawn()
    bar.offsetHeight = 81
    drawn()
    expect(said).toEqual(['--bar 49px', '--bar 81px'])
    measureBar(null)
    expect(watching.size).toBe(0)
  })

  it('is where the dialogs, the fate window and the full screens begin', () => {
    expect(styles).toMatch(/:root \{[^}]*--bar: 49px;/)
    for (const under of ['.da-backdrop', '.court-modal:has(> .fate-window)', '.draft']) {
      expect(rule(under), under).toMatch(/padding: calc\(var\(--bar\) \+ \d+px\) /)
    }
    // And a dialog is no taller than what is left, so that it is not pushed back up under the bar.
    expect(rule('.da-modal')).toContain('max-height: min(90vh, 100%);')
    for (const window of ['.fate-window', '.fate-window.one-act']) {
      expect(rule(window), window).toMatch(/--bars: calc\(var\(--bar\) \+ \d+px\);/)
    }
  })
})
