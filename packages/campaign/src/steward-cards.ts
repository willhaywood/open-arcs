/**
 * The Steward's cards that its Act I Resolution card carries into Act II (docs/27 section 8).
 *
 *   - **Tax Collectors** (f01-06), a Guild card. Its holder buries it if they are an Outlaw, and
 *     taxing a city of an Outlaw's may take the resource from that player's board.
 *   - **Hunter Squads** (f01-07), a Guild card. Attacking an Outlaw in battle, its holder may
 *     reroll assault dice up to their Weapons, resources and cards. Its Prelude places 3 ships in a
 *     system its holder controls, as a ship placer's does (`prelude.ts` in the engine).
 *   - **The two Lesser Regents** (f01-10, f01-11), Guild cards. Prelude: discard one to declare any
 *     ambition, without placing the zero marker, as the errata says.
 *   - **Empire Falls** (f01-09), a Vox card. Its Crisis, on an Arrow only: every Regent becomes an
 *     Outlaw, every Imperial ship takes a hit, and the card is discarded. Secured: the securer may
 *     move their Loyal agents from it to other Court cards, and it is buried. The Crisis and the
 *     secure are dispatched in `court.ts`.
 *   - **Imperial Protectors** (f01-08), a law: no Blight Crisis in a system the Empire controls
 *     (`sparedBlightCrisis` in `control.ts`).
 *   - **Council Intrigue** (f01-05) prints the campaign Court's own card, and plays as it.
 *
 * Rulings and readings, each in docs/27 section 8:
 *   - Tax Collectors is asked as a yes or no once the city is picked, when its owner is an Outlaw
 *     who has the resource on their board. It holds however the tax was allowed (Empath's Bond,
 *     the Control Array, Imperial Authority), and not where Sworn Guardians or Keeper's Trust would
 *     stop a steal of it. The token goes back to the supply, and the tax takes one from there.
 *   - Hunter Squads' reroll is once a roll (FAQ), after the base game's rerolls.
 *   - A Lesser Regent's declare is offered while an ambition marker is available, and closed by
 *     Guild Overseers' limit as every Guild card's Prelude is. With no marker left it may still be
 *     discarded for nothing (FAQ), which the engine offers.
 *   - Empire Falls: the Regents leave the Empire before the First Regent, so nobody is asked who
 *     takes the First Regent tile, and the last to leave returns the Imperial Trust. A fresh
 *     Imperial ship is damaged and a damaged one destroyed, which goes where a destroyed ship goes
 *     (`destroyedHome`).
 *
 * This file imports none of `laws.ts`, `court.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  FARSEERS,
  HUNTER_SQUADS,
  LESSER_REGENT,
  Location,
  SWORN_GUARDIANS,
  TAX_COLLECTORS,
  afterDeclarePeek,
  contentsOf,
  courtCard,
  destroyedHome,
  hasGuild,
  heldCard,
  heldTokens,
  keepersTrustBars,
  mayDeclare,
  move,
  parseFigureId,
  parseResourceToken,
  planetResource,
  securedCards,
  slotsOf,
  spendToken,
  takeAmbitionMarker,
  weaponReach,
} from '@arcs/engine'
import type {
  Action,
  Ambition,
  ColorId,
  Continue,
  DieRoll,
  FactionId,
  GameState,
  Resource,
  RuleResult,
  SystemId,
} from '@arcs/engine'

import { leaveEmpire } from './edicts.js'
import { campaignState, isRegent } from './state.js'
import { markStep } from './steps.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

/** A player of the game who is outside the Empire. The Empire's own pieces are no Outlaw's. */
function outlaw(state: GameState, color: ColorId): FactionId | undefined {
  const faction = state.factions.find((f) => f === color)
  return faction === undefined || isRegent(state, faction) ? undefined : faction
}

// --- Tax Collectors -----------------------------------------------------------------------------

/** A token of `resource` on `faction`'s board, if they have one. */
function boardToken(state: GameState, faction: FactionId, resource: Resource): string | undefined {
  return heldTokens(state.resources, slotsOf(state, faction)).find((id) => parseResourceToken(id).resource === resource)
}

/**
 * Before a tax of a city (`action/tax-city`): whether Tax Collectors' holder takes the resource
 * from the city's owner, an Outlaw, or from the supply. Undefined when there is nothing to ask,
 * and the tax goes ahead as the base rules have it. The tax asked about comes back marked
 * `collected`, so it is asked once.
 */
