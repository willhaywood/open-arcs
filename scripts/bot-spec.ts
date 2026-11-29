/**
 * A bot described as data, so it can cross a process boundary.
 *
 * The arena parallelises by running shards in separate processes, and a `Bot` cannot be sent to one
 * — it is a closure over its options. A spec can: it is JSON, it names everything that affects play,
 * and both sides build the same bot from it.
 *
 * Keeping the id derived from the spec rather than passed alongside it is what stops the two
 * drifting: a run whose worker built `rollout(4x2)` and whose report said `rollout(4x0)` would be
 * measuring one thing and printing another, and nothing downstream could tell.
 */

import { BOT_LEVELS, MOBILE_WEIGHTS, baselineBot, botForLevel, contestBot, declareBot, feasibilityBot, declareCostBot, easyBot, goalBot, handBot, threatBot, standardBot,
  mobileBot, guardBot, loreBot, heuristicBot, heuristicBotWith, rivalBot, rolloutBot, searchBot, trivialBot, weaponBot } from '@arcs/engine'
import type { Bot, BotLevel, Weights } from '@arcs/engine'

import { readFileSync } from 'node:fs'
import { declarerBot, menuBot, menuDeclarerBot } from '@arcs/engine'

/** The `--seats` suffix that turns `settleKeepsDice` on for the bot it follows. */
const KEEP = '+keep'

/** Where `npm run fit` writes, and what `heuristic:fitted` reads. */
const FITTED = 'packages/engine/src/ai/fitted-weights.json'

export type BotSpec =
  | { readonly kind: 'trivial' }
  | { readonly kind: 'baseline' }
  | { readonly kind: 'goal' }
  | { readonly kind: 'feasible' }
  | { readonly kind: 'declare' }
  | { readonly kind: 'contest' }
  | { readonly kind: 'guard' }
  | { readonly kind: 'lore' }
  | { readonly kind: 'cost' }
  | { readonly kind: 'standard' }
  | { readonly kind: 'mobile' }
  | { readonly kind: 'declarer' }
  | { readonly kind: 'menu' }
  | { readonly kind: 'menu-declarer' }
  | { readonly kind: 'rival' }
  | { readonly kind: 'weapon' }
  | { readonly kind: 'easy' }
  | { readonly kind: 'hand' }
  | { readonly kind: 'threat' }
  /** A ladder rung by name, so the arena measures exactly what the app ships. */
  | { readonly kind: 'level'; readonly level: BotLevel }
  /** Any bot with `settleKeepsDice` on: its probes keep the dice at a reroll (docs/19 section 27). */
  | { readonly kind: 'keep'; readonly of: BotSpec }
  | {
      readonly kind: 'heuristic'
      /** Evaluator weights; omitted means the hand-set ones. Sent as data so a shard can rebuild it. */
      readonly weights?: Readonly<Record<string, number>>
    }
  | {
      readonly kind: 'search'
      readonly width: number
      readonly depth: number
      readonly rivalIntent?: boolean
      readonly replies?: { readonly roots: number; readonly deals: number }
      /** Named weight set for the delegate and line scores; omitted means `STANDARD_WEIGHTS`. */
      readonly weights?: 'mobile'
    }
  | {
      readonly kind: 'rollout'
      readonly samples: number
      readonly lookaheadTurns: number
      readonly maxSteps: number
      readonly untilChapterEnd?: boolean
    }

