/**
 * The Prelude's tray (`components/PreludeScreen.tsx`) and what goes on its tiles
 * (`prelude-tiles.ts`): one tile for each thing held, and every action offered on one of them.
 */

import {
  CourtPile,
  Location,
  ResourceSlot,
  TYCOONS_AMBITION,
  TYCOONS_CHARM,
  TYRANTS_EGO,
  WARLORDS_CRUELTY,
  WARLORDS_TERROR,
  applyExternal,
  contentsOf,
  move,
  parseResourceToken,
  register,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Action, Ambition, Continue, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PreludePanel, PreludeScreen } from '../src/components/PreludeScreen.js'
import { byNote, preludeTiles } from '../src/prelude-tiles.js'
import type { PreludeTile } from '../src/prelude-tiles.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()

/** Red's Prelude, holding Mining Interest with every slot it can use full. */
function preludeWithFullSlots() {
  const start = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
  let state: GameState = { ...start.state, courtCards: move(start.state.courtCards, 'bc02', CourtPile.secured('red')) }
  let resources = state.resources
  for (const slot of slotsOf(state, 'red')) {
    if (contentsOf(resources, slot).length === 0) resources = move(resources, supplyOf(resources, 'Fuel')[0]!, slot)
  }
  state = { ...state, resources }
  return applyExternal(
    { state, continue: start.continue },
    { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 },
    registry,
  )
}

const PRELUDE = { type: 'turn/prelude', faction: 'red', suit: 'Aggression', pips: 1 }
const DONE = { type: 'turn/prelude-done', faction: 'red', label: 'Done' }

const newGame = (): RuleResult => startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)

/** Red's tiles for these offers, in a new game. */
const tilesOf = (...offers: readonly Record<string, unknown>[]): PreludeTile[] =>
  preludeTiles(newGame().state, 'red', offers as unknown as Action[])

const tile = (tiles: readonly PreludeTile[], name: string): PreludeTile => {
  const found = tiles.find((t) => t.name === name)
  if (found === undefined) throw new Error(`no tile for ${name} in ${tiles.map((t) => t.name).join(', ')}`)
  return found
}

/** Each choice as its panel reads it: the note over it, then its label and second line. */
const reads = (t: PreludeTile): string[] =>
  byNote(t.choices).flatMap(([note, cs]) => cs.map((c) => [note, c.label, c.under?.text].filter(Boolean).join(' | ')))

/** Red's Prelude in a game with leaders and lore, holding these lore cards. */
function preludeWithLore(cards: readonly string[], change: (s: GameState) => GameState = (s) => s): RuleResult {
  const start = startGame(
    { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1, leadersAndLore: { expansion: true, lorePerPlayer: 1 } },
    registry,
  )
  const state = change({ ...start.state, lores: { ...start.state.lores, red: [...cards] } })
  return applyExternal({ state, continue: start.continue }, PRELUDE as unknown as Action, registry)
}

/** These ambitions declared, with a marker left to declare another. */
const declare = (...ambitions: Ambition[]) => (s: GameState): GameState => ({
  ...s,
  ambitionable: [{ high: 5, low: 3 }],
  declared: ambitions.map((ambition) => ({ ambition, marker: { high: 4, low: 2 }, round: 0 })),
})

const tilesIn = (menu: RuleResult): PreludeTile[] => {
  if (menu.continue.kind !== 'ask') throw new Error('no menu')
  const tiles = preludeTiles(menu.state, 'red', menu.continue.actions)
  // Every action offered is on one tile, but for the ways out.
  const drawn = tiles.flatMap((t) => t.choices.map((c) => c.action))
  const offered = menu.continue.actions.filter((a) => a.type !== 'turn/prelude-done' && a.type !== 'turn/prelude-arrange')
  expect(new Set(drawn)).toEqual(new Set(offered))
  expect(drawn).toHaveLength(offered.length)
  return tiles
}

