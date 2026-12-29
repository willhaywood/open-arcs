/**
 * The Pirate (Fate 12, Act II): a fate drawn for Act II, who gives up their buildings for a
 * Flagship and fills a hoard with what they steal.
 *
 *   - **Setup** (objective card, setup side): gain a Flagship with a fresh starport on its Tractor
 *     Beam and one on its Defense Array; gain the Pirate Hoard and the Pirate Fleet; then a ship
 *     goes to the gate of each cluster where the Pirate has no Loyal ship.
 *   - **Objective**: the marker starts at 24 with two players, 21 with three and 18 with four. At
 *     the end of each chapter, 1 for each resource on the Hoard, and 2 for each type of which the
 *     Hoard holds more than each rival.
 *   - **Pirate Hoard** (lore): stolen resources may go on it. Each costs 2 keys to raid, Outrage
 *     does not discard them, and they are spent and counted for ambitions as the holder's own.
 *   - **Pirate Fleet** (Guild, Weapon, protected): attacking, the Pirate may collect raid dice where
 *     the defender has no building and no Flagship. Such a raid takes resources alone, at most one
 *     for each damaged defending ship.
 *
 * Where the cards leave a choice, this file reads them as follows (docs/26 section 3):
 *
 *   - **A stolen resource may go to the Hoard or the slots.** The Pirate is asked only when a slot
 *     is open for it; with none, it goes to the Hoard. Nothing else moves onto or off the Hoard in
 *     Act II but by being spent, raided or stolen.
 *   - **What counts as stealing**: a raid (a Free States raid included, which the card's reminder
 *     names), Silver-Tongues, and a Cartel (from rules version 63). The two steals counted by
 *     empty slots, Mining and Shipping Interest's and the Imperial Council's from the Imperial
 *     Trust, fill slots, as their count is the slots.
 *   - **A spend takes from the slots first**, and the Hoard's resources after (`alsoSpendable`).
 *   - **The replenish counts the Flagship as a Loyal ship**, places fresh ships, and with too few
 *     in the supply lets the Pirate choose the gates, one at a time.
 *   - **A rival's count of a type** is what they hold in their slots, the resources on cards they
 *     hold and a Cartel's supply included, and not their Guild cards; the Pirate's is the Hoard's
 *     alone. "More" is strictly more. At two players the resources on the ambition boxes count as
 *     a rival, as the card says.
 *   - **The Pirate Fleet opens only what the base rules shut**: raid dice against a player with no
 *     building and no Flagship in the system, who has buildings or a Flagship somewhere. Its
 *     damaged ships are counted after this battle's hits. With Raider Exosuits held too, the
 *     Fleet's terms apply to every raid die collected under them.
 *
 * What its Resolution card (`f12-04`) carries into Act III is here too, with the Hoard:
 *
 *   - **With the objective completed**, the Pirate gains Pirate Smugglers, and Call to Action and
 *     Silver-Tongues are scrapped. The Pirate may spend the Hoard's Fuel, Material and Relics for
 *     their Prelude actions, Material without ship build limits, then place any of its resources on
 *     the player board. The rest go back to the supply (`emptyHoard`).
 *   - **With it failed**, those three and Pirate Fleet join the Court deck, and the Hoard's
 *     resources go back.
 *   - **Pirate Smugglers** (Guild, Weapon, `f12-05`): its holder may tax Rival cities where they
 *     have any Loyal ship, whoever controls the system. That tax takes no Captive (`laws.ts`).
 *
 * And where that leaves a choice:
 *
 *   - **The Hoard card stays**, empty, on either side: nothing scraps it.
 *   - **The spending is the Pirate's own turn** for the rules that ask, so a Regent has the
 *     Imperial ships with them. It is one action a resource, in any order, and Outrage stops its
 *     type as it does in a Prelude. A Loyal guild lifts that for its own type, and does not have
 *     the others spent as it, since each is spent for its own Prelude action.
 *   - **Without ship build limits** a starport, or a Flagship, builds a ship for each Material.
 *   - **Pirate Smugglers taxes a Rival's city**, another player's, by the control rule alone: the
 *     Imperial Truce and Closed Economy still bar it. The Flagship is a Loyal ship.
 *   - **Silver-Tongues and Call to Action** print the base game's cards, and the second has a
 *     Crisis besides (`court.ts`).
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it. What the Pirate
 * does in Act III is in `haven.ts` and `rumors.ts`.
 */

