/**
 * The Edicts: the First Regent governs the Empire (campaign rulebook p20-21).
 *
 * One edict is in force from setup, Govern the Imperial Reach. It is three cards, each a Policy,
 * and the one on top is the Imperial Policy. When the Edicts resolve, the First Regent either
 * changes the Policy and does nothing more, or enforces it:
 *
 *   1. **The Imperial Demand.** One piece from each regent, of the kind the Policy names. A
 *      resource goes into the Imperial Trust; a trophy or captive goes to the First Regent. A
 *      rival regent with nothing to give gives an agent as a Favor, and one with no agents either
 *      may be made an outlaw.
 *   2. **The Imperial Action.** Peace: each regent gains its city bonus. Escalation: two Imperial
 *      ships are placed. War: each regent is given a Weapon.
 *
 * The Imperial Trust is a pile of its own in the resource tracker. Its tokens are frozen: nothing
 * in the base rules reaches a token outside a faction's slots, so they cannot be spent, given or
 * discarded, and the base rules need no telling. They count toward the First Regent's ambitions
 * through the `alsoHolds` hook (`laws.ts`). A rival's steal reaches them through the
 * `alsoStealable` hook (`frozenOf`), and the Demand takes a rival's frozen resources too.
 *
 * What a Favor buys is a Summit's to say (`summit.ts`).
 *
 * The table sees each part before the next one changes the board: a changed Policy, the Demand
 * once every regent has paid, and the Imperial Action are each an event's stop (`steps.ts`),
 * holding what the log gained in that part, and the First Regent sends the game on. The
 * questions asked along the way are asked as they always were.
 *
 * Under the Steward's Imperial Quorum the same three things, the Demand, the Action and the change
 * of Policy, go to three Regents in turn (`quorum.ts`), and each part's stop is its own Regent's.
 * Which edicts resolve, and in what order, is `edict-order.ts`.
 *
 * A Steward kept for Act III replaces the three cards with **Govern with Authority** (`f01-24` to
 * `f01-26`, docs/30 section 8.1). Each is the same Policy with more to it, and Imperial Quorum
 * still says who does each part:
 *
 *   - **The Demand** falls as well on each Outlaw with a Loyal city or their Flagship in a system
 *     the Empire controls. One with nothing to give gives a Favor, and one with no agents gives
 *     nothing, as only a Regent can be made an Outlaw.
 *   - **The Action.** Peace doubles each Regent's city bonus. Escalation places 4 ships. War gives
 *     each Regent a Weapon and any 1 resource, which whoever takes the Action chooses. Each comes
 *     from the supply of its type, or from the Trust if that is empty, and as much is given as
 *     there is (the official FAQ).
 */

