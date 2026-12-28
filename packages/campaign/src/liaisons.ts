/**
 * The Advocate's cards that its Act I Resolution card carries into Act II (docs/27 section 7).
 *
 *   - **The five Liaisons** (f04-05 to f04-09), Guild cards, one for each suit. "When you Copy to
 *     build, you may gain 1 Material." And: "Prelude: You may attach this card to a Court card
 *     with no agents to declare Tycoon", without placing the zero marker, as the errata says.
 *     Each names its own action, resource and ambition (`LIAISONS`).
 *   - **Guild Overseers** (f04-03), which both sides of the card put into the Court deck, has a
 *     When Secured: "Search the Court deck and the Court discard pile and take any 1 Guild card.
 *     If the deck was searched, shuffle it." Its limit is `overseersAllow` (`advocate.ts`).
 *   - **Guild Struggle** (f04-11), a printing of the base card with a Crisis: "In turn order, each
 *     player gives 1 Guild card to the player on their left. It may not be the card they were just
 *     given. Bury this card." Its When Secured is the base card's (`rules/vox.ts` in the engine),
 *     and the card is buried rather than discarded (`court.ts`).
 *   - **Diplomatic Fiasco** (f04-10) prints the campaign Court's own card, and plays as it.
 *
 * Rulings and readings, each in docs/27 section 7:
 *   - A Liaison's gain is for the action pip a Copy gives, spent on the card's basic action. Not
 *     on a Pivot, a card's new action, or a pip a Prelude buys or a card adds: the FAQ for four of
 *     the five says extra actions do not give more.
 *   - The attach is offered while an ambition marker is available, to a Court card with no agents
 *     and no card attached, as Recover's is. The marker is the highest available, as in any
 *     declaration. Guild Overseers' limit holds back the attach, a Prelude action, and not the
 *     gain, which is an ability.
 *   - An attached Liaison goes to whoever secures the card it is attached to (p27).
 *   - With the Guardian's sixth ambition in play, a Liaison that declares Tycoon may declare
 *     Edenguard in its place (docs/30 section 6.4). Each is its own line in the Prelude.
 *   - Guild Overseers' search is a choice among the Guild cards of both piles, and the deck is
 *     shuffled whenever it held a card. The choice shows the deck to the securer alone on screen
 *     (section 12, ruling 5).
 *   - Guild Struggle: the giver chooses, a protected card cannot be given, and a player with
 *     nothing to give gives nothing. Giving is not stealing, so Sworn Guardians does not stop it.
 *     Left is the next seat in the seating order, as Political Intrigue's is.
 *   - Guild Struggle, secured: the Guild cards of the Court discard pile go back into the deck,
 *     which is shuffled, even when nothing was stolen, as the card says. The base card skips that
 *     after "Steal nothing", and base games keep that (section 13).
 *
 * This file imports none of `laws.ts`, `court.ts` or `module.ts`: they import it.
 */

import {
  AMBITION_STRENGTH,
  BACK,
  Continue as C,
  CourtPile,
  FARSEERS,
  FUEL_LIAISONS,
  GUILD_OVERSEERS,
  MATERIAL_LIAISONS,
  PSIONIC_LIAISONS,
  RELIC_LIAISONS,
  ResourceSlot,
  WEAPONS_LIAISONS,
  afterDeclarePeek,
  ambitionsForStrength,
  contentsOf,
  courtCard,
  gain,
  hasGuild,
  heldCard,
  isProtected,
  mayDeclare,
  move,
  moveAll,
  overflowThen,
  playKindThisRound,
  recoverSlots,
  register,
  rulesOf,
  securedCards,
  shuffle,
  slotsOf,
  takeAmbitionMarker,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, Resource, RuleResult, StandardAction } from '@arcs/engine'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** A Liaison: its card, the suit it matches, the basic action its Copy gain is for, its ambition. */
export interface Liaison {
  readonly id: string
  readonly name: string
  readonly suit: Resource
  readonly action: StandardAction
  readonly ambition: Ambition
}

