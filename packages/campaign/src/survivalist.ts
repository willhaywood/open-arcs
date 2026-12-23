/**
 * The Survivalist (Fate 18, Act III): a fate drawn for Act III, who builds Bunkers across the Reach
 * and takes Captives into them (docs/30 section 6.2).
 *
 *   - **Setup** (objective card, setup side), after the Flagship's Resettle, which every "C" fate's
 *     card opens with (`flagship-resettle.ts`): gain Vow of Survival, and Building Bunkers with its
 *     9 Bunkers. Add Bunkers and Captive Release to the rules booklet.
 *   - **Objective**, 22, 18 or 14 for two, three or four players. Each time they win an ambition,
 *     the lower of the Captives they have and the Bunkers on the map. And 1 each time a Blight
 *     Crisis happens at a planet with a Bunker. At 0 with at least 1 Power, they win the campaign
 *     (`campaign-end.ts`).
 *   - **Building Bunkers** (ability), in the errata's words: a Bunker is a Loyal piece. They build
 *     one on a planet, where they have a Loyal piece and there is no Bunker, by scrapping an agent
 *     from their supply too, and capture an agent from a Rival's supply.
 *   - **Bunkers** (law): a Bunker is harmed as a building is, 2 hits to damage it and 2 more to
 *     destroy it. It fills no building slot and cannot be raided. A Rival who destroys one scraps
 *     one of the Survivalist's Captives.
 *   - **Vow of Survival** (lore): its holder cannot declare Tyrant. First place in an ambition pays
 *     them the second's Power alone, with no city bonus. As Tyrant returns Captives they keep 1 for
 *     each Bunker on the map.
 *   - **Captive Release** (Edict 85): in turn order, each player with more Power than the
 *     Survivalist whose agents are among their Captives may name a Bunker they control. The
 *     Survivalist then returns all of those agents, or Provokes Outrage of its planet's type.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.2 settles:
 *
 *   - **A Bunker is built with a Build action**, and arrives damaged where another controls the
 *     system, by the base rule. The capture is not optional: the Survivalist picks the Rival, and
 *     with no Rival's agent to take, the Bunker is built all the same.
 *   - **A single building hit left over is lost.** Neither raid dice nor a raid read a Bunker
 *     (FAQ).
 *   - **The Rival who destroys a Bunker picks the Captive**, once the damage is confirmed and
 *     before the raid. The Bunker is their Trophy, as a Banner is (docs/26). Breaking Worlds takes
 *     a Bunker to its card and scraps nothing (`planet-breaker.ts`).
 *   - **The kept Captives** are picked as scoring begins, when Tyrant is to be scored, a damaged
 *     Bunker counting. With no Bunker on the map they keep none.
 *   - **The objective counts the Captives on the table as scoring began.** Who won an ambition is
 *     read from each player's own count, as every objective reads it (docs/29 section 9).
 *   - **A Blight Crisis counts at each planet with Blight and a Bunker** each time the Crises
 *     resolve, with a ship there to hit or without. One that is prevented does not happen.
 *   - **Material and Fuel in the Captives are Captives here** (`guardian.ts`), if the holder of
 *     Green Vault is the Survivalist too: they count, may be kept and may be scrapped.
 *
 * This file imports none of `laws.ts`, `edicts.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  Location,
  VOW_OF_SURVIVAL,
  captiveTokens,
  captured,
  contentsOf,
  figureId,
  hasLore,
  isResourceToken,
  move,
  parseFigureId,
  parseResourceToken,
  place,
  planetResource,
  present,
  provokeOutrage,
  register,
  remove,
  rules,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Ambition, AmbitionWin, ColorId, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { controls } from './control.js'
import type { Advance, FateAct } from './fate-acts.js'
import { blightGround } from './steps.js'
import { campaignState, withCampaignState } from './state.js'
import { isWinning } from './winning.js'

/** Where the objective marker starts, by the number of players. */
export const SURVIVALIST_OBJECTIVE: Readonly<Record<number, number>> = { 2: 22, 3: 18, 4: 14 }

/** The Bunker tokens Building Bunkers comes with. */
export const BUNKERS = 9

/** "Tough": the building hits that damage a fresh Bunker, and that destroy a damaged one. */
export const BUNKER_TOUGHNESS = 2

