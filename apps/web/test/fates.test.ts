/**
 * What the screen says about a fate, read off real games.
 *
 * `fateSheet` is the one reader of a fate: the board's pill, the reader, the Empire sheet, the
 * chapter interlude and the act's end all draw from it. So it is checked here against games the
 * engine set up, and the drawn pieces are checked for saying what it says.
 */

import {
  ACT_TWO_FATES,
  ADMIRAL_OBJECTIVE,
  ADVOCATES_DEMAND,
  ADVOCATE_OBJECTIVE,
  AUTHORITY,
  BLIGHTKIN_AMBITION,
  BUNKERS_LAW,
  CAPTIVE_RELEASE,
  CALL_FOR_ARMISTICE,
  CLOSED_AND_OPEN_ECONOMY,
  COMMONWEALTH_AMBITION,
  COMMONWEALTH_MEMBERSHIP,
  COURT_SCRAP,
  DOCTRINAL_FAITH,
  EDENGUARD_AMBITION,
  FATE,
  FATES,
  GAIN_MONOPOLIES,
  IMPERIAL_QUORUM,
  FOUNDER_OBJECTIVE,
  GUILD_NEGOTIATIONS,
  JUDGE_SETS_AGENDA,
  KNOWLEDGE_SET_FREE,
  MAGNATE_OBJECTIVE,
  MARTIAL_LAW,
  MONOPOLY_CONSENT,
  PARTISAN_SEIZING_LAW,
  PIRATE_OBJECTIVE,
  REACH_REJECTS_OVERLORD,
  REBUKE_OF_THE_KEEPERS,
  SET_DOCTRINE,
  STEWARD_OBJECTIVE,
  WAR_PROFITEERING,
  actDrawnFor,
  advance,
  campaignOptions,
  campaignState,
  fateEdictsInForce,
  fateInfo,
  fatesForSeats,
  gardens,
  greenPlanets,
  isBuilt,
  overlordScore,
  quorumCount,
  withCampaignState,
} from '@arcs/campaign'
import {
  BLIGHT_SOCIETY,
  COMMAND_CHAOS,
  CourtPile,
  DEALMAKERS,
  GUILD_INVESTIGATORS,
  GUILD_OVERSEERS,
  IMPERIAL_AUTHORITY,
  IMPERIAL_OFFICERS,
  GREEN_VAULT,
  IRE_OF_THE_KEEPERS,
  IRE_OF_THE_TYCOONS,
  Location,
  LIBRARIANS,
  PARADE_FLEETS,
  PEOPLES_HERO,
  SPORE_GUIDES,
  SPORE_SHIPS,
  OVERLORD_SYCOPHANTS,
  RULES_VERSION,
  ResourceSlot,
  SYCOPHANTS,
  THE_ARBITER,
  VOW_OF_FAIRNESS,
  VOW_OF_SURVIVAL,
  applyExternal,
  contentsOf,
  figureId,
  gain,
  isResourceToken,
  move,
  moveAll,
  parseFigureId,
  parseResourceToken,
  place,
  register,
  slotsOf,
  startGame,
  supplyOf,
} from '@arcs/engine'
import type { Ambition, FactionId, FaithfulSide, GameState, Resource } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { fateArt } from '../src/campaign-art.js'
import { buildChapterReport } from '../src/chapter-report.js'
import { EDICT_NOTE, EmpireSheetBody, STANDING_MARK, hasEmpire } from '../src/components/EmpireSheet.js'
import { FateReaderBody, fateFaces, readInFull } from '../src/components/FateReader.js'
import { FateOutcome, NextActCards } from '../src/components/GameOverScreen.js'
import { FaceArt, faceOf } from '../src/components/LeaderCardReader.js'
import { PlayerBoards } from '../src/components/PlayerBoards.js'
import {
  FINAL_OBJECTIVE_WINS,
  abilityName,
  fateSheet,
  fateSheets,
  giveFate,
  objectiveMoves,
  objectiveProgress,
  seatedFates,
} from '../src/fates.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const FOUR: FactionId[] = ['red', 'yellow', 'blue', 'white']

/**
 * A campaign past its placement step, with `steward` the Steward and `founder` the Founder if
 * named, and every other seat the first fate nobody holds (`fatesForSeats`).
 */
