/**
 * What the site sends its maintainer (`instrument.ts`, `reports.ts`) and the window a player writes
 * in (`Report.tsx`). The first thing tested is what must never leave: the link that is a player's
 * only key to their seat, and the players' names.
 *
 * That a report arrives needs a browser and a server, and was checked with them (docs/33).
 */

import { readFileSync } from 'node:fs'

import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'

const sent = vi.hoisted(() => ({
  feedback: vi.fn(async (_report: Record<string, unknown>, _hint: Record<string, unknown>) => 'id'),
  crash: vi.fn((_error: unknown, _info: unknown) => 'the-crash'),
  init: vi.fn(),
  on: true,
}))
vi.mock('@sentry/react', async (original) => ({
  ...(await original<typeof import('@sentry/react')>()),
  sendFeedback: sent.feedback,
  captureReactException: sent.crash,
  init: sent.init,
}))

import { loadGame, serializeGame, startGame } from '@arcs/engine'
import { CrashGuard } from '../src/components/CrashGuard.js'
import { ReportButton, ReportWindow } from '../src/components/Report.js'
import { OPTIONS, clean, cleaned, reportsOn } from '../src/instrument.js'
import { gameRegistry } from '../src/registry.js'
import { gameToSend, sendReport } from '../src/reports.js'
import { store } from '../src/store.js'

const GAME = '47aba44f-2fe3-4e34-ab77-b04ce9ecea74'
const SEAT = 'fffcd3ab-144f-4e48-b330-ededaa8a7e0b'
const source = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8')

