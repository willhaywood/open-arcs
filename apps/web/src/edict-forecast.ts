/**
 * What the Edicts would do to whom as the board stands, for the table the Edicts button opens
 * (`components/EdictTable.tsx`, docs/10 section 2cd).
 *
 * As with the Crises (`crisis-forecast.ts`), the engine plays them forward on a copy of the game
 * (`packages/campaign/src/edict-order.ts`) and a row is the difference one made to each side.
 *
 * No dice are rolled for an edict, and nearly all of them ask somebody something. So each is played
 * with every answer (`play`). What comes out the same every time is what will happen. Where a side
 * can come out of it in two or three ways, those are named. The rest is left out, with who chooses.
 *
 * Three answers are taken as given: the First Regent enforces the Policy rather than change it, as
 * the table's title says; and under the Imperial Quorum the Action is taken, and the Policy left.
 */

import {
  ADVOCATES_DEMAND,
  CALL_FOR_ARMISTICE,
  CAPTIVE_RELEASE,
  DIPLOMATIC_FIASCO,
  EMPIRE_BALKS_AT_PEACE,
  EVENT_CONTINUE,
  FATE,
  GAIN_MONOPOLIES,
  GOLEMS_SATE_THEIR_APPETITE,
  GUILDS_DECRY_TERROR,
  IMPERIAL_FOUNDRIES,
  IMPERIAL_QUORUM,
  IMPERIAL_SPONSOR,
  JUDGE_SETS_AGENDA,
  LORDS_GAIN_POWER,
  MASS_CALL_FOR_ARMISTICE,
  MONOPOLIES,
  PEACE_DIVIDENDS,
  POLICY_NAME,
  REACH_REJECTS_OVERLORD,
  REBUKE_OF_THE_EMPATHS,
  REBUKE_OF_THE_KEEPERS,
  SET_DOCTRINE,
  SET_LAY_DOCTRINE,
  campaignState,
  edictsInForce,
  governsWithAuthority,
  monopolist,
  trustTokens,
} from '@arcs/campaign'
import type { Policy } from '@arcs/campaign'
import { CourtPile, advance, attachedCards, contentsOf, courtCard, courtSlots, rng, securedCards } from '@arcs/engine'
import type { Action, FactionId, GameState, SystemId } from '@arcs/engine'

import { END, FORECAST, TABLE, answers, changes, keyOf, registry } from './forecast.js'
import { unseen, whatOf, whoOf, without, worded } from './forecast.js'
import type { Changes, Effect, ForecastRow } from './forecast.js'
import { systemName } from './names.js'

export interface EdictRow extends ForecastRow {
  /** The two-player edict, a part of the Imperial Policy's, or an edict that a fate brought in. */
  readonly kind: 'two' | 'policy' | 'fate'
}

export interface EdictForecast {
  readonly policy: Policy
  readonly rows: readonly EdictRow[]
  /** What each side has come to. "2+" is two at the least, and more by somebody's choice. */
  readonly total: Readonly<Partial<Record<string, readonly Effect[]>>>
  /** Where the Imperial Action may place ships, for the map to mark. */
  readonly systems: readonly SystemId[]
}

/** The parts of the Policy's edict, which are its stops (`packages/campaign/src/edicts.ts`). */
const PARTS = { demand: 'Imperial Demand', action: 'Imperial Action', change: 'Imperial Policy' } as const
type Part = keyof typeof PARTS

/** What each part asks, in short, where what it does cannot all be told. */
const PART_RULE: Readonly<Record<'demand' | 'action', Readonly<Record<Policy, string>>>> = {
  demand: {
    peace: 'A Relic or a Psionic each, or else a Favor.',
    escalation: 'A Material, a Fuel or a Weapon each, or else a Favor.',
    war: 'A Trophy or a Captive from each rival, or else a Favor.',
  },
  action: {
    peace: 'Each Regent gains the Power of their city slots.',
    escalation: 'Imperial ships, in a system the Empire controls.',
    war: 'A Weapon to each Regent.',
  },
}
/** The Steward's own Policy of War has more to its Action. */
const ARMS_WITH_AUTHORITY = 'A Weapon to each Regent, and then any 1 resource.'
/** The Quorum's last part, and what Oath of Peace has the First Regent do under a Policy of War. */
const MAY_CHANGE = 'May change the Policy.'
const MUST_CHANGE = 'Must change the Policy, by the Oath of Peace.'

