/**
 * The Empire sheet's door at the foot of the ambition column.
 *
 * It was a toolbar button; it moved under the ambition track to keep the header to one row
 * (docs/10 section 2ca). The column draws it only when given somewhere to send the click, which
 * the app does for a game with an Empire, so a base game has no panel.
 *
 * And the Cartels' supply, drawn as a count on the row of the ambition it counts toward, and the
 * Ideals of a Believer kept for Act II, with the ambitions they close. And a kept Magnate's: a
 * Monopoly's supply on its row, the War Profiteer marker, and who has each in the supply below.
 *
 * And the ambitions added for Act III, the Guardian's Edenguard and the Naturalist's Blightkin:
 * each one's tile in the art, its row, and what the Guardian's lore
 * closes.
 *
 * Rendered to markup, with no browser.
 */

import {
  DOCTRINAL_FAITH,
  TRUST,
  WAR_PROFITEERING,
  campaignOptions,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '@arcs/campaign'
import { AMBITIONS, Continue, CourtPile, IRE_OF_THE_KEEPERS, IRE_OF_THE_TYCOONS, OATH_OF_PEACE, ResourceSlot, VOW_OF_SURVIVAL, contentsOf, isResourceToken, move, place, slotsOf, startGame, supplyOf } from '@arcs/engine'
import type { Ambition, FactionId, GameState, Resource } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { ambitionLayout } from '../src/ambition-layout.js'
import { AmbitionTrack, blightkinTip, closedAmbitions, edenguardTip, monopolyTip, supplyClaims, warlordTip } from '../src/components/AmbitionTrack.js'
import { hasEmpire } from '../src/components/EmpireSheet.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()

// The track positions its tooltips in a layout effect, which a server render warns about and
// skips. The warning says nothing about the markup asserted here.
const quiet = vi.spyOn(console, 'error')
beforeAll(() => {
  quiet.mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('useLayoutEffect does nothing on the server')) return
    process.stderr.write(`${args.map(String).join(' ')}\n`)
  })
})
afterAll(() => quiet.mockRestore())

function campaign(): GameState {
  return startGame(campaignOptions({ factions: ['red', 'yellow', 'blue', 'white'], seed: 3, fates: fatesForSeats(['red', 'yellow', 'blue', 'white']) }), registry).state
}

describe('the ambition column', () => {
  it('ends with the Empire panel when it has somewhere to open the sheet', () => {
    const state = campaign()
    expect(hasEmpire(state)).toBe(true)
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state, onEmpire: () => {} }))
    expect(markup).toContain('class="empire-panel"')
    expect(markup).toMatch(/class="empire-panel"[^>]*>Empire<\/button><button[^>]*>Crisis<\/button><button[^>]*>Edicts<\/button><\/div><\/div>$/)
  })

  it('has no Empire panel without one, as in a base game', () => {
    const state = startGame({ factions: ['red', 'yellow', 'blue', 'white'], seed: 3, board: 'Board4MixUp1' }).state
    expect(hasEmpire(state)).toBe(false)
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state }))
    expect(markup).not.toContain('empire-panel')
  })
})

describe("the Cartels' supply on the ambition rows", () => {
  /**
   * The Magnate's Material, Psionic, Relic and Weapon Cartels held by red. Each count sits on the
   * row its supply counts toward: Tycoon, Empath and Keeper. The Weapon Cartel's counts toward
   * none, by its errata, so it has no count.
   */
  it('draws each on the row of its ambition, and the Weapon Cartel on none', () => {
    const base = startGame({ factions: ['red', 'yellow', 'blue'], seed: 3, board: 'Board3MixUp' }).state
    const held = ['f03-07', 'f03-09', 'f03-10', 'f03-11']
    const state = { ...base, courtCards: place(base.courtCards, held, CourtPile.secured('red')) }
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state })).replaceAll('&#x27;', "'")
    const counts = [...markup.matchAll(/<span class="amb-cartel" style="top:([\d.]+%)[^"]*" data-tip="([^"]*)"/g)]
    expect(counts.map((m) => [m[1], m[2]!.slice(0, m[2]!.indexOf(':'))])).toEqual([
      ['27.5%', "red's Material Cartel"],
      ['93.5%', "red's Psionic Cartel"],
      ['77%', "red's Relic Cartel"],
    ])
    expect(counts[1]![2]).toContain("count toward red's Empath")
  })
})

