/**
 * Summits (campaign rulebook p16-17).
 *
 * "Event cards and the Imperial Council let players call the Summit. It has two parts: Call to
 * Order, then Negotiations."
 *
 *   - **The call.** At the end of a round with an Event card, the player with the initiative may
 *     call one before rolling (p13). At the end of a round the Council was secured in, its
 *     securer may, before anything else the Council does (p14). `events.ts` and `court.ts` each
 *     lead here with `campaign/summit-offer`, and the Summit goes on to whatever they were about
 *     to do.
 *   - **Call to Order.** The caller alone, any number of times: return a rival's Favors to force
 *     a Negotiation action out of them, petition the Council back into session, leave the
 *     Empire, or revive an Empire that has no regents.
 *   - **Negotiations.** Five actions, each of which one player takes and one rival is affected
 *     by, and each needs that rival's consent: Cede Control, Delegate Authority, Promise Favor,
 *     Transfer Asset and Invite to Empire.
 *
 * **How Negotiations are asked** (docs/23). The rulebook lets everyone deal at once. Here the
 * floor goes round the table from the caller: the player with it draws up a deal with a rival
 * or passes, the rival takes all of the deal or none of it, and the floor moves on. The Summit
 * ends when every player has passed in a row. A deal is a list of Negotiation actions going
 * either way between its players, taken in order when it is accepted: the rulebook's Multipart
 * Negotiation.
 *
 * **Who is done.** A player with nothing to offer may say so, at the floor or before it reaches them,
 * and then passes for the rest of the Summit. They still answer what is put to them, and one who
 * refuses a deal may come back in to offer their own. So that nobody waits for the floor only to
 * pass, everyone it has not reached is asked at once, whatever else is being asked (`put`). Where one
 * question is taken at a time, the floor finds them in their turn as it always did.
 *
 * "You may agree with any players", so a deal may have more than two. The one drawing it up brings
 * the others in, and its actions are between any two of them. Each rival with a part in it is asked
 * in turn order (`partiesTo`), and it is carried out once all have accepted. One refusal ends it.
 *
 * A deal is checked as it is drawn up: each action must be one its player could take once the
 * actions before it have been. The rulebook takes a Multipart Negotiation's actions
 * "simultaneously", so one exception follows the reference implementation: a supply may be one
 * piece of each kind short partway through, and that piece is placed once a later action returns
 * one (`Reached`). A deal is offered only when nothing is owed, so an offered deal can always be
 * carried out.
 *
 * **The Magnate** (`magnate.ts`) adds three things. Transfer Asset may give a resource off the
 * Merchant League. Each Favor or resource a rival gives the Magnate in the Negotiations advances
 * the objective, unless it is one the Magnate gave them earlier in the Summit, so the Summit keeps
 * count of what has been given and what has come back (`Summit.given`). And at the floor the
 * Magnate may export: discard 3 resources to advance it. Exporting affects no rival and needs
 * nobody's consent, so it is not a deal, and the floor stays with the Magnate after it.
 *
 * **The kept Advocate** (`advocates-demand.ts`) adds a sixth action, Transfer Guild Support, which
 * gives a Guild card and needs the Advocate's consent as well as its two players' (`consentOf`). In
 * the Negotiations a player who is no party to a deal is asked for it once its rivals have
 * accepted, and a refusal ends the deal as a rival's does. In the Call to Order the caller may ask
 * for it, or force it with one of that player's own Favors. Nothing is paid until it is given, and
 * a refusal goes back to the Call to Order.
 *
 * **The kept Magnate** (`monopolies.ts`) adds none. Transfer Asset gives a resource only with the
 * consent of the player who has its Monopoly, asked for or forced as the Advocate's is. A deal may
 * so need the consent of more than one player who is no party to it, and each is asked in turn
 * order.
 *
 * **The kept Caretaker** (`librarians.ts`) adds two more, which need nobody else's consent. Transfer
 * Lore gives a lore card, and what is on it goes with it. It cannot be forced, and a deal gives each
 * lore card once, so one it hands over cannot be passed on in the same deal. Transfer Golem gives a
 * Golem, for as many Favors as it costs to raid where it is forced. Once a deal is done, each card
 * whose text says who may not have it leaves the hands it has come to (`afterLore`).
 *
 * **The kept Pacifist** (`nonviolence.ts`) adds one, Forgive, which takes a Rival's Outrage as a
 * Favor, and needs nobody else's consent. In the Call to Order the caller may Forgive a Rival
 * without theirs, by giving them a Psionic. That gift, as any of a resource, needs the consent of
 * the player with its Monopoly, asked for or forced. Return Favors may make a Rival Forgive the
 * caller, for 1 Favor, as it may any Negotiation action aimed at them.
 *
 * **The kept Peacekeeper** (`ceasefires.ts`) adds one, Broker Peace, which turns a cluster at War
 * to Peace with the consent of players who control 2 of its systems between them, the broker among
 * them. It affects no one rival, so any player with the floor may take it (`performBroker`): alone
 * where they control 2 systems themselves, and otherwise by asking the others who control one, or
 * by returning 1 of their Favors, which the card lets any player do and not the caller alone.
 * Nothing is paid until enough have agreed. Two players who control 2 systems between them may put
 * it in a deal too, so that Peace may be had for something. It cannot be forced in the Call to
 * Order.
 *
 * **The kept Pirate** (`rumors.ts`) adds one between two of their Rivals, Share Rumor: the one with
 * an agent on a Rumor has the other put an agent there. It is taken by the first and aimed at the
 * second, who may force it for 1 Favor like any other.
 *
 * This file imports `advocates-demand.ts`, `caretaker.ts`, `ceasefires.ts`, `court.ts`,
 * `edicts.ts`, `effects.ts`, `fates.ts`, `flagship.ts`, `librarians.ts`, `magnate.ts`,
 * `monopolies.ts`, `nonviolence.ts`, `peacekeeper.ts`, `rumors.ts` and `steward.ts`; none of them
 * imports it.
 */

import {
  ANCIENT_HOLDINGS,
  Continue as C,
  CourtPile,
  Location,
  RESOURCES,
  ResourceSlot,
  contentsOf,
  courtCard,
  courtSlots,
  destroyedHome,
  isProtected,
  isResourceToken,
  move,
  moveAll,
  openSlots,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  securedCards,
  slotKeys,
  slotsOf,
  withArticle,
} from '@arcs/engine'
import type { Action, Ask, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { advocateOf, guildsNegotiated } from './advocates-demand.js'
import { golemRaidCost, golemRoom, golemSeen, golemsHeld, isAwake } from './caretaker.js'
import { TO_BROKER, brokerable, brokeredBetween, controlledIn, turnCluster } from './ceasefires.js'
import { COUNCIL_SLOT } from './court.js'
import { Favors, favorsOf, leaveEmpire, leavingMeans } from './edicts.js'
import { advance, objectiveOf } from './fates.js'
import { list } from './effects.js'
import { flagshipSystem } from './flagship.js'
import { knowledgeFreed, loreGiftAdvance } from './librarians.js'
import {
  EXPORTED,
  FOR_AN_EXPORT,
  giftAdvance,
  giftOf,
  giftWords,
  giveFromLeague,
  isMagnate,
  leagueOf,
} from './magnate.js'
import { monopolist } from './monopolies.js'
import { forgivable, forgive, psionicToGive } from './nonviolence.js'
import { scrapStrayOath } from './peacekeeper.js'
import { rumorsToShare } from './rumors.js'
import { campaignState, isRegent, withCampaignState } from './state.js'
import type { Deal, Summit, SummitItem } from './state.js'
import { buryAuthorityOfOutlaws } from './steward.js'

/** The most Negotiation actions one deal may hold. A bound on the menu, not a rule. */
export const DEAL_LIMIT = 12

/** The pieces Cede Control may replace. */
const CEDED = ['Ship', 'City', 'Starport'] as const

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

// --- the pieces a Negotiation action moves -------------------------------------------------

const inSupply = (state: GameState, faction: FactionId, piece: string): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === piece)

function piecesAt(state: GameState, faction: FactionId, piece: string, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s))
    .filter((id) => {
      const f = parseFigureId(id)
      return f.color === faction && f.piece === piece
    })
    .sort()
}

/** Every Court slot a card can be in: the Council's, then the row. */
const everyCourtSlot = (state: GameState): number[] => [COUNCIL_SLOT, ...courtSlots(state.factions.length)]

const cardIn = (state: GameState, slot: number): string | undefined =>
  contentsOf(state.courtCards, CourtPile.slot(slot))[0]

const agentsOn = (state: GameState, faction: FactionId, slot: number): FigureId[] =>
  contentsOf(state.figures, Location.court(slot)).filter((id) => parseFigureId(id).color === faction)

/**
 * The rules version from which a Summit gives a resource kept on a card, the Pirate Hoard's or the
 * Well of Empathy's. Under the older rules it gave those in slots alone, and a game played under
 * those keeps that so its journal replays (`RULES_VERSION`).
 */
export const GIVES_FROM_CARDS_FROM = 62

/**
 * The token of `resource` `faction` may give that is cheapest to raid, and what it would cost: one
 * in their slots, or one a card keeps for them to spend as their own, at the card's raid cost.
 */
