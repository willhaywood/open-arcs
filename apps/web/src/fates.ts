/**
 * Reading a player's fate off the game, and handing fates out on the start screen.
 *
 * Pure, and apart from the components that draw it, so what a board says about a fate and what
 * the reader says cannot differ, and so both can be checked against real games without a browser.
 */

import {
  ADMIRAL_ACT_TWO_OBJECTIVE,
  ADMIRAL_OBJECTIVE,
  ADVOCATE_OBJECTIVE,
  BELIEVER_ACT_TWO_OBJECTIVE,
  BELIEVER_OBJECTIVE,
  BLIGHT_SPEAKER_OBJECTIVE,
  CARETAKER_OBJECTIVE,
  CONSPIRATOR_OBJECTIVE,
  FAITHFUL_STACK,
  FATE,
  believer,
  believerAdvance,
  commonwealthInPlay,
  faithInForce,
  faithfulStack,
  ADVOCATE_ACT_TWO_OBJECTIVE,
  CARETAKER_ACT_TWO_OBJECTIVE,
  PARTISAN_ACT_TWO_OBJECTIVE,
  PARTISAN_OBJECTIVE,
  FOUNDER_ACT_TWO_OBJECTIVE,
  FOUNDER_OBJECTIVE,
  GATE_WRAITH_OBJECTIVE,
  GUARDIAN_OBJECTIVE,
  HEGEMON_OBJECTIVE,
  JUDGE_OBJECTIVE,
  MAGNATE_ACT_TWO_OBJECTIVE,
  MAGNATE_OBJECTIVE,
  MONOPOLIES,
  NATURALIST_OBJECTIVE,
  OVERLORD_OBJECTIVE,
  PACIFIST_OBJECTIVE,
  PATHFINDER_OBJECTIVE,
  PEACEKEEPER_OBJECTIVE,
  REDEEMER_OBJECTIVE,
  PIRATE_OBJECTIVE,
  PLANET_BREAKER_OBJECTIVE,
  STEWARD_ACT_TWO_OBJECTIVE,
  STEWARD_OBJECTIVE,
  SURVIVALIST_OBJECTIVE,
  WARDEN_OBJECTIVE,
  actDrawnFor,
  balanced,
  conspiraciesLeft,
  conspiraciesUnscored,
  economyOf,
  fateInfo,
  fateOf,
  fatesForSeats,
  grandAmbitionsNow,
  grandChapter,
  grandPower,
  grandResults,
  guardedNow,
  hasPilgrims,
  isBuilt,
  keptSafeNow,
  membersOf,
  monopoliesInPlay,
  monopolist,
  monopolyScrapped,
  objectiveOf,
  overlordScore,
  passageControlled,
  passagesOnMap,
  pilgrimsDelivered,
  placedConspiracies,
  relicsHeld,
  resolutionOf,
  seeksTucked,
  standing,
  subduedNow,
  tendedNow,
} from '@arcs/campaign'
import type { Act, Economy, FateActInfo, FateId, GrandTest, Standing } from '@arcs/campaign'
import { CourtPile, courtCard, hasLore, locationOf } from '@arcs/engine'
import type { FactionId, FaithfulSide, GameState } from '@arcs/engine'

import { brokenTokens } from './breaking-worlds.js'

/** Where one of a fate's cards is now. */
export interface FateCard {
  readonly id: string
  readonly name: string
  readonly kind: 'lore' | 'guild'
  /** The player holding it, if anyone is. */
  readonly holder: FactionId | undefined
  /** In words, for a card nobody holds: in the Court, buried in its deck, or gone. */
  readonly where: string
}

