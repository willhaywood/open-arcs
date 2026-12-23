/**
 * The Hegemon (Fate 10, Act II): a fate drawn for Act II, who gives up their buildings for a
 * Flagship and plants Banners of a new order on the planets they hold alone.
 *
 *   - **Setup** (objective card, setup side): gain a Flagship with a fresh starport on its Defense
 *     Array and one on its Slipstream Drive. Replenish the fleet: with fewer than 6 Loyal ships on
 *     the map, the Flagship not counted, place ships at the Flagship until there are 6. Then scrap
 *     any 4 Loyal ships. Gain Planting Banners and the 8 Banners, add the Banners of Hegemony law,
 *     and gain Song of the Banner.
 *   - **Objective**, 14: at the end of each chapter, 1 for each Banner on the map, and the same
 *     again if the Hegemon won any ambition.
 *   - **Planting Banners** (ability), a Prelude action: place a Banner at the Flagship's planet,
 *     where there is no Banner and no ship or building that is not the Hegemon's. Any number of
 *     times.
 *   - **Banners of Hegemony** (law, for everyone): a Banner is the Hegemon's Loyal piece. It is
 *     harmed and repaired as a building is, cannot be raided, and is destroyed by Blight at the
 *     Intermission where no ships are in its system. As Warlord is scored, each player gains 2
 *     Power for each Banner in their Trophies, placed or not.
 *   - **Song of the Banner** (lore): the Hegemon moves between planets with Banners as if they were
 *     adjacent. "Call Spirits (Tax)", once a turn: gain 2 resources of a planet with a Banner.
 *     "Call Bodies (Build)", once a turn: place 2 fresh ships at a Banner.
 *
 * Where the cards leave a choice, this file reads them as follows (docs/26 section 4):
 *
 *   - **The replenish** places fresh ships from the supply at the Flagship, damaged ships on the
 *     map counted, and with too few in the supply places what it holds. **The scrap** is the
 *     player's choice, a ship at a time, from the supply or from any system, as the Blight
 *     Speaker's is. The Flagship is no ship to scrap.
 *   - **The planting test is Planting Banners'**, the stricter card: no Banner there, and no ship,
 *     Flagship or building of another color, the Free States' and the Empire's included. Blight
 *     does not block it. The Flagship stands at a planet, not a gate.
 *   - **A Banner gives no control and takes no slot.** It is a Loyal piece, so the Hegemon is
 *     present where one stands, and a rival may battle them there. It takes building hits, never
 *     ship hits but by their overflow, and it is not hit when the Hegemon attacks. A destroyed
 *     Banner is the destroyer's Trophy, and counts for Warlord as one besides its 2 Power.
 *   - **A win is first place alone**, as the Blight Speaker's. The second count is once, however
 *     many ambitions were won.
 *   - **Song of the Banner needs no control and no city.** Call Spirits gives what the supply
 *     holds, up to 2, and is offered for a planet whose type the supply holds. Call Bodies places
 *     what the supply holds, up to 2. The adjacency is for every move of the Hegemon's own pieces:
 *     a fleet's opening leg, Sprinter Drives' further move, and the Flagship's moves, its Slipstream
 *     Drive's included.
 *
 * The Intermission's part of the law, Blight and damage, is in `intermission.ts`, and the battle's
 * and Warlord's in `laws.ts`. The Resolution card is `HEGEMON_ACT_TWO.resolve`: the cards it carries
 * into Act III, and a Hegemon kept for it, are `happy-hosts.ts`'s.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  ResourceSlot,
  SONG_OF_THE_BANNER,
  cancelOr,
  contentsOf,
  figureId,
  gain,
  hasLore,
  move,
  overflowThen,
  parseFigureId,
  place,
  register,
  slotsOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { flagshipOf, flagshipSystem, gainFlagship } from './flagship.js'
import type { StartingPieces } from './flagship.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts: 14 at any table. */
export const HEGEMON_OBJECTIVE: Readonly<Record<number, number>> = { 2: 14, 3: 14, 4: 14 }

/** The setup card's pieces: a fresh starport on the Defense Array and one on the Slipstream Drive. */
export const HEGEMON_START: StartingPieces = { defense: 'Starport', slipstream: 'Starport' }

/** "Place ships at your Flagship until you have 6." */
export const FLEET_REPLENISHED = 6

/** "Scrap any 4 Loyal ships." */
export const SHIPS_SCRAPPED = 4

/** The Banner tokens Planting Banners comes with. */
export const BANNERS = 8

/** Power for each Banner in a player's Trophies as Warlord is scored. */
export const POWER_PER_BANNER = 2

