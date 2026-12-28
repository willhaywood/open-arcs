/**
 * The Steward kept for Act II, and Imperial Quorum (docs/29 section 3).
 *
 *   - **Setup** (objective card `f01-12`, setup side): Imperial Quorum joins the Edicts.
 *   - **Objective**, 22 at any count of players, at the end of each chapter: 1 for each cluster where
 *     the Empire controls any system, if the Steward is First Regent; and 1 for each resource in the
 *     Imperial Trust, whoever is.
 *   - **Imperial Quorum** (Edict 02, `f01-13`), in place of Govern the Imperial Reach. The First
 *     Regent collects the Demand. Then the Regent with the most starports built may take the Imperial
 *     Action. Then the Regent with the most cities built may change the Policy. A tie skips either of
 *     the last two.
 *
 * Where the cards leave a choice, this file reads them as docs/29 section 3 settles:
 *
 *   - **Built** is on the map or on a Flagship's board, damaged or not. Only Regents are compared.
 *   - **A Regent with none built** does not have the most, even alone in the Empire.
 *   - **The Action** is the Policy's that the Demand was collected under, as the change comes last.
 *     The Regent named answers its questions, and places ships at their own starports.
 *   - **Oath of Peace** bars its holder from the War Policy's Demand and its Action, and from a change
 *     to War, as it does under Govern the Imperial Reach (`peacekeeper.ts`).
 *
 * Nobody who resolves a part changes who has the most built, or who is a Regent, once the Demand is
 * collected. So the Demand's stop can say who takes the parts to come.
 *
 * The Resolution card is `STEWARD_ACT_TWO.resolve`, and Imperial Quorum stays in the Edicts
 * whichever side it is. A Steward kept for Act III has the same three parts of Govern with
 * Authority resolve by it (`edicts.ts`).
 */

import { Continue as C, Location, contentsOf, parseFigureId, system as systemInfo } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import { empireControls } from './control.js'
import {
  EdictReport,
  IMPERIAL_ACTION_NAME,
  IMPERIAL_QUORUM,
  POLICY_NAME,
  collectDemand,
  openEdictStep,
  trustTokens,
  ungoverned,
} from './edicts.js'
import { list } from './effects.js'
import type { FateAct } from './fate-acts.js'
import { boardPieces } from './flagship.js'
import { oathForbidsWar } from './peacekeeper.js'
import { POLICIES, campaignState, isFirstRegent, isRegent, withCampaignState } from './state.js'

/** Where the objective marker starts: the clock on the objective card, the same at any count. */
export const STEWARD_ACT_TWO_OBJECTIVE: Readonly<Record<number, number>> = { 2: 22, 3: 22, 4: 22 }

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

// --- the act ---------------------------------------------------------------------------------------

function setUpSteward(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = STEWARD_ACT_TWO_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Steward has no Act II objective for ${state.factions.length} players`)
  const { edicts, objectives } = campaignState(state)
  const next = said(
    state,
    `${faction} is the Steward: Expand the Empire`,
    'Imperial Quorum joined the Edicts, in place of Govern the Imperial Reach',
    `${faction}'s objective marker starts at ${start}`,
  )
  return {
    state: withCampaignState(next, {
      edicts: [...(edicts ?? []), IMPERIAL_QUORUM],
      objectives: { ...objectives, [faction]: start },
    }),
    continue: C.then(then),
  }
}

/** The clusters where the Empire controls any system, a gate being in its own cluster. */
const imperialClusters = (state: GameState): number =>
  new Set(state.board.systems.filter((s) => empireControls(state, s)).map((s) => systemInfo(s).cluster)).size

