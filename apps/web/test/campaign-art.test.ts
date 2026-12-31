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
import { ACT_TWO_FATES, FATES, resolutionCard } from '@arcs/campaign'
import { describe, expect, it } from 'vitest'

import { GUILD_PRINTING, campaignArtFiles, fateCardArt, isFateCard } from '../src/campaign-art.js'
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
    // A fate drawn for Act II is on the list once it is built: the Pathfinder's, the Hegemon's, the
    // Planet Breaker's, the Pirate's, the Blight Speaker's, the Pacifist's, the Peacekeeper's and
    // the Warden's, which is all of them.
    expect(asked.filter((f) => /^(fate\/fate|f)(09|1[0-6])/.test(f))).toEqual([
      'fate/fate09.webp',
      'f09/f09-01a.webp',
      'f09/f09-01b.webp',
      'f09/f09-02.webp',
      'f09/f09-03.webp',
      // And what its Act II Resolution card and its Act III setup bring.
      ...['05', '06', '08', '09', '10', '11'].map((n) => `f09/f09-${n}.webp`),
      'fate/fate10.webp',
      'f10/f10-01a.webp',
      'f10/f10-01b.webp',
      'f10/f10-04.webp',
      'f10/f10-02.webp',
      'f10/f10-03.webp',
      // And what its Act II Resolution card and its Act III setup bring.
      ...['06', '07', '08', '09', '10', '12'].map((n) => `f10/f10-${n}.webp`),
      'fate/fate11.webp',
      'f11/f11-01a.webp',
      'f11/f11-01b.webp',
      'f11/f11-02.webp',
      'f11/f11-03a.webp',
      'f11/f11-03b.webp',
      'f11/f11-04.webp',
      'f11/f11-05.webp',
      'f11/f11-06.webp',
      'f11/f11-07.webp',
      'f11/f11-08.webp',
      'f11/f11-09.webp',
      'f11/f11-11.webp',
      'fate/fate12.webp',
      'f12/f12-01a.webp',
      'f12/f12-01b.webp',
      'f12/f12-02.webp',
      'f12/f12-03.webp',
      // And what its Act II Resolution card and its Act III setup bring.
      ...['05', '06', '07', '11', '12', '09', '10'].map((n) => `f12/f12-${n}.webp`),
      'fate/fate13.webp',
      'f13/f13-01a.webp',
      'f13/f13-01b.webp',
      'f13/f13-02.webp',
      // And what its Act II Resolution card and its Act III setup bring.
      ...['04', '05', '06', '07', '08', '09', '10', '11', '13'].map((n) => `f13/f13-${n}.webp`),
      'fate/fate14.webp',
      'f14/f14-01a.webp',
      'f14/f14-01b.webp',
      'f14/f14-03.webp',
      'f14/f14-02.webp',
      ...['05', '06', '07', '09', '12', '11'].map((n) => `f14/f14-${n}.webp`),
      'fate/fate15.webp',
      'f15/f15-01a.webp',
      'f15/f15-01b.webp',
      'f15/f15-02.webp',
      'f15/f15-03.webp',
      ...['05', '06', '08', '09', '10', '11'].map((n) => `f15/f15-${n}.webp`),
      'fate/fate16.webp',
      'f16/f16-01a.webp',
      'f16/f16-01b.webp',
      'f16/f16-02.webp',
      'f16/f16-09.webp',
      'f16/f16-10.webp',
      'f16/f16-03.webp',
      'f16/f16-04.webp',
      'f16/f16-05.webp',
      'f16/f16-06.webp',
      'f16/f16-07.webp',
      'f16/f16-08.webp',
      ...['12', '13', '14', '15', '16', '18', '19'].map((n) => `f16/f16-${n}.webp`),
      // Their Act III objective cards, which the choice after Act II reads.
      ...['f09/f09-07', 'f10/f10-11', 'f11/f11-12', 'f12/f12-08', 'f13/f13-12', 'f14/f14-08', 'f15/f15-07', 'f16/f16-17'].flatMap(
        (card) => [`${card}a.webp`, `${card}b.webp`],
      ),
      // And the Resolution card each resolves as Act II ends, which the reader has.
      ...['f09/f09-04', 'f10/f10-05', 'f11/f11-10', 'f12/f12-04', 'f13/f13-03', 'f14/f14-04', 'f15/f15-04', 'f16/f16-11'].map(
        (card) => `${card}.webp`,
      ),
    ])
    // An "A" fate built for a player who keeps it has its Act II objective card and that act's
    // cards too: the Admiral's, below its Act I set, with what its Act II Resolution card brings.
    // Then its Act III law, and its Act III objective card.
    const resolutions = [...FATES, ...ACT_TWO_FATES].flatMap((fate) => ([1, 2] as const).map((act) => resolutionCard(fate, act)))
    const besides = asked.filter((f) => !resolutions.some((id) => id !== undefined && f.endsWith(`/${id}.webp`)))
    expect(asked.length - besides.length).toBe(2 * FATES.length + ACT_TWO_FATES.length)
    expect(besides.filter((f) => /^f07\//.test(f)).slice(-10)).toEqual([
      'f07/f07-12a.webp',
      'f07/f07-12b.webp',
      'f07/f07-13.webp',
      'f07/f07-17.webp',
      'f07/f07-18.webp',
      'f07/f07-15.webp',
      'f07/f07-16.webp',
      'f07/f07-20.webp',
      'f07/f07-19a.webp',
      'f07/f07-19b.webp',
    ])
    expect(asked.filter((f) => /^f0\d\/f0\d-(12|15|20)[ab]\.webp$/.test(f))).toEqual([
      'f01/f01-12a.webp',
      'f01/f01-12b.webp',
      'f02/f02-12a.webp',
      'f02/f02-12b.webp',
      'f03/f03-12a.webp',
      'f03/f03-12b.webp',
      'f04/f04-12a.webp',
      'f04/f04-12b.webp',
      'f05/f05-12a.webp',
      'f05/f05-12b.webp',
      'f06/f06-15a.webp',
      'f06/f06-15b.webp',
      'f07/f07-12a.webp',
      'f07/f07-12b.webp',
      'f08/f08-20a.webp',
      'f08/f08-20b.webp',
      // The Caretaker's Act III card has the number the Believer's Act II card has.
      'f05/f05-20a.webp',
      'f05/f05-20b.webp',
    ])
    // The Advocate's: what its Act II Resolution card brings, then its Act III lore and law.
    expect(besides.filter((f) => /^f04\//.test(f)).slice(-11)).toEqual([
      ...['f04-16', 'f04-17', 'f04-18', 'f04-19', 'f04-20', 'f04-21', 'f04-22'].map((id) => `f04/${id}.webp`),
      ...['f04-24', 'f04-25', 'f04-23a', 'f04-23b'].map((id) => `f04/${id}.webp`),
    ])
    const kept = ['f01/f01-13', 'f04/f04-13', 'f04/f04-14', 'f05/f05-13', 'f05/f05-14', 'f06/f06-16', 'f06/f06-17']
    // The Believer's: Set Doctrine, both sides of the Doctrine card, and Doctrinal Faith.
    kept.push('f08/f08-21', 'f08/f08-22a', 'f08/f08-22b', 'f08/f08-23')
    // The Magnate's: the five Monopolies, Gain Monopolies, Monopoly Consent and War Profiteering.
    kept.push(...[13, 14, 15, 16, 17, 18, 19, 20].map((n) => `f03/f03-${n}`))
    // And for Act III Prospectors, the two Extortions, both sides of the Economy and its law.
    kept.push(...['22', '23', '24', '26a', '26b', '27'].map((n) => `f03/f03-${n}`))
    // The Founder's: its two laws, two titles (the four Members' are alike, so one), Call for
    // Armistice and the two Armistices.
    kept.push(...[13, 14, 15, 16, 17, 18, 22].map((n) => `f02/f02-${n}`))
    // The Caretaker's three Golem Worships, and for Act III Golems Sate Their Appetite.
    kept.push(...['17', '18', '19', '20a', '20b', '21'].map((n) => `f05/f05-${n}`))
    // And for Act III Spirit of Freedom, Mass Call for Armistice and Freedom Fighters.
    kept.push(...['24', '25a', '25b', '26', '27'].map((n) => `f02/f02-${n}`))
    for (const card of kept.map((f) => `${f}.webp`)) {
      expect(asked).toContain(card)
    }
    // The choice after Act II reads any fate by its Act III objective card. Of the sets of the
    // fates drawn for Act III, that and the Fate card are all that is drawn until the fate is
    // built.
    const built: Record<number, readonly string[]> = {
      17: ['f17/f17-02.webp', 'f17/f17-03.webp'],
      18: ['f18/f18-02.webp', 'f18/f18-03.webp', 'f18/f18-04.webp', 'f18/f18-05.webp'],
      24: ['f24/f24-02.webp', 'f24/f24-03.webp', 'f24/f24-04.webp', 'f24/f24-05.webp'],
      19: ['f19/f19-02.webp', 'f19/f19-03.webp', 'f19/f19-04.webp'],
      20: ['f20/f20-02.webp', 'f20/f20-03.webp', 'f20/f20-04.webp'],
      21: ['f21/f21-02.webp', 'f21/f21-03.webp', 'f21/f21-04.webp'],
      22: ['f22/f22-02.webp', 'f22/f22-03.webp', 'f22/f22-04.webp', 'f22/f22-05.webp', 'f22/f22-06.webp'],
      23: ['f23/f23-02.webp', 'f23/f23-03.webp', 'f23/f23-04.webp', 'f23/f23-05.webp'],
    }
    expect(asked.filter((f) => /^(fate\/fate|f)(1[7-9]|2\d)/.test(f)).sort()).toEqual(
      [17, 18, 19, 20, 21, 22, 23, 24]
        .flatMap((n) => [`fate/fate${n}.webp`, `f${n}/f${n}-01a.webp`, `f${n}/f${n}-01b.webp`, ...(built[n] ?? [])])
        .sort(),
    )
    for (const card of ['f01/f01-22', 'f08/f08-29', 'f09/f09-07', 'f16/f16-17']) {
      expect(asked).toContain(`${card}a.webp`)
      expect(asked).toContain(`${card}b.webp`)
    }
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
    // Whatever the game: a fate's card has one printing, so the game is never asked.
    const anyGame = { ext: {}, ruleChain: [] }
    expect(courtArt('f01-02', anyGame)).toMatch(/game-assets\/f01\/f01-02\.webp$/)
    expect(courtArt('f01-03', anyGame)).toMatch(/game-assets\/f01\/f01-03\.webp$/)
    // And the base game's cards are where they were.
    expect(cardArt('lore10', 'lore')).toMatch(/game-assets\/lore\/lore10\.webp$/)
    expect(cardArt('leader01', 'leader')).toMatch(/game-assets\/leader\/leader01\.webp$/)
  })

  it('the campaign\'s printing of the Guild cards is in the court folder, and the deploy leaves it there', () => {
    const files = Object.values(GUILD_PRINTING).map((id) => `court/${id}.webp`)
    expect(files).toHaveLength(10)
    expect(new Set(files).size).toBe(10)
    for (const file of files) {
      expect(existsSync(join(ART, file)), file).toBe(true)
      for (const trim of trims()) expect(survives(trim, file), file).toBe(true)
    }
  })

  it('only `courtArt` builds a Court card\'s path, so no reader can draw the wrong printing', () => {
    /*
     * Two dialogs built the path themselves and so drew the base printing in a campaign game. The
     * compiler cannot see a path in a template string, so the source is read for it.
     */
    const SRC = join(ROOT, 'apps', 'web', 'src')
    const sources = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name)
        return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) ? [path] : []
      })
    // Code and not comments: `assets.ts` gives such a path as its example of what not to write.
    const code = (path: string): string =>
      readFileSync(path, 'utf8')
        .split('\n')
        .filter((line) => !/^\s*(\*|\/\*|\/\/)/.test(line))
        .join('\n')
    const builders = sources(SRC)
      .filter((path) => code(path).includes('game-assets/court/${'))
      .map((path) => path.slice(SRC.length + 1))
    expect(builders).toEqual(['court-slot.ts'])
  })
})
