/**
 * The Gate Wraith (Fate 22, Act III): a fate drawn for Act III, who breaks the gates of the Reach
 * to open the map's center (docs/30 section 6.6). The center's law, Catapult Overdrive and where
 * The Dead Live's ships go are in `passages.ts`, and Passage Storms in `passage-storms.ts`.
 *
 *   - **Setup** (objective card, setup side), after the Flagship's Resettle, which every "C" fate's
 *     card opens with (`flagship-resettle.ts`): gain Catapult Overdrive, and Breaking Gates &
 *     Placing Passages with its 6 Passages. Put a Passage on any gate, whose ships and tokens go to
 *     the map's center. Roll the event die and leave it there. Put The Dead Live by the chapter
 *     track. Add Passages & The Twisted Passage to the rules booklet. Put Passage Storms on top of
 *     the Court deck.
 *   - **Objective**, 24, 21 or 18 for two, three or four players. 1 for each Passage on the map,
 *     each time they win an ambition, and again as a chapter ends, before its scoring, if they
 *     control the Twisted Passage. At 0 with at least 1 Power, they win the campaign
 *     (`campaign-end.ts`).
 *   - **Breaking Gates & Placing Passages** (ability), in the errata's words: when they Catapult
 *     from a planet into the gate of its own cluster, a Passage goes on that gate. Every ship and
 *     token there goes to the Twisted Passage, where the ships that moved stop. The starport they
 *     used, or the Slipstream Drive with its Armor, goes back to its owner's supply, and so does
 *     every building on the gate. None is a Trophy, and none of it is harm.
 *   - **The Dead Live**: after all scoring, every player's ship on the card or in anyone's Trophies
 *     is placed fresh in the Twisted Passage.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.6 settles:
 *
 *   - **Breaking is not a choice.** Every Catapult of theirs into their cluster's gate breaks it.
 *     But a starport lets a move be a Catapult and does not make it one (base rulebook p13), so
 *     they may still move in and stop there, and break nothing. What it will cost is said before
 *     the move is made.
 *   - **One launch is lost.** With more than one starport to launch from, or a starport beside a
 *     Slipstream Drive, they choose which they used (the official FAQ). A Seeker Golem's Catapult
 *     used none, and costs none.
 *   - **A gate that ends a run may be broken.** A Rival's control of it or Blight on it ends the
 *     run there, which is where a break ends it. The Blight goes with the rest, fresh or damaged as
 *     it was.
 *   - **A move that brings Blight is no Catapult** (`blight-move.ts`), so it breaks nothing. How
 *     much Blight goes is asked first.
 *   - **The die is rerolled after each move out** of the Twisted Passage, whoever makes it, and by
 *     whatever number of pieces.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  CATAPULT_OVERDRIVE,
  Continue as C,
  CourtPile,
  Location,
  PASSAGE_STORMS,
  StandardActionsModule,
  TWISTED_PASSAGE,
  UNHANDLED,
  breakGate,
  cancelOr,
  catapultPorts,
  contentsOf,
  has,
  isFaction,
  move,
  offerSprint,
  parseFigureId,
  pick,
  register,
  settleSlots,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { blightAsk } from './blight-move.js'
import { golemPile } from './caretaker.js'
import { controls } from './control.js'
import { onTop } from './effects.js'
import type { Advance, FateAct } from './fate-acts.js'
import { boardPieces, flagshipSystem } from './flagship.js'
import { FLAGSHIP_MOVE, standsIn, unlabelled } from './flagship-move.js'
import { imperialPorts } from './movement.js'
import {
  DEAD_LIVE,
  NO_LAUNCH,
  PASSAGES_LAW,
  THE_DEAD_LIVE,
  isDeadLiveShip,
  passagesOnMap,
  withPassages,
} from './passages.js'
import { PLANET_SYMBOLS, campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players. */
export const GATE_WRAITH_OBJECTIVE: Readonly<Record<number, number>> = { 2: 24, 3: 21, 4: 18 }

/** Breaking Gates & Placing Passages, the ability of whoever is the Gate Wraith. */
export const BREAKING_GATES = 'f22-03'

/** The Passage tokens the ability comes with: one for each gate of the map. */
export const PASSAGE_TOKENS = 6

const CENTER = Location.system(TWISTED_PASSAGE)

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const isBuilding = (id: FigureId): boolean => ['City', 'Starport'].includes(parseFigureId(id).piece)

