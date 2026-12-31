/**
 * Where the campaign's own cards are drawn from.
 *
 * The base game's cards sit in a folder a kind (`court/`, `lore/`, `leader/`), and every reader
 * builds its path from the kind. The campaign's do not: a Fate Set's cards are numbered within
 * the set whatever their kind (`f01-02` is a lore card, `f01-03` a Guild card), and the Empire's
 * aid cards are numbered as one deck. So the paths are stated once, here, and the readers ask.
 *
 * Every path this module can return is listed by `campaignArtFiles`, which the deploy's art trim is
 * checked against (`test/campaign-art.test.ts`): a card the screen draws and the deploy deleted
 * is a broken image nobody sees locally.
 */

import {
  ACT_TWO_FATES,
  AUTHORITY,
  DOCTRINE_CARD,
  ECONOMY,
  FATE,
  FATES,
  FATE_SETS,
  actDrawnFor,
  governsWithAuthority,
  isBuilt,
  objectiveCard,
  resolutionCard,
} from '@arcs/campaign'
import type { Act, FateActInfo, FateId, Policy } from '@arcs/campaign'
import { FAITHFUL_CARDS } from '@arcs/engine'
import type { FaithfulSide, GameState } from '@arcs/engine'

import { asset } from './assets.js'

const FATE_CARD = /^f(\d\d)-/

/** Whether a card id is a Fate Set's card rather than a base or Court card. */
export function isFateCard(id: string): boolean {
  return FATE_CARD.test(id)
}

/** A Fate Set's card, from its set's folder. Undefined for any other card. */
export function fateCardArt(id: string): string | undefined {
  const set = FATE_CARD.exec(id)?.[1]
  return set === undefined ? undefined : asset(`game-assets/f${set}/${id}.webp`)
}

const two = (n: number): string => String(n).padStart(2, '0')

/**
 * A fate's own faces for an act: the Fate card, the two sides of its objective card, and the
 * Resolution card it resolves as the act ends, which Act III has none of. The objective card is the
 * first of the set in the act the fate is drawn for, and one further on in an act it is kept for.
 * With no act given, the act it is drawn for.
 */
export function fateArt(
  fate: FateId,
  act: Act = 1,
): { card: string; setup: string; objective: string; resolution: string | undefined } {
  const set = two(FATE[fate].set)
  const card = `f${set}/f${set}-${two(objectiveCard(fate, act))}`
  const drawn = actDrawnFor(fate)
  const resolution = resolutionCard(fate, act < drawn ? drawn : act)
  return {
    card: asset(`game-assets/fate/fate${set}.webp`),
    setup: asset(`game-assets/${card}a.webp`),
    objective: asset(`game-assets/${card}b.webp`),
    resolution: resolution === undefined ? undefined : fateCardArt(resolution),
  }
}

/**
 * One of the Believer's nine Faithful action cards, by its number. They are in its Fate Set,
 * numbered from the 9 down: the 9 is `f08-04` and the 1 is `f08-12`.
 */
export function faithfulArt(strength: number): string {
  return asset(`game-assets/f08/${faithfulFile(strength)}`)
}

/** The kept Believer's Doctrine card, by the side that is up. */
export function doctrineArt(side: FaithfulSide): string {
  return fateCardArt(DOCTRINE_CARD[side])!
}

const faithfulFile = (strength: number): string => `f08-${two(13 - strength)}.webp`

/** One of the Empire's aid cards, by its number. */
export function empireArt(id: string): string {
  return asset(`game-assets/empire/${id}.webp`)
}

/** The three Govern the Imperial Reach cards. The one on top is the Imperial Policy. */
export const POLICY_ART: Readonly<Record<Policy, string>> = { war: 'aid03', peace: 'aid04', escalation: 'aid05' }

/**
 * The three cards the Policy is read from now, by name: a Steward kept for Act III replaces them.
 */
export const policyCards = (state: GameState): string =>
  governsWithAuthority(state) ? 'Govern with Authority' : 'Govern the Imperial Reach'

/** And the one of them for a Policy. */
export const policyArt = (state: GameState, policy: Policy): string =>
  governsWithAuthority(state) ? fateCardArt(AUTHORITY[policy])! : empireArt(POLICY_ART[policy])

/** The three law cards every regent plays under, in the order they are numbered. */
export const LAW_CARDS: readonly { id: string; name: string }[] = [
  { id: 'aid14', name: 'Imperial Control & Command' },
  { id: 'aid15', name: 'Imperial Movement' },
  { id: 'aid16', name: 'Imperial Truce' },
]

/**
 * The title card, which has a side for each standing. There is one a player and they differ only
 * in their number, so the first stands for all four.
 */
export const TITLE_ART = { regent: 'aid06a', outlaw: 'aid06b' } as const

/** The edict that is in force only at two players. */
export const ENVOYS_ART = 'aid02'

