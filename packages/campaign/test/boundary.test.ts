/**
 * The engine does not know the campaign exists.
 *
 * The package boundary is what keeps campaign rules out of the base game (docs/23 section 3), and
 * a boundary nobody checks erodes one convenient import at a time. Two things are checked here,
 * both by reading the engine's files rather than by trusting its behavior:
 *
 *   - the engine declares no dependency, and no engine source imports this package;
 *   - no engine source names a campaign action or the campaign module, which is what an
 *     `if campaign` in a base rule would have to do.
 *
 * Reads files, so it needs Node's types and is excluded from the package's tsconfig, the same way
 * the engine excludes `saves-replay.test.ts`. It still runs under vitest.
 */

import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const ENGINE = join(dirname(fileURLToPath(import.meta.url)), '../../engine')

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sources(path)
    return entry.name.endsWith('.ts') ? [path] : []
  })
}

describe('the engine does not depend on the campaign', () => {
  const files = sources(join(ENGINE, 'src'))

  it('finds the engine sources', () => {
    // A wrong path would make every check below pass on an empty list.
    expect(files.length).toBeGreaterThan(40)
    expect(files.some((f) => f.endsWith('rules/battle.ts'))).toBe(true)
  })

  it('declares no dependencies', () => {
    const manifest = JSON.parse(readFileSync(join(ENGINE, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
    }
    expect(manifest.dependencies ?? {}).toEqual({})
  })

  it('imports nothing from @arcs/campaign', () => {
    const importing = files.filter((f) => readFileSync(f, 'utf8').includes('@arcs/campaign'))
    expect(importing).toEqual([])
  })

  it('names no campaign action and no campaign module', () => {
    // 'campaign/...' is an action type; 'campaign' in quotes is the module id.
    const naming = files.filter((f) => /['"`]campaign(\/[\w-]*)?['"`]/.test(readFileSync(f, 'utf8')))
    expect(naming).toEqual([])
  })
})
