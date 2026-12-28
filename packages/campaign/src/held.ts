/**
 * Every resource of a type a player has, by where it is: for what a final objective or an Act III
 * card has them scrap, wherever it lies (`redeemer.ts`, `economy.ts`).
 *
 * That is their slots; the resources on their cards, spendable or frozen; the Imperial Trust, for
 * the First Regent; and the whole supply, for the holder of that type's Monopoly or Cartel. It is
 * what counts toward their ambitions (`resourcesHad`), token by token.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`.
 */

import {
  CARTELS,
  cartelSupply,
  courtCard,
  hasGuild,
  isResourceToken,
  parseResourceToken,
  slotKeys,
  slotOwner,
  supplyOf,
} from '@arcs/engine'
import type { FactionId, GameState, Resource } from '@arcs/engine'

import { frozenOf } from './edicts.js'
import { wellTokens } from './pacifist.js'
import { hoardTokens } from './pirate.js'

/** Resources of one type in one place: a slot each, or a card's or the supply's all together. */
export interface ResourcesHeld {
  readonly tokens: readonly string[]
  /** Where they are, as a question and the log say it. */
  readonly place: string
  /** What a slot costs to raid, which tells one of their slots from another. */
  readonly keys?: number
}

/**
 * Every `resource` a player has, by where it is. A slot that a city came back to cover in the
 * scoring still has its token, which the player has yet to see to.
 */
export function resourcesHeld(state: GameState, faction: FactionId, resource: Resource): readonly ResourcesHeld[] {
  const isOne = (token: string): boolean => isResourceToken(token) && parseResourceToken(token).resource === resource
  const slots = [...state.resources.at]
    .filter(([token, at]) => isOne(token) && slotOwner(at) === faction && !at.startsWith('released:'))
    .map(([token, at]) => ({ tokens: [token], place: 'their slots', keys: slotKeys(at) }))
    .sort((a, b) => a.keys - b.keys)
  const frozen = frozenOf(state, faction).filter(({ token }) => isOne(token))
  const cards = [...new Set(frozen.map(({ from }) => from))].map((from) => ({
    tokens: frozen.filter((o) => o.from === from).map(({ token }) => token),
    place: `the ${from}`,
  }))
  const spendable = [
    { tokens: hoardTokens(state, faction).filter(isOne), place: 'the Pirate Hoard' },
    { tokens: wellTokens(state, faction).filter(isOne), place: 'the Well of Empathy' },
  ].filter(({ tokens }) => tokens.length > 0)
  const supply = cartelSupply(state, faction, resource) > 0 ? supplyOf(state.resources, resource) : []
  const cartel = CARTELS.find(([, r]) => r === resource)![0]
  return [
    ...slots,
    ...cards,
    ...spendable,
    ...(supply.length === 0
      ? []
      : [{ tokens: supply, place: `the ${hasGuild(state, faction, cartel) ? courtCard(cartel).name : `${resource} Monopoly`}` }]),
  ]
}
