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

import { IMPERIAL_FOUNDRIES, foundriesInForce } from './admiral.js'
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
  /** A fate's card, by which the rules booklet has it. The booklet's own two have none here. */
  readonly id?: string
  /** Whether it is in force, for one that is not so whenever the booklet has its card. */
  readonly inForce?: (state: GameState) => boolean
  /** The step that resolves it, and then goes on to `then`. */
  readonly step: string
}

const EDICTS: readonly Edict[] = [
  // Guild Envoys Depart, the two-player edict (`court.ts`).
  { number: 0, inForce: (state) => state.factions.length === 2, step: 'campaign/envoys' },
  // Imperial Quorum, the Steward's in Act II (`quorum.ts`), which takes Edict 03's place.
  { number: 2, id: IMPERIAL_QUORUM, step: 'campaign/quorum' },
  // Govern the Imperial Reach (`edicts.ts`).
  { number: 3, inForce: (state) => !edictInForce(state, IMPERIAL_QUORUM), step: 'campaign/imperial-reach' },
  // Imperial Sponsor, the Steward's in Act III (`imperial-sponsor.ts`).
  { number: 5, id: IMPERIAL_SPONSOR, step: 'campaign/imperial-sponsor' },
  // Golems Sate Their Appetite, the Caretaker's in Act III (`consume-lore.ts`).
  { number: 10, id: GOLEMS_SATE_THEIR_APPETITE, step: 'campaign/golems-appetite' },
  // Judge Sets Agenda, the Judge's in Act III (`judge.ts`).
  { number: 15, id: JUDGE_SETS_AGENDA, step: 'campaign/judge-sets-agenda' },
  // Gain Monopolies, the Magnate's in Act II (`monopolies.ts`).
  { number: 20, id: GAIN_MONOPOLIES, step: 'campaign/monopolies' },
  // Call for Armistice, the Founder's in Act II (`commonwealth.ts`).
  { number: 25, id: CALL_FOR_ARMISTICE, step: 'campaign/armistice' },
  // Mass Call for Armistice, which takes its place in Act III (`freedom-for-all.ts`).
  { number: 25, id: MASS_CALL_FOR_ARMISTICE, step: 'campaign/mass-armistice' },
  // Empire Balks at Peace, the Peacekeeper's in Act III (`peaceful-reach.ts`).
  { number: 34, id: EMPIRE_BALKS_AT_PEACE, step: 'campaign/empire-balks' },
  // Peace Dividends, the Peacekeeper's in Act III too.
  { number: 35, id: PEACE_DIVIDENDS, step: 'campaign/peace-dividends' },
  // Advocate's Demand, the Advocate's in Act II (`advocates-demand.ts`): "Scrap this if the Advocate
  // is not in play."
  {
    number: 45,
    id: ADVOCATES_DEMAND,
    inForce: (state) => edictInForce(state, ADVOCATES_DEMAND) && advocateOf(state) !== undefined,
    step: 'campaign/advocates-demand',
  },
  // Use Imperial Foundries, the Admiral's (`admiral.ts`).
  { number: 55, id: IMPERIAL_FOUNDRIES, inForce: foundriesInForce, step: 'campaign/foundries' },
  // Rebuke of the Empaths, the Pacifist's in Act III (`nonviolence.ts`).
  { number: 60, id: REBUKE_OF_THE_EMPATHS, step: 'campaign/rebuke-of-the-empaths' },
  // Reach Rejects Overlord, the Overlord's in Act III (`overlord.ts`).
  { number: 65, id: REACH_REJECTS_OVERLORD, step: 'campaign/reach-rejects-overlord' },
  // Rebuke of the Keepers, the Redeemer's in Act III (`redeemer.ts`).
  { number: 70, id: REBUKE_OF_THE_KEEPERS, step: 'campaign/rebuke-of-the-keepers' },
  // Guilds Decry Terror, the Partisan's, which their Act II Resolution card adds (`terror.ts`).
  { number: 75, id: GUILDS_DECRY_TERROR, step: 'campaign/guilds-decry-terror' },
  // Lords Gain Power, the Warden's in Act III (`feudal-courts.ts`).
  { number: 80, id: LORDS_GAIN_POWER, step: 'campaign/lords-gain-power' },
  // Captive Release, the Survivalist's in Act III (`survivalist.ts`).
  { number: 85, id: CAPTIVE_RELEASE, step: 'campaign/captive-release' },
  // Set Doctrine, the Believer's in Act II (`doctrine.ts`).
  { number: 90, id: SET_DOCTRINE, step: 'campaign/set-doctrine' },
  // Set Lay Doctrine, which takes its place in Act III where the Believer failed Act II.
  { number: 90, id: SET_LAY_DOCTRINE, step: 'campaign/set-lay-doctrine' },
]

const applies = (state: GameState, { id, inForce }: Edict): boolean =>
  inForce === undefined ? id !== undefined && edictInForce(state, id) : inForce(state)

/** The fates' edicts in force, by their cards, in the order they resolve. */
export const fateEdictsInForce = (state: GameState): readonly string[] =>
  EDICTS.filter((edict) => applies(state, edict)).flatMap(({ id }) => id ?? [])

/** The edicts in force in the order they resolve: the card of each a fate's is, and its step. */
export const edictsInForce = (state: GameState): readonly { readonly id?: string; readonly step: string }[] =>
  EDICTS.filter((edict) => applies(state, edict))

/** Resolve the Edicts: each in force, lowest number first, and then what play was about to do. */
export function performEdicts(state: GameState, action: Action): RuleResult {
  const first = edictsInForce(state).reduceRight<Action>(
    (then, edict) => ({ type: edict.step, then }),
    action['then'] as Action,
  )
  return { state, continue: C.then(first) }
}
