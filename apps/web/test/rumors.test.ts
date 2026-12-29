/**
 * The Pirate kept into Act III on the screen (docs/30 PR L16): the Rumors on the map as each client
 * may see them, a look at them on one screen, the covers over the Pirate's secrets, the three picks
 * of a planet, Share Rumor, the window that empties the Hoard, and how the last guesses are told.
 *
 * Each is the rules' own state or question, rendered to markup with no browser.
 */

import {
  FATE_ACTS,
  FOR_THE_HAVEN,
  HOARD,
  campaignOptions,
  campaignRegistry,
  fatesForSeats,
  hoardTokens,
  itemsFrom,
  rumorsOf,
  rumorsPlaced,
  withCampaignState,
} from '@arcs/campaign'
import type { Rumor, SummitItem } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  PIRATE_HOARD,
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
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AskModal } from '../src/components/AskModal.js'
import { Board, rumorHint } from '../src/components/Board.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import {
  HavenSecret,
  RumorList,
  RumorLook,
  havenSecretFor,
  havenTold,
  lookers,
  rumorSeen,
  rumorsShown,
} from '../src/components/Rumors.js'
import { SecretCover } from '../src/components/SecretCover.js'
import { SystemFacts } from '../src/components/SystemTip.js'
import { CRISIS_RULE } from '../src/event-step.js'
import { viewFor } from '../src/multiplayer/seat.js'
import type { SeatView } from '../src/multiplayer/seat.js'
import { giftArt, giftPhrase } from '../src/summit.js'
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
const STOP: Action = { type: 'turn/lead-main', faction: 'yellow' }

/** The Haven is the planet of cluster 3 with a Hex, and a False Rumor is on it. */
const RUMORS: readonly Rumor[] = [
  { system: '1-Hex', face: 'false', up: false },
  { system: '3-Arrow', face: 'cluster', up: false },
  { system: '3-Hex', face: 'false', up: false },
  { system: '5-Hex', face: 'symbol', up: false },
]
const HAVEN: SystemId = '3-Hex'