function cheapest(state: GameState, faction: FactionId, resource: Resource): { token: string; keys: number } | undefined {
  const isOne = (token: string): boolean => isResourceToken(token) && parseResourceToken(token).resource === resource
  let best: { token: string; keys: number } | undefined
  for (const slot of slotsOf(state, faction)) {
    const token = contentsOf(state.resources, slot).find(isOne)
    if (token !== undefined && (best === undefined || slotKeys(slot) < best.keys)) best = { token, keys: slotKeys(slot) }
  }
  if (state.rulesVersion < GIVES_FROM_CARDS_FROM) return best
  // A frozen resource is not theirs to spend, and the Merchant League's is offered apart.
  const own = state.hooks.alsoSpendable?.(state, faction) ?? []
  for (const { token, keys } of state.hooks.alsoRaidable?.(state, faction) ?? []) {
    if (own.includes(token) && isOne(token) && (best === undefined || keys < best.keys)) best = { token, keys }
  }
  return best
}

/** The distinct (color, piece) kinds in a pile of taken pieces, in the pile's order. */
function kindsIn(state: GameState, pile: string): { of: ColorId; piece: string }[] {
  const seen = new Set<string>()
  const kinds: { of: ColorId; piece: string }[] = []
  for (const id of contentsOf(state.figures, pile)) {
    const { color, piece } = parseFigureId(id)
    const key = `${color}:${piece}`
    if (seen.has(key)) continue
    seen.add(key)
    kinds.push({ of: color, piece })
  }
  return kinds
}

// --- the Negotiation actions ---------------------------------------------------------------

/**
 * Every Negotiation action `from` could take now that affects `to` (p17).
 *
 * Transfer Asset is one entry for each kind of thing `from` holds: a resource by its type, a
 * Favor by whose it is, a Captive or a Trophy by whose piece it was and what.
 *
 * `owed` is given inside a deal: the pieces it has yet to place. There, an action that needs a
 * piece from a supply with none is still offered, unless that supply already owes one of the kind.
 * `moved` is the lore cards the deal has already given, which it cannot give again.
 */
export function itemsFrom(
  state: GameState,
  from: FactionId,
  to: FactionId,
  owed?: readonly Owed[],
  moved: readonly string[] = [],
): SummitItem[] {
  if (from === to) return []
  const items: SummitItem[] = []
  const campaign = campaignState(state)
  const spare = (faction: FactionId, piece: string): boolean =>
    inSupply(state, faction, piece).length > 0 ||
    (owed !== undefined && !owed.some((o) => o.faction === faction && o.piece === piece))

  // "Invite to Empire: If you're the First Regent, flip an Outlaw's title card to Regent."
  if (campaign.firstRegent === from && !campaign.regents.includes(to)) items.push({ kind: 'invite', from, to })

  // "Cede Control: Replace 1 Loyal piece on the map with 1 Rival piece of that type." The buildings
  // on a Flagship board cannot be replaced (p24), and stand in no system, so none is offered.
  const flagship = flagshipSystem(state, from)
  for (const piece of CEDED) {
    if (!spare(to, piece)) continue
    const held = state.board.systems.map((s) => ({ s, there: piecesAt(state, from, piece, s) }))
    // "You cannot replace your last city, starport, or ship on the map." A Flagship is a ship on
    // the map, so the last other one may go, and it is no piece "of that type" to go itself.
    const beside = piece === 'Ship' && flagship !== undefined ? 1 : 0
    if (held.reduce((n, h) => n + h.there.length, beside) <= 1) continue
    for (const { s, there } of held) {
      // "You can only replace a Loyal building if no Loyal ships are in its system."
      if (piece !== 'Ship' && (flagship === s || piecesAt(state, from, 'Ship', s).length > 0)) continue
      for (const damaged of [false, true]) {
        if (there.some((id) => state.damaged.includes(id) === damaged)) {
          items.push({ kind: 'cede', from, to, piece, system: s, damaged })
        }
      }
    }
  }

  // "Delegate Authority: Replace 1 Loyal agent on a card in the Court with a Rival's agent."
  if (spare(to, 'Agent')) {
    for (const slot of everyCourtSlot(state)) {
      if (cardIn(state, slot) !== undefined && agentsOn(state, from, slot).length > 0) {
        items.push({ kind: 'delegate', from, to, slot })
      }
    }
  }

  // "Promise Favor: Give 1 Loyal agent from your supply to a Rival, placing it on their Fate card."
  if (spare(from, 'Agent')) items.push({ kind: 'promise', from, to })

  // "Transfer Asset: Give 1 Captive, Trophy, Favor, or resource you have to a Rival."
  for (const { of } of kindsIn(state, Favors(from))) items.push({ kind: 'favor', from, to, of: of as FactionId })
  for (const k of kindsIn(state, Location.captives(from))) items.push({ kind: 'captive', from, to, ...k })
  for (const k of kindsIn(state, Location.trophies(from))) items.push({ kind: 'trophy', from, to, ...k })
  for (const resource of RESOURCES) {
    if (cheapest(state, from, resource) !== undefined) items.push({ kind: 'resource', from, to, resource })
  }
  // Merchant League: its resources "are frozen except for the Transfer Asset action in Summits".
  for (const resource of RESOURCES) {
    if (leagueOf(state, from, resource).length > 0) items.push({ kind: 'resource', from, to, resource, league: true })
  }

  // "Transfer Guild Support: Give a Guild card." A protected one stays with its holder (p27).
  if (guildsNegotiated(state)) {
    for (const card of securedCards(state, from)) {
      if (courtCard(card).kind === 'guild' && !isProtected(card)) items.push({ kind: 'guild', from, to, card })
    }
  }

  // Knowledge Set Free: "Transfer Lore: Give a lore card" and "Transfer Golem: Give a Golem".
  if (knowledgeFreed(state)) {
    for (const card of state.lores[from] ?? []) {
      if (!moved.includes(card)) items.push({ kind: 'lore', from, to, card })
    }
    const golems = [...golemsHeld(state, from)].sort((a, b) => golemRaidCost(state, a) - golemRaidCost(state, b))
    for (const golem of golems) items.push({ kind: 'golem', from, to, golem })
  }

  // Reconcile with the Outraged: "Forgive", which `to` takes, of an Outrage of `from`'s.
  for (const resource of forgivable(state, from)) items.push({ kind: 'forgive', from, to, resource })

  // Sharing Rumors: "Share Rumor", which has `to` put an agent where `from` has one.
  if (spare(to, 'Agent')) {
    for (const system of rumorsToShare(state, from, to)) items.push({ kind: 'rumor', from, to, system })
  }

  // Peace Accords: "Broker Peace", which the two agree to.
  for (const cluster of brokeredBetween(state, from, to)) items.push({ kind: 'peace', from, to, cluster })
  return items
}

/**
 * `items` as a question lists them. Nobody can tell one Sleeping Golem from another, so of a player's
 * the one that costs the least to raid stands for them all, as it does for resources of a type.
 */
function toOffer(state: GameState, items: readonly SummitItem[]): SummitItem[] {
  const asleep = new Set<FactionId>()
  return items.filter((item) => {
    if (item.kind !== 'golem' || isAwake(state, item.golem)) return true
    const first = !asleep.has(item.from)
    asleep.add(item.from)
    return first
  })
}

/**
 * Whose consent `item` needs beside that of its own two players: the Advocate's, for a Guild card,
 * and for a resource that of the player who has its Monopoly. A player it is between has given
 * theirs by agreeing to it, or has had it forced: one made to give a resource they have the
 * Monopoly of costs what any other does (the FAQ).
 */
export function consentOf(state: GameState, item: SummitItem): FactionId | undefined {
  const whose =
    item.kind === 'guild' ? advocateOf(state) : item.kind === 'resource' ? monopolist(state, item.resource) : undefined
  return whose === item.from || whose === item.to ? undefined : whose
}

/** Every rival of the player who drew `deal` up, in turn order from them. */
function rivalsOf(state: GameState, deal: Deal): readonly FactionId[] {
  const seat = state.factions.indexOf(deal.by)
  return [...state.factions.slice(seat + 1), ...state.factions.slice(0, seat)]
}

/**
 * The rivals with a part in `deal`, in the order they are asked to accept it. One brought into a
 * deal that has no action of theirs in it is not affected by it, and is not asked.
 */
export function partiesTo(state: GameState, deal: Deal): readonly FactionId[] {
  return rivalsOf(state, deal).filter((f) => deal.items.some((item) => item.from === f || item.to === f))
}

/**
 * The players who are no party to `deal` whose consent it needs, in turn order from who drew it up.
 * A party has given theirs by accepting the whole deal, one for an action between two others too.
 */
export function consentsOf(state: GameState, deal: Deal): readonly FactionId[] {
  const parties = partiesTo(state, deal)
  const needed = new Set(deal.items.map((item) => consentOf(state, item)))
  return rivalsOf(state, deal).filter((f) => needed.has(f) && !parties.includes(f))
}

/** One name for each distinct Negotiation action, to tell two apart whatever order their fields came in. */
export function itemKey(item: SummitItem): string {
  const who = `${item.kind}|${item.from}|${item.to}`
  switch (item.kind) {
    case 'cede':
      return `${who}|${item.piece}|${item.system}|${item.damaged ? 'damaged' : 'fresh'}`
    case 'delegate':
      return `${who}|${item.slot}`
    case 'favor':
      return `${who}|${item.of}`
    case 'captive':
    case 'trophy':
      return `${who}|${item.of}|${item.piece}`
    case 'resource':
      return `${who}|${item.resource}${item.league === true ? '|league' : ''}`
    case 'guild':
    case 'lore':
      return `${who}|${item.card}`
    case 'golem':
      return `${who}|${item.golem}`
    case 'forgive':
      return `${who}|${item.resource}`
    case 'peace':
      return `${who}|${item.cluster}`
    case 'rumor':
      return `${who}|${item.system}`
    case 'promise':
    case 'invite':
      return who
  }
}