const options = { board: 'Board3Frontiers', factions: ['red', 'yellow', 'blue'], seed: 3 } as const
const named = { ...options, names: { red: 'Alex', blue: 'Sam' } }
const playing = (): void => {
  vi.spyOn(store, 'toJSON').mockReturnValue(serializeGame(named, startGame(named, gameRegistry())))
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('what leaves the page', () => {
  it('has no game or seat from an address, wherever it is', () => {
    const event = {
      request: { url: `https://open-arcs.dev/#/g/${GAME}/s/${SEAT}` },
      spans: [{ name: `GET /games/${GAME}/actions`, data: [`/games/${GAME}?since=4`, `#/g/${GAME}`] }],
      message: `my link is https://open-arcs.dev/#/g/${GAME}/s/${SEAT} and it broke`,
    }
    const left = clean(event)
    expect(JSON.stringify(left)).not.toMatch(new RegExp(`${GAME}|${SEAT}`))
    expect(left.request.url).toBe('https://open-arcs.dev/#/g/-/s/-')
    expect(left.spans[0]).toEqual({ name: 'GET /games/-/actions', data: ['/games/-?since=4', '#/g/-'] })
    expect(left.message).toBe('my link is https://open-arcs.dev/#/g/-/s/- and it broke')
  })

  it("has no label from the page, which may hold a player's name", () => {
    const where = `div.boards > button.pb-name[aria-label="Alex's board"][type="button"] > img[alt="Alex"]`
    expect(clean(where)).toBe('div.boards > button.pb-name[type="button"] > img')
    // A name can have anything in it.
    expect(clean('button[title="Al"]ex\'s ships"] > svg')).toBe('button > svg')
  })

  it('is otherwise as it was', () => {
    const bytes = new Uint8Array([1, 2])
    const event = { at: 3, ok: true, none: null, nothing: undefined, url: '/game-assets/arcs-gates.webp', bytes }
    expect(clean(event)).toEqual(event)
    expect(clean(event).bytes).toBe(bytes)
  })

  it('is cleaned by the transport, so that nothing goes around it', async () => {
    const send = vi.fn(async () => ({ statusCode: 200 }))
    const transport = cleaned(() => ({ send, flush: async () => true }))({} as never)
    const envelope = [{}, [[{ type: 'event' }, { request: { url: `/#/g/${GAME}/s/${SEAT}` } }]]]
    expect(await transport.send(envelope as never)).toEqual({ statusCode: 200 })
    expect(send).toHaveBeenCalledWith([{}, [[{ type: 'event' }, { request: { url: '/#/g/-/s/-' } }]]])
    expect(source('../src/instrument.ts')).toContain('transport: cleaned(Sentry.makeFetchTransport)')
  })

  it('comes only from the parts of Sentry that are named, with no one in it', () => {
    expect(OPTIONS.defaultIntegrations).toBe(false)
    expect((OPTIONS.integrations as { name: string }[]).map((i) => i.name)).toEqual([
      'EventFilters',
      'FunctionToString',
      'BrowserApiErrors',
      'GlobalHandlers',
      'LinkedErrors',
      'Dedupe',
      'HttpContext',
      'BrowserTracing',
    ])
    expect(OPTIONS.dataCollection).toEqual({
      userInfo: false,
      cookies: false,
      httpHeaders: { request: { allow: ['User-Agent'] }, response: false },
      httpBodies: [],
      urlQueryParams: false,
    })
  })
})

describe('a build with no DSN', () => {
  it('starts nothing and offers no report', async () => {
    vi.resetModules()
    await import('../src/instrument.js')
    expect(reportsOn()).toBe(false)
    expect(sent.init).not.toHaveBeenCalled()
    expect(renderToStaticMarkup(createElement(ReportButton, { className: 'ghost', children: 'Report' }))).toBe('')
  })
})

describe('a build with one', () => {
  const built = async (env: Record<string, string>): Promise<Record<string, unknown>> => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value)
    vi.resetModules()
    await import('../src/instrument.js')
    vi.unstubAllEnvs()
    return sent.init.mock.calls[0]![0] as Record<string, unknown>
  }

  it("goes by the site's own server where there is one", async () => {
    const on = { VITE_SENTRY_DSN: 'https://k@s.example/1', VITE_SENTRY_RELEASE: 'abc', VITE_MULTIPLAYER_URL: '' }
    const started = await built({ ...on, VITE_SENTRY_ENVIRONMENT: 'production' })
    expect(started).toMatchObject({ dsn: on.VITE_SENTRY_DSN, release: 'abc', environment: 'production' })
    expect(started).toMatchObject({ tunnel: '/reports', tracesSampleRate: 0.1 })
  })

  it('goes straight to Sentry from GitHub Pages, which has none', async () => {
    const started = await built({ VITE_SENTRY_DSN: 'https://k@s.example/1', VITE_SENTRY_ENVIRONMENT: 'pages' })
    expect(started).not.toHaveProperty('tunnel')
    expect(started).toMatchObject({ tracesSampleRate: 0.1 })
  })

  it('measures every visit to UAT', async () => {
    expect(await built({ VITE_SENTRY_DSN: 'https://k@s.example/1', VITE_SENTRY_ENVIRONMENT: 'uat' })).toMatchObject({
      tracesSampleRate: 1,
    })
  })
})

describe('the game that goes with a report', () => {
  it('is the save on screen with no names, and opens', () => {
    playing()
    const game = gameToSend()!
    expect(game).not.toMatch(/Alex|Sam/)
    expect(JSON.parse(game)).toEqual({ ...JSON.parse(store.toJSON()!), options })
    expect(loadGame(game, gameRegistry()).result.state.factions).toEqual(options.factions)
  })

  it('is left out where there is none', () => {
    vi.spyOn(store, 'toJSON').mockReturnValue(null)
    expect(gameToSend()).toBeNull()
  })
})

