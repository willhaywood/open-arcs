/**
 * The Conspirator (Fate 23, Act III): a fate drawn for Act III, who foretells in secret who will
 * lead each ambition (docs/30 section 6.7).
 *
 *   - **Setup** (objective card, setup side), after the Flagship's Resettle, which every "C" fate's
 *     card opens with (`flagship-resettle.ts`): gain Farseers. Take the 8 Conspiracy tokens, 2 of
 *     each player color at any count of players. Gain Conspiracies. Add Scoring Conspiracies and
 *     Foiling Conspiracies to the rules booklet.
 *   - **Objective**, 12, 9 or 6 for two, three or four players. At 0 with at least 1 Power as a
 *     chapter ends, they win the campaign (`campaign-end.ts`).
 *   - **Conspiracies** (ability). They place no marker on an ambition they declare, and put a
 *     Conspiracy face down in its box instead. As they secure a card they may refill the Court with
 *     a Guild card of theirs, and not from the deck, to put one in a box with no marker.
 *   - **Scoring Conspiracies** (law). Once the ambitions are scored, those on a scored one are
 *     revealed and go back to them. They advance 1 for each still face down and each that names a
 *     player first or tied for first, less 1 for each other. It is one move of the marker.
 *   - **Foiling Conspiracies** (law, by its errata). A Rival who secures a Vox card, or a card with
 *     the Conspirator's agents on it, may guess one that is face down. Guessed right, it goes back
 *     to the Conspirator. Guessed wrong, they advance 1, and it stays as it is (FAQ).
 *   - **Farseers** (Guild, Psionic, 2 keys) is the base Court's card in another set.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.7 settles:
 *
 *   - **A declaration of theirs scores nothing**, as only a marker makes an ambition one that is
 *     scored. It is a declaration for all that answers one, and the card they lead loses its number.
 *     With no Conspiracy left to place, they cannot declare.
 *   - **A declaration may be of an ambition with a marker**, and a box may hold any number of
 *     tokens, those of their own color among them.
 *   - **Refilling the Court is the last step of a secure** (FAQ), so the card just secured may be the
 *     card, and what the secure leads to comes first. A protected Guild card stays with its player.
 *     A card attached to the one secured that slides down leaves no slot to refill.
 *   - **First is by each player's own count**, in an ambition scored for the Commonwealth too. With
 *     two players it is level with the resources on the box, or ahead of them. Where nobody
 *     qualifies, every token there is wrong.
 *   - **The marker may move away from 0**, at scoring, and nothing limits how far.
 *
 * The colors of the tokens are secret, and everything else about them is not. Every client holds the
 * whole state, so what keeps them secret is what each screen shows (docs/30 decision 5): no log line
 * here names one before it is revealed.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it. So the
 * objective's `advance` is passed in, as it is to the Redeemer's (`redeemer.ts`).
 */

import {
  CONSPIRATOR_FARSEERS,
  Continue as C,
  CourtPile,
  FACTION_IDS,
  PASSAGE_STORMS,
  attachedCards,
  contentsOf,
  courtCard,
  isProtected,
  move,
  parseFigureId,
  place,
  securedCards,
} from '@arcs/engine'
import type { Action, Ambition, Continue, FactionId, GameState, RuleResult } from '@arcs/engine'

import { COUNCIL_SLOT, agentsOn, cardIn, refill } from './court.js'
import { onTop } from './effects.js'
import type { Advance, FateAct } from './fate-acts.js'
import { refilledWith } from './librarians.js'
import { campaignState, withCampaignState } from './state.js'
import type { Conspiracies, PlacedConspiracy } from './state.js'
import { isFirstOrTied } from './winning.js'

/** Where the objective marker starts, by the number of players. */
export const CONSPIRATOR_OBJECTIVE: Readonly<Record<number, number>> = { 2: 12, 3: 9, 4: 6 }

