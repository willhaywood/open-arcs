/**
 * Campaign: the kept Pirate's Rumor tokens (docs/30 section 7.4), as the printed ones: on the map,
 * face down or face up, and a look at them for a player who may have one.
 *
 * Which Rumors are True is the Pirate's secret, and each Rumor that of the Rivals with an agent on
 * it. Every client holds the whole state, so it is these components that keep it (`rumorShown`). In
 * a joined game a seat sees the faces it may, on the map, marked as seen by it alone. On one screen
 * the map shows only backs, and each player looks behind a cover, once the table says who has the
 * screen (`RumorLook`). While the Pirate places them, behind a cover of its own (`SecretCover`),
 * they see the ones they have placed.
 */

import { FOR_THE_HAVEN, agentsOnRumor, havenKnownTo, rumorSays, rumored, rumorsOf, rumorsPlaced, seesRumor } from '@arcs/campaign'
import type { Rumor, RumorFace } from '@arcs/campaign'
import { parseFigureId } from '@arcs/engine'
import type { Continue, FactionId, GameState } from '@arcs/engine'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { asset } from '../assets.js'
import type { SeatView } from '../multiplayer/seat.js'
import { playerName, systemName } from '../names.js'
import { colorOf } from '../theme.js'

const FACE_ART: Readonly<Record<RumorFace, string>> = {
  cluster: 'rumor-correct-cluster',
  symbol: 'rumor-correct-symbol',
  false: 'rumor-false-clue',
}

/**
 * A Rumor as one client sees it: `face` is undefined for a back, and `secret` where few see more.
 */
export interface RumorShown {
  readonly system: string
  readonly face: RumorFace | undefined
  readonly secret: boolean
  readonly title: string
}

/** The token's art: its face, or the back that all four share. */
export const rumorArt = (face: RumorFace | undefined): string =>
  asset(`game-assets/figure/${face === undefined ? 'rumor' : FACE_ART[face]}.webp`)

/** A Rumor as `viewer` sees it, or as the whole table does, for nobody in particular. */
export function rumorShown(state: GameState, rumor: Rumor, viewer: FactionId | undefined): RumorShown {
  const { system, face, up } = rumor
  const at = `The Rumor at ${systemName(system)}`
  if (up) return { system, face, secret: false, title: `${at}: ${rumorSays(rumor)}` }
  const seen = viewer !== undefined && seesRumor(state, viewer, rumor)
  return seen
    ? { system, face, secret: true, title: `${at}, face down. Only those who may look see this: ${rumorSays(rumor)}` }
    : { system, face: undefined, secret: false, title: `${at}, face down` }
}

/**
 * The Rumors on the map for a client, and for the Pirate who is placing them, those placed so far.
 */
export function rumorsShown(state: GameState, view: SeatView, cont?: Continue): readonly RumorShown[] {
  const pirate = rumored(state)
  const placing = rumorsOf(state)?.placing
  const asked = cont?.kind === 'ask' && cont.actions.some((a) => a.type === 'campaign/rumor-place')
  if (placing !== undefined && pirate !== undefined && asked && (view.kind === 'hotseat' || (view.kind === 'seat' && view.faction === pirate))) {
    return placing.map((r) => ({ ...rumorShown(state, r, pirate), title: `You placed it at ${systemName(r.system)}: ${rumorSays(r)}` }))
  }
  return rumorsPlaced(state).map((r) => rumorShown(state, r, view.kind === 'seat' ? view.faction : undefined))
}

/**
 * What the map's hover says of a system's Rumor, and whose agents are on it, who may look at it
 * too.
 */
export function rumorSeen(
  state: GameState,
  system: string,
  view: SeatView,
): { readonly says: string; readonly agents: readonly FactionId[] } | undefined {
  const rumor = rumorsPlaced(state).find((r) => r.system === system)
  if (rumor === undefined) return undefined
  const { face } = rumorShown(state, rumor, view.kind === 'seat' ? view.faction : undefined)
  return {
    says: face === undefined ? 'Face down' : `${rumorSays(rumor).replace(/^a /, '')}${rumor.up ? '' : ' (face down)'}`,
    agents: agentsOnRumor(state, rumor.system).map((id) => parseFigureId(id).color as FactionId),
  }
}

/**
 * The Haven, for a seat that knows it, in a joined game: the Pirate, or a Rival who may look at
 * both True Rumors. Undefined once Act III has ended and shown it to all.
 */
export function havenSecretFor(state: GameState, view: SeatView): string | undefined {
  if (view.kind !== 'seat' || rumorsOf(state)?.known !== undefined) return undefined
  return havenKnownTo(state, view.faction)
}

