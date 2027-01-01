/**
 * What the Edicts would do as the board stands (docs/10 section 2cd): worked out by playing them
 * forward (`edict-forecast.ts`), and told in the table that the Crises have (`ForecastTable.tsx`).
 *
 * The positions are from recorded games, so that what is told is beside what the engine did.
 */

import { FATE, IMPERIAL_QUORUM, SET_LAY_DOCTRINE, campaignState, edictsInForce, withCampaignState } from '@arcs/campaign'
import {
  CardLocation,
  CourtPile,
  OATH_OF_PEACE,
  applyExternal,
  contentsOf,
  decodeAction,
  rng,
  startGame,
} from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AmbitionTrack } from '../src/components/AmbitionTrack.js'
import { EdictTable } from '../src/components/EdictTable.js'
import { EDICT_RULE, edictForecast } from '../src/edict-forecast.js'
import type { EdictForecast, EdictRow } from '../src/edict-forecast.js'
import { worded } from '../src/forecast.js'
import { showNames } from '../src/names.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const noop = (): void => {}

/** A recorded game after `n` of its actions. */
function recorded(name: string, n: number): GameState {
  const save = JSON.parse(readFileSync(join(import.meta.dirname, `../../../saves/campaigns/${name}.json`), 'utf8'))
  let r = startGame(save.options, registry)
  for (const line of save.journal.slice(0, n)) r = applyExternal(r, decodeAction(line), registry)
  return r.state
}
/** A Policy of Escalation, with a resource of each player's to give. */
const escalation = recorded('planet-breaker-broken', 18)
/** A Policy of War, with fewer Weapons in the supply than there are Regents. */
const war = recorded('feudal-courts-hits', 18)
/** The Imperial Quorum, under a Policy of War. */
const quorum = recorded('kept-steward-demand', 678)
/** Two Lords, and a Redeemer. */
const lords = recorded('feudal-courts-token', 1218)
/** The Judge and the Redeemer, where the Judge may declare Keeper. */
const judged = recorded('judge-chapter', 1218)