export interface FateSheet {
  readonly faction: FactionId
  readonly fate: FateId
  /** The act the sheet is read for: in Act II, a fate kept from Act I has that act's cards. */
  readonly act: Act
  readonly name: string
  /** How many play, which says where the marker starts in an act still to come. */
  readonly players: number
  readonly objective: string
  /**
   * The space the objective marker stands on. 0 is complete. Undefined for a fate not built for
   * the act being played, which is played inert and has no objective marker (docs/24 section 7.1),
   * and for a fate kept into Act III, which has `grand` instead.
   */
  readonly left: number | undefined
  /** The space it started on, by player count. Undefined where there is no marker. */
  readonly start: number | undefined
  readonly standing: Standing | undefined
  /** Whether the act's objective was completed, once its Resolution card has said. Absent before. */
  readonly ended?: boolean
  /** The cards its setup gave: the act's, and for a kept fate Act I's below them. */
  readonly cards: readonly FateCard[]
  /** The Believer's Faithful stack, top first: the cards Teach has still to attach. Absent for any other fate. */
  readonly stack?: readonly string[]
  /** The side of the Doctrine card that is up, for a Believer kept for Act II. Absent for any other fate. */
  readonly doctrine?: FaithfulSide
  /**
   * Who has each Monopoly, by its card, or that it is scrapped, for a Magnate kept for Act II or
   * Act III. Absent for any other fate.
   */
  readonly monopolies?: Readonly<Record<string, FactionId | 'scrapped' | undefined>>
  /** The side of the Economy card that is up, for a Magnate kept for Act III. Absent for any other. */
  readonly economy?: Economy
  /** The Members of the Commonwealth, for a Founder kept for Act II. Absent for any other fate. */
  readonly members?: readonly FactionId[]
  /**
   * What the chapter's end would be worth to a final objective as the table stands, in words.
   * Absent for a fate without one: any not drawn for Act III, or not built for it in this game's
   * rules.
   */
  readonly now?: string
  /**
   * The two grand ambitions of a fate kept into Act III, and the one Portal Seekers adds for its
   * holder, whose fate may have none of its own. Absent for any other.
   */
  readonly grand?: GrandSheet
  /**
   * The Pilgrims on the objective card, and the Seek the Portal cards still under Pilgrims, for a
   * Pathfinder kept for Act III. Absent for any other fate.
   */
  readonly pilgrims?: { readonly delivered: number; readonly tucked: number }
  /** The pieces on Breaking Worlds, in words, for a Planet Breaker. Absent for any other fate. */
  readonly broken?: readonly string[]
}

/** A player's grand ambitions as the table stands, and what they pay (docs/30 section 4.6). */
export interface GrandSheet {
  readonly tests: readonly GrandTest[]
  /** The chapter they would be scored in, and what one and two fulfilled pay in it. */
  readonly chapter: number
  readonly one: number
  readonly both: number
  /** The Power they paid at the last scoring. Absent before one. */
  readonly last?: number
}

/** How a fate kept into Act III wins: by Power, which its grand ambitions pay. */
export const GRAND_AMBITIONS_PAY = "Scored for Power at each chapter's end, with the declared ambitions."

/** How a final objective wins: a "C" fate's in Act III (docs/30 section 4.7). */
export const FINAL_OBJECTIVE_WINS = "At 0 with at least 1 Power, it wins the campaign at a chapter's end."

/**
 * Where the objective marker starts, in each act a fate is built for. Each act's objective card
 * prints its own three spaces.
 */
