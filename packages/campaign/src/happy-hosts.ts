/**
 * The Hegemon kept for Act III (Fate 10), and the cards their Act II Resolution card carries there
 * (docs/30 sections 5.2 and 7.2).
 *
 *   - **Setup** (objective card, `f10-11`): gain Happy Hosts.
 *   - **Grand ambitions** (`grand-ambitions.ts`): no Rival wins Tyrant, and more Banners on the map
 *     than the chapter's number.
 *   - **Happy Hosts** (Guild, protected). "Pacify (Secure)": capture every damaged ship they
 *     control but Loyal ones. When Captives are returned in scoring, they may keep 1 for each Banner
 *     they control or nobody does (`kept-captives.ts`).
 *   - **Mind Managers** (Guild, protected), with the Act II objective complete. "Manipulate
 *     (Influence)": look at the hand of a Rival they have a Captive of, take 1 card, and give that
 *     Rival 1 card from their own hand.
 *   - **Against Hegemony** (Vox, printed twice), with it failed. Scrap it if no Banners are on the
 *     map. Crisis: bury it. When Secured: take any Banners the securer controls as Trophies.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **"Ships you control"** are those in a system they control by the turn's own rule, so a
 *     Regent's command of Imperial ships counts. Rivals' and Imperial ships are captured, never a
 *     Flagship, which is not damaged as a ship is, and all of them at once. Pacify secures no card.
 *   - **A captured ship is a Captive** in all that Captives do. It counts for Tyrant, and goes back
 *     to its player's supply, or the Empire's, with the rest. To capture is not to harm, so neither
 *     the Imperial Truce nor a law on harm stands in the way.
 *   - **The Banners counted for keeping** are on the map, damaged ones too, in a system they control
 *     as objectives read it, or that no player and not the Empire controls. With none, nothing is
 *     kept.
 *   - **Manipulate** needs a Rival with a card in hand. The card given may be the one just taken, and
 *     nothing limits how often it is used. The look cannot be taken back.
 *   - **Against Hegemony** is scrapped from the Court as soon as no Banner is on the map, but not
 *     while a battle's hits may still be dealt again. A Hegemon who secures it may take their own.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  AGAINST_HEGEMONY,
  CardLocation,
  Continue as C,
  CourtPile,
  HAPPY_HOSTS,
  Location,
  MIND_MANAGERS,
  cancelOr,
  contentsOf,
  courtCard,
  hasGuild,
  move,
  parseFigureId,
  pieceName,
  place,
  register,
  rules,
  rulesOf,
  slotsInCourt,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import { controls, empireControls } from './control.js'
import { COURT_SCRAP } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { noRivalWon } from './grand-tests.js'
import { bannerSystems, bannersAt, bannersOnMap } from './hegemon.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const list = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

const byName = <T>(items: readonly T[], name: (item: T) => string): Map<string, T[]> => {
  const groups = new Map<string, T[]>()
  for (const item of items) groups.set(name(item), [...(groups.get(name(item)) ?? []), item])
  return groups
}

// --- Happy Hosts ---------------------------------------------------------------------------------

/** The ships Pacify would capture: each damaged ship in a system they control that is not Loyal. */
export function pacifiable(state: GameState, faction: FactionId): readonly { ship: FigureId; system: SystemId }[] {
  return state.board.systems
    .filter((s) => rules(state, faction, s))
    .flatMap((system) =>
      contentsOf(state.figures, Location.system(system))
        .filter((id) => {
          const f = parseFigureId(id)
          return f.piece === 'Ship' && f.color !== faction && state.damaged.includes(id)
        })
        .map((ship) => ({ ship, system })),
    )
}

function performPacify(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (!hasGuild(state, faction, HAPPY_HOSTS)) throw new Error(`${faction} does not hold Happy Hosts`)
  const taken = pacifiable(state, faction)
  if (taken.length === 0) throw new Error(`${faction} controls no damaged ship to capture`)
  const ships = taken.map((t) => t.ship)
  let { figures } = state
  for (const id of ships) figures = move(figures, id, Location.captives(faction))
  const kinds = [...byName(ships, (id) => pieceName(parseFigureId(id).color, 'Ship'))].map(([name, ids]) => count(ids.length, name))
  const next = said(
    { ...state, figures, damaged: state.damaged.filter((id) => !ships.includes(id)) },
    `${faction} captured ${list(kinds)} in ${list([...new Set(taken.map((t) => t.system))])} (Happy Hosts)`,
  )
  return { state: next, continue: C.then(action['then'] as Action) }
}

