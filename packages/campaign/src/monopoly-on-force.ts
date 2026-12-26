/**
 * The Admiral kept for Act III (Fate 7; docs/30 section 8.7). Martial Law, the law their setup
 * brings, is `boundByMartialLaw` in `control.ts`, read wherever a Regent's command of the Imperial
 * Fleet is. The cards their Act II Resolution card carries here are in `admiral-cards.ts`.
 *
 *   - **Setup** (objective card, `f07-19`): add Martial Law (`f07-20`) to the rules booklet. The
 *     second copy, `f07-21`, is a reminder to lie by the map, and the same card.
 *   - **Grand ambitions** (`grand-ambitions.ts`), both only while the Admiral is a Regent: control
 *     at least 9 planets, and have more Loyal ships on the map than each Rival.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 8.7 settles:
 *
 *   - **A planet** is any system but a gate, a Broken World too. It is controlled as for an
 *     objective (`controls`), so one with a fresh Imperial ship counts only for a First Regent,
 *     whatever ships the Admiral has there. Imperial Officers adds nothing, as a chapter's end is
 *     nobody's turn.
 *   - **Ships** are a player's own on the map, damaged ones too, and a Flagship is one, on both
 *     sides. Imperial ships are nobody's.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, Location, contentsOf, parseFigureId, system as systemInfo } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import { MARTIAL_LAW, controls } from './control.js'
import type { FateAct } from './fate-acts.js'
import { flagshipSystem } from './flagship.js'
import type { GrandAmbition } from './grand-tests.js'
import { campaignState, isRegent, withCampaignState } from './state.js'

/** "Control at least 9 planets." */
export const PLANETS_TO_HOLD = 9

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

function setUpAdmiral(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { laws } = campaignState(state)
  const next = said(
    state,
    `${faction} is the Admiral: Keep the Monopoly on Force`,
    'Martial Law was added to the rules booklet',
  )
  return {
    state: withCampaignState(next, { laws: [...(laws ?? []), MARTIAL_LAW] }),
    continue: C.then(then),
  }
}

/** The planets `faction` controls for an objective. */
export const planetsHeld = (state: GameState, faction: FactionId): number =>
  state.board.systems.filter((s) => !systemInfo(s).isGate && controls(state, faction, s)).length

/** `faction`'s own ships on the map, fresh or damaged, their Flagship one of them. */
export function shipsOnMap(state: GameState, faction: FactionId): number {
  const ships = state.board.systems.flatMap((s) =>
    contentsOf(state.figures, Location.system(s)).filter((id) => {
      const f = parseFigureId(id)
      return f.color === faction && f.piece === 'Ship'
    }),
  ).length
  return ships + (flagshipSystem(state, faction) === undefined ? 0 : 1)
}

/** Both ask first that the Admiral is a Regent. */
const asRegent =
  (test: GrandAmbition['fulfilled']): GrandAmbition['fulfilled'] =>
  (table, faction, scored) =>
    isRegent(table, faction) ? test(table, faction, scored) : { met: false, why: 'an Outlaw' }

/** The Admiral in Act III: its setup and its two grand ambitions. */
export const ADMIRAL_ACT_THREE: FateAct = {
  setUp: setUpAdmiral,
  grandAmbitions: [
    {
      asks: `Control at least ${PLANETS_TO_HOLD} planets, as a Regent`,
      fulfilled: asRegent((table, faction) => {
        const held = planetsHeld(table, faction)
        return { met: held >= PLANETS_TO_HOLD, why: `${count(held, 'planet')} controlled` }
      }),
    },
    {
      asks: 'More ships on the map than each Rival, as a Regent',
      fulfilled: asRegent((table, faction) => {
        const mine = shipsOnMap(table, faction)
        const most = Math.max(...table.factions.filter((f) => f !== faction).map((f) => shipsOnMap(table, f)))
        return { met: mine > most, why: `${count(mine, 'ship')} to a Rival's ${most}` }
      }),
    },
  ],
}
