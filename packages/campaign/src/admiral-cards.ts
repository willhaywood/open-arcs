/**
 * The Admiral's cards that its Resolution cards carry into the next act: Act I's (docs/27 section
 * 9), and the Mass Uprisings of Act II's (docs/30 section 5.2).
 *
 *   - **Honor Guard** (f07-05), a Guild card an Admiral who completed gains. Its holder's Weapon
 *     Guild cards cannot be stolen while they have any Weapons, which the engine checks wherever
 *     it checks Keeper's Solidarity (`honorGuardBars`).
 *   - **The two Rogue Admirals** (f07-06, f07-07), Guild cards. A holder who is an Outlaw buries it.
 *     Its holder ignores the Empire's Presence, Movement and Truce Laws: the first two as Imperial
 *     Officers does (`ignoresPresence` in `admiral.ts`), the Truce for their own harm and tax
 *     (`ignoresTruce`, read in `laws.ts`). Prelude: discard it to place 3 Imperial ships in a
 *     system its holder controls.
 *   - **The two Court Enforcers** (f07-08, f07-09) print the base game's, and play as it.
 *   - **The two Imperial Defectors** (f07-10, f07-11), Vox cards. Crisis: in the rolled cluster
 *     each Imperial ship is replaced with a ship of the Outlaw first in turn order, and the card is
 *     buried. Secured, by the errata: the securer may resolve the Crisis in a cluster they choose,
 *     then buries or discards the card. The Crisis and the secure are dispatched in `court.ts`.
 *     Two more go into Act III (f07-15, f07-16), and play as these.
 *   - **The two Mass Uprisings** (f07-17, f07-18), Vox cards for Act III. Crisis: every damaged
 *     ship on the map is destroyed, and the card is buried. Secured, they are the base game's.
 *
 * Rulings and readings, each in docs/27 section 9:
 *   - The FAQ's two battles are `regent-battle.ts`'s. Attacking the Empire, the holder attacks
 *     alone and every Imperial ship there defends, so it is not on offer where they have nothing of
 *     their own to attack with (`mayAttack` in `laws.ts`). Attacking another Regent, they bring any
 *     number of the Imperial ships there, and the rest defend with that Regent.
 *   - The Truce is lifted for the holder's own harm and tax, a tax taking its captive as any does.
 *     A rival Regent still may not harm them. Their pieces lost attacking the Empire are no
 *     Outlaw's, so the First Regent does not take them (`takesLosses` in `laws.ts`).
 *   - The Prelude places as many Imperial ships as the Empire's reserve holds, up to 3, in a
 *     system its holder controls (`rules`), as the base game's ship placers ask it.
 *   - Imperial Defectors: with no Outlaw no ship is replaced, and the card is still buried. A
 *     damaged Imperial ship is replaced with a damaged ship. Where the Outlaw has fewer ships in
 *     their reserve than there are Imperial ships to replace, they choose which, one at a time.
 *   - Mass Uprising's Crisis takes everyone's damaged ships, the Empire's too, each back to its
 *     owner's supply. A Flagship is a ship, but is never damaged itself, so it stays.
 *
 * This file imports none of `laws.ts`, `court.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  IMPERIAL_DEFECTORS,
  Location,
  ROGUE_ADMIRALS,
  contentsOf,
  courtCard,
  destroyedHome,
  hasGuild,
  heldCard,
  move,
  parseFigureId,
  rules,
  rulesOf,
  securedCards,
  system,
} from '@arcs/engine'
import type {
  Action,
  ColorId,
  Continue,
  FactionId,
  FigureId,
  GameState,
  LocationId,
  RuleResult,
  SystemId,
} from '@arcs/engine'

import { isRegent } from './state.js'
import { markStep } from './steps.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const plural = (n: number, what: string): string => `${n} ${what}${n === 1 ? '' : 's'}`

/** `color`'s ships in `pile`. */
function shipsIn(state: GameState, color: ColorId, pile: LocationId): FigureId[] {
  return contentsOf(state.figures, pile).filter((id) => {
    const f = parseFigureId(id)
    return f.color === color && f.piece === 'Ship'
  })
}

// --- Rogue Admirals -----------------------------------------------------------------------------

/** Whether `faction` ignores the Imperial Truce for their own harm and tax: they hold a Rogue Admirals. */
export function ignoresTruce(state: GameState, faction: FactionId): boolean {
  return hasGuild(state, faction, ROGUE_ADMIRALS)
}