import {
  BACK,
  CardLocation,
  Continue as C,
  CourtPile,
  Location,
  PIRATE_FLEET,
  PIRATE_HOARD,
  PIRATE_SMUGGLERS,
  RESOURCES,
  ResourceSlot,
  canSpendForPrelude,
  canTake,
  cancelable,
  cartelSupply,
  contentsOf,
  countResource,
  hasGuild,
  hasLore,
  isResourceToken,
  loyalSuits,
  move,
  openSlots,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  place,
  preludeGrants,
  register,
  resourcesHad,
  slotsOf,
  spendToken,
  system as systemInfo,
  tokenName,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, StandardAction, SystemId } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { flagshipSystem, gainFlagship, isShiplike, withoutShipLimits } from './flagship.js'
import type { StartingPieces } from './flagship.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players: the clock on the objective card. */
export const PIRATE_OBJECTIVE: Readonly<Record<number, number>> = { 2: 24, 3: 21, 4: 18 }

/** The setup card's pieces: a fresh starport on the Tractor Beam and one on the Defense Array. */
export const PIRATE_START: StartingPieces = { tractor: 'Starport', defense: 'Starport' }

/** The Hoard's raid cost, in keys, for each resource on it. */
export const HOARD_RAID_KEYS = 2

/** For each resource on the Hoard at the end of a chapter. */
export const FOR_A_HOARDED_RESOURCE = 1

/** For each type of which the Hoard holds more than each rival, at the end of a chapter. */
export const FOR_A_RICHER_TYPE = 2

/** The resources on the Pirate Hoard: a pile in the resource tracker. */
export const HOARD = 'hoard'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const list = (items: readonly string[]): string =>
  items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)!}`

// --- The Pirate Hoard ----------------------------------------------------------------------------

/** The resources on the Pirate Hoard, which its holder has. Empty for anyone else. */
export function hoardTokens(state: Pick<GameState, 'resources' | 'lores'>, faction: FactionId): readonly string[] {
  if (!hasLore(state, faction, PIRATE_HOARD) || !state.resources.contents.has(HOARD)) return []
  return contentsOf(state.resources, HOARD)
}

/** The Hoard's resources of one type, for its holder. */
export function hoardOf(state: Pick<GameState, 'resources' | 'lores'>, faction: FactionId, resource: Resource): number {
  return hoardTokens(state, faction).filter((id) => parseResourceToken(id).resource === resource).length
}

/** For the `alsoHolds` hook: the Hoard's resources count toward their holder's ambitions. */
export function hoardHolding(state: GameState, faction: FactionId, resource: Resource): number | undefined {
  return hasLore(state, faction, PIRATE_HOARD) ? hoardOf(state, faction, resource) : undefined
}

/** For the `alsoSpendable` hook: the Hoard's resources are their holder's to spend. */
export function hoardSpendable(state: GameState, faction: FactionId): readonly string[] | undefined {
  const held = hoardTokens(state, faction)
  return held.length === 0 ? undefined : held
}

/**
 * For the `alsoRaidable` hook: the Hoard's resources, 2 keys each. One of each type is offered,
 * since alike resources are one choice, and the next is offered once it is taken.
 */
export function hoardRaidable(state: GameState, faction: FactionId): readonly { token: string; keys: number }[] {
  const seen = new Set<Resource>()
  const out: { token: string; keys: number }[] = []
  for (const token of hoardTokens(state, faction)) {
    const r = parseResourceToken(token).resource
    if (seen.has(r)) continue
    seen.add(r)
    out.push({ token, keys: HOARD_RAID_KEYS })
  }
  return out
}

const Stash = (faction: FactionId, token: string, into: 'hoard' | 'slot', then: Action): Action => ({
  type: 'campaign/pirate-stash',
  faction,
  token,
  into,
  then,
  label: into === 'hoard' ? `Put the ${tokenName(token)} on your Pirate Hoard` : `Keep the ${tokenName(token)} in your slots`,
})

/**
 * For the `stealInto` hook: a resource the Hoard's holder steals. With an open slot it goes there,
 * and they are asked whether to move it onto the Hoard; with none, it goes onto the Hoard.
 */
export function stealIntoHoard(state: GameState, thief: FactionId, token: string, then: Action): RuleResult | undefined {
  if (!hasLore(state, thief, PIRATE_HOARD) || !isResourceToken(token)) return undefined
  const resources = state.resources.contents.has(HOARD) ? state.resources : register(state.resources, HOARD)
  const open = openSlots(resources, slotsOf(state, thief))[0]
  if (open === undefined) {
    return {
      state: said(
        { ...state, resources: move(resources, token, HOARD) },
        `${thief} put the stolen ${tokenName(token)} on their Pirate Hoard`,
      ),
      continue: C.then(then),
    }
  }
  return {
    state: { ...state, resources: move(resources, token, open) },
    continue: C.ask(
      thief,
      [Stash(thief, token, 'hoard', then), Stash(thief, token, 'slot', then)],
      `Pirate Hoard: put the stolen ${tokenName(token)} on your Hoard, or keep it in your slots?`,
    ),
  }
}

function performStash(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const token = action['token'] as string
  const then = action['then'] as Action
  if (action['into'] !== 'hoard') return { state, continue: C.then(then) }
  const at = state.resources.at.get(token)
  if (at === undefined || !slotsOf(state, faction).includes(at)) {
    throw new Error(`${token} is not in one of ${faction}'s slots`)
  }
  return {
    state: said(
      { ...state, resources: move(state.resources, token, HOARD) },
      `${faction} put the stolen ${tokenName(token)} on their Pirate Hoard`,
    ),
    continue: C.then(then),
  }
}

