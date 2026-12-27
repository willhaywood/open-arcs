/**
 * The Believer kept for Act II: the Doctrine, the Ideals and Set Doctrine (docs/29 section 7), and
 * the three laws on faith and the two edicts that Act II and what follows it can have in force. The
 * Believer's own Act III is in `guide-the-flock.ts`.
 *
 *   - **Setup** (objective card `f08-20`, setup side): take the 5 Ideal markers, each with a Zeal
 *     side and a Wisdom side. Set Doctrine joins the Edicts and Doctrinal Faith the laws. The
 *     Doctrine is Zeal if the Believer has the initiative, and Wisdom if not. Pluralistic Faith
 *     stays in force (`believer.ts`): the printed card scraps it, and the errata removed that.
 *   - **Objective**, 20, 18 or 16 for two, three or four players: each time they win an ambition with
 *     an Ideal on it, 1 for each Power it pays them, the bonus for uncovered city slots included.
 *   - **Doctrinal Faith** (law, `f08-23`), for every player. A Faithful card is played on the
 *     Doctrine's side. On a turn a player plays one, an ambition with no Ideal gets one on the
 *     Doctrine's side as they declare it, and an ambition with the other side's Ideal is closed.
 *   - **Set Doctrine** (Edict 90, `f08-21`): whoever has The Young Light, or The Prophet in its
 *     place, may turn the Doctrine over.
 *   - **Dominant Faith** (law, `f08-30`), over Doctrinal Faith in Act III with a kept Believer: its
 *     rules, and an ambition with an Ideal is closed on the turn of a card that is not Faithful.
 *   - **Repressed Faith** (law, `f08-28`) and **Set Lay Doctrine** (Edict 90, `f08-27`), in place
 *     of Doctrinal Faith and Set Doctrine in Act III where the Believer failed Act II. A Faithful
 *     card is still played on the Doctrine's side. On its turn an ambition with the other side's
 *     Ideal is closed, and so is one with no Ideal, and none is placed. The edict has every player
 *     show the Faithful cards in their hand, and whoever shows the highest may turn the Doctrine
 *     over.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 7 settles:
 *
 *   - **A Copy is face down and has no side**, so the law does not reach it: not for the side, not
 *     for the ambitions closed, and not for the Ideal (section 10, ruling 4).
 *   - **Every way of declaring counts**: the lead's, Galactic Bards', a Prelude's or a Vox card's.
 *     Each asks `mayDeclare` and lands its marker by `takeAmbitionMarker`, whose hooks are here.
 *   - **The Ideal is placed with the declaration**, and asks nothing.
 *   - **An Ideal stays** on its ambition for the rest of the act, declared again or not.
 *   - **Second place and a tie are no win.** The Power counted is what first place paid. The Power
 *     Banners of Hegemony adds as Warlord is scored is that law's, paid to a player who did not
 *     place too, and is not counted.
 *   - **The Young Light used this round** is back with its holder first (`returnPlaced`). With nobody
 *     holding it, the edict passes.
 *   - **Dominant Faith binds however a player declares** (the FAQ), by the card they played that
 *     turn. An Edict declares on nobody's turn, so no card closes an ambition to it. A Faithful
 *     card played face down is a Faithful card (docs/30 section 8.8).
 *
 * The FAQ lets a declaration stand where no Ideal is left to place. There are five Ideals, one to
 * an ambition, so that waits for Act III, where the Guardian adds a sixth ambition (`guardian.ts`).
 *
 * The Resolution card is `BELIEVER_ACT_TWO.resolve`, applied from rules version 51. The Ideals are
 * never taken off the table between the acts, so its record of them needs nothing done.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  CardLocation,
  Continue as C,
  FAITHFUL_SIDES,
  THE_PROPHET,
  THE_YOUNG_LIGHT,
  contentsOf,
  courtCard,
  isFaithfulCard,
  parseCardId,
  securedCards,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, FaithfulSide, GameState, RuleResult, Suit } from '@arcs/engine'

import { list } from './effects.js'
import type { Effect } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, edictInForce, lawInForce, withCampaignState } from './state.js'
import type { Faith } from './state.js'
import { theLight } from './young-light.js'

/** Set Doctrine, Edict 90, and Set Lay Doctrine, in its place where the Believer failed. */
export const SET_DOCTRINE = 'f08-21'
export const SET_LAY_DOCTRINE = 'f08-27'

