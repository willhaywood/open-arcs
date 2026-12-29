/**
 * The alt-action hook — how a secured Guild card adds an option to a standard action.
 *
 * HRF offers `game.build(f, cost, then)` **and** `game.buildAlt(f, cost, guilds, then)` at
 * every action site (`game.scala:1549-1780`). The `*Alt` half walks the faction's lores,
 * abilities and guild cards and appends whatever extra options they grant. So a card does not
 * replace an action — it widens the menu that action opens.
 *
 * That is the shape reproduced here, minus lores and abilities (campaign). A `GuildAlt` says
 * which standard action's menu it joins, which card grants it, and any extra condition; the
 * flow for each lives in `rules/standard-actions.ts` beside the action it extends.
 *
 * Alt actions are *free* in the same sense the base action is: the pip is already spent on
 * the standard action, and choosing the alternative is what that pip buys.
 */

import { TWISTED_PASSAGE, besideBroken, system as systemInfo } from './board.js'
import type { StandardAction } from './cards.js'
import {
  alsoBuildings,
  alsoShips,
  cartelSupply,
  citiesInReserve,
  connectedSystems,
  hasFreshStarport,
  piecesOf,
  planetResource,
  rules,
  slotsOf,
} from './control.js'
import {
  ARMS_INTEREST,
  BLIGHT_REAPERS,
  CourtPile,
  DEALMAKERS,
  FREEDOM_FIGHTERS,
  GUILD_INVESTIGATORS,
  HAMMER_FRAGMENTS,
  HAPPY_HOSTS,
  INFORMANTS,
  MIND_MANAGERS,
  REFUGEES,
  SPORE_GUIDES,
  SPORE_SHIPS,
  SPREADING_THE_FAITH,
  attachedTo,
  courtCard,
  courtSlots,
  hasGuild,
  securedCards,
  slotsInCourt,
} from './court.js'
import { Location, parseFigureId } from './ids.js'
import {
  BLIGHT_FURY,
  FORCE_BEAMS,
  GALACTIC_RIFLES,
  LIVING_STRUCTURES,
  SURVIVAL_OVERRIDES,
  WARLORDS_CRUELTY,
  CLAIMS_OF_NOBILITY,
  GOLEM_BEACON,
  PLANET_HAMMER,
  SONG_OF_THE_BANNER,
  WARDENS_LEVY,
  hasLore,
  loreActive,
} from './lore.js'
import { riflesSources } from './rules/battle.js'
import type { FactionId, FigureId, SystemId } from './ids.js'
import { countResource, slotCapacity } from './resources.js'
import type { Resource } from './resources.js'
import type { GameState } from './state.js'
import { contentsOf } from './tracker.js'

const held = (state: GameState, faction: FactionId, r: Resource): number =>
  countResource(state.resources, slotsOf(state, faction), r)

/**
 * The Weapons a player has from cards and resources: their Weapon tokens, **plus** their secured
 * Weapon-suit Guild cards (`game.scala:1684`), **plus** the Weapons a mode has them hold outside
 * their slots. Court Enforcers' reach, Skirmishers' rerolls and Irregular's hits all read it.
 * Court Enforcers is itself Weapon-suited, so holding it is always worth at least 1, which is
 * what makes the card self-starting.
 *
 * The cards are read as the ambitions read them (`metric`), so a campaign Fate's Guild card
 * counts: Imperial Officers is Weapon-suited. So do the campaign's frozen Weapons, on the Imperial
 * Trust and the Merchant League, through the hook the ambitions read (`RuleHooks.alsoHolds`): HRF
 * counts both in its `countableResources` and `countableResourceIcons` (`game.scala:998-1020`,
 * 1142-1150).
 *
 * HRF's `countableResources` also folds in the Weapon Cartel's supply, and so does this: the
 * Magnate's Weapon Cartel (docs/27 section 4) keeps the Weapon supply for its holder, who has
 * those Weapons though they count toward no ambition (`cartelSupply`).
 */
