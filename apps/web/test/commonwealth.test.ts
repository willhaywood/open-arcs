/**
 * The kept Founder's Commonwealth on the screens (docs/29 section 9), read off its saves in
 * `saves/campaigns`: the marker's question and the marker on the ambition track, the Court cards an
 * Armistice goes to, what is said before a Member harms a Free building, and the chapter report of an
 * ambition the Members scored as one.
 *
 * Rendered to markup, with no browser.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { ARMISTICES, DOCTRINAL_FAITH, WAR_PROFITEERING, commonwealthOn, membersOf, withCampaignState } from '@arcs/campaign'
import { applyExternal, loadGame, metric } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { buildChapterReport } from '../src/chapter-report.js'
import type { AmbitionResult } from '../src/chapter-report.js'
import { AmbitionTrack, closedAmbitions, commonwealthTip } from '../src/components/AmbitionTrack.js'
import { Battle } from '../src/components/Battle.js'
import { Board } from '../src/components/Board.js'
import { armisticeNote } from '../src/components/CardShelf.js'
import { CommonwealthRow } from '../src/components/ChapterInterlude.js'
import { attachedNote } from '../src/components/CourtPanel.js'
import { shelfParts } from '../src/court-slot.js'
import { gameRegistry } from '../src/registry.js'

// The track positions its tooltips in a layout effect, which a server render warns about and skips.
const quiet = vi.spyOn(console, 'error')
beforeAll(() => {
  quiet.mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return
    process.stderr.write(`${args.map(String).join(' ')}\n`)
  })
})
afterAll(() => quiet.mockRestore())

const registry = gameRegistry()
const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../saves/campaigns')
const load = (key: string): RuleResult => loadGame(readFileSync(join(DIR, `kept-founder-${key}.json`), 'utf8'), registry).result
const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const answer = (r: RuleResult, i = 0): RuleResult => applyExternal(r, actions(r)[i]!, registry)
const html = (el: JSX.Element): string => renderToStaticMarkup(el).replaceAll('&#x27;', "'")
const track = (state: GameState): string => html(createElement(AmbitionTrack, { state }))
const map = (r: RuleResult): string => html(createElement(Board, { state: r.state, cont: r.continue }))

describe('the Commonwealth Ambition marker', () => {
  it('is asked for by its row, with keeping it in the hint, and closes no other row', () => {
    const r = load('mark')
    expect(map(r)).toContain('Commonwealth Ambition — click Tycoon on the track to put the marker there')
    expect(map(r)).toContain('Keep the marker</button>')
    expect(closedAmbitions(r.state, r.continue)).toEqual([])
  })

  it("is in its ambition's box once put there, and says how it stands with the Members as one", () => {
    const before = load('mark').state
    const { state } = answer(load('mark'))
    expect(track(before)).not.toContain('Commonwealth Ambition')
    expect(track(state)).toContain('aria-label="Commonwealth Ambition"')
    const count = (f: FactionId): number => metric(state, f, 'Tycoon')
    const total = state.factions.reduce((n, f) => n + count(f), 0)
    const tip = commonwealthTip(state, 'Tycoon')
    expect(tip).toContain(`The Commonwealth ${total} (${state.factions.map((f) => `${f} ${count(f)}`).join(', ')}).`)
    expect(track(state)).toContain(`data-tip="${tip}"`)
    expect(track(answer(load('mark'), 1).state)).not.toContain('Commonwealth Ambition')
  })

  it('says who it would pay: the Members, a player outside them, or nobody on a tie', () => {
    const { state } = load('beaten')
    expect(commonwealthOn(state)).toBe('Empath')
    expect(commonwealthTip(state, 'Empath')).toMatch(/As it stands, blue wins it from outside the Commonwealth, for twice its \d+ Power\.$/)
    const everyone = withCampaignState(state, { commonwealth: { members: state.factions, marker: 'Empath' } })
    expect(commonwealthTip(everyone, 'Empath')).toMatch(/As it stands, the Commonwealth wins it, and its (\d+) Power is split evenly: \d+ for each Member\.$/)
    const nobody = withCampaignState(state, { commonwealth: { members: [], marker: 'Empath' } })
    expect(commonwealthTip(nobody, 'Empath')).toContain('The Commonwealth 0, with no Members, red ')
    // An ambition without the marker has no words of its own.
    expect(commonwealthTip(state, 'Tycoon')).toBe('')
  })

  it('stands clear of an Ideal and the War Profiteer marker in the same box', () => {
    const { state } = load('score')
    expect(commonwealthOn(state)).toBe('Warlord')
    const full = withCampaignState(state, { laws: [WAR_PROFITEERING, DOCTRINAL_FAITH], faith: { doctrine: 'Zeal', ideals: { Warlord: 'Zeal' } } })
    const places = [...track(full).matchAll(/class="amb-ideal" style="([^"]*)"/g)].map((m) => m[1])
    expect(places).toHaveLength(3)
    expect(new Set(places).size).toBe(3)
  })
})

describe('an Armistice in the Court', () => {
  it('is asked for by the card it goes to, and each agent by the card it moves to', () => {
    for (const key of ['attach', 'move']) {
      const r = load(key)
      const { items, others } = shelfParts(r.state, r.continue)
      expect(items.length, key).toBe(actions(r).filter((a) => a.type.startsWith('campaign/armistice-')).length)
      expect(others, key).toEqual([])
    }
    // Attaching is a choice, and moving the agents is not.
    expect(shelfParts(load('attach').state, load('attach').continue).escape?.['label']).toBe('Attach none')
    expect(shelfParts(load('move').state, load('move').continue).escape).toBeUndefined()
  })

  it('says before a secure that its card captures nobody, and on the card what it does', () => {
    const { state } = load('move')
    const secure = actions(load('move'))[0]!['then'] as Action
    expect(armisticeNote(state, [secure])).toContain('you capture nobody')
    expect(armisticeNote(state, [{ ...secure, type: 'action/ransack' }])).toContain('you capture nobody')
    const other = actions(load('move'))[0]!['slot'] as number
    expect(armisticeNote(state, [{ ...secure, slot: other }])).toBe('')
    for (const id of ARMISTICES) expect(attachedNote(id, 'Armistice')).toContain('Members of the Commonwealth cannot harm each other or Free buildings')
    expect(attachedNote('f13-02', 'Librarians')).toBe('Librarians: whoever secures this card takes it too.')
  })
})

describe('what costs a Member their title is said before they do it', () => {
  it('at the dice of a battle with the Free States, and to a Member alone', () => {
    const r = load('disgrace')
    const window = (state: GameState): string => html(createElement(Battle, { state, cont: r.continue }))
    expect(window(r.state)).toContain('no longer be a Member of the Commonwealth')
    const out = withCampaignState(r.state, { commonwealth: { members: [], marker: undefined } })
    expect(window(out)).not.toContain('no longer be a Member of the Commonwealth')
  })

  it('at a Galactic Rifles volley that may hit one', () => {
    const { state } = load('disgrace')
    const volley = (enemy: string): RuleResult => ({
      state,
      continue: {
        kind: 'ask',
        faction: 'yellow',
        actions: [{ type: 'rifles/roll', faction: 'yellow', from: '1-Gate', at: '1-Arrow', enemy, label: `Fire at ${enemy} in 1-Arrow` }],
      },
    })
    expect(membersOf(state)).toContain('yellow')
    expect(map(volley('free'))).toContain('Firing at a Free building ends your membership')
    // It wraps, or its way out would run under the ambitions beside a narrow map.
    expect(map(volley('free'))).toContain('class="board-hint battle wide"')
    expect(map(volley('blue'))).not.toContain('ends your membership')
  })
})

describe('the chapter report of an ambition with the marker', () => {
  const report = (key: string): AmbitionResult => {
    const r = load(key)
    const marked = commonwealthOn(r.state)!
    return buildChapterReport(r.state, answer(r).state).results.find((x) => x.ambition === marked)!
  }
  const row = (result: AmbitionResult): string => html(createElement(CommonwealthRow, { result: result.commonwealth! })).replace(/<[^>]*>/g, ' ').replace(/ +/g, ' ')

  it('shares what the Commonwealth won among its Members', () => {
    const result = report('score')
    const { commonwealth, awards } = result
    const pot = result.markers.reduce((n, m) => n + m.high + m.low, 0)
    expect(commonwealth).toMatchObject({ outcome: 'won', pot })
    expect(commonwealth!.total).toBe(result.holdings.reduce((n, h) => n + h.value, 0))
    expect(awards).toEqual(['red', 'yellow', 'blue'].map((faction) => ({ faction, place: 'share', power: Math.floor(pot / 3), demoted: false })))
    expect(row(result)).toContain(`The Commonwealth won with ${commonwealth!.total}, and splits ${pot} Power evenly among its Members.`)
  })

  it('gives a player outside it the first place they won, for twice the Power', () => {
    const result = report('beaten')
    expect(result.commonwealth).toMatchObject({ outcome: 'beaten', pot: undefined, ownWin: undefined })
    expect(result.awards).toEqual([{ faction: 'blue', place: 'first', power: 26, demoted: false }])
    expect(row(result)).toContain('A player outside it won, for twice the Power.')
  })

  it('says a tie pays nobody, and who won it by their own count', () => {
    const { state } = load('beaten')
    const said = (...lines: string[]): AmbitionResult =>
      buildChapterReport(state, { ...state, declared: [], log: [...state.log, ...lines] }).results.find((x) => x.ambition === 'Empath')!
    const tied = said("the Commonwealth's Empath was tied, so it pays no power", 'blue won Empath by their own count')
    expect(tied.commonwealth).toMatchObject({ outcome: 'tied', ownWin: 'blue' })
    expect(tied.awards).toEqual([])
    expect(row(tied)).toContain('tied for first, so it pays nobody. blue won it by their own count.')
    expect(said('No one scored Empath').commonwealth?.outcome).toBe('none')
    // A Member an Oath of Peace pays nothing has a share of 0, and so has a player who beats them.
    const oath = said(
      'the Commonwealth won Empath with 5, for 8 power split evenly among 2',
      "red takes no power from the Commonwealth's Empath",
      "yellow gained 4 power from the Commonwealth's Empath",
    )
    expect(oath.awards.map((a) => [a.faction, a.power])).toEqual([['red', 0], ['yellow', 4]])
    expect(said('blue won Empath against the Commonwealth but takes no power').awards).toEqual([{ faction: 'blue', place: 'first', power: 0, demoted: false }])
  })
})
