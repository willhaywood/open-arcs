/**
 * What the campaign's bots do without weighing it.
 *
 * Each step looks at the question being asked and either answers it or leaves it to the next. A
 * step is for one of two things: a play a fate always wants when it is offered, or a question of
 * the campaign's own that no look one move ahead can answer. Anything the board can tell is left to
 * the scoring (`bot.ts`), which knows what each choice does for the objective.
 *
 * The idea of named steps tried in order, and much of what they say of each fate, follows the
 * `fated` player of Visnu Pitiyanuvath's `games` (THIRD-PARTY-NOTICES.md).
 */

import { CLAIMS_OF_NOBILITY, attachedCards, connected, isResourceToken, slotTokens, slotsOf } from '@arcs/engine'
import type {
  Action,
  Ambition,
  BotDecision,
  FactionId,
  FigureId,
  GameState,
  Lookahead,
  Resource,
  SystemId,
} from '@arcs/engine'

import { controls } from '../control.js'
import { fateOf, objectiveOf } from '../fates.js'
import { flagshipOf, flagshipSystem } from '../flagship.js'
import { EXPORTED } from '../magnate.js'
import { fragmentsOnMap, hammerToken, takeableFragments } from '../planet-breaker.js'
import { campaignState, isRegent } from '../state.js'
import type { FateId, SummitItem } from '../state.js'
import { hops, lead, looted, openToBanners, payable, portalPlanets } from './leanings.js'

/** The ambition each resource counts for. */
const AMBITION_OF: Readonly<Record<Resource, Ambition>> = {
  Material: 'Tycoon',
  Fuel: 'Tycoon',
  Weapon: 'Warlord',
  Relic: 'Keeper',
  Psionic: 'Empath',
}

export interface Asked {
  /** The table as the bot sees it (`tableSeen`). */
  readonly table: GameState
  readonly self: FactionId
  readonly actions: readonly Action[]
  readonly lookahead: Lookahead | undefined
}

type Step = (asked: Asked) => Action | undefined

const first = (actions: readonly Action[], type: string): Action | undefined => actions.find((a) => a.type === type)

/** Whether `faction` plays `fate` in `act`. */
const plays = ({ table, self }: Asked, fate: FateId, act?: number): boolean =>
  fateOf(table, self) === fate && (act === undefined || table.act === act)

/** The most wanted of `actions` by `want`, or none where nothing is wanted. */
function most(actions: readonly Action[], want: (a: Action) => number | undefined): Action | undefined {
  let best: Action | undefined
  let top = -Infinity
  for (const a of actions) {
    const n = want(a)
    if (n !== undefined && (best === undefined || n > top)) [best, top] = [a, n]
  }
  return best
}

const unfinished = ({ table, self }: Asked): boolean => (objectiveOf(table, self) ?? 0) > 0

/** An alternative to a pip's own action, such as Teach in place of an Influence. */
const alternative = (asked: Asked, ...alts: readonly string[]): Action | undefined =>
  asked.actions.find((a) => a.type === 'action/guild-alt' && alts.includes(String(a['alt'])))

// --- Everyone ------------------------------------------------------------------------------------

/**
 * How well each fate does in a bot's hands, by the act it is chosen for: the higher is taken. Kept
 * fates are among them, as each plays another card in its next act.
 *
 * From 176 campaigns of hard bots whose fates were chosen at random (docs/31 section 6): half the
 * Power its player ended over the table's average, and half the points of winning chance over a
 * fair share, drawn toward 0 where few games had it.
 */
