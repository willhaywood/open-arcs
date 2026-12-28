/**
 * The Steward kept for Act III (Fate 1): their two grand ambitions and the edict Imperial Sponsor
 * (docs/30 section 8.1). Govern with Authority, which their setup brings too, is `edicts.ts`.
 *
 *   - **Setup** (objective card, `f01-22a`): add Imperial Sponsor (`f01-23`) to the rules booklet,
 *     and put the Sponsored token on the First Regent tile. Replace the three Govern the Imperial
 *     Reach cards with the three Govern with Authority cards (`f01-24` to `f01-26`). The First
 *     Regent chooses which is on top.
 *   - **Grand ambitions** (`grand-ambitions.ts`): as a Regent, with every Outlaw city on the map
 *     controlled by the Empire; and as First Regent, with more resources in the Imperial Trust than
 *     the chapter's number.
 *   - **Imperial Sponsor** (edict 05): the First Regent must put the Sponsored token on an
 *     undeclared ambition, or leave it where it is. They may then add 1 of their resources to the
 *     Trust.
 *   - **Whoever declares the Sponsored ambition** takes 1 resource from the Trust, gains the second
 *     place Power of the marker they placed, and returns the token to the tile. An Outlaw who does
 *     becomes a Regent.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 8.1 settles:
 *
 *   - **With no First Regent** at setup the Steward chooses the Policy, and the edict does nothing
 *     while there is none. The token waits where it is.
 *   - **Undeclared** is a box with no ambition marker, at any count of players. With every box
 *     declared the token stays, and a resource may still be added.
 *   - **The declaring player picks the resource.** With the Trust empty they still gain the Power.
 *   - **Any way of declaring counts.** A Conspiracy places no marker, so it is worth no Power.
 *   - **With no Regents left**, the Outlaw who becomes one takes the First Regent tile.
 *   - **Oath of Peace** bars War for the player choosing the Policy, whoever is the Steward.
 *   - **Scoring does not move the token** (the official FAQ), and neither does a new chapter.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  RESOURCES,
  ResourceSlot,
  contentsOf,
  gain,
  move,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  slotsOf,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { empireControls } from './control.js'
import { IMPERIAL_SPONSOR, POLICY_NAME, joinEmpire, slotOffers, trustTokens } from './edicts.js'
import type { FateAct } from './fate-acts.js'
import type { GrandAmbition } from './grand-tests.js'
import { oathForbidsWar } from './peacekeeper.js'
import { POLICIES, campaignState, isFirstRegent, isRegent, justDeclared, withCampaignState } from './state.js'
import type { Policy } from './state.js'

const SPONSOR = 'Imperial Sponsor'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

/** The ambition the Sponsored token is on, if it is on one. */
export function sponsoredAmbition(state: Pick<GameState, 'ext'>): Ambition | undefined {
  const { sponsored } = campaignState(state)
  return sponsored === 'tile' ? undefined : sponsored
}

// --- The edict
// -------------------------------------------------------------------------------------

/** The ambition boxes with no ambition marker, where the token may go. */
const undeclared = (state: GameState): readonly Ambition[] =>
  state.ambitions.filter((a) => !state.declared.some((d) => d.ambition === a))

/** The second half of the edict: a resource for the Trust, if the First Regent likes. */
const AddTribute = (faction: FactionId, then: Action): Action => ({ type: 'campaign/sponsor-add', faction, then })

/**
 * The First Regent has to put the token on an undeclared ambition, or leave it on the one it is on.
 */
function performSponsorEdict(state: GameState, action: Action): RuleResult {
  const { firstRegent: faction } = campaignState(state)
  if (faction === undefined) {
    return {
      state: said(state, `${SPONSOR}: the Empire has no First Regent, so nothing happens`),
      continue: C.then(action['then'] as Action),
    }
  }
  const then = AddTribute(faction, action['then'] as Action)
  const at = sponsoredAmbition(state)
  const boxes = state.ambitions.filter((a) => a === at || undeclared(state).includes(a))
  if (boxes.length === 0) {
    return { state: said(state, `${SPONSOR}: every ambition is declared, so the token stays where it is`), continue: C.then(then) }
  }
  const options = boxes.map(
    (ambition): Action => ({
      type: 'campaign/sponsor',
      faction,
      ambition,
      then,
      label: ambition === at ? `Leave it on ${ambition}` : `Sponsor ${ambition}`,
    }),
  )
  if (options.length === 1) return { state, continue: C.then(options[0]!) }
  return { state, continue: C.ask(faction, options, `${SPONSOR}: which ambition has the Sponsored token?`) }
}

