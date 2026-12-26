/**
 * A regent attacking beside Imperial ships: with them, or alone. And the holder of Judge's Chosen
 * beside the Judge's ships: whose attack.
 *
 * The Imperial Truce (law 16): "Regents **may** add Imperial ships when attacking in battle but
 * **must** add them when defending." The rulebook's example (p11) has the regent that "may add" the
 * Imperial ship to its Loyal ones, and the reference implementation asks at every such battle,
 * "alone" or "using" the Empire, all of them or none (game-battle.scala:75).
 *
 * The choice is not only a smaller fleet. Hits beyond what the regent's own ships can take are
 * lost when it attacks alone, and must land on the Imperial ships when it does not, which can cost
 * the Empire its hold on the system.
 *
 * So a regent with ships of its own in a system holding Imperial ships is asked, of each target,
 * whether to attack with the Imperial ships or alone. With none of its own there it can only
 * attack with them, and is not asked. A Flagship with a fresh starport on its board is a ship that
 * can attack alone, and one without collects no dice and is not (`flagship.ts`). Defending, a
 * regent is never asked: the Imperial ships always fight (`laws.ts`).
 *
 * The answer is kept for that one battle (`regentAttack` in the campaign's state), which
 * `battleFleet` reads: the railgun volley, the dice, the self-hits and the Admiral's objective all
 * see the fleet the regent chose. Imperial ships it brings stay in the fleet until the battle ends,
 * as the reference implementation fixes the fleet when the battle is declared. Without the answer
 * they would leave it the moment the regent's last ship there was destroyed, since the Presence Law
 * lets a regent command them only where it has a piece, and the hits still to place would be lost.
 * Its ships are its only presence the battle can take away, and a regent with ships there is
 * always asked, so every battle in which that can happen keeps an answer. A Flagship is a presence
 * no battle takes away.
 *
 * The answer is cleared where the battle ends: when it settles, when it is cancelled, and when the
 * railgun volley leaves the regent no ship to roll for.
 *
 * Rogue Admirals' holder ignores the Truce (`admiral-cards.ts`), and the official FAQ gives them
 * two battles of their own. Attacking the Empire, they attack alone, and every Imperial ship there
 * defends. Attacking another Regent, they bring any number of the Imperial ships there, and the
 * rest defend with that Regent: asked as a count, and as how many of them are damaged where some
 * are, as an escort is (`movement.ts`), and kept with the answer (`imperial`). Against anyone else
 * they are asked as any regent is. Their question is asked wherever Imperial ships stand, with
 * ships of their own there or not, and goes straight on where it has one answer.
 *
 * A regent Martial Law binds (`control.ts`) may not attack with Imperial ships at all, so none is
 * offered, and they are not asked.
 *
 * **Judge's Chosen** (`chosen.ts`; docs/30 section 6.8). Its holder may add the Judge's ships to
 * their attackers against anyone but the Judge, or attack with those alone (FAQ). So where some of
 * the Judge's stand they are asked, of each target, which ships attack: their own, the Judge's, and
 * a regent's Imperial ones, in every way that has a die to roll. The Judge's go all or none, as the
 * Imperial ships do. Against the Judge those ships defend and are not offered. The answer is kept
 * as a regent's is, with `judges`, and `own` false where the holder's own stay out of it or there
 * are none.
 */

import {
  BACK,
  BattleModule,
  Continue as C,
  Location,
  battleTargetsAt,
  cancelOr,
  contentsOf,
  goBack,
  isFaction,
  parseFigureId,
  present,
  sideName,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { ignoresTruce } from './admiral-cards.js'
import { commandsAnywhere } from './admiral.js'
import { judgesPieces } from './chosen.js'
import { commandsFleet } from './control.js'
import { flagshipDice } from './flagship.js'
import { campaignState, isRegent, judgeFor, withCampaignState } from './state.js'

const shipsOf = (state: GameState, color: ColorId, s: SystemId): number =>
  contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  }).length

