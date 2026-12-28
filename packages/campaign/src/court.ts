/**
 * The campaign Court: its fifteen cards, the Imperial Council, and the Court Crises (campaign
 * rulebook p5 setup I and K, p14 and p18; the cards themselves are `assets/images/court/cc01`
 * to `cc15`).
 *
 *   - **The deck.** Ten Guild cards and five Vox cards. The ten Guild cards are the base game's
 *     cards of the same names, so they are dealt under their base ids and every rule they have
 *     is the base rule. The five Vox cards are the campaign's own.
 *   - **The Imperial Council** sits in a slot of its own, slot 0, ahead of the row. In Session it
 *     is influenced and secured like any card. Securing it takes nothing from the court: it flips
 *     to Decided, and at the end of that round its securer becomes First Regent, or as an outlaw
 *     steals from the Imperial Trust, and then chooses the Crises or the Edicts. Decided, it is
 *     closed until something flips it back.
 *   - **Court Crises** follow the Blight Crises: each Vox card in the row, left to right.
 *
 * The base rules learn none of this. The slot is the `courtSlots` hook; everything else is this
 * module answering an action ahead of the base modules. Where one of the campaign's choices is
 * the same gesture as a base one (pick a city, pick a cluster), it is asked with the base action
 * type and answered here, so the board already knows how to draw it.
 *
 *   - **Lore** is shuffled into the deck after the row is dealt, one card a player, from the
 *     base game's lore deck, or from the expansion's as well when the game was set up so. A lore
 *     card in the row is influenced and secured like any other, and whoever takes it holds that
 *     lore from then on, as if it had been drafted.
 *   - **Attached cards** go with the card they are attached to, to whoever secures it, and slide
 *     down in its place when a Crisis buries it (`takeAttached`, `buryFromRow`).
 */

