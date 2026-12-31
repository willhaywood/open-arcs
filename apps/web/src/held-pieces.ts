/**
 * What is behind the count of Trophies, Captives or Favors on a player's board, for the panel that
 * opens from it (docs/10 section 2bb): the pieces a player has taken, by whose they are.
 *
 * Nothing in it is hidden from anyone: all three piles are on the table.
 */

import { favorsOf, keepsBy } from '@arcs/campaign'
import { Location, RESOURCES, captiveTokens, contentsOf, parseFigureId, parseResourceToken } from '@arcs/engine'
import type { ColorId, FactionId, FigureId, GameState, Piece } from '@arcs/engine'

import { asset } from './assets.js'
import { playerName } from './names.js'
import { colorName, colorOf, figureArt, textOn } from './theme.js'

export type Pile = 'Trophies' | 'Captives' | 'Favors'

/** Where a pile comes from, in a few words. */
export const FROM: Readonly<Record<Pile, string>> = {
  Trophies: 'from destroying others',
  Captives: 'from securing and taxing others',
  Favors: "rivals' agents, taken for the Imperial Demand or promised at a Summit",
}

/** Those of a pile that are one side's, or its resources. */
export interface HeldRow {
  readonly who: ColorId | 'resources'
  readonly name: string
  readonly count: number
  /** What they are, in words: "2 ships, 1 agent". */
  readonly says: string
  /** The art of each, as many as there are. */
  readonly art: readonly string[]
}

export interface HeldPile {
  readonly pile: Pile
  /** Whose it is and what it is: "Blue's Captives". */
  readonly title: string
  readonly count: number
  readonly rows: readonly HeldRow[]
  /** What else there is to know, a sentence to each. */
  readonly notes: readonly string[]
}

/** Each kind of piece, in the order they are listed, with what one and several are called. */
const KINDS: readonly (readonly [Piece, string, string])[] = [
  ['Ship', 'ship', 'ships'],
  ['City', 'city', 'cities'],
  ['Starport', 'starport', 'starports'],
  ['Agent', 'agent', 'agents'],
  ['Blight', 'Blight', 'Blight'],
  ['Banner', 'Banner', 'Banners'],
  ['Bunker', 'Bunker', 'Bunkers'],
  ['Witness', 'Witness', 'Witnesses'],
  ['Pilgrim', 'Pilgrim', 'Pilgrims'],
  ['Flagship', 'Flagship', 'Flagships'],
]

const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

const figuresIn = (state: GameState, faction: FactionId, pile: Pile): readonly FigureId[] =>
  pile === 'Favors'
    ? favorsOf(state, faction)
    : contentsOf(state.figures, pile === 'Trophies' ? Location.trophies(faction) : Location.captives(faction))

/** The pieces in a pile, by whose they are: the players' in the game's order, then the others'. */
function pieceRows(state: GameState, figures: readonly FigureId[]): HeldRow[] {
  const pieces = figures.map(parseFigureId)
  return state.colors.flatMap((color) => {
    const kinds = KINDS.map(([piece, one, many]) => ({
      count: pieces.filter((p) => p.color === color && p.piece === piece).length,
      art: figureArt(color, piece.toLowerCase()),
      one,
      many,
    })).filter((k) => k.count > 0)
    if (kinds.length === 0) return []
    return [
      {
        who: color,
        name: upper(colorName(color)),
        count: kinds.reduce((sum, k) => sum + k.count, 0),
        says: kinds.map((k) => `${k.count} ${k.count === 1 ? k.one : k.many}`).join(', '),
        art: kinds.flatMap((k) => (k.art === null ? [] : Array.from({ length: k.count }, () => k.art!))),
      },
    ]
  })
}

/** The resources Green Vault put with a player's Captives, which are nobody's. */
function resourceRows(state: GameState, faction: FactionId): HeldRow[] {
  const held = captiveTokens(state.resources, faction).map((id) => parseResourceToken(id).resource)
  const kinds = RESOURCES.map((r) => ({ r, count: held.filter((x) => x === r).length })).filter((k) => k.count > 0)
  if (kinds.length === 0) return []
  return [
    {
      who: 'resources',
      name: 'Green Vault',
      count: held.length,
      says: kinds.map((k) => `${k.count} ${k.r}`).join(', '),
      art: kinds.flatMap((k) => Array.from({ length: k.count }, () => asset(`game-assets/icon/${k.r.toLowerCase()}.webp`))),
    },
  ]
}

function notesOn(state: GameState, faction: FactionId, pile: Pile): string[] {
  const from = `${upper(FROM[pile])}.`
  if (pile === 'Favors') return [from, 'Returned at a Summit, they force deals on the players whose agents they are.']
  if (pile === 'Trophies') return [from, 'They count toward Warlord, and are returned when it is scored.']
  const kept = keepsBy(state, faction)
  const but = kept === undefined ? '' : `, but for any kept by ${kept}`
  return [from, `They count toward Tyrant, and are returned when it is scored${but}.`]
}

/** What `faction` has in `pile`, or undefined with nothing there. */
export function heldBy(state: GameState, faction: FactionId, pile: Pile): HeldPile | undefined {
  const rows = [
    ...pieceRows(state, figuresIn(state, faction, pile)),
    ...(pile === 'Captives' ? resourceRows(state, faction) : []),
  ]
  if (rows.length === 0) return undefined
  return {
    pile,
    title: `${upper(playerName(faction))}'s ${pile}`,
    count: rows.reduce((sum, r) => sum + r.count, 0),
    rows,
    notes: notesOn(state, faction, pile),
  }
}

/** A side's color, and the color of the number on it. The resources are nobody's color. */
export const heldColors = (who: HeldRow['who']): { readonly background: string; readonly color: string } =>
  who === 'resources' ? { background: '#6b6350', color: '#fff' } : { background: colorOf(who), color: textOn(who) }

/** The pile in plain text, for a screen reader: "Blue's Captives, 3. Red: 2 agents. Yellow: 1 ship." */
export const heldText = ({ title, count, rows }: HeldPile): string =>
  `${title}, ${count}. ${rows.map((r) => `${r.name}: ${r.says}.`).join(' ')}`