/**
 * What `faction` answered for the battle it is attacking in at `s`: 'alone', 'with' the Imperial
 * ships, or undefined where it was not asked (or is not attacking there).
 */
export function regentAttack(state: GameState, faction: FactionId, s: SystemId): 'alone' | 'with' | undefined {
  const attack = campaignState(state).regentAttack
  if (attack === undefined || attack.faction !== faction || attack.system !== s) return undefined
  return attack.alone ? 'alone' : 'with'
}

/** The Imperial ships in `s`, fresh ones first, as a fleet is ordered. */
function imperialShips(state: GameState, s: SystemId): FigureId[] {
  const ships = contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === 'empire' && f.piece === 'Ship'
  })
  return [...ships.filter((id) => !state.damaged.includes(id)), ...ships.filter((id) => state.damaged.includes(id))]
}

/**
 * The Imperial ships that fight for regent `color` in `s`, of those its fleet may have: those
 * brought by Rogue Admirals' holder attacking another Regent fight for the holder, and the rest
 * for whoever they attack. Every one, in any other battle.
 */
export function imperialFighting(state: GameState, color: FactionId, s: SystemId): FigureId[] {
  const all = imperialShips(state, s)
  const brought = campaignState(state).regentAttack
  if (brought?.imperial === undefined || brought.system !== s) return all
  const theirs = brought.imperial
  return all.filter((id) => theirs.includes(id) === (brought.faction === color))
}

/**
 * The ways to bring `n` of `ships`, as how many of them are damaged, fewest first; `undefined`
 * where none of them is damaged, so there is nothing to choose.
 */
function damagedChoices(state: GameState, ships: readonly FigureId[], n: number): number[] | undefined {
  const hurt = ships.filter((id) => state.damaged.includes(id)).length
  if (hurt === 0) return undefined
  const out: number[] = []
  for (let d = Math.max(0, n - (ships.length - hurt)); d <= Math.min(n, hurt); d++) out.push(d)
  return out
}

/** `n` of `ships`, `damaged` of them damaged ones; without `damaged`, fresh ones first. */
function bring(state: GameState, ships: readonly FigureId[], n: number, damaged: number | undefined): FigureId[] {
  const fresh = ships.filter((id) => !state.damaged.includes(id))
  const hurt = ships.filter((id) => state.damaged.includes(id))
  const d = damaged ?? Math.max(0, n - fresh.length)
  return [...fresh.slice(0, n - d), ...hurt.slice(0, d)]
}

/**
 * Rogue Admirals' holder's target question where Imperial ships stand (see above). Goes straight
 * on where there is one answer, as the base rules do with a single target.
 */
function rogueAsk(state: GameState, faction: FactionId, system: SystemId, then: unknown): Continue {
  const own = shipsOf(state, faction, system) + (flagshipDice(state, faction, system) ?? 0)
  const imperial = imperialShips(state, system)
  const target = (enemy: ColorId, label: string, answer: Record<string, unknown>): Action => ({
    type: 'battle/target',
    faction,
    system,
    enemy,
    then,
    ...answer,
    label,
  })
  const options: Action[] = battleTargetsAt(state, system, faction).flatMap((enemy): Action[] => {
    const name = sideName(enemy)
    if (enemy === 'empire') return [target(enemy, `Attack ${name} alone`, { alone: true })]
    if (!isFaction(enemy) || !isRegent(state, enemy)) {
      const all = target(enemy, `Attack ${name} with the Imperial ships`, { alone: false })
      return own > 0 ? [all, target(enemy, `Attack ${name} alone`, { alone: true })] : [all]
    }
    const out: Action[] = []
    for (let n = imperial.length; n >= (own > 0 ? 0 : 1); n--) {
      const ships = `${n} Imperial ship${n === 1 ? '' : 's'}`
      const ways = n === 0 ? undefined : damagedChoices(state, imperial, n)
      if (n === 0) out.push(target(enemy, `Attack ${name} alone`, { alone: true, imperial: 0 }))
      else if (ways === undefined) out.push(target(enemy, `Attack ${name} with ${ships}`, { alone: false, imperial: n }))
      else {
        for (const d of ways) {
          out.push(target(enemy, `Attack ${name} with ${ships}, ${d} damaged`, { alone: false, imperial: n, damaged: d }))
        }
      }
    }
    return out
  })
  if (options.length === 1) return C.then(options[0]!)
  return C.ask(
    faction,
    [...options, cancelOr(faction, then as Action, { type: 'battle/cancel', faction, then, label: 'Cancel' })],
    `Battle in ${system} — which Imperial ships attack with you?`,
  )
}

