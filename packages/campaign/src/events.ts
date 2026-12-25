/**
 * Event cards, and what a round that saw one sets off (campaign rulebook p12-13 and p18).
 *
 * An Event card is an action card with no suit. It cannot be led, cannot copy, and cannot be
 * discarded to seize; the base rules already pass over any card that is not of the four suits
 * (`isSuitCard`), so all that is built here is what the card *does*:
 *
 *   - Played as a follower, it mirrors the lead: the same suit and the same number of actions,
 *     unless a rival played an Event earlier in the round, when it gives none.
 *   - At the end of a round in which any were played, the player with the initiative rolls the
 *     event dice, and either the Crises or the Edicts resolve. Only one event resolves however
 *     many cards were played.
 *
 * The round's end is not hooked. This module sits ahead of the base turn module, lets it end the
 * round, and puts the event between that and whatever the base rules were about to do next.
 *
 * Before the dice, the player with the initiative may call a Summit (`summit.ts`). In a round the
 * Imperial Council was secured in, the Council's decision replaces the event (`court.ts`).
 *
 * The dice, each Blight Crisis and each Fate Crisis are a stop, which the roller sends on
 * (`steps.ts`). The cards with a Fate Crisis are the Magnate's Merchant League (`magnate.ts`),
 * the Caretaker's Golem Hearth (`caretaker.ts`), the Warden's Claims of Nobility (`warden.ts`) and
 * the kept Caretaker's Librarians (`librarians.ts`).
 */