/** The Survivalist's ability card, their law and Edict 85. */
export const BUILDING_BUNKERS = 'f18-03'
export const BUNKERS_LAW = 'f18-04'
export const CAPTIVE_RELEASE = 'f18-05'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const isBunker = (id: FigureId): boolean => parseFigureId(id).piece === 'Bunker'

/**
 * The player who is the Survivalist, with the act's setup done, if anyone is. A Survivalist dealt
 * before the fate was built has no marker, and is not one here.
 */
export function survivalist(state: GameState): FactionId | undefined {
  const { fates, objectives } = campaignState(state)
  return state.factions.find((f) => fates[f] === 'survivalist' && objectives[f] !== undefined)
}

// --- Bunkers -------------------------------------------------------------------------------------

/** The Bunker standing in a system, if one is. There is 1 at most. */
export const bunkerAt = (state: Pick<GameState, 'figures'>, s: SystemId): FigureId | undefined =>
  contentsOf(state.figures, Location.system(s)).find(isBunker)

/** The planets with a Bunker, in the board's order. */
export const bunkerPlanets = (state: Pick<GameState, 'figures' | 'board'>): readonly SystemId[] =>
  state.board.systems.filter((s) => bunkerAt(state, s) !== undefined)

/** The Bunkers in a player's supply, which they may build. */
export const bunkersInSupply = (state: Pick<GameState, 'figures'>, faction: FactionId): readonly FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter(isBunker)

const agentInSupply = (state: GameState, faction: FactionId): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')

/** The pile for pieces out of the game, which a campaign has once something is scrapped. */
const withScrapPile = (figures: GameState['figures']): GameState['figures'] =>
  figures.contents.has(Location.scrap()) ? figures : register(figures, Location.scrap())

/**
 * For the `alsoHit` hook, defending: `faction`'s Bunker in `s`, which takes building hits. A
 * building does not take an attacker's own hits, so neither does a Bunker.
 */
export function bunkersHit(state: GameState, faction: FactionId, s: SystemId, role: 'attacker' | 'defender'): readonly FigureId[] {
  const bunker = role === 'defender' ? bunkerAt(state, s) : undefined
  return bunker === undefined || parseFigureId(bunker).color !== faction ? [] : [bunker]
}

/** For the `buildingHitsToHarm` hook: a Bunker is Tough. */
export const bunkerToughness = (piece: FigureId): number | undefined => (isBunker(piece) ? BUNKER_TOUGHNESS : undefined)

// --- Building one --------------------------------------------------------------------------------

/**
 * The planets where the Survivalist may build a Bunker now: each with none, in a system where they
 * may build (a Loyal piece there, or what a mode opens to them), while they have a Bunker and an
 * agent in their supply. A Broken World is a planet still (FAQ).
 */
export function bunkerSites(state: GameState, faction: FactionId): readonly SystemId[] {
  if (survivalist(state) !== faction || bunkersInSupply(state, faction).length === 0) return []
  if (agentInSupply(state, faction) === undefined) return []
  const mayBuild = (s: SystemId): boolean => present(state, faction, s) || state.hooks.mayBuildIn?.(state, faction, s) === true
  return state.board.systems.filter((s) => !systemInfo(s).isGate && bunkerAt(state, s) === undefined && mayBuild(s))
}

/** For the `buildExtras` hook: a Bunker, on each planet where one may be built. */
export const bunkerBuilds = (state: GameState, faction: FactionId, then: Action): Action[] =>
  bunkerSites(state, faction).map((system) => ({
    type: 'campaign/bunker-build',
    faction,
    system,
    then,
    label: `Build Bunker in ${system}`,
  }))

