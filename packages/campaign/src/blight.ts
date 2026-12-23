/**
 * The Blight's supply (campaign rulebook p19).
 *
 * "Empty Supply": a Blight that must be placed with none left in the supply is taken from the
 * player who has the most Blight Trophies. The rulebook does not say who that is when players are
 * level, so the earliest of them in turn order gives it up.
 */

import { Location, contentsOf, parseFigureId } from '@arcs/engine'
import type { FactionId, FigureId, GameState } from '@arcs/engine'

/** The Blight at a place: a system, a supply or a Trophies box. */
export const blightIn = (figures: GameState['figures'], at: string): FigureId[] =>
  contentsOf(figures, at).filter((id) => parseFigureId(id).piece === 'Blight')

/**
 * The Blight the next placement takes: one from the supply, or with the supply empty one from the
 * Trophies of `from`. Undefined when the supply is empty and nobody holds a Blight Trophy.
 * `figures` is where the pieces are now, for a rule that places several in one step.
 */
export function blightToPlace(
  state: Pick<GameState, 'initiativeOrder'>,
  figures: GameState['figures'],
): { readonly id: FigureId; readonly from: FactionId | undefined } | undefined {
  const supplied = blightIn(figures, Location.reserve('blights'))[0]
  if (supplied !== undefined) return { id: supplied, from: undefined }
  const held = (f: FactionId): FigureId[] => blightIn(figures, Location.trophies(f))
  const most = state.initiativeOrder.reduce((a, b) => (held(b).length > held(a).length ? b : a))
  const taken = held(most)[0]
  return taken === undefined ? undefined : { id: taken, from: most }
}