/** The Imperial Council's two faces. */
export const COUNCIL_ART = { session: 'aid01a', decided: 'aid01b' } as const

/**
 * The campaign's printing of each Guild card its Court shares with the base game.
 *
 * The campaign deals these ten under the base ids their rules are written under
 * (`CAMPAIGN_GUILDS`), and the two printings say the same thing. They are not the same card to
 * look at: each is marked with the deck it belongs to, so a campaign game draws the campaign's.
 * Both printings are in the court folder, which the deploy does not trim.
 */
export const GUILD_PRINTING: Readonly<Record<string, string>> = {
  bc02: 'cc01', // Mining Interest
  bc05: 'cc02', // Construction Union
  bc08: 'cc03', // Gatekeepers
  bc09: 'cc04', // Shipping Interest
  bc13: 'cc05', // Skirmishers
  bc11: 'cc06', // Arms Union
  bc16: 'cc07', // Lattice Spies
  bc20: 'cc08', // Silver-Tongues
  bc22: 'cc09', // Sworn Guardians
  bc23: 'cc10', // Elder Broker
}

/**
 * Every campaign art file the screen can ask for, as paths under `assets/images`.
 *
 * A list rather than a pattern, because the deploy deletes by pattern and what has to be proved
 * is that the two agree.
 */
export function campaignArtFiles(): string[] {
  // Each fate built for the act it is drawn for: the "A" fates, and the "B" and "C" fates built so
  // far.
  const finals = FATE_SETS.C.filter((fate) => isBuilt(fate, 3))
  const built = [...FATES, ...ACT_TWO_FATES.filter((fate) => isBuilt(fate, 2)), ...finals]
  const fates = built.flatMap((fate) => {
    const { kept, last } = FATE[fate]
    const set = two(FATE[fate].set)
    const objective = (card: number): string[] => ['a', 'b'].map((side) => `f${set}/f${set}-${two(card)}${side}.webp`)
    const cards = (info: FateActInfo): string[] =>
      [
        ...info.cards,
        ...[info.abilities, info.laws, info.titles, info.edicts, info.summits, info.shared, info.gained, info.toCourt].flatMap(
          (named) => named?.map(({ id }) => id) ?? [],
        ),
      ].map((id) => `f${set}/${id}.webp`)
    return [
      `fate/fate${set}.webp`,
      ...objective(1),
      ...cards(FATE[fate]),
      // The Believer's Faithful action cards, which are drawn wherever an action card is.
      ...(fate === 'believer' ? FAITHFUL_CARDS.map((c) => `f${set}/${faithfulFile(c.strength)}`) : []),
      // An "A" fate built for a player who keeps it: its Act II objective card, and that act's cards.
      ...(kept === undefined ? [] : [...objective(objectiveCard(fate, 2)), ...cards(kept)]),
      // And that act's cards for one kept into Act III. Its objective card is among those below.
      ...(last === undefined ? [] : cards(last)),
      // And the kept Believer's Doctrine card, both sides.
      ...(fate === 'believer' ? Object.values(DOCTRINE_CARD).map((id) => `f${set}/${id}.webp`) : []),
      // And the kept Magnate's Economy card, both sides.
      ...(fate === 'magnate' ? Object.values(ECONOMY).map(({ id }) => `f${set}/${id}.webp`) : []),
    ]
  })
  // The choice of a fate for Act III reads any fate by its Act III objective card, built or not
  // (`AskModal`): the "C" fates with their Fate cards, and the sixteen others, which may be kept.
  // Those built are listed above.
  const actThree = [...FATE_SETS.C.filter((fate) => !isBuilt(fate, 3)), ...FATES, ...ACT_TWO_FATES].flatMap((fate) => {
    const set = two(FATE[fate].set)
    const card = `f${set}/f${set}-${two(objectiveCard(fate, 3))}`
    return [...(objectiveCard(fate, 3) === 1 ? [`fate/fate${set}.webp`] : []), `${card}a.webp`, `${card}b.webp`]
  })
  // The fate reader has every act of a fate, with the Resolution card that ends each of the first two.
  const resolutions = [...FATES, ...ACT_TWO_FATES].flatMap((fate) =>
    ([1, 2] as const).flatMap((act) => {
      const id = resolutionCard(fate, act)
      return id === undefined ? [] : [`f${two(FATE[fate].set)}/${id}.webp`]
    }),
  )
  const empire = [
    ...Object.values(COUNCIL_ART),
    ENVOYS_ART,
    ...Object.values(POLICY_ART),
    ...Object.values(TITLE_ART),
    ...LAW_CARDS.map((l) => l.id),
  ].map((id) => `empire/${id}.webp`)
  // Once each: the Founder's Unions may go into the Court after either act, and its Armistices in
  // either.
  return [...new Set([...fates, ...actThree, ...resolutions, ...empire])]
}