describe("the kept Believer's Ideals", () => {
  /** Act II with yellow the Believer: Zeal up, a Wisdom Ideal on Tycoon and a Zeal one on Empath. */
  const faith = (): GameState => {
    const base = campaign()
    return withCampaignState(
      { ...base, act: 2 },
      {
        laws: [DOCTRINAL_FAITH],
        fates: { ...campaignState(base).fates, yellow: 'believer' },
        faith: { doctrine: 'Zeal', ideals: { Tycoon: 'Wisdom', Empath: 'Zeal' } },
      },
    )
  }

  it('are drawn in the boxes of their ambitions, each on its side', () => {
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state: faith() })).replaceAll('&#x27;', "'")
    const drawn = [...markup.matchAll(/class="amb-ideal" style="top:([\d.]+)%" data-tip="Ideal of (\w+)\. ([^"]*)"/g)]
    // Above the middle of Tycoon's box, at 27.5%, and of Empath's, at 93.5%.
    expect(drawn.map((m) => [Math.round(Number(m[1])), m[2]])).toEqual([[25, 'Wisdom'], [91, 'Zeal']])
    expect(drawn[0]![3]).toContain('you may declare Tycoon only while the Doctrine is Wisdom')
    expect(drawn[0]![3]).toContain("Winning it advances yellow's objective by the Power it pays.")
    expect([...markup.matchAll(/aria-label="Ideal of (\w+)"/g)].map((m) => m[1])).toEqual(['Wisdom', 'Zeal'])
    expect(renderToStaticMarkup(createElement(AmbitionTrack, { state: campaign() }))).not.toContain('amb-ideal')
  })

  it("say why an ambition is closed, to a player whose Faithful card cannot declare it", () => {
    const declare = Continue.ask('yellow', AMBITIONS.slice(1).map((ambition) => ({ type: 'ambition/declare', faction: 'yellow', ambition })), 'declare')
    const played = (cardId: string): GameState => ({ ...faith(), roundPlays: [{ faction: 'yellow', cardId, kind: 'lead' }] })
    expect(closedAmbitions(played('Faithful-5'), declare)).toEqual([['Tycoon', 'Tycoon closed: its Ideal is Wisdom']])
    // Nothing is closed to a card of a deck suit, nor in a game with no Doctrine.
    expect(closedAmbitions(played('Aggression-5'), declare)).toEqual([])
    expect(closedAmbitions({ ...campaign(), roundPlays: played('Faithful-5').roundPlays }, declare)).toEqual([])
    // Witnesses declares Empath and nothing else, so it says nothing of the rest.
    const witnesses = Continue.ask('yellow', [{ type: 'campaign/witness-declare', faction: 'yellow', ambition: 'Empath' }], 'declare')
    expect(closedAmbitions(played('Faithful-5'), witnesses)).toEqual([])
  })
})

describe("the Redeemer's Ire of the Keepers", () => {
  const base = campaign()
  const state: GameState = { ...base, act: 3, lores: { ...base.lores, yellow: [IRE_OF_THE_KEEPERS] } }
  const asks = (faction: FactionId, type: string, ...ambitions: Ambition[]) =>
    Continue.ask(faction, [...ambitions.map((ambition) => ({ type, faction, ambition })), { type: 'ambition/skip-declare', faction }], 'declare')

  it('says why Keeper is closed, where there is a choice of ambitions', () => {
    const any = asks('yellow', 'ambition/declare', 'Tycoon', 'Tyrant', 'Warlord', 'Empath')
    expect(closedAmbitions(state, any)).toEqual([['Keeper', 'Keeper closed: you hold Ire of the Keepers']])
    // A card that declares one ambition closes no other, and Keeper is open to everyone else.
    expect(closedAmbitions(state, asks('yellow', 'ambition/declare', 'Tyrant'))).toEqual([])
    // A Faithful card declares any, even where the laws on faith leave it one.
    const led = (cardId: string): GameState => ({ ...state, roundPlays: [{ faction: 'yellow', cardId, kind: 'lead' }] })
    expect(closedAmbitions(led('Aggression-3'), asks('yellow', 'ambition/declare', 'Tyrant'))).toEqual([])
    expect(closedAmbitions(led('Faithful-8'), asks('yellow', 'ambition/declare', 'Tyrant'))).toEqual([
      ['Keeper', 'Keeper closed: you hold Ire of the Keepers'],
    ])
    expect(closedAmbitions(state, asks('red', 'ambition/declare', ...AMBITIONS))).toEqual([])
    // Rebuke of the Keepers offers Keeper and nothing else.
    expect(closedAmbitions(state, asks('red', 'campaign/rebuke-declare', 'Keeper'))).toEqual([])
  })
})

