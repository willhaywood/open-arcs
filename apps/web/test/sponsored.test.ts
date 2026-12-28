/**
 * The Steward kept into Act III on the screen (docs/30 PR L14): the Sponsored token on the ambition
 * track and where else it is told, the questions of Imperial Sponsor and Govern with Authority, the
 * Policy cards that replace the Empire's own, and the two cards its Act II Resolution card carries,
 * Navy Reprisal and Council Insiders.
 *
 * Each is the rules' own state or question, rendered to markup with no browser.
 */

import {
  DOCTRINAL_FAITH,
  FATE_ACTS,
  IMPERIAL_QUORUM,
  TRUST,
  campaignOptions,
  campaignRegistry,
  campaignState,
  empathyProvokes,
  fatesForSeats,
  navyProvokes,
  withCampaignState,
} from '@arcs/campaign'
import type { Policy } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  ResourceSlot,
  advance,
  applyExternal,
  contentsOf,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  recordRulesVersion,
  register,
  startGame,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { policyArt, policyCards } from '../src/campaign-art.js'
import { AmbitionTrack, sponsoredTip } from '../src/components/AmbitionTrack.js'
import { AskModal } from '../src/components/AskModal.js'
import { Board } from '../src/components/Board.js'
import { CardShelf } from '../src/components/CardShelf.js'
import { EmpireSheetBody, sponsorNote } from '../src/components/EmpireSheet.js'
import { EventStopBody } from '../src/components/EventStop.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { surfaceFor } from '../src/surfaces.js'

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
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, label: string): RuleResult => {
  const answer = actions(r).find((a) => a['label'] === label)
  if (answer === undefined) throw new Error(`not offered "${label}", among: ${actions(r).map((a) => a['label']).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/**
 * Act III before its setup, with yellow the Steward: red First Regent, blue and white Outlaws, and
 * the map bare.
 */
function before(campaign: object = {}): GameState {
  const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, { yellow: 'steward' }) }))
  let r = startGame(options, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  return withCampaignState(
    { ...r.state, figures, resources, courtCards, damaged: [], act: 3, chapter: 1, declared: [], lores: {}, outraged: {}, initiativeOrder: SEATS, current: 'red' },
    {
      fates: { red: 'overlord', yellow: 'steward', blue: 'guardian', white: 'judge' },
      objectives: {},
      regents: ['red', 'yellow'],
      firstRegent: 'red',
      policy: 'peace',
      council: 'decided',
      laws: [],
      edicts: [IMPERIAL_QUORUM],
      ...campaign,
    },
  )
}
const setUp = (campaign: object = {}): RuleResult => FATE_ACTS.steward[3]!.setUp(before(campaign), 'yellow', STOP)
/** The same with the setup done, and this Policy on top. */
const table = (campaign: object = {}, policy: Policy = 'peace'): GameState => withCampaignState(setUp().state, { policy, ...campaign })

function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve(color)).filter((f) => parseFigureId(f).piece === piece).slice(0, n)) {
    figures = move(figures, id, Location.system(s))
  }
  return { ...state, figures }
}
function onto(state: GameState, to: string, ...kinds: Resource[]): GameState {
  let resources = state.resources.contents.has(to) ? state.resources : register(state.resources, to)
  for (const r of kinds) resources = move(resources, supplyOf(resources, r)[0]!, to)
  return { ...state, resources }
}
const planetOf = (state: GameState, cluster: number): SystemId =>
  state.board.systems.find((s) => systemInfo(s).cluster === cluster && !systemInfo(s).isGate)!
const declaring = (state: GameState, ...of: string[]): GameState =>
  ({ ...state, declared: of.map((ambition) => ({ ambition, marker: { high: 5, low: 3 } })) }) as unknown as GameState

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
const noop = (): void => {}
const at = (r: RuleResult): { state: GameState; cont: Continue } => ({ state: r.state, cont: r.continue })

describe('the Sponsored token', () => {
  const token = (state: GameState): string => draw(AmbitionTrack, { state })

  it('is in the box of its ambition, with what declaring it brings on hover', () => {
    const state = onto(table({ sponsored: 'Keeper' }), TRUST, 'Fuel', 'Relic')
    expect(token(state)).toContain('aria-label="Sponsored token"')
    expect(token(state)).toContain(sponsoredTip(state, 'Keeper'))
    expect(sponsoredTip(state, 'Keeper')).toMatch(/^Sponsored token: whoever declares Keeper takes 1 of the 2 resources in the Imperial Trust, and gains/)
    expect(sponsoredTip(table({ sponsored: 'Keeper' }), 'Keeper')).toContain('which is empty now')
  })

  it('is in no box while it is on the First Regent tile, or in a game without it', () => {
    expect(token(table())).not.toContain('Sponsored token')
    expect(token(before())).not.toContain('Sponsored token')
  })

  it('stands clear of an Ideal in the same box', () => {
    const place = (state: GameState): string => /<span class="amb-ideal" style="([^"]+)"[^>]*data-tip="Sponsored token/.exec(token(state))![1]!
    const alone = table({ sponsored: 'Keeper' })
    const beside = withCampaignState(alone, { laws: [DOCTRINAL_FAITH], faith: { doctrine: 'Zeal', ideals: { Keeper: 'Zeal' } } })
    expect(place(alone)).not.toContain('left')
    expect(place(beside)).toContain('left:70%')
  })

  it("is told of on the First Regent's standing, on the tile or in a box", () => {
    const boards = (state: GameState): string => draw(PlayerBoards, { state })
    expect(boards(table())).toContain('The Sponsored token is on this tile.')
    expect(boards(table({ sponsored: 'Tycoon' }))).toContain('The Sponsored token is on Tycoon.')
    expect(boards(before())).not.toContain('Sponsored token')
  })
})

describe('Imperial Sponsor, asked', () => {
  const sponsor = (state: GameState): RuleResult => run(state, { type: 'campaign/imperial-sponsor', then: STOP })

  // The flags beside the rows are placed once the track is measured, which a server render never
  // does.
  it('is on the ambition track, and the map says so', () => {
    const r = sponsor(declaring(table({ sponsored: 'Keeper' }), 'Tycoon'))
    expect(surfaceFor(r.continue)).toBe('ambitions')
    expect(plain(draw(Board, at(r)))).toContain('Imperial Sponsor — click an ambition for the token')
  })

  it('then asks for a resource in a window of its own name, with a way out', () => {
    const r = chose(sponsor(onto(onto(table(), ResourceSlot.citySlot('red', 0), 'Fuel'), ResourceSlot.citySlot('red', 1), 'Relic')), 'Sponsor Keeper')
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = draw(AskModal, at(r))
    expect(html).toContain('<span class="da-title">Imperial Sponsor</span>')
    // Offered as the Demand's are, one button to a resource.
    expect(html.match(/>Add your (?:Fuel|Relic)<\/button>/g)).toHaveLength(2)
    expect(html).toContain('<button class="da-ghost">Add nothing</button>')
  })

  it('and what whoever declares the ambition takes, each a tile', () => {
    const state = onto(table({ sponsored: 'Keeper' }), TRUST, 'Fuel', 'Relic')
    const r = run(state, { type: 'campaign/sponsored', faction: 'blue', ambition: 'Keeper', power: 3, then: STOP })
    const html = draw(AskModal, at(r))
    expect(surfaceFor(r.continue)).toBe('modal')
    expect(html).toContain('<span class="da-title">Imperial Sponsor</span>')
    for (const icon of ['fuel', 'relic']) expect(html, icon).toContain(`icon/${icon}.webp`)
  })
})

describe('Govern with Authority', () => {
  it('has its three cards to put on top, none of them on top yet', () => {
    const html = draw(AskModal, at(setUp()))
    expect(html).toContain('<span class="da-title">Govern with Authority</span>')
    for (const n of [24, 25, 26]) expect(html, String(n)).toContain(`f01/f01-${n}.webp`)
    expect(html).not.toContain('empire/aid0')
    expect(html.match(/Put this on top/g)).toHaveLength(3)
  })

  it('replaces the Policy cards wherever they are drawn', () => {
    const [old, now] = [before(), table({}, 'war')]
    expect([policyCards(old), policyCards(now)]).toEqual(['Govern the Imperial Reach', 'Govern with Authority'])
    expect([policyArt(old, 'war'), policyArt(now, 'war')].map((p) => p.split('/').slice(-2).join('/'))).toEqual(['empire/aid03.webp', 'f01/f01-24.webp'])
    const sheet = (state: GameState): string => draw(EmpireSheetBody, { state, onArt: noop, onFate: noop })
    expect(sheet(now)).toContain('f01/f01-24.webp')
    expect(sheet(now)).toContain('The Govern with Authority card on top.')
    // The edict beside them, and where the token is.
    expect(sheet(now)).toContain('f01/f01-23.webp')
    expect(sponsorNote(now)).toContain('The token is on the First Regent tile.')
    expect(sponsorNote(table({ sponsored: 'Empath' }))).toContain('The token is on Empath.')
    expect(sheet(old)).toContain('empire/aid03.webp')
    expect(sheet(old)).not.toContain('f01/f01-23.webp')
  })

  it("says at the Demand's stop whom it falls on", () => {
    const demand = (state: GameState): string => {
      const r = run(state, { type: 'campaign/edicts', then: STOP })
      expect(campaignState(r.state).step?.kind).toBe('edict')
      return plain(draw(EventStopBody, at(r)))
    }
    expect(demand(table())).toContain('each outlaw with a city or their Flagship in a system the Empire controls')
    expect(demand(before())).not.toContain('each outlaw with a city')
  })

  it("asks for War's second resource by tiles, a tile to a type", () => {
    const state = table({}, 'war')
    const r = run(state, { type: 'campaign/provide', faction: 'red', to: ['red', 'yellow'], then: STOP })
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = draw(AskModal, at(r))
    expect(html).toContain('<span class="da-title">Distribute Arms</span>')
    expect(html.match(/class="am-tile"/g)).toHaveLength(5)
  })

  it('counts the four ships of Escalation on the map', () => {
    const s = planetOf(table(), 2)
    const hint = (state: GameState): string => {
      const cont = { kind: 'ask', faction: 'red', prompt: '', actions: [{ type: 'campaign/requisition', faction: 'red', system: s, then: STOP }] }
      return plain(draw(Board, { state, cont }))
    }
    expect(hint(table({}, 'escalation'))).toContain('click a system to place 4 Imperial ships')
    expect(hint(before())).toContain('click a system to place 2 Imperial ships')
  })
})

describe('Navy Reprisal, secured', () => {
  /** Red an Outlaw with a ship beside an Imperial one in cluster 2, and Imperial ships in 3 too. */
  function secured(campaign: object = {}): RuleResult {
    const base = table({ regents: ['yellow'], firstRegent: 'yellow', ...campaign })
    const [a, b] = [planetOf(base, 2), planetOf(base, 3)]
    return run(put(put(put(base, 'empire', 'Ship', a), 'red', 'Ship', a), 'empire', 'Ship', b), { type: 'campaign/navy', faction: 'red', then: STOP })
  }
  const lit = (html: string): number => (html.match(/class="sys-target"/g) ?? []).length
  const inCluster = (state: GameState, ...clusters: number[]): number =>
    state.board.systems.filter((s) => clusters.includes(systemInfo(s).cluster)).length

  it('asks which of the two on the hint bar, with nothing on the map to click', () => {
    const r = secured()
    expect(surfaceFor(r.continue)).toBe('map')
    const html = draw(Board, at(r))
    for (const text of ['Navy Reprisal — choose what to do with it', 'Resolve its Crisis in a cluster', 'Hit all the Imperial ships in a cluster', 'Do neither']) {
      expect(plain(html), text).toContain(text)
    }
    expect(lit(html)).toBe(0)
  })

  it('then lights the clusters, says which it is, and goes back', () => {
    const crisis = chose(secured(), 'Resolve its Crisis in a cluster')
    const html = draw(Board, at(crisis))
    expect(plain(html)).toContain('Navy Reprisal — click a cluster for its Crisis')
    expect(plain(html)).toContain('Back')
    expect(lit(html)).toBe(inCluster(crisis.state, 2))
    const hit = chose(secured(), 'Hit all the Imperial ships in a cluster')
    const other = draw(Board, at(hit))
    expect(plain(other)).toContain('Navy Reprisal — click a cluster to hit its Imperial ships')
    expect(plain(other)).not.toContain('Outrage in')
    expect(lit(other)).toBe(inCluster(hit.state, 2, 3))
  })

  it('warns of the Outrage that hits would provoke', () => {
    const base = table()
    const s = planetOf(base, 2)
    const { resource } = systemInfo(s) as unknown as { resource: Resource }
    const lawful = onto(table({ regents: ['yellow'], firstRegent: 'yellow', laws: ['f14-06'] }), ResourceSlot.citySlot('red', 0), resource)
    const state = put(lawful, 'empire', 'Ship', s)
    expect(navyProvokes(state, 'red', s)).toBe(empathyProvokes(state, 'red', s))
    expect(navyProvokes(state, 'red', planetOf(base, 3))).toBeUndefined()
  })
})

describe('Council Insiders', () => {
  it('shows the Imperial Council to flip, with a way to leave it', () => {
    const state = table()
    const flip: Action = { type: 'campaign/insiders-flip', faction: 'red', slot: 0, then: STOP, label: 'Flip the Imperial Council to In Session' }
    const cont = { kind: 'ask', faction: 'red', prompt: 'Council Insiders', actions: [flip, { type: 'action/skip', faction: 'red', then: STOP, label: 'Leave it Decided' }] } as Continue
    expect(surfaceFor(cont)).toBe('shelf')
    const html = draw(CardShelf, { state, cont })
    expect(html).toContain('<span class="da-title">Council Insiders</span>')
    expect(html).toContain('title="Flip the Imperial Council to In Session"')
    expect(html).toContain('empire/aid01b.webp')
    expect(plain(html)).toContain('Leave it Decided')
  })
})