const START: Readonly<Record<Act, Readonly<Partial<Record<FateId, Readonly<Record<number, number>>>>>>> = {
  1: {
    steward: STEWARD_OBJECTIVE,
    founder: FOUNDER_OBJECTIVE,
    magnate: MAGNATE_OBJECTIVE,
    advocate: ADVOCATE_OBJECTIVE,
    caretaker: CARETAKER_OBJECTIVE,
    partisan: PARTISAN_OBJECTIVE,
    admiral: ADMIRAL_OBJECTIVE,
    believer: BELIEVER_OBJECTIVE,
  },
  2: {
    pathfinder: PATHFINDER_OBJECTIVE,
    hegemon: HEGEMON_OBJECTIVE,
    'planet-breaker': PLANET_BREAKER_OBJECTIVE,
    pirate: PIRATE_OBJECTIVE,
    'blight-speaker': BLIGHT_SPEAKER_OBJECTIVE,
    pacifist: PACIFIST_OBJECTIVE,
    peacekeeper: PEACEKEEPER_OBJECTIVE,
    warden: WARDEN_OBJECTIVE,
    // Kept from Act I (docs/29).
    admiral: ADMIRAL_ACT_TWO_OBJECTIVE,
    steward: STEWARD_ACT_TWO_OBJECTIVE,
    partisan: PARTISAN_ACT_TWO_OBJECTIVE,
    advocate: ADVOCATE_ACT_TWO_OBJECTIVE,
    caretaker: CARETAKER_ACT_TWO_OBJECTIVE,
    believer: BELIEVER_ACT_TWO_OBJECTIVE,
    magnate: MAGNATE_ACT_TWO_OBJECTIVE,
    founder: FOUNDER_ACT_TWO_OBJECTIVE,
  },
  3: {
    overlord: OVERLORD_OBJECTIVE,
    redeemer: REDEEMER_OBJECTIVE,
    guardian: GUARDIAN_OBJECTIVE,
    naturalist: NATURALIST_OBJECTIVE,
    survivalist: SURVIVALIST_OBJECTIVE,
    judge: JUDGE_OBJECTIVE,
    'gate-wraith': GATE_WRAITH_OBJECTIVE,
    conspirator: CONSPIRATOR_OBJECTIVE,
  },
}

/**
 * Where a fate's marker starts in an act, by the number of players. Undefined for an act it has no
 * marker in: before the one it is drawn for, and Act III for a fate kept into it.
 */
export const startsFrom = (fate: FateId, act: Act): Readonly<Record<number, number>> | undefined => START[act][fate]

/** When a card of a fate comes to it, or into the game for it, in an act. */
export type Comes = 'setup' | 'during' | 'completed' | 'failed' | 'either'

/**
 * The same, from a card's `when` in the fate's entry (`FATE`): at the act's setup, which is what no
 * `when` means, in play, or at the act's end by how the objective went. `either` comes whichever way
 * it went, which some do only on a condition the words give.
 */
export function comes(when: string | undefined): Comes {
  if (when === undefined || /\bsetup\b/.test(when)) return 'setup'
  if (!/\bend of Act I/.test(when)) return 'during'
  const completed = /\bcomplete\b/.test(when)
  const failed = /\bfailed\b|\bif not\b/.test(when)
  return completed === failed ? 'either' : completed ? 'completed' : 'failed'
}

function whereIs(state: GameState, id: string): Pick<FateCard, 'holder' | 'where'> {
  const loreHolder = state.factions.find((f) => hasLore(state, f, id))
  if (loreHolder !== undefined) return { holder: loreHolder, where: `held by ${loreHolder}` }
  const at = locationOf(state.courtCards, id)
  if (at === undefined) return { holder: undefined, where: 'out of the game' }
  const securedBy = state.factions.find((f) => at === CourtPile.secured(f))
  if (securedBy !== undefined) return { holder: securedBy, where: `held by ${securedBy}` }
  if (at === CourtPile.deck()) return { holder: undefined, where: 'buried in the Court deck' }
  if (at === CourtPile.discard()) return { holder: undefined, where: 'in the Court discard' }
  if (at.startsWith('court:attached:')) return { holder: undefined, where: 'attached to a card in the Court' }
  return { holder: undefined, where: 'in the Court' }
}

/**
 * What the table reads of a fate in the acts before `act`, the last of them first: none in the act
 * it is drawn for, and two for an "A" fate in Act III.
 */
export function earlierActs(fate: FateId, act: Act): readonly FateActInfo[] {
  return ([2, 1] as const).filter((a) => a < act && a >= actDrawnFor(fate)).map((a) => fateInfo(fate, a))
}

/**
 * Everything the table can know about a player's fate, or undefined before setup has given them
 * one, and in a base game.
 */
