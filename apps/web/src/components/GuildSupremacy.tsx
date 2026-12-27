/**
 * Guild Supremacy's reminder card, by the ambition boxes (docs/30 section 8.4).
 *
 * The kept Advocate's set prints the law twice: one for the rules booklet, which the Empire sheet
 * is, and one to lie by the ambition boxes. This is the second: a button under them, which says
 * what a Guild card counts for and opens the card (`LawPanel.tsx`).
 */

import { CAMPAIGN_MODULE, GUILD_SUPREMACY, guildSupremacy, warProfiteering } from '@arcs/campaign'
import type { GameState } from '@arcs/engine'

import { LawPanel } from './LawPanel.js'

/** What a Guild card counts for now, in a sentence, or undefined where the law is not in force. */
export function guildSupremacyNote(state: GameState): string | undefined {
  if (!state.ruleChain.includes(CAMPAIGN_MODULE) || !guildSupremacy(state)) return undefined
  const warlord = warProfiteering(state) ? ', Weapon to Warlord' : ''
  return `Every player's Guild cards count as 2 toward an ambition: Material and Fuel to Tycoon, Relic to Keeper, Psionic to Empath${warlord}.`
}

export function GuildSupremacyPanel({ state }: { state: GameState }): JSX.Element | null {
  const note = guildSupremacyNote(state)
  return note === undefined ? null : <LawPanel id={GUILD_SUPREMACY} name="Guild Supremacy" note={note} />
}
