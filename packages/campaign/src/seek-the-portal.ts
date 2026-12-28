/**
 * The cards that turn on the Portal in Act III (docs/30 sections 5.2 and 7.1). Seek the Portal is
 * put on the Court deck by a Pathfinder kept for Act III (`pilgrims.ts`), and the others are
 * carried there by their Act II Resolution card (`f09-04`).
 *
 *   - **Seek the Portal** (Vox, `f09-09` to `f09-11`, one card printed three times). Crisis: each
 *     player, in turn order, must scrap 1 of their ships on the map. When Secured: if you control
 *     the Portal, scrap any number of ships in its system, anyone's, for 2 Power each. Then shuffle
 *     it into the Court deck.
 *   - **Call to Pilgrimage** (Vox, `f09-05`, with the objective completed). Crisis: on an Arrow,
 *     each player, in turn order, must discard 1 Guild card. When Secured: choose a suit of a Guild
 *     card you have, and each Rival, clockwise from you, discards all their Guild cards of it. Then
 *     shuffle it into the Court deck.
 *   - **Portal Seekers** (Guild, `f09-06`, with it failed). As grand ambitions are scored, its
 *     holder fulfills one more if they control the Portal.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **Neither Crisis moves its card**: it stays in the Court, with the agents on it.
 *   - **A ship to scrap in the Crisis** is one the player picks, a damaged one if they like. A
 *     Flagship is not one. A player with none scraps none.
 *   - **Scrapped is out of the game**, for good, and is nobody's harm: no law of harm is asked, and
 *     nobody takes a Trophy.
 *   - **When Secured scraps ships alone**, Imperial ones too: no Flagship and no Blight. Control is
 *     read once, as it is secured, so the securer may scrap the ships that gave it. The card is
 *     shuffled in whether or not they scrap any.
 *   - **A Guild card to discard** is one that is not protected (FAQ), and with none, none is. A
 *     protected card is still one its holder has, so its suit may be the one chosen.
 *   - **Portal Seekers is for any fate's player** (FAQ), one with a final objective too. It is one
 *     more fulfilled, and the grand ambitions pay no more than two (`grand-ambitions.ts`).
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  Location,
  PORTAL_SEEKERS,
  contentsOf,
  courtCard,
  hasGuild,
  isProtected,
  move,
  parseFigureId,
  register,
  rules,
  securedCards,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { shuffledIn } from './liaisons.js'
import { portalControlled, portalSystem } from './pathfinder.js'
import { campaignState } from './state.js'
import type { GrandTest } from './state.js'
import { markStep } from './steps.js'

/** The Power for each ship scrapped at the Portal. */
export const POWER_FOR_A_SHIP = 2

const SEEK = 'Seek the Portal'
const CALL = 'Call to Pilgrimage'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const nameOf = (card: string): string => courtCard(card).name

// --- ships ---------------------------------------------------------------------------------------

/** One of the ships alike in a system: the same color, and fresh or damaged. */
interface ShipKind {
  readonly system: SystemId
  readonly color: ColorId
  readonly damaged: boolean
  readonly figure: FigureId
  readonly count: number
}

/** The ships in a system, one entry for all that are alike. */
function shipsIn(state: GameState, system: SystemId): ShipKind[] {
  const kinds = new Map<string, ShipKind>()
  for (const figure of contentsOf(state.figures, Location.system(system))) {
    const { color, piece } = parseFigureId(figure)
    if (piece !== 'Ship') continue
    const damaged = state.damaged.includes(figure)
    const key = `${color} ${damaged}`
    const alike = kinds.get(key)
    kinds.set(key, alike === undefined ? { system, color, damaged, figure, count: 1 } : { ...alike, count: alike.count + 1 })
  }
  return [...kinds.values()]
}

/** A ship out of the game. */
function scrapped(state: GameState, figure: FigureId): GameState {
  const held = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  return {
    ...state,
    figures: move(held, figure, Location.scrap()),
    damaged: state.damaged.filter((id) => id !== figure),
  }
}

const worn = (damaged: boolean): string => (damaged ? 'damaged' : 'fresh')

// --- Seek the Portal: its Crisis -----------------------------------------------------------------

/** Each of `factions` in turn scraps a ship, and then `then`. */
const SeekNext = (factions: readonly FactionId[], then: Action): Action => ({ type: 'campaign/seek-next', factions, then })

/** "Each player, in turn order, must scrap 1 of their ships on the map." */
export const seekCrisis = (state: GameState, then: Action): RuleResult => ({
  state: said(state, `${SEEK}: each player scraps 1 of their ships on the map`),
  continue: C.then(SeekNext(state.initiativeOrder, then)),
})

