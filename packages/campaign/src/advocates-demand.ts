/**
 * The Advocate kept for Act II: Advocate's Demand and Guild Negotiations (docs/29 section 5).
 *
 *   - **Setup** (objective card `f04-12`, setup side): Advocate's Demand joins the Edicts, and Guild
 *     Negotiations joins the Summit's actions.
 *   - **Objective**, 12 at any count of players, at the end of each chapter: 1 for each different
 *     suit of Guild card they have, and 1 for each rival who has fewer Guild cards than they do.
 *   - **Advocate's Demand** (Edict 45, `f04-13`): the Advocate may name 1 Guild card a rival has, of
 *     a suit they have none of. The rival gives it and takes 1 Favor from the Advocate, or keeps it
 *     and gives the Advocate 1 Favor.
 *   - **Guild Negotiations** (`f04-14`): Transfer Guild Support, a sixth Negotiation action, which
 *     gives a Guild card. It needs the Advocate's consent. It is the Summit's to ask (`summit.ts`),
 *     and this file says only when the card is in play and who the Advocate is.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 5 settles:
 *
 *   - **A Favor is an agent from the giver's supply**, and an answer is there to give only where all
 *     of it can be done. A rival with one answer takes it, and a card with none is not demanded.
 *   - **A protected card may be demanded**, and the answer is always the Favor: it cannot leave its
 *     holder (campaign rulebook p27).
 *   - **It is no steal**, so nothing that stops a steal stops it.
 *   - **A card's rules go with it.** One an Outlaw buries is buried by an Advocate who is an Outlaw,
 *     once the Favor has changed hands (`laws.ts`, the `interrupt` hook).
 *   - **The suits the Advocate has** are those of every Guild card they hold, protected ones too.
 *
 * The Resolution card is `ADVOCATE_ACT_TWO.resolve`. The cards it names are Act III's
 * (`guildmasters.ts`). Its failed side scraps Advocate's Demand, and the edict's own card scraps it
 * from an act with no Advocate in play (`scrapDemand`).
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `summit.ts` or `module.ts`: they
 * import it.
 */

import {
  Continue as C,
  CourtPile,
  GUILDS_WITHDRAW,
  GUILD_FAIR,
  Location,
  RESOURCES,
  contentsOf,
  courtCard,
  isProtected,
  move,
  parseFigureId,
  securedCards,
} from '@arcs/engine'
import type { Action, FactionId, FigureId, GameState, RuleResult } from '@arcs/engine'

import { Favors } from './edicts.js'
import type { FateAct } from './fate-acts.js'
import { GUILDMASTERS } from './guildmasters.js'
import { campaignState, lawInForce, withCampaignState } from './state.js'

/** Advocate's Demand, Edict 45. */
export const ADVOCATES_DEMAND = 'f04-13'

/** Guild Negotiations, the Summit card. It is held with the laws a fate brought into force. */
export const GUILD_NEGOTIATIONS = 'f04-14'

/** Where the objective marker starts: the clock on the objective card, the same at any count. */
export const ADVOCATE_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 12, 3: 12, 4: 12 }

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** Whoever plays the Advocate, or undefined if nobody does. */
export const advocateOf = (state: GameState): FactionId | undefined =>
  state.factions.find((f) => campaignState(state).fates[f] === 'advocate')

/** Whether a Summit may move Guild cards: Transfer Guild Support, by Guild Negotiations. */
export const guildsNegotiated = (state: GameState): boolean => lawInForce(state, GUILD_NEGOTIATIONS)

const guildCards = (state: GameState, faction: FactionId): readonly string[] =>
  securedCards(state, faction).filter((id) => courtCard(id).kind === 'guild')

// --- the act ---------------------------------------------------------------------------------------

