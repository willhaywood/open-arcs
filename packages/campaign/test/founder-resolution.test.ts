/**
 * The Founder's Act I Resolution card (f02-03), applied from rules version 10 (docs/27 section 5),
 * and Book of Liberation (f02-04), the lore it gives.
 *
 * Completed: the Founder gains Book of Liberation, the 3 Political Intrigues go to the Court deck,
 * and the 2 Construction Unions and 2 Admin Unions are set aside for the Founder's Act II
 * Resolution card. Failed: the Book and the Intrigues are scrapped and the Unions go to the Court
 * deck. Political Intrigue's Crisis and When Secured are tested with the Court (`court.test.ts`).
 */

import {
  BOOK_OF_LIBERATION,
  Continue as C,
  CourtPile,
  Location,
  advance,
  applyExternal,
  contentsOf,
  locationOf,
  move,
  outragedResources,
  parseFigureId,
  planetResource,
  provokeOutrage,
  recordRulesVersion,
  startGame,
  system,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignOptions, campaignRegistry, campaignState, fatesForSeats, withCampaignState } from '../src/index.js'
import type { FateId } from '../src/index.js'
import { COURT_SCRAP, SET_ASIDE } from '../src/effects.js'
import { ACT_ONE_CHAPTERS } from '../src/module.js'

import { chooseOn } from './read-on.js'

const STOP: Action = { type: 'test/stop' }
const registry = campaignRegistry().register({
  id: 'test-terminal',
  perform: (state: GameState, action: Action) =>
    action.type === 'test/stop'
      ? { state, continue: C.ask('red', [{ type: 'test/stop', faction: 'red', label: 'stop' }], 'stop') }
      : unhandled(state),
})
const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue']
const FATES: Partial<Record<FactionId, FateId>> = { red: 'caretaker', yellow: 'founder', blue: 'magnate' }

const INTRIGUES = ['f02-05', 'f02-06', 'f02-07']
const UNIONS = ['f02-08', 'f02-09', 'f02-10', 'f02-11']

/** A game after setup, recorded under `rulesVersion`, or the newest rules. */
function afterSetup(rulesVersion?: number): GameState {
  const options = campaignOptions({ factions: SEATS, seed: 5, fates: fatesForSeats(SEATS, FATES) })
  let r: RuleResult = startGame(rulesVersion === undefined ? recordRulesVersion(options) : { ...options, rulesVersion }, registry)
  while (r.continue.kind === 'ask' && r.continue.actions[0]!.type === 'campaign/place') {
    r = applyExternal(r, r.continue.actions[0]!, registry)
  }
  return r.state
}

/**
 * The last chapter's win check, with the Founder's objective marker on `marker`: 0 completes it.
 * It stops where each player chooses a fate for Act II.
 */
function endAct(state: GameState, marker: number): RuleResult {
  const last = withCampaignState(
    { ...state, chapter: ACT_ONE_CHAPTERS, ambitionWins: [] },
    { objectives: { ...campaignState(state).objectives, yellow: marker } },
  )
  return advance(last, { type: 'ambition/check-win' }, registry)
}

const at = (state: GameState, card: string): string | undefined => locationOf(state.courtCards, card)

