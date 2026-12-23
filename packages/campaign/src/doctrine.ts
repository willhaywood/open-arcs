/**
 * The Believer kept for Act II: the Doctrine, the Ideals and Set Doctrine (docs/29 section 7).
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
 *   - **Set Doctrine** (Edict 90, `f08-21`): whoever has The Young Light may turn the Doctrine over.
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
 *
 * The FAQ lets a declaration stand where no Ideal is left to place. There are five Ideals, one to
 * an ambition, so that waits for Act III, where the Guardian adds a sixth ambition (`guardian.ts`).
 *
 * The Resolution card is `BELIEVER_ACT_TWO.resolve`. The cards it names are Act III's, The Prophet
 * among them, so neither side of it is applied yet (`effects.ts`).
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, FAITHFUL_SIDES, THE_YOUNG_LIGHT, isFaithfulCard, securedCards } from '@arcs/engine'
import type { Action, Ambition, FactionId, FaithfulSide, GameState, RuleResult, Suit } from '@arcs/engine'

import { list } from './effects.js'
import type { Effect } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'
import type { Faith } from './state.js'

/** Set Doctrine, Edict 90. */
export const SET_DOCTRINE = 'f08-21'

/** The Doctrine card, by the side showing. */
export const DOCTRINE_CARD: Readonly<Record<FaithfulSide, string>> = { Zeal: 'f08-22a', Wisdom: 'f08-22b' }

/** The Doctrinal Faith law. */
export const DOCTRINAL_FAITH = 'f08-23'

