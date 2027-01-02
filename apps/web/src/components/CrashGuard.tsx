/**
 * What is shown when the page cannot be drawn.
 *
 * React takes the whole page down when a component throws as it draws, and leaves it blank. The game
 * itself is safe: a local one is kept in the browser after every move, and an online one on the
 * server. So this says that, and has the ways on: to load the page again, to keep a copy of the
 * game, and to leave it, since a game that cannot be drawn would fail again at every load.
 *
 * What went wrong is reported by itself (`reports.ts`), and the player can say what they were doing.
 *
 * It catches what goes wrong in drawing only. An error in a click leaves the page as it was.
 */

import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

import { reportCrash } from '../reports.js'
import { saveGame } from '../save-file.js'
import { store } from '../store.js'
import { ReportButton } from './Report.js'

export class CrashGuard extends Component<{ children: ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: undefined }

  static getDerivedStateFromError(error: unknown): { error: unknown } {
    // Something, whatever was thrown, as this is also what says that anything was.
    return { error: error ?? 'unknown' }
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    reportCrash(error, info.componentStack)
  }

  override render(): ReactNode {
    return this.state.error === undefined ? this.props.children : <CrashScreen error={this.state.error} />
  }
}

export function CrashScreen({ error }: { error: unknown }): JSX.Element {
  const online = store.sessionLink() !== null
  const playing = online || store.toJSON() !== null
  return (
    <div className="crash" role="alert">
      <h1>Something went wrong</h1>
      <p>
        The page could not be drawn.{' '}
        {online
          ? 'Your game is safe on the server. Reload the page to go on with it.'
          : playing
            ? 'Your game is saved in this browser. Reload the page to go on with it.'
            : 'Reload the page to try again.'}
      </p>
      <div className="crash-ways">
        <button type="button" className="il-continue" onClick={() => window.location.reload()}>
          Reload
        </button>
        {playing ? (
          <button type="button" className="ghost" onClick={saveGame}>
            Save a copy
          </button>
        ) : null}
        {playing ? (
          <button
            type="button"
            className="ghost"
            onClick={() => {
              store.reset()
              // An online game has gone to the start screen by itself.
              if (!online) window.location.reload()
            }}
          >
            Leave this game
          </button>
        ) : null}
        <ReportButton className="ghost">Report</ReportButton>
      </div>
      {playing ? (
        <p className="crash-note">
          If it happens again, save a copy before you leave.
          {online ? ' Your link still opens the game.' : ' Leaving a local game takes it out of this browser.'}
        </p>
      ) : null}
      <p className="crash-error">{error instanceof Error ? error.message : String(error)}</p>
    </div>
  )
}
