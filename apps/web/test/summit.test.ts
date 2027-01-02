/**
 * The Summit dialog, read off asks the engine made.
 *
 * A Summit is twenty-odd kinds of option over eight views. What is checked is that each view draws
 * every option it was given (an option nobody draws is a Summit nobody can finish), that the
 * deal sheet says what is in the deal, and that everyone at the table may watch.
 */

import {
  COUNCIL_SLOT,
  Favors,
  GUILD_NEGOTIATIONS,
  HEARTH,
  KNOWLEDGE_SET_FREE,
  MONOPOLY_CONSENT,
  campaignOptions,
  demandCards,
  fatesForSeats,
  golemToken,
  withCampaignState,
} from '@arcs/campaign'
import type { FateId, SummitItem } from '@arcs/campaign'
import {
  CourtPile,
  GOLEM_HEARTH,
  Location,
  ResourceSlot,
  advance,
  heldTokens,
  isProtected,
  parseResourceToken,
  slotsOf,
  supplyOf,
  applyExternal,
  contentsOf,
  courtCard,
  courtSlots,
  move,
  parseFigureId,
  place,
  register,
  startGame,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { fateArt } from '../src/campaign-art.js'
import { DemandAnswer, DemandCards } from '../src/components/AskModal.js'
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

  it('asks each player the floor has not reached if they are done, and tags those who are', () => {
    const { floor } = views()
    /** What `f` is asked beside the floor, as their own page has it. */
    const own = (r: RuleResult, f: FactionId): RuleResult => ({ ...r, continue: viewFor(r.continue, { kind: 'seat', faction: f }) })
    const early = own(floor, 'blue')
    for (const only of ask(early).actions) {
      expect(surfaceFor({ ...ask(early), actions: [only] })).toBe('summit')
    }
    const html = drawn(early)
    expect(html).toContain('>Stay in</button>')
    expect(html).toContain(">I&#x27;m done</button>")
    expect(text(html)).toContain('Done passes for the rest of this Summit. You can still be offered deals.')
    expect(text(html)).not.toContain('The Summit ends when')
    expect(buttons(html)).toBe(ask(early).actions.length)
    expect(html).not.toContain('class="sm-out"')

    const done = choose(early, "I'm done")
    expect(drawn(done).match(/class="sm-out">Done</g)).toHaveLength(1)
    expect(text(drawn(done))).toMatch(/blue [^]*? Done/)
    // It counts as a pass from then on, and once only when the floor has gone over them.
    expect(text(drawn(done))).toContain('1 of 4 have passed.')
    const onward = choose(done, 'Pass')
    expect(ask(onward).faction).toBe('white')
    expect(text(drawn(onward))).toContain('2 of 4 have passed.')
    // At their own floor it is beside the pass.
    expect(drawn(floor)).toMatch(/>Pass<\/button><button[^>]*>I&#x27;m done<\/button>/)
  })

  it('lets one who is done refuse a deal and rejoin', () => {
    const { floor } = views()
    const done = choose({ ...floor, continue: viewFor(floor.continue, { kind: 'seat', faction: 'blue' }) }, "I'm done")
    const put = choose(choose(choose(done, 'Offer blue a deal'), 'yellow promises blue a Favor'), 'Offer the deal to blue')
    const html = drawn(put)
    for (const label of ['Accept the deal', 'Refuse it', 'Refuse it and rejoin']) expect(html.split(`>${label}</button>`)).toHaveLength(2)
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

  describe('a deal among three or more', () => {
    /** Yellow's deal with blue, white brought in: drawn up, offered, and accepted by one. */
    const three = (): Record<'pair' | 'brought' | 'drafted' | 'answer' | 'second', RuleResult> => {
      const pair = views()['empty']!
      const brought = choose(pair, 'Bring white into the deal')
      const drafted = ['yellow promises blue a Favor', 'blue promises white a Favor', 'white promises yellow a Favor'].reduce(choose, brought)
      const answer = choose(drafted, 'Offer the deal to blue and white')
      return { pair, brought, drafted, answer, second: choose(answer, 'Accept the deal') }
    }

    it('draws every option of each question', () => {
      const { pair, brought } = three()
      const four = choose(brought, 'Bring red into the deal')
      for (const [name, r] of Object.entries({ ...three(), four, part: choose(four, 'red promises blue a Favor') })) {
        expect(surfaceFor(r.continue), name).toBe('summit')
        expect(buttons(drawn(r)), name).toBe(ask(r).actions.length)
      }
      expect(text(drawn(pair))).toMatch(/Bring into the deal: \+ white \+ red Offer nothing/)
    })

    it('has a side for each of them, and says who each thing goes to', () => {
      const { brought, drafted } = three()
      const blank = text(drawn(brought))
      for (const f of ['yellow', 'blue', 'white']) expect(blank).toMatch(new RegExp(`${f} gives (× )?Nothing Add To `))
      expect(text(drawn(drafted))).toMatch(/yellow gives A Favor to blue × .*blue gives A Favor to white × .*white gives A Favor to yellow ×/)
      // What could be added is under a heading for each of the others, with how many there are.
      const count = (from: string, to: string): number =>
        ask(brought).actions.filter((a) => (a['item'] as SummitItem | undefined)?.from === from && (a['item'] as SummitItem).to === to).length
      expect(blank).toContain(`blue gives × Nothing Add To yellow ${count('blue', 'yellow')} `)
      expect(blank).toContain(` To white ${count('blue', 'white')} `)
    })

    it('has a cross beside each player who may be left out, and on nobody once each has a part', () => {
      const { pair, brought, drafted } = three()
      const crosses = (r: RuleResult): string[] => [...drawn(r).matchAll(/aria-label="(Leave [^"]+)"/g)].map((m) => m[1]!)
      expect(crosses(pair)).toEqual([])
      expect(crosses(brought)).toEqual(['Leave blue out of the deal', 'Leave white out of the deal'])
      expect(crosses(drafted)).toEqual([])
    })

    it('tells everyone who has accepted it, and who has still to', () => {
      const { drafted, answer, second } = three()
      expect(text(drawn(drafted))).not.toContain('carried out only if')
      expect(text(drawn(answer))).toContain('It is carried out only if blue and white both accept.')
      expect(ask(second).faction).toBe('white')
      expect(text(drawn(second))).toContain('blue has accepted. It is carried out only if white accepts too.')
      for (const r of [answer, second]) {
        expect(drawn(r)).not.toContain('sm-take')
        expect(text(drawn(r))).not.toContain('Bring into the deal')
      }
      // A deal of two says none of it: there is only the one answer.
      expect(text(drawn(views()['answer']!))).not.toContain('carried out only if')
    })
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
      const { also = [], ...first } = ask(r)
      for (const f of SEATS) {
        // Everyone sees the same dialog, options and all, once they have answered what they are asked.
        const own = also.find((a) => a.faction === f)
        expect(viewFor(cont, { kind: 'seat', faction: f })).toEqual(own ?? first)
        expect(canAct(cont, { kind: 'seat', faction: f })).toBe(f === first.faction || own !== undefined)
      }
      expect(viewFor(cont, { kind: 'spectator' })).toEqual(first)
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

/**
 * White the Advocate, with Guild Negotiations in play and blue holding Arms Union and Gatekeepers.
 * Yellow, whose Summit it is, holds two of blue's Favors, and `whites` of white's.
 */
function guildTable(whites = 0): GameState {
  let state = owed(owed(table({ white: 'advocate' }), 'yellow', 'blue', 2), 'yellow', 'white', whites)
  let { courtCards } = state
  for (const id of ['bc11', 'bc08']) {
    courtCards = courtCards.at.has(id) ? move(courtCards, id, CourtPile.secured('blue')) : place(courtCards, [id], CourtPile.secured('blue'))
  }
  state = { ...state, act: 2, courtCards }
  return withCampaignState(state, { laws: [GUILD_NEGOTIATIONS] })
}

describe("a Guild card in a Summit, with an Advocate's Guild Negotiations", () => {
  const floor = (): RuleResult => choose(choose(offered(guildTable()), 'Call a Summit'), 'Open the Negotiations')
  const drafted = (): RuleResult => choose(choose(floor(), 'Offer blue a deal'), 'blue gives yellow Arms Union')
  const answer = (): RuleResult => choose(choose(drafted(), 'yellow promises blue a Favor'), 'Offer the deal to blue')
  const consent = (): RuleResult => choose(answer(), 'Accept the deal')
  const forcing = (whites: number): RuleResult =>
    choose(choose(offered(guildTable(whites)), 'Call a Summit'), /^Return Favors to blue/)

  it('claims both consents, and draws every option of each question', () => {
    const force = choose(forcing(0), 'blue gives yellow Arms Union (2 Favors, if white consents)')
    for (const [name, r] of Object.entries({ drafted: drafted(), answer: answer(), consent: consent(), forcing: forcing(1), force })) {
      expect(surfaceFor(r.continue), name).toBe('summit')
      expect(buttons(drawn(r)), name).toBe(ask(r).actions.length)
    }
  })

  it('has a heading of its own on the sheet, with the cards by name', () => {
    const empty = choose(floor(), 'Offer blue a deal')
    expect(text(drawn(empty))).toMatch(/Transfer Guild Support 2 .*(Arms Union .*Gatekeepers|Gatekeepers .*Arms Union)/)
    expect(text(drawn(drafted()))).toMatch(/blue gives yellow Arms Union × Add /)
  })

  it("says that the Advocate will be asked, only while there is a Guild card in the deal", () => {
    const empty = choose(floor(), 'Offer blue a deal')
    const line = 'If blue accepts, the deal needs the consent of: white , the Advocate, for the Guild card'
    expect(text(drawn(empty))).not.toContain('consent')
    expect(text(drawn(drafted()))).toContain(line)
    expect(text(drawn(answer()))).toContain(line)
  })

  it('says so of a deal among three, until each rival has accepted and then after', () => {
    let r = choose(choose(floor(), 'Offer blue a deal'), 'Bring red into the deal')
    r = choose(choose(choose(r, 'blue gives yellow Arms Union'), 'yellow promises red a Favor'), 'Offer the deal to blue and red')
    const over = 'the deal needs the consent of: white , the Advocate, for the Guild card'
    expect(text(drawn(r))).toContain(`If blue and red accept, ${over}`)
    r = choose(r, 'Accept the deal')
    expect(text(drawn(r))).toContain(`If blue and red accept, ${over}`)
    r = choose(r, 'Accept the deal')
    expect(ask(r).faction).toBe('white')
    expect(text(drawn(r))).toContain('blue and red have accepted. The deal waits for the consent of: white , the Advocate')
    expect(text(drawn(r))).not.toContain('carried out only if')
  })

  it('gives the Advocate the same sheet to answer', () => {
    const asked = consent()
    expect(ask(asked).faction).toBe('white')
    const said = text(drawn(asked))
    expect(said).toMatch(/yellow gives blue A Favor blue gives yellow Arms Union/)
    expect(said).toContain('blue has accepted. The deal waits for the consent of: white , the Advocate, for the Guild card')
    expect(said).toContain('Refuse your consent')
    expect(said).toContain('Consent to the deal')
    expect(drawn(asked)).not.toContain('sm-take')
  })

  it('prices one forced in the Call to Order both ways', () => {
    const asking = text(drawn(forcing(0)))
    expect(asking).toContain('Arms Union 2 Favors if white consents')
    expect(asking).not.toContain('and 1 of white')
    const paying = text(drawn(forcing(1)))
    expect(paying).toContain('Arms Union 2 Favors if white consents')
    expect(paying).toContain('Arms Union 2 Favors and 1 of white')
  })

  it('and shows the Advocate the card, what is paid for it, and that a refusal costs nothing', () => {
    const force = choose(forcing(0), 'blue gives yellow Arms Union (2 Favors, if white consents)')
    expect(ask(force).faction).toBe('white')
    expect(drawn(force)).toContain('alt="Arms Union"')
    const said = text(drawn(force))
    expect(said).toContain('yellow would return 2 Favors to blue , who would have to give up this card.')
    expect(said).toContain('Nothing is paid if you refuse.')
  })
})

describe('a resource in a Summit, with a kept Magnate\'s Monopoly Consent', () => {
  /** The table above, with blue holding a Relic and a Fuel too, and these Monopolies held. */
  const goods = (monopolies: Partial<Record<Resource, FactionId>>, whites = 0): GameState => {
    const state = guildTable(whites)
    let { resources } = state
    for (const s of slotsOf(state, 'blue')) for (const id of contentsOf(resources, s)) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
    const slots = slotsOf(state, 'blue')
    // The Relic in the slot that is cheaper to take from, which yellow's two Favors of blue's
    // cover.
    resources = move(resources, supplyOf(resources, 'Fuel')[0]!, slots[0]!)
    resources = move(resources, supplyOf(resources, 'Relic')[0]!, slots[1]!)
    return withCampaignState({ ...state, resources }, { monopolies, laws: [GUILD_NEGOTIATIONS, MONOPOLY_CONSENT] })
  }
  const sheet = (state: GameState): RuleResult => choose(choose(choose(offered(state), 'Call a Summit'), 'Open the Negotiations'), 'Offer blue a deal')

  it('names each player whose consent the deal needs, and what each has a say over', () => {
    let r = choose(choose(sheet(goods({ Relic: 'white', Fuel: 'red' })), /^blue gives yellow .*Relic/), /^blue gives yellow .*Fuel/)
    expect(text(drawn(r))).toContain(
      'If blue accepts, the deal needs the consent of: white , who has the Relic Monopoly, for the Relic red , who has the Fuel Monopoly, for the Fuel',
    )
    // And white as the Advocate too, once there is a Guild card in it.
    r = choose(r, 'blue gives yellow Arms Union')
    expect(text(drawn(r))).toContain('white , the Advocate, for the Guild card, and who has the Relic Monopoly, for the Relic')
    r = choose(choose(choose(r, 'Offer the deal to blue'), 'Accept the deal'), 'Consent to the deal')
    expect(ask(r).faction).toBe('red')
    expect(text(drawn(r))).toContain('blue has accepted. The deal waits for the consent of: red , who has the Fuel Monopoly, for the Fuel')
    expect(buttons(drawn(r))).toBe(ask(r).actions.length)
  })

  it('says nothing of a resource nobody has the Monopoly of, or that a player to the deal has', () => {
    for (const monopolies of [{}, { Relic: 'blue' }, { Relic: 'yellow' }] as const) {
      expect(text(drawn(choose(sheet(goods(monopolies)), /^blue gives yellow .*Relic/)))).not.toContain('consent')
    }
  })

  it('shows its holder the Monopoly and what is paid, for one forced in the Call to Order', () => {
    const forcing = choose(choose(offered(goods({ Relic: 'white' }, 1)), 'Call a Summit'), /^Return Favors to blue/)
    const said = text(drawn(forcing))
    expect(said).toMatch(/Relic \d Favors? if white consents/)
    expect(said).toMatch(/Relic \d Favors? and 1 of white/)
    const force = choose(forcing, /^blue gives yellow .*Relic.*if white consents/)
    expect(ask(force).faction).toBe('white')
    expect(surfaceFor(force.continue)).toBe('summit')
    expect(drawn(force)).toContain('alt="Relic Monopoly"')
    expect(text(drawn(force))).toContain('who would have to give up 1 Relic. It needs your consent, as you have the Relic Monopoly.')
    expect(buttons(drawn(force))).toBe(ask(force).actions.length)
  })
})

describe("the Advocate's Demand", () => {
  /** The question of the edict itself, off the same table: white has no Guild card but its own. */
  const demand = (state: GameState): RuleResult =>
    advance(state, { type: 'campaign/advocates-demand', then: { type: 'round/end' } }, registry)

  it("draws every rival's Guild card, each with its button or with why it is closed", () => {
    const state = guildTable()
    const r = demand(state)
    expect(surfaceFor(r.continue)).toBe('modal')
    const names = ask(r).actions.filter((a) => a.type === 'campaign/advocate-name')
    const cards = demandCards(state, 'white')
    const html = renderToStaticMarkup(createElement(DemandCards, { state, advocate: 'white', names }))
    expect(names.length).toBeGreaterThan(1)
    expect(buttons(html)).toBe(names.length)
    expect(html.split('class="am-card-slot').length - 1).toBe(cards.length)
    expect(html.split('am-closed').length - 1).toBe(cards.filter((c) => c.closed !== undefined || c.only !== undefined).length)
    // Under a protected one, what it is sure to get. Of blue's other cards nothing is said: blue would choose.
    const sure = (said: string): number => said.split('Can only give you a Favor').length - 1
    expect(sure(text(html))).toBe(cards.filter((c) => c.closed === undefined && isProtected(c.card)).length)
    for (const { card } of cards) expect(html).toContain(`alt="${courtCard(card).name}"`)

    const spent = (...of: FactionId[]): GameState => {
      let figures = register(state.figures, 'test:spent')
      for (const f of of) {
        for (const id of contentsOf(figures, Location.reserve(f))) if (parseFigureId(id).piece === 'Agent') figures = move(figures, id, 'test:spent')
      }
      return { ...state, figures }
    }
    const drawnFor = (s: GameState): string => {
      const open = ask(demand(s)).actions.filter((a) => a.type === 'campaign/advocate-name')
      return text(renderToStaticMarkup(createElement(DemandCards, { state: s, advocate: 'white', names: open })))
    }
    // White wants the card, and is told beforehand where it cannot come, and where it must.
    expect(sure(drawnFor(spent('white')))).toBe(names.length)
    expect(drawnFor(spent('blue'))).toContain('Demand Must give you the card')

    // With an agent of nobody's to give, each is closed, and says so.
    const closed = renderToStaticMarkup(createElement(DemandCards, { state: spent(...SEATS), advocate: 'white', names: [] }))
    expect(buttons(closed)).toBe(0)
    expect(text(closed)).toContain('Neither white nor blue has an agent to give as a Favor')
  })

  it('then the card, with its holder\'s two answers', () => {
    const state = guildTable()
    const r = choose(demand(state), 'Demand Arms Union from blue')
    expect(ask(r).faction).toBe('blue')
    expect(surfaceFor(r.continue)).toBe('modal')
    const html = renderToStaticMarkup(createElement(DemandAnswer, { state: r.state, answers: ask(r).actions }))
    expect(html).toContain('alt="Arms Union"')
    expect(buttons(html)).toBe(2)
    expect(text(html)).toMatch(/Give white Arms Union, and take 1 Favor from them .*Keep Arms Union, and give white 1 Favor/)
  })
})

/**
 * White the Caretaker, with Knowledge Set Free in play. Blue holds two lore cards, and the Golem Hearth
 * with an Awake and a Sleeping Golem on it. Yellow, whose Summit it is, holds two of blue's Favors.
 */
function loreTable(): GameState {
  const state = owed(table({ white: 'caretaker' }), 'yellow', 'blue', 2)
  const resources = move(move(state.resources, golemToken('warrior'), HEARTH), golemToken('seeker'), HEARTH)
  return withCampaignState(
    { ...state, act: 2, resources, lores: { blue: ['lore01', GOLEM_HEARTH] } },
    { laws: [KNOWLEDGE_SET_FREE], awakeGolems: [golemToken('warrior')] },
  )
}

describe("lore and Golems in a Summit, with a Caretaker's Knowledge Set Free", () => {
  const called = (): RuleResult => choose(offered(loreTable()), 'Call a Summit')
  const empty = (): RuleResult => choose(choose(called(), 'Open the Negotiations'), 'Offer blue a deal')
  const drafted = (): RuleResult => choose(choose(empty(), 'blue gives yellow Tool Priests'), 'blue gives yellow a Sleeping Golem')
  const forcing = (): RuleResult => choose(called(), /^Return Favors to blue/)

  it('has a heading of its own for each, with the cards by name and a Sleeping Golem not named', () => {
    const said = text(drawn(empty()))
    expect(said).toMatch(/Transfer Lore 2 .*Tool Priests .*Golem Hearth/)
    expect(said).toMatch(/Transfer Golem 2 .*(The Awake Warrior Golem .*A Sleeping Golem|A Sleeping Golem .*The Awake Warrior Golem)/)
    expect(said).not.toContain('Seeker')
    expect(text(drawn(drafted()))).toMatch(/blue gives yellow Tool Priests × A Sleeping Golem × Add /)
  })

  it('draws every option of each question, and asks nobody else to consent', () => {
    const answer = choose(drafted(), 'Offer the deal to blue')
    for (const [name, r] of Object.entries({ empty: empty(), drafted: drafted(), answer, forcing: forcing() })) {
      expect(surfaceFor(r.continue), name).toBe('summit')
      expect(buttons(drawn(r)), name).toBe(ask(r).actions.length)
      expect(text(drawn(r)), name).not.toContain('consent')
    }
    expect(ask(answer).faction).toBe('blue')
  })

  it('prices a Golem forced in the Call to Order, and offers no lore there', () => {
    const said = text(drawn(forcing()))
    expect(said).toContain('The Awake Warrior Golem 2 Favors')
    expect(said).not.toContain('Tool Priests')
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
    expect(giftArt(state, { kind: 'resource', from, to, resource: 'Relic', league: true })).toContain('icon/relic.webp')
    // A kept Advocate's Transfer Guild Support: the card by name, drawn as its suit.
    expect(phrase({ kind: 'guild', from, to, card: 'bc11' })).toBe('Arms Union')
    expect(giftArt(state, { kind: 'guild', from, to, card: 'bc11' })).toContain('icon/weapon.webp')
    // A kept Caretaker's Transfer Lore, with no picture, and Transfer Golem, drawn as its face.
    expect(phrase({ kind: 'lore', from, to, card: 'lore01' })).toBe('Tool Priests')
    expect(giftArt(state, { kind: 'lore', from, to, card: 'lore01' })).toBeNull()
    const golem = { kind: 'golem', from, to, golem: golemToken('warrior') } as const
    expect(phrase(golem)).toBe('A Sleeping Golem')
    expect(giftArt(state, golem)).toContain('icon/golem-sleep.webp')
    const awake = withCampaignState(state, { awakeGolems: [golemToken('warrior')] })
    expect(giftPhrase(awake, golem)).toBe('The Awake Warrior Golem')
    expect(giftArt(awake, golem)).toContain('icon/golem-warrior.webp')
  })

  it('says when a piece goes home to its own player', () => {
    expect(phrase({ kind: 'favor', from, to, of: 'blue' })).toBe("blue's own Favor, returned")
    expect(phrase({ kind: 'captive', from, to, of: 'blue', piece: 'Agent' })).toBe("blue's own agent, held as a captive, returned")
    expect(phrase({ kind: 'trophy', from, to, of: 'blue', piece: 'Ship' })).toBe("blue's own ship, held as a trophy, returned")
  })

  it('is drawn as the piece or token that moves', () => {
    expect(giftArt(state, { kind: 'cede', from, to, piece: 'Ship', system: '1-Arrow', damaged: true })).toContain('figure/y-ship-damaged.webp')
    expect(giftArt(state, { kind: 'cede', from, to, piece: 'Starport', system: '1-Arrow', damaged: false })).toContain('figure/y-starport.webp')
    expect(giftArt(state, { kind: 'promise', from, to })).toContain('figure/y-agent.webp')
    expect(giftArt(state, { kind: 'delegate', from, to, slot: 1 })).toContain('figure/y-agent.webp')
    // A Favor, a Captive and a Trophy are somebody else's piece.
    expect(giftArt(state, { kind: 'favor', from, to, of: 'white' })).toContain('figure/w-agent.webp')
    expect(giftArt(state, { kind: 'trophy', from, to, of: 'empire', piece: 'Ship' })).toContain('figure/imperial-ship.webp')
    expect(giftArt(state, { kind: 'trophy', from, to, of: 'blights', piece: 'Blight' })).toContain('figure/blight.webp')
    expect(giftArt(state, { kind: 'resource', from, to, resource: 'Fuel' })).toContain('icon/fuel.webp')
    expect(giftArt(state, { kind: 'invite', from, to })).toBeNull()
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
