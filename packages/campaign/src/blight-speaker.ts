/**
 * The Blight Speaker (Fate 13, Act II): a fate drawn for Act II, who spreads the Blight and
 * stands beside it.
 *
 *   - **Setup** (objective card, setup side): gain Spore Ships; scrap 2 Loyal ships from the
 *     supply or the map; then replenish the fleet, placing a ship at a time in any system until 8
 *     Loyal ships are on the map.
 *   - **Objective**: the marker starts at 18 with two players, 16 with three and 14 with four.
 *     Contact an Ancient Intelligence: on each ambition won, 1 for each Blight in a system with
 *     their Loyal ships. Spread the Spores of New Life: 1 each time they place Blight on the map
 *     with Spore Ships.
 *   - **Spore Ships** (Guild, Psionic, protected): Blight no longer ends its holder's Catapult
 *     move (`laws.ts`), and "Spawn (Build)": damage a fresh Blight its holder controls to place a
 *     damaged Blight in the same system.
 *
 * Where the cards leave a choice, this file reads them as follows (docs/24 section 8.1):
 *
 *   - **The scrap is the player's choice**, a ship at a time, from the supply or from any system,
 *     fresh or damaged. A scrapped ship is out of the game (`Location.scrap`). A player with
 *     fewer than 2 ships in the supply and on the map scraps what there is.
 *   - **The replenish places fresh ships from the supply**, one at a time, in any system in play,
 *     the same one again if the player likes, until 8 Loyal ships are on the map, damaged ones
 *     counted, or the supply is empty. It is not optional.
 *   - **A Blight is "controlled" by whoever controls its system**, as a Golem is (`caretaker.ts`).
 *   - **Winning an ambition** is first place alone (p8). Its count is of every Blight, fresh or
 *     damaged, in a system holding at least one of the winner's ships, fresh or damaged.
 *   - **Spawn's new Blight comes from the supply**, and with the supply empty from the player with
 *     the most Blight Trophies (p19, `blight.ts`). With neither, Spawn is not offered.
 *   - **Spawn moves the objective for the Blight Speaker only**, in Act II, whoever else may come
 *     to hold the card.
 *
 * The Resolution card is `BLIGHT_SPEAKER_ACT_TWO.resolve`. The eight cards it names are Act III's
 * and have no rules, so neither side of it is applied yet (`effects.ts`).
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it. The objective's
 * `advance` is passed in.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  SPORE_SHIPS,
  cancelOr,
  contentsOf,
  move,
  parseFigureId,
  place,
  register,
  rules,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { blightToPlace } from './blight.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players: the clock on the objective card. */
export const BLIGHT_SPEAKER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 18, 3: 16, 4: 14 }

/** "Scrap 2 Loyal ships from your supply or the map." */
export const SHIPS_SCRAPPED = 2

/** "Until you have 8 Loyal ships on the map." */
export const FLEET_REPLENISHED = 8

/** "Advance 1 each time you place Blight on the map using your Spore Ships card." */
export const FOR_A_SPAWN = 1

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const isShipOf = (faction: FactionId) => (id: FigureId): boolean => {
  const f = parseFigureId(id)
  return f.color === faction && f.piece === 'Ship'
}

const isBlight = (id: FigureId): boolean => parseFigureId(id).piece === 'Blight'

/** A player's ships on the map, each with its system. */
function shipsOnMap(state: GameState, faction: FactionId): [SystemId, FigureId][] {
  return state.board.systems.flatMap((s) =>
    contentsOf(state.figures, Location.system(s))
      .filter(isShipOf(faction))
      .map((id): [SystemId, FigureId] => [s, id]),
  )
}

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter(isShipOf(faction))

// --- Setup ---------------------------------------------------------------------------------------

const Scrap = (faction: FactionId, figure: FigureId, left: number, then: Action, label: string): Action => ({
  type: 'campaign/blight-speaker-scrap',
  faction,
  figure,
  left,
  then,
  label,
})

const Replenish = (faction: FactionId, system: SystemId, then: Action): Action => ({
  type: 'campaign/blight-speaker-replenish',
  faction,
  system,
  then,
  label: `Place a ship in ${system}`,
})

/**
 * The ships a scrap may take: one from the supply, and one from each stack on the map. Ships
 * alike in one place are one choice, so a system with fresh and damaged ships offers one of each.
 */
