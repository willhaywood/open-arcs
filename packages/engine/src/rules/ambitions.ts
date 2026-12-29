/**
 * Ambitions: declaration and chapter-end scoring — the win condition.
 *
 * Cross-checked against two references. The marker values and "strength-1 cannot declare"
 * are confirmed by the Tabletop Simulator mod (Quinnsicle/arcs_tts, src/AmbitionMarkers.lua)
 * against the physical components; the procedure (metrics, first/second scoring, the
 * per-chapter marker window) is from haunt-roll-fail (arcs/game.scala, game-common.scala).
 * See docs/08-ambitions.md.
 *
 * Five ambitions, each keyed to a card strength:
 *   Tycoon 2, Tyrant 3, Warlord 4, Keeper 5, Empath 6.  Strength 7 declares any; 1 none.
 *
 * Each is scored by a metric; first place takes the marker's high value, second its low.
 */

import type { Action } from '../action.js'
import type { Suit } from '../cards.js'
import { Continue as C } from '../continue.js'
import type { Continue } from '../continue.js'
import { cartelSupply, citiesInReserve, destroyedHome, firstInTurnOrder, slotsOf } from '../control.js'
import type { Resource } from '../resources.js'
import type { SlotView } from '../control.js'
import { CARTELS, CourtPile, FARSEERS, SECRET_ORDER, courtCard, hasGuild, securedCards } from '../court.js'
import { Prelude } from '../prelude.js'
import type { RuleModule, RuleResult } from '../dispatch.js'
import { unhandled } from '../dispatch.js'
import { CardLocation, Location, parseFigureId } from '../ids.js'
import type { FactionId, LocationId } from '../ids.js'
import { hasTrait } from '../leaders.js'
import {
  ResourceSlot,
  captiveTokens,
  countResource,
  heldTokens,
  isResourceToken,
  parseResourceToken,
  slotCapacity,
  spendToken,
} from '../resources.js'
import { AMBITIONS } from '../state.js'
import type { Ambition, AmbitionMarker, AmbitionPlaces, AmbitionWin, GameState, ScoringGroup } from '../state.js'
import { contentsOf, move } from '../tracker.js'

/**
 * Card strength that declares each ambition; a 7 declares any. Exported so the AI reads it here.
 * One a mode adds has that of the ambition it is declared in place of, as its tile prints.
 */
export const AMBITION_STRENGTH: Readonly<Record<Ambition, number>> = {
  Tycoon: 2,
  Edenguard: 2,
  Tyrant: 3,
  Warlord: 4,
  Keeper: 5,
  Empath: 6,
  Blightkin: 6,
}

/**
 * The flat marker pool (game.scala:1363). The three physical markers show low faces
 * {2/0, 3/2, 5/3} and high faces {4/2, 6/3, 9/4}; a chapter's three available markers are
 * a sliding window into this list, so later chapters escalate. Confirmed against the TTS
 * component values.
 */
export const MARKERS: readonly AmbitionMarker[] = [
  { high: 2, low: 0 },
  { high: 3, low: 2 },
  { high: 5, low: 3 },
  { high: 4, low: 2 },
  { high: 6, low: 3 },
  { high: 9, low: 4 },
  { high: 4, low: 2 },
  { high: 6, low: 3 },
]

/** How many chapters a base game has at most. It ends sooner on Power (`performCheckWin`). */
export const CHAPTERS_IN_GAME = 5

/** The three markers available to declare in a given (1-based) chapter. */
export function chapterAmbitionable(chapter: number): AmbitionMarker[] {
  const start = Math.max(0, chapter - 1)
  return MARKERS.slice(start, start + 3)
}

/**
 * Which ambitions a card of this strength may declare, `among` those the game has: the base five.
 */
export function ambitionsForStrength(strength: number, among: readonly Ambition[] = AMBITIONS): readonly Ambition[] {
  if (strength === 7) return among
  return among.filter((a) => AMBITION_STRENGTH[a] === strength)
}

/** What `metric` reads — widened so a bot's `ObservedState` satisfies it too. See `SlotView`. */
export interface MetricView extends SlotView {
  readonly resources: GameState['resources']
  /** Secured Guild cards score too; see `metric`. */
  readonly courtCards: GameState['courtCards']
}

/**
 * The scored quantity for a faction (base game — game.scala:1152).
 *
 * **Secured Guild cards count, and they were missing.** The rulebook scores Tycoon as "the most
 * total Fuel and Material icons **from resources and Guild cards**", and says of a Guild card's
 * suit: *"This suit icon matches one of the resources. It adds to ambitions just like resources.
 * Material and Fuel cards add to the Tycoon ambition, Relic cards add to the Keeper ambition, and
 * Psionic cards add to the Empath ambition."*
 *
 * Two details the card data makes easy to get wrong:
 *
 *   - **One icon per card, not `keys` of them.** `keys` is the *raid cost* — how many raid symbols
 *     an attacker spends to steal the card — and is unrelated to scoring. A comment in `court.ts`
 *     previously asserted the opposite, that secured cards do not score at all.
 *   - **Weapon guilds score nothing**, exactly as Weapon tokens do not: the rulebook says so
 *     outright, and it falls out here because no ambition asks for Weapons. In a campaign with War
 *     Profiteering in force, Warlord asks for both (`RuleHooks.warlordCountsWeapons`).
 *
 * In a campaign with Guild Supremacy in force each card counts twice
 * (`RuleHooks.guildsCountTwice`).
 */
