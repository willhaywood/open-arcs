/**
 * Ceasefires (`f15-08`), the law a Peacekeeper kept for Act III brings (docs/30 section 7.7): each
 * cluster is at Peace or at War, and harm in one at Peace costs a Weapon.
 *
 * "To harm anything in a cluster at Peace except Loyal pieces and Blight, you must spend 1 Weapon.
 * If you do, flip the Ceasefire token in the cluster to War." Harm is a battle, a hit, damage or
 * destruction, and not a Crisis.
 *
 * Two things follow, and this file is both of them:
 *
 *   - **A player with no Weapon to spend cannot harm there.** Every rule that offers harm asks the
 *     `mayHarm` hook first, and `ceasefireForbids` answers it.
 *   - **A player with one is asked for it as they choose the harm** (`ceasefireAsk`): spend it, and
 *     the cluster is at War, or Cancel. What they chose then goes on, and harm there is free until
 *     something turns the cluster to Peace again.
 *
 * Where the card leaves a choice, this file reads it as follows:
 *
 *   - **The Weapon is spent as the harm is chosen**, so before the dice, and before a defender's
 *     Predictive Sensors or Railgun Arrays. A battle then given up has cost the Weapon. It is
 *     besides one spent for a Prelude action (the FAQ).
 *   - **From wherever they may spend one**: their slots first, then the cards whose resources are
 *     theirs to spend, as the Pirate Hoard's are. The Weapons on Arsenal Keepers and in the Imperial
 *     Trust are frozen (p27).
 *   - **Weapon Outrage does not stop it.** Outrage closes a resource's Prelude action, and this is
 *     not one.
 *   - **Loyal Marines' holder may spend any resource** as a Weapon, as that card says.
 *   - **Galactic Rifles** pays for the cluster it fires into.
 *   - **Navy Reprisal** pays once for the cluster whose Imperial ships it hits. Its Crisis is no
 *     harm.
 *   - **Break World** pays as the action is taken, and so before the rivals' battles, where a
 *     building there is not the breaker's own.
 *   - **What a defender does back** in a battle comes of the attack, which has been paid for.
 *
 * `peaceful-reach.ts` is the rest of the fate: its setup, its edicts and its grand ambitions.
 * Broker Peace, by which a Summit turns a cluster back to Peace, is `summit.ts`.
 *
 * This file imports none of `laws.ts`, `court.ts`, `summit.ts`, `fates.ts` or `module.ts`: they
 * import it.
 */

