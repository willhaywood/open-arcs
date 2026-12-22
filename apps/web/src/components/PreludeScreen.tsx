/**
 * The Prelude: spend resources, before your pips.
 *
 * **A tray, not a modal.** It sits across the bottom of the map column, over the hand — you have
 * already played your card, so the fan is spent for the turn — and leaves the map, the court and
 * your own player board in view. Spending here is a decision you make *looking at the board*:
 * whether a Fuel is worth a Move depends on where your ships are.
 *
 * That is why it is a sibling of `.hand-row` rather than a child: the hand row clips its children
 * to hide the fan's overhang. The tray fits the row's fixed height, so the map does not resize when
 * it opens.
 *
 * **One tile per thing you hold**, in one row: a resource type, a Guild or lore card, a Golem. What
 * a thing can do is in the panel its tile opens, above the tray. Each choice used to be a button in
 * the tray itself, and Silver Tongues alone has one for everything it could steal, so a single card
 * was enough to make the tray scroll. What goes on which tile is `prelude-tiles.ts`.
 *
 * A tile always opens its panel, and never acts by itself, so the card can be read before it is
 * discarded and no token is spent by a stray click.
 *
 * The Prelude is a loop in the engine — every spend returns to this menu — so the screen simply
 * re-renders against whatever it is offered next, and closes when the menu is gone.
 */

import type { Action, Continue, FactionId, GameState } from '@arcs/engine'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'

import { playerName } from '../names.js'
import { byNote, preludeTiles } from '../prelude-tiles.js'
import type { PreludeChoice, PreludeTile } from '../prelude-tiles.js'
import { store } from '../store.js'
import { colorOf } from '../theme.js'
import { CardZoom } from './CardZoom.js'

/** What the panel leaves clear above it: the header, and its own gap over the tray. */
const CLEAR = 56