// --- The Pirate Fleet ----------------------------------------------------------------------------

const isBuilding = (id: FigureId): boolean => {
  const piece = parseFigureId(id).piece
  return piece === 'City' || piece === 'Starport'
}

const piecesOf = (state: GameState, color: FactionId, s: SystemId): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === color)

/**
 * For the `raidDice` hook: where the Pirate Fleet's holder attacks `enemy`, a player, in `s`, and
 * the base rules and the Flagship's (`base`) would collect no raid dice, they may collect them on
 * the Fleet's terms. Where a Flagship of the defender's is in the system, its answer stands.
 */
export function fleetRaidDice(
  state: GameState,
  attacker: FactionId,
  enemy: FactionId,
  s: SystemId,
  base: 'open' | 'buildings' | 'none' | undefined,
): 'open' | 'buildings' | 'none' | 'limited' | undefined {
  if (!hasGuild(state, attacker, PIRATE_FLEET) || base === 'open' || base === 'none') return base
  if (piecesOf(state, enemy, s).some(isBuilding)) return base
  // A defender with no building on the map and no Flagship is open to raid dice anyway (base
  // rulebook p16): the Fleet is not needed, and its terms do not apply.
  const homeless = base === undefined && state.board.systems.every((t) => !piecesOf(state, enemy, t).some(isBuilding))
  return homeless ? base : 'limited'
}

/** For the `raidCap` hook: one resource for each damaged defending ship in the system. */
export function fleetRaidCap(state: GameState, enemy: FactionId, s: SystemId): number {
  return piecesOf(state, enemy, s).filter((id) => parseFigureId(id).piece === 'Ship' && state.damaged.includes(id)).length
}

// --- Setup ---------------------------------------------------------------------------------------

const Replenish = (faction: FactionId, then: Action): Action => ({ type: 'campaign/pirate-replenish', faction, then })

const ToGate = (faction: FactionId, system: SystemId, then: Action): Action => ({
  type: 'campaign/pirate-gate',
  faction,
  system,
  then,
  label: `Place a ship at ${system}`,
})

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })

/** The gate of each cluster in play where `faction` has no Loyal ship, the Flagship counted. */
export function gatesWithoutShips(state: GameState, faction: FactionId): SystemId[] {
  const flagship = flagshipSystem(state, faction)
  const manned = new Set(
    state.board.systems
      .filter((s) => s === flagship || piecesOf(state, faction, s).some((id) => parseFigureId(id).piece === 'Ship'))
      .map((s) => systemInfo(s).cluster),
  )
  return state.board.systems.filter((s) => systemInfo(s).isGate && !manned.has(systemInfo(s).cluster))
}

/**
 * The replenish: a fresh ship at each gate without a Loyal ship in its cluster. With too
 * few ships in the supply for every one of them, the Pirate chooses, a gate at a time.
 */