import {
  Continue as C,
  RESOURCES,
  battleTargetsAt,
  cancelOr,
  loyalSuits,
  parseFigureId,
  parseResourceToken,
  spendToken,
  system as systemInfo,
  underWay,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { damagedShipsIn } from './caretaker.js'
import { controls } from './control.js'
import { revoltAt } from './freedom-for-all.js'
import { spendableTokens } from './pathfinder.js'
import { navyAgain, navyHarms } from './navy-reprisal.js'
import { breakable, hammerToken, takesBreak } from './planet-breaker.js'
import { aloneAsk } from './regent-battle.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'

/** The law, by its card. */
export const CEASEFIRES = 'f15-08'

/** The Summit card, whose Broker Peace turns a cluster to Peace. */
export const PEACE_ACCORDS = 'f15-11'

/** How many systems of a cluster those who agree must control between them to Broker Peace. */
export const TO_BROKER = 2

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

// --- The clusters --------------------------------------------------------------------------------

/** The clusters at Peace, in order. Undefined with no Ceasefires in play. */
export const peaceful = (state: Pick<GameState, 'ext'>): readonly number[] | undefined =>
  lawInForce(state, CEASEFIRES) ? (campaignState(state).peaceful ?? []) : undefined

/** The systems of a cluster that are in play. */
const systemsOf = (state: GameState, cluster: number): readonly SystemId[] =>
  state.board.systems.filter((s) => systemInfo(s).cluster === cluster)

/** The cluster `s` is in, if it is at Peace. */
export function peaceAt(state: GameState, s: SystemId): number | undefined {
  const at = peaceful(state)
  if (at === undefined || at.length === 0 || !state.board.systems.includes(s)) return undefined
  const { cluster } = systemInfo(s)
  return at.includes(cluster) ? cluster : undefined
}

/** The clusters at War, in order. None with no Ceasefires in play. */
export const warring = (state: GameState): readonly number[] => {
  const at = peaceful(state)
  return at === undefined ? [] : state.board.clusters.filter((c) => !at.includes(c))
}

/** A cluster turned to Peace or to War. */
export function turnCluster(state: GameState, cluster: number, to: 'peace' | 'war'): GameState {
  const others = (campaignState(state).peaceful ?? []).filter((c) => c !== cluster)
  return withCampaignState(state, { peaceful: to === 'war' ? others : [...others, cluster].sort((a, b) => a - b) })
}

/** How many systems of a cluster any of `factions` controls, the Empire's the First Regent's. */
export const controlledIn = (state: GameState, factions: readonly FactionId[], cluster: number): number =>
  systemsOf(state, cluster).filter((s) => factions.some((f) => controls(state, f, s))).length

/**
 * The clusters at War that a Summit's Broker Peace could turn to Peace, if everyone who controls a
 * system there agreed. None without Peace Accords in play.
 */
export const brokerable = (state: GameState): readonly number[] =>
  lawInForce(state, PEACE_ACCORDS) ? warring(state).filter((c) => controlledIn(state, state.factions, c) >= TO_BROKER) : []

/**
 * Those that `from` and `to` could turn between them, in a deal. Each is on the side of the one who
 * controls more of it, and of the one seated first where they are level, so that a deal offers it
 * once.
 */
export const brokeredBetween = (state: GameState, from: FactionId, to: FactionId): readonly number[] =>
  brokerable(state).filter((c) => {
    const [mine, theirs] = [controlledIn(state, [from], c), controlledIn(state, [to], c)]
    const leads = mine > theirs || (mine === theirs && state.factions.indexOf(from) < state.factions.indexOf(to))
    return leads && controlledIn(state, [from, to], c) >= TO_BROKER
  })

// --- The Weapon ----------------------------------------------------------------------------------

/** What `faction` could spend as a Weapon now, by type: Weapons, or with Loyal Marines anything. */
export function weaponsToSpend(state: GameState, faction: FactionId): readonly Resource[] {
  const held = new Set(spendableTokens(state, faction).map((token) => parseResourceToken(token).resource))
  if (!loyalSuits(state, faction).includes('Weapon')) return held.has('Weapon') ? ['Weapon'] : []
  return [...RESOURCES].sort((a, b) => Number(b === 'Weapon') - Number(a === 'Weapon')).filter((r) => held.has(r))
}

/**
 * Whether a Ceasefire is about harm by `faction` to pieces of `target`: not to its own or Blight.
 */
const covers = (faction: FactionId, target: ColorId): boolean => target !== faction && target !== 'blights'

/**
 * For the `mayHarm` hook: whether a Ceasefire keeps `attacker` from harming `target` in `s`, as the
 * cluster is at Peace and they have no Weapon to spend.
 */
export const ceasefireForbids = (state: GameState, attacker: FactionId, target: ColorId, s: SystemId): boolean =>
  covers(attacker, target) && peaceAt(state, s) !== undefined && weaponsToSpend(state, attacker).length === 0

// --- Ending a Ceasefire --------------------------------------------------------------------------

interface Harm {
  readonly system: SystemId
  /** Whose pieces it would harm. */
  readonly targets: readonly ColorId[]
}

const colorsOf = (ids: readonly FigureId[]): ColorId[] => ids.map((id) => parseFigureId(id).color)

/**
 * The harm an action would go on to do, as its player chooses it, or undefined for one that does
 * none. Harm to Blight alone, by a Harvest or a Spawn, is no Ceasefire's business.
 */
function harmBy(state: GameState, action: Action): Harm | undefined {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  switch (action.type) {
    // A battle is chosen with its target. Where there is one target it is not asked for, and the
    // system is the choice.
    case 'battle/system': {
      const targets = battleTargetsAt(state, system, faction)
      return targets.length === 1 && aloneAsk(state, action) === undefined ? { system, targets } : undefined
    }
    case 'battle/target':
      return { system, targets: [action['enemy'] as ColorId] }
    case 'rifles/roll':
      return { system: action['at'] as SystemId, targets: [action['enemy'] as ColorId] }
    case 'action/martyr':
      return { system, targets: colorsOf([action['victim'] as FigureId]) }
    case 'campaign/golem-warrior':
      return { system, targets: colorsOf(damagedShipsIn(state, system)) }
    case 'campaign/revolt':
      return { system, targets: colorsOf(revoltAt(state, faction, system)?.doomed ?? []) }
    case 'action/guild-alt': {
      const at = takesBreak(action) ? hammerToken(state) : undefined
      return at === undefined ? undefined : { system: at, targets: colorsOf(breakable(state, at)) }
    }
    // Navy Reprisal's hits, over a whole cluster.
    case 'vox/uprising': {
      const at = navyHarms(state, action)
      return at === undefined ? undefined : { system: at, targets: ['empire'] }
    }
    default:
      return undefined
  }
}

/**
 * The Cancel of each harm, where its cost is not to be given back: the one its own question has.
 */
function giveUp(action: Action): Action {
  if (action.type === 'vox/uprising') return { ...navyAgain(action), label: 'Cancel' }
  const { faction, then } = action as { readonly faction?: FactionId; readonly then?: Action }
  const type = /^(battle|rifles)\//.test(action.type) ? 'battle/cancel' : 'action/skip'
  return { type, faction, then, label: 'Cancel' }
}

/** Where an action would do harm that ends a Ceasefire, or undefined for one that would not. */
export function endsCeasefire(state: GameState, action: Action): { system: SystemId; cluster: number } | undefined {
  if (!lawInForce(state, CEASEFIRES)) return undefined
  const harm = harmBy(state, action)
  if (harm === undefined || !harm.targets.some((t) => covers(action['faction'] as FactionId, t))) return undefined
  const cluster = peaceAt(state, harm.system)
  return cluster === undefined ? undefined : { system: harm.system, cluster }
}

/**
 * For an action that would harm someone in a cluster at Peace: the Weapon asked for first. It is
 * asked by the harm's own Cancel, which gives back the pip while nothing has been done. Undefined
 * for any other action, and for the same one once the cluster is at War.
 */
export function ceasefireAsk(state: GameState, action: Action): Continue | undefined {
  const ends = endsCeasefire(state, action)
  if (ends === undefined) return undefined
  const { system, cluster } = ends
  const faction = action['faction'] as FactionId
  const options = weaponsToSpend(state, faction).map(
    (resource): Action => ({
      type: 'campaign/end-ceasefire',
      faction,
      cluster,
      system,
      resource,
      then: action,
      label: `Spend 1 ${resource}${resource === 'Weapon' ? '' : ' as a Weapon (Loyal Marines)'}`,
    }),
  )
  if (options.length === 0) throw new Error(`${faction} has no Weapon to end the Ceasefire in cluster ${cluster}`)
  return C.ask(
    faction,
    [...options, cancelOr(faction, action['then'] as Action, giveUp(action))],
    `Cluster ${cluster} is at Peace. To do harm at ${system}, spend 1 Weapon, and the cluster turns to War`,
  )
}

/** The Weapon spent, and the cluster at War. The harm goes on, and what it cost is spent. */
function performEnd(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const cluster = action['cluster'] as number
  const resource = action['resource'] as Resource
  const harm = action['then'] as Action
  if (peaceful(state)?.includes(cluster) !== true || !weaponsToSpend(state, faction).includes(resource)) {
    throw new Error(`${faction} cannot end a Ceasefire in cluster ${cluster} with ${resource}`)
  }
  const token = spendableTokens(state, faction).find((id) => parseResourceToken(id).resource === resource)!
  const spent = said(
    { ...state, resources: spendToken(state.resources, token) },
    `${faction} spent 1 ${resource}${resource === 'Weapon' ? '' : ' as a Weapon (Loyal Marines)'} to end the Ceasefire in cluster ${cluster}, which turned to War`,
  )
  return {
    state: turnCluster(spent, cluster, 'war'),
    continue: C.then({ ...harm, then: underWay(harm['then'] as Action) }),
  }
}

/** This file's own action, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  return action.type === 'campaign/end-ceasefire' ? performEnd(state, action) : undefined
}