/** The Doctrine card, by the side showing. */
export const DOCTRINE_CARD: Readonly<Record<FaithfulSide, string>> = { Zeal: 'f08-22a', Wisdom: 'f08-22b' }

/**
 * The Doctrinal Faith law, and the two for Act III: Dominant Faith, which goes over it, and
 * Repressed Faith, which takes its place where the Believer failed.
 */
export const DOCTRINAL_FAITH = 'f08-23'
export const DOMINANT_FAITH = 'f08-30'
export const REPRESSED_FAITH = 'f08-28'

/** The second Secret Order, the Believer's for Act III. */
const SECRET_ORDER_TOO = 'f08-26'

/** Where the objective marker starts, by the number of players. */
export const BELIEVER_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 20, 3: 18, 4: 16 }

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** The Doctrine and the Ideals while a law reads them, or undefined in a game without one. */
export function faithInForce(state: Pick<GameState, 'ext'>): Faith | undefined {
  return lawInForce(state, DOCTRINAL_FAITH) || lawInForce(state, REPRESSED_FAITH) ? campaignState(state).faith : undefined
}

/** "Zeal on Tycoon and Wisdom on Keeper", or undefined where no ambition has an Ideal. */
export function idealsPlaced(state: GameState): string | undefined {
  const ideals = campaignState(state).faith?.ideals ?? {}
  const placed = state.ambitions.flatMap((a) => (ideals[a] === undefined ? [] : [`${ideals[a]} on ${a}`]))
  return placed.length === 0 ? undefined : list(placed)
}

// --- the act ---------------------------------------------------------------------------------------