export function metric(state: MetricView, faction: FactionId, ambition: Ambition): number {
  const slots = slotsOf(state, faction)
  const res = (r: Parameters<typeof countResource>[2]) =>
    countResource(state.resources, slots, r)
  // A secured Guild card contributes a single icon of its suit, or two where a mode says so.
  const icons = (state as Partial<GameState>).hooks?.guildsCountTwice?.(state as GameState) === true ? 2 : 1
  const guilds = (r: Resource): number =>
    icons * securedCards(state, faction).filter((id) => courtCard(id).suit === r).length
  // A mode may have a faction hold resources somewhere other than its slots
  // (`RuleHooks.alsoHolds`). Only a full game state carries hooks; an observed one has none.
  const elsewhere = (r: Resource): number =>
    (state as Partial<GameState>).hooks?.alsoHolds?.(state as GameState, faction, r) ?? 0
  const held = (r: Resource): number => res(r) + guilds(r) + elsewhere(r)
  /*
   * The Cartels' supply claim. Both cards print it identically: "You keep the <resource> supply on
   * here. (You add it to Tycoon but can't spend it.)" — so the holder counts the entire token
   * supply of that resource toward Tycoon, on top of the card's ordinary suit icon. "Can't spend
   * it" needs no code: spending draws from the faction's slots, and supply tokens are not in them.
   *
   * This was missing for a long time. The comment in guild-actions.ts read HRF's supply-folding
   * (`countableResources`) as campaign-only because HRF names the Weapon Cartel there — but the
   * base Material and Fuel Cartels carry the same mechanic in print, and the printed card is the
   * authority (the docs/09 p14 trophy fix, again). `cartelSupply` reads it, for Keeper's cards too.
   *
   * The Magnate's Psionic and Relic Cartels count toward Empath and Keeper. Its Weapon Cartel
   * counts toward Warlord only while War Profiteering is in force (its errata).
   */
  switch (ambition) {
    case 'Tycoon':
      return (
        held('Material') +
        held('Fuel') +
        cartelSupply(state, faction, 'Material') +
        cartelSupply(state, faction, 'Fuel')
      )
    case 'Keeper':
      return held('Relic') + cartelSupply(state, faction, 'Relic')
    case 'Empath':
      return held('Psionic') + cartelSupply(state, faction, 'Psionic')
    case 'Tyrant':
      return contentsOf(state.figures, Location.captives(faction)).length + captiveTokens(state.resources, faction).length
    case 'Warlord': {
      const trophies = contentsOf(state.figures, Location.trophies(faction)).length
      const armed = (state as Partial<GameState>).hooks?.warlordCountsWeapons?.(state as GameState) === true
      return armed ? trophies + held('Weapon') + cartelSupply(state, faction, 'Weapon') : trophies
    }
    case 'Edenguard':
    case 'Blightkin':
      return (state as Partial<GameState>).hooks?.ambitionCount?.(state as GameState, faction, ambition) ?? 0
  }
}

/**
 * Which ambition a resource on the ambition boxes feeds, at two players.
 *
 * Rulebook Setup K: *Material and Fuel go on Tycoon. Weapons go on Warlord. Relics go on Keeper.
 * Psionics go on Empath.* Tyrant is absent from that list and so from this table — captives come
 * from taxing and securing, and no resource stands in for them.
 */
export const PHANTOM_AMBITION: Readonly<Partial<Record<Resource, Ambition>>> = {
  Material: 'Tycoon',
  Fuel: 'Tycoon',
  Weapon: 'Warlord',
  Relic: 'Keeper',
  Psionic: 'Empath',
}

/** Enough of a game to read the ambition boxes: `GameState` and `ObservedState` both fit. */
export interface PhantomView {
  readonly resources: GameState['resources']
}

/**
 * What the out-of-play resources hold for one ambition — the two-player rival.
 *
 * At two players, setup puts the six resources matching the six covered planets onto the ambition
 * boxes (Setup K), and scoring counts them **as if a third player had them** (p19, "Two-Player
 * Scoring"). They are a fixed benchmark that can take first or second place and deny a real player
 * the power, but they never gain any. Weapons on Warlord count as Trophies, which falls out of the
 * table above rather than needing a case.
 *
 * The tokens are on the boxes, out of the supply ("Otherwise, these resources are out of play"):
 * the base setup sets them out (`rules/setup.ts`), and a mode with a setup of its own sets out its
 * own. This reads the pile. A save replays its setup, so the pile comes back with it.
 *
 * **Zero above two players**: nothing is set out there, which keeps the 3-4 player game and its bot
 * baseline untouched.
 */
export function phantomHolding(state: PhantomView, ambition: Ambition): number {
  const boxes = state.resources.contents.get(ResourceSlot.ambitionBoxes()) ?? []
  return boxes.filter((id) => isResourceToken(id) && PHANTOM_AMBITION[parseResourceToken(id).resource] === ambition)
    .length
}

/**
 * What every rival to `self` holds, including the two-player phantom.
 *
 * One helper because three places need the same list and getting it wrong in any of them is a
 * different bug: scoring would misplace, and a bot would misjudge what it is up against.
 */
export function rivalHoldings(
  state: MetricView & PhantomView & { readonly factions: readonly FactionId[] },
  self: FactionId,
  ambition: Ambition,
): readonly number[] {
  return [
    ...state.factions.filter((f) => f !== self).map((f) => metric(state, f, ambition)),
    phantomHolding(state, ambition),
  ]
}

/**
 * Whether `faction` would take a place in `ambition` if it scored now: first, tied for first, or
 * second with nobody level and nobody tied above. The places `performScore` awards, with the
 * leaders' traits left out, since they change the Power a place pays and not the place.
 */
export function wouldPlace(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  const mine = metric(state, faction, ambition)
  if (mine <= 0) return false
  const values = [mine, ...rivalHoldings(state, faction, ambition)].filter((v) => v > 0)
  const at = (v: number): number => values.filter((x) => x === v).length
  const max = Math.max(...values)
  if (mine === max) return true
  if (at(max) > 1) return false
  return mine === Math.max(...values.filter((v) => v < max)) && at(mine) === 1
}

/**
 * Whether `faction` may declare `ambition` (`RuleHooks.mayDeclare`). Every place that offers a
 * declaration asks this of each ambition it would offer.
 */
export function mayDeclare(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  return state.hooks.mayDeclare?.(state, faction, ambition) !== false
}

/** Whether a place `faction` takes in `ambition` pays it Power (`RuleHooks.scoresPower`). */
function scoresPower(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  return state.hooks.scoresPower?.(state, faction, ambition) !== false
}

/** Whether a mode pays `faction`'s first place in `ambition` as second (`firstPaysSecond`). */
function firstPaysSecond(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  return state.hooks.firstPaysSecond?.(state, faction, ambition) === true
}

/** Whether `faction` would take a place in any declared ambition if it scored now. */
export function placesInDeclared(state: GameState, faction: FactionId): boolean {
  return state.declared.some((d) => wouldPlace(state, faction, d.ambition))
}

// --- action constructors ---------------------------------------------------

export const CheckDeclare = (
  faction: FactionId,
  suit: string,
  strength: number,
  pips: number,
): Action => ({ type: 'ambition/check-declare', faction, suit, strength, pips })

