/**
 * The Naturalist on the map (docs/30 PR C4): Blight picked and moved as ships are, alone and beside
 * them, damaged Blight to repair, Seed's roll with the agents that change it, and the systems whose
 * Blight Crisis may be prevented.
 *
 * Each question is the rules' own, rendered to markup with no browser.
 */

import { campaignOptions, campaignState, fatesForSeats, withCampaignState } from '@arcs/campaign'
import { BLIGHT_SOCIETY, CourtPile, Location, SPORE_GUIDES, advance, connectedSystems, contentsOf, move, parseFigureId, place, startGame } from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Board, seedBar } from '../src/components/Board.js'
import { stepMarks } from '../src/event-step.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }

/** Red the Naturalist in Act III, an Outlaw as everyone is, with nothing on the map. */
function table(): GameState {
  const { state } = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  let { figures } = state
  for (const s of state.board.systems) {
    for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  }
  return withCampaignState(
    {
      ...state,
      figures,
      damaged: [],
      act: 3,
      chapter: 1,
      current: 'red',
      lores: { ...state.lores, red: [BLIGHT_SOCIETY] },
      courtCards: place(state.courtCards, [SPORE_GUIDES], CourtPile.secured('red')),
    },
    { fates: { ...campaignState(state).fates, red: 'naturalist' }, regents: [], firstRegent: undefined },
  )
}

function put(state: GameState, s: SystemId, color: ColorId, piece: string, n = 1, damaged = false): GameState {
  const ids = contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece).slice(0, n)
  expect(ids).toHaveLength(n)
  let { figures } = state
  for (const id of ids) figures = move(figures, id, Location.system(s))
  return { ...state, figures, damaged: damaged ? [...state.damaged, ...ids] : state.damaged }
}

const empty = table()
const HOME = empty.board.systems.find((s) => !s.endsWith('Gate'))!
const NEXT = connectedSystems(empty.board, HOME)[0]!

const perform = (state: GameState, action: Action): RuleResult => advance(state, { ...action, faction: 'red', then: STOP }, registry)
const taking = (state: GameState, action: string): RuleResult => perform(state, { type: 'action/take', action })
const actions = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])
const on = (r: RuleResult, pick: (a: Action) => boolean): RuleResult => advance(r.state, actions(r).find(pick)!, registry)
const map = (r: RuleResult): string => renderToStaticMarkup(createElement(Board, { state: r.state, cont: r.continue }))
const hint = (r: RuleResult): string => /<div class="board-hint[^"]*">(.*?)<\/div>/.exec(map(r))![1]!

/** The ship picker's rows: "3 ships + blight, blight-damaged: what it does". */
const rows = (r: RuleResult): string[] =>
  [...map(r).matchAll(/<g class="fp-row"><title>(.*?)<\/title>(.*?)<\/g>/g)].map(([, title, inside]) => {
    const art = [...inside!.matchAll(/figure\/([\w-]+)\.webp/g)].map(([, name]) => name)
    return `${art.join(' ')}: ${title}`
  })