/** Each fate's edict in short, for where it asks something or turns on what an earlier one asked. */
export const EDICT_RULE: Readonly<Record<string, string>> = {
  [IMPERIAL_SPONSOR]:
    'The First Regent puts the Sponsored token on an undeclared ambition or leaves it, and may add 1 resource to the Trust.',
  [GOLEMS_SATE_THEIR_APPETITE]: 'Each player scraps a Guild card for each Awake Golem they have. Then every Golem wakes.',
  [JUDGE_SETS_AGENDA]: "The Judge may declare an ambition, losing its second-place Power, and gives a rival Judge's Chosen.",
  [CALL_FOR_ARMISTICE]: 'The Member with the least Power may attach an Armistice to a Court card.',
  [MASS_CALL_FOR_ARMISTICE]: 'The Member with the least Power may attach an Armistice to a Court card, and then the Founder may.',
  [EMPIRE_BALKS_AT_PEACE]: 'The First Regent may turn to War a cluster at Peace where the Empire controls 2 systems.',
  [ADVOCATES_DEMAND]: 'The Advocate may demand a Guild card. Its holder gives it and takes a Favor, or keeps it and gives one.',
  [IMPERIAL_FOUNDRIES]: 'At each of their starports, they may replace a ship of theirs with an Imperial ship.',
  [REBUKE_OF_THE_EMPATHS]: 'Each player without Psionic Outrage gains a Psionic, while there are any.',
  [REBUKE_OF_THE_KEEPERS]:
    'With Keeper declared, the Redeemer loses its first-place Power unless winning it. ' +
    'With it not, whoever has the most Relics may declare it.',
  [GAIN_MONOPOLIES]: 'Each Monopoly goes to whoever has more than half of its resource.',
  [REACH_REJECTS_OVERLORD]: 'The Overlord loses Power by how many Outrages they have.',
  [GUILDS_DECRY_TERROR]: 'Diplomatic Fiasco joins the Court, and the Council is in session.',
  [PEACE_DIVIDENDS]: 'Each player gains 2 Power for each system at Peace that they control.',
  [LORDS_GAIN_POWER]: 'A Lord may also influence or secure the card with their Court token.',
  [CAPTIVE_RELEASE]: 'They may name a Bunker they control. The Survivalist returns their agents, or Provokes Outrage of its type.',
  [SET_DOCTRINE]: 'Whoever has The Young Light may turn the Doctrine over.',
  [SET_LAY_DOCTRINE]: 'Whoever reveals the highest Faithful card may turn the Doctrine over.',
}

/** Told by its rule alone: it is asked of whoever has a card in hand that nobody else sees. */
const HIDDEN: readonly string[] = [SET_LAY_DOCTRINE]

/** The fates' edicts by name, by their cards. */
const NAMES: ReadonlyMap<string, string> = new Map(
  Object.values(FATE)
    .flatMap((fate) => [...(fate.edicts ?? []), ...(fate.kept?.edicts ?? []), ...(fate.last?.edicts ?? [])])
    .map(({ id, name }) => [id, name]),
)

/** What an edict changes that no Crisis does, with what both do (`changes`). */
function edictChanges(before: GameState, after: GameState): Changes {
  const out = new Map(changes(before, after))
  const tribute = trustTokens(after).length - trustTokens(before).length
  if (tribute !== 0) out.set(keyOf('empire', `${tribute > 0 ? '+' : '−'}# in the Trust`), Math.abs(tribute))
  for (const { name, resource } of MONOPOLIES) {
    const [was, is] = [monopolist(before, resource), monopolist(after, resource)]
    if (was === is) continue
    if (was !== undefined) out.set(keyOf(was, `loses ${name}`), 1)
    if (is !== undefined) out.set(keyOf(is, `gains ${name}`), 1)
  }
  const [was, is] = [campaignState(before).chosen, campaignState(after).chosen]
  if (is !== undefined && is !== was) out.set(keyOf(is, "gains Judge's Chosen"), 1)
  // What goes into the Court from the deck is not told, as nobody knows what it will be. Guilds
  // Decry Terror alone looks for its card there.
  const slots = [0, ...courtSlots(before.factions.length)]
  const inCourt = (state: GameState): readonly string[] =>
    slots.flatMap((slot) => [...contentsOf(state.courtCards, CourtPile.slot(slot)), ...attachedCards(state, slot)])
  const attached = (state: GameState): readonly string[] => slots.flatMap((slot) => attachedCards(state, slot))
  const taken = after.factions.flatMap((f) => securedCards(after, f))
  for (const card of without(inCourt(before), [...inCourt(after), ...taken])) {
    out.set(keyOf(TABLE, `${courtCard(card).name} leaves the Court`), 1)
  }
  const unknown = contentsOf(before.courtCards, CourtPile.deck()).filter((card) => card !== DIPLOMATIC_FIASCO)
  for (const card of without(attached(after), [...inCourt(before), ...unknown])) {
    out.set(keyOf(TABLE, `${courtCard(card).name} joins the Court`), 1)
  }
  return out
}

