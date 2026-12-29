/**
 * The Prelude — spending resources after playing your card, before spending its pips.
 *
 * From the player board: "You may spend any resources in your turn's Prelude, after playing
 * an action card but before spending any of its pips. Outraged resources cannot be spent for
 * their Prelude action."
 *
 * Transcribed from haunt-roll-fail `arcs/game-common.scala:1632-1775` (`PreludeActionAction`),
 * which builds one menu entry per (held token x action it buys). This module is just the
 * table and the eligibility rules — the turn flow lives in `rules/turn.ts`.
 *
 * The grants are **not** the suit→action map, which is the tempting shortcut:
 *
 *   Material  Build, Repair      (happens to equal SUIT_ACTIONS.Construction)
 *   Fuel      Move               (Mobilization also buys Influence; Fuel does not)
 *   Relic     Secure
 *   Weapon    buys no action — it adds a Battle *option* to a non-Aggression card
 *   Psionic   whatever the LEAD card's suit buys — this one really is SUIT_ACTIONS
 *
 * Psionic keys off the lead card, not the card you played. A follower who pivoted into
 * another suit still copies the lead. HRF reads `factions.first.displayed.suit`, the
 * initiative holder's played card; we carry the same thing as `state.lead.suit`.
 */

import type { Action } from './action.js'
import { SUIT_ACTIONS, isSuitCard, parseCardId } from './cards.js'
import type { StandardAction, Suit } from './cards.js'
import { CardLocation, Location, parseFigureId } from './ids.js'
import type { FactionId } from './ids.js'
import {
  ARMS_INTEREST,
  CARTELS,
  ELDER_BROKER,
  FARSEERS,
  GATEKEEPERS,
  HUNTER_SQUADS,
  LESSER_REGENT,
  MINING_INTEREST,
  RELIC_FENCE,
  ROGUE_ADMIRALS,
  SHIPPING_INTEREST,
  SHIP_PLACERS,
  SILVER_TONGUES,
  SWORN_GUARDIANS,
  SYCOPHANTS,
  UNION_SUITS,
  courtCard,
  hasGuild,
  heldCard,
  isProtected,
  loyalSuits,
  rulesOf,
  securedCards,
} from './court.js'
import { LORE_CLEARS_OUTRAGE, hasLore, loreCard } from './lore.js'
import { canSpendForPrelude, isOutraged } from './outrage.js'
import { citiesInReserve, guildCardKept, keepersTrustBars, rules, slotsOf } from './control.js'
import { heldTokens, openSlots, parseResourceToken, slotCapacity, supplyOf } from './resources.js'
import type { Resource } from './resources.js'
import type { GameState } from './state.js'
import { contentsOf } from './tracker.js'

/**
 * Entry into the Prelude, and so into the whole rest of the turn.
 *
 * It lives here rather than in `rules/turn.ts` because **both** the turn module (after a
 * follower's seize check) and the ambitions module (after the lead player declares or
 * declines) have to hand off to it, and a constructor in either would make those two modules
 * import each other. `ambitions.ts` previously kept its own copy of turn.ts's `turn/pips`
 * shape for exactly that reason, and that duplicate is what silently skipped this phase for
 * the lead player when it was first wired up.
 */
export const Prelude = (faction: FactionId, suit: Suit, pips: number): Action => ({
  type: 'turn/prelude',
  faction,
  suit,
  pips,
})

/** Actions each resource buys directly. Psionic and Weapon are special — see below. */
const DIRECT: Readonly<Record<Resource, readonly StandardAction[]>> = {
  Material: ['Build', 'Repair'],
  Fuel: ['Move'],
  Weapon: [],
  Relic: ['Secure'],
  Psionic: [],
}

/** What spending one token of `resource` can buy, given the suit of the lead card. */
export function preludeGrants(resource: Resource, leadSuit: Suit): readonly StandardAction[] {
  return resource === 'Psionic' ? (SUIT_ACTIONS[leadSuit] ?? []) : DIRECT[resource]
}

/**
 * Prelude abilities printed on secured Guild cards ("You may discard this to …",
 * `game-common.scala:1863-1877`). Unlike the alt actions, these cost the **card**, not a
 * resource — the card goes to the court discard when used.
 */