describe("the Peacekeeper's Oath of Peace and the Survivalist's Vow of Survival", () => {
  const holding = (lore: string): GameState => ({ ...campaign(), act: 3, lores: { yellow: [lore] } })
  const asks = (...ambitions: Ambition[]) =>
    Continue.ask('yellow', ambitions.map((ambition) => ({ type: 'ambition/declare', faction: 'yellow', ambition })), 'declare')

  it('say why Warlord and Tyrant are closed, where there is a choice of ambitions', () => {
    const [oath, vow] = [holding(OATH_OF_PEACE), holding(VOW_OF_SURVIVAL)]
    expect(closedAmbitions(oath, asks('Tycoon', 'Tyrant', 'Keeper', 'Empath'))).toEqual([['Warlord', 'Warlord closed: you hold Oath of Peace']])
    expect(closedAmbitions(vow, asks('Tycoon', 'Warlord', 'Keeper', 'Empath'))).toEqual([['Tyrant', 'Tyrant closed: you hold Vow of Survival']])
    // A card that declares one ambition closes no other.
    expect(closedAmbitions(oath, asks('Tyrant'))).toEqual([])
    expect(closedAmbitions(vow, asks('Warlord'))).toEqual([])
  })

  it('say whose card it is to anyone but the player asked', () => {
    expect(closedAmbitions(holding(OATH_OF_PEACE), asks('Tycoon', 'Tyrant', 'Keeper', 'Empath'), false)).toEqual([
      ['Warlord', 'Warlord closed: yellow holds Oath of Peace'],
    ])
  })
})

describe("the Guardian's Edenguard", () => {
  const base = campaign()
  const state: GameState = {
    ...base,
    act: 3,
    ambitions: AMBITIONS.flatMap((a): readonly Ambition[] => (a === 'Tycoon' ? [a, 'Edenguard'] : [a])),
    lores: { ...base.lores, yellow: [IRE_OF_THE_TYCOONS] },
  }
  const asks = (faction: FactionId, ...ambitions: Ambition[]) =>
    Continue.ask(faction, [...ambitions.map((ambition) => ({ type: 'ambition/declare', faction, ambition })), { type: 'ambition/skip-declare', faction }], 'declare')

  it('leaves the panel of any other game as the board prints it', () => {
    const layout = ambitionLayout(AMBITIONS)
    expect([layout.height, layout.width, layout.slices, layout.tiles]).toEqual([1224, 1, [{ from: 0, to: 1224, down: 0 }], []])
    expect(AMBITIONS.map((a) => Number(layout.row(a).toFixed(3)))).toEqual([0.275, 0.44, 0.605, 0.77, 0.935])
    expect(renderToStaticMarkup(createElement(AmbitionTrack, { state: base }))).not.toContain('Edenguard')
  })

  it('has its tile under Tycoon, and every box below it moved down by its height', () => {
    const plain = ambitionLayout(AMBITIONS)
    const layout = ambitionLayout(state.ambitions)
    const [tile] = layout.tiles
    expect(layout.height).toBe(plain.height + tile!.height)
    // It is narrower by as much as it is longer, so it is as tall on the screen.
    expect(layout.width * layout.height).toBeCloseTo(plain.height, 6)
    // The art is cut once, with nothing of it lost, and the tile fills the gap.
    expect(layout.slices).toEqual([
      { from: 0, to: tile!.top, down: 0 },
      { from: tile!.top, to: plain.height, down: tile!.height },
    ])
    const px = (l: typeof layout, a: Ambition): number => Math.round(l.row(a) * l.height)
    expect(px(layout, 'Tycoon')).toBe(px(plain, 'Tycoon'))
    expect(px(layout, 'Edenguard')).toBe(Math.round(tile!.top + tile!.height / 2))
    for (const a of ['Tyrant', 'Warlord', 'Keeper', 'Empath'] as const) expect(px(layout, a)).toBe(px(plain, a) + tile!.height)
    expect(Math.round(layout.hex * layout.height)).toBe(Math.round(plain.hex * plain.height))
  })

  it('draws the tile, with what each player has, and a marker declared there on its row', () => {
    const declared = [{ ambition: 'Edenguard' as const, marker: { high: 5, low: 3 }, round: 1 }]
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state: { ...state, declared } }))
    expect(markup.match(/class="ambition-tile"/g)).toHaveLength(1)
    const layout = ambitionLayout(state.ambitions)
    const top = /<img class="amb-marker[^"]*"[^>]*alt="[^"]*"[^>]*style="left:45%;top:([\d.]+)%"/.exec(markup)?.[1]
    expect(Number(top)).toBeCloseTo(layout.row('Edenguard') * 100, 3)
    expect(edenguardTip(state)).toMatch(/^Edenguard: control the most Material and Fuel planets\..* Now: red \d, yellow \d, blue \d, white \d\.$/)
  })

  it('says why Tycoon is closed to who holds Ire of the Tycoons, wherever Edenguard is offered', () => {
    const closed = [['Tycoon', 'Tycoon closed: you hold Ire of the Tycoons']]
    expect(closedAmbitions(state, asks('yellow', 'Edenguard', 'Tyrant', 'Warlord', 'Keeper', 'Empath'))).toEqual(closed)
    expect(closedAmbitions(state, asks('yellow', 'Edenguard'))).toEqual(closed)
    // A card that declares another ambition closes nothing, and Tycoon is open to everyone else.
    expect(closedAmbitions(state, asks('yellow', 'Tyrant'))).toEqual([])
    expect(closedAmbitions(state, asks('red', 'Tycoon', 'Edenguard'))).toEqual([])
  })
})