export function buildBot(spec: BotSpec): Bot {
  switch (spec.kind) {
    case 'baseline':
      return baselineBot
    case 'goal':
      return goalBot
    case 'feasible':
      return feasibilityBot
    case 'declare':
      return declareBot
    case 'contest':
      return contestBot
    case 'guard':
      return guardBot
    case 'lore':
      return loreBot
    case 'cost':
      return declareCostBot
    case 'standard':
      return standardBot
    case 'mobile':
      return mobileBot
    case 'declarer':
      return declarerBot
    case 'menu':
      return menuBot
    case 'menu-declarer':
      return menuDeclarerBot
    case 'rival':
      return rivalBot
    case 'weapon':
      return weaponBot
    case 'easy':
      return easyBot
    case 'hand':
      return handBot
    case 'threat':
      return threatBot
    case 'trivial':
      return trivialBot
    case 'level':
      return botForLevel(spec.level)
    case 'keep': {
      const of = buildBot(spec.of)
      return { ...of, id: `${of.id}${KEEP}`, settleKeepsDice: true }
    }
    case 'heuristic':
      return spec.weights === undefined
        ? heuristicBot
        : heuristicBotWith(spec.weights as Weights, 'heuristic-fitted')
    case 'search':
      return searchBot({
        width: spec.width,
        depth: spec.depth,
        ...(spec.rivalIntent === true ? { rivalIntent: true } : {}),
        ...(spec.replies === undefined ? {} : { replies: spec.replies }),
        ...(spec.weights === 'mobile' ? { weights: MOBILE_WEIGHTS, weightsLabel: 'mobile' } : {}),
      })
    case 'rollout':
      return rolloutBot({
        samples: spec.samples,
        lookaheadTurns: spec.lookaheadTurns,
        maxSteps: spec.maxSteps,
        ...(spec.untilChapterEnd === true ? { untilChapterEnd: true } : {}),
      })
  }
}

/**
 * Parse a `--seats` entry.
 *
 * `standard` is the bot the game ships; the rest are the measurement ladder behind it, in the order
 * they were built: `baseline` (frozen), `goal`, `feasible`, `declare`, `contest`, then the three
 * measured additions `guard`, `lore` and `cost`. Plus `trivial`, `heuristic[:weights]` and
 * `rollout[:samples:turns]`. A `+keep` suffix on any of them turns `settleKeepsDice` on.
 */
