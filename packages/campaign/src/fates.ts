/**
 * Fates (campaign rulebook p6 and p8).
 *
 * "Each player draws 2 'A' Fate cards and chooses one", sets up from the setup side of its
 * objective card, and places an objective marker on the Power track. The marker moves down as
 * the objective card says; at 0 the objective is complete.
 *
 * The fates are drawn when the game's options ask for it (`drawFates`, below). Otherwise the
 * options name a fate for every player: no one plays without one (docs/24 decision 2).
 *
 * What a completed or a failed objective does when the act ends is each fate's Resolution card,
 * resolved by `resolution.ts`.
 */

import {
  Continue as C,
  DEALMAKERS,
  FAITHFUL_DISCIPLES,
  GOLEM_BEACON,
  GOLEM_HEARTH,
  GUILD_INVESTIGATORS,
  GUILD_OVERSEERS,
  IMPERIAL_AUTHORITY,
  IMPERIAL_OFFICERS,
  INFORMANTS,
  MERCHANT_LEAGUE,
  PARADE_FLEETS,
  SPREADING_THE_FAITH,
  STONE_SPEAKERS,
  shuffle,
} from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import { IMPERIAL_FOUNDRIES, setUpAdmiral } from './admiral.js'
import { setUpAdvocate } from './advocate.js'
import { believerAdvance, setUpBeliever } from './believer.js'
import { caretakerAdvance, setUpCaretaker } from './caretaker.js'
import { founderAdvance, founderHolds, setUpFounder } from './founder.js'
import { setUpMagnate } from './magnate.js'
import { PARTISAN_SEIZING, partisanAdvance, setUpPartisan } from './partisan.js'
import { FATES, campaignState, withCampaignState } from './state.js'
import type { ActTwoFateId, FateId, NextFateId } from './state.js'
import { setUpSteward, stewardAdvance } from './steward.js'

export interface FateInfo {
  readonly name: string
  readonly objective: string
  /** The Fate Set's number. Its cards are `fNN-xx`, the objective card `fNN-01`. */
  readonly set: number
  /**
   * The number in its set of its Act II objective card, `fNN-xx`: the setup for Act II on one side
   * and the objective on the other, as `fNN-01` is for Act I. Read off the cards.
   */
  readonly actTwo: number
  /** The cards the fate's setup gives its player, for a table that wants to read them. */
  readonly cards: readonly string[]
  /**
   * The laws the fate's setup brings into force, printed as cards of its set: `fNN-xx` and the
   * law's name. Absent for a fate that adds none.
   */
  readonly laws?: readonly { readonly id: string; readonly name: string }[]
  /**
   * The edicts the fate's setup adds to the rules booklet, printed as cards of its set. Absent for
   * a fate that adds none.
   */
  readonly edicts?: readonly { readonly id: string; readonly name: string }[]
  /**
   * The fate's own ability cards, which are not Court cards: the fate holds them, so nothing can
   * take them. Printed as cards of its set. Absent for a fate with none.
   */
  readonly abilities?: readonly { readonly id: string; readonly name: string }[]
  /**
   * What moves the objective marker, one short line each, in this project's words: a table's
   * summary of the objective card, which stays the rule. `when` is the condition on all of them.
   */
  readonly advances: readonly string[]
  readonly when: string
}

