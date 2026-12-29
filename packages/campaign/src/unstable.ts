/**
 * The Caretaker's four Unstable cards (f05-08 to f05-11), which its Act I Resolution card adds to
 * the Court deck (docs/27 section 6). One for each Golem, and alike but for their Crises:
 *
 *   - "Scrap this card if the Golem is not in play." It is checked when the card would resolve,
 *     its Crisis or its secure: with its Golem gone the card goes to the scrap instead
 *     (`court.ts`), off the row with its agents home and the slot refilled.
 *   - **Crisis**, which reads who has the Golem: the player with it in a slot, or on the Golem
 *     Hearth they hold (`golemsHeld`).
 *     - Harvester: they discard every resource in their slots. Golems are not resources.
 *     - Seeker: their Loyal ships on planets of the rolled symbol, in any cluster, are placed at
 *       the gate of the rolled cluster. Placed, not moved, by the errata: no move rule fires. A
 *       Flagship is a Loyal ship, and goes with them.
 *     - Protector: every ship not theirs is repaired, the Empire's included. Each other player
 *       with a Flagship repairs one piece of it, their choice, as the Protector Golem does.
 *     - Warrior: their damaged Loyal ships are destroyed, back to their supply. A Flagship is
 *       never damaged, and stays.
 *     The card stays in the Court.
 *   - **When Secured**: "Flip the Golem to Awake and take it. Discard this card." It is taken where
 *     Stone-Speakers takes a Golem: onto the Golem Hearth for its holder, else to an empty slot.
 *     With no slot open the player makes room for it. The base rules then discard the card.
 */

import {
  Continue as C,
  Location,
  TWISTED_PASSAGE,
  UNSTABLE_HARVESTER,
  UNSTABLE_PROTECTOR,
  UNSTABLE_SEEKER,
  UNSTABLE_WARRIOR,
  clusterPlaces,
  contentsOf,
  courtCard,
  destroyedHome,
  heldTokens,
  move,
  overflowThen,
  parseFigureId,
  register,
  slotsOf,
  spendToken,
  system,
  tokenName,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { HEARTH, golemGate, golemName, golemTakenTo, golemToken, golemsHeld, golemsInPlay, setAwake } from './caretaker.js'
import type { GolemKind } from './caretaker.js'
import { COURT_SCRAP, list } from './effects.js'
import { boardPieces, isShiplike, slotLabel } from './flagship.js'
import type { BoardPiece } from './flagship.js'
import { campaignState } from './state.js'
import { markStep } from './steps.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const GOLEM_OF: Readonly<Record<string, GolemKind>> = {
  [UNSTABLE_HARVESTER]: 'harvester',
  [UNSTABLE_SEEKER]: 'seeker',
  [UNSTABLE_PROTECTOR]: 'protector',
  [UNSTABLE_WARRIOR]: 'warrior',
}

/** The Golem an Unstable card names. */
function golemOf(card: string): string {
  const kind = GOLEM_OF[card]
  if (kind === undefined) throw new Error(`${card} is not an Unstable card`)
  return golemToken(kind)
}

/** "Scrap this card if the Golem is not in play." */
export const golemGone = (state: GameState, card: string): boolean => !golemsInPlay(state).includes(golemOf(card))

/** The card to the scrap, from wherever it is: the row, or the discard a secure leaves it in. */
export function scrapUnstable(state: GameState, card: string): GameState {
  const courtCards = state.courtCards.contents.has(COURT_SCRAP) ? state.courtCards : register(state.courtCards, COURT_SCRAP)
  return {
    ...said(state, `${courtCard(card).name} was scrapped, as the ${golemName(golemOf(card))} is not in play`),
    courtCards: move(courtCards, card, COURT_SCRAP),
  }
}

/** The player who has the Golem, in a slot or on the Golem Hearth they hold. */
const holderOf = (state: GameState, golem: string): FactionId | undefined =>
  state.factions.find((f) => golemsHeld(state, f).includes(golem))

