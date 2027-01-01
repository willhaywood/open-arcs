/**
 * The page's half of turn notifications (docs/17 section 7c): saying whose turn is next, saying that
 * the player is here, turning it on and off in a browser, and showing what arrives.
 *
 * The games are played against `handle` and `MemoryStore`, so who is told is the server's own
 * answer. The browser is a stand-in, and what a real one does with it is in docs/17.
 */

import { readFileSync } from 'node:fs'

import { applyExternal, encodeAction, startGame } from '@arcs/engine'
import type { Action, NewGameOptions } from '@arcs/engine'
import { MemoryStore, PING_DELAY, handle, turnMessage } from '@arcs/server'
import type { Device, PushService } from '@arcs/server'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { NotifyButton } from '../src/components/NotifyButton.js'
import { leadsElsewhere, linkFor, parseLink, showSeat } from '../src/multiplayer/link.js'
import { dismiss, isNotified, turnOff, turnOn } from '../src/multiplayer/notify.js'
import type { NotifySeat } from '../src/multiplayer/notify.js'
import { POLL_MS } from '../src/multiplayer/session.js'
import { gameRegistry } from '../src/registry.js'
import { store } from '../src/store.js'

const API = 'https://arcs.test'
const SEATS = ['red', 'yellow', 'blue']
const OPTIONS = { board: 'Board3MixUp', factions: SEATS, seed: 5 } as NewGameOptions

const phone = (name: string): PushSubscriptionJSON => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: { p256dh: 'B'.repeat(87), auth: 'A'.repeat(22) },
})

afterEach(() => {
  store.leaveSession()
  store.reset()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('a joined game', () => {
  /** Who was told, by the last part of the device's address, and the requests the page made. */
  let told: string[]
  let requests: { path: string; body: Record<string, unknown> }[]
  let server: MemoryStore
  let game: Awaited<ReturnType<MemoryStore['create']>>

  const post = (path: string, body: unknown): Promise<Response> =>
    handle(new Request(`${API}/games/${game.gameId}${path}`, { method: 'POST', body: JSON.stringify(body) }), server)
  const token = (faction: string): string => game.seats.find((s) => s.faction === faction)!.seatToken
  const join = (faction: string): Promise<void> => store.joinSession(API, { gameId: game.gameId, seatToken: token(faction) })
  /** Who the game on screen is waiting on, and what they may do. */
  const ask = (): { faction: string; actions: readonly Action[] } => {
    const cont = store.getSnapshot()!.continue
    if (cont.kind !== 'ask') throw new Error(`Nobody is asked: ${cont.kind}`)
    return cont
  }
  const seen = (): number => requests.filter((r) => r.path === '/seen').length

  async function serve(push?: PushService): Promise<void> {
    server = new MemoryStore(push)
    game = await server.create(OPTIONS, SEATS)
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
      const path = input.slice(input.indexOf(game.gameId) + game.gameId.length)
      if (init?.method === 'POST') requests.push({ path, body: JSON.parse(init.body as string) as Record<string, unknown> })
      return handle(new Request(input, init), server)
    })
    for (const seat of SEATS) await post('/notify', { seatToken: token(seat), device: phone(seat), on: true })
    // Watching, to begin with.
    await store.joinSession(API, { gameId: game.gameId })
  }

  beforeEach(async () => {
    vi.useFakeTimers()
    told = []
    requests = []
    await serve({
      key: 'the-key',
      send: async (device: Device) => {
        told.push(device.endpoint.split('/').at(-1)!)
        return true
      },
    })
  })

  it('tells whoever each move leaves the game waiting on, and nobody while one player goes on', async () => {
    const handovers: string[] = []
    let wentOn = 0
    for (let i = 0; i < 100; i++) {
      const mover = ask().faction
      await join(mover)
      await store.apply(ask().actions[0]!)
      const next = ask().faction
      expect(requests.at(-1)).toMatchObject({ path: '/actions', body: { next } })
      if (next === mover) wentOn += 1
      else handovers.push(next)
      await vi.advanceTimersByTimeAsync(PING_DELAY)
      expect(told).toEqual(handovers)
    }
    expect(new Set(handovers)).toEqual(new Set(SEATS))
    expect(wentOn).toBeGreaterThan(5)
  })

  it('says the player is here once, and only when the game is waiting on them', async () => {
    const first = ask().faction
    await join(first)
    // Not by being open: that says nothing of whether anybody is at the screen.
    expect(seen()).toBe(0)
    store.here()
    store.here()
    expect(seen()).toBe(1)

    await join(SEATS.find((s) => s !== first)!)
    store.here()
    expect(seen()).toBe(1)
  })

  it.each([
    ['is not told once they show', true, []],
    ['is told if they do not', false, ['told']],
  ])('works by polling, where there is no socket: a player %s', async (_, shows, expected) => {
    // The first player's moves, up to the one that hands play over.
    const mover = ask().faction
    const moves: { action: string; next: string }[] = []
    let r = startGame(OPTIONS, gameRegistry())
    let next = mover
    while (next === mover) {
      const action = (r.continue as { actions: Action[] }).actions[0]!
      r = applyExternal(r, action, gameRegistry())
      next = (r.continue as { faction: string }).faction
      moves.push({ action: encodeAction(action), next })
    }
    await join(next)
    for (const [i, move] of moves.entries()) {
      expect((await post('/actions', { seatToken: token(mover), expectedLength: i, takeBacks: 0, ...move })).status).toBe(200)
    }
    await vi.advanceTimersByTimeAsync(POLL_MS)
    expect(ask().faction).toBe(next)
    if (shows) store.here()
    await vi.advanceTimersByTimeAsync(PING_DELAY)
    expect(told).toEqual(expected.map(() => next))
  })

  it('asks nothing of a server that sends no notifications', async () => {
    await serve()
    await join(ask().faction)
    expect(store.notifySeat()?.pushKey).toBeUndefined()
    store.here()
    expect(seen()).toBe(0)
  })

  it('goes by what the socket says', async () => {
    let socket: { onmessage: (e: { data: string }) => void } | undefined
    vi.stubGlobal('location', { href: API })
    vi.stubGlobal(
      'WebSocket',
      class {
        onmessage = (): void => {}
        constructor() {
          socket = this
        }
        close(): void {}
      },
    )
    const mover = ask().faction
    const other = SEATS.find((s) => s !== mover)!
    await join(other)
    const say = (ping?: string | readonly string[]): void => socket!.onmessage({ data: JSON.stringify({ from: 0, entries: [], takeBacks: 0, ping }) })
    say(mover)
    store.here()
    expect(seen()).toBe(0)
    say(other)
    store.here()
    expect(seen()).toBe(1)
    // Play moved on before the player showed, so there is nothing left to stop.
    say(other)
    say()
    store.here()
    expect(seen()).toBe(1)
    // A list, where several are about to be told.
    const third = SEATS.find((s) => s !== mover && s !== other)!
    say([mover, third])
    store.here()
    expect(seen()).toBe(1)
    say([mover, other])
    store.here()
    expect(seen()).toBe(2)
  })
})