export function weaponReach(state: GameState, faction: FactionId): number {
  const cards = securedCards(state, faction).filter((id) => courtCard(id).suit === 'Weapon').length
  const elsewhere = state.hooks?.alsoHolds?.(state, faction, 'Weapon') ?? 0
  return held(state, faction, 'Weapon') + cards + elsewhere + cartelSupply(state, faction, 'Weapon')
}

/** Rival agents standing on court slot `n`. */
export function rivalAgentsOn(
  state: GameState,
  faction: FactionId,
  n: number,
): readonly string[] {
  return contentsOf(state.figures, Location.court(n)).filter(
    (id) => parseFigureId(id).color !== faction,
  )
}

/**
 * Slots Court Enforcers can abduct from: rivals present, and **strictly fewer** of them than
 * your Weapon reach (`game.scala:1686`). A well-defended card is out of reach.
 */
export function abductableSlots(state: GameState, faction: FactionId): readonly number[] {
  const reach = weaponReach(state, faction)
  return slotsInCourt(state).filter((n) => {
    const rivals = rivalAgentsOn(state, faction, n).length
    return rivals > 0 && rivals < reach
  })
}

export interface TradeTarget {
  readonly rival: FactionId
  readonly system: SystemId
  /** The planet's resource — what you take off the rival. */
  readonly take: Resource
}

/**
 * Elder Broker's Trade: a rival city standing in a system **you rule**, where that rival
 * actually holds the planet's resource (`game.scala:1760`, `game-guilds.scala:274-285`).
 * You take that resource and hand back one they do not have — see `tradeGiveOptions`.
 */
export function tradeTargets(state: GameState, faction: FactionId): readonly TradeTarget[] {
  const out: TradeTarget[] = []
  for (const s of state.board.systems) {
    const r = planetResource(state, s) ?? null
    if (r === null || !rules(state, faction, s)) continue
    for (const rival of state.factions) {
      if (rival === faction) continue
      if (piecesOf(state, rival, s, 'City') === 0) continue
      if (held(state, rival, r) === 0) continue
      out.push({ rival, system: s, take: r })
    }
  }
  return out
}

/** What you may hand back: a type you hold and the rival does not. */
export function tradeGiveOptions(
  state: GameState,
  faction: FactionId,
  rival: FactionId,
): readonly Resource[] {
  return (['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'] as const).filter(
    (r) => held(state, faction, r) > 0 && held(state, rival, r) === 0,
  )
}

export interface GuildAlt {
  readonly id: string
  /** Court card, or lore card when `source` says so, that grants it. */
  readonly card: string
  /**
   * Where the card is held. Guild cards are secured into the court pile; lore is held from the
   * draft, so the two are looked up differently. A fate's ability card is held by the fate,
   * which only the mode knows, so `available` alone says whether it is open. Absent means guild,
   * which keeps every existing entry unchanged.
   */
  readonly source?: 'guild' | 'lore' | 'fate'
  readonly label: string
  /** The standard action whose menu this joins. */
  readonly on: StandardAction
  /** Extra condition beyond holding the card — HRF's `&& f.captives.any` and friends. */
  readonly available?: (state: GameState, faction: FactionId) => boolean
}

const captives = (state: GameState, faction: FactionId): readonly string[] =>
  contentsOf(state.figures, Location.captives(faction))

const hasCaptives = (state: GameState, faction: FactionId): boolean =>
  captives(state, faction).length > 0