/** "your ships, the Imperial ships and red's ships". */
const together = (sides: readonly string[]): string =>
  sides.length < 2 ? sides.join('') : `${sides.slice(0, -1).join(', ')} and ${sides[sides.length - 1]}`

/**
 * The target question of the holder of Judge's Chosen where the Judge's ships stand (see above):
 * each target with each set of ships that may attack it, the most first. It goes straight on where
 * there is one answer.
 */
function chosenAsk(state: GameState, faction: FactionId, system: SystemId, judge: FactionId, then: unknown): Continue {
  const dice = (color: FactionId): number => shipsOf(state, color, system) + (flagshipDice(state, color, system) ?? 0)
  const mine = shipsOf(state, faction, system) > 0 || flagshipDice(state, faction, system) !== undefined
  const commands = commandsFleet(state, faction) && (present(state, faction, system) || commandsAnywhere(state, faction))
  const imperial = commands ? imperialShips(state, system) : []

  // The Imperial ships that may go, and none: as a count where the rest defend (`rogueAsk`).
  type Imperial = { readonly n: number; readonly name?: string; readonly answer: Readonly<Record<string, unknown>> }
  const escorts = (enemy: ColorId): Imperial[] => {
    if (imperial.length === 0 || enemy === 'empire') return [{ n: 0, answer: { alone: true } }]
    if (!ignoresTruce(state, faction) || !isFaction(enemy) || !isRegent(state, enemy)) {
      return [{ n: imperial.length, name: 'the Imperial ships', answer: { alone: false } }, { n: 0, answer: { alone: true } }]
    }
    const some = imperial.flatMap((_, i): Imperial[] => {
      const n = imperial.length - i
      const name = `${n} Imperial ship${n === 1 ? '' : 's'}`
      return (damagedChoices(state, imperial, n) ?? [undefined]).map((d) =>
        d === undefined
          ? { n, name, answer: { alone: false, imperial: n } }
          : { n, name: `${name} (${d} damaged)`, answer: { alone: false, imperial: n, damaged: d } },
      )
    })
    return [...some, { n: 0, answer: { alone: true, imperial: 0 } }]
  }

  const options = battleTargetsAt(state, system, faction).flatMap((enemy) =>
    escorts(enemy).flatMap(({ n, name, answer }) =>
      (enemy === judge ? [false] : [true, false]).flatMap((judges) =>
        (mine ? (judges ? [true, false] : [true]) : [false]).flatMap((own): Action[] => {
          if ((own ? dice(faction) : 0) + n + (judges ? dice(judge) : 0) === 0) return []
          const sides = [...(own ? ['your ships'] : []), ...(name === undefined ? [] : [name]), ...(judges ? [`${judge}'s ships`] : [])]
          return [
            {
              type: 'battle/target',
              faction,
              system,
              enemy,
              then,
              ...answer,
              judges,
              ...(own ? {} : { own: false }),
              label: `Attack ${sideName(enemy)} with ${together(sides)}`,
            },
          ]
        }),
      ),
    ),
  )
  if (options.length === 1) return C.then(options[0]!)
  return C.ask(
    faction,
    [...options, cancelOr(faction, then as Action, { type: 'battle/cancel', faction, then, label: 'Cancel' })],
    `Battle in ${system} — whose ships attack?`,
  )
}

