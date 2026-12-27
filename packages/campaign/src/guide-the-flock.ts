/**
 * The Believer kept for Act III (Fate 8), and Breaking the Faith (docs/30 section 8.8). Dominant
 * Faith is in `doctrine.ts`, with the other laws on faith, and The Prophet in `young-light.ts`.
 *
 *   - **Setup** (objective card, `f08-29`): Dominant Faith (`f08-30`) goes over Doctrinal Faith,
 *     and Breaking the Faith (`f08-31`) joins the rules booklet. The Doctrine turns to the Ideal
 *     with more markers on ambitions, Wisdom on a tie. The Ideals go back on the ambitions they
 *     were on.
 *   - **Grand ambitions** (`grand-ambitions.ts`): 2 or more ambition markers on ambitions with an
 *     Ideal, and all 3.
 *   - **Breaking the Faith** (law): a Rival of the Believer who destroys one of the Believer's
 *     cities may take 1 Ideal off an undeclared ambition.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 8.8 settles:
 *
 *   - **Markers are counted, not ambitions** (the card's note), as the scoring began.
 *   - **The Ideals never leave the table** between the acts, so the setup leaves them where they
 *     are.
 *   - **Breaking the Faith answers any destruction with a player behind it**: with hits, in a
 *     battle or by Galactic Rifles, once they are confirmed, and by Break World. Nobody is behind a
 *     Crisis, or Terror Strike. A gate broken by the Gate Wraith returns its buildings, and
 *     destroys none.
 *   - **One Ideal for each city**, asked one at a time. Leaving the Ideals once is an answer for
 *     them all.
 *   - **An undeclared ambition** has no ambition marker this chapter, so one with a Conspiracy
 *     alone is undeclared.
 *   - **An Ideal removed** is back in its supply, and may be placed again.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, parseFigureId } from '@arcs/engine'
import type { Action, Ambition, FactionId, FaithfulSide, FigureId, GameState, RuleResult } from '@arcs/engine'

import { believer } from './believer.js'
import { DOMINANT_FAITH, faithInForce, idealsPlaced } from './doctrine.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'

/** The law, by its card. */
export const BREAKING_THE_FAITH = 'f08-31'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

// --- the act ----------------------------------------------------------------------------------

function setUpBeliever(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { faith, laws } = campaignState(state)
  if (faith === undefined) throw new Error(`${faction} kept the Believer, and has no Doctrine from Act II`)
  const on = (side: FaithfulSide): number => Object.values(faith.ideals).filter((ideal) => ideal === side).length
  const [zeal, wisdom] = [on('Zeal'), on('Wisdom')]
  const doctrine: FaithfulSide = zeal > wisdom ? 'Zeal' : 'Wisdom'
  const placed = idealsPlaced(state)
  const next = said(
    state,
    `${faction} is the Believer: Guide the Flock`,
    'Dominant Faith went over Doctrinal Faith: a card that is not Faithful declares no ambition with an Ideal',
    'Breaking the Faith was added to the rules booklet',
    `The Doctrine is ${doctrine}, with ${zeal} of Zeal and ${wisdom} of Wisdom on the ambitions`,
    placed === undefined ? 'No ambition has an Ideal' : `The Ideals are where Act II left them: ${placed}`,
  )
  return {
    state: withCampaignState(next, {
      laws: [...(laws ?? []), DOMINANT_FAITH, BREAKING_THE_FAITH],
      faith: { ...faith, doctrine },
    }),
    continue: C.then(then),
  }
}

/** The ambition markers on ambitions that have an Ideal, by whoever placed them. */
export function markersOfFaith(state: GameState): number {
  const ideals = faithInForce(state)?.ideals ?? {}
  return state.declared.filter(({ ambition }) => ideals[ambition] !== undefined).length
}

/** The markers a chapter has, which the second grand ambition asks for all of. */
const ALL_MARKERS = 3

const atLeast = (needed: number) => (table: GameState) => {
  const markers = markersOfFaith(table)
  return { met: markers >= needed, why: `${count(markers, 'marker')} on ambitions with an Ideal` }
}

/** The Believer in Act III: its setup and its two grand ambitions. */
export const BELIEVER_ACT_THREE: FateAct = {
  setUp: setUpBeliever,
  grandAmbitions: [
    { asks: '2 or more ambition markers on ambitions with an Ideal', fulfilled: atLeast(2) },
    { asks: `All ${ALL_MARKERS} ambition markers on ambitions with an Ideal`, fulfilled: atLeast(ALL_MARKERS) },
  ],
}

