/**
 * The Partisan, the sixth fate (Fate Set 6, Act I).
 *
 * Its cards, as built:
 *   - **The objective, Sow Division in the Reach / Appeal to Your Supporters.** The marker starts
 *     at 12, 11 or 10 for two, three or four players. It moves 1 each time the Partisan gets the
 *     initiative marker, and 2 for each ambition they win without Outrage for the resource it
 *     counts.
 *   - **Informants** (Guild), Spy in place of an Influence: once a turn, give a rival your action
 *     card of highest number, then take theirs.
 *   - **Partisan Seizing** (ability): no seizing by discarding a second card. Instead the Partisan
 *     may seize when they play a card by Provoking Outrage with a resource type they are not yet
 *     Outraged at. A Partisan kept for Act II makes it a law, for every player (`peoples-hero.ts`).
 *
 * Rulings and readings, each in docs/23 section 24:
 *   - Getting the initiative is the marker coming to the Partisan from another player: at a
 *     round's end (a seize, or the highest card of the lead suit) or by a rival's pass. Keeping it
 *     through a round's end is not getting it (the official FAQ). A pass skips a player with no
 *     cards in hand, so a Partisan with none does not get it (issue #242).
 *   - Warlord is blocked by Weapon Outrage (the card), Tyrant by none (the FAQ), Keeper by Relic,
 *     Empath by Psionic, and Tycoon by Material or Fuel, either one.
 *   - Partisan Seizing may Provoke Outrage with any type not yet Outraged, held or not.
 *   - Spy: a tie for highest is the giver's choice (the FAQ), and with no numbered card in hand
 *     it cannot be taken (the FAQ: only Event cards, nothing happens). The log does not name the
 *     cards, which are hidden in hands.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `events.ts` or `module.ts`: they
 * import it. The objective's `advance` is passed in.
 */

import {
  CardLocation,
  Continue as C,
  INFORMANTS,
  Prelude,
  RESOURCES,
  TurnModule,
  clearOutrage,
  contentsOf,
  courtCard,
  hasGuild,
  isOutraged,
  isSuitCard,
  move,
  parseCardId,
  place,
  CourtPile,
  provokeOutrage,
  startsPassSkips,
} from '@arcs/engine'
import type { Action, Ambition, FactionId, GameState, Resource, RuleResult, Suit } from '@arcs/engine'

import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players. */
export const PARTISAN_OBJECTIVE: Readonly<Record<number, number>> = { 2: 12, 3: 11, 4: 10 }

/** "Advance 1 each time you get the initiative marker in any way." */
export const FOR_THE_INITIATIVE = 1

/** "Advance 2 each time you win an ambition where you don't have Outrage for the resource it counts." */
export const FOR_A_CLEAN_WIN = 2

/** Partisan Seizing, the Partisan's ability card. It is not a Court card: the fate holds it. */
export const PARTISAN_SEIZING = 'f06-03'

/** Partisan Seizing, the law, for every player: a Partisan kept for Act II brings it into force. */
export const PARTISAN_SEIZING_LAW = 'f06-16'

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

export function partisan(state: GameState): FactionId | undefined {
  const fates = campaignState(state).fates
  return state.factions.find((f) => fates[f] === 'partisan')
}

export const isPartisan = (state: GameState, faction: FactionId): boolean =>
  campaignState(state).fates[faction] === 'partisan'

/** Whether `faction` seizes by Partisan Seizing: by the Partisan's own, or by the law on every player. */
const seizesByOutrage = (state: GameState, faction: FactionId): boolean =>
  isPartisan(state, faction) || lawInForce(state, PARTISAN_SEIZING_LAW)

// --- setup ---------------------------------------------------------------------------------------

/** Setup step 2C for the Partisan: Informants, and Partisan Seizing, which the fate itself holds. */
export function setUpPartisan(state: GameState, faction: FactionId): GameState {
  const start = PARTISAN_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Partisan has no objective for ${state.factions.length} players`)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Partisan: Sow Division in the Reach`,
      `${faction} gained Informants and Partisan Seizing`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [INFORMANTS], CourtPile.secured(faction)),
  }
  return withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } })
}

// --- the objective -----------------------------------------------------------------------------

/**
 * The Outrage that stops a win of each ambition from advancing the objective. Edenguard comes with
 * Act III, where no Partisan has this objective: its own two resources are here for the record.
 */
export const BLOCKED_BY: Readonly<Record<Ambition, readonly Resource[]>> = {
  Tycoon: ['Material', 'Fuel'],
  Edenguard: ['Material', 'Fuel'],
  Tyrant: [],
  Warlord: ['Weapon'],
  Keeper: ['Relic'],
  Empath: ['Psionic'],
  Blightkin: ['Psionic'],
}

/** "Appeal to Your Supporters": 2 for a win where no Outrage blocks it, else nothing. */
export function partisanAdvance(state: GameState, faction: FactionId, ambition: Ambition): number {
  return BLOCKED_BY[ambition].some((r) => isOutraged(state, faction, r)) ? 0 : FOR_A_CLEAN_WIN
}

