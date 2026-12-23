/**
 * The Judge (Fate 24, Act III): a fate drawn for Act III, who wants every ambition to end in a tie
 * (docs/30 section 6.8).
 *
 *   - **Setup** (objective card, setup side), after the Flagship's Resettle, which every "C" fate's
 *     card opens with (`flagship-resettle.ts`): gain Vow of Fairness, The Arbiter and the title
 *     Judge's Chosen, and add Judge Sets Agenda to the rules booklet.
 *   - **Objective**, 6 at every number of players. As a chapter's ambitions are scored, 1 for each
 *     with players tied for first. At 0 with at least 1 Power, they win the campaign
 *     (`campaign-end.ts`).
 *   - **The Arbiter** (a protected Guild card): as scoring begins, its holder may give Rivals
 *     resources, as many as each has empty slots, and any Trophies and Captives.
 *   - **Vow of Fairness** (lore): a raid on its holder may take their Trophies and Captives, 1 key
 *     each.
 *   - **Judge Sets Agenda** (Edict 15): the Judge may declare any ambition with any marker left,
 *     and loses the Power its second place pays. Then they take Judge's Chosen back and give it to
 *     a Rival.
 *   - **Judge's Chosen** (title): the Rival with it may take actions with the Judge's ships
 *     (`chosen.ts`).
 *
 * Where the cards leave a choice, this file reads them as docs/30 section 6.8 settles:
 *
 *   - **A tie is of players' own counts**, after The Arbiter's gifts, and of more than nothing. At
 *     two players the resources on an ambition's box count as a player's, so one player level with
 *     them in first is a tie. The Commonwealth's members are not counted together. The Judge may be
 *     one of the tied.
 *   - **The gifts are one question** until the holder is done. The number of empty slots limits
 *     resources alone, and a card that holds a resource has room for it (FAQ). A piece Loyal to the
 *     Rival it is given to goes to their supply. Frozen resources cannot be given (p27), those
 *     Green Vault keeps with the Captives among them.
 *   - **The Edict is resolved in the card's order**: the declaration, with what answers one, and
 *     then the title. With no marker left the title still changes hands. The same Rival may be
 *     named again.
 *   - **Vow of Fairness is a raid's option**, so it asks for a battle with the Judge and raid dice.
 *
 * This file imports none of `laws.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  CourtPile,
  Continue as C,
  FARSEERS,
  Location,
  ResourceSlot,
  THE_ARBITER,
  VOW_OF_FAIRNESS,
  afterDeclarePeek,
  contentsOf,
  destroyedHome,
  hasGuild,
  hasLore,
  isResourceToken,
  mayDeclare,
  metric,
  move,
  openSlots,
  overflowThen,
  parseFigureId,
  parseResourceToken,
  phantomHolding,
  pieceName,
  place,
  slotKeys,
  slotsOf,
  takeAmbitionMarker,
  withArticle,
} from '@arcs/engine'
import type {
  Action,
  Ambition,
  AmbitionMarker,
  Continue,
  FactionId,
  FigureId,
  GameState,
  LocationId,
  Resource,
  RuleResult,
} from '@arcs/engine'

import type { Advance, FateAct } from './fate-acts.js'
import { vaultHolder } from './guardian.js'
import { arsenalHolder } from './peacekeeper.js'
import { betweenTurns } from './redeemer.js'
import { campaignState, judge, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players. */
export const JUDGE_OBJECTIVE: Readonly<Record<number, number>> = { 2: 6, 3: 6, 4: 6 }

/** The Judge's title card and Edict 15. */
export const JUDGES_CHOSEN = 'f24-04'
export const JUDGE_SETS_AGENDA = 'f24-05'

/** What a raid pays for one of the Trophies or Captives of Vow of Fairness's holder. */
export const FAIR_RAID_KEYS = 1

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** "a, b and c". */
const list = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

// --- Trophies and Captives -----------------------------------------------------------------------

const PILES = { trophy: Location.trophies, captive: Location.captives } as const
type Pile = keyof typeof PILES

const PILE_NAME: Readonly<Record<Pile, string>> = { trophy: 'Trophy', captive: 'Captive' }

/** Pieces of one color and kind in one of a player's piles, which are alike. */
interface PieceKind {
  readonly pile: Pile
  /** `blue/Ship`, which names the kind to an action. */
  readonly item: string
  readonly name: string
  readonly color: string
  readonly ids: readonly FigureId[]
}

function pieceKinds(state: GameState, faction: FactionId): readonly PieceKind[] {
  return (Object.keys(PILES) as Pile[]).flatMap((pile) => {
    const kinds = new Map<string, FigureId[]>()
    for (const id of contentsOf(state.figures, PILES[pile](faction))) {
      const { color, piece } = parseFigureId(id)
      const item = `${color}/${piece}`
      kinds.set(item, [...(kinds.get(item) ?? []), id])
    }
    return [...kinds].map(([item, ids]) => {
      const { color, piece } = parseFigureId(ids[0]!)
      return { pile, item, name: pieceName(color, piece), color, ids }
    })
  })
}

