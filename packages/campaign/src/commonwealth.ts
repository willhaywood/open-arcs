/**
 * The Founder kept for Act II: the Commonwealth, its Ambition marker, and the Armistices (docs/29
 * section 9).
 *
 *   - **Setup** (objective card `f02-12`, setup side): the Founder gains the title Founder of the
 *     Commonwealth and the Commonwealth Ambition marker. The laws Commonwealth Ambition and
 *     Commonwealth Membership come into force, and Call for Armistice joins the Edicts with the 2
 *     Armistices under it. Every player becomes a Member, the Founder included.
 *   - **Objective**, 12, 14 or 16 at two, three or four players: 2 for each Member when the
 *     Commonwealth wins the marked ambition, and as a chapter ends 1 for each Free city on the map
 *     in a system the Empire does not control.
 *   - **Commonwealth Ambition** (law, `f02-14`): when the Founder declares an ambition, they may put
 *     the marker on its box. That ambition is then scored with the Members as one player, and pays
 *     only an untied first place (`scoreAsOne` in the engine).
 *   - **Commonwealth Membership** (law, `f02-22`): a Member acts with Free buildings the Empire does
 *     not control as if they were Loyal. One who harms a Free building loses the title for good.
 *   - **Call for Armistice** (Edict 25, `f02-15`): the Member with the least Power may attach an
 *     Armistice to a Court card.
 *   - **An Armistice** (`f02-16` and `f02-17`, a Vox card with no Crisis): while one is in the Court,
 *     Members cannot harm each other or Free buildings. Whoever secures it moves every agent on its
 *     card to other Court cards, and it goes back under the edict.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 9 settles:
 *
 *   - **Who has won an ambition**, for anything but its Power, is each player's own count, so an
 *     objective that pays for a win reads it as ever.
 *   - **The marker** is offered at every declaration the Founder makes while it is with them, and goes
 *     back once the chapter's ambitions are scored, whether its own was or not.
 *   - **A Free building harmed**, by the errata, is a city or a starport. Choosing the Free States as
 *     the defender harms them, whatever the dice do, and the title goes once the hits are dealt and
 *     before the raid. Galactic Rifles and Break World harm them too.
 *   - **A Founder can lose their Member title** and keep the Founder's, the marker and the objective.
 *   - **What a Member builds by a Free building** is fresh, whoever controls the system.
 *   - **Least Power** is read off the markers, below 0 included, among the Members alone.
 *   - **An Armistice goes on any Court card with none attached**, the Imperial Council's among them.
 *   - **The agents are moved one at a time**, before the card is taken, so nobody is captured. The
 *     securer must move every one, their own too. With no other card to take them they go home.
 *   - **An Armistice left alone in a slot** still stands, and can be secured.
 *
 * The Resolution card is `FOUNDER_ACT_TWO.resolve`. The lore it gives, Spirit of Freedom, and what
 * a Founder kept for Act III adds are in `freedom-for-all.ts`. Mass Call for Armistice, which takes
 * Edict 25's place there, asks the same of the Member with the least Power, so its first half is
 * here.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `court.ts` or `module.ts`: they
 * import it.
 */

import {
  ARMISTICE,
  AmbitionsModule,
  Continue as C,
  CourtPile,
  Location,
  attachedCards,
  contentsOf,
  courtCard,
  has,
  locationOf,
  move,
  parseFigureId,
  place,
  register,
  rulesOf,
  scoreAsOne,
  slotsInCourt,
} from '@arcs/engine'
import type {
  Action,
  Ambition,
  ColorId,
  Continue,
  FactionId,
  FigureId,
  GameState,
  Piece,
  RuleResult,
  ScoringGroup,
  SystemId,
  Tracker,
} from '@arcs/engine'

import { empireControls } from './control.js'
import { COURT_SCRAP } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { campaignState, edictInForce, justDeclared, withCampaignState } from './state.js'
import { claimSlots, courtSlotsHeld } from './warden.js'

/** The Founder's own title, which is the marker's. */
export const FOUNDER_OF_THE_COMMONWEALTH = 'f02-13'

/** The Commonwealth Ambition law. */
export const COMMONWEALTH_AMBITION = 'f02-14'

/** Call for Armistice, Edict 25. */
export const CALL_FOR_ARMISTICE = 'f02-15'