const LOYAL_CARDS = ['f06-05', 'f06-06', 'f06-07', 'f06-08', 'f06-09']
const LOYAL_NAMED = 'the 5 Loyal cards (Engineers, Pilots, Marines, Empaths and Keepers)'

/**
 * The Partisan in Act I: its setup, the half of its objective a win moves, and its Resolution card
 * (`f06-04`). The initiative's half moves where the initiative does (below).
 */
export const PARTISAN_ACT_ONE: FateAct = {
  setUp: (state, faction, then) => ({ state: setUpPartisan(state, faction), continue: C.then(then) }),
  onWin: (state, faction, win) => ({
    by: partisanAdvance(state, faction, win.ambition),
    why: `winning ${win.ambition} without its Outrage`,
  }),
  resolve: (state, faction, completed) => {
    if (completed) {
      return [
        { kind: 'to-court-deck', cards: LOYAL_CARDS, named: LOYAL_NAMED },
        { kind: 'gain', card: 'f06-10', named: 'Galactic Bards' },
        { kind: 'scrap', cards: ['f06-11', 'f06-12', 'f06-13', 'f06-14'], named: 'Spacing Union, Arms Union and the 2 Outrage Spreads' },
      ]
    }
    const outrage = state.outraged[faction] ?? []
    return [
      { kind: 'scrap', cards: LOYAL_CARDS, named: LOYAL_NAMED },
      {
        kind: 'to-court-deck',
        cards: ['f06-10', 'f06-11', 'f06-12', 'f06-13', 'f06-14'],
        named: 'Galactic Bards, Spacing Union, Arms Union and the 2 Outrage Spreads',
      },
      {
        kind: 'custom',
        text: `scrap Partisan Seizing and clear their Outrage${outrage.length === 0 ? ', of which they had none' : ` (${list(outrage)})`}`,
        cards: [PARTISAN_SEIZING],
        // Partisan Seizing is the fate's (`isPartisan`), and a player who failed takes another
        // fate, so scrapping it moves nothing. Clearing returns the agents on the Outrage slots.
        apply: (s) => clearOutrage(s, faction, s.outraged[faction] ?? []),
      },
    ]
  },
}

/**
 * "Sow Division in the Reach": after a step that may move the initiative marker, 1 if it came to
 * the Partisan from another player. Act I's objective card: one kept for Act II has another.
 */
export function afterInitiative(before: GameState, result: RuleResult, advance: Advance): RuleResult {
  const who = result.state.act === 1 ? partisan(result.state) : undefined
  if (who === undefined) return result
  const was = before.initiativeOrder[0]
  const now = result.state.initiativeOrder[0]
  if (now !== who || was === who) return result
  return { ...result, state: advance(result.state, who, FOR_THE_INITIATIVE, 'getting the initiative') }
}

/**
 * After a pass: as `afterInitiative`, and if it stopped at a Partisan with no cards in hand, where
 * their marker should stand is noted. The marker is not theirs then: a pass gives it to a player
 * with cards (rulebook 5.1.2, issue #242). Only a game recorded before the engine did so
 * (`PASS_SKIPS`) has such a stop, and it replays with the advance it was played with.
 */
export function afterPass(before: GameState, result: RuleResult, advance: Advance): RuleResult {
  const next = afterInitiative(before, result, advance)
  const who = partisan(before)
  if (next === result || who === undefined) return next
  if (contentsOf(before.cards, CardLocation.hand(who)).length > 0) return next
  const { markerOwed, objectives } = campaignState(before)
  const owed = markerOwed?.[who] ?? objectives[who] ?? 0
  return { ...next, state: withCampaignState(next.state, { markerOwed: { ...markerOwed, [who]: owed } }) }
}

/**
 * Before a lead or a pass: if it is the one a game goes over to the rule at (`startsPassSkips`), a
 * Partisan's marker goes back to where it should stand. Only in Act I, as the act's end settles
 * what it is worth. An objective completed by such an advance is open again.
 */
export function rightMarker(state: GameState, action: Action, setBack: Advance): GameState {
  const who = partisan(state)
  const { markerOwed, objectives } = campaignState(state)
  const owed = who === undefined ? undefined : markerOwed?.[who]
  if (who === undefined || owed === undefined || state.act !== 1 || !startsPassSkips(state, action)) return state
  const by = owed - (objectives[who] ?? 0)
  const settled = withCampaignState(state, { markerOwed: undefined })
  return by > 0 ? setBack(settled, who, by, 'getting the initiative with no cards in hand') : settled
}

// --- Partisan Seizing --------------------------------------------------------------------------

/** The types a player may Provoke Outrage with to seize: any not yet Outraged. */
export function provokable(state: GameState, faction: FactionId): readonly Resource[] {
  return RESOURCES.filter((r) => !isOutraged(state, faction, r))
}

/**
 * The seize check, for the Partisan, and for every player once the law is in force. The base rules
 * ask first (Galactic Bards, a seize already made, Lattice Spies); this takes away the seize by
 * discarding a card and offers the seize by Provoking Outrage in its place. Undefined for anyone
 * else, who seizes as the base rules say.
 */