export function PreludeScreen({
  state,
  cont,
}: {
  state: GameState
  cont: Continue
}): JSX.Element | null {
  const [openKey, setOpenKey] = useState<string | null>(null)
  const [reading, setReading] = useState<string | null>(null)
  const tray = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)

  // The panel closes on a click anywhere outside the tray, or on Escape. Not while its card is
  // being read: then both are the reader's.
  useEffect(() => {
    if (openKey === null || reading !== null) return
    const onDown = (e: PointerEvent): void => {
      if (tray.current?.contains(e.target as Node) !== true) setOpenKey(null)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpenKey(null)
    }
    document.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [openKey, reading])

  // Over its tile, and inside the tray's width and the window's height.
  useLayoutEffect(() => {
    const place = (): void => {
      const tile = tray.current?.querySelector('.pr-tile.open')
      if (tray.current === null || panel.current === null || tile == null) return
      const band = tray.current.getBoundingClientRect()
      const at = tile.getBoundingClientRect()
      panel.current.style.setProperty('--room', `${band.top - CLEAR}px`)
      const left = at.left + at.width / 2 - band.left - panel.current.offsetWidth / 2
      panel.current.style.left = `${Math.max(0, Math.min(left, band.width - panel.current.offsetWidth))}px`
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [openKey, cont])

  const asked = cont.kind === 'ask' ? cont.actions : []
  const done = asked.find((a) => a.type === 'turn/prelude-done')
  // `prelude-done` is the one action always present, so it alone identifies this menu.
  if (done === undefined || cont.kind !== 'ask') return null
  // Offered in games begun before the board opened on a gain (`ARRANGE_ON_GAIN_FROM`).
  const arrange = asked.find((a) => a.type === 'turn/prelude-arrange')

  const faction = cont.faction as FactionId
  const tiles = preludeTiles(state, faction, asked)
  const open = tiles.find((t) => t.key === openKey)
  const act = (a: Action): void => {
    setOpenKey(null)
    store.apply(a)
  }

  /*
   * One horizontal band: identity rail | tiles | the way on. The head used to be its own line
   * above the tiles, which pushed the tray past the fixed hand row and resized the map whenever
   * the Prelude opened. The sub-line ("spend resources before acting") is the rail's tooltip now.
   */
  return (
    <div className="pr-tray" ref={tray}>
      {open === undefined ? null : (
        <PreludePanel panelRef={panel} tile={open} onPick={act} onRead={setReading} />
      )}
      <div className="pr-inner">
        <div className="pr-head" title="Spend resources before acting">
          <span className="da-title">Prelude</span>
          <span className="pr-who" style={{ color: colorOf(faction) }}>
            {playerName(faction)}
          </span>
        </div>

        <div className="pr-tiles">
          {tiles.map((t) => (
            <Tile key={t.key} tile={t} open={t === open} onClick={() => setOpenKey(t === open ? null : t.key)} />
          ))}
        </div>

        <div className="pr-head-actions">
          {arrange === undefined ? null : (
            <button className="pr-arrange" onClick={() => act(arrange)}>
              Arrange slots
            </button>
          )}
          <button className="sb-done" onClick={() => act(done)}>
            {/* The count stays whole when a narrow screen breaks the line. */}
            {String(done['label']).replace(/(\d) (?=pip)/, '$1\u00a0')}
          </button>
        </div>
      </div>

      {reading !== null ? (
        <CardZoom state={state} cardId={reading} onClose={() => setReading(null)} />
      ) : null}
    </div>
  )
}

/** A thing held: its picture, its name, and for a resource what it buys now. */
function Tile({ tile, open, onClick }: { tile: PreludeTile; open: boolean; onClick: () => void }): JSX.Element {
  const [only] = tile.choices
  const cls = [
    'pr-tile',
    tile.look,
    tile.outraged ? 'outraged' : '',
    // Nothing to do with it but throw it away.
    tile.choices.every((c) => c.quiet) ? 'idle' : '',
    open ? 'open' : '',
  ]
  return (
    <button
      type="button"
      className={cls.filter(Boolean).join(' ')}
      onClick={onClick}
      aria-expanded={open}
      title={tile.choices.length === 1 ? only!.title : `${tile.name}: ${tile.choices.length} choices`}
    >
      <span className="pr-token">
        {tile.art === undefined ? null : <img className={tile.ring} src={tile.art} alt="" />}
        {tile.held > 1 ? <span className="pr-count">×{tile.held}</span> : null}
      </span>
      <span className="pr-name">{tile.name}</span>
      {tile.sub === undefined ? null : <span className="pr-sub">{tile.sub}</span>}
    </button>
  )
}

/** Columns enough to keep a long list low, and few enough to keep a short one off the map. */
const columns = (n: number): number => (n <= 2 ? n : n <= 4 ? 2 : 3)

/** What the open tile offers, with the card itself beside it when it is one. */
export function PreludePanel({
  tile,
  onPick,
  onRead,
  panelRef,
}: {
  tile: PreludeTile
  onPick: (action: Action) => void
  onRead: (card: string) => void
  panelRef?: RefObject<HTMLDivElement>
}): JSX.Element {
  const { card } = tile
  return (
    <div className="pr-panel" ref={panelRef} role="group" aria-label={tile.name}>
      {card === undefined ? null : (
        <button type="button" className="pr-panel-art" title={`Read ${tile.name}`} onClick={() => onRead(card)}>
          <img src={tile.art} alt="" />
          <span className="pr-panel-read" aria-hidden="true">
            ⌕
          </span>
        </button>
      )}
      <div className="pr-panel-side">
        <h3 className="pr-panel-name">{tile.name}</h3>
        {byNote(tile.choices).map(([note, choices]) => (
          <section key={note}>
            {note === '' ? null : <p className="pr-note">{note}</p>}
            <div className="pr-choices" style={{ gridTemplateColumns: `repeat(${columns(choices.length)}, auto)` }}>
              {choices.map((c, i) => (
                <Choice key={i} choice={c} onClick={() => onPick(c.action)} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function Choice({ choice, onClick }: { choice: PreludeChoice; onClick: () => void }): JSX.Element {
  const { art, label, quiet, title, under } = choice
  return (
    <button type="button" className={`pr-choice${quiet ? ' quiet' : ''}`} onClick={onClick} title={title}>
      {art === undefined ? null : <img className={art.card === true ? 'card' : undefined} src={art.src} alt="" />}
      <span>
        {label}
        {under === undefined ? null : (
          <small style={under.faction === undefined ? undefined : { color: colorOf(under.faction) }}>{under.text}</small>
        )}
      </span>
    </button>
  )
}
