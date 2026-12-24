/**
 * The cards the Partisan's Act II Resolution card (`f06-18`) carries into Act III, with the
 * objective complete (docs/30 section 5.2).
 *
 *   - **Guilds Decry Terror** (edict 75, `f06-19`): if Diplomatic Fiasco is not in the Court,
 *     search the Court deck for it, attach it to the Imperial Council and flip the Council to In
 *     Session. The errata adds: then shuffle the Court deck.
 *   - **Terror Strike** (Vox, printed twice, `f06-20` and `f06-21`). Crisis: destroy every damaged
 *     piece at the planets of each type any player is Outraged in, then shuffle the card into the
 *     Court deck. When Secured: the same, but for the securer's own pieces.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **In the Court** is in any slot of the row or attached to any card in it. The Partisan's
 *     edict takes the Advocate's printing of the card (`f04-10`) as readily as the campaign Court's
 *     own.
 *   - **With no Diplomatic Fiasco in the Court or the deck**, the edict does nothing, and the
 *     Council stays as it is (docs/30 section 5.3, ruling 7).
 *   - **A card already attached to the Council stays**, and Diplomatic Fiasco is attached as well
 *     (the FAQ). Its Crisis, and what follows its being secured with the Council, are in
 *     `court.ts`.
 *   - **A Council secured this round and flipped back** does not resolve, as with Council Intrigue
 *     (`performRoundEnd`, `events.ts`).
 *   - **Pieces** are everything that can be damaged: ships, cities, starports and Blight, of the
 *     players, the Empire and the Free Cities, the Banners, and the Upgrades and Armor of a
 *     Flagship at such a planet (the FAQ). A gate has no type.
 *   - **Nobody destroys them** (the FAQ): there are no Trophies and no Outrage, and nothing is
 *     ransacked. Each goes home, as a piece a Blight Crisis destroys does.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  RESOURCES,
  TERROR_STRIKE,
  attachedCards,
  colorWord,
  contentsOf,
  courtCard,
  courtSlots,
  destroyedHome,
  isOutraged,
  move,
  parseFigureId,
  planetResource,
  register,
  rulesOf,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { list } from './effects.js'
import { boardPieces, flagshipSystem, slotLabel } from './flagship.js'
import { shuffleDeck } from './liaisons.js'
import { withCampaignState } from './state.js'
import { markStep } from './steps.js'

/** The edict, by its card. */
export const GUILDS_DECRY_TERROR = 'f06-19'

/** Diplomatic Fiasco, the campaign Court's. The Advocate's, `f04-10`, is a printing of it. */
export const DIPLOMATIC_FIASCO = 'cc13'

/** The Imperial Council's slot. `court.ts` names it too, and imports this file. */
const COUNCIL = 0

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const isFiasco = (card: string): boolean => rulesOf(card) === DIPLOMATIC_FIASCO

/** The Diplomatic Fiasco attached to the card in a Court slot, if one is. */
export const fiascoAttachedAt = (state: Pick<GameState, 'courtCards'>, slot: number): string | undefined =>
  attachedCards(state, slot).find(isFiasco)

// --- Guilds Decry Terror -------------------------------------------------------------------------

function performDecry(state: GameState, action: Action): RuleResult {
  return { state: decried(state), continue: C.then(action['then'] as Action) }
}

function decried(state: GameState): GameState {
  const row = [COUNCIL, ...courtSlots(state.factions.length)]
  const inCourt = row.some((slot) => [...contentsOf(state.courtCards, CourtPile.slot(slot)), ...attachedCards(state, slot)].some(isFiasco))
  if (inCourt) return said(state, 'Guilds Decry Terror: Diplomatic Fiasco is in the Court, so nothing happens')
  const fiasco = contentsOf(state.courtCards, CourtPile.deck()).find(isFiasco)
  if (fiasco === undefined) {
    return said(state, 'Guilds Decry Terror: Diplomatic Fiasco is not in the Court deck, so nothing happens')
  }
  const pile = CourtPile.attached(COUNCIL)
  const held = state.courtCards.contents.has(pile) ? state.courtCards : register(state.courtCards, pile)
  const attached = said(
    { ...state, courtCards: move(held, fiasco, pile) },
    'Guilds Decry Terror: Diplomatic Fiasco was found in the Court deck and attached to the Imperial Council, which is in session',
    'Guilds Decry Terror: the Court deck was shuffled',
  )
  return withCampaignState(shuffleDeck(attached), { council: 'in session' })
}

