/**
 * Golem Worship (Vox, `f05-17`, printed three times), which the Caretaker's Act II Resolution card
 * carries into Act III with its objective complete (docs/30 section 5.2).
 *
 *   - **Crisis**: in turn order, each player with any Golems must return 1 Loyal city to their
 *     player board. Then bury the card.
 *   - **When Secured**: take any Golem and flip it Awake. Then discard the card.
 *
 * Where the card leaves a choice, this file reads it as follows:
 *
 *   - **Who has a Golem is settled as the Crisis begins** (the official FAQ). A city that comes
 *     home covers a slot, and a Golem that has to leave it goes to a Rival, who returns no city for
 *     it.
 *   - **A Golem on the Golem Hearth or Ancient Holdings** is one its holder has, Sleeping or Awake.
 *   - **A Loyal city** is one of their own on the map, fresh or damaged, or an Upgrade or Armor on
 *     their Flagship board that is a city. With none there is nothing to return.
 *   - **"Any Golem"** is any in play, the taker's own too, which is then only flipped. It goes onto
 *     the Golem Hearth for its holder, else to a slot, and with no slot open they make room for it
 *     or let something go, as with anything they gain.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import { Continue as C, Location, contentsOf, move, overflowThen, parseFigureId, settleSlots } from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { HEARTH, golemGate, golemName, golemRoom, golemSeen, golemsHeld, golemsInPlay, isAwake, setAwake } from './caretaker.js'
import { list } from './effects.js'
import { boardPieces, slotLabel } from './flagship.js'
import { markStep } from './steps.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const NAME = 'Golem Worship'

// --- the Crisis ----------------------------------------------------------------------------------

/** The rest of the players who have a city to return, and then the Crisis's own end. */
const Worship = (factions: readonly FactionId[], then: Action): Action => ({ type: 'campaign/worship', factions, then })

/** The Crisis: who has a Golem is read here, once. `then` buries the card. */
export function worshipCrisis(state: GameState, then: Action): RuleResult {
  const having = state.initiativeOrder.filter((f) => golemsHeld(state, f).length > 0)
  const line =
    having.length === 0
      ? `${NAME}: a crisis, and no player has a Golem`
      : `${NAME}: a crisis, and ${list(having)} ${having.length === 1 ? 'has a Golem, so returns' : 'have Golems, so each returns'} a city`
  return { state: said(state, line), continue: C.then(Worship(having, then)) }
}

/** A Loyal city, on the map or on the player's Flagship board, and where it is. */
interface LoyalCity {
  readonly figure: FigureId
  readonly system: SystemId | undefined
  readonly place: string
}

/** Every city `faction` could return. */
export function loyalCities(state: GameState, faction: FactionId): readonly LoyalCity[] {
  const onMap = state.board.systems.flatMap((system) =>
    contentsOf(state.figures, Location.system(system))
      .filter((id) => {
        const { color, piece } = parseFigureId(id)
        return color === faction && piece === 'City'
      })
      .map((figure): LoyalCity => ({ figure, system, place: `in ${system}` })),
  )
  const onBoard = boardPieces(state, faction)
    .filter((p) => p.piece === 'City')
    .map((p): LoyalCity => ({ figure: p.id, system: undefined, place: `on the ${slotLabel(p.slot, p.row)} of their Flagship` }))
  return [...onMap, ...onBoard]
}

function performWorship(state: GameState, action: Action): RuleResult {
  const [faction, ...rest] = action['factions'] as readonly FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }
  const options = loyalCities(state, faction).map(
    ({ figure, system, place }): Action => ({
      type: 'campaign/worship-city',
      faction,
      figure,
      ...(system === undefined ? {} : { system }),
      factions: rest,
      then,
      label: `Return your city ${place.replace('their Flagship', 'your Flagship')}`,
    }),
  )
  if (options.length === 0) {
    return { state: said(state, `${NAME}: ${faction} has no city to return`), continue: C.then(Worship(rest, then)) }
  }
  if (options.length === 1) return performWorshipCity(state, options[0]!)
  return { state, continue: C.ask(faction, options, `${NAME}: you have a Golem, so return 1 of your cities to your player board`) }
}