/** The ability card, and the two laws in the rules booklet from the Conspirator's setup. */
export const CONSPIRACIES = 'f23-03'
export const SCORING_CONSPIRACIES = 'f23-04'
export const FOILING_CONSPIRACIES = 'f23-05'

/** "2 per player color", those of colors nobody plays among them. */
export const CONSPIRACIES_PER_COLOR = 2

/** What a wrong guess by a Rival is worth to the Conspirator. */
export const FOR_A_WRONG_GUESS = 1

type Advancing = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** "a Conspiracy", "2 Conspiracies". */
const tokens = (n: number): string => (n === 1 ? 'a Conspiracy' : `${n} Conspiracies`)

/**
 * The player who is the Conspirator, with the act's setup done, if anyone is. One dealt before the
 * fate was built has no tokens, and is not one here.
 */
export function conspirator(state: Pick<GameState, 'ext' | 'factions'>): FactionId | undefined {
  const { fates, conspiracies } = campaignState(state)
  return conspiracies === undefined ? undefined : state.factions.find((f) => fates[f] === 'conspirator')
}

/** The Conspiracies face down in the ambition boxes, in the order they were placed. */
export const placedConspiracies = (state: Pick<GameState, 'ext'>): readonly PlacedConspiracy[] =>
  campaignState(state).conspiracies?.placed ?? []

/** How many of each color the Conspirator has yet to place. Theirs alone to know. */
export const conspiraciesLeft = (state: Pick<GameState, 'ext'>): readonly FactionId[] =>
  campaignState(state).conspiracies?.supply ?? []

function held(state: GameState): Conspiracies {
  const { conspiracies } = campaignState(state)
  if (conspiracies === undefined) throw new Error('there are no Conspiracies in this game')
  return conspiracies
}

const withConspiracies = (state: GameState, patch: Partial<Conspiracies>): GameState =>
  withCampaignState(state, { conspiracies: { ...held(state), ...patch } })

