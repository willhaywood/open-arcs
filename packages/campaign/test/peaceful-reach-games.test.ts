/**
 * Whole games with the Peacekeeper kept for Act III. One who completes Act II's objective is rare
 * in random games, so these go on from the saves of games where they did, at three points, to the
 * end of the campaign.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `saves-replay.test.ts` is. It still runs under vitest.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyExternal, replayGame, resourcesHad, system as systemInfo } from '@arcs/engine'
import type { Action, FactionId, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { GRAND_POWER, campaignRegistry, campaignState, peaceful, warring } from '../src/index.js'

const registry = campaignRegistry()

describe('whole games with a Peacekeeper kept for Act III', () => {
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

  it('play to the end, harm nobody at Peace for free, pay what the log says, and replay the same', () => {
    const seen = { fulfilled: 0, neither: 0, ended: 0, given: 0, brokered: 0, refused: 0, balked: 0, paid: 0 }
    for (const file of ['peaceful-setup.json', 'peaceful-ceasefire.json', 'peaceful-broker.json']) {
      const save = JSON.parse(readFileSync(join(SAVES, file), 'utf8')) as { options: Parameters<typeof replayGame>[0]; journal: string[] }
      const start = replayGame(save.options, save.journal, registry)
      for (let seed = 1; seed <= 6; seed++) {
        const name = `${file}, seed ${seed}`
        const random = randomOf(seed)
        const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
        let r: RuleResult = start
        for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
          const { actions } = r.continue
          const of = (type: RegExp, chance = 1): Action[] => (random() < chance ? actions.filter((a) => type.test(a.type)) : [])
          // They broker Peace, go over to War, and do not bargain for ever.
          const steered = [
            of(/^campaign\/summit-broker/),
            of(/^campaign\/policy-/, 0.5).filter((a) => a['policy'] === 'war'),
            of(/^campaign\/summit-(pass|propose|drop)$/, 0.7),
            of(/^action\/take$/, 0.4).filter((a) => a['action'] === 'Battle'),
          ].find((some) => some.length > 0)
          const choices = actions.filter((a) => a.type !== 'turn/prelude-discard')
          const real = choices.filter((a) => !ESCAPEY.test(a.type))
          const answer = any(steered ?? (real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : actions))
          const before = r.state
          const calm = peaceful(before)
          // The dice of an attack are never thrown at anyone but the Blight in a cluster at Peace.
          for (const a of actions.filter((x) => x.type === 'battle/roll')) {
            const at = systemInfo(a['system'] as SystemId).cluster
            if (a['enemy'] !== 'blights') expect(calm?.includes(at) ?? false, name).toBe(false)
          }
          r = applyExternal(r, answer, registry)
          const now = peaceful(r.state)
          if (calm !== undefined) {
            expect([...now!, ...warring(r.state)].sort(), name).toEqual([1, 2, 3, 4, 5, 6])
          }
          if (answer.type === 'campaign/end-ceasefire') {
            const [faction, resource] = [answer['faction'] as FactionId, answer['resource'] as Resource]
            expect(now, name).toEqual(calm!.filter((c) => c !== answer['cluster']))
            expect(resourcesHad(r.state, faction, resource), name).toBe(resourcesHad(before, faction, resource) - 1)
            seen.ended += 1
          } else if (calm !== undefined && now!.length < calm.length) {
            // Nothing else turns a cluster to War but the edict.
            expect(answer.type, name).toBe('campaign/balk')
          }
        }
        expect(r.continue.kind, name).toBe('gameOver')
        expect(r.state.act, name).toBe(3)

        let chapter = 0
        for (const line of r.state.log.slice(r.state.log.findIndex((l) => l.includes('is the Peacekeeper: A Peaceful Reach')))) {
          chapter = Number(/^Chapter (\d): dealt/.exec(line)?.[1] ?? chapter)
          if (/ brokered Peace in cluster \d/.test(line)) seen.brokered += 1
          if (/ for their consent$/.test(line)) seen.given += 1
          if (/ refused their consent$/.test(line)) seen.refused += 1
          if (/^Empire Balks at Peace: \w+ turned cluster \d to War$/.test(line)) seen.balked += 1
          const dividend = /^Peace Dividends: \w+ gained (\d+) Power for (\d+) systems?/.exec(line)
          if (dividend !== null) {
            expect(Number(dividend[1]), line).toBe(2 * Number(dividend[2]))
            seen.paid += 1
          }
          if (!line.startsWith('blue fulfilled ')) continue
          const paid = /fulfilled (neither|one|both).*?grand ambitions?(?: for (\d+) Power)?/.exec(line)
          expect(paid, line).not.toBeNull()
          // What the line says of the table: which clusters are at Peace.
          const at = /clusters? ([\d, and]+) at Peace/.exec(line)?.[1]?.match(/\d/g)?.length ?? 0
          const met = Number(at >= 2) + Number(at >= 5)
          expect([paid![1], Number(paid![2] ?? 0)], `${name}: ${line}`).toEqual([
            ['neither', 'one', 'both'][met],
            met === 0 ? 0 : GRAND_POWER[chapter as 1 | 2 | 3 | 4][met - 1],
          ])
          seen[met === 0 ? 'neither' : 'fulfilled'] += 1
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
