/**
 * The Guardian (Fate 20, Act III): a fate drawn for Act III, who keeps Material and Fuel out of the
 * others' hands (docs/30 section 6.4).
 *
 *   - **Setup** (objective card, setup side), after the Flagship's Resettle, which every "C" fate's
 *     card opens with (`flagship-resettle.ts`): provoke Fuel Outrage and Material Outrage. With two
 *     players, the Material and Fuel on the ambition boxes go back to the supply. Place the
 *     Edenguard tile by Tycoon. Gain Green Vault and Ire of the Tycoons. Add Edenguard Ambition to
 *     the rules booklet.
 *   - **Objective**, 20, 18 or 16 for two, three or four players. At the end of each chapter: 1 for
 *     each Material or Fuel in their Captives, if they win Tyrant or it is not declared, and 1 for
 *     each Material and Fuel planet they control, if they win Edenguard or it is not declared. At 0
 *     with at least 1 Power, they win the campaign (`campaign-end.ts`).
 *   - **Edenguard Ambition** (law): a sixth ambition, to control the most Material and Fuel
 *     planets. A player who would declare Tycoon may declare it instead.
 *   - **Green Vault** (lore): when its holder takes Material or Fuel, they may put it in their
 *     Captives, even one taken for the Imperial Trust. There it is frozen, counts for both Tyrant
 *     and Tycoon, and goes back to the supply as Tyrant is scored.
 *   - **Ire of the Tycoons** (lore): its holder cannot declare Tycoon or gain Power from it, and
 *     cannot tax their own cities on Material and Fuel planets they do not control.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.4 settles:
 *
 *   - **Edenguard is scored as any ambition**, with ties, a second place and the city bonus, and
 *     its own marker. It is offered wherever Tycoon is, and both may be declared in a chapter. A
 *     First Regent counts the Empire's systems for it (`controls`), and nobody else does. The
 *     two-player boxes hold nothing for it.
 *   - **The objective counts the table as scoring began**, or winning Tyrant would empty the
 *     Captives first and pay nothing. Winning is first place untied.
 *   - **The Guardian still places in Tycoon**, and so may keep a Rival from a place.
 *   - **Taking** is any gain: from the supply, by a tax, stolen, or given in a Summit. It is one
 *     question for each gain, asked before their slots are settled, so that a resource with no slot
 *     to go to may be kept there. There is no limit on the Captives.
 *   - **The resources are the Captives of whoever put them there.** If the lore goes to another
 *     player they stay, as Captives that are not frozen: they count for Tyrant and the objective,
 *     and no longer for Tycoon, and are not there to be stolen.
 *   - **A War Demand, which takes Captives, may take one.** It goes to the First Regent's Captives.
 *   - **What spends or gives the player's own Captives** (Press Gang, Execute, Tyrant's Ego, a
 *     Summit) takes pieces alone. A frozen resource can be neither spent nor given (p27), and one
 *     no longer frozen is left where it is.
 *
 * The resources are in the resource tracker, in a pile at each player's Captives box
 * (`captiveTokens` in the engine), which this fate's setup registers.
 *
 * This file imports none of `laws.ts`, `edicts.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  GREEN_VAULT,
  IRE_OF_THE_TYCOONS,
  Location,
  ResourceSlot,
  captiveTokens,
  contentsOf,
  hasLore,
  heldTokens,
  isResourceToken,
  move,
  overflowThen,
  overflowTokens,
  parseResourceToken,
  planetResource,
  provokeOutrage,
  register,
  rules,
  slotKeys,
  slotsOf,
  spendToken,
} from '@arcs/engine'
import type { Action, Ambition, AmbitionWin, Continue, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { controls } from './control.js'
import { list } from './effects.js'
import type { Advance, FateAct } from './fate-acts.js'
import { campaignState, withCampaignState } from './state.js'
import { isWinning } from './winning.js'

/** Where the objective marker starts, by the number of players. */
export const GUARDIAN_OBJECTIVE: Readonly<Record<number, number>> = { 2: 20, 3: 18, 4: 16 }

/** The Edenguard Ambition law, in the rules booklet from the Guardian's setup. */
export const EDENGUARD_AMBITION = 'f20-04'

