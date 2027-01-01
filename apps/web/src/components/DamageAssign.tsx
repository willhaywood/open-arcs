/**
 * Battle resolution, as a modal: the dice, then both fleets laid out side by side to take the
 * damage.
 *
 * Assigning hits by hunting for pulsing rings on the map made you read the board twice — once to
 * find the pieces, once to work out which were still legal targets. Here the whole engagement is
 * on one surface: your force above, theirs below, every piece a sprite. A click damages a fresh
 * piece, a second click destroys it, which is exactly the engine's health model.
 *
 * Two things this gets right that the map could not:
 *
 *  - **Destroyed pieces stay put.** A destroyed figure leaves the system, so reading live state
 *    alone would drop it and the row would reflow under the cursor. The roster is the pieces in
 *    the system *plus* everything this battle has already hit, recovered from the journal — so
 *    it is derived, not snapshotted, and stays right through undo, remount and loading a save
 *    mid-assignment. Destroyed pieces render as the colourless `*-empty` silhouette in place.
 *  - **Undo.** Every hit is a journalled action, so stepping back is just replaying the journal
 *    minus the trailing hits. "Start over" returns to the moment after the roll.
 *
 * Legality is never decided here: a piece is clickable exactly when the engine is offering a
 * `battle/hit` for it, which is what keeps the phase order (own ships → enemy ships → enemy
 * buildings) and the Cities-only-when-buildings-are-hit rule honest.
 *
 * In the campaign a Flagship stands in its player's force, and its board is drawn under them: the
 * pieces on it take hits too, and are clicked there. The holder of Judge's Chosen may attack with
 * the Judge's ships and Flagship, which then stand in their force, with their own or without. The
 * ships on Warden's Levy are in no system, and take the hits on its holder's attack before any
 * other: they are a row of their own under the attacker's force.
 */

import { BUNKER_TOUGHNESS, attackingFlagships, onWardensLevy, seatsOnMap } from '@arcs/campaign'
import { Location, RAILGUN_ARRAYS, WARDENS_LEVY, battleFleet, contentsOf, hasLore, isFaction, parseFigureId } from '@arcs/engine'
import type { Action, ColorId, FactionId, GameState } from '@arcs/engine'

import { rolledAt } from '../dice-throw.js'
import { isYours } from '../multiplayer/seat.js'
import { named, playerName } from '../names.js'
import { store } from '../store.js'
import { SEAT_ART, colorOf, figureArt, piecesName } from '../theme.js'
import { useRoll } from './Dice3D.js'
import { FlagshipPanel, flagshipOn } from './FlagshipPanel.js'
import { CardPill } from './LeaderCardReader.js'
import { asset } from '../assets.js'

/** The battle context the hit/finish actions carry. */
interface Ctx {
  faction: string
  system: string
  enemy: string
  self: number
  ships: number
  buildings: number
  keys: number
  intercepted?: number
  /** Set for the Railgun Arrays volley, which lands its hit *before* any dice are collected. */
  railgun?: boolean
}

interface RosterPiece {
  id: string
  color: string
  piece: string
}

/** Piece -> art basename, matching the board. */
const PIECE_ART: Record<string, string> = {
  Ship: 'ship',
  City: 'city',
  Starport: 'starport',
  Agent: 'agent',
  Blight: 'blight',
  Flagship: 'flagship',
  Banner: 'banner',
  Bunker: 'bunker',
}

/**
 * The colourless silhouette left behind when a piece is destroyed. These are the same
 * empty-slot assets the board uses for unbuilt building slots.
 */
const EMPTY_ART: Record<string, string> = {
  Ship: 'ship-empty',
  City: 'building-empty',
  Starport: 'building-empty',
  Agent: 'agent-empty',
  Blight: 'blight-empty',
  Banner: 'banner-empty',
  // A round token of the same size, with no silhouette of its own.
  Bunker: 'banner-empty',
}

/** Ships first, then a Flagship, then buildings and the tokens hit with them, then the rest. */
const ORDER: Record<string, number> = { Ship: 0, Flagship: 1, Starport: 2, City: 3, Banner: 4, Bunker: 4, Agent: 5 }

/**
 * The hits placed so far in this battle — the trailing run of journalled `battle/hit` actions,
 * newest last. Their targets are how destroyed pieces are recovered for the roster: the figure
 * has left the system by then, but the action that killed it names it.
 */
