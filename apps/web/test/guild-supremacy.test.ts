/**
 * The Advocate kept for Act III on the screen (docs/30 PR L6): Guild Supremacy's reminder by the
 * ambition boxes and on the Empire sheet, the War Profiteer marker's words with it, Advocate's
 * Demand off the sheet once scrapped, the grand ambitions and the card in the fate reader, and the
 * two questions the carried Court cards ask.
 *
 * Each is the rules' own state, rendered to markup with no browser.
 */

import {
  ADVOCATES_DEMAND,
  FATE_ACTS,
  GUILD_SUPREMACY,
  MARTIAL_LAW,
  WAR_PROFITEERING,
  campaignOptions,
  campaignState,
  fatesForSeats,
  grandAmbitionsNow,
  withCampaignState,
} from '@arcs/campaign'
import {
  ADVOCATE_GUILD_LOYALTY,
  CourtPile,
  GUILDS_WITHDRAW,
  WEAPONS_GUILDMASTERS,
  advance,
  contentsOf,
  move,
  place,
  recordRulesVersion,
  startGame,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { AmbitionTrack, warlordTip } from '../src/components/AmbitionTrack.js'
import { AskModal } from '../src/components/AskModal.js'
import { EmpireSheetBody } from '../src/components/EmpireSheet.js'
import { fateFaces } from '../src/components/FateReader.js'
import { GuildSupremacyPanel, guildSupremacyNote } from '../src/components/GuildSupremacy.js'
import { fateSheet } from '../src/fates.js'
import { gameRegistry } from '../src/registry.js'
import { surfaceFor } from '../src/surfaces.js'

beforeEach(() => {
  vi.stubGlobal('document', { body: {} })
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const STOP: Action = { type: 'turn/lead-main', faction: 'red' }
const noop = (): void => {}

/** Act III with red the Advocate, set up or not, and nobody holding a Court card. */
function table(setUp = true): GameState {
  const { state } = startGame(recordRulesVersion(campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS) })), gameRegistry())
  let { courtCards } = state
  for (const f of SEATS) for (const id of [...contentsOf(courtCards, CourtPile.secured(f))]) courtCards = move(courtCards, id, CourtPile.discard())
  const ready = withCampaignState(
    { ...state, courtCards, act: 3, chapter: 1, current: 'red', initiativeOrder: SEATS },
    { fates: { ...campaignState(state).fates, red: 'advocate' }, objectives: {} },
  )
  return setUp ? FATE_ACTS.advocate[3]!.setUp(ready, 'red', STOP).state : ready
}
function holding(state: GameState, who: FactionId, ...cards: string[]): GameState {
  const pile = CourtPile.secured(who)
  return cards.reduce(
    (s, card) => ({ ...s, courtCards: s.courtCards.at.has(card) ? move(s.courtCards, card, pile) : place(s.courtCards, [card], pile) }),
    state,
  )
}
const withLaws = (state: GameState, ...laws: string[]): GameState =>
  withCampaignState(state, { laws: [...(campaignState(state).laws ?? []), ...laws] })
const track = (state: GameState): string => renderToStaticMarkup(createElement(AmbitionTrack, { state, onEmpire: noop }))
const sheetOf = (state: GameState): string =>
  renderToStaticMarkup(createElement(EmpireSheetBody, { state, onArt: noop, onFate: noop }))

