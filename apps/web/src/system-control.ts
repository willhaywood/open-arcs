/**
 * Who controls a system, for the map's hover (`components/SystemTip.tsx`).
 *
 * The map draws no control marks; a player who wants to know hovers the system and sees icons:
 * who controls it right now, the fresh ships that decide it, and in a campaign, where Imperial
 * ships stand, the regents who command them on their own turn (the Presence Law). A campaign
 * Flagship is a fresh ship of its player's, and is shown beside theirs.
 *
 * Damaged ships are shown apart, as they decide nothing. Leaving them out read as a miscount, and
 * a system with only damaged ships read as empty. The cities and starports here are shown too, and
 * decide nothing either.
 *
 * A fresh Imperial ship gives the Empire the system whatever the players have there, so in such a
 * system the players' ships decide nothing. On a regent's own turn the Presence Law lends it that
 * control where it has a piece, which is `commanding`. And for ambitions, objectives and events the
 * system is the First Regent's on anyone's turn (law 14), which is `scoring`.
 *
 * Regents Martial Law keeps from that command are `barred`, so that the hover can say why they have
 * none. And those Closed Economy keeps from taxing a city here are `untaxed`.
 *
 * In a cluster with one of the Warden's Seats, its Lord and their Vassals are shown too: who may
 * tax any city there, and whose attacks on whom provoke Outrage. And whether a Feast Day keeps the
 * players there from harming each other. At a planet under Empathy for All, those with a resource
 * of its type are `empathic`: any harm they do there provokes Outrage. And under Ceasefires,
 * whether the cluster is at Peace, with who has the Weapon that harm there costs.
 *
 * Nothing here decides anything: control is the engine's `rules`, and the Empire's half is the
 * campaign's `controls` and `commandersOf`.
 */

import {
  CAMPAIGN_MODULE,
  DEAD_LIVE,
  barredFrom,
  campaignState,
  closedTo,
  commandersOf,
  controls,
  empathyProvokes,
  feastOn,
  flagshipSystem,
  lordOf,
  peaceAt,
  vassalsIn,
  warring,
  weaponsToSpend,
} from '@arcs/campaign'
import { Location, TWISTED_PASSAGE, contentsOf, isFaction, parseFigureId, present, rules, system } from '@arcs/engine'
import type { ColorId, FactionId, GameState, SystemId } from '@arcs/engine'

export interface SystemControl {
  readonly system: SystemId
  /** Who controls it right now, for actions, if anyone. */
  readonly controller: ColorId | undefined
  /** The controller holds it by commanding the Imperial ships on its own turn. */
  readonly commanding: boolean
  /**
   * The fresh ships here by color, the Empire's included, most first. `flagship` is set where the
   * color's Flagship stands here too: it counts as one more, and is not in `count`.
   */
  readonly fresh: ReadonlyArray<{ readonly color: ColorId; readonly count: number; readonly flagship?: true }>
  /** The damaged ships here by color, most first, the Empire's too. None counts for control. */
  readonly damaged: ReadonlyArray<{ readonly color: ColorId; readonly count: number }>
  /** The cities and starports here, in the colors' order, each color's cities first. */
  readonly buildings: ReadonlyArray<{ readonly color: ColorId; readonly piece: 'City' | 'Starport'; readonly damaged: boolean }>
  /** A campaign system with a fresh Imperial ship: the Empire's control decides, not the players' ships. */
  readonly imperial: boolean
  /** In a campaign where Imperial ships stand: the regents who command them on their own turn. */
  readonly commanders: readonly FactionId[] | undefined
  /** The regents with a piece here whom Martial Law keeps from it, where there are any. */
  readonly barred: readonly FactionId[] | undefined
  /** Whom Closed Economy keeps from taxing a city here, where a city stands and there are any. */
  readonly untaxed: readonly FactionId[] | undefined
  /** Whose harm here Empathy for All makes provoke Outrage, where there are any. */
  readonly empathic: readonly FactionId[] | undefined
  /**
   * With Ceasefires in play: at Peace, whoever has a Weapon to spend on harm here, or `'war'`. The
   * map's center is in no cluster, so it is `undefined` there.
   */
  readonly ceasefire: 'war' | readonly FactionId[] | undefined
  /**
   * In an Imperial system: who controls it for ambitions, objectives and events, the First Regent,
   * or `null` with none. Elsewhere that is the controller, and this is `undefined`.
   */
  readonly scoring: FactionId | null | undefined
  /**
   * In a campaign with the Warden, in a cluster with a Seat: its Lord, their Vassals there, and
   * whether a Feast Day in the Court keeps players from harming each other in it.
   */
  readonly fief: { readonly lord: FactionId; readonly vassals: readonly FactionId[]; readonly feast: boolean } | undefined
  /**
   * For the map's center once a gate is broken: the symbol on the event die, whose planets it leads
   * to, and the ships on The Dead Live, which come back to it after the ambitions are scored.
   */
  readonly passage:
    | { readonly exit: string; readonly dead: ReadonlyArray<{ readonly color: ColorId; readonly count: number }> }
    | undefined
}