/** Whether nobody controls a system for objectives: no player, and not the Empire. */
const uncontrolled = (state: GameState, s: SystemId): boolean =>
  !empireControls(state, s) && state.factions.every((f) => !controls(state, f, s))

/** The Banners that let Happy Hosts' holder keep a Captive each: those they control or nobody does. */
export function hostingBanners(state: GameState, faction: FactionId): number {
  return bannerSystems(state)
    .filter((s) => controls(state, faction, s) || uncontrolled(state, s))
    .reduce((n, s) => n + bannersAt(state, s).length, 0)
}

// --- Mind Managers -------------------------------------------------------------------------------

const handOf = (state: GameState, faction: FactionId): readonly string[] =>
  contentsOf(state.cards, CardLocation.hand(faction))

/** The Rivals whose hand Manipulate may look at: each with a card in it, and a piece among the Captives. */
export function manipulable(state: GameState, faction: FactionId): readonly FactionId[] {
  const held = contentsOf(state.figures, Location.captives(faction)).map((id) => parseFigureId(id).color)
  return state.initiativeOrder.filter((f) => f !== faction && held.includes(f) && handOf(state, f).length > 0)
}

/** The mark a look leaves in `usedThisTurn`, one for each. It limits nothing: the look is not taken back. */
const LOOKED = `${MIND_MANAGERS}/looked`

/** For the `takeBackLock` hook: a hand looked at since `before`. */
export function manipulateLock(before: GameState, after: GameState): string | undefined {
  const looks = (state: GameState): number => state.usedThisTurn.filter((used) => used === LOOKED).length
  return looks(after) > looks(before) ? "a Rival's hand was looked at" : undefined
}

function manipulateAsk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const options: Action[] = manipulable(state, faction).map((rival) => ({
    type: 'campaign/manipulate',
    faction,
    rival,
    then,
    label: `Look at ${rival}'s hand`,
  }))
  const cancel = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  return { state, continue: C.ask(faction, [...options, cancel], "Manipulate: look at a Rival's hand, take 1 card, and give 1 back") }
}

/** The hand looked at. The question is the look: its answers are the cards. */
function performLook(state: GameState, action: Action): RuleResult {
  const { faction, rival, then } = action as unknown as { faction: FactionId; rival: FactionId; then: Action }
  if (!hasGuild(state, faction, MIND_MANAGERS) || !manipulable(state, faction).includes(rival)) {
    throw new Error(`${faction} may not look at ${rival}'s hand with Mind Managers`)
  }
  const options: Action[] = handOf(state, rival).map((card) => ({
    type: 'campaign/manipulate-take',
    faction,
    rival,
    card,
    then,
    label: `Take ${card}`,
  }))
  return {
    state: said({ ...state, usedThisTurn: [...state.usedThisTurn, LOOKED] }, `${faction} looked at ${rival}'s hand (Mind Managers)`),
    continue: C.ask(faction, options, `Manipulate: ${rival}'s hand. Take 1 card`),
  }
}

function performTake(state: GameState, action: Action): RuleResult {
  const { faction, rival, card, then } = action as unknown as { faction: FactionId; rival: FactionId; card: string; then: Action }
  if (!handOf(state, rival).includes(card)) throw new Error(`${rival} has no ${card} in hand`)
  const next: GameState = {
    ...said(state, `${faction} took an action card from ${rival}'s hand (Mind Managers)`),
    cards: move(state.cards, card, CardLocation.hand(faction)),
  }
  const options: Action[] = handOf(next, faction).map((id) => ({
    type: 'campaign/manipulate-give',
    faction,
    rival,
    card: id,
    then,
    label: id === card ? `Give ${id} back` : `Give ${id}`,
  }))
  return { state: next, continue: C.ask(faction, options, `Manipulate: give ${rival} 1 card from your hand`) }
}

function performGive(state: GameState, action: Action): RuleResult {
  const { faction, rival, card } = action as unknown as { faction: FactionId; rival: FactionId; card: string }
  if (!handOf(state, faction).includes(card)) throw new Error(`${faction} has no ${card} in hand`)
  return {
    state: {
      ...said(state, `${faction} gave ${rival} an action card (Mind Managers)`),
      cards: move(state.cards, card, CardLocation.hand(rival)),
    },
    continue: C.then(action['then'] as Action),
  }
}

// --- The two actions -----------------------------------------------------------------------------

/**
 * For the `altReady` hook: Pacify is open while its holder controls a damaged ship that is not
 * theirs, and Manipulate while they have a Captive of a Rival with a card in hand. Undefined for any
 * other alternative.
 */
