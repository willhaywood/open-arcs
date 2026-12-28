/**
 * Navy Reprisal (Vox, `f01-15`), which the Steward's Act II Resolution card carries into Act III
 * with its objective complete (docs/30 section 5.2). An early printing had it as an event card. The
 * errata made it a Vox card.
 *
 *   - **Crisis**: each Imperial ship hits 1 ship of each Outlaw in its system, fresh ships first.
 *     Then bury the card.
 *   - **When Secured**: you may resolve the Crisis in one cluster you choose, or hit all the
 *     Imperial ships in one. Then bury the card.
 *
 * Where the card leaves a choice, this file reads it as follows:
 *
 *   - **The Crisis is over the whole map**, as it names no cluster, and every Imperial ship hits,
 *     damaged or not. So an Outlaw takes as many hits as there are Imperial ships with them.
 *   - **A Flagship is a ship** and takes them on its board, after the fresh ships there, as in a
 *     Blight Crisis (`crisis-hits.ts`).
 *   - **What the Crisis destroys goes back to its owner**, whoever resolves it: it is nobody's
 *     harm, so nobody takes Trophies and no law of harm is broken.
 *   - **Hitting the Imperial ships is the securer's harm.** The Truce keeps a Regent from it, the
 *     laws of harm answer it, and a ship it destroys is a Trophy. A cluster is offered where every
 *     Imperial ship in it may be harmed.
 *   - **A cluster where nothing would change** is not offered.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, Location, NAVY_REPRISAL, move, settleSlots, system as systemInfo } from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { boardTally, piecesOf, strikeShips, tally } from './crisis-hits.js'
import { list } from './effects.js'
import { crisisOrder, flagshipSystem } from './flagship.js'
import { empathyProvokes, harmed } from './harm.js'
import { isRegent } from './state.js'
import { markStep } from './steps.js'

const NAME = 'Navy Reprisal'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const imperialIn = (state: GameState, s: SystemId): readonly FigureId[] => piecesOf(state, 'empire', 'Ship', s)

const inCluster = (state: GameState, cluster: number): SystemId[] =>
  state.board.systems.filter((s) => systemInfo(s).cluster === cluster)

/** The Outlaws with a ship in `s`, a Flagship among them. */
const outlawsAt = (state: GameState, s: SystemId): FactionId[] =>
  state.factions.filter((f) => !isRegent(state, f) && (piecesOf(state, f, 'Ship', s).length > 0 || flagshipSystem(state, f) === s))

/** The systems of `among` where the Crisis hits somebody. */
const struckIn = (state: GameState, among: readonly SystemId[]): SystemId[] =>
  among.filter((s) => imperialIn(state, s).length > 0 && outlawsAt(state, s).length > 0)

/**
 * The Crisis in `among`, or over the whole map. `uncovered` is the players a city came back to off
 * their Flagship's board, who have their slots to see to.
 */
export function navyCrisis(
  state: GameState,
  among: readonly SystemId[] = state.board.systems,
): { state: GameState; uncovered: readonly FactionId[] } {
  const systems = struckIn(state, among)
  if (systems.length === 0) return { state: said(state, `${NAME}: no Outlaw has a ship with an Imperial ship`), uncovered: [] }
  let next = state
  const uncovered = new Set<FactionId>()
  for (const s of systems) {
    const hits = imperialIn(next, s).length
    for (const f of outlawsAt(next, s)) {
      const struck = strikeShips(next, f, s, hits, flagshipSystem(next, f) === s ? crisisOrder(next, f) : [])
      const did = [tally(struck, f), ...boardTally(struck, f)].filter((told) => told !== undefined)
      const line = did.length === 0 ? `had nothing of ${f}'s left to hit` : list(did)
      next = said(struck.state, `${NAME}: in ${s}, ${hits} Imperial ship${hits === 1 ? '' : 's'} ${line}`)
      if (struck.boardDestroyed.some((p) => p.piece === 'City')) uncovered.add(f)
    }
  }
  return { state: markStep(next, systems), uncovered: [...uncovered] }
}

/** `then`, once each player a city came back to has seen to their slots. */
export const settledFirst = (owners: readonly FactionId[], then: Action): Action =>
  owners.reduceRight((after, f) => settleSlots(f, after) as Action, then)

// --- Secured
// ---------------------------------------------------------------------------------------

/** What its securer may do: the Crisis in a cluster, or hits on the Imperial ships in one. */
type Deed = 'crisis' | 'hit'

/** The clusters where `faction` could do each. */
export function navyClusters(state: GameState, faction: FactionId, deed: Deed): readonly number[] {
  return state.board.clusters.filter((cluster) => {
    const here = inCluster(state, cluster)
    if (deed === 'crisis') return struckIn(state, here).length > 0
    const held = here.filter((s) => imperialIn(state, s).length > 0)
    return held.length > 0 && held.every((s) => state.hooks.mayHarm?.(state, faction, 'empire', s) !== false)
  })
}

