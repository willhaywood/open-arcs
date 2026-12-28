/**
 * The Peacekeeper kept for Act III (Fate 15): their two grand ambitions and the edicts Empire Balks
 * at Peace and Peace Dividends (docs/30 section 7.7). The law Ceasefires is `ceasefires.ts`, and
 * the Broker Peace of Peace Accords is `summit.ts`.
 *
 *   - **Setup** (objective card, `f15-07a`): with two players, the Weapons on the Warlord box go
 *     back to the supply. Each cluster is at Peace if the Peacekeeper controls any system in it,
 *     and at War if not. Add Ceasefires (`f15-08`), Empire Balks at Peace (`f15-09`), Peace
 *     Dividends (`f15-10`) and Peace Accords (`f15-11`) to the rules booklet.
 *   - **Grand ambitions** (`grand-ambitions.ts`): 2 or more clusters at Peace, and 5 or more.
 *   - **Empire Balks at Peace** (edict 34): under a Policy of War, with the Peacekeeper an Outlaw,
 *     the First Regent may turn to War one cluster where the Empire controls at least 2 systems.
 *   - **Peace Dividends** (edict 35): each player gains 2 Power for each system they control in
 *     clusters at Peace. The First Regent is paid for the Empire's only under a Policy of Peace.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 7.7 settles:
 *
 *   - **The setup is read once**, on the map as the turn to the act left it, with the Empire's
 *     systems the First Regent's (`controls`). A token is only turned by the cards after that.
 *   - **"The Imperial Policy is War"** by either War card: the one every campaign has, or the kept
 *     Steward's.
 *   - **A gate is a system**, so it pays as a planet does.
 *   - **A Regent who is not First Regent** controls none of the Empire's systems for the edict.
 *
 * This file imports none of `laws.ts`, `summit.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, system as systemInfo } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { CEASEFIRES, PEACE_ACCORDS, controlledIn, peaceAt, peaceful, turnCluster } from './ceasefires.js'
import { controls, empireControls } from './control.js'
import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import type { GrandAmbition } from './grand-tests.js'
import { emptyWarlordBox } from './peacekeeper.js'
import { campaignState, isRegent, withCampaignState } from './state.js'

/** The two edicts its setup adds, by their cards. */
export const EMPIRE_BALKS_AT_PEACE = 'f15-09'
export const PEACE_DIVIDENDS = 'f15-10'

/** What Peace Dividends pays for each system controlled in a cluster at Peace. */
export const FOR_A_PEACEFUL_SYSTEM = 2

/** How many of a cluster's systems the Empire must control for it to balk there. */
export const TO_BALK = 2

const BALKS = 'Empire Balks at Peace'
const DIVIDENDS = 'Peace Dividends'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** "cluster 3", "clusters 1 and 4". */
const named = (clusters: readonly number[]): string => `cluster${clusters.length === 1 ? '' : 's'} ${list(clusters.map(String))}`

const peacekeeperOf = (state: GameState): FactionId | undefined =>
  state.factions.find((f) => campaignState(state).fates[f] === 'peacekeeper')

// --- Empire Balks at Peace -----------------------------------------------------------------------

/**
 * The clusters at Peace that the edict could turn to War: the Empire controls 2 systems or more.
 */
export const balksAt = (state: GameState): readonly number[] =>
  (peaceful(state) ?? []).filter(
    (c) => state.board.systems.filter((s) => systemInfo(s).cluster === c && empireControls(state, s)).length >= TO_BALK,
  )

/** Why the edict does nothing now, or undefined where the First Regent has a choice. */
function noBalk(state: GameState): string | undefined {
  const { policy, firstRegent } = campaignState(state)
  if (policy !== 'war') return 'the Imperial Policy is not War'
  const keeper = peacekeeperOf(state)
  if (keeper === undefined || isRegent(state, keeper)) return 'the Peacekeeper is no Outlaw'
  if (firstRegent === undefined) return 'there is no First Regent'
  return balksAt(state).length === 0 ? `the Empire controls ${TO_BALK} systems in no cluster at Peace` : undefined
}