/** Base-game guild alt actions — all six of HRF's base set. */
export const GUILD_ALTS: readonly GuildAlt[] = [
  // Mining Interest — "Manufacture (Build): Gain 1 Material."
  { id: 'manufacture', card: 'bc02', label: 'Manufacture — gain 1 Material', on: 'Build' },
  // Shipping Interest — the Fuel twin of Manufacture.
  { id: 'synthesize', card: 'bc09', label: 'Synthesize — gain 1 Fuel', on: 'Build' },
  // Arms Interest, a campaign card: the Weapon one.
  { id: 'assemble', card: ARMS_INTEREST, label: 'Assemble — gain 1 Weapon', on: 'Build' },
  // Prison Wardens — "Pressgang (Build): Return any number of your Captives to gain any 1
  // resource for each."
  {
    id: 'pressgang',
    card: 'bc12',
    label: 'Press Gang — return captives for resources',
    on: 'Build',
    available: hasCaptives,
  },
  // Prison Wardens — "Execute (Influence): Move any number of your Captives to your
  // Trophies." Converts Tyrant points into Warlord points.
  {
    id: 'execute',
    card: 'bc12',
    label: 'Execute — captives to trophies',
    on: 'Influence',
    available: hasCaptives,
  },
  // Court Enforcers — "Abduct (Battle)": take every rival agent off a lightly-held court card.
  {
    id: 'abduct',
    card: 'bc14',
    label: 'Abduct — rival agents from a court card',
    on: 'Battle',
    available: (state, faction) => abductableSlots(state, faction).length > 0,
  },
  // Elder Broker — "Trade (Tax)": swap a resource with a rival whose city you rule.
  {
    id: 'trade',
    card: 'bc23',
    label: 'Trade — swap a resource with a rival',
    on: 'Tax',
    available: (state, faction) =>
      tradeTargets(state, faction).length > 0 &&
      tradeTargets(state, faction).some(
        (t) => tradeGiveOptions(state, faction, t.rival).length > 0,
      ),
  },
]

/**
 * Alternative actions granted by *lore* rather than guild cards.
 *
 * Kept as a separate table rather than mixed into `GUILD_ALTS` so that the two decks stay
 * visibly distinct — they are held differently, and only lore is part of the variant. They are
 * unioned at lookup, so an action's menu shows both without either table knowing about the other.
 */
/** Whether `city` was taxed this turn and may not be again, by a mode's leave (`taxesAgain`). */
export const taxedAlready = (state: GameState, faction: FactionId, city: FigureId): boolean =>
  state.taxedThisTurn.includes(city) && state.hooks.taxesAgain?.(state, faction, city) !== true

/**
 * Your cities that may still be taxed this turn — what Nurture can act on. Warlord's Cruelty lifts
 * the limit here as it does for a Tax.
 */
export function taxableCities(state: GameState, faction: FactionId): readonly string[] {
  const relentless = loreActive(state, faction, WARLORDS_CRUELTY)
  const out: string[] = []
  for (const s of state.board.systems) {
    if (planetResource(state, s) === undefined || state.hooks.mayTaxLoyal?.(state, faction, s) === false) continue
    for (const id of contentsOf(state.figures, Location.system(s))) {
      const f = parseFigureId(id)
      if (f.color === faction && f.piece === 'City' && (relentless || !taxedAlready(state, faction, id))) out.push(id)
    }
  }
  return out
}

/** Your cities and starports on the board — what Prune can swap for the other kind. */
export function prunable(state: GameState, faction: FactionId): readonly string[] {
  const out: string[] = []
  for (const s of state.board.systems) {
    for (const id of [...contentsOf(state.figures, Location.system(s)), ...alsoBuildings(state, faction, s)]) {
      const f = parseFigureId(id)
      if (f.color === faction && (f.piece === 'City' || f.piece === 'Starport')) out.push(id)
    }
  }
  return out
}

/**
 * Force Beams (lore16): the legs Guide may carry ships along.
 *
 * A lane is a system holding a **fresh Loyal starport** paired with an adjacent system. The card
 * reads "from a system with a fresh Loyal starport to an adjacent system, **or vice versa**", so
 * each lane runs both ways and the ships need not be yours — only the starport does.
 *
 * With a gate broken, in the campaign, a lane also runs into the map's center from a system beside
 * it, by a starport at either end. None runs out: Force Beams Guide ships in and not out (the
 * official FAQ).
 */
export function guideLanes(
  state: GameState,
  faction: FactionId,
): { from: SystemId; to: SystemId }[] {
  const out: { from: SystemId; to: SystemId }[] = []
  for (const port of state.board.systems) {
    if (!hasFreshStarport(state, faction, port)) continue
    for (const next of connectedSystems(state.board, port)) {
      // Outbound only if there is something to carry, and likewise inbound.
      if (guidable(state, port).length > 0) out.push({ from: port, to: next })
      if (guidable(state, next).length > 0) out.push({ from: next, to: port })
    }
  }
  for (const from of besideBroken(state.board)) {
    const port = [from, TWISTED_PASSAGE].some((s) => hasFreshStarport(state, faction, s))
    if (port && guidable(state, from).length > 0) out.push({ from, to: TWISTED_PASSAGE })
  }
  return out
}