/** Rogue Admirals' Prelude, while the Empire's reserve has a ship and its holder controls a system. */
export function rogueAdmiralsPreludes(state: GameState, faction: FactionId, then: Action): readonly Action[] {
  if (state.hooks.mayUseGuildActions?.(state, faction) === false) return []
  const card = heldCard(state, faction, ROGUE_ADMIRALS)
  if (card === undefined || placing(state) === 0) return []
  if (!state.board.systems.some((s) => rules(state, faction, s))) return []
  // Named as the engine names a Guild card's Prelude, which the screen lists it with.
  const label = `${courtCard(card).name} — place ${plural(placing(state), 'Imperial ship')}`
  return [{ type: 'campaign/rogue-admirals', faction, card, then, label }]
}

/** How many Imperial ships Rogue Admirals places: 3, or as many as the Empire's reserve holds. */
function placing(state: GameState): number {
  return Math.min(3, shipsIn(state, 'empire', Location.reserve('empire')).length)
}

/** The system to place them in, picked on the map, or Cancel, back to the Prelude. */
export function performRogueAdmirals(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const then = action['then'] as Action
  if (!securedCards(state, faction).includes(card)) throw new Error(`${faction} does not hold ${card}`)
  const options: Action[] = state.board.systems
    .filter((s) => rules(state, faction, s))
    .map((s) => ({
      type: 'campaign/rogue-admirals-place',
      faction,
      card,
      system: s,
      then,
      label: `Place Imperial ships in ${s}`,
    }))
  const cancel: Action = { type: 'action/skip', faction, then, label: 'Cancel' }
  const prompt = `Rogue Admirals: discard it to place ${plural(placing(state), 'Imperial ship')} in a system you control`
  return { state, continue: C.ask(faction, [...options, cancel], prompt) }
}

/** Discard Rogue Admirals and place up to 3 Imperial ships from the reserve, then back to the Prelude. */
export function performRogueAdmiralsPlace(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const s = action['system'] as SystemId
  if (!securedCards(state, faction).includes(card)) throw new Error(`${faction} does not hold ${card}`)
  if (!rules(state, faction, s)) throw new Error(`${faction} does not control ${s}`)
  const ships = shipsIn(state, 'empire', Location.reserve('empire')).slice(0, placing(state))
  let figures = state.figures
  for (const id of ships) figures = move(figures, id, Location.system(s))
  const line = `${faction} discarded ${courtCard(card).name} to place ${plural(ships.length, 'Imperial ship')} in ${s}`
  return {
    state: { ...said(state, line), figures, courtCards: move(state.courtCards, card, CourtPile.discard()) },
    continue: C.then(action['then'] as Action),
  }
}

/**
 * For the `interrupt` hook: "Bury this card if you are an Outlaw", for each copy and each holder,
 * however they came to be one with it, as Imperial Officers is buried (`admiral.ts`).
 */
export function buryRogueAdmiralsOfOutlaws(state: GameState, next: Continue): RuleResult | undefined {
  let courtCards = state.courtCards
  const lines: string[] = []
  for (const faction of state.factions) {
    if (isRegent(state, faction)) continue
    for (const card of securedCards(state, faction).filter((id) => rulesOf(id) === ROGUE_ADMIRALS)) {
      courtCards = move(courtCards, card, CourtPile.deck())
      lines.push(`${faction} is an Outlaw: Rogue Admirals was buried in the Court deck`)
    }
  }
  if (lines.length === 0) return undefined
  return { state: { ...said(state, ...lines), courtCards }, continue: next }
}

// --- Imperial Defectors -------------------------------------------------------------------------

/** The Outlaw first in turn order, if there is one. */
function firstOutlaw(state: GameState): FactionId | undefined {
  return state.initiativeOrder.find((f) => !isRegent(state, f))
}

/** The Imperial ships in `cluster`, system by system in the board's order, fresh ones first in each. */
function imperialShipsIn(state: GameState, cluster: number): FigureId[] {
  return state.board.systems
    .filter((s) => system(s).cluster === cluster)
    .flatMap((s) => {
      const ships = shipsIn(state, 'empire', Location.system(s))
      return [...ships.filter((id) => !state.damaged.includes(id)), ...ships.filter((id) => state.damaged.includes(id))]
    })
}

