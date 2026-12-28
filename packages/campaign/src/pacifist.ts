/**
 * The Pacifist (Fate 14, Act II): a fate drawn for Act II, who takes no Trophies and no Captives,
 * and spreads Psionic through the Reach (docs/28 section 2).
 *
 *   - **Setup** (objective card, setup side): clear all Outrage; gain Witnesses and the Well of
 *     Empathy; a Witness at each Weapon planet; replenish the fleet.
 *   - **Objective**: the marker starts at 16 with two players, 14 with three and 12 with four.
 *     Commit to Pacifism: at a chapter's end, 2 for no Trophies and 1 for no Captives. Spread
 *     Empathy: 1 for each Psionic spent in their Prelude while Empath is declared.
 *   - **Witnesses** (ability): the 4 Witnesses are Loyal pieces their player moves
 *     (`witness-move.ts`). In the Prelude, one they control at a Psionic planet is turned to its
 *     Psionic side and taken, and then they may declare Empath, with no zero marker (errata).
 *   - **Well of Empathy** (lore): defending in battle, the Trophies its holder would take go home,
 *     and they gain 1 Psionic for each. It holds any number of Psionic, 2 keys each to raid.
 *
 * Where the cards leave a choice, this file reads them as docs/28 section 2 settles:
 *
 *   - **A Witness** is a piece in a system, as a Banner is, and to control it is to control its
 *     system. It is Loyal wherever a Loyal piece is needed, adds nothing to control, and cannot be
 *     harmed, so nobody battles the Pacifist where they have nothing else (`onlyWitnesses`).
 *   - **The other sides** of the 4 tokens are 4 Psionic set aside at setup. A Witness turned over
 *     leaves the map and one of them is gained, so the gain never fails.
 *   - **Commit to Pacifism** reads the table before the ambitions are scored and the Trophies and
 *     Captives of a scored one go back (`FateAct.beforeScoring`). A Blight Trophy is a Trophy.
 *   - **A Psionic spent** is one spent in the Prelude for whatever it buys, or for nothing. With
 *     Loyal Empaths, so is another resource spent for an action a Psionic would buy, or for nothing
 *     (FAQ). One discarded to pay a card's cost is not spent.
 *   - **The Well's gain** goes straight onto it, so the attacker's hits are not stopped to ask.
 *     Nothing is gained when the supply is empty.
 *   - **The Well** is a place to arrange resources in: a Psionic moves between it and the slots.
 *     It is not frozen, so its Psionic is spent as any other is, and discarded with the rest on a
 *     Psionic Outrage.
 *
 * The Resolution card is `PACIFIST_ACT_TWO.resolve`. Either side ends the Witnesses, as their
 * ability works on the pieces on the map and none is left there. With the objective completed each
 * of those pieces turns to the Psionic on its other side, which joins the supply. The failed side
 * carries Psionic Liaisons and Itinerant Empaths (`itinerant-empaths.ts`) into Act III. The Well of
 * Empathy stays with whoever has it. The Pacifist's own Act III is `nonviolence.ts`.
 *
 * This file imports none of `laws.ts`, `fates.ts`, `movement.ts` or `module.ts`: they import it.
 */

import {
  Continue as C,
  FARSEERS,
  Location,
  ResourceSlot,
  WELL_OF_EMPATHY,
  afterDeclarePeek,
  clearOutrage,
  contentsOf,
  figureId,
  gain,
  hasGuild,
  hasLore,
  loyalSuits,
  mayDeclare,
  move,
  outragedResources,
  overflowThen,
  parseFigureId,
  pieceName,
  place,
  planetResource,
  preludeGrants,
  register,
  resourceToken,
  rules,
  slotsOf,
  supplyOf,
  takeAmbitionMarker,
  withArticle,
} from '@arcs/engine'
import type {
  Action,
  ArrangePlace,
  ColorId,
  FactionId,
  FigureId,
  GameState,
  Resource,
  RuleResult,
  StandardAction,
  Suit,
  SystemId,
} from '@arcs/engine'

