/**
 * The map's hover (`system-control.ts`, `components/SystemTip.tsx`): who controls a system, the
 * fresh ships that decide it and the damaged ones that do not, who commands its Imperial ships, and
 * which system is under the pointer, for a watcher too. The last is checked in the source as text,
 * because vitest has no pointer and no layout.
 */

import { readFileSync } from 'node:fs'

import { campaignOptions, campaignState, fatesForSeats, flagshipOf, gainFlagship, withCampaignState } from '@arcs/campaign'
import { Location, advance, applyExternal, contentsOf, move, parseFigureId, startGame, system } from '@arcs/engine'
import type { FactionId, GameState, SystemId } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { SystemFacts, systemNear } from '../src/components/SystemTip.js'
import { gameRegistry } from '../src/registry.js'
import { systemControl } from '../src/system-control.js'

const registry = gameRegistry()

const here = (state: GameState, s: SystemId): string[] => contentsOf(state.figures, Location.system(s))

/** `s` emptied, then `n` of each color's ships from its reserve put there. */
function fleetsIn(state: GameState, s: SystemId, ships: Partial<Record<string, number>>): GameState {
  let figures = state.figures
  for (const id of here(state, s)) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  for (const [color, n] of Object.entries(ships)) {
    const spare = contentsOf(figures, Location.reserve(color as FactionId)).filter((id) => parseFigureId(id).piece === 'Ship')
    for (const id of spare.slice(0, n)) figures = move(figures, id, Location.system(s))
  }
  return { ...state, figures, damaged: [] }
}

describe('a base game', () => {
  const base = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state
  const s = base.board.systems.find((x) => !system(x).isGate)!

  it('names who controls it and the fresh ships that decide it, most first', () => {
    expect(systemControl(fleetsIn(base, s, { yellow: 1, red: 3 }), s)).toEqual({
      system: s,
      controller: 'red',
      commanding: false,
      fresh: [
        { color: 'red', count: 3 },
        { color: 'yellow', count: 1 },
      ],
      damaged: [],
      buildings: [],
      imperial: false,
      commanders: undefined,
      scoring: undefined,
    })
  })

  it('nobody on a tie or with no fresh ships; damaged ships are listed apart and decide nothing', () => {
    expect(systemControl(fleetsIn(base, s, { red: 2, yellow: 2 }), s).controller).toBeUndefined()
    expect(systemControl(fleetsIn(base, s, {}), s)).toMatchObject({ controller: undefined, fresh: [] })
    const fought = fleetsIn(base, s, { red: 1, yellow: 2 })
    const damaged = { ...fought, damaged: here(fought, s).filter((id) => id.startsWith('yellow/')) }
    expect(systemControl(damaged, s)).toMatchObject({
      controller: 'red',
      fresh: [{ color: 'red', count: 1 }],
      damaged: [{ color: 'yellow', count: 2 }],
    })
  })

  it('a color with both is in both lists, the most damaged first, and only the ships of this system', () => {
    const fought = fleetsIn(base, s, { red: 3, yellow: 3 })
    const of = (color: string): string[] => here(fought, s).filter((id) => id.startsWith(`${color}/`))
    const away = base.board.systems.filter((x) => x !== s).flatMap((x) => here(fought, x))
    const control = systemControl({ ...fought, damaged: [...of('red').slice(0, 1), ...of('yellow').slice(0, 2), ...away] }, s)
    expect(control.fresh).toEqual([
      { color: 'red', count: 2 },
      { color: 'yellow', count: 1 },
    ])
    expect(control.damaged).toEqual([
      { color: 'yellow', count: 2 },
      { color: 'red', count: 1 },
    ])
  })
})