export function parseSpec(name: string): BotSpec {
  // `level:hard+keep`, `declarer+keep` — the bot before the suffix, its probes keeping the dice.
  if (name.trim().endsWith(KEEP)) {
    return { kind: 'keep', of: parseSpec(name.trim().slice(0, -KEEP.length)) }
  }
  const [kind, ...rest] = name.trim().split(':')
  if (kind === 'trivial') return { kind: 'trivial' }
  if (kind === 'baseline') return { kind: 'baseline' }
  if (kind === 'goal') return { kind: 'goal' }
  if (kind === 'feasible') return { kind: 'feasible' }
  if (kind === 'declare') return { kind: 'declare' }
  if (kind === 'contest') return { kind: 'contest' }
  if (kind === 'guard') return { kind: 'guard' }
  if (kind === 'lore') return { kind: 'lore' }
  if (kind === 'cost') return { kind: 'cost' }
  if (kind === 'standard') return { kind: 'standard' }
  if (kind === 'mobile') return { kind: 'mobile' }
  if (kind === 'declarer') return { kind: 'declarer' }
  if (kind === 'menu') return { kind: 'menu' }
  if (kind === 'menu-declarer') return { kind: 'menu-declarer' }
  if (kind === 'rival') return { kind: 'rival' }
  if (kind === 'weapon') return { kind: 'weapon' }
  if (kind === 'easy') return { kind: 'easy' }
  if (kind === 'hand') return { kind: 'hand' }
  if (kind === 'threat') return { kind: 'threat' }
  if (kind === 'level') {
    // `level:hard` — whatever the app's ladder names today, under its own id.
    const level = rest[0] as BotLevel
    if (!(BOT_LEVELS as readonly string[]).includes(level)) {
      throw new Error(`Unknown level "${rest[0] ?? ''}" — known: ${BOT_LEVELS.join(', ')}`)
    }
    return { kind: 'level', level }
  }
  if (kind === 'heuristic') {
    // `heuristic:fitted` plays the weights `npm run fit` last wrote.
    if (rest[0] !== 'fitted') return { kind: 'heuristic' }
    /*
     * Generated rather than committed, so this fails loudly when it is missing. Every fitted set
     * measured so far plays worse than the hand-set weights (docs/19 sections 3f-3i), which is why
     * one is not kept in the tree: it would read as a recommendation.
     */
    try {
      return {
        kind: 'heuristic',
        weights: JSON.parse(readFileSync(FITTED, 'utf8')) as Record<string, number>,
      }
    } catch {
      throw new Error(`No fitted weights at ${FITTED} — run \`npm run fit\` first.`)
    }
  }
  if (kind === 'search') {
    // `search:3:14` sets width and depth; `:rival` scores rivals under their own intent;
    // `:mobile` puts the search over `MOBILE_WEIGHTS`, as the beam did when it was `hard`;
    // `:reply[:roots:deals]` re-ranks the strongest lines by the rivals' foreseen replies.
    // The two flags may appear anywhere; the rest are positional.
    const flags = ['rival', 'mobile']
    const pos = rest.filter((t) => !flags.includes(t))
    const spec: BotSpec = {
      kind: 'search',
      width: Number(pos[0] ?? 3),
      depth: Number(pos[1] ?? 14),
      ...(rest.includes('rival') ? { rivalIntent: true } : {}),
      ...(rest.includes('mobile') ? { weights: 'mobile' as const } : {}),
      ...(pos[2] === 'reply'
        ? {
            replies: {
              roots: Number(pos[3] ?? 3),
              deals: Number(pos[4] ?? 2),
              // `search:3:14:reply:1:1:2` — a trailing rounds crosses into the actor's next turn.
              ...(pos[5] !== undefined ? { rounds: Number(pos[5]) } : {}),
            },
          }
        : {}),
    }
    return spec
  }
  if (kind === 'rollout') {
    // `rollout:4:chapter` plays each sample to the end of the chapter instead of counting turns.
    const chapter = rest[1] === 'chapter'
    return {
      kind: 'rollout',
      samples: Number(rest[0] ?? 4),
      lookaheadTurns: chapter ? 0 : Number(rest[1] ?? 2),
      maxSteps: Number(rest[2] ?? (chapter ? 1200 : 400)),
      ...(chapter ? { untilChapterEnd: true } : {}),
    }
  }
  throw new Error(
    `Unknown bot "${name}" — known: level:<easy|normal|hard>, standard, mobile, declarer, menu, menu-declarer, rival, weapon, baseline, ` +
      `goal, feasible, declare, contest, guard, lore, cost, easy, hand, threat, trivial, heuristic, ` +
      `rollout[:samples:turns], search[:width:depth][:mobile]; any of them with ${KEEP}`,
  )
}

/**
 * Everything a shard needs to play its games, and the parent needs to aggregate them.
 *
 * Sent as one JSON argument. Small by construction — the whole point of parallelising *games* rather
 * than decisions is that nothing large has to cross the boundary.
 */
export interface ArenaJob {
  readonly specs: readonly BotSpec[]
  /**
   * The id to report each seat's bot under, in seat order.
   *
   * Sent explicitly rather than derived, because two seats can hold the *same* configuration under
   * different names — which is exactly how the noise floor is measured. Leaving the shard to derive
   * ids from specs gave both twins the same name, so one row of the table showed 0 games and the
   * other silently double-counted. The parent and the shard must agree on names, so the parent says.
   */
  readonly ids: readonly string[]
  readonly games: number
  readonly seed: number
  /** Boards to rotate through, one per seed (`boardForGame`); a single board is a list of one. */
  readonly boards: readonly string[]
  readonly factions: readonly string[]
  readonly stuckAfter?: number
  /**
   * Leaders and lore, when the run is measuring an expansion game.
   *
   * Must cross the process boundary explicitly, like `ids` and for the same reason: a shard that
   * quietly defaulted to the base game would play a *different* game from the serial path under the
   * same seed, and the parallel and serial runs would stop agreeing — the one property that makes
   * `--jobs` safe to trust for a real measurement.
   */
  readonly leadersAndLore?: { readonly expansion: boolean; readonly lorePerPlayer: number }
  /** Which games this shard plays: indices `shard`, `shard + jobs`, `shard + 2*jobs`, … */
  readonly shard: number
  readonly jobs: number
}
