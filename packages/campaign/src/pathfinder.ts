/**
 * The Pathfinder (Fate 9, Act II): a fate drawn for Act II, who gives up their buildings for a
 * Flagship and searches the Reach for a Portal whose planet a rival knows.
 *
 *   - **Setup** (objective card, setup side): gain a Flagship with a starport on its Slipstream
 *     Drive and a city on its Hull, and the Uncovering Clues ability. The player to the
 *     Pathfinder's right chooses a planet in secret, and holds Clues to the Portal, the six Clue
 *     tokens and the Portal token.
 *   - **Objective**, 8: advance 1 each time a Check Clue is placed, which cannot complete it, and 8
 *     when the Portal token is placed.
 *   - **Uncovering Clues** (ability), a Prelude action: with the Flagship at a planet that has no
 *     Clue, spend 1 resource of a type no planet in its cluster has. A token goes there: the Portal
 *     at the secret planet, a Check where the planet shares its cluster or its symbol, an X where
 *     it shares neither. Then gain 1 resource of the planet's type for each city there, and place
 *     2 ships there for each starport there.
 *   - **Clues to the Portal** (ability, held by the player to the right): which token, as above.
 *     With none left in the supply, one comes back from the map. Once the Portal is placed, the
 *     Clues and both cards are scrapped.
 *
 * Where the cards leave a choice, this file reads them as follows (docs/26 section 2):
 *
 *   - **The player to the right** is the player before the Pathfinder in seat order
 *     (`state.factions`), as the reference has it. At two players, the rival.
 *   - **The secret planet** is any planet in play, the Pathfinder's own included. It is asked
 *     privately: the screen shows it to its chooser alone, and the log says only that it was
 *     chosen.
 *   - **The game answers a search**, as the reference does: the token is fixed by the planet, and
 *     the card gives its holder no choice.
 *   - **Cities and starports "there"** are every player's on the planet, Free ones included, and
 *     not a Flagship board's (FAQ). The ships placed are the Pathfinder's, as many as the supply
 *     holds.
 *   - **The gains come after the Portal too**: the card lists them after the token.
 *   - **No type to pay** with: the action is not offered.
 *   - **Six tokens.** With none left, the oldest on the map comes back, and that planet may be
 *     searched again.
 *
 * The Resolution card is `PATHFINDER_ACT_TWO.resolve`. With the objective completed it builds an
 * Upgrade or an Armor, which is asked once the rest of it is done (`afterResolve`):
 *
 *   - **Any slot with room, whatever planet it asks for**: that is all the card sets aside. Armor
 *     still needs a fresh Upgrade under it, and the piece still arrives damaged where anyone else
 *     controls the Flagship's system. The Intermission then destroys it with the other damaged
 *     pieces, which the question says.
 *   - **It is not declined**, and nothing is built with no city or starport in the supply, or no
 *     slot with room.
 *
 * With the objective failed the Portal token goes to its planet all the same. Either way it stays
 * on the map for Act III, where the Pathfinder's own is `pilgrims.ts`, and the cards that turn on
 * it are `seek-the-portal.ts`.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it. The objective's
 * `advance` is passed in.
 */

import {
  Continue as C,
  Location,
  RESOURCES,
  ResourceSlot,
  contentsOf,
  gain,
  heldTokens,
  move,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  slotsOf,
  spendToken,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { controls } from './control.js'
import type { FateAct } from './fate-acts.js'
import { boardHeldBy, buildsAnywhere, flagshipSystem, gainFlagship, holderName } from './flagship.js'
import type { StartingPieces } from './flagship.js'
import { campaignState, withCampaignState } from './state.js'
import type { Clue, GrandTest, PortalSearch } from './state.js'

/** Where the objective marker starts: 8 at any table. */
export const PATHFINDER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 8, 3: 8, 4: 8 }

/** The setup card's pieces: a starport on the Slipstream Drive and a city on the Hull. */
export const PATHFINDER_START: StartingPieces = { slipstream: 'Starport', hull: 'City' }

/** The Clue tokens Clues to the Portal comes with. */
export const CLUE_TOKENS = 6

/** For a Check Clue placed, while it would not complete the objective. */
export const FOR_A_CHECK = 1

/** For the Portal token placed. */
export const FOR_THE_PORTAL = 8

/** Ships placed for each starport at the planet searched. */
export const SHIPS_PER_STARPORT = 2

/** The Pathfinder's two ability cards. */
export const UNCOVERING_CLUES = 'f09-02'
export const CLUES_TO_THE_PORTAL = 'f09-03'

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const setPortal = (state: GameState, portal: PortalSearch): GameState => withCampaignState(state, { portal })

// --- Who holds what -----------------------------------------------------------------------------