// --- an edict, played with every answer ----------------------------------------------------------

/** One way an edict goes, to a stop of its own or to its end. */
interface End {
  readonly state: GameState
  /** The way on from a stop, and the part it was. Neither at the end. */
  readonly next?: Action
  readonly part?: Part
  readonly systems: readonly SystemId[]
  readonly chooses: readonly FactionId[]
  readonly passes: readonly FactionId[]
}

/** As many questions as are gone into for one edict, past which one answer to each is enough. */
const MOST_ASKED = 400
/** As many ways as are gone on from, to the next edict. */
const MOST_WAYS = 12

/** An end, and what was different in it. `key` is the same for two that differ only in where ships went. */
interface Way {
  readonly end: End
  readonly did: Changes
  readonly key: string
}

/** Every way `action` goes from `from`, and whether it was every way. */
function play(from: GameState, action: Action): { readonly ends: readonly End[]; readonly whole: boolean } {
  const ends: End[] = []
  const nobody: readonly FactionId[] = []
  const open = [{ at: advance(from, action, registry()), chooses: nobody, passes: nobody }]
  let whole = true
  for (let asked = 0; open.length > 0; asked++) {
    const { at, chooses, passes } = open.pop()!
    const c = at.continue
    // Never for ever: a way still asking by now is left where it is.
    if (c.kind !== 'ask' || c.actions.length === 0 || asked > MOST_ASKED * 10) {
      ends.push({ state: at.state, systems: [], chooses, passes })
      continue
    }
    const go = c.actions.find((a) => a.type === EVENT_CONTINUE)
    if (go !== undefined) {
      const { step } = campaignState(at.state)
      if (step?.kind === 'edict') {
        ends.push({ state: at.state, next: go, part: step.part, systems: step.systems, chooses, passes })
      } else open.push({ at: advance(at.state, go, registry()), chooses, passes })
      continue
    }
    const given = c.actions.find((a) => a.type === 'campaign/policy-enforce' || a.type === 'campaign/policy-leave')
    const passing = c.actions.some((a) => a.type === 'campaign/quorum-pass')
    // An answer that asks the edict again is a way back, as the Judge's "Another ambition" is.
    const options =
      given !== undefined
        ? [given]
        : passing
          ? [c.actions[0]!]
          : answers(c.actions).filter((a) => a.type !== action.type)
    const choosing = given === undefined ? options.length > 1 : given.type === 'campaign/policy-leave'
    const asks = {
      chooses: choosing && !chooses.includes(c.faction) ? [...chooses, c.faction] : chooses,
      passes: passing ? [...passes, c.faction] : passes,
    }
    if (asked >= MOST_ASKED && options.length > 1) whole = false
    const gone = whole ? [...options].reverse() : [options[asked % options.length]!]
    for (const option of gone) open.push({ at: advance(at.state, option, registry()), ...asks })
  }
  return { ends, whole }
}

// --- what is certain, and what is not ------------------------------------------------------------

/** As many ways as a side's column has room to name. */
const MOST_NAMED = 3

/** "−1 Relic or Psionic": the ways in one line, the number said once where it is the same. */
function either(ways: readonly string[]): string {
  const number = /^[+−]\d+ /.exec(ways[0]!)?.[0]
  const same = number !== undefined && ways.every((w) => w.startsWith(number) || w === 'nothing')
  const said = ways.map((w, i) => (same && i > 0 && w !== 'nothing' ? w.slice(number.length) : w))
  return said.length < 3 ? said.join(' or ') : `${said.slice(0, -1).join(', ')} or ${said[said.length - 1]}`
}

/**
 * What `ways` come to for each side: what is the same in all of them, and, where they are the
 * `whole` of it, the few ways the rest may go. `told` is whether that is everything. That it may be
 * nothing is said only where `orNothing`, as what a card lets somebody do is in its rule.
 */
