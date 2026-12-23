/**
 * Board topology, extracted from haunt-roll-fail's Scala sources and its region bitmaps.
 * See docs/05-board-topology.md.
 *
 * The engine performs no IO — the data is imported as a module so it works identically in
 * the browser, in Node and in a Worker.
 */

import topology from './data/board-topology.json' with { type: 'json' }
import type { SystemId, Symbol_ } from './ids.js'

export interface SystemInfo {
  readonly id: SystemId
  readonly cluster: number
  readonly symbol: Symbol_
  readonly isGate: boolean
  readonly resource: string | null
  readonly buildingSlots: number | null
  /** Introduced by a fate at runtime; never part of a board's starting systems. */
  readonly fateOnly: boolean
  readonly render: {
    readonly anchor: readonly [number, number]
    /**
     * The planet disc: centre x, y and radius in map coordinates, or `null` for gates, which
     * have no planet. Buildings and empty building slots are drawn on the disc — the physical
     * board prints its slot triangles there — while ships lay out on `placements`.
     */
    readonly planet: readonly [number, number, number] | null
    readonly gateMarkers: readonly (readonly [number, number])[]
    readonly regionColour: string
    readonly selectColour: string
    /**
     * Well-spread points *inside* this system's region, for laying out pieces and empty
     * building slots. Precomputed from the region bitmap (scripts/compute_placements.py),
     * ordered most-central first. HRF does the equivalent at runtime via its FitLayer.
     */
    readonly placements: readonly (readonly [number, number])[]
  }
}

export interface BoardVariant {
  readonly name: string
  readonly players: number
  readonly clusters: readonly number[]
  readonly systems: readonly SystemId[]
  readonly adjacency: ReadonlyMap<SystemId, readonly SystemId[]>
  /** Per seat: [city, starport, [fleet systems]]. */
  readonly starting: readonly (readonly [SystemId, SystemId, readonly SystemId[]])[]
  readonly campaignOnly: boolean
  /**
   * The gates a mode has taken out of play, in the order it did (`breakGate`). Absent on a printed
   * board. The map's center is in play from the first of them.
   */
  readonly broken?: readonly SystemId[]
}

const SYSTEMS: ReadonlyMap<SystemId, SystemInfo> = new Map(
  topology.systems.map((s) => [s.id, s as unknown as SystemInfo]),
)

export function system(id: SystemId): SystemInfo {
  const found = SYSTEMS.get(id)
  if (found === undefined) throw new Error(`unknown system: ${id}`)
  return found
}

export function allSystems(): readonly SystemInfo[] {
  return [...SYSTEMS.values()]
}

function sid(pair: readonly (string | number)[]): SystemId {
  return `${pair[0]}-${pair[1]}`
}

const VARIANTS: ReadonlyMap<string, BoardVariant> = new Map(
  Object.entries(topology.boards).map(([name, raw]) => {
    const clusters = raw.clusters as readonly number[]
    const adjacency = new Map<SystemId, readonly SystemId[]>(
      Object.entries(raw.adjacency as Record<string, string[]>),
    )
    const variant: BoardVariant = {
      name,
      players: raw.players as number,
      clusters,
      systems: [...adjacency.keys()].sort(),
      adjacency,
      starting: (raw.starting as unknown[][]).map(
        (seat) =>
          [
            sid(seat[0] as string[]),
            sid(seat[1] as string[]),
            (seat[2] as string[][]).map(sid),
          ] as const,
      ),
      campaignOnly: 'campaign_only' in raw && raw.campaign_only === true,
    }
    return [name, variant]
  }),
)

/**
 * Board layout is a required parameter, never defaulted. HRF's selector has no default
 * case and throws a MatchError when no setup option is chosen — see docs/05 section 2.
 */
export function board(name: string): BoardVariant {
  const found = VARIANTS.get(name)
  if (found === undefined) {
    throw new Error(`unknown board: ${name} (have: ${[...VARIANTS.keys()].join(', ')})`)
  }
  return found
}

