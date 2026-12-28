/**
 * The Pathfinder kept for Act III (Fate 9; docs/30 section 7.1), who gathers Pilgrims at the Portal
 * found in Act II (`pathfinder.ts`) and sends them through.
 *
 *   - **Setup** (objective card, `f09-07`): gain Pilgrims. Put a Seek the Portal on top of the
 *     Court deck and tuck the other two under Pilgrims (errata). Roll the event die, and place 1 of
 *     the 6 Pilgrims at each planet of its symbol.
 *   - **Grand ambitions** (`grand-ambitions.ts`): control the Portal, and more Pilgrims on the
 *     objective card than the chapter's number.
 *   - **Pilgrims** (ability, `f09-08`): the tokens are their Loyal pieces. In the Prelude, once a
 *     turn, move each Pilgrim once, into a system they control or their Flagship's. No other
 *     Prelude action comes in between, and the Pilgrims move no other way.
 *   - **Use the Portal** (Move): if they control the Portal, every Pilgrim in its system goes to
 *     the objective card, and a tucked Seek the Portal goes on top of the Court deck.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **The roll is the event die's symbol** and no cluster, so all six go out. The Portal's own
 *     planet is not left out, nor a Broken World, which is a planet still. The die is left showing
 *     what was rolled, for the Twisted Passage (`passages.ts`).
 *   - **To move is one step**, to a system beside the Pilgrim's, as a move of anything is. A lane
 *     or a Passage that makes two systems adjacent for this player does for a Pilgrim too.
 *   - **Once a turn** counts from the first Pilgrim moved. Opening the question and leaving it is
 *     not a use.
 *   - **Use the Portal is one Move action**, wherever a Move is offered: a card's, or Fuel's in the
 *     Prelude. It tests control in the turn. It needs no Pilgrim there, and still brings a Seek the
 *     Portal out. With neither to do it is not offered.
 *   - **Pilgrims are pieces for presence**, and add nothing to control. They are neither ships nor
 *     buildings, so nothing harms them, and there is no battle where they are all a player has
 *     (`onlyPilgrims`). A new Passage takes them from its gate to the Twisted Passage, as it does
 *     every piece there (`gate-wraith.ts`).
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  SEEK_THE_PORTAL,
  contentsOf,
  figureId,
  move,
  moveDestinations,
  parseFigureId,
  pick,
  place,
  register,
  rules,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { onTop } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { flagshipSystem } from './flagship.js'
import { dieShows } from './passages.js'
import { planetsInPlay, portalControlled, portalSystem } from './pathfinder.js'
import { PLANET_SYMBOLS, campaignState } from './state.js'

/** The Pilgrims ability card. */
export const PILGRIMS_ABILITY = 'f09-08'

/** The Pilgrim tokens. The board has 6 planets of each symbol, one for each. */
export const PILGRIMS = 6

/** The Pilgrims on the objective card, in the figures' tracker. */
export const PILGRIMS_DELIVERED = 'campaign:pilgrims-delivered'

/** The Seek the Portal cards tucked under Pilgrims, in the Court cards' tracker. */
export const UNDER_PILGRIMS = 'campaign:under-pilgrims'

/** The two tucked at setup. The first of the three goes on the Court deck then. */
const TUCKED: readonly string[] = ['f09-10', 'f09-11']

/** The mark the first Pilgrim moved leaves in `usedThisTurn`, which the turn's end clears. */
const MOVED = 'pilgrims'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const isPilgrim = (id: FigureId): boolean => parseFigureId(id).piece === 'Pilgrim'

// --- Who has what --------------------------------------------------------------------------------

/** Whether a player has the Pilgrims card: the Pathfinder in Act III, once they have set up. */
export const hasPilgrims = (state: GameState, faction: FactionId): boolean =>
  state.act === 3 && campaignState(state).fates[faction] === 'pathfinder' && state.figures.contents.has(PILGRIMS_DELIVERED)

/** The Pilgrims in a system. None in a game without a Pathfinder in Act III. */
export const pilgrimsAt = (state: Pick<GameState, 'figures'>, s: SystemId): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter(isPilgrim)

