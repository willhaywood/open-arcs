/**
 * The campaign's card art is where the screen looks for it, and the deploy leaves it there.
 *
 * Two lists have to agree and nothing local makes them: `campaign-art.ts` names the Fate Set and
 * Empire cards the screen draws, and the deploy workflow deletes campaign art by pattern to keep
 * the site small. A card on one list and not the other is a broken image on the deployed site
 * that works on every developer's machine. So the workflow's own commands are read and applied
 * here, to the real art folder, and what survives must be exactly what the screen asks for.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

import { campaignArtFiles, fateCardArt, isFateCard } from '../src/campaign-art.js'
import { courtArt } from '../src/court-slot.js'
import { cardArt } from '../src/components/LeaderCardReader.js'

const ROOT = join(import.meta.dirname, '..', '..', '..')
const ART = join(ROOT, 'assets', 'images')

/** A shell glob as find and rm read it: `*`, `?` and bracket sets. */
function glob(pattern: string): RegExp {
  const body = pattern
    .replace(/[.+^${}()|\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/\?/g, '.')
  return new RegExp(`^${body}$`)
}

interface Trim {
  /** Top-level names an `rm -rf` removes whole. */
  removed: RegExp[]
  /** `find <roots> -type f ! -name ... -delete`: the roots swept, and what each sweep keeps. */
  sweeps: { roots: RegExp[]; keep: RegExp[] }[]
}

/** The trim steps of the deploy workflow. There is one a job, and they must not differ. */
function trims(): Trim[] {
  const yml = readFileSync(join(ROOT, '.github', 'workflows', 'deploy.yml'), 'utf8')
  const steps = yml.split('- name: Trim campaign art from the deploy').slice(1)
  return steps.map((step) => {
    const lines = step.split('\n').map((l) => l.trim())
    const removed = lines
      .filter((l) => l.startsWith('rm -rf '))
      .flatMap((l) => l.slice('rm -rf '.length).split(/\s+/).map(glob))
    const sweeps = lines
      .filter((l) => l.startsWith('find ') && l.includes('-type f') && l.endsWith('-delete'))
      .map((l) => ({
        roots: l.slice('find '.length, l.indexOf(' -type f')).split(/\s+/).map(glob),
        keep: [...l.matchAll(/! -name '([^']+)'/g)].map((m) => glob(m[1]!)),
      }))
    return { removed, sweeps }
  })
}

/** Whether a file under the art folder is still there after a trim. */
function survives(trim: Trim, file: string): boolean {
  const [top, ...rest] = file.split('/')
  const name = rest.at(-1) ?? top!
  if (trim.removed.some((r) => r.test(top!))) return false
  for (const sweep of trim.sweeps) {
    if (sweep.roots.some((r) => r.test(top!)) && !sweep.keep.some((k) => k.test(name))) return false
  }
  return true
}

/** Every art file in the folders the trim sweeps. */
function campaignFolders(): string[] {
  return readdirSync(ART)
    .filter((d) => /^(f\d\d|fate|empire)$/.test(d) && statSync(join(ART, d)).isDirectory())
    .flatMap((d) => readdirSync(join(ART, d)).map((f) => `${d}/${f}`))
}

describe('campaign art', () => {
  it('every card the screen can ask for is in the art folder', () => {
    const asked = campaignArtFiles()
    expect(asked.length).toBeGreaterThan(12)
    expect(new Set(asked).size).toBe(asked.length)
    for (const file of asked) expect(existsSync(join(ART, file)), file).toBe(true)
  })

  it('the deploy keeps exactly the cards the screen asks for, in both of its jobs', () => {
    const found = trims()
    expect(found).toHaveLength(2)
    const asked = [...campaignArtFiles()].sort()
    for (const trim of found) {
      expect(trim.sweeps.length).toBeGreaterThan(0)
      const kept = campaignFolders().filter((f) => survives(trim, f)).sort()
      expect(kept).toEqual(asked)
    }
  })

  it('a Fate Set\'s card is drawn from its set, whatever kind of card it is', () => {
    expect(isFateCard('f01-02')).toBe(true)
    expect(isFateCard('lore10')).toBe(false)
    expect(isFateCard('bc02')).toBe(false)
    expect(fateCardArt('bc02')).toBeUndefined()
    // Imperial Authority is a lore card and Dealmakers a Guild card: same folder for both.
    expect(fateCardArt('f01-02')).toMatch(/game-assets\/f01\/f01-02\.webp$/)
    expect(cardArt('f01-02', 'lore')).toMatch(/game-assets\/f01\/f01-02\.webp$/)
    expect(courtArt('f01-02')).toMatch(/game-assets\/f01\/f01-02\.webp$/)
    expect(courtArt('f01-03')).toMatch(/game-assets\/f01\/f01-03\.webp$/)
    // And the base game's cards are where they were.
    expect(cardArt('lore10', 'lore')).toMatch(/game-assets\/lore\/lore10\.webp$/)
    expect(cardArt('leader01', 'leader')).toMatch(/game-assets\/leader\/leader01\.webp$/)
  })
})
