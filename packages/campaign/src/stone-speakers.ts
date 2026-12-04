/**
 * Stone-Speakers, the Caretaker's Guild card (Fate Set 5, Act I).
 *
 * "When you declare an ambition, you may end your turn immediately. If you do, take any Golems
 * from Rivals, then roll the event die and resolve Crises if you roll it. (Don't resolve
 * Edicts.)"
 *
 * It acts through the declaration hook, after anything else the declaration sets off (Parade
 * Fleets, Merchant League), and asks on every declaration, since the roll alone may be worth it.
 * Ending the turn drops whatever the turn was going on to and ends it once the dice are done.
 *
 * Readings, each in docs/23 section 23:
 *   - The Golems taken go onto the Golem Hearth, which always has room. A Golem keeps its face.
 *   - "Any Golems" is the holder's choice: one at a time, until they take no more.
 *   - Both dice are rolled, as for an Event: the event die decides, and the number die gives the
 *     cluster a Court Crisis such as Blight Looms acts on. Edicts rolled do nothing.
 */

import { Continue as C, STONE_SPEAKERS, hasGuild, move, openSlots, slotsOf } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import { HEARTH, golemName, golemsHeld, hasHearth, isAwake } from './caretaker.js'
import { RollForCrises } from './events.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const EndTurn = (faction: FactionId): Action => ({ type: 'turn/end', faction })

/**
 * "When you declare an ambition": what the card's holder goes on to once the marker is placed.
 * Only on the holder's own turn: a declaration in a rival's turn (Populist Demands secured through
 * the Steward's Bargain) has no turn of the holder's to end.
 */
export function stoneOnDeclare(state: GameState, faction: FactionId, then: Action): Action | undefined {
  if (state.current !== faction || !hasGuild(state, faction, STONE_SPEAKERS)) return undefined
  return { type: 'campaign/stone-speakers', faction, then }
}

/** "You may end your turn immediately." */
export function performStoneSpeakers(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/stone-end', faction, label: 'End your turn now' },
        { type: 'action/skip', faction, then, label: 'Carry on with your turn' },
      ],
      'Stone-Speakers: end your turn now, take Golems from rivals and roll for Crises?',
    ),
  }
}

export function performStoneEnd(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (!hasGuild(state, faction, STONE_SPEAKERS)) throw new Error(`${faction} does not hold Stone-Speakers`)
  return offerTakes(said(state, `${faction} ended their turn with Stone-Speakers`), faction, true)
}

/** Where a taken Golem goes: the Golem Hearth, or for a holder without it, an empty slot. */
function destination(state: GameState, faction: FactionId): string | undefined {
  return hasHearth(state, faction) ? HEARTH : openSlots(state.resources, slotsOf(state, faction))[0]
}

/** What the table can see of a Golem: a Sleeping one does not show which it is. */
const face = (state: GameState, golem: string): string =>
  isAwake(state, golem) ? `Awake ${golemName(golem)}` : 'Sleeping Golem'

/** "Take any Golems from Rivals": each rival's Golems, one at a time, until no more. */
function offerTakes(state: GameState, faction: FactionId, first: boolean): RuleResult {
  const roll = RollForCrises(faction, EndTurn(faction))
  const to = destination(state, faction)
  const options: Action[] =
    to === undefined
      ? []
      : state.factions
          .filter((r) => r !== faction)
          .flatMap((from) =>
            golemsHeld(state, from).map((golem) => ({
              type: 'campaign/stone-take',
              faction,
              from,
              golem,
              label: `Take ${from}'s ${face(state, golem)}`,
            })),
          )
  if (options.length === 0) {
    const why = to === undefined ? `${faction} has no room for a Golem` : 'no rival has a Golem'
    return { state: first ? said(state, `Stone-Speakers: ${why}`) : state, continue: C.then(roll) }
  }
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'action/skip', faction, then: roll, label: first ? 'Take none' : 'Take no more' }],
      first ? 'Stone-Speakers: take any Golems from rivals' : 'Stone-Speakers: take another Golem?',
    ),
  }
}

export function performStoneTake(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as FactionId
  const golem = action['golem'] as string
  if (from === faction || !golemsHeld(state, from).includes(golem)) throw new Error(`${from} does not have the ${golem}`)
  const to = destination(state, faction)
  if (to === undefined) throw new Error(`${faction} has no room for a Golem`)
  const seen = face(state, golem)
  const next = said(
    { ...state, resources: move(state.resources, golem, to) },
    `${faction} took ${from}'s ${seen} with Stone-Speakers${to === HEARTH ? ', onto the Golem Hearth' : ''}`,
  )
  return offerTakes(next, faction, false)
}
