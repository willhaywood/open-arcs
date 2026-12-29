/**
 * Between two acts: the act's end, and the next act's setup (campaign rulebook p7 and p29; docs/24
 * section 5, steps 8 to 14).
 *
 * Once every fate for the next act is chosen (`choose-fate.ts`), the act is over. If the next act
 * can be played, the player with the initiative is asked to begin it, and the table reads the act's
 * result on the screen between acts while they do. If it cannot, the game ends there. Act III has
 * no Intermission after it, and ends the campaign (`campaign-end.ts`). Then the setup, a step at a
 * time, in the rulebook's order:
 *
 *   - **The turn.** The act moves on, the chapter goes back to 0, and each player's fate is the
 *     one they chose. The objective markers come off: each fate's setup places its own. The
 *     Golems law wakes every Golem (`wakeAtSetup`), whether or not anyone is still the Caretaker.
 *   - **B. The Court.** The Court deck is shuffled, the row dealt again and the Imperial Council
 *     is In Session (`court.ts`).
 *   - **C. The gates.** One damaged Blight at each gate with no Blight and no ships. A stop, so the
 *     table sees where it went.
 *   - **D. The planets.** The event die is rolled. In each cluster, one damaged Blight at the planet
 *     of the symbol rolled, or, where that planet has Blight, one at each other planet of the
 *     cluster without it. Another stop. Blight is placed while the supply has it.
 *   - **E. The ambition boxes**, at two players only: the number die is rolled twice and the
 *     resources of the planets in the two clusters go on the boxes, as at Act I's setup.
 *   - **F and G. The fates**, one player at a time in turn order: the setup side of each fate's
 *     objective card, the objective marker's start included. A fate not built for the act is
 *     inert and sets up nothing (docs/24 section 7.1). A "C" fate's card opens with the Resettle,
 *     asked of a player who has a Flagship, whether the fate is built or not.
 *   - **F. The resources.** Each player may rearrange their resources, in turn order.
 *   - **H and A.** The first chapter starts as any chapter does: six cards each, and the chapter's
 *     three ambition markers, further along for each act played (`chapterMarkers`).
 *
 * Not decided by the rulebook, and taken here: who sends the setup on at its stops (the player
 * with the initiative), and a second roll at step E that repeats the first is rolled again, so
 * the boxes hold two clusters' resources.
 */