import {
  AGAINST_HEGEMONY,
  CAMPAIGN_VOX,
  ARMISTICE,
  BLIGHT_PANIC,
  BLIGHT_PURGE,
  CALL_TO_ACTION,
  CALL_TO_PILGRIMAGE,
  COMMAND_CHAOS,
  Continue as C,
  CourtPile,
  EMPIRE_FALLS,
  EXTORTION,
  ITINERANT_EMPATHS,
  FEAST_DAY,
  GOLEM_WORSHIP,
  GUILDS_WITHDRAW,
  GUILD_FAIR,
  IMPERIAL_COUNCIL,
  IMPERIAL_DEFECTORS,
  MASS_UPRISING,
  NAVY_REPRISAL,
  Location,
  PASSAGE_STORMS,
  PLANET_EATER_LOOSE,
  POLITICAL_INTRIGUE,
  RUMORS_SPREAD,
  SEEK_THE_PORTAL,
  SWORN_GUARDIANS,
  StandardActionsModule,
  PLOT_TO_KIDNAP,
  TERROR_STRIKE,
  TWISTED_PASSAGE,
  UNSTABLE_HARVESTER,
  GUILD_STRUGGLE,
  UNSTABLE_PROTECTOR,
  UNSTABLE_SEEKER,
  UNSTABLE_WARRIOR,
  VoxTrigger,
  attachedTo,
  captured,
  contentsOf,
  courtCard,
  courtSlots,
  hasGuild,
  isProtected,
  keepersTrustBars,
  lorePool,
  move,
  moveAll,
  openSlots,
  parseFigureId,
  parseResourceToken,
  pick,
  place,
  planetResource,
  provokeOutrage,
  register,
  roll,
  rules,
  rulesOf,
  securedCards,
  settleSlots,
  shuffle,
  slotsInCourt,
  slotsOf,
  system,
  takeAttached,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import { blightToPlace } from './blight.js'
import { panicCrisis, purgeCrisis, purgeSecured } from './blight-cards.js'
import { scrapForBlight } from './naturalist.js'
import { Favors, trustTokens } from './edicts.js'
import { PLANET_SYMBOLS, campaignState, isRegent, withCampaignState } from './state.js'
import { hasCrisis, markStep, openCourtStep, pause, pauseOnRoll } from './steps.js'
import { Struggle, recycleGuilds } from './liaisons.js'
import { buryAuthorityOfOutlaws } from './steward.js'
import { empireFalls } from './steward-cards.js'
import { defectorsCrisis, defectorsSecured, uprisingCrisis } from './admiral-cards.js'
import { chaosCrisis, chaosSecured } from './command-chaos.js'
import { armisticeSecured } from './commonwealth.js'
import { Withdraw, fairCrisis, fairSecured, withdrawCrisis } from './guildmasters.js'
import { worshipCrisis, worshipSecured } from './golem-worship.js'
import { againstNothing, againstSecured, scrapAgainst } from './happy-hosts.js'
import { dieShows, stormsAt, stormsAttachedAt } from './passages.js'
import { stormsHit, stormsUnder } from './passage-storms.js'
import { eaterCrisis } from './planet-eater.js'
import { extortionCrisis, extortionSecured } from './extortion.js'
import { provokeEmpathy } from './harm.js'
import { empathsCrisis, empathsSecured } from './itinerant-empaths.js'
import { navyCrisis, navySecured, settledFirst } from './navy-reprisal.js'
import { actionCrisis } from './pirate.js'
import { rumorsCrisis, rumorsSecured } from './rumors.js'
import { callCrisis, callSecured, seekCrisis, seekSecured } from './seek-the-portal.js'
import { DIPLOMATIC_FIASCO, fiascoAttachedAt, terrorIntoDeck, terrorStrikes } from './terror.js'
import { golemGone, scrapUnstable, unstableCrisis, unstableSecured } from './unstable.js'
import { feastCrisis, feastSecured, scrapFeast } from './warden-cards.js'
import { kidnapCrisis, kidnapSecured } from './young-light.js'

/** The campaign Court's ten Guild cards, by the base ids their rules are written under. */
export const CAMPAIGN_GUILDS = [
  'bc02', // Mining Interest
  'bc05', // Construction Union
  'bc08', // Gatekeepers
  'bc09', // Shipping Interest
  'bc13', // Skirmishers
  'bc11', // Arms Union
  'bc16', // Lattice Spies
  'bc20', // Silver-Tongues
  'bc22', // Sworn Guardians
  'bc23', // Elder Broker
] as const

const POPULIST_DEMANDS = 'cc11'
const COUNCIL_INTRIGUE = 'cc12'
const SONG_OF_FREEDOM = 'cc14'
const BLIGHT_LOOMS = 'cc15'
/** The base card the Partisan's two Outrage Spreads print, which gives them a Crisis here only. */
const OUTRAGE_SPREADS = 'bc28'

/** The fifteen cards, in the order the deck is shuffled from. */
export const CAMPAIGN_COURT: readonly string[] = [...CAMPAIGN_GUILDS, ...CAMPAIGN_VOX.map((c) => c.id)]

/** The Council's slot, ahead of the row: "the leftmost Court card". */
export const COUNCIL_SLOT = 0

/** Where the base Court's other cards wait out a campaign. Nothing draws from it. */
const BOX = 'court:box'

/**
 * Where a lore card goes once it is taken from the Court. Who holds it is `state.lores`, which
 * is where every lore rule looks; this pile only keeps the card out of the deck and the discard.
 */
export const LORE_TAKEN = CourtPile.lore()

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

export const cardIn = (state: GameState, slot: number): string | undefined =>
  contentsOf(state.courtCards, CourtPile.slot(slot))[0]

export const agentsOn = (state: GameState, slot: number): readonly FigureId[] =>
  contentsOf(state.figures, Location.court(slot))

const agentInReserve = (state: GameState, faction: FactionId): FigureId | undefined =>
  contentsOf(state.figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')

const agentsInReserve = (state: GameState, faction: FactionId): number =>
  contentsOf(state.figures, Location.reserve(faction)).filter((id) => parseFigureId(id).piece === 'Agent').length

// --- setup ---------------------------------------------------------------------------------

/**
 * Setup I and K: "Shuffle all 15 campaign Vox and Guild cards to make the Court deck. Deal 3
 * cards (2 players) or 4 cards (3-4 players)", and "place the Imperial Council card on its In
 * Session side as the leftmost Court card".
 *
 * The base setup has already dealt the base Court. Its cards are gathered up, the ones the
 * campaign does not use are boxed, and the row is dealt again.
 */
export function dealCampaignCourt(state: GameState): GameState {
  const row = courtSlots(state.factions.length)
  let courtCards = register(register(state.courtCards, BOX), CourtPile.slot(COUNCIL_SLOT))
  for (const pile of [CourtPile.deck(), ...row.map((n) => CourtPile.slot(n))]) {
    courtCards = moveAll(courtCards, [...contentsOf(courtCards, pile)], BOX)
  }
  courtCards = place(
    courtCards,
    CAMPAIGN_VOX.map((c) => c.id),
    BOX,
  )

  const [order, rng] = shuffle(state.rng, CAMPAIGN_COURT)
  courtCards = moveAll(courtCards, order, CourtPile.deck())
  for (const n of row) {
    const top = contentsOf(courtCards, CourtPile.deck())[0]
    if (top !== undefined) courtCards = move(courtCards, top, CourtPile.slot(n))
  }
  courtCards = place(courtCards, [IMPERIAL_COUNCIL.id], CourtPile.slot(COUNCIL_SLOT))

  /*
   * Setup J, after the row is dealt: "Shuffle 1 lore card per player at random from the lore deck
   * into the Court deck. Use the same lore deck as you use in the base game. You can add any lore
   * cards you want from expansion packs." The base game's lore is the fourteen base cards, and
   * the Leaders & Lore Pack's fourteen join them when the game was set up to include them. Which
   * cards went in is not logged: the table does not know until they turn up.
   */
  const [lore, afterLore] = shuffle(
    rng,
    lorePool(campaignState(state).expansionLore).map((c) => c.id),
  )
  const added = lore.slice(0, state.factions.length)
  courtCards = place(register(courtCards, LORE_TAKEN), added, CourtPile.deck())
  const [deck, shuffled] = shuffle(afterLore, contentsOf(courtCards, CourtPile.deck()))
  courtCards = moveAll(moveAll(courtCards, deck, BOX), deck, CourtPile.deck())

  const dealt = row.map((n) => courtCard(contentsOf(courtCards, CourtPile.slot(n))[0]!).name)
  return withCampaignState(
    {
      ...said(
        state,
        `The Court: the Imperial Council in session, then ${dealt.join(', ')}`,
        `${added.length} lore cards were shuffled into the Court deck`,
      ),
      courtCards,
      figures: register(state.figures, Location.court(COUNCIL_SLOT)),
      rng: shuffled,
    },
    { council: 'in session' },
  )
}

/**
 * Act II and III setup B: "Shuffle the Court deck", deal the row again, 3 cards at two players and
 * 4 at three or four, and the Imperial Council goes back In Session. Clear Court has already
 * returned the row, the cards attached to it and the Council's agents (`intermission.ts`). Who
 * holds the First Regent's title does not change.
 */
export function dealActCourt(state: GameState): GameState {
  const row = courtSlots(state.factions.length)
  const [order, rng] = shuffle(state.rng, contentsOf(state.courtCards, CourtPile.deck()))
  // A pile keeps the order cards arrive in, so the deck is lifted out and put back shuffled.
  let courtCards = moveAll(moveAll(state.courtCards, order, BOX), order, CourtPile.deck())
  for (const n of row) {
    const top = contentsOf(courtCards, CourtPile.deck())[0]
    if (top !== undefined && cardIn({ ...state, courtCards }, n) === undefined) courtCards = move(courtCards, top, CourtPile.slot(n))
  }
  const dealt = row.flatMap((n) => {
    const card = cardIn({ ...state, courtCards }, n)
    return card === undefined ? [] : [courtCard(card).name]
  })
  return withCampaignState(
    said({ ...state, courtCards, rng }, `The Court deck is shuffled. The Court: the Imperial Council in session, then ${dealt.join(', ')}`),
    { council: 'in session' },
  )
}

/** The `courtSlots` hook: the Council's slot is open while it is In Session, and closed Decided. */
export function campaignCourtSlots(state: GameState): readonly number[] | undefined {
  if (campaignState(state).council !== 'in session') return undefined
  return [COUNCIL_SLOT, ...courtSlots(state.factions.length)]
}

// --- shared: leaving the court -------------------------------------------------------------

/**
 * Fill an empty slot from the top of the deck, as the base rules do after a secure. A card that
 * was attached to the one that left slides down in its place instead: "If a card is removed from
 * the Court in any way and it has an attached card, refill the Court by sliding down the attached
 * card" (p27). Of two attached, the first slides down and the other is attached to it.
 */
export function refill(state: GameState, slot: number): GameState {
  if (cardIn(state, slot) !== undefined) return state
  const attached = attachedTo(state, slot)
  if (attached !== undefined) {
    return {
      ...said(state, `${courtCard(attached).name}, attached to the card that left, slid down in its place`),
      courtCards: move(state.courtCards, attached, CourtPile.slot(slot)),
    }
  }
  const top = contentsOf(state.courtCards, CourtPile.deck())[0]
  if (top === undefined) return said(state, 'No cards left to refill the court')
  return { ...state, courtCards: move(state.courtCards, top, CourtPile.slot(slot)) }
}

/** "Bury means place on the bottom of the Court deck" (p18). */
function bury(state: GameState, card: string): GameState {
  return {
    ...said(state, `${courtCard(card).name} was buried in the Court deck`),
    courtCards: move(state.courtCards, card, CourtPile.deck()),
  }
}

/**
 * The agents on a card leaving the row go back to their owners' supplies. With a card attached,
 * they stay for it: "Place all agents from the removed card onto the previously attached card"
 * (p27). Agents stand on the slot, so they need not move.
 */
function agentsHome(state: GameState, slot: number): GameState {
  if (attachedTo(state, slot) !== undefined) return state
  let figures = state.figures
  for (const id of agentsOn(state, slot)) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
  return { ...state, figures }
}

/** A card to the Court discard pile. */
function discard(state: GameState, card: string): GameState {
  return {
    ...said(state, `${courtCard(card).name} was discarded`),
    courtCards: move(state.courtCards, card, CourtPile.discard()),
  }
}

/**
 * A Crisis takes a card out of the row: "return all agents on it and draw a card from the Court
 * deck to refill the Court" (p18). `away` is where the card goes.
 */
export function leaveRow(state: GameState, slot: number, away: (state: GameState, card: string) => GameState): GameState {
  const card = cardIn(state, slot)
  if (card === undefined) return state
  const refilled = refill(away(agentsHome(state, slot), card), slot)
  const drawn = cardIn(refilled, slot)
  return drawn === undefined ? refilled : said(refilled, `${courtCard(drawn).name} was drawn into the Court in its place`)
}

/** A Crisis that buries its card. */
const buryFromRow = (state: GameState, slot: number): GameState => leaveRow(state, slot, bury)

/** A Crisis that discards its card: Outrage Spreads (docs/27 section 2.4). */
const discardFromRow = (state: GameState, slot: number): GameState => leaveRow(state, slot, discard)

// --- lore in the Court ---------------------------------------------------------------------

/** True when `action` secures or ransacks a slot whose card is lore. */
export function takesLore(state: GameState, action: Action): boolean {
  const card = cardIn(state, action['slot'] as number)
  return card !== undefined && courtCard(card).kind === 'lore'
}

/**
 * A lore card taken from the Court. The agents on it go as on any card that is secured, or
 * ransacked after razing a city; the card itself is then the taker's lore, exactly as a drafted
 * one is, and the slot is refilled.
 */
export function performTakeLore(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const ransacked = action.type === 'action/ransack'
  const card = cardIn(state, slot)
  if (card === undefined) throw new Error(`no card in court slot ${slot}`)
  const name = courtCard(card).name

  let figures = state.figures
  const taken: FigureId[] = []
  for (const id of agentsOn(state, slot)) {
    if (parseFigureId(id).color === faction) {
      figures = move(figures, id, Location.reserve(faction))
    } else {
      figures = move(figures, id, ransacked ? Location.trophies(faction) : Location.captives(faction))
      taken.push(id)
    }
  }
  const lines = [`${faction} ${ransacked ? 'ransacked' : 'secured'} ${name}`]
  if (taken.length > 0) {
    lines.push(ransacked ? `${faction} took ${taken.length} agent(s) as trophies` : `${faction} captured ${taken.length} agent(s)`)
  }
  lines.push(`${faction} now holds the lore ${name}`)
  const taking = takeAttached(state, slot, faction)

  const next: GameState = {
    ...said(state, ...lines, ...taking.lines),
    figures,
    courtCards: move(taking.courtCards, card, LORE_TAKEN),
    cards: taking.cards,
    lores: { ...taking.lores, [faction]: [...(taking.lores[faction] ?? []), card] },
  }
  const taker = ransacked ? next : captured(next, faction, taken)
  // The slot is refilled first: a card its taker must bury goes under the deck, not back in the row.
  return { state: buryAuthorityOfOutlaws(refill(taker, slot)), continue: C.then(action['then'] as Action) }
}

// --- the Imperial Council ------------------------------------------------------------------

/**
 * "When you secure the Council, flip it to Decided and tuck it under your played card as a
 * reminder to resolve it later" (p14). The agents on it go as on any secured card: the securer's
 * home, the rivals' into captivity.
 *
 * A ransack after razing a city is a secure too (the official FAQ's rulings on Mass Uprising and
 * Relic Liaisons speak of the secure a ransack makes), so it may take the Council while it is In
 * Session, and the Council is then resolved for the ransacker. As with any ransack, the rivals'
 * agents on it are taken as Trophies.
 */
export function performSecureCouncil(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ransacked = action.type === 'action/ransack'
  let figures = state.figures
  const taken: FigureId[] = []
  for (const id of agentsOn(state, COUNCIL_SLOT)) {
    if (parseFigureId(id).color === faction) {
      figures = move(figures, id, Location.reserve(faction))
    } else {
      figures = move(figures, id, ransacked ? Location.trophies(faction) : Location.captives(faction))
      taken.push(id)
    }
  }
  const lines = [`${faction} ${ransacked ? 'ransacked' : 'secured'} the Imperial Council`]
  if (taken.length > 0) {
    lines.push(ransacked ? `${faction} took ${taken.length} agent(s) as trophies` : `${faction} captured ${taken.length} agent(s)`)
  }
  // The Council stays in its slot, and the card attached to it is secured (p14 and p27). One card
  // attached there is a Vox card, whose When Secured is resolved once the agents are taken: the
  // Diplomatic Fiasco of Guilds Decry Terror (`terror.ts`).
  const taking = takeAttached(state, COUNCIL_SLOT, faction)
  const fiasco = fiascoAttachedAt(state, COUNCIL_SLOT)
  const then = action['then'] as Action
  const next = withCampaignState(
    { ...said(state, ...lines, ...taking.lines), figures, courtCards: taking.courtCards, cards: taking.cards, lores: taking.lores },
    { council: 'decided', councilSecuredBy: faction },
  )
  return {
    state: ransacked ? next : captured(next, faction, taken),
    continue: C.then(fiasco === undefined ? then : VoxTrigger(faction, fiasco, then)),
  }
}

/** True when `action` secures the card in the Council's slot. */
export function securesCouncil(action: Action): boolean {
  return action['slot'] === COUNCIL_SLOT
}

const chooseEvent = (faction: FactionId, then: Action) =>
  C.ask(
    faction,
    [
      { type: 'campaign/council-crises', faction, then, label: 'Resolve the Crises' },
      { type: 'campaign/council-edicts', faction, then, label: 'Resolve the Edicts' },
    ],
    'The Imperial Council: resolve the Crises or the Edicts',
  )

/**
 * The end of the round the Council was secured in (p14). First of its four steps:
 *
 *   1. "You may call a Summit." The rest waits on it (`summit.ts`), since a securer who leaves
 *      the Empire in their Summit meets the next two steps as an outlaw.
 */
export function performCouncil(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const next = withCampaignState(said(state, `The Imperial Council has decided for ${faction}`), {
    councilSecuredBy: undefined,
  })
  const resolve: Action = { type: 'campaign/council-resolve', faction, then }
  return { state: next, continue: C.then({ type: 'campaign/summit-offer', faction, then: resolve }) }
}

/**
 * The Council's other three steps (p14):
 *
 *   2. "If you're a Regent, take the First Regent tile, keeping all resources on the Imperial
 *      Trust."
 *   3. "If you're an Outlaw, steal resources from the Imperial Trust ... up to your number of
 *      empty resource slots. The First Regent loses 1 Power for each resource stolen."
 *   4. "You must choose to resolve either the Crises or the Edicts."
 */
export function performCouncilResolve(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  let next = state
  if (!isRegent(next, faction)) {
    return { state: next, continue: C.then({ type: 'campaign/council-steal', faction, then }) }
  }
  if (campaignState(next).firstRegent !== faction) {
    next = withCampaignState(said(next, `${faction} became the First Regent`), { firstRegent: faction })
  }
  return { state: next, continue: chooseEvent(faction, then) }
}

/**
 * An outlaw at the Council takes from the Trust, one resource at a time, for as long as it has
 * an empty slot and chooses to. Sworn Guardians guards the First Regent's resources, the Trust
 * among them. So does the First Regent's Keeper's Trust, for each type the outlaw has already
 * (`keepersTrustBars`): one taken bars the rest of that type.
 */
export function performCouncilSteal(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  const taking = action['resource'] as Resource | undefined
  const { firstRegent } = campaignState(state)

  let next = state
  if (taking !== undefined) {
    const token = trustTokens(state).find((id) => parseResourceToken(id).resource === taking)
    const slot = openSlots(state.resources, slotsOf(state, faction))[0]
    if (token === undefined || slot === undefined) throw new Error(`${faction} cannot steal ${taking}`)
    if (firstRegent !== undefined && keepersTrustBars(state, firstRegent, faction, taking)) {
      throw new Error(`Keeper's Trust keeps ${faction} from stealing ${taking}`)
    }
    const lines = [`${faction} stole ${taking} from the Imperial Trust`]
    const power = { ...state.power }
    if (firstRegent !== undefined) {
      // Below 0 if need be: the rulebook's own example (p28) takes a player under it.
      power[firstRegent] = (power[firstRegent] ?? 0) - 1
      lines.push(`${firstRegent} lost 1 power`)
    }
    next = { ...said(state, ...lines), resources: move(state.resources, token, slot), power }
  }

  const guarded = firstRegent !== undefined && hasGuild(next, firstRegent, SWORN_GUARDIANS)
  const room = openSlots(next.resources, slotsOf(next, faction)).length
  const present = [...new Set(trustTokens(next).map((id) => parseResourceToken(id).resource))]
  const kinds = present.filter((r) => firstRegent === undefined || !keepersTrustBars(next, firstRegent, faction, r))
  if (guarded || room === 0 || kinds.length === 0) {
    const why =
      guarded && present.length > 0
        ? [`Sworn Guardians kept ${faction} from the Imperial Trust`]
        : room > 0 && present.length > 0
          ? [`Keeper's Trust kept ${faction} from the Imperial Trust's ${present.join(', ')}`]
          : []
    return { state: said(next, ...why), continue: chooseEvent(faction, then) }
  }
  return {
    state: next,
    continue: C.ask(
      faction,
      [
        ...kinds.map((resource) => ({
          type: 'campaign/council-steal',
          faction,
          resource,
          then,
          label: `Steal ${resource} from the Imperial Trust`,
        })),
        { type: 'campaign/council-steal-done', faction, then, label: 'Take no more' },
      ],
      'The Imperial Council: steal from the Imperial Trust',
    ),
  }
}

export function performCouncilStealDone(state: GameState, action: Action): RuleResult {
  return { state, continue: chooseEvent(action['faction'] as FactionId, action['then'] as Action) }
}

/**
 * The Council's securer chose the Crises. "Roll the event and number dice unless you just rolled
 * them to resolve an Event card" (p18): here they were not, so the cluster and the symbol are
 * rolled now.
 */
export function performCouncilCrises(state: GameState, action: Action): RuleResult {
  const roller = action['faction'] as FactionId
  const [cluster, afterCluster] = roll(state.rng, 6)
  const [symbol, rng] = pick(afterCluster, PLANET_SYMBOLS)
  const next = withCampaignState(
    {
      ...said(dieShows(state, symbol), `${roller} rolled the event dice: Crises (cluster ${cluster}, ${symbol})`),
      rng,
    },
    { lastEvent: { chapter: state.chapter, round: state.round, roller, outcome: 'crises', cluster, symbol } },
  )
  return pauseOnRoll(next, 'council', { type: 'campaign/crises', then: action['then'] as Action })
}

export function performCouncilEdicts(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  return {
    state: said(state, `${faction} chose the Edicts`),
    continue: C.then({ type: 'campaign/edicts', then: action['then'] as Action }),
  }
}

// --- Court Crises --------------------------------------------------------------------------

/** `storms` while Passage Storms, in the Court as the Crises began, has yet to have its own. */
const CourtCrises = (slots: readonly number[], then: Action, storms = false): Action => ({
  type: 'campaign/court-crises',
  slots,
  then,
  ...(storms ? { storms } : {}),
})

const StormsCrisis = (then: Action): Action => ({ type: 'campaign/storms-crisis', then })

/**
 * "Resolve the Crisis text on each Vox card in the Court from left to right" (p18). A card a
 * Crisis buries is replaced from the deck, and the row moves on: the new card waits for the next
 * Crises.
 *
 * Each card's Crisis ends in a stop (`steps.ts`), after any question the card asks. Its step is
 * opened here and shown by `campaign/court-report`, with every line the log gained in between.
 *
 * Passage Storms, attached to another card, has its Crisis once that card has had its own, if it
 * has one. The other card with a Crisis that may be attached is a Diplomatic Fiasco on the Council,
 * which has none of its own (`terror.ts`).
 */
export function performCourtCrises(state: GameState, action: Action): RuleResult {
  const [slot, ...rest] = action['slots'] as readonly number[]
  const then = action['then'] as Action
  if (slot === undefined) return { state, continue: C.then(then) }
  const storms = action['storms'] === true
  const fiasco = slot === COUNCIL_SLOT ? fiascoAttachedAt(state, slot) : undefined
  if (fiasco !== undefined) return attachedFiasco(state, fiasco, CourtCrises([slot, ...rest], then, storms))
  const next =
    storms && stormsAttachedAt(state) === slot ? StormsCrisis(CourtCrises(rest, then)) : CourtCrises(rest, then, storms)

  const card = cardIn(state, slot)
  if (card === undefined || !hasCrisis(card)) return { state, continue: C.then(next) }
  if (card === PASSAGE_STORMS) return { state, continue: C.then(storms ? StormsCrisis(CourtCrises(rest, then)) : next) }
  const opened = openCourtStep(state, card, slot)
  const report: Action = { type: 'campaign/court-report', from: state.log.length, then: next }

  // A printing plays as the card it prints (docs/27 section 2.3).
  switch (rulesOf(card)) {
    case POPULIST_DEMANDS:
      return { state: populistCrisis(opened), continue: C.then(report) }
    case COUNCIL_INTRIGUE:
      return { state: intrigueCrisis(opened, slot), continue: C.then(report) }
    case DIPLOMATIC_FIASCO:
      return {
        state: fiascoAgentsHome(said(opened, 'Diplomatic Fiasco: a crisis'), slot),
        continue: C.then(Fiasco(state.initiativeOrder, { type: 'campaign/bury-slot', slot, then: report })),
      }
    case SONG_OF_FREEDOM:
      return songCrisis(opened, report)
    case BLIGHT_LOOMS:
      return { state: buryFromRow(bloom(opened), slot), continue: C.then(report) }
    case AGAINST_HEGEMONY:
      // The Hegemon's: "Bury this card." With no Banner on the map it has left the Court already.
      return { state: buryFromRow(said(opened, 'Against Hegemony: a crisis'), slot), continue: C.then(report) }
    case OUTRAGE_SPREADS:
      return { state: discardFromRow(outrageCrisis(opened), slot), continue: C.then(report) }
    case TERROR_STRIKE: {
      // The Partisan's: shuffled into the deck, which refills the slot (`terror.ts`).
      const { state: struck, uncovered } = terrorStrikes(opened)
      return { state: leaveRow(struck, slot, terrorIntoDeck), continue: C.then(settledFirst(uncovered, report)) }
    }
    case PLANET_EATER_LOOSE:
      // The Planet Breaker's, which stays in the Court (`planet-eater.ts`).
      return { state: eaterCrisis(opened), continue: C.then(report) }
    case POLITICAL_INTRIGUE:
      return { state: buryFromRow(politicalCrisis(opened), slot), continue: C.then(report) }
    case BLIGHT_PURGE:
      // The Blight Speaker's two: Power for Blight Trophies, and agents back from the Court
      // (`blight-cards.ts`).
      return { state: buryFromRow(purgeCrisis(opened), slot), continue: C.then(report) }
    case BLIGHT_PANIC:
      return { state: opened, continue: panicCrisis(opened, { type: 'campaign/bury-slot', slot, then: report }) }
    case UNSTABLE_HARVESTER:
    case UNSTABLE_SEEKER:
    case UNSTABLE_PROTECTOR:
    case UNSTABLE_WARRIOR:
      // "Scrap this card if the Golem is not in play" (`unstable.ts`).
      if (golemGone(opened, card)) return { state: leaveRow(opened, slot, scrapUnstable), continue: C.then(report) }
      return unstableCrisis(opened, card, report)
    case PLOT_TO_KIDNAP:
      // It stays in the Court: the card does not dispose of itself (`young-light.ts`).
      return { state: kidnapCrisis(opened, slot), continue: C.then(report) }
    case COMMAND_CHAOS:
      // The Admiral's for Act II, which stays in the Court too (`command-chaos.ts`).
      return { state: chaosCrisis(opened, slot, leaveRow), continue: C.then(report) }
    case GUILD_STRUGGLE:
      // The Advocate's printing: each player in turn order gives a Guild card on (`liaisons.ts`).
      return {
        state: said(opened, 'Guild Struggle: a crisis'),
        continue: C.then(Struggle(state.initiativeOrder, [], { type: 'campaign/bury-slot', slot, then: report })),
      }
    case EMPIRE_FALLS: {
      // The Steward's: discarded on an Arrow, which is all it acts on (`steward-cards.ts`).
      const { state: after, fell } = empireFalls(opened)
      return { state: fell ? discardFromRow(after, slot) : after, continue: C.then(report) }
    }
    case IMPERIAL_DEFECTORS: {
      // The Admiral's: in the rolled cluster, then buried (`admiral-cards.ts`).
      const cluster = campaignState(opened).lastEvent?.cluster
      if (cluster === undefined) throw new Error('Imperial Defectors has no rolled cluster')
      return defectorsCrisis(opened, cluster, { type: 'campaign/bury-slot', slot, then: report })
    }
    case MASS_UPRISING:
      // The Admiral's printing: every damaged ship, then buried (`admiral-cards.ts`).
      return { state: buryFromRow(uprisingCrisis(opened), slot), continue: C.then(report) }
    case GUILD_FAIR:
      // The Advocate's two for Act III: Guild cards secured, and Guild cards buried
      // (`guildmasters.ts`).
      return fairCrisis(opened, { type: 'campaign/bury-slot', slot, then: report })
    case GUILDS_WITHDRAW:
      return withdrawCrisis(opened, { type: 'campaign/bury-slot', slot, then: report })
    case FEAST_DAY:
      // The Warden's two for Act III: scrapped, and the agents on it too (`warden-cards.ts`).
      return { state: leaveRow(feastCrisis(opened, slot), slot, scrapFeast), continue: C.then(report) }
    case GOLEM_WORSHIP:
      // The Caretaker's for Act III: a city back from each player with a Golem
      // (`golem-worship.ts`).
      return worshipCrisis(opened, { type: 'campaign/bury-slot', slot, then: report })
    case EXTORTION:
      // The Magnate's for Act III: a resource from whoever has the most of each (`extortion.ts`).
      return { state: discardFromRow(extortionCrisis(opened), slot), continue: C.then(report) }
    case ITINERANT_EMPATHS:
      // The Pacifist's for Act III: Psionic for the player with the least Power
      // (`itinerant-empaths.ts`).
      return { state: discardFromRow(empathsCrisis(opened), slot), continue: C.then(report) }
    case NAVY_REPRISAL: {
      // The Steward's for Act III: the Imperial ships hit the Outlaws' (`navy-reprisal.ts`).
      const { state: hit, uncovered } = navyCrisis(opened)
      return { state: buryFromRow(hit, slot), continue: C.then(settledFirst(uncovered, report)) }
    }
    case SEEK_THE_PORTAL:
      // The Pathfinder's two for Act III, which stay in the Court: a ship from each player, and on
      // an Arrow a Guild card (`seek-the-portal.ts`).
      return seekCrisis(opened, report)
    case CALL_TO_PILGRIMAGE:
      return callCrisis(opened, report)
    case RUMORS_SPREAD: {
      // The Pirate's two for Act III, which stay unless a Rumor is turned face up (`rumors.ts`).
      const { state: spread, turned } = rumorsCrisis(opened)
      return { state: turned ? discardFromRow(spread, slot) : spread, continue: C.then(report) }
    }
    case CALL_TO_ACTION: {
      // The Pirate's too. The base card has no Crisis, and is in no campaign's Court (`pirate.ts`).
      const { state: called, drawn } = actionCrisis(opened)
      return { state: drawn ? discardFromRow(called, slot) : called, continue: C.then(report) }
    }
    default:
      throw new Error(`the Vox card ${card} has no Crisis written`)
  }
}

/**
 * Passage Storms' Crisis (`passage-storms.ts`), from wherever in the Court it is by now: a card it
 * was attached to may have left in its own, and it has the slot. It goes under the top card of the
 * deck, and a slot of its own is refilled.
 */
export function performStormsCrisis(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const at = stormsAt(state)
  if (at === undefined) return { state, continue: C.then(then) }
  const opened = markStep(openCourtStep(state, PASSAGE_STORMS, at.slot), [TWISTED_PASSAGE])
  const { state: hit, uncovered } = stormsHit(opened)
  const report: Action = { type: 'campaign/court-report', from: state.log.length, then }
  return {
    state: at.attached ? stormsUnder(hit) : leaveRow(hit, at.slot, stormsUnder),
    continue: C.then(settledFirst(uncovered, report)),
  }
}

/**
 * The Crisis of a Diplomatic Fiasco attached to the Imperial Council, and then on to `then`, which
 * comes back to the slot for Passage Storms attached there too. Burying a card that is attached
 * does nothing to the one it was attached to (campaign rulebook p27), so the Council's agents stay
 * on it.
 */
function attachedFiasco(state: GameState, card: string, then: Action): RuleResult {
  const report: Action = { type: 'campaign/court-report', from: state.log.length, then }
  return {
    state: said(openCourtStep(state, card, COUNCIL_SLOT), 'Diplomatic Fiasco: a crisis'),
    continue: C.then(Fiasco(state.initiativeOrder, { type: 'campaign/bury-attached', card, then: report })),
  }
}

/**
 * Before play goes on: "Scrap this if no Banners are on the map", in the Court, as soon as it is so.
 * Its agents go home and the slot is refilled, by a card this may be true of too
 * (`happy-hosts.ts`).
 */
export function scrapAgainstHegemony(state: GameState, next: Continue): RuleResult | undefined {
  let scrapped = state
  for (let slot = againstNothing(scrapped); slot !== undefined; slot = againstNothing(scrapped)) {
    scrapped = leaveRow(scrapped, slot, scrapAgainst)
  }
  return scrapped === state ? undefined : { state: scrapped, continue: next }
}

/** A Vox card's Crisis is done: stop on it, with what the log says it did. */
export function performCourtReport(state: GameState, action: Action): RuleResult {
  const step = campaignState(state).step
  if (step?.kind !== 'court') throw new Error('a Court Crisis is reported with none open')
  return pause(
    state,
    { ...step, lines: state.log.slice(action['from'] as number) },
    action['then'] as Action,
    `The Court Crisis: ${courtCard(step.card).name}`,
  )
}

export function performBurySlot(state: GameState, action: Action): RuleResult {
  return { state: buryFromRow(state, action['slot'] as number), continue: C.then(action['then'] as Action) }
}

/** A card attached to the Council, buried by its own Crisis. */
export function performBuryAttached(state: GameState, action: Action): RuleResult {
  return { state: bury(state, action['card'] as string), continue: C.then(action['then'] as Action) }
}

/**
 * Populist Demands: "Return the declared ambition marker of highest Power to Available
 * Ambitions." The ambition loses that declaration; the card stays in the Court.
 */
function populistCrisis(state: GameState): GameState {
  if (state.declared.length === 0) return said(state, 'Populist Demands: no ambition is declared')
  const highest = state.declared.reduce((a, b) => (b.marker.high > a.marker.high ? b : a))
  const others = state.declared.length - 1
  return {
    ...said(
      state,
      `Populist Demands: the ${highest.marker.high}/${highest.marker.low} marker left ${highest.ambition}`,
      ...(others > 0 ? [`Populist Demands: it was the highest of the ${others + 1} markers declared`] : []),
    ),
    declared: state.declared.filter((d) => d !== highest),
    ambitionable: [...state.ambitionable, highest.marker],
  }
}

/** Council Intrigue: "Flip the Imperial Council to In Session. Move agents from here to it. Bury this card." */
function intrigueCrisis(state: GameState, slot: number): GameState {
  let figures = state.figures
  const moved = agentsOn(state, slot)
  for (const id of moved) figures = move(figures, id, Location.court(COUNCIL_SLOT))
  const note = moved.length > 0 ? `, and ${moved.length} agent(s) moved to it` : ''
  const next = withCampaignState(
    { ...said(state, `Council Intrigue: the Imperial Council is in session${note}`), figures },
    { council: 'in session' },
  )
  return buryFromRow(next, slot)
}

const Fiasco = (factions: readonly FactionId[], then: Action): Action => ({
  type: 'campaign/fiasco',
  factions,
  then,
})

const guildsOf = (state: GameState, faction: FactionId): string[] =>
  securedCards(state, faction).filter((id) => courtCard(id).kind === 'guild')

const count = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`

/**
 * The agents on Diplomatic Fiasco go home before its Crisis counts anyone's supply: the official
 * FAQ for the card rules that they are returned first. With a card attached they stay for it, and
 * are in nobody's supply. Taken by a secure, the card has no agents left on it by then.
 */
function fiascoAgentsHome(state: GameState, slot: number): GameState {
  const home = agentsHome(state, slot)
  const sent = agentsOn(state, slot).length - agentsOn(home, slot).length
  if (sent === 0) return home
  return said(home, `Diplomatic Fiasco: ${count(sent, 'agent')} on it went back to their supplies before the count`)
}

/**
 * Diplomatic Fiasco: "each player with more Guild cards than agents in their supply must discard
 * Guild cards until their Guild cards equal their agents." Each such player chooses which, unless
 * every card that can go has to. A protected card counts and is never discarded, as the card
 * itself reminds and the campaign rulebook says (p27), so a player may end above their agents.
 */
export function performFiasco(state: GameState, action: Action): RuleResult {
  const [faction, ...rest] = action['factions'] as readonly FactionId[]
  const then = action['then'] as Action
  if (faction === undefined) return { state, continue: C.then(then) }

  const guilds = guildsOf(state, faction)
  const open = guilds.filter((card) => !isProtected(card))
  const kept = guilds.length - open.length
  const agents = agentsInReserve(state, faction)
  const excess = Math.min(guilds.length - agents, open.length)
  // Said once for each player: a player still choosing is asked again, and not told of again.
  const stood =
    action['again'] === true
      ? state
      : said(
          state,
          `Diplomatic Fiasco: ${faction} has ${count(guilds.length, 'Guild card')}` +
            `${kept > 0 ? ` (${kept} protected)` : ''} to ` +
            `${count(agents, 'agent')} in supply, so ${excess > 0 ? `${excess} must go` : 'none must go'}`,
        )
  if (excess <= 0) return { state: stood, continue: C.then(Fiasco(rest, then)) }
  if (excess >= open.length) {
    let next = stood
    for (const card of open) next = discardGuild(next, faction, card)
    return { state: next, continue: C.then(Fiasco(rest, then)) }
  }
  return {
    state: stood,
    continue: C.ask(
      faction,
      open.map((card) => ({
        type: 'campaign/fiasco-discard',
        faction,
        card,
        // The same line again: this player is asked until its cards and its agents are level.
        factions: [faction, ...rest],
        then,
        label: `Discard ${courtCard(card).name}`,
      })),
      `Diplomatic Fiasco: discard ${excess} Guild card${excess === 1 ? '' : 's'}`,
    ),
  }
}

function discardGuild(state: GameState, faction: FactionId, card: string): GameState {
  return {
    ...said(state, `${faction} discarded ${courtCard(card).name} (Diplomatic Fiasco)`),
    courtCards: move(state.courtCards, card, CourtPile.discard()),
  }
}

export function performFiascoDiscard(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  if (!guildsOf(state, faction).includes(card)) throw new Error(`${faction} holds no ${card}`)
  if (isProtected(card)) throw new Error(`${card} is protected and cannot be discarded`)
  return {
    state: discardGuild(state, faction, card),
    continue: C.then({ ...Fiasco(action['factions'] as readonly FactionId[], action['then'] as Action), again: true }),
  }
}

/** A city on the map, as a Song of Freedom option. Asked as the base card asks, so the map draws it. */
const freeCity = (faction: FactionId, s: SystemId, city: FigureId, crisis: boolean, then: unknown): Action => ({
  type: 'vox/free-city',
  faction,
  system: s,
  city,
  card: SONG_OF_FREEDOM,
  crisis,
  then,
  label: `Replace ${parseFigureId(city).color}'s city in ${s} with a Free city`,
})

