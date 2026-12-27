/**
 * Outrage — the cost of razing someone's city.
 *
 * Transcribed from haunt-roll-fail `arcs/game-common.scala:535-563` (`OutrageAction`) and
 * `arcs/game-battle.scala:568-672` (the trigger). Cross-checked against Quinnsicle/arcs_tts,
 * which confirms the physical model: five outrage slots on the player board, one per
 * resource, each covered by one of your **agents** (`tools/LayoutTools.lua`
 * `outrage_agent_layout`), and guild card text ("You ignore Outrage when spending Material
 * for its Prelude action") confirming what it blocks.
 *
 * Four things about this rule are easy to get backwards, so they are stated plainly:
 *
 * 1. **The attacker is outraged, not the city's owner.** In HRF the destroyed cities are
 *    collected into `outraged`, then `OutrageAction(f, r, ...)` is applied with `f` bound to
 *    the *battling* faction — the same `f` that takes the trophies and does the ransacking.
 *    Razing a world turns its guilds against you, not against the player you razed.
 * 2. **Provoking it discards what you already hold.** `OutrageAction` returns every token of
 *    that resource you hold to the supply. This is the part with teeth today, because it
 *    moves Tycoon scoring immediately.
 * 3. **It costs an agent.** One of the player's agents goes from their supply onto the slot
 *    (`Location.outrage`), as the Mystic's Cryptic and the Quartermaster's Greedy print it ("place
 *    an agent on your Material Outrage slot") and HRF counts it (`pooled(Agent) - outraged.num`).
 *    It stays there until the Outrage is cleared. A player with no agent in supply is outraged
 *    all the same and covers the slot with a placeholder until an agent becomes available
 *    (rulebook p16), so the next agent back in their supply goes onto the slot
 *    (`settleOwedAgents`, from `OUTRAGE_AGENT_OWED_FROM`). Under older rules the slot stayed
 *    empty for good, and a game begun under them keeps that.
 * 4. **Nothing clears it in the base game.** Every `ClearOutrageAction` call site in HRF is
 *    campaign: building a *Free* city or starport (`game-common.scala:971`, `:1005`),
 *    discarding a lore card (`:1950`), fates, and Blighted Reach setup. Outrage you provoke
 *    in a base game lasts the rest of it, which is what makes razing cities a real decision.
 *
 * The block on spending is live: the Prelude (docs/06 section 4) asks `canSpendForPrelude`
 * before offering a resource, so an outraged type buys nothing there. It can still be
 * discarded for the slot, and it still counts for the resource ambitions — outrage blocks
 * the Prelude action, not ownership.
 */

import { CourtPile, courtCard, securedCards } from './court.js'
import { Location, parseFigureId } from './ids.js'
import type { FactionId } from './ids.js'
import { ADVOCATE_GUILD_LOYALTY, ANCIENT_HOLDINGS, GUILD_LOYALTY, hasLore } from './lore.js'
import { RESOURCES } from './resources.js'
import type { Resource } from './resources.js'
import { ResourceSlot, parseResourceToken } from './resources.js'
import { CITY_SLOT_COUNT } from './resources.js'
import type { GameState } from './state.js'
import { contentsOf, move } from './tracker.js'

/** Resource types `faction` is outraged at. */
export function outragedResources(state: GameState, faction: FactionId): readonly Resource[] {
  return state.outraged[faction] ?? []
}

export function isOutraged(state: GameState, faction: FactionId, r: Resource): boolean {
  return outragedResources(state, faction).includes(r)
}

/**
 * Whether `faction` may spend `r` for its Prelude action.
 *
 * Called by `preludeOffers` for every held resource, which is where outrage actually bites.
 * A Loyal guild of that suit overrides it — see `prelude.ts`.
 */
export function canSpendForPrelude(
  state: GameState,
  faction: FactionId,
  r: Resource,
): boolean {
  return !isOutraged(state, faction, r)
}