const PROMISE: Readonly<Record<1 | 2 | 3, Readonly<Partial<Record<FateId, number>>>>> = {
  1: { steward: 2.8, magnate: 2.3, advocate: 2, admiral: 0.7, partisan: 0.6, caretaker: 0.4, founder: -3.2, believer: -5.3 },
  2: {
    advocate: 9.8,
    hegemon: 9.5,
    partisan: 6,
    caretaker: 5.2,
    steward: 3.5,
    admiral: 1.4,
    founder: 0.8,
    believer: 0.4,
    pathfinder: 0.3,
    magnate: -0.4,
    'planet-breaker': -0.6,
    pacifist: -1.7,
    peacekeeper: -2.9,
    'blight-speaker': -4.4,
    warden: -6.7,
    pirate: -7.2,
  },
  3: {
    caretaker: 10.5,
    hegemon: 10.4,
    pacifist: 8.7,
    'blight-speaker': 8,
    advocate: 8,
    partisan: 6.3,
    peacekeeper: 4.8,
    pathfinder: 4.3,
    warden: 3.4,
    believer: 3.3,
    conspirator: 2.9,
    founder: 1.7,
    naturalist: 0.1,
    pirate: -0.8,
    'planet-breaker': -1.7,
    judge: -3.7,
    'gate-wraith': -3.9,
    guardian: -5.6,
    overlord: -6,
    survivalist: -6.7,
    redeemer: -12.5,
  },
}

const fate: Step = ({ table, actions }) => {
  const [{ type }] = actions as readonly [Action, ...Action[]]
  if (type !== 'campaign/keep-fate' && type !== 'campaign/choose-fate') return undefined
  const act = type === 'campaign/keep-fate' ? 1 : table.act === 1 ? 2 : 3
  return most(actions, (a) => PROMISE[act][a['fate'] as FateId] ?? 0)
}

/** A Policy changed is an Imperial Action lost: the one in force is enforced. */
const enforce: Step = ({ actions }) => first(actions, 'campaign/policy-enforce')

/** The Council's securer takes the Edicts, which they are paid by, and not the Crises. */
const edicts: Step = ({ actions }) => first(actions, 'campaign/council-edicts')

/**
 * The color a Conspiracy most likely names: the sole leader of its ambition as the table stands. A
 * wrong guess helps the Conspirator, so there is none where nobody leads by 2.
 */
const foil: Step = ({ table, actions }) =>
  first(actions, 'campaign/foil-pass') === undefined
    ? undefined
    : (actions.find(
        (a) =>
          a.type === 'campaign/foil-guess' &&
          table.factions.includes(a['color'] as FactionId) &&
          lead(table, a['color'] as FactionId, a['ambition'] as Ambition) > 1,
      ) ?? first(actions, 'campaign/foil-pass'))

/** The Portal is hidden where the Pathfinder's Flagship has furthest to go. */
const hide: Step = ({ table, actions }) => {
  const at = flagshipSystem(table, actions[0]!['pathfinder'] as FactionId)
  if (actions[0]!.type !== 'campaign/pathfinder-secret' || at === undefined) return undefined
  const far = hops(table, [at])
  return most(actions, (a) => far.get(a['system'] as SystemId) ?? 0)
}

// --- Summits -------------------------------------------------------------------------------------

/** What `self` holds enough of to export at a Summit. */
const exports = ({ table, self }: Asked): boolean =>
  slotTokens(table.resources, slotsOf(table, self)).filter(isResourceToken).length >= EXPORTED

/** What a bot calls a Summit for. Nobody else calls one: a Summit gives every rival the floor. */
const call: Step = (asked) => {
  const summit = first(asked.actions, 'campaign/summit-call')
  if (summit === undefined) return undefined
  const wanted =
    unfinished(asked) &&
    ((plays(asked, 'founder', 1) && isRegent(asked.table, asked.self)) || (plays(asked, 'magnate', 1) && exports(asked)))
  return wanted ? summit : first(asked.actions, 'action/skip')
}

const order: Step = (asked) => {
  const open = first(asked.actions, 'campaign/summit-negotiate')
  if (open === undefined) return undefined
  return (plays(asked, 'founder', 1) ? first(asked.actions, 'campaign/summit-leave') : undefined) ?? open
}

/** The rivals who have refused `self` a deal since these Negotiations opened. */
function refusedBy({ table, self }: Asked): readonly FactionId[] {
  const since = table.log.slice(table.log.lastIndexOf('The Summit: Negotiations'))
  return table.factions.filter((f) => since.includes(`${f} refused ${self}'s deal`))
}

/** How many deals a bot offers in one Summit at most, taken or not. */
const DEALS = 4

const offered = ({ table, self }: Asked): number =>
  table.log.slice(table.log.lastIndexOf('The Summit: Negotiations')).filter((l) => l.startsWith(`${self} offered `)).length

