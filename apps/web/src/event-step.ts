/**
 * An event's stop, read for the screen (`components/EventStop.tsx`).
 *
 * The engine stops after the dice, after each Blight Crisis and after each Court Crisis, holds
 * what the step did in `CampaignState.step`, and asks the player who rolled to go on
 * (`packages/campaign/src/steps.ts`). The Edicts stop after the Imperial Demand and after the
 * Imperial Action, and the First Regent goes on, or whoever did the part under the Imperial Quorum.
 * A new act's setup stops after the Blight at the
 * gates and after the Blight at the planets, and the player with the initiative goes on. This module turns a step into the words and the
 * marks the screen shows. Nothing here decides anything: the numbers are the engine's.
 */

import { EVENT_CONTINUE, campaignState } from '@arcs/campaign'
import type { BlightStrike, EventStep } from '@arcs/campaign'
import { applyExternal } from '@arcs/engine'
import type { Continue, GameState, RuleRegistry } from '@arcs/engine'

/** The step on show: the one held, when what is asked is to go on from it. */
export function stepShown(state: GameState, cont: Continue): EventStep | undefined {
  if (cont.kind !== 'ask' || !cont.actions.some((a) => a.type === EVENT_CONTINUE)) return undefined
  return campaignState(state).step
}

/**
 * Whether going on from this stop lands on another, which is when "Continue all" is offered: at
 * the last stop it would be Continue under another name.
 *
 * Found by playing the Continue forward rather than by counting the step's lists. A Blight stop
 * does not know which Fate and Court Crises follow it, and a Vox card that asks a question first
 * ends the run of stops there, as it ends `store.continueAll`.
 */
export function stopFollows(state: GameState, cont: Continue, registry: RuleRegistry): boolean {
  if (cont.kind !== 'ask') return false
  const go = cont.actions.find((a) => a.type === EVENT_CONTINUE)
  if (go === undefined) return false
  try {
    const next = applyExternal({ state, continue: cont }, go, registry).continue
    return next.kind === 'ask' && next.actions.some((a) => a.type === EVENT_CONTINUE)
  } catch {
    // A position the engine cannot go on from offers what it always did: Continue alone.
    return false
  }
}

/** How the map marks a step's systems: struck, changed, or only pointed at ahead of time. */
export type StepMark = 'struck' | 'changed' | 'ahead'

/** The systems a step is about, for the map, and how they are marked. */
export function stepMarks(state: GameState, cont: Continue): { systems: readonly string[]; mark: StepMark } | undefined {
  // And the Crises Blight Society's holder may prevent, before the first of them (`naturalist.ts`):
  // locked on, as the question is about them.
  const prevent = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/blight-prevent') : undefined
  if (prevent !== undefined) return { systems: prevent['spared'] as readonly string[], mark: 'changed' }
  // Where Anger's roll would have Blight Crises, before they happen (`blight-hunger.ts`).
  const anger = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/anger-go') : undefined
  if (anger !== undefined) return { systems: anger['systems'] as readonly string[], mark: 'ahead' }
  // The Bunker named in Captive Release, while the Survivalist answers for it (`survivalist.ts`).
  const named = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'campaign/release-return') : undefined
  if (named !== undefined) return { systems: [named['system'] as string], mark: 'changed' }
  const step = stepShown(state, cont)
  if (step === undefined) return undefined
  switch (step.kind) {
    case 'blight':
      return { systems: [step.system], mark: 'struck' }
    case 'court':
    case 'edict':
    case 'act-blight':
      return { systems: step.systems, mark: 'changed' }
    case 'roll':
      return { systems: step.struck, mark: 'ahead' }
  }
}

const n = (count: number, one: string, many = `${one}s`): string => `${count} ${count === 1 ? one : many}`

/** "a, b and c". */
const and = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

/**
 * The hits a system's Blight deals, as the sum it is: 3 for each fresh Blight and 1 for each
 * damaged one (campaign rulebook p18).
 */
