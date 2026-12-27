/**
 * The Caretaker kept for Act III (Fate 5; docs/30 section 8.5). The Golems themselves are in
 * `caretaker.ts`, and what its Act II Resolution card carries here in `golem-worship.ts`.
 *
 *   - **Setup** (objective card, `f05-20`): add Golems Sate Their Appetite to the rules booklet.
 *     Every Sleeping Golem wakes, by the Golems law (`wakeAtSetup`).
 *   - **Grand ambitions** (`grand-ambitions.ts`), each by choice at a chapter's end. With a Golem,
 *     scrap 1 lore card they have that is not the Golem Hearth. And scrap 1 Golem they have, which
 *     may be after the lore card.
 *   - **Golems Sate Their Appetite** (Edict 10, `f05-21`). In turn order, each player must scrap 1
 *     Guild card for each Awake Golem they have, protected ones too. A player with none scraps the
 *     leftmost Guild card in the Court with agents on it, and those agents. Then every Sleeping
 *     Golem wakes.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **Having a Golem** is having one of either side, in a slot, on the Golem Hearth they hold or
 *     on Ancient Holdings.
 *   - **What is on a scrapped card** leaves it: resources go to the supply (the official FAQ), and
 *     a Golem on Ancient Holdings is discarded, so it falls Sleeping and goes to a Rival. The
 *     pieces on Blight Hunger come back at the end of this same scoring, and the ships on Warden's
 *     Levy go home, as with nobody to hold either card.
 *   - **A scrapped Gate Stations** leaves the cities at gates with no type, and one can still be
 *     taxed, for nothing. After Gate Ports the starports there still build and launch, and capture
 *     no one. Green Vault's resources stay Captives and are no longer frozen (the official FAQ).
 *   - **A scrapped Golem** is out of the game, and its Unstable card with it at once, wherever that
 *     is: the card's errata scrap it while its Golem is not in play.
 *   - **The edict** reads who has Awake Golems as it begins. The player chooses their own cards. A
 *     Golem they have no Guild card left for takes one from the Court, so a player with two Golems
 *     and one Guild card scraps that and one of the Court's. Every agent on it goes, whoever's, and
 *     the slot refills at once. With no such card nothing happens. The resources on a scrapped
 *     Merchant League or Arsenal Keepers go to the supply.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  ANCIENT_HOLDINGS,
  Continue as C,
  GATE_STATIONS,
  GOLEM_HEARTH,
  Location,
  PIRATE_HOARD,
  ResourceSlot,
  WELL_OF_EMPATHY,
  contentsOf,
  courtCard,
  courtSlots,
  loreCard,
  move,
  parseFigureId,
  parseResourceToken,
  register,
  securedCards,
  slotKeys,
  slotOwner,
  tokenName,
} from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, RuleResult } from '@arcs/engine'

import {
  GOLEM_SCRAP,
  UNSTABLE,
  caretaker,
  golemKind,
  golemName,
  golemsHeld,
  golemsInPlay,
  hearthGolems,
  isAwake,
  isGolem,
  setAwake,
} from './caretaker.js'
import { COUNCIL_SLOT, agentsOn, cardIn, leaveRow } from './court.js'
import { COURT_SCRAP, applyEffects, list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { chose, grandPower } from './grand-tests.js'
import type { GrandAmbition } from './grand-tests.js'
import { wellTokens } from './pacifist.js'
import { hoardTokens } from './pirate.js'
import { campaignState, withCampaignState } from './state.js'
import { scrapUnstable } from './unstable.js'

/** Golems Sate Their Appetite, the edict its setup adds. */
export const GOLEMS_SATE_THEIR_APPETITE = 'f05-21'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

// --- the grand ambitions: what may be scrapped ---------------------------------------------------

/** The lore cards the Caretaker may scrap: all they have but the Golem Hearth. */
export const loreToConsume = (state: Pick<GameState, 'lores'>, faction: FactionId): readonly string[] =>
  (state.lores[faction] ?? []).filter((id) => id !== GOLEM_HEARTH)

/** Golems a player has in one place, which the table can't tell apart where they sleep. */
interface GolemsAt {
  readonly golems: readonly string[]
  /** As the question says it: "the Awake Warrior Golem", or "a Sleeping Golem". */
  readonly what: string
  readonly where: string
}

/**
 * Every Golem a player has, by where it is. A slot that a city came back to cover in the scoring
 * still has its Golem, which the player has yet to see to.
 */