/** The player to `faction`'s right: the one before them in seat order. At two players, the rival. */
export function playerToTheRight(state: Pick<GameState, 'factions'>, faction: FactionId): FactionId {
  const at = state.factions.indexOf(faction)
  if (at === -1) throw new Error(`${faction} is not at the table`)
  return state.factions[(at - 1 + state.factions.length) % state.factions.length]!
}

/** The search, while the Pathfinder plays Act II. Undefined in any other game. */
export function portalSearch(state: Pick<GameState, 'ext'>): PortalSearch | undefined {
  return campaignState(state).portal
}

/** The system the Portal token is in, or undefined while it is on no planet. */
export function portalSystem(state: Pick<GameState, 'ext'>): SystemId | undefined {
  const search = portalSearch(state)
  return search?.found === true ? search.planet : undefined
}

/**
 * "You control the Portal token", for a grand ambition: `faction` controls its system, as an
 * objective reads control (`control.ts`). In words for a scoring and for the table as it stands.
 */
export function portalControlled(table: GameState, faction: FactionId): Omit<GrandTest, 'asks'> {
  const at = portalSystem(table)
  if (at === undefined) return { met: false, why: 'no Portal on the map' }
  const met = controls(table, faction, at)
  return { met, why: `${met ? 'control' : 'no control'} of the Portal at ${at}` }
}

/** The planets in play: every system on the map that is not a gate. */
export function planetsInPlay(state: Pick<GameState, 'board'>): SystemId[] {
  return state.board.systems.filter((s) => !systemInfo(s).isGate)
}

/** The Clue at a planet, if there is one. */
export function clueAt(search: PortalSearch, system: SystemId): Clue | undefined {
  return search.clues.find((c) => c.system === system)
}

/** Which token a search of `system` places: the Portal, a Check or an X. */
export function tokenFor(planet: SystemId, system: SystemId): 'portal' | 'check' | 'x' {
  if (system === planet) return 'portal'
  const at = systemInfo(system)
  const secret = systemInfo(planet)
  return at.cluster === secret.cluster || at.symbol === secret.symbol ? 'check' : 'x'
}

// --- Setup --------------------------------------------------------------------------------------

const Hide = (faction: FactionId, then: Action): Action => ({ type: 'campaign/pathfinder-hide', faction, then })

/** The ask for the secret planet, to the player to the Pathfinder's right. */
function askForPlanet(state: GameState, pathfinder: FactionId, then: Action): RuleResult {
  const search = portalSearch(state)
  if (search === undefined || search.pathfinder !== pathfinder) throw new Error(`${pathfinder} is not searching for a Portal`)
  return {
    state,
    continue: C.ask(
      search.chooser,
      planetsInPlay(state).map((system) => ({
        type: 'campaign/pathfinder-secret',
        faction: search.chooser,
        pathfinder,
        system,
        then,
        label: `Hide the Portal at ${system}`,
      })),
      `Clues to the Portal: choose in secret the planet where ${pathfinder}'s Portal is`,
    ),
  }
}

function performSecret(state: GameState, action: Action): RuleResult {
  const chooser = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const search = portalSearch(state)
  if (search === undefined || search.chooser !== chooser || search.planet !== undefined) {
    throw new Error(`${chooser} has no Portal to hide`)
  }
  if (!planetsInPlay(state).includes(system)) throw new Error(`${system} is not a planet in play`)
  // The log names the chooser and not the planet: it is the one thing on the table kept secret.
  return {
    state: setPortal(said(state, `${chooser} chose the Portal's planet in secret`), { ...search, planet: system }),
    continue: C.then(action['then'] as Action),
  }
}

/** The setup side of the objective card. It stops for the Flagship's system and for the secret planet. */
function setUpPathfinder(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = PATHFINDER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Pathfinder has no objective for ${state.factions.length} players`)
  const chooser = playerToTheRight(state, faction)
  const next = said(
    state,
    `${faction} is the Pathfinder: Find the Portal`,
    `${faction} gained Uncovering Clues, and ${chooser}, to their right, Clues to the Portal, ${count(CLUE_TOKENS, 'Clue token')} and the Portal token`,
    `${faction}'s objective marker starts at ${start}`,
  )
  const marked = withCampaignState(next, {
    objectives: { ...campaignState(next).objectives, [faction]: start },
    portal: { pathfinder: faction, chooser, planet: undefined, clues: [], found: false },
  })
  return gainFlagship(marked, faction, PATHFINDER_START, Hide(faction, then))
}

// --- Uncovering Clues ---------------------------------------------------------------------------