function replenish(state: GameState, faction: FactionId, then: Action): RuleResult {
  const gates = gatesWithoutShips(state, faction)
  const supply = shipsInSupply(state, faction)
  if (gates.length === 0 || supply.length === 0) {
    const why =
      gates.length === 0
        ? `${faction} has a Loyal ship in every cluster and places none`
        : `${faction} has no ship left in their supply for the ${count(gates.length, 'gate')} without one`
    return { state: said(state, why), continue: C.then(then) }
  }
  if (supply.length < gates.length) {
    return {
      state,
      continue: C.ask(
        faction,
        gates.map((s) => ToGate(faction, s, then)),
        `Pirate: replenish your fleet, a ship at a gate (${count(supply.length, 'ship')} for ${count(gates.length, 'gate')})`,
      ),
    }
  }
  let figures = state.figures
  gates.forEach((s, i) => {
    figures = move(figures, supply[i]!, Location.system(s))
  })
  return {
    state: said({ ...state, figures }, `${faction} placed a fresh ship at ${list(gates)}`),
    continue: C.then(then),
  }
}

function performToGate(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (!gatesWithoutShips(state, faction).includes(system)) {
    throw new Error(`${system} is not the gate of a cluster without a ship of ${faction}'s`)
  }
  const ship = shipsInSupply(state, faction)[0]
  if (ship === undefined) throw new Error(`${faction} has no ship in their supply`)
  const next = said(
    { ...state, figures: move(state.figures, ship, Location.system(system)) },
    `${faction} placed a fresh ship at ${system}`,
  )
  return replenish(next, faction, action['then'] as Action)
}

