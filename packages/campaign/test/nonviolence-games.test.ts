/**
 * Whole games with the Pacifist kept for Act III. A Pacifist who completes Act II's objective is
 * rare in random games, so these go on from the saves of one where they did, at three points, to
 * the end of the campaign.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `saves-replay.test.ts` is. It still runs under vitest.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyExternal, outragedResources, planetResource, replayGame, resourcesHad } from '@arcs/engine'
import type { Action, FactionId, Resource, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { GRAND_POWER, campaignRegistry, campaignState } from '../src/index.js'

const registry = campaignRegistry()

describe('whole games with a Pacifist kept for Act III', () => {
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

  it('play to the end, provoke what an attack must, pay what the log says, and replay the same', () => {
    const seen = { fulfilled: 0, neither: 0, provoked: 0, calm: 0, forgiven: 0, rebuked: 0, gained: 0 }
    for (const file of ['nonviolence-setup.json', 'nonviolence-summit.json', 'nonviolence-battle.json']) {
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
          // They Forgive where they can, and do not bargain for ever.
          const steered = [
            of(/^campaign\/summit-(pardon|forgive)$/),
            of(/^campaign\/summit-add$/).filter((a) => (a['item'] as { kind: string }).kind === 'forgive'),
            of(/^campaign\/summit-(pass|propose|drop)$/, 0.7),
            of(/^action\/take$/, 0.4).filter((a) => a['action'] === 'Battle'),
          ].find((some) => some.length > 0)
          const choices = actions.filter((a) => a.type !== 'turn/prelude-discard')
          const real = choices.filter((a) => !ESCAPEY.test(a.type))
          const answer = any(steered ?? (real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : actions))
          const before = r.state
          r = applyExternal(r, answer, registry)
          // An attack ends with the Outrage of the planet's type, for whoever has a resource of it.
          const ctx = answer.type === 'battle/finish' ? (answer['ctx'] as { faction: FactionId; system: SystemId; railgun?: boolean }) : undefined
          if (ctx !== undefined && ctx.railgun !== true && before.act === 3) {
            const type: Resource | undefined = planetResource(before, ctx.system)
            const has = type !== undefined && resourcesHad(before, ctx.faction, type) > 0
            if (has) expect(outragedResources(r.state, ctx.faction), name).toContain(type)
            const said = r.state.log.slice(before.log.length).some((l) => l.startsWith('Empathy for All: '))
            expect(said, name).toBe(has)
            seen[has ? 'provoked' : 'calm'] += 1
          }
        }
        expect(r.continue.kind, name).toBe('gameOver')
        expect(r.state.act, name).toBe(3)

        let chapter = 0
        for (const line of r.state.log.slice(r.state.log.findIndex((l) => l.includes('is the Pacifist: Demonstrate Nonviolence')))) {
          chapter = Number(/^Chapter (\d): dealt/.exec(line)?.[1] ?? chapter)
          if (/ forgives \w+'s \w+ Outrage/.test(line)) seen.forgiven += 1
          if (/^Rebuke of the Empaths: .* match their Outrage/.test(line)) seen.rebuked += 1
          if (/^Rebuke of the Empaths: \w+ gained/.test(line)) seen.gained += 1
          if (!line.startsWith('blue fulfilled ')) continue
          const paid = /fulfilled (neither|one|both).*?grand ambitions?(?: for (\d+) Power)?/.exec(line)
          expect(paid, line).not.toBeNull()
          // What the line says of the table: no Trophies and no Captives, and the Psionic on each
          // side.
          const [theirs, mine] = /(\d+) Psionic with their Rivals to (\d+) of theirs/.exec(line)!.slice(1).map(Number) as [number, number]
          const met = Number(line.includes('no Trophies and no Captives')) + Number(theirs > mine)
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