describe('sending a report', () => {
  it('sends the words, the game, the seat and the size of the screen', async () => {
    vi.stubGlobal('window', { innerWidth: 390, innerHeight: 844 })
    vi.spyOn(store, 'seatView').mockReturnValue({ kind: 'seat', faction: 'blue' })
    playing()
    await sendReport('It stopped')
    const [report, hint] = sent.feedback.mock.calls[0]!
    expect(report).toEqual({ message: 'It stopped', tags: { screen: '390x844', seat: 'blue' } })
    expect(hint).toEqual({
      includeReplay: false,
      attachments: [{ filename: 'game.json', data: gameToSend(), contentType: 'application/json' }],
    })
  })

  it('goes with the crash that is on screen, which was reported by itself', async () => {
    vi.stubGlobal('window', { innerWidth: 1, innerHeight: 1 })
    vi.spyOn(store, 'toJSON').mockReturnValue(null)
    const error = new Error('no')
    new CrashGuard({ children: null }).componentDidCatch(error, { componentStack: 'in App' })
    expect(sent.crash).toHaveBeenCalledWith(error, { componentStack: 'in App' })
    await sendReport('It stopped')
    expect(sent.feedback.mock.calls[0]![0]).toMatchObject({ associatedEventId: 'the-crash' })
    expect(sent.feedback.mock.calls[0]![1]).toMatchObject({ attachments: [] })
  })
})

describe('the report window', () => {
  const draw = (props: Partial<Parameters<typeof ReportWindow>[0]>): string => {
    const none = (): void => undefined
    const all = { stage: 'writing', text: '', withGame: true, onText: none, onSend: none, onClose: none } as const
    return renderToStaticMarkup(createElement(ReportWindow, { ...all, ...props }))
  }
  const words = (html: string): string => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ')

  it('asks for nothing but what happened', () => {
    const html = draw({})
    expect(html.match(/<(input|textarea|select)/g)).toEqual(['<textarea'])
    expect(words(html)).toContain('Your game is sent too, without names.')
    expect(words(html)).toContain('Reports may be raised on GitHub, which is public, so leave out personal details.')
  })

  it('does not speak of a game where there is none', () => {
    expect(words(draw({ withGame: false }))).not.toContain('Your game')
  })

  it('sends only what has been written, and once', () => {
    const disabled = (html: string): boolean => /<button type="submit"[^>]*disabled/.test(html)
    expect(disabled(draw({ text: '  ' }))).toBe(true)
    expect(disabled(draw({ text: 'It stopped' }))).toBe(false)
    expect(disabled(draw({ text: 'It stopped', stage: 'sending' }))).toBe(true)
  })

  it('says whether it arrived, and keeps the words if it did not', () => {
    expect(words(draw({ stage: 'sent' }))).toBe('Report a problemSent. Thanks.Close')
    const failed = draw({ stage: 'failed', text: 'It stopped' })
    expect(words(failed)).toContain('It could not be sent. Try again, or raise it on GitHub.')
    expect(failed).toContain('>It stopped</textarea>')
  })
})

describe('where it is', () => {
  it('starts before anything else on the page', () => {
    expect(source('../src/main.tsx').startsWith("import './instrument.js'\n")).toBe(true)
  })

  it('is in the game menu, on the page that could not be drawn, and on the start screen', () => {
    const app = source('../src/App.tsx')
    const menu = app.slice(app.indexOf('id="game-menu"'), app.indexOf('{namesOpen && seatView'))
    expect(menu).toContain('<ReportButton className="ghost" title="Report a problem">')
    expect(source('../src/components/CrashGuard.tsx')).toContain('<ReportButton ')
    expect(source('../src/components/Attribution.tsx')).toContain('<ReportButton ')
  })

  it('is a mark in the bar, which has no room for the word, and the word in the menu', () => {
    const css = source('../src/styles.css')
    expect(css).toMatch(/\.menu-toggle,\n\.topbar \.menu-only \{\n {2}display: none;/)
    expect(css).toMatch(/\.topbar \.bar-only \{\n {2}display: block;/)
    const small = css.slice(css.indexOf('.toolbar-menu.open {'))
    expect(small).toMatch(/\.topbar \.menu-only \{\n {4}display: block;\n {2}\}\n {2}\.topbar \.bar-only \{\n {4}display: none;/)
  })
})
