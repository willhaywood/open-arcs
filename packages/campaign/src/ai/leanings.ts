/**
 * What brings a fate nearer its objective before the marker moves.
 *
 * `outlook.ts` reads what the chapter's end would pay with the table as it is. That is blind to a
 * goal several turns off: a Flagship two hops from a planet for a Banner is worth no more to it
 * than one five hops away. Each entry here is that pull for one fate in one act, in spaces of the
 * marker. Small on purpose: enough to break a tie the right way, never enough to outweigh a space.
 */

import {
  CLAIMS_OF_NOBILITY,
  Location,
  RESOURCES,
  TWISTED_PASSAGE,
  attachedCards,
  connected,
  contentsOf,
  courtCard,
  isResourceToken,
  metric,
  parseFigureId,
  parseResourceToken,
  placesInDeclared,
  planetResource,
  rivalHoldings,
  securedCards,
  slotTokens,
  slotsInCourt,
  slotsOf,
  supplyOf,
} from '@arcs/engine'
import type { Ambition, ColorId, FactionId, GameState, Resource, SystemId } from '@arcs/engine'

import { blightBesideShips, spawnSystems } from '../blight-speaker.js'
import { golemGate, golemsHeld, golemsInPlay, isAwake } from '../caretaker.js'
import { controls } from '../control.js'
import { COUNCIL_SLOT, agentsOn, cardIn } from '../court.js'
import { favorsOf } from '../edicts.js'
import { fateOf } from '../fates.js'
import { boardPieces, flagshipSystem } from '../flagship.js'
import { bannersAt } from '../hegemon.js'
import { gardens } from '../naturalist.js'
import { witnessSystems } from '../pacifist.js'
import { passagesOnMap } from '../passages.js'
import { clueAt, planetsInPlay, portalSearch, tokenFor, typesFromElsewhere } from '../pathfinder.js'
import { fragmentsOnMap, hammerToken } from '../planet-breaker.js'
import { isFirstRegent, isRegent } from '../state.js'
import type { FateId } from '../state.js'
import { bunkerPlanets, captivesOf } from '../survivalist.js'

type Lean = (table: GameState, self: FactionId) => number

/** By how much a player leads an ambition, or trails the best rival in it, below 0. */
export const lead = (table: GameState, faction: FactionId, ambition: Ambition): number =>
  metric(table, faction, ambition) - Math.max(0, ...rivalHoldings(table, faction, ambition))

/**
 * Lanes from each system to the nearest of `goals`. A system that cannot reach one is not in it.
 */
export function hops(table: GameState, goals: readonly SystemId[]): ReadonlyMap<SystemId, number> {
  const far = new Map<SystemId, number>(goals.map((s) => [s, 0]))
  const next = [...goals]
  for (let i = 0; i < next.length; i++) {
    for (const to of connected(table.board, next[i]!)) {
      if (far.has(to)) continue
      far.set(to, far.get(next[i]!)! + 1)
      next.push(to)
    }
  }
  return far
}

/** The furthest a goal is reckoned to be: beyond it, one place is as good as another. */
const FAR = 6

/** How far the nearest of a player's ships, their Flagship among them, is from any of `goals`. */
function nearest(table: GameState, self: FactionId, goals: readonly SystemId[]): number {
  if (goals.length === 0) return 0
  const far = hops(table, goals)
  const from = table.board.systems.filter((s) =>
    contentsOf(table.figures, Location.system(s)).some((id) => {
      const { color, piece } = parseFigureId(id)
      return color === self && (piece === 'Ship' || piece === 'Flagship')
    }),
  )
  return Math.min(FAR, ...from.map((s) => far.get(s) ?? FAR))
}

/** The same for their Flagship alone. */
function flagshipFrom(table: GameState, self: FactionId, goals: readonly SystemId[]): number {
  const at = flagshipSystem(table, self)
  if (at === undefined || goals.length === 0) return FAR
  return Math.min(FAR, hops(table, goals).get(at) ?? FAR)
}

const resourcesHeld = (table: GameState, self: FactionId): readonly string[] =>
  slotTokens(table.resources, slotsOf(table, self)).filter(isResourceToken)

const guildsHeld = (table: GameState, self: FactionId): number =>
  securedCards(table, self).filter((id) => courtCard(id).kind === 'guild').length

/** A Guild card's suit, or undefined for any other card. */
function suitOf(id: string): Resource | undefined {
  const card = courtCard(id)
  return card.kind === 'guild' ? card.suit : undefined
}

const suitsHeld = (table: GameState, self: FactionId): readonly (Resource | undefined)[] => securedCards(table, self).map(suitOf)

