/**
 * The Steward (Fate 1, Act I): the regent who means to keep the Empire and rule it.
 *
 *   - **Setup** (objective card, setup side): gain Imperial Authority and Dealmakers, and take the
 *     First Regent tile.
 *   - **Objective**, Consolidate Your Imperial Power: the marker starts at 20, 17 or 14 for two,
 *     three or four players. Each time the Steward wins an ambition while First Regent, it
 *     advances 1 for each Power the win paid, the city bonus included.
 *   - **Imperial Authority** (lore): "Bury this if you're an Outlaw." Its holder may tax any city
 *     in a system the Empire controls as if the city were Loyal, ignoring the Presence and Truce
 *     laws, and takes no captive for it.
 *   - **Dealmakers** (Guild, Psionic, cannot be raided): "Bargain (Secure)". The holder chooses a
 *     Court card a rival could secure. The rival secures it, returning the agents they would have
 *     captured. The holder then influences once for each agent the rival had on the card, and
 *     secures once.
 *
 * Its Resolution card is `STEWARD_ACT_ONE.resolve`. It, and the Power a failure costs, are
 * resolved when the act ends (`resolution.ts`). The cards it carries into Act II are in
 * `steward-cards.ts`. Failed, it adds "your" Dealmakers to the Court deck, as the errata reads it:
 * only while the Steward holds the card.
 *
 * This file imports neither `laws.ts` nor `setup.ts`: both import it.
 */

