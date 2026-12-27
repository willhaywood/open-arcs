/**
 * The Advocate kept for Act III (Fate 4), and Guild Supremacy (docs/30 section 8.4). The cards
 * their Act II Resolution card carries here are in `guildmasters.ts`.
 *
 *   - **Setup** (objective card, `f04-23`): gain Guild Loyalty, and add Guild Supremacy (`f04-25`)
 *     to the rules booklet. The second copy, `f04-26`, is a reminder to lie by the ambition boxes,
 *     and the same card.
 *   - **Grand ambitions** (`grand-ambitions.ts`): more different suits among their Guild cards than
 *     the chapter's number, and Guild cards more than half of the Court.
 *   - **Guild Loyalty** (lore, `f04-24`): its holder discards no Guild cards when they Provoke
 *     Outrage (`provokeOutrage` in the engine).
 *   - **Guild Supremacy** (law): when scoring, Guild cards count twice.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 8.4 settles:
 *
 *   - **Guild cards they have** are those in their play area, protected ones too. One attached to a
 *     Court card is nobody's.
 *   - **The Court** is every card in it: the Imperial Council, the card in each slot, and every
 *     card attached to one, of any kind. The card's example has 6, which need 4.
 *   - **Guild Supremacy is in every count for an ambition**, for every player, at any time one is
 *     made: scoring, who is winning, and the Commonwealth's Members as one player (`metric` in the
 *     engine). It is in no other count of Guild cards, these two included.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { ADVOCATE_GUILD_LOYALTY, Continue as C, CourtPile, attachedCards, contentsOf, courtCard, courtSlots, securedCards } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'

/** The law, by its card. */
export const GUILD_SUPREMACY = 'f04-25'

/** The Imperial Council's slot. `court.ts` names it too, and imports files that import this one. */
const COUNCIL = 0

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const isGuild = (id: string): boolean => courtCard(id).kind === 'guild'

/** For the `guildsCountTwice` hook: "When scoring, Guild cards count twice." */
export const guildSupremacy = (state: GameState): boolean => lawInForce(state, GUILD_SUPREMACY)

function setUpAdvocate(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { laws } = campaignState(state)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Advocate: Consolidate Guild Supremacy`,
      `${faction} gained Guild Loyalty`,
      'Guild Supremacy was added to the rules booklet: when scoring, Guild cards count twice',
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), ADVOCATE_GUILD_LOYALTY] },
  }
  return {
    state: withCampaignState(next, { laws: [...(laws ?? []), GUILD_SUPREMACY] }),
    continue: C.then(then),
  }
}

/** The different suits among `faction`'s Guild cards. */
export const guildSuits = (state: GameState, faction: FactionId): number =>
  new Set(securedCards(state, faction).filter(isGuild).map((id) => courtCard(id).suit)).size

/** The cards in the Court, attached ones too, and how many of them are Guild cards. */
export function guildsInCourt(state: GameState): { readonly guilds: number; readonly cards: number } {
  const cards = [COUNCIL, ...courtSlots(state.factions.length)].flatMap((slot) => [
    ...contentsOf(state.courtCards, CourtPile.slot(slot)),
    ...attachedCards(state, slot),
  ])
  return { guilds: cards.filter(isGuild).length, cards: cards.length }
}

/** The Advocate in Act III: its setup and its two grand ambitions. */
export const ADVOCATE_ACT_THREE: FateAct = {
  setUp: setUpAdvocate,
  grandAmbitions: [
    {
      asks: "More different suits among their Guild cards than the chapter's number",
      fulfilled: (table, faction) => {
        const suits = guildSuits(table, faction)
        return { met: suits > table.chapter, why: `${count(suits, 'suit')} of Guild card to the chapter's ${table.chapter}` }
      },
    },
    {
      asks: 'Guild cards more than half of the Court',
      fulfilled: (table) => {
        const { guilds, cards } = guildsInCourt(table)
        return { met: guilds * 2 > cards, why: `${count(guilds, 'Guild card')} of the Court's ${cards}` }
      },
    },
  ],
}
