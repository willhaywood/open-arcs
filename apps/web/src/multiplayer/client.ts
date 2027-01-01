/**
 * The client half of the five endpoints. A thin typed wrapper, and deliberately nothing more.
 *
 * It knows the shape of the API in docs/17 section 4 and nothing about the game — no engine
 * imports, no replay, no polling. Those live in `session.ts`, so this file stays the one place that
 * changes if a route ever does.
 */

import type { Names } from '@arcs/server'

export interface Seat {
  readonly faction: string
  readonly seatToken: string
}

export interface CreatedGame {
  readonly gameId: string
  readonly seats: readonly Seat[]
}

export interface GameTail {
  readonly options: unknown
  readonly entries: readonly string[]
  readonly length: number
  /**
   * Which faction the seat token belongs to. Absent for a spectator.
   *
   * The client cannot work this out for itself — a token is opaque — so it is the server's answer
   * to "who am I", and everything that depends on knowing your own seat hangs off it.
   */
  readonly yourFaction?: string
  /**
   * How many actions have been taken back (docs/17 section 7a). A change means the journal was
   * rewritten under this client, and it must read from the start. Absent from a server older than
   * take-backs, which had none.
   */
  readonly takeBacks?: number
  /** Every take-back, oldest first, on a read from the start. */
  readonly record?: readonly TakeBack[]
  /** The seats that have a name (docs/17 section 7b). Absent from a server older than names. */
  readonly names?: Names
  /**
   * What a browser subscribes to turn notifications with (docs/17 section 7c), on a read from the
   * start. Absent when the server has no signing key, and so sends none.
   */
  readonly pushKey?: string
}

/** One action taken back: its index in the journal, and the entry as it was. */
export interface TakeBack {
  readonly at: number
  readonly entry: string
}

/** A refused undo needs no detail: the caller reads from the start either way. */
export type UndoOutcome =
  | { readonly ok: true; readonly length: number; readonly takeBacks: number }
  | { readonly ok: false }

/**
 * The outcome of an append, with `conflict` as an ordinary result rather than an exception.
 *
 * Someone double-tapped, or a tab was stale, or two clients raced. The caller re-reads from
 * `length` and carries on — which is exactly what the `expectedLength` check on the server exists
 * to make possible.
 */
export type AppendOutcome =
  | { readonly ok: true; readonly length: number }
  | { readonly ok: false; readonly conflictAt: number }

/** What came of a rename. Both refusals are for the player to hear, and not errors. */
export type RenameOutcome =
  | { readonly ok: true; readonly names: Names }
  /** Another player has that name, or it is one the server's word list stops. */
  | { readonly ok: false; readonly reason: 'taken' | 'offensive' }

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

export class MultiplayerClient {
  /** `baseUrl` has no trailing slash; the endpoints supply their own. */
  constructor(private readonly baseUrl: string) {}

  /**
   * Where this game's live socket is, as an absolute `ws://` or `wss://` URL.
   *
   * `WebSocket` will not take a relative URL the way `fetch` will, and the same-origin build has an
   * empty base — so the page's own address is what resolves it. The scheme has to be swapped by
   * hand: an `https` page needs `wss`, and getting that wrong fails as a mixed-content block rather
   * than as anything that mentions protocols.
   */
  liveUrl(gameId: string, pageUrl: string): string {
    const url = new URL(`${this.baseUrl}/games/${encodeURIComponent(gameId)}/live`, pageUrl)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    return url.toString()
  }

