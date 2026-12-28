/**
 * Empathy for All's reminder card, by the map (docs/30 section 7.6).
 *
 * The kept Pacifist's set prints the law twice: one for the rules booklet, which the Empire sheet
 * is, and one to lie by the map. This is the second: a button under the Empire's, which says what
 * the law does and opens the card (`LawPanel.tsx`). The map's hover says whom it binds in each
 * system (`SystemTip.tsx`), and a battle's window warns of it as the dice are gathered.
 */

import { CAMPAIGN_MODULE, EMPATHY_FOR_ALL, campaignState } from '@arcs/campaign'
import type { GameState } from '@arcs/engine'

import { LawPanel } from './LawPanel.js'

/** What the law does, in a sentence, or undefined where it is not in force. */
export function empathyNote(state: GameState): string | undefined {
  if (!state.ruleChain.includes(CAMPAIGN_MODULE) || campaignState(state).laws?.includes(EMPATHY_FOR_ALL) !== true) return undefined
  return 'A player who battles, hits, damages or destroys anything at a planet provokes Outrage of its type, if they have a resource of that type.'
}

export function EmpathyPanel({ state }: { state: GameState }): JSX.Element | null {
  const note = empathyNote(state)
  return note === undefined ? null : <LawPanel id={EMPATHY_FOR_ALL} name="Empathy for All" note={note} />
}