const citiesOnMap = (state: GameState, test: (s: SystemId, owner: string) => boolean): [SystemId, FigureId][] =>
  state.board.systems.flatMap((s) =>
    contentsOf(state.figures, Location.system(s))
      .filter((id) => {
        const f = parseFigureId(id)
        return f.piece === 'City' && f.color !== 'free' && test(s, f.color)
      })
      .map((id): [SystemId, FigureId] => [s, id]),
  )

/**
 * Song of Freedom's Crisis: "The player with the most Power must replace a Loyal city with a
 * Free city." A tie goes to whoever is earliest in turn order.
 */
function songCrisis(state: GameState, then: Action): RuleResult {
  const leader = state.initiativeOrder.reduce((a, b) => ((state.power[b] ?? 0) > (state.power[a] ?? 0) ? b : a))
  const most = state.power[leader] ?? 0
  const level = state.initiativeOrder.filter((f) => f !== leader && (state.power[f] ?? 0) === most)
  const told = said(
    state,
    `Song of Freedom: ${leader} has the most Power, ${most}` +
      (level.length > 0 ? `, level with ${level.join(' and ')} and ahead of them in turn order` : ''),
  )
  const cities = citiesOnMap(told, (_s, owner) => owner === leader)
  if (cities.length === 0) {
    return { state: said(told, `Song of Freedom: ${leader} has no city to free`), continue: C.then(then) }
  }
  const options = cities.map(([s, city]) => freeCity(leader, s, city, true, then))
  if (options.length === 1) return { state: told, continue: C.then(options[0]!) }
  return {
    state: told,
    continue: C.ask(leader, options, 'Song of Freedom: replace one of your cities with a Free city'),
  }
}

