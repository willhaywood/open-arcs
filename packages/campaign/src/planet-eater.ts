/**
 * The Planet Breaker kept for Act III (Fate 11), and Planet-Eater Loose, the card their Act II
 * Resolution card adds to the Court deck with its objective failed (docs/30 sections 5.2 and 7.3).
 * The Hammer itself, Breaking Worlds and the Refugees are `planet-breaker.ts`, and play on.
 *
 *   - **Setup** (objective card, `f11-12`): the pieces recorded on Breaking Worlds are on it, and
 *     everyone is reminded what a Broken World token does. No card is gained.
 *   - **Grand ambitions** (`grand-ambitions.ts`), neither while a Rival wins Warlord: every player
 *     has Outrage, and more buildings on Breaking Worlds than the chapter's number, or none on the
 *     map.
 *   - **Planet-Eater Loose** (Vox, `f11-11`). Crisis: roll the event die again, and on the same
 *     symbol the rolled planet breaks. When Secured: a skirmish die for each agent on it. On 3 hits
 *     gain 3 Power, draw the bottom card of the action discard pile and bury it. If not, it and the
 *     agents on it stay.
 *
 * Where the cards leave a choice, this file reads them as follows:
 *
 *   - **"Buildings"** are cities and starports of every color, Free ones too. Banners and Bunkers
 *     go onto Breaking Worlds (FAQ) and are not counted. A Flagship board's are not on the map.
 *   - **The Crisis breaks the planet with nobody acting**: Breaking Worlds' four steps alone, with
 *     no Rival's battle and no test of control. Nobody has harmed the buildings' owners. It is not
 *     rolled for by a player, so nothing rolls the die again (FAQ).
 *   - **The second roll is only for this card.** The Crises after it read the event's own roll. The
 *     die itself shows the new symbol, for the Twisted Passage (`passages.ts`).
 *   - **A planet already broken**, or a seventh, does not break. The card stays in the Court.
 *   - **"Per agent here"** is every player's agents, up to the 6 dice there are. A ransack rolls
 *     too, as a secure.
 *   - **With 3 hits** the agents go as on any card secured, and the slot is refilled. Without, none
 *     is captured. A card attached to it is taken either way, as with any card secured (campaign
 *     rulebook p27).
 *   - **Empath's Vision**, while Empath is declared, lets the securer roll their blank dice once
 *     more.
 *
 * This file imports none of `laws.ts`, `court.ts`, `fates.ts` or `module.ts`: they import it.
 */

import {
  CardLocation,
  Continue as C,
  CourtPile,
  EMPATHS_VISION,
  Location,
  PLANET_EATER_LOOSE,
  captured,
  contentsOf,
  has,
  loreActive,
  move,
  outragedResources,
  parseFigureId,
  pick,
  rerollAt,
  rollPoolDetailed,
  system as systemInfo,
  takeAttached,
  tallyOf,
} from '@arcs/engine'
import type { Action, DieRoll, FactionId, FigureId, GameState, RuleResult, SystemId } from '@arcs/engine'

import type { FateAct } from './fate-acts.js'
import { noRivalWon } from './grand-tests.js'
import type { GrandAmbition, Scored } from './grand-tests.js'
import { dieShows } from './passages.js'
import { ON_BREAKING_WORLDS, breakPlanet, isBrokenWorld, noTokenLeft } from './planet-breaker.js'
import { PLANET_SYMBOLS, campaignState, withCampaignState } from './state.js'
import type { GrandTest } from './state.js'
import { EVENT_CONTINUE, markStep } from './steps.js'

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })

const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`

const list = (items: readonly string[]): string =>
  items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`

// --- the act -------------------------------------------------------------------------------------

const isBuilding = (id: FigureId): boolean => ['City', 'Starport'].includes(parseFigureId(id).piece)

/** The cities and starports on the Breaking Worlds card. */
export const buildingsBroken = (state: GameState): number =>
  has(state.figures, ON_BREAKING_WORLDS) ? contentsOf(state.figures, ON_BREAKING_WORLDS).filter(isBuilding).length : 0

const buildingsOnMap = (state: GameState): number =>
  state.board.systems.reduce((n, s) => n + contentsOf(state.figures, Location.system(s)).filter(isBuilding).length, 0)

function setUpPlanetBreaker(state: GameState, faction: FactionId, then: Action): RuleResult {
  return {
    state: said(
      state,
      `${faction} is the Planet Breaker: Break the Worlds of the Reach`,
      `Breaking Worlds has ${count(buildingsBroken(state), 'building')} on it from Act II`,
      "A reminder: when a Broken World token is placed, every player Provokes Outrage of that planet's type",
    ),
    continue: C.then(then),
  }
}

