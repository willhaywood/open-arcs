/**
 * The Believer's cards that its Act I Resolution card carries into Act II (docs/27 section 10),
 * but Secret Order, a printing of the base card.
 *
 *   - **The Young Light** (f08-16) and **The Prodigal One** (f08-18), Guild cards with the same
 *     Prelude, as **The Prophet** (f08-25) has, which takes The Young Light's place in Act III
 *     (docs/30 section 5.2): discard a non-Event action card to place the card by a played Faithful
 *     card, face up or face down. When the round ends, draw that Faithful card into your hand and
 *     take the Guild card back (`returnPlaced`).
 *   - **Plot to Kidnap** (f08-17), a Vox card. Crisis: attach The Young Light, or The Prophet, to
 *     this card, and each player discards their highest Faithful action card. When Secured: draw
 *     the highest Faithful action card in the action discard pile, then shuffle the pile, and
 *     discard this card. Its securer takes the attached card with it, by the base rule
 *     (`performSecure`).
 *
 * Rulings and readings, each in docs/27 section 10:
 *   - Any player's played Faithful card may be the target, the user's own included. A face-down
 *     one may be, which tells the table it is a Faithful card (section 12, ruling 4).
 *   - While placed, the Guild card is out of its holder's play area, in a pile of its own, and the
 *     Faithful card has left the played pile for its user's, as a card a Union takes does.
 *   - Both come back before the base rules end the round, and so before the round's Crises.
 *   - The log names neither the card discarded nor a card drawn, as hand cards stay hidden.
 *   - Plot to Kidnap takes The Young Light from the player who holds it: the FAQ's "play area" is a
 *     player's. Another card attached to it already, such as a Liaison or a lore card, does not stop
 *     that, as a forced attach happens even where a requirement cannot be met (campaign rulebook
 *     p27). Nor does The Prophet being protected, as the card names it. The card has no line that
 *     disposes of it at its Crisis, so it stays in the Court.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  THE_PRODIGAL_ONE,
  THE_PROPHET,
  THE_YOUNG_LIGHT,
  attachedCards,
  contentsOf,
  courtCard,
  isFaithfulCard,
  locationOf,
  move,
  moveAll,
  parseCardId,
  register,
  securedCards,
  shuffle,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import { COURT_SCRAP } from './effects.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** The Event cards' ids (`events.ts`, which this file does not import). */
const EVENT = /^Event-/

/** The Guild cards with the Prelude that places them by a played Faithful card. */
const PLACERS: readonly string[] = [THE_YOUNG_LIGHT, THE_PROPHET, THE_PRODIGAL_ONE]

/**
 * The Young Light, or The Prophet once its player has gained it: that scraps the other, so there is
 * never more than one of the two. Set Doctrine and Plot to Kidnap each name both.
 */
export function theLight(state: Pick<GameState, 'courtCards'>): string {
  const prophet = locationOf(state.courtCards, THE_PROPHET)
  return prophet === undefined || prophet === COURT_SCRAP ? THE_YOUNG_LIGHT : THE_PROPHET
}

/**
 * Where a placed card waits for the round's end, by the player who placed it: the Guild card in
 * the Court cards' tracker, and the Faithful card it was placed by in the action cards'.
 */
export const PLACED = (faction: FactionId): string => `campaign:placed:${faction}`

/** The non-Event action cards in `faction`'s hand: what the Prelude may discard. */
function discardable(state: GameState, faction: FactionId): readonly string[] {
  return contentsOf(state.cards, CardLocation.hand(faction)).filter((id) => !EVENT.test(id))
}

/** The highest-numbered Faithful action card among `cards`, if there is one. */
function highestFaithful(cards: readonly string[]): string | undefined {
  const faithful = cards.filter(isFaithfulCard)
  if (faithful.length === 0) return undefined
  return faithful.reduce((best, id) => (parseCardId(id).strength > parseCardId(best).strength ? id : best))
}

