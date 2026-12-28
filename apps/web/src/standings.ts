/**
 * Who is winning each ambition, as the flags beside the ambition track draw it (docs/10 section
 * 2c): every count there is, the most first, with the place it would take and what that would pay
 * if the chapter were scored now.
 *
 * The places and the Power are the engine's own (`ambitionStandings`, and `scoreAsOne` where the
 * Commonwealth is scored as one player), which are what the scoring pays by. Nothing in it is
 * hidden from anyone: Resources, Guild cards, Trophies and Captives are all on the table.
 */

import { warProfiteering } from '@arcs/campaign'
import { ambitionBonuses, ambitionStandings, metric, phantomHolding, scoreAsOne } from '@arcs/engine'
import type { Ambition, FactionId, GameState } from '@arcs/engine'

import { playerName } from './names.js'
import { colorOf, textOn } from './theme.js'

/** One count toward an ambition. */
export interface StandingRow {
  /** A player, the group scored as one player, or the out-of-play resources of two players. */
  readonly who: FactionId | 'group' | 'phantom'
  readonly name: string
  readonly value: number
  /** Whether it is first with nobody level, whether it takes any place, or neither. */
  readonly rank: 'first' | 'placed' | 'none'
  /** Its place, in words. */
  readonly says: string
  /** What the place would pay, for the screen: "+9". Undefined for an ambition not declared. */
  readonly pays: string | undefined
}

export interface AmbitionStanding {
  readonly ambition: Ambition
  readonly declared: boolean
  readonly rows: readonly StandingRow[]
  /** What else there is to know, a sentence to each. */
  readonly notes: readonly string[]
}

const COUNTS: Readonly<Record<Ambition, string>> = {
  Tycoon: 'Material and Fuel, Guild cards included',
  Tyrant: 'Captives',
  Warlord: 'Trophies',
  Keeper: 'Relics, Guild cards included',
  Empath: 'Psionics, Guild cards included',
  Edenguard: 'the Material and Fuel planets a player controls',
  Blightkin: 'the systems with fresh Blight a player controls',
}

const upper = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
const named = (f: FactionId): string => upper(playerName(f))

/** The out-of-play resources, and the Commonwealth as one player, are nobody's color. */
const NOBODY = '#6b6350'
const GROUP = '#5d8f95'

/** A count's color, and the color of the number on it. */
export function chipColors(who: StandingRow['who']): { readonly background: string; readonly color: string } {
  if (who === 'phantom') return { background: NOBODY, color: '#fff' }
  if (who === 'group') return { background: GROUP, color: '#fff' }
  return { background: colorOf(who), color: textOn(who) }
}

/** How `ambition` stands, or undefined where nobody counts anything toward it. */
export function standingOf(state: GameState, ambition: Ambition): AmbitionStanding | undefined {
  const declared = state.declared.some((d) => d.ambition === ambition)
  const { rows, notes } = asOneRows(state, ambition, declared) ?? aloneRows(state, ambition, declared)
  if (rows.length === 0) return undefined
  const counts = ambition === 'Warlord' && warProfiteering(state) ? 'Trophies and Weapons, Guild cards included' : COUNTS[ambition]
  return {
    ambition,
    declared,
    rows,
    notes: [
      ...notes,
      ...(declared ? ambitionBonuses(state, ambition) : []).map((b) => `${named(b.faction)} gains ${b.power} more, for ${b.why}.`),
      `Counts ${counts}.`,
    ],
  }
}

type Rows = Pick<AmbitionStanding, 'rows' | 'notes'>

/** Every player ranked alone. */
function aloneRows(state: GameState, ambition: Ambition, declared: boolean): Rows {
  const standings = ambitionStandings(state, ambition)
  return {
    rows: standings.map(({ faction, value, place, power, cities, less }): StandingRow => {
      const at = place === undefined ? 'no place' : place === 'tied' ? 'tied for first' : place
      // Nothing to say of the Power: it is not declared, or this count could take none of it.
      const silent = !declared || faction === null || place === undefined
      const how = silent
        ? ''
        : power === 0 && less !== undefined
          ? ', but takes no Power'
          : place === 'tied' || less !== undefined
            ? ', paid as second'
            : cities > 0
              ? `, with ${cities} for cities`
              : ''
      return {
        who: faction ?? 'phantom',
        name: faction === null ? 'Out of play' : named(faction),
        value,
        rank: place === 'first' ? 'first' : place === undefined ? 'none' : 'placed',
        says: `${at}${how}`,
        pays: silent ? undefined : `+${power}`,
      }
    }),
    notes: standings.some((s) => s.faction === null)
      ? ["The out-of-play resources count as a third player's, and are never paid (rulebook p19)."]
      : [],
  }
}

/** The Commonwealth's Members ranked as one player, where its marker is. Only an untied first pays. */
function asOneRows(state: GameState, ambition: Ambition, declared: boolean): Rows | undefined {
  const score = scoreAsOne(state, ambition)
  if (score === undefined) return undefined
  const { name, members, total, first, paid } = score
  const phantom = phantomHolding(state, ambition)
  const counts = [
    { who: 'group' as const, name, value: total },
    ...state.factions
      .filter((f) => !members.includes(f))
      .map((f) => ({ who: f, name: named(f), value: metric(state, f, ambition) })),
    { who: 'phantom' as const, name: 'Out of play', value: phantom },
  ]
    .filter((c) => c.value > 0)
    .sort((a, b) => b.value - a.value)
  const max = counts[0]?.value
  const unpaid = members.filter((f) => first === 'group' && paid[f] === 0)
  const rows = counts.map((c): StandingRow => {
    if (c.value !== max) return { ...c, rank: 'none', says: 'no place', pays: undefined }
    if (first === 'tied') return { ...c, rank: 'placed', says: 'tied for first, which pays no one', pays: undefined }
    const got = c.who === 'phantom' ? undefined : c.who === 'group' ? Math.max(...members.map((f) => paid[f] ?? 0)) : paid[c.who]
    return {
      ...c,
      rank: 'first',
      says: c.who === 'group' ? 'first, split evenly' : c.who === 'phantom' ? 'first' : `first, against the ${name}`,
      pays: !declared || got === undefined ? undefined : c.who === 'group' ? `+${got} each` : `+${got}`,
    }
  })
  return {
    rows,
    notes: [
      `The ${name} counts as one player${members.length === 0 ? ', with no Members' : `: ${members.map((f) => `${named(f)} ${metric(state, f, ambition)}`).join(', ')}`}. Only an untied first place pays.`,
      ...unpaid.map((f) => `${named(f)} takes no Power from it.`),
    ],
  }
}

/** The whole of a standing in plain text: a touch screen's tip, and what a screen reader is told. */
export function standingText({ ambition, declared, rows, notes }: AmbitionStanding): string {
  return [
    `${ambition}, ${declared ? 'if scored now' : 'not declared'}`,
    ...rows.map((r) => `${r.name} ${r.value}: ${r.says}${r.pays === undefined ? '' : ` (${r.pays})`}`),
    ...notes,
  ].join('\n')
}