/** Its question, from the start or with the deed picked. `then` buries the card. */
const NavyAsk = (faction: FactionId, then: Action, deed?: Deed): Action => ({
  type: 'campaign/navy',
  faction,
  ...(deed === undefined ? {} : { deed }),
  then,
})

export const navySecured = (state: GameState, faction: FactionId, then: Action): RuleResult => ({
  state,
  continue: C.then(NavyAsk(faction, then)),
})

/**
 * Which of the two, where both can be done, and then where: a cluster is picked on the map, as Mass
 * Uprising's is.
 */
function performAsk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const deeds = (['crisis', 'hit'] as const).filter((deed) => navyClusters(state, faction, deed).length > 0)
  const neither: Action = { type: 'action/skip', faction, then, label: 'Do neither' }
  const chosen = (action['deed'] as Deed | undefined) ?? (deeds.length === 1 ? deeds[0] : undefined)
  if (deeds.length === 0) return { state: said(state, `${NAME}: there is nothing for ${faction} to do with it`), continue: C.then(then) }
  if (chosen === undefined) {
    const options: Action[] = [
      { ...NavyAsk(faction, then, 'crisis'), label: 'Resolve its Crisis in a cluster' },
      { ...NavyAsk(faction, then, 'hit'), label: 'Hit all the Imperial ships in a cluster' },
    ]
    return { state, continue: C.ask(faction, [...options, neither], `${NAME}: choose what to do with it`) }
  }
  const options = navyClusters(state, faction, chosen).map(
    (cluster): Action => ({
      type: 'vox/uprising',
      faction,
      cluster,
      card: NAVY_REPRISAL,
      deed: chosen,
      then,
      label: chosen === 'crisis' ? `Resolve the Crisis in cluster ${cluster}` : `Hit the Imperial ships in cluster ${cluster}`,
    }),
  )
  const back: Action = deeds.length === 1 ? neither : { ...NavyAsk(faction, then), label: 'Back' }
  const asks =
    chosen === 'crisis'
      ? 'you may resolve its Crisis in a cluster: each Imperial ship hits 1 ship of each Outlaw with it'
      : 'you may hit all the Imperial ships in a cluster'
  return { state, continue: C.ask(faction, [...options, back], `${NAME}: ${asks}`) }
}

/** True for a cluster choice that is Navy Reprisal's, not Mass Uprising's. */
export const isNavyCluster = (action: Action): boolean => action['card'] === NAVY_REPRISAL

/**
 * Where a cluster choice of its securer's would harm Imperial ships, or undefined for one that
 * would not.
 */
export function navyHarms(state: GameState, action: Action): SystemId | undefined {
  if (!isNavyCluster(action) || action['deed'] !== 'hit') return undefined
  return inCluster(state, action['cluster'] as number).find((s) => imperialIn(state, s).length > 0)
}

/**
 * What hitting the Imperial ships in `s` would Provoke Outrage of, for a table that warns of it.
 */
export const navyProvokes = (state: GameState, faction: FactionId, s: SystemId): Resource | undefined =>
  imperialIn(state, s).length === 0 ? undefined : empathyProvokes(state, faction, s)

/** The question again, for a cluster choice given up. */
export const navyAgain = (action: Action): Action => NavyAsk(action['faction'] as FactionId, action['then'] as Action)

/** The securer's cluster, chosen. */
export function performNavyCluster(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const cluster = action['cluster'] as number
  const deed = action['deed'] as Deed
  const then = action['then'] as Action
  if (!navyClusters(state, faction, deed).includes(cluster)) throw new Error(`${faction} cannot use ${NAME} in cluster ${cluster}`)
  if (deed === 'hit') return { state: hitImperials(state, faction, cluster), continue: C.then(then) }
  const { state: next, uncovered } = navyCrisis(
    said(state, `${faction} resolved ${NAME}'s Crisis in cluster ${cluster}`),
    inCluster(state, cluster),
  )
  return { state: next, continue: C.then(settledFirst(uncovered, then)) }
}

/**
 * A hit on every Imperial ship in a cluster: a fresh one is damaged, and a damaged one a Trophy.
 */
function hitImperials(state: GameState, faction: FactionId, cluster: number): GameState {
  let next = state
  for (const s of inCluster(state, cluster)) {
    const ships = imperialIn(next, s)
    if (ships.length === 0) continue
    const { damaged } = next
    const doomed = ships.filter((id) => damaged.includes(id))
    const hurt = ships.filter((id) => !damaged.includes(id))
    const struck: GameState = {
      ...said(next, `${NAME}: in ${s}, ${faction} ${tally({ destroyed: doomed.length, damaged: hurt.length }, 'Imperial')}`),
      figures: doomed.reduce((figures, id) => move(figures, id, Location.trophies(faction)), next.figures),
      damaged: [...damaged.filter((id) => !doomed.includes(id)), ...hurt],
    }
    next = harmed(next, struck, faction, ['empire'], s)
  }
  return next
}

/** This file's own action, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  return action.type === 'campaign/navy' ? performAsk(state, action) : undefined
}