/** The five Liaisons, as they are numbered. Each gains the resource of its own suit. */
export const LIAISONS: readonly Liaison[] = [
  { id: MATERIAL_LIAISONS, name: 'Material Liaisons', suit: 'Material', action: 'Build', ambition: 'Tycoon' },
  { id: FUEL_LIAISONS, name: 'Fuel Liaisons', suit: 'Fuel', action: 'Move', ambition: 'Tycoon' },
  { id: WEAPONS_LIAISONS, name: 'Weapons Liaisons', suit: 'Weapon', action: 'Battle', ambition: 'Warlord' },
  { id: RELIC_LIAISONS, name: 'Relic Liaisons', suit: 'Relic', action: 'Secure', ambition: 'Keeper' },
  { id: PSIONIC_LIAISONS, name: 'Psionic Liaisons', suit: 'Psionic', action: 'Influence', ambition: 'Empath' },
]

const liaison = (card: string): Liaison => {
  const found = LIAISONS.find((l) => l.id === card)
  if (found === undefined) throw new Error(`${card} is not a Liaison`)
  return found
}

// --- the Copy gain -----------------------------------------------------------------------------

/** The step a Copy's action goes on to when a Liaison may gain from it. Its `then` is the pip's. */
export const LIAISON_GAIN = 'campaign/liaison-gain'

/**
 * The Liaison whose gain an `action/take` earns: the action is the card's, its holder took it with
 * the first pip of the turn, and the turn's pips came from a Copy. A Copy gives one pip, so the
 * first is the Copy's; a pip a card adds comes after it.
 */
function earnedBy(state: GameState, action: Action): Liaison | undefined {
  const then = action['then'] as Action
  if (then.type !== 'turn/pips' || then['done'] !== 1) return undefined
  const faction = action['faction'] as FactionId
  if (playKindThisRound(state, faction) !== 'copy') return undefined
  return LIAISONS.find((l) => l.action === action['action'] && hasGuild(state, faction, l.id))
}

/**
 * For `action/take`: the action as it is, going on to the Liaison's gain before the next pip.
 * Undefined where no Liaison applies. The gain carries the pip's return, and its Cancel mark,
 * so a Cancel still gives the pip back (`liaisonBack`).
 */
export function withLiaisonGain(state: GameState, action: Action): Action | undefined {
  const earned = earnedBy(state, action)
  if (earned === undefined) return undefined
  const then = action['then'] as Action
  const gainStep = (after: Action): Action => ({
    type: LIAISON_GAIN,
    faction: action['faction'],
    card: earned.id,
    then: after,
    ...(then['cancelable'] === true ? { cancelable: true } : {}),
  })
  // Psionic Liaisons is printed twice (f14-05), and a player with both has the gain of each.
  const copies = securedCards(state, action['faction'] as FactionId).filter((id) => rulesOf(id) === earned.id)
  return { ...action, then: copies.reduce(gainStep, then) }
}

/**
 * For `action/back`: a Cancel whose return is the Liaison's gain goes back to the pip the gain
 * would have gone on to, which the engine knows how to return to (`goBack`).
 */
export function liaisonBack(action: Action): Action | undefined {
  let then = action['then'] as Action | undefined
  if (action.type !== BACK || then?.type !== LIAISON_GAIN) return undefined
  // Past the gain of each printing held.
  while (then?.type === LIAISON_GAIN) then = then['then'] as Action
  return { ...action, then }
}

/** "You may gain 1 <resource>", once the action is done: the resource, or not. */
export function performLiaisonGain(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { id, name, suit } = liaison(action['card'] as string)
  const then = action['then'] as Action
  // Lost in the action, the card has no ability left to use.
  if (!hasGuild(state, faction, id)) return { state, continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/liaison-take', faction, card: id, resource: suit, then, label: `Gain 1 ${suit}` },
        { type: 'action/skip', faction, then, label: 'Gain nothing' },
      ],
      `${name}: you copied to ${copiedTo(id)}, so you may gain 1 ${suit}`,
    ),
  }
}

