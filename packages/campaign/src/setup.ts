/**
 * Campaign setup, Act I.
 *
 * First read from haunt-roll-fail's `game-blight.scala` (the handlers from `StartSetupAction` to
 * `FillFreeCitiesSetupAction`), then checked against the campaign rulebook's Act I setup
 * (p4-6), which agrees on every step here. The steps, in order:
 *
 *   1. The initiative marker goes to a random player, when the game asks for it (1B); otherwise
 *      the first seat holds it. Then the base setup, for the players alone: their reserves, the
 *      cards, the resources, the court.
 *   2. The non-player reserves.
 *   3. The Empire takes two adjacent clusters, one ship in every system there. Every other system
 *      takes one damaged Blight.
 *   4. One planet symbol is rolled; each planet of that symbol outside the Empire's clusters keeps
 *      a Free city.
 *   5. The First Regent takes the tile, the Policy is turned up and the campaign Court is dealt,
 *      the Imperial Council ahead of its row.
 *   6. In turn order from the initiative holder, then in reverse, each player places a City or a
 *      Starport and three Ships in a system the Empire holds, and takes that planet's resource.
 *   7. Every building slot still open in the Empire's systems takes a Free city.
 *
 * The fates set up (and are drawn, when the game asks for that) after step 2. When the game asks
 * for the table first (`tableFirst`), the order is the rulebook's: the Policy and the Court, then
 * steps 3 and 4, then the fates, then the First Regent tile, then steps 6 and 7.
 *
 * What the reference does between these and slice 0 does not: the three starting laws, the
 * first edict, the Council, lore dealt into the court, and the fates.
 */

import {
  Continue as C,
  Location,
  SetupModule,
  StartChapter,
  allSystems,
  contentsOf,
  figureId,
  freeSlots,
  gain,
  move,
  parseFigureId,
  pick,
  place,
  planetResource,
  present,
  register,
  setOutOnAmbitionBoxes,
  slotsOf,
  system,
} from '@arcs/engine'
import type {
  Action,
  ColorId,
  FactionId,
  FigureId,
  GameState,
  Piece,
  Resource,
  RuleResult,
  SystemId,
  Tracker,
} from '@arcs/engine'

import { placeGolems } from './caretaker.js'
import { dealCampaignCourt } from './court.js'
import { dealFates, setUpFates } from './fates.js'
import { DevFlagships, devFlagships } from './flagship.js'
import { POLICY_NAME, registerEdictPiles } from './edicts.js'
import { CAMPAIGN_HOOKS } from './laws.js'
import { PLANET_SYMBOLS, POLICIES, campaignState, withCampaignState } from './state.js'

/** The campaign is always played on all six clusters. */
export const CAMPAIGN_BOARD = 'BoardFull'

/*
 * The non-player reserves, from the campaign rulebook's table setup (p4): 24 Blight tokens,
 * 28 Free cities and 14 Free starports. The fifteen Imperial ships are the reference's count
 * (game.scala:799); setup places eight.
 *
 * Free cities are the exception: 60, not the box's 28. "In the rare event that you must place a
 * Free building but the supply is empty, use a proxy piece" (p15), so the Free supply is never
 * meant to run out. The board has 26 building slots, and a Free city destroyed stays a trophy
 * until the Intermission, so an act would need over 30 Song of Freedom cities on top of a board
 * full of Free cities to empty it. Setup places 4 to 9. Nothing places a Free starport after
 * setup, so those stay at the box's count.
 */
export const IMPERIAL_SHIPS = 15
export const BLIGHT_PIECES = 24
export const FREE_CITIES = 60
export const FREE_STARPORTS = 14

/** The pairs of clusters the Empire can start in: any two that are neighbors around the map. */
export const EMPIRE_CLUSTER_PAIRS: readonly (readonly [number, number])[] = [
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 5],
  [5, 6],
  [6, 1],
]

/** The planet symbols a Free city roll can land on. Gates hold no cities. */
export const FREE_CITY_SYMBOLS = PLANET_SYMBOLS

const SHIPS_WITH_A_BUILDING = 3

type StartingBuilding = 'City' | 'Starport'

export const RollEmpire = (): Action => ({ type: 'campaign/empire' })
export const RollFreeCities = (): Action => ({ type: 'campaign/free-cities' })
export const Convene = (): Action => ({ type: 'campaign/convene' })
export const Govern = (): Action => ({ type: 'campaign/govern' })
export const SeatPlayers = (): Action => ({ type: 'campaign/players' })
export const TakeRegency = (): Action => ({ type: 'campaign/take-regency' })
export const NextPlacement = (): Action => ({ type: 'campaign/place-next' })
export const FillFreeCities = (): Action => ({ type: 'campaign/fill-free' })
/** Setup is done, where something came between step 7 and the first chapter. */
const SetupComplete = (): Action => ({ type: 'campaign/setup-complete' })

