/**
 * The Judge on the screen (docs/30 PR C6): the Judge's ships in the map's ship picker, whose attack
 * a battle is and the forces drawn for it, a raid's Trophies and Captives, The Arbiter's gifts,
 * Judge Sets Agenda on the ambition track and the hint bar, and the title on its holder's board.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import {
  JUDGE_SETS_AGENDA,
  attackingFlagships,
  campaignOptions,
  campaignState,
  fatesForSeats,
  gainFlagship,
  withCampaignState,
} from '@arcs/campaign'
import type { StartingPieces } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  THE_ARBITER,
  VOW_OF_FAIRNESS,
  advance,
  connectedSystems,
  contentsOf,
  move,
  openSlots,
  parseFigureId,
  place,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import type { ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AskModal } from '../src/components/AskModal.js'
import { closedAmbitions } from '../src/components/AmbitionTrack.js'
import { Battle } from '../src/components/Battle.js'
import { Board, fleetChoice, moveGraph, onlyJudges } from '../src/components/Board.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { RaidModal } from '../src/components/RaidModal.js'
import { preludeTiles } from '../src/prelude-tiles.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

// The dialogs are portals, which the server renderer has none of: drawn in place instead.
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (node: unknown) => node }))

beforeEach(() => void vi.stubGlobal('document', { body: {} }))
afterEach(() => void vi.unstubAllGlobals())

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'yellow' }

/**
 * Red the Judge in Act III and yellow with Judge's Chosen on their turn, with nothing on the map.
 */
function table(): GameState {
  const { state } = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  let { figures, courtCards } = state
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  courtCards = place(courtCards, [THE_ARBITER], CourtPile.secured('red'))
  return withCampaignState(
    {
      ...state,
      figures,
      courtCards,
      damaged: [],
      act: 3,
      chapter: 1,
      current: 'yellow',
      ambitionable: [
        { high: 5, low: 3 },
        { high: 3, low: 2 },
        { high: 2, low: 0 },
      ],
      lores: { red: [VOW_OF_FAIRNESS] },
    },
    {
      fates: { ...campaignState(state).fates, red: 'judge' },
      objectives: { red: 6 },
      edicts: [JUDGE_SETS_AGENDA],
      regents: [],
      firstRegent: undefined,
      chosen: 'yellow',
    },
  )
}

function sent(state: GameState, at: string, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  expect(ids).toHaveLength(n)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, at)
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}
const put = (state: GameState, s: SystemId, color: ColorId, piece: string, n = 1, damaged = false): GameState =>
  sent(state, Location.system(s), color, piece, n, damaged)

/** A player's Flagship in a system, with its board. */
function flagship(state: GameState, who: FactionId, s: SystemId, start: StartingPieces = {}): GameState {
  const r = gainFlagship(put(state, s, who, 'Ship'), who, start, STOP)
  const at = r.continue.kind === 'ask' ? advance(r.state, r.continue.actions.find((a) => a['system'] === s)!, registry).state : r.state
  let { figures } = at
  for (const id of contentsOf(figures, Location.system(s))) {
    if (parseFigureId(id).color === who && parseFigureId(id).piece === 'Ship') figures = move(figures, id, Location.reserve(who))
  }
  return { ...at, figures: move(figures, `${who}/Flagship/1`, Location.system(s)) }
}

const empty = table()
const HOME = empty.board.systems.find((s) => !s.endsWith('Gate'))!
const GATE = connectedSystems(empty.board, HOME).find((s) => s.endsWith('Gate'))!

const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
function on(r: RuleResult, pick: (a: Action) => boolean): RuleResult {
  const answer = actions(r).find(pick)
  if (answer === undefined) throw new Error(`not offered, among: ${actions(r).map((a) => String(a['label'])).join(' | ')}`)
  return advance(r.state, answer, registry)
}
const chose = (r: RuleResult, label: string): RuleResult => on(r, (a) => a['label'] === label)
const take = (state: GameState, action: string): RuleResult => advance(state, { type: 'action/take', faction: 'yellow', action, then: STOP }, registry)
const draw = (component: unknown, r: RuleResult): string =>
  renderToStaticMarkup(createElement(component as ComponentType<Record<string, unknown>>, { state: r.state, cont: r.continue }))
