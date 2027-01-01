/** What the Crises would do as the board stands (docs/10 section 2cc), in the table both share. */

import type { GameState } from '@arcs/engine'

import { crisisForecast } from '../crisis-forecast.js'
import { ForecastTable } from './ForecastTable.js'

/** Where a Crisis is from, in the order they resolve. Fate cards are the ones players hold. */
const KINDS = [
  ['blight', 'Blight'],
  ['fate', 'Fate cards'],
  ['court', 'Court cards'],
] as const

export function CrisisTable({ state, onClose }: { state: GameState; onClose: () => void }): JSX.Element {
  const { rows, total } = crisisForecast(state)
  return (
    <ForecastTable
      state={state}
      title="Crisis"
      given="if resolved"
      kinds={KINDS}
      rows={rows}
      total={total}
      onClose={onClose}
    />
  )
}