/** The two resources of the vault, and of Edenguard's planets, in the order they are said. */
const GREEN = ['Material', 'Fuel'] as const
type Green = (typeof GREEN)[number]

const isGreen = (r: Resource | undefined): r is Green => r === 'Material' || r === 'Fuel'

const isGreenToken = (token: string): boolean => isResourceToken(token) && isGreen(parseResourceToken(token).resource)

const of = (tokens: readonly string[], r: Green): readonly string[] => tokens.filter((t) => parseResourceToken(t).resource === r)

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** `2 Material and 1 Fuel`, of the tokens, leaving out what there is none of. */
const amounts = (tokens: readonly string[]): string =>
  list(GREEN.flatMap((r) => (of(tokens, r).length === 0 ? [] : [`${of(tokens, r).length} ${r}`])))

// --- Setup ---------------------------------------------------------------------------------------

/** The setup's step for a game of two: Material and Fuel on the ambition boxes go to the supply. */
function emptyTycoonBox(state: GameState): GameState {
  if (state.factions.length !== 2) return state
  const boxes = ResourceSlot.ambitionBoxes()
  const tokens = state.resources.contents.has(boxes) ? contentsOf(state.resources, boxes).filter(isGreenToken) : []
  if (tokens.length === 0) return said(state, 'The Tycoon box holds no Material or Fuel')
  let resources = state.resources
  for (const token of tokens) resources = spendToken(resources, token)
  return said({ ...state, resources }, `${amounts(tokens)} on the Tycoon box went back to the supply`)
}