import {
  Continue as C,
  CourtPile,
  DEALMAKERS,
  IMPERIAL_AUTHORITY,
  Location,
  bargainSlots,
  canTake,
  cancelOr,
  contentsOf,
  courtCard,
  hasGuild,
  hasLore,
  move,
  parseFigureId,
  place,
  underWay,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { armisticeAt } from './commonwealth.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, isFirstRegent, isRegent, withCampaignState } from './state.js'

/** Where the objective marker starts, by player count (the clock on the objective card). */
export const STEWARD_OBJECTIVE: Readonly<Record<number, number>> = { 2: 20, 3: 17, 4: 14 }

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Setup step 2C for the Steward: its two cards and the First Regent tile. */
export function setUpSteward(state: GameState, faction: FactionId): GameState {
  const start = STEWARD_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Steward has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Steward: Consolidate Your Imperial Power`,
      `${faction} gained Imperial Authority and Dealmakers`,
      `${faction} became the First Regent`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), IMPERIAL_AUTHORITY] },
    courtCards: place(state.courtCards, [DEALMAKERS], CourtPile.secured(faction)),
  }
  return withCampaignState(next, {
    firstRegent: faction,
    objectives: { ...campaignState(next).objectives, [faction]: start },
  })
}

/**
 * The rules version the Steward's Act I Resolution card is applied from (`RESOLVED_FROM`). A game
 * recorded before it applies nothing, and its card keeps the words it had then, Dealmakers' step
 * among them, so the game replays to the same state.
 */
export const STEWARD_RESOLVED_FROM = 14

/** What a win is worth to the Steward's objective: its Power, while the Steward is First Regent. */
export function stewardAdvance(state: GameState, faction: FactionId, power: number): number {
  return isFirstRegent(state, faction) ? power : 0
}

/** The Steward in Act I: its setup, its objective, and its Resolution card (`f01-04`). */
export const STEWARD_ACT_ONE: FateAct = {
  setUp: (state, faction, then) => ({ state: setUpSteward(state, faction), continue: C.then(then) }),
  onWin: (state, faction, win) => ({ by: stewardAdvance(state, faction, win.power), why: `winning ${win.ambition}` }),
  resolve: (state, faction, completed) =>
    completed
      ? [
          { kind: 'to-court-deck', cards: ['f01-05', 'f01-06', 'f01-07'], named: 'Council Intrigue, Tax Collectors and Hunter Squads' },
          { kind: 'law', id: 'f01-08', on: true, named: 'Imperial Protectors' },
          { kind: 'scrap', cards: ['f01-09', 'f01-10', 'f01-11'], named: 'Empire Falls and the 2 Lesser Regents' },
        ]
      : [
          {
            kind: 'scrap',
            cards: ['f01-05', 'f01-06', 'f01-07', 'f01-08'],
            named: 'Council Intrigue, Tax Collectors, Hunter Squads and Imperial Protectors',
          },
          { kind: 'to-court-deck', cards: ['f01-09', 'f01-10', 'f01-11'], named: 'Empire Falls and the 2 Lesser Regents' },
          hasGuild(state, faction, DEALMAKERS) || state.rulesVersion < STEWARD_RESOLVED_FROM
            ? { kind: 'to-court-deck', cards: [DEALMAKERS], named: 'Dealmakers' }
            : { kind: 'record', text: 'leave Dealmakers where it is, as the Steward no longer holds it' },
        ],
}

// --- Imperial Authority ------------------------------------------------------------------------

/**
 * Does `faction`'s Imperial Authority reach system `s`? "The Empire controls all systems that
 * have any number of fresh Imperial ships", and the card taxes any city the Empire controls.
 */
export function authorityReaches(state: GameState, faction: FactionId, s: SystemId): boolean {
  if (!hasLore(state, faction, IMPERIAL_AUTHORITY)) return false
  return contentsOf(state.figures, Location.system(s)).some((id) => {
    const f = parseFigureId(id)
    return f.color === 'empire' && f.piece === 'Ship' && !state.damaged.includes(id)
  })
}

/**
 * "Bury this if you're an Outlaw." Asked whenever a player's standing may have changed, and
 * whenever the card changes hands: an outlaw who takes it out of the Court buries it at once.
 */
export function buryAuthorityOfOutlaws(state: GameState): GameState {
  let next = state
  for (const faction of state.factions) {
    if (!hasLore(next, faction, IMPERIAL_AUTHORITY) || isRegent(next, faction)) continue
    // The card is in no court pile while a fate's player holds it from setup.
    const known = next.courtCards.at.has(IMPERIAL_AUTHORITY)
    next = {
      ...said(next, `${faction} is an Outlaw: Imperial Authority was buried in the Court deck`),
      lores: { ...next.lores, [faction]: (next.lores[faction] ?? []).filter((id) => id !== IMPERIAL_AUTHORITY) },
      courtCards: known
        ? move(next.courtCards, IMPERIAL_AUTHORITY, CourtPile.deck())
        : place(next.courtCards, [IMPERIAL_AUTHORITY], CourtPile.deck()),
    }
  }
  return next
}

// --- Dealmakers: Bargain -----------------------------------------------------------------------

/** True when `action` takes Dealmakers' Bargain in place of a Secure. */
export function takesBargain(action: Action): boolean {
  return action.type === 'action/guild-alt' && action['alt'] === 'bargain'
}

/** "Choose a Court card that a Rival could secure." */
export function bargainAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const options: Action[] = bargainSlots(state, faction).map(({ slot, rival, agents }) => {
    const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
    return {
      type: 'campaign/bargain',
      faction,
      slot,
      rival,
      then,
      label: `${rival} secures ${courtCard(card).name}, and you influence ${agents} time${agents === 1 ? '' : 's'}`,
    }
  })
  return C.ask(
    faction,
    [...options, cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })],
    'choose a Court card a rival could secure',
  )
}

/**
 * "They secure it but return agents they would capture. You influence once for each agent they
 * had on the card, then you secure once."
 *
 * The rival secures through the rules, whatever the card is, so a Vox card resolves for them and
 * the Council is theirs. Every other player's agents are sent home first, which leaves the rival
 * nothing to capture. An Armistice there has the rival move every agent to other cards before they
 * take the card (`commonwealth.ts`), so they would capture nobody and none goes home.
 */
export function performBargain(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const rival = action['rival'] as FactionId
  const then = action['then'] as Action
  const offered = bargainSlots(state, faction).find((b) => b.slot === slot && b.rival === rival)
  if (offered === undefined) throw new Error(`${rival} could not secure the card in court slot ${slot}`)
  const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!

  let figures = state.figures
  let returned = 0
  const captured = armisticeAt(state, slot) === undefined ? contentsOf(state.figures, Location.court(slot)) : []
  for (const id of captured) {
    const owner = parseFigureId(id).color
    if (owner === rival) continue
    figures = move(figures, id, Location.reserve(owner))
    returned += 1
  }
  const lines = [`${faction} struck a bargain: ${rival} secures ${courtCard(card).name}`]
  if (returned > 0) lines.push(`${returned} agent(s) on it went home instead of being captured`)

  return {
    state: { ...said(state, ...lines), figures },
    // The bargain is struck: the Secure that ends it is no longer a Cancel away from the pip.
    continue: C.then({
      type: 'action/secure',
      faction: rival,
      slot,
      then: { type: 'campaign/bargain-influence', faction, left: offered.agents, then: underWay(then) },
    }),
  }
}

/** The Steward's side of the bargain: one Influence for each agent, then one Secure. */
export function performBargainInfluence(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const left = action['left'] as number
  const then = action['then'] as Action
  const secure: Action = { type: 'action/take', faction, action: 'Secure', then }
  if (left <= 0) {
    // "Then you secure once", if there is anything to secure.
    return { state, continue: C.then(canTake(state, faction, 'Secure', then) ? secure : then) }
  }
  const after: Action = { type: 'campaign/bargain-influence', faction, left: left - 1, then }
  // With no agent to place or nowhere to place one, the influences that are left are skipped.
  if (!canTake(state, faction, 'Influence', after)) {
    return { state, continue: C.then({ ...after, left: 0 }) }
  }
  return { state, continue: C.then({ type: 'action/take', faction, action: 'Influence', then: after }) }
}