const HOTSEAT: SeatView = { kind: 'hotseat' }
const WATCHING: SeatView = { kind: 'spectator' }
const seat = (faction: FactionId): SeatView => ({ kind: 'seat', faction })

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const run = (state: GameState, action: Action): RuleResult => advance(state, action, registry)
const chose = (r: RuleResult, pick: (a: Action) => boolean): RuleResult => {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${actions(r).map((a) => a['label']).join(' | ')}`)
  return applyExternal(r, answer, registry)
}

/**
 * Act III with the map bare and yellow the Pirate, before their setup, with `on` on their Hoard.
 */
function bare(on: readonly Resource[] = []): GameState {
  const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }))
  let r = startGame(options, registry)
  while (actions(r)[0]?.type === 'campaign/place') r = applyExternal(r, actions(r)[0]!, registry)
  let { figures, resources, courtCards } = r.state
  for (const s of r.state.board.systems) {
    for (const id of [...contentsOf(figures, Location.system(s))]) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  for (const [id, at] of r.state.resources.at) {
    if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  }
  resources = register(resources, HOARD)
  for (const type of on) resources = move(resources, supplyOf(resources, type).at(-1)!, HOARD)
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  return withCampaignState(
    { ...r.state, figures, resources, courtCards, damaged: [], act: 3, chapter: 4, declared: [], lores: { yellow: [PIRATE_HOARD] }, outraged: {}, initiativeOrder: SEATS, current: 'yellow' },
    {
      fates: { red: 'overlord', yellow: 'pirate', blue: 'guardian', white: 'judge' },
      objectives: { red: 12 },
      regents: [],
      firstRegent: undefined,
      laws: [],
      edicts: [],
    },
  )
}
/** The same, set up, with the Rumors as above, or as changed. */
function table(rumors: readonly Rumor[] = RUMORS, on: readonly Resource[] = []): GameState {
  const { state } = FATE_ACTS.pirate[3]!.setUp(bare(on), 'yellow', STOP)
  return withCampaignState(state, { rumors: { ...rumorsOf(state)!, placed: rumors, placing: undefined } })
}
function put(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
  let { figures } = state
  for (const id of contentsOf(figures, Location.reserve(color)).filter((f) => parseFigureId(f).piece === piece).slice(0, n)) {
    figures = move(figures, id, Location.system(s))
  }
  return { ...state, figures }
}
/** What `view` is shown of each Rumor, in the map's order: its face, or "back". */
const shown = (state: GameState, view: SeatView): string[] => rumorsShown(state, view).map((r) => r.face ?? 'back')

const draw = (component: unknown, props: object): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { ...props })).replaceAll('&#x27;', "'")
const plain = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').trim()
const at = (r: RuleResult): { state: GameState; cont: Continue } => ({ state: r.state, cont: r.continue })
const count = (html: string, what: string): number => html.split(what).length - 1
const OVER = { kind: 'over' } as unknown as Continue

describe('the Rumors on the map', () => {
  it('are four backs for one screen and for anyone watching', () => {
    for (const view of [HOTSEAT, WATCHING]) expect(shown(table(), view)).toEqual(['back', 'back', 'back', 'back'])
    const html = draw(Board, { state: table(), cont: OVER })
    expect(count(html, 'figure/rumor.webp')).toBe(4)
    expect(html).not.toMatch(/rumor-correct|rumor-false|class="rumor-seen"/)
    expect(html).toContain('<title>The Rumor at 3-Arrow, face down</title>')
  })

  it("are all the Pirate's to see from their own seat, marked as seen by few", () => {
    expect(shown(table(), seat('yellow'))).toEqual(['false', 'cluster', 'false', 'symbol'])
    const [, cluster] = rumorsShown(table(), seat('yellow'))
    expect(cluster).toMatchObject({ secret: true, title: 'The Rumor at 3-Arrow, face down. Only those who may look see this: True, the Haven is in cluster 3' })
  })

  it('show a Rival the one with their agent on it, and no other', () => {
    const state = put(table(), 'blue', 'Agent', '5-Hex')
    expect(shown(state, seat('blue'))).toEqual(['back', 'back', 'back', 'symbol'])
    expect(shown(state, seat('red'))).toEqual(['back', 'back', 'back', 'back'])
  })

  it('are seen by all once they are face up, with no ring', () => {
    const state = table(RUMORS.map((r) => (r.system === '5-Hex' ? { ...r, up: true } : r)))
    for (const view of [HOTSEAT, WATCHING, seat('red')]) expect(shown(state, view)).toEqual(['back', 'back', 'back', 'symbol'])
    expect(rumorsShown(state, seat('red'))[3]).toEqual({ system: '5-Hex', face: 'symbol', secret: false, title: 'The Rumor at 5-Hex: True, the Haven has the symbol Hex' })
    expect(draw(Board, { state, cont: OVER })).toContain('figure/rumor-correct-symbol.webp')
  })

  it('are in the hover of their system, with whose agents may look', () => {
    const state = put(put(table(), 'blue', 'Agent', '5-Hex'), 'white', 'Agent', '5-Hex')
    const seen = rumorSeen(state, '5-Hex', seat('blue'))!
    expect(seen.says).toBe('True, the Haven has the symbol Hex (face down)')
    expect([...seen.agents].sort()).toEqual(['blue', 'white'])
    expect(rumorSeen(state, '5-Hex', seat('red'))?.says).toBe('Face down')
    expect(rumorSeen(state, '1-Hex', seat('yellow'))?.says).toBe('False Rumor (face down)')
    expect(rumorSeen(state, '2-Hex', seat('yellow'))).toBeUndefined()
    const facts = draw(SystemFacts, { state, system: '5-Hex' })
    expect(plain(facts)).toMatch(/Rumor Face down Seen by$/)
    expect(facts).toMatch(/figure\/b-agent.webp" alt="blue agent"/)
    expect(plain(draw(SystemFacts, { state, system: '1-Hex' }))).not.toContain('Seen by')
  })
})

describe('the Haven', () => {
  const chip = (state: GameState, view: SeatView): string => plain(draw(HavenSecret, { state, view }))

  it('is by the badge of a seat that may look at both True Rumors', () => {
    expect(havenSecretFor(table(), seat('yellow'))).toBe(HAVEN)
    expect(chip(table(), seat('yellow'))).toBe(`Haven ${HAVEN}`)
    const one = put(table(), 'blue', 'Agent', '3-Arrow')
    expect(chip(one, seat('blue'))).toBe('')
    expect(chip(put(one, 'blue', 'Agent', '5-Hex'), seat('blue'))).toBe(`Haven ${HAVEN}`)
  })

  it('is told to nobody else, nor on one screen, and is no secret once the act has shown it', () => {
    for (const view of [HOTSEAT, WATCHING, seat('red'), seat('blue'), seat('white')]) expect(chip(table(), view)).toBe('')
    const { state } = FATE_ACTS.pirate[3]!.setUp(bare(), 'yellow', STOP)
    expect(chip(state, seat('yellow'))).toBe('')
    const told = withCampaignState(table(), { rumors: { ...rumorsOf(table())!, known: HAVEN, guesses: [] } })
    expect(chip(told, seat('yellow'))).toBe('')
  })
})

describe('a look at the Rumors on one screen', () => {
  it('is for the Pirate and each player with an agent on one face down', () => {
    expect(lookers(table())).toEqual(['yellow'])
    expect(lookers(put(table(), 'red', 'Agent', '1-Hex'))).toEqual(['red', 'yellow'])
    expect(plain(draw(RumorLook, { state: table(), view: HOTSEAT }))).toBe('Rumors')
    // In a joined game a seat has the map for it, and with every Rumor up there is nothing to hide.
    for (const view of [seat('yellow'), WATCHING]) expect(draw(RumorLook, { state: table(), view })).toBe('')
    expect(draw(RumorLook, { state: table(RUMORS.map((r) => ({ ...r, up: true }))), view: HOTSEAT })).toBe('')
    expect(draw(RumorLook, { state: bare(), view: HOTSEAT })).toBe('')
  })

  it('lists what that player may see, and the Haven only where they know it', () => {
    const pirate = draw(RumorList, { state: table(), viewer: 'yellow' })
    expect(plain(pirate)).toContain('3-Arrow True, the Haven is in cluster 3')
    expect(plain(pirate)).toContain('1-Hex False Rumor')
    expect(plain(pirate)).toMatch(new RegExp(`Your Haven is ${HAVEN}$`))
    const rival = draw(RumorList, { state: put(table(), 'red', 'Agent', '3-Arrow'), viewer: 'red' })
    expect(plain(rival)).toContain('3-Arrow True, the Haven is in cluster 3')
    expect(count(plain(rival), 'You may not look at this one')).toBe(3)
    expect(count(rival, 'figure/rumor.webp')).toBe(3)
    expect(plain(rival)).not.toContain('Haven is 3-Hex')
  })
})

describe('placing the Rumors', () => {
  const first = (): RuleResult => FATE_ACTS.pirate[3]!.setUp(bare(), 'yellow', STOP)

  it("is the Pirate's to see alone, on the map, behind a cover on one screen", () => {
    const r = first()
    expect(surfaceFor(r.continue)).toBe('map')
    expect(viewFor(r.continue, seat('yellow'))).toBe(r.continue)
    for (const view of [seat('red'), WATCHING]) {
      const seen = viewFor(r.continue, view)
      expect(seen.kind === 'ask' && seen.actions).toEqual([])
      expect(rumorHint(r.state, seen)).toBeNull()
    }
    const cover = draw(SecretCover, { cont: r.continue, view: HOTSEAT })
    expect(cover).toContain('secret-cover opaque')
    expect(plain(cover)).toContain('Pass the screen to yellow . They choose, in secret, the planets for their 4 Rumors')
    expect(plain(cover)).toContain('I am yellow: show the map')
    expect(cover).not.toMatch(/\d-(Hex|Arrow|Crescent)/)
    for (const view of [seat('yellow'), seat('red'), WATCHING]) expect(draw(SecretCover, { cont: r.continue, view })).toBe('')
  })

  it('says what each one makes of the Haven, and draws those placed for the Pirate alone', () => {
    let r = first()
    expect(rumorHint(r.state, r.continue)).toBe('Rumor 1 of 4 — Your Haven is in the cluster of the planet you choose')
    r = chose(r, (a) => a['system'] === '3-Arrow')
    r = chose(r, (a) => a['system'] === '5-Hex')
    expect(rumorHint(r.state, r.continue)).toBe(`Rumor 3 of 4 — Place a False Rumor. Your Haven is ${HAVEN}`)
    const mine = (view: SeatView) => rumorsShown(r.state, view, r.continue)
    expect(mine(HOTSEAT).map((x) => x.face)).toEqual(['cluster', 'symbol'])
    expect(mine(seat('yellow'))[0]!.title).toBe('You placed it at 3-Arrow: True, the Haven is in cluster 3')
    for (const view of [seat('red'), WATCHING]) expect(mine(view)).toEqual([])
    const html = draw(Board, at(r))
    expect(html).toContain('figure/rumor-correct-cluster.webp')
    // No way out of it, and no click on a planet that has one.
    expect(html).not.toContain('hint-out')
    expect(actions(r).map((a) => a['system'])).not.toContain('5-Hex')
  })
})

describe('an agent on a Rumor', () => {
  it('is a pick on the map, that says why it is asked, with a way out', () => {
    const labels = (chance: 'secured' | 'raid') =>
      ({
        kind: 'ask',
        faction: 'blue',
        actions: [
          { type: 'campaign/rumor-agent', faction: 'blue', system: '5-Hex', chance, then: STOP, label: 'Put an agent on the Rumor at 5-Hex' },
          { type: 'action/skip', faction: 'blue', then: STOP, label: 'Put no agent on a Rumor' },
        ],
      }) as unknown as Continue
    expect(surfaceFor(labels('raid'))).toBe('map')
    expect(rumorHint(table(), labels('raid'))).toBe('Rumors of the Haven — click a Rumor to put an agent on it and see it')
    const html = plain(draw(Board, { state: table(), cont: labels('secured') }))
    expect(html).toContain('Rumors Spread — click a Rumor to put an agent on it and see it Put no agent on a Rumor')
  })

  it('is told of the Crisis of both cards alike', () => {
    expect(CRISIS_RULE['f12-10']).toBe(CRISIS_RULE['f12-09'])
    expect(CRISIS_RULE['f12-09']).toBeDefined()
  })
})

describe('Share Rumor', () => {
  it('is a gift with its own heading, picture and words', () => {
    const state = put(table(), 'blue', 'Agent', '5-Hex')
    const item = itemsFrom(state, 'blue', 'red').find((x) => x.kind === 'rumor') as SummitItem
    expect(item).toEqual({ kind: 'rumor', from: 'blue', to: 'red', system: '5-Hex' })
    expect(giftPhrase(state, item)).toBe('A look at the Rumor at 5-Hex, with an agent there')
    expect(giftArt(state, item)).toContain('figure/rumor.webp')
  })
})

describe('what the Pirate declares', () => {
  const asked = (state: GameState): Continue =>
    ({
      kind: 'ask',
      faction: 'yellow',
      prompt: `Your Haven is ${HAVEN}. You may declare what is true there. Chapter 4 pays 7 Power for one, and 12 for both`,
      actions: ['both', 'empty', 'held', 'nothing'].map((says) => ({ type: 'campaign/haven-declare', faction: 'yellow', says, then: STOP, label: says })),
      state,
    }) as unknown as Continue

  it('is asked in a window beside the map, of the Pirate alone, behind a cover on one screen', () => {
    const cont = asked(table())
    expect(surfaceFor(cont)).toBe('modal')
    const html = draw(AskModal, { state: table(), cont })
    expect(plain(html)).toContain('The Haven')
    expect(plain(html)).toContain(`Your Haven is ${HAVEN}`)
    const cover = plain(draw(SecretCover, { cont, view: HOTSEAT }))
    expect(cover).toContain('I am yellow: show the question')
    expect(cover).not.toContain(HAVEN)
    const seen = viewFor(cont, seat('red'))
    expect(seen.kind === 'ask' && seen.actions).toEqual([])
    expect(draw(AskModal, { state: table(), cont: seen })).toBe('')
  })
})

describe('the last guesses', () => {
  const check = (state: GameState): RuleResult => run(state, { type: 'ambition/check-win' })

  it("are each a click on a planet the Rival controls, or none, in the open", () => {
    const r = check(put(put(table(), 'red', 'Ship', '2-Hex', 2), 'red', 'Ship', HAVEN, 2))
    expect(surfaceFor(r.continue)).toBe('map')
    expect(viewFor(r.continue, WATCHING)).toBe(r.continue)
    const html = draw(Board, at(r))
    expect(plain(html)).toContain(`The Haven — red, click the planet you guess: right takes ${FOR_THE_HAVEN} Power from yellow Make no guess`)
    expect(actions(r).filter((a) => a['system'] !== undefined).map((a) => a['system']).sort()).toEqual(['2-Hex', HAVEN])
  })

  it('are told on the screen the campaign ends on', () => {
    const start = put(put(table(), 'red', 'Ship', '2-Hex', 2), 'red', 'Ship', HAVEN, 2)
    expect(havenTold(start)).toBeUndefined()
    const right = chose(check(start), (a) => a['system'] === HAVEN)
    expect(havenTold(right.state)).toBe(`yellow's Haven was ${HAVEN}. red guessed it and gained 10 Power, and yellow lost 10`)
    const none = chose(check(start), (a) => a['system'] === undefined)
    expect(havenTold(none.state)).toBe(`yellow's Haven was ${HAVEN}. Nobody guessed it, so yellow gained 10 Power`)
    // The True Rumors are shown then, and the False ones stay down.
    expect(shown(none.state, WATCHING)).toEqual(['back', 'cluster', 'back', 'symbol'])
    expect(rumorsPlaced(none.state).filter((x) => x.up)).toHaveLength(2)
  })
})

