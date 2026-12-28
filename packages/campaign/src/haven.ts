/**
 * The Pirate kept for Act III (Fate 12; docs/30 section 7.4), whose Haven is a secret for the whole
 * act. The Rumors, and the cards that put agents on them, are in `rumors.ts`, and the Hoard with
 * both sides of its Act II Resolution card in `pirate.ts`.
 *
 *   - **Setup** (objective card, `f12-08a`): shuffle the 2 Rumors Spread into the Court deck. Place
 *     the 2 True and 2 False Rumors face down, each on a different planet. Add Rumors of the Haven
 *     and Sharing Rumors to the rules booklet. The Haven is the planet in the cluster of the one
 *     True Rumor, with the symbol of the other.
 *   - **Grand ambitions** (`f12-08b`; `grand-ambitions.ts`), each with 2 resources on the Pirate
 *     Hoard. To declare, truthfully, that no Rival piece is in the Haven's system. And to declare,
 *     truthfully, that a Loyal piece is.
 *   - **At the end of Act III** each Rival, in turn order, may choose a planet they control. The
 *     True Rumors are shown. A Rival who chose the Haven gains 10 Power, and the Pirate loses 10.
 *     If none did, the Pirate gains 10.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **The Haven is the two True Rumors and nothing else.** It may have a Rumor on it itself. No
 *     state names it before the act ends.
 *   - **Both declarations are one question**, once the declared ambitions are scored, which offers
 *     only what is true. It is asked whenever there are 2 resources to declare on, so that being
 *     asked tells nobody anything. What is declared is public.
 *   - **The Hoard is counted as the scoring began**, before a Rival's Cartel takes from it.
 *   - **A Rival's pieces** are another player's: ships, a Flagship, buildings, tokens, and agents
 *     on Rumors. Free, Imperial and Blight pieces are no player's. An agent of the Pirate's on a
 *     Rumor there is a Loyal piece (the official FAQ).
 *   - **The last guesses** are made in public, once chapter 4 is scored and before anyone has won.
 *     They are not made where a final objective ends the campaign in an earlier chapter. To control
 *     a planet is control for objectives (`control.ts`), so two Rivals never guess the same one.
 *   - **Power may go below 0**, as everywhere.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, CourtPile, Location, contentsOf, parseFigureId, place } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { controls } from './control.js'
import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { chose, grandPower } from './grand-tests.js'
import type { GrandAmbition } from './grand-tests.js'
import { shuffleDeck } from './liaisons.js'
import { planetsInPlay } from './pathfinder.js'
import { hoardTokens } from './pirate.js'
import { RUMORS_OF_THE_HAVEN, SHARING_RUMORS, haven, havenOf, rumored, rumorsOf, withRumors } from './rumors.js'
import { CHAPTERS_IN_ACT, campaignState, withCampaignState } from './state.js'
import type { RumorFace } from './state.js'

/** The two Rumors Spread, shuffled into the Court deck. */
const RUMORS_SPREADS = ['f12-09', 'f12-10'] as const

/** The Rumor tokens, in the order the Pirate is asked for a planet for each. */
export const RUMOR_TOKENS: readonly RumorFace[] = ['cluster', 'symbol', 'false', 'false']

/** The resources the Pirate Hoard must have for either grand ambition. */
export const HOARD_TO_DECLARE = 2

/**
 * What the last guesses are worth: to each Rival who is right, from the Pirate, or to the Pirate.
 */
export const FOR_THE_HAVEN = 10

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

// --- setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card. It stops for the Pirate to place the four Rumors. */
function setUpPirate(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { laws } = campaignState(state)
  const next = said(
    shuffleDeck({ ...state, courtCards: place(state.courtCards, [...RUMORS_SPREADS], CourtPile.deck()) }),
    `${faction} is the Pirate: Laugh at Your Rivals' Folly`,
    'Two Rumors Spread were shuffled into the Court deck',
    'Rumors of the Haven and Sharing Rumors were added to the rules booklet',
  )
  const ready = withCampaignState(next, {
    laws: [...(laws ?? []), RUMORS_OF_THE_HAVEN, SHARING_RUMORS],
    rumors: { placed: [], placing: [], stole: undefined, hoarded: undefined, guesses: undefined, known: undefined },
  })
  return askPlacing(ready, faction, then)
}

const PLACE: Readonly<Record<RumorFace, string>> = {
  cluster: 'Your Haven is in the cluster of the planet you choose',
  symbol: 'Your Haven has the symbol of the planet you choose',
  false: 'Place a False Rumor',
}

/** The ask for the next Rumor's planet. It is the Pirate's alone to see. */
function askPlacing(state: GameState, faction: FactionId, then: Action): RuleResult {
  const placing = rumorsOf(state)?.placing
  if (placing === undefined) throw new Error('the Rumors are placed')
  const face = RUMOR_TOKENS[placing.length]!
  const at = havenOf(state, placing)
  return {
    state,
    continue: C.ask(
      faction,
      planetsInPlay(state)
        .filter((s) => !placing.some((r) => r.system === s))
        .map((system) => ({ type: 'campaign/rumor-place', faction, face, system, then, label: `Place it at ${system}` })),
      `Rumor ${placing.length + 1} of ${RUMOR_TOKENS.length}: ${PLACE[face]}${at === undefined ? '' : `. Your Haven is ${at}`}`,
    ),
  }
}