import type { Advance, FateAct } from './fate-acts.js'
import { replenishNext } from './replenish.js'
import { campaignState, withCampaignState } from './state.js'

/** Where the objective marker starts, by the number of players: the clock on the objective card. */
export const PACIFIST_OBJECTIVE: Readonly<Record<number, number>> = { 2: 16, 3: 14, 4: 12 }

/** Commit to Pacifism, at the end of a chapter: for no Trophies, and for no Captives. */
export const FOR_NO_TROPHIES = 2
export const FOR_NO_CAPTIVES = 1

/** Spread Empathy, for each Psionic spent in the Prelude while Empath is declared. */
export const FOR_A_PSIONIC_SPENT = 1

/** The Witness tokens. The board has 4 Weapon planets, one for each. */
export const WITNESSES = 4

/** The Witnesses ability card. */
export const WITNESSES_ABILITY = 'f14-02'

/** The Psionic on the Well of Empathy: a pile in the resource tracker. */
export const WELL = 'well'

/** The Well's raid cost, in keys, for each Psionic on it. */
export const WELL_RAID_KEYS = 2

/** The Psionic sides of the Witnesses not yet turned over: a pile in the resource tracker. */
export const WITNESS_PSIONIC = 'witness-psionic'

/** The numbers of the first Psionic set aside, after the supply's own 5. */
const FIRST_SET_ASIDE = 6

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const isWitness = (id: FigureId): boolean => parseFigureId(id).piece === 'Witness'

// --- Witnesses -----------------------------------------------------------------------------------

/** A player's Witnesses in a system. None in a game without a Pacifist. */
export function witnessesAt(state: Pick<GameState, 'figures'>, faction: FactionId, s: SystemId): FigureId[] {
  return contentsOf(state.figures, Location.system(s)).filter((id) => {
    const f = parseFigureId(id)
    return f.piece === 'Witness' && f.color === faction
  })
}

/** The systems with a Witness of a player's, in the board's order. */
export function witnessSystems(state: Pick<GameState, 'figures' | 'board'>, faction: FactionId): SystemId[] {
  return state.board.systems.filter((s) => witnessesAt(state, faction, s).length > 0)
}

/** The Witnesses still on the map, whoever's. */
export function witnessesOnMap(state: Pick<GameState, 'figures' | 'board'>): number {
  return state.board.systems.reduce((n, s) => n + contentsOf(state.figures, Location.system(s)).filter(isWitness).length, 0)
}

/**
 * For the `mayHarm` hook: whether `target` has only Witnesses in `s`. A token "cannot be harmed"
 * (p27), and any piece makes its player a battle's target, so there is nothing there to battle.
 */
export function onlyWitnesses(state: GameState, target: ColorId, s: SystemId): boolean {
  const theirs = contentsOf(state.figures, Location.system(s)).filter((id) => parseFigureId(id).color === target)
  return theirs.length > 0 && theirs.every(isWitness)
}

/** The systems whose Witness a player may turn over now: they control it, at a Psionic planet. */
export function witnessesToFlip(state: GameState, faction: FactionId): SystemId[] {
  return witnessSystems(state, faction).filter((s) => planetResource(state, s) === 'Psionic' && rules(state, faction, s))
}

/** For the `preludeExtras` hook: a Witness turned over, at each planet that has one to turn. */
export function witnessPreludes(state: GameState, faction: FactionId, then: Action): Action[] {
  return witnessesToFlip(state, faction).map((system) => ({
    type: 'campaign/witness-flip',
    faction,
    system,
    then,
    label: `Witnesses: turn the Witness at ${system} to Psionic and take it`,
  }))
}

const OfferEmpath = (faction: FactionId, then: Action): Action => ({ type: 'campaign/witness-empath', faction, then })

/**
 * "Flip a Witness you control at a Psionic planet to its Psionic resource side and take it": the
 * token leaves the map, and one of the Psionic set aside at setup is gained as any other is. Its
 * place in the slots is settled first, and then the declaration is offered.
 */