import {
  Continue as C,
  Location,
  RESOURCES,
  ResourceSlot,
  alsoBuildings,
  captiveTokens,
  citiesInReserve,
  contentsOf,
  firstInTurnOrder,
  gain,
  heldTokens,
  isFaction,
  move,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  pieceName,
  register,
  slotKeys,
  slotsOf,
  supplyOf,
  withArticle,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { empireControls } from './control.js'
import { flagshipSystem } from './flagship.js'
import { collectIntoVault, vaultFrozen, vaultTakes } from './guardian.js'
import { leagueHolder, leagueTokens } from './magnate.js'
import { arsenalFrozen, asksOnCollect, collectOntoArsenal, oathForbidsWar } from './peacekeeper.js'
import { POLICIES, campaignState, edictInForce, isRegent, withCampaignState } from './state.js'
import type { Policy } from './state.js'
import { markStep, pause } from './steps.js'
import { buryAuthorityOfOutlaws } from './steward.js'

export const POLICY_NAME: Readonly<Record<Policy, string>> = {
  peace: 'A Policy of Peace',
  escalation: 'A Policy of Escalation',
  war: 'A Policy of War',
}

/** The Imperial Action of each Policy, by name. */
export const IMPERIAL_ACTION_NAME: Readonly<Record<Policy, string>> = {
  peace: 'Celebrate Regency',
  escalation: 'Requisition Ships',
  war: 'Distribute Arms',
}

/** Imperial Quorum, the Steward's edict of Act II, which resolves in place of this one (`quorum.ts`). */
export const IMPERIAL_QUORUM = 'f01-13'

/**
 * Imperial Sponsor, the Steward's edict of Act III (`imperial-sponsor.ts`). Their setup puts Govern
 * with Authority in place of Govern the Imperial Reach with it.
 */
export const IMPERIAL_SPONSOR = 'f01-23'

/** The Govern with Authority card of each Policy. */
export const AUTHORITY: Readonly<Record<Policy, string>> = { war: 'f01-24', escalation: 'f01-25', peace: 'f01-26' }

/** Whether the Policies are Govern with Authority's, a kept Steward's in Act III. */
export const governsWithAuthority = (state: Pick<GameState, 'ext'>): boolean => edictInForce(state, IMPERIAL_SPONSOR)

/** What each Policy demands of a regent. War demands a trophy or a captive instead. */
const DEMANDED: Readonly<Record<Exclude<Policy, 'war'>, readonly Resource[]>> = {
  peace: ['Relic', 'Psionic'],
  escalation: ['Material', 'Fuel', 'Weapon'],
}

/** How many Imperial ships the Policy of Escalation places, where that many are left. */
export const shipsRequisitioned = (state: Pick<GameState, 'ext'>): number => (governsWithAuthority(state) ? 4 : 2)

/** The Imperial Trust: a pile in the resource tracker, on the First Regent's tile. */
export const TRUST = 'trust'
/** The agents a player holds as Favors, by whose they were. */
export const Favors = (holder: FactionId): string => `favors:${holder}`

/** Setup: the Trust and each player's Favors need somewhere to be. */
export function registerEdictPiles(state: GameState): GameState {
  let figures = state.figures
  for (const f of state.factions) figures = register(figures, Favors(f))
  return { ...state, resources: register(state.resources, TRUST), figures }
}

/** The tokens in the Imperial Trust. */
export function trustTokens(state: Pick<GameState, 'resources'>): readonly string[] {
  return contentsOf(state.resources, TRUST)
}

/** The agents `holder` has taken as Favors. */
export function favorsOf(state: Pick<GameState, 'figures'>, holder: FactionId): readonly FigureId[] {
  return contentsOf(state.figures, Favors(holder))
}

/**
 * A player's frozen resources, and where each is: the Imperial Trust's if they are the First
 * Regent, and the Merchant League's, Arsenal Keepers' and Green Vault's if they hold the card.
 * "Rivals can steal and take frozen resources, including for the Imperial Demand" (p27). Only
 * Arsenal Keepers has a raid cost, so a raid takes none of the others' (p21), while a steal such as
 * Silver-Tongues' can (`RuleHooks.alsoStealable`).
 */
export function frozenOf(state: GameState, faction: FactionId): readonly { token: string; from: string }[] {
  const trust = campaignState(state).firstRegent === faction ? trustTokens(state) : []
  const league = leagueHolder(state) === faction ? leagueTokens(state) : []
  return [
    ...trust.map((token) => ({ token, from: 'Imperial Trust' })),
    ...league.map((token) => ({ token, from: 'Merchant League' })),
    ...arsenalFrozen(state, faction),
    ...vaultFrozen(state, faction),
  ]
}

/**
 * What the Trust adds to a faction's count of a resource: "Frozen resources still add to your
 * ambitions!" (p21). The tile is the First Regent's, so the tokens are the First Regent's.
 */
export function trustHolding(state: GameState, faction: FactionId, resource: Resource): number | undefined {
  if (campaignState(state).firstRegent !== faction) return undefined
  return trustTokens(state).filter((id) => parseResourceToken(id).resource === resource).length
}

// --- the edict -----------------------------------------------------------------------------

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Edict 03 or 02, with nobody to resolve it. */
export const ungoverned = (state: GameState, then: Action): RuleResult => ({
  state: said(state, 'Edicts: the Empire has no First Regent to govern it'),
  continue: C.then(then),
})

/**
 * Govern the Imperial Reach (03). "The First Regent must either enforce or change the Imperial
 * Policy."
 */
export function performImperialReach(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const { firstRegent, policy } = campaignState(state)
  if (firstRegent === undefined) return ungoverned(state, then)
  const enforce: Action = {
    type: 'campaign/policy-enforce',
    faction: firstRegent,
    // For the table to read: which card is on top. Enforcing reads the Policy from the state.
    policy,
    then,
    label: `Enforce ${POLICY_NAME[policy]}`,
  }
  // Oath of Peace: "You cannot change Imperial Policy to War, and you cannot enforce Imperial War
  // Policy" (`peacekeeper.ts`). Two answers always remain.
  const peace = oathForbidsWar(state, firstRegent)
  const changes: Action[] = POLICIES.filter((p) => p !== policy && !(peace && p === 'war')).map((to) => ({
    type: 'campaign/policy-switch',
    faction: firstRegent,
    to,
    then,
    label: `Change to ${POLICY_NAME[to]}`,
  }))
  const unenforced = peace && policy === 'war'
  const answers = unenforced ? changes : [enforce, ...changes]
  const prompt = unenforced ? 'Oath of Peace: change the Imperial Policy from War' : 'Enforce the Imperial Policy, or change it'
  return {
    state: said(state, `Edicts: ${firstRegent} governs the Imperial Reach under ${POLICY_NAME[policy]}`),
    continue: C.ask(firstRegent, answers, prompt),
  }
}

/**
 * Who a part of the Edicts is by, for its step: the First Regent, and under the Imperial Quorum
 * `by`, the Regent it gives the part to.
 */
function partOf(state: GameState, by: FactionId): { readonly firstRegent: FactionId; readonly by?: FactionId } {
  if (!edictInForce(state, IMPERIAL_QUORUM)) return { firstRegent: by }
  return { firstRegent: campaignState(state).firstRegent ?? by, by }
}

/**
 * "If they change it, they choose a new Govern the Imperial Reach edict card to place on top."
 * Nothing more happens, and the table stops on the new card.
 */
export function performSwitch(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const to = action['to'] as Policy
  const line = `${faction} changed the Imperial Policy to ${POLICY_NAME[to]}`
  const next = withCampaignState(said(state, line), { policy: to })
  return pause(
    next,
    { kind: 'edict', part: 'change', ...partOf(state, faction), policy: to, lines: [line], systems: [] },
    action['then'] as Action,
    'The Edicts: the Imperial Policy changed',
    faction,
  )
}

/** Open a part of the Edicts as the step, so that ships it places can mark it. */
export function openEdictStep(state: GameState, part: 'demand' | 'action', by: FactionId): GameState {
  const { policy } = campaignState(state)
  return withCampaignState(state, { step: { kind: 'edict', part, ...partOf(state, by), policy, lines: [], systems: [] } })
}

/** Close the open part of the Edicts with what the log gained since `from`, and stop on it. */
export const EdictReport = (from: number, then: Action): Action => ({ type: 'campaign/edict-report', from, then })

export function performEdictReport(state: GameState, action: Action): RuleResult {
  const step = campaignState(state).step
  if (step?.kind !== 'edict') throw new Error('a part of the Edicts is reported with none open')
  return pause(
    state,
    { ...step, lines: state.log.slice(action['from'] as number) },
    action['then'] as Action,
    step.part === 'demand' ? 'The Edicts: the Imperial Demand' : 'The Edicts: the Imperial Action',
    step.by ?? step.firstRegent,
  )
}

const Demand = (faction: FactionId, from: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/demand',
  faction,
  from,
  then,
})

