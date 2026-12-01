/**
 * The rule modules this app can play.
 *
 * One place, because a game started, replayed, loaded and joined has to run under the same
 * modules everywhere or a campaign save loads in the store and fails in the multiplayer session.
 *
 * The campaign's module is in here for every game, and that is not the campaign running in a base
 * game: a registry only supplies the modules a game's rule chain names, and a base game's chain
 * never names it (docs/23 section 3).
 */

import { campaignRegistry } from '@arcs/campaign'
import type { RuleRegistry } from '@arcs/engine'

export function gameRegistry(): RuleRegistry {
  return campaignRegistry()
}