/** A player's setup choice: one building and three ships in a system the Empire holds. */
export const PlaceBuilding = (
  faction: FactionId,
  s: SystemId,
  piece: StartingBuilding,
): Action => ({
  type: 'campaign/place',
  faction,
  system: s,
  piece,
  label: `${piece} and ${SHIPS_WITH_A_BUILDING} Ships in ${s}`,
})

function pieces(color: ColorId, piece: Piece, n: number): FigureId[] {
  return Array.from({ length: n }, (_, i) => figureId(color, piece, i + 1))
}

/** The next piece of this kind in a color's reserve, or a loud failure when it has run out. */
function fromReserve(figures: Tracker, color: ColorId, piece: Piece): FigureId {
  const found = contentsOf(figures, Location.reserve(color)).find(
    (id) => parseFigureId(id).piece === piece,
  )
  if (found === undefined) throw new Error(`${color} has no ${piece} left in reserve`)
  return found
}

function deploy(figures: Tracker, color: ColorId, piece: Piece, s: SystemId): Tracker {
  return move(figures, fromReserve(figures, color, piece), Location.system(s))
}

/**
 * Step 1B: "Give the initiative marker to a random player." Turn order goes on clockwise from them,
 * which is the seating order turned to start at their seat.
 *
 * Only when the game asks for it (`randomInitiative`): a game saved before it replays as it was,
 * the first seat holding the initiative, and draws nothing here.
 */
function initiative(state: GameState): GameState {
  if (!campaignState(state).randomInitiative) return state
  const [holder, rng] = pick(state.rng, state.factions)
  const at = state.factions.indexOf(holder)
  return {
    ...state,
    rng,
    initiativeOrder: [...state.factions.slice(at), ...state.factions.slice(0, at)],
    log: [...state.log, `${holder} takes the initiative`],
  }
}

/**
 * Steps 1 and 2.
 *
 * The base setup is run, not copied, and it is shown a game with the players as its only colors.
 * So it registers and fills exactly what it does in a base game, a location added to the base
 * setup later reaches the campaign without an edit here, and the non-player reserves hold the
 * campaign's pieces instead of a player's fifteen ships and five cities.
 */
export function performStart(state: GameState, action: Action): RuleResult {
  if (state.board.name !== CAMPAIGN_BOARD) {
    throw new Error(`the campaign is played on ${CAMPAIGN_BOARD}, not ${state.board.name}`)
  }
  for (const color of ['empire', 'blights', 'free'] as const) {
    if (!state.colors.includes(color)) throw new Error(`a campaign game needs the ${color} color`)
  }
  if (state.leadersAndLore !== undefined) {
    throw new Error('the campaign does not use the Leaders and Lore draft')
  }

  const base = SetupModule.perform({ ...initiative(state), colors: state.factions }, action)
  if (base.continue.kind === 'unhandled') throw new Error('the base setup did not start')

  let figures = base.state.figures
  const reserves: readonly (readonly [ColorId, readonly FigureId[]])[] = [
    ['empire', pieces('empire', 'Ship', IMPERIAL_SHIPS)],
    ['blights', pieces('blights', 'Blight', BLIGHT_PIECES)],
    [
      'free',
      [...pieces('free', 'City', FREE_CITIES), ...pieces('free', 'Starport', FREE_STARPORTS)],
    ],
  ]
  for (const [color, held] of reserves) {
    figures = register(figures, Location.reserve(color))
    figures = place(figures, held, Location.reserve(color))
  }

  // The laws are in force from the first roll, and everyone begins inside the Empire.
  const started = withCampaignState(
    registerEdictPiles({ ...base.state, colors: state.colors, act: 1, figures, hooks: CAMPAIGN_HOOKS }),
    {
      regents: [...state.factions],
      firstRegent: undefined,
      imperialClusters: [],
      escorting: false,
      lastEvent: undefined,
      policy: 'peace',
      council: 'decided',
      councilSecuredBy: undefined,
    },
  )
  // The rulebook sets the table (step 1) before the players set up (step 2), so the fates are
  // chosen with the map, the Court and the Policy in view (`performGovern`, `performSeatPlayers`).
  if (campaignState(started).tableFirst) return { state: started, continue: C.then(Govern()) }
  // Step 2B, when the fates are drawn: each player keeps one of two, and sets up from it once all
  // are revealed. Otherwise step 2C and 2D at once: each player with a fate sets up from it.
  if (campaignState(started).drawFates) return dealFates(started, RollEmpire())
  return { state: setUpFates(started), continue: C.then(RollEmpire()) }
}