export function fateSheet(state: GameState, faction: FactionId): FateSheet | undefined {
  const fate = fateOf(state, faction)
  if (fate === undefined) return undefined
  const act = state.act as Act
  const info = fateInfo(fate, act)
  // A fate is played inert in an act it is not built for, which only a development game deals.
  const built = isBuilt(fate, act)
  // A fate kept into Act III has grand ambitions and no marker.
  const grand = built ? grandSheet(state, faction) : undefined
  const start = built && !(act === 3 && START[3][fate] === undefined) ? (START[act][fate]?.[state.factions.length] ?? 0) : undefined
  const faith = fate === 'believer' ? faithInForce(state) : undefined
  const economy = economyOf(state)
  const resolution = resolutionOf(state, faction, act)
  return {
    faction,
    fate,
    act,
    name: FATE[fate].name,
    players: state.factions.length,
    objective: built ? (info.objective ?? 'not built yet') : 'not built yet',
    // Before setup has placed the marker it stands where it will start.
    left: start === undefined ? undefined : (objectiveOf(state, faction) ?? start),
    ...(grand === undefined ? {} : { grand }),
    start,
    standing: standing(state, faction),
    // The fate for the next act may be chosen by now, and the Resolution was the last one's.
    ...(resolution?.fate !== fate ? {} : { ended: resolution.completed }),
    cards: [...new Set([...info.cards, ...earlierActs(fate, act).flatMap((e) => e.cards)])].map((id) => {
      const card = courtCard(id)
      return { id, name: card.name, kind: card.kind === 'lore' ? 'lore' : 'guild', ...whereIs(state, id) }
    }),
    ...(fate === 'believer' ? { stack: faithfulStack(state) } : {}),
    ...(faith === undefined ? {} : { doctrine: faith.doctrine }),
    ...(fate !== 'magnate' || !monopoliesInPlay(state)
      ? {}
      : {
          monopolies: Object.fromEntries(
            MONOPOLIES.map((m) => [m.id, monopolyScrapped(state, m.resource) ? 'scrapped' : monopolist(state, m.resource)]),
          ),
        }),
    ...(fate !== 'magnate' || economy === undefined ? {} : { economy }),
    ...(hasPilgrims(state, faction) ? { pilgrims: { delivered: pilgrimsDelivered(state), tucked: seeksTucked(state).length } } : {}),
    ...(fate === 'founder' && commonwealthInPlay(state) ? { members: membersOf(state) } : {}),
    ...(fate === 'planet-breaker' ? { broken: brokenTokens(state).map((t) => t.label) } : {}),
    ...(objectiveOf(state, faction) === undefined || NOW[fate] === undefined ? {} : { now: NOW[fate](state, faction) }),
  }
}

function grandSheet(state: GameState, faction: FactionId): GrandSheet | undefined {
  const tests = grandAmbitionsNow(state, faction)
  if (tests === undefined) return undefined
  const last = grandResults(state).find((r) => r.faction === faction)
  const chapter = grandChapter(state)
  return {
    tests,
    chapter,
    one: grandPower(chapter, 1),
    both: grandPower(chapter, 2),
    ...(last === undefined ? {} : { last: last.power }),
  }
}

/** What the grand ambitions of a chapter pay, in words. Three fulfilled pay what two do. */
export const grandPays = ({ tests, chapter, one, both }: GrandSheet): string =>
  `Chapter ${chapter} pays ${one} Power for one` +
  (tests.length === 1 ? '' : tests.length === 2 ? `, and ${both} for both` : `, and ${both} for two or all three`)

/** How many of a fate's grand ambitions are fulfilled as the table stands. */
export const grandMet = ({ tests }: Pick<GrandSheet, 'tests'>): number => tests.filter((t) => t.met).length

/**
 * The grand ambitions a fate has in place of an objective marker. A final objective has its marker,
 * with or without the one Portal Seekers adds.
 */
export const grandForMarker = ({ left, grand }: FateSheet): GrandSheet | undefined => (left === undefined ? grand : undefined)

/**
 * How many a player fulfilled at a scoring, in words: "both grand ambitions", or "one grand
 * ambition".
 */
