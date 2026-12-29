/**
 * The Blight Speaker kept for Act III (Fate 13), and Blight Fury, the lore their Act II Resolution
 * card gives them with its objective completed (docs/30 sections 5.2 and 7.5). The rest of that
 * card's cards are `blight-cards.ts`.
 *
 *   - **Setup** (objective card, `f13-12`): gain Blight Hunger.
 *   - **Grand ambitions** (`grand-ambitions.ts`): no Rival wins Warlord, and more pieces on Blight
 *     Hunger than the chapter's number.
 *   - **Blight Hunger** (lore, `f13-13`): a piece a Blight Crisis destroys goes onto this card. All
 *     of them are returned after scoring.
 *   - **Blight Fury** (lore, `f13-04`): its holder may move and repair the Blight they control
 *     (`blight-move.ts`). "Anger (Battle)": roll the number die, and change it by 1 for each
 *     Psionic spent, 6 and 1 being next to each other. A Blight Crisis happens in each system of
 *     that cluster.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **Every piece destroyed goes onto Blight Hunger**, whoever's it was: Imperial ships, the
 *     holder's own, and the Upgrades and Armor of a Flagship. Each counts 1. They are not Trophies,
 *     and count for nothing else.
 *   - **It works for whoever holds the card**, from the first Crisis to the last of a chapter.
 *   - **Before The Dead Live** (FAQ). What comes back from it goes to its owner's supply, and The
 *     Dead Live does not then take it.
 *   - **A city off a Flagship's board covers no resource slot** until it is returned, as it is in
 *     no supply before then.
 *   - **Anger's Crises are Blight Crises** in all they do. Blight Society may prevent them,
 *     Imperial Protectors spares a system from them, they feed Blight Hunger, and one at a planet
 *     with a Bunker counts for the Survivalist. No event is rolled, so no other Crisis follows.
 *   - **A broken gate has no Crisis**, as it is out of play, and the map's center is in no cluster.
 *   - **The Psionic are spent after the roll is seen**, one at a time, each a step further on or
 *     back.
 *   - **Anger is open while it could strike something**, or count for the Survivalist, in any
 *     cluster.
 *
 * This file imports none of `laws.ts`, `events.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  BLIGHT_FURY,
  BLIGHT_HUNGER,
  Continue as C,
  EMPATHS_VISION,
  Location,
  contentsOf,
  has,
  hasLore,
  loreActive,
  move,
  parseFigureId,
  parseResourceToken,
  register,
  roll,
  spendToken,
  underWay,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, LocationId, Resource, RuleResult } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { noRivalWon } from './grand-tests.js'
import { asPsionic } from './naturalist.js'
import { spendableTokens } from './pathfinder.js'
import { blightGround, inCluster } from './steps.js'
import { bunkerAt } from './survivalist.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

// --- Blight Hunger -------------------------------------------------------------------------------

/** Where the pieces on the Blight Hunger card are, once the card is in the game. */
export const ON_BLIGHT_HUNGER: LocationId = 'campaign:blight-hunger'

/** The pieces on Blight Hunger. */
export const onBlightHunger = (state: Pick<GameState, 'figures'>): readonly FigureId[] =>
  has(state.figures, ON_BLIGHT_HUNGER) ? contentsOf(state.figures, ON_BLIGHT_HUNGER) : []

/** Where a piece a Blight Crisis destroys goes while someone holds Blight Hunger. */
export function hungerTakes(state: GameState): LocationId | undefined {
  const held = state.factions.some((f) => hasLore(state, f, BLIGHT_HUNGER))
  return held && has(state.figures, ON_BLIGHT_HUNGER) ? ON_BLIGHT_HUNGER : undefined
}

/** What a piece on the card is called in the log: "ship", "city" or "starport". */
const kindOf = (id: FigureId): string => parseFigureId(id).piece.toLowerCase()

/** Once all is scored, every piece on Blight Hunger goes back to its owner's supply. */
export function hungerReturn(state: GameState): GameState {
  const pieces = onBlightHunger(state)
  if (pieces.length === 0) return state
  let { figures } = state
  for (const id of pieces) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  const told = [...state.factions, 'empire'].flatMap((color) =>
    ['ship', 'city', 'starport'].flatMap((kind) => {
      const n = pieces.filter((id) => parseFigureId(id).color === color && kindOf(id) === kind).length
      if (n === 0) return []
      const what = count(n, kind, kind === 'city' ? 'cities' : `${kind}s`)
      return [color === 'empire' ? what.replace(' ', ' Imperial ') : `${what} of ${color}'s`]
    }),
  )
  return said(
    { ...state, figures, damaged: state.damaged.filter((id) => !pieces.includes(id)) },
    `Blight Hunger: back to their supplies, ${told.join(', ')}`,
  )
}

// --- Blight Fury: Anger --------------------------------------------------------------------------

/**
 * For the `altReady` hook: Anger is open while a ship or a Flagship stands with Blight anywhere, or
 * a Bunker does.
 */
export function angerReady(state: GameState, _faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'anger') return undefined
  const { struck, quiet } = blightGround(state)
  return struck.length > 0 || quiet.some((s) => bunkerAt(state, s) !== undefined)
}