/** The player who is the Gate Wraith, with the act's setup done, if anyone is. */
export function gateWraith(state: GameState): FactionId | undefined {
  const { fates, objectives } = campaignState(state)
  return state.factions.find((f) => fates[f] === 'gate-wraith' && objectives[f] !== undefined)
}

// --- A gate broken -------------------------------------------------------------------------------

/**
 * A Passage goes on `gate`: it is out of play, with what stood there in the Twisted Passage, and
 * its buildings and `launchers`, those that launched the Catapult, in their owners' supplies.
 * `uncovered` is the players a city came back to, who have their slots to see to.
 */
function breakAt(
  state: GameState,
  gate: SystemId,
  launchers: readonly FigureId[],
): { state: GameState; uncovered: readonly FactionId[] } {
  let figures = has(state.figures, CENTER) ? state.figures : register(state.figures, CENTER)
  const here = contentsOf(figures, Location.system(gate))
  const carried = here.filter((id) => !isBuilding(id))
  const home = [...launchers, ...here.filter(isBuilding)]
  for (const id of carried) figures = move(figures, id, CENTER)
  for (const id of home) figures = move(figures, id, Location.reserve(parseFigureId(id).color))

  // A Sleeping Golem at the gate is a token there, kept with the resources (`caretaker.ts`).
  let { resources } = state
  const golems = has(resources, golemPile(gate)) ? contentsOf(resources, golemPile(gate)) : []
  if (golems.length > 0) {
    const pile = golemPile(TWISTED_PASSAGE)
    if (!has(resources, pile)) resources = register(resources, pile)
    for (const id of golems) resources = move(resources, id, pile)
  }

  const moved = carried.length + golems.length
  const owners = home.map((id) => parseFigureId(id)).map(({ color, piece }) => `${color}'s ${piece.toLowerCase()}`)
  return {
    state: said(
      {
        ...state,
        figures,
        resources,
        board: breakGate(state.board, gate),
        damaged: state.damaged.filter((id) => !home.includes(id)),
        unslotted: state.unslotted.filter((id) => !home.includes(id)),
      },
      `${gate} has a Passage and is out of play` +
        (moved === 0 ? '' : `: ${count(moved, 'piece')} went from it to the Twisted Passage`),
      ...(owners.length === 0 ? [] : [`Back to their supplies, as nobody's Trophies: ${owners.join(', ')}`]),
    ),
    uncovered: state.factions.filter((f) =>
      home.map((id) => parseFigureId(id)).some(({ color, piece }) => color === f && piece === 'City'),
    ),
  }
}

/** `then`, once each player a city came back to has seen to their slots. */
const settled = (owners: readonly FactionId[], then: Action): Action =>
  owners.reduceRight((after, f) => settleSlots(f, after) as Action, then)

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card, past the Flagship: which gate has the first Passage. */
function setUpGateWraith(state: GameState, faction: FactionId, then: Action): RuleResult {
  if (GATE_WRAITH_OBJECTIVE[state.factions.length] === undefined) {
    throw new Error(`the Gate Wraith has no objective for ${state.factions.length} players`)
  }
  const gates = state.board.systems.filter((s) => systemInfo(s).isGate)
  return {
    state: {
      ...said(
        state,
        `${faction} is the Gate Wraith: Collapse the Gates of the Reach and Control the Twisted Passage`,
        `${faction} gained Catapult Overdrive, and Breaking Gates & Placing Passages with its ${PASSAGE_TOKENS} Passages`,
      ),
      lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), CATAPULT_OVERDRIVE] },
    },
    continue: C.ask(
      faction,
      gates.map((system) => ({
        type: 'campaign/passage-place',
        faction,
        system,
        then,
        label: `Place a Passage on ${system}`,
      })),
      "Place a Passage on any gate: what stands there goes to the map's center, and its buildings to their owners",
    ),
  }
}

/** The gate is chosen: it breaks, and the rest of the card is done. */
function performPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const gate = action['system'] as SystemId
  const start = GATE_WRAITH_OBJECTIVE[state.factions.length]!
  const { state: broken, uncovered } = breakAt(state, gate, [])
  const [exit, rng] = pick(broken.rng, PLANET_SYMBOLS)
  const { laws, objectives } = campaignState(broken)
  const next = said(
    {
      ...broken,
      rng,
      figures: register(broken.figures, DEAD_LIVE),
      courtCards: onTop(broken.courtCards, PASSAGE_STORMS, CourtPile.deck()),
    },
    `The event die shows ${exit}: the Twisted Passage leads to ${exit} planets`,
    'Passages & The Twisted Passage joined the laws, with The Dead Live beside them',
    'Passage Storms went on top of the Court deck',
    `${faction}'s objective marker starts at ${start}`,
  )
  return {
    state: withCampaignState(next, {
      laws: [...(laws ?? []), PASSAGES_LAW, THE_DEAD_LIVE],
      objectives: { ...objectives, [faction]: start },
      passages: { exit, stopping: false, storming: undefined, stormsAttached: false, stormsResume: undefined },
    }),
    continue: C.then(settled(uncovered, action['then'] as Action)),
  }
}