/**
 * Song of Freedom, secured: "You may replace any Loyal or Rival city you control with a Free
 * city. If you do, you may seize the initiative. Shuffle this card into the Court deck."
 */
function songSecured(state: GameState, faction: FactionId, then: unknown): RuleResult {
  const cities = citiesOnMap(state, (s) => rules(state, faction, s))
  const skip: Action = { type: 'vox/done', faction, card: SONG_OF_FREEDOM, then, bury: true, label: 'Skip' }
  if (cities.length === 0) return { state, continue: C.then(skip) }
  return {
    state,
    continue: C.ask(
      faction,
      [...cities.map(([s, city]) => freeCity(faction, s, city, false, then)), skip],
      'Song of Freedom: replace a city you control with a Free city',
    ),
  }
}

/** True for a Song of Freedom choice from the campaign's printing of the card. */
export function isCampaignSong(action: Action): boolean {
  return action['card'] === SONG_OF_FREEDOM
}

export function performFreeCity(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const s = action['system'] as SystemId
  const city = action['city'] as FigureId
  const then = action['then']
  const owner = parseFigureId(city).color

  // The Free supply is sized never to run out (`FREE_CITIES`).
  const free = contentsOf(state.figures, Location.reserve('free')).find((id) => parseFigureId(id).piece === 'City')
  if (free === undefined) throw new Error('the Free supply has no city left')
  const figures = move(move(state.figures, city, Location.reserve(owner)), free, Location.system(s))
  // "If the old piece was damaged, the new piece is placed damaged" (p17).
  const damaged = state.damaged.filter((id) => id !== city)
  const next: GameState = {
    ...said(state, `Song of Freedom: ${owner}'s city in ${s} became a Free city`),
    figures,
    damaged: state.damaged.includes(city) ? [...damaged, free] : damaged,
  }
  // The city back on its owner's board covers a resource slot, so the owner then discards what
  // they can no longer hold.
  const after = settleSlots(owner, then) as Action
  if (action['crisis'] === true) return { state: markStep(next, [s]), continue: C.then(after) }

  const done: Action = { type: 'vox/done', faction, card: SONG_OF_FREEDOM, then: after, bury: true, label: 'Skip' }
  // "If you do, you may seize the initiative": only if nobody has, and you are not leading.
  if (next.seized === undefined && next.initiativeOrder[0] !== faction) {
    return {
      state: next,
      continue: C.ask(
        faction,
        [{ type: 'vox/free-seize', faction, card: SONG_OF_FREEDOM, then: after, label: 'Seize the initiative' }, done],
        'Song of Freedom',
      ),
    }
  }
  return { state: next, continue: C.then(done) }
}