/** The setup side of the objective card. It stops to ask for the Flagship's system, and for gates on a short supply. */
function setUpPirate(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = PIRATE_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Pirate has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Pirate: Grow Your Hoard of Resources`,
      `${faction} gained the Pirate Hoard and the Pirate Fleet`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), PIRATE_HOARD] },
    courtCards: place(state.courtCards, [PIRATE_FLEET], CourtPile.secured(faction)),
    resources: state.resources.contents.has(HOARD) ? state.resources : register(state.resources, HOARD),
  }
  const marked = withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
  return gainFlagship(marked, faction, PIRATE_START, Replenish(faction, then))
}

// --- The objective -------------------------------------------------------------------------------

/**
 * A rival's count of a type: their slots, the resources on cards they hold (`alsoHolds`) and a
 * Cartel's supply. Not their Guild cards.
 */
function rivalCount(state: GameState, rival: FactionId, r: Resource): number {
  return (
    countResource(state.resources, slotsOf(state, rival), r) +
    (state.hooks.alsoHolds?.(state, rival, r) ?? 0) +
    cartelSupply(state, rival, r)
  )
}

/** The types of which the Hoard holds more than each rival, and the ambition boxes at two players. */
export function richerTypes(state: GameState, faction: FactionId): Resource[] {
  const rivals = state.factions.filter((f) => f !== faction)
  const boxes = state.factions.length === 2 ? contentsOf(state.resources, ResourceSlot.ambitionBoxes()) : []
  return RESOURCES.filter((r) => {
    const mine = hoardOf(state, faction, r)
    if (mine === 0) return false
    const boxed = boxes.filter((id) => parseResourceToken(id).resource === r).length
    return boxed < mine && rivals.every((rival) => rivalCount(state, rival, r) < mine)
  })
}

/** What the Hoard is worth at the end of a chapter. */
export function hoardScore(state: GameState, faction: FactionId): { by: number; why: string } | undefined {
  const held = hoardTokens(state, faction).length
  const richer = richerTypes(state, faction)
  const by = held * FOR_A_HOARDED_RESOURCE + richer.length * FOR_A_RICHER_TYPE
  if (by === 0) return undefined
  const parts = [
    ...(held === 0 ? [] : [`${count(held, 'resource')} on their Pirate Hoard`]),
    ...(richer.length === 0 ? [] : [`more ${list(richer)} on it than every rival`]),
  ]
  return { by, why: parts.join(', and ') }
}

// --- The Resolution card: emptying the Hoard -----------------------------------------------------

const EMPTYING = 'campaign/hoard-empty'

/** What the Hoard's question goes on to: `was` is whose turn it was, which it is again after. */
interface Emptying {
  readonly faction: FactionId
  readonly was?: FactionId
  readonly then: Action
}

const Emptying = ({ faction, was, then }: Emptying): Action => ({
  type: EMPTYING,
  faction,
  ...(was === undefined ? {} : { was }),
  then,
})

/** The types the Resolution card has spent for their Prelude actions. */
const SPENT_FOR_ACTIONS = ['Material', 'Fuel', 'Relic'] as const

/** The Prelude actions the Hoard's resources buy now, each with something to do. */
function hoardActions(state: GameState, menu: Action): readonly { resource: Resource; action: StandardAction }[] {
  const faction = menu['faction'] as FactionId
  return SPENT_FOR_ACTIONS.filter(
    (r) => hoardOf(state, faction, r) > 0 && (canSpendForPrelude(state, faction, r) || loyalSuits(state, faction).includes(r)),
  ).flatMap((resource) =>
    // What each buys does not turn on the lead card, as only Psionic's does.
    preludeGrants(resource, 'Construction')
      .filter((action) => canTake(state, faction, action, menu))
      .map((action) => ({ resource, action })),
  )
}

/** The Hoard's question, asked until it is empty: an action, or what becomes of what is left. */
function emptyHoard(asked: GameState, action: Action): RuleResult {
  const at = action as unknown as Emptying
  const { faction } = at
  // Back here the last purchase is over, and a ship it built counts toward no limit.
  const state = withoutShipLimits({ ...asked, beforePurchase: undefined })
  const left = hoardTokens(state, faction)
  if (left.length === 0) return leaveHoard(state, at)
  const all = `${count(left.length, 'resource')}`
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...hoardActions(state, Emptying(at)).map(({ resource, action: act }) => ({
          type: 'campaign/hoard-spend',
          faction,
          resource,
          action: act,
          menu: Emptying(at),
          label: `Spend ${resource}: ${act}`,
        })),
        { type: 'campaign/hoard-place', faction, menu: Emptying(at), label: `Place what is left on your board (${all})` },
        { type: 'campaign/hoard-return', faction, menu: Emptying(at), label: `Return what is left to the supply (${all})` },
      ],
      `Pirate Hoard: spend its Fuel, Material and Relics for their Prelude actions, then place or return what is left`,
    ),
  }
}

/** The Hoard is empty: whose turn it was is so again, with nothing used in it. */
function leaveHoard(state: GameState, { was, then }: Emptying): RuleResult {
  const next: GameState = { ...state, current: was, workedThisTurn: [], usedThisTurn: [], loreUsedThisTurn: [] }
  return { state: next, continue: C.then(then) }
}

/** A resource spent, and the action it buys. Its Cancel gives the resource back (`hoardBack`). */
function performHoardSpend(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource
  const act = action['action'] as StandardAction
  const menu = action['menu'] as Action
  const token = hoardTokens(state, faction).find((id) => parseResourceToken(id).resource === resource)
  if (token === undefined || !hoardActions(state, menu).some((a) => a.resource === resource && a.action === act)) {
    throw new Error(`${faction} cannot spend ${resource} from the Pirate Hoard for ${act}`)
  }
  const paid = said(
    { ...state, resources: spendToken(state.resources, token), beforePurchase: state },
    `${faction} spent ${resource} from the Pirate Hoard for ${act}`,
  )
  return { state: paid, continue: C.then({ type: 'action/take', faction, action: act, then: cancelable(menu) }) }
}

/** For `action/back`: the Cancel of an action the Hoard bought, or undefined for any other. */
export function hoardBack(state: GameState, action: Action): RuleResult | undefined {
  const then = action['then'] as Action | undefined
  if (action.type !== BACK || then?.type !== EMPTYING) return undefined
  if (state.beforePurchase === undefined) throw new Error('nothing was bought from the Pirate Hoard to give back')
  return { state: { ...state.beforePurchase, journal: state.journal }, continue: C.then(Emptying(then as unknown as Emptying)) }
}

/**
 * The rest of the Hoard onto the player board, each arranged or discarded as any resource gained.
 */
function performHoardPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const tokens = hoardTokens(state, faction)
  let { resources } = state
  for (const token of tokens) {
    resources = move(resources, token, openSlots(resources, slotsOf(state, faction))[0] ?? ResourceSlot.overflow(faction))
  }
  const next = said({ ...state, resources }, `${faction} took ${list(tokens.map(tokenName))} from the Pirate Hoard`)
  return { state: next, continue: overflowThen(next, faction, action['menu'] as Action) }
}

/** Every resource on the Hoard back to the supply. */
function hoardToSupply(state: GameState, faction: FactionId): GameState {
  const tokens = hoardTokens(state, faction)
  if (tokens.length === 0) return said(state, 'The Pirate Hoard is empty')
  let { resources } = state
  for (const token of tokens) resources = move(resources, token, ResourceSlot.supply(parseResourceToken(token).resource))
  return said({ ...state, resources }, `The Pirate Hoard's ${list(tokens.map(tokenName))} went back to the supply`)
}

