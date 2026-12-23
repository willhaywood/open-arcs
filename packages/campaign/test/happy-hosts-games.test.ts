/**
 * Whole games with the Hegemon kept for Act III. A Hegemon who completes Act II's objective is about
 * one random game in a hundred, so these go on from the saves of two games where they did, at four
 * points, to the end of the campaign.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `saves-replay.test.ts` is. It still runs under vitest.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyExternal, replayGame } from '@arcs/engine'
import type { Action, FactionId, RuleResult } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { GRAND_POWER, campaignRegistry, campaignState } from '../src/index.js'

const SEATS: readonly FactionId[] = ['red', 'yellow', 'blue', 'white']
const registry = campaignRegistry()

describe('whole games with a Hegemon kept for Act III', () => {
  const ESCAPEY = /skip|cancel|back|pass|turn\/end/
  const SAVES = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'saves', 'campaigns')

  function randomOf(seed: number): () => number {
    let x = Math.imul(seed, 0x9e3779b1) >>> 0
    return () => {
      x = (x + 0x6d2b79f5) >>> 0
      let t = Math.imul(x ^ (x >>> 15), 1 | x)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }

  it('play to the end, pay what the table and the log say, and replay the same', () => {
    const seen = { fulfilled: 0, neither: 0, tyrantToRival: 0, pacified: 0, manipulated: 0 }
    for (const file of ['happy-hosts-setup.json', 'happy-hosts-one.json', 'happy-hosts-minds.json', 'happy-hosts-pacify.json']) {
      const save = JSON.parse(readFileSync(join(SAVES, file), 'utf8')) as { options: Parameters<typeof replayGame>[0]; journal: string[] }
      const start = replayGame(save.options, save.journal, registry)
      for (let seed = 1; seed <= 5; seed++) {
        const name = `${file}, seed ${seed}`
        const random = randomOf(seed)
        const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
        let r: RuleResult = start
        for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
          const { actions } = r.continue
          const call = actions.find((a) => a.type === 'campaign/summit-call') && actions.find((a) => a.type === 'action/skip')
          const own = actions.find((a) => /^campaign\/manipulate/.test(a.type) || (a.type === 'action/guild-alt' && /^(pacify|manipulate)$/.test(String(a['alt']))))
          const choices = actions.filter((a) => a.type !== 'turn/prelude-discard')
          const real = choices.filter((a) => !ESCAPEY.test(a.type))
          r = applyExternal(r, call ?? own ?? any(real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : actions), registry)
        }
        expect(r.continue.kind, name).toBe('gameOver')
        expect(r.state.act, name).toBe(3)

        const hegemon = SEATS.find((f) => campaignState(r.state).fates[f] === 'hegemon')!
        let chapter = 0
        let tyrant: string | undefined
        for (const line of r.state.log.slice(r.state.log.findIndex((l) => l.includes('is the Hegemon: Form One Body, One Mind')))) {
          const next = /^Chapter (\d): dealt/.exec(line)?.[1]
          if (next !== undefined) {
            chapter = Number(next)
            tyrant = undefined
          }
          tyrant = /^(\w+) won Tyrant /.exec(line)?.[1] ?? tyrant
          if (/ captured .*\(Happy Hosts\)/.test(line)) seen.pacified += 1
          if (/an action card \(Mind Managers\)/.test(line)) seen.manipulated += 1
          if (!line.startsWith(`${hegemon} fulfilled `)) continue
          const paid = /fulfilled (neither|one|both).*?grand ambitions?(?: for (\d+) Power)?/.exec(line)
          expect(paid, line).not.toBeNull()
          const denied = tyrant === undefined || tyrant === hegemon
          const banners = Number(/(\d+) Banners? on the map/.exec(line)?.[1] ?? 0)
          const met = Number(denied) + Number(banners > chapter)
          expect([paid![1], Number(paid![2] ?? 0)], `${name}: ${line}`).toEqual([['neither', 'one', 'both'][met], met === 0 ? 0 : GRAND_POWER[chapter as 1 | 2 | 3 | 4][met - 1]])
          if (met === 0) seen.neither += 1
          else seen.fulfilled += 1
          if (!denied) seen.tyrantToRival += 1
        }
        const again = replayGame(save.options, r.state.journal, registry)
        expect(again.state.log, name).toEqual(r.state.log)
        expect(again.state.power, name).toEqual(r.state.power)
        expect(campaignState(again.state), name).toEqual(campaignState(r.state))
      }
    }
    for (const [what, n] of Object.entries(seen)) expect(n, what).toBeGreaterThan(0)
  }, 120000)
})