/** Whether `item` is a Negotiation action its player could take now, on its own. */
export function mayTake(state: GameState, item: SummitItem): boolean {
  const key = itemKey(item)
  return itemsFrom(state, item.from, item.to).some((i) => itemKey(i) === key)
}

/** Whether `item` may go next in a deal that has reached `reached`. */
export function mayAdd(reached: Reached, item: SummitItem): boolean {
  const key = itemKey(item)
  return itemsFrom(reached.state, item.from, item.to, reached.owed, reached.moved).some((i) => itemKey(i) === key)
}

/** A taken piece handed on: home to its owner's supply if the rival is its owner, else to their pile. */
function handOver(state: GameState, piece: FigureId, to: FactionId, pile: string): GameState {
  const home = parseFigureId(piece).color === to
  return { ...state, figures: move(state.figures, piece, home ? destroyedHome(state, piece) : pile) }
}

/**
 * A piece a deal has yet to place, for want of one in `faction`'s supply: one of `piece` goes to
 * `at`, damaged if `damaged`.
 */
export interface Owed {
  readonly faction: FactionId
  readonly piece: string
  readonly at: string
  readonly damaged: boolean
}

/**
 * A deal partway through: the game as its actions so far leave it, and the pieces still owed.
 *
 * "You may agree with any players to simultaneously take any number of Negotiation actions"
 * (p17), so two players with no agents in supply may still swap places on two cards, and the
 * rulebook's own example takes its actions "at once". The reference implementation lets a supply
 * run one piece of each kind short partway through a deal, refuses to submit one that ends short,
 * and carries it out with a spare piece of each kind (game-summit.scala:80-84, 156-220, 900-918).
 * Here the piece that cannot be placed yet is owed, and placed as soon as an action returns one of
 * that kind to that supply.
 */
export interface Reached {
  readonly state: GameState
  readonly owed: readonly Owed[]
  /** The lore cards it has given. Undefined while there are none. */
  readonly moved?: readonly string[]
}

/** One of `piece` from `faction`'s supply to `at`, or owed if there is none. */
function placeOrOwe(reached: Reached, owe: Owed): Reached {
  const { state } = reached
  const piece = inSupply(state, owe.faction, owe.piece)[0]
  if (piece === undefined) return { ...reached, owed: [...reached.owed, owe] }
  return {
    ...reached,
    state: {
      ...state,
      figures: move(state.figures, piece, owe.at),
      damaged: owe.damaged ? [...state.damaged, piece] : state.damaged,
    },
  }
}

/** Every owed piece whose supply now has one, placed. */
function settleOwed(reached: Reached): Reached {
  let next: Reached = { ...reached, owed: [] }
  for (const owe of reached.owed) next = placeOrOwe(next, owe)
  return next
}

/**
 * Take one Negotiation action in a deal, and place what it lets the deal place. The caller has
 * checked that it may be taken (`mayAdd`).
 *
 * "If you replace a piece, return it and place another piece in its place. If the old piece was
 * damaged, the new piece is placed damaged."
 */
export function takeItem(reached: Reached, item: SummitItem): Reached {
  const { state } = reached
  const { from, to } = item
  const missing = (): never => {
    throw new Error(`a Summit cannot ${describe(state, item)}`)
  }
  const done = (next: GameState): Reached => settleOwed({ ...reached, state: next })
  switch (item.kind) {
    case 'invite':
      return done(withCampaignState(state, { regents: [...campaignState(state).regents, to] }))
    case 'cede': {
      const out = piecesAt(state, from, item.piece, item.system).find(
        (id) => state.damaged.includes(id) === item.damaged,
      )
      if (out === undefined) return missing()
      const returned: GameState = {
        ...state,
        figures: move(state.figures, out, Location.reserve(from)),
        damaged: state.damaged.filter((id) => id !== out),
      }
      const at = Location.system(item.system)
      return settleOwed(placeOrOwe({ ...reached, state: returned }, { faction: to, piece: item.piece, at, damaged: item.damaged }))
    }
    case 'delegate': {
      const out = agentsOn(state, from, item.slot)[0]
      if (out === undefined) return missing()
      const returned: GameState = { ...state, figures: move(state.figures, out, Location.reserve(from)) }
      const at = Location.court(item.slot)
      return settleOwed(placeOrOwe({ ...reached, state: returned }, { faction: to, piece: 'Agent', at, damaged: false }))
    }
    case 'promise':
      return settleOwed(placeOrOwe(reached, { faction: from, piece: 'Agent', at: Favors(to), damaged: false }))
    case 'favor': {
      const favor = favorsOf(state, from).find((id) => parseFigureId(id).color === item.of)
      if (favor === undefined) return missing()
      return done(handOver(state, favor, to, Favors(to)))
    }
    case 'captive':
    case 'trophy': {
      const piles = item.kind === 'captive' ? Location.captives : Location.trophies
      const piece = contentsOf(state.figures, piles(from)).find((id) => {
        const f = parseFigureId(id)
        return f.color === item.of && f.piece === item.piece
      })
      if (piece === undefined) return missing()
      return done(handOver(state, piece, to, piles(to)))
    }
    case 'resource': {
      // Into an open slot if the rival has one. If not it waits, and they make room (`settle`).
      const slot = openSlots(state.resources, slotsOf(state, to))[0] ?? ResourceSlot.overflow(to)
      if (item.league === true) return done(giveFromLeague(state, from, item.resource, slot) ?? missing())
      const held = cheapest(state, from, item.resource)
      if (held === undefined) return missing()
      return done({ ...state, resources: move(state.resources, held.token, slot) })
    }
    case 'guild':
      if (!securedCards(state, from).includes(item.card)) return missing()
      return done({ ...state, courtCards: move(state.courtCards, item.card, CourtPile.secured(to)) })
    case 'lore':
      if (!(state.lores[from] ?? []).includes(item.card)) return missing()
      return { ...done(giveLore(state, from, to, item.card)), moved: [...(reached.moved ?? []), item.card] }
    case 'golem':
      if (!golemsHeld(state, from).includes(item.golem)) return missing()
      return done({ ...state, resources: move(state.resources, item.golem, golemRoom(state, to)) })
    case 'forgive':
      if (!forgivable(state, from).includes(item.resource)) return missing()
      return done(forgive(state, from, item.resource, to))
    case 'peace':
      return done(turnCluster(state, item.cluster, 'peace'))
    case 'rumor': {
      if (!rumorsToShare(state, from, to).includes(item.system)) return missing()
      const at = Location.system(item.system)
      return settleOwed(placeOrOwe(reached, { faction: to, piece: 'Agent', at, damaged: false }))
    }
  }
}

/**
 * A lore card given to a rival. "Resources on a lore card stay on it when it is transferred" (the
 * official FAQ, in this project's words). The Golem Hearth's, the Pirate Hoard's and the Well of
 * Empathy's are kept with the card and so go with it, and Ancient Holdings' slot is its holder's, so
 * what is in it is moved to the new holder's.
 */
function giveLore(state: GameState, from: FactionId, to: FactionId, card: string): GameState {
  const lores = {
    ...state.lores,
    [from]: (state.lores[from] ?? []).filter((id) => id !== card),
    [to]: [...(state.lores[to] ?? []), card],
  }
  if (card !== ANCIENT_HOLDINGS) return { ...state, lores }
  const on = contentsOf(state.resources, ResourceSlot.cardSlot(from, card))
  return { ...state, lores, resources: moveAll(state.resources, [...on], ResourceSlot.cardSlot(to, card)) }
}

/**
 * Once a deal has given lore, the cards that say who may not have them: Imperial Authority is buried
 * by an outlaw, and Oath of Peace scrapped by anyone but the Peacekeeper. They are read when the deal
 * is done and not partway through, so a player it brings into the Empire may be given the Authority.
 * The Planet Hammer's new holder scraps their Refugees before play goes on (`scrapRefugees`).
 */
const afterLore = (state: GameState): GameState => scrapStrayOath(buryAuthorityOfOutlaws(state))

/** Take one Negotiation action on its own, as a forced one is. The caller has checked `mayTake`. */
export function applyItem(state: GameState, item: SummitItem): GameState {
  const reached = takeItem({ state, owed: [] }, item)
  if (reached.owed.length > 0) throw new Error(`a Summit cannot ${describe(state, item)}`)
  return reached.state
}

/** A Negotiation action in a few words: `blue cedes a ship in 3.2 to red`. */
export function describe(state: Pick<GameState, 'courtCards' | 'ext'>, item: SummitItem): string {
  const { from, to } = item
  switch (item.kind) {
    case 'invite':
      return `${from} invites ${to} into the Empire`
    case 'cede':
      return `${from} cedes a ${item.damaged ? 'damaged ' : ''}${item.piece.toLowerCase()} in ${item.system} to ${to}`
    case 'delegate': {
      const card = contentsOf(state.courtCards, CourtPile.slot(item.slot))[0]
      const name = card === undefined ? `court slot ${item.slot}` : courtCard(card).name
      return `${from} gives ${to} its agent's place on ${name}`
    }
    case 'promise':
      return `${from} promises ${to} a Favor`
    case 'favor':
      return item.of === to ? `${from} returns a Favor to ${to}` : `${from} gives ${to} a Favor of ${item.of}`
    case 'captive':
    case 'trophy': {
      const what = `${item.piece.toLowerCase()} ${item.kind}`
      return item.of === to
        ? `${from} returns ${withArticle(what)} to ${to}`
        : `${from} gives ${to} ${withArticle(`${item.of} ${what}`)}`
    }
    case 'resource':
      return `${from} gives ${to} ${item.resource}${item.league === true ? ' from the Merchant League' : ''}`
    case 'guild':
    case 'lore':
      return `${from} gives ${to} ${courtCard(item.card).name}`
    case 'golem':
      return `${from} gives ${to} ${golemSeen(state, item.golem)}`
    case 'forgive':
      return `${to} forgives ${from}'s ${item.resource} Outrage`
    case 'peace':
      return `${from} and ${to} broker Peace in cluster ${item.cluster}`
    case 'rumor':
      return `${from} shares the Rumor at ${item.system} with ${to}`
  }
}

