/**
 * System control and presence, from haunt-roll-fail/arcs/game.scala:765-773, 1445.
 *
 * Base game: a faction's rule value in a system is its (undamaged) ship count; a faction
 * rules a system when its rule value strictly exceeds every other color's. Presence is
 * simply having any piece there. Free building slots are the planet's slot count minus the
 * buildings already there.
 *
 * Damage, flagship and the campaign's regent/Empire rules are deferred — noted at each
 * function.
 */

import { TWISTED_PASSAGE, connected, system as systemInfo } from './board.js'
import type { BoardVariant } from './board.js'
import { Location, parseFigureId } from './ids.js'
import type { ColorId, FactionId, FigureId, LocationId, Piece, SystemId } from './ids.js'
import { CARTELS, HONOR_GUARD, courtCard, hasGuild } from './court.js'
import { ANCIENT_HOLDINGS, GATE_STATIONS, KEEPERS_SOLIDARITY, KEEPERS_TRUST, hasLore, loreActive } from './lore.js'
import { RESOURCES, ResourceSlot, countResource, slotCapacity, supplyOf, usableSlots } from './resources.js'
import type { Resource } from './resources.js'
import type { GameState } from './state.js'
import { contentsOf } from './tracker.js'

function figuresAt(state: GameState, s: SystemId) {
  return contentsOf(state.figures, Location.system(s)).map(parseFigureId)
}

export function piecesOf(state: GameState, color: ColorId, s: SystemId, piece: Piece): number {
  return figuresAt(state, s).filter((f) => f.color === color && f.piece === piece).length
}

export function present(state: GameState, color: ColorId, s: SystemId): boolean {
  return figuresAt(state, s).some((f) => f.color === color)
}

/**
 * What a colour is worth toward ruling a system: its **fresh ships**, and nothing else.
 *
 * "You control a system and its contents if you have more fresh ships there than each Rival."
 * Damaged ships do not count — a tipped ship holds nothing. Nor do buildings: a city gives you no
 * claim on the space around it, which is why a fleet can sit on top of someone's world and tax it.
 *
 * This was previously a plain ship count, damaged ones included, which let a wrecked fleet keep
 * ruling. It matters widely because ruling gates taxing (yours and rivals'), building, gate
 * builds, the Gate Ports toll, the catapult and Tool Priests. HRF is the same expression,
 * `l.diff(damaged).count(Ship)` (game.scala:943), minus the campaign flagship bonus.
 */
export function ruleValue(state: GameState, color: ColorId, s: SystemId): number {
  const hooked = state.hooks.ruleValue?.(state, color, s)
  if (hooked !== undefined) return hooked
  return contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship' && !state.damaged.includes(id)
  }).length
}

/** What a mode counts as fresh ships of `color`'s in `s` beside its ships (`RuleHooks.alsoShips`). */
export function alsoShips(state: GameState, color: ColorId, s: SystemId): readonly FigureId[] {
  return state.hooks.alsoShips?.(state, color, s) ?? []
}

/** The buildings a mode counts as `color`'s in `s` beside those that stand there (`RuleHooks.alsoBuildings`). */
export function alsoBuildings(state: GameState, color: ColorId, s: SystemId): readonly FigureId[] {
  return state.hooks.alsoBuildings?.(state, color, s) ?? []
}

/** Whether `color` has a fresh starport in `s`, for a lore card that checks for one. */
export function hasFreshStarport(state: GameState, color: ColorId, s: SystemId): boolean {
  return [...contentsOf(state.figures, Location.system(s)), ...alsoBuildings(state, color, s)].some((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Starport' && !state.damaged.includes(id)
  })
}

/** True when `color` strictly out-values every other color present-or-not in `s`. */
export function rules(state: GameState, color: ColorId, s: SystemId): boolean {
  const mine = ruleValue(state, color, s)
  if (mine === 0) return false
  const best = Math.max(...state.colors.filter((c) => c !== color).map((c) => ruleValue(state, c, s)))
  return mine > best
}

/**
 * A planet's resource type *as it now stands* — the board's printed icon unless Mythic (Shaper)
 * has covered it with a token.
 *
 * Every rule that asks what a planet produces goes through here rather than reading
 * `system(id).resource`, so a changed planet is changed for taxing, for the guild cards that
 * count planet types, and for the outrage a razed city provokes. The one deliberate exception is
 * setup's initial seeding, which runs before any leader could have acted.
 */
/**
 * What a planet produces when taxed.
 *
 * Takes the narrowest thing that answers the question rather than a whole `GameState`, so the AI can
 * ask it from an `ObservedState` — a bot re-implementing which planets make Material would be the
 * same rules knowledge in two places, and the copy would be the one that goes stale.
 */