/** A browser that can receive, as far as `notify.ts` and the bell use one. */
function browser(permission: NotificationPermission = 'granted') {
  const kept = new Map<string, string>()
  const shown: { tag: string; close: () => void }[] = []
  const it = {
    asked: 0,
    registered: [] as string[],
    subscription: null as null | { key: string; toJSON: () => PushSubscriptionJSON; unsubscribe: () => Promise<boolean> },
    shown,
    kept,
    broken: false,
  }
  const pushManager = {
    getSubscription: async () => it.subscription,
    subscribe: async ({ userVisibleOnly, applicationServerKey: key }: { userVisibleOnly: boolean; applicationServerKey: string }) => {
      if (it.broken || !userVisibleOnly) throw new Error('no push service')
      // A browser refuses a second key while it has a subscription for the first.
      if (it.subscription !== null && it.subscription.key !== key) throw new Error('InvalidStateError')
      it.subscription ??= {
        key,
        toJSON: () => phone(key),
        unsubscribe: async () => {
          it.subscription = null
          return true
        },
      }
      return it.subscription
    },
  }
  const registration = {
    pushManager,
    getNotifications: async ({ tag }: { tag: string }) => shown.filter((n) => n.tag === tag),
  }
  const Notification = {
    permission: 'default' as NotificationPermission,
    requestPermission: async () => {
      it.asked += 1
      Notification.permission = permission
      return permission
    },
  }
  vi.stubGlobal('window', { PushManager: class {}, Notification })
  vi.stubGlobal('Notification', Notification)
  vi.stubGlobal('navigator', {
    serviceWorker: {
      register: async (url: string) => it.registered.push(url),
      ready: Promise.resolve(registration),
      getRegistration: async () => (it.registered.length === 0 ? undefined : registration),
    },
  })
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  })
  return Object.assign(it, { Notification })
}

function seat(pushKey: string | undefined = 'the-key'): NotifySeat & { sent: [string | undefined, boolean][] } {
  const sent: [string | undefined, boolean][] = []
  return {
    link: { gameId: 'a-game', seatToken: 'a-seat' },
    faction: 'red',
    pushKey,
    sent,
    notify: async (device, on) => void sent.push([device.endpoint, on]),
  }
}