/** Whether a lore alternative is Blight Fury's Anger. */
export function takesAnger(action: Action): boolean {
  return action['alt'] === 'anger'
}

/** The number die is rolled, and nothing after it gives the pip back. */
export function performAnger(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (!hasLore(state, faction, BLIGHT_FURY)) throw new Error(`${faction} does not hold Blight Fury`)
  const [rolled, rng] = roll(state.rng, 6)
  const next = said({ ...state, rng }, `${faction} rolled ${rolled} for Anger (Blight Fury)`)
  return { state: next, continue: angerAsk(next, faction, rolled, rolled, underWay(action['then'] as Action), true) }
}

/** Empath's Vision: the number die is rolled again, once, before anything is spent to change it. */
function performAngerReroll(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const [rolled, rng] = roll(state.rng, 6)
  const next = said({ ...state, rng }, `${faction} rolled ${rolled} for Anger again (Empath's Vision)`)
  return { state: next, continue: angerAsk(next, faction, rolled, rolled, action['then'] as Action) }
}

/**
 * The Crises in the cluster the roll now names, or a Psionic to change it. A `fresh` roll may be
 * rolled again with Empath's Vision.
 */
function angerAsk(
  state: GameState,
  faction: FactionId,
  rolled: number,
  cluster: number,
  then: Action,
  fresh = false,
): Continue {
  const { struck } = blightGround(state)
  const systems = struck.filter(inCluster(cluster))
  const go: Action = {
    type: 'campaign/anger-go',
    faction,
    cluster,
    // The systems with something to strike, for the map to mark.
    systems,
    then,
    label: systems.length === 0 ? `Cluster ${cluster}: nothing to strike` : `Blight Crises in cluster ${cluster}`,
  }
  const changes = asPsionic(state, faction).flatMap((resource) =>
    [(cluster % 6) + 1, ((cluster + 4) % 6) + 1].map(
      (to): Action => ({
        type: 'campaign/anger-change',
        faction,
        resource,
        rolled,
        to,
        then,
        label: `Spend ${resource}: cluster ${to}`,
      }),
    ),
  )
  const now = cluster === rolled ? `you rolled ${rolled}` : `you rolled ${rolled}, now ${cluster}`
  const what =
    systems.length === 0
      ? `No ship stands with Blight in cluster ${cluster}`
      : `A Blight Crisis in ${systems.join(', ')}`
  const reroll: Action[] =
    fresh && loreActive(state, faction, EMPATHS_VISION)
      ? [{ type: 'campaign/anger-reroll', faction, then, label: "Empath's Vision: roll the number die again" }]
      : []
  return C.ask(faction, [go, ...changes, ...reroll], `Anger: ${now}. ${what}`)
}

/** A Psionic is spent, and the roll is a cluster further on or back. */
function performAngerChange(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource
  const to = action['to'] as number
  const token = spendableTokens(state, faction).find((id) => parseResourceToken(id).resource === resource)
  if (token === undefined || !asPsionic(state, faction).includes(resource)) {
    throw new Error(`${faction} has no ${resource} to spend on Anger`)
  }
  const next = said(
    { ...state, resources: spendToken(state.resources, token) },
    `${faction} spent ${resource} on Anger: the roll is now ${to}`,
  )
  return { state: next, continue: angerAsk(next, faction, action['rolled'] as number, to, action['then'] as Action) }
}

/** The roll stands: the Blight Crises of its cluster, as an event has them (`events.ts`). */
function performAngerGo(state: GameState, action: Action): RuleResult {
  const { faction, cluster, then } = action as unknown as { faction: FactionId; cluster: number; then: Action }
  return { state, continue: C.then({ type: 'campaign/crises', anger: faction, cluster, then }) }
}

// --- The fate in Act III -------------------------------------------------------------------------

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpBlightSpeaker(state: GameState, faction: FactionId, then: Action): RuleResult {
  const next: GameState = {
    ...said(state, `${faction} is the Blight Speaker: Gorge the Blight with Bodies`, `${faction} gained Blight Hunger`),
    figures: register(state.figures, ON_BLIGHT_HUNGER),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), BLIGHT_HUNGER] },
  }
  return { state: next, continue: C.then(then) }
}

/** The Blight Speaker in Act III: its setup and its two grand ambitions. */
export const BLIGHT_SPEAKER_ACT_THREE: FateAct = {
  setUp: setUpBlightSpeaker,
  grandAmbitions: [
    { asks: 'No Rival wins Warlord', fulfilled: (_table, faction, scored) => noRivalWon('Warlord', faction, scored) },
    {
      asks: "More pieces on Blight Hunger than the chapter's number",
      fulfilled: (table) => {
        const eaten = onBlightHunger(table).length
        const met = eaten > table.chapter
        return {
          met,
          why: `${count(eaten, 'piece')} on Blight Hunger in chapter ${table.chapter}${met ? '' : `, which takes ${table.chapter + 1}`}`,
        }
      },
    },
  ],
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/anger-go':
      return performAngerGo(state, action)
    case 'campaign/anger-change':
      return performAngerChange(state, action)
    case 'campaign/anger-reroll':
      return performAngerReroll(state, action)
    default:
      return undefined
  }
}
