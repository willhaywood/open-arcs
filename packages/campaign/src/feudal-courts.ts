/**
 * The Warden kept for Act III (Fate 16): the Court tokens of Feudal Courts, and the edict Lords
 * Gain Power (docs/30 section 7.8). The cards their Act II Resolution card carries there are
 * `warden-cards.ts`, and Seats, Lords, Fiefs and Vassals are Act II's (`warden.ts`).
 *
 *   - **Setup** (objective card, `f16-17`): the 6 Court tokens go beside the Court, and the law
 *     Feudal Courts and the edict Lords Gain Power into the rules booklet.
 *   - **Grand ambitions** (`grand-ambitions.ts`): Lord of more Fiefs than each Rival, and control
 *     of more Seats than the chapter's number.
 *   - **Feudal Courts** (law, `f16-18`): whoever influences an empty Court card may place on it the
 *     Court token of a Fief they are Lord or Vassal in. Only that Fief's Lord and Vassals may then
 *     influence or secure the card. A Lord who secures it returns the token and the agents of all
 *     their Vassals; where a Vassal does, the token stays. A Ransack takes it only for a city
 *     destroyed in the Fief.
 *   - **Lords Gain Power** (edict 80, `f16-19`): Fief by Fief, from the 1st cluster on, its Lord
 *     gains 3 Power, and then may influence or secure the card with that Fief's token.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **An empty card** has no agents on it. A card has one token at most, and the Imperial Council
 *     none.
 *   - **A token is the slot's**, so it stays when a Crisis takes the card on it away.
 *   - **Lord or Vassal is read as the card is influenced or secured.** Agents already on it stay,
 *     whoever's they are, and count for who has the most.
 *   - **Moving an agent is not influencing.** Council Intrigue, an Armistice and a Summit's
 *     Delegate Authority ask nothing of a token, and place none.
 *   - **A Lord's Ransack** is a Lord taking the card, so it returns the token and their Vassals'
 *     agents too. Any other player's leaves the token there.
 *   - **A Vassal's agents go home, no Captives.** One who is no longer a Vassal, as the card is
 *     taken, loses theirs as on any card.
 *   - **A Seat returned takes its Court token with it** (the errata, `settleSeats`).
 *   - **In the edict** a Lord of two Fiefs gains for each. The influence is one agent from their
 *     supply, the secure needs the most agents as any does, and they may do one or neither. Each
 *     Fief's Lord is read as the edict comes to it.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  StandardActionsModule,
  canSecure,
  contentsOf,
  courtCard,
  influenceSlots,
  move,
  parseFigureId,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'
import { LORD_TITLES, fiefsOf, isVassal, lordOf, seatsControlled, vassalsIn } from './warden.js'

/** The law and the edict, by their cards. */
export const FEUDAL_COURTS = 'f16-18'
export const LORDS_GAIN_POWER = 'f16-19'

/** What the edict is worth to a Lord, for each Fief. */
export const FOR_A_FIEF = 3

/** The Imperial Council's slot, which takes no token. `court.ts` names it too, and imports this file. */
const COUNCIL = 0

const CLUSTERS: readonly number[] = [1, 2, 3, 4, 5, 6]

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const agentsOn = (state: GameState, slot: number): readonly FigureId[] => contentsOf(state.figures, Location.court(slot))

const nameIn = (state: GameState, slot: number): string => {
  const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
  return card === undefined ? 'the card there' : courtCard(card).name
}

// --- The Court tokens ----------------------------------------------------------------------------

/** The cluster whose Court token is in a Court slot, if one is. */
export const courtTokenAt = (state: Pick<GameState, 'ext'>, slot: number): number | undefined =>
  campaignState(state).courts?.[slot]

/** The Court slot with a cluster's Court token, or undefined while that is in supply. */
export function slotOfToken(state: Pick<GameState, 'ext'>, cluster: number): number | undefined {
  const at = Object.entries(campaignState(state).courts ?? {}).find(([, of]) => of === cluster)
  return at === undefined ? undefined : Number(at[0])
}

/** Whether `faction` is Lord or Vassal in a cluster, whose Court is theirs to use. */
const ofFief = (state: GameState, faction: FactionId, cluster: number): boolean =>
  lordOf(state, cluster) === faction || isVassal(state, faction, cluster)