/** The resource types no planet in `system`'s cluster has. */
export function typesFromElsewhere(state: Pick<GameState, 'board'>, system: SystemId): Resource[] {
  const cluster = systemInfo(system).cluster
  const here = new Set(
    planetsInPlay(state)
      .filter((s) => systemInfo(s).cluster === cluster)
      .map((s) => systemInfo(s).resource),
  )
  return RESOURCES.filter((r) => !here.has(r))
}

/** The tokens `faction` may spend: their slots', then what a mode keeps for them (`alsoSpendable`). */
export function spendableTokens(state: GameState, faction: FactionId): string[] {
  return [...heldTokens(state.resources, slotsOf(state, faction)), ...(state.hooks.alsoSpendable?.(state, faction) ?? [])]
}

/** Where the Pathfinder may search now, if anywhere: the Flagship's planet, with no Clue there. */
export function searchable(state: GameState, faction: FactionId): SystemId | undefined {
  const search = portalSearch(state)
  if (search === undefined || search.pathfinder !== faction || search.found || search.planet === undefined) return undefined
  if (state.act !== 2 || campaignState(state).fates[faction] !== 'pathfinder') return undefined
  const at = flagshipSystem(state, faction)
  if (at === undefined || systemInfo(at).isGate || clueAt(search, at) !== undefined) return undefined
  return at
}

/** The types the Pathfinder may pay a search with now, one of each held. */
export function searchPayments(state: GameState, faction: FactionId): Resource[] {
  const at = searchable(state, faction)
  if (at === undefined) return []
  const held = new Set(spendableTokens(state, faction).map((id) => parseResourceToken(id).resource))
  return typesFromElsewhere(state, at).filter((r) => held.has(r))
}

/** For the `preludeExtras` hook: Uncovering Clues, one option for each type it may be paid with. */
export function pathfinderPreludes(state: GameState, faction: FactionId, then: Action): Action[] {
  const at = searchable(state, faction)
  if (at === undefined) return []
  return searchPayments(state, faction).map((resource) => ({
    type: 'campaign/pathfinder-search',
    faction,
    system: at,
    resource,
    then,
    label: `Uncovering Clues: spend ${resource} to search ${at}`,
  }))
}

const piecesAt = (state: GameState, s: SystemId, piece: 'City' | 'Starport'): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece === piece)

const shipsInSupply = (state: GameState, faction: FactionId): FigureId[] =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })

/** A Clue onto the map. With none left in the supply, the oldest on the map comes back first. */
function placeClue(state: GameState, search: PortalSearch, clue: Clue): GameState {
  if (search.clues.length < CLUE_TOKENS) return setPortal(state, { ...search, clues: [...search.clues, clue] })
  const back = search.clues[0]!
  return setPortal(
    said(state, `${search.chooser} had no Clue token left and took back the one at ${back.system}`),
    { ...search, clues: [...search.clues.slice(1), clue] },
  )
}

/** "You then gain 1 resource of its type for each city there, and place 2 ships there for each starport there." */
function searchGains(state: GameState, faction: FactionId, system: SystemId): GameState {
  const type = systemInfo(system).resource as Resource | null
  const cities = piecesAt(state, system, 'City').length
  const starports = piecesAt(state, system, 'Starport').length
  let next = state
  if (type !== null && cities > 0) {
    let resources = next.resources
    let got = 0
    for (let i = 0; i < cities; i++) {
      const r = gain(resources, slotsOf(next, faction), type, ResourceSlot.overflow(faction))
      resources = r.tracker
      if (r.gained || r.overflowed) got++
    }
    next = said(
      { ...next, resources },
      got === cities
        ? `${faction} gained ${count(got, type)} for the ${count(cities, 'city', 'cities')} at ${system}`
        : `${faction} gained ${count(got, type)} for the ${count(cities, 'city', 'cities')} at ${system}; the supply had no more`,
    )
  }
  if (starports > 0) {
    const wanted = starports * SHIPS_PER_STARPORT
    const ships = shipsInSupply(next, faction).slice(0, wanted)
    let figures = next.figures
    for (const id of ships) figures = move(figures, id, Location.system(system))
    next = said(
      { ...next, figures },
      `${faction} placed ${count(ships.length, 'ship')} at ${system} for the ${count(starports, 'starport')} there` +
        (ships.length < wanted ? `; their supply had no more` : ''),
    )
  }
  return next
}

