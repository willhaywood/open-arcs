/**
 * Colors own pieces. Factions are the subset of colors that players and bots control.
 *
 * The campaign adds Empire, Blights and Free — they hold pieces on the board but are
 * driven by rules, never by a player or a bot. Keeping the two types distinct from the
 * first commit is the cheapest phase-1 constraint to honour and by far the most expensive
 * to retrofit. See docs/04-scope-and-phasing.md section 2.1.
 */

export const FACTION_IDS = ['red', 'yellow', 'blue', 'white'] as const
export type FactionId = (typeof FACTION_IDS)[number]

/** Rules-driven, campaign only. Never a player, never a bot. */
export const NPC_COLOR_IDS = ['empire', 'blights', 'free'] as const
export type NpcColorId = (typeof NPC_COLOR_IDS)[number]

export type ColorId = FactionId | NpcColorId

export const COLOR_IDS: readonly ColorId[] = [...FACTION_IDS, ...NPC_COLOR_IDS]

export function isFaction(color: ColorId): color is FactionId {
  return (FACTION_IDS as readonly string[]).includes(color)
}

/** Narrow a color to a faction, or throw. Use where the rules guarantee a player. */
export function asFaction(color: ColorId): FactionId {
  if (!isFaction(color)) throw new Error(`not a player faction: ${color}`)
  return color
}

// --- Board -----------------------------------------------------------------

export const SYMBOLS = ['Gate', 'Arrow', 'Crescent', 'Hex'] as const
export type Symbol_ = (typeof SYMBOLS)[number]

/** e.g. "3-Hex". Matches the ids in the board topology data. */
export type SystemId = string

export function systemId(cluster: number, symbol: Symbol_): SystemId {
  return `${cluster}-${symbol}`
}

// --- Pieces ----------------------------------------------------------------

export const PIECES = ['Ship', 'City', 'Starport', 'Agent'] as const

/**
 * Pieces only a rules-driven color owns. Vocabulary only, like `NPC_COLOR_IDS`: no rule in this
 * package places or reads one, so a base game never holds any. See docs/23.
 */
export const NPC_PIECES = ['Blight'] as const

/**
 * Pieces a mode gives a player beside the four in the box's player tray: the campaign's Flagship
 * (docs/25), the Hegemon's Banners (docs/26), the Pacifist's Witnesses (docs/28), and the
 * Survivalist's Bunkers and the Pathfinder's Pilgrims (docs/30). Vocabulary only, as `NPC_PIECES`
 * is: no rule in this package places one, and every rule here that picks a ship or a building asks
 * for that kind by name, so none can pick these.
 */
export const MODE_PIECES = ['Flagship', 'Banner', 'Witness', 'Bunker', 'Pilgrim'] as const

export type Piece = (typeof PIECES)[number] | (typeof NPC_PIECES)[number] | (typeof MODE_PIECES)[number]

/*
 * How the log names a color. A player is their color, and "red damaged blue Ship" reads. The
 * campaign's other three are not colors to anyone at the table: "red attacks blights" and "red
 * damaged empire Ship" print an id where the players expect a name.
 */

/** A color as a side in a sentence: "blue", "the Empire", "the Blight", "the Free States". */
export function sideName(color: ColorId): string {
  if (color === 'empire') return 'the Empire'
  if (color === 'blights') return 'the Blight'
  if (color === 'free') return 'the Free States'
  return color
}

/** A color as the word before its pieces: "blue", "Imperial", "Free", "Blight". */
export function colorWord(color: ColorId): string {
  if (color === 'empire') return 'Imperial'
  if (color === 'blights') return 'Blight'
  if (color === 'free') return 'Free'
  return color
}

/** A color's piece: "blue Ship", "Imperial Ship", "Free City", and a Blight is just "Blight". */
export function pieceName(color: ColorId, piece: Piece): string {
  return color === 'blights' ? piece : `${colorWord(color)} ${piece}`
}

/** `text` with its article: "a blue Ship", "an Imperial Ship". */
export function withArticle(text: string): string {
  return `${/^[aeiou]/i.test(text) ? 'an' : 'a'} ${text}`
}

/**
 * Figures are value objects, but JS has no structural equality, so every figure is
 * interned to a string and maps are keyed by that. This is also the journal encoding —
 * one function gives us identity and serialization. See docs/02 section 1.1.
 */
export type FigureId = string

export function figureId(color: ColorId, piece: Piece, index: number): FigureId {
  return `${color}/${piece}/${index}`
}

export type ParsedFigure = Readonly<{ color: ColorId; piece: Piece; index: number }>

/*
 * Parsed once per id. The evaluator parses every figure on the board for every position it scores,
 * and a bot decision scores thousands: splitting the string was a quarter of a dice-menu decision's
 * time. Bounded by the pieces in the box, and frozen because every caller shares the one object.
 */
const parsedFigures = new Map<FigureId, ParsedFigure>()

export function parseFigureId(id: FigureId): ParsedFigure {
  const known = parsedFigures.get(id)
  if (known !== undefined) return known
  const parts = id.split('/')
  const [color, piece, index] = parts
  if (parts.length !== 3 || color === undefined || piece === undefined || index === undefined) {
    throw new Error(`malformed figure id: ${id}`)
  }
  const parsed = Object.freeze({
    color: color as ColorId,
    piece: piece as Piece,
    index: Number(index),
  })
  parsedFigures.set(id, parsed)
  return parsed
}

// --- Locations -------------------------------------------------------------

/**
 * Open union, deliberately. The campaign adds FatePieces, Exchange, ImperialTrust and
 * others; code must not be required to match exhaustively on location kind or every
 * phase-2 addition breaks every switch. See docs/04 section 2.3.
 */
export type LocationId = string

export const Location = {
  system: (s: SystemId): LocationId => `system:${s}`,
  reserve: (c: ColorId): LocationId => `reserve:${c}`,
  trophies: (f: FactionId): LocationId => `trophies:${f}`,
  captives: (f: FactionId): LocationId => `captives:${f}`,
  /** Agents standing on court slot `n` (the cards themselves live in `CourtPile`). */
  court: (n: number): LocationId => `court:agents:${n}`,
  /**
   * The agent covering a player's Outrage slot for one resource (`outrage.ts`). It is out of the
   * player's supply until the Outrage is cleared.
   */
  outrage: (f: FactionId, resource: string): LocationId => `outrage:${f}:${resource}`,
  scrap: (): LocationId => 'scrap',
} as const

/** Card locations, open union like the rest. See cards.ts. */
export const CardLocation = {
  deck: (): LocationId => 'deck',
  hand: (f: FactionId): LocationId => `hand:${f}`,
  played: (f: FactionId): LocationId => `played:${f}`,
  /**
   * A Union's taken card, waiting out the round (docs/20 B1): "When the round ends, draw that
   * card into your hand." Officially ruled — collected "at the end of the round, after all
   * players have finished their turns" — so it cannot fund a seize or a discard this round.
   */
  pending: (f: FactionId): LocationId => `pending:${f}`,
  discard: (): LocationId => 'discard',
} as const