/** Mass Call for Armistice, which takes its place and number in Act III (`freedom-for-all.ts`). */
export const MASS_CALL_FOR_ARMISTICE = 'f02-26'

/** The two Armistices. */
export const ARMISTICES: readonly string[] = [ARMISTICE, 'f02-17']

/** The four Member titles, one for each player. They are the same but for their numbers. */
export const MEMBER_TITLES: readonly string[] = ['f02-18', 'f02-19', 'f02-20', 'f02-21']

/** The Commonwealth Membership law. */
export const COMMONWEALTH_MEMBERSHIP = 'f02-22'

/** The Armistices tucked under their edict, in the Court cards' tracker. */
export const UNDER_CALL_FOR_ARMISTICE = 'campaign:under-call-for-armistice'

/** Where the objective marker starts, by the count of players. */
export const FOUNDER_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 12, 3: 14, 4: 16 }

/** "Advance 2 for each Member of the Commonwealth." */
const FOR_EACH_MEMBER = 2

/** What the players scored as one are called, in the log and on the screens. */
export const COMMONWEALTH = 'Commonwealth'

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

// --- who is a Member ------------------------------------------------------------------------------

/** Whether the Commonwealth is in play: from a kept Founder's setup on. */
export const commonwealthInPlay = (state: Pick<GameState, 'ext'>): boolean => campaignState(state).commonwealth !== undefined

/** The Members, in seat order. None in a game without the Commonwealth. */
export const membersOf = (state: Pick<GameState, 'ext'>): readonly FactionId[] => campaignState(state).commonwealth?.members ?? []

export const isMember = (state: Pick<GameState, 'ext'>, who: ColorId): boolean => membersOf(state).some((f) => f === who)

/** Whoever has the title Founder of the Commonwealth: the Founder, a Member still or not. */
export function founderOfCommonwealth(state: GameState): FactionId | undefined {
  const { fates } = campaignState(state)
  return commonwealthInPlay(state) ? state.factions.find((f) => fates[f] === 'founder') : undefined
}

/** The ambition whose box has the Commonwealth Ambition marker, or undefined while the Founder has it. */
export const commonwealthOn = (state: Pick<GameState, 'ext'>): Ambition | undefined => campaignState(state).commonwealth?.marker

const isFree = (id: FigureId, ...pieces: Piece[]): boolean => {
  const { color, piece } = parseFigureId(id)
  return color === 'free' && pieces.includes(piece)
}

const freeAt = (state: GameState, s: SystemId, ...pieces: Piece[]): readonly FigureId[] =>
  contentsOf(state.figures, Location.system(s)).filter((id) => isFree(id, ...pieces))

/** The Free cities on the map in systems the Empire does not control, damaged ones among them. */
export const freedCities = (state: GameState): number =>
  state.board.systems.filter((s) => !empireControls(state, s)).reduce((n, s) => n + freeAt(state, s, 'City').length, 0)

// --- the act -------------------------------------------------------------------------------------

