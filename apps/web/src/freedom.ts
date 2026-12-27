/**
 * The Founder's Act III on the screen (`packages/campaign/src/freedom-for-all.ts`): what Incite
 * Revolt would destroy in each system on offer, whom Spirit of Freedom lets its holder be tied
 * with, and which of the two edicts an Armistice is attached by.
 */

import { MASS_CALL_FOR_ARMISTICE, edictInForce, isMember, revoltAt } from '@arcs/campaign'
import { SPIRIT_OF_FREEDOM, hasLore, parseFigureId } from '@arcs/engine'
import type { Action, FactionId, GameState, SystemId } from '@arcs/engine'

import { playerName } from './names.js'
import { piecesName } from './theme.js'

const and = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/**
 * What Incite Revolt would destroy in `system`, and whose damaged ships there it cannot harm:
 * "2 of Alex's ships and 1 Imperial ship (blue's are spared)".
 */
export function revoltWords(state: GameState, faction: FactionId, system: SystemId): string {
  const { doomed, spared } = revoltAt(state, faction, system) ?? { doomed: [], spared: [] }
  const colors = doomed.map((id) => parseFigureId(id).color)
  const safe = spared.map((color) => (color === 'empire' ? 'the Empire' : playerName(color as FactionId)))
  const lost = and(
    [...state.factions, 'empire'].flatMap((color) => {
      const n = colors.filter((c) => c === color).length
      if (n === 0) return []
      const ships = piecesName(color, 'ships')
      // A named player's are "Alex's ships", and an unnamed one's "yellow ships".
      if (ships.endsWith("'s ships")) return [`${n} of ${ships}`]
      return [`${n} ${n === 1 ? ships.slice(0, -1) : ships}`]
    }),
  )
  return safe.length === 0 ? lost : `${lost} (${and(safe.map((name) => `${name}'s`))} are spared)`
}

/** Each system Incite Revolt is offered at, with what it would destroy there. */
export const revoltsOffered = (state: GameState, actions: readonly Action[]): ReadonlyMap<SystemId, string> =>
  new Map(
    actions
      .filter((a) => a.type === 'campaign/revolt')
      .map((a) => [a['system'] as SystemId, revoltWords(state, a['faction'] as FactionId, a['system'] as SystemId)] as const),
  )

/** The map's hint while Incite Revolt is on offer, with where it would provoke Outrage. */
export function revoltHint(revolts: ReadonlyMap<SystemId, string>, outrageIn: readonly SystemId[]): string {
  const [only, second] = [...revolts]
  const what =
    only !== undefined && second === undefined
      ? `click ${only[0]} to destroy ${only[1]}`
      : 'click a system to destroy every damaged ship but yours'
  return `Incite Revolt — ${what}${outrageIn.length === 0 ? '' : `. Outrage in ${outrageIn.join(', ')}`}`
}

/** What Spirit of Freedom changes for its holder as they choose a card to influence or secure. */
export function spiritNote(state: GameState, faction: FactionId, actions: readonly Action[]): string {
  if (!hasLore(state, faction, SPIRIT_OF_FREEDOM)) return ''
  if (!actions.some((a) => a.type === 'action/influence' || a.type === 'action/secure')) return ''
  const outside = state.factions.filter((f) => f !== faction && !isMember(state, f)).map(playerName)
  return outside.length === 0
    ? ' Spirit of Freedom has no use now: every Rival is a Member of the Commonwealth.'
    : ` With Spirit of Freedom you may secure a card you are tied on with ${outside.join(' or ')}.`
}

/** The edict an Armistice is attached by now. */
export const callForArmisticeTitle = (state: GameState): string =>
  edictInForce(state, MASS_CALL_FOR_ARMISTICE) ? 'Mass Call for Armistice' : 'Call for Armistice'
