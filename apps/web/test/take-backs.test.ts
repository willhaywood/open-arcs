/**
 * Rebuilding a joined game's take-backs from the server's record (docs/17 section 7a).
 *
 * Each case plays a script of appends and take-backs the way the server would store them, while
 * keeping the true game at every step. `takeBackHistory` sees only what a client gets, the final
 * journal and the record, and has to say what the true game said.
 */

import { applyExternal, encodeAction, replayGame, startGame } from '@arcs/engine'
import type { Action, NewGameOptions, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import type { TakeBack } from '../src/multiplayer/client.js'
import { takeBackHistory } from '../src/multiplayer/take-backs.js'
import { gameRegistry } from '../src/registry.js'

const registry = gameRegistry()
const OPTIONS: NewGameOptions = { board: 'Board3MixUp', factions: ['red', 'yellow', 'blue'], seed: 5 }
const ESCAPES = ['action/back', 'battle/cancel', 'action/skip']

interface Truth {
  readonly label: string
  readonly lines: readonly string[]
  readonly faction: unknown
}

/** A script played as the server keeps it: the journal, the record, and what each take-back was. */
function play(script: string): {
  journal: string[]
  record: TakeBack[]
  truth: Truth[]
} {
  const results: RuleResult[] = [startGame(OPTIONS, registry)]
  const chosen: Action[] = []
  const record: TakeBack[] = []
  const truth: Truth[] = []
  let pick = 17
  for (const op of script) {
    const top = results[results.length - 1]!
    if (op === 'u') {
      const action = chosen.pop()!
      const after = results.pop()!
      const before = results[results.length - 1]!
      record.push({ at: chosen.length, entry: encodeAction(action) })
      truth.push({
        label: String(action['label']),
        lines: after.state.log.slice(before.state.log.length),
        faction: action['faction'],
      })
      continue
    }
    const c = top.continue
    const options = c.kind === 'ask' ? c.actions : c.kind === 'multiAsk' ? c.asks[0]!.actions : []
    const forward = options.filter((o) => !ESCAPES.includes(o.type))
    pick = (Math.imul(pick, 1103515245) + 12345) >>> 0
    const action = forward[pick % forward.length]!
    chosen.push(action)
    results.push(applyExternal(top, action, registry))
  }
  return { journal: chosen.map(encodeAction), record, truth }
}

describe("a joined game's take-backs, rebuilt from the record", () => {
  it('says what was taken back in the words it was offered, with the lines it wrote', () => {
    const { journal, record, truth } = play('aaau')
    const history = takeBackHistory(OPTIONS, journal, record, registry)
    expect(history).toHaveLength(1)
    expect(history[0]).toMatchObject({ label: truth[0]!.label, lines: truth[0]!.lines, faction: truth[0]!.faction })
    expect(history[0]!.lock).toBeUndefined()
    // Shown after everything the two remaining actions wrote: it came after them.
    expect(history[0]!.logAt).toBe(replayGame(OPTIONS, journal, registry).state.log.length)
  })

  it('rebuilds the journal as it stood when take-backs and new actions overlap', () => {
    // Two back, two new, one back, one new: positions 1 and 2 each held two different entries.
    const { journal, record, truth } = play('aaauuaaua')
    expect(record.map((r) => r.at)).toEqual([2, 1, 2])
    const history = takeBackHistory(OPTIONS, journal, record, registry)
    expect(history.map((h) => ({ label: h.label, lines: h.lines }))).toEqual(
      truth.map((t) => ({ label: t.label, lines: t.lines })),
    )
    // Each line goes where the journal it came from and the journal now agree.
    const logAt = (n: number): number => replayGame(OPTIONS, journal.slice(0, n), registry).state.log.length
    expect(history.map((h) => h.logAt)).toEqual([logAt(1), logAt(1), logAt(2)])
  })

  it('flags a take-back that should not have been allowed', () => {
    // Walk to the first battle, roll it, and take the roll back: what a modified client could do.
    let script = ''
    let rolled = false
    for (let i = 0; i < 2000 && !rolled; i++) {
      script += 'a'
      rolled = play(script).journal.at(-1)?.startsWith('battle/roll') === true
    }
    expect(rolled).toBe(true)
    const { journal, record } = play(`${script}u`)
    const [taken] = takeBackHistory(OPTIONS, journal, record, registry)
    expect(taken?.lock).toBe('the dice were rolled')
  })

  it('shows what it understood of a record that does not fit the journal', () => {
    const { journal, record } = play('aaau')
    const broken = [...record, { at: 40, entry: record[0]!.entry }]
    expect(takeBackHistory(OPTIONS, journal, broken, registry)).toHaveLength(1)
  })
})
