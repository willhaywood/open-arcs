/**
 * Campaign: a Flagship player's board (docs/25 section 5), as it is drawn on their player board
 * and in the battle window (`DamageAssign.tsx`).
 */

import { boardPieces, flagshipSystem, slotLabel } from '@arcs/campaign'
import type { BoardPiece, Row, Slot } from '@arcs/campaign'
import type { Action, Continue, FactionId, GameState } from '@arcs/engine'

import { asset } from '../assets.js'
import { store } from '../store.js'
import { figureArt } from '../theme.js'

/** Where a player's Flagship stands, and what is built on its board. */
export interface FlagshipBoard {
  readonly system: string
  readonly pieces: readonly BoardPiece[]
}

/** A player's Flagship and its board, or undefined for a player without one and in a base game. */
export function flagshipOn(state: GameState, faction: FactionId): FlagshipBoard | undefined {
  const system = flagshipSystem(state, faction)
  return system === undefined ? undefined : { system, pieces: boardPieces(state, faction) }
}

/**
 * Where each slot's piece sits on the Flagship board's art, as fractions of its width and height:
 * the six columns left to right, the Armor row over the Upgrade row.
 */
const FLAGSHIP_COLUMN: Readonly<Record<Slot, number>> = {
  slipstream: 0.0717,
  tractor: 0.209,
  control: 0.344,
  defense: 0.656,
  crane: 0.7925,
  hull: 0.9275,
}
const FLAGSHIP_ROW: Readonly<Record<Row, number>> = { armor: 0.248, upgrade: 0.6 }

/**
 * What an ask offers on a Flagship board. Its player is offered a city or a starport for each
 * slot open to a Build, and each damaged piece a Repair could mend. In a battle, whoever places
 * the hits is offered the pieces one may land on, in the battle window.
 */
export interface FlagshipPicks {
  /** The pieces that may be built in a slot, keyed "crane armor". */
  readonly builds?: ReadonlyMap<string, readonly Action[]>
  /** The repair of a damaged piece, by its figure id. */
  readonly repairs?: ReadonlyMap<string, Action>
  /** The hit on a piece, by its figure id. */
  readonly hits?: ReadonlyMap<string, Action>
}

/** The picks an ask has for `faction`'s Flagship board in front of them, or undefined when it has none. */
export function flagshipPicks(cont: Continue | undefined, faction: FactionId): FlagshipPicks | undefined {
  if (cont === undefined || cont.kind !== 'ask' || cont.faction !== faction) return undefined
  const builds = new Map<string, Action[]>()
  const repairs = new Map<string, Action>()
  for (const a of cont.actions) {
    if (a.type === 'campaign/flagship-build') {
      const key = `${String(a['slot'])} ${String(a['row'])}`
      builds.set(key, [...(builds.get(key) ?? []), a])
    } else if (a.type === 'action/repair') {
      repairs.set(String(a['figure']), a)
    }
  }
  return builds.size === 0 && repairs.size === 0 ? undefined : { builds, repairs }
}

/**
 * The printed board, with the player's own city or starport in each slot built, drawn tipped when
 * it is damaged. The names are drawn again over the pieces, as a piece covers the one printed
 * under it.
 *
 * It takes the clicks of the asks that are about it (`picks`): a slot open to a Build shows the
 * pieces that could go up, each a button, and a piece a Repair could mend or a hit could land on
 * is one too. The map's hint bar names a Build or a Repair and carries its way out (`Board`), and
 * the battle window names the hits.
 *
 * Nothing for a player without a Flagship, so a base game's board is as it was.
 */
export function FlagshipPanel({
  flagship,
  faction,
  mini = false,
  picks,
}: {
  flagship: FlagshipBoard | undefined
  faction: FactionId
  mini?: boolean
  picks?: FlagshipPicks | undefined
}): JSX.Element | null {
  if (flagship === undefined) return null
  const built = flagship.pieces.length
  const at = (slot: Slot, row: Row): { left: string; top: string } => ({
    left: `${FLAGSHIP_COLUMN[slot] * 100}%`,
    top: `${FLAGSHIP_ROW[row] * 100}%`,
  })
  return (
    <div
      className={`pb-flagship${mini ? ' mini' : ''}`}
      role="group"
      aria-label={`${faction}'s Flagship board`}
      title={`${faction}'s Flagship, in ${flagship.system}: ${built === 0 ? 'nothing built on its board' : `${built} of 12 slots built`}`}
    >
      <img className="pb-flagship-art" src={asset('game-assets/flagship-panel.webp')} alt="" />
      {flagship.pieces.map((p) => {
        const name = `${slotLabel(p.slot, p.row)}: a ${p.damaged ? 'damaged' : 'fresh'} ${p.piece.toLowerCase()}`
        const art = figureArt(faction, p.piece.toLowerCase(), p.damaged)
        if (art === null) return null
        const repair = picks?.repairs?.get(p.id)
        const pick = repair ?? picks?.hits?.get(p.id)
        if (pick !== undefined) {
          const verb = repair !== undefined ? 'Repair' : p.damaged ? 'Destroy' : 'Damage'
          const does = `${verb} the ${slotLabel(p.slot, p.row)}`
          return (
            <button
              key={`${p.slot}-${p.row}`}
              type="button"
              className={`pb-flagship-piece pb-flagship-pick${repair === undefined ? ' hit' : ''}${p.damaged ? ' damaged' : ''}`}
              style={at(p.slot, p.row)}
              title={does}
              aria-label={does}
              onClick={() => store.apply(pick)}
            >
              <img src={art} alt={name} />
            </button>
          )
        }
        return (
          <img
            key={`${p.slot}-${p.row}`}
            className={`pb-flagship-piece${p.damaged ? ' damaged' : ''}`}
            style={at(p.slot, p.row)}
            src={art}
            alt={name}
            title={name}
          />
        )
      })}
      {[...(picks?.builds ?? [])].map(([key, options]) => {
        const slot = options[0]!['slot'] as Slot
        const row = options[0]!['row'] as Row
        return (
          <div key={key} className="pb-flagship-open" style={at(slot, row)} role="group" aria-label={`Build the ${slotLabel(slot, row)}`}>
            {options.map((a) => {
              const piece = String(a['piece']).toLowerCase()
              const art = figureArt(faction, piece)
              const build = `Build a ${piece} as the ${slotLabel(slot, row)}`
              return art === null ? null : (
                <button
                  key={piece}
                  type="button"
                  className="pb-flagship-build"
                  title={build}
                  aria-label={build}
                  onClick={() => store.apply(a)}
                >
                  <img src={art} alt="" />
                </button>
              )
            })}
          </div>
        )
      })}
      <img className="pb-flagship-names" src={asset('game-assets/flagship-overlay.webp')} alt="" />
    </div>
  )
}
