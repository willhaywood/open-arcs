/**
 * What a position is worth, in units of expected power.
 *
 * docs/19 section 2d.4. Every term is expressed as power the faction can expect to end up with,
 * which is what makes them addable — a city and three Material are otherwise incomparable — and
 * what makes the resulting number mean something rather than being an index.
 *
 * **Relative, not absolute** (docs/03 section 3.1): the value of a position is your power minus the
 * best opponent's. A move that gains you 2 and gives a rival 3 is bad, and an absolute score cannot
 * say so.
 *
 * **Every multiplier here is a starting point.** They were chosen by argument, not evidence, and
 * the arena exists to move them (docs/19 section 2d.7). Any number that survives to V2 untouched
 * should be treated as suspicious rather than confirmed.
 */

import { LORE_AMBITION, hasLore, loreActive } from '../lore.js'
import { metric, rivalHoldings } from '../rules/ambitions.js'
import { canBattle } from '../rules/battle.js'
import { declareReadiness } from './declare-ready.js'
import { incomeFor } from './income.js'
import { AMBITIONS } from '../state.js'
import {
  CourtPile,
  Location,
  contentsOf,
  countResource,
  courtCard,
  courtSlots,
  isSuitCard,
  parseCardId,
  parseFigureId,
  slotKeys,
  slotsOf,
} from '../index.js'
import { connectedSystems, planetResource } from '../control.js'
import { system as systemInfo } from '../board.js'
import type { FactionId } from '../ids.js'
import type { ObservedState } from '../observe.js'
import type { Resource } from '../resources.js'
import type { Ambition } from '../state.js'
import type { ChapterIntent } from './intent.js'

/** Which resource each ambition scores, for pricing what is held. */
const FEEDS: Readonly<Partial<Record<Ambition, readonly Resource[]>>> = {
  Tycoon: ['Material', 'Fuel'],
  Keeper: ['Relic'],
  Empath: ['Psionic'],
}

/** One named contribution, kept so the diagnostic panel can itemise a decision. */
export interface Term {
  readonly name: string
  readonly power: number
}

/**
 * Intent moves weights; it never branches (docs/19 section 2c, following Civ V).
 *
 * An ambition the bot is not pursuing keeps **half** weight rather than zero — a free Relic is
 * still a free Relic, and a bot that ignores everything off-plan is exploitable. One pursued hard
 * reaches 2×.
 */
const bias = (intent: ChapterIntent, ambition: Ambition): number =>
  0.5 + 1.5 * (intent.pursuing.get(ambition) ?? 0)

/** The ambition a guild's resource feeds, inverted from `FEEDS`. */
const AMBITION_OF: Readonly<Partial<Record<Resource, Ambition>>> = {
  Material: 'Tycoon',
  Fuel: 'Tycoon',
  Relic: 'Keeper',
  Psionic: 'Empath',
}

/**
 * What one court card is worth to hold, rather than a flat rate for any of them.
 *
 * Three things the card data already carries, so no per-card table has to be authored:
 *
 *   - **`suit`** — the resource the guild deals in, which ties the card straight to an ambition and
 *     therefore to `intent`. A Fuel guild is worth far more to a bot going for Tycoon, and that is
 *     the whole reason to prefer one card over another.
 *   - **`keys`** — what it costs a rival to raid the card off you. The designers' own measure of how
 *     good it is, and free to read.
 *   - **`kind`** — a Vox card is discarded when taken rather than held, so it is a one-shot effect
 *     and priced low and flat. Pretending it is a lasting asset would be worse than crude.
 *
 * Every number is a starting point for the arena, like the rest of this file.
 */
function courtWorth(id: string, intent: ChapterIntent): number {
  const card = courtCard(id)
  if (card.kind !== 'guild') return 0.6
  const strength = 0.9 + (card.keys ?? 1) * 0.5
  const ambition = card.suit === undefined ? undefined : AMBITION_OF[card.suit]
  return strength * (ambition === undefined ? 1 : bias(intent, ambition))
}