describe('turning it on', () => {
  it('subscribes this browser, tells the game, and remembers it', async () => {
    const b = browser()
    const s = seat()
    expect(isNotified(s)).toBe(false)
    expect(await turnOn(s)).toBe('granted')
    expect(b.registered).toEqual(['/sw.js'])
    expect(s.sent).toEqual([[phone('the-key').endpoint, true]])
    expect(isNotified(s)).toBe(true)
    // The other seats and games are not on because this one is.
    expect(isNotified({ ...s, faction: 'blue' })).toBe(false)
    expect(isNotified({ ...s, link: { gameId: 'another' } })).toBe(false)
  })

  it.each(['denied', 'default'] as const)('does nothing when permission is %s', async (permission) => {
    const b = browser(permission)
    const s = seat()
    expect(await turnOn(s)).toBe(permission)
    expect([b.registered, s.sent, isNotified(s)]).toEqual([[], [], false])
  })

  it('subscribes again when the signing key has changed', async () => {
    browser()
    await turnOn(seat('old-key'))
    const s = seat('new-key')
    await turnOn(s)
    expect(s.sent).toEqual([[phone('new-key').endpoint, true]])
  })

  it('is not on when the browser or the server cannot', async () => {
    const b = browser()
    b.broken = true
    await expect(turnOn(seat())).rejects.toThrow('no push service')
    b.broken = false
    const refused = { ...seat(), notify: () => Promise.reject(new Error('400')) }
    await expect(turnOn(refused)).rejects.toThrow('400')
    expect(isNotified(refused)).toBe(false)
  })

  it('is off once the player withdraws permission', async () => {
    const b = browser()
    const s = seat()
    await turnOn(s)
    b.Notification.permission = 'denied'
    expect(isNotified(s)).toBe(false)
  })
})

describe('turning it off', () => {
  it('stops this game and leaves the others their subscription', async () => {
    const b = browser()
    const s = seat()
    await turnOn(s)
    await turnOff(s)
    expect(s.sent.at(-1)).toEqual([phone('the-key').endpoint, false])
    expect(isNotified(s)).toBe(false)
    expect(b.subscription).not.toBeNull()
  })

  it('is still on if the server was not told', async () => {
    browser()
    const s = seat()
    await turnOn(s)
    await expect(turnOff({ ...s, notify: () => Promise.reject(new Error('offline')) })).rejects.toThrow('offline')
    expect(isNotified(s)).toBe(true)
  })
})

describe('the bell', () => {
  const bell = (s: NotifySeat | null): string => renderToStaticMarkup(createElement(NotifyButton, { seat: s }))

  it('is there for a seat that could be told, and says whether it is', async () => {
    browser()
    const s = seat()
    expect(bell(s)).toContain('aria-pressed="false"')
    await turnOn(s)
    expect(bell(s)).toContain('aria-pressed="true"')
  })

  it('is not there where it could do nothing', () => {
    browser()
    expect(bell(null)).toBe('')
    expect(bell({ ...seat(), faction: null })).toBe('')
    expect(bell({ ...seat(), pushKey: undefined })).toBe('')
    vi.stubGlobal('window', { Notification: {} })
    expect(bell(seat())).toBe('')
  })
})

describe('an iPhone or iPad', () => {
  const bell = (s: NotifySeat): string => renderToStaticMarkup(createElement(NotifyButton, { seat: s }))

  it('has a bell in a tab, which says what to do instead of turning on', () => {
    vi.stubGlobal('window', {})
    vi.stubGlobal('navigator', { standalone: false })
    expect(bell(seat())).toContain('aria-expanded="false"')
    expect(bell(seat())).not.toContain('aria-pressed')
    expect(bell({ ...seat(), faction: null })).toBe('')
    expect(bell({ ...seat(), pushKey: undefined })).toBe('')
  })

  it('has the usual bell on the Home Screen, and none there if it is too old to be told', () => {
    browser()
    vi.stubGlobal('navigator', { ...navigator, standalone: true })
    expect(bell(seat())).toContain('aria-pressed="false"')
    vi.stubGlobal('window', {})
    expect(bell(seat())).toBe('')
  })

  it('makes its icon from an address that has the seat', () => {
    const history = { replaceState: vi.fn() }
    vi.stubGlobal('window', { history })
    const link = { gameId: 'a-game', seatToken: 'a-seat' }
    showSeat(link)
    expect(parseLink(history.replaceState.mock.calls[0]![2] as string)).toEqual(link)
  })

  // iOS opens a manifest's `start_url` in place of that address, and nobody's seat is there.
  it('is given no manifest', () => {
    const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    expect(page).not.toMatch(/<link[^>]*rel="manifest"/)
    expect(page).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
    const icon = /rel="apple-touch-icon"[^>]*href="%BASE_URL%game-assets\/([^"]+)"/.exec(page)![1]!
    // The color type in a PNG's header: 2 is without alpha, which iOS would fill in with white.
    expect(readFileSync(new URL(`../../../assets/images/${icon}`, import.meta.url))[25]).toBe(2)
  })
})