const ImperialAction = (faction: FactionId, then: Action): Action => ({
  type: 'campaign/imperial-action',
  faction,
  then,
})

/** "If they enforce it, they collect the listed Imperial Demand and then take the listed Imperial Action." */
export function performEnforce(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const enforced = said(state, `${faction} enforced ${POLICY_NAME[campaignState(state).policy]}`)
  return collectDemand(enforced, faction, ImperialAction(faction, action['then'] as Action))
}

/**
 * Whether an Outlaw owes the Demand under Govern with Authority: the Empire controls a system with
 * a Loyal city of theirs in it, or with their Flagship.
 */
const owesAsOutlaw = (state: GameState, faction: FactionId): boolean =>
  governsWithAuthority(state) &&
  state.board.systems.some(
    (s) => empireControls(state, s) && (flagshipSystem(state, faction) === s || piecesIn(state, faction, 'City', s).length > 0),
  )

/** Everybody the Demand is collected from: the Regents, and Outlaws who owe it. */
export const demandedOf = (state: GameState): readonly FactionId[] =>
  state.factions.filter((f) => isRegent(state, f) || owesAsOutlaw(state, f))

/** The First Regent collects the Policy's Demand from each in turn, and the table stops on it. */
export function collectDemand(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { policy } = campaignState(state)
  const owing = demandedOf(state)
  // Peace and Escalation take "from each Regent, even you"; War takes "from each Rival Regent".
  const from = policy === 'war' ? owing.filter((f) => f !== faction) : owing
  const nobody = governsWithAuthority(state) ? 'there is nobody to demand from' : 'there is no rival regent to demand from'
  // The Demand's stop says what it collected, and says so when there was nobody to ask.
  const opened = openEdictStep(from.length === 0 ? said(state, `The Imperial Demand: ${nobody}`) : state, 'demand', faction)
  return { state: opened, continue: C.then(Demand(faction, from, EdictReport(state.log.length, then))) }
}

// --- the Imperial Demand -------------------------------------------------------------------

/** A regent's own piece, or the Empire's: what the Policy of War may not take. */
function isImperialOrRegent(state: GameState, piece: FigureId): boolean {
  const { color } = parseFigureId(piece)
  return color === 'empire' || (isFaction(color) && isRegent(state, color))
}

const takeLabel =
  (faction: FactionId, payer: FactionId) =>
  (what: string): string =>
    payer === faction ? `Add your ${what}` : `Take ${payer}'s ${what}`

/**
 * What `payer`'s slots hold of `types` for the Trust: one option for each type, or for each raid
 * cost of the slots it is in where there is more than one.
 */
export function slotOffers(
  state: GameState,
  faction: FactionId,
  payer: FactionId,
  types: readonly Resource[],
  then: Action,
): Action[] {
  const take = takeLabel(faction, payer)
  const offers: Action[] = []
  for (const resource of types) {
    const slots = slotsOf(state, payer).filter((slot) =>
      contentsOf(state.resources, slot).some((id) => parseResourceToken(id).resource === resource),
    )
    const costs = [...new Set(slots.map(slotKeys))].sort((a, b) => a - b)
    if (costs.length === 1) {
      offers.push({ type: 'campaign/collect', faction, payer, resource, then, label: take(resource) })
      continue
    }
    for (const keys of costs) {
      offers.push({
        type: 'campaign/collect',
        faction,
        payer,
        resource,
        slot: slots.filter((slot) => slotKeys(slot) === keys).at(-1)!,
        then,
        label: take(`${resource} from a ${keys}-key slot`),
      })
    }
  }
  return offers
}