/**
 * Where `items` would leave a deal, taken in order from here, or undefined if one of them could not
 * be added after the ones before it. A deal that ends owing a piece holds, and cannot be offered.
 */
export function holds(state: GameState, items: readonly SummitItem[]): Reached | undefined {
  let reached: Reached = { state, owed: [] }
  for (const item of items) {
    if (!mayAdd(reached, item)) return undefined
    reached = takeItem(reached, item)
  }
  return reached
}

const PIECE_WORDS: Readonly<Record<string, string>> = { Ship: 'ships', City: 'cities', Starport: 'starports', Agent: 'agents' }

/** What a deal still owes, in words: "one of blue's ships is", "... and one of red's agents are". */
function owedWords(owed: readonly Owed[]): string {
  const each = owed.map((o) => `one of ${o.faction}'s ${PIECE_WORDS[o.piece] ?? o.piece.toLowerCase()}`)
  return `${list(each)} ${each.length === 1 ? 'is' : 'are'}`
}

const without = <T>(list: readonly T[], index: number): T[] => list.filter((_, i) => i !== index)

// --- the Summit's own state ----------------------------------------------------------------

function summitOf(state: GameState): Summit {
  const { summit } = campaignState(state)
  if (summit === undefined) throw new Error('no Summit is in progress')
  return summit
}

function dealOnTable(state: GameState): Deal {
  const { deal } = summitOf(state)
  if (deal === undefined) throw new Error('no deal is on the table')
  return deal
}

/** The deal on the table, checked to be `faction`'s and still being drawn up. */
function draftOf(state: GameState, faction: FactionId): Deal {
  const deal = dealOnTable(state)
  if (deal.waiting !== undefined) throw new Error('the deal is already offered')
  if (deal.by !== faction) throw new Error(`the deal is not ${faction}'s to draw up`)
  return deal
}

type OfferedDeal = Deal & { readonly waiting: readonly FactionId[] }

/** The deal on the table, checked to be offered and `faction`'s to accept or refuse next. */
function dealPutTo(state: GameState, faction: FactionId): OfferedDeal {
  const { waiting, ...deal } = dealOnTable(state)
  if (waiting === undefined) throw new Error('the deal has not been offered')
  const parties = partiesTo(state, deal)
  if (!waiting.some((f) => parties.includes(f))) throw new Error('the deal has been accepted')
  if (waiting[0] !== faction) throw new Error(`the deal is not ${faction}'s to answer`)
  return { ...deal, waiting }
}

const withSummit = (state: GameState, patch: Partial<Summit>): GameState =>
  withCampaignState(state, { summit: { ...summitOf(state), ...patch } })

/**
 * A Negotiation action has been taken: keep count of what it gave, and pay the Magnate for it.
 *
 * A Favor or resource handed back to the player who gave it earlier in this Summit strikes the
 * earlier gift off, and is worth nothing to the Magnate: "except one that you gave them during
 * this Summit". Only the Negotiations advance the objective. A gift forced out of a player in the
 * Call to Order is still counted, so the Magnate cannot be paid for handing it back.
 *
 * A gift handed back is a gift of its own, and is counted like any other. When the Magnate hands a
 * rival back the Relic they gave, the rival's next Relic is one the Magnate gave them. Otherwise
 * the two could pass one Relic to and fro, 2 for every pass.
 */
function noteGift(state: GameState, item: SummitItem): GameState {
  if (item.kind === 'lore') return noteLore(state, item)
  const what = giftOf(item)
  if (what === undefined) return state
  const summit = summitOf(state)
  const back = summit.given.indexOf(`${item.to}>${item.from}:${what}`)
  const returned = back >= 0
  const given = [...(returned ? without(summit.given, back) : summit.given), `${item.from}>${item.to}:${what}`]
  const noted = withSummit(state, { given })
  const by = summit.stage === 'negotiations' ? giftAdvance(state, item, returned) : 0
  return advance(noted, item.to, by, giftWords(item))
}

/**
 * A lore card given, which is never forced: keep count of it, and pay the kept Caretaker for one a
 * rival gave them, "unless you gave them that same lore card during the same Summit".
 */
function noteLore(state: GameState, item: SummitItem & { readonly kind: 'lore' }): GameState {
  const given = summitOf(state).lores ?? []
  const returned = given.includes(`${item.to}>${item.from}:${item.card}`)
  const noted = withSummit(state, { lores: [...given, `${item.from}>${item.to}:${item.card}`] })
  return advance(noted, item.to, loreGiftAdvance(state, item, returned), `${courtCard(item.card).name} from ${item.from}`)
}

/** Everyone after `faction`, in seating order: whom the floor goes to before it is theirs again. */
function othersAfter(state: GameState, faction: FactionId): readonly FactionId[] {
  const at = state.factions.indexOf(faction)
  return [...state.factions.slice(at + 1), ...state.factions.slice(0, at)]
}

/**
 * The floor after `faction`'s, `quiet` players having passed in a row up to them. A player who is
 * done is passed over and counted. Undefined once everyone has passed, which ends the Summit.
 */
function floorAfter(state: GameState, faction: FactionId, quiet: number): { next: FactionId; quiet: number } | undefined {
  const { done = [] } = summitOf(state)
  const others = othersAfter(state, faction)
  const over = others.findIndex((f) => !done.includes(f))
  // Everyone else is done, so it is `faction`'s again, unless they have passed too.
  const passed = quiet + (over < 0 ? others.length : over)
  return passed >= state.factions.length ? undefined : { next: others[over] ?? faction, quiet: passed }
}

/**
 * Put a question of the Negotiations, and with it ask everyone who has not had the floor yet whether
 * they have anything to offer. It is kept (`Summit.asking`) to be put again as each of them answers.
 */
function put(state: GameState, asking: Ask, then: Action): RuleResult {
  const { heard = [] } = summitOf(state)
  const early = othersAfter(state, asking.faction)
    .filter((f) => !heard.includes(f))
    .map((f) => C.ask(f, [Done(f, then), { type: 'campaign/summit-stay', faction: f, then, label: 'Stay in' }], 'The Summit: anything to offer?'))
  return { state: withSummit(state, { asking }), continue: C.askAll([asking, ...early]) }
}

// --- the action constructors ---------------------------------------------------------------

const Order = (faction: FactionId, then: Action): Action => ({ type: 'campaign/summit-order', faction, then })
const Floor = (faction: FactionId, then: Action): Action => ({ type: 'campaign/summit-floor', faction, then })
const Compose = (faction: FactionId, then: Action): Action => ({ type: 'campaign/summit-compose', faction, then })
/** The same at the floor and before it, so that one said as the floor arrives still counts. */
const Done = (faction: FactionId, then: Action): Action => ({ type: 'campaign/summit-done', faction, then, label: "I'm done" })
const Settle = (factions: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/summit-settle',
  factions,
  then,
})

// --- the call ------------------------------------------------------------------------------

/** "The player with initiative may call the Summit" (p13), as may the Council's securer (p14). */
export function performOffer(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/summit-call', faction, then, label: 'Call a Summit' },
        { type: 'action/skip', faction, then, label: 'No Summit' },
      ],
      'You may call a Summit',
    ),
  }
}

export function performCall(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (campaignState(state).summit !== undefined) throw new Error('a Summit is already in progress')
  const next = withCampaignState(said(state, `${faction} called a Summit`), {
    summit: { caller: faction, stage: 'call to order', quiet: 0, deal: undefined, given: [] },
  })
  return { state: next, continue: C.then(Order(faction, action['then'] as Action)) }
}

// --- Call to Order -------------------------------------------------------------------------

/**
 * The Summit, checked to be at its Call to Order and `faction`'s: "The player who called the
 * Summit may take any number of Call to Order actions" (p16), and nobody else any.
 */
function atOrder(state: GameState, faction: FactionId): Summit {
  const summit = summitOf(state)
  if (summit.caller !== faction || summit.stage !== 'call to order') {
    throw new Error(`the Call to Order is not ${faction}'s`)
  }
  return summit
}

/** How many of `rival`'s agents `holder` holds as Favors. */
function favorsFrom(state: GameState, holder: FactionId, rival: FactionId): number {
  return favorsOf(state, holder).filter((id) => parseFigureId(id).color === rival).length
}

/**
 * What a forced Negotiation action costs in Favors: "By default, each Negotiation action you
 * force costs 1 Favor", and "forcing you to give a resource ... costs Favors equal to its raid
 * cost" (p16-17). A resource's raid cost is its slot's, or the card's it is kept on, and the
 * cheapest is used. A Guild card costs its raid cost too, by Guild Negotiations, and so does a
 * Golem, by Knowledge Set Free. A consent it needs from another player is paid for apart, with one
 * of that player's own Favors (`performForce`).
 */