function pieces(observed: ObservedState, self: FactionId, piece: string): string[] {
  const out: string[] = []
  for (const s of observed.board.systems) {
    for (const id of contentsOf(observed.figures, Location.system(s))) {
      const f = parseFigureId(id)
      if (f.color === self && f.piece === piece) out.push(id)
    }
  }
  return out
}

/**
 * The named quantities a position presents, before any weight is applied.
 *
 * **Splitting these from the weights is what makes the evaluator fittable at all.** `valueOf` is a
 * linear function — a dot product of these features with `WEIGHTS` — and every number in `WEIGHTS`
 * was chosen by argument rather than evidence. Written this way they become data: measurable from
 * self-play, comparable between candidate sets, and replaceable without touching this file.
 *
 * The features deliberately keep the *shape* of each term and expose only its scale. Ambition
 * standing stays `marker.high x share x bias`, because how a marker's payout scales with how clearly
 * you are winning is a rule of the game, not a weight; what is free is how much the whole thing is
 * worth relative to a city. That keeps the parameter count near a dozen instead of near fifty, which
 * matters when the arena's noise floor is what has to confirm any change.
 */
export const FEATURES = [
  'power',
  'standing',
  'resourcesDeclared',
  'resourcesUndeclared',
  'resourcesGuarded',
  'incomeDeclared',
  'incomeUndeclared',
  'declareReady',
  'standingContested',
  'loreLive',
  'loreArmed',
  'leadZeroed',
  'weapons',
  'battleUnlocked',
  'cities',
  'starports',
  'shipsFresh',
  'shipsDamaged',
  'gatesHeld',
  'fleetThreat',
  'moveReversal',
  'courtSecured',
  'courtClaimAhead',
  'courtClaimLevel',
  'courtClaimBehind',
  'trophies',
  'captives',
  'tempo',
  'handPips',
  'handTopCard',
  'undeclaredThreat',
] as const

export type Feature = (typeof FEATURES)[number]
export type Weights = Readonly<Record<Feature, number>>
export type Features = Readonly<Record<Feature, number>>

/**
 * The hand-set weights, in units of expected power.
 *
 * Every one is a starting point chosen by argument (docs/19 section 2d.7). They are the baseline any
 * fitted set has to beat, and the arena is the only thing entitled to say whether it does.
 */
