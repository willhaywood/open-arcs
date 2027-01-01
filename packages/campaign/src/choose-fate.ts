/**
 * The Intermission's last step, Choose Fate (campaign rulebook p29, step F).
 *
 * "Each player who completed their objective draws 1 Fate card. Each player who failed it returns
 * their Fate card to the box and draws 2", from the next act's set: the "B" fates after Act I, the
 * "C" fates after Act II. Each chooses one of their two in secret, and all are revealed at once. A
 * player who chooses a new fate returns the one they held to the box, scraps the rest of its Fate
 * Set that is not in play, returns their Favors to their rivals and takes the new fate's set.
 *
 *   - **The draw** (docs/24 section 7). The pool is the next act's set less the fates not built
 *     for that act, shuffled. One card goes to each player in turn order, from the player the
 *     Intermission just gave the initiative, and then a second to each player who failed, while
 *     cards remain. A player who completed holds their own fate beside their card only if it is
 *     built for the next act; if not, they take the card. A fate dealt inert, unbuilt, had no
 *     objective, and counts as failed with no Power lost.
 *   - **Too few built.** If the pool holds fewer cards than there are players, the deal is from the
 *     whole set, whatever is built, and the game ends once the fates are chosen (`next-act.ts`).
 *     So it does after Act II until there are as many "C" fates built as the table has players
 *     (docs/30 section 4.1).
 *   - **The development option** (`CampaignState.dealUnbuiltFates`): the pool is the whole set, and
 *     a player who completed may keep their fate, built or not. What is not built is played inert.
 *   - **The choice.** Every player holding two cards is asked at once. The log says only that a
 *     player chose until the last has, as it does for the fate draw at setup (`fates.ts`).
 *   - **The reveal.** Each player's fate for the next act is named. A player who took a new one
 *     returns their Favors, each agent to its own player's supply. Scrapping the rest of the old
 *     set and taking the new one are named in the log only: what a Fate Set holds beyond the cards
 *     already in play is the next act's, and it is not built.
 */

import { Continue as C, Location, contentsOf, move, parseFigureId, shuffle } from '@arcs/engine'
import type { Action, Ask, FactionId, GameState, RuleResult } from '@arcs/engine'

import { Favors } from './edicts.js'
import { scrapSetAside } from './effects.js'
import { actOf, isBuilt } from './fate-acts.js'
import { FATE } from './fates.js'
import { ActOver, nextAct } from './next-act.js'
import { resolutionOf } from './resolution.js'
import { ACT_NAME, FATE_SETS, SET_OF_ACT, campaignState, withCampaignState } from './state.js'
import type { FateId } from './state.js'

/** How many Fate cards a player chooses between: the two drawn, or the one held and the one drawn. */
const CHOICE = 2

/** A player's choice of the fate to play in the next act. `then` is what follows the reveal. */
export const ChooseFate = (faction: FactionId, fate: FateId, held: boolean, then: Action): Action => ({
  type: 'campaign/choose-fate',
  faction,
  fate,
  then,
  label: `${held ? 'Keep' : 'Take'} the ${FATE[fate].name}`,
})

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })
const nameOf = (fate: FateId): string => FATE[fate].name

/** "a, b and c". */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** The fate a player chose for the next act, once the choices are revealed. */
export function nextFateOf(state: Pick<GameState, 'ext'>, faction: FactionId): FateId | undefined {
  return campaignState(state).nextFates[faction]
}

/**
 * Step F's draw, after the Power is halved. Once every choice is revealed, the act is over
 * (`next-act.ts`).
 */
export function dealNextFates(state: GameState): RuleResult {
  const act = actOf(state)
  const next = nextAct(state)
  const { fates, dealUnbuiltFates } = campaignState(state)
  const set = FATE_SETS[SET_OF_ACT[next]]
  const built = set.filter((fate) => isBuilt(fate, next, state.rulesVersion))
  // The gated deal: built fates only, while there are enough of them for the table.
  const gated = !dealUnbuiltFates && built.length >= state.factions.length
  const [deck, rng] = shuffle(state.rng, gated ? built : set)
  const order = state.initiativeOrder
  const name = `Act ${ACT_NAME[next]}`

  // A fate built for the act resolves at its end. One with no Resolution is a broken game; only an
  // inert fate has none (docs/24 section 7.1).
  for (const f of order) {
    if (resolutionOf(state, f, act) === undefined && isBuilt(fates[f]!, act, state.rulesVersion)) throw new Error(`${f} has no Resolution to draw by`)
  }
  const failed = (f: FactionId): boolean => resolutionOf(state, f, act)?.completed !== true
  const mayKeep = (f: FactionId): boolean => !failed(f) && (!gated || isBuilt(fates[f]!, next, state.rulesVersion))
  const nextFateDraw: Partial<Record<FactionId, FateId[]>> = {}
  for (const f of order) nextFateDraw[f] = mayKeep(f) ? [fates[f]!] : []
  let at = 0
  for (const f of order) if (at < deck.length) nextFateDraw[f]!.push(deck[at++]!)
  for (const f of order) if (failed(f) && at < deck.length) nextFateDraw[f]!.push(deck[at++]!)

  const lines = order.map((f) => {
    const held = nameOf(fates[f]!)
    const drew = nextFateDraw[f]!.length - (mayKeep(f) ? 1 : 0)
    // Every player draws at least one: the pool is never smaller than the table.
    const draws = drew === 2 ? 'draws two Fate cards' : 'draws a Fate card'
    if (mayKeep(f)) return `Intermission: ${f} completed their objective and ${draws}`
    if (!failed(f)) return `Intermission: ${f} completed their objective and ${draws}, and takes it: the ${held} is not built for ${name}`
    if (resolutionOf(state, f, act) === undefined) {
      return `Intermission: ${f}'s ${held} was not built for Act ${ACT_NAME[act]}, so ${f} had no objective and counts as failing it, returns the ${held} to the box and ${draws}`
    }
    return `Intermission: ${f} failed their objective, returns the ${held} to the box and ${draws}`
  })
  return chooseNext(withCampaignState(said({ ...state, rng }, ...lines), { nextFateDraw }), ActOver())
}