export function forceCost(state: GameState, item: SummitItem): number {
  if (item.kind === 'guild') return courtCard(item.card).keys ?? 1
  if (item.kind === 'golem') return golemRaidCost(state, item.golem)
  if (item.kind !== 'resource') return 1
  // A resource on the Merchant League has no raid cost and is forced for 1 Favor (docs/23).
  if (item.league === true) return 1
  return cheapest(state, item.from, item.resource)?.keys ?? 1
}

const NEVER_FORCED: readonly SummitItem['kind'][] = ['promise', 'lore', 'peace']

/**
 * What `caller` could force out of `rival` for the Favors it holds: every Negotiation action
 * `rival` could take "targeting you", priced. Promise Favor is left out: it would buy back the
 * Favor it cost. So is Transfer Lore, which its card says cannot be forced, and Broker Peace, which
 * targets nobody.
 *
 * Forgive is taken by the one who forgives, so the one a Rival could take is of the caller's own
 * Outrage. The caller's of a Rival's is theirs to take, and costs a Psionic
 * (`performForgiveOutrage`).
 */
export function forcedFrom(state: GameState, caller: FactionId, rival: FactionId): { item: SummitItem; cost: number }[] {
  const held = favorsFrom(state, caller, rival)
  const pardons = itemsFrom(state, caller, rival).filter((item) => item.kind === 'forgive')
  return [...itemsFrom(state, rival, caller), ...pardons]
    .filter((item) => !NEVER_FORCED.includes(item.kind) && takenBy(item) === rival)
    .map((item) => ({ item, cost: forceCost(state, item) }))
    .filter(({ cost }) => cost <= held)
}

/** Whose action a Negotiation action is: the giver's, but for Forgive, which is the forgiver's. */
const takenBy = (item: SummitItem): FactionId => (item.kind === 'forgive' ? item.to : item.from)

/** And the player it is aimed at. */
const aimedAt = (item: SummitItem): FactionId => (item.kind === 'forgive' ? item.from : item.to)

/** Every Outrage of `rival`'s that `caller` could Forgive by giving them a Psionic. */
const pardonsFor = (state: GameState, caller: FactionId, rival: FactionId): readonly Forgive[] =>
  rival === caller || psionicToGive(state, caller) === undefined
    ? []
    : forgivable(state, rival).map((resource) => ({ kind: 'forgive', from: rival, to: caller, resource }))

type Forgive = SummitItem & { readonly kind: 'forgive' }

/** The gift that a Forgive without consent costs, for whose consent it needs. */
const psionicGift = ({ from, to }: SummitItem): SummitItem => ({ kind: 'resource', from: to, to: from, resource: 'Psionic' })

/** Whose consent a Call to Order action needs beside its two players', if anyone's. */
const consentToForce = (state: GameState, caller: FactionId, item: SummitItem): FactionId | undefined =>
  consentOf(state, takenBy(item) === caller ? psionicGift(item) : item)

/**
 * The Call to Order: "The player who called the Summit may take any number of Call to Order
 * actions." It is asked again after each one, until the caller opens the Negotiations.
 */
export function performOrder(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  atOrder(state, faction)
  const campaign = campaignState(state)
  const options: Action[] = []

  for (const rival of state.factions) {
    if (rival === faction || forcedFrom(state, faction, rival).length === 0) continue
    const held = favorsFrom(state, faction, rival)
    options.push({
      type: 'campaign/summit-return',
      faction,
      rival,
      then,
      label: `Return Favors to ${rival} (${held} held)`,
    })
  }
  for (const rival of state.factions) {
    if (pardonsFor(state, faction, rival).length === 0) continue
    options.push({
      type: 'campaign/summit-pardon',
      faction,
      rival,
      then,
      label: `Forgive ${rival} without their consent (1 Psionic, given to them)`,
    })
  }
  if (campaign.council === 'decided') {
    options.push({
      type: 'campaign/summit-petition',
      faction,
      then,
      label: 'Petition the Council (puts it back in session)',
    })
  }
  if (isRegent(state, faction)) {
    const means = leavingMeans(state, faction)
    options.push({
      type: 'campaign/summit-leave',
      faction,
      then,
      label: `Leave the Empire${means === undefined ? '' : ` (${means})`}`,
    })
  }
  if (campaign.regents.length === 0) {
    options.push({ type: 'campaign/summit-revive', faction, then, label: 'Revive the Empire' })
  }
  options.push({ type: 'campaign/summit-negotiate', faction, then, label: 'Open the Negotiations' })
  return { state, continue: C.ask(faction, options, 'The Summit: Call to Order') }
}

/** Return Favors: which Negotiation action to force out of the rival. */
export function performReturn(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const then = action['then'] as Action
  atOrder(state, faction)
  const back = Order(faction, then)
  const forceable = forcedFrom(state, faction, rival)
  const listed = new Set(toOffer(state, forceable.map(({ item }) => item)))
  const offers: Action[] = forceable.filter(({ item }) => listed.has(item)).flatMap(({ item, cost }) => {
    const price = `${cost} Favor${cost === 1 ? '' : 's'}`
    const offer = { type: 'campaign/summit-force', faction, item, cost, then }
    const consent = consentOf(state, item)
    if (consent === undefined) return [{ ...offer, label: `${describe(state, item)} (${price})` }]
    return [
      { ...offer, consent, label: `${describe(state, item)} (${price}, if ${consent} consents)` },
      ...(favorsFrom(state, faction, consent) === 0
        ? []
        : [{ ...offer, consent, paid: true, label: `${describe(state, item)} (${price}, and 1 of ${consent}'s for their consent)` }]),
    ]
  })
  if (offers.length === 0) return { state, continue: C.then(back) }
  const held = favorsFrom(state, faction, rival)
  return {
    state,
    continue: C.ask(
      faction,
      [...offers, { type: 'action/skip', faction, then: back, label: 'Back' }],
      `Return Favors: you hold ${held} of ${rival}'s`,
    ),
  }
}

/** What `caller` would pay to force `item`, checked to be theirs to force now. */
function forced(state: GameState, caller: FactionId, item: SummitItem): number {
  atOrder(state, caller)
  if (aimedAt(item) !== caller) throw new Error(`${caller} cannot force that`)
  const offer = forcedFrom(state, caller, takenBy(item)).find((o) => itemKey(o.item) === itemKey(item))
  if (offer === undefined) throw new Error(`${caller} cannot force ${takenBy(item)}: ${describe(state, item)}`)
  return offer.cost
}

/** `n` of `rival`'s agents, which `holder` has as Favors, back to `rival`'s supply. */
function returnFavors(state: GameState, holder: FactionId, rival: FactionId, n: number): GameState {
  const returned = favorsOf(state, holder)
    .filter((id) => parseFigureId(id).color === rival)
    .slice(0, n)
  if (returned.length < n) throw new Error(`${holder} does not hold ${n} of ${rival}'s Favors`)
  let { figures } = state
  for (const id of returned) figures = move(figures, id, Location.reserve(rival))
  return { ...state, figures }
}

/** The Favors are returned, and the Negotiation action taken. Whoever else must consent has done so. */
function carryOutForce(state: GameState, caller: FactionId, item: SummitItem, cost: number, then: Action): RuleResult {
  const rival = takenBy(item)
  const paid = said(
    returnFavors(state, caller, rival, cost),
    `${caller} returned ${cost} Favor${cost === 1 ? '' : 's'} to ${rival}: ${describe(state, item)}`,
  )
  return { state: noteGift(applyItem(paid, item), item), continue: C.then(Settle([rival, caller], Order(caller, then))) }
}

/** "Forgive a Rival without their consent by giving a Psionic to that Rival": which Outrage. */
export function performPardon(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const then = action['then'] as Action
  atOrder(state, faction)
  const offers = pardonsFor(state, faction, rival).flatMap((item): Action[] => {
    const offer = { type: 'campaign/summit-forgive', faction, item, then }
    const consent = consentToForce(state, faction, item)
    if (consent === undefined) return [{ ...offer, label: `${describe(state, item)} (1 Psionic)` }]
    return [
      { ...offer, consent, label: `${describe(state, item)} (1 Psionic, if ${consent} consents)` },
      ...(favorsFrom(state, faction, consent) === 0
        ? []
        : [{ ...offer, consent, paid: true, label: `${describe(state, item)} (1 Psionic, and 1 of ${consent}'s Favors for their consent)` }]),
    ]
  })
  const back = Order(faction, then)
  if (offers.length === 0) return { state, continue: C.then(back) }
  return {
    state,
    continue: C.ask(
      faction,
      [...offers, { type: 'action/skip', faction, then: back, label: 'Back' }],
      `Forgive ${rival}: give them 1 Psionic, and take an Outrage of theirs as a Favor`,
    ),
  }
}

/** An Outrage of `item.from`'s that `caller` may Forgive for a Psionic now, or a thrown error. */
function mayPardon(state: GameState, caller: FactionId, item: SummitItem): void {
  atOrder(state, caller)
  const key = itemKey(item)
  if (item.to !== caller || !pardonsFor(state, caller, item.from).some((i) => itemKey(i) === key)) {
    throw new Error(`${caller} cannot Forgive that: ${describe(state, item)}`)
  }
}

/**
 * The Psionic is given, and the Outrage taken. Whoever else must consent to the gift has done so.
 */