const Declare = (
  faction: FactionId,
  ambition: Ambition,
  suit: string,
  pips: number,
): Action => ({ type: 'ambition/declare', faction, ambition, suit, pips })

const SkipDeclare = (faction: FactionId, suit: string, pips: number): Action => ({
  type: 'ambition/skip-declare',
  faction,
  suit,
  pips,
})

export const ScoreAmbitions = (): Action => ({ type: 'ambition/score' })
const CheckWin = (): Action => ({ type: 'ambition/check-win' })

// The chapter machinery lives in the turn module; mirrored by shape to avoid a cycle.
// The hand-off after a declaration is the *Prelude*, not the pip loop — `Prelude` is
// exported from prelude.ts precisely so both modules can reach it without importing
// each other. A local copy of turn.ts's `turn/pips` shape used to live here, and it
// skipped the whole Prelude phase for the lead player.
const StartChapter = (): Action => ({ type: 'chapter/start' })

// --- declaration -----------------------------------------------------------

function performCheckDeclare(
  state: GameState,
  faction: FactionId,
  suit: string,
  strength: number,
  pips: number,
): RuleResult {
  // The card just led, read from the lead: a mode may let it declare any ambition (`declaresAny`).
  const led = state.lead?.cardId
  const eligible = (
    led !== undefined && state.hooks.declaresAny?.(state, led) === true
      ? state.ambitions
      : ambitionsForStrength(strength, state.ambitions)
  ).filter((a) => mayDeclare(state, faction, a))
  // An ambition can only be declared while a marker is available this chapter.
  const canDeclare = eligible.length > 0 && state.ambitionable.length > 0
  if (!canDeclare) {
    return { state, continue: C.then(Prelude(faction, suit as Suit, pips)) }
  }
  const options: Action[] = eligible.map((a) => ({
    ...Declare(faction, a, suit, pips),
    faction,
    label: `Declare ${a}`,
  }))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { ...SkipDeclare(faction, suit, pips), faction, label: 'Do not declare' }],
      `${faction} may declare an ambition`,
    ),
  }
}

/**
 * Spend the best available marker on `ambition`, or `marker` where a mode's declaration picks one.
 *
 * Split out because a declaration does **not** always come from an action card: Populist
 * Demands (Vox, bc27) declares one for free. Zeroing the played card is a consequence of
 * declaring *off your card*, so it stays in `performDeclare` and not here.
 */
export function takeAmbitionMarker(
  state: GameState,
  faction: FactionId,
  ambition: Ambition,
  marker?: AmbitionMarker,
): GameState {
  if (state.ambitionable.length === 0) return state
  // Read before anything lands: Connected asks whether this ambition was *already* declared.
  const wasFresh = !state.declared.some((d) => d.ambition === ambition)
  // A mode may have the player place something else, and leave every marker where it is.
  const unmarked = state.hooks.declaresUnmarked?.(state, faction, ambition)
  if (unmarked !== undefined) {
    const placed = state.hooks.markerPlaced?.(unmarked, faction, ambition) ?? unmarked
    return wasFresh ? connected(placed, faction) : placed
  }
  // The highest-value available marker (game-common.scala uses ambitionable.last).
  const best =
    marker === undefined
      ? state.ambitionable.reduce((a, b) => (b.high > a.high ? b : a))
      : state.ambitionable.find((m) => m.high === marker.high && m.low === marker.low)
  if (best === undefined) throw new Error(`no ${marker!.high}/${marker!.low} ambition marker is left to declare with`)
  const idx = state.ambitionable.indexOf(best)
  const marked: GameState = {
    ...state,
    ambitionable: state.ambitionable.filter((_, i) => i !== idx),
    declared: [...state.declared, { ambition, marker: best, round: state.round }],
    log: [...state.log, `${faction} declared ${ambition} (${best.high}/${best.low})`],
  }
  const taken = state.hooks.markerPlaced?.(marked, faction, ambition) ?? marked
  return wasFresh ? connected(taken, faction) : taken
}

/**
 * Connected (Noble, leader12): "When you **declare an ambition** that's not declared, draw and
 * secure the top card of the Court deck. (You can't use its Prelude action now.)"
 *
 * It lives here rather than in the post-declare menu because it is not a choice — the card is
 * drawn and secured outright — and because declaring does not always come from an action card:
 * Populist Demands declares for free and this fires off that too.
 *
 * The parenthesis needs no code. A Prelude action is bought by *spending a resource* of the
 * card's suit, which this does not touch, and the Prelude has already been passed by the time a
 * declaration resolves; nothing offers the freshly secured card's action this turn.
 */
function connected(state: GameState, faction: FactionId): GameState {
  if (!hasTrait(state, faction, 'Connected')) return state
  const top = contentsOf(state.courtCards, CourtPile.deck())[0]
  if (top === undefined) return state
  return {
    ...state,
    courtCards: move(state.courtCards, top, CourtPile.secured(faction)),
    log: [...state.log, `${faction} drew and secured ${courtCard(top).name} (Connected)`],
  }
}

/**
 * What a mode adds to a declaration (`RuleHooks.afterDeclare`): the action to go on to once the
 * marker is placed, which is the mode's own where it has one and `then` where it has none. Every
 * path that places a marker goes on through here, so a mode hears of every declaration.
 */
export function afterDeclare(state: GameState, faction: FactionId, then: Action): Action {
  return state.hooks.afterDeclare?.(state, faction, then) ?? then
}

/**
 * Farseers' declare rider (docs/20 A3): "When you declare an ambition, look at a Rival's hand.
 * You may swap 1 card with them."
 *
 * The look **is** the ask: its options list the rival's cards, which is exactly what a player
 * peeking at a hand learns, and Skip is the "may". Every client already replays full state and
 * hiding is presentational (`viewFor`), so the web app keeps these asks to the declarer's own
 * screen (`PRIVATE_ASKS`). The swap itself is public the moment it happens, as at a table.
 *
 * A declarer who led their last card has none to swap. They may still look: the prompt names the
 * rival's cards, and the one option goes on.
 *
 * `then` carries whatever the declare was going to do next, so the rider slots into any declare
 * path. Wired into the standard declare, Galactic Bards and Populist Demands; the expansion's
 * Tycoon's Ambition declare is left unwired with this note rather than silently.
 */