import {
  CLAIMS_OF_NOBILITY,
  CardLocation,
  CheckSeize,
  GOLEM_HEARTH,
  Continue as C,
  LIBRARIANS,
  Location,
  StartRound,
  TurnModule,
  cardId,
  contentsOf,
  courtCard,
  courtSlots,
  deckFor,
  destroyedHome,
  move,
  moveAll,
  parseFigureId,
  pick,
  roll,
  settleSlots,
  shuffle,
  unhandled,
} from '@arcs/engine'
import type { Action, ColorId, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { faithfulInPlay, scrapped } from './believer.js'
import { hungerTakes, onBlightHunger } from './blight-hunger.js'
import { hearthCrisis } from './caretaker.js'
import { COUNCIL_SLOT } from './court.js'
import { boardPieces, crisisOrder, flagshipSystem, slotLabel } from './flagship.js'
import type { BoardPiece } from './flagship.js'
import { preventAsk } from './naturalist.js'
import { CARETAKERS_EVENT, knowledgeFreed, librariansCrisis } from './librarians.js'
import { fateCrises, leagueCrisis } from './magnate.js'
import { dieShows, stormsAt, stormsAttachedAt } from './passages.js'
import { fiascoAttachedAt } from './terror.js'
import { PLANET_SYMBOLS, campaignState, withCampaignState } from './state.js'
import type { BlightStrike, EventRoll } from './state.js'
import { blightGround, inCluster, pause, pauseOnRoll } from './steps.js'
import { claimCrisis } from './warden.js'

/** The three Event cards. Setup shuffles in two of them, or all three at four players (p4). */
export const EVENT_CARDS = ['Event-1', 'Event-2', 'Event-3'] as const

/** One of those, or the one a kept Caretaker's setup adds. */
export function isEventCard(id: string): boolean {
  return id === CARETAKERS_EVENT || (EVENT_CARDS as readonly string[]).includes(id)
}

/**
 * How many Event cards a table plays with: "2 Event action cards (2-3 players) or 3 Event action
 * cards (4 players)". The reference takes one fewer than the player count, which is one at two
 * players; the rulebook's number is used.
 */
export function eventCardCount(players: number): number {
  return players >= 4 ? 3 : 2
}

/**
 * The campaign's action deck: the suit cards for the player count, then the Event cards, with a kept
 * Caretaker's while its Knowledge Set Free is in play, then the Faithful cards that have left the
 * Court for a hand (`believer.ts`). A scrapped card is left out.
 */
export function campaignDeck(state: GameState): readonly string[] {
  const players = state.factions.length
  const gone = new Set(scrapped(state))
  const events = [...EVENT_CARDS.slice(0, eventCardCount(players)), ...(knowledgeFreed(state) ? [CARETAKERS_EVENT] : [])]
  return [...deckFor(players).map(cardId), ...events, ...faithfulInPlay(state)].filter((id) => !gone.has(id))
}

// --- the play ------------------------------------------------------------------------------

const Mirror = (faction: FactionId, card: string, pips: number): Action => ({
  type: 'campaign/mirror',
  faction,
  card,
  // For the table to read. The play counts the pips again from the state it is made in.
  pips,
  label:
    pips > 0
      ? `Mirror the lead with an Event (${pips} pip${pips === 1 ? '' : 's'})`
      : 'Play an Event for no actions',
})

/**
 * The actions an Event gives `faction` now: the lead card's, or none.
 *
 * "Your Event card gives you no actions if a Rival played another Event card earlier this
 * round" (p12). The lead card's own count is used even when its leader declared an ambition:
 * declaring takes the card's strength, not its actions.
 */
function mirrorPips(state: GameState, faction: FactionId): number {
  return whyNoActions(state, faction) === undefined ? (state.lead?.pips ?? 0) : 0
}

/** What a rival did earlier this round that leaves `faction`'s Event with no actions, if anything. */
function whyNoActions(state: GameState, faction: FactionId): string | undefined {
  if (state.roundPlays.some((p) => p.kind === 'mirror' && p.faction !== faction)) {
    return 'a rival played one earlier this round'
  }
  // "... or secured the Imperial Council earlier this round" (p12).
  const securedBy = campaignState(state).councilSecuredBy
  if (securedBy !== undefined && securedBy !== faction) {
    return 'a rival secured the Imperial Council earlier this round'
  }
  return undefined
}

/** A follower's choices: the base rules' plays for its suit cards, and a mirror for each Event. */
export function performFollowMain(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const events = contentsOf(state.cards, CardLocation.hand(faction)).filter(isEventCard)
  if (events.length === 0) return unhandled(state)

  const base = TurnModule.perform(state, action)
  if (base.continue.kind !== 'ask') return base
  const pips = mirrorPips(base.state, faction)
  return {
    state: base.state,
    continue: C.ask(
      faction,
      [...base.continue.actions, ...events.map((card) => Mirror(faction, card, pips))],
      base.continue.prompt,
    ),
  }
}

/**
 * Play an Event: "take actions exactly like you played the lead card". The turn then joins the
 * base rules where every other play does, at the chance to seize — by discarding a suit card,
 * never this one — and the Prelude, which a card that gives no actions still allows.
 */
export function performMirror(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const lead = state.lead
  if (lead === undefined) throw new Error('an Event played with no lead')
  if (!contentsOf(state.cards, CardLocation.hand(faction)).includes(card) || !isEventCard(card)) {
    throw new Error(`${faction} does not hold the Event card ${card}`)
  }

  const pips = mirrorPips(state, faction)
  const next: GameState = {
    ...state,
    cards: move(state.cards, card, CardLocation.played(faction)),
    passed: 0,
    roundPlays: [...state.roundPlays, { faction, cardId: card, kind: 'mirror' }],
    log: [
      ...state.log,
      pips > 0
        ? `${faction} played an Event, mirroring ${lead.cardId} (${pips} pip${pips === 1 ? '' : 's'})`
        : `${faction} played an Event for no actions: ${whyNoActions(state, faction) ?? ''}`,
    ],
  }
  return { state: next, continue: C.then(CheckSeize(faction, pips, lead.suit)) }
}

/**
 * The two-player mulligan with Events in hand: "you must keep any Event cards in your hand and
 * only draw the number of action cards you discarded" (p12). A hand with none is the base rule.
 */
export function performMulligan(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const hand = CardLocation.hand(faction)
  const held = contentsOf(state.cards, hand)
  const kept = held.filter(isEventCard)
  if (kept.length === 0) return unhandled(state)

  const thrown = held.filter((id) => !isEventCard(id))
  const discard = CardLocation.discard()
  let cards = moveAll(state.cards, thrown, discard)
  // As the base mulligan does: shuffle the pile the new cards come from, with the game's own rng.
  const [order, rng] = shuffle(state.rng, contentsOf(cards, discard))
  cards = moveAll(cards, order, discard)
  cards = moveAll(cards, order.slice(0, thrown.length), hand)
  const events = `${kept.length} Event card${kept.length === 1 ? '' : 's'}`
  return {
    state: {
      ...state,
      cards,
      rng,
      log: [...state.log, `${faction} kept ${events} and drew ${thrown.length} new cards`],
    },
    continue: C.then(StartRound()),
  }
}

// --- the end of the round ------------------------------------------------------------------

const RollEvent = (faction: FactionId, then: Action): Action => ({
  type: 'campaign/event-roll',
  faction,
  then,
})

/**
 * Stone-Speakers' roll (`stone-speakers.ts`): the same dice, and the Crises if they come up, but
 * "don't resolve Edicts". The number die is rolled too, for a Court Crisis that reads the cluster.
 */
export const RollForCrises = (faction: FactionId, then: Action): Action => ({
  type: 'campaign/event-roll',
  faction,
  then,
  crisesOnly: true,
})

const ResolveCrises = (then: Action): Action => ({ type: 'campaign/crises', then })
const ResolveEdicts = (then: Action): Action => ({ type: 'campaign/edicts', then })

/**
 * A round ends. If an Event was played in it, the base rules end the round as they always do —
 * the played cards go, the initiative is settled — and the event comes "just after checking
 * whether initiative changes" (p13), ahead of the next round or the chapter's end.
 */
export function performRoundEnd(state: GameState, action: Action): RuleResult {
  const campaign = campaignState(state)
  /*
   * Council Intrigue flips a Council secured this round back to In Session, and then the Council
   * "won't resolve this round" (its FAQ). An Event played this round resolves instead. Until the
   * round ends, the player who secured it still counts as a rival who secured it, for an Event's
   * actions (`whyNoActions`). After that, nobody does.
   */
  const securedBy = campaign.council === 'decided' ? campaign.councilSecuredBy : undefined
  const ending =
    campaign.councilSecuredBy !== undefined && securedBy === undefined
      ? withCampaignState(state, { councilSecuredBy: undefined })
      : state
  if (securedBy === undefined && !state.roundPlays.some((p) => p.kind === 'mirror')) {
    return ending === state ? unhandled(state) : TurnModule.perform(ending, action)
  }

  const base = TurnModule.perform(ending, action)
  if (base.continue.kind !== 'then') {
    throw new Error(`the round's end was expected to step on, not to ${base.continue.kind}`)
  }
  const then = base.continue.action
  // "If the Imperial Council is secured during the same round as any Event cards are played,
  // resolve the Council and do not resolve the Event card" (p13).
  if (securedBy !== undefined) {
    return { state: base.state, continue: C.then({ type: 'campaign/council', faction: securedBy, then }) }
  }
  const holder = base.state.initiativeOrder[0]
  if (holder === undefined) throw new Error('nobody holds the initiative')
  // "The player with initiative may call the Summit. Then, they roll the event and number dice."
  return {
    state: base.state,
    continue: C.then({ type: 'campaign/summit-offer', faction: holder, then: RollEvent(holder, then) }),
  }
}

/**
 * "They roll the event and number dice": the event die names Crises or Edicts and a planet
 * symbol, the number die a cluster. The three are independent and each is uniform, as on the
 * dice.
 */
export function performEventRoll(state: GameState, action: Action): RuleResult {
  const roller = action['faction'] as FactionId
  const then = action['then'] as Action
  const crisesOnly = action['crisesOnly'] === true
  const [outcome, afterOutcome] = pick(state.rng, ['crises', 'edicts'] as const)
  const [cluster, afterCluster] = roll(afterOutcome, 6)
  const [symbol, rng] = pick(afterCluster, PLANET_SYMBOLS)

  const rolled: EventRoll = {
    chapter: state.chapter,
    round: state.round,
    roller,
    outcome,
    cluster,
    symbol,
  }
  const next = withCampaignState(
    {
      ...dieShows(state, symbol),
      rng,
      log: [
        ...state.log,
        `${roller} rolled the event dice: ${outcome === 'crises' ? 'Crises' : 'Edicts'} ` +
          `(cluster ${cluster}, ${symbol})`,
      ],
    },
    { lastEvent: rolled },
  )
  if (crisesOnly) {
    return pauseOnRoll(next, 'stone-speakers', outcome === 'crises' ? ResolveCrises(then) : then)
  }
  return pauseOnRoll(next, 'event', outcome === 'crises' ? ResolveCrises(then) : ResolveEdicts(then))
}

// --- crises --------------------------------------------------------------------------------

/*
 * Hits a Blight deals in a Blight Crisis: "each fresh Blight there deals 3 hits, and each
 * damaged Blight there deals 1 hit" (p18).
 */
const FRESH_BLIGHT_HITS = 3
const DAMAGED_BLIGHT_HITS = 1

function piecesOf(state: GameState, color: ColorId, piece: string, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s))
    .filter((id) => {
      const f = parseFigureId(id)
      return f.color === color && f.piece === piece
    })
    .sort()
}