/** An Unstable card's Crisis, its Golem in play. `then` is the Crisis's report. */
export function unstableCrisis(state: GameState, card: string, then: Action): RuleResult {
  const golem = golemOf(card)
  const holder = holderOf(state, golem)
  if (holder === undefined) {
    return { state: said(state, `${courtCard(card).name}: no player has the ${golemName(golem)}`), continue: C.then(then) }
  }
  switch (GOLEM_OF[card]!) {
    case 'harvester':
      return { state: harvesterCrisis(state, holder), continue: C.then(then) }
    case 'seeker':
      return { state: seekerCrisis(state, holder), continue: C.then(then) }
    case 'protector':
      return protectorCrisis(state, holder, then)
    case 'warrior':
      return { state: warriorCrisis(state, holder), continue: C.then(then) }
  }
}

const plural = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`

/** Harvester: "The player with the Harvester discards all of their resources." */
function harvesterCrisis(state: GameState, holder: FactionId): GameState {
  const tokens = heldTokens(state.resources, slotsOf(state, holder))
  if (tokens.length === 0) return said(state, `Unstable Harvester: ${holder} has the Harvester Golem, and no resource to discard`)
  const resources = tokens.reduce(spendToken, state.resources)
  return said(
    { ...state, resources },
    `Unstable Harvester: ${holder}, who has the Harvester Golem, discarded ${list(tokens.map(tokenName))}`,
  )
}

/**
 * Seeker: the player with the Seeker places their Loyal ships from planets of the rolled symbol at
 * the gate of the rolled cluster. A cluster out of play has no gate, and nothing moves.
 */
function seekerCrisis(state: GameState, holder: FactionId): GameState {
  const rolled = campaignState(state).lastEvent
  if (rolled === undefined) return said(state, 'Unstable Seeker: no dice have been rolled')
  // The rolled cluster's gate, or the map's center where that has a Passage (`passages.ts`).
  const gate = clusterPlaces(state.board, rolled.cluster).find((s) => system(s).isGate)
  if (gate === undefined) return said(state, `Unstable Seeker: cluster ${rolled.cluster} is not in play, and no ship moves`)
  let figures = state.figures
  const from: SystemId[] = []
  let ships = 0
  let flagship = false
  for (const s of state.board.systems.filter((x) => !system(x).isGate && system(x).symbol === rolled.symbol)) {
    const loyal = contentsOf(figures, Location.system(s)).filter((id) => parseFigureId(id).color === holder && isShiplike(id))
    if (loyal.length === 0) continue
    for (const id of loyal) {
      figures = move(figures, id, Location.system(gate))
      if (parseFigureId(id).piece === 'Flagship') flagship = true
      else ships += 1
    }
    from.push(s)
  }
  if (from.length === 0) {
    return said(state, `Unstable Seeker: ${holder}, who has the Seeker Golem, has no ships on ${rolled.symbol} planets`)
  }
  const what = [...(ships > 0 ? [plural(ships, 'ship')] : []), ...(flagship ? ['their Flagship'] : [])]
  return markStep(
    said(
      { ...state, figures },
      `Unstable Seeker: ${holder}, who has the Seeker Golem, placed ${list(what)} from ${list(from)} at ${gate}, ` +
        `${gate === TWISTED_PASSAGE ? 'in place of ' : ''}the gate of cluster ${rolled.cluster}`,
    ),
    [...from, gate],
  )
}

/** Each color's count, in the order they first appear: "2 red, 1 empire". */
function byColor(ids: readonly FigureId[]): string {
  const colors = ids.map((id) => parseFigureId(id).color)
  return [...new Set(colors)].map((c) => `${colors.filter((x) => x === c).length} ${c}`).join(', ')
}

/** Where a figure on the map stands. */
const systemOf = (state: GameState, id: FigureId): SystemId | undefined => {
  const at = state.figures.at.get(id)
  return at?.startsWith('system:') === true ? at.slice('system:'.length) : undefined
}

/** Protector: "Repair all ships except the ships of the player with the Protector." */
function protectorCrisis(state: GameState, holder: FactionId, then: Action): RuleResult {
  const mended = state.damaged.filter((id) => {
    const f = parseFigureId(id)
    return f.piece === 'Ship' && f.color !== holder && systemOf(state, id) !== undefined
  })
  const systems = [...new Set(mended.map((id) => systemOf(state, id)!))]
  const next = markStep(
    said(
      { ...state, damaged: state.damaged.filter((id) => !mended.includes(id)) },
      mended.length === 0
        ? `Unstable Protector: ${holder} has the Protector Golem, and no other ship was damaged`
        : `Unstable Protector: ${holder} has the Protector Golem, and every other ship was repaired: ${byColor(mended)}`,
    ),
    systems,
  )
  return protectFlagships(next, state.initiativeOrder.filter((f) => f !== holder), then)
}

const repairPiece = (state: GameState, owner: FactionId, p: BoardPiece): GameState =>
  said(
    { ...state, damaged: state.damaged.filter((id) => id !== p.id) },
    `Unstable Protector: ${owner} repaired their Flagship's ${slotLabel(p.slot, p.row)}`,
  )

