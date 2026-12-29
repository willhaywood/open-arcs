/**
 * The Caretaker (Fate 5, Act I): who finds the sleeping Golems and wakes them.
 *
 *   - **Setup** (objective card, setup side): gain Golem Beacon, Golem Hearth and Stone-Speakers.
 *     The four Golems are shuffled and one is placed, Sleeping, at the gate of each cluster
 *     without Imperial ships. The Golems law and the Golem Actions law come into force.
 *   - **Objective**: the marker starts at 18 at any count of players. Find the Golems: 2 for each
 *     Golem the Caretaker has, each time they win an ambition. Use the Golems: 2 each time any
 *     player spends a Golem in their Prelude, whether or not they take its action.
 *   - **Golem Beacon** (lore), Awaken in place of an Influence: take the Golems you control from
 *     the map onto your Golem Hearth, and flip them Awake if you are winning a declared ambition.
 *   - **Golem Hearth** (lore): holds any number of Golems, and Awake ones may be spent from it.
 *     Each costs 2 keys to raid. Its Crisis flips every Sleeping Golem off the map Awake.
 *   - **Golems** (law): only the Caretaker takes them from the map. They fill resource slots and
 *     are discarded, arranged and spent like resources, though they are not resources. A Golem
 *     spent or discarded flips Sleeping and goes to a rival's empty slot. At the setup of Act II
 *     and of Act III every Golem flips Awake (`wakeAtSetup`), whoever plays on as the Caretaker.
 *   - **Golem Actions** (law): in their Prelude a player may spend an Awake Golem, and may then
 *     take its action. Warrior: destroy all damaged ships in one system. Protector: repair any
 *     ships. Seeker: a Catapult move from one system. Harvester: gain any resource.
 *
 * Stone-Speakers' ability, which ends its holder's turn on a declaration, is `stone-speakers.ts`.
 * The Resolution card is `CARETAKER_ACT_ONE.resolve`, below, and the four Unstable cards it adds to
 * the Court deck are `unstable.ts`. Its cards for Act II, for a player who keeps it, are
 * `librarians.ts`.
 *
 * A Golem is a token in the resource tracker, `Golem#warrior` and so on, which is how it fills a
 * slot and moves with the arrange board. On the map it stands on a pile of its own at its gate,
 * and on the Hearth on the Hearth's pile. The engine reads it as a token that is not a resource:
 * no ambition counts it and no cost takes it, and when the base rules discard one they release it
 * to its holder's released pile, where `settleGolems` finds it and asks where it goes. Which face
 * is up is the campaign's to keep: `CampaignState.awakeGolems`.
 *
 * Readings this file makes, each in docs/23 section 23:
 *   - "Winning a declared ambition" is first place in one, alone.
 *   - "The Golems you have" are those in your slots and on your Hearth.
 *   - The Golem Hearth's holder always has room for a Golem (the official FAQ), so a rival who
 *     spends or discards one may give it to the Caretaker, onto the Hearth. With no rival with
 *     room, the Caretaker's own spent Golem goes back onto the Hearth.
 *   - The Warrior's destroyed ships that are not Loyal are the spender's trophies, as in a
 *     battle. A regent cannot use it where the Imperial Truce protects any of those ships.
 *   - The Seeker's move launches from any system the spender has ships in, starport or not.
 *     Imperial Officers' holder may launch it with Imperial ships alone, from a system with
 *     Imperial ships and none of their own, as their Officers move them (`movement.ts`).
 *   - A Flagship is a Loyal ship (p22). The Seeker launches one, beside its player's ships or by
 *     itself. The Protector repairs each Flagship once, as it does each ship, and to repair a
 *     Flagship is to repair an Upgrade or an Armor of it: the spender chooses which. The Warrior
 *     leaves it alone, since it is never damaged (docs/25 section 6.5).
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `events.ts` or `module.ts`: they
 * import it.
 */

