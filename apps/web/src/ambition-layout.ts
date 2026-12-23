/**
 * Where each ambition's box is on the ambitions panel (`AmbitionTrack.tsx`).
 *
 * The board's own art has the base game's five. An ambition a mode adds has a tile of its own,
 * drawn as another box of the same art, that on a table goes beside the one it may be declared in
 * place of. The panel has no room beside, so the tile goes under that box: the art is cut there,
 * and what is below it moves down by the tile's height. Everything laid over the panel takes its
 * place from here, as a fraction of the panel's height, which is the taller for the tile.
 *
 * The panel is the narrower for it too, so that it is no taller on the screen than the board's own:
 * the last box would otherwise be below the fold of a small window.
 */

import type { Ambition } from '@arcs/engine'

/** The board art's size, in its own pixels. */
export const ART_WIDTH = 431
const ART_HEIGHT = 1224

/** The middle of each printed box, and of the hexes for the undeclared markers, down the art. */
const CENTER = { Tycoon: 336.6, Tyrant: 538.56, Warlord: 740.52, Keeper: 942.48, Empath: 1144.44 } as const
const HEX_CENTER = 144.43

interface Tile {
  readonly ambition: Ambition
  readonly src: string
  /** The gap in the art, under the box it goes with, that it is put into. Empath's is its foot. */
  readonly under: number
  readonly height: number
}

/** The ambitions that have a tile. */
const TILES: readonly Tile[] = [
  { ambition: 'Edenguard', src: 'game-assets/ambition-edenguard.webp', under: 425, height: 199 },
  { ambition: 'Blightkin', src: 'game-assets/ambition-blightkin.webp', under: ART_HEIGHT, height: 199 },
]

export interface AmbitionLayout {
  /** The panel's height, in the art's pixels. */
  readonly height: number
  /** How much of its column's width the panel takes, as a fraction. */
  readonly width: number
  /**
   * The pieces of the board art from top to bottom: what of it each shows, and how far it is moved
   * down.
   */
  readonly slices: readonly { readonly from: number; readonly to: number; readonly down: number }[]
  /** The tiles, by where the top of each is on the panel. */
  readonly tiles: readonly { readonly ambition: Ambition; readonly src: string; readonly top: number; readonly height: number }[]
  /** The middle of each ambition's box, as a fraction of the panel's height. */
  readonly row: (ambition: Ambition) => number
  /** The middle of the hexes, as the same. */
  readonly hex: number
}

/** The panel for a game with these ambitions. */
export function ambitionLayout(ambitions: readonly Ambition[]): AmbitionLayout {
  const here = TILES.filter((t) => ambitions.includes(t.ambition))
  const height = ART_HEIGHT + here.reduce((sum, t) => sum + t.height, 0)
  const cuts = [0, ...here.map((t) => t.under), ART_HEIGHT]
  /** How far the art below the first `n` tiles is moved down. */
  const down = (n: number): number => here.slice(0, n).reduce((sum, t) => sum + t.height, 0)
  const middle = (ambition: Ambition): number => {
    const at = here.findIndex((t) => t.ambition === ambition)
    if (at !== -1) return here[at]!.under + down(at) + here[at]!.height / 2
    const printed = CENTER[ambition as keyof typeof CENTER]
    return printed + down(here.filter((t) => t.under < printed).length)
  }
  return {
    height,
    width: ART_HEIGHT / height,
    slices: cuts.slice(1).flatMap((to, i) => (to === cuts[i]! ? [] : [{ from: cuts[i]!, to, down: down(i) }])),
    tiles: here.map((t, i) => ({ ambition: t.ambition, src: t.src, top: t.under + down(i), height: t.height })),
    row: (ambition) => middle(ambition) / height,
    hex: HEX_CENTER / height,
  }
}
