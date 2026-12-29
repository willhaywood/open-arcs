/**
 * Build campaign saves parked on a Summit or on an event's stop, ready to load and try by hand.
 *
 * As `build-test-saves.ts` does for the lore cards, and for the same reason: a save is options
 * and a journal (docs/11), so a position cannot be assembled, only played into. Games are walked
 * by a seeded player who calls Summits, forces, deals and answers. Of the Summits offered along
 * the way the one with the most to negotiate over is kept: the player asked holding Favors,
 * Favors round the table, a Decided Council to petition, Captives, Trophies and an Outlaw.
 * Of the stops an event makes, the one of each kind with the most to read is kept: the dice
 * with the most ahead of them, the Blight Crisis that hit the most, the Court Crisis that did
 * the most, and the Edicts' Imperial Demand that took the most. One more is the dice of the heaviest event found, played ahead to see what it holds:
 * the most ships hit and destroyed, a fresh Blight, and two Vox cards or more in the Court.
 * Four are the Magnate's: the Merchant League's gain on a declaration, the Magnate's floor in a
 * Summit with an export on offer, and with resources on the card to trade, and the dice before a
 * Fate Crisis that will discard what is on it. Three are the Advocate's: Recover on offer, a
 * Guild card's Prelude action open under Guild Overseers, and a Secure of a card with one attached.
 * Four are the Caretaker's: Golem Beacon's Awaken on offer, an Awake Golem to spend in a Prelude,
 * a spent Golem waiting for its player to choose the rival it goes to, and rivals' Golems to take
 * with Stone-Speakers. Three are the Partisan's: Informants' Spy on offer, a rival choosing which of
 * tied cards to give back, and a seize by Provoking Outrage on offer. Two are the Believer's:
 * Spreading the Faith's Teach on offer, and a lead with a Faithful card in hand. Two are Act I's
 * end, under the development option that deals the whole set: its last question, and the first
 * choice of a fate for Act II after it. Two are Act II under the same option, which plays the
 * fates not built for it inert: the stop between the acts, and Act II's first chapter. Two are the
 * Blight Speaker's, under the same option: its setup's first question, and Spore Ships' Spawn on
 * offer. Three are the Pirate's, in games of two, which go on into Act II with no option: its
 * setup's Flagship to place, the Hoard's question after a steal, and the Pirate Fleet's raid dice
 * on offer. Two are the Pathfinder's, in games of three: its setup's secret, and Uncovering Clues
 * on offer. Three are the Hegemon's, in games of four: its setup's scrap, Planting Banners on
 * offer, and Call Bodies on offer with Banners on the map. Four are the Planet Breaker's, in games
 * of three: its setup's Flagship to place with the Fragments on the map, Repair Hammer on offer,
 * Sycophants' ships offered after an Outrage, and Sycophants' Prelude on offer. The last eight are
 * a Flagship's, under the development option that gives a player one when
 * setup ends: the system to place it in, the first chapter with its board set, a Build with slots
 * of the board open, a Repair of a piece built damaged on it, a Move from the Flagship's system,
 * a Prelude with the Slipstream Drive on offer, and a battle each way, the Flagship attacking and
 * a rival attacking it.
 *
 *   npm run saves:campaign
 *
 * Output is `saves/campaigns/*.json` and a regenerated `saves/campaigns/README.md`.
 * Deterministic: the same rules find the same seeds and write the same journals. A rules change
 * that adds or moves a question changes every game after it, and
 * `packages/campaign/test/saves-replay.test.ts` fails until this is run again.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

import {
  CHAPTERS_IN_ACT,
  COUNCIL_SLOT,
  EATER_HITS,
  EVENT_CONTINUE,
  FATE,
  SET_LAY_DOCTRINE,
  armisticeAt,
  bannersOnMap,
  barredFrom,
  boardPieces,
  boundByMartialLaw,
  campaignOptions,
  campaignRegistry,
  campaignState,
  closedByIdeal,
  closedTo,
  closedToUnfaithful,
  closedWithoutIdeal,
  conspiraciesUnscored,
  conspirator,
  courtTokenAt,
  demandCards,
  economyOf,
  edictInForce,
  empathyProvokes,
  faithInForce,
  fearAlone,
  fatesForSeats,
  favorsOf,
  flagshipSites,
  flagshipSystem,
  brokenWorlds,
  bunkerPlanets,
  balanced,
  fragmentsOnMap,
  freshBoardStarports,
  FRAGMENTS,
  gardens,
  hammerToken,
  heroOutrages,
  harmDisgraces,
  harmProvokes,
  PIRATE_OBJECTIVE,
  POLICY_NAME,
  golemGate,
  golemsInPlay,
  hoardTokens,
  inFiefOf,
  greenPlanets,
  guardedNow,
  isWinning,
  keptSafeNow,
  leagueTokens,
  membersOf,
  monopoliesOf,
  monopolist,
  oathForbidsWar,
  pacifiable,
  objectiveOf,
  onWardensLevy,
  openSlots,
  outlawCities,
  passageControlled,
  passagesOnMap,
  placedConspiracies,
  plantable,
  planetBreakerOf,
  pilgrimMoves,
  pilgrimsAt,
  portalSearch,
  portalSystem,
  quorumCount,
  reapable,
  relicsHeld,
  resettlePlanets,
  resolutionOf,
  revoltAt,
  revoltReady,
  seatCities,
  slipstreamReady,
  slotLabel,
  smuggles,
  spawnSystems,
  subduedNow,
  takeableFragments,
  tendedNow,
  teachSlots,
  trustTokens,
  typesFromElsewhere,
  WELL,
  NO_LAUNCH,
  stormsAt,
  wellTokens,
  witnessSystems,
  witnessesAt,
} from '@arcs/campaign'
import type { EventStep, FateId } from '@arcs/campaign'
import {
  ARMS_INTEREST,
  AGAINST_HEGEMONY,
  COUNCIL_INSIDERS,
  NAVY_REPRISAL,
  BLIGHT_PURGE,
  BLIGHT_REAPERS,
  CALL_TO_PILGRIMAGE,
  CLAIMS_OF_NOBILITY,
  COMMAND_CHAOS,
  CourtPile,
  DEALMAKERS,
  EMPIRE_FALLS,
  FEAST_DAY,
  FUEL_LIAISONS,
  GUILD_FAIR,
  IMPERIAL_DEFECTORS,
  IRE_OF_THE_TYCOONS,
  ITINERANT_EMPATHS,
  Location,
  MASS_UPRISING,
  MATERIAL_LIAISONS,
  PASSAGE_STORMS,
  PLANET_EATER_LOOSE,
  PLANET_HAMMER,
  PLOT_TO_KIDNAP,
  PORTAL_SEEKERS,
  PROSPECTORS,
  PSIONIC_LIAISONS,
  REFUGEES,
  RELIC_LIAISONS,
  RUMORS_SPREAD,
  SEEK_THE_PORTAL,
  TWISTED_PASSAGE,
  UNSTABLE_HARVESTER,
  UNSTABLE_PROTECTOR,
  UNSTABLE_SEEKER,
  UNSTABLE_WARRIOR,
  WARDENS_LEVY,
  WEAPONS_LIAISONS,
  ambitionsForStrength,
  applyExternal,
  captiveTokens,
  TERROR_STRIKE,
  attachedCards,
  attachedTo,
  canCatapult,
  canSecure,
  catapultPorts,
  connectedSystems,
  contentsOf,
  courtCard,
  freeSlots,
  hasGuild,
  hasLore,
  heldTokens,
  loadGame,
  parseFigureId,
  planetResource,
  recordRulesVersion,
  recoverSlots,
  resourcesHad,
  rules,
  rulesOf,
  securedCards,
  serializeGame,
  slotsInCourt,
  slotsOf,
  startGame,
  system,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, GameState, NewGameOptions, Resource, RuleResult, SystemId } from '@arcs/engine'

const registry = campaignRegistry()
const OUT = join(import.meta.dirname, '..', 'saves', 'campaigns')
const SEATS: FactionId[] = ['red', 'yellow', 'blue', 'white']
const SEEDS = 60
/** The fates that give their player a Flagship, all drawn for Act II (docs/26). */
const FLAGSHIP_FATES: readonly FateId[] = ['pathfinder', 'hegemon', 'planet-breaker', 'pirate']
/** For the Pacifist and the Warden, which look for four and six positions in games of two. */
const RARE_SEEDS = 400
const STEPS = 3000
/** Games tried for the Partisan's Resolution saves: about one in thirty completes the objective. */
const PARTISAN_SEEDS = 600

/** Games tried for the Magnate's Resolution saves (`magnateResolution`). */
const MAGNATE_SEEDS = 600

/**
 * Games tried for the Founder's Resolution saves, and for the ones that keep it
 * (`founderResolution`).
 */
const FOUNDER_SEEDS = 600

/** Games tried for the Caretaker's Resolution saves (`caretakerResolution`), and for those kept. */
const CARETAKER_SEEDS = 600

/** Games tried for the Believer's Resolution saves (`believerResolution`). */
const BELIEVER_SEEDS = 4000

/** Failed games played on into Act II for The Prodigal One's placing (`believerResolution`). */
const BELIEVER_PLAYED_ON = 60

/** Games tried for the Advocate's Resolution saves (`advocateResolution`). */
const ADVOCATE_SEEDS = 600

/** Games tried for the Steward's Resolution saves (`stewardResolution`). */
const STEWARD_SEEDS = 600

/** Games tried for the Admiral's Resolution saves (`admiralResolution`): about 600 reach them all. */
const ADMIRAL_SEEDS = 1000
/** Times Act II is played over from a completed Act I (`keptAdmiral`, `keptSteward`). */
const KEPT_TRIES = 40
/** How many times over a chapter of Act II is played for a Magnate who is to complete it. */
const CHAPTER_TRIES = 20

/** Games tried for Breaking Worlds' saves, which few games reach (`breakingWorlds`). */
const BREAKING_SEEDS = 1500
/**
 * Games played on from a break for Resettle's save (`resettled`). 200 since the Steward's
 * Resolution was applied (docs/27 PR R7): its cards change Act II, and 40 found none in 1,500 games.
 */
const RESETTLE_TRIES = 200
/** Games tried for the Flagship's saves: the six that must come from one game (`flagship`), and its battles. */
const FLAGSHIP_SEEDS = 1000

type Ask = Extract<Continue, { kind: 'ask' }>

/**
 * Whether a walk is still in Act I, short of the stop between the acts. Every table goes on into
 * Act II now that four fates are built for it (docs/26 section 4.1), and there the Act I fates are
 * no longer held: the walks that look for their positions stop at the stop.
 */
const actOne = (r: RuleResult): boolean =>
  r.state.act === 1 && !(r.continue.kind === 'ask' && r.continue.actions.some((a) => a.type === 'campaign/act-setup'))

const ESCAPEY = /skip|cancel|back|pass|turn\/end/

/**
 * The player who walks the games. Hashed and not a stride: a Summit's questions come round in a
 * fixed cycle, and a stride that divides it gives the same answer every time.
 */
function summiteer(ask: Ask, seed: number, i: number): Action {
  const roll = (n: number, salt: number): number => {
    let x = (Math.imul(seed, 0x9e3779b1) ^ Math.imul(i + 1, 0x85ebca6b) ^ Math.imul(salt, 0xc2b2ae35)) >>> 0
    x = Math.imul(x ^ (x >>> 15), 0x2c1b3c6d)
    x = Math.imul(x ^ (x >>> 12), 0x297a2d39)
    return ((x ^ (x >>> 15)) >>> 0) % n
  }
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const any = (list: readonly Action[]): Action => list[roll(list.length, 3)]!

  const call = of('campaign/summit-call')[0]
  if (call !== undefined) return roll(4, 1) === 0 ? of('action/skip')[0]! : call
  const open = of('campaign/summit-negotiate')[0]
  if (open !== undefined) {
    const others = ask.actions.filter((a) => a !== open)
    return others.length > 0 && roll(3, 2) !== 0 ? any(others) : open
  }
  const forces = of('campaign/summit-force')
  if (forces.length > 0) return roll(4, 4) === 0 ? of('action/skip')[0]! : any(forces)
  const pass = of('campaign/summit-pass')[0]
  if (pass !== undefined) return roll(3, 5) === 0 ? any(of('campaign/summit-deal')) : pass
  const drop = of('campaign/summit-drop')[0]
  if (drop !== undefined) {
    const adds = of('campaign/summit-add')
    const sized = of('campaign/summit-unadd').length > 0
    if (adds.length > 0 && (!sized || roll(3, 6) !== 0)) return any(adds)
    return of('campaign/summit-propose')[0] ?? drop
  }
  const accept = of('campaign/summit-accept')[0]
  if (accept !== undefined) return roll(3, 7) === 0 ? of('campaign/summit-refuse')[0]! : accept

  // The slots a gain opens are left as they are. Older rules always offer a discard there.
  const arranged = of('resources/arrange-done')[0]
  if (arranged !== undefined && of('resources/arrange-discard').length === 0) return arranged

  const real = ask.actions.filter((a) => !ESCAPEY.test(a.type))
  const pool = roll(5, 8) !== 0 && real.length > 0 ? real : ask.actions
  return of('campaign/mirror')[0] ?? pool[(seed * 7 + i * 13) % pool.length]!
}

interface Parked {
  readonly file: string
  readonly what: string
  readonly seed: number
  readonly options: NewGameOptions
  readonly result: RuleResult
}

/** How much a Summit offered here would have to work with. */
function worth(result: RuleResult, ask: Ask): number {
  const s = result.state
  const c = campaignState(s)
  const mine = favorsOf(s, ask.faction).length
  const everyone = s.factions.reduce((n, f) => n + favorsOf(s, f).length, 0)
  const some = (pile: string): number => Math.min(contentsOf(s.figures, pile).length, 1)
  return (
    (mine >= 2 ? 5 : mine * 2) +
    Math.min(everyone, 4) +
    (c.council === 'decided' ? 3 : 0) +
    some(Location.captives(ask.faction)) * 2 +
    some(Location.trophies(ask.faction)) * 2 +
    Math.min(s.factions.length - c.regents.length, 1) * 2 +
    (c.regents.includes(ask.faction) ? 1 : 0)
  )
}

/** The best Summit offer from the Council and the best after an Event, over the seeds walked. */
function offers(fates: Partial<Record<FactionId, FateId>>, suffix: string): Parked[] {
  const best: Partial<Record<'council' | 'event', Parked & { score: number }>> = {}
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const call = ask.actions.find((a) => a.type === 'campaign/summit-call')
      if (call !== undefined) {
        const from = (call['then'] as Action).type === 'campaign/council-resolve' ? 'council' : 'event'
        const score = worth(r, ask)
        if (best[from] === undefined || score > best[from].score) {
          const where = from === 'council' ? 'from the Imperial Council, before its decision' : 'after an Event, before the dice'
          best[from] = {
            file: `summit-offer-${from}${suffix}.json`,
            what: `${ask.faction} may call a Summit ${where}`,
            seed,
            options,
            result: r,
            score,
          }
        }
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  return (['council', 'event'] as const).flatMap((from) => {
    const found = best[from]
    if (found === undefined) throw new Error(`no Summit was offered ${from === 'council' ? 'at the Council' : 'after an Event'}`)
    return [found]
  })
}

/** How much a stop has to show. Only the Crises' dice count: the Edicts' stop is the dice alone. */
function toRead(step: EventStep, crises: boolean): number {
  switch (step.kind) {
    case 'roll':
      return crises ? step.struck.length * 3 + step.vox.length * 2 + Math.min(step.quiet.length, 1) : 0
    case 'blight': {
      const players = step.strikes.filter((s) => s.whose !== 'empire').length
      return step.hits + players * 2 + (players < step.strikes.length ? 2 : 0) + (step.left > 0 ? 2 : 0)
    }
    case 'court':
      return step.lines.length + step.systems.length * 2
    // Only the Magnate's games have one, and `magnate` keeps its own.
    case 'fate':
      return 0
    // `edicts` keeps its own.
    case 'edict':
      return 0
  }
}

const STOP_NAME = { roll: 'dice', blight: 'blight', court: 'court' } as const

/** The stop of each kind with the most to read, over the seeds walked. */
function stops(): Parked[] {
  const best: Partial<Record<EventStep['kind'], Parked & { score: number }>> = {}
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const { step, lastEvent } = campaignState(r.state)
      if (step !== undefined && ask.actions.some((a) => a.type === EVENT_CONTINUE)) {
        const score = toRead(step, lastEvent?.outcome === 'crises')
        const held = best[step.kind]
        if (score > 0 && (held === undefined || score > held.score)) {
          const what =
            step.kind === 'roll'
              ? 'the event dice, rolled for the Crises'
              : step.kind === 'blight'
                ? `the Blight Crisis in ${step.system}`
                : `a Court Crisis, ${ask.prompt?.replace('The Court Crisis: ', '') ?? step.card}`
          best[step.kind] = {
            file: `crises-${STOP_NAME[step.kind]}.json`,
            what: `stopped on ${what}, for ${ask.faction} to send on`,
            seed,
            options,
            result: r,
            score,
          }
        }
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  return (['roll', 'blight', 'court'] as const).map((kind) => {
    const found = best[kind]
    if (found === undefined) throw new Error(`no game stopped on a ${kind} step`)
    return found
  })
}

/**
 * The Edicts stopped on the Imperial Demand that took the most, over the seeds walked: press
 * Continue for the Imperial Action.
 */
function edicts(): Parked {
  let best: (Parked & { score: number }) | undefined
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const step = campaignState(r.state).step
      if (step?.kind === 'edict' && step.part === 'demand' && ask.actions.some((a) => a.type === EVENT_CONTINUE)) {
        if (best === undefined || step.lines.length > best.score) {
          best = {
            file: 'edicts-demand.json',
            what: `stopped on the Imperial Demand of ${POLICY_NAME[step.policy]}, after ${step.lines.length} lines of it, for ${ask.faction} to send on`,
            seed,
            options,
            result: r,
            score: step.lines.length,
          }
        }
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  if (best === undefined) throw new Error('no game stopped on the Imperial Demand')
  return best
}

/** What an event holds, found by playing it on from its dice with the first answer to any question. */
function ahead(from: RuleResult): { systems: number; hit: number; destroyed: number; most: number; fresh: boolean; cards: number; asked: number } {
  const held = { systems: 0, hit: 0, destroyed: 0, most: 0, fresh: false, cards: 0, asked: 0 }
  let r = from
  for (let i = 0; i < 200 && r.continue.kind === 'ask'; i++) {
    const ask = r.continue
    const step = campaignState(r.state).step
    const stop = ask.actions.some((a) => a.type === EVENT_CONTINUE)
    // Past the last stop no step is held, and the question is the next turn's.
    if (!stop && step === undefined) break
    if (stop && step?.kind === 'blight') {
      const struck = step.strikes.reduce((n, s) => n + s.nowDamaged + s.destroyed, 0)
      held.systems += 1
      held.hit += struck
      held.destroyed += step.strikes.reduce((n, s) => n + s.destroyed, 0)
      held.most = Math.max(held.most, struck)
      held.fresh ||= step.fresh > 0
    }
    if (stop && step?.kind === 'court') held.cards += 1
    // A Court card's own question: the Guild card Diplomatic Fiasco costs, the city Song of Freedom frees.
    if (!stop) held.asked += 1
    r = applyExternal(r, ask.actions[0]!, registry)
  }
  return held
}

/**
 * The dice of the heaviest event over the seeds walked: the one to load to step through a whole
 * Crisis. Only an event with two Vox cards or more in the Court counts.
 */
function heaviest(fates: Partial<Record<FactionId, FateId>>, suffix: string): Parked {
  let best: (Parked & { score: number }) | undefined
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const { step, lastEvent } = campaignState(r.state)
      if (step?.kind === 'roll' && lastEvent?.outcome === 'crises' && ask.actions.some((a) => a.type === EVENT_CONTINUE)) {
        const e = ahead(r)
        const score = e.hit * 2 + e.destroyed * 2 + e.most * 3 + (e.fresh ? 4 : 0) + e.cards * 5 + e.asked * 3
        if (e.cards >= 2 && (best === undefined || score > best.score)) {
          best = {
            file: `crises-heavy${suffix}.json`,
            what:
              `stopped on the event dice with the most ahead of them: ${e.hit} ships hit, ${e.destroyed} of them destroyed, ` +
              `in ${e.systems} systems, and ${e.cards} Vox cards in the Court, for ${ask.faction} to send on`,
            seed,
            options,
            result: r,
            score,
          }
        }
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  if (best === undefined) throw new Error('no event had two Vox cards in the Court')
  return best
}

/** Play on from a parked position by the labels of the options taken. */
function played(from: Parked, file: string, what: string, labels: readonly (string | RegExp)[]): Parked {
  let r = from.result
  for (const label of labels) {
    if (r.continue.kind !== 'ask') throw new Error(`${file}: nothing is asked where "${String(label)}" was wanted`)
    const offered = r.continue.actions
    const pick = offered.find((a) => (typeof label === 'string' ? a['label'] === label : label.test(String(a['label']))))
    if (pick === undefined) {
      throw new Error(`${file}: "${String(label)}" is not offered, only: ${offered.map((a) => String(a['label'])).join(' | ')}`)
    }
    r = applyExternal(r, pick, registry)
  }
  return { ...from, file, what, result: r }
}

/** Two more from inside the Summit the offer leads to: its Call to Order, and a deal half drawn up. */
function inside(offer: Parked, suffix: string): Parked[] {
  const ask = offer.result.continue
  if (ask.kind !== 'ask') throw new Error('the offer is not a question')
  const caller = ask.faction
  const rival = offer.result.state.factions.find((f) => f !== caller)!
  const order = played(offer, `summit-call-to-order${suffix}.json`, `${caller}'s Call to Order`, ['Call a Summit'])
  const deal = played(
    order,
    `summit-deal-drafted${suffix}.json`,
    `${caller} drawing up a deal with ${rival}: three actions in it, one that a later one depends on`,
    [
      'Open the Negotiations',
      `Offer ${rival} a deal`,
      `${caller} promises ${rival} a Favor`,
      new RegExp(`^${caller} cedes a ship in `),
      `${rival} returns a Favor to ${caller}`,
    ],
  )
  return [order, deal]
}

/**
 * The Magnate's four: the Merchant League's gain on a declaration, the Magnate's floor in a
 * Summit with the most to export, and with the most on the card to trade, and the dice before a
 * Fate Crisis with the most on the card to discard. The player gains whenever the card offers, which is what puts
 * resources on it to trade and to lose.
 */
function magnate(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', blue: 'magnate' }
  type Key = 'gain' | 'export' | 'trade' | 'crisis'
  const best: Partial<Record<Key, Parked & { score: number }>> = {}
  const keep = (key: Key, score: number, found: Parked): void => {
    const held = best[key]
    if (score > 0 && (held === undefined || score > held.score)) best[key] = { ...found, score }
  }
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const on = leagueTokens(r.state).length
      const gain = ask.actions.filter((a) => a.type === 'campaign/league-gain')
      if (gain.length > 0 && (gain[0]!['gained'] as number) === 0) {
        keep('gain', 1 + on, {
          file: 'magnate-league-gain.json',
          what: `blue, the Magnate, has declared an ambition: the Merchant League may gain 2 resources (${on} on it now)`,
          seed,
          options,
          result: r,
        })
      }
      if (ask.faction === 'blue' && ask.actions.some((a) => a.type === 'campaign/summit-pass')) {
        const held = heldTokens(r.state.resources, slotsOf(r.state, 'blue')).length
        if (ask.actions.some((a) => a.type === 'campaign/summit-export')) {
          keep('export', held, {
            file: 'magnate-summit-export.json',
            what: `blue, the Magnate, has the floor in a Summit's Negotiations, with ${held} resources to export`,
            seed,
            options,
            result: r,
          })
        }
        keep('trade', on, {
          file: 'magnate-summit-trade.json',
          what: `blue, the Magnate, has the floor in a Summit's Negotiations, with ${on} resources on the Merchant League to trade`,
          seed,
          options,
          result: r,
        })
      }
      const { step } = campaignState(r.state)
      if (step?.kind === 'roll' && step.fate.length > 0 && ask.actions.some((a) => a.type === EVENT_CONTINUE)) {
        keep('crisis', on, {
          file: 'magnate-fate-crisis.json',
          what: `stopped on the event dice, with ${on} resources on the Merchant League for its Fate Crisis to discard`,
          seed,
          options,
          result: r,
        })
      }
      r = applyExternal(r, gain.length > 0 ? gain[(seed + i) % gain.length]! : summiteer(ask, seed, i), registry)
    }
  }
  return (['gain', 'export', 'trade', 'crisis'] as const).map((key) => {
    const found = best[key]
    if (found === undefined) throw new Error(`no Magnate game reached its ${key}`)
    return found
  })
}

/**
 * The Advocate's three: the Advocate at a Move with Recover on offer, at a Prelude with a Guild
 * card's own Prelude action open to them under Guild Overseers, and anyone asked to secure a
 * Court card with a card attached to it. The player takes Recover and Guild card Preludes
 * whenever they are offered, and secures whatever it can, which is what puts cards above the
 * row and takes them off it again.
 */
function advocate(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', blue: 'advocate' }
  type Key = 'recover' | 'prelude' | 'attached'
  const best: Partial<Record<Key, Parked & { score: number }>> = {}
  const keep = (key: Key, score: number, found: Parked): void => {
    const held = best[key]
    if (score > 0 && (held === undefined || score > held.score)) best[key] = { ...found, score }
  }
  const attachedSlots = (r: RuleResult): number[] =>
    [0, 1, 2, 3, 4].filter((n) => attachedTo(r.state, n) !== undefined)
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const recover = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'recover')
      const onto = ask.actions.filter((a) => a.type === 'campaign/recover')
      const preludes = ask.actions.filter((a) => a.type === 'turn/prelude-guild' && a['ability'] !== 'relic-fence')
      const above = attachedSlots(r)
      if (recover !== undefined) {
        const slots = recoverSlots(r.state).length
        keep('recover', slots + above.length * 3, {
          file: 'advocate-recover.json',
          what: `blue, the Advocate, is at a Move with Guild Investigators' Recover on offer (${slots} Court cards to attach to)`,
          seed,
          options,
          result: r,
        })
      }
      if (ask.faction === 'blue' && preludes.length > 0) {
        keep('prelude', preludes.length, {
          file: 'advocate-prelude.json',
          what: `blue, the Advocate, is at a Prelude with ${preludes.length} Guild card Prelude action(s) open under Guild Overseers`,
          seed,
          options,
          result: r,
        })
      }
      const securing = ask.actions.filter((a) => a.type === 'action/secure' && above.includes(a['slot'] as number))
      if (securing.length > 0) {
        keep('attached', securing.length * 10 + above.length, {
          file: 'advocate-attached.json',
          what: `${ask.faction} may secure a Court card with a Guild card attached to it`,
          seed,
          options,
          result: r,
        })
      }
      const secure = ask.actions.filter((a) => a.type === 'action/secure')
      const pick =
        recover ??
        onto[(seed + i) % Math.max(onto.length, 1)] ??
        preludes[(seed + i) % Math.max(preludes.length, 1)] ??
        secure[(seed + i) % Math.max(secure.length, 1)] ??
        summiteer(ask, seed, i)
      r = applyExternal(r, pick, registry)
    }
  }
  return (['recover', 'prelude', 'attached'] as const).map((key) => {
    const found = best[key]
    if (found === undefined) throw new Error(`no Advocate game reached its ${key}`)
    return found
  })
}

/**
 * The Caretaker's four: the Caretaker at an Influence with Golem Beacon's Awaken on offer, a
 * player at a Prelude with an Awake Golem to spend, a player choosing which rival a spent Golem
 * goes to, and the Caretaker taking rivals' Golems with Stone-Speakers. The player takes Awaken,
 * spends Golems and ends its turn with Stone-Speakers whenever it can, and otherwise moves and
 * plays as the Summit player does.
 */
function caretaker(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', blue: 'caretaker' }
  type Key = 'awaken' | 'spend' | 'place' | 'stone'
  const best: Partial<Record<Key, Parked & { score: number }>> = {}
  const keep = (key: Key, score: number, found: Parked): void => {
    const held = best[key]
    if (score > 0 && (held === undefined || score > held.score)) best[key] = { ...found, score }
  }
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const awaken = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'awaken')
      const spends = ask.actions.filter((a) => a.type === 'campaign/golem-spend')
      const places = ask.actions.filter((a) => a.type === 'campaign/golem-place')
      const stoneEnd = ask.actions.find((a) => a.type === 'campaign/stone-end')
      const takes = ask.actions.filter((a) => a.type === 'campaign/stone-take')
      if (awaken !== undefined) {
        keep('awaken', golemsInPlay(r.state).filter((g) => golemGate(r.state, g) !== undefined).length, {
          file: 'caretaker-awaken.json',
          what: 'blue, the Caretaker, is at an Influence with Golem Beacon\'s Awaken on offer',
          seed,
          options,
          result: r,
        })
      }
      if (spends.length > 0) {
        keep('spend', spends.length * 10 + (ask.faction === 'blue' ? 0 : 1), {
          file: 'caretaker-spend.json',
          what: `${ask.faction} is at a Prelude with ${spends.length} Awake Golem(s) to spend`,
          seed,
          options,
          result: r,
        })
      }
      if (places.length > 0) {
        keep('place', places.length, {
          file: 'caretaker-place.json',
          what: `${ask.faction} chooses which of ${places.length} rivals a spent or discarded Golem goes to`,
          seed,
          options,
          result: r,
        })
      }
      if (takes.length > 0) {
        keep('stone', takes.length, {
          file: 'caretaker-stone.json',
          what: `blue, the Caretaker, has ended their turn with Stone-Speakers: ${takes.length} Golem(s) with rivals to take`,
          seed,
          options,
          result: r,
        })
      }
      const pick =
        awaken ??
        stoneEnd ??
        spends[(seed + i) % Math.max(spends.length, 1)] ??
        takes[(seed + i) % Math.max(takes.length, 1)] ??
        summiteer(ask, seed, i)
      r = applyExternal(r, pick, registry)
    }
  }
  return (['awaken', 'spend', 'place', 'stone'] as const).map((key) => {
    const found = best[key]
    if (found === undefined) throw new Error(`no Caretaker game reached its ${key}`)
    return found
  })
}

/**
 * The Partisan's three: the Partisan at an Influence with Informants' Spy on offer, a rival choosing
 * which of their tied highest cards to give back, and the Partisan offered a seize by Provoking
 * Outrage. The player spies and seizes whenever it can, and otherwise plays as the Summit player
 * does.
 */
function partisan(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', blue: 'partisan' }
  type Key = 'spy' | 'return' | 'seize'
  const best: Partial<Record<Key, Parked & { score: number }>> = {}
  const keep = (key: Key, score: number, found: Parked): void => {
    const held = best[key]
    if (score > 0 && (held === undefined || score > held.score)) best[key] = { ...found, score }
  }
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const spy = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'spy')
      const returns = ask.actions.filter((a) => a.type === 'campaign/spy-return')
      const seizes = ask.actions.filter((a) => a.type === 'campaign/partisan-seize')
      if (spy !== undefined) {
        keep('spy', 1, {
          file: 'partisan-spy.json',
          what: 'blue, the Partisan, is at an Influence with Informants\' Spy on offer',
          seed,
          options,
          result: r,
        })
      }
      if (returns.length > 1) {
        keep('return', returns.length, {
          file: 'partisan-return.json',
          what: `${ask.faction} chooses which of ${returns.length} tied cards to give blue back for Informants`,
          seed,
          options,
          result: r,
        })
      }
      if (seizes.length > 0) {
        keep('seize', seizes.length, {
          file: 'partisan-seize.json',
          what: `blue, the Partisan, may seize by Provoking Outrage with ${seizes.length} resource type(s)`,
          seed,
          options,
          result: r,
        })
      }
      const pick =
        spy ?? (seizes.length > 0 && (seed + i) % 3 === 0 ? seizes[(seed + i) % seizes.length] : undefined) ?? summiteer(ask, seed, i)
      r = applyExternal(r, pick, registry)
    }
  }
  return (['spy', 'return', 'seize'] as const).map((key) => {
    const found = best[key]
    if (found === undefined) throw new Error(`no Partisan game reached its ${key}`)
    return found
  })
}

/**
 * The Admiral's one: blue, the Admiral, resolving Use Imperial Foundries with a ship to replace.
 * The player takes a starport at setup and otherwise plays as the Summit player does.
 */
function admiral(): Parked[] {
  // No Steward, so the Admiral is the First Regent: the seats left take the next fates in order.
  const fates: Partial<Record<FactionId, FateId>> = { red: 'partisan', yellow: 'founder', blue: 'admiral', white: 'magnate' }
  let best: (Parked & { score: number }) | undefined
  // And a Move with Imperial ships to move alone, preferring one that runs on along the gates.
  let alone: (Parked & { score: number }) | undefined
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const picks = ask.actions.filter((a) => a.type === 'campaign/imperial-pick')
      const runs = picks.filter((a) => String(a['label']).endsWith('and further')).length
      const score = runs * 100 + picks.length
      if (picks.length > 0 && (alone === undefined || score > alone.score)) {
        alone = {
          file: 'admiral-alone.json',
          what: 'blue, the Admiral, is at a Move with Imperial ships to move alone',
          seed,
          options,
          result: r,
          score,
        }
      }
      const replaces = ask.actions.filter((a) => a.type === 'campaign/foundry' && a['ship'] !== undefined)
      if (replaces.length > 0 && (best === undefined || replaces.length > best.score)) {
        best = {
          file: 'admiral-foundry.json',
          what: 'blue, the Admiral, resolves Use Imperial Foundries at a starport with ships to replace',
          seed,
          options,
          result: r,
          score: replaces.length,
        }
      }
      const starport = ask.actions.find((a) => a.type === 'campaign/place' && a['piece'] === 'Starport')
      r = applyExternal(r, starport ?? replaces[0] ?? summiteer(ask, seed, i), registry)
    }
  }
  if (best === undefined) throw new Error('no Admiral game reached Use Imperial Foundries with a ship to replace')
  if (alone === undefined) throw new Error('no Admiral game reached a Move with Imperial ships to move alone')
  return [alone, best]
}

/** The ask without its follows with a Faithful card, unless those are all there is. */
function keepingFaithful(ask: Ask): Ask {
  const follow = /^turn\/(surpass|pivot|copy)$/
  const kept = ask.actions.filter((a) => !(follow.test(a.type) && String(a['card']).startsWith('Faithful-')))
  return kept.length > 0 ? { ...ask, actions: kept } : ask
}

/**
 * The Believer's three: blue at an Influence with Teach on offer, the most Guild cards to teach
 * onto kept; a lead with a Faithful card in hand, both its sides on offer; and blue, having led a
 * Faithful card, at a declaration Faithful Disciples gives one more pip for. Blue influences and
 * secures a card it taught, teaches when it can, and leads a Faithful card it holds rather than
 * following with one; otherwise everyone plays as the Summit player does.
 */
function believer(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', blue: 'believer' }
  const best: Partial<Record<'teach' | 'lead' | 'disciples', Parked & { score: number }>> = {}
  const keep = (key: 'teach' | 'lead' | 'disciples', score: number, found: Parked): void => {
    const held = best[key]
    if (score > 0 && (held === undefined || score > held.score)) best[key] = { ...found, score }
  }
  const faithful = (a: Action): boolean => String(a['card']).startsWith('Faithful-')
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const teach = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'teach')
      if (teach !== undefined) {
        keep('teach', teachSlots(r.state, 'blue').length, {
          file: 'believer-teach.json',
          what: "blue, the Believer, is at an Influence with Spreading the Faith's Teach on offer",
          seed,
          options,
          result: r,
        })
      }
      const leads = ask.actions.filter((a) => a.type === 'turn/lead' && faithful(a))
      if (leads.length > 0) {
        keep('lead', leads.length, {
          file: 'believer-lead.json',
          what: `${ask.faction} may lead a Faithful card on its Zeal or its Wisdom side`,
          seed,
          options,
          result: r,
        })
      }
      // A declaration Faithful Disciples gives one more action pip for.
      const declares = ask.faction === 'blue' ? ask.actions.filter((a) => a.type === 'ambition/declare') : []
      const blessed = declares.find((a) =>
        applyExternal(r, a, registry).state.log.includes('blue gained one more action pip with Faithful Disciples'),
      )
      if (blessed !== undefined) {
        keep('disciples', 1, {
          file: 'believer-disciples.json',
          what: `blue, the Believer, has led a Faithful card and declaring ${String(blessed['ambition'])} gains one more action pip with Faithful Disciples`,
          seed,
          options,
          result: r,
        })
      }
      // Once a card is taught, blue influences it and secures it, so the Faithful card reaches a hand.
      const taught = (a: Action): boolean => attachedTo(r.state, a['slot'] as number)?.startsWith('Faithful-') === true
      const onTaught = (type: string): Action | undefined => ask.actions.find((a) => a.type === type && taught(a))
      const secure = ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Secure')
      const securesTaught = (a: Action): boolean => {
        const next = applyExternal(r, a, registry).continue
        return next.kind === 'ask' && next.actions.some((b) => b.type === 'action/secure' && taught(b))
      }
      const pick =
        (ask.faction === 'blue' && secure !== undefined && securesTaught(secure) ? secure : undefined) ??
        onTaught('action/secure') ??
        onTaught('action/influence') ??
        teach ??
        ask.actions.find((a) => a.type === 'campaign/teach') ??
        ask.actions.find((a) => a.type === 'turn/lead' && faithful(a)) ??
        // Blue keeps its Faithful cards to lead, where Faithful Disciples applies; others play them freely.
        ask.actions.find((a) => ask.faction !== 'blue' && (a.type === 'turn/pivot' || a.type === 'turn/surpass') && faithful(a)) ??
        summiteer(ask.faction === 'blue' ? keepingFaithful(ask) : ask, seed, i)
      r = applyExternal(r, pick, registry)
    }
  }
  return (['teach', 'lead', 'disciples'] as const).map((key) => {
    const found = best[key]
    if (found === undefined) throw new Error(`no Believer game reached its ${key}`)
    return found
  })
}

/** Whether Act I has ended: the fates are resolved when it does. */
const actEnded = (r: RuleResult): boolean => Object.keys(campaignState(r.state).resolutions).length > 0

/**
 * The end of Act I: a four-fate game on its last question, where every choice ends the act and
 * each fate's Resolution card resolves. Preferred: one where a failed objective's Power changes
 * who leads, then one where objectives were both completed and failed, then completed. The same
 * game, played on to the choice of fate for Act II, is the second save. Both are under the
 * development option, which deals the whole set: with four fates built for Act II, a table of four
 * is otherwise dealt one each and has no choice to make.
 */
function actEnd(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate', white: 'admiral' }
  let best: (Parked & { score: number; ended: RuleResult }) | undefined
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates), dev: { dealUnbuiltFates: true } })
    let r = startGame(options, registry)
    for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && actOne(r); i++) {
      const ask = r.continue
      const next = applyExternal(r, summiteer(ask, seed, i), registry)
      if (!actEnded(r) && actEnded(next)) {
        const ends = ask.actions.every((a) => actEnded(applyExternal(r, a, registry)))
        const leader = (power: Partial<Record<FactionId, number>>): FactionId =>
          r.state.factions.reduce((a, b) => ((power[b] ?? 0) > (power[a] ?? 0) ? b : a))
        const before = leader(r.state.power)
        const after = leader(campaignState(next.state).actPower)
        const resolved = Object.values(campaignState(next.state).resolutions).map((cards) => cards?.at(-1))
        const done = resolved.filter((x) => x?.completed === true).length
        const both = done > 0 && done < resolved.length
        const score = (after !== before ? 100 : 0) + (both ? 50 : 0) + done * 10
        if (ends && (best === undefined || score > best.score)) {
          best = { file: 'act-end.json', what: 'the last choice of Act I: any choice resolves the fates', seed, options, result: r, score, ended: next }
        }
      }
      r = next
    }
  }
  if (best === undefined) throw new Error('no four-fate game reached a last question where every choice ends Act I')

  // On from the act's end to the first choice of fate, answering anything before it.
  let choosing = best.ended
  while (choosing.continue.kind === 'ask' && choosing.continue.actions[0]!.type !== 'campaign/choose-fate') {
    choosing = applyExternal(choosing, choosing.continue.actions[0]!, registry)
  }
  if (choosing.continue.kind !== 'ask') throw new Error('the act ended without a choice of fate')
  return [
    best,
    {
      file: 'act-choose-fate.json',
      what: `the choice of fate for Act II, ${choosing.continue.faction}'s first`,
      seed: best.seed,
      options: best.options,
      result: choosing,
    },
  ]
}

/**
 * Act II, under the development option that deals fates not built for it, which are played inert
 * (docs/24 decision 7): a four-fate game walked through Act I to the stop between the acts, and
 * the same game on to the first question of Act II's first chapter.
 */
function actTwo(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate', white: 'admiral' }
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates), dev: { dealUnbuiltFates: true } })
    let r = startGame(options, registry)
    let between: RuleResult | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      if (between === undefined && ask.actions.some((a) => a.type === 'campaign/act-setup')) between = r
      if (r.state.act === 2 && r.state.chapter === 1) {
        return [
          { file: 'act-two-begin.json', what: `the stop between Acts I and II, with ${actTwoFates(between!.state, 'nextFates')}`, seed, options, result: between! },
          { file: 'act-two-chapter-one.json', what: `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`, seed, options, result: r },
        ]
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  throw new Error('no game reached Act II under the development option')
}

/**
 * Act III, under the development option, as too few of its fates are built (docs/30 PR T1): a
 * four-fate game played to the campaign's end, on a choice of a fate for Act III with a fate to
 * keep among the cards, then on the stop between Acts II and III, then on the campaign's last
 * question, where every choice ends it. Of the games that have all three, the one with the most
 * objectives completed, a fate of Act I kept throughout counting as one more.
 */
function actThree(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'partisan', yellow: 'believer', blue: 'magnate', white: 'founder' }
  let best: { score: number; saves: Parked[] } | undefined
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = recordRulesVersion(
      campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates), dev: { dealUnbuiltFates: true } }),
    )
    let r = startGame(options, registry)
    let choosing: Parked | undefined
    let between: RuleResult | undefined
    let last = r
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      last = r
      const { state } = r
      const held = campaignState(state).fates[ask.faction]
      const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === held)
      if (kept !== undefined && state.act === 2 && choosing === undefined) {
        const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
        choosing = {
          file: 'act-three-choose.json',
          what: `${ask.faction}, who completed the ${FATE[held!].name}'s objective in Act II, choosing a fate for Act III: to keep it, or the ${drawn.join(' or the ')}`,
          seed,
          options,
          result: r,
        }
      }
      if (state.act === 2 && ask.actions.some((a) => a.type === 'campaign/act-setup')) between = r
      r = applyExternal(r, kept ?? summiteer(ask, seed, i), registry)
    }
    if (r.continue.kind !== 'gameOver' || r.state.act !== 3 || choosing === undefined || between === undefined) continue
    const ends = last.continue.kind === 'ask' && last.continue.actions.every((a) => applyExternal(last, a, registry).continue.kind === 'gameOver')
    const done = Object.values(campaignState(r.state).resolutions).flatMap((cards) => cards ?? []).filter((x) => x.completed).length
    const score = done + (SEATS.some((f) => campaignState(r.state).fates[f] === fates[f]) ? 1 : 0)
    if (!ends || (best !== undefined && score <= best.score)) continue
    best = {
      score,
      saves: [
        choosing,
        { file: 'act-three-begin.json', what: `the stop between Acts II and III, with ${actTwoFates(between.state, 'nextFates')}`, seed, options, result: between },
        {
          file: 'act-three-end.json',
          what: `the last question of the campaign, with ${actTwoFates(last.state, 'fates')}: any choice ends it, and ${r.continue.winners[0]} wins`,
          seed,
          options,
          result: last,
        },
      ],
    }
  }
  if (best === undefined) throw new Error('no game kept a fate for Act III and ended on a question where every choice ends the campaign')
  return best.saves
}

/**
 * The Flagship's Resettle, as Act III is set up under the development option (docs/30 PR T2): a
 * player with a Flagship and a "C" fate asked whether to, then placing the city and the starport,
 * then placing ships. Everyone takes a Flagship fate for Act II where they are dealt one. Of the
 * games tried, the one with the most built on the Flagship board that asks all three.
 */
function resettling(): Parked[] {
  let best: { built: number; saves: Parked[] } | undefined
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS), dev: { dealUnbuiltFates: true } }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const yes = ask.actions.find((a) => a.type === 'campaign/flagship-resettle')
      if (yes === undefined) {
        const flagship = ask.actions.find((a) => a.type === 'campaign/choose-fate' && FLAGSHIP_FATES.includes(a['fate'] as FateId))
        if (r.state.act === 3 && r.state.chapter > 0) break
        r = applyExternal(r, flagship ?? summiteer(ask, seed, i), registry)
        continue
      }
      const who = ask.faction
      const built = boardPieces(r.state, who).length
      const fate = FATE[campaignState(r.state).fates[who]!].name
      const building = applyExternal(r, yes, registry)
      let shipping = building
      while (shipping.continue.kind === 'ask' && shipping.continue.actions[0]!.type === 'campaign/flagship-resettle-build') {
        const { actions } = shipping.continue
        shipping = applyExternal(shipping, actions[(seed * 7 + shipping.state.journal.length) % actions.length]!, registry)
      }
      const asked = shipping.continue.kind === 'ask' && shipping.continue.actions[0]!.type === 'campaign/flagship-resettle-ship'
      if (asked && (best === undefined || built > best.built)) {
        const parked = (file: string, what: string, result: RuleResult): Parked => ({ file, what, seed, options, result })
        best = {
          built,
          saves: [
            parked('flagship-resettle.json', `${who}, who has a Flagship with ${built} built on its board and is now the ${fate}, may Resettle or keep it`, r),
            parked('flagship-resettle-build.json', `${who} has Resettled, and places a city and a starport`, building),
            parked('flagship-resettle-ship.json', `${who} places ships in systems with their pieces, until 8 are on the map`, shipping),
          ],
        }
      }
      r = applyExternal(r, ask.actions.find((a) => a !== yes)!, registry)
    }
  }
  if (best === undefined) throw new Error('no game had a player Resettle a Flagship and place both buildings and a ship')
  return best.saves
}

/**
 * What a position is worth to the Overlord: both counts of the objective, the Outrages behind them,
 * and Power.
 */
function feared(state: GameState, faction: FactionId): number {
  const { resources, planets } = fearAlone(state, faction)
  const outrages = state.outraged[faction]?.length ?? 0
  return resources.length * 10 + planets.length * 20 + Math.min(outrages, 3) * 9 - Math.max(0, outrages - 3) * 4 + (state.power[faction] ?? 0)
}

/** `actions` thinned evenly to `most` of them, less any that only leaves the question. */
const someOf = (actions: readonly Action[], most: number): readonly Action[] => {
  const real = actions.filter((a) => !/cancel|back|skip/.test(a.type))
  return real.length <= most ? real : Array.from({ length: most }, (_, i) => real[Math.floor((i * real.length) / most)]!)
}

/** What a position is worth to one player, for `ruling` to play for. */
type Worth = (state: GameState, faction: FactionId) => number

/** The most a position is `worth` that up to `depth` more answers of the player's own come to. */
function mostWorth(r: RuleResult, faction: FactionId, depth: number, worth: Worth): number {
  const here = worth(r.state, faction)
  if (depth === 0 || r.continue.kind !== 'ask' || r.continue.faction !== faction) return here
  // A line that comes to the same sooner is the better one.
  return Math.max(here, ...someOf(r.continue.actions, 8).map((a) => mostWorth(applyExternal(r, a, registry), faction, depth - 1, worth) - 0.01))
}

/**
 * The seeded player, but they take the answer that leads to the position of the most `worth`, where
 * any does better than none: an Overlord's `feared`, a Redeemer's `gathered` or a Guardian's
 * `treasured`. It tries `most` of the answers, and `depth` more after each.
 */
function ruling(ask: Ask, r: RuleResult, seed: number, i: number, worth: Worth, most = 16, depth = 2): Action {
  let best: { action: Action; value: number } | undefined
  for (const action of someOf(ask.actions, most)) {
    const value = mostWorth(applyExternal(r, action, registry), ask.faction, depth, worth)
    if (value > (best?.value ?? worth(r.state, ask.faction))) best = { action, value }
  }
  return best?.action ?? summiteer(ask, seed, i)
}

/**
 * The seeded player, but they battle whenever they can, with the most assault dice, and provoke
 * what Outrage they can by it.
 */
function raging(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const outrages = (state: GameState): number => state.outraged[ask.faction]?.length ?? 0
  const rolls = ask.actions.filter((a) => a.type === 'battle/roll')
  return (
    ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Battle') ??
    [...rolls].sort((a, b) => Number(b['assault'] ?? 0) - Number(a['assault'] ?? 0))[0] ??
    ask.actions.find((a) => a.type.startsWith('battle/') && outrages(applyExternal(r, a, registry).state) > outrages(r.state)) ??
    summiteer(ask, seed, i)
  )
}

/**
 * The Overlord (docs/30 PR T3), under the development option until enough "C" fates are built. One
 * save is its setup's question, in a game of four: a planet, whose type's Outrage is provoked. The
 * others are from games of two, in which both players battle through Acts I and II, and one who
 * comes out of them with an Outrage takes the Overlord and plays for its objective: the stop before
 * the Edicts that cost it Power, the end of a chapter that advances both of its counts, and the end
 * of one before the last that wins the campaign by the final objective.
 */
function overlord(): Parked[] {
  const takes = (ask: Ask): Action | undefined => ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'overlord')
  const dealt = (factions: FactionId[], seed: number): NewGameOptions =>
    recordRulesVersion(campaignOptions({ factions, seed, fates: fatesForSeats(factions), dev: { dealUnbuiltFates: true } }))

  let setup: Parked | undefined
  for (let seed = 1; seed <= SEEDS && setup === undefined; seed++) {
    const options = dealt(SEATS, seed)
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      if (r.state.act === 3 && r.state.chapter > 0 && r.state.round > 0) break
      const planets = ask.actions.filter((a) => a.type === 'campaign/overlord-outrage').length
      if (planets > 0) {
        const what = `${ask.faction}, the Overlord, at its Act III setup with no Outrage: a planet to provoke Outrage of its type and place 2 ships at (${planets} offered), or Decline`
        setup = { file: 'overlord-setup.json', what, seed, options, result: r }
        break
      }
      r = applyExternal(r, takes(ask) ?? summiteer(ask, seed, i), registry)
    }
  }
  if (setup === undefined) throw new Error('no Overlord came to its setup with no Outrage')

  const pair: FactionId[] = ['red', 'yellow']
  let edict: Parked | undefined
  let chapter: Parked | undefined
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = dealt(pair, seed)
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = r.state.act === 3 ? r.state.factions.find((f) => campaignState(r.state).fates[f] === 'overlord') : undefined
      const outrages = (f: FactionId): number => r.state.outraged[f]?.length ?? 0
      if (r.state.act === 3 && r.state.chapter > 0 && (who === undefined || outrages(who) < 2)) break
      const answer =
        (outrages(ask.faction) > 0 ? takes(ask) : undefined) ??
        (who === ask.faction ? ruling(ask, r, seed, i, feared) : r.state.act < 3 ? raging(ask, r, seed, i) : summiteer(ask, seed, i))
      const last = r
      r = applyExternal(r, answer, registry)
      if (who === undefined) continue

      const said = r.state.log.slice(last.state.log.length)
      const parked = (file: string, what: string): Parked => ({ file, what, seed, options, result: last })
      const when = `Act III, chapter ${last.state.chapter}`
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      const cost = said.map((line) => /the Overlord, lost (\d+ Power for \d+ Outrages?)/.exec(line)?.[1]).find((x) => x !== undefined)
      if (cost !== undefined && ask.actions.length === 1) {
        edict ??= parked('overlord-edict.json', `the stop before the Edicts in ${when}: ${who}, the Overlord, loses ${cost} to Reach Rejects Overlord`)
      }
      const advanced = said.map((line) => /advanced their objective (\d+) for (having Outraged .* controlling .*): (\d+) to go$/.exec(line)).find((x) => x != null)
      if (advanced == null) continue
      const [, by, why, left] = advanced
      if (r.continue.kind !== 'gameOver') {
        chapter ??= parked('overlord-chapter.json', `the end of ${when}: ${press} scores it, and ${who}, the Overlord, advances their objective ${by} for ${why}, with ${left} to go`)
      } else if (r.continue.reason.includes('final objective') && last.state.chapter < CHAPTERS_IN_ACT[3]) {
        if (edict === undefined || chapter === undefined) throw new Error('an Overlord won before one paid the Edict and advanced both counts')
        return [setup, edict, chapter, parked('overlord-wins.json', `the end of ${when}: ${press} scores it, and ${who}, the Overlord, wins the campaign with their final objective complete`)]
      }
    }
  }
  throw new Error('no Overlord won the campaign by the final objective before the last chapter')
}

/** The Redeemer, in Act III. */
const redeemerOf = (state: GameState): FactionId | undefined =>
  state.act === 3 ? state.factions.find((f) => campaignState(state).fates[f] === 'redeemer') : undefined

/** What a position is worth to the Redeemer: Relics, a scoring's advance, wins and Power. */
function gathered(state: GameState, faction: FactionId): number {
  const relics = relicsHeld(state, faction).reduce((n, { tokens }) => n + tokens.length, 0)
  const winning = state.declared.filter((d) => isWinning(state, faction, d.ambition)).length
  return relics * 10 + winning * 15 + (subduedNow(state, faction) === undefined ? 0 : 12) + (state.power[faction] ?? 0)
}

/**
 * The seeded player, but the Redeemer scraps their Relics where they may, and plays for more. A
 * battle's and a Vox card's steps are left to chance, which is quicker than reading them on.
 */
function gathering(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const scrap = ask.actions.find((a) => a.type === 'campaign/redeemer-scrap')
  if (scrap !== undefined) return scrap
  const plays = redeemerOf(r.state) === ask.faction && ask.actions.length > 1 && !/^(battle|vox|court)/.test(ask.actions[0]!.type)
  return plays ? ruling(ask, r, seed, i, gathered, 10, 1) : summiteer(ask, seed, i)
}

/**
 * The Redeemer (docs/30 PR C2), in games of two, which go on into Act III with no option: one
 * player is the Redeemer and the other the Overlord. The Redeemer plays for Relics. The stops are
 * the answer that sets the Redeemer up; the one before the Edicts that cost it Power; Rebuke of the
 * Keepers' question to the Overlord, with the most Relics; the Relics to scrap after a scoring, two
 * of them; and the last Relic it scraps to win the campaign. The question of the Relic Cartel's
 * order has no save: thousands of games did not come to it.
 */
function redeemer(): Parked[] {
  const pair: FactionId[] = ['red', 'yellow']
  let setup: Parked | undefined
  let edict: Parked | undefined
  let declare: Parked | undefined
  let scrap: Parked | undefined
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: pair, seed, fates: fatesForSeats(pair) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = redeemerOf(r.state)
      const left = who === undefined ? undefined : objectiveOf(r.state, who)
      const parked = (file: string, what: string): Parked => ({ file, what, seed, options, result: last })
      const scraps = ask.actions.filter((a) => a.type === 'campaign/redeemer-scrap')
      let last = r
      if (scraps.length > 1) {
        scrap ??= parked('redeemer-scrap.json', `the end of Act III, chapter ${r.state.chapter}: ${who} won an ambition and may scrap Relics, with ${left} to go`)
      }
      if (ask.actions.some((a) => a.type === 'campaign/rebuke-declare')) {
        declare ??= parked('redeemer-declare.json', `the Edicts in Act III, chapter ${r.state.chapter}: ${ask.faction} has the most Relics, and may declare Keeper by Rebuke of the Keepers`)
      }
      const answer = gathering(ask, r, seed, i)
      last = r
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      if (who !== undefined && said.some((line) => line.startsWith(`${who} is the Redeemer: `)) && said.some((line) => /Keeper box went back/.test(line))) {
        setup ??= parked('redeemer-setup.json', `Act III's setup: ${ask.faction}'s ${String(answer['label'])} sets up ${who}, the Redeemer, and the Relics on the Keeper box go back to the supply`)
      }
      const cost = said.map((line) => /is not winning Keeper and lost (\d+) Power/.exec(line)?.[1]).find((x) => x !== undefined)
      if (cost !== undefined && ask.actions.length === 1) {
        edict ??= parked('redeemer-edict.json', `the stop before the Edicts in Act III, chapter ${last.state.chapter}: ${who}, the Redeemer, loses ${cost} Power to Rebuke of the Keepers`)
      }
      if (r.continue.kind !== 'gameOver' || scraps.length === 0 || !r.continue.reason.includes('final objective')) continue
      if (setup === undefined || edict === undefined || declare === undefined || scrap === undefined) continue
      return [setup, edict, declare, scrap, parked('redeemer-wins.json', `the end of Act III, chapter ${last.state.chapter}: ${who}, the Redeemer, scraps a last Relic and wins the campaign with their final objective complete`)]
    }
  }
  throw new Error(`no Redeemer won by a scrap, after: ${[setup, edict, declare, scrap].map((s) => s?.file).join(', ')}`)
}

/** The Guardian, in Act III. */
const guardianOf = (state: GameState): FactionId | undefined =>
  state.act === 3 ? state.factions.find((f) => campaignState(state).fates[f] === 'guardian') : undefined

/**
 * What a position is worth to the Guardian: their planets and vault, a chapter's advance, wins and
 * Power.
 */
function treasured(state: GameState, faction: FactionId): number {
  const winning = state.declared.filter((d) => isWinning(state, faction, d.ambition)).length
  const held = greenPlanets(state, faction).length * 8 + captiveTokens(state.resources, faction).length * 12
  return held + winning * 15 + (guardedNow(state, faction)?.by ?? 0) * 6 + (state.power[faction] ?? 0)
}

/**
 * The seeded player, but the Guardian puts all they take in the vault, and plays for more as
 * `gathering` does.
 */
function keeping(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  if (ask.actions[0]!.type === 'campaign/vault') return ask.actions[0]!
  const plays = guardianOf(r.state) === ask.faction && ask.actions.length > 1 && !/^(battle|vox|court)/.test(ask.actions[0]!.type)
  return plays ? ruling(ask, r, seed, i, treasured, 10, 1) : summiteer(ask, seed, i)
}

/**
 * The Guardian (docs/30 PR C3). The setup is from a game of two, whose Tycoon box is emptied. The
 * others are from games of three, which go on into Act III with no option once three "C" fates are
 * built, and in which the Guardian plays for the vault and for planets: a question to declare that
 * offers Edenguard and not Tycoon, to the Guardian; Green Vault's question for several resources;
 * the end of a chapter that advances both counts; and the end of one that wins the campaign.
 */
function guardian(): Parked[] {
  const takes = (ask: Ask): Action | undefined => ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'guardian')
  const dealt = (factions: FactionId[], seed: number): NewGameOptions =>
    recordRulesVersion(campaignOptions({ factions, seed, fates: fatesForSeats(factions) }))

  let setup: Parked | undefined
  const pair: FactionId[] = ['red', 'yellow']
  for (let seed = 1; seed <= RARE_SEEDS && setup === undefined; seed++) {
    const options = dealt(pair, seed)
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !(r.state.act === 3 && r.state.chapter > 0); i++) {
      const ask = r.continue
      const answer = takes(ask) ?? summiteer(ask, seed, i)
      const last = r
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const back = said.map((line) => /^(.*) on the Tycoon box went back/.exec(line)?.[1]).find((x) => x !== undefined)
      if (back === undefined) continue
      setup = { file: 'guardian-setup.json', what: `Act III's setup: ${ask.faction}'s ${String(answer['label'])} sets up ${guardianOf(r.state)}, the Guardian, and ${back} on the Tycoon box go back to the supply`, seed, options, result: last }
      break
    }
  }
  if (setup === undefined) throw new Error('no Guardian of two came to its setup with a resource on the Tycoon box')

  const trio: FactionId[] = ['red', 'yellow', 'blue']
  let declare: Parked | undefined
  let vault: Parked | undefined
  let chapter: Parked | undefined
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = dealt(trio, seed)
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = guardianOf(r.state)
      if (r.state.act === 3 && r.state.chapter > 0 && who === undefined) break
      const last = r
      const parked = (file: string, what: string): Parked => ({ file, what, seed, options, result: last })
      const when = `Act III, chapter ${r.state.chapter}`
      const offers = ask.actions.filter((a) => a.type === 'ambition/declare').map((a) => String(a['ambition']))
      if (ask.faction === who && offers.includes('Edenguard')) {
        declare ??= parked('guardian-declare.json', `${when}: ${who}, the Guardian, has led a 2 and may declare Edenguard, and not Tycoon`)
      }
      const [first] = ask.actions
      if (first!.type === 'campaign/vault' && ask.actions.length > 2) {
        vault ??= parked('guardian-vault.json', `${when}: ${who}, the Guardian, has taken ${(['Material', 'Fuel'] as const).flatMap((x) => (first![x.toLowerCase()] === 0 ? [] : [`${String(first![x.toLowerCase()])} ${x}`])).join(' and ')}, and may put any of them in their Captives`)
      }
      const answer = takes(ask) ?? keeping(ask, r, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      const advanced = said.map((line) => /advanced their objective (\d+) for (.* in their Captives .* controlling .*): (\d+) to go$/.exec(line)).find((x) => x != null)
      if (advanced != null && r.continue.kind !== 'gameOver') {
        const [, by, why, left] = advanced
        chapter ??= parked('guardian-chapter.json', `the end of ${when}: ${press} scores it, and ${who}, the Guardian, advances their objective ${by} for ${why}, with ${left} to go`)
      }
      if (r.continue.kind !== 'gameOver' || !r.continue.reason.includes('final objective') || !r.continue.winners.includes(who!)) continue
      if (declare === undefined || vault === undefined || chapter === undefined) continue
      return [setup, declare, vault, chapter, parked('guardian-wins.json', `the end of ${when}: ${press} scores it, and ${who}, the Guardian, wins the campaign with their final objective complete`)]
    }
  }
  throw new Error(`no Guardian won by the final objective, after: ${[declare, vault, chapter].map((s) => s?.file).join(', ')}`)
}

/** The Naturalist, in Act III. */
const naturalistOf = (state: GameState): FactionId | undefined =>
  state.act === 3 ? state.factions.find((f) => campaignState(state).fates[f] === 'naturalist') : undefined

/**
 * What a position is worth to the Naturalist: their fresh Blight, a chapter's advance, wins and
 * Power.
 */
function gardened(state: GameState, faction: FactionId): number {
  const winning = state.declared.filter((d) => isWinning(state, faction, d.ambition)).length
  const here = gardens(state, faction).length
  return here * 10 + winning * 15 + (tendedNow(state, faction)?.by ?? 0) * 6 + (state.power[faction] ?? 0)
}

/**
 * The seeded player, but the Naturalist brings Blight along and prevents its Crises, and plays for
 * more as `gathering` does.
 */
function tending(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const [first] = ask.actions
  if (first!.type === 'campaign/blight-along' || first!.type === 'campaign/blight-prevent') return first!
  const plays = naturalistOf(r.state) === ask.faction && ask.actions.length > 1 && !/^(battle|vox|court)/.test(first!.type)
  return plays ? ruling(ask, r, seed, i, gardened, 10, 1) : summiteer(ask, seed, i)
}

/**
 * The Naturalist (docs/30 PR C4), in games of four, which go on into Act III with no option once
 * four "C" fates are built. The Naturalist plays for systems with fresh Blight. The stops are the
 * answer that sets them up; ships about to move with several Blight to take along; a Seed
 * rolled, with an agent in the Court to change it; the Blight Crises, to prevent in some of the
 * systems struck; the end of a chapter that advances the objective with Blightkin won; and the end
 * of one that wins the campaign.
 */
function naturalist(): Parked[] {
  let setup: Parked | undefined
  let along: Parked | undefined
  let wins: Parked | undefined
  let seeds: Parked | undefined
  let crises: Parked | undefined
  let chapter: Parked | undefined
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = naturalistOf(r.state)
      const last = r
      const parked = (file: string, what: string): Parked => ({ file, what, seed, options, result: last })
      const when = `Act III, chapter ${r.state.chapter}`
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      const carries = of('campaign/blight-along')
      if (carries.length > 2) {
        along ??= parked('naturalist-move.json', `${when}: ships of ${who}, the Naturalist, are about to move to ${String(carries[0]!['to'])}, and may bring any of ${Number(carries[0]!['fresh']) + Number(carries[0]!['damaged'])} Blight`)
      }
      const [place] = of('campaign/seed-place')
      if (place !== undefined && of('campaign/seed-change').length > 0) {
        seeds ??= parked('naturalist-seed.json', `${when}: ${who}, the Naturalist, has rolled ${String(place['cluster'])} for Seed, and may return an agent from the Court to change it`)
      }
      const [prevent] = of('campaign/blight-prevent')
      const [spared, struck] = ['spared', 'struck'].map((key) => (prevent?.[key] ?? []) as readonly SystemId[])
      if (spared!.length > 0 && spared!.length < struck!.length) {
        crises ??= parked('naturalist-crises.json', `the Crises in ${when}: ${who}, the Naturalist, may spend a Psionic to prevent ${spared!.length} of the ${struck!.length} Blight Crises`)
      }
      const answer = tending(ask, r, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      const next = said.map((line) => /^(\w+) is the Naturalist: /.exec(line)?.[1]).find((x) => x !== undefined)
      if (next !== undefined) {
        setup ??= parked('naturalist-setup.json', `Act III's setup in a game of four: ${press} sets up ${next}, the Naturalist, among the four fates`)
      }
      const advanced = said.map((line) => /advanced their objective (\d+) for (controlling .* Blightkin won): (\d+) to go$/.exec(line)).find((x) => x != null)
      if (advanced != null && r.continue.kind !== 'gameOver') {
        const [, by, why, left] = advanced
        chapter ??= parked('naturalist-chapter.json', `the end of ${when}: ${press} scores it, and ${who}, the Naturalist, advances their objective ${by} for ${why}, with ${left} to go`)
      }
      if (r.continue.kind === 'gameOver' && r.continue.reason.includes('final objective') && r.continue.winners.includes(who!)) {
        wins ??= parked('naturalist-wins.json', `the end of ${when}: ${press} scores it, and ${who}, the Naturalist, wins the campaign with their final objective complete`)
      }
      if (setup !== undefined && along !== undefined && seeds !== undefined && crises !== undefined && chapter !== undefined && wins !== undefined) {
        return [setup, along, seeds, crises, chapter, wins]
      }
    }
  }
  throw new Error(`not every stop of the Naturalist's was found, of: ${[setup, along, seeds, crises, chapter, wins].map((s) => s?.file).join(', ')}`)
}

/** The Survivalist, in Act III. */
const survivalistOf = (state: GameState): FactionId | undefined =>
  state.act === 3 ? state.factions.find((f) => campaignState(state).fates[f] === 'survivalist') : undefined

/**
 * What a position is worth to the Survivalist: Bunkers and Captives, a chapter's advance, wins and
 * Power.
 */
function sheltering(state: GameState, faction: FactionId): number {
  const winning = state.declared.filter((d) => isWinning(state, faction, d.ambition)).length
  const captives = contentsOf(state.figures, Location.captives(faction)).length
  return bunkerPlanets(state).length * 10 + captives * 4 + winning * 15 + (keptSafeNow(state, faction)?.by ?? 0) * 6 + (state.power[faction] ?? 0)
}

/**
 * The seeded player, but the Survivalist plays for more as `gathering` does, and their Rivals
 * battle for a Bunker where they can: in its system, with the most assault dice, and hitting it
 * first.
 */
function bunkering(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const who = survivalistOf(r.state)
  if (who === undefined) return summiteer(ask, seed, i)
  const plays = who === ask.faction && ask.actions.length > 1 && !/^(battle|vox|court)/.test(ask.actions[0]!.type)
  if (plays) return ruling(ask, r, seed, i, sheltering, 10, 1)
  const at = (a: Action): boolean => bunkerPlanets(r.state).includes(a['system'] as SystemId) && (a['enemy'] ?? who) === who
  const rolls = ask.actions.filter((a) => a.type === 'battle/roll' && at(a))
  return (
    ask.actions.find((a) => a.type === 'battle/hit' && parseFigureId(a['target'] as string).piece === 'Bunker') ??
    [...rolls].sort((a, b) => Number(b['assault'] ?? 0) - Number(a['assault'] ?? 0))[0] ??
    ask.actions.find((a) => (a.type === 'battle/system' || a.type === 'battle/target') && at(a)) ??
    summiteer(ask, seed, i)
  )
}

/**
 * The Survivalist (docs/30 PR C5), in games of four. They play for Bunkers and Captives. The stops
 * are the answer that sets them up; a Build with a Bunker on offer and several Rivals to capture
 * from; a Captive for a Rival who destroyed a Bunker to scrap; the Captives to keep before Tyrant
 * is scored; a Bunker to name in Captive Release; the end of a chapter that advances the objective
 * for an ambition won; and the end of one that wins the campaign.
 */
function survivalist(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'bunker', 'scrap', 'keep', 'release', 'chapter', 'wins'].map((stop) => `survivalist-${stop}.json`)
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = survivalistOf(r.state)
      const last = r
      const park = (stop: string, what: string): void => {
        const file = `survivalist-${stop}.json`
        if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
      }
      const when = `Act III, chapter ${r.state.chapter}`
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      const agents = (f: FactionId): number =>
        contentsOf(r.state.figures, Location.reserve(f)).filter((id) => parseFigureId(id).piece === 'Agent').length
      if (of('campaign/bunker-build').length > 1 && r.state.factions.filter((f) => f !== who && agents(f) > 0).length > 1) {
        park('bunker', `${when}: ${who}, the Survivalist, may build a Bunker on any of ${of('campaign/bunker-build').length} planets, and then captures an agent from a Rival of their choice`)
      }
      if (of('campaign/bunker-scrap').length > 1) {
        park('scrap', `${when}: ${ask.faction} destroyed a Bunker, and picks which of the Captives of ${who}, the Survivalist, to scrap`)
      }
      const [keep] = of('campaign/keep-captive')
      if (keep !== undefined) {
        park('keep', `the end of ${when}: ${who}, the Survivalist, keeps ${Number(keep['more'])} of their Captives before Tyrant is scored`)
      }
      if (of('campaign/release-name').length > 0) {
        park('release', `the Edicts in ${when}: ${ask.faction} may name a Bunker they control, for their agents back from ${who}, the Survivalist`)
      }
      const answer = bunkering(ask, r, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      const next = said.map((line) => /^(\w+) is the Survivalist: /.exec(line)?.[1]).find((x) => x !== undefined)
      if (next !== undefined) park('setup', `Act III's setup in a game of four: ${press} sets up ${next}, the Survivalist, among the four fates`)
      const advanced = said.map((line) => /advanced their objective (\d+) for (winning .* on the map): (\d+) to go$/.exec(line)).find((x) => x != null)
      if (advanced != null && r.continue.kind !== 'gameOver') {
        const [, by, why, left] = advanced
        park('chapter', `the end of ${when}: ${press} scores it, and ${who}, the Survivalist, advances their objective ${by} for ${why}, with ${left} to go`)
      }
      if (r.continue.kind === 'gameOver' && r.continue.reason.includes('final objective') && r.continue.winners.includes(who!)) {
        park('wins', `the end of ${when}: ${press} scores it, and ${who}, the Survivalist, wins the campaign with their final objective complete`)
      }
      if (found.size === files.length) return files.map((file) => found.get(file)!)
    }
  }
  throw new Error(`not every stop of the Survivalist's was found, only: ${[...found.keys()].join(', ')}`)
}

/** The Judge, in Act III. */
const judgeOf = (state: GameState): FactionId | undefined =>
  state.act === 3 ? state.factions.find((f) => campaignState(state).fates[f] === 'judge') : undefined

/** What a position is worth to the Judge: the ambitions with players tied for first, and Power. */
const evened = (state: GameState, faction: FactionId): number => (balanced(state)?.by ?? 0) * 20 + (state.power[faction] ?? 0)

/**
 * The seeded player, but the Judge plays for more as `gathering` does, and always declares by their
 * Edict. The holder of Judge's Chosen takes the Judge's ships along and attacks with them where
 * they can, and everyone raids the Judge with the most raid dice.
 */
function balancing(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const who = judgeOf(r.state)
  if (who === undefined) return summiteer(ask, seed, i)
  if (who === ask.faction) {
    const plays = ask.actions.length > 1 && !/^(battle|vox|court|campaign\/agenda)/.test(ask.actions[0]!.type)
    return plays ? ruling(ask, r, seed, i, evened, 10, 1) : summiteer(ask, seed, i)
  }
  const raids = ask.actions.filter((a) => a.type === 'battle/roll' && a['enemy'] === who)
  return (
    ask.actions.find((a) => a.type === 'campaign/judge-along' || (a.type === 'battle/target' && a['judges'] === true)) ??
    ask.actions.find((a) => a.type === 'battle/raid-take' && a['kind'] === 'piece') ??
    [...raids].sort((a, b) => Number(b['raid'] ?? 0) - Number(a['raid'] ?? 0))[0] ??
    ask.actions.find((a) => a.type === 'battle/target' && a['enemy'] === who) ??
    summiteer(ask, seed, i)
  )
}

/**
 * The Judge (docs/30 PR C6), in games of four. They play for ties. The stops are the answer that
 * sets them up; a move of the holder of Judge's Chosen that the Judge's ships may join; an attack
 * of theirs with several sides to it; a raid that may take a Trophy or a Captive of the Judge's;
 * the Edict, with several markers to declare with; The Arbiter's gifts, of a resource and of a
 * Trophy or a Captive; the end of a chapter that advances the objective; and the end of one that
 * wins the campaign.
 */
function judge(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'move', 'attack', 'raid', 'agenda', 'gifts', 'chapter', 'wins'].map((stop) => `judge-${stop}.json`)
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = judgeOf(r.state)
      const last = r
      const park = (stop: string, what: string): void => {
        const file = `judge-${stop}.json`
        if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
      }
      const when = `Act III, chapter ${r.state.chapter}`
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      const [along] = of('campaign/judge-along')
      if (along !== undefined && of('campaign/judge-along').length > 2) {
        park('move', `${when}: ${ask.faction}, with Judge's Chosen, moves to ${String(along['to'])}, and picks which of the ships of ${who}, the Judge, go too`)
      }
      if (new Set(of('battle/target').map((a) => `${String(a['judges'])} ${String(a['own'])}`)).size > 2) {
        park('attack', `${when}: ${ask.faction}, with Judge's Chosen, attacks in ${String(ask.actions[0]!['system'])}, with their own ships, the ships of ${who}, the Judge, or both`)
      }
      if (of('battle/raid-take').length > 3 && of('battle/raid-take').some((a) => a['kind'] === 'piece')) {
        park('raid', `${when}: ${ask.faction} raids ${who}, the Judge, whose Trophies and Captives cost 1 key each`)
      }
      if (of('campaign/agenda-ambition').length > 0 && r.state.ambitionable.length > 1) {
        park('agenda', `the Edicts in ${when}: ${who}, the Judge, may declare any ambition, with any of ${r.state.ambitionable.length} markers, and then gives Judge's Chosen`)
      }
      const gives = of('campaign/arbiter-give')
      if (gives.some((a) => a['what'] === 'resource') && gives.some((a) => a['what'] !== 'resource')) {
        park('gifts', `the end of ${when}: ${who}, the Judge, may give rivals what they hold before the ambitions are scored`)
      }
      const answer = balancing(ask, r, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      const next = said.map((line) => /^(\w+) is the Judge: /.exec(line)?.[1]).find((x) => x !== undefined)
      if (next !== undefined) park('setup', `Act III's setup in a game of four: ${press} sets up ${next}, the Judge, among the four fates`)
      const advanced = said.map((line) => /advanced their objective (\d+) for (players tied .*): (\d+) to go$/.exec(line)).find((x) => x != null)
      if (advanced != null && r.continue.kind !== 'gameOver') {
        const [, by, why, left] = advanced
        park('chapter', `the end of ${when}: ${press} scores it, and ${who}, the Judge, advances their objective ${by} for ${why}, with ${left} to go`)
      }
      if (r.continue.kind === 'gameOver' && r.continue.reason.includes('final objective') && r.continue.winners.includes(who!)) {
        park('wins', `the end of ${when}: ${press} scores it, and ${who}, the Judge, wins the campaign with their final objective complete`)
      }
      if (found.size === files.length) return files.map((file) => found.get(file)!)
    }
  }
  throw new Error(`not every stop of the Judge's was found, only: ${[...found.keys()].join(', ')}`)
}

/** The Gate Wraith, in Act III. */
const gateWraithOf = (state: GameState): FactionId | undefined =>
  state.act === 3 ? state.factions.find((f) => campaignState(state).fates[f] === 'gate-wraith') : undefined

/**
 * What a position is worth to the Gate Wraith: the Passages, the Twisted Passage and ships there,
 * starports to break gates from, wins, and Power.
 */
function haunting(state: GameState, faction: FactionId): number {
  const own = (at: string, piece: string): number =>
    contentsOf(state.figures, at).filter((id) => parseFigureId(id).color === faction && parseFigureId(id).piece === piece).length
  const ports = state.board.systems.reduce((n, s) => n + own(Location.system(s), 'Starport'), 0)
  const winning = state.declared.filter((d) => isWinning(state, faction, d.ambition)).length
  return (
    passagesOnMap(state) * 40 +
    (passageControlled(state, faction)?.by ?? 0) * 8 +
    (passagesOnMap(state) === 0 ? 0 : own(Location.system(TWISTED_PASSAGE), 'Ship')) * 3 +
    ports * 4 +
    winning * 12 +
    (state.power[faction] ?? 0)
  )
}

const gateBeside = (s: SystemId): SystemId => `${system(s).cluster}-Gate`

/**
 * Whether a player has a ship and a starport at a planet, and its cluster's gate is still to break.
 */
const mayBreak = (state: GameState, who: FactionId, s: SystemId): boolean =>
  s !== gateBeside(s) && s !== TWISTED_PASSAGE && !(state.board.broken ?? []).includes(gateBeside(s)) &&
  shipsBeside(state, who, s) > 0 && catapultPorts(state, who, s).length > 0

/**
 * The seeded player, but the Gate Wraith breaks a gate whenever it may, and plays for more as
 * `gathering` does. Everyone secures Passage Storms, and moves by it, where they can.
 */
function collapsing(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const breaks = ask.actions.find((a) => a.type === 'campaign/launch' && a['launch'] !== NO_LAUNCH)
  if (breaks !== undefined) return breaks
  const storming = ask.actions.find((a) => a.type === 'campaign/storms-done')
  if (storming !== undefined && ask.actions.length > 1) return ask.actions[0]!
  const who = gateWraithOf(r.state)
  if (who === ask.faction) {
    const ready = r.state.board.systems.filter((s) => mayBreak(r.state, who, s))
    const breaking = (a: Action): boolean =>
      ready.includes(a['from'] as SystemId) && a['to'] === gateBeside(a['from'] as SystemId)
    const into = ask.actions.find((a) => /^action\/move-(pick|ships)$/.test(a.type) && breaking(a))
    const take = ready.length === 0 ? undefined : ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Move')
    if (into !== undefined || take !== undefined) return (into ?? take)!
  }
  const slot = stormsAt(r.state)
  const secure = ask.actions.find((a) => a.type === 'action/secure' && slot !== undefined && a['slot'] === slot)
  if (secure !== undefined) return secure
  const plays = who === ask.faction && ask.actions.length > 1 && !/^(battle|vox|court)/.test(ask.actions[0]!.type)
  return plays ? ruling(ask, r, seed, i, haunting, 10, 1) : summiteer(ask, seed, i)
}

/**
 * The Gate Wraith (docs/30 PR C7), in games of four. They play for Passages and the center of the
 * map. The stops are the gate their setup breaks; what a Catapult that breaks another loses; ships
 * in the Twisted Passage with a move to make and two gates broken; Passage Storms to attach to a
 * Court card; its moves, once secured; its Crisis; the end of a chapter that advances the objective
 * for both an ambition and the Twisted Passage; and the end of one that wins the campaign.
 */
function gateWraith(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'launch', 'passage', 'attach', 'storms', 'crisis', 'chapter', 'wins'].map((stop) => `gate-wraith-${stop}.json`)
  // Of the Catapults that may break a gate, the one with the most to choose from is kept.
  let most = 1
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = gateWraithOf(r.state)
      const last = r
      const park = (stop: string, what: string): void => {
        const file = `gate-wraith-${stop}.json`
        if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
      }
      const when = `Act III, chapter ${r.state.chapter}`
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      const broken = r.state.board.broken ?? []
      if (of('campaign/passage-place').length > 0) {
        park('setup', `Act III's setup in a game of four: ${who}, the Gate Wraith, picks the gate their first Passage goes on`)
      }
      const [launch] = of('campaign/launch')
      if (launch !== undefined && of('campaign/launch').length > most) {
        most = of('campaign/launch').length
        found.delete('gate-wraith-launch.json')
        park('launch', `${when}: ${who}, the Gate Wraith, moves from ${String(launch['from'])} into ${String(launch['to'])}, and picks what the Catapult that breaks it loses, or to break nothing`)
      }
      const out = of('action/move-pick').filter((a) => a['from'] === TWISTED_PASSAGE)
      if (out.length > 0 && broken.length > 1 && of('campaign/storms-done').length === 0) {
        park('passage', `${when}: ${ask.faction} moves, with ships in the Twisted Passage and Passages on ${broken.length} gates`)
      }
      if (of('campaign/storms-attach').length > 0) {
        park('attach', `${when}: Passage Storms was drawn into the Court, and ${ask.faction}, with the initiative, picks the card to attach it to`)
      }
      if (out.length > 0 && of('campaign/storms-done').length > 0) {
        park('storms', `${when}: ${ask.faction} secured the card with Passage Storms, and may move ships from the Twisted Passage to any planets`)
      }
      const step = campaignState(r.state).step
      if (of(EVENT_CONTINUE).length > 0 && step?.kind === 'court' && step.card === PASSAGE_STORMS && step.systems.length > 0) {
        park('crisis', `the Crises in ${when}: the Court Crisis of Passage Storms has hit each piece in the Twisted Passage`)
      }
      const answer = collapsing(ask, r, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      const advanced = said.flatMap((line) => {
        const [, by, why, left] = /advanced their objective (\d+) for (winning|controlling) .* Passages? on the map: (\d+) to go$/.exec(line) ?? []
        return by === undefined ? [] : [{ by: Number(by), why, left }]
      })
      if (new Set(advanced.map((a) => a.why)).size === 2 && r.continue.kind !== 'gameOver') {
        const by = advanced.reduce((n, a) => n + a.by, 0)
        park('chapter', `the end of ${when}: ${press} scores it, and ${who}, the Gate Wraith, advances their objective ${by} for ambitions won and for controlling the Twisted Passage, with ${advanced.at(-1)!.left} to go`)
      }
      if (r.continue.kind === 'gameOver' && r.continue.reason.includes('final objective') && r.continue.winners.includes(who!)) {
        park('wins', `the end of ${when}: ${press} scores it, and ${who}, the Gate Wraith, wins the campaign with their final objective complete`)
      }
      if (found.size === files.length) return files.map((file) => found.get(file)!)
    }
  }
  throw new Error(`not every stop of the Gate Wraith's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * What a position is worth to the Conspirator: how near their objective is, the Conspiracies face
 * down, cards to refill the Court with, and Power.
 */
function plotted(state: GameState, faction: FactionId): number {
  const placed = placedConspiracies(state).length
  return (
    placed * 12 +
    (placed === 0 ? 0 : conspiraciesUnscored(state) * 4) -
    (objectiveOf(state, faction) ?? 0) * 10 +
    Math.min(securedCards(state, faction).length, 3) * 3 +
    (state.power[faction] ?? 0)
  )
}

/** The seeded player, but the Conspirator plays for more as `gathering` does. */
function plotting(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const plays = conspirator(r.state) === ask.faction && ask.actions.length > 1 && !/^(battle|vox|court)/.test(ask.actions[0]!.type)
  return plays ? ruling(ask, r, seed, i, plotted, 10, 1) : summiteer(ask, seed, i)
}

/**
 * The Conspirator (docs/30 PR C8), in games of four. They play for Conspiracies. The stops are the
 * answer that sets them up; an ambition to declare with a card they lead; the Conspiracy to put face
 * down, with some there already; the Guild card to refill the Court with; a Rival's guess, with
 * several to guess at and one guessed wrong before; the end of a chapter that reveals one that is
 * right and one that is wrong, and advances the objective; the end of one that moves it back; and
 * the end of one that wins the campaign.
 */
function conspiracy(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'declare', 'place', 'refill', 'guess', 'chapter', 'back', 'wins'].map((stop) => `conspirator-${stop}.json`)
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = conspirator(r.state)
      const last = r
      const park = (stop: string, what: string): void => {
        const file = `conspirator-${stop}.json`
        if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
      }
      const when = `Act III, chapter ${r.state.chapter}`
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      const placed = placedConspiracies(r.state)
      if (ask.faction === who && of('ambition/declare').length > 0) {
        park('declare', `${when}: ${who}, the Conspirator, leads a card and may declare an ambition, with a Conspiracy and no marker`)
      }
      const [token] = of('campaign/conspiracy-place')
      if (token !== undefined && placed.length > 1) {
        park('place', `${when}: ${who}, the Conspirator, chooses in secret the Conspiracy to put on ${String(token['ambition'])}, with ${placed.length} face down`)
      }
      if (of('campaign/conspirator-card').length > 1) {
        park('refill', `${when}: ${who}, the Conspirator, secured a card, and may refill the Court with one of ${of('campaign/conspirator-card').length} Guild cards of theirs`)
      }
      if (of('campaign/foil-guess').length > 0 && placed.length > 2 && placed.some((c) => c.ruledOut.length > 0)) {
        park('guess', `${when}: ${ask.faction} secured a card that lets them guess one of the ${placed.length} Conspiracies of ${who}, the Conspirator`)
      }
      const answer = plotting(ask, r, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      const next = said.map((line) => /^(\w+) is the Conspirator: /.exec(line)?.[1]).find((x) => x !== undefined)
      if (next !== undefined) park('setup', `Act III's setup in a game of four: ${press} sets up ${next}, the Conspirator, among the four fates`)
      const revealed = said.filter((line) => /^The Conspiracy on /.test(line))
      const [, by, left] = said.map((line) => /advanced their objective (\d+) for .*Conspirac.*: (\d+) to go$/.exec(line)).find((m) => m !== null) ?? []
      const [, back, more] = said.map((line) => /objective went back (\d+) for .*Conspirac.*: (\d+) to go$/.exec(line)).find((m) => m !== null) ?? []
      const [right, wrong] = ['right', 'wrong'].map((how) => revealed.filter((line) => line.endsWith(`: ${how}`)).length) as [number, number]
      if (by !== undefined && right > 0 && wrong > 0 && r.continue.kind !== 'gameOver') {
        park('chapter', `the end of ${when}: ${press} scores it, and of the Conspiracies of ${who}, the Conspirator, ${right} is right and ${wrong} wrong, which advances their objective ${by}, with ${left} to go`)
      }
      if (back !== undefined) {
        park('back', `the end of ${when}: ${press} scores it, and the objective of ${who}, the Conspirator, goes back ${back} for Conspiracies proved wrong, with ${more} to go`)
      }
      if (r.continue.kind === 'gameOver' && r.continue.reason.includes('final objective') && r.continue.winners.includes(who!)) {
        park('wins', `the end of ${when}: ${press} scores it, and ${who}, the Conspirator, wins the campaign with their final objective complete`)
      }
      if (found.size === files.length) return files.map((file) => found.get(file)!)
    }
  }
  throw new Error(`not every stop of the Conspirator's was found, only: ${[...found.keys()].join(', ')}`)
}

/** The Hegemon kept into Act III. */
const HOSTS: FateId = 'hegemon'

/**
 * What a position is worth to the Hegemon. In Act II, Banners on the map, one ready to be planted, and
 * an ambition being won, which count them twice. In Act III, Captives, damaged ships to capture,
 * Banners and Power.
 */
function heralded(state: GameState, faction: FactionId): number {
  const banners = bannersOnMap(state)
  const power = state.power[faction] ?? 0
  if (state.act === 3) {
    const captives = contentsOf(state.figures, Location.captives(faction)).length
    return captives * 6 + pacifiable(state, faction).length * 5 + banners * 4 + power
  }
  const winning = state.declared.some((d) => isWinning(state, faction, d.ambition))
  return banners * 20 + (plantable(state, faction) === undefined ? 0 : 8) + (winning ? 6 : 0) + power / 4
}

/**
 * The seeded player, but the Hegemon plants in Act II, uses their cards in Act III, and plays for more
 * as `gathering` does. And anyone goes after Against Hegemony while it is in the Court.
 */
function hosting(ask: Ask, r: RuleResult, seed: number, i: number): Action {
  const { state } = r
  const against = slotsInCourt(state).filter((n) => contentsOf(state.courtCards, CourtPile.slot(n)).some((card) => rulesOf(card) === AGAINST_HEGEMONY))
  const secure = ask.actions.find((a) => /^action\/(secure|influence)$/.test(a.type) && against.includes(a['slot'] as number))
  if (secure !== undefined) return secure
  if (against.length > 0) {
    const take = ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Secure') ?? ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Influence')
    if (take !== undefined && (seed + i) % 2 === 0) return take
  }
  if (state.act < 2 || campaignState(state).fates[ask.faction] !== HOSTS || ask.actions.length < 2) return summiteer(ask, seed, i)
  const card = ask.actions.find((a) => a.type === 'campaign/hegemon-plant' || (a.type === 'action/guild-alt' && /^(pacify|manipulate)$/.test(String(a['alt']))))
  if (card !== undefined) return card
  return /^(battle|vox|court)/.test(ask.actions[0]!.type) ? summiteer(ask, seed, i) : ruling(ask, r, seed, i, heralded, 10, 1)
}

/**
 * The Hegemon kept into Act III (docs/30 PR L1), in games of four where they complete Act II's
 * objective. The stops are the answer that sets them up; Pacify on offer; the Captives to keep; the
 * hand Mind Managers looks at; and the ends of a chapter that fulfills one grand ambition, and of one
 * that fulfills both. The last stop is from a game where they failed: a Banner to take as a Trophy, by
 * a player who secured Against Hegemony.
 */
function happyHosts(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'pacify', 'keep', 'minds', 'one', 'both', 'against'].map((stop) => `happy-hosts-${stop}.json`)
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) }))
    let r = startGame(options, registry)
    let hegemon: FactionId | undefined
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const last = r
      const park = (stop: string, what: string): void => {
        const file = `happy-hosts-${stop}.json`
        if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
      }
      const when = `Act III, chapter ${r.state.chapter}`
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      if (r.state.act === 2) hegemon = r.state.factions.find((f) => campaignState(r.state).fates[f] === HOSTS)
      // A game with nothing left to find in it.
      if (r.state.act > 1 && hegemon === undefined && of('campaign/choose-fate').length === 0) break
      const kept = r.state.act === 3 && campaignState(r.state).fates[hegemon!] === HOSTS
      if (r.state.act === 3 && !kept && found.has(files.at(-1)!)) break
      if (kept && ask.faction === hegemon) {
        const who = `${hegemon}, the Hegemon,`
        const ships = pacifiable(r.state, hegemon).length
        if (ships > 1 && ask.actions.some((a) => a['alt'] === 'pacify')) {
          park('pacify', `${when}: ${who} is at a Secure with Pacify on offer, for ${ships} damaged ships they control`)
        }
        if (of('campaign/keep-captive').length > 1) {
          park('keep', `${when}: ${who} picks the Captives to keep before Tyrant is scored: ${ask.actions.map((a) => String(a['label'])).join(', ')}`)
        }
        if (of('campaign/manipulate').length > 0) {
          park('minds', `${when}: ${who} picks whose hand Mind Managers looks at`)
        }
      }
      if (of('campaign/hegemony-take').length > 0) {
        park('against', `${when}: ${ask.faction} secured Against Hegemony, and may take ${of('campaign/hegemony-take').length === 1 ? 'a Banner they control as a Trophy' : `Banners at ${of('campaign/hegemony-take').length} planets as Trophies`}`)
      }
      const choice = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === HOSTS)
      const answer = choice ?? hosting(ask, r, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      if (said.some((line) => /is the Hegemon: Form One Body/.test(line))) {
        park('setup', `Act III's setup in a game of four: ${press} sets up ${hegemon}, the Hegemon, whose Act II objective is complete`)
      }
      const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
      if (paid !== undefined && r.continue.kind !== 'gameOver') {
        const [, how, power] = paid as unknown as [string, string, string]
        park(how, `the end of ${when}: ${press} scores it, and ${hegemon}, the Hegemon, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
      }
      if (found.size === files.length) return files.map((file) => found.get(file)!)
    }
  }
  throw new Error(`not every stop of the kept Hegemon's was found, only: ${[...found.keys()].join(', ')}`)
}

/** The Partisan kept into Act III. */
const BLOC: FateId = 'partisan'

/**
 * The seeded player, but red, the Partisan, declares, secures where they can and seizes, and in Act
 * III Surpasses instead in every other chapter, and places their agent. Their Rivals secure in Acts
 * I and II, and seize only in Act I and only from red, who then gets it back: any other seize would
 * leave them Outraged in more. Everyone goes after the Imperial Council while a card is attached to
 * it.
 */
function sowing(ask: Ask, state: GameState, seed: number, i: number): Action {
  const of = (type: string, action?: string): Action[] =>
    ask.actions.filter((a) => a.type === type && (action === undefined || a['action'] === action))
  const council = [...of('action/secure'), ...of('action/influence')].filter((a) => a['slot'] === COUNCIL_SLOT)
  const picks = [
    of('campaign/sow'),
    ...(ask.faction !== 'red'
      ? [state.act === 1 && state.initiativeOrder[0] === 'red' ? of('turn/seize') : of('turn/skip-seize')]
      : [
          of('ambition/declare'),
          of('turn/bards-declare'),
          ...(state.act === 3 && state.chapter % 2 === 1 ? [of('turn/skip-seize'), of('turn/surpass')] : [of('campaign/partisan-seize')]),
        ]),
    ...(attachedCards(state, COUNCIL_SLOT).length === 0 ? [] : [council]),
    ...(ask.faction === 'red' || state.act < 3 ? [of('action/secure'), of('action/take', 'Secure'), of('action/take', 'Influence')] : []),
  ].find((some) => some.length > 0)
  return picks === undefined ? summiteer(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
}

/**
 * The Partisan kept into Act III (docs/30 PR L2), in games of three where red completes the
 * objectives of Acts I and II. The stops are the answer that sets them up; Sower of Division's
 * question; the answer that has Guilds Decry Terror attach Diplomatic Fiasco to the Imperial
 * Council; that Council to secure with it; Terror Strike's Crisis, with pieces destroyed; and the
 * ends of a chapter that fulfills one grand ambition, and of one that fulfills both.
 */
function powerBloc(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'sow', 'decry', 'council', 'strike', 'one', 'both'].map((stop) => `power-bloc-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  for (let seed = 1; seed <= RARE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, { red: BLOC }) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const last = r
      const park = (stop: string, what: string): void => {
        const file = `power-bloc-${stop}.json`
        if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
      }
      const when = `Act III, chapter ${r.state.chapter}`
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      const kept = campaignState(r.state).fates['red'] === BLOC
      // A game red did not complete an act's objective in has nothing to find.
      if (!kept && r.state.act > 1 && of('campaign/choose-fate').length === 0) break
      if (r.state.act === 3) {
        const slots = of('campaign/sow').length
        if (slots > 0) {
          park('sow', `${when}: red, the Partisan, took the initiative by Surpassing, and may place an agent on one of ${slots} empty Outrage slots`)
        }
        const step = campaignState(r.state).step
        if (step?.kind === 'court' && rulesOf(step.card) === TERROR_STRIKE && (step.systems ?? []).length > 0) {
          park('strike', `${when}: the Court Crisis of Terror Strike, which destroyed damaged pieces in ${step.systems!.join(' and ')}`)
        }
      }
      const answer =
        ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === BLOC) ?? sowing(ask, r.state, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      if (said.some((line) => /is the Partisan: Form a Dominant Power Bloc/.test(line))) {
        park('setup', `Act III's setup in a game of three: ${press} sets up red, the Partisan, whose Act II objective is complete`)
      }
      if (said.some((line) => /^Guilds Decry Terror: .* attached to the Imperial Council/.test(line))) {
        park('decry', `the Edicts of ${when}: ${press} has Guilds Decry Terror attach Diplomatic Fiasco to the Imperial Council`)
      }
      if (answer.type === 'action/secure' && said.some((line) => /also took Diplomatic Fiasco/.test(line))) {
        park('council', `${when}: ${ask.faction} is at a Secure with the Imperial Council on offer, and Diplomatic Fiasco attached to it`)
      }
      const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
      if (paid !== undefined && r.continue.kind !== 'gameOver') {
        const [, how, power] = paid as unknown as [string, string, string]
        park(how, `the end of ${when}: ${press} scores it, and red, the Partisan, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
      }
      if (found.size === files.length) return files.map((file) => found.get(file)!)
    }
  }
  throw new Error(`not every stop of the kept Partisan's was found, only: ${[...found.keys()].join(', ')}`)
}

/** The Planet Breaker kept into Act III. */
const BREAKER: FateId = 'planet-breaker'

/**
 * The seeded player, but the Planet Breaker plays as `hammering` has them, or in every third game
 * plays as anyone else and so fails; and anyone goes after Planet-Eater Loose while it is in the
 * Court, with 3 agents or more on it before they secure it.
 */
function breakingThrough(ask: Ask, state: GameState, seed: number, i: number): Action {
  const loose = slotsInCourt(state).find((n) => contentsOf(state.courtCards, CourtPile.slot(n))[0] === PLANET_EATER_LOOSE)
  if (loose !== undefined) {
    const manned = contentsOf(state.figures, Location.court(loose)).length >= EATER_HITS
    const at = (type: string): Action | undefined => ask.actions.find((a) => a.type === type && a['slot'] === loose)
    const taking = (action: string): Action | undefined => ask.actions.find((a) => a.type === 'action/take' && a['action'] === action)
    const next = manned
      ? (at('action/secure') ?? at('action/influence') ?? taking('Secure') ?? taking('Influence'))
      : (at('action/influence') ?? taking('Influence'))
    if (next !== undefined) return next
  }
  return seed % 3 === 0 || state.act < 2 ? summiteer(ask, seed, i) : hammering(ask, state, planetBreakerOf(state), seed, i)
}

/**
 * The Planet Breaker kept into Act III (docs/30 PR L3), in games of three where they complete Act
 * II's objective. The stops are the answer that sets them up, and the ends of a chapter that
 * fulfills one grand ambition and of one that fulfills both. The others are from games where they
 * failed, with Planet-Eater Loose in the Court: its Crisis that broke a planet; a Secure of it on
 * offer; and the dice for it on show, with the hits.
 */
function brokenWorldsKept(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'one', 'both', 'loose', 'secure', 'roll'].map((stop) => `planet-eater-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    const fails = seed % 3 === 0
    if (files.slice(fails ? 3 : 0, fails ? 6 : 3).every((file) => found.has(file))) continue
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let breaker: FactionId | undefined
    for (let i = 0; i < 4 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const last = r
      const park = (stop: string, what: string): void => {
        const file = `planet-eater-${stop}.json`
        if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
      }
      const when = `Act III, chapter ${r.state.chapter}`
      const choice = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === BREAKER)
      if (r.state.act === 2) breaker = r.state.factions.find((f) => campaignState(r.state).fates[f] === BREAKER)
      // A game with nothing to find in it: nobody drew the fate, or it did not go as meant.
      if (r.state.act === 2 && breaker === undefined && ask.actions[0]!.type !== 'campaign/choose-fate') break
      if (r.state.act === 3 && resolutionOf(r.state, breaker!)?.completed === fails) break
      const step = campaignState(r.state).step
      if (step?.kind === 'court' && step.card === PLANET_EATER_LOOSE && (step.systems ?? []).length > 0) {
        park('loose', `${when}: the Court Crisis of Planet-Eater Loose, which broke ${step.systems!.join(' and ')}`)
      }
      if (step?.kind === 'subdue') {
        park('roll', `${when}: the dice of ${step.faction}, who secured Planet-Eater Loose: ${step.hits} of the ${step.needs} hits it takes`)
      }
      const at = ask.actions.find((a) => a.type === 'action/secure' && contentsOf(r.state.courtCards, CourtPile.slot(a['slot'] as number))[0] === PLANET_EATER_LOOSE)
      if (at !== undefined) {
        const agents = contentsOf(r.state.figures, Location.court(at['slot'] as number)).length
        if (agents >= EATER_HITS) park('secure', `${when}: ${ask.faction} is at a Secure with Planet-Eater Loose on offer, and ${agents} agents on it`)
      }
      const answer = choice ?? breakingThrough(ask, r.state, seed, i)
      r = applyExternal(r, answer, registry)
      const said = r.state.log.slice(last.state.log.length)
      const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
      if (said.some((line) => /is the Planet Breaker: Break the Worlds/.test(line))) {
        park('setup', `Act III's setup in a game of three: ${press} sets up ${breaker}, the Planet Breaker, whose Act II objective is complete`)
      }
      const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
      if (paid !== undefined && r.continue.kind !== 'gameOver') {
        const [, how, power] = paid as unknown as [string, string, string]
        park(how, `the end of ${when}: ${press} scores it, and ${breaker}, the Planet Breaker, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
      }
      if (found.size === files.length) return files.map((file) => found.get(file)!)
    }
  }
  throw new Error(`not every stop of the kept Planet Breaker's was found, only: ${[...found.keys()].join(', ')}`)
}

/** The Blight Speaker kept into Act III. */
const SPEAKER: FateId = 'blight-speaker'

/**
 * The seeded player, but the Blight Speaker Spawns whenever they can and replenishes beside fresh
 * Blight, and in Act III goes after Blight Reapers in the Court, Harvests with it, and uses Anger.
 * In every third game all play as anyone else, so the Blight Speaker fails.
 */
function gorging(ask: Ask, state: GameState, speaker: FactionId | undefined, seed: number, i: number): Action {
  if (seed % 3 === 0 || state.act < 2) return summiteer(ask, seed, i)
  const angry = ask.actions.find((a) => a.type === 'campaign/anger-go')
  if (angry !== undefined && (angry['systems'] as readonly SystemId[]).length === 0) return summiteer(ask, seed, i)
  const alt = ask.actions.find((a) => a.type === 'action/guild-alt' && ['spawn', 'anger', 'reap'].includes(String(a['alt'])))
  const reapers = slotsInCourt(state).find((n) => contentsOf(state.courtCards, CourtPile.slot(n))[0] === BLIGHT_REAPERS)
  const at = (type: string): Action | undefined => ask.actions.find((a) => a.type === type && a['slot'] === reapers)
  const taking = (action: string): Action | undefined => ask.actions.find((a) => a.type === 'action/take' && a['action'] === action)
  const next =
    ask.faction !== speaker
      ? undefined
      : state.act === 2
        ? taking('Build')
        : (reapers === undefined ? undefined : (at('action/secure') ?? at('action/influence') ?? taking('Secure') ?? taking('Influence'))) ??
          (hasGuild(state, ask.faction, BLIGHT_REAPERS) && reapable(state, ask.faction).length > 0 ? taking('Tax') : undefined) ??
          taking('Battle')
  return angry ?? alt ?? besideFreshBlight(state, ask) ?? next ?? summiteer(ask, seed, i)
}

/**
 * The Blight Speaker kept into Act III (docs/30 PR L4), in games of three where they complete Act
 * II's objective, with Act III played over `KEPT_TRIES` times from each. The stops are the answer
 * that sets them up; Anger's roll, with a resource to change it; Harvest's systems to click; and
 * the ends of a chapter that fulfills one grand ambition and of one that fulfills both. The Crisis
 * of Blight Purge that paid someone is from either kind of game, and that of Blight Panic, with a
 * player to pick which agents return, from one where they failed.
 */
function gorgedBlight(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'anger', 'harvest', 'one', 'both', 'purge', 'panic'].map((stop) => `blight-hunger-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    const fails = seed % 3 === 0
    const wanted = (): boolean => files.slice(fails ? 5 : 0, fails ? 7 : 5).some((file) => !found.has(file))
    if (!wanted()) continue
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let speaker: FactionId | undefined
    /** Played on by the seeded player of `salt`, to the start of Act III or, from there, to the end. */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < 3 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const park = (stop: string, what: string): void => {
          const file = `blight-hunger-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${r.state.chapter}`
        const choice = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === SPEAKER)
        if (r.state.act === 2) speaker = r.state.factions.find((f) => campaignState(r.state).fates[f] === SPEAKER)
        // A game with nothing to find in it: nobody drew the fate, or it did not go as meant.
        if (r.state.act === 2 && speaker === undefined && ask.actions[0]!.type !== 'campaign/choose-fate') return undefined
        const go = ask.actions.find((a) => a.type === 'campaign/anger-go')
        const strikes = (go?.['systems'] ?? []) as readonly SystemId[]
        if (strikes.length > 0 && ask.actions.length > 1) {
          park('anger', `${when}: the roll of ${ask.faction}'s Anger, with a Blight Crisis in ${strikes.join(' and ')}, or a resource to spend to change it`)
        }
        const reaps = ask.actions.filter((a) => a.type === 'campaign/reap')
        if (reaps.length > 1) park('harvest', `${when}: ${ask.faction} is at a Tax with Blight Reapers' Harvest, with ${reaps.length} systems to Harvest in`)
        const returns = ask.actions.filter((a) => a.type === 'campaign/panic-return')
        if (returns.length > 0) {
          park('panic', `${when}: the Court Crisis of Blight Panic, with ${ask.faction} to return ${String(returns[0]!['left'])} of their agents, from ${returns.length} cards`)
        }
        const step = campaignState(r.state).step
        if (step?.kind === 'court' && rulesOf(step.card) === BLIGHT_PURGE && step.lines.some((line) => / gained \d+ Power/.test(line))) {
          park('purge', `${when}: the Court Crisis of Blight Purge, which paid for Blight Trophies`)
        }
        const answer = choice ?? gorging(ask, r.state, speaker, salt, i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(last.state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Blight Speaker: Gorge the Blight/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up ${speaker}, the Blight Speaker, whose Act II objective is complete`)
        }
        const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const [, how, power] = paid as unknown as [string, string, string]
          park(how, `the end of ${when}: ${press} scores it, and ${speaker}, the Blight Speaker, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
        }
        if (last.state.act === 2 && r.state.act === 3) return r
      }
      return undefined
    }
    const begun = walk(startGame(options, registry), seed)
    if (begun === undefined || resolutionOf(begun.state, speaker!)?.completed === fails) continue
    // The same share of the tries goes to each kind of game, as `gorging` tells them by the seed.
    for (let t = 0; t < KEPT_TRIES && wanted(); t++) walk(begun, seed + 3 * BREAKING_SEEDS * t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Blight Speaker's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The Admiral's play in every act: as `admiralling`, though in Act II they first secure a card with
 * a rival Regent's agents, and attack Outlaws before anyone.
 */
function monopolizing(ask: Ask, state: GameState, seed: number, i: number): Action {
  const { regents } = campaignState(state)
  if (state.act === 2) {
    const captures = (a: Action): number =>
      contentsOf(state.figures, Location.court(a['slot'] as number)).filter((id) => {
        const { color } = parseFigureId(id)
        return color !== ask.faction && regents.some((f) => f === color)
      }).length
    const [secure] = ask.actions.filter((a) => a.type === 'action/secure').sort((x, y) => captures(y) - captures(x))
    const outlaw = ask.actions.find(
      (a) => a.type === 'battle/target' && state.factions.some((f) => f === a['enemy'] && !regents.includes(f)) && a['alone'] !== true,
    )
    const next = secure !== undefined && captures(secure) > 0 ? secure : outlaw
    if (next !== undefined) return next
  }
  return admiralling(ask, seed, i)
}

/**
 * The Admiral kept into Act III (docs/30 PR L5), in games of three where they complete the
 * objectives of Acts I and II, with Act III played over `KEPT_TRIES` times from each. The stops are
 * the answer that sets them up; the turn of a Regent whom Martial Law binds, with ships beside
 * Imperial ones; the Crisis of Mass Uprising that destroyed ships; and the end of a chapter that
 * fulfills one grand ambition. In Act II blue leaves the Empire, for the Admiral to attack.
 */
function monopolyOnForce(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'bound', 'uprising', 'one'].map((stop) => `martial-law-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'admiral', yellow: 'magnate', blue: 'advocate' }
  for (let seed = 1; seed <= ADMIRAL_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    /** Played on by the seeded player of `salt`, to the start of the next act or to the end. */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `martial-law-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        if (state.act === 3 && ask.actions.some((a) => a.type === 'action/take' && a['action'] === 'Move') && boundByMartialLaw(state, ask.faction)) {
          const beside = state.board.systems.filter(
            (s) => barredFrom(state, s).includes(ask.faction) && shipsBeside(state, ask.faction, s) > 1 && ask.actions.some((a) => a['action'] === 'Battle'),
          )
          if (beside.length > 0) {
            park('bound', `${when}: the turn of ${ask.faction}, a Regent whom Martial Law binds, with ships beside Imperial ships in ${beside.join(' and ')}`)
          }
        }
        const step = campaignState(state).step
        if (step?.kind === 'court' && rulesOf(step.card) === MASS_UPRISING && step.lines.some((line) => line.includes('every damaged ship was destroyed'))) {
          park('uprising', `${when}: the Court Crisis of Mass Uprising, which destroyed every damaged ship on the map`)
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'admiral')
        const leaves = ask.actions.find((a) => state.act === 2 && ask.faction === 'blue' && /-leave$|leave-empire$/.test(a.type))
        const answer = kept ?? leaves ?? (ask.faction === 'red' ? monopolizing(ask, state, salt, i) : summiteer(ask, salt, i))
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Admiral: Keep the Monopoly on Force/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up red, the Admiral, whose Act II objective is complete`)
        }
        const power = said.map((line) => /fulfilled one grand ambition for (\d+) Power/.exec(line)?.[1]).find((n) => n !== undefined)
        if (power !== undefined && r.continue.kind !== 'gameOver') {
          park('one', `the end of ${when}: ${press} scores it, and red, the Admiral, fulfills one grand ambition for ${power} Power`)
        }
        if (r.state.act > state.act) return resolutionOf(r.state, 'red')?.completed === true ? r : undefined
        if (state.act === 2 && campaignState(state).fates['red'] !== 'admiral' && ask.actions[0]!.type !== 'campaign/choose-fate') return undefined
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    if (two === undefined) continue
    for (let t = 0; t < KEPT_TRIES && found.size < files.length; t++) {
      const three = walk(two, seed + ADMIRAL_SEEDS * t)
      for (let u = 0; three !== undefined && u < KEPT_TRIES && found.size < files.length; u++) walk(three, seed + ADMIRAL_SEEDS * u)
    }
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Admiral's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The Advocate's play in Acts II and III: demand a card, steal one, secure one, or work toward it,
 * and declare whenever they may, which is what the Guildmasters answer. In Act I it is
 * `advocating`.
 */
function guilding(ask: Ask, state: GameState, seed: number, i: number): Action {
  if (state.act === 1) return advocating(ask, seed, i)
  const picks = [
    ask.actions.filter((a) => a.type === 'campaign/advocate-name' || a.type === 'campaign/guildmasters-steal'),
    ask.actions.filter((a) => a.type === 'action/secure'),
    ask.actions.filter((a) => a.type === 'ambition/declare'),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Secure'),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Influence'),
  ].find((some) => some.length > 0)
  return picks === undefined ? summiteer(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
}

/**
 * The Advocate kept into Act III (docs/30 PR L6), in games of three, with Act III played over
 * `KEPT_TRIES` times from each. Where red completes the objectives of Acts I and II the stops are
 * the answer that sets them up; a Guildmasters' steal; Guild Fair's Crisis, which secured a card;
 * and the ends of a chapter that fulfill one grand ambition and both. Where they fail Act II's it
 * is Guilds Withdraw's Crisis, with a Guild card to choose.
 */
function guildSupremacies(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'steal', 'fair', 'one', 'both', 'withdraw'].map((stop) => `guild-supremacy-${stop}.json`)
  const wanted = (completed: boolean): boolean => (completed ? files.slice(0, 5) : files.slice(5)).some((file) => !found.has(file))
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'advocate', yellow: 'magnate', blue: 'steward' }
  for (let seed = 1; seed <= ADVOCATE_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    /** Played on by the seeded player of `salt`, to the start of the next act or to the end. */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `guild-supremacy-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const steals = ask.actions.filter((a) => a.type === 'campaign/guildmasters-steal')
        if (steals.length > 0) {
          park('steal', `${when}: ${ask.faction} declared, and may steal ${steals.map((a) => `${courtCard(String(a['stolen'])).name} from ${String(a['from'])}`).join(' or ')} with ${courtCard(String(steals[0]!['card'])).name}`)
        }
        const buries = ask.actions.filter((a) => a.type === 'campaign/withdraw-bury')
        if (buries.length > 1) park('withdraw', `${when}: the Court Crisis of Guilds Withdraw, with ${ask.faction} to bury one of ${buries.length} Guild cards`)
        const step = campaignState(state).step
        if (step?.kind === 'court' && step.card === GUILD_FAIR && step.lines.some((line) => / secured /.test(line))) {
          park('fair', `${when}: the Court Crisis of Guild Fair, which had Guild cards secured`)
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'advocate')
        const answer = kept ?? (ask.faction === 'red' ? guilding(ask, state, salt, i) : summiteer(ask, salt, i))
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Advocate: Consolidate Guild Supremacy/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up red, the Advocate, whose Act II objective is complete`)
        }
        const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const [, how, power] = paid as unknown as [string, string, string]
          park(how, `the end of ${when}: ${press} scores it, and red, the Advocate, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
        }
        if (r.state.act > state.act) return r
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    if (two === undefined || campaignState(two.state).fates['red'] !== 'advocate') continue
    for (let t = 0; t < KEPT_TRIES && found.size < files.length; t++) {
      const three = walk(two, seed + ADVOCATE_SEEDS * t)
      if (three === undefined) continue
      const completed = resolutionOf(three.state, 'red', 2)?.completed === true
      if (completed && campaignState(three.state).fates['red'] !== 'advocate') continue
      for (let u = 0; u < KEPT_TRIES && wanted(completed); u++) walk(three, seed + ADVOCATE_SEEDS * u)
    }
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Advocate's was found, only: ${[...found.keys()].join(', ')}`)
}

/** "red the Pirate, yellow the Blight Speaker, ...": an act's fates, chosen or being played. */
function actTwoFates(state: GameState, from: 'nextFates' | 'fates'): string {
  const fates = campaignState(state)[from]
  return state.factions.map((f) => `${f} the ${FATE[fates[f]!].name}`).join(', ')
}

/**
 * Where a replenishing Blight Speaker puts a ship to have a Blight to Spawn from: a system with a
 * fresh Blight and no rival's fresh ship, which one ship of theirs then controls. Undefined when
 * the map has none left without a ship of theirs.
 */
function besideFreshBlight(state: GameState, ask: Ask): Action | undefined {
  const pieces = (s: SystemId) => contentsOf(state.figures, Location.system(s)).map((id) => ({ id, ...parseFigureId(id) }))
  const fresh = (id: string): boolean => !state.damaged.includes(id)
  return ask.actions.find((a) => {
    if (a.type !== 'campaign/blight-speaker-replenish') return false
    const here = pieces(a['system'] as SystemId)
    return (
      here.some((p) => p.piece === 'Blight' && fresh(p.id)) &&
      !here.some((p) => p.piece === 'Ship' && p.color !== ask.faction && fresh(p.id)) &&
      !here.some((p) => p.piece === 'Ship' && p.color === ask.faction)
    )
  })
}

/**
 * The Blight Speaker, the one fate built for Act II (docs/24 PR F5), under the development option
 * that lets a game reach it: a player who is dealt the Blight Speaker chooses it. One save is its
 * setup's first question, a ship to scrap. The other is the same kind of game played on until
 * Spore Ships' Spawn is on offer at a Build, the Blight Speaker having replenished beside fresh
 * Blight. Of the Spawns found, the one with the most systems to take it in is kept.
 */
function blightSpeaker(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate', white: 'admiral' }
  let setup: Parked | undefined
  let spawn: (Parked & { score: number }) | undefined
  for (let seed = 1; seed <= SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates), dev: { dealUnbuiltFates: true } })
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const who = `${ask.faction}, the Blight Speaker,`
      if (setup === undefined && ask.actions[0]!.type === 'campaign/blight-speaker-scrap') {
        setup = { file: 'blight-speaker-setup.json', what: `${who} is at its Act II setup: 2 ships to scrap, then the fleet to replenish`, seed, options, result: r }
      }
      if (ask.actions.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'spawn')) {
        const systems = spawnSystems(r.state, ask.faction).length
        const left = campaignState(r.state).objectives[ask.faction]
        if (spawn === undefined || systems > spawn.score) {
          spawn = {
            file: 'blight-speaker-spawn.json',
            what: `${who} is at a Build with Spore Ships' Spawn on offer (${systems} system(s) to Spawn in, ${left} to go)`,
            seed,
            options,
            result: r,
            score: systems,
          }
        }
      }
      const chosen = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'blight-speaker')
      r = applyExternal(r, chosen ?? besideFreshBlight(r.state, ask) ?? summiteer(ask, seed, i), registry)
    }
  }
  if (setup === undefined) throw new Error('no game dealt a Blight Speaker for Act II')
  if (spawn === undefined) throw new Error("no Blight Speaker reached a Build with Spore Ships' Spawn on offer")
  return [setup, spawn]
}

/**
 * The Pirate (docs/26 PR H1), in games of two, which deal fates built for Act II and go on into it
 * with no option. The player of the Pirate battles whenever they can, with the most raid
 * dice, takes what a raid offers, and puts it on the Hoard. One save is its setup's question, the
 * system for its Flagship. One is the Hoard's question after a steal, with a slot open. One is the
 * Pirate choosing dice where only the Pirate Fleet opens raid dice, which limit the raid: of those
 * found, the one with the most raid dice on offer, and the search ends at three.
 */
function pirate(): Parked[] {
  const pair: FactionId[] = ['red', 'yellow']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder' }
  let setup: Parked | undefined
  let stash: Parked | undefined
  let fleet: (Parked & { score: number }) | undefined
  for (let seed = 1; seed <= SEEDS && (setup === undefined || stash === undefined || (fleet?.score ?? 0) < 3); seed++) {
    const options = campaignOptions({ factions: pair, seed, fates: fatesForSeats(pair, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const pirate = r.state.factions.find((f) => campaignState(r.state).fates[f] === 'pirate' && r.state.act === 2)
      const who = `${ask.faction}, the Pirate,`
      if (setup === undefined && ask.faction === pirate && ask.actions[0]!.type === 'campaign/flagship-place') {
        setup = { file: 'pirate-setup.json', what: `${who} is at its Act II setup: a system for its Flagship (${ask.actions.length} offered)`, seed, options, result: r }
      }
      if (stash === undefined && ask.actions.some((a) => a.type === 'campaign/pirate-stash')) {
        stash = { file: 'pirate-stash.json', what: `${who} has stolen a resource and has a slot open: the Hoard or the slot`, seed, options, result: r }
      }
      const limited = ask.actions.filter((a) => a.type === 'battle/roll' && a['limited'] === true)
      const most = Math.max(0, ...limited.map((a) => Number(a['raid'])))
      if (ask.faction === pirate && most > (fleet?.score ?? 0)) {
        fleet = {
          file: 'pirate-fleet.json',
          what: `${who} choosing dice against ${String(limited[0]!['enemy'])} in ${String(limited[0]!['system'])}, where only the Pirate Fleet opens raid dice (up to ${most}): the raid after takes resources only, one for each damaged defending ship (${hoardTokens(r.state, pirate).length} on the Hoard now)`,
          seed,
          options,
          result: r,
          score: most,
        }
      }
      r = applyExternal(r, pirating(ask, r.state, pirate, seed, i), registry)
    }
  }
  if (setup === undefined) throw new Error('no game of two reached the Pirate\'s setup')
  if (stash === undefined) throw new Error('no Pirate stole a resource with a slot open')
  if (fleet === undefined) throw new Error('no Pirate had the Fleet\'s raid dice on offer')
  return [setup, stash, fleet]
}

/** The seeded player, but the Pirate battles whenever they can, with the most raid dice, and hoards what they take. */
function pirating(ask: Ask, state: GameState, pirate: FactionId | undefined, seed: number, i: number): Action {
  const onto = ask.actions.find((a) => a.type === 'campaign/pirate-stash' && a['into'] === 'hoard')
  if (onto !== undefined) return onto
  if (ask.faction === pirate) {
    const take = ask.actions.find((a) => a.type === 'battle/raid-take')
    if (take !== undefined) return take
    const battle = ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Battle')
    if (battle !== undefined) return battle
    const rolls = ask.actions.filter((a) => a.type === 'battle/roll')
    if (rolls.length > 0) return [...rolls].sort((a, b) => Number(b['raid']) - Number(a['raid']))[0]!
  }
  const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
  return summiteer(choices.length > 0 ? { ...ask, actions: choices } : ask, seed, i)
}

/**
 * The Peacekeeper (docs/28 PR B1), in games of two recorded under the rules a new game is, which
 * deal fates built for Act II and go on into it with no option. A player dealt the Peacekeeper
 * chooses it. One save is its setup's question, a ship to place to replenish the fleet. One is
 * Arsenal Keepers' question after its holder took a Weapon. One is the Edicts with the Peacekeeper
 * the First Regent, the answers of War left out. Warlord left out of a declaration needs a 7, which
 * these games do not play: the tests show it (`peacekeeper.test.ts`).
 */
function peacekeeper(): Parked[] {
  const pair: FactionId[] = ['red', 'yellow']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder' }
  const keys = ['setup', 'arsenal', 'edicts'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  for (let seed = 1; seed <= SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: pair, seed, fates: fatesForSeats(pair, fates) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
      const ask = r.continue
      const holder = r.state.act === 2 ? r.state.factions.find((f) => campaignState(r.state).fates[f] === 'peacekeeper') : undefined
      const who = `${ask.faction}, the Peacekeeper,`
      const park = (key: (typeof keys)[number], what: string): void => {
        found[key] ??= { file: `peacekeeper-${key}.json`, what, seed, options, result: r }
      }
      const chapter = `Act II, chapter ${r.state.chapter}`
      if (ask.faction === holder) {
        if (ask.actions[0]!.type === 'campaign/replenish') {
          park('setup', `${who} is at its Act II setup: a ship to place, to replenish the fleet to 8 on the map`)
        }
        if (ask.actions.some((a) => a.type === 'campaign/arsenal')) {
          park('arsenal', `${who} has taken a Weapon in ${chapter}: onto Arsenal Keepers, or kept`)
        }
        if (ask.actions.some((a) => a.type === 'campaign/policy-switch')) {
          park('edicts', `${who} is the First Regent at the Edicts in ${chapter}: ${ask.actions.map((a) => String(a['label'])).join(', ')}`)
        }
      }
      const chosen = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'peacekeeper')
      r = applyExternal(r, chosen ?? summiteer(ask, seed, i), registry)
    }
  }
  const missing = keys.filter((key) => found[key] === undefined)
  if (missing.length > 0) throw new Error(`no game of two reached the Peacekeeper's ${missing.join(', ')}`)
  return keys.map((key) => found[key]!)
}

/**
 * The Pacifist (docs/28 PR B2), in games of two recorded under the rules a new game is, as the
 * Peacekeeper's are. A player dealt the Pacifist chooses it, brings their Witnesses to a Psionic
 * planet and turns them. One save is its setup's question, a ship to place to replenish the fleet.
 * One is how many Witnesses go with a fleet. One is a Prelude with a Witness to turn and a marker
 * left to declare Empath with, the question after. One is the arranging of its slots with the Well
 * of Empathy beside them and Psionic on it.
 */
function pacifist(): Parked[] {
  const pair: FactionId[] = ['red', 'yellow']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder' }
  const keys = ['setup', 'carry', 'flip', 'well'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  for (let seed = 1; seed <= RARE_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: pair, seed, fates: fatesForSeats(pair, fates) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
      const ask = r.continue
      const holder = r.state.act === 2 ? r.state.factions.find((f) => campaignState(r.state).fates[f] === 'pacifist') : undefined
      const who = `${ask.faction}, the Pacifist,`
      const park = (key: (typeof keys)[number], what: string): void => {
        found[key] ??= { file: `pacifist-${key}.json`, what, seed, options, result: r }
      }
      const chapter = `Act II, chapter ${r.state.chapter}`
      if (holder !== undefined && ask.faction === holder) {
        if (ask.actions[0]!.type === 'campaign/replenish') {
          park('setup', `${who} is at its Act II setup: a ship to place, to replenish the fleet to 8 on the map`)
        }
        const along = ask.actions.filter((a) => a.type === 'campaign/witness-along')
        if (along.length > 2) {
          park('carry', `${who} is moving a fleet to ${String(along[0]!['to'])} in ${chapter}: how many of ${along.length - 1} Witnesses go with it`)
        }
        const flip = ask.actions.find((a) => a.type === 'campaign/witness-flip')
        if (flip !== undefined && r.state.ambitionable.length > 0) {
          park('flip', `${who} is at a Prelude in ${chapter} with a Witness to turn to Psionic at ${String(flip['system'])}`)
        }
        const well = wellTokens(r.state, holder)
        if (ask.actions.some((a) => a.type === 'resources/arrange-move' && well.includes(String(a['token'])))) {
          park('well', `${who} is arranging their slots in ${chapter}, with the Well of Empathy beside them (${well.length} Psionic on it)`)
        }
      }
      const chosen = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'pacifist')
      r = applyExternal(r, chosen ?? (ask.faction === holder ? witnessing(ask, r.state, seed, i) : summiteer(ask, seed, i)), registry)
    }
  }
  const missing = keys.filter((key) => found[key] === undefined)
  if (missing.length > 0) throw new Error(`no game of two reached the Pacifist's ${missing.join(', ')}`)
  return keys.map((key) => found[key]!)
}

/**
 * The Warden (docs/28 PR B3), in games of two recorded under the rules a new game is, as the
 * Pacifist's are. A player dealt the Warden chooses it, and whoever holds Claims of Nobility claims
 * whenever they can. One save is its setup's question, a ship to place to replenish the fleet. Two
 * are Claim Fief's questions, the Court card and then the city for the Seat, and one is the card's
 * Crisis asking its holder the first of them. One is a Lord's Tax with a Vassal's city among the
 * cities to tax. One is a battle's dice where the attack is harm under Feudal Law.
 */
function warden(): Parked[] {
  const pair: FactionId[] = ['red', 'yellow']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder' }
  const keys = ['setup', 'claim', 'seat', 'crisis', 'tax', 'harm'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  for (let seed = 1; seed <= RARE_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: pair, seed, fates: fatesForSeats(pair, fates) }))
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
      const ask = r.continue
      const holder = r.state.act === 2 ? r.state.factions.find((f) => campaignState(r.state).fates[f] === 'warden') : undefined
      const who = ask.faction === holder ? `${ask.faction}, the Warden,` : `${ask.faction}, the Warden's rival,`
      const park = (key: (typeof keys)[number], what: string): void => {
        found[key] ??= { file: `warden-${key}.json`, what, seed, options, result: r }
      }
      const chapter = `Act II, chapter ${r.state.chapter}`
      if (holder !== undefined) {
        if (ask.faction === holder && ask.actions[0]!.type === 'campaign/replenish') {
          park('setup', `${who} is at its Act II setup: a ship to place, to replenish the fleet to 8 on the map`)
        }
        const cards = ask.actions.filter((a) => a.type === 'campaign/claim-fief')
        const forced = cards[0]?.['forced'] === true
        // Taken by choice, with a city that can take the Seat, so that the second question follows.
        if (cards.length > 1 && (forced || seatCities(r.state, ask.faction).length > 0)) {
          park(forced ? 'crisis' : 'claim', `${who} ${forced ? 'must take Claim Fief at its Crisis' : 'is taking Claim Fief'} in ${chapter}: the Court card to attach Claims of Nobility to (${cards.length} free)`)
        }
        const cities = ask.actions.filter((a) => a.type === 'campaign/claim-seat')
        if (cities.length > 1) {
          park('seat', `${who} is taking Claim Fief in ${chapter}: the city for the Seat (${cities.map((a) => String(a['system'])).join(', ')})`)
        }
        const vassal = ask.actions.find((a) => a.type === 'action/tax-city' && taxesVassal(r.state, ask.faction, a))
        if (vassal !== undefined) {
          park('tax', `${who} is taxing in ${chapter}, and may tax a Vassal's city at ${String(vassal['system'])}`)
        }
        const roll = ask.actions.find((a) => a.type === 'battle/roll')
        if (roll !== undefined && harmProvokes(r.state, ask.faction, roll['enemy'] as ColorId, roll['system'] as SystemId) !== undefined) {
          park('harm', `${who} is choosing dice against ${String(roll['enemy'])} in ${String(roll['system'])} in ${chapter}: harm to its Lord or a Vassal, which provokes Outrage`)
        }
      }
      const chosen = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'warden')
      r = applyExternal(r, chosen ?? (holder === undefined ? summiteer(ask, seed, i) : claiming(ask, r.state, seed, i)), registry)
    }
  }
  const missing = keys.filter((key) => found[key] === undefined)
  if (missing.length > 0) throw new Error(`no game of two reached the Warden's ${missing.join(', ')}`)
  return keys.map((key) => found[key]!)
}

/** Whether a Tax is of a rival's city in the taxer's own Fief, which only a Lord may take. */
function taxesVassal(state: GameState, faction: FactionId, tax: Action): boolean {
  const { color } = parseFigureId(String(tax['city']))
  return state.factions.some((f) => f === color && f !== faction) && inFiefOf(state, faction, tax['system'] as SystemId)
}

/** The seeded player, but either player claims a Fief when they can, taxes, and attacks where it is harm. */
function claiming(ask: Ask, state: GameState, seed: number, i: number): Action {
  const claim = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'claim')
  if (claim !== undefined) return claim
  // Where there is one rival to attack, the system is the choice and no target is asked for.
  const rival = state.factions.find((f) => f !== ask.faction)!
  const there = (s: SystemId): boolean => contentsOf(state.figures, Location.system(s)).some((id) => parseFigureId(id).color === rival)
  const harm = ask.actions.find((a) => {
    if (a.type !== 'battle/system' && a.type !== 'battle/target') return false
    const [enemy, s] = [(a['enemy'] ?? rival) as ColorId, a['system'] as SystemId]
    return (a['enemy'] !== undefined || there(s)) && harmProvokes(state, ask.faction, enemy, s) !== undefined
  })
  if (harm !== undefined) return harm
  const take = (name: string): Action | undefined => ask.actions.find((a) => a.type === 'action/take' && a['action'] === name)
  const ripe = state.board.systems.some((s) => there(s) && harmProvokes(state, ask.faction, rival, s) !== undefined)
  const wanted = ripe || (seed + i) % 2 === 0 ? take('Battle') : take('Tax')
  return wanted ?? summiteer(ask, seed, i)
}

/** The seeded player, but the Pacifist turns Witnesses, brings two together to a Psionic planet, and fills the Well. */
function witnessing(ask: Ask, state: GameState, seed: number, i: number): Action {
  const flip = ask.actions.find((a) => a.type === 'campaign/witness-flip' || a.type === 'campaign/witness-along')
  if (flip !== undefined) return flip
  // The fleet is placed with the Witnesses, one ship each and then around again, so they may move.
  const fleet = (s: SystemId): number => contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === ask.faction).length
  const places = ask.actions.filter((a) => a.type === 'campaign/replenish' && witnessesAt(state, ask.faction, a['system'] as SystemId).length > 0)
  if (places.length > 0) return [...places].sort((a, b) => fleet(a['system'] as SystemId) - fleet(b['system'] as SystemId))[0]!
  const onto = ask.actions.find((a) => a['to'] === WELL)
  if (onto !== undefined && wellTokens(state, ask.faction).length === 0) return onto
  const holds = heldTokens(state.resources, slotsOf(state, ask.faction)).some((t) => t.startsWith('Psionic'))
  const arrange = ask.actions.find((a) => a.type === 'turn/prelude-arrange')
  if (arrange !== undefined && holds && wellTokens(state, ask.faction).length === 0) return arrange
  // Two gather first, the others going to the first of them, and then they go on together.
  const at = witnessSystems(state, ask.faction)
  const pair = at.find((s) => witnessesAt(state, ask.faction, s).length > 1)
  const goals = pair === undefined && at.length > 1 ? [at[0]!] : state.board.systems.filter((s) => planetResource(state, s) === 'Psionic')
  const far = new Map(goals.map((s) => [s, 0]))
  for (const [s, n] of far) for (const x of connectedSystems(state.board, s)) if (!far.has(x)) far.set(x, n + 1)
  const nearer = ask.actions.find((a) => {
    if (a.type !== 'action/move-pick' && a.type !== 'campaign/witness-pick') return false
    const [from, to] = [a['from'] as SystemId, a['to'] as SystemId]
    return witnessesAt(state, ask.faction, from).length > 0 && rules(state, ask.faction, from) && far.get(to)! < far.get(from)!
  })
  if (nearer !== undefined) return nearer
  const move = ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Move')
  if (move !== undefined && (seed + i) % 3 !== 0) return move
  return summiteer(ask, seed, i)
}

/**
 * The Pathfinder (docs/26 PR H2), in games of three, which reach Act II with no option now that
 * fates enough are built for it. A player dealt the Pathfinder chooses it, moves the Flagship when
 * they can, and searches whenever they can. One save is its setup's secret question, asked of the
 * player to its right on the map. The other is a Prelude with Uncovering Clues on offer: of those
 * found, the one with the most Clues on the map already, and the search ends at three.
 */
function pathfinder(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  let setup: Parked | undefined
  let search: (Parked & { score: number }) | undefined
  for (let seed = 1; seed <= SEEDS && (setup === undefined || (search?.score ?? -1) < 3); seed++) {
    const options = campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const portal = portalSearch(r.state)
      if (setup === undefined && ask.actions[0]!.type === 'campaign/pathfinder-secret') {
        setup = {
          file: 'pathfinder-setup.json',
          what: `${ask.faction}, to the right of ${portal!.pathfinder}, the Pathfinder, is choosing the Portal's planet in secret (${ask.actions.length} planets)`,
          seed,
          options,
          result: r,
        }
      }
      const searches = ask.actions.filter((a) => a.type === 'campaign/pathfinder-search')
      if (searches.length > 0 && portal !== undefined && portal.clues.length > (search?.score ?? -1) && (search?.score ?? -1) < 3) {
        search = {
          file: 'pathfinder-search.json',
          what: `${ask.faction}, the Pathfinder, is at a Prelude with Uncovering Clues on offer at ${String(searches[0]!['system'])} (${portal.clues.length} Clue(s) on the map, ${objectiveOf(r.state, ask.faction)} to go)`,
          seed,
          options,
          result: r,
          score: portal.clues.length,
        }
      }
      r = applyExternal(r, seeking(ask, portal?.pathfinder, seed, i), registry)
    }
  }
  if (setup === undefined) throw new Error('no game of three reached the Pathfinder\'s secret')
  if (search === undefined) throw new Error('no Pathfinder had Uncovering Clues on offer')
  return [setup, search]
}

/** The seeded player, but a player dealt the Pathfinder takes it, and its player moves the Flagship and searches. */
function seeking(ask: Ask, pathfinder: FactionId | undefined, seed: number, i: number): Action {
  const fate = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'pathfinder')
  if (fate !== undefined) return fate
  if (ask.faction === pathfinder) {
    const search = ask.actions.find((a) => a.type === 'campaign/pathfinder-search')
    if (search !== undefined) return search
    const slip = ask.actions.find((a) => a.type === 'campaign/slipstream' || a.type === 'campaign/slipstream-pick')
    if (slip !== undefined && (seed + i) % 3 !== 0) return slip
  }
  const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
  return summiteer(choices.length > 0 ? { ...ask, actions: choices } : ask, seed, i)
}

/**
 * The Hegemon (docs/26 PR H3), in games of four, which reach Act II with no option now that four
 * fates are built for it, and deal one of them to each player. The Hegemon plants a Banner whenever
 * it can, takes the Slipstream Drive two times in three to reach another planet, and calls on the
 * Song of the Banner when it is offered. One save is its setup's first ship to scrap, after the
 * replenish at the Flagship. One is a Prelude with Planting Banners on offer, and one a Build with
 * Call Bodies on offer: of each, the one with the most Banners on the map, and the search ends at
 * two for the first and three for the second.
 */
function hegemon(): Parked[] {
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate', white: 'admiral' }
  let setup: Parked | undefined
  let plant: (Parked & { score: number }) | undefined
  let bodies: (Parked & { score: number }) | undefined
  const done = (): boolean => setup !== undefined && (plant?.score ?? -1) >= 2 && (bodies?.score ?? -1) >= 3
  for (let seed = 1; seed <= SEEDS && !done(); seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const hegemon = r.state.factions.find((f) => campaignState(r.state).fates[f] === 'hegemon' && r.state.act === 2)
      const who = `${ask.faction}, the Hegemon,`
      const banners = bannersOnMap(r.state)
      if (setup === undefined && ask.actions[0]!.type === 'campaign/hegemon-scrap') {
        setup = { file: 'hegemon-setup.json', what: `${who} is at its Act II setup: 4 ships to scrap, the fleet replenished to 6 at its Flagship`, seed, options, result: r }
      }
      const plants = ask.actions.filter((a) => a.type === 'campaign/hegemon-plant')
      if (plants.length > 0 && banners > (plant?.score ?? -1) && (plant?.score ?? -1) < 2) {
        plant = {
          file: 'hegemon-plant.json',
          what: `${who} is at a Prelude with Planting Banners on offer at ${String(plants[0]!['system'])} (${banners} Banner(s) on the map)`,
          seed,
          options,
          result: r,
          score: banners,
        }
      }
      const calls = ask.actions.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'bodies')
      if (calls && ask.faction === hegemon && banners > (bodies?.score ?? -1) && (bodies?.score ?? -1) < 3) {
        bodies = { file: 'hegemon-song.json', what: `${who} is at a Build with Call Bodies on offer (${banners} Banners on the map)`, seed, options, result: r, score: banners }
      }
      r = applyExternal(r, heralding(ask, hegemon, seed, i), registry)
    }
  }
  if (setup === undefined) throw new Error("no game of four reached the Hegemon's setup")
  if (plant === undefined) throw new Error('no Hegemon had Planting Banners on offer')
  if (bodies === undefined) throw new Error('no Hegemon had Call Bodies on offer')
  return [setup, plant, bodies]
}

/**
 * The Planet Breaker (docs/26 PR H4), in games of three, which reach Act II with no option. A
 * player dealt the Planet Breaker takes it, sends its fleets and its Flagship onto Fragments,
 * Repairs whenever Repair Hammer is open, and places Sycophants' ships whenever offered. Four saves:
 * its setup's question, the Flagship's system, with the six Fragments on the map; a Repair with
 * Repair Hammer on offer, the most Fragments taken that a game reached; Sycophants' offer, once its
 * holder has provoked Outrage; and a Prelude with Sycophants' 3 ships on offer.
 */
function planetBreaker(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  let setup: Parked | undefined
  let repair: (Parked & { score: number }) | undefined
  let sycophants: Parked | undefined
  let prelude: Parked | undefined
  const done = (): boolean =>
    setup !== undefined && sycophants !== undefined && prelude !== undefined && (repair?.score ?? -1) >= FRAGMENTS - 1
  for (let seed = 1; seed <= SEEDS && !done(); seed++) {
    const options = campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) })
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const breaker = planetBreakerOf(r.state)
      const who = `${ask.faction}, the Planet Breaker,`
      const taken = FRAGMENTS - fragmentsOnMap(r.state).length
      if (setup === undefined && ask.faction === breaker && ask.actions[0]!.type === 'campaign/flagship-place') {
        setup = {
          file: 'planet-breaker-setup.json',
          what: `${who} is at its Act II setup: a system for its Flagship, the ${FRAGMENTS} Hammer Fragments on the map`,
          seed,
          options,
          result: r,
        }
      }
      const hammer = ask.actions.some((a) => a.type === 'action/guild-alt' && a['alt'] === 'hammer')
      if (hammer && taken > (repair?.score ?? -1)) {
        repair = {
          file: 'planet-breaker-repair.json',
          what: `${who} is at a Repair with Repair Hammer on offer at ${takeableFragments(r.state, ask.faction).join(', ')} (${taken} of ${FRAGMENTS} Fragments taken)`,
          seed,
          options,
          result: r,
          score: taken,
        }
      }
      if (sycophants === undefined && ask.actions[0]!.type === 'campaign/planet-breaker-sycophants') {
        sycophants = {
          file: 'planet-breaker-sycophants.json',
          what: `${who} has provoked Outrage: Sycophants' 2 fresh ships at a planet of that type, or Decline`,
          seed,
          options,
          result: r,
        }
      }
      if (prelude === undefined && ask.actions.some((a) => a.type === 'turn/prelude-guild' && a['card'] === 'f11-02')) {
        prelude = { file: 'planet-breaker-prelude.json', what: `${who} is at a Prelude with Sycophants' 3 ships on offer`, seed, options, result: r }
      }
      r = applyExternal(r, breaking(ask, r.state, breaker, seed, i), registry)
    }
  }
  if (setup === undefined) throw new Error("no game of three reached the Planet Breaker's setup")
  if (repair === undefined) throw new Error('no Planet Breaker had Repair Hammer on offer')
  if (sycophants === undefined) throw new Error("no Planet Breaker was offered Sycophants' ships")
  if (prelude === undefined) throw new Error("no Planet Breaker had Sycophants' Prelude on offer")
  return [setup, repair, sycophants, prelude]
}

/** The seeded player, but the Planet Breaker goes for the Fragments, Repairs for them, and takes Sycophants' ships. */
function breaking(ask: Ask, state: GameState, breaker: FactionId | undefined, seed: number, i: number): Action {
  const fate = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'planet-breaker')
  if (fate !== undefined) return fate
  if (ask.faction === breaker) {
    const own = ask.actions.find(
      (a) =>
        a.type === 'campaign/planet-breaker-repair' ||
        a.type === 'campaign/planet-breaker-sycophants' ||
        (a.type === 'action/guild-alt' && a['alt'] === 'hammer'),
    )
    if (own !== undefined) return own
    if (takeableFragments(state, breaker).length > 0) {
      const repair = ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Repair')
      if (repair !== undefined) return repair
    }
    const fragments = fragmentsOnMap(state)
    const onto = ask.actions.find((a) => typeof a['to'] === 'string' && fragments.includes(a['to'] as SystemId))
    if (onto !== undefined) return onto
    const slip = ask.actions.find((a) => a.type === 'campaign/slipstream' || a.type === 'campaign/slipstream-pick')
    if (slip !== undefined && (seed + i) % 3 !== 0) return slip
    // Battles with the most raid dice, to raze a city and so provoke Outrage, for Sycophants.
    const battle = ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Battle')
    if (battle !== undefined && (seed + i) % 2 === 0) return battle
    const rolls = ask.actions.filter((a) => a.type === 'battle/roll')
    if (rolls.length > 0) return [...rolls].sort((a, b) => Number(b['raid']) - Number(a['raid']))[0]!
    const move = ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Move')
    if (move !== undefined && (seed + i) % 2 === 0) return move
  }
  // The Planet Breaker keeps Sycophants for the Outrage, rather than spend it in a Prelude.
  const choices = ask.actions.filter(
    (a) => a.type !== 'turn/prelude-discard' && !(ask.faction === breaker && a.type === 'turn/prelude-guild' && a['card'] === 'f11-02'),
  )
  return summiteer(choices.length > 0 ? { ...ask, actions: choices } : ask, seed, i)
}

/**
 * The Partisan's Act I Resolution card, applied from rules version 8 (docs/27 section 3), in games
 * of three recorded as a new game is: Act II's first question after the Partisan completed their
 * objective, and after they failed it, with Outrage cleared where a game had some; and, in a
 * failed game, the Court Crisis of an Outrage Spreads the card put into the Court deck.
 */
function partisanResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'partisan' }
  const spreads = ['f06-13', 'f06-14']
  const cleared = "blue's Resolution: scrap Partisan Seizing and clear their Outrage ("
  let completed: Parked | undefined
  let failed: (Parked & { outrage: boolean }) | undefined
  let crisis: Parked | undefined
  const found = (): boolean => completed !== undefined && failed?.outrage === true && crisis !== undefined
  for (let seed = 1; seed <= PARTISAN_SEEDS && !found(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'blue')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done && completed === undefined) {
          const held = `blue holds Galactic Bards and the 5 Loyal cards are in the Court`
          completed = { file: 'partisan-resolution-completed.json', what: `${first}. blue completed the Partisan's objective: ${held}`, seed, options, result: r }
        }
        const outrage = r.state.log.some((l) => l.startsWith(cleared))
        if (!done && (failed === undefined || (outrage && !failed.outrage))) {
          const what = `${first}. blue failed the Partisan's objective: the Unions, Galactic Bards and the 2 Outrage Spreads are in the Court${outrage ? ", and blue's Outrage was cleared" : ''}`
          failed = { file: 'partisan-resolution-failed.json', what, seed, options, result: r, outrage }
        }
        if (done || crisis !== undefined) break
      }
      const step = campaignState(r.state).step
      if (done === false && step?.kind === 'court' && spreads.includes(step.card) && ask.actions[0]!.type === EVENT_CONTINUE) {
        crisis = { file: 'partisan-resolution-crisis.json', what: `the Court Crisis of Outrage Spreads in Act II, chapter ${r.state.chapter}`, seed, options, result: r }
        break
      }
      // Blue gives the Partisan up for the fate drawn: these saves are its cards in Act II without it.
      const drawn = ask.actions.find((a) => a.type === 'campaign/choose-fate' && ask.faction === 'blue' && a['fate'] !== 'partisan')
      r = applyExternal(r, drawn ?? summiteer(ask, seed, i), registry)
    }
  }
  if (completed === undefined) throw new Error(`no Partisan in ${PARTISAN_SEEDS} games of three completed their objective`)
  if (failed === undefined) throw new Error('no Partisan failed their objective')
  if (crisis === undefined) throw new Error('no game reached the Crisis of an Outrage Spreads')
  return [completed, failed, crisis]
}

/**
 * The Magnate's Act I Resolution card (docs/27 PR R2), in games of three with blue the Magnate,
 * recorded as a new game records them. Three saves: Act II's first question after a completed
 * objective, from a game that returned an Interest from the Court discard pile if one does; the
 * same after a failed objective, with the 5 Cartels in the Court; and a Prelude in Act II where a
 * player holding the Weapon, Psionic or Relic Cartel may steal with it.
 */
function magnateResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  const newCartels = ['f03-09', 'f03-10', 'f03-11']
  const returned = "blue's Resolution: return "
  let completed: (Parked & { interest: boolean }) | undefined
  let failed: Parked | undefined
  let steal: Parked | undefined
  const found = (): boolean => completed?.interest === true && failed !== undefined && steal !== undefined
  for (let seed = 1; seed <= MAGNATE_SEEDS && !found(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'blue')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done) {
          const interest = r.state.log.some((l) => l.startsWith(returned))
          if (completed === undefined || (interest && !completed.interest)) {
            const back = interest ? ', and an Interest is back from the Court discard pile' : ''
            const what = `${first}. blue completed the Magnate's objective: Elder Broker, Relic Fence and Prison Wardens are in the Court${back}`
            completed = { file: 'magnate-resolution-completed.json', what, seed, options, result: r, interest }
          }
          break
        }
        failed ??= {
          file: 'magnate-resolution-failed.json',
          what: `${first}. blue failed the Magnate's objective: the 5 Cartels are in the Court`,
          seed,
          options,
          result: r,
        }
        if (steal !== undefined) break
      }
      const stealing = ask.actions.find(
        (a) => a.type === 'turn/prelude-guild' && a['ability'] === 'cartel' && newCartels.includes(String(a['card'])),
      )
      if (done === false && stealing !== undefined) {
        const what = `${ask.faction} holds the ${courtCard(String(stealing['card'])).name}, at a Prelude with its steal on offer`
        steal = { file: 'magnate-resolution-steal.json', what, seed, options, result: r }
        break
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  if (completed === undefined) throw new Error(`no Magnate in ${MAGNATE_SEEDS} games of three completed their objective`)
  if (failed === undefined) throw new Error('no Magnate failed their objective')
  if (steal === undefined) throw new Error('no game reached a steal with a new Cartel')
  return [completed, failed, steal]
}

/**
 * The Founder's Act I Resolution card (docs/27 PR R3), in games of three with blue the Founder,
 * recorded as a new game records them. Four saves: Act II's first question after a completed
 * objective, with blue holding Book of Liberation and the 3 Political Intrigues in the Court; the
 * same after a failed objective, with the 4 Unions in the Court; and, from a completed game, the
 * Court Crisis of a Political Intrigue, and a Build of blue's with Free buildings on offer.
 */
function founderResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'founder' }
  const intrigues = ['f02-05', 'f02-06', 'f02-07']
  let completed: Parked | undefined
  let failed: Parked | undefined
  let crisis: Parked | undefined
  let liberated: Parked | undefined
  const found = (): boolean => completed !== undefined && failed !== undefined && crisis !== undefined && liberated !== undefined
  for (let seed = 1; seed <= FOUNDER_SEEDS && !found(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'blue')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done) {
          const held = 'blue holds Book of Liberation and the 3 Political Intrigues are in the Court'
          completed ??= { file: 'founder-resolution-completed.json', what: `${first}. blue completed the Founder's objective: ${held}`, seed, options, result: r }
        } else {
          const what = `${first}. blue failed the Founder's objective: the 2 Construction Unions and 2 Admin Unions are in the Court`
          failed ??= { file: 'founder-resolution-failed.json', what, seed, options, result: r }
          break
        }
      }
      if (done === true) {
        const step = campaignState(r.state).step
        if (crisis === undefined && step?.kind === 'court' && intrigues.includes(step.card) && ask.actions[0]!.type === EVENT_CONTINUE) {
          crisis = { file: 'founder-resolution-crisis.json', what: `the Court Crisis of Political Intrigue in Act II, chapter ${r.state.chapter}`, seed, options, result: r }
        }
        if (liberated === undefined && ask.faction === 'blue' && ask.actions.some((a) => a.type === 'campaign/free-build')) {
          const what = `blue holds Book of Liberation, at a Build in Act II, chapter ${r.state.chapter}, with Free buildings on offer`
          liberated = { file: 'founder-resolution-free-build.json', what, seed, options, result: r }
        }
        if (crisis !== undefined && liberated !== undefined) break
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  if (completed === undefined) throw new Error(`no Founder in ${FOUNDER_SEEDS} games of three completed their objective`)
  if (failed === undefined) throw new Error('no Founder failed their objective')
  if (crisis === undefined) throw new Error('no game reached the Crisis of a Political Intrigue')
  if (liberated === undefined) throw new Error('no game reached a Build with a Free building on offer')
  return [completed, failed, crisis, liberated]
}

/**
 * The Caretaker's Act I Resolution card (docs/27 PR R4), in games of three with blue the
 * Caretaker, recorded as a new game records them. Three saves: Act II's first question after a
 * completed objective, with the Golems from the map on blue's Golem Hearth and the 4 Unstable
 * cards in the Court; the same after a failed objective, with the Golems from the map scrapped
 * and the Unstable cards of those still in play, at least one, in the Court; and, from either,
 * the Court Crisis of an Unstable card.
 */
function caretakerResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'caretaker' }
  const unstable = [UNSTABLE_HARVESTER, UNSTABLE_SEEKER, UNSTABLE_PROTECTOR, UNSTABLE_WARRIOR]
  let completed: Parked | undefined
  let failed: Parked | undefined
  let crisis: Parked | undefined
  const found = (): boolean => completed !== undefined && failed !== undefined && crisis !== undefined
  for (let seed = 1; seed <= CARETAKER_SEEDS && !found(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'blue')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done) {
          const held = "the Golems from the map are on blue's Golem Hearth, and the 4 Unstable cards are in the Court"
          completed ??= { file: 'caretaker-resolution-completed.json', what: `${first}. blue completed the Caretaker's objective: ${held}`, seed, options, result: r }
        } else {
          // A Golem still in play, so an Unstable card is in the Court.
          const kept = golemsInPlay(r.state).length
          const what =
            `${first}. blue failed the Caretaker's objective: the Golems on the map were scrapped, and the Unstable ` +
            `cards of the ${kept} still in play are in the Court`
          if (kept > 0) failed ??= { file: 'caretaker-resolution-failed.json', what, seed, options, result: r }
        }
        if (crisis !== undefined) break
      }
      const step = campaignState(r.state).step
      if (done !== undefined && crisis === undefined && step?.kind === 'court' && unstable.includes(step.card) && ask.actions[0]!.type === EVENT_CONTINUE) {
        const what = `the Court Crisis of ${courtCard(step.card).name} in Act II, chapter ${r.state.chapter}`
        crisis = { file: 'caretaker-resolution-crisis.json', what, seed, options, result: r }
        break
      }
      r = applyExternal(r, summiteer(ask, seed, i), registry)
    }
  }
  if (completed === undefined) throw new Error(`no Caretaker in ${CARETAKER_SEEDS} games of three completed their objective`)
  if (failed === undefined) throw new Error('no Caretaker failed their objective')
  if (crisis === undefined) throw new Error('no game reached the Crisis of an Unstable card')
  return [completed, failed, crisis]
}

/**
 * Blue's play in Act I for the Believer's Resolution saves: teach when it can, declare when it can,
 * influence, and lead a Faithful card it holds rather than follow with one. Random play rarely
 * completes Spread the Good Word, as a win early in the act is worth 1 with the 9 on the stack.
 */
function spreading(ask: Ask, seed: number, i: number): Action {
  const faithful = (a: Action): boolean => String(a['card']).startsWith('Faithful-')
  return (
    ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'teach') ??
    ask.actions.find((a) => a.type === 'campaign/teach') ??
    ask.actions.find((a) => a.type === 'ambition/declare') ??
    ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Influence') ??
    ask.actions.find((a) => a.type === 'turn/lead' && faithful(a)) ??
    summiteer(keepingFaithful(ask), seed, i)
  )
}

/**
 * The Believer's Act I Resolution card (docs/27 PR R5), in games of three with blue the Believer,
 * recorded as a new game records them, blue playing Act I as `spreading` has it. Four saves: Act
 * II's first question after a completed objective, with blue holding The Young Light and Plot to
 * Kidnap and the Faithful cards left in the stack in the Court; the same after a failed
 * objective, with The Prodigal One and Secret Order in the Court; and, from games played on into
 * Act II, the Court Crisis of Plot to Kidnap, and a Prelude with The Young Light's or The Prodigal
 * One's placing on offer.
 */
function believerResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'believer' }
  let completed: Parked | undefined
  let failed: Parked | undefined
  let crisis: Parked | undefined
  let placing: Parked | undefined
  let playedOn = 0
  const found = (): boolean => completed !== undefined && failed !== undefined && crisis !== undefined && placing !== undefined
  for (let seed = 1; seed <= BELIEVER_SEEDS && !found(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'blue')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done) {
          const held = 'blue holds The Young Light, and Plot to Kidnap and the Faithful cards left in the stack are in the Court'
          completed ??= { file: 'believer-resolution-completed.json', what: `${first}. blue completed the Believer's objective: ${held}`, seed, options, result: r }
        } else {
          const what = `${first}. blue failed the Believer's objective: The Prodigal One, Secret Order and the Faithful cards left in the stack are in the Court`
          failed ??= { file: 'believer-resolution-failed.json', what, seed, options, result: r }
        }
        // A completed game is played on for the Crisis; a few failed ones for The Prodigal One.
        const more = (done && crisis === undefined) || (placing === undefined && playedOn < BELIEVER_PLAYED_ON)
        if (!more) break
        playedOn++
      }
      const step = campaignState(r.state).step
      if (done === true && crisis === undefined && step?.kind === 'court' && step.card === PLOT_TO_KIDNAP && ask.actions[0]!.type === EVENT_CONTINUE) {
        const what = `the Court Crisis of Plot to Kidnap in Act II, chapter ${r.state.chapter}`
        crisis = { file: 'believer-resolution-crisis.json', what, seed, options, result: r }
      }
      const offered = ask.actions.filter((a) => a.type === 'campaign/place-by')
      if (placing === undefined && offered.length > 0) {
        const what = `${ask.faction}'s Prelude in Act II, chapter ${r.state.chapter}: ${offered.map((a) => String(a['label'])).join('; ')}`
        placing = { file: 'believer-resolution-placing.json', what, seed, options, result: r }
      }
      if (done !== undefined && !((done && crisis === undefined) || placing === undefined)) break
      r = applyExternal(r, r.state.act === 1 && ask.faction === 'blue' ? spreading(ask, seed, i) : summiteer(ask, seed, i), registry)
    }
  }
  if (completed === undefined) throw new Error(`no Believer in ${BELIEVER_SEEDS} games of three completed their objective`)
  if (failed === undefined) throw new Error('no Believer failed their objective')
  crisis ??= kidnapOnFile()
  if (placing === undefined) throw new Error("no game reached a Prelude with The Young Light's or The Prodigal One's placing")
  return [completed, failed, crisis, placing]
}

/**
 * Plot to Kidnap's Crisis as the save on file has it, replayed, for when no game reaches it. The
 * one completed Believer game in `BELIEVER_SEEDS` and the 6,000 after it reached it until the
 * Steward's Resolution was applied (docs/27 PR R7): its cards in the Court deck put Plot to Kidnap
 * too deep for Act II to draw, and the deck is shuffled before any choice a walk could make.
 */
function kidnapOnFile(): Parked {
  const file = 'believer-resolution-crisis.json'
  const { options, result } = loadGame(readFileSync(join(OUT, file), 'utf8'), registry)
  const what = `the Court Crisis of Plot to Kidnap in Act II, chapter ${result.state.chapter}`
  console.log(`${file}: no game reached it, so the save on file is kept as it is`)
  return { file, what, seed: options.seed, options, result }
}

/**
 * A save as it is on file, replayed, for when no game reaches it, described as the README on file
 * describes it. A rules version that builds a fate changes the fates Act II deals, and with them
 * the game a seed plays: under 18, with the Peacekeeper built, no Advocate game in `ADVOCATE_SEEDS`
 * reaches a Copy's Liaison gain.
 */
function onFile(file: string): Parked {
  const { options, result } = loadGame(readFileSync(join(OUT, file), 'utf8'), registry)
  const row = readFileSync(join(OUT, 'README.md'), 'utf8')
    .split('\n')
    .find((line) => line.startsWith(`| \`${file}\` |`))
  if (row === undefined) throw new Error(`no game reached ${file}, and the README on file does not list it`)
  console.log(`${file}: no game reached it, so the save on file is kept as it is`)
  return { file, what: row.split(' | ')[2]!, seed: options.seed, options, result }
}

/**
 * Blue's play in Act I for the Advocate's Resolution saves: Recover and a Guild card's Prelude
 * whenever they are offered, as `advocate` has it, and a declaration whenever one is. Random play
 * seldom completes the objective, which moves only by those two.
 */
function advocating(ask: Ask, seed: number, i: number): Action {
  return (
    ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'recover') ??
    ask.actions.find((a) => a.type === 'campaign/recover') ??
    ask.actions.find((a) => a.type === 'turn/prelude-guild' && a['ability'] !== 'relic-fence') ??
    ask.actions.find((a) => a.type === 'ambition/declare') ??
    summiteer(ask, seed, i)
  )
}

/**
 * Everyone's play in Act II for the Advocate's Resolution saves: attach a Liaison whenever one may
 * be, and secure whenever a card may be secured, which is what takes the Liaisons, Guild Overseers
 * and Guild Struggle out of the Court.
 */
function liaising(ask: Ask, seed: number, i: number): Action {
  return (
    ask.actions.find((a) => a.type === 'campaign/liaison') ??
    ask.actions.find((a) => a.type === 'action/secure') ??
    summiteer(ask, seed, i)
  )
}

/**
 * The Advocate's Act I Resolution card (docs/27 PR R6), in games of three with blue the Advocate,
 * recorded as a new game records them, blue playing Act I as `advocating` has it and everyone
 * Act II as `liaising` has it. Six saves: Act II's first question after a completed objective,
 * with Guild Overseers, the 5 Liaisons and Diplomatic Fiasco in the Court; the same after a failed
 * objective, with Guild Overseers, Guild Struggle and the Liaison of at least one suit blue held
 * the most of in the Court; and, from games played on into Act II, a Prelude with a Liaison's
 * attach on offer, a Copy's Liaison gain, Guild Overseers' search, and a gift in Guild Struggle's
 * Crisis with more than one card to choose from.
 */
function advocateResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate' }
  const liaisons = [MATERIAL_LIAISONS, FUEL_LIAISONS, WEAPONS_LIAISONS, RELIC_LIAISONS, PSIONIC_LIAISONS]
  const found: Partial<Record<'completed' | 'failed' | 'attach' | 'gain' | 'overseers' | 'struggle', Parked>> = {}
  const all = (): boolean => Object.keys(found).length === 6
  for (let seed = 1; seed <= ADVOCATE_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
      const ask = r.continue
      if (r.state.act > 2) break
      const chapter = `Act II, chapter ${r.state.chapter}`
      const park = (key: keyof typeof found, what: string): void => {
        found[key] ??= { file: `advocate-resolution-${key}.json`, what, seed, options, result: r }
      }
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'blue')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done) {
          park('completed', `${first}. blue completed the Advocate's objective: Guild Overseers, the 5 Liaisons and Diplomatic Fiasco are in the Court`)
        } else {
          const kept = liaisons.filter((id) => contentsOf(r.state.courtCards, CourtPile.deck()).includes(id))
          const named = kept.map((id) => courtCard(id).name).join(', ')
          const what = `${first}. blue failed the Advocate's objective: Guild Overseers, Guild Struggle and ${named} are in the Court`
          if (kept.length > 0) park('failed', what)
        }
      }
      const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
      if (of('campaign/liaison').length > 0) {
        park('attach', `${ask.faction}'s Prelude in ${chapter}: ${of('campaign/liaison').map((a) => String(a['label'])).join('; ')}`)
      }
      if (of('campaign/liaison-take').length > 0) park('gain', `${ask.faction} in ${chapter}: ${ask.prompt ?? ''}`)
      if (of('campaign/overseers-take').length > 0) {
        park('overseers', `${ask.faction} secured Guild Overseers in ${chapter}, and may take any of ${of('campaign/overseers-take').length} Guild cards`)
      }
      if (of('campaign/struggle-give').length > 1) {
        park('struggle', `Guild Struggle's Crisis in ${chapter}: ${ask.faction} chooses which of ${of('campaign/struggle-give').length} Guild cards to give`)
      }
      // Blue gives the Advocate up for the fate drawn: these saves are its cards in Act II without it.
      const drawn = ask.actions.find((a) => a.type === 'campaign/choose-fate' && ask.faction === 'blue' && a['fate'] !== 'advocate')
      const pick = r.state.act === 1 ? (ask.faction === 'blue' ? advocating(ask, seed, i) : summiteer(ask, seed, i)) : liaising(ask, seed, i)
      r = applyExternal(r, drawn ?? pick, registry)
    }
  }
  const keys = ['completed', 'failed', 'attach', 'gain', 'overseers', 'struggle'] as const
  return keys.map((key) => found[key] ?? onFile(`advocate-resolution-${key}.json`))
}

/**
 * Red's play in Act I for the Steward's Resolution saves: declare whenever it can, and never leave
 * the Empire. The objective moves only while red is First Regent, and random play, which may leave
 * the Empire at a Summit, completes it in about 1 game in 300; this completes it in about 1 in 150.
 */
function stewarding(ask: Ask, seed: number, i: number): Action {
  const staying = ask.actions.filter((a) => a.type !== 'campaign/summit-leave' && a.type !== 'campaign/leave-empire')
  return ask.actions.find((a) => a.type === 'ambition/declare') ?? summiteer(staying.length > 0 ? { ...ask, actions: staying } : ask, seed, i)
}

/** Everyone's play in Act II for the Steward's Resolution saves: use a Lesser Regent, and secure. */
function regenting(ask: Ask, seed: number, i: number): Action {
  return (
    ask.actions.find((a) => a.type === 'campaign/lesser-regent') ??
    ask.actions.find((a) => a.type === 'action/secure') ??
    summiteer(ask, seed, i)
  )
}

/**
 * The Steward's Act I Resolution card (docs/27 PR R7), in games of three with red the Steward,
 * recorded as a new game records them, red playing Act I as `stewarding` has it and everyone Act
 * II as `regenting` has it. Five saves: Act II's first question after a completed objective, with
 * Council Intrigue, Tax Collectors and Hunter Squads in the Court and Imperial Protectors in
 * force; the same after a failed objective, with Empire Falls and the Lesser Regents in the Court;
 * and, from games played on into Act II, the dice's stop with Imperial Protectors sparing a
 * system, the Court Crisis of Empire Falls on an Arrow, and a Prelude with a Lesser Regent's
 * declaration on offer. None is made for Tax Collectors or Hunter Squads: few games complete the
 * objective, and in those that do the two seldom leave the Court deck, so no game in 1,500 used
 * either.
 */
function stewardResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate' }
  const keys = ['completed', 'failed', 'spared', 'falls', 'lesser'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  for (let seed = 1; seed <= STEWARD_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
      const ask = r.continue
      if (r.state.act > 2) break
      const chapter = `Act II, chapter ${r.state.chapter}`
      const park = (key: (typeof keys)[number], what: string): void => {
        found[key] ??= { file: `steward-resolution-${key}.json`, what, seed, options, result: r }
      }
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'red')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done) {
          park('completed', `${first}. red completed the Steward's objective: Council Intrigue, Tax Collectors and Hunter Squads are in the Court, and Imperial Protectors is in force`)
        } else {
          const dealmakers = contentsOf(r.state.courtCards, CourtPile.deck()).includes(DEALMAKERS) ? ', with Dealmakers,' : ''
          park('failed', `${first}. red failed the Steward's objective: Empire Falls and the 2 Lesser Regents${dealmakers} are in the Court`)
        }
      }
      const step = campaignState(r.state).step
      const stopped = ask.actions[0]!.type === EVENT_CONTINUE
      if (stopped && step?.kind === 'roll' && step.spared !== undefined) {
        park('spared', `the dice's stop in ${chapter}: Imperial Protectors spares ${step.spared.join(', ')} from its Blight Crisis`)
      }
      if (stopped && step?.kind === 'court' && step.card === EMPIRE_FALLS && step.lines.some((l) => l.includes('Arrow rolled'))) {
        park('falls', `the Court Crisis of Empire Falls on an Arrow in ${chapter}: every Regent is an Outlaw and every Imperial ship has taken a hit`)
      }
      const offered = ask.actions.filter((a) => a.type === 'campaign/lesser-regent')
      if (offered.length > 0) park('lesser', `${ask.faction}'s Prelude in ${chapter}: ${offered.map((a) => String(a['label'])).join('; ')}`)
      // Red gives the Steward up for the fate drawn: these saves are its cards in Act II without it.
      const drawn = ask.actions.find((a) => a.type === 'campaign/choose-fate' && ask.faction === 'red' && a['fate'] !== 'steward')
      const pick = drawn ?? (r.state.act === 1 ? (ask.faction === 'red' ? stewarding(ask, seed, i) : summiteer(ask, seed, i)) : regenting(ask, seed, i))
      r = applyExternal(r, pick, registry)
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Steward game in ${STEWARD_SEEDS} of three reached the ${key} save`)
    return parked
  })
}

/**
 * Red's play in Act I for the Admiral's Resolution saves: never leave the Empire, keep the Policy
 * of Escalation, declare Warlord first, replace ships at the Foundries, and battle with the
 * Imperial ships, rolling the most dice. The objective moves only while red is a regent, for
 * Imperial ships placed while red wins an ambition and Trophies taken in battles with Imperial
 * ships. As `stewarding` plays it no game in 600 completed it; this completes about 1 in 85.
 */
function admiralling(ask: Ask, seed: number, i: number): Action {
  const staying = ask.actions.filter((a) => a.type !== 'campaign/summit-leave' && a.type !== 'campaign/leave-empire')
  const pool = staying.length > 0 ? staying : ask.actions
  const weight = (a: Action): number => Number(a['assault'] ?? 0) * 3 + Number(a['raid'] ?? 0) * 2 + Number(a['skirmish'] ?? 0)
  const rolls = pool.filter((a) => a.type === 'battle/roll').sort((x, y) => weight(y) - weight(x))
  return (
    pool.find((a) => a.type === 'campaign/policy-switch' && a['to'] === 'escalation') ??
    pool.find((a) => a.type === 'campaign/policy-enforce' && a['policy'] === 'escalation') ??
    pool.find((a) => a.type === 'ambition/declare' && a['ambition'] === 'Warlord') ??
    pool.find((a) => a.type === 'ambition/declare') ??
    pool.find((a) => a.type === 'campaign/foundry' && a['ship'] !== undefined) ??
    rolls[0] ??
    pool.find((a) => a.type === 'battle/target' && a['alone'] === false) ??
    pool.find((a) => a.type === 'battle/system') ??
    pool.find((a) => a.type === 'action/take' && a['action'] === 'Battle') ??
    summiteer({ ...ask, actions: pool }, seed, i)
  )
}

/**
 * Everyone's play in Act II for the Admiral's Resolution saves: nobody leaves the Empire, a Regent
 * goes after a Rogue Admirals in the Court and an Outlaw, who would bury it, leaves it, and its
 * holder battles where a rival Regent stands beside Imperial ships. With `keep`, the holder keeps
 * it rather than discarding it at the Prelude. Otherwise everyone secures where they can.
 */
function rogueing(ask: Ask, state: GameState, seed: number, i: number, keep: boolean): Action {
  const regents = campaignState(state).regents
  const regent = regents.includes(ask.faction)
  const rogue = ['f07-06', 'f07-07'].some((card) => hasGuild(state, ask.faction, card))
  const rogueSlot = slotsInCourt(state).find((n) =>
    contentsOf(state.courtCards, CourtPile.slot(n)).some((c) => c === 'f07-06' || c === 'f07-07'),
  )
  const rivalBeside = (s: SystemId): boolean => {
    const here = contentsOf(state.figures, Location.system(s)).map((id) => parseFigureId(id).color)
    return here.includes('empire') && regents.some((f) => f !== ask.faction && here.includes(f))
  }
  const left = ask.actions.filter(
    (a) =>
      a.type !== 'campaign/summit-leave' &&
      a.type !== 'campaign/leave-empire' &&
      !(keep && a.type === 'campaign/rogue-admirals') &&
      !(!regent && a.type === 'action/secure' && a['slot'] === rogueSlot),
  )
  const pool: Ask = left.length > 0 ? { ...ask, actions: left } : ask
  const find = (test: (a: Action) => boolean): Action | undefined => pool.actions.find(test)
  const battle = rogue
    ? (find((a) => a.type === 'battle/target' && typeof a['imperial'] === 'number' && a['imperial'] > 0) ??
      find((a) => a.type === 'battle/system' && rivalBeside(a['system'] as SystemId)) ??
      find((a) => a.type === 'action/take' && a['action'] === 'Battle'))
    : undefined
  const chase =
    rogueSlot === undefined || !regent
      ? undefined
      : (find((a) => a.type === 'action/secure' && a['slot'] === rogueSlot) ??
        find((a) => a.type === 'action/influence' && a['slot'] === rogueSlot) ??
        find((a) => a.type === 'action/take' && (a['action'] === 'Secure' || a['action'] === 'Influence')))
  return (
    battle ??
    find((a) => a.type === 'campaign/rogue-admirals') ??
    chase ??
    find((a) => a.type === 'action/secure') ??
    summiteer(pool, seed, i)
  )
}

/** The Admiral's Resolution saves from games played on into Act II (`admiralResolution`). */
const ADMIRAL_LATER = ['defectors', 'rogue-prelude', 'rogue-battle', 'foundries'] as const

/**
 * The Admiral's Act I Resolution card (docs/27 PR R8), in games of three with red the Admiral and
 * no Steward, recorded as a new game records them, red playing Act I as `admiralling` has it and
 * everyone Act II as `rogueing` has it. Six saves: Act II's first
 * question after a completed objective, with Honor Guard red's and the Rogue Admirals and Court
 * Enforcers in the Court deck; the same after a failed objective, with Use Imperial Foundries
 * scrapped and the Court Enforcers and Imperial Defectors in the Court deck; and, from games
 * played on into Act II, the Court Crisis of Imperial Defectors replacing Imperial ships, a
 * Prelude with Rogue Admirals' placing on offer, its holder's battle question against a rival
 * Regent, and Use Imperial Foundries resolved in Act II with nobody the Admiral.
 *
 * Only a failed game has the Imperial Defectors in its Court, and its Act II is played as
 * `summiteer` has it, so that someone may be an Outlaw when they come out. Once the failed side's
 * saves are found, a failed game stops at Act II; once the Prelude's is, the holder keeps the card
 * to battle with.
 */
function admiralResolution(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'admiral', yellow: 'magnate', blue: 'advocate' }
  const keys = ['completed', 'failed', ...ADMIRAL_LATER] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  for (let seed = 1; seed <= ADMIRAL_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let done: boolean | undefined
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
      const ask = r.continue
      if (r.state.act > 2) break
      const chapter = `Act II, chapter ${r.state.chapter}`
      const park = (key: (typeof keys)[number], what: string): void => {
        found[key] ??= { file: `admiral-resolution-${key}.json`, what, seed, options, result: r }
      }
      if (done === undefined && r.state.act === 2 && r.state.chapter === 1) {
        done = resolutionOf(r.state, 'red')?.completed === true
        const first = `Act II's first chapter, ${ask.faction}'s first question, with ${actTwoFates(r.state, 'fates')}`
        if (done) {
          park('completed', `${first}. red completed the Admiral's objective: red holds Honor Guard, the 2 Rogue Admirals and 2 Court Enforcers are in the Court, and Use Imperial Foundries is in force`)
        } else {
          park('failed', `${first}. red failed the Admiral's objective: Use Imperial Foundries is scrapped, and the 2 Court Enforcers and 2 Imperial Defectors are in the Court`)
        }
      }
      if (done === false && found.failed !== undefined && found.defectors !== undefined) break
      const step = campaignState(r.state).step
      const stopped = ask.actions[0]!.type === EVENT_CONTINUE
      const replaced = (l: string): boolean => l.includes('replaced with')
      if (stopped && step?.kind === 'court' && rulesOf(step.card) === IMPERIAL_DEFECTORS && step.lines.some(replaced)) {
        park('defectors', `the Court Crisis of Imperial Defectors in ${chapter}: the Imperial ships in the rolled cluster are replaced with an Outlaw's`)
      }
      const offered = ask.actions.filter((a) => a.type === 'campaign/rogue-admirals')
      if (offered.length > 0) park('rogue-prelude', `${ask.faction}'s Prelude in ${chapter}: ${offered.map((a) => String(a['label'])).join('; ')}`)
      if (ask.actions.some((a) => a.type === 'battle/target' && typeof a['imperial'] === 'number')) {
        park('rogue-battle', `${ask.faction}, holding Rogue Admirals, declares a battle in ${String(ask.actions[0]!['system'])} in ${chapter}: how many Imperial ships attack a rival Regent`)
      }
      if (r.state.act === 2 && ask.actions.some((a) => a.type === 'campaign/foundry' && a['ship'] !== undefined)) {
        park('foundries', `${ask.faction}, holding Imperial Officers, resolves Use Imperial Foundries in ${chapter}, with nobody the Admiral`)
      }
      // Red gives the Admiral up for the fate drawn: these saves are its cards in Act II without it.
      const drawn = ask.actions.find((a) => a.type === 'campaign/choose-fate' && ask.faction === 'red' && a['fate'] !== 'admiral')
      const pick =
        drawn ??
        (r.state.act === 1
          ? ask.faction === 'red'
            ? admiralling(ask, seed, i)
            : summiteer(ask, seed, i)
          : done === false
            ? summiteer(ask, seed, i)
            : rogueing(ask, r.state, seed, i, found['rogue-prelude'] !== undefined))
      r = applyExternal(r, pick, registry)
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Admiral game in ${ADMIRAL_SEEDS} of three reached the ${key} save`)
    return parked
  })
}

/**
 * The Admiral kept for Act II (docs/29 PR K1), in the games of three `admiralResolution` plays: Act I
 * until one completes the objective, which about 1 in 85 does, then Act II over again from the choice
 * of a fate, red keeping the Admiral and everyone securing where they can. Four saves: the choice,
 * the Admiral beside the fate drawn; a Secure of a card with a rival Regent's agents for red to
 * capture; the Court Crisis of Command Chaos taking Imperial Officers from its holder; and an Outlaw
 * who secured Command Chaos asked whether to become a Regent.
 */
function keptAdmiral(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'admiral', yellow: 'magnate', blue: 'advocate' }
  const keys = ['choose', 'capture', 'crisis', 'join'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  for (let seed = 1; seed <= ADMIRAL_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      act = applyExternal(act, act.continue.faction === 'red' ? admiralling(act.continue, seed, i) : summiteer(act.continue, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const chapter = `Act II, chapter ${r.state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-admiral-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'admiral')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Admiral's objective, choosing a fate for Act II: the Admiral to keep, or the ${drawn.join(' or the ')}`)
        }
        if (ask.faction === 'red' && ask.actions.every((a) => a.type === 'action/secure' || ESCAPEY.test(a.type))) {
          const { regents } = campaignState(r.state)
          const theirs = (a: Action): number =>
            contentsOf(r.state.figures, Location.court(a['slot'] as number)).filter((id) =>
              regents.some((f) => f !== 'red' && f === parseFigureId(id).color),
            ).length
          const most = Math.max(0, ...ask.actions.filter((a) => a.type === 'action/secure').map(theirs))
          if (regents.includes('red') && most > 0) {
            park('capture', `red, the Admiral and a Regent, is at a Secure in ${chapter}, with ${most} agent(s) of a rival Regent's to capture`)
          }
        }
        const step = campaignState(r.state).step
        if (ask.actions[0]!.type === EVENT_CONTINUE && step?.kind === 'court' && step.card === COMMAND_CHAOS && step.lines.some((l) => l.includes('was taken from'))) {
          park('crisis', `the Court Crisis of Command Chaos in ${chapter}: Imperial Officers taken from its holder and attached to the card`)
        }
        if (ask.actions.some((a) => a.type === 'campaign/chaos-join')) {
          park('join', `${ask.faction}, an Outlaw who secured Command Chaos in ${chapter}, may become a Regent`)
        }
        const secure = ask.actions.find((a) => a.type === 'action/secure')
        r = applyExternal(r, kept ?? secure ?? summiteer(ask, seed + 1000 * again, i), registry)
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Admiral kept in ${ADMIRAL_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

/**
 * The Steward kept for Act II (docs/29 PR K2), in the games of three `stewardResolution` plays: Act I
 * until one completes the objective, then Act II over again from the choice of a fate, red keeping
 * the Steward, everyone building where they can and nobody leaving the Empire. Four saves: the
 * choice, the Steward beside the fate drawn; the stop on the Imperial Quorum's Demand, with its
 * Action and its Policy each going to a Regent who is not the First; and the question each of those
 * two is asked.
 */
function keptSteward(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate' }
  const keys = ['choose', 'demand', 'action', 'policy'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  const building = (ask: Ask, seed: number, i: number): Action => {
    const staying = ask.actions.filter((a) => a.type !== 'campaign/summit-leave' && a.type !== 'campaign/leave-empire')
    const pool = staying.length > 0 ? staying : ask.actions
    return pool.find((a) => a.type === 'action/take' && a['action'] === 'Build') ?? summiteer({ ...ask, actions: pool }, seed, i)
  }
  for (let seed = 1; seed <= STEWARD_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      act = applyExternal(act, act.continue.faction === 'red' ? stewarding(act.continue, seed, i) : summiteer(act.continue, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const chapter = `Act II, chapter ${r.state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-steward-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'steward')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Steward's objective, choosing a fate for Act II: the Steward to keep, or the ${drawn.join(' or the ')}`)
        }
        const { firstRegent, step, policy } = campaignState(r.state)
        const [ports, cities] = [quorumCount(r.state, 'Starport').most, quorumCount(r.state, 'City').most]
        if (ask.actions[0]!.type === EVENT_CONTINUE && step?.kind === 'edict' && step.part === 'demand' && step.by !== undefined) {
          const barred = policy === 'war' && ports !== undefined && oathForbidsWar(r.state, ports)
          if (ports !== undefined && cities !== undefined && ports !== cities && !barred && ![ports, cities].includes(firstRegent!)) {
            park('demand', `the Imperial Quorum's Demand in ${chapter}: ${String(firstRegent)}, the First Regent, collected it, ${ports} may take the Imperial Action, and ${cities} may change the Policy`)
          }
        }
        if (ask.actions[0]!.type === 'campaign/imperial-action' && ask.faction !== firstRegent) {
          park('action', `${ask.faction}, with the most starports built, in ${chapter}: whether to take the Imperial Action of ${POLICY_NAME[policy]}. ${String(firstRegent)} is First Regent`)
        }
        if (ask.actions[0]!.type === 'campaign/policy-leave' && ask.faction !== firstRegent) {
          park('policy', `${ask.faction}, with the most cities built, in ${chapter}: whether to change ${POLICY_NAME[policy]}. ${String(firstRegent)} is First Regent`)
        }
        r = applyExternal(r, kept ?? building(ask, seed + 1000 * again, i), registry)
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Steward kept in ${STEWARD_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

/**
 * The Partisan kept for Act II (docs/29 PR K3), in games of three with red the Partisan, recorded as
 * a new game records them. Red completes the objective and keeps the fate. Four saves: the choice,
 * the Partisan beside the fate drawn; red with the initiative, at the lead that advances the
 * objective; a rival asked whether to seize by provoking an Outrage, as the law has them; and
 * People's Hero, with an Outrage it may clear and one it may not.
 *
 * Act II is played on from one Act I with other answers, as `keptAdmiral` does, with everyone
 * securing where they can and red declaring and seizing.
 */
function keptPartisan(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'partisan', yellow: 'magnate', blue: 'advocate' }
  const keys = ['choose', 'lead', 'seize', 'hero'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  const appealing = (ask: Ask, seed: number, i: number): Action => {
    const of = (type: string, action?: string): Action[] =>
      ask.actions.filter((a) => a.type === type && (action === undefined || a['action'] === action))
    const picks = [
      ...(ask.faction === 'red' ? [of('ambition/declare'), of('turn/bards-declare'), of('campaign/partisan-seize')] : [of('turn/skip-seize')]),
      of('action/secure'),
      of('action/take', 'Secure'),
      of('action/take', 'Influence'),
    ].find((some) => some.length > 0)
    return picks === undefined ? summiteer(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
  }
  for (let seed = 1; seed <= PARTISAN_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      act = applyExternal(act, summiteer(act.continue, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const chapter = `Act II, chapter ${r.state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-partisan-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'partisan')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Partisan's objective, choosing a fate for Act II: the Partisan to keep, or the ${drawn.join(' or the ')}`)
        }
        if (r.state.act === 2) {
          const left = String(objectiveOf(r.state, 'red'))
          if (ask.faction === 'red' && ask.actions.some((a) => a.type === 'turn/lead')) {
            park('lead', `red, the Partisan, has the initiative in ${chapter}: a card led advances the objective 1, with ${left} to go`)
          }
          const [seize] = ask.actions
          if (ask.faction !== 'red' && seize?.type === 'campaign/partisan-seize' && securedCards(r.state, ask.faction).length > 0) {
            park('seize', `${ask.faction} in ${chapter}: whether to seize by provoking an Outrage, as the Partisan Seizing law has every player`)
          }
          if (ask.actions[0]!.type === 'campaign/hero-clear') {
            const outrages = heroOutrages(r.state, ask.faction)
            const [open, closed] = [true, false].map((is) => outrages.filter((o) => o.open === is).map((o) => o.resource).join(' or '))
            const cards = securedCards(r.state, 'red').length
            // Worth taking, and with a rival level with red or ahead of them for a type.
            if (cards >= 3 && outrages.some((o) => !o.open && o.mine > 0)) {
              park('hero', `red has declared in ${chapter}, and People's Hero may clear their ${open} Outrage, not their ${closed}: worth ${cards} to the objective, with ${left} to go`)
            }
          }
        }
        r = applyExternal(r, kept ?? appealing(ask, seed + 1000 * again, i), registry)
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Partisan kept in ${PARTISAN_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

/**
 * The Advocate kept for Act II (docs/29 PR K4), in games of three with red the Advocate, recorded as
 * a new game records them. Red plays Act I as `advocating` has it, completes the objective and keeps
 * the fate. Five saves: the choice, the Advocate beside the fate drawn; the Advocate's Demand, with
 * cards of both rivals open to it, one whose holder would choose, and one closed; a rival's answer to it, with both open; a deal
 * with a Guild card in it, accepted and waiting for red's consent; and a Call to Order where a Guild
 * card may be forced out of a rival with red's consent asked for, or paid for.
 *
 * Act II is played on from one Act I with other answers, as `keptAdmiral` does, with everyone
 * securing where they can, and putting Guild cards and Favors into their deals.
 */
function keptAdvocate(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'advocate', yellow: 'magnate', blue: 'steward' }
  const keys = ['choose', 'demand', 'answer', 'consent', 'force'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  const dealing = (ask: Ask, state: GameState, seed: number, i: number): Action => {
    // One of each to a deal: a Guild card, and a Favor from each side.
    const drafted = campaignState(state).summit?.deal?.items ?? []
    const adding = (kind: string): Action[] =>
      ask.actions.filter((a) => {
        const item = a['item'] as { kind: string; from: FactionId } | undefined
        if (a.type !== 'campaign/summit-add' || item?.kind !== kind) return false
        return !drafted.some((d) => d.kind === kind && (kind === 'guild' || d.from === item.from))
      })
    const picks = [
      ask.actions.filter((a) => a.type === 'campaign/advocate-name'),
      adding('promise'),
      adding('guild'),
      drafted.length > 0 ? ask.actions.filter((a) => a.type === 'campaign/summit-propose' || a.type === 'campaign/summit-accept') : [],
      ask.actions.filter((a) => a.type === 'action/secure'),
      ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Secure'),
      ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Influence'),
    ].find((some) => some.length > 0)
    return picks === undefined ? summiteer(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
  }
  for (let seed = 1; seed <= ADVOCATE_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      act = applyExternal(act, act.continue.faction === 'red' ? advocating(act.continue, seed, i) : summiteer(act.continue, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const chapter = `Act II, chapter ${r.state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-advocate-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'advocate')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Advocate's objective, choosing a fate for Act II: the Advocate to keep, or the ${drawn.join(' or the ')}`)
        }
        const first = ask.actions[0]!
        if (first.type === 'campaign/advocate-name') {
          const cards = demandCards(r.state, 'red')
          const open = cards.filter((c) => c.closed === undefined)
          if (new Set(open.map((c) => c.rival)).size === 2 && open.some((c) => c.only === undefined) && open.length < cards.length) {
            park('demand', `the Advocate's Demand in ${chapter}: red may demand ${open.length} of the ${cards.length} Guild cards yellow and blue have`)
          }
        }
        if (first.type === 'campaign/advocate-give' && ask.actions.length === 2) {
          const card = courtCard(String(first['card'])).name
          park('answer', `${ask.faction}'s answer to the Advocate's Demand in ${chapter}: give red ${card} for a Favor, or keep it and give red one`)
        }
        const deal = campaignState(r.state).summit?.deal
        if (first.type === 'campaign/summit-consent' && deal !== undefined && deal.items.length > 1) {
          const cards = deal.items.flatMap((item) => (item.kind === 'guild' ? [courtCard(item.card).name] : []))
          park('consent', `a Summit in ${chapter}: ${deal.with} accepted ${deal.by}'s deal, which moves ${cards.join(' and ')}, so it waits for red's consent`)
        }
        if (ask.actions.some((a) => a.type === 'campaign/summit-force' && a['consent'] === 'red' && a['paid'] === true)) {
          const { from } = ask.actions.find((a) => a['consent'] === 'red')!['item'] as { from: FactionId }
          park('force', `a Call to Order in ${chapter}: ${ask.faction} may force a Guild card out of ${from}, with red's consent asked for, or paid for with 1 of red's Favors`)
        }
        r = applyExternal(r, kept ?? dealing(ask, r.state, seed + 1000 * again, i), registry)
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Advocate kept in ${ADVOCATE_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

/**
 * Red's play in Act I for the kept Caretaker's saves: Awaken and a Golem spent whenever they are
 * offered, a declaration whenever one is, which is what wakes the Golems, and an Influence for the
 * Awaken it may be. Random play seldom completes the objective.
 */
function awakening(ask: Ask, seed: number, i: number): Action {
  return (
    ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'awaken') ??
    ask.actions.find((a) => a.type === 'campaign/golem-spend') ??
    ask.actions.find((a) => a.type === 'ambition/declare') ??
    ask.actions.find((a) => a.type === 'action/take' && a['action'] === 'Influence' && i % 2 === 0) ??
    summiteer(ask, seed, i)
  )
}

/**
 * The Caretaker kept for Act II (docs/29 PR K5), in games of three with red the Caretaker, recorded as
 * a new game records them. Red plays Act I as `awakening` has it, completes the objective and keeps the
 * fate. Six saves: the choice, the Caretaker beside the fate drawn; a Secure of a card with lore attached, which advances the
 * objective; Librarians' offer, on the card that refilled the Court; its Crisis, which attaches it to
 * another card; a deal with a lore card and a Golem in it, offered to its rival; and a Call to Order
 * where a Golem may be forced out of a rival.
 *
 * Act II is played on from one Act I with other answers, as `keptAdvocate` does, with everyone
 * securing where they can, and putting lore cards and Golems into their deals.
 */
function keptCaretaker(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'caretaker', yellow: 'magnate', blue: 'steward' }
  const keys = ['choose', 'secure', 'draw', 'crisis', 'deal', 'force'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  const dealing = (ask: Ask, state: GameState, seed: number, i: number): Action => {
    // One of each to a deal: a lore card, and a Golem.
    const drafted = campaignState(state).summit?.deal?.items ?? []
    const adding = (kind: string): Action[] =>
      drafted.some((d) => d.kind === kind)
        ? []
        : ask.actions.filter((a) => a.type === 'campaign/summit-add' && (a['item'] as { kind: string }).kind === kind)
    const picks = [
      adding('lore'),
      adding('golem'),
      drafted.length > 0 ? ask.actions.filter((a) => a.type === 'campaign/summit-propose' || a.type === 'campaign/summit-accept') : [],
      ask.actions.filter((a) => a.type === 'campaign/librarians-draw'),
      ask.actions.filter((a) => a.type === 'action/secure'),
      ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Secure'),
      ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Influence'),
    ].find((some) => some.length > 0)
    return picks === undefined ? summiteer(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
  }
  const isLore = (id: string): boolean => courtCard(id).kind === 'lore'
  for (let seed = 1; seed <= CARETAKER_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      act = applyExternal(act, act.continue.faction === 'red' ? awakening(act.continue, seed, i) : summiteer(act.continue, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const chapter = `Act II, chapter ${r.state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-caretaker-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'caretaker')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Caretaker's objective, choosing a fate for Act II: the Caretaker to keep, or the ${drawn.join(' or the ')}`)
        }
        const first = ask.actions[0]!
        const named = (slot: number): string => courtCard(contentsOf(r.state.courtCards, CourtPile.slot(slot))[0]!).name
        const attached = ask.actions.find((a) => a.type === 'action/secure' && attachedCards(r.state, a['slot'] as number).some(isLore))
        if (attached !== undefined && ask.faction === 'red' && (objectiveOf(r.state, 'red') ?? 0) > 2) {
          const slot = attached['slot'] as number
          const lore = attachedCards(r.state, slot).filter(isLore).map((id) => courtCard(id).name)
          park('secure', `red, the Caretaker, at a Secure in ${chapter}: ${named(slot)} has ${lore.join(' and ')} attached, and securing it advances the objective`)
        }
        const draw = ask.actions.find((a) => a.type === 'campaign/librarians-draw')
        if (draw !== undefined) {
          park('draw', `Librarians in ${chapter}: ${ask.faction} secured a card, and may attach a lore card from the lore deck to ${named(draw['slot'] as number)}, which took its place`)
        }
        if (first.type === 'campaign/librarians-attach' && ask.actions.length > 1) {
          park('crisis', `the Crisis of Librarians in ${chapter}: ${ask.faction}, who has it, chooses the Court card to attach it to`)
        }
        const deal = campaignState(r.state).summit?.deal
        if (first.type === 'campaign/summit-accept' && deal !== undefined && ['lore', 'golem'].every((kind) => deal.items.some((item) => item.kind === kind))) {
          const lore = deal.items.flatMap((item) => (item.kind === 'lore' ? [`${item.from} gives ${item.to} ${courtCard(item.card).name}`] : []))
          park('deal', `a Summit in ${chapter}: ${deal.with} answering ${deal.by}'s deal, in which ${lore.join(' and ')}, and a Golem moves too`)
        }
        const forced = ask.actions.find((a) => a.type === 'campaign/summit-force' && (a['item'] as { kind: string }).kind === 'golem')
        if (forced !== undefined) {
          const { from } = forced['item'] as { from: FactionId }
          park('force', `a Call to Order in ${chapter}: ${ask.faction} may force a Golem out of ${from}`)
        }
        r = applyExternal(r, kept ?? dealing(ask, r.state, seed + 1000 * again, i), registry)
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Caretaker kept in ${CARETAKER_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

const faithful = (a: Action): boolean => String(a['card']).startsWith('Faithful-')

/**
 * Anyone's play in Acts II and III of the games with a kept Believer: lead and play Faithful cards,
 * declare, and turn the Doctrine whenever they can, and work toward a secure.
 */
function preaching(ask: Ask, seed: number, i: number): Action {
  const picks = [
    ask.actions.filter((a) => a.type === 'turn/lead' && faithful(a)),
    ask.actions.filter((a) => a.type === 'ambition/declare'),
    ask.actions.filter((a) => a.type === 'campaign/doctrine' && String(a['label']).startsWith('Turn')),
    ask.actions.filter((a) => a.type === 'action/secure'),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Secure'),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Influence'),
  ].find((some) => some.length > 0)
  return picks === undefined ? summiteer(keepingFaithful(ask), seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
}

/**
 * A Rival's play in Act III: battle red wherever they can, and hit the cities first. Else as
 * `preaching` has it.
 */
function besieging(ask: Ask, seed: number, i: number): Action {
  const picks = [
    ask.actions.filter((a) => a.type === 'battle/target' && a['enemy'] === 'red'),
    ask.actions.filter((a) => a.type === 'battle/hit' && String(a['target']).startsWith('red/City')),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Battle'),
  ].find((some) => some.length > 0)
  return picks === undefined ? preaching(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
}

/**
 * The Believer kept into Act III (docs/30 PR L7), in games of three, with Act III played over
 * `KEPT_TRIES` times from each. Where red completes the objectives of Acts I and II the stops are
 * the answer that sets them up; a lead that is not Faithful, with an ambition closed by its Ideal;
 * Breaking the Faith, asked of a Rival who destroyed red's city; and the ends of a chapter that
 * fulfill one grand ambition and both. Where they fail Act II's they are Set Lay Doctrine, and a
 * Faithful lead with an ambition closed for want of an Ideal.
 */
function guidedFlocks(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'closed', 'break', 'one', 'both', 'lay', 'repressed'].map((stop) => `guide-the-flock-${stop}.json`)
  const wanted = (completed: boolean): boolean => (completed ? files.slice(0, 5) : files.slice(5)).some((file) => !found.has(file))
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'believer', yellow: 'magnate', blue: 'steward' }
  for (let seed = 1; seed <= BELIEVER_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    /** Played on by the seeded player of `salt`, to the start of the next act or to the end. */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `guide-the-flock-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const first = ask.actions[0]!
        if (state.act === 3 && first.type === 'ambition/declare') {
          const led = String(state.lead?.cardId).replace('-', ' ')
          const names = ambitionsForStrength(Number(led.split(' ')[1]), state.ambitions)
          const closed = names.filter((a) => closedToUnfaithful(state, ask.faction, a))
          // The Guardian's own lore closes Tycoon to them in any case.
          if (closed.length > 0 && !hasLore(state, ask.faction, IRE_OF_THE_TYCOONS)) {
            park('closed', `${when}: ${ask.faction} led ${led}, which is not Faithful, so Dominant Faith closes ${closed.join(' and ')}, and leaves ${ask.actions.slice(0, -1).map((a) => String(a['ambition'])).join(' and ')}`)
          }
          const bare = state.ambitions.filter((a) => closedWithoutIdeal(state, ask.faction, a))
          if (bare.length > 0) {
            park('repressed', `${when}: ${ask.faction} led ${led} as ${String(state.lead?.suit)}, and cannot declare ${bare.join(' or ')}, by Repressed Faith`)
          }
        }
        if (first.type === 'campaign/remove-ideal') {
          const cities = Number(first['cities'])
          park('break', `${when}: ${ask.faction} destroyed ${cities === 1 ? 'a city' : `${cities} cities`} of red, the Believer's, and may remove an Ideal from ${ask.actions.slice(0, -1).map((a) => String(a['ambition'])).join(' or ')}`)
        }
        if (state.act === 3 && first.type === 'campaign/doctrine' && edictInForce(state, SET_LAY_DOCTRINE)) {
          park('lay', `${when}: Set Lay Doctrine, with ${ask.faction} to set the Doctrine, by the highest Faithful card in hand`)
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'believer')
        const play = state.act === 1 ? (ask.faction === 'red' ? spreading : summiteer) : state.act === 3 && ask.faction !== 'red' ? besieging : preaching
        const answer = kept ?? play(ask, salt, i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Believer: Guide the Flock/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up red, the Believer, whose Act II objective is complete`)
        }
        const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const [, how, power] = paid as unknown as [string, string, string]
          park(how, `the end of ${when}: ${press} scores it, and red, the Believer, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
        }
        if (r.state.act > state.act) return r
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    if (two === undefined || campaignState(two.state).fates['red'] !== 'believer') continue
    for (let t = 0; t < KEPT_TRIES && found.size < files.length; t++) {
      const three = walk(two, seed + BELIEVER_SEEDS * t)
      if (three === undefined) continue
      const completed = resolutionOf(three.state, 'red', 2)?.completed === true
      if (completed && campaignState(three.state).fates['red'] !== 'believer') continue
      for (let u = 0; u < KEPT_TRIES && wanted(completed); u++) walk(three, seed + BELIEVER_SEEDS * u)
    }
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Believer's was found, only: ${[...found.keys()].join(', ')}`)
}

/** The slot of the row whose card Claims of Nobility is attached to. */
const claimsAt = (state: GameState): number | undefined =>
  slotsInCourt(state).find((n) => attachedCards(state, n).includes(CLAIMS_OF_NOBILITY))

/**
 * The seeded player in the Act II of a Warden who completes it: the Warden claims each Fief they
 * can, the one with the most cities first, wins the Court card with Claims of Nobility on it back,
 * and builds cities in their Fiefs. Nobody battles, or takes that card from them, and all build
 * there.
 */
function ennobling(ask: Ask, state: GameState, warden: FactionId | undefined, seed: number, i: number): Action {
  const mine = ask.faction === warden
  const held = claimsAt(state)
  const cities = (s: SystemId): number =>
    state.board.systems
      .filter((x) => system(x).cluster === system(s).cluster)
      .reduce((n, x) => n + contentsOf(state.figures, Location.system(x)).filter((id) => parseFigureId(id).piece === 'City').length, 0)
  const claim = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'claim')
  if (claim !== undefined) return claim
  const seats = ask.actions.filter((a) => a.type === 'campaign/claim-seat')
  if (seats.length > 0) return [...seats].sort((a, b) => cities(b['system'] as SystemId) - cities(a['system'] as SystemId))[0]!
  const at = (type: string): Action | undefined => ask.actions.find((a) => a.type === type && a['slot'] === held)
  const taking = (action: string): Action | undefined => ask.actions.find((a) => a.type === 'action/take' && a['action'] === action)
  const build = ask.actions.find(
    (a) => a.type === 'action/build' && a['piece'] === 'City' && warden !== undefined && inFiefOf(state, warden, a['system'] as SystemId),
  )
  const next = mine
    ? (held === undefined ? undefined : (at('action/secure') ?? at('action/influence'))) ??
      build ??
      (held === undefined
        ? seatCities(state, ask.faction).length > 0
          ? taking('Tax')
          : undefined
        : canSecure(state, ask.faction, held)
          ? taking('Secure')
          : taking('Influence')) ??
      taking('Build')
    : (build ?? ((seed + i) % 2 === 0 ? taking('Build') : undefined))
  if (next !== undefined) return next
  const spoils = (a: Action): boolean =>
    (a.type === 'action/take' && a['action'] === 'Battle') || (!mine && a.type === 'action/secure' && a['slot'] === held)
  const calm = ask.actions.filter((a) => !spoils(a))
  return summiteer(calm.length > 0 ? { ...ask, actions: calm } : ask, seed, i)
}

/**
 * The seeded player where a Warden is kept into Act III: `ennobling` in Act II, and then every
 * player goes to the Court more, places a token wherever they may, and goes after Feast Day there;
 * and the holder of Warden's Levy takes a ship with it when they can, and attacks with ships on it.
 */
function courting(ask: Ask, state: GameState, warden: FactionId | undefined, seed: number, i: number): Action {
  if (state.act < 3) return state.act === 2 ? ennobling(ask, state, warden, seed, i) : summiteer(ask, seed, i)
  const tokens = ask.actions.filter((a) => a.type === 'campaign/court-token')
  if (tokens.length > 0) return tokens[(seed + i) % tokens.length]!
  const alt = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'levy')
  if (alt !== undefined) return alt
  const feast = slotsInCourt(state).find((n) => {
    const card = contentsOf(state.courtCards, CourtPile.slot(n))[0]
    return card !== undefined && rulesOf(card) === FEAST_DAY
  })
  const at = (type: string): Action | undefined => ask.actions.find((a) => a.type === type && a['slot'] === feast)
  const taking = (action: string): Action | undefined => ask.actions.find((a) => a.type === 'action/take' && a['action'] === action)
  const levy = hasLore(state, ask.faction, WARDENS_LEVY)
  const rolls = levy ? ask.actions.filter((a) => a.type === 'battle/roll') : []
  if (rolls.length > 0) {
    return [...rolls].sort((a, b) => Number(b['assault'] ?? 0) - Number(a['assault'] ?? 0))[0]!
  }
  const next =
    (feast === undefined ? undefined : (at('action/secure') ?? at('action/influence'))) ??
    ((seed + i) % 3 === 0 || !levy ? undefined : onWardensLevy(state).length > 0 ? taking('Battle') : taking('Tax')) ??
    ((seed + i) % 2 === 0 ? (taking('Secure') ?? taking('Influence')) : undefined)
  return next ?? summiteer(ask, seed, i)
}

/**
 * The Warden kept for Act III (docs/30 PR L8), in games of three with whoever drew the fate for Act
 * II and completed it. Nine saves: the setup; the Court token of either of two Fiefs to place on a
 * card just influenced; a player choosing a card to influence with one closed to them by its token;
 * Lords Gain Power, with both an Influence and a Secure on offer; Warden's Levy, with two Vassals
 * to levy; the self-hits of an attack with ships on it; Feast Day secured, with a Seat city to
 * replace; and the end of a chapter that fulfills one grand ambition and of one that fulfills both.
 */
function oldWays(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'token', 'closed', 'edict', 'levy', 'hits', 'feast', 'one', 'both'].map((stop) => `feudal-courts-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let warden: FactionId | undefined
    /**
     * Played on by the seeded player of `salt`, to the start of Act III or, from there, its end.
     */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < 3 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `feudal-courts-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        const choice = of('campaign/choose-fate').find((a) => a['fate'] === 'warden')
        if (state.act === 2) warden = state.factions.find((f) => campaignState(state).fates[f] === 'warden')
        // A game with nothing to find in it: nobody drew the fate.
        if (state.act === 2 && warden === undefined && ask.actions[0]!.type !== 'campaign/choose-fate') return undefined
        const who = ask.faction === warden ? `${ask.faction}, the Warden,` : ask.faction
        const tokens = of('campaign/court-token')
        if (tokens.length > 1) {
          park('token', `${when}: ${who} influenced an empty card, and may place the Court token of Cluster ${tokens.map((a) => String(a['cluster'])).join(' or ')} on it`)
        }
        const pass = of('campaign/lord-pass')[0]
        const influences = of('action/influence')
        if (pass === undefined && state.act === 3 && influences.length > 1) {
          const closed = slotsInCourt(state).filter((n) => courtTokenAt(state, n) !== undefined && !influences.some((a) => a['slot'] === n))
          if (closed.length === 1) {
            const n = closed[0]!
            park('closed', `${when}: ${who} is to influence a card, with ${courtCard(contentsOf(state.courtCards, CourtPile.slot(n))[0]!).name} closed to them by the Court token of Cluster ${courtTokenAt(state, n)}`)
          }
        }
        if (pass !== undefined && influences.length > 0 && of('action/secure').length > 0) {
          park('edict', `${when}: Lords Gain Power, with ${who} to influence or secure ${courtCard(contentsOf(state.courtCards, CourtPile.slot(Number(influences[0]!['slot'])))[0]!).name}, which has their Court token`)
        }
        const levies = of('campaign/levy')
        if (levies.length > 1) park('levy', `${when}: ${who} is at a Tax with Warden's Levy, with ${levies.map((a) => String(a['vassal'])).join(' or ')} to levy a ship of`)
        const hits = of('battle/hit').filter((a) => onWardensLevy(state).includes(String(a['target'])))
        if (hits.length > 1 && hits[0]!['phase'] === 'self') {
          park('hits', `${when}: ${who} is placing self-hits in an attack in ${String((hits[0]!['ctx'] as { system: string }).system)}, and the ships on Warden's Levy take them first`)
        }
        const seats = of('campaign/feast-seat')
        if (seats.length > 0) {
          park('feast', `${when}: ${who} secured Feast Day, and may replace the Seat city in ${seats.map((a) => String(a['system'])).join(' or ')} with one of theirs`)
        }
        const answer = choice ?? courting(ask, state, warden, salt, i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Warden: Return to the Old Ways/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up ${warden}, the Warden, whose Act II objective is complete`)
        }
        const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const [, how, power] = paid as unknown as [string, string, string]
          park(how, `the end of ${when}: ${press} scores it, and ${warden}, the Warden, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
        }
        if (state.act === 2 && r.state.act === 3) return r
      }
      return undefined
    }
    const begun = walk(startGame(options, registry), seed)
    if (begun === undefined || resolutionOf(begun.state, warden!)?.completed !== true) continue
    for (let t = 0; t < KEPT_TRIES && found.size < files.length; t++) walk(begun, seed + BREAKING_SEEDS * t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Warden's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The seeded player where a Founder is kept into Act III: red declares, with the Commonwealth's
 * marker on it, and nobody attacks the Free States, but in Act III where `salt` is odd. Red builds
 * Free cities, incites revolts and secures the cards they are tied on, and all attach Armistices.
 */
function freeing(ask: Ask, state: GameState, salt: number, i: number): Action {
  const red = ask.faction === 'red'
  const alt = ask.actions.find((a) => a.type === 'action/guild-alt' && a['alt'] === 'revolt')
  const picks = [
    ask.actions.filter((a) => a.type === 'campaign/commonwealth-mark'),
    red ? ask.actions.filter((a) => a.type === 'ambition/declare') : [],
    alt === undefined ? [] : [alt],
    ask.actions.filter((a) => a.type === 'campaign/revolt'),
    ask.actions.filter((a) => a.type === 'campaign/armistice-attach'),
    red ? ask.actions.filter((a) => a.type === 'action/secure') : [],
    ask.actions.filter((a) => a.type === 'campaign/free-build' && a['piece'] === 'City'),
    red && state.act === 3 && revoltReady(state, 'red', 'revolt') === true
      ? ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Battle')
      : [],
    red && i % 3 !== 0 ? ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Build') : [],
  ].find((some) => some.length > 0)
  if (picks !== undefined) return picks[(salt * 7 + i * 13) % picks.length]!
  if (state.act === 3 && salt % 2 === 1) return summiteer(ask, salt, i)
  const calm = ask.actions.filter((a) => a['enemy'] !== 'free')
  return summiteer(calm.length > 0 ? { ...ask, actions: calm } : ask, salt, i)
}

/**
 * The Founder kept into Act III (docs/30 PR L9), in games of three with red the Founder, with Act
 * III played over `KEPT_TRIES` times from each game that completes the objectives of Acts I and II.
 * Eight saves: the setup; Mass Call for Armistice, asked of the Member with the least Power and of
 * the Founder; a Battle with Incite Revolt on offer in two systems; a revolt that spares a player,
 * by an Armistice; a tie red may secure with Spirit of Freedom; and the ends of a chapter that
 * fulfill one grand ambition and both.
 */
function citiesFreedom(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'member', 'founder', 'revolt', 'spared', 'tie', 'one', 'both'].map((stop) => `secure-freedom-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'founder', yellow: 'magnate', blue: 'steward' }
  for (let seed = 1; seed <= FOUNDER_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    /** Played on by the seeded player of `salt`, to the start of the next act or to the end. */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `secure-freedom-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        const calls = of('campaign/armistice-attach')
        if (state.act === 3 && calls.length > 1) {
          const half = calls[0]!['asFounder'] === true
          park(half ? 'founder' : 'member', `${when}: Mass Call for Armistice, and ${half ? 'red, as Founder,' : `${ask.faction}, the Member with the least Power,`} may attach an Armistice to a Court card`)
        }
        if (state.act === 3 && of('action/guild-alt').some((a) => a['alt'] === 'revolt')) {
          const at = state.board.systems.filter((s) => revoltAt(state, 'red', s) !== undefined)
          if (at.length === 2) park('revolt', `${when}: red is at a Battle with Freedom Fighters, and may Incite Revolt in ${at.join(' or ')}`)
        }
        const spared = of('campaign/revolt').find((a) => revoltAt(state, 'red', a['system'] as SystemId)!.spared.length > 0)
        if (spared !== undefined) {
          const at = spared['system'] as SystemId
          park('spared', `${when}: red is choosing where to Incite Revolt, and an Armistice spares ${revoltAt(state, 'red', at)!.spared.join(' and ')}'s ships in ${at}`)
        }
        const count = (slot: number, f: FactionId): number =>
          contentsOf(state.figures, Location.court(slot)).filter((id) => parseFigureId(id).color === f).length
        const cardIn = (slot: number) => courtCard(contentsOf(state.courtCards, CourtPile.slot(slot))[0]!)
        // A Guild card, which red keeps: an Outlaw buries Imperial Authority at once.
        const tie = of('action/secure').find((a) => {
          const slot = a['slot'] as number
          return cardIn(slot).kind === 'guild' && state.factions.some((f) => f !== 'red' && count(slot, f) === count(slot, 'red'))
        })
        if (tie !== undefined && ask.faction === 'red') {
          const slot = tie['slot'] as number
          const { name } = cardIn(slot)
          const others = state.factions.filter((f) => f !== 'red' && count(slot, f) === count(slot, 'red'))
          park('tie', `${when}: red, with Spirit of Freedom, may secure ${name}, on which they are tied with ${others.join(' and ')}`)
        }
        const kept = of('campaign/choose-fate').find((a) => a['fate'] === 'founder')
        const answer = kept ?? (state.act === 1 ? summiteer(ask, salt, i) : freeing(ask, state, salt, i))
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Founder: Secure Freedom for All/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up red, the Founder, whose Act II objective is complete`)
        }
        const paid = said.map((line) => /red fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const [, how, power] = paid as unknown as [string, string, string]
          park(how, `the end of ${when}: ${press} scores it, and red, the Founder, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
        }
        if (r.state.act > state.act) return r
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    if (two === undefined || campaignState(two.state).fates['red'] !== 'founder') continue
    const three = walk(two, seed)
    if (three === undefined || resolutionOf(three.state, 'red', 2)?.completed !== true) continue
    if (campaignState(three.state).fates['red'] !== 'founder') continue
    for (let t = 0; t < KEPT_TRIES && found.size < files.length; t++) walk(three, seed + t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Founder's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The seeded player where a Caretaker is kept into Act III, in Acts II and III: red draws and
 * secures lore, everyone works toward a secure, and red scraps what they may as a chapter ends.
 */
function collecting(ask: Ask, salt: number, i: number): Action {
  const picks = [
    ask.actions.filter((a) => a.type === 'campaign/consume-lore' || a.type === 'campaign/silence-golem'),
    ask.actions.filter((a) => a.type === 'campaign/librarians-draw'),
    ask.actions.filter((a) => a.type === 'action/secure'),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Secure'),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Influence'),
  ].find((some) => some.length > 0)
  return picks === undefined ? summiteer(ask, salt, i) : picks[(salt * 7 + i * 13) % picks.length]!
}

/**
 * The Caretaker kept into Act III (docs/30 PR L10), in games of three with red the Caretaker, with
 * Act III played over `KEPT_TRIES` times from each game that completes the objectives of Acts I and
 * II. Seven saves: the setup; the two questions at a chapter's end, the lore card and then the
 * Golem; Golems Sate Their Appetite, with Guild cards to choose from, and with none, so that a card
 * goes from the Court; and Golem Worship's Crisis, and what it gives as it is secured.
 */
function dangerousLore(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'lore', 'golem', 'guild', 'court', 'crisis', 'secured'].map((stop) => `consume-lore-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'caretaker', yellow: 'magnate', blue: 'steward' }
  for (let seed = 1; seed <= CARETAKER_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    /** Played on by the seeded player of `salt`, to the start of the next act or to the end. */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `consume-lore-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        const lore = of('campaign/consume-lore')
        if (lore.length > 1) {
          park('lore', `the end of ${when}: red, the Caretaker, may scrap 1 of ${lore.length} lore cards, and then a Golem`)
        }
        if (of('campaign/silence-golem').length > 1 && state.log.at(-1)!.startsWith('red scrapped the lore')) {
          park('golem', `the end of ${when}: red has scrapped a lore card, and may scrap 1 of their Golems too`)
        }
        const guild = of('campaign/sate-guild')
        if (guild.length > 0) {
          park('guild', `${when}: Golems Sate Their Appetite, and ${ask.faction} is to scrap 1 of ${guild.length} Guild cards for an Awake Golem`)
        }
        const cities = of('campaign/worship-city')
        if (cities.length > 0) {
          park('crisis', `${when}: Golem Worship's Crisis, and ${ask.faction}, who has a Golem, is to return a city from ${cities.map((a) => String(a['system'])).join(' or ')}`)
        }
        const take = of('campaign/worship-take')
        if (take.length > 1) park('secured', `${when}: ${ask.faction} secured Golem Worship, and may take any Golem, one of ${take.length} choices`)
        const kept = of('campaign/choose-fate').find((a) => a['fate'] === 'caretaker')
        const play = state.act > 1 ? collecting : ask.faction === 'red' ? awakening : summiteer
        const answer = kept ?? play(ask, salt, i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Caretaker: Consume Dangerous Lore/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up red, the Caretaker, whose Act II objective is complete`)
        }
        const taken = said.map((line) => /^Golems Sate Their Appetite: (\w+) has no Guild card, so (.+) was scrapped/.exec(line)).find((m) => m !== null)
        if (taken !== undefined) {
          park('court', `${when}: ${press} goes on to Golems Sate Their Appetite, where ${taken![1]} has no Guild card, so ${taken![2]} goes from the Court`)
        }
        if (r.state.act > state.act) return r
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    if (two === undefined || campaignState(two.state).fates['red'] !== 'caretaker') continue
    const three = walk(two, seed)
    if (three === undefined || resolutionOf(three.state, 'red', 2)?.completed !== true) continue
    if (campaignState(three.state).fates['red'] !== 'caretaker') continue
    for (let t = 0; t < KEPT_TRIES && found.size < files.length; t++) walk(three, seed + t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Caretaker's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The Believer kept for Act II (docs/29 PR K6), in games of three with red the Believer, recorded as a
 * new game records them. Red plays Act I as `spreading` has it, completes the objective and keeps the
 * fate. Five saves: the choice, the Believer beside the fate drawn; a lead with a Faithful card in hand,
 * whose one side is the Doctrine's; a declaration with a Faithful card led, where an Ideal closes an
 * ambition; Set Doctrine, asked of whoever has The Young Light; and the last action before red wins an
 * ambition with an Ideal on it, which advances the objective.
 *
 * Act II is played on from one Act I with other answers, as `keptAdvocate` does, with everyone leading
 * and playing Faithful cards where they can, declaring with them, and the Doctrine turned at each chance.
 */
function keptBeliever(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'believer', yellow: 'magnate', blue: 'steward' }
  const keys = ['choose', 'lead', 'declare', 'doctrine', 'win'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  for (let seed = 1; seed <= BELIEVER_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      act = applyExternal(act, act.continue.faction === 'red' ? spreading(act.continue, seed, i) : summiteer(act.continue, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const chapter = `Act II, chapter ${r.state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-believer-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'believer')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Believer's objective, choosing a fate for Act II: the Believer to keep, or the ${drawn.join(' or the ')}`)
        }
        const faith = faithInForce(r.state)
        const led = ask.actions.find((a) => a.type === 'turn/lead' && faithful(a))
        if (faith !== undefined && led !== undefined) {
          park('lead', `${ask.faction}'s lead in ${chapter}, with a Faithful card in hand: the Doctrine is ${faith.doctrine}, so it is led as ${faith.doctrine}`)
        }
        const closed = r.state.ambitions.filter((a) => closedByIdeal(r.state, ask.faction, a) !== undefined)
        if (faith !== undefined && ask.actions[0]!.type === 'ambition/declare' && closed.length > 0) {
          park('declare', `${ask.faction}'s declaration in ${chapter}, with a Faithful card led as ${faith.doctrine}: ${closed.join(' and ')} closed by the other side's Ideal`)
        }
        if (faith !== undefined && ask.actions[0]!.type === 'campaign/doctrine' && Object.keys(faith.ideals).length > 0) {
          park('doctrine', `Set Doctrine in ${chapter}: ${ask.faction} has The Young Light, and may turn the Doctrine from ${faith.doctrine}`)
        }
        const next = applyExternal(r, kept ?? preaching(ask, seed + 1000 * again, i), registry)
        const won = next.state.log.slice(r.state.log.length).find((l) => l.startsWith('red advanced their objective') && l.includes('with its Ideal of'))
        // One answer alone, so that any player's next click reaches it.
        if (won !== undefined && ask.actions.length === 1) {
          park('win', `the end of ${chapter}: the one answer left scores it, and ${won.replace('advanced', 'advances')}`)
        }
        r = next
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Believer kept in ${BELIEVER_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

/**
 * The Magnate kept for Act II (docs/29 section 8), in games of three with red the Magnate, who
 * closes deals and exports in Act I until they complete the objective. The search plays on from
 * each such choice as the other kept fates' does, with red declaring for the Merchant League's
 * gain, of whatever they have most of, and everyone dealing in resources. Five saves, each from the
 * first game that reaches it: the choice of the Magnate to keep; the one answer left before Gain
 * Monopolies gives red one from the supply; the one before a chapter's end that pays red for those
 * they have; a deal in resources that waits for red's consent; and a Call to Order in which a
 * resource may be forced with that consent asked for or paid.
 */
function keptMagnate(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'magnate', yellow: 'advocate', blue: 'steward' }
  const keys = ['choose', 'gain', 'score', 'consent', 'force'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  const cornering = (ask: Ask, state: GameState, seed: number, i: number): Action => {
    const gains = ask.actions.filter((a) => a.type === 'campaign/league-gain' && a['resource'] !== undefined)
    if (gains.length > 0) {
      const had = (a: Action): number => resourcesHad(state, ask.faction, a['resource'] as Resource)
      return gains.reduce((best, a) => (had(a) > had(best) ? a : best))
    }
    // One of each to a deal: a resource, and a Favor from each side.
    const drafted = campaignState(state).summit?.deal?.items ?? []
    const adding = (kind: string): Action[] =>
      ask.actions.filter((a) => {
        const item = a['item'] as { kind: string; from: FactionId } | undefined
        if (a.type !== 'campaign/summit-add' || item?.kind !== kind) return false
        return !drafted.some((d) => d.kind === kind && (kind === 'resource' || d.from === item.from))
      })
    const picks = [
      ask.actions.filter((a) => a.type === 'ambition/declare'),
      adding('promise'),
      adding('resource'),
      drafted.length > 0 ? ask.actions.filter((a) => a.type === 'campaign/summit-propose' || a.type === 'campaign/summit-accept') : [],
      ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Tax'),
    ].find((some) => some.length > 0)
    return picks === undefined ? summiteer(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
  }
  for (let seed = 1; seed <= MAGNATE_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      const ask = act.continue
      const trade = ask.faction === 'red' ? ask.actions.find((a) => a.type === 'campaign/summit-export') : undefined
      act = applyExternal(act, trade ?? summiteer(ask, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const chapter = `Act II, chapter ${r.state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-magnate-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'magnate')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Magnate's objective, choosing a fate for Act II: the Magnate to keep, or the ${drawn.join(' or the ')}`)
        }
        const first = ask.actions[0]!
        const { state } = r
        const deal = campaignState(state).summit?.deal
        if (first.type === 'campaign/summit-consent' && ask.faction === 'red' && deal !== undefined && deal.items.length > 1) {
          const goods = deal.items.flatMap((item) => (item.kind === 'resource' && monopolist(state, item.resource) === 'red' ? [item.resource] : []))
          park('consent', `a Summit in ${chapter}: ${deal.with} accepted ${deal.by}'s deal, which moves ${goods.join(' and ')}, so it waits for red's consent`)
        }
        const dear = ask.actions.find(
          (a) => a.type === 'campaign/summit-force' && a['consent'] === 'red' && a['paid'] === true && (a['item'] as { kind: string }).kind === 'resource',
        )
        if (dear !== undefined) {
          const item = dear['item'] as { from: FactionId; resource: Resource }
          park('force', `a Call to Order in ${chapter}: ${ask.faction} may force 1 ${item.resource} out of ${item.from}, with red's consent asked for, or paid for with 1 of red's Favors`)
        }
        const next = applyExternal(r, kept ?? cornering(ask, state, seed + 1000 * again, i), registry)
        // One answer alone, so that any player's next click reaches it.
        if (ask.actions.length === 1) {
          const lines = next.state.log.slice(state.log.length)
          const took = lines.find((l) => l.startsWith('Gain Monopolies: red took') && l.includes('from the supply'))
          if (took !== undefined) park('gain', `the Edicts in ${chapter}, with the one answer left before Gain Monopolies: ${took.slice('Gain Monopolies: '.length)}`)
          const paid = lines.find((l) => l.startsWith('red advanced their objective') && l.includes(' for their '))
          if (paid !== undefined && monopoliesOf(state, 'red').length > 0) {
            park('score', `the end of ${chapter}: the one answer left ends it, and ${paid.replace('advanced', 'advances')}`)
          }
        }
        r = next
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Magnate kept in ${MAGNATE_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

/**
 * The Founder kept for Act II (docs/29 section 9), in games of three with red the Founder. The
 * search plays on from each Act I in which red completes the objective, as the other kept fates'
 * does, with red declaring and putting the Commonwealth Ambition marker down at each chance, and
 * everyone attaching Armistices, securing, and battling the Free States. Seven saves, each from the
 * first game that reaches it: the choice of the Founder to keep; the marker's question; Call for
 * Armistice; a card secured with an Armistice, with agents of two players to move; the dice of a
 * Member about to battle the Free States; and the one answer left before a chapter's end that the
 * Commonwealth wins, and before one that a player outside it does.
 */
function keptFounder(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'founder', yellow: 'magnate', blue: 'steward' }
  const keys = ['choose', 'mark', 'attach', 'move', 'disgrace', 'score', 'beaten'] as const
  const found: Partial<Record<(typeof keys)[number], Parked>> = {}
  const all = (): boolean => keys.every((key) => found[key] !== undefined)
  const uniting = (ask: Ask, state: GameState, seed: number, i: number): Action => {
    const secures = ask.actions.filter((a) => a.type === 'action/secure')
    const picks = [
      ask.actions.filter((a) => a.type === 'campaign/commonwealth-mark'),
      ask.actions.filter((a) => a.type === 'ambition/declare'),
      ask.actions.filter((a) => a.type === 'campaign/armistice-attach'),
      secures.filter((a) => armisticeAt(state, a['slot'] as number) !== undefined),
      secures,
      ask.actions.filter((a) => a.type === 'battle/target' && a['enemy'] === 'free'),
      ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Secure'),
      ask.actions.filter((a) => a.type === 'action/take' && a['action'] === 'Influence'),
    ].find((some) => some.length > 0)
    return picks === undefined ? summiteer(ask, seed, i) : picks[(seed * 7 + i * 13) % picks.length]!
  }
  for (let seed = 1; seed <= FOUNDER_SEEDS && !all(); seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let act = startGame(options, registry)
    const choosing = (r: RuleResult): boolean => r.continue.kind === 'ask' && r.continue.actions[0]?.type === 'campaign/choose-fate'
    for (let i = 0; i < STEPS && act.state.act === 1 && act.continue.kind === 'ask' && !choosing(act); i++) {
      act = applyExternal(act, summiteer(act.continue, seed, i), registry)
    }
    if (!choosing(act) || resolutionOf(act.state, 'red')?.completed !== true) continue
    for (let again = 0; again < KEPT_TRIES && !all(); again++) {
      let r = act
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0 && !all(); i++) {
        const ask = r.continue
        if (r.state.act > 2) break
        const { state } = r
        const chapter = `Act II, chapter ${state.chapter}`
        const park = (key: (typeof keys)[number], what: string): void => {
          found[key] ??= { file: `kept-founder-${key}.json`, what, seed, options, result: r }
        }
        const kept = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'founder')
        if (kept !== undefined) {
          const drawn = ask.actions.filter((a) => a !== kept).map((a) => FATE[a['fate'] as FateId].name)
          park('choose', `red, who completed the Founder's objective, choosing a fate for Act II: the Founder to keep, or the ${drawn.join(' or the ')}`)
        }
        const first = ask.actions[0]!
        if (first.type === 'campaign/commonwealth-mark') {
          park('mark', `red's declaration of ${String(first['ambition'])} in ${chapter}: the Commonwealth Ambition marker may go on it`)
        }
        if (first.type === 'campaign/armistice-attach' && ask.actions.length > 2) {
          park('attach', `Call for Armistice in ${chapter}: ${ask.faction}, the Member with the least Power, may attach an Armistice to a Court card`)
        }
        if (first.type === 'campaign/armistice-move' && ask.actions.length > 1) {
          const slot = (first['then'] as Action)['slot'] as number
          const on = contentsOf(state.figures, Location.court(slot)).map((id) => parseFigureId(id).color)
          if (new Set(on).size > 1) {
            const card = courtCard(contentsOf(state.courtCards, CourtPile.slot(slot))[0]!).name
            park('move', `${ask.faction} securing ${card} in ${chapter}, with an Armistice attached: each of the ${on.length} agents on it goes to another Court card`)
          }
        }
        const roll = ask.actions.find((a) => a.type === 'battle/roll')
        if (roll !== undefined && harmDisgraces(state, ask.faction, roll['enemy'] as ColorId) && membersOf(state).length === 3) {
          park('disgrace', `${ask.faction}, a Member of the Commonwealth, choosing dice against the Free States in ${String(roll['system'])} in ${chapter}: the battle ends their membership`)
        }
        const next = applyExternal(r, kept ?? uniting(ask, state, seed + 1000 * again, i), registry)
        // One answer alone, so that any player's next click reaches it.
        if (ask.actions.length === 1) {
          const lines = next.state.log.slice(state.log.length)
          const paid = lines.find((l) => l.startsWith('red advanced their objective') && l.includes('the Commonwealth winning'))
          if (paid !== undefined) park('score', `the end of ${chapter}: the one answer left scores it, and ${paid.replace('advanced', 'advances')}`)
          const beat = lines.find((l) => l.includes(' against the Commonwealth for '))
          if (beat !== undefined) park('beaten', `the end of ${chapter}: the one answer left scores it, and ${beat.replace(' won ', ' wins ')}`)
        }
        r = next
      }
    }
  }
  return keys.map((key) => {
    const parked = found[key]
    if (parked === undefined) throw new Error(`no Founder kept in ${FOUNDER_SEEDS} games of three reached the ${key} save`)
    return parked
  })
}

/**
 * The Planet Breaker's Breaking Worlds (docs/26 PR H5), in games of three as for its Fragments,
 * walked by a player who hurries the Planet Breaker on to the Planet Hammer, Prepares and Breaks,
 * and sends a rival after the Refugees card the break brings into the Court. Five saves, each from
 * the first game that reaches it (Resettle's played on from a break, `resettled`): a Build with Prepare on offer; a Battle with Break World on
 * offer; a rival asked whether to battle the Planet Breaker before the break; the first question
 * after a break, with the Broken World on the map and the Refugees card in the Court; and a rival
 * holding a Refugees card at a Build with Resettle on offer.
 *
 * Few games get there: the Fragments are on six planets, one in each cluster. The search runs
 * until the games between them have reached all five, up to `BREAKING_SEEDS` games.
 */
function breakingWorlds(): Parked[] {
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  let prepare: Parked | undefined
  let strike: Parked | undefined
  let rivals: Parked | undefined
  let broken: Parked | undefined
  let resettle: Parked | undefined
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    // Recorded, as a new game records it: the Planet Hammer works from rules 6 (`BREAKING_WORLDS_FROM`).
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let r = startGame(options, registry)
    let brokeHere = false
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const breaker = planetBreakerOf(r.state)
      const offered = (alt: string | RegExp): Action | undefined =>
        ask.actions.find(
          (a) => a.type === 'action/guild-alt' && (typeof alt === 'string' ? a['alt'] === alt : alt.test(String(a['alt']))),
        )
      const who = `${ask.faction}, the Planet Breaker,`
      if (prepare === undefined && offered('prepare') !== undefined) {
        prepare = { file: 'planet-breaker-prepare.json', what: `${who} holds the Planet Hammer, at a Build with Prepare on offer`, seed, options, result: r }
      }
      if (strike === undefined && offered('break') !== undefined) {
        strike = {
          file: 'planet-breaker-break.json',
          what: `${who} is at a Battle with Break World on offer at ${String(hammerToken(r.state))}`,
          seed,
          options,
          result: r,
        }
      }
      if (rivals === undefined && ask.actions.some((a) => a.type === 'campaign/planet-breaker-hold')) {
        rivals = {
          file: 'planet-breaker-rivals.json',
          what: `${ask.faction} is asked to battle the Planet Breaker at ${String(hammerToken(r.state))} before it breaks, or Decline`,
          seed,
          options,
          result: r,
        }
      }
      if (!brokeHere && brokenWorlds(r.state).length > 0) {
        brokeHere = true
        const at: Parked = { file: 'planet-breaker-broken.json', what: `${brokenWorlds(r.state)[0]!} is broken: its Broken World on the map`, seed, options, result: r }
        broken ??= at
        resettle ??= resettled(at, i)
      }
      const resettling = offered(/^resettle-/)
      if (resettle === undefined && resettling !== undefined) {
        resettle = {
          file: 'planet-breaker-resettle.json',
          what: `${ask.faction} holds ${courtCard(String(resettling['alt']).slice('resettle-'.length)).name}, at a Build with Resettle on offer`,
          seed,
          options,
          result: r,
        }
      }
      if (prepare && strike && rivals && broken && resettle) return [prepare, strike, rivals, broken, resettle]
      r = applyExternal(r, hammering(ask, r.state, breaker, seed, i), registry)
    }
  }
  throw new Error(`no ${BREAKING_SEEDS} games of three reached all of Breaking Worlds' saves between them`)
}

/**
 * A rival holding a Refugees card at a Build with Resettle on offer, played on from a break. Few
 * games go on from a break to a rival who takes the card and builds, so each game's first break
 * is played on by walkers seeded afresh, up to `RESETTLE_TRIES` times, until one does.
 */
function resettled(broken: Parked, from: number): Parked | undefined {
  for (let k = 0; k < RESETTLE_TRIES; k++) {
    let r = broken.result
    for (let i = from; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const resettling = ask.actions.find((a) => a.type === 'action/guild-alt' && /^resettle-/.test(String(a['alt'])))
      if (resettling !== undefined) {
        return {
          ...broken,
          file: 'planet-breaker-resettle.json',
          what: `${ask.faction} holds ${courtCard(String(resettling['alt']).slice('resettle-'.length)).name}, at a Build with Resettle on offer`,
          result: r,
        }
      }
      r = applyExternal(r, hammering(ask, r.state, planetBreakerOf(r.state), broken.seed + 7919 * k, i), registry)
    }
  }
  return undefined
}

/** Steps from `from` to the nearest of `goals`, over the board's links. */
function stepsTo(state: GameState, from: SystemId, goals: readonly SystemId[]): number {
  if (goals.includes(from)) return 0
  const seen = new Set([from])
  let frontier = [from]
  for (let d = 1; frontier.length > 0; d++) {
    const next: SystemId[] = []
    for (const s of frontier) {
      for (const t of connectedSystems(state.board, s)) {
        if (goals.includes(t)) return d
        if (seen.has(t)) continue
        seen.add(t)
        next.push(t)
      }
    }
    frontier = next
  }
  return Number.POSITIVE_INFINITY
}

/** Of the moves offered, the one that ends nearest `goals`, if it ends nearer than it began. */
function toward(state: GameState, picks: readonly Action[], goals: readonly SystemId[]): Action | undefined {
  if (picks.length === 0 || goals.length === 0) return undefined
  const best = [...picks].sort((a, b) => stepsTo(state, a['to'] as SystemId, goals) - stepsTo(state, b['to'] as SystemId, goals))[0]!
  return stepsTo(state, best['to'] as SystemId, goals) < stepsTo(state, best['from'] as SystemId, goals) ? best : undefined
}

/** The most ships of a move's counts offered. */
const most = (counts: readonly Action[]): Action | undefined => [...counts].sort((a, b) => Number(b['count']) - Number(a['count']))[0]

/** A lead, surpass or pivot of one of `suits`, if one is offered. */
function playing(ask: Ask, suits: readonly string[], seed: number, i: number): Action | undefined {
  const plays = ask.actions.filter(
    (a) => ['turn/lead', 'turn/surpass', 'turn/pivot'].includes(a.type) && suits.includes(String(a['suit'] ?? String(a['card']).split('-')[0])),
  )
  return plays.length > 0 ? plays[(seed + i) % plays.length] : undefined
}

/** The Court slot holding a Refugees card, if one does. */
const refugeeSlot = (state: GameState): number | undefined =>
  slotsInCourt(state).find((n) => contentsOf(state.courtCards, CourtPile.slot(n)).some((c) => REFUGEES.includes(c)))

/**
 * The seeded player, but the Planet Breaker goes for the nearest Fragments with its fleets and its
 * Flagship, plays Mobilization or Aggression to move and Construction or Administration to Repair,
 * Prepares as soon as it holds the Planet Hammer (where a rival has ships, or a Guild card of the
 * planet's type is in the Court) and Breaks on a later turn. Every rival lets the break go ahead,
 * goes for a Refugees card in the Court, and takes the one it holds to a planet of its type and
 * Resettles.
 */
function hammering(ask: Ask, state: GameState, breaker: FactionId | undefined, seed: number, i: number): Action {
  const fate = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'planet-breaker')
  if (fate !== undefined) return fate
  const find = (test: (a: Action) => boolean): Action | undefined => ask.actions.find(test)
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const take = (action: string): Action | undefined => find((a) => a.type === 'action/take' && a['action'] === action)
  const alt = (id: string | RegExp): Action | undefined =>
    find((a) => a.type === 'action/guild-alt' && (typeof id === 'string' ? a['alt'] === id : id.test(String(a['alt']))))
  if (ask.faction === breaker) {
    const hammer = hasLore(state, breaker, PLANET_HAMMER)
    const token = hammerToken(state)
    const own = of('campaign/planet-breaker-repair')[0] ?? alt('hammer') ?? alt('break') ?? (token === undefined ? alt('prepare') : undefined)
    if (own !== undefined) return own
    const prepares = of('campaign/planet-breaker-prepare')
    if (prepares.length > 0) {
      const rivalled = prepares.find((a) =>
        contentsOf(state.figures, Location.system(a['system'] as SystemId)).some((id) => {
          const { color, piece } = parseFigureId(id)
          return state.factions.includes(color as FactionId) && color !== breaker && (piece === 'Ship' || piece === 'Flagship')
        }),
      )
      const courted = prepares.find((a) => {
        const type = planetResource(state, a['system'] as SystemId)
        return slotsInCourt(state).some((n) =>
          contentsOf(state.courtCards, CourtPile.slot(n)).some((c) => courtCard(c).kind === 'guild' && courtCard(c).suit === type),
        )
      })
      return ((seed % 2 === 0 ? (rivalled ?? courted) : (courted ?? rivalled)) ?? prepares[0])!
    }
    if (hammer) {
      const next = token === undefined ? take('Build') : take('Battle')
      if (next !== undefined) return next
    }
    const holding = takeableFragments(state, breaker).length > 0
    if (holding) {
      const repair = take('Repair')
      if (repair !== undefined) return repair
    }
    const suits = hammer
      ? token === undefined ? ['Construction'] : ['Aggression']
      : holding ? ['Construction', 'Administration'] : ['Mobilization', 'Aggression']
    const play = playing(ask, suits, seed, i)
    if (play !== undefined) return play
    const fragments = fragmentsOnMap(state)
    if (fragments.length > 0) {
      const onward =
        toward(state, [...of('campaign/flagship-pick'), ...of('campaign/slipstream-pick')], fragments) ??
        most(of('campaign/slipstream-go').filter((a) => a['flagship'] !== true)) ??
        most(of('campaign/flagship-along')) ??
        of('campaign/slipstream')[0] ??
        toward(state, of('action/move-pick'), fragments) ??
        most(of('action/move-ships')) ??
        take('Move')
      if (onward !== undefined) return onward
    }
    const sycophants = of('campaign/planet-breaker-sycophants')[0]
    if (sycophants !== undefined) return sycophants
  } else {
    const yielding = of('campaign/planet-breaker-hold')[0] ?? alt(/^resettle-/) ?? of('campaign/planet-breaker-resettle')[0]
    if (yielding !== undefined) return yielding
    const held = REFUGEES.find((c) => hasGuild(state, ask.faction, c))
    if (held !== undefined) {
      const ready = resettlePlanets(state, ask.faction, held).length > 0
      const goals = state.board.systems.filter(
        (s) => !system(s).isGate && planetResource(state, s) === courtCard(held).suit && freeSlots(state, s) > 0,
      )
      const next =
        (ready ? take('Build') : undefined) ??
        toward(state, of('action/move-pick'), goals) ??
        most(of('action/move-ships')) ??
        playing(ask, ready ? ['Construction'] : ['Mobilization', 'Aggression'], seed, i) ??
        take('Move')
      if (next !== undefined) return next
    }
    const slot = refugeeSlot(state)
    if (slot !== undefined) {
      const next =
        find((a) => a.type === 'action/secure' && a['slot'] === slot) ??
        find((a) => a.type === 'action/influence' && a['slot'] === slot) ??
        take('Secure') ??
        take('Influence') ??
        playing(ask, ['Administration', 'Mobilization', 'Aggression'], seed, i)
      if (next !== undefined) return next
    }
  }
  const choices = ask.actions.filter(
    (a) => a.type !== 'turn/prelude-discard' && !(ask.faction === breaker && a.type === 'turn/prelude-guild' && a['card'] === 'f11-02'),
  )
  return summiteer(choices.length > 0 ? { ...ask, actions: choices } : ask, seed, i)
}

/** The seeded player, but the Hegemon plants, slips its Flagship on to new planets, and calls on the Song. */
function heralding(ask: Ask, hegemon: FactionId | undefined, seed: number, i: number): Action {
  if (ask.faction === hegemon) {
    const plant = ask.actions.find((a) => a.type === 'campaign/hegemon-plant')
    if (plant !== undefined) return plant
    const song = ask.actions.find((a) => a.type === 'action/guild-alt' && (a['alt'] === 'spirits' || a['alt'] === 'bodies'))
    if (song !== undefined && (seed + i) % 2 === 0) return song
    const call = ask.actions.find((a) => a.type === 'campaign/hegemon-spirits' || a.type === 'campaign/hegemon-bodies')
    if (call !== undefined) return call
    const slip = ask.actions.find((a) => a.type === 'campaign/slipstream' || a.type === 'campaign/slipstream-pick')
    if (slip !== undefined && (seed + i) % 3 !== 0) return slip
  }
  const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
  return summiteer(choices.length > 0 ? { ...ask, actions: choices } : ask, seed, i)
}

/**
 * A Flagship (docs/25 PRs G1 to G3), as the Pathfinder gains one (docs/26 section 2), with a
 * starport on the Slipstream Drive and a city on the Hull. Games of four reach Act II with no
 * option, and red takes the Pathfinder whenever it is dealt one. All six saves are from one game,
 * the first seed that reaches every one of them.
 *
 * One is the question the Pathfinder's setup asks, the system to place the Flagship in. The second
 * is the same game with it placed, in the first system offered, on the first question of Act II's
 * first chapter: the piece on the map, the player's buildings Free, and the starting pieces on its
 * board.
 *
 * The third plays that game on to a Build of red's with slots of the board open at the Flagship's
 * planet, a ship at the Flagship and a ship at a Free starport, red building whenever it can until
 * then.
 *
 * Two are for moving it. One is red's first Prelude after that with the Slipstream Drive on offer.
 * The other is a later Move, red moving whenever it can: its ships and an Imperial ship beside the
 * Flagship, and a Free starport it controls, so the Flagship may go with the fleet, stay, or go
 * alone and run on through the gates.
 *
 * The last is for a Repair of a board piece, which needs one built damaged, and so a system
 * somebody else controls. In the same game from the first save, the Flagship goes in another
 * system offered, where a rival has ships. Red moves its own ships out and leaves the Flagship
 * there, builds on its board once the rival controls the system, and repairs what arrives damaged.
 */
function flagship(): Parked[] {
  const who: FactionId = 'red'
  for (let seed = 1; seed <= FLAGSHIP_SEEDS; seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) })
    let r = startGame(options, registry)
    let i = 0
    for (; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      if (r.continue.faction === who && r.continue.actions[0]!.type === 'campaign/flagship-place') break
      r = applyExternal(r, pathfinding(r.continue, seed, i), registry)
    }
    if (r.continue.kind !== 'ask' || r.continue.actions[0]!.type !== 'campaign/flagship-place') continue
    if (campaignState(r.state).fates[who] !== 'pathfinder') continue
    const place = r
    const offered = r.continue.actions

    let board: RuleResult | undefined
    let build: RuleResult | undefined
    let slipstream: RuleResult | undefined
    let moving: RuleResult | undefined
    let a = applyExternal(place, offered[0]!, registry)
    for (let j = i + 1; j < 2 * STEPS && a.continue.kind === 'ask' && a.continue.actions.length > 0 && moving === undefined; j++) {
      const ask = a.continue
      if (board === undefined && a.state.act === 2 && a.state.chapter === 1) board = a
      if (board !== undefined && ask.faction === who) {
        if (build === undefined && buildReady(a, who)) build = a
        if (build !== undefined && slipstream === undefined && slipstreamOffered(a, who)) slipstream = a
        if (slipstream !== undefined && moveReady(a, who)) moving = a
        const take = ask.actions.find((x) => x.type === 'action/take' && x['action'] === (build === undefined ? 'Build' : 'Move'))
        if (take !== undefined) {
          a = applyExternal(a, take, registry)
          continue
        }
      }
      a = applyExternal(a, pathfinding(ask, seed, j), registry)
    }
    if (board === undefined || build === undefined || slipstream === undefined || moving === undefined) continue

    // Another system offered, where a rival has ships if one does.
    const sites = flagshipSites(place.state, who).filter((s) => s !== offered[0]!['system'])
    const away = sites.find((s) => place.state.factions.some((f) => f !== who && shipsBeside(place.state, f, s) > 0)) ?? sites[0]
    if (away === undefined) continue
    let repair: RuleResult | undefined
    let b = applyExternal(place, offered.find((x) => x['system'] === away)!, registry)
    for (let j = i + 1; j < 2 * STEPS && b.continue.kind === 'ask' && b.continue.actions.length > 0; j++) {
      const ask = b.continue
      if (b.state.act === 2 && b.state.chapter >= 1 && ask.faction === who) {
        if (repairReady(b, who)) {
          repair = b
          break
        }
        const pick = leaving(b, ask, who)
        if (pick !== undefined) {
          b = applyExternal(b, pick, registry)
          continue
        }
      }
      b = applyExternal(b, pathfinding(ask, seed, j), registry)
    }
    if (repair === undefined) continue

    const at = (result: RuleResult, file: string, what: string): Parked => ({ file, what, seed, options, result })
    const home = flagshipSystem(build.state, who)!
    const built = boardPieces(board.state, who).map((p) => `a ${p.piece.toLowerCase()} on the ${slotLabel(p.slot, p.row)}`)
    const open = openSlots(build.state, who).map((o) => slotLabel(o.slot, o.row))
    const worn = boardPieces(repair.state, who).filter((p) => p.damaged).map((p) => slotLabel(p.slot, p.row))
    const there = flagshipSystem(repair.state, who)!
    const held = repair.state.factions.find((f) => f !== who && rules(repair.state, f, there))
    const moveHome = flagshipSystem(moving.state, who)!
    return [
      at(place, 'flagship-place.json', `${who}, the Pathfinder, at its Act II setup: a system with their pieces for its Flagship (${offered.length} offered)`),
      at(
        board,
        'flagship-board.json',
        `Act II's first chapter, ${String(board.continue.kind === 'ask' ? board.continue.faction : '')}'s first question: ${who}'s Flagship in ${flagshipSystem(board.state, who)}, with ${built.join(' and ')} on its board`,
      ),
      at(
        build,
        'flagship-build.json',
        `${who} at a Build, their Flagship in ${home}, a ${planetResource(build.state, home)} planet: the ${open.join(' and the ')} open on its board, a ship at the Flagship and one at a Free starport`,
      ),
      at(repair, 'flagship-repair.json', `${who} at a Repair: their ${worn[0]} was built damaged, as ${held} controls ${there}, where red left the Flagship`),
      at(
        moving,
        'flagship-move.json',
        `${who} at a Move, their Flagship in ${moveHome} with ${shipsBeside(moving.state, who, moveHome)} of their ships and an Imperial ship, and a Free starport they control: it may go with a fleet, stay, or go alone, and a move to a gate runs on`,
      ),
      at(slipstream, 'flagship-slipstream.json', `${who}'s Prelude, their Flagship in ${flagshipSystem(slipstream.state, who)}: the Slipstream Drive on offer`),
    ]
  }
  throw new Error(`no game of four in ${FLAGSHIP_SEEDS} seeds reached all six Flagship saves with red the Pathfinder`)
}

/** The seeded player, but red takes the Pathfinder whenever it is dealt one, and the others leave it. */
function pathfinding(ask: Ask, seed: number, i: number): Action {
  const fates = ask.actions.filter((a) => a.type === 'campaign/choose-fate')
  const mine = (a: Action): boolean => a['fate'] === 'pathfinder'
  const fate = ask.faction === 'red' ? fates.find(mine) : fates.find((a) => !mine(a))
  if (fate !== undefined) return fate
  const choices = ask.actions.filter((a) => a.type !== 'turn/prelude-discard')
  return summiteer(choices.length > 0 ? { ...ask, actions: choices } : ask, seed, i)
}

const offeredIn = (r: RuleResult): readonly Action[] => (r.continue.kind === 'ask' ? r.continue.actions : [])

/** The Build `flagship-build.json` is for: each open slot of the board, a ship at the Flagship, and one at a Free starport. */
function buildReady(r: RuleResult, who: FactionId): boolean {
  if (r.continue.kind !== 'ask' || r.continue.faction !== who || r.continue.prompt !== 'Build') return false
  const offered = r.continue.actions
  const open = openSlots(r.state, who)
  const board = offered.filter((a) => a.type === 'campaign/flagship-build').map((a) => `${String(a['slot'])} ${String(a['row'])} ${String(a['piece'])}`)
  return (
    open.length > 0 &&
    board.join() === open.flatMap((o) => [`${o.slot} ${o.row} City`, `${o.slot} ${o.row} Starport`]).join() &&
    offered.filter((a) => a.type === 'action/build').map((a) => a['piece']).join() === 'Ship' &&
    offered.filter((a) => a.type === 'campaign/flagship-ship').map((a) => a['system']).join() === String(flagshipSystem(r.state, who))
  )
}

/** A Prelude of the Flagship's player with the Slipstream Drive on offer. */
function slipstreamOffered(r: RuleResult, who: FactionId): boolean {
  const types = offeredIn(r).map((a) => a.type)
  return types.includes('campaign/slipstream') && types.includes('turn/prelude-done') && slipstreamReady(r.state, who)
}

/**
 * The Move `flagship-move.json` is for, played out on copies: a fleet beside the Flagship, a run
 * to a gate from a Free starport, the Flagship alone or with the fleet, and an Imperial escort.
 */
function moveReady(r: RuleResult, who: FactionId): boolean {
  const home = flagshipSystem(r.state, who)
  if (r.continue.kind !== 'ask' || r.continue.faction !== who || home === undefined) return false
  const fromHome = r.continue.actions.filter((a) => a.type === 'action/move-pick' && a['from'] === home)
  if (fromHome.length === 0 || r.continue.actions.some((a) => a.type === 'campaign/flagship-pick')) return false
  const toGate = fromHome.find((a) => system(a['to'] as SystemId).isGate)
  if (toGate === undefined || !canCatapult(r.state, who, home, toGate['to'] as SystemId)) return false
  const size = applyExternal(r, toGate, registry)
  const only = offeredIn(size).find((a) => a.type === 'campaign/flagship-move')
  const ships = offeredIn(size).find((a) => a.type === 'action/move-ships')
  if (only?.['label'] !== 'Only your Flagship' || ships === undefined) return false
  const along = offeredIn(applyExternal(size, ships, registry)).map((a) => a.type)
  if (along.join() !== 'campaign/flagship-along,campaign/flagship-along') return false
  const escort = applyExternal(size, only, registry)
  const escorts = offeredIn(escort).filter((a) => a.type === 'campaign/escort')
  if (escorts.map((a) => a['imperial']).join() !== '1,0') return false
  const alone = applyExternal(escort, escorts[1]!, registry)
  return flagshipSystem(alone.state, who) === toGate['to'] && offeredIn(alone).some((a) => a.type === 'action/move-more')
}

/** The Repair `flagship-repair.json` is for: one board piece, built damaged where a rival controls. */
function repairReady(r: RuleResult, who: FactionId): boolean {
  if (r.continue.kind !== 'ask' || r.continue.faction !== who || r.continue.prompt !== 'Repair') return false
  const worn = boardPieces(r.state, who).filter((p) => p.damaged)
  if (worn.length !== 1) return false
  const repairs = r.continue.actions.filter((a) => a.type === 'action/repair').map((a) => `${String(a['figure'])} ${String(a['label'])}`)
  if (repairs.join() !== `${worn[0]!.id} Repair ${slotLabel(worn[0]!.slot, worn[0]!.row)}`) return false
  const s = flagshipSystem(r.state, who)!
  return (
    !rules(r.state, who, s) &&
    r.state.factions.some((f) => f !== who && rules(r.state, f, s)) &&
    r.state.log.some((l) => l.includes('on their Flagship board, as the') && l.includes('(damaged: ')) &&
    r.state.journal.some((entry) => entry.includes('campaign/flagship-along'))
  )
}

/**
 * Red in the Repair's game: its ships move out of the Flagship's system and leave the Flagship,
 * and once a rival controls the system it builds on the board there and repairs. Undefined where
 * none of that is on offer, for the seeded player to answer.
 */
function leaving(r: RuleResult, ask: Ask, who: FactionId): Action | undefined {
  const home = flagshipSystem(r.state, who)
  if (home === undefined) return undefined
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const take = (action: string): Action | undefined => of('action/take').find((a) => a['action'] === action)
  const leave = of('campaign/flagship-along').find((a) => a['label'] === 'Leave your Flagship')
  if (leave !== undefined) return leave
  if (!rules(r.state, who, home) && r.state.factions.some((f) => f !== who && rules(r.state, f, home))) {
    if (boardPieces(r.state, who).some((p) => p.damaged)) return take('Repair')
    return of('campaign/flagship-build')[0] ?? (openSlots(r.state, who).length > 0 ? take('Build') : undefined)
  }
  const out = of('action/move-pick').find((a) => a['from'] === home && a['to'] !== home)
  if (out !== undefined) return out
  const count = (a: Action): number => Number(/\d+/.exec(String(a['label']))?.[0] ?? 0)
  const sizes = of('action/move-ships')
  if (sizes.length > 0) return [...sizes].sort((x, y) => count(y) - count(x))[0]
  return take('Move')
}

/**
 * The seeded player again, spoiling for a fight over red's Flagship: red takes the Pathfinder,
 * builds on its board, a starport where either will go, and anyone beside it battles there, with
 * the most dice.
 */
function brawler(ask: Ask, state: GameState, seed: number, i: number): Action {
  const who: FactionId = 'red'
  if (ask.actions.some((a) => a.type === 'campaign/choose-fate')) return pathfinding(ask, seed, i)
  const home = flagshipSystem(state, who)
  const takes = (action: string): Action | undefined => ask.actions.find((a) => a.type === 'action/take' && a['action'] === action)
  if (ask.faction === who) {
    const onBoard = ask.actions.filter((a) => a.type === 'campaign/flagship-build')
    const build = onBoard.find((a) => a['piece'] === 'Starport') ?? onBoard[0] ?? (openSlots(state, who).length > 0 ? takes('Build') : undefined)
    if (build !== undefined) return build
  } else if (home !== undefined && shipsBeside(state, ask.faction, home) > 0) {
    const battle = takes('Battle')
    if (battle !== undefined) return battle
  }
  const dice = (a: Action): number => Number(a['skirmish']) + 1.5 * Number(a['assault']) + Number(a['raid'])
  const rolls = ask.actions.filter((a) => a.type === 'battle/roll')
  return (
    ask.actions.find((a) => a.type === 'battle/system' && a['system'] === home) ??
    ask.actions.find((a) => a.type === 'battle/target' && a['enemy'] === who) ??
    [...rolls].sort((a, b) => dice(b) - dice(a))[0] ??
    summiteer(ask, seed, i)
  )
}

/**
 * A Flagship's battles (docs/25 PR G4), in Act II with red the Pathfinder, as for `flagship`. In
 * one red attacks a rival's ships with a Flagship and ships, at the dice: a fresh starport or two
 * on the board adds to them. In the other a rival has rolled against a ship and the Flagship
 * beside it, with everything a board changes on the table: interception by the Defense Array,
 * more hits than the ship can take, a building hit, and an Upgrade under its Armor.
 */
function flagshipBattles(): Parked[] {
  const who: FactionId = 'red'
  let attack: Parked | undefined
  let defend: Parked | undefined
  for (let seed = 1; seed <= FLAGSHIP_SEEDS && (attack === undefined || defend === undefined); seed++) {
    const options = campaignOptions({ factions: SEATS, seed, fates: fatesForSeats(SEATS) })
    let r = startGame(options, registry)
    for (let i = 0; i < 2 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
      const ask = r.continue
      const home = flagshipSystem(r.state, who)
      const rolls = ask.actions.filter((a) => a.type === 'battle/roll')
      if (home !== undefined && rolls.length > 0 && rolls[0]!['system'] === home) {
        const enemy = rolls[0]!['enemy'] as FactionId
        const ships = shipsBeside(r.state, who, home)
        const armored = boardPieces(r.state, who).some((p) => p.row === 'armor')
        const ports = freshBoardStarports(r.state, who)
        if (attack === undefined && ask.faction === who && SEATS.includes(enemy) && shipsBeside(r.state, enemy, home) > 1 && ships > 1 && ports > 1 && armored) {
          attack = {
            file: 'flagship-attack.json',
            what: `${who} choosing dice against ${enemy} in ${home}: one for each of their ${ships} ships there and each of the ${ports} fresh starports on their Flagship board`,
            seed,
            options,
            result: r,
          }
        }
        if (defend === undefined && enemy === who && ships > 0 && armored) {
          for (const roll of rolls) {
            const hit = applyExternal(r, roll, registry)
            const ctx = hit.continue.kind === 'ask' ? (hit.continue.actions[0]!['ctx'] as Record<string, number> | undefined) : undefined
            if (ctx === undefined || ctx['intercepted']! <= ships || ctx['ships']! <= 2 * ships || ctx['buildings']! === 0) continue
            defend = {
              file: 'flagship-defend.json',
              what:
                `${ask.faction} with their dice rolled against ${who} in ${home}, where a Flagship stands with ${ships} ship(s): ` +
                `${ctx['intercepted']} intercept hits to take, and ${ctx['ships']} hits and ${ctx['buildings']} building hit(s) to place`,
              seed,
              options,
              result: hit,
            }
            break
          }
        }
      }
      r = applyExternal(r, brawler(ask, r.state, seed, i), registry)
    }
  }
  if (attack === undefined) throw new Error('no game had the Flagship attack a rival with ships and a board to fight with')
  if (defend === undefined) throw new Error('no game had a rival roll interception, and hits for the board, against the Flagship')
  return [attack, defend]
}

/** How many of a player's own ships stand in a system. */
function shipsBeside(state: GameState, faction: FactionId, s: SystemId): number {
  return contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  }).length
}

/** How near red is to every Monopoly: those they have, and what they have of each other type. */
const cornered = (state: GameState): number =>
  (['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'] as const).reduce((sum, r) => {
    const n = resourcesHad(state, 'red', r)
    return sum + (monopolist(state, r) === 'red' ? 20 : n * n)
  }, 0)

/**
 * The seeded player where a Magnate is to complete Act II: red takes the step, or the action with a
 * step, that brings them nearest to every Monopoly, and never one that takes them further from it
 * while another is there. The others leave Tax alone when they can.
 */
function cornering(r: RuleResult, ask: Ask, salt: number, i: number): Action {
  const few = (list: readonly Action[]): Action => summiteer({ ...ask, actions: list.length > 0 ? list : ask.actions }, salt, i)
  if (ask.actions.some((a) => a.type.startsWith('campaign/summit'))) return few(ask.actions)
  if (ask.faction !== 'red') return few(ask.actions.filter((a) => !(a.type === 'action/take' && a['action'] === 'Tax')))
  const now = cornered(r.state)
  const rated = ask.actions.map((action) => {
    const next = applyExternal(r, action, registry)
    const c = next.continue
    const deeper = action.type === 'action/take' && c.kind === 'ask' && c.faction === 'red' ? c.actions : []
    return { action, worth: Math.max(cornered(next.state), ...deeper.map((a) => cornered(applyExternal(next, a, registry).state))) }
  })
  const best = Math.max(...rated.map(({ worth }) => worth))
  return few(rated.filter(({ worth }) => (best > now ? worth === best : worth >= now)).map(({ action }) => action))
}

/**
 * The seeded player where a Magnate is kept into Act III, in that act: red gains what they
 * have the most of, everyone taxes and declares when they can, and red builds with Prospectors.
 */
function enriching(ask: Ask, state: GameState, salt: number, i: number): Action {
  const gains = ask.actions.filter((a) => a.type === 'campaign/league-gain' && a['resource'] !== undefined)
  if (gains.length > 0) {
    const had = (a: Action): number => resourcesHad(state, ask.faction, a['resource'] as Resource)
    return gains.reduce((best, a) => (had(a) > had(best) ? a : best))
  }
  const picks = [
    ask.actions.filter((a) => a.type === 'campaign/scrap-monopoly' || a.type === 'campaign/extort'),
    ask.actions.filter((a) => a.type === 'ambition/declare'),
    ask.actions.filter((a) => a.type === 'action/tax-city'),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === (i % 3 === 0 ? 'Build' : 'Tax')),
    ask.actions.filter((a) => a.type === 'action/take' && a['action'] === (i % 2 === 0 ? 'Influence' : 'Secure')),
  ].find((some) => some.length > 0)
  return picks === undefined ? summiteer(ask, salt, i) : picks[(salt * 7 + i * 13) % picks.length]!
}

/**
 * The Magnate kept into Act III (docs/30 PR L11), with red the Magnate and Act III played over
 * `KEPT_TRIES` times from each game that completes the objective of Act I. Seven saves. Five are
 * games of two, where the fewest of a resource are more than half of it, with the objective of Act
 * II completed too: the setup, the Monopoly to scrap after a scoring, a Tax under each side of the
 * Economy, and a Build with Prospectors. Two are games of three with it failed: Extortion's Crisis,
 * and what it gives as it is secured.
 */
function escapedReach(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'scrap', 'closed', 'open', 'prospect', 'crisis', 'secured'].map((stop) => `content-riches-${stop}.json`)
  const pair: FactionId[] = ['red', 'yellow']
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const games = (completing: boolean): number[] =>
    Array.from({ length: MAGNATE_SEEDS }, (_, i) => (completing ? i + 1 : -i - 1))
  // Red is to complete Act II in the games of two, and to fail it in those of three.
  for (const game of [...games(true), ...games(false)]) {
    const [seed, completing] = [Math.abs(game), game > 0]
    // Each side of the Act II card has its own cards, and so its own stops.
    const wanted = files.filter((file) => /crisis|secured/.test(file) !== completing)
    if (wanted.every((file) => found.has(file))) continue
    const seats = completing ? pair : trio
    const fates: Partial<Record<FactionId, FateId>> = completing ? { red: 'magnate', yellow: 'steward' } : { red: 'magnate', yellow: 'advocate', blue: 'steward' }
    const options = recordRulesVersion(campaignOptions({ factions: seats, seed, fates: fatesForSeats(seats, fates) }))
    /** Played on by the seeded player of `salt`, to the next act, or in Act II to the next chapter. */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const who = ask.faction
        const park = (stop: string, what: string): void => {
          const file = `content-riches-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        const scrap = of('campaign/scrap-monopoly')
        if (scrap.length > 0) {
          park('scrap', `the end of ${when}: red, the Magnate, must scrap 1 of ${scrap.length} Monopolies: ${scrap.map((a) => String(a['resource'])).join(' or ')}`)
        }
        const taxes = of('action/tax-city')
        const barred = state.board.systems.filter(
          (s) => closedTo(state, who, s) !== undefined && contentsOf(state.figures, Location.system(s)).some((id) => id.startsWith(`${who}/City/`)),
        )
        if (taxes.length > 0 && barred.length > 0) {
          park('closed', `${when}: ${who}, a Regent, is at a Tax, and Closed Economy keeps them from their own city in ${barred.join(' and ')}`)
        }
        const again = taxes.filter((a) =>
          contentsOf(state.figures, Location.system(a['system'] as SystemId)).some((id) => state.taxedThisTurn.includes(id) && parseFigureId(id).piece === 'City'),
        )
        if (again.length > 0 && economyOf(state) === 'open') {
          park('open', `${when}: ${who} is at a Tax by Open Economy, and may tax the city in ${String(again[0]!['system'])} again this turn`)
        }
        const far = of('action/build').filter(
          (a) => a['piece'] === 'City' && !contentsOf(state.figures, Location.system(a['system'] as SystemId)).some((id) => id.startsWith(`${who}/`)),
        )
        if (state.act === 3 && far.length > 1 && securedCards(state, who).includes(PROSPECTORS)) {
          park('prospect', `${when}: ${who} is at a Build with Prospectors, and may build a city on ${far.length} planets where they have no piece`)
        }
        const extort = of('campaign/extort')
        if (extort.length > 1) park('secured', `${when}: ${who} secured Extortion, and is to steal 1 resource from a Rival, one of ${extort.length} choices`)
        const kept = of('campaign/choose-fate').find((a) => a['fate'] === 'magnate')
        const answer =
          kept ?? (state.act === 1 ? summiteer(ask, salt, i) : state.act === 2 ? cornering(r, ask, salt, i) : enriching(ask, state, salt, i))
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${who}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Magnate: Escape the Reach/.test(line))) {
          park('setup', `Act III's setup in a game of two: ${press} sets up red, the Magnate, whose Act II objective is complete`)
        }
        if (ask.actions.length === 1 && said.some((line) => / discarded 1/.test(line) && line.startsWith('Extortion: '))) {
          park('crisis', `${when}: ${press} goes on to Extortion's Crisis, where whoever has the most of each resource discards 1`)
        }
        if (r.state.act > state.act || (state.act === 2 && r.state.chapter > state.chapter)) return r
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    if (two === undefined || campaignState(two.state).fates['red'] !== 'magnate') continue
    for (let again = 0; again < (completing ? 4 : 1) && wanted.some((file) => !found.has(file)); again++) {
      // Each chapter of Act II is played some times over, and the best of them for red goes on.
      let three = two
      while (three.state.act === 2) {
        const left = ({ state }: RuleResult): number =>
          state.act > 2 ? (resolutionOf(state, 'red', 2)?.completed === true ? -1 : 99) : (objectiveOf(state, 'red') ?? 12) - cornered(state) / 1000
        const ends = Array.from({ length: completing ? CHAPTER_TRIES : 1 }, (_, t) => walk(three, seed + 1000 * t + 539 * again)).filter((r) => r !== undefined)
        if (ends.length === 0) break
        three = ends.reduce((best, r) => (left(r) < left(best) ? r : best))
      }
      if (resolutionOf(three.state, 'red', 2)?.completed !== completing) continue
      for (let t = 0; t < KEPT_TRIES && wanted.some((file) => !found.has(file)); t++) walk(three, seed + t)
    }
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Magnate's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The seeded player where a Pacifist is to complete Act II and be kept: they declare Empath and
 * spend Psionic while it is declared, turn Witnesses (`witnessing`), and neither battle nor secure
 * a card with a Rival's agents on it. In Act III their Rivals battle when they can, and everyone
 * goes after Itinerant Empaths and Forgives in a Summit.
 */
function keepingPeace(ask: Ask, state: GameState, pacifist: FactionId | undefined, salt: number, i: number): Action {
  if (state.act === 1 || pacifist === undefined) return summiteer(ask, salt, i)
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const taking = (action: string): Action[] => of('action/take').filter((a) => a['action'] === action)
  const mine = ask.faction === pacifist
  const empath = [...of('campaign/witness-declare'), ...of('ambition/declare').filter((a) => a['ambition'] === 'Empath')]
  if (empath.length > 0 && (mine || state.act === 3)) return empath[0]!
  if (state.act === 3) {
    const pardon = [...of('campaign/summit-pardon'), ...of('campaign/summit-forgive')]
    if (pardon.length > 0) return pardon[(salt + i) % pardon.length]!
    const slot = slotsInCourt(state).find((n) => contentsOf(state.courtCards, CourtPile.slot(n)).some((card) => rulesOf(card) === ITINERANT_EMPATHS))
    const court = [...of('action/secure'), ...of('action/influence')].find((a) => a['slot'] === slot)
    if (court !== undefined) return court
    if (!mine && taking('Battle').length > 0 && (salt + i) % 3 !== 0) return taking('Battle')[0]!
  }
  if (!mine) return summiteer(ask, salt, i)
  const spreading = state.act === 2 && state.declared.some((d) => d.ambition === 'Empath')
  const spent = spreading ? ask.actions.find((a) => /^turn\/prelude-(spend|discard)$/.test(a.type) && a['resource'] === 'Psionic') : undefined
  if (spent !== undefined) return spent
  const captive = (a: Action): boolean =>
    a.type === 'action/secure' &&
    contentsOf(state.figures, Location.court(Number(a['slot']))).some((id) => parseFigureId(id).color !== ask.faction)
  const calm = ask.actions.filter((a) => !(a.type === 'action/take' && a['action'] === 'Battle') && !captive(a))
  const quiet = calm.length > 0 ? { ...ask, actions: calm } : ask
  return state.act === 2 ? witnessing(quiet, state, salt, i) : summiteer(quiet, salt, i)
}

/**
 * The Pacifist kept for Act III (docs/30 PR L12), in games of three with whoever drew the fate for
 * Act II, with Act III played over `KEPT_TRIES` times from each. Where they completed Act II there
 * are seven saves: the setup; an attack at its dice that provokes Outrage by Empathy for All; a
 * Summit's caller who may Forgive a Rival without their consent, and the Outrages to choose from;
 * Rebuke of the Empaths, with a discard and a gain; and the ends of a chapter that fulfill one
 * grand ambition and both. Where they failed it, it is Itinerant Empaths' Crisis.
 */
function nonviolence(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'battle', 'summit', 'forgive', 'rebuke', 'one', 'both', 'empaths'].map((stop) => `nonviolence-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  const wanted = (completed: boolean): boolean => files.some((file) => /empaths/.test(file) !== completed && !found.has(file))
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let pacifist: FactionId | undefined
    /**
     * Played on by the seeded player of `salt`, to the start of Act III or, from there, its end.
     */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < 3 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `nonviolence-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        const choice = of('campaign/choose-fate').find((a) => a['fate'] === 'pacifist')
        if (state.act === 2) pacifist = state.factions.find((f) => campaignState(state).fates[f] === 'pacifist')
        // A game with nothing to find in it: nobody drew the fate.
        if (state.act === 2 && pacifist === undefined && ask.actions[0]!.type !== 'campaign/choose-fate') return undefined
        const who = ask.faction === pacifist ? `${ask.faction}, the Pacifist,` : ask.faction
        const roll = of('battle/roll')[0]
        if (state.act === 3 && roll !== undefined) {
          const s = roll['system'] as SystemId
          const resource = empathyProvokes(state, ask.faction, s)
          if (resource !== undefined) {
            park('battle', `${when}: ${who} is at the dice of an attack in ${s}, which provokes their ${resource} Outrage, hits or none`)
          }
        }
        const pardons = of('campaign/summit-pardon')
        if (pardons.length > 0) {
          park('summit', `${when}: ${who} is at the Call to Order, and may Forgive ${pardons.map((a) => String(a['rival'])).join(' or ')} without their consent`)
        }
        const forgives = of('campaign/summit-forgive')
        if (forgives.length > 1) {
          park('forgive', `${when}: ${who} is to give a Rival 1 Psionic and Forgive an Outrage of theirs, one of ${forgives.length}`)
        }
        const answer = choice ?? keepingPeace(ask, state, pacifist, salt, i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Pacifist: Demonstrate Nonviolence/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up ${pacifist}, the Pacifist, whose Act II objective is complete`)
        }
        if (said.some((line) => /^Rebuke of the Empaths: .* discarded/.test(line)) && said.some((line) => /^Rebuke of the Empaths: .* gained/.test(line))) {
          park('rebuke', `${when}: ${press} goes on to Rebuke of the Empaths, where players discard what matches their Outrage and then gain a Psionic`)
        }
        if (said.some((line) => /^Itinerant Empaths: a crisis .* gained [1-9]/.test(line))) {
          park('empaths', `${when}: ${press} goes on to Itinerant Empaths' Crisis, which fills the empty slots of the player with the least Power`)
        }
        const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const [, how, power] = paid as unknown as [string, string, string]
          park(how, `the end of ${when}: ${press} scores it, and ${pacifist}, the Pacifist, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
        }
        if (state.act === 2 && r.state.act === 3) return r
      }
      return undefined
    }
    const begun = walk(startGame(options, registry), seed)
    if (begun === undefined) continue
    const completed = resolutionOf(begun.state, pacifist!)?.completed === true
    for (let t = 0; t < KEPT_TRIES && wanted(completed); t++) walk(begun, seed + BREAKING_SEEDS * t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Pacifist's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The seeded player where a Peacekeeper is to complete Act II and be kept: they tax for Weapons and
 * go to the planets that make them. In Act III whoever has the floor of a Summit Brokers Peace, and
 * is agreed with, the First Regent goes over to War, and everyone battles where there is Peace to
 * break and goes after the Arms Interests.
 */
function calling(ask: Ask, state: GameState, keeper: FactionId | undefined, salt: number, i: number): Action {
  if (state.act === 1 || keeper === undefined) return summiteer(ask, salt, i)
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const taking = (action: string): Action[] => of('action/take').filter((a) => a['action'] === action)
  const weapons = (s: unknown): boolean => planetResource(state, String(s) as SystemId) === 'Weapon'
  const one = (list: readonly Action[]): Action | undefined => list[(salt + i) % Math.max(list.length, 1)]
  if (state.act === 2) {
    if (ask.faction !== keeper) return summiteer(ask, salt, i)
    const armed = one([...of('action/tax-city'), ...of('action/build')].filter((a) => weapons(a['system'])))
    return armed ?? one([...taking('Tax'), ...taking('Build')]) ?? summiteer(ask, salt, i)
  }
  const broker = one([...of('campaign/summit-broker'), ...of('campaign/summit-broker-ask')])
  if (broker !== undefined && (salt + i) % 5 !== 0) return broker
  const consent = of('campaign/summit-broker-answer').find((a) => a['consents'] === true)
  if (consent !== undefined && (salt + i) % 5 !== 0) return consent
  const war = ask.actions.find((a) => /^campaign\/policy-/.test(a.type) && a['policy'] === 'war')
  if (war !== undefined && salt % 2 === 0) return war
  const slot = slotsInCourt(state).find((n) => contentsOf(state.courtCards, CourtPile.slot(n)).some((card) => rulesOf(card) === ARMS_INTEREST))
  const court = [...of('action/secure'), ...of('action/influence')].find((a) => a['slot'] === slot)
  return court ?? summiteer(ask, salt, i)
}

/**
 * The Peacekeeper kept for Act III (docs/30 PR L13), in games of three with whoever drew the fate
 * for Act II and completed it, with Act III played over `KEPT_TRIES` times from each. The saves are
 * the setup; an attack that waits for the Weapon it costs; a Summit's floor with Peace to broker,
 * and the choice of whose consent to have for it; the First Regent's choice by Empire Balks at
 * Peace; Peace Dividends; a Build with Arms Interest; and the ends of a chapter that fulfill one
 * grand ambition and both.
 */
function peacefulReach(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'ceasefire', 'broker', 'consent', 'balk', 'dividends', 'arms', 'one', 'both'].map((stop) => `peaceful-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let keeper: FactionId | undefined
    /**
     * Played on by the seeded player of `salt`, to the start of Act III or, from there, its end.
     */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < 3 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `peaceful-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        const choice = of('campaign/choose-fate').find((a) => a['fate'] === 'peacekeeper')
        if (state.act === 2) keeper = state.factions.find((f) => campaignState(state).fates[f] === 'peacekeeper')
        // A game with nothing to find in it: nobody drew the fate.
        if (state.act === 2 && keeper === undefined && ask.actions[0]!.type !== 'campaign/choose-fate') return undefined
        const who = ask.faction === keeper ? `${ask.faction}, the Peacekeeper,` : ask.faction
        const end = of('campaign/end-ceasefire')[0]
        if (end !== undefined && /^battle\//.test((end['then'] as Action).type)) {
          park('ceasefire', `${when}: ${who} attacks in ${String(end['system'])}, in a cluster at Peace, and is to spend a Weapon to end its Ceasefire`)
        }
        const floor = of('campaign/summit-broker').filter((a) => a['rival'] === undefined)
        if (floor.length > 0) {
          park('broker', `${when}: ${who} has the floor of a Summit, and may Broker Peace in cluster ${floor.map((a) => String(a['cluster'])).join(' or ')}`)
        }
        const asks = of('campaign/summit-broker-ask')
        if (asks.length > 0 && of('campaign/summit-broker').length > 0) {
          park('consent', `${when}: ${who} is brokering Peace in cluster ${String(asks[0]!['cluster'])}, and may ask a Rival for their consent or return them a Favor`)
        }
        const balks = of('campaign/balk')
        if (balks.length > 0) {
          park('balk', `${when}: ${who} is First Regent, and by Empire Balks at Peace may turn cluster ${balks.map((a) => String(a['cluster'])).join(' or ')} to War`)
        }
        if (state.act === 3 && of('action/guild-alt').some((a) => a['alt'] === 'assemble')) {
          park('arms', `${when}: ${who} is at a Build with Arms Interest, and may Assemble a Weapon`)
        }
        const answer = choice ?? calling(ask, state, keeper, salt, i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Peacekeeper: A Peaceful Reach/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up ${keeper}, the Peacekeeper, whose Act II objective is complete`)
        }
        const dividends = said.filter((line) => /^Peace Dividends: \w+ gained/.test(line))
        if (dividends.length > 1) {
          park('dividends', `${when}: ${press} goes on to Peace Dividends, which give ${dividends.length} players Power for the systems they control in clusters at Peace`)
        }
        const paid = said.map((line) => /fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)).find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const [, how, power] = paid as unknown as [string, string, string]
          park(how, `the end of ${when}: ${press} scores it, and ${keeper}, the Peacekeeper, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
        }
        if (state.act === 2 && r.state.act === 3) return r
      }
      return undefined
    }
    const begun = walk(startGame(options, registry), seed)
    if (begun === undefined || resolutionOf(begun.state, keeper!)?.completed !== true) continue
    for (let t = 0; t < KEPT_TRIES && found.size < files.length; t++) walk(begun, seed + BREAKING_SEEDS * t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Peacekeeper's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * What the end of a chapter of Act II would advance red the Steward's objective by, with being
 * First Regent worth keeping for itself.
 */
function expanded(state: GameState): number {
  const held = state.board.systems.filter((s) =>
    contentsOf(state.figures, Location.system(s)).some((id) => id.startsWith('empire/Ship/') && !state.damaged.includes(id)),
  )
  const first = campaignState(state).firstRegent === 'red'
  return trustTokens(state).length + (first ? 2 + new Set(held.map((s) => system(s).cluster)).size : 0)
}

/**
 * Red's play for that: the answer, or the action with steps to come, that brings the most of it.
 */
function expanding(r: RuleResult, ask: Ask, salt: number, i: number): Action {
  const few = (list: readonly Action[]): Action => summiteer({ ...ask, actions: list.length > 0 ? list : ask.actions }, salt, i)
  if (ask.actions.some((a) => a.type.startsWith('campaign/summit'))) return few(ask.actions)
  /** The most that `depth` more answers of red's can bring. */
  const worth = (from: RuleResult, depth: number): number => {
    const c = from.continue
    if (depth === 0 || c.kind !== 'ask' || c.faction !== 'red') return expanded(from.state)
    return Math.max(...c.actions.map((a) => worth(applyExternal(from, a, registry), depth - 1)))
  }
  const steps = (a: Action): number => (a.type === 'action/take' && a['action'] === 'Move' ? 2 : a.type === 'action/move-pick' ? 1 : 0)
  const rated = ask.actions.map((action) => ({ action, worth: worth(applyExternal(r, action, registry), steps(action)) }))
  const best = Math.max(...rated.map((x) => x.worth))
  return few(rated.filter((x) => x.worth === best).map(({ action }) => action))
}

/**
 * The seeded player where a Steward is kept into Act III. In Act II red plays for their objective
 * and everyone else builds. In Act III everyone declares when they can and goes after the two cards
 * that the completed Act II brings, and in half the games red moves to the Outlaws' cities.
 */
function sponsoring(r: RuleResult, ask: Ask, salt: number, i: number): Action {
  const { state } = r
  const staying = ask.actions.filter((a) => a.type !== 'campaign/summit-leave' && a.type !== 'campaign/leave-empire')
  const pool = staying.length > 0 && (state.act < 3 || ask.faction === 'red') ? { ...ask, actions: staying } : ask
  if (state.act === 2 && ask.faction === 'red') return expanding(r, pool, salt, i)
  const of = (type: string): Action[] => pool.actions.filter((a) => a.type === type)
  const cards = slotsInCourt(state).filter((n) =>
    contentsOf(state.courtCards, CourtPile.slot(n)).some((card) => [NAVY_REPRISAL, COUNCIL_INSIDERS].includes(rulesOf(card))),
  )
  // The Demand of Govern with Authority falls on an Outlaw's city where there are Imperial ships.
  const cities = outlawCities(state)
  const sent = state.act === 3 && ask.faction === 'red' && salt % 2 === 1
  const picks = [
    state.act === 3 ? of('ambition/declare') : [],
    sent ? of('campaign/authority').filter((a) => a['to'] === 'escalation') : [],
    sent ? of('action/move-pick').filter((a) => cities.includes(a['to'] as SystemId)) : [],
    sent && cities.length > 0 && i % 3 !== 0 ? of('action/take').filter((a) => a['action'] === 'Move') : [],
    state.act === 3 ? [...of('action/secure'), ...of('action/influence')].filter((a) => cards.includes(Number(a['slot']))) : [],
    of('action/take').filter((a) => a['action'] === (state.act === 3 ? (i % 2 === 0 ? 'Secure' : 'Influence') : i % 3 === 0 ? 'Tax' : 'Build')),
  ].find((some) => some.length > 0)
  return picks === undefined ? summiteer(pool, salt, i) : picks[(salt * 7 + i * 13) % picks.length]!
}

/**
 * The Steward kept for Act III (docs/30 PR L14), in games of three with red the Steward, who
 * completes the objectives of both acts, which few do, so Act III is played over five times
 * `KEPT_TRIES` from each. The saves are the setup's choice of the Policy; Imperial Sponsor's two
 * questions, the ambition for the token and a resource for the Trust; an Outlaw who declared the
 * Sponsored ambition and picks a resource; a Demand on an Outlaw and War's second resource, under
 * Govern with Authority; Navy Reprisal and Council Insiders; and the ends of a chapter that fulfill
 * one grand ambition and both.
 */
function entrenchedEmpire(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['setup', 'token', 'trust', 'take', 'demand', 'arms', 'navy', 'insiders', 'one', 'both'].map((stop) => `sponsor-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'magnate', blue: 'advocate' }
  for (let seed = 1; seed <= STEWARD_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    /**
     * Played on by the seeded player of `salt`, to the next act, or in Act II to the next chapter.
     */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const who = ask.faction
        const c = campaignState(state)
        const outlaw = (f: FactionId): boolean => !c.regents.includes(f)
        const park = (stop: string, what: string): void => {
          const file = `sponsor-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        const kinds = (actions: readonly Action[]): string => actions.map((a) => String(a['resource'])).join(' or ')
        const policies = of('campaign/authority')
        if (policies.length === 3) park('setup', `Act III's setup in a game of three: ${who}, the First Regent, is to put one of the 3 Govern with Authority cards on top`)
        const boxes = of('campaign/sponsor')
        const at = c.sponsored
        if (at !== undefined && at !== 'tile' && boxes.length > 2) {
          park('token', `${when}: Imperial Sponsor, and ${who}, the First Regent, may move the Sponsored token from ${at} or leave it there`)
        }
        const adds = of('campaign/collect')
        if (of('campaign/sponsor-pass').length > 0 && adds.length > 1) {
          park('trust', `${when}: Imperial Sponsor, and ${who}, the First Regent, may add a ${[...new Set(adds.map((a) => String(a['resource'])))].join(' or ')} to the Imperial Trust`)
        }
        const takes = of('campaign/sponsored-take')
        // With a marker placed, as a Conspiracy pays nothing here.
        if (takes.length > 1 && outlaw(who) && Number(takes[0]!['power']) > 0) {
          park('take', `${when}: ${who}, an Outlaw, declared ${String(takes[0]!['ambition'])}, the Sponsored ambition, and is to take a ${kinds(takes)} from the Imperial Trust`)
        }
        const payer = adds[0]?.['payer'] as FactionId | undefined
        if (state.act === 3 && payer !== undefined && payer !== who && outlaw(payer)) {
          park('demand', `${when}: ${who}, the First Regent, is to collect the Demand under ${POLICY_NAME[c.policy]} from ${payer}, an Outlaw in a system the Empire controls`)
        }
        const arms = of('campaign/provided').filter((a) => a['resource'] !== undefined)
        if (arms.length > 1) {
          park('arms', `${when}: Distribute Arms, and ${who}, who takes the Imperial Action, is to give ${String(arms[0]!['to'])} any 1 resource`)
        }
        if (of('campaign/navy').length > 1) park('navy', `${when}: ${who} secured Navy Reprisal, and may resolve its Crisis in a cluster or hit the Imperial ships in one`)
        if (of('campaign/insiders-flip').length > 0) park('insiders', `${when}: ${who} secured a Guild card with Council Insiders, and may flip the Imperial Council to In Session`)
        const kept = of('campaign/choose-fate').find((a) => a['fate'] === 'steward')
        const answer = kept ?? (state.act === 1 ? (who === 'red' ? stewarding(ask, salt, i) : summiteer(ask, salt, i)) : sponsoring(r, ask, salt, i))
        r = applyExternal(r, answer, registry)
        const paid = r.state.log
          .slice(state.log.length)
          .map((line) => /^red fulfilled (one|both).* for (\d+) Power/.exec(line))
          .find((m) => m !== null)
        if (paid !== undefined && r.continue.kind !== 'gameOver') {
          const press = `${who}'s ${String(answer['label'] ?? answer.type)}`
          park(paid![1]!, `the end of ${when}: ${press} scores it, and red, the Steward, fulfills ${paid![1] === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${paid![2]!} Power`)
        }
        if (r.state.act > state.act || (state.act === 2 && r.state.chapter > state.chapter)) return r
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    if (two === undefined || campaignState(two.state).fates['red'] !== 'steward') continue
    // Each chapter of Act II is played some times over, and the best of them for red goes on.
    let three = two
    while (three.state.act === 2) {
      const left = ({ state }: RuleResult): number =>
        state.act > 2 ? (resolutionOf(state, 'red', 2)?.completed === true ? -1 : 99) : (objectiveOf(state, 'red') ?? 22)
      const ends = Array.from({ length: CHAPTER_TRIES }, (_, t) => walk(three, seed + 1000 * t)).filter((r) => r !== undefined)
      if (ends.length === 0) break
      three = ends.reduce((best, r) => (left(r) < left(best) ? r : best))
    }
    if (resolutionOf(three.state, 'red', 2)?.completed !== true) continue
    for (let t = 0; t < 5 * KEPT_TRIES && found.size < files.length; t++) walk(three, seed + t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Steward's was found, only: ${[...found.keys()].join(', ')}`)
}

/** How many moves each system is from `to`, on the map as it is. */
function stepsFrom(state: GameState, to: SystemId): ReadonlyMap<SystemId, number> {
  const steps = new Map<SystemId, number>([[to, 0]])
  for (const s of steps.keys()) {
    for (const next of connectedSystems(state.board, s)) if (!steps.has(next)) steps.set(next, steps.get(s)! + 1)
  }
  return steps
}

/**
 * A Pathfinder with a good nose: they take the Flagship to the planet where the Portal is, by its
 * Drive and by moves, keep a resource that a search there may be paid with, and search. The seeded
 * searcher (`seeking`) rarely finds it, and an objective completed needs it found.
 */
function homing(ask: Ask, state: GameState, finder: FactionId, salt: number, i: number): Action {
  const goal = portalSearch(state)?.planet
  if (goal === undefined || ask.faction !== finder) return seeking(ask, finder, salt, i)
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const taking = (action: string): Action | undefined => of('action/take').find((a) => a['action'] === action)
  const there = flagshipSystem(state, finder) === goal
  const steps = stepsFrom(state, goal)
  const nearer = ask.actions.find(
    (a) => /^campaign\/(slipstream|flagship)-pick$/.test(a.type) && steps.get(a['to'] as SystemId)! < steps.get(a['from'] as SystemId)!,
  )
  const alone = of('campaign/slipstream-go').find((a) => a['count'] === undefined && a['pieces'] === undefined)
  const pays = typesFromElsewhere(state, goal)
  const kept = heldTokens(state.resources, slotsOf(state, finder)).some((t) => pays.some((r) => t.startsWith(r)))
  const tax = of('action/tax-city').find((a) => pays.includes(planetResource(state, a['system'] as SystemId)!))
  const go =
    of('campaign/pathfinder-search').find((a) => a['system'] === goal) ??
    (there ? undefined : (of('campaign/slipstream')[0] ?? nearer ?? alone)) ??
    (kept ? undefined : (tax ?? taking('Tax'))) ??
    (there ? undefined : taking('Move'))
  if (go !== undefined) return go
  const thrifty = ask.actions.filter((a) => !/^turn\/prelude-(spend|discard)$|^campaign\/pathfinder-search$/.test(a.type) && !(there && /^campaign\/(slipstream|flagship)/.test(a.type)))
  return summiteer(thrifty.length > 0 ? { ...ask, actions: thrifty } : ask, salt, i)
}

/**
 * The seeded player where a Pathfinder is kept into Act III. In Act II they search, by nose in half
 * the games. In Act III they go to the Portal and stay, and bring the Pilgrims there and through,
 * and everyone goes after the cards that turn on it.
 */
function delivering(ask: Ask, state: GameState, finder: FactionId | undefined, salt: number, i: number): Action {
  if (state.act === 1 || finder === undefined || ask.actions[0]!.type === 'campaign/choose-fate') return seeking(ask, undefined, salt, i)
  if (state.act === 2) return salt % 2 === 1 ? homing(ask, state, finder, salt, i) : seeking(ask, finder, salt, i)
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const taking = (action: string): Action[] => of('action/take').filter((a) => a['action'] === action)
  const cards = slotsInCourt(state).filter((n) =>
    contentsOf(state.courtCards, CourtPile.slot(n)).some((card) => [SEEK_THE_PORTAL, CALL_TO_PILGRIMAGE, PORTAL_SEEKERS].includes(rulesOf(card))),
  )
  const court = [...of('action/secure'), ...of('action/influence')].find((a) => cards.includes(Number(a['slot'])))
  if (court !== undefined) return court
  const after = cards.length > 0 && (salt + i) % 2 === 0 ? [...taking('Secure'), ...taking('Influence')][0] : undefined
  if (after !== undefined) return after
  const at = portalSystem(state)
  if (ask.faction !== finder || at === undefined) return summiteer(ask, salt, i)
  const steps = stepsFrom(state, at)
  const nearer = (a: { readonly from?: unknown; readonly to?: unknown }): number => steps.get(a.from as SystemId)! - steps.get(a.to as SystemId)!
  const walks = of('campaign/pilgrim-move')
  if (walks.length > 0) return walks.find((a) => nearer(a) > 0) ?? of('action/skip')[0]!
  const waiting = pilgrimsAt(state, at).length
  const through = of('campaign/use-portal')[0]
  if (through !== undefined && waiting > 0) return through
  const prelude = of('campaign/pilgrims')[0]
  if (prelude !== undefined && pilgrimMoves(state, finder).some((m) => nearer(m) > 0)) return prelude
  const legs = [...of('action/move-pick'), ...of('campaign/flagship-pick')].filter((a) => nearer(a) > 0)
  if (legs.length > 0) return legs[(salt + i) % legs.length]!
  // All the ships go, or half of them where they are at the Portal already.
  const fleets = of('action/move-ships')
  if (fleets.length > 0) return fleets.reduce((most, a) => (Number(a['count']) > Number(most['count']) ? a : most))
  const go = taking('Move')
  const there = rules(state, finder, at)
  if (go.length > 0 && (waiting > 0 && there ? true : !there || (salt + i) % 3 === 0)) return go[0]!
  const build = taking('Build')
  // Not Pilgrims again, which would open its question and leave it.
  const rest = ask.actions.filter((a) => a !== prelude)
  return build.length > 0 && (salt + i) % 2 === 0 ? build[0]! : summiteer(rest.length > 0 ? { ...ask, actions: rest } : ask, salt, i)
}

/**
 * The Pathfinder kept for Act III (docs/30 PR L15), in games of three with whoever drew the fate
 * for Act II, with Act III played over five times `KEPT_TRIES` from each. Where they completed Act
 * II there are nine saves: the build its Resolution card gives; the setup; the Pilgrims to move; a
 * Move that may use the Portal; the ships to scrap for Seek the Portal, by its Crisis and secured;
 * a suit for Call to Pilgrimage; and the ends of a chapter that fulfill one grand ambition and
 * both. Where they failed it, it is the end of a chapter that Portal Seekers adds to.
 */
function pilgrims(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['build', 'setup', 'move', 'portal', 'crisis', 'secure', 'suit', 'one', 'both', 'seekers'].map((stop) => `pilgrims-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  const wanted = (completed: boolean): boolean => files.some((file) => /seekers/.test(file) !== completed && !found.has(file))
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let finder: FactionId | undefined
    /**
     * Played on by the seeded player of `salt`, to the start of Act III or, from there, its end.
     */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < 3 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `pilgrims-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        if (state.act === 2) finder = state.factions.find((f) => campaignState(state).fates[f] === 'pathfinder')
        // A game with nothing to find in it: nobody drew the fate.
        if (state.act === 2 && finder === undefined && ask.actions[0]!.type !== 'campaign/choose-fate') return undefined
        const who = ask.faction === finder ? `${ask.faction}, the Pathfinder,` : ask.faction
        const at = portalSystem(state)
        const builds = of('campaign/flagship-build').filter((a) => a['anywhere'] === true)
        if (builds.length > 0) {
          park('build', `the end of Act II: ${who} completed the objective, and is to build an Upgrade or Armor on their Flagship board, in one of ${new Set(builds.map((a) => `${String(a['slot'])} ${String(a['row'])}`)).size} slots`)
        }
        const walks = of('campaign/pilgrim-move')
        if (new Set(walks.map((a) => a['from'])).size > 1) {
          park('move', `${when}: ${who} is to move their Pilgrims, one at a time, from ${[...new Set(walks.map((a) => String(a['from'])))].join(' or ')}`)
        }
        const portal = of('campaign/use-portal')[0]
        if (portal !== undefined && pilgrimsAt(state, at!).length > 0) {
          const n = pilgrimsAt(state, at!).length
          park('portal', `${when}: ${who} is at a Move, and may use the Portal at ${at!} to deliver ${n === 1 ? 'a Pilgrim' : `${n} Pilgrims`}`)
        }
        const mine = of('campaign/seek-scrap')
        if (mine.length > 2) park('crisis', `${when}: Seek the Portal's Crisis, and ${who} is to scrap one of their ships, in one of ${mine.length} stacks`)
        const ships = of('campaign/seek-ship')
        if (ships.length > 1) {
          park('secure', `${when}: ${who} secured Seek the Portal, controls the Portal at ${at!}, and may scrap ships there for 2 Power each`)
        }
        const suits = of('campaign/call-suit')
        if (suits.length > 0) {
          park('suit', `${when}: ${who} secured Call to Pilgrimage, and is to choose ${suits.map((a) => String(a['resource'])).join(' or ')}, whose Guild cards their Rivals discard`)
        }
        // Another player of the same kind now and then, as one can go round and round.
        const answer = delivering(ask, state, finder, salt + 2 * Math.floor(i / 400), i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const press = `${ask.faction}'s ${String(answer['label'] ?? answer.type)}`
        if (said.some((line) => /is the Pathfinder: See the Pilgrims Delivered/.test(line))) {
          park('setup', `Act III's setup in a game of three: ${press} sets up ${finder}, the Pathfinder, whose Act II objective is complete`)
        }
        for (const line of r.continue.kind === 'gameOver' ? [] : said) {
          const paid = /^(\w+) fulfilled (one|both) grand ambitions? for (\d+) Power/.exec(line)
          if (paid === null) continue
          const [, f, how, power] = paid as unknown as [string, FactionId, string, string]
          if (f === finder) {
            park(how, `the end of ${when}: ${press} scores it, and ${f}, the Pathfinder, fulfills ${how === 'one' ? 'one grand ambition' : 'both grand ambitions'} for ${power} Power`)
          } else if (hasGuild(state, f, PORTAL_SEEKERS) && /control of the Portal/.test(line)) {
            park('seekers', `the end of ${when}: ${press} scores it, and ${f}, who has Portal Seekers, controls the Portal and gains ${power} Power`)
          }
        }
        if (state.act === 2 && r.state.act === 3) return r
      }
      return undefined
    }
    const begun = walk(startGame(options, registry), seed)
    if (begun === undefined) continue
    const completed = resolutionOf(begun.state, finder!)?.completed === true
    for (let t = 0; t < 5 * KEPT_TRIES && wanted(completed); t++) walk(begun, seed + BREAKING_SEEDS * t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Pathfinder's was found, only: ${[...found.keys()].join(', ')}`)
}

/**
 * The seeded player where a Pirate is kept into Act III. In both acts the Pirate raids for the
 * Hoard (`pirating`). In Act III they put their Haven where they have pieces and no Rival does, and
 * declare what they can of it. Everyone turns the Court over and goes after Rumors Spread, a Rival
 * raids the Pirate, and two Rivals share a Rumor.
 */
function rumoring(ask: Ask, state: GameState, pirate: FactionId | undefined, salt: number, i: number): Action {
  const fate = ask.actions.find((a) => a.type === 'campaign/choose-fate' && a['fate'] === 'pirate')
  if (fate !== undefined) return fate
  if (state.act !== 3) return pirating(ask, state, pirate, salt, i)
  const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
  const taking = (action: string): Action[] => of('action/take').filter((a) => a['action'] === action)
  const says = of('campaign/haven-declare')
  if (says.length > 0) return says[0]!
  const rumors = of('campaign/rumor-place')
  if (rumors.length > 0) {
    const pieces = (s: SystemId, whose: (f: string) => boolean): number =>
      contentsOf(state.figures, Location.system(s)).filter((id) => whose(parseFigureId(id).color)).length
    const homes = state.board.systems.filter((s) => planetResource(state, s) !== undefined && pieces(s, (f) => f === ask.faction) > 0)
    const home = homes.find((s) => pieces(s, (f) => f !== ask.faction) === 0) ?? homes[0]
    const by = rumors[0]!['face'] === 'cluster' ? 'cluster' : 'symbol'
    const fits = home === undefined || rumors[0]!['face'] === 'false' ? [] : rumors.filter((a) => system(a['system'] as SystemId)[by] === system(home)[by])
    return (fits.length > 0 ? fits : rumors)[salt % (fits.length > 0 ? fits.length : rumors.length)]!
  }
  // The Hoard's Material and Fuel are spent, and what is left kept.
  const spend = [...of('campaign/hoard-spend'), ...of('campaign/hoard-place')]
  if (spend.length > 0) return spend[0]!
  const looks = of('campaign/rumor-agent')
  if (looks.length > 0) return looks[(salt + i) % looks.length]!
  const shared = of('campaign/summit-add').find((a) => (a['item'] as { kind: string }).kind === 'rumor')
  if (shared !== undefined) return shared
  const spreads = slotsInCourt(state).filter((n) => contentsOf(state.courtCards, CourtPile.slot(n)).some((card) => rulesOf(card) === RUMORS_SPREAD))
  const court = [...of('action/secure'), ...of('action/influence')].find((a) => spreads.includes(Number(a['slot'])))
  if (court !== undefined) return court
  const turn = (salt + i) % (spreads.length > 0 ? 2 : 3) === 0
  const after = turn ? [...taking('Secure'), ...taking('Influence')][0] : undefined
  if (after !== undefined) return after
  // In half the games they leave the Pirate alone, who may keep a Hoard then.
  if (ask.faction !== pirate && salt % 2 === 0) {
    const raids = of('battle/raid-take')
    if (raids.length > 0) return raids[(salt + i) % raids.length]!
    const rolls = of('battle/roll').filter((a) => a['enemy'] === pirate)
    if (rolls.length > 0) return rolls.reduce((most, a) => (Number(a['raid']) > Number(most['raid']) ? a : most))
    const foes = of('battle/pick').filter((a) => a['enemy'] === pirate)
    if (foes.length > 0) return foes[(salt + i) % foes.length]!
    const battle = taking('Battle')
    if (battle.length > 0 && (salt + i) % 2 === 0) return battle[0]!
  }
  return pirating(ask, state, pirate, salt, i)
}

/**
 * The Pirate kept for Act III (docs/30 PR L16), in games of three with whoever drew the fate for
 * Act II, with Act III played over five times `KEPT_TRIES` from each. There are nine saves: the
 * Hoard to empty, by its Resolution card; the setup's first Rumor; an agent to put on a Rumor, by
 * Rumors Spread and by a raid; Share Rumor on offer at a Summit; Rumors Spread's Crisis; a city to
 * tax by Pirate Smugglers; what to declare of the Haven; and the last guesses.
 */
function hiddenHaven(): Parked[] {
  const found = new Map<string, Parked>()
  const files = ['empty', 'setup', 'secured', 'raid', 'share', 'crisis', 'smuggle', 'declare', 'guess'].map((stop) => `haven-${stop}.json`)
  const trio: FactionId[] = ['red', 'yellow', 'blue']
  const fates: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder', blue: 'magnate' }
  for (let seed = 1; seed <= BREAKING_SEEDS; seed++) {
    const options = recordRulesVersion(campaignOptions({ factions: trio, seed, fates: fatesForSeats(trio, fates) }))
    let pirate: FactionId | undefined
    /**
     * Played on by the seeded player of `salt`, to the next act, or in Act II to the next chapter.
     */
    const walk = (from: RuleResult, salt: number): RuleResult | undefined => {
      let r = from
      for (let i = 0; i < 3 * STEPS && r.continue.kind === 'ask' && r.continue.actions.length > 0; i++) {
        const ask = r.continue
        const last = r
        const { state } = r
        const park = (stop: string, what: string): void => {
          const file = `haven-${stop}.json`
          if (!found.has(file)) found.set(file, { file, what, seed, options, result: last })
        }
        const when = `Act III, chapter ${state.chapter}`
        const of = (type: string): Action[] => ask.actions.filter((a) => a.type === type)
        if (state.act === 2) pirate = state.factions.find((f) => campaignState(state).fates[f] === 'pirate')
        // A game with nothing to find in it: nobody drew the fate.
        if (state.act === 2 && pirate === undefined && ask.actions[0]!.type !== 'campaign/choose-fate') return undefined
        const who = ask.faction === pirate ? `${ask.faction}, the Pirate,` : ask.faction
        const spends = of('campaign/hoard-spend')
        if (spends.length > 0) {
          park('empty', `the end of Act II: ${who} completed the objective, and may spend ${[...new Set(spends.map((a) => `${String(a['resource'])} to ${String(a['action'])}`))].join(' or ')} from a Hoard of ${hoardTokens(state, pirate!).length}`)
        }
        if (of('campaign/rumor-place').length > 0) park('setup', `Act III's setup in a game of three: ${who} is to place the first of the 4 Rumors, on their own`)
        const looks = of('campaign/rumor-agent')
        const chance = looks[0]?.['chance'] === 'raid' ? 'raid' : 'secured'
        if (looks.length > 1) {
          park(chance, `${when}: ${who} ${chance === 'raid' ? `stole from ${pirate!}, the Pirate` : 'secured Rumors Spread'}, and may put an agent on one of ${looks.length} Rumors`)
        }
        const shared = of('campaign/summit-add').find((a) => (a['item'] as { kind: string }).kind === 'rumor')
        if (shared !== undefined) {
          park('share', `${when}: ${who} is at a Summit, and may add Share Rumor to a deal: "${String(shared['label'])}"`)
        }
        const smuggled = of('action/tax-city').find((a) => !rules(state, ask.faction, a['system'] as SystemId) && smuggles(state, ask.faction, a['system'] as SystemId))
        if (smuggled !== undefined) {
          park('smuggle', `${when}: ${who} is at a Tax with Pirate Smugglers, which lets them tax a Rival's city at ${String(smuggled['system'])} without control`)
        }
        const says = of('campaign/haven-declare')
        if (says[0]?.['says'] === 'both') {
          park('declare', `the end of ${when}: ${who} has ${hoardTokens(state, pirate!).length} resources on the Hoard, and may truthfully declare both things of the Haven`)
        }
        const guesses = of('campaign/haven-guess').filter((a) => a['system'] !== undefined)
        if (guesses.length > 1) park('guess', `the end of Act III: ${who} may guess where ${pirate!}'s Haven is, of ${guesses.length} planets they control`)
        // Another player of the same kind now and then, as one can go round and round.
        const answer = rumoring(ask, state, pirate, salt + 2 * Math.floor(i / 400), i)
        r = applyExternal(r, answer, registry)
        const said = r.state.log.slice(state.log.length)
        const turned = said.filter((line) => /^Rumors Spread: the Rumor at \S+ was turned face up/.test(line)).length
        if (turned > 0 && said.some((line) => /^Rumors Spread: .* back to supply/.test(line))) {
          park('crisis', `${when}: ${ask.faction}'s ${String(answer['label'] ?? answer.type)} brings Rumors Spread's Crisis, which turns ${turned === 1 ? 'a Rumor' : `${turned} Rumors`} face up and sends home the agents there`)
        }
        if (r.state.act > state.act || (state.act === 2 && r.state.chapter > state.chapter)) return r
      }
      return undefined
    }
    const two = walk(startGame(options, registry), seed)
    pirate = two?.state.factions.find((f) => campaignState(two.state).nextFates[f] === 'pirate' || campaignState(two.state).fates[f] === 'pirate')
    if (two === undefined || pirate === undefined) continue
    // Each chapter of Act II is played some times over, and the best of them for the Pirate goes
    // on.
    let three = two
    while (three.state.act === 2) {
      const left = ({ state }: RuleResult): number =>
        state.act > 2 ? (resolutionOf(state, pirate!, 2)?.completed === true ? -1 : 99) : (objectiveOf(state, pirate!) ?? PIRATE_OBJECTIVE[3]!)
      const ends = Array.from({ length: CHAPTER_TRIES }, (_, t) => walk(three, seed + BREAKING_SEEDS * t)).filter((r) => r !== undefined)
      if (ends.length === 0) break
      three = ends.reduce((best, r) => (left(r) < left(best) ? r : best))
    }
    if (campaignState(three.state).fates[pirate] !== 'pirate' || three.state.act !== 3) continue
    for (let t = 0; t < 5 * KEPT_TRIES && found.size < files.length; t++) walk(three, seed + t)
    if (found.size === files.length) return files.map((file) => found.get(file)!)
  }
  throw new Error(`not every stop of the kept Pirate's was found, only: ${[...found.keys()].join(', ')}`)
}

const FATED: Partial<Record<FactionId, FateId>> = { red: 'steward', yellow: 'founder' }

const fated = offers(FATED, '-fates')
const all = [...fated, ...inside(fated[0]!, '-fates'), ...stops(), heaviest(FATED, '-fates'), edicts(), ...magnate(), ...advocate(), ...caretaker(), ...partisan(), ...admiral(), ...believer(), ...actEnd(), ...actTwo(), ...actThree(), ...blightSpeaker(), ...pirate(), ...peacekeeper(), ...pacifist(), ...warden(), ...pathfinder(), ...hegemon(), ...planetBreaker(), ...breakingWorlds(), ...partisanResolution(), ...magnateResolution(), ...founderResolution(), ...caretakerResolution(), ...believerResolution(), ...advocateResolution(), ...stewardResolution(), ...admiralResolution(), ...keptAdmiral(), ...keptSteward(), ...keptPartisan(), ...keptAdvocate(), ...keptCaretaker(), ...keptBeliever(), ...keptMagnate(), ...keptFounder(), ...flagship(), ...flagshipBattles(), ...resettling(), ...overlord(), ...redeemer(), ...guardian(), ...naturalist(), ...survivalist(), ...judge(), ...gateWraith(), ...conspiracy(), ...happyHosts(), ...powerBloc(), ...brokenWorldsKept(), ...gorgedBlight(), ...monopolyOnForce(), ...guildSupremacies(), ...guidedFlocks(), ...oldWays(), ...citiesFreedom(), ...dangerousLore(), ...escapedReach(), ...nonviolence(), ...peacefulReach(), ...entrenchedEmpire(), ...pilgrims(), ...hiddenHaven()]

/** "red Steward, yellow Founder, ...": who plays which fate in a save, in seating order. */
function fatesOf(options: NewGameOptions): string {
  const named = (options.ext?.['campaign'] as { fates?: Partial<Record<FactionId, FateId>> } | undefined)?.fates ?? {}
  return options.factions.map((f) => `${f} ${FATE[named[f]!].name}`).join(', ')
}

mkdirSync(OUT, { recursive: true })
for (const p of all) {
  writeFileSync(join(OUT, p.file), serializeGame(p.options, p.result))
  console.log(`${p.file}: ${p.what} (seed ${p.seed}, ${p.result.state.journal.length} actions in)`)
}

const readme = [
  '# Campaign saves',
  '',
  '**Generated — do not edit.** Rebuild with `npm run saves:campaign`.',
  '',
  'Each file is a real campaign game played into a Summit or onto one of an event\'s stops, so',
  'every position here is one the rules can reach. Load one with **Load** on the start screen or',
  'in the top bar. The four seats are one browser, as the campaign has no bots.',
  '',
  'Every seat has a fate, as in every game (docs/24 decision 2); the table lists them. A game',
  'that names fates for some seats gives the rest the first fates nobody holds. The `crises-`',
  'games are stopped on a step of the Crises: press Continue to see the next one.',
  '`crises-heavy-fates` is the one to step through a whole event with: Blight Crises that damage',
  'and destroy, ships the Imperial ships shield, and two Vox cards in the Court.',
  '',
  '`edicts-demand.json` is stopped on the Edicts\' Imperial Demand: press Continue for the',
  'Imperial Action, and any question it asks first.',
  '',
  'The `magnate-`, `advocate-`, `caretaker-`, `partisan-`, `admiral-` and `believer-` games have',
  'blue as that fate. The `admiral-` games have no Steward, so the Admiral is the First Regent.',
  '',
  'The `act-end` and `act-choose-fate` games are set up with the development option that deals',
  'the whole set of fates for Act II, built or not: a table of four is otherwise dealt one each.',
  'In `act-end.json` any choice ends Act I. Each player then chooses a fate for Act II, and the',
  'game stops between the acts. `act-choose-fate.json` is the same game on the first of those',
  'choices.',
  '',
  'The `act-two-` games are set up with the same option, and the fates not built for Act II are',
  'played inert: no setup and no objective. `act-two-begin.json` is stopped',
  'between the acts, on Begin Act II; `act-two-chapter-one.json` is the same game in Act II\'s first',
  'chapter.',
  '',
  'The `act-three-` games are one game, set up with the same option: no fate is built for Act III, so',
  'each is played inert. `act-three-choose.json` is a choice of a fate for Act III, with the fate the',
  'player completed to keep. `act-three-begin.json` is stopped between the acts, on Begin Act III. In',
  '`act-three-end.json` Act III\'s fourth chapter is about to be scored: any choice ends the campaign.',
  '',
  'The `blight-speaker-` games are set up with the same option, and a player dealt the Blight',
  'Speaker, a fate built for Act II, chose it. The table\'s fates are Act I\'s: the "Parked',
  'on" column names who plays the Blight Speaker. `blight-speaker-setup.json` is its Act II setup,',
  'on the first ship to scrap. In `blight-speaker-spawn.json` its player is at a Build with Spore',
  'Ships\' Spawn among the card actions.',
  '',
  'The `pirate-` games are games of two, which go on into Act II with no option, the Pirate one of',
  'the fates dealt. `pirate-setup.json` is the Pirate\'s setup: click a system for its',
  'Flagship, and fresh ships go to the gates of the clusters with no ship of theirs.',
  '`pirate-stash.json` is the Pirate\'s question after a steal, in a dialog: the Hoard or the open',
  'slot. In `pirate-fleet.json` the Pirate chooses dice where only the Pirate Fleet opens raid',
  'dice; the raid after takes resources only, one for each damaged defending ship.',
  '',
  'The `peacekeeper-` games are games of two, which go on into Act II with no option, and a player',
  'dealt the Peacekeeper chose it. `peacekeeper-setup.json` is its setup\'s replenish: click a system',
  'for a ship, until 8 are on the map. In `peacekeeper-arsenal.json` the Peacekeeper has taken a',
  'Weapon, and is asked in a dialog: onto Arsenal Keepers, or kept. `peacekeeper-edicts.json` is the',
  'Edicts with the Peacekeeper the First Regent, no answer of War offered.',
  '',
  'The `pacifist-` games are games of two, which go on into Act II with no option, and a player',
  'dealt the Pacifist chose it. `pacifist-setup.json` is its setup\'s replenish: click a system for a',
  'ship, until 8 are on the map, a Witness already at each Weapon planet. In `pacifist-carry.json`',
  'the Pacifist is moving a fleet: click the row with the number of Witnesses to go with it. In',
  '`pacifist-flip.json` they are at a Prelude: take the Witness as a Psionic, then declare Empath on',
  'the ambition track or skip, and each Psionic spent after that advances the objective. In',
  '`pacifist-well.json` they are arranging their slots: drag a Psionic onto the Well of Empathy',
  'beside the row, or off it into an open slot.',
  '',
  'The `warden-` games are games of two, which go on into Act II with no option, and a player dealt',
  'the Warden chose it. `warden-setup.json` is its setup\'s replenish: click a system for a ship,',
  'until 8 are on the map. In `warden-claim.json` Claim Fief is being taken: click the Court card to',
  'attach Claims of Nobility to, then the city for the Seat on the map, as in `warden-seat.json`.',
  '`warden-crisis.json` is the first of those at the card\'s own Crisis, with no Cancel, where no city',
  'can take a Seat. In `warden-tax.json` a Lord is taxing, and a Vassal\'s city is lit as a Loyal one',
  'is. In `warden-harm.json` a player is choosing dice for an attack that Feudal Law says is harm:',
  'the window says what it provokes, and it is provoked with no hit rolled.',
  '',
  'The `pathfinder-` games are games of three, which go on into Act II with no option, and a player',
  'dealt the Pathfinder chose it. `pathfinder-setup.json` is its setup\'s secret question, asked of',
  'the player to its right: on one screen, pass it to them first, then click a planet for the',
  'Portal. In `pathfinder-search.json` the Pathfinder is at a Prelude with Uncovering Clues on',
  'offer, Clues already on the map: spend a resource to search the Flagship\'s planet.',
  '',
  'The `hegemon-` games are games of four, which go on into Act II with no option, each player',
  'dealt one of the four fates built for it. `hegemon-setup.json` is the Hegemon\'s setup, after',
  'the replenish to 6 ships at its Flagship: click a ship to scrap, at the Flagship or in the',
  'supply, four times. In `hegemon-plant.json` the Hegemon is at a Prelude with Planting Banners on',
  'offer at its Flagship\'s planet. In `hegemon-song.json` it is at a Build with Call Bodies among',
  'the card actions and Banners on the map: click a Banner\'s planet for 2 fresh ships, or Move',
  'between planets with Banners as if they were adjacent.',
  '',
  'The `planet-breaker-` games are games of three, which go on into Act II with no option, and a',
  'player dealt the Planet Breaker chose it. `planet-breaker-setup.json` is its setup: click a',
  'system for its Flagship, with a Hammer Fragment on each of the six planets of the symbol rolled.',
  'In `planet-breaker-repair.json` the Planet Breaker is at a Repair with Repair Hammer among the',
  'card actions: click a Fragment in a system it controls to take it and place a fresh ship there.',
  '`planet-breaker-sycophants.json` is Sycophants\' offer after the Planet Breaker provoked',
  'Outrage: click a planet of that type for 2 fresh ships, or Decline. In',
  '`planet-breaker-prelude.json` it is at a Prelude with Sycophants\' 3 ships among the Guild',
  'abilities.',
  '',
  'The other `planet-breaker-` saves are one game of three that reached the Planet Hammer. In',
  '`planet-breaker-prepare.json` the Planet Breaker is at a Build with Prepare among the card',
  'actions: click it, then a planet it controls for the Hammer token. In',
  '`planet-breaker-break.json` it is at a Battle with Break World among the card actions, on a',
  'later turn. `planet-breaker-rivals.json` is the question each rival with ships there is asked',
  'next: battle the Planet Breaker first, or Decline. `planet-breaker-broken.json` is the first',
  'question after the break, with the Broken World on the map, its buildings on the card and the',
  'Refugees card of its type in the Court. In `planet-breaker-resettle.json` a rival holding a',
  'Refugees card is at a Build with Resettle on offer: click it, then a planet of its type.',
  '',
  'The `partisan-resolution-` games are games of three with blue the Partisan, recorded under the',
  'rules a new game is, so its Act I Resolution card is applied. `partisan-resolution-completed.json`',
  'is Act II\'s first question after blue completed the objective: blue holds Galactic Bards and',
  'the 5 Loyal cards are in the Court, row or deck. `partisan-resolution-failed.json` is the same',
  'question after blue failed it: the Unions, Galactic Bards and the 2 Outrage Spreads are in the',
  'Court, and blue\'s Outrage is cleared. `partisan-resolution-crisis.json` is a failed game later in Act',
  'II, stopped on the Court Crisis of an Outrage Spreads: every player provoked Outrage of the',
  'rolled planet\'s type, and the card was discarded.',
  '',
  'The `magnate-resolution-` games are games of three with blue the Magnate, recorded under the',
  'rules a new game is. `magnate-resolution-completed.json` is Act II\'s first question after blue',
  'completed the objective: Elder Broker, Relic Fence and Prison Wardens are in the Court, row or',
  'deck, the 5 Cartels are scrapped with the rest of the Magnate\'s Fate Set, and an Interest is',
  'back from the Court discard pile. `magnate-resolution-failed.json` is the same question after',
  'blue failed it: the 5 Cartels are in the Court. In `magnate-resolution-steal.json` a player',
  'holding the Weapon, Psionic or Relic Cartel is at a Prelude with its steal on offer.',
  '',
  'The `founder-resolution-` games are games of three with blue the Founder, recorded under the',
  'rules a new game is. `founder-resolution-completed.json` is Act II\'s first question after blue',
  'completed the objective: blue holds Book of Liberation, the 3 Political Intrigues are in the',
  'Court, row or deck, and the 4 Unions are scrapped with the rest of the Founder\'s Fate Set.',
  '`founder-resolution-failed.json` is the same question after blue failed it: the 4 Unions are in',
  'the Court. `founder-resolution-crisis.json` is a completed game later in Act II, stopped on the',
  'Court Crisis of a Political Intrigue: every player gave a Favor by the rolled symbol, and the',
  'card was buried. In `founder-resolution-free-build.json` blue is at a Build with Free buildings',
  'on offer: a ringed system\'s popover names each one Free.',
  '',
  'The `caretaker-resolution-` games are games of three with blue the Caretaker, recorded under the',
  'rules a new game is. `caretaker-resolution-completed.json` is Act II\'s first question after blue',
  'completed the objective: the Golems from the map are on blue\'s Golem Hearth, and the 4 Unstable',
  'cards and a lore card per player are in the Court, row or deck.',
  '`caretaker-resolution-failed.json` is the same question after blue failed it: the Golems on the',
  'map were scrapped, Stone-Speakers is in the Court, and so are the Unstable cards of the Golems',
  'still in play. `caretaker-resolution-crisis.json` is a game later in Act II, stopped on the Court',
  'Crisis of an Unstable card: the player with its Golem met it, and the card stays in the Court.',
  '',
  'The `believer-resolution-` games are games of three with blue the Believer, recorded under the',
  'rules a new game is, blue playing Act I to teach, declare and influence where it can.',
  '`believer-resolution-completed.json` is Act II\'s first question after blue completed the',
  'objective: blue holds The Young Light, and Plot to Kidnap and the Faithful cards left in the',
  'stack are in the Court. `believer-resolution-failed.json` is the same question after blue failed',
  'it: The Prodigal One, Secret Order and the Faithful cards left in the stack are in the Court.',
  '`believer-resolution-crisis.json` is the completed game later in Act II, stopped on the Court',
  'Crisis of Plot to Kidnap: The Young Light was taken from blue and attached to it, and the players',
  'with a Faithful card in hand discarded their highest. In `believer-resolution-placing.json` blue',
  'is at a Prelude holding The Prodigal One, which may be placed by red\'s Faithful 2.',
  '',
  'The `advocate-resolution-` games are games of three with blue the Advocate, recorded under the',
  'rules a new game is, blue playing Act I to Recover, use its Guild cards and declare where it can,',
  'and everyone playing Act II to attach a Liaison and secure where they can.',
  '`advocate-resolution-completed.json` is Act II\'s first question after blue completed the',
  'objective: Guild Overseers, the 5 Liaisons and Diplomatic Fiasco are in the Court.',
  '`advocate-resolution-failed.json` is the same question after blue failed it: Guild Overseers,',
  'Guild Struggle and the Liaisons of the suits blue held the most Guild cards of are in the Court.',
  'The rest are later in Act II: in `advocate-resolution-attach.json` a player is at a Prelude with a',
  'Liaison to attach to a Court card to declare its ambition; in `advocate-resolution-gain.json` a',
  'player copied for their Liaison\'s action and may gain its resource; in',
  '`advocate-resolution-overseers.json` a player secured Guild Overseers and searches the Court deck',
  'and discard pile for a Guild card; and in `advocate-resolution-struggle.json` a player chooses',
  'which Guild card to give to their left in Guild Struggle\'s Crisis.',
  '',
  'The `steward-resolution-` games are games of three with red the Steward, recorded under the rules',
  'a new game is, red playing Act I to declare where it can and never leave the Empire, and everyone',
  'playing Act II to use a Lesser Regent and secure where they can.',
  '`steward-resolution-completed.json` is Act II\'s first question after red completed the objective:',
  'Council Intrigue, Tax Collectors and Hunter Squads are in the Court and Imperial Protectors is in',
  'force. `steward-resolution-failed.json` is the same question after red failed it: Empire Falls',
  'and the 2 Lesser Regents are in the Court, and Dealmakers too if red still held it. The rest are',
  'later in Act II: `steward-resolution-spared.json` is the dice\'s stop, where Imperial Protectors',
  'spares a system the Empire controls from its Blight Crisis; `steward-resolution-falls.json` is the',
  'Court Crisis of Empire Falls on an Arrow, with every Regent an Outlaw and every Imperial ship hit;',
  'and in `steward-resolution-lesser.json` a player is at a Prelude with a Lesser Regent to discard',
  'to declare any ambition.',
  '',
  'The `admiral-resolution-` games are games of three with red the Admiral and no Steward, recorded',
  'under the rules a new game is. Red plays Act I to stay in the Empire, keep the Policy of',
  'Escalation, declare Warlord and battle with the Imperial ships. In Act II after a completed',
  'objective nobody leaves the Empire, and a Regent goes after a Rogue Admirals in the Court.',
  '`admiral-resolution-completed.json` is Act II\'s first question after red completed the objective:',
  'red holds Honor Guard, the Rogue Admirals and Court Enforcers are in the Court, and Use Imperial',
  'Foundries is in force.',
  '`admiral-resolution-failed.json` is the same question after red failed it: the edict is scrapped,',
  'and the Court Enforcers and Imperial Defectors are in the Court. The rest are later in Act II:',
  '`admiral-resolution-defectors.json` is the Court Crisis of Imperial Defectors, which replaced the',
  'Imperial ships in the rolled cluster with an Outlaw\'s; in `admiral-resolution-rogue-prelude.json`',
  'a player is at a Prelude with Rogue Admirals to discard to place Imperial ships; in',
  '`admiral-resolution-rogue-battle.json` its holder chooses how many Imperial ships attack a rival',
  'Regent with them; and in `admiral-resolution-foundries.json` the holder of Imperial Officers',
  'resolves Use Imperial Foundries with nobody the Admiral.',
  '',
  'The `kept-admiral-` games are games of three with red the Admiral, played as those are until red',
  'completes the objective, and then on into Act II with red keeping the fate and everyone securing',
  'where they can. `kept-admiral-choose.json` is the choice itself, the Admiral beside the fate drawn:',
  'each card opens to its Act II. In `kept-admiral-capture.json` red is at a Secure, and capturing the',
  'agent of a rival Regent advances the objective 2. `kept-admiral-crisis.json` is stopped on the',
  'Court Crisis of Command Chaos, which took Imperial Officers from its holder and has it attached. In',
  '`kept-admiral-join.json` an Outlaw secured Command Chaos and is asked whether to become a Regent.',
  '',
  'The `kept-steward-` games are games of three with red the Steward, played as the',
  '`steward-resolution-` games are until red completes the objective, and then on into Act II with red',
  'keeping the fate, everyone building where they can and nobody leaving the Empire.',
  '`kept-steward-choose.json` is the choice itself, the Steward beside the fate drawn.',
  '`kept-steward-demand.json` is stopped on the Demand of the Imperial Quorum, which says who takes',
  'its Action and who may change its Policy: press Continue for each question. In',
  '`kept-steward-action.json` the Regent with the most starports built, who is not First Regent, is',
  'asked whether to take the Imperial Action, and in `kept-steward-policy.json` the Regent with the',
  'most cities built whether to change the Imperial Policy, with War left out by their Oath of Peace.',
  '',
  'The `kept-partisan-` games are games of three with red the Partisan, played as the',
  '`partisan-resolution-` games are until red completes the objective, and then on into Act II with',
  'red keeping the fate, everyone securing where they can, and red declaring and seizing.',
  '`kept-partisan-choose.json` is the choice itself, the Partisan beside the fate drawn. In',
  '`kept-partisan-lead.json` red has the initiative, and the card they lead advances the objective 1.',
  'In `kept-partisan-seize.json` a rival has played a card and may seize the initiative as the law',
  'says, by provoking an Outrage and not by discarding a card. In `kept-partisan-hero.json` red has',
  'declared an ambition, and People\'s Hero shows each Outrage red has: one it may clear, which is',
  'worth 1 to the objective for each Guild card red has, and one it may not, with the reason.',
  '',
  'The `kept-advocate-` games are games of three with red the Advocate, who recovers and uses Guild',
  'cards until they complete the objective, and then on into Act II with red keeping the fate and',
  'everyone securing where they can and dealing in Guild cards. `kept-advocate-choose.json` is the',
  'choice itself, the Advocate beside the fate drawn. In `kept-advocate-demand.json` red may demand a',
  'Guild card, and each card that is closed says why. In `kept-advocate-answer.json` a rival has been',
  'asked for one: they give it and take a Favor, or keep it and give one. In',
  '`kept-advocate-consent.json` a deal with a Guild card in it has been accepted, and waits for red.',
  'In `kept-advocate-force.json` a player holding Favors may force a Guild card out of a rival in the',
  'Call to Order: ask for red\'s consent, or pay for it with one of red\'s own Favors.',
  '',
  'The `kept-caretaker-` games are games of three with red the Caretaker, who wakes and spends Golems',
  'until they complete the objective, and then on into Act II with red keeping the fate and everyone',
  'securing where they can and dealing in lore cards and Golems. `kept-caretaker-choose.json` is the',
  'choice itself, the Caretaker beside the fate drawn. In `kept-caretaker-secure.json` red is at a',
  'Secure of a card with a lore card attached, which advances the objective 2. In',
  '`kept-caretaker-draw.json` red has secured a card, and Librarians may attach a lore card to the one',
  'that took its place. `kept-caretaker-crisis.json` is the Crisis of Librarians: click the card in the',
  'Court to attach it to. In `kept-caretaker-deal.json` red answers a deal with a lore card and a Golem',
  'in it, and in `kept-caretaker-force.json` red holds Favors and may force a Golem out of a rival.',
  '',
  'The `kept-believer-` games are games of three with red the Believer, who teaches and declares until',
  'they complete the objective, and then on into Act II with red keeping the fate and everyone leading',
  'Faithful cards where they can. `kept-believer-choose.json` is the choice itself, the Believer beside',
  'the fate drawn. In `kept-believer-lead.json` a player may lead a Faithful card, on the Doctrine\'s side',
  'alone. In `kept-believer-declare.json` red has led one, and an ambition with the other side\'s Ideal is',
  'closed: declare one with no Ideal, and it gets one. `kept-believer-doctrine.json` is Set Doctrine,',
  'asked of red, who has The Young Light. In `kept-believer-win.json` the next click ends the chapter, and',
  'red wins an ambition with an Ideal on it, which advances the objective by the Power it pays.',
  '',
  'The `kept-magnate-` games are games of three with red the Magnate, who deals and exports until',
  'they complete the objective, and then on into Act II with red keeping the fate and everyone',
  'dealing in resources. `kept-magnate-choose.json` is the choice itself, the Magnate beside the fate',
  'drawn. In `kept-magnate-gain.json` the next click ends the Edicts, and Gain Monopolies gives red a',
  'Monopoly from the supply. In `kept-magnate-score.json` it ends the chapter, and the objective',
  'advances 1 for each Monopoly red has. In `kept-magnate-consent.json` a deal with a resource in it',
  'has been accepted, and waits for red, who has its Monopoly. In `kept-magnate-force.json` a player',
  'holding Favors may force a resource out of a rival, with red\'s consent asked for or paid for.',
  '',
  'The `kept-founder-` games are games of three with red the Founder, who plays until they complete',
  'the objective, and then on into Act II with red keeping the fate and everyone attaching Armistices,',
  'securing, and battling the Free States. `kept-founder-choose.json` is the choice itself, the Founder',
  'beside the fate drawn. In `kept-founder-mark.json` red has declared Tycoon: click its flag on the',
  'ambition track to put the Commonwealth Ambition marker there. `kept-founder-attach.json` is Call for',
  'Armistice, asked of the Member with the least Power. In `kept-founder-move.json` a card with an',
  'Armistice is being secured, and each agent on it goes to another Court card. In',
  '`kept-founder-disgrace.json` a Member is at the dice of a battle with the Free States, which ends',
  'their membership. In `kept-founder-score.json` the next click ends the chapter, the Commonwealth',
  'wins the marked ambition, and its Power is split; in `kept-founder-beaten.json` a player outside it',
  'wins, for twice the Power.',
  '',
  'The `flagship-` games reach Act II with no option, red taking the Pathfinder, which gains a',
  'Flagship at the act\'s setup. `flagship-place.json` is on the question that asks: click a system',
  'with red\'s pieces. `flagship-board.json` is the same game at Act II\'s first chapter, with the',
  'Flagship on the map, red\'s buildings turned Free, and a starport and a city on red\'s Flagship',
  'board. `flagship-build.json` is that game at a Build of red\'s: click a lit slot of the Flagship',
  'board for a city or a starport, or the Flagship\'s system for a ship.',
  '`flagship-repair.json` is the same game with the Flagship placed in another system. Red\'s ships',
  'leave it where a rival controls: what red built on the board there arrived damaged, and a click',
  'on it repairs it.',
  '`flagship-slipstream.json` is the `flagship-board.json` game later, in red\'s Prelude: the',
  'Slipstream Drive is in the tray, and catapults the Flagship alone or other ships from its',
  'system, once a turn. `flagship-move.json` is that game later still, at a Move: click the',
  'Flagship\'s system and then a destination, and the ship picker has a row for each number of',
  'ships and one for the Flagship alone. Ships that leave are followed by a second question,',
  'whether the Flagship goes with them, and then by the Imperial ship there, which red, a regent,',
  'may bring. Moved to the gate, the Flagship runs on, as red controls the Free starport it leaves.',
  '`flagship-attack.json` and `flagship-defend.json` are battles in other games, red again the',
  'Pathfinder. In the first red chooses dice: roll some assault dice, and a self-hit may go on a',
  'ship or on the Flagship board in the battle window. In the second a rival has rolled against',
  'red: place their own hits, then the ones on red\'s ship, and the rest go on red\'s Flagship board,',
  'where the Hull is open once its Armor is gone.',
  '',
  'The `flagship-resettle` games are one game, set up with the development option, as no fate was',
  'built for Act III when they were made. In `flagship-resettle.json` a player with a Flagship has',
  'taken a "C" fate, and may Resettle: press Resettle or Keep on their Flagship board.',
  '`flagship-resettle-build.json` is after Resettle: click a system with an empty building slot, then',
  'City or Starport, and the other next. In `flagship-resettle-ship.json` both are placed: click a',
  'system with a piece of theirs for a ship, until 8 are on the map.',
  '',
  'The `overlord-` games are under the development option too, from when the Overlord was the only',
  '"C" fate built. In `overlord-setup.json` the Overlord has no Outrage: click a planet to provoke',
  'the Outrage of its type and place 2 ships there, or press Decline on the hint bar. The others are',
  'games of two. In `overlord-edict.json` the next click resolves the Edicts, and Reach Rejects',
  'Overlord takes Power. In `overlord-chapter.json` the answer the table names ends a chapter, and',
  'the objective advances for both of its counts. In `overlord-wins.json` it ends the campaign,',
  'before Act III\'s last chapter.',
  '',
  'The `redeemer-` games are games of two, which go on into Act III with no option: one player is the',
  'Redeemer and the other the Overlord. In `redeemer-setup.json` the Redeemer has a Flagship: keep',
  'it, and the setup follows; Resettle it, and it follows that. In `redeemer-edict.json` the next',
  'click resolves the Edicts, and Rebuke of the Keepers takes Power. In `redeemer-declare.json` it',
  'asks the player with the most Relics to declare Keeper: click its row on the ambition track, or',
  'press Do not declare. `redeemer-scrap.json` is the question after a scoring, in a window over the',
  'board: scrap a Relic, or Done. `redeemer-wins.json` is the same game one Relic later, and the last',
  'one wins the campaign.',
  '',
  'The `guardian-` games have a player who took the Guardian for Act III, with no option.',
  '`guardian-setup.json` is a game of two, on the last building to place as the Guardian resettles',
  'their Flagship: the setup follows, and empties the Tycoon box. The others are games of three. In',
  '`guardian-declare.json` the Guardian has led a 2 and may declare Edenguard, and Tycoon is closed to',
  'them. `guardian-vault.json` is Green Vault\'s question, in a window over the board: put any of the',
  'Material they took in their Captives, or keep it. In `guardian-chapter.json` and',
  '`guardian-wins.json` the next click scores the chapter. The first advances the Guardian\'s objective',
  'by both its counts, and the second wins them the campaign.',
  '',
  'The `naturalist-` games are games of four, which go on into Act III with no option, and have a',
  'player who took the Naturalist. In `naturalist-setup.json` the next click sets them up. In',
  '`naturalist-move.json` their ships are about to move, and the rows on the map are how much of the',
  'Blight goes too. `naturalist-seed.json` is Seed\'s roll: click a system of the cluster on the map, or',
  'return an agent from the Court to change it. `naturalist-crises.json` asks, on the map\'s hint bar,',
  'whether to spend a Psionic to prevent the Blight Crises in the systems marked. In',
  '`naturalist-chapter.json` and `naturalist-wins.json` the answer the table names ends the chapter.',
  'The first advances their objective, with Blightkin won, and the second wins them the campaign.',
  '',
  'The `survivalist-` games are games of four, with a player who took the Survivalist. In',
  '`survivalist-setup.json` the next click sets them up. In `survivalist-bunker.json` they Build:',
  'click a planet for a Bunker, and then pick on the map\'s hint bar whose agent it captures. In',
  '`survivalist-scrap.json` a Rival has destroyed a Bunker and picks the Captive to scrap, and in',
  '`survivalist-keep.json` the Survivalist picks the Captives to keep before Tyrant is scored, both',
  'on the hint bar. `survivalist-release.json` is Captive Release: click a Bunker to name it, or Name',
  'none, and the Survivalist answers. In `survivalist-chapter.json` and `survivalist-wins.json` the',
  'answer the table names ends the chapter. The first advances their objective for an ambition won,',
  'and the second wins them the campaign.',
  '',
  'The `judge-` games are games of four, with a player who took the Judge. In `judge-setup.json` the',
  'next click sets them up. In `judge-move.json` and `judge-attack.json` it is the turn of the Rival',
  'with Judge\'s Chosen: the rows on the map are which of the Judge\'s ships go with theirs, and the',
  'battle\'s window asks whose ships attack. `judge-raid.json` is a raid on the Judge, with Trophies',
  'and Captives beside the resources and Guild cards. In `judge-agenda.json` click an ambition on the',
  'track, or decline on the hint bar, which then asks for the marker and who has the title.',
  '`judge-gifts.json` is The Arbiter, before a chapter is scored: give a Rival something, and the',
  'window says which ambitions are tied. In `judge-chapter.json` and `judge-wins.json` the answer the',
  'table names ends the chapter. The first advances their objective, and the second wins them the',
  'campaign.',
  '',
  'The `gate-wraith-` games are games of four, with a player who took the Gate Wraith. In',
  '`gate-wraith-setup.json` click the gate their first Passage goes on. In `gate-wraith-launch.json`',
  'ships are about to Catapult into another: the map\'s hint bar asks what is lost to break it, or to',
  'break nothing. In `gate-wraith-passage.json` two gates are broken and ships are in the Twisted',
  'Passage, the center of the map: the gold arrows are the ways in and out, and the event die says',
  'which planets it leads to. `gate-wraith-attach.json` is Passage Storms, just drawn: click the',
  'Court card to attach it to. In `gate-wraith-storms.json` it has been secured: move ships from the',
  'Twisted Passage to any planets, or press Done moving. `gate-wraith-crisis.json` is stopped on its',
  'Crisis. In `gate-wraith-chapter.json` and `gate-wraith-wins.json` the answer the table names ends',
  'the chapter. The first advances their objective, and the second wins them the campaign.',
  '',
  'The `conspirator-` games are games of four, with a player who took the Conspirator. In',
  '`conspirator-setup.json` the next click sets them up. In `conspirator-declare.json` declare an',
  'ambition on the track: no marker goes there, and a window asks for a Conspiracy in its place. That',
  'window is `conspirator-place.json`, under a cover on one screen, as its color is a secret. In',
  '`conspirator-refill.json` pick a Guild card to refill the Court with, and then an ambition with no',
  'marker. `conspirator-guess.json` is a Rival\'s guess at a Conspiracy that is face down. In',
  '`conspirator-chapter.json`, `conspirator-back.json` and `conspirator-wins.json` the answer the table',
  'names ends the chapter. The first advances their objective, the second moves it back, and the third',
  'wins them the campaign.',
  '',
  'The `happy-hosts-` games are games of four. In all but the last, the player of the Hegemon completed',
  'their Act II objective and kept the fate for Act III. In `happy-hosts-setup.json` the next click',
  'sets them up. In `happy-hosts-pacify.json` they are about to Secure: Pacify, the Happy Hosts chip,',
  'captures the damaged ships. In `happy-hosts-keep.json` pick on the map\'s hint bar the Captives to',
  'keep before Tyrant is scored. In `happy-hosts-minds.json` pick the Rival whose hand Mind Managers',
  'looks at, then the card to take and the card to give. In `happy-hosts-one.json` and',
  '`happy-hosts-both.json` the answer the table names ends the chapter, whose screen lists the grand',
  'ambitions. `happy-hosts-against.json` is a game where the Hegemon failed: click a Banner on the map',
  'to take it as a Trophy, or press Take no more Banners.',
  '',
  'The `power-bloc-` games are games of three in which red, the Partisan, completed both objectives and',
  'kept the fate for Act III. In `power-bloc-setup.json` the next click sets them up. In',
  '`power-bloc-sow.json` click an empty Outrage slot on a Rival\'s board to place an agent there, or',
  'Decline on the map\'s hint bar. In `power-bloc-decry.json` the next click brings Diplomatic Fiasco to',
  'the Imperial Council, and in `power-bloc-council.json` secure the Council to have the Rivals resolve',
  'it. `power-bloc-strike.json` is the Crisis of Terror Strike: the panel lists what it destroyed. In',
  '`power-bloc-one.json` and `power-bloc-both.json` the answer the table names ends the chapter.',
  '',
  'The `planet-eater-` games are games of three with a Planet Breaker in Act II. In the first three',
  'they completed the objective and kept the fate: in `planet-eater-setup.json` the next click sets',
  'them up for Act III, and in `planet-eater-one.json` and `planet-eater-both.json` the answer the',
  'table names ends the chapter. In the others they failed, and Planet-Eater Loose is in the Court.',
  '`planet-eater-loose.json` is its Crisis, with the planet it broke. In `planet-eater-secure.json`',
  'secure it to roll a die for each agent on it, and `planet-eater-roll.json` shows such a roll.',
  '',
  'The `blight-hunger-` games are games of three with a Blight Speaker in Act II. In the first six',
  'they completed the objective and kept the fate: in `blight-hunger-setup.json` the next click sets',
  'them up for Act III. In `blight-hunger-anger.json` strike the cluster rolled by the button on the',
  'map\'s hint bar, or spend a resource there to change it. In `blight-hunger-harvest.json` click a',
  'system to Harvest in. In `blight-hunger-one.json` and `blight-hunger-both.json` the answer the',
  'table names ends the chapter, and `blight-hunger-purge.json` is the Crisis of Blight Purge. In',
  '`blight-hunger-panic.json` they failed: click a Court card to return an agent from it.',
  '',
  'The `martial-law-` games are games of three with the Admiral, red, who completed the objective of',
  'both acts and kept the fate: in `martial-law-setup.json` the next click sets them up for Act III.',
  'In `martial-law-bound.json` move from the system the table names, and no question asks about the',
  'Imperial ships there, as Martial Law binds the player. `martial-law-uprising.json` is the Crisis',
  'of Mass Uprising, and in `martial-law-one.json` the answer the table names ends the chapter.',
  '',
  'The `guild-supremacy-` games are games of three with the Advocate, red, in Act II. In all but the',
  'last they completed the objective of both acts and kept the fate: in `guild-supremacy-setup.json`',
  'the next click sets them up for Act III. In `guild-supremacy-steal.json` pick a Guild card to',
  'steal, or none, for an ambition just declared. `guild-supremacy-fair.json` is the Crisis of Guild',
  'Fair, and in `guild-supremacy-one.json` and `guild-supremacy-both.json` the answer the table names',
  'ends the chapter. In `guild-supremacy-withdraw.json` they failed: pick a Guild card to bury.',
  '',
  'The `guide-the-flock-` games are games of three with the Believer, red, in Act II. In the first',
  'five they completed the objective of both acts and kept the fate: in `guide-the-flock-setup.json`',
  'the next click sets them up for Act III. In `guide-the-flock-closed.json` declare for a lead that',
  'is not Faithful, to which Dominant Faith closes an ambition. In `guide-the-flock-break.json`',
  "pick the ambition that loses its Ideal, for the Believer's city destroyed, or none. In",
  '`guide-the-flock-one.json` and `guide-the-flock-both.json` the answer the table names ends the',
  'chapter. In the last two they failed: `guide-the-flock-lay.json` is Set Lay Doctrine, and in',
  '`guide-the-flock-repressed.json` declare for a Faithful lead, with an ambition closed for want of',
  'an Ideal.',
  '',
  'The `feudal-courts-` games are games of three with a Warden in Act II, who completed the objective',
  'and kept the fate: in `feudal-courts-setup.json` the next click sets them up for Act III. In',
  '`feudal-courts-token.json` pick the Court token to place on the card just influenced, or none. In',
  '`feudal-courts-closed.json` influence a card: the note under them names the one a Court token',
  'closes. In `feudal-courts-edict.json` influence or secure the card with their token, or do',
  'neither. `feudal-courts-levy.json` is Levy, with two Vassals to take a ship of, and in',
  "`feudal-courts-hits.json` click the ships on Warden's Levy, under the force, to take the hits. In",
  '`feudal-courts-feast.json` click the Seat city to replace, or none. In `feudal-courts-one.json`',
  'and `feudal-courts-both.json` the answer the table names ends the chapter.',
  '',
  'The `secure-freedom-` games are games of three with red the Founder, kept through Acts I and II with',
  'both objectives complete: in `secure-freedom-setup.json` the next click sets them up for Act III.',
  'In `secure-freedom-member.json` and `secure-freedom-founder.json` pick a Court card for an',
  'Armistice, or none, as the Member with the least Power and as the Founder. In',
  '`secure-freedom-revolt.json` choose Incite Revolt at the Battle and then the system, and in',
  '`secure-freedom-spared.json` the system, where an Armistice spares some of the ships. In',
  '`secure-freedom-tie.json` secure the card red is tied on. In `secure-freedom-one.json` and',
  '`secure-freedom-both.json` the answer the table names ends the chapter.',
  '',
  'The `consume-lore-` games are games of three with red the Caretaker, kept through Acts I and II with',
  'both objectives complete: in `consume-lore-setup.json` the next click sets them up for Act III. In',
  '`consume-lore-lore.json` scrap a lore card, or none, and then a Golem, or none, and the chapter',
  'report follows; `consume-lore-golem.json` is at the second of the two. In',
  '`consume-lore-guild.json` pick the Guild card to scrap, and in `consume-lore-court.json` the answer',
  'the table names has a card go from the Court instead. In `consume-lore-crisis.json` click the city',
  'to return, and in `consume-lore-secured.json` pick the Golem to take.',
  '',
  'The `content-riches-` games have red the Magnate, kept through Act I with the objective complete.',
  'Five are games of two with that of Act II complete too: in `content-riches-setup.json` the next',
  'click sets them up for Act III, in `content-riches-scrap.json` pick the Monopoly to scrap, in',
  '`content-riches-closed.json` point at the city Closed Economy bars, in `content-riches-open.json`',
  'tax the city taxed before, and in `content-riches-prospect.json` build a city with no piece there.',
  'Two are games of three with it failed: in `content-riches-crisis.json` the next click goes on to',
  "Extortion's Crisis, and in `content-riches-secured.json` pick the resource to steal.",
  '',
  'The `nonviolence-` games are games of three where blue drew the Pacifist for Act II. In all but the',
  'last they completed it: in `nonviolence-setup.json` the next click sets them up for Act III, in',
  '`nonviolence-battle.json` the dice window says which Outrage the attack provokes, in',
  '`nonviolence-summit.json` pick the Rival to Forgive, and in `nonviolence-forgive.json` the Outrage.',
  'In `nonviolence-rebuke.json` the next click goes on to Rebuke of the Empaths, and in',
  '`nonviolence-one.json` and `nonviolence-both.json` the answer the table names ends the chapter. In',
  "`nonviolence-empaths.json`, where they failed, the next click goes on to Itinerant Empaths' Crisis.",
  '',
  'The `peaceful-` games are games of three with a Peacekeeper who completed Act II: blue, and red in',
  'the last. In `peaceful-setup.json` the next click sets them up for Act III. In',
  '`peaceful-ceasefire.json` an attack waits for the Weapon it costs, in `peaceful-broker.json` pick',
  'the cluster to Broker Peace in, and in `peaceful-consent.json` the player to ask, or to return a',
  'Favor to. In `peaceful-balk.json` click a cluster on the map to turn it to War, and in',
  '`peaceful-dividends.json` the next click pays Peace Dividends. In `peaceful-arms.json` build with',
  'Arms Interest, and in `peaceful-one.json` and `peaceful-both.json` the answer the table names ends',
  'the chapter.',
  '',
  'The `sponsor-` games are one game of three with red a Steward who completed Act I and Act II, its',
  'Act III played from the same start with other answers. In `sponsor-setup.json` pick the Policy of',
  'Govern with Authority to put on top. In `sponsor-token.json` click an ambition on the track for the',
  'Sponsored token, or leave it, and in `sponsor-trust.json` pick a resource for the Imperial Trust. In',
  '`sponsor-take.json` an Outlaw has declared the Sponsored ambition, and becomes a Regent once they',
  'pick a resource. In `sponsor-demand.json` the Demand falls on an Outlaw, and in `sponsor-arms.json`',
  'pick the second resource that War gives a Regent. In `sponsor-navy.json` pick what Navy Reprisal',
  'does and then a cluster on the map, and in `sponsor-insiders.json` click the Imperial Council to',
  'flip it. In `sponsor-one.json` and `sponsor-both.json` the answer the table names ends the chapter.',
  '',
  'The `pilgrims-` games are of three, with whoever drew the Pathfinder for Act II. In all but the last',
  'they found the Portal. In `pilgrims-build.json` click a slot of the Flagship board for the build',
  'that their Resolution card gives. In `pilgrims-move.json` move the Pilgrims, one at a time, by',
  'clicking the map, and in `pilgrims-portal.json` press Use the Portal on the bar under it. In',
  '`pilgrims-crisis.json` click a ship to scrap, and in `pilgrims-secure.json` the ships at the Portal,',
  'for 2 Power each. In `pilgrims-suit.json` pick the suit of Guild cards that the Rivals discard. In',
  '`pilgrims-setup.json`, `pilgrims-one.json` and `pilgrims-both.json` the answer the table names sets',
  'them up or ends the chapter. In `pilgrims-seekers.json` it scores the third grand ambition of a',
  'player with Portal Seekers, which a failed search puts in the Court.',
  '',
  'The `haven-` games are of three, with whoever drew the Pirate for Act II and completed it. In',
  '`haven-empty.json` spend the Hoard for actions in the window, then place or return what is left.',
  '`haven-setup.json` is the setup\'s first Rumor: on one screen, pass it to the Pirate first, then',
  'click a planet, four times. In `haven-secured.json` and `haven-raid.json` click a Rumor on the map',
  'to put an agent on it, and then look at its face with Rumors in the top bar. In',
  '`haven-share.json` add Share Rumor to the deal. `haven-crisis.json` is stopped before Rumors',
  'Spread\'s Crisis turns two Rumors over, and the agents there go home. In `haven-smuggle.json` a',
  'Rival\'s city is lit for the Tax, beside the Pirate\'s ships. In `haven-declare.json` the Pirate says',
  'what is true of the Haven, and in `haven-guess.json` a Rival clicks the planet they guess it is.',
  '',
  '| Save | Fates | Parked on | Seed | Actions in |',
  '| --- | --- | --- | ---: | ---: |',
  ...all.map((p) => `| \`${p.file}\` | ${fatesOf(p.options)} | ${p.what} | ${p.seed} | ${p.result.state.journal.length} |`),
  '',
  'The engine cannot load these, as it does not know the campaign, so its own replay test',
  'passes this folder by. `packages/campaign/test/saves-replay.test.ts` replays them.',
  '',
]
writeFileSync(join(OUT, 'README.md'), readme.join('\n'))
