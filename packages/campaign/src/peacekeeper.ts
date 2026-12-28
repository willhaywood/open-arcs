/**
 * The Peacekeeper (Fate 15, Act II): a fate drawn for Act II, who gives up Weapons, takes them out
 * of the galaxy's hands, and holds the worlds that make them (docs/28 section 3). Kept for Act III,
 * it is `peaceful-reach.ts`.
 *
 *   - **Setup** (objective card, setup side): with two players, the Weapons on the Warlord box go
 *     back to the supply; clear all Outrage; provoke Weapon Outrage; gain Oath of Peace and Arsenal
 *     Keepers; replenish the fleet.
 *   - **Objective**: the marker starts at 18 with two players, 16 with three and 14 with four. At
 *     the end of each chapter, 1 for each Weapon they have, and 1 for each Weapons planet they
 *     control, the Empire's counted as the First Regent's.
 *   - **Oath of Peace** (lore): every Trophy its holder gains but Blight goes back. They may not
 *     declare Warlord, and take no Power for it, though they still place. They may not change the
 *     Imperial Policy to War or enforce War.
 *   - **Arsenal Keepers** (Guild, Weapon, protected): a Weapon its holder takes, even for the
 *     Imperial Trust, may go on it instead. Weapons there are frozen, and 2 keys each to raid.
 *
 * Where the cards leave a choice, this file reads them as docs/28 section 3 settles:
 *
 *   - **Weapons they have** are every Weapon in their play area (p27): their slots, Arsenal
 *     Keepers, the Imperial Trust while First Regent (`alsoHolds`), and the Weapon supply while
 *     they hold the Weapon Cartel.
 *   - **A Trophy goes back to its owner**, from wherever it was gained, as scoring sends it
 *     (`returnPile`, `ambitions.ts`). A city that comes home and covers a slot has its owner
 *     settle their slots before play goes on (base rulebook p17), asked once play is between steps.
 *   - **Taking a Weapon** is gaining one, stealing one, collecting one for the Trust, and being
 *     given one. Arsenal Keepers' holder is asked about each, once, before their slots are settled
 *     (`RuleHooks.beforeSettle`), on a steal as it is placed (`stealInto`), and otherwise as soon as
 *     play is between steps (`interrupt`), for a gain that settles nothing.
 *   - **Arsenal Keepers lost** to its holder's Weapon Outrage takes its Weapons back to the supply
 *     (base rulebook p17), as the Merchant League does.
 *
 * The Resolution card is `PEACEKEEPER_ACT_TWO.resolve`. The cards it names are Act III's, so
 * neither side of it is applied yet (`effects.ts`).
 *
 * This file imports none of `laws.ts`, `edicts.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  ARSENAL_KEEPERS,
  Continue as C,
  CourtPile,
  Location,
  OATH_OF_PEACE,
  ResourceSlot,
  cartelSupply,
  clearOutrage,
  contentsOf,
  countResource,
  destroyedHome,
  hasGuild,
  hasLore,
  heldTokens,
  isFaction,
  isResourceToken,
  move,
  openSlots,
  outragedResources,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  pieceName,
  place,
  planetResource,
  provokeOutrage,
  register,
  slotsOf,
  withArticle,
} from '@arcs/engine'
import type { Action, Ambition, Continue, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { controls } from './control.js'
import { applyEffects } from './effects.js'
import type { Effect } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { replenishNext } from './replenish.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players: the clock on the objective card. */
export const PEACEKEEPER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 18, 3: 16, 4: 14 }

/** "Advance 1 for each Weapon you have", at the end of a chapter. */
export const FOR_A_WEAPON = 1

/** "Advance 1 for each Weapons planet you control", at the end of a chapter. */
export const FOR_A_WEAPONS_PLANET = 1

/** The Weapons on Arsenal Keepers: a pile in the resource tracker. */
export const ARSENAL = 'arsenal'

/** Arsenal Keepers' raid cost, in keys, for each Weapon on it. */
export const ARSENAL_RAID_KEYS = 2

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const isWeapon = (token: string): boolean => isResourceToken(token) && parseResourceToken(token).resource === 'Weapon'

// --- Arsenal Keepers -----------------------------------------------------------------------------

/** The player holding Arsenal Keepers, if anyone is. */
export function arsenalHolder(state: GameState): FactionId | undefined {
  return state.factions.find((f) => hasGuild(state, f, ARSENAL_KEEPERS))
}

