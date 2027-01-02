/**
 * What the site tells its maintainer: crashes, page speed, and what a player writes in the report
 * window (docs/33). All of it goes to Sentry, and only from a build that is given a DSN, so a
 * `npm run dev` and somebody else's copy of the site send nothing.
 *
 * `main.tsx` imports this before anything else, and it brings in nothing of the game's, so that
 * what goes wrong as the rest loads is reported too.
 *
 * A seat's link is its only key (`multiplayer/link.ts`), and Sentry puts the page's address in
 * nearly everything. So what may leave is settled in two places here, and not at each call:
 *
 *   - `OPTIONS` names every part of Sentry that runs, in place of its defaults, so a new version of
 *     it cannot begin to collect something else. There is no recording of the screen, no trail of
 *     clicks and console lines, and no cookies, addresses of other pages, or IP address.
 *   - `cleaned` goes over each message as it leaves, whatever made it.
 */

import * as Sentry from '@sentry/react'
import type { BrowserOptions } from '@sentry/react'

import { MULTIPLAYER_URL } from './multiplayer/config.js'

const DSN: string | undefined = import.meta.env.VITE_SENTRY_DSN
const ENVIRONMENT: string = import.meta.env.VITE_SENTRY_ENVIRONMENT ?? 'development'
const RELEASE: string | undefined = import.meta.env.VITE_SENTRY_RELEASE

/** Whether this build reports anything, and so whether to offer the report window. */
export const reportsOn = (): boolean => DSN !== undefined && DSN !== ''

/** A game's place in an address: the page's (`#/g/ID/s/SEAT`) or the server's (`/games/ID`). */
const GAME = /(\/g(?:ames)?\/)[^/?#\s"']+(?:(\/s\/)[^/?#\s"']+)?/g

/** An element's label in Sentry's name for it, such as `button[aria-label="Alex's board"]`. */
const LABEL = /\[(?:aria-label|name|title|alt)=".*?"\](?=$|\[| > )/gs

/** `value` without any game's link or any label from the page, all the way down. */
export function clean<T>(value: T): T {
  if (typeof value === 'string') {
    const text = value.replace(GAME, (_, place: string, seat?: string) => `${place}-${seat ? `${seat}-` : ''}`)
    return text.replace(LABEL, '') as T
  }
  if (Array.isArray(value)) return value.map(clean) as T
  // An attachment is bytes by now, and `gameToSend` has already been over it.
  if (typeof value !== 'object' || value === null || ArrayBuffer.isView(value)) return value
  return Object.fromEntries(Object.entries(value).map(([key, held]) => [key, clean(held)])) as T
}

type MakeTransport = NonNullable<BrowserOptions['transport']>

/** `make`'s transport, sending only what `clean` leaves. */
export const cleaned =
  (make: MakeTransport): MakeTransport =>
  (options) => {
    const transport = make(options)
    return { ...transport, send: (envelope) => transport.send(clean(envelope)) }
  }

export const OPTIONS: BrowserOptions = {
  environment: ENVIRONMENT,
  defaultIntegrations: false,
  integrations: [
    Sentry.eventFiltersIntegration(),
    Sentry.functionToStringIntegration(),
    Sentry.browserApiErrorsIntegration(),
    Sentry.globalHandlersIntegration(),
    Sentry.linkedErrorsIntegration(),
    Sentry.dedupeIntegration(),
    Sentry.httpContextIntegration(),
    // The page's own speed. Its requests are the game's moves, which are no measure of it.
    Sentry.browserTracingIntegration({ instrumentNavigation: false, traceFetch: false, traceXHR: false }),
  ],
  // One visit in ten where there are players, and every one where it is being tried.
  tracesSampleRate: ENVIRONMENT === 'production' || ENVIRONMENT === 'pages' ? 0.1 : 1,
  tracePropagationTargets: [],
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: { request: { allow: ['User-Agent'] }, response: false },
    httpBodies: [],
    urlQueryParams: false,
  },
  // Otherwise the nine visits in ten that are not measured would each send a note to say so.
  sendClientReports: false,
  transport: cleaned(Sentry.makeFetchTransport),
}

if (reportsOn()) {
  Sentry.init({
    ...OPTIONS,
    dsn: DSN,
    ...(RELEASE === undefined ? {} : { release: RELEASE }),
    // By way of the site's own server where there is one, as ad blockers stop Sentry's address.
    ...(MULTIPLAYER_URL === '' ? { tunnel: '/reports' } : {}),
  })
}
