/**
 * The order of play this round, under the Lead slot: a token to each player, the leader first. The
 * one whose turn it is stands out, and those who have had theirs are faded (`turn-order.ts`).
 *
 * Where the played cards lie in a row, under the map, the cards are the order, and each token here is
 * the empty place of a player who has yet to play one (`.po-seat`, `rowOf`). Once the round is over
 * the next one's order is a line under them (`.next`).
 *
 * The top bar names whoever the game is waiting on. That is another player for a moment when a turn
 * asks a rival something, such as where the hits of a battle go.
 */

import { Fragment } from 'react'
import type { CSSProperties } from 'react'
import type { GameState } from '@arcs/engine'

import { playerName } from '../names.js'
import { colorOf, textOn } from '../theme.js'
import { isRoundOver, orderTitle, orderWords, rowOf, turnOrder } from '../turn-order.js'

export function TurnOrder({ state }: { state: GameState }): JSX.Element | null {
  const places = turnOrder(state)
  if (places.length === 0) return null
  const words = orderWords(state)
  const { placeOf } = rowOf(state)
  const hasPlayed = (who: string): boolean => state.roundPlays.some((play) => play.faction === who)
  return (
    <div className={`play-order${isRoundOver(state) ? ' next' : ''}`} role="img" aria-label={words} title={words}>
      <span className="po-title">{orderTitle(state)}</span>
      <span className="po-places">
        {places.map(({ who, turn }, i) => (
          <Fragment key={who}>
            {i === 0 ? null : <span className="po-then" />}
            <span
              className={`po-seat${hasPlayed(who) ? ' down' : ''}${turn === 'now' ? ' now' : ''}`}
              style={{ '--at': placeOf(who) } as CSSProperties}
              title={words}
            >
              <span className={`po-place po-${turn}`} style={{ background: colorOf(who), color: textOn(who) }}>
                {[...playerName(who)][0]?.toUpperCase()}
              </span>
              {i === 0 ? <span className="po-lead">Lead</span> : null}
            </span>
          </Fragment>
        ))}
      </span>
    </div>
  )
}
