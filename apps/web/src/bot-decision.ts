/**
 * One bot decision, as the Worker takes it — and the messages that carry it across.
 *
 * **The position does not cross; the journal does.** A `GameState` cannot be posted to a Worker:
 * each of its four trackers holds a map of location rules, which are functions, and the structured
 * clone refuses them. A game is its options plus its journal (docs/11), so those are sent and the
 * Worker replays them — the same rebuild a load or an undo does, about 23 ms for an 888-action
 * game, paid on the Worker's thread.
 *
 * That is also what keeps the decision the one this thread would take. A bot reads nothing but the
 * position and the turn's question history, and its probes are seeded from the journal's length
 * (`probeFrom`), so the same journal and the same `asked` give the same action on either thread.
 *
 * The bot is named, not sent: a bot is closures, so the Worker builds it from the options
 * (`botFor`). What comes back names the action chosen (`actionKey`). The store finds it among the
 * actions its own position offers and applies that one, so nothing a Worker says reaches the
 * journal unless the engine on this thread offered it.
 */

import { replayGame, stepBot } from '@arcs/engine'
import type { Action, AskedThisTurn, FactionId, NewGameOptions } from '@arcs/engine'

import { botFor, gameRegistry } from './registry.js'

export interface BotRequest {
  readonly options: NewGameOptions
  readonly journal: readonly string[]
  readonly faction: FactionId
  /** The store's, sent with every request: the Worker keeps nothing between decisions. */
  readonly asked: AskedThisTurn
}

export type BotReply =
  | {
      /** `actionKey` of the action chosen. */
      readonly action: string
      readonly asked: AskedThisTurn
    }
  | { readonly error: string }

/**
 * An action's name across the two threads: its fields in a fixed order at every depth, without
 * the labels.
 *
 * **`encodeAction` is not that name, and a whole-game comparison is what showed it.** It orders an
 * action's own fields and drops its own label, and writes a nested action as it finds it. A
 * replayed position does not hold nested actions the way a played one does: Generous offers
 * "give a card, then declare", where the declare is the action its player took a step earlier —
 * on this thread the object the engine offered, with its label and in the order it was written,
 * and in the Worker the one decoded from the journal, with neither. The same offer encoded two
 * ways, so the Worker's choice was found among this thread's offers in every base game and
 * missed in a Leaders & Lore one.
 */
export function actionKey(action: Action): string {
  return JSON.stringify(action, (key, value: unknown) => {
    if (key === 'label') return undefined
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return value
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  })
}

export function decide(request: BotRequest): BotReply {
  const { options, journal, faction, asked } = request
  try {
    const registry = gameRegistry()
    const result = replayGame(options, journal, registry)
    const step = stepBot(result, botFor(options), faction, registry, asked)
    return { action: actionKey(step.decision.action), asked: step.asked }
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) }
  }
}
