/**
 * Whole games with the Pathfinder kept for Act III, or with their search failed. One who finds the
 * Portal is rare in random games, so these go on from the saves of games where they did, at four
 * points, and from one where they did not, to the end of the campaign.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `saves-replay.test.ts` is. It still runs under vitest.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { applyExternal, replayGame, rules } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { GRAND_POWER, PILGRIMS, campaignRegistry, campaignState, pilgrimsAt, pilgrimsDelivered, seeksTucked } from '../src/index.js'
import { flagshipSystem } from '../src/flagship.js'

const registry = campaignRegistry()

describe('whole games with a Pathfinder in Act III', () => {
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
  /** Where each Pilgrim on the map is, one entry a Pilgrim. */
  const places = (state: GameState): string =>
    state.board.systems.flatMap((s) => pilgrimsAt(state, s).map((id) => `${id} ${s}`)).sort().join(', ')

  it('play to the end, move the Pilgrims by their card, the Portal and a Passage alone, pay what the log says, and replay the same', () => {
    const seen = {
      built: 0,
      moved: 0,
      delivered: 0,
      empty: 0,
      crisis: 0,
      ships: 0,
      uncontrolled: 0,
      rolled: 0,
      suit: 0,
      fulfilled: 0,
      neither: 0,
      seekers: 0,
    }
    for (const file of ['pilgrims-build.json', 'pilgrims-setup.json', 'pilgrims-secure.json', 'pilgrims-suit.json', 'pilgrims-seekers.json']) {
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
          // They move Pilgrims and use the Portal, go after the Court, and do not bargain for ever.
          const steered = [
            of(/^campaign\/(use-portal|pilgrim-move)$/, 0.8),
            of(/^campaign\/pilgrims$/, 0.7),
            of(/^campaign\/choose-fate$/).filter((a) => a['fate'] === 'pathfinder'),
            of(/^action\/secure$/, 0.8),
            of(/^campaign\/summit-(pass|propose|drop)$/, 0.7),
            of(/^action\/take$/, 0.4).filter((a) => a['action'] === 'Secure' || a['action'] === 'Influence'),
          ].find((some) => some.length > 0)
          // Nobody leaves a Summit for good, which keeps these the games whose events it counts.
          const choices = actions.filter((a) => a.type !== 'turn/prelude-discard' && a.type !== 'campaign/summit-done')
          const real = choices.filter((a) => !ESCAPEY.test(a.type))
          const answer = any(steered ?? (real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : actions))
          const before = r.state
          r = applyExternal(r, answer, registry)
          const { state } = r
          const on = places(state)
          if (on !== '' || pilgrimsDelivered(state) > 0) {
            // Nothing on a card takes one: they are on the map or on the objective card.
            expect((on === '' ? 0 : on.split(', ').length) + pilgrimsDelivered(state), name).toBe(PILGRIMS)
            expect(pilgrimsDelivered(state), name).toBeGreaterThanOrEqual(pilgrimsDelivered(before))
          }
          // A Passage takes every piece at its gate to the Twisted Passage, and Pilgrims with them.
          const swept = state.log.slice(before.log.length).some((l) => / pieces? went from it to the Twisted Passage$/.test(l))
          if (places(before) !== '' && places(before) !== on && !swept) {
            expect(['campaign/pilgrim-move', 'campaign/use-portal'], `${name}: ${answer.type}`).toContain(answer.type)
          }
          if (answer.type === 'campaign/pilgrim-move') {
            const [who, to] = [answer['faction'] as FactionId, answer['to'] as SystemId]
            expect(rules(before, who, to) || flagshipSystem(before, who) === to, name).toBe(true)
            seen.moved += 1
          }
          if (answer.type === 'campaign/use-portal') {
            expect(seeksTucked(state).length, name).toBe(Math.max(0, seeksTucked(before).length - 1))
          }
          if (answer.type === 'campaign/flagship-build' && answer['anywhere'] === true) seen.built += 1
        }
        expect(r.continue.kind, name).toBe('gameOver')
        expect(r.state.act, name).toBe(3)

        let chapter = 0
        const third = r.state.log.findIndex((l) => l.includes('is the Pathfinder: See the Pilgrims Delivered'))
        for (const line of r.state.log.slice(third < 0 ? start.state.log.length : third)) {
          chapter = Number(/^Chapter (\d): dealt/.exec(line)?.[1] ?? chapter)
          if (/ used the Portal at \S+: /.test(line)) seen.delivered += 1
          if (/ used the Portal at \S+, with no Pilgrim there$/.test(line)) seen.empty += 1
          if (/^Seek the Portal: \w+ scrapped a (fresh|damaged) ship in /.test(line)) seen.crisis += 1
          if (/^Seek the Portal: \w+ scrapped 1 .* at the Portal and gained 2 Power$/.test(line)) seen.ships += 1
          if (/^Seek the Portal: \w+ does not control the Portal/.test(line)) seen.uncontrolled += 1
          if (/^Call to Pilgrimage: an? \w+ was rolled, so /.test(line)) seen.rolled += 1
          if (/^Call to Pilgrimage: \w+ chose /.test(line)) seen.suit += 1
          const paid = /^\w+ fulfilled (neither|both|one|two|three|no) grand ambitions?(?:, two of them paid,)?(?: for (\d+) Power)?: /.exec(line)
          if (paid === null) {
            expect(line, name).not.toMatch(/^\w+ fulfilled /)
            continue
          }
          // The seekers' game is in its second chapter already, which its log says before the save.
          const now = chapter === 0 ? start.state.chapter : chapter
          const met = { neither: 0, no: 0, one: 1, both: 2, two: 2, three: 2 }[paid[1]!]!
          expect(Number(paid[2] ?? 0), `${name}: ${line}`).toBe(met === 0 ? 0 : GRAND_POWER[now as 1 | 2 | 3 | 4][met - 1])
          seen[met === 0 ? 'neither' : 'fulfilled'] += 1
          if (third < 0 && met > 0 && /control of the Portal/.test(line)) seen.seekers += 1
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
