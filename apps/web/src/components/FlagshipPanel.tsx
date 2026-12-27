/**
 * Campaign: a Flagship player's board (docs/25 section 5), as it is drawn on their player board
 * and in the battle window (`DamageAssign.tsx`).
 */

import { boardPieces, flagshipSystem, slotLabel } from '@arcs/campaign'
import type { BoardPiece, Row, Slot } from '@arcs/campaign'
import { parseFigureId } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState } from '@arcs/engine'

import { asset } from '../assets.js'
import { playerName, systemName } from '../names.js'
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
 * What an ask offers on a Flagship board. Its player is offered a city or a starport for each slot
 * open to a Build, each damaged piece a Repair could mend, each piece Living Structures could
 * Prune, and each city Golem Worship could return. The Protector Golem's holder is offered the
 * damaged pieces of every board. In a battle, whoever places the hits is offered the pieces one may
 * land on, in the battle window. And as Act III is set up, its player may be offered to Resettle,
 * or to keep, the Flagship itself.
 */
export interface FlagshipPicks {
  /** The pieces that may be built in a slot, keyed "crane armor". */
  readonly builds?: ReadonlyMap<string, readonly Action[]>
  /** The repair of a damaged piece, by its figure id. */
  readonly repairs?: ReadonlyMap<string, Action>
  /** The Prune of a piece into the other kind, by its figure id. */
  readonly prunes?: ReadonlyMap<string, Action>
  /** The return of a city to its player's board, by its figure id: Golem Worship's Crisis. */
  readonly returns?: ReadonlyMap<string, Action>
  /** The hit on a piece, by its figure id. */
  readonly hits?: ReadonlyMap<string, Action>
  /** Resettle the Flagship, and keep it. */
  readonly resettle?: readonly Action[]
}

/**
 * The picks an ask has for `faction`'s Flagship board, or undefined when it has none. Whoever is
 * asked, the board is the one the pieces belong to: the Protector Golem mends a rival's too.
 */
export function flagshipPicks(cont: Continue | undefined, faction: FactionId): FlagshipPicks | undefined {
  if (cont === undefined || cont.kind !== 'ask') return undefined
  const builds = new Map<string, Action[]>()
  const repairs = new Map<string, Action>()
  const prunes = new Map<string, Action>()
  const returns = new Map<string, Action>()
  const resettle = cont.actions.filter((a) => a.type === 'campaign/flagship-resettle' || a.type === 'campaign/flagship-keep')
  if (resettle.length > 0) return cont.faction === faction ? { resettle } : undefined
  for (const a of cont.actions) {
    if (a.type === 'campaign/flagship-build') {
      if (cont.faction !== faction) continue
      const key = `${String(a['slot'])} ${String(a['row'])}`
      builds.set(key, [...(builds.get(key) ?? []), a])
      continue
    }
    const repair = a.type === 'action/repair' || a.type === 'campaign/golem-repair' || a.type === 'campaign/unstable-repair'
    const into = repair ? repairs : a.type === 'action/lore-prune' ? prunes : a.type === 'campaign/worship-city' ? returns : undefined
    const figure = String(a['figure'])
    if (into !== undefined && parseFigureId(figure).color === faction) into.set(figure, a)
  }
  return builds.size + repairs.size + prunes.size + returns.size === 0 ? undefined : { builds, repairs, prunes, returns }
}

/** What a click on a piece does, in words: "Repair the Hull", "Prune the Hull into a starport". */
function pickLabel(p: BoardPiece, picks: FlagshipPicks): string {
  const name = slotLabel(p.slot, p.row)
  if (picks.repairs?.has(p.id) === true) return `Repair the ${name}`
  if (picks.prunes?.has(p.id) === true) return `Prune the ${name} into a ${p.piece === 'City' ? 'starport' : 'city'}`
  if (picks.returns?.has(p.id) === true) return `Return the city on the ${name}`
  return `${p.damaged ? 'Destroy' : 'Damage'} the ${name}`
}

/**
 * The printed board, with the player's own city or starport in each slot built, drawn tipped when
 * it is damaged. The names are drawn again over the pieces, as a piece covers the one printed
 * under it.
 *
 * It takes the clicks of the asks that are about it (`picks`): a slot open to a Build shows the
 * pieces that could go up, each a button, and a piece that could be repaired, pruned, returned or
 * hit is one too. Whether to Resettle is two buttons over the whole of it. The map's hint bar names
 * each ask but the hits and carries its way out (`Board`), and the battle window names the hits.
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
      aria-label={`${playerName(faction)}'s Flagship board`}
      title={`${playerName(faction)}'s Flagship, in ${systemName(flagship.system)}: ${built === 0 ? 'nothing built on its board' : `${built} of 12 slots built`}`}
    >
      <img className="pb-flagship-art" src={asset('game-assets/flagship-panel.webp')} alt="" />
      {flagship.pieces.map((p) => {
        const name = `${slotLabel(p.slot, p.row)}: a ${p.damaged ? 'damaged' : 'fresh'} ${p.piece.toLowerCase()}`
        const art = figureArt(faction, p.piece.toLowerCase(), p.damaged)
        if (art === null) return null
        const hit = picks?.hits?.get(p.id)
        const pick = picks?.repairs?.get(p.id) ?? picks?.prunes?.get(p.id) ?? picks?.returns?.get(p.id) ?? hit
        if (picks !== undefined && pick !== undefined) {
          const does = pickLabel(p, picks)
          return (
            <button
              key={`${p.slot}-${p.row}`}
              type="button"
              className={`pb-flagship-piece pb-flagship-pick${pick === hit ? ' hit' : ''}${p.damaged ? ' damaged' : ''}`}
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
      {picks?.resettle === undefined ? null : (
        <div className="pb-flagship-resettle" role="group" aria-label="Resettle or keep your Flagship">
          {picks.resettle.map((a) => (
            <button key={a.type} type="button" title={String(a['label'])} onClick={() => store.apply(a)}>
              {a.type === 'campaign/flagship-keep' ? 'Keep' : 'Resettle'}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