/** The Bunker is built and the agent scrapped, and then a Rival's agent captured. */
function performBuild(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const then = action['then'] as Action
  if (!bunkerSites(state, faction).includes(system)) throw new Error(`${faction} may not build a Bunker in ${system} now`)
  const bunker = bunkersInSupply(state, faction)[0]!
  // Anything built in a system another controls is placed damaged (7.2.2), judged before it lands.
  const contested =
    state.colors.some((c) => c !== faction && rules(state, c, system)) &&
    state.hooks.buildsFresh?.(state, faction, 'Bunker', system) !== true
  const scrapped = move(withScrapPile(state.figures), agentInSupply(state, faction)!, Location.scrap())
  const built: GameState = {
    ...said(
      state,
      `${faction} built a Bunker in ${system}${contested ? ', damaged, as another controls the system' : ''}, ` +
        'and scrapped an agent from their supply',
    ),
    figures: move(scrapped, bunker, Location.system(system)),
    damaged: contested ? [...state.damaged, bunker] : state.damaged,
  }
  const rivals = built.factions.filter((f) => f !== faction && agentInSupply(built, f) !== undefined)
  if (rivals.length === 0) {
    return { state: said(built, `No rival of ${faction} had an agent in supply to capture`), continue: C.then(then) }
  }
  if (rivals.length === 1) return { state: capture(built, faction, rivals[0]!), continue: C.then(then) }
  return {
    state: built,
    continue: C.ask(
      faction,
      rivals.map((rival) => ({ type: 'campaign/bunker-capture', faction, rival, then, label: `Capture ${rival}'s agent` })),
      "Building Bunkers: capture an agent from a rival's supply",
    ),
  }
}

function capture(state: GameState, faction: FactionId, rival: FactionId): GameState {
  const agent = agentInSupply(state, rival)
  if (agent === undefined) throw new Error(`${rival} has no agent in supply to capture`)
  const taken = said(
    { ...state, figures: move(state.figures, agent, Location.captives(faction)) },
    `${faction} captured an agent from ${rival}'s supply (Building Bunkers)`,
  )
  return captured(taken, faction, [agent])
}

// --- Captives ------------------------------------------------------------------------------------

/** Every Captive a player has: agents, and what Green Vault put with them. */
const captivesOf = (state: GameState, faction: FactionId): readonly string[] => [
  ...contentsOf(state.figures, Location.captives(faction)),
  ...captiveTokens(state.resources, faction),
]

/** Captives alike, which are one choice: a player's agents, or a resource. */
interface CaptiveKind {
  /** `blue's agent`, or `Fuel`. */
  readonly what: string
  readonly ids: readonly string[]
}

const captiveName = (id: string): string =>
  isResourceToken(id) ? parseResourceToken(id).resource : `${parseFigureId(id).color}'s ${parseFigureId(id).piece.toLowerCase()}`

function kindsOf(captives: readonly string[]): readonly CaptiveKind[] {
  const kinds = new Map<string, string[]>()
  for (const id of captives) kinds.set(captiveName(id), [...(kinds.get(captiveName(id)) ?? []), id])
  return [...kinds].map(([what, ids]) => ({ what, ids }))
}

/** One answer for each kind of Captive, saying how many there are of it. */
const captiveAnswers = (kinds: readonly CaptiveKind[], verb: string, answer: Action): Action[] =>
  kinds.map(({ what, ids }) => ({
    ...answer,
    captive: ids[0]!,
    of: ids.length,
    label: `${verb} ${what}${ids.length === 1 ? '' : ` (${ids.length} there)`}`,
  }))

// --- A Bunker destroyed --------------------------------------------------------------------------

/** Whether a hit being dealt destroys a Bunker, which takes the Rival dealing it a Captive too. */
export function breaksBunker(state: GameState, action: Action): boolean {
  const target = action['target'] as FigureId
  return isBunker(target) && state.damaged.includes(target)
}

/** A Rival has destroyed a Bunker with the hits they are dealing: noted until they confirm them. */
export const noteBunkerBroken = (state: GameState, action: Action): GameState =>
  withCampaignState(state, { bunkerBroken: (action['ctx'] as { faction: FactionId }).faction })

/**
 * The hits are dealt and the damage confirmed: the Rival who destroyed a Bunker scraps one of the
 * Survivalist's Captives, which they pick where the Captives are not all alike. Then `finish`, the
 * battle's own end, goes on. Undefined where no Bunker was destroyed.
 */
export function settleBunkerBroken(state: GameState, finish: Action): RuleResult | undefined {
  const by = campaignState(state).bunkerBroken
  if (by === undefined) return undefined
  const next = withCampaignState(state, { bunkerBroken: undefined })
  const owner = survivalist(next)
  const kinds = owner === undefined ? [] : kindsOf(captivesOf(next, owner))
  if (owner === undefined || kinds.length === 0) {
    return { state: said(next, `${by} destroyed a Bunker, and there was no Captive to scrap`), continue: C.then(finish) }
  }
  if (kinds.length === 1) return { state: scrapCaptive(next, by, owner, kinds[0]!.ids[0]!), continue: C.then(finish) }
  return {
    state: next,
    continue: C.ask(
      by,
      captiveAnswers(kinds, 'Scrap', { type: 'campaign/bunker-scrap', faction: by, owner, then: finish }),
      `Bunkers: you destroyed one. Scrap 1 of ${owner}'s Captives, out of the game`,
    ),
  }
}