function hitsThisBattle(journal: readonly string[]): PlacedHit[] {
  const placed: PlacedHit[] = []
  for (let i = journal.length - 1; i >= 0; i--) {
    const entry = journal[i]!
    if (!entry.startsWith('battle/hit(')) break
    const target = /target="([^"]+)"/.exec(entry)
    // The hit's own phase, not the context's fields: it is the last `phase=` in the entry.
    const phase = /,phase="([^"]+)"/.exec(entry)
    if (target !== null) placed.unshift({ target: target[1]!, self: phase?.[1] === 'self' })
  }
  return placed
}

/** A hit already placed this battle: what it landed on, and whether it was the attacker's own. */
interface PlacedHit {
  target: string
  self: boolean
}

/** Whether a piece stands on a Flagship board now, which is where it is drawn and clicked. */
const onFlagshipBoard = (state: GameState, id: string): boolean => state.figures.at.get(id)?.startsWith('flagship:') === true

/**
 * Everything fighting on one side of this battle: still in the system, or already hit in it.
 *
 * A side is its color's pieces and whatever else fights in its fleet — in the campaign, the
 * Imperial ships beside a regent — so the roster asks the engine for the fleet instead of
 * filtering by color. A piece already destroyed has left the system and the fleet with it; the
 * hit that killed it says which side it stood on, the attacker's own for a self-hit. An attacker's
 * own ships that are not in the fleet stay out of the battle, and out of the roster.
 *
 * A piece hit on a Flagship board and still there is left to the board, and so is a ship on
 * Warden's Levy to its row. One destroyed there is listed like any other piece destroyed, as it has
 * gone.
 */
function rosterFor(
  state: GameState,
  system: string,
  color: string,
  attacking: boolean,
  placed: readonly PlacedHit[],
): RosterPiece[] {
  const fleet = new Set(battleFleet(state, system, color as ColorId, attacking ? 'attacker' : 'defender'))
  const here = contentsOf(state.figures, Location.system(system)).filter((id) => {
    if (fleet.has(id)) return true
    const f = parseFigureId(id)
    // The Pacifist's Witnesses and the Pathfinder's Pilgrims cannot be harmed, so they take no part
    // (`pacifist.ts`, `pilgrims.ts`).
    return f.color === color && f.piece !== 'Witness' && f.piece !== 'Pilgrim' && !(attacking && f.piece === 'Ship')
  })
  const levied = onWardensLevy(state)
  const hit = placed
    .filter((p) => p.self === attacking && !onFlagshipBoard(state, p.target) && !levied.includes(p.target))
    .map((p) => p.target)
  return [...new Set([...here, ...hit])]
    .map((id) => ({ id, ...parseFigureId(id) }))
    .map((f) => ({ id: f.id, color: f.color, piece: f.piece }))
    .sort((a, b) => (ORDER[a.piece] ?? 9) - (ORDER[b.piece] ?? 9) || a.id.localeCompare(b.id))
}

/** The ships on Warden's Levy, hit first, under the force of its holder while they attack. */
function LeviedShips({
  state,
  faction,
  hits = new Map(),
}: {
  state: GameState
  faction: string
  hits?: ReadonlyMap<string, Action>
}): JSX.Element | null {
  const ships = onWardensLevy(state)
  if (ships.length === 0 || !hasLore(state, faction as FactionId, WARDENS_LEVY)) return null
  return (
    <Force
      label="On Warden's Levy, hit first"
      color={faction}
      pieces={ships.map((id) => ({ id, ...parseFigureId(id) }))}
      onBoard={new Set(ships)}
      damaged={state.damaged}
      byTarget={hits}
      active
    />
  )
}

/** The boards of the Flagships attacking, the attacker's own and the Judge's (`chosen.ts`). */
function AttackingFlagships({
  state,
  system,
  faction,
  hits,
}: {
  state: GameState
  system: string
  faction: string
  hits?: ReadonlyMap<string, Action>
}): JSX.Element {
  return (
    <>
      {attackingFlagships(state, faction as FactionId, system).map((color) => (
        <FlagshipInBattle key={color} state={state} system={system} color={color} {...(hits === undefined ? {} : { hits })} />
      ))}
    </>
  )
}