/**
 * Where a piece from one of the piles goes when `to` has it: their pile, or their supply if it is
 * Loyal to them (`destroyedHome`).
 */
const pieceGoes = (state: GameState, kind: PieceKind, to: FactionId): LocationId =>
  kind.color === to ? destroyedHome(state, kind.ids[0]!) : PILES[kind.pile](to)

/**
 * For the `raidPieces` hook: Vow of Fairness, one of each kind of the holder's Trophies and
 * Captives.
 */
export function fairRaid(
  state: GameState,
  thief: FactionId,
  victim: FactionId,
): readonly { piece: FigureId; keys: number; to: LocationId; name: string }[] | undefined {
  if (!hasLore(state, victim, VOW_OF_FAIRNESS)) return undefined
  return pieceKinds(state, victim).map((kind) => ({
    piece: kind.ids[0]!,
    keys: FAIR_RAID_KEYS,
    to: pieceGoes(state, kind, thief),
    name: withArticle(`${kind.name} ${PILE_NAME[kind.pile]}`),
  }))
}

// --- The Arbiter ---------------------------------------------------------------------------------

/** The player holding The Arbiter, if anyone is. */
export const arbiter = (state: GameState): FactionId | undefined =>
  state.factions.find((f) => hasGuild(state, f, THE_ARBITER))

/**
 * The resources The Arbiter's holder may give, the ones a raid takes for least first, and those on
 * their cards last.
 */
export function giveable(state: GameState, faction: FactionId): readonly string[] {
  const slots = [...slotsOf(state, faction)].sort((a, b) => slotKeys(a) - slotKeys(b))
  const held = slots.flatMap((slot) => contentsOf(state.resources, slot))
  return [...held, ...(state.hooks.alsoSpendable?.(state, faction) ?? [])].filter(isResourceToken)
}

/**
 * Where a resource given to `to` goes, or undefined when they have no room for it: an empty slot,
 * or a card of theirs that holds it. A card its holder is asked about takes it from where a
 * resource waits for a slot (`beforeSettle`).
 */
function roomFor(state: GameState, to: FactionId, resource: Resource): LocationId | undefined {
  const slot = openSlots(state.resources, slotsOf(state, to))[0]
  if (slot !== undefined) return slot
  const card = state.hooks.arrangePlaces?.(state, to)?.find((p) => p.accepts.includes(resource))
  if (card !== undefined) return card.at
  const asked =
    (resource === 'Weapon' && arsenalHolder(state) === to) ||
    ((resource === 'Material' || resource === 'Fuel') && vaultHolder(state) === to)
  return asked ? ResourceSlot.overflow(to) : undefined
}

const Give = (faction: FactionId, to: FactionId, what: 'resource' | Pile, item: string, then: Action, label: string): Action => ({
  type: 'campaign/arbiter-give',
  faction,
  to,
  what,
  item,
  then,
  label,
})

/**
 * Every gift The Arbiter's holder may make now: each kind of thing, to each Rival with room for it.
 */
function gifts(state: GameState, faction: FactionId, scoring: Action): Action[] {
  const resources = [...new Set(giveable(state, faction).map((t) => parseResourceToken(t).resource))]
  const kinds = pieceKinds(state, faction)
  return state.initiativeOrder
    .filter((to) => to !== faction)
    .flatMap((to) => [
      ...resources
        .filter((r) => roomFor(state, to, r) !== undefined)
        .map((r) => Give(faction, to, 'resource', r, scoring, `Give ${to} 1 ${r}`)),
      ...kinds.map((kind) => {
        const name = `${kind.name} ${PILE_NAME[kind.pile]}`
        const label = kind.color === to ? `Return the ${name} to ${to}'s supply` : `Give ${to} 1 ${name}`
        return Give(faction, to, kind.pile, kind.item, scoring, label)
      }),
    ])
}

/**
 * As scoring begins: what The Arbiter's holder gives, one gift at a time until they are done.
 * Undefined when nobody holds it or there is nothing to give. `scoring` is the scoring, which goes
 * on once they are.
 */
export function arbiterAsk(state: GameState, scoring: Action): Continue | undefined {
  if (scoring['arbiter'] === true) return undefined
  const faction = arbiter(state)
  const options = faction === undefined ? [] : gifts(state, faction, scoring)
  if (faction === undefined || options.length === 0) return undefined
  return C.ask(
    faction,
    [...options, ArbiterDone(faction, scoring)],
    'The Arbiter: the ambitions are about to be scored. Give rivals resources, Trophies and Captives?',
  )
}

