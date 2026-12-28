/**
 * The Court cards the Blight Speaker's Act II Resolution card carries into Act III (docs/30 section
 * 5.2). Blight Fury, which goes to the player, is `blight-hunger.ts`, and Blight Looms, on the
 * card's other side, is a printing of the campaign Court's (`court.ts`).
 *
 *   - **Blight Hunters** (Guild, `f13-05`): in a battle its holder attacks in, 1 hit damages or
 *     destroys a Blight, not 2.
 *   - **Blight Reapers** (Guild, `f13-06`). "Harvest (Tax)": destroy 1 damaged Blight in a system
 *     they control, not as a Trophy, to gain 1 resource of that planet, or any 1 at a gate.
 *   - **Blight Purge** (Vox, printed three times). Crisis: each player gains 2 Power for each
 *     Blight Trophy they have, then bury it. When Secured: the securer alone gains it, and Rivals'
 *     Blight Trophies go back to the supply.
 *   - **Blight Panic** (Vox, `f13-10`). Crisis: in turn order, each player returns 1 of their
 *     agents from the Court for each Blight where they have a building or their Flagship, then bury
 *     it. When Secured: destroy all damaged Blight in one cluster where the securer has pieces, as
 *     Trophies, then bury it (`court.ts`, with Blight Looms').
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **"When you attack in battle"** leaves out Galactic Rifles, which is no battle.
 *   - **A Blight Harvested goes to the supply**, by the errata. "A system you control" is read by
 *     the turn's own rule. The Blight may be destroyed for a resource the supply has none of.
 *   - **A Blight counts once for Blight Panic**, however many buildings stand with it. The
 *     buildings are cities and starports. The player picks which agents return, and stops when none
 *     is left.
 *   - **Blight Panic's When Secured is not optional**, unlike Blight Looms'. Where no cluster has
 *     both a damaged Blight and a piece of the securer's, nothing happens and it is buried.
 *   - **Blight Society's holder harms Blight** by Harvest and by either card's destroying, which
 *     costs them an agent (`naturalist.ts`).
 *
 * This file imports none of `laws.ts`, `court.ts` or `module.ts`: they import it.
 */

import {
  BLIGHT_HUNTERS,
  BLIGHT_REAPERS,
  Continue as C,
  CourtPile,
  Location,
  RESOURCES,
  ResourceSlot,
  cancelOr,
  contentsOf,
  courtCard,
  gain,
  hasGuild,
  isFaction,
  move,
  overflowThen,
  parseFigureId,
  planetResource,
  rules,
  slotsInCourt,
  slotsOf,
  supplyOf,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { blightIn } from './blight.js'
import { flagshipSystem } from './flagship.js'
import { harmed } from './harm.js'
import { scrapForBlight } from './naturalist.js'
import { markStep } from './steps.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

// --- Blight Hunters ------------------------------------------------------------------------------

/** Whether 1 hit damages or destroys a Blight for `attacker`, who attacks in a battle. */
export const huntsBlight = (state: GameState, attacker: ColorId | undefined): boolean =>
  attacker !== undefined && isFaction(attacker) && hasGuild(state, attacker, BLIGHT_HUNTERS)

// --- Blight Reapers: Harvest ---------------------------------------------------------------------

const damagedBlight = (state: GameState, s: SystemId): readonly FigureId[] =>
  blightIn(state.figures, Location.system(s)).filter((id) => state.damaged.includes(id))

/** The systems a player may Harvest in: those they control with a damaged Blight. */
export const reapable = (state: GameState, faction: FactionId): readonly SystemId[] =>
  state.board.systems.filter((s) => damagedBlight(state, s).length > 0 && rules(state, faction, s))

/** For the `altReady` hook: Harvest is open while its holder controls a damaged Blight. */
export function reapReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  return alt === 'reap' ? reapable(state, faction).length > 0 : undefined
}

/** Whether a Guild alternative is Blight Reapers' Harvest. */
export function takesReap(action: Action): boolean {
  return action['alt'] === 'reap'
}

const cancel = (faction: FactionId, then: Action): Action =>
  cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })

