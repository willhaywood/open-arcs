/**
 * What to call each player on screen: the name they chose, or their color (docs/10, "Names").
 *
 * Names are display only. The engine writes its log, prompts and option labels with colors, and
 * the journal, the rules and every save go by color too, so nothing here may reach them. A name is
 * put in where text is drawn, and once: `named` twice over would find a color inside a name.
 *
 * The names showing are held in this module, as the palette is in `theme.ts`, because nearly every
 * component prints a player. The store sets them (`showNames`), and `App` redraws when they change
 * (`useNames`). Code that reads the text it is given, such as `chapter-report.ts`, is given the
 * engine's own.
 */

import { TWISTED_PASSAGE } from '@arcs/engine'
import type { Action, Continue, FactionId, NewGameOptions, SystemId } from '@arcs/engine'
import { NAME_MAX, cleanName, isTaken } from '@arcs/server'

/** The seats that have a name. */
export type PlayerNames = Readonly<Partial<Record<FactionId, string>>>

/**
 * The names for these seats out of `raw`, which came from a form, a save file or the server:
 * cleaned, cut to length, and without one that repeats another seat's name or color.
 */
export function cleanNames(raw: unknown, factions: readonly FactionId[]): PlayerNames {
  if (typeof raw !== 'object' || raw === null) return {}
  let names: PlayerNames = {}
  for (const f of factions) {
    const value = (raw as Record<string, unknown>)[f]
    if (typeof value !== 'string') continue
    const name = [...cleanName(value)].slice(0, NAME_MAX).join('').trim()
    if (name !== '' && !isTaken(name, f, factions, names as Record<string, string>)) names = { ...names, [f]: name }
  }
  return names
}

/** The first seat whose typed name another seat already has, or has as its color. */
export function repeatedName(typed: PlayerNames, seats: readonly FactionId[]): FactionId | undefined {
  const kept = Object.fromEntries(seats.map((f) => [f, cleanName(typed[f] ?? '')]))
  return seats.find((f, i) => {
    const before = Object.fromEntries(seats.slice(0, i).map((s) => [s, kept[s]!]))
    return kept[f] !== '' && isTaken(kept[f]!, f, seats, before)
  })
}

/** `options` with these names, and without the field at all when nobody has one. */
export function withNames(options: NewGameOptions, names: PlayerNames): NewGameOptions {
  const { names: _old, ...rest } = options
  return Object.keys(names).length === 0 ? rest : { ...rest, names }
}

let shown: PlayerNames = {}

/** Show the names in these options, or colors alone for `null`. The same names keep one object. */
export function showNames(options: Pick<NewGameOptions, 'factions' | 'names'> | null): void {
  const next = options === null ? {} : cleanNames(options.names, options.factions)
  if (JSON.stringify(next) !== JSON.stringify(shown)) shown = next
}

export const shownNames = (): PlayerNames => shown

/** What to call a player: "Alex", or "red". Any other color comes back as it is. */
export function playerName(color: string): string {
  return shown[color as FactionId] ?? color
}

/**
 * What to call a system: its label on the map, or the map's center, which has none, by its name.
 */
export const systemName = (id: SystemId): string => (id === TWISTED_PASSAGE ? 'the Twisted Passage' : id)

const PASSAGE = new RegExp(TWISTED_PASSAGE, 'g')

/**
 * The engine's text with the map's center by its name, for a surface that draws players as chips.
 */
export const withPlaces = (text: string): string => text.replace(PASSAGE, systemName(TWISTED_PASSAGE))

/*
 * A color where the engine writes one, with what decides how a name reads there: the article or the
 * number before it, and the piece after it. The engine writes a player's color in lowercase and
 * nothing else that way, so a whole lowercase word is always a player.
 */
const COLORS =
  /\b(?:(an?|the|\d+) )?(red|yellow|blue|white)\b(?: ((?:(?:[Ss]hip|[Ss]tarport|[Aa]gent|[Cc]aptive|[Pp]iece|[Bb]uilding|Banner|Bunker)s?|[Cc]ity|[Cc]ities|[Tt]rophy|Flagship|Witness|Pilgrim)\b))?/g

/**
 * The engine's text with each named player's name in place of their color. A color before a piece
 * says whose it is: "a red ship" is "Alex's ship", and "2 red ships" is "2 ships of Alex's". And
 * the map's center by its name (`systemName`), whoever is playing.
 */
export function named(raw: string): string {
  const text = withPlaces(raw)
  if (Object.keys(shown).length === 0) return text
  return text.replace(COLORS, (all: string, before: string | undefined, color: FactionId, piece: string | undefined) => {
    const name = shown[color]
    if (name === undefined) return all
    if (piece === undefined) return `${before === undefined ? '' : `${before} `}${name}`
    return before !== undefined && /\d/.test(before) ? `${before} ${piece} of ${name}'s` : `${name}'s ${piece}`
  })
}

/** Whether a question names the map's center, which only a game with a gate broken does. */
const tellsOfPassage = (cont: Continue): boolean =>
  cont.kind === 'ask' && [cont.prompt, ...cont.actions.map((a) => a['label'])].some((s) => String(s).includes(TWISTED_PASSAGE))

/**
 * What the engine is asking, in names: its prompt, its options' labels, and why a game ended.
 *
 * Every surface draws from this, so none has to name a label itself. An action still goes back to
 * the engine as it was offered: a label is for reading and is never journaled (`encodeAction`).
 */
export function namedAsk(cont: Continue): Continue {
  if (Object.keys(shown).length === 0 && !tellsOfPassage(cont)) return cont
  if (cont.kind === 'gameOver') return { ...cont, reason: named(cont.reason) }
  if (cont.kind !== 'ask') return cont
  return {
    ...cont,
    ...(cont.prompt === undefined ? {} : { prompt: named(cont.prompt) }),
    actions: cont.actions.map((a): Action => (typeof a['label'] === 'string' ? { ...a, label: named(a['label']) } : a)),
  }
}