function tell(
  ways: readonly Changes[],
  whole: boolean,
  orNothing = false,
): { readonly effects: Record<string, Effect[]>; readonly told: boolean } {
  const effects: Record<string, Effect[]> = {}
  let told = true
  const keys = [...new Set(ways.flatMap((w) => [...w.keys()]))]
  for (const who of new Set(keys.map(whoOf))) {
    const theirs = keys.filter((k) => whoOf(k) === who)
    const sure = theirs.filter((k) => ways.every((w) => w.get(k) === ways[0]!.get(k)))
    const rest = theirs.filter((k) => !sure.includes(k))
    const list = sure.map((k) => worded(whatOf(k), ways[0]!.get(k)!))
    if (rest.length > 0) {
      const named = ways.map((w) => rest.filter((k) => w.has(k)).map((k) => worded(whatOf(k), w.get(k)!).says))
      const distinct = [...new Set(named.map((n) => (n.length === 0 ? 'nothing' : n.join(' and '))))]
      const some = distinct.filter((d) => d !== 'nothing')
      const ordered = some.length < distinct.length ? [...some, 'nothing'] : some
      // More of one thing is not another way: "2+ ships placed".
      const more = rest.length === 1 && ordered === some
      const few = ordered.length <= MOST_NAMED && named.every((n) => n.length < 2) && !more
      if (whole && few && (orNothing || ordered === some)) list.push({ says: either(ordered) })
      else {
        told = false
        for (const k of rest) {
          const least = Math.min(...ways.map((w) => w.get(k) ?? 0))
          if (least > 0) list.push(worded(whatOf(k), least, true))
        }
      }
    }
    if (list.length > 0) effects[who] = list
  }
  return { effects, told }
}

/** `n` of `items`, from all along it. */
const spread = <T,>(items: readonly T[], n: number): readonly T[] =>
  items.length <= n ? items : Array.from({ length: n }, (_, i) => items[Math.floor((i * items.length) / n)]!)

/** As `spread`, with the least and the most of each change among them, so that neither is missed. */
function some(start: GameState, ways: readonly GameState[], n: number): readonly GameState[] {
  if (ways.length <= n) return ways
  const did = ways.map((state) => edictChanges(start, state))
  const kept = new Set<GameState>()
  for (const key of new Set(did.flatMap((d) => [...d.keys()]))) {
    const by = did.map((d) => d.get(key) ?? 0)
    kept.add(ways[by.indexOf(Math.min(...by))]!).add(ways[by.indexOf(Math.max(...by))]!)
  }
  return [...new Set([...kept, ...spread(ways, n)])].slice(0, Math.max(n, kept.size))
}

const unique = <T,>(items: readonly T[]): readonly T[] => [...new Set(items)]