/** The Weapons on Arsenal Keepers. None in a game without the card. */
export function arsenalTokens(state: Pick<GameState, 'resources'>): readonly string[] {
  return state.resources.contents.has(ARSENAL) ? contentsOf(state.resources, ARSENAL) : []
}

/** The Weapons on Arsenal Keepers, for its holder. Empty for anyone else. */
export function arsenalOf(state: GameState, faction: FactionId): readonly string[] {
  return arsenalHolder(state) === faction ? arsenalTokens(state) : []
}

/** For the `alsoHolds` hook: the Weapons on the card are its holder's, frozen (p27). */
export function arsenalHolding(state: GameState, faction: FactionId, resource: Resource): number | undefined {
  if (arsenalHolder(state) !== faction) return undefined
  return resource === 'Weapon' ? arsenalTokens(state).length : 0
}

/** For the `alsoRaidable` hook: the Weapons on the card, 2 keys each. Alike, so one is offered at a time. */
export function arsenalRaidable(state: GameState, faction: FactionId): readonly { token: string; keys: number }[] {
  const first = arsenalOf(state, faction)[0]
  return first === undefined ? [] : [{ token: first, keys: ARSENAL_RAID_KEYS }]
}

/** For the frozen resources a rival may steal or take (`frozenOf`, `edicts.ts`). */
export function arsenalFrozen(state: GameState, faction: FactionId): readonly { token: string; from: string }[] {
  return arsenalOf(state, faction).map((token) => ({ token, from: 'Arsenal Keepers' }))
}

/**
 * For the `cardLost` hook: Arsenal Keepers lost to its holder's Weapon Outrage, the one way a
 * protected card leaves play (p27) but for the failed side of the Resolution card. "If the card is
 * discarded, its resources return to the supply" (base rulebook p17). Undefined for any other card.
 */
export function arsenalLost(state: GameState, faction: FactionId, card: string): GameState | undefined {
  if (card !== ARSENAL_KEEPERS) return undefined
  const tokens = arsenalTokens(state)
  if (tokens.length === 0) return undefined
  let resources = state.resources
  for (const id of tokens) resources = move(resources, id, ResourceSlot.supply('Weapon'))
  return {
    ...said(state, `${faction}'s ${count(tokens.length, 'Weapon')} on Arsenal Keepers went back to the supply`),
    resources,
  }
}

/** The Weapons a player has just taken or holds: in their slots, and waiting for one. */
function weaponsTaken(state: GameState, faction: FactionId): string[] {
  const overflow = ResourceSlot.overflow(faction)
  const waiting = state.resources.contents.has(overflow) ? contentsOf(state.resources, overflow) : []
  return [...heldTokens(state.resources, slotsOf(state, faction)), ...waiting].filter(isWeapon)
}

/**
 * The Weapons Arsenal Keepers' holder has taken and not been asked about. None until the
 * `interrupt` has noted the Weapons they held as they gained the card, which they did not take.
 */
function unasked(state: GameState, faction: FactionId): string[] {
  const noted = campaignState(state).arsenal
  if (noted === undefined || noted.holder !== faction) return []
  return weaponsTaken(state, faction).filter((t) => !noted.kept.includes(t))
}

const Arsenal = (faction: FactionId, token: string, onto: boolean, then: Action): Action => ({
  type: 'campaign/arsenal',
  faction,
  token,
  onto,
  then,
  label: onto ? 'Put the Weapon on Arsenal Keepers' : 'Keep the Weapon',
})

/** "When you take a Weapon, you may put it on this card instead": on the card, or kept. */
function arsenalAsk(faction: FactionId, token: string, then: Action): Continue {
  return C.ask(
    faction,
    [Arsenal(faction, token, true, then), Arsenal(faction, token, false, then)],
    'Arsenal Keepers: you took a Weapon. Put it on the card, frozen and 2 keys to raid, or keep it?',
  )
}

/**
 * For the `beforeSettle` hook: a Weapon Arsenal Keepers' holder has taken and not been asked
 * about, asked before their slots are settled, so that a Weapon with no slot to go to can go on the
 * card rather than be discarded.
 */
export function arsenalBeforeSettle(state: GameState, faction: FactionId, then: Action): Continue | undefined {
  if (arsenalHolder(state) !== faction) return undefined
  const fresh = unasked(state, faction)[0]
  return fresh === undefined ? undefined : arsenalAsk(faction, fresh, then)
}