interface Struck {
  readonly state: GameState
  /** The ships that stood there, fresh and damaged, before the hits. */
  readonly stood: { readonly fresh: number; readonly damaged: number }
  /** The ships left there after them. */
  readonly left: { readonly fresh: number; readonly damaged: number }
  readonly taken: number
  readonly destroyed: number
  readonly damaged: number
  /** The pieces of the Flagship board given that the hits damaged and destroyed. */
  readonly boardDamaged: readonly BoardPiece[]
  readonly boardDestroyed: readonly BoardPiece[]
}

/**
 * Deal up to `hits` to a color's ships in a system, "fresh ships take hits before damaged
 * ships": every fresh ship is damaged before any ship is destroyed. A destroyed ship goes home
 * (`destroyedHome`), or onto Blight Hunger while someone holds that card (`blight-hunger.ts`), and
 * nobody takes it as a trophy.
 *
 * `board` is a Flagship's that stands there, in the order it is hit (`crisisOrder`). "Your
 * Flagship only takes hits if no other fresh Loyal ships remain in the system" (p24), and it is a
 * fresh ship itself, so its board comes after the fresh ships and before the damaged ones. Each
 * piece takes hits until it is gone, one when it is damaged and two when it is fresh, and the
 * Flagship takes no more once its board is empty.
 */