const forecastOf = (state: GameState): EdictForecast => edictForecast(state)!
const rowOf = (state: GameState, name: string): EdictRow => forecastOf(state).rows.find((r) => r.name === name)!
/** What a row or the total says, by side. */
const told = (effects: EdictRow['effects']): Record<string, string[]> =>
  Object.fromEntries(Object.entries(effects).map(([who, list]) => [who, (list ?? []).map((e) => e.says)]))

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  vi.spyOn(console, 'error').mockImplementation(noop)
})
afterEach(() => {
  showNames(null)
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('the Imperial Policy', () => {
  it('has the Demand and then the Action, as the Policy in force has them', () => {
    const { policy, rows } = forecastOf(escalation)
    expect(policy).toBe('escalation')
    expect(rows.map((r) => [r.kind, r.name])).toEqual([
      ['policy', 'Imperial Demand'],
      ['policy', 'Imperial Action'],
    ])
  })

  it('names the two things a player may give, where it is theirs or the First Regent’s to choose', () => {
    const demand = rowOf(escalation, 'Imperial Demand')
    expect(told(demand.effects)).toEqual({
      red: ['−1 Fuel'],
      yellow: ['−1 Material or Weapon'],
      blue: ['−1 Fuel'],
      empire: ['+3 in the Trust'],
    })
    expect(demand.chooses).toEqual(['red'])
    expect(demand.rule).toBeUndefined()
    // In the total too, however many systems the ships may go to after it.
    expect(told(forecastOf(escalation).total)).toMatchObject({ yellow: ['−1 Material or Weapon'] })
  })

  it('has nobody choose where every answer comes to the same, as which slot a Weapon is given from', () => {
    const state = recorded('pacifist-flip', 18)
    expect(told(rowOf(state, 'Imperial Demand').effects)['red']).toEqual(['−1 Weapon', '+1 Favor'])
    expect(rowOf(state, 'Imperial Demand').chooses).toEqual([])
    expect(rowOf(state, 'Imperial Action').chooses).toEqual(['red'])
  })

  it('says where the ships may go, for the map to mark', () => {
    const action = rowOf(escalation, 'Imperial Action')
    expect(told(action.effects)).toEqual({ empire: ['2 ships placed'] })
    expect(action.rule).toBe('In one of the systems marked.')
    expect(forecastOf(escalation).systems).toHaveLength(8)
    expect(forecastOf(war).systems).toEqual([])
  })

  it('has an agent for a Favor from whoever has nothing to give', () => {
    expect(told(rowOf(war, 'Imperial Demand').effects)).toEqual({
      yellow: ['1 agent given'],
      blue: ['1 agent given'],
      red: ['+2 Favors'],
    })
  })

  it('says that it may be nothing, where there is not enough for everyone', () => {
    const action = rowOf(war, 'Imperial Action')
    expect(action.chooses).toEqual(['red'])
    for (const side of ['red', 'yellow', 'blue']) expect(told(action.effects)[side]).toEqual(['+1 Weapon or nothing'])
    // What may be nothing is no part of the total.
    expect(told(forecastOf(war).total)['yellow']).toEqual(['1 agent given'])
  })

  it('does nothing with no First Regent', () => {
    const { rows, total } = forecastOf(withCampaignState(war, { firstRegent: undefined }))
    expect(rows.map((r) => told(r.effects))).toEqual([{}, {}])
    expect(total).toEqual({})
  })

  it('is to be changed, and does nothing, where Oath of Peace bars its First Regent from War', () => {
    const sworn: GameState = { ...war, lores: { red: [OATH_OF_PEACE] } }
    const change = rowOf(sworn, 'Imperial Policy')
    expect([change.chooses, change.rule]).toEqual([['red'], 'Must change the Policy, by the Oath of Peace.'])
    expect(forecastOf(sworn).total).toEqual({})
  })

  it('under the Quorum has who may pass on the Action, and who may change the Policy after', () => {
    const { rows } = forecastOf(quorum)
    expect(rows.map((r) => r.name)).toEqual(['Imperial Demand', 'Imperial Action', 'Imperial Policy'])
    const [, action, change] = rows
    expect(action!.passes).toEqual(['yellow'])
    expect(told(action!.effects)).toEqual({ red: ['+1 Weapon'], yellow: ['+1 Weapon'], blue: ['+1 Weapon'] })
    expect([change!.chooses, change!.rule]).toEqual([['blue'], 'May change the Policy.'])
  })
})

describe('Govern with Authority', () => {
  it('has the resource after the Weapons in its rule, which whoever takes the Action chooses', () => {
    const action = rowOf(recorded('sponsor-take', 1278), 'Imperial Action')
    expect(action.chooses).toEqual(['red'])
    expect(told(action.effects)).toEqual({ red: ['+1 Weapon or more'], yellow: ['+1 Weapon or more'], blue: ['+1 Weapon or more'] })
    expect(action.rule).toBe('A Weapon to each Regent, and then any 1 resource.')
  })
})

describe('the other edicts', () => {
  it('follow the Policy, each that is in force and by name', () => {
    expect(forecastOf(lords).rows.map((r) => [r.kind, r.name]).slice(2)).toEqual([
      ['fate', 'Rebuke of the Keepers'],
      ['fate', 'Lords Gain Power'],
    ])
  })

  it('say what is certain, and by the rule what a player may do besides', () => {
    const row = rowOf(lords, 'Lords Gain Power')
    expect(told(row.effects)).toEqual({ yellow: ['+3 Power'], blue: ['+3 Power'] })
    expect(row.chooses).toEqual(['yellow'])
    expect(row.rule).toMatch(/^A Lord may also influence or secure/)
  })

  it('have the least of what turns on an earlier one’s choice', () => {
    const row = rowOf(judged, 'Rebuke of the Keepers')
    expect(row.chooses).toEqual([])
    expect(told(row.effects)).toEqual({ white: ['−6 Power or more'] })
    expect(told(forecastOf(judged).total)['white']).toContain('−6 Power or more')
  })

  it('have their rule where what they do turns on an earlier one’s choice', () => {
    // Who has the Weapon Monopoly is by who the First Regent gives the last Weapons to.
    const row = rowOf(recorded('kept-magnate-score', 417), 'Gain Monopolies')
    expect([row.effects, row.chooses]).toEqual([{}, []])
    expect(row.rule).toBe('Each Monopoly goes to whoever has more than half of its resource.')
  })

  it('have a rule each, for when there is need of it', () => {
    const added = Object.values(FATE).flatMap((fate) => [fate, fate.kept, fate.last].flatMap((act) => act?.edicts ?? []))
    // The Quorum and Govern with Authority are the Policy's own.
    const others = added.filter(({ id, name }) => id !== IMPERIAL_QUORUM && !name.startsWith('Govern with Authority'))
    expect(others.length).toBeGreaterThan(15)
    for (const { id, name } of others) expect(EDICT_RULE[id], name).toMatch(/\.$/)
  })

  it('say the least, where more of one thing may come of it', () => {
    const state = recorded('admiral-foundry', 18)
    expect(rowOf(state, 'Use Imperial Foundries').rule).toMatch(/^At each of their starports/)
    expect(told(forecastOf(state).total)['empire']).toEqual(['+3 in the Trust', '2+ ships placed'])
  })

  it('have a sign and "or more" with a count of one in the singular', () => {
    expect(worded('+# Favor{s}', 1, true).says).toBe('+1 Favor or more')
    expect(worded('+# Favor{s}', 2, true).says).toBe('+2 Favors or more')
    expect(worded('# ships damaged', 2, true).says).toBe('2+ ships damaged')
  })

  it('begin with the two-player one, which says what leaves the Court and not what comes', () => {
    const two = recorded('pacifist-flip', 18)
    const [envoys] = forecastOf(two).rows
    expect([envoys!.kind, envoys!.name]).toEqual(['two', 'Guild Envoys Depart'])
    expect(told(envoys!.effects)).toEqual({ table: ['Arms Union leaves the Court', 'Skirmishers leaves the Court'] })
  })
})

describe('what nobody else sees', () => {
  const lay = recorded('guide-the-flock-lay', 798)

  it('is not told of: Set Lay Doctrine has its rule, and not who would choose', () => {
    expect(edictsInForce(lay).map(({ id }) => id)).toContain(SET_LAY_DOCTRINE)
    const row = rowOf(lay, 'Set Lay Doctrine')
    expect([row.effects, row.chooses]).toEqual([{}, []])
    expect(row.rule).toMatch(/^Whoever reveals the highest Faithful card/)
  })

  it('changes nothing in the table: the hands, the Court deck and the dice to come', () => {
    for (const state of [lay, judged, escalation, recorded('pacifist-flip', 18)]) {
      const contents = new Map(state.cards.contents)
      const at = new Map(state.cards.at)
      // Each hand to the player after, and the Court deck the other way up.
      state.factions.forEach((f: FactionId, i) => {
        const hand = contentsOf(state.cards, CardLocation.hand(state.factions[(i + 1) % state.factions.length]!))
        contents.set(CardLocation.hand(f), hand)
        for (const card of hand) at.set(card, CardLocation.hand(f))
      })
      const court = new Map(state.courtCards.contents)
      court.set(CourtPile.deck(), [...contentsOf(state.courtCards, CourtPile.deck())].reverse())
      const other = {
        ...state,
        rng: rng(77),
        cards: { ...state.cards, contents, at },
        courtCards: { ...state.courtCards, contents: court },
      }
      expect(forecastOf(other)).toEqual(forecastOf(state))
    }
  })
})

describe('the copy it is played on', () => {
  it('leaves the game as it was, and is worked out once', () => {
    const before = JSON.stringify([escalation.log, escalation.power, campaignState(escalation)])
    expect(edictForecast(escalation)).toBe(edictForecast(escalation))
    expect(JSON.stringify([escalation.log, escalation.power, campaignState(escalation)])).toBe(before)
  })

  it('is none, and the game goes on, where they cannot be played', () => {
    expect(edictForecast({ ...war, figures: { ...war.figures, contents: new Map() } })).toBeUndefined()
  })
})

describe('the table', () => {
  const text = (html: string): string => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
  const table = (state: GameState): string => renderToStaticMarkup(createElement(EdictTable, { state, onClose: noop }))

  it('is titled in a few words, with the Policy by name and then the fates’ edicts', () => {
    const state = recorded('admiral-foundry', 18)
    expect(table(state)).toContain('aria-label="Edicts (if enforced)"')
    expect(text(table(state))).toMatch(/^Close Edicts \(if enforced\).* Policy of Escalation Imperial Demand .* Fate edicts Use/)
    expect(text(table(state))).not.toContain('Two players')
    // A Policy with nothing to do is in the line of those.
    expect(text(table(lords))).toMatch(/Nothing Imperial Demand, Imperial Action, Rebuke of the Keepers$/)
  })

  it('has who may pass, and a rule across the columns under what is certain', () => {
    expect(text(table(quorum))).toContain('may pass')
    const row = /<th[^>]*>(?:(?!<\/th>).)*Lords Gain Power.*?<\/tr>(<tr>.*?<\/tr>)/s.exec(table(lords))!
    expect(text(row[0])).toMatch(/\+3 Power.*A Lord may also influence or secure/)
    expect(row[1]).toContain('class="cr-wide" colSpan="4"')
  })

  it('opens from a button of its own, and only one of the two is open', () => {
    const track = (props: object): string => renderToStaticMarkup(createElement(AmbitionTrack, { state: lords, onEmpire: noop, ...props }))
    const button = (html: string, name: string): string => new RegExp(`<button[^>]*>${name}</button>`).exec(html)![0]
    const open = track({ onForecast: noop, forecast: 'edicts' })
    expect(button(open, 'Edicts')).toContain('aria-expanded="true"')
    expect(button(open, 'Crisis')).toContain('aria-expanded="false"')
    expect(button(track({}), 'Edicts')).toContain('disabled')
  })
})
