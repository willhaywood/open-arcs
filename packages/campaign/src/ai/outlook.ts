/**
 * What the table is worth to a player's fate.
 *
 * The base game's bots price a position in Power: cities, ships, resources, ambitions. None of that
 * knows an objective. But each fate already says what moves its marker (`FateAct`), as functions of
 * the table, so one question covers them all: **if the chapter ended with the table as it is, how
 * far would the marker go?** A choice is then worth what it does to that, beside what it does to
 * the base game's position.
 *
 * It is priced in Power too. A space short at an act's end costs its player 1 Power (campaign
 * rulebook p8), so a space is worth a little more than that. In Act III a final objective wins the
 * campaign, and a grand ambition pays by its chart (docs/30 section 4.6).
 */

import { CardLocation, ambitionStandings, contentsOf, metric, scoreAsOne } from '@arcs/engine'
import type { Ambition, AmbitionPlaces, AmbitionWin, FactionId, GameState } from '@arcs/engine'

import { fateActOf } from '../fate-acts.js'
import { objectiveOf } from '../fates.js'
import { grandPower } from '../grand-tests.js'
import type { Scored } from '../grand-tests.js'
import { CHAPTERS_IN_ACT } from '../state.js'
import type { Act } from '../state.js'
import { campaignAssets, lead, leaning } from './leanings.js'

/** What a space of the marker is worth, in Power. */
const SPACE = 1.2
/** The same for a final objective, which wins the campaign. */
const FINAL_SPACE = 2
/** What completing an objective is worth beside its spaces: the kept fate, or the campaign. */
const COMPLETE = 4
const FINAL_COMPLETE = 25
/** How much of what stands at one chapter's end is still there at the next. */
const STANDS = 0.35

/** The ambitions that have a marker, each once. */
export const declaredAmbitions = (table: GameState): readonly Ambition[] => [...new Set(table.declared.map((d) => d.ambition))]

/** How the chapter would come out, were it scored now. */
export function scoredNow(table: GameState): Scored {
  const ambitionWins: AmbitionWin[] = []
  const ambitionPlaces: AmbitionPlaces[] = []
  for (const ambition of declaredAmbitions(table)) {
    const asOne = scoreAsOne(table, ambition)
    if (asOne !== undefined) {
      if (asOne.ownWin !== undefined) ambitionWins.push({ faction: asOne.ownWin, ambition, power: asOne.paid[asOne.ownWin] ?? 0 })
      ambitionPlaces.push({ ambition, first: undefined, tied: asOne.tied, second: undefined })
      continue
    }
    const standings = ambitionStandings(table, ambition)
    const at = (place: 'first' | 'tied' | 'second'): readonly FactionId[] =>
      standings.flatMap((s) => (s.place === place && s.faction !== null ? [s.faction] : []))
    const [first] = at('first')
    if (first !== undefined) {
      ambitionWins.push({ faction: first, ambition, power: standings.find((s) => s.faction === first)!.power })
    }
    ambitionPlaces.push({ ambition, first, tied: at('tied'), second: at('second')[0] })
  }
  return { ambitionWins, ambitionPlaces }
}

/**
 * How likely a player who leads an ambition by `margin` is to win it. A lead of one may be lost and
 * a tie may be broken, so the pull is there before the lead is.
 */
function chance(margin: number): number {
  if (margin >= 2) return 0.9
  if (margin === 1) return 0.75
  if (margin === 0) return 0.35
  return margin === -1 ? 0.2 : margin === -2 ? 0.08 : 0
}

/** What an ambition nobody has declared is worth beside one somebody has: it may never be. */
const UNDECLARED = 0.25

/** How far the marker would go for ambitions won, each by how likely the win is. */
function fromWins(table: GameState, faction: FactionId): number {
  const onWin = fateActOf(table, faction)?.onWin
  if (onWin === undefined) return 0
  const open = Math.max(0, ...table.ambitionable.map((m) => m.high))
  return table.ambitions.reduce((by, ambition) => {
    const placed = table.declared.filter((d) => d.ambition === ambition).reduce((n, d) => n + d.marker.high, 0)
    const odds = metric(table, faction, ambition) === 0 ? 0 : chance(lead(table, faction, ambition)) * (placed > 0 ? 1 : UNDECLARED)
    return odds === 0 ? by : by + odds * (onWin(table, faction, { faction, ambition, power: placed || open })?.by ?? 0)
  }, 0)
}

/** How far the marker would go for the chapter's end, were the table then as it is. */
export function spacesNow(table: GameState, faction: FactionId): number {
  const act = fateActOf(table, faction)
  if (act === undefined || objectiveOf(table, faction) === undefined) return 0
  const standing = (act.beforeScoring?.(table, faction)?.by ?? 0) + (act.onChapterEnd?.(table, faction)?.by ?? 0)
  const scored = act.atScoring?.(table, faction, scoredNow(table))?.by ?? 0
  // What stands on the map pays again at each later chapter's end, if it still stands.
  const later = Math.max(0, CHAPTERS_IN_ACT[table.act as Act] - table.chapter)
  return fromWins(table, faction) + standing + scored + STANDS * later * standing
}

/**
 * What a player's grand ambitions would pay, were the chapter scored now. Half of one that is
 * chosen.
 */
function grandNow(table: GameState, faction: FactionId): number {
  const grand = table.act === 3 ? fateActOf(table, faction)?.grandAmbitions : undefined
  if (grand === undefined) return 0
  const now = scoredNow(table)
  return grandPower(Math.max(table.chapter, 1), grand.filter((g) => g.fulfilled(table, faction, now).met).length)
}

/**
 * How much of what the table is worth now will still be there as the chapter ends: half with every
 * card yet to play, all of it with none.
 */
function settled(table: GameState, hand: number): number {
  const dealt = 6
  return 1 - 0.5 * Math.min(1, hand / dealt)
}

/** What the table is worth to a player's fate, in Power. Only differences mean anything. */
export function fateWorth(table: GameState, faction: FactionId): number {
  const at = objectiveOf(table, faction)
  const sure = settled(table, contentsOf(table.cards, CardLocation.hand(faction)).length)
  const assets = grandNow(table, faction) * sure + campaignAssets(table, faction)
  if (at === undefined) return assets
  const [space, complete] = table.act === 3 ? [FINAL_SPACE, FINAL_COMPLETE] : [SPACE, COMPLETE]
  if (at === 0) return complete + assets
  const spaces = Math.min(at, spacesNow(table, faction))
  return assets + space * (leaning(table, faction) - at) + sure * (spaces * space + (spaces >= at ? complete : 0))
}