function golemsHad(state: GameState, faction: FactionId): readonly GolemsAt[] {
  const slots = [...state.resources.at]
    .filter(([token, at]) => isGolem(token) && slotOwner(at) === faction && !at.startsWith('released:'))
    .map(([golem, at]) => ({
      golem,
      where: at.startsWith('cardslot:') ? 'on Ancient Holdings' : `in your ${slotKeys(at)}-key slot`,
    }))
  const all = [...slots, ...hearthGolems(state, faction).map((golem) => ({ golem, where: 'on the Golem Hearth' }))]
  const awake = all.filter(({ golem }) => isAwake(state, golem))
  const asleep = all.filter(({ golem }) => !isAwake(state, golem))
  return [
    ...awake.map(({ golem, where }) => ({ golems: [golem], what: `the Awake ${golemName(golem)}`, where })),
    ...[...new Set(asleep.map(({ where }) => where))].map((where) => ({
      golems: asleep.filter((g) => g.where === where).map(({ golem }) => golem),
      what: 'a Sleeping Golem',
      where,
    })),
  ]
}

const golemCount = (state: GameState, faction: FactionId): number =>
  golemsHad(state, faction).reduce((n, { golems }) => n + golems.length, 0)

/** What this chapter pays, for a question: "3 Power for one, and 8 for both". */
const pays = (state: GameState): string => `${grandPower(state.chapter, 1)} Power for one grand ambition, and ${grandPower(state.chapter, 2)} for both`

const Decline = (faction: FactionId, asks: string, why: string, then: Action, label: string): Action => ({
  type: 'campaign/grand-decline',
  faction,
  asks,
  why,
  then,
  label,
})

const NO_GOLEM = 'no Golem'

const CONSUME: GrandAmbition = {
  asks: "Have a Golem, and scrap 1 of their lore cards at the chapter's end, not the Golem Hearth",
  fulfilled: (table, faction) => {
    const [golems, lore] = [golemCount(table, faction), loreToConsume(table, faction).length]
    if (golems === 0) return { met: false, why: NO_GOLEM }
    if (lore === 0) return { met: false, why: 'no lore card but the Golem Hearth' }
    return { met: true, why: `theirs to choose, with ${count(golems, 'Golem')} and ${count(lore, 'lore card')} to scrap` }
  },
  choose: (state, faction, then) => {
    if (golemCount(state, faction) === 0) return { why: NO_GOLEM }
    const lore = loreToConsume(state, faction)
    if (lore.length === 0) return { why: 'no lore card but the Golem Hearth' }
    return C.ask(
      faction,
      [
        ...lore.map((card): Action => ({ type: 'campaign/consume-lore', faction, card, then, label: `Scrap ${loreCard(card).name}` })),
        Decline(faction, CONSUME.asks, 'scrapped no lore card', then, 'Scrap no lore card'),
      ],
      `You have a Golem, so you may scrap 1 of your lore cards, out of the game. Chapter ${state.chapter} pays ${pays(state)}`,
    )
  },
}

const SILENCE: GrandAmbition = {
  asks: "Scrap 1 of their Golems at the chapter's end",
  fulfilled: (table, faction) => {
    const golems = golemCount(table, faction)
    return golems === 0
      ? { met: false, why: NO_GOLEM }
      : { met: true, why: `theirs to choose, with ${count(golems, 'Golem')} to scrap` }
  },
  choose: (state, faction, then) => {
    const had = golemsHad(state, faction)
    if (had.length === 0) return { why: NO_GOLEM }
    return C.ask(
      faction,
      [
        ...had.map(
          ({ golems, what, where }): Action => ({
            type: 'campaign/silence-golem',
            faction,
            golem: golems[0]!,
            then,
            label: `Scrap ${what} ${where}${golems.length === 1 ? '' : ` (${golems.length} there)`}`,
          }),
        ),
        Decline(faction, SILENCE.asks, 'scrapped no Golem', then, 'Scrap no Golem'),
      ],
      `You may scrap 1 of your Golems, out of the game. Chapter ${state.chapter} pays ${pays(state)}`,
    )
  },
}

// --- the grand ambitions: what a scrap does ------------------------------------------------------

/** What a scrapped lore card has on it. Only these three hold anything of their holder's. */
function heldOn(state: GameState, faction: FactionId, card: string): readonly string[] {
  switch (card) {
    case ANCIENT_HOLDINGS:
      return contentsOf(state.resources, ResourceSlot.cardSlot(faction, ANCIENT_HOLDINGS))
    case PIRATE_HOARD:
      return hoardTokens(state, faction)
    case WELL_OF_EMPATHY:
      return wellTokens(state, faction)
    default:
      return []
  }
}

