/**
 * The campaign as a bot sees it.
 *
 * A bot is given an `ObservedState` and never the game (`observe` in the engine). What the campaign
 * keeps in its own state reaches it through the `seenBy` hook, which this file answers: all of it
 * is on the table for everyone but the secrets below, which are taken out for the players who may
 * not know them.
 *
 *   - **The Portal's planet**, known to the player who hid it (`pathfinder.ts`).
 *   - **The colors of the Conspiracies**, known to the Conspirator (`conspirator.ts`).
 *   - **The faces of the Rumors**, known to the Pirate, and to a Rival at one with their agent on
 *     it or that is face up (`rumors.ts`).
 *   - **The Fate cards held while fates are chosen**, known to their holder (`fates.ts`,
 *     `choose-fate.ts`).
 *
 * One secret is no part of this state: which Golem a sleeping one is, which its token's id gives
 * away. No bot reads it.
 */

import { CardLocation, emptyTracker, nextInt, place, registerAll, rng, shuffle } from '@arcs/engine'
import type { FactionId, GameState, ObservedState } from '@arcs/engine'

import { havenOf, seesRumor } from '../rumors.js'
import { CAMPAIGN_MODULE, campaignState, withCampaignState } from '../state.js'
import type { CampaignState, Rumor } from '../state.js'
import { portalPlanets } from './leanings.js'

/** What stands for the color of a Conspiracy a player may not know. It is nobody's. */
const UNKNOWN = 'unknown' as FactionId

const own = <T>(cards: Readonly<Partial<Record<FactionId, T>>>, faction: FactionId): Readonly<Partial<Record<FactionId, T>>> => {
  const mine = cards[faction]
  return mine === undefined ? {} : { [faction]: mine }
}

/** For the `seenBy` hook. */
export function seenBy(state: GameState, faction: FactionId): GameState['ext'] {
  const c = campaignState(state)
  const seen: Partial<Record<keyof CampaignState, unknown>> = {
    fateDraw: own(c.fateDraw, faction),
    nextFateDraw: own(c.nextFateDraw, faction),
  }
  if (c.portal !== undefined && c.portal.chooser !== faction) seen.portal = { ...c.portal, planet: undefined }
  if (c.conspiracies !== undefined && c.fates[faction] !== 'conspirator') {
    const { supply, placed } = c.conspiracies
    seen.conspiracies = {
      ...c.conspiracies,
      supply: supply.map(() => UNKNOWN),
      placed: placed.map((p) => ({ ...p, color: UNKNOWN })),
    }
  }
  if (c.rumors !== undefined && c.fates[faction] !== 'pirate') {
    seen.rumors = {
      ...c.rumors,
      placing: undefined,
      // Whoever reads a face asks `seesRumor` first, so the one given here says nothing.
      placed: c.rumors.placed.map((r) => (seesRumor(state, faction, r) ? r : { ...r, face: 'false' })),
    }
  }
  return { ...state.ext, [CAMPAIGN_MODULE]: { ...c, ...seen } }
}

/** Which faces the Rumors may have, going by the ones `faction` may look at. */
function rumorsCouldBe(state: GameState, faction: FactionId): readonly (readonly Rumor[])[] {
  const { rumors } = campaignState(state)
  if (rumors === undefined) return []
  const { placed } = rumors
  return placed.flatMap((cluster) =>
    placed.flatMap((symbol) => {
      if (cluster === symbol) return []
      const faces = placed.map((r): Rumor => ({ ...r, face: r === cluster ? 'cluster' : r === symbol ? 'symbol' : 'false' }))
      const fits = placed.every((r, i) => !seesRumor(state, faction, r) || r.face === faces[i]!.face)
      return fits && havenOf(state, faces) !== undefined ? [faces] : []
    }),
  )
}

/**
 * For the `dealSecrets` hook: the game with each secret `faction` may not know dealt from what it
 * could be. A choice is weighed by playing it out, and a guess at the Haven played out on the game
 * itself would show which guess is right.
 *
 * Nothing here may turn on the truth. So each is picked by number from a list that is the same
 * whatever the secret is, and the numbers come from how long the game has run.
 */
export function dealSecrets(state: GameState, faction: FactionId): GameState {
  const { fates, portal, conspiracies, rumors } = campaignState(state)
  let dice = rng((state.journal.length + 1) * 0x9e3779b1)
  const pick = <T>(from: readonly T[]): T | undefined => {
    if (from.length === 0) return undefined
    const [at, next] = nextInt(dice, from.length)
    dice = next
    return from[at]
  }
  const dealt: { -readonly [K in keyof CampaignState]?: CampaignState[K] } = {}
  if (portal !== undefined && portal.planet !== undefined && !portal.found && portal.chooser !== faction) {
    dealt.portal = { ...portal, planet: pick(portalPlanets(state)) ?? portal.planet }
  }
  if (conspiracies !== undefined && fates[faction] !== 'conspirator') {
    const { supply, placed } = conspiracies
    const [colors] = shuffle(dice, [...supply, ...placed.map((p) => p.color)].sort())
    dealt.conspiracies = {
      ...conspiracies,
      placed: placed.map((p, i) => ({ ...p, color: colors[i]! })),
      supply: colors.slice(placed.length).sort(),
    }
  }
  if (rumors !== undefined && fates[faction] !== 'pirate') {
    dealt.rumors = { ...rumors, placed: pick(rumorsCouldBe(state, faction)) ?? rumors.placed }
  }
  return Object.keys(dealt).length === 0 ? state : withCampaignState(state, dealt)
}

/**
 * The table as a bot sees it, in the shape the campaign's rules read: what `observed` gives, with
 * the bot's own hand the only cards in it. The objectives and the grand ambitions are read from it.
 *
 * What a bot may not know is not there to be read: no rival's hand, no deck, and no dice to come.
 */
export function tableSeen(observed: ObservedState): GameState {
  const { mode, self, hand } = observed
  if (mode === undefined) throw new Error('the campaign bot was asked about a game that is not a campaign')
  return {
    ...(observed as unknown as GameState),
    ...mode,
    cards: place(registerAll(emptyTracker(), observed.factions.map(CardLocation.hand)), hand, CardLocation.hand(self)),
    unusedLore: [],
    leadersAndLore: undefined,
    draft: undefined,
    beforePurchase: undefined,
    rng: rng(0),
    journal: [],
  }
}
