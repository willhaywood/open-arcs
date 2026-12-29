/**
 * An event, a step at a time (campaign rulebook p13 and p18).
 *
 * The dice, each system's Blight Crisis, each Fate Crisis and each Vox card's Crisis are each a stop. The step is
 * resolved, the state is its result, `CampaignState.step` says what happened and by which
 * numbers, and the player who rolled the dice is asked one thing: to go on. So the table sees
 * each step on the board before the next one changes it, and every step is in the journal.
 *
 * The Edicts stop the same way, after the Imperial Demand and after the Imperial Action, or once
 * on a changed Policy, and the First Regent sends them on: the Council's Edicts are chosen, not
 * rolled for, so there is no roller to ask. Under the Imperial Quorum the Regent who took the part
 * does (`quorum.ts`).
 *
 * This module is the stop itself and the dice's. The Blight and Fate Crises are `events.ts`, the
 * Court's are `court.ts`, and the Edicts' are `edicts.ts`.
 */

import {
  ARMISTICE,
  CAMPAIGN_VOX,
  CARRIED_VOX,
  Continue as C,
  CourtPile,
  EMPATHS_VISION,
  FATE_VOX,
  Location,
  PASSAGE_STORMS,
  attachedCards,
  contentsOf,
  courtSlots,
  loreActive,
  parseFigureId,
  rulesOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { sparedBlightCrisis } from './control.js'
import { fateCrises } from './magnate.js'
import { stormsAttachedAt } from './passages.js'
import { campaignState, withCampaignState } from './state.js'
import type { EventRoll, EventStep } from './state.js'

/** The one thing asked at a stop, but for Empath's Vision's reroll of its dice. */
export const EVENT_CONTINUE = 'campaign/event-continue'

/**
 * Stop on a step that has been resolved: hold it for the table, and ask the player who rolled
 * the dice, or `by` where someone else runs the step, to go on to `then`. `rerolls` are what
 * Empath's Vision offers beside that.
 */
export function pause(
  state: GameState,
  step: EventStep,
  then: Action,
  prompt: string,
  by?: FactionId,
  rerolls: readonly Action[] = [],
): RuleResult {
  const asked = by ?? campaignState(state).lastEvent?.roller
  if (asked === undefined) throw new Error('an event step with no roll of the dice before it')
  return {
    state: withCampaignState(state, { step }),
    continue: C.ask(asked, [{ type: EVENT_CONTINUE, faction: asked, then, label: 'Continue' }, ...rerolls], prompt),
  }
}

/** The stop is read: the step is put away and the event goes on. */
export function performEventContinue(state: GameState, action: Action): RuleResult {
  return { state: withCampaignState(state, { step: undefined }), continue: C.then(action['then'] as Action) }
}

const has = (state: GameState, s: SystemId, test: (piece: string, color: string) => boolean): boolean =>
  contentsOf(state.figures, Location.system(s)).some((id) => {
    const f = parseFigureId(id)
    return test(f.piece, f.color)
  })

/**
 * The systems with Blight in them, in board order: those where a ship stands with it, which a
 * Blight Crisis hits, and those where none does. Only Imperial ships and the players' are hit, a
 * Flagship among them, which takes its hits on its board.
 *
 * While Imperial Protectors is in force, a system the Empire controls has no Blight Crisis: it is
 * `spared`, which is there only when a system is, so that a game without the law keeps its state.
 */
export function blightGround(state: GameState): { struck: SystemId[]; quiet: SystemId[]; spared?: SystemId[] } {
  const hit = ['empire', ...state.factions]
  const struck: SystemId[] = []
  const quiet: SystemId[] = []
  const spared: SystemId[] = []
  for (const s of state.board.systems) {
    if (!has(state, s, (piece) => piece === 'Blight')) continue
    const ships = has(state, s, (piece, color) => (piece === 'Ship' || piece === 'Flagship') && hit.includes(color))
    if (ships && sparedBlightCrisis(state, s)) spared.push(s)
    else (ships ? struck : quiet).push(s)
  }
  return spared.length === 0 ? { struck, quiet } : { struck, quiet, spared }
}

/**
 * Whether a system is in a cluster, for Blight Fury's Anger, which has the Crises of one alone
 * (`blight-hunger.ts`). With no cluster every system is, as for an event's.
 */
export const inCluster =
  (cluster: number | undefined) =>
  (s: SystemId): boolean =>
    cluster === undefined || systemInfo(s).cluster === cluster

/**
 * Whether a Court card is one of the campaign's Vox cards that has a Crisis: Act I's, those an Act
 * I Resolution card carries into Act II, and those a kept fate's setup adds then. All of them do
 * but an Armistice, which says it has none (`commonwealth.ts`).
 */
export function hasCrisis(card: string): boolean {
  if (rulesOf(card) === ARMISTICE) return false
  return [CAMPAIGN_VOX, CARRIED_VOX, FATE_VOX].some((cards) => cards.some((c) => c.id === card))
}

/**
 * The Vox cards in the Court, left to right, and after a card those attached to it: the Diplomatic
 * Fiasco Guilds Decry Terror put on the Council (`terror.ts`), and Passage Storms last.
 */
function voxInCourt(state: GameState): string[] {
  const storms = stormsAttachedAt(state)
  return [0, ...courtSlots(state.factions.length)].flatMap((slot) => [
    ...contentsOf(state.courtCards, CourtPile.slot(slot)).slice(0, 1).filter(hasCrisis),
    ...attachedCards(state, slot).filter((card) => card !== PASSAGE_STORMS && hasCrisis(card)),
    ...(storms === slot ? [PASSAGE_STORMS] : []),
  ])
}

/** What the event dice are rolled for: an Event, the Council's Crises, or Stone-Speakers. */
export type RolledFor = Extract<EventStep, { kind: 'roll' }>['from']

/** Which of the two dice are rolled again. */
export type EventDice = 'event' | 'number' | 'both'

const DICE_NAMED: Record<EventDice, string> = { event: 'the event die', number: 'the number die', both: 'both dice' }

/** The dice by name, for a label and the log. */
export const diceNamed = (dice: EventDice): string => DICE_NAMED[dice]

/**
 * Empath's Vision, while Empath is declared: whoever rolled the dice may roll any of them again,
 * once. With Edicts showing, the number die alone would change nothing.
 */
function rerolls(state: GameState, rolled: EventRoll, from: RolledFor, then: Action): Action[] {
  if (!loreActive(state, rolled.roller, EMPATHS_VISION)) return []
  const dice: readonly EventDice[] = rolled.outcome === 'crises' ? ['event', 'number', 'both'] : ['event', 'both']
  return dice.map((which) => ({
    type: 'campaign/event-reroll',
    faction: rolled.roller,
    dice: which,
    from,
    then,
    label: `Empath's Vision: roll ${diceNamed(which)} again`,
  }))
}

/**
 * The stop after the dice, and then the Crises or the Edicts they show, and `then`. Stone-Speakers
 * resolves no Edicts. `state` is the state with the roll in it; what the roll leads to is read off
 * the table here, since nothing is chosen between the dice and the Blight but a reroll, after
 * which this is the stop `again`.
 */
export function pauseOnRoll(state: GameState, from: RolledFor, then: Action, again = false): RuleResult {
  const rolled = campaignState(state).lastEvent
  if (rolled === undefined) throw new Error('the dice have not been rolled')
  const crises = rolled.outcome === 'crises'
  const on: Action = crises
    ? { type: 'campaign/crises', then }
    : from === 'stone-speakers'
      ? then
      : { type: 'campaign/edicts', then }
  const ground = crises ? blightGround(state) : { struck: [], quiet: [] }
  return pause(
    state,
    { kind: 'roll', from, ...ground, fate: crises ? fateCrises(state) : [], vox: crises ? voxInCourt(state) : [] },
    on,
    crises ? 'The event dice: the Crises' : from === 'stone-speakers' ? 'The event dice: Edicts, not resolved' : 'The event dice: the Edicts',
    undefined,
    again ? [] : rerolls(state, rolled, from, then),
  )
}

/** Open a Vox card's Crisis, so that what it does from here can mark its step. */
export function openCourtStep(state: GameState, card: string, slot: number): GameState {
  return withCampaignState(state, { step: { kind: 'court', card, slot, lines: [], systems: [] } })
}

/** Mark systems on the Court Crisis or the part of the Edicts being resolved. Nothing, outside one. */
export function markStep(state: GameState, systems: readonly SystemId[]): GameState {
  const step = campaignState(state).step
  if (step?.kind !== 'court' && step?.kind !== 'edict') return state
  return withCampaignState(state, { step: { ...step, systems: [...new Set([...step.systems, ...systems])] } })
}
