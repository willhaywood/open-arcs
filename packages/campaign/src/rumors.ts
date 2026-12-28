/**
 * The Rumor tokens, and the cards that put agents on them, in an Act III with a Pirate (Fate 12;
 * docs/30 section 7.4). Their setup, their grand ambitions and the last guesses are in `haven.ts`.
 *
 *   - **Rumors**: two True and two False, face down, each on a different planet. One True Rumor's
 *     planet has the cluster of the Pirate's Haven, and the other's has its symbol.
 *   - **Rumors of the Haven** (law, `f12-11`). The Pirate may look at the Rumors, and a Rival at
 *     one with an agent of theirs on it. In battle, a player who steals anything from the Pirate
 *     may also put 1 agent on a Rumor with none of theirs.
 *   - **Rumors Spread** (Vox, `f12-09` and `f12-10`). Crisis: in the rolled cluster every Rumor is
 *     turned face up, and every agent on one goes back. If any was turned, discard the card. When
 *     Secured: you may put an agent on a Rumor in a system with pieces of yours. Then discard it.
 *   - **Sharing Rumors** (Summit, `f12-12`). Rivals of the Pirate may take Share Rumor: one who has
 *     an agent on a Rumor has another put an agent there (`summit.ts`).
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **An agent on a Rumor is its player's piece in that system** (the official FAQ), so it is one
 *     for presence. It adds nothing to control. No hit falls on it, and there is no battle where
 *     agents are all a player has (`onlyAgents`).
 *   - **Each player has one agent on a Rumor at most**, from their supply, and only on one still
 *     face down, however it is put there: one face up has nothing left to look at.
 *   - **The Pirate may put one there too**, by Rumors Spread. It is then a Loyal piece of theirs.
 *   - **The battle line** needs no piece at the Rumor. It answers anything a raid takes from the
 *     Pirate, once for each battle, and is asked as the raid ends.
 *   - **The Crisis turns only Rumors that are face down.** With none in the cluster, the card stays
 *     in the Court.
 *   - **Share Rumor is between two Rivals of the Pirate**, and needs the consent of both, as any
 *     Negotiation action does. A Rival with an agent there may be forced to it for a Favor.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, Location, contentsOf, move, parseFigureId, present, system as systemInfo } from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { list } from './effects.js'
import { campaignState, withCampaignState } from './state.js'
import type { Rumor, Rumors } from './state.js'
import { markStep } from './steps.js'

/** The law, Rumors of the Haven, and Sharing Rumors, the card for the Summit. */
export const RUMORS_OF_THE_HAVEN = 'f12-11'
export const SHARING_RUMORS = 'f12-12'

const SPREAD = 'Rumors Spread'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

// --- who has what --------------------------------------------------------------------------------

/** What the Pirate's cards keep of the Rumors. Undefined in a game without a Pirate in Act III. */
export const rumorsOf = (state: Pick<GameState, 'ext'>): Rumors | undefined => campaignState(state).rumors

export const withRumors = (state: GameState, patch: Partial<Rumors>): GameState => {
  const held = rumorsOf(state)
  if (held === undefined) throw new Error('no Pirate has set up for Act III')
  return withCampaignState(state, { rumors: { ...held, ...patch } })
}

/** The Pirate in Act III, whose Rumors these are. */
export function rumored(state: Pick<GameState, 'ext' | 'factions'>): FactionId | undefined {
  const { fates, rumors } = campaignState(state)
  return rumors === undefined ? undefined : state.factions.find((f) => fates[f] === 'pirate')
}

/** The Rumors on the map. None until all four are placed. */
export const rumorsPlaced = (state: Pick<GameState, 'ext'>): readonly Rumor[] => rumorsOf(state)?.placed ?? []

const isAgent = (id: FigureId): boolean => parseFigureId(id).piece === 'Agent'

/** The agents on the Rumor in a system. No other rule puts an agent in one. */
export const agentsOnRumor = (state: Pick<GameState, 'figures'>, s: SystemId): readonly FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter(isAgent)

const hasAgentOn = (state: Pick<GameState, 'figures'>, faction: FactionId, s: SystemId): boolean =>
  agentsOnRumor(state, s).some((id) => parseFigureId(id).color === faction)

const spareAgent = (state: GameState, faction: FactionId): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve(faction)).find(isAgent)

/**
 * Whether `faction` may look at a Rumor's face: anyone, at one face up. Of one face down, the
 * Pirate, and a Rival with an agent on it.
 */