describe('a message that arrives', () => {
  const device = { endpoint: '', p256dh: '', auth: '', site: API, gameId: 'a-game' }
  const link = linkFor(API, 'a-game')

  /** `sw.js` as the browser runs it, with the site's open tabs. */
  function worker(tabs: string[] = []) {
    const heard: Record<string, (event: unknown) => void> = {}
    const did: unknown[][] = []
    const self = {
      addEventListener: (type: string, listener: (event: unknown) => void) => (heard[type] = listener),
      registration: { showNotification: async (...args: unknown[]) => did.push(['show', ...args]) },
      clients: {
        matchAll: async () => tabs.map((url) => ({ url, focus: async () => did.push(['focus', url]) })),
        openWindow: async (url: string) => did.push(['open', url]),
      },
    }
    new Function('self', readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'))(self)
    const fire = async (type: string, event: object): Promise<void> => {
      let done: unknown
      heard[type]!({ ...event, waitUntil: (p: unknown) => (done = p) })
      await done
    }
    return { did, heard, fire }
  }

  it("is the game's link, with no seat in it", () => {
    const { notification } = JSON.parse(turnMessage(device, 'red')) as { notification: { navigate: string } }
    expect(notification.navigate).toBe(link)
    expect(parseLink(new URL(link).hash)).toEqual({ gameId: 'a-game' })
  })

  it('is shown as the server wrote it, one to a game', async () => {
    const w = worker()
    await w.fire('push', { data: { json: () => JSON.parse(turnMessage(device, 'red')) as unknown } })
    expect(w.did).toEqual([
      [
        'show',
        'Your turn in Arcs',
        {
          body: 'Red, the table is waiting for you.',
          tag: 'a-game',
          renotify: true,
          icon: 'game-assets/favicon-180.png',
          data: link,
        },
      ],
    ])
    expect(readFileSync(new URL('../../../assets/images/favicon-180.png', import.meta.url)).length).toBeGreaterThan(0)
  })

  it.each([
    ['the tab with the game', [`${API}/`, linkFor(API, 'a-game', 'a-seat')], ['focus', linkFor(API, 'a-game', 'a-seat')]],
    ['a tab that opened from a notification', [link], ['focus', link]],
    ['a new tab, and not one with another game', [linkFor(API, 'a-game-2', 'a-seat'), `${API}/`], ['open', link]],
  ])('opens %s', async (_, tabs, expected) => {
    const w = worker(tabs)
    const close = vi.fn()
    await w.fire('notificationclick', { notification: { data: link, close } })
    expect(close).toHaveBeenCalled()
    expect(w.did).toEqual([expected])
  })

  it('leaves the page to load as it always did', () => {
    expect(Object.keys(worker().heard).sort()).toEqual(['notificationclick', 'push'])
  })

  it('is taken down when the player is looking at its game', async () => {
    const b = browser()
    const close = vi.fn()
    const other = vi.fn()
    b.shown.push({ tag: 'a-game', close }, { tag: 'another', close: other })
    // Never asked for notifications: there is no worker, and nothing to take down.
    await dismiss('a-game')
    expect(close).not.toHaveBeenCalled()
    await turnOn(seat())
    await dismiss('a-game')
    expect(close).toHaveBeenCalledOnce()
    expect(other).not.toHaveBeenCalled()
  })
})

describe('a link followed in an open page', () => {
  it('leads elsewhere only for another game, or another seat in this one', () => {
    const open = { gameId: 'a-game', seatToken: 'a-seat' }
    expect(leadsElsewhere('#/g/a-game', open)).toBe(false)
    expect(leadsElsewhere('#/g/a-game/s/a-seat', open)).toBe(false)
    expect(leadsElsewhere('', open)).toBe(false)
    expect(leadsElsewhere('#/g/a-game/s/another', open)).toBe(true)
    expect(leadsElsewhere('#/g/another', open)).toBe(true)
    // A local game, which has no link of its own.
    expect(leadsElsewhere('#/g/a-game', null)).toBe(true)
    expect(leadsElsewhere('', null)).toBe(false)
  })
})