/** The Flagship board of the side that has its Flagship in this battle, taking the hits offered on it. */
function FlagshipInBattle({
  state,
  system,
  color,
  hits,
}: {
  state: GameState
  system: string
  color: string
  hits?: ReadonlyMap<string, Action>
}): JSX.Element | null {
  const faction = color as ColorId
  if (!isFaction(faction)) return null
  const flagship = flagshipOn(state, faction)
  if (flagship?.system !== system) return null
  return <FlagshipPanel flagship={flagship} faction={faction} picks={hits === undefined ? undefined : { hits }} />
}

/** The attacker's side: `yours` to the player attacking, and by its player to one who is watching. */
const attackingForce = (faction: string, yours: string): string =>
  isYours(faction, store.seatView()) ? yours : piecesName(faction, 'force')

/** What the hits waiting may be placed on, by what is offered: pieces in the system, on a Flagship board, or both. */
function assignPrompt(state: GameState, ctx: Ctx, hits: readonly Action[]): string | undefined {
  const phase = hits[0]?.['phase'] as 'self' | 'ships' | 'buildings' | undefined
  const onBoards = hits.filter((a) => onFlagshipBoard(state, String(a['target'])))
  const boarded = onBoards.length
  // The holder of Judge's Chosen may have the Judge's Flagship attacking, beside their own or not.
  const owners = [...new Set(onBoards.map((a) => parseFigureId(String(a['target'])).color))]
  const board =
    owners.length > 1
      ? 'a Flagship board'
      : owners[0] === ctx.faction && isYours(ctx.faction, store.seatView())
        ? 'your Flagship board'
        : `${playerName(owners[0] ?? '')}'s Flagship board`
  const some = (n: number, one: string): string => `Assign ${n} ${one}${n === 1 ? '' : 's'}`
  switch (phase) {
    case undefined:
      return undefined
    case 'self':
      if (hits.some((a) => onWardensLevy(state).includes(String(a['target'])))) {
        return `${some(ctx.self, 'self-hit')} — the ships on Warden's Levy are hit first`
      }
      return `${some(ctx.self, 'self-hit')} — pick ${
        boarded === 0 ? `ships from ${attackingForce(ctx.faction, 'your force')}` : boarded < hits.length ? `ships, or pieces on ${board}` : `pieces on ${board}`
      }`
    case 'ships':
      return `${some(ctx.ships, 'hit')} to ${piecesName(ctx.enemy, 'ships')}`
    case 'buildings':
      return `${some(ctx.buildings, 'hit')} to ${
        boarded === 0
          ? piecesName(ctx.enemy, 'buildings')
          : boarded < hits.length
            ? `${piecesName(ctx.enemy, 'buildings')}, here or on the Flagship board`
            : `${playerName(ctx.enemy)}'s Flagship board`
      }`
  }
}

export function DamageAssign({
  state,
  ctx,
  hits,
  done,
  lastRoll,
}: {
  state: GameState
  ctx: Ctx
  hits: readonly Action[]
  done: Action | undefined
  lastRoll: GameState['lastRoll']
}): JSX.Element {
  const placed = hitsThisBattle(state.journal)
  /*
   * Where this battle's roll sits in the journal — it is the entry just before the run of hits.
   * Used to tell one roll from another with the same faces, so undoing back in does not replay
   * the throw while a genuinely new roll still does. Stable while hits are placed and undone,
   * since journal and hit count move together. After a reroll it is the reroll, and only the dice
   * that went back in the cup are thrown.
   */
  const rollAt = state.journal.length - placed.length - 1
  /*
   * `lastRoll` is absent for the Railgun Arrays volley — it strikes before the attacker collects
   * dice, so there is no roll to show and `rollAt` points at the `battle/target` entry instead.
   * `useRoll` renders nothing and reports settled immediately in that case, so the assignment is
   * usable rather than waiting on a throw that will never come.
   */
  const { rolling, landed, row } = useRoll(lastRoll, rolledAt(state.journal, rollAt, lastRoll?.dice.length ?? 0))
  const mine = rosterFor(state, ctx.system, ctx.faction, true, placed)
  const theirs = rosterFor(state, ctx.system, ctx.enemy, false, placed)

  const onBoard = new Set(contentsOf(state.figures, Location.system(ctx.system)))
  const seats = seatsOnMap(state).map((seat) => seat.city)
  const byTarget = new Map(hits.map((a) => [a['target'] as string, a]))
  const phase = hits[0]?.['phase'] as 'self' | 'ships' | 'buildings' | undefined

  const assigned = placed.length
  /*
   * Step back one journalled action, whatever it happens to be.
   *
   * This used to be disabled until a hit had been placed, which made the moment right after a
   * roll a dead end: nothing to undo here, and the modal's own backdrop covers the toolbar's
   * Undo. With nothing placed the previous entry is the roll itself, so undoing walks back out
   * of the battle to the dice — which is what "keep going back" has to mean.
   *
   * In a joined game the dice lock the roll (docs/17 section 7a), so the walk stops at the first
   * hit placed, and each step waits for the server before the next is sent.
   */
  const undoLast = (): void => void store.undo()
  const startOver = async (): Promise<void> => {
    for (let i = 0; i < assigned; i++) await store.undo()
  }

  const prompt =
    assignPrompt(state, ctx, hits) ??
    (assigned > 0
      ? 'Damage assigned — confirm, or start over'
      : ctx.buildings > 0 && theirs.some((p) => p.piece === 'Bunker')
        ? `No effect — it takes ${BUNKER_TOUGHNESS} hits to harm a Bunker`
        : 'No effect — the dice came up empty')

  return (
    <>
      {row}

      {!rolling ? (
        <>
          <div className={`bt-tally da-tally${landed ? ' landed' : ''}`}>
            {chip('Self', ctx.self)}
            {chip('Ships', ctx.ships)}
            {chip('Buildings', ctx.buildings)}
            {chip('Keys', ctx.keys)}
          </div>
          {ctx.railgun === true ? (
            /*
             * The card itself, not a sentence about it. A player told "Railgun Arrays struck
             * first" mid-battle has no way to check what that means without leaving the battle,
             * and the pill is already how a held card is opened everywhere else.
             */
            <div className="da-note da-note-card">
              <CardPill id={RAILGUN_ARRAYS} kind="lore" owner={ctx.enemy as FactionId} />
              <span>{playerName(ctx.enemy)} strikes first, before you collect any dice.</span>
            </div>
          ) : null}
          {(ctx.intercepted ?? 0) > 0 ? (
            <div className="da-note">
              Intercepted — {ctx.intercepted} of those self-hits are {playerName(ctx.enemy)} striking back.
            </div>
          ) : null}

          <div className={`da-prompt${phase === 'self' ? ' warn' : ''}`}>{prompt}</div>

          <Force
            label={attackingForce(ctx.faction, 'Your force')}
            color={ctx.faction}
            pieces={mine}
            onBoard={onBoard}
            damaged={state.damaged}
            seats={seats}
            byTarget={byTarget}
            active={phase === 'self'}
          >
            <AttackingFlagships state={state} system={ctx.system} faction={ctx.faction} hits={byTarget} />
            <LeviedShips state={state} faction={ctx.faction} hits={byTarget} />
          </Force>
          <Force
            label={piecesName(ctx.enemy, 'force')}
            color={ctx.enemy}
            pieces={theirs}
            onBoard={onBoard}
            damaged={state.damaged}
            seats={seats}
            byTarget={byTarget}
            active={phase === 'ships' || phase === 'buildings'}
          >
            <FlagshipInBattle state={state} system={ctx.system} color={ctx.enemy} hits={byTarget} />
          </Force>

          <div className="da-actions">
            <button className="da-ghost" onClick={undoLast} disabled={!store.canUndo()} title={store.undoBlocked()}>
              {assigned > 0 ? 'Undo last' : 'Undo roll'}
            </button>
            <button
              className="da-ghost"
              onClick={() => void startOver()}
              disabled={assigned === 0 || !store.canUndo()}
              title={store.undoBlocked()}
            >
              Start over
            </button>
            <span className="da-spacer" />
            {done !== undefined ? (
              <button className="da-confirm" onClick={() => store.apply(done)}>
                Confirm
              </button>
            ) : (
              <span className="da-remaining">
                {ctx.self + ctx.ships + ctx.buildings} left to place
              </span>
            )}
          </div>
        </>
      ) : null}
    </>
  )
}

/**
 * Both fleets, shown without any pending hits — the context the gather step needs, since the
 * dice you may roll are capped by the ships you have here and Raid dice need enemy buildings. A
 * Flagship here brings its board, whose fresh starports are its dice.
 */
export function Forces({
  state,
  system,
  faction,
  enemy,
}: {
  state: GameState
  system: string
  faction: string
  enemy: string
}): JSX.Element {
  const onBoard = new Set(contentsOf(state.figures, Location.system(system)))
  const none = new Map<string, Action>()
  const seats = seatsOnMap(state).map((seat) => seat.city)
  return (
    <>
      <Force
        label={attackingForce(faction, 'Your force')}
        color={faction}
        pieces={rosterFor(state, system, faction, true, [])}
        onBoard={onBoard}
        damaged={state.damaged}
        seats={seats}
        byTarget={none}
        active
      >
        <AttackingFlagships state={state} system={system} faction={faction} />
        <LeviedShips state={state} faction={faction} />
      </Force>
      <Force
        label={piecesName(enemy, 'force')}
        color={enemy}
        pieces={rosterFor(state, system, enemy, false, [])}
        onBoard={onBoard}
        damaged={state.damaged}
        seats={seats}
        byTarget={none}
        active
      >
        <FlagshipInBattle state={state} system={system} color={enemy} />
      </Force>
    </>
  )
}

function chip(label: string, n: number): JSX.Element | null {
  if (n <= 0) return null
  return (
    <span className="bt-chip">
      {label}: <strong>{n}</strong>
    </span>
  )
}

function Force({
  label,
  color,
  pieces,
  onBoard,
  damaged,
  byTarget,
  active,
  seats = [],
  children,
}: {
  label: string
  color: string
  pieces: readonly RosterPiece[]
  onBoard: ReadonlySet<string>
  damaged: readonly string[]
  byTarget: ReadonlyMap<string, Action>
  /** Whether this side is the one currently taking hits — dims the other. */
  active: boolean
  /** Campaign: the cities with a Seat above them. */
  seats?: readonly string[]
  /** Its Flagship board, under the pieces. */
  children?: React.ReactNode
}): JSX.Element {
  return (
    <div className={`da-force${active ? ' active' : ''}`}>
      <div className="da-force-head" style={{ borderColor: colorOf(color) }}>
        {label}
      </div>
      <div className="da-row">
        {pieces.length === 0 ? (
          <span className="da-empty-note">nothing here</span>
        ) : (
          pieces.map((p) => (
            <PieceCell
              key={p.id}
              piece={p}
              status={!onBoard.has(p.id) ? 'destroyed' : damaged.includes(p.id) ? 'damaged' : 'fresh'}
              seat={seats.includes(p.id)}
              action={byTarget.get(p.id)}
            />
          ))
        )}
      </div>
      {children}
    </div>
  )
}

function PieceCell({
  piece,
  status,
  seat,
  action,
}: {
  piece: RosterPiece
  status: 'fresh' | 'damaged' | 'destroyed'
  /** Campaign: a city with a Seat above it. */
  seat: boolean
  action: Action | undefined
}): JSX.Element {
  const art =
    status === 'destroyed'
      ? asset(`game-assets/figure/${EMPTY_ART[piece.piece] ?? 'ship-empty'}.webp`)
      : figureArt(piece.color, seat ? SEAT_ART : (PIECE_ART[piece.piece] ?? 'ship'), status === 'damaged')

  const selectable = action !== undefined
  const name = `${named(`${piece.color} ${piece.piece}`)}${seat ? ' with a Seat' : ''}`
  const tough = piece.piece === 'Bunker' ? ` (${BUNKER_TOUGHNESS} hits)` : ''
  const title = selectable ? `${status === 'damaged' ? 'Destroy' : 'Damage'} ${name}${tough}` : `${name} — ${status}`

  return (
    <button
      className={`da-piece ${status}${selectable ? ' selectable' : ''} ${piece.piece.toLowerCase()}`}
      title={title}
      disabled={!selectable}
      onClick={() => action && store.apply(action)}
    >
      <img src={art ?? undefined} alt={title} />
      {status === 'damaged' ? <span className="da-badge dmg">damaged</span> : null}
      {status === 'destroyed' ? <span className="da-badge gone">destroyed</span> : null}
      {tough !== '' && selectable ? <span className="da-badge cost">{BUNKER_TOUGHNESS} hits</span> : null}
    </button>
  )
}
