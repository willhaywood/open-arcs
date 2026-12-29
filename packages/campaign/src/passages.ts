/**
 * The Twisted Passage: the law and the lore of the Gate Wraith's that say how the map's center is
 * moved through (docs/30 section 6.6). What breaks a gate is in `gate-wraith.ts`, and Passage
 * Storms in `passage-storms.ts`.
 *
 *   - **Passages & The Twisted Passage** (law). The map's center is a gate, and a gate with a
 *     Passage is out of play (`breakGate` in the engine's `board.ts`). A move may go into the
 *     center from a system next to a gate with a Passage, and out of it to any planet with the
 *     symbol on the event die, in any cluster. Players cannot harm Rivals there. A city there is
 *     Psionic (`gateCityTypes`).
 *   - **Catapult Overdrive** (lore): its holder may Catapult from a Rival's starport they control,
 *     and a Catapult of theirs into the center goes on, whoever controls it and whatever Blight is
 *     there.
 *   - **The Dead Live**: a ship that is destroyed and would go to a supply waits on this card, an
 *     Imperial one too.
 *
 * As docs/30 section 6.6 settles:
 *
 *   - **The die is the Events'**, so an event's roll moves the exits too. A move out rolls it for
 *     the mover, whose Empath's Vision may roll it again (`gate-wraith.ts`).
 *   - **The center is adjacent to nothing** for any other effect. Only a move goes in or out.
 *   - **Blight, Free pieces and Imperial ships** may be harmed there, as they are no Rival.
 *   - **Imperial ships** are on The Dead Live with the players', as its card says all ships
 *     (`IMPERIAL_DEAD_LIVE_FROM`). Back in the center they hold it for the Empire.
 *
 * This file imports only the state's, so that any other may import it.
 */

import {
  CATAPULT_OVERDRIVE,
  CourtPile,
  PASSAGE_STORMS,
  TWISTED_PASSAGE,
  besideBroken,
  connectedSystems,
  courtSlots,
  hasLore,
  isFaction,
  locationOf,
  parseFigureId,
  rules,
  system as systemInfo,
} from '@arcs/engine'
import type { ColorId, FactionId, FigureId, GameState, LocationId, SystemId } from '@arcs/engine'

import { campaignState, withCampaignState } from './state.js'
import type { Passages, PlanetSymbol } from './state.js'

/** The Dead Live, by its card: where the ships on it wait, in the figures tracker. */
export const THE_DEAD_LIVE = 'f22-04'
export const DEAD_LIVE: LocationId = 'campaign:the-dead-live'

/** Passages & The Twisted Passage, in the rules booklet from the Gate Wraith's setup. */
export const PASSAGES_LAW = 'f22-05'

/** The `launch` of a move into a gate beside a starport that is no Catapult (`gate-wraith.ts`). */
export const NO_LAUNCH = 'none'

const passagesOf = (state: Pick<GameState, 'ext'>): Passages | undefined => campaignState(state).passages

/** The state with the Passages changed. Only once the Gate Wraith has set up. */
export function withPassages(state: GameState, patch: Partial<Passages>): GameState {
  const passages = passagesOf(state)
  if (passages === undefined) throw new Error('there are no Passages in this game')
  return withCampaignState(state, { passages: { ...passages, ...patch } })
}

/** The Passages on the map: one on each broken gate. */
export const passagesOnMap = (state: Pick<GameState, 'board'>): number => state.board.broken?.length ?? 0

// --- Where a move goes ---------------------------------------------------------------------------

/** Every planet in play, in the board's order. */
const planets = (state: Pick<GameState, 'board'>): readonly SystemId[] =>
  state.board.systems.filter((s) => !systemInfo(s).isGate)

/** The planets a move out of the Twisted Passage may go to: those with the event die's symbol. */
export function exits(state: Pick<GameState, 'board' | 'ext'>): readonly SystemId[] {
  const passages = passagesOf(state)
  if (passages === undefined || passagesOnMap(state) === 0) return []
  // Passage Storms' moves go to every planet.
  if (passages.storming !== undefined) return planets(state)
  return planets(state).filter((s) => systemInfo(s).symbol === passages.exit)
}

