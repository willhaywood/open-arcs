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
 * (`resolution.ts`).
 *
 * This file imports neither `laws.ts` nor `setup.ts`: both import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PARADE_FLEETS,
  contentsOf,
  hasGuild,
  move,
  parseFigureId,
  place,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { controls } from './control.js'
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