function strikeShips(state: GameState, color: ColorId, s: SystemId, hits: number, board: readonly BoardPiece[] = []): Struck {
  const ships = piecesOf(state, color, 'Ship', s)
  const fresh = ships.filter((id) => !state.damaged.includes(id))
  // One hit for each fresh ship, then the board, then one more for every ship: that order is the
  // rule.
  const onBoard = board.flatMap((p) => (p.damaged ? [p.id] : [p.id, p.id]))
  const queue = [...fresh, ...onBoard, ...ships].slice(0, hits)

  const struck = new Map<FigureId, number>()
  for (const id of queue) struck.set(id, (struck.get(id) ?? 0) + 1)

  const hunger = hungerTakes(state)
  let figures = state.figures
  let damaged = [...state.damaged]
  const nowDestroyed = new Set<FigureId>()
  const nowDamaged = new Set<FigureId>()
  for (const [id, n] of struck) {
    const wasDamaged = state.damaged.includes(id)
    if (wasDamaged || n >= 2) {
      figures = move(figures, id, hunger ?? destroyedHome(state, id))
      damaged = damaged.filter((d) => d !== id)
      nowDestroyed.add(id)
    } else {
      damaged.push(id)
      nowDamaged.add(id)
    }
  }
  const after = { ...state, figures, damaged }
  const standing = piecesOf(after, color, 'Ship', s)
  const freshLeft = standing.filter((id) => !damaged.includes(id)).length
  return {
    state: after,
    stood: { fresh: fresh.length, damaged: ships.length - fresh.length },
    left: { fresh: freshLeft, damaged: standing.length - freshLeft },
    taken: queue.length,
    destroyed: ships.filter((id) => nowDestroyed.has(id)).length,
    damaged: ships.filter((id) => nowDamaged.has(id)).length,
    boardDamaged: board.filter((p) => nowDamaged.has(p.id)),
    boardDestroyed: board.filter((p) => nowDestroyed.has(p.id)),
  }
}

