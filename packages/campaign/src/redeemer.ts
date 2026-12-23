/**
 * The Redeemer (Fate 19, Act III): a fate drawn for Act III, who collects Relics to destroy them
 * (docs/30 section 6.3).
 *
 *   - **Setup** (objective card, setup side), after the Flagship's Resettle, which every "C" fate's
 *     card opens with (`flagship-resettle.ts`): provoke Relic Outrage. Gain Ire of the Keepers. Add
 *     Rebuke of the Keepers to the rules booklet. Put Relic Fence on top of the Court deck. With
 *     two players, the Relics on the Keeper box go back to the supply.
 *   - **Objective**, 16, 14 or 12 for two, three or four players. After each scoring: 3 if they won
 *     Keeper or it was not declared, and if they won any ambition they may scrap any number of the
 *     Relics they have, for 2 each. At 0 with at least 1 Power, they win the campaign
 *     (`campaign-end.ts`).
 *   - **Ire of the Keepers** (lore): its holder cannot declare Keeper, and cannot tax their own
 *     cities on Relic planets they do not control.
 *   - **Rebuke of the Keepers** (Edict 70): with Keeper declared, a Redeemer who is not winning it
 *     loses Power equal to its first place. With Keeper not declared, the player with the most
 *     Relics may declare it, but never the Redeemer.
 *   - **Relic Fence** (Guild, Relic, 2 keys) is the base Court's card in another set.
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.3 settles:
 *
 *   - **Winning Keeper is first place untied**, were it scored now, the resources on the two-player
 *     boxes counted. A tie costs the Power, and so does nobody qualifying. What it costs is the
 *     first place of every marker on Keeper, with no city bonus, and it may go below 0.
 *   - **The most Relics is Relic tokens**, and not Relic cards. A tie for the most, or the Redeemer
 *     having it, means nobody declares.
 *   - **The Edict declares as a card would**, with the marker an ordinary declaration takes, and
 *     what answers a declaration follows. But it is on nobody's turn: no card is led for it, no
 *     Ideal goes with it or bars it, and there is no turn for Stone-Speakers to end. A Keeper
 *     declared so is not tested in the same Edict.
 *   - **Relics they have** are those in their slots, on a card that holds resources, in the First
 *     Regent's Trust, and the whole supply for the holder of the Relic Monopoly or Cartel. A Relic
 *     scrapped leaves the game.
 *   - **The Relic Cartel** has its holder's Rivals discard their Relics at the same time as the
 *     Redeemer scraps theirs, so the player with the initiative chooses which is first. They are
 *     asked only where it changes how many Relics the Redeemer has. The Cartel's discard is part of
 *     the base scoring, and waits for this (`RuleHooks.cartelWaits`).
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it. So the
 * objective's `advance` is passed in, as it is to the Magnate's (`monopolies.ts`).
 */