// --- Breaking Gates: the launch ------------------------------------------------------------------

/**
 * What a move into the gate of its own cluster launches by, as `launch` on the move: a starport, or
 * the piece on the Slipstream Drive's slot. `BY_GOLEM` is a Seeker Golem's, which loses nothing,
 * and `NO_LAUNCH` a plain move that stops at the gate.
 */
const BY_GOLEM = 'golem'

/** The actions that may be the launch of a Catapult. */
const LAUNCHES: ReadonlySet<string> = new Set([
  'action/move-ships',
  'action/move-more-go',
  FLAGSHIP_MOVE,
  'campaign/imperial-move',
  'campaign/judge-move',
  'campaign/slipstream-go',
])

/**
 * Where a move leaves from. A catapult leg names its pieces, and the Slipstream Drive its owner.
 */
function leavesFrom(state: GameState, moving: Action): SystemId | undefined {
  if (moving.type === 'action/move-more-go') return standsIn(state, (moving['group'] as readonly FigureId[])[0])
  if (moving.type === 'campaign/slipstream-go') return flagshipSystem(state, driver(moving))
  return moving['from'] as SystemId
}

/** Whose Slipstream Drive an action uses: the mover's, or the Judge's (`flagship-move.ts`). */
const driver = (moving: Action): FactionId => (moving['owner'] ?? moving['faction']) as FactionId

const drivePieces = (state: GameState, owner: FactionId): readonly FigureId[] =>
  boardPieces(state, owner)
    .filter((p) => p.slot === 'slipstream')
    .map((p) => p.id)

/** The starports a move could launch from, those alike as one choice. */
function portsFor(state: GameState, moving: Action, from: SystemId): readonly FigureId[] {
  const faction = moving['faction'] as FactionId
  const ports = (moving.type === 'campaign/imperial-move' ? imperialPorts : catapultPorts)(state, faction, from)
  const kind = (id: FigureId): string => `${parseFigureId(id).color}/${state.damaged.includes(id)}`
  return ports.filter((id, i) => ports.findIndex((other) => kind(other) === kind(id)) === i)
}

/** "your starport", "red's damaged starport", "the Free starport". */
function portName(state: GameState, id: FigureId, faction: FactionId): string {
  const { color } = parseFigureId(id)
  const whose = color === faction ? 'your' : isFaction(color) ? `${color}'s` : 'the Free'
  return `${whose} ${state.damaged.includes(id) ? 'damaged ' : ''}starport`
}

/**
 * The question to put before the Gate Wraith moves from a planet into the gate of its own cluster
 * with something there to Catapult by: which launches it and is lost, or a plain move. Undefined
 * for any other move, and once it is answered.
 */
export function launchAsk(state: GameState, moving: Action): Continue | undefined {
  if (!LAUNCHES.has(moving.type) || moving['launch'] !== undefined) return undefined
  if (campaignState(state).passages === undefined) return undefined
  const faction = moving['faction'] as FactionId
  if (gateWraith(state) !== faction) return undefined
  // Whether Blight comes is settled first: ships that bring any do not Catapult.
  const blight = (moving['blight'] as readonly FigureId[] | undefined) ?? []
  if (blight.length > 0 || blightAsk(state, moving) !== undefined) return undefined
  const to = moving['to'] as SystemId
  const from = leavesFrom(state, moving)
  if (from === undefined || systemInfo(from).isGate || !systemInfo(to).isGate) return undefined
  if (systemInfo(from).cluster !== systemInfo(to).cluster) return undefined

  const then = moving['then'] as Action
  const answer = (launch: string, label: string): Action => ({
    type: 'campaign/launch',
    faction,
    from,
    to,
    launch,
    move: unlabelled(moving),
    label,
  })
  const prompt =
    `Breaking Gates: a Catapult into ${to} puts a Passage on it. Its buildings and what launched you go back to ` +
    'their owners, and everything else there goes to the Twisted Passage, where your ships stop'
  const back: Action = { type: 'action/skip', faction, then, label: 'Cancel' }

  // A leg from a planet that names no launch is a Seeker Golem's: the Drive's names its own.
  if (moving.type === 'action/move-more-go') {
    const go = answer(BY_GOLEM, `Catapult into ${to} and break it`)
    return C.ask(faction, [go, { ...back, label: 'Stop here' }], prompt)
  }
  const ports = portsFor(state, moving, from).map((id) =>
    answer(id, `Catapult from ${portName(state, id, faction)}, lose it, and break ${to}`),
  )
  if (moving.type === 'campaign/slipstream-go') {
    const upgrade = drivePieces(state, driver(moving))[0]!
    const drive = answer(upgrade, `Catapult by the Slipstream Drive, lose it, and break ${to}`)
    return C.ask(faction, [drive, ...ports, cancelOr(faction, then, back)], prompt)
  }
  if (ports.length === 0) return undefined
  const plain = answer(NO_LAUNCH, `Move to ${to} and stop there, breaking nothing`)
  return C.ask(faction, [...ports, plain, cancelOr(faction, then, back)], prompt)
}