// --- Terror Strike -------------------------------------------------------------------------------

/** The types any player is Outraged in. */
const outragedTypes = (state: GameState): Resource[] =>
  RESOURCES.filter((r) => state.factions.some((f) => isOutraged(state, f, r)))

interface Doomed {
  readonly id: FigureId
  readonly name: string
  readonly system: SystemId
}

/**
 * The damaged pieces at the planets of those types, in board order. `but` is whose are spared: the
 * securer's, "Rivals'" in the card's words, where nobody's are in the Crisis.
 */
function doomedAt(state: GameState, types: readonly Resource[], but: FactionId | undefined): Doomed[] {
  const struck = state.board.systems.filter((s) => {
    const type = planetResource(state, s)
    return type !== undefined && types.includes(type)
  })
  return struck.flatMap((system) => [
    ...contentsOf(state.figures, Location.system(system))
      .filter((id) => state.damaged.includes(id) && parseFigureId(id).color !== but)
      .map((id) => ({ id, name: nameOf(id), system })),
    ...state.factions
      .filter((f) => f !== but && flagshipSystem(state, f) === system)
      .flatMap((f) =>
        boardPieces(state, f)
          .filter((p) => p.damaged)
          .map((p) => ({ id: p.id, name: `${f}'s ${slotLabel(p.slot, p.row)}`, system })),
      ),
  ])
}

/** "2 red ships, blue city": each kind once, with how many. */
function tally(pieces: readonly Doomed[]): string {
  return [...new Set(pieces.map(({ name }) => name))]
    .map((name) => {
      const n = pieces.filter((other) => other.name === name).length
      if (n === 1) return name
      return `${n} ${name.endsWith('city') ? `${name.slice(0, -1)}ies` : name === 'Blight' ? name : `${name}s`}`
    })
    .join(', ')
}

/** "red ship", "Imperial ship", "Free city", "Blight". */
const nameOf = (id: FigureId): string => {
  const { color, piece } = parseFigureId(id)
  return color === 'blights' ? piece : `${colorWord(color)} ${piece.toLowerCase()}`
}

/**
 * What Terror Strike does, but for its own way back into the deck. `uncovered` is the players a
 * city came back to, who have their slots to see to.
 */
export function terrorStrikes(
  state: GameState,
  securer?: FactionId,
): { readonly state: GameState; readonly uncovered: readonly FactionId[] } {
  const types = outragedTypes(state)
  if (types.length === 0) return { state: said(state, 'Terror Strike: no player has Outrage, so nothing is destroyed'), uncovered: [] }
  const doomed = doomedAt(state, types, securer)
  const where = `${list(types)} planets`
  if (doomed.length === 0) {
    const but = securer === undefined ? '' : ` but ${securer}'s own`
    return { state: said(state, `Terror Strike: no damaged piece${but} at the ${where} to destroy`), uncovered: [] }
  }
  const gone = doomed.map(({ id }) => id)
  let { figures } = state
  for (const id of gone) figures = move(figures, id, destroyedHome(state, id))
  const bySystem = [...new Set(doomed.map(({ system }) => system))].map(
    (s) => `${tally(doomed.filter(({ system }) => system === s))} in ${s}`,
  )
  const next = markStep(
    said(
      {
        ...state,
        figures,
        damaged: state.damaged.filter((id) => !gone.includes(id)),
        unslotted: state.unslotted.filter((id) => !gone.includes(id)),
      },
      `Terror Strike: at the ${where}, destroyed ${bySystem.join('; ')}`,
    ),
    [...new Set(doomed.map(({ system }) => system))],
  )
  return {
    state: next,
    uncovered: state.factions.filter((f) =>
      gone.map((id) => parseFigureId(id)).some(({ color, piece }) => color === f && piece === 'City'),
    ),
  }
}

/** "Shuffle this into the Court deck", from wherever in the Court or the discard it is. */
export function terrorIntoDeck(state: GameState, card: string): GameState {
  if (rulesOf(card) !== TERROR_STRIKE) throw new Error(`${card} is not Terror Strike`)
  return said(
    shuffleDeck({ ...state, courtCards: move(state.courtCards, card, CourtPile.deck()) }),
    `${courtCard(card).name} was shuffled into the Court deck`,
  )
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  return action.type === 'campaign/guilds-decry-terror' ? performDecry(state, action) : undefined
}
