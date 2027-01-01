/**
 * What the Crises would do as the board stands: a column to each side and a row to each Crisis, in
 * the order they resolve, under what each is from (docs/10 section 2cc). It opens from the button
 * beside the Empire's, where an event's own stops do (`EventStop`), and the map beside it stays in
 * play: a move made with it open changes it.
 *
 * It is everyone's, and only read: the numbers are the engine's (`crisis-forecast.ts`).
 */

import type { ColorId, FactionId, GameState } from '@arcs/engine'
import { Fragment } from 'react'
import type { ReactNode } from 'react'

import { TABLE, crisisForecast, sidesOf } from '../crisis-forecast.js'
import type { CrisisRow, Effect } from '../crisis-forecast.js'
import { playerName, systemName } from '../names.js'
import { colorOf, figureArt, textOn } from '../theme.js'

/** One thing that happens to a side, with the piece's art for its name where there is some. */
export function EffectMark({ who, effect }: { who: string; effect: Effect }): JSX.Element {
  const { says, piece, brief } = effect
  const art = piece === undefined ? null : figureArt(who, piece.toLowerCase(), says.endsWith('damaged'))
  const className = says.endsWith('lost') ? 'cr-effect lost' : 'cr-effect'
  if (art === null) return <span className={className}>{says}</span>
  return (
    <span className={className} title={says}>
      <img src={art} alt="" />
      {brief}
    </span>
  )
}

/** What happens to a side: on any dice, and then what each fall of them brings. */
function Effects({ who, effects, children }: { who: string; effects: readonly Effect[]; children?: ReactNode }): JSX.Element {
  const falls = [...new Set(effects.map((e) => e.on))].sort((a, b) => Number(a !== undefined) - Number(b !== undefined))
  return (
    <div className="cr-does">
      {falls.map((on) => (
        <Fragment key={on ?? ''}>
          {on === undefined ? null : <span className="cr-tag dice">{on}</span>}
          {effects.filter((e) => e.on === on).map((e) => (
            <EffectMark key={e.says} who={who} effect={e} />
          ))}
        </Fragment>
      ))}
      {children}
    </div>
  )
}

const nameOf = (side: ColorId): string => (side === 'empire' ? 'Empire' : playerName(side))

function Row({ row, sides }: { row: CrisisRow; sides: readonly ColorId[] }): JSX.Element {
  const table = row.effects[TABLE]
  const does = (side: ColorId): boolean =>
    row.effects[side] !== undefined || row.chooses.includes(side as FactionId) || row.prevents.includes(side as FactionId)
  const players = sides.some(does)
  const name = (
    <th scope="row" rowSpan={players && table !== undefined ? 2 : 1}>
      {row.hits === undefined ? row.name : systemName(row.name)}
      {row.hits === undefined ? null : <span className="cr-hits">{`${row.hits} hit${row.hits === 1 ? '' : 's'}`}</span>}
    </th>
  )
  const wide = (
    <td className="cr-wide" colSpan={sides.length}>
      {table === undefined ? row.rule : <Effects who={TABLE} effects={table} />}
    </td>
  )
  if (!players) {
    return (
      <tr>
        {name}
        {wide}
      </tr>
    )
  }
  return (
    <>
      <tr>
        {name}
        {sides.map((side) => (
          <td key={side} data-side={nameOf(side)} className={does(side) ? undefined : 'none'}>
            <Effects who={side} effects={row.effects[side] ?? []}>
              {row.chooses.includes(side as FactionId) ? <span className="cr-tag">chooses</span> : null}
              {row.prevents.includes(side as FactionId) ? <span className="cr-tag">may prevent</span> : null}
            </Effects>
          </td>
        ))}
      </tr>
      {table === undefined ? null : <tr>{wide}</tr>}
    </>
  )
}

/** Where a Crisis is from, in the order they resolve. Fate cards are the ones players hold. */
const KINDS = [
  ['blight', 'Blight'],
  ['fate', 'Fate cards'],
  ['court', 'Court cards'],
] as const

const happens = (row: CrisisRow): boolean =>
  row.rule !== undefined || row.chooses.length > 0 || Object.keys(row.effects).length > 0

export function CrisisTable({ state, onClose }: { state: GameState; onClose: () => void }): JSX.Element {
  const { rows, total } = crisisForecast(state)
  const sides = sidesOf(state)
  const quiet = rows.filter((row) => !happens(row))
  return (
    <section className="crisis-band" aria-label="Crisis (if resolved)">
      <div className="da-modal crisis-table">
        <button type="button" className="da-ghost" onClick={onClose}>
          Close
        </button>
        <div className="cr-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  Crisis <small>(if resolved)</small>
                </th>
                {sides.map((side) => (
                  <th key={side} scope="col">
                    <span className="cr-side" style={{ background: colorOf(side), color: textOn(side) }}>
                      {nameOf(side)}
                    </span>
                  </th>
                ))}
              </tr>
              <tr className="cr-total">
                <th scope="row">Total</th>
                {sides.map((side) => (
                  <td key={side} data-side={nameOf(side)} className={total[side] === undefined ? 'none' : undefined}>
                    <Effects who={side} effects={total[side] ?? []} />
                  </td>
                ))}
              </tr>
            </thead>
            {KINDS.map(([kind, title]) => {
              const busy = rows.filter((row) => row.kind === kind && happens(row))
              return busy.length === 0 ? null : (
                <tbody key={kind}>
                  <tr className="cr-kind">
                    <th scope="rowgroup" colSpan={sides.length + 1}>
                      {title}
                    </th>
                  </tr>
                  {busy.map((row) => (
                    <Row key={row.id} row={row} sides={sides} />
                  ))}
                </tbody>
              )
            })}
            {quiet.length > 0 || rows.length === 0 ? (
              <tbody>
                <tr className="cr-quiet">
                  <th scope="row">Nothing</th>
                  <td className="cr-wide" colSpan={sides.length}>
                    {quiet.map((row) => row.name).join(', ')}
                  </td>
                </tr>
              </tbody>
            ) : null}
          </table>
        </div>
      </div>
    </section>
  )
}