/** The answer, given: the move goes ahead, naming its launch. */
const performLaunch = (state: GameState, action: Action): RuleResult => ({
  state,
  continue: C.then({ ...(action['move'] as Action), launch: action['launch'] }),
})

/** The buildings a launch loses: the starport, or the Slipstream Drive and the Armor over it. */
function launchersOf(state: GameState, launch: string): readonly FigureId[] {
  if (launch === BY_GOLEM) return []
  if (standsIn(state, launch) !== undefined) return [launch]
  const owner = state.factions.find((f) => drivePieces(state, f).includes(launch))
  if (owner === undefined) throw new Error(`${launch} launched a Catapult and is nowhere to return from`)
  return drivePieces(state, owner)
}

// --- Every move, once there is a Passage ---------------------------------------------------------

/** The actions that move pieces from one system to another, as a move does. */
const MOVES: ReadonlySet<string> = new Set([
  'action/move-ships',
  'action/move-more-go',
  'action/lore-sprint',
  FLAGSHIP_MOVE,
  'campaign/escort',
  'campaign/imperial-move',
  'campaign/judge-move',
  'campaign/blight-move',
  'campaign/witness-move',
  'campaign/pilgrim-move',
])

/** Sprinter Drives, offered again from where its ships stand and with the exits as they are now. */
interface Sprint {
  readonly faction: FactionId
  readonly from: SystemId
  readonly ships: readonly FigureId[]
  readonly started: boolean
  readonly then: Action
}

const SPRINT = 'campaign/passage-sprint'

/** The offer of Sprinter Drives a question is, or undefined for any other. */
function sprintIn(c: Continue): Sprint | undefined {
  if (c.kind !== 'ask') return undefined
  const go = c.actions.find((a) => a.type === 'action/lore-sprint')
  if (go === undefined) return undefined
  return {
    faction: go['faction'] as FactionId,
    from: go['from'] as SystemId,
    ships: [...(go['ships'] as readonly FigureId[]), ...(go['rest'] as readonly FigureId[])],
    started: c.actions.some((a) => a.type === 'action/lore-sprint-stop' && a['spent'] === true),
    then: go['then'] as Action,
  }
}

const offerAgain = (state: GameState, s: Sprint): Continue =>
  offerSprint(state, s.faction, s.from, s.ships, s.then, s.started)

/**
 * The move is made and its pieces are at the gate: it breaks, and they go to the Twisted Passage.
 */
function performBreak(made: RuleResult, gate: SystemId, launch: string): RuleResult {
  const { state, uncovered } = breakAt(made.state, gate, launchersOf(made.state, launch))
  // Every run was stopped at the gate, so what comes next is the end of the move, or Sprinter
  // Drives.
  const sprint = sprintIn(made.continue)
  if (sprint === undefined && made.continue.kind !== 'then') {
    throw new Error(`a Catapult that broke ${gate} went on to ${made.continue.kind}`)
  }
  const next: Action =
    sprint === undefined
      ? (made.continue as { readonly action: Action }).action
      : { type: SPRINT, ...sprint, from: TWISTED_PASSAGE }
  return { state, continue: C.then(settled(uncovered, next)) }
}

/**
 * A move that left the Twisted Passage rerolls the event die, and where Sprinter Drives is offered
 * next it goes by the new one. Passage Storms' moves do not (`passage-storms.ts`).
 */