function systemOf(state: GameState, piece: FigureId): SystemId {
  const at = state.figures.at.get(piece)
  if (at?.startsWith('system:') !== true) throw new Error(`${piece} is not on the map`)
  return at.slice('system:'.length)
}

/** An Imperial ship back to the Empire's reserve, and one of `outlaw`'s in its place, damaged for damaged. */
function replace(state: GameState, outlaw: FactionId, imperial: FigureId): GameState {
  const ship = shipsIn(state, outlaw, Location.reserve(outlaw))[0]
  if (ship === undefined) throw new Error(`${outlaw} has no ship in their reserve`)
  const s = systemOf(state, imperial)
  let figures = move(state.figures, imperial, Location.reserve('empire'))
  figures = move(figures, ship, Location.system(s))
  const wasDamaged = state.damaged.includes(imperial)
  const damaged = state.damaged.filter((id) => id !== imperial)
  return markStep({ ...state, figures, damaged: wasDamaged ? [...damaged, ship] : damaged }, [s])
}

/**
 * Imperial Defectors' Crisis in `cluster`, then `then`: the rolled cluster, or one its securer
 * chose. The caller disposes of the card.
 */
export function defectorsCrisis(state: GameState, cluster: number, then: Action): RuleResult {
  const outlaw = firstOutlaw(state)
  if (outlaw === undefined) {
    const line = 'Imperial Defectors: nobody is an Outlaw, so no Imperial ship is replaced'
    return { state: said(state, line), continue: C.then(then) }
  }
  const imperial = imperialShipsIn(state, cluster)
  if (imperial.length === 0) {
    return { state: said(state, `Imperial Defectors: no Imperial ship is in cluster ${cluster}`), continue: C.then(then) }
  }
  const reserve = shipsIn(state, outlaw, Location.reserve(outlaw)).length
  if (reserve >= imperial.length) {
    let next = state
    for (const id of imperial) next = replace(next, outlaw, id)
    const ships = plural(imperial.length, 'Imperial ship')
    return {
      state: said(next, `Imperial Defectors: ${ships} in cluster ${cluster} replaced with ${outlaw}'s`),
      continue: C.then(then),
    }
  }
  const short = said(
    state,
    `Imperial Defectors: ${outlaw} has ${plural(reserve, 'ship')} in reserve for ${imperial.length} Imperial ships in cluster ${cluster}`,
  )
  return { state: short, continue: defectorsAsk(short, outlaw, cluster, then) }
}

/** The Outlaw picks the next Imperial ship to replace: one choice for each system, fresh or damaged. */
function defectorsAsk(state: GameState, outlaw: FactionId, cluster: number, then: Action): Continue {
  const left = shipsIn(state, outlaw, Location.reserve(outlaw)).length
  const imperial = imperialShipsIn(state, cluster)
  if (left === 0 || imperial.length === 0) return C.then(then)
  const seen = new Set<string>()
  const options: Action[] = []
  for (const id of imperial) {
    const s = systemOf(state, id)
    const which = state.damaged.includes(id) ? 'damaged' : 'fresh'
    if (seen.has(`${s}|${which}`)) continue
    seen.add(`${s}|${which}`)
    options.push({
      type: 'campaign/defectors-replace',
      faction: outlaw,
      ship: id,
      cluster,
      then,
      label: `Replace a ${which} Imperial ship in ${s}`,
    })
  }
  return C.ask(outlaw, options, `Imperial Defectors: which Imperial ships do your ships replace? (${left} left)`)
}

export function performDefectorsReplace(state: GameState, action: Action): RuleResult {
  const outlaw = action['faction'] as FactionId
  const ship = action['ship'] as FigureId
  const cluster = action['cluster'] as number
  const then = action['then'] as Action
  if (isRegent(state, outlaw)) throw new Error(`${outlaw} is not an Outlaw`)
  if (!imperialShipsIn(state, cluster).includes(ship)) {
    throw new Error(`${ship} is not an Imperial ship in cluster ${cluster}`)
  }
  const line = `Imperial Defectors: an Imperial ship in ${systemOf(state, ship)} replaced with ${outlaw}'s`
  const next = said(replace(state, outlaw, ship), line)
  return { state: next, continue: defectorsAsk(next, outlaw, cluster, then) }
}

