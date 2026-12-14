/**
 * The Intermission's first step, Resolve Fate (campaign rulebook p28).
 *
 * "Each player resolves the Resolution card in their Fate Set for the current Act": one list of
 * steps if they completed their objective, another if they failed it. A player who failed also
 * loses Power equal to the space their objective marker stands on (p8, p28), below 0 if need be.
 *
 * Act I's Resolution card is the first of the two in each Fate Set (`fNN-04` for the Admiral).
 * Its steps change the Court deck, the rules booklet and what the player holds for Act II, which
 * is not built. So here they are worked out from the table as it stands when the act ends, kept
 * in `CampaignState.resolutions` and logged, and only the Power is taken. The cards they name are
 * named only: what they do is Act II's.
 *
 * The steps are this project's words for each card's, and the cards' text stays the rule.
 */

import { CourtPile, GUILD_OVERSEERS, contentsOf, courtCard, securedCards } from '@arcs/engine'
import type { FactionId, GameState, Resource } from '@arcs/engine'

import { faithfulStack } from './believer.js'
import { golemGate, golemKind, golemName, golemsInPlay } from './caretaker.js'
import type { GolemKind } from './caretaker.js'
import { FATE, fateHeld, objectiveOf } from './fates.js'
import { campaignState, withCampaignState } from './state.js'
import type { FateId, Resolution } from './state.js'

const RESOURCES: readonly Resource[] = ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic']

/** The Advocate's Liaison cards, by the suit each matches. The card names Weapon's "Weapons". */
const LIAISONS: Readonly<Record<Resource, string>> = {
  Material: 'Material Liaisons',
  Fuel: 'Fuel Liaisons',
  Weapon: 'Weapons Liaisons',
  Relic: 'Relic Liaisons',
  Psionic: 'Psionic Liaisons',
}

/** The Caretaker's Unstable cards, by the Golem each matches. */
const UNSTABLE: Readonly<Record<GolemKind, string>> = {
  warrior: 'Unstable Warrior',
  protector: 'Unstable Protector',
  seeker: 'Unstable Seeker',
  harvester: 'Unstable Harvester',
}

const LOYAL_CARDS = 'the 5 Loyal cards (Engineers, Pilots, Marines, Empaths and Keepers)'

