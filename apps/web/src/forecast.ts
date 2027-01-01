/**
 * What the tables of the Crises and of the Edicts share (docs/10 sections 2cc and 2cd): a copy of
 * the game to play them forward on, and the difference a step made to each side, in words.
 *
 * `crisis-forecast.ts` and `edict-forecast.ts` are the two, and `components/ForecastTable.tsx` is
 * how both are shown.
 */

import {
  boardPieceLabel,
  campaignState,
  favorsOf,
  frozenOf,
  golemsHeld,
  isAwake,
  standing,
} from '@arcs/campaign'
import {
  CardLocation,
  Continue as C,
  CourtPile,
  Location,
  RESOURCES,
  captiveTokens,
  contentsOf,
  courtCard,
  isResourceToken,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  securedCards,
  slotOwner,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleRegistry } from '@arcs/engine'

import { gameRegistry } from './registry.js'

/** What happens to one side, or to the table, and for what fall of the dice. */
export interface Effect {
  /** In words: "2 ships damaged". */
  readonly says: string
  /** For a count of pieces, which kind, and the words beside its art: "2 damaged". */
  readonly piece?: string
  readonly brief?: string
  /** The dice it takes, "Arrow" or "cluster 2". Absent for what happens on any. */
  readonly on?: string
}

/** A row of either table: one Crisis, or one edict. */
export interface ForecastRow {
  readonly kind: string
  readonly id: string
  readonly name: string
  /** A Blight Crisis's hits, before the Imperial ships take any. */
  readonly hits?: number
  /** What it does to each side, and under `table` what it does to none of them. */
  readonly effects: Readonly<Partial<Record<string, readonly Effect[]>>>
  /** Who chooses something in it, may prevent it, or may pass on it. */
  readonly chooses: readonly FactionId[]
  readonly prevents?: readonly FactionId[]
  readonly passes?: readonly FactionId[]
  /** The card's rule, where the effects cannot all be told. */
  readonly rule?: string
}

/** Not a side: what a step does to the map, the ambitions, the Court or the Council. */
export const TABLE = 'table'

// --- the difference a step made ------------------------------------------------------------------

/** The differences, by who and what: `#` is the number, which `{s}` and `{y}` follow. */
export type Changes = ReadonlyMap<string, number>

const KEY = '\n'
export const keyOf = (who: string, what: string): string => who + KEY + what
export const whoOf = (key: string): string => key.slice(0, key.indexOf(KEY))
export const whatOf = (key: string): string => key.slice(key.indexOf(KEY) + 1)

/** `n` of `what`, in words, with a "+" after the number where there may be `more`. */
export function worded(what: string, n: number, more = false): Effect {
  // "2+ damaged", but "−2 Power or more", as the sign has the plus's place.
  const signed = /^[+−]/.test(what)
  const one = n === 1 && (signed || !more)
  const number = `${n}${more && !signed ? '+' : ''}`
  const says = what
    .replace('#', number)
    .replace('{s}', one ? '' : 's')
    .replace('{y}', one ? 'y' : 'ies')
  const piece = Object.keys(PIECE).find((p) => what.startsWith(`# ${PIECE[p]!} `))
  if (piece === undefined) return { says: more && signed ? `${says} or more` : says }
  return { says, piece, brief: what.replace(`# ${PIECE[piece]!}`, number) }
}

/** A piece, for a count of them. */
const PIECE: Readonly<Record<string, string>> = {
  Ship: 'ship{s}',
  City: 'cit{y}',
  Starport: 'starport{s}',
  Agent: 'agent{s}',
  Banner: 'Banner{s}',
  Bunker: 'Bunker{s}',
  Seat: 'Seat{s}',
  Pilgrim: 'Pilgrim{s}',
  Witness: 'Witness{s}',
}

const inPlay = (at: string): boolean => at.startsWith('system:') || at.startsWith('flagship:')
const inCourt = (at: string): boolean => at.startsWith('court:agents:')

/** What became of a piece that is somewhere else, or damaged or repaired where it is. */
function became(piece: string, from: string, to: string, was: boolean, is: boolean): string | undefined {
  if (inPlay(from) && inPlay(to)) {
    if (was !== is) return is ? 'damaged' : 'repaired'
    return from === to ? undefined : 'moved'
  }
  // An agent is on the map on a Rumor, and goes home from there as it does from the Court.
  if (inPlay(from)) return piece === 'Agent' ? 'returned' : 'lost'
  if (inPlay(to)) return 'placed'
  if (from === to) return undefined
  if (inCourt(from)) return inCourt(to) ? 'moved' : to === Location.scrap() ? 'scrapped' : 'returned'
  return to.startsWith('favors:') ? 'given' : undefined
}

/** The cards that hold resources for their holder alone. The Trust is the Empire's, and Captives are counted apart. */
const ON_A_CARD: readonly string[] = ['Merchant League', 'Arsenal Keepers']

/** The resources a player has in their slots and on those cards, by type. */
function resourcesOf(state: GameState, faction: FactionId): Map<string, number> {
  const held = new Map<string, number>()
  const add = (token: string): void => {
    if (!isResourceToken(token)) return
    const { resource } = parseResourceToken(token)
    held.set(resource, (held.get(resource) ?? 0) + 1)
  }
  for (const [token, at] of state.resources.at) if (slotOwner(at) === faction) add(token)
  for (const { token, from } of frozenOf(state, faction)) if (ON_A_CARD.includes(from)) add(token)
  return held
}

export const without = (a: readonly string[], b: readonly string[]): readonly string[] => a.filter((x) => !b.includes(x))