export function blightSum(step: Extract<EventStep, { kind: 'blight' }>): string {
  const terms: string[] = []
  if (step.fresh > 0) terms.push(`${step.fresh} fresh Blight × 3`)
  if (step.damaged > 0) terms.push(`${step.damaged} damaged Blight × 1`)
  return `${terms.join(' + ')} = ${n(step.hits, 'hit')}`
}

/** What stood in the system before the hits: the ships, and a Flagship. */
export function stoodWords(strike: BlightStrike): string {
  const parts: string[] = []
  if (strike.fresh > 0) parts.push(`${strike.fresh} fresh`)
  if (strike.damaged > 0) parts.push(`${strike.damaged} damaged`)
  if (strike.flagship !== undefined) parts.push('the Flagship')
  return parts.join(', ')
}

/** What is left of one color's ships after the hits, and of their Flagship's board. */
export function leftWords(strike: BlightStrike): string {
  const parts: string[] = []
  if (strike.freshLeft > 0) parts.push(`${strike.freshLeft} fresh`)
  if (strike.damagedLeft > 0) parts.push(`${strike.damagedLeft} damaged`)
  if (strike.flagship !== undefined) {
    const built = strike.flagship.left
    parts.push(`the Flagship with ${built === 0 ? 'nothing' : built} on its board`)
  }
  return parts.length === 0 ? 'none' : parts.join(', ')
}

/**
 * What the hits did to one color's ships and to their Flagship's board, verb first so it is not
 * read as what is left.
 */
export function struckWords(strike: BlightStrike): string {
  if (strike.hits === 0) return 'untouched'
  const parts: string[] = []
  if (strike.nowDamaged > 0) parts.push(`damaged ${strike.nowDamaged}`)
  if (strike.destroyed > 0) parts.push(`destroyed ${strike.destroyed}`)
  const { nowDamaged = [], destroyed = [] } = strike.flagship ?? {}
  if (destroyed.length > 0) parts.push(`destroyed the ${and(destroyed)}`)
  if (nowDamaged.length > 0) parts.push(`damaged the ${and(nowDamaged)}`)
  return parts.join(', ')
}

/**
 * Each Crisis, in this project's words: the Vox cards', and the Fate cards' players hold. The card's own text is on its art, which the
 * panel shows beside this.
 */