function carryOutForgive(state: GameState, caller: FactionId, item: SummitItem, then: Action): RuleResult {
  const rival = item.from
  const token = psionicToGive(state, caller)!
  const slot = openSlots(state.resources, slotsOf(state, rival))[0] ?? ResourceSlot.overflow(rival)
  const given = said(
    { ...state, resources: move(state.resources, token, slot) },
    `${caller} gave ${rival} 1 Psionic: ${describe(state, item)}`,
  )
  return { state: applyItem(given, item), continue: C.then(Settle([rival, caller], Order(caller, then))) }
}

/** Forgive, paid for with a Psionic, once anyone whose consent the gift needs has given it. */
export function performForgiveOutrage(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const item = action['item'] as SummitItem
  const then = action['then'] as Action
  mayPardon(state, faction, item)
  const consent = consentToForce(state, faction, item)
  if (consent === undefined) return carryOutForgive(state, faction, item, then)
  if (action['paid'] === true) return carryOutForgive(consentBought(state, faction, consent), faction, item, then)
  return askConsentToForce(state, faction, consent, item, then, `give ${item.from} 1 Psionic to Forgive them`)
}

/** The caller forces `consent`'s consent too, "by returning 1 Favor of theirs to them". */
const consentBought = (state: GameState, caller: FactionId, consent: FactionId): GameState =>
  said(returnFavors(state, caller, consent, 1), `${caller} returned 1 Favor to ${consent}, for their consent`)

/**
 * A Call to Order action that needs `consent`'s consent waits for it. Nothing is paid until then.
 */
function askConsentToForce(
  state: GameState,
  caller: FactionId,
  consent: FactionId,
  item: SummitItem,
  then: Action,
  would: string,
  cost?: number,
): RuleResult {
  const answer = { faction: consent, caller, item, ...(cost === undefined ? {} : { cost }), then }
  return {
    state: said(state, `${caller} asked for ${consent}'s consent: ${describe(state, item)}`),
    continue: C.ask(
      consent,
      [
        { type: 'campaign/summit-allow', ...answer, label: 'Consent' },
        { type: 'campaign/summit-forbid', ...answer, label: 'Refuse your consent' },
      ],
      `The Summit: ${caller} would ${would}, and needs your consent`,
    ),
  }
}

/**
 * "Return a Rival's Favors to their supply to force them to take Negotiation actions you choose,
 * targeting you, in the way you choose."
 *
 * One that needs another player's consent waits for their answer first, and nothing is paid until
 * they give it. Or the caller forces that too, "by returning 1 Favor of theirs to them".
 */
export function performForce(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const item = action['item'] as SummitItem
  const then = action['then'] as Action
  const cost = forced(state, faction, item)
  const consent = consentOf(state, item)
  if (consent === undefined) return carryOutForce(state, faction, item, cost, then)
  if (action['paid'] === true) return carryOutForce(consentBought(state, faction, consent), faction, item, cost, then)
  const what = item.kind === 'resource' ? `1 ${item.resource}` : 'a Guild card'
  return askConsentToForce(state, faction, consent, item, then, `force ${item.from} to give up ${what}`, cost)
}

/** The consent a forced action was waiting for, given: it is paid for and taken. */
export function performAllow(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const caller = action['caller'] as FactionId
  const item = action['item'] as SummitItem
  const then = action['then'] as Action
  const pardon = takenBy(item) === caller
  if (pardon) mayPardon(state, caller, item)
  const cost = pardon ? 0 : forced(state, caller, item)
  if (consentToForce(state, caller, item) !== faction) throw new Error(`the consent is not ${faction}'s to give`)
  const agreed = said(state, `${faction} consented`)
  return pardon ? carryOutForgive(agreed, caller, item, then) : carryOutForce(agreed, caller, item, cost, then)
}

/** And refused: nothing is paid, and the caller goes on with the Call to Order. */
export function performForbid(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const caller = action['caller'] as FactionId
  const item = action['item'] as SummitItem
  if (takenBy(item) === caller) mayPardon(state, caller, item)
  else forced(state, caller, item)
  if (consentToForce(state, caller, item) !== faction) throw new Error(`the consent is not ${faction}'s to refuse`)
  return {
    state: said(state, `${faction} refused their consent, and ${caller} paid nothing`),
    continue: C.then(Order(caller, action['then'] as Action)),
  }
}

/** "Petition the Council: Flip the Imperial Council card to its In Session side." */
export function performPetition(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  atOrder(state, faction)
  if (campaignState(state).council !== 'decided') throw new Error('the Imperial Council is already in session')
  const next = withCampaignState(said(state, `${faction} petitioned the Council: the Imperial Council is in session`), {
    council: 'in session',
  })
  return { state: next, continue: C.then(Order(faction, action['then'] as Action)) }
}

/** "Leave the Empire: Flip your Regent title card to Outlaw." The rest is `leaveEmpire`'s. */
export function performSummitLeave(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  atOrder(state, faction)
  return leaveEmpire(state, faction, Order(faction, action['then'] as Action))
}

/** "Revive the Empire: If there are no Regents, flip your Outlaw title card to Regent and take the First Regent tile." */
export function performRevive(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  atOrder(state, faction)
  if (campaignState(state).regents.length > 0) throw new Error('the Empire still has regents')
  const next = withCampaignState(
    said(state, `${faction} revived the Empire`, `${faction} became the First Regent`),
    { regents: [faction], firstRegent: faction },
  )
  return { state: next, continue: C.then(Order(faction, action['then'] as Action)) }
}

// --- Negotiations --------------------------------------------------------------------------

/** The Call to Order is over: the floor is the caller's first. */
export function performNegotiate(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  atOrder(state, faction)
  const next = withSummit(said(state, 'The Summit: Negotiations'), { stage: 'negotiations', quiet: 0 })
  return { state: next, continue: C.then(Floor(faction, action['then'] as Action)) }
}

/** The floor: draw up a deal with a rival, Broker Peace, or pass. */
export function performFloor(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  if (summitOf(state).stage !== 'negotiations') throw new Error('the Negotiations have not opened')
  const deals: Action[] = state.factions
    .filter((rival) => rival !== faction)
    .map((rival) => ({ type: 'campaign/summit-deal', faction, with: rival, then, label: `Offer ${rival} a deal` }))
  const brokers: Action[] = brokerable(state).map((cluster) => ({
    type: 'campaign/summit-broker',
    faction,
    cluster,
    then,
    label: `Broker Peace in cluster ${cluster}${controlledIn(state, [faction], cluster) >= TO_BROKER ? '' : ', with the consent of others'}`,
  }))
  const exports: Action[] = mayExport(state, faction)
    ? [{ type: 'campaign/summit-export', faction, picked: [], then, label: `Export ${EXPORTED} resources to the Galactic Core` }]
    : []
  const { heard = [] } = summitOf(state)
  return put(
    withSummit(state, { heard: [...new Set([...heard, faction])] }),
    C.ask(
      faction,
      [...deals, ...brokers, ...exports, { type: 'campaign/summit-pass', faction, then, label: 'Pass' }, Done(faction, then)],
      'The Summit: you have the floor',
    ),
    then,
  )
}

/**
 * The resources `faction` holds in its slots, by type. Frozen ones are not in a slot, and a Golem
 * in one is not a resource (the official FAQ).
 */
function heldByType(state: GameState, faction: FactionId): Map<Resource, number> {
  const held = new Map<Resource, number>()
  for (const slot of slotsOf(state, faction)) {
    for (const token of contentsOf(state.resources, slot).filter(isResourceToken)) {
      const r = parseResourceToken(token).resource
      held.set(r, (held.get(r) ?? 0) + 1)
    }
  }
  return held
}

/**
 * Export to the Galactic Core: "advance 2 each time you choose to discard 3 resources". Offered to
 * the Magnate at the floor while the objective is still to complete and three are held to discard.
 * It is on Act I's objective card, so in Act II a kept Magnate is not offered it.
 */
function mayExport(state: GameState, faction: FactionId): boolean {
  if (state.act !== 1 || !isMagnate(state, faction) || (objectiveOf(state, faction) ?? 0) === 0) return false
  return [...heldByType(state, faction).values()].reduce((a, b) => a + b, 0) >= EXPORTED
}

/**
 * The three resources to export, chosen a type at a time, then discarded together. Which token
 * of a type goes is the one cheapest to raid, as in a deal. Until the third is chosen nothing has
 * happened, and the Magnate may go back to the floor.
 */
export function performExport(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const picked = action['picked'] as readonly Resource[]
  const then = action['then'] as Action
  if (summitOf(state).stage !== 'negotiations' || !mayExport(state, faction)) {
    throw new Error(`${faction} cannot export to the Galactic Core`)
  }
  const held = heldByType(state, faction)
  for (const r of RESOURCES) {
    if (picked.filter((p) => p === r).length > (held.get(r) ?? 0)) throw new Error(`${faction} does not hold that much ${r}`)
  }

  if (picked.length < EXPORTED) {
    const options: Action[] = RESOURCES.filter((r) => (held.get(r) ?? 0) > picked.filter((p) => p === r).length).map(
      (resource) => ({
        type: 'campaign/summit-export',
        faction,
        picked: [...picked, resource],
        then,
        label: `Discard ${resource}`,
      }),
    )
    const chosen = picked.length === 0 ? '' : ` (chosen: ${picked.join(', ')})`
    return put(
      state,
      C.ask(
        faction,
        [...options, { type: 'action/skip', faction, then: Floor(faction, then), label: 'Back' }],
        `Export to the Galactic Core: choose ${EXPORTED - picked.length} more resource${EXPORTED - picked.length === 1 ? '' : 's'} to discard${chosen}`,
      ),
      then,
    )
  }

  let resources = state.resources
  for (const r of picked) {
    const token = cheapest({ ...state, resources }, faction, r)?.token
    if (token === undefined) throw new Error(`${faction} does not hold that much ${r}`)
    resources = move(resources, token, ResourceSlot.supply(r))
  }
  const exported = said({ ...state, resources }, `${faction} exported ${picked.join(', ')} to the Galactic Core`)
  return {
    state: advance(exported, faction, FOR_AN_EXPORT, 'exporting to the Galactic Core'),
    continue: C.then(Floor(faction, then)),
  }
}