describe('the cities and starports in a system', () => {
  const base = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state
  const s = base.board.systems.find((x) => !system(x).isGate)!
  const piece = (color: FactionId, kind: string, n = 0): string =>
    contentsOf(base.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === kind)[n]!
  const [city, port, theirs] = [piece('red', 'City'), piece('red', 'Starport'), piece('yellow', 'City')]
  const empty = fleetsIn(base, s, { red: 1 })
  const built: GameState = {
    ...empty,
    figures: [theirs, port, city].reduce((figures, id) => move(figures, id, Location.system(s)), empty.figures),
    damaged: [port],
  }

  it('are listed by color, cities first, with their damage, and decide nothing', () => {
    expect(systemControl(built, s)).toMatchObject({
      controller: 'red',
      fresh: [{ color: 'red', count: 1 }],
      buildings: [
        { color: 'red', piece: 'City', damaged: false },
        { color: 'red', piece: 'Starport', damaged: true },
        { color: 'yellow', piece: 'City', damaged: false },
      ],
    })
  })

  it('are drawn as their pieces, in a row a system with none has not', () => {
    const facts = (state: GameState): string => renderToStaticMarkup(createElement(SystemFacts, { state, system: s }))
    const row = facts(built).split('>Buildings</span>')[1]!.split('</div>')[0]!
    expect([...row.matchAll(/figure\/([\w-]+)\.webp" alt="([^"]*)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ['r-city', 'city: red'],
      ['r-starport-damaged', 'Damaged starport: red'],
      ['y-city', 'city: yellow'],
    ])
    expect(facts(empty)).not.toContain('Buildings')
  })
})

describe('a campaign', () => {
  // After setup: everyone a regent, red the First.
  let r = startGame(campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed: 5, fates: fatesForSeats(['red', 'yellow', 'blue', 'white']) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  // A system with Imperial ships, cleared of the players' pieces but one red ship and one blue.
  const s = r.state.board.systems.find((x) => here(r.state, x).some((id) => parseFigureId(id).color === 'empire'))!
  const imperial = here(r.state, s).filter((id) => parseFigureId(id).color === 'empire').length
  const table = fleetsIn(r.state, s, { empire: imperial, red: 1, blue: 1 })
  const onTurn = (f: FactionId): GameState => ({ ...table, current: f })

  it("on another's turn the Empire controls it, the regents there command its ships, and it scores for the First Regent", () => {
    const control = systemControl(onTurn('yellow'), s)
    expect(control).toMatchObject({
      controller: 'empire',
      commanding: false,
      imperial: true,
      commanders: ['red', 'blue'],
      scoring: 'red',
    })
    expect(control.fresh).toHaveLength(3)
    expect(control.fresh).toEqual(
      expect.arrayContaining([{ color: 'empire', count: imperial }, { color: 'red', count: 1 }, { color: 'blue', count: 1 }]),
    )
  })

  it("on a regent's own turn the control is theirs, by command; it still scores for the First Regent", () => {
    expect(systemControl(onTurn('blue'), s)).toMatchObject({ controller: 'blue', commanding: true, scoring: 'red' })
  })

  it('with no First Regent it scores for nobody', () => {
    expect(systemControl(withCampaignState(onTurn('yellow'), { firstRegent: undefined }), s).scoring).toBeNull()
  })

  it('beside only damaged Imperial ships the players\' ships decide, for scoring too', () => {
    const hurt = { ...onTurn('yellow'), damaged: here(table, s).filter((id) => id.startsWith('empire/')) }
    expect(systemControl(hurt, s)).toMatchObject({
      controller: undefined,
      commanding: false,
      imperial: false,
      damaged: [{ color: 'empire', count: imperial }],
      commanders: ['red', 'blue'],
      scoring: undefined,
    })
  })

  it('an outlaw commands nothing; with no Imperial ship there is no command to show', () => {
    const outlawed = withCampaignState(onTurn('yellow'), { regents: campaignState(table).regents.filter((f) => f !== 'red') })
    expect(systemControl(outlawed, s).commanders).toEqual(['blue'])
    const plain = r.state.board.systems.find((x) => !here(r.state, x).some((id) => parseFigureId(id).color === 'empire'))!
    expect(systemControl(table, plain)).toMatchObject({ commanders: undefined, imperial: false, scoring: undefined })
  })

  it("in a cluster with one of the Warden's Seats, its Lord and their Vassals there; elsewhere neither", () => {
    const cityIn = (f: FactionId, x: SystemId): string | undefined =>
      here(r.state, x).find((id) => parseFigureId(id).color === f && parseFigureId(id).piece === 'City')
    const at = r.state.board.systems.find((x) => cityIn('red', x) !== undefined)!
    const { cluster } = system(at)
    const cityAlso = (f: FactionId): boolean => r.state.board.systems.some((x) => system(x).cluster === cluster && cityIn(f, x) !== undefined)
    const seated = withCampaignState(r.state, { seats: { [cluster]: cityIn('red', at)! } })
    expect(systemControl(r.state, at).fief).toBeUndefined()
    expect(systemControl(seated, at).fief).toEqual({ lord: 'red', vassals: r.state.factions.filter((f) => f !== 'red' && cityAlso(f)), feast: false })
    const away = r.state.board.systems.find((x) => system(x).cluster !== cluster)!
    expect(systemControl(seated, away).fief).toBeUndefined()
  })
})

describe("a campaign Flagship", () => {
  let r = startGame(campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed: 5, fates: fatesForSeats(['red', 'yellow', 'blue', 'white']) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  // Red gains a Flagship, which is then stood in a system with no Imperial ship, alone.
  const asked = gainFlagship(r.state, 'red', {}, { type: 'chapter/start' })
  if (asked.continue.kind !== 'ask') throw new Error('not asked where the Flagship goes')
  const gained = advance(asked.state, asked.continue.actions[0]!, registry).state
  const s = gained.board.systems.find((x) => !here(gained, x).some((id) => ['empire', 'red'].includes(parseFigureId(id).color)))!
  const alone = fleetsIn(gained, s, {})
  const table: GameState = { ...alone, figures: move(alone.figures, flagshipOf(alone, 'red')!, Location.system(s)) }
  const with_ = (ships: Partial<Record<string, number>>): GameState => {
    const set = fleetsIn(table, s, ships)
    return { ...set, figures: move(set.figures, flagshipOf(set, 'red')!, Location.system(s)) }
  }

  it('is shown beside its player, with no ships of theirs, and controls an empty system', () => {
    expect(systemControl(table, s)).toMatchObject({ controller: 'red', fresh: [{ color: 'red', count: 0, flagship: true }] })
  })

  it('counts as one ship more in the order, and ties one rival ship', () => {
    const tied = systemControl(with_({ yellow: 1 }), s)
    expect(tied.controller).toBeUndefined()
    expect(tied.fresh).toEqual(expect.arrayContaining([{ color: 'red', count: 0, flagship: true }, { color: 'yellow', count: 1 }]))
    const escorted = systemControl(with_({ yellow: 2, red: 2 }), s)
    expect(escorted.controller).toBe('red')
    expect(escorted.fresh).toEqual([
      { color: 'red', count: 2, flagship: true },
      { color: 'yellow', count: 2 },
    ])
  })

  it('is not shown in any other system', () => {
    const other = table.board.systems.find((x) => x !== s)!
    expect(systemControl(table, other).fresh.some((f) => f.flagship === true)).toBe(false)
  })
})

describe('the system under the pointer', () => {
  const base = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state

  it('is the one whose placement point is nearest, within reach', () => {
    for (const id of base.board.systems) {
      const [x, y] = system(id).render.placements[0] ?? system(id).render.anchor
      expect(systemNear(base, x, y)).toBe(id)
    }
  })

  it('is none far from every system', () => {
    expect(systemNear(base, -1000, -1000)).toBeNull()
  })
})

describe('for a watcher, whose map is inert', () => {
  const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

  it('the tip listens on the cell around the map, which is outside what is closed to them', () => {
    const [before, cell] = read('../src/App.tsx').split('<div className="board-cell">')
    expect(cell!.slice(0, cell!.indexOf('</Watching>'))).toMatch(/<Watching canAct=\{acting\}>\s*<Board /)
    // Every wrapper before the cell is closed again, so the cell itself is never inert.
    expect(before!.match(/<Watching /g)?.length ?? 0).toBe(before!.match(/<\/Watching>/g)?.length ?? 0)

    const tip = read('../src/components/SystemTip.tsx')
    expect(tip).toContain("svg?.closest<HTMLElement>('.board-cell')")
    const heard = [...tip.matchAll(/(\w+)\.addEventListener\('(\w+)'/g)].map((m) => `${m[1]} ${m[2]}`)
    expect(heard).toEqual(['cell pointermove', 'cell pointerleave', 'cell pointerdown'])
  })
})
