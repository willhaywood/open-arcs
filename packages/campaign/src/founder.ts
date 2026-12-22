/**
 * The Founder (Fate 2, Act I): the regent who walks out of the Empire to found something else.
 *
 *   - **Setup** (objective card, setup side): gain Parade Fleets.
 *   - **Objective**: the marker starts at 18, 16 or 14 for two, three or four players, and moves
 *     only while the Founder is an Outlaw. Inspire Confidence in the Cause: 3 for each ambition
 *     won. Defy the Empire's Grip: at the end of a chapter, 1 for each system controlled.
 *   - **Parade Fleets** (Guild, Fuel, cannot be raided): "When you declare an ambition, you may
 *     place 2 fresh ships at a Free city. Then, if you are a Regent, you may become an Outlaw."
 *
 * The card's two halves are each a "may", and the second is read as standing without the first:
 * a holder with no ship to place, or no Free city to place it at, may still leave the Empire.
 * The objective card says as much of the card ("You can become an Outlaw ... when you declare an
 * ambition, using your Parade Fleets card"). The reference offers the second only after ships
 * are placed (docs/23).
 *
 * The other way out the objective names is calling a Summit (`summit.ts`). The Resolution card is
 * `FOUNDER_ACT_ONE.resolve`. It, and the Power a failure costs, are resolved when the act ends
 * (`resolution.ts`). With the objective complete it gives the Founder Book of Liberation, whose
 * Free buildings are below.
 *
 * This file imports neither `laws.ts` nor `setup.ts`: both import it.
 */

import {
  BOOK_OF_LIBERATION,
  Continue as C,
  CourtPile,
  Location,
  PARADE_FLEETS,
  clearOutrage,
  contentsOf,
  freeSlots,
  hasGuild,
  hasLore,
  move,
  outragedResources,
  parseFigureId,
  place,
  planetResource,
  present,
  rules,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { controls, empireControls } from './control.js'
import { leavingMeans } from './edicts.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, isRegent, withCampaignState } from './state.js'

/** Where the objective marker starts, by player count (the clock on the objective card). */
export const FOUNDER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 18, 3: 16, 4: 14 }

/** "Advance 3 for each ambition you win." */
const FOR_A_WIN = 3

