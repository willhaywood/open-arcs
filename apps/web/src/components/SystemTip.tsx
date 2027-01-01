/**
 * The map's hover: who controls the system under the pointer and what stands there, in icons
 * (`system-control.ts`). A phone has no hover: a tap puts the same facts under its map (`Board`).
 *
 * Nothing is drawn on the map for it, and there are no hit areas: the system under the pointer is
 * the one with the nearest placement point (board-topology `render.placements`, well-spread points
 * inside each region), within a reach. So nothing the board offers to click is covered.
 *
 * The tip is a fixed-position element portaled to the page, as the ambition chips' tooltips are,
 * because native `title` bubbles never appear in an embedded or streamed view. It shows after a
 * short dwell, so sweeping the pointer across the map to click something does not flash a tip at
 * every system, and a click puts it away until the pointer moves to another system. It listens for
 * itself, so following the pointer re-renders only the tip and not the board.
 *
 * It listens on `.board-cell`, not on the map. A watcher's map is `inert` (`Watching`) and gets no
 * events, so the pointer reaches the cell behind it. The tip only reads: the map stays closed.
 */

import { system as systemInfo } from '@arcs/engine'
import type { ColorId, GameState, SystemId } from '@arcs/engine'
import { useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { createPortal } from 'react-dom'

import { blightCrisisIn } from '../crisis-forecast.js'
import { sidesOf } from '../forecast.js'
import { systemName } from '../names.js'
import { store } from '../store.js'
import { systemControl } from '../system-control.js'
import type { SystemControl } from '../system-control.js'
import { colorName, figureArt } from '../theme.js'
import { EffectMark } from './ForecastTable.js'
import { rumorSeen } from './Rumors.js'

/** How long the pointer rests on a system before its tip shows, in milliseconds. */
const DWELL = 350

/** How far from its nearest placement point a system still counts as under the pointer, in map units. */
const REACH = 150

/** The in-play system at map point (x, y), if one is within reach. */
export function systemNear(state: Pick<GameState, 'board'>, x: number, y: number): string | null {
  let best: string | null = null
  let nearest = REACH
  for (const id of state.board.systems) {
    const { placements, anchor } = systemInfo(id).render
    for (const [px, py] of placements.length > 0 ? placements : [anchor]) {
      const d = Math.hypot(px - x, py - y)
      if (d < nearest) {
        nearest = d
        best = id
      }
    }
  }
  return best
}

export function SystemTip({
  state,
  svgRef,
  revolts,
}: {
  state: GameState
  svgRef: RefObject<SVGSVGElement>
  /** Campaign: what the Founder's Incite Revolt would destroy, in each system it is offered at. */
  revolts?: ReadonlyMap<SystemId, string>
}): JSX.Element | null {
  const [tip, setTip] = useState<{ id: string; x: number; y: number } | null>(null)
  const stateRef = useRef(state)
  stateRef.current = state

  useEffect(() => {
    const svg = svgRef.current
    const cell = svg?.closest<HTMLElement>('.board-cell') ?? null
    if (svg === null || cell === null) return
    let over: string | null = null
    let shown = false
    let timer: number | undefined
    const hide = (): void => {
      window.clearTimeout(timer)
      shown = false
      setTip(null)
    }
    const move = (e: PointerEvent): void => {
      if (e.pointerType === 'touch') return
      // A button that lies on the map is not a system.
      if (e.target instanceof Element && e.target.closest('button') !== null) {
        leave()
        return
      }
      const ctm = svg.getScreenCTM()
      if (ctm === null) return
      const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(ctm.inverse())
      const id = systemNear(stateRef.current, p.x, p.y)
      const at = { x: e.clientX, y: e.clientY }
      if (id !== over) {
        over = id
        hide()
        if (id !== null) {
          timer = window.setTimeout(() => {
            shown = true
            setTip({ id, ...at })
          }, DWELL)
        }
        return
      }
      if (shown && id !== null) setTip({ id, ...at })
    }
    const leave = (): void => {
      over = null
      hide()
    }
    // Put away by a click, and not shown again until the pointer reaches another system.
    const down = (): void => hide()
    cell.addEventListener('pointermove', move)
    cell.addEventListener('pointerleave', leave)
    cell.addEventListener('pointerdown', down)
    return () => {
      window.clearTimeout(timer)
      cell.removeEventListener('pointermove', move)
      cell.removeEventListener('pointerleave', leave)
      cell.removeEventListener('pointerdown', down)
    }
  }, [svgRef])

  if (tip === null) return null
  // Below and right of the pointer, or left of it or above it near the right or bottom edge.
  const left = tip.x > window.innerWidth - 220
  const up = tip.y > window.innerHeight - 120
  return createPortal(
    <div
      className="sys-tip"
      style={{
        left: left ? tip.x - 16 : tip.x + 16,
        top: up ? tip.y - 16 : tip.y + 16,
        transform: `translate(${left ? '-100%' : '0'}, ${up ? '-100%' : '0'})`,
      }}
    >
      <SystemFacts state={state} system={tip.id} />
      {revolts?.has(tip.id) === true ? (
        <div className="sys-tip-row">
          <span className="sys-tip-label">Revolt</span>
          Destroys {revolts.get(tip.id)}
        </div>
      ) : null}
    </div>,
    document.body,
  )
}

/** A system's name, who controls it and whose pieces are there: the tip, a row to a fact. */
export function SystemFacts({ state, system }: { state: GameState; system: SystemId }): JSX.Element {
  const control = systemControl(state, system)
  const rumor = rumorSeen(state, system, store.seatView())
  const crisis = blightCrisisIn(state, system)
  return (
    <>
      <div className="sys-tip-title">{systemName(control.system).replace(/^the /, 'The ')}</div>
      <div className="sys-tip-row">
        <span className="sys-tip-label">Control</span>
        {control.controller === undefined ? (
          <span className="sys-tip-none">—</span>
        ) : control.commanding ? (
          // Held by commanding the Imperial ships on their own turn: their ship, badged Imperial.
          <span className="sys-tip-commanding">
            <Mark color={control.controller} />
            <Mark color="empire" badge />
          </span>
        ) : (
          <Mark color={control.controller} />
        )}
      </div>
      {control.scoring !== undefined ? (
        // For ambitions, objectives and events an Imperial system is the First Regent's (law 14).
        <div className="sys-tip-row">
          <span className="sys-tip-label stacked">
            Scoring/
            <wbr />
            Ambitions/
            <wbr />
            Events
          </span>
          {control.scoring === null ? (
            <span className="sys-tip-none">—</span>
          ) : (
            <Mark color={control.scoring} />
          )}
        </div>
      ) : null}
      {control.fresh.length > 0 ? (
        <div className="sys-tip-row">
          <span className="sys-tip-label">{control.damaged.length > 0 ? 'Fresh' : 'Ships'}</span>
          {control.fresh.map((f) => (
            // Beside a fresh Imperial ship the players' ships decide nothing, so they are dimmed.
            <span key={f.color} className={`sys-tip-count${control.imperial && f.color !== 'empire' ? ' dim' : ''}`}>
              {f.count > 0 ? (
                <>
                  <Mark color={f.color} />
                  {f.count}
                </>
              ) : null}
              {/* Campaign: their Flagship stands here, and counts as one fresh ship more. */}
              {f.flagship === true ? <FlagshipMark color={f.color} /> : null}
            </span>
          ))}
        </div>
      ) : null}
      {control.damaged.length > 0 ? (
        <div className="sys-tip-row">
          <span className="sys-tip-label">Damaged</span>
          {control.damaged.map((d) => (
            <span key={d.color} className="sys-tip-count">
              <Mark color={d.color} damaged />
              {d.count}
            </span>
          ))}
        </div>
      ) : null}
      {control.buildings.length > 0 ? (
        <div className="sys-tip-row">
          <span className="sys-tip-label">Buildings</span>
          {control.buildings.map((b, i) => (
            <BuildingMark key={i} {...b} />
          ))}
        </div>
      ) : null}
      {rumor !== undefined ? (
        // Campaign: the Pirate's Rumor here, as far as this client may see it, and whose agents
        // may.
        <>
          <div className="sys-tip-row">
            <span className="sys-tip-label">Rumor</span>
            {rumor.says}
          </div>
          {rumor.agents.length > 0 ? (
            <div className="sys-tip-row">
              <span className="sys-tip-label">Seen by</span>
              {rumor.agents.map((f) => (
                <img key={f} className="sys-tip-flagship" src={figureArt(f, 'agent') ?? ''} alt={`${colorName(f)} agent`} />
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {control.commanders !== undefined ? (
        <div className="sys-tip-row">
          <span className="sys-tip-label">Command</span>
          {control.commanders.length === 0 ? (
            <span className="sys-tip-none">—</span>
          ) : (
            control.commanders.map((f) => <Mark key={f} color={f} />)
          )}
        </div>
      ) : null}
      {control.barred !== undefined ? (
        // Campaign: why a Regent with a piece here does not command the Imperial ships.
        <div className="sys-tip-row">
          <span className="sys-tip-label stacked">
            Martial
            <br />
            Law bars
          </span>
          {control.barred.map((f) => (
            <span key={f} className="sys-tip-count dim">
              <Mark color={f} />
            </span>
          ))}
        </div>
      ) : null}
      {control.untaxed !== undefined ? (
        // Campaign: why a Regent cannot tax the city here, for want of its type's Monopoly.
        <div className="sys-tip-row">
          <span className="sys-tip-label stacked">
            Closed
            <br />
            Economy:
            <br />
            no Tax
          </span>
          {control.untaxed.map((f) => (
            <span key={f} className="sys-tip-count dim">
              <Mark color={f} />
            </span>
          ))}
        </div>
      ) : null}
      {control.empathic !== undefined ? (
        // Campaign: who has a resource of this planet's type, under Empathy for All.
        <div className="sys-tip-row">
          <span className="sys-tip-label stacked">
            Harm here
            <br />
            Outrages
          </span>
          {control.empathic.map((f) => (
            <span key={f} className="sys-tip-count">
              <Mark color={f} />
            </span>
          ))}
        </div>
      ) : null}
      {control.ceasefire !== undefined ? (
        // Campaign: the cluster's Ceasefire token, and at Peace who has the Weapon harm here costs.
        <>
          <div className="sys-tip-row">
            <span className="sys-tip-label">Cluster</span>
            {control.ceasefire === 'war' ? 'At War' : 'At Peace'}
          </div>
          {control.ceasefire === 'war' ? null : (
            <div className="sys-tip-row">
              <span className="sys-tip-label stacked">
                Weapon to
                <br />
                harm here
              </span>
              {control.ceasefire.length === 0 ? (
                <span className="sys-tip-none">—</span>
              ) : (
                control.ceasefire.map((f) => (
                  <span key={f} className="sys-tip-count">
                    <Mark color={f} />
                  </span>
                ))
              )}
            </div>
          )}
        </>
      ) : null}
      {control.passage !== undefined ? (
        // Campaign: the Gate Wraith's Twisted Passage, by the event die, and the ships to return to
        // it.
        <>
          <div className="sys-tip-row">
            <span className="sys-tip-label">Leads to</span>
            {control.passage.exit} planets
          </div>
          {control.passage.dead.length > 0 ? (
            <div className="sys-tip-row">
              <span className="sys-tip-label stacked">
                The Dead
                <br />
                Live
              </span>
              {control.passage.dead.map((d) => (
                <span key={d.color} className="sys-tip-count">
                  <Mark color={d.color} />
                  {d.count}
                </span>
              ))}
            </div>
          ) : null}
        </>
      ) : null}
      {control.fief !== undefined ? (
        // Campaign: the cluster is a Fief, by the Warden's Seats.
        <>
          <div className="sys-tip-row">
            <span className="sys-tip-label">Lord</span>
            <Mark color={control.fief.lord} />
          </div>
          <div className="sys-tip-row">
            <span className="sys-tip-label">Vassals</span>
            {control.fief.vassals.length === 0 ? (
              <span className="sys-tip-none">—</span>
            ) : (
              control.fief.vassals.map((f) => <Mark key={f} color={f} />)
            )}
          </div>
          {control.fief.feast ? (
            <div className="sys-tip-row">
              <span className="sys-tip-label">Feast Day</span>
              No harm between players
            </div>
          ) : null}
        </>
      ) : null}
      {crisis !== undefined ? (
        // Campaign: what a Blight Crisis would do here as the board stands, a line to a side.
        <div className="sys-tip-row crisis">
          <span className="sys-tip-label">Crisis</span>
          <div>
            {`${crisis.hits} hit${crisis.hits === 1 ? '' : 's'}`}
            {sidesOf(state)
              .filter((side) => crisis.effects[side] !== undefined)
              .map((side) => (
                <div key={side}>
                  {crisis.effects[side]!.map((effect) => (
                    <EffectMark key={effect.says} who={side} effect={effect} />
                  ))}
                </div>
              ))}
          </div>
        </div>
      ) : null}
    </>
  )
}

/** A player's Flagship, named for a reader who cannot see the piece. */
function FlagshipMark({ color }: { color: ColorId }): JSX.Element {
  const art = figureArt(color, 'flagship')
  const name = `${colorName(color)} Flagship`
  if (art === null) return <span className="sys-tip-none">{name}</span>
  return <img className="sys-tip-flagship" src={art} alt={name} />
}

/** A city or a starport, by its color's piece, with its damage on it. */
function BuildingMark({ color, piece, damaged }: SystemControl['buildings'][number]): JSX.Element {
  const kind = piece.toLowerCase()
  const name = `${damaged ? 'Damaged ' : ''}${kind}: ${colorName(color)}`
  const art = figureArt(color, kind, damaged)
  if (art === null) return <span className="sys-tip-none">{name}</span>
  return <img className="sys-tip-ship" src={art} alt={name} />
}

/** A color's ship, as the player boards mark a player: the Empire's is an Imperial ship. */
function Mark({ color, badge = false, damaged = false }: { color: ColorId; badge?: boolean; damaged?: boolean }): JSX.Element {
  const art = figureArt(color, 'ship', damaged)
  if (art === null) return <span className="sys-tip-none">{colorName(color)}</span>
  return <img className={badge ? 'sys-tip-badge' : 'sys-tip-ship'} src={art} alt={colorName(color)} />
}
