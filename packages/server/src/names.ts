/**
 * Player names: what one may be, for the server that keeps them and the client that shows them.
 *
 * A name replaces a seat's color on screen and nowhere else (docs/17 section 7b). The journal, the
 * rules and the seats go by color, so a name can change at any point in a game and a replay is the
 * same with or without one.
 *
 * The client imports this file through the package, so a name it accepts is one the server does.
 */

/** The longest name, counted in characters rather than in UTF-16 units, so an emoji is one. */
export const NAME_MAX = 16

/** Seats that have a name, by color. A seat with none goes by its color. */
export type Names = Readonly<Record<string, string>>

/**
 * A name as it is kept: one space between words, none at the ends, and nothing invisible. The
 * invisible characters go because one of them can turn the text around it back to front, on every
 * screen the name is shown on.
 */
export function cleanName(raw: string): string {
  return raw
    .normalize('NFC')
    .replace(/[\p{Cf}\p{Cs}]/gu, '')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
}

export const isTooLong = (name: string): boolean => [...name].length > NAME_MAX

/**
 * Whether another seat already goes by `name`, as its name or as its color. Capitals do not count:
 * "Sam" and "sam" are one name to a table reading the log.
 */
export function isTaken(name: string, faction: string, factions: readonly string[], names: Names): boolean {
  const same = name.toLowerCase()
  return (
    factions.some((f) => f !== faction && f.toLowerCase() === same) ||
    Object.entries(names).some(([f, n]) => f !== faction && n.toLowerCase() === same)
  )
}

/**
 * The names a game is created with, cleaned, or `undefined` if they are not names for these seats.
 * A blank one is a seat with no name.
 */
export function namesFor(raw: unknown, factions: readonly string[]): Names | undefined {
  if (raw === undefined) return {}
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined
  let names: Names = {}
  for (const [faction, value] of Object.entries(raw)) {
    if (!factions.includes(faction) || typeof value !== 'string') return undefined
    const name = cleanName(value)
    if (name === '') continue
    if (isTooLong(name) || isTaken(name, faction, factions, names)) return undefined
    names = { ...names, [faction]: name }
  }
  return names
}