export function grandFulfilled(tests: readonly GrandTest[]): string {
  const n = grandMet({ tests })
  if (n === 1) return 'one grand ambition'
  return tests.length === 2 ? 'both grand ambitions' : `${n === 2 ? 'two' : 'three'} grand ambitions`
}

/**
 * The kept Pathfinder's Pilgrims, in words, and the Seek the Portal cards their Portal has yet to
 * bring out.
 */
export const pilgrimLine = ({ delivered, tucked }: NonNullable<FateSheet['pilgrims']>): string =>
  `${delivered} Pilgrim${delivered === 1 ? '' : 's'} delivered` +
  (tucked === 0 ? '' : `. ${tucked} Seek the Portal card${tucked === 1 ? '' : 's'} still under Pilgrims`)

const worthNow = (score: { readonly by: number; readonly why: string } | undefined): string =>
  score === undefined ? "As things stand, nothing at the chapter's end" : `As things stand, ${score.by} at the chapter's end: ${score.why}`

/**
 * The final objectives that count the table at a chapter's end, and what each would come to now.
 */
const NOW: Readonly<Partial<Record<FateId, (state: GameState, faction: FactionId) => string>>> = {
  overlord: (state, faction) => worthNow(overlordScore(state, faction)),
  redeemer: (state, faction) => worthNow(subduedNow(state, faction)) + shatterNow(state, faction),
  guardian: (state, faction) => worthNow(guardedNow(state, faction)),
  naturalist: (state, faction) => worthNow(tendedNow(state, faction)),
  survivalist: (state, faction) => worthNow(keptSafeNow(state, faction)),
  judge: (state) => worthNow(balanced(state)),
  'gate-wraith': (state, faction) => worthNow(passageControlled(state, faction)) + ambitionsNow(state),
  conspirator: conspiraciesNow,
}

/**
 * The Conspirator's: what is sure, those with no marker by them, and what turns on the colors, which
 * are not this sheet's to say.
 */
function conspiraciesNow(state: GameState): string {
  const placed = placedConspiracies(state).length
  const hidden = conspiraciesUnscored(state)
  const shown = placed - hidden
  const sure = hidden === 0 ? undefined : { by: hidden, why: `${hidden} on ambitions with no marker` }
  return [
    worthNow(sure),
    ...(shown === 0 ? [] : [`${shown} on ambitions with a marker will be revealed: 1 each if right, and 1 back if wrong`]),
    `${conspiraciesLeft(state).length} left to place`,
  ].join('. ')
}

/** What each ambition a Gate Wraith wins would add: the Passages on the map. */
function ambitionsNow(state: GameState): string {
  const n = passagesOnMap(state)
  return n === 0 ? '' : `. And ${n} more for each ambition they win`
}

/** What the Relics a Redeemer has would add, one by one, to what the chapter's end is worth. */
function shatterNow(state: GameState, faction: FactionId): string {
  const n = relicsHeld(state, faction).reduce((sum, { tokens }) => sum + tokens.length, 0)
  if (n === 0) return ''
  return `. If they win any ambition, 2 more for ${n === 1 ? 'scrapping their Relic' : `each of their ${n} Relics they scrap`}`
}

/** The name of a fate's own ability card, by its id, or undefined for a card that is none. */
export function abilityName(id: string): string | undefined {
  for (const info of Object.values(FATE)) {
    const found = info.abilities?.find((a) => a.id === id)
    if (found !== undefined) return found.name
  }
  return undefined
}

/** The fate players of a game, in seating order. Empty in a base game. */
export function fateSheets(state: GameState): FateSheet[] {
  return state.factions.flatMap((f) => fateSheet(state, f) ?? [])
}

/** An objective marker moving, as the log reports it (`advance` in the campaign's `fates.ts`). */
export interface ObjectiveMove {
  readonly faction: FactionId
  /** How far toward 0, or below 0 for a move away from it. */
  readonly by: number
  /** What it was for: "Recover", "winning Tycoon". */
  readonly why: string
  readonly left: number
}

