/**
 * Tips and enlarged cards on a touch screen (docs/10 section 2ca): where a tip goes, and that the
 * styles for a phone's cards reach no larger screen. The styles are checked as text because vitest
 * has no layout, and the taps themselves were checked in a browser.
 */
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { TapTip, tipPlace } from '../src/components/TapTip.js'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const styles = read('../src/styles.css')
const phones = styles.indexOf('/* --- phones ---')

const phone = { width: 390, height: 700 }
const tip = { width: 200, height: 50 }
const at = (left: number, top: number, width = 40, height = 40) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
})

describe('where a tip goes', () => {
  it('is over what was tapped, and centered on it', () => {
    expect(tipPlace(at(175, 400), tip, phone)).toEqual({ left: 95, top: 342 })
  })

  it('keeps off both sides of the screen', () => {
    expect(tipPlace(at(0, 400), tip, phone).left).toBe(8)
    expect(tipPlace(at(350, 400), tip, phone).left).toBe(182)
  })

  it('is under it when there is no room over it', () => {
    expect(tipPlace(at(175, 20), tip, phone).top).toBe(68)
  })

  it('stays on the screen for what is taller than the screen', () => {
    expect(tipPlace(at(0, -100, 390, 900), tip, phone)).toEqual({ left: 95, top: 642 })
    expect(tipPlace(at(0, 0, 390, 700), { width: 200, height: 900 }, phone).top).toBe(8)
  })
})

describe("the touch screen's tip", () => {
  it('is on every page, and draws nothing until something is tapped', () => {
    expect(read('../src/main.tsx')).toContain('<TapTip />')
    expect(renderToStaticMarkup(createElement(TapTip))).toBe('')
  })

  it('is over the header, the dialogs and the cards being read', () => {
    const layer = (rule: string): number => {
      const body = styles.slice(styles.indexOf(`\n${rule} {`))
      return Number(/z-index: (\d+)/.exec(body.slice(0, body.indexOf('}')))?.[1])
    }
    const over = Math.max(...['.topbar', '.court-modal', '.draft-reader', '.da-backdrop'].map(layer))
    expect(over).toBeGreaterThan(0)
    expect(layer('.tap-tip')).toBeGreaterThan(over)
  })

  it("takes the place of the ambition track's own, on touch screens only", () => {
    expect(styles).toMatch(
      /@media \(hover: none\) and \(pointer: coarse\) \{\s*\.amb-tip,\s*\.amb-card \{\s*display: none;\s*\}\s*\}/,
    )
    expect(styles.match(/\.amb-card \{\s*display: none;/g)).toHaveLength(1)
    expect(styles).not.toMatch(/\.amb-tip \{\s*display: none;/)
  })
})

describe('a card being read on a phone', () => {
  it('has the width of the screen, and its Close stays in view', () => {
    const own = styles.slice(phones)
    expect(own).toMatch(/\.fate-reader \.court-modal-art \{\s*flex: none;\s*width: 100%;/)
    expect(own).toMatch(/\.court-modal-side > \.ghost,\s*\.draft-reader-actions \{\s*position: sticky;/)
  })

  it('is laid out as before on anything larger', () => {
    const wide = styles.slice(0, phones)
    expect(wide).not.toMatch(/\.court-modal-side[^{}]*\{\s*display: contents/)
    expect(wide).not.toMatch(/\.srcm-body[^{}]*\{[^{}]*column-reverse/)
  })

  it("scrolls a fate's list of cards on anything larger, and all of the window on a phone", () => {
    expect(styles.slice(0, phones)).toMatch(/\.fate-side \{[^{}]*overflow-y: auto;/)
    expect(styles.slice(phones)).toMatch(/\.court-modal-side,\s*\.draft-reader-side \{\s*display: flex;[^{}]*overflow: visible;/)
  })
})