export function taxCollectorsAsk(state: GameState, action: Action): RuleResult | undefined {
  if (action['collected'] !== undefined) return undefined
  const faction = action['faction'] as FactionId
  const city = action['city'] as string | undefined
  if (city === undefined || !hasGuild(state, faction, TAX_COLLECTORS)) return undefined
  // An empty building slot (Inspiring) is nobody's city.
  if (city.startsWith('emptyslot:')) return undefined
  const owner = outlaw(state, parseFigureId(city).color)
  if (owner === undefined || owner === faction) return undefined
  // A gate city's type comes with the option picked; a typeless one gives nothing to take.
  const resource = (action['resource'] as Resource | undefined) ?? planetResource(state, action['system'] as SystemId)
  if (resource === undefined || boardToken(state, owner, resource) === undefined) return undefined
  if (hasGuild(state, owner, SWORN_GUARDIANS) || keepersTrustBars(state, owner, faction, resource)) return undefined
  const answer = (take: boolean, label: string): Action => ({
    type: 'campaign/tax-collectors',
    faction,
    owner,
    resource,
    take,
    tax: action,
    label,
  })
  return {
    state,
    continue: C.ask(
      faction,
      [answer(true, `Take the ${resource} from ${owner}'s board`), answer(false, `Take the ${resource} from the supply`)],
      `Tax Collectors: take the ${resource} from ${owner}, an Outlaw?`,
    ),
  }
}

/** Tax Collectors answered: the Outlaw's token back to the supply first, then the tax as asked. */
export function performTaxCollectors(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const owner = action['owner'] as FactionId
  const resource = action['resource'] as Resource
  const tax: Action = { ...(action['tax'] as Action), collected: true }
  if (action['take'] !== true) return { state, continue: C.then(tax) }
  const token = boardToken(state, owner, resource)
  if (token === undefined) throw new Error(`${owner} has no ${resource} on their board`)
  return {
    state: {
      ...said(state, `${faction} took ${owner}'s ${resource} with Tax Collectors`),
      resources: spendToken(state.resources, token),
    },
    continue: C.then(tax),
  }
}

/**
 * For the `interrupt` hook: Tax Collectors is buried by a holder who is an Outlaw, whichever way
 * they came to be one with it, as Imperial Officers is (`admiral.ts`).
 */
export function buryCollectorsOfOutlaws(state: GameState, next: Continue): RuleResult | undefined {
  for (const faction of state.factions) {
    const card = heldCard(state, faction, TAX_COLLECTORS)
    if (card === undefined || isRegent(state, faction)) continue
    return {
      state: {
        ...said(state, `${faction} is an Outlaw: Tax Collectors was buried in the Court deck`),
        courtCards: move(state.courtCards, card, CourtPile.deck()),
      },
      continue: next,
    }
  }
  return undefined
}

// --- Hunter Squads ------------------------------------------------------------------------------

/**
 * For the `rerolls` hook: Hunter Squads, attacking an Outlaw, rerolls assault dice up to its
 * holder's Weapons (`weaponReach`), once a roll.
 */
export function hunterRerolls(
  state: GameState,
  attacker: FactionId,
  enemy: ColorId,
  rolls: readonly DieRoll[],
): readonly { id: string; name: string; die: DieRoll['die']; limit: number }[] | undefined {
  if (!hasGuild(state, attacker, HUNTER_SQUADS) || outlaw(state, enemy) === undefined) return undefined
  const assault = rolls.filter((r) => r.die === 'Assault').length
  return [{ id: HUNTER_SQUADS, name: 'Hunter Squads', die: 'Assault', limit: Math.min(assault, weaponReach(state, attacker)) }]
}

// --- Lesser Regent ------------------------------------------------------------------------------

/** The Lesser Regent's Prelude, while a marker is available: discard it to declare any ambition. */
export function lesserRegentPreludes(state: GameState, faction: FactionId, then: Action): readonly Action[] {
  if (state.hooks.mayUseGuildActions?.(state, faction) === false) return []
  const card = heldCard(state, faction, LESSER_REGENT)
  if (card === undefined || state.ambitionable.length === 0) return []
  // Named as the engine names a Guild card's Prelude, which the screen lists it with.
  return [{ type: 'campaign/lesser-regent', faction, card, then, label: `${courtCard(card).name} — declare any ambition` }]
}