/**
 * What the First Regent may take from `payer` under the Policy, one option for each kind: a
 * resource by its type, a trophy or captive by whose piece it was and what.
 *
 * The First Regent takes one piece from each regent (p20), so which of two tokens of a kind
 * is theirs to choose. Slots differ only in their raid cost, and a player rearranges their row
 * only on a gain or when a city covers a slot (base rulebook p17), so the choice is the raid cost
 * of the slot it leaves empty. Where a kind sits in slots of more than one cost, there is one
 * option for each cost, naming the slot. Otherwise the kind is one option, as it always was.
 *
 * A rival's frozen resources may be taken as well (p27), one option for each type in each place,
 * named by a token. The First Regent's own frozen resources cannot be given, so they add only
 * from their slots.
 */
function demandOffers(state: GameState, faction: FactionId, payer: FactionId, then: Action): Action[] {
  const { policy } = campaignState(state)
  // War never asks the First Regent for anything, so its labels only ever name a rival.
  const take = takeLabel(faction, payer)

  if (policy !== 'war') {
    const fromSlots = slotOffers(state, faction, payer, DEMANDED[policy], then)
    const frozen: Action[] = []
    const seen = new Set<string>()
    for (const { token, from } of payer === faction ? [] : frozenOf(state, payer)) {
      const resource = parseResourceToken(token).resource
      if (!DEMANDED[policy].includes(resource) || seen.has(`${from}|${resource}`)) continue
      seen.add(`${from}|${resource}`)
      frozen.push({
        type: 'campaign/collect',
        faction,
        payer,
        resource,
        token,
        from,
        then,
        label: take(`${resource} from the ${from}`),
      })
    }
    return [...fromSlots, ...frozen]
  }

  const offers: Action[] = []
  const seen = new Set<string>()
  for (const [pile, noun] of [
    [Location.trophies(payer), 'trophy'],
    [Location.captives(payer), 'captive'],
  ] as const) {
    for (const piece of contentsOf(state.figures, pile)) {
      if (isImperialOrRegent(state, piece)) continue
      const { color, piece: kind } = parseFigureId(piece)
      const key = `${noun}:${color}:${kind}`
      if (seen.has(key)) continue
      seen.add(key)
      offers.push({
        type: 'campaign/collect',
        faction,
        payer,
        piece,
        then,
        label: take(`${pieceName(color, kind)} ${noun}`),
      })
    }
  }
  // A resource in the payer's Captives box is a Captive, frozen or not (`guardian.ts`).
  const held = captiveTokens(state.resources, payer)
  for (const resource of RESOURCES) {
    const captive = held.find((id) => parseResourceToken(id).resource === resource)
    if (captive !== undefined) {
      offers.push({ type: 'campaign/collect', faction, payer, captive, then, label: take(`${resource} captive`) })
    }
  }
  return offers
}

/**
 * Collect from the next regent in line.
 *
 * The First Regent chooses only where there is a choice: which of two kinds to take, or whether
 * to expel a regent who has nothing left to give. Everything else is forced and is simply done.
 */
export function performDemand(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const [payer, ...rest] = action['from'] as readonly FactionId[]
  const then = action['then'] as Action
  if (payer === undefined) return { state, continue: C.then(then) }

  const next = Demand(faction, rest, then)
  const offers = demandOffers(state, faction, payer, next)
  if (offers.length > 1) {
    return {
      state,
      continue: C.ask(faction, offers, `The Imperial Demand: what ${payer === faction ? 'you add' : `${payer} gives`}`),
    }
  }
  if (offers.length === 1) return { state, continue: C.then(offers[0]!) }

  // "The First Regent must also add 1 resource ... if they have it", and nothing is asked of
  // them in its place.
  if (payer === faction) {
    return { state: said(state, `${faction} had nothing the Demand asks for`), continue: C.then(next) }
  }

  // "If a Rival Regent has no pieces shown by the Demand, the First Regent must take 1 agent
  // from the Rival's supply as a Favor."
  const agent = contentsOf(state.figures, Location.reserve(payer)).find(
    (id) => parseFigureId(id).piece === 'Agent',
  )
  if (agent !== undefined) {
    return {
      state: {
        ...said(state, `${payer} had nothing the Demand asks for: ${faction} took an agent as a Favor`),
        figures: move(state.figures, agent, Favors(faction)),
      },
      continue: C.then(next),
    }
  }

  // Govern with Authority: an Outlaw has no title to lose.
  if (!isRegent(state, payer)) {
    return {
      state: said(state, `${payer} had nothing the Demand asks for, and no agent to give as a Favor`),
      continue: C.then(next),
    }
  }

  // "If they have no agents, the First Regent may make them an Outlaw."
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/expel', faction, payer, then: next, label: `Make ${payer} an Outlaw` },
        { type: 'campaign/forgive', faction, payer, then: next, label: `Let ${payer} stay` },
      ],
      `${payer} has nothing the Demand asks for, and no agents`,
    ),
  }
}

