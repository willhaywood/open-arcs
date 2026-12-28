/**
 * The Pacifist kept for Act III (Fate 14): their two grand ambitions, Forgive in a Summit, and the
 * edict Rebuke of the Empaths (docs/30 section 7.6). The law Empathy for All is `harm.ts`, and the
 * Vox cards their Act II Resolution card carries here are `itinerant-empaths.ts`.
 *
 *   - **Setup** (objective card, `f14-08`): add Empathy for All (`f14-09`), Reconcile with the
 *     Outraged (`f14-11`) and Rebuke of the Empaths (`f14-12`) to the rules booklet. `f14-10` is a
 *     second copy of the law, a reminder to lie by the map.
 *   - **Grand ambitions** (`grand-ambitions.ts`): have no Trophies and no Captives, and have less
 *     Psionic than their Rivals have together.
 *   - **Reconcile with the Outraged** (Summit): a new Negotiation action, Forgive, takes a Rival's
 *     Outrage as a Favor. In the Call to Order the Summit's caller may Forgive a Rival without
 *     their consent, by giving them a Psionic (`summit.ts`).
 *   - **Rebuke of the Empaths** (edict 60): with Empath declared, each player discards every
 *     resource that matches an Outrage of theirs, and then each with no Psionic Outrage gains 1
 *     Psionic.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 7.6 settles:
 *
 *   - **What a player has** is what counts toward their ambitions (`resourcesHad`): the Well of
 *     Empathy, the Psionic Monopoly's supply and the First Regent's Trust too. Level is not more.
 *   - **Forgive is anybody's**, for one Outrage of a Rival's. The agent on it becomes the
 *     forgiver's Favor, or goes home where it is the forgiver's own (Sower of Division), and the
 *     Outrage is cleared. An Outrage still owed its agent has nothing to take.
 *   - **The Psionic is given and not spent**, so an Outrage does not stop it. It is one the caller
 *     could spend, from their slots first, and not a frozen one. The Rival makes room for it if
 *     they must: the errata takes away the card's note that they must be able to hold it.
 *   - **The Psionic Monopoly's holder** must consent to that gift, unless they are the caller or
 *     the Rival (`consentOf`).
 *   - **The edict's discards** come first, for every player, and then the gains. Everything not
 *     frozen goes, on cards too. With fewer Psionic in the supply than players to gain one, the
 *     player with the initiative chooses who does, one at a time (the FAQ).
 *
 * This file imports none of `laws.ts`, `summit.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  ResourceSlot,
  contentsOf,
  destroyedHome,
  gain,
  heldTokens,
  move,
  outragedResources,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  resourcesHad,
  slotsOf,
  spendToken,
  supplyOf,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { Favors } from './edicts.js'
import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import type { GrandAmbition } from './grand-tests.js'
import { EMPATHY_FOR_ALL } from './harm.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'

/** The Summit card and the edict its setup adds, by their cards. */
export const RECONCILE_WITH_THE_OUTRAGED = 'f14-11'
export const REBUKE_OF_THE_EMPATHS = 'f14-12'

const REBUKE = 'Rebuke of the Empaths'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** The resources `faction` could spend, wherever they are, their slots' first. None is frozen. */
const spendable = (state: GameState, faction: FactionId): readonly string[] => [
  ...heldTokens(state.resources, slotsOf(state, faction)),
  ...(state.hooks.alsoSpendable?.(state, faction) ?? []),
]

// --- Forgive -------------------------------------------------------------------------------------

/** Whether Forgive is among a Summit's Negotiation actions. */
export const mayForgive = (state: Pick<GameState, 'ext'>): boolean => lawInForce(state, RECONCILE_WITH_THE_OUTRAGED)

/**
 * The types of `faction`'s Outrages a Rival could Forgive now: those with an agent on them to take.
 */
export function forgivable(state: GameState, faction: FactionId): readonly Resource[] {
  if (!mayForgive(state)) return []
  return outragedResources(state, faction).filter((r) => contentsOf(state.figures, Location.outrage(faction, r)).length > 0)
}

/** `faction`'s Outrage of a type, cleared, and what was on it taken as Favors by `forgiver`. */
export function forgive(state: GameState, faction: FactionId, resource: Resource, forgiver: FactionId): GameState {
  let { figures } = state
  for (const agent of contentsOf(figures, Location.outrage(faction, resource))) {
    const home = parseFigureId(agent).color === forgiver
    figures = move(figures, agent, home ? destroyedHome(state, agent) : Favors(forgiver))
  }
  const left = outragedResources(state, faction).filter((r) => r !== resource)
  return { ...state, figures, outraged: { ...state.outraged, [faction]: left } }
}

/** The Psionic `faction` would give to Forgive a Rival without their consent, if they have one. */
export const psionicToGive = (state: GameState, faction: FactionId): string | undefined =>
  spendable(state, faction).find((token) => parseResourceToken(token).resource === 'Psionic')

// --- Rebuke of the Empaths -----------------------------------------------------------------------

/** The gains still to come, in turn order from the player with the initiative. */
const Gains = (left: readonly FactionId[], then: Action): Action => ({ type: 'campaign/rebuke-gains', left, then })

/**
 * "Each player discards all resources matching their Outrage types", and who gains is read after.
 */