/** Call Spirits' resources, and Call Bodies' ships. */
export const SPIRITS_CALLED = 2
export const BODIES_CALLED = 2

/** The Hegemon's ability card and their law. */
export const PLANTING_BANNERS = 'f10-02'
export const BANNERS_OF_HEGEMONY = 'f10-03'

/** The marks Song of the Banner's two actions leave in `usedThisTurn`, which the turn's end clears. */
const SPIRITS_USED = `${SONG_OF_THE_BANNER}/spirits`
const BODIES_USED = `${SONG_OF_THE_BANNER}/bodies`

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const isBanner = (id: FigureId): boolean => parseFigureId(id).piece === 'Banner'

const isShipOf = (faction: FactionId) => (id: FigureId): boolean => {
  const f = parseFigureId(id)
  return f.color === faction && f.piece === 'Ship'
}

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter(isShipOf(faction))

/** A player's ships on the map, each with its system. Not the Flagship, which is no `Ship`. */
function shipsOnMap(state: GameState, faction: FactionId): [SystemId, FigureId][] {
  return state.board.systems.flatMap((s) =>
    contentsOf(state.figures, Location.system(s))
      .filter(isShipOf(faction))
      .map((id): [SystemId, FigureId] => [s, id]),
  )
}

// --- Banners -------------------------------------------------------------------------------------

/** The Banners standing in a system. */
export function bannersAt(state: Pick<GameState, 'figures'>, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s)).filter(isBanner)
}

/** The systems with a Banner, in the board's order. */
export function bannerSystems(state: Pick<GameState, 'figures' | 'board'>): SystemId[] {
  return state.board.systems.filter((s) => bannersAt(state, s).length > 0)
}

/** The Banners on the map. */
export function bannersOnMap(state: Pick<GameState, 'figures' | 'board'>): number {
  return state.board.systems.reduce((n, s) => n + bannersAt(state, s).length, 0)
}

/** The Banners in a player's supply, which they may plant. */
export function bannersInSupply(state: Pick<GameState, 'figures'>, faction: FactionId): FigureId[] {
  return contentsOf(state.figures, Location.reserve(faction)).filter(isBanner)
}

/** The Banners in a player's Trophies. */
export function bannerTrophies(state: Pick<GameState, 'figures'>, faction: FactionId): number {
  return contentsOf(state.figures, Location.trophies(faction)).filter(isBanner).length
}

/**
 * For the `alsoHit` hook, defending: `faction`'s Banners in `s`, which take building hits. Banners
 * of Hegemony: "Banners can be harmed and repaired like buildings." A building does not take an
 * attacker's own hits, so neither does a Banner.
 */
export function bannersHit(state: GameState, faction: FactionId, s: SystemId, role: 'attacker' | 'defender'): FigureId[] {
  if (role !== 'defender') return []
  return bannersAt(state, s).filter((id) => parseFigureId(id).color === faction)
}

/**
 * For the `ambitionBonus` hook: Banners of Hegemony's "Valuable" rule. "When scoring Warlord, gain 2
 * extra Power for each Banner you have in your Trophies", whether or not they placed.
 */
export function bannerPower(state: GameState, faction: FactionId, ambition: string): { power: number; why: string } | undefined {
  if (ambition !== 'Warlord') return undefined
  const held = bannerTrophies(state, faction)
  if (held === 0) return undefined
  return { power: held * POWER_PER_BANNER, why: `${count(held, 'Banner')} in their Trophies (Banners of Hegemony)` }
}

// --- Song of the Banner: the adjacency ------------------------------------------------------------

/**
 * For the `alsoAdjacent` hook: "You may move between planets with Banners as if they were
 * adjacent." From a planet with a Banner, the other planets with one.
 */
export function bannerLanes(state: GameState, faction: FactionId, from: SystemId): SystemId[] | undefined {
  if (!hasLore(state, faction, SONG_OF_THE_BANNER)) return undefined
  if (bannersAt(state, from).length === 0) return undefined
  const others = bannerSystems(state).filter((s) => s !== from)
  return others.length === 0 ? undefined : others
}

// --- Setup ---------------------------------------------------------------------------------------

const Replenish = (faction: FactionId, then: Action): Action => ({ type: 'campaign/hegemon-replenish', faction, then })

const Scrap = (faction: FactionId, figure: FigureId, left: number, then: Action, label: string): Action => ({
  type: 'campaign/hegemon-scrap',
  faction,
  figure,
  left,
  then,
  label,
})

/**
 * "Replenish your fleet": with fewer than 6 Loyal ships on the map, not counting the Flagship,
 * fresh ships from the supply go to the Flagship's system until there are 6. Then the scrap.
 */