export function performCollect(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const payer = action['payer'] as FactionId
  const then = action['then'] as Action
  const resource = action['resource'] as Resource | undefined

  if (resource !== undefined) {
    // A frozen resource is named by its token: a rival's, still where it was offered from.
    const named = action['token'] as string | undefined
    const frozen =
      named === undefined || payer === faction ? undefined : frozenOf(state, payer).find((o) => o.token === named)
    if (named !== undefined && (frozen === undefined || parseResourceToken(named).resource !== resource)) {
      throw new Error(`${payer} holds no frozen ${resource} to collect: ${named}`)
    }
    // A slot named where the kind sits in slots of different raid costs. A collect from before
    // names none, and takes from the last slot holding the kind, as it always did.
    const slot = action['slot'] as string | undefined
    if (slot !== undefined && !slotsOf(state, payer).includes(slot)) {
      throw new Error(`${slot} is not one of ${payer}'s slots`)
    }
    const token =
      frozen?.token ??
      heldTokens(state.resources, slot === undefined ? slotsOf(state, payer) : [slot])
        .filter((id) => parseResourceToken(id).resource === resource)
        .at(-1)
    if (token === undefined) throw new Error(`${payer} holds no ${resource} to collect`)
    // Arsenal Keepers: a Weapon taken "even when you are taking it for the Imperial Trust" may go
    // on the card instead (`peacekeeper.ts`). The collection is asked again with the answer.
    const arsenal = action['arsenal'] as boolean | undefined
    if (arsenal === undefined && asksOnCollect(state, faction, payer, resource)) {
      return {
        state,
        continue: C.ask(
          faction,
          [
            { ...action, arsenal: true, label: 'Put the Weapon on Arsenal Keepers' },
            { ...action, arsenal: false, label: 'Put the Weapon in the Imperial Trust' },
          ],
          'Arsenal Keepers: you are taking a Weapon for the Imperial Trust. Put it on the card instead?',
        ),
      }
    }
    if (arsenal !== undefined && !asksOnCollect(state, faction, payer, resource)) {
      throw new Error(`${faction} may not put this ${resource} on Arsenal Keepers`)
    }
    // Green Vault says the same of Material and Fuel, and its holder's Captives (`guardian.ts`).
    const vault = action['vault'] as boolean | undefined
    if (vault === undefined && vaultTakes(state, faction, payer, resource)) {
      return {
        state,
        continue: C.ask(
          faction,
          [
            { ...action, vault: true, label: `Put the ${resource} in your Captives` },
            { ...action, vault: false, label: `Put the ${resource} in the Imperial Trust` },
          ],
          `Green Vault: you are taking ${resource} for the Imperial Trust. Put it in your Captives instead?`,
        ),
      }
    }
    if (vault !== undefined && !vaultTakes(state, faction, payer, resource)) {
      throw new Error(`${faction} may not put this ${resource} in their Captives`)
    }
    const line =
      payer === faction
        ? `${faction} added ${resource} to the Imperial Trust`
        : frozen !== undefined
          ? `${faction} collected ${resource} from ${payer}'s ${frozen.from} for the Imperial Trust`
          : `${faction} collected ${resource} from ${payer} for the Imperial Trust`
    if (arsenal === true) return { state: collectOntoArsenal(said(state, line), faction, token), continue: C.then(then) }
    if (vault === true) return { state: collectIntoVault(said(state, line), faction, token), continue: C.then(then) }
    return {
      state: { ...said(state, line), resources: move(state.resources, token, TRUST) },
      continue: C.then(then),
    }
  }

  const captive = action['captive'] as string | undefined
  if (captive !== undefined) {
    if (!captiveTokens(state.resources, payer).includes(captive)) throw new Error(`${payer} holds no such captive: ${captive}`)
    return {
      state: {
        ...said(state, `${faction} collected a ${parseResourceToken(captive).resource} captive from ${payer}`),
        resources: move(state.resources, captive, Location.captives(faction)),
      },
      continue: C.then(then),
    }
  }

  const piece = action['piece'] as FigureId
  const trophy = contentsOf(state.figures, Location.trophies(payer)).includes(piece)
  if (!trophy && !contentsOf(state.figures, Location.captives(payer)).includes(piece)) {
    throw new Error(`${payer} holds no such trophy or captive: ${piece}`)
  }
  if (isImperialOrRegent(state, piece)) throw new Error(`the Demand may not take ${piece}`)
  const { color, piece: kind } = parseFigureId(piece)
  return {
    state: {
      ...said(state, `${faction} collected ${withArticle(pieceName(color, kind))} ${trophy ? 'trophy' : 'captive'} from ${payer}`),
      figures: move(state.figures, piece, trophy ? Location.trophies(faction) : Location.captives(faction)),
    },
    continue: C.then(then),
  }
}