describe("the Founder's Resolution card (f02-03)", () => {
  it('completed: the Founder gains Book of Liberation, the Intrigues go to the Court deck, and the Unions are set aside', () => {
    const ended = endAct(afterSetup(), 0)
    const out = ended.state
    expect(out.lores.yellow).toEqual([BOOK_OF_LIBERATION])
    for (const card of INTRIGUES) expect(at(out, card)).toBe(CourtPile.deck())
    for (const card of UNIONS) expect(at(out, card)).toBe(SET_ASIDE('founder'))
    expect(out.log).toContain("yellow's Resolution: gain Book of Liberation")
    expect(out.log).toContain("yellow's Resolution: add the 3 Political Intrigues to the Court deck")
    expect(out.log).toContain(
      "yellow's Resolution: set the 2 Construction Unions and 2 Admin Unions aside for the Founder's Act II Resolution card",
    )

    // Taking another fate for Act II scraps the rest of the Fate Set. Keeping the Founder leaves
    // the Unions where they are, for Act II's own Resolution card. The Book is the player's lore,
    // and stays with them.
    for (const [kept, pile] of [[false, COURT_SCRAP], [true, SET_ASIDE('founder')]] as const) {
      let r = ended
      while (r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate') {
        const pick = r.continue.actions.find((a) => r.continue.kind === 'ask' && r.continue.faction === 'yellow' && (a['fate'] === 'founder') === kept)
        r = applyExternal(r, pick ?? r.continue.actions[0], registry)
      }
      for (const card of UNIONS) expect(at(r.state, card), `kept: ${kept}`).toBe(pile)
      expect(r.state.lores.yellow).toEqual([BOOK_OF_LIBERATION])
    }
  })

  it('failed: the Book and the Intrigues are scrapped, and the Unions go to the Court deck', () => {
    const out = endAct(afterSetup(), 4).state
    expect(out.lores.yellow ?? []).toEqual([])
    for (const card of [BOOK_OF_LIBERATION, ...INTRIGUES]) expect(at(out, card)).toBe(COURT_SCRAP)
    for (const card of UNIONS) expect(at(out, card)).toBe(CourtPile.deck())
    expect(out.log).toContain("yellow's Resolution: scrap Book of Liberation and the 3 Political Intrigues")
    expect(out.log).toContain("yellow's Resolution: add the 2 Construction Unions and 2 Admin Unions to the Court deck")
  })

  it('a game recorded under rules version 9 applies nothing, and says why', () => {
    const out = endAct(afterSetup(9), 0).state
    expect(out.lores.yellow ?? []).toEqual([])
    for (const card of [BOOK_OF_LIBERATION, ...INTRIGUES, ...UNIONS]) expect(at(out, card)).toBeUndefined()
    expect(out.log).toContain("yellow's Resolution: not applied, as this game began before its cards were built")
  })

  it('the cards in the Court deck are dealt with it into Act II', () => {
    for (const [marker, cards] of [
      [0, INTRIGUES],
      [4, UNIONS],
    ] as const) {
      const out = chooseOn(endAct(afterSetup(), marker), registry).state
      const r = chooseOn(advance(out, { type: 'campaign/act-setup', faction: out.initiativeOrder[0]! }, registry), registry)
      const court = [
        ...contentsOf(r.state.courtCards, CourtPile.deck()),
        ...[1, 2, 3, 4].flatMap((n) => contentsOf(r.state.courtCards, CourtPile.slot(n))),
      ]
      for (const card of cards) expect(court).toContain(card)
    }
  })
})