/**
 * Each of `owners` repairs one damaged piece of their Flagship, in turn, as the Protector Golem
 * repairs a Flagship once (`caretaker.ts`). An owner with one is not asked.
 */
function protectFlagships(state: GameState, owners: readonly FactionId[], then: Action): RuleResult {
  let next = state
  for (const [i, owner] of owners.entries()) {
    const damaged = boardPieces(next, owner).filter((p) => p.damaged)
    if (damaged.length === 0) continue
    if (damaged.length === 1) {
      next = repairPiece(next, owner, damaged[0]!)
      continue
    }
    const options: Action[] = damaged.map((p) => ({
      type: 'campaign/unstable-repair',
      faction: owner,
      figure: p.id,
      rest: owners.slice(i + 1),
      then,
      label: `Repair your ${slotLabel(p.slot, p.row)}`,
    }))
    return { state: next, continue: C.ask(owner, options, 'Unstable Protector: repair one piece of your Flagship') }
  }
  return { state: next, continue: C.then(then) }
}

export function performUnstableRepair(state: GameState, action: Action): RuleResult {
  const owner = action['faction'] as FactionId
  const piece = boardPieces(state, owner).find((p) => p.id === action['figure'] && p.damaged)
  if (piece === undefined) throw new Error(`${owner} has no damaged ${String(action['figure'])} on their Flagship`)
  return protectFlagships(repairPiece(state, owner, piece), action['rest'] as readonly FactionId[], action['then'] as Action)
}

/** Warrior: "Destroy all damaged Loyal ships of the player with the Warrior." */
function warriorCrisis(state: GameState, holder: FactionId): GameState {
  const doomed = state.damaged.filter((id) => {
    const f = parseFigureId(id)
    return f.piece === 'Ship' && f.color === holder && systemOf(state, id) !== undefined
  })
  if (doomed.length === 0) return said(state, `Unstable Warrior: ${holder}, who has the Warrior Golem, has no damaged ship`)
  const systems = [...new Set(doomed.map((id) => systemOf(state, id)!))]
  const figures = doomed.reduce((t, id) => move(t, id, destroyedHome(state, id)), state.figures)
  return markStep(
    said(
      { ...state, figures, damaged: state.damaged.filter((id) => !doomed.includes(id)) },
      `Unstable Warrior: ${holder}, who has the Warrior Golem, lost ${plural(doomed.length, 'damaged ship')} in ${list(systems)}`,
    ),
    systems,
  )
}

/**
 * When Secured: "Flip the Golem to Awake and take it." The securer who has it already flips it.
 * Taken onto the Golem Hearth by its holder, else to an empty slot, as Stone-Speakers takes one.
 * With none open they make room for it before `then`, the card's disposal.
 */
export function unstableSecured(state: GameState, faction: FactionId, card: string, then: Action): RuleResult {
  const name = courtCard(card).name
  const golem = golemOf(card)
  const holder = holderOf(state, golem)
  const woke = setAwake(state, golem, true)
  const goOn = (next: GameState): RuleResult => ({ state: next, continue: overflowThen(next, faction, then) })
  if (holder === faction) return goOn(said(woke, `${name}: ${faction} has the ${golemName(golem)}, and flipped it Awake`))
  const to = golemTakenTo(woke, faction)
  if (to === undefined) {
    return goOn(said(woke, `${name}: the ${golemName(golem)} flipped Awake, and ${faction} has no room to take it`))
  }
  const from = holder ?? (golemGate(state, golem) !== undefined ? 'the map' : undefined)
  return goOn(
    said(
      { ...woke, resources: move(woke.resources, golem, to) },
      `${name}: ${faction} took the Awake ${golemName(golem)}${from === undefined ? '' : ` from ${from}`}` +
        (to === HEARTH ? ', onto the Golem Hearth' : ''),
    ),
  )
}