/**
 * The rules version from which the First Regent tile goes to the first in turn order of the Regents
 * tied for the most Power (`firstInTurnOrder`): the campaign rulebook names no tiebreaker, so the
 * base one stands. Before it the one leaving chose, and a game begun then keeps that so its journal
 * replays (`RULES_VERSION`).
 */
const HEIR_BY_TURN_ORDER_FROM = 42

/**
 * A regent becomes an Outlaw, however it comes about: an edict's expulsion, a card, or the Call
 * to Order of a Summit. From here the laws treat them as an outlaw (`laws.ts`).
 *
 * The rule is the Summit's (p16, Leave the Empire): "Flip your Regent title card to Outlaw. If
 * you are the First Regent, give the First Regent tile to the Regent with the most Power.
 * Resources stay in the Imperial Trust. If there are no Regents, return all resources from the
 * Imperial Trust to the supply, lose 1 Power per resource returned, and place the First Regent
 * tile in the supply."
 *
 * Of Regents tied for the most Power the first in turn order takes it (`HEIR_BY_TURN_ORDER_FROM`).
 */
export function leaveEmpire(state: GameState, faction: FactionId, then: Action): RuleResult {
  const campaign = campaignState(state)
  if (!campaign.regents.includes(faction)) throw new Error(`${faction} is not a regent`)
  const governed = campaign.firstRegent === faction
  const left = buryAuthorityOfOutlaws(
    withCampaignState(said(state, `${faction} became an Outlaw`), {
      regents: campaign.regents.filter((f) => f !== faction),
      // The tile is in nobody's hands until it is given on, or for good if nobody is left.
      ...(governed ? { firstRegent: undefined } : {}),
    }),
  )
  if (!governed) return { state: left, continue: C.then(then) }

  const regents = left.factions.filter((f) => isRegent(left, f))
  if (regents.length === 0) return { state: dissolveTrust(left, faction), continue: C.then(then) }

  const most = Math.max(...regents.map((f) => left.power[f] ?? 0))
  const tied = regents.filter((f) => (left.power[f] ?? 0) === most)
  const heirs: Action[] = (left.rulesVersion >= HEIR_BY_TURN_ORDER_FROM ? [firstInTurnOrder(left, tied)] : tied)
    .map((to) => ({ type: 'campaign/first-regent', faction, to, then, label: `Give the First Regent tile to ${to}` }))
  if (heirs.length === 1) return { state: left, continue: C.then(heirs[0]!) }
  return {
    state: left,
    continue: C.ask(faction, heirs, 'Regents are tied for the most Power: who takes the First Regent tile?'),
  }
}

/** The Empire has no regents: the Trust goes back to the supply, at a Power each to its last holder. */
function dissolveTrust(state: GameState, faction: FactionId): GameState {
  const tokens = trustTokens(state)
  let resources = state.resources
  for (const id of tokens) resources = move(resources, id, ResourceSlot.supply(parseResourceToken(id).resource))
  const lines = ['The Empire has no regents: the First Regent tile returned to the supply']
  if (tokens.length > 0) {
    lines.push(
      `The Imperial Trust's ${tokens.length} resource${tokens.length === 1 ? '' : 's'} returned to the supply`,
      `${faction} lost ${tokens.length} power`,
    )
  }
  return {
    ...said(state, ...lines),
    resources,
    // Below 0 if need be: the rulebook's own example (p28) takes a player under it.
    power: { ...state.power, [faction]: (state.power[faction] ?? 0) - tokens.length },
  }
}

/**
 * What leaving would cost `faction` beyond its title, in a few words for the player deciding, or
 * undefined for a regent who is not the First.
 */
export function leavingMeans(state: GameState, faction: FactionId): string | undefined {
  if (campaignState(state).firstRegent !== faction) return undefined
  if (state.factions.some((f) => f !== faction && isRegent(state, f))) return 'the First Regent tile passes on'
  const held = trustTokens(state).length
  return held === 0
    ? 'the Empire is left with no regents'
    : `the Empire is left with no regents, and you lose ${held} power for the Imperial Trust`
}

/**
 * An Outlaw becomes a Regent by a card that says so, `by`. Where there was no Regent they are the
 * First, as Revive the Empire has it (`summit.ts`).
 */
export function joinEmpire(state: GameState, faction: FactionId, by: string): GameState {
  const { regents } = campaignState(state)
  const first = regents.length === 0
  return withCampaignState(
    said(state, `${faction} became a Regent (${by})`, ...(first ? [`${faction} became the First Regent`] : [])),
    { regents: [...regents, faction], ...(first ? { firstRegent: faction } : {}) },
  )
}

/** A regent chose to go. */
export function performLeave(state: GameState, action: Action): RuleResult {
  return leaveEmpire(state, action['faction'] as FactionId, action['then'] as Action)
}

