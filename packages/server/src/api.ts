/**
 * The endpoints, as one handler over a `GameStore`.
 *
 *   POST /games                  -> { gameId, seats: [{ faction, seatToken }] }
 *        body: { options, factions, names? }
 *   GET  /games/:id?since=N      -> { options, entries, length, takeBacks, names, record?, pushKey? }
 *   POST /games/:id/actions      -> { ok, length }
 *        body: { seatToken, expectedLength, action, takeBacks?, next? }
 *   POST /games/:id/undo         -> { ok, length, takeBacks }
 *        body: { seatToken, expectedLength, takeBacks }
 *   POST /games/:id/name         -> { ok, names }
 *        body: { seatToken, name }
 *   POST /games/:id/notify       -> { ok }
 *        body: { seatToken, device, on }
 *   POST /games/:id/seen         -> { ok }
 *        body: { seatToken }
 *
 * docs/17 section 4 is the specification and section 4b rule 2 is why this file is the contract:
 * **both platforms serve exactly these routes with exactly these semantics, so the client cannot
 * tell what is behind it** and is never part of a migration.
 *
 * ## Why `Request`/`Response` and not a framework
 *
 * They are web standards, present in Workers, in Node 18+ and in browsers. Writing the handler
 * against them means the Cloudflare adapter is `fetch(req) { return handle(req, store) }` and the
 * Node adapter is the same call behind `createServer`. A framework would put its own types in this
 * file and make that no longer true.
 *
 * ## What this deliberately does not do
 *
 * It never runs the engine, so it cannot and does not check **whose turn it is**. Turns are strictly
 * sequential, so a client cannot produce a legal action out of turn; an illegal one fails on every
 * client's replay rather than corrupting anything. Keeping the rules out of here is what makes the
 * server portable and small, and it means the engine can change without redeploying it.
 */

import { NAME_MAX, cleanName, isTooLong, namesFor } from './names.js'
import { isOffensive } from './offensive.js'
import { deviceFrom } from './push.js'
import type { GameStore } from './store.js'

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'content-type': 'application/json',
      /*
       * Production is same-origin — one Worker serves the client and these routes (docs/17 section
       * 4c) — so nothing deployed needs this header. It stays for the arrangements that do: the
       * two-terminal dev loop (vite on 5173, this on 8787), and any host that serves `dist`
       * separately from the API, which rule 2 says must keep working.
       *
       * Wide open is right for v1: every endpoint is already capability-secured by an unguessable
       * id, so an origin check would add no security while breaking both of those.
       */
      'access-control-allow-origin': '*',
    },
  })

const bad = (status: number, error: string): Response => json({ error }, status)

/** Body of `POST /games`. `options` is opaque — the server stores it and never reads it. */
interface CreateBody {
  options?: unknown
  factions?: unknown
  names?: unknown
}

/**
 * Body of `POST /games/:id/actions`. `takeBacks` is absent from pages older than undo, and `next`
 * from pages older than notifications. `next` is a seat, or a list where several are asked at once.
 */
interface AppendBody {
  seatToken?: unknown
  expectedLength?: unknown
  action?: unknown
  takeBacks?: unknown
  next?: unknown
}

/** Body of `POST /games/:id/undo`. */
interface UndoBody {
  seatToken?: unknown
  expectedLength?: unknown
  takeBacks?: unknown
}

/** Body of `POST /games/:id/name`. */
interface NameBody {
  seatToken?: unknown
  name?: unknown
}

/** Body of `POST /games/:id/notify`. `device` is the browser's `PushSubscription`, as JSON. */
interface NotifyBody {
  seatToken?: unknown
  device?: unknown
  on?: unknown
}

/** Body of `POST /games/:id/seen`. */
interface SeenBody {
  seatToken?: unknown
}

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string')

