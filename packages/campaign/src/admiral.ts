/**
 * The Admiral, the seventh fate (Fate Set 7, Act I).
 *
 * Its cards, as built:
 *   - **Setup.** Gain Imperial Officers, add the Use Imperial Foundries edict to the rules booklet,
 *     and take the First Regent tile unless the Steward is in play.
 *   - **The objective.** The marker starts at 13 at any count of players, and moves only while the
 *     Admiral is a regent. Prove Yourself as a New Admiral: 1 for each Imperial ship anyone places
 *     on the map while the Admiral is winning an ambition. Demonstrate the Navy's Might: 1 for each
 *     Trophy the Admiral takes in a battle they attack in with Imperial ships.
 *   - **Imperial Officers** (Guild, Weapon, cannot be raided): "Bury this if you are an Outlaw."
 *     Its holder ignores the Empire's Presence and Movement Laws: on their turn they command the
 *     Imperial ships anywhere, and control every system the Empire controls, with no Loyal piece
 *     there.
 *   - **Use Imperial Foundries** (edict 55): resolved by the player who has Imperial Officers. For
 *     each of their starports, they may replace 1 of their ships in its system with an Imperial
 *     ship.
 *
 * Imperial Officers lifts the Presence Law (control, battle, repair and building at Imperial ships,
 * `laws.ts`) and the Movement Law: any number of Imperial ships come along with a fleet, and
 * Imperial ships move with no Loyal ship at all, catapult runs included (`movement.ts`). The
 * Movement Law's gate rules still bind the holder (docs/23 section 25).
 *
 * Rulings and readings, each in docs/23 section 25:
 *   - Winning an ambition is being first, untied, in a declared one (the official FAQ: nobody can
 *     be winning an undeclared ambition).
 *   - The Trophies counted are the ones taken in the battle, the Court's ransacked agents
 *     included (the official FAQ), when Imperial ships were in the attacking fleet as the dice
 *     were rolled. A self-hit may destroy those ships and the battle still counts.
 *   - "Loyal" on Use Imperial Foundries is the resolving player's own: their starports and their
 *     ships. The Imperial ship that replaces one takes its place as it stood, fresh or damaged, as
 *     the reference implementation has it.
 *
 * The Resolution card is `ADMIRAL_ACT_ONE.resolve`. It, and the Power a failure costs, are
 * resolved when the act ends (`resolution.ts`), and its cards' rules are `admiral-cards.ts`. Rogue
 * Admirals lifts the Presence and Movement Laws as Imperial Officers does (`ignoresPresence`).
 *
 * From rules version 15 (`ADMIRAL_RESOLVED_FROM`) Use Imperial Foundries follows the rules
 * booklet: in force from the Admiral's setup until a failed Resolution card scraps it, whoever
 * holds the fate. A game begun before resolves it while anyone holds the Admiral fate, as it did.
 *
 * This is the Admiral's Act I. An Admiral kept for Act II has the objective and the Vox card of
 * `command-chaos.ts`, and no step here moves their marker.
 *
 * This file imports none of `laws.ts`, `setup.ts`, `fates.ts`, `movement.ts` or `module.ts`: they
 * import it. The objective's `advance` is passed in.
 */

