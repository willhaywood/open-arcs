/**
 * Where the pieces nobody plays are, the Empire's ships and the Blight, for the Empire sheet and for
 * the questions that place some. There are only so many of each.
 *
 * Nothing in it is hidden from anyone: every one of these places is on the table.
 */

import { Location, parseFigureId } from '@arcs/engine'
import type { ColorId, GameState, Piece } from '@arcs/engine'

/** How many of a kind of piece are in each place one can be. */
export interface PieceSupply {
  /** In the supply, to be placed. */
  readonly left: number
  readonly map: number
  readonly trophies: number
  /** Happy Hosts takes ships as Captives. */
  readonly captives: number
  /** Out of the game: the Pathfinder's Seek the Portal may scrap some ships. */
  readonly scrapped: number
  /** Anywhere else, which is on a card, as The Dead Live and Blight Hunger hold some. */
  readonly cards: number
}

function supplyOfPiece(state: GameState, color: ColorId, piece: Piece): PieceSupply {
  const places = new Map<string, keyof PieceSupply>([
    [Location.reserve(color), 'left'],
    [Location.scrap(), 'scrapped'],
    ...state.board.systems.map((s) => [Location.system(s), 'map'] as const),
    ...state.factions.map((f) => [Location.trophies(f), 'trophies'] as const),
    ...state.factions.map((f) => [Location.captives(f), 'captives'] as const),
  ])
  const count = { left: 0, map: 0, trophies: 0, captives: 0, scrapped: 0, cards: 0 }
  for (const [at, pieces] of state.figures.contents) {
    for (const id of pieces) {
      const figure = parseFigureId(id)
      if (figure.color === color && figure.piece === piece) count[places.get(at) ?? 'cards'] += 1
    }
  }
  return count
}

export const imperialShips = (state: GameState): PieceSupply => supplyOfPiece(state, 'empire', 'Ship')
export const blightSupply = (state: GameState): PieceSupply => supplyOfPiece(state, 'blights', 'Blight')

/** What is not in the supply, in words: "8 on the map, 2 held as Trophies". */
export function outOfSupply({ map, trophies, captives, cards, scrapped }: PieceSupply): string {
  const others = [
    [trophies, `held as ${trophies === 1 ? 'a Trophy' : 'Trophies'}`],
    [captives, `held as ${captives === 1 ? 'a Captive' : 'Captives'}`],
    [cards, 'on a card'],
    [scrapped, 'out of the game'],
  ] as const
  return [`${map} on the map`, ...others.filter(([n]) => n > 0).map(([n, where]) => `${n} ${where}`)].join(', ')
}

/** "2 Imperial ships", or as many as are left of the `most` a card places. */
export function imperialShipsPlaced(state: GameState, most: number): string {
  const n = Math.min(most, imperialShips(state).left)
  return `${n} Imperial ship${n === 1 ? '' : 's'}`
}