/**
 * The resources of the planets in two clusters, which a two-player game sets out on the ambition
 * boxes: the Empire's clusters at setup (step Q), and two rolled clusters at the start of Acts II
 * and III (setup E, `next-act.ts`).
 */
export function clusterResources(clusters: readonly number[]): Resource[] {
  return allSystems()
    .filter((s) => !s.isGate && !s.fateOnly && clusters.includes(s.cluster) && s.resource !== null)
    .map((s) => s.resource as Resource)
}

/** Step 3. */
export function performEmpire(state: GameState): RuleResult {
  const [clusters, rng] = pick(state.rng, EMPIRE_CLUSTER_PAIRS)
  let figures = state.figures
  const damaged = [...state.damaged]

  for (const s of state.board.systems) {
    if (clusters.includes(system(s).cluster)) {
      figures = deploy(figures, 'empire', 'Ship', s)
    } else {
      const blight = fromReserve(figures, 'blights', 'Blight')
      figures = move(figures, blight, Location.system(s))
      damaged.push(blight)
    }
  }

  // Step Q, two players only: the six resource tokens matching the planets in the Empire's clusters
  // go on the ambition boxes, out of the supply. The base setup's rule reads the clusters a board
  // leaves out, and the campaign leaves none out, so it set out nothing.
  const boxed = state.factions.length === 2 ? clusterResources(clusters) : []
  const next: GameState = {
    ...state,
    figures,
    damaged,
    rng,
    resources: setOutOnAmbitionBoxes(state.resources, boxed),
    log: [
      ...state.log,
      `The Empire controls clusters ${clusters[0]} and ${clusters[1]}`,
      'Blight spreads through the rest of the map',
      ...(boxed.length === 0 ? [] : [`On the ambition boxes, out of play: ${boxed.join(', ')}`]),
    ],
  }
  const ruled = withCampaignState(next, { imperialClusters: [...clusters] })
  return {
    // The Caretaker's Golems sleep at the gates of the clusters the Empire is not in (`caretaker.ts`).
    // With the table set first, the fates come after this and the Caretaker's own setup places them.
    state: campaignState(state).tableFirst ? ruled : placeGolems(ruled, clusters),
    continue: C.then(RollFreeCities()),
  }
}

/** Step 4. */
export function performFreeCities(state: GameState): RuleResult {
  const [symbol, rng] = pick(state.rng, FREE_CITY_SYMBOLS)
  let figures = state.figures
  const kept: SystemId[] = []

  for (const s of state.board.systems) {
    if (system(s).symbol !== symbol || present(state, 'empire', s)) continue
    figures = deploy(figures, 'free', 'City', s)
    kept.push(s)
  }

  return {
    state: {
      ...state,
      figures,
      rng,
      log: [...state.log, `Free cities remain on the ${symbol} planets: ${kept.join(', ')}`],
    },
    continue: C.then(campaignState(state).tableFirst ? SeatPlayers() : Convene()),
  }
}

/** 2G: "If no one has the First Regent tile from their setup, the player with initiative takes it." */
function takeRegency(state: GameState): GameState {
  const held = campaignState(state).firstRegent
  const first = held ?? state.initiativeOrder[0]
  const log = first === undefined || held !== undefined ? [] : [`${first} became the First Regent`]
  return withCampaignState({ ...state, log: [...state.log, ...log] }, { firstRegent: first })
}

/**
 * 1I to 1M: the Policy and the Court. "Shuffle the 3 Govern the Imperial Reach edict cards": the
 * one that lands on top is the Policy. The Court is the campaign's fifteen cards, in place of the
 * base Court the base setup dealt.
 */
function govern(state: GameState): GameState {
  const [policy, rng] = pick(state.rng, POLICIES)
  const log = [...state.log, `The Imperial Policy is ${POLICY_NAME[policy]}`]
  return dealCampaignCourt(withCampaignState({ ...state, rng, log }, { policy }))
}

/**
 * Step 5: the First Regent, the Policy and the Court, for a game set up with the fates first.
 *
 * The rulebook sets these out (1I to 1M, and 2F) ahead of the players' placements (2G, 2H), so a
 * player choosing where to start sees the Court they will play for, the Council in it, the Policy
 * in force and who is First Regent. Nothing here reads the map, and the placements roll nothing.
 */
export function performConvene(state: GameState): RuleResult {
  return { state: govern(takeRegency(state)), continue: C.then(NextPlacement()) }
}