const blightAt = (state: GameState, s: SystemId): FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).piece === 'Blight')

/**
 * Blight Looms' Crisis: "Repair all Blight in the rolled cluster. Place 1 damaged Blight at each
 * planet of the rolled symbol with no Blight." With the supply empty a Blight comes from "the
 * player who has the most Blight Trophies" (p19).
 */
function bloom(state: GameState): GameState {
  const rolled = campaignState(state).lastEvent
  if (rolled === undefined) return said(state, 'Blight Looms: no dice have been rolled')

  let figures = state.figures
  let damaged = [...state.damaged]
  let repaired = 0
  const mended: SystemId[] = []
  const placed: SystemId[] = []
  const blighted: SystemId[] = []
  const short: SystemId[] = []
  for (const s of state.board.systems) {
    const info = system(s)
    if (info.cluster === rolled.cluster) {
      for (const id of blightAt(state, s)) {
        if (damaged.includes(id)) {
          repaired += 1
          if (!mended.includes(s)) mended.push(s)
        }
        damaged = damaged.filter((d) => d !== id)
      }
    }
    if (info.symbol !== rolled.symbol) continue
    if (blightAt(state, s).length > 0) {
      blighted.push(s)
      continue
    }
    const fresh = blightToPlace(state, figures)?.id
    if (fresh === undefined) {
      short.push(s)
      continue
    }
    figures = move(figures, fresh, Location.system(s))
    damaged.push(fresh)
    placed.push(s)
  }
  const next = said(
    state,
    `Blight Looms: ${repaired} Blight repaired in cluster ${rolled.cluster}` +
      (placed.length > 0 ? `, and damaged Blight placed in ${placed.join(', ')}` : ''),
    ...(blighted.length > 0
      ? [`Blight Looms: ${blighted.join(', ')} had Blight already, and ${blighted.length === 1 ? 'gets' : 'get'} none`]
      : []),
    ...(short.length > 0 ? [`Blight Looms: no Blight was left to place in ${short.join(', ')}`] : []),
  )
  return markStep({ ...next, figures, damaged }, [...mended, ...placed])
}

