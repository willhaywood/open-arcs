/** What the Edicts would do as the board stands (docs/10 section 2cd), in the table the Crises have. */

import type { GameState } from '@arcs/engine'

import { edictForecast, policyHeading } from '../edict-forecast.js'
import { ForecastTable } from './ForecastTable.js'

export function EdictTable({ state, onClose }: { state: GameState; onClose: () => void }): JSX.Element | null {
  const forecast = edictForecast(state)
  if (forecast === undefined) return null
  const kinds = [
    ['two', 'Two players'],
    ['policy', policyHeading(forecast.policy)],
    ['fate', 'Fate edicts'],
  ] as const
  const { rows, total } = forecast
  return (
    <ForecastTable
      state={state}
      title="Edicts"
      given="if enforced"
      kinds={kinds}
      rows={rows}
      total={total}
      tone="edicts"
      onClose={onClose}
    />
  )
}