/**
 * In place of the base rules' target question, for a regent with ships of its own beside Imperial
 * ships: each target twice, with the Imperial ships first, as every battle was fought before.
 * Undefined where there is no choice, and the base rules ask, or skip asking of a single target.
 * Rogue Admirals' holder is asked their own question (`rogueAsk`), and so is the holder of Judge's
 * Chosen beside the Judge's ships (`chosenAsk`).
 */
export function aloneAsk(state: GameState, action: Action): Continue | undefined {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const judge = judgeFor(state, faction)
  if (judge !== undefined && judgesPieces(state, faction, system).length > 0) {
    return chosenAsk(state, faction, system, judge, action['then'])
  }
  if (!commandsFleet(state, faction)) return undefined
  if (shipsOf(state, 'empire', system) > 0 && ignoresTruce(state, faction)) {
    return rogueAsk(state, faction, system, action['then'])
  }
  const alone = shipsOf(state, faction, system) + (flagshipDice(state, faction, system) ?? 0)
  if (alone === 0 || shipsOf(state, 'empire', system) === 0) return undefined

  const then = action['then']
  const options: Action[] = battleTargetsAt(state, system, faction).flatMap((enemy) => [
    {
      type: 'battle/target',
      faction,
      system,
      enemy,
      then,
      alone: false,
      label: `Attack ${sideName(enemy)} with the Imperial ships`,
    },
    { type: 'battle/target', faction, system, enemy, then, alone: true, label: `Attack ${sideName(enemy)} alone` },
  ])
  if (options.length === 0) return undefined
  return C.ask(
    faction,
    [...options, cancelOr(faction, then as Action, { type: 'battle/cancel', faction, then, label: 'Cancel' })],
    `Battle in ${system} — with the Imperial ships, or alone?`,
  )
}

const clearAttack = (state: GameState): GameState =>
  campaignState(state).regentAttack === undefined ? state : withCampaignState(state, { regentAttack: undefined })

/**
 * The target chosen, and the answer kept for the battle. A target chosen with no answer, as the
 * base rules ask it or as a save from before the question has it, keeps none. A count of Imperial
 * ships, Rogue Admirals' against another Regent, is kept as the ships it names.
 */
export function performTarget(state: GameState, action: Action): RuleResult {
  const alone = action['alone']
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const n = action['imperial']
  const brought =
    typeof n === 'number'
      ? { imperial: bring(state, imperialShips(state, system), n, action['damaged'] as number | undefined) }
      : {}
  const { judges, own } = action as { readonly judges?: boolean; readonly own?: false }
  const sides = judges === undefined ? {} : { judges, ...(own === false ? { own } : {}) }
  const marked =
    typeof alone === 'boolean'
      ? withCampaignState(state, { regentAttack: { faction, system, alone, ...brought, ...sides } })
      : clearAttack(state)
  return BattleModule.perform(marked, action)
}

/**
 * A battle's end, settled or cancelled, the pip given back or not: the answer goes with it. Repair
 * Drones repairs a ship that attacked, so it has none where the attacker's own stayed out of it.
 */
export function endBattle(state: GameState, action: Action): RuleResult {
  const attack = campaignState(state).regentAttack
  if (attack === undefined) return unhandled(state)
  if (action.type === BACK) return goBack(clearAttack(state), action)
  const settles = action.type === 'battle/settle' && attack.own === false
  const settled = settles ? { ...action, ctx: { ...(action['ctx'] as object), droned: true } } : action
  return BattleModule.perform(clearAttack(state), settled)
}

/**
 * The railgun volley confirmed. The dice question follows, unless the volley destroyed the last
 * ship the regent attacks with, and the battle ends there with nothing rolled.
 */
export function afterVolley(state: GameState, action: Action): RuleResult {
  if (campaignState(state).regentAttack === undefined) return unhandled(state)
  if ((action['ctx'] as { railgun?: boolean }).railgun !== true) return unhandled(state)
  const result = BattleModule.perform(state, action)
  return result.continue.kind === 'ask' ? result : { ...result, state: clearAttack(result.state) }
}
