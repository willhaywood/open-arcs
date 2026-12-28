/**
 * The Edicts in order: "Resolve all Edicts in order from lowest number to highest" (campaign
 * rulebook p20, docs/29 section 1.3).
 *
 * The rules booklet always has Govern the Imperial Reach (03), or Govern with Authority in its
 * place (`edicts.ts`), and at two players Guild Envoys Depart (00). A fate's cards add the rest,
 * each with its number. This list says which are in force and in what order, and each edict's own
 * file says what it does.
 *
 * `campaign/foundries` keeps its name and shape, as the questions of old journals hold it.
 */

import { Continue as C } from '@arcs/engine'
import type { Action, GameState, RuleResult } from '@arcs/engine'

import { foundriesInForce } from './admiral.js'
import { ADVOCATES_DEMAND, advocateOf } from './advocates-demand.js'
import { CALL_FOR_ARMISTICE, MASS_CALL_FOR_ARMISTICE } from './commonwealth.js'
import { GOLEMS_SATE_THEIR_APPETITE } from './consume-lore.js'
import { SET_DOCTRINE, SET_LAY_DOCTRINE } from './doctrine.js'
import { IMPERIAL_QUORUM, IMPERIAL_SPONSOR } from './edicts.js'
import { LORDS_GAIN_POWER } from './feudal-courts.js'
import { JUDGE_SETS_AGENDA } from './judge.js'
import { GAIN_MONOPOLIES } from './monopolies.js'
import { REBUKE_OF_THE_EMPATHS } from './nonviolence.js'
import { REACH_REJECTS_OVERLORD } from './overlord.js'
import { EMPIRE_BALKS_AT_PEACE, PEACE_DIVIDENDS } from './peaceful-reach.js'
import { REBUKE_OF_THE_KEEPERS } from './redeemer.js'
import { edictInForce } from './state.js'
import { CAPTIVE_RELEASE } from './survivalist.js'
import { GUILDS_DECRY_TERROR } from './terror.js'

interface Edict {
  /** The number on its card, which is its place in the order. */
  readonly number: number
  readonly inForce: (state: GameState) => boolean
  /** The step that resolves it, and then goes on to `then`. */
  readonly step: string
}

const EDICTS: readonly Edict[] = [
  // Guild Envoys Depart, the two-player edict (`court.ts`).
  { number: 0, inForce: (state) => state.factions.length === 2, step: 'campaign/envoys' },
  // Imperial Quorum, the Steward's in Act II (`quorum.ts`), which takes Edict 03's place.
  { number: 2, inForce: (state) => edictInForce(state, IMPERIAL_QUORUM), step: 'campaign/quorum' },
  // Govern the Imperial Reach (`edicts.ts`).
  { number: 3, inForce: (state) => !edictInForce(state, IMPERIAL_QUORUM), step: 'campaign/imperial-reach' },
  // Imperial Sponsor, the Steward's in Act III (`imperial-sponsor.ts`).
  { number: 5, inForce: (state) => edictInForce(state, IMPERIAL_SPONSOR), step: 'campaign/imperial-sponsor' },
  // Golems Sate Their Appetite, the Caretaker's in Act III (`consume-lore.ts`).
  { number: 10, inForce: (state) => edictInForce(state, GOLEMS_SATE_THEIR_APPETITE), step: 'campaign/golems-appetite' },
  // Judge Sets Agenda, the Judge's in Act III (`judge.ts`).
  { number: 15, inForce: (state) => edictInForce(state, JUDGE_SETS_AGENDA), step: 'campaign/judge-sets-agenda' },
  // Gain Monopolies, the Magnate's in Act II (`monopolies.ts`).
  { number: 20, inForce: (state) => edictInForce(state, GAIN_MONOPOLIES), step: 'campaign/monopolies' },
  // Call for Armistice, the Founder's in Act II (`commonwealth.ts`).
  { number: 25, inForce: (state) => edictInForce(state, CALL_FOR_ARMISTICE), step: 'campaign/armistice' },
  // Mass Call for Armistice, which takes its place in Act III (`freedom-for-all.ts`).
  { number: 25, inForce: (state) => edictInForce(state, MASS_CALL_FOR_ARMISTICE), step: 'campaign/mass-armistice' },
  // Empire Balks at Peace, the Peacekeeper's in Act III (`peaceful-reach.ts`).
  { number: 34, inForce: (state) => edictInForce(state, EMPIRE_BALKS_AT_PEACE), step: 'campaign/empire-balks' },
  // Peace Dividends, the Peacekeeper's in Act III too.
  { number: 35, inForce: (state) => edictInForce(state, PEACE_DIVIDENDS), step: 'campaign/peace-dividends' },
  // Advocate's Demand, the Advocate's in Act II (`advocates-demand.ts`): "Scrap this if the Advocate
  // is not in play."
  {
    number: 45,
    inForce: (state) => edictInForce(state, ADVOCATES_DEMAND) && advocateOf(state) !== undefined,
    step: 'campaign/advocates-demand',
  },
  // Use Imperial Foundries, the Admiral's (`admiral.ts`).
  { number: 55, inForce: foundriesInForce, step: 'campaign/foundries' },
  // Rebuke of the Empaths, the Pacifist's in Act III (`nonviolence.ts`).
  { number: 60, inForce: (state) => edictInForce(state, REBUKE_OF_THE_EMPATHS), step: 'campaign/rebuke-of-the-empaths' },
  // Reach Rejects Overlord, the Overlord's in Act III (`overlord.ts`).
  { number: 65, inForce: (state) => edictInForce(state, REACH_REJECTS_OVERLORD), step: 'campaign/reach-rejects-overlord' },
  // Rebuke of the Keepers, the Redeemer's in Act III (`redeemer.ts`).
  { number: 70, inForce: (state) => edictInForce(state, REBUKE_OF_THE_KEEPERS), step: 'campaign/rebuke-of-the-keepers' },
  // Guilds Decry Terror, the Partisan's, which their Act II Resolution card adds (`terror.ts`).
  { number: 75, inForce: (state) => edictInForce(state, GUILDS_DECRY_TERROR), step: 'campaign/guilds-decry-terror' },
  // Lords Gain Power, the Warden's in Act III (`feudal-courts.ts`).
  { number: 80, inForce: (state) => edictInForce(state, LORDS_GAIN_POWER), step: 'campaign/lords-gain-power' },
  // Captive Release, the Survivalist's in Act III (`survivalist.ts`).
  { number: 85, inForce: (state) => edictInForce(state, CAPTIVE_RELEASE), step: 'campaign/captive-release' },
  // Set Doctrine, the Believer's in Act II (`doctrine.ts`).
  { number: 90, inForce: (state) => edictInForce(state, SET_DOCTRINE), step: 'campaign/set-doctrine' },
  // Set Lay Doctrine, which takes its place in Act III where the Believer failed Act II.
  { number: 90, inForce: (state) => edictInForce(state, SET_LAY_DOCTRINE), step: 'campaign/set-lay-doctrine' },
]

/** Resolve the Edicts: each in force, lowest number first, and then what play was about to do. */
export function performEdicts(state: GameState, action: Action): RuleResult {
  const first = EDICTS.filter((edict) => edict.inForce(state)).reduceRight<Action>(
    (then, edict) => ({ type: edict.step, then }),
    action['then'] as Action,
  )
  return { state, continue: C.then(first) }
}
