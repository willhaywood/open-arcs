/**
 * The same games on two engines: did a change alter how any game plays?
 *
 * This is the regression check for a change that must leave the base game and Leaders & Lore
 * exactly as they were (docs/23 section 3; first used for the Prelude loops, docs/19 section 28).
 * Every seat is the same bot and every game is fixed by its seed, so a game's journal is a
 * function of the engine source alone. Play the table on two source trees and compare the journal
 * hashes: a game whose hash moved is a game the change altered.
 *
 *   npm run same-seed -- play <out dir> [--tree <engine src dir>] [--jobs n]
 *   npm run same-seed -- diff <out dir A> <out dir B>
 *
 * `--tree` names an engine `src` directory and defaults to this checkout's. A tree for a commit
 * needs no second checkout:
 *
 *   mkdir /tmp/before && git archive <commit> packages/engine/src | tar -x -C /tmp/before
 *   npm run same-seed -- play /tmp/out-before --tree /tmp/before/packages/engine/src
 *   npm run same-seed -- play /tmp/out-after
 *   npm run same-seed -- diff /tmp/out-before /tmp/out-after
 *
 * The table is 2,850 games: each ladder level, base and Leaders & Lore, two to four players,
 * every board in turn, plus `easyBot` off the ladder. A full play takes about half an hour on
 * twelve cores, nearly all of it the hard level. `diff` exits 1 when any game differs.
 *
 * Do not edit the tree being played while a play is running; play a copy if work has to go on.
 */

import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join, resolve } from 'node:path'

/** Decisions one seat may take in one turn before the game is recorded as stuck. */
const TURN_CAP = 200
const SEEDS_BY_PLAYERS: Readonly<Record<number, number>> = { 2: 200, 3: 150, 4: 100 }
const SEATS = ['red', 'yellow', 'blue', 'white']

interface Game {
  readonly level: string
  readonly set: 'base' | 'lore'
  readonly players: number
  readonly board: string
  readonly seed: number
}

interface Played extends Game {
  readonly g: number
  readonly steps: number
  readonly over: boolean
  readonly hash: string
  readonly stuck?: unknown
  readonly error?: string
}

/** The engine under test, loaded from a path, so nothing here is typed against this checkout. */
type Engine = any

function table(engine: Engine): Game[] {
  const boards = (players: number): string[] =>
    engine.boardsFor(players).map((b: { name: string }) => b.name)
  const games: Game[] = []
  for (const level of ['easy', 'normal', 'hard']) {
    for (const set of ['base', 'lore'] as const) {
      for (const players of [2, 3, 4]) {
        const names = boards(players)
        for (let seed = 1; seed <= SEEDS_BY_PLAYERS[players]!; seed++) {
          games.push({ level, set, players, board: names[seed % names.length]!, seed })
        }
      }
    }
  }
  // `easyBot` is off the ladder and was the first bot seen to loop.
  const three = boards(3)
  for (let seed = 1; seed <= 150; seed++) {
    games.push({ level: 'easyBot', set: 'base', players: 3, board: three[seed % three.length]!, seed })
  }
  return games
}

function playOne(engine: Engine, registry: unknown, game: Game, g: number): Played {
  const factions = SEATS.slice(0, game.players)
  const bot = game.level === 'easyBot' ? engine.easyBot : engine.botForLevel(game.level)
  const options = {
    board: game.board,
    factions,
    seed: game.seed,
    bots: factions,
    ...(game.set === 'lore' ? { leadersAndLore: { expansion: true, lorePerPlayer: 1 } } : {}),
  }
  // Under the newest rules, as a new game records them (`recordRulesVersion`): a game that records
  // none plays `UNRECORDED_RULES_VERSION`, so a fix gated on a later version would never show
  // here. A tree from before versions were recorded has no such export and plays as it did.
  let current = engine.startGame(engine.recordRulesVersion?.(options) ?? options, registry)
  let asked = engine.NO_ASKS
  let turn = ''
  let inTurn = 0
  let steps = 0
  const recent: string[] = []
  let stuck: unknown
  let error: string | undefined

  try {
    for (; steps < 20_000; steps++) {
      const faction = engine.botToAct(current, factions)
      if (faction === undefined) break
      const key: string = engine.turnKey(current.state)
      inTurn = key === turn ? inTurn + 1 : 1
      turn = key
      const prompt: string = current.continue.prompt ?? '(no prompt)'
      const step = engine.stepBot(current, bot, faction, registry, asked)
      recent.push(`${prompt} => ${step.decision.action.label ?? step.decision.action.type}`)
      if (recent.length > 4) recent.shift()
      if (inTurn > TURN_CAP) {
        stuck = { faction, chapter: current.state.chapter, recent: [...recent] }
        break
      }
      current = step.result
      asked = step.asked
    }
  } catch (e) {
    error = e instanceof Error ? e.message : String(e)
  }

  return {
    g,
    ...game,
    steps,
    over: current.continue.kind === 'gameOver',
    hash: createHash('sha256').update(JSON.stringify(current.state.journal)).digest('hex').slice(0, 16),
    ...(stuck === undefined ? {} : { stuck }),
    ...(error === undefined ? {} : { error }),
  }
}

