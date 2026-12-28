/**
 * The hits a Crisis deals to ships (campaign rulebook p18 and p24), which no player deals.
 *
 * The Blight's Crisis (`events.ts`) and Navy Reprisal's (`navy-reprisal.ts`) both deal them.
 */

import { Location, contentsOf, destroyedHome, move, parseFigureId } from '@arcs/engine'
import type { ColorId, FigureId, GameState, LocationId, SystemId } from '@arcs/engine'

import { slotLabel } from './flagship.js'
import type { BoardPiece } from './flagship.js'

/** `color`'s pieces of one kind in a system. */
export function piecesOf(state: GameState, color: ColorId, piece: string, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s))
    .filter((id) => {
      const f = parseFigureId(id)
      return f.color === color && f.piece === piece
    })
    .sort()
}

/** What `strikeShips` did to one color's ships in a system. */
export interface Struck {
  readonly state: GameState
  /** The ships that stood there, fresh and damaged, before the hits. */
  readonly stood: { readonly fresh: number; readonly damaged: number }
  /** The ships left there after them. */
  readonly left: { readonly fresh: number; readonly damaged: number }
  readonly taken: number
  readonly destroyed: number
  readonly damaged: number
  /** The pieces of the Flagship board given that the hits damaged and destroyed. */
  readonly boardDamaged: readonly BoardPiece[]
  readonly boardDestroyed: readonly BoardPiece[]
}

/**
 * Deal up to `hits` to a color's ships in a system, "fresh ships take hits before damaged
 * ships": every fresh ship is damaged before any ship is destroyed. A destroyed ship goes home
 * (`destroyedHome`), or to `onto` where the caller names somewhere else, and nobody takes it as a
 * trophy.
 *
 * `board` is a Flagship's that stands there, in the order it is hit (`crisisOrder`). "Your
 * Flagship only takes hits if no other fresh Loyal ships remain in the system" (p24), and it is a
 * fresh ship itself, so its board comes after the fresh ships and before the damaged ones. Each
 * piece takes hits until it is gone, one when it is damaged and two when it is fresh, and the
 * Flagship takes no more once its board is empty.
 */
export function strikeShips(
  state: GameState,
  color: ColorId,
  s: SystemId,
  hits: number,
  board: readonly BoardPiece[] = [],
  onto?: LocationId,
): Struck {
  const ships = piecesOf(state, color, 'Ship', s)
  const fresh = ships.filter((id) => !state.damaged.includes(id))
  // One hit for each fresh ship, then the board, then one more for every ship: that order is the
  // rule.
  const onBoard = board.flatMap((p) => (p.damaged ? [p.id] : [p.id, p.id]))
  const queue = [...fresh, ...onBoard, ...ships].slice(0, hits)

  const struck = new Map<FigureId, number>()
  for (const id of queue) struck.set(id, (struck.get(id) ?? 0) + 1)

  let figures = state.figures
  let damaged = [...state.damaged]
  const nowDestroyed = new Set<FigureId>()
  const nowDamaged = new Set<FigureId>()
  for (const [id, n] of struck) {
    const wasDamaged = state.damaged.includes(id)
    if (wasDamaged || n >= 2) {
      figures = move(figures, id, onto ?? destroyedHome(state, id))
      damaged = damaged.filter((d) => d !== id)
      nowDestroyed.add(id)
    } else {
      damaged.push(id)
      nowDamaged.add(id)
    }
  }
  const after = { ...state, figures, damaged }
  const standing = piecesOf(after, color, 'Ship', s)
  const freshLeft = standing.filter((id) => !damaged.includes(id)).length
  return {
    state: after,
    stood: { fresh: fresh.length, damaged: ships.length - fresh.length },
    left: { fresh: freshLeft, damaged: standing.length - freshLeft },
    taken: queue.length,
    destroyed: ships.filter((id) => nowDestroyed.has(id)).length,
    damaged: ships.filter((id) => nowDamaged.has(id)).length,
    boardDamaged: board.filter((p) => nowDamaged.has(p.id)),
    boardDestroyed: board.filter((p) => nowDestroyed.has(p.id)),
  }
}

/** "destroyed 1 and damaged 2 Imperial ships", or undefined where no ship was hit. */
export function tally(struck: Pick<Struck, 'destroyed' | 'damaged'>, whose: string): string | undefined {
  const parts: string[] = []
  if (struck.destroyed > 0) parts.push(`destroyed ${struck.destroyed}`)
  if (struck.damaged > 0) parts.push(`damaged ${struck.damaged}`)
  if (parts.length === 0) return undefined
  const n = struck.destroyed + struck.damaged
  return `${parts.join(' and ')} ${whose} ship${n === 1 ? '' : 's'}`
}

export const boardLabels = (pieces: readonly BoardPiece[]): string[] => pieces.map((p) => slotLabel(p.slot, p.row))

/** "destroyed red's Hull Armor", one entry for each thing done to a Flagship's board. */
export function boardTally(struck: Struck, whose: string): string[] {
  const told = (did: string, pieces: readonly BoardPiece[]): string[] =>
    pieces.length === 0 ? [] : [`${did} ${whose}'s ${boardLabels(pieces).join(' and ')}`]
  return [...told('destroyed', struck.boardDestroyed), ...told('damaged', struck.boardDamaged)]
}
