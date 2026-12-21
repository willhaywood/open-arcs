/**
 * Whether a player's name is one the table should not have to read (docs/17 section 7b).
 *
 * A word list, by way of `obscenity`, which sees through the usual disguises: "sh1t", "fuuuck",
 * letters borrowed from another alphabet. It is this package's one runtime dependency, because a
 * list worth having is a list somebody maintains. English only, and only a first line: a table can
 * always find a rude thing to say that no list has.
 *
 * Run in `api.ts`, so a modified client cannot skip it. The client does not import it, and says
 * nothing about a name in a local game, which only the people in the room see.
 */

import { DataSet, RegExpMatcher, englishDataset, englishRecommendedTransformers, parseRawPattern } from 'obscenity'

/**
 * Hate terms the library's list leaves out. `|` is a word's edge: whole words where the letters
 * turn up inside innocent ones ("Raccoon", "Pakistan", "Nazim").
 */
const ALSO_REFUSED = ['hitler', '|nazi[s]|', '|spic[s]|', '|gook[s]|', '|coon[s]|', '|paki[s]|', 'wetback']

/** Real names the library's list catches, wherever they stand in what a player types. */
const NAMES_WITHIN = ['analise', 'cummings', 'dickson']

/** And one that is a name by itself and an insult in company, so only by itself. */
const NAMES_ALONE = ['dick']

const matcher = new RegExpMatcher({
  ...ALSO_REFUSED.reduce(
    (words, pattern) => words.addPhrase((phrase) => phrase.addPattern(parseRawPattern(pattern))),
    new DataSet<{ originalWord: string }>().addAll(englishDataset),
  )
    .addPhrase((phrase) => NAMES_WITHIN.reduce((p, name) => p.addWhitelistedTerm(name), phrase))
    .build(),
  ...englishRecommendedTransformers,
})

/** Letters spelled out one at a time, "f u c k" or "f.u.c.k", which the list reads as words. */
const SPELLED_OUT = /(?<![\p{L}\p{N}])([\p{L}\p{N}])[^\p{L}\p{N}]+(?=[\p{L}\p{N}](?![\p{L}\p{N}]))/gu

export function isOffensive(name: string): boolean {
  if (NAMES_ALONE.includes(name.toLowerCase())) return false
  // NFKC turns the styled alphabets, bold and script and full width, back into letters.
  const plain = name.normalize('NFKC')
  return matcher.hasMatch(plain) || matcher.hasMatch(plain.replace(SPELLED_OUT, '$1'))
}
