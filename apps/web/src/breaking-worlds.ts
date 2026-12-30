/**
 * The pieces on the Planet Breaker's Breaking Worlds, out of play since the planets under them were
 * broken: for the Planet Hammer's pill on its holder's board, and in words for the fate reader.
 */

import { ON_BREAKING_WORLDS } from '@arcs/campaign'
import { colorWord, contentsOf, has, parseFigureId } from '@arcs/engine'
import type { GameState } from '@arcs/engine'

import type { TokenArt } from './golems.js'
import { named } from './names.js'
import { figureArt } from './theme.js'

const PIECES = [
  ['City', 'city', 'cities'],
  ['Starport', 'starport', 'starports'],
  ['Banner', 'Banner', 'Banners'],
  ['Bunker', 'Bunker', 'Bunkers'],
] as const

/** Each color's pieces on the card, a kind at a time. None until a planet has broken. */
export function brokenTokens(state: GameState): readonly TokenArt[] {
  if (!has(state.figures, ON_BREAKING_WORLDS)) return []
  const pieces = contentsOf(state.figures, ON_BREAKING_WORLDS).map(parseFigureId)
  return state.colors.flatMap((color) =>
    PIECES.flatMap(([piece, one, many]) => {
      const count = pieces.filter((p) => p.color === color && p.piece === piece).length
      const src = figureArt(color, piece.toLowerCase())
      if (count === 0 || src === null) return []
      return [{ src, label: named(`${count} ${colorWord(color)} ${count === 1 ? one : many}`), ring: '', count }]
    }),
  )
}