export const FATE: Readonly<Record<FateId, FateInfo>> = {
  steward: {
    name: 'Steward',
    objective: 'Consolidate Your Imperial Power',
    set: 1,
    actTwo: 12,
    cards: [IMPERIAL_AUTHORITY, DEALMAKERS],
    advances: ['the Power of each ambition won'],
    when: 'while First Regent',
  },
  founder: {
    name: 'Founder',
    objective: 'Inspire Confidence in the Cause',
    set: 2,
    actTwo: 12,
    cards: [PARADE_FLEETS],
    advances: ['3 for each ambition won', '1 for each system controlled at a chapter\'s end'],
    when: 'while an Outlaw',
  },
  magnate: {
    name: 'Magnate',
    objective: 'Close Deals with Rivals',
    set: 3,
    actTwo: 12,
    cards: [MERCHANT_LEAGUE],
    advances: ['2 for each Favor or resource a rival gives', '2 for each export of 3 resources'],
    when: 'in a Summit\'s Negotiations',
  },
  advocate: {
    name: 'Advocate',
    objective: 'Prove Yourself to the Overseers',
    set: 4,
    actTwo: 12,
    cards: [GUILD_INVESTIGATORS, GUILD_OVERSEERS],
    advances: ['3 for each Guild card Prelude that discards the card', '2 for each Recover'],
    when: 'while holding Guild Overseers',
  },
  caretaker: {
    name: 'Caretaker',
    objective: 'Find the Golems',
    set: 5,
    actTwo: 12,
    cards: [GOLEM_BEACON, GOLEM_HEARTH, STONE_SPEAKERS],
    laws: [
      { id: 'f05-05', name: 'Golems' },
      { id: 'f05-06', name: 'Golem Actions' },
    ],
    advances: ['2 for each Golem held, on each ambition won', '2 each time any player spends a Golem in their Prelude'],
    when: 'at any time',
  },
  partisan: {
    name: 'Partisan',
    objective: 'Sow Division in the Reach',
    set: 6,
    actTwo: 15,
    cards: [INFORMANTS],
    abilities: [{ id: PARTISAN_SEIZING, name: 'Partisan Seizing' }],
    advances: ['1 each time they get the initiative', '2 for each ambition won without its Outrage'],
    when: 'at any time',
  },
  admiral: {
    name: 'Admiral',
    objective: 'Prove Yourself as a New Admiral',
    set: 7,
    actTwo: 12,
    cards: [IMPERIAL_OFFICERS],
    edicts: [{ id: IMPERIAL_FOUNDRIES, name: 'Use Imperial Foundries' }],
    advances: [
      '1 for each Imperial ship placed while winning an ambition',
      '1 for each Trophy taken attacking with Imperial ships',
    ],
    when: 'while a Regent',
  },
  believer: {
    name: 'Believer',
    objective: 'Spread the Good Word',
    set: 8,
    actTwo: 20,
    cards: [FAITHFUL_DISCIPLES],
    abilities: [{ id: SPREADING_THE_FAITH, name: 'Spreading the Faith' }],
    laws: [
      { id: 'f08-13', name: 'Faithful Cards' },
      { id: 'f08-14', name: 'Pluralistic Faith' },
    ],
    advances: ["the action pips on the top Faithful card of the stack, for each ambition won (10 once it is empty)"],
    when: 'at any time',
  },
}

/** The "B" fates, Act II's (p29): a name and a Fate Set to read, and no rules yet. */
export const ACT_TWO_FATE: Readonly<Record<ActTwoFateId, { readonly name: string; readonly set: number }>> = {
  pathfinder: { name: 'Pathfinder', set: 9 },
  hegemon: { name: 'Hegemon', set: 10 },
  'planet-breaker': { name: 'Planet Breaker', set: 11 },
  pirate: { name: 'Pirate', set: 12 },
  'blight-speaker': { name: 'Blight Speaker', set: 13 },
  pacifist: { name: 'Pacifist', set: 14 },
  peacekeeper: { name: 'Peacekeeper', set: 15 },
  warden: { name: 'Warden', set: 16 },
}

/** Whether a Fate card is one of Act I's, which are built. */
export function isActOneFate(fate: NextFateId): fate is FateId {
  return (FATES as readonly string[]).includes(fate)
}

/**
 * The number in its set of the objective card a fate plays Act II with: its own Act II card for an
 * Act I fate kept, and the first card of the set for an Act II fate.
 */
export function actTwoCard(fate: NextFateId): number {
  return isActOneFate(fate) ? FATE[fate].actTwo : 1
}

/** Any Fate card's name and its Fate Set's number. */
export function fateNameAndSet(fate: NextFateId): { readonly name: string; readonly set: number } {
  return isActOneFate(fate) ? FATE[fate] : ACT_TWO_FATE[fate]
}

/** The fate a player plays, or undefined before setup has given them one (or in a base game). */
export function fateOf(state: Pick<GameState, 'ext'>, faction: FactionId): FateId | undefined {
  return campaignState(state).fates[faction]
}

/** The fate a player plays, once setup has given every player one. */
export function fateHeld(state: Pick<GameState, 'ext'>, faction: FactionId): FateId {
  const fate = fateOf(state, faction)
  if (fate === undefined) throw new Error(`${faction} has no fate`)
  return fate
}

