/**
 * The Caretaker kept into Act III on the screen (docs/30 PR L10): the two questions at a chapter's
 * end, drawn as the cards and the Golems; the chapter's report, which waits for the answers; Golems
 * Sate Their Appetite; and Golem Worship's Crisis, on the map and on a Flagship board.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { FATE_ACTS, HEARTH, campaignOptions, campaignRegistry, fatesForSeats, golemToken, golemsHeld, withCampaignState } from '@arcs/campaign'
import {
  CLAIMS_OF_NOBILITY,
  CourtPile,
  GATE_PORTS,
  GOLEM_HEARTH,
  Location,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  move,
  parseFigureId,
  place,
  recordRulesVersion,
  startGame,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { ScoringWatch, chapterFollows, scoringOpen } from '../src/chapter-report.js'
import { AskModal } from '../src/components/AskModal.js'
import { Board } from '../src/components/Board.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { flagshipPicks } from '../src/components/FlagshipPanel.js'
import { store } from '../src/store.js'

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  // The board measures itself in a layout effect, which a server render skips and warns of.
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const registry = campaignRegistry()
const SAVES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'saves', 'campaigns')
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const OPTIONS = recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'caretaker' }) }))
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const on = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${actions(r).map((a) => String(a['label'])).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/** Yellow the Caretaker in Act III, a Warrior Awake, a Seeker Sleeping, and these lore cards. */
function table(...lore: string[]): GameState {
  let r = startGame(OPTIONS, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const before = withCampaignState(
    { ...r.state, figures, courtCards, act: 3, chapter: 1, declared: [], lores: { yellow: [GOLEM_HEARTH, ...lore] }, initiativeOrder: SEATS, current: 'red' },
    // The others have fates with no grand ambitions, whose Power would be beside the tested.
    {
      fates: { red: 'overlord', yellow: 'caretaker', blue: 'guardian', white: 'judge' },
      objectives: {},
      regents: [],
      firstRegent: undefined,
      council: 'decided',
      awakeGolems: [golemToken('warrior')],
    },
  )
  const { state } = FATE_ACTS.caretaker[3]!.setUp(before, 'yellow', STOP)
  const resources = move(move(state.resources, golemToken('warrior'), HEARTH), golemToken('seeker'), ResourceSlot.citySlot('yellow', 0))
  return { ...state, resources }
}
const asking = (state: GameState): RuleResult => ({ state, continue: { kind: 'ask', faction: 'red', actions: [] } })
const score = (state: GameState): RuleResult => advance(state, { type: 'ambition/score' }, registry)
const LORE = 'Scrap Gate Ports'
const GOLEM = 'Scrap a Sleeping Golem in your 3-key slot'

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
const modal = (r: RuleResult): string => draw(AskModal, { state: r.state, cont: r.continue })

describe('the two questions at the end of a chapter', () => {
  it('draw the lore cards, each to be scrapped, with the way out at the foot', () => {
    const html = modal(score(table(GATE_PORTS, CLAIMS_OF_NOBILITY)))
    expect(plain(html)).toContain('Consume Dangerous Lore')
    expect(plain(html)).toContain('Chapter 1 pays 2 Power for one grand ambition, and 4 for both')
    expect(html.match(/class="am-act"[^>]*>Scrap it</g)).toHaveLength(2)
    for (const name of ['Gate Ports', 'Claims of Nobility']) expect(html).toContain(`alt="${name}"`)
    expect(html).not.toContain('alt="Golem Hearth"')
    expect(html).toMatch(/class="da-ghost">Scrap no lore card</)
  })

  it('draw each Golem as the table sees it: an Awake one by its face, a Sleeping one by its back', () => {
    const asked = on(score(table(GATE_PORTS)), LORE)
    const html = modal(asked)
    expect(plain(html)).toContain('Silence the Golems')
    expect(html).toContain('golem-warrior.webp')
    expect(html).toContain('golem-sleep.webp')
    expect(html).not.toContain('golem-seeker.webp')
    expect(plain(html)).toContain(GOLEM)
    expect(html).toMatch(/class="da-ghost">Scrap no Golem</)
  })
})

describe("the chapter's report, with a question in the scoring", () => {
  it('waits for the last answer, and has what the answers paid', () => {
    const watch = new ScoringWatch()
    const before = asking(table(GATE_PORTS))
    const first = score(before.state)
    expect([scoringOpen(before), scoringOpen(first)]).toEqual([false, true])
    expect(watch.step(before, first)).toBeNull()
    const second = on(first, LORE)
    expect(watch.step(first, second)).toBeNull()
    const third = on(second, GOLEM)
    const told = watch.step(second, third)!
    expect(told.from).toBe(before.state)
    expect(told.report.chapter).toBe(1)
    expect(told.report.power.find((p) => p.faction === 'yellow')).toEqual({ faction: 'yellow', before: 0, after: 4 })
    expect(told.report.grand.map(({ fate, power, tests }) => [fate, power, tests.map((t) => t.met)])).toEqual([['Caretaker', 4, [true, true]]])
    expect(chapterFollows(told.from, third)).toBe(true)
    // Once: the step after it has nothing to tell.
    expect(watch.step(third, third)).toBeNull()
  })

  it('is told at the scoring itself with no question', () => {
    const bare = asking({ ...table(), lores: {} })
    let state = bare.state
    for (const g of golemsHeld(state, 'yellow')) state = { ...state, resources: move(state.resources, g, ResourceSlot.citySlot('blue', 0)) }
    const done = score(state)
    expect(scoringOpen(done)).toBe(false)
    expect(new ScoringWatch().step(asking(state), done)?.report.chapter).toBe(1)
  })

  it('opens the chapter screen once, in the store', () => {
    const before = asking(table(GATE_PORTS))
    store.start(OPTIONS)
    const watched = store as unknown as { detectInterlude: (p: RuleResult) => boolean }
    const go = (prev: RuleResult, next: RuleResult): boolean => {
      Object.assign(store, { result: next })
      return watched.detectInterlude(prev)
    }
    const first = score(before.state)
    const second = on(first, LORE)
    expect([go(before, first), store.interlude, go(first, second), store.interlude]).toEqual([false, null, false, null])
    expect(go(second, on(second, 'Scrap no Golem'))).toBe(true)
    const shown = store.interlude
    if (shown?.kind !== 'chapter') throw new Error('the scoring is not shown')
    expect([shown.report.chapter, shown.report.grand[0]!.power]).toEqual([1, 2])
  })

  it('opens it for a game taken up in the middle of the scoring, and again when the last answer is taken back', () => {
    store.load(readFileSync(join(SAVES, 'consume-lore-lore.json'), 'utf8'))
    const answer = (type: string): void => store.apply(actions(store.getSnapshot()!).find((a) => a.type === type)!)
    const shown = (): unknown => (store.interlude?.kind === 'chapter' ? store.interlude.report.grand.find((g) => g.fate === 'Caretaker')?.power : store.interlude)
    expect(store.interlude).toBeNull()
    answer('campaign/consume-lore')
    expect(shown()).toBeNull()
    answer('campaign/silence-golem')
    expect(shown()).toBe(4)
    void store.undo()
    expect(shown()).toBeNull()
    answer('campaign/grand-decline')
    expect(shown()).toBe(2)
  })
})

describe('the cards on the screen', () => {
  const holding = (state: GameState, who: FactionId, ...cards: string[]): GameState => {
    let { courtCards } = state
    for (const c of cards) courtCards = courtCards.at.has(c) ? move(courtCards, c, CourtPile.secured(who)) : place(courtCards, [c], CourtPile.secured(who))
    return { ...state, courtCards }
  }

  it('shows the edict in the rules booklet, and draws the Guild cards it has a player choose from', () => {
    const state = holding(table(), 'yellow', 'bc10', 'bc11')
    expect(draw(EmpireSheetBody, { state, onArt: () => {}, onFate: () => {} })).toContain('Golems Sate Their Appetite')
    const html = modal(advance(state, { type: 'campaign/golems-appetite', then: STOP }, registry))
    expect(plain(html)).toContain('Golems Sate Their Appetite')
    expect(html.match(/class="am-act"[^>]*>Scrap it</g)).toHaveLength(2)
  })

  it('asks for the city to return on the map, and on the Flagship board that has one', () => {
    let state = table()
    const cities = contentsOf(state.figures, Location.reserve('yellow')).filter((id) => parseFigureId(id).piece === 'City')
    for (const [i, s] of (['2-Arrow', '3-Arrow'] as SystemId[]).entries()) state = { ...state, figures: move(state.figures, cities[i]!, Location.system(s)) }
    const asked = advance(state, { type: 'campaign/worship', factions: ['yellow'], then: STOP }, registry)
    const html = draw(Board, { state: asked.state, cont: asked.continue })
    expect(plain(html)).toContain('Golem Worship — click a city to return it to your player board')
    expect(html).toContain('Return your city in 2-Arrow')

    const onBoard: Action = { type: 'campaign/worship-city', faction: 'yellow', figure: cities[2]!, factions: [], then: STOP, label: 'x' }
    const picks = (who: FactionId) => flagshipPicks({ kind: 'ask', faction: 'yellow', actions: [onBoard] }, who)
    expect(picks('yellow')?.returns?.get(cities[2]!)).toBe(onBoard)
    expect(picks('red')).toBeUndefined()
  })
})