const count = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 's'}`

/** The Steward in Act II: its setup, what a chapter's end is worth, and its Resolution card (`f01-14`). */
export const STEWARD_ACT_TWO: FateAct = {
  setUp: setUpSteward,
  onChapterEnd: (state, faction) => {
    const clusters = isFirstRegent(state, faction) ? imperialClusters(state) : 0
    const tribute = trustTokens(state).length
    if (clusters + tribute === 0) return undefined
    const why = [
      ...(clusters === 0 ? [] : [`${count(clusters, 'cluster')} the Empire controls a system in`]),
      ...(tribute === 0 ? [] : [`${count(tribute, 'resource')} in the Imperial Trust`]),
    ]
    return { by: clusters + tribute, why: why.join(' and ') }
  },
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'to-court-deck', cards: ['f01-15', 'f01-16', 'f01-17'], named: 'Navy Reprisal, Council Insiders and Galactic Bards' },
          { kind: 'scrap', cards: ['f01-18', 'f01-19', 'f01-20', 'f01-21'], named: 'the 2 Imperial Defectors and the 2 Lesser Regents' },
        ]
      : [
          { kind: 'scrap', cards: ['f01-15', 'f01-16', 'f01-17'], named: 'Navy Reprisal, Council Insiders and Galactic Bards' },
          { kind: 'to-court-deck', cards: ['f01-18', 'f01-19', 'f01-20', 'f01-21'], named: 'the 2 Imperial Defectors and the 2 Lesser Regents' },
        ],
}

// --- who the Quorum names --------------------------------------------------------------------------

/** How the Regents stand for one of the Quorum's last two parts. */
export interface QuorumCount {
  /** Each Regent with how many they have built, the most first, and in seat order where level. */
  readonly regents: readonly { readonly faction: FactionId; readonly built: number }[]
  /** The Regent with the most, or undefined for a tie, and where none has any built. */
  readonly most: FactionId | undefined
}

/** The Regents by how many cities or starports they have built, on the map and on a Flagship's board. */
export function quorumCount(state: GameState, piece: 'City' | 'Starport'): QuorumCount {
  const onMap = state.board.systems.flatMap((s) => contentsOf(state.figures, Location.system(s))).map(parseFigureId)
  const regents = state.factions
    .filter((f) => isRegent(state, f))
    .map((faction) => ({
      faction,
      built:
        onMap.filter((f) => f.color === faction && f.piece === piece).length +
        boardPieces(state, faction).filter((p) => p.piece === piece).length,
    }))
    .sort((a, b) => b.built - a.built)
  const [first, second] = regents
  const alone = first !== undefined && first.built > 0 && first.built > (second?.built ?? 0)
  return { regents, most: alone ? first.faction : undefined }
}

/** Why nobody has the most: "red and blue are tied for the most starports built, with 2". */
function whyNobody({ regents }: QuorumCount, pieces: string): string {
  const most = regents[0]?.built ?? 0
  if (most === 0) return `no regent has any ${pieces} built`
  const tied = regents.filter((r) => r.built === most).map((r) => r.faction)
  return `${list(tied)} are tied for the most ${pieces} built, with ${most}`
}

// --- the edict -------------------------------------------------------------------------------------

const QuorumAction = (then: Action): Action => ({ type: 'campaign/quorum-action', then })
const QuorumPolicy = (then: Action): Action => ({ type: 'campaign/quorum-policy', then })

/** The first part: always the First Regent's, and no longer a choice. */
export function performQuorum(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const { firstRegent, policy } = campaignState(state)
  if (firstRegent === undefined) return ungoverned(state, then)
  const opened = said(state, `Edicts: the Imperial Quorum governs the Imperial Reach under ${POLICY_NAME[policy]}`)
  if (policy !== 'war' || !oathForbidsWar(state, firstRegent)) return collectDemand(opened, firstRegent, QuorumAction(then))
  const barred = said(opened, `Oath of Peace: ${firstRegent} cannot collect the Imperial Demand of ${POLICY_NAME.war}`)
  return {
    state: openEdictStep(barred, 'demand', firstRegent),
    continue: C.then(EdictReport(opened.log.length, QuorumAction(then))),
  }
}

/** The second part: the Regent with the most starports built may take the Imperial Action. */
export function performQuorumAction(state: GameState, action: Action): RuleResult {
  const then = QuorumPolicy(action['then'] as Action)
  const { policy } = campaignState(state)
  const starports = quorumCount(state, 'Starport')
  const taker = starports.most
  if (taker === undefined) {
    return {
      state: said(state, `Imperial Quorum: ${whyNobody(starports, 'starports')}, so the Imperial Action is skipped`),
      continue: C.then(then),
    }
  }
  if (policy === 'war' && oathForbidsWar(state, taker)) {
    return {
      state: said(state, `Oath of Peace: ${taker} cannot take the Imperial Action of ${POLICY_NAME.war}`),
      continue: C.then(then),
    }
  }
  return {
    state,
    continue: C.ask(
      taker,
      [
        // The policy is for the table to read: which card's Action it is.
        { type: 'campaign/imperial-action', faction: taker, policy, then, label: `Take the Imperial Action: ${IMPERIAL_ACTION_NAME[policy]}` },
        { type: 'campaign/quorum-pass', faction: taker, then, label: 'Pass on the Imperial Action' },
      ],
      'You have the most starports built, so you may take the Imperial Action',
    ),
  }
}

export function performQuorumPass(state: GameState, action: Action): RuleResult {
  return {
    state: said(state, `${action['faction'] as string} passed on the Imperial Action`),
    continue: C.then(action['then'] as Action),
  }
}

/** The third part: the Regent with the most cities built may change the Policy of Edict 03. */
export function performQuorumPolicy(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const { policy } = campaignState(state)
  const cities = quorumCount(state, 'City')
  const chooser = cities.most
  if (chooser === undefined) {
    return {
      state: said(state, `Imperial Quorum: ${whyNobody(cities, 'cities')}, so the Imperial Policy stays as it is`),
      continue: C.then(then),
    }
  }
  const peace = oathForbidsWar(state, chooser)
  const changes = POLICIES.filter((p) => p !== policy && !(peace && p === 'war')).map((to) => ({
    type: 'campaign/policy-switch',
    faction: chooser,
    to,
    then,
    label: `Change to ${POLICY_NAME[to]}`,
  }))
  return {
    state,
    continue: C.ask(
      chooser,
      [{ type: 'campaign/policy-leave', faction: chooser, policy, then, label: `Leave ${POLICY_NAME[policy]}` }, ...changes],
      'You have the most cities built, so you may change the Imperial Policy',
    ),
  }
}

export function performPolicyLeave(state: GameState, action: Action): RuleResult {
  return {
    state: said(state, `${action['faction'] as string} left the Imperial Policy as it is`),
    continue: C.then(action['then'] as Action),
  }
}