/**
 * The deal the Magnate draws up in Act I: a resource for a resource, and a Favor on top where the
 * rival would else gain nothing. Each resource a rival gives moves the marker 2.
 */
const trades = (asked: Asked): boolean => plays(asked, 'magnate', 1) && unfinished(asked)

/**
 * What one more of a resource is worth to a player: most where it counts for a declared ambition.
 */
function want(table: GameState, faction: FactionId, resource: Resource): number {
  const ambition = AMBITION_OF[resource]
  const declared = table.declared.some((d) => d.ambition === ambition)
  return (declared ? 2 : 0) + (lead(table, faction, ambition) > -3 ? 1 : 0)
}

const floor: Step = (asked) => {
  const pass = first(asked.actions, 'campaign/summit-pass')
  if (pass === undefined) return undefined
  const spend = first(asked.actions, 'campaign/summit-export')
  if (!trades(asked)) return spend ?? pass
  const refused = refusedBy(asked)
  const rich = (f: FactionId): number =>
    slotTokens(asked.table.resources, slotsOf(asked.table, f)).filter(isResourceToken).length
  const deal =
    offered(asked) >= DEALS || rich(asked.self) === 0
      ? undefined
      : most(asked.actions, (a) => {
          const rival = a['with'] as FactionId
          return a.type === 'campaign/summit-deal' && !refused.includes(rival) && rich(rival) > 0 ? rich(rival) : undefined
        })
  return deal ?? spend ?? pass
}

/** The three resources to export are the ones wanted least. */
const cargo: Step = ({ table, self, actions }) =>
  actions[0]!.type === 'campaign/summit-export' && (actions[0]!['picked'] as readonly Resource[]).length > 0
    ? most(actions, (a) => {
        const picked = a['picked'] as readonly Resource[] | undefined
        return picked === undefined ? undefined : -want(table, self, picked[picked.length - 1]!)
      })
    : undefined

/**
 * Drawing up a deal: a resource taken, one given, a Favor given, then offered. Anyone else drops
 * it.
 */
const draw: Step = (asked) => {
  const { table, self, actions } = asked
  const drop = first(actions, 'campaign/summit-drop')
  if (drop === undefined) return undefined
  const deal = campaignState(table).summit?.deal
  if (deal === undefined || !trades(asked)) return drop
  const has = (kind: SummitItem['kind'], from: 'self' | 'rival'): boolean =>
    deal.items.some((i) => i.kind === kind && (i.from === self) === (from === 'self'))
  const add = (kind: SummitItem['kind'], worth: (item: SummitItem) => number | undefined): Action | undefined =>
    most(actions, (a) => {
      const item = a.type === 'campaign/summit-add' ? (a['item'] as SummitItem) : undefined
      return item?.kind === kind ? worth(item) : undefined
    })
  const rival = deal.with[0]!
  if (!has('resource', 'rival')) {
    const get = add('resource', (i) => (i.to === self && 'resource' in i ? -want(table, rival, i.resource) : undefined))
    return get ?? drop
  }
  if (!has('resource', 'self')) {
    const taken = deal.items.flatMap((i) => (i.kind === 'resource' ? [i.resource] : []))
    const give = add('resource', (i) =>
      i.from === self && 'resource' in i && !taken.includes(i.resource) ? want(table, rival, i.resource) : undefined,
    )
    if (give !== undefined) return give
  }
  if (!has('promise', 'self')) {
    const promise = add('promise', (i) => (i.from === self ? 0 : undefined))
    if (promise !== undefined) return promise
  }
  return first(actions, 'campaign/summit-propose') ?? drop
}

// --- A Flagship's voyage -------------------------------------------------------------------------

/** Where a fate wants its Flagship next, if it is not there already. */
function bound({ table, self }: Asked): readonly SystemId[] {
  const fate = table.act === 2 ? fateOf(table, self) : undefined
  if (fate === 'hegemon') return openToBanners(table, self)
  if (fate === 'pathfinder') return payable(table, self)
  if (fate !== 'planet-breaker') return []
  const fragments = fragmentsOnMap(table)
  const at = flagshipSystem(table, self)
  return fragments.filter((s) => s === at || !controls(table, self, s))
}