// --- Call to Action: its Crisis ------------------------------------------------------------------

const CALL = 'Call to Action'

/**
 * "The player with the most resources takes the When Secured action": the bottom card of the action
 * discard goes to their hand, and then this card is discarded. What a player has is what counts
 * toward their ambitions, as Extortion reads it. With players level on the most, nobody is the
 * player with the most, so nothing is drawn and the card stays. `drawn` says whether it goes.
 */
export function actionCrisis(state: GameState): { readonly state: GameState; readonly drawn: boolean } {
  const had = state.initiativeOrder.map((faction) => ({
    faction,
    n: RESOURCES.reduce((sum, r) => sum + resourcesHad(state, faction, r), 0),
  }))
  const most = Math.max(...had.map(({ n }) => n))
  const who = had.filter(({ n }) => n === most).map(({ faction }) => faction)
  const [faction] = who
  if (faction === undefined || who.length > 1) {
    return { state: said(state, `${CALL}: ${list(who)} are level on the most resources, ${most}, so nobody draws`), drawn: false }
  }
  const has = `${CALL}: ${faction} has the most resources, ${most},`
  const bottom = contentsOf(state.cards, CardLocation.discard())[0]
  if (bottom === undefined) return { state: said(state, `${has} but the action discard pile is empty`), drawn: true }
  return {
    state: {
      ...said(state, `${has} and drew the bottom card of the action discard pile`),
      cards: move(state.cards, bottom, CardLocation.hand(faction)),
    },
    drawn: true,
  }
}

// --- Pirate Smugglers ----------------------------------------------------------------------------

/**
 * Whether Pirate Smugglers lets `faction` tax a Rival's city in `s`: its holder, with a Loyal ship
 * there, damaged or not, or the Flagship.
 */
export const smuggles = (state: GameState, faction: FactionId, s: SystemId): boolean =>
  hasGuild(state, faction, PIRATE_SMUGGLERS) && piecesOf(state, faction, s).some(isShiplike)

/**
 * The Pirate in Act II: its setup, its count at each chapter's end, and its Resolution card
 * (`f12-04`).
 */
export const PIRATE_ACT_TWO: FateAct = {
  setUp: setUpPirate,
  onChapterEnd: hoardScore,
  resolve: (_state, faction, completed) =>
    completed
      ? [
          { kind: 'gain', card: 'f12-05', named: 'Pirate Smugglers' },
          { kind: 'scrap', cards: ['f12-06', 'f12-07'], named: 'Call to Action and Silver-Tongues' },
          {
            kind: 'custom',
            text:
              'spend Fuel, Material and Relics on the Pirate Hoard for their Prelude actions, Material ' +
              'ignoring ship build limits, move any of its resources to the player board, and return ' +
              'the rest to the supply',
            cards: [PIRATE_HOARD],
            // Asked once the card is applied (`afterResolve`).
            apply: (table) => table,
          },
        ]
      : [
          {
            kind: 'to-court-deck',
            cards: [PIRATE_FLEET, 'f12-05', 'f12-06', 'f12-07'],
            named: 'Pirate Fleet, Pirate Smugglers, Call to Action and Silver-Tongues',
          },
          {
            kind: 'custom',
            text: 'return every resource on the Pirate Hoard to the supply',
            cards: [PIRATE_HOARD],
            apply: (table) => hoardToSupply(table, faction),
          },
        ],
  afterResolve: (state, faction, completed, then) => {
    if (!completed || hoardTokens(state, faction).length === 0) return { state, continue: C.then(then) }
    const was = state.current === undefined ? {} : { was: state.current }
    return { state: { ...state, current: faction }, continue: C.then(Emptying({ faction, ...was, then })) }
  },
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/pirate-replenish':
      return replenish(state, action['faction'] as FactionId, action['then'] as Action)
    case 'campaign/pirate-gate':
      return performToGate(state, action)
    case 'campaign/pirate-stash':
      return performStash(state, action)
    case EMPTYING:
      return emptyHoard(state, action)
    case 'campaign/hoard-spend':
      return performHoardSpend(state, action)
    case 'campaign/hoard-place':
      return performHoardPlace(state, action)
    case 'campaign/hoard-return':
      return { state: hoardToSupply(state, action['faction'] as FactionId), continue: C.then(action['menu'] as Action) }
    default:
      return undefined
  }
}