/**
 * Broker Peace partway through: who has agreed, who has for a Favor to be returned, and who
 * refused.
 */
interface Brokering {
  readonly faction: FactionId
  readonly cluster: number
  readonly agreed: readonly FactionId[]
  readonly bought: readonly FactionId[]
  readonly refused: readonly FactionId[]
  readonly then: Action
}

/** An action's brokering, checked to be one that could go on now. */
function brokeringOf(state: GameState, action: Action, faction: FactionId): Brokering {
  const summit = summitOf(state)
  const cluster = action['cluster'] as number
  if (summit.stage !== 'negotiations' || summit.deal !== undefined || !brokerable(state).includes(cluster)) {
    throw new Error(`${faction} cannot Broker Peace in cluster ${cluster}`)
  }
  const { agreed = [], bought = [], refused = [] } = action as Partial<Brokering>
  return { faction, cluster, agreed, bought, refused, then: action['then'] as Action }
}

/** A Negotiation of `faction`'s is over, whatever came of it: the floor moves on, and nobody has passed. */
function floorMovesOn(state: GameState, faction: FactionId, then: Action, parties: readonly FactionId[] = []): RuleResult {
  // Whoever negotiates is not done, so there is always a floor after theirs.
  const { next, quiet } = floorAfter(state, faction, 0)!
  const onward = Floor(next, then)
  return {
    state: withSummit(state, { deal: undefined, quiet }),
    continue: C.then(parties.length === 0 ? onward : Settle(parties, onward)),
  }
}

/**
 * "Broker Peace: flip a Ceasefire token from War to Peace, with the consent of players who control
 * at least 2 systems in total in that cluster, including yourself. You may get the consent of
 * Rivals by returning 1 Favor of theirs."
 *
 * Done at once where those who agree control enough, the broker alone among them. Otherwise the
 * broker asks the others who control a system there, one at a time, or takes a Favor's consent. The
 * Favors go back as the cluster turns. It comes to nothing once those left could not make up the 2.
 */
export function performBroker(state: GameState, action: Action): RuleResult {
  const deal = brokeringOf(state, action, action['faction'] as FactionId)
  const { faction, cluster, agreed, bought, refused, then } = deal
  const willing = [faction, ...agreed, ...bought]
  if (controlledIn(state, willing, cluster) >= TO_BROKER) {
    const paid = bought.reduce((next, rival) => consentBought(next, faction, rival), state)
    const others = [...agreed, ...bought]
    const by = others.length === 0 ? '' : ` with ${others.join(' and ')}`
    return floorMovesOn(said(turnCluster(paid, cluster, 'peace'), `${faction} brokered Peace in cluster ${cluster}${by}`), faction, then)
  }

  const there = state.factions.filter((f) => !willing.includes(f) && controlledIn(state, [f], cluster) > 0)
  const options = there.flatMap((rival): Action[] => [
    ...(refused.includes(rival)
      ? []
      : [{ ...deal, type: 'campaign/summit-broker-ask', rival, label: `Ask ${rival} for their consent` }]),
    ...(favorsFrom(state, faction, rival) === 0
      ? []
      : [{ ...deal, type: 'campaign/summit-broker', bought: [...bought, rival], rival, label: `Return 1 Favor to ${rival} for their consent` }]),
  ])
  const within = controlledIn(state, [...willing, ...options.map((a) => a['rival'] as FactionId)], cluster)
  const asked = agreed.length + refused.length > 0
  if (within < TO_BROKER) {
    const failed = said(state, `${faction} could not broker Peace in cluster ${cluster}`)
    return asked ? floorMovesOn(failed, faction, then) : { state: failed, continue: C.then(Floor(faction, then)) }
  }
  const has = controlledIn(state, willing, cluster)
  return put(
    state,
    C.ask(
      faction,
      [...options, { type: 'campaign/summit-broker-drop', faction, cluster, asked, then, label: asked ? 'Give up' : 'Back' }],
      `Broker Peace in cluster ${cluster}: it takes the consent of players who control ${TO_BROKER} of its systems, and you have ${has}`,
    ),
    then,
  )
}

/** One of the others who control a system there, asked. */
export function performBrokerAsk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const { cluster, agreed, bought, refused, then } = brokeringOf(state, action, faction)
  if (rival === faction || refused.includes(rival) || controlledIn(state, [rival], cluster) === 0) {
    throw new Error(`${faction} cannot ask ${rival} to agree to Peace in cluster ${cluster}`)
  }
  const answer = { faction: rival, broker: faction, cluster, agreed, bought, refused, then }
  return put(
    said(state, `${faction} asked ${rival} to agree to Peace in cluster ${cluster}`),
    C.ask(
      rival,
      [
        { type: 'campaign/summit-broker-answer', ...answer, consents: true, label: 'Consent' },
        { type: 'campaign/summit-broker-answer', ...answer, consents: false, label: 'Refuse your consent' },
      ],
      `The Summit: ${faction} would broker Peace in cluster ${cluster}, and asks for your consent`,
    ),
    then,
  )
}

/** And their answer, by which the broker goes on. */
export function performBrokerAnswer(state: GameState, action: Action): RuleResult {
  const rival = action['faction'] as FactionId
  const { faction, ...rest } = brokeringOf(state, action, action['broker'] as FactionId)
  const { agreed, refused } = rest
  const consents = action['consents'] === true
  const next = consents ? { agreed: [...agreed, rival] } : { refused: [...refused, rival] }
  return {
    state: said(state, consents ? `${rival} consented` : `${rival} refused their consent`),
    continue: C.then({ type: 'campaign/summit-broker', faction, ...rest, ...next }),
  }
}

/**
 * The broker gives it up: the floor stays with them if they had asked nobody, as a deal not
 * offered.
 */
export function performBrokerDrop(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { cluster, then } = brokeringOf(state, action, faction)
  if (action['asked'] !== true) return { state, continue: C.then(Floor(faction, then)) }
  return floorMovesOn(said(state, `${faction} gave up brokering Peace in cluster ${cluster}`), faction, then)
}

/** "If no one starts negotiating, the Summit ends": once every player has passed in a row. */
export function performPass(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const floor = floorAfter(state, faction, summitOf(state).quiet + 1)
  if (floor === undefined) {
    return { state: withCampaignState(said(state, 'The Summit ended'), { summit: undefined }), continue: C.then(then) }
  }
  return { state: withSummit(state, { quiet: floor.quiet }), continue: C.then(Floor(floor.next, then)) }
}

/**
 * The question being asked as `faction` says something of their own, checked to be one they may
 * answer: `early` with another player's, before the floor has reached them.
 */
function askedWith(state: GameState, faction: FactionId): { asking: Ask; early: boolean } {
  const { asking, heard = [] } = summitOf(state)
  if (asking === undefined) throw new Error('the Negotiations have not opened')
  return { asking, early: asking.faction !== faction && !heard.includes(faction) }
}

/** A player has nothing more to offer, and passes for the rest of the Summit: now, if it is their floor. */
export function performDone(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { asking, early } = askedWith(state, faction)
  if (!early && !(asking.faction === faction && asking.actions.some((a) => a.type === action.type))) {
    throw new Error(`${faction} is not asked whether they are done`)
  }
  const { done = [], heard = [] } = summitOf(state)
  const next = withSummit(said(state, `${faction} is done with the Summit`), {
    done: [...done, faction],
    heard: [...new Set([...heard, faction])],
  })
  return early ? put(next, asking, action['then'] as Action) : performPass(next, action)
}

/** A player whom the floor has yet to reach waits for it. */
export function performStay(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const { asking, early } = askedWith(state, faction)
  if (!early) throw new Error(`${faction} is not asked whether they stay in`)
  return put(withSummit(state, { heard: [...(summitOf(state).heard ?? []), faction] }), asking, action['then'] as Action)
}

export function performDeal(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['with'] as FactionId
  if (rival === faction || !state.factions.includes(rival)) throw new Error(`${faction} cannot deal with ${String(rival)}`)
  if (summitOf(state).deal !== undefined) throw new Error('a deal is already on the table')
  const next = withSummit(state, { deal: { by: faction, with: [rival], items: [] } })
  return { state: next, continue: C.then(Compose(faction, action['then'] as Action)) }
}

/** Whether `rival` may be left out of `deal`: they have no action in it, and another is in it. */
const mayLeaveOut = (state: GameState, deal: Deal, rival: FactionId): boolean =>
  deal.with.length > 1 && deal.with.includes(rival) && !partiesTo(state, deal).includes(rival)

/**
 * The deal as it stands, and what may be added to it: every Negotiation action any of its players
 * could take, aimed at another of them, once the ones already in it have been; and any other
 * player. It may be offered once it owes no piece; until then the question says which.
 */
