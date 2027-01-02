import './instrument.js'

import React from 'react'
import { createRoot } from 'react-dom/client'

import { App } from './App.js'
import { CrashGuard } from './components/CrashGuard.js'
import { TapTip } from './components/TapTip.js'
import { fromHomeScreen } from './home-screen.js'
import { MULTIPLAYER_URL } from './multiplayer/config.js'
import { hashFor, launched, leadsElsewhere, parseLink, recall, remember } from './multiplayer/link.js'
import { store } from './store.js'
import './styles.css'

/*
 * A game link in the address bar joins that game before anything renders, so a player who follows
 * their link lands in the game rather than on the setup screen.
 *
 * `recall` covers the case the link design is most exposed to: a URL that has lost its seat token —
 * copied without the tail, or trimmed by a chat client — where this browser has played that game
 * before. It upgrades a would-be spectator back into their seat rather than silently demoting them,
 * which is the difference between "my game is broken" and nothing being noticed at all.
 */
const address = parseLink(window.location.hash)
const link = fromHomeScreen() === true ? launched(address) : address
if (link !== undefined && link.gameId !== address?.gameId) {
  window.history.replaceState(null, '', hashFor(link.gameId))
}
if (link !== null && link !== undefined && MULTIPLAYER_URL !== null) {
  const seatToken = link.seatToken ?? recall(link.gameId)
  void store.joinSession(MULTIPLAYER_URL, seatToken === undefined ? link : { ...link, seatToken })
} else if (link === null || link === undefined) {
  /*
   * No game link in the address bar: this boot is a local game's, so the autosave (if any)
   * comes back before anything renders — a refresh continues the game. A game-link hash with
   * multiplayer disabled deliberately restores nothing: the URL claims a joined game, and a
   * local game must not appear underneath it.
   */
  store.restoreAutosave()
}

/*
 * A link to another game followed in this tab: from the address bar, or by entering one just made
 * (`NewGame.tsx`). It changes only the hash, which loads nothing by itself, so load it as if it had
 * been opened here.
 */
window.addEventListener('hashchange', () => {
  if (!leadsElsewhere(window.location.hash, store.sessionLink())) return
  remember(parseLink(window.location.hash)!)
  window.location.reload()
})

/*
 * The signs that the player is at this screen, which stop their devices being told that it is their
 * turn (docs/17 section 7c). A page that is only open says nothing: it may be on a desk that nobody
 * is at, with the player's phone in their pocket.
 */
const here = (): void => store.here()
window.addEventListener('pointermove', here)
window.addEventListener('pointerdown', here)
window.addEventListener('keydown', here)
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) here()
})

// For the last rule in `styles.css`.
document.documentElement.classList.toggle('from-home-screen', fromHomeScreen() === true)

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <CrashGuard>
      <App />
      <TapTip />
    </CrashGuard>
  </React.StrictMode>,
)
