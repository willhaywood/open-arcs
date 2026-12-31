/**
 * The fate reader's acts: a step for each act a fate is played in, and that act's cards by when they
 * come. What the lists say of an act's end is held to what the game does then, by the Resolution card
 * it applies.
 */

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  ACT_TWO_FATES,
  CLUES_TO_THE_PORTAL,
  FATE,
  FATES,
  FATE_ACTS,
  FATE_SETS,
  FOUNDER_OF_THE_COMMONWEALTH,
  JUDGES_CHOSEN,
  LORD_TITLES,
  MEMBER_TITLES,
  MONOPOLIES,
  WAR_PROFITEERING,
  actDrawnFor,
  campaignOptions,
  campaignState,
  fateInfo,
  fatesForSeats,
  resolutionCard,
  withCampaignState,
} from '@arcs/campaign'
import type { Act, FateId } from '@arcs/campaign'
import { PIRATE_SMUGGLERS, PLANET_HAMMER, RULES_VERSION, applyExternal, startGame } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import React, { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'

import { FateReaderBody, fateFaces } from '../src/components/FateReader.js'
import { comes, fateSheet, startsFrom } from '../src/fates.js'
import { gameRegistry } from '../src/registry.js'

;(globalThis as Record<string, unknown>)['React'] = React

const FOUR: FactionId[] = ['red', 'yellow', 'blue', 'white']
const ALL = Object.keys(FATE) as FateId[]
const ACTS = [1, 2, 3] as const
/** The acts each fate is played in. */
const acts = (fate: FateId): Act[] => ACTS.filter((act) => act >= actDrawnFor(fate))
const everyAct = ALL.flatMap((fate) => acts(fate).map((act) => ({ fate, act })))

let base: GameState
beforeAll(() => {
  const registry = gameRegistry()
  let r = startGame(campaignOptions({ factions: FOUR, seed: 5, fates: fatesForSeats(FOUR, { yellow: 'steward' }) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  base = { ...r.state, rulesVersion: RULES_VERSION }
})

/** Yellow with a fate, in an act, and so far to go. */
const playing = (fate: FateId, act: Act, left = 3): GameState =>
  withCampaignState(
    { ...base, act },
    {
      fates: { ...campaignState(base).fates, yellow: fate },
      objectives: startsFrom(fate, act) === undefined ? {} : { yellow: left },
    },
  )

const noop = (): void => {}
const draw = (props: object): string =>
  renderToStaticMarkup(
    createElement(FateReaderBody, { fate: 'steward', face: 'objective', onFace: noop, onClose: noop, ...props }),
  ).replaceAll('&#x27;', "'").replaceAll('&amp;', '&')
const inGame = (fate: FateId, played: Act, act?: Act): string =>
  draw({ fate, sheet: fateSheet(playing(fate, played), 'yellow'), ...(act === undefined ? {} : { act }) })

/** The path's steps, each as its class and its lines. */
const steps = (html: string): string[][] =>
  [...html.matchAll(/<button type="button" class="fate-step([^"]*)" aria-pressed="(\w+)">(.*?)<\/button>/g)].map((m) => [
    m[1]!.trim(),
    ...m[3]!.split(/<[^>]+>/).filter((text) => text !== ''),
  ])
/** A list of the window by its heading: its lines, each with what is beside the name. */
const list = (html: string, head: string): string[] => {
  const part = html.split('<div class="cm-agents-head">').slice(1).find((p) => p.startsWith(head)) ?? ''
  return [...part.matchAll(/<button[^>]*class="fate-row[^>]*><span>([^<]*)<\/span>(?:<em[^>]*>([^<]*)<\/em>)?/g)].map((m) =>
    m[2] === undefined ? m[1]! : `${m[1]}: ${m[2]}`,
  )
}

describe('the acts of a fate', () => {
  it('has a step for each act the fate is played in, and none for a fate of Act III alone', () => {
    for (const fate of ALL) {
      const found = steps(draw({ fate, act: actDrawnFor(fate) }))
      const expected = acts(fate)
      expect(found.map((s) => s[1]), fate).toEqual(expected.length === 1 ? [] : expected.map((a) => `Act ${'I'.repeat(a)}`))
      for (const [i, step] of found.entries()) expect(step[2], fate).toBe(fateInfo(fate, expected[i]!).objective)
    }
    expect([FATE_SETS.A, FATE_SETS.B, FATE_SETS.C].map((set) => steps(draw({ fate: set[0], act: 3 })).length)).toEqual([3, 2, 0])
  })

  it('says how each act stands: completed, being played, or still to come', () => {
    expect(steps(inGame('steward', 2))).toEqual([
      ['past', 'Act I', '✓ completed', 'Consolidate Your Imperial Power'],
      ['now on', 'Act II', 'now', 'Expand the Empire', '3 to go, from 22'],
      ['next', 'Act III', 'if kept', 'Entrench the Empire in the Reach', '2 grand ambitions'],
    ])
    // Reading another act changes what is open, and nothing of how they stand.
    expect(steps(inGame('steward', 2, 1)).map(([state]) => state)).toEqual(['past on', 'now', 'next'])
    expect(steps(inGame('steward', 3)).map((s) => s.at(-1))).toEqual([
      'Consolidate Your Imperial Power',
      'Expand the Empire',
      '1 of 2 grand ambitions now',
    ])
    // An act to come starts where it does for this many players.
    expect(steps(inGame('founder', 1))[1]!.at(-1)).toBe(`${startsFrom('founder', 2)![4]} to go`)
  })

  it('says nothing of how they stand outside a game, and has every start', () => {
    expect(steps(draw({ fate: 'steward' }))).toEqual([
      ['on', 'Act I', 'Consolidate Your Imperial Power', '20 / 17 / 14 to go, for 2 / 3 / 4 players'],
      ['', 'Act II', 'Expand the Empire', '22 to go'],
      ['', 'Act III', 'Entrench the Empire in the Reach', '2 grand ambitions'],
    ])
  })

  it('says how the act went once its Resolution card has, and not for the fate chosen after it', () => {
    const ended = (completed: boolean, fate: FateId = 'steward'): string[] => {
      const state = withCampaignState(playing(fate, 1, completed ? 0 : 3), {
        resolutions: { yellow: [{ act: 1, fate: 'steward', completed, short: 3, powerLost: 3, steps: [], applied: true }] },
      })
      return steps(draw({ fate, act: actDrawnFor(fate), sheet: fateSheet(state, 'yellow') })).map((s) => s[0]!)
    }
    expect(ended(true)).toEqual(['past on', 'next', 'next'])
    expect(ended(false)).toEqual(['failed on', '', ''])
    expect(ended(false, 'pirate')).toEqual(['on', ''])
  })

  it('has the name, how far to go and what moves it in the lists too, where the path has no room for them', () => {
    const html = inGame('judge', 3)
    expect(html).toContain('<span class="fate-objective-name">Balance the Reach</span>')
    expect(html).toContain(`<b>3 to go, from ${startsFrom('judge', 3)![4]}</b>`)
    expect(html).toContain('Moves the marker')
    expect(html).toContain('<li>1 for each ambition scored with players tied for first in it</li>')
    expect(html).toContain('At 0 with at least 1 Power, it wins the campaign')
    expect(inGame('steward', 2, 1)).toContain('<b>completed</b>')
    expect(draw({ fate: 'steward', act: 1 })).toContain('Only while First Regent.')
    expect(draw({ fate: 'warden', act: 2 })).toContain('At the end of each chapter.')
    // A fate kept into Act III has no marker.
    const kept = inGame('steward', 3)
    expect(kept).toContain('<div class="cm-agents-head">Grand ambitions</div>')
    expect(kept).not.toContain('Moves the marker')
    expect(kept).not.toContain('Objective marker')
  })

  it('says how the table stands of the act being played, and of no other', () => {
    expect(inGame('judge', 3)).toContain('fate-now')
    expect(inGame('steward', 1)).toContain('<span class="fate-standing">First Regent</span>')
    expect(inGame('steward', 1, 2)).not.toContain('fate-standing')
    expect(inGame('steward', 3)).toContain('Now: ')
    expect(inGame('steward', 2, 3)).not.toContain('Now: ')
  })
})

describe("an act's cards", () => {
  it('are each in the window once by its key, and all of them drawn', () => {
    for (const { fate, act } of everyAct) {
      const faces = fateFaces(fate, undefined, act)
      const where = `${fate} in Act ${act}`
      expect(new Set(faces.map((f) => f.key)).size, where).toBe(faces.length)
      const info = fateInfo(fate, act)
      const named = [info.abilities, info.laws, info.titles, info.edicts, info.summits, info.shared, info.gained, info.toCourt]
      const own = [...info.cards, ...named.flatMap((cards) => cards?.map((c) => c.id) ?? [])]
      const listed = faces.filter((f) => f.group !== 'own' && f.group !== 'before').map((f) => f.key)
      expect(listed, where).toEqual(expect.arrayContaining(own))
      const html = draw({ fate, act })
      for (const face of faces) expect(html, `${where}: ${face.label}`).toMatch(new RegExp(`<span>${face.label.replace(/[()]/g, '.')}( ×\\d)?</span>`))
    }
  })

  it('come at the setup, in play or at the end of the act, by the words of when', () => {
    expect(comes(undefined)).toBe('setup')
    expect(comes('at the setup of Act III, on top of the deck')).toBe('setup')
    expect(comes('with the sixth Hammer Fragment')).toBe('during')
    expect(comes('at the end of Act I, with the objective complete')).toBe('completed')
    expect(comes('from the end of Act II, with the objective failed, in place of Set Doctrine')).toBe('failed')
    expect(comes('at the end of Act I, with the objective complete, or failed while its Golem is in play')).toBe('either')
    expect(comes('at the end of Act I if the objective is complete, and into the Court deck if not')).toBe('either')
    expect(comes('at the end of Act II')).toBe('either')
  })

  it('at the end of the act are the ones the game brings then, completed or failed', () => {
    let compared = 0
    for (const { fate, act } of everyAct) {
      if (act === 3) continue
      const faces = fateFaces(fate, undefined, act)
      for (const completed of [true, false]) {
        const where = `${fate} in Act ${act}, ${completed ? 'completed' : 'failed'}`
        const resolve = FATE_ACTS[fate][act]!.resolve!
        const brought = resolve(playing(fate, act, completed ? 0 : 3), 'yellow', completed).flatMap((e) => {
          if (e.kind === 'gain') return [e.card]
          if (e.kind === 'law' || e.kind === 'edict') return e.on ? [e.id] : []
          return e.kind === 'to-court-deck' || (e.kind === 'custom' && !/^(scrap|return|spend|no )/.test(e.text)) ? e.cards : []
        })
        const listed = faces.filter((f) => f.group === (completed ? 'completed' : 'failed') || f.group === 'either')
        // The cards the player had from the setup are not new, whatever becomes of them.
        const new_ = brought.filter((id) => /^f\d/.test(id) && !faces.some((f) => f.key === id && f.group === 'setup'))
        expect(listed.map((f) => f.key), where).toEqual(expect.arrayContaining(new_))
        // And what is listed comes, but where the card asks something this table does not have.
        const asks = (note: string | undefined): boolean => /failed while|for The Young Light/.test(note ?? '')
        expect(new_, where).toEqual(expect.arrayContaining(listed.filter((f) => !asks(f.note)).map((f) => f.key)))
        compared += new_.length
      }
    }
    expect(compared).toBeGreaterThan(100)
  })

  it('are listed under when they come, with a card of several copies on one line', () => {
    const html = inGame('steward', 1)
    expect(list(html, 'From the setup')).toEqual(['Imperial Authority: held by yellow', 'Dealmakers: held by yellow'])
    expect(list(html, 'If completed')).toEqual(['Imperial Protectors: law', 'Council Intrigue', 'Tax Collectors', 'Hunter Squads'])
    expect(list(html, 'If failed')).toEqual(['Empire Falls', 'Lesser Regent ×2'])
    expect(html).not.toContain('Still in play from before')
    expect(html).not.toContain('During the act')
    // Before a game, the kind of card it is.
    expect(list(draw({ fate: 'steward' }), 'From the setup')).toEqual(['Imperial Authority: lore', 'Dealmakers: Guild card'])
    expect(list(draw({ fate: 'planet-breaker', act: 2 }), 'During the act').slice(0, 2)).toEqual([
      'Planet Hammer: with the sixth Hammer Fragment',
      'Forgeworld Refugees: when a Material planet is broken',
    ])
    const third = inGame('caretaker', 3)
    expect(list(third, 'From the setup')).toEqual(['Golems Sate Their Appetite: edict'])
    expect(list(third, 'Still in play from before')).toContain('Golem Actions: law')
    // Act III has no Resolution card.
    expect(third).not.toContain('If completed')
    expect(third).not.toContain('>Resolution<')
  })

  it('say once what a card asks besides an objective failed', () => {
    const outcome = (fate: FateId, act: Act): string => draw({ fate, act }).split('fate-outcome failed')[1]!
    // Once in all, so not over the same cards with the objective completed.
    expect(draw({ fate: 'caretaker', act: 1 }).match(/only while its Golem is in play/g)).toHaveLength(1)
    expect(outcome('caretaker', 1).match(/only while its Golem is in play/g)).toHaveLength(1)
    const magnate = outcome('magnate', 2)
    expect(magnate.match(/only while nobody has its Monopoly/g)).toHaveLength(1)
    // The Extortions ask nothing, and are over the Cartels.
    expect(magnate.indexOf('Extortion ×2')).toBeLessThan(magnate.indexOf('only while'))
    expect(outcome('steward', 1)).not.toContain('only while')
    expect(outcome('pathfinder', 2)).not.toContain('no new cards')
    expect(draw({ fate: 'pacifist', act: 2 })).toMatch(/If completed.*?no new cards.*If failed/)
  })

  it('have the Pirate Smugglers on both sides, theirs or into the Court', () => {
    expect(fateFaces('pirate', undefined, 2).find((f) => f.key === PIRATE_SMUGGLERS)!.group).toBe('either')
    const html = draw({ fate: 'pirate', act: 2 })
    expect(list(html, 'If completed')).toEqual(['Pirate Smugglers: yours'])
    expect(list(html, 'If failed')).toEqual(['Pirate Smugglers', 'Call to Action', 'Silver Tongues'])
  })

  it('fade on the side an act did not take, once it has ended', () => {
    const faded = (html: string): string[] => [...html.matchAll(/fate-outcome (\w+) faded/g)].map((m) => m[1]!)
    expect(faded(inGame('steward', 1))).toEqual([])
    expect(faded(inGame('steward', 2, 1))).toEqual(['failed'])
    expect(faded(inGame('steward', 2, 2))).toEqual([])
    expect(faded(draw({ fate: 'steward' }))).toEqual([])
  })

  it('are said in full when open, which the list has a word or two of', () => {
    expect(draw({ fate: 'planet-breaker', act: 2, face: PLANET_HAMMER })).toContain('Planet Hammer: gained with the sixth Hammer Fragment</div>')
    const title = Object.values(LORD_TITLES)[0]!
    expect(draw({ fate: 'warden', act: 2, face: title.id })).toContain(
      `${title.name}: held by the player whose city has the Seat of its cluster</div>`,
    )
    // The copies of a card are one line, which is on for either.
    const rows = draw({ fate: 'steward', act: 1, face: 'f01-11' }).match(/class="fate-row on"[^>]*>.*?<\/button>/g)
    expect(rows).toHaveLength(1)
    expect(rows![0]).toContain('Lesser Regent ×2')
  })
})

describe('the Resolution card', () => {
  it("is one of the act's own cards for each act that ends with one", () => {
    for (const { fate, act } of everyAct) {
      const own = fateFaces(fate, undefined, act).filter((f) => f.group === 'own')
      expect(own.map((f) => f.label), `${fate} in Act ${act}`).toEqual(
        act === 3 ? ['Objective', 'Setup', 'Fate card'] : ['Objective', 'Setup', 'Resolution', 'Fate card'],
      )
      const id = resolutionCard(fate, act)
      expect(id === undefined, `${fate} in Act ${act}`).toBe(act === 3)
      if (id !== undefined) expect(own[2]!.art).toContain(`/${id.slice(0, 3)}/${id}.webp`)
    }
    // The cards the sets print it on, Act I's before Act II's.
    expect(FATES.map((fate) => resolutionCard(fate, 1))).toEqual(
      ['f01-04', 'f02-03', 'f03-03', 'f04-04', 'f05-07', 'f06-04', 'f07-04', 'f08-15'],
    )
    expect([...FATES, ...ACT_TWO_FATES].map((fate) => resolutionCard(fate, 2))).toEqual([
      ...['f01-14', 'f02-23', 'f03-21', 'f04-15', 'f05-16', 'f06-18', 'f07-14', 'f08-24'],
      ...['f09-04', 'f10-05', 'f11-10', 'f12-04', 'f13-03', 'f14-04', 'f15-04', 'f16-11'],
    ])
    expect(ACT_TWO_FATES.map((fate) => resolutionCard(fate, 1))).toEqual(ACT_TWO_FATES.map(() => undefined))
  })
})

describe('what opens the reader on a card', () => {
  it('finds it in the act it names', () => {
    const opens: [FateId, Act, string[]][] = [
      ['warden', 2, Object.values(LORD_TITLES).map((t) => t.id)],
      ['judge', 3, [JUDGES_CHOSEN]],
      ['magnate', 2, [...MONOPOLIES.map((m) => m.id), WAR_PROFITEERING]],
      ['founder', 2, [FOUNDER_OF_THE_COMMONWEALTH, MEMBER_TITLES[0]!]],
      ['pathfinder', 2, [CLUES_TO_THE_PORTAL]],
    ]
    for (const [fate, act, ids] of opens) for (const id of ids) expect(draw({ fate, act, face: id }), id).toContain(`/${id}.webp" alt=`)
  })
})

const styles = readFileSync(join(import.meta.dirname, '../src/styles.css'), 'utf8')

describe('the reader, opened from the end of an act', () => {
  it('is over that screen, and under the top bar', () => {
    const layer = (rule: string): number => {
      const from = styles.indexOf(`\n${rule} {`)
      expect(from, rule).toBeGreaterThan(-1)
      return Number(/z-index: (\d+);/.exec(styles.slice(from, styles.indexOf('}', from)))![1])
    }
    const reader = layer('.court-modal:has(> .fate-window)')
    expect(reader).toBeGreaterThan(layer('.draft.interlude'))
    expect(reader).toBeLessThan(layer('.topbar'))
    expect(reader).toBeLessThan(layer('.secret-cover'))
  })
})

describe('the reader on a phone', () => {
  const phones = styles.indexOf('/* --- phones ---')
  const wide = styles.slice(0, phones)
  const phone = styles.slice(phones)

  it('has only the act and how it went on the path, and the objective under it', () => {
    expect(phone).toMatch(/\.fate-step-objective,\s*\.fate-step-left \{\s*display: none;/)
    expect(phone).toMatch(/\.fate-window:not\(\.one-act\) \.fate-objective,\s*\.fate-window \.fate-objective \{\s*display: flex;/)
    expect(wide).toMatch(/\.fate-window:not\(\.one-act\) \.fate-objective \{\s*display: none;/)
  })

  it('scrolls as one under its name and Close, and on anything larger scrolls the lists alone', () => {
    expect(phone).toMatch(/\.fate-window > \.fate-head \{\s*position: sticky;/)
    expect(phone).toMatch(/\.fate-body,\s*\.fate-cards \{\s*display: contents;/)
    expect(wide).toMatch(/\.fate-cards \{[^{}]*overflow-y: auto;/)
    expect(wide).toMatch(/\.fate-window \.fate-note \{\s*position: sticky;/)
  })
})
