/**
 * The campaign's bots.
 *
 * Each is one of the base game's bots (`ai/levels.ts` in the engine) with the campaign laid over
 * it, in the order below. The first that has an answer gives it:
 *
 *   1. **Steps** (`steps.ts`): plays the fate wants whenever they are offered, and the campaign's
 *      own questions that no reading of the board can answer.
 *   2. **The base bot**, over the choices that are worth weighing (`shortlist`), with what each
 *      does for the fate added to its score (`outlook.ts`).
 *
 * It is pure and deterministic like every bot, sees only `ObservedState`, and never proposes what
 * it would have to take back: every step it takes ends a question or spends something.
 */

import { botForLevel } from '@arcs/engine'
import type {
  Action,
  Bot,
  BotDecision,
  BotLevel,
  Considered,
  FactionId,
  GameState,
  Lookahead,
  ObservedState,
  Probe,
} from '@arcs/engine'

import { objectiveOf } from '../fates.js'
import { campaignState } from '../state.js'
import { fateWorth } from './outlook.js'
import { shortlist } from './shortlist.js'
import { stepFor } from './steps.js'
import { tableSeen } from './table.js'

const label = (action: Action): string => String(action['label'] ?? action.type)

const mean = (values: readonly number[]): number => values.reduce((n, v) => n + v, 0) / values.length

/**
 * What accepting a deal gives the player who drew it up, as far as it counts against taking it: a
 * part of what it does for their own objective, and a little for the trouble, so an even deal is
 * refused.
 */
function given(table: GameState, after: readonly GameState[], action: Action): number {
  const by = action.type === 'campaign/summit-accept' ? campaignState(table).summit?.deal?.by : undefined
  if (by === undefined) return 0
  return 0.3 + 0.35 * Math.max(0, mean(after.map((t) => fateWorth(t, by))) - fateWorth(table, by))
}

/**
 * A table, as the base game's bots take one. They read the same fields, and the campaign's hooks.
 */
const asSeen = (table: GameState): ObservedState => table as unknown as ObservedState

/** What a choice leads to, each position as a table the campaign's rules can read. */
interface Looked {
  readonly probe: Probe
  readonly after: readonly GameState[]
}

/** The base bot's answer, ranked again with what each choice does for the fate. */
function weigh(
  base: Bot,
  table: GameState,
  self: FactionId,
  choices: readonly Action[],
  lookahead: Lookahead | undefined,
): BotDecision {
  if (lookahead === undefined) return base.decide(asSeen(table), choices)
  const looks = new Map<Action, Looked | undefined>()
  // The base bot compares what a choice leads to with the table as it is, so both are read alike:
  // a position read without the campaign's hooks would look like a gain or a loss by itself.
  const look = (action: Action): Looked | undefined => {
    if (!looks.has(action)) {
      const probe = lookahead(action)
      const after = probe?.samples.map(tableSeen) ?? []
      looks.set(
        action,
        probe && { probe: { ...probe, observed: asSeen(after[0]!), samples: after.map(asSeen) }, after },
      )
    }
    return looks.get(action)
  }
  const decision = base.decide(asSeen(table), choices, (action) => look(action)?.probe)
  const { considered } = decision
  if (considered === undefined || considered.length < 2) return decision

  const now = fateWorth(table, self)
  const left = objectiveOf(table, self) ?? 0
  const scored = considered.map((c) => {
    const { probe, after } = look(c.action)!
    const gain = mean(after.map((t) => fateWorth(t, self))) - now - given(table, after, c.action)
    const moved = after.every((t) => t.act === table.act && (objectiveOf(t, self) ?? 0) < left)
    return { ...c, score: c.score + gain, repeats: probe.repeats, moved }
  })
  // A choice that asks the same question again is ruled out unless it gains something: more than
  // any choice that moves on, or a space of the marker, which cannot be moved for ever.
  const onward = Math.max(-Infinity, ...scored.filter((c) => !c.repeats && c.eligible !== false).map((c) => c.score))
  const ranked = scored.map(({ repeats, moved, ...c }): Considered => ({
    ...c,
    ...(repeats ? { eligible: moved || (c.eligible !== false && c.score > onward) } : {}),
  }))
  const open = ranked.filter((c) => c.eligible !== false)
  const pool = open.length > 0 ? open : ranked
  let best = pool[0]!
  for (const c of pool) if (c.score > best.score) best = c
  if (best.action === decision.action) return { ...decision, considered: ranked }
  return { action: best.action, because: `for their objective: ${label(best.action)}`, considered: ranked }
}

function campaignBotOver(base: Bot): Bot {
  return {
    ...base,
    id: `campaign-${base.id}`,
    decide(observed, actions, lookahead): BotDecision {
      if (actions.length === 1) return { action: actions[0]!, because: label(actions[0]!) }
      const table = tableSeen(observed)
      const { self } = observed
      return stepFor({ table, self, actions, lookahead }) ?? weigh(base, table, self, shortlist(table, self, actions), lookahead)
    },
  }
}

const LEVELS = {
  easy: campaignBotOver(botForLevel('easy')),
  normal: campaignBotOver(botForLevel('normal')),
  hard: campaignBotOver(botForLevel('hard')),
} as const

/** The bot a level names, for a campaign. No level chosen is normal, as in the base game. */
export const campaignBotForLevel = (level: BotLevel | undefined): Bot => LEVELS[level ?? 'normal']