describe("the Prelude's tiles", () => {
  it('put every steal of one card on one tile, each naming what and whose', () => {
    const steal = (more: object) => ({ type: 'turn/prelude-guild', faction: 'red', card: 'bc20', ...more })
    const tiles = tilesOf(
      steal({ ability: 'silver-tongues-resource', rival: 'yellow', resource: 'Weapon', label: 'Silver Tongues — steal Weapon from yellow' }),
      steal({ ability: 'silver-tongues-resource', rival: 'blue', resource: 'Fuel', token: 'Fuel#1', from: 'Merchant League', label: "Silver Tongues — steal Fuel from blue's Merchant League" }),
      steal({ ability: 'silver-tongues-card', rival: 'blue', stolen: 'bc02', label: 'Silver Tongues — steal Mining Interest from blue' }),
      DONE,
    )
    expect(tiles.filter((t) => t.look === 'card')).toHaveLength(1)
    expect(reads(tile(tiles, 'Silver Tongues'))).toEqual([
      'Steal one of these. Discards this card. | Weapon | yellow',
      "Steal one of these. Discards this card. | Fuel | blue's Merchant League",
      'Steal one of these. Discards this card. | Mining Interest | blue',
    ])
  })

  it("name the place a Cartel steals a rival's frozen resource from", () => {
    const steal = (more: object) => ({ type: 'turn/prelude-guild', faction: 'red', card: 'bc03', ability: 'cartel', resource: 'Material', ...more })
    const tiles = tilesOf(
      steal({ rival: 'yellow', label: 'Material Cartel — steal Material from yellow' }),
      steal({ rival: 'blue', token: 'Material#1', from: 'Imperial Trust', label: "Material Cartel — steal Material from blue's Imperial Trust" }),
      DONE,
    )
    expect(reads(tile(tiles, 'Material Cartel'))).toEqual([
      'Steal one of these. Discards this card. | Material | yellow',
      "Steal one of these. Discards this card. | Material | blue's Imperial Trust",
    ])
  })

  it('do not say Relic Fence is discarded, as it is the one Guild card that is kept', () => {
    const tiles = tilesOf({ type: 'turn/prelude-guild', faction: 'red', card: 'bc24', ability: 'relic-fence', spend: 'Fuel', label: 'Relic Fence — spend Fuel for a Relic' })
    expect(reads(tile(tiles, 'Relic Fence'))).toEqual(['Once a turn, trade a resource for a Relic. You keep this card. | Spend Fuel'])
  })

  /*
   * The four lore actions the tray offered and never drew: it listed the action types it knew, and
   * these were not among them, so no player could take one.
   */
  it('hold the lore cards that clear Outrage', () => {
    const tiles = tilesIn(preludeWithLore([WARLORDS_CRUELTY], (s) => ({ ...s, outraged: { red: ['Weapon'] } })))
    expect(reads(tile(tiles, "Warlord's Cruelty"))).toEqual(['Discards this card. | Clear your Weapon outrage'])
  })

  it("hold Warlord's Terror and Tyrant's Ego, which are kept, with each kind of piece they may return", () => {
    const tiles = tilesIn(
      preludeWithLore([WARLORDS_TERROR, TYRANTS_EGO], (s) => {
        const from = Location.reserve('yellow')
        const piece = (kind: string) => contentsOf(s.figures, from).find((id) => id.toLowerCase().includes(kind))!
        let figures = move(s.figures, piece('ship'), Location.trophies('red'))
        figures = move(figures, contentsOf(figures, Location.reserve('blue')).find((id) => id.includes('Ship'))!, Location.trophies('red'))
        figures = move(figures, piece('agent'), Location.captives('red'))
        // An agent of red's on a Court card, so there is one to secure.
        const mine = contentsOf(figures, Location.reserve('red')).find((id) => id.toLowerCase().includes('agent'))!
        figures = move(figures, mine, Location.court(1))
        return declare('Warlord', 'Tyrant')({ ...s, figures })
      }),
    )
    const terror = tile(tiles, "Warlord's Terror")
    expect(reads(terror)).toEqual([
      'Return a trophy to its owner to influence. You keep this card. | Ship | yellow',
      'Return a trophy to its owner to influence. You keep this card. | Ship | blue',
    ])
    expect(terror.choices.map((c) => c.art?.src)).toEqual([
      expect.stringContaining('figure/y-ship.webp'),
      expect.stringContaining('figure/b-ship.webp'),
    ])
    expect(reads(tile(tiles, "Tyrant's Ego"))).toEqual([
      'Return a captive to its owner to secure. You keep this card. | Agent | yellow',
    ])
  })

  it('name a piece nobody plays, such as an Imperial ship held as a trophy, in the label', () => {
    const back = (piece: string) => ({
      type: 'turn/prelude-spoils', faction: 'red', card: WARLORDS_TERROR, pile: 'trophies', act: 'Influence', piece,
      label: "Warlord's Terror — return it to influence",
    })
    const terror = tile(tilesOf(back('empire/Ship/1'), back('free/City/1'), back('blights/Blight/1'), DONE), "Warlord's Terror")
    expect(terror.choices.map((c) => [c.label, c.under])).toEqual([
      ['Imperial Ship', undefined],
      ['Free City', undefined],
      ['Blight', undefined],
    ])
    expect(terror.choices.every((c) => c.art !== undefined)).toBe(true)
  })

  it("hold both halves of Tycoon's Charm on one tile, and say which discards it", () => {
    const tiles = tilesIn(
      preludeWithLore([TYCOONS_CHARM], (s) => {
        let resources = s.resources
        const [first] = slotsOf(s, 'red')
        for (const slot of slotsOf(s, 'red')) {
          for (const t of contentsOf(resources, slot)) resources = move(resources, t, ResourceSlot.supply(parseResourceToken(t).resource))
        }
        resources = move(resources, supplyOf(resources, 'Fuel')[0]!, first!)
        return declare('Tycoon')({ ...s, resources, outraged: { red: ['Material'] } })
      }),
    )
    const read = reads(tile(tiles, "Tycoon's Charm"))
    expect(read).toContain('Discards this card. | Clear your Material outrage')
    expect(read).toContain('Trade as many as you like, one at a time. You keep this card. | Relic | for Fuel')
    expect(read).toHaveLength(5)
  })

  it("hold Tycoon's Ambition, a choice for each ambition it may declare", () => {
    const tiles = tilesIn(preludeWithLore([TYCOONS_AMBITION], declare('Tycoon')))
    const read = reads(tile(tiles, "Tycoon's Ambition"))
    expect(read).toContain('Discards all your Material and Fuel. You keep this card. | Declare Empath')
    expect(read).toHaveLength(4)
  })

  it('give an action nobody planned for a tile of its own, by its label', () => {
    const tiles = tilesOf({ type: 'campaign/new-thing', faction: 'red', label: 'New Thing: do something' }, DONE)
    expect(reads(tile(tiles, 'New Thing'))).toEqual(['Do something'])
  })
})