export function partisanCheckSeize(state: GameState, action: Action): RuleResult | undefined {
  const faction = action['faction'] as FactionId
  if (!seizesByOutrage(state, faction)) return undefined
  const pips = action['pips'] as number
  const suit = action['suit'] as Suit
  const base = TurnModule.perform(state, action)
  const cont = base.continue
  // Galactic Bards asks first and comes back here; a seize already made goes on to the Prelude.
  if (cont.kind === 'ask' && cont.actions.some((a) => a.type === 'turn/bards-declare')) return base
  if (state.seized !== undefined || state.initiativeOrder[0] === faction) return base
  const provokes: Action[] = provokable(state, faction).map((resource) => ({
    type: 'campaign/partisan-seize',
    faction,
    resource,
    pips,
    suit,
    label: `Seize by provoking ${resource} Outrage`,
  }))
  const kept = cont.kind === 'ask' ? cont.actions.filter((a) => a.type === 'turn/lattice-seize') : []
  if (provokes.length === 0 && kept.length === 0) {
    return { state, continue: C.then(Prelude(faction, suit, pips)) }
  }
  return {
    state,
    continue: C.ask(
      faction,
      [...provokes, ...kept, { type: 'turn/skip-seize', faction, pips, suit, label: 'Do not seize' }],
      `${faction} may seize with Partisan Seizing`,
    ),
  }
}

/** "Seize the initiative when you play a card if you choose to Provoke Outrage." */
export function performPartisanSeize(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource
  if (!seizesByOutrage(state, faction)) throw new Error(`${faction} does not seize by Partisan Seizing`)
  if (state.seized !== undefined) throw new Error('the initiative has already been seized')
  if (isOutraged(state, faction, resource)) throw new Error(`${faction} is already Outraged at ${resource}`)
  const provoked = provokeOutrage(state, faction, resource)
  return {
    state: said({ ...provoked, seized: faction }, `${faction} seized the initiative with Partisan Seizing`),
    continue: C.then(Prelude(faction, action['suit'] as Suit, action['pips'] as number)),
  }
}

// --- Informants: Spy ---------------------------------------------------------------------------

const handOf = (state: GameState, faction: FactionId): readonly string[] =>
  contentsOf(state.cards, CardLocation.hand(faction))

/** The action cards of highest number in a hand: the ties among the numbered ones. */
export function highest(state: GameState, faction: FactionId): readonly string[] {
  const numbered = handOf(state, faction).filter(isSuitCard)
  const top = Math.max(0, ...numbered.map((id) => parseCardId(id).strength))
  return numbered.filter((id) => parseCardId(id).strength === top)
}

/** For the `altReady` hook: Spy is open once a turn, to a holder with a numbered card in hand. */
export function spyReady(state: GameState, faction: FactionId, alt: string): boolean | undefined {
  if (alt !== 'spy') return undefined
  return !state.usedThisTurn.includes(INFORMANTS) && highest(state, faction).length > 0
}

export function takesSpy(action: Action): boolean {
  return action.type === 'action/guild-alt' && action['alt'] === 'spy'
}

/** "Give your action card of highest number to a Rival": which rival, and which of a tie. */
export function performSpy(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  if (!hasGuild(state, faction, INFORMANTS)) throw new Error(`${faction} does not hold Informants`)
  const cards = highest(state, faction)
  if (cards.length === 0) throw new Error(`${faction} has no numbered action card to give`)
  const options: Action[] = state.factions
    .filter((r) => r !== faction)
    .flatMap((to) =>
      cards.map((card) => ({
        type: 'campaign/spy-give',
        faction,
        to,
        card,
        then,
        label: `Give ${to} your ${card}`,
      })),
    )
  return {
    state: { ...state, usedThisTurn: [...state.usedThisTurn, INFORMANTS] },
    continue: C.ask(faction, options, `Spy with ${courtCard(INFORMANTS).name}: give a rival your highest card`),
  }
}

/** "After you do, they must give you their action card of highest number." A tie is theirs to break. */
export function performSpyGive(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const to = action['to'] as FactionId
  const card = action['card'] as string
  const then = action['then'] as Action
  if (!highest(state, faction).includes(card)) throw new Error(`${card} is not ${faction}'s highest card`)
  const given = said(
    { ...state, cards: move(state.cards, card, CardLocation.hand(to)) },
    `${faction} gave ${to} an action card with Informants`,
  )
  const back = highest(given, to)
  const returns = back.map((c) => ({ type: 'campaign/spy-return', faction: to, to: faction, card: c, then, label: `Give ${faction} your ${c}` }))
  if (returns.length === 1) return performSpyReturn(given, returns[0]!)
  return { state: given, continue: C.ask(to, returns, `Informants: give ${faction} your highest card`) }
}

export function performSpyReturn(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const to = action['to'] as FactionId
  const card = action['card'] as string
  if (!highest(state, faction).includes(card)) throw new Error(`${card} is not ${faction}'s highest card`)
  return {
    state: said({ ...state, cards: move(state.cards, card, CardLocation.hand(to)) }, `${faction} gave ${to} an action card back`),
    continue: C.then(action['then'] as Action),
  }
}