/** The First Regent tile, given on by the one who left. */
export function performFirstRegent(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const to = action['to'] as FactionId
  if (!isRegent(state, to)) throw new Error(`${to} is not a regent, and cannot be the First`)
  return {
    state: withCampaignState(said(state, `${faction} gave the First Regent tile to ${to}`), { firstRegent: to }),
    continue: C.then(action['then'] as Action),
  }
}

/** The Imperial Demand's expulsion. Only a rival can be expelled, so never the First Regent. */
export function performExpel(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const payer = action['payer'] as FactionId
  if (campaignState(state).firstRegent === payer) throw new Error('the First Regent cannot be expelled')
  return leaveEmpire(said(state, `${faction} expelled ${payer} from the Empire`), payer, action['then'] as Action)
}

export function performForgive(state: GameState, action: Action): RuleResult {
  const next = said(state, `${action['faction'] as string} let ${action['payer'] as string} stay in the Empire`)
  return { state: next, continue: C.then(action['then'] as Action) }
}

// --- the Imperial Action -------------------------------------------------------------------

function piecesIn(state: GameState, color: string, piece: 'Ship' | 'City', s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === piece
  })
}

const imperialReserve = (state: GameState): FigureId[] =>
  contentsOf(state.figures, Location.reserve('empire')).filter((id) => parseFigureId(id).piece === 'Ship')

/**
 * "Each Regent gains the bonus city Power shown on all uncovered city slots on their player board",
 * and double that under Govern with Authority.
 */
function celebrateRegency(state: GameState): GameState {
  const power = { ...state.power }
  const log: string[] = []
  const doubled = governsWithAuthority(state)
  for (const f of state.factions) {
    if (!isRegent(state, f)) continue
    const left = citiesInReserve(state, f)
    // The last two slots a city leaves show +2 and +3.
    const bonus = ((left < 2 ? 2 : 0) + (left < 1 ? 3 : 0)) * (doubled ? 2 : 1)
    if (bonus === 0) continue
    power[f] = (power[f] ?? 0) + bonus
    log.push(`${f} gained ${bonus} power for its cities${doubled ? ', doubled' : ''}`)
  }
  return { ...state, power, log: [...state.log, ...(log.length > 0 ? log : ['No regent has a city bonus to gain'])] }
}

/**
 * "Place 2 fresh Imperial ships in an Empire-controlled system. If no systems are controlled by
 * the Empire, place them at a Loyal starport instead." The Empire controls a system with a fresh
 * Imperial ship in it. A starport on a Flagship board is in the Flagship's system, as it is for
 * lore (p25). Govern with Authority places 4, and fewer where the supply is short of them.
 */
function requisitionShips(state: GameState, faction: FactionId, then: Action): RuleResult {
  if (imperialReserve(state).length === 0) {
    return { state: said(state, 'No Imperial ships are left to requisition'), continue: C.then(then) }
  }
  const imperial = state.board.systems.filter((s) =>
    piecesIn(state, 'empire', 'Ship', s).some((id) => !state.damaged.includes(id)),
  )
  const starports = state.board.systems.filter((s) =>
    [...contentsOf(state.figures, Location.system(s)), ...alsoBuildings(state, faction, s)].some((id) => {
      const f = parseFigureId(id)
      return f.color === faction && f.piece === 'Starport'
    }),
  )
  const systems = imperial.length > 0 ? imperial : starports
  if (systems.length === 0) {
    return { state: said(state, `${faction} has nowhere to place Imperial ships`), continue: C.then(then) }
  }
  const options: Action[] = systems.map((system) => ({
    type: 'campaign/requisition',
    faction,
    system,
    then,
    label: `Place Imperial ships in ${system}`,
  }))
  if (options.length === 1) return { state, continue: C.then(options[0]!) }
  const n = Math.min(shipsRequisitioned(state), imperialReserve(state).length)
  return { state, continue: C.ask(faction, options, `Requisition Ships: place ${n} Imperial ship${n === 1 ? '' : 's'}`) }
}

export function performRequisition(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const ships = imperialReserve(state).slice(0, shipsRequisitioned(state))
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(system))
  const placed: GameState = {
    ...said(state, `${faction} placed ${ships.length} Imperial ship${ships.length === 1 ? '' : 's'} in ${system}`),
    figures,
  }
  return { state: markStep(placed, [system]), continue: C.then(action['then'] as Action) }
}

const Arm = (faction: FactionId, to: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/arm',
  faction,
  to,
  then,
})

/** Every way to choose `n` of `items`, in order. */
function choose<T>(items: readonly T[], n: number): T[][] {
  if (n === 0) return [[]]
  if (items.length < n) return []
  const [head, ...rest] = items
  return [...choose(rest, n - 1).map((c) => [head as T, ...c]), ...choose(rest, n)]
}

const inTrust = (state: GameState, type: Resource): string[] =>
  trustTokens(state).filter((id) => parseResourceToken(id).resource === type)