export type GuildPrelude =
  /** Relic Fence: spend any resource to gain a Relic. */
  | { kind: 'relic-fence'; card: string; spend: Resource }
  /**
   * Silver Tongues: steal a resource, or a guild card, from a rival. A resource from the rival's
   * slots is named by its type. One a mode keeps outside them (`RuleHooks.alsoStealable`) is
   * named by its `token`, with `from` saying where it is.
   */
  | { kind: 'silver-tongues-resource'; card: string; rival: FactionId; resource: Resource; token?: string; from?: string }
  | { kind: 'silver-tongues-card'; card: string; rival: FactionId; stolen: string }
  /** Farseers: discard your hand and draw the same number again. */
  | { kind: 'farseers'; card: string }
  /** Mining / Shipping Interest: fill every open slot with one resource type. */
  | { kind: 'fill-slots'; card: string; resource: Resource }
  /** A Cartel: steal its one resource from a rival, named as Silver Tongues' is. */
  | { kind: 'cartel'; card: string; rival: FactionId; resource: Resource; token?: string; from?: string }
  /** The four Unions: take a card of their suit out of a played pile. */
  | { kind: 'take-played'; card: string; taken: string; from: FactionId }
  /** Gatekeepers: a ship at every gate. */
  | { kind: 'gates'; card: string }
  /**
   * Prison Wardens / Skirmishers / Court Enforcers / Loyal Marines, and the campaign's Sycophants
   * and Hunter Squads: 3 ships in a ruled system.
   */
  | { kind: 'ships'; card: string }
  /** Elder Broker: one Material, one Fuel, one Weapon. */
  | { kind: 'gain-three'; card: string }
  /** A card from `DISCARD_TO_ACT` discarded for nothing, when what it does is not on offer. */
  | { kind: 'discard-card'; card: string }

/**
 * The cards whose Prelude places three ships in a system you rule: the base game's four, and the
 * campaign's Sycophants and Hunter Squads, whose Preludes read the same.
 */
const PLACES_SHIPS: readonly string[] = [...SHIP_PLACERS, SYCOPHANTS, HUNTER_SQUADS]

/**
 * Guild cards whose Prelude reads "You may discard this to …". The official FAQ rules (on Silver
 * Tongues, Lattice Spies and the Cartels) that "any card that says you can discard it to do
 * something else can simply be discarded". So each is offered as a plain discard where its own
 * action is not on offer: Silver Tongues with nothing to steal, an Interest with no open slot, a
 * Cartel with nobody to take from, a ship placer with no ship to place or nowhere to place it.
 * Farseers and Elder Broker are always on offer. The Unions "place this card", so they are not
 * among them, and Relic Fence pays with a resource and is never discarded.
 *
 * The campaign's Lesser Regent declares an ambition, and Rogue Admirals places Imperial ships,
 * which the mode offers (`preludeExtras`). Their plain discard is for when that is not on offer,
 * and the Prelude drops it while the mode offers the card (`turn.ts`).
 */
const DISCARD_TO_ACT: readonly string[] = [
  SILVER_TONGUES,
  MINING_INTEREST,
  SHIPPING_INTEREST,
  ARMS_INTEREST,
  ...CARTELS.map(([cartel]) => cartel),
  GATEKEEPERS,
  ...PLACES_SHIPS,
  LESSER_REGENT,
  ROGUE_ADMIRALS,
]

export type PreludeOffer =
  /**
   * Spend `resource` to take `action` once, for free. `via` is set when the resource buys this
   * action only because a Loyal guild card lets it be spent **as** another type — "You may
   * spend any resources as Relics" (Loyal Keepers) turns a Psionic into a Secure — so the
   * surfaces can name the card doing the work rather than present a baffling spend.
   */
  | {
      kind: 'action'
      resource: Resource
      action: StandardAction
      via?: { as: Resource; card: string }
    }
  /**
   * Spend `resource` so this turn's card can Battle even though its suit cannot. Normally
   * that resource is a Weapon, but Loyal Marines lets any held resource buy it — so the
   * offer carries the token actually spent rather than assuming one.
   */
  | { kind: 'battle-option'; resource: Resource }
  /** Spend a token for nothing, to free the slot. */
  | { kind: 'discard'; resource: Resource }

/**
 * Distinct resource types the faction can actually spend: their usable slots, and what a mode
 * keeps for them outside the slots to spend as their own (`RuleHooks.alsoSpendable`).
 */