export async function handle(request: Request, store: GameStore): Promise<Response> {
  const url = new URL(request.url)
  const path = url.pathname.replace(/\/+$/, '')

  // Preflight. Browsers send this before any POST carrying a JSON content-type.
  if (request.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, POST, OPTIONS',
        /*
         * `x-seat-token` is why a *GET* preflights at all — a custom header takes it out of the
         * simple-request set. Same origin never sees this, but the two-terminal dev loop does, and
         * omitting it here fails as "you are a spectator" rather than as a CORS error, which is a
         * miserable thing to debug.
         */
        'access-control-allow-headers': 'content-type, x-seat-token',
      },
    })
  }

  // --- POST /games ---------------------------------------------------------
  if (path === '/games' && request.method === 'POST') {
    let body: CreateBody
    try {
      body = (await request.json()) as CreateBody
    } catch {
      return bad(400, 'body must be JSON')
    }
    if (!isStringArray(body.factions) || body.factions.length === 0) {
      return bad(400, 'factions must be a non-empty array of strings')
    }
    if (body.options === undefined) return bad(400, 'options is required')
    const names = namesFor(body.names, body.factions)
    if (names === undefined) {
      return bad(400, `names must be one per seat, all different, of at most ${NAME_MAX} characters`)
    }
    const refused = body.factions.find((f) => isOffensive(names[f] ?? ''))
    if (refused !== undefined) return bad(422, `The name for ${refused} isn't allowed`)
    const created = await store.create(body.options, body.factions, names)
    return json(created, 201)
  }

  const game = /^\/games\/([^/]+)$/.exec(path)
  const actions = /^\/games\/([^/]+)\/actions$/.exec(path)
  const undo = /^\/games\/([^/]+)\/undo$/.exec(path)
  const rename = /^\/games\/([^/]+)\/name$/.exec(path)
  const notify = /^\/games\/([^/]+)\/notify$/.exec(path)
  const seen = /^\/games\/([^/]+)\/seen$/.exec(path)

  // --- GET /games/:id?since=N ---------------------------------------------
  if (game !== null && request.method === 'GET') {
    const sinceRaw = url.searchParams.get('since')
    const since = sinceRaw === null ? 0 : Number(sinceRaw)
    if (!Number.isInteger(since) || since < 0) return bad(400, 'since must be a non-negative integer')
    /*
     * The seat token comes in a header, never a query parameter. It is the credential, and query
     * strings are the part of a URL that reliably ends up in access logs, proxy logs and referrer
     * headers. Optional: without it this is a spectator read, which is a real and supported case.
     */
    const presented = request.headers.get('x-seat-token') ?? undefined
    const tail = await store.read(decodeURIComponent(game[1]!), since, presented)
    if (tail === undefined) return bad(404, 'no such game')
    return json(tail)
  }

  // --- POST /games/:id/actions --------------------------------------------
  if (actions !== null && request.method === 'POST') {
    let body: AppendBody
    try {
      body = (await request.json()) as AppendBody
    } catch {
      return bad(400, 'body must be JSON')
    }
    if (typeof body.seatToken !== 'string') return bad(400, 'seatToken is required')
    if (typeof body.action !== 'string') return bad(400, 'action is required')
    if (!Number.isInteger(body.expectedLength) || (body.expectedLength as number) < 0) {
      return bad(400, 'expectedLength must be a non-negative integer')
    }
    if (body.takeBacks !== undefined && !isCount(body.takeBacks)) {
      return bad(400, 'takeBacks must be a non-negative integer')
    }
    const next = typeof body.next === 'string' ? [body.next] : (body.next ?? [])
    if (!isStringArray(next)) return bad(400, 'next must be a faction, or a list of them')

    const result = await store.append(
      decodeURIComponent(actions[1]!),
      body.seatToken,
      body.expectedLength as number,
      body.action,
      body.takeBacks,
      next,
    )

    if (result.ok) return json(result)
    if (result.reason === 'no-such-game') return bad(404, 'no such game')
    if (result.reason === 'bad-seat') return bad(403, 'seat token does not belong to this game')
    if (result.reason === 'wrong-faction') return bad(403, 'that action belongs to another faction')
    /*
     * 409 rather than an error, and the current length comes back with it. A conflict is the
     * ordinary outcome of two clients racing or a stale tab retrying — the caller re-reads from
     * `length` and carries on, which is exactly what makes a double-tap a no-op.
     */
    return json({ error: 'conflict', length: result.length }, 409)
  }

  // --- POST /games/:id/undo -----------------------------------------------
  /*
   * Take back the seat's own last action (docs/17 section 7a). Refused, as an append is, on a stale
   * length or take-back count, and refused when the last entry is not the seat's. Whether the
   * action used the dice or showed a hidden card is for the clients to judge from the record.
   */
  if (undo !== null && request.method === 'POST') {
    let body: UndoBody
    try {
      body = (await request.json()) as UndoBody
    } catch {
      return bad(400, 'body must be JSON')
    }
    if (typeof body.seatToken !== 'string') return bad(400, 'seatToken is required')
    if (!isCount(body.expectedLength)) return bad(400, 'expectedLength must be a non-negative integer')
    if (!isCount(body.takeBacks)) return bad(400, 'takeBacks must be a non-negative integer')

    const result = await store.undo(decodeURIComponent(undo[1]!), body.seatToken, body.expectedLength, body.takeBacks)

    if (result.ok) return json(result)
    if (result.reason === 'no-such-game') return bad(404, 'no such game')
    if (result.reason === 'bad-seat') return bad(403, 'seat token does not belong to this game')
    if (result.reason === 'not-yours') return bad(403, 'the last action is not yours to take back')
    return json({ error: 'conflict', length: result.length }, 409)
  }

  // --- POST /games/:id/name -----------------------------------------------
  /*
   * Set or clear the seat's own name (docs/17 section 7b). The seat token says whose name it is, so
   * the body does not, and nobody can name another player.
   */
  if (rename !== null && request.method === 'POST') {
    let body: NameBody
    try {
      body = (await request.json()) as NameBody
    } catch {
      return bad(400, 'body must be JSON')
    }
    if (typeof body.seatToken !== 'string') return bad(400, 'seatToken is required')
    if (typeof body.name !== 'string') return bad(400, 'name is required')
    const name = cleanName(body.name)
    if (isTooLong(name)) return bad(400, `a name is at most ${NAME_MAX} characters`)
    if (isOffensive(name)) return bad(422, "That name isn't allowed")

    const result = await store.rename(decodeURIComponent(rename[1]!), body.seatToken, name)

    if (result.ok) return json(result)
    if (result.reason === 'no-such-game') return bad(404, 'no such game')
    if (result.reason === 'bad-seat') return bad(403, 'seat token does not belong to this game')
    return bad(409, 'another player has that name')
  }

  // --- POST /games/:id/notify ---------------------------------------------
  /*
   * Tell this device when the game waits on the seat, or stop telling it (docs/17 section 7c). The
   * link it will open is on the origin this request came to, which is the one that serves the page.
   */
  if (notify !== null && request.method === 'POST') {
    let body: NotifyBody
    try {
      body = (await request.json()) as NotifyBody
    } catch {
      return bad(400, 'body must be JSON')
    }
    if (typeof body.seatToken !== 'string') return bad(400, 'seatToken is required')
    if (typeof body.on !== 'boolean') return bad(400, 'on must be true or false')
    const gameId = decodeURIComponent(notify[1]!)
    const device = deviceFrom(body.device, url.origin, gameId)
    if (device === undefined) return bad(400, "device must be a subscription to a browser's push service")

    const result = await store.notify(gameId, body.seatToken, device, body.on)

    if (result.ok) return json(result)
    if (result.reason === 'no-such-game') return bad(404, 'no such game')
    if (result.reason === 'bad-seat') return bad(403, 'seat token does not belong to this game')
    return bad(501, 'this server sends no notifications')
  }

  // --- POST /games/:id/seen -----------------------------------------------
  if (seen !== null && request.method === 'POST') {
    let body: SeenBody
    try {
      body = (await request.json()) as SeenBody
    } catch {
      return bad(400, 'body must be JSON')
    }
    if (typeof body.seatToken !== 'string') return bad(400, 'seatToken is required')

    const result = await store.seen(decodeURIComponent(seen[1]!), body.seatToken)

    if (result.ok) return json(result)
    if (result.reason === 'no-such-game') return bad(404, 'no such game')
    return bad(403, 'seat token does not belong to this game')
  }

  return bad(404, 'not found')
}