/**
 * "Give 1 Weapon to each Regent from the supply. If the supply is empty, give it from the
 * Imperial Trust." "If there aren't enough Weapons to give out, you choose which Regents get
 * them" (p21).
 */
function distributeArms(state: GameState, faction: FactionId, onward: Action): RuleResult {
  const regents = state.factions.filter((f) => isRegent(state, f))
  // Govern with Authority gives "any 1 resource" as well, once the Weapons are given.
  const then = governsWithAuthority(state) ? Provide(faction, regents, onward) : onward
  const weapons = supplyOf(state.resources, 'Weapon').length + inTrust(state, 'Weapon').length
  if (weapons === 0) {
    return { state: said(state, 'There are no Weapons to distribute'), continue: C.then(then) }
  }
  if (weapons >= regents.length) return { state, continue: C.then(Arm(faction, regents, then)) }
  const options: Action[] = choose(regents, weapons).map((to) => ({
    ...Arm(faction, to, then),
    label: `Give ${to.length === 1 ? 'the Weapon' : 'Weapons'} to ${to.join(' and ')}`,
  }))
  return { state, continue: C.ask(faction, options, 'Distribute Arms: there are not enough Weapons for every regent') }
}

/** Give the next regent in line its Weapon, and let it make room if it has none. */
export function performArm(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const [to, ...rest] = action['to'] as readonly FactionId[]
  const then = action['then'] as Action
  if (to === undefined) return { state, continue: C.then(then) }

  return given(state, to, 'Weapon', Arm(faction, rest, then))
}

/**
 * 1 resource to `to`, from the supply of its type or else the Trust, and room made for it if need
 * be.
 */
function given(state: GameState, to: FactionId, type: Resource, then: Action): RuleResult {
  let resources = state.resources
  let from = 'the supply'
  if (supplyOf(resources, type).length === 0) {
    const token = inTrust(state, type)[0]
    if (token === undefined) throw new Error(`no ${type} left to give`)
    // Out of the Trust and through the supply, so the gain is the base rules' own.
    resources = move(resources, token, ResourceSlot.supply(type))
    from = 'the Imperial Trust'
  }
  const gained = gain(resources, slotsOf(state, to), type, ResourceSlot.overflow(to))
  // "a Weapon", but "Fuel": only a Weapon and a Relic are counted.
  const what = type === 'Weapon' || type === 'Relic' ? `a ${type}` : type
  const next: GameState = { ...said(state, `${to} was given ${what} from ${from}`), resources: gained.tracker }
  return { state: next, continue: overflowThen(next, to, then) }
}

/** The rest of Govern with Authority's War: any 1 resource to each of `to`. */
const Provide = (faction: FactionId, to: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/provide',
  faction,
  to,
  then,
})

/**
 * What the next Regent in line is given, asked of whoever takes the Action: any type with a token
 * in its supply or in the Trust. With fewer tokens left than Regents, one may be passed over for
 * another.
 */
export function performProvide(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const line = action['to'] as readonly FactionId[]
  const then = action['then'] as Action
  const [to, ...rest] = line
  if (to === undefined) return { state, continue: C.then(then) }
  const left = (type: Resource): number => supplyOf(state.resources, type).length + inTrust(state, type).length
  const types = RESOURCES.filter((type) => left(type) > 0)
  if (types.length === 0) return { state: said(state, 'There are no more resources to distribute'), continue: C.then(then) }
  const next = Provide(faction, rest, then)
  const options: Action[] = types.map((resource) => ({
    type: 'campaign/provided',
    faction,
    to,
    resource,
    then: next,
    label: `Give ${to === faction ? 'yourself' : to} ${resource}${supplyOf(state.resources, resource).length === 0 ? ' from the Imperial Trust' : ''}`,
  }))
  if (types.reduce((n, type) => n + left(type), 0) < line.length) {
    options.push({ type: 'campaign/provided', faction, to, then: next, label: `Give ${to === faction ? 'yourself' : to} nothing` })
  }
  if (options.length === 1) return { state, continue: C.then(options[0]!) }
  const whom = to === faction ? 'yourself' : to
  return { state, continue: C.ask(faction, options, `Distribute Arms: give ${whom} any 1 resource`) }
}

export function performProvided(state: GameState, action: Action): RuleResult {
  const to = action['to'] as FactionId
  const resource = action['resource'] as Resource | undefined
  const then = action['then'] as Action
  if (resource === undefined) return { state: said(state, `${to} was given no other resource`), continue: C.then(then) }
  return given(state, to, resource, then)
}

export function performImperialAction(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const opened = openEdictStep(state, 'action', faction)
  const report = EdictReport(state.log.length, action['then'] as Action)
  switch (campaignState(state).policy) {
    case 'peace':
      return { state: celebrateRegency(opened), continue: C.then(report) }
    case 'escalation':
      return requisitionShips(opened, faction, report)
    case 'war':
      return distributeArms(opened, faction, report)
  }
}
