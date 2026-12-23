/**
 * Passage Storms (F22 card 06), the Vox card the Gate Wraith's setup puts on top of the Court deck
 * (docs/30 section 6.6).
 *
 *   - **Drawn**: the player with the initiative attaches it to a card in the Court, and the slot it
 *     was drawn to is refilled.
 *   - **Crisis**: hit each piece in the Twisted Passage, then put the card under the top card of
 *     the Court deck. The Court Crises are `court.ts`'s to go through.
 *   - **Secured**, with the card it is attached to or by itself: any number of moves from the
 *     Twisted Passage to any planets. It stays in the Court.
 *
 * Where the card leaves a choice:
 *
 *   - **It may go on any card in the Court**, the Imperial Council too, and on one with a card
 *     attached already only where every other has one (campaign rulebook p27).
 *   - **It is drawn when it comes off the deck.** Left behind by the card it was attached to, it
 *     slides down into the slot, and is drawn by nobody.
 *   - **Each piece takes one hit**: a fresh ship or building is damaged, and a damaged one
 *     destroyed, as nobody's Trophy. One hit does nothing to Blight, which is Tough, and a Flagship
 *     takes its hit on its board, where a Crisis hits it first. Agents, Golems and other tokens are
 *     no pieces to hit.
 *   - **When it is secured** the agents on it are captured as usual (the official FAQ). A card
 *     attached to it is secured with it. Left by the card it was attached to, it slides down into
 *     that card's slot. On the Imperial Council, which stays in its slot, it stays attached.
 *   - **Its moves are ordinary ones**, of what the player may move, one planet to a move. They
 *     reroll nothing (the official FAQ), and need not follow the event die.
 *
 * This file imports none of `court.ts`, `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PASSAGE_STORMS,
  TWISTED_PASSAGE,
  attachedCards,
  captured,
  contentsOf,
  courtCard,
  destroyedHome,
  isFaction,
  move,
  moveDestinations,
  parseFigureId,
  pieceName,
  register,
  takeAttached,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, Tracker } from '@arcs/engine'

import { onTop } from './effects.js'
import { crisisOrder, slotLabel } from './flagship.js'
import { stormsAt, withPassages } from './passages.js'
import { campaignState } from './state.js'
import { courtSlotsHeld } from './warden.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const cardIn = (state: GameState, slot: number): string | undefined =>
  contentsOf(state.courtCards, CourtPile.slot(slot))[0]

const nameIn = (state: GameState, slot: number): string => {
  const card = cardIn(state, slot)
  return card === undefined ? 'the Court' : courtCard(card).name
}

// --- Drawn ---------------------------------------------------------------------------------------

/** The slots of the cards it may be attached to: with none attached, or any where all have one. */
function hosts(state: GameState, own: number): readonly number[] {
  const held = courtSlotsHeld(state).filter((n) => n !== own)
  const free = held.filter((n) => attachedCards(state, n).length === 0)
  return free.length === 0 ? held : free
}

/**
 * For the `interrupt` hook, before play goes on: Passage Storms has come off the deck, and the
 * player with the initiative says which Court card it is attached to. While they are asked,
 * `stormsResume` holds what it interrupted, and this answers nothing.
 */
export function stormsDrawn(state: GameState, next: Continue): RuleResult | undefined {
  const { passages } = campaignState(state)
  if (passages === undefined || passages.stormsResume !== undefined) return undefined
  const at = stormsAt(state)
  if (passages.stormsAttached) {
    // It has left the Court, so that the next time it comes it is drawn again.
    return at === undefined ? { state: withPassages(state, { stormsAttached: false }), continue: next } : undefined
  }
  if (at === undefined) return undefined
  // Whoever seized the initiative this round has the marker already (base rulebook p10).
  const holder = state.seized ?? state.initiativeOrder[0]
  if (holder === undefined) throw new Error('nobody holds the initiative')
  const slots = hosts(state, at.slot)
  if (slots.length === 0) {
    const alone = said(state, 'Passage Storms was drawn with no other card in the Court, and is attached to none')
    return { state: withPassages(alone, { stormsAttached: true }), continue: next }
  }
  return {
    state: withPassages(state, { stormsResume: next }),
    continue: C.ask(
      holder,
      slots.map((slot) => ({
        type: 'campaign/storms-attach',
        faction: holder,
        slot,
        label: `Attach Passage Storms to ${nameIn(state, slot)}`,
      })),
      'Passage Storms was drawn: you have the initiative, so attach it to a card in the Court',
    ),
  }
}

