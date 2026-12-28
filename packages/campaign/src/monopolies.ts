/**
 * The Magnate kept for Act II: the Monopolies, Monopoly Consent and War Profiteering (docs/29
 * section 8).
 *
 *   - **Setup** (objective card `f03-12`, setup side): the five Monopolies, one for each resource,
 *     come into play with nobody holding one. Gain Monopolies joins the Edicts, Monopoly Consent
 *     the Summit's rules and War Profiteering the laws.
 *   - **Objective**, 12 at any count of players: 1 each time they gain a Monopoly from the supply,
 *     and as a chapter ends 1 for each Monopoly they have.
 *   - **Gain Monopolies** (Edict 20, `f03-18`): for each resource, a player with more than half of
 *     what is in play takes its Monopoly.
 *   - **A Monopoly** (`f03-13` to `f03-17`) keeps the supply of its resource for its holder. It
 *     counts as theirs and cannot be spent.
 *   - **Monopoly Consent** (`f03-19`): a Summit moves a resource only with the consent of the
 *     player who has its Monopoly (`summit.ts` asks for it).
 *   - **War Profiteering** (law, `f03-20`): Warlord counts Weapons with the Trophies, for every
 *     player.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 8 settles:
 *
 *   - **The tokens stay in the supply**, as a Cartel's do, and the state keeps only who has each
 *     card. Everyone still gains that resource from there, and every reader of a Cartel's supply
 *     counts a Monopoly's (the `keepsSupply` hook). So nothing steals, raids or gives it.
 *   - **In play** is every token of the type but those on the two-player ambition boxes and those
 *     out of the game. A supply nobody has the Monopoly of is in play and is no player's.
 *   - **What a player has** is all of it: in their slots, on their cards and tiles, the Imperial
 *     Trust for the First Regent, and the supply they have a Monopoly on. Guild cards are not
 *     resources.
 *   - **A holder keeps the card** until another player has more than half. At most one can, so the
 *     edict asks nothing.
 *   - **Taking one from another player** is no gain from the supply, and does not advance (the
 *     FAQ).
 *   - **An empty supply** leaves the card where it is, and its holder is still asked for consent.
 *
 * The Resolution card is `MAGNATE_ACT_TWO.resolve`. In Act III a Monopoly can leave the game: with
 * the objective failed, each that nobody has; and with the Magnate kept, one of theirs after each
 * scoring (`economy.ts`). Nobody can have it again. What the two sides carry there is Prospectors
 * (`economy.ts`) and Extortion (`extortion.ts`).
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `summit.ts` or `module.ts`: they
 * import it.
 */

import { Continue as C, ResourceSlot, courtCard, isResourceToken, parseResourceToken, resourcesHad } from '@arcs/engine'
import type { Action, FactionId, GameState, Resource, RuleResult } from '@arcs/engine'

import { COURT_SCRAP, list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { interestsBack, isMagnate } from './magnate.js'
import { WITNESS_PSIONIC } from './pacifist.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'

/** The five Monopolies, in the order of their cards. */
export const MONOPOLIES: readonly { readonly id: string; readonly name: string; readonly resource: Resource }[] = [
  { id: 'f03-13', name: 'Material Monopoly', resource: 'Material' },
  { id: 'f03-14', name: 'Fuel Monopoly', resource: 'Fuel' },
  { id: 'f03-15', name: 'Relic Monopoly', resource: 'Relic' },
  { id: 'f03-16', name: 'Psionic Monopoly', resource: 'Psionic' },
  { id: 'f03-17', name: 'Weapon Monopoly', resource: 'Weapon' },
]

/** Gain Monopolies, Edict 20. */
export const GAIN_MONOPOLIES = 'f03-18'

/** Monopoly Consent, the card it adds to the Summit's rules. */
export const MONOPOLY_CONSENT = 'f03-19'

/** The War Profiteering law. */
export const WAR_PROFITEERING = 'f03-20'

/** Where the objective marker starts, the same at any count of players. */
export const MAGNATE_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 12, 3: 12, 4: 12 }

/** Corner the Market: "Advance 1 each time you gain a Monopoly from the supply." */
const FOR_A_MONOPOLY_GAINED = 1

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Whether the Monopolies are in play: from a kept Magnate's setup on. */
export const monopoliesInPlay = (state: Pick<GameState, 'ext'>): boolean => campaignState(state).monopolies !== undefined

/**
 * Who has the Monopoly on `resource`, or undefined while nobody does, as in a game without them.
 */
export const monopolist = (state: Pick<GameState, 'ext'>, resource: Resource): FactionId | undefined =>
  campaignState(state).monopolies?.[resource]

/**
 * Whether the Monopoly on `resource` is scrapped. Its card is moved nowhere else, so the scrap
 * alone ever holds one.
 */
export const monopolyScrapped = (state: Pick<GameState, 'courtCards'>, resource: Resource): boolean =>
  state.courtCards.at.get(MONOPOLIES.find((m) => m.resource === resource)!.id) === COURT_SCRAP

/** The Monopolies `faction` has, in the order of their cards. */
export const monopoliesOf = (state: Pick<GameState, 'ext'>, faction: FactionId): readonly Resource[] =>
  MONOPOLIES.filter(({ resource }) => monopolist(state, resource) === faction).map(({ resource }) => resource)

/** For the `keepsSupply` hook: a Monopoly's supply is its holder's, as a Cartel's is. */
export const monopolyKeeps = (state: GameState, faction: FactionId, resource: Resource): true | undefined =>
  monopolist(state, resource) === faction ? true : undefined

