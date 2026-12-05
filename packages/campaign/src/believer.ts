/**
 * The Believer, the eighth fate (Fate Set 8, Act I).
 *
 * Its cards, as built so far:
 *   - **The objective, Spread the Good Word.** The marker starts at 10, 9 or 8 for two, three or
 *     four players. What moves it is not built yet.
 *   - **Faithful Disciples** (Guild). Its extra action pip is not built yet.
 *   - **Spreading the Faith** (ability), Teach in place of an Influence: attach the top card of
 *     the Faithful stack to a Guild card in the Court whose suit matches a planet with one of the
 *     Believer's cities. If you do, scrap the bottom action card of the action discard pile that
 *     is not an Event card.
 *   - **The nine Faithful action cards**, stacked with the 1 at the bottom and the 9 on top.
 *   - **Faithful Cards** (law): a new suit, played on its Zeal side or its Wisdom side. Securing
 *     one from the Court draws it into your hand (`drawCourtCard` in the engine).
 *   - **Pluralistic Faith** (law): leading a Faithful card may declare any ambition, as a 7 does.
 *
 * Rulings and readings, each in docs/23 section 27:
 *   - Teach attaches first and scraps only if it attached (the official errata). A Court card
 *     takes one attached card, so a Guild card with one already is no target.
 *   - The stack is not a Court card: it waits in a pile of its own until Teach takes from it.
 *   - A Faithful card that leaves the Court for a hand is an action card from then on. It goes
 *     where action cards go and is shuffled into the action deck at a chapter's start.
 *   - A scrapped action card leaves the game: the action deck is built without it from then on.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `events.ts` or `module.ts`: they
 * import it.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  FAITHFUL_CARDS,
  FAITHFUL_DISCIPLES,
  Location,
  attachedTo,
  cardId,
  contentsOf,
  courtCard,
  isFaithfulCard,
  move,
  parseFigureId,
  place,
  register,
  slotsInCourt,
  system,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players. */
export const BELIEVER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 10, 3: 9, 4: 8 }

/** The Faithful cards not yet taught, in the Court cards' tracker. Its first card is its top. */
export const FAITHFUL_STACK = 'believer:stack'

/** Action cards scrapped from the game, in the action cards' tracker. */
export const ACTION_SCRAP = 'campaign:scrap'

/** The nine Faithful cards, the 9 on top of the stack and the 1 at the bottom. */
export const FAITHFUL_IDS: readonly string[] = [...FAITHFUL_CARDS].reverse().map(cardId)

/** The Event cards' ids (`events.ts`, which imports this file). */
const EVENT = /^Event-/

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

export function believer(state: GameState): FactionId | undefined {
  const fates = campaignState(state).fates
  return state.factions.find((f) => fates[f] === 'believer')
}

// --- setup ---------------------------------------------------------------------------------------

/**
 * Setup step 2C for the Believer: Faithful Disciples and Spreading the Faith, the nine Faithful
 * cards stacked in order, and the two laws, which are in force while the Believer plays.
 */
export function setUpBeliever(state: GameState, faction: FactionId): GameState {
  const start = BELIEVER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Believer has no objective for ${state.factions.length} players`)
  let courtCards = place(state.courtCards, [FAITHFUL_DISCIPLES], CourtPile.secured(faction))
  courtCards = register(courtCards, FAITHFUL_STACK, { contents: FAITHFUL_IDS })
  if (!courtCards.contents.has(CourtPile.drawn())) courtCards = register(courtCards, CourtPile.drawn())
  const cards = state.cards.contents.has(ACTION_SCRAP) ? state.cards : register(state.cards, ACTION_SCRAP)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Believer: Spread the Good Word`,
      `${faction} gained Faithful Disciples and Spreading the Faith`,
      'The 9 Faithful cards were stacked, the 9 on top',
      'The Faithful Cards and Pluralistic Faith laws are in force',
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards,
    cards,
  }
  return withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
}

// --- the stack and the laws ----------------------------------------------------------------------

/** The Faithful cards still in the stack, top first. Empty in a game without the Believer. */
export function faithfulStack(state: Pick<GameState, 'courtCards'>): readonly string[] {
  return state.courtCards.contents.get(FAITHFUL_STACK) ?? []
}

/** The action cards scrapped from the game. */
export function scrapped(state: Pick<GameState, 'cards'>): readonly string[] {
  return state.cards.contents.get(ACTION_SCRAP) ?? []
}

