/**
 * The Founder kept for Act III (Fate 2), and the lore their Act II Resolution card carries there
 * (docs/30 sections 5.2 and 8.2). The Commonwealth itself is in `commonwealth.ts`.
 *
 *   - **Setup** (objective card, `f02-25`): scrap Call for Armistice, and add Mass Call for
 *     Armistice in its place with the Armistices under it. Gain Freedom Fighters.
 *   - **Grand ambitions** (`grand-ambitions.ts`): the Commonwealth won the ambition with its
 *     marker, and 3 Free cities, or 7, are controlled neither by the Empire nor by a player who is
 *     no Member.
 *   - **Mass Call for Armistice** (Edict 25, `f02-26`). Scrap it if there are no Members. The
 *     Member with the least Power may attach an Armistice to a Court card, and then the Founder
 *     may.
 *   - **Freedom Fighters** (Guild, protected, `f02-27`). "Incite Revolt (Battle)": in a system with
 *     a fresh Free city, destroy every damaged Rival ship and Imperial ship, the Imperial Truce
 *     notwithstanding, and take no Trophies.
 *   - **Spirit of Freedom** (lore, `f02-24`), with the Act II objective complete. Its holder may
 *     secure a Court card they are tied for the most agents on with a Rival who is no Member.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **To win is to be first, untied.** The Founder need not be a Member for the Commonwealth's
 *     win to be theirs, nor to have a count of their own in it.
 *   - **A Free city counts** damaged or fresh. A system the Empire controls is out, whoever is
 *     First Regent. One that nobody controls counts, and so does one a Member controls.
 *   - **The Founder's Armistice** does not wait on the Member's: they are asked after a tie, as no
 *     Member, and a second time as the Member with the least Power. An Armistice goes only on a
 *     card with none attached, so with both in the Court, or every card taken, nobody is asked.
 *   - **The edict is scrapped** as the last Member leaves, as Call for Armistice was in Act II. No
 *     player becomes a Member again, so a Founder with none left at the setup adds no edict.
 *   - **Incite Revolt is an action a Battle pip pays for, not a battle.** It has no defender and no
 *     dice, asks for no ship of the holder's there, and opens no raid. It destroys, which is harm:
 *     a Lord or a Vassal harmed is Feudal Law's (`warden.ts`). A Flagship is not destroyed.
 *   - **What else forbids harm still does.** Under an Armistice a holder who is a Member spares the
 *     other Members' ships and destroys the rest (the official FAQ). So with a Feast Day in a Fief.
 *   - **A tie of three** with a Member and a player who is no Member can be secured (the official
 *     FAQ): one Rival outside the Commonwealth is enough. No agents there is no tie.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  CourtPile,
  FREEDOM_FIGHTERS,
  Location,
  SPIRIT_OF_FREEDOM,
  cancelOr,
  contentsOf,
  destroyedHome,
  hasGuild,
  hasLore,
  move,
  parseFigureId,
  place,
} from '@arcs/engine'
import type { Action, ColorId, Continue, FactionId, FigureId, GameState, Resource, RuleResult, SystemId } from '@arcs/engine'

import {
  CALL_FOR_ARMISTICE,
  MASS_CALL_FOR_ARMISTICE,
  armisticeAsk,
  callName,
  commonwealthOn,
  commonwealthWins,
  founderOfCommonwealth,
  isMember,
  membersOf,
  noArmistice,
  performCall,
} from './commonwealth.js'
import { controls, empireControls } from './control.js'
import type { FateAct } from './fate-acts.js'
import type { GrandAmbition } from './grand-tests.js'
import { campaignState, withCampaignState } from './state.js'
import { harmOutside, harmOutsideProvokes } from './warden.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const list = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

// --- Mass Call for Armistice ---------------------------------------------------------------------

const FounderCall = (then: Action): Action => ({ type: 'campaign/founder-armistice', then })

/** The Member with the least Power first, as Call for Armistice asks, and then the Founder. */
function performMassCall(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  // With no Armistice to attach, or no card to attach it to, there is nothing for either to do.
  return performCall(state, { ...action, then: noArmistice(state) === undefined ? FounderCall(then) : then })
}

/** The Founder's half, after the Member's. */
function performFounderCall(state: GameState, action: Action): RuleResult {
  const then = action['then'] as Action
  const founder = founderOfCommonwealth(state)
  if (founder === undefined) return { state, continue: C.then(then) }
  const none = noArmistice(state)
  if (none !== undefined) return { state: said(state, `${callName(state)}: ${none}, so ${founder} attaches none`), continue: C.then(then) }
  return { state, continue: armisticeAsk(state, founder, then, true) }
}