/** "No Rival wins Warlord", which both ask for, and the test that is one's own. */
const unlessWarlord =
  (test: (table: GameState) => Omit<GrandTest, 'asks'>): GrandAmbition['fulfilled'] =>
  (table: GameState, faction: FactionId, scored: Scored) => {
    const [own, warlord] = [test(table), noRivalWon('Warlord', faction, scored)]
    return { met: own.met && warlord.met, why: `${own.why}, with ${warlord.why}` }
  }

/** The Planet Breaker in Act III: its setup and its two grand ambitions. */
export const PLANET_BREAKER_ACT_THREE: FateAct = {
  setUp: setUpPlanetBreaker,
  grandAmbitions: [
    {
      asks: 'Every player Outraged, and no Rival first in Warlord',
      fulfilled: unlessWarlord((table) => {
        const calm = table.factions.filter((f) => outragedResources(table, f).length === 0)
        return calm.length === 0
          ? { met: true, why: 'every player Outraged' }
          : { met: false, why: `no Outrage for ${list(calm)}` }
      }),
    },
    {
      asks: "More buildings on Breaking Worlds than the chapter's number, or none on the map, and no Rival first in Warlord",
      fulfilled: unlessWarlord((table) => {
        const [broken, left] = [buildingsBroken(table), buildingsOnMap(table)]
        if (left === 0) return { met: true, why: 'no building on the map' }
        return {
          met: broken > table.chapter,
          why: `${count(broken, 'building')} on Breaking Worlds to the chapter's ${table.chapter}`,
        }
      }),
    },
  ],
}

// --- Planet-Eater Loose: its Crisis --------------------------------------------------------------

/**
 * "Roll the event die again. If you roll the same symbol, place a Broken World token on the rolled
 * planet. Resolve the Breaking Worlds card."
 */
export function eaterCrisis(state: GameState): GameState {
  const rolled = campaignState(state).lastEvent
  if (rolled === undefined) return said(state, 'Planet-Eater Loose: no dice have been rolled')
  const [symbol, rng] = pick(state.rng, PLANET_SYMBOLS)
  const again = { ...dieShows(state, symbol), rng }
  if (symbol !== rolled.symbol) {
    return said(again, `Planet-Eater Loose: the event die was rolled again: ${symbol}, not ${rolled.symbol} as before, so nothing breaks`)
  }
  const planet = state.board.systems.find((s) => systemInfo(s).cluster === rolled.cluster && systemInfo(s).symbol === symbol)
  const same = `Planet-Eater Loose: the event die was rolled again: ${symbol}, the same symbol`
  if (planet === undefined) return said(again, `${same}, but cluster ${rolled.cluster} has no ${symbol} planet in play`)
  if (isBrokenWorld(state, planet)) return said(again, `${same}, but ${planet} is a Broken World already`)
  if (noTokenLeft(state)) return said(again, `${same}, but every Broken World token is on the map, so ${planet} does not break`)
  return markStep(
    breakPlanet(said(again, same, `Planet-Eater Loose: ${planet} breaks, with a Broken World token on it`), planet, state.initiativeOrder),
    [planet],
  )
}

// --- Planet-Eater Loose: When Secured ------------------------------------------------------------

/** The hits that send it back into the deck, the Power for them, and the most dice there are to roll. */
export const EATER_HITS = 3
export const EATER_POWER = 3
const DICE = 6

/** Whether a secure or a ransack is of Planet-Eater Loose. */
export const securesEater = (state: GameState, action: Action): boolean =>
  contentsOf(state.courtCards, CourtPile.slot(action['slot'] as number))[0] === PLANET_EATER_LOOSE

/** Whether it is, with too few hits, so that the card and the agents on it stay. */
export const eaterStays = (state: GameState, action: Action): boolean =>
  securesEater(state, action) && ((action['hits'] as number | undefined) ?? 0) < EATER_HITS

const agentsHere = (state: GameState, slot: number): readonly FigureId[] => contentsOf(state.figures, Location.court(slot))

/**
 * Before Planet-Eater Loose is taken: "Roll 1 skirmish die per agent here." The roll is a stop for
 * the table to see, and the same secure then goes on with its hits (`performSecureEater`).
 * Undefined for any other card, and once it is rolled.
 */
export function rollForEater(state: GameState, action: Action): RuleResult | undefined {
  if (!securesEater(state, action) || action['hits'] !== undefined) return undefined
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const dice = Math.min(agentsHere(state, slot).length, DICE)
  if (dice === 0) {
    return {
      state: said(state, 'Planet-Eater Loose: no agent is on it, so no die is rolled'),
      continue: C.then({ ...action, hits: 0 }),
    }
  }
  const [{ rolls }, rng] = rollPoolDetailed(state.rng, { skirmish: dice, assault: 0, raid: 0 })
  return showRoll({ ...state, rng }, faction, rolls, action)
}

const hitsOf = (rolls: readonly DieRoll[]): number => tallyOf(rolls).hits

/** The dice with no hit, by where they are in the roll. */
const blanks = (rolls: readonly DieRoll[]): readonly number[] => rolls.flatMap((die, i) => (hitsOf([die]) === 0 ? [i] : []))