/** Which cluster turns to War, asked on the map as a cluster is, or none. */
function performBalks(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const why = noBalk(state)
  if (why !== undefined) return { state: said(state, `${BALKS}: ${why}, so nothing happens`), continue: C.then(then) }
  const faction = campaignState(state).firstRegent!
  const options = balksAt(state).map((cluster): Action => ({ type: 'campaign/balk', faction, cluster, then, label: `Turn cluster ${cluster} to War` }))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'campaign/balk-none', faction, then, label: 'Leave them at Peace' }],
      `${BALKS}: as First Regent you may turn to War one cluster where the Empire controls ${TO_BALK} systems`,
    ),
  }
}

function performBalk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const cluster = action['cluster'] as number
  if (campaignState(state).firstRegent !== faction || noBalk(state) !== undefined || !balksAt(state).includes(cluster)) {
    throw new Error(`${faction} cannot turn cluster ${cluster} to War (${BALKS})`)
  }
  return {
    state: said(turnCluster(state, cluster, 'war'), `${BALKS}: ${faction} turned cluster ${cluster} to War`),
    continue: C.then(action['then'] as Action),
  }
}

// --- Peace Dividends -----------------------------------------------------------------------------

/** The systems the edict would pay `faction` for now. */
export function dividendsFor(state: GameState, faction: FactionId): readonly SystemId[] {
  const imperial = campaignState(state).policy === 'peace'
  return state.board.systems.filter(
    (s) => peaceAt(state, s) !== undefined && controls(state, faction, s) && (imperial || !empireControls(state, s)),
  )
}

function performDividends(state: GameState, action: Action): RuleResult {
  const paid = state.initiativeOrder.flatMap((f) => {
    const systems = dividendsFor(state, f).length
    return systems === 0 ? [] : [{ f, systems, by: systems * FOR_A_PEACEFUL_SYSTEM }]
  })
  const power = { ...state.power }
  for (const { f, by } of paid) power[f] = (power[f] ?? 0) + by
  const lines =
    paid.length === 0
      ? [`${DIVIDENDS}: no player controls a system in a cluster at Peace that pays them`]
      : paid.map(({ f, systems, by }) => `${DIVIDENDS}: ${f} gained ${by} Power for ${count(systems, 'system')} in clusters at Peace`)
  return { state: { ...said(state, ...lines), power }, continue: C.then(action['then'] as Action) }
}

// --- The fate in Act III -------------------------------------------------------------------------

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpPeacekeeper(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { laws, edicts } = campaignState(state)
  const opened = emptyWarlordBox(said(state, `${faction} is the Peacekeeper: A Peaceful Reach`))
  const calm = opened.board.clusters.filter((c) => controlledIn(opened, [faction], c) > 0)
  const stormy = opened.board.clusters.filter((c) => !calm.includes(c))
  const next = said(
    opened,
    ...(calm.length === 0 ? [] : [`Ceasefires: ${named(calm)} at Peace, as ${faction} controls a system there`]),
    ...(stormy.length === 0 ? [] : [`Ceasefires: ${named(stormy)} at War`]),
    'Ceasefires, Empire Balks at Peace, Peace Dividends and Peace Accords were added to the rules booklet',
  )
  return {
    state: withCampaignState(next, {
      laws: [...(laws ?? []), CEASEFIRES, PEACE_ACCORDS],
      edicts: [...(edicts ?? []), EMPIRE_BALKS_AT_PEACE, PEACE_DIVIDENDS],
      peaceful: calm,
    }),
    continue: C.then(then),
  }
}

/** `n` or more clusters at Peace. */
const calmed = (n: number): GrandAmbition => ({
  asks: `${n} or more clusters at Peace`,
  fulfilled: (table) => {
    const at = peaceful(table) ?? []
    return { met: at.length >= n, why: at.length === 0 ? 'no cluster at Peace' : `${named(at)} at Peace` }
  },
})

/** The Peacekeeper in Act III: its setup and its two grand ambitions. */
export const PEACEKEEPER_ACT_THREE: FateAct = {
  setUp: setUpPeacekeeper,
  grandAmbitions: [calmed(2), calmed(5)],
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/empire-balks':
      return performBalks(state, action)
    case 'campaign/balk':
      return performBalk(state, action)
    case 'campaign/balk-none':
      return {
        state: said(state, `${BALKS}: ${action['faction'] as FactionId} left every cluster as it was`),
        continue: C.then(action['then'] as Action),
      }
    case 'campaign/peace-dividends':
      return performDividends(state, action)
    default:
      return undefined
  }
}
