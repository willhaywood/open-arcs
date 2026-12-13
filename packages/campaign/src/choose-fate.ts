/**
 * The Intermission's last step, Choose Fate (campaign rulebook p29, step F).
 *
 * "Each player who completed their objective draws 1 Fate card. Each player who failed it returns
 * their Fate card to the box and draws 2", from the "B" fates after Act I. Each chooses one of
 * their two in secret, and all are revealed at once. A player who chooses a new fate returns the
 * one they held to the box, scraps the rest of its Fate Set that is not in play, returns their
 * Favors to their rivals and takes the new fate's set.
 *
 *   - **The draw.** The eight "B" fates are shuffled and dealt in turn order, from the player the
 *     Intermission just gave the initiative: one to a player who completed their objective, who
 *     also holds their own, and two to a player who failed. Eight is enough for four players who
 *     all failed.
 *   - **The choice.** Each is asked in turn order. The log says only that a player chose until the
 *     last has, as it does for the fate draw at setup (`fates.ts`).
 *   - **The reveal.** Each player's fate for Act II is named. A player who took a new one returns
 *     their Favors, each agent to its own player's supply. Scrapping the rest of the old set and
 *     taking the new one are named in the log only: what a Fate Set holds beyond the cards Act I
 *     uses is Act II's, and Act II is not built. So are the "B" fates themselves.
 *   - **Who draws.** Only a player with a fate: one who played Act I without a fate has no Fate
 *     card to keep or return. A game with no fate players skips the step.
 */

import { Continue as C, Location, contentsOf, move, parseFigureId, shuffle } from '@arcs/engine'
import type { Action, FactionId, GameState, RuleResult } from '@arcs/engine'

import { Favors } from './edicts.js'
import { fateNameAndSet } from './fates.js'
import { ACT_TWO_FATES, campaignState, withCampaignState } from './state.js'
import type { NextFateId } from './state.js'

/** How many Fate cards a player chooses between: the two drawn, or the one held and the one drawn. */
const CHOICE = 2

/** A player's choice of the fate to play in the next act. `then` is what follows the reveal. */
export const ChooseFate = (faction: FactionId, fate: NextFateId, held: boolean, then: Action): Action => ({
  type: 'campaign/choose-fate',
  faction,
  fate,
  then,
  label: `${held ? 'Keep' : 'Take'} the ${fateNameAndSet(fate).name}`,
})

const said = (state: GameState, ...lines: string[]): GameState => ({ ...state, log: [...state.log, ...lines] })
const nameOf = (fate: NextFateId): string => fateNameAndSet(fate).name

/** "a, b and c". */
function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/** The fate a player chose for the next act, once the choices are revealed. */
export function nextFateOf(state: Pick<GameState, 'ext'>, faction: FactionId): NextFateId | undefined {
  return campaignState(state).nextFates[faction]
}

/** Step F's draw, after the Power is halved. `then` is what follows once every choice is revealed. */
export function dealNextFates(state: GameState, then: Action): RuleResult {
  const { resolutions } = campaignState(state)
  const drawing = state.initiativeOrder.filter((f) => resolutions[f] !== undefined)
  if (drawing.length === 0) return { state, continue: C.then(then) }

  const [deck, rng] = shuffle(state.rng, ACT_TWO_FATES)
  const nextFateDraw: Partial<Record<FactionId, readonly NextFateId[]>> = {}
  const lines: string[] = []
  let at = 0
  for (const faction of drawing) {
    const { fate, completed } = resolutions[faction]!
    if (completed) {
      nextFateDraw[faction] = [fate, deck[at]!]
      at += 1
      lines.push(`Intermission: ${faction} completed their objective and draws a Fate card`)
    } else {
      nextFateDraw[faction] = [deck[at]!, deck[at + 1]!]
      at += 2
      lines.push(`Intermission: ${faction} failed their objective, returns the ${nameOf(fate)} to the box and draws two Fate cards`)
    }
  }
  return chooseNext(withCampaignState(said({ ...state, rng }, ...lines), { nextFateDraw }), then)
}

export function performChooseFate(state: GameState, action: Action): RuleResult {
  const faction = action['faction'] as FactionId
  const fate = action['fate'] as NextFateId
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

/** The next player in turn order still holding two Fate cards chooses; once nobody is, the reveal. */
function chooseNext(state: GameState, then: Action): RuleResult {
  const { nextFateDraw, fates } = campaignState(state)
  const next = state.initiativeOrder.find((f) => nextFateDraw[f]?.length === CHOICE)
  if (next === undefined) return { state: reveal(state), continue: C.then(then) }
  return {
    state,
    continue: C.ask(
      next,
      nextFateDraw[next]!.map((fate) => ChooseFate(next, fate, fate === fates[next], then)),
      'Choose your fate for Act II',
    ),
  }
}

/** Everyone's choice, revealed at once, and what a new fate costs the player who took it. */
function reveal(state: GameState): GameState {
  const { nextFateDraw, fates, resolutions } = campaignState(state)
  const nextFates: Partial<Record<FactionId, NextFateId>> = {}
  let next = said(state, 'Intermission: everyone has chosen, and the Fate cards are revealed')
  for (const faction of state.initiativeOrder) {
    const fate = nextFateDraw[faction]?.[0]
    const held = fates[faction]
    if (fate === undefined || held === undefined) continue
    nextFates[faction] = fate
    if (fate === held) {
      next = said(next, `Intermission: ${faction} keeps the ${nameOf(fate)} for Act II`)
      continue
    }
    // A player who failed returned their card at the draw; one who completed returns it now.
    next = said(
      next,
      `Intermission: ${faction} takes the ${nameOf(fate)} for Act II` +
        (resolutions[faction]?.completed === true ? ` and returns the ${nameOf(held)} to the box` : ''),
      `Intermission: ${faction} scraps the rest of the ${nameOf(held)}'s Fate Set not in play, and takes the ${nameOf(fate)}'s`,
    )
    next = returnFavors(next, faction)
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