function performAttach(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const resume = campaignState(state).passages?.stormsResume
  const at = stormsAt(state)
  if (resume === undefined || at === undefined || at.attached) {
    throw new Error('Passage Storms is not waiting to be attached')
  }
  if (!hosts(state, at.slot).includes(slot)) throw new Error(`Passage Storms cannot be attached in court slot ${slot}`)
  let courtCards = attach(state.courtCards, slot)
  const top = contentsOf(courtCards, CourtPile.deck())[0]
  if (top !== undefined) courtCards = move(courtCards, top, CourtPile.slot(at.slot))
  const refilled =
    top === undefined
      ? 'No cards left to refill the court'
      : `${courtCard(top).name} was drawn into the Court in its place`
  return {
    state: withPassages(
      {
        ...said(state, `${faction} attached Passage Storms to ${nameIn(state, slot)}`, refilled),
        courtCards,
      },
      { stormsAttached: true, stormsResume: undefined },
    ),
    continue: resume,
  }
}

function attach(courtCards: Tracker, slot: number): Tracker {
  const pile = CourtPile.attached(slot)
  return move(courtCards.contents.has(pile) ? courtCards : register(courtCards, pile), PASSAGE_STORMS, pile)
}

// --- Its Crisis ----------------------------------------------------------------------------------

const HIT_WHOLE = ['Ship', 'City', 'Starport']

/** What the Crisis hits: each ship and building, and one piece of each Flagship's board. */
function struck(state: GameState): readonly { readonly id: FigureId; readonly name: string }[] {
  return contentsOf(state.figures, Location.system(TWISTED_PASSAGE)).flatMap((id) => {
    const { color, piece } = parseFigureId(id)
    if (HIT_WHOLE.includes(piece)) return [{ id, name: pieceName(color, piece) }]
    if (piece !== 'Flagship' || !isFaction(color)) return []
    const first = crisisOrder(state, color)[0]
    return first === undefined ? [] : [{ id: first.id, name: `${color}'s ${slotLabel(first.slot, first.row)}` }]
  })
}

/** "2 red ships, blue city": each kind once, with how many. */
function tally(pieces: readonly { readonly name: string }[]): string {
  const names = pieces.map(({ name }) => name)
  return [...new Set(names)]
    .map((name) => {
      const n = names.filter((other) => other === name).length
      return n === 1 ? name : count(n, name)
    })
    .join(', ')
}

/**
 * The Crisis: a hit for every piece in the Twisted Passage. `uncovered` is the players a city came
 * back to, who have their slots to see to.
 */
export function stormsHit(state: GameState): { state: GameState; uncovered: readonly FactionId[] } {
  const all = struck(state)
  const destroyed = all.filter(({ id }) => state.damaged.includes(id))
  const hurt = all.filter(({ id }) => !state.damaged.includes(id))
  const gone = destroyed.map(({ id }) => id)
  let { figures } = state
  for (const id of gone) figures = move(figures, id, destroyedHome(state, id))
  const did = [
    ...(hurt.length === 0 ? [] : [`damaged ${tally(hurt)}`]),
    ...(destroyed.length === 0 ? [] : [`destroyed ${tally(destroyed)}`]),
  ]
  return {
    state: said(
      {
        ...state,
        figures,
        damaged: [...state.damaged.filter((id) => !gone.includes(id)), ...hurt.map(({ id }) => id)],
        unslotted: state.unslotted.filter((id) => !gone.includes(id)),
      },
      did.length === 0
        ? 'Passage Storms: nothing in the Twisted Passage to hit'
        : `Passage Storms: in the Twisted Passage, ${did.join(' and ')}`,
    ),
    uncovered: state.factions.filter((f) =>
      gone.map((id) => parseFigureId(id)).some(({ color, piece }) => color === f && piece === 'City'),
    ),
  }
}

/** The Crisis, done: the card goes back into the Court deck, second from the top. */
export function stormsUnder(state: GameState): GameState {
  const deck = CourtPile.deck()
  const top = contentsOf(state.courtCards, deck)[0]
  const first = onTop(state.courtCards, PASSAGE_STORMS, deck)
  return withPassages(
    {
      ...said(state, `Passage Storms went ${top === undefined ? 'into' : 'under the top card of'} the Court deck`),
      courtCards: top === undefined ? first : onTop(first, top, deck),
    },
    { stormsAttached: false },
  )
}

// --- Secured -------------------------------------------------------------------------------------