const ArbiterDone = (faction: FactionId, scoring: Action): Action => ({
  type: 'campaign/arbiter-done',
  faction,
  then: scoring,
  label: 'Done giving',
})

function performGive(state: GameState, action: Action): RuleResult {
  const { faction, to, what, item } = action as unknown as Record<string, string> & { faction: FactionId; to: FactionId }
  const scoring = action['then'] as Action
  const offered = arbiter(state) === faction && gifts(state, faction, scoring)
  if (!offered || !offered.some((g) => g['to'] === to && g['what'] === what && g['item'] === item)) {
    throw new Error(`${faction} may not give ${to} ${item} with The Arbiter`)
  }
  let next: GameState
  if (what === 'resource') {
    const token = giveable(state, faction).find((t) => parseResourceToken(t).resource === item)!
    const resources = move(state.resources, token, roomFor(state, to, item as Resource)!)
    next = said({ ...state, resources }, `${faction} gave ${to} 1 ${item} (The Arbiter)`)
  } else {
    const kind = pieceKinds(state, faction).find((k) => k.pile === what && k.item === item)!
    const figures = move(state.figures, kind.ids[0]!, pieceGoes(state, kind, to))
    const name = `${kind.name} ${PILE_NAME[kind.pile]}`
    next = said(
      { ...state, figures },
      kind.color === to
        ? `${faction} returned a ${name} to ${to}'s supply (The Arbiter)`
        : `${faction} gave ${to} 1 ${name} (The Arbiter)`,
    )
  }
  return { state: next, continue: arbiterAsk(next, scoring) ?? C.then(ArbiterDone(faction, scoring)) }
}

/**
 * The gifts are made. A Rival with a card that takes what they were given is asked about it, and
 * comes back here, and then the ambitions are scored.
 */
function performArbiterDone(state: GameState, action: Action): RuleResult {
  for (const f of state.factions) {
    const settled = overflowThen(state, f, action)
    if (settled.kind !== 'then' || settled.action !== action) return { state, continue: settled }
  }
  return { state, continue: C.then({ ...(action['then'] as Action), arbiter: true }) }
}

// --- Judge Sets Agenda ---------------------------------------------------------------------------

const markerName = ({ high, low }: AmbitionMarker): string => `${high}/${low}`

/** The ambitions the Judge may declare by the Edict, while a marker is left. */
export function agendaAmbitions(state: GameState): readonly Ambition[] {
  const faction = judge(state)
  if (faction === undefined || state.ambitionable.length === 0) return []
  const table = betweenTurns(state)
  return state.ambitions.filter((ambition) => mayDeclare(table, faction, ambition))
}

const TitleStep = (then: Action): Action => ({ type: 'campaign/agenda-title', then })

/** The Edict: the Judge may declare, and then gives the title. */
function performAgenda(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const faction = judge(state)
  if (faction === undefined) return { state, continue: C.then(then) }
  const ambitions = agendaAmbitions(state)
  if (ambitions.length === 0) {
    const why = state.ambitionable.length === 0 ? 'no ambition marker is left' : 'there is no ambition they can declare'
    return { state: said(state, `${faction}, the Judge, declared nothing: ${why}`), continue: C.then(TitleStep(then)) }
  }
  const only = state.ambitionable.length === 1 ? state.ambitionable[0]! : undefined
  const cost = only === undefined ? '' : ` with the ${markerName(only)} marker, and lose ${only.low} Power`
  return {
    state,
    continue: C.ask(
      faction,
      [
        ...ambitions.map((ambition) => ({
          type: 'campaign/agenda-ambition',
          faction,
          ambition,
          then,
          label: `Declare ${ambition}${cost}`,
        })),
        { type: 'action/skip', faction, then: TitleStep(then), label: 'Do not declare' },
      ],
      'Judge Sets Agenda: you may declare any ambition, and lose the Power its marker pays for second place',
    ),
  }
}

/** The ambition is picked: with which marker, where more than one is left. */
function performAgendaAmbition(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ambition = action['ambition'] as Ambition
  const then = action['then'] as Action
  const markers = [...state.ambitionable].sort((a, b) => b.high - a.high)
  const answers = markers.map(({ high, low }) => ({
    type: 'campaign/agenda-marker',
    faction,
    ambition,
    marker: { high, low },
    then,
    label: `Declare ${ambition} with the ${high}/${low} marker, and lose ${low} Power`,
  }))
  if (answers.length === 1) return performAgendaMarker(state, answers[0]!)
  const back: Action = { type: 'campaign/judge-sets-agenda', faction, then, label: 'Another ambition' }
  return {
    state,
    continue: C.ask(faction, [...answers, back], `Judge Sets Agenda: which marker for ${ambition}? You lose the Power it pays for second place`),
  }
}