/** The supply with these back in it, in the colors' own order, which says nothing of what came when. */
const returned = (supply: readonly FactionId[], colors: readonly FactionId[]): readonly FactionId[] => {
  const all = [...supply, ...colors]
  return FACTION_IDS.flatMap((color) => all.filter((c) => c === color))
}

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card, past the Flagship. */
function setUpConspirator(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = CONSPIRATOR_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Conspirator has no objective for ${state.factions.length} players`)
  const gained: GameState = {
    ...said(
      state,
      `${faction} is the Conspirator: Control the Proceedings`,
      `${faction} gained Farseers and Conspiracies, with ${CONSPIRACIES_PER_COLOR} Conspiracy tokens of each color`,
      'Scoring Conspiracies and Foiling Conspiracies are in play',
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [CONSPIRATOR_FARSEERS], CourtPile.secured(faction)),
  }
  const { laws, objectives } = campaignState(gained)
  return {
    state: withCampaignState(gained, {
      laws: [...(laws ?? []), SCORING_CONSPIRACIES, FOILING_CONSPIRACIES],
      objectives: { ...objectives, [faction]: start },
      conspiracies: {
        supply: FACTION_IDS.flatMap((color) => Array.from({ length: CONSPIRACIES_PER_COLOR }, () => color)),
        placed: [],
        placing: undefined,
        declaredIn: undefined,
        guesses: 0,
      },
    }),
    continue: C.then(then),
  }
}

// --- Conspiracies: declaring ---------------------------------------------------------------------

/** For the `mayDeclare` hook: a declaration of the Conspirator's needs a Conspiracy to place. */
export function noConspiracyLeft(state: GameState, faction: FactionId): false | undefined {
  return conspirator(state) === faction && conspiraciesLeft(state).length === 0 ? false : undefined
}

/**
 * For the `declaresUnmarked` hook: "When you declare an ambition, you do not place an ambition
 * marker." The token is asked for before anything else goes on (`askConspiracy`).
 */
export function conspires(state: GameState, faction: FactionId, ambition: Ambition): GameState | undefined {
  if (conspirator(state) !== faction) return undefined
  return withConspiracies(said(state, `${faction} declared ${ambition}, and places a Conspiracy and no marker`), {
    placing: { ambition, resume: undefined },
    declaredIn: state.round,
  })
}

/** For the `declaredUnmarked` hook: the Conspirator has declared an ambition this round. */
export const conspiredThisRound = (state: GameState): boolean =>
  campaignState(state).conspiracies?.declaredIn === state.round

/**
 * For the `interrupt` hook, before play goes on: the Conspirator picks in secret which Conspiracy
 * goes face down on the ambition. It comes before all that answers the declaration, so that Farseers
 * shows them a hand only once they have foretold. While they are asked, `resume` holds what it
 * interrupted, and this answers nothing.
 */
export function askConspiracy(state: GameState, next: Continue): RuleResult | undefined {
  const faction = conspirator(state)
  const { placing, supply } = campaignState(state).conspiracies ?? {}
  if (faction === undefined || placing === undefined || supply === undefined || placing.resume !== undefined) return undefined
  const { ambition } = placing
  return {
    state: withConspiracies(state, { placing: { ambition, resume: next } }),
    continue: C.ask(
      faction,
      FACTION_IDS.flatMap((color) => {
        const left = supply.filter((c) => c === color).length
        if (left === 0) return []
        return [{ type: 'campaign/conspiracy-place', faction, ambition, color, left, label: `Place one that names ${color} (${left} left)` }]
      }),
      `Conspiracies: choose in secret the token to put face down on ${ambition}`,
    ),
  }
}

function performPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const color = action['color'] as FactionId
  const { placing, supply, placed } = held(state)
  const at = supply.indexOf(color)
  if (conspirator(state) !== faction || placing?.resume === undefined || at < 0) {
    throw new Error(`${faction} has no ${color} Conspiracy to place`)
  }
  const { ambition, resume } = placing
  // The log names the ambition and not the color: it is the one thing on the table kept secret.
  return {
    state: withConspiracies(said(state, `${faction} put a Conspiracy face down on ${ambition}`), {
      supply: supply.filter((_, i) => i !== at),
      placed: [...placed, { ambition, color, ruledOut: [] }],
      placing: undefined,
    }),
    continue: resume,
  }
}

// --- Conspiracies: refilling the Court -------------------------------------------------------------

/** The ambition boxes with no ambition marker. */
const unmarked = (state: GameState): readonly Ambition[] =>
  state.ambitions.filter((a) => !state.declared.some((d) => d.ambition === a))

/** "A Guild card you have": any that is not protected, which its player keeps. */
const refills = (state: GameState, faction: FactionId): readonly string[] =>
  securedCards(state, faction).filter((id) => courtCard(id).kind === 'guild' && !isProtected(id))

/**
 * A secure or a ransack (`module.ts`), as `take` resolves it. The Conspirator's own leaves the slot
 * empty until all else it leads to is done, and then they may refill it (`refillAsk`): what `take`
 * drew into it goes back on the deck, unseen.
 */
export function withOwnRefill(
  state: GameState,
  action: Action,
  take: (state: GameState, action: Action) => RuleResult,
): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  if (conspirator(state) !== faction || conspiraciesLeft(state).length === 0 || slot === COUNCIL_SLOT) return take(state, action)
  const top = contentsOf(state.courtCards, CourtPile.deck())[0]
  // Passage Storms, attached to the card, is on the deck only to slide down in its place
  // (`withStorms`), and leaves no slot to refill.
  if (top === PASSAGE_STORMS && campaignState(state).passages?.stormsAttached === true) return take(state, action)
  const was = cardIn(state, slot)
  const result = take(state, { ...action, then: { type: 'campaign/conspirator-refill', faction, slot, then: action['then'] } })
  const drawn = cardIn(result.state, slot)
  // Passage Storms, secured, stays where it is.
  if (drawn === undefined || drawn === was) return result
  return { ...result, state: { ...result.state, courtCards: onTop(result.state.courtCards, drawn, CourtPile.deck()) } }
}

/** The Court refilled from the deck, as it is for everyone. */
function drawRefill(state: GameState, action: Action): RuleResult {
  const slot = action['slot'] as number
  const next = refill(state, slot)
  return { state: next, continue: C.then(refilledWith(action['then'] as Action, cardIn(next, slot))) }
}

/** The way out of each question here: the Court is refilled from the deck, and no token is placed. */
const Draw = (faction: FactionId, slot: number, then: Action): Action => ({
  type: 'campaign/conspirator-draw',
  faction,
  slot,
  then,
  label: 'Draw from the Court deck',
})

/** "When you secure a card, you may refill the Court with a Guild card you have." */
function refillAsk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const then = action['then'] as Action
  if (cardIn(state, slot) !== undefined) return { state, continue: C.then(then) }
  const cards = refills(state, faction)
  if (cards.length === 0 || unmarked(state).length === 0 || conspiraciesLeft(state).length === 0) return drawRefill(state, action)
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...cards.map((card) => ({
          type: 'campaign/conspirator-card',
          faction,
          card,
          slot,
          then,
          label: `Refill the Court with ${courtCard(card).name}`,
        })),
        Draw(faction, slot, then),
      ],
      'Conspiracies: you may refill the Court with a Guild card of yours, to put a Conspiracy face down on an ambition with no marker',
    ),
  }
}

function performCard(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const slot = action['slot'] as number
  const then = action['then'] as Action
  if (!refills(state, faction).includes(card)) throw new Error(`${faction} cannot refill the Court with ${card}`)
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...unmarked(state).map((ambition) => ({
          type: 'campaign/conspirator-box',
          faction,
          ambition,
          card,
          slot,
          then,
          label: `Refill the Court with ${courtCard(card).name}, and put a Conspiracy on ${ambition}`,
        })),
        Draw(faction, slot, then),
      ],
      `Conspiracies: ${courtCard(card).name} refills the Court. Choose the ambition to put a Conspiracy on, one with no marker`,
    ),
  }
}

/** The card goes into the row, and the token is asked for as a declaration's is (`askConspiracy`). */
function performBox(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ambition = action['ambition'] as Ambition
  const card = action['card'] as string
  const slot = action['slot'] as number
  if (
    conspirator(state) !== faction ||
    conspiraciesLeft(state).length === 0 ||
    !refills(state, faction).includes(card) ||
    !unmarked(state).includes(ambition) ||
    cardIn(state, slot) !== undefined
  ) {
    throw new Error(`${faction} cannot refill court slot ${slot} with ${card} for ${ambition}`)
  }
  const refilled: GameState = {
    ...said(state, `${faction} refilled the Court with ${courtCard(card).name}, to place a Conspiracy on ${ambition}`),
    courtCards: move(state.courtCards, card, CourtPile.slot(slot)),
  }
  return {
    state: withConspiracies(refilled, { placing: { ambition, resume: undefined } }),
    continue: C.then(refilledWith(action['then'] as Action, card)),
  }
}

// --- Foiling Conspiracies -------------------------------------------------------------------------

const FOIL = 'campaign/foil'

/**
 * How many guesses securing the card in `slot` gives a Rival: one if it is a Vox card or has the
 * Conspirator's agents on it, and one for each Vox card attached to it.
 */
export function guessesFor(state: GameState, slot: number): number {
  const faction = conspirator(state)
  const card = cardIn(state, slot)
  if (faction === undefined || card === undefined) return 0
  const isVox = (id: string): boolean => courtCard(id).kind === 'vox'
  const agents = agentsOn(state, slot).some((id) => parseFigureId(id).color === faction)
  return (isVox(card) || agents ? 1 : 0) + attachedCards(state, slot).filter(isVox).length
}

/**
 * A secure or a ransack (`module.ts`), with the guesses it gives a Rival of the Conspirator put
 * after all else it leads to. It is counted before anything moves, as an Armistice there first sends
 * the agents elsewhere and then secures again (`commonwealth.ts`): that second time it has its guess.
 */
export function withGuess(state: GameState, action: Action): Action {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  if (conspirator(state) === undefined || conspirator(state) === faction || then.type === FOIL) return action
  const left = guessesFor(state, action['slot'] as number)
  return left === 0 ? action : { ...action, then: { type: FOIL, faction, left, then } }
}

const nth = (n: number): string => ['first', 'second', 'third'][n - 1] ?? `${n}th`

/** "Tycoon", or "Tycoon, the second placed" where the box has more than one. */
export function conspiracyPlace(placed: readonly PlacedConspiracy[], index: number): string {
  const { ambition } = placed[index]!
  const there = placed.filter((c) => c.ambition === ambition)
  return there.length === 1 ? ambition : `${ambition}, the ${nth(there.indexOf(placed[index]!) + 1)} placed`
}

/** "They may guess a facedown Conspiracy token on an ambition box." */
function foilAsk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const left = action['left'] as number
  const then = action['then'] as Action
  const schemer = conspirator(state)
  const placed = placedConspiracies(state)
  if (left <= 0 || schemer === undefined || placed.length === 0) return { state, continue: C.then(then) }
  const options: Action[] = placed.flatMap(({ ambition }, index) =>
    FACTION_IDS.map((color) => ({
      type: 'campaign/foil-guess',
      faction,
      index,
      ambition,
      color,
      left,
      then,
      label: `Guess ${color} for the Conspiracy on ${conspiracyPlace(placed, index)}`,
    })),
  )
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'campaign/foil-pass', faction, then, label: 'Guess nothing' }],
      `Foiling Conspiracies: you may guess the color of a Conspiracy. Right, it goes back to ${schemer}. Wrong, ${schemer} advances ${FOR_A_WRONG_GUESS}` +
        (left === 1 ? '' : `. ${left} guesses left`),
    ),
  }
}

function performGuess(state: GameState, action: Action, advance: Advancing): RuleResult {
  const faction = action['faction'] as FactionId
  const index = action['index'] as number
  const color = action['color'] as FactionId
  const schemer = conspirator(state)
  const { supply, placed, guesses } = held(state)
  const token = placed[index]
  if (schemer === undefined || schemer === faction || token === undefined || token.ambition !== action['ambition']) {
    throw new Error(`${faction} has no such Conspiracy to guess`)
  }
  const where = conspiracyPlace(placed, index)
  const next: Action = { type: FOIL, faction, left: (action['left'] as number) - 1, then: action['then'] }
  if (token.color === color) {
    const foiled = withConspiracies(
      said(state, `${faction} guessed ${color} for the Conspiracy on ${where}, and was right: it goes back to ${schemer}`),
      { supply: returned(supply, [color]), placed: placed.filter((_, i) => i !== index), guesses: guesses + 1 },
    )
    return { state: foiled, continue: C.then(next) }
  }
  const ruledOut = token.ruledOut.includes(color) ? token.ruledOut : [...token.ruledOut, color]
  const wrong = withConspiracies(
    said(state, `${faction} guessed ${color} for the Conspiracy on ${where}, and was wrong: it stays face down`),
    { placed: placed.map((c, i) => (i === index ? { ...c, ruledOut } : c)), guesses: guesses + 1 },
  )
  return { state: advance(wrong, schemer, FOR_A_WRONG_GUESS, 'a wrong guess'), continue: C.then(next) }
}

/**
 * For the `takeBackLock` hook: a guess has been answered, or the Conspiracies revealed. A joined game
 * will not let either be taken back.
 */
export function conspiracyLock(before: GameState, after: GameState): string | undefined {
  const [was, now] = [campaignState(before).conspiracies, campaignState(after).conspiracies]
  if (was === undefined || now === undefined) return undefined
  if (now.guesses > was.guesses) return 'a Conspiracy was guessed at'
  return now.placed.length < was.placed.length ? 'the Conspiracies were revealed' : undefined
}

// --- Scoring Conspiracies ---------------------------------------------------------------------------

/** What the Conspiracies come to as `table` is scored: those still face down, and those revealed. */
function judged(table: GameState): {
  readonly hidden: readonly PlacedConspiracy[]
  readonly revealed: readonly { readonly token: PlacedConspiracy; readonly right: boolean }[]
} {
  const scored = (c: PlacedConspiracy): boolean => table.declared.some((d) => d.ambition === c.ambition)
  const placed = placedConspiracies(table)
  return {
    hidden: placed.filter((c) => !scored(c)),
    revealed: placed
      .filter(scored)
      .map((token) => ({ token, right: table.factions.includes(token.color) && isFirstOrTied(table, token.color, token.ambition) })),
  }
}

/** All of it as one move of the marker, which is back from 0 where the wrong ones are more. */
function conspired(table: GameState): Advance | undefined {
  const { hidden, revealed } = judged(table)
  const right = revealed.filter((r) => r.right).length
  const wrong = revealed.length - right
  const why = [
    ...(hidden.length === 0 ? [] : [`${tokens(hidden.length)} still face down`]),
    ...(right === 0 ? [] : [`${tokens(right)} proved right`]),
    ...(wrong === 0 ? [] : [`${tokens(wrong)} proved wrong`]),
  ]
  const by = hidden.length + right - wrong
  return by === 0 ? undefined : { by, why: why.join(why.length > 2 ? ', ' : ' and ') }
}

/**
 * How many Conspiracies are in boxes with no marker, each worth 1 at the chapter's end as things
 * stand. It is all of the objective's next move that a Rival may know.
 */
export const conspiraciesUnscored = (state: GameState): number => judged(state).hidden.length

/**
 * "After scoring ambitions, reveal all Conspiracies on scored ambitions", and return them: `scored`,
 * by the table the scoring began with. What they are worth is `atScoring`'s.
 */
export function revealConspiracies(table: GameState, scored: GameState): GameState {
  if (conspirator(table) === undefined) return scored
  const { hidden, revealed } = judged(table)
  const lines = revealed.map(
    ({ token, right }) =>
      `The Conspiracy on ${token.ambition} named ${token.color}, who is ${right ? 'first or tied for first: right' : 'not first: wrong'}`,
  )
  return withConspiracies(said(scored, ...lines), {
    supply: returned(
      conspiraciesLeft(table),
      revealed.map(({ token }) => token.color),
    ),
    placed: hidden,
    // The next chapter counts its rounds afresh.
    declaredIn: undefined,
  })
}

/** The Conspirator in Act III: its setup and what a scoring is worth to its final objective. */
export const CONSPIRATOR_ACT_THREE: FateAct = {
  setUp: setUpConspirator,
  atScoring: (table) => conspired(table),
}

/** The Conspirator's own actions, or undefined for one that is not theirs. */
export function perform(state: GameState, action: Action, advance: Advancing): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/conspiracy-place':
      return performPlace(state, action)
    case 'campaign/conspirator-refill':
      return refillAsk(state, action)
    case 'campaign/conspirator-draw':
      return drawRefill(state, action)
    case 'campaign/conspirator-card':
      return performCard(state, action)
    case 'campaign/conspirator-box':
      return performBox(state, action)
    case FOIL:
      return foilAsk(state, action)
    case 'campaign/foil-guess':
      return performGuess(state, action, advance)
    case 'campaign/foil-pass':
      return { state, continue: C.then(action['then'] as Action) }
    default:
      return undefined
  }
}