/** The setup side of the objective card, past the Flagship. */
function setUpGuardian(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = GUARDIAN_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Guardian has no objective for ${state.factions.length} players`)
  const opened = said(state, `${faction} is the Guardian: Give Back to the Land and Guard the Reach's Splendor`)
  const cleared = emptyTycoonBox(provokeOutrage(provokeOutrage(opened, faction, 'Fuel'), faction, 'Material'))
  let { resources } = cleared
  for (const f of cleared.factions) resources = register(resources, Location.captives(f))
  const gained: GameState = {
    ...said(
      cleared,
      `${faction} gained Green Vault and Ire of the Tycoons`,
      'The Edenguard Ambition law is in force: who would declare Tycoon may declare Edenguard instead',
      `${faction}'s objective marker starts at ${start}`,
    ),
    resources,
    ambitions: cleared.ambitions.flatMap((a): readonly Ambition[] => (a === 'Tycoon' ? [a, 'Edenguard'] : [a])),
    lores: { ...cleared.lores, [faction]: [...(cleared.lores[faction] ?? []), GREEN_VAULT, IRE_OF_THE_TYCOONS] },
  }
  const { laws, objectives } = campaignState(gained)
  return {
    state: withCampaignState(gained, {
      laws: [...(laws ?? []), EDENGUARD_AMBITION],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

// --- Edenguard -----------------------------------------------------------------------------------

/**
 * The Material and Fuel planets a player controls, the Empire's the First Regent's (`controls`).
 */
export const greenPlanets = (state: GameState, faction: FactionId): readonly SystemId[] =>
  state.board.systems.filter((s) => isGreen(planetResource(state, s)) && controls(state, faction, s))

/**
 * For the `ambitionCount` hook: what Edenguard counts is the Fuel and Material planets controlled.
 */
export function edenguardCount(state: GameState, faction: FactionId, ambition: Ambition): number | undefined {
  return ambition === 'Edenguard' ? greenPlanets(state, faction).length : undefined
}

// --- Ire of the Tycoons --------------------------------------------------------------------------

/**
 * For the `mayDeclare` and `scoresPower` hooks: Tycoon may not be declared by the lore's holder,
 * and pays them no Power. They may declare Edenguard (FAQ).
 */
export function tycoonsForbid(state: GameState, faction: FactionId, ambition: Ambition): false | undefined {
  return ambition === 'Tycoon' && hasLore(state, faction, IRE_OF_THE_TYCOONS) ? false : undefined
}

/**
 * For the `mayTaxLoyal` hook, in the errata's sense: the lore's holder may not tax a city of their
 * own on a Material or Fuel planet they do not control.
 */
export function tycoonsForbidTax(state: GameState, faction: FactionId, system: SystemId): false | undefined {
  if (!hasLore(state, faction, IRE_OF_THE_TYCOONS) || !isGreen(planetResource(state, system))) return undefined
  return rules(state, faction, system) ? undefined : false
}

// --- Green Vault ---------------------------------------------------------------------------------

/** The player holding Green Vault, if anyone is. */
export function vaultHolder(state: GameState): FactionId | undefined {
  return state.factions.find((f) => hasLore(state, f, GREEN_VAULT))
}

/**
 * For the `alsoHolds` hook: the resources in its holder's Captives are frozen, and so count (p27).
 */
export function vaultHolding(state: GameState, faction: FactionId, resource: Resource): number | undefined {
  if (vaultHolder(state) !== faction) return undefined
  return isGreen(resource) ? of(captiveTokens(state.resources, faction), resource).length : 0
}

/** For the frozen resources a rival may steal or take (`frozenOf`, `edicts.ts`). */
export function vaultFrozen(state: GameState, faction: FactionId): readonly { token: string; from: string }[] {
  if (vaultHolder(state) !== faction) return []
  return captiveTokens(state.resources, faction).map((token) => ({ token, from: 'Green Vault' }))
}

/** The Material and Fuel a player has just taken or holds: in their slots, and waiting for one. */
const greenHeld = (state: GameState, faction: FactionId): readonly string[] =>
  [...overflowTokens(state.resources, faction), ...heldTokens(state.resources, slotsOf(state, faction))].filter(isGreenToken)

/**
 * The Material and Fuel Green Vault's holder has taken and not been asked about. None until the
 * `interrupt` has noted what they held as they gained the card, which they did not take.
 */
function unasked(state: GameState, faction: FactionId): readonly string[] {
  const noted = campaignState(state).vault
  if (noted === undefined || noted.holder !== faction) return []
  return greenHeld(state, faction).filter((t) => !noted.kept.includes(t))
}

/**
 * For the `beforeSettle` hook: Material or Fuel the lore's holder takes may go into their Captives.
 * Asked once of all that a gain brought, before their slots are settled: how many of each, the most
 * first, or none.
 */
export function vaultBeforeSettle(state: GameState, faction: FactionId, then: Action): Continue | undefined {
  if (vaultHolder(state) !== faction) return undefined
  const fresh = unasked(state, faction)
  if (fresh.length === 0) return undefined
  const [material, fuel] = [of(fresh, 'Material'), of(fresh, 'Fuel')]
  const one = fresh.length === 1
  const answer = (m: number, f: number): Action => {
    const put = [...material.slice(0, m), ...fuel.slice(0, f)]
    const what = one ? `the ${parseResourceToken(fresh[0]!).resource}` : amounts(put)
    const keep = one ? `Keep ${what}` : 'Keep them all'
    return {
      type: 'campaign/vault',
      faction,
      material: m,
      fuel: f,
      then,
      label: put.length === 0 ? keep : `Put ${what} in your Captives`,
    }
  }
  const answers = Array.from({ length: material.length + 1 }, (_, m) => Array.from({ length: fuel.length + 1 }, (_, f) => answer(m, f))).flat()
  const size = (a: Action): number => (a['material'] as number) + (a['fuel'] as number)
  answers.sort((a, b) => size(b) - size(a) || (b['material'] as number) - (a['material'] as number))
  return C.ask(
    faction,
    answers,
    `Green Vault: you took ${amounts(fresh)}. Put ${one ? 'it' : 'any of them'} in your Captives, frozen, or keep ${one ? 'it' : 'them'}?`,
  )
}

/**
 * For the `interrupt` hook, between steps. A player who has just gained Green Vault did not take
 * the Material and Fuel they already hold, which are noted. Those that have since left their slots
 * are forgotten, so that one taken again is asked about again.
 */
export function noteVault(state: GameState, next: Continue): RuleResult | undefined {
  const holder = vaultHolder(state)
  const noted = campaignState(state).vault
  if (holder === undefined) {
    return noted === undefined ? undefined : { state: withCampaignState(state, { vault: undefined }), continue: next }
  }
  const held = greenHeld(state, holder)
  if (noted === undefined || noted.holder !== holder) {
    return { state: withCampaignState(state, { vault: { holder, kept: held } }), continue: next }
  }
  const kept = noted.kept.filter((t) => held.includes(t))
  return kept.length === noted.kept.length
    ? undefined
    : { state: withCampaignState(state, { vault: { holder, kept } }), continue: next }
}

/** The answer: so many of each into the Captives, and the rest kept. */
function performVault(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (vaultHolder(state) !== faction) throw new Error(`${faction} does not hold Green Vault`)
  // One with no slot goes first, and then the ones that cost a raider least.
  const waiting = overflowTokens(state.resources, faction)
  const cost = (token: string): number => (waiting.includes(token) ? 0 : slotKeys(state.resources.at.get(token)!))
  const fresh = [...unasked(state, faction)].sort((a, b) => cost(a) - cost(b))
  const put = GREEN.flatMap((r) => {
    const [tokens, n] = [of(fresh, r), action[r === 'Material' ? 'material' : 'fuel'] as number]
    if (n > tokens.length) throw new Error(`${faction} has not just taken ${n} ${r}`)
    return tokens.slice(0, n)
  })
  let { resources } = state
  for (const token of put) resources = move(resources, token, Location.captives(faction))
  const kept = [...(campaignState(state).vault?.kept ?? []), ...fresh.filter((t) => !put.includes(t))]
  const next = withCampaignState(
    put.length === 0 ? state : said({ ...state, resources }, `${faction} put ${amounts(put)} in their Captives (Green Vault)`),
    { vault: { holder: faction, kept } },
  )
  return { state: next, continue: overflowThen(next, faction, action['then'] as Action) }
}

/**
 * Collecting for the Imperial Trust (p20): Material or Fuel taken from a rival may go into the lore
 * holder's Captives in place of the Trust. Their own, added to the Trust, is not taken.
 */
export const vaultTakes = (state: GameState, faction: FactionId, payer: FactionId, resource: Resource): boolean =>
  isGreen(resource) && payer !== faction && vaultHolder(state) === faction

/** The collected resource into the holder's Captives, in place of the Trust. */
export function collectIntoVault(state: GameState, faction: FactionId, token: string): GameState {
  return said(
    { ...state, resources: move(state.resources, token, Location.captives(faction)) },
    `${faction} put it in their Captives instead (Green Vault)`,
  )
}

// --- The objective -------------------------------------------------------------------------------

/**
 * What a chapter's end is worth, by which of the two ambitions they win on the table as it stands.
 */
function guarded(table: GameState, faction: FactionId, wins: (ambition: Ambition) => boolean): Advance | undefined {
  const pays = (ambition: Ambition): string | undefined =>
    !table.declared.some((d) => d.ambition === ambition) ? `${ambition} not declared` : wins(ambition) ? `${ambition} won` : undefined
  const [tyrant, edenguard] = [pays('Tyrant'), pays('Edenguard')]
  const captives = tyrant === undefined ? [] : captiveTokens(table.resources, faction)
  const planets = edenguard === undefined ? 0 : greenPlanets(table, faction).length
  const by = captives.length + planets
  if (by === 0) return undefined
  const parts = [
    ...(captives.length === 0 ? [] : [`${amounts(captives)} in their Captives with ${tyrant}`]),
    ...(planets === 0 ? [] : [`controlling ${planets} Material and Fuel planet${planets === 1 ? '' : 's'} with ${edenguard}`]),
  ]
  return { by, why: parts.join(', and ') }
}

/** What the chapter's end would be worth with the table as it stands. */
export const guardedNow = (state: GameState, faction: FactionId): Advance | undefined =>
  guarded(state, faction, (ambition) => isWinning(state, faction, ambition))

/** The Guardian in Act III: its setup and what a chapter's end is worth to its final objective. */
export const GUARDIAN_ACT_THREE: FateAct = {
  setUp: setUpGuardian,
  atScoring: (table, faction, { ambitionWins }) =>
    guarded(table, faction, (ambition) => ambitionWins.some((win: AmbitionWin) => win.faction === faction && win.ambition === ambition)),
}

/** The Guardian's own action, or undefined for one that is not theirs. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  return action.type === 'campaign/vault' ? performVault(state, action) : undefined
}
