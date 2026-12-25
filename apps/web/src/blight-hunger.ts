/**
 * The pieces on the Blight Speaker's Blight Hunger, for the card's pill on its holder's board and
 * for the reader: one entry for each kind of piece of each color, with how many there are.
 */

import { onBlightHunger } from '@arcs/campaign'
import { colorWord, parseFigureId } from '@arcs/engine'
import type { GameState } from '@arcs/engine'

import type { TokenArt } from './golems.js'
import { named } from './names.js'
import { figureArt } from './theme.js'

const PIECES = [
  ['Ship', 'ship', 'ships'],
  ['City', 'city', 'cities'],
  ['Starport', 'starport', 'starports'],
] as const

/** Each color's pieces on the card, the players' in the game's order and then the Empire's. */
export function eatenTokens(state: GameState): readonly TokenArt[] {
  const pieces = onBlightHunger(state).map(parseFigureId)
  return [...state.factions, 'empire' as const].flatMap((color) =>
    PIECES.flatMap(([piece, one, many]) => {
      const count = pieces.filter((p) => p.color === color && p.piece === piece).length
      const src = figureArt(color, one)
      if (count === 0 || src === null) return []
      return [{ src, label: `${count} ${named(colorWord(color))} ${count === 1 ? one : many}`, ring: '', count }]
    }),
  )
}