export const WEIGHTS: Weights = {
  power: 1,
  standing: 1,
  resourcesDeclared: 0.45,
  resourcesUndeclared: 0.1125,
  /*
   * Slot armour, off by default for the same reason as the goal-layer features below: the frozen
   * baseline has to stay byte-identical so a bot that switches this on can be attributed the
   * difference. `GUARD_WEIGHTS` in `guard.ts` turns it on.
   */
  resourcesGuarded: 0,
  /*
   * Income is **off by default**, which is the point of adding it this way. `heuristicBot` is the
   * frozen baseline (docs/19 section 4) and a weight of zero leaves it byte-identical, so the new
   * signal can be measured by a bot that turns it on rather than by silently moving the thing it is
   * being compared against. `GOAL_WEIGHTS` in `goal.ts` is where it is switched on.
   */
  incomeDeclared: 0,
  incomeUndeclared: 0,
  /*
   * Also off by default, and for the same reason: the frozen baseline must stay byte-identical so a
   * bot that switches this on can be attributed a difference. `GOAL_WEIGHTS` turns it on.
   */
  declareReady: 0,
  /*
   * Off by default like the other goal-layer additions, so the frozen baseline stays byte-identical
   * and a bot that switches it on can be attributed the difference. `CONTEST_WEIGHTS` turns it on.
   */
  standingContested: 0,
  /*
   * Lore activation, off by default like the rest of the goal layer, so the frozen baseline stays
   * byte-identical and a bot that switches it on can be attributed the difference.
   * `LORE_WEIGHTS` in `goal.ts` turns them on.
   */
  loreLive: 0,
  loreArmed: 0,
  /*
   * The price of declaring, off by default like the rest. `DECLARE_COST_WEIGHTS` in `goal.ts` turns
   * it on.
   */
  leadZeroed: 0,
  weapons: 0.25,
  /*
   * The Weapon's Prelude option, off by default like every other goal-layer addition, so the frozen
   * baseline stays byte-identical and a bot that switches it on can be attributed the difference.
   * `WEAPON_WEIGHTS` in `weapon.ts` turns it on.
   */
  battleUnlocked: 0,
  cities: 2.0,
  starports: 1.2,
  shipsFresh: 0.35,
  shipsDamaged: 0.1,
  /*
   * Positional signals, weighted 0 everywhere — dormant, deliberately, with the measurement
   * that parked them recorded in `mobile.ts`. Note for whoever picks them up: a Move *pick*
   * does not move the ships (the fleet-size step after it does), so scoring these on move
   * candidates also needs the probe to peek through that step — the peek was built, worked,
   * and was removed along with the weights because it let `battleUnlocked` see positions and
   * shifted the standard drive. The anti-circling fix that shipped is `moveReversal` below.
   */
  gatesHeld: 0,
  fleetThreat: 0,
  // Action-level: the penalty for exactly undoing this turn's own movement leg. Carried in
  // Weights so the baseline stays at zero; applied in the heuristic loop off `probe.undoes`,
  // since no state feature can see where the fleet came from.
  moveReversal: 0,
  courtSecured: 1,
  courtClaimAhead: 0.25,
  courtClaimLevel: 0.12,
  courtClaimBehind: 0.05,
  trophies: 0.3,
  captives: 0.3,
  tempo: 0.15,
  /*
   * The residual hand priced by its cards, off by default like every goal-layer addition, so the
   * frozen baseline stays byte-identical and a bot that switches them on can be attributed the
   * difference. `HAND_WEIGHTS` in `hand.ts` turns them on.
   */
  handPips: 0,
  handTopCard: 0,
  /*
   * The pending declaration (docs/19 section 18), off by default like every goal-layer addition.
   * `THREAT_WEIGHTS` in `threat.ts` turns it on.
   */
  undeclaredThreat: 0,
}

const zero = (): Record<Feature, number> =>
  Object.fromEntries(FEATURES.map((f) => [f, 0])) as Record<Feature, number>