function setUpBeliever(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = BELIEVER_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Believer has no Act II objective for ${state.factions.length} players`)
  const { edicts, laws, objectives } = campaignState(state)
  const leads = state.initiativeOrder[0] === faction
  const doctrine: FaithfulSide = leads ? 'Zeal' : 'Wisdom'
  const next = said(
    state,
    `${faction} is the Believer: Develop the Ideals of your Faith`,
    'Set Doctrine joined the Edicts',
    'The Doctrinal Faith law is in force for every player',
    `The Doctrine is ${doctrine}, as ${faction} ${leads ? 'has' : 'does not have'} the initiative`,
    `${faction}'s objective marker starts at ${start}`,
  )
  return {
    state: withCampaignState(next, {
      edicts: [...(edicts ?? []), SET_DOCTRINE],
      laws: [...(laws ?? []), DOCTRINAL_FAITH],
      faith: { doctrine, ideals: {} },
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

/** Whoever has The Young Light, or The Prophet in its place, or undefined if nobody does. */
export const youngLightHolder = (state: GameState): FactionId | undefined =>
  state.factions.find((f) => securedCards(state, f).includes(theLight(state)))

/** The Believer in Act II: its setup, what a win is worth, and its Resolution card (`f08-24`). */
export const BELIEVER_ACT_TWO: FateAct = {
  setUp: setUpBeliever,
  onWin: (state, _faction, win) => {
    const ideal = campaignState(state).faith?.ideals[win.ambition]
    if (ideal === undefined || win.power <= 0) return undefined
    return { by: win.power, why: `the Power of winning ${win.ambition}, with its Ideal of ${ideal}` }
  },
  resolve: (state, faction, completed) => {
    const placed = idealsPlaced(state)
    const recorded: Effect = {
      kind: 'record',
      text: placed === undefined ? 'record that no ambition has an Ideal' : `record the Ideals: ${placed}`,
    }
    return completed
      ? [
          recorded,
          ...(youngLightHolder(state) === faction
            ? ([
                { kind: 'scrap', cards: [THE_YOUNG_LIGHT], named: 'The Young Light' },
                { kind: 'gain', card: THE_PROPHET, named: 'The Prophet' },
              ] as const)
            : ([{ kind: 'scrap', cards: [THE_PROPHET], named: 'The Prophet' }] as const)),
          {
            kind: 'scrap',
            cards: [SECRET_ORDER_TOO, SET_LAY_DOCTRINE, REPRESSED_FAITH],
            named: 'Secret Order, Set Lay Doctrine and Repressed Faith',
          },
        ]
      : [
          recorded,
          { kind: 'record', text: 'scrap the Ideals that are not on an ambition' },
          { kind: 'scrap', cards: [THE_PROPHET], named: 'The Prophet' },
          { kind: 'to-court-deck', cards: [SECRET_ORDER_TOO], named: 'Secret Order' },
          { kind: 'edict', id: SET_DOCTRINE, on: false, named: 'Set Doctrine' },
          { kind: 'law', id: DOCTRINAL_FAITH, on: false, named: 'Doctrinal Faith' },
          { kind: 'edict', id: SET_LAY_DOCTRINE, on: true, named: 'Set Lay Doctrine' },
          { kind: 'law', id: REPRESSED_FAITH, on: true, named: 'Repressed Faith' },
        ]
  },
}

// --- Doctrinal Faith, Dominant Faith and Repressed Faith --------------------------------------

/** For the `playSides` hook: "Faithful action cards must be played on the same side as the Doctrine." */
export function doctrineSides(state: GameState, cardId: string): readonly Suit[] | undefined {
  if (!isFaithfulCard(cardId)) return undefined
  const faith = faithInForce(state)
  return faith === undefined ? undefined : [faith.doctrine]
}

/** The card `faction` last played this round. An Edict's declaration reads a table with none. */
const lastPlayed = (state: GameState, faction: FactionId): GameState['roundPlays'][number] | undefined =>
  state.roundPlays.filter((p) => p.faction === faction).at(-1)

/** Whether the card `faction` last played this round is a Faithful card, face up. */
function playedFaithful(state: GameState, faction: FactionId): boolean {
  const played = lastPlayed(state, faction)
  return played !== undefined && played.kind !== 'copy' && isFaithfulCard(played.cardId)
}

/** The Ideal that closes `ambition` to `faction` this turn, or undefined where none does. */
export function closedByIdeal(state: GameState, faction: FactionId, ambition: Ambition): FaithfulSide | undefined {
  const faith = faithInForce(state)
  const ideal = faith?.ideals[ambition]
  if (faith === undefined || ideal === undefined || ideal === faith.doctrine) return undefined
  return playedFaithful(state, faction) ? ideal : undefined
}

/** Whether Dominant Faith closes `ambition`, which has an Ideal, to `faction`'s unfaithful card. */
export function closedToUnfaithful(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  if (!lawInForce(state, DOMINANT_FAITH) || faithInForce(state)?.ideals[ambition] === undefined) return false
  const played = lastPlayed(state, faction)
  return played !== undefined && !isFaithfulCard(played.cardId)
}

/** Whether Repressed Faith closes `ambition`, which has no Ideal, to `faction`'s Faithful card. */
export function closedWithoutIdeal(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  if (!lawInForce(state, REPRESSED_FAITH) || faithInForce(state)?.ideals[ambition] !== undefined) return false
  return playedFaithful(state, faction)
}

/** For the `mayDeclare` hook: an ambition any of the three laws closes to `faction` this turn. */
export function idealForbids(state: GameState, faction: FactionId, ambition: Ambition): false | undefined {
  const closed =
    closedByIdeal(state, faction, ambition) !== undefined ||
    closedToUnfaithful(state, faction, ambition) ||
    closedWithoutIdeal(state, faction, ambition)
  return closed ? false : undefined
}

/** The Ideal markers there are. */
const IDEALS = 5

/**
 * For the `markerPlaced` hook: an ambition with no Ideal gets one, on the Doctrine's side, while
 * there is one left. Repressed Faith places none.
 */
export function placeIdeal(state: GameState, faction: FactionId, ambition: Ambition): GameState | undefined {
  const faith = lawInForce(state, DOCTRINAL_FAITH) ? faithInForce(state) : undefined
  if (faith === undefined || faith.ideals[ambition] !== undefined || !playedFaithful(state, faction)) return undefined
  if (Object.keys(faith.ideals).length === IDEALS) return undefined
  return withCampaignState(said(state, `${faction} placed an Ideal of ${faith.doctrine} on ${ambition}`), {
    faith: { ...faith, ideals: { ...faith.ideals, [ambition]: faith.doctrine } },
  })
}

// --- Set Doctrine and Set Lay Doctrine --------------------------------------------------------

/** `faction`, asked for a side of the Doctrine: one answer for each. */
function askDoctrine(state: GameState, faction: FactionId, faith: Faith, then: Action, why: string): RuleResult {
  const options: Action[] = FAITHFUL_SIDES.map((side) => ({
    type: 'campaign/doctrine',
    faction,
    side,
    then,
    label: side === faith.doctrine ? `Leave the Doctrine at ${side}` : `Turn the Doctrine to ${side}`,
  }))
  return { state, continue: C.ask(faction, options, `${why}, so you may turn the Doctrine over`) }
}

/** "The player with The Young Light ... may change the Doctrine." */
export function performSetDoctrine(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const faith = campaignState(state).faith
  if (faith === undefined) return { state, continue: C.then(then) }
  const holder = youngLightHolder(state)
  const { name } = courtCard(theLight(state))
  if (holder === undefined) return { state: said(state, `Set Doctrine: nobody has ${name}`), continue: C.then(then) }
  return askDoctrine(state, holder, faith, then, `you have ${name}`)
}

/** The Faithful cards in `faction`'s hand, the highest first. */
const faithfulHeld = (state: GameState, faction: FactionId): readonly string[] =>
  contentsOf(state.cards, CardLocation.hand(faction))
    .filter(isFaithfulCard)
    .sort((a, b) => parseCardId(b).strength - parseCardId(a).strength)

/** Whoever has the highest Faithful card in hand. No two have the same number. */
export function highestFaithfulHolder(state: GameState): FactionId | undefined {
  const highest = (f: FactionId): number => {
    const [card] = faithfulHeld(state, f)
    return card === undefined ? 0 : parseCardId(card).strength
  }
  const holders = state.factions.filter((f) => highest(f) > 0)
  return holders.length === 0 ? undefined : holders.reduce((a, b) => (highest(b) > highest(a) ? b : a))
}

/** Set Lay Doctrine: all show their Faithful cards, and whoever shows the highest is asked. */
export function performSetLayDoctrine(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const faith = campaignState(state).faith
  if (faith === undefined) return { state, continue: C.then(then) }
  const highest = highestFaithfulHolder(state)
  if (highest === undefined) {
    return { state: said(state, 'Set Lay Doctrine: nobody has a Faithful card to reveal'), continue: C.then(then) }
  }
  const shown = state.initiativeOrder.flatMap((f) => {
    const held = faithfulHeld(state, f)
    return held.length === 0 ? [] : [`Set Lay Doctrine: ${f} revealed ${list(held.map((id) => courtCard(id).name))}`]
  })
  return askDoctrine(said(state, ...shown), highest, faith, then, 'you revealed the highest Faithful card')
}

export function performDoctrine(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const side = action['side'] as FaithfulSide
  const faith = campaignState(state).faith
  const lay = edictInForce(state, SET_LAY_DOCTRINE)
  const setter = lay ? highestFaithfulHolder(state) : youngLightHolder(state)
  if (faith === undefined || setter !== faction) throw new Error(`${faction} cannot set the Doctrine`)
  const turned = side !== faith.doctrine
  const edict = lay ? 'Set Lay Doctrine' : 'Set Doctrine'
  const next = said(state, `${edict}: ${faction} ${turned ? 'turned the Doctrine to' : 'left the Doctrine at'} ${side}`)
  return {
    state: turned ? withCampaignState(next, { faith: { ...faith, doctrine: side } }) : next,
    continue: C.then(action['then'] as Action),
  }
}