/** The card's action, as its text says it: "Copy to build". */
const copiedTo = (card: string): string => liaison(card).action.toLowerCase()

export function performLiaisonTake(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { id, name, suit } = liaison(action['card'] as string)
  const then = action['then'] as Action
  if (!hasGuild(state, faction, id)) throw new Error(`${faction} does not hold ${name}`)
  const got = gain(state.resources, slotsOf(state, faction), suit, ResourceSlot.overflow(faction))
  const note = got.gained
    ? `${faction} gained 1 ${suit} (${name})`
    : got.overflowed
      ? `${faction} gained 1 ${suit} (${name}), with no room for it`
      : `${name}: the supply has no ${suit} for ${faction} to gain`
  const next = { ...said(state, note), resources: got.tracker }
  return { state: next, continue: overflowThen(next, faction, then) }
}

// --- the Prelude: attach to declare ------------------------------------------------------------

/**
 * For the `preludeExtras` hook: each Liaison `faction` holds, while an ambition marker is available
 * and a Court card has no agents and no card attached. The Court card is asked next, on the shelf.
 */
export function liaisonPreludes(state: GameState, faction: FactionId, then: Action): readonly Action[] {
  if (state.hooks.mayUseGuildActions?.(state, faction) === false) return []
  if (state.ambitionable.length === 0 || recoverSlots(state).length === 0) return []
  // A Liaison only declares its own ambition, or one a mode has put in its place, so what its
  // holder may not declare is not offered (`RuleHooks.mayDeclare`).
  return LIAISONS.filter((l) => hasGuild(state, faction, l.id)).flatMap((l) =>
    declaredBy(state, l)
      .filter((ambition) => mayDeclare(state, faction, ambition))
      .map((ambition) => ({
        type: 'campaign/liaison',
        faction,
        card: l.id,
        ...inPlaceOf(l, ambition),
        then,
        label: `${l.name}: attach it to a Court card with no agents to declare ${ambition}`,
      })),
  )
}

/**
 * What a Liaison may declare: the ambition it prints, and any a mode has that is declared for it.
 */
const declaredBy = (state: GameState, { ambition }: Liaison): readonly Ambition[] =>
  ambitionsForStrength(AMBITION_STRENGTH[ambition], state.ambitions)

/** An action's ambition, said only where it is not the one the Liaison prints. */
const inPlaceOf = (l: Liaison, ambition: Ambition): { readonly ambition?: Ambition } =>
  ambition === l.ambition ? {} : { ambition }

/** The ambition a Liaison's action declares: the one it says, or else the one the card prints. */
function ambitionOf(state: GameState, action: Action): Ambition {
  const l = liaison(action['card'] as string)
  const ambition = (action['ambition'] as Ambition | undefined) ?? l.ambition
  if (!declaredBy(state, l).includes(ambition)) throw new Error(`${l.name} does not declare ${ambition}`)
  return ambition
}

/** The Liaison picked: which Court card to attach it to, or Cancel, back to the Prelude. */
export function performLiaison(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const l = liaison(action['card'] as string)
  const { id, name } = l
  const ambition = ambitionOf(state, action)
  const then = action['then'] as Action
  if (!hasGuild(state, faction, id)) throw new Error(`${faction} does not hold ${name}`)
  const options: Action[] = recoverSlots(state).map((slot) => {
    const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
    const label = `Attach ${name} to ${courtCard(host).name}`
    return { type: 'campaign/liaison-attach', faction, card: id, slot, ...inPlaceOf(l, ambition), then, label }
  })
  const cancel: Action = { type: 'action/skip', faction, then, label: 'Cancel' }
  return { state, continue: C.ask(faction, [...options, cancel], `${name}: attach it to a Court card with no agents to declare ${ambition}`) }
}

/**
 * Attach the Liaison and declare its ambition with the highest marker available, then back to the
 * Prelude. A declaration's riders follow, Farseers' look and what the campaign adds
 * (`afterDeclarePeek`).
 * No lead card is zeroed: the errata says not to place the zero marker.
 */