export function afterDeclarePeek(
  state: GameState,
  faction: FactionId,
  then: Action,
  /**
   * Whether the declarer held Farseers **before** the marker was taken. Connected (Noble) secures
   * the top court card inside `takeAmbitionMarker`, and the official FAQ rules that a Farseers
   * drawn that way "does not see the timing window" of the same declaration (docs/21 B4) — so
   * eligibility must be judged on the pre-declare state, which only the caller still has.
   */
  eligible: boolean = hasGuild(state, faction, FARSEERS),
): Continue {
  // The peek comes first, and what a mode adds to the declaration follows it.
  const next = afterDeclare(state, faction, then)
  if (!eligible) return C.then(next)
  const rivals = state.factions.filter(
    (f) => f !== faction && contentsOf(state.cards, CardLocation.hand(f)).length > 0,
  )
  if (rivals.length === 0) return C.then(next)
  const options: Action[] = rivals.map((rival) => ({
    type: 'ambition/farseers-look',
    faction,
    rival,
    then: next,
    label: `Look at ${rival}'s hand`,
  }))
  options.push({ type: 'ambition/farseers-skip', faction, then: next, label: 'Skip' })
  return C.ask(faction, options, `${faction} — Farseers: look at a Rival's hand`)
}

function farseersSwapAsk(
  state: GameState,
  faction: FactionId,
  rival: FactionId,
  then: Action,
): Continue {
  const theirs = contentsOf(state.cards, CardLocation.hand(rival))
  if (contentsOf(state.cards, CardLocation.hand(faction)).length === 0) {
    return C.ask(
      faction,
      [{ type: 'ambition/farseers-skip', faction, then, label: 'Done' }],
      `${faction} — ${rival}'s hand: ${theirs.join(', ')}. You have no card to swap`,
    )
  }
  const options: Action[] = theirs.map((card) => ({
    type: 'ambition/farseers-take',
    faction,
    rival,
    their: card,
    then,
    label: `Swap for ${card}`,
  }))
  options.push({ type: 'ambition/farseers-skip', faction, then, label: 'Keep your hand' })
  return C.ask(faction, options, `${faction} — ${rival}'s hand; you may swap 1 card`)
}

function farseersGiveAsk(
  state: GameState,
  faction: FactionId,
  rival: FactionId,
  their: string,
  then: Action,
): Continue {
  const mine = contentsOf(state.cards, CardLocation.hand(faction))
  // Offered until PR #186 to a player with nothing to give, whose game then had no way on. No card
  // has moved yet, so a game saved there goes on with both hands as they were.
  if (mine.length === 0) return C.then(then)
  const options: Action[] = mine.map((card) => ({
    type: 'ambition/farseers-give',
    faction,
    rival,
    their,
    mine: card,
    then,
    label: `Give ${card}`,
  }))
  return C.ask(faction, options, `${faction} — give a card back to ${rival}`)
}

function performDeclare(
  state: GameState,
  faction: FactionId,
  ambition: Ambition,
  suit: string,
  pips: number,
): RuleResult {
  const taken = takeAmbitionMarker(state, faction, ambition)
  // Declaring off your action card also zeroes it for surpass purposes — unless Secret Order
  // covers this ambition (`game-common.scala:1420`), which is the whole card.
  const shielded =
    hasGuild(state, faction, SECRET_ORDER) && (ambition === 'Keeper' || ambition === 'Empath')
  const lead = taken.lead && !shielded ? { ...taken.lead, zeroed: true } : taken.lead
  // Ambitious (Upstart) and Bold (Demagogue) both hang off *having declared*. The leaders module
  // owns that menu, so declaring hands off to it and it returns here by continuing to the Prelude.
  // Guarded by the traits, which are always false with the variant off, so a base game never
  // routes into an action no loaded module would handle.
  const bonus =
    hasTrait(taken, faction, 'Ambitious') || hasTrait(taken, faction, 'Bold')
  const next = bonus
    ? AfterDeclare(faction, suit as Suit, pips)
    : Prelude(faction, suit as Suit, pips)
  const declared = { ...taken, lead }
  // Eligibility read off the PRE-declare state: a Farseers secured by Connected during the
  // marker-taking does not peek on this declaration (docs/21 B4).
  return {
    state: declared,
    continue: afterDeclarePeek(declared, faction, next, hasGuild(state, faction, FARSEERS)),
  }
}

const AfterDeclare = (faction: FactionId, suit: Suit, pips: number): Action => ({
  type: 'leaders/after-declare',
  faction,
  suit,
  pips,
  /** Which post-declare effects have already been taken — each is offered once. */
  used: [],
})

// --- scoring ---------------------------------------------------------------

/**
 * Score every declared ambition, awarding power. First place (a unique leader with a
 * positive metric) takes the summed high values plus a bonus for having few cities in
 * reserve; a unique runner-up takes the summed low. A tie for first awards each tied leader
 * the low value and no high. game-common.scala:2335-2500.
 */
/**
 * Just (Elder) on Tyrant, Violent (Warrior) on Empath, Academic (Archivist) on Tycoon: one rule,
 * one ambition each.
 *
 * First place pays the second-place value and forfeits the city bonus; second place pays
 * nothing. Both cards word it identically, and HRF implements them as two lines in the same
 * place, so they share one predicate here. A tie for first is second place (rulebook p18), and
 * pays nothing too (`TIED_FIRST_IS_SECOND_FROM`).
 */
function demotesFirst(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  if (ambition === 'Tyrant' && hasTrait(state, faction, 'Just')) return true
  if (ambition === 'Empath' && hasTrait(state, faction, 'Violent')) return true
  // Academic (Archivist) is the same rule again, on Tycoon — the Archivist's other trait, and
  // word-for-word identical on the card.
  if (ambition === 'Tycoon' && hasTrait(state, faction, 'Academic')) return true
  return false
}

/**
 * The rules version from which a leader whose card gives no Power for second place takes none for a
 * tie for first, in which "all tied players get second place" (rulebook p18). Before it they took
 * the second-place Power. A game begun then keeps that, so its journal replays (`RULES_VERSION`).
 */
const TIED_FIRST_IS_SECOND_FROM = 42

/**
 * The rules version from which a Cartel's discard after scoring also takes what a mode keeps for a
 * player as if in their slots (`RuleHooks.alsoSpendable`): "cards that hold resources" have slots
 * for them (the official FAQ). Frozen resources are not discarded (campaign rulebook p21). Before
 * it the discard read the slots alone, and a game begun then keeps that (`RULES_VERSION`).
 */
