/**
 * Your resource slots, as the board rather than as a list of sentences.
 *
 * The rule is *"when you take or are given a resource you may rearrange any resources in your
 * resource slots, but you must discard resources you cannot hold"*, and both halves are the same
 * physical act: you push tokens along the row until it looks how you want it. So this is the row,
 * at a size you can drag on, and every drop is one engine action.
 *
 * **Where a token sits matters**, which is the whole reason this screen exists. Each slot prints a
 * key cost, and a raider pays *that slot's* price to steal what is in it — so a 3-key slot is
 * where your Relic belongs and a 1-key slot is what you leave exposed. The printed cost is drawn
 * above every slot for exactly that reason.
 *
 * Three drops, matching the three things the engine offers:
 *
 *   - onto an **empty** slot — it moves there;
 *   - onto an **occupied** slot, from another slot — the two **swap**, and nothing is lost;
 *   - onto an **occupied** slot, from the arrivals tray — the occupant is **ejected** to the
 *     supply, which is what "you must discard resources you cannot hold" looks like when you do it
 *     with your hands. Offered only to a player who holds more than fits, and so is the bin.
 *
 * And a fourth in the campaign: onto the Pacifist's Well of Empathy, a card that holds any number
 * of Psionic beside the row, and from it back into an open slot (`RuleHooks.arrangePlaces`). Its
 * tokens are alike, so they are one stack with a count, and the top one is what is lifted.
 *
 * Dragging is pointer-based rather than HTML5 drag-and-drop, so it works under touch and so the
 * token can follow the cursor. **A press that does not move is a lift**, left in the air for a
 * second click to place, on a slot or on the token that fills it — the accessible path, and the one
 * the tests drive. Escape puts it down.
 *
 * The screen renders exactly the moves it was offered and invents nothing: a slot is a legal
 * target only if an action exists for it.
 */

import { arrangePlaces, citiesInReserve, contentsOf } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState } from '@arcs/engine'
import { useEffect, useRef, useState } from 'react'

import { named, playerName } from '../names.js'
import { CITIES_PER_FACTION, groupSlots, slotRow } from '../slots.js'
import type { SlotInfo } from '../slots.js'
import { store } from '../store.js'
import { useModalDrag } from '../modal-drag.js'
import { colorOf, coveredTip, figureArt } from '../theme.js'
import { asset } from '../assets.js'
import { tokenArt } from '../golems.js'
import type { TokenArt } from '../golems.js'
import { touchWords } from '../touch-words.js'
import { TAP_SLOP } from './map-touch.js'


type PointerDown = Pick<PointerEvent, 'clientX' | 'clientY'>

interface Move {
  action: Action
  token: string
  to: string
  /** Set when landing here throws the occupant away. */
  eject: string | undefined
  /** Set when the two tokens change places. */
  swap: string | undefined
}