describe("Guild Supremacy's reminder", () => {
  it('is by the ambition boxes while the law is in force, and says what a Guild card counts for', () => {
    expect(guildSupremacyNote(table(false))).toBeUndefined()
    expect(renderToStaticMarkup(createElement(GuildSupremacyPanel, { state: table(false) }))).toBe('')
    expect(track(table(false))).not.toContain('Guild Supremacy')
    expect(guildSupremacyNote(table())).toBe(
      "Every player's Guild cards count as 2 toward an ambition: Material and Fuel to Tycoon, Relic to Keeper, Psionic to Empath.",
    )
    expect(track(table())).toMatch(/class="empire-panel law" title="Guild Supremacy\. [^"]*">Guild Supremacy</)
  })

  it("is beside Martial Law's where both are in force", () => {
    expect(track(withLaws(table(), MARTIAL_LAW)).match(/empire-panel law/g)).toHaveLength(2)
  })

  it('names Weapon cards with War Profiteering, whose marker says they count as 2', () => {
    const state = holding(withLaws(table(), WAR_PROFITEERING), 'red', 'bc13')
    expect(guildSupremacyNote(state)).toContain('Psionic to Empath, Weapon to Warlord.')
    expect(warlordTip(state)).toContain('Guild cards among them, each Guild card as 2. Now: red 2 (0 Trophies, 2 Weapons)')
    expect(warlordTip(withLaws(table(false), WAR_PROFITEERING))).toContain('Guild cards among them. Now:')
  })

  it('is with the laws on the Empire sheet', () => {
    expect(sheetOf(table())).toContain(`f04/${GUILD_SUPREMACY}.webp`)
    expect(sheetOf(table(false))).not.toContain(GUILD_SUPREMACY)
  })
})

describe('the Advocate kept for Act III', () => {
  it('has the objective, the law and Guild Loyalty in the fate reader', () => {
    const sheet = fateSheet(table(), 'red')
    expect(sheet).toMatchObject({ act: 3, objective: 'Consolidate Guild Supremacy' })
    const faces = fateFaces('advocate', sheet).map((f) => [f.label, f.art.replace(/^.*game-assets\//, '')])
    expect(faces[0]).toEqual(['Objective', 'f04/f04-23b.webp'])
    expect(faces).toContainEqual(['Guild Loyalty', `f04/${ADVOCATE_GUILD_LOYALTY}.webp`])
    expect(faces).toContainEqual(['Guild Supremacy', `f04/${GUILD_SUPREMACY}.webp`])
  })

  it('has the count of the Court as it stands', () => {
    expect(grandAmbitionsNow(table(), 'red')![1]!.why).toMatch(/^\d Guild cards? of the Court's 5$/)
  })

  it("no longer shows Advocate's Demand once it is scrapped", () => {
    expect(sheetOf(withCampaignState(table(), { edicts: [ADVOCATES_DEMAND] }))).toContain('f04-13')
    expect(sheetOf(withCampaignState(table(), { edicts: [] }))).not.toContain('f04-13')
  })
})

describe('the questions of the carried cards', () => {
  const modal = (r: RuleResult): string => {
    if (r.continue.kind !== 'ask') throw new Error('nothing is asked')
    expect(surfaceFor(r.continue)).toBe('modal')
    return renderToStaticMarkup(createElement(AskModal, { state: r.state, cont: r.continue }))
  }

  it("draw the card a Guildmasters steals, and whose it is, with a way to steal nothing", () => {
    const state = holding(holding(table(), 'red', WEAPONS_GUILDMASTERS), 'blue', 'bc13')
    const html = modal(advance(state, { type: 'campaign/guildmasters', faction: 'red', card: WEAPONS_GUILDMASTERS, then: STOP }, gameRegistry()))
    expect(html).toContain('Weapons Guildmasters: you may steal a Weapon Guild card')
    expect(html).toContain('alt="Skirmishers"')
    expect(html).toMatch(/Steal from <span class="am-who"[^>]*>blue</)
    expect(html).toContain('Steal nothing')
  })

  it('draw the Guild cards to bury for Guilds Withdraw, with no way out', () => {
    const state = holding(table(), 'yellow', 'bc13', 'bc16')
    const html = modal(advance(state, { type: 'vox/trigger', faction: 'red', card: GUILDS_WITHDRAW, then: STOP }, gameRegistry()))
    expect(html).toContain('Guilds Withdraw')
    expect(html.match(/>Bury it</g)).toHaveLength(2)
    expect(html.match(/<button/g)).toHaveLength(2)
  })
})
