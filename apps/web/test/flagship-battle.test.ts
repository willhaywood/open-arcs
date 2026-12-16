/**
 * A Flagship in the battle window (docs/25 PR G4): its board is drawn under its player's force, at
 * the dice and while hits are placed, and the pieces a hit may land on are buttons there.
 *
 * Rendered to markup, with no browser. The rules are the campaign's `flagship.test.ts`.
 */

import { BoardSlot, campaignOptions, fatesForSeats, flagshipSystem, gainFlagship } from '@arcs/campaign'
import type { Row, Slot } from '@arcs/campaign'
import { Location, advance, applyExternal, contentsOf, move, parseFigureId, startGame, system } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { Battle } from '../src/components/Battle.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP = { type: 'turn/lead-main', faction: 'red' }

/** Red's Flagship with `ships` of red's ships and three of yellow's, at a planet and nothing else there. */
function field(ships: number): { state: GameState; s: SystemId } {
  let r = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  const asked = gainFlagship(r.state, 'red', { slipstream: 'Starport', hull: 'City' }, { type: 'chapter/start' })
  if (asked.continue.kind !== 'ask') throw new Error('not asked where the Flagship goes')
  const { state } = applyExternal(asked, asked.continue.actions[0]!, registry)
  const s = state.board.systems.find((x) => !system(x).isGate && x !== flagshipSystem(state, 'red'))!
  let figures = state.figures
  for (const id of contentsOf(figures, Location.system(s))) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  figures = move(figures, 'red/Flagship/1', Location.system(s))
  const send = (color: FactionId, n: number): void => {
    const supply = contentsOf(figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === 'Ship')
    for (const id of supply.slice(0, n)) figures = move(figures, id, Location.system(s))
  }
  send('red', ships)
  send('yellow', 3)
  return { state: { ...state, figures, damaged: [] }, s }
}

/** Put one of red's buildings on the board. */
function boarded(state: GameState, slot: Slot, row: Row, piece: string): GameState {
  const id = contentsOf(state.figures, Location.reserve('red')).find((x) => parseFigureId(x).piece === piece)!
  return { ...state, figures: move(state.figures, id, BoardSlot[row]('red', slot)) }
}

/** The window, with the dice already settled: a roll on show tumbles before the hits are drawn. */
const drawn = (r: RuleResult): string =>
  renderToStaticMarkup(createElement(Battle, { state: { ...r.state, lastRoll: undefined }, cont: r.continue }))
const gathering = (state: GameState, faction: FactionId, enemy: FactionId, s: SystemId): RuleResult =>
  advance({ ...state, current: faction }, { type: 'battle/target', faction, system: s, enemy, then: STOP }, registry)
/** Hits to place, with the dice kept: faces as the engine counts them (`FACES` in dice.ts). */
const placing = (state: GameState, faction: FactionId, enemy: FactionId, s: SystemId, rolls: readonly { die: string; face: number }[]): RuleResult =>
  advance(
    { ...state, current: faction },
    { type: 'battle/reroll', faction, system: s, enemy, pool: { skirmish: 0, assault: 0, raid: 0 }, rolls, indices: [], then: STOP, used: [] },
    registry,
  )
const BUILDING_HIT = { die: 'Raid', face: 3 }
const SELF_HIT = { die: 'Raid', face: 4 }
const HIT = { die: 'Skirmish', face: 1 }
const onto = (r: RuleResult, target: string): RuleResult =>
  applyExternal(r, (r.continue as { actions: readonly Action[] }).actions.find((a) => a['target'] === target)!, registry)

/** The two sides of the window. */
const sides = (html: string): string[] => html.split(/<div class="da-force(?: active)?">/).slice(1)
const picks = (html: string): string[] => [...html.matchAll(/class="pb-flagship-piece pb-flagship-pick hit[^"]*"[^>]*title="([^"]+)"/g)].map((m) => m[1]!)
const prompt = (html: string): string => /class="da-prompt[^"]*">([^<]*)</.exec(html)![1]!

