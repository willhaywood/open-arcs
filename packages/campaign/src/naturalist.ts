/**
 * The Naturalist (Fate 21, Act III): a fate drawn for Act III, who tends the Blight the others
 * fight (docs/30 section 6.5).
 *
 *   - **Setup** (objective card, setup side), after the Flagship's Resettle, which every "C" fate's
 *     card opens with (`flagship-resettle.ts`): gain Blight Society and Spore Guides. Place the
 *     Blightkin tile by Empath. Add Blightkin Ambition to the rules booklet.
 *   - **Objective**, 18, 16 or 14 for two, three or four players. At the end of each chapter, if
 *     they win Blightkin or it is not declared: 1 for each system they control that has fresh
 *     Blight. At 0 with at least 1 Power, they win the campaign (`campaign-end.ts`).
 *   - **Blightkin Ambition** (law): a new ambition, to control the most systems with fresh Blight.
 *     A player who would declare Empath may declare it instead.
 *   - **Blight Society** (lore): its holder may move and repair the Blight they control
 *     (`blight-move.ts`, and `mayRepair` in `laws.ts`). Once an action, when they damage or destroy
 *     Blight, they scrap an agent from their supply. In the Blight Crises they may spend a Psionic
 *     to prevent them in every system with their ships.
 *   - **Spore Guides** (Guild, Psionic, protected): Seed, on a Build. Roll the number die, change
 *     the roll by 1 for each of their agents they return from the Court, and place a damaged Blight
 *     in a system of that cluster that has none.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.5 settles:
 *
 *   - **Blightkin is scored as any ambition**, as Edenguard is (`guardian.ts`): with ties, a second
 *     place and the city bonus, and its own marker. It is offered wherever Empath is, and both may
 *     be declared in a chapter. A First Regent counts the Empire's systems for it (`controls`).
 *   - **The objective counts the table as scoring began.** Winning is first place untied.
 *   - **The scrap is not a choice**, and with no agent in supply nothing is scrapped. It answers
 *     any action of the holder's that harms Blight: a battle or Galactic Rifles, once all its hits
 *     are dealt, and also a Spawn (`blight-speaker.ts`) and Blight Looms secured (`court.ts`).
 *   - **A prevented Crisis spares every ship in its system**, a Rival's and the Empire's too. One
 *     Psionic covers every system with a ship of the holder's, and their Flagship is one. With
 *     Loyal Empaths any resource is spent as Psionic.
 *   - **Seed: the player chooses which way each agent moves the roll**, and 6 wraps to 1. A gate is
 *     a system of its cluster. With Blight in every system of it, nothing is placed. With the
 *     Blight's supply empty, one comes from the player with the most Blight Trophies (`blight.ts`).
 *
 * This file imports none of `laws.ts`, `events.ts`, `court.ts`, `fates.ts` or `module.ts`: they
 * import it.
 */