import {
  BACK,
  Continue as C,
  CourtPile,
  GOLEM_BEACON,
  GOLEM_HEARTH,
  Location,
  RESOURCES,
  ResourceSlot,
  STONE_SPEAKERS,
  cancelable,
  colorWord,
  contentsOf,
  destroyedHome,
  gain,
  hasLore,
  isCancelable,
  lorePool,
  metric,
  move,
  openSlots,
  overflowThen,
  parseFigureId,
  place,
  register,
  rivalHoldings,
  rules,
  shuffle,
  slotKeys,
  slotTokens,
  slotsOf,
  supplyOf,
  system,
  withArticle,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { escortsAny } from './admiral.js'
import { applyEffects, list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { boardPieces, flagshipOf, flagshipSystem, slotLabel } from './flagship.js'
import { harmed, harmedProvokes } from './harm.js'
import { lanesFrom } from './passages.js'
import { ACT_NAME, campaignState, withCampaignState } from './state.js'
import type { Act } from './state.js'

/** Where the objective marker starts: the clock on the objective card, the same at any count. */
export const CARETAKER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 18, 3: 18, 4: 18 }

/** "Advance 2 for each Golem you have", each time the Caretaker wins an ambition. */
export const FOR_A_GOLEM_HELD = 2

/** "Advance 2 each time any player spends a Golem in their Prelude." */
export const FOR_A_GOLEM_SPENT = 2

/** "Their raid cost is 2 keys each", for a Golem on the Golem Hearth. */
export const HEARTH_RAID_KEYS = 2

export const GOLEMS = ['warrior', 'protector', 'seeker', 'harvester'] as const
export type GolemKind = (typeof GOLEMS)[number]

const GOLEM_NAME: Readonly<Record<GolemKind, string>> = {
  warrior: 'Warrior',
  protector: 'Protector',
  seeker: 'Seeker',
  harvester: 'Harvester',
}

const GOLEM_PREFIX = 'Golem#'

export const golemToken = (kind: GolemKind): string => `${GOLEM_PREFIX}${kind}`

export const isGolem = (token: string): boolean => token.startsWith(GOLEM_PREFIX)

export function golemKind(token: string): GolemKind {
  const kind = token.slice(GOLEM_PREFIX.length) as GolemKind
  if (!GOLEMS.includes(kind)) throw new Error(`${token} is not a Golem`)
  return kind
}

/** "The Warrior Golem", for the log and the menus. */
export const golemName = (token: string): string => `${GOLEM_NAME[golemKind(token)]} Golem`

/** The Golems on the Golem Hearth: a pile in the resource tracker. */
export const HEARTH = 'hearth'

/** The pile a Golem sleeps on at its gate. */
export const golemPile = (s: SystemId): string => `golem:${s}`

const PILE_PREFIX = 'golem:'

/** The gate a Golem stands at, or undefined when it is off the map. */
export function golemGate(state: GameState, token: string): SystemId | undefined {
  const at = state.resources.at.get(token)
  return at?.startsWith(PILE_PREFIX) === true ? (at.slice(PILE_PREFIX.length) as SystemId) : undefined
}

/**
 * Where the Golems the Caretaker's failed Resolution card scraps go, out of play. Not a `golem:`
 * pile, which `golemGate` would read as a gate.
 */
export const GOLEM_SCRAP = 'campaign:golem-scrap'

/** Every Golem in the game: the four, if the Caretaker is playing, less any scrapped. */
export function golemsInPlay(state: GameState): readonly string[] {
  return GOLEMS.map(golemToken).filter((g) => {
    const at = state.resources.at.get(g)
    return at !== undefined && at !== GOLEM_SCRAP
  })
}

export function isAwake(state: Pick<GameState, 'ext'>, token: string): boolean {
  return campaignState(state).awakeGolems.includes(token)
}

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

export function setAwake(state: GameState, token: string, awake: boolean): GameState {
  const was = campaignState(state).awakeGolems
  if (was.includes(token) === awake) return state
  return withCampaignState(state, {
    awakeGolems: awake ? [...was, token] : was.filter((g) => g !== token),
  })
}

/** The player who plays the Caretaker, if one does. */
export function caretaker(state: GameState): FactionId | undefined {
  const { fates } = campaignState(state)
  return state.factions.find((f) => fates[f] === 'caretaker')
}

// --- setup ---------------------------------------------------------------------------------------

/** Setup step 2C for the Caretaker: its three cards, and a Hearth for the Golems to stand on. */
export function setUpCaretaker(state: GameState, faction: FactionId): GameState {
  const start = CARETAKER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Caretaker has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Caretaker: Find the Golems`,
      `${faction} gained Golem Beacon, Golem Hearth and Stone-Speakers`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), GOLEM_BEACON, GOLEM_HEARTH] },
    courtCards: place(state.courtCards, [STONE_SPEAKERS], CourtPile.secured(faction)),
    resources: state.resources.contents.has(HEARTH) ? state.resources : register(state.resources, HEARTH),
  }
  const set = withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
  // With the table set first the Empire's clusters are already known, and the Golems go out now.
  const { imperialClusters } = campaignState(set)
  return imperialClusters.length === 0 ? set : placeGolems(set, imperialClusters)
}

/**
 * "Shuffle the 4 Sleeping Golems and place one at each gate of the clusters without Imperial
 * ships." Run once the Empire's clusters are known and there is a Caretaker: at the Empire's roll
 * when the fates come first, at the Caretaker's setup when the table does.
 */
export function placeGolems(state: GameState, imperial: readonly number[]): GameState {
  if (caretaker(state) === undefined) return state
  const gates = state.board.systems.filter((s) => system(s).isGate && !imperial.includes(system(s).cluster))
  const [order, rng] = shuffle(state.rng, GOLEMS.map(golemToken))
  let resources = state.resources
  const placed: string[] = []
  gates.forEach((gate, i) => {
    const golem = order[i]
    if (golem === undefined) return
    const pile = golemPile(gate)
    if (!resources.contents.has(pile)) resources = register(resources, pile)
    resources = place(resources, [golem], pile)
    placed.push(gate)
  })
  return said({ ...state, resources, rng }, `Sleeping Golems were placed at ${placed.join(', ')}`)
}

// --- Golem Beacon: Awaken ------------------------------------------------------------------------

/** The Golems standing at gates `faction` controls, which Awaken would take. */
export function golemsControlled(state: GameState, faction: FactionId): readonly string[] {
  return golemsInPlay(state).filter((g) => {
    const gate = golemGate(state, g)
    return gate !== undefined && rules(state, faction, gate)
  })
}

/** For the `altReady` hook: Awaken is open while a Golem stands at a gate its holder controls. */
export function awakenReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'awaken') return undefined
  return golemsControlled(state, faction).length > 0
}

export function takesAwaken(action: Action): boolean {
  return action.type === 'action/guild-alt' && action['alt'] === 'awaken'
}

/**
 * "Winning a declared ambition": first place in one, alone. In a 2-player game the ambition box's
 * tokens from the Imperial clusters count as a rival's (`rivalHoldings`).
 */
export function winningDeclared(state: GameState, faction: FactionId): boolean {
  return state.declared.some(({ ambition }) => {
    const mine = metric(state, faction, ambition)
    return mine > 0 && rivalHoldings(state, faction, ambition).every((v) => v < mine)
  })
}

/**
 * "Take any Golems you control from the map and place them on your Golem Hearth. Flip these
 * Golems to Awake if you are winning a declared ambition." All of them: a Golem left behind would
 * only wait for the next Awaken.
 */
export function performAwaken(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const taken = golemsControlled(state, faction)
  const awake = winningDeclared(state, faction)
  let next = state
  for (const g of taken) {
    next = setAwake({ ...next, resources: move(next.resources, g, HEARTH) }, g, awake)
  }
  const which = taken.map((g) => (awake ? golemName(g) : 'a Sleeping Golem'))
  return {
    state: said(
      next,
      `${faction} awakened ${which.join(', ')} onto the Golem Hearth` +
        (awake ? '' : ' (not winning a declared ambition, so they stay Sleeping)'),
    ),
    continue: C.then(then),
  }
}

// --- Golem Hearth ----------------------------------------------------------------------------------

/** The Golems on the Hearth, which its holder has. Empty for anyone else. */
export function hearthGolems(state: GameState, faction: FactionId): readonly string[] {
  if (!hasLore(state, faction, GOLEM_HEARTH) || !state.resources.contents.has(HEARTH)) return []
  return contentsOf(state.resources, HEARTH)
}

/** For the `alsoRaidable` hook: the Hearth's Golems, 2 keys each. */
export function hearthRaidable(state: GameState, faction: FactionId): readonly { token: string; keys: number }[] | undefined {
  const held = hearthGolems(state, faction)
  return held.length === 0 ? undefined : held.map((token) => ({ token, keys: HEARTH_RAID_KEYS }))
}

/** The Golem Hearth's holder, when its Crisis resolves among the Fate Crises (`events.ts`). */
export function hearthHolders(state: GameState): FactionId[] {
  return state.initiativeOrder.filter((f) => hasLore(state, f, GOLEM_HEARTH))
}

/** "Crisis: Flip all Sleeping Golems that are not on the map to Awake." */
export function hearthCrisis(state: GameState, holder: FactionId): { state: GameState; line: string } {
  const woken = golemsInPlay(state).filter((g) => golemGate(state, g) === undefined && !isAwake(state, g))
  let next = state
  for (const g of woken) next = setAwake(next, g, true)
  const line =
    woken.length === 0
      ? `Golem Hearth: a crisis, and no Sleeping Golem off the map to wake (${holder}'s card)`
      : `Golem Hearth: a crisis, and ${woken.map(golemName).join(', ')} woke (${holder}'s card)`
  return { state: said(next, line), line }
}

/**
 * What a Golem off the map costs to raid, and so to force out of its holder in a Summit
 * (`summit.ts`): its slot's keys, or 2 on the Golem Hearth.
 */
export function golemRaidCost(state: GameState, golem: string): number {
  const at = state.resources.at.get(golem)
  if (at === undefined) throw new Error(`the ${golemName(golem)} is not in play`)
  return at === HEARTH ? HEARTH_RAID_KEYS : slotKeys(at)
}

/**
 * Where a Golem goes that `faction` is given in a Summit: onto the Golem Hearth where they hold it,
 * which keeps their slots for resources, else to an open slot. With none open it waits for one, as
 * a resource given to them does.
 */
export function golemRoom(state: GameState, faction: FactionId): string {
  if (hasHearth(state, faction)) return HEARTH
  return openSlots(state.resources, slotsOf(state, faction))[0] ?? ResourceSlot.overflow(faction)
}

/**
 * The rules version from which a player with no open slot may make room for a Golem an Unstable
 * card or Stone-Speakers gives them. Under the older rules they did not take it, and a game played
 * under those keeps that so its journal replays (`RULES_VERSION`).
 */
export const ROOM_FOR_A_GOLEM_FROM = 62

/**
 * Where a Golem goes that `faction` takes from the Court: `golemRoom`, as in a Summit. Undefined
 * with no open slot under the older rules, where it is not taken.
 */
export function golemTakenTo(state: GameState, faction: FactionId): string | undefined {
  const to = golemRoom(state, faction)
  return to === ResourceSlot.overflow(faction) && state.rulesVersion < ROOM_FOR_A_GOLEM_FROM ? undefined : to
}

/** A Golem as the table sees it: a Sleeping one shows only that it sleeps. */
export const golemSeen = (state: Pick<GameState, 'ext'>, golem: string): string =>
  isAwake(state, golem) ? `the Awake ${golemName(golem)}` : 'a Sleeping Golem'

// --- the Golems law at an act's setup ---------------------------------------------------------------

/**
 * The rules version from which the Golems law wakes the Golems at an act's setup. Under the older
 * rules they began Act II as Act I left them, and a game begun then keeps that so its journal
 * replays (`RULES_VERSION`).
 */
export const GOLEMS_WAKE_AT_SETUP_FROM = 21

/**
 * "In Act II/III setup, Golems flip to Awake", the last line of the Golems law (f05-05). The law
 * outlives its Caretaker, so this asks for the Golems and not for the fate: a game without them
 * has none in play, and nothing happens.
 */
export function wakeAtSetup(state: GameState, act: Act): GameState {
  if (state.rulesVersion < GOLEMS_WAKE_AT_SETUP_FROM) return state
  const woken = golemsInPlay(state).filter((g) => !isAwake(state, g))
  if (woken.length === 0) return state
  let next = state
  for (const g of woken) next = setAwake(next, g, true)
  return said(next, `Act ${ACT_NAME[act]} setup: ${list(woken.map(golemName))} woke, by the Golems law`)
}

// --- the Golems a player has ------------------------------------------------------------------------

/** The Golems in `faction`'s slots, and on their Hearth if they hold it. */
export function golemsHeld(state: GameState, faction: FactionId): readonly string[] {
  return [...slotTokens(state.resources, slotsOf(state, faction)).filter(isGolem), ...hearthGolems(state, faction)]
}

/** What the Caretaker's ambition win is worth: 2 for each Golem they have. */
export function caretakerAdvance(state: GameState, faction: FactionId): number {
  return FOR_A_GOLEM_HELD * golemsHeld(state, faction).length
}

/** The Unstable cards, by the Golem each matches (`unstable.ts`). */
export const UNSTABLE: Readonly<Record<GolemKind, { readonly id: string; readonly name: string }>> = {
  warrior: { id: 'f05-11', name: 'Unstable Warrior' },
  protector: { id: 'f05-10', name: 'Unstable Protector' },
  seeker: { id: 'f05-09', name: 'Unstable Seeker' },
  harvester: { id: 'f05-08', name: 'Unstable Harvester' },
}

/** The four Unstable cards, as they are numbered. */
export const UNSTABLE_CARDS: readonly string[] = ['f05-08', 'f05-09', 'f05-10', 'f05-11']

const onTheMap = (state: GameState): readonly string[] => golemsInPlay(state).filter((g) => golemGate(state, g) !== undefined)

/** "Put every Golem token on the map onto your Golem Hearth." They are Sleeping, and stay so. */
function golemsToHearth(state: GameState): GameState {
  let resources = state.resources
  for (const g of onTheMap(state)) resources = move(resources, g, HEARTH)
  return { ...state, resources }
}

/** "Scrap every Golem token on the map": out of play (`GOLEM_SCRAP`). */
function scrapGolems(state: GameState): GameState {
  const doomed = onTheMap(state)
  let resources = state.resources.contents.has(GOLEM_SCRAP) ? state.resources : register(state.resources, GOLEM_SCRAP)
  for (const g of doomed) resources = move(resources, g, GOLEM_SCRAP)
  return doomed.reduce((s, g) => setAwake(s, g, false), { ...state, resources })
}

/**
 * The lore deck. It is not kept as a pile: it is the lore setup J drew from (`dealCampaignCourt`),
 * less every card a player holds or the Court has in any of its piles. A lore card discarded in play
 * leaves no trace, so it counts as back in the deck (docs/27 ruling 3).
 */
export function loreDeck(state: GameState): string[] {
  const held = new Set(Object.values(state.lores).flatMap((cards) => cards ?? []))
  return lorePool(campaignState(state).expansionLore)
    .map((c) => c.id)
    .filter((id) => !held.has(id) && !state.courtCards.at.has(id))
}

/**
 * "Add 1 lore card per player, taken at random from the lore deck, to the Court deck." Drawn with
 * the game's dice, and not named, as at setup.
 */
function loreToCourt(state: GameState): GameState {
  const [order, rng] = shuffle(state.rng, loreDeck(state))
  const drawn = order.slice(0, state.factions.length)
  const next: GameState = { ...state, rng, courtCards: place(state.courtCards, drawn, CourtPile.deck()) }
  return drawn.length === state.factions.length
    ? next
    : said(next, `The lore deck had ${drawn.length} card${drawn.length === 1 ? '' : 's'} left, and all went to the Court deck`)
}

/** The Caretaker in Act I: its setup, its objective, and its Resolution card (`f05-07`). */
export const CARETAKER_ACT_ONE: FateAct = {
  setUp: (state, faction, then) => ({ state: setUpCaretaker(state, faction), continue: C.then(then) }),
  onWin: (state, faction, win) => ({
    by: caretakerAdvance(state, faction),
    why: `winning ${win.ambition} with their Golems`,
  }),
  resolve: (state, faction, completed) => {
    const onMap = onTheMap(state)
    const named = onMap.length === 0 ? undefined : list(onMap.map(golemName))
    if (completed) {
      return [
        { kind: 'scrap', cards: [GOLEM_BEACON], named: 'Golem Beacon' },
        {
          kind: 'custom',
          text:
            named === undefined ? 'no Golem was on the map for the Golem Hearth' : `place ${named} from the map onto the Golem Hearth`,
          cards: [GOLEM_HEARTH],
          apply: golemsToHearth,
        },
        {
          kind: 'custom',
          text: `add ${state.factions.length} lore cards, 1 per player, at random from the lore deck to the Court deck`,
          cards: [],
          apply: loreToCourt,
        },
        { kind: 'to-court-deck', cards: UNSTABLE_CARDS, named: 'the 4 Unstable cards' },
      ]
    }
    // The Golems on the map are scrapped first; the ones left are those still in play.
    const kept = golemsInPlay(state).filter((g) => golemGate(state, g) === undefined)
    const added = kept.map((g) => UNSTABLE[golemKind(g)].name)
    const keptCards = kept.map((g) => UNSTABLE[golemKind(g)].id)
    const unstable = (s: GameState): GameState =>
      applyEffects(s, faction, 'caretaker', [
        { kind: 'to-court-deck', cards: keptCards, named: list(added) },
        { kind: 'scrap', cards: UNSTABLE_CARDS.filter((id) => !keptCards.includes(id)), named: 'the other Unstable cards' },
      ])
    return [
      { kind: 'scrap', cards: [GOLEM_BEACON], named: 'Golem Beacon' },
      { kind: 'to-court-deck', cards: [STONE_SPEAKERS], named: 'Stone-Speakers' },
      {
        kind: 'custom',
        text: named === undefined ? 'no Golem was on the map to scrap' : `scrap ${named} from the map`,
        cards: [],
        apply: scrapGolems,
      },
      {
        kind: 'custom',
        text:
          added.length === 0
            ? 'scrap the 4 Unstable cards, with no Golem still in play'
            : `add ${list(added)} to the Court deck${added.length === 4 ? '' : ' and scrap the other Unstable cards'}`,
        cards: UNSTABLE_CARDS,
        apply: unstable,
      },
    ]
  },
}

// --- Golem Actions: the Prelude ------------------------------------------------------------------

/** For the `preludeExtras` hook: spending each Awake Golem `faction` has. */
export function golemPreludes(state: GameState, faction: FactionId, then: Action): readonly Action[] | undefined {
  const awake = golemsHeld(state, faction).filter((g) => isAwake(state, g))
  if (awake.length === 0) return undefined
  return awake.map((golem) =>
    cancelable({
      type: 'campaign/golem-spend',
      faction,
      golem,
      then,
      label: `Spend the ${golemName(golem)}`,
    }),
  )
}

/**
 * Spend an Awake Golem in the Prelude. It flips Sleeping and is released, for `settleGolems` to
 * place before anything else happens; in Act I the Caretaker advances whether or not its action is
 * taken; and then the player is asked about its action.
 *
 * That question has two ways out. "Don't take its action" leaves the Golem spent. The Cancel gives
 * it back, where the option carried the mark (`cancel.ts` in the engine): the position before the
 * spending is kept, and with it where the Golem was and the Caretaker's marker.
 */
export function performGolemSpend(
  state: GameState,
  action: Action,
  advance: (state: GameState, faction: FactionId, by: number, why: string) => GameState,
): RuleResult {
  const faction = action['faction'] as FactionId
  const golem = action['golem'] as string
  const then = action['then'] as Action
  if (!golemsHeld(state, faction).includes(golem) || !isAwake(state, golem)) {
    throw new Error(`${faction} has no Awake ${golem} to spend`)
  }
  let next = setAwake(
    said({ ...state, resources: move(state.resources, golem, ResourceSlot.released(faction)) }, `${faction} spent the ${golemName(golem)}`),
    golem,
    false,
  )
  const keeper = next.act === 1 ? caretaker(next) : undefined
  if (keeper !== undefined) next = advance(next, keeper, FOR_A_GOLEM_SPENT, `${faction} spending a Golem`)
  if (isCancelable(action)) next = { ...next, beforePurchase: state }
  return { state: next, continue: golemActionAsk(next, faction, golem, then, isCancelable(action)) }
}

/** The Golem's action, as the choices it offers, declining it, and the Cancel that unspends it. */
function golemActionAsk(state: GameState, faction: FactionId, golem: string, then: Action, unspent: boolean): Continue {
  const options = golemOptions(state, faction, golemKind(golem), then)
  if (options.length === 0) return C.then(then)
  const decline: Action = { type: 'action/skip', faction, then, label: `Don't take its action` }
  const ways = unspent ? [...options.map(cancelable), decline, unspend(faction, then)] : [...options, decline]
  return C.ask(faction, ways, `${golemName(golem)} — take its action?`)
}

const unspend = (faction: FactionId, then: Action): Action => ({ type: BACK, faction, then: cancelable(then), label: 'Cancel' })

/**
 * The Seeker's launch asks how many ships go before any has, so its way out is the Cancel too,
 * where the launch carries the mark. Any other run's "Stop here" stands.
 */
export function withLaunchCancel(action: Action, result: RuleResult): RuleResult {
  const c = result.continue
  if (c.kind !== 'ask' || !isCancelable(action)) return result
  const cancel = unspend(action['faction'] as FactionId, action['then'] as Action)
  const actions = c.actions.map((a) => (a.type === 'action/skip' ? cancel : a))
  return { ...result, continue: { ...c, actions } }
}

function golemOptions(state: GameState, faction: FactionId, kind: GolemKind, then: Action): Action[] {
  switch (kind) {
    case 'warrior':
      return warriorSystems(state, faction).map((s) => ({
        type: 'campaign/golem-warrior',
        faction,
        system: s,
        then,
        label: `Destroy every damaged ship in ${s}`,
      }))
    case 'protector':
      return repairOptions(state, faction, then)
    case 'seeker':
      return seekerOptions(state, faction, then)
    case 'harvester':
      return RESOURCES.filter((r) => supplyOf(state.resources, r).length > 0).map((resource) => ({
        type: 'campaign/golem-harvest',
        faction,
        resource,
        then,
        label: `Gain ${resource}`,
      }))
  }
}

function shipsIn(state: GameState, s: SystemId): string[] {
  return contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece === 'Ship')
}

/** The damaged ships in `s`, every color's: what a Warrior Golem there would destroy. */
export const damagedShipsIn = (state: GameState, s: SystemId): string[] =>
  shipsIn(state, s).filter((id) => state.damaged.includes(id))

/**
 * Warrior: "Destroy all damaged ships in one system." The systems with any, where every one of
 * them may be harmed: a regent may not use it where the Imperial Truce protects one of them.
 */
export function warriorSystems(state: GameState, faction: FactionId): SystemId[] {
  return state.board.systems.filter((s) => {
    const damaged = damagedShipsIn(state, s)
    if (damaged.length === 0) return false
    return damaged.every((id) => {
      const color = parseFigureId(id).color
      return color === faction || state.hooks.mayHarm?.(state, faction, color, s) !== false
    })
  })
}

/** "(Return Loyal ships to your supply.)" The rest are the spender's trophies, as in a battle. */
export function performWarrior(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const s = action['system'] as SystemId
  const then = action['then'] as Action
  if (!warriorSystems(state, faction).includes(s)) throw new Error(`the Warrior cannot strike ${s}`)
  const doomed = damagedShipsIn(state, s)
  let figures = state.figures
  for (const id of doomed) {
    const color = parseFigureId(id).color
    figures = move(figures, id, color === faction ? destroyedHome(state, id) : Location.trophies(faction))
  }
  const colors = doomed.map((id) => parseFigureId(id).color)
  const counted = [...new Set(colors)].map((c) => `${colors.filter((x) => x === c).length} ${c}`)
  const struck = said(
    { ...state, figures, damaged: state.damaged.filter((id) => !doomed.includes(id)) },
    `${faction}'s Warrior Golem destroyed every damaged ship in ${s}: ${counted.join(', ')}`,
  )
  return { state: harmed(state, struck, faction, colors, s), continue: C.then(then) }
}

/**
 * What a Warrior Golem in `s` would Provoke Outrage of (`harm.ts`), for a table that warns of it.
 */
export const warriorProvokes = (state: GameState, faction: FactionId, s: SystemId): Resource[] | undefined =>
  harmedProvokes(state, faction, damagedShipsIn(state, s).map((id) => parseFigureId(id).color), s)

/**
 * Protector: "Repair any ships of your choice." One at a time, back to the list, until done. One
 * option for each color's damaged ships in a system, naming one of them: they are alike. Each
 * player's Flagship is one ship more, repaired by any one damaged piece of its board; `mended`
 * names the players whose Flagship this Golem has repaired already.
 */
function repairOptions(
  state: GameState,
  faction: FactionId,
  then: Action,
  started = false,
  mended: readonly FactionId[] = [],
): Action[] {
  const options: Action[] = []
  const after = mended.length === 0 ? {} : { mended }
  for (const s of state.board.systems) {
    const seen = new Set<string>()
    for (const figure of damagedShipsIn(state, s)) {
      const color = parseFigureId(figure).color
      if (seen.has(color)) continue
      seen.add(color)
      options.push({
        type: 'campaign/golem-repair',
        faction,
        figure,
        ...after,
        then,
        label: `Repair ${withArticle(`${colorWord(color)} ship`)} in ${s}`,
      })
    }
  }
  for (const owner of state.factions.filter((f) => !mended.includes(f))) {
    for (const p of boardPieces(state, owner).filter((piece) => piece.damaged)) {
      options.push({
        type: 'campaign/golem-repair',
        faction,
        figure: p.id,
        mended: [...mended, owner],
        then,
        label: `Repair ${owner === faction ? 'your' : `${owner}'s`} ${slotLabel(p.slot, p.row)}`,
      })
    }
  }
  return options.length === 0 || !started ? options : [...options, { type: 'action/skip', faction, then, label: 'Done repairing' }]
}

export function performRepair(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ship = action['figure'] as string
  const mended = (action['mended'] as readonly FactionId[] | undefined) ?? []
  const then = action['then'] as Action
  if (!state.damaged.includes(ship)) throw new Error(`${ship} is not damaged`)
  const at = state.figures.at.get(ship) ?? ''
  const s = at.startsWith('system:') ? at.slice('system:'.length) : at
  const color = parseFigureId(ship).color
  const onBoard = state.factions.flatMap((f) => boardPieces(state, f)).find((p) => p.id === ship)
  const what =
    onBoard === undefined
      ? `${withArticle(`${colorWord(color)} ship`)} in ${s}`
      : `${color === faction ? 'their' : `${color}'s`} ${slotLabel(onBoard.slot, onBoard.row)}`
  const next = said(
    { ...state, damaged: state.damaged.filter((id) => id !== ship) },
    `${faction}'s Protector Golem repaired ${what}`,
  )
  const more = repairOptions(next, faction, then, true, mended)
  return {
    state: next,
    continue: more.length === 0 ? C.then(then) : C.ask(faction, more, 'Protector Golem — repair another?'),
  }
}

/**
 * Seeker: "Take a Catapult move from one system." Where from and where to, as a move is chosen;
 * then the ships leave by the base rules' catapult leg, `action/move-more`, which asks how many
 * go and carries on along the gates as a catapult does. Launching it is what the Golem gives: no
 * starport is needed.
 *
 * Imperial Officers' holder may also launch Imperial ships alone (`imperial`), from a system with
 * Imperial ships and none of their own. A launch with ships of their own asks, as any regent's
 * leg does, which Imperial ships come along (`movement.ts`).
 *
 * The spender's Flagship is one of their ships. Where it stands beside others the launch says so
 * (`withFlagship`), and the leg asks of it as a run it is with does (`flagship-move.ts`).
 */
function seekerOptions(state: GameState, faction: FactionId, then: Action): Action[] {
  const options: Action[] = []
  const officers = escortsAny(state, faction)
  for (const from of state.board.systems) {
    const mine = shipsOf(state, faction, from).length + (flagshipSystem(state, faction) === from ? 1 : 0)
    const imperial = mine === 0 && officers ? shipsOf(state, 'empire', from) : []
    const n = mine + imperial.length
    if (n === 0) continue
    const ships = `${n}${imperial.length > 0 ? ' Imperial' : ''} ship${n === 1 ? '' : 's'}`
    for (const to of lanesFrom(state, from)) {
      options.push({
        type: 'campaign/golem-seek',
        faction,
        from,
        to,
        ...(imperial.length > 0 ? { imperial: true } : {}),
        then,
        label: `Catapult from ${from} → ${to} (${ships})`,
      })
    }
  }
  return options
}

/** `color`'s ships in `s`, fresh ones first, as the base rules order a fleet. */
function shipsOf(state: GameState, color: ColorId, s: SystemId): string[] {
  const ships = shipsIn(state, s).filter((id) => parseFigureId(id).color === color)
  return [...ships.filter((id) => !state.damaged.includes(id)), ...ships.filter((id) => state.damaged.includes(id))]
}

export function performSeek(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const imperial = action['imperial'] === true
  if (imperial && !escortsAny(state, faction)) throw new Error(`${faction} cannot move Imperial ships alone`)
  const flagship = flagshipSystem(state, faction) === from ? flagshipOf(state, faction) : undefined
  const own = shipsOf(state, faction, from)
  if (imperial && (own.length > 0 || flagship !== undefined)) throw new Error(`${faction} has ships of its own in ${from}`)
  // The first to go are the first counted. A Flagship with no ship beside it goes by itself.
  const group = imperial ? shipsOf(state, 'empire', from) : own.length === 0 && flagship !== undefined ? [flagship] : own
  if (group.length === 0) throw new Error(`${faction} has no ${imperial ? 'Imperial ' : ''}ships in ${from}`)
  const ships = imperial ? 'Imperial ships' : 'a catapult'
  return {
    state: said(state, `${faction}'s Seeker Golem launched ${ships} from ${from}`),
    continue: C.then({
      type: 'action/move-more',
      faction,
      to: action['to'] as SystemId,
      group,
      ...(flagship !== undefined && own.length > 0 ? { withFlagship: true } : {}),
      ...(isCancelable(action) ? { cancelable: true } : {}),
      then: action['then'] as Action,
    }),
  }
}

/** Harvester: "Gain any resource." */
export function performHarvest(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource
  const then = action['then'] as Action
  const got = gain(state.resources, slotsOf(state, faction), resource, ResourceSlot.overflow(faction))
  const next = said(
    { ...state, resources: got.tracker },
    got.gained || got.overflowed
      ? `${faction}'s Harvester Golem gained ${resource}`
      : `${faction}'s Harvester Golem found no ${resource} in the supply`,
  )
  return { state: next, continue: overflowThen(next, faction, then) }
}

// --- a Golem spent or discarded: where it goes --------------------------------------------------------

/** The Golems released by `faction`, waiting to be placed. */
function releasedGolems(state: GameState, faction: FactionId): readonly string[] {
  const pile = ResourceSlot.released(faction)
  return state.resources.contents.has(pile) ? contentsOf(state.resources, pile).filter(isGolem) : []
}

/** Whether `faction` holds the Golem Hearth, which "has slots for" any number of Golems. */
export function hasHearth(state: GameState, faction: FactionId): boolean {
  return hasLore(state, faction, GOLEM_HEARTH) && state.resources.contents.has(HEARTH)
}

/**
 * The rivals of `faction` with room, each one a place a released Golem may go: an empty slot on
 * their board, or the Golem Hearth, whose holder always has room (the official FAQ).
 */
function rivalsWithRoom(state: GameState, faction: FactionId): FactionId[] {
  return state.factions.filter(
    (r) => r !== faction && (hasHearth(state, r) || openSlots(state.resources, slotsOf(state, r)).length > 0),
  )
}

/**
 * For the `interrupt` hook. "When a Golem is spent or discarded, flip it to Sleeping and place it
 * in a Rival's empty resource slot." The player who let it go chooses the rival when there is a
 * choice; with one rival it goes there unasked, and with none it goes to the Golem Hearth. The
 * Caretaker, as a rival, always has room on the Hearth.
 *
 * While a choice is waiting, `golemResume` holds what it interrupted and this answers nothing, so
 * the question is asked rather than asked again.
 */
export function settleGolems(state: GameState, next: Continue): RuleResult | undefined {
  if (campaignState(state).golemResume !== undefined) return undefined
  const from = state.factions.find((f) => releasedGolems(state, f).length > 0)
  if (from === undefined) return undefined
  return placeNext(withCampaignState(state, { golemResume: next }))
}

/** Place released Golems until one needs a choice, then ask it; or, with none left, resume. */
function placeNext(state: GameState): RuleResult {
  let next = state
  for (;;) {
    const from = next.factions.find((f) => releasedGolems(next, f).length > 0)
    if (from === undefined) {
      const resume = campaignState(next).golemResume
      if (resume === undefined) throw new Error('no play to resume after placing the Golems')
      return { state: withCampaignState(next, { golemResume: undefined }), continue: resume }
    }
    const golem = releasedGolems(next, from)[0]!
    const rivals = rivalsWithRoom(next, from)
    if (rivals.length > 1) {
      const options: Action[] = rivals.map((to) => ({
        type: 'campaign/golem-place',
        faction: from,
        golem,
        to,
        label: hasHearth(next, to) ? `Give it to ${to}, onto the Golem Hearth` : `Give it to ${to}`,
      }))
      return { state: next, continue: C.ask(from, options, `Place the Sleeping ${golemName(golem)} in a rival's empty slot`) }
    }
    next = placeGolem(next, from, golem, rivals[0])
  }
}

/**
 * Sleeping, into `to`'s first empty slot, or onto the Golem Hearth: when `to` holds it, which
 * keeps the Caretaker's slots for resources, or when no rival has room.
 */
function placeGolem(state: GameState, from: FactionId, golem: string, to: FactionId | undefined): GameState {
  const onHearth = to === undefined || hasHearth(state, to)
  const slot = onHearth ? undefined : openSlots(state.resources, slotsOf(state, to))[0]
  if (!onHearth && slot === undefined) throw new Error(`${to} has no empty slot for the ${golemName(golem)}`)
  if (onHearth && !state.resources.contents.has(HEARTH)) throw new Error('no Golem Hearth to take the Golem')
  const resources = move(state.resources, golem, slot ?? HEARTH)
  const line =
    to === undefined
      ? `No rival of ${from} had room: the Sleeping Golem went to the Golem Hearth`
      : onHearth
        ? `${from} placed a Sleeping Golem on ${to}'s Golem Hearth`
        : `${from} placed a Sleeping Golem in ${to}'s empty slot`
  return setAwake(said({ ...state, resources }, line), golem, false)
}

export function performGolemPlace(state: GameState, action: Action): RuleResult {
  const from = action['faction'] as FactionId
  const golem = action['golem'] as string
  const to = action['to'] as FactionId
  if (!releasedGolems(state, from).includes(golem)) throw new Error(`${from} has not released the ${golemName(golem)}`)
  return placeNext(placeGolem(state, from, golem, to))
}