/** The fresh ships Parade Fleets places. */
const SHIPS_PARADED = 2

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Setup step 2C for the Founder: its one card. Everyone starts a regent, the Founder too. */
export function setUpFounder(state: GameState, faction: FactionId): GameState {
  const start = FOUNDER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Founder has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Founder: Inspire Confidence in the Cause`,
      `${faction} gained Parade Fleets`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [PARADE_FLEETS], CourtPile.secured(faction)),
  }
  return withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
}

/** What a win is worth to the Founder's objective: 3, while the Founder is an Outlaw. */
export function founderAdvance(state: GameState, faction: FactionId): number {
  return isRegent(state, faction) ? 0 : FOR_A_WIN
}

/**
 * What the end of a chapter is worth: 1 for each system the Founder controls, while an Outlaw.
 *
 * Control for an objective (`control.ts`): an outlaw controls a system by the base rule and only
 * where the Empire does not, since "the Empire controls all systems that have any number of fresh
 * Imperial ships".
 */
export function founderHolds(state: GameState, faction: FactionId): number {
  if (isRegent(state, faction)) return 0
  return state.board.systems.filter((s) => controls(state, faction, s)).length
}

/** The Founder in Act I: its setup, its objective, and its Resolution card (`f02-03`). */
export const FOUNDER_ACT_ONE: FateAct = {
  setUp: (state, faction, then) => ({ state: setUpFounder(state, faction), continue: C.then(then) }),
  onWin: (state, faction, win) => ({ by: founderAdvance(state, faction), why: `winning ${win.ambition}` }),
  onChapterEnd: (state, faction) => ({ by: founderHolds(state, faction), why: 'the systems they control as an Outlaw' }),
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'gain', card: 'f02-04', named: 'Book of Liberation' },
          { kind: 'to-court-deck', cards: ['f02-05', 'f02-06', 'f02-07'], named: 'the 3 Political Intrigues' },
          {
            kind: 'set-aside',
            cards: ['f02-08', 'f02-09', 'f02-10', 'f02-11'],
            named: 'the 2 Construction Unions and 2 Admin Unions',
            forAct: 2,
          },
        ]
      : [
          { kind: 'scrap', cards: ['f02-04', 'f02-05', 'f02-06', 'f02-07'], named: 'Book of Liberation and the 3 Political Intrigues' },
          {
            kind: 'to-court-deck',
            cards: ['f02-08', 'f02-09', 'f02-10', 'f02-11'],
            named: 'the 2 Construction Unions and 2 Admin Unions',
          },
        ],
}

// --- Parade Fleets -----------------------------------------------------------------------------

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Ship')

function hasFreeCity(state: GameState, s: SystemId): boolean {
  return contentsOf(state.figures, Location.system(s)).some((id) => {
    const f = parseFigureId(id)
    return f.color === 'free' && f.piece === 'City'
  })
}

/** "When you declare an ambition": what the card's holder goes on to once the marker is placed. */
export function paradeOnDeclare(state: GameState, faction: FactionId, then: Action): Action | undefined {
  return hasGuild(state, faction, PARADE_FLEETS) ? { type: 'campaign/parade', faction, then } : undefined
}

/** "You may place 2 fresh ships at a Free city." Fewer if the supply holds fewer. */
export function performParade(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const leave: Action = { type: 'campaign/parade-leave', faction, then }
  const n = Math.min(SHIPS_PARADED, shipsInSupply(state, faction).length)
  const cities = state.board.systems.filter((s) => hasFreeCity(state, s))
  if (n === 0 || cities.length === 0) {
    const why = n === 0 ? `${faction} has no ship to place` : 'there is no Free city on the map'
    return { state: said(state, `Parade Fleets: ${why}`), continue: C.then(leave) }
  }
  const ships = `${n} ship${n === 1 ? '' : 's'}`
  const options: Action[] = cities.map((system) => ({
    type: 'campaign/parade-place',
    faction,
    system,
    then,
    label: `Place ${ships} in ${system}`,
  }))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'action/skip', faction, then: leave, label: 'Place no ships' }],
      `Parade Fleets: place ${ships} at a Free city`,
    ),
  }
}

export function performParadePlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const then = action['then'] as Action
  if (!hasFreeCity(state, system)) throw new Error(`there is no Free city in ${system}`)
  const ships = shipsInSupply(state, faction).slice(0, SHIPS_PARADED)
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(system))
  return {
    state: {
      ...said(
        state,
        `${faction} placed ${ships.length} ship${ships.length === 1 ? '' : 's'} at the Free city in ${system} (Parade Fleets)`,
      ),
      figures,
    },
    continue: C.then({ type: 'campaign/parade-leave', faction, then }),
  }
}

/** "Then, if you are a Regent, you may become an Outlaw." */
export function performParadeLeave(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  if (!isRegent(state, faction)) return { state, continue: C.then(then) }
  const means = leavingMeans(state, faction)
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/leave-empire', faction, then, label: 'Become an Outlaw' },
        { type: 'action/skip', faction, then, label: 'Stay a Regent' },
      ],
      `Parade Fleets: you may become an Outlaw${means === undefined ? '' : ` (${means})`}`,
    ),
  }
}

// --- Book of Liberation --------------------------------------------------------------------------

/** The Free buildings Book of Liberation builds. */
const FREE_BUILDINGS = ['City', 'Starport'] as const
type FreeBuilding = (typeof FREE_BUILDINGS)[number]

const FreeBuild = (faction: FactionId, piece: FreeBuilding, system: SystemId, then: Action): Action => ({
  type: 'campaign/free-build',
  faction,
  piece,
  system,
  then,
  label: `Build Free ${piece} in ${system}`,
})

/** A Free building of this kind in the Free supply. */
const freeInSupply = (state: GameState, piece: FreeBuilding): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve('free')).find((id) => parseFigureId(id).piece === piece)

/**
 * Book of Liberation: "You may build Free buildings, but not in systems the Empire controls."
 * Where a Loyal building could go up (rulebook 7.2.1): a system with a Loyal piece of the
 * holder's, or one a mode opens to them (`mayBuildIn`), with a building slot open. The piece comes
 * from the Free supply.
 *
 * A Flagship closes the slots to its player's Loyal buildings (`mayBuildInSlots`), and the card
 * says Loyal, so it does not close them to a Free one.
 */
function mayBuildFree(state: GameState, faction: FactionId, s: SystemId): boolean {
  const site = present(state, faction, s) || state.hooks.mayBuildIn?.(state, faction, s) === true
  return site && !empireControls(state, s) && freeSlots(state, s) > 0
}

/** For the `buildExtras` hook: the Free buildings Book of Liberation's holder may build. */
export function freeBuilds(state: GameState, faction: FactionId, then: Action): Action[] {
  if (!hasLore(state, faction, BOOK_OF_LIBERATION)) return []
  const kinds = FREE_BUILDINGS.filter((piece) => freeInSupply(state, piece) !== undefined)
  if (kinds.length === 0) return []
  return state.board.systems
    .filter((s) => mayBuildFree(state, faction, s))
    .flatMap((s) => kinds.map((piece) => FreeBuild(faction, piece, s, then)))
}

/**
 * A Free building goes up. Built by the holder, it is placed damaged where anyone else controls
 * the system, by the base rule (7.2.2), judged before it lands, unless a mode builds it fresh there
 * (`buildsFresh`), as a Member of the Commonwealth does by a Free building. "When you build a Free
 * building on a planet, clear your Outrage of that planet's type": only a planet has building
 * slots.
 */
export function performFreeBuild(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const piece = action['piece'] as FreeBuilding
  const system = action['system'] as SystemId
  const id = freeInSupply(state, piece)
  if (!hasLore(state, faction, BOOK_OF_LIBERATION) || !mayBuildFree(state, faction, system) || id === undefined) {
    throw new Error(`${faction} may not build a Free ${piece} in ${system} now`)
  }
  const contested =
    state.colors.some((c) => c !== faction && rules(state, c, system)) &&
    state.hooks.buildsFresh?.(state, faction, piece, system) !== true
  const built: GameState = {
    ...said(
      state,
      `${faction} built a Free ${piece.toLowerCase()} in ${system} (Book of Liberation)` +
        (contested ? ', damaged, as another controls the system' : ''),
    ),
    figures: move(state.figures, id, Location.system(system)),
    damaged: contested ? [...state.damaged, id] : state.damaged,
  }
  const type = planetResource(state, system)
  const clears = type !== undefined && outragedResources(built, faction).includes(type)
  const next = clears ? said(clearOutrage(built, faction, [type]), `${faction} cleared their ${type} Outrage`) : built
  return { state: next, continue: C.then(action['then'] as Action) }
}
