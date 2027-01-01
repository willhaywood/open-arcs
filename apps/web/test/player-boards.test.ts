/**
 * What a player holds is on its board for the whole table to see.
 *
 * Secured Guild cards and lore are public: they are live rules, and a rival has to be able to
 * read them. They are drawn on every board, the acting player's full one and the compact ones
 * beside it alike, and nothing about the board depends on which seat is looking: `PlayerBoards`
 * takes the game state and whose turn it is, and no seat.
 *
 * Rendered to markup, with no browser: the cards' names are the thing asserted.
 */

import {
  BoardSlot,
  FOUNDER_OBJECTIVE,
  LEAGUE,
  LORD_TITLES,
  MAGNATE_OBJECTIVE,
  STEWARD_OBJECTIVE,
  WELL,
  campaignOptions,
  campaignState,
  fatesForSeats,
  flagshipSystem,
  gainFlagship,
  withCampaignState,
} from '@arcs/campaign'
import type { FateId } from '@arcs/campaign'
import {
  CourtPile,
  LIVING_STRUCTURES,
  Location,
  WELL_OF_EMPATHY,
  advance,
  applyExternal,
  contentsOf,
  courtCard,
  move,
  parseFigureId,
  planetResource,
  register,
  startGame,
  supplyOf,
  system,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, Resource } from '@arcs/engine'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { PlayerBoards } from '../src/components/PlayerBoards.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']

function afterSetup(seed: number, fates: Partial<Record<FactionId, FateId>> = {}): GameState {
  let r = startGame(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) }), registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/** Each player holding one Guild card, and one lore card from the Court deck or none. */
function everyoneHolding(): { state: GameState; guild: Record<string, string>; lore: Record<string, string> } {
  const base = afterSetup(5)
  const guilds = ['bc02', 'bc05', 'bc08', 'bc09']
  const lores = contentsOf(base.courtCards, CourtPile.deck()).filter((id) => courtCard(id).kind === 'lore')
  let courtCards = base.courtCards
  const guild: Record<string, string> = {}
  const lore: Record<string, string> = {}
  const held: Partial<Record<FactionId, string[]>> = {}
  SEATS.forEach((f, i) => {
    courtCards = move(courtCards, guilds[i]!, CourtPile.secured(f))
    guild[f] = courtCard(guilds[i]!).name
    const taken = lores[i]
    if (taken !== undefined) {
      held[f] = [taken]
      lore[f] = courtCard(taken).name
    }
  })
  return { state: { ...base, courtCards, lores: held }, guild, lore }
}

/** The markup of one faction's board: from its name plate to the next board's. */
function boardOf(markup: string, faction: FactionId): string {
  const boards = markup.split('<section').slice(1)
  const found = boards.find((b) => b.includes(`>${faction}</span>`))
  if (found === undefined) throw new Error(`no board for ${faction}`)
  return found
}

