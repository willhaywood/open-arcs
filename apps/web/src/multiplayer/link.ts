/**
 * The link *is* the credential — docs/17 section 3.
 *
 * No accounts, no login, no email. At creation the server mints one game and N seats, and each
 * player gets their own URL:
 *
 *   https://arcs.example/#/g/3f2a…/s/9c81…      <- red's link
 *   https://arcs.example/#/g/3f2a…              <- a spectator: game, no seat
 *
 * Everything lives in the hash, so the route never reaches the server and no host has to be taught
 * about it. The Worker's asset routing sees a bare `/` and serves `index.html`; GitHub Pages, which
 * has no server-side routing at all, does the same. One format works on both.
 *
 * **Losing the link is the failure mode**, so `remember` stashes it under the game id on first
 * visit. Keyed by game rather than a single "current" slot, because a player may reasonably have
 * two games open — overwriting one with the other is precisely the way to lose a seat.
 */

export interface GameLink {
  readonly gameId: string
  /** Absent for a spectator, who may watch and may not act. */
  readonly seatToken?: string
}

const SEAT = 'arcs:seat:'
const KEY = (gameId: string): string => `${SEAT}${gameId}`
/** When this browser last opened the game, in milliseconds. */
const OPENED = (gameId: string): string => `arcs:opened:${gameId}`
/** The last end of a chapter or act that was shown and closed here, as its `placeOf`. */
const TOLD = (gameId: string): string => `arcs:told:${gameId}`
/** How much of the game was on screen when it was last looked at here, as its `Seen`. */
const SEEN = (gameId: string): string => `arcs:seen:${gameId}`

/** Parse `#/g/<gameId>[/s/<seatToken>]`, or `undefined` for an ordinary local game. */
export function parseLink(hash: string): GameLink | undefined {
  const withSeat = /^#\/g\/([^/]+)\/s\/([^/]+)\/?$/.exec(hash)
  if (withSeat !== null) {
    return { gameId: decodeURIComponent(withSeat[1]!), seatToken: decodeURIComponent(withSeat[2]!) }
  }
  const spectator = /^#\/g\/([^/]+)\/?$/.exec(hash)
  if (spectator !== null) return { gameId: decodeURIComponent(spectator[1]!) }
  return undefined
}

/**
 * Just the hash, for when the origin is already where you are — setting `window.location.hash`
 * after creating a game, rather than handing someone a URL.
 *
 * Separate from `linkFor` only so the route format has one definition. It is parsed by `parseLink`
 * above, and a copy of it that drifted would fail as a link nobody can join.
 */
export function hashFor(gameId: string, seatToken?: string): string {
  const seat = seatToken === undefined ? '' : `/s/${encodeURIComponent(seatToken)}`
  return `#/g/${encodeURIComponent(gameId)}${seat}`
}

/**
 * Whether a hash that arrived in an open page leads to another game, or to another seat in the one
 * that is open. The same game with no seat, as a notification's link has it, does not.
 */
export function leadsElsewhere(hash: string, open: GameLink | null): boolean {
  const link = parseLink(hash)
  if (link === undefined) return false
  return link.gameId !== open?.gameId || (link.seatToken !== undefined && link.seatToken !== open.seatToken)
}

export function linkFor(origin: string, gameId: string, seatToken?: string): string {
  return `${origin}/${hashFor(gameId, seatToken)}`
}

/**
 * Remember a seat token, so a reload does not cost the player their turn.
 *
 * Storage failures are swallowed: private browsing and a full quota both throw, and neither is a
 * reason to fail a game that is otherwise working. The link in the address bar remains the source
 * of truth; this is a convenience over it, not a replacement for it.
 */
export function remember(link: GameLink): void {
  if (link.seatToken === undefined) return
  try {
    localStorage.setItem(KEY(link.gameId), link.seatToken)
    localStorage.setItem(OPENED(link.gameId), String(Date.now()))
  } catch {
    /* no storage, no problem — the URL still has it */
  }
}