/** A lore card scrapped, and what was on it away: resources to the supply, a Golem to a Rival. */
function scrapLore(state: GameState, faction: FactionId, card: string): GameState {
  const { name } = loreCard(card)
  const held = heldOn(state, faction, card)
  const goods = held.filter((t) => !isGolem(t))
  let { resources } = state
  for (const token of held) {
    const to = isGolem(token) ? ResourceSlot.released(faction) : ResourceSlot.supply(parseResourceToken(token).resource)
    resources = move(resources, token, to)
  }
  const scrapped = applyEffects({ ...state, resources }, faction, 'caretaker', [{ kind: 'scrap', cards: [card], named: name }])
  return said(
    scrapped,
    `${faction} scrapped the lore ${name}, out of the game`,
    ...(goods.length === 0 ? [] : [`${name} had ${list(goods.map(tokenName))} on it, back to the supply`]),
  )
}

/** A Golem scrapped, and its Unstable card with it, wherever in the Court that is. */
function scrapGolem(state: GameState, faction: FactionId, golem: string): GameState {
  const resources = state.resources.contents.has(GOLEM_SCRAP) ? state.resources : register(state.resources, GOLEM_SCRAP)
  const gone = said(
    setAwake({ ...state, resources: move(resources, golem, GOLEM_SCRAP) }, golem, false),
    `${faction} scrapped the ${golemName(golem)}, out of the game`,
  )
  const { id } = UNSTABLE[golemKind(golem)]
  const at = gone.courtCards.at.get(id)
  if (at === undefined || at === COURT_SCRAP) return gone
  const slot = rowSlots(gone).find((n) => cardIn(gone, n) === id)
  return slot === undefined ? scrapUnstable(gone, id) : leaveRow(gone, slot, scrapUnstable)
}

/** The Court's slots from left to right, the Council's first. */
const rowSlots = (state: GameState): readonly number[] => [COUNCIL_SLOT, ...courtSlots(state.factions.length)]

/** The table once one of the two questions is answered, with the answer noted. */
export function answerGrand(state: GameState, action: Action): GameState {
  const faction = action['faction'] as FactionId
  if (caretaker(state) !== faction || campaignState(state).grandChosen === undefined) {
    throw new Error(`${faction} has no grand ambition to choose`)
  }
  switch (action.type) {
    case 'campaign/consume-lore': {
      const card = action['card'] as string
      if (golemCount(state, faction) === 0 || !loreToConsume(state, faction).includes(card)) {
        throw new Error(`${faction} cannot scrap ${card}`)
      }
      const met = { asks: CONSUME.asks, met: true, why: `scrapped ${loreCard(card).name}` }
      return chose(scrapLore(state, faction, card), faction, met)
    }
    case 'campaign/silence-golem': {
      const golem = action['golem'] as string
      if (!golemsHad(state, faction).some(({ golems }) => golems.includes(golem))) throw new Error(`${faction} has no ${golem} to scrap`)
      return chose(scrapGolem(state, faction, golem), faction, { asks: SILENCE.asks, met: true, why: `scrapped the ${golemName(golem)}` })
    }
    default:
      return chose(state, faction, { asks: action['asks'] as string, met: false, why: action['why'] as string })
  }
}

// --- Golems Sate Their Appetite ------------------------------------------------------------------

const EDICT = 'Golems Sate Their Appetite'

/** What a player still owes: a Guild card for each Awake Golem they had as the edict began. */
interface Owing {
  readonly faction: FactionId
  readonly n: number
}

const Sate = (owing: readonly Owing[], then: Action): Action => ({ type: 'campaign/golems-sate', owing, then })

const guildsOf = (state: GameState, faction: FactionId): readonly string[] =>
  securedCards(state, faction).filter((id) => courtCard(id).kind === 'guild')

const awakeHeld = (state: GameState, faction: FactionId): number => golemsHeld(state, faction).filter((g) => isAwake(state, g)).length

/** "First, Consume Sentience": who owes, and how many, read once. */
function performAppetite(state: GameState, action: Action): RuleResult {
  const owing = state.initiativeOrder.map((faction) => ({ faction, n: awakeHeld(state, faction) })).filter(({ n }) => n > 0)
  const line =
    owing.length === 0
      ? `${EDICT}: no player has an Awake Golem`
      : `${EDICT}: ${list(owing.map(({ faction, n }) => `${faction} has ${count(n, 'Awake Golem')}`))}, and ${owing.length > 1 ? 'each scraps as many Guild cards' : `scraps a Guild card for ${owing[0]!.n === 1 ? 'it' : 'each'}`}`
  return { state: said(state, line), continue: C.then(Sate(owing, action['then'] as Action)) }
}

/** A player's Guild card out of the game, and what they keep on it back to the supply. */
function scrapGuild(state: GameState, faction: FactionId, card: string): GameState {
  const { name } = courtCard(card)
  const gone = applyEffects(state, faction, 'caretaker', [{ kind: 'scrap', cards: [card], named: name }])
  const told = said(gone, `${EDICT}: ${faction} scrapped ${name}, out of the game`)
  return told.hooks.cardLost?.(told, faction, card) ?? told
}