/**
 * For the `mayUseCourtCard` hook: a card with a Court token is for that Fief's Lord and Vassals.
 * Undefined for any other card.
 */
export function courtOpenTo(state: GameState, faction: FactionId, slot: number): boolean | undefined {
  const cluster = courtTokenAt(state, slot)
  return cluster === undefined || !lawInForce(state, FEUDAL_COURTS) ? undefined : ofFief(state, faction, cluster)
}

/**
 * For the `mayRansack` hook: a card with a Court token may be taken only for a city destroyed in
 * that Fief, by anybody. Undefined for any other card.
 */
export function courtRansackOpen(state: GameState, slot: number, s: SystemId): boolean | undefined {
  const cluster = courtTokenAt(state, slot)
  return cluster === undefined || !lawInForce(state, FEUDAL_COURTS) ? undefined : systemInfo(s).cluster === cluster
}

/** The clusters whose Court token `faction` may place: in supply, and of a Fief they are Lord or Vassal in. */
export function placeableTokens(state: GameState, faction: FactionId): readonly number[] {
  if (!lawInForce(state, FEUDAL_COURTS)) return []
  return CLUSTERS.filter((cluster) => slotOfToken(state, cluster) === undefined && ofFief(state, faction, cluster))
}

/**
 * An influence of an empty card by a player with a token to place: the base rules' own, and then
 * the question of the token. Undefined for any other influence, which goes on as it did.
 */
export function influenceEmpty(state: GameState, action: Action): RuleResult | undefined {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  if (slot === COUNCIL || courtTokenAt(state, slot) !== undefined || agentsOn(state, slot).length > 0) return undefined
  if (placeableTokens(state, faction).length === 0) return undefined
  const ask: Action = { type: 'campaign/court-token-ask', faction, slot, then: action['then'] }
  return StandardActionsModule.perform(state, { ...action, then: ask })
}

function performTokenAsk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const then = action['then'] as Action
  const options: Action[] = placeableTokens(state, faction).map((cluster) => ({
    type: 'campaign/court-token',
    faction,
    slot,
    cluster,
    then,
    label: `Place the Court token of Cluster ${cluster}`,
  }))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'campaign/court-token-none', faction, slot, then, label: 'Place no Court token' }],
      `Feudal Courts: ${nameIn(state, slot)} was empty. A Fief's Court token keeps it for that Fief's Lord and Vassals`,
    ),
  }
}

function performToken(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const cluster = action['cluster'] as number
  if (courtTokenAt(state, slot) !== undefined || !placeableTokens(state, faction).includes(cluster)) {
    throw new Error(`${faction} cannot place the Court token of Cluster ${cluster} in court slot ${slot}`)
  }
  return {
    state: withCampaignState(said(state, `${faction} placed the Court token of Cluster ${cluster} on ${nameIn(state, slot)}`), {
      courts: { ...campaignState(state).courts, [slot]: cluster },
    }),
    continue: C.then(action['then'] as Action),
  }
}

/**
 * A secure or a Ransack that takes the card in a slot, before it does (`module.ts`): by the Lord of
 * the Fief whose Court token is there, it returns the token and all their Vassals' agents. By
 * anybody else the token stays for the next card.
 */
export function lordTakes(state: GameState, action: Action): GameState {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const cluster = courtTokenAt(state, slot)
  if (cluster === undefined || lordOf(state, cluster) !== faction) return state
  const vassals = vassalsIn(state, cluster)
  const home = agentsOn(state, slot).filter((id) => vassals.some((f) => f === parseFigureId(id).color))
  let { figures } = state
  for (const id of home) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  const { [slot]: _returned, ...courts } = campaignState(state).courts ?? {}
  const agents = home.length === 0 ? '' : `, and ${count(home.length, 'agent')} of their Vassals went home`
  return withCampaignState(
    said({ ...state, figures }, `Feudal Courts: the Court token of Cluster ${cluster} was returned as its Lord took the card${agents}`),
    { courts },
  )
}

// --- Lords Gain Power ----------------------------------------------------------------------------

const Fiefs = (from: number, then: Action): Action => ({ type: 'campaign/lords-gain-power', from, then })