export function seesRumor(state: Pick<GameState, 'ext' | 'factions' | 'figures'>, faction: FactionId, rumor: Rumor): boolean {
  return rumor.up || rumored(state) === faction || hasAgentOn(state, faction, rumor.system)
}

/**
 * The planet two True Rumors make: in the cluster of the one, with the symbol of the other. A
 * cluster has one planet of each symbol.
 */
export function havenOf(state: Pick<GameState, 'board'>, rumors: readonly Rumor[]): SystemId | undefined {
  const [cluster, symbol] = (['cluster', 'symbol'] as const).map((face) => rumors.find((r) => r.face === face))
  if (cluster === undefined || symbol === undefined) return undefined
  const [of, with_] = [systemInfo(cluster.system), systemInfo(symbol.system)]
  return state.board.systems.find((s) => {
    const at = systemInfo(s)
    return !at.isGate && at.cluster === of.cluster && at.symbol === with_.symbol
  })
}

/** The Pirate's Haven, for the rules. A screen asks `havenKnownTo`. */
export const haven = (state: Pick<GameState, 'ext' | 'board'>): SystemId | undefined => havenOf(state, rumorsPlaced(state))

/** The Haven, for a player who may look at both True Rumors. */
export const havenKnownTo = (state: GameState, faction: FactionId): SystemId | undefined =>
  havenOf(
    state,
    rumorsPlaced(state).filter((r) => seesRumor(state, faction, r)),
  )

/**
 * For the `mayHarm` hook: whether `target` has only pieces in `s` that no hit can fall on, an agent
 * among them. The rest are Pilgrims and Witnesses, which other fates' players may have beside one.
 */
export function onlyAgents(state: GameState, target: ColorId, s: SystemId): boolean {
  const theirs = contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === target)
  return theirs.some(isAgent) && theirs.every((id) => ['Agent', 'Pilgrim', 'Witness'].includes(parseFigureId(id).piece))
}

// --- an agent on a Rumor -------------------------------------------------------------------------

/** What lets a player put an agent on a Rumor: Rumors Spread as they secure it, or a raid. */
type Chance = 'secured' | 'raid'

/** The Rumors a player may put an agent on now, by where they are. */
function open(state: GameState, faction: FactionId, chance: Chance): readonly SystemId[] {
  return rumorsPlaced(state)
    .filter((r) => !r.up && !hasAgentOn(state, faction, r.system))
    .filter((r) => chance === 'raid' || present(state, faction, r.system))
    .map((r) => r.system)
}

function askAgent(state: GameState, faction: FactionId, chance: Chance, says: string, then: Action): RuleResult | undefined {
  if (spareAgent(state, faction) === undefined) return undefined
  const options = open(state, faction, chance).map((system) => ({
    type: 'campaign/rumor-agent',
    faction,
    system,
    chance,
    then,
    label: `Put an agent on the Rumor at ${system}`,
  }))
  if (options.length === 0) return undefined
  return { state, continue: C.ask(faction, [...options, { type: 'action/skip', faction, then, label: 'Put no agent on a Rumor' }], says) }
}

function performAgent(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const s = action['system'] as SystemId
  const chance = action['chance'] as Chance
  const agent = spareAgent(state, faction)
  if (agent === undefined || !open(state, faction, chance).includes(s)) {
    throw new Error(`${faction} may not put an agent on a Rumor at ${s}`)
  }
  const next: GameState = {
    ...said(state, `${faction} put an agent on the Rumor at ${s} (${chance === 'secured' ? SPREAD : 'Rumors of the Haven'})`),
    figures: move(state.figures, agent, Location.system(s)),
  }
  return { state: next, continue: C.then(action['then'] as Action) }
}

// --- Rumors Spread -------------------------------------------------------------------------------

