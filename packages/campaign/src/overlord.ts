/**
 * The Overlord (Fate 17, Act III): a fate drawn for Act III, who rules by the Outrage the others
 * hold against them (docs/30 section 6.1).
 *
 *   - **Setup** (objective card, setup side): Resettle the Flagship of a player who has one, which
 *     every "C" fate's card opens with (`flagship-resettle.ts`). Gain Sycophants. Add Reach Rejects
 *     Overlord to the rules booklet. A player with no Outrage may provoke one, of any type, to
 *     place 2 ships at a planet of that type, and Sycophants does not answer it.
 *   - **Objective**: the marker starts at 20 at any table. At the end of each chapter, 1 for each
 *     resource type they have that matches their Outrage, and 2 for each planet type they control
 *     that does. At 0 with at least 1 Power, they win the campaign (`campaign-end.ts`).
 *   - **Sycophants** (Guild, Weapon, protected) is the Planet Breaker's card (`planet-breaker.ts`).
 *   - **Reach Rejects Overlord** (Edict 65): each time the Edicts resolve, the Overlord loses 1, 3,
 *     6, 8 or 10 Power for 1 to 5 Outrages.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.1 settles:
 *
 *   - **The setup's Outrage is an ordinary one**: resources and Guild cards of the type go, and an
 *     agent covers the icon. The ships go to any planet of the type, controlled or not. The planet
 *     is what is asked for, and its type is the Outrage. The ships placed are what the supply
 *     holds, up to 2.
 *   - **A resource type they have** is any token of it in their play area (`resourcesHad`): their
 *     slots, a card that holds resources, the supply on a Monopoly, and the First Regent's Trust.
 *   - **A planet type they control** counts once, however many planets. A First Regent controls the
 *     Empire's systems for it (`controls`).
 *   - **Both are counted on the table as scoring began** (`FateAct.atScoring`), so what the scoring
 *     itself discards comes too late to cost a type.
 *   - **The Edict** takes Power below 0, and from a Regent as from an Outlaw.
 *
 * This file imports none of `laws.ts`, `edicts.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  OVERLORD_SYCOPHANTS,
  contentsOf,
  hasResource,
  move,
  outragedResources,
  parseFigureId,
  place,
  planetResource,
  provokeOutrage,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { controls } from './control.js'
import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts: 20 at any table. */
export const OVERLORD_OBJECTIVE: Readonly<Record<number, number>> = { 2: 20, 3: 20, 4: 20 }

/** Edict 65, in the rules booklet from the Overlord's setup. */
export const REACH_REJECTS_OVERLORD = 'f17-03'

/** "Advance 1 for each resource type you have that matches your Outrage." */
export const FOR_A_RESOURCE_TYPE = 1

/** "Advance 2 for each planet type you control that matches your Outrage." */
export const FOR_A_PLANET_TYPE = 2

/** The ships the setup's Outrage places. */
export const OVERLORD_SHIPS = 2

/** The Power Reach Rejects Overlord takes, by how many Outrages the Overlord has. */
const POWER_LOST = [0, 1, 3, 6, 8, 10] as const

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** The player who is the Overlord, if anyone is. */
export function overlord(state: GameState): FactionId | undefined {
  const { fates } = campaignState(state)
  return state.factions.find((f) => fates[f] === 'overlord')
}

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card, past the Flagship. It may stop to ask. */
function setUpOverlord(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = OVERLORD_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Overlord has no objective for ${state.factions.length} players`)
  const { edicts, objectives } = campaignState(state)
  const gained: GameState = {
    ...said(
      state,
      `${faction} is the Overlord: Rule and Control by Fear Alone`,
      `${faction} gained Sycophants`,
      'Reach Rejects Overlord joined the Edicts',
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [OVERLORD_SYCOPHANTS], CourtPile.secured(faction)),
  }
  const next = withCampaignState(gained, {
    edicts: [...(edicts ?? []), REACH_REJECTS_OVERLORD],
    objectives: { ...objectives, [faction]: start },
  })
  const planets = mayProvoke(next, faction)
  if (planets.length === 0) return { state: next, continue: C.then(then) }
  const decline: Action = { type: 'campaign/overlord-decline', faction, then, label: 'Decline' }
  return {
    state: next,
    continue: C.ask(
      faction,
      [
        ...planets.map((system) => ({
          type: 'campaign/overlord-outrage',
          faction,
          system,
          then,
          label: `Provoke ${planetResource(next, system) as string} Outrage and place ${OVERLORD_SHIPS} ships at ${system}`,
        })),
        decline,
      ],
      `Overlord: you have no Outrage. You may provoke the Outrage of a planet's type to place ${OVERLORD_SHIPS} ships there`,
    ),
  }
}

