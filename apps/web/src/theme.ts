import type { ColorId, FactionId } from '@arcs/engine'
import { asset } from './assets.js'
import { playerName, shownNames } from './names.js'

export const FACTION_COLOR: Record<string, string> = {
  red: '#d94b3f',
  yellow: '#e0a92e',
  blue: '#3f7fd9',
  white: '#e8e8ea',
  empire: '#8a6bd6',
  blights: '#5b8a44',
  free: '#8a8f98',
}

export function colorOf(color: ColorId | string): string {
  return FACTION_COLOR[color] ?? '#8a8f98'
}

/*
 * What to call a color on screen. A player goes by their name, or by their color without one; the
 * campaign's other three are not colors to anyone at the table, and "blights ships" is not a thing.
 */
const COLOR_NAME: Record<string, string> = {
  empire: 'the Empire',
  blights: 'the Blight',
  free: 'the Free States',
}

export function colorName(color: ColorId | string): string {
  return COLOR_NAME[color] ?? playerName(color)
}

/** A color's pieces, in a sentence: "red ships", "Alex's ships", "Imperial ships", "the Blight". */
export function piecesName(color: ColorId | string, kind: 'ships' | 'buildings' | 'force'): string {
  if (color === 'blights') return 'the Blight'
  if (color === 'empire') return `Imperial ${kind}`
  if (color === 'free') return `Free ${kind}`
  const name = shownNames()[color as FactionId]
  return name === undefined ? `${color} ${kind}` : `${name}'s ${kind}`
}

/**
 * The tip of what a city covers on a player's board. It names them, as the boards are everybody's to
 * read: "Covered by one of Alex's cities — 2 more must be built to open this slot".
 */
export function coveredTip(faction: string, more: number, opens: string): string {
  return `Covered by one of ${playerName(faction)}'s cities — ${more} more must be built to ${opens}`
}

/**
 * A number for the screen, with a true minus sign: "−13", not "-13". Campaign Power can go below
 * 0, and the losses that take it there are already printed "−13 power".
 */
export function numberText(n: number): string {
  return n < 0 ? `−${-n}` : String(n)
}

/** Readable text color against a faction swatch. */
export function textOn(color: ColorId | string): string {
  return color === 'white' ? '#111' : '#fff'
}

/** Asset filename prefix for a color's component art (`figure/<prefix>-city.webp`). */
const COLOR_LETTER: Record<string, string> = {
  red: 'r',
  yellow: 'y',
  blue: 'b',
  white: 'w',
  free: 'free',
  empire: 'imperial',
}

export function figureArt(color: string, piece: string, damaged = false): string | null {
  // The Blight is one token rather than one per color, so its art carries no color prefix. So is
  // the Hegemon's Banner, a token of its Fate Set, whatever color the Hegemon plays, and so are the
  // Survivalist's Bunker, and the Pacifist's Witness and the Pathfinder's Pilgrim, which are never
  // damaged.
  if (['blight', 'banner', 'bunker', 'witness', 'pilgrim'].includes(piece)) {
    return asset(`game-assets/figure/${piece}${damaged ? '-damaged' : ''}.webp`)
  }
  const letter = COLOR_LETTER[color]
  if (letter === undefined) return null
  return asset(`game-assets/figure/${letter}-${piece}${damaged ? '-damaged' : ''}.webp`)
}

/** Campaign: a city with a Seat above it, one piece of art for each player's color (`warden.ts`). */
export const SEAT_ART = 'city-seat'

/* The resource abbreviation and color tables that lived here were only ever read by the
   status panel. The player boards use the real token art instead, so both are gone. */
