/**
 * Where the Empire's ships are, for its sheet and for the questions that place some. There are only
 * so many, and a card that places more than are left places what there is.
 *
 * Nothing in it is hidden from anyone: every one of these places is on the table.
 */

import { Location, parseFigureId } from '@arcs/engine'
import type { GameState } from '@arcs/engine'

/** How many Imperial ships are in each place one can be. */
export interface ImperialShips {
  /** In the supply, to be placed. */
  readonly left: number
  readonly map: number
  readonly trophies: number
  /** Happy Hosts takes ships as Captives. */
  readonly captives: number
  /** Out of the game: the Pathfinder's Seek the Portal may scrap some. */
  readonly scrapped: number
  /** Anywhere else, which is on a card, as The Dead Live and Blight Hunger hold some. */
  readonly cards: number
}

export function imperialShips(state: GameState): ImperialShips {
  const places = new Map<string, keyof ImperialShips>([
    [Location.reserve('empire'), 'left'],
    [Location.scrap(), 'scrapped'],
    ...state.board.systems.map((s) => [Location.system(s), 'map'] as const),
    ...state.factions.map((f) => [Location.trophies(f), 'trophies'] as const),
    ...state.factions.map((f) => [Location.captives(f), 'captives'] as const),
  ])
  const count = { left: 0, map: 0, trophies: 0, captives: 0, scrapped: 0, cards: 0 }
  for (const [at, pieces] of state.figures.contents) {
    for (const id of pieces) {
      const { color, piece } = parseFigureId(id)
      if (color === 'empire' && piece === 'Ship') count[places.get(at) ?? 'cards'] += 1
    }
  }
  return count
}

/** What is not in the supply, in words: "8 on the map, 2 held as Trophies". */
export function imperialShipsOut({ map, trophies, captives, cards, scrapped }: ImperialShips): string {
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