/** One shard: games `shard, shard + jobs, ...`, one JSON line each. Spawned by `play`. */
async function shard(tree: string, out: string, index: number, jobs: number): Promise<void> {
  const engine: Engine = await import(join(tree, 'index.ts'))
  const registry = engine.defaultRegistry()
  const games = table(engine)
  for (let g = index; g < games.length; g += jobs) {
    const played = playOne(engine, registry, games[g]!, g)
    appendFileSync(join(out, `shard-${index}.jsonl`), `${JSON.stringify(played)}\n`)
  }
}

function flag(argv: readonly string[], name: string): string | undefined {
  const at = argv.indexOf(name)
  return at === -1 ? undefined : argv[at + 1]
}

async function play(argv: readonly string[]): Promise<void> {
  const out = argv[0]
  if (out === undefined || out.startsWith('--')) throw new Error('play needs an output directory')
  const tree = resolve(flag(argv, '--tree') ?? 'packages/engine/src')
  const jobs = Number(flag(argv, '--jobs') ?? Math.max(1, availableParallelism() - 2))

  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  console.log(`playing ${tree} on ${jobs} jobs into ${out}`)

  // Detached, so each shard leads its own process group: `npx` puts the real work in a
  // grandchild, and stopping a play has to reach that too or it runs on for half an hour.
  const shards = Array.from({ length: jobs }, (_, index) =>
    spawn(
      'npx',
      ['vite-node', 'scripts/same-seed.ts', 'shard', tree, resolve(out), String(index), String(jobs)],
      { stdio: ['ignore', 'inherit', 'inherit'], detached: true },
    ),
  )
  const stop = (): void => {
    for (const child of shards) {
      if (child.pid === undefined) continue
      try {
        // SIGKILL: a shard is one long synchronous loop, so it never reaches a signal handler,
        // and vite-node installs one — a polite signal is simply never seen.
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        // already gone
      }
    }
    process.exit(1)
  }
  // Ahead of vite-node's own handlers, which exit before a later listener would run.
  process.prependListener('SIGINT', stop)
  process.prependListener('SIGTERM', stop)

  await Promise.all(
    shards.map(
      (child, index) =>
        new Promise<void>((done, fail) => {
          child.on('exit', (code) =>
            code === 0 ? done() : fail(new Error(`shard ${index} exited ${code}`)),
          )
        }),
    ),
  )
  console.log(`done: ${load(out).size} games`)
}

function load(dir: string): Map<number, Played> {
  const games = new Map<number, Played>()
  for (const file of readdirSync(dir).filter((n) => /^shard-\d+\.jsonl$/.test(n))) {
    for (const line of readFileSync(join(dir, file), 'utf8').split('\n')) {
      if (line.trim() === '') continue
      const played = JSON.parse(line) as Played
      games.set(played.g, played)
    }
  }
  return games
}

function diff(argv: readonly string[]): void {
  const [dirA, dirB] = argv
  if (dirA === undefined || dirB === undefined) throw new Error('diff needs two output directories')
  const a = load(dirA)
  const b = load(dirB)

  const cells = new Map<string, { games: number; changed: number }>()
  const changed: string[] = []
  let missing = 0
  for (const [g, was] of [...a].sort(([x], [y]) => x - y)) {
    const now = b.get(g)
    if (now === undefined) {
      missing++
      continue
    }
    const cell = cells.get(`${was.level} ${was.set}`) ?? { games: 0, changed: 0 }
    cell.games++
    if (was.hash !== now.hash || was.steps !== now.steps) {
      cell.changed++
      const state = (p: Played): string =>
        p.error !== undefined ? `error: ${p.error}` : p.stuck !== undefined ? 'stuck' : p.over ? 'finished' : 'unfinished'
      changed.push(
        `  ${was.level} ${was.set} ${was.players}p ${was.board} seed ${was.seed}: ` +
          `${state(was)} in ${was.steps} -> ${state(now)} in ${now.steps}`,
      )
    }
    cells.set(`${was.level} ${was.set}`, cell)
  }
  missing += [...b.keys()].filter((g) => !a.has(g)).length

  for (const [name, cell] of cells) {
    console.log(`${name.padEnd(14)} ${String(cell.games).padStart(5)} games, ${cell.changed} changed`)
  }
  const total = [...cells.values()].reduce((n, c) => n + c.games, 0)
  console.log(`${total} games compared, ${changed.length} changed, ${missing} in only one run`)
  for (const line of changed) console.log(line)
  if (changed.length > 0 || missing > 0) process.exitCode = 1
}

const [mode, ...rest] = process.argv.slice(2)
if (mode === 'play') await play(rest)
else if (mode === 'diff') diff(rest)
else if (mode === 'shard') await shard(rest[0]!, rest[1]!, Number(rest[2]), Number(rest[3]))
else {
  console.error('usage: same-seed play <out dir> [--tree <engine src dir>] [--jobs n] | diff <A> <B>')
  process.exitCode = 2
}
