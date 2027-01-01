/**
 * What the Crises would do to whom as the board stands, for the table the Crisis button opens
 * (`components/CrisisTable.tsx`) and for a system's tip (docs/10 section 2cc).
 *
 * The engine plays the Crises forward on a copy of the game (`packages/campaign/src/events.ts`),
 * and a step is the difference it made to each side. So no card's Crisis is written a second time
 * here, and nothing here decides anything.
 *
 * What is not certain is found the same way. The dice are played each way they can fall, and a
 * player's choice by each answer to it (`MOST_ANSWERS`). What comes out the same every time is what
 * will happen. What turns on the dice says which, and what turns on the choice is left out, with
 * who chooses.
 *
 * It tells nothing that the table cannot see. The copy has a Court deck of its own order
 * (`unseen`), so nothing in it is from the card that will be drawn when one leaves the Court, and a
 * Crisis that turns on something else hidden is told by its rule (`HIDDEN`).
 */

import {
  CAMPAIGN_MODULE,
  EVENT_CONTINUE,
  boardPieceLabel,
  campaignState,
  favorsOf,
  golemsHeld,
  isAwake,
  leagueHolder,
  leagueTokens,
  standing,
  withCampaignState,
} from '@arcs/campaign'
import type { EventStep } from '@arcs/campaign'
import {
  CardLocation,
  Continue as C,
  CourtPile,
  Location,
  PLANET_EATER_LOOSE,
  PLOT_TO_KIDNAP,
  RESOURCES,
  advance,
  contentsOf,
  courtCard,
  isResourceToken,
  outragedResources,
  parseFigureId,
  parseResourceToken,
  rulesOf,
  securedCards,
  slotOwner,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState, RuleRegistry, SystemId } from '@arcs/engine'

import { CRISIS_RULE } from './event-step.js'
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

export interface CrisisRow {
  /** Blight on the map, a card that a player holds, or a Vox card in the Court. */
  readonly kind: 'blight' | 'fate' | 'court'
  /** The system of a Blight Crisis, or the card. */
  readonly id: string
  readonly name: string
  /** A Blight Crisis's hits, before the Imperial ships take any. */
  readonly hits?: number
  /** What it does to each side, and under `table` what it does to none of them. */
  readonly effects: Readonly<Partial<Record<string, readonly Effect[]>>>
  /** Who chooses something in it, or may prevent it. */
  readonly chooses: readonly FactionId[]
  readonly prevents: readonly FactionId[]
  /** The card's rule, in place of effects the dice or something hidden decides. */
  readonly rule?: string
}

export interface CrisisForecast {
  readonly rows: readonly CrisisRow[]
  /** What each side has come to. "2+" is two at the least, and more by the dice or a choice. */
  readonly total: Readonly<Partial<Record<string, readonly Effect[]>>>
  /** The systems with a Blight Crisis, for the map to mark. */
  readonly systems: readonly SystemId[]
}

/** Not a side: what a Crisis does to the map, the ambitions or the Council. */
export const TABLE = 'table'

/**
 * The Crises told by their rule, whatever they would do. Planet-Eater Loose rolls the event die
 * again, which the copy would roll as the game is going to, and Plot to Kidnap takes cards from
 * hands that nobody else sees.
 */
const HIDDEN: readonly string[] = [PLANET_EATER_LOOSE, PLOT_TO_KIDNAP]

// --- the difference a step made ------------------------------------------------------------------

/** The differences, by who and what: `#` is the number, which `{s}` and `{y}` follow. */
type Changes = ReadonlyMap<string, number>

const KEY = '\n'
const keyOf = (who: string, what: string): string => who + KEY + what
const whoOf = (key: string): string => key.slice(0, key.indexOf(KEY))
const whatOf = (key: string): string => key.slice(key.indexOf(KEY) + 1)