/** Its Crisis, in the rolled cluster. `turned` says whether the card is discarded. */
export function rumorsCrisis(state: GameState): { readonly state: GameState; readonly turned: boolean } {
  const cluster = campaignState(state).lastEvent?.cluster
  if (cluster === undefined) throw new Error(`${SPREAD} has no rolled cluster`)
  const placed = rumorsPlaced(state)
  const down = placed.filter((r) => !r.up && systemInfo(r.system).cluster === cluster).map((r) => r.system)
  if (down.length === 0) return { state: said(state, `${SPREAD}: no Rumor is face down in cluster ${cluster}`), turned: false }
  let { figures } = state
  const home: string[] = []
  for (const s of down) {
    for (const id of agentsOnRumor(state, s)) {
      const { color } = parseFigureId(id)
      figures = move(figures, id, Location.reserve(color))
      home.push(`${color}'s from ${s}`)
    }
  }
  const told = said(
    { ...state, figures },
    ...down.map((s) => `${SPREAD}: the Rumor at ${s} was turned face up: ${rumorSays(placed.find((r) => r.system === s)!)}`),
    ...(home.length === 0 ? [] : [`${SPREAD}: ${home.length === 1 ? 'an agent went' : 'the agents went'} back to supply: ${list(home)}`]),
  )
  const next = withRumors(told, { placed: placed.map((r) => (down.includes(r.system) ? { ...r, up: true } : r)) })
  return { state: markStep(next, down), turned: true }
}

/** A Rumor's face in words: what it says of the Haven, for one that is True. */
export function rumorSays({ face, system }: Rumor): string {
  if (face === 'false') return 'a False Rumor'
  const { cluster, symbol } = systemInfo(system)
  return face === 'cluster' ? `True, the Haven is in cluster ${cluster}` : `True, the Haven has the symbol ${symbol}`
}

/** "You may place an agent on a Rumor in a system with Loyal pieces." `then` discards the card. */
export function rumorsSecured(state: GameState, faction: FactionId, then: Action): RuleResult {
  return (
    askAgent(state, faction, 'secured', `${SPREAD}: you may put an agent on a Rumor where you have a piece, and look at it`, then) ?? {
      state: said(state, `${SPREAD}: ${faction} has no Rumor to put an agent on`),
      continue: C.then(then),
    }
  )
}

// --- Rumors of the Haven: stealing from the Pirate -----------------------------------------------

/** The part of a battle's context this reads. */
interface RaidContext {
  readonly faction: FactionId
  readonly enemy: string
}

/** The table as a raid takes something, with it noted when it is the Pirate it is taken from. */
export function noteStolen(state: GameState, action: Action): GameState {
  const { faction, enemy } = action['ctx'] as RaidContext
  return rumored(state) === enemy ? withRumors(state, { stole: faction }) : state
}

/**
 * Before a battle settles, "you may also place 1 agent on a Rumor", for a raider who stole from the
 * Pirate in it. It goes on to the settling. Undefined where there is nothing to ask of it, and the
 * note goes with whichever question the battle ends on.
 */
export function rumorAfterRaid(state: GameState, settle: Action): RuleResult | undefined {
  const thief = rumorsOf(state)?.stole
  if (thief === undefined) return undefined
  const next = withRumors(state, { stole: undefined })
  const says = `Rumors of the Haven: you stole from ${rumored(state)}, so you may put an agent on a Rumor, and look at it`
  return askAgent(next, thief, 'raid', says, settle) ?? { state: next, continue: C.then(settle) }
}

// --- Sharing Rumors ------------------------------------------------------------------------------

/**
 * Share Rumor, between two Rivals of the Pirate: where `from` has an agent on a Rumor and `to` has
 * none. Whether `to` has an agent to put there is the Summit's to read.
 */
export function rumorsToShare(state: GameState, from: FactionId, to: FactionId): readonly SystemId[] {
  const pirate = rumored(state)
  if (pirate === undefined || pirate === from || pirate === to) return []
  return rumorsPlaced(state)
    .filter((r) => !r.up && hasAgentOn(state, from, r.system) && !hasAgentOn(state, to, r.system))
    .map((r) => r.system)
}

// --- taking a turn back --------------------------------------------------------------------------

/**
 * For the `takeBackLock` hook: a Rival has put an agent on a Rumor, and so has seen its face. A
 * joined game will not let that be taken back.
 */
export function rumorLock(before: GameState, after: GameState): string | undefined {
  const pirate = rumored(after)
  if (pirate === undefined) return undefined
  const seen = rumorsPlaced(after).some((r) =>
    after.factions.some((f) => f !== pirate && !r.up && hasAgentOn(after, f, r.system) && !hasAgentOn(before, f, r.system)),
  )
  return seen ? 'a Rumor was looked at' : undefined
}

/** This file's own action, or undefined for any other. */
export const perform = (state: GameState, action: Action): RuleResult | undefined =>
  action.type === 'campaign/rumor-agent' ? performAgent(state, action) : undefined