// --- Breaking the Faith -----------------------------------------------------------------------

/** Whether `piece` is a city of the Believer's, `by` is a Rival of theirs and the law is on. */
export function faithfulCity(state: GameState, by: FactionId, piece: FigureId): boolean {
  if (!lawInForce(state, BREAKING_THE_FAITH) || by === believer(state)) return false
  const f = parseFigureId(piece)
  return f.piece === 'City' && f.color === believer(state)
}

/** Whether a hit being dealt destroys a city of the Believer's. */
export const breaksFaith = (state: GameState, action: Action): boolean =>
  state.damaged.includes(action['target'] as FigureId) &&
  faithfulCity(state, (action['ctx'] as { faction: FactionId }).faction, action['target'] as FigureId)

/** A Rival destroyed a city of the Believer's with a hit: noted until they confirm the hits. */
export function noteFaithBroken(state: GameState, action: Action): GameState {
  const { faction: by } = action['ctx'] as { faction: FactionId }
  return withCampaignState(state, { faithBroken: { by, cities: (campaignState(state).faithBroken?.cities ?? 0) + 1 } })
}

/** The question for `cities` of the Believer's that `faction` has destroyed, and then `then`. */
export const BreakFaith = (faction: FactionId, cities: number, then: Action): Action => ({
  type: 'campaign/break-faith',
  faction,
  cities,
  then,
})

/**
 * The hits are dealt and the damage confirmed: whoever destroyed cities of the Believer's is asked
 * about the Ideals. Then `finish`, the battle's own end, goes on. Undefined where none was.
 */
export function settleFaithBroken(state: GameState, finish: Action): RuleResult | undefined {
  const broken = campaignState(state).faithBroken
  if (broken === undefined) return undefined
  return {
    state: withCampaignState(state, { faithBroken: undefined }),
    continue: C.then(BreakFaith(broken.by, broken.cities, finish)),
  }
}

/** The ambitions an Ideal may be taken off: those with one and no ambition marker. */
export function removableIdeals(state: GameState): readonly Ambition[] {
  const ideals = faithInForce(state)?.ideals ?? {}
  return state.ambitions.filter((a) => ideals[a] !== undefined && !state.declared.some((d) => d.ambition === a))
}

/** "The destroying player may remove 1 Ideal token from an undeclared ambition": which, or none. */
function performBreakFaith(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const cities = action['cities'] as number
  const then = action['then'] as Action
  const open = removableIdeals(state)
  if (open.length === 0) {
    const none = `Breaking the Faith: ${faction} destroyed a city of the Believer's, and no undeclared ambition has an Ideal`
    return { state: said(state, none), continue: C.then(then) }
  }
  const { ideals } = faithInForce(state)!
  const more = cities > 1 ? `, for the first of ${cities} cities` : ''
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...open.map((ambition) => ({
          type: 'campaign/remove-ideal',
          faction,
          ambition,
          cities,
          then,
          label: `Remove the Ideal of ${ideals[ambition]} from ${ambition}`,
        })),
        { type: 'campaign/leave-ideals', faction, then, label: 'Leave the Ideals' },
      ],
      `Breaking the Faith: you destroyed a city of the Believer's, so you may remove 1 Ideal${more}`,
    ),
  }
}

function performRemoveIdeal(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ambition = action['ambition'] as Ambition
  const cities = action['cities'] as number
  const then = action['then'] as Action
  const { faith } = campaignState(state)
  if (faith === undefined || !removableIdeals(state).includes(ambition)) {
    throw new Error(`${faction} cannot remove an Ideal from ${ambition}`)
  }
  const { [ambition]: ideal, ...ideals } = faith.ideals
  return {
    state: withCampaignState(said(state, `Breaking the Faith: ${faction} removed the Ideal of ${ideal} from ${ambition}`), {
      faith: { ...faith, ideals },
    }),
    continue: C.then(cities > 1 ? BreakFaith(faction, cities - 1, then) : then),
  }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/break-faith':
      return performBreakFaith(state, action)
    case 'campaign/remove-ideal':
      return performRemoveIdeal(state, action)
    case 'campaign/leave-ideals':
      return {
        state: said(state, `Breaking the Faith: ${action['faction'] as FactionId} left the Ideals`),
        continue: C.then(action['then'] as Action),
      }
    default:
      return undefined
  }
}