/** "blue's Faithful 5", or "blue's face-down Faithful card" for one played as a Copy. */
function targetName(state: GameState, from: FactionId, card: string): string {
  const play = state.roundPlays.find((p) => p.faction === from && p.cardId === card)
  return play?.kind === 'copy' ? `${from}'s face-down Faithful card` : `${from}'s ${courtCard(card).name}`
}

// --- The Young Light, The Prophet and The Prodigal One ----------------------------------------

/**
 * For the `preludeExtras` hook: each placing card `faction` holds, by each Faithful card played
 * this round, while they have a card to discard.
 */
export function placingPreludes(state: GameState, faction: FactionId, then: Action): readonly Action[] {
  if (state.hooks.mayUseGuildActions?.(state, faction) === false) return []
  const held = PLACERS.filter((card) => securedCards(state, faction).includes(card))
  if (held.length === 0 || discardable(state, faction).length === 0) return []
  const out: Action[] = []
  for (const card of held) {
    for (const from of state.factions) {
      for (const taken of contentsOf(state.cards, CardLocation.played(from))) {
        if (!isFaithfulCard(taken)) continue
        const label = `${courtCard(card).name}: place it by ${targetName(state, from, taken)}`
        out.push({ type: 'campaign/place-by', faction, card, taken, from, then, label })
      }
    }
  }
  return out
}

/** The offer stands: the card held, the Faithful card in its played pile, a card to discard. */
function check(state: GameState, action: Action): void {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const taken = action['taken'] as string
  const from = action['from'] as FactionId
  if (!PLACERS.includes(card) || !securedCards(state, faction).includes(card)) {
    throw new Error(`${faction} holds no ${card} to place`)
  }
  if (!isFaithfulCard(taken) || !contentsOf(state.cards, CardLocation.played(from)).includes(taken)) {
    throw new Error(`${taken} is not a Faithful card ${from} played`)
  }
}

/** The card picked and its target: which card to discard for it, or Cancel, back to the Prelude. */
export function performPlaceBy(state: GameState, action: Action): RuleResult {
  check(state, action)
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const then = action['then'] as Action
  const name = courtCard(card).name
  const options: Action[] = discardable(state, faction).map((discard) => ({
    type: 'campaign/place-discard',
    faction,
    card,
    taken: action['taken'],
    from: action['from'],
    discard,
    then,
    label: `Discard ${discard}`,
  }))
  if (options.length === 0) throw new Error(`${faction} has no card to discard for ${name}`)
  const prompt = `${name}: discard a non-Event action card to place it`
  const cancel: Action = { type: 'action/skip', faction, then, label: 'Cancel' }
  return { state, continue: C.ask(faction, [...options, cancel], prompt) }
}

/** "Discard 1 non-Event action card to put this card next to a played Faithful card." */
export function performPlaceDiscard(state: GameState, action: Action): RuleResult {
  check(state, action)
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const taken = action['taken'] as string
  const from = action['from'] as FactionId
  const discard = action['discard'] as string
  if (!discardable(state, faction).includes(discard)) throw new Error(`${faction} cannot discard ${discard}`)
  const pile = PLACED(faction)
  let cards = move(state.cards, discard, CardLocation.discard())
  if (!cards.contents.has(pile)) cards = register(cards, pile)
  let courtCards = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  courtCards = move(courtCards, card, pile)
  const line = `${faction} discarded a card and placed ${courtCard(card).name} by ${targetName(state, from, taken)}`
  const next = said({ ...state, cards: move(cards, taken, pile), courtCards }, line)
  return { state: next, continue: C.then(action['then'] as Action) }
}

/**
 * "When the round ends, draw that Faithful card into your hand and take this card back." Every
 * player's placed cards, before the base rules end the round. The same state when none is placed.
 */
