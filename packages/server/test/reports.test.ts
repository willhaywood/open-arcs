/** Passing the page's reports on to Sentry (`reports.ts`, docs/33). */

import { afterEach, describe, expect, it, vi } from 'vitest'

import worker from '../src/cloudflare/worker.js'
import { forwardReport } from '../src/reports.js'

const DSN = 'https://key@o1.ingest.example/42'
const post = (body = '{"dsn":"https://other@elsewhere.example/7"}\n{}'): Request =>
  new Request('https://open-arcs.dev/reports', {
    method: 'POST',
    body,
    headers: { cookie: 'a=b', 'x-forwarded-for': '203.0.113.9', referer: 'https://open-arcs.dev/' },
  })
const sentry = (answer = new Response('{}', { status: 200 })) => {
  const fetched = vi.fn(async (_url: string, _init: RequestInit) => answer)
  vi.stubGlobal('fetch', fetched)
  return fetched
}

afterEach(() => vi.unstubAllGlobals())

describe('a report from the page', () => {
  it('goes to the one project, whatever it says inside', async () => {
    const fetched = sentry()
    expect((await forwardReport(post(), DSN)).status).toBe(200)
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(fetched.mock.calls[0]![0]).toBe('https://o1.ingest.example/api/42/envelope/?sentry_key=key')
  })

  it('goes as it came, with nothing of who sent it', async () => {
    const fetched = sentry()
    await forwardReport(post('one\ntwo'), DSN)
    const { body, ...rest } = fetched.mock.calls[0]![1]
    expect(new TextDecoder().decode(body as ArrayBuffer)).toBe('one\ntwo')
    expect(rest).toEqual({ method: 'POST' })
  })

  it('brings back whether it arrived, and when to stop sending', async () => {
    const headers = { 'retry-after': '60', 'x-sentry-rate-limits': '60::organization', 'set-cookie': 'c=d' }
    sentry(new Response('{}', { status: 429, headers }))
    const answer = await forwardReport(post(), DSN)
    expect(answer.status).toBe(429)
    expect(Object.keys(headers).map((name) => answer.headers.get(name))).toEqual(['60', '60::organization', null])
  })

  it('is not taken without a project, by another method, or when it is far too big', async () => {
    const fetched = sentry()
    for (const none of [undefined, '']) expect((await forwardReport(post(), none)).status).toBe(404)
    expect((await forwardReport(new Request('https://open-arcs.dev/reports'), DSN)).status).toBe(405)
    expect((await forwardReport(post('x'.repeat(1_000_001)), DSN)).status).toBe(413)
    expect(fetched).not.toHaveBeenCalled()
  })

  it('is taken at /reports, beside the games', async () => {
    const fetched = sentry()
    const env = { GAMES: {} as never, SENTRY_DSN: DSN }
    expect((await worker.fetch(post(), env)).status).toBe(200)
    expect(fetched).toHaveBeenCalledTimes(1)
  })
})