/**
 * Outrage Spreads, which the Partisan's Resolution card carries into Act II: "Crisis: every player
 * Provokes Outrage of the rolled planet. Discard this card." The rolled planet is the one of the
 * rolled symbol in the rolled cluster, of the type it is now (`planetResource`), so a changed type
 * counts. Each player provokes it in initiative order (docs/27 section 3). A cluster out of play
 * has no planet, and nobody provokes anything.
 */
function outrageCrisis(state: GameState): GameState {
  const rolled = campaignState(state).lastEvent
  if (rolled === undefined) return said(state, 'Outrage Spreads: no dice have been rolled')
  const planet = state.board.systems.find((s) => system(s).cluster === rolled.cluster && system(s).symbol === rolled.symbol)
  const type = planet === undefined ? undefined : planetResource(state, planet)
  if (planet === undefined || type === undefined) {
    return said(state, `Outrage Spreads: cluster ${rolled.cluster} has no ${rolled.symbol} planet in play`)
  }
  let next = markStep(said(state, `Outrage Spreads: every player provokes ${type} Outrage, the type of ${planet}`), [planet])
  for (const faction of state.initiativeOrder) next = provokeOutrage(next, faction, type)
  return next
}

/** An agent in `faction`'s supply, to give as a Favor. */
const agentInSupply = (figures: GameState['figures'], faction: FactionId): FigureId | undefined =>
  contentsOf(figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')

/**
 * Political Intrigue (the Founder's, docs/27 section 5): every player gives Favors by the symbol
 * rolled. An Arrow, one to the player on their left; a Hex, one to the player on their right; a
 * Crescent, one to each. Then the card is buried.
 *
 * Left is the next seat in the seating order (`state.factions`), and right the seat before. A
 * Favor is an agent from the giver's supply, placed with the receiver's Favors (`edicts.ts`). A
 * player with no agent left gives none, and one with a single agent, on a Crescent, gives it to
 * the left. At two players the left and the right are the one rival, given two on a Crescent.
 */
function politicalCrisis(state: GameState): GameState {
  const rolled = campaignState(state).lastEvent
  if (rolled === undefined) return said(state, 'Political Intrigue: no dice have been rolled')
  const seats = state.factions
  const sides = rolled.symbol === 'Arrow' ? 'left' : rolled.symbol === 'Hex' ? 'right' : 'left and right'
  const lines = [`Political Intrigue: ${rolled.symbol} rolled, so each player gives a Favor to the player on their ${sides}`]
  let figures = state.figures
  for (const giver of state.initiativeOrder) {
    const at = seats.indexOf(giver)
    const left = seats[(at + 1) % seats.length]!
    const right = seats[(at + seats.length - 1) % seats.length]!
    const to = rolled.symbol === 'Arrow' ? [left] : rolled.symbol === 'Hex' ? [right] : [left, right]
    for (const receiver of to) {
      const agent = agentInSupply(figures, giver)
      if (agent === undefined) {
        lines.push(`Political Intrigue: ${giver} has no agent in supply to give ${receiver}`)
        break
      }
      figures = move(figures, agent, Favors(receiver))
      lines.push(`Political Intrigue: ${giver} gave ${receiver} a Favor`)
    }
  }
  return { ...said(state, ...lines), figures }
}

// --- the Vox cards, secured ----------------------------------------------------------------

const done = (faction: FactionId, card: string, then: unknown, label?: string): Action => ({
  type: 'vox/done',
  faction,
  card,
  then,
  ...(label === undefined ? {} : { label }),
})

/**
 * True for a card whose disposal is this module's: buried, where the base rules would discard.
 * Guild Struggle is the Advocate's printing, as the campaign deals no base Guild Struggle.
 */
export function buriesWhenDone(action: Action): boolean {
  const card = rulesOf(action['card'] as string)
  return (
    card === POPULIST_DEMANDS ||
    card === COUNCIL_INTRIGUE ||
    card === DIPLOMATIC_FIASCO ||
    card === BLIGHT_LOOMS ||
    card === BLIGHT_PANIC ||
    card === GUILD_STRUGGLE ||
    card === EMPIRE_FALLS ||
    card === GUILD_FAIR ||
    card === GUILDS_WITHDRAW ||
    card === FEAST_DAY ||
    card === NAVY_REPRISAL
  )
}

/**
 * "Bury this card": out of the discard a secure leaves it in, to the bottom of the deck. Guild
 * Struggle first puts the discard's Guild cards back into the deck, which the base card skips
 * after "Steal nothing" (`liaisons.ts`).
 */
export function performVoxDone(state: GameState, action: Action): RuleResult {
  const card = action['card'] as string
  const before = rulesOf(card) === GUILD_STRUGGLE ? recycleGuilds(state) : state
  return { state: bury(before, card), continue: C.then(action['then'] as Action) }
}

/** The campaign's Vox cards as they are secured. Populist Demands is the base card's own effect. */
export function performVoxTrigger(state: GameState, action: Action): RuleResult | undefined {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const then = action['then']
  switch (rulesOf(card)) {
    case COUNCIL_INTRIGUE: {
      // Reached only when the card is taken some other way than a secure (a ransack): there are
      // no agents of the taker's to move, and the Council still comes back into session.
      const next = withCampaignState(said(state, 'Council Intrigue: the Imperial Council is in session'), {
        council: 'in session',
      })
      return { state: next, continue: C.then(done(faction, card, then)) }
    }
    case EMPIRE_FALLS:
      // As Council Intrigue, taken some other way than a secure: no agents of the taker's to move.
      return { state, continue: C.then(done(faction, card, then)) }
    case DIPLOMATIC_FIASCO: {
      // "When Secured: Rivals resolve the Crisis."
      const rivals = state.initiativeOrder.filter((f) => f !== faction)
      return { state, continue: C.then(Fiasco(rivals, done(faction, card, then))) }
    }
    case GUILD_FAIR:
      return fairSecured(state, faction, done(faction, card, then))
    case FEAST_DAY:
      return feastSecured(state, faction, done(faction, card, then))
    case NAVY_REPRISAL:
      return navySecured(state, faction, done(faction, card, then))
    case GOLEM_WORSHIP:
      return worshipSecured(state, faction, done(faction, card, then))
    case EXTORTION:
      return extortionSecured(state, faction, done(faction, card, then))
    case ITINERANT_EMPATHS:
      return { state: empathsSecured(state, faction), continue: C.then(done(faction, card, then)) }
    case GUILDS_WITHDRAW: {
      // "When Secured: Each Rival must bury 1 Guild card."
      const rivals = state.initiativeOrder.filter((f) => f !== faction)
      return { state, continue: C.then(Withdraw(rivals, done(faction, card, then))) }
    }
    case SONG_OF_FREEDOM:
      return songSecured(state, faction, then)
    case BLIGHT_LOOMS:
    case BLIGHT_PANIC:
      return bloomSecured(state, faction, card, then)
    case BLIGHT_PURGE:
      return { state: purgeSecured(state, faction), continue: C.then(done(faction, card, then)) }
    case POLITICAL_INTRIGUE:
      return { state: politicalSecured(state, faction), continue: C.then(done(faction, card, then)) }
    case UNSTABLE_HARVESTER:
    case UNSTABLE_SEEKER:
    case UNSTABLE_PROTECTOR:
    case UNSTABLE_WARRIOR:
      // Its Golem gone, the card goes from the discard the secure left it in to the scrap.
      if (golemGone(state, card)) return { state: scrapUnstable(state, card), continue: C.then(then as Action) }
      return { state: unstableSecured(state, faction, card), continue: C.then(done(faction, card, then)) }
    case PLOT_TO_KIDNAP:
      return { state: kidnapSecured(state, faction), continue: C.then(done(faction, card, then)) }
    case IMPERIAL_DEFECTORS:
      // By the errata: its Crisis in a cluster of the securer's choice, then buried or discarded.
      return defectorsSecured(state, faction, card, then)
    case COMMAND_CHAOS:
      return chaosSecured(state, faction, then)
    case AGAINST_HEGEMONY:
      return againstSecured(state, faction, card, then)
    case TERROR_STRIKE: {
      // Its Crisis but for the securer's own pieces, and then the deck, not the discard
      // (`terror.ts`).
      const { state: struck, uncovered } = terrorStrikes(state, faction)
      return { state: terrorIntoDeck(struck, card), continue: C.then(settledFirst(uncovered, then as Action)) }
    }
    case SEEK_THE_PORTAL:
      // Both are shuffled into the deck (`seek-the-portal.ts`).
      return seekSecured(state, faction, card, then as Action)
    case CALL_TO_PILGRIMAGE:
      return callSecured(state, faction, card, then as Action)
    case RUMORS_SPREAD:
      return rumorsSecured(state, faction, done(faction, card, then))
    case ARMISTICE:
      // Its agents were moved before it was taken (`module.ts`), and it is not discarded.
      return armisticeSecured(state, card, then as Action)
    default:
      return undefined
  }
}

/**
 * Political Intrigue, secured: "Take 1 Favor from each Rival", as the Imperial Demand takes one,
 * an agent from their supply (`edicts.ts`). A rival with no agent left gives none. The card is
 * then discarded, as the base rules discard a secured Vox card.
 */
function politicalSecured(state: GameState, faction: FactionId): GameState {
  const lines: string[] = []
  let figures = state.figures
  for (const rival of state.initiativeOrder.filter((f) => f !== faction)) {
    const agent = agentInSupply(figures, rival)
    if (agent === undefined) {
      lines.push(`Political Intrigue: ${rival} has no agent in supply to give`)
      continue
    }
    figures = move(figures, agent, Favors(faction))
    lines.push(`Political Intrigue: ${faction} took a Favor from ${rival}`)
  }
  return { ...said(state, ...lines), figures }
}

/**
 * Blight Looms, secured: "You may destroy all damaged Blight in a cluster with Loyal pieces."
 * Asked as Mass Uprising asks for a cluster, so the map draws it. Destroyed Blight is a trophy.
 * Blight Panic's is the same, but the securer must while there is any such cluster.
 */
function bloomSecured(state: GameState, faction: FactionId, card: string, then: unknown): RuleResult {
  const clusters = state.board.clusters.filter((cluster) => {
    const here = state.board.systems.filter((s) => system(s).cluster === cluster)
    const loyal = here.some((s) =>
      contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).color === faction),
    )
    return loyal && here.some((s) => blightAt(state, s).some((id) => state.damaged.includes(id)))
  })
  if (clusters.length === 0) return { state, continue: C.then(done(faction, card, then)) }
  const skip = rulesOf(card) === BLIGHT_PANIC ? [] : [done(faction, card, then, 'Destroy nothing')]
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...clusters.map((cluster) => ({
          type: 'vox/uprising',
          faction,
          cluster,
          card,
          then,
          label: `Destroy the damaged Blight in cluster ${cluster}`,
        })),
        ...skip,
      ],
      `${courtCard(card).name}: destroy all damaged Blight in a cluster where you have pieces`,
    ),
  }
}