function performSponsor(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ambition = action['ambition'] as Ambition
  const at = sponsoredAmbition(state)
  if (campaignState(state).firstRegent !== faction || (ambition !== at && !undeclared(state).includes(ambition))) {
    throw new Error(`${faction} cannot sponsor ${ambition}`)
  }
  const line = ambition === at ? `${faction} left the Sponsored token on ${ambition}` : `${faction} put the Sponsored token on ${ambition}`
  return {
    state: withCampaignState(said(state, `${SPONSOR}: ${line}`), { sponsored: ambition }),
    continue: C.then(action['then'] as Action),
  }
}

/**
 * "Then, you may add 1 resource to the Imperial Trust", whether or not the token moved (the FAQ).
 */
function performAdd(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const offers = slotOffers(state, faction, faction, RESOURCES, then)
  if (offers.length === 0) return { state, continue: C.then(then) }
  const none: Action = { type: 'campaign/sponsor-pass', faction, then, label: 'Add nothing' }
  return { state, continue: C.ask(faction, [...offers, none], `${SPONSOR}: you may add 1 resource to the Imperial Trust`) }
}

// --- Declaring the Sponsored ambition
// --------------------------------------------------------------

/**
 * For the `afterDeclare` hook: what declaring the Sponsored ambition brings, before play goes on to
 * `then`. Undefined for any other ambition. The Power is noted here, off the marker just placed: a
 * Conspiracy being placed has none.
 */
export function sponsorOnDeclare(state: GameState, faction: FactionId, then: Action): Action | undefined {
  const ambition = sponsoredAmbition(state)
  if (ambition === undefined || ambition !== justDeclared(state)) return undefined
  const conspiracy = campaignState(state).conspiracies?.placing !== undefined
  const power = conspiracy ? 0 : (state.declared.at(-1)?.marker.low ?? 0)
  return { type: 'campaign/sponsored', faction, ambition, power, then }
}

/** "Take 1 resource from the Imperial Trust": asked where there is more than one type to take. */
function performSponsored(state: GameState, action: Action): RuleResult {
  const { faction, ambition, power, then } = action as unknown as Declared
  const held = trustTokens(state).map((id) => parseResourceToken(id).resource)
  const types = RESOURCES.filter((r) => held.includes(r))
  const take = (resource?: Resource): Action => ({
    type: 'campaign/sponsored-take',
    faction,
    ambition,
    power,
    ...(resource === undefined ? {} : { resource, label: `Take ${resource}` }),
    then,
  })
  if (types.length < 2) return { state, continue: C.then(take(types[0])) }
  return {
    state,
    continue: C.ask(faction, types.map(take), `${SPONSOR}: you declared the Sponsored ambition. Take 1 resource from the Imperial Trust`),
  }
}

interface Declared {
  readonly faction: FactionId
  readonly ambition: Ambition
  readonly power: number
  readonly resource?: Resource
  readonly then: Action
}

/**
 * The resource, the Power, the token back on the tile, and an Outlaw's new title, in that order.
 */
function performTake(state: GameState, action: Action): RuleResult {
  const { faction, ambition, power, resource, then } = action as unknown as Declared
  if (sponsoredAmbition(state) !== ambition) throw new Error(`the Sponsored token is not on ${ambition}`)
  const token = trustTokens(state).find((id) => parseResourceToken(id).resource === resource)
  if (resource !== undefined && token === undefined) throw new Error(`no ${resource} is in the Imperial Trust`)

  let { resources } = state
  if (resource !== undefined && token !== undefined) {
    // Out of the Trust and through the supply, so the gain is the base rules' own.
    const loose = move(resources, token, ResourceSlot.supply(resource))
    resources = gain(loose, slotsOf(state, faction), resource, ResourceSlot.overflow(faction)).tracker
  }
  const took = resource === undefined ? 'the Imperial Trust has nothing to take' : `${faction} took ${resource} from the Imperial Trust`
  const paid = withCampaignState(
    {
      ...said(
        state,
        `${SPONSOR}: ${faction} declared the Sponsored ambition, ${ambition}`,
        `${SPONSOR}: ${took}`,
        ...(power === 0 ? [] : [`${SPONSOR}: ${faction} gained ${power} Power, second place on the marker placed`]),
        `${SPONSOR}: the Sponsored token went back to the First Regent tile`,
      ),
      resources,
      power: { ...state.power, [faction]: (state.power[faction] ?? 0) + power },
    },
    { sponsored: 'tile' },
  )
  const next = isRegent(paid, faction) ? paid : joinEmpire(paid, faction, SPONSOR)
  return { state: next, continue: overflowThen(next, faction, then) }
}