const ADVANCED = /^(\S+) advanced their objective (\d+) for (.+): (\d+) to go$/
/* The Conspirator's can go the other way, and a Partisan's as it is put right (issue #242). */
const WENT_BACK = /^(\S+)'s objective went back (\d+) for (.+): (\d+) to go$/

/** The marker moves among `lines`, in order. Any other line is skipped. */
export function objectiveMoves(lines: readonly string[]): ObjectiveMove[] {
  return lines.flatMap((line) => {
    const back = WENT_BACK.exec(line)
    const m = back ?? ADVANCED.exec(line)
    if (m === null) return []
    return [{ faction: m[1] as FactionId, by: back === null ? Number(m[2]) : -Number(m[2]), why: m[3]!, left: Number(m[4]) }]
  })
}

/** The two laws Faithful cards are played by, in force from the Believer's Act I setup. */
export const FAITHFUL_LAWS = FATE.believer.laws!

/** What the board shows of the Faithful stack: whose it is, its cards, and what a win is worth. */
export interface FaithfulDisplay {
  readonly believer: FactionId
  /** The cards left, top first. */
  readonly stack: readonly string[]
  /** How far an ambition the Believer wins would advance their objective now. */
  readonly worth: number
}

/**
 * The Faithful stack while it matters: from the Believer's Act I setup until their Resolution card
 * sends what is left of it to the Court deck. Undefined at any other time and in any other game.
 */
export function faithfulDisplay(state: GameState): FaithfulDisplay | undefined {
  const faction = believer(state)
  if (faction === undefined || state.act !== 1 || !state.courtCards.contents.has(FAITHFUL_STACK)) return undefined
  if (resolutionOf(state, faction, 1) !== undefined) return undefined
  return { believer: faction, stack: faithfulStack(state), worth: believerAdvance(state).by }
}

/** The Believer's Faithful stack in words: how many cards are left, and which is on top. */
export function stackLine(stack: readonly string[]): string {
  if (stack.length === 0) return 'the Faithful stack is empty'
  return `${stack.length} Faithful card${stack.length === 1 ? '' : 's'} in the stack, ${courtCard(stack[0]!).name} on top`
}

/**
 * "14 to go", or "complete": the objective marker in the words every surface uses. "not built
 * yet" for a fate played inert, which has no marker.
 */
export function objectiveProgress(left: number | undefined): string {
  if (left === undefined) return 'not built yet'
  return left === 0 ? 'complete' : `${left} to go`
}

/** A fate's progress in a word: its marker's, or how many of its grand ambitions are fulfilled now. */
export function progressOf(sheet: FateSheet): string {
  const grand = grandForMarker(sheet)
  return grand === undefined ? objectiveProgress(sheet.left) : `${grandMet(grand)}/${grand.tests.length} now`
}

// --- the start screen ------------------------------------------------------------------------

export type FatePicks = Readonly<Partial<Record<FactionId, FateId>>>

/**
 * Give a seat a fate. Every player has one and a fate goes to one player at most (`checkFates`),
 * so the seat that held it takes this seat's fate in exchange: the picker can never hold a choice
 * the game would refuse.
 */
export function giveFate(picks: FatePicks, seat: FactionId, fate: FateId): FatePicks {
  const next: Partial<Record<FactionId, FateId>> = { ...picks }
  const holder = (Object.keys(picks) as FactionId[]).find((f) => f !== seat && picks[f] === fate)
  if (holder !== undefined) {
    const mine = picks[seat]
    if (mine === undefined) delete next[holder]
    else next[holder] = mine
  }
  next[seat] = fate
  return next
}

/**
 * The fates of the seats actually playing, one each: a seat's pick if it has one, else the first
 * fate nobody holds (`fatesForSeats`). Lowering the player count drops the rest.
 */
export function seatedFates(picks: FatePicks, seats: readonly FactionId[]): FatePicks {
  return fatesForSeats(seats, picks)
}