function tally(struck: Struck, whose: string): string | undefined {
  const parts: string[] = []
  if (struck.destroyed > 0) parts.push(`destroyed ${struck.destroyed}`)
  if (struck.damaged > 0) parts.push(`damaged ${struck.damaged}`)
  if (parts.length === 0) return undefined
  const n = struck.destroyed + struck.damaged
  return `${parts.join(' and ')} ${whose} ship${n === 1 ? '' : 's'}`
}

const boardLabels = (pieces: readonly BoardPiece[]): string[] => pieces.map((p) => slotLabel(p.slot, p.row))

/** "destroyed red's Hull Armor", one entry for each thing done to a Flagship's board. */
function boardTally(struck: Struck, whose: string): string[] {
  const told = (did: string, pieces: readonly BoardPiece[]): string[] =>
    pieces.length === 0 ? [] : [`${did} ${whose}'s ${boardLabels(pieces).join(' and ')}`]
  return [...told('destroyed', struck.boardDestroyed), ...told('damaged', struck.boardDamaged)]
}

const BlightCrisis = (
  systems: readonly SystemId[],
  at: number,
  of: number,
  then: Action,
  anger: FactionId | undefined,
): Action => ({
  type: 'campaign/blight-crisis',
  systems,
  at,
  of,
  then,
  // Who used Blight Fury's Anger, where that and no event brought these.
  ...(anger === undefined ? {} : { anger }),
})

const struckAs = (whose: ColorId, struck: Struck): BlightStrike => ({
  whose,
  fresh: struck.stood.fresh,
  damaged: struck.stood.damaged,
  hits: struck.taken,
  nowDamaged: struck.damaged,
  destroyed: struck.destroyed,
  freshLeft: struck.left.fresh,
  damagedLeft: struck.left.damaged,
})

const BUILDINGS = ['City', 'Starport']

/**
 * One Blight Crisis: the Blight in the first of `systems`, then a stop on what it did.
 *
 * "The Blight deals hits to Imperial ships first. If no Imperial ships remain, it deals each
 * remaining hit to the Loyal ships of every player in its system" (p18). Each player there takes
 * all of the hits that are left, not a share of them. Buildings are not hit: "Blight hits
 * buildings only during the Intermission".
 *
 * A player's Flagship there takes hits on its board, after their fresh ships (`strikeShips`). A
 * city destroyed on it goes back to the supply and covers a resource slot again, so its player
 * sees to their slots before the next Crisis. Onto Blight Hunger it covers none.
 *
 * Blight Fury's Anger brings the Crises of one cluster (`blight-hunger.ts`), and once they are done
 * its player's turn goes on, with no Fate or Court Crisis.
 */