export const CRISIS_RULE: Readonly<Record<string, string>> = {
  cc11: 'The declared ambition marker worth the most Power goes back to the available markers.',
  cc12: 'The Imperial Council goes back In Session, the agents on this card move to it, and the card is buried.',
  cc13: 'Each player with more Guild cards than agents in supply discards Guild cards until the two are level. Then the card is buried.',
  cc14: 'The player with the most Power replaces one of their cities with a Free city.',
  cc15: 'All Blight in the rolled cluster is repaired, and a damaged Blight is placed at each planet of the rolled symbol that has none. Then the card is buried.',
  'f03-02': 'Every resource on the card goes back to the supply.',
  ...Object.fromEntries(
    ['f03-23', 'f03-24'].map((id) => [
      id,
      'For each type of resource, the player with the most of it, or each of those tied for the most, discards 1. Then the card is discarded.',
    ]),
  ),
  'f16-02':
    'Its holder must take Claim Fief: they attach the card to a Court card, and place a Seat above a city they control in a cluster with no Seat, where they have one.',
  'f05-13':
    'Its holder must attach it to a Court card with none attached, or to any where every card has one. Whoever secures that card takes both.',
  'f06-13': "Every player provokes Outrage of the rolled planet's type. Then the card is discarded.",
  'f06-14': "Every player provokes Outrage of the rolled planet's type. Then the card is discarded.",
  ...Object.fromEntries(
    ['f06-20', 'f06-21'].map((id) => [
      id,
      'Every damaged piece at a planet of a type any player has Outraged is destroyed, and nobody takes it as a Trophy. Then the card is shuffled into the Court deck.',
    ]),
  ),
  ...Object.fromEntries(
    ['f02-05', 'f02-06', 'f02-07'].map((id) => [
      id,
      'Every player gives a Favor to the player on their left (Arrow), their right (Hex), or both (Crescent). Then the card is buried.',
    ]),
  ),
  'f12-06':
    'The player with the most resources draws the bottom card of the action discard pile. Then the card is discarded. With players level on the most, nobody draws and the card stays.',
  ...Object.fromEntries(
    ['f12-09', 'f12-10'].map((id) => [
      id,
      'Every Rumor in the rolled cluster is turned face up, and the agents on them go back to supply. If any was turned, the card is discarded.',
    ]),
  ),
  'f11-11':
    'The event die is rolled again. On the same symbol, the rolled planet breaks: every player provokes Outrage of its type, its buildings go onto Breaking Worlds, and every Guild card of the type is scrapped from the Court. The card stays.',
  ...Object.fromEntries(
    ['f16-13', 'f16-14'].map((id) => [id, 'The card is scrapped, and every agent on it is scrapped too.']),
  ),
  'f13-07': 'Every player gains 2 Power for each Blight Trophy they have. Then the card is buried.',
  ...Object.fromEntries(
    ['f14-06', 'f14-07'].map((id) => [
      id,
      'The player with the least Power gains 1 Psionic for each empty resource slot of theirs. Then the card is discarded.',
    ]),
  ),
  'f13-10':
    'In turn order, each player returns one of their agents from the Court for each Blight where they have a building or their Flagship. Then the card is buried.',
  'f22-06': 'Each piece in the Twisted Passage takes a hit. Then the card goes under the top card of the Court deck.',
  'f05-08': 'Whoever has the Harvester Golem discards every resource in their slots.',
  'f05-09': "Whoever has the Seeker Golem places their ships from planets of the rolled symbol at the rolled cluster's gate.",
  'f05-10': "Every ship not of whoever has the Protector Golem is repaired, and each other player repairs one piece of their Flagship.",
  'f05-11': 'Whoever has the Warrior Golem loses every damaged ship of theirs.',
  'f04-11':
    "In turn order, each player gives a Guild card to the player on their left, not the one just given to them. The card is buried.",
  'f04-16': 'In turn order, each player secures every Guild card in the Court where they have the most agents. Then the card is buried.',
  'f04-22': 'On a Hex or an Arrow, each player in turn order buries one of their Guild cards. On any symbol the card is then buried.',
  'f09-05': 'On an Arrow, each player in turn order discards one of their Guild cards. The card stays.',
  ...Object.fromEntries(
    ['f09-09', 'f09-10', 'f09-11'].map((id) => [id, 'In turn order, each player scraps one of their ships on the map. The card stays.']),
  ),
  'f08-17':
    'The Young Light, or The Prophet, is taken from whoever has it and attached to the card, and each player discards their highest Faithful card. The card stays.',
  'f01-09':
    'On an Arrow, every Regent becomes an Outlaw and every Imperial ship takes a hit, and the card is discarded. On any other symbol nothing happens, and it stays.',
  ...Object.fromEntries(
    ['f07-17', 'f07-18'].map((id) => [
      id,
      "Every damaged ship on the map is destroyed, the Empire's too, and nobody takes it as a Trophy. Then the card is buried.",
    ]),
  ),
  'f07-10':
    'In the rolled cluster, every Imperial ship is replaced with a ship of the Outlaw first in turn order, a damaged one with a damaged one. Then the card is buried.',
  ...Object.fromEntries(
    ['f05-17', 'f05-18', 'f05-19'].map((id) => [
      id,
      'In turn order, each player with any Golems as the Crisis begins returns one of their cities to their player board. Then the card is buried.',
    ]),
  ),
  'f07-13':
    'Imperial Officers is taken from whoever has it, or from the Court, and attached to this card, and every Rogue Admirals in the Court discard pile is shuffled into the Court deck. Nothing happens while Imperial Officers is in the Court deck or the discard pile.',
}

/**
 * A line of a Court Crisis without the card's name in front: the panel is headed by the card.
 * The words are left as they are, so a player's name at the front is still that player's.
 */
export function withoutName(line: string, name: string): string {
  const lead = `${name}: `
  return line.startsWith(lead) ? line.slice(lead.length) : line
}