/** The gates the Golems still on the map sleep at. */
export const golemGates = (table: GameState): readonly SystemId[] =>
  golemsInPlay(table).flatMap((g) => golemGate(table, g) ?? [])

/** The planets a Banner could go on, were the Hegemon's Flagship there. */
export const openToBanners = (table: GameState, self: FactionId): readonly SystemId[] =>
  planetsInPlay(table).filter(
    (s) =>
      bannersAt(table, s).length === 0 &&
      !contentsOf(table.figures, Location.system(s)).some((id) => {
        const { color, piece } = parseFigureId(id)
        return color !== self && ['Ship', 'Flagship', 'City', 'Starport'].includes(piece)
      }),
  )

/** The planets the Clues still allow for the Portal, of those with no Clue on them. */
export function portalPlanets(table: GameState): readonly SystemId[] {
  const search = portalSearch(table)
  if (search === undefined || search.found) return []
  return planetsInPlay(table).filter(
    (s) => clueAt(search, s) === undefined && search.clues.every((c) => tokenFor(s, c.system) === c.kind),
  )
}

/** Of those, the ones the Pathfinder could pay to search with what they hold. */
export function payable(table: GameState, self: FactionId): readonly SystemId[] {
  const tokens = resourcesHeld(table, self).map((id) => parseResourceToken(id).resource)
  const held = new Set(RESOURCES.filter((r) => tokens.includes(r)))
  return portalPlanets(table).filter((s) => typesFromElsewhere(table, s).some((r) => held.has(r)))
}

/**
 * How many systems hold both a fresh ship of `hunter` where `self` has one, and a Free building.
 */
const prey = (table: GameState, self: FactionId, hunter: ColorId): number =>
  table.board.systems.filter((s) => {
    const here = contentsOf(table.figures, Location.system(s)).map((id) => ({ id, ...parseFigureId(id) }))
    const fresh = (color: ColorId): boolean =>
      here.some((p) => p.color === color && ['Ship', 'Flagship'].includes(p.piece) && !table.damaged.includes(p.id))
    return fresh(hunter) && fresh(self) && here.some((p) => p.color === 'free' && ['City', 'Starport'].includes(p.piece))
  }).length

/** Free buildings a raid would take a resource for, in systems where a player has fresh ships. */
export const looted = (table: GameState, self: FactionId): readonly SystemId[] =>
  table.board.systems.filter((s) => {
    const resource = planetResource(table, s)
    const here = contentsOf(table.figures, Location.system(s)).map(parseFigureId)
    return (
      resource !== undefined &&
      supplyOf(table.resources, resource).length > 0 &&
      here.some((p) => p.color === self && ['Ship', 'Flagship'].includes(p.piece)) &&
      here.some((p) => p.color === 'free' && ['City', 'Starport'].includes(p.piece))
    )
  })

/**
 * The Court cards a fate wants most: each agent there is a step nearer, and being ahead is most of
 * the way.
 */
const courting = (table: GameState, self: FactionId, wanted: (card: string, slot: number) => boolean): number =>
  slotsInCourt(table).reduce((n, slot) => {
    const card = cardIn(table, slot)
    if (card === undefined || !wanted(card, slot)) return n
    const at = (f: FactionId): number => agentsOn(table, slot).filter((id) => parseFigureId(id).color === f).length
    const best = Math.max(0, ...table.factions.filter((f) => f !== self).map(at))
    return n + 0.2 * Math.min(at(self), 3) + (at(self) > best ? 0.5 : 0)
  }, 0)

const shipsAt = (table: GameState, self: FactionId, system: SystemId): number =>
  contentsOf(table.figures, Location.system(system))
    .map(parseFigureId)
    .filter((p) => p.color === self && p.piece === 'Ship').length