export function performLiaisonAttach(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { id, name } = liaison(action['card'] as string)
  const ambition = ambitionOf(state, action)
  const slot = action['slot'] as number
  const then = action['then'] as Action
  if (!hasGuild(state, faction, id)) throw new Error(`${faction} does not hold ${name}`)
  if (!recoverSlots(state).includes(slot)) throw new Error(`a card cannot be attached in court slot ${slot}`)
  if (state.ambitionable.length === 0) throw new Error('no ambition marker is available to declare with')
  const held = heldCard(state, faction, id)!
  const host = contentsOf(state.courtCards, CourtPile.slot(slot))[0]!
  const pile = CourtPile.attached(slot)
  const courtCards = move(state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile), held, pile)
  const attached = { ...said(state, `${faction} attached ${name} to ${courtCard(host).name}`), courtCards }
  const declared = takeAmbitionMarker(attached, faction, ambition)
  return { state: declared, continue: afterDeclarePeek(declared, faction, then, hasGuild(state, faction, FARSEERS)) }
}

// --- Guild Overseers, secured ------------------------------------------------------------------

/**
 * For the secures and ransacks, in a game that has the search (`overseersSearch`): once
 * `faction` has taken Guild Overseers, its search comes before play goes on. Every secure that
 * takes a Guild card goes straight on (`performSecure`), so the search is put in front of that
 * step. A joined game will not let the secure be taken back (`takeBackLock` in `laws.ts`).
 */
export function afterOverseers(before: GameState, action: Action, result: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  if (result.continue.kind !== 'then') return result
  if (hasGuild(before, faction, GUILD_OVERSEERS) || !hasGuild(result.state, faction, GUILD_OVERSEERS)) return result
  return { ...result, continue: C.then({ type: 'campaign/overseers', faction, then: result.continue.action }) }
}

const guildsIn = (state: GameState, pile: string): readonly string[] =>
  contentsOf(state.courtCards, pile).filter((id) => courtCard(id).kind === 'guild')

/**
 * The Court deck, shuffled with the game's `rng`. A pile keeps the order cards arrive in and a move
 * within it changes nothing, so the deck is lifted out through the discard and put back in order,
 * as the engine's own shuffle of it does (`rules/vox.ts`).
 */
export function shuffleDeck(state: GameState): GameState {
  const deck = contentsOf(state.courtCards, CourtPile.deck())
  const [order, rng] = shuffle(state.rng, deck)
  const lifted = moveAll(state.courtCards, deck, CourtPile.discard())
  return { ...state, courtCards: moveAll(lifted, order, CourtPile.deck()), rng }
}

/** "Shuffle this into the Court deck", from wherever in the Court or the discard it is. */
export function shuffledIn(state: GameState, card: string): GameState {
  return said(
    shuffleDeck({ ...state, courtCards: move(state.courtCards, card, CourtPile.deck()) }),
    `${courtCard(card).name} was shuffled into the Court deck`,
  )
}

/** "Search the Court deck and the Court discard pile and take any 1 Guild card." */
export function performOverseers(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const take = (from: 'deck' | 'discard') => (card: string): Action => ({
    type: 'campaign/overseers-take',
    faction,
    card,
    from,
    then,
    label: `Take ${courtCard(card).name} from the Court ${from === 'deck' ? 'deck' : 'discard pile'}`,
  })
  const options = [
    ...guildsIn(state, CourtPile.deck()).map(take('deck')),
    ...guildsIn(state, CourtPile.discard()).map(take('discard')),
  ]
  if (options.length === 0) {
    const empty = said(state, 'Guild Overseers: there is no Guild card in the Court deck or the Court discard pile')
    return { state: searched(empty), continue: C.then(then) }
  }
  return {
    state,
    continue: C.ask(faction, options, 'Guild Overseers: take any 1 Guild card from the Court deck or the Court discard pile'),
  }
}