export function reapAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  if (!hasGuild(state, faction, BLIGHT_REAPERS)) throw new Error(`${faction} does not hold Blight Reapers`)
  const options: Action[] = reapable(state, faction).map((system) => ({
    type: 'campaign/reap',
    faction,
    system,
    then,
    label: `Harvest at ${system}: gain ${systemInfo(system).isGate ? 'any resource' : (planetResource(state, system) as string)}`,
  }))
  return C.ask(faction, [...options, cancel(faction, then)], 'Harvest: destroy a damaged Blight you control to gain a resource')
}

/** The Blight is picked. A planet gives its own resource, and a gate the one chosen. */
function performReap(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const then = action['then'] as Action
  if (!systemInfo(system).isGate) return reaped(state, faction, system, planetResource(state, system)!, then)
  const options: Action[] = RESOURCES.filter((r) => supplyOf(state.resources, r).length > 0).map((resource) => ({
    type: 'campaign/reap-gain',
    faction,
    system,
    resource,
    then,
    label: `Gain ${resource}`,
  }))
  return { state, continue: C.ask(faction, [...options, cancel(faction, then)], `Harvest at ${system}: gain any resource`) }
}

function reaped(state: GameState, faction: FactionId, system: SystemId, resource: Resource, then: Action): RuleResult {
  const blight = damagedBlight(state, system)[0]
  if (blight === undefined || !rules(state, faction, system)) throw new Error(`${faction} controls no damaged Blight at ${system}`)
  // The Blight destroyed is harm (`harm.ts`), and any Outrage it provokes comes before the gain, so
  // the resource gained is kept.
  const cut = harmed(
    state,
    {
      ...state,
      figures: move(state.figures, blight, Location.reserve('blights')),
      damaged: state.damaged.filter((id) => id !== blight),
    },
    faction,
    [parseFigureId(blight).color],
    system,
  )
  const got = gain(cut.resources, slotsOf(cut, faction), resource, ResourceSlot.overflow(faction))
  const gained = got.gained || got.overflowed ? `gained ${resource}` : `found no ${resource} in the supply`
  const next = scrapForBlight(
    said(
      { ...cut, resources: got.tracker },
      `${faction} destroyed a damaged Blight at ${system} and ${gained} (Blight Reapers)`,
    ),
    faction,
  )
  return { state: next, continue: overflowThen(next, faction, then) }
}

// --- Blight Purge --------------------------------------------------------------------------------

/** What Blight Purge pays for each Blight Trophy. */
export const PURGE_POWER = 2

const blightTrophies = (state: GameState, faction: FactionId): readonly FigureId[] =>
  blightIn(state.figures, Location.trophies(faction))

/** Blight Purge's Power, for each of `factions`. */
function purgePower(state: GameState, factions: readonly FactionId[]): GameState {
  return factions.reduce((next, f) => {
    const n = blightTrophies(state, f).length
    if (n === 0) return said(next, `Blight Purge: ${f} has no Blight Trophies`)
    return said(
      { ...next, power: { ...next.power, [f]: (next.power[f] ?? 0) + n * PURGE_POWER } },
      `Blight Purge: ${f} gained ${n * PURGE_POWER} Power for ${count(n, 'Blight Trophy', 'Blight Trophies')}`,
    )
  }, state)
}

/** Its Crisis, for every player. */
export const purgeCrisis = (state: GameState): GameState => purgePower(state, state.initiativeOrder)

/** When Secured: the securer's Power, and then their Rivals' Blight Trophies to the supply. */
export function purgeSecured(state: GameState, faction: FactionId): GameState {
  const paid = purgePower(state, [faction])
  const lost = state.initiativeOrder.filter((f) => f !== faction && blightTrophies(state, f).length > 0)
  if (lost.length === 0) return paid
  let { figures } = paid
  for (const id of lost.flatMap((f) => blightTrophies(state, f))) figures = move(figures, id, Location.reserve('blights'))
  const told = lost.map((f) => `${blightTrophies(state, f).length} of ${f}'s`).join(', ')
  return said({ ...paid, figures }, `Blight Purge: Blight Trophies returned to the supply, ${told}`)
}

// --- Blight Panic: its Crisis --------------------------------------------------------------------

const LOYAL_BUILDINGS = ['City', 'Starport']