/** What a position presents to one faction, unweighted. */
export function featuresOf(
  observed: ObservedState,
  self: FactionId,
  intent: ChapterIntent,
): Features {
  const x = zero()

  // Realised power. The only certain quantity here.
  x.power = observed.power[self] ?? 0

  /*
   * Ambition standing — the dominant term mid-chapter. The payout scaled by how clearly you are
   * winning it, because a marker you are second on pays the low value and one you are losing pays
   * nothing.
   */
  for (const d of observed.declared) {
    const mine = metric(observed, self, d.ambition)
    // `rivalHoldings` rather than a filter over factions: at two players the out-of-play
    // resources are a rival too, and one this bot has to beat to score (docs/08).
    const best = Math.max(0, ...rivalHoldings(observed, self, d.ambition))
    const share = mine === 0 && best === 0 ? 0 : mine > best ? 1 : mine === best ? 0.5 : 0.2
    x.standing += d.marker.high * share * bias(intent, d.ambition)

    /*
     * How *live* the ambition is, which `share` structurally cannot say: it is a step function over
     * {0, 0.2, 0.5, 1}, so leading 10-1 and leading 3-2 are the same number to it, and so are being
     * one behind and eight behind.
     *
     * That second case is the expensive one. Being a single Relic short of taking a declared Keeper
     * is nearly as valuable as holding it — one action flips the whole marker — and `share` prices
     * it at 0.2, barely above hopeless. This is the term that makes contesting and denying visible:
     * it peaks when the margin is nothing and decays as the ambition settles, so it values both
     * defending a fragile lead and attacking a fragile deficit, which are the same situation seen
     * from two sides.
     */
    if (mine > 0 || best > 0) {
      x.standingContested +=
        (d.marker.high * bias(intent, d.ambition)) / (1 + Math.abs(mine - best))
    }
  }

  /*
   * Resources, priced by the ambition they feed (docs/03 section 3.3). A Material is worth nothing
   * in itself — it is worth the Tycoon it might win. Declared and undeclared are separate features
   * rather than one scaled by a constant, so how much cheaper a speculative resource is can be
   * fitted rather than asserted.
   */
  const slots = slotsOf(observed, self)
  const declared = new Set(observed.declared.map((d) => d.ambition))
  for (const ambition of AMBITIONS) {
    const feeds = FEEDS[ambition]
    if (feeds === undefined) continue
    const held = feeds.reduce((n, r) => n + countResource(observed.resources, slots, r), 0)
    if (held === 0) continue
    const scaled = held * bias(intent, ambition)
    if (declared.has(ambition)) x.resourcesDeclared += scaled
    else x.resourcesUndeclared += scaled
  }
  x.weapons = countResource(observed.resources, slots, 'Weapon')

  /*
   * **What a Weapon actually buys, which nothing here could previously see.**
   *
   * Spending a Weapon in the Prelude grants no action; it adds Battle to the played card's pips for
   * the turn (rulebook p17, `state.anyBattle`). No feature read that flag, so the spend scored as a
   * pure loss — the Weapon left the board for nothing measurable — and the bot declined it 271 times
   * out of 274 offered, hoarding Weapons all game. The same shape as leading a card scoring as pure
   * cost before pips were priced (docs/19 section 2g).
   *
   * **Binary, and it has to be.** The natural scale is "how many pips could become battles", but
   * pips live on the continuation rather than the state (`Probe.actionsAhead`), so `valueOf`
   * structurally cannot see them — the same constraint that keeps `PIP_VALUE` outside this file.
   *
   * **Gated on a battle actually being available**, via the engine's own `canBattle` — the very
   * predicate `canTake` uses to decide whether Battle reaches the pip menu. Unlocking an option the
   * engine would not offer is worth exactly nothing, and without the gate the bot would buy it on an
   * empty board.
   *
   * **And gated on whose turn it is, which is not a detail.** `anyBattle` is one flag on the state,
   * not a per-faction fact: it says *the card currently in play* may battle. Scored without the
   * `current` check every faction reads it as their own, and since `valueOf` is relative — mine
   * minus the best rival's — the term largely cancels against itself and the feature does almost
   * nothing. It only appeared to work because rivals usually have no battle available, so the
   * cancellation was partial.
   */
  x.battleUnlocked =
    observed.anyBattle && self === observed.current && canBattle(observed, self) ? 1 : 0

  /*
   * **Where a token sits, not just that you hold it.**
   *
   * A resource slot's printed key cost is armour: `offerRaid` prices each steal at `slotKeys(slot)`
   * and skips any the raider cannot afford, so the same Relic is far harder to take from a 3-key
   * slot than a 1-key one. The board is deliberately uneven about this — `CITY_SLOT_KEYS` is
   * `[3, 1, 1, 2, 1, 3]`, so there are only two genuinely safe slots, one middling and three that a
   * single key empties, plus Ancient Holdings' card slot at four, the dearest thing on the table.
   *
   * Nothing read the arrangement before this, which had a consequence beyond weak play: the arrange
   * decision had **no gradient at all**. Every ordering scored identically, so the bot had neither a
   * reason to prefer one nor a reason to stop, and simply shuffled. This gives it both — once the
   * row is sorted, no move improves it and `Done` wins on merit.
   *
   * Scaled by `keys - 1` rather than by `keys`, so this prices *placement only*. How much you hold
   * is already priced by `resourcesDeclared` / `resourcesUndeclared` above; adding another term
   * proportional to the count would double-count it. A token in the cheapest slot therefore
   * contributes nothing here, which is the right zero: that is where an unprotected token sits.
   *
   * Worth is the same ambition-scaled value the features above use, so what counts as "valuable"
   * follows what is actually being contested this chapter rather than a fixed table. Weapons feed no
   * ambition and take `bias`'s floor: they are worth protecting, just not as prizes.
   */
  for (const slot of slots) {
    const token = contentsOf(observed.resources, slot)[0]
    if (token === undefined) continue
    const resource = token.slice(0, token.indexOf('#')) as Resource
    const ambition = AMBITION_OF[resource]
    const worth = ambition === undefined ? 0.5 : bias(intent, ambition)
    x.resourcesGuarded += worth * (slotKeys(slot) - 1)
  }

  /*
   * **Ambition-paired lore: held, versus actually switched on.**
   *
   * The expansion's ten paired cards (lore19-28) do nothing at all until the ambition they name is
   * declared — by *anyone*, not necessarily by the holder (`loreActive`). So holding Tycoon's
   * Ambition while nobody has declared Tycoon is a card face-down: real potential, no effect.
   *
   * Splitting the two states is what makes declaring attractive for the right reason. The bot
   * evaluates `ambition/declare` by valuing the position it leads to, and declaring Tycoon is
   * exactly what turns an armed Tycoon card live — so a held card raises the value of declaring its
   * ambition *automatically*, with no rule anywhere saying "declare what your lore wants". The pull
   * is the difference between the two weights, which is why they are separate features rather than
   * one scaled count.
   *
   * **Scaled by how much the faction wants that ambition, and the flat version was measured worse.**
   * The first cut counted each card as 1, on the reasoning that `intent` already reaches this
   * decision through every other term and multiplying here would price the same preference twice.
   * The arena disagreed: flat weights came out ~2 points of win rate and ~0.8 power *behind* the
   * same bot without them, against a 1-point noise floor (docs/19 section 3k).
   *
   * The likely reason is that a flat pull argues with `feasibility` — the signal that judges whether
   * an ambition is worth declaring at all, and which the bots carrying these weights already use. A
   * card should tip a close call toward its ambition, not drag the bot into one the board does not
   * support. `bias` is exactly that judgement, so scaling by it makes the card *amplify* a
   * preference rather than *create* one.
   *
   * A per-card table is still the obvious refinement and is still deliberately not authored — a live
   * Warlord's Cruelty and a live Tycoon's Charm are not equally useful, but docs/19 section 0 is a
   * list of things that looked worth more than they measured.
   */
  for (const [loreId, paired] of Object.entries(LORE_AMBITION)) {
    if (!hasLore(observed, self, loreId)) continue
    const want = bias(intent, paired as Ambition)
    // `loreActive` is the engine's own gate, so this cannot drift from what the cards actually do.
    if (loreActive(observed, self, loreId)) x.loreLive += want
    else x.loreArmed += want
  }

  /*
   * What the position can *earn*, as opposed to what it holds — cities standing on planets that
   * produce the resource an ambition scores. Split declared from undeclared for the same reason the
   * held resources are: income toward something nobody has declared is a prospect, not a prize.
   */
  const income = incomeFor(observed, self)
  for (const ambition of AMBITIONS) {
    const earned = income.get(ambition) ?? 0
    if (earned === 0) continue
    const scaled = earned * bias(intent, ambition)
    if (declared.has(ambition)) x.incomeDeclared += scaled
    else x.incomeUndeclared += scaled
  }

  // Buildings: power at scoring, plus everything they unlock — tax income, build sites, capacity.
  x.cities = pieces(observed, self, 'City').length
  x.starports = pieces(observed, self, 'Starport').length

  /*
   * Ships, fresh separated from damaged — a damaged ship rules nothing, which the catapult bug in
   * docs/15 confirmed the engine agrees with.
   */
  const ships = pieces(observed, self, 'Ship')
  x.shipsFresh = ships.filter((id) => !observed.damaged.includes(id)).length
  x.shipsDamaged = ships.length - x.shipsFresh

  /*
   * Where the fleet stands, not just how big it is. Two cheap signals of purposeful movement:
   *
   *   - `gatesHeld` — gate systems holding at least one fresh Loyal ship. A ship on a gate
   *     blocks rival catapults and anchors the cluster.
   *   - `fleetThreat` — a graded proximity field: each fresh Loyal **ship** scores by how
   *     close its system is to one worth being at (a rival stands there, or the planet has a
   *     resource and no Loyal building yet): 3 on it, 2 beside it, 1 two hops out, 0 beyond.
   *     A move *toward* a target strictly raises the sum, the reverse leg strictly lowers it —
   *     which is what breaks the tie the circling bug lived in. Two normalisations both proved
   *     necessary by measurement: graded, because a binary "adjacent or not" left one-hop moves
   *     inside a neighbourhood tied and barely dented the reversal rate; and per *ship* rather
   *     than per occupied system, because a per-system sum paid the bot to shatter its fleet
   *     one ship per system and catapult-spam the map (1,172 chains in six probe games).
   */
  const shipStands = new Set<string>()
  for (const s of observed.board.systems) {
    for (const id of contentsOf(observed.figures, Location.system(s))) {
      const f = parseFigureId(id)
      if (f.color === self && f.piece === 'Ship' && !observed.damaged.includes(id)) {
        shipStands.add(s)
        break
      }
    }
  }
  x.gatesHeld = [...shipStands].filter((s) => systemInfo(s).isGate).length

  // Multi-source BFS from every worthwhile system, to distance 2.
  const dist = new Map<string, number>()
  for (const s of observed.board.systems) {
    const here = contentsOf(observed.figures, Location.system(s))
    const rival = here.some((id) => parseFigureId(id).color !== self)
    const unexploited =
      planetResource(observed, s) !== undefined &&
      !here.some((id) => {
        const f = parseFigureId(id)
        return f.color === self && (f.piece === 'City' || f.piece === 'Starport')
      })
    if (rival || unexploited) dist.set(s, 0)
  }
  let frontier = [...dist.keys()]
  for (let d = 1; d <= 2; d++) {
    const next: string[] = []
    for (const s of frontier) {
      for (const n of connectedSystems(observed.board, s)) {
        if (!dist.has(n)) {
          dist.set(n, d)
          next.push(n)
        }
      }
    }
    frontier = next
  }
  let threat = 0
  for (const s of observed.board.systems) {
    const near = 3 - (dist.get(s) ?? 3)
    if (near === 0) continue
    for (const id of contentsOf(observed.figures, Location.system(s))) {
      const f = parseFigureId(id)
      if (f.color === self && f.piece === 'Ship' && !observed.damaged.includes(id)) threat += near
    }
  }
  x.fleetThreat = threat
  // Action-level (see the weight's note): always 0 as a state feature.
  x.moveReversal = 0

  /*
   * The court, in two halves: what is held, and what is being contested. Securing needs *more*
   * agents on a card than anyone else, so it is a build-up, and pricing only the finished article
   * left the first Influence worth exactly nothing (docs/19 section 2i).
   */
  for (const id of contentsOf(observed.courtCards, CourtPile.secured(self))) {
    x.courtSecured += courtWorth(id, intent)
  }
  for (const slot of courtSlots(observed.factions.length)) {
    const id = contentsOf(observed.courtCards, CourtPile.slot(slot))[0]
    if (id === undefined) continue
    const on = (f: FactionId): number =>
      contentsOf(observed.figures, Location.court(slot)).filter(
        (a) => parseFigureId(a).color === f,
      ).length
    const mine = on(self)
    if (mine === 0) continue
    const best = Math.max(0, ...observed.factions.filter((f) => f !== self).map(on))
    const worth = courtWorth(id, intent)
    // `canSecure` is `mine > best`, so the three cases are ahead, level and behind.
    if (mine > best) x.courtClaimAhead += worth
    else if (mine === best) x.courtClaimLevel += worth
    else x.courtClaimBehind += worth
  }

  // Trophies and captives are already counted by their ambition standing; this is their floor.
  x.trophies = contentsOf(observed.figures, Location.trophies(self)).length
  x.captives = contentsOf(observed.figures, Location.captives(self)).length

  /*
   * Being in a position to *declare* what this faction wants — a card of the right strength, a
   * marker still free, and the initiative to lead with it. Nothing else here knows any of those,
   * which is what makes it the first of these additions with no existing proxy.
   */
  x.declareReady = declareReadiness(observed, self, intent)

  /*
   * **What declaring costs, which nothing here could previously see.**
   *
   * Declaring zeroes your played card: it counts as strength 0, so any same-suit card surpasses it
   * and the initiative usually goes. That is a real price, and the evaluator was blind to it — an
   * audit over 40 games found declaring a hopeless ambition and skipping it differed by ~0.001 on
   * values around 0.76, so the choice was effectively a coin flip and the bot took the marker
   * because it was free. The frozen baseline declares 12.8 times a game and wins those at 34%
   * against a 33% chance line.
   *
   * Priced as the **strength surrendered** rather than a flat penalty, because that is what varies:
   * zeroing a 6 gives up far more of the initiative fight than zeroing a 2.
   *
   * This deliberately does *not* judge which ambitions are winnable. Declaring one you hold nothing
   * for is sound when you can tax cities into it, or have ships to take trophies with — and that
   * case is already priced, by `feasibility` and by declaring moving income from the
   * `incomeUndeclared` bucket to `incomeDeclared`. Making the *cost* visible is what lets those
   * gains be weighed against something instead of being free.
   */
  const lead = observed.lead
  x.leadZeroed = lead !== undefined && lead.faction === self && lead.zeroed ? lead.strength : 0

  // Tempo — cards are options. Easy to over-price, and hard to justify beyond that.
  x.tempo = observed.handSizes[self] ?? 0

  /*
   * **The residual hand, priced by its cards rather than its count.**
   *
   * `tempo` sees only how many cards are held, so {Aggression-7, Construction-6} and
   * {Administration-1, Mobilization-2} score identically — and with them, every pair of candidate
   * card plays that buys the same board this turn but leaves those two different hands behind. The
   * card play is the highest-weight decision in the game (docs/19 section 2d), and what it leaves
   * in hand was invisible.
   *
   * Two features rather than one, because the deck trades them against each other (`PIPS` in
   * cards.ts: strength 1 carries 3-4 pips, strength 7 carries 1). Pips are the hand's remaining
   * action potential; the top card is the standing option to surpass a lead, win an initiative
   * fight, or declare late. Pricing only pips would teach the bot to dump its high cards; only
   * strength, to hoard 7s it never spends. `handTopCard` is a max, not a sum, for the same reason
   * `declareReadiness` takes the best single opportunity: the option does not stack.
   *
   * **Guarded to self, like `declareReady`**: `observed.hand` is always the observing faction's
   * own hand, so scoring a rival with it would price them as holding my cards. Rivals' hands are
   * hidden; their side of this term is simply absent, which the relative `valueOf` tolerates the
   * same way it does for `declareReady`.
   */
  if (observed.self === self) {
    for (const id of observed.hand) {
      // A mode's own card, such as the campaign's Event cards, has no pips and no strength.
      if (!isSuitCard(id)) continue
      const card = parseCardId(id)
      x.handPips += card.pips
      if (card.strength > x.handTopCard) x.handTopCard = card.strength
    }
  }

  /*
   * **The pending declaration** (docs/19 section 18) — what an undeclared ambition is worth to the
   * faction best placed to declare it.
   *
   * The standing terms above loop over `observed.declared`, and `declareReady` is guarded to self
   * because rivals' hands are hidden — so a rival one lead away from declaring an ambition they
   * dominate was priced at exactly zero. In the game that exposed this, that zero was an 11.5-point
   * evaluator error and the whole match: yellow's undeclared Keeper plus the last 6/3 marker, where
   * the winning move was to consume that marker.
   *
   * Priced from **public information only** — standings via `metric`, the marker via
   * `ambitionable[0]` (declaring takes the top marker), a hand *count* as the gate — deliberately,
   * because that is what lets it be computed for every faction alike: no self-guard, so a rival's
   * threat flows into `valueOf`'s `mine - best` the same way their cities do. The hand gate is a
   * count, not contents; holding cards is public, what they are is not, and late in a chapter any
   * 5-or-better usually suffices to declare something.
   *
   * The **max** over ambitions rather than a sum is `declareReadiness`'s argument: one declaration
   * per lead, so opportunities do not stack. No intent bias in the first pass (section 3k).
   */
  const nextMarker = observed.ambitionable[0]
  if (nextMarker !== undefined && (observed.handSizes[self] ?? 0) > 0) {
    const declared = new Set(observed.declared.map((d) => d.ambition))
    for (const ambition of AMBITIONS) {
      if (declared.has(ambition)) continue
      const mine = metric(observed, self, ambition)
      const best = Math.max(0, ...rivalHoldings(observed, self, ambition))
      const share = mine === 0 && best === 0 ? 0 : mine > best ? 1 : mine === best ? 0.5 : 0.2
      const worth = nextMarker.high * share
      if (worth > x.undeclaredThreat) x.undeclaredThreat = worth
    }
  }

  return x
}