/**
 * With the table set first: the Policy and the Court (1I to 1M), which the rulebook sets out ahead
 * of the Empire's clusters (1N), and then the Empire.
 */
export function performGovern(state: GameState): RuleResult {
  return { state: govern(state), continue: C.then(RollEmpire()) }
}

/**
 * With the table set first: the players set up (step 2) once the map, the Court and the Policy are
 * on the table. The fates are drawn (2B) or were named, and each player sets up from theirs (2C,
 * 2D); then the First Regent tile goes out.
 */
export function performSeatPlayers(state: GameState): RuleResult {
  if (campaignState(state).drawFates) return dealFates(state, TakeRegency())
  return { state: setUpFates(state), continue: C.then(TakeRegency()) }
}

/** With the table set first: the First Regent (2G), once every fate is set up, and then the placements. */
export function performTakeRegency(state: GameState): RuleResult {
  return { state: takeRegency(state), continue: C.then(NextPlacement()) }
}

function buildingsOnMap(state: GameState, faction: FactionId): number {
  let n = 0
  for (const s of state.board.systems) {
    for (const id of contentsOf(state.figures, Location.system(s))) {
      const f = parseFigureId(id)
      if (f.color === faction && (f.piece === 'City' || f.piece === 'Starport')) n++
    }
  }
  return n
}

/**
 * Step 6: who places next, and where they may.
 *
 * Everyone places a first building in turn order, from the initiative holder, then a second in
 * reverse, so the last player to place first is the first to place second (2H, 2I). The Empire's
 * two clusters always hold eight or nine building slots, which covers four players' eight
 * buildings.
 */
export function performNextPlacement(state: GameState): RuleResult {
  const order = state.initiativeOrder
  const next =
    order.find((f) => buildingsOnMap(state, f) === 0) ??
    [...order].reverse().find((f) => buildingsOnMap(state, f) === 1)
  if (next === undefined) return { state, continue: C.then(FillFreeCities()) }

  const open = state.board.systems.filter(
    (s) => present(state, 'empire', s) && freeSlots(state, s) > 0,
  )
  if (open.length === 0) {
    throw new Error(`${next} has no Imperial system with an open building slot to start in`)
  }

  const options = open.flatMap((s) => [
    PlaceBuilding(next, s, 'City'),
    PlaceBuilding(next, s, 'Starport'),
  ])
  return {
    state,
    continue: C.ask(next, options, 'Place a building and 3 ships in an Imperial system'),
  }
}

export function performPlace(
  state: GameState,
  faction: FactionId,
  s: SystemId,
  piece: StartingBuilding,
): RuleResult {
  let figures = deploy(state.figures, faction, piece, s)
  for (let i = 0; i < SHIPS_WITH_A_BUILDING; i++) figures = deploy(figures, faction, 'Ship', s)

  // Slots are read after the building is down: a placed city opens a resource slot.
  const produced = planetResource(state, s)
  let resources = state.resources
  let took = false
  if (produced !== undefined) {
    const result = gain(resources, slotsOf({ figures, lores: state.lores }, faction), produced)
    resources = result.tracker
    took = result.gained
  }

  return {
    state: {
      ...state,
      figures,
      resources,
      log: [
        ...state.log,
        `${faction} placed a ${piece} and ${SHIPS_WITH_A_BUILDING} Ships in ${s}` +
          (took ? `, took ${produced}` : ''),
      ],
    },
    continue: C.then(NextPlacement()),
  }
}

/** The hand-over to the base turn loop. */
export function performSetupComplete(state: GameState): RuleResult {
  return { state, continue: C.milestone('setup complete', StartChapter()) }
}

/**
 * Step 7, and the hand-over to the base turn loop. Under the development option the players it
 * names gain a Flagship first, each in turn (`flagship.ts`).
 */
export function performFillFreeCities(state: GameState): RuleResult {
  let figures = state.figures
  const filled: SystemId[] = []

  for (const s of state.board.systems) {
    if (!present(state, 'empire', s)) continue
    for (let i = freeSlots(state, s); i > 0; i--) {
      figures = deploy(figures, 'free', 'City', s)
      filled.push(s)
    }
  }

  const log = [
    ...state.log,
    ...(filled.length > 0 ? [`Free cities fill the open slots in ${filled.join(', ')}`] : []),
  ]
  const set: GameState = { ...state, figures, log }
  const flagships = devFlagships(set)
  if (flagships.length > 0) return { state: set, continue: C.then(DevFlagships(flagships, SetupComplete())) }
  return performSetupComplete(set)
}
