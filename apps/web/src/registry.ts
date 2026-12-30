/**
 * The rule modules this app can play.
 *
 * One place, because a game started, replayed, loaded and joined has to run under the same
 * modules everywhere or a campaign save loads in the store and fails in the multiplayer session.
 *
 * The campaign's module is in here for every game, and that is not the campaign running in a base
 * game: a registry only supplies the modules a game's rule chain names, and a base game's chain
 * never names it (docs/23 section 3).
 *
 * And the bots that can play them, chosen by the same options, for the page and the Worker alike.
 */

import { campaignBotForLevel, campaignRegistry, isCampaign } from '@arcs/campaign'
import { botForLevel } from '@arcs/engine'
import type { Bot, NewGameOptions, RuleRegistry } from '@arcs/engine'

export function gameRegistry(): RuleRegistry {
  return campaignRegistry()
}

/**
 * The bot that plays a game's bot seats: the campaign's own in a campaign, which knows the fates.
 */
export function botFor(options: Pick<NewGameOptions, 'botLevel' | 'modules'> | null): Bot {
  const level = options?.botLevel
  return options !== null && isCampaign(options) ? campaignBotForLevel(level) : botForLevel(level)
}