describe('the Prelude screen', () => {
  it("draws the Pathfinder's Uncovering Clues as one tile, a choice for each type that pays", () => {
    const search = (resource: string) => ({
      type: 'campaign/pathfinder-search',
      faction: 'red',
      system: '4-Arrow',
      resource,
      then: PRELUDE,
      label: `Uncovering Clues: spend ${resource} to search 4-Arrow`,
    })
    const clues = tile(tilesOf(search('Weapon'), search('Psionic'), DONE), 'Uncovering Clues')
    expect(reads(clues)).toEqual([
      'Search 4-Arrow for a Clue or the Portal, then take its gains. | Spend Weapon',
      'Search 4-Arrow for a Clue or the Portal, then take its gains. | Spend Psionic',
    ])
    expect(clues.choices[0]!.art?.src).toContain('icon/weapon.webp')
  })

  it("draws the Hegemon's Planting Banners with the Banner's art and its planet", () => {
    const plant = { type: 'campaign/hegemon-plant', faction: 'red', system: '4-Arrow', then: PRELUDE, label: 'Planting Banners: place a Banner at 4-Arrow' }
    const banners = tile(tilesOf(plant, DONE), 'Planting Banners')
    expect(banners.art).toContain('figure/banner.webp')
    expect(banners.choices.map((c) => [c.label, c.title])).toEqual([['Plant a Banner at 4-Arrow', 'Planting Banners: place a Banner at 4-Arrow']])
  })

  it("draws the Pacifist's Witnesses as one tile, a choice for each planet with one to turn", () => {
    const flip = (system: string) => ({
      type: 'campaign/witness-flip',
      faction: 'red',
      system,
      then: PRELUDE,
      label: `Witnesses: turn the Witness at ${system} to Psionic and take it`,
    })
    const witnesses = tile(tilesOf(flip('2-Arrow'), flip('5-Hex'), DONE), 'Witnesses')
    expect(witnesses.choices.map((c) => c.label)).toEqual(['At 2-Arrow', 'At 5-Hex'])
    expect(witnesses.art).toContain('figure/witness.webp')
  })

  it('draws a tile for a resource held only on a card that spends as a slot does', () => {
    const start = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry)
    // Red's slots emptied, and 2 Psionic on a pile that is red's to spend, as the Well of Empathy is.
    let resources = register(start.state.resources, 'well')
    for (const slot of slotsOf(start.state, 'red')) {
      for (const token of contentsOf(resources, slot)) resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
    }
    for (const token of supplyOf(resources, 'Psionic').slice(-2)) resources = move(resources, token, 'well')
    const onCard: GameState = {
      ...start.state,
      resources,
      hooks: { ...start.state.hooks, alsoSpendable: (s, f) => (f === 'red' ? contentsOf(s.resources, 'well') : undefined) },
    }
    const menu = applyExternal({ state: onCard, continue: start.continue }, { type: 'turn/prelude', faction: 'red', suit: 'Construction', pips: 1 }, registry)
    const html = renderToStaticMarkup(createElement(PreludeScreen, { state: menu.state, cont: menu.continue }))
    expect(html).toContain('<span class="pr-name">Psionic</span>')
    expect(html).toContain('<span class="pr-count">×2</span>')
  })

  it('draws The Young Light as a card placed by a played Faithful card, not discarded', () => {
    const by = (taken: string, target: string) => ({
      type: 'campaign/place-by',
      faction: 'red',
      card: 'f08-16',
      taken,
      from: 'blue',
      then: PRELUDE,
      label: `The Young Light: place it by ${target}`,
    })
    const light = tile(tilesOf(by('Faithful-5', "blue's Faithful 5"), by('Faithful-2', "blue's face-down Faithful card"), DONE), 'The Young Light')
    // The face-down card is not named.
    expect(light.choices.map((c) => c.label)).toEqual(["Place it by blue's Faithful 5", "Place it by blue's face-down Faithful card"])
    expect(byNote(light.choices).map(([note]) => note)).toEqual(['Placed by a played Faithful card until the round ends, for a non-Event card from your hand.'])
  })

  it('draws a Guild card with nothing to do as a plain discard, its name said once', () => {
    const interest = tile(tilesIn(preludeWithFullSlots()), 'Mining Interest')
    expect(interest.choices.map((c) => [c.label, c.quiet])).toEqual([['Discard with no effect', true]])
  })

  it('draws the tray with no choice in it, as each is in the panel its tile opens', () => {
    const menu = preludeWithFullSlots()
    const html = renderToStaticMarkup(createElement(PreludeScreen, { state: menu.state, cont: menu.continue }))
    expect(html).toContain('<span class="pr-name">Mining Interest</span>')
    expect(html).not.toContain('Discard with no effect')
    const nothing = (): void => {}
    const panel = renderToStaticMarkup(createElement(PreludePanel, { tile: tile(tilesIn(menu), 'Mining Interest'), onPick: nothing, onRead: nothing }))
    expect(panel).toContain('Discard with no effect')
    expect(panel).toContain('title="Read Mining Interest"')
  })
})