describe('moving Blight on the map', () => {
  const mixed = put(put(put(empty, HOME, 'red', 'Ship', 2), HOME, 'blights', 'Blight'), HOME, 'blights', 'Blight', 1, true)

  it('offers Blight alone among the rows of a fleet’s question, with no number beside it', () => {
    const r = on(taking(mixed, 'Move'), (a) => a.type === 'action/move-pick' && a['from'] === HOME && a['to'] === NEXT)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(rows(r)).toEqual([
      'r-ship r-ship: Continue with 2 ships',
      'r-ship: Continue with 1 ship',
      'blight blight-damaged: Only 2 Blight (1 fresh, 1 damaged)',
      'blight: Only 1 fresh Blight',
      'blight-damaged: Only 1 damaged Blight',
    ])
    expect(map(r).match(/class="fp-n"/g)).toHaveLength(2)
    expect(hint(r)).toContain(`Click the ships to move to ${NEXT} — the rest stay behind`)
  })

  it('counts each kind once, in two columns, where every mix of fresh and damaged is too long a list', () => {
    const many = put(put(put(empty, HOME, 'red', 'Ship', 2), HOME, 'blights', 'Blight', 4), HOME, 'blights', 'Blight', 3, true)
    const r = on(taking(many, 'Move'), (a) => a.type === 'action/move-pick' && a['from'] === HOME && a['to'] === NEXT)
    expect(rows(r)).toHaveLength(21)
    expect(rows(r).slice(0, 3)).toEqual([
      'r-ship: Continue with 2 ships',
      'r-ship: Continue with 1 ship',
      'blight blight-damaged: Only 7 Blight (4 fresh, 3 damaged)',
    ])
    const said = [...map(r).matchAll(/class="fp-n"[^>]*>(.*?)</g)].map(([, n]) => n)
    expect(said.slice(0, 4)).toEqual(['×2', '×1', '×4', '×3'])
    expect(map(r).match(/class="fp-rule"/g)).toHaveLength(1)
    const across = [...map(r).matchAll(/class="fp-hit" x="([\d.-]+)"/g)].map(([, x]) => x)
    expect(across.filter((x) => x === across[0])).toHaveLength(11)
    expect(new Set(across).size).toBe(2)
  })

  it('then draws how much goes with the ships, and the ships by themselves', () => {
    const fleet = on(taking(mixed, 'Move'), (a) => a.type === 'action/move-pick' && a['from'] === HOME && a['to'] === NEXT)
    const r = on(fleet, (a) => a.type === 'action/move-ships' && a['count'] === 1)
    expect(actions(r)[0]!.type).toBe('campaign/blight-along')
    expect(rows(r)).toEqual([
      'r-ship blight blight-damaged: Bring 2 Blight (1 fresh, 1 damaged)',
      'r-ship blight: Bring 1 fresh Blight',
      'r-ship blight-damaged: Bring 1 damaged Blight',
      'r-ship: Leave the Blight',
    ])
    expect(hint(r)).toContain(`Blight: how much goes to ${NEXT} with the ship?`)
    expect(map(r)).not.toContain('class="fp-n"')
  })

  it('picks Blight alone from and to, as a move is, and says the rest stays', () => {
    // Red is the First Regent, and the Imperial ship there is theirs to command.
    const there = put(put(put(empty, HOME, 'red', 'City'), HOME, 'blights', 'Blight', 2), HOME, 'empire', 'Ship')
    const regent = withCampaignState(there, { regents: ['red'], firstRegent: 'red' })
    const r = taking(regent, 'Move')
    expect([...new Set(actions(r).map((a) => a.type))]).toEqual(['campaign/blight-pick', 'action/skip'])
    expect(surfaceFor(r.continue)).toBe('map')
    expect(map(r)).toContain(`<title>Move from ${HOME}</title>`)
    const how = on(r, (a) => a['to'] === NEXT)
    expect(rows(how)).toEqual(['blight blight: Move 2 fresh Blight to ' + NEXT, 'blight: Move 1 fresh Blight to ' + NEXT])
    expect(hint(how)).toContain(`Click the Blight to move to ${NEXT} — the rest stays behind`)
  })

  it('rings the damaged Blight they control, to repair it', () => {
    const r = taking(mixed, 'Repair')
    expect(map(r)).toContain(`<title>Repair Blight in ${HOME}</title>`)
  })
})