/** Where a move from `from` may go by the law, beside the lanes of the board. */
export function passageLanes(state: Pick<GameState, 'board' | 'ext'>, from: SystemId): readonly SystemId[] {
  if (passagesOnMap(state) === 0) return []
  if (from === TWISTED_PASSAGE) return exits(state)
  return besideBroken(state.board).includes(from) ? [TWISTED_PASSAGE] : []
}

/**
 * The lanes of the board from `from` and the law's: for a move that does not ask the engine's
 * `moveDestinations`, which reads Song of the Banner's too.
 */
export const lanesFrom = (state: Pick<GameState, 'board' | 'ext'>, from: SystemId): readonly SystemId[] => [
  ...connectedSystems(state.board, from),
  ...passageLanes(state, from),
]

/**
 * For the `endsCatapult` hook, and a run of Imperial ships: true while a move that stops at the
 * gate it reaches is being made (`gate-wraith.ts`). False in the Twisted Passage for the holder of
 * Catapult Overdrive, whose run nothing there ends. Undefined where neither has a say.
 */
export function passageEnds(state: GameState, faction: FactionId, gate: SystemId): boolean | undefined {
  if (passagesOf(state)?.stopping === true) return true
  return gate === TWISTED_PASSAGE && hasLore(state, faction, CATAPULT_OVERDRIVE) ? false : undefined
}

/**
 * For the `mayUseStarport` hook: Catapult Overdrive, by which its holder may launch from a Rival's
 * starport they control.
 */
export const overdrivePort = (state: GameState, faction: FactionId, starport: FigureId, s: SystemId): boolean => {
  const { color } = parseFigureId(starport)
  if (!isFaction(color) || color === faction) return false
  return hasLore(state, faction, CATAPULT_OVERDRIVE) && rules(state, faction, s)
}

/** For the `mayHarm` hook: the law, by which no player harms a Rival in the Twisted Passage. */
export const passageForbids = (state: Pick<GameState, 'ext'>, target: ColorId, s: SystemId): boolean =>
  s === TWISTED_PASSAGE && isFaction(target) && passagesOf(state) !== undefined

// --- The event die -------------------------------------------------------------------------------

/** The event die has been rolled for something else, and the exits go by the symbol it shows. */
export const dieShows = (state: GameState, symbol: PlanetSymbol): GameState =>
  passagesOf(state) === undefined ? state : withPassages(state, { exit: symbol })

// --- The Dead Live -------------------------------------------------------------------------------

/**
 * The rules version from which The Dead Live has the Imperial ships too, by its card, which says
 * all ships. Before it they went to their supply, and a game begun then keeps that so its journal
 * replays (`RULES_VERSION`).
 */
const IMPERIAL_DEAD_LIVE_FROM = 42

/**
 * For the `destroyedTo` hook: The Dead Live, for a ship. The Flagship is no ship to be destroyed,
 * and a piece of any other kind goes home.
 */
export function restsOnTheDeadLive(state: GameState, piece: FigureId): LocationId | undefined {
  if (passagesOf(state) === undefined) return undefined
  return isDeadLiveShip(state, piece) ? DEAD_LIVE : undefined
}

/** A ship The Dead Live gives back: a player's, or an Imperial one. */
export function isDeadLiveShip(state: Pick<GameState, 'rulesVersion'>, id: FigureId): boolean {
  const { color, piece } = parseFigureId(id)
  return piece === 'Ship' && (isFaction(color) || state.rulesVersion >= IMPERIAL_DEAD_LIVE_FROM)
}

// --- Passage Storms ------------------------------------------------------------------------------

/** A place in the Court: the slot, and whether it is attached to the card there. */
interface CourtPlace {
  readonly slot: number
  readonly attached: boolean
}

/** Where Passage Storms is in the Court, if it is there. */
export function stormsAt(state: Pick<GameState, 'courtCards' | 'factions'>): CourtPlace | undefined {
  const at = locationOf(state.courtCards, PASSAGE_STORMS)
  // The Imperial Council's slot is before the row's.
  for (const slot of [0, ...courtSlots(state.factions.length)]) {
    if (at === CourtPile.slot(slot)) return { slot, attached: false }
    if (at === CourtPile.attached(slot)) return { slot, attached: true }
  }
  return undefined
}

/** The court slot Passage Storms is attached at, if it is attached. */
export function stormsAttachedAt(state: Pick<GameState, 'courtCards' | 'factions'>): number | undefined {
  const at = stormsAt(state)
  return at?.attached === true ? at.slot : undefined
}