describe("the Naturalist's Blightkin", () => {
  const base = campaign()
  const added = (...names: Ambition[]): readonly Ambition[] =>
    AMBITIONS.flatMap((a): readonly Ambition[] => [a, ...names.filter((n) => (n === 'Edenguard' ? 'Tycoon' : 'Empath') === a)])
  const px = (ambitions: readonly Ambition[], a: Ambition): number => {
    const layout = ambitionLayout(ambitions)
    return Math.round(layout.row(a) * layout.height)
  }

  it('has its tile at the foot of the art, under Empath, and moves no other box', () => {
    const layout = ambitionLayout(added('Blightkin'))
    const [tile] = layout.tiles
    expect(layout.slices).toEqual([{ from: 0, to: 1224, down: 0 }])
    expect([tile!.top, layout.height, layout.width * layout.height]).toEqual([1224, 1224 + tile!.height, 1224])
    for (const a of AMBITIONS) expect(px(added('Blightkin'), a)).toBe(px(AMBITIONS, a))
    expect(px(added('Blightkin'), 'Blightkin')).toBe(Math.round(1224 + tile!.height / 2))
  })

  it('goes with the Edenguard, each under its own box', () => {
    const both = added('Edenguard', 'Blightkin')
    const layout = ambitionLayout(both)
    expect(layout.tiles.map((t) => [t.ambition, t.top])).toEqual([['Edenguard', 425], ['Blightkin', 1224 + layout.tiles[0]!.height]])
    expect(layout.slices.map((s) => s.to - s.from).reduce((sum, h) => sum + h, 0)).toBe(1224)
    const order = both.map((a) => px(both, a))
    expect(order).toEqual([...order].sort((x, y) => x - y))
    const markup = renderToStaticMarkup(createElement(AmbitionTrack, { state: { ...base, act: 3, ambitions: both } }))
    expect(markup.match(/class="ambition-tile"/g)).toHaveLength(2)
    expect(markup).toContain('data-tip="Edenguard: control the most Material and Fuel planets.')
    expect(markup).toContain('data-tip="Blightkin: control the most systems with fresh Blight.')
  })

  it('says what it counts, and what each player has', () => {
    const state: GameState = { ...base, ambitions: added('Blightkin') }
    expect(blightkinTip(state)).toMatch(/^Blightkin: .* declares Empath may declare it instead\. Now: red \d, yellow \d, blue \d, white \d\.$/)
  })
})