export function hostsReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt === 'pacify') return pacifiable(state, faction).length > 0
  if (alt === 'manipulate') return manipulable(state, faction).length > 0
  return undefined
}

/** Pacify or Manipulate, taken, or undefined for any other card's action. */
export function performHosting(state: GameState, action: Action): RuleResult | undefined {
  if (action['alt'] === 'pacify') return performPacify(state, action)
  if (action['alt'] === 'manipulate') return manipulateAsk(state, action)
  return undefined
}

// --- Against Hegemony ----------------------------------------------------------------------------

/**
 * The court slot of an Against Hegemony to be scrapped: one in the Court with no Banner on the map.
 * Not while a battle's hits are being dealt, which may be started over.
 */
export function againstNothing(state: GameState): number | undefined {
  if (state.lastRoll !== undefined) return undefined
  const slot = slotsInCourt(state).find((n) => {
    const card = contentsOf(state.courtCards, CourtPile.slot(n))[0]
    return card !== undefined && rulesOf(card) === AGAINST_HEGEMONY
  })
  return slot === undefined || bannersOnMap(state) > 0 ? undefined : slot
}

/** The card out of the game. */
export function scrapAgainst(state: GameState, card: string): GameState {
  const courtCards = state.courtCards.contents.has(COURT_SCRAP) ? state.courtCards : register(state.courtCards, COURT_SCRAP)
  return {
    ...said(state, `${courtCard(card).name} was scrapped, as no Banner is on the map`),
    courtCards: move(courtCards, card, COURT_SCRAP),
  }
}

/**
 * When Secured: "You may take any Banners you control as Trophies. Discard this card." One Banner
 * at a time, each picked at its planet, until the securer has all they want. The base rules then
 * discard the card.
 */
export function againstSecured(state: GameState, faction: FactionId, card: string, then: unknown): RuleResult {
  const systems = bannerSystems(state).filter((s) => rules(state, faction, s))
  const done: Action = { type: 'vox/done', faction, card, then }
  if (systems.length === 0) return { state, continue: C.then(done) }
  const options: Action[] = systems.map((system) => ({
    type: 'campaign/hegemony-take',
    faction,
    system,
    card,
    then,
    label: `Take the Banner at ${system} as a Trophy`,
  }))
  const enough = { ...done, label: 'Take no more Banners' }
  return { state, continue: C.ask(faction, [...options, enough], 'Against Hegemony: take any Banners you control as Trophies') }
}

function performTakeBanner(state: GameState, action: Action): RuleResult {
  const { faction, system, card } = action as unknown as { faction: FactionId; system: SystemId; card: string }
  const banner = bannersAt(state, system)[0]
  if (banner === undefined || !rules(state, faction, system)) throw new Error(`${faction} controls no Banner at ${system}`)
  const next: GameState = {
    ...said(state, `${faction} took the Banner at ${system} as a Trophy (Against Hegemony)`),
    figures: move(state.figures, banner, Location.trophies(faction)),
    damaged: state.damaged.filter((id) => id !== banner),
  }
  return againstSecured(next, faction, card, action['then'])
}

// --- The fate in Act III -------------------------------------------------------------------------

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpHegemon(state: GameState, faction: FactionId, then: Action): RuleResult {
  const next: GameState = {
    ...said(state, `${faction} is the Hegemon: Form One Body, One Mind`, `${faction} gained Happy Hosts`),
    courtCards: place(state.courtCards, [HAPPY_HOSTS], CourtPile.secured(faction)),
  }
  return { state: next, continue: C.then(then) }
}

/** The Hegemon in Act III: its setup and its two grand ambitions. */
export const HEGEMON_ACT_THREE: FateAct = {
  setUp: setUpHegemon,
  grandAmbitions: [
    { asks: 'No Rival wins Tyrant', fulfilled: (_table, faction, scored) => noRivalWon('Tyrant', faction, scored) },
    {
      asks: "More Banners on the map than the chapter's number",
      fulfilled: (table) => {
        const planted = bannersOnMap(table)
        const met = planted > table.chapter
        return { met, why: `${count(planted, 'Banner')} on the map in chapter ${table.chapter}${met ? '' : `, which takes ${table.chapter + 1}`}` }
      },
    },
  ],
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/manipulate':
      return performLook(state, action)
    case 'campaign/manipulate-take':
      return performTake(state, action)
    case 'campaign/manipulate-give':
      return performGive(state, action)
    case 'campaign/hegemony-take':
      return performTakeBanner(state, action)
    default:
      return undefined
  }
}