/** The space a player's objective marker stands on, or undefined before setup has placed it. */
export function objectiveOf(state: Pick<GameState, 'ext'>, faction: FactionId): number | undefined {
  return campaignState(state).objectives[faction]
}

/** The fates a game's options may name: built, one for every seated player, each to one player. */
export function checkFates(
  factions: readonly FactionId[],
  fates: Readonly<Partial<Record<FactionId, FateId>>>,
): void {
  const seen = new Set<FateId>()
  for (const [faction, fate] of Object.entries(fates) as [FactionId, FateId][]) {
    if (!factions.includes(faction)) throw new Error(`${faction} has a fate and no seat`)
    if (!FATES.includes(fate)) throw new Error(`the fate ${String(fate)} is not built`)
    if (seen.has(fate)) throw new Error(`the ${FATE[fate].name} is given to two players`)
    seen.add(fate)
  }
  for (const faction of factions) {
    if (fates[faction] === undefined) throw new Error(`${faction} has no fate: name one for every player, or draw them`)
  }
}

/**
 * A fate for every seat: the ones named, and for each seat without one the first of `FATES` that
 * nobody holds. Named fates of seats not in `seats` are dropped. The new-game screen starts its
 * picker from this, and tests name the one fate they are about and let it seat the rest.
 */
export function fatesForSeats(
  seats: readonly FactionId[],
  named: Readonly<Partial<Record<FactionId, FateId>>> = {},
): Partial<Record<FactionId, FateId>> {
  const held = new Set(seats.flatMap((f) => (named[f] === undefined ? [] : [named[f]])))
  const free = FATES.filter((fate) => !held.has(fate))
  return Object.fromEntries(seats.map((f) => [f, named[f] ?? free.shift()!]))
}

/** Setup steps 2C and 2D: each player sets up from their fate's objective card, in turn order. */
export function setUpFates(state: GameState): GameState {
  const { fates } = campaignState(state)
  checkFates(state.factions, fates)
  let next = state
  for (const faction of state.factions) {
    switch (fates[faction]!) {
      case 'steward':
        next = setUpSteward(next, faction)
        break
      case 'founder':
        next = setUpFounder(next, faction)
        break
      case 'magnate':
        next = setUpMagnate(next, faction)
        break
      case 'advocate':
        next = setUpAdvocate(next, faction)
        break
      case 'caretaker':
        next = setUpCaretaker(next, faction)
        break
      case 'partisan':
        next = setUpPartisan(next, faction)
        break
      case 'admiral':
        next = setUpAdmiral(next, faction)
        break
      case 'believer':
        next = setUpBeliever(next, faction)
        break
    }
  }
  return next
}

// --- Drawing the fates (p6, 2B) -------------------------------------------------------------------

/** "Each player draws 2 'A' Fate cards." */
export const FATE_CARDS_DRAWN = 2

/** A player's choice of which drawn Fate card to keep. `then` is what setup does once all are revealed. */
export const KeepFate = (faction: FactionId, fate: FateId, then: Action): Action => ({
  type: 'campaign/keep-fate',
  faction,
  fate,
  then,
  label: `Choose the ${FATE[fate].name}`,
})

/**
 * Setup step 2B, when the options ask for the fates to be drawn: "Each player draws 2 'A' Fate
 * cards ... and chooses one secretly. After everyone chooses, reveal them." The eight Act I fates
 * are shuffled and dealt two to each player in turn order, and each is asked in turn order which
 * to keep. The log names no fate until the last has chosen. The fates not kept go back to the box.
 */
export function dealFates(state: GameState, then: Action): RuleResult {
  const [deck, rng] = shuffle(state.rng, FATES)
  const fateDraw = Object.fromEntries(
    state.factions.map((faction, i) => [faction, deck.slice(i * FATE_CARDS_DRAWN, (i + 1) * FATE_CARDS_DRAWN)]),
  )
  const dealt = withCampaignState({ ...state, rng, log: [...state.log, 'Each player drew two Fate cards'] }, { fateDraw })
  return keepNext(dealt, then)
}