/** A Rumor placed: the next ask, or with the fourth all of them out, in the map's order. */
function performPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const placing = rumorsOf(state)?.placing
  if (rumored(state) !== faction || placing === undefined || action['face'] !== RUMOR_TOKENS[placing.length]) {
    throw new Error(`${faction} has no such Rumor to place`)
  }
  if (!planetsInPlay(state).includes(system) || placing.some((r) => r.system === system)) {
    throw new Error(`a Rumor cannot be placed at ${system}`)
  }
  const then = action['then'] as Action
  const out = [...placing, { system, face: action['face'] as RumorFace, up: false }]
  if (out.length < RUMOR_TOKENS.length) return askPlacing(withRumors(state, { placing: out }), faction, then)
  // Neither the state's order nor the log's says which token is which.
  const placed = state.board.systems.flatMap((s) => out.filter((r) => r.system === s))
  return {
    state: said(
      withRumors(state, { placed, placing: undefined }),
      `${faction} placed 4 Rumors face down, at ${list(placed.map((r) => r.system))}`,
    ),
    continue: C.then(then),
  }
}

// --- the grand ambitions -------------------------------------------------------------------------

/** What is true of the Haven's system now: no Rival piece in it, and a Loyal piece in it. */
export function havenTruths(state: GameState, faction: FactionId): { readonly empty: boolean; readonly held: boolean } {
  const at = haven(state)
  if (at === undefined) return { empty: false, held: false }
  const players = contentsOf(state.figures, Location.system(at))
    .map((id) => parseFigureId(id).color)
    .filter((color) => state.factions.includes(color as FactionId))
  return { empty: players.every((color) => color === faction), held: players.includes(faction) }
}

/** What the Pirate says of the Haven, of the two declarations they may make. */
type Says = 'both' | 'empty' | 'held' | 'nothing'

const SAYS: Readonly<Record<Says, string>> = {
  both: 'Declare both: no Rival piece there, and a Loyal piece there',
  empty: 'Declare that no Rival piece is there',
  held: 'Declare that a Loyal piece is there',
  nothing: 'Declare nothing',
}

/** The declarations that are true, and saying nothing, which always is. */
function truths(state: GameState, faction: FactionId): readonly Says[] {
  const { empty, held } = havenTruths(state, faction)
  return [...(empty && held ? (['both'] as const) : []), ...(empty ? (['empty'] as const) : []), ...(held ? (['held'] as const) : []), 'nothing']
}

const onHoard = (n: number): string => `${count(n, 'resource')} on the Pirate Hoard`

/**
 * Either grand ambition as the table stands. It tells nobody whether the declaration would be true.
 */
function couldDeclare(table: GameState, faction: FactionId): { met: boolean; why: string } {
  const n = hoardTokens(table, faction).length
  return n < HOARD_TO_DECLARE ? { met: false, why: onHoard(n) } : { met: true, why: `theirs to declare, with ${onHoard(n)}` }
}

/** The question for both. It is asked for the first, and answers the second too. */
const declare: NonNullable<GrandAmbition['choose']> = (state, faction, then) => {
  const n = rumorsOf(state)?.hoarded ?? hoardTokens(state, faction).length
  if (n < HOARD_TO_DECLARE) return { why: onHoard(n) }
  const says = truths(state, faction)
  const pays = `${grandPower(state.chapter, 1)} Power for one, and ${grandPower(state.chapter, 2)} for both`
  return C.ask(
    faction,
    says.map((s): Action => ({ type: 'campaign/haven-declare', faction, says: s, then, label: SAYS[s] })),
    says.length === 1
      ? `Your Haven is ${haven(state)}. There is nothing you could truthfully declare about it`
      : `Your Haven is ${haven(state)}. You may declare what is true there. Chapter ${state.chapter} pays ${pays}`,
  )
}

const EMPTY: GrandAmbition = {
  asks: `Have at least ${HOARD_TO_DECLARE} resources on the Pirate Hoard, and declare that no Rival piece is in the Haven's system`,
  fulfilled: couldDeclare,
  choose: declare,
}

const HELD: GrandAmbition = {
  asks: `Have at least ${HOARD_TO_DECLARE} resources on the Pirate Hoard, and declare that a Loyal piece is in the Haven's system`,
  fulfilled: couldDeclare,
  choose: declare,
}

/** For the scoring, as it begins: how many resources the Hoard has then. */
export function noteHoard(state: GameState): GameState {
  const pirate = state.act === 3 ? rumored(state) : undefined
  return pirate === undefined ? state : withRumors(state, { hoarded: hoardTokens(state, pirate).length })
}

