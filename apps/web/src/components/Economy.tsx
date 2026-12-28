/**
 * The Economy card, by the map (docs/30 section 8.3): the side that is up, which is Closed while
 * the kept Magnate is a Regent and Open while they are an Outlaw. A button under the Empire's,
 * which says what that side does and opens the card (`LawPanel.tsx`). The map's hover says whom
 * Closed Economy keeps from taxing in a system (`SystemTip.tsx`).
 */

import { CAMPAIGN_MODULE, ECONOMY, economyOf } from '@arcs/campaign'
import type { GameState } from '@arcs/engine'

import { LawPanel } from './LawPanel.js'

/** What the side that is up does, in a sentence, or undefined where the law is not in force. */
export function economyNote(state: GameState): string | undefined {
  if (!state.ruleChain.includes(CAMPAIGN_MODULE)) return undefined
  switch (economyOf(state)) {
    case undefined:
      return undefined
    case 'closed':
      return (
        'The Magnate is a Regent, so any other Regent may tax a city in a system the Empire controls, their own too, ' +
        'only with the Monopoly of its type.'
      )
    case 'open':
      return (
        'The Magnate is an Outlaw, so every player may tax their own cities more than once a turn, and the Magnate ' +
        'may tax Rival and Free cities more than once too.'
      )
  }
}

export function EconomyPanel({ state }: { state: GameState }): JSX.Element | null {
  const note = economyNote(state)
  if (note === undefined) return null
  const { id, name } = ECONOMY[economyOf(state)!]
  return <LawPanel id={id} name={name} note={note} kind="Economy" />
}