/** Every ship standing in a system, any colour — Guide moves rivals' ships too. */
export function shipsIn(state: GameState, system: SystemId): string[] {
  return contentsOf(state.figures, Location.system(system)).filter(
    (id) => parseFigureId(id).piece === 'Ship',
  )
}

/** Everything Guide may carry out of a system: the ships there, and what a mode counts as one. */
export function guidable(state: GameState, system: SystemId): string[] {
  return [...shipsIn(state, system), ...state.colors.flatMap((c) => alsoShips(state, c, system))]
}

/**
 * Survival Overrides (lore18): the sacrifices Martyr could make.
 *
 * One of your fresh ships, and a ship that is **not Loyal** standing in the same system — "1 ship
 * that is not Loyal **in its system**" ties the victim to where the martyr stands, so this is a
 * per-system pairing rather than any two ships on the map.
 */
export function martyrPairs(
  state: GameState,
  faction: FactionId,
): { system: SystemId; martyr: string; victims: string[] }[] {
  const out: { system: SystemId; martyr: string; victims: string[] }[] = []
  for (const system of state.board.systems) {
    const here = shipsIn(state, system)
    // Destroying a ship is harm, so a mode that protects a color from this faction protects it
    // here too (`RuleHooks.mayHarm`).
    const victims = here.filter((id) => {
      const color = parseFigureId(id).color
      return color !== faction && state.hooks.mayHarm?.(state, faction, color, system) !== false
    })
    if (victims.length === 0) continue
    for (const martyr of here) {
      const f = parseFigureId(martyr)
      if (f.color !== faction || state.damaged.includes(martyr)) continue
      out.push({ system, martyr, victims })
    }
  }
  return out
}

export const LORE_ALTS: readonly GuildAlt[] = [
  // Galactic Rifles — "Fire Rifles (Battle)": a ranged strike into an adjacent system.
  {
    id: 'rifles',
    card: GALACTIC_RIFLES,
    source: 'lore',
    label: 'Fire Rifles — strike an adjacent system',
    on: 'Battle',
    available: (state, faction) => riflesSources(state, faction).length > 0,
  },
  // Living Structures — "Nurture (Build): Tax a Loyal city."
  {
    id: 'nurture',
    card: LIVING_STRUCTURES,
    source: 'lore',
    label: 'Nurture — tax one of your cities',
    on: 'Build',
    available: (state, faction) => taxableCities(state, faction).length > 0,
  },
  // Living Structures — "Prune (Repair): Replace a Loyal starport with a Loyal city or vice versa."
  {
    id: 'prune',
    card: LIVING_STRUCTURES,
    source: 'lore',
    label: 'Prune — swap one of your buildings',
    on: 'Repair',
    available: (state, faction) => prunable(state, faction).length > 0,
  },
  // Force Beams — "Guide (Move): Move any number of any ships (even if not Loyal) from a system
  // with a fresh Loyal starport to an adjacent system, or vice versa."
  {
    id: 'guide',
    card: FORCE_BEAMS,
    source: 'lore',
    label: 'Guide — carry any ships in or out of a starport system',
    on: 'Move',
    available: (state, faction) => guideLanes(state, faction).length > 0,
  },
  // Survival Overrides — "Martyr (Move): Destroy 1 fresh Loyal ship on the map to destroy 1 ship
  // that is not Loyal in its system, taking it as a Trophy."
  {
    id: 'martyr',
    card: SURVIVAL_OVERRIDES,
    source: 'lore',
    label: 'Martyr — trade a fresh ship for a rival ship',
    on: 'Move',
    available: (state, faction) => martyrPairs(state, faction).length > 0,
  },
]

/** A court card one rival could secure, and the agents that rival has on it. */
export interface BargainSlot {
  readonly slot: number
  readonly rival: FactionId
  readonly agents: number
}