/**
 * The planets whose type the Overlord may provoke at their setup: all of them, with no Outrage yet.
 */
function mayProvoke(state: GameState, faction: FactionId): SystemId[] {
  if (outragedResources(state, faction).length > 0) return []
  return state.board.systems.filter((s) => planetResource(state, s) !== undefined)
}

function performOutrage(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (overlord(state) !== faction || !mayProvoke(state, faction).includes(system)) {
    throw new Error(`${faction} may not provoke Outrage at ${system} for the Overlord's setup`)
  }
  // "Do not also trigger Sycophants": the offer their holder's Outrage notes is put back as it was.
  const { sycophants } = campaignState(state)
  const provoked = withCampaignState(provokeOutrage(state, faction, planetResource(state, system)!), { sycophants })
  const ships = shipsInSupply(provoked, faction).slice(0, OVERLORD_SHIPS)
  let figures = provoked.figures
  for (const id of ships) figures = move(figures, id, Location.system(system))
  return {
    state: said({ ...provoked, figures }, `${faction} placed ${count(ships.length, 'ship')} at ${system} for the Outrage`),
    continue: C.then(action['then'] as Action),
  }
}

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })

// --- The objective -------------------------------------------------------------------------------

/** The types of the Overlord's Outrage that count for their objective as the table stands. */
export interface FearAlone {
  /** "Rule by Fear Alone": the types they have a resource of. */
  readonly resources: readonly Resource[]
  /** "Control by Fear Alone": the types of the planets they control. */
  readonly planets: readonly Resource[]
}

export function fearAlone(state: GameState, faction: FactionId): FearAlone {
  const outrage = outragedResources(state, faction)
  const controlled = new Set(state.board.systems.filter((s) => controls(state, faction, s)).map((s) => planetResource(state, s)))
  return {
    resources: outrage.filter((r) => hasResource(state, faction, r)),
    planets: outrage.filter((r) => controlled.has(r)),
  }
}

/** What a chapter's end is worth to the objective, with the table as it stands. */
export function overlordScore(state: GameState, faction: FactionId): { by: number; why: string } | undefined {
  const { resources, planets } = fearAlone(state, faction)
  const by = resources.length * FOR_A_RESOURCE_TYPE + planets.length * FOR_A_PLANET_TYPE
  if (by === 0) return undefined
  const parts = [
    ...(resources.length === 0 ? [] : [`having Outraged ${list(resources)}`]),
    ...(planets.length === 0 ? [] : [`controlling Outraged ${list(planets)} planets`]),
  ]
  return { by, why: parts.join(' and ') }
}

// --- Reach Rejects Overlord ----------------------------------------------------------------------

/** The Power Reach Rejects Overlord would take from the Overlord now. */
export function powerRejected(state: GameState, faction: FactionId): number {
  return POWER_LOST[outragedResources(state, faction).length]!
}

function performReject(state: GameState, action: Action): RuleResult {
  const faction = overlord(state)
  const next = faction === undefined ? state : rejected(state, faction)
  return { state: next, continue: C.then(action['then'] as Action) }
}

function rejected(state: GameState, faction: FactionId): GameState {
  const lost = powerRejected(state, faction)
  if (lost === 0) return said(state, `${faction}, the Overlord, has no Outrage and lost no Power (Reach Rejects Overlord)`)
  return said(
    { ...state, power: { ...state.power, [faction]: (state.power[faction] ?? 0) - lost } },
    `${faction}, the Overlord, lost ${lost} Power for ${count(outragedResources(state, faction).length, 'Outrage')} (Reach Rejects Overlord)`,
  )
}

/** The Overlord in Act III: its setup and what a chapter's end is worth to its final objective. */
export const OVERLORD_ACT_THREE: FateAct = {
  setUp: setUpOverlord,
  atScoring: overlordScore,
}

/** The Overlord's own actions, or undefined for one that is not theirs. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/overlord-outrage':
      return performOutrage(state, action)
    case 'campaign/overlord-decline':
      return {
        state: said(state, `${action['faction'] as string} provoked no Outrage at their setup`),
        continue: C.then(action['then'] as Action),
      }
    case 'campaign/reach-rejects-overlord':
      return performReject(state, action)
    default:
      return undefined
  }
}