export function returnPlaced(state: GameState): GameState {
  let next = state
  for (const faction of state.factions) {
    const pile = PLACED(faction)
    // A pile is registered only once a card is placed in it.
    const guild = next.courtCards.contents.get(pile) ?? []
    const faithful = next.cards.contents.get(pile) ?? []
    if (guild.length === 0 && faithful.length === 0) continue
    next = said(
      {
        ...next,
        cards: moveAll(next.cards, [...faithful], CardLocation.hand(faction)),
        courtCards: moveAll(next.courtCards, [...guild], CourtPile.secured(faction)),
      },
      ...guild.map((card) => `${faction} took ${courtCard(card).name} back, and drew the Faithful card it was placed by`),
    )
  }
  return next
}

// --- Plot to Kidnap --------------------------------------------------------------------------

/**
 * From this rules version Plot to Kidnap's Crisis looks for The Young Light among the cards attached
 * to it (PR #193). Before it, any attached card was read as The Young Light, which kept it with its
 * holder.
 */
const KIDNAP_READS_THE_CARD_FROM = 27

/**
 * Plot to Kidnap's Crisis, in court slot `slot`: "Attach The Young Light or The Prophet to this
 * card. Each player discards their highest-number Faithful action card."
 */
export function kidnapCrisis(state: GameState, slot: number): GameState {
  const lines: string[] = []
  let courtCards = state.courtCards
  const attached = attachedCards(state, slot)
  const light = theLight(state)
  const { name } = courtCard(light)
  if (state.rulesVersion >= KIDNAP_READS_THE_CARD_FROM ? attached.includes(light) : attached.length > 0) {
    lines.push(`Plot to Kidnap: ${name} is attached to it already`)
  } else {
    const holder = state.factions.find((f) => securedCards(state, f).includes(light))
    if (holder === undefined) {
      lines.push(`Plot to Kidnap: no player has ${name} to take`)
    } else {
      const pile = CourtPile.attached(slot)
      if (!courtCards.contents.has(pile)) courtCards = register(courtCards, pile)
      courtCards = move(courtCards, light, pile)
      lines.push(`Plot to Kidnap: ${name} was taken from ${holder} and attached to it`)
    }
  }
  let cards = state.cards
  for (const faction of state.initiativeOrder) {
    const highest = highestFaithful(contentsOf(cards, CardLocation.hand(faction)))
    if (highest === undefined) continue
    cards = move(cards, highest, CardLocation.discard())
    lines.push(`Plot to Kidnap: ${faction} discarded their highest Faithful card`)
  }
  if (cards === state.cards) lines.push('Plot to Kidnap: no player had a Faithful card in hand to discard')
  return said({ ...state, courtCards, cards }, ...lines)
}

/**
 * From this rules version Plot to Kidnap's shuffle changes the discard pile's order. Before it, the
 * cards were moved onto the pile they were in, which leaves a pile as it was.
 */
const KIDNAP_SHUFFLES_FROM = 31

/**
 * Plot to Kidnap, secured: "Search the action discard pile and draw the highest-number Faithful
 * action card in it, then shuffle that pile." The base rules then discard the card.
 */
export function kidnapSecured(state: GameState, faction: FactionId): GameState {
  const discard = CardLocation.discard()
  const highest = highestFaithful(contentsOf(state.cards, discard))
  const drawn = highest === undefined ? state.cards : move(state.cards, highest, CardLocation.hand(faction))
  const [order, rng] = shuffle(state.rng, contentsOf(drawn, discard))
  const cards =
    state.rulesVersion >= KIDNAP_SHUFFLES_FROM ? { ...drawn, contents: new Map(drawn.contents).set(discard, order) } : drawn
  return said(
    { ...state, cards, rng },
    highest === undefined
      ? 'Plot to Kidnap: the action discard pile had no Faithful card to draw'
      : `Plot to Kidnap: ${faction} drew the highest Faithful card in the action discard pile`,
    'Plot to Kidnap: the action discard pile was shuffled',
  )
}