/**
 * For the `stealInto` hook: a Weapon Arsenal Keepers' holder steals is placed as any stolen
 * resource is, in an open slot or waiting for one, and they are asked about it at once.
 */
export function stealIntoArsenal(state: GameState, thief: FactionId, token: string, then: Action): RuleResult | undefined {
  if (arsenalHolder(state) !== thief || !isWeapon(token)) return undefined
  const open = openSlots(state.resources, slotsOf(state, thief))[0]
  const resources = move(state.resources, token, open ?? ResourceSlot.overflow(thief))
  return { state: { ...state, resources }, continue: arsenalAsk(thief, token, then) }
}

/**
 * For the `interrupt` hook, between steps. A player who has just gained Arsenal Keepers did not
 * take the Weapons they already hold, which are noted. Those that have since left the holder's
 * slots are forgotten, so a Weapon taken again is asked about again. And a Weapon taken by a gain
 * that settles nothing is asked about before the next step, which goes on once it is answered.
 */
export function catchArsenal(state: GameState, next: Continue): RuleResult | undefined {
  const holder = arsenalHolder(state)
  const noted = campaignState(state).arsenal
  if (holder === undefined) {
    return noted === undefined ? undefined : { state: withCampaignState(state, { arsenal: undefined }), continue: next }
  }
  const taken = weaponsTaken(state, holder)
  if (noted === undefined || noted.holder !== holder) {
    return { state: withCampaignState(state, { arsenal: { holder, kept: taken } }), continue: next }
  }
  if (noted.kept.some((t) => !taken.includes(t))) {
    const kept = noted.kept.filter((t) => taken.includes(t))
    return { state: withCampaignState(state, { arsenal: { holder, kept } }), continue: next }
  }
  if (next.kind !== 'then') return undefined
  const fresh = unasked(state, holder)[0]
  return fresh === undefined ? undefined : { state, continue: arsenalAsk(holder, fresh, next.action) }
}

function performArsenal(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const token = action['token'] as string
  const then = action['then'] as Action
  if (arsenalHolder(state) !== faction) throw new Error(`${faction} does not hold Arsenal Keepers`)
  if (!unasked(state, faction).includes(token)) throw new Error(`${token} is not a Weapon ${faction} has just taken`)
  const next =
    action['onto'] === true
      ? said(
          { ...state, resources: move(state.resources, token, ARSENAL) },
          `${faction} put a Weapon on Arsenal Keepers`,
        )
      : withCampaignState(state, { arsenal: { holder: faction, kept: [...(campaignState(state).arsenal?.kept ?? []), token] } })
  return { state: next, continue: overflowThen(next, faction, then) }
}

/**
 * Collecting for the Imperial Trust (p20): a Weapon its holder takes from a rival "even when you
 * are taking it for the Imperial Trust". Their own Weapon added to the Trust is not taken.
 */
export function asksOnCollect(state: GameState, faction: FactionId, payer: FactionId, resource: Resource): boolean {
  return resource === 'Weapon' && payer !== faction && arsenalHolder(state) === faction
}

/** The collected Weapon onto Arsenal Keepers, in place of the Trust. */
export function collectOntoArsenal(state: GameState, faction: FactionId, token: string): GameState {
  return said({ ...state, resources: move(state.resources, token, ARSENAL) }, `${faction} put it on Arsenal Keepers instead`)
}

// --- Oath of Peace -------------------------------------------------------------------------------

/** The player holding Oath of Peace, if anyone is. */
export function oathHolder(state: GameState): FactionId | undefined {
  return state.factions.find((f) => hasLore(state, f, OATH_OF_PEACE))
}

/**
 * For the `mayDeclare` and `scoresPower` hooks: "You cannot declare Warlord, and you gain no Power
 * from scoring it." They still place, and so may keep a rival from a place.
 */
export function oathForbids(state: GameState, faction: FactionId, ambition: Ambition): false | undefined {
  return ambition === 'Warlord' && hasLore(state, faction, OATH_OF_PEACE) ? false : undefined
}

/**
 * "Scrap this if you are not the Peacekeeper." A Summit may give it to another player, once a kept
 * Caretaker has set lore free (`summit.ts`).
 */