const Storms = (faction: FactionId, then: Action): Action => ({ type: 'campaign/storms', faction, then })

/** Whether a secure or a ransack is of Passage Storms itself, in a slot of its own. */
export const securesStorms = (state: GameState, action: Action): boolean => {
  const at = stormsAt(state)
  return at !== undefined && !at.attached && at.slot === action['slot']
}

/**
 * Passage Storms secured or ransacked out of its own slot: the agents on it go as on any card, a
 * card attached to it is taken, and it stays where it is.
 */
export function performSecureStorms(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const ransacked = action.type === 'action/ransack'
  let { figures } = state
  const taken: FigureId[] = []
  for (const id of contentsOf(figures, Location.court(slot))) {
    if (parseFigureId(id).color === faction) {
      figures = move(figures, id, Location.reserve(faction))
    } else {
      figures = move(figures, id, ransacked ? Location.trophies(faction) : Location.captives(faction))
      taken.push(id)
    }
  }
  const { lines, ...taking } = takeAttached(state, slot, faction)
  const agents = ransacked ? `took ${taken.length} agent(s) as trophies` : `captured ${taken.length} agent(s)`
  const next: GameState = {
    ...said(
      state,
      `${faction} ${ransacked ? 'ransacked' : 'secured'} Passage Storms, which stays in the Court`,
      ...(taken.length === 0 ? [] : [`${faction} ${agents}`]),
      ...lines,
    ),
    ...taking,
    figures,
  }
  return { state: ransacked ? next : captured(next, faction, taken), continue: C.then(action['then'] as Action) }
}

/**
 * A secure or a ransack, `take`, with what Passage Storms adds where it is the card or is attached
 * to it: once all else the secure leads to is done, its moves. Attached, it is left in the Court.
 * It is set on top of the deck for the length of the secure, so that it is what refills the slot.
 * Where the card secured stays in its slot, as the Council does, it goes back where it was.
 */
export function withStorms(
  state: GameState,
  action: Action,
  take: (state: GameState, action: Action) => RuleResult,
): RuleResult {
  const at = stormsAt(state)
  const slot = action['slot'] as number
  if (at === undefined || at.slot !== slot) return take(state, action)
  const going: Action = { ...action, then: Storms(action['faction'] as FactionId, action['then'] as Action) }
  if (!at.attached) return take(state, going)
  const result = take({ ...state, courtCards: onTop(state.courtCards, PASSAGE_STORMS, CourtPile.deck()) }, going)
  if (stormsAt(result.state) !== undefined) {
    return { ...result, state: said(result.state, 'Passage Storms, attached to it, slid down in its place') }
  }
  return {
    ...result,
    state: {
      ...said(result.state, `Passage Storms stayed attached to ${nameIn(result.state, slot)}`),
      courtCards: attach(result.state.courtCards, slot),
    },
  }
}

/**
 * Every move out of the Twisted Passage `faction` may make now, as a Move's first question has
 * them.
 */
function movesOut(state: GameState, faction: FactionId, then: Action): Action[] {
  const ships = contentsOf(state.figures, Location.system(TWISTED_PASSAGE)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })
  const own: Action[] =
    ships.length === 0
      ? []
      : moveDestinations(state, faction, TWISTED_PASSAGE).map((to) => ({
          type: 'action/move-pick',
          faction,
          from: TWISTED_PASSAGE,
          to,
          then,
          label: `Move ${TWISTED_PASSAGE} → ${to} (${count(ships.length, 'ship')})`,
        }))
  const extras = state.hooks.moveExtras?.(state, faction, then) ?? []
  return [...own, ...extras.filter((a) => a['from'] === TWISTED_PASSAGE)]
}

/** The moves its secure gives, asked for one at a time until they are done. */
function performStorms(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const open = withPassages(state, { storming: faction })
  const options = movesOut(open, faction, Storms(faction, then))
  if (options.length === 0) return { state: withPassages(state, { storming: undefined }), continue: C.then(then) }
  return {
    state: open,
    continue: C.ask(
      faction,
      [...options, { type: 'campaign/storms-done', faction, then, label: 'Done moving' }],
      'Passage Storms: take any number of moves from the Twisted Passage to any planets',
    ),
  }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/storms-attach') return performAttach(state, action)
  if (action.type === 'campaign/storms') return performStorms(state, action)
  if (action.type === 'campaign/storms-done') {
    return { state: withPassages(state, { storming: undefined }), continue: C.then(action['then'] as Action) }
  }
  return undefined
}