function performSearch(state: GameState, action: Action, advance: Advance): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const resource = action['resource'] as Resource
  const then = action['then'] as Action
  if (searchable(state, faction) !== system) throw new Error(`${faction} cannot search ${system} now`)
  if (!searchPayments(state, faction).includes(resource)) throw new Error(`${faction} cannot pay for a search with ${resource}`)
  const search = portalSearch(state)!
  const planet = search.planet!
  const token = spendableTokens(state, faction).find((id) => parseResourceToken(id).resource === resource)!

  let next = said(
    { ...state, resources: spendToken(state.resources, token) },
    `${faction} spent ${resource} on Uncovering Clues to search ${system}`,
  )
  const found = tokenFor(planet, system)
  if (found === 'portal') {
    next = setPortal(
      said(
        next,
        `${search.chooser} placed the Portal token at ${system}: ${faction} found the Portal`,
        `The Clue tokens, Uncovering Clues and Clues to the Portal are scrapped`,
      ),
      { ...portalSearch(next)!, clues: [], found: true },
    )
    next = advance(next, faction, FOR_THE_PORTAL, 'finding the Portal')
  } else {
    next = placeClue(
      said(
        next,
        found === 'check'
          ? `${search.chooser} placed a Check Clue at ${system}: the Portal's planet shares its cluster or its symbol`
          : `${search.chooser} placed an X Clue at ${system}: the Portal's planet shares neither its cluster nor its symbol`,
      ),
      portalSearch(next)!,
      { system, kind: found },
    )
    if (found === 'check') {
      // "This cannot complete your objective": a Check moves the marker only while it is above 1.
      const at = campaignState(next).objectives[faction]
      next =
        at !== undefined && at > FOR_A_CHECK
          ? advance(next, faction, FOR_A_CHECK, 'a Check Clue')
          : said(next, `${faction}'s objective does not advance: a Check Clue cannot complete it`)
    }
  }
  next = searchGains(next, faction, system)
  return { state: next, continue: overflowThen(next, faction, then) }
}

// --- The Resolution -----------------------------------------------------------------------------

/** The failed side's third step: the planet is no secret once the act is over. */
const placePortalAt = (planet: SystemId | undefined): string =>
  planet === undefined
    ? 'place the Portal token at the planet chosen at setup'
    : `place the Portal token at ${planet}, the planet chosen at setup`

/**
 * "Build 1 Upgrade or Armor on your Flagship board, ignoring the need to be at a specific planet":
 * asked in the player's place in turn order, before the Intermission clears the table.
 */
function buildAsk(state: GameState, faction: FactionId, then: Action): RuleResult {
  const builds = buildsAnywhere(state, faction, then)
  if (builds.length === 0) {
    return {
      state: said(state, `${faction} has no city or starport in their supply, or no slot for one, so builds no Upgrade or Armor`),
      continue: C.then(then),
    }
  }
  const holder = boardHeldBy(state, faction)
  const worn =
    holder === undefined
      ? ''
      : `. It arrives damaged, as ${holderName(holder)} controls ${flagshipSystem(state, faction)!}, and the Intermission destroys it`
  return {
    state,
    continue: C.ask(faction, builds, `Pathfinder: build 1 Upgrade or Armor on your Flagship board, in any slot${worn}`),
  }
}

/**
 * The Pathfinder in Act II: its setup and its Resolution card (`f09-04`). The objective moves as
 * Clues and the Portal are placed (`performSearch`), not at a chapter's end.
 */
export const PATHFINDER_ACT_TWO: FateAct = {
  setUp: setUpPathfinder,
  resolve: (state, _faction, completed) =>
    completed
      ? [
          { kind: 'to-court-deck', cards: ['f09-05'], named: 'Call to Pilgrimage' },
          { kind: 'scrap', cards: ['f09-06'], named: 'Portal Seekers' },
          {
            kind: 'custom',
            text: 'build 1 Upgrade or Armor on the Flagship board, wherever the Flagship is',
            cards: [],
            // Asked once the card is applied (`afterResolve`).
            apply: (table) => table,
          },
        ]
      : [
          { kind: 'scrap', cards: ['f09-05'], named: 'Call to Pilgrimage' },
          { kind: 'to-court-deck', cards: ['f09-06'], named: 'Portal Seekers' },
          {
            kind: 'custom',
            text: placePortalAt(portalSearch(state)?.planet),
            cards: [],
            // With the token down the search is over, and the Clue tokens are scrapped.
            apply: (table) => setPortal(table, { ...portalSearch(table)!, clues: [], found: true }),
          },
          {
            kind: 'scrap',
            cards: [UNCOVERING_CLUES, CLUES_TO_THE_PORTAL],
            named: 'every Clue token, Uncovering Clues and Clues to the Portal',
          },
        ],
  afterResolve: (state, faction, completed, then) => (completed ? buildAsk(state, faction, then) : { state, continue: C.then(then) }),
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action, advance: Advance): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/pathfinder-hide':
      return askForPlanet(state, action['faction'] as FactionId, action['then'] as Action)
    case 'campaign/pathfinder-secret':
      return performSecret(state, action)
    case 'campaign/pathfinder-search':
      return performSearch(state, action, advance)
    default:
      return undefined
  }
}