/** "If the deck was searched, shuffle it": whenever it held a card to search. */
function searched(state: GameState): GameState {
  if (contentsOf(state.courtCards, CourtPile.deck()).length === 0) return state
  return said(shuffleDeck(state), 'Guild Overseers: the Court deck was shuffled')
}

export function performOverseersTake(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const from = action['from'] as 'deck' | 'discard'
  const pile = from === 'deck' ? CourtPile.deck() : CourtPile.discard()
  if (!guildsIn(state, pile).includes(card)) throw new Error(`${card} is not a Guild card in the Court ${from}`)
  const taken = {
    ...said(state, `${faction} took ${courtCard(card).name} from the Court ${from === 'deck' ? 'deck' : 'discard pile'} (Guild Overseers)`),
    courtCards: move(state.courtCards, card, CourtPile.secured(faction)),
  }
  return { state: searched(taken), continue: C.then(action['then'] as Action) }
}

// --- Guild Struggle ----------------------------------------------------------------------------

/** Guild Struggle's Crisis, from the givers still to give, and the cards given so far. */
export const Struggle = (factions: readonly FactionId[], given: readonly string[], then: Action): Action => ({
  type: 'campaign/struggle',
  factions,
  given,
  then,
})

/** The next seat in the seating order. */
const leftOf = (state: GameState, faction: FactionId): FactionId =>
  state.factions[(state.factions.indexOf(faction) + 1) % state.factions.length]!

/**
 * Each giver in turn: their Guild cards, less the protected ones and any given in this Crisis,
 * which can only be the one just given to them. With one, it goes; with more, they choose.
 */
export function performStruggle(state: GameState, action: Action): RuleResult {
  const [giver, ...rest] = action['factions'] as readonly FactionId[]
  const given = action['given'] as readonly string[]
  const then = action['then'] as Action
  if (giver === undefined) return { state, continue: C.then(then) }
  const to = leftOf(state, giver)
  const open = securedCards(state, giver).filter(
    (id) => courtCard(id).kind === 'guild' && !isProtected(id) && !given.includes(id),
  )
  if (open.length === 0) {
    return {
      state: said(state, `Guild Struggle: ${giver} has no Guild card to give ${to}`),
      continue: C.then(Struggle(rest, given, then)),
    }
  }
  const give = (card: string): Action => ({
    type: 'campaign/struggle-give',
    faction: giver,
    card,
    to,
    factions: rest,
    given,
    then,
    label: `Give ${courtCard(card).name} to ${to}`,
  })
  if (open.length === 1) return performStruggleGive(state, give(open[0]!))
  return { state, continue: C.ask(giver, open.map(give), `Guild Struggle: give 1 Guild card to ${to}`) }
}

export function performStruggleGive(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const to = action['to'] as FactionId
  const given = action['given'] as readonly string[]
  if (!securedCards(state, faction).includes(card)) throw new Error(`${faction} holds no ${card}`)
  if (isProtected(card) || given.includes(card)) throw new Error(`${card} cannot be given in this Crisis`)
  if (to !== leftOf(state, faction)) throw new Error(`${to} is not on ${faction}'s left`)
  return {
    state: {
      ...said(state, `Guild Struggle: ${faction} gave ${courtCard(card).name} to ${to}`),
      courtCards: move(state.courtCards, card, CourtPile.secured(to)),
    },
    continue: C.then(Struggle(action['factions'] as readonly FactionId[], [...given, card], action['then'] as Action)),
  }
}

/**
 * Guild Struggle, secured, after its steal or none: "then shuffle all Guild cards in the Court
 * discard pile into the Court deck". After a steal the base card has done this already, and the
 * discard has no Guild card left.
 */
export function recycleGuilds(state: GameState): GameState {
  const guilds = guildsIn(state, CourtPile.discard())
  if (guilds.length === 0) return state
  const returned = { ...state, courtCards: moveAll(state.courtCards, guilds, CourtPile.deck()) }
  return said(shuffleDeck(returned), `Guild Struggle: ${guilds.length} Guild card(s) went back into the Court deck, which was shuffled`)
}