export function SlotBoard({ state, cont }: { state: GameState; cont: Continue }): JSX.Element | null {
  /** The token in the air, if any, and where the pointer has dragged it — null until it moves. */
  const drag = useModalDrag()
  const [held, setHeld] = useState<string | null>(null)
  const [at, setAt] = useState<{ x: number; y: number } | null>(null)
  // Pointer handlers are bound to the window and must read the current lift without re-binding.
  const heldRef = useRef<string | null>(null)
  /** Where the button went down, while it is. Only then is movement a drag. */
  const downRef = useRef<{ x: number; y: number } | null>(null)
  const movedRef = useRef(false)
  /** What was already in the air when a token was pressed. */
  const overRef = useRef<string | null>(null)

  const asked = cont.kind === 'ask' ? cont.actions : []
  const moves: Move[] = asked
    .filter((a) => a.type === 'resources/arrange-move')
    .map((a) => ({
      action: a,
      token: String(a['token']),
      to: String(a['to']),
      eject: a['eject'] === undefined ? undefined : String(a['eject']),
      swap: a['swap'] === undefined ? undefined : String(a['swap']),
    }))
  const discards = asked.filter((a) => a.type === 'resources/arrange-discard')
  const done = asked.find((a) => a.type === 'resources/arrange-done')
  // Done alone is asked after the last move a step allows (`ARRANGE_MOVE_CAP`), and nothing else
  // draws it.
  const open = moves.length > 0 || discards.length > 0 || done !== undefined

  const moveFor = (token: string, to: string): Move | undefined =>
    moves.find((m) => m.token === token && m.to === to)
  const discardFor = (token: string): Action | undefined =>
    discards.find((a) => String(a['token']) === token)

  /** Put `token` down on `drop`, if the engine offered that. Clears the lift either way. */
  function release(token: string, drop: string): void {
    put(null)
    if (drop === 'discard') {
      const d = discardFor(token)
      if (d !== undefined) store.apply(d)
      return
    }
    const m = moveFor(token, drop)
    if (m !== undefined) store.apply(m.action)
  }

  /** A press on a token lifts it, so that it can be dragged from there. */
  function lift(token: string, e: PointerDown): void {
    const over = heldRef.current
    put(token)
    downRef.current = { x: e.clientX, y: e.clientY }
    overRef.current = over === token ? null : over
  }

  function put(token: string | null): void {
    heldRef.current = token
    overRef.current = null
    movedRef.current = false
    downRef.current = null
    setHeld(token)
    setAt(null)
  }

  /*
   * Follow the pointer, and drop on release — but only if the pointer moved **while the button was
   * down**. That qualifier is the whole difference between the two ways of using this screen: a
   * press that goes nowhere is a *lift*, and waits for a second click to place it. Without it,
   * moving the mouse after a click-lift armed the next click to drop the token wherever the cursor
   * happened to be, which quietly discarded resources.
   *
   * A token fills its slot, so a press on one while another is in the air is that second click, and
   * lands the other there. It goes by the release and not by `click`, which Safari on a phone does
   * not send for the second of two quick taps.
   */
  useEffect(() => {
    const onMove = (e: PointerEvent): void => {
      const from = downRef.current
      if (heldRef.current === null || from === null) return
      if (!movedRef.current && Math.hypot(e.clientX - from.x, e.clientY - from.y) < TAP_SLOP) return
      movedRef.current = true
      setAt({ x: e.clientX, y: e.clientY })
    }
    const onUp = (e: PointerEvent): void => {
      const dragged = downRef.current !== null && movedRef.current
      const token = dragged ? heldRef.current : overRef.current
      downRef.current = null
      overRef.current = null
      if (token === null) return
      const target = document
        .elementsFromPoint(e.clientX, e.clientY)
        .find((el): el is HTMLElement => el instanceof HTMLElement && el.dataset['drop'] !== undefined)
      const drop = target?.dataset['drop']
      if (dragged && drop === undefined) put(null)
      else if (drop !== undefined && (dragged || moveFor(token, drop) !== undefined)) release(token, drop)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') put(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey)
    }
  })

  // A token left in the air when the step resolves would carry into the next one.
  useEffect(() => {
    if (!open && heldRef.current !== null) put(null)
  }, [open])

  if (!open || cont.kind !== 'ask') return null

  const faction = cont.faction
  /*
   * The **whole** row, not just the slots the engine offered — the covered ones are why you have
   * so few, and hiding them makes the board a mystery. Read from state through the same helper the
   * player board uses, so the two cannot disagree about which city covers what.
   */
  const row = slotRow(state, faction)
  const built = CITIES_PER_FACTION - citiesInReserve(state, faction)
  const city = figureArt(faction, 'city')
  /** Tokens waiting to land: offered a move but sitting in no slot. */
  const inSlots = new Set(row.map((s) => s.token).filter((t): t is string => t !== undefined))
  // Campaign: the cards that hold resources beside the row, and the token each offers to lift.
  const places = arrangePlaces(state, faction).map((p) => {
    const tokens = contentsOf(state.resources, p.at)
    return { ...p, tokens, top: tokens.find((t) => moves.some((m) => m.token === t)) ?? tokens[0] }
  })
  const inPlaces = new Set(places.flatMap((p) => p.tokens))
  const arrivals = [...new Set(moves.map((m) => m.token))].filter((t) => !inSlots.has(t) && !inPlaces.has(t))

  const legal = (slot: string): boolean => held !== null && moveFor(held, slot) !== undefined

  return (
    <div
      className={`da-backdrop${drag.dragged ? ' aside' : ''}`}
      onClick={() => put(null)}
      role="presentation"
    >
      <div
        ref={drag.ref}
        className={`da-modal sb-modal${places.length > 0 ? ' placed' : ''}`}
        style={drag.style}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="da-head" {...drag.handle}>
          <span className="da-title">Resource slots</span>
          <span className="da-prompt" style={{ color: colorOf(faction as FactionId) }}>
            {cont.prompt ?? playerName(faction)}
          </span>
        </div>

        {arrivals.length > 0 ? (
          <section className="sb-tray">
            <h3 className="da-force-head">Arriving — no room for it as things stand</h3>
            <div className="sb-tokens" data-drop="arrivals">
              {arrivals.map((t) => (
                <Token key={t} token={t} art={tokenArt(state, t)} held={held === t} onDown={(e) => lift(t, e)} />
              ))}
            </div>
          </section>
        ) : null}

        <section className="sb-row">
          <div className="sb-slots">
            {groupSlots(row).map((group, gi) => (
              <div
                key={gi}
                className={`sb-group${group.locked ? ' locked' : ''}`}
                title={
                  group.locked
                    ? coveredTip(
                        faction,
                        group.needs - built,
                        group.items.length > 1 ? `open these ${group.items.length} slots` : 'open this slot',
                      )
                    : undefined
                }
              >
                {group.items.map((slot) => (
                  <Slot
                    key={slot.id}
                    slot={slot}
                    move={held === null ? undefined : moveFor(held, slot.id)}
                    legal={legal(slot.id)}
                    heldToken={held}
                    art={(t) => tokenArt(state, t)}
                    onDrop={() => {
                      if (held !== null) release(held, slot.id)
                    }}
                    onLift={lift}
                  />
                ))}
                {group.locked && city !== null ? (
                  <img className="sb-city" src={city} alt={named(`${faction} city`)} />
                ) : null}
              </div>
            ))}

            {/* Campaign: a card that holds resources beside the row, any number of them. */}
            {places.map((p) => (
              <div
                key={p.at}
                className={`sb-slot sb-place${legal(p.at) ? ' legal' : ''}`}
                data-drop={p.at}
                onClick={() => {
                  if (held !== null) release(held, p.at)
                }}
                title={`${p.name} — holds any number of ${p.accepts.join(' and ')}, ${p.keys} keys each to raid`}
              >
                <img className="sb-keys" src={asset(`game-assets/icon/keys-${p.keys}.webp`)} alt={`${p.keys} keys`} />
                <div className="sb-well">
                  {p.top === undefined ? null : (
                    <Token
                      token={p.top}
                      art={tokenArt(state, p.top)}
                      held={held === p.top}
                      onDown={(e) => lift(p.top!, e)}
                    />
                  )}
                  {p.tokens.length > 1 ? <span className="sb-count">×{p.tokens.length}</span> : null}
                </div>
                <span className="sb-bin-label">{p.name}</span>
              </div>
            ))}

            {/* Hard right, away from the row: dropping here is losing the resource, not moving it.
                Only for a player with more than they can hold, who has to lose one. */}
            {discards.length === 0 ? null : (
              <div
                className={`sb-bin${held !== null && discardFor(held) !== undefined ? ' legal' : ''}`}
                data-drop="discard"
                onClick={() => {
                  if (held !== null) release(held, 'discard')
                }}
                title="Return this resource to the supply"
              >
                <div className="sb-well bin" />
                <span className="sb-bin-label">Return to supply</span>
              </div>
            )}
          </div>
        </section>

        <div className="da-actions">
          <button
            className="sb-done"
            disabled={done === undefined}
            onClick={() => {
              if (done !== undefined) store.apply(done)
            }}
          >
            {done === undefined ? 'Make room first' : 'Done'}
          </button>
        </div>

        <p className="da-note">
          {touchWords('Drag a resource to re-arrange, or click it and then a slot.')}{' '}
          {arrivals.length > 0 ? 'What an arriving resource lands on is discarded.' : 'A full slot swaps with it.'}
        </p>
      </div>

      {at !== null && held !== null ? (
        <img className="sb-ghost" src={tokenArt(state, held).src} alt="" style={{ left: at.x, top: at.y }} />
      ) : null}
    </div>
  )
}