import {
  Continue as C,
  Location,
  MARKERS,
  StartChapter,
  arrangeThen,
  contentsOf,
  move,
  parseFigureId,
  pick,
  roll,
  setOutOnAmbitionBoxes,
  slotTokens,
  slotsOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, AmbitionMarker, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { scrapDemand } from './advocates-demand.js'
import { wakeAtSetup } from './caretaker.js'
import { dealActCourt } from './court.js'
import { list } from './effects.js'
import { actOf, fateActOf, isBuilt, resolutionApplies } from './fate-acts.js'
import { FATE } from './fates.js'
import { mayResettleFlagship, resettleFlagshipAsk } from './flagship-resettle.js'
import { isShiplike } from './flagship.js'
import { clusterResources } from './setup.js'
import { scrapStrayOath } from './peacekeeper.js'
import { ACT_NAME, CHAPTERS_IN_ACT, PLANET_SYMBOLS, campaignState, withCampaignState } from './state.js'
import type { Act, EventStep } from './state.js'
import { pause } from './steps.js'

/** Once every fate for the next act is revealed: the act is over. */
export const ActOver = (): Action => ({ type: 'campaign/act-over' })

/** The answer to the stop between acts: set the next act up. */
const BeginAct = (faction: FactionId, act: Act): Action => ({
  type: 'campaign/act-setup',
  faction,
  label: `Begin Act ${ACT_NAME[act]}`,
})

/** Setup C and D: Blight at the empty gates, then at the planets of the rolled symbol. */
const ActBlight = (part: 'gates' | 'planets'): Action => ({ type: 'campaign/act-blight', part })

/** Setup E, which only a two-player game does anything at. */
const ActAmbitions = (): Action => ({ type: 'campaign/act-ambitions' })

/** Setup F and G for one player's fate. It carries `resettled` once the Resettle is answered. */
const FateSetUp = (faction: FactionId): Action => ({ type: 'campaign/act-fate-setup', faction })

/** Setup F: one player may rearrange their resources. */
const ActArrange = (faction: FactionId): Action => ({ type: 'campaign/act-arrange', faction })

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** The act whose fates an Intermission draws: the one after the act that has just ended. */
export function nextAct(state: Pick<GameState, 'act'>): Act {
  const act = actOf(state)
  if (act === 3) throw new Error('Act III is the last act: there is none after it')
  return (act + 1) as Act
}

/**
 * The rules version Act III is played from (docs/30 section 4.1). A game begun before it ends after
 * Act II, one begun with the development option too, which the fates' own versions would let in.
 */
export const ACT_THREE_FROM = 33

/** The last act a game's rules have. */
export const lastAct = (state: Pick<GameState, 'rulesVersion'>): Act => (state.rulesVersion < ACT_THREE_FROM ? 2 : 3)

/**
 * Whether the next act can be played once its fates are chosen: the game's rules have the act, and
 * every player's fate is built for it, or may be played inert under the development option. When
 * the draw had too few built fates for the table it dealt from the whole set (`choose-fate.ts`),
 * so here a fate that is not built ends the game.
 */
export function nextActPlayable(state: GameState): boolean {
  const next = nextAct(state)
  if (next > lastAct(state)) return false
  const { nextFates, dealUnbuiltFates } = campaignState(state)
  return dealUnbuiltFates || state.factions.every((f) => isBuilt(nextFates[f]!, next, state.rulesVersion))
}

/**
 * The three ambition markers a chapter offers. Act I's are the base game's (`chapterAmbitionable`),
 * and each act played starts one marker further along: setup A flips the two lowest markers to
 * their higher sides at the start of Acts II and III (p7). From Act III's second chapter on, it
 * is the same three markers.
 */
export function chapterMarkers(chapter: number, act: Act): AmbitionMarker[] {
  const start = Math.max(0, chapter + act - 2)
  return MARKERS.slice(start, start + 3)
}

/** The next act's setup, or the game's end where it cannot be played. */
export function performActOver(state: GameState): RuleResult {
  if (!nextActPlayable(state)) return gameOver(state)
  const act = actOf(state)
  const next = nextAct(state)
  const holder = state.initiativeOrder[0]!
  return {
    state: said(state, `Act ${ACT_NAME[act]} is over`),
    continue: C.ask(holder, [BeginAct(holder, next)], `Act ${ACT_NAME[act]} is over: begin Act ${ACT_NAME[next]}`),
  }
}

/**
 * The game stops between acts, and names the act's leader the way the base game's last chapter
 * does. The act's result is the Power before the Intermission halved it.
 */
function gameOver(state: GameState): RuleResult {
  const act = actOf(state)
  const { actPower } = campaignState(state)
  const leader = state.factions.reduce((a, b) => ((actPower[b] ?? 0) > (actPower[a] ?? 0) ? b : a))
  const power = actPower[leader] ?? 0
  return {
    state: { ...state, isOver: true, winners: [leader] },
    continue: C.gameOver(
      [leader],
      `Act ${ACT_NAME[act]} ended after ${CHAPTERS_IN_ACT[act]} chapters; ${leader} leads with ${power} power. ` +
        'The campaign preview stops here',
    ),
  }
}

/** The act moves on, each player takes the fate they chose, the Golems wake, and setup B deals the Court. */
export function performActSetup(state: GameState): RuleResult {
  if (!nextActPlayable(state)) throw new Error('the next act cannot be played')
  const act = nextAct(state)
  const { nextFates } = campaignState(state)
  const fates = state.initiativeOrder.map((f) => `${f} the ${FATE[nextFates[f]!].name}`)
  const turned = withCampaignState(
    said({ ...state, act, chapter: 0 }, `Act ${ACT_NAME[act]} begins. The fates: ${list(fates)}`),
    { fates: { ...nextFates }, nextFates: {}, nextFateDraw: {}, objectives: {}, actPower: {} },
  )
  // A game begun before the Advocate's Resolution card was applied keeps the edict, which does
  // nothing without them (`edict-order.ts`).
  const scrapped = resolutionApplies('advocate', 2, state.rulesVersion) ? scrapDemand(turned) : turned
  // Oath of Peace says the same of itself, and an older game left it with its holder.
  const sworn = resolutionApplies('peacekeeper', 2, state.rulesVersion) ? scrapStrayOath(scrapped) : scrapped
  return { state: dealActCourt(wakeAtSetup(sworn, act)), continue: C.then(ActBlight('gates')) }
}

const piecesIn = (state: GameState, s: SystemId): ReturnType<typeof parseFigureId>[] =>
  contentsOf(state.figures, Location.system(s)).map(parseFigureId)

const hasBlight = (state: GameState, s: SystemId): boolean => piecesIn(state, s).some((p) => p.piece === 'Blight')

/** One damaged Blight from the supply in each system named, while the supply has it. */
function spread(state: GameState, systems: readonly SystemId[]): { state: GameState; placed: SystemId[]; short: SystemId[] } {
  let figures = state.figures
  const damaged = [...state.damaged]
  const placed: SystemId[] = []
  const short: SystemId[] = []
  for (const s of systems) {
    const blight = contentsOf(figures, Location.reserve('blights')).find((id) => parseFigureId(id).piece === 'Blight')
    if (blight === undefined) {
      short.push(s)
      continue
    }
    figures = move(figures, blight, Location.system(s))
    damaged.push(blight)
    placed.push(s)
  }
  return { state: { ...state, figures, damaged }, placed, short }
}

/** Setup C, then D, each shown at a stop the player with the initiative sends on. */
export function performActBlight(state: GameState, action: Action): RuleResult {
  const act = actOf(state)
  const head = `Act ${ACT_NAME[act]} setup`
  const holder = state.initiativeOrder[0]!
  const short = (where: readonly SystemId[]): string[] =>
    where.length === 0 ? [] : [`${head}: no Blight was left in the supply to place in ${list(where)}`]

  if (action['part'] === 'gates') {
    // A Flagship is a ship, and a gate it stands in takes no Blight (docs/25).
    const empty = state.board.systems.filter(
      (s) =>
        systemInfo(s).isGate &&
        !contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).piece === 'Blight' || isShiplike(id)),
    )
    const done = spread(state, empty)
    const lines = [
      done.placed.length === 0
        ? `${head}: every gate has Blight or ships, and no Blight is placed`
        : `${head}: damaged Blight placed at each gate with no Blight and no ships: ${list(done.placed)}`,
      ...short(done.short),
    ]
    const step: EventStep = { kind: 'act-blight', part: 'gates', act, symbol: undefined, lines, systems: done.placed }
    return pause(said(done.state, ...lines), step, ActBlight('planets'), 'Blight spreads to the empty gates', holder)
  }

  const [symbol, rng] = pick(state.rng, PLANET_SYMBOLS)
  const targets: SystemId[] = []
  const covered: SystemId[] = []
  for (const cluster of state.board.clusters) {
    const planets = state.board.systems.filter((s) => !systemInfo(s).isGate && systemInfo(s).cluster === cluster)
    const rolled = planets.find((s) => systemInfo(s).symbol === symbol)
    if (rolled === undefined) continue
    if (!hasBlight(state, rolled)) {
      targets.push(rolled)
      continue
    }
    covered.push(rolled)
    targets.push(...planets.filter((s) => s !== rolled && !hasBlight(state, s)))
  }
  const done = spread({ ...state, rng }, targets)
  const lines = [
    `${head}: the event die shows ${symbol}`,
    ...(covered.length === 0 ? [] : [`${head}: ${list(covered)} had Blight already, so the other planets of ${covered.length === 1 ? 'its cluster' : 'their clusters'} without Blight take it`]),
    done.placed.length === 0 ? `${head}: no Blight is placed` : `${head}: damaged Blight placed at ${list(done.placed)}`,
    ...short(done.short),
  ]
  const step: EventStep = { kind: 'act-blight', part: 'planets', act, symbol, lines, systems: done.placed }
  return pause(said(done.state, ...lines), step, ActAmbitions(), `Blight spreads from the ${symbol} planets`, holder)
}

