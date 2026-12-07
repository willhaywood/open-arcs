/**
 * Who controls a system, for the map's hover (`components/SystemTip.tsx`).
 *
 * The map draws no control marks; a player who wants to know hovers the system and sees icons:
 * who controls it right now, the fresh ships that decide it (damaged ones do not count), and in a
 * campaign, where Imperial ships stand, the regents who command them on their own turn (the
 * Presence Law).
 *
 * A fresh Imperial ship gives the Empire the system whatever the players have there, so in such a
 * system the players' ships decide nothing. On a regent's own turn the Presence Law lends it that
 * control where it has a piece, which is `commanding`. And for ambitions, objectives and events the
 * system is the First Regent's on anyone's turn (law 14), which is `scoring`.
 *
 * Nothing here decides anything: control is the engine's `rules`, and the Empire's half is the
 * campaign's `controls` and `commandersOf`.
 */

import { CAMPAIGN_MODULE, commandersOf, controls } from '@arcs/campaign'
import { Location, contentsOf, isFaction, parseFigureId, present, rules } from '@arcs/engine'
import type { ColorId, FactionId, GameState, SystemId } from '@arcs/engine'

export interface SystemControl {
  readonly system: SystemId
  /** Who controls it right now, for actions, if anyone. */
  readonly controller: ColorId | undefined
  /** The controller holds it by commanding the Imperial ships on its own turn. */
  readonly commanding: boolean
  /** The fresh ships here by color, the Empire's included, most first. */
  readonly fresh: ReadonlyArray<{ readonly color: ColorId; readonly count: number }>
  /** A campaign system with a fresh Imperial ship: the Empire's control decides, not the players' ships. */
  readonly imperial: boolean
  /** In a campaign where Imperial ships stand: the regents who command them on their own turn. */
  readonly commanders: readonly FactionId[] | undefined
  /**
   * In an Imperial system: who controls it for ambitions, objectives and events, the First Regent,
   * or `null` with none. Elsewhere that is the controller, and this is `undefined`.
   */
  readonly scoring: FactionId | null | undefined
}

export function systemControl(state: GameState, s: SystemId): SystemControl {
  const here = contentsOf(state.figures, Location.system(s))
  const fresh = state.colors
    .map((color) => ({
      color,
      count: here.filter((id) => {
        const f = parseFigureId(id)
        return f.color === color && f.piece === 'Ship' && !state.damaged.includes(id)
      }).length,
    }))
    .filter((f) => f.count > 0)
    .sort((a, b) => b.count - a.count)
  const campaign = state.ruleChain.includes(CAMPAIGN_MODULE)
  const imperial = campaign && fresh.some((f) => f.color === 'empire')
  const controller = state.colors.find((c) => rules(state, c, s))
  return {
    system: s,
    controller,
    commanding: imperial && controller !== undefined && isFaction(controller),
    fresh,
    imperial,
    commanders: campaign && present(state, 'empire', s) ? commandersOf(state, s) : undefined,
    scoring: imperial ? (state.factions.find((f) => controls(state, f, s)) ?? null) : undefined,
  }
}