/** Expected power for one faction, itemised — features times the weights in force. */
export function termsFor(
  observed: ObservedState,
  self: FactionId,
  intent: ChapterIntent,
  weights: Weights = WEIGHTS,
): readonly Term[] {
  const x = featuresOf(observed, self, intent)
  return FEATURES.map((f) => ({ name: f, power: x[f] * weights[f] })).filter((t) => t.power !== 0)
}

const sum = (terms: readonly Term[]): number => terms.reduce((n, t) => n + t.power, 0)

/**
 * How a rival's intent is judged when scoring their position.
 *
 * The probed state is passed in, and the shipped implementation **deliberately ignores it**,
 * answering from intents computed once per decision on the pre-action state (`heuristic.ts`). The
 * first version read the probed state — "score the rival's intent off the position my action
 * produces" — which sounds more accurate and measured worse in two ways: candidates could shift a
 * rival's imputed intent (a rival's contest term reads *my* holdings, so discarding my own
 * resources repriced their position), and a value function that moves under each candidate breaks
 * the strictly-improving-repeat gate's termination argument — seed 245 livelocked on exactly that.
 * The parameter stays because a future caller may have a sound use for the probed state; the
 * lesson stays with it.
 */
export type RivalIntent = (observed: ObservedState, rival: FactionId) => ChapterIntent

