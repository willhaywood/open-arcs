/**
 * Every game this app has a seat in, and a place to paste the link to another (docs/17 section 7c).
 *
 * For the Home Screen app on an iPhone or iPad, which has no address bar to follow a link with and
 * none of Safari's storage. It is what lets one icon serve every game: on the start screen, and in
 * the menu of a game.
 */

import type { FactionId } from '@arcs/engine'
import { useEffect, useState } from 'react'

import { ApiError, MultiplayerClient } from '../multiplayer/client.js'
import { MULTIPLAYER_URL } from '../multiplayer/config.js'
import { summarize } from '../multiplayer/games.js'
import type { GameSummary } from '../multiplayer/games.js'
import { linkIn, openGame, remembered } from '../multiplayer/link.js'
import type { GameLink } from '../multiplayer/link.js'
import { colorOf } from '../theme.js'

/** As many as are asked about, each being a request. An older one is still there by its link. */
const MOST = 8

interface Props {
  /** The game on screen, if there is one. */
  open?: string | undefined
}

export function YourGames({ open }: Props): JSX.Element {
  const [games] = useState(() => remembered().slice(0, MOST))
  return (
    <div className="your-games">
      {games.map((link) => (
        <GameRow key={link.gameId} link={link} isOpen={link.gameId === open} />
      ))}
      <PasteLink />
    </div>
  )
}

function GameRow({ link, isOpen }: { link: Required<GameLink>; isOpen: boolean }): JSX.Element | null {
  const [game, setGame] = useState<GameSummary | 'loading' | 'gone' | 'unreachable'>('loading')

  useEffect(() => {
    let shown = true
    new MultiplayerClient(MULTIPLAYER_URL ?? '')
      .read(link.gameId, 0, link.seatToken)
      .then(summarize)
      .catch((e: unknown) => (e instanceof ApiError && e.status === 404 ? 'gone' : 'unreachable'))
      .then((found) => {
        if (shown) setGame(found)
      })
    return () => {
      shown = false
    }
  }, [link])

  if (game === 'gone') return null
  return (
    <button type="button" className="your-game" disabled={isOpen} onClick={() => openGame(link)}>
      {typeof game === 'string' ? (
        <span className="your-game-about">{game === 'loading' ? 'Loading…' : "Can't be reached right now"}</span>
      ) : (
        <GameLines game={game} isOpen={isOpen} />
      )}
    </button>
  )
}

export function GameLines({ game, isOpen }: { game: GameSummary; isOpen: boolean }): JSX.Element {
  return (
    <>
      <span className="your-game-players">
        {game.players.map((p) => (
          <span key={p.seat} style={{ color: colorOf(p.seat as FactionId) }}>
            {p.isYou ? 'You' : p.name}
          </span>
        ))}
      </span>
      <span className="your-game-about">
        {game.about}
        <span className={game.isYourTurn ? 'your-game-turn' : ''}>{isOpen ? 'On screen' : game.turn}</span>
      </span>
    </>
  )
}

function PasteLink(): JSX.Element {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function go(): Promise<void> {
    const link = linkIn(text)
    if (link === undefined) {
      setProblem('Paste one game link: the one for your own seat.')
      return
    }
    setBusy(true)
    try {
      // Asked first, since a link that leads nowhere would leave the app on an empty screen.
      await new MultiplayerClient(MULTIPLAYER_URL ?? '').read(link.gameId, 0, link.seatToken)
      openGame(link)
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 404 ? 'That game is not on this site.' : "Can't reach the game. Try again.")
      setBusy(false)
    }
  }

  return (
    <form
      className="your-games-paste"
      onSubmit={(e) => {
        e.preventDefault()
        void go()
      }}
    >
      <input
        className="mp-link"
        value={text}
        placeholder="Paste a game link"
        aria-label="Game link"
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        onChange={(e) => {
          setText(e.target.value)
          setProblem(null)
        }}
      />
      <button type="submit" className="mp-copy" disabled={busy || text.trim() === ''}>
        Open
      </button>
      {problem === null ? null : (
        <span className="ng-online-error" role="alert">
          {problem}
        </span>
      )}
    </form>
  )
}
