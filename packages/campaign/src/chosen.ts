/**
 * Judge's Chosen, the title card of the Judge (Fate 24, Act III; docs/30 section 6.8): what the
 * Rival who holds it may do with the Judge's ships.
 *
 * The holder may take actions with the ships Loyal to the Judge, which add nothing to the holder's
 * control. What acting with another's ships means, the rulebook says of a regent and the Imperial
 * ships (p10): moving, repairing and battling with them, building where they are, and taxing the
 * cities they control. The Judge's ships control nothing for the holder, so no city is taxed by
 * them. The rest is theirs:
 *
 *   - **Move** them, with the holder's own or alone (`chosen-move.ts`).
 *   - **Repair** them.
 *   - **Battle** with them (`regent-battle.ts`). Those in the system may join an attack on anyone
 *     but the Judge, and a battle may be fought with those alone (FAQ). When the holder attacks the
 *     Judge, those ships defend.
 *   - **Build at them**: a city or a starport in an open slot where one of them stands, as where
 *     the holder has a piece. It arrives damaged where anyone else controls the system.
 *
 * The Judge's Flagship is one of those ships (FAQ), with what its board adds to a ship's actions:
 * its dice and its hits, a ship built at it, its Slipstream Drive and its Control Array's taxes.
 * What the Flagship may do once a turn is counted on the Judge's, whoever does it.
 *
 * Their cities and starports are not the holder's to use, as the card names ships. Nor are the
 * ships Loyal to them: Sprinter Drives and the other cards that say so do not read them, and
 * no Imperial ship may be brought along for one.
 *
 * This file imports none of `laws.ts`, `movement.ts` or `module.ts`: they import it.
 */

import { Location, contentsOf, parseFigureId } from '@arcs/engine'
import type { FactionId, FigureId, GameState, SystemId } from '@arcs/engine'

import { controlArrayReaches, flagshipDice, flagshipSystem, flagshipOf, hittable } from './flagship.js'
import { campaignState, judgeFor } from './state.js'

const isFlagship = (id: FigureId): boolean => parseFigureId(id).piece === 'Flagship'

/**
 * The Judge's ships in `s` that `faction` may act with, fresh ones first and the Flagship last.
 * None unless they hold Judge's Chosen.
 */
export function judgesPieces(state: GameState, faction: FactionId, s: SystemId): FigureId[] {
  const judge = judgeFor(state, faction)
  if (judge === undefined) return []
  const flagship = flagshipSystem(state, judge) === s ? [flagshipOf(state, judge)!] : []
  return [...judgesShips(state, faction, s), ...flagship]
}

/** The same, without the Flagship: the pieces a battle and a repair name as ships. */
export function judgesShips(state: GameState, faction: FactionId, s: SystemId): FigureId[] {
  const judge = judgeFor(state, faction)
  if (judge === undefined) return []
  const ships = contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === judge && f.piece === 'Ship'
  })
  return [...ships.filter((id) => !state.damaged.includes(id)), ...ships.filter((id) => state.damaged.includes(id))]
}

/**
 * The ways to take some of `pool`, most first: how many ships, how many of them damaged, and
 * whether the Flagship. Ships alike are one choice, so each way is one set of pieces.
 */
export function mixes(state: GameState, pool: readonly FigureId[]): FigureId[][] {
  const flagship = pool.filter(isFlagship)
  const ships = pool.filter((id) => !isFlagship(id))
  const fresh = ships.filter((id) => !state.damaged.includes(id))
  const hurt = ships.filter((id) => state.damaged.includes(id))
  const out: FigureId[][] = []
  for (let n = ships.length; n >= 0; n--) {
    for (let d = Math.max(0, n - fresh.length); d <= Math.min(n, hurt.length); d++) {
      const taken = [...fresh.slice(0, n - d), ...hurt.slice(0, d)]
      if (flagship.length > 0) out.push([...taken, ...flagship])
      if (n > 0) out.push(taken)
    }
  }
  return out
}

/**
 * Some of the Judge's pieces for the table: "2 red ships and the red Flagship". Which are damaged
 * is said where `pool`, what they were picked from, has a damaged one.
 */