/**
 * The next Fief, from the cluster `from` on: 3 Power to its Lord, and the card with its Court token
 * to influence or secure. A cluster that is nobody's Fief is passed over.
 */
function performPower(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const from = action['from'] as number | undefined
  const cluster = CLUSTERS.find((c) => c >= (from ?? 0) && lordOf(state, c) !== undefined)
  if (cluster === undefined) {
    const none = from === undefined ? said(state, 'Lords Gain Power: nobody is Lord of a Fief') : state
    return { state: none, continue: C.then(then) }
  }
  const lord = lordOf(state, cluster)!
  const title = LORD_TITLES[cluster]!.name
  const next: GameState = {
    ...said(state, `Lords Gain Power: ${lord} gained ${FOR_A_FIEF} Power as ${title}`),
    power: { ...state.power, [lord]: (state.power[lord] ?? 0) + FOR_A_FIEF },
  }
  const after = Fiefs(cluster + 1, then)
  const slot = slotOfToken(next, cluster)
  const options = slot === undefined ? [] : courtOptions(next, lord, slot, after)
  if (slot === undefined || options.length === 0) return { state: next, continue: C.then(after) }
  return {
    state: next,
    continue: C.ask(
      lord,
      [...options, { type: 'campaign/lord-pass', faction: lord, then: after, label: 'Do neither' }],
      `Lords Gain Power: as ${title} you may influence or secure ${nameIn(next, slot)}, which has your Court token`,
    ),
  }
}

/** What a Lord may do with the card in `slot`: influence it with an agent they have, or secure it. */
function courtOptions(state: GameState, faction: FactionId, slot: number, then: Action): Action[] {
  const agent = contentsOf(state.figures, Location.reserve(faction)).some((id) => parseFigureId(id).piece === 'Agent')
  const name = nameIn(state, slot)
  return [
    ...(agent && influenceSlots(state, faction).includes(slot)
      ? [{ type: 'action/influence', faction, slot, then, label: `Influence ${name}` }]
      : []),
    ...(canSecure(state, faction, slot) ? [{ type: 'action/secure', faction, slot, then, label: `Secure ${name}` }] : []),
  ]
}

// --- The fate in Act III -------------------------------------------------------------------------

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpWarden(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { laws, edicts } = campaignState(state)
  const next = said(
    state,
    `${faction} is the Warden: Return to the Old Ways`,
    'The 6 Court tokens were placed beside the Court',
    'The law Feudal Courts and the edict Lords Gain Power were added to the rules booklet',
  )
  return {
    state: withCampaignState(next, {
      laws: [...(laws ?? []), FEUDAL_COURTS],
      edicts: [...(edicts ?? []), LORDS_GAIN_POWER],
      courts: {},
    }),
    continue: C.then(then),
  }
}

/** The Warden in Act III: its setup and its two grand ambitions. */
export const WARDEN_ACT_THREE: FateAct = {
  setUp: setUpWarden,
  grandAmbitions: [
    {
      asks: 'Lord of more Fiefs than each Rival',
      fulfilled: (table, faction) => {
        const mine = fiefsOf(table, faction).length
        const most = Math.max(0, ...table.factions.filter((f) => f !== faction).map((f) => fiefsOf(table, f).length))
        return { met: mine > most, why: `Lord of ${count(mine, 'Fief')}, and no Rival of more than ${most}` }
      },
    },
    {
      asks: "Control of more Seats than the chapter's number",
      fulfilled: (table, faction) => {
        const seats = seatsControlled(table, faction)
        const met = seats > table.chapter
        const takes = met ? '' : `, which takes ${table.chapter + 1}`
        return { met, why: `${count(seats, 'Seat')} controlled in chapter ${table.chapter}${takes}` }
      },
    },
  ],
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/court-token-ask':
      return performTokenAsk(state, action)
    case 'campaign/court-token':
      return performToken(state, action)
    case 'campaign/court-token-none':
      return { state, continue: C.then(action['then'] as Action) }
    case 'campaign/lords-gain-power':
      return performPower(state, action)
    case 'campaign/lord-pass':
      return {
        state: said(state, `${action['faction'] as FactionId} left the Court as it was (Lords Gain Power)`),
        continue: C.then(action['then'] as Action),
      }
    default:
      return undefined
  }
}