// --- Spirit of Freedom ---------------------------------------------------------------------------

/** For the `securesTied` hook: a Rival outside the Commonwealth is among those tied. */
export function spiritSecures(state: GameState, faction: FactionId, tied: readonly FactionId[]): true | undefined {
  return hasLore(state, faction, SPIRIT_OF_FREEDOM) && tied.some((f) => !isMember(state, f)) ? true : undefined
}

// --- Freedom Fighters: Incite Revolt -------------------------------------------------------------

const freshFreeCity = (state: GameState, s: SystemId): boolean =>
  contentsOf(state.figures, Location.system(s)).some((id) => isFreeCity(id) && !state.damaged.includes(id))

/** What Incite Revolt would do in a system. */
export interface Revolt {
  /** The ships it destroys, Rivals' and the Empire's. */
  readonly doomed: readonly FigureId[]
  /** Whose damaged ships there it cannot harm, by an Armistice or another rule that forbids it. */
  readonly spared: readonly ColorId[]
}

/** What Incite Revolt would do in `s`; undefined with no fresh Free city, or nothing to destroy. */
export function revoltAt(state: GameState, faction: FactionId, s: SystemId): Revolt | undefined {
  if (!freshFreeCity(state, s)) return undefined
  const theirs = contentsOf(state.figures, Location.system(s)).filter((id) => {
    const { color, piece } = parseFigureId(id)
    return piece === 'Ship' && state.damaged.includes(id) && (color === 'empire' || state.factions.some((f) => f === color && f !== faction))
  })
  const colorOf = (id: FigureId): ColorId => parseFigureId(id).color
  const spared = [...new Set(theirs.map(colorOf))].filter((c) => state.hooks.mayHarm?.(state, faction, c, s, 'truce') === false)
  const doomed = theirs.filter((id) => !spared.includes(colorOf(id)))
  return doomed.length === 0 ? undefined : { doomed, spared }
}

/** The ships of `ids`, counted by whose they are: "2 blue ships and 1 Imperial ship". */
function counted(state: GameState, ids: readonly FigureId[]): string {
  return list(
    [...state.factions, 'empire'].flatMap((color) => {
      const n = ids.filter((id) => parseFigureId(id).color === color).length
      return n === 0 ? [] : [`${n} ${color === 'empire' ? 'Imperial' : color} ship${n === 1 ? '' : 's'}`]
    }),
  )
}

const revolts = (state: GameState, faction: FactionId): readonly (readonly [SystemId, Revolt])[] =>
  state.board.systems.flatMap((s) => {
    const revolt = revoltAt(state, faction, s)
    return revolt === undefined ? [] : [[s, revolt] as const]
  })

/** For the `altReady` hook: Incite Revolt is open while it would destroy a ship somewhere. */
export const revoltReady = (state: GameState, faction: FactionId, alt: string): boolean | undefined =>
  alt === 'revolt' ? revolts(state, faction).length > 0 : undefined

/** Whether a Guild alternative is Freedom Fighters' Incite Revolt. */
export const takesRevolt = (action: Action): boolean => action['alt'] === 'revolt'

/** Which system rises, asked on the map. */
export function revoltAsk(state: GameState, action: Action): Continue {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  if (!hasGuild(state, faction, FREEDOM_FIGHTERS)) throw new Error(`${faction} does not hold Freedom Fighters`)
  const options: Action[] = revolts(state, faction).map(([system, { doomed, spared }]) => ({
    type: 'campaign/revolt',
    faction,
    system,
    then,
    label:
      `Incite Revolt at ${system}: destroy ${counted(state, doomed)}` +
      (spared.length === 0 ? '' : `. ${sparedLine(spared)}`),
  }))
  const cancel = cancelOr(faction, then, { type: 'action/skip', faction, then, label: 'Cancel' })
  return C.ask(faction, [...options, cancel], 'Incite Revolt: destroy the damaged Rival and Imperial ships by a fresh Free city')
}

const sparedLine = (spared: readonly ColorId[]): string => `${list(spared.map((c) => `${c}'s`))} there cannot be harmed now`