function campaign(factions: FactionId[], steward?: FactionId, seed = 5, founder?: FactionId): GameState {
  const fates = {
    ...(steward === undefined ? {} : { [steward]: 'steward' as const }),
    ...(founder === undefined ? {} : { [founder]: 'founder' as const }),
  }
  let r = startGame(campaignOptions({ factions, seed, fates: fatesForSeats(factions, fates) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** A campaign past its placement step, with the fates given. */
function startedWith(factions: FactionId[], fates: Record<string, 'steward' | 'founder' | 'magnate' | 'advocate'>): GameState {
  let r = startGame(campaignOptions({ factions, seed: 5, fates: fatesForSeats(factions, fates) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

const noop = (): void => {}

describe('handing out fates on the start screen', () => {
  const four = { red: 'steward', yellow: 'founder', blue: 'magnate', white: 'advocate' } as const

  it('every seat starts with a fate of its own, the first fates in order', () => {
    expect(seatedFates({}, FOUR)).toEqual(four)
    expect(seatedFates({}, FOUR.slice(0, 2))).toEqual({ red: 'steward', yellow: 'founder' })
    expect(() => campaignOptions({ factions: FOUR, seed: 1, fates: seatedFates({}, FOUR) })).not.toThrow()
  })

  it('taking a fate another seat has swaps the two', () => {
    const swapped = giveFate(four, 'blue', 'steward')
    expect(swapped).toEqual({ red: 'magnate', yellow: 'founder', blue: 'steward', white: 'advocate' })
    // Whatever is clicked, the picks are ones the game accepts.
    expect(() => campaignOptions({ factions: FOUR, seed: 1, fates: swapped })).not.toThrow()
  })

  it('taking a fate nobody has leaves the seat\'s old one free, and touches no other seat', () => {
    expect(giveFate(four, 'red', 'believer')).toEqual({ ...four, red: 'believer' })
  })

  it('a seat nobody plays keeps no fate, and every seat played has one', () => {
    expect(seatedFates({ white: 'believer' }, ['red', 'yellow'])).toEqual({ red: 'steward', yellow: 'founder' })
    expect(seatedFates({ yellow: 'steward' }, ['red', 'yellow'])).toEqual({ red: 'founder', yellow: 'steward' })
  })
})

describe('a fate, read off the game', () => {
  it('names the fate, its objective and where the marker stands, by player count', () => {
    for (const factions of [FOUR.slice(0, 2), FOUR.slice(0, 3), FOUR]) {
      const sheet = fateSheet(campaign(factions, 'yellow'), 'yellow')!
      expect(sheet.name).toBe('Steward')
      expect(sheet.objective).toBe('Consolidate Your Imperial Power')
      expect(sheet.start).toBe(STEWARD_OBJECTIVE[factions.length])
      expect(sheet.left).toBe(sheet.start)
      expect(sheet.standing).toBe('First Regent')
    }
  })

  it('has a start of its own for every fate built for the act it is drawn for', () => {
    const base = campaign(FOUR.slice(0, 2), 'yellow')
    for (const fate of [...FATES, ...ACT_TWO_FATES.filter((f) => isBuilt(f, 2))]) {
      const state = withCampaignState({ ...base, act: actDrawnFor(fate) }, { fates: { ...campaignState(base).fates, yellow: fate } })
      expect(fateSheet(state, 'yellow')!.start, fate).toBeGreaterThan(0)
    }
    const pirate = withCampaignState({ ...base, act: 2 }, { fates: { ...campaignState(base).fates, yellow: 'pirate' } })
    expect(fateSheet(pirate, 'yellow')!.start).toBe(PIRATE_OBJECTIVE[2])
  })

  it('reads the Founder the same way: its own start, its one card, and a Regent until it leaves', () => {
    for (const factions of [FOUR.slice(0, 2), FOUR.slice(0, 3), FOUR]) {
      const state = campaign(factions, undefined, 5, 'yellow')
      const sheet = fateSheet(state, 'yellow')!
      expect(sheet.name).toBe('Founder')
      expect(sheet.objective).toBe('Inspire Confidence in the Cause')
      expect(sheet.start).toBe(FOUNDER_OBJECTIVE[factions.length])
      expect(sheet.left).toBe(sheet.start)
      expect(sheet.standing).toBe('Regent')
      expect(sheet.cards.map((c) => [c.name, c.kind, c.holder, c.where])).toEqual([
        ['Parade Fleets', 'guild', 'yellow', 'held by yellow'],
      ])
      const out = withCampaignState(state, { regents: campaignState(state).regents.filter((f) => f !== 'yellow') })
      expect(fateSheet(out, 'yellow')!.standing).toBe('Outlaw')
    }
    // Lost to an outrage, the card is still the Founder's to read.
    const state = campaign(FOUR, undefined, 5, 'yellow')
    const lost: GameState = { ...state, courtCards: move(state.courtCards, PARADE_FLEETS, CourtPile.discard()) }
    expect(fateSheet(lost, 'yellow')!.cards[0]).toMatchObject({ holder: undefined, where: 'in the Court discard' })
  })

  it('reads the Magnate the same way: 10 to go at any count, and its one card', () => {
    for (const factions of [FOUR.slice(0, 2), FOUR.slice(0, 3), FOUR]) {
      const state = startedWith(factions, { yellow: 'magnate' })
      const sheet = fateSheet(state, 'yellow')!
      expect(sheet.name).toBe('Magnate')
      expect(sheet.objective).toBe('Close Deals with Rivals')
      expect(sheet.start).toBe(10)
      expect(sheet.left).toBe(10)
      expect(sheet.cards.map((c) => [c.name, c.kind, c.holder, c.where])).toEqual([
        ['Merchant League', 'guild', 'yellow', 'held by yellow'],
      ])
    }
  })

  it('reads the Advocate the same way: 18 to go at any count, and its two cards', () => {
    for (const factions of [FOUR.slice(0, 2), FOUR.slice(0, 3), FOUR]) {
      const state = startedWith(factions, { yellow: 'advocate' })
      const sheet = fateSheet(state, 'yellow')!
      expect(sheet.name).toBe('Advocate')
      expect(sheet.objective).toBe('Prove Yourself to the Overseers')
      expect(sheet.start).toBe(ADVOCATE_OBJECTIVE[factions.length])
      expect(sheet.left).toBe(18)
      expect(sheet.cards.map((c) => [c.name, c.kind, c.holder, c.where])).toEqual([
        ['Guild Investigators', 'guild', 'yellow', 'held by yellow'],
        ['Guild Overseers', 'guild', 'yellow', 'held by yellow'],
      ])
    }
    // Lost and recovered onto a Court card, Overseers is attached there and held by nobody.
    const state = startedWith(FOUR, { yellow: 'advocate' })
    const pile = CourtPile.attached(1)
    const attached: GameState = { ...state, courtCards: move(register(state.courtCards, pile), GUILD_OVERSEERS, pile) }
    expect(fateSheet(attached, 'yellow')!.cards[1]).toMatchObject({ holder: undefined, where: 'attached to a card in the Court' })
    expect(fateSheet(attached, 'yellow')!.cards[0]!.id).toBe(GUILD_INVESTIGATORS)
  })

  it('lists every fate at the table, in seating order', () => {
    const state = campaign(FOUR, 'white', 5, 'yellow')
    expect(fateSheets(state).map((s) => [s.faction, s.name])).toEqual([
      ['red', 'Magnate'],
      ['yellow', 'Founder'],
      ['blue', 'Advocate'],
      ['white', 'Steward'],
    ])
  })

  it('says who holds each of its cards', () => {
    const sheet = fateSheet(campaign(FOUR, 'blue'), 'blue')!
    expect(sheet.cards.map((c) => [c.name, c.kind, c.holder, c.where])).toEqual([
      ['Imperial Authority', 'lore', 'blue', 'held by blue'],
      ['Dealmakers', 'guild', 'blue', 'held by blue'],
    ])
  })

  it('follows a card that has left its player', () => {
    const state = campaign(FOUR, 'blue')
    // Imperial Authority buried, as it is when its holder is expelled.
    const buried: GameState = {
      ...state,
      lores: { ...state.lores, blue: [] },
      courtCards: place(state.courtCards, [IMPERIAL_AUTHORITY], CourtPile.deck()),
    }
    const authority = fateSheet(buried, 'blue')!.cards[0]!
    expect([authority.holder, authority.where]).toEqual([undefined, 'buried in the Court deck'])

    // Dealmakers in a rival's hands is still the Steward's card to read, and says whose it is now.
    const taken: GameState = { ...state, courtCards: move(state.courtCards, DEALMAKERS, CourtPile.secured('red')) }
    expect(fateSheet(taken, 'blue')!.cards[1]).toMatchObject({ holder: 'red', where: 'held by red' })

    // Turned up in the row, discarded, and gone from the game altogether.
    const where = (s: GameState, card: 0 | 1): unknown[] => {
      const c = fateSheet(s, 'blue')!.cards[card]!
      return [c.holder, c.where]
    }
    const inRow: GameState = { ...buried, courtCards: move(buried.courtCards, IMPERIAL_AUTHORITY, CourtPile.slot(2)) }
    expect(where(inRow, 0)).toEqual([undefined, 'in the Court'])
    const discarded: GameState = { ...state, courtCards: move(state.courtCards, DEALMAKERS, CourtPile.discard()) }
    expect(where(discarded, 1)).toEqual([undefined, 'in the Court discard'])
    expect(where({ ...state, lores: { ...state.lores, blue: [] } }, 0)).toEqual([undefined, 'out of the game'])
  })

  it('before a marker is placed it stands where it will start', () => {
    const unplaced = withCampaignState(campaign(FOUR, 'blue'), { objectives: {} })
    expect(fateSheet(unplaced, 'blue')!.left).toBe(STEWARD_OBJECTIVE[4])
  })

  it('a player has no sheet until setup gives them a fate, and a base game has none at all', () => {
    const state = campaign(FOUR, 'blue')
    // Drawn fates are kept in the game: until then nobody has one.
    const drawing = startGame(campaignOptions({ factions: FOUR, seed: 5, drawFates: true }), registry)
    expect(drawing.continue.kind === 'ask' && drawing.continue.actions[0]!.type).toBe('campaign/keep-fate')
    expect(fateSheet(drawing.state, 'red')).toBeUndefined()
    expect(fateSheets(drawing.state)).toEqual([])
    const baseGame = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state
    expect(fateSheets(baseGame)).toEqual([])
    expect(hasEmpire(baseGame)).toBe(false)
    expect(hasEmpire(state)).toBe(true)
  })

  it('the marker in words', () => {
    expect(objectiveProgress(14)).toBe('14 to go')
    expect(objectiveProgress(0)).toBe('complete')
    expect(objectiveProgress(undefined)).toBe('not built yet')
  })

  it('reads a fate played inert in an act it is not built for as not built yet, never complete', () => {
    // Every fate is built now for each act it has, so this is one in an act before its own, which
    // no game deals.
    const base = campaign(FOUR)
    const state = withCampaignState({ ...base, act: 1 }, { fates: { red: 'pirate' }, objectives: {} })
    for (const f of ['red'] as const) {
      const sheet = fateSheet(state, f)!
      expect(sheet.left, f).toBeUndefined()
      expect(sheet.start, f).toBeUndefined()
      expect(sheet.objective, f).toBe('not built yet')
      expect(objectiveProgress(sheet.left)).toBe('not built yet')
    }
    // The chapter's report leaves out what has no marker.
    expect(buildChapterReport(state, state).objectives).toEqual([])
  })

  it('reads the Blight Speaker in Act II as any built fate: its objective, its marker and its card', () => {
    const base = campaign(FOUR, 'blue')
    const state = withCampaignState(
      { ...base, act: 2, courtCards: place(base.courtCards, [SPORE_SHIPS], CourtPile.secured('red')) },
      { fates: { ...campaignState(base).fates, red: 'blight-speaker', blue: 'founder' }, objectives: { red: 9 } },
    )
    expect(fateSheet(state, 'red')).toMatchObject({
      fate: 'blight-speaker',
      name: 'Blight Speaker',
      objective: 'Contact an Ancient Intelligence',
      left: 9,
      start: 14,
      cards: [{ id: SPORE_SHIPS, name: 'Spore Ships', kind: 'guild', holder: 'red', where: 'held by red' }],
    })
    // The band on its board, and a kept Founder's beside it.
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    expect(html).toContain('Contact an Ancient Intelligence')
    expect(html).toContain('5/14')
    expect(fateSheet(state, 'blue')!.objective).toBe('Distribute Power Fairly')
  })

  it('reads the Planet Breaker in Act II: its marker from 12, and Sycophants held', () => {
    const base = campaign(FOUR, 'blue')
    const state = withCampaignState(
      { ...base, act: 2, courtCards: place(base.courtCards, [SYCOPHANTS], CourtPile.secured('red')) },
      { fates: { ...campaignState(base).fates, red: 'planet-breaker' }, objectives: { red: 10 } },
    )
    expect(fateSheet(state, 'red')).toMatchObject({
      fate: 'planet-breaker',
      objective: 'Repair the Planet Hammer',
      left: 10,
      start: 12,
      cards: [{ id: SYCOPHANTS, name: 'Sycophants', kind: 'guild', holder: 'red', where: 'held by red' }],
    })
  })
})

/** Text as the markup has it. */
const escaped = (text: string): string => text.replaceAll("'", '&#x27;')

describe('the Overlord in Act III', () => {
  /** Red the Overlord with a marker at 20, Outraged by Fuel, and nothing Fuel of theirs. */
  const overlord = (): GameState => {
    const base = campaign(FOUR, 'blue')
    const state = withCampaignState(
      {
        ...base,
        act: 3,
        outraged: { ...base.outraged, red: ['Fuel'] },
        courtCards: place(base.courtCards, [OVERLORD_SYCOPHANTS], CourtPile.secured('red')),
      },
      { fates: { ...campaignState(base).fates, red: 'overlord' }, objectives: { red: 20 }, edicts: [REACH_REJECTS_OVERLORD] },
    )
    return state
  }

  it('reads its marker from 20, its card and its edict, and what the chapter would be worth now', () => {
    const state = overlord()
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({
      act: 3,
      objective: 'Rule and Control by Fear Alone',
      left: 20,
      start: 20,
      cards: [{ id: OVERLORD_SYCOPHANTS, name: 'Sycophants', holder: 'red' }],
    })
    expect(readInFull('overlord', 3)).toBe(true)
    const score = overlordScore(state, 'red')
    expect(sheet.now).toBe(
      score === undefined
        ? "As things stand, nothing at the chapter's end"
        : `As things stand, ${score.by} at the chapter's end: ${score.why}`,
    )
    // With no Outrage nothing counts.
    expect(fateSheet({ ...state, outraged: {} }, 'red')!.now).toBe("As things stand, nothing at the chapter's end")
    // A game whose rules are older has no marker for it, and says nothing of what it would gain.
    expect(fateSheet(withCampaignState(state, { objectives: {} }), 'red')!.now).toBeUndefined()
    expect(fateSheet(state, 'blue')!.now).toBeUndefined()
  })

  it('says how it wins, on its band and in the reader', () => {
    const state = overlord()
    const sheet = fateSheet(state, 'red')!
    const wins = escaped(FINAL_OBJECTIVE_WINS)
    const band = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    expect(band).toContain(wins)
    expect(band).toContain(escaped(sheet.now!))
    const read = (face: 'objective' | 'setup'): string =>
      renderToStaticMarkup(createElement(FateReaderBody, { fate: 'overlord', sheet, face, onFace: noop, onClose: noop }))
    expect(read('objective')).toContain(wins)
    expect(read('objective')).toContain(escaped(sheet.now!))
    expect(fateFaces('overlord', sheet).map((f) => f.label)).toEqual(expect.arrayContaining(['Sycophants', 'Reach Rejects Overlord']))
  })
})

describe('the Redeemer in Act III', () => {
  /** Red the Redeemer with a marker at 12 and no resource, Keeper not declared. */
  const redeemer = (): GameState => {
    const base = campaign(FOUR, 'blue')
    let { resources } = base
    for (const [id, at] of base.resources.at) {
      if (isResourceToken(id) && !at.startsWith('supply:')) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
    }
    return withCampaignState(
      { ...base, act: 3, resources, declared: [], lores: { ...base.lores, red: [IRE_OF_THE_KEEPERS] } },
      { fates: { ...campaignState(base).fates, red: 'redeemer' }, objectives: { red: 12 }, edicts: [REBUKE_OF_THE_KEEPERS] },
    )
  }
  const relics = (state: GameState, n: number): GameState => {
    let { resources } = state
    for (let i = 0; i < n; i++) resources = gain(resources, slotsOf(state, 'red'), 'Relic').tracker
    return { ...state, resources }
  }

  it('reads its marker from 12, its lore, its edict and its Court card, and what the chapter would be worth now', () => {
    const state = redeemer()
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({
      act: 3,
      objective: 'Subdue the Keepers and Shatter the Relics',
      left: 12,
      start: 12,
      cards: [{ id: IRE_OF_THE_KEEPERS, name: 'Ire of the Keepers', kind: 'lore', holder: 'red' }],
    })
    expect(readInFull('redeemer', 3)).toBe(true)
    expect(fateFaces('redeemer', sheet).map((f) => f.label)).toEqual(
      expect.arrayContaining(['Ire of the Keepers', 'Rebuke of the Keepers', 'Relic Fence']),
    )
    const now = (s: GameState): string => fateSheet(s, 'red')!.now!
    expect(now(state)).toBe("As things stand, 3 at the chapter's end: Keeper not being declared")
    expect(now(relics(state, 1))).toBe(
      "As things stand, 3 at the chapter's end: Keeper not being declared. If they win any ambition, 2 more for scrapping their Relic",
    )
    const declared = { ...state, declared: [{ ambition: 'Keeper' as const, marker: { high: 5, low: 3 }, round: 1 }] }
    expect(now(declared)).toBe("As things stand, nothing at the chapter's end")
    expect(now(relics(declared, 2))).toBe(
      "As things stand, 3 at the chapter's end: winning Keeper. If they win any ambition, 2 more for each of their 2 Relics they scrap",
    )
  })
})

describe('the Admiral kept for Act II', () => {
  /** Red the Admiral, in Act I or kept for Act II, holding Imperial Officers. */
  const admiral = (act: 1 | 2): GameState => {
    const base = campaign(FOUR, 'blue')
    return withCampaignState(
      { ...base, act, courtCards: place(base.courtCards, [IMPERIAL_OFFICERS], CourtPile.secured('red')) },
      { fates: { ...campaignState(base).fates, red: 'admiral' }, objectives: { red: act === 1 ? 9 : 24 } },
    )
  }

  it("has the act's objective and marker, and the card it still holds from Act I", () => {
    expect(fateSheet(admiral(1), 'red')).toMatchObject({ act: 1, objective: 'Prove Yourself as a New Admiral', left: 9, start: ADMIRAL_OBJECTIVE[4] })
    expect(fateSheet(admiral(2), 'red')).toMatchObject({
      act: 2,
      objective: "Expand the Navy's Holdings",
      left: 24,
      start: 30,
      cards: [{ id: IMPERIAL_OFFICERS, holder: 'red', where: 'held by red' }],
    })
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state: admiral(2), current: 'red' }))
    expect(html).toContain('Expand the Navy&#x27;s Holdings')
    expect(html).toContain('6/30')
    expect(html).toContain('2 for each Regent agent captured')
    expect(html).not.toContain('Prove Yourself as a New Admiral')
  })

  it("reads Act II's cards first, then what it has from Act I, by the sheet's act", () => {
    const faces = (act: 1 | 2) => fateFaces('admiral', fateSheet(admiral(act), 'red')).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])
    expect(readInFull('admiral', 2)).toBe(true)
    expect(faces(2)).toEqual([
      ['Objective', 'f07/f07-12b.webp', undefined],
      ['Setup', 'f07/f07-12a.webp', undefined],
      ['Resolution', 'f07/f07-14.webp', undefined],
      ['Fate card', 'fate/fate07.webp', undefined],
      ['Command Chaos', 'f07/f07-13.webp', 'into the Court at the setup of Act II'],
      // What the Resolution card does, completed and failed.
      ['Mass Uprising', 'f07/f07-17.webp', 'into the Court at the end of Act II, with the objective complete'],
      ['Mass Uprising', 'f07/f07-18.webp', 'into the Court at the end of Act II, with the objective complete'],
      ['Imperial Defectors', 'f07/f07-15.webp', 'into the Court at the end of Act II, with the objective failed'],
      ['Imperial Defectors', 'f07/f07-16.webp', 'into the Court at the end of Act II, with the objective failed'],
      ['Imperial Officers', 'f07/f07-02.webp', 'held by red'],
      ['Use Imperial Foundries', 'f07/f07-03.webp', 'an edict in the rules booklet'],
      ['Honor Guard', 'f07/f07-05.webp', 'gained at the end of Act I, with the objective complete'],
    ])
    expect(faces(1)[0]).toEqual(['Objective', 'f07/f07-01b.webp', undefined])
    expect(faces(1).map(([label]) => label)).not.toContain('Command Chaos')
    const html = renderToStaticMarkup(
      createElement(FateReaderBody, { fate: 'admiral', sheet: fateSheet(admiral(2), 'red'), face: COMMAND_CHAOS, onFace: noop, onClose: noop }),
    )
    expect(html).toContain('Admiral: Command Chaos')
    expect(html).toContain('from 30')
    expect(html).toContain('Expand the Navy&#x27;s Holdings')
  })
})

describe('the Steward kept for Act II', () => {
  /** Blue the Steward, kept for Act II, with the Quorum in force. */
  const steward = (): GameState => {
    const base = campaign(FOUR, 'blue')
    return withCampaignState({ ...base, act: 2 }, { edicts: [IMPERIAL_QUORUM], objectives: { blue: 15 } })
  }

  it("has the act's objective, and reads Imperial Quorum before what it has from Act I", () => {
    const sheet = fateSheet(steward(), 'blue')
    expect(sheet).toMatchObject({ act: 2, objective: 'Expand the Empire', left: 15, start: 22 })
    const faces = fateFaces('steward', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, '')])
    expect(faces.slice(0, 5)).toEqual([
      ['Objective', 'f01/f01-12b.webp'],
      ['Setup', 'f01/f01-12a.webp'],
      ['Resolution', 'f01/f01-14.webp'],
      ['Fate card', 'fate/fate01.webp'],
      ['Imperial Quorum', 'f01/f01-13.webp'],
    ])
    // After what its Resolution card brings.
    expect(faces.slice(-3)).toEqual([
      ['Imperial Authority', 'f01/f01-02.webp'],
      ['Dealmakers', 'f01/f01-03.webp'],
      ['Imperial Protectors', 'f01/f01-08.webp'],
    ])
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state: steward(), current: 'blue' }))
    expect(html).toContain('7/22')
    expect(html).toContain('1 for each resource in the Imperial Trust')
  })
})