function performFlip(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const system = action['system'] as SystemId
  if (!witnessesToFlip(state, faction).includes(system)) {
    throw new Error(`${faction} controls no Witness at ${system} to turn to Psionic`)
  }
  const witness = witnessesAt(state, faction, system)[0]!
  const aside = contentsOf(state.resources, WITNESS_PSIONIC).at(-1)
  if (aside === undefined) throw new Error('no Psionic is set aside for a Witness')
  const figures = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  const got = gain(
    move(state.resources, aside, ResourceSlot.supply('Psionic')),
    slotsOf(state, faction),
    'Psionic',
    ResourceSlot.overflow(faction),
  )
  const next: GameState = {
    ...said(state, `${faction} turned the Witness at ${system} to Psionic and took it${got.gained ? '' : ', with no room for it'}`),
    figures: move(figures, witness, Location.scrap()),
    resources: got.tracker,
  }
  return { state: next, continue: overflowThen(next, faction, OfferEmpath(faction, action['then'] as Action)) }
}

/** "If you do, you may declare the Empath ambition": asked where a marker is left to declare with. */
function offerEmpath(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const then = action['then'] as Action
  if (state.ambitionable.length === 0 || !mayDeclare(state, faction, 'Empath')) return { state, continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      faction,
      [
        { type: 'campaign/witness-declare', faction, ambition: 'Empath', then, label: 'Declare Empath with Witnesses' },
        { type: 'action/skip', faction, then, label: 'Declare nothing' },
      ],
      'Witnesses: you took a Psionic, so you may declare Empath',
    ),
  }
}

/** Empath declared with the highest marker available. No lead card is zeroed (errata). */
function performDeclare(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  if (state.ambitionable.length === 0) throw new Error('no ambition marker is available to declare with')
  const declared = takeAmbitionMarker(state, faction, 'Empath')
  return {
    state: declared,
    continue: afterDeclarePeek(declared, faction, action['then'] as Action, hasGuild(state, faction, FARSEERS)),
  }
}

// --- The Well of Empathy -------------------------------------------------------------------------

/** The Psionic on the Well of Empathy, which its holder has. Empty for anyone else. */
export function wellTokens(state: Pick<GameState, 'resources' | 'lores'>, faction: FactionId): readonly string[] {
  if (!hasLore(state, faction, WELL_OF_EMPATHY) || !state.resources.contents.has(WELL)) return []
  return contentsOf(state.resources, WELL)
}

/** For the `alsoHolds` hook: the Well's Psionic counts toward its holder's ambitions. */
export function wellHolding(state: GameState, faction: FactionId, resource: Resource): number | undefined {
  if (!hasLore(state, faction, WELL_OF_EMPATHY)) return undefined
  return resource === 'Psionic' ? wellTokens(state, faction).length : 0
}

/** For the `alsoSpendable` hook: the Well's Psionic is its holder's to spend. */
export function wellSpendable(state: GameState, faction: FactionId): readonly string[] {
  return wellTokens(state, faction)
}

/** For the `alsoRaidable` hook: the Well's Psionic, 2 keys each. Alike, so one is offered at a time. */
export function wellRaidable(state: GameState, faction: FactionId): readonly { token: string; keys: number }[] {
  const first = wellTokens(state, faction)[0]
  return first === undefined ? [] : [{ token: first, keys: WELL_RAID_KEYS }]
}

/** For the `arrangePlaces` hook: "You may hold any number of Psionic on this card." */
export function wellPlace(state: GameState, faction: FactionId): readonly ArrangePlace[] | undefined {
  if (!hasLore(state, faction, WELL_OF_EMPATHY)) return undefined
  return [{ at: WELL, name: 'Well of Empathy', accepts: ['Psionic'], keys: WELL_RAID_KEYS }]
}

/** For the `takesNoTrophies` hook: "When defending in battle, if you take Trophies, return them." */
export function wellReturns(state: GameState, defender: FactionId): boolean | undefined {
  return hasLore(state, defender, WELL_OF_EMPATHY) ? true : undefined
}

/**
 * For the `outrageProvoked` hook: a Psionic Outrage discards every Psionic its player has (base
 * rulebook p16), and the base rules see the board's slots. The Well's are not frozen, so they go.
 */