import {
  Continue as C,
  CourtPile,
  IMPERIAL_OFFICERS,
  Location,
  ROGUE_ADMIRALS,
  alsoBuildings,
  battleFleet,
  contentsOf,
  hasGuild,
  metric,
  move,
  parseFigureId,
  place,
  rivalHoldings,
} from '@arcs/engine'
import type { Action, Continue, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { campaignState, isRegent, withCampaignState } from './state.js'

/** Where the objective marker starts: the clock on the objective card, the same at any count. */
export const ADMIRAL_OBJECTIVE: Readonly<Record<number, number>> = { 2: 13, 3: 13, 4: 13 }

/** "Advance 1 for each Imperial ship that anyone places on the map." */
export const FOR_A_SHIP = 1

/** "Advance 1 for each Trophy you take in battle with attacking Imperial ships." */
export const FOR_A_TROPHY = 1

/** Use Imperial Foundries, the edict the Admiral's setup adds to the rules booklet. */
export const IMPERIAL_FOUNDRIES = 'f07-03'

/**
 * The rules version the Admiral's Resolution card is applied from (`fate-acts.ts`), and Use
 * Imperial Foundries follows the rules booklet from.
 */
export const ADMIRAL_RESOLVED_FROM = 15

type Advance = (state: GameState, faction: FactionId, by: number, why: string) => GameState

/** The Admiral while Act I's objective card is theirs. In Act II a kept one has another (`command-chaos.ts`). */
const actOneAdmiral = (state: GameState): FactionId | undefined => (state.act === 1 ? admiral(state) : undefined)

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

export function admiral(state: GameState): FactionId | undefined {
  const fates = campaignState(state).fates
  return state.factions.find((f) => fates[f] === 'admiral')
}

const stewardInPlay = (state: GameState): boolean =>
  Object.values(campaignState(state).fates).includes('steward')

// --- setup ---------------------------------------------------------------------------------------

/**
 * Setup step 2C for the Admiral: Imperial Officers, the Foundries edict, and the First Regent tile
 * unless the Steward is in play. The Steward may set up after the Admiral, so the tile is read
 * from the fates in play rather than from who holds it yet.
 */
export function setUpAdmiral(state: GameState, faction: FactionId): GameState {
  const start = ADMIRAL_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Admiral has no objective for ${state.factions.length} players`)
  const governs = !stewardInPlay(state)
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Admiral: Prove Yourself as a New Admiral`,
      `${faction} gained Imperial Officers`,
      'Use Imperial Foundries was added to the rules booklet',
      ...(governs ? [`${faction} became the First Regent`] : []),
      `${faction}'s objective marker starts at ${start}`,
    ),
    courtCards: place(state.courtCards, [IMPERIAL_OFFICERS], CourtPile.secured(faction)),
  }
  return withCampaignState(next, {
    ...(governs ? { firstRegent: faction } : {}),
    objectives: { ...campaignState(next).objectives, [faction]: start },
  })
}

/**
 * The Admiral in Act I: its setup and its Resolution card (`f07-04`). Its objective moves as
 * Imperial ships are placed and Trophies taken (below).
 */
export const ADMIRAL_ACT_ONE: FateAct = {
  setUp: (state, faction, then) => ({ state: setUpAdmiral(state, faction), continue: C.then(then) }),
  resolve: (_state, _faction, completed) =>
    completed
      ? [
          { kind: 'gain', card: 'f07-05', named: 'Honor Guard' },
          { kind: 'to-court-deck', cards: ['f07-06', 'f07-07', 'f07-08', 'f07-09'], named: 'the 2 Rogue Admirals and 2 Court Enforcers' },
          { kind: 'scrap', cards: ['f07-10', 'f07-11'], named: 'the 2 Imperial Defectors' },
        ]
      : [
          { kind: 'edict', id: IMPERIAL_FOUNDRIES, on: false, named: 'Use Imperial Foundries' },
          { kind: 'scrap', cards: ['f07-05', 'f07-06', 'f07-07'], named: 'Honor Guard and the 2 Rogue Admirals' },
          { kind: 'to-court-deck', cards: ['f07-08', 'f07-09', 'f07-10', 'f07-11'], named: 'the 2 Court Enforcers and 2 Imperial Defectors' },
        ],
}

// --- Imperial Officers -------------------------------------------------------------------------

/** Who holds Imperial Officers, if anyone does. */
export function officersHolder(state: GameState): FactionId | undefined {
  return state.factions.find((f) => hasGuild(state, f, IMPERIAL_OFFICERS))
}

/**
 * Whether `faction` holds a card that has them ignore the Empire's Presence and Movement Laws:
 * Imperial Officers, or a Rogue Admirals (`admiral-cards.ts`). Each is buried by an Outlaw.
 */
export function ignoresPresence(state: GameState, faction: FactionId): boolean {
  return hasGuild(state, faction, IMPERIAL_OFFICERS) || hasGuild(state, faction, ROGUE_ADMIRALS)
}

/**
 * Whether `faction` ignores the Presence Law right now: they hold Imperial Officers or a Rogue
 * Admirals, are a regent, and it is their turn ("on your turn, you can take actions with any
 * Imperial ships").
 */
export function commandsAnywhere(state: GameState, faction: FactionId): boolean {
  return state.current === faction && isRegent(state, faction) && ignoresPresence(state, faction)
}

/** Whether `faction` ignores the Movement Law's limit of one Imperial ship for each Loyal ship. */
export function escortsAny(state: GameState, faction: FactionId): boolean {
  return isRegent(state, faction) && ignoresPresence(state, faction)
}