const CARTEL_READS_CARDS_FROM = 42

/**
 * The rules version from which a game tied on Power is won by the tied player earliest in turn
 * order (rulebook p18, Step 3). Before it the first of them by seat won, and a game begun then
 * keeps that (`RULES_VERSION`).
 */
const WIN_TIE_BY_TURN_ORDER_FROM = 42

/**
 * Lavish (Fuel Drinker): all your Fuel is discarded once Tycoon has been declared this scoring.
 *
 * Note this fires whether or not the Fuel Drinker had anything to do with Tycoon — the card is a
 * flat downside on the ambition being scored at all. HRF keys on `game.declared.contains(Tycoon)`
 * (game-common.scala:2670); the card says "was scored", which for a declared ambition is the
 * same moment.
 */
function applyLavish(state: GameState): GameState {
  if (!state.declared.some((d) => d.ambition === 'Tycoon')) return state
  let resources = state.resources
  const log = [...state.log]
  for (const faction of state.factions) {
    if (!hasTrait(state, faction, 'Lavish')) continue
    const capacity = slotsOf(state, faction)
    const fuel = heldTokens(resources, capacity).filter(
      (t) => parseResourceToken(t).resource === 'Fuel',
    )
    if (fuel.length === 0) continue
    for (const token of fuel) resources = spendToken(resources, token)
    log.push(`${faction} discarded ${fuel.length} Fuel (their leader)`)
  }
  return { ...state, resources, log }
}

/**
 * The Cartels' scoring clause: "After **scoring**, Rivals discard all <resource>" (`CARTELS`).
 *
 * **Unconditional** — the sentence carries no Tycoon gate, and the timing decision (docs/13) is
 * the verbatim reading: every chapter scoring while the card is held, whether or not Tycoon was
 * declared. The tokens go to the supply via `spendToken`, which is the physical card's "onto the
 * card": the supply then counts for the holder through `metric`'s claim, so a held Cartel
 * snowballs — rivals' discards feed next chapter's Tycoon count.
 *
 * Runs after `applyLavish` — the leader discards its own holder's Fuel first, the Cartel then
 * strips the rivals. The two only overlap on log order; the destination zone is the same supply
 * either way.
 *
 * A mode may have one wait (`RuleHooks.cartelWaits`), and resolve it later (`cartelDiscard`).
 */
function applyCartels(state: GameState): GameState {
  return discardToCartels(
    state,
    CARTELS.filter(([, resource]) => state.hooks.cartelWaits?.(state, resource) !== true),
  )
}

/** The discard after scoring of the Cartel of `resource`, for a mode that had it wait. */
export function cartelDiscard(state: GameState, resource: Resource): GameState {
  return discardToCartels(
    state,
    CARTELS.filter(([, r]) => r === resource),
  )
}

function discardToCartels(state: GameState, cartels: typeof CARTELS): GameState {
  let resources = state.resources
  const log = [...state.log]
  for (const [card, resource] of cartels) {
    const holder = state.factions.find((f) => hasGuild(state, f, card))
    if (holder === undefined) continue
    for (const faction of state.factions) {
      if (faction === holder) continue
      const onCards = state.rulesVersion >= CARTEL_READS_CARDS_FROM ? state.hooks.alsoSpendable?.(state, faction) : undefined
      const tokens = [...heldTokens(resources, slotsOf(state, faction)), ...(onCards ?? [])].filter(
        (t) => parseResourceToken(t).resource === resource,
      )
      if (tokens.length === 0) continue
      for (const token of tokens) resources = spendToken(resources, token)
      log.push(`${faction} discarded ${tokens.length} ${resource} (${courtCard(card).name})`)
    }
  }
  if (resources === state.resources) return state
  return { ...state, resources, log }
}

/**
 * Empty every faction's `pile`, sending each figure home to its **own** colour's reserve.
 *
 * Trophies and captives are Rival pieces, so the holder is not the owner — the figure id carries
 * the colour that has to get it back (`parseFigureId`), exactly as Press Gang does when it releases
 * a captive (`standard-actions.ts:2061`). What the holder has `kept` stays. A destroyed piece may
 * have somewhere else to go than its supply (`home`).
 */
function returnPile(
  figures: GameState['figures'],
  factions: readonly FactionId[],
  pile: (f: FactionId) => LocationId,
  kept: (f: FactionId) => readonly string[] = () => [],
  home: (id: string) => LocationId = (id) => Location.reserve(parseFigureId(id).color),
): GameState['figures'] {
  let next = figures
  for (const faction of factions) {
    const stays = kept(faction)
    for (const id of contentsOf(next, pile(faction)).filter((id) => !stays.includes(id))) {
      next = move(next, id, home(id))
    }
  }
  return next
}

/** Power a mode gives a player as an ambition is scored, beside what a place pays (`ambitionBonuses`). */
export interface AmbitionBonus {
  readonly faction: FactionId
  readonly power: number
  /** What it is for, to go after "for". */
  readonly why: string
}

/**
 * What a mode adds to each player as `ambition` is scored, placed or not (`RuleHooks.ambitionBonus`):
 * the campaign's Banners of Hegemony, on Warlord.
 */
export function ambitionBonuses(state: GameState, ambition: Ambition): readonly AmbitionBonus[] {
  return state.factions.flatMap((faction) => {
    // A player the ambition pays nothing takes none of its bonus either.
    if (!scoresPower(state, faction, ambition)) return []
    const got = state.hooks.ambitionBonus?.(state, faction, ambition)
    return got === undefined || got.power === 0 ? [] : [{ faction, power: got.power, why: got.why }]
  })
}

/** Those, into `power` and `log`, after the places. */
function payBonuses(
  state: GameState,
  ambition: Ambition,
  power: Partial<Record<FactionId, number>>,
  log: string[],
): void {
  for (const got of ambitionBonuses(state, ambition)) {
    power[got.faction] = (power[got.faction] ?? 0) + got.power
    log.push(`${got.faction} gained ${got.power} power as ${ambition} was scored, for ${got.why}`)
  }
}

/**
 * The bonus city Power a win pays `faction`: 2 with fewer than two cities left on the board, 5 with
 * none.
 */