export function performKeepFate(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const fate = action['fate'] as FateId
  const { fateDraw } = campaignState(state)
  const held = fateDraw[faction] ?? []
  if (held.length !== FATE_CARDS_DRAWN || !held.includes(fate)) {
    throw new Error(`${faction} has no choice of the ${FATE[fate].name} to make`)
  }
  const kept = withCampaignState(
    { ...state, log: [...state.log, `${faction} chose a Fate card`] },
    { fateDraw: { ...fateDraw, [faction]: [fate] } },
  )
  return keepNext(kept, action['then'] as Action)
}

/** The next player still holding two Fate cards chooses; once nobody is, the fates are revealed. */
function keepNext(state: GameState, then: Action): RuleResult {
  const { fateDraw } = campaignState(state)
  const next = state.factions.find((faction) => fateDraw[faction]?.length === FATE_CARDS_DRAWN)
  if (next === undefined) return { state: revealFates(state), continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      next,
      fateDraw[next]!.map((fate) => KeepFate(next, fate, then)),
      'Choose your fate',
    ),
  }
}

/**
 * Each player's kept card is revealed, and each sets up from its objective card (2C and 2D). The
 * setup's own line names the fate ("red is the Steward: ..."), so the reveal adds only that it is one.
 */
function revealFates(state: GameState): GameState {
  const { fateDraw } = campaignState(state)
  const fates = Object.fromEntries(state.factions.map((faction) => [faction, fateDraw[faction]![0]!]))
  const revealed = withCampaignState(
    { ...state, log: [...state.log, 'Everyone has chosen, and the Fate cards are revealed'] },
    { fates, fateDraw: {} },
  )
  return setUpFates(revealed)
}

/** "Advance": the objective marker moves down the Power track, and stops at 0. */
export function advance(state: GameState, faction: FactionId, by: number, why: string): GameState {
  const at = objectiveOf(state, faction)
  if (at === undefined || at === 0 || by <= 0) return state
  const to = Math.max(0, at - by)
  const lines = [`${faction} advanced their objective ${at - to} for ${why}: ${to} to go`]
  if (to === 0) lines.push(`${faction} completed their objective`)
  return withCampaignState(
    { ...state, log: [...state.log, ...lines] },
    { objectives: { ...campaignState(state).objectives, [faction]: to } },
  )
}

/**
 * After a chapter is scored: what each first place is worth to its winner's objective.
 * "Winning an ambition means you get first place, so you're not tied" (p8).
 */
export function advanceForWins(state: GameState): GameState {
  let next = state
  for (const win of state.ambitionWins) {
    switch (fateHeld(next, win.faction)) {
      case 'steward':
        next = advance(next, win.faction, stewardAdvance(next, win.faction, win.power), `winning ${win.ambition}`)
        break
      case 'founder':
        next = advance(next, win.faction, founderAdvance(next, win.faction), `winning ${win.ambition}`)
        break
      case 'caretaker':
        next = advance(next, win.faction, caretakerAdvance(next, win.faction), `winning ${win.ambition} with their Golems`)
        break
      case 'partisan':
        next = advance(next, win.faction, partisanAdvance(next, win.faction, win.ambition), `winning ${win.ambition} without its Outrage`)
        break
      case 'believer': {
        const { by, why } = believerAdvance(next)
        next = advance(next, win.faction, by, `winning ${win.ambition} ${why}`)
        break
      }
      // The Magnate's objective moves only in a Summit (`summit.ts`), the Advocate's only as they
      // use their Guild cards (`advocate.ts`), and the Admiral's as Imperial ships are placed and
      // Trophies taken (`admiral.ts`).
      case 'magnate':
      case 'advocate':
      case 'admiral':
        break
    }
  }
  return next
}

/** "At the end of a chapter": what the map as it stands is worth to each objective that reads it. */
export function advanceForChapterEnd(state: GameState): GameState {
  let next = state
  for (const faction of state.factions) {
    switch (fateHeld(next, faction)) {
      case 'founder':
        next = advance(next, faction, founderHolds(next, faction), 'the systems they control as an Outlaw')
        break
      case 'steward':
      case 'magnate':
      case 'advocate':
      case 'caretaker':
      case 'partisan':
      case 'admiral':
      case 'believer':
        break
    }
  }
  return next
}