  private async json<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, init)
    if (!res.ok) {
      const detail = await res.text().catch(() => '')
      throw new ApiError(res.status, `${init?.method ?? 'GET'} ${path} -> ${res.status} ${detail}`)
    }
    return (await res.json()) as T
  }

  /** Throws an `ApiError` of 422 for an offensive name, with the seat it is for in the message. */
  async create(options: unknown, factions: readonly string[], names: Names = {}): Promise<CreatedGame> {
    const res = await fetch(`${this.baseUrl}/games`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ options, factions, names }),
    })
    if (res.status === 422) throw new ApiError(422, ((await res.json()) as { error: string }).error)
    if (!res.ok) {
      throw new ApiError(res.status, `POST /games -> ${res.status} ${await res.text().catch(() => '')}`)
    }
    return (await res.json()) as CreatedGame
  }

  /**
   * The tail from `since`. The usual poll returns no entries at all — see docs/17 section 4a.
   *
   * `seatToken` only adds `yourFaction` to the answer; the journal is identical with or without it.
   * It travels as a header rather than a query parameter because it is the credential, and query
   * strings are the part of a URL that ends up in access logs and referrers.
   */
  async read(gameId: string, since: number, seatToken?: string): Promise<GameTail> {
    return this.json<GameTail>(`/games/${encodeURIComponent(gameId)}?since=${since}`, {
      ...(seatToken === undefined ? {} : { headers: { 'x-seat-token': seatToken } }),
    })
  }

  /**
   * Append one encoded action.
   *
   * A 409 is not thrown. It is the documented way the server says "someone got there first", and
   * turning it into an exception would make the ordinary case look like a failure at every call
   * site.
   *
   * `next` is who the game asks now that the action is taken: a seat, or a list where it asks
   * several at once. The server cannot tell, and it is who to notify (docs/17 section 7c).
   */
  async append(
    gameId: string,
    seatToken: string,
    expectedLength: number,
    action: string,
    takeBacks: number,
    next?: string | readonly string[],
  ): Promise<AppendOutcome> {
    const res = await fetch(`${this.baseUrl}/games/${encodeURIComponent(gameId)}/actions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seatToken, expectedLength, action, takeBacks, next }),
    })
    if (res.status === 409) {
      const body = (await res.json()) as { length: number }
      return { ok: false, conflictAt: body.length }
    }
    if (!res.ok) {
      throw new ApiError(res.status, `append -> ${res.status} ${await res.text().catch(() => '')}`)
    }
    const body = (await res.json()) as { length: number }
    return { ok: true, length: body.length }
  }

  /**
   * Take back this seat's last action (docs/17 section 7a).
   *
   * A 409 (the game moved on) and a 403 (the last action is not this seat's) are not thrown, for
   * the reason a conflict on `append` is not: both mean this client's copy was stale, and the
   * answer to both is to read the game again.
   */
  async undo(gameId: string, seatToken: string, expectedLength: number, takeBacks: number): Promise<UndoOutcome> {
    const res = await fetch(`${this.baseUrl}/games/${encodeURIComponent(gameId)}/undo`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seatToken, expectedLength, takeBacks }),
    })
    if (res.status === 409 || res.status === 403) return { ok: false }
    if (!res.ok) {
      throw new ApiError(res.status, `undo -> ${res.status} ${await res.text().catch(() => '')}`)
    }
    const body = (await res.json()) as { length: number; takeBacks: number }
    return { ok: true, length: body.length, takeBacks: body.takeBacks }
  }

  /** Set this seat's name, or with `''` go back to its color. Answers every seat's name. */
  async rename(gameId: string, seatToken: string, name: string): Promise<RenameOutcome> {
    const res = await fetch(`${this.baseUrl}/games/${encodeURIComponent(gameId)}/name`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seatToken, name }),
    })
    if (res.status === 409) return { ok: false, reason: 'taken' }
    if (res.status === 422) return { ok: false, reason: 'offensive' }
    if (!res.ok) {
      throw new ApiError(res.status, `name -> ${res.status} ${await res.text().catch(() => '')}`)
    }
    return { ok: true, names: ((await res.json()) as { names: Names }).names }
  }

  /** Tell this browser when the game waits on this seat, or stop telling it (docs/17 section 7c). */
  async notify(gameId: string, seatToken: string, device: PushSubscriptionJSON, on: boolean): Promise<void> {
    await this.json(`/games/${encodeURIComponent(gameId)}/notify`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seatToken, device, on }),
    })
  }

  /** The seat's player has the game in front of them, so their devices need not be told. */
  async seen(gameId: string, seatToken: string): Promise<void> {
    await this.json(`/games/${encodeURIComponent(gameId)}/seen`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ seatToken }),
    })
  }
}
