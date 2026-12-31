/**
 * The order of play this round, under the Lead slot: a token to each player, the leader first. The
 * one whose turn it is stands out, and those who have had theirs are faded (`turn-order.ts`).
 *
 * The top bar names whoever the game is waiting on. That is another player for a moment when a turn
 * asks a rival something, such as where the hits of a battle go.
 */

import { Fragment } from 'react'
import type { GameState } from '@arcs/engine'

import { playerName } from '../names.js'
import { colorOf, textOn } from '../theme.js'
import { orderTitle, orderWords, turnOrder } from '../turn-order.js'

export function TurnOrder({ state }: { state: GameState }): JSX.Element | null {
  const places = turnOrder(state)
  if (places.length === 0) return null
  const words = orderWords(state)
  return (
    <div className="play-order" role="img" aria-label={words} title={words}>
      <span className="po-title">{orderTitle(state)}</span>
      <span className="po-places">
        {places.map(({ who, turn }, i) => (
          <Fragment key={who}>
            {i === 0 ? null : <span className="po-then" />}
            <span className={`po-place po-${turn}`} style={{ background: colorOf(who), color: textOn(who) }}>
              {[...playerName(who)][0]?.toUpperCase()}
            </span>
          </Fragment>
        ))}
      </span>
    </div>
  )
}
