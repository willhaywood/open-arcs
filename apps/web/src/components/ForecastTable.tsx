/**
 * The table of what the Crises or the Edicts would do as the board stands: a column to each side and
 * a row to each, in the order they resolve, under what each is from (docs/10 sections 2cc and 2cd).
 * It opens from a button under the Empire's, where an event's own stops do (`EventStop`), and the
 * map beside it stays in play: a move made with it open changes it.
 *
 * It is everyone's, and only read: the numbers are the engine's (`crisis-forecast.ts` and
 * `edict-forecast.ts`).
 */

import type { ColorId, FactionId, GameState } from '@arcs/engine'
import { Fragment } from 'react'
import type { ReactNode } from 'react'

import { TABLE, sidesOf } from '../forecast.js'
import type { Effect, ForecastRow } from '../forecast.js'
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

/** What a side is asked in a row, as a tag after what happens to it. */
const TAGS = [
  ['chooses', 'chooses'],
  ['prevents', 'may prevent'],
  ['passes', 'may pass'],
] as const

function Row({ row, sides }: { row: ForecastRow; sides: readonly ColorId[] }): JSX.Element {
  const table = row.effects[TABLE]
  const tags = (side: ColorId): readonly string[] =>
    TAGS.flatMap(([asked, tag]) => (row[asked]?.includes(side as FactionId) === true ? [tag] : []))
  const does = (side: ColorId): boolean => row.effects[side] !== undefined || tags(side).length > 0
  const players = sides.some(does)
  const across = table !== undefined || row.rule !== undefined
  const name = (
    <th scope="row" rowSpan={players && across ? 2 : 1}>
      {row.hits === undefined ? row.name : systemName(row.name)}
      {row.hits === undefined ? null : <span className="cr-hits">{`${row.hits} hit${row.hits === 1 ? '' : 's'}`}</span>}
    </th>
  )
  const wide = (
    <td className="cr-wide" colSpan={sides.length}>
      {table === undefined ? null : <Effects who={TABLE} effects={table} />}
      {row.rule}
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
              {tags(side).map((tag) => (
                <span key={tag} className="cr-tag">
                  {tag}
                </span>
              ))}
            </Effects>
          </td>
        ))}
      </tr>
      {across ? <tr>{wide}</tr> : null}
    </>
  )
}

const happens = (row: ForecastRow): boolean =>
  row.rule !== undefined || row.chooses.length > 0 || Object.keys(row.effects).length > 0

interface Props {
  readonly state: GameState
  readonly title: string
  /** What the title takes for granted, in brackets after it. */
  readonly given: string
  /** What the rows are from, with its heading, in the order they resolve. */
  readonly kinds: readonly (readonly [kind: string, heading: string])[]
  readonly rows: readonly ForecastRow[]
  readonly total: Readonly<Partial<Record<string, readonly Effect[]>>>
  /** A color of its own, by class. */
  readonly tone?: string
  readonly onClose: () => void
}

export function ForecastTable({ state, title, given, kinds, rows, total, tone, onClose }: Props): JSX.Element {
  const sides = sidesOf(state)
  const quiet = rows.filter((row) => !happens(row))
  return (
    <section className={tone === undefined ? 'crisis-band' : `crisis-band ${tone}`} aria-label={`${title} (${given})`}>
      <div className="da-modal crisis-table">
        <button type="button" className="da-ghost" onClick={onClose}>
          Close
        </button>
        <div className="cr-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">
                  {title} <small>({given})</small>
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
            {kinds.map(([kind, heading]) => {
              const busy = rows.filter((row) => row.kind === kind && happens(row))
              return busy.length === 0 ? null : (
                <tbody key={kind}>
                  <tr className="cr-kind">
                    <th scope="rowgroup" colSpan={sides.length + 1}>
                      {heading}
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