/**
 * The rules version from which provoking Outrage also discards the matching resource on Ancient
 * Holdings (lore13). The rulebook (p16) has the player discard every resource of the type they
 * have, and the card's slot holds one of theirs like any other: nothing on the card, in its FAQ
 * or in the errata keeps it, and HRF sweeps it too (`spendable`, `game.scala:1008-1009`). Before
 * this version the sweep read the six city slots only, so the card's token stayed, and a game
 * begun then keeps that so its journal replays (`RULES_VERSION`).
 */
export const OUTRAGE_SWEEPS_HOLDINGS_FROM = 16

/**
 * Provoke outrage in `faction` for `r`: mark the type, and return every token of it the
 * faction holds to the supply (`game-common.scala:545-551`).
 *
 * Provoking an outrage you already have is not a no-op in HRF — it logs "outrage again" and
 * still discards. That only matters if you gained tokens of the type since, which the
 * discard then takes. Kept faithful.
 *
 * Tokens are swept from **the full row**, not just the usable slots: all six city slots, and
 * from `OUTRAGE_SWEEPS_HOLDINGS_FROM` the one on Ancient Holdings. Destroying a city raises
 * cities-in-reserve and so *lowers* slot capacity, which can strand a token in a slot that is
 * no longer usable. Sweeping the full row means outrage cannot leave one behind. The card slot
 * is read whether or not the card is held, for the same reason: it is empty unless the faction
 * holds the card, or lost the card with a token still on it (`strandedTokens`).
 */
export function provokeOutrage(
  state: GameState,
  faction: FactionId,
  r: Resource,
): GameState {
  const held = outragedResources(state, faction)
  const already = held.includes(r)

  const row = Array.from({ length: CITY_SLOT_COUNT }, (_, i) => ResourceSlot.citySlot(faction, i))
  if (state.rulesVersion >= OUTRAGE_SWEEPS_HOLDINGS_FROM) row.push(ResourceSlot.cardSlot(faction, ANCIENT_HOLDINGS))

  let resources = state.resources
  let discarded = 0
  for (const slot of row) {
    for (const token of contentsOf(resources, slot)) {
      if (parseResourceToken(token).resource !== r) continue
      resources = move(resources, token, ResourceSlot.supply(r))
      discarded++
    }
  }

  const log = [
    ...state.log,
    `${faction} provoked ${r} outrage${already ? ' again' : ''}` +
      (discarded > 0 ? `, discarding ${discarded} ${r}` : ''),
  ]

  /*
   * Outrage also costs you the **secured Guild cards of that suit** — the guilds of that trade
   * turn on you and leave (`OutrageAction`, game-common.scala:553). Three exemptions, all printed:
   *
   *   - a **Loyal** guild stays ("If you Provoke Outrage, keep this card"), which is the first
   *     clause on all five Loyal cards;
   *   - a card the campaign marks `keptOnOutrage`, its Sycophants, stays for the same words;
   *   - **Guild Loyalty** keeps all of them: lore29, one of the two fan-made cards, and the
   *     campaign's own card of that name.
   *
   * Only guild cards go, and only of the outraged suit; Vox cards are already discarded on use.
   */
  let courtCards = state.courtCards
  const lost: string[] = []
  if (!keepsGuilds(state, faction)) {
    for (const id of securedCards(state, faction)) {
      const card = courtCard(id)
      if (card.kind !== 'guild' || card.suit !== r || card.loyal === true || card.keptOnOutrage === true) continue
      courtCards = move(courtCards, id, CourtPile.discard())
      lost.push(id)
    }
  }
  if (lost.length > 0) log.push(`${faction} lost ${lost.map((id) => courtCard(id).name).join(', ')} to the outrage`)

  // The slot's agent, once: provoking the same Outrage again covers nothing new. With none in
  // supply the slot waits for one (`settleOwedAgents`).
  const agent = already ? undefined : agentInSupply(state.figures, faction)
  let next: GameState = {
    ...state,
    resources,
    courtCards,
    figures: agent === undefined ? state.figures : move(state.figures, agent, Location.outrage(faction, r)),
    outraged: already
      ? state.outraged
      : { ...state.outraged, [faction]: [...held, r] },
    log,
  }
  // What a mode keeps on a lost card goes with it: the campaign's Merchant League (`RuleHooks`).
  for (const id of lost) next = state.hooks.cardLost?.(next, faction, id) ?? next
  // And what a mode does when a player provokes one: the campaign's Sycophants (`RuleHooks`).
  return state.hooks.outrageProvoked?.(next, faction, r) ?? next
}