/** "Scrap the leftmost Guild card in the Court with any agents on it, and scrap those agents." */
function scrapFromCourt(state: GameState, faction: FactionId): GameState {
  const slot = rowSlots(state).find((n) => {
    const card = cardIn(state, n)
    return card !== undefined && courtCard(card).kind === 'guild' && agentsOn(state, n).length > 0
  })
  if (slot === undefined) {
    return said(state, `${EDICT}: ${faction} has no Guild card, and no Guild card in the Court has agents on it, so nothing is scrapped`)
  }
  const agents = agentsOn(state, slot)
  let figures = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  for (const id of agents) figures = move(figures, id, Location.scrap())
  const whose = state.factions
    .map((f) => ({ f, n: agents.filter((id) => parseFigureId(id).color === f).length }))
    .filter(({ n }) => n > 0)
    .map(({ f, n }) => `${count(n, 'agent')} of ${f}'s`)
  const { name } = courtCard(cardIn(state, slot)!)
  const told = said(
    { ...state, figures },
    `${EDICT}: ${faction} has no Guild card, so ${name} was scrapped from the Court with ${list(whose)} on it`,
  )
  return leaveRow(told, slot, (s, card) => applyEffects(s, faction, 'caretaker', [{ kind: 'scrap', cards: [card], named: name }]))
}

/** Each player in turn pays for one Golem at a time, and then the Sleeping Golems wake. */
function performSate(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  let next = state
  let owing = action['owing'] as readonly Owing[]
  while (owing.length > 0) {
    const [{ faction, n }, ...rest] = owing as readonly [Owing, ...Owing[]]
    const guilds = guildsOf(next, faction)
    // More to choose from than are owed: the player says which goes.
    if (guilds.length > n) return { state: next, continue: scrapAsk(next, faction, n, guilds, rest, then) }
    next = guilds.length > 0 ? scrapGuild(next, faction, guilds[0]!) : scrapFromCourt(next, faction)
    owing = n > 1 ? [{ faction, n: n - 1 }, ...rest] : rest
  }
  return { state: wake(next), continue: C.then(then) }
}

function scrapAsk(
  state: GameState,
  faction: FactionId,
  n: number,
  guilds: readonly string[],
  rest: readonly Owing[],
  then: Action,
): Continue {
  const owing = n > 1 ? [{ faction, n: n - 1 }, ...rest] : rest
  return C.ask(
    faction,
    guilds.map(
      (card): Action => ({ type: 'campaign/sate-guild', faction, card, owing, then, label: `Scrap ${courtCard(card).name}` }),
    ),
    `${EDICT}: scrap ${count(n, 'of your Guild cards', 'of your Guild cards')}, protected ones too, for your ${awakeHeld(state, faction) === 1 ? 'Awake Golem' : 'Awake Golems'}`,
  )
}

function performSateGuild(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  if (!guildsOf(state, faction).includes(card)) throw new Error(`${faction} holds no ${card}`)
  return performSate(scrapGuild(state, faction, card), action)
}

/** "Then, Golems Awaken": every Sleeping Golem, wherever it is. */
function wake(state: GameState): GameState {
  const asleep = golemsInPlay(state).filter((g) => !isAwake(state, g))
  const woken = asleep.reduce((s, g) => setAwake(s, g, true), state)
  return said(woken, asleep.length === 0 ? `${EDICT}: no Golem is Sleeping` : `${EDICT}: ${list(asleep.map(golemName))} woke`)
}

// --- the fate ------------------------------------------------------------------------------------

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpCaretaker(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { edicts } = campaignState(state)
  const next = said(
    state,
    `${faction} is the Caretaker: Consume Dangerous Lore with the Golems, and Silence Them`,
    `${EDICT} joins the Edicts: a Guild card scrapped for each Awake Golem, and then every Golem wakes`,
  )
  return {
    state: withCampaignState(next, { edicts: [...(edicts ?? []), GOLEMS_SATE_THEIR_APPETITE] }),
    continue: C.then(then),
  }
}

/** The Caretaker in Act III: their setup and their two grand ambitions. */
export const CARETAKER_ACT_THREE: FateAct = {
  setUp: setUpCaretaker,
  grandAmbitions: [CONSUME, SILENCE],
}

/**
 * For the `taxesTypeless` hook: with Gate Stations scrapped a city at a gate has no type, and "can
 * still be taxed" (the official FAQ).
 */
export const taxesTypeless = (state: GameState): boolean | undefined =>
  state.courtCards.at.get(GATE_STATIONS) === COURT_SCRAP ? true : undefined

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/golems-appetite':
      return performAppetite(state, action)
    case 'campaign/golems-sate':
      return performSate(state, action)
    case 'campaign/sate-guild':
      return performSateGuild(state, action)
    default:
      return undefined
  }
}
