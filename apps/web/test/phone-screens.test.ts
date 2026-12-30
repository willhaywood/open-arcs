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
  const at = css.search(new RegExp(`(^|\\n)\\s*${selector.replace(/[.>()]/g, '\\$&')} \\{`))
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

describe('the windows of a question', () => {
  it('have the six resource slots in a row, sized to the screen', () => {
    expect(rule(phones, '.sb-modal')).toContain('--well: min(60px, calc((100vw - 42px) / 6 - 8px));')
    expect(rule(phones, '.sb-well')).toMatch(/width: var\(--well\);\s*height: var\(--well\);/)
    expect(rule(phones, '.sb-slots')).toContain('flex-wrap: wrap;')
  })

  it("keep the slots' and the Summit's answers in view, for whoever has one to give", () => {
    const foot = rule(phones, '.surfaces:not(.watching) :is(.sb-modal, .summit-modal) .da-actions')
    expect(foot).toMatch(/position: sticky;\s*bottom: -13px;/)
    // It lies over what scrolls under it.
    expect(foot).toMatch(/background: #[0-9a-f]{6};/)
  })

  it("cut no player's name", () => {
    expect(phones).toMatch(/\.da-modal \.am-who,\s*\.da-vs \.da-swatch \{\s*white-space: normal;\s*overflow-wrap: anywhere;/)
    expect(rule(phones, '.am-gift-to')).toContain('grid-column: 1 / -1;')
  })

  it("have a finger's room on a card's magnifier, and on the cross that takes a thing out of a deal", () => {
    // Kept inside the window on the right, where the cross is at its edge and would make it scroll.
    expect(rule(phones, 'button.sm-take::after')).toContain('inset: -4px 0 -4px -20px;')
    expect(phones).toMatch(/\.shelf-read,\s*\.raid-read \{\s*width: 30px;\s*height: 30px;/)
    expect(phones).toMatch(/\.shelf-read::after,\s*\.raid-read::after \{[^}]*inset: -7px;/)
  })
})

describe('the Empire sheet', () => {
  it("lies over the way out of a question's dialog, and keeps its own in view", () => {
    const over = (selector: string): number => Number(/z-index: (\d+)/.exec(rule(phones, selector))![1])
    expect(over('.da-backdrop:has(> .es-modal)')).toBeGreaterThan(over('.dialog-away'))
    // And under the cover on a secret question, as the way out is.
    expect(over('.da-backdrop:has(> .es-modal)')).toBeLessThan(Number(/z-index: (\d+)/.exec(rule(wide, '.secret-cover'))![1]))
    expect(rule(phones, '.es-modal > .da-head')).toContain('position: sticky;')
  })
})

describe('the declare flags', () => {
  it('hold the longest name an ambition has, and stay on the narrowest screen', () => {
    const flag = rule(phones, '.amb-flag')
    expect(flag).toContain('max-width: 106px;')
    expect(flag).toContain('letter-spacing: 0.02em;')
    const lane = Number(/@media \(max-width: 340px\) \{\s*:root \{\s*--lane: (\d+)px;/.exec(phones)![1])
    // At 320px the track is 116px wide and ends 8px from the edge.
    expect(320 - 8 - 116 - lane - 106).toBeGreaterThanOrEqual(0)
  })
})

describe("the Summit's table", () => {
  it("puts what does not fit beside a player's name under it, and cuts no name", () => {
    expect(rule(wide, '.sm-seat-who')).toContain('flex-wrap: wrap;')
    expect(rule(wide, '.sm-side-head')).toContain('flex-wrap: wrap;')
  })
})
