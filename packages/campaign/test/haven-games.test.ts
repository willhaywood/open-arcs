/**
 * Whole games with the Pirate kept for Act III. One who completed Act II is rare in random games,
 * so these go on from the saves of games where they did, at eight points, to the end of the
 * campaign.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `saves-replay.test.ts` is. It still runs under vitest.
 */

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { CourtPile, applyExternal, contentsOf, replayGame, rules, rulesOf, slotsInCourt } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult, SystemId } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { FOR_THE_HAVEN, GRAND_POWER, agentsOnRumor, campaignRegistry, campaignState, haven, havenTruths, hoardTokens, rumorsOf, rumorsPlaced, smuggles } from '../src/index.js'

const registry = campaignRegistry()

describe('whole games with a Pirate in Act III', () => {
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
  /** The Rumors on the map, as "system face", which never changes once they are placed. */
  const faces = (state: GameState): string => rumorsPlaced(state).map((r) => `${r.system} ${r.face}`).join(', ')
  const agents = (state: GameState): number => rumorsPlaced(state).reduce((n, r) => n + agentsOnRumor(state, r.system).length, 0)

  it('play to the end, keep the Rumors where they were placed and their agents where only a card can put them, say no secret, declare only what is true, pay for the guesses, and replay the same', () => {
    const seen = {
      spent: 0,
      placed: 0,
      returned: 0,
      secured: 0,
      raid: 0,
      shared: 0,
      turned: 0,
      sentHome: 0,
      smuggled: 0,
      both: 0,
      empty: 0,
      held: 0,
      nothing: 0,
      poor: 0,
      right: 0,
      wrong: 0,
      none: 0,
    }
    for (const file of ['empty', 'setup', 'secured', 'raid', 'share', 'crisis', 'smuggle', 'declare'].map((stop) => `haven-${stop}.json`)) {
      const save = JSON.parse(readFileSync(join(SAVES, file), 'utf8')) as { options: Parameters<typeof replayGame>[0]; journal: string[] }
      const start = replayGame(save.options, save.journal, registry)
      const pirate = start.state.factions.find((f) => campaignState(start.state).fates[f] === 'pirate')!
      for (let seed = 1; seed <= 4; seed++) {
        const name = `${file}, seed ${seed}`
        const random = randomOf(seed)
        const any = (from: readonly Action[]): Action => from[Math.floor(random() * from.length)]!
        let r: RuleResult = start
        for (let i = 0; i < 20000 && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
          const { actions, faction } = r.continue
          const of = (type: RegExp, chance = 1): Action[] => (random() < chance ? actions.filter((a) => type.test(a.type)) : [])
          const spreads = slotsInCourt(r.state).filter((n) => contentsOf(r.state.courtCards, CourtPile.slot(n)).some((id) => rulesOf(id) === 'f12-09'))
          // They raid the Pirate, and the Pirate them, share Rumors, go after Rumors Spread, and do
          // not bargain for ever.
          const steered = [
            of(/^campaign\/choose-fate$/).filter((a) => a['fate'] === 'pirate'),
            of(/^campaign\/hoard-spend$/, 0.6),
            of(/^campaign\/pirate-stash$/).filter((a) => a['into'] === 'hoard'),
            of(/^action\/tax-city$/, 0.7).filter((a) => smuggles(r.state, faction, a['system'] as SystemId)),
            of(/^battle\/raid-take$/, 0.9),
            of(/^campaign\/rumor-agent$/, 0.9),
            of(/^campaign\/summit-add$/, 0.8).filter((a) => (a['item'] as { kind: string }).kind === 'rumor'),
            of(/^action\/(secure|influence)$/, 0.9).filter((a) => spreads.includes(Number(a['slot']))),
            of(/^battle\/pick$/, 0.7).filter((a) => faction === pirate || a['enemy'] === pirate),
            of(/^battle\/roll$/, 0.7).filter((a) => Number(a['raid']) > 0 && (faction === pirate || a['enemy'] === pirate)),
            of(/^campaign\/summit-(propose|accept)$/, 0.8),
            of(/^campaign\/summit-(pass|drop)$/, 0.7),
            of(/^action\/take$/, 0.5).filter((a) => a['action'] === 'Battle' || a['action'] === 'Secure' || a['action'] === 'Influence'),
          ].find((some) => some.length > 0)
          const choices = actions.filter((a) => a.type !== 'turn/prelude-discard')
          const real = choices.filter((a) => !ESCAPEY.test(a.type))
          const answer = any(steered ?? (real.length > 0 && random() < 0.8 ? real : choices.length > 0 ? choices : actions))
          const before = r.state
          r = applyExternal(r, answer, registry)
          const { state } = r
          const lines = state.log.slice(before.log.length)

          if (faces(before) !== '') expect(faces(state), name).toBe(faces(before))
          // Each player has one agent at most on a Rumor, and none is on one that is face up.
          for (const rumor of rumorsPlaced(state)) {
            const there = agentsOnRumor(state, rumor.system).map((id) => id.split('/')[0])
            expect(new Set(there).size, name).toBe(there.length)
            if (rumor.up && rumorsOf(state)!.known === undefined) expect(there, name).toEqual([])
          }
          if (agents(state) > agents(before)) {
            expect(answer.type, name).toMatch(/^campaign\/(rumor-agent|summit-accept|summit-force)$/)
            if (answer.type !== 'campaign/rumor-agent') seen.shared += 1
          }
          if (answer.type === 'campaign/rumor-agent') seen[answer['chance'] as 'secured' | 'raid'] += 1
          if (lines.some((l) => /^Rumors Spread: .* back to supply/.test(l))) seen.sentHome += 1
          const smuggled = answer.type === 'action/tax-city' && !rules(before, faction, answer['system'] as SystemId)
          if (smuggled && smuggles(before, faction, answer['system'] as SystemId)) seen.smuggled += 1
          if (answer.type === 'campaign/hoard-spend') seen.spent += 1
          if (answer.type === 'campaign/hoard-place') seen.placed += 1
          if (answer.type === 'campaign/hoard-return') seen.returned += 1
          if (answer.type === 'campaign/hoard-place' || answer.type === 'campaign/hoard-return') {
            expect(hoardTokens(state, pirate), name).toEqual([])
          }
          if (answer.type === 'campaign/haven-declare') {
            const says = answer['says'] as 'both' | 'empty' | 'held' | 'nothing'
            const { empty, held } = havenTruths(before, pirate)
            if (says === 'both' || says === 'empty') expect(empty, name).toBe(true)
            if (says === 'both' || says === 'held') expect(held, name).toBe(true)
            seen[says] += 1
          }
        }
        expect(r.continue.kind, name).toBe('gameOver')
        expect(r.state.act, name).toBe(3)

        let chapter = 0
        const at = haven(r.state)!
        for (const line of r.state.log.slice(start.state.log.length)) {
          chapter = Number(/^Chapter (\d): dealt/.exec(line)?.[1] ?? chapter)
          // The Haven is named once, as the True Rumors are shown, and a face only when it is
          // turned.
          const shown = / the True Rumors are shown, and /.test(line)
          if (/'s Haven is /.test(line)) expect([shown, line.endsWith(at)], `${name}: ${line}`).toEqual([true, true])
          if (/True, |a False Rumor/.test(line)) expect(line, name).toMatch(/^Rumors Spread: the Rumor at \S+ was turned face up: /)
          if (/^Rumors Spread: the Rumor at \S+ was turned face up/.test(line)) seen.turned += 1
          const paid = new RegExp(`^${pirate} fulfilled (neither|one|both) grand ambitions?(?: for (\\d+) Power)?: `).exec(line)
          if (paid === null) continue
          const now = chapter === 0 ? start.state.chapter : chapter
          const met = { neither: 0, one: 1, both: 2 }[paid[1]!]!
          expect(Number(paid[2] ?? 0), `${name}: ${line}`).toBe(met === 0 ? 0 : GRAND_POWER[now as 1 | 2 | 3 | 4][met - 1])
          if (/ on the Pirate Hoard/.test(line)) seen.poor += 1
        }

        // The act's last chapter asks each Rival, in turn order, and moves the Power by the log.
        const { known, guesses } = rumorsOf(r.state)!
        if (known !== undefined) {
          expect(known, name).toBe(at)
          expect(guesses!.map((g) => g.faction), name).toEqual(r.state.initiativeOrder.filter((f) => f !== pirate))
          const right = guesses!.filter((g) => g.system === at)
          const told = r.state.log.filter((l) => /^The Haven: .* Power/.test(l))
          expect(told, name).toEqual([
            right.length === 0
              ? `The Haven: nobody guessed it, and ${pirate} gained ${FOR_THE_HAVEN} Power`
              : expect.stringMatching(new RegExp(`guessed it and gained ${FOR_THE_HAVEN} Power, and ${pirate} lost ${FOR_THE_HAVEN}$`)),
          ])
          if (right.length > 0) seen.right += 1
          if (guesses!.some((g) => g.system !== undefined && g.system !== at)) seen.wrong += 1
          if (guesses!.some((g) => g.system === undefined)) seen.none += 1
        }
        const again = replayGame(save.options, r.state.journal, registry)
        expect(again.state.log, name).toEqual(r.state.log)
        expect(again.state.power, name).toEqual(r.state.power)
        expect(campaignState(again.state), name).toEqual(campaignState(r.state))
      }
    }
    for (const [what, n] of Object.entries(seen)) expect(n, `${what}, of ${JSON.stringify(seen)}`).toBeGreaterThan(0)
  }, 120000)
})