function performSeekNext(state: GameState, action: Action): RuleResult {
  const [faction, ...rest] = action['factions'] as readonly FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }
  const theirs = state.board.systems.flatMap((s) => shipsIn(state, s).filter((k) => k.color === faction))
  const options = theirs.map(({ system, damaged, figure }) => ({
    type: 'campaign/seek-scrap',
    faction,
    system,
    damaged,
    figure,
    factions: rest,
    then,
    label: `Scrap a ${worn(damaged)} ship in ${system}`,
  }))
  if (options.length === 0) {
    return { state: said(state, `${SEEK}: ${faction} has no ship on the map to scrap`), continue: C.then(SeekNext(rest, then)) }
  }
  if (options.length === 1) return performSeekScrap(state, options[0]!)
  return { state, continue: C.ask(faction, options, `${SEEK}: scrap 1 of your ships on the map`) }
}

function performSeekScrap(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const figure = action['figure'] as FigureId
  const system = action['system'] as SystemId
  const { color, piece } = parseFigureId(figure)
  if (color !== faction || piece !== 'Ship' || state.figures.at.get(figure) !== Location.system(system)) {
    throw new Error(`${figure} is not a ship of ${faction}'s in ${system}`)
  }
  const told = said(state, `${SEEK}: ${faction} scrapped a ${worn(state.damaged.includes(figure))} ship in ${system}`)
  return {
    state: markStep(scrapped(told, figure), [system]),
    continue: C.then(SeekNext(action['factions'] as readonly FactionId[], action['then'] as Action)),
  }
}

// --- Seek the Portal: When Secured ---------------------------------------------------------------

/** "If you control the Portal token, scrap any number of any ships in its system." */
export function seekSecured(state: GameState, faction: FactionId, card: string, then: Action): RuleResult {
  const at = portalSystem(state)
  if (at === undefined || !rules(state, faction, at)) {
    const why = at === undefined ? 'the Portal is not on the map' : `${faction} does not control the Portal at ${at}`
    return { state: shuffledIn(said(state, `${SEEK}: ${why}, so scraps no ship`), card), continue: C.then(then) }
  }
  return { state, continue: C.then({ type: 'campaign/seek-ships', faction, card, system: at, scrapped: 0, then }) }
}

/** The ships left at the Portal, one of them at a time until the securer is done. */
function performSeekShips(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const system = action['system'] as SystemId
  const n = action['scrapped'] as number
  const then = action['then'] as Action
  const ships = shipsIn(state, system)
  if (ships.length === 0) {
    const told = n === 0 ? said(state, `${SEEK}: no ship is at the Portal`) : state
    return { state: shuffledIn(told, card), continue: C.then(then) }
  }
  const options: Action[] = ships.map(({ color, damaged, figure, count }) => ({
    type: 'campaign/seek-ship',
    faction,
    card,
    system,
    color,
    damaged,
    figure,
    count,
    scrapped: n,
    then,
    label: `Scrap a ${worn(damaged)} ${color === 'empire' ? 'Imperial' : color} ship`,
  }))
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'campaign/seek-done', faction, card, scrapped: n, then, label: n === 0 ? 'Scrap none' : 'Done scrapping' }],
      `${SEEK}: scrap any ships at the Portal in ${system}, for ${POWER_FOR_A_SHIP} Power each`,
    ),
  }
}

function performSeekShip(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const figure = action['figure'] as FigureId
  const system = action['system'] as SystemId
  const { color, piece } = parseFigureId(figure)
  if (piece !== 'Ship' || state.figures.at.get(figure) !== Location.system(system)) {
    throw new Error(`${figure} is not a ship at the Portal in ${system}`)
  }
  const whose = color === faction ? 'of their own ships' : color === 'empire' ? 'Imperial ship' : `${color} ship`
  const gone = scrapped(
    said(
      state,
      `${SEEK}: ${faction} scrapped 1 ${worn(state.damaged.includes(figure))} ${whose} at the Portal and gained ${POWER_FOR_A_SHIP} Power`,
    ),
    figure,
  )
  return {
    state: { ...gone, power: { ...gone.power, [faction]: (gone.power[faction] ?? 0) + POWER_FOR_A_SHIP } },
    continue: C.then({
      type: 'campaign/seek-ships',
      faction,
      card: action['card'],
      system,
      scrapped: (action['scrapped'] as number) + 1,
      then: action['then'],
    }),
  }
}

function performSeekDone(state: GameState, action: Action): RuleResult {
  const none = action['scrapped'] === 0 ? said(state, `${SEEK}: ${action['faction'] as FactionId} scrapped no ship`) : state
  return { state: shuffledIn(none, action['card'] as string), continue: C.then(action['then'] as Action) }
}

// --- Call to Pilgrimage --------------------------------------------------------------------------

const isGuild = (card: string): boolean => courtCard(card).kind === 'guild'

/** The Guild cards a player can be made to discard: all but the protected. */
const discardable = (state: GameState, faction: FactionId): readonly string[] =>
  securedCards(state, faction).filter((card) => isGuild(card) && !isProtected(card))