export function spendable(state: GameState, faction: FactionId): Resource[] {
  const capacity = slotsOf(state, faction)
  const held = [...heldTokens(state.resources, capacity), ...(state.hooks.alsoSpendable?.(state, faction) ?? [])].map(
    (id) => parseResourceToken(id).resource,
  )
  return [...new Set(held)]
}

/** A resource `thief` may steal: by its type from the rival's slots, or by its token from `from`. */
export interface StealableResource {
  readonly resource: Resource
  readonly token?: string
  readonly from?: string
}

/**
 * What `thief` may steal of `rival`'s resources: one of each type they could spend, and one of each
 * in each place a mode keeps resources outside the slots (`RuleHooks.alsoStealable`). Sworn
 * Guardians keeps all of them, and Keeper's Trust those of a type the thief has.
 */
export function stealableResources(state: GameState, thief: FactionId, rival: FactionId): StealableResource[] {
  if (hasGuild(state, rival, SWORN_GUARDIANS)) return []
  const out: StealableResource[] = spendable(state, rival)
    .filter((resource) => !keepersTrustBars(state, rival, thief, resource))
    .map((resource) => ({ resource }))
  const seen = new Set<string>()
  for (const { token, from } of state.hooks.alsoStealable?.(state, rival) ?? []) {
    const { resource } = parseResourceToken(token)
    if (seen.has(`${from}|${resource}`) || keepersTrustBars(state, rival, thief, resource)) continue
    seen.add(`${from}|${resource}`)
    out.push({ resource, token, from })
  }
  return out
}

/**
 * The rules version from which a Cartel and an Interest steal as Silver Tongues does, from the
 * places a mode keeps resources outside the slots too (`RuleHooks.alsoStealable`). Under 62 they
 * took from the slots alone. A game begun then keeps that, so its journal replays
 * (`RULES_VERSION`).
 */
export const CARDS_STEAL_FROZEN_FROM = 63

/** What a Cartel or an Interest of `thief`'s may steal of the one resource it names, by rival. */
export function stealableOf(
  state: GameState,
  thief: FactionId,
  resource: Resource,
): (StealableResource & { readonly rival: FactionId })[] {
  return state.factions
    .filter((rival) => rival !== thief)
    .flatMap((rival) =>
      stealableResources(state, thief, rival)
        .filter((o) => o.resource === resource && (o.token === undefined || state.rulesVersion >= CARDS_STEAL_FROZEN_FROM))
        .map((o) => ({ rival, ...o })),
    )
}

/**
 * Everything on offer this Prelude.
 *
 * `playedSuit` is the suit this faction is acting in (a pivot changes it); `leadSuit` is the
 * lead card's suit, which is what Psionic copies.
 */
export function preludeOffers(
  state: GameState,
  faction: FactionId,
  playedSuit: Suit,
  leadSuit: Suit,
): PreludeOffer[] {
  const offers: PreludeOffer[] = []
  const held = spendable(state, faction)
  const loyal = loyalSuits(state, faction)

  for (const resource of held) {
    // HRF writes every one of these conditions as
    //   (r.is(X) && !outraged(X)) || f.hasGuild(LoyalX)
    // so a Loyal guild does two things at once: it lets *any* resource buy that suit's
    // action, and it ignores outrage on that suit. Both fall out of unioning the grants.
    const direct = new Set<StandardAction>()
    if (canSpendForPrelude(state, faction, resource)) {
      for (const a of preludeGrants(resource, leadSuit)) direct.add(a)
    }
    // Loyal grants, remembered by the card that gives them, so the offer can say so. A resource
    // spent as its own type is never "via" anything — the card's "ignore Outrage when spending
    // X for its Prelude action" clause just lands it back in the direct set.
    const viaLoyal = new Map<StandardAction, { as: Resource; card: string }>()
    for (const card of securedCards(state, faction)) {
      const info = courtCard(card)
      if (info.loyal !== true || info.suit === undefined) continue
      for (const a of preludeGrants(info.suit, leadSuit)) {
        if (info.suit === resource) direct.add(a)
        else if (!direct.has(a) && !viaLoyal.has(a)) viaLoyal.set(a, { as: info.suit, card })
      }
    }
    for (const action of direct) viaLoyal.delete(action)
    for (const action of direct) offers.push({ kind: 'action', resource, action })
    for (const [action, via] of viaLoyal) offers.push({ kind: 'action', resource, action, via })
  }

  // A Weapon adds Battle to a card that could not otherwise battle. Aggression already can,
  // and the option cannot be bought twice (`.!(f.anyBattle)`, game-common.scala:1738).
  // One offer per resource that could pay for it, since Loyal Marines widens that to any.
  if (playedSuit !== 'Aggression' && !state.anyBattle) {
    for (const resource of held) {
      const pays =
        (resource === 'Weapon' && canSpendForPrelude(state, faction, 'Weapon')) ||
        loyal.includes('Weapon')
      if (pays) offers.push({ kind: 'battle-option', resource })
    }
  }

  for (const resource of held) offers.push({ kind: 'discard', resource })

  return offers
}

