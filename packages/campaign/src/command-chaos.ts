/**
 * The Admiral kept for Act II, and Command Chaos (docs/29 section 2).
 *
 *   - **Setup** (objective card `f07-12`, setup side): shuffle Command Chaos into the Court deck.
 *   - **Objective**, 30 at any count of players, all of it only while the Admiral is a Regent: at
 *     the end of a chapter, 1 for each planet the Empire controls; 2 for each Outlaw piece they
 *     take as a Trophy in battle; and 2 for each Regent agent they capture.
 *   - **Command Chaos** (Vox, `f07-13`). Crisis: Imperial Officers is attached to it, and every
 *     Rogue Admirals in the Court discard pile is shuffled into the Court deck. Secured: influence
 *     once, the securer may become a Regent, and it is shuffled back into the Court deck.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 2 settles:
 *
 *   - **A planet** is any system but a gate, a Broken World included.
 *   - **In battle** is any battle, whoever attacks: the pieces the hits destroy, and the agents a
 *     ransack takes when a city falls. Galactic Rifles is no battle. The Free States and the Blight
 *     are no Outlaws.
 *   - **A capture** is counted where it is made (`RuleHooks.agentsCaptured`), so a captive given in
 *     a Summit or collected for the War Demand pays nothing. The Admiral and the agent's owner are
 *     both Regents as it is captured, which is before the text of the card secured is resolved.
 *   - **The Crisis** does nothing at all while Imperial Officers is in the Court deck or the
 *     discard pile (the official FAQ). It takes the card from wherever else it is, from its holder
 *     included, though it is protected.
 *   - **Secured**, by a secure or a ransack: "influence once" is not a choice, and is skipped with
 *     no agent in supply. The card's text is resolved before a card attached to it has an Outlaw
 *     bury it (`chaosPending`), so an Outlaw who becomes a Regent by it keeps Imperial Officers. A
 *     Regent of an Empire with none is the First Regent, as Revive the Empire makes them.
 *
 * The Resolution card is `ADMIRAL_ACT_TWO.resolve`. The cards it names are Act III's, so neither
 * side of it is applied yet (`effects.ts`).
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it. The
 * objective's `advance` is passed in.
 */

import {
  COMMAND_CHAOS,
  Continue as C,
  CourtPile,
  IMPERIAL_OFFICERS,
  Location,
  ROGUE_ADMIRALS,
  contentsOf,
  courtCard,
  locationOf,
  move,
  moveAll,
  parseFigureId,
  place,
  register,
  rulesOf,
  slotsInCourt,
  system as systemInfo,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult } from '@arcs/engine'

import { admiral } from './admiral.js'
import { empireControls } from './control.js'
import type { FateAct } from './fate-acts.js'
import { shuffleDeck } from './liaisons.js'
import { campaignState, isRegent, withCampaignState } from './state.js'

/** Where the objective marker starts: the clock on the objective card, the same at any count. */
export const ADMIRAL_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 30, 3: 30, 4: 30 }

/** "Advance 1 for each planet the Empire controls." */
export const FOR_A_PLANET = 1

/** "Advance 2 for each Outlaw piece you take as a Trophy in battle." */
export const FOR_AN_OUTLAW_PIECE = 2

/** "Advance 2 for each Regent agent you capture." */
export const FOR_A_REGENT_AGENT = 2

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

// --- setup and the Resolution card ---------------------------------------------------------------

function setUpAdmiral(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = ADMIRAL_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Admiral has no Act II objective for ${state.factions.length} players`)
  const added = shuffleDeck({ ...state, courtCards: place(state.courtCards, [COMMAND_CHAOS], CourtPile.deck()) })
  const next = said(
    added,
    `${faction} is the Admiral: Expand the Navy's Holdings`,
    'Command Chaos was shuffled into the Court deck',
    `${faction}'s objective marker starts at ${start}`,
  )
  return {
    state: withCampaignState(next, { objectives: { ...campaignState(next).objectives, [faction]: start } }),
    continue: C.then(then),
  }
}

/** The planets the Empire controls: a fresh Imperial ship at any system but a gate. */
const imperialPlanets = (state: GameState): number =>
  state.board.systems.filter((s) => !systemInfo(s).isGate && empireControls(state, s)).length

/**
 * The Admiral in Act II: its setup, what the map is worth as a chapter ends, and its Resolution
 * card (`f07-14`). Its objective moves too as Trophies and Captives are taken (below).
 */