function performRebuke(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  if (!state.declared.some((d) => d.ambition === 'Empath')) {
    return { state: said(state, `${REBUKE}: Empath is not declared, so nothing happens`), continue: C.then(then) }
  }
  let { resources } = state
  const lines: string[] = []
  for (const faction of state.initiativeOrder) {
    const outraged = outragedResources(state, faction)
    const gone = spendable(state, faction).filter((token) => outraged.includes(parseResourceToken(token).resource))
    if (gone.length === 0) continue
    for (const token of gone) resources = spendToken(resources, token)
    const kinds = outraged.flatMap((r) => {
      const n = gone.filter((token) => parseResourceToken(token).resource === r).length
      return n === 0 ? [] : [`${n} ${r}`]
    })
    lines.push(`${REBUKE}: ${faction} discarded ${list(kinds)}, which match their Outrage`)
  }
  if (lines.length === 0) lines.push(`${REBUKE}: no player has a resource that matches an Outrage of theirs`)
  const calm = state.initiativeOrder.filter((f) => !outragedResources(state, f).includes('Psionic'))
  if (calm.length === 0) lines.push(`${REBUKE}: every player has Psionic Outrage, so nobody gains a Psionic`)
  return { state: { ...said(state, ...lines), resources }, continue: C.then(Gains(calm, then)) }
}

/**
 * The next player to gain a Psionic, and then their slots. The supply is read each time, as a
 * player with no room may put back what they were given.
 */
function performGains(state: GameState, action: Action): RuleResult {
  const left = action['left'] as readonly FactionId[]
  const then = action['then'] as Action
  const [first] = left
  if (first === undefined) return { state, continue: C.then(then) }
  const supply = supplyOf(state.resources, 'Psionic').length
  if (supply === 0) {
    return { state: said(state, `${REBUKE}: the supply has no Psionic left for ${list(left)}`), continue: C.then(then) }
  }
  if (supply >= left.length) return gainOne(state, first, left, then)
  const chooser = state.initiativeOrder[0]!
  return {
    state,
    continue: C.ask(
      chooser,
      left.map(
        (gainer): Action => ({
          type: 'campaign/rebuke-gain',
          faction: chooser,
          gainer,
          left,
          then,
          label: gainer === chooser ? 'Gain 1 Psionic yourself' : `${gainer} gains 1 Psionic`,
        }),
      ),
      `${REBUKE}: the supply has ${supply} Psionic for ${count(left.length, 'player')}. You have the initiative, so choose who gains one`,
    ),
  }
}

function gainOne(state: GameState, gainer: FactionId, left: readonly FactionId[], then: Action): RuleResult {
  const got = gain(state.resources, slotsOf(state, gainer), 'Psionic', ResourceSlot.overflow(gainer))
  const next = { ...said(state, `${REBUKE}: ${gainer} gained 1 Psionic`), resources: got.tracker }
  return { state: next, continue: overflowThen(next, gainer, Gains(left.filter((f) => f !== gainer), then)) }
}

function performGain(state: GameState, action: Action): RuleResult {
  const gainer = action['gainer'] as FactionId
  const left = action['left'] as readonly FactionId[]
  if (!left.includes(gainer) || supplyOf(state.resources, 'Psionic').length === 0) {
    throw new Error(`${gainer} cannot gain a Psionic from ${REBUKE}`)
  }
  return gainOne(state, gainer, left, action['then'] as Action)
}

// --- The fate in Act III -------------------------------------------------------------------------

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpPacifist(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { laws, edicts } = campaignState(state)
  const next = said(
    state,
    `${faction} is the Pacifist: Demonstrate Nonviolence`,
    'Empathy for All, Reconcile with the Outraged and Rebuke of the Empaths were added to the rules booklet',
  )
  return {
    state: withCampaignState(next, {
      laws: [...(laws ?? []), EMPATHY_FOR_ALL, RECONCILE_WITH_THE_OUTRAGED],
      edicts: [...(edicts ?? []), REBUKE_OF_THE_EMPATHS],
    }),
    continue: C.then(then),
  }
}

const HOLD_NOBODY: GrandAmbition = {
  asks: 'Have no Trophies and no Captives',
  fulfilled: (table, faction) => {
    const trophies = contentsOf(table.figures, Location.trophies(faction)).length
    const captives = contentsOf(table.figures, Location.captives(faction)).length
    if (trophies + captives === 0) return { met: true, why: 'no Trophies and no Captives' }
    const held = [
      ...(trophies === 0 ? [] : [trophies === 1 ? '1 Trophy' : `${trophies} Trophies`]),
      ...(captives === 0 ? [] : [count(captives, 'Captive')]),
    ]
    return { met: false, why: list(held) }
  },
}

const GIVE_IT_AWAY: GrandAmbition = {
  asks: 'Rivals have more Psionic in total than they do',
  fulfilled: (table, faction) => {
    const mine = resourcesHad(table, faction, 'Psionic')
    const theirs = table.factions.filter((f) => f !== faction).reduce((n, f) => n + resourcesHad(table, f, 'Psionic'), 0)
    return { met: theirs > mine, why: `${theirs} Psionic with their Rivals to ${mine} of theirs` }
  },
}

/** The Pacifist in Act III: its setup and its two grand ambitions. */
export const PACIFIST_ACT_THREE: FateAct = {
  setUp: setUpPacifist,
  grandAmbitions: [HOLD_NOBODY, GIVE_IT_AWAY],
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/rebuke-of-the-empaths':
      return performRebuke(state, action)
    case 'campaign/rebuke-gains':
      return performGains(state, action)
    case 'campaign/rebuke-gain':
      return performGain(state, action)
    default:
      return undefined
  }
}