/**
 * The Faithful cards that are action cards now: those that left the Court for a hand and have
 * not been scrapped. They are shuffled into the action deck with the rest.
 */
export function faithfulInPlay(state: Pick<GameState, 'cards'>): readonly string[] {
  const gone = new Set(scrapped(state))
  return FAITHFUL_IDS.filter((id) => state.cards.at.has(id) && !gone.has(id)).reverse()
}

/** For the `declaresAny` hook. Pluralistic Faith: "Faithful cards may declare any ambition, like 7s." */
export function faithfulDeclaresAny(state: GameState, cardId: string): boolean | undefined {
  if (!isFaithfulCard(cardId)) return undefined
  return believer(state) !== undefined
}

// --- Spreading the Faith: Teach ------------------------------------------------------------------

/** The suits of the planets where `faction` has a city. */
export function citySuits(state: GameState, faction: FactionId): readonly Resource[] {
  const suits = new Set<Resource>()
  for (const s of state.board.systems) {
    const resource = system(s).resource
    if (resource === null) continue
    const cities = contentsOf(state.figures, Location.system(s)).some((id) => {
      const f = parseFigureId(id)
      return f.color === faction && f.piece === 'City'
    })
    if (cities) suits.add(resource as Resource)
  }
  return [...suits]
}

/**
 * The Court slots Teach may attach to: a Guild card whose suit matches a planet with one of the
 * Believer's cities, and which has no attached card.
 */
export function teachSlots(state: GameState, faction: FactionId): readonly number[] {
  const suits = citySuits(state, faction)
  return slotsInCourt(state).filter((slot) => {
    const host = state.courtCards.contents.get(CourtPile.slot(slot))?.[0]
    if (host === undefined || attachedTo(state, slot) !== undefined) return false
    const card = courtCard(host)
    return card.kind === 'guild' && card.suit !== undefined && suits.includes(card.suit)
  })
}

/** For the `altReady` hook: Teach is open to the Believer while the stack has a card and a target. */
export function teachReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'teach') return undefined
  return believer(state) === faction && faithfulStack(state).length > 0 && teachSlots(state, faction).length > 0
}

/** True when `action` takes Spreading the Faith's Teach in place of an Influence. */
export function takesTeach(action: Action): boolean {
  return action.type === 'action/guild-alt' && action['alt'] === 'teach'
}

/** "Attach the top Faithful card from your stack to a Guild card in the Court." Which one. */
export function teachAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const top = faithfulStack(state)[0]
  if (top === undefined) throw new Error('the Faithful stack is empty')
  const name = courtCard(top).name
  const options: Action[] = teachSlots(state, faction).map((slot) => {
    const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
    return { type: 'campaign/teach', faction, slot, then, label: `Attach ${name} to ${courtCard(host).name}` }
  })
  return C.ask(
    faction,
    [...options, { type: 'action/skip', faction, then, label: 'Cancel' }],
    `Teach: attach ${name} to a Guild card matching a planet with your city`,
  )
}

/** The bottom card of the action discard pile that is not an Event card, if there is one. */
export function teachScrap(state: Pick<GameState, 'cards'>): string | undefined {
  return contentsOf(state.cards, CardLocation.discard()).find((id) => !EVENT.test(id))
}

/** Teach: the top Faithful card is attached, then the bottom non-Event card of the discard is scrapped. */
export function performTeach(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  if (believer(state) !== faction) throw new Error(`${faction} is not the Believer`)
  const top = faithfulStack(state)[0]
  if (top === undefined) throw new Error('the Faithful stack is empty')
  if (!teachSlots(state, faction).includes(slot)) throw new Error(`Teach cannot attach in court slot ${slot}`)
  const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
  const pile = CourtPile.attached(slot)
  const courtCards = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  const taught = said(
    { ...state, courtCards: move(courtCards, top, pile) },
    `${faction} taught ${courtCard(top).name}, attaching it to ${courtCard(host).name}`,
  )
  const scrap = teachScrap(taught)
  const next =
    scrap === undefined
      ? said(taught, 'The action discard pile had no card to scrap')
      : said(
          { ...taught, cards: move(taught.cards, scrap, ACTION_SCRAP) },
          `${scrap} was scrapped from the bottom of the action discard pile`,
        )
  return { state: next, continue: C.then(action['then'] as Action) }
}