/**
 * Whether `faction` has the agents to secure the card in a court slot: more there than each rival
 * has. A mode may let one who is tied for the most secure it too (`RuleHooks.securesTied`).
 */
export function hasMostAgents(state: GameState, faction: FactionId, slot: number): boolean {
  const on = contentsOf(state.figures, Location.court(slot)).map((id) => parseFigureId(id).color)
  const count = (f: FactionId): number => on.filter((color) => color === f).length
  const mine = count(faction)
  if (mine === 0) return false
  const rivals = state.factions.filter((f) => f !== faction && count(f) >= mine)
  if (rivals.length === 0) return true
  return rivals.every((f) => count(f) === mine) && state.hooks.securesTied?.(state, faction, rivals) === true
}

/**
 * The court cards some rival of `faction` could secure: the rival has the most agents on the card
 * (`hasMostAgents`), and no mode keeps the card from them. Only one player can, so each slot names
 * at most one rival.
 */
export function bargainSlots(state: GameState, faction: FactionId): readonly BargainSlot[] {
  const out: BargainSlot[] = []
  for (const slot of slotsInCourt(state)) {
    if (contentsOf(state.courtCards, CourtPile.slot(slot)).length === 0) continue
    const on = contentsOf(state.figures, Location.court(slot))
    const count = (f: FactionId): number => on.filter((id) => parseFigureId(id).color === f).length
    const rival = state.factions.find((r) => r !== faction && hasMostAgents(state, r, slot))
    if (rival === undefined || state.hooks.mayUseCourtCard?.(state, rival, slot) === false) continue
    out.push({ slot, rival, agents: count(rival) })
  }
  return out
}

/**
 * The topmost Guild card in the Court discard pile, for Guild Investigators' Recover. A pile's
 * last card is its top, as the deck's first is.
 */
export function topDiscardedGuild(state: GameState): string | undefined {
  return contentsOf(state.courtCards, CourtPile.discard())
    .filter((id) => courtCard(id).kind === 'guild')
    .at(-1)
}

/**
 * The Court cards a card may be attached to by Recover: "a card in the Court with no agents",
 * which has no attached card already (campaign rulebook p27). A mode's own slot 0, the Imperial
 * Council, is one of them whether or not it is open to agents (p14).
 */
export function recoverSlots(state: GameState): readonly number[] {
  const zero = state.courtCards.contents.has(CourtPile.slot(0)) ? [0] : []
  return [...zero, ...courtSlots(state.factions.length)].filter(
    (n) =>
      contentsOf(state.courtCards, CourtPile.slot(n)).length > 0 &&
      contentsOf(state.figures, Location.court(n)).length === 0 &&
      attachedTo(state, n) === undefined,
  )
}

/**
 * Alternatives printed on cards from the campaign's Fate sets. A menu has to be able to name
 * one, so they are listed here; what taking one does is the mode's to resolve, as with the cards.
 */