/** `n` of `what`, in words, with a "+" after the number where there may be `more`. */
function worded(what: string, n: number, more = false): Effect {
  const one = n === 1 && !more
  const number = `${n}${more ? '+' : ''}`
  const says = what
    .replace('#', number)
    .replace('{s}', one ? '' : 's')
    .replace('{y}', one ? 'y' : 'ies')
  const piece = Object.keys(PIECE).find((p) => what.startsWith(`# ${PIECE[p]!} `))
  return piece === undefined ? { says } : { says, piece, brief: what.replace(`# ${PIECE[piece]!}`, number) }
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

/** The resources a player has in their slots and on the Merchant League, by type. */
function resourcesOf(state: GameState, faction: FactionId): Map<string, number> {
  const held = new Map<string, number>()
  const add = (token: string): void => {
    if (!isResourceToken(token)) return
    const { resource } = parseResourceToken(token)
    held.set(resource, (held.get(resource) ?? 0) + 1)
  }
  for (const [token, at] of state.resources.at) if (slotOwner(at) === faction) add(token)
  if (leagueHolder(state) === faction) leagueTokens(state).forEach(add)
  return held
}

const without = (a: readonly string[], b: readonly string[]): readonly string[] => a.filter((x) => !b.includes(x))

/** What is different in `after`, which the Crises made of `before`. */
function changes(before: GameState, after: GameState): Changes {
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
    count(f, 'Trophies', pile(before, Location.trophies(f)), pile(after, Location.trophies(f)))
    count(f, 'Captives', pile(before, Location.captives(f)), pile(after, Location.captives(f)))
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

// --- the Crises, played forward ------------------------------------------------------------------

/** Where the copy stops: what the Crises go on to, answered by a question with nothing to answer. */
const END: Action = { type: 'forecast/end' }
const FORECAST = 'forecast'

let rules: RuleRegistry | undefined
const registry = (): RuleRegistry =>
  (rules ??= gameRegistry().register({
    id: FORECAST,
    perform: (state, action) =>
      action.type === END.type ? { state, continue: C.ask(state.factions[0]!, []) } : unhandled(state),
  }))

/** One way the dice fall. */
interface Dice {
  readonly cluster: number
  readonly symbol: (typeof SYMBOLS)[number]
}
const SYMBOLS = ['Arrow', 'Crescent', 'Hex'] as const
const DICE: readonly Dice[] = [1, 2, 3, 4, 5, 6].flatMap((cluster) => SYMBOLS.map((symbol) => ({ cluster, symbol })))

interface Played {
  readonly step: Extract<EventStep, { kind: 'blight' | 'fate' | 'court' }>
  readonly changes: Changes
  readonly chooses: readonly FactionId[]
}

interface Run {
  readonly steps: readonly Played[]
  readonly total: Changes
  /** Who may prevent the Blight Crises in which systems, with Blight Society. */
  readonly prevents: ReadonlyMap<SystemId, FactionId>
  /** The most answers that any choice in it had. */
  readonly answers: number
}

/**
 * The way on from a step, in two: what is left of it, and then the next. A city back from a Flagship
 * covers a slot, which its player sees to before the next Crisis, and what they discard is this one's.
 */
function split(go: Action): { readonly settled: Action; readonly next: Action } {
  const then = go['then'] as Action
  if (then.type !== 'action/overflow-check') return { settled: { ...go, then: END }, next: then }
  const inner = split(then)
  return { settled: { ...go, then: inner.settled }, next: inner.next }
}

/**
 * What may be answered. A player seeing to their slots is done as soon as they may be, and else
 * discards: which resource is theirs to choose, as an answer to a Crisis is.
 */
function answers(actions: readonly Action[]): readonly Action[] {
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
function unseen(state: GameState): GameState {
  const deck = CourtPile.deck()
  const guild = (card: string): boolean => courtCard(card).kind === 'guild'
  const cards = [...contentsOf(state.courtCards, deck)].sort()
  const contents = new Map(state.courtCards.contents)
  contents.set(deck, [...cards.filter(guild), ...cards.filter((card) => !guild(card))])
  return { ...state, courtCards: { ...state.courtCards, contents } }
}

/** The Crises from `from` to their end, with the dice as given and the `nth` answer to each choice. */
function play(from: GameState, { cluster, symbol }: Dice, nth: number): Run {
  const roller = from.initiativeOrder[0]!
  const start: GameState = withCampaignState(
    { ...unseen(from), ruleChain: [FORECAST, ...from.ruleChain] },
    { step: undefined, lastEvent: { chapter: from.chapter, round: from.round, roller, outcome: 'crises', cluster, symbol } },
  )
  const steps: Played[] = []
  const prevents = new Map<SystemId, FactionId>()
  let chooses: FactionId[] = []
  let most = 1
  /** The game as the step under way found it. */
  let before = start
  let at = advance(start, { type: 'campaign/crises', then: END }, registry())
  /** Each question in turn, to a stop or to the end, and never for ever. */
  for (let asked = 0; asked < 1000; asked++) {
    const c = at.continue
    if (c.kind !== 'ask' || c.actions.length === 0) break
    const go = c.actions.find((a) => a.type === EVENT_CONTINUE)
    if (go === undefined) {
      const pass = c.actions[c.actions.length - 1]!
      if (pass.type === 'campaign/blight-prevent') {
        for (const s of pass['spared'] as readonly SystemId[]) prevents.set(s, c.faction)
        at = advance(at.state, pass, registry())
        continue
      }
      const open = answers(c.actions)
      if (open.length > 1 && !chooses.includes(c.faction)) chooses = [...chooses, c.faction]
      most = Math.max(most, open.length)
      at = advance(at.state, open[nth % open.length]!, registry())
      continue
    }
    const step = campaignState(at.state).step
    if (step?.kind !== 'blight' && step?.kind !== 'fate' && step?.kind !== 'court') break
    const { settled, next } = split(go)
    const done = advance(at.state, settled, registry()).state
    const hidden = step.kind !== 'blight' && HIDDEN.includes(rulesOf(step.card))
    steps.push(hidden ? { step, changes: new Map(), chooses: [] } : { step, changes: changes(before, done), chooses })
    chooses = []
    // What a hidden Crisis did is not told, so what follows goes on from before it.
    if (!hidden) before = done
    at = advance(before, next, registry())
  }
  return { steps, total: changes(start, before), prevents, answers: most }
}

// --- what is certain, and what is not ------------------------------------------------------------

/** The dice that bring something about, in words, or undefined where a few words will not do. */
function when(dice: readonly Dice[]): string | undefined {
  const clusters = [...new Set(dice.map((d) => d.cluster))]
  const symbols = SYMBOLS.filter((s) => dice.some((d) => d.symbol === s))
  const either = (all: readonly (string | number)[]): string =>
    all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} or ${all[all.length - 1]}`
  if (dice.length !== clusters.length * symbols.length) return undefined
  if (clusters.length === 6) return either(symbols)
  return symbols.length === 3 ? `cluster ${either(clusters)}` : undefined
}

/** As many falls of the dice as a row has room to tell apart. */
const MOST = 4

/**
 * One step, from every run of it: `runs` by the dice, and in each the same choices made two ways.
 * Undefined where what the dice change cannot be told in a few words.
 */
function effectsOf(runs: readonly (readonly Changes[])[]): Map<string, Effect[]> | undefined {
  /** The dice that bring each difference about, by whom it is to and what it is, with its number. */
  const found = new Map<string, Map<number, Dice[]>>()
  runs.forEach((ways, i) => {
    const [first, ...rest] = ways
    for (const [key, n] of first!) {
      if (rest.some((way) => way.get(key) !== n)) continue
      const by = found.get(key) ?? new Map<number, Dice[]>()
      by.set(n, [...(by.get(n) ?? []), DICE[i]!])
      found.set(key, by)
    }
  })
  const out = new Map<string, Effect[]>()
  const told = new Set<string>()
  for (const [key, by] of found) {
    for (const [n, dice] of by) {
      const what = worded(whatOf(key), n)
      const on = dice.length === runs.length ? undefined : when(dice)
      if (dice.length < runs.length) {
        if (on === undefined) return undefined
        told.add(on)
      }
      out.set(whoOf(key), [...(out.get(whoOf(key)) ?? []), on === undefined ? what : { ...what, on }])
    }
  }
  return told.size > MOST ? undefined : out
}

/** What every run comes to: the same in all of them, or the least of them and more. */
function totalOf(runs: readonly Changes[]): Map<string, Effect[]> {
  const out = new Map<string, Effect[]>()
  for (const key of new Set(runs.flatMap((r) => [...r.keys()]))) {
    const counts = runs.map((r) => r.get(key) ?? 0)
    const least = Math.min(...counts)
    if (least === 0) continue
    out.set(whoOf(key), [...(out.get(whoOf(key)) ?? []), worded(whatOf(key), least, counts.some((n) => n > least))])
  }
  return out
}

/** As many answers to a choice as are played, so that a long list of ships is not gone through. */
const MOST_ANSWERS = 8

/** The first way the Crises may go, for the Blight's the only way. The same game is played once. */
const firsts = new WeakMap<GameState, Run | undefined>()
function firstOf(state: GameState): Run | undefined {
  if (!firsts.has(state)) {
    firsts.set(state, undefined)
    try {
      firsts.set(state, play(state, DICE[0]!, 0))
    } catch (error) {
      // The map's tip asks for this at a hover. A game with no forecast can still be played.
      console.error('No forecast of the Crises', error)
    }
  }
  return firsts.get(state)
}

/** The Blight Crisis in `system` as the board stands, for its tip: the hits, and what they do. */
export function blightCrisisIn(state: GameState, system: SystemId): Pick<CrisisRow, 'hits' | 'effects'> | undefined {
  if (!canForecast(state)) return undefined
  const found = firstOf(state)?.steps.find(({ step }) => step.kind === 'blight' && step.system === system)
  if (found?.step.kind !== 'blight') return undefined
  return { hits: found.step.hits, effects: Object.fromEntries(effectsOf([[found.changes]]) ?? []) }
}

/** Whether there are Crises to tell of: in a campaign, and not while an event is being resolved. */
export const canForecast = (state: GameState): boolean =>
  state.ruleChain.includes(CAMPAIGN_MODULE) &&
  !state.isOver &&
  campaignState(state).step === undefined &&
  firstOf(state) !== undefined

const known = new WeakMap<GameState, CrisisForecast>()

/** The Crises as the board stands. The same game is worked out once. */
export function crisisForecast(state: GameState): CrisisForecast {
  const done = known.get(state)
  if (done !== undefined) return done

  // A Blight Crisis turns on no die, so with no card's to follow one run is every run.
  const first = firstOf(state)
  if (first === undefined) return { rows: [], total: {}, systems: [] }
  const cards = first.steps.some(({ step }) => step.kind !== 'blight')
  const byDice = (cards ? DICE : DICE.slice(0, 1)).map((dice, i) => {
    const run = i === 0 ? first : play(state, dice, 0)
    const others = Math.min(run.answers, MOST_ANSWERS) - 1
    return [run, ...Array.from({ length: others }, (_, n) => play(state, dice, n + 1))]
  })

  const rows = first.steps.map(({ step }, i): CrisisRow => {
    const ways = byDice.map((runs) => runs.map((run) => run.steps[i]?.changes ?? new Map<string, number>()))
    const chooses = [...new Set(byDice.flatMap((runs) => runs.flatMap((run) => run.steps[i]?.chooses ?? [])))]
    if (step.kind === 'blight') {
      const may = first.prevents.get(step.system)
      const effects = Object.fromEntries(effectsOf(ways) ?? [])
      const prevents = may === undefined ? [] : [may]
      return { kind: 'blight', id: step.system, name: step.system, hits: step.hits, effects, chooses, prevents }
    }
    const name = courtCard(step.card).name
    const effects = HIDDEN.includes(rulesOf(step.card)) ? undefined : effectsOf(ways)
    const row = { kind: step.kind, id: step.card, name, chooses, prevents: [] }
    if (effects !== undefined) return { ...row, effects: Object.fromEntries(effects) }
    return { ...row, effects: {}, rule: CRISIS_RULE[step.card] ?? CRISIS_RULE[rulesOf(step.card)] ?? '' }
  })
  const forecast: CrisisForecast = {
    rows,
    total: Object.fromEntries(totalOf(byDice.flat().map((run) => run.total))),
    systems: rows.filter((r) => r.hits !== undefined).map((r) => r.id),
  }
  known.set(state, forecast)
  return forecast
}