/** The ambition to declare, picked on the ambition track, or Cancel, back to the Prelude. */
export function performLesserRegent(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const then = action['then'] as Action
  if (!securedCards(state, faction).includes(card)) throw new Error(`${faction} does not hold ${card}`)
  const options: Action[] = state.ambitions.filter((a) => mayDeclare(state, faction, a)).map((ambition) => ({
    type: 'campaign/lesser-regent-declare',
    faction,
    card,
    ambition,
    then,
    label: `Declare ${ambition} with Lesser Regent`,
  }))
  const cancel: Action = { type: 'action/skip', faction, then, label: 'Cancel' }
  return { state, continue: C.ask(faction, [...options, cancel], 'Lesser Regent: discard it to declare any ambition') }
}

/**
 * Discard the Lesser Regent and declare with the highest marker available, then back to the
 * Prelude. A declaration's riders follow, Farseers' look and what the campaign adds
 * (`afterDeclarePeek`). No lead card is zeroed: the errata says not to place the zero marker.
 */
export function performLesserRegentDeclare(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const card = action['card'] as string
  const ambition = action['ambition'] as Ambition
  const then = action['then'] as Action
  if (!securedCards(state, faction).includes(card)) throw new Error(`${faction} does not hold ${card}`)
  if (state.ambitionable.length === 0) throw new Error('no ambition marker is available to declare with')
  const discarded: GameState = {
    ...said(state, `${faction} discarded ${courtCard(card).name} to declare ${ambition}`),
    courtCards: move(state.courtCards, card, CourtPile.discard()),
  }
  const declared = takeAmbitionMarker(discarded, faction, ambition)
  return { state: declared, continue: afterDeclarePeek(declared, faction, then, hasGuild(state, faction, FARSEERS)) }
}

// --- Empire Falls -------------------------------------------------------------------------------

/**
 * Empire Falls' Crisis, but for the card's disposal, which is the caller's: whether it fell, and
 * the table after. On an Arrow every Regent becomes an Outlaw, the First Regent last, and every
 * Imperial ship on the map takes a hit. On any other symbol nothing happens, and it stays.
 */
export function empireFalls(state: GameState): { readonly state: GameState; readonly fell: boolean } {
  const symbol = campaignState(state).lastEvent?.symbol
  if (symbol !== 'Arrow') {
    return { state: said(state, `Empire Falls: ${symbol ?? 'no symbol'} rolled, so nothing happens`), fell: false }
  }
  const first = campaignState(state).firstRegent
  const regents = state.factions.filter((f) => isRegent(state, f))
  let next = said(state, 'Empire Falls: Arrow rolled, so every Regent becomes an Outlaw and every Imperial ship takes a hit')
  for (const faction of [...regents.filter((f) => f !== first), ...regents.filter((f) => f === first)]) {
    // Nobody is left to take the First Regent tile when it is last to go, so nothing is asked.
    const left = leaveEmpire(next, faction, { type: 'campaign/empire-falls' })
    if (left.continue.kind !== 'then') throw new Error('Empire Falls asked who takes the First Regent tile')
    next = left.state
  }
  return { state: hitImperialShips(next), fell: true }
}

/** Every Imperial ship takes a hit: a fresh one is damaged, a damaged one destroyed. */
function hitImperialShips(state: GameState): GameState {
  let figures = state.figures
  let damaged = [...state.damaged]
  let nowDamaged = 0
  let destroyed = 0
  const hit: SystemId[] = []
  for (const s of state.board.systems) {
    const ships = contentsOf(state.figures, Location.system(s)).filter((id) => {
      const f = parseFigureId(id)
      return f.color === 'empire' && f.piece === 'Ship'
    })
    if (ships.length > 0) hit.push(s)
    for (const id of ships) {
      if (state.damaged.includes(id)) {
        figures = move(figures, id, destroyedHome(state, id))
        damaged = damaged.filter((d) => d !== id)
        destroyed += 1
      } else {
        damaged.push(id)
        nowDamaged += 1
      }
    }
  }
  const line =
    hit.length === 0
      ? 'Empire Falls: no Imperial ship is on the map'
      : `Empire Falls: ${nowDamaged} Imperial ship${nowDamaged === 1 ? ' was' : 's were'} damaged and ${destroyed} destroyed`
  return markStep({ ...said(state, line), figures, damaged }, hit)
}
