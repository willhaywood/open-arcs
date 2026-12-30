/**
 * The hint bar is out of the map's way (docs/10 section 2d).
 *
 * Where it lands was measured in a browser, over saved games. What is checked here is what that
 * rests on: the slot is in the hand's row and not in the map's cell, the row lets a press through
 * to the hint's buttons, and a phone's hint keeps its own row. The styles are checked as text
 * because vitest has no layout.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const styles = read('../src/styles.css')
const phones = styles.indexOf('/* --- phones ---')

/** The first rule with exactly this selector, in the wide layout. */
function rule(selector: string): string {
  const at = styles.indexOf(`\n${selector} {`)
  expect(at, selector).toBeGreaterThan(-1)
  expect(at, selector).toBeLessThan(phones)
  return styles.slice(at, styles.indexOf('\n}', at))
}

describe('the hint bar', () => {
  it('has its place outside the map, for the player and a watcher alike', () => {
    const app = read('../src/App.tsx')
    const slot = app.indexOf('className="hint-slot"')
    expect(slot).toBeGreaterThan(app.indexOf('<TakeBackCallout'))
    expect(slot).toBeLessThan(app.indexOf('<div className="hand-row">'))
    // Beside the map's cell, not in it, and closed to whoever may not answer.
    expect(app.slice(app.indexOf('<TakeBackCallout'), slot)).toMatch(/<\/div>[\s\S]*<Watching canAct=\{acting\}>\s*<div $/)
    expect(app).toMatch(/<Board [^>]*hintSlot=\{hintSlot\}/)
  })

  it("is in the hand's row, and not laid over anything by position", () => {
    expect(rule('.hint-band')).toContain('grid-area: hand')
    for (const selector of ['.hint-band', '.board-hint']) expect(rule(selector)).not.toMatch(/position: absolute|white-space: nowrap/)
  })

  it("keeps its buttons in reach while a card is raised, which has the hand's row over it", () => {
    expect(rule('.hand-row:has(.hand-card:hover)')).toContain('z-index: 2')
    expect(rule('.hand-row')).toContain('pointer-events: none')
    expect(rule('.hand-card')).toContain('pointer-events: auto')
    expect(rule('.board-hint .hint-out')).toContain('pointer-events: auto')
  })

  it('has a row of its own on a phone, where the fan does not sink for it', () => {
    const phone = styles.slice(phones)
    expect(phone).toMatch(/\.hint-band,\s*\.hint-slot \{\s*display: contents;/)
    expect(phone).toMatch(/\.board-hint \{\s*grid-area: hint;/)
    const sinks = styles.slice(0, styles.indexOf('.board-col:has(.board-hint) .hand {'))
    expect(sinks.slice(sinks.lastIndexOf('@media'))).toMatch(/^@media \(min-width: 921px\) and \(min-height: 501px\)/)
  })
})