const plain = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'")
/** The hint bar: its words, then its buttons. */
function hint(r: RuleResult): [text: string, buttons: string[]] {
  const inside = /<div class="board-hint[^"]*"[^>]*>(.*?)<\/div>/.exec(draw(Board, r))![1]!
  return [plain(inside.split('<button')[0]!), [...inside.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, label]) => plain(label!))]
}
/** The rows of the ship picker, as `2 yellow + 1 red (1 damaged) + the red Flagship`. */
function rows(r: RuleResult): string[] {
  const choice = fleetChoice(r.state, r.continue)!
  const say = (color: string, n: number, damaged: number, flag: boolean): string[] => [
    ...(n === 0 ? [] : [`${n} ${color}${damaged === 0 ? '' : ` (${damaged} damaged)`}`]),
    ...(flag ? [`the ${color} Flagship`] : []),
  ]
  return choice.options.map((o) =>
    [
      ...say(choice.faction, o.count, o.damaged, o.flagship),
      ...(o.judges === undefined ? [] : say(o.judges.color, o.judges.count, o.judges.damaged, o.judges.flagship)),
    ].join(' + '),
  )
}
const art = (html: string, name: string): number => html.split(`figure/${name}.webp`).length - 1

describe("moving the Judge's ships on the map", () => {
  it('alone, from where they stand to where they may go, and then which of them', () => {
    const r = take(put(put(empty, HOME, 'red', 'Ship', 1), HOME, 'red', 'Ship', 1, true), 'Move')
    expect(surfaceFor(r.continue)).toBe('map')
    expect([...moveGraph(r.continue).origins.keys()]).toEqual([HOME])
    expect(onlyJudges(r.continue)).toBeUndefined()
    const which = on(r, (a) => a.type === 'campaign/judge-pick' && a['to'] === GATE)
    expect(surfaceFor(which.continue)).toBe('map')
    expect(rows(which)).toEqual(['2 red (1 damaged)', '1 red', '1 red (1 damaged)'])
    expect(hint(which)).toEqual([`Judge's Chosen: which ships go to ${GATE}?`, ['Cancel']])
    expect(draw(Board, which)).toContain(`<title>Move 1 damaged red ship to ${GATE}</title>`)
  })

  it('or by a button beside a fleet that could go, which lights nothing else on the map', () => {
    const state = put(put(empty, HOME, 'red', 'Ship', 2), HOME, 'yellow', 'Ship', 2)
    const r = on(take(state, 'Move'), (a) => a.type === 'action/move-pick' && a['to'] === GATE)
    expect(moveGraph(r.continue)).toEqual({ origins: new Map(), onward: new Map() })
    expect(rows(r)).toEqual(['2 yellow', '1 yellow'])
    expect(hint(r)[1]).toEqual(['Only red ships', 'Cancel'])
    expect(rows(chose(r, 'Only red ships'))).toEqual(['2 red', '1 red'])
  })

  it('beside a fleet, a row for each mix of them and one for none', () => {
    const state = put(put(flagship(empty, 'red', HOME), HOME, 'red', 'Ship', 1), HOME, 'yellow', 'Ship', 2)
    const r = on(on(take(state, 'Move'), (a) => a.type === 'action/move-pick' && a['to'] === GATE), (a) => a['count'] === 2)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(rows(r)).toEqual(['2 yellow + 1 red + the red Flagship', '2 yellow + 1 red', '2 yellow + the red Flagship', '2 yellow'])
    const html = draw(Board, r)
    expect(html).toContain(`<title>Bring 1 red ship and the red Flagship</title>`)
    expect(hint(r)[0]).toBe(`Judge's Chosen: which of red's ships go to ${GATE} too?`)
  })

  it('beside a Flagship of the holder’s that goes by itself', () => {
    const r = on(take(put(flagship(empty, 'yellow', HOME), HOME, 'red', 'Ship', 1), 'Move'), (a) => a.type === 'campaign/flagship-pick' && a['to'] === GATE)
    expect(hint(r)[1]).toContain('Only red ships')
    expect(rows(on(r, (a) => a.type === 'campaign/flagship-move'))).toEqual(['the yellow Flagship + 1 red', 'the yellow Flagship'])
  })

  it('on a further leg of a run, alone or beside the rest', () => {
    // The holder controls HOME from a starport there, which launches a run.
    const state = put(put(put(empty, HOME, 'yellow', 'Starport'), HOME, 'yellow', 'Ship', 2), HOME, 'red', 'Ship', 1)
    const first = on(on(take(state, 'Move'), (a) => a.type === 'action/move-pick' && a['to'] === GATE), (a) => a['count'] === 2)
    const second = on(first, (a) => a.type === 'campaign/judge-along' && (a['pieces'] as string[]).length === 1)
    const onward = [...moveGraph(second.continue).onward.values()]
    expect(onward.length).toBeGreaterThan(0)
    const r = advance(second.state, onward[0]!, registry)
    expect(moveGraph(r.continue).onward.size).toBe(0)
    expect(rows(r)).toEqual(['2 yellow', '1 yellow'])
    expect(hint(r)[1]).toEqual(['Only red ships', 'Stop here'])
  })
})

