import { portalSearch } from '@arcs/campaign'
import type { Continue, FactionId, GameState } from '@arcs/engine'
import { useEffect, useState } from 'react'

import type { SeatView } from '../multiplayer/seat.js'
import { playerName } from '../names.js'
import { colorOf } from '../theme.js'

/** The choices one player makes in secret from the rest of the table. */
const SECRETS = ['campaign/pathfinder-secret', 'campaign/conspiracy-place', 'campaign/rumor-place', 'campaign/haven-declare']

/**
 * Campaign: a cover over the screen while a secret choice is made, in a game played on one screen,
 * and what was chosen, for its chooser's seat.
 *
 * The player to the Pathfinder's right chooses the Portal's planet in secret, on the map (docs/26
 * section 2, ruling 2). The Conspirator chooses which Conspiracy to put face down (docs/30 section
 * 6.7). And the Pirate places their Rumors, and declares what is true of their Haven (docs/30
 * section 7.4). Online, only their own screen offers the choice (`PRIVATE_ASKS` in `surfaces.ts`).
 * On one screen every player sees it, so first this asks the table to pass the screen to the
 * chooser, and the choice shows once they say they have it. Nothing on the screen names the planet
 * or the color afterwards. With bots in every other seat there is nobody to look away (`alone`).
 */
export function SecretCover({ cont, view, alone = false }: { cont: Continue; view: SeatView; alone?: boolean }): JSX.Element | null {
  const secret = cont.kind === 'ask' ? cont.actions.find((a) => SECRETS.includes(a.type)) : undefined
  // Whose choice it is, and of what. One player's next secret may follow another's at once.
  const asked = secret === undefined || cont.kind !== 'ask' ? undefined : `${cont.faction} ${secret.type}`
  const [shown, setShown] = useState<string | undefined>()
  // A later secret ask, in another game, is covered again.
  useEffect(() => {
    if (asked === undefined) setShown(undefined)
  }, [asked])
  if (secret === undefined || shown === asked || alone || view.kind !== 'hotseat' || cont.kind !== 'ask') return null
  const chooser = cont.faction
  const pathfinder = secret['pathfinder'] as FactionId
  if (secret.type === 'campaign/conspiracy-place') {
    return (
      // Nothing shows through it: the question under it names the Conspiracies already placed.
      <div className="secret-cover opaque" role="dialog" aria-modal="true" aria-labelledby="secret-cover-title">
        <div className="secret-cover-panel">
          <h2 id="secret-cover-title" className="secret-cover-title">
            Conspiracies
          </h2>
          <p>
            Pass the screen to <b style={{ color: colorOf(chooser) }}>{playerName(chooser)}</b>. They choose, in secret, the
            Conspiracy to put face down on {String(secret['ambition'])}. Everyone else looks away.
          </p>
          <button className="secret-cover-go" onClick={() => setShown(asked)}>
            I am {playerName(chooser)}: show the tokens
          </button>
        </div>
      </div>
    )
  }
  if (secret.type === 'campaign/rumor-place' || secret.type === 'campaign/haven-declare') {
    const placing = secret.type === 'campaign/rumor-place'
    return (
      // Nothing shows through it: the map under it has the Rumors they have placed, by their faces.
      <div className="secret-cover opaque" role="dialog" aria-modal="true" aria-labelledby="secret-cover-title">
        <div className="secret-cover-panel">
          <h2 id="secret-cover-title" className="secret-cover-title">
            {placing ? 'Rumors of the Haven' : 'The Haven'}
          </h2>
          <p>
            Pass the screen to <b style={{ color: colorOf(chooser) }}>{playerName(chooser)}</b>.{' '}
            {placing
              ? 'They choose, in secret, the planets for their 4 Rumors, and so where their Haven is.'
              : 'They choose what to declare of their Haven, and are shown where it is. What they declare is public.'}{' '}
            Everyone else looks away.
          </p>
          <button className="secret-cover-go" onClick={() => setShown(asked)}>
            I am {playerName(chooser)}: show the {placing ? 'map' : 'question'}
          </button>
        </div>
      </div>
    )
  }
  return (
    <div className="secret-cover" role="dialog" aria-modal="true" aria-labelledby="secret-cover-title">
      <div className="secret-cover-panel">
        <h2 id="secret-cover-title" className="secret-cover-title">
          Clues to the Portal
        </h2>
        <p>
          Pass the screen to <b style={{ color: colorOf(chooser) }}>{playerName(chooser)}</b>. They choose, in secret, the planet
          where <b style={{ color: colorOf(pathfinder) }}>{playerName(pathfinder)}</b>&apos;s Portal is. Everyone else looks away.
        </p>
        <button className="secret-cover-go" onClick={() => setShown(asked)}>
          I am {playerName(chooser)}: show the map
        </button>
      </div>
    </div>
  )
}

/**
 * The Portal's planet, if this client may see it: the seat of the player who chose it, in a joined
 * game, until the Portal is found. Nobody else, and nobody on one screen, where everyone looks.
 */
export function portalSecretFor(state: GameState, view: SeatView): string | undefined {
  const search = portalSearch(state)
  if (search === undefined || search.found || view.kind !== 'seat' || view.faction !== search.chooser) return undefined
  return search.planet
}

/** Campaign: the Portal's planet, beside the seat badge of the player who chose it (`portalSecretFor`). */
export function PortalSecret({ state, view }: { state: GameState; view: SeatView }): JSX.Element | null {
  const planet = portalSecretFor(state, view)
  if (planet === undefined) return null
  return (
    <span className="portal-secret" title="Only you see this: the planet you chose for the Pathfinder's Portal. Do not hint at it.">
      Portal <b>{planet}</b>
    </span>
  )
}