describe('the Partisan kept for Act II', () => {
  /** Red the Partisan, kept for Act II, with the law in force and People's Hero held. */
  const partisan = (): GameState => {
    const base = campaign(FOUR, 'blue')
    const { fates } = campaignState(base)
    const state = { ...base, act: 2, lores: { ...base.lores, red: [PEOPLES_HERO] } }
    return withCampaignState(state, { laws: [PARTISAN_SEIZING_LAW], fates: { ...fates, red: 'partisan' }, objectives: { red: 7 } })
  }

  it("has the act's objective, and reads the law in place of its own Partisan Seizing", () => {
    const sheet = fateSheet(partisan(), 'red')
    expect(sheet).toMatchObject({ act: 2, objective: 'Show Your Leadership', left: 7, start: 12 })
    const faces = fateFaces('partisan', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])
    const [won, lost] = ['of Act II, with the objective complete', 'of Act II, with the objective failed']
    expect(faces.slice(0, 12)).toEqual([
      ['Objective', 'f06/f06-15b.webp', undefined],
      ['Setup', 'f06/f06-15a.webp', undefined],
      ['Resolution', 'f06/f06-18.webp', undefined],
      ['Fate card', 'fate/fate06.webp', undefined],
      ["People's Hero", 'f06/f06-17.webp', 'held by red'],
      ['Partisan Seizing', 'f06/f06-16.webp', 'a law in force for every player'],
      ['Guilds Decry Terror', 'f06/f06-19.webp', `an edict in the rules booklet from the end ${won}`],
      ['Terror Strike', 'f06/f06-20.webp', `into the Court at the end ${won}`],
      ['Terror Strike', 'f06/f06-21.webp', `into the Court at the end ${won}`],
      ['Spacing Union', 'f06/f06-22.webp', `into the Court at the end ${lost}`],
      ['Arms Union', 'f06/f06-23.webp', `into the Court at the end ${lost}`],
      ['Informants', 'f06/f06-02.webp', 'out of the game'],
    ])
    expect(faces.filter(([label]) => label === 'Partisan Seizing')).toHaveLength(1)
    // In Act I it is the Partisan's own ability.
    expect(fateFaces('partisan', undefined, 1).map((f) => f.art.replace(/^.*game-assets\//, ''))).toContain('f06/f06-03.webp')
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state: partisan(), current: 'red' }))
    expect(html).toContain('5/12')
    expect(html).toContain('1 for each action card played while they have the initiative')
    // The Empire sheet names the law beside the campaign's own.
    const sheetHtml = renderToStaticMarkup(createElement(EmpireSheetBody, { state: partisan(), onArt: noop, onFate: noop }))
    expect(sheetHtml).toContain('Partisan Seizing')
    expect(sheetHtml).toContain('f06/f06-16.webp')
  })
})

describe('the Advocate kept for Act II', () => {
  /** White the Advocate, kept for Act II, with the edict and the card for the Summit in play. */
  const advocate = (): GameState => {
    const base = campaign(FOUR, 'blue')
    const { fates } = campaignState(base)
    return withCampaignState(
      { ...base, act: 2 },
      { laws: [GUILD_NEGOTIATIONS], edicts: [ADVOCATES_DEMAND], fates: { ...fates, white: 'advocate' }, objectives: { white: 7 } },
    )
  }

  it("has the act's objective, and reads the edict and the Summit card after it", () => {
    const sheet = fateSheet(advocate(), 'white')
    expect(sheet).toMatchObject({ act: 2, objective: 'Connect with the Guilds', left: 7, start: 12 })
    const faces = fateFaces('advocate', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])
    expect(faces.slice(0, 6)).toEqual([
      ['Objective', 'f04/f04-12b.webp', undefined],
      ['Setup', 'f04/f04-12a.webp', undefined],
      ['Resolution', 'f04/f04-15.webp', undefined],
      ['Fate card', 'fate/fate04.webp', undefined],
      ["Advocate's Demand", 'f04/f04-13.webp', 'an edict in the rules booklet'],
      ['Guild Negotiations', 'f04/f04-14.webp', 'a rule of the Summit, for every player'],
    ])
    // What the Resolution card does, completed and failed.
    const completed = 'into the Court at the end of Act II, with the objective complete'
    expect(faces.slice(6, 13)).toEqual([
      ['Guild Fair', 'f04/f04-16.webp', completed],
      ['Material Guildmasters', 'f04/f04-17.webp', completed],
      ['Fuel Guildmasters', 'f04/f04-18.webp', completed],
      ['Weapons Guildmasters', 'f04/f04-19.webp', completed],
      ['Relic Guildmasters', 'f04/f04-20.webp', completed],
      ['Psionic Guildmasters', 'f04/f04-21.webp', completed],
      ['Guilds Withdraw', 'f04/f04-22.webp', 'into the Court at the end of Act II, with the objective failed'],
    ])
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state: advocate(), current: 'white' }))
    expect(html).toContain('5/12')
    // Neither is an Act I Advocate's.
    expect(fateFaces('advocate', undefined, 1).map((f) => f.label)).not.toContain('Guild Negotiations')
  })

  it('is on the Empire sheet: the edict among the edicts, and the Summit card as one', () => {
    const html = renderToStaticMarkup(createElement(EmpireSheetBody, { state: advocate(), onArt: noop, onFate: noop }))
    expect(html).toContain('f04/f04-13.webp')
    expect(html).toContain('f04/f04-14.webp')
    expect(html).toContain('Guild Negotiations')
    const without = withCampaignState(advocate(), { laws: undefined, edicts: undefined })
    expect(renderToStaticMarkup(createElement(EmpireSheetBody, { state: without, onArt: noop, onFate: noop }))).not.toContain('f04-1')
  })
})

describe('the Caretaker kept for Act II', () => {
  /** White the Caretaker, kept for Act II, with Librarians held and the card for the Summit in play. */
  const caretaker = (): GameState => {
    const base = campaign(FOUR, 'blue')
    const { fates } = campaignState(base)
    return withCampaignState(
      { ...base, act: 2, courtCards: place(base.courtCards, [LIBRARIANS], CourtPile.secured('white')) },
      { laws: [KNOWLEDGE_SET_FREE], fates: { ...fates, white: 'caretaker' }, objectives: { white: 5 } },
    )
  }

  it("has the act's objective and card, and reads the Summit card after them", () => {
    const sheet = fateSheet(caretaker(), 'white')
    expect(sheet).toMatchObject({
      act: 2,
      objective: "Collect the Galaxy's Knowledge",
      left: 5,
      start: 9,
    })
    expect(sheet!.cards[0]).toEqual({ id: LIBRARIANS, name: 'Librarians', kind: 'guild', holder: 'white', where: 'held by white' })
    const faces = fateFaces('caretaker', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, '')])
    expect(faces).toEqual(
      expect.arrayContaining([
        ['Objective', 'f05/f05-12b.webp'],
        ['Setup', 'f05/f05-12a.webp'],
        ['Librarians', 'f05/f05-13.webp'],
        ['Knowledge Set Free', 'f05/f05-14.webp'],
      ]),
    )
    expect(renderToStaticMarkup(createElement(PlayerBoards, { state: caretaker(), current: 'white' }))).toContain('4/9')
  })

  it('has its Summit card on the Empire sheet', () => {
    const html = renderToStaticMarkup(createElement(EmpireSheetBody, { state: caretaker(), onArt: noop, onFate: noop }))
    expect(html).toContain('f05/f05-14.webp')
    expect(html).toContain('Knowledge Set Free')
  })

  it('has for Act III its edict, and in Act II the cards it may send into the Court there', () => {
    expect(readInFull('caretaker', 3)).toBe(true)
    const faces = (act: Act) => fateFaces('caretaker', undefined, act).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])
    expect(faces(3).slice(0, 4)).toEqual([
      ['Objective', 'f05/f05-20b.webp', undefined],
      ['Setup', 'f05/f05-20a.webp', undefined],
      ['Fate card', 'fate/fate05.webp', undefined],
      ['Golems Sate Their Appetite', 'f05/f05-21.webp', 'an edict in the rules booklet'],
    ])
    // Then what the acts before gave it, less what went into the Court.
    expect(faces(3).slice(4).map(([label]) => label)).toEqual([
      'Librarians',
      'Knowledge Set Free',
      'Golem Beacon',
      'Golem Hearth',
      'Stone-Speakers',
      'Golems',
      'Golem Actions',
    ])
    const court = 'into the Court at the end of Act II, with the objective complete'
    expect(faces(2).filter(([label]) => label === 'Golem Worship')).toEqual(
      ['f05-17', 'f05-18', 'f05-19'].map((id) => ['Golem Worship', `f05/${id}.webp`, court]),
    )
  })
})