describe("the Judge's Slipstream Drive on the screen", () => {
  const field = put(put(flagship(flagship(empty, 'red', HOME, { slipstream: 'Starport' }), 'yellow', HOME, { slipstream: 'Starport' }), HOME, 'red', 'Ship'), HOME, 'yellow', 'Ship')
  const drives = field.hooks.preludeExtras!(field, 'yellow', STOP) ?? []

  it('is a tile of its own in the Prelude, beside the holder’s', () => {
    const tiles = preludeTiles(field, 'yellow', drives).filter((t) => t.name === 'Slipstream Drive')
    expect(tiles.map((t) => t.choices[0]!.note)).toEqual([
      'Once a turn, a Catapult move: your Flagship alone, or other ships from it.',
      "Once a turn, a Catapult move: red's Flagship alone, or other ships from it.",
    ])
    expect(tiles.map((t) => t.art)).toEqual([expect.stringContaining('y-flagship'), expect.stringContaining('r-flagship')])
  })

  it('has a row for each of the ships it may launch, the holder’s own Flagship among them', () => {
    const launch = (owner: string | undefined): RuleResult =>
      on(advance(field, drives.find((a) => a.type === 'campaign/slipstream' && a['owner'] === owner)!, registry), (a) => a['to'] === GATE)
    expect(rows(launch('red'))).toEqual(['1 yellow', '1 red', 'the yellow Flagship', 'the red Flagship'])
    // On the holder's own Drive, the Judge's Flagship is one of the other ships.
    expect(rows(launch(undefined))).toEqual(['1 yellow', '1 red + the red Flagship', '1 red', 'the red Flagship', 'the yellow Flagship'])
  })
})