function forecast(state: GameState): EdictForecast {
  // No edict rolls anything that is told, and a shuffle here is not the one to come.
  const start: GameState = { ...unseen(state), rng: rng(1), ruleChain: [FORECAST, ...state.ruleChain] }
  const { policy } = campaignState(start)
  const authority = governsWithAuthority(start)
  const rows: EdictRow[] = []
  const systems: SystemId[] = []
  let whole = true
  /** The ways the game stands as an edict begins, each once, by what changed and what a later edict reads. */
  let froms: readonly GameState[] = [start]

  /** Play on from each of `ways`, and the ways that leaves. */
  const on = (ways: readonly { readonly state: GameState; readonly next: Action }[]): readonly Way[] => {
    const seen = new Map<string, Way>()
    for (const [at, { state: from, next }] of ways.entries()) {
      const played = play(from, next)
      whole = whole && played.whole
      for (const end of played.ends) {
        const { declared, ambitionable } = end.state
        const did = edictChanges(from, end.state)
        const campaign = { ...campaignState(end.state), step: undefined }
        const key = JSON.stringify([at, end.part, declared, ambitionable, campaign, [...did]])
        const placed = `${key}${end.systems.join()}`
        if (!seen.has(placed)) seen.set(placed, { end, did, key })
      }
    }
    return [...seen.values()]
  }
  /**
   * `barred` is whether it may not come to this at all, and `placed` is where ships may go. Nobody
   * "chooses" where all their answers come to the same, as which slot a Weapon is given from.
   */
  const row = (
    kind: EdictRow['kind'],
    id: string,
    name: string,
    ways: readonly Way[],
    rule?: string,
    barred = false,
    placed: readonly SystemId[] = [],
  ): void => {
    const dids = [...ways.map((w) => w.did), ...(barred ? [new Map<string, number>()] : [])]
    const differ = unique(dids.map((d) => JSON.stringify([...d].sort()))).length > 1
    const turns = kind === 'fate' || id === 'change' || placed.length > 1 || differ
    const chooses = turns ? unique(ways.flatMap((w) => w.end.chooses)) : []
    const { effects, told } = tell(dids, whole, kind === 'policy')
    const passes = unique(ways.flatMap((w) => w.end.passes))
    // A fate's edict may ask for more than any side's column has, as where a token goes.
    const ruled = !told || id === 'change' || (kind === 'fate' && chooses.length > 0)
    const one = placed.length === 1 ? `In ${systemName(placed[0]!)}.` : undefined
    const line = placed.length > 1 ? 'In one of the systems marked.' : (one ?? (ruled ? rule : undefined))
    rows.push({ kind, id, name, effects, chooses, passes, ...(line === undefined ? {} : { rule: line }) })
  }

  for (const { id, step } of edictsInForce(start)) {
    const governs = id === undefined ? step !== 'campaign/envoys' : id === IMPERIAL_QUORUM
    if (id !== undefined && HIDDEN.includes(id)) {
      rows.push({ kind: 'fate', id, name: NAMES.get(id)!, effects: {}, chooses: [], rule: EDICT_RULE[id]! })
      continue
    }
    let ways = on(froms.map((from) => ({ state: from, next: { type: step, then: END } })))
    if (!governs) {
      if (id === undefined) row('two', step, 'Guild Envoys Depart', ways)
      else row('fate', id, NAMES.get(id)!, ways, EDICT_RULE[id])
    } else {
      const over: Way[] = []
      const parts = new Set<Part>()
      for (;;) {
        over.push(...ways.filter((w) => w.end.next === undefined))
        const stopped = ways.filter((w) => w.end.next !== undefined)
        const part = stopped[0]?.end.part
        if (part === undefined) break
        parts.add(part)
        const armed = authority && part === 'action' && policy === 'war'
        const rule = part === 'change' ? MUST_CHANGE : armed ? ARMS_WITH_AUTHORITY : PART_RULE[part][policy]
        const placed = unique(stopped.flatMap((w) => w.end.systems))
        row('policy', part, PARTS[part], stopped, rule, over.length > 0, placed)
        systems.push(...placed)
        // Ships go where the Empire has control, so no later edict turns on which system it was. With
        // Authority they may go to a starport outside it, and change who has.
        const apart = [...new Map(stopped.map((w) => [authority ? w : w.key, w.end.state])).values()]
        const going = some(start, apart, MOST_WAYS)
        whole = whole && going.length === apart.length
        ways = on(stopped.flatMap(({ end }) => (going.includes(end.state) ? [{ state: end.state, next: end.next! }] : [])))
      }
      // The last of the Quorum's parts has no stop where the Policy is left as it is.
      if (over.some((w) => w.end.chooses.length > 0) && !parts.has('change')) {
        row('policy', 'change', PARTS.change, over, MAY_CHANGE)
      }
      for (const part of ['demand', 'action'] as const) {
        if (!parts.has(part)) rows.push({ kind: 'policy', id: part, name: PARTS[part], effects: {}, chooses: [] })
      }
      ways = over
    }
    const left = unique(ways.map((w) => w.end.state))
    froms = some(start, left, MOST_WAYS)
    whole = whole && froms.length === left.length
  }
  const { effects: total } = tell(froms.map((s) => edictChanges(start, s)), whole)
  return { policy, rows, total, systems: unique(systems) }
}

const known = new WeakMap<GameState, EdictForecast | undefined>()

/** The Edicts as the board stands, or undefined where they cannot be played. The same game is worked out once. */
export function edictForecast(state: GameState): EdictForecast | undefined {
  if (!known.has(state)) {
    known.set(state, undefined)
    try {
      known.set(state, forecast(state))
    } catch (error) {
      console.error('No forecast of the Edicts', error)
    }
  }
  return known.get(state)
}

/** The Policy on top, as a heading: "Policy of Peace". */
export const policyHeading = (policy: Policy): string => POLICY_NAME[policy].replace(/^A /, '')