export const ADMIRAL_ACT_TWO: FateAct = {
  setUp: setUpAdmiral,
  onChapterEnd: (state, faction) => {
    const planets = isRegent(state, faction) ? imperialPlanets(state) : 0
    return planets === 0 ? undefined : { by: planets * FOR_A_PLANET, why: 'planets the Empire controls' }
  },
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'scrap', cards: ['f07-15', 'f07-16'], named: 'the 2 Imperial Defectors' },
          { kind: 'to-court-deck', cards: ['f07-17', 'f07-18'], named: 'the 2 Mass Uprisings' },
        ]
      : [
          { kind: 'to-court-deck', cards: ['f07-15', 'f07-16'], named: 'the 2 Imperial Defectors' },
          { kind: 'scrap', cards: ['f07-17', 'f07-18'], named: 'the 2 Mass Uprisings' },
        ],
}

// --- the objective in play -----------------------------------------------------------------------

/** The Admiral whose Act II objective moves now: one kept for it, while a Regent. */
function regentAdmiral(state: GameState): FactionId | undefined {
  const who = state.act === 2 ? admiral(state) : undefined
  return who !== undefined && isRegent(state, who) ? who : undefined
}

const isOutlaw = (state: GameState, color: string): boolean =>
  state.factions.some((f) => f === color) && !isRegent(state, color as FactionId)

/**
 * "Crush the Empire's Foes": after a hit or a ransack, 2 for each Outlaw piece it put with the
 * Admiral's Trophies, whichever side of the battle they are on. As the First Regent they take the
 * pieces the Empire destroys in defense too. A Galactic Rifles shot is not a battle.
 */
export function afterOutlawTrophies(before: GameState, action: Action, result: RuleResult, advance: Advance): RuleResult {
  const who = regentAdmiral(before)
  if (who === undefined) return result
  if (action.type === 'battle/hit' && (action['ctx'] as { rifles?: boolean }).rifles === true) return result
  const had = new Set(contentsOf(before.figures, Location.trophies(who)))
  const taken = contentsOf(result.state.figures, Location.trophies(who)).filter(
    (id) => !had.has(id) && isOutlaw(before, parseFigureId(id).color),
  )
  if (taken.length === 0) return result
  return { ...result, state: advance(result.state, who, taken.length * FOR_AN_OUTLAW_PIECE, 'Outlaw pieces taken as Trophies') }
}

/**
 * "Dominate Rival Regents", for the `agentsCaptured` hook: 2 for each Regent's agent the Admiral
 * captures.
 */
export function afterCapture(
  state: GameState,
  captor: FactionId,
  agents: readonly FigureId[],
  advance: Advance,
): GameState | undefined {
  if (regentAdmiral(state) !== captor) return undefined
  const regents = agents.filter((id) => campaignState(state).regents.some((f) => f === parseFigureId(id).color))
  if (regents.length === 0) return undefined
  return advance(state, captor, regents.length * FOR_A_REGENT_AGENT, 'Regent agents captured')
}

// --- Command Chaos: the Crisis -------------------------------------------------------------------

/**
 * Where Imperial Officers can be taken from: a player who holds it, a Court slot, or a card there
 * it is attached to.
 */
export type OfficersAt =
  | { readonly holder: FactionId }
  | { readonly slot: number }
  | { readonly attachedTo: number }

export function officersAt(state: GameState): OfficersAt | undefined {
  const at = locationOf(state.courtCards, IMPERIAL_OFFICERS)
  if (at === undefined) return undefined
  const holder = state.factions.find((f) => at === CourtPile.secured(f))
  if (holder !== undefined) return { holder }
  const slots = slotsInCourt(state)
  const slot = slots.find((n) => at === CourtPile.slot(n))
  if (slot !== undefined) return { slot }
  const under = slots.find((n) => at === CourtPile.attached(n))
  return under === undefined ? undefined : { attachedTo: under }
}

/**
 * "Attach Imperial Officers to this card. Shuffle all Rogue Admirals from the Court discard pile
 * into the Court deck." `leaveSlot` takes the card in a slot out of the row to where it is told,
 * sends the agents on it home and refills the slot: the Court's own (`court.ts`), which imports
 * this file.
 */