/** One Captive out of the game: an agent its player will not have back, or a resource. */
function scrapCaptive(state: GameState, by: FactionId, owner: FactionId, captive: string): GameState {
  if (!captivesOf(state, owner).includes(captive)) throw new Error(`${captive} is not a Captive of ${owner}'s`)
  const gone: GameState = isResourceToken(captive)
    ? { ...state, resources: remove(state.resources, captive) }
    : { ...state, figures: move(withScrapPile(state.figures), captive, Location.scrap()) }
  return said(gone, `${by} destroyed a Bunker, and scrapped ${captiveName(captive)} from ${owner}'s Captives`)
}

// --- Vow of Survival -----------------------------------------------------------------------------

/** For the `mayDeclare` hook: "You cannot declare the Tyrant ambition." */
export function vowForbids(state: GameState, faction: FactionId, ambition: Ambition): false | undefined {
  return ambition === 'Tyrant' && hasLore(state, faction, VOW_OF_SURVIVAL) ? false : undefined
}

/**
 * For the `firstPaysSecond` hook: a first place pays the lore's holder the second's Power alone.
 */
export const vowPaysSecond = (state: GameState, faction: FactionId): true | undefined =>
  hasLore(state, faction, VOW_OF_SURVIVAL) ? true : undefined

/**
 * The Captives the holder has picked to keep, how many more they may, and those left to pick from.
 */
function keeping(state: GameState, faction: FactionId): { picked: readonly string[]; more: number; rest: readonly string[] } {
  const held = captivesOf(state, faction)
  const picked = campaignState(state).captivesKept ?? []
  return {
    picked,
    more: Math.min(bunkerPlanets(state).length, held.length) - picked.length,
    rest: held.filter((id) => !picked.includes(id)),
  }
}

/**
 * For the `keepsCaptives` hook: 1 for each Bunker on the map. Those picked before the scoring, and
 * where that left nothing to pick, the first of the rest.
 */
export function vowKeeps(state: GameState, faction: FactionId): readonly string[] | undefined {
  if (!hasLore(state, faction, VOW_OF_SURVIVAL)) return undefined
  const { picked, more, rest } = keeping(state, faction)
  return [...picked, ...rest.slice(0, more)]
}

/**
 * As scoring begins, with Tyrant to be scored: which Captives the holder of Vow of Survival keeps,
 * one at a time, while there is a choice to make. `scoring` is the scoring, which each answer goes
 * back to.
 */
export function keepAsk(state: GameState, scoring: Action): Continue | undefined {
  if (!state.declared.some((d) => d.ambition === 'Tyrant')) return undefined
  const faction = state.factions.find((f) => hasLore(state, f, VOW_OF_SURVIVAL))
  if (faction === undefined) return undefined
  const { picked, more, rest } = keeping(state, faction)
  const kinds = kindsOf(rest)
  if (more <= 0 || rest.length <= more || kinds.length === 1) return undefined
  return C.ask(
    faction,
    captiveAnswers(kinds, 'Keep', { type: 'campaign/keep-captive', faction, more, then: scoring }),
    `Vow of Survival: Tyrant is about to be scored. Keep ${more}${picked.length > 0 ? ' more' : ''} of your Captives`,
  )
}

function performKeep(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const captive = action['captive'] as string
  const { picked, more, rest } = keeping(state, faction)
  if (!hasLore(state, faction, VOW_OF_SURVIVAL) || more <= 0 || !rest.includes(captive)) {
    throw new Error(`${faction} may not keep ${captive}`)
  }
  const next = said(state, `${faction} will keep ${captiveName(captive)} in their Captives (Vow of Survival)`)
  return { state: withCampaignState(next, { captivesKept: [...picked, captive] }), continue: C.then(action['then'] as Action) }
}

/** The chapter is scored: what was picked is forgotten. */
export const forgetKept = (state: GameState): GameState =>
  campaignState(state).captivesKept === undefined ? state : withCampaignState(state, { captivesKept: undefined })