function replenish(state: GameState, faction: FactionId, then: Action): RuleResult {
  const at = flagshipSystem(state, faction)
  if (at === undefined) throw new Error(`${faction} has no Flagship on the map`)
  const fleet = shipsOnMap(state, faction).length
  let next: GameState
  if (fleet >= FLEET_REPLENISHED) {
    next = said(state, `${faction} has ${count(fleet, 'Loyal ship')} on the map and places none at their Flagship`)
  } else {
    const ships = shipsInSupply(state, faction).slice(0, FLEET_REPLENISHED - fleet)
    let figures = state.figures
    for (const id of ships) figures = move(figures, id, Location.system(at))
    const short = fleet + ships.length < FLEET_REPLENISHED ? '; their supply had no more' : ''
    next = said(
      { ...state, figures },
      `${faction} placed ${count(ships.length, 'fresh ship')} at their Flagship in ${at}: ` +
        `${fleet + ships.length} of ${FLEET_REPLENISHED} on the map${short}`,
    )
  }
  return scrapNext(next, faction, SHIPS_SCRAPPED, then)
}

/**
 * The ships a scrap may take: one from the supply, and one from each stack on the map. Ships
 * alike in one place are one choice, so a system with fresh and damaged ships offers one of each.
 */
function scrapChoices(state: GameState, faction: FactionId, left: number, then: Action): Action[] {
  const supplied = shipsInSupply(state, faction)[0]
  const stacks = new Map<string, Action>()
  for (const [s, id] of shipsOnMap(state, faction)) {
    const worn = state.damaged.includes(id)
    const key = `${s}/${worn}`
    if (!stacks.has(key)) stacks.set(key, Scrap(faction, id, left, then, `Scrap a ${worn ? 'damaged' : 'fresh'} ship in ${s}`))
  }
  return [
    ...(supplied === undefined ? [] : [Scrap(faction, supplied, left, then, 'Scrap a ship from your supply')]),
    ...stacks.values(),
  ]
}

/** The next ship to scrap is asked for, `left` of them still owed, and then the setup goes on. */
function scrapNext(state: GameState, faction: FactionId, left: number, then: Action): RuleResult {
  if (left <= 0) return { state, continue: C.then(then) }
  const choices = scrapChoices(state, faction, left, then)
  if (choices.length === 0) {
    return { state: said(state, `${faction} has no Loyal ship left in their supply or on the map to scrap`), continue: C.then(then) }
  }
  return {
    state,
    continue: C.ask(faction, choices, `Hegemon: scrap ${count(left, 'Loyal ship')} from your supply or the map`),
  }
}

function performScrap(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const figure = action['figure'] as FigureId
  const left = action['left'] as number
  const at = state.figures.at.get(figure)
  const system = at?.startsWith('system:') === true ? (at.slice('system:'.length) as SystemId) : undefined
  if (!isShipOf(faction)(figure) || (at !== Location.reserve(faction) && system === undefined)) {
    throw new Error(`${figure} is not a ship of ${faction}'s in their supply or on the map`)
  }
  const worn = state.damaged.includes(figure)
  const held = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  const next: GameState = {
    ...said(
      state,
      system === undefined
        ? `${faction} scrapped a ship from their supply`
        : `${faction} scrapped a ${worn ? 'damaged' : 'fresh'} ship in ${system}`,
    ),
    figures: move(held, figure, Location.scrap()),
    damaged: state.damaged.filter((id) => id !== figure),
  }
  return scrapNext(next, faction, left - 1, action['then'] as Action)
}

/** The 8 Banners, made for the purpose: the base game's box has none. */
const bannerIds = (faction: FactionId): FigureId[] => Array.from({ length: BANNERS }, (_, i) => figureId(faction, 'Banner', i + 1))