/** For the `warlordCountsWeapons` hook, and for the screens that say what Warlord counts. */
export const warProfiteering = (state: Pick<GameState, 'ext'>): boolean => lawInForce(state, WAR_PROFITEERING)

// --- the act -------------------------------------------------------------------------------------

function setUpMonopolies(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = MAGNATE_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Magnate has no Act II objective for ${state.factions.length} players`)
  const { edicts, laws, objectives } = campaignState(state)
  const next = said(
    state,
    `${faction} is the Magnate: Corner the Market`,
    'The 5 Monopolies are in play, each with the supply of its resource',
    'Gain Monopolies joined the Edicts',
    'Monopoly Consent is in play: a Summit moves a resource only with the consent of whoever has its Monopoly',
    'The War Profiteering law is in force: Warlord counts Weapons with the Trophies',
    `${faction}'s objective marker starts at ${start}`,
  )
  return {
    state: withCampaignState(next, {
      edicts: [...(edicts ?? []), GAIN_MONOPOLIES],
      laws: [...(laws ?? []), MONOPOLY_CONSENT, WAR_PROFITEERING],
      monopolies: {},
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

/**
 * The Magnate in Act II: its setup, what a chapter's end is worth, and its Resolution card
 * (`f03-21`).
 */
export const MAGNATE_ACT_TWO: FateAct = {
  setUp: setUpMonopolies,
  onChapterEnd: (state, faction) => {
    const held = monopoliesOf(state, faction).length
    return held === 0 ? undefined : { by: held, why: held === 1 ? 'their Monopoly' : `their ${held} Monopolies` }
  },
  resolve: (state, _faction, completed) => {
    if (completed) {
      return [
        { kind: 'gain', card: 'f03-22', named: 'Prospectors' },
        { kind: 'scrap', cards: [...CARTEL_CARDS, ...EXTORTIONS], named: 'the 5 Cartels and the 2 Extortions' },
        ...interestsBack(state),
      ]
    }
    const loose = MONOPOLIES.filter(({ resource }) => monopolist(state, resource) === undefined)
    const freed = CARTEL_CARDS.filter((id) => loose.some(({ resource }) => resource === courtCard(id).suit))
    const rest = CARTEL_CARDS.filter((id) => !freed.includes(id))
    const cartels = (ids: readonly string[]): string =>
      ids.length === CARTEL_CARDS.length ? 'the 5 Cartels' : `the ${list(ids.map((id) => courtCard(id).name))}`
    return [
      {
        kind: 'scrap',
        cards: ['f03-22', ...loose.map(({ id }) => id)],
        named: list(['Prospectors', ...loose.map(({ name }) => `the ${name}`)]),
      },
      ...(freed.length === 0 ? [] : [{ kind: 'to-court-deck' as const, cards: freed, named: cartels(freed) }]),
      ...(rest.length === 0 ? [] : [{ kind: 'scrap' as const, cards: rest, named: cartels(rest) }]),
      { kind: 'to-court-deck', cards: EXTORTIONS, named: 'the 2 Extortions' },
    ]
  },
}

/** The Magnate's five Cartels, set aside since Act I. Each is of the suit of its resource. */
const CARTEL_CARDS: readonly string[] = ['f03-07', 'f03-08', 'f03-09', 'f03-10', 'f03-11']
const EXTORTIONS: readonly string[] = ['f03-23', 'f03-24']

// --- Gain Monopolies -----------------------------------------------------------------------------

/** How much of `resource` is in play, to anyone or in the supply. A scrapped token is nowhere. */
export function inPlay(state: Pick<GameState, 'resources'>, resource: Resource): number {
  let n = 0
  for (const [id, at] of state.resources.at) {
    if (at === ResourceSlot.ambitionBoxes() || at === WITNESS_PSIONIC) continue
    if (isResourceToken(id) && parseResourceToken(id).resource === resource) n++
  }
  return n
}

/** Who has more than half of the `resource` in play, or undefined where nobody does. */
export function hasTheMost(state: GameState, resource: Resource): FactionId | undefined {
  const all = inPlay(state, resource)
  return state.factions.find((f) => resourcesHad(state, f, resource) * 2 > all)
}

/**
 * "For each resource type, a player takes the Monopoly card of its type if they have more than half
 * of the total resources of its type in play." The objective's `advance` is passed in.
 */
export function performMonopolies(
  state: GameState,
  action: Action,
  advance: (state: GameState, faction: FactionId, by: number, why: string) => GameState,
): RuleResult {
  const then = action['then'] as Action
  let next = state
  for (const { name, resource } of MONOPOLIES) {
    if (monopolyScrapped(next, resource)) continue
    const taker = hasTheMost(next, resource)
    const from = monopolist(next, resource)
    if (taker === undefined || taker === from) continue
    const share = `${resourcesHad(next, taker, resource)} of the ${inPlay(next, resource)} ${resource} in play`
    next = withCampaignState(
      said(next, `Gain Monopolies: ${taker} took the ${name} from ${from ?? 'the supply'}, with ${share}`),
      { monopolies: { ...campaignState(next).monopolies, [resource]: taker } },
    )
    if (from === undefined && isMagnate(next, taker)) {
      next = advance(next, taker, FOR_A_MONOPOLY_GAINED, `the ${name} from the supply`)
    }
  }
  if (next === state) next = said(state, 'Gain Monopolies: no Monopoly changed hands')
  return { state: next, continue: C.then(then) }
}
