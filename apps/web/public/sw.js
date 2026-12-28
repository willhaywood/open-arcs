/*
 * Turn notifications (docs/17 section 7c): shows the message the server sent, and opens its game.
 *
 * This is all it is for. It has no `fetch` handler and caches nothing, so the page loads from the
 * network as it always did, and a new version of the game is never held back by this file.
 *
 * It is only registered when a player asks for notifications (`src/multiplayer/notify.ts`). The
 * message is `turnMessage` in `packages/server/src/push.ts`. Safari shows that by itself, and does
 * not come here.
 */

self.addEventListener('push', (event) => {
  const { title, navigate, ...options } = event.data.json().notification
  event.waitUntil(
    self.registration.showNotification(title, { ...options, icon: 'game-assets/favicon-180.png', data: navigate }),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(open(event.notification.data))
})

/*
 * The tab that has the game, or a new one. A player's own link is the game's with a seat after it.
 * A tab's `url` is the one it loaded with, and does not follow its address bar, so the page loads
 * again whenever it goes to another game (`src/main.tsx`).
 */
async function open(link) {
  const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
  const page = pages.find((p) => p.url === link || p.url.startsWith(`${link}/`))
  return page === undefined ? self.clients.openWindow(link) : page.focus()
}