describe('the Believer kept for Act II', () => {
  /** White the Believer, kept for Act II, with the law, the edict and this side of the Doctrine up. */
  const believer = (doctrine: FaithfulSide = 'Wisdom'): GameState => {
    const base = campaign(FOUR, 'blue')
    const { fates } = campaignState(base)
    return withCampaignState(
      { ...base, act: 2 },
      {
        laws: [DOCTRINAL_FAITH],
        edicts: [SET_DOCTRINE],
        faith: { doctrine, ideals: {} },
        fates: { ...fates, white: 'believer' },
        objectives: { white: 11 },
      },
    )
  }
  const art = (path: string): string => path.replace(/^.*game-assets\//, '')

  it("has the act's objective, and reads the law, the Doctrine that is up and the edict after it", () => {
    const sheet = fateSheet(believer(), 'white')
    expect(sheet).toMatchObject({ act: 2, objective: 'Develop the Ideals of your Faith', left: 11, start: 16, doctrine: 'Wisdom' })
    const faces = fateFaces('believer', sheet).map((f) => [f.label, art(f.art), f.note])
    const failed = 'from the end of Act II, with the objective failed, in place of'
    expect(faces.slice(0, 11)).toEqual([
      ['Objective', 'f08/f08-20b.webp', undefined],
      ['Setup', 'f08/f08-20a.webp', undefined],
      ['Resolution', 'f08/f08-24.webp', undefined],
      ['Fate card', 'fate/fate08.webp', undefined],
      ['Doctrinal Faith', 'f08/f08-23.webp', 'a law in force for every player'],
      ['Repressed Faith', 'f08/f08-28.webp', `a law in force for every player ${failed} Doctrinal Faith`],
      ['Doctrine', 'f08/f08-22b.webp', 'Wisdom, until Set Doctrine turns it over'],
      ['Set Doctrine', 'f08/f08-21.webp', 'an edict in the rules booklet'],
      ['Set Lay Doctrine', 'f08/f08-27.webp', `an edict in the rules booklet ${failed} Set Doctrine`],
      ['The Prophet', 'f08/f08-25.webp', 'gained at the end of Act II, with the objective complete, for The Young Light'],
      ['Secret Order', 'f08/f08-26.webp', 'into the Court at the end of Act II, with the objective failed'],
    ])
    expect(fateFaces('believer', fateSheet(believer('Zeal'), 'white')).map((f) => art(f.art))).toContain('f08/f08-22a.webp')
    expect(renderToStaticMarkup(createElement(PlayerBoards, { state: believer(), current: 'white' }))).toContain('5/16')
  })

  it('keeps what Act I gave it, less Spreading the Faith and its stack, which are gone as Act I ends', () => {
    for (const sheet of [fateSheet(believer(), 'white'), undefined]) {
      const faces = fateFaces('believer', sheet, 2)
      const names = faces.map((f) => f.label)
      expect(names).toEqual(expect.arrayContaining(['Faithful Disciples', 'Faithful Cards', 'Pluralistic Faith', 'The Young Light']))
      expect(names).not.toContain('Spreading the Faith')
      expect(names).not.toContain('Faithful stack')
      expect(new Set(faces.map((f) => f.key)).size).toBe(faces.length)
    }
    const actOne = fateFaces('believer', undefined, 1).map((f) => f.label)
    expect(actOne).toEqual(expect.arrayContaining(['Spreading the Faith', 'Faithful stack']))
    expect(actOne).not.toContain('Doctrine')
  })

  it('has its edict, its law and the Doctrine that is up on the Empire sheet', () => {
    const sheet = (state: GameState): string => renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop }))
    const html = sheet(believer())
    for (const card of ['f08-21', 'f08-23', 'f08-22b']) expect(html).toContain(`f08/${card}.webp`)
    expect(html).toContain('Doctrine of Wisdom')
    expect(sheet(believer('Zeal'))).toContain('Doctrine of Zeal')
    const without = withCampaignState(believer(), { laws: undefined, edicts: undefined, faith: undefined })
    expect(sheet(without)).not.toContain('f08-2')
  })
})

describe('the Magnate kept for Act II', () => {
  /** White the Magnate, kept for Act II, with the laws and the edict, and these Monopolies held. */
  const magnate = (monopolies: Partial<Record<Resource, FactionId>> = { Fuel: 'red', Relic: 'white' }): GameState => {
    const base = campaign(FOUR, 'blue')
    const { fates } = campaignState(base)
    return withCampaignState(
      { ...base, act: 2 },
      {
        laws: [MONOPOLY_CONSENT, WAR_PROFITEERING],
        edicts: [GAIN_MONOPOLIES],
        monopolies,
        fates: { ...fates, white: 'magnate' },
        objectives: { white: 9 },
      },
    )
  }
  const art = (path: string): string => path.replace(/^.*game-assets\//, '')

  it("has the act's objective, and reads its law, its edict, its Summit card and the Monopolies", () => {
    const sheet = fateSheet(magnate(), 'white')
    expect(sheet).toMatchObject({ act: 2, objective: 'Corner the Market', left: 9, start: 12 })
    const open = 'for whoever has more than half of its resource in play, as the Edicts resolve'
    const faces = fateFaces('magnate', sheet).map((f) => [f.label, art(f.art), f.note])
    expect(faces.slice(0, 12)).toEqual([
      ['Objective', 'f03/f03-12b.webp', undefined],
      ['Setup', 'f03/f03-12a.webp', undefined],
      ['Resolution', 'f03/f03-21.webp', undefined],
      ['Fate card', 'fate/fate03.webp', undefined],
      ['War Profiteering', 'f03/f03-20.webp', 'a law in force for every player'],
      ['Gain Monopolies', 'f03/f03-18.webp', 'an edict in the rules booklet'],
      ['Monopoly Consent', 'f03/f03-19.webp', 'a rule of the Summit, for every player'],
      ['Material Monopoly', 'f03/f03-13.webp', open],
      ['Fuel Monopoly', 'f03/f03-14.webp', 'held by red'],
      ['Relic Monopoly', 'f03/f03-15.webp', 'held by white'],
      ['Psionic Monopoly', 'f03/f03-16.webp', open],
      ['Weapon Monopoly', 'f03/f03-17.webp', open],
    ])
    // Act I's card is still theirs, and is read after them.
    expect(faces.slice(-1).map(([label]) => label)).toEqual(['Merchant League'])
    // Between them, what its Act II Resolution card gives and what it sends into the Court.
    expect(faces.slice(12, -1).map(([label]) => label)).toEqual([
      'Prospectors',
      ...['Material', 'Fuel', 'Weapon', 'Psionic', 'Relic'].map((r) => `${r} Cartel`),
      ...['Extortion', 'Extortion'],
    ])
    expect(fateFaces('magnate', undefined, 2).map((f) => f.note).filter((n) => n === open)).toHaveLength(5)
    const actOne = fateFaces('magnate', undefined, 1).map((f) => f.label)
    expect(actOne).toContain('Merchant League')
    expect(actOne.filter((name) => name.endsWith('Monopoly'))).toEqual([])
  })

  it('has each Monopoly on its holder\'s board, with what is left in its supply', () => {
    const state = magnate()
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'white' })).replaceAll('&#x27;', "'")
    const pills = [...html.matchAll(/class="pb-guild pb-drafted lore pb-monopoly" title="([^"]*)".*?<b>(\d+)<\/b>/g)].map((m) => [m[1], Number(m[2])])
    const left = (r: Resource): number => supplyOf(state.resources, r).length
    // The board in play comes first.
    expect(pills).toEqual([
      [`Relic Monopoly — the ${left('Relic')} Relic in the supply count as white's, and cannot be spent. Click to read`, left('Relic')],
      [`Fuel Monopoly — the ${left('Fuel')} Fuel in the supply count as red's, and cannot be spent. Click to read`, left('Fuel')],
    ])
    expect(html).toContain('3/12')
    expect(renderToStaticMarkup(createElement(PlayerBoards, { state: magnate({}), current: 'white' }))).not.toContain('pb-monopoly')
  })

  it('has its edict, its law and its Summit card on the Empire sheet', () => {
    const sheet = (state: GameState): string => renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop }))
    const html = sheet(magnate())
    for (const card of ['f03-18', 'f03-19', 'f03-20']) expect(html).toContain(`f03/${card}.webp`)
    expect(sheet(withCampaignState(magnate(), { laws: undefined, edicts: undefined, monopolies: undefined }))).not.toContain('f03-')
  })
})

describe('the Magnate kept for Act III', () => {
  /** White the Magnate with the law in force, a Regent or not, one Monopoly theirs and one scrapped. */
  const magnate = (regents: readonly FactionId[]): GameState => {
    const base = campaign(FOUR, 'blue')
    const state = withCampaignState(
      { ...base, act: 3, chapter: 2, rulesVersion: RULES_VERSION, courtCards: place(register(base.courtCards, COURT_SCRAP), ['f03-14'], COURT_SCRAP) },
      {
        laws: [MONOPOLY_CONSENT, WAR_PROFITEERING, CLOSED_AND_OPEN_ECONOMY],
        edicts: [GAIN_MONOPOLIES],
        monopolies: { Relic: 'white' },
        fates: { red: 'overlord', yellow: 'judge', blue: 'guardian', white: 'magnate' },
        objectives: {},
        regents: [...regents],
      },
    )
    return state
  }
  const shown = (state: GameState): unknown[] =>
    fateFaces('magnate', fateSheet(state, 'white')).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])

  it('has its two grand ambitions, its law, the side of the Economy card that is up and the Monopolies', () => {
    const state = magnate(['white', 'red'])
    const sheet = fateSheet(state, 'white')!
    expect(sheet).toMatchObject({ act: 3, objective: 'Escape the Reach, Content with Your Riches', left: undefined, economy: 'closed' })
    expect(sheet.grand?.tests.map(({ met, why }) => [met, why])).toEqual([[true, 'the Relic Monopoly'], [false, 'the Relic Monopoly']])
    expect(shown(state).slice(0, 5)).toEqual([
      ['Objective', 'f03/f03-25b.webp', undefined],
      ['Setup', 'f03/f03-25a.webp', undefined],
      ['Fate card', 'fate/fate03.webp', undefined],
      ['Closed & Open Economy', 'f03/f03-27.webp', 'a law in force for every player'],
      ['Economy', 'f03/f03-26a.webp', 'Closed Economy, as the Magnate is a Regent'],
    ])
    const monopolies = shown(state).filter((f) => String((f as string[])[0]).endsWith('Monopoly'))
    expect(monopolies.map((f) => (f as string[])[2])).toEqual([
      'for whoever has more than half of its resource in play, as the Edicts resolve',
      'scrapped, out of the game',
      'held by white',
      'for whoever has more than half of its resource in play, as the Edicts resolve',
      'for whoever has more than half of its resource in play, as the Edicts resolve',
    ])
    expect(shown(magnate(['red']))[4]).toEqual(['Economy', 'f03/f03-26b.webp', 'Open Economy, as the Magnate is an Outlaw'])
    // Before a game, either side may come.
    expect(readInFull('magnate', 3)).toBe(true)
    expect(fateFaces('magnate', undefined, 3).find((f) => f.key === 'economy')?.note).toBe('Closed while the Magnate is a Regent, and Open while an Outlaw')
  })
})