function rerolled(before: GameState, made: RuleResult): RuleResult {
  if (campaignState(made.state).passages?.storming !== undefined) return made
  const left = contentsOf(before.figures, CENTER).some((id) => {
    const s = standsIn(made.state, id)
    return s !== undefined && s !== TWISTED_PASSAGE
  })
  if (!left) return made
  const [exit, rng] = pick(made.state.rng, PLANET_SYMBOLS)
  const state = said(
    withPassages({ ...made.state, rng }, { exit }),
    `The event die was rerolled as a move left the Twisted Passage: it leads to ${exit} planets now`,
  )
  const sprint = sprintIn(made.continue)
  return { state, continue: sprint === undefined ? made.continue : offerAgain(state, sprint) }
}

/**
 * Every action of a campaign, performed by `act`, with what the Passages add around a move. In a
 * game with none, it is `act`'s.
 */
export function throughPassages(
  state: GameState,
  action: Action,
  act: (state: GameState, action: Action) => RuleResult,
): RuleResult {
  if (campaignState(state).passages === undefined) return act(state, action)
  const ask = launchAsk(state, action)
  if (ask !== undefined) return { state, continue: ask }
  if (!MOVES.has(action.type)) return act(state, action)

  // An escort's answer carries the move it was asked of (`movement.ts`).
  const moving = action.type === 'campaign/escort' ? (action['move'] as Action) : action
  const launch = moving['launch'] as string | undefined
  const began = launch === undefined ? state : withPassages(state, { stopping: true })
  const result = act(began, action)
  const made = result.continue === UNHANDLED ? StandardActionsModule.perform(began, action) : result
  if (launch === undefined) return rerolled(state, made)

  // From a planet into a gate, so nothing left the Twisted Passage.
  const stopped = { ...made, state: withPassages(made.state, { stopping: false }) }
  const to = moving['to'] as SystemId
  const before = contentsOf(state.figures, Location.system(to))
  const arrived = contentsOf(stopped.state.figures, Location.system(to)).some((id) => !before.includes(id))
  return arrived && launch !== NO_LAUNCH ? performBreak(stopped, to, launch) : stopped
}

// --- The Dead Live -------------------------------------------------------------------------------

/**
 * Once all is scored, every ship on The Dead Live, and in anyone's Trophies, goes fresh to the
 * Twisted Passage.
 */
export function deadReturn(state: GameState): GameState {
  if (campaignState(state).passages === undefined) return state
  const piles = [DEAD_LIVE, ...state.factions.map(Location.trophies)]
  const ships = piles.flatMap((pile) => contentsOf(state.figures, pile).filter((id) => isDeadLiveShip(state, id)))
  if (ships.length === 0) return state
  let { figures } = state
  for (const id of ships) figures = move(figures, id, CENTER)
  const owned = state.factions
    .map((f) => ({ f, n: ships.filter((id) => parseFigureId(id).color === f).length }))
    .filter(({ n }) => n > 0)
    .map(({ f, n }) => `${count(n, 'ship')} of ${f}'s`)
  const imperial = ships.filter((id) => parseFigureId(id).color === 'empire').length
  if (imperial > 0) owned.push(count(imperial, 'Imperial ship'))
  return said(
    { ...state, figures, damaged: state.damaged.filter((id) => !ships.includes(id)) },
    `The Dead Live: back fresh in the Twisted Passage, ${owned.join(', ')}`,
  )
}

// --- The objective -------------------------------------------------------------------------------

/** The second way to advance, as the table stands before any ship comes back from the dead. */
export function passageControlled(state: GameState, faction: FactionId): Advance | undefined {
  const n = passagesOnMap(state)
  if (n === 0 || !controls(state, faction, TWISTED_PASSAGE)) return undefined
  return { by: n, why: `controlling the Twisted Passage, with ${count(n, 'Passage')} on the map` }
}

/** The Gate Wraith in Act III: its setup and its final objective. */
export const GATE_WRAITH_ACT_THREE: FateAct = {
  setUp: setUpGateWraith,
  onWin: (state, _faction, win) => {
    const n = passagesOnMap(state)
    return { by: n, why: `winning ${win.ambition}, with ${count(n, 'Passage')} on the map` }
  },
  beforeScoring: passageControlled,
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  if (action.type === 'campaign/passage-place') return performPlace(state, action)
  if (action.type === 'campaign/launch') return performLaunch(state, action)
  if (action.type === SPRINT) return { state, continue: offerAgain(state, action as unknown as Sprint) }
  return undefined
}