const cityBonus = (state: GameState, faction: FactionId): number =>
  (citiesInReserve(state, faction) < 2 ? 2 : 0) + (citiesInReserve(state, faction) < 1 ? 3 : 0)

/** Where one player stands in an ambition, or the out-of-play resources do (`ambitionStandings`). */
export interface Standing {
  /** The player, or null for the out-of-play resources of two players. */
  readonly faction: FactionId | null
  readonly value: number
  /** `tied` is level for first, which no one then takes. Undefined for a count that takes no place. */
  readonly place: 'first' | 'tied' | 'second' | undefined
  /**
   * What the place pays, by the markers in the box: 0 with none there, and to the out-of-play
   * resources.
   */
  readonly power: number
  /** How much of it is bonus city Power. */
  readonly cities: number
  /**
   * Why the place pays less than it does as a rule: the player's `leader`, a mode that pays a first
   * place as `second` (`RuleHooks.firstPaysSecond`), or one that pays them `nothing`
   * (`RuleHooks.scoresPower`).
   */
  readonly less: 'leader' | 'second' | 'nothing' | undefined
}

/**
 * Where everyone stands in `ambition` as the table is now, the most first and those level in seat
 * order. A count of nothing is left out. It is for an ambition every player is ranked in alone:
 * `scoreAsOne` is for one scored for a group.
 *
 * `performScore` pays by it, and it changes nothing, so the screens show what the scoring will do.
 *
 * **The two-player phantom is ranked as a rival with no seat, spelled `null`.** p19 "Two-Player
 * Scoring": the six out-of-play resources count *as if a third player had them*. So it competes on
 * exactly the terms everyone else does. It can take first or second and deny a real player the
 * Power, and the only thing it cannot do is receive any. `phantomHolding` is 0 above two players,
 * where the entry is left out with every other 0.
 */
export function ambitionStandings(state: GameState, ambition: Ambition): readonly Standing[] {
  const markers = state.declared.filter((d) => d.ambition === ambition).map((d) => d.marker)
  const high = markers.reduce((n, m) => n + m.high, 0)
  const low = markers.reduce((n, m) => n + m.low, 0)
  const scores: { readonly faction: FactionId | null; readonly value: number }[] = [
    ...state.factions.map((f) => ({ faction: f as FactionId | null, value: metric(state, f, ambition) })),
    { faction: null, value: phantomHolding(state, ambition) },
  ]
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value)
  const at = (value: number | undefined): number => scores.filter((s) => s.value === value).length
  const max = scores[0]?.value
  const leads = at(max) === 1
  const runner = scores.find((s) => s.value !== max)?.value

  const pays = (f: FactionId | null, place: Standing['place']): Pick<Standing, 'power' | 'cities' | 'less'> => {
    const none = { power: 0, cities: 0 }
    if (f === null || place === undefined || markers.length === 0) return { ...none, less: undefined }
    // A mode may rank a player and pay them nothing (`RuleHooks.scoresPower`).
    if (!scoresPower(state, f, ambition)) return { ...none, less: 'nothing' }
    if (place === 'first') {
      // Just (Elder, on Tyrant) and Violent (Warrior, on Empath) replace a first place outright
      // with the second-place value. HRF reassigns `p` wholesale (game-common.scala:2397), which
      // is what the card means by "don't get bonus city Power": the city bonus goes too.
      if (demotesFirst(state, f, ambition)) return { power: low, cities: 0, less: 'leader' }
      // A mode may pay a first place as second (`RuleHooks.firstPaysSecond`), the bonus gone too.
      if (firstPaysSecond(state, f, ambition)) return { power: low, cities: 0, less: 'second' }
      const cities = cityBonus(state, f)
      return { power: high + cities, cities, less: undefined }
    }
    // Proud (Noble): "you only gain Power if you get first place (not tied)". A tie is explicitly
    // not first place, so a Proud faction takes nothing from one, nor from second. Nor does a
    // leader whose card gives nothing for second place (game-common.scala:2483), which a tie for
    // first is.
    const demoted = (place === 'second' || state.rulesVersion >= TIED_FIRST_IS_SECOND_FROM) && demotesFirst(state, f, ambition)
    return demoted || hasTrait(state, f, 'Proud') ? { ...none, less: 'leader' } : { power: low, cities: 0, less: undefined }
  }

  return scores.map(({ faction, value }) => {
    const place =
      value === max ? (leads ? 'first' : 'tied') : leads && value === runner && at(runner) === 1 ? 'second' : undefined
    return { faction, value, place, ...pays(faction, place) }
  })
}

/** How an ambition scored for a group as one player comes out (`scoreAsOne`). */
export interface GroupScore extends ScoringGroup {
  /** What the group's members count to together. */
  readonly total: number
  /**
   * Who is first, untied: the group, a player outside it, or the out-of-play resources of two
   * players. `tied` where it is shared, and undefined where nobody counts anything.
   */
  readonly first: 'group' | 'rival' | 'phantom' | 'tied' | undefined
  /** The players level for first place where it is shared, each member of a group that is level. */
  readonly tied: readonly FactionId[]
  /** First and second place of every marker in the box, together. */
  readonly pot: number
  /**
   * What each player is paid. A player who is paid nothing by a rule of their own is in it, with 0.
   */
  readonly paid: Readonly<Partial<Record<FactionId, number>>>
  /**
   * The player with the most by their own count, untied: who has won the ambition for everything
   * but its Power.
   */
  readonly ownWin: FactionId | undefined
}

/**
 * How `ambition` comes out where a mode scores it for a group as one player
 * (`RuleHooks.scoresAsOne`), as the table stands now. Undefined where none does.
 *
 *   - The group's members put their counts together, and rank as one against every other player and
 *     the out-of-play resources of two players.
 *   - Only an untied first place pays. A tie pays nobody, and so does second place.
 *   - The group is paid first and second place, split evenly. What does not divide is lost, and no
 *     member gets bonus city Power.
 *   - A player outside it is paid first and second place twice over, and their bonus city Power
 *     once. One whom a mode pays as second for a first place is paid second place, once.
 *
 * It reads and changes nothing, so the screens show what the scoring will do. The leaders' traits
 * that change a place's Power are not read: no game has both leaders and a group.
 */