/**
 * Whether the fates were revealed between two positions, here or at setup (`fates.ts`). The last
 * player to choose has then seen everyone else's, so their choice is not taken back.
 */
export function fatesRevealed(before: GameState, after: GameState): boolean {
  const choosing = (state: GameState): boolean => {
    const { fateDraw, nextFateDraw } = campaignState(state)
    return Object.keys(fateDraw).length + Object.keys(nextFateDraw).length > 0
  }
  return choosing(before) && !choosing(after)
}

export function performChooseFate(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const fate = action['fate'] as FateId
  const { nextFateDraw } = campaignState(state)
  const held = nextFateDraw[faction] ?? []
  if (held.length !== CHOICE || !held.includes(fate)) {
    throw new Error(`${faction} has no choice of the fate ${String(fate)} to make`)
  }
  const chosen = withCampaignState(said(state, `Intermission: ${faction} chose a Fate card`), {
    nextFateDraw: { ...nextFateDraw, [faction]: [fate] },
  })
  return chooseNext(chosen, action['then'] as Action)
}

/** Everyone still holding two Fate cards chooses; once nobody is, the reveal. */
function chooseNext(state: GameState, then: Action): RuleResult {
  const { nextFateDraw, fates } = campaignState(state)
  const choice = (f: FactionId): Ask =>
    C.ask(
      f,
      nextFateDraw[f]!.map((fate) => ChooseFate(f, fate, fate === fates[f], then)),
      `Choose your fate for Act ${ACT_NAME[nextAct(state)]}`,
    )
  const [next, ...others] = state.initiativeOrder.filter((f) => nextFateDraw[f]?.length === CHOICE)
  if (next === undefined) return { state: reveal(state), continue: C.then(then) }
  return { state, continue: C.askAll([choice(next), ...others.map(choice)]) }
}

/** Everyone's choice, revealed at once, and what a new fate costs the player who took it. */
function reveal(state: GameState): GameState {
  const { nextFateDraw, fates } = campaignState(state)
  const name = `Act ${ACT_NAME[nextAct(state)]}`
  const nextFates: Partial<Record<FactionId, FateId>> = {}
  let next = said(state, 'Intermission: everyone has chosen, and the Fate cards are revealed')
  for (const faction of state.initiativeOrder) {
    const fate = nextFateDraw[faction]![0]!
    const held = fates[faction]!
    nextFates[faction] = fate
    if (fate === held) {
      next = said(next, `Intermission: ${faction} keeps the ${nameOf(fate)} for ${name}`)
      continue
    }
    // A player who failed returned their card at the draw; one who completed returns it now.
    next = said(
      next,
      `Intermission: ${faction} takes the ${nameOf(fate)} for ${name}` +
        (resolutionOf(state, faction, actOf(state))?.completed === true ? ` and returns the ${nameOf(held)} to the box` : ''),
      `Intermission: ${faction} scraps the rest of the ${nameOf(held)}'s Fate Set not in play, and takes the ${nameOf(fate)}'s`,
    )
    next = returnFavors(scrapSetAside(next, held), faction)
  }
  return withCampaignState(next, { nextFates, nextFateDraw: {} })
}

/** "Return all Favors you have to your Rivals": each agent to its own player's supply. */
function returnFavors(state: GameState, holder: FactionId): GameState {
  const favors = contentsOf(state.figures, Favors(holder))
  if (favors.length === 0) return state
  let figures = state.figures
  const owed = new Map<string, number>()
  for (const id of favors) {
    const color = parseFigureId(id).color
    figures = move(figures, id, Location.reserve(color))
    owed.set(color, (owed.get(color) ?? 0) + 1)
  }
  const back = [...owed].map(([color, n]) => `${n} to ${color}`)
  return said({ ...state, figures }, `Intermission: ${holder} returns their Favors, ${list(back)}`)
}