describe("the kept Magnate's Monopolies", () => {
  /** Act II with yellow the Magnate, everything back in the supply, and these Monopolies held. */
  const market = (monopolies: Partial<Record<Resource, FactionId>>): GameState => {
    const base = campaign()
    let { resources } = base
    for (const [id, at] of base.resources.at) {
      if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(id.split('-')[0] as Resource))
    }
    return withCampaignState(
      { ...base, act: 2, resources },
      { laws: [WAR_PROFITEERING], monopolies, fates: { ...campaignState(base).fates, yellow: 'magnate' } },
    )
  }
  const having = (state: GameState, faction: FactionId, ...kinds: Resource[]): GameState => {
    let { resources } = state
    for (const r of kinds) resources = move(resources, supplyOf(resources, r)[0]!, slotsOf(state, faction).find((s) => contentsOf(resources, s).length === 0)!)
    return { ...state, resources }
  }
  const drawn = (state: GameState): string => renderToStaticMarkup(createElement(AmbitionTrack, { state })).replaceAll('&#x27;', "'")

  it("draws each held one's supply on the row it counts toward, the Weapon Monopoly's on Warlord by the law", () => {
    const state = market({ Material: 'red', Fuel: 'red', Weapon: 'blue', Psionic: 'white' })
    const counts = [...drawn(state).matchAll(/<span class="amb-cartel" style="top:([\d.]+%);left:(\d+%)[^"]*" data-tip="([^"]*)">(\d+)</g)]
    expect(counts.map((m) => [m[1], m[2], m[3]!.slice(0, m[3]!.indexOf(':')), m[4]])).toEqual([
      ['27.5%', '48%', "red's Material Monopoly", '5'],
      ['27.5%', '62%', "red's Fuel Monopoly", '5'],
      ['93.5%', '48%', "white's Psionic Monopoly", '5'],
      ['60.5%', '48%', "blue's Weapon Monopoly", '5'],
    ])
    expect(supplyClaims(withCampaignState(state, { laws: undefined })).map((c) => c.resource)).toEqual(['Material', 'Fuel', 'Psionic'])
    expect(supplyClaims(market({}))).toEqual([])
  })

  it("puts the War Profiteer marker on the Warlord box, with each player's count, Weapons apart", () => {
    const state = having(market({ Weapon: 'blue' }), 'red', 'Weapon')
    expect(drawn(state)).toContain('aria-label="War Profiteer"')
    expect(warlordTip(state)).toContain(
      'Now: red 1 (0 Trophies, 1 Weapon), yellow 0 (0 Trophies, 0 Weapons), blue 4 (0 Trophies, 4 Weapons), white 0 (0 Trophies, 0 Weapons).',
    )
    expect(drawn(campaign())).not.toContain('War Profiteer')
  })

  it('stands the marker beside an Ideal in the same box', () => {
    const both = withCampaignState(market({}), { laws: [WAR_PROFITEERING, DOCTRINAL_FAITH], faith: { doctrine: 'Zeal', ideals: { Warlord: 'Zeal' } } })
    const places = [...drawn(both).matchAll(/class="amb-ideal" style="([^"]*)"/g)].map((m) => m[1])
    expect(places).toHaveLength(2)
    expect(new Set(places).size).toBe(2)
  })

  it('says by each supply who has its Monopoly, or how near anyone is to it', () => {
    const state = having(market({ Relic: 'blue' }), 'red', 'Fuel', 'Fuel')
    expect(monopolyTip(state, 'Fuel')).toBe(
      'Nobody has the Fuel Monopoly. Of the 5 Fuel in play, red has 2. More than half takes it when the Edicts resolve. Click to read the card.',
    )
    expect(monopolyTip(state, 'Material')).toContain('nobody has any')
    expect(monopolyTip(state, 'Relic')).toContain('blue has the Relic Monopoly: what is left in the supply counts as theirs, and they cannot spend it.')
    expect(monopolyTip(state, 'Relic')).toContain('blue has 5')
    // Someone past half of it is told of before the Edicts give it to them.
    let { resources } = state
    for (const id of supplyOf(resources, 'Material').slice(0, 3)) resources = move(resources, id, TRUST)
    const { firstRegent } = campaignState(state)
    expect(monopolyTip({ ...state, resources }, 'Material')).toContain(`${firstRegent} takes it when the Edicts resolve, with more than half.`)
    const html = drawn(state)
    expect(html.match(/class="supply-chip monopoly held"/g)).toHaveLength(1)
    expect(html.match(/class="supply-chip monopoly"/g)).toHaveLength(4)
    // A game without them has the plain counts, which are no buttons.
    expect(drawn(campaign())).not.toContain('monopoly')
    expect(drawn(campaign()).match(/<span class="supply-chip/g)).toHaveLength(5)
  })
})