// --- Captive Release -----------------------------------------------------------------------------

/** The Survivalist's Captives that are a player's own agents. */
const heldOf = (state: GameState, owner: FactionId, holder: FactionId): readonly FigureId[] =>
  contentsOf(state.figures, Location.captives(holder)).filter((id) => parseFigureId(id).color === (owner as ColorId))

/**
 * The Bunkers a player may name in Captive Release: those they control, if they have more Power
 * than the Survivalist and agents among their Captives.
 */
export function releaseBunkers(state: GameState, faction: FactionId): readonly SystemId[] {
  const holder = survivalist(state)
  if (holder === undefined || (state.power[faction] ?? 0) <= (state.power[holder] ?? 0)) return []
  if (heldOf(state, faction, holder).length === 0) return []
  return bunkerPlanets(state).filter((s) => controls(state, faction, s))
}

const Release = (left: readonly FactionId[], then: Action): Action => ({ type: 'campaign/captive-release', left, then })

/**
 * The next player in turn order with a Bunker to name is asked for one. `left`: those yet to be.
 */
function performRelease(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const holder = survivalist(state)
  const asked = action['left'] as readonly FactionId[] | undefined
  const left = asked ?? state.initiativeOrder
  const at = left.findIndex((f) => releaseBunkers(state, f).length > 0)
  if (holder === undefined || at === -1) {
    const none = asked === undefined && holder !== undefined
    return {
      state: none ? said(state, `Captive Release: nobody may ask ${holder} for their agents`) : state,
      continue: C.then(then),
    }
  }
  const faction = left[at]!
  const next = Release(left.slice(at + 1), then)
  const theirs = count(heldOf(state, faction, holder).length, 'agent')
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...releaseBunkers(state, faction).map((system) => ({
          type: 'campaign/release-name',
          faction,
          system,
          then: next,
          label: `Name the Bunker at ${system} (${planetResource(state, system) as string})`,
        })),
        { type: 'campaign/release-pass', faction, then: next, label: 'Name none' },
      ],
      `Captive Release: ${holder} has ${theirs} of yours. Name a Bunker you control, and ${holder} returns them or Provokes Outrage of its planet's type`,
    ),
  }
}

/** A Bunker is named: the Survivalist returns that player's agents, or Provokes the Outrage. */
function performName(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const then = action['then'] as Action
  const holder = survivalist(state)
  if (holder === undefined || !releaseBunkers(state, faction).includes(system)) {
    throw new Error(`${faction} may not name the Bunker at ${system}`)
  }
  const theirs = heldOf(state, faction, holder).length
  const answer = { faction: holder, owner: faction, system, then }
  return {
    state: said(state, `${faction} named the Bunker at ${system} (Captive Release)`),
    continue: C.ask(
      holder,
      [
        { type: 'campaign/release-return', ...answer, label: `Return ${faction}'s ${count(theirs, 'agent')}` },
        { type: 'campaign/release-outrage', ...answer, label: `Provoke ${planetResource(state, system) as string} Outrage` },
      ],
      `Captive Release: ${faction} named the Bunker at ${system}. Return their ${count(theirs, 'agent')}, or Provoke Outrage`,
    ),
  }
}

function performReturn(state: GameState, action: Action): RuleResult {
  const holder = action['faction'] as FactionId
  const owner = action['owner'] as FactionId
  const agents = heldOf(state, owner, holder)
  let { figures } = state
  for (const id of agents) figures = move(figures, id, Location.reserve(owner))
  return {
    state: said({ ...state, figures }, `${holder} returned ${owner}'s ${count(agents.length, 'agent')} (Captive Release)`),
    continue: C.then(action['then'] as Action),
  }
}

function performOutrage(state: GameState, action: Action): RuleResult {
  const holder = action['faction'] as FactionId
  const kept = said(state, `${holder} kept ${action['owner'] as string}'s agents (Captive Release)`)
  return {
    state: provokeOutrage(kept, holder, planetResource(state, action['system'] as SystemId)!),
    continue: C.then(action['then'] as Action),
  }
}

// --- The objective -------------------------------------------------------------------------------