/** The systems with Blight where a player has a building or their Flagship. */
const panicked = (state: GameState, faction: FactionId): readonly SystemId[] =>
  state.board.systems.filter(
    (s) =>
      blightIn(state.figures, Location.system(s)).length > 0 &&
      (flagshipSystem(state, faction) === s ||
        contentsOf(state.figures, Location.system(s)).some((id) => {
          const f = parseFigureId(id)
          return f.color === faction && LOYAL_BUILDINGS.includes(f.piece)
        })),
  )

const agentsOn = (state: GameState, faction: FactionId, slot: number): readonly FigureId[] =>
  contentsOf(state.figures, Location.court(slot)).filter((id) => parseFigureId(id).color === faction)

const Panic = (factions: readonly FactionId[], then: Action): Action => ({ type: 'campaign/panic', factions, then })

/** Blight Panic's Crisis, from the first in turn order. */
export const panicCrisis = (state: GameState, then: Action): Continue => C.then(Panic(state.initiativeOrder, then))

/** The next player's part: what they owe, and then the agents. */
function performPanic(state: GameState, action: Action): RuleResult {
  const [faction, ...rest] = action['factions'] as readonly FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }
  const next = Panic(rest, then)
  const systems = panicked(state, faction)
  const owed = systems.reduce((n, s) => n + blightIn(state.figures, Location.system(s)).length, 0)
  if (owed === 0) {
    return { state: said(state, `Blight Panic: ${faction} has no building or Flagship with Blight`), continue: C.then(next) }
  }
  const marked = markStep(state, systems)
  const held = slotsInCourt(state).reduce((n, slot) => n + agentsOn(state, faction, slot).length, 0)
  if (held === 0) {
    return { state: said(marked, `Blight Panic: ${faction} has no agents in the Court to return`), continue: C.then(next) }
  }
  return panicAsk(marked, faction, Math.min(owed, held), next)
}

/**
 * Which agent comes back, asked for one at a time while it is a choice: not when every one of them
 * must, or all are on one card.
 */
function panicAsk(state: GameState, faction: FactionId, left: number, then: Action): RuleResult {
  const slots = slotsInCourt(state).filter((slot) => agentsOn(state, faction, slot).length > 0)
  const all = slots.flatMap((slot) => agentsOn(state, faction, slot))
  if (slots.length === 1 || all.length <= left) return { state: panicReturn(state, faction, all.slice(0, left)), continue: C.then(then) }
  const options: Action[] = slots.map((slot) => ({
    type: 'campaign/panic-return',
    faction,
    slot,
    left,
    then,
    label: `Return an agent from ${cardOn(state, slot)}`,
  }))
  return { state, continue: C.ask(faction, options, `Blight Panic: return ${count(left, 'agent')} from the Court`) }
}

const cardOn = (state: GameState, slot: number): string => {
  const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
  return card === undefined ? 'the Court' : courtCard(card).name
}

/** The agents go to their player's supply. */
function panicReturn(state: GameState, faction: FactionId, agents: readonly FigureId[]): GameState {
  const from = slotsInCourt(state).flatMap((slot) => {
    const n = agentsOn(state, faction, slot).filter((id) => agents.includes(id)).length
    return n === 0 ? [] : [`${n} from ${cardOn(state, slot)}`]
  })
  let { figures } = state
  for (const id of agents) figures = move(figures, id, Location.reserve(faction))
  return said({ ...state, figures }, `Blight Panic: ${faction} returned ${count(agents.length, 'agent')}, ${from.join(' and ')}`)
}

function performPanicReturn(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const left = action['left'] as number
  const then = action['then'] as Action
  const agent = agentsOn(state, faction, slot)[0]
  if (agent === undefined) throw new Error(`${faction} has no agent on Court slot ${slot} to return`)
  const next = panicReturn(state, faction, [agent])
  return left > 1 ? panicAsk(next, faction, left - 1, then) : { state: next, continue: C.then(then) }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/reap':
      return performReap(state, action)
    case 'campaign/reap-gain':
      return reaped(
        state,
        action['faction'] as FactionId,
        action['system'] as SystemId,
        action['resource'] as Resource,
        action['then'] as Action,
      )
    case 'campaign/panic':
      return performPanic(state, action)
    case 'campaign/panic-return':
      return performPanicReturn(state, action)
    default:
      return undefined
  }
}