/** True for a cluster choice that is Blight Looms' or Blight Panic's, not Mass Uprising's. */
export function isBlightLooms(action: Action): boolean {
  const card = action['card']
  return typeof card === 'string' && [BLIGHT_LOOMS, BLIGHT_PANIC].includes(rulesOf(card))
}

export function performBloomDestroy(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const cluster = action['cluster'] as number
  const card = action['card'] as string
  let figures = state.figures
  let damaged = [...state.damaged]
  let destroyed = 0
  const struck = new Set<SystemId>()
  for (const s of state.board.systems) {
    if (system(s).cluster !== cluster) continue
    for (const id of blightAt(state, s)) {
      if (!state.damaged.includes(id)) continue
      figures = move(figures, id, Location.trophies(faction))
      damaged = damaged.filter((d) => d !== id)
      destroyed += 1
      struck.add(s)
    }
  }
  const cleared: GameState = {
    ...said(state, `${faction} destroyed ${destroyed} damaged Blight in cluster ${cluster} (${courtCard(card).name})`),
    figures,
    damaged,
  }
  return {
    // Which costs a holder of Blight Society an agent (`naturalist.ts`), and is harm at each of
    // those planets (`harm.ts`).
    state: destroyed > 0 ? scrapForBlight(provokeEmpathy(cleared, faction, [...struck]), faction) : cleared,
    continue: C.then(done(faction, card, action['then'])),
  }
}