export function planetResource(
  state: { readonly planetTypes: Readonly<Partial<Record<SystemId, Resource>>> },
  s: SystemId,
): Resource | undefined {
  const changed = state.planetTypes[s]
  if (changed !== undefined) return changed
  return RESOURCES.find((r) => r === systemInfo(s).resource)
}

/**
 * Open building slots: planet capacity minus buildings present. Gates have none, and neither has
 * a planet a mode closes (`RuleHooks.slotsClosed`, the campaign's Broken Worlds).
 */
export function freeSlots(state: GameState, s: SystemId): number {
  const info = systemInfo(s)
  if (state.hooks.slotsClosed?.(state, s) === true) return 0
  const capacity = info.buildingSlots ?? 0
  // A Cloud City stands beside the slots rather than in one, so it never consumes capacity.
  const buildings = contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return (f.piece === 'City' || f.piece === 'Starport') && !state.unslotted.includes(id)
  }).length
  return Math.max(0, capacity - buildings)
}

/** A city already standing outside the slots here — the "max 1 per planet" the card allows. */
export function hasCloudCity(state: GameState, s: SystemId): boolean {
  return contentsOf(state.figures, Location.system(s)).some((id) => state.unslotted.includes(id))
}

export function systemsWherePresent(state: GameState, color: FactionId): SystemId[] {
  return state.board.systems.filter((s) => present(state, color, s))
}

/** Cities a faction still holds in reserve. Drives resource-slot capacity and the scoring bonus. */
/**
 * The slice of state that resource-slot maths reads.
 *
 * Named so `ObservedState` satisfies it too. A bot has to compute what it holds and what an
 * ambition would score, and duplicating that arithmetic into the AI would be two copies of a rule —
 * the mistake docs/03 section 2 calls out in HRF, which keeps a second scalar just for rollouts.
 * Widening the parameter instead means there is one implementation and the bot cannot drift from
 * the engine.
 */
export interface SlotView {
  readonly figures: GameState['figures']
  readonly lores: GameState['lores']
}

export function citiesInReserve(state: SlotView, faction: FactionId): number {
  return contentsOf(state.figures, Location.reserve(faction)).filter(
    (id) => parseFigureId(id).piece === 'City',
  ).length
}

/**
 * Where a destroyed piece goes when it is nobody's Trophy, or is one no longer: its owner's supply,
 * unless a mode says otherwise (`RuleHooks.destroyedTo`).
 */
export function destroyedHome(state: GameState, piece: FigureId): LocationId {
  return state.hooks.destroyedTo?.(state, piece) ?? Location.reserve(parseFigureId(piece).color)
}

/**
 * The first of `tied` in turn order from the player with the initiative: the tiebreaker wherever a
 * rule names none (base rulebook p22, Tiebreakers & Choice Order).
 */
export function firstInTurnOrder(
  state: Pick<GameState, 'initiativeOrder'>,
  tied: readonly FactionId[],
): FactionId {
  const first = state.initiativeOrder.find((f) => tied.includes(f))
  if (first === undefined) throw new Error('nobody in turn order is tied')
  return first
}

/** Re-exported for callers building move/build option lists. */
export function connectedSystems(board: BoardVariant, from: SystemId): readonly SystemId[] {
  return connected(board, from)
}

/**
 * The resource types a **gate city** counts as, under Gate Stations (lore11).
 *
 * "A gate city's type matches all cities in its cluster." A gate has no resource of its own, so
 * without this card a city standing on one is untaxable and provokes no outrage; with it, the
 * city takes on the types of every *planet* in its cluster that currently holds a city.
 *
 * **The effect is global while the card is in play, not the holder's alone.** The card says
 * "*Players* may tax it" and "if it is destroyed" without naming an owner, so it modifies how gate
 * cities work rather than granting their owner a privilege.
 *
 * Empty for anything that is not a gate, and empty when nobody holds the card — so every caller
 * can ask unconditionally and a base game is unaffected.
 *
 * The map's center is in no cluster. A city there is Psionic, by the campaign's law that opens it,
 * whether or not anyone still holds the card.
 */
export function gateCityTypes(state: GameState, s: SystemId): readonly Resource[] {
  const info = systemInfo(s)
  if (!info.isGate) return []
  if (s === TWISTED_PASSAGE) return ['Psionic']
  if (!state.factions.some((f) => hasLore(state, f, GATE_STATIONS))) return []

  const types = new Set<Resource>()
  for (const other of state.board.systems) {
    const o = systemInfo(other)
    if (o.isGate || o.cluster !== info.cluster) continue
    if (!figuresAt(state, other).some((f) => f.piece === 'City')) continue
    const r = RESOURCES.find((x) => x === o.resource)
    if (r !== undefined) types.add(r)
  }
  return [...types]
}