/**
 * One slot: its printed raid cost above, its well below, and — when a city still covers it — the
 * city token drawn over the group by the caller.
 *
 * A covered slot is not a drop target and takes no pointer events; it is here to show *why* the
 * row is as short as it is.
 */
function Slot({
  slot,
  move,
  legal,
  heldToken,
  art,
  onDrop,
  onLift,
}: {
  slot: SlotInfo
  move: Move | undefined
  legal: boolean
  heldToken: string | null
  art: (token: string) => TokenArt
  onDrop: () => void
  onLift: (token: string, e: PointerDown) => void
}): JSX.Element {
  return (
    <div
      className={
        'sb-slot' +
        (slot.locked ? ' locked' : '') +
        (legal ? ' legal' : '') +
        (move?.eject !== undefined ? ' ejects' : '') +
        (move?.swap !== undefined ? ' swaps' : '')
      }
      data-drop={slot.locked ? undefined : slot.id}
      onClick={slot.locked ? undefined : onDrop}
      title={
        slot.locked
          ? undefined // the group carries the explanation
          : move?.eject !== undefined
            ? `Land here — the ${art(move.eject).label} is discarded`
            : move?.swap !== undefined
              ? `Swap with the ${art(move.swap).label}`
              : `Costs ${slot.keys} keys to raid`
      }
    >
      <img
        className="sb-keys"
        src={asset(`game-assets/icon/keys-${slot.keys}.webp`)}
        alt={`${slot.keys} keys`}
      />
      <div className="sb-well">
        {slot.token === undefined ? null : (
          <Token
            token={slot.token}
            art={art(slot.token)}
            held={heldToken === slot.token}
            onDown={(e) => onLift(slot.token!, e)}
          />
        )}
      </div>
    </div>
  )
}

function Token({
  token,
  art,
  held,
  onDown,
}: {
  token: string
  art: TokenArt
  held: boolean
  onDown: (e: PointerDown) => void
}): JSX.Element {
  return (
    <img
      className={`sb-token${held ? ' held' : ''}`}
      data-token={token}
      src={art.src}
      alt={art.label}
      title={art.label}
      draggable={false}
      onPointerDown={(e) => {
        e.stopPropagation()
        onDown(e)
      }}
      // Kept off the slot beneath, so lifting a token never counts as clicking its slot.
      onClick={(e) => e.stopPropagation()}
    />
  )
}
