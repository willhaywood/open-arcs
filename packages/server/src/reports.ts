/**
 * Pass the page's reports (apps/web/src/reports.ts) on to Sentry, as ad blockers stop requests to
 * Sentry's own address (docs/33).
 *
 * They only ever go to the one project in `dsn`, whatever they say inside, so this is no way for
 * anyone to reach somewhere else. The body alone is sent on: no cookies, and not the player's
 * address, so Sentry sees this server's.
 */

/** The biggest save there is comes to under half of this. */
const MOST = 1_000_000

export async function forwardReport(request: Request, dsn: string | undefined): Promise<Response> {
  if (dsn === undefined || dsn === '') return new Response(null, { status: 404 })
  if (request.method !== 'POST') return new Response(null, { status: 405 })
  const body = await request.arrayBuffer()
  if (body.byteLength > MOST) return new Response(null, { status: 413 })
  const { origin, pathname, username } = new URL(dsn)
  const answer = await fetch(`${origin}/api${pathname}/envelope/?sentry_key=${username}`, { method: 'POST', body })
  // What the page's side of Sentry reads: whether it arrived, and for how long to send no more.
  const headers = new Headers()
  for (const name of ['retry-after', 'x-sentry-rate-limits']) {
    const value = answer.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  return new Response(null, { status: answer.status, headers })
}
