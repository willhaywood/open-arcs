/** What the list of a player's games says about each (`YourGames.tsx`). */

import { asksOf, replayCompatible } from '@arcs/engine'
import type { NewGameOptions } from '@arcs/engine'

import { cleanNames } from '../names.js'
import { placeWords } from '../progress.js'
import { gameRegistry } from '../registry.js'
import { setupLabel } from '../setups.js'
import type { GameTail } from './client.js'

export interface GameSummary {
  readonly players: readonly { readonly seat: string; readonly name: string; readonly isYou: boolean }[]
  /** "Mix Up 1 · Chapter 2 of 5 · ", with the act before the chapter in a campaign. */
  readonly about: string
  /** "Your turn", "Alex's turn", "Waiting for Alex, Blue" or "Finished". */
  readonly turn: string
  readonly isYourTurn: boolean
}

/** A game as the server sent it, from the start. It is replayed, as the server knows no rules. */
export function summarize(tail: GameTail): GameSummary {
  const { options, result } = replayCompatible(tail.options as NewGameOptions, [...tail.entries], gameRegistry())
  const { state, continue: cont } = result
  const names = cleanNames(tail.names, options.factions)
  const name = (seat: string): string => names[seat as keyof typeof names] ?? `${seat.charAt(0).toUpperCase()}${seat.slice(1)}`

  const asked = asksOf(cont).map((ask) => ask.faction)
  const isYourTurn = asked.some((seat) => seat === tail.yourFaction)

  return {
    players: options.factions.map((seat) => ({ seat, name: name(seat), isYou: seat === tail.yourFaction })),
    about: `${[setupLabel(state.board.name), ...placeWords(state)].join(' · ')} · `,
    turn: isYourTurn
      ? 'Your turn'
      : asked[0] === undefined
        ? 'Finished'
        : asked.length === 1
          ? `${name(asked[0])}'s turn`
          : `Waiting for ${asked.map(name).join(', ')}`,
    isYourTurn,
  }
}