export function performCompose(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const deal = draftOf(state, faction)
  const reached = holds(state, deal.items)
  if (reached === undefined) throw new Error('the deal on the table cannot be carried out')
  const players = [deal.by, ...deal.with]
  const options: Action[] = []

  if (deal.items.length < DEAL_LIMIT) {
    const { owed, moved } = reached
    for (const from of players) {
      for (const to of players) {
        for (const item of toOffer(reached.state, itemsFrom(reached.state, from, to, owed, moved))) {
          options.push({ type: 'campaign/summit-add', faction, item, then, label: describe(state, item) })
        }
      }
    }
    for (const rival of rivalsOf(state, deal).filter((f) => !deal.with.includes(f))) {
      options.push({ type: 'campaign/summit-bring', faction, rival, then, label: `Bring ${rival} into the deal` })
    }
  }
  // Any one action may be taken back, unless a later one needs it: a Favor promised and then
  // returned in the same deal cannot lose the promise and keep the return.
  deal.items.forEach((item, index) => {
    if (holds(state, without(deal.items, index)) === undefined) return
    options.push({ type: 'campaign/summit-unadd', faction, index, then, label: `Take back: ${describe(state, item)}` })
  })
  for (const rival of deal.with.filter((f) => mayLeaveOut(state, deal, f))) {
    options.push({ type: 'campaign/summit-leave-out', faction, rival, then, label: `Leave ${rival} out of the deal` })
  }
  if (deal.items.length > 0 && reached.owed.length === 0) {
    options.push({ type: 'campaign/summit-propose', faction, then, label: `Offer the deal to ${list(partiesTo(state, deal))}` })
  }
  options.push({ type: 'campaign/summit-drop', faction, then, label: 'Offer nothing' })
  const short = reached.owed.length === 0 ? '' : `. It can be offered once ${owedWords(reached.owed)} back in supply`
  return put(state, C.ask(faction, options, `The Summit: a deal with ${list(deal.with)}${short}`), then)
}

/** "You may agree with any players": another is brought into the deal being drawn up. */
export function performBring(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const deal = draftOf(state, faction)
  if (!rivalsOf(state, deal).includes(rival) || deal.with.includes(rival) || deal.items.length >= DEAL_LIMIT) {
    throw new Error(`${String(rival)} cannot be brought into the deal`)
  }
  const next = withSummit(state, { deal: { ...deal, with: [...deal.with, rival] } })
  return { state: next, continue: C.then(Compose(faction, action['then'] as Action)) }
}

/** And one who has no part in it is left out again. */
export function performLeaveOut(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const deal = draftOf(state, faction)
  if (!mayLeaveOut(state, deal, rival)) throw new Error(`${String(rival)} cannot be left out of the deal`)
  const next = withSummit(state, { deal: { ...deal, with: deal.with.filter((f) => f !== rival) } })
  return { state: next, continue: C.then(Compose(faction, action['then'] as Action)) }
}

export function performAdd(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const item = action['item'] as SummitItem
  const deal = draftOf(state, faction)
  const between = [item.from, item.to].every((f) => f === deal.by || deal.with.includes(f))
  const reached = holds(state, deal.items)
  if (!between || deal.items.length >= DEAL_LIMIT || reached === undefined || !mayAdd(reached, item)) {
    throw new Error(`the deal cannot hold: ${describe(state, item)}`)
  }
  const next = withSummit(state, { deal: { ...deal, items: [...deal.items, item] } })
  return { state: next, continue: C.then(Compose(faction, action['then'] as Action)) }
}

/** One action is taken out of the deal. What is left must still be a deal its actions can be added to in order. */
export function performUnadd(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const index = action['index'] as number
  const deal = draftOf(state, faction)
  if (!Number.isInteger(index) || deal.items[index] === undefined || holds(state, without(deal.items, index)) === undefined) {
    throw new Error(`the deal cannot lose action ${String(index)}`)
  }
  const next = withSummit(state, { deal: { ...deal, items: without(deal.items, index) } })
  return { state: next, continue: C.then(Compose(faction, action['then'] as Action)) }
}

/** The deal is given up before it is offered. The floor stays where it was, and nobody has passed. */
export function performDrop(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  draftOf(state, faction)
  return { state: withSummit(state, { deal: undefined }), continue: C.then(Floor(faction, action['then'] as Action)) }
}

/**
 * "To take a Negotiation action, you need the consent of the affected Rival." So the deal is put to
 * each rival with a part in it, and then to anyone else whose consent it needs. One brought in and
 * given no part is no longer in it.
 */
export function performPropose(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const draft = draftOf(state, faction)
  const parties = partiesTo(state, draft)
  const deal = { ...draft, with: draft.with.filter((f) => parties.includes(f)) }
  if (deal.items.length === 0) throw new Error('the deal is empty')
  const reached = holds(state, deal.items)
  if (reached === undefined || reached.owed.length > 0) throw new Error('the deal cannot be carried out as it stands')
  const lines = [`${faction} offered ${list(parties)} a deal:`, ...deal.items.map((item) => `  ${describe(state, item)}`)]
  return askNext(said(state, ...lines), deal, [...parties, ...consentsOf(state, deal)], action['then'] as Action)
}

/** A rival takes the deal. The next is asked, or it is carried out. */
export function performAccept(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const deal = dealPutTo(state, faction)
  const accepted = said(state, `${faction} accepted ${deal.by}'s deal`)
  return askNext(accepted, deal, deal.waiting.slice(1), action['then'] as Action)
}

/**
 * Ask the first of `waiting` for their answer to `deal`, or carry it out with nobody left to ask. A
 * party to it accepts or refuses it, and anyone else is asked for their consent.
 */
function askNext(state: GameState, deal: Deal, waiting: readonly FactionId[], then: Action): RuleResult {
  const [faction] = waiting
  if (faction === undefined) return carryOutDeal(state, deal, then)
  const parties = partiesTo(state, deal)
  const next = withSummit(state, { deal: { ...deal, waiting } })
  if (parties.includes(faction)) {
    // A player who wants a deal different refuses it and offers their own, so one who is done may.
    const back: Action[] = (summitOf(state).done ?? []).includes(faction)
      ? [{ type: 'campaign/summit-refuse', faction, rejoin: true, then, label: 'Refuse it and rejoin' }]
      : []
    return put(
      next,
      C.ask(
        faction,
        [
          { type: 'campaign/summit-accept', faction, then, label: 'Accept the deal' },
          { type: 'campaign/summit-refuse', faction, then, label: 'Refuse it' },
          ...back,
        ],
        `The Summit: ${deal.by} offers ${list(['you', ...parties.filter((f) => f !== faction)])} a deal`,
      ),
      then,
    )
  }
  return put(
    next,
    C.ask(
      faction,
      [
        { type: 'campaign/summit-consent', faction, then, label: 'Consent to the deal' },
        { type: 'campaign/summit-withhold', faction, then, label: 'Refuse your consent' },
      ],
      `The Summit: ${list([deal.by, ...parties])} have a deal that needs your consent`,
    ),
    then,
  )
}

/** The deal on the table, checked to be waiting for `faction`'s consent, who is no party to it. */
function dealWaitingOn(state: GameState, faction: FactionId): OfferedDeal {
  const { deal } = summitOf(state)
  if (deal?.waiting?.[0] !== faction || partiesTo(state, deal).includes(faction)) {
    throw new Error(`no deal is waiting for ${faction}'s consent`)
  }
  return { ...deal, waiting: deal.waiting }
}

/** A consent the deal needs, given: the next is asked for, or the deal is carried out. */
export function performConsent(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const deal = dealWaitingOn(state, faction)
  const next = said(state, `${faction} consented to ${deal.by}'s deal with ${list(partiesTo(state, deal))}`)
  return askNext(next, deal, deal.waiting.slice(1), action['then'] as Action)
}

/** And refused: the deal is over, as it is when a rival refuses it. */
export function performWithhold(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const deal = dealWaitingOn(state, faction)
  const refused = said(state, `${faction} refused their consent to ${deal.by}'s deal with ${list(partiesTo(state, deal))}`)
  return floorMovesOn(refused, deal.by, action['then'] as Action)
}

/**
 * The deal is taken: every action in it, in order, each owed piece placed as soon as one is back
 * in supply, and then its players see to their slots.
 */
function carryOutDeal(state: GameState, deal: Deal, then: Action): RuleResult {
  let reached: Reached = { state, owed: [] }
  for (const item of deal.items) {
    if (!mayAdd(reached, item)) throw new Error(`the deal can no longer be carried out: ${describe(reached.state, item)}`)
    reached = takeItem(reached, item)
    reached = { ...reached, state: noteGift(reached.state, item) }
  }
  if (reached.owed.length > 0) throw new Error('the deal can no longer be carried out: a piece is still owed')
  const settled = reached.moved === undefined ? reached.state : afterLore(reached.state)
  return floorMovesOn(settled, deal.by, then, [deal.by, ...partiesTo(state, deal)])
}

/** A rival refuses it, which ends it for them all. One who was done may come back in with that. */
export function performRefuse(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const deal = dealPutTo(state, faction)
  const refused = said(state, `${faction} refused ${deal.by}'s deal`)
  const next =
    action['rejoin'] === true
      ? withSummit(said(refused, `${faction} is back in the Summit`), {
          done: (summitOf(state).done ?? []).filter((f) => f !== faction),
        })
      : refused
  return floorMovesOn(next, deal.by, action['then'] as Action)
}

/**
 * After pieces have changed hands, each player in turn sees to their resource slots: a resource
 * given to a player with no open slot waits for one, and a player who ceded a city may hold
 * more than their slots now take. "You must discard resources you cannot hold."
 */
export function performSettle(state: GameState, action: Action): RuleResult {
  const [faction, ...rest] = action['factions'] as readonly FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }
  return { state, continue: overflowThen(state, faction, Settle(rest, then)) }
}