describe("a battle with the Judge's ships", () => {
  const field = put(put(put(empty, HOME, 'red', 'Ship', 2), HOME, 'blue', 'Ship', 2), HOME, 'yellow', 'Ship', 1)
  const battle = (state: GameState): RuleResult => advance(state, { type: 'battle/system', faction: 'yellow', system: HOME, then: STOP }, registry)

  it('asks whose ships attack, naming them on each target', () => {
    const r = battle(field)
    expect(surfaceFor(r.continue)).toBe('battle')
    const html = draw(Battle, r)
    expect(html).toContain('Whose ships attack?')
    const notes = [...html.matchAll(/class="dg-target-note">(.*?)</g)].map(([, note]) => plain(note!))
    expect(notes.sort()).toEqual(["with red's ships", 'with your ships', 'with your ships', "with your ships and red's ships"])
    const regent = withCampaignState(put(field, HOME, 'empire', 'Ship', 1), { regents: ['yellow'], firstRegent: 'yellow' })
    expect(plain(draw(Battle, battle(regent)))).toContain("with your ships, the Imperial ships and red's ships")
  })

  it('names no ships of the holder’s where they have none there', () => {
    const html = draw(Battle, battle(put(put(put(empty, HOME, 'red', 'Ship', 2), HOME, 'blue', 'Ship', 1), HOME, 'white', 'Ship', 1)))
    const notes = [...html.matchAll(/class="dg-target-note">(.*?)</g)].map(([, note]) => plain(note!))
    expect(notes).toEqual(["with red's ships", "with red's ships"])
  })

  it('draws the ships that attack in the holder’s force, and leaves out those that do not', () => {
    const force = (label: string): string => draw(Battle, chose(battle(field), label)).split('da-force-head')[1]!
    const both = force("Attack blue with your ships and red's ships")
    expect([art(both, 'r-ship'), art(both, 'y-ship')]).toEqual([2, 1])
    const theirs = force("Attack blue with red's ships")
    expect([art(theirs, 'r-ship'), art(theirs, 'y-ship')]).toEqual([2, 0])
    const own = force('Attack blue with your ships')
    expect([art(own, 'r-ship'), art(own, 'y-ship')]).toEqual([0, 1])
  })

  it("draws the Judge's Flagship board with them, whose starports are dice and take the hits", () => {
    const state = put(flagship(empty, 'red', HOME, { hull: 'Starport' }), HOME, 'blue', 'Ship', 2)
    const r = battle(state)
    expect(attackingFlagships(r.state, 'yellow', HOME)).toEqual(['red'])
    const html = draw(Battle, r)
    expect(plain(html)).toContain("one per other ship here and per fresh starport on red's Flagship board")
    expect(html.split('da-force-head')[1]).toContain('pb-flagship')
    // A 1 on an Assault die hurts someone on each side, so the hit is the Judge's board to take.
    const rolls = [1, 2, 3, 4, 5, 6].map((face) => ({ die: 'Assault', face }))
    const roll = { type: 'battle/reroll', faction: 'yellow', system: HOME, enemy: 'blue', pool: { skirmish: 0, assault: 6, raid: 0 }, rolls, indices: [], then: STOP, used: [] }
    const hurt = advance(r.state, roll, registry)
    expect(actions(hurt).some((a) => a['phase'] === 'self')).toBe(true)
    expect(plain(draw(Battle, { ...hurt, state: { ...hurt.state, lastRoll: undefined } }))).toContain("pick pieces on red's Flagship board")
  })
})

describe("a raid on the Judge", () => {
  it('offers their Trophies and Captives, drawn as the pieces, with their price', () => {
    let state = put(put(empty, HOME, 'red', 'City'), HOME, 'blue', 'Ship', 3)
    state = sent(sent(state, Location.trophies('red'), 'yellow', 'Ship'), Location.captives('red'), 'blue', 'Agent')
    const ctx = { faction: 'blue', system: HOME, enemy: 'red', self: 0, ships: 0, buildings: 0, keys: 2, razed: false, then: STOP }
    const html = draw(RaidModal, advance({ ...state, current: 'blue' }, { type: 'battle/finish', ctx }, registry))
    expect(html).toContain('Trophies and Captives')
    expect(html).toContain('title="Take the yellow Ship Trophy for 1 key (Vow of Fairness)"')
    expect(html).toContain('title="Take the blue Agent Captive for 1 key (Vow of Fairness)"')
    expect([art(html, 'y-ship'), art(html, 'b-agent')]).toEqual([1, 1])
  })
})