export function wellOutrage(state: GameState, faction: FactionId, r: Resource): GameState | undefined {
  if (r !== 'Psionic') return undefined
  const tokens = wellTokens(state, faction)
  if (tokens.length === 0) return undefined
  let resources = state.resources
  for (const id of tokens) resources = move(resources, id, ResourceSlot.supply('Psionic'))
  return { ...said(state, `${faction} discarded ${tokens.length} Psionic from the Well of Empathy`), resources }
}

/**
 * A hit has been dealt (`battle/hit`), and where it destroyed an attacking piece of the Well's
 * holder's to take, the piece went home (`wellReturns`): they "gain 1 Psionic for each Trophy
 * returned", onto the Well. `before` is the table as the hit was dealt.
 */
export function wellGains(before: GameState, action: Action, result: RuleResult): RuleResult {
  if (action['phase'] !== 'self') return result
  const defender = before.factions.find((f) => f === (action['ctx'] as { enemy: ColorId }).enemy)
  if (defender === undefined || !hasLore(before, defender, WELL_OF_EMPATHY)) return result
  const target = action['target'] as FigureId
  const { state } = result
  if (state.figures.at.get(target) === before.figures.at.get(target)) return result
  const { color, piece } = parseFigureId(target)
  const returned = `${defender} returned ${withArticle(pieceName(color, piece))}`
  const token = supplyOf(state.resources, 'Psionic').at(-1)
  if (token === undefined) {
    return { ...result, state: said(state, `${returned}, and the supply has no Psionic to gain (Well of Empathy)`) }
  }
  return {
    ...result,
    state: {
      ...said(state, `${returned} and gained 1 Psionic on the Well of Empathy`),
      resources: move(state.resources, token, WELL),
    },
  }
}

// --- Setup ---------------------------------------------------------------------------------------

/** The setup side of the objective card. It stops to ask for each ship placed. */
function setUpPacifist(state: GameState, faction: FactionId, then: Action): RuleResult {
  const start = PACIFIST_OBJECTIVE[state.factions.length]
  if (start === undefined) throw new Error(`the Pacifist has no objective for ${state.factions.length} players`)
  const opened = said(state, `${faction} is the Pacifist: Commit to Pacifism and Spread Empathy`)
  const cleared = clearOutrage(opened, faction, outragedResources(opened, faction))
  const planets = cleared.board.systems.filter((s) => planetResource(cleared, s) === 'Weapon').slice(0, WITNESSES)
  let figures = cleared.figures
  planets.forEach((s, i) => {
    figures = place(figures, [figureId(faction, 'Witness', i + 1)], Location.system(s))
  })
  let resources = cleared.resources
  for (const pile of [WELL, WITNESS_PSIONIC]) if (!resources.contents.has(pile)) resources = register(resources, pile)
  const sides = Array.from({ length: WITNESSES }, (_, i) => resourceToken('Psionic', FIRST_SET_ASIDE + i))
  const gained: GameState = {
    ...said(
      cleared,
      `${faction} gained Witnesses and the Well of Empathy`,
      `${faction} placed a Witness at each Weapon planet: ${planets.join(', ')}`,
      `${faction}'s objective marker starts at ${start}`,
    ),
    lores: { ...cleared.lores, [faction]: [...(cleared.lores[faction] ?? []), WELL_OF_EMPATHY] },
    figures,
    resources: place(resources, sides, WITNESS_PSIONIC),
  }
  const marked = withCampaignState(gained, { objectives: { ...campaignState(gained).objectives, [faction]: start } })
  return replenishNext(marked, faction, 'campaign/replenish', 'Pacifist', then)
}

// --- The objective -------------------------------------------------------------------------------

/** Commit to Pacifism, as a chapter ends and before its ambitions are scored. */
export function pacifistScore(state: GameState, faction: FactionId): Advance | undefined {
  const trophies = contentsOf(state.figures, Location.trophies(faction)).length === 0 ? FOR_NO_TROPHIES : 0
  const captives = contentsOf(state.figures, Location.captives(faction)).length === 0 ? FOR_NO_CAPTIVES : 0
  if (trophies + captives === 0) return undefined
  const none = [...(trophies > 0 ? ['no Trophies'] : []), ...(captives > 0 ? ['no Captives'] : [])]
  return { by: trophies + captives, why: none.join(' and ') }
}