export function performBlightCrisis(state: GameState, action: Action): RuleResult {
  const [s, ...rest] = action['systems'] as readonly SystemId[]
  const then = action['then'] as Action
  const at = action['at'] as number
  const of = action['of'] as number
  const anger = action['anger'] as FactionId | undefined
  if (s === undefined && anger !== undefined) return { state, continue: C.then(then) }
  if (s === undefined) {
    // Passage Storms has its Crisis where it is attached, the Imperial Council among the hosts, and
    // so does a Diplomatic Fiasco there (`terror.ts`).
    const onCouncil = stormsAttachedAt(state) === COUNCIL_SLOT || fiascoAttachedAt(state, COUNCIL_SLOT) !== undefined
    const council = onCouncil ? [COUNCIL_SLOT] : []
    const court: Action = {
      type: 'campaign/court-crises',
      slots: [...council, ...courtSlots(state.factions.length)],
      then,
      ...(stormsAt(state) === undefined ? {} : { storms: true }),
    }
    const crises = fateCrises(state)
    // The Crisis of either of these takes the card from its holder, so its list is kept from the start.
    const kept = crises.some((c) => c.card === CLAIMS_OF_NOBILITY || c.card === LIBRARIANS) ? crises : undefined
    return { state, continue: C.then(FateCrises(1, crises.length, court, kept)) }
  }

  const blight = piecesOf(state, 'blights', 'Blight', s)
  const fresh = blight.filter((id) => !state.damaged.includes(id)).length
  const hits = fresh * FRESH_BLIGHT_HITS + (blight.length - fresh) * DAMAGED_BLIGHT_HITS

  const strikes: BlightStrike[] = []
  const results: string[] = []
  const imperial = strikeShips(state, 'empire', s, hits)
  let next = imperial.state
  if (imperial.stood.fresh + imperial.stood.damaged > 0) strikes.push(struckAs('empire', imperial))
  const onImperial = tally(imperial, 'Imperial')
  if (onImperial !== undefined) results.push(onImperial)

  const left = hits - imperial.taken
  /** Players a city came back to, off the board of their Flagship. */
  const uncovered: FactionId[] = []
  for (const faction of next.factions) {
    // With no hit left the players' ships are not touched, and are still told of: they were there.
    const flagship = flagshipSystem(next, faction) === s
    const loyal = strikeShips(next, faction, s, left, flagship ? crisisOrder(next, faction) : [])
    next = loyal.state
    if (flagship) {
      strikes.push({
        ...struckAs(faction, loyal),
        flagship: {
          nowDamaged: boardLabels(loyal.boardDamaged),
          destroyed: boardLabels(loyal.boardDestroyed),
          left: boardPieces(next, faction).length,
        },
      })
    } else if (loyal.stood.fresh + loyal.stood.damaged > 0) strikes.push(struckAs(faction, loyal))
    const onLoyal = tally(loyal, faction)
    if (onLoyal !== undefined) results.push(onLoyal)
    results.push(...boardTally(loyal, faction))
    const home = Location.reserve(faction)
    if (loyal.boardDestroyed.some((p) => p.piece === 'City' && next.figures.at.get(p.id) === home)) uncovered.push(faction)
  }
  const eaten = onBlightHunger(next).length - onBlightHunger(state).length
  if (eaten > 0) results.push(`${eaten} piece${eaten === 1 ? '' : 's'} went onto Blight Hunger`)
  // Only where a Flagship with an empty board stood alone.
  if (results.length === 0) results.push('nothing was hit')

  const buildings = contentsOf(next.figures, Location.system(s)).filter((id) =>
    BUILDINGS.includes(parseFigureId(id).piece),
  ).length
  return pause(
    { ...next, log: [...next.log, `Blight crisis in ${s}: ${results.join(', ')}`] },
    {
      kind: 'blight',
      system: s,
      at,
      of,
      fresh,
      damaged: blight.length - fresh,
      hits,
      strikes,
      left,
      buildings,
      ...(eaten > 0 ? { eaten } : {}),
      ...(anger === undefined ? {} : { anger }),
    },
    uncovered.reduceRight((after, f) => settleSlots(f, after) as Action, BlightCrisis(rest, at + 1, of, then, anger)),
    `The Blight Crisis in ${s}`,
    anger,
  )
}