export function chaosCrisis(
  state: GameState,
  slot: number,
  leaveSlot: (state: GameState, slot: number, away: (state: GameState, card: string) => GameState) => GameState,
): GameState {
  const at = officersAt(state)
  if (at === undefined) {
    const pile = locationOf(state.courtCards, IMPERIAL_OFFICERS)
    const where =
      pile === CourtPile.deck() ? 'in the Court deck' : pile === CourtPile.discard() ? 'in the Court discard pile' : 'out of the game'
    return said(state, `Command Chaos: Imperial Officers is ${where}, so nothing happens`)
  }

  const attach = (s: GameState, from: string): GameState => {
    const pile = CourtPile.attached(slot)
    const courtCards = s.courtCards.contents.has(pile) ? s.courtCards : register(s.courtCards, pile)
    return {
      ...said(s, `Command Chaos: Imperial Officers was taken ${from} and attached to it`),
      courtCards: move(courtCards, IMPERIAL_OFFICERS, pile),
    }
  }
  const attached =
    'holder' in at
      ? attach(state, `from ${at.holder}`)
      : 'slot' in at
        ? leaveSlot(state, at.slot, (s) => attach(s, 'from the Court'))
        : at.attachedTo === slot
          ? said(state, 'Command Chaos: Imperial Officers is attached to it already')
          : attach(state, `from ${nameIn(state, at.attachedTo)}`)

  const rogues = contentsOf(attached.courtCards, CourtPile.discard()).filter((id) => rulesOf(id) === ROGUE_ADMIRALS)
  if (rogues.length === 0) return said(attached, 'Command Chaos: no Rogue Admirals are in the Court discard pile')
  const returned = { ...attached, courtCards: moveAll(attached.courtCards, rogues, CourtPile.deck()) }
  return said(shuffleDeck(returned), `Command Chaos: ${rogues.length} Rogue Admirals shuffled from the Court discard pile into the Court deck`)
}

const nameIn = (state: GameState, slot: number): string => {
  const card = contentsOf(state.courtCards, CourtPile.slot(slot))[0]
  return card === undefined ? 'the Court' : courtCard(card).name
}

// --- Command Chaos: secured ----------------------------------------------------------------------

/**
 * The two steps of the card's text after its influence, each carrying the card (`chaosPending`).
 */
const REGENT = 'campaign/chaos-regent'
const JOIN = 'campaign/chaos-join'

/**
 * "Influence once": an agent from supply onto a card in the Court, which Command Chaos has left.
 * Asked as an Influence is, with no way out of it, and skipped with no agent or no card to put one
 * on.
 */
export function chaosSecured(state: GameState, faction: FactionId, then: unknown): RuleResult {
  const after: Action = { type: REGENT, faction, card: COMMAND_CHAOS, then }
  const agent = contentsOf(state.figures, Location.reserve(faction)).some((id) => parseFigureId(id).piece === 'Agent')
  const slots = slotsInCourt(state).filter((n) => contentsOf(state.courtCards, CourtPile.slot(n)).length > 0)
  if (!agent || slots.length === 0) {
    const why = agent ? 'the Court has no card to influence' : `${faction} has no agent in supply to influence with`
    return { state: said(state, `Command Chaos: ${why}`), continue: C.then(after) }
  }
  return {
    state,
    continue: C.ask(
      faction,
      slots.map((slot) => ({ type: 'action/influence', faction, slot, then: after, label: `Influence ${nameIn(state, slot)}` })),
      `${faction} — Command Chaos: influence once`,
    ),
  }
}

/** "Shuffle this card into the Court deck", as Song of Freedom is by the base rules. */
const shuffledBack = (faction: FactionId, then: unknown): Action => ({
  type: 'vox/done',
  faction,
  card: COMMAND_CHAOS,
  then,
  bury: true,
})

/** "You may become a Regent": asked of an Outlaw alone. */
function performRegentAsk(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const done = shuffledBack(faction, action['then'])
  if (isRegent(state, faction)) return { state, continue: C.then(done) }
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: JOIN, faction, card: COMMAND_CHAOS, then: action['then'], label: 'Become a Regent' },
        { ...done, label: 'Stay an Outlaw' },
      ],
      'Command Chaos: you may become a Regent',
    ),
  }
}

function performJoin(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (isRegent(state, faction)) throw new Error(`${faction} is a Regent already`)
  const { regents } = campaignState(state)
  const first = regents.length === 0
  const next = withCampaignState(
    said(state, `${faction} became a Regent (Command Chaos)`, ...(first ? [`${faction} became the First Regent`] : [])),
    { regents: [...regents, faction], ...(first ? { firstRegent: faction } : {}) },
  )
  return { state: next, continue: C.then(shuffledBack(faction, action['then'])) }
}

/** Command Chaos's own actions, or undefined for any other. */
export function performCommandChaos(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case REGENT:
      return performRegentAsk(state, action)
    case JOIN:
      return performJoin(state, action)
    default:
      return undefined
  }
}

/**
 * Whether Command Chaos has been secured and its text is still being resolved: `next`, or something
 * it goes on to, is a step of the card's. A card attached to it that an Outlaw buries waits for it
 * (`laws.ts`).
 */
export function chaosPending(next: Continue): boolean {
  const actions = next.kind === 'then' ? [next.action] : next.kind === 'ask' ? next.actions : []
  return actions.some((action) => {
    for (let step: Action | undefined = action; step !== undefined; step = step['then'] as Action | undefined) {
      if (step['card'] === COMMAND_CHAOS) return true
    }
    return false
  })
}