/** Setup E: at two players, the resources of two rolled clusters go on the ambition boxes. */
export function performActAmbitions(state: GameState): RuleResult {
  const first = FateSetUp(state.initiativeOrder[0]!)
  if (state.factions.length !== 2) return { state, continue: C.then(first) }
  const [a, afterA] = roll(state.rng, 6)
  let [b, rng] = roll(afterA, 6)
  while (b === a) [b, rng] = roll(rng, 6)
  const clusters = [a, b].sort((x, y) => x - y)
  const boxed = clusterResources(clusters)
  return {
    state: said(
      { ...state, rng, resources: setOutOnAmbitionBoxes(state.resources, boxed) },
      `Act ${ACT_NAME[actOf(state)]} setup: the number die picks clusters ${clusters[0]} and ${clusters[1]}`,
      ...(boxed.length === 0 ? [] : [`On the ambition boxes, out of play: ${boxed.join(', ')}`]),
    ),
    continue: C.then(first),
  }
}

/**
 * Setup F and G for one player's fate, then the next player's in turn order. A "C" fate's card
 * opens with the Resettle, for a player with a Flagship (`flagship-resettle.ts`).
 */
export function performFateSetUp(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const at = state.initiativeOrder.indexOf(faction)
  if (at === -1) throw new Error(`${faction} is not in the turn order`)
  if (action['resettled'] !== true && mayResettleFlagship(state, faction)) {
    return resettleFlagshipAsk(state, faction, { ...FateSetUp(faction), resettled: true })
  }
  const after = state.initiativeOrder[at + 1]
  const then = after === undefined ? ActArrange(state.initiativeOrder[0]!) : FateSetUp(after)
  const record = fateActOf(state, faction)
  if (record !== undefined) return record.setUp(state, faction, then)
  const act = actOf(state)
  const name = FATE[campaignState(state).fates[faction]!].name
  return {
    state: said(state, `Act ${ACT_NAME[act]} setup: the ${name} is not built for Act ${ACT_NAME[act]}, so ${faction} plays it inert: no setup and no objective`),
    continue: C.then(then),
  }
}

/**
 * Setup F: a player may rearrange their resources, then the next in turn order may. A player
 * with nothing in their slots is not asked. After the last, the act's first chapter starts.
 */
export function performActArrange(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const at = state.initiativeOrder.indexOf(faction)
  if (at === -1) throw new Error(`${faction} is not in the turn order`)
  const after = state.initiativeOrder[at + 1]
  const then = after === undefined ? StartChapter() : ActArrange(after)
  if (slotTokens(state.resources, slotsOf(state, faction)).length === 0) return { state, continue: C.then(then) }
  return { state, continue: arrangeThen(state, faction, then) }
}