/**
 * Imperial Defectors, secured, by the errata: "You may resolve this card's Crisis in a cluster of
 * your choice, then bury or discard this card." A cluster with an Imperial ship is picked on the
 * map, as Mass Uprising's is; with nobody an Outlaw the Crisis would change nothing, so none is
 * offered.
 */
export function defectorsSecured(state: GameState, faction: FactionId, card: string, then: unknown): RuleResult {
  const dispose: Action = { type: 'campaign/defectors-dispose', faction, card, then }
  const clusters =
    firstOutlaw(state) === undefined
      ? []
      : state.board.clusters.filter((cluster) => imperialShipsIn(state, cluster).length > 0)
  if (clusters.length === 0) return { state, continue: C.then(dispose) }
  const options: Action[] = clusters.map((cluster) => ({
    type: 'vox/uprising',
    faction,
    cluster,
    card,
    then: dispose,
    label: `Resolve the Crisis in cluster ${cluster}`,
  }))
  const none: Action = { type: 'action/skip', faction, then: dispose, label: 'Resolve no Crisis' }
  const prompt = 'Imperial Defectors: you may resolve its Crisis in a cluster of your choice'
  return { state, continue: C.ask(faction, [...options, none], prompt) }
}

/** True for a cluster choice that is Imperial Defectors', not Mass Uprising's. */
export function isDefectorsCluster(action: Action): boolean {
  return rulesOf(String(action['card'])) === IMPERIAL_DEFECTORS
}

/** The securer's cluster, chosen: the Crisis there, then the card's disposal. */
export function performDefectorsCluster(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const cluster = action['cluster'] as number
  const resolved = said(state, `${faction} resolved Imperial Defectors' Crisis in cluster ${cluster}`)
  return defectorsCrisis(resolved, cluster, action['then'] as Action)
}

/** Bury or discard the secured card: asked, then done. A secure has left it in the discard. */
export function performDefectorsDispose(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const then = action['then'] as Action
  const name = courtCard(card).name
  const bury = action['bury']
  if (typeof bury !== 'boolean') {
    const answer = (b: boolean, label: string): Action => ({
      type: 'campaign/defectors-dispose',
      faction,
      card,
      bury: b,
      then,
      label,
    })
    const options = [answer(true, `Bury ${name}`), answer(false, `Discard ${name}`)]
    return { state, continue: C.ask(faction, options, 'Imperial Defectors: bury or discard it?') }
  }
  if (!bury) return { state: said(state, `${faction} discarded ${name}`), continue: C.then(then) }
  return {
    state: {
      ...said(state, `${faction} buried ${name} in the Court deck`),
      courtCards: move(state.courtCards, card, CourtPile.deck()),
    },
    continue: C.then(then),
  }
}

// --- Mass Uprising -------------------------------------------------------------------------------

/** "2 red ships", "1 Imperial ship". */
const shipsOfColor = (n: number, color: ColorId): string => plural(n, `${color === 'empire' ? 'Imperial' : color} ship`)

/**
 * Mass Uprising's Crisis: "Destroy every damaged ship." Nobody destroyed them in battle, so each
 * goes where a destroyed ship goes home to. The caller buries the card.
 */
export function uprisingCrisis(state: GameState): GameState {
  const bySystem = state.board.systems
    .map((s) => ({
      s,
      doomed: contentsOf(state.figures, Location.system(s)).filter(
        (id) => parseFigureId(id).piece === 'Ship' && state.damaged.includes(id),
      ),
    }))
    .filter(({ doomed }) => doomed.length > 0)
  if (bySystem.length === 0) return said(state, 'Mass Uprising: no ship on the map is damaged')
  const gone = bySystem.flatMap(({ doomed }) => doomed)
  const figures = gone.reduce((t, id) => move(t, id, destroyedHome(state, id)), state.figures)
  const told = bySystem.map(({ s, doomed }) => {
    const colors = doomed.map((id) => parseFigureId(id).color)
    const each = [...new Set(colors)].map((color) => shipsOfColor(colors.filter((c) => c === color).length, color))
    return `${each.join(', ')} in ${s}`
  })
  return markStep(
    said(
      { ...state, figures, damaged: state.damaged.filter((id) => !gone.includes(id)) },
      `Mass Uprising: every damaged ship was destroyed, ${told.join('; ')}`,
    ),
    bySystem.map(({ s }) => s),
  )
}