/**
 * Spread Empathy: whether a Prelude's spend, `action`, is a Psionic spent by the Pacifist while
 * Empath is declared. The three spends are the action a resource buys, the Battle option and
 * nothing at all. With Loyal Empaths, "you may spend any resources as Psionic": one that buys what
 * a Psionic would is spent as one, and so is one spent for nothing.
 */
export function spreadsEmpathy(state: GameState, action: Action): boolean {
  const faction = action['faction'] as FactionId
  if (state.act !== 2 || campaignState(state).fates[faction] !== 'pacifist') return false
  if (!state.declared.some((d) => d.ambition === 'Empath')) return false
  if (action['resource'] === 'Psionic') return true
  if (!loyalSuits(state, faction).includes('Psionic')) return false
  if (action.type === 'turn/prelude-discard') return true
  const leadSuit = state.lead?.suit ?? (action['suit'] as Suit)
  return (
    action.type === 'turn/prelude-spend' &&
    preludeGrants('Psionic', leadSuit).includes(action['action'] as StandardAction)
  )
}

/**
 * Every Witness off the map and out of the game, and `turned` to their Psionic sides in the supply,
 * one for each. The sides of the Witnesses scrapped stay set aside, where nothing reads them.
 */
function endWitnesses(state: GameState, turned: boolean): GameState {
  const witnesses = state.board.systems.flatMap((s) => contentsOf(state.figures, Location.system(s)).filter(isWitness))
  let { resources } = state
  let figures = state.figures.contents.has(Location.scrap()) ? state.figures : register(state.figures, Location.scrap())
  for (const id of witnesses) figures = move(figures, id, Location.scrap())
  if (turned) {
    const sides = contentsOf(resources, WITNESS_PSIONIC).slice(0, witnesses.length)
    for (const token of sides) resources = move(resources, token, ResourceSlot.supply('Psionic'))
  }
  return { ...state, figures, resources }
}

/** "2 Witnesses on the map", as the Resolution card's steps count them. */
const onTheMap = (n: number): string => (n === 0 ? 'no Witness is left on the map' : `the ${n === 1 ? 'Witness' : `${n} Witnesses`} on the map`)

/**
 * The Pacifist in Act II: its setup, its count before each chapter's scoring, and its Resolution
 * card (`f14-04`). A Psionic is counted as it is spent (`spreadsEmpathy`).
 */
export const PACIFIST_ACT_TWO: FateAct = {
  setUp: setUpPacifist,
  beforeScoring: pacifistScore,
  resolve: (state, _faction, completed) => {
    const n = witnessesOnMap(state)
    return completed
      ? [
          { kind: 'record', text: 'scrap Witnesses' },
          { kind: 'scrap', cards: ['f14-05', 'f14-06', 'f14-07'], named: 'Psionic Liaisons and the 2 Itinerant Empaths' },
          {
            kind: 'custom',
            text: n === 0 ? onTheMap(n) : `turn ${onTheMap(n)} to Psionic, into the supply`,
            cards: [],
            apply: (table) => endWitnesses(table, true),
          },
        ]
      : [
          { kind: 'record', text: 'scrap Witnesses' },
          { kind: 'to-court-deck', cards: ['f14-05', 'f14-06', 'f14-07'], named: 'Psionic Liaisons and the 2 Itinerant Empaths' },
          {
            kind: 'custom',
            text: n === 0 ? onTheMap(n) : `scrap ${onTheMap(n)}`,
            cards: [],
            apply: (table) => endWitnesses(table, false),
          },
        ]
  },
}

/** This file's own actions (docs/24 section 3.3), or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  switch (action.type) {
    case 'campaign/witness-flip':
      return performFlip(state, action)
    case 'campaign/witness-empath':
      return offerEmpath(state, action)
    case 'campaign/witness-declare':
      return performDeclare(state, action)
    default:
      return undefined
  }
}