/** The players who may look at a Rumor that is face down, in seating order. */
export const lookers = (state: GameState): readonly FactionId[] =>
  rumorsOf(state)?.known !== undefined
    ? []
    : state.factions.filter((f) => rumorsPlaced(state).some((r) => !r.up && seesRumor(state, f, r)))

/**
 * What one player may see of the Rumors: each token with what it says, and the Haven if they know
 * it.
 */
export function RumorList({ state, viewer }: { state: GameState; viewer: FactionId }): JSX.Element {
  const at = havenKnownTo(state, viewer)
  return (
    <>
      <ul className="rumor-list">
        {rumorsPlaced(state).map((r) => {
          const { face } = rumorShown(state, r, viewer)
          return (
            <li key={r.system}>
              <img src={rumorArt(face)} alt="" />
              <span>
                <b>{systemName(r.system)}</b>
                {face === undefined ? 'You may not look at this one' : rumorSays(r).replace(/^a /, '')}
              </span>
            </li>
          )
        })}
      </ul>
      {at === undefined ? null : (
        <p className="rumor-haven">
          {rumored(state) === viewer ? 'Your Haven' : 'The Haven'} is <b>{systemName(at)}</b>
        </p>
      )}
    </>
  )
}

/**
 * On one screen: a button for a look at the Rumors, and the cover behind which each player has
 * theirs. What a bot may see is nobody's there to read, so the bots (`bots`) are not on its list.
 */
export function RumorLook({
  state,
  view,
  bots = [],
}: {
  state: GameState
  view: SeatView
  bots?: readonly FactionId[]
}): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [viewer, setViewer] = useState<FactionId | undefined>()
  const may = view.kind === 'hotseat' ? lookers(state).filter((f) => !bots.includes(f)) : []
  const none = may.length === 0
  // With nothing left to look at, a cover that was up goes, and does not come back by itself.
  useEffect(() => {
    if (none) {
      setOpen(false)
      setViewer(undefined)
    }
  }, [none])
  if (none) return null
  const close = (): void => {
    setOpen(false)
    setViewer(undefined)
  }
  return (
    <>
      <button className="portal-secret rumor-look" title="A look at the Rumors, for the Pirate and each player with an agent on one" onClick={() => setOpen(true)}>
        Rumors
      </button>
      {open
        ? createPortal(
            <div className="secret-cover opaque" role="dialog" aria-modal="true" aria-labelledby="rumor-look-title">
              <div className="secret-cover-panel">
                <h2 id="rumor-look-title" className="secret-cover-title">
                  Rumors
                </h2>
                {viewer === undefined ? (
                  <>
                    <p>Pass the screen to the player who wants to look. Everyone else looks away.</p>
                    {may.map((f) => (
                      <button key={f} className="secret-cover-go" onClick={() => setViewer(f)}>
                        I am {playerName(f)}: show mine
                      </button>
                    ))}
                    <button className="secret-cover-back" onClick={close}>
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      What <b style={{ color: colorOf(viewer) }}>{playerName(viewer)}</b> may see
                    </p>
                    <RumorList state={state} viewer={viewer} />
                    <button className="secret-cover-go" onClick={close}>
                      Hide them
                    </button>
                  </>
                )}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  )
}

/** Beside the seat badge: the Haven, for the seat that knows it (`havenSecretFor`). */
export function HavenSecret({ state, view }: { state: GameState; view: SeatView }): JSX.Element | null {
  const at = havenSecretFor(state, view)
  if (at === undefined || view.kind !== 'seat') return null
  const why =
    rumored(state) === view.faction
      ? 'Your Haven, by the two True Rumors'
      : 'The Haven, by the two True Rumors, which you may look at'
  return (
    <span className="portal-secret" title={`${why}. Not every player knows it.`}>
      Haven <b>{systemName(at)}</b>
    </span>
  )
}

/** How the Pirate's last guesses ended, in a line for the screen the campaign ends on. */
export function havenTold(state: GameState): string | undefined {
  const { known, guesses } = rumorsOf(state) ?? {}
  const pirate = rumored(state)
  if (known === undefined || pirate === undefined) return undefined
  const right = (guesses ?? []).filter((g) => g.system === known).map((g) => playerName(g.faction))
  const whose = `${playerName(pirate)}'s Haven was ${systemName(known)}`
  return right.length === 0
    ? `${whose}. Nobody guessed it, so ${playerName(pirate)} gained ${FOR_THE_HAVEN} Power`
    : `${whose}. ${right.join(' and ')} guessed it and gained ${FOR_THE_HAVEN} Power, and ${playerName(pirate)} lost ${FOR_THE_HAVEN}`
}