function scrapChoices(state: GameState, faction: FactionId, left: number, then: Action): Action[] {
  const supplied = shipsInSupply(state, faction)[0]
  const stacks = new Map<string, Action>()
  for (const [s, id] of shipsOnMap(state, faction)) {
    const worn = state.damaged.includes(id)
    const key = `${s}/${worn}`
    if (!stacks.has(key)) stacks.set(key, Scrap(faction, id, left, then, `Scrap a ${worn ? 'damaged' : 'fresh'} ship in ${s}`))
  }
  return [
    ...(supplied === undefined ? [] : [Scrap(faction, supplied, left, then, 'Scrap a ship from your supply')]),
    ...stacks.values(),
  ]
}

/** The next ship to scrap is asked for, `left` of them still owed, and then the fleet is replenished. */
function scrapNext(state: GameState, faction: FactionId, left: number, then: Action): RuleResult {
  if (left <= 0) return replenishNext(state, faction, then, false)
  const choices = scrapChoices(state, faction, left, then)
  if (choices.length === 0) {
    const short = said(state, `${faction} has no Loyal ship left in their supply or on the map to scrap`)
    return replenishNext(short, faction, then, false)
  }
  return {
    state,
    continue: C.ask(faction, choices, `Blight Speaker: scrap ${count(left, 'Loyal ship')} from your supply or the map`),
  }
}

/**
 * "Replenish your fleet": the next ship is asked for while fewer than 8 Loyal ships are on the
 * map and the supply has one, and then the setup goes on. `placed` is whether one has been.
 */
function replenishNext(state: GameState, faction: FactionId, then: Action, placed: boolean): RuleResult {
  const fleet = shipsOnMap(state, faction).length
  if (fleet >= FLEET_REPLENISHED) {
    const lines = placed ? [] : [`${faction} has ${count(fleet, 'Loyal ship')} on the map and places none`]
    return { state: said(state, ...lines), continue: C.then(then) }
  }
  if (shipsInSupply(state, faction).length === 0) {
    return {
      state: said(state, `${faction} has no ship left in their supply to place, with ${fleet} on the map`),
      continue: C.then(then),
    }
  }
  return {
    state,
    continue: C.ask(
      faction,
      state.board.systems.map((s) => Replenish(faction, s, then)),
      `Blight Speaker: replenish your fleet, a ship in any system (${fleet} of ${FLEET_REPLENISHED} on the map)`,
    ),
  }
}

/** The setup side of the objective card. It stops to ask for each ship scrapped and each one placed. */
function setUpBlightSpeaker(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = BLIGHT_SPEAKER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Blight Speaker has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Blight Speaker: Contact an Ancient Intelligence`,
      `${faction} gained Spore Ships`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [SPORE_SHIPS], CourtPile.secured(faction)),
  }
  const marked = withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
  return scrapNext(marked, faction, SHIPS_SCRAPPED, then)
}

function performScrap(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const figure = action['figure'] as FigureId
  const left = action['left'] as number
  const at = state.figures.at.get(figure)
  const system = at?.startsWith('system:') === true ? (at.slice('system:'.length) as SystemId) : undefined
  if (!isShipOf(faction)(figure) || (at !== Location.reserve(faction) && system === undefined)) {
    throw new Error(`${figure} is not a ship of ${faction}'s in their supply or on the map`)
  }
  const worn = state.damaged.includes(figure)
  const held = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  const next: GameState = {
    ...said(
      state,
      system === undefined
        ? `${faction} scrapped a ship from their supply`
        : `${faction} scrapped a ${worn ? 'damaged' : 'fresh'} ship in ${system}`,
    ),
    figures: move(held, figure, Location.scrap()),
    damaged: state.damaged.filter((id) => id !== figure),
  }
  return scrapNext(next, faction, left - 1, action['then'] as Action)
}

function performReplenish(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (!state.board.systems.includes(system)) throw new Error(`${system} is not a system in play`)
  if (shipsOnMap(state, faction).length >= FLEET_REPLENISHED) {
    throw new Error(`${faction} has ${FLEET_REPLENISHED} Loyal ships on the map`)
  }
  const ship = shipsInSupply(state, faction)[0]
  if (ship === undefined) throw new Error(`${faction} has no ship in their supply`)
  const next: GameState = { ...state, figures: move(state.figures, ship, Location.system(system)) }
  const fleet = shipsOnMap(next, faction).length
  return replenishNext(
    said(next, `${faction} placed a fresh ship in ${system}: ${fleet} of ${FLEET_REPLENISHED} on the map`),
    faction,
    action['then'] as Action,
    true,
  )
}

// --- The objective -------------------------------------------------------------------------------