/** What is different in `after`, which the steps played made of `before`. */
export function changes(before: GameState, after: GameState): Changes {
  const out = new Map<string, number>()
  const add = (who: string, what: string, n = 1): void => {
    // Only what says its number has one, so that as much by any of the dice is one thing.
    if (n > 0) out.set(keyOf(who, what), what.includes('#') ? (out.get(keyOf(who, what)) ?? 0) + n : 1)
  }
  const count = (who: string, what: string, was: number, is: number): void => {
    add(who, `+# ${what}`, is - was)
    add(who, `−# ${what}`, was - is)
  }

  const damagedBefore = new Set(before.damaged)
  const damagedAfter = new Set(after.damaged)
  const blighted: string[] = []
  for (const [id, from] of before.figures.at) {
    const to = after.figures.at.get(id) ?? from
    const { color, piece } = parseFigureId(id)
    const how = became(piece, from, to, damagedBefore.has(id), damagedAfter.has(id))
    if (how === undefined) continue
    if (piece === 'Blight') {
      if (how === 'placed') blighted.push(to.slice('system:'.length))
      else add(TABLE, `Blight ${how}`)
      continue
    }
    const name = PIECE[piece]
    if (name === undefined || !sidesOf(before).includes(color)) continue
    // What is on a Flagship's board goes by the slot it is in.
    const slot = boardPieceLabel(before, id)
    add(color, slot === undefined ? `# ${name} ${how}` : `${slot} ${how}`)
  }
  if (blighted.length > 0) add(TABLE, `Blight in ${[...new Set(blighted)].sort().join(', ')}`)

  for (const f of before.factions) {
    const [had, has] = [resourcesOf(before, f), resourcesOf(after, f)]
    for (const r of RESOURCES) count(f, r, had.get(r) ?? 0, has.get(r) ?? 0)
    const [held, holds] = [securedCards(before, f), securedCards(after, f)]
    for (const card of without(held, holds)) add(f, `loses ${courtCard(card).name}`)
    for (const card of without(holds, held)) add(f, `gains ${courtCard(card).name}`)
    for (const r of without(outragedResources(after, f), outragedResources(before, f))) add(f, `${r} Outrage`)
    const pile = (state: GameState, at: string): number => contentsOf(state.figures, at).length
    count(f, 'Troph{y}', pile(before, Location.trophies(f)), pile(after, Location.trophies(f)))
    const captives = (state: GameState): number => pile(state, Location.captives(f)) + captiveTokens(state.resources, f).length
    count(f, 'Captive{s}', captives(before), captives(after))
    count(f, 'Favor{s}', favorsOf(before, f).length, favorsOf(after, f).length)
    count(f, 'Power', before.power[f] ?? 0, after.power[f] ?? 0)
    const hand = CardLocation.hand(f)
    count(f, 'action card{s}', contentsOf(before.cards, hand).length, contentsOf(after.cards, hand).length)
    const awake = (state: GameState): number => golemsHeld(state, f).filter((g) => isAwake(state, g)).length
    add(f, '# Golem{s} awake', awake(after) - awake(before))
    const now = standing(after, f)
    if (now !== undefined && now !== standing(before, f)) add(f, `becomes ${now === 'Outlaw' ? 'an Outlaw' : now}`)
  }
  for (const d of before.declared) {
    if (after.declared.some((x) => x.ambition === d.ambition && x.marker.high === d.marker.high)) continue
    add(TABLE, `${d.ambition} loses its ${d.marker.high}/${d.marker.low} marker`)
  }
  if (campaignState(after).council !== campaignState(before).council) add(TABLE, 'the Council is In Session')
  return new Map([...out].sort(([a], [b]) => rank(a) - rank(b)))
}

/** What is lost is said first, then what is damaged, then the rest as it was found. */
const rank = (key: string): number => (key.endsWith(' lost') ? 0 : key.endsWith(' damaged') ? 1 : 2)

/** Those the table has a column for: the Empire, and the players in the game's order. */
export const sidesOf = (state: Pick<GameState, 'factions'>): readonly ColorId[] => ['empire', ...state.factions]

// --- a copy to play forward ---------------------------------------------------------------------

/** Where the copy stops: what the steps go on to, answered by a question with nothing to answer. */
export const END: Action = { type: 'forecast/end' }
export const FORECAST = 'forecast'

let rules: RuleRegistry | undefined
export const registry = (): RuleRegistry =>
  (rules ??= gameRegistry().register({
    id: FORECAST,
    perform: (state, action) =>
      action.type === END.type ? { state, continue: C.ask(state.factions[0]!, []) } : unhandled(state),
  }))

/**
 * What may be answered. A player seeing to their slots is done as soon as they may be, and else
 * discards: which resource is theirs to choose, as an answer to a card is.
 */
export function answers(actions: readonly Action[]): readonly Action[] {
  const done = actions.find((a) => a.type === 'resources/arrange-done')
  if (done !== undefined) return [done]
  const discards = actions.filter((a) => a.type === 'resources/arrange-discard')
  return discards.length > 0 ? discards : actions
}

/**
 * The game with its Court deck in an order of our own, the Guild cards first. What is in the deck
 * is there for anyone to work out, and its order is not. A Guild card that comes into the Court
 * asks nothing and has no Crisis.
 */
export function unseen(state: GameState): GameState {
  const deck = CourtPile.deck()
  const guild = (card: string): boolean => courtCard(card).kind === 'guild'
  const cards = [...contentsOf(state.courtCards, deck)].sort()
  const contents = new Map(state.courtCards.contents)
  contents.set(deck, [...cards.filter(guild), ...cards.filter((card) => !guild(card))])
  return { ...state, courtCards: { ...state.courtCards, contents } }
}