const LEANS: Readonly<Record<string, Lean>> = {
  // Act I
  '1:steward': (t, f) => (isFirstRegent(t, f) ? 2 : 0) + courting(t, f, (_, slot) => slot === COUNCIL_SLOT),
  '1:founder': (t, f) => (isRegent(t, f) ? -3 : 0),
  // An export takes 3 resources, and a deal may take one for one.
  '1:magnate': (t, f) => 0.35 * Math.min(resourcesHeld(t, f).length, 6),
  // A Guild card's Prelude is worth 3, and is open only while they place in a declared ambition.
  '1:advocate': (t, f) => 0.6 * Math.min(guildsHeld(t, f), 5) + (placesInDeclared(t, f) ? 0.8 : 0),
  '1:caretaker': (t, f) => {
    const held = golemsHeld(t, f)
    const gates = golemGates(t)
    const away = gates.filter((s) => !controls(t, f, s))
    const near = gates.length - away.length
    return held.reduce((n, g) => n + (isAwake(t, g) ? 1.4 : 0.8), 0) + 0.5 * near - 0.15 * nearest(t, f, away)
  },
  '1:admiral': (t, f) => (isRegent(t, f) ? 3 : 0) + 0.3 * Math.min(prey(t, f, 'empire'), 4),
  // Act II
  '2:steward': (t, f) => (isFirstRegent(t, f) ? 2 : 0) + courting(t, f, (_, slot) => slot === COUNCIL_SLOT),
  '2:admiral': (t, f) => (isRegent(t, f) ? 2 : 0),
  '2:hegemon': (t, f) => -0.3 * flagshipFrom(t, f, openToBanners(t, f)),
  '2:advocate': (t, f) => {
    const mine = new Set(suitsHeld(t, f))
    return courting(t, f, (card) => courtCard(card).kind === 'guild' && !mine.has(suitOf(card)))
  },
  '2:caretaker': (t, f) => courting(t, f, (card) => courtCard(card).kind === 'lore'),
  // The Claims go to a Court card each time they are used, and whoever secures it takes them.
  '2:warden': (t, f) =>
    securedCards(t, f).includes(CLAIMS_OF_NOBILITY)
      ? 1.5
      : 1.5 * courting(t, f, (_, slot) => attachedCards(t, slot).includes(CLAIMS_OF_NOBILITY)),
  '2:pathfinder': (t, f) => {
    const goals = payable(t, f)
    return goals.length === 0 ? -0.3 * FAR - 0.5 : -0.3 * flagshipFrom(t, f, goals)
  },
  '2:planet-breaker': (t, f) => {
    const left = fragmentsOnMap(t)
    if (left.length === 0) {
      const token = hammerToken(t)
      return token === undefined ? 0 : 2 + (controls(t, f, token) ? 2 : 0)
    }
    const away = left.filter((s) => !controls(t, f, s))
    return 0.6 * (left.length - away.length) - 0.15 * nearest(t, f, away) - 0.1 * flagshipFrom(t, f, left)
  },
  '2:pirate': (t, f) => 0.4 * Math.min(looted(t, f).length, 4),
  '2:blight-speaker': (t, f) => 0.15 * blightBesideShips(t, f) + 0.3 * spawnSystems(t, f).length,
  '2:pacifist': (t, f) => {
    const far = hops(t, planetsInPlay(t).filter((s) => planetResource(t, s) === 'Psionic'))
    const declared = t.declared.some((d) => d.ambition === 'Empath')
    return (declared ? 1 : 0) - 0.15 * witnessSystems(t, f).reduce((n, s) => n + Math.min(FAR, far.get(s) ?? FAR), 0)
  },
  // Act III
  '3:survivalist': (t, f) => 0.3 * bunkerPlanets(t).length + 0.3 * Math.min(captivesOf(t, f).length, 5),
  // Every Passage makes each time they advance worth 1 more, and ships at the map's center hold it.
  '3:gate-wraith': (t, f) => 0.6 * passagesOnMap(t) + 0.15 * Math.min(shipsAt(t, f, TWISTED_PASSAGE), 4),
  '3:naturalist': (t, f) => 0.25 * Math.min(gardens(t, f).length, 5) + 0.1 * Math.min(blightBesideShips(t, f), 5),
  // A first place one short of a tie is one gift, or one tax, from it.
  '3:judge': (t) =>
    0.4 *
    [...new Set(t.declared.map((d) => d.ambition))].filter((a) => {
      const leads = t.factions.map((g) => lead(t, g, a)).filter((n) => n > 0)
      return leads.length === 1 && leads[0] === 1
    }).length,
}

/** How near a player's fate is to moving its marker, beside what the chapter's end would pay. */
export function leaning(table: GameState, self: FactionId): number {
  const fate: FateId | undefined = fateOf(table, self)
  return fate === undefined ? 0 : (LEANS[`${table.act}:${fate}`]?.(table, self) ?? 0)
}

/**
 * What a player has in a campaign that the base game does not price, whatever their fate, in Power:
 * the Favors they hold and owe, the First Regent tile and what is built on their Flagship.
 */
export function campaignAssets(table: GameState, self: FactionId): number {
  const favors = favorsOf(table, self).length
  const owed = table.factions
    .filter((f) => f !== self)
    .reduce((n, f) => n + favorsOf(table, f).filter((id) => parseFigureId(id).color === self).length, 0)
  return 0.4 * favors - 0.2 * owed + (isFirstRegent(table, self) ? 0.8 : 0) + 0.7 * boardPieces(table, self).length
}