/**
 * For the `interrupt` hook: "Bury this if you are an Outlaw." Settled after any step, so it
 * follows the card whichever way it reaches an outlaw: its holder leaving the Empire, or an outlaw
 * securing it from the Court.
 */
export function buryOfficersOfOutlaws(state: GameState, next: Continue): RuleResult | undefined {
  const holder = officersHolder(state)
  if (holder === undefined || isRegent(state, holder)) return undefined
  return {
    state: {
      ...said(state, `${holder} is an Outlaw: Imperial Officers was buried in the Court deck`),
      courtCards: move(state.courtCards, IMPERIAL_OFFICERS, CourtPile.deck()),
    },
    continue: next,
  }
}

// --- the objective -----------------------------------------------------------------------------

/** First, untied, in a declared ambition: "winning" one. Nobody is winning an undeclared one. */
export function winningAmbition(state: GameState, faction: FactionId): boolean {
  return state.declared.some((d) => {
    const mine = metric(state, faction, d.ambition)
    return mine > 0 && rivalHoldings(state, faction, d.ambition).every((v) => v < mine)
  })
}

const imperialShipsOnMap = (state: GameState): number =>
  state.board.systems.reduce(
    (n, s) =>
      n +
      contentsOf(state.figures, Location.system(s)).filter((id) => {
        const f = parseFigureId(id)
        return f.color === 'empire' && f.piece === 'Ship'
      }).length,
    0,
  )

/**
 * "Prove Yourself as a New Admiral": after a step that places Imperial ships, 1 for each, while
 * the Admiral is a regent and winning an ambition.
 */
export function afterPlacing(before: GameState, result: RuleResult, advance: Advance): RuleResult {
  const who = actOneAdmiral(result.state)
  if (who === undefined) return result
  const placed = imperialShipsOnMap(result.state) - imperialShipsOnMap(before)
  if (placed <= 0 || !isRegent(result.state, who) || !winningAmbition(result.state, who)) return result
  return {
    ...result,
    state: advance(result.state, who, placed * FOR_A_SHIP, `Imperial ships placed while winning an ambition`),
  }
}

/**
 * As a battle's dice are rolled: whether the Admiral attacks, as a regent, with Imperial ships in
 * the fleet. Kept until the next battle's roll, so the hits and the ransack after it read it.
 */
export function noteImperialAttack(state: GameState, action: Action): GameState {
  const who = actOneAdmiral(state)
  if (who === undefined) return state
  const attacker = action['faction'] as FactionId
  const fleet = battleFleet(state, action['system'] as SystemId, attacker)
  const imperial =
    attacker === who && isRegent(state, who) && fleet.some((id) => parseFigureId(id).color === 'empire')
  return campaignState(state).imperialAttack === imperial ? state : withCampaignState(state, { imperialAttack: imperial })
}

const trophiesOf = (state: GameState, faction: FactionId): number =>
  contentsOf(state.figures, Location.trophies(faction)).length

/**
 * "Demonstrate the Navy's Might": after a hit or a ransack, 1 for each Trophy the Admiral took, in
 * a battle they attack with Imperial ships, while a regent. Galactic Rifles is not a battle.
 */
export function afterTrophies(before: GameState, action: Action, result: RuleResult, advance: Advance): RuleResult {
  const who = actOneAdmiral(before)
  if (who === undefined || !campaignState(before).imperialAttack) return result
  if (action.type === 'battle/hit' && (action['ctx'] as { rifles?: boolean }).rifles === true) return result
  const taken = trophiesOf(result.state, who) - trophiesOf(before, who)
  if (taken <= 0 || !isRegent(result.state, who)) return result
  return {
    ...result,
    state: advance(result.state, who, taken * FOR_A_TROPHY, 'Trophies taken attacking with Imperial ships'),
  }
}

// --- Use Imperial Foundries ----------------------------------------------------------------------

/**
 * Whether Use Imperial Foundries is in the rules booklet. From `ADMIRAL_RESOLVED_FROM`, from the
 * Admiral's setup, so while anyone holds the fate or once its Resolution card is recorded, until a
 * failed one scraps it. Before, while anyone holds the fate.
 */