/**
 * The position's worth to `self`, relative to the best opponent.
 *
 * Opponents are scored with `self`'s own intent by default, which is a deliberate simplification —
 * it prices their positions on the same scale as ours, and it is what the frozen baseline does.
 *
 * `rivalIntent` replaces that: each rival is scored under what *they* are going for. The
 * difference is what makes denial visible. Under one intent, a rival's trophies are worth whatever
 * my plan says trophies are worth — nothing, if I am not chasing Warlord — so a move that hands a
 * warlike rival two easy kills can score as harmless. Under their own intent the same trophies are
 * priced as the Warlord they are actually winning. `intentFor` reads only public, slow-moving
 * state, so this stays honest (no hidden information) and cheap (no search).
 *
 * Optional with the old behaviour as the default, because `heuristicBot` shares this code path
 * with the frozen baseline and the golden test pins its exact outcomes (`baseline.test.ts`). A bot
 * switches it on the way the goal layer switches on a weight: explicitly, under a new id, so the
 * arena can attribute the difference.
 */
export function valueOf(
  observed: ObservedState,
  self: FactionId,
  intent: ChapterIntent,
  weights: Weights = WEIGHTS,
  rivalIntent?: RivalIntent,
): number {
  const score = (f: FactionId, view: ChapterIntent): number => {
    const x = featuresOf(observed, f, view)
    let total = 0
    for (const k of FEATURES) total += x[k] * weights[k]
    return total
  }
  const mine = score(self, intent)
  const best = Math.max(
    0,
    ...observed.factions
      .filter((f) => f !== self)
      .map((f) => score(f, rivalIntent?.(observed, f) ?? intent)),
  )
  return mine - best
}

/** The top few contributions, for the `because` line and the diagnostic panel. */
export function topTerms(terms: readonly Term[], n = 3): string {
  return [...terms]
    .filter((t) => t.power !== 0)
    .sort((a, b) => Math.abs(b.power) - Math.abs(a.power))
    .slice(0, n)
    .map((t) => `${t.name} ${t.power >= 0 ? '+' : ''}${t.power.toFixed(1)}`)
    .join(', ')
}