export function namePieces(state: GameState, pieces: readonly FigureId[], pool: readonly FigureId[] = pieces): string {
  const { color } = parseFigureId(pieces[0]!)
  const ships = pieces.filter((id) => !isFlagship(id))
  const hurt = ships.filter((id) => state.damaged.includes(id)).length
  const n = ships.length
  const fleet = `${color} ship${n === 1 ? '' : 's'}`
  const said = !pool.some((id) => state.damaged.includes(id))
    ? `${n} ${fleet}`
    : hurt === 0
      ? `${n} fresh ${fleet}`
      : hurt === n
        ? `${n} damaged ${fleet}`
        : `${n} ${fleet} (${n - hurt} fresh, ${hurt} damaged)`
  const flagship = n < pieces.length ? [`the ${color} Flagship`] : []
  return [...(n === 0 ? [] : [said]), ...flagship].join(' and ')
}

// --- Battle --------------------------------------------------------------------------------------

/**
 * What `faction` answered for the battle they attack in at `s` (`regent-battle.ts`), if they were
 * asked.
 */
function answered(state: GameState, faction: FactionId, s: SystemId) {
  const attack = campaignState(state).regentAttack
  return attack?.faction === faction && attack.system === s ? attack : undefined
}

/**
 * The Judge, where their ships in `s` attack for `faction`: as was answered for the battle, and
 * before there is an answer, as a battle may be declared with them.
 */
function judgeAttacking(state: GameState, faction: FactionId, s: SystemId): FactionId | undefined {
  const answer = answered(state, faction, s)
  return answer === undefined || answer.judges === true ? judgeFor(state, faction) : undefined
}

/**
 * Whether `faction`'s own ships are in the attack they make at `s`: false where only the Judge's
 * are.
 */
export const ownAttack = (state: GameState, faction: FactionId, s: SystemId): boolean =>
  answered(state, faction, s)?.own !== false

/** For the `battleFleet` hook, attacking: the Judge's ships that attack for `faction` at `s`. */
export const judgesAttackers = (state: GameState, faction: FactionId, s: SystemId): FigureId[] =>
  judgeAttacking(state, faction, s) === undefined ? [] : judgesShips(state, faction, s)

/** The players whose Flagship attacks for `faction` at `s`: `faction`, and the Judge. */
export function attackingFlagships(state: GameState, faction: FactionId, s: SystemId): FactionId[] {
  const judge = judgeAttacking(state, faction, s)
  const sides = [...(ownAttack(state, faction, s) ? [faction] : []), ...(judge === undefined ? [] : [judge])]
  return sides.filter((f) => flagshipSystem(state, f) === s)
}

/** For the `battleDice` hook, attacking: the dice of those Flagships. */
export function attackingDice(state: GameState, faction: FactionId, s: SystemId): number | undefined {
  const flagships = attackingFlagships(state, faction, s)
  return flagships.length === 0 ? undefined : flagships.reduce((n, f) => n + (flagshipDice(state, f, s) ?? 0), 0)
}

/** For the `alsoHit` hook, attacking: what the boards of those Flagships may take hits on. */
export const attackingBoards = (state: GameState, faction: FactionId, s: SystemId): FigureId[] =>
  attackingFlagships(state, faction, s).flatMap((f) => hittable(state, f, s))

// --- Repair, build and tax -----------------------------------------------------------------------

/**
 * For the `mayRepair` hook: whether a piece is one of the Judge's ships, for the holder to repair.
 */
export function repairsForJudge(state: GameState, faction: FactionId, piece: FigureId): boolean {
  const f = parseFigureId(piece)
  return f.piece === 'Ship' && f.color === judgeFor(state, faction)
}

/** For the `mayBuildIn` hook: whether one of the Judge's ships is there to build at. */
export const buildsAtJudges = (state: GameState, faction: FactionId, s: SystemId): true | undefined =>
  judgesPieces(state, faction, s).length > 0 ? true : undefined

/**
 * Whether the Judge's Control Array reaches a system for `faction` to tax (`mayTax`,
 * `taxCaptures`).
 */
export function judgesArrayReaches(state: GameState, faction: FactionId, s: SystemId): boolean {
  const judge = judgeFor(state, faction)
  return judge !== undefined && controlArrayReaches(state, judge, s)
}