export function scrapStrayOath(state: GameState): GameState {
  const holder = oathHolder(state)
  if (holder === undefined || campaignState(state).fates[holder] === 'peacekeeper') return state
  const scrapped = said(state, `${holder} is not the Peacekeeper: Oath of Peace was scrapped`)
  return applyEffects(scrapped, holder, 'peacekeeper', [{ kind: 'scrap', cards: [OATH_OF_PEACE], named: 'Oath of Peace' }])
}

/** "You cannot change Imperial Policy to War, and you cannot enforce Imperial War Policy." */
export function oathForbidsWar(state: GameState, faction: FactionId): boolean {
  return hasLore(state, faction, OATH_OF_PEACE)
}

/**
 * For the `interrupt` hook, between steps: "Return every Trophy you gain, except Blight." Each goes
 * home as scoring sends it (`returnPile`, `ambitions.ts`), and a player whose city came home is
 * noted, to settle their slots (base rulebook p17).
 */
export function keepOath(state: GameState, next: Continue): RuleResult | undefined {
  const holder = oathHolder(state)
  if (holder === undefined) return undefined
  const trophies = contentsOf(state.figures, Location.trophies(holder)).filter((id) => parseFigureId(id).piece !== 'Blight')
  if (trophies.length === 0) return undefined
  let figures = state.figures
  const waiting = campaignState(state).oathSettles
  const owners = [...(waiting?.owners ?? [])]
  for (const id of trophies) {
    const { color, piece } = parseFigureId(id)
    figures = move(figures, id, destroyedHome(state, id))
    if (piece === 'City' && isFaction(color) && !owners.includes(color)) owners.push(color)
  }
  const names = trophies.map((id) => {
    const { color, piece } = parseFigureId(id)
    return withArticle(pieceName(color, piece))
  })
  const returned = said({ ...state, figures }, `${holder} returned ${names.join(', ')} (Oath of Peace)`)
  const settles = owners.length === 0 ? waiting : { owners, resume: waiting?.resume }
  return { state: withCampaignState(returned, { oathSettles: settles }), continue: next }
}

const OathResume = (faction: FactionId): Action => ({ type: 'campaign/oath-resume', faction })

/**
 * For the `interrupt` hook, between steps: each player a city of whose came home settles their
 * slots before play goes on, one at a time. What play was about to do is kept, and resumed once
 * the last has settled, as Sycophants' offer is (`planet-breaker.ts`). A settled player is asked
 * nothing.
 */
export function settleOath(state: GameState, next: Continue): RuleResult | undefined {
  const waiting = campaignState(state).oathSettles
  if (waiting === undefined || waiting.resume !== undefined) return undefined
  const owner = waiting.owners[0]!
  const asking = withCampaignState(state, { oathSettles: { ...waiting, resume: next } })
  return { state: asking, continue: overflowThen(asking, owner, OathResume(owner)) }
}

/** An owner has settled: the next is asked, or play goes on. */
function performOathResume(state: GameState, action: Action): RuleResult {
  const waiting = campaignState(state).oathSettles
  const faction = action['faction'] as FactionId
  if (waiting?.resume === undefined || waiting.owners[0] !== faction) {
    throw new Error(`${faction} is not settling their slots for the Oath of Peace`)
  }
  const [, ...owners] = waiting.owners
  if (owners.length === 0) {
    return { state: withCampaignState(state, { oathSettles: undefined }), continue: waiting.resume }
  }
  const next = withCampaignState(state, { oathSettles: { owners, resume: waiting.resume } })
  return { state: next, continue: overflowThen(next, owners[0]!, OathResume(owners[0]!)) }
}

// --- Setup ---------------------------------------------------------------------------------------

/** "With 2 players, return all Weapons in the Warlord ambition box to the supply." */
export function emptyWarlordBox(state: GameState): GameState {
  if (state.factions.length !== 2) return state
  const boxes = ResourceSlot.ambitionBoxes()
  const weapons = state.resources.contents.has(boxes) ? contentsOf(state.resources, boxes).filter(isWeapon) : []
  if (weapons.length === 0) return said(state, 'The Warlord box holds no Weapons')
  let resources = state.resources
  for (const id of weapons) resources = move(resources, id, ResourceSlot.supply('Weapon'))
  return said({ ...state, resources }, `${count(weapons.length, 'Weapon')} on the Warlord box went back to the supply`)
}

