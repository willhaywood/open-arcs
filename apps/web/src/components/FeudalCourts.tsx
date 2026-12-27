/**
 * The Warden's two questions in a window: which Court token goes on the card just influenced, drawn
 * as the tokens with whom each would keep the card for, and whose ship Warden's Levy takes.
 */

import { levyLimit, onWardensLevy } from '@arcs/campaign'
import { parseFigureId } from '@arcs/engine'
import type { Action, FactionId, GameState } from '@arcs/engine'

import { courtTokenArt, fiefWords } from '../feudal-courts.js'
import { named, playerName } from '../names.js'
import { store } from '../store.js'
import { figureArt } from '../theme.js'

export function CourtTokenPick({ state, picks }: { state: GameState; picks: readonly Action[] }): JSX.Element {
  return (
    <div className="am-tiles">
      {picks.map((a) => {
        const cluster = Number(a['cluster'])
        return (
          <button key={cluster} type="button" className="am-tile am-court" title={String(a['label'] ?? '')} onClick={() => store.apply(a)}>
            <img src={courtTokenArt(cluster)} alt={`The Court token of Cluster ${cluster}`} />
            <span>For {fiefWords(state, cluster)}</span>
          </button>
        )
      })}
    </div>
  )
}

export function LevyPick({ state, picks }: { state: GameState; picks: readonly Action[] }): JSX.Element {
  return (
    <div className="am-tiles">
      {picks.map((a) => {
        const vassal = a['vassal'] as FactionId
        const on = onWardensLevy(state).filter((id) => parseFigureId(id).color === vassal).length
        return (
          <button
            key={vassal}
            type="button"
            className="am-tile am-levy"
            title={named(String(a['label'] ?? ''))}
            onClick={() => store.apply(a)}
          >
            <img src={figureArt(vassal, 'ship') ?? undefined} alt="" />
            <span>
              <b>{playerName(vassal)}</b>
              {on} of {levyLimit(state, a['faction'] as FactionId, vassal)} on the card
            </span>
          </button>
        )
      })}
    </div>
  )
}