export const FATE_ALTS: readonly GuildAlt[] = [
  // Dealmakers — "Bargain (Secure)": a rival secures a card they could, then you influence and secure.
  {
    id: 'bargain',
    card: DEALMAKERS,
    label: 'Bargain — a rival secures a card, then you influence and secure',
    on: 'Secure',
    available: (state, faction) => bargainSlots(state, faction).length > 0,
  },
  // Guild Investigators — "Recover (Move)": attach the top Guild card of the Court discard pile
  // to a Court card with no agents.
  {
    id: 'recover',
    card: GUILD_INVESTIGATORS,
    label: 'Recover — attach the top discarded Guild card to a Court card',
    on: 'Move',
    available: (state) => topDiscardedGuild(state) !== undefined && recoverSlots(state).length > 0,
  },
  // Golem Beacon — "Awaken (Influence)": take the Golems you control from the map onto your Golem
  // Hearth. Where the Golems are is the mode's to know, so it says when there are any to take.
  {
    id: 'awaken',
    card: GOLEM_BEACON,
    source: 'lore',
    label: 'Awaken — take the Golems you control onto your Golem Hearth',
    on: 'Influence',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'awaken') === true,
  },
  // Informants — "Spy (Influence)": once per turn, trade your highest-numbered action card for a
  // rival's. Whether it is open (once a turn, a numbered card in hand) is the mode's to say.
  {
    id: 'spy',
    card: INFORMANTS,
    label: 'Spy — give a rival your highest card, take theirs',
    on: 'Influence',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'spy') === true,
  },
  // Spreading the Faith — "Teach (Influence)": attach the top Faithful card of the Believer's stack
  // to a Guild card in the Court, then scrap a card from the action discard pile. The card is an
  // ability the fate holds, and where the stack and the Court stand is the mode's to read.
  {
    id: 'teach',
    card: SPREADING_THE_FAITH,
    source: 'fate',
    label: 'Teach — attach your top Faithful card to a Guild card in the Court',
    on: 'Influence',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'teach') === true,
  },
  // Spore Ships — "Spawn (Build)": damage a fresh Blight you control to place a damaged Blight in
  // the same system. Where the Blight is, and whether there is one to place, is the mode's to say.
  {
    id: 'spawn',
    card: SPORE_SHIPS,
    label: 'Spawn — damage a fresh Blight you control to place a damaged Blight with it',
    on: 'Build',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'spawn') === true,
  },
  // Spore Guides, "Seed (Build)": roll the number die, and place a damaged Blight in a system of
  // that cluster. Whether there is a Blight to place, and anywhere for one, is the mode's to say.
  {
    id: 'seed',
    card: SPORE_GUIDES,
    label: 'Seed — roll the number die to place a damaged Blight in that cluster',
    on: 'Build',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'seed') === true,
  },
  // Song of the Banner — "Call Spirits (Tax)": once per turn, gain 2 resources of a planet with a
  // Banner. Where the Banners are, and whether it is used this turn, is the mode's to say.
  {
    id: 'spirits',
    card: SONG_OF_THE_BANNER,
    source: 'lore',
    label: 'Call Spirits — gain 2 resources of a planet with a Banner',
    on: 'Tax',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'spirits') === true,
  },
  // Song of the Banner — "Call Bodies (Build)": once per turn, place 2 fresh ships at a Banner.
  {
    id: 'bodies',
    card: SONG_OF_THE_BANNER,
    source: 'lore',
    label: 'Call Bodies — place 2 fresh ships at a Banner',
    on: 'Build',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'bodies') === true,
  },
  // Claims of Nobility — "Claim Fief (Tax)": attach the card to a Court card, then place a Seat
  // above a Loyal city you control in a cluster with no Seat. Where a Court card is free to take it
  // is the mode's to say.
  {
    id: 'claim',
    card: CLAIMS_OF_NOBILITY,
    source: 'lore',
    label: 'Claim Fief — attach this card to a Court card, then place a Seat',
    on: 'Tax',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'claim') === true,
  },
  // Warden's Levy, "Levy (Tax)": place a ship on the card from a Vassal's supply, up to one of a
  // Vassal for each Fief where you are their Lord. Who that is, is the mode's to say.
  {
    id: 'levy',
    card: WARDENS_LEVY,
    source: 'lore',
    label: "Levy — place a ship from a Vassal's supply on this card",
    on: 'Tax',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'levy') === true,
  },
  // Hammer Fragments — "Repair Hammer (Repair)": take a Hammer Fragment you control and place a
  // fresh ship there. Where the Fragments are is the mode's to say.
  {
    id: 'hammer',
    card: HAMMER_FRAGMENTS,
    source: 'fate',
    label: 'Repair Hammer — take a Hammer Fragment you control and place a fresh ship there',
    on: 'Repair',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'hammer') === true,
  },
  // Planet Hammer — "Prepare (Build)": place the Hammer token at a planet you control, returning
  // it from the map first. Where the token is, and which planets may take it, is the mode's to say.
  {
    id: 'prepare',
    card: PLANET_HAMMER,
    source: 'lore',
    label: 'Prepare — place the Hammer token at a planet you control',
    on: 'Build',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'prepare') === true,
  },
  // Planet Hammer — "Break World (Battle)": if you did not Prepare this turn, resolve Breaking
  // Worlds at the Hammer token's planet.
  {
    id: 'break',
    card: PLANET_HAMMER,
    source: 'lore',
    label: 'Break World — break the planet with the Hammer token',
    on: 'Battle',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'break') === true,
  },
  // The Refugees cards — "Resettle (Build)": build a Free city on a planet of the card's type you
  // control; if you do, clear that Outrage, fill your empty slots with that resource, and tuck the
  // card back under Breaking Worlds. One for each card, as each names its own type.
  ...REFUGEES.map(
    (card): GuildAlt => ({
      id: `resettle-${card}`,
      card,
      label: 'Resettle — build a Free city on a planet of its type you control',
      on: 'Build',
      available: (state, faction) => state.hooks.altReady?.(state, faction, `resettle-${card}`) === true,
    }),
  ),
  // Happy Hosts, "Pacify (Secure)": capture every damaged ship you control that is not Loyal. What
  // there is to capture is the mode's to say.
  {
    id: 'pacify',
    card: HAPPY_HOSTS,
    label: 'Pacify — capture every damaged ship you control that is not yours',
    on: 'Secure',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'pacify') === true,
  },
  // Mind Managers, "Manipulate (Influence)": look at the hand of a rival you have a Captive of,
  // take 1 card, and give them any 1 back. Whose Captives there are is the mode's to say.
  {
    id: 'manipulate',
    card: MIND_MANAGERS,
    label: "Manipulate — look at a captive's player's hand, take 1 card and give 1 back",
    on: 'Influence',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'manipulate') === true,
  },
  // Blight Fury, "Anger (Battle)": roll the number die, change it by 1 for each Psionic spent, and
  // a Blight Crisis happens in each system of that cluster. Whether one could strike anything is
  // the mode's to say.
  {
    id: 'anger',
    card: BLIGHT_FURY,
    source: 'lore',
    label: 'Anger — roll the number die for a Blight Crisis in each system of that cluster',
    on: 'Battle',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'anger') === true,
  },
  // Blight Reapers, "Harvest (Tax)": destroy a damaged Blight in a system you control to gain a
  // resource of its planet, or any resource at a gate. Where the Blight is, is the mode's to say.
  {
    id: 'reap',
    card: BLIGHT_REAPERS,
    label: 'Harvest — destroy a damaged Blight you control to gain a resource there',
    on: 'Tax',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'reap') === true,
  },
  // Freedom Fighters, "Incite Revolt (Battle)": in a system with a fresh Free city, destroy every
  // damaged Rival ship and Imperial ship, and take no Trophies. Which may be harmed is the mode's
  // to say.
  {
    id: 'revolt',
    card: FREEDOM_FIGHTERS,
    label: 'Incite Revolt — destroy damaged Rival and Imperial ships by a fresh Free city',
    on: 'Battle',
    available: (state, faction) => state.hooks.altReady?.(state, faction, 'revolt') === true,
  },
]

const ALL_ALTS = [...GUILD_ALTS, ...LORE_ALTS, ...FATE_ALTS]

const BY_ID = new Map(ALL_ALTS.map((a) => [a.id, a]))

export function guildAlt(id: string): GuildAlt {
  const found = BY_ID.get(id)
  if (found === undefined) throw new Error(`unknown guild alt: ${id}`)
  return found
}

/** The alt options `faction` may take instead of the plain `on` action, right now. */
export function altsFor(
  state: GameState,
  faction: FactionId,
  on: StandardAction,
): readonly GuildAlt[] {
  // A mode may close a faction's Guild cards' actions (`RuleHooks.mayUseGuildActions`); lore stays open.
  const guilds = state.hooks.mayUseGuildActions?.(state, faction) !== false
  return ALL_ALTS.filter(
    (a) =>
      a.on === on &&
      (a.source === 'fate' ||
        (a.source === 'lore' ? hasLore(state, faction, a.card) : guilds && hasGuild(state, faction, a.card))) &&
      (a.available === undefined || a.available(state, faction)),
  )
}

export function captivesOf(state: GameState, faction: FactionId): readonly string[] {
  return captives(state, faction)
}