/** "a, b and c". */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** The steps of one fate's Act I Resolution card, for a completed or a failed objective. */
function steps(state: GameState, faction: FactionId, fate: FateId, completed: boolean): string[] {
  switch (fate) {
    case 'steward':
      return completed
        ? [
            'add Council Intrigue, Tax Collectors and Hunter Squads to the Court deck',
            'add the Imperial Protectors law to the rules booklet',
            'scrap Empire Falls and the 2 Lesser Regents',
          ]
        : [
            'scrap Council Intrigue, Tax Collectors, Hunter Squads and Imperial Protectors',
            'add Empire Falls and the 2 Lesser Regents to the Court deck',
            'add Dealmakers to the Court deck',
          ]

    case 'founder':
      return completed
        ? [
            'gain Book of Liberation',
            'add the 3 Political Intrigues to the Court deck',
            "set the 2 Construction Unions and 2 Admin Unions aside for the Founder's Act II Resolution card",
          ]
        : [
            'scrap Book of Liberation and the 3 Political Intrigues',
            'add the 2 Construction Unions and 2 Admin Unions to the Court deck',
          ]

    case 'magnate': {
      if (!completed) {
        return ['scrap Elder Broker, Relic Fence and Prison Wardens', 'add the 5 Cartels to the Court deck']
      }
      // Only what is in the discard pile comes back; a step with nothing to move is left out.
      const discard = contentsOf(state.courtCards, CourtPile.discard())
      const back = ['bc02', 'bc09'].filter((id) => discard.includes(id)).map((id) => courtCard(id).name)
      return [
        'add Elder Broker, Relic Fence and Prison Wardens to the Court deck',
        "set the 5 Cartels aside for the Magnate's Act II Resolution card",
        ...(back.length === 0 ? [] : [`return ${list(back)} from the Court discard pile to the Court deck`]),
      ]
    }

    case 'advocate': {
      if (completed) {
        return [
          'add Guild Overseers, the 5 Liaisons and Diplomatic Fiasco to the Court deck',
          'scrap Guild Struggle',
        ]
      }
      // A suit counts where the Advocate holds more of its Guild cards than each rival does. Step 1
      // has already put Guild Overseers back in the Court deck, so it is not counted.
      const count = (f: FactionId, suit: Resource): number =>
        securedCards(state, f).filter((id) => id !== GUILD_OVERSEERS && courtCard(id).suit === suit).length
      const rivals = state.factions.filter((f) => f !== faction)
      const most = RESOURCES.filter((suit) => rivals.every((r) => count(faction, suit) > count(r, suit)))
      const added = most.map((suit) => LIAISONS[suit])
      const scrapped = RESOURCES.filter((suit) => !most.includes(suit)).map((suit) => LIAISONS[suit])
      return [
        'add Guild Overseers to the Court deck',
        added.length === 0
          ? 'scrap the 5 Liaisons, holding the most Guild cards of no suit'
          : `add ${list(added)} to the Court deck${scrapped.length === 0 ? '' : ` and scrap ${list(scrapped)}`}`,
        'scrap Diplomatic Fiasco',
        'add Guild Struggle to the Court deck',
      ]
    }

    case 'caretaker': {
      const onMap = golemsInPlay(state).filter((g) => golemGate(state, g) !== undefined)
      const named = onMap.length === 0 ? undefined : list(onMap.map(golemName))
      if (completed) {
        return [
          'scrap Golem Beacon',
          named === undefined ? 'no Golem was on the map for the Golem Hearth' : `place ${named} from the map onto the Golem Hearth`,
          `add ${state.factions.length} lore cards, 1 per player, at random from the lore deck to the Court deck`,
          'add the 4 Unstable cards to the Court deck',
        ]
      }
      // The Golems on the map are scrapped first; the ones left are those still in play.
      const kept = golemsInPlay(state).filter((g) => golemGate(state, g) === undefined).map(golemKind)
      const added = kept.map((k) => UNSTABLE[k])
      return [
        'scrap Golem Beacon',
        'add Stone-Speakers to the Court deck',
        named === undefined ? 'no Golem was on the map to scrap' : `scrap ${named} from the map`,
        added.length === 0
          ? 'scrap the 4 Unstable cards, with no Golem still in play'
          : `add ${list(added)} to the Court deck${added.length === 4 ? '' : ' and scrap the other Unstable cards'}`,
      ]
    }

    case 'partisan': {
      if (completed) {
        return [
          `add ${LOYAL_CARDS} to the Court deck`,
          'gain Galactic Bards',
          'scrap Spacing Union, Arms Union and the 2 Outrage Spreads',
        ]
      }
      const outrage = state.outraged[faction] ?? []
      return [
        `scrap ${LOYAL_CARDS}`,
        'add Galactic Bards, Spacing Union, Arms Union and the 2 Outrage Spreads to the Court deck',
        `scrap Partisan Seizing and clear their Outrage${outrage.length === 0 ? ', of which they had none' : ` (${list(outrage)})`}`,
      ]
    }

    case 'admiral':
      return completed
        ? [
            'gain Honor Guard',
            'add the 2 Rogue Admirals and 2 Court Enforcers to the Court deck',
            'scrap the 2 Imperial Defectors',
          ]
        : [
            'scrap the Use Imperial Foundries edict from the rules booklet',
            'scrap Honor Guard and the 2 Rogue Admirals',
            'add the 2 Court Enforcers and 2 Imperial Defectors to the Court deck',
          ]

    case 'believer': {
      // The Faithful cards still in the stack go to the Court deck, whichever the outcome.
      const left = faithfulStack(state).map((id) => courtCard(id).name)
      const stack =
        left.length === 0
          ? 'no Faithful card was left in the stack to add to the Court deck'
          : `add the Faithful card${left.length === 1 ? '' : 's'} left in the stack (${list(left)}) to the Court deck`
      return completed
        ? [
            'gain The Young Light',
            'add Plot to Kidnap to the Court deck',
            'scrap Spreading the Faith, The Prodigal One and Secret Order',
            stack,
          ]
        : [
            'scrap Spreading the Faith, The Young Light and Plot to Kidnap',
            'add The Prodigal One and Secret Order to the Court deck',
            stack,
          ]
    }
  }
}

/**
 * Resolve Fate: each player, in turn order, resolves their Resolution card, and a player who
 * failed loses the Power their objective marker stands on, below 0 if need be: the rulebook's
 * example (p28) takes a player from 2 Power to -3. A fate with no objective marker has nothing to
 * resolve: none does yet, and an unbuilt fate dealt for a later act will not (docs/24 section 7.1).
 */
export function resolveFates(state: GameState): GameState {
  let next = state
  const resolutions: Partial<Record<FactionId, Resolution>> = {}
  for (const faction of state.factions) {
    const fate = fateHeld(state, faction)
    const left = objectiveOf(state, faction)
    if (left === undefined) continue
    const completed = left === 0
    const power = next.power[faction] ?? 0
    const resolution: Resolution = {
      fate,
      completed,
      short: left,
      powerLost: left,
      steps: steps(state, faction, fate, completed),
    }
    resolutions[faction] = resolution
    const who = `${faction}, the ${FATE[fate].name}`
    next = {
      ...next,
      power: completed ? next.power : { ...next.power, [faction]: power - resolution.powerLost },
      log: [
        ...next.log,
        completed
          ? `${who}, completed their objective`
          : `${who}, failed their objective by ${left} and lost ${resolution.powerLost} Power`,
        ...resolution.steps.map((s) => `${faction}'s Resolution: ${s}`),
      ],
    }
  }
  return withCampaignState(next, { resolutions })
}

/** A player's resolved Resolution card, once the act has ended. */
export function resolutionOf(state: Pick<GameState, 'ext'>, faction: FactionId): Resolution | undefined {
  return campaignState(state).resolutions[faction]
}
