/**
 * Council Insiders (Guild, `f01-16`), which the Steward's Act II Resolution card carries into Act
 * III with its objective complete (docs/30 section 5.2). Its holder, on securing a Guild card, may
 * flip a Decided Imperial Council to In Session, or influence one that is In Session.
 *
 * Where the card leaves a choice, this file reads it as follows:
 *
 *   - **Securing Council Insiders itself** does not set it off (the official FAQ).
 *   - **A ransack is a secure too**, as it is for the Council (`court.ts`) and for Guild Overseers.
 *   - **Decided**, the Council may be flipped while it is out of the Court. It goes back there, and
 *     does not resolve this round (the FAQ), as with Council Intrigue's flip. So who secured it
 *     stays noted, and the round's end sees that it is In Session (`events.ts`).
 *   - **The influence is an ordinary one**, with an agent from the supply. With none there, nothing
 *     is asked.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { COUNCIL_INSIDERS, Continue as C, Location, contentsOf, courtCard, hasGuild, parseFigureId, securedCards } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import { campaignState, withCampaignState } from './state.js'

const NAME = 'Council Insiders'

/** The Imperial Council's slot. `court.ts` names it too, and imports this file. */
const COUNCIL = 0

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const guildsHeld = (state: GameState, faction: FactionId): readonly string[] =>
  securedCards(state, faction).filter((id) => courtCard(id).kind === 'guild')

/**
 * For a secure or a ransack: its holder's question, once they have taken a Guild card, before play
 * goes on.
 */
export function afterInsiders(before: GameState, action: Action, result: RuleResult): RuleResult {
  const faction = action['faction'] as FactionId
  if (result.continue.kind !== 'then' || !hasGuild(before, faction, COUNCIL_INSIDERS)) return result
  const had = guildsHeld(before, faction)
  if (guildsHeld(result.state, faction).every((id) => had.includes(id))) return result
  return { ...result, continue: C.then({ type: 'campaign/insiders', faction, then: result.continue.action }) }
}

function performInsiders(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const skip = (label: string): Action => ({ type: 'action/skip', faction, then, label })
  if (campaignState(state).council === 'decided') {
    const flip: Action = { type: 'campaign/insiders-flip', faction, slot: COUNCIL, then, label: 'Flip the Imperial Council to In Session' }
    return {
      state,
      continue: C.ask(faction, [flip, skip('Leave it Decided')], `${NAME}: you may flip the Imperial Council to In Session`),
    }
  }
  const agent = contentsOf(state.figures, Location.reserve(faction)).some((id) => parseFigureId(id).piece === 'Agent')
  if (!agent) return { state, continue: C.then(then) }
  const influence: Action = { type: 'action/influence', faction, slot: COUNCIL, then, label: 'Influence the Imperial Council' }
  return {
    state,
    continue: C.ask(faction, [influence, skip('Do not influence it')], `${NAME}: you may influence the Imperial Council`),
  }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/insiders':
      return performInsiders(state, action)
    case 'campaign/insiders-flip': {
      const line = `${NAME}: ${action['faction'] as FactionId} flipped the Imperial Council to In Session`
      return { state: withCampaignState(said(state, line), { council: 'in session' }), continue: C.then(action['then'] as Action) }
    }
    default:
      return undefined
  }
}