/** Whether `faction` holds a Guild Loyalty, the fan-made one or the Advocate's for Act III. */
const keepsGuilds = (state: GameState, faction: FactionId): boolean =>
  hasLore(state, faction, GUILD_LOYALTY) || hasLore(state, faction, ADVOCATE_GUILD_LOYALTY)

function agentInSupply(figures: GameState['figures'], faction: FactionId): string | undefined {
  return contentsOf(figures, Location.reserve(faction)).find((id) => parseFigureId(id).piece === 'Agent')
}

/**
 * The rules version from which an Outrage provoked with no agent in supply takes the next agent
 * that comes back to it. The rulebook (p16) has that player cover the slot with a placeholder
 * until an agent becomes available, and HRF counts the shortfall against the supply
 * (`pooled(Agent) - outraged.num`, `game.scala:953`). Before this version the slot stayed empty
 * for good, so once agents came back the player had one more than the rules give them, and a
 * game begun then keeps that so its journal replays (`RULES_VERSION`).
 */
export const OUTRAGE_AGENT_OWED_FROM = 17

/**
 * Cover each empty Outrage slot with an agent from its player's supply, while the supply has one:
 * the placeholder's agent, owed since the Outrage was provoked (`OUTRAGE_AGENT_OWED_FROM`). The
 * dispatcher runs this after every step the rules take (`advance`), so an agent that comes back
 * to a player who owes one goes onto the slot before anything can use it. Slots are filled in the
 * order their Outrage was provoked. Returns `state` itself when nothing is owed or can be paid.
 */
export function settleOwedAgents(state: GameState): GameState {
  if (state.rulesVersion < OUTRAGE_AGENT_OWED_FROM) return state
  let figures = state.figures
  const log: string[] = []
  for (const faction of state.factions) {
    for (const r of outragedResources(state, faction)) {
      const slot = Location.outrage(faction, r)
      if (contentsOf(figures, slot).length > 0) continue
      const agent = agentInSupply(figures, faction)
      if (agent === undefined) break
      figures = move(figures, agent, slot)
      log.push(`${faction} covered their ${r} Outrage with an agent back in supply`)
    }
  }
  return log.length === 0 ? state : { ...state, figures, log: [...state.log, ...log] }
}

/**
 * Clear outrage for the given types. No base-game rule reaches this — it is here because
 * the campaign's Free-city build and several fates do, and because a rule this asymmetric
 * is worth being able to state. Safe to leave unused.
 */
export function clearOutrage(
  state: GameState,
  faction: FactionId,
  types: readonly Resource[],
): GameState {
  const held = outragedResources(state, faction)
  const next = held.filter((r) => !types.includes(r))
  if (next.length === held.length) return state
  // Each cleared slot's agent goes back to its owner's supply, who is another player where a mode
  // let one put it there: the campaign's Sower of Division. A slot still owed its agent holds none,
  // and clearing it ends the debt; an agent back here pays a slot still owed (`settleOwedAgents`).
  let figures = state.figures
  for (const r of held.filter((t) => types.includes(t))) {
    for (const agent of contentsOf(figures, Location.outrage(faction, r))) {
      figures = move(figures, agent, Location.reserve(parseFigureId(agent).color))
    }
  }
  return {
    ...state,
    figures,
    outraged: { ...state.outraged, [faction]: next },
    log: [...state.log, `${faction} cleared ${held.filter((r) => types.includes(r)).join(', ')} outrage`],
  }
}

/** Guard for board data, which types `resource` as a plain string. */
export function asResource(value: string | null): Resource | undefined {
  return value !== null && (RESOURCES as readonly string[]).includes(value)
    ? (value as Resource)
    : undefined
}
