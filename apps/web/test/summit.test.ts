/**
 * The Summit dialog, read off asks the engine made.
 *
 * A Summit is fifteen kinds of option over six views. What is checked is that each view draws
 * every option it was given (an option nobody draws is a Summit nobody can finish), that the
 * deal sheet says what is in the deal, and that everyone at the table may watch.
 */

import { COUNCIL_SLOT, Favors, campaignOptions, fatesForSeats, withCampaignState } from '@arcs/campaign'
import type { FateId, SummitItem } from '@arcs/campaign'
import {
  CourtPile,
  Location,
  ResourceSlot,
  advance,
  heldTokens,
  parseResourceToken,
  slotsOf,
  supplyOf,
  applyExternal,
  contentsOf,
  courtCard,
  courtSlots,
  move,
  parseFigureId,
  startGame,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { fateArt } from '../src/campaign-art.js'
import { SummitBody } from '../src/components/SummitModal.js'
import { canAct, viewFor } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'
import { giftArt, giftPhrase } from '../src/summit.js'
import { surfaceFor } from '../src/surfaces.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
type Ask = Extract<Continue, { kind: 'ask' }>

/** A campaign after setup: everyone a regent, red the First, ships and cities on the map. */
function table(fates: Partial<Record<FactionId, FateId>> = {}): GameState {
  let r = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, fates) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** `holder` holding `n` of `of`'s agents as Favors. */
function owed(state: GameState, holder: FactionId, of: FactionId, n: number): GameState {
  const agents = contentsOf(state.figures, Location.reserve(of)).filter((id) => parseFigureId(id).piece === 'Agent')
  let figures = state.figures
  for (const id of agents.slice(0, n)) figures = move(figures, id, Favors(holder))
  return { ...state, figures }
}

const ask = (r: RuleResult): Ask => {
  if (r.continue.kind !== 'ask') throw new Error(`not an ask: ${r.continue.kind}`)
  return r.continue
}
const labels = (r: RuleResult): string[] => ask(r).actions.map((a) => String(a['label']))
const choose = (r: RuleResult, label: string | RegExp): RuleResult => {
  const pick = ask(r).actions.find((a) =>
    typeof label === 'string' ? a['label'] === label : label.test(String(a['label'])),
  )
  if (pick === undefined) throw new Error(`not offered "${String(label)}": ${labels(r).join(' | ')}`)
  return advance(r.state, pick, registry)
}
/** Yellow is offered a Summit. What follows it is never reached here. */
const offered = (state: GameState): RuleResult =>
  advance(state, { type: 'campaign/summit-offer', faction: 'yellow', then: { type: 'round/end' } }, registry)

const drawn = (r: RuleResult): string => renderToStaticMarkup(createElement(SummitBody, { state: r.state, cont: ask(r) }))
const buttons = (html: string): number => html.split('<button').length - 1
const text = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')

/**
 * The dialog's views, each reached by play. Yellow holds two of blue's Favors, the Council is
 * Decided, and one of blue's resources sits in the slot that costs two keys to raid.
 */
function views(): Record<string, RuleResult> {
  const set = withCampaignState(owed(table(), 'yellow', 'blue', 2), { council: 'decided' })
  const token = contentsOf(set.resources, ResourceSlot.citySlot('blue', 0))[0]!
  const state = { ...set, resources: move(set.resources, token, ResourceSlot.citySlot('blue', 3)) }
  const call = offered(state)
  const order = choose(call, 'Call a Summit')
  const favors = choose(order, /^Return Favors to blue/)
  const floor = choose(order, 'Open the Negotiations')
  const empty = choose(floor, 'Offer blue a deal')
  const drafted = choose(choose(empty, 'yellow promises blue a Favor'), /^blue cedes a ship in/)
  const answer = choose(drafted, 'Offer the deal to blue')
  return { call, order, favors, floor, empty, drafted, answer }
}

describe('the Summit dialog', () => {
  it('claims every question of a Summit, and draws every option of each', () => {
    for (const [name, r] of Object.entries(views())) {
      expect(surfaceFor(r.continue), name).toBe('summit')
      // One control for each option the engine gave: none dropped, none invented.
      expect(buttons(drawn(r)), name).toBe(ask(r).actions.length)
    }
  })

  it('draws an option it has no view for as a labelled button', () => {
    const r = views()['floor']!
    const extra: Action = { type: 'campaign/summit-novel', faction: 'yellow', label: 'Something new' }
    const widened: RuleResult = { ...r, continue: { ...ask(r), actions: [...ask(r).actions, extra] } }
    const html = drawn(widened)
    expect(buttons(html)).toBe(ask(r).actions.length + 1)
    expect(text(html)).toContain('Something new')
  })

  it('keeps the table in view: each standing, and who holds whose Favors', () => {
    const { call, order } = views()
    for (const r of [call, order]) {
      const said = text(drawn(r))
      // Each row is the seat, its fate, and its standing.
      expect(said).toContain('red Steward First Regent')
      expect(said).toContain('yellow Founder Regent Favors held: 2 × blue')
      expect(said).toContain('white Advocate Regent No Favors held')
    }
    // An outlaw is named as one.
    const outlaw = withCampaignState(table(), { regents: ['red', 'blue', 'white'] })
    expect(text(drawn(offered(outlaw)))).toContain('yellow Founder Outlaw')
  })

  it('gives each player a row, with the face of the fate they play', () => {
    const fates = { red: 'steward', yellow: 'founder', blue: 'partisan', white: 'caretaker' } as const
    const html = drawn(offered(table(fates)))
    const said = text(html)
    expect(said).toContain('red Steward First Regent')
    expect(said).toContain('yellow Founder Regent')
    expect(said).toContain('blue Partisan Regent')
    expect(said).toContain('white Caretaker Regent')
    // A face a row, each the fate's own.
    const count = (part: string): number => html.split(part).length - 1
    expect(count('class="sm-seat"')).toBe(SEATS.length)
    expect(count('sm-face')).toBe(SEATS.length)
    for (const fate of Object.values(fates)) expect(count('<img src="' + fateArt(fate).card), fate).toBe(1)
  })

  it('prices what Favors would force, and words the Call to Order as the engine does', () => {
    const { order, favors } = views()
    const said = text(drawn(order))
    for (const label of ['Return Favors to blue (2 held)', 'Petition the Council', 'Leave the Empire', 'Open the Negotiations']) {
      expect(said).toContain(label)
    }
    const prices = text(drawn(favors))
    // Headed as a side of a deal sheet is, since it is read the same way.
    expect(prices).toContain('blue gives yellow')
    expect(prices).toMatch(/A ship in \S+ 1 Favor /)
    // The resource in the two-key slot is the dearer one.
    expect(prices).toMatch(/ 2 Favors /)
    expect(prices).toContain('Back')
  })

  it('counts the passes at the floor', () => {
    const { floor } = views()
    expect(text(drawn(floor))).toContain('The Summit ends when all 4 players pass in a row.')
    expect(text(drawn(floor))).not.toContain('have passed')
    const blue = choose(floor, 'Pass')
    expect(ask(blue).faction).toBe('blue')
    expect(text(drawn(blue))).toContain('1 of 4 have passed.')
    expect(text(drawn(blue))).toContain('Offer yellow a deal')
  })

  it('draws a deal as a side for each player, and gives the rival the same sheet to answer', () => {
    const { empty, drafted, answer } = views()
    const blank = text(drawn(empty))
    expect(blank).toContain('yellow gives blue Nothing')
    expect(blank).toContain('blue gives yellow Nothing')
    // What could be added sits on the side of the player who would give it: only yellow holds
    // a Favor of blue's to hand back.
    expect(blank).toMatch(/yellow gives blue Nothing Add .*blue's own Favor, returned.* blue gives yellow Nothing/)
    expect(blank).not.toMatch(/blue gives yellow Nothing Add .*blue's own Favor, returned/)
    expect(blank).toContain('Offer nothing')
    expect(blank).not.toContain('Offer the deal to blue')

    const sheet = text(drawn(drafted))
    // Each side holds what its player gives, each with its cross, and under it what could
    // still be added.
    expect(sheet).toMatch(/yellow gives blue A Favor × Add /)
    expect(sheet).toMatch(/blue gives yellow A ship in \S+ × Add /)
    expect(sheet).toContain('Offer the deal to blue')

    const asked = text(drawn(answer))
    expect(ask(answer).faction).toBe('blue')
    expect(asked).toMatch(/yellow gives blue A Favor blue gives yellow A ship in \S+ Refuse it/)
    expect(asked).not.toContain('Add')
    expect(asked).toContain('Refuse it')
    expect(asked).toContain('Accept the deal')
    // An offered deal is answered whole: nothing in it can be taken out.
    expect(drawn(answer)).not.toContain('sm-take')
  })

  it('puts a cross on each action that can come out of the deal, and none on one a later action needs', () => {
    const { drafted, empty } = views()
    const crosses = (r: RuleResult): string[] =>
      drawn(r)
        .split('class="sm-take"')
        .slice(1)
        .map((part) => /title="([^"]*)"/.exec(part)![1]!)
    expect(crosses(drafted)).toEqual(['Take back: yellow promises blue a Favor', 'Take back: blue cedes a ship in 1-Crescent to yellow'])

    // Blue can return yellow's Favor only once yellow has promised it, so the promise keeps its place.
    const returned = choose(choose(empty, 'yellow promises blue a Favor'), 'blue returns a Favor to yellow')
    expect(crosses(returned)).toEqual(['Take back: blue returns a Favor to yellow'])
    expect(buttons(drawn(returned))).toBe(ask(returned).actions.length)
    // Its cross is drawn dead, with the reason, on the promise and nowhere else.
    expect(drawn(returned).split('sm-take-held').length - 1).toBe(1)
    expect(drawn(returned).split('sm-take-held')[0]!.split('<li>').pop()).toContain('A Favor')
    expect(drawn(returned)).toContain('A later action in the deal depends on this one.')
    expect(drawn(drafted)).not.toContain('sm-take-held')
    // A way to take back that matches nothing on the sheet is still a button.
    const stray: Action = { type: 'campaign/summit-unadd', faction: 'yellow', index: 7, label: 'Take back: something else' }
    const widened: RuleResult = { ...returned, continue: { ...ask(returned), actions: [...ask(returned).actions, stray] } }
    expect(buttons(drawn(widened))).toBe(ask(returned).actions.length + 1)
    expect(text(drawn(widened))).toContain('Take back: something else')
  })

  it('groups what could be added or forced under the five Negotiation actions', () => {
    const { empty, favors } = views()
    const html = drawn(empty)
    // A heading that opens for each action with a choice in it, with how many it holds.
    const headings = (part: string): string[] =>
      part
        .split('<summary')
        .slice(1)
        .map((s) => text(s.split('</summary>')[0]!.replace(/^[^>]*>/, '')).trim())
    const [yellows, blues] = html.split('class="sm-side"').slice(1)
    // After setup a player has ships to cede and Favors or resources to transfer, and no agents
    // in the Court to delegate.
    const counted = (from: FactionId): string[] => {
      const kinds = ask(empty)
        .actions.filter((a) => a.type === 'campaign/summit-add' && (a['item'] as SummitItem).from === from)
        .map((a) => (a['item'] as SummitItem).kind)
      const cede = kinds.filter((k) => k === 'cede').length
      const transfer = kinds.filter((k) => k !== 'cede' && k !== 'promise').length
      expect(cede).toBeGreaterThan(1)
      expect(cede + transfer + 1).toBe(kinds.length)
      return [`Cede Control ${cede}`, `Transfer Asset ${transfer}`]
    }
    expect(headings(yellows!)).toEqual(counted('yellow'))
    expect(headings(blues!)).toEqual(counted('blue'))
    // One heading open at a time on a side, and the two sides apart.
    expect(yellows).toContain('<details class="sm-cat" name="sm-add-yellow">')
    expect(blues).toContain('<details class="sm-cat" name="sm-add-blue">')
    // What goes into a deal is agreed, not bought: nothing on the sheet has a price.
    expect(html).not.toContain('sm-cost')
    // Promise Favor has nothing to open: it is the button.
    expect(text(yellows!)).toContain('Promise Favor')
    expect(yellows!.split('class="sm-add sm-cat-row"').length - 1).toBe(1)
    // A kind of action no heading claims is drawn all the same, as itself.
    const novel: Action = {
      type: 'campaign/summit-add',
      faction: 'yellow',
      item: { kind: 'novel', from: 'yellow', to: 'blue' },
      label: 'yellow does something new for blue',
    }
    const widened: RuleResult = { ...empty, continue: { ...ask(empty), actions: [...ask(empty).actions, novel] } }
    expect(buttons(drawn(widened))).toBe(ask(empty).actions.length + 1)
    expect(drawn(widened)).toContain('title="yellow does something new for blue"')
    // What is forced is under the same headings, each option with its price.
    const forced = drawn(favors)
    expect(headings(forced).map((h) => h.replace(/ \d+$/, ''))).toEqual(['Cede Control', 'Transfer Asset'])
    expect(forced.split('class="sm-cost"').length - 1).toBe(ask(favors).actions.filter((a) => a.type === 'campaign/summit-force').length)
  })

  it('is open to the whole table, and answered only by the player asked', () => {
    for (const r of Object.values(views())) {
      const cont = r.continue
      const asked = ask(r).faction
      for (const f of SEATS) {
        // Everyone sees the same dialog, options and all.
        expect(viewFor(cont, { kind: 'seat', faction: f })).toBe(cont)
        expect(canAct(cont, { kind: 'seat', faction: f })).toBe(f === asked)
      }
      expect(viewFor(cont, { kind: 'spectator' })).toBe(cont)
      expect(canAct(cont, { kind: 'spectator' })).toBe(false)
    }
  })

  it('hands on what a Summit leads to: the heir to the dialog, a full row to the slot board', () => {
    // The First Regent leaves with the other three tied for the tile.
    const order = advance(table(), { type: 'campaign/summit-call', faction: 'red', then: { type: 'round/end' } }, registry)
    const heir = choose(order, /^Leave the Empire/)
    expect(ask(heir).actions.every((a) => a.type === 'campaign/first-regent')).toBe(true)
    expect(surfaceFor(heir.continue)).toBe('modal')
    // And the Call to Order is the Summit's again once it is answered.
    expect(surfaceFor(choose(heir, 'Give the First Regent tile to blue').continue)).toBe('summit')
  })
})

describe('what a Negotiation action gives', () => {
  const state = table()
  const from: FactionId = 'yellow'
  const to: FactionId = 'blue'
  const phrase = (item: SummitItem): string => giftPhrase(state, item)

  it('is worded without its players, which the sheet\'s side already names', () => {
    expect(phrase({ kind: 'invite', from, to })).toBe('An invitation into the Empire')
    expect(phrase({ kind: 'cede', from, to, piece: 'Ship', system: '1-Arrow', damaged: false })).toBe('A ship in 1-Arrow')
    expect(phrase({ kind: 'cede', from, to, piece: 'City', system: '1-Hex', damaged: true })).toBe('A damaged city in 1-Hex')
    expect(phrase({ kind: 'delegate', from, to, slot: COUNCIL_SLOT })).toBe("An agent's place on Imperial Council")
    expect(phrase({ kind: 'promise', from, to })).toBe('A Favor')
    expect(phrase({ kind: 'favor', from, to, of: 'white' })).toBe('A Favor of white')
    expect(phrase({ kind: 'captive', from, to, of: 'white', piece: 'Agent' })).toBe('A captive: white agent')
    expect(phrase({ kind: 'trophy', from, to, of: 'empire', piece: 'Ship' })).toBe('A trophy: empire ship')
    expect(phrase({ kind: 'resource', from, to, resource: 'Relic' })).toBe('Relic')
    // The Magnate's Merchant League: the one way its frozen resources leave it.
    expect(phrase({ kind: 'resource', from, to, resource: 'Relic', league: true })).toBe('Relic, from the Merchant League')
    expect(giftArt({ kind: 'resource', from, to, resource: 'Relic', league: true })).toContain('icon/relic.webp')
  })

  it('says when a piece goes home to its own player', () => {
    expect(phrase({ kind: 'favor', from, to, of: 'blue' })).toBe("blue's own Favor, returned")
    expect(phrase({ kind: 'captive', from, to, of: 'blue', piece: 'Agent' })).toBe("blue's own agent, held as a captive, returned")
    expect(phrase({ kind: 'trophy', from, to, of: 'blue', piece: 'Ship' })).toBe("blue's own ship, held as a trophy, returned")
  })

  it('is drawn as the piece or token that moves', () => {
    expect(giftArt({ kind: 'cede', from, to, piece: 'Ship', system: '1-Arrow', damaged: true })).toContain('figure/y-ship-damaged.webp')
    expect(giftArt({ kind: 'cede', from, to, piece: 'Starport', system: '1-Arrow', damaged: false })).toContain('figure/y-starport.webp')
    expect(giftArt({ kind: 'promise', from, to })).toContain('figure/y-agent.webp')
    expect(giftArt({ kind: 'delegate', from, to, slot: 1 })).toContain('figure/y-agent.webp')
    // A Favor, a Captive and a Trophy are somebody else's piece.
    expect(giftArt({ kind: 'favor', from, to, of: 'white' })).toContain('figure/w-agent.webp')
    expect(giftArt({ kind: 'trophy', from, to, of: 'empire', piece: 'Ship' })).toContain('figure/imperial-ship.webp')
    expect(giftArt({ kind: 'trophy', from, to, of: 'blights', piece: 'Blight' })).toContain('figure/blight.webp')
    expect(giftArt({ kind: 'resource', from, to, resource: 'Fuel' })).toContain('icon/fuel.webp')
    expect(giftArt({ kind: 'invite', from, to })).toBeNull()
  })

  it('names a Court card by the slot it is in now', () => {
    const slot = courtSlots(SEATS.length)[0]!
    const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
    expect(phrase({ kind: 'delegate', from, to, slot })).toBe(`An agent's place on ${courtCard(card).name}`)
  })
})

describe('the Magnate in the Summit dialog', () => {
  /** Yellow plays the Magnate and holds exactly `resources`; the Negotiations are open at yellow's floor. */
  function floor(resources: readonly string[]): RuleResult {
    const set = table({ yellow: 'magnate' })
    let tracker = set.resources
    for (const id of heldTokens(tracker, slotsOf(set, 'yellow'))) {
      tracker = move(tracker, id, ResourceSlot.supply(parseResourceToken(id).resource))
    }
    resources.forEach((r, i) => {
      tracker = move(tracker, supplyOf(tracker, r as 'Relic').at(-1)!, ResourceSlot.citySlot('yellow', i))
    })
    return choose(choose(offered({ ...set, resources: tracker }), 'Call a Summit'), 'Open the Negotiations')
  }

  it('draws the export at the floor beside the deals and the pass', () => {
    const r = floor(['Relic', 'Fuel', 'Fuel'])
    const html = drawn(r)
    expect(surfaceFor(r.continue)).toBe('summit')
    expect(buttons(html)).toBe(ask(r).actions.length)
    expect(text(html)).toContain('Export 3 resources to the Galactic Core')
    // Not offered, not drawn.
    expect(text(drawn(floor(['Relic', 'Fuel'])))).not.toContain('Galactic Core')
  })

  it('draws each resource that could go as its token, and the ones already chosen', () => {
    const first = choose(floor(['Relic', 'Fuel', 'Fuel', 'Material']), 'Export 3 resources to the Galactic Core')
    const html = drawn(first)
    expect(surfaceFor(first.continue)).toBe('summit')
    expect(buttons(html)).toBe(ask(first).actions.length)
    for (const r of ['material', 'fuel', 'relic']) expect(html).toContain(`icon/${r}.webp`)
    expect(text(html)).toContain('Nothing is discarded until the third is chosen.')
    expect(html).not.toContain('sm-export-chosen')

    const third = choose(choose(first, 'Discard Fuel'), 'Discard Fuel')
    const chosen = drawn(third)
    expect(buttons(chosen)).toBe(ask(third).actions.length)
    // Both Fuels are shown as chosen, and Fuel is no longer offered.
    expect(chosen.split('class="sm-export-chosen"').length - 1).toBe(2)
    expect(text(chosen)).toContain('Chosen:')
    expect(labels(third)).toEqual(['Discard Material', 'Discard Relic', 'Back'])
  })
})