const discarded = (state: GameState, faction: FactionId, card: string): GameState => ({
  ...said(state, `${CALL}: ${faction} discarded ${nameOf(card)}`),
  courtCards: move(state.courtCards, card, CourtPile.discard()),
})

/** Each of `factions` in turn discards a Guild card, and then `then`. */
const CallNext = (factions: readonly FactionId[], then: Action): Action => ({ type: 'campaign/call-next', factions, then })

/** "If an Arrow was rolled, each player in turn order must discard 1 Guild card." */
export function callCrisis(state: GameState, then: Action): RuleResult {
  const symbol = campaignState(state).lastEvent?.symbol
  if (symbol === undefined) throw new Error(`${CALL} has no rolled symbol`)
  if (symbol !== 'Arrow') {
    return { state: said(state, `${CALL}: a ${symbol} was rolled, so nobody discards a Guild card`), continue: C.then(then) }
  }
  return {
    state: said(state, `${CALL}: an Arrow was rolled, so each player discards a Guild card`),
    continue: C.then(CallNext(state.initiativeOrder, then)),
  }
}

function performCallNext(state: GameState, action: Action): RuleResult {
  const [faction, ...rest] = action['factions'] as readonly FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }
  const open = discardable(state, faction)
  if (open.length === 0) {
    const kept = securedCards(state, faction).some(isGuild) ? 'only protected Guild cards' : 'no Guild card'
    return { state: said(state, `${CALL}: ${faction} has ${kept}, and discards none`), continue: C.then(CallNext(rest, then)) }
  }
  const options = open.map((card) => ({
    type: 'campaign/call-discard',
    faction,
    card,
    factions: rest,
    then,
    label: `Discard ${nameOf(card)}`,
  }))
  if (options.length === 1) return performCallDiscard(state, options[0]!)
  return { state, continue: C.ask(faction, options, `${CALL}: discard 1 of your Guild cards`) }
}

function performCallDiscard(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  if (!discardable(state, faction).includes(card)) throw new Error(`${faction} has no ${card} to discard`)
  return {
    state: discarded(state, faction, card),
    continue: C.then(CallNext(action['factions'] as readonly FactionId[], action['then'] as Action)),
  }
}

/** "Choose a suit of a Guild card you have." With one suit among them there is nothing to ask. */
export function callSecured(state: GameState, faction: FactionId, card: string, then: Action): RuleResult {
  const suits = [...new Set(securedCards(state, faction).filter(isGuild).map((id) => courtCard(id).suit as Resource))]
  if (suits.length === 0) {
    return {
      state: shuffledIn(said(state, `${CALL}: ${faction} has no Guild card, so chooses no suit`), card),
      continue: C.then(then),
    }
  }
  const options = suits.map((resource) => ({
    type: 'campaign/call-suit',
    faction,
    card,
    resource,
    then,
    label: `Rivals discard their ${resource} Guild cards`,
  }))
  if (options.length === 1) return performCallSuit(state, options[0]!)
  return { state, continue: C.ask(faction, options, `${CALL}: choose a suit, and your Rivals discard their Guild cards of it`) }
}

/** "Clockwise from you, each Rival must discard all of their Guild cards of that suit." */
function performCallSuit(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const suit = action['resource'] as Resource
  const at = state.factions.indexOf(faction)
  const rivals = [...state.factions.slice(at + 1), ...state.factions.slice(0, at)]
  let next = said(state, `${CALL}: ${faction} chose ${suit}`)
  for (const rival of rivals) {
    const theirs = discardable(state, rival).filter((card) => courtCard(card).suit === suit)
    for (const card of theirs) next = discarded(next, rival, card)
    if (theirs.length === 0) next = said(next, `${CALL}: ${rival} has no ${suit} Guild card to discard`)
  }
  return { state: shuffledIn(next, action['card'] as string), continue: C.then(action['then'] as Action) }
}

// --- Portal Seekers ------------------------------------------------------------------------------

/** What Portal Seekers asks, as the grand ambitions name it. */
export const SEEKERS_ASK = 'Portal Seekers: control of the Portal'

/** The grand ambition Portal Seekers adds for its holder, tested, or undefined for anyone else. */
export function seekersTest(table: GameState, faction: FactionId): GrandTest | undefined {
  if (table.act !== 3 || !hasGuild(table, faction, PORTAL_SEEKERS)) return undefined
  return { asks: SEEKERS_ASK, ...portalControlled(table, faction) }
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/seek-next':
      return performSeekNext(state, action)
    case 'campaign/seek-scrap':
      return performSeekScrap(state, action)
    case 'campaign/seek-ships':
      return performSeekShips(state, action)
    case 'campaign/seek-ship':
      return performSeekShip(state, action)
    case 'campaign/seek-done':
      return performSeekDone(state, action)
    case 'campaign/call-next':
      return performCallNext(state, action)
    case 'campaign/call-discard':
      return performCallDiscard(state, action)
    case 'campaign/call-suit':
      return performCallSuit(state, action)
    default:
      return undefined
  }
}
