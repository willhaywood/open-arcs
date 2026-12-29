/**
 * An event's stops on screen (`components/EventStop.tsx`, `event-step.ts`).
 *
 * The engine's side, that each step is resolved and held before the next, is the campaign's
 * `steps.test.ts`. Here: the stop has a surface, the panel says what the step holds and draws a
 * control for the one option, the map is told which systems to mark, and through the store a
 * whole game stops at every step with no screen opening over the board.
 */

import {
  ADVOCATES_DEMAND,
  EVENT_CONTINUE,
  GAIN_MONOPOLIES,
  IMPERIAL_QUORUM,
  POLICY_NAME,
  campaignOptions,
  campaignState,
  fatesForSeats,
  withCampaignState,
} from '@arcs/campaign'
import type { EventRoll, EventStep } from '@arcs/campaign'
import { Location, OATH_OF_PEACE, applyExternal, contentsOf, move, parseFigureId, startGame } from '@arcs/engine'
import type { Continue, FactionId, GameState } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { EventStop, EventStopBody, headOf } from '../src/components/EventStop.js'
import {
  CRISIS_RULE,
  blightSum,
  leftWords,
  stepMarks,
  stepShown,
  stoodWords,
  struckWords,
  withoutName,
} from '../src/event-step.js'
import { canAct, viewFor } from '../src/multiplayer/seat.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'
import { isPublicSurface, surfaceFor } from '../src/surfaces.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
type Ask = Extract<Continue, { kind: 'ask' }>