/**
 * Put the seat in the address bar, if it was only remembered here. For an iPhone's Home Screen: the
 * icon opens the address it is made from, in an app that has none of this browser's storage.
 */
export function showSeat(link: GameLink): void {
  window.history.replaceState(null, '', hashFor(link.gameId, link.seatToken))
}

/** A previously stashed seat for this game, if the URL has lost it. */
export function recall(gameId: string): string | undefined {
  try {
    return localStorage.getItem(KEY(gameId)) ?? undefined
  } catch {
    return undefined
  }
}

/** How far this browser has been told of the game, if it has been in it before. */
export function toldUpTo(gameId: string): number | undefined {
  try {
    const kept = localStorage.getItem(TOLD(gameId))
    return kept === null ? undefined : Number(kept)
  } catch {
    return undefined
  }
}

export function keepTold(gameId: string, place: number): void {
  try {
    localStorage.setItem(TOLD(gameId), String(place))
  } catch {
    /* no storage: the screens are still listed under the top bar's caption */
  }
}

/** How much of a game its player has seen: entries of the journal, and take-backs before then. */
export interface Seen {
  readonly entries: number
  readonly takeBacks: number
}

export function seenOf(gameId: string): Seen | undefined {
  try {
    const kept = /^(\d+)\/(\d+)$/.exec(localStorage.getItem(SEEN(gameId)) ?? '')
    return kept === null ? undefined : { entries: Number(kept[1]), takeBacks: Number(kept[2]) }
  } catch {
    return undefined
  }
}

export function keepSeen(gameId: string, { entries, takeBacks }: Seen): void {
  try {
    localStorage.setItem(SEEN(gameId), `${entries}/${takeBacks}`)
  } catch {
    /* no storage: a replay is offered from the player's own last move instead */
  }
}

/**
 * Leave a joined game's address for the start screen's, which loads the page. The address would
 * otherwise still be the game's: a reload would join it again, and a notification of its next turn
 * would find the tab already there and open nothing. The browser's Back returns to the game.
 */
export function toStartScreen(): void {
  window.location.assign(import.meta.env.BASE_URL)
}

/** Every game this browser has a seat in, the last one opened first. */
export function remembered(): readonly Required<GameLink>[] {
  try {
    return Object.keys(localStorage)
      .filter((key) => key.startsWith(SEAT))
      .map((key) => key.slice(SEAT.length))
      .map((gameId) => ({
        link: { gameId, seatToken: localStorage.getItem(KEY(gameId)) ?? '' },
        opened: Number(localStorage.getItem(OPENED(gameId)) ?? 0),
      }))
      .sort((a, b) => b.opened - a.opened)
      .map((game) => game.link)
  } catch {
    return []
  }
}

/*
 * An iPhone's Home Screen app (docs/17 section 7c). Its icon always opens the address it was made
 * from, which has a seat in it. A notification's link has none, and `openGame` leaves it out. The
 * one other address with a seat is that of a game just made in the app (`NewGame.tsx`), and by then
 * it is the last one opened (`main.tsx`). So the last one is right for any address with a seat.
 */

/** The game to open for the address the app started with: for the icon's own, the last one played. */
export function launched(link: GameLink | undefined): GameLink | undefined {
  return link?.seatToken === undefined ? link : (remembered()[0] ?? link)
}

/** Go to a game from inside the app. It loads the page, as following a link does. */
export function openGame(link: GameLink): void {
  remember(link)
  window.history.replaceState(null, '', hashFor(link.gameId))
  window.location.reload()
}

/**
 * The one game link in what a player pasted, which may be a whole message. `undefined` for none, or
 * for several: "Copy all links" gives every player's, and the first would be somebody else's seat.
 */
export function linkIn(text: string): GameLink | undefined {
  const found = text.match(/#\/g\/[\w%/-]+/g) ?? []
  return found.length === 1 ? parseLink(found[0]!) : undefined
}