// --- The fate in Act III
// ---------------------------------------------------------------------------

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpSteward(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { edicts, firstRegent } = campaignState(state)
  const next = withCampaignState(
    said(
      state,
      `${faction} is the Steward: Entrench the Empire in the Reach`,
      'Imperial Sponsor was added to the rules booklet, and the Sponsored token put on the First Regent tile',
      'Govern with Authority took the place of Govern the Imperial Reach',
    ),
    { edicts: [...(edicts ?? []), IMPERIAL_SPONSOR], sponsored: 'tile' },
  )
  const chooser = firstRegent ?? faction
  const options = POLICIES.filter((p) => p !== 'war' || !oathForbidsWar(state, chooser)).map(
    (to): Action => ({ type: 'campaign/authority', faction: chooser, to, then, label: `Put ${POLICY_NAME[to]} on top` }),
  )
  return { state: next, continue: C.ask(chooser, options, 'Govern with Authority: choose the Imperial Policy') }
}

function performAuthority(state: GameState, action: Action): RuleResult {
  const to = action['to'] as Policy
  const line = `${action['faction'] as FactionId} put ${POLICY_NAME[to]} on top of Govern with Authority`
  return { state: withCampaignState(said(state, line), { policy: to }), continue: C.then(action['then'] as Action) }
}

/**
 * The systems with a city of an Outlaw's, fresh or damaged. One on a Flagship board is not on the
 * map.
 */
export const outlawCities = (state: GameState): readonly SystemId[] =>
  state.board.systems.filter((s) =>
    contentsOf(state.figures, Location.system(s)).some((id) => {
      const { color, piece } = parseFigureId(id)
      return piece === 'City' && state.factions.some((f) => f === color && !isRegent(state, f))
    }),
  )

/** Met with no Outlaw, or none with a city on the map, as well: there is then none to control. */
const ENTRENCHED: GrandAmbition = {
  asks: 'As a Regent, with every Outlaw city on the map in a system the Empire controls',
  fulfilled: (table, faction) => {
    if (!isRegent(table, faction)) return { met: false, why: 'not a Regent' }
    if (table.factions.every((f) => isRegent(table, f))) return { met: true, why: 'no player is an Outlaw' }
    const cities = outlawCities(table)
    if (cities.length === 0) return { met: true, why: 'no Outlaw city on the map' }
    const free = cities.filter((s) => !empireControls(table, s)).length
    return {
      met: free === 0,
      why: free === 0 ? 'the Empire controls every Outlaw city' : `${count(free, 'Outlaw city', 'Outlaw cities')} the Empire does not control`,
    }
  },
}

/** The Trust's count against the chapter's number, read as the chapter ends. */
const FULL_TRUST: GrandAmbition = {
  asks: "As First Regent, with more resources in the Imperial Trust than the chapter's number",
  fulfilled: (table, faction) => {
    if (!isFirstRegent(table, faction)) return { met: false, why: 'not the First Regent' }
    const held = trustTokens(table).length
    return { met: held > table.chapter, why: `${count(held, 'resource')} in the Imperial Trust in chapter ${table.chapter}` }
  },
}

/** The Steward in Act III: its setup and its two grand ambitions. */
export const STEWARD_ACT_THREE: FateAct = {
  setUp: setUpSteward,
  grandAmbitions: [ENTRENCHED, FULL_TRUST],
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/authority':
      return performAuthority(state, action)
    case 'campaign/imperial-sponsor':
      return performSponsorEdict(state, action)
    case 'campaign/sponsor':
      return performSponsor(state, action)
    case 'campaign/sponsor-add':
      return performAdd(state, action)
    case 'campaign/sponsor-pass':
      return {
        state: said(state, `${SPONSOR}: ${action['faction'] as FactionId} added nothing to the Imperial Trust`),
        continue: C.then(action['then'] as Action),
      }
    case 'campaign/sponsored':
      return performSponsored(state, action)
    case 'campaign/sponsored-take':
      return performTake(state, action)
    default:
      return undefined
  }
}
