/**
 * The Partisan kept for Act II, and People's Hero (docs/29 section 4).
 *
 *   - **Setup** (objective card `f06-15`, setup side): Partisan Seizing becomes a law, for every
 *     player, in place of the Partisan's own (`partisan.ts`). The Partisan gains People's Hero.
 *     Outrage is kept between acts, so what they provoked in Act I comes with them.
 *   - **Objective**, 18, 14 or 12 for two, three or four players: 1 for each action card they play
 *     while they have the initiative, and when they return an Outrage with People's Hero, 1 for each
 *     Guild card they have.
 *   - **People's Hero** (lore, `f06-17`): when its holder declares an ambition, they may clear 1
 *     Outrage of a type in which they hold more Guild cards than each rival.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 4 settles:
 *
 *   - **They have the initiative** if they hold the marker as the card is played, which is the lead.
 *     The play they seize with comes before the marker does, and does not count.
 *   - **Every declaration offers People's Hero**, once for each and not once a turn: the lead's,
 *     Galactic Bards', and any other a rule lets its holder make.
 *   - **More than each rival** is strict, so a holder with no Guild card of the type never qualifies.
 *   - **The Guild cards of the advance** are of every type, counted once the Outrage is cleared.
 *   - **Only the Partisan's own use advances.** The card is lore, so another player may come to hold
 *     it. They clear their own Outrage, and no marker moves.
 *
 * The Resolution card is `PARTISAN_ACT_TWO.resolve`. The cards it names are Act III's
 * (`terror.ts`), and the law stays in force whichever side it is.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts` or `module.ts`: they import it. The
 * objective's `advance` is passed in.
 */

import {
  Continue as C,
  PEOPLES_HERO,
  RESOURCES,
  clearOutrage,
  courtCard,
  hasLore,
  isOutraged,
  outragedResources,
  securedCards,
} from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { PARTISAN_SEIZING_LAW, isPartisan } from './partisan.js'
import { campaignState, withCampaignState } from './state.js'
import { GUILDS_DECRY_TERROR } from './terror.js'

/** Where the objective marker starts, by the number of players. */
export const PARTISAN_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 18, 3: 14, 4: 12 }

/** For each action card played while they have the initiative. */
export const FOR_A_CARD_PLAYED = 1

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Whether `faction` plays the Partisan in Act II, so that this file's objective is theirs. */
const partisanOfActTwo = (state: GameState, faction: FactionId): boolean => state.act === 2 && isPartisan(state, faction)

// --- the act ---------------------------------------------------------------------------------------

function setUpPartisan(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = PARTISAN_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Partisan has no Act II objective for ${state.factions.length} players`)
  const { laws, objectives } = campaignState(state)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Partisan: Show Your Leadership`,
      'The Partisan Seizing law is in force for every player',
      `${faction} gained People's Hero`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), PEOPLES_HERO] },
  }
  return {
    state: withCampaignState(next, {
      laws: [...(laws ?? []), PARTISAN_SEIZING_LAW],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

/** The Partisan in Act II: its setup and its Resolution card (`f06-18`). Its objective moves in play. */
export const PARTISAN_ACT_TWO: FateAct = {
  setUp: setUpPartisan,
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'edict', id: GUILDS_DECRY_TERROR, on: true, named: 'Guilds Decry Terror' },
          { kind: 'to-court-deck', cards: ['f06-20', 'f06-21'], named: 'the 2 Terror Strikes' },
          { kind: 'scrap', cards: ['f06-22', 'f06-23'], named: 'Spacing Union and Arms Union' },
        ]
      : [
          { kind: 'scrap', cards: [GUILDS_DECRY_TERROR, 'f06-20', 'f06-21'], named: 'Guilds Decry Terror and the 2 Terror Strikes' },
          { kind: 'to-court-deck', cards: ['f06-22', 'f06-23'], named: 'Spacing Union and Arms Union' },
        ],
}

// --- the initiative --------------------------------------------------------------------------------

/**
 * After an action card is played: 1 to a Partisan who held the initiative marker as they played it.
 * Only the player with the marker leads, and it moves when a round ends or its holder passes, so
 * the lead is the one play that asks (`module.ts`).
 */
export function afterCardPlayed(before: GameState, action: Action, result: RuleResult, advance: Advance): RuleResult {
  const faction = action['faction'] as FactionId
  if (!partisanOfActTwo(before, faction) || before.initiativeOrder[0] !== faction) return result
  return { ...result, state: advance(result.state, faction, FOR_A_CARD_PLAYED, 'playing a card with the initiative') }
}

// --- People's Hero --------------------------------------------------------------------------------

/** One Outrage of a holder's, and how their Guild cards of its type stand against the rivals'. */
export interface HeroOutrage {
  readonly resource: Resource
  /** The Guild cards of the type the holder has. */
  readonly mine: number
  /** The most of the type any one rival has. */
  readonly most: number
  /** Whether People's Hero may clear it: the holder has more than each rival. */
  readonly open: boolean
}

/** Each Outrage `faction` has, in the order of the resources, and whether People's Hero may clear it. */
export function heroOutrages(state: GameState, faction: FactionId): readonly HeroOutrage[] {
  const count = (f: FactionId, resource: Resource): number =>
    securedCards(state, f).filter((id) => courtCard(id).suit === resource).length
  return RESOURCES.filter((r) => isOutraged(state, faction, r)).map((resource) => {
    const mine = count(faction, resource)
    const most = Math.max(0, ...state.factions.filter((f) => f !== faction).map((f) => count(f, resource)))
    return { resource, mine, most, open: mine > most }
  })
}

/** "When you declare an ambition": what the card's holder goes on to once the marker is placed. */
export function heroOnDeclare(state: GameState, faction: FactionId, then: Action): Action | undefined {
  if (!hasLore(state, faction, PEOPLES_HERO) || outragedResources(state, faction).length === 0) return undefined
  return { type: 'campaign/peoples-hero', faction, then }
}

/** "You may clear 1 Outrage": which, of those they have the most Guild cards of, or none. */
export function performPeoplesHero(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const outrages = heroOutrages(state, faction)
  const options: Action[] = outrages
    .filter((o) => o.open)
    .map(({ resource }) => ({
      type: 'campaign/hero-clear',
      faction,
      resource,
      then,
      label: `Clear ${resource} Outrage`,
    }))
  if (options.length === 0) {
    const types = list(outrages.map((o) => o.resource))
    return {
      state: said(state, `People's Hero: ${faction} has more Guild cards than each rival in no type they are Outraged at (${types})`),
      continue: C.then(then),
    }
  }
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'action/skip', faction, then, label: 'Clear none' }],
      'you may clear 1 Outrage of a type you have more Guild cards of than each rival',
    ),
  }
}

export function performHeroClear(state: GameState, action: Action, advance: Advance): RuleResult {
  const faction = action['faction'] as FactionId
  const resource = action['resource'] as Resource
  const then = action['then'] as Action
  if (!hasLore(state, faction, PEOPLES_HERO)) throw new Error(`${faction} does not hold People's Hero`)
  if (!heroOutrages(state, faction).some((o) => o.resource === resource && o.open)) {
    throw new Error(`People's Hero cannot clear ${resource} Outrage for ${faction}`)
  }
  const cleared = clearOutrage(said(state, `${faction} used People's Hero`), faction, [resource])
  if (!partisanOfActTwo(state, faction)) return { state: cleared, continue: C.then(then) }
  const cards = securedCards(cleared, faction).length
  return {
    state: advance(cleared, faction, cards, `returning an Outrage with ${cards} Guild card${cards === 1 ? '' : 's'}`),
    continue: C.then(then),
  }
}