/** "Keep the People Safe": the lower of the two, for each ambition won. */
function keptSafe(table: GameState, faction: FactionId, won: number): Advance | undefined {
  const [captives, bunkers] = [captivesOf(table, faction).length, bunkerPlanets(table).length]
  const by = won * Math.min(captives, bunkers)
  if (by === 0) return undefined
  return { by, why: `winning ${count(won, 'ambition')} with ${count(captives, 'Captive')} and ${count(bunkers, 'Bunker')} on the map` }
}

/** What "Keep the People Safe" would be worth with the table as it stands. */
export function keptSafeNow(state: GameState, faction: FactionId): Advance | undefined {
  const declared = [...new Set(state.declared.map((d) => d.ambition))]
  return keptSafe(state, faction, declared.filter((ambition) => isWinning(state, faction, ambition)).length)
}

type Advancing = (state: GameState, faction: FactionId, by: number, why: string) => GameState

/**
 * "Protect Against the Blight": 1 for each of `systems`, each with a Blight Crisis now, that has a
 * Bunker.
 */
function sheltered(state: GameState, systems: readonly SystemId[], advance: Advancing): GameState {
  const faction = survivalist(state)
  if (faction === undefined) return state
  return systems
    .filter((s) => bunkerAt(state, s) !== undefined)
    .reduce((next, s) => advance(next, faction, 1, `a Blight Crisis at ${s}, a planet with a Bunker`), state)
}

/**
 * The Crises have begun: the Blight with no ship beside it has its Crisis too, and hits nothing. It
 * is no step of its own, so it counts here, once it is settled which Crises are prevented.
 */
export function crisesBegun(result: RuleResult, advance: Advancing): RuleResult {
  if (result.continue.kind === 'ask') return result
  return { ...result, state: sheltered(result.state, blightGround(result.state).quiet, advance) }
}

/** One Blight Crisis has been resolved, in the first of the action's systems. */
export function crisisResolved(result: RuleResult, action: Action, advance: Advancing): RuleResult {
  return { ...result, state: sheltered(result.state, (action['systems'] as readonly SystemId[]).slice(0, 1), advance) }
}

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card, past the Flagship. */
function setUpSurvivalist(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = SURVIVALIST_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Survivalist has no objective for ${state.factions.length} players`)
  const bunkers = Array.from({ length: BUNKERS }, (_, i) => figureId(faction, 'Bunker', i + 1))
  const gained: GameState = {
    ...said(
      state,
      `${faction} is the Survivalist: Keep the People Safe and Protect Against the Blight`,
      `${faction} gained Vow of Survival, and Building Bunkers with ${count(BUNKERS, 'Bunker')}`,
      'The Bunkers law is in force, and Captive Release joined the Edicts',
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), VOW_OF_SURVIVAL] },
    figures: place(state.figures, bunkers, Location.reserve(faction)),
  }
  const { laws, edicts, objectives } = campaignState(gained)
  return {
    state: withCampaignState(gained, {
      laws: [...(laws ?? []), BUNKERS_LAW],
      edicts: [...(edicts ?? []), CAPTIVE_RELEASE],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

/** The Survivalist in Act III: its setup and what a scoring is worth to its final objective. */
export const SURVIVALIST_ACT_THREE: FateAct = {
  setUp: setUpSurvivalist,
  atScoring: (table, faction, { ambitionWins }) =>
    keptSafe(table, faction, ambitionWins.filter((win: AmbitionWin) => win.faction === faction).length),
}

/** The Survivalist's own actions, or undefined for one that is not theirs. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/bunker-build':
      return performBuild(state, action)
    case 'campaign/bunker-capture':
      return {
        state: capture(state, action['faction'] as FactionId, action['rival'] as FactionId),
        continue: C.then(action['then'] as Action),
      }
    case 'campaign/bunker-scrap':
      return {
        state: scrapCaptive(state, action['faction'] as FactionId, action['owner'] as FactionId, action['captive'] as string),
        continue: C.then(action['then'] as Action),
      }
    case 'campaign/keep-captive':
      return performKeep(state, action)
    case 'campaign/captive-release':
      return performRelease(state, action)
    case 'campaign/release-name':
      return performName(state, action)
    case 'campaign/release-pass':
      return {
        state: said(state, `${action['faction'] as string} named no Bunker (Captive Release)`),
        continue: C.then(action['then'] as Action),
      }
    case 'campaign/release-return':
      return performReturn(state, action)
    case 'campaign/release-outrage':
      return performOutrage(state, action)
    default:
      return undefined
  }
}