/**
 * True when `action` secures Council Intrigue, or the Steward's Empire Falls, whose secured effect
 * has to see the agents first.
 */
export function securesIntrigue(state: GameState, action: Action): boolean {
  const card = cardIn(state, action['slot'] as number)
  return card !== undefined && (rulesOf(card) === COUNCIL_INTRIGUE || card === EMPIRE_FALLS)
}

/**
 * Council Intrigue, secured: "Flip the Imperial Council to In Session. You may move any Loyal
 * agents from here to other Court cards (even the Council). Bury this card." Empire Falls,
 * secured, moves them the same way, and leaves the Council as it is (`steward-cards.ts`).
 *
 * The base rules send the securer's agents home as they take the card, so they are counted
 * first, and that many may be put back out. The base secure has refilled the slot by then; the
 * card drawn there is not one of the "other Court cards", so it is left out (`from`).
 */
export function performSecureIntrigue(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const from = action['slot'] as number
  const card = cardIn(state, from) ?? COUNCIL_INTRIGUE
  const mine = agentsOn(state, from).filter((id) => parseFigureId(id).color === faction).length
  const secured = StandardActionsModule.perform(state, action)
  const next =
    card === EMPIRE_FALLS
      ? secured.state
      : withCampaignState(said(secured.state, 'Council Intrigue: the Imperial Council is in session'), {
          council: 'in session',
        })
  return {
    state: next,
    continue: C.then({ type: 'campaign/intrigue', faction, agents: mine, from, card, then: action['then'] }),
  }
}

/**
 * Up to `agents` moves, one at a time, to any card in the Court but the one in `from`, the slot
 * Council Intrigue (or Empire Falls) was secured from. A save from before `from` was recorded has
 * none.
 */
export function performIntrigue(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const agents = action['agents'] as number
  const from = action['from'] as number | undefined
  const then = action['then']
  // The card secured, which is buried when the moves are done. A save from before it was
  // recorded secured the campaign's own.
  const card = (action['card'] as string | undefined) ?? COUNCIL_INTRIGUE
  const finish = done(faction, card, then, 'Move no more')
  if (agents <= 0 || agentInReserve(state, faction) === undefined) return { state, continue: C.then(finish) }
  const options: Action[] = slotsInCourt(state)
    .filter((slot) => slot !== from && cardIn(state, slot) !== undefined)
    .map((slot) => ({
      type: 'campaign/intrigue-place',
      faction,
      slot,
      agents,
      ...(from === undefined ? {} : { from }),
      card,
      then,
      label: `Move an agent to ${courtCard(cardIn(state, slot)!).name}`,
    }))
  return {
    state,
    continue: C.ask(faction, [...options, finish], `${courtCard(card).name}: move up to ${agents} of your agents`),
  }
}

export function performIntriguePlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const from = action['from'] as number | undefined
  const card = action['card'] as string | undefined
  if (slot === from) throw new Error(`${courtCard(card ?? COUNCIL_INTRIGUE).name} moves agents to other Court cards`)
  const agent = agentInReserve(state, faction)
  if (agent === undefined) throw new Error(`${faction} has no agent to move`)
  const target = cardIn(state, slot)
  return {
    state: {
      ...said(state, `${faction} moved an agent to ${target === undefined ? `slot ${slot}` : courtCard(target).name}`),
      figures: move(state.figures, agent, Location.court(slot)),
    },
    continue: C.then({
      type: 'campaign/intrigue',
      faction,
      agents: (action['agents'] as number) - 1,
      ...(from === undefined ? {} : { from }),
      ...(card === undefined ? {} : { card }),
      then: action['then'],
    }),
  }
}

// --- Guild Envoys Depart -------------------------------------------------------------------

/**
 * The two-player edict: "Bury all Guild cards in the Court with no agents on them, then refill
 * the Court" (p21). It is in force only at two players, and resolves ahead of the Policy.
 */
export function departEnvoys(state: GameState): GameState {
  if (state.factions.length !== 2) return state
  let next = state
  const left: number[] = []
  for (const slot of courtSlots(state.factions.length)) {
    const card = cardIn(next, slot)
    if (card === undefined || courtCard(card).kind !== 'guild' || agentsOn(next, slot).length > 0) continue
    next = { ...next, courtCards: move(next.courtCards, card, CourtPile.deck()) }
    left.push(slot)
  }
  if (left.length === 0) return said(next, 'Guild Envoys Depart: every Guild card in the Court has an agent on it')
  next = said(next, `Guild Envoys Depart: ${left.length} Guild card${left.length === 1 ? '' : 's'} buried`)
  for (const slot of left) next = refill(next, slot)
  return next
}