describe('The Arbiter', () => {
  const scoring = (state: GameState): RuleResult => advance(state, { type: 'ambition/score' }, registry)
  function held(state: GameState, ...rs: readonly Resource[]): GameState {
    let { resources } = state
    for (const slot of slotsOf(state, 'red')) for (const id of contentsOf(resources, slot)) resources = move(resources, id, `supply:${id.split('#')[0]!}`)
    for (const r of rs) resources = move(resources, supplyOf(resources, r)[0]!, openSlots(resources, slotsOf(state, 'red'))[0]!)
    return { ...state, resources }
  }
  const state: GameState = {
    ...held(sent(empty, Location.trophies('red'), 'blue', 'Ship', 2), 'Fuel'),
    declared: [{ ambition: 'Warlord', marker: { high: 5, low: 3 }, round: 1 }],
  }

  it('asks in a dialog what to give: a row for each thing, with how many and who may have it', () => {
    const r = scoring(state)
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = draw(AskModal, r)
    expect(html).toContain('<span class="da-title">The Arbiter</span>')
    // The board is not dimmed behind it, for the counts the gifts are about.
    expect(html).toContain('class="da-backdrop aside"')
    const names = [...html.matchAll(/class="am-gift-name">(.*?)<\/span>/g)].map(([, name]) => plain(name!))
    expect(names).toEqual(['Fuel×1', 'Blue Ship Trophy×2'])
    const buttons = [...html.matchAll(/class="am-act"[^>]*>(.*?)<\/button>/g)].map(([, label]) => plain(label!).trim())
    expect(buttons.filter((b) => b.startsWith('Return to'))).toEqual(['Return to blue'])
    expect(buttons.filter((b) => b.startsWith('Give'))).toHaveLength(5)
    expect(html).toContain('Done giving')
    expect(plain(html)).toContain('no scored ambition has players tied for first')
  })

  it('says which ambitions are tied as the gifts are made', () => {
    const r = on(scoring(state), (a) => a['what'] === 'trophy' && a['to'] === 'white')
    expect(plain(draw(AskModal, r))).toContain('As things stand, tied for first: Warlord.')
  })
})

describe('Judge Sets Agenda', () => {
  const agenda = (state: GameState): RuleResult => advance(state, { type: 'campaign/judge-sets-agenda', then: STOP }, registry)

  it('is declared on the track, with what it costs and the way out on the hint bar', () => {
    const r = agenda(empty)
    expect(surfaceFor(r.continue)).toBe('ambitions')
    expect(hint(r)).toEqual([
      'Judge Sets Agenda — declare on the track, and lose Power',
      ['Do not declare'],
    ])
    const last = { ...empty, ambitionable: empty.ambitionable.slice(0, 1) }
    expect(hint(agenda(last))[0]).toContain(`and lose ${last.ambitionable[0]!.low} Power`)
    expect(closedAmbitions(r.state, r.continue)).toEqual([])
  })

  it('then asks which marker on the hint bar, and who has the title', () => {
    const marker = on(agenda(empty), (a) => a['ambition'] === 'Tycoon')
    expect(surfaceFor(marker.continue)).toBe('map')
    const [text, buttons] = hint(marker)
    expect(text).toBe('red. Judge Sets Agenda — which marker for Tycoon?')
    expect(buttons).toHaveLength(empty.ambitionable.length + 1)
    expect(buttons[0]).toMatch(/^\d+\/\d+: lose \d+ Power$/)
    expect(buttons.at(-1)).toBe('Another ambition')
    const title = on(marker, (a) => a.type === 'campaign/agenda-marker')
    expect(surfaceFor(title.continue)).toBe('map')
    expect(hint(title)).toEqual(["red. Judge's Chosen — who may act with your ships? yellow had it", ['yellow', 'blue', 'white']])
  })
})

describe("Judge's Chosen on a player board", () => {
  it('is on the board of the rival who has it, and on no other', () => {
    const boards = (state: GameState): string => renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'yellow' }))
    const pill = "Judge&#x27;s Chosen — yellow may move, repair, build at and battle with red&#x27;s ships, but not against red"
    expect(boards(empty).split(pill)).toHaveLength(2)
    expect(boards(withCampaignState(empty, { chosen: undefined }))).not.toContain('Judge&#x27;s Chosen —')
  })
})