/** The setup side of the objective card. It stops for the Flagship's system and for each ship scrapped. */
function setUpHegemon(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = HEGEMON_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Hegemon has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Hegemon: Plant Banners of the New Order`,
      `${faction} gained Planting Banners, ${count(BANNERS, 'Banner')} and Song of the Banner, and the Banners of Hegemony law is in force`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), SONG_OF_THE_BANNER] },
    figures: place(state.figures, bannerIds(faction), Location.reserve(faction)),
  }
  const marked = withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
  return gainFlagship(marked, faction, HEGEMON_START, Replenish(faction, then))
}

// --- Planting Banners ----------------------------------------------------------------------------

/**
 * The rules version from which Planting Banners stays with a Hegemon who takes another fate, as
 * what is in play does (campaign rulebook p29). Under an older one it left with the fate.
 */
export const PLANTING_OUTLASTS_HEGEMON_FROM = 34

/**
 * Whether a player has Planting Banners: the one the Banners were made for, whatever fate they play
 * now, until they have no Flagship. The card is scrapped then.
 */
export function hasPlantingBanners(state: GameState, faction: FactionId): boolean {
  if (flagshipOf(state, faction) === undefined || !state.figures.at.has(bannerIds(faction)[0]!)) return false
  return state.rulesVersion >= PLANTING_OUTLASTS_HEGEMON_FROM || campaignState(state).fates[faction] === 'hegemon'
}

/**
 * Where a player may plant a Banner now, if anywhere: the Flagship's planet, with no Banner and no
 * ship, Flagship or building of another color. Blight does not block it.
 */
export function plantable(state: GameState, faction: FactionId): SystemId | undefined {
  if (!hasPlantingBanners(state, faction) || bannersInSupply(state, faction).length === 0) return undefined
  const at = flagshipSystem(state, faction)
  if (at === undefined || systemInfo(at).isGate || bannersAt(state, at).length > 0) return undefined
  const foreign = contentsOf(state.figures, Location.system(at)).some((id) => {
    const f = parseFigureId(id)
    return f.color !== faction && ['Ship', 'Flagship', 'City', 'Starport'].includes(f.piece)
  })
  return foreign ? undefined : at
}

/** For the `preludeExtras` hook: Planting Banners, where the Flagship stands. */
export function hegemonPreludes(state: GameState, faction: FactionId, then: Action): Action[] {
  const at = plantable(state, faction)
  if (at === undefined) return []
  return [{ type: 'campaign/hegemon-plant', faction, system: at, then, label: `Planting Banners: place a Banner at ${at}` }]
}

function performPlant(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (plantable(state, faction) !== system) throw new Error(`${faction} cannot plant a Banner at ${system} now`)
  const banner = bannersInSupply(state, faction)[0]!
  const next = said(
    { ...state, figures: move(state.figures, banner, Location.system(system)) },
    `${faction} planted a Banner at ${system}: ${count(bannersOnMap(state) + 1, 'Banner')} on the map`,
  )
  return { state: next, continue: C.then(action['then'] as Action) }
}

// --- Song of the Banner: Call Spirits and Call Bodies ----------------------------------------------

const supplyOf = (state: GameState, r: Resource): number =>
  state.resources.contents.has(ResourceSlot.supply(r)) ? contentsOf(state.resources, ResourceSlot.supply(r)).length : 0

/** The planets with a Banner whose type the supply holds: where Call Spirits may be called. */
export function spiritPlanets(state: GameState): SystemId[] {
  return bannerSystems(state).filter((s) => {
    const r = systemInfo(s).resource as Resource | null
    return r !== null && supplyOf(state, r) > 0
  })
}

/**
 * For the `altReady` hook: Call Spirits is open once a turn to Song of the Banner's holder with a
 * planet to call on, and Call Bodies once a turn with a Banner on the map and a ship in the supply.
 * Undefined for any other alternative.
 */
export function songReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt === 'spirits') {
    return hasLore(state, faction, SONG_OF_THE_BANNER) && !state.usedThisTurn.includes(SPIRITS_USED) && spiritPlanets(state).length > 0
  }
  if (alt === 'bodies') {
    return (
      hasLore(state, faction, SONG_OF_THE_BANNER) &&
      !state.usedThisTurn.includes(BODIES_USED) &&
      bannerSystems(state).length > 0 &&
      shipsInSupply(state, faction).length > 0
    )
  }
  return undefined
}

/** Whether a card's alternative is Song of the Banner's. */
export function takesSong(action: Action): boolean {
  return action.type === 'action/guild-alt' && (action['alt'] === 'spirits' || action['alt'] === 'bodies')
}

/** Which planet Call Spirits calls on, or which Banner Call Bodies places at. */
export function songAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const cancel: Action = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  if (action['alt'] === 'spirits') {
    const options: Action[] = spiritPlanets(state).map((system) => ({
      type: 'campaign/hegemon-spirits',
      faction,
      system,
      then,
      label: `Call Spirits at ${system}: gain ${SPIRITS_CALLED} ${systemInfo(system).resource as string}`,
    }))
    return C.ask(faction, [...options, cancel], `Call Spirits: gain ${SPIRITS_CALLED} resources of a planet with a Banner`)
  }
  const options: Action[] = bannerSystems(state).map((system) => ({
    type: 'campaign/hegemon-bodies',
    faction,
    system,
    then,
    label: `Call Bodies at ${system}: place ${BODIES_CALLED} fresh ships`,
  }))
  return C.ask(faction, [...options, cancel], `Call Bodies: place ${BODIES_CALLED} fresh ships at a Banner`)
}

function performSpirits(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (songReady(state, faction, 'spirits') !== true || !spiritPlanets(state).includes(system)) {
    throw new Error(`${faction} cannot Call Spirits at ${system} now`)
  }
  const type = systemInfo(system).resource as Resource
  let resources = state.resources
  let got = 0
  for (let i = 0; i < SPIRITS_CALLED; i++) {
    const r = gain(resources, slotsOf(state, faction), type, ResourceSlot.overflow(faction))
    resources = r.tracker
    if (r.gained || r.overflowed) got++
  }
  const next = said(
    { ...state, resources, usedThisTurn: [...state.usedThisTurn, SPIRITS_USED] },
    `${faction} called spirits at ${system} and gained ${count(got, type)}` + (got < SPIRITS_CALLED ? '; the supply had no more' : ''),
  )
  return { state: next, continue: overflowThen(next, faction, action['then'] as Action) }
}

function performBodies(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (songReady(state, faction, 'bodies') !== true || bannersAt(state, system).length === 0) {
    throw new Error(`${faction} cannot Call Bodies at ${system} now`)
  }
  const ships = shipsInSupply(state, faction).slice(0, BODIES_CALLED)
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(system))
  const next = said(
    { ...state, figures, usedThisTurn: [...state.usedThisTurn, BODIES_USED] },
    `${faction} called bodies at ${system} and placed ${count(ships.length, 'fresh ship')}` +
      (ships.length < BODIES_CALLED ? '; their supply had no more' : ''),
  )
  return { state: next, continue: C.then(action['then'] as Action) }
}

// --- The objective -------------------------------------------------------------------------------

/**
 * At the end of a chapter: 1 for each Banner on the map, and the same again if the Hegemon won
 * any ambition. "Winning" is first place alone, and the second count is once however many.
 */
export function bannerScore(state: GameState, faction: FactionId): { by: number; why: string } | undefined {
  const planted = bannersOnMap(state)
  if (planted === 0) return undefined
  const won = state.ambitionWins.some((w) => w.faction === faction)
  return won
    ? { by: planted * 2, why: `${count(planted, 'Banner')} on the map, counted twice for an ambition won` }
    : { by: planted, why: `${count(planted, 'Banner')} on the map` }
}

/**
 * "Scrap all Banner tokens not on the map": out of every supply and every player's Trophies, and off
 * the Breaking Worlds card. The Planting Banners card is not scrapped, but has no Banner to plant
 * until one comes home.
 */
function scrapUnplanted(state: GameState): GameState {
  const planted = new Set(bannerSystems(state).flatMap((s) => bannersAt(state, s)))
  const off = [...state.figures.at.keys()].filter((id) => isBanner(id) && !planted.has(id))
  let figures = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  for (const id of off) figures = move(figures, id, Location.scrap())
  return said({ ...state, figures }, `${count(off.length, 'Banner')} not on the map ${off.length === 1 ? 'was' : 'were'} scrapped`)
}

/**
 * The Hegemon in Act II: its setup, its count at each chapter's end, and its Resolution card
 * (`f10-05`).
 */
export const HEGEMON_ACT_TWO: FateAct = {
  setUp: setUpHegemon,
  onChapterEnd: bannerScore,
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'gain', card: 'f10-06', named: 'Mind Managers' },
          { kind: 'to-court-deck', cards: ['f10-07', 'f10-08'], named: 'the 2 Prison Wardens' },
          { kind: 'scrap', cards: ['f10-09', 'f10-10'], named: 'the 2 Against Hegemony cards' },
        ]
      : [
          { kind: 'scrap', cards: ['f10-06'], named: 'Mind Managers' },
          {
            kind: 'to-court-deck',
            cards: ['f10-07', 'f10-08', 'f10-09', 'f10-10'],
            named: 'the 2 Prison Wardens and the 2 Against Hegemony cards',
          },
          { kind: 'custom', text: 'scrap every Banner that is not on the map', cards: [], apply: scrapUnplanted },
        ],
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/hegemon-replenish':
      return replenish(state, action['faction'] as FactionId, action['then'] as Action)
    case 'campaign/hegemon-scrap':
      return performScrap(state, action)
    case 'campaign/hegemon-plant':
      return performPlant(state, action)
    case 'campaign/hegemon-spirits':
      return performSpirits(state, action)
    case 'campaign/hegemon-bodies':
      return performBodies(state, action)
    default:
      return undefined
  }
}