/**
 * The Slipstream Drive costs no pip, so it is used each turn it brings the Flagship nearer, and its
 * run goes on until it is there.
 */
const voyage: Step = (asked) => {
  const { table, self, actions } = asked
  const at = flagshipSystem(table, self)
  const asks = (type: string): boolean => first(actions, type) !== undefined
  const run = (first(actions, 'action/move-more')?.['group'] as readonly FigureId[] | undefined)?.includes(
    flagshipOf(table, self) ?? '',
  )
  if (at === undefined || !(asks('campaign/slipstream') || asks('campaign/slipstream-pick') || asks('campaign/slipstream-go') || run)) {
    return undefined
  }
  const far = hops(table, bound(asked))
  const now = far.get(at)
  if (now === undefined) return undefined
  const closer = (s: SystemId): number | undefined => ((far.get(s) ?? now) < now ? -far.get(s)! : undefined)
  if (run === true) return most(actions, (a) => (a.type === 'action/move-more' ? closer(a['to'] as SystemId) : -now))
  if (now === 0) return undefined
  if (asks('campaign/slipstream')) {
    return connected(table.board, at).some((s) => closer(s) !== undefined) ? first(actions, 'campaign/slipstream') : undefined
  }
  return (
    actions.find((a) => a.type === 'campaign/slipstream-go' && a['flagship'] === true) ??
    most(actions, (a) => (a.type === 'campaign/slipstream-pick' ? closer(a['to'] as SystemId) : undefined))
  )
}

// --- A fate's own plays --------------------------------------------------------------------------

/** The Advocate in Act I recovers a Guild card, and uses every Guild card that discards itself. */
const advocate: Step = (asked) => {
  if (!plays(asked, 'advocate', 1) || !unfinished(asked)) return undefined
  return alternative(asked, 'recover')
}

/** The Believer in Act I teaches whenever they can: the stack's next card has more pips on it. */
const believer: Step = (asked) =>
  plays(asked, 'believer', 1) && unfinished(asked) ? alternative(asked, 'teach') : undefined

/** The Caretaker takes the Golems they control, and spends those awake: each spent moves them 2. */
const caretaker: Step = (asked) =>
  plays(asked, 'caretaker', 1) && unfinished(asked)
    ? (alternative(asked, 'awaken') ?? first(asked.actions, 'campaign/golem-spend'))
    : undefined

const hegemon: Step = (asked) => first(asked.actions, 'campaign/hegemon-plant') ?? alternative(asked, 'bodies', 'spirits')

/** A search only where the Clues still allow the Portal. */
const pathfinder: Step = (asked) => {
  if (first(asked.actions, 'campaign/pathfinder-search') === undefined) return undefined
  const open = portalPlanets(asked.table)
  return asked.actions.find((a) => a.type === 'campaign/pathfinder-search' && open.includes(a['system'] as SystemId))
}

/** Repair Hammer wants a Repair, Prepare a Build, Break World a Battle: what a resource may buy. */
const planetBreaker: Step = (asked) => {
  if (!plays(asked, 'planet-breaker', 2) || !unfinished(asked)) return undefined
  const { table, self, actions } = asked
  const token = hammerToken(table)
  const alt = alternative(asked, 'break', 'hammer') ?? (token === undefined ? alternative(asked, 'prepare') : undefined)
  if (alt !== undefined) return alt
  const ready = fragmentsOnMap(table).length === 0
  const wanted = takeableFragments(table, self).length > 0 ? 'Repair' : ready && token === undefined ? 'Build' : undefined
  const spend = actions.find((a) => a.type === 'turn/prelude-spend' && wanted !== undefined && a['action'] === wanted)
  return spend ?? (ready && token !== undefined ? first(actions, 'turn/prelude-battle') : undefined)
}

/**
 * The Pirate raids the Free States, whose cities each give up a resource of their planet, with
 * every raid die they can: what is raided is what the Hoard is filled with.
 */