/** A campaign after setup: everyone a regent, red the First. */
function table(): GameState {
  let r = startGame(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

const ROLL: EventRoll = { chapter: 1, round: 2, roller: 'yellow', outcome: 'crises', cluster: 4, symbol: 'Hex' }
const THEN = { type: 'turn/lead-main', faction: 'red' }

/** The stop the engine makes: the roller asked the one thing. */
const stop = (roller: FactionId = ROLL.roller): Ask => ({
  kind: 'ask',
  faction: roller,
  actions: [{ type: EVENT_CONTINUE, faction: roller, then: THEN, label: 'Continue' }],
  prompt: 'The event dice: the Crises',
})

/** A table stopped on `step`, with the dice as given. */
const at = (step: EventStep, roll: Partial<EventRoll> = {}): GameState =>
  withCampaignState(table(), { lastEvent: { ...ROLL, ...roll }, step })

const drawn = (state: GameState, cont: Ask = stop()): string =>
  renderToStaticMarkup(createElement(EventStopBody, { state, cont }))
const buttons = (html: string): number => html.split('<button').length - 1
const text = (html: string): string => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()

const FATE_STEP: Extract<EventStep, { kind: 'fate' }> = {
  kind: 'fate',
  card: 'f03-02',
  holder: 'blue',
  at: 1,
  of: 1,
  lines: ['Merchant League: a crisis, and blue discarded Fuel, Relic from it'],
}

const EDICT: Extract<EventStep, { kind: 'edict' }> = {
  kind: 'edict',
  part: 'demand',
  firstRegent: 'red',
  policy: 'peace',
  lines: ['red added Psionic to the Imperial Trust', 'red collected Relic from yellow for the Imperial Trust'],
  systems: [],
}

/** A table stopped on a part of the Edicts, with no dice rolled: as at the Council. */
const atEdict = (step: Extract<EventStep, { kind: 'edict' }>): GameState => withCampaignState(table(), { step })

const BLIGHT: Extract<EventStep, { kind: 'blight' }> = {
  kind: 'blight',
  system: '4-Hex',
  at: 2,
  of: 3,
  fresh: 2,
  damaged: 1,
  hits: 7,
  strikes: [
    { whose: 'empire', fresh: 1, damaged: 1, hits: 3, nowDamaged: 0, destroyed: 2, freshLeft: 0, damagedLeft: 0 },
    { whose: 'red', fresh: 2, damaged: 0, hits: 4, nowDamaged: 0, destroyed: 2, freshLeft: 0, damagedLeft: 0 },
    { whose: 'blue', fresh: 5, damaged: 0, hits: 4, nowDamaged: 4, destroyed: 0, freshLeft: 1, damagedLeft: 4 },
  ],
  left: 4,
  buildings: 2,
}

describe('the stop\'s surface', () => {
  it('is its own, and is drawn for every seat', () => {
    expect(surfaceFor(stop())).toBe('event')
    expect(isPublicSurface('event')).toBe(true)
  })

  it('every seat and a spectator are shown the stop, and only the roller can send it on', () => {
    const cont = stop('yellow')
    for (const f of SEATS) {
      expect(viewFor(cont, { kind: 'seat', faction: f })).toBe(cont)
      expect(canAct(cont, { kind: 'seat', faction: f })).toBe(f === 'yellow')
    }
    expect(viewFor(cont, { kind: 'spectator' })).toBe(cont)
    expect(canAct(cont, { kind: 'spectator' })).toBe(false)
  })
})

describe("Empath's Vision's rerolls", () => {
  it('are buttons beside Continue at the stop after the dice, on the same surface', () => {
    const rerolls = ['event', 'number', 'both'].map(
      (dice): Action => ({ type: 'campaign/event-reroll', faction: ROLL.roller, dice, from: 'event', then: THEN, label: `roll ${dice}` }),
    )
    const cont: Ask = { ...stop(), actions: [...stop().actions, ...rerolls] }
    expect(surfaceFor(cont)).toBe('event')
    const html = drawn(at({ kind: 'roll', from: 'event', struck: [], quiet: [], fate: [], vox: [] }), cont)
    for (const label of ['roll event', 'roll number', 'roll both', 'Continue']) expect(html).toContain(`>${label}</button>`)
  })
})

describe('reading a step', () => {
  it('a step is on show only while the question is to go on from it', () => {
    const state = at({ kind: 'court', card: 'cc13', slot: 1, lines: [], systems: [] })
    expect(stepShown(state, stop())?.kind).toBe('court')
    // Diplomatic Fiasco's own question, asked while its step is open: not a stop.
    const fiasco: Ask = { kind: 'ask', faction: 'blue', actions: [{ type: 'campaign/fiasco-discard', faction: 'blue' }] }
    expect(stepShown(state, fiasco)).toBeUndefined()
    expect(stepMarks(state, fiasco)).toBeUndefined()
    expect(stepShown(state, { kind: 'then', action: THEN })).toBeUndefined()
  })

  it('tells the map which systems to mark, and how', () => {
    expect(stepMarks(at(BLIGHT), stop())).toEqual({ systems: ['4-Hex'], mark: 'struck' })
    expect(
      stepMarks(at({ kind: 'court', card: 'cc15', slot: 2, lines: ['x'], systems: ['1-Arrow', '2-Hex'] }), stop()),
    ).toEqual({ systems: ['1-Arrow', '2-Hex'], mark: 'changed' })
    expect(
      stepMarks(at({ kind: 'roll', from: 'event', struck: ['3-Crescent'], quiet: ['5-Hex'], fate: [], vox: [] }), stop()),
    ).toEqual({ systems: ['3-Crescent'], mark: 'ahead' })
    expect(stepMarks(at({ ...EDICT, part: 'action', policy: 'escalation', systems: ['6-Arrow'] }), stop('red'))).toEqual({
      systems: ['6-Arrow'],
      mark: 'changed',
    })
  })

  it('writes the Blight\'s hits as the sum they are, leaving out a term of none', () => {
    expect(blightSum(BLIGHT)).toBe('2 fresh Blight × 3 + 1 damaged Blight × 1 = 7 hits')
    expect(blightSum({ ...BLIGHT, fresh: 1, damaged: 0, hits: 3 })).toBe('1 fresh Blight × 3 = 3 hits')
    expect(blightSum({ ...BLIGHT, fresh: 0, damaged: 1, hits: 1 })).toBe('1 damaged Blight × 1 = 1 hit')
  })

  it('says what stood, what the hits did and what is left', () => {
    const [imperial, red, blue] = BLIGHT.strikes
    expect(stoodWords(imperial!)).toBe('1 fresh, 1 damaged')
    expect(stoodWords(red!)).toBe('2 fresh')
    expect(struckWords(imperial!)).toBe('destroyed 2')
    expect(struckWords(blue!)).toBe('damaged 4')
    expect(struckWords({ ...red!, hits: 3, nowDamaged: 1, destroyed: 1 })).toBe('damaged 1, destroyed 1')
    expect(struckWords({ ...red!, hits: 0, nowDamaged: 0, destroyed: 0 })).toBe('untouched')
    expect(leftWords(imperial!)).toBe('none')
    expect(leftWords(blue!)).toBe('1 fresh, 4 damaged')
    expect(leftWords({ ...red!, freshLeft: 0, damagedLeft: 2 })).toBe('2 damaged')
    expect(leftWords({ ...red!, freshLeft: 3, damagedLeft: 0 })).toBe('3 fresh')
  })

  it('says what a Flagship\'s board took, by the name of each slot, and that the Flagship is left', () => {
    const red = BLIGHT.strikes[1]!
    const some = {
      ...red,
      nowDamaged: 1,
      destroyed: 0,
      damagedLeft: 1,
      flagship: { nowDamaged: ['Hull'], destroyed: ['Hull Armor', 'Ship Crane Armor', 'Ship Crane'], left: 2 },
    }
    expect(stoodWords(some)).toBe('2 fresh, the Flagship')
    expect(struckWords(some)).toBe('damaged 1, destroyed the Hull Armor, Ship Crane Armor and Ship Crane, damaged the Hull')
    expect(leftWords(some)).toBe('1 damaged, the Flagship with 2 on its board')

    // Alone, with nothing on its board to hit.
    const alone = { ...red, fresh: 0, hits: 0, nowDamaged: 0, destroyed: 0, flagship: { nowDamaged: [], destroyed: [], left: 0 } }
    expect(stoodWords(alone)).toBe('the Flagship')
    expect(struckWords(alone)).toBe('untouched')
    expect(leftWords(alone)).toBe('the Flagship with nothing on its board')
  })

  it('has a Crisis in its own words for each of the five Vox cards, the Merchant League, Claims of Nobility, Librarians, the Vox cards carried or added into Acts II and III, and Passage Storms', () => {
    expect(Object.keys(CRISIS_RULE).sort()).toEqual([
      ...['cc11', 'cc12', 'cc13', 'cc14', 'cc15'],
      ...['f01-09', 'f02-05', 'f02-06', 'f02-07', 'f03-02', 'f03-23', 'f03-24', 'f04-11', 'f04-16', 'f04-22'],
      ...['f05-08', 'f05-09', 'f05-10', 'f05-11', 'f05-13', 'f05-17', 'f05-18', 'f05-19', 'f06-13', 'f06-14', 'f06-20', 'f06-21', 'f07-10', 'f07-13', 'f07-17', 'f07-18', 'f08-17', 'f09-05', 'f09-09', 'f09-10', 'f09-11', 'f11-11', 'f12-06', 'f12-09', 'f12-10', 'f13-07', 'f13-10', 'f14-06', 'f14-07', 'f16-02', 'f16-13', 'f16-14', 'f22-06'],
    ])
  })

  it('drops the card\'s name from the front of a line, and leaves any other line alone', () => {
    expect(withoutName('Song of Freedom: blue has the most Power, 3', 'Song of Freedom')).toBe(
      'blue has the most Power, 3',
    )
    expect(withoutName('Council Intrigue was buried in the Court deck', 'Council Intrigue')).toBe(
      'Council Intrigue was buried in the Court deck',
    )
  })
})

describe('the panel', () => {
  it('is headed by the step: the dice, the system with its place in the count, or the card', () => {
    expect(headOf({ kind: 'roll', from: 'event', struck: [], quiet: [], fate: [], vox: [] })).toEqual({
      title: 'The event dice',
      sub: undefined,
    })
    expect(headOf(BLIGHT)).toEqual({ title: 'Blight Crisis in 4-Hex', sub: '2 of 3' })
    expect(headOf({ kind: 'court', card: 'cc12', slot: 1, lines: [], systems: [] })).toEqual({
      title: 'Court Crisis: Council Intrigue',
      sub: undefined,
    })
    // A Fate Crisis, with its place in the count only when there is more than one.
    expect(headOf({ ...FATE_STEP, at: 1, of: 1 })).toEqual({ title: 'Fate Crisis: Merchant League', sub: undefined })
    expect(headOf({ ...FATE_STEP, at: 1, of: 2 })).toEqual({ title: 'Fate Crisis: Merchant League', sub: '1 of 2' })
    // The Edicts: the Demand and the Action count off their two parts; a change is the one stop.
    expect(headOf(EDICT)).toEqual({ title: 'The Imperial Demand', sub: '1 of 2' })
    expect(headOf({ ...EDICT, part: 'action', policy: 'war' })).toEqual({
      title: 'The Imperial Action: Distribute Arms',
      sub: '2 of 2',
    })
    expect(headOf({ ...EDICT, part: 'change', policy: 'war' })).toEqual({ title: 'The Imperial Policy changed', sub: undefined })
    // A new act's setup: the Blight at the gates, then at the planets.
    const gates: EventStep = { kind: 'act-blight', part: 'gates', act: 2, symbol: undefined, lines: [], systems: ['1-Gate'] }
    expect(headOf(gates)).toEqual({ title: 'Act II setup: Blight at the gates', sub: '1 of 2' })
    expect(headOf({ ...gates, part: 'planets', symbol: 'Hex' })).toEqual({ title: 'Act II setup: Blight at the planets', sub: '2 of 2' })
  })

  it("draws a new act's Blight with what it did and the symbol rolled, and not the last event's dice", () => {
    const step: EventStep = {
      kind: 'act-blight',
      part: 'planets',
      act: 2,
      symbol: 'Crescent',
      lines: ['Act II setup: the event die shows Crescent', 'Act II setup: damaged Blight placed at 3-Crescent'],
      systems: ['3-Crescent'],
    }
    const state = at(step)
    const html = drawn(state, stop('red'))
    expect(html).toContain('Setup D.')
    expect(html).toContain('damaged Blight placed at 3-Crescent')
    expect(html).toContain('<span class="es-die">Crescent</span>')
    // The roll held is an earlier event's: its cluster is not this step's.
    expect(html).not.toContain('Cluster 4')
    expect(stepMarks(state, stop('red'))).toEqual({ systems: ['3-Crescent'], mark: 'changed' })
  })

  it('draws one control for the one option, and one for anything else it is ever given', () => {
    const state = at(BLIGHT)
    const html = drawn(state)
    expect(buttons(html)).toBe(1)
    expect(html).toContain('>Continue</button>')

    const odd: Ask = { ...stop(), actions: [...stop().actions, { type: 'campaign/unheard-of', label: 'Something else' }] }
    const both = drawn(state, odd)
    expect(buttons(both)).toBe(2)
    expect(both).toContain('Something else')
  })

  it('a Blight Crisis with a Flagship in it says how its board takes hits, and one without says nothing of it', () => {
    const [, red] = BLIGHT.strikes
    const struck = { ...red!, flagship: { nowDamaged: ['Hull'], destroyed: [], left: 1 } }
    const said = text(drawn(at({ ...BLIGHT, strikes: [struck] })))
    expect(said).toContain('on the rightmost Armor, or on the rightmost Upgrade when there is no Armor')
    expect(said).toContain('damaged the Hull')
    expect(text(drawn(at(BLIGHT)))).not.toContain('Flagship')
  })

  it('a stop with no step held still has its way on', () => {
    const html = drawn(withCampaignState(table(), { lastEvent: ROLL, step: undefined }))
    expect(buttons(html)).toBe(1)
  })

  it('sits in the band under the map, headed by the step and who sends it on, and only at a stop', () => {
    const html = renderToStaticMarkup(createElement(EventStop, { state: at(BLIGHT), cont: stop('yellow') }))
    // A grid item of the board column, not a window opened over the page.
    expect(html.startsWith('<section class="event-band"')).toBe(true)
    expect(text(html)).toContain('Blight Crisis in 4-Hex 2 of 3 yellow sends the game on')
    expect(html).toContain('>Continue</button>')
    // Three columns: what the step is, what happened, and the way on.
    expect(html.match(/class="es-(lead|detail|foot)"/g)).toEqual(['class="es-lead"', 'class="es-detail"', 'class="es-foot"'])

    const fiasco: Ask = { kind: 'ask', faction: 'blue', actions: [{ type: 'campaign/fiasco-discard', faction: 'blue' }] }
    expect(renderToStaticMarkup(createElement(EventStop, { state: at(BLIGHT), cont: fiasco }))).toBe('')
  })

  it('the dice: an Event\'s roll shows all three, and says why they were rolled and what follows', () => {
    const state = at({ kind: 'roll', from: 'event', struck: ['4-Hex', '5-Arrow'], quiet: ['1-Crescent'], fate: [], vox: ['cc15', 'cc11'] })
    const html = drawn(state)
    const said = text(html)
    expect(html).toContain('class="es-die crises">Crises<')
    expect(said).toContain('Cluster 4')
    expect(said).toContain('Hex')
    expect(said).toContain('An Event card was played this round, so yellow , who holds the initiative, rolled')
    expect(said).toContain('Ships stand with Blight in 4-Hex, 5-Arrow, marked on the map. Each is resolved in turn.')
    expect(said).toContain('The Blight in 1-Crescent has no ship beside it.')
    // The Vox cards by name, in the order they resolve.
    expect(said).toContain('Blight Looms, then Populist Demands.')
    // No player holds a card with a Crisis, so the Fate Crises are not mentioned.
    expect(said).not.toContain('The Fate Crises')
  })

  it('the dice: the Fate Crises come between the Blight\'s and the Court\'s, with whose card each is', () => {
    const said = text(
      drawn(at({ kind: 'roll', from: 'event', struck: [], quiet: [], fate: [{ card: 'f03-02', holder: 'blue' }], vox: ['cc11'] })),
    )
    expect(said).toContain('The Fate Crises. Merchant League, held by blue .')
    expect(said.indexOf('The Blight Crises.')).toBeLessThan(said.indexOf('The Fate Crises.'))
    expect(said.indexOf('The Fate Crises.')).toBeLessThan(said.indexOf('The Court Crises.'))
  })

  it('the dice: with nothing for the Crises to do, the panel says so', () => {
    const said = text(drawn(at({ kind: 'roll', from: 'event', struck: [], quiet: [], fate: [], vox: [] })))
    expect(said).toContain('No ship stands with any Blight, so nothing is hit.')
    expect(said).toContain('No Vox card is in the Court, so there are none.')
    expect(said).not.toContain('has no ship beside it')
  })

  it('the dice at the Council: no event die decided it, and the securer is named', () => {
    const html = drawn(at({ kind: 'roll', from: 'council', struck: [], quiet: [], fate: [], vox: [] }, { roller: 'blue' }), stop('blue'))
    expect(html).not.toContain('es-die crises')
    expect(text(html)).toContain('blue secured the Imperial Council and chose the Crises')
    expect(text(html)).toContain('Cluster 4')
  })

  it('the dice: the Edicts name the First Regent and the Policy, or say there is nobody to govern', () => {
    const edicts = at({ kind: 'roll', from: 'event', struck: [], quiet: [], fate: [], vox: [] }, { outcome: 'edicts' })
    const html = drawn(edicts)
    expect(html).toContain('class="es-die edicts">Edicts<')
    const { firstRegent, policy } = campaignState(edicts)
    expect(firstRegent).toBe('red')
    expect(text(html)).toContain(`The Edicts. red , the First Regent, enforces ${POLICY_NAME[policy]} or changes the Policy.`)
    expect(text(html)).not.toContain('The Blight Crises')

    const none = text(drawn(withCampaignState(edicts, { firstRegent: undefined })))
    expect(none).toContain('The Empire has no First Regent to govern it, so they do nothing.')

    // A fate's edicts resolve all the same, and are named.
    const market = text(drawn(withCampaignState(edicts, { firstRegent: undefined, edicts: [GAIN_MONOPOLIES] })))
    expect(market).toContain('The Empire has no First Regent to govern it. Gain Monopolies resolves with them.')
    const both = text(drawn(withCampaignState(edicts, { edicts: [ADVOCATES_DEMAND, GAIN_MONOPOLIES] })))
    expect(both).toContain('or changes the Policy. Gain Monopolies and Advocate&#x27;s Demand resolve with them.')
  })

  it('a Blight Crisis: the sum, a row for each color that stood there, and the rules that ordered it', () => {
    const html = drawn(at(BLIGHT))
    const said = text(html)
    expect(said).toContain('2 fresh Blight × 3 + 1 damaged Blight × 1 = 7 hits')
    expect(html.split('<tr').length - 1).toBe(1 + BLIGHT.strikes.length)
    expect(said).toContain('Imperial 1 fresh, 1 damaged 3 hits destroyed 2 none')
    expect(said).toContain('red 2 fresh 4 hits destroyed 2 none')
    expect(said).toContain('blue 5 fresh 4 hits damaged 4 1 fresh, 4 damaged')
    // Every color here took hits, so no row is set back as spared.
    expect(html).not.toContain('es-spared')
    expect(said).toContain('Imperial ships take the hits first. 4 hits were left when they were gone.')
    expect(said).toContain(
      'Each player with ships here was dealt the 4 hits left in full: they are not shared out between the players.',
    )
    // Red's two ships and blue's five each took all four: no hit went spare.
    expect(said).not.toContain('Hits left over')
    expect(said).toContain('A fresh ship is hit before a damaged one')
    expect(said).toContain('The 2 buildings here were not hit. Blight hits buildings only in the Intermission.')
  })

  it('a Blight Crisis the Imperial ships soaked: the players\' ships are listed untouched', () => {
    const soaked: EventStep = {
      ...BLIGHT,
      fresh: 0,
      damaged: 1,
      hits: 1,
      left: 0,
      buildings: 0,
      strikes: [
        { whose: 'empire', fresh: 2, damaged: 0, hits: 1, nowDamaged: 1, destroyed: 0, freshLeft: 1, damagedLeft: 1 },
        { whose: 'white', fresh: 1, damaged: 0, hits: 0, nowDamaged: 0, destroyed: 0, freshLeft: 1, damagedLeft: 0 },
      ],
    }
    const html = drawn(at(soaked))
    const said = text(html)
    expect(said).toContain('They took every one, and none was left for anyone else.')
    expect(said).toContain('white 1 fresh 0 hits untouched 1 fresh')
    // White's row alone is set back: the Imperial ships took a hit.
    expect(html.split('class="es-spared"').length - 1).toBe(1)
    expect(said).not.toContain('not hit')
    // With no hit left there is nothing to say about how the players shared them.
    expect(said).not.toContain('was dealt the')
    expect(said).not.toContain('left went to')
    expect(said).not.toContain('No player had ships here')
    expect(said).not.toContain('Hits left over')
  })

  it('a Blight Crisis with no Imperial ship: one player there takes every hit', () => {
    const alone: EventStep = {
      ...BLIGHT,
      fresh: 1,
      damaged: 0,
      hits: 3,
      left: 3,
      buildings: 1,
      strikes: [{ whose: 'yellow', fresh: 4, damaged: 0, hits: 3, nowDamaged: 3, destroyed: 0, freshLeft: 1, damagedLeft: 3 }],
    }
    const said = text(drawn(at(alone)))
    expect(said).toContain('No Imperial ship stood here to take the hits first.')
    expect(said).toContain('The 3 hits left went to the one player with ships here.')
    expect(said).not.toContain('Hits left over')
    expect(said).toContain('The 1 building here was not hit.')
  })

  it('a Blight Crisis with more hits than ships: the rows say what was taken, and the rule where the rest went', () => {
    // A fresh Blight's three hits on one fresh ship each: the second hit destroys it and the third has nothing to hit.
    const spare: EventStep = {
      ...BLIGHT,
      fresh: 1,
      damaged: 0,
      hits: 3,
      left: 3,
      buildings: 0,
      strikes: [
        { whose: 'yellow', fresh: 1, damaged: 0, hits: 2, nowDamaged: 0, destroyed: 1, freshLeft: 0, damagedLeft: 0 },
        { whose: 'white', fresh: 2, damaged: 0, hits: 3, nowDamaged: 1, destroyed: 1, freshLeft: 0, damagedLeft: 1 },
      ],
    }
    const said = text(drawn(at(spare)))
    expect(said).toContain('yellow 1 fresh 2 hits destroyed 1 none')
    expect(said).toContain('white 2 fresh 3 hits damaged 1, destroyed 1 1 damaged')
    expect(said).toContain('Each player with ships here was dealt the 3 hits left in full: they are not shared out between the players.')
    expect(said).toContain('Hits left over once every ship a player had here was destroyed are lost.')
    // Nobody is said to have taken three where the row says two.
    expect(said).not.toContain('took 3 hits')

    // Imperial ships alone, destroyed with a hit left over: it had nowhere to go.
    const alone: EventStep = {
      ...spare,
      left: 1,
      strikes: [{ whose: 'empire', fresh: 1, damaged: 0, hits: 2, nowDamaged: 0, destroyed: 1, freshLeft: 0, damagedLeft: 0 }],
    }
    const only = text(drawn(at(alone)))
    expect(only).toContain('Imperial ships take the hits first. 1 hit was left when they were gone.')
    expect(only).toContain('No player had ships here to take them.')
    expect(only).not.toContain('Hits left over')
  })

  it('a Court Crisis: the card, its Crisis, what it did in the log\'s words, and what the map marks', () => {
    const step: EventStep = {
      kind: 'court',
      card: 'cc14',
      slot: 2,
      lines: [
        'Song of Freedom: blue has the most Power, 3, level with white and ahead of them in turn order',
        "Song of Freedom: blue's city in 2-Hex became a Free city",
      ],
      systems: ['2-Hex'],
    }
    const html = drawn(at(step))
    const said = text(html)
    expect(html).toContain('alt="Song of Freedom"')
    expect(html).toContain('cc14.webp')
    expect(said).toContain(`Its Crisis. ${CRISIS_RULE['cc14']!}`)
    // The card's name is in the panel's head, so it comes off the front of each line.
    expect(said).toContain('blue has the most Power, 3, level with white and ahead of them in turn order')
    expect(said).not.toContain('Song of Freedom: blue')
    // A player's name in a line is their chip.
    expect(html.split('class="am-who"').length - 1).toBe(3)
    expect(html.split('<li').length - 1).toBe(2)
    expect(said).toContain('Marked on the map: 2-Hex.')

    const unmarked = text(drawn(at({ ...step, systems: [] })))
    expect(unmarked).not.toContain('Marked on the map')
  })

  it('a Fate Crisis: the card, whose it is, its Crisis, and what it did', () => {
    const html = drawn(at(FATE_STEP))
    const said = text(html)
    expect(html).toContain('alt="Merchant League"')
    expect(html).toContain('f03/f03-02.webp')
    expect(said).toContain('A card blue holds.')
    expect(said).toContain(`Its Crisis. ${CRISIS_RULE['f03-02']!}`)
    expect(said).toContain('a crisis, and blue discarded Fuel, Relic from it')
    expect(said).not.toContain('Marked on the map')
    expect(buttons(html)).toBe(1)
  })
})

describe('the Edicts on the panel', () => {
  it('the Demand: the Policy card, what the Demand takes, and what it took, with no dice even when none were rolled', () => {
    const state = atEdict(EDICT)
    expect(campaignState(state).lastEvent).toBeUndefined()
    const html = drawn(state, stop('red'))
    const said = text(html)
    expect(html).toContain(`alt="${POLICY_NAME.peace}"`)
    expect(html).toContain('aid04.webp')
    expect(said).toContain('The Imperial Demand 1 of 2')
    expect(said).toContain('red sends the game on')
    expect(said).toContain('The Imperial Demand. A Relic or a Psionic from each regent')
    expect(said).toContain('What happened red added Psionic to the Imperial Trust')
    expect(said).toContain('red collected Relic from yellow for the Imperial Trust')
    // Each name in a line is a chip, and no die is drawn.
    expect(html.split('class="am-who"').length - 1).toBe(3)
    expect(html).not.toContain('es-die')
    expect(said).not.toContain('Marked on the map')
    expect(buttons(html)).toBe(1)
  })

  it('the Action: its name in the head, what it does, and the systems it put ships in, marked', () => {
    const step: EventStep = {
      ...EDICT,
      part: 'action',
      policy: 'escalation',
      lines: ['red placed 2 Imperial ships in 6-Arrow'],
      systems: ['6-Arrow'],
    }
    const said = text(drawn(atEdict(step), stop('red')))
    expect(said).toContain('The Imperial Action: Requisition Ships 2 of 2')
    expect(said).toContain('The Imperial Action. Requisition Ships: two Imperial ships in a system the Empire controls')
    expect(said).toContain('red placed 2 Imperial ships in 6-Arrow')
    expect(said).toContain('Marked on the map: 6-Arrow.')
  })

  it('a changed Policy: the new card, and that nothing comes of it yet', () => {
    const step: EventStep = {
      ...EDICT,
      part: 'change',
      policy: 'war',
      lines: ['red changed the Imperial Policy to A Policy of War'],
    }
    const html = drawn(atEdict(step), stop('red'))
    const said = text(html)
    expect(html).toContain('aid03.webp')
    expect(said).toContain('The Imperial Policy changed')
    expect(said).toContain('red , the First Regent, changed the Imperial Policy rather than enforce it.')
    expect(said).toContain('A Policy of War is on top now, and nothing comes of it until the Edicts next resolve.')
    expect(said).not.toContain('What happened')
  })

  describe('under the Imperial Quorum', () => {
    /** The table in Act II with the Quorum in force, `more` starports of blue's built and yellow's cities. */
    const quorum = (step: Partial<Extract<EventStep, { kind: 'edict' }>>): GameState => {
      const state = table()
      let figures = state.figures
      const [here] = state.board.systems
      for (const [color, piece] of [['blue', 'Starport'], ['yellow', 'City']] as const) {
        const spare = contentsOf(figures, Location.reserve(color)).find((id) => parseFigureId(id).piece === piece)!
        figures = move(figures, spare, Location.system(here!))
      }
      return withCampaignState({ ...state, act: 2, figures }, { edicts: [IMPERIAL_QUORUM], step: { ...EDICT, by: 'red', ...step } })
    }

    it('counts three parts, and the Demand says who takes the two to come, and why', () => {
      const state = quorum({})
      expect(headOf({ ...EDICT, by: 'red' }).sub).toBe('1 of 3')
      expect(headOf({ ...EDICT, part: 'action', by: 'blue' }).sub).toBe('2 of 3')
      expect(headOf({ ...EDICT, part: 'change', by: 'yellow' }).sub).toBe('3 of 3')
      const said = text(drawn(state, stop('red')))
      expect(said).toContain('The Imperial Quorum The Demand. red , the First Regent, collects it.')
      expect(said).toMatch(/The Imperial Action\. blue has the most starports built, and may take it \( blue \d, /)
      expect(said).toMatch(/The Policy\. yellow has the most cities built, and may change it \( yellow \d, /)
    })

    it('says when a tie skips a part, and when the Oath of Peace bars the Action', () => {
      // Red and white have the same cities from setup, and no starport.
      const tied = text(drawn(withCampaignState(quorum({}), { regents: ['red', 'white'] }), stop('red')))
      expect(tied).toContain('The Imperial Action. Skipped, as no Regent has any')
      expect(tied).toContain('The Policy. Skipped, as the most is a tie')
      const war = quorum({ policy: 'war' })
      const oath = { ...war, lores: { ...war.lores, blue: [OATH_OF_PEACE] } }
      expect(text(drawn(oath, stop('red')))).toContain('blue has the most starports built, but the Oath of Peace bars them from it')
    })

    it('names who took the Action and who changed the Policy, not the First Regent', () => {
      const action = text(drawn(quorum({ part: 'action', by: 'blue', lines: [] }), stop('blue')))
      expect(action).toContain('blue sends the game on')
      expect(action).toContain('blue took the Action.')
      const change = text(drawn(quorum({ part: 'change', by: 'yellow', policy: 'war' }), stop('yellow')))
      expect(change).toContain('yellow changed the Imperial Policy. A Policy of War is on top now')
      expect(change).not.toContain('rather than enforce it')
    })

    it('is what the dice say follows, in place of the First Regent governing alone', () => {
      const state = withCampaignState(at({ kind: 'roll', from: 'event', struck: [], quiet: [], fate: [], vox: [] }, { outcome: 'edicts' }), {
        edicts: [IMPERIAL_QUORUM],
      })
      const said = text(drawn(state))
      expect(said).toContain('Under the Imperial Quorum red , the First Regent, collects the Demand of')
      expect(said).not.toContain('or changes the Policy')
    })
  })
})

// --- through the store ---------------------------------------------------------------------------

describe('a game through the store', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => {
    store.reset()
    vi.useRealTimers()
  })

  const ESCAPEY = /skip|cancel|back|pass|turn\/end/

  it('stops at every step as a question on the event surface, with no screen opened over the board', () => {
    const kinds = new Set<string>()
    let stops = 0
    for (const seed of [1, 2, 3, 4]) {
      store.start(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) }))
      for (let i = 0; i < 6000; i++) {
        if (store.interlude !== null) {
          // The chapter's scoring, the stop between the acts and the game's end are the only screens left.
          expect(['chapter', 'actOver', 'gameOver']).toContain(store.interlude.kind)
          store.dismissInterlude()
          continue
        }
        const offer = store.result?.continue
        if (offer?.kind === 'ask' && offer.actions.some((a) => a.type === 'campaign/summit-call')) {
          store.apply(offer.actions.find((a) => a.type === 'action/skip')!)
        }
        const result = store.result
        const cont = result?.continue
        if (result === null || result === undefined || cont?.kind !== 'ask' || cont.actions.length === 0) break

        const step = stepShown(result.state, cont)
        if (step !== undefined) {
          stops += 1
          kinds.add(step.kind)
          expect(surfaceFor(cont)).toBe('event')
          expect(renderToStaticMarkup(createElement(EventStopBody, { state: result.state, cont }))).toContain('Continue')
        } else {
          expect(surfaceFor(cont)).not.toBe('event')
        }

        const real = cont.actions.filter((a) => !ESCAPEY.test(a.type))
        const pool = (seed * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : cont.actions
        store.apply(cont.actions.find((a) => a.type === 'campaign/mirror') ?? pool[(seed * 7 + i * 13) % pool.length]!)
      }
      const log = store.result!.state.log
      expect(log.filter((l) => l.includes('rolled the event dice')).length).toBeGreaterThan(0)
    }
    expect(stops).toBeGreaterThan(8)
    // The Fate Crisis is the Magnate's, who is at every one of these tables. A table of four goes on
    // into Act II, whose setup places Blight, and one secures Planet-Eater Loose.
    expect([...kinds].sort()).toEqual(['act-blight', 'blight', 'court', 'edict', 'fate', 'roll', 'subdue'])
  })

  it('an undo from a stop takes the step back with it', () => {
    store.start(campaignOptions({ factions: SEATS, seed: 2, fates: fatesForSeats(SEATS) }))
    for (let i = 0; i < 6000; i++) {
      if (store.interlude !== null) {
        store.dismissInterlude()
        continue
      }
      const offer = store.result?.continue
      if (offer?.kind === 'ask' && offer.actions.some((a) => a.type === 'campaign/summit-call')) {
        store.apply(offer.actions.find((a) => a.type === 'action/skip')!)
      }
      const result = store.result!
      const cont = result.continue
      if (cont.kind !== 'ask' || cont.actions.length === 0) throw new Error('the game ended before any event')
      if (stepShown(result.state, cont) !== undefined) break
      const real = cont.actions.filter((a) => !ESCAPEY.test(a.type))
      const pool = (2 * 31 + i * 17) % 5 !== 0 && real.length > 0 ? real : cont.actions
      store.apply(cont.actions.find((a) => a.type === 'campaign/mirror') ?? pool[(2 * 7 + i * 13) % pool.length]!)
    }
    const stopped = store.result!
    expect(stepShown(stopped.state, stopped.continue)?.kind).toBe('roll')
    expect(store.canUndo()).toBe(true)
    store.undo()
    const back = store.result!
    expect(stepShown(back.state, back.continue)).toBeUndefined()
    expect(campaignState(back.state).step).toBeUndefined()
    expect(store.interlude).toBeNull()
  })
})