/** How many Pilgrims are on the objective card. */
export const pilgrimsDelivered = (state: Pick<GameState, 'figures'>): number =>
  state.figures.contents.has(PILGRIMS_DELIVERED) ? contentsOf(state.figures, PILGRIMS_DELIVERED).length : 0

/** The Seek the Portal cards still tucked under Pilgrims. */
export const seeksTucked = (state: Pick<GameState, 'courtCards'>): readonly string[] =>
  state.courtCards.contents.has(UNDER_PILGRIMS) ? contentsOf(state.courtCards, UNDER_PILGRIMS) : []

/**
 * For the `mayHarm` hook: whether `target` has only Pilgrims in `s`. No hit can fall on a token
 * that is no ship and no building, so there is nothing there to battle, as with the Pacifist's
 * Witnesses.
 */
export function onlyPilgrims(state: GameState, target: ColorId, s: SystemId): boolean {
  const theirs = contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === target)
  return theirs.length > 0 && theirs.every(isPilgrim)
}

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card. It asks nothing. */
function setUpPathfinder(state: GameState, faction: FactionId, then: Action): RuleResult {
  const [symbol, rng] = pick(state.rng, PLANET_SYMBOLS)
  const rolled = { ...dieShows(state, symbol), rng }
  const planets = planetsInPlay(rolled)
    .filter((s) => systemInfo(s).symbol === symbol)
    .slice(0, PILGRIMS)
  let figures = register(rolled.figures, PILGRIMS_DELIVERED)
  planets.forEach((s, i) => {
    figures = place(figures, [figureId(faction, 'Pilgrim', i + 1)], Location.system(s))
  })
  const next: GameState = {
    ...said(
      rolled,
      `${faction} is the Pathfinder: See the Pilgrims Delivered`,
      `${faction} gained Pilgrims, with 2 Seek the Portal cards under it and a third on top of the Court deck`,
      `The event die shows ${symbol}: ${faction} placed a Pilgrim at each ${symbol} planet, ${planets.join(', ')}`,
    ),
    figures,
    courtCards: onTop(register(rolled.courtCards, UNDER_PILGRIMS, { contents: [...TUCKED] }), SEEK_THE_PORTAL, CourtPile.deck()),
  }
  return { state: next, continue: C.then(then) }
}

// --- Pilgrims' Prelude ---------------------------------------------------------------------------

/** Every Pilgrims question, and the way back to it: `moved` are those that have had their move. */
const Pilgrims = (faction: FactionId, moved: readonly FigureId[], then: Action): Action => ({
  type: 'campaign/pilgrims',
  faction,
  moved,
  then,
})

interface PilgrimMove {
  readonly from: SystemId
  readonly to: SystemId
}

/**
 * The moves left: each system with a Pilgrim that has not moved, and each beside it it may enter.
 */
export function pilgrimMoves(state: GameState, faction: FactionId, moved: readonly FigureId[] = []): PilgrimMove[] {
  if (!hasPilgrims(state, faction)) return []
  const flagship = flagshipSystem(state, faction)
  return state.board.systems
    .filter((from) => pilgrimsAt(state, from).some((id) => !moved.includes(id)))
    .flatMap((from) =>
      moveDestinations(state, faction, from)
        .filter((to) => to === flagship || rules(state, faction, to))
        .map((to) => ({ from, to })),
    )
}

/** For the `preludeExtras` hook: Pilgrims' own Prelude action, once a turn. */
export function pilgrimPreludes(state: GameState, faction: FactionId, then: Action): Action[] {
  if (state.usedThisTurn.includes(MOVED) || pilgrimMoves(state, faction).length === 0) return []
  return [{ ...Pilgrims(faction, [], then), label: 'Pilgrims: move each Pilgrim once' }]
}

/** Which goes next, and where. The first may be left, and after it "Done" ends them. */
function askPilgrims(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const moved = action['moved'] as readonly FigureId[]
  const then = action['then'] as Action
  const moves = pilgrimMoves(state, faction, moved)
  if (moves.length === 0) return { state, continue: C.then(then) }
  const out = moved.length === 0 ? 'Cancel' : 'Done moving Pilgrims'
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...moves.map(({ from, to }) => ({
          type: 'campaign/pilgrim-move',
          faction,
          from,
          to,
          moved,
          then,
          label: `Move a Pilgrim ${from} → ${to}`,
        })),
        { type: 'action/skip', faction, then, label: out },
      ],
      'Pilgrims: move each one once, into a system you control or with your Flagship',
    ),
  }
}