/** Where the objective marker starts, by the number of players. */
export const BELIEVER_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 20, 3: 18, 4: 16 }

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** The Doctrine and the Ideals while the law is in force, or undefined in a game without it. */
export function faithInForce(state: Pick<GameState, 'ext'>): Faith | undefined {
  return lawInForce(state, DOCTRINAL_FAITH) ? campaignState(state).faith : undefined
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

/** Whoever has The Young Light, or undefined if nobody does. */
export const youngLightHolder = (state: GameState): FactionId | undefined =>
  state.factions.find((f) => securedCards(state, f).includes(THE_YOUNG_LIGHT))

/** The Believer in Act II: its setup, what a win is worth, and its Resolution card (`f08-24`). */
export const BELIEVER_ACT_TWO: FateAct = {
  setUp: setUpBeliever,
  onWin: (state, _faction, win) => {
    const ideal = campaignState(state).faith?.ideals[win.ambition]
    if (ideal === undefined || win.power <= 0) return undefined
    return { by: win.power, why: `the Power of winning ${win.ambition}, with its Ideal of ${ideal}` }
  },
  resolve: (state, faction, completed) => {
    const ideals = campaignState(state).faith?.ideals ?? {}
    const placed = state.ambitions.flatMap((a) => (ideals[a] === undefined ? [] : [`${ideals[a]} on ${a}`]))
    const recorded: Effect = {
      kind: 'record',
      text: placed.length === 0 ? 'record that no ambition has an Ideal' : `record the Ideals: ${list(placed)}`,
    }
    return completed
      ? [
          recorded,
          ...(youngLightHolder(state) === faction
            ? ([
                { kind: 'scrap', cards: [THE_YOUNG_LIGHT], named: 'The Young Light' },
                { kind: 'gain', card: 'f08-25', named: 'The Prophet' },
              ] as const)
            : ([{ kind: 'scrap', cards: ['f08-25'], named: 'The Prophet' }] as const)),
          { kind: 'scrap', cards: ['f08-26', 'f08-27', 'f08-28'], named: 'Secret Order, Set Lay Doctrine and Repressed Faith' },
        ]
      : [
          recorded,
          { kind: 'record', text: 'scrap the Ideals that are not on an ambition' },
          { kind: 'scrap', cards: ['f08-25'], named: 'The Prophet' },
          { kind: 'to-court-deck', cards: ['f08-26'], named: 'Secret Order' },
          { kind: 'edict', id: SET_DOCTRINE, on: false, named: 'Set Doctrine' },
          { kind: 'law', id: DOCTRINAL_FAITH, on: false, named: 'Doctrinal Faith' },
          { kind: 'edict', id: 'f08-27', on: true, named: 'Set Lay Doctrine' },
          { kind: 'law', id: 'f08-28', on: true, named: 'Repressed Faith' },
        ]
  },
}

// --- Doctrinal Faith -------------------------------------------------------------------------------

/** For the `playSides` hook: "Faithful action cards must be played on the same side as the Doctrine." */
export function doctrineSides(state: GameState, cardId: string): readonly Suit[] | undefined {
  if (!isFaithfulCard(cardId)) return undefined
  const faith = faithInForce(state)
  return faith === undefined ? undefined : [faith.doctrine]
}

/** Whether the card `faction` last played this round is a Faithful card, face up. Nobody declares between turns. */
function playedFaithful(state: GameState, faction: FactionId): boolean {
  const played = state.roundPlays.filter((p) => p.faction === faction).at(-1)
  return played !== undefined && played.kind !== 'copy' && isFaithfulCard(played.cardId)
}

/** The Ideal that closes `ambition` to `faction` this turn, or undefined where none does. */
export function closedByIdeal(state: GameState, faction: FactionId, ambition: Ambition): FaithfulSide | undefined {
  const faith = faithInForce(state)
  const ideal = faith?.ideals[ambition]
  if (faith === undefined || ideal === undefined || ideal === faith.doctrine) return undefined
  return playedFaithful(state, faction) ? ideal : undefined
}

/** For the `mayDeclare` hook: an ambition with an Ideal that does not match the Doctrine is closed. */
export function idealForbids(state: GameState, faction: FactionId, ambition: Ambition): false | undefined {
  return closedByIdeal(state, faction, ambition) === undefined ? undefined : false
}

/** The Ideal markers there are. */
const IDEALS = 5

/**
 * For the `markerPlaced` hook: an ambition with no Ideal gets one, on the Doctrine's side, while
 * there is one left.
 */
export function placeIdeal(state: GameState, faction: FactionId, ambition: Ambition): GameState | undefined {
  const faith = faithInForce(state)
  if (faith === undefined || faith.ideals[ambition] !== undefined || !playedFaithful(state, faction)) return undefined
  if (Object.keys(faith.ideals).length === IDEALS) return undefined
  return withCampaignState(said(state, `${faction} placed an Ideal of ${faith.doctrine} on ${ambition}`), {
    faith: { ...faith, ideals: { ...faith.ideals, [ambition]: faith.doctrine } },
  })
}

// --- Set Doctrine ----------------------------------------------------------------------------------

/** "The player with The Young Light ... may change the Doctrine": one answer for each side. */
export function performSetDoctrine(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const faith = campaignState(state).faith
  if (faith === undefined) return { state, continue: C.then(then) }
  const holder = youngLightHolder(state)
  if (holder === undefined) {
    return { state: said(state, 'Set Doctrine: nobody has The Young Light'), continue: C.then(then) }
  }
  const options: Action[] = FAITHFUL_SIDES.map((side) => ({
    type: 'campaign/doctrine',
    faction: holder,
    side,
    then,
    label: side === faith.doctrine ? `Leave the Doctrine at ${side}` : `Turn the Doctrine to ${side}`,
  }))
  return { state, continue: C.ask(holder, options, 'you have The Young Light, so you may turn the Doctrine over') }
}

export function performDoctrine(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const side = action['side'] as FaithfulSide
  const faith = campaignState(state).faith
  if (faith === undefined || youngLightHolder(state) !== faction) throw new Error(`${faction} cannot set the Doctrine`)
  const turned = side !== faith.doctrine
  const next = said(state, `Set Doctrine: ${faction} ${turned ? 'turned the Doctrine to' : 'left the Doctrine at'} ${side}`)
  return {
    state: turned ? withCampaignState(next, { faith: { ...faith, doctrine: side } }) : next,
    continue: C.then(action['then'] as Action),
  }
}