describe('a Flagship in the battle window', () => {
  it('at the dice: its board is under its player\'s force, and the prompt counts its starports', () => {
    const { state, s } = field(1)
    const html = drawn(gathering(state, 'red', 'yellow', s))
    const [mine, theirs] = sides(html)
    expect(mine).toContain('pb-flagship-art')
    expect(theirs).not.toContain('pb-flagship')
    // The piece itself stands in the force, by its own art.
    expect(mine).toContain('title="red Flagship — fresh"')
    expect(mine).toContain('game-assets/figure/r-flagship.webp')
    expect(prompt(html)).toBe('Gather your dice — up to 2, one per other ship here and per fresh starport on your Flagship board')
    expect(picks(html)).toEqual([])
  })

  it('at the dice against it: the board is the defender\'s, and the prompt is as it was', () => {
    const { state, s } = field(1)
    const html = drawn(gathering(state, 'yellow', 'red', s))
    const [mine, theirs] = sides(html)
    expect(mine).not.toContain('pb-flagship')
    expect(theirs).toContain('pb-flagship-art')
    expect(prompt(html)).toBe('Gather your dice — up to 3, one per ship here')
  })

  it('has no board in a battle the Flagship is not in', () => {
    const { state, s } = field(1)
    const away = state.board.systems.find((x) => x !== s)!
    const html = drawn(gathering({ ...state, figures: move(state.figures, 'red/Flagship/1', Location.system(away)) }, 'red', 'yellow', s))
    expect(html).not.toContain('pb-flagship')
    expect(prompt(html)).toBe('Gather your dice — up to 1, one per ship here')
  })

  it('takes self-hits on its ships or its board, each piece a button that says what the hit does', () => {
    const { state: base, s } = field(1)
    const state = boarded(base, 'hull', 'armor', 'Starport')
    const html = drawn(placing(state, 'red', 'yellow', s, [SELF_HIT]))
    expect(prompt(html)).toBe('Assign 1 self-hit — pick ships, or pieces on your Flagship board')
    // The Hull is under its Armor.
    expect(picks(html)).toEqual(['Damage the Slipstream Drive', 'Damage the Hull Armor'])
    expect(html.match(/da-piece fresh selectable ship/g)).toHaveLength(1)

    const alone = drawn(placing(field(0).state, 'red', 'yellow', field(0).s, [SELF_HIT]))
    expect(prompt(alone)).toBe('Assign 1 self-hit — pick pieces on your Flagship board')
  })

  it('takes hits on its board while it defends, and only buildings\' hits while a ship stands', () => {
    const { state, s } = field(1)
    const ships = drawn(placing(state, 'yellow', 'red', s, [HIT]))
    expect(prompt(ships)).toBe('Assign 1 hit to red ships')
    expect(picks(ships)).toEqual([])
    const buildings = drawn(placing(state, 'yellow', 'red', s, [BUILDING_HIT]))
    expect(prompt(buildings)).toBe('Assign 1 hit to red&#x27;s Flagship board')
    expect(picks(buildings)).toEqual(['Damage the Slipstream Drive', 'Damage the Hull'])

    // With a city of theirs there too, either may take it.
    const city = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'City')!
    const both = drawn(placing({ ...state, figures: move(state.figures, city, Location.system(s)) }, 'yellow', 'red', s, [BUILDING_HIT]))
    expect(prompt(both)).toBe('Assign 1 hit to red buildings, here or on the Flagship board')
  })

  it('keeps a piece damaged on the board there, and lists one destroyed among the force', () => {
    const { state, s } = field(0)
    const hull = contentsOf(state.figures, BoardSlot.upgrade('red', 'hull'))[0]!
    const once = onto(placing(state, 'yellow', 'red', s, [BUILDING_HIT, BUILDING_HIT, BUILDING_HIT]), hull)
    const damaged = sides(drawn(once))[1]!
    expect(picks(damaged)).toEqual(['Damage the Slipstream Drive', 'Destroy the Hull'])
    // Not in the system, and not destroyed either: it is drawn on the board alone.
    expect(damaged).not.toContain('destroyed')

    const gone = sides(drawn(onto(once, hull)))[1]!
    expect(picks(gone)).toEqual(['Damage the Slipstream Drive'])
    expect(gone).toContain('title="red City — destroyed"')
  })
})
