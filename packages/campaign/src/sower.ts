/**
 * The Partisan kept for Act III (Fate 6), and Sower of Division (docs/30 section 8.6). The cards
 * their Act II Resolution card carries there are in `terror.ts`.
 *
 *   - **Setup** (objective card, `f06-24`): gain Sower of Division.
 *   - **Grand ambitions** (`grand-ambitions.ts`): more Guild cards than each Rival, and the
 *     initiative marker.
 *   - **Sower of Division** (lore, `f06-25`): when a round ends and its holder gets the initiative
 *     marker from Surpassing, they may put 1 of their agents on an empty Outrage slot of a Rival.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 8.6 settles:
 *
 *   - **From Surpassing** is taking the marker from another player as the round ends, with the
 *     highest card of the lead suit and nobody having seized. A marker kept is not got, as the FAQ
 *     has it for the Partisan's first objective, and one that comes by a pass or a seize is not
 *     from Surpassing. A 7 that Surpasses is a seize.
 *   - **The holder chooses** the Rival and the type, which that Rival must not be Outraged in
 *     already. The agent is one in the holder's supply. With none there, nothing is asked.
 *   - **The Rival is Outraged in that type** in every way, but Provoked nothing: they discard no
 *     resource and no Guild card, and nothing that follows a Provoke Outrage does.
 *   - **When that Outrage is cleared** the agent goes back to its owner's supply (`clearOutrage`).
 *   - **It works for whoever holds it**, and before the Council, an Event and the scoring.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  RESOURCES,
  SOWER_OF_DIVISION,
  contentsOf,
  courtCard,
  hasLore,
  isOutraged,
  move,
  parseFigureId,
  securedCards,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

// --- the act -------------------------------------------------------------------------------------

function setUpPartisan(state: GameState, faction: FactionId, then: Action): RuleResult {
  const next: GameState = {
    ...said(state, `${faction} is the Partisan: Form a Dominant Power Bloc`, `${faction} gained Sower of Division`),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), SOWER_OF_DIVISION] },
  }
  return { state: next, continue: C.then(then) }
}

const guilds = (state: GameState, faction: FactionId): number =>
  securedCards(state, faction).filter((id) => courtCard(id).kind === 'guild').length

/** The Partisan in Act III: its setup and its two grand ambitions. */
export const PARTISAN_ACT_THREE: FateAct = {
  setUp: setUpPartisan,
  grandAmbitions: [
    {
      asks: 'More Guild cards than each Rival',
      fulfilled: (table, faction) => {
        const mine = guilds(table, faction)
        const most = Math.max(...table.factions.filter((f) => f !== faction).map((f) => guilds(table, f)))
        return { met: mine > most, why: `${count(mine, 'Guild card')} to a Rival's ${most}` }
      },
    },
    {
      asks: 'Hold the initiative marker',
      fulfilled: (table, faction) => {
        // A seize takes the marker at once, and the order of play turns to its new holder as the
        // round ends, which is before a chapter is scored.
        const holder = table.seized ?? table.initiativeOrder[0]
        return holder === faction
          ? { met: true, why: 'the initiative marker held' }
          : { met: false, why: `the initiative marker with ${String(holder)}` }
      },
    },
  ],
}

// --- Sower of Division ---------------------------------------------------------------------------

/** The types each Rival of `faction` is not Outraged in: the Outrage slots an agent may go on. */
export function sowable(state: GameState, faction: FactionId): readonly { rival: FactionId; resource: Resource }[] {
  return state.factions
    .filter((rival) => rival !== faction)
    .flatMap((rival) => RESOURCES.filter((r) => !isOutraged(state, rival, r)).map((resource) => ({ rival, resource })))
}

const agentInSupply = (state: GameState, faction: FactionId): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')

/**
 * After a round has ended: the holder of Sower of Division is asked, if the end of the round
 * brought them the marker from Surpassing. `before` is the table the round ended on. What the end
 * leads to, the next round, the Council, an Event or the chapter's end, waits for their answer.
 */
export function afterSurpassed(before: GameState, result: RuleResult): RuleResult {
  const { state } = result
  const taker = state.initiativeOrder[0]
  if (taker === undefined || before.seized !== undefined || before.initiativeOrder[0] === taker) return result
  if (!hasLore(state, taker, SOWER_OF_DIVISION)) return result
  if (result.continue.kind !== 'then') {
    throw new Error(`the round's end was expected to step on, not to ${result.continue.kind}`)
  }
  const then = result.continue.action
  const slots = sowable(state, taker)
  if (slots.length === 0) return result
  if (agentInSupply(state, taker) === undefined) {
    return { ...result, state: said(state, `Sower of Division: ${taker} has no agent in supply to place`) }
  }
  return {
    state,
    continue: C.ask(
      taker,
      [
        ...slots.map(({ rival, resource }) => ({
          type: 'campaign/sow',
          faction: taker,
          rival,
          resource,
          then,
          label: `Place an agent on ${rival}'s ${resource} Outrage slot`,
        })),
        { type: 'action/skip', faction: taker, then, label: 'Decline' },
      ],
      "Sower of Division: you got the initiative from Surpassing, so you may place an agent on a Rival's empty Outrage slot",
    ),
  }
}

function performSow(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const resource = action['resource'] as Resource
  const agent = agentInSupply(state, faction)
  if (!hasLore(state, faction, SOWER_OF_DIVISION)) throw new Error(`${faction} does not hold Sower of Division`)
  if (agent === undefined) throw new Error(`${faction} has no agent in supply to place`)
  if (!sowable(state, faction).some((s) => s.rival === rival && s.resource === resource)) {
    throw new Error(`${rival}'s ${resource} Outrage slot is not one ${faction} may place an agent on`)
  }
  return {
    state: {
      ...said(state, `${faction} placed an agent on ${rival}'s ${resource} Outrage slot (Sower of Division)`),
      figures: move(state.figures, agent, Location.outrage(rival, resource)),
      outraged: { ...state.outraged, [rival]: [...(state.outraged[rival] ?? []), resource] },
    },
    continue: C.then(action['then'] as Action),
  }
}

/** This file's own action, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  return action.type === 'campaign/sow' ? performSow(state, action) : undefined
}