describe('the Founder kept for Act II', () => {
  /** White the Founder, kept for Act II, with the laws and the edict, and these Members. */
  const founder = (members: FactionId[] = FOUR, marker?: Ambition): GameState => {
    const base = campaign(FOUR, 'blue')
    const { fates } = campaignState(base)
    return withCampaignState(
      { ...base, act: 2 },
      {
        laws: [COMMONWEALTH_AMBITION, COMMONWEALTH_MEMBERSHIP],
        edicts: [CALL_FOR_ARMISTICE],
        commonwealth: { members, marker },
        fates: { ...fates, red: fates.white, white: 'founder' },
        objectives: { white: 10 },
      },
    )
  }
  const art = (path: string): string => path.replace(/^.*game-assets\//, '')

  it("has the act's objective, and reads its laws, its titles, its edict and the Armistices", () => {
    const sheet = fateSheet(founder(['red', 'white']), 'white')
    expect(sheet).toMatchObject({ act: 2, objective: 'Distribute Power Fairly', left: 10, start: 16, members: ['red', 'white'] })
    const court = 'into the Court when a Member attaches it, by Call for Armistice'
    const faces = fateFaces('founder', sheet).map((f) => [f.label, art(f.art), f.note])
    const failed = 'into the Court at the end of Act II, with the objective failed'
    expect(faces.slice(0, 16)).toEqual([
      ['Objective', 'f02/f02-12b.webp', undefined],
      ['Setup', 'f02/f02-12a.webp', undefined],
      ['Resolution', 'f02/f02-23.webp', undefined],
      ['Fate card', 'fate/fate02.webp', undefined],
      ['Commonwealth Ambition', 'f02/f02-14.webp', 'a law in force for every player'],
      ['Commonwealth Membership', 'f02/f02-22.webp', 'a law in force for every player'],
      ['Founder of the Commonwealth', 'f02/f02-13.webp', 'held by the Founder'],
      ['Member of the Commonwealth', 'f02/f02-18.webp', 'held by red, white'],
      ['Call for Armistice', 'f02/f02-15.webp', 'an edict in the rules booklet'],
      ['Spirit of Freedom', 'f02/f02-24.webp', 'gained at the end of Act II, with the objective complete'],
      ['Armistice', 'f02/f02-16.webp', court],
      ['Armistice', 'f02/f02-17.webp', court],
      ['Construction Union', 'f02/f02-08.webp', failed],
      ['Construction Union', 'f02/f02-09.webp', failed],
      ['Admin Union', 'f02/f02-10.webp', failed],
      ['Admin Union', 'f02/f02-11.webp', failed],
    ])
    // What Act I gave it is still theirs, and is read after them.
    expect(faces.slice(16).map(([label]) => label)).toEqual(['Parade Fleets', 'Book of Liberation'])
    const member = (s: typeof sheet): string | undefined => fateFaces('founder', s, 2).find((f) => f.label === 'Member of the Commonwealth')?.note
    expect(member(undefined)).toBe('held by every player until they harm a Free building')
    expect(member(fateSheet(founder([]), 'white'))).toBe('held by nobody now')
    expect(fateFaces('founder', undefined, 1).map((f) => f.label)).not.toContain('Member of the Commonwealth')
  })

  it('has for Act III its Guild card and its edict in place of the one that is scrapped, with the Armistices', () => {
    expect(readInFull('founder', 3)).toBe(true)
    const attached = 'into the Court when a Member or the Founder attaches it, by Mass Call for Armistice'
    const faces = fateFaces('founder', undefined, 3).map((f) => [f.label, art(f.art), f.note])
    expect(faces.slice(0, 7)).toEqual([
      ['Objective', 'f02/f02-25b.webp', undefined],
      ['Setup', 'f02/f02-25a.webp', undefined],
      ['Fate card', 'fate/fate02.webp', undefined],
      ['Freedom Fighters', 'f02/f02-27.webp', undefined],
      ['Mass Call for Armistice', 'f02/f02-26.webp', 'an edict in the rules booklet'],
      ['Armistice', 'f02/f02-16.webp', attached],
      ['Armistice', 'f02/f02-17.webp', attached],
    ])
    // Then what the acts before gave it, less Call for Armistice.
    expect(faces.slice(7).map(([label]) => label)).toEqual([
      'Commonwealth Ambition',
      'Commonwealth Membership',
      'Founder of the Commonwealth',
      'Member of the Commonwealth',
      'Spirit of Freedom',
      'Parade Fleets',
      'Book of Liberation',
    ])
  })

  it("has each player's titles on their board, and the marker with the Founder until it is put down", () => {
    const boards = (state: GameState): string =>
      renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'white' })).replaceAll('&#x27;', "'")
    const pills = (state: GameState): string[] => [...boards(state).matchAll(/title="((?:Founder|Member) of the Commonwealth — [^"]*)"/g)].map((m) => m[1]!)
    const member = (f: string): string =>
      `Member of the Commonwealth — ${f} acts with Free buildings the Empire does not control as if they were Loyal, until they harm one. Click to read`
    // The board in play comes first.
    expect(pills(founder(['red', 'white']))).toEqual([
      'Founder of the Commonwealth — white has the Commonwealth Ambition marker, and may put it on an ambition they declare. Click to read',
      member('white'),
      member('red'),
    ])
    expect(boards(founder())).toContain('aria-label="Commonwealth Ambition"')
    const down = founder(['red'], 'Tycoon')
    expect(pills(down)[0]).toContain('the Commonwealth Ambition marker is on Tycoon, and comes back once it is scored')
    expect(boards(down)).not.toContain('aria-label="Commonwealth Ambition"')
    expect(boards(campaign(FOUR))).not.toContain('of the Commonwealth')
  })

  it('has its edict and its laws on the Empire sheet', () => {
    const sheet = (state: GameState): string => renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop }))
    const html = sheet(founder())
    for (const card of ['f02-14', 'f02-15', 'f02-22']) expect(html).toContain(`f02/${card}.webp`)
    expect(sheet(withCampaignState(founder(), { laws: undefined, edicts: undefined }))).not.toContain('f02-')
  })
})

describe("a fate's own ability card, named off the table", () => {
  it('is named by its id, for the card actions it offers; any other card is none', () => {
    expect(abilityName('f11-03a')).toBe('Hammer Fragments')
    expect(abilityName('f08-03')).toBe('Spreading the Faith')
    expect(abilityName(DEALMAKERS)).toBeUndefined()
    expect(abilityName('bc01')).toBeUndefined()
  })
})