/**
 * What the faction's secured Guild cards offer this Prelude.
 *
 * Each is once-only because using it discards the card, so no `usedThisTurn` bookkeeping is
 * needed — that is only for abilities that leave the card in play (Galactic Bards).
 */
/** A lore card's Prelude ability: which card, and what discarding it does. */
export interface LorePrelude {
  card: string
  clears: readonly Resource[]
  label: string
}

/**
 * Lore Prelude abilities on offer.
 *
 * Only the five outrage-clearing cards today. Offered **only when there is outrage to clear** —
 * "you may discard this to clear your Weapon Outrage" is not a choice worth showing to someone
 * who is not outraged, and discarding a live card for nothing is a trap rather than an option.
 */
export function lorePreludes(state: GameState, faction: FactionId): LorePrelude[] {
  const out: LorePrelude[] = []
  for (const [card, clears] of Object.entries(LORE_CLEARS_OUTRAGE)) {
    if (!hasLore(state, faction, card)) continue
    const bites = clears.filter((r) => isOutraged(state, faction, r))
    if (bites.length === 0) continue
    out.push({
      card,
      clears,
      label: `${loreCard(card).name} — clear your ${bites.join(' and ')} outrage`,
    })
  }
  return out
}

export function guildPreludes(state: GameState, faction: FactionId): GuildPrelude[] {
  // A mode may close a faction's Guild cards' actions (`RuleHooks.mayUseGuildActions`).
  if (state.hooks.mayUseGuildActions?.(state, faction) === false) return []
  const out: GuildPrelude[] = []
  // The card held for each card's rules: the card itself or a printing of it (docs/27 section
  // 2.3). An offer names the held card, as it is the one spent.
  const held = (card: string): string | undefined => heldCard(state, faction, card)
  const mine = spendable(state, faction)

  // Relic Fence — trade any resource for a Relic, if one is left in the supply.
  /*
   * Relic Fence (bc24): "Once per turn, you may discard 1 resource to gain 1 Relic." Unlike the
   * other Prelude abilities the card itself is NOT the cost — it stays secured and works every
   * turn, limited by `usedThisTurn` (docs/20 A4; the audit found it wrongly burning itself). The
   * limit is each card's: a campaign has up to three printings of it, and one player may hold two.
   */
  if (supplyOf(state.resources, 'Relic').length > 0) {
    for (const fence of securedCards(state, faction)) {
      if (rulesOf(fence) !== RELIC_FENCE || state.usedThisTurn.includes(fence)) continue
      for (const spend of mine) out.push({ kind: 'relic-fence', card: fence, spend })
    }
  }

  /*
   * Silver Tongues — steal a resource or a guild card from a rival. Sworn Guardians blocks the
   * resources and every OTHER guild card, but Sworn Guardians itself is stealable — "Rivals
   * cannot steal your resources and other Guild cards. If this card is stolen, bury it." — and
   * the thief gets a buried card, not a kept one (docs/20 B2). A protected card is never offered
   * (`isProtected`). The rival's Keeper's Trust keeps back the resources of a type the thief has,
   * and their Keeper's Solidarity the cards of a suit they have, as on a raid
   * (`game-guilds.scala:89,101`). So does the campaign's Honor Guard their Weapon cards
   * (`guildCardKept`).
   */
  const tongues = held(SILVER_TONGUES)
  if (tongues !== undefined) {
    for (const rival of state.factions) {
      if (rival === faction) continue
      const guardians = heldCard(state, rival, SWORN_GUARDIANS)
      if (guardians !== undefined) {
        if (!guildCardKept(state, rival, guardians)) {
          out.push({ kind: 'silver-tongues-card', card: tongues, rival, stolen: guardians })
        }
        continue
      }
      for (const taking of stealableResources(state, faction, rival)) {
        out.push({ kind: 'silver-tongues-resource', card: tongues, rival, ...taking })
      }
      for (const stolen of securedCards(state, rival)) {
        if (isProtected(stolen) || guildCardKept(state, rival, stolen)) continue
        out.push({ kind: 'silver-tongues-card', card: tongues, rival, stolen })
      }
    }
  }

  // Farseers — throw your hand back and draw as many again.
  const farseers = held(FARSEERS)
  if (farseers !== undefined) out.push({ kind: 'farseers', card: farseers })

  // Mining / Shipping / Arms Interest — top every open slot up with one resource.
  for (const [interest, resource] of [
    [MINING_INTEREST, 'Material'],
    [SHIPPING_INTEREST, 'Fuel'],
    [ARMS_INTEREST, 'Weapon'],
  ] as const) {
    const card = held(interest)
    if (card !== undefined && openSlots(state.resources, slotsOf(state, faction)).length > 0) {
      out.push({ kind: 'fill-slots', card, resource })
    }
  }

  /*
   * The Cartels (`CARTELS`) take that resource off a rival. Sworn Guardians blocks it, and so
   * does the rival's Keeper's Trust whenever the thief has that resource. The holder has the
   * supply on the Cartel (the official FAQ, `hasResource`), so Keeper's Trust bars a Cartel's steal
   * until that supply is empty and the holder has none of it in their slots.
   */
  for (const [cartel, resource] of CARTELS) {
    const card = held(cartel)
    if (card === undefined) continue
    for (const taking of stealableOf(state, faction, resource)) out.push({ kind: 'cartel', card, ...taking })
  }

  // The Unions — take a played card of their suit out of the round.
  /*
   * The Unions: "You may place this card next to a **face-up** played X card." Face-up is the
   * lead, a Surpass or a Pivot — a Copy is "played face down" (5.2.2) and cannot be taken, so
   * the offer reads `roundPlays` rather than the played pile alone (docs/22). The pile itself
   * now holds only this round's cards, since 5.4.1 discards it every round end.
   */
  for (const [union, suit] of Object.entries(UNION_SUITS)) {
    const card = held(union)
    if (card === undefined) continue
    for (const from of state.factions) {
      for (const played of contentsOf(state.cards, CardLocation.played(from))) {
        if (!isSuitCard(played) || parseCardId(played).suit !== suit) continue
        const play = state.roundPlays.find((p) => p.cardId === played && p.faction === from)
        if (play === undefined || play.kind === 'copy') continue
        out.push({ kind: 'take-played', card, taken: played, from })
      }
    }
  }

  // Gatekeepers — a ship at every gate.
  const gatekeepers = held(GATEKEEPERS)
  if (gatekeepers !== undefined && shipsInReserve(state, faction) > 0) {
    out.push({ kind: 'gates', card: gatekeepers })
  }

  /*
   * Three ships into one system you control. One offer per card, not per card × system — the
   * system is a spot on the map, so it is asked there once the ability is chosen (the docs/20 B3
   * pattern), and the pane list no longer multiplies by however many systems you rule.
   */
  for (const placer of PLACES_SHIPS) {
    const card = held(placer)
    if (card === undefined || shipsInReserve(state, faction) === 0) continue
    if (state.board.systems.some((s) => rules(state, faction, s))) out.push({ kind: 'ships', card })
  }

  // Elder Broker — one each of Material, Fuel and Weapon.
  const broker = held(ELDER_BROKER)
  if (broker !== undefined) out.push({ kind: 'gain-three', card: broker })

  // A card that discards itself to act may be discarded for nothing (`DISCARD_TO_ACT`).
  for (const discards of DISCARD_TO_ACT) {
    const card = held(discards)
    if (card !== undefined && !out.some((o) => o.card === card)) out.push({ kind: 'discard-card', card })
  }

  return out
}

function shipsInReserve(state: GameState, faction: FactionId): number {
  return contentsOf(state.figures, Location.reserve(faction)).filter(
    (id) => parseFigureId(id).piece === 'Ship',
  ).length
}