describe('the Hoard emptied as Act II ends', () => {
  const emptying = (on: readonly Resource[]): RuleResult => {
    const state = { ...bare(on), act: 2, chapter: 3 } as GameState
    const r = FATE_ACTS.pirate[2]!.afterResolve!(put(state, 'yellow', 'Ship', '5-Hex', 2), 'yellow', true, STOP)
    return r.continue.kind === 'then' ? run(r.state, r.continue.action) : r
  }

  it('is a window beside the map, with a tile for each resource and what it buys', () => {
    const r = emptying(['Fuel', 'Relic', 'Psionic'])
    expect(hoardTokens(r.state, 'yellow')).toHaveLength(3)
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = draw(AskModal, at(r))
    expect(plain(html)).toContain('Pirate Hoard')
    expect(html).toContain('icon/fuel.webp')
    expect(plain(html)).toContain('Place what is left on your board (3 resources)')
    expect(plain(html)).toContain('Return what is left to the supply (3 resources)')
    // Its title says whose question it is, so the prompt does not again.
    expect(plain(html)).not.toContain('Pirate Hoard: ')
  })

  it('leaves the empty card on the board', () => {
    const state = chose(emptying(['Fuel', 'Psionic']), (a) => a.type === 'campaign/hoard-return').state
    expect(draw(PlayerBoards, { state, current: 'yellow' })).toContain('Pirate Hoard')
  })
})