import {
  Continue as C,
  CourtPile,
  FARSEERS,
  IRE_OF_THE_KEEPERS,
  REDEEMER_RELIC_FENCE,
  RELIC_CARTEL,
  ResourceSlot,
  afterDeclarePeek,
  cartelDiscard,
  cartelSupply,
  contentsOf,
  hasGuild,
  hasLore,
  isResourceToken,
  mayDeclare,
  metric,
  move,
  parseResourceToken,
  planetResource,
  provokeOutrage,
  remove,
  resourcesHad,
  rivalHoldings,
  rules,
  slotKeys,
  slotOwner,
  supplyOf,
  takeAmbitionMarker,
} from '@arcs/engine'
import type { Action, Ambition, AmbitionWin, FactionId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { frozenOf } from './edicts.js'
import { onTop } from './effects.js'
import type { Advance, FateAct } from './fate-acts.js'
import { hoardTokens } from './pirate.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players. */
export const REDEEMER_OBJECTIVE: Readonly<Record<number, number>> = { 2: 16, 3: 14, 4: 12 }

/** Edict 70, in the rules booklet from the Redeemer's setup. */
export const REBUKE_OF_THE_KEEPERS = 'f19-03'

/** "Subdue the Keepers": what winning Keeper is worth, or its not being declared. */
export const FOR_SUBDUING_KEEPERS = 3

/** "Shatter the Relics": what each Relic scrapped is worth. */
export const FOR_A_RELIC = 2

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

const isRelic = (token: string): boolean => isResourceToken(token) && parseResourceToken(token).resource === 'Relic'

/**
 * The player who is the Redeemer, with the act's setup done, if anyone is. A Redeemer dealt before
 * the fate was built has no marker, and is not one here.
 */
export function redeemer(state: GameState): FactionId | undefined {
  const { fates, objectives } = campaignState(state)
  return state.factions.find((f) => fates[f] === 'redeemer' && objectives[f] !== undefined)
}

// --- Setup ---------------------------------------------------------------------------------------

/** "With 2 players, return all Relics from the Keeper ambition box to the supply." */
function emptyKeeperBox(state: GameState): GameState {
  if (state.factions.length !== 2) return state
  const boxes = ResourceSlot.ambitionBoxes()
  const relics = state.resources.contents.has(boxes) ? contentsOf(state.resources, boxes).filter(isRelic) : []
  if (relics.length === 0) return said(state, 'The Keeper box holds no Relics')
  let resources = state.resources
  for (const id of relics) resources = move(resources, id, ResourceSlot.supply('Relic'))
  return said({ ...state, resources }, `${count(relics.length, 'Relic')} on the Keeper box went back to the supply`)
}

/** The setup side of the objective card, past the Flagship. */
function setUpRedeemer(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = REDEEMER_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Redeemer has no objective for ${state.factions.length} players`)
  const opened = said(state, `${faction} is the Redeemer: Subdue the Keepers and Shatter the Relics`)
  const provoked = provokeOutrage(opened, faction, 'Relic')
  const gained = emptyKeeperBox({
    ...said(
      provoked,
      `${faction} gained Ire of the Keepers`,
      'Rebuke of the Keepers joined the Edicts',
      'Relic Fence went on top of the Court deck',
    ),
    lores: { ...provoked.lores, [faction]: [...(provoked.lores[faction] ?? []), IRE_OF_THE_KEEPERS] },
    courtCards: onTop(provoked.courtCards, REDEEMER_RELIC_FENCE, CourtPile.deck()),
  })
  const { edicts, objectives } = campaignState(gained)
  return {
    state: withCampaignState(said(gained, `${faction}'s objective marker starts at ${start}`), {
      edicts: [...(edicts ?? []), REBUKE_OF_THE_KEEPERS],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

// --- Ire of the Keepers ---------------------------------------------------------------------------

/** For the `mayDeclare` hook: "You cannot declare the Keeper ambition." */
export function ireForbids(state: GameState, faction: FactionId, ambition: Ambition): false | undefined {
  return ambition === 'Keeper' && hasLore(state, faction, IRE_OF_THE_KEEPERS) ? false : undefined
}

/** For the `mayTaxLoyal` hook: "You cannot tax Loyal cities on Relic planets that you do not control." */
export function ireForbidsTax(state: GameState, faction: FactionId, system: SystemId): false | undefined {
  if (!hasLore(state, faction, IRE_OF_THE_KEEPERS) || planetResource(state, system) !== 'Relic') return undefined
  return rules(state, faction, system) ? undefined : false
}

// --- The objective -------------------------------------------------------------------------------

/** Whether a player would win an ambition were it scored now: the most by their own count, untied. */
export function isWinning(state: GameState, faction: FactionId, ambition: Ambition): boolean {
  const mine = metric(state, faction, ambition)
  return mine > 0 && rivalHoldings(state, faction, ambition).every((theirs) => theirs < mine)
}

const keeperDeclared = (state: GameState): boolean => state.declared.some((d) => d.ambition === 'Keeper')

/** "Subdue the Keepers": what a scoring is worth, by whether Keeper was declared and who won it. */
function subdued(table: GameState, wonKeeper: boolean): Advance | undefined {
  if (!keeperDeclared(table)) return { by: FOR_SUBDUING_KEEPERS, why: 'Keeper not being declared' }
  return wonKeeper ? { by: FOR_SUBDUING_KEEPERS, why: 'winning Keeper' } : undefined
}

/** What "Subdue the Keepers" would be worth with the table as it stands. */
export const subduedNow = (state: GameState, faction: FactionId): Advance | undefined =>
  subdued(state, isWinning(state, faction, 'Keeper'))

/** Relics the Redeemer has in one place: a slot of theirs each, or a card's or the supply's all together. */
export interface RelicsHeld {
  readonly tokens: readonly string[]
  /** Where they are, as the question and the log say it. */
  readonly place: string
  /** What a slot costs to raid, which tells one of their slots from another. */
  readonly keys?: number
}

/**
 * Every Relic a player has, by where it is. A slot that a city came back to cover in the scoring
 * still has its Relic, which the player has yet to see to.
 */
export function relicsHeld(state: GameState, faction: FactionId): readonly RelicsHeld[] {
  const slots = [...state.resources.at]
    .filter(([token, at]) => isRelic(token) && slotOwner(at) === faction && !at.startsWith('released:'))
    .map(([token, at]) => ({ tokens: [token], place: 'their slots', keys: slotKeys(at) }))
    .sort((a, b) => a.keys - b.keys)
  const frozen = frozenOf(state, faction).filter(({ token }) => isRelic(token))
  const cards = [...new Set(frozen.map(({ from }) => from))].map((from) => ({
    tokens: frozen.filter((o) => o.from === from).map(({ token }) => token),
    place: `the ${from}`,
  }))
  const hoard = hoardTokens(state, faction).filter(isRelic)
  const supply = cartelSupply(state, faction, 'Relic') > 0 ? supplyOf(state.resources, 'Relic') : []
  return [
    ...slots,
    ...cards,
    ...(hoard.length === 0 ? [] : [{ tokens: hoard, place: 'the Pirate Hoard' }]),
    ...(supply.length === 0
      ? []
      : [{ tokens: supply, place: hasGuild(state, faction, RELIC_CARTEL) ? 'the Relic Cartel' : 'the Relic Monopoly' }]),
  ]
}

const relicsHad = (state: GameState, faction: FactionId): number =>
  relicsHeld(state, faction).reduce((n, { tokens }) => n + tokens.length, 0)

/** "If you won any ambitions": first place in at least one, by the wins of the scoring just done. */
const wonAny = (state: GameState, faction: FactionId): boolean =>
  state.ambitionWins.some((win: AmbitionWin) => win.faction === faction)

/**
 * For the `cartelWaits` hook: whether the Relic Cartel's discard waits for `afterScoring`, as it
 * does while the Redeemer may scrap Relics after this scoring.
 */
export function relicCartelWaits(scored: GameState, resource: Resource): true | undefined {
  if (resource !== 'Relic') return undefined
  const faction = redeemer(scored)
  return faction !== undefined && wonAny(scored, faction) ? true : undefined
}

/**
 * The step after scoring: the Relic Cartel's discard, which has waited for it, and "Shatter the
 * Relics". The player with the initiative is asked which is first, where that changes how many
 * Relics the Redeemer has.
 *
 * Each answer either asks again or goes on to `then`, the scoring's own next step, with no step of
 * its own between: a player's resource board, owed for a city that came home, opens before any
 * other step (`rules/gains.ts`), and this comes first.
 */
function afterScoring(state: GameState, faction: FactionId, then: Action): RuleResult {
  if (!wonAny(state, faction)) return { state, continue: C.then(then) }
  const discarded = cartelDiscard(state, 'Relic')
  const [first, after] = [relicsHad(state, faction), relicsHad(discarded, faction)]
  if (first === after) return scrapAsk(discarded, faction, false, then)

  const holder = state.initiativeOrder[0]!
  const lost = after < first
  const options: Action[] = [
    {
      type: 'campaign/redeemer-cartel-first',
      faction: holder,
      redeemer: faction,
      then,
      label: lost
        ? `The Relic Cartel first: ${faction} discards ${count(first - after, 'Relic')} and cannot scrap ${first - after === 1 ? 'it' : 'them'}`
        : `The Relic Cartel first: ${count(after - first, 'Relic')} of the other players' go onto it, and ${faction} may scrap them`,
    },
    {
      type: 'campaign/redeemer-first',
      faction: holder,
      redeemer: faction,
      then,
      label: `The Redeemer first: ${faction} may scrap only the ${count(first, 'Relic')} they have now`,
    },
  ]
  return {
    state,
    continue: C.ask(
      holder,
      options,
      "you have the initiative, so choose which is first: the Relic Cartel's discard, or the Redeemer's scrap",
    ),
  }
}

/** The scrap is over: the Relic Cartel's discard, if it was to come last, and on. */
const scrapped = (state: GameState, cartel: boolean, then: Action): RuleResult => ({
  state: cartel ? cartelDiscard(state, 'Relic') : state,
  continue: C.then(then),
})

/** One Relic at a time, until the Redeemer is done or has none left. `cartel`: its discard is last. */
function scrapAsk(state: GameState, faction: FactionId, cartel: boolean, then: Action): RuleResult {
  const held = relicsHeld(state, faction)
  if (held.length === 0) return scrapped(state, cartel, then)
  const options: Action[] = held.map(({ tokens, place, keys }) => ({
    type: 'campaign/redeemer-scrap',
    faction,
    token: tokens[0]!,
    cartel,
    then,
    label:
      keys === undefined
        ? `Scrap 1 from ${place}${tokens.length === 1 ? '' : ` (${tokens.length} there)`}`
        : `Scrap the one in your ${keys}-key slot`,
  }))
  const left = campaignState(state).objectives[faction] ?? 0
  return {
    state,
    continue: C.ask(
      faction,
      [...options, { type: 'campaign/redeemer-scrapped', faction, cartel, then, label: 'Done' }],
      `you won an ambition, so you may scrap any of your Relics, to advance ${FOR_A_RELIC} for each (${left} to go)`,
    ),
  }
}

function performScrap(state: GameState, action: Action, advance: Advancing): RuleResult {
  const faction = action['faction'] as FactionId
  const token = action['token'] as string
  const from = relicsHeld(state, faction).find(({ tokens }) => tokens.includes(token))
  if (redeemer(state) !== faction || !wonAny(state, faction) || from === undefined) {
    throw new Error(`${faction} cannot scrap ${token} for the Redeemer's objective`)
  }
  const gone = said(
    { ...state, resources: remove(state.resources, token) },
    `${faction} scrapped a Relic from ${from.place}, out of the game`,
  )
  const next = advance(gone, faction, FOR_A_RELIC, 'scrapping a Relic')
  return scrapAsk(next, faction, action['cartel'] === true, action['then'] as Action)
}

// --- Rebuke of the Keepers ------------------------------------------------------------------------

/** The Power Rebuke of the Keepers would take from the Redeemer now: none with Keeper not declared. */
export function keepersRebuke(state: GameState, faction: FactionId): number {
  if (isWinning(state, faction, 'Keeper')) return 0
  return state.declared.filter((d) => d.ambition === 'Keeper').reduce((n, d) => n + d.marker.high, 0)
}

/** The player with more Relics than each other player, if one has. Tokens, and no Relic cards. */
function mostRelics(state: GameState): FactionId | undefined {
  const had = state.factions.map((faction) => ({ faction, relics: resourcesHad(state, faction, 'Relic') }))
  const most = Math.max(...had.map(({ relics }) => relics))
  const leaders = had.filter(({ relics }) => relics === most)
  return most > 0 && leaders.length === 1 ? leaders[0]!.faction : undefined
}

/**
 * The table between two rounds, for what a declaration there reads of a turn: nobody's turn, and no
 * card played. Whose turn it was and the round's plays otherwise stand until the next round begins.
 */
const betweenTurns = (state: GameState): GameState => ({ ...state, current: undefined, roundPlays: [] })

/** Who may declare Keeper by the Edict, or why nobody may. */
export function keeperByEdict(state: GameState): { readonly faction: FactionId } | { readonly why: string } {
  if (state.ambitionable.length === 0) return { why: 'no ambition marker is left to declare Keeper with' }
  const faction = mostRelics(state)
  if (faction === undefined) return { why: 'no player has the most Relics, so nobody may declare Keeper' }
  if (faction === redeemer(state)) return { why: `${faction}, the Redeemer, has the most Relics, so nobody may declare Keeper` }
  return mayDeclare(betweenTurns(state), faction, 'Keeper')
    ? { faction }
    : { why: `${faction} has the most Relics and cannot declare Keeper` }
}

function performRebuke(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const faction = redeemer(state)
  if (faction === undefined) return { state, continue: C.then(then) }
  if (keeperDeclared(state)) {
    const lost = keepersRebuke(state, faction)
    const next =
      lost === 0
        ? said(state, `${faction}, the Redeemer, is winning Keeper and lost no Power (Rebuke of the Keepers)`)
        : said(
            { ...state, power: { ...state.power, [faction]: (state.power[faction] ?? 0) - lost } },
            `${faction}, the Redeemer, is not winning Keeper and lost ${lost} Power (Rebuke of the Keepers)`,
          )
    return { state: next, continue: C.then(then) }
  }
  const by = keeperByEdict(state)
  if ('why' in by) return { state: said(state, `Rebuke of the Keepers: ${by.why}`), continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      by.faction,
      [
        { type: 'campaign/rebuke-declare', faction: by.faction, ambition: 'Keeper', then, label: 'Declare Keeper' },
        { type: 'action/skip', faction: by.faction, then, label: 'Do not declare' },
      ],
      'Rebuke of the Keepers: you have the most Relics, so you may declare Keeper',
    ),
  }
}

/** Keeper declared by the Edict, with the highest marker available, and what answers a declaration. */
function performRebukeDeclare(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const by = keeperByEdict(state)
  if (keeperDeclared(state) || !('faction' in by) || by.faction !== faction) {
    throw new Error(`${faction} may not declare Keeper by Rebuke of the Keepers`)
  }
  const declared = takeAmbitionMarker(betweenTurns(state), faction, 'Keeper')
  return {
    state: declared,
    continue: afterDeclarePeek(declared, faction, action['then'] as Action, hasGuild(state, faction, FARSEERS)),
  }
}

/** The Redeemer in Act III: its setup, what a scoring is worth, and the Relics scrapped after it. */
export const REDEEMER_ACT_THREE: FateAct = {
  setUp: setUpRedeemer,
  atScoring: (table, faction, { ambitionWins }) =>
    subdued(
      table,
      ambitionWins.some((win) => win.faction === faction && win.ambition === 'Keeper'),
    ),
  afterScoring,
}

type Advancing = (state: GameState, faction: FactionId, by: number, why: string) => GameState

/** The Redeemer's own actions, or undefined for one that is not theirs. */
export function perform(state: GameState, action: Action, advance: Advancing): RuleResult | undefined {
  const then = action['then'] as Action
  switch (action.type) {
    case 'campaign/redeemer-cartel-first':
      return scrapAsk(cartelDiscard(state, 'Relic'), action['redeemer'] as FactionId, false, then)
    case 'campaign/redeemer-first':
      return scrapAsk(state, action['redeemer'] as FactionId, true, then)
    case 'campaign/redeemer-scrap':
      return performScrap(state, action, advance)
    case 'campaign/redeemer-scrapped':
      return scrapped(state, action['cartel'] === true, then)
    case 'campaign/rebuke-of-the-keepers':
      return performRebuke(state, action)
    case 'campaign/rebuke-declare':
      return performRebukeDeclare(state, action)
    default:
      return undefined
  }
}