function setUpCommonwealth(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = FOUNDER_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Founder has no Act II objective for ${state.factions.length} players`)
  const { edicts, laws, objectives } = campaignState(state)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Founder: Distribute Power Fairly`,
      `${faction} is Founder of the Commonwealth, and has the Commonwealth Ambition marker`,
      'Every player is a Member of the Commonwealth',
      'The Commonwealth Ambition law is in force: the Members score the marked ambition as one player',
      'The Commonwealth Membership law is in force: Members act with Free buildings as if they were Loyal',
      'Call for Armistice joined the Edicts, with 2 Armistices',
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: register(state.courtCards, UNDER_CALL_FOR_ARMISTICE, { contents: [...ARMISTICES] }),
  }
  return {
    state: withCampaignState(next, {
      edicts: [...(edicts ?? []), CALL_FOR_ARMISTICE],
      laws: [...(laws ?? []), COMMONWEALTH_AMBITION, COMMONWEALTH_MEMBERSHIP],
      commonwealth: { members: state.factions, marker: undefined },
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

/** The Founder's four Unions: 2 Construction Unions and 2 Admin Unions. */
export const UNIONS: readonly string[] = ['f02-08', 'f02-09', 'f02-10', 'f02-11']
const UNIONS_NAMED = 'the 2 Construction Unions and 2 Admin Unions'

/**
 * The Founder in Act II: its setup, what a chapter's end is worth, and its Resolution card
 * (`f02-23`). What the Commonwealth's win is worth is counted as it is scored (`scoreCommonwealth`).
 */
export const FOUNDER_ACT_TWO: FateAct = {
  setUp: setUpCommonwealth,
  onChapterEnd: (state) => {
    const free = freedCities(state)
    if (free === 0) return undefined
    return { by: free, why: `${free} Free ${free === 1 ? 'city' : 'cities'} the Empire does not control` }
  },
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'gain', card: 'f02-24', named: 'Spirit of Freedom' },
          { kind: 'scrap', cards: UNIONS, named: UNIONS_NAMED },
        ]
      : [
          { kind: 'scrap', cards: ['f02-24'], named: 'Spirit of Freedom' },
          {
            kind: 'scrap',
            cards: [FOUNDER_OF_THE_COMMONWEALTH],
            named: 'Founder of the Commonwealth and the Commonwealth Ambition marker',
          },
          { kind: 'to-court-deck', cards: UNIONS, named: UNIONS_NAMED },
        ],
}

// --- the Commonwealth Ambition marker -----------------------------------------------------------------

/**
 * For the `afterDeclare` hook: whether the Founder puts the marker on the ambition they have just
 * declared, asked while it is with them.
 */
export function commonwealthOnDeclare(state: GameState, faction: FactionId, then: Action): Action | undefined {
  if (founderOfCommonwealth(state) !== faction || commonwealthOn(state) !== undefined) return undefined
  const ambition = justDeclared(state)
  return ambition === undefined ? undefined : { type: 'campaign/commonwealth', faction, ambition, then }
}

function performOffer(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ambition = action['ambition'] as Ambition
  const then = action['then'] as Action
  return {
    state,
    continue: C.ask(
      faction,
      [
        {
          type: 'campaign/commonwealth-mark',
          faction,
          ambition,
          then,
          label: `Put the Commonwealth Ambition marker on ${ambition}`,
        },
        { type: 'action/skip', faction, then, label: 'Keep the marker' },
      ],
      `Commonwealth Ambition: you may put the marker on ${ambition}`,
    ),
  }
}

function performMark(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ambition = action['ambition'] as Ambition
  const { commonwealth } = campaignState(state)
  if (commonwealth === undefined || commonwealth.marker !== undefined || founderOfCommonwealth(state) !== faction) {
    throw new Error(`${faction} does not have the Commonwealth Ambition marker`)
  }
  return {
    state: withCampaignState(said(state, `${faction} put the Commonwealth Ambition marker on ${ambition}`), {
      commonwealth: { ...commonwealth, marker: ambition },
    }),
    continue: C.then(action['then'] as Action),
  }
}

/** For the `scoresAsOne` hook: the Members, in the ambition the marker is on. */
export function commonwealthScores(state: GameState, ambition: Ambition): ScoringGroup | undefined {
  return commonwealthOn(state) === ambition ? { name: COMMONWEALTH, members: membersOf(state) } : undefined
}

/**
 * Whether the Commonwealth wins the ambition its marker is on, as the table stands: it was
 * declared, and the Members together are first in it, untied.
 */
export function commonwealthWins(state: GameState): boolean {
  const marker = commonwealthOn(state)
  if (marker === undefined || !state.declared.some((d) => d.ambition === marker)) return false
  return scoreAsOne(state, marker)?.first === 'group'
}

/**
 * The chapter's ambitions scored with the marker on a box: the Founder's objective moves where the
 * Commonwealth won, 2 for each Member there is now, and the marker goes back. It goes back where the
 * ambition paid nobody, and where it was not scored, its own marker having been taken off. In Act
 * III the Founder has no objective marker to move, and their grand ambitions read the win.
 *
 * Undefined while the Founder has the marker, so that the action goes on as it did.
 */
export function scoreCommonwealth(state: GameState, action: Action, advance: Advance): RuleResult | undefined {
  const { commonwealth } = campaignState(state)
  const founder = founderOfCommonwealth(state)
  if (commonwealth?.marker === undefined || founder === undefined) return undefined
  const { marker, members } = commonwealth
  const result = AmbitionsModule.perform(state, action)
  const moved = commonwealthWins(state)
    ? advance(result.state, founder, FOR_EACH_MEMBER * members.length, `the Commonwealth winning ${marker}, with ${members.length} in it`)
    : result.state
  return {
    ...result,
    state: withCampaignState(said(moved, `The Commonwealth Ambition marker went back to ${founder}`), {
      commonwealth: { ...commonwealth, marker: undefined },
    }),
  }
}

// --- Commonwealth Membership: acting with Free buildings -----------------------------------------------

/**
 * Whether `faction` acts with the Free buildings in `s` as if they were Loyal: a Member, where the
 * Empire does not control the system. For the hooks that open a tax, a repair, a starport's ship and
 * a starport's Catapult.
 */
export const memberUses = (state: GameState, faction: FactionId, s: SystemId): boolean =>
  isMember(state, faction) && !empireControls(state, s)

/** For the `mayBuildIn` hook: a Member builds beside a Free building as beside a Loyal one. */
export const memberBuildsIn = (state: GameState, faction: FactionId, s: SystemId): true | undefined =>
  memberUses(state, faction, s) && freeAt(state, s, 'City', 'Starport').length > 0 ? true : undefined

/**
 * For the `buildsFresh` hook: "Pieces built this way are always placed fresh". A building beside a
 * Free one, or a ship at a Free starport.
 */
export function memberBuildsFresh(
  state: GameState,
  faction: FactionId,
  piece: Piece,
  s: SystemId,
  starport?: FigureId,
): true | undefined {
  if (piece !== 'Ship') return memberBuildsIn(state, faction, s)
  return starport !== undefined && isFree(starport, 'Starport') && memberUses(state, faction, s) ? true : undefined
}

// --- Commonwealth Membership: Disgrace ------------------------------------------------------------------

/**
 * A Member who harms a Free building "scraps their Member title", and cannot become one again. With
 * no Member left, Call for Armistice is scrapped, or the edict that took its place, and the
 * Armistices under it with it.
 */
export function disgrace(state: GameState, faction: FactionId): GameState {
  const { commonwealth, edicts } = campaignState(state)
  if (commonwealth === undefined || !isMember(state, faction)) return state
  const members = commonwealth.members.filter((f) => f !== faction)
  const next = withCampaignState(said(state, `${faction} harmed a Free building, and is no longer a Member of the Commonwealth`), {
    commonwealth: { ...commonwealth, members },
  })
  if (members.length > 0) return next
  let courtCards: Tracker = has(next.courtCards, COURT_SCRAP) ? next.courtCards : register(next.courtCards, COURT_SCRAP)
  for (const card of contentsOf(courtCards, UNDER_CALL_FOR_ARMISTICE)) courtCards = move(courtCards, card, COURT_SCRAP)
  return withCampaignState(
    { ...said(next, `The Commonwealth has no Members: ${callName(state)} was scrapped, with its Armistices`), courtCards },
    { edicts: (edicts ?? []).filter((id) => id !== CALL_FOR_ARMISTICE && id !== MASS_CALL_FOR_ARMISTICE) },
  )
}

/**
 * For `battle/finish`, which a battle and Galactic Rifles both reach once the hits are dealt and
 * before the raid: the state with a Member who attacked the Free States Disgraced, hits or none.
 */
export function disgraceByAttack(state: GameState, action: Action): GameState {
  const ctx = action['ctx'] as { readonly faction: FactionId; readonly enemy: ColorId }
  return ctx.enemy === 'free' ? disgrace(state, ctx.faction) : state
}

/** Whether `attacker` would lose their Member title by harming `target`, for the screens that warn of it. */
export const harmDisgraces = (state: Pick<GameState, 'ext'>, attacker: FactionId, target: ColorId): boolean =>
  target === 'free' && isMember(state, attacker)

// --- the Armistices -------------------------------------------------------------------------------------

const isArmistice = (card: string): boolean => rulesOf(card) === ARMISTICE

/** The edict the Armistices are under now, by name. */
export const callName = (state: GameState): string =>
  edictInForce(state, MASS_CALL_FOR_ARMISTICE) ? 'Mass Call for Armistice' : 'Call for Armistice'

/** Whether an Armistice is in the Court, attached to a card or in a slot of its own. */
export const armisticeStands = (state: GameState): boolean =>
  ARMISTICES.some((card) => {
    const at = locationOf(state.courtCards, card)
    return at !== undefined && courtSlotsHeld(state).some((n) => at === CourtPile.slot(n) || at === CourtPile.attached(n))
  })

/** For the `mayHarm` hook: while an Armistice stands, no Member harms a Member or a Free building. */
export function armisticeForbids(state: GameState, attacker: FactionId, target: ColorId): boolean {
  if (!isMember(state, attacker)) return false
  return (target === 'free' || isMember(state, target)) && armisticeStands(state)
}

const cardIn = (state: GameState, slot: number): string | undefined => contentsOf(state.courtCards, CourtPile.slot(slot))[0]

const nameIn = (state: GameState, slot: number): string => {
  const card = cardIn(state, slot)
  if (card === undefined) throw new Error(`no card in court slot ${slot}`)
  return courtCard(card).name
}

/** The Armistices still under their edict. */
export const armisticesLeft = (state: GameState): readonly string[] =>
  has(state.courtCards, UNDER_CALL_FOR_ARMISTICE) ? contentsOf(state.courtCards, UNDER_CALL_FOR_ARMISTICE) : []

/** The Member Call for Armistice asks: the one with the least Power, untied. */
export function callerForArmistice(state: GameState): FactionId | undefined {
  const members = membersOf(state)
  const least = Math.min(...members.map((f) => state.power[f] ?? 0))
  const lowest = members.filter((f) => (state.power[f] ?? 0) === least)
  return lowest.length === 1 ? lowest[0] : undefined
}

/** Why nobody can attach an Armistice now, or undefined where one can be. */
export function noArmistice(state: GameState): string | undefined {
  if (armisticesLeft(state).length === 0) return 'both Armistices are in the Court'
  return claimSlots(state).length === 0 ? 'every Court card has a card attached to it' : undefined
}

/**
 * One player asked whether to attach an Armistice, and to which Court card. The two are the same
 * card, so which one is not asked. `asFounder` is Mass Call for Armistice's second half, which the
 * Founder has whatever their Power (`freedom-for-all.ts`).
 */
export function armisticeAsk(state: GameState, faction: FactionId, then: Action, asFounder = false): Continue {
  const who = asFounder ? 'as Founder, you' : 'you'
  return C.ask(
    faction,
    [
      ...claimSlots(state).map((slot) => ({
        type: 'campaign/armistice-attach',
        faction,
        slot,
        ...(asFounder ? { asFounder } : {}),
        then,
        label: `Attach an Armistice to ${nameIn(state, slot)}`,
      })),
      { type: 'action/skip', faction, then, label: 'Attach none' },
    ],
    `${callName(state)}: ${who} may attach an Armistice to a Court card`,
  )
}

/**
 * Edict 25: "The Member of the Commonwealth with the least Power may untuck 1 Armistice ... and
 * attach it to a card in the Court."
 */
export function performCall(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const over = (line: string): RuleResult => ({ state: said(state, `${callName(state)}: ${line}`), continue: C.then(then) })
  const left = armisticesLeft(state).length
  const caller = callerForArmistice(state)
  if (left > 0 && caller === undefined) return over('the Members with the least Power are tied, so nobody attaches one')
  const none = noArmistice(state)
  if (none !== undefined) return over(none)
  return { state, continue: armisticeAsk(state, caller!, then) }
}

/** Whether Edict 25 lets `faction` attach an Armistice now: a Member's half, or the Founder's. */
const mayAttach = (state: GameState, faction: FactionId, asFounder: boolean): boolean =>
  asFounder
    ? edictInForce(state, MASS_CALL_FOR_ARMISTICE) && founderOfCommonwealth(state) === faction
    : callerForArmistice(state) === faction

function performAttach(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const card = armisticesLeft(state)[0]
  if (card === undefined || !mayAttach(state, faction, action['asFounder'] === true)) {
    throw new Error(`${faction} has no Armistice to attach`)
  }
  if (!claimSlots(state).includes(slot)) throw new Error(`a card cannot be attached in court slot ${slot}`)
  const pile = CourtPile.attached(slot)
  const piled = has(state.courtCards, pile) ? state.courtCards : register(state.courtCards, pile)
  return {
    state: {
      ...said(
        state,
        `${faction} attached an Armistice to ${nameIn(state, slot)}: while it is in the Court, ` +
          'Members of the Commonwealth cannot harm each other or Free buildings',
      ),
      courtCards: move(piled, card, pile),
    },
    continue: C.then(action['then'] as Action),
  }
}

// --- an Armistice secured ------------------------------------------------------------------------------

/** The Armistice a secure of court slot `slot` takes: one attached to its card, or the slot's own. */
export const armisticeAt = (state: GameState, slot: number): string | undefined =>
  [...attachedCards(state, slot), ...contentsOf(state.courtCards, CourtPile.slot(slot))].find(isArmistice)

const agentsOn = (state: GameState, slot: number): readonly FigureId[] => {
  const all = contentsOf(state.figures, Location.court(slot))
  // By seat, so that a player's agents are asked about one after another.
  return state.factions.flatMap((f) => all.filter((id) => parseFigureId(id).color === f))
}

/** An Armistice back under its edict, from the Court or the discard a secure left it in. */
const tucked = (state: GameState, card: string): GameState => ({
  ...said(state, `The Armistice went back under ${callName(state)}`),
  courtCards: move(state.courtCards, card, UNDER_CALL_FOR_ARMISTICE),
})

/**
 * A secure or a ransack of a slot with an Armistice, before the card is taken: "You must place all
 * agents from here and the card to which it's attached onto any other Court cards." Each is asked of
 * the securer in turn, and with none left the Armistice goes back under its edict and the same secure
 * goes on, with nobody to capture. One alone in its slot is the card secured, so the base rules take
 * it as they do a Vox card, and `armisticeSecured` puts it back.
 *
 * Undefined where there is nothing to do first, so that the secure goes on as it did.
 */
export function beforeSecure(state: GameState, action: Action): RuleResult | undefined {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const armistice = armisticeAt(state, slot)
  if (armistice === undefined) return undefined
  const agents = agentsOn(state, slot)
  const others = slotsInCourt(state).filter((n) => n !== slot && cardIn(state, n) !== undefined)
  const agent = agents[0]
  if (agent !== undefined && others.length > 0) {
    const whose = parseFigureId(agent).color
    return {
      state,
      continue: C.ask(
        faction,
        others.map((to) => ({
          type: 'campaign/armistice-move',
          faction,
          slot: to,
          agent,
          then: action,
          label: `Move ${whose}'s agent to ${nameIn(state, to)}`,
        })),
        `Armistice: move every agent on ${nameIn(state, slot)} to another Court card. ${agents.length} left, and this one is ${whose}'s`,
      ),
    }
  }
  const alone = cardIn(state, slot) === armistice
  if (agent === undefined && alone) return undefined
  let next = state
  if (agent !== undefined) {
    let figures = state.figures
    for (const id of agents) figures = move(figures, id, Location.reserve(parseFigureId(id).color))
    next = { ...said(state, 'Armistice: no other card is in the Court, so the agents went home'), figures }
  }
  return { state: alone ? next : tucked(next, armistice), continue: C.then(action) }
}

function performMove(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const agent = action['agent'] as FigureId
  const secure = action['then'] as Action
  if (locationOf(state.figures, agent) !== Location.court(secure['slot'] as number)) {
    throw new Error(`the agent ${agent} is not on the card being secured`)
  }
  return {
    state: {
      ...said(state, `${faction} moved ${parseFigureId(agent).color}'s agent to ${nameIn(state, slot)} (Armistice)`),
      figures: move(state.figures, agent, Location.court(slot)),
    },
    continue: C.then(secure),
  }
}

/** An Armistice secured out of a slot of its own, for `vox/trigger`: back under its edict. */
export const armisticeSecured = (state: GameState, card: string, then: Action): RuleResult => ({
  state: tucked(state, card),
  continue: C.then(then),
})

/** The Commonwealth's own actions: the marker, the edict, and the agents an Armistice moves. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/commonwealth':
      return performOffer(state, action)
    case 'campaign/commonwealth-mark':
      return performMark(state, action)
    case 'campaign/armistice':
      return performCall(state, action)
    case 'campaign/armistice-attach':
      return performAttach(state, action)
    case 'campaign/armistice-move':
      return performMove(state, action)
    default:
      return undefined
  }
}
