/**
 * The Warden's Act III on the screen (`packages/campaign/src/feudal-courts.ts` and
 * `warden-cards.ts`): a Court token's art, whose Fief it is, what it means for the Court cards on
 * offer, and the ships on Warden's Levy.
 */

import { courtTokenAt, isVassal, lordOf, onWardensLevy, vassalsIn } from '@arcs/campaign'
import { CourtPile, Location, contentsOf, courtCard, courtSlots, parseFigureId } from '@arcs/engine'
import type { Action, FactionId, GameState } from '@arcs/engine'

import { asset } from './assets.js'
import type { TokenArt } from './golems.js'
import { playerName } from './names.js'
import { figureArt } from './theme.js'

export const courtTokenArt = (cluster: number): string => asset(`game-assets/icon/feudal-court-${cluster}.webp`)

const and = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/** A Fief's players, "Red, its Lord, and Yellow and Blue, its Vassals". */
export function fiefWords(state: GameState, cluster: number): string {
  const lord = lordOf(state, cluster)
  const vassals = vassalsIn(state, cluster).map(playerName)
  const lords = lord === undefined ? 'nobody' : `${playerName(lord)}, its Lord`
  if (vassals.length === 0) return lords
  return `${lords}, and ${and(vassals)}, its ${vassals.length === 1 ? 'Vassal' : 'Vassals'}`
}

/** What a Court token on a card means, for the card's tip and its reader. */
export const courtTokenWords = (state: GameState, cluster: number): string =>
  `The Court token of Cluster ${cluster}: only ${fiefWords(state, cluster)}, may influence or secure this card. ` +
  'It may be Ransacked only for a city destroyed in that cluster.'

/**
 * Who leads on a card and whether they may secure it, for its reader. A Court token may keep it
 * from the player with the most agents, and then nobody may. A tie is nobody's but Spirit of
 * Freedom's holder's.
 */
export function leadWords(state: GameState, slot: number, leader: FactionId | undefined): string {
  if (leader === undefined) return 'Tied — nobody may secure this card.'
  const cluster = courtTokenAt(state, slot)
  const open = cluster === undefined || lordOf(state, cluster) === leader || isVassal(state, leader, cluster)
  const on = contentsOf(state.figures, Location.court(slot)).map((id) => parseFigureId(id).color)
  const count = (f: FactionId): number => on.filter((color) => color === f).length
  const tied = state.factions.some((f) => f !== leader && count(f) === count(leader))
  if (open && tied) return `${playerName(leader)} is tied for the most agents, and may secure it with Spirit of Freedom.`
  return open
    ? `${playerName(leader)} leads and may secure it.`
    : `${playerName(leader)} ${tied ? 'may secure a tie with Spirit of Freedom' : 'leads'}, but is neither Lord nor Vassal in Cluster ${cluster}, so nobody may secure it.`
}

/**
 * What the Court tokens change for the player choosing a card: which cards are closed to them, and
 * what a Lord's secure or Ransack gives back.
 */
export function courtTokenNote(state: GameState, faction: FactionId, actions: readonly Action[]): string {
  const type = ['action/influence', 'action/secure', 'action/ransack'].find((t) => actions.some((a) => a.type === t))
  if (type === undefined) return ''
  const named = courtSlots(state.factions.length).flatMap((slot) => {
    const cluster = courtTokenAt(state, slot)
    const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
    return cluster === undefined || card === undefined ? [] : [{ slot, cluster, name: courtCard(card).name }]
  })
  const offered = (slot: number): boolean => actions.some((a) => a['slot'] === slot)
  const notes = named
    .filter(({ slot, cluster }) => !offered(slot) && lordOf(state, cluster) !== faction && !isVassal(state, faction, cluster))
    .filter(() => type !== 'action/ransack')
    .map(({ name, cluster }) => `${name} has the Court token of Cluster ${cluster}, where you are neither Lord nor Vassal, so it is closed to you.`)
  const takes = actions.some((a) => a.type !== 'action/influence')
  const lords = named.filter(({ slot, cluster }) => takes && offered(slot) && lordOf(state, cluster) === faction)
  const returns = lords.map(
    ({ name, cluster }) => `Taking ${name} as Lord of Cluster ${cluster} returns its Court token and your Vassals' agents, and you keep none of those.`,
  )
  return [...notes, ...returns].map((note) => ` ${note}`).join('')
}

/** The ships on Warden's Levy, for its pill: a token for each Vassal's, those damaged apart. */
export function leviedTokens(state: GameState): readonly TokenArt[] {
  const ships = onWardensLevy(state)
  return state.factions.flatMap((color) =>
    [false, true].flatMap((damaged) => {
      const count = ships.filter((id) => parseFigureId(id).color === color && state.damaged.includes(id) === damaged).length
      const src = figureArt(color, 'ship', damaged)
      if (count === 0 || src === null) return []
      return [{ src, label: `${count} ${damaged ? 'damaged ' : ''}${count === 1 ? 'ship' : 'ships'} of ${playerName(color)}'s`, ring: '', count }]
    }),
  )
}