const pirate: Step = (asked) => {
  if (!plays(asked, 'pirate', 2) || !unfinished(asked)) return undefined
  const { table, self, actions } = asked
  const { type } = actions[0]!
  const prizes = looted(table, self)
  if (prizes.length === 0) return undefined
  if (type === 'battle/roll' && actions[0]!['enemy'] === 'free') {
    return most(actions, (a) =>
      a.type === 'battle/roll' ? 10 * Number(a['raid']) + Number(a['skirmish']) + Number(a['assault']) : undefined,
    )
  }
  return (
    actions.find((a) => a.type === 'battle/system' && prizes.includes(a['system'] as SystemId)) ??
    actions.find((a) => a.type === 'battle/target' && a['enemy'] === 'free') ??
    actions.find((a) => a.type === 'action/take' && a['action'] === 'Battle') ??
    first(actions, 'turn/prelude-battle')
  )
}

/** The Warden takes the Claims of Nobility back from the Court whenever they can. */
const reclaim: Step = (asked) =>
  plays(asked, 'warden', 2) && unfinished(asked)
    ? asked.actions.find(
        (a) => a.type === 'action/secure' && attachedCards(asked.table, a['slot'] as number).includes(CLAIMS_OF_NOBILITY),
      )
    : undefined

const blightSpeaker: Step = (asked) =>
  plays(asked, 'blight-speaker', 2) && unfinished(asked) ? alternative(asked, 'spawn') : undefined

const pacifist: Step = (asked) => {
  if (!plays(asked, 'pacifist', 2) || !unfinished(asked)) return undefined
  const { table, actions } = asked
  const flip = first(actions, 'campaign/witness-flip')
  if (flip !== undefined) return flip
  const empath = actions.find((a) => a.type === 'ambition/declare' && a['ambition'] === 'Empath')
  if (empath !== undefined) return empath
  if (!table.declared.some((d) => d.ambition === 'Empath')) return undefined
  return actions.find(
    (a) => (a.type === 'turn/prelude-spend' || a.type === 'turn/prelude-discard') && a['resource'] === 'Psionic',
  )
}

const warden: Step = (asked) => alternative(asked, 'claim')

/** The Survivalist builds a Bunker whenever they can, and takes a Captive with it. */
const survivalist: Step = (asked) => first(asked.actions, 'campaign/bunker-capture') ?? first(asked.actions, 'campaign/bunker-build')

/** A Conspiracy names whoever leads its ambition, or else the rival with the most Power. */
const conspire: Step = ({ table, self, actions }) =>
  actions[0]!.type === 'campaign/conspiracy-place'
    ? most(actions, (a) => {
        const color = a['color'] as FactionId
        // There are tokens for each color, those of nobody at this table among them.
        if (!table.factions.includes(color)) return -Infinity
        return 100 * Math.max(-3, lead(table, color, a['ambition'] as Ambition)) + table.power[color]! - (color === self ? 1 : 0)
      })
    : undefined

const redeemer: Step = ({ actions }) => first(actions, 'campaign/redeemer-scrap')

// -------------------------------------------------------------------------------------------------

const STEPS: readonly (readonly [why: string, step: Step])[] = [
  ['the fate that suits it best', fate],
  ['the Policy in force', enforce],
  ['the Edicts', edicts],
  ['the leader of its ambition', foil],
  ['far from the Flagship', hide],
  ['whether to call a Summit', call],
  ['the Call to Order', order],
  ['the floor', floor],
  ['the resource it wants least', cargo],
  ['a deal', draw],
  ['the Advocate', advocate],
  ['the Believer', believer],
  ['the Caretaker', caretaker],
  ['the Hegemon', hegemon],
  ['the Pathfinder', pathfinder],
  ['the Slipstream Drive', voyage],
  ['the Planet Breaker', planetBreaker],
  ['the Blight Speaker', blightSpeaker],
  ['the Pacifist', pacifist],
  ['the Warden', warden],
  ['the Claims of Nobility', reclaim],
  ['the Pirate', pirate],
  ['the Survivalist', survivalist],
  ['the Conspirator', conspire],
  ['the Redeemer', redeemer],
]

/** The first step with an answer, or undefined where the question is one to weigh. */
export function stepFor(asked: Asked): BotDecision | undefined {
  for (const [why, step] of STEPS) {
    const action = step(asked)
    if (action !== undefined) return { action, because: `${why}: ${String(action['label'] ?? action.type)}` }
  }
  return undefined
}