/** The Pirate has answered: both are noted, for `chooseGrandAmbitions` to pay. */
export function havenDeclared(state: GameState, action: Action): GameState {
  const faction = action['faction'] as FactionId
  const says = action['says'] as Says
  if (rumored(state) !== faction || campaignState(state).grandChosen === undefined) {
    throw new Error(`${faction} has nothing to declare`)
  }
  if (!truths(state, faction).includes(says)) throw new Error(`${faction} cannot truthfully declare that`)
  const [empty, held] = [says === 'both' || says === 'empty', says === 'both' || says === 'held']
  const silent = 'nothing declared of the Haven'
  const first = { asks: EMPTY.asks, met: empty, why: empty ? 'declared that no Rival piece is in the Haven' : held ? 'nothing declared of Rivals there' : silent }
  const second = { asks: HELD.asks, met: held, why: held ? 'declared that a Loyal piece is in the Haven' : empty ? 'nothing declared of a Loyal piece there' : silent }
  return chose(chose(state, faction, first), faction, second)
}

// --- the last guesses ----------------------------------------------------------------------------

const CARD = 'The Haven'

/** The planets a Rival may guess: those they control. */
export const guessable = (state: GameState, faction: FactionId): readonly SystemId[] =>
  planetsInPlay(state).filter((s) => controls(state, faction, s))

/**
 * As the end of an Act III chapter is checked, the last guesses: the next Rival's question, or with
 * all of them in, the True Rumors shown and the Power moved. Undefined where none are due, which is
 * before the act's last chapter ends, and once they are settled.
 */
export function lastGuesses(state: GameState): RuleResult | undefined {
  const pirate = rumored(state)
  const rumors = rumorsOf(state)
  if (pirate === undefined || rumors === undefined || rumors.known !== undefined) return undefined
  if (state.act !== 3 || state.chapter !== CHAPTERS_IN_ACT[3]) return undefined
  let next = state
  for (const rival of state.initiativeOrder.filter((f) => f !== pirate)) {
    const guesses = rumorsOf(next)?.guesses ?? []
    if (guesses.some((g) => g.faction === rival)) continue
    const planets = guessable(next, rival)
    if (planets.length > 0) {
      return {
        state: next,
        continue: C.ask(
          rival,
          [
            ...planets.map((system) => ({ type: 'campaign/haven-guess', faction: rival, system, label: `Guess ${system}` })),
            { type: 'campaign/haven-guess', faction: rival, label: 'Make no guess' },
          ],
          `${CARD}: you may guess a planet you control. If it is ${pirate}'s Haven, you gain ${FOR_THE_HAVEN} Power and ${pirate} loses ${FOR_THE_HAVEN}`,
        ),
      }
    }
    next = said(
      withRumors(next, { guesses: [...guesses, { faction: rival, system: undefined }] }),
      `${CARD}: ${rival} controls no planet, and has no guess`,
    )
  }
  return { state: settle(next, pirate), continue: C.then({ type: 'ambition/check-win' }) }
}

function performGuess(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId | undefined
  const rumors = rumorsOf(state)
  const guesses = rumors?.guesses ?? []
  if (rumors === undefined || rumors.known !== undefined || rumored(state) === faction || guesses.some((g) => g.faction === faction)) {
    throw new Error(`${faction} has no guess to make`)
  }
  if (system !== undefined && !guessable(state, faction).includes(system)) throw new Error(`${faction} does not control ${system}`)
  const line = system === undefined ? `${faction} made no guess` : `${faction} guessed ${system}`
  return {
    state: said(withRumors(state, { guesses: [...guesses, { faction, system }] }), `${CARD}: ${line}`),
    continue: C.then({ type: 'ambition/check-win' }),
  }
}

/** "Then show the True Rumors", and the Power that moves. */
function settle(state: GameState, pirate: FactionId): GameState {
  const at = haven(state)
  const rumors = rumorsOf(state)
  if (at === undefined || rumors === undefined) throw new Error('no Haven to show')
  const right = (rumors.guesses ?? []).filter((g) => g.system === at).map((g) => g.faction)
  const power = { ...state.power }
  const add = (f: FactionId, by: number): void => {
    power[f] = (power[f] ?? 0) + by
  }
  for (const f of right) add(f, FOR_THE_HAVEN)
  add(pirate, right.length === 0 ? FOR_THE_HAVEN : -FOR_THE_HAVEN)
  return said(
    withRumors({ ...state, power }, { known: at, placed: rumors.placed.map((r) => (r.face === 'false' ? r : { ...r, up: true })) }),
    `${CARD}: the True Rumors are shown, and ${pirate}'s Haven is ${at}`,
    right.length === 0
      ? `${CARD}: nobody guessed it, and ${pirate} gained ${FOR_THE_HAVEN} Power`
      : `${CARD}: ${list(right)} guessed it and gained ${FOR_THE_HAVEN} Power, and ${pirate} lost ${FOR_THE_HAVEN}`,
  )
}

// --- the act -------------------------------------------------------------------------------------

/** The Pirate in Act III: its setup and its two grand ambitions. */
export const PIRATE_ACT_THREE: FateAct = {
  setUp: setUpPirate,
  grandAmbitions: [EMPTY, HELD],
}

/** This file's own actions, or undefined for any other. The declarations are the scoring's. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/rumor-place':
      return performPlace(state, action)
    case 'campaign/haven-guess':
      return performGuess(state, action)
    default:
      return undefined
  }
}