function performWorshipCity(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const figure = action['figure'] as FigureId
  const city = loyalCities(state, faction).find((c) => c.figure === figure)
  if (city === undefined) throw new Error(`${faction} has no city ${figure} to return`)
  const next: GameState = {
    ...said(state, `${NAME}: ${faction} returned their city ${city.place} to their player board`),
    figures: move(state.figures, figure, Location.reserve(faction)),
    damaged: state.damaged.filter((id) => id !== figure),
  }
  // The city covers a slot again, which its owner sees to before the next player is asked.
  const after = settleSlots(faction, Worship(action['factions'] as readonly FactionId[], action['then'] as Action)) as Action
  return { state: city.system === undefined ? next : markStep(next, [city.system]), continue: C.then(after) }
}

// --- When Secured --------------------------------------------------------------------------------

/** The Golems that may be taken, each with whose it is: undefined for one on the map. */
function takeable(state: GameState): readonly { golem: string; from: FactionId | undefined }[] {
  const held = state.factions.flatMap((from) => golemsHeld(state, from).map((golem) => ({ golem, from })))
  const onMap = golemsInPlay(state).filter((g) => golemGate(state, g) !== undefined)
  return [...held, ...onMap.map((golem) => ({ golem, from: undefined }))]
}

/** "Take any Golem and flip it Awake." `then` is what the card goes on to, its discard. */
export function worshipSecured(state: GameState, faction: FactionId, then: Action): RuleResult {
  const golems = takeable(state)
  if (golems.length === 0) return { state: said(state, `${NAME}: no Golem is in play`), continue: C.then(then) }
  const idle = golems.some(({ golem, from }) => from === faction && isAwake(state, golem))
  const options = golems.flatMap(({ golem, from }): Action[] => {
    if (from === faction && isAwake(state, golem)) return []
    const which = golemSeen(state, golem).replace(/^(the|a) /, '')
    const label =
      from === faction ? 'Wake your own Sleeping Golem' : from === undefined ? `Take the ${which} on the map` : `Take ${from}'s ${which}`
    return [{ type: 'campaign/worship-take', faction, golem, then, label }]
  })
  // A Sleeping Golem does not show which it is, so two of one player's are one choice.
  const choices = options.filter((o, i) => options.findIndex((p) => p['label'] === o['label']) === i)
  // One of their own that is Awake is a Golem they may choose, and nothing comes of it.
  const leave: Action = { type: 'action/skip', faction, then, label: 'Choose your own Awake Golem: nothing changes' }
  if (choices.length === 0) {
    return { state: said(state, `${NAME}: ${faction} has every Golem, and each is Awake`), continue: C.then(then) }
  }
  if (choices.length === 1 && !idle) return performWorshipTake(state, choices[0]!)
  return { state, continue: C.ask(faction, idle ? [...choices, leave] : choices, `${NAME}: take any Golem, and flip it Awake`) }
}

function performWorshipTake(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const golem = action['golem'] as string
  const then = action['then'] as Action
  const taken = takeable(state).find((t) => t.golem === golem)
  if (taken === undefined) throw new Error(`the ${golem} is not in play to take`)
  const woke = setAwake(state, golem, true)
  if (taken.from === faction) {
    return { state: said(woke, `${NAME}: ${faction} flipped their ${golemName(golem)} Awake`), continue: C.then(then) }
  }
  const to = golemRoom(state, faction)
  const next = said(
    { ...woke, resources: move(woke.resources, golem, to) },
    `${NAME}: ${faction} took the ${golemName(golem)} from ${taken.from ?? 'the map'}, Awake${to === HEARTH ? ', onto the Golem Hearth' : ''}`,
  )
  return { state: next, continue: overflowThen(next, faction, then) }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/worship':
      return performWorship(state, action)
    case 'campaign/worship-city':
      return performWorshipCity(state, action)
    case 'campaign/worship-take':
      return performWorshipTake(state, action)
    default:
      return undefined
  }
}