/** Every Blight, fresh or damaged, in a system that holds one of the player's ships. */
export function blightBesideShips(state: GameState, faction: FactionId): number {
  return state.board.systems
    .map((s) => contentsOf(state.figures, Location.system(s)))
    .filter((pieces) => pieces.some(isShipOf(faction)))
    .reduce((n, pieces) => n + pieces.filter(isBlight).length, 0)
}

/**
 * The Blight Speaker in Act II: its setup, its count on an ambition won, and its Resolution card
 * (`f13-03`). Its objective also moves as it Spawns (below).
 */
export const BLIGHT_SPEAKER_ACT_TWO: FateAct = {
  setUp: setUpBlightSpeaker,
  onWin: (state, faction, win) => {
    const by = blightBesideShips(state, faction)
    return by === 0 ? undefined : { by, why: `winning ${win.ambition} with ${by} Blight in systems with their ships` }
  },
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'gain', card: 'f13-04', named: 'Blight Fury' },
          {
            kind: 'to-court-deck',
            cards: ['f13-05', 'f13-06', 'f13-07', 'f13-08', 'f13-09'],
            named: 'Blight Hunters, Blight Reapers and the 3 Blight Purge cards',
          },
          { kind: 'scrap', cards: ['f13-10', 'f13-11'], named: 'Blight Panic and Blight Looms' },
        ]
      : [
          {
            kind: 'scrap',
            cards: ['f13-04', 'f13-05', 'f13-06', 'f13-07', 'f13-08'],
            named: 'Blight Fury, Blight Hunters, Blight Reapers and 2 Blight Purge cards',
          },
          {
            kind: 'to-court-deck',
            cards: ['f13-09', 'f13-10', 'f13-11'],
            named: '1 Blight Purge card, Blight Panic and Blight Looms',
          },
        ],
}

// --- Spore Ships ---------------------------------------------------------------------------------

const freshBlightIn = (state: GameState, s: SystemId): FigureId | undefined =>
  contentsOf(state.figures, Location.system(s)).find((id) => isBlight(id) && !state.damaged.includes(id))

/** The systems `faction` controls that hold a fresh Blight: where Spawn may be taken. */
export function spawnSystems(state: GameState, faction: FactionId): SystemId[] {
  return state.board.systems.filter((s) => freshBlightIn(state, s) !== undefined && rules(state, faction, s))
}

/**
 * For the `altReady` hook: Spawn is open while its holder controls a fresh Blight and there is a
 * Blight to place. Undefined for any other alternative.
 */
export function spawnReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'spawn') return undefined
  return spawnSystems(state, faction).length > 0 && blightToPlace(state, state.figures) !== undefined
}

/** Whether a Guild alternative is Spore Ships' Spawn. */
export function takesSpawn(action: Action): boolean {
  return action['alt'] === 'spawn'
}

/** "Damage 1 fresh Blight you control": which one, by its system. */
export function spawnAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const options: Action[] = spawnSystems(state, faction).map((system) => ({
    type: 'campaign/blight-speaker-spawn',
    faction,
    system,
    then,
    label: `Spawn in ${system}`,
  }))
  return C.ask(
    faction,
    [...options, cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })],
    'Spawn: damage a fresh Blight you control to place a damaged Blight with it',
  )
}

function performSpawn(state: GameState, action: Action, advance: Advance): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (!spawnSystems(state, faction).includes(system)) {
    throw new Error(`${faction} controls no fresh Blight in ${system}`)
  }
  const worn = freshBlightIn(state, system)!
  const born = blightToPlace(state, state.figures)
  if (born === undefined) throw new Error('there is no Blight to place')
  const spawned: GameState = {
    ...said(
      state,
      `${faction} spawned in ${system}: a fresh Blight was damaged, and a damaged Blight placed with it` +
        (born.from === undefined ? '' : `, taken from ${born.from}'s Trophies as the supply was empty`),
    ),
    figures: move(state.figures, born.id, Location.system(system)),
    damaged: [...state.damaged.filter((id) => id !== born.id), worn, born.id],
  }
  // The objective is the Blight Speaker's in Act II, whoever holds the card.
  const moves = state.act === 2 && campaignState(state).fates[faction] === 'blight-speaker'
  return {
    state: moves ? advance(spawned, faction, FOR_A_SPAWN, 'Spawn') : spawned,
    continue: C.then(action['then'] as Action),
  }
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action, advance: Advance): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/blight-speaker-scrap':
      return performScrap(state, action)
    case 'campaign/blight-speaker-replenish':
      return performReplenish(state, action)
    case 'campaign/blight-speaker-spawn':
      return performSpawn(state, action, advance)
    default:
      return undefined
  }
}