export function scoreAsOne(state: GameState, ambition: Ambition): GroupScore | undefined {
  const group = state.hooks.scoresAsOne?.(state, ambition)
  if (group === undefined) return undefined
  const { members } = group
  const markers = state.declared.filter((d) => d.ambition === ambition).map((d) => d.marker)
  const low = markers.reduce((n, m) => n + m.low, 0)
  const pot = markers.reduce((n, m) => n + m.high, low)
  const count = (f: FactionId): number => metric(state, f, ambition)
  const most = <T>(all: readonly { readonly who: T; readonly value: number }[]): readonly T[] => {
    const max = Math.max(0, ...all.map((s) => s.value))
    return max === 0 ? [] : all.filter((s) => s.value === max).map((s) => s.who)
  }
  const phantom = { who: null, value: phantomHolding(state, ambition) }
  const own = most<FactionId | null>([...state.factions.map((f) => ({ who: f, value: count(f) })), phantom])
  const ownWin = own.length === 1 && own[0] !== null ? own[0] : undefined

  const total = members.reduce((n, f) => n + count(f), 0)
  const rivals = state.factions.filter((f) => !members.includes(f))
  const leaders = most<FactionId | 'group' | null>([
    { who: 'group', value: total },
    ...rivals.map((f) => ({ who: f, value: count(f) })),
    phantom,
  ])
  const result = { ...group, total, pot, ownWin, tied: [] }
  if (leaders.length === 0) return { ...result, first: undefined, paid: {} }
  if (leaders.length > 1) {
    const tied = leaders.flatMap((who) => (who === 'group' ? members : who === null ? [] : [who]))
    return { ...result, first: 'tied', tied, paid: {} }
  }
  const first = leaders[0]!
  if (first === null) return { ...result, first: 'phantom', paid: {} }
  // A mode may rank a player and pay them nothing (`RuleHooks.scoresPower`). Nobody else gets more.
  const pay = (f: FactionId, power: number): number => (scoresPower(state, f, ambition) ? power : 0)
  if (first !== 'group') {
    // One paid as second for a first place has second place alone here, not twice over (FAQ).
    const won = firstPaysSecond(state, first, ambition) ? low : 2 * pot + cityBonus(state, first)
    return { ...result, first: 'rival', paid: { [first]: pay(first, won) } }
  }
  const share = Math.floor(pot / members.length)
  return { ...result, first: 'group', paid: Object.fromEntries(members.map((f) => [f, pay(f, share)])) }
}

/**
 * The log's lines for an ambition scored for a group as one player. The chapter report reads them,
 * so a change here is a change there (`chapter-report.ts` in the web app).
 */
function groupLines(ambition: Ambition, { name, total, first, pot, paid, ownWin }: GroupScore): readonly string[] {
  const got = Object.entries(paid) as readonly (readonly [FactionId, number])[]
  const own = first === 'rival' || ownWin === undefined ? [] : [`${ownWin} won ${ambition} by their own count`]
  switch (first) {
    case undefined:
      return [`No one scored ${ambition}`]
    case 'phantom':
      return [`the out-of-play resources lead ${ambition}; no one takes first`]
    case 'tied':
      return [`the ${name}'s ${ambition} was tied, so it pays no power`, ...own]
    case 'rival':
      return got.map(([f, power]) =>
        power === 0
          ? `${f} won ${ambition} against the ${name} but takes no power`
          : `${f} won ${ambition} against the ${name} for ${power} power`,
      )
    case 'group':
      return [
        `the ${name} won ${ambition} with ${total}, for ${pot} power split evenly among ${got.length}`,
        ...got.map(([f, power]) =>
          power === 0 ? `${f} takes no power from the ${name}'s ${ambition}` : `${f} gained ${power} power from the ${name}'s ${ambition}`,
        ),
        ...own,
      ]
  }
}

/**
 * The log's line for a place in an ambition. The chapter report reads them, as it does a group's.
 */
function placeLine(ambition: Ambition, { faction, place, power, less }: Standing): string {
  switch (place) {
    case 'first':
      if (faction === null) return `the out-of-play resources lead ${ambition}; no one takes first`
      if (less === 'nothing') return `${faction} won ${ambition} but takes no power`
      if (less === 'leader') return `${faction} won ${ambition} but takes only ${power} power (their leader)`
      if (less === 'second') return `${faction} won ${ambition} but takes only ${power} power, as second place does`
      return `${faction} won ${ambition} for ${power} power`
    default: {
      const placed = place === 'tied' ? `tied ${ambition}` : `placed second in ${ambition}`
      if (faction === null) return `the out-of-play resources ${place === 'tied' ? 'tie' : 'place second in'} ${ambition}`
      if (less === 'nothing') return `${faction} ${placed} but takes no power`
      if (less === 'leader') return `${faction} ${placed} but takes no power (their leader)`
      return `${faction} ${placed} for ${power} power`
    }
  }
}