const escaped = (name: string): string => name.replace(/&/g, '&amp;').replace(/'/g, '&#x27;')

describe('the player boards', () => {
  it("say whose city covers a slot, on everyone's board", () => {
    // The full board is the acting player's, who need not be the one reading it.
    const state = afterSetup(5)
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'yellow' }))
    for (const f of SEATS) {
      const tips = [...boardOf(markup, f).matchAll(/title="(Covered by[^"]*)"/g)].map((m) => m[1]!)
      expect(tips.length, f).toBeGreaterThan(0)
      for (const tip of tips) expect(tip).toMatch(new RegExp(`^Covered by one of ${f}&#x27;s cities — \\d more must be built to (open|earn) `))
    }
    expect(markup).not.toContain('your cities')
  })

  it('show every player\'s Guild cards and lore, on the full board and on the compact ones', () => {
    const { state, guild, lore } = everyoneHolding()
    expect(Object.keys(lore)).toHaveLength(4)

    // Whoever is acting has the full board and the rest are compact. Try each seat in turn.
    for (const current of SEATS) {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current }))
      for (const f of SEATS) {
        const board = boardOf(markup, f)
        expect(board.startsWith(' class="pboard mini')).toBe(f !== current)
        expect(board, `${f}'s Guild card, ${current} acting`).toContain(escaped(guild[f]!))
        expect(board, `${f}'s lore, ${current} acting`).toContain(escaped(lore[f]!))
        // And nobody else's.
        for (const other of SEATS.filter((o) => o !== f)) {
          expect(board).not.toContain(`>${escaped(guild[other]!)}<`)
        }
      }
    }
  })

  it('the Psionic on the Well of Empathy rides on its card, for its holder alone', () => {
    const base = afterSetup(5)
    let resources = register(base.resources, WELL)
    for (const token of supplyOf(resources, 'Psionic').slice(-2)) resources = move(resources, token, WELL)
    const state: GameState = { ...base, resources, lores: { ...base.lores, red: [WELL_OF_EMPATHY] } }
    for (const current of ['red', 'blue'] as const) {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current }))
      expect(boardOf(markup, 'red')).toContain('Psionic on the Well')
      expect(boardOf(markup, 'red')).toContain('icon/keys-2-empathy.webp')
      expect(boardOf(markup, 'yellow')).not.toContain('Psionic on the Well')
    }
  })

  it("a Lord's title is on their board, with their Vassals on hover, and on nobody else's", () => {
    const base = afterSetup(5)
    // The first cluster in which red has a city, and whoever else has one there.
    const cityIn = (f: FactionId, s: string): string | undefined =>
      contentsOf(base.figures, Location.system(s)).find((id) => parseFigureId(id).color === f && parseFigureId(id).piece === 'City')
    const at = base.board.systems.find((s) => cityIn('red', s) !== undefined)!
    const { cluster } = system(at)
    const state = withCampaignState(base, { seats: { [cluster]: cityIn('red', at)! } })
    const vassals = SEATS.filter((f) => f !== 'red' && base.board.systems.some((s) => system(s).cluster === cluster && cityIn(f, s) !== undefined))
    for (const current of ['red', 'blue'] as const) {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current }))
      expect(boardOf(markup, 'red')).toContain(`<span class="pb-guild-name">${LORD_TITLES[cluster]!.name}</span>`)
      expect(boardOf(markup, 'red')).toContain(vassals.length === 0 ? 'no Vassal there' : `their Vassals there: ${vassals.join(', ')}`)
      expect(boardOf(markup, 'yellow')).not.toContain('Lord of the')
    }
  })

  it('a board with no Guild card shows no row of them', () => {
    // Every board has its fate's row, and every fate gives its player a Guild card at setup, which
    // gets a row of its own. Take those cards away and only the fate's row is left.
    const rows = (state: GameState, f: FactionId): number =>
      (boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' })), f).match(/class="pb-guilds/g) ?? [])
        .length
    const started = afterSetup(5)
    let courtCards = started.courtCards
    for (const f of SEATS) {
      expect(rows(started, f), f).toBe(2)
      for (const id of contentsOf(courtCards, CourtPile.secured(f))) courtCards = move(courtCards, id, CourtPile.discard())
    }
    for (const f of SEATS) expect(rows({ ...started, courtCards }, f), f).toBe(1)
  })

  it('every board wears its standing with the Empire, and a base game\'s boards wear none', () => {
    const started = afterSetup(5)
    const first = campaignState(started).firstRegent!
    const outlaw = SEATS.find((f) => f !== first)!
    const state = withCampaignState(started, {
      regents: campaignState(started).regents.filter((f) => f !== outlaw),
    })
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    for (const f of SEATS) {
      const board = boardOf(markup, f)
      const want = f === first ? 'first' : f === outlaw ? 'outlaw' : 'regent'
      expect(board, f).toContain(`class="pb-standing ${want}"`)
      expect(board, f).toContain(f === first ? 'First Regent.' : f === outlaw ? 'Outlaw.' : 'Regent.')
      expect(board, f).toContain('Click for the Empire.')
    }

    const baseGame = startGame({ board: 'Board4MixUp1', factions: SEATS, seed: 1 }, registry).state
    expect(renderToStaticMarkup(createElement(PlayerBoards, { state: baseGame, current: 'red' }))).not.toContain(
      'pb-standing',
    )
  })

  it('a fate player\'s board names the fate and its objective marker, whoever is acting', () => {
    const state = withCampaignState(afterSetup(5, { blue: 'steward' }), { objectives: { blue: 9 } })
    for (const current of SEATS) {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current }))
      const board = boardOf(markup, 'blue')
      expect(board).toContain('pb-fband')
      expect(board).toContain('>Steward<')
      expect(board).toContain('>Consolidate Your Imperial Power<')
      expect(board).toContain(`>${STEWARD_OBJECTIVE[SEATS.length]! - 9}/${STEWARD_OBJECTIVE[SEATS.length]!}<`)
      // The fate's own cards sit with the rest of what blue holds.
      expect(board).toContain('>Imperial Authority<')
      expect(board).toContain('>Dealmakers<')
      // Every other board names its own fate.
      for (const other of SEATS.filter((f) => f !== 'blue')) {
        expect(boardOf(markup, other), other).toContain('pb-fband')
        expect(boardOf(markup, other), other).not.toContain('>Steward<')
      }
    }
  })

  it('a fate player\'s board wears the Fate card as a drafted leader\'s wears the leader', () => {
    const state = afterSetup(5, { blue: 'steward' })
    for (const current of SEATS) {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current }))
      const board = boardOf(markup, 'blue')
      // The board carries the art for its backdrop, and the panel beside it is cropped from it.
      expect(board, `${current} acting`).toMatch(
        current === 'blue' ? /^ class="pboard has-portrait"/ : /^ class="pboard mini has-portrait"/,
      )
      expect(board.match(/--portrait-art:url\(&#x27;[^)]*fate\/fate01\.webp&#x27;\)/g) ?? []).toHaveLength(2)
      expect(board).toContain(`class="pb-portrait${current === 'blue' ? '' : ' mini'}"`)
      expect(board).toContain('Steward — blue&#x27;s fate, click to read')
      // Every other board wears its own fate's face.
      for (const other of SEATS.filter((f) => f !== 'blue')) {
        expect(boardOf(markup, other), other).toContain('pb-portrait')
        expect(boardOf(markup, other), other).not.toContain('fate/fate01.webp')
      }
    }
  })

  it('the Founder\'s board wears its own Fate card, its card and its standing', () => {
    const started = afterSetup(5, { blue: 'founder', red: 'steward' })
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state: started, current: 'yellow' }))
    const board = boardOf(markup, 'blue')
    expect(board).toContain('>Founder<')
    expect(board).toContain('>Inspire Confidence in the Cause<')
    expect(board).toContain(`>0/${FOUNDER_OBJECTIVE[SEATS.length]!}<`)
    expect(board.match(/--portrait-art:url\(&#x27;[^)]*fate\/fate02\.webp&#x27;\)/g) ?? []).toHaveLength(2)
    expect(board).toContain('Founder — blue&#x27;s fate, click to read')
    expect(board).toContain('Parade Fleets — Fuel, cannot be raided away')
    expect(board).toContain('class="pb-standing regent"')
    // The Steward beside it keeps its own face.
    expect(boardOf(markup, 'red')).toMatch(/fate\/fate01\.webp/)
    expect(boardOf(markup, 'red')).not.toMatch(/fate\/fate02\.webp/)

    // Out of the Empire, the board says so and the card stays.
    const left = withCampaignState(started, {
      regents: campaignState(started).regents.filter((f) => f !== 'blue'),
    })
    const after = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state: left, current: 'yellow' })), 'blue')
    expect(after).toContain('class="pb-standing outlaw"')
    expect(after).toContain('>Parade Fleets<')
  })

  it('the Magnate\'s board wears its Fate card, and the Merchant League with what is on it', () => {
    const started = afterSetup(5, { white: 'magnate' })
    let resources = started.resources
    for (const r of ['Relic', 'Relic', 'Fuel'] as const) resources = move(resources, supplyOf(resources, r).at(-1)!, LEAGUE)
    const state = { ...started, resources }
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'yellow' }))
    const board = boardOf(markup, 'white')
    expect(board).toContain('>Magnate<')
    expect(board).toContain('>Close Deals with Rivals<')
    expect(board).toContain(`>0/${MAGNATE_OBJECTIVE[SEATS.length]!}<`)
    expect(board).toMatch(/fate\/fate03\.webp/)
    expect(board).toContain('>Merchant League<')
    expect(board).toContain('On it, frozen and counted toward white&#x27;s ambitions: 2 Relic, 1 Fuel')
    expect(board.split('class="pb-guild-held"').length - 1).toBe(3)
    // Nobody else's board carries them.
    for (const f of ['red', 'yellow', 'blue'] as const) expect(boardOf(markup, f)).not.toContain('pb-guild-held')

    // An empty card draws no resources.
    const empty = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state: started, current: 'yellow' })), 'white')
    expect(empty).toContain('>Merchant League<')
    expect(empty).not.toContain('pb-guild-held')
  })

  it("the resources Green Vault put in a player's Captives are drawn there and counted with the pieces", () => {
    const started = afterSetup(5)
    let { resources, figures } = started
    for (const f of ['red', 'yellow'] as const) resources = register(resources, Location.captives(f))
    for (const [f, held] of [['red', ['Material', 'Fuel']], ['yellow', ['Fuel']]] as const) {
      for (const r of held) resources = move(resources, supplyOf(resources, r).at(-1)!, Location.captives(f))
    }
    const agent = contentsOf(figures, Location.reserve('blue')).find((id) => parseFigureId(id).piece === 'Agent')!
    figures = move(figures, agent, Location.captives('red'))
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state: { ...started, resources, figures }, current: 'yellow' }))
    // The full board and a compact one, and Red has an agent as well.
    for (const [f, n, held] of [['yellow', 1, '1 Fuel'], ['red', 3, '1 Material, 1 Fuel']] as const) {
      const board = boardOf(markup, f)
      expect(board).toMatch(new RegExp(`Capt(ives)?<[^>]*>(<[^>]*>)*${n}<`))
      expect(board).toContain(`Green Vault: ${held}.`)
      expect(board.match(/class="pb-tally-res"/g)?.length ?? 0).toBeGreaterThan(0)
    }
    expect(boardOf(markup, 'blue')).not.toContain('Green Vault')
  })

  it('a drafted leader is still the portrait where there is one', () => {
    const drafted: GameState = {
      ...startGame({ board: 'Board4MixUp1', factions: SEATS, seed: 1 }, registry).state,
      leaders: { red: 'leader01' },
    }
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state: drafted, current: 'yellow' }))
    const board = boardOf(markup, 'red')
    expect(board).toMatch(/^ class="pboard mini has-portrait"/)
    expect(board).toContain('leader/leader01.webp')
    expect(board).toContain('Elder — red&#x27;s leader, click to read')
    expect(boardOf(markup, 'yellow')).not.toContain('portrait')
  })

  it('a completed objective is marked done', () => {
    const state = withCampaignState(afterSetup(5, { blue: 'steward' }), { objectives: { blue: 0 } })
    const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' })), 'blue')
    expect(board).toContain('pb-fband done')
    expect(board).toContain(`>${STEWARD_OBJECTIVE[SEATS.length]!}/${STEWARD_OBJECTIVE[SEATS.length]!}<`)
  })

  it("the player to the Pathfinder's right wears Clues to the Portal, and no board names the planet", () => {
    const base = afterSetup(5)
    const state = withCampaignState(
      { ...base, act: 2 },
      {
        fates: { ...campaignState(base).fates, red: 'pathfinder' },
        portal: { pathfinder: 'red', chooser: 'white', planet: '5-Hex', clues: [], found: false },
      },
    )
    for (const current of SEATS) {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current }))
      expect(boardOf(markup, 'white')).toContain('>Clues to the Portal<')
      for (const f of SEATS.filter((f) => f !== 'white')) expect(boardOf(markup, f)).not.toContain('Clues to the Portal')
      expect(markup).not.toContain('5-Hex')
    }
    // Scrapped once the Portal is found.
    const found = withCampaignState(state, { portal: { ...campaignState(state).portal!, found: true } })
    expect(renderToStaticMarkup(createElement(PlayerBoards, { state: found, current: 'red' }))).not.toContain('Clues to the Portal')
  })

  it('a card that cannot be raided says so, not that it costs no keys', () => {
    const state = afterSetup(5, { blue: 'steward' })
    const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue' })), 'blue')
    expect(board).toContain('Dealmakers — Psionic, cannot be raided away')
    expect(board).toContain('icon/keys-x.webp')
    expect(board).not.toContain('icon/keys-0.webp')
  })

  describe('a Flagship board (docs/25)', () => {
    /** Blue with a Flagship: a starport on the Slipstream Drive, a city on the Hull, the city damaged. */
    function withFlagship(): GameState {
      const asked = gainFlagship(afterSetup(5), 'blue', { slipstream: 'Starport', hull: 'City' }, { type: 'chapter/start' })
      if (asked.continue.kind !== 'ask') throw new Error('not asked where the Flagship goes')
      const state = advance(asked.state, asked.continue.actions[0]!, registry).state
      return { ...state, damaged: [...state.damaged, contentsOf(state.figures, BoardSlot.upgrade('blue', 'hull'))[0]!] }
    }

    it('is drawn for its player, on the full board and the compact one, with each piece in its slot', () => {
      const state = withFlagship()
      for (const current of ['blue', 'red'] as const) {
        const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current })), 'blue')
        expect(board).toContain(current === 'blue' ? 'class="pb-flagship"' : 'class="pb-flagship mini"')
        expect(board).toContain(`blue&#x27;s Flagship, in ${flagshipSystem(state, 'blue')}: 2 of 12 slots built`)
        expect(board).toContain('game-assets/flagship-panel.webp')
        expect(board).toContain('game-assets/flagship-overlay.webp')
        expect(board).toContain('alt="Slipstream Drive: a fresh starport"')
        expect(board).toContain('game-assets/figure/b-starport.webp')
        expect(board).toContain('alt="Hull: a damaged city"')
        expect(board).toContain('game-assets/figure/b-city-damaged.webp')
        expect(board.match(/pb-flagship-piece/g)).toHaveLength(2)
      }
    })

    /** The ask a standard action opens for blue, on blue's turn. */
    function asking(state: GameState, action: 'Build' | 'Repair'): { state: GameState; cont: Continue } {
      const r = advance({ ...state, current: 'blue' }, { type: 'action/take', faction: 'blue', action, then: { type: 'chapter/start' } }, registry)
      if (r.continue.kind !== 'ask' || r.continue.prompt !== action) throw new Error(`blue is not asked to ${action}`)
      return { state: r.state, cont: r.continue }
    }

    /** Blue's Flagship moved to a planet of a type, where its board can be built on. */
    function flagshipAt(state: GameState, type: Resource): GameState {
      const planet = state.board.systems.find((s) => !system(s).isGate && planetResource(state, s) === type)!
      return { ...state, figures: move(state.figures, 'blue/Flagship/1', Location.system(planet)) }
    }

    it('lights the slots a Build may build in, a button for each piece, on the acting player\'s board', () => {
      // At a Material planet the Ship Crane is open. The Hull is built, and damaged, so its Armor is not.
      const { state, cont } = asking(flagshipAt(withFlagship(), 'Material'), 'Build')
      const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue', cont })), 'blue')
      expect(board.match(/class="pb-flagship-open"/g)).toHaveLength(1)
      expect(board).toContain('aria-label="Build the Ship Crane"')
      expect(board).toContain('title="Build a city as the Ship Crane"')
      expect(board).toContain('title="Build a starport as the Ship Crane"')
      expect(board.match(/class="pb-flagship-build"/g)).toHaveLength(2)
      // The built pieces are not buttons in a Build.
      expect(board).not.toContain('pb-flagship-pick')
    })

    it('makes a damaged board piece the button of a Repair', () => {
      const { state, cont } = asking(withFlagship(), 'Repair')
      const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue', cont })), 'blue')
      expect(board.match(/pb-flagship-pick/g)).toHaveLength(1)
      expect(board).toContain('title="Repair the Hull"')
      expect(board).toContain('alt="Hull: a damaged city"')
      expect(board).not.toContain('pb-flagship-open')
    })

    it('makes each piece the button of a Prune, and says what it becomes', () => {
      const lit = withFlagship()
      const r = advance({ ...lit, lores: { blue: [LIVING_STRUCTURES] } }, { type: 'action/guild-alt', faction: 'blue', alt: 'prune', then: { type: 'chapter/start' } }, registry)
      const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state: r.state, current: 'blue', cont: r.continue })), 'blue')
      expect(board.match(/pb-flagship-pick/g)).toHaveLength(2)
      expect(board).toContain('title="Prune the Slipstream Drive into a city"')
      expect(board).toContain('title="Prune the Hull into a starport"')
      // They are picks, not hits: the hits' red ring is the battle window's.
      expect(board).not.toContain('pb-flagship-pick hit')
    })

    it('makes a rival\'s damaged piece a button for the Protector Golem, on their compact board', () => {
      const state = withFlagship()
      const hull = contentsOf(state.figures, BoardSlot.upgrade('blue', 'hull'))[0]!
      const then: Action = { type: 'chapter/start' }
      const cont: Continue = { kind: 'ask', faction: 'red', prompt: 'Protector Golem', actions: [{ type: 'campaign/golem-repair', faction: 'red', figure: hull, mended: ['blue'], then }] }
      const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red', cont })), 'blue')
      expect(board).toContain('class="pb-flagship mini"')
      expect(board.match(/pb-flagship-pick/g)).toHaveLength(1)
      expect(board).toContain('title="Repair the Hull"')
    })

    it("makes a damaged piece the button of the Unstable Protector's repair, on its owner's board", () => {
      const state = withFlagship()
      const hull = contentsOf(state.figures, BoardSlot.upgrade('blue', 'hull'))[0]!
      const then: Action = { type: 'chapter/start' }
      const prompt = 'Unstable Protector: repair one piece of your Flagship'
      const repair: Action = { type: 'campaign/unstable-repair', faction: 'blue', figure: hull, rest: [], then, label: 'Repair your Hull' }
      const cont: Continue = { kind: 'ask', faction: 'blue', prompt, actions: [repair] }
      const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue', cont })), 'blue')
      expect(board.match(/pb-flagship-pick/g)).toHaveLength(1)
      expect(board).toContain('title="Repair the Hull"')
    })

    it('asks its player to Resettle or keep it, on their own board alone, with nothing else lit', () => {
      const state = withFlagship()
      const then: Action = { type: 'chapter/start' }
      const cont: Continue = {
        kind: 'ask',
        faction: 'blue',
        actions: [
          { type: 'campaign/flagship-resettle', faction: 'blue', then, label: 'Resettle your Flagship' },
          { type: 'campaign/flagship-keep', faction: 'blue', then, label: 'Keep your Flagship' },
        ],
      }
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue', cont }))
      const board = boardOf(markup, 'blue')
      expect(board).toContain('<button type="button" title="Resettle your Flagship">Resettle</button>')
      expect(board).toContain('<button type="button" title="Keep your Flagship">Keep</button>')
      expect(board).not.toContain('pb-flagship-pick')
      expect(markup.match(/pb-flagship-resettle/g)).toHaveLength(1)
      // A watcher's boards take no clicks.
      expect(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue' }))).not.toContain('pb-flagship-resettle')
    })

    it('takes no click with no ask to answer, nor for an ask that is not about it', () => {
      const { state } = asking(flagshipAt(withFlagship(), 'Material'), 'Build')
      const plain = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'blue' }))
      expect(plain).not.toContain('pb-flagship-open')
      expect(plain).not.toContain('<button type="button" class="pb-flagship')
      // Red's own Build and Repair: blue's board is a compact one, and neither is about it.
      const mine = contentsOf(state.figures, Location.reserve('red')).find((id) => parseFigureId(id).piece === 'Ship')!
      for (const offer of [
        { type: 'campaign/flagship-build', faction: 'red', slot: 'crane', row: 'upgrade', piece: 'City' },
        { type: 'action/repair', faction: 'red', figure: mine },
      ]) {
        const cont: Continue = { kind: 'ask', faction: 'red', actions: [offer] }
        const board = boardOf(renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red', cont })), 'blue')
        expect(board).not.toContain('pb-flagship-open')
        expect(board).not.toContain('pb-flagship-pick')
      }
    })

    it('is not drawn for a player without one, nor in a base game', () => {
      const markup = renderToStaticMarkup(createElement(PlayerBoards, { state: withFlagship(), current: 'blue' }))
      for (const f of ['red', 'yellow', 'white'] as const) expect(boardOf(markup, f)).not.toContain('pb-flagship')
      const base = startGame({ board: 'Board4MixUp1', factions: SEATS, seed: 1 }, registry).state
      expect(renderToStaticMarkup(createElement(PlayerBoards, { state: base, current: 'red' }))).not.toContain('pb-flagship')
    })
  })

  it('Power below 0 is printed with a minus sign, on the full board and the compact ones', () => {
    const base = afterSetup(5)
    const state: GameState = { ...base, power: { ...base.power, red: -13, blue: -2 } }
    const markup = renderToStaticMarkup(createElement(PlayerBoards, { state, current: 'red' }))
    expect(boardOf(markup, 'red')).toContain('<b>−13</b> power')
    expect(boardOf(markup, 'blue')).toContain('<b>−2</b>')
    expect(markup).not.toMatch(/<b>-\d/)
  })
})