function setUpAdvocate(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = ADVOCATE_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Advocate has no Act II objective for ${state.factions.length} players`)
  const { edicts, laws, objectives } = campaignState(state)
  const next = said(
    state,
    `${faction} is the Advocate: Connect with the Guilds`,
    "Advocate's Demand joined the Edicts",
    'Guild Negotiations is in play: a Summit may move Guild cards',
    `${faction}'s objective marker starts at ${start}`,
  )
  return {
    state: withCampaignState(next, {
      edicts: [...(edicts ?? []), ADVOCATES_DEMAND],
      laws: [...(laws ?? []), GUILD_NEGOTIATIONS],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

const FAIR_AND_GUILDMASTERS = [GUILD_FAIR, ...GUILDMASTERS.map((g) => g.id)]

/** The Advocate in Act II: its setup, what a chapter's end is worth, and its Resolution card (`f04-15`). */
export const ADVOCATE_ACT_TWO: FateAct = {
  setUp: setUpAdvocate,
  onChapterEnd: (state, faction) => {
    const mine = guildCards(state, faction)
    const suits = new Set(mine.map((id) => courtCard(id).suit)).size
    const behind = state.factions.filter((f) => f !== faction && guildCards(state, f).length < mine.length).length
    if (suits + behind === 0) return undefined
    const why = [
      ...(suits === 0 ? [] : [`${suits} suit${suits === 1 ? '' : 's'} of Guild card`]),
      ...(behind === 0 ? [] : [`${behind} rival${behind === 1 ? '' : 's'} with fewer Guild cards`]),
    ]
    return { by: suits + behind, why: why.join(' and ') }
  },
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'to-court-deck', cards: FAIR_AND_GUILDMASTERS, named: 'Guild Fair and the 5 Guildmasters' },
          { kind: 'scrap', cards: [GUILDS_WITHDRAW], named: 'Guilds Withdraw' },
        ]
      : [
          { kind: 'to-court-deck', cards: [GUILDS_WITHDRAW], named: 'Guilds Withdraw' },
          { kind: 'scrap', cards: FAIR_AND_GUILDMASTERS, named: 'Guild Fair and the 5 Guildmasters' },
          { kind: 'edict', id: ADVOCATES_DEMAND, on: false, named: "Advocate's Demand" },
        ],
}

// --- Advocate's Demand -----------------------------------------------------------------------------

/**
 * "Scrap this if the Advocate is not in play": as an act begins whose fates have no Advocate among
 * them, which is one after a completed objective whose player took another fate.
 */
export function scrapDemand(state: GameState): GameState {
  const { edicts } = campaignState(state)
  if (edicts?.includes(ADVOCATES_DEMAND) !== true || advocateOf(state) !== undefined) return state
  return withCampaignState(said(state, "Advocate's Demand was scrapped, as the Advocate is not in play"), {
    edicts: edicts.filter((id) => id !== ADVOCATES_DEMAND),
  })
}

const agentOf = (state: GameState, faction: FactionId): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')

/** What a rival could answer to a Demand for one of their Guild cards. */
interface Answers {
  /** Give it: it is not protected, and the Advocate has an agent to give as the Favor. */
  readonly give: boolean
  /** Keep it: the rival has an agent to give as the Favor. */
  readonly keep: boolean
}

const answersTo = (state: GameState, advocate: FactionId, rival: FactionId, card: string): Answers => ({
  give: !isProtected(card) && agentOf(state, advocate) !== undefined,
  keep: agentOf(state, rival) !== undefined,
})

/** A rival's Guild card, and whether the Advocate may demand it now. */
export interface DemandCard {
  readonly rival: FactionId
  readonly card: string
  /** Why it cannot be demanded, or undefined where it can. */
  readonly closed: string | undefined
  /** The one answer its holder would have, or undefined where they would choose, or it is closed. */
  readonly only: 'give' | 'keep' | undefined
}

/** Every Guild card the rivals have, in seating order from the Advocate, and whether each may be demanded. */
export function demandCards(state: GameState, advocate: FactionId): readonly DemandCard[] {
  const suits = new Set(guildCards(state, advocate).map((id) => courtCard(id).suit))
  const seat = state.factions.indexOf(advocate)
  const rivals = [...state.factions.slice(seat + 1), ...state.factions.slice(0, seat)]
  const demand = (rival: FactionId, card: string): Pick<DemandCard, 'closed' | 'only'> => {
    const { suit } = courtCard(card)
    if (suits.has(suit)) return { closed: `${advocate} has a ${suit ?? 'Guild'} card`, only: undefined }
    const { give, keep } = answersTo(state, advocate, rival, card)
    if (give || keep) return { closed: undefined, only: give && keep ? undefined : give ? 'give' : 'keep' }
    const closed = isProtected(card)
      ? `Protected, and ${rival} has no agent to give as a Favor`
      : `Neither ${advocate} nor ${rival} has an agent to give as a Favor`
    return { closed, only: undefined }
  }
  return rivals.flatMap((rival) =>
    [...guildCards(state, rival)]
      .sort((a, b) => suitOrder(a) - suitOrder(b))
      .map((card) => ({ rival, card, ...demand(rival, card) })),
  )
}

const suitOrder = (card: string): number => RESOURCES.findIndex((r) => r === courtCard(card).suit)

/** "The Advocate may choose 1 Guild card held by a Rival", or none. */
export function performAdvocatesDemand(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const advocate = advocateOf(state)
  if (advocate === undefined) return { state, continue: C.then(then) }
  const options: Action[] = demandCards(state, advocate)
    .filter((c) => c.closed === undefined)
    .map(({ rival, card }) => ({
      type: 'campaign/advocate-name',
      faction: advocate,
      rival,
      card,
      then,
      label: `Demand ${courtCard(card).name} from ${rival}`,
    }))
  if (options.length === 0) {
    return { state: said(state, `Advocate's Demand: there is no Guild card ${advocate} may demand`), continue: C.then(then) }
  }
  return {
    state,
    continue: C.ask(
      advocate,
      [...options, { type: 'action/skip', faction: advocate, then, label: 'Demand nothing' }],
      'you may demand 1 Guild card. Its holder gives it and takes a Favor from you, or keeps it and gives you one',
    ),
  }
}

/** The Demand is made: the rival chooses between the two answers, or takes the one there is. */
export function performAdvocateName(state: GameState, action: Action): RuleResult {
  const advocate = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  const card = action['card'] as string
  const then = action['then'] as Action
  const open = demandCards(state, advocate).find((c) => c.rival === rival && c.card === card && c.closed === undefined)
  if (advocateOf(state) !== advocate || open === undefined) throw new Error(`${advocate} cannot demand ${card} from ${rival}`)
  const { name } = courtCard(card)
  const demanded = said(state, `Advocate's Demand: ${advocate} demanded ${name} from ${rival}`)
  const answer = (type: string, label: string): Action => ({ type, faction: rival, advocate, card, then, label })
  const give = answer('campaign/advocate-give', `Give ${advocate} ${name}, and take 1 Favor from them`)
  const keep = answer('campaign/advocate-keep', `Keep ${name}, and give ${advocate} 1 Favor`)
  const may = answersTo(state, advocate, rival, card)
  if (may.give && may.keep) {
    return { state: demanded, continue: C.ask(rival, [give, keep], `${advocate} demands your ${name}`) }
  }
  if (may.give) return performAdvocateGive(said(demanded, `${rival} has no agent to give as a Favor, and must give the card`), give)
  const why = isProtected(card) ? `${name} is protected` : `${advocate} has no agent to give as a Favor`
  return performAdvocateKeep(said(demanded, `${why}, so ${rival} must keep it`), keep)
}

/** One of `from`'s agents, out of their supply and onto `to`'s Fate card. */
function giveFavor(state: GameState, from: FactionId, to: FactionId): GameState {
  const agent = agentOf(state, from)
  if (agent === undefined) throw new Error(`${from} has no agent to give as a Favor`)
  return { ...state, figures: move(state.figures, agent, Favors(to)) }
}

const holding = (state: GameState, faction: FactionId, card: string): void => {
  if (!guildCards(state, faction).includes(card)) throw new Error(`${faction} does not have ${card}`)
}

/** "Give that Guild card to the Advocate and take 1 Favor from the Advocate." */
export function performAdvocateGive(state: GameState, action: Action): RuleResult {
  const rival = action['faction'] as FactionId
  const advocate = action['advocate'] as FactionId
  const card = action['card'] as string
  holding(state, rival, card)
  if (isProtected(card)) throw new Error(`${card} is protected, and cannot be given`)
  const given = said(giveFavor(state, advocate, rival), `${rival} gave ${advocate} ${courtCard(card).name}, and took 1 Favor`)
  return {
    state: { ...given, courtCards: move(given.courtCards, card, CourtPile.secured(advocate)) },
    continue: C.then(action['then'] as Action),
  }
}

/** "Or give 1 Favor to the Advocate", and keep the card. */
export function performAdvocateKeep(state: GameState, action: Action): RuleResult {
  const rival = action['faction'] as FactionId
  const advocate = action['advocate'] as FactionId
  const card = action['card'] as string
  holding(state, rival, card)
  return {
    state: said(giveFavor(state, rival, advocate), `${rival} kept ${courtCard(card).name}, and gave ${advocate} 1 Favor`),
    continue: C.then(action['then'] as Action),
  }
}