/** The declaration, what it costs, and what answers it, before the title. */
function performAgendaMarker(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const ambition = action['ambition'] as Ambition
  const marker = action['marker'] as AmbitionMarker
  if (judge(state) !== faction || !agendaAmbitions(state).includes(ambition)) {
    throw new Error(`${faction} may not declare ${ambition} by Judge Sets Agenda`)
  }
  const declared = takeAmbitionMarker(betweenTurns(state), faction, ambition, marker)
  const paid = said(
    { ...declared, power: { ...declared.power, [faction]: (declared.power[faction] ?? 0) - marker.low } },
    `${faction} lost ${marker.low === 0 ? 'no' : marker.low} Power (Judge Sets Agenda)`,
  )
  return {
    state: paid,
    continue: afterDeclarePeek(paid, faction, TitleStep(action['then'] as Action), hasGuild(state, faction, FARSEERS)),
  }
}

/**
 * The title comes back to the Judge, who gives it to a Rival. With one Rival there is no choice.
 */
function performTitle(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const faction = judge(state)
  if (faction === undefined) return { state, continue: C.then(then) }
  const rivals = state.initiativeOrder.filter((f) => f !== faction)
  const answers = rivals.map((rival) => ({ type: 'campaign/agenda-chosen', faction, rival, then, label: `Give ${rival} Judge's Chosen` }))
  if (answers.length === 1) return performChosen(state, answers[0]!)
  const held = campaignState(state).chosen
  return {
    state,
    continue: C.ask(
      faction,
      answers,
      `Judge Sets Agenda: give a rival Judge's Chosen, to act with your ships${held === undefined ? '' : `. ${held} had it`}`,
    ),
  }
}

function performChosen(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const rival = action['rival'] as FactionId
  if (judge(state) !== faction || rival === faction || !state.factions.includes(rival)) {
    throw new Error(`${faction} may not give ${rival} Judge's Chosen`)
  }
  const again = campaignState(state).chosen === rival
  return {
    state: withCampaignState(said(state, `${rival} ${again ? 'keeps' : 'has'} Judge's Chosen, and may act with ${faction}'s ships`), {
      chosen: rival,
    }),
    continue: C.then(action['then'] as Action),
  }
}

// --- The objective -------------------------------------------------------------------------------

/**
 * The declared ambitions that players are tied for first in, with `table` as it is: more than
 * nothing, held by two or more alike, the resources on an ambition's box at two players among them.
 */
export function tiedForFirst(table: GameState): readonly Ambition[] {
  return [...new Set(table.declared.map((d) => d.ambition))].filter((ambition) => {
    const counts = [...table.factions.map((f) => metric(table, f, ambition)), phantomHolding(table, ambition)]
    const most = Math.max(...counts)
    return most > 0 && counts.filter((n) => n === most).length > 1
  })
}

/** "Balance the Reach": what it would be worth with the table as it stands. */
export function balanced(table: GameState): Advance | undefined {
  const tied = tiedForFirst(table)
  return tied.length === 0 ? undefined : { by: tied.length, why: `players tied for first in ${list(tied)}` }
}

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card, past the Flagship. */
function setUpJudge(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = JUDGE_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Judge has no objective for ${state.factions.length} players`)
  const gained: GameState = {
    ...said(
      state,
      `${faction} is the Judge: Balance the Reach`,
      `${faction} gained Vow of Fairness, The Arbiter and Judge's Chosen`,
      'Judge Sets Agenda joined the Edicts',
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...state.lores, [faction]: [...(state.lores[faction] ?? []), VOW_OF_FAIRNESS] },
    courtCards: place(state.courtCards, [THE_ARBITER], CourtPile.secured(faction)),
  }
  const { edicts, objectives } = campaignState(gained)
  return {
    state: withCampaignState(gained, {
      edicts: [...(edicts ?? []), JUDGE_SETS_AGENDA],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

/** The Judge in Act III: its setup and what a scoring is worth to its final objective. */
export const JUDGE_ACT_THREE: FateAct = {
  setUp: setUpJudge,
  atScoring: (table) => balanced(table),
}

/** The Judge's own actions, or undefined for one that is not theirs. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/arbiter-give':
      return performGive(state, action)
    case 'campaign/arbiter-done':
      return performArbiterDone(state, action)
    case 'campaign/judge-sets-agenda':
      return performAgenda(state, action)
    case 'campaign/agenda-ambition':
      return performAgendaAmbition(state, action)
    case 'campaign/agenda-marker':
      return performAgendaMarker(state, action)
    case 'campaign/agenda-title':
      return performTitle(state, action)
    case 'campaign/agenda-chosen':
      return performChosen(state, action)
    default:
      return undefined
  }
}