describe('Book of Liberation (f02-04)', () => {
  const FREE_BUILD = 'campaign/free-build'

  const withBook = (state: GameState): GameState => ({ ...state, lores: { ...state.lores, yellow: [BOOK_OF_LIBERATION] } })
  const inSystem = (state: GameState, s: SystemId, color: ColorId, piece?: string): FigureId[] =>
    contentsOf(state.figures, Location.system(s)).filter((id) => {
      const f = parseFigureId(id)
      return f.color === color && (piece === undefined || f.piece === piece)
    })
  const inSupply = (state: GameState, color: ColorId, piece: string): FigureId[] =>
    contentsOf(state.figures, Location.reserve(color)).filter((id) => parseFigureId(id).piece === piece)

  /** Every piece in a system sent back to its own supply, fresh. */
  function emptied(state: GameState, s: SystemId): GameState {
    let figures = state.figures
    const gone = contentsOf(state.figures, Location.system(s))
    for (const id of gone) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
    return { ...state, figures, damaged: state.damaged.filter((id) => !gone.includes(id)) }
  }
  /** `n` of a color's pieces of a kind moved from its supply to a system. */
  function sent(state: GameState, color: ColorId, piece: string, s: SystemId, n = 1): GameState {
    let figures = state.figures
    for (const id of inSupply(state, color, piece).slice(0, n)) figures = move(figures, id, Location.system(s))
    return { ...state, figures }
  }

  /** A planet emptied but for one of yellow's ships, the Book in yellow's hands. */
  function site(): { state: GameState; s: SystemId } {
    const base = withBook(afterSetup())
    const s = base.board.systems.find((id) => !system(id).isGate && planetResource(base, id) !== undefined)!
    return { state: sent(emptied(base, s), 'yellow', 'Ship', s), s }
  }

  const building = (state: GameState): RuleResult =>
    advance(
      { ...state, current: 'yellow', ruleChain: [...state.ruleChain, 'test-terminal'] },
      { type: 'action/take', faction: 'yellow', action: 'Build', then: STOP },
      registry,
    )
  const freeBuilds = (state: GameState, s: SystemId): string[] => {
    const r = building(state)
    const asked = r.continue.kind === 'ask' && r.continue.prompt === 'Build' ? r.continue.actions : []
    return asked.filter((a) => a.type === FREE_BUILD && a['system'] === s).map((a) => String(a['label']))
  }
  /** The Free building of `piece` built in `s`, and what came of it. */
  function built(state: GameState, s: SystemId, piece = 'City'): GameState {
    const r = building(state)
    const answer = r.continue.kind === 'ask' ? r.continue.actions.find((a) => a.type === FREE_BUILD && a['system'] === s && a['piece'] === piece) : undefined
    if (answer === undefined) throw new Error(`no Free ${piece} offered in ${s}`)
    return applyExternal(r, answer, registry).state
  }

  /** "You may build Free buildings, but not in systems the Empire controls." */
  it('offers a Free city and a Free starport where its holder has a piece and a slot is open', () => {
    const { state, s } = site()
    expect(freeBuilds(state, s)).toEqual([`Build Free City in ${s}`, `Build Free Starport in ${s}`])
    expect(freeBuilds({ ...state, lores: { ...state.lores, yellow: [] } }, s)).toEqual([])
    // A system with none of the holder's pieces is not offered.
    expect(freeBuilds(emptied(state, s), s)).toEqual([])
  })

  it('offers none where the Empire controls, with a fresh Imperial ship, and does where it has only damaged ones', () => {
    const { state, s } = site()
    const imperial = sent(state, 'empire', 'Ship', s)
    expect(freeBuilds(imperial, s)).toEqual([])
    const ship = inSystem(imperial, s, 'empire')[0]!
    expect(freeBuilds({ ...imperial, damaged: [...imperial.damaged, ship] }, s)).toHaveLength(2)
  })

  it('offers only the kinds left in the Free supply, and none with no slot open', () => {
    const { state, s } = site()
    let figures = state.figures
    for (const id of inSupply(state, 'free', 'City')) figures = move(figures, id, Location.system(s))
    expect(freeBuilds({ ...state, figures }, s)).toEqual([])
    const elsewhere = state.board.systems.find((id) => id !== s && !system(id).isGate)!
    figures = state.figures
    for (const id of inSupply(state, 'free', 'City')) figures = move(figures, id, Location.system(elsewhere))
    expect(freeBuilds({ ...state, figures }, s)).toEqual([`Build Free Starport in ${s}`])
  })

  it('builds from the Free supply, fresh, and clears the Outrage of the planet type', () => {
    const { state, s } = site()
    const type = planetResource(state, s)!
    const outraged = provokeOutrage(state, 'yellow', type)
    expect(outragedResources(outraged, 'yellow')).toContain(type)
    const supply = inSupply(outraged, 'free', 'City').length

    const out = built(outraged, s)
    const city = inSystem(out, s, 'free', 'City')
    expect(city).toHaveLength(1)
    expect(out.damaged).not.toContain(city[0])
    expect(inSupply(out, 'free', 'City')).toHaveLength(supply - 1)
    expect(outragedResources(out, 'yellow')).not.toContain(type)
    expect(out.log).toContain(`yellow built a Free city in ${s} (Book of Liberation)`)
    expect(out.log).toContain(`yellow cleared their ${type} Outrage`)
  })

  it('places it damaged where a rival controls the system, by the base rule', () => {
    const { state, s } = site()
    const out = built(sent(state, 'red', 'Ship', s, 2), s, 'Starport')
    const port = inSystem(out, s, 'free', 'Starport')[0]!
    expect(out.damaged).toContain(port)
    expect(out.log).toContain(`yellow built a Free starport in ${s} (Book of Liberation), damaged, as another controls the system`)
  })

  /** "You cannot harm Free buildings." */
  it('stops its holder harming Free pieces, and no one else', () => {
    const { state, s } = site()
    expect(state.hooks.mayHarm?.(state, 'yellow', 'free', s)).toBe(false)
    expect(state.hooks.mayHarm?.(state, 'red', 'free', s)).not.toBe(false)
    const without = { ...state, lores: { ...state.lores, yellow: [] } }
    expect(without.hooks.mayHarm?.(without, 'yellow', 'free', s)).not.toBe(false)
  })
})