/**
 * Every resource slot a faction can currently use: its city slots, opened by building cities, plus
 * the one on Ancient Holdings (lore13) if it holds that card.
 *
 * This is the single producer — everything that gains, spends, counts for an ambition or is raided
 * asks here, so the card slot cannot be visible to one of those and invisible to another.
 */
export function slotsOf(state: SlotView, faction: FactionId): LocationId[] {
  const slots = usableSlots(faction, slotCapacity(citiesInReserve(state, faction)))
  if (hasLore(state, faction, ANCIENT_HOLDINGS)) {
    slots.push(ResourceSlot.cardSlot(faction, ANCIENT_HOLDINGS))
  }
  return slots
}

/**
 * The supply a Cartel keeps for its holder: "You keep the <resource> supply on here. (You add it
 * to Tycoon but can't spend it.)" The whole supply of that kind, while `faction` holds its Cartel
 * (`CARTELS`). The official FAQ: a player has the resources on Cartel cards. They count for the
 * ambitions and for Keeper's cards, and cannot be spent or stolen. Which ambition each counts
 * toward is `metric`'s: the Weapon Cartel's counts toward none, by its errata, but its holder has
 * those Weapons wherever a rule counts Weapons held (`weaponReach`).
 *
 * A mode may have a player keep a supply in the same way with no Cartel (`RuleHooks.keepsSupply`):
 * the campaign's Monopolies. Only a full game state carries hooks; an observed one has none.
 */
export function cartelSupply(
  state: Pick<GameState, 'resources' | 'courtCards'>,
  faction: FactionId,
  r: Resource,
): number {
  const held =
    CARTELS.some(([cartel, resource]) => resource === r && hasGuild(state, faction, cartel)) ||
    (state as Partial<GameState>).hooks?.keepsSupply?.(state as GameState, faction, r) === true
  return held ? supplyOf(state.resources, r).length : 0
}

/**
 * How many resources of kind `r` `faction` has, anywhere in their play area. That is their slots,
 * what a mode keeps for them outside the slots (`RuleHooks.alsoHolds`, the hook the ambitions read;
 * the official FAQ counts frozen resources as had), and the supply on a Cartel they hold
 * (`cartelSupply`). Their Guild cards are not resources.
 */
export function resourcesHad(state: GameState, faction: FactionId, r: Resource): number {
  return (
    countResource(state.resources, slotsOf(state, faction), r) +
    (state.hooks?.alsoHolds?.(state, faction, r) ?? 0) +
    cartelSupply(state, faction, r)
  )
}

/** Whether `faction` has a resource of kind `r`, as Keeper's cards read it (`resourcesHad`). */
export function hasResource(state: GameState, faction: FactionId, r: Resource): boolean {
  return resourcesHad(state, faction, r) > 0
}

/**
 * Keeper's Trust (lore21), while Keeper is declared: "Rivals cannot steal resources from you that
 * are the same as resources they have already." True when `victim`'s card keeps `thief` from
 * stealing `r`: by a raid, by Silver-Tongues, a Cartel or an Interest, or by the campaign's Council
 * steal.
 */
export function keepersTrustBars(state: GameState, victim: FactionId, thief: FactionId, r: Resource): boolean {
  return loreActive(state, victim, KEEPERS_TRUST) && hasResource(state, thief, r)
}

/**
 * Keeper's Solidarity (lore22), while Keeper is declared: "Rivals cannot steal Guild cards from you
 * while you have any resources of the same type", the type being the card's suit. True when
 * `victim`'s card keeps Guild card `card` from being stolen: by a raid, by Silver Tongues or by
 * Guild Struggle.
 */
export function keepersSolidarityBars(state: GameState, victim: FactionId, card: string): boolean {
  if (!loreActive(state, victim, KEEPERS_SOLIDARITY)) return false
  const suit = courtCard(card).suit
  return suit !== undefined && hasResource(state, victim, suit)
}

/**
 * Honor Guard (f07-05), the campaign's: "Your Weapon Guild cards cannot be stolen while you have
 * any Weapons." True when `victim`'s card keeps Guild card `card` from being stolen: by a raid, by
 * Silver Tongues or by Guild Struggle. What a player has is read as for Keeper's Solidarity
 * (`hasResource`).
 */
export function honorGuardBars(state: GameState, victim: FactionId, card: string): boolean {
  return hasGuild(state, victim, HONOR_GUARD) && courtCard(card).suit === 'Weapon' && hasResource(state, victim, 'Weapon')
}

/** Whether a card of `victim`'s keeps Guild card `card` from being stolen: Keeper's Solidarity or Honor Guard. */
export function guildCardKept(state: GameState, victim: FactionId, card: string): boolean {
  return keepersSolidarityBars(state, victim, card) || honorGuardBars(state, victim, card)
}
