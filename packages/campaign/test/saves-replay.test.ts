/**
 * Every checked-in campaign save still replays.
 *
 * The campaign's half of the engine's test of the same name, and for its reason: a save is
 * options and a journal, so a question added or moved anywhere before the point it was parked
 * makes it stop loading, at the moment someone reaches for it. Summits did exactly that to every
 * campaign save made before them.
 *
 * Each save under `saves/campaigns` must replay its whole journal and land on a question with
 * something to choose. If this fails after a rules change that was meant, rebuild them with
 * `npm run saves:campaign` and check the README still says where each one stops.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, as
 * `boundary.test.ts` is. It still runs under vitest.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadGame } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import { campaignRegistry } from '../src/index.js'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '../../../saves/campaigns')
const registry = campaignRegistry()

describe('checked-in campaign saves', () => {
  const files = readdirSync(DIR)
    .filter((name) => name.endsWith('.json'))
    .sort()

  it('there are some: an empty folder would pass every test below', () => {
    expect(files.length).toBeGreaterThan(3)
  })

  for (const file of files) {
    it(`${file} replays to a question with something to choose`, () => {
      const json = readFileSync(join(DIR, file), 'utf8')
      const { options, result } = loadGame(json, registry)
      expect(options.factions.length).toBeGreaterThan(1)
      // The journal was consumed, not cut short at an entry the rules no longer take.
      expect(result.state.journal).toEqual((JSON.parse(json) as { journal: string[] }).journal)
      expect(result.continue.kind).toBe('ask')
      if (result.continue.kind === 'ask') expect(result.continue.actions.length).toBeGreaterThan(0)
    })
  }

  it('each is parked in or on the way into a Summit, as the README says', () => {
    for (const file of files) {
      const { result } = loadGame(readFileSync(join(DIR, file), 'utf8'), registry)
      const types = result.continue.kind === 'ask' ? result.continue.actions.map((a) => a.type) : []
      expect(types.some((t) => t.startsWith('campaign/summit-')), file).toBe(true)
    }
  })
})