function performScore(state: GameState): RuleResult {
  const power: Partial<Record<FactionId, number>> = { ...state.power }
  const log = [...state.log]
  const winners: FactionId[] = []
  const ambitionWins: AmbitionWin[] = []
  const ambitionPlaces: AmbitionPlaces[] = []
  /* Which ambitions actually resolved — see the cleanup after this loop. */
  const scored = new Set<Ambition>()

  for (const ambition of state.ambitions) {
    if (!state.declared.some((d) => d.ambition === ambition)) continue
    scored.add(ambition)

    const asOne = scoreAsOne(state, ambition)
    if (asOne !== undefined) {
      for (const [f, got] of Object.entries(asOne.paid) as [FactionId, number][]) power[f] = (power[f] ?? 0) + got
      if (asOne.ownWin !== undefined) {
        winners.push(asOne.ownWin)
        ambitionWins.push({ faction: asOne.ownWin, ambition, power: asOne.paid[asOne.ownWin] ?? 0 })
      }
      // A player outside the group who wins is the only one paid.
      const outside = asOne.first === 'rival' ? (Object.keys(asOne.paid)[0] as FactionId) : undefined
      ambitionPlaces.push({ ambition, first: outside, tied: asOne.tied, second: undefined })
      log.push(...groupLines(ambition, asOne))
      payBonuses(state, ambition, power, log)
      continue
    }

    const standings = ambitionStandings(state, ambition)
    const at = (place: Standing['place']): readonly (FactionId | null)[] =>
      standings.filter((s) => s.place === place).map((s) => s.faction)
    if (standings.length === 0) log.push(`No one scored ${ambition}`)
    ambitionPlaces.push({
      ambition,
      first: at('first')[0] ?? undefined,
      tied: at('tied').filter((f) => f !== null),
      second: at('second')[0] ?? undefined,
    })
    for (const standing of standings) {
      const { faction, place, power: got } = standing
      if (place === undefined) continue
      log.push(placeLine(ambition, standing))
      if (faction === null) continue
      power[faction] = (power[faction] ?? 0) + got
      if (place !== 'first') continue
      winners.push(faction)
      ambitionWins.push({ faction, ambition, power: got })
    }
    payBonuses(state, ambition, power, log)
  }

  /*
   * Chapter-end cleanup, rulebook section 6.2.2 step 1: "If Warlord was scored, return all
   * Trophies. If Tyrant was scored, return all Captives."
   *
   * Three things this gets right that are easy to get wrong:
   *
   *   - The trigger is the ambition being **scored**, not won. It fires on the markers being in
   *     the box, so it happens even when the Qualifying rule left everyone with no power.
   *   - **Everyone** empties the pile, not just the scorer — confirmed on BGG thread 3507253.
   *   - Only the pile the ambition counts is cleared. Scoring Warlord never touches captives.
   *
   * Without this, trophies and captives accumulate for the whole game, so a lead in either becomes
   * permanent and Warlord/Tyrant turn into runaways the real game deliberately resets each chapter.
   * Resources are conspicuously *not* part of this step: they are never returned at chapter end,
   * which is why nothing here touches them. But for those a mode has let a player put in their
   * Captives box (`captiveTokens`), which are Captives, and go back to the supply with the rest.
   * A mode may have a player keep some of their Captives (`RuleHooks.keepsCaptives`).
   */
  let figures = state.figures
  let resources = state.resources
  if (scored.has('Warlord')) {
    figures = returnPile(figures, state.factions, Location.trophies, () => [], (id) => destroyedHome(state, id))
  }
  const kept = (f: FactionId): readonly string[] => state.hooks.keepsCaptives?.(state, f) ?? []
  if (scored.has('Tyrant')) {
    figures = returnPile(figures, state.factions, Location.captives, kept)
    for (const f of state.factions) {
      for (const token of captiveTokens(resources, f).filter((t) => !kept(f).includes(t))) resources = spendToken(resources, token)
    }
  }
  if (figures !== state.figures || resources !== state.resources) {
    const kinds = [
      ...(scored.has('Warlord') ? ['trophies'] : []),
      ...(scored.has('Tyrant') ? ['captives'] : []),
    ]
    const stayed = scored.has('Tyrant') ? state.factions.filter((f) => kept(f).length > 0) : []
    const except = stayed.map((f) => `, except ${kept(f).length} captive${kept(f).length === 1 ? '' : 's'} ${f} kept`)
    log.push(`Chapter cleanup: all ${kinds.join(' and ')} returned${except.join('')}`)
  }

  return {
    state: applyCartels(applyLavish({ ...state, power, winners, ambitionWins, ambitionPlaces, log, figures, resources })),
    continue: C.then(CheckWin()),
  }
}

function performCheckWin(state: GameState): RuleResult {
  const threshold = 39 - state.factions.length * 3
  const maxPower = Math.max(...state.factions.map((f) => state.power[f] ?? 0))
  const finalChapter = state.chapter >= CHAPTERS_IN_GAME

  if (maxPower >= threshold || finalChapter) {
    const level = state.factions.filter((f) => (state.power[f] ?? 0) === maxPower)
    const byTurn = state.rulesVersion >= WIN_TIE_BY_TURN_ORDER_FROM
    const winner = byTurn ? firstInTurnOrder(state, level) : level[0]!
    const others = level.filter((f) => f !== winner)
    const tie = byTurn && others.length > 0 ? `, level with ${others.join(' and ')} and ahead in turn order` : ''
    const reason =
      maxPower >= threshold
        ? `${winner} reached ${maxPower} power (threshold ${threshold})${tie}`
        : `game ended after ${CHAPTERS_IN_GAME} chapters; ${winner} leads with ${maxPower} power${tie}`
    return {
      state: { ...state, isOver: true, winners: [winner] },
      continue: C.gameOver([winner], reason),
    }
  }
  return { state, continue: C.milestone('chapter end', StartChapter()) }
}

// --- module ----------------------------------------------------------------

export const AmbitionsModule: RuleModule = {
  id: 'ambitions',
  perform(state: GameState, action: Action): RuleResult {
    switch (action.type) {
      case 'ambition/check-declare':
        return performCheckDeclare(
          state,
          action['faction'] as FactionId,
          action['suit'] as string,
          action['strength'] as number,
          action['pips'] as number,
        )
      case 'ambition/farseers-look':
        return {
          state,
          continue: farseersSwapAsk(
            state,
            action['faction'] as FactionId,
            action['rival'] as FactionId,
            action['then'] as Action,
          ),
        }
      case 'ambition/farseers-take':
        return {
          state,
          continue: farseersGiveAsk(
            state,
            action['faction'] as FactionId,
            action['rival'] as FactionId,
            action['their'] as string,
            action['then'] as Action,
          ),
        }
      case 'ambition/farseers-give': {
        const faction = action['faction'] as FactionId
        const rival = action['rival'] as FactionId
        const their = action['their'] as string
        const mine = action['mine'] as string
        let cards = move(state.cards, their, CardLocation.hand(faction))
        cards = move(cards, mine, CardLocation.hand(rival))
        return {
          state: {
            ...state,
            cards,
            log: [...state.log, `${faction} swapped a card with ${rival} (Farseers)`],
          },
          continue: C.then(action['then'] as Action),
        }
      }
      case 'ambition/farseers-skip':
        return { state, continue: C.then(action['then'] as Action) }
      case 'ambition/declare':
        return performDeclare(
          state,
          action['faction'] as FactionId,
          action['ambition'] as Ambition,
          action['suit'] as string,
          action['pips'] as number,
        )
      case 'ambition/skip-declare':
        return {
          state,
          continue: C.then(
            Prelude(
              action['faction'] as FactionId,
              action['suit'] as Suit,
              action['pips'] as number,
            ),
          ),
        }
      case 'ambition/score':
        return performScore(state)
      case 'ambition/check-win':
        return performCheckWin(state)
      default:
        return unhandled(state)
    }
  },
}