export function systemControl(state: GameState, s: SystemId): SystemControl {
  const here = contentsOf(state.figures, Location.system(s))
  const ships = (color: ColorId, damaged: boolean): number =>
    here.filter((id) => {
      const f = parseFigureId(id)
      return f.color === color && f.piece === 'Ship' && state.damaged.includes(id) === damaged
    }).length
  const worth = (f: { count: number; flagship?: true }): number => f.count + (f.flagship === true ? 1 : 0)
  const fresh = state.colors
    .map((color) => ({
      color,
      count: ships(color, false),
      ...(isFaction(color) && flagshipSystem(state, color) === s ? { flagship: true as const } : {}),
    }))
    .filter((f) => worth(f) > 0)
    .sort((a, b) => worth(b) - worth(a))
  const damaged = state.colors
    .map((color) => ({ color, count: ships(color, true) }))
    .filter((d) => d.count > 0)
    .sort((a, b) => b.count - a.count)
  const buildings = state.colors.flatMap((color) =>
    (['City', 'Starport'] as const).flatMap((piece) =>
      here
        .filter((id) => parseFigureId(id).color === color && parseFigureId(id).piece === piece)
        .map((id) => ({ color, piece, damaged: state.damaged.includes(id) })),
    ),
  )
  const campaign = state.ruleChain.includes(CAMPAIGN_MODULE)
  const imperial = campaign && fresh.some((f) => f.color === 'empire')
  const controller = state.colors.find((c) => rules(state, c, s))
  const { cluster } = system(s)
  const lord = lordOf(state, cluster)
  const barred = campaign ? barredFrom(state, s) : []
  const city = here.some((id) => parseFigureId(id).piece === 'City')
  const untaxed = campaign && city ? state.factions.filter((f) => closedTo(state, f, s) !== undefined) : []
  const empathic = campaign ? state.factions.filter((f) => empathyProvokes(state, f, s) !== undefined) : []
  const ceasefire = !campaign
    ? undefined
    : peaceAt(state, s) !== undefined
      ? state.factions.filter((f) => weaponsToSpend(state, f).length > 0)
      : warring(state).includes(system(s).cluster)
        ? ('war' as const)
        : undefined
  const { passages } = campaignState(state)
  const dead = passages === undefined ? [] : contentsOf(state.figures, DEAD_LIVE).map((id) => parseFigureId(id).color)
  return {
    system: s,
    controller,
    commanding: imperial && controller !== undefined && isFaction(controller),
    fresh,
    damaged,
    buildings,
    imperial,
    commanders: campaign && present(state, 'empire', s) ? commandersOf(state, s) : undefined,
    barred: barred.length > 0 ? barred : undefined,
    untaxed: untaxed.length > 0 ? untaxed : undefined,
    empathic: empathic.length > 0 ? empathic : undefined,
    ceasefire,
    scoring: imperial ? (state.factions.find((f) => controls(state, f, s)) ?? null) : undefined,
    fief: lord === undefined ? undefined : { lord, vassals: vassalsIn(state, cluster), feast: feastOn(state) },
    passage:
      passages === undefined || s !== TWISTED_PASSAGE
        ? undefined
        : {
            exit: passages.exit,
            dead: ([...state.factions, 'empire'] as const)
              .map((color) => ({ color, count: dead.filter((c) => c === color).length }))
              .filter((d) => d.count > 0),
          },
  }
}