describe('Seed on the map', () => {
  const influencing = (state: GameState, ...slots: readonly number[]): GameState => {
    let { figures } = state
    for (const slot of slots) {
      const agent = contentsOf(figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Agent')!
      figures = move(figures, agent, Location.court(slot))
    }
    return { ...state, figures }
  }
  const seeding = (state: GameState): RuleResult =>
    on(taking(put(state, HOME, 'red', 'Starport'), 'Build'), (a) => a.type === 'action/guild-alt' && a['alt'] === 'seed')
  const buttons = (r: RuleResult): string[] => [...hint(r).matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, text]) => text!)

  it('rings the systems of the cluster rolled, and says what was rolled', () => {
    const r = seeding(empty)
    const [first] = actions(r)
    expect(surfaceFor(r.continue)).toBe('map')
    expect(map(r).match(/<title>Seed /g)).toHaveLength(actions(r).length)
    const cluster = String(first!['cluster'])
    expect(hint(r)).toBe(`Seed: rolled ${cluster} — click a system of cluster ${cluster}`)
  })

  it('has a button for each cluster an agent changes it to, and asks whose agent only where several would', () => {
    const one = seeding(influencing(empty, 1, 1))
    const rolled = Number(actions(one)[0]!['cluster'])
    const [up, down] = [(rolled % 6) + 1, ((rolled + 4) % 6) + 1]
    expect(buttons(one)).toEqual([`Agent for cluster ${up}`, `Agent for cluster ${down}`])
    expect(seedBar(one.continue, null)!.buttons.map((b) => b.answer?.['to'])).toEqual([up, down])
    // Changed, it says both numbers.
    expect(hint(on(one, (a) => a['to'] === up))).toContain(`Seed: rolled ${rolled}, now ${up} — click a system of cluster ${up}`)

    // Agents on two cards: the same two buttons, and the first leads to the cards.
    const two = seeding(influencing(empty, 1, 2))
    expect(buttons(two)).toEqual(buttons(one))
    const [first] = seedBar(two.continue, null)!.buttons
    expect([first!.answer, first!.to]).toEqual([undefined, up])
    const cards = seedBar(two.continue, up)!
    expect(cards.text).toBe(`Seed: cluster ${up}, for your agent on`)
    expect(cards.buttons.map((b) => [b.answer?.['slot'], b.answer?.['to']])).toEqual([[1, up], [2, up], [undefined, undefined]])
    expect(cards.buttons.map((b) => b.label)).toEqual([...new Set(cards.buttons.map((b) => b.label))])
    expect(cards.buttons.at(-1)).toEqual({ label: 'Back', to: null })
    // A cluster no agent leads to is the bar as it opens.
    expect(seedBar(two.continue, rolled)).toEqual(seedBar(two.continue, null))
  })

  it('still asks on the map where every system of the cluster has Blight', () => {
    const { cluster } = actions(seeding(empty))[0]! as unknown as { cluster: number }
    let full = empty
    for (const s of empty.board.systems.filter((x) => x.startsWith(`${cluster}-`))) full = put(full, s, 'blights', 'Blight')
    const r = seeding(full)
    expect(actions(r).map((a) => a.type)).toEqual(['campaign/seed-nothing'])
    expect(surfaceFor(r.continue)).toBe('map')
    expect(hint(r)).toContain(`Every system of cluster ${cluster} has Blight`)
    expect(buttons(r)).toEqual(['Place nothing'])
  })
})

describe('the Blight Crises to prevent', () => {
  it('are asked on the hint bar, with the systems it would spare marked', () => {
    const answer = { type: 'campaign/blight-prevent', faction: 'red', struck: [HOME, NEXT], spared: [HOME], crises: STOP }
    const cont = { kind: 'ask' as const, faction: 'red' as const, actions: [{ ...answer, resource: 'Psionic', label: 'Spend Psionic to prevent it' }, { ...answer, label: 'Let it happen' }], prompt: 'spend?' }
    expect(surfaceFor(cont)).toBe('map')
    expect(stepMarks(empty, cont)).toEqual({ systems: [HOME], mark: 'changed' })
    const html = renderToStaticMarkup(createElement(Board, { state: empty, cont }))
    expect(html).toContain('class="sys-mark changed"')
    expect(html).toContain('Blight Society — prevent the Crisis marked?')
    expect([...html.matchAll(/<button class="hint-out"[^>]*>(.*?)<\/button>/g)].map(([, text]) => text)).toEqual(['Spend Psionic', 'Let it happen'])
  })
})