/**
 * The stop on a roll, with Empath's Vision's reroll while it could still make the hits. `again` are
 * the dice that reroll took.
 */
function showRoll(
  state: GameState,
  faction: FactionId,
  rolls: readonly DieRoll[],
  secure: Action,
  again?: readonly number[],
): RuleResult {
  const hits = hitsOf(rolls)
  const rolled = `${faction} ${again !== undefined ? "rolled the blank dice again (Empath's Vision)" : `rolled ${count(rolls.length, 'skirmish die', 'skirmish dice')}`}`
  const go: Action = { type: EVENT_CONTINUE, faction, then: { ...secure, hits }, label: 'Continue' }
  const reroll: Action[] =
    again === undefined && hits < EATER_HITS && rolls.length >= EATER_HITS && loreActive(state, faction, EMPATHS_VISION)
      ? [
          {
            type: 'campaign/planet-eater-reroll',
            faction,
            then: secure,
            label: `Empath's Vision: roll the ${count(blanks(rolls).length, 'blank die', 'blank dice')} again`,
          },
        ]
      : []
  return {
    state: withCampaignState(said(state, `Planet-Eater Loose: ${rolled}: ${count(hits, 'hit')}`), {
      step: {
        kind: 'subdue',
        card: PLANET_EATER_LOOSE,
        faction,
        rolls,
        ...(again === undefined ? {} : { again }),
        hits,
        needs: EATER_HITS,
      },
    }),
    continue: C.ask(faction, [go, ...reroll], `Planet-Eater Loose: ${count(hits, 'hit')} of the ${EATER_HITS} it takes`),
  }
}

function performReroll(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const step = campaignState(state).step
  if (step?.kind !== 'subdue' || step.faction !== faction) throw new Error('no roll for Planet-Eater Loose is on show')
  const again = blanks(step.rolls)
  const [rolls, rng] = rerollAt(state.rng, step.rolls, again)
  return showRoll({ ...state, rng }, faction, rolls, action['then'] as Action, again)
}

/**
 * The secure or the ransack itself, once the dice are rolled. On the hits: 3 Power, the bottom card
 * of the action discard pile, the agents as on any card, and the card buried. The slot is refilled
 * first, so that the card buried is not what refills it. If not, it and its agents stay.
 */
export function performSecureEater(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const slot = action['slot'] as number
  const then = action['then'] as Action
  const ransacked = action.type === 'action/ransack'
  const { lines, ...taking } = takeAttached(state, slot, faction)
  const taken: GameState = { ...state, ...taking }
  const did = `${faction} ${ransacked ? 'ransacked' : 'secured'} Planet-Eater Loose`
  if ((action['hits'] as number) < EATER_HITS) {
    return {
      state: said(taken, `${did}, with too few hits: it stays in the Court, and so do the agents on it`, ...lines),
      continue: C.then(then),
    }
  }

  let { figures } = taken
  const rivals: FigureId[] = []
  for (const id of agentsHere(taken, slot)) {
    if (parseFigureId(id).color === faction) {
      figures = move(figures, id, Location.reserve(faction))
    } else {
      figures = move(figures, id, ransacked ? Location.trophies(faction) : Location.captives(faction))
      rivals.push(id)
    }
  }
  const drawn = contentsOf(taken.cards, CardLocation.discard())[0]
  const top = contentsOf(taken.courtCards, CourtPile.deck())[0]
  const refilled = top === undefined ? taken.courtCards : move(taken.courtCards, top, CourtPile.slot(slot))
  const next: GameState = {
    ...said(
      taken,
      `${did}: ${EATER_HITS} hits or more, so ${faction} gained ${EATER_POWER} Power`,
      ...(rivals.length === 0
        ? []
        : [`${faction} ${ransacked ? `took ${count(rivals.length, 'agent')} as trophies` : `captured ${count(rivals.length, 'agent')}`}`]),
      ...lines,
      drawn === undefined
        ? `${faction} drew nothing, as the action discard pile is empty`
        : `${faction} drew the bottom card of the action discard pile`,
      ...(top === undefined ? ['No cards left to refill the court'] : []),
      'Planet-Eater Loose was buried in the Court deck',
    ),
    figures,
    courtCards: move(refilled, PLANET_EATER_LOOSE, CourtPile.deck()),
    cards: drawn === undefined ? taken.cards : move(taken.cards, drawn, CardLocation.hand(faction)),
    power: { ...taken.power, [faction]: (taken.power[faction] ?? 0) + EATER_POWER },
  }
  return { state: ransacked ? next : captured(next, faction, rivals), continue: C.then(then) }
}

/** This file's own action, or undefined for any other. */
export function perform(state: GameState, action: Action): RuleResult | undefined {
  return action.type === 'campaign/planet-eater-reroll' ? performReroll(state, action) : undefined
}