export function foundriesInForce(state: GameState): boolean {
  const scrapped = (campaignState(state).scrappedEdicts ?? []).includes(IMPERIAL_FOUNDRIES)
  if (admiral(state) !== undefined) return !scrapped
  if (state.rulesVersion < ADMIRAL_RESOLVED_FROM) return false
  const resolutions = Object.values(campaignState(state).resolutions)
  return !scrapped && resolutions.some((cards) => cards?.some((r) => r.fate === 'admiral'))
}

/** The Edicts in number order: Use Imperial Foundries (55) comes after Govern the Imperial Reach (03). */
export function withFoundries(state: GameState, then: Action): Action {
  return foundriesInForce(state) ? { type: 'campaign/foundries', then } : then
}

const imperialReserve = (state: GameState): FigureId[] =>
  contentsOf(state.figures, Location.reserve('empire')).filter((id) => parseFigureId(id).piece === 'Ship')

/**
 * The holder's starports, one entry each: a system with two is offered twice. Those on a Flagship
 * board are in the Flagship's system, as they are for lore (p25).
 */
function starportsOf(state: GameState, faction: FactionId): SystemId[] {
  return state.board.systems.flatMap((s) =>
    [...contentsOf(state.figures, Location.system(s)), ...alsoBuildings(state, faction, s)]
      .filter((id) => {
        const f = parseFigureId(id)
        return f.color === faction && f.piece === 'Starport'
      })
      .map(() => s),
  )
}

function shipsOf(state: GameState, faction: FactionId, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.color === faction && f.piece === 'Ship'
  })
}

/** "The player who has Imperial Officers resolves this." */
export function performFoundries(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const holder = officersHolder(state)
  if (holder === undefined) {
    return { state: said(state, 'Use Imperial Foundries: nobody has Imperial Officers'), continue: C.then(then) }
  }
  return offerFoundry(said(state, `Use Imperial Foundries: ${holder} resolves it`), holder, starportsOf(state, holder), then)
}

/** "For each Loyal starport, you may replace 1 Loyal ship in its system with 1 Imperial ship." */
function offerFoundry(state: GameState, faction: FactionId, left: readonly SystemId[], then: Action): RuleResult {
  const at = left.findIndex((s) => shipsOf(state, faction, s).length > 0)
  if (at === -1) return { state, continue: C.then(then) }
  if (imperialReserve(state).length === 0) {
    return { state: said(state, 'No Imperial ships are left in the reserve'), continue: C.then(then) }
  }
  const system = left[at]!
  const rest = left.slice(at + 1)
  const ships = shipsOf(state, faction, system)
  const fresh = ships.find((id) => !state.damaged.includes(id))
  const damaged = ships.find((id) => state.damaged.includes(id))
  const replace = (ship: FigureId, which: string): Action => ({
    type: 'campaign/foundry',
    faction,
    system,
    ship,
    rest,
    then,
    label: `Replace a ${which} ship in ${system} with an Imperial ship`,
  })
  const options: Action[] = [
    ...(fresh === undefined ? [] : [replace(fresh, 'fresh')]),
    ...(damaged === undefined ? [] : [replace(damaged, 'damaged')]),
    { type: 'campaign/foundry', faction, system, rest, then, label: `Keep your ships in ${system}` },
  ]
  return { state, continue: C.ask(faction, options, `Use Imperial Foundries: your starport in ${system}`) }
}

export function performFoundry(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const ship = action['ship'] as FigureId | undefined
  const rest = action['rest'] as readonly SystemId[]
  const then = action['then'] as Action
  if (ship === undefined) return offerFoundry(state, faction, rest, then)
  if (!hasGuild(state, faction, IMPERIAL_OFFICERS)) throw new Error(`${faction} does not have Imperial Officers`)
  if (!shipsOf(state, faction, system).includes(ship)) throw new Error(`${ship} is not ${faction}'s ship in ${system}`)
  const imperial = imperialReserve(state)[0]
  if (imperial === undefined) throw new Error('no Imperial ship is left in the reserve')
  let figures = move(state.figures, ship, Location.reserve(faction))
  figures = move(figures, imperial, Location.system(system))
  // The Imperial ship takes the replaced ship's place as it stood: damaged for a damaged one.
  const wasDamaged = state.damaged.includes(ship)
  const damaged = state.damaged.filter((id) => id !== ship)
  const next: GameState = {
    ...said(state, `${faction} replaced a ship in ${system} with an Imperial ship (Use Imperial Foundries)`),
    figures,
    damaged: wasDamaged ? [...damaged, imperial] : damaged,
  }
  return offerFoundry(next, faction, rest, then)
}