export function boardNames(): readonly string[] {
  return [...VARIANTS.keys()]
}

export function boardsFor(players: number): readonly BoardVariant[] {
  return [...VARIANTS.values()].filter((b) => !b.campaignOnly && b.players === players)
}

export function connected(variant: BoardVariant, from: SystemId): readonly SystemId[] {
  const found = variant.adjacency.get(from)
  if (found === undefined) throw new Error(`system ${from} not on board ${variant.name}`)
  return found
}

export function areConnected(variant: BoardVariant, a: SystemId, b: SystemId): boolean {
  return connected(variant, a).includes(b)
}

// --- gates taken out of play ----------------------------------------------

/*
 * The campaign's Gate Wraith breaks gates: each goes out of play, and the map's center is a gate in
 * its place, the Twisted Passage. A base game never calls `breakGate`, and for a printed board each
 * of the others is what the systems and clusters in play already say.
 */

/** The map's center, a gate of its own once a gate has been broken. It is in no cluster. */
export const TWISTED_PASSAGE: SystemId = '7-Gate'

const brokenGates = (variant: BoardVariant): readonly SystemId[] => variant.broken ?? []

/**
 * The board with `gate` out of play and the map's center in it. Nothing is adjacent to the broken
 * gate, so the ring is cut there, and the center is adjacent to nothing: only a move goes in or
 * out of it, and the mode says which may (`RuleHooks.alsoAdjacent`).
 */
export function breakGate(variant: BoardVariant, gate: SystemId): BoardVariant {
  if (!variant.systems.includes(gate) || !system(gate).isGate || gate === TWISTED_PASSAGE) {
    throw new Error(`${gate} is not a gate to break on board ${variant.name}`)
  }
  const adjacency = new Map<SystemId, readonly SystemId[]>()
  for (const [from, to] of variant.adjacency) {
    if (from !== gate) adjacency.set(from, to.includes(gate) ? to.filter((s) => s !== gate) : to)
  }
  adjacency.set(TWISTED_PASSAGE, [])
  return { ...variant, systems: [...adjacency.keys()].sort(), adjacency, broken: [...brokenGates(variant), gate] }
}

/** The systems in play that the printed board puts next to a broken gate, in the board's order. */
export function besideBroken(variant: BoardVariant): readonly SystemId[] {
  const broken = brokenGates(variant)
  if (broken.length === 0) return []
  const printed = board(variant.name).adjacency
  return variant.systems.filter((s) => printed.get(s)?.some((next) => broken.includes(next)) === true)
}

/** Where a piece placed in `s` goes: the map's center, when `s` is a broken gate. */
export const placedAt = (variant: BoardVariant, s: SystemId): SystemId =>
  brokenGates(variant).includes(s) ? TWISTED_PASSAGE : s

/**
 * Where "one at each gate" puts its pieces: every gate in play, the center among them, and the
 * center once more for each broken gate.
 */
export const gatePlaces = (variant: BoardVariant): readonly SystemId[] => [
  ...variant.systems.filter((s) => system(s).isGate),
  ...brokenGates(variant).map(() => TWISTED_PASSAGE),
]

/**
 * Where "one in each system of a cluster" puts its pieces: the center, for a cluster's broken gate.
 */
export const clusterPlaces = (variant: BoardVariant, cluster: number): readonly SystemId[] => [
  ...variant.systems.filter((s) => system(s).cluster === cluster),
  ...brokenGates(variant).flatMap((gate) => (system(gate).cluster === cluster ? [TWISTED_PASSAGE] : [])),
]

/**
 * What of `places` is left once each of `placed` has been given its piece. A place may come twice.
 */
export function placesLeft(places: readonly SystemId[], placed: readonly SystemId[]): readonly SystemId[] {
  const left = [...places]
  for (const s of placed) {
    const at = left.indexOf(s)
    if (at !== -1) left.splice(at, 1)
  }
  return left
}

export const MAP_SIZE = topology.mapSize as { readonly width: number; readonly height: number }