/** The setup side of the objective card. It stops to ask for each ship placed. */
function setUpPeacekeeper(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = PEACEKEEPER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Peacekeeper has no objective for ${state.factions.length} players`)
  const opened = said(state, `${faction} is the Peacekeeper: Restrict the Weapons Supply`)
  // Clear all Outrage, then provoke Weapon Outrage: its agent goes on the slot again, and its
  // Weapons and Weapon Guild cards are discarded. Arsenal Keepers comes after, so it stays.
  const cleared = clearOutrage(emptyWarlordBox(opened), faction, outragedResources(opened, faction))
  const provoked = provokeOutrage(cleared, faction, 'Weapon')
  const gained: GameState = {
    ...said(provoked, `${faction} gained Oath of Peace and Arsenal Keepers`, `${faction}'s objective marker starts at ${start}`),
    lores: { ...provoked.lores, [faction]: [...(provoked.lores[faction] ?? []), OATH_OF_PEACE] },
    courtCards: place(provoked.courtCards, [ARSENAL_KEEPERS], CourtPile.secured(faction)),
    resources: provoked.resources.contents.has(ARSENAL) ? provoked.resources : register(provoked.resources, ARSENAL),
  }
  const marked = withCampaignState(gained, { objectives: { ...campaignState(gained).objectives, [faction]: start } })
  return replenishNext(marked, faction, 'campaign/replenish', 'Peacekeeper', then)
}

// --- The objective -------------------------------------------------------------------------------

/** "Each Weapon you have": every one in their play area (p27). */
export function weaponsHeld(state: GameState, faction: FactionId): number {
  return (
    countResource(state.resources, slotsOf(state, faction), 'Weapon') +
    (state.hooks.alsoHolds?.(state, faction, 'Weapon') ?? 0) +
    cartelSupply(state, faction, 'Weapon')
  )
}

/** "Each Weapons planet you control", the Empire's the First Regent's (`controls`). */
export function weaponsPlanets(state: GameState, faction: FactionId): number {
  return state.board.systems.filter((s) => planetResource(state, s) === 'Weapon' && controls(state, faction, s)).length
}

/** What the objective is worth at the end of a chapter. */
export function peacekeeperScore(state: GameState, faction: FactionId): { by: number; why: string } | undefined {
  const weapons = weaponsHeld(state, faction)
  const planets = weaponsPlanets(state, faction)
  const by = weapons * FOR_A_WEAPON + planets * FOR_A_WEAPONS_PLANET
  if (by === 0) return undefined
  const parts = [
    ...(weapons === 0 ? [] : [count(weapons, 'Weapon')]),
    ...(planets === 0 ? [] : [`${count(planets, 'Weapons planet')} controlled`]),
  ]
  return { by, why: parts.join(' and ') }
}

/**
 * Arsenal Keepers into the Court deck, and the Weapons on it back to the supply, or whoever secures
 * it next would have them. The step says only the first: a game begun before it was applied has it
 * in its log.
 */
const keepersToDeck = (faction: FactionId): Effect => ({
  kind: 'custom',
  text: 'add Arsenal Keepers to the Court deck',
  cards: [ARSENAL_KEEPERS],
  apply: (s) =>
    applyEffects(arsenalLost(s, faction, ARSENAL_KEEPERS) ?? s, faction, 'peacekeeper', [
      { kind: 'to-court-deck', cards: [ARSENAL_KEEPERS], named: 'Arsenal Keepers' },
    ]),
})

/**
 * The Peacekeeper in Act II: its setup, its count at each chapter's end, and its Resolution card
 * (`f15-04`).
 */
export const PEACEKEEPER_ACT_TWO: FateAct = {
  setUp: setUpPeacekeeper,
  onChapterEnd: peacekeeperScore,
  resolve: (state, faction, completed) =>
    completed
      ? [{ kind: 'to-court-deck', cards: ['f15-05', 'f15-06'], named: 'the 2 Arms Interests' }]
      : [
          { kind: 'scrap', cards: [OATH_OF_PEACE], named: 'Oath of Peace' },
          ...(hasGuild(state, faction, ARSENAL_KEEPERS) ? [keepersToDeck(faction)] : []),
        ],
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/arsenal':
      return performArsenal(state, action)
    case 'campaign/oath-resume':
      return performOathResume(state, action)
    default:
      return undefined
  }
}
