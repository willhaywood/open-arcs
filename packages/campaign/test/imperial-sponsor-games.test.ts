/**
 * Whole games with the Steward kept for Act III. One who completes the objectives of both acts is
 * very rare in random games, so these go on from the saves of a game where they did, at three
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

import { GRAND_POWER, campaignRegistry, campaignState, governsWithAuthority, sponsoredAmbition, trustTokens } from '../src/index.js'

const registry = campaignRegistry()

describe('whole games with a Steward kept for Act III', () => {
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

  it('play to the end, move the token by the edict and a declaration alone, pay what the log says, and replay the same', () => {
    const seen = {
      fulfilled: 0,
      neither: 0,
      sponsored: 0,
      left: 0,
      added: 0,
      took: 0,
      nothing: 0,
      recruited: 0,
      armed: 0,
      crisis: 0,
      insiders: 0,
    }
    for (const file of ['sponsor-setup.json', 'sponsor-insiders.json', 'sponsor-navy.json']) {
      const save = JSON.parse(readFileSync(join(SAVES, file), 'utf8')) as { options: Parameters<typeof replayGame>[0]; journal: string[] }
      const start = replayGame(save.options, save.journal, registry)
      for (let seed = 1; seed <= 8; seed++) {
        const name = `${file}, seed ${seed}`
        const random = randomOf(seed)
        const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
        let r: RuleResult = start
        for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
          const { actions } = r.continue
          const of = (type: RegExp, chance = 1): Action[] => (random() < chance ? actions.filter((a) => type.test(a.type)) : [])
          // They declare when they can, go after the Court, and do not bargain for ever.
          const steered = [
            of(/^ambition\/declare$/, 0.8),
            of(/^action\/secure$/, 0.8),
            of(/^campaign\/summit-(pass|propose|drop)$/, 0.7),
            of(/^action\/take$/, 0.4).filter((a) => a['action'] === 'Secure' || a['action'] === 'Influence'),
          ].find((some) => some.length > 0)
          const choices = actions.filter((a) => a.type !== 'turn/prelude-discard')
          const real = choices.filter((a) => !ESCAPEY.test(a.type))
          const answer = any(steered ?? (real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : actions))
          const before = r.state
          r = applyExternal(r, answer, registry)
          const [was, now] = [sponsoredAmbition(before), sponsoredAmbition(r.state)]
          const lines = r.state.log.slice(before.log.length)
          if (governsWithAuthority(r.state)) {
            expect(campaignState(r.state).sponsored, name).toBeDefined()
            // The Empire has a First Regent while it has any Regent, whoever joined it last.
            const { regents, firstRegent } = campaignState(r.state)
            expect(regents.length === 0, name).toBe(firstRegent === undefined)
          }
          if (was !== now) {
            const why = now === undefined ? /^Imperial Sponsor: the Sponsored token went back/ : /^Imperial Sponsor: \w+ put the Sponsored token on /
            expect(lines.some((l) => why.test(l)), `${name}: ${was ?? 'tile'} to ${now ?? 'tile'}`).toBe(true)
          }
          if (answer.type === 'campaign/collect' && actions.some((a) => a.type === 'campaign/sponsor-pass')) seen.added += 1
          if (answer.type === 'campaign/sponsored-take') {
            const who = answer['faction'] as FactionId
            expect(campaignState(r.state).regents, name).toContain(who)
            expect(trustTokens(r.state).length, name).toBeLessThan(trustTokens(before).length)
          }
        }
        expect(r.continue.kind, name).toBe('gameOver')
        expect(r.state.act, name).toBe(3)

        let chapter = 0
        for (const line of r.state.log.slice(r.state.log.findIndex((l) => l.includes('is the Steward: Entrench the Empire in the Reach')))) {
          chapter = Number(/^Chapter (\d): dealt/.exec(line)?.[1] ?? chapter)
          if (/ put the Sponsored token on /.test(line)) seen.sponsored += 1
          if (/ left the Sponsored token on /.test(line)) seen.left += 1
          if (/^Imperial Sponsor: \w+ took \w+ from the Imperial Trust$/.test(line)) seen.took += 1
          if (/^Imperial Sponsor: the Imperial Trust has nothing to take$/.test(line)) seen.nothing += 1
          if (/^\w+ became a Regent \(Imperial Sponsor\)$/.test(line)) seen.recruited += 1
          if (/^\w+ was given (Material|Fuel|Psionic|a Relic) /.test(line)) seen.armed += 1
          if (/^Navy Reprisal: in /.test(line)) seen.crisis += 1
          if (/^Council Insiders: /.test(line)) seen.insiders += 1
          if (!line.startsWith('red fulfilled ')) continue
          const paid = /fulfilled (neither|one|both).*?grand ambitions?(?: for (\d+) Power)?/.exec(line)
          expect(paid, line).not.toBeNull()
          const met = ['neither', 'one', 'both'].indexOf(paid![1]!)
          expect(Number(paid![2] ?? 0), `${name}: ${line}`).toBe(met === 0 ? 0 : GRAND_POWER[chapter as 1 | 2 | 3 | 4][met - 1])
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