describe('the fate reader', () => {
  it('offers the objective first, then the setup, the Resolution, the Fate card and each of the fate\'s cards', () => {
    const sheet = fateSheet(campaign(FOUR, 'blue'), 'blue')!
    const faces = fateFaces('steward', sheet)
    // Its setup's cards, then what its Act I Resolution card carries into Act II.
    expect(faces.map((f) => f.label)).toEqual([
      ...['Objective', 'Setup', 'Resolution', 'Fate card', 'Imperial Authority', 'Dealmakers', 'Imperial Protectors'],
      ...['Council Intrigue', 'Tax Collectors', 'Hunter Squads', 'Empire Falls', 'Lesser Regent', 'Lesser Regent'],
    ])
    expect(faces.map((f) => f.art.replace(/^.*game-assets\//, ''))).toEqual([
      'f01/f01-01b.webp',
      'f01/f01-01a.webp',
      'f01/f01-04.webp',
      'fate/fate01.webp',
      ...['02', '03', '08', '05', '06', '07', '09', '10', '11'].map((n) => `f01/f01-${n}.webp`),
    ])
    expect(faces.slice(0, 7).map((f) => f.note)).toEqual([
      ...[undefined, undefined, undefined, undefined, 'held by blue', 'held by blue'],
      'a law in force for every player from the end of Act I, with the objective complete',
    ])
    expect(faces.at(-1)!.note).toBe('into the Court at the end of Act I, with the objective failed')
    // What its Act II one carries into Act III is read with Act II.
    const actTwo = fateFaces('steward', undefined, 2)
    expect(actTwo.filter((f) => f.group === 'completed').map((f) => f.key)).toEqual(['f01-15', 'f01-16', 'f01-17'])
    expect(actTwo.filter((f) => f.group === 'failed').map((f) => f.key)).toEqual(['f01-18', 'f01-19', 'f01-20', 'f01-21'])
  })

  it('draws the chosen card, the marker and whose fate it is', () => {
    const state = withCampaignState(campaign(FOUR, 'blue'), { objectives: { blue: 6 } })
    const sheet = fateSheet(state, 'blue')!
    const html = renderToStaticMarkup(
      createElement(FateReaderBody, { fate: 'steward', sheet, face: DEALMAKERS, onFace: noop, onClose: noop }),
    )
    expect(html).toContain('f01/f01-03.webp')
    expect(html).toContain('Steward: Dealmakers')
    expect(html).toContain('blue’s fate')
    expect(html).toContain('<b>6 to go, from 14</b>')
    // What is said of the card that is open.
    expect(html).toContain('Dealmakers: held by blue')
    expect(html).toContain('First Regent')
    expect(html).toContain('Consolidate Your Imperial Power')
  })

  it('a completed objective says so', () => {
    const state = withCampaignState(campaign(FOUR, 'blue'), { objectives: { blue: 0 } })
    const html = renderToStaticMarkup(
      createElement(FateReaderBody, {
        fate: 'steward',
        sheet: fateSheet(state, 'blue')!,
        face: 'objective',
        onFace: noop,
        onClose: noop,
      }),
    )
    expect(html).toContain('<b>complete</b>')
    expect(html).toContain('fate-progress done')
    expect(html).toContain('<span class="fate-step-left">complete</span>')
    expect(html).not.toContain('from 14')
  })

  it('reads an Act II fate that is built in full, for either act: its objective by name and the card its setup gives', () => {
    expect(readInFull('blight-speaker')).toBe(true)
    expect(readInFull('blight-speaker', 2)).toBe(true)
    expect(readInFull('pirate', 2)).toBe(true)
    expect(readInFull('pathfinder', 2)).toBe(true)
    expect(readInFull('hegemon', 2)).toBe(true)
    expect(readInFull('planet-breaker', 2)).toBe(true)
    expect(readInFull('pacifist', 2)).toBe(true)
    expect(readInFull('warden', 2)).toBe(true)
    // The Warden's lore, the two laws it brings into force, and the six titles they give.
    const title = 'held by the player whose city has the Seat of its cluster'
    expect(
      fateFaces('warden', undefined, 2).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f16/f16-01b.webp', undefined],
      ['Setup', 'f16/f16-01a.webp', undefined],
      ['Resolution', 'f16/f16-11.webp', undefined],
      ['Fate card', 'fate/fate16.webp', undefined],
      ['Claims of Nobility', 'f16/f16-02.webp', undefined],
      ['Seats & Fiefs', 'f16/f16-09.webp', 'a law in force for every player'],
      ['Feudal Law', 'f16/f16-10.webp', 'a law in force for every player'],
      ['Lord of the 1st Cluster', 'f16/f16-03.webp', title],
      ['Lord of the 2nd Cluster', 'f16/f16-04.webp', title],
      ['Lord of the 3rd Cluster', 'f16/f16-05.webp', title],
      ['Lord of the 4th Cluster', 'f16/f16-06.webp', title],
      ['Lord of the 5th Cluster', 'f16/f16-07.webp', title],
      ['Lord of the 6th Cluster', 'f16/f16-08.webp', title],
      ["Warden's Levy", 'f16/f16-12.webp', 'gained at the end of Act II, with the objective complete'],
      ['Feast Day', 'f16/f16-13.webp', 'into the Court at the end of Act II, with the objective complete'],
      ['Feast Day', 'f16/f16-14.webp', 'into the Court at the end of Act II, with the objective complete'],
      ['Skirmishers', 'f16/f16-15.webp', 'into the Court at the end of Act II, with the objective failed'],
      ['Sworn Guardians', 'f16/f16-16.webp', 'into the Court at the end of Act II, with the objective failed'],
    ])
    // And for Act III, its law and its edict before what they still have from Act II.
    expect(readInFull('warden', 3)).toBe(true)
    expect(
      fateFaces('warden', undefined, 3).slice(0, 5).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f16/f16-17b.webp', undefined],
      ['Setup', 'f16/f16-17a.webp', undefined],
      ['Fate card', 'fate/fate16.webp', undefined],
      ['Feudal Courts', 'f16/f16-18.webp', 'a law in force for every player'],
      ['Lords Gain Power', 'f16/f16-19.webp', 'an edict in the rules booklet'],
    ])
    // The Pacifist's lore and its ability.
    expect(
      fateFaces('pacifist', undefined, 2).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f14/f14-01b.webp', undefined],
      ['Setup', 'f14/f14-01a.webp', undefined],
      ['Resolution', 'f14/f14-04.webp', undefined],
      ['Fate card', 'fate/fate14.webp', undefined],
      ['Well of Empathy', 'f14/f14-03.webp', undefined],
      ['Witnesses', 'f14/f14-02.webp', "the Pacifist's own ability"],
      ...[['Psionic Liaisons', '05'], ['Itinerant Empaths', '06'], ['Itinerant Empaths', '07']].map(([name, n]) => [
        name,
        `f14/f14-${n}.webp`,
        'into the Court at the end of Act II, with the objective failed',
      ]),
    ])
    // And for Act III, its law, its edict and its Summit card before what they still have.
    expect(readInFull('pacifist', 3)).toBe(true)
    expect(
      fateFaces('pacifist', undefined, 3).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f14/f14-08b.webp', undefined],
      ['Setup', 'f14/f14-08a.webp', undefined],
      ['Fate card', 'fate/fate14.webp', undefined],
      ['Empathy for All', 'f14/f14-09.webp', 'a law in force for every player'],
      ['Rebuke of the Empaths', 'f14/f14-12.webp', 'an edict in the rules booklet'],
      ['Reconcile with the Outraged', 'f14/f14-11.webp', 'a rule of the Summit, for every player'],
      ['Well of Empathy', 'f14/f14-03.webp', undefined],
      ['Witnesses', 'f14/f14-02.webp', "the Pacifist's own ability"],
    ])
    // The Peacekeeper's for Act III: its law, its two edicts and its Summit card, before what it
    // had.
    expect(readInFull('peacekeeper', 3)).toBe(true)
    expect(
      fateFaces('peacekeeper', undefined, 3).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f15/f15-07b.webp', undefined],
      ['Setup', 'f15/f15-07a.webp', undefined],
      ['Fate card', 'fate/fate15.webp', undefined],
      ['Ceasefires', 'f15/f15-08.webp', 'a law in force for every player'],
      ['Empire Balks at Peace', 'f15/f15-09.webp', 'an edict in the rules booklet'],
      ['Peace Dividends', 'f15/f15-10.webp', 'an edict in the rules booklet'],
      ['Peace Accords', 'f15/f15-11.webp', 'a rule of the Summit, for every player'],
      ['Oath of Peace', 'f15/f15-02.webp', undefined],
      ['Arsenal Keepers', 'f15/f15-03.webp', undefined],
    ])
    // The Steward's for Act III: Imperial Sponsor, and Govern with Authority under each Policy.
    expect(readInFull('steward', 3)).toBe(true)
    expect(fateFaces('steward', undefined, 3).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])).toEqual([
      ['Objective', 'f01/f01-22b.webp', undefined],
      ['Setup', 'f01/f01-22a.webp', undefined],
      ['Fate card', 'fate/fate01.webp', undefined],
      ['Imperial Sponsor', 'f01/f01-23.webp', 'an edict in the rules booklet'],
      ['Govern with Authority: A Policy of Peace', 'f01/f01-26.webp', 'an edict in the rules booklet'],
      ['Govern with Authority: A Policy of Escalation', 'f01/f01-25.webp', 'an edict in the rules booklet'],
      ['Govern with Authority: A Policy of War', 'f01/f01-24.webp', 'an edict in the rules booklet'],
      ['Imperial Quorum', 'f01/f01-13.webp', 'an edict in the rules booklet'],
      ['Imperial Authority', 'f01/f01-02.webp', undefined],
      ['Dealmakers', 'f01/f01-03.webp', undefined],
      ['Imperial Protectors', 'f01/f01-08.webp', 'a law in force for every player from the end of Act I, with the objective complete'],
    ])
    // The Hegemon's lore, its ability, the law it brings into force and what its Resolution card names.
    expect(
      fateFaces('hegemon', undefined, 2).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f10/f10-01b.webp', undefined],
      ['Setup', 'f10/f10-01a.webp', undefined],
      ['Resolution', 'f10/f10-05.webp', undefined],
      ['Fate card', 'fate/fate10.webp', undefined],
      ['Song of the Banner', 'f10/f10-04.webp', undefined],
      ['Planting Banners', 'f10/f10-02.webp', "the Hegemon's own ability"],
      ['Banners of Hegemony', 'f10/f10-03.webp', 'a law in force for every player'],
      ['Mind Managers', 'f10/f10-06.webp', 'gained at the end of Act II, with the objective complete'],
      ['Prison Wardens', 'f10/f10-07.webp', 'into the Court at the end of Act II'],
      ['Prison Wardens', 'f10/f10-08.webp', 'into the Court at the end of Act II'],
      ['Against Hegemony', 'f10/f10-09.webp', 'into the Court at the end of Act II, with the objective failed'],
      ['Against Hegemony', 'f10/f10-10.webp', 'into the Court at the end of Act II, with the objective failed'],
    ])
    // The Pathfinder's two ability cards, one of them held by the player to its right.
    expect(
      fateFaces('pathfinder', undefined, 2).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f09/f09-01b.webp', undefined],
      ['Setup', 'f09/f09-01a.webp', undefined],
      ['Resolution', 'f09/f09-04.webp', undefined],
      ['Fate card', 'fate/fate09.webp', undefined],
      ['Uncovering Clues', 'f09/f09-02.webp', "the Pathfinder's own ability"],
      ['Clues to the Portal', 'f09/f09-03.webp', "held by the player to the Pathfinder's right"],
      ['Call to Pilgrimage', 'f09/f09-05.webp', 'into the Court at the end of Act II, with the objective complete'],
      ['Portal Seekers', 'f09/f09-06.webp', 'into the Court at the end of Act II, with the objective failed'],
    ])
    // And theirs for Act III: Pilgrims, and Seek the Portal, printed three times. The two ability
    // cards of the search are scrapped by then.
    expect(readInFull('pathfinder', 3)).toBe(true)
    expect(fateFaces('pathfinder', undefined, 3).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])).toEqual([
      ['Objective', 'f09/f09-07b.webp', undefined],
      ['Setup', 'f09/f09-07a.webp', undefined],
      ['Fate card', 'fate/fate09.webp', undefined],
      ['Pilgrims', 'f09/f09-08.webp', "the Pathfinder's own ability"],
      ['Seek the Portal', 'f09/f09-09.webp', 'into the Court at the Act III setup'],
      ['Seek the Portal', 'f09/f09-10.webp', 'into the Court as the Pathfinder uses the Portal, from under Pilgrims'],
      ['Seek the Portal', 'f09/f09-11.webp', 'into the Court as the Pathfinder uses the Portal, from under Pilgrims'],
    ])
    // The Planet Breaker's Guild card, both sides of its ability card, the lore it gains in play,
    // the Refugees cards it sends into the Court, and the card its Resolution does.
    expect(
      fateFaces('planet-breaker', undefined, 2).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note]),
    ).toEqual([
      ['Objective', 'f11/f11-01b.webp', undefined],
      ['Setup', 'f11/f11-01a.webp', undefined],
      ['Resolution', 'f11/f11-10.webp', undefined],
      ['Fate card', 'fate/fate11.webp', undefined],
      ['Sycophants', 'f11/f11-02.webp', undefined],
      ['Hammer Fragments', 'f11/f11-03a.webp', "the Planet Breaker's own ability"],
      ['Breaking Worlds', 'f11/f11-03b.webp', "the Planet Breaker's own ability"],
      ['Planet Hammer', 'f11/f11-04.webp', 'gained with the sixth Hammer Fragment'],
      ['Forgeworld Refugees', 'f11/f11-05.webp', 'into the Court when a Material planet is broken'],
      ['Blazeworld Refugees', 'f11/f11-06.webp', 'into the Court when a Fuel planet is broken'],
      ['Deadworld Refugees', 'f11/f11-07.webp', 'into the Court when a Weapon planet is broken'],
      ['Lostworld Refugees', 'f11/f11-08.webp', 'into the Court when a Relic planet is broken'],
      ['Heartworld Refugees', 'f11/f11-09.webp', 'into the Court when a Psionic planet is broken'],
      ['Planet-Eater Loose', 'f11/f11-11.webp', 'into the Court at the end of Act II, with the objective failed'],
    ])
    expect(fateFaces('pirate', undefined, 2).map((f) => [f.label, f.art.replace(/^.*game-assets\//, '')])).toEqual([
      ['Objective', 'f12/f12-01b.webp'],
      ['Setup', 'f12/f12-01a.webp'],
      ['Resolution', 'f12/f12-04.webp'],
      ['Fate card', 'fate/fate12.webp'],
      ['Pirate Hoard', 'f12/f12-02.webp'],
      ['Pirate Fleet', 'f12/f12-03.webp'],
      // And what its Resolution card does.
      ['Pirate Smugglers', 'f12/f12-05.webp'],
      ['Call to Action', 'f12/f12-06.webp'],
      ['Silver Tongues', 'f12/f12-07.webp'],
    ])
    expect(readInFull('founder')).toBe(true)
    expect(readInFull('founder', 2)).toBe(true)
    for (const act of [1, 2] as const) {
      expect(fateFaces('blight-speaker', undefined, act).map((f) => [f.label, f.art.replace(/^.*game-assets\//, '')])).toEqual([
        ['Objective', 'f13/f13-01b.webp'],
        ['Setup', 'f13/f13-01a.webp'],
        ['Resolution', 'f13/f13-03.webp'],
        ['Fate card', 'fate/fate13.webp'],
        ['Spore Ships', 'f13/f13-02.webp'],
        // And what its Resolution card does.
        ['Blight Fury', 'f13/f13-04.webp'],
        ['Blight Hunters', 'f13/f13-05.webp'],
        ['Blight Reapers', 'f13/f13-06.webp'],
        ...['07', '08', '09'].map((n) => ['Blight Purge', `f13/f13-${n}.webp`]),
        ['Blight Panic', 'f13/f13-10.webp'],
        ['Blight Looms', 'f13/f13-11.webp'],
      ])
    }
    const html = renderToStaticMarkup(
      createElement(FateReaderBody, { fate: 'blight-speaker', act: 2, face: SPORE_SHIPS, onFace: noop, onClose: noop }),
    )
    expect(html).toContain('f13/f13-02.webp')
    expect(html).toContain('Blight Speaker: Spore Ships')
    expect(html).toContain('Fate for Act II')
    expect(html).toContain('Contact an Ancient Intelligence')
    expect(html).not.toContain('is not built yet')
  })

  it('for Act II, turns an Act I fate to its own Act II objective card', () => {
    const faces = (fate: 'founder') =>
      fateFaces(fate, undefined, 2).map((f) => f.art.replace(/^.*game-assets\//, ''))
    expect(faces('founder').slice(0, 4)).toEqual(['f02/f02-12b.webp', 'f02/f02-12a.webp', 'f02/f02-23.webp', 'fate/fate02.webp'])
    // An Act II fate reads the same for either act: its first card is its Act II card.
    expect(fateArt('pirate', 2)).toEqual(fateArt('pirate'))
    const html = renderToStaticMarkup(
      createElement(FateReaderBody, { fate: 'founder', act: 2, face: 'setup', onFace: noop, onClose: noop }),
    )
    expect(html).toContain('f02/f02-12a.webp')
    expect(html).toContain('Fate for Act II')
    // Act I's is on its step of the path, and nowhere else.
    expect(html.split(FATE.founder.objective!)).toHaveLength(2)
    expect(html).toContain(`<span class="fate-objective-name">${fateInfo('founder', 2).objective}</span>`)
  })

  it('for Act III, reads the Pirate, the last fate to be built, and every other in full', () => {
    expect(fateFaces('pirate', undefined, 3).map((f) => [f.label, f.art.replace(/^.*game-assets\//, ''), f.note])).toEqual([
      ['Objective', 'f12/f12-08b.webp', undefined],
      ['Setup', 'f12/f12-08a.webp', undefined],
      ['Fate card', 'fate/fate12.webp', undefined],
      ['Rumors of the Haven', 'f12/f12-11.webp', 'a law in force for every player'],
      ['Sharing Rumors', 'f12/f12-12.webp', 'a rule of the Summit, for every player'],
      ['Rumors Spread', 'f12/f12-09.webp', 'into the Court at the Act III setup'],
      ['Rumors Spread', 'f12/f12-10.webp', 'into the Court at the Act III setup'],
      ['Pirate Hoard', 'f12/f12-02.webp', undefined],
      ['Pirate Fleet', 'f12/f12-03.webp', undefined],
      ['Pirate Smugglers', 'f12/f12-05.webp', 'gained at the end of Act II if the objective is complete, and into the Court deck if not'],
    ])
    for (const fate of Object.keys(FATE) as FateId[]) expect(readInFull(fate, 3), fate).toBe(true)
    const html = renderToStaticMarkup(
      createElement(FateReaderBody, { fate: 'pirate', act: 3, face: 'setup', onFace: noop, onClose: noop }),
    )
    expect(html).toContain('Fate for Act III')
    expect(html).not.toContain('is not built yet')
  })

  it('opens on a board in Act III, for a fate drawn for it and for one kept', () => {
    const base = campaign(FOUR)
    const state = withCampaignState({ ...base, act: 3 }, { fates: { red: 'founder', yellow: 'conspirator' }, objectives: {} })
    for (const [faction, art] of [['red', 'f02/f02-25a.webp'], ['yellow', 'f23/f23-01a.webp']] as const) {
      const sheet = fateSheet(state, faction)!
      expect(sheet.act).toBe(3)
      const html = renderToStaticMarkup(
        createElement(FateReaderBody, { fate: sheet.fate, sheet, face: 'setup', onFace: noop, onClose: noop }),
      )
      expect(html, faction).toContain(art)
    }
  })

  it("draws a player's Fate card and next objective card at the act's end", () => {
    const art = (fate: FateId, act: 2 | 3) =>
      [...renderToStaticMarkup(createElement(NextActCards, { fate, act })).matchAll(/src="[^"]*game-assets\/([^"]+)"/g)].map((m) => m[1])
    expect(art('magnate', 2)).toEqual(['fate/fate03.webp', 'f03/f03-12a.webp', 'f03/f03-12b.webp'])
    expect(art('warden', 2)).toEqual(['fate/fate16.webp', 'f16/f16-01a.webp', 'f16/f16-01b.webp'])
    expect(art('warden', 3)).toEqual(['fate/fate16.webp', 'f16/f16-17a.webp', 'f16/f16-17b.webp'])
    expect(art('overlord', 3)).toEqual(['fate/fate17.webp', 'f17/f17-01a.webp', 'f17/f17-01b.webp'])
    const html = renderToStaticMarkup(createElement(NextActCards, { fate: 'magnate', act: 2 }))
    expect(html).toContain('Act II setup')
    expect(html).toContain('Act II objective')
  })

  it("lists a player's Resolution steps at the act's end, and says why they changed nothing", () => {
    const state = withCampaignState(startedWith(['red', 'yellow', 'blue'], { red: 'magnate' }), {
      resolutions: {
        red: [
          {
            act: 1,
            fate: 'magnate',
            completed: false,
            short: 2,
            powerLost: 2,
            steps: ['scrap Elder Broker, Relic Fence and Prison Wardens'],
            applied: false,
          },
        ],
      },
    })
    const html = renderToStaticMarkup(createElement(FateOutcome, { state, faction: 'red', open: true }))
    expect(html).toContain('Scrap Elder Broker, Relic Fence and Prison Wardens')
    // The Magnate's cards are built (rules version 9), and this game records no version.
    expect(html).toContain('Not applied, as this game began before its cards were built')
    const applied = withCampaignState(state, {
      resolutions: { red: [{ ...campaignState(state).resolutions['red']![0]!, applied: true }] },
    })
    expect(renderToStaticMarkup(createElement(FateOutcome, { state: applied, faction: 'red' }))).not.toContain('applied')
  })

  it('before any game, shows the cards, and where the marker starts for each number of players', () => {
    const html = renderToStaticMarkup(
      createElement(FateReaderBody, { fate: 'steward', face: 'fate', onFace: noop, onClose: noop }),
    )
    expect(html).toContain('fate/fate01.webp')
    expect(html).toContain('Imperial Authority')
    expect(html).toContain('Dealmakers')
    const { 2: two, 3: three, 4: four } = STEWARD_OBJECTIVE
    expect(html).toContain(`${two} / ${three} / ${four} to go, for 2 / 3 / 4 players`)
    expect(html).not.toContain(', from ')
    expect(html).not.toContain('held by')
    for (const word of ['now', 'if kept', 'completed']) expect(html).not.toContain(`<em>${word}`)
  })
})

describe('the Empire sheet', () => {
  const sheetOf = (state: GameState): string =>
    renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop }))

  /** One player's row of the Standing section. */
  const rowOf = (html: string, faction: FactionId): string => {
    const row = html.split('class="es-player"').slice(1).find((r) => r.includes(`>${faction}</span>`))
    if (row === undefined) throw new Error(`no row for ${faction}`)
    return row.split('</div>')[0]!
  }

  it('gives every player a standing, with the First Regent and an outlaw told apart', () => {
    const started = campaign(FOUR, 'blue')
    // White expelled: no longer among the regents.
    const state = withCampaignState(started, {
      regents: campaignState(started).regents.filter((f) => f !== 'white'),
    })
    const html = sheetOf(state)
    expect(rowOf(html, 'blue')).toContain(`${STANDING_MARK['First Regent']}</i>First Regent`)
    expect(rowOf(html, 'red')).toContain(`${STANDING_MARK.Regent}</i>Regent`)
    expect(rowOf(html, 'yellow')).toContain(`${STANDING_MARK.Regent}</i>Regent`)
    expect(rowOf(html, 'white')).toContain(`${STANDING_MARK.Outlaw}</i>Outlaw`)
    // The fate rides the row of whoever plays it, and nobody else's.
    expect(rowOf(html, 'blue')).toContain('Steward')
    expect(rowOf(html, 'blue')).toContain('14 to go')
    expect(rowOf(html, 'red')).toContain('Founder')
    expect(rowOf(html, 'red')).not.toContain('Steward')
  })

  it('shows the Imperial Quorum while it is in force, with how the Regents stand', () => {
    const started = campaign(FOUR)
    expect(sheetOf(started)).not.toContain('Imperial Quorum')
    const state = withCampaignState(started, { edicts: [IMPERIAL_QUORUM], regents: ['red', 'yellow'] })
    const html = sheetOf(state)
    expect(html).toContain('alt="Imperial Quorum"')
    expect(html).toContain('the First Regent collects its Demand')
    const tally = html.split('class="es-tally"')[1]!.split('</ul>')[0]!
    for (const [f, n] of quorumCount(state, 'Starport').regents.map((r) => [r.faction, r.built])) expect(tally).toContain(`>${f} ${n}</b>`)
    expect(tally).not.toContain('blue')
  })

  it("shows every fate's edict while it is in force, in the order they resolve, each with what it does", () => {
    // Govern with Authority's three are the Policy, and are drawn as it.
    const isPolicy = (id: string): boolean => Object.values(AUTHORITY).includes(id)
    const all = Object.values(FATE)
      .flatMap((f) => [...(f.edicts ?? []), ...(f.kept?.edicts ?? []), ...(f.last?.edicts ?? [])])
      .filter((e) => !isPolicy(e.id))
    const started = campaign(FOUR)
    // Use Imperial Foundries goes by the Admiral's setup, and Advocate's Demand needs an Advocate.
    const state = withCampaignState(started, {
      fates: { ...campaignState(started).fates, red: 'admiral', yellow: 'advocate' },
      edicts: all.map((e) => e.id).reverse(),
    })
    expect([...fateEdictsInForce(state)].sort()).toEqual([...new Set(all.map((e) => e.id))].sort())
    expect(Object.keys(EDICT_NOTE).sort()).toEqual([...fateEdictsInForce(state)].sort())
    const html = sheetOf(state).replaceAll('&#x27;', "'")
    const cards = html.matchAll(/class="es-card on"[^>]*><img src="[^"]*game-assets\/f\d\d\/([\w-]+)\.webp" alt="([^"]*)"/g)
    const drawn = [...cards].filter((m) => !isPolicy(m[1]!))
    expect(drawn.map((m) => m[1])).toEqual(fateEdictsInForce(state))
    expect(drawn.map((m) => m[2])).toEqual([
      'Imperial Quorum',
      'Imperial Sponsor',
      'Golems Sate Their Appetite',
      'Judge Sets Agenda',
      'Gain Monopolies',
      'Call for Armistice',
      'Mass Call for Armistice',
      'Empire Balks at Peace',
      'Peace Dividends',
      "Advocate's Demand",
      'Use Imperial Foundries',
      'Rebuke of the Empaths',
      'Reach Rejects Overlord',
      'Rebuke of the Keepers',
      'Guilds Decry Terror',
      'Lords Gain Power',
      'Captive Release',
      'Set Doctrine',
      'Set Lay Doctrine',
    ])
  })

  it("shows none of them in a game without their fates, and no Advocate's Demand with the Advocate gone", () => {
    const plain = withCampaignState(campaign(FOUR), { fates: { red: 'founder' }, edicts: [] })
    expect(fateEdictsInForce(plain)).toEqual([])
    expect(sheetOf(plain)).not.toContain('Use Imperial Foundries')
    expect(fateEdictsInForce(withCampaignState(plain, { edicts: [ADVOCATES_DEMAND] }))).toEqual([])
  })

  it('says a law a fate brought in binds whom its card says, and not every player', () => {
    const started = campaign(FOUR)
    expect(sheetOf(started)).toContain('Every regent plays under all three.')
    const html = sheetOf(withCampaignState(started, { laws: [MARTIAL_LAW] }))
    expect(html).toContain('Every regent plays under the first three. A fate brought in the rest, and each card says whom it binds.')
  })

  it('shows the Policy in force among the three, and the Trust', () => {
    const started = campaign(FOUR)
    const html = sheetOf(withCampaignState(started, { policy: 'war' }))
    expect(html).toContain('Imperial Policy <em>A Policy of War</em>')
    const cards = html.split('<button').slice(1)
    const card = (name: string): string => cards.find((c) => c.includes(`alt="${name}"`))!
    expect(card('A Policy of War')).toContain('in force')
    expect(card('A Policy of War')).toContain('class="es-card on"')
    expect(card('A Policy of Peace')).toContain('class="es-card off"')
    expect(card('A Policy of Peace')).not.toContain('in force')
    expect(card('A Policy of War')).toContain('empire/aid03.webp')
    expect(card('A Policy of Peace')).toContain('empire/aid04.webp')
    expect(card('A Policy of Escalation')).toContain('empire/aid05.webp')
    expect(html).toContain('Imperial Trust <em>empty</em>')
  })

  it('has the three laws and both sides of the title card to read', () => {
    const html = sheetOf(campaign(FOUR))
    for (const [name, art] of [
      ['Imperial Control &amp; Command', 'aid14'],
      ['Imperial Movement', 'aid15'],
      ['Imperial Truce', 'aid16'],
      ['Imperial Regent', 'aid06a'],
      ['Outlaw', 'aid06b'],
    ]) {
      expect(html, name).toContain(`empire/${art}.webp" alt="${name}"`)
    }
  })

  it('shows Guild Envoys Depart at two players only', () => {
    expect(sheetOf(campaign(FOUR.slice(0, 2)))).toContain('Guild Envoys Depart')
    expect(sheetOf(campaign(FOUR.slice(0, 3)))).not.toContain('Guild Envoys Depart')
  })

  it('says which face the Council shows', () => {
    const started = campaign(FOUR)
    expect(sheetOf(withCampaignState(started, { council: 'in session' }))).toContain('Imperial Council <em>In Session</em>')
    expect(sheetOf(withCampaignState(started, { council: 'decided' }))).toContain('Imperial Council <em>Decided</em>')
  })

  it('reports the last roll of the event dice', () => {
    const started = campaign(FOUR)
    expect(sheetOf(withCampaignState(started, { lastEvent: undefined }))).toContain('have not been rolled yet')
    const rolled = withCampaignState(started, {
      lastEvent: { chapter: 2, round: 3, roller: 'yellow', outcome: 'edicts', cluster: 4, symbol: 'Hex' },
    })
    expect(sheetOf(rolled)).toContain('Chapter 2, round 3: yellow rolled Edicts, with cluster 4 and the Hex on the dice.')
  })
})

describe('objectives in the chapter report', () => {
  it('carry each player\'s marker across the scoring', () => {
    const started = campaign(FOUR, 'blue')
    const prev: GameState = { ...started, chapter: 1 }
    const objectives = { ...campaignState(started).objectives, blue: 5 }
    const next: GameState = { ...withCampaignState(started, { objectives }), chapter: 2 }
    expect(buildChapterReport(prev, next).objectives).toEqual([
      { faction: 'red', fate: 'Founder', before: FOUNDER_OBJECTIVE[4], after: FOUNDER_OBJECTIVE[4] },
      { faction: 'yellow', fate: 'Magnate', before: 10, after: 10 },
      { faction: 'blue', fate: 'Steward', before: 14, after: 5 },
      { faction: 'white', fate: 'Advocate', before: 18, after: 18 },
    ])
  })

  it('are empty in a base game', () => {
    const baseGame = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state
    expect(buildChapterReport({ ...baseGame, chapter: 1 }, { ...baseGame, chapter: 2 }).objectives).toEqual([])
  })
})

describe('a player\'s face on the chapter screen and at the act\'s end', () => {
  it('is the Fate card in a campaign, and nothing before setup gives a player one', () => {
    const state = campaign(FOUR, 'red', 5, 'blue')
    expect(faceOf(state, 'red')).toEqual({ art: fateArt('steward').card, name: 'Steward' })
    expect(faceOf(state, 'blue')).toEqual({ art: fateArt('founder').card, name: 'Founder' })
    expect(fateArt('steward').card).not.toBe(fateArt('founder').card)
    const drawing = startGame(campaignOptions({ factions: FOUR, seed: 5, drawFates: true }), registry).state
    expect(faceOf(drawing, 'yellow')).toBeUndefined()
  })

  it('is the drafted leader where there is one, and nothing in a base game', () => {
    const baseGame = startGame({ board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 1 }, registry).state
    expect(faceOf(baseGame, 'red')).toBeUndefined()
    const drafted: GameState = { ...baseGame, leaders: { red: 'leader01' } }
    expect(faceOf(drafted, 'red')).toEqual({ art: expect.stringContaining('leader/leader01.webp'), name: 'Elder' })
    expect(faceOf(drafted, 'yellow')).toBeUndefined()
  })

  it('is drawn as the card\'s illustration under its name, in the frame a leader\'s is', () => {
    const face = faceOf(campaign(FOUR, undefined, 5, 'blue'), 'blue')!
    const html = renderToStaticMarkup(createElement(FaceArt, { face, className: 'il-leader-thumb' }))
    expect(html).toContain('class="leader-art il-leader-thumb"')
    expect(html).toContain(`src="${face.art}"`)
    expect(html).toContain('alt="Founder"')
    expect(html).toContain('title="Founder"')
  })
})

describe('the fate band on a player board', () => {
  it('every fate says what moves its marker, and when', () => {
    for (const fate of FATES) {
      expect(FATE[fate].advances.length).toBeGreaterThan(0)
      expect(FATE[fate].when).not.toBe('')
    }
  })

  it('draws each player\'s fate, objective and marker, with what moves it on hover, on full and compact boards', () => {
    const state = startedWith(FOUR, { red: 'steward', blue: 'advocate' })
    // Red acts, so red's board is the full one and the others compact ones.
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    const bands = html.match(/class="pb-fband[ "]/g) ?? []
    expect(bands.length).toBe(4)
    expect(html).toContain('class="pb-fband mini"')
    for (const [fate, start] of [
      ['steward', STEWARD_OBJECTIVE[4]!],
      ['founder', FOUNDER_OBJECTIVE[4]!],
      ['advocate', ADVOCATE_OBJECTIVE[4]!],
      ['magnate', MAGNATE_OBJECTIVE[4]!],
    ] as const) {
      const info = FATE[fate]
      expect(html).toContain(`>${info.name}<`)
      expect(html).toContain(`>${info.objective}<`)
      expect(html).toContain(`>0/${start}<`)
      // What moves the marker is in the band's hover text, a line each.
      for (const a of info.advances) expect(html).toContain(`\n• ${a.replace(/'/g, '&#x27;')}\n`)
      expect(html).toContain(`\n${info.when.replace(/'/g, '&#x27;')}\n`)
    }
  })

  it('a completed objective reads complete', () => {
    const state = startedWith(FOUR, { red: 'advocate' })
    const done = advance(state, 'red', ADVOCATE_OBJECTIVE[4]!, 'a test')
    const html = renderToStaticMarkup(createElement(PlayerBoards, { state: done, current: 'red' }))
    expect(html).toContain('class="pb-fband done"')
    expect(html).toContain(`>${ADVOCATE_OBJECTIVE[4]!}/${ADVOCATE_OBJECTIVE[4]!}<`)
  })
})

describe('objective moves, read off the log', () => {
  it('reads the line the campaign writes as a marker moves, and nothing else', () => {
    const state = startedWith(FOUR, { red: 'advocate', blue: 'steward' })
    const from = state.log.length
    let next = advance(state, 'red', 2, 'Recover')
    next = advance(next, 'blue', 3, 'winning Tycoon')
    next = advance(next, 'red', 99, 'a Guild card that discarded itself')
    expect(objectiveMoves(next.log.slice(from))).toEqual([
      { faction: 'red', by: 2, why: 'Recover', left: 16 },
      { faction: 'blue', by: 3, why: 'winning Tycoon', left: STEWARD_OBJECTIVE[4]! - 3 },
      { faction: 'red', by: 16, why: 'a Guild card that discarded itself', left: 0 },
    ])
    expect(objectiveMoves(state.log)).toEqual([])
  })
})

describe('the Naturalist in Act III', () => {
  it('reads its marker, its two cards and its law, and what the chapter would be worth now', () => {
    const base = campaign(FOUR, 'blue')
    const blight = contentsOf(base.figures, Location.reserve('blights'))[0]!
    // The First Regent, who controls what the Empire does.
    const who = campaignState(base).firstRegent!
    const beside = base.board.systems.map((s) => move(base.figures, blight, Location.system(s)))
    const figures = beside.find((x) => gardens({ ...base, figures: x }, who).length > gardens(base, who).length)!
    const state = withCampaignState(
      {
        ...base,
        act: 3,
        declared: [],
        figures,
        lores: { ...base.lores, [who]: [BLIGHT_SOCIETY] },
        courtCards: place(base.courtCards, [SPORE_GUIDES], CourtPile.secured(who)),
      },
      { fates: { ...campaignState(base).fates, [who]: 'naturalist' }, objectives: { [who]: 14 }, laws: [BLIGHTKIN_AMBITION] },
    )
    const sheet = fateSheet(state, who)!
    expect(sheet).toMatchObject({ act: 3, left: 14, start: 14 })
    expect(sheet.cards.map((c) => [c.name, c.kind, c.holder])).toEqual([
      ['Blight Society', 'lore', who],
      ['Spore Guides', 'guild', who],
    ])
    expect(readInFull('naturalist', 3)).toBe(true)
    expect(fateFaces('naturalist', sheet).map((f) => f.label)).toEqual(
      expect.arrayContaining(['Blight Society', 'Spore Guides', 'Blightkin Ambition']),
    )
    const n = gardens(state, who).length
    expect(sheet.now).toBe(`As things stand, ${n} at the chapter's end: controlling ${n} system${n === 1 ? '' : 's'} with fresh Blight, with Blightkin not declared`)
    // With every Blight damaged, Blightkin is won by nobody.
    const damaged = [...base.figures.at.keys()].filter((id) => parseFigureId(id).piece === 'Blight')
    const bare = { ...state, damaged, declared: [{ ambition: 'Blightkin' as const, marker: { high: 5, low: 3 }, round: 1 }] }
    expect(fateSheet(bare, who)!.now).toBe("As things stand, nothing at the chapter's end")
  })
})

describe('the Survivalist in Act III', () => {
  it('reads its marker, its cards, its law and its edict, and what the chapter would be worth now', () => {
    const base = campaign(FOUR, 'blue')
    const bunker = figureId('red', 'Bunker', 1)
    const agent = contentsOf(base.figures, Location.reserve('yellow')).find((id) => parseFigureId(id).piece === 'Agent')!
    const planet = base.board.systems.find((s) => !s.endsWith('Gate'))!
    const state = withCampaignState(
      {
        ...base,
        act: 3,
        declared: [{ ambition: 'Tyrant', marker: { high: 5, low: 3 }, round: 1 }],
        figures: move(place(base.figures, [bunker], Location.system(planet)), agent, Location.captives('red')),
        lores: { ...base.lores, red: [VOW_OF_SURVIVAL] },
      },
      {
        fates: { ...campaignState(base).fates, red: 'survivalist' },
        objectives: { red: 14 },
        laws: [BUNKERS_LAW],
        edicts: [CAPTIVE_RELEASE],
      },
    )
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({ act: 3, left: 14, start: 14 })
    expect(sheet.cards.map((c) => [c.name, c.kind, c.holder])).toEqual([['Vow of Survival', 'lore', 'red']])
    expect(readInFull('survivalist', 3)).toBe(true)
    expect(fateFaces('survivalist', sheet).map((f) => f.label)).toEqual(
      expect.arrayContaining(['Vow of Survival', 'Building Bunkers', 'Bunkers', 'Captive Release']),
    )
    expect(sheet.now).toBe("As things stand, 1 at the chapter's end: winning 1 ambition with 1 Captive and 1 Bunker on the map")
    expect(fateSheet({ ...state, declared: [] }, 'red')!.now).toBe("As things stand, nothing at the chapter's end")
  })
})

describe('the Judge in Act III', () => {
  it('reads its marker, its cards and its edict, and what the chapter would be worth now', () => {
    const base = campaign(FOUR, 'blue')
    const captive = (from: FactionId): string =>
      contentsOf(base.figures, Location.reserve(from)).find((id) => parseFigureId(id).piece === 'Agent')!
    const state = withCampaignState(
      {
        ...base,
        act: 3,
        declared: [{ ambition: 'Tyrant', marker: { high: 5, low: 3 }, round: 1 }],
        figures: move(move(base.figures, captive('white'), Location.captives('red')), captive('blue'), Location.captives('yellow')),
        courtCards: place(base.courtCards, [THE_ARBITER], CourtPile.secured('red')),
        lores: { ...base.lores, red: [VOW_OF_FAIRNESS] },
      },
      {
        fates: { ...campaignState(base).fates, red: 'judge' },
        objectives: { red: 6 },
        edicts: [JUDGE_SETS_AGENDA],
        chosen: 'yellow',
      },
    )
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({ act: 3, left: 6, start: 6 })
    expect(sheet.cards.map((c) => [c.name, c.holder])).toEqual(
      expect.arrayContaining([['Vow of Fairness', 'red'], ['The Arbiter', 'red']]),
    )
    expect(readInFull('judge', 3)).toBe(true)
    expect(fateFaces('judge', sheet).map((f) => f.label)).toEqual(
      expect.arrayContaining(['Vow of Fairness', 'The Arbiter', "Judge's Chosen", 'Judge Sets Agenda']),
    )
    expect(sheet.now).toBe("As things stand, 1 at the chapter's end: players tied for first in Tyrant")
    expect(fateSheet({ ...state, declared: [] }, 'red')!.now).toBe("As things stand, nothing at the chapter's end")
  })
})

describe('the Guardian in Act III', () => {
  /** Red the Guardian with a marker at 16 and `vault` Fuel in their Captives, nothing declared. */
  const guardian = (vault: number): GameState => {
    const base = campaign(FOUR, 'blue')
    const fuel = supplyOf(base.resources, 'Fuel').slice(0, vault)
    return withCampaignState(
      {
        ...base,
        act: 3,
        declared: [],
        resources: moveAll(register(base.resources, Location.captives('red')), fuel, Location.captives('red')),
        lores: { ...base.lores, red: [GREEN_VAULT, IRE_OF_THE_TYCOONS] },
      },
      { fates: { ...campaignState(base).fates, red: 'guardian' }, objectives: { red: 16 }, laws: [EDENGUARD_AMBITION] },
    )
  }

  it('reads its marker from 16, its two lores and its law, and what the chapter would be worth now', () => {
    const state = guardian(2)
    const sheet = fateSheet(state, 'red')!
    expect(sheet).toMatchObject({ act: 3, left: 16, start: 16 })
    expect(sheet.cards.map((c) => [c.name, c.kind, c.holder])).toEqual([
      ['Green Vault', 'lore', 'red'],
      ['Ire of the Tycoons', 'lore', 'red'],
    ])
    expect(readInFull('guardian', 3)).toBe(true)
    expect(fateFaces('guardian', sheet).map((f) => f.label)).toEqual(
      expect.arrayContaining(['Green Vault', 'Ire of the Tycoons', 'Edenguard Ambition']),
    )
    const planets = greenPlanets(state, 'red').length
    const now = (s: GameState): string => fateSheet(s, 'red')!.now!
    expect(now(state)).toContain(`As things stand, ${2 + planets} at the chapter's end: 2 Fuel in their Captives with Tyrant not declared`)
    // Declared and not won, Tyrant pays nothing for the vault: a tie at none is no win.
    const declared = (['Tyrant', 'Edenguard'] as const).map((ambition) => ({ ambition, marker: { high: 5, low: 3 }, round: 1 }))
    expect(now({ ...guardian(0), declared: declared.slice(0, 1) })).not.toContain('Captives')
  })
})
