/**
 * The notices over the map, the chapter's end and the Summit's table on a phone (docs/10 section
 * 2ca): each was made for a wide window, and ran past a phone's edges or cut a player's name.
 *
 * The styles are checked as text because vitest has no layout.
 */
import { readFileSync } from 'node:fs'

import { describe, expect, it } from 'vitest'

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')
const styles = read('../src/styles.css')
const phones = styles.slice(styles.indexOf('/* --- phones ---'))
const wide = styles.slice(0, styles.indexOf('/* --- phones ---'))

/** The declarations of the first rule of `css` for exactly `selector`. */
function rule(css: string, selector: string): string {
  const at = css.search(new RegExp(`(^|\\n)\\s*${selector.replace(/[.>]/g, '\\$&')} \\{`))
  expect(at, selector).toBeGreaterThan(-1)
  return css.slice(css.indexOf('{', at) + 1, css.indexOf('}', at))
}

describe('the notices over the map', () => {
  it('are as wide as the map at most, whatever they say', () => {
    for (const name of ['fate', 'takeback']) {
      const box = rule(wide, `.${name}-callouts`)
      // From one side to the other: set from the middle, a box has half the width, or none at all.
      expect(box).toMatch(/inset: (10px 8px auto|auto 8px 12px);/)
      expect(box).not.toContain('translate')
      expect(rule(wide, `.${name}-callout`)).not.toContain('nowrap')
    }
  })

  it('have what an objective moved for under who moved it where one line is too short', () => {
    expect(rule(wide, '.fate-callout')).toContain('flex-wrap: wrap;')
    // Each number stays beside the words it belongs to.
    const parts = read('../src/components/FateCallout.tsx').split('className="fate-callout-part"').slice(1)
    expect(parts.map((p) => [...p.matchAll(/className="fate-callout-(\w+)"/g)].map((m) => m[1]))).toEqual([
      ['who', 'by'],
      ['why', 'left'],
    ])
  })

  it('lie over the map on a phone, where the cell they are in has no box', () => {
    expect(phones).toMatch(/\.board-cell,\s*\.board \{\s*display: contents;/)
    expect(phones).toMatch(/\.fate-callouts,\s*\.takeback-callouts \{\s*grid-area: map;/)
  })
})

describe("the chapter's end", () => {
  it('has its title under the art on a phone held upright', () => {
    const upright = phones.slice(phones.indexOf("/* The chapter's end: the title"))
    expect(rule(upright, '.il-head')).toContain('flex-wrap: wrap;')
    expect(rule(upright, '.il-head > div')).toMatch(/order: 1;\s*flex-basis: 100%;/)
  })

  it('has who scored under the ambition where there is no room for them side by side', () => {
    const narrow = styles.slice(styles.indexOf('/* With no room for all three, who scored goes under'))
    expect(narrow).toMatch(/^[^@]*@media \(max-width: 900px\) \{/)
    expect(narrow).toMatch(/\.il-awards,\s*\.il-grand-players \{\s*grid-area: 2 \/ 1 \/ auto \/ -1;/)
  })

  it('wraps what a player had, and does not run it under the markers', () => {
    const narrow = styles.slice(styles.indexOf('/* With no room for all three, who scored goes under'))
    expect(rule(narrow, '.il-ambition-row')).toContain('minmax(min-content, 1fr) auto;')
    expect(rule(wide, '.il-holding')).toContain('flex-wrap: wrap;')
  })

  it("keeps an objective's marker with its numbers, under a name too long for them", () => {
    expect(rule(wide, '.il-power-cell')).toContain('flex-wrap: wrap;')
    expect(rule(wide, '.il-objective-left')).toContain('white-space: nowrap;')
    const strip = read('../src/components/ChapterInterlude.tsx').split('function ObjectiveStrip')[1]!
    const left = strip.split('className="il-objective-left"')[1]!
    expect(left).toMatch(/^>\s*<img className="il-objective-mark"[^>]*>\s*<span className="il-power-nums">/)
  })
})

describe("the Summit's table", () => {
  it("puts what does not fit beside a player's name under it, and cuts no name", () => {
    expect(rule(wide, '.sm-seat-who')).toContain('flex-wrap: wrap;')
    expect(rule(wide, '.sm-side-head')).toContain('flex-wrap: wrap;')
  })
})