function performMove(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['from'] as SystemId
  const to = action['to'] as SystemId
  const moved = action['moved'] as readonly FigureId[]
  if (!pilgrimMoves(state, faction, moved).some((m) => m.from === from && m.to === to)) {
    throw new Error(`${faction} has no Pilgrim to move from ${from} to ${to}`)
  }
  const pilgrim = pilgrimsAt(state, from).find((id) => !moved.includes(id))!
  const next: GameState = {
    ...said(state, `${faction} moved a Pilgrim ${from} → ${to}`),
    figures: move(state.figures, pilgrim, Location.system(to)),
    usedThisTurn: moved.length === 0 ? [...state.usedThisTurn, MOVED] : state.usedThisTurn,
  }
  return { state: next, continue: C.then(Pilgrims(faction, [...moved, pilgrim], action['then'] as Action)) }
}

// --- Use the Portal ------------------------------------------------------------------------------

/**
 * The Portal's system, where a player may use it now: they control it, and it would do something.
 */
export function portalToUse(state: GameState, faction: FactionId): SystemId | undefined {
  const at = portalSystem(state)
  if (at === undefined || !hasPilgrims(state, faction) || !rules(state, faction, at)) return undefined
  return pilgrimsAt(state, at).length > 0 || seeksTucked(state).length > 0 ? at : undefined
}

/** For the `moveExtras` hook: Use the Portal, beside every other move. */
export function portalMoves(state: GameState, faction: FactionId, then: Action): Action[] {
  const at = portalToUse(state, faction)
  if (at === undefined) return []
  const here = pilgrimsAt(state, at).length
  return [
    {
      type: 'campaign/use-portal',
      faction,
      system: at,
      then,
      label: `Use the Portal at ${at}: ${here === 0 ? 'no Pilgrim to deliver' : `deliver ${count(here, 'Pilgrim')}`}`,
    },
  ]
}

function performUsePortal(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const at = action['system'] as SystemId
  if (portalToUse(state, faction) !== at) throw new Error(`${faction} may not use the Portal at ${at} now`)
  const here = pilgrimsAt(state, at)
  let { figures } = state
  for (const id of here) figures = move(figures, id, PILGRIMS_DELIVERED)
  const seek = seeksTucked(state)[0]
  const next: GameState = {
    ...state,
    figures,
    courtCards: seek === undefined ? state.courtCards : onTop(state.courtCards, seek, CourtPile.deck()),
  }
  return {
    state: said(
      next,
      here.length === 0
        ? `${faction} used the Portal at ${at}, with no Pilgrim there`
        : `${faction} used the Portal at ${at}: ${count(here.length, 'Pilgrim')} delivered, ${pilgrimsDelivered(next)} in all`,
      ...(seek === undefined ? [] : ['Seek the Portal went from under Pilgrims to the top of the Court deck']),
    ),
    continue: C.then(action['then'] as Action),
  }
}

// --- the act -------------------------------------------------------------------------------------

/** The Pathfinder in Act III: its setup and its two grand ambitions. */
export const PATHFINDER_ACT_THREE: FateAct = {
  setUp: setUpPathfinder,
  grandAmbitions: [
    { asks: 'Control of the Portal', fulfilled: portalControlled },
    {
      asks: "More Pilgrims delivered than the chapter's number",
      fulfilled: (table) => {
        const n = pilgrimsDelivered(table)
        return { met: n > table.chapter, why: `${count(n, 'Pilgrim')} delivered to the chapter's ${table.chapter}` }
      },
    },
  ],
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/pilgrims':
      return askPilgrims(state, action)
    case 'campaign/pilgrim-move':
      return performMove(state, action)
    case 'campaign/use-portal':
      return performUsePortal(state, action)
    default:
      return undefined
  }
}