type FateCrisis = ReturnType<typeof fateCrises>[number]

const FateCrises = (at: number, of: number, then: Action, crises?: readonly FateCrisis[]): Action => ({
  type: 'campaign/fate-crises',
  at,
  of,
  then,
  ...(crises === undefined ? {} : { crises }),
})

/**
 * One Fate Crisis, then a stop on what it did: "Some Fates add cards with Crisis text that are
 * held by players. Resolve all of these cards in turn order" (p18).
 *
 * Claims of Nobility and Librarians each leave their holder in their own Crisis, so where one
 * resolves the list is the one the Fate Crises began with, carried from each to the next. With only
 * the others, which take no card from anyone, it is read again at each, as it was before those cards
 * were built.
 */
export function performFateCrises(state: GameState, action: Action): RuleResult {
  const at = action['at'] as number
  const of = action['of'] as number
  const then = action['then'] as Action
  const kept = action['crises'] as readonly FateCrisis[] | undefined
  const crisis = (kept ?? fateCrises(state))[at - 1]
  if (at > of || crisis === undefined) return { state, continue: C.then(then) }
  const { card, holder } = crisis
  const after = FateCrises(at + 1, of, then, kept)
  if (card === CLAIMS_OF_NOBILITY || card === LIBRARIANS) {
    // Its Crisis asks its holder, so the step is opened here and shown when they have answered.
    const opened = withCampaignState(state, { step: { kind: 'fate', card, holder, at, of, lines: [] } })
    const ask = card === LIBRARIANS ? librariansCrisis : claimCrisis
    return ask(opened, holder, { type: 'campaign/fate-report', from: state.log.length, then: after })
  }
  const hearth = card === GOLEM_HEARTH
  const done = hearth ? hearthCrisis(state, holder) : leagueCrisis(state, holder)
  return pause(
    done.state,
    { kind: 'fate', card, holder, at, of, lines: [done.line] },
    after,
    `The Fate Crisis: ${hearth ? 'Golem Hearth' : 'Merchant League'}`,
  )
}

/** A Fate Crisis that asked is done: stop on it, with what the log says it did. */
export function performFateReport(state: GameState, action: Action): RuleResult {
  const step = campaignState(state).step
  if (step?.kind !== 'fate') throw new Error('a Fate Crisis is reported with none open')
  return pause(
    state,
    { ...step, lines: state.log.slice(action['from'] as number) },
    action['then'] as Action,
    `The Fate Crisis: ${courtCard(step.card).name}`,
  )
}

/**
 * Resolve the Crises: "the Blight Crises, then Fate Crises, and finally Court Crises" (p18).
 * The Fate Crises follow the last Blight Crisis, and the Court's Vox cards follow them
 * (`court.ts`).
 *
 * The Blight Crises are every system where a ship or a Flagship stands with Blight, in board
 * order, one at a time. A system with Blight and no ship beside it has nothing to hit and is
 * passed by. Blight Society's holder may first prevent those in the systems with their ships
 * (`naturalist.ts`), and their answer comes back here with the ones that are left, `struck`.
 *
 * With `anger`, these are the Blight Crises of one cluster alone, by Blight Fury.
 */
export function performCrises(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const answered = action['struck'] as readonly SystemId[] | undefined
  const anger = action['anger'] as FactionId | undefined
  const cluster = action['cluster'] as number | undefined
  const struck = answered ?? blightGround(state).struck.filter(inCluster(cluster))
  const ask = answered === undefined ? preventAsk(state, struck, action) : undefined
  if (ask !== undefined) return { state, continue: ask }
  const where = cluster === undefined ? '' : ` in cluster ${cluster}`
  const next =
    struck.length > 0 || answered !== undefined
      ? state
      : { ...state, log: [...state.log, `Blight crises: no ships stood with the Blight${where}`] }
  return { state: next, continue: C.then(BlightCrisis(struck, 1, struck.length, then, anger)) }
}