function performRevolt(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  const revolt = revoltAt(state, faction, system)
  if (revolt === undefined || !hasGuild(state, faction, FREEDOM_FIGHTERS)) {
    throw new Error(`${faction} cannot incite a revolt at ${system}`)
  }
  const { doomed, spared } = revolt
  let { figures } = state
  for (const id of doomed) figures = move(figures, id, destroyedHome(state, id))
  const risen = said(
    { ...state, figures, damaged: state.damaged.filter((id) => !doomed.includes(id)) },
    `${faction} incited a revolt at ${system} and destroyed ${counted(state, doomed)} (Freedom Fighters)`,
    ...(spared.length === 0 ? [] : [`Freedom Fighters: ${sparedLine(spared)}`]),
  )
  const owners = doomed.map((id) => parseFigureId(id).color)
  return { state: harmOutside(state, risen, faction, owners, system), continue: C.then(action['then'] as Action) }
}

/** What Incite Revolt at `s` would Provoke Outrage with by Feudal Law, for a screen's warning. */
export function revoltProvokes(state: GameState, faction: FactionId, s: SystemId): Resource[] | undefined {
  const owners = revoltAt(state, faction, s)?.doomed.map((id) => parseFigureId(id).color)
  return owners === undefined ? undefined : harmOutsideProvokes(state, faction, owners, s)
}

// --- The fate in Act III -------------------------------------------------------------------------

/**
 * The Free cities on the map that neither the Empire nor a player outside the Commonwealth
 * controls, damaged ones among them.
 */
export function citiesFreed(state: GameState): number {
  const outside = state.factions.filter((f) => !isMember(state, f))
  return state.board.systems
    .filter((s) => !empireControls(state, s) && !outside.some((f) => controls(state, f, s)))
    .reduce((n, s) => n + contentsOf(state.figures, Location.system(s)).filter(isFreeCity).length, 0)
}

function isFreeCity(id: FigureId): boolean {
  const { color, piece } = parseFigureId(id)
  return color === 'free' && piece === 'City'
}

/** Secure Freedom for All: the Commonwealth's win, and `cities` Free cities that are free. */
const freedomFor = (cities: number): GrandAmbition => ({
  asks: `The Commonwealth wins the ambition with its marker, and neither the Empire nor a player who is not a Member controls ${cities} Free cities`,
  fulfilled: (table) => {
    const marked = commonwealthOn(table)
    if (marked === undefined) return { met: false, why: 'the Commonwealth Ambition marker on no ambition' }
    // Populist Demands may have taken the ambition's own marker off since.
    if (!table.declared.some((d) => d.ambition === marked)) return { met: false, why: `${marked}, which has the Commonwealth's marker, no longer declared` }
    if (!commonwealthWins(table)) return { met: false, why: `the Commonwealth not first in ${marked}` }
    const freed = citiesFreed(table)
    const met = freed >= cities
    const held = `${freed} Free ${freed === 1 ? 'city' : 'cities'} out of the control of the Empire and players who are not Members`
    return { met, why: `the Commonwealth first in ${marked} with ${held}${met ? '' : `, which takes ${cities}`}` }
  },
})

/** The setup side of the objective card. A fate kept into Act III has no objective marker. */
function setUpFounder(state: GameState, faction: FactionId, then: Action): RuleResult {
  const { edicts } = campaignState(state)
  const members = membersOf(state).length > 0
  const next: GameState = {
    ...said(
      state,
      `${faction} is the Founder: Secure Freedom for All`,
      members
        ? 'Mass Call for Armistice took the place of Call for Armistice: the Founder may attach an Armistice too'
        : 'The Commonwealth has no Members, so Mass Call for Armistice is scrapped',
      `${faction} gained Freedom Fighters`,
    ),
    courtCards: place(state.courtCards, [FREEDOM_FIGHTERS], CourtPile.secured(faction)),
  }
  const kept = (edicts ?? []).filter((id) => id !== CALL_FOR_ARMISTICE)
  return {
    state: withCampaignState(next, { edicts: members ? [...kept, MASS_CALL_FOR_ARMISTICE] : kept }),
    continue: C.then(then),
  }
}

/** How many Free cities each of the two grand ambitions takes. */
export const FREE_CITIES_ASKED = [3, 7] as const

/** The Founder in Act III: their setup and their two grand ambitions. */
export const FOUNDER_ACT_THREE: FateAct = {
  setUp: setUpFounder,
  grandAmbitions: [freedomFor(FREE_CITIES_ASKED[0]), freedomFor(FREE_CITIES_ASKED[1])],
}

/** This file's own actions, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/mass-armistice':
      return performMassCall(state, action)
    case 'campaign/founder-armistice':
      return performFounderCall(state, action)
    case 'campaign/revolt':
      return performRevolt(state, action)
    default:
      return undefined
  }
}