import {
  BLIGHT_SOCIETY,
  Continue as C,
  CourtPile,
  EMPATHS_VISION,
  Location,
  SPORE_GUIDES,
  clusterPlaces,
  contentsOf,
  courtCard,
  hasGuild,
  hasLore,
  loreActive,
  loyalSuits,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  register,
  roll,
  slotsInCourt,
  spendToken,
  spendable,
  system as systemInfo,
  underWay,
} from '@arcs/engine'
import type { Action, Ambition, AmbitionWin, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { blightIn, blightToPlace } from './blight.js'
import { controls } from './control.js'
import type { Advance, FateAct } from './fate-acts.js'
import { flagshipSystem } from './flagship.js'
import { spendableTokens } from './pathfinder.js'
import { campaignState, withCampaignState } from './state.js'
import { isWinning } from './winning.js'

/** Where the objective marker starts, by the number of players. */
export const NATURALIST_OBJECTIVE: Readonly<Record<number, number>> = { 2: 18, 3: 16, 4: 14 }

/** The Blightkin Ambition law, in the rules booklet from the Naturalist's setup. */
export const BLIGHTKIN_AMBITION = 'f21-04'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const systems = (n: number): string => `${n} system${n === 1 ? '' : 's'}`

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card, past the Flagship. */
function setUpNaturalist(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = NATURALIST_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Naturalist has no objective for ${state.factions.length} players`)
  const gained: GameState = {
    ...said(
      state,
      `${faction} is the Naturalist: Live in the Garden`,
      `${faction} gained Blight Society and Spore Guides`,
      'The Blightkin Ambition law is in force: who would declare Empath may declare Blightkin instead',
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [SPORE_GUIDES], CourtPile.secured(faction)),
    ambitions: state.ambitions.flatMap((a): readonly Ambition[] => (a === 'Empath' ? [a, 'Blightkin'] : [a])),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), BLIGHT_SOCIETY] },
  }
  const { laws, objectives } = campaignState(gained)
  return {
    state: withCampaignState(gained, {
      laws: [...(laws ?? []), BLIGHTKIN_AMBITION],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

// --- Blightkin -----------------------------------------------------------------------------------

const hasFreshBlight = (state: GameState, s: SystemId): boolean =>
  blightIn(state.figures, Location.system(s)).some((id) => !state.damaged.includes(id))

/**
 * The systems with fresh Blight a player controls, the Empire's the First Regent's (`controls`).
 */
export const gardens = (state: GameState, faction: FactionId): readonly SystemId[] =>
  state.board.systems.filter((s) => hasFreshBlight(state, s) && controls(state, faction, s))

/**
 * For the `ambitionCount` hook: what Blightkin counts is the systems with fresh Blight controlled.
 */
export function blightkinCount(state: GameState, faction: FactionId, ambition: Ambition): number | undefined {
  return ambition === 'Blightkin' ? gardens(state, faction).length : undefined
}

// --- Blight Society: the agent -------------------------------------------------------------------

/**
 * One agent from the supply of a holder of Blight Society who has harmed Blight, or a word that
 * none is left.
 */
export function scrapForBlight(state: GameState, faction: FactionId): GameState {
  if (!hasLore(state, faction, BLIGHT_SOCIETY)) return state
  const agent = contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')
  if (agent === undefined) return said(state, `${faction} harmed Blight, and had no agent in supply to scrap (Blight Society)`)
  const figures = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  return said(
    { ...state, figures: move(figures, agent, Location.scrap()) },
    `${faction} harmed Blight, and scrapped an agent from their supply (Blight Society)`,
  )
}

/** Whether a hit being dealt is one on Blight by a holder of Blight Society. */
export function hitsBlight(state: GameState, action: Action): boolean {
  const { faction } = action['ctx'] as { faction: FactionId }
  return parseFigureId(action['target'] as FigureId).piece === 'Blight' && hasLore(state, faction, BLIGHT_SOCIETY)
}

/**
 * Their action has harmed Blight: noted, as it costs them one agent however many of its hits do.
 */
export function noteBlightHarmed(state: GameState, action: Action): GameState {
  return withCampaignState(state, { blightHarmed: (action['ctx'] as { faction: FactionId }).faction })
}

/**
 * The hits are dealt and the damage confirmed: the agent is scrapped, once. A volley before a
 * battle is the same action as the battle, which pays for both.
 */
export function settleBlightHarmed(state: GameState, action: Action): GameState {
  const faction = campaignState(state).blightHarmed
  if (faction === undefined || (action['ctx'] as { railgun?: boolean }).railgun === true) return state
  return scrapForBlight(withCampaignState(state, { blightHarmed: undefined }), faction)
}

// --- Blight Society: the Crises ------------------------------------------------------------------

/**
 * The systems of `struck` with a ship or the Flagship of `faction`: where they may prevent a
 * Crisis.
 */
const withTheirShips = (state: GameState, faction: FactionId, struck: readonly SystemId[]): readonly SystemId[] =>
  struck.filter(
    (s) =>
      flagshipSystem(state, faction) === s ||
      contentsOf(state.figures, Location.system(s)).some((id) => {
        const f = parseFigureId(id)
        return f.color === faction && f.piece === 'Ship'
      }),
  )

/** What may be spent as a Psionic: one of each type held with Loyal Empaths, or a Psionic. */
export const asPsionic = (state: GameState, faction: FactionId): readonly Resource[] => {
  const held = spendable(state, faction)
  return loyalSuits(state, faction).includes('Psionic') ? held : held.filter((r) => r === 'Psionic')
}

/**
 * As the Blight Crises begin: their holder of Blight Society may spend a Psionic to prevent them in
 * every system with their ships. Undefined where they have none there, or nothing to spend.
 */
export function preventAsk(state: GameState, struck: readonly SystemId[], crises: Action): Continue | undefined {
  const holder = state.factions.find((f) => hasLore(state, f, BLIGHT_SOCIETY))
  if (holder === undefined) return undefined
  const spared = withTheirShips(state, holder, struck)
  const payments = asPsionic(state, holder)
  if (spared.length === 0 || payments.length === 0) return undefined
  const answer = (resource: Resource | undefined, label: string): Action => ({
    type: 'campaign/blight-prevent',
    faction: holder,
    struck,
    // The systems it would spare, for the map to mark.
    spared,
    ...(resource === undefined ? {} : { resource }),
    crises,
    label,
  })
  const where = spared.join(', ')
  return C.ask(
    holder,
    [
      ...payments.map((r) => answer(r, `Spend ${r} to prevent ${spared.length === 1 ? 'it' : 'them'}`)),
      answer(undefined, `Let ${spared.length === 1 ? 'it' : 'them'} happen`),
    ],
    `Blight Society: spend Psionic to prevent the Blight Crises in every system with your ships (${where})?`,
  )
}

/** The answer: the Psionic is spent and those systems pass, or the Crises go on as they were. */
function performPrevent(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource | undefined
  const struck = action['struck'] as readonly SystemId[]
  const go = (left: readonly SystemId[]): Continue => C.then({ ...(action['crises'] as Action), struck: left })
  if (resource === undefined) {
    return { state: said(state, `${faction} let the Blight Crises happen where their ships are`), continue: go(struck) }
  }
  const spared = withTheirShips(state, faction, struck)
  const token = spendableTokens(state, faction).find((id) => parseResourceToken(id).resource === resource)
  if (token === undefined || !asPsionic(state, faction).includes(resource)) {
    throw new Error(`${faction} has no ${resource} to spend on Blight Society`)
  }
  const line = `${faction} spent ${resource} on Blight Society: no Blight Crisis in ${spared.join(', ')}`
  return {
    state: said({ ...state, resources: spendToken(state.resources, token) }, line),
    continue: go(struck.filter((s) => !spared.includes(s))),
  }
}

// --- Spore Guides: Seed --------------------------------------------------------------------------

/**
 * For the `altReady` hook: Seed is open while there is a Blight to place, and a system with none.
 */
export function seedReady(state: GameState, _faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'seed') return undefined
  return blightToPlace(state, state.figures) !== undefined && state.board.systems.some((s) => isClear(state, s))
}

const isClear = (state: GameState, s: SystemId): boolean => blightIn(state.figures, Location.system(s)).length === 0

/**
 * The systems of a cluster with no Blight: its gate one of them, or the map's center for a broken
 * one.
 */
const clearIn = (state: GameState, cluster: number): readonly SystemId[] =>
  clusterPlaces(state.board, cluster).filter((s) => isClear(state, s))

/** Whether a Guild alternative is Spore Guides' Seed. */
export function takesSeed(action: Action): boolean {
  return action['alt'] === 'seed'
}

const theirAgentOn = (state: GameState, faction: FactionId, slot: number): FigureId | undefined =>
  contentsOf(state.figures, Location.court(slot)).find((id) => parseFigureId(id).color === faction)

const courtCardIn = (state: GameState, slot: number): string => {
  const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
  return card === undefined ? 'the Court' : courtCard(card).name
}

/** The number die is rolled, and nothing after it gives the pip back. */
export function performSeed(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (!hasGuild(state, faction, SPORE_GUIDES)) throw new Error(`${faction} does not hold Spore Guides`)
  const [rolled, rng] = roll(state.rng, 6)
  const next = said({ ...state, rng }, `${faction} rolled ${rolled} for Seed (Spore Guides)`)
  return { state: next, continue: seedAsk(next, faction, rolled, rolled, underWay(action['then'] as Action), true) }
}

/** Empath's Vision: the number die is rolled again, once, before an agent is spent on it. */
function performSeedReroll(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const [rolled, rng] = roll(state.rng, 6)
  const next = said({ ...state, rng }, `${faction} rolled ${rolled} for Seed again (Empath's Vision)`)
  return { state: next, continue: seedAsk(next, faction, rolled, rolled, action['then'] as Action) }
}

/**
 * Where the Blight goes in the cluster the roll now names, or an agent back from the Court to
 * change it. Nothing is placed only where every system of the cluster has Blight. A `fresh` roll
 * may be rolled again with Empath's Vision.
 */
function seedAsk(
  state: GameState,
  faction: FactionId,
  rolled: number,
  cluster: number,
  then: Action,
  fresh = false,
): Continue {
  const clear = clearIn(state, cluster)
  const places: Action[] = clear.map((system) => ({
    type: 'campaign/seed-place',
    faction,
    system,
    cluster,
    then,
    label: `Seed ${system}`,
  }))
  const theirs = slotsInCourt(state).filter((slot) => theirAgentOn(state, faction, slot) !== undefined)
  // The Court may hold two cards of one name, which only their places tell apart.
  const named = (slot: number): string => {
    const name = courtCardIn(state, slot)
    return theirs.some((s) => s !== slot && courtCardIn(state, s) === name) ? `${name} (Court slot ${slot})` : name
  }
  const changes = theirs.flatMap((slot) =>
    [(cluster % 6) + 1, ((cluster + 4) % 6) + 1].map(
      (to): Action => ({
        type: 'campaign/seed-change',
        faction,
        slot,
        rolled,
        to,
        then,
        label: `Return an agent from ${named(slot)}: cluster ${to}`,
      }),
    ),
  )
  const nothing: Action[] =
    clear.length === 0 ? [{ type: 'campaign/seed-nothing', faction, cluster, then, label: 'Place nothing' }] : []
  const now = cluster === rolled ? `you rolled ${rolled}` : `you rolled ${rolled}, now ${cluster}`
  const what =
    clear.length === 0 ? `Every system of cluster ${cluster} has Blight` : `Place a damaged Blight in cluster ${cluster}`
  const reroll: Action[] =
    fresh && loreActive(state, faction, EMPATHS_VISION)
      ? [{ type: 'campaign/seed-reroll', faction, then, label: "Empath's Vision: roll the number die again" }]
      : []
  return C.ask(faction, [...places, ...changes, ...nothing, ...reroll], `Seed: ${now}. ${what}`)
}

/** An agent comes back from the Court, and the roll is a cluster further on or back. */
function performSeedChange(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const to = action['to'] as number
  const agent = theirAgentOn(state, faction, slot)
  if (agent === undefined) throw new Error(`${faction} has no agent on Court slot ${slot} to return`)
  const next = said(
    { ...state, figures: move(state.figures, agent, Location.reserve(faction)) },
    `${faction} returned an agent from ${courtCardIn(state, slot)}: the roll is now ${to}`,
  )
  return { state: next, continue: seedAsk(next, faction, action['rolled'] as number, to, action['then'] as Action) }
}

function performSeedPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (!clearIn(state, action['cluster'] as number).includes(system)) throw new Error(`${system} cannot be seeded`)
  const seed = blightToPlace(state, state.figures)
  if (seed === undefined) throw new Error('there is no Blight to place')
  const from = seed.from === undefined ? '' : `, taken from ${seed.from}'s Trophies as the supply was empty`
  return {
    state: {
      ...said(state, `${faction} placed a damaged Blight in ${system}${from}`),
      figures: move(state.figures, seed.id, Location.system(system)),
      damaged: [...state.damaged.filter((id) => id !== seed.id), seed.id],
    },
    continue: C.then(action['then'] as Action),
  }
}

function performSeedNothing(state: GameState, action: Action): RuleResult {
  const cluster = action['cluster'] as number
  if (clearIn(state, cluster).length > 0) throw new Error(`cluster ${cluster} has a system with no Blight`)
  return {
    state: said(state, `${action['faction'] as string} placed nothing: every system of cluster ${cluster} has Blight`),
    continue: C.then(action['then'] as Action),
  }
}

// --- The objective -------------------------------------------------------------------------------

/** What a chapter's end is worth, by whether they win Blightkin on the table as it stands. */
function tended(table: GameState, faction: FactionId, wins: boolean): Advance | undefined {
  const declared = table.declared.some((d) => d.ambition === 'Blightkin')
  const by = declared && !wins ? 0 : gardens(table, faction).length
  if (by === 0) return undefined
  return { by, why: `controlling ${systems(by)} with fresh Blight, with Blightkin ${declared ? 'won' : 'not declared'}` }
}

/** What the chapter's end would be worth with the table as it stands. */
export const tendedNow = (state: GameState, faction: FactionId): Advance | undefined =>
  tended(state, faction, isWinning(state, faction, 'Blightkin'))

/**
 * The Naturalist in Act III: its setup and what a chapter's end is worth to its final objective.
 */
export const NATURALIST_ACT_THREE: FateAct = {
  setUp: setUpNaturalist,
  atScoring: (table, faction, { ambitionWins }) =>
    tended(
      table,
      faction,
      ambitionWins.some((win: AmbitionWin) => win.faction === faction && win.ambition === 'Blightkin'),
    ),
}

/** The Naturalist's own actions, or undefined for one that is not theirs. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/blight-prevent':
      return performPrevent(state, action)
    case 'campaign/seed-place':
      return performSeedPlace(state, action)
    case 'campaign/seed-change':
      return performSeedChange(state, action)
    case 'campaign/seed-reroll':
      return performSeedReroll(state, action)
    case 'campaign/seed-nothing':
      return performSeedNothing(state, action)
    default:
      return undefined
  }
}
