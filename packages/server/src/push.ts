/**
 * Turn notifications: telling a player whose page is closed that the game is waiting for them
 * (docs/17 section 7c).
 *
 * What a device is, which addresses a message may go to, what it says, and the sending. When to
 * send is each store's to run, because the delay needs a timer and a timer is the platform's.
 *
 * Nothing here is Cloudflare's. It is `fetch` and Web Crypto, so it runs on Node as it stands.
 */

import { buildPushPayload } from '@block65/webcrypto-web-push'

/**
 * How long a seat is asked for before its devices are told. Long enough for an undo, or for a quick
 * answer that hands play straight back, to make the message unnecessary.
 */
export const PING_DELAY = 20_000

/** The most devices one seat keeps. A sixth takes the place of the oldest. */
export const DEVICES_MAX = 5

/** How long a push service holds a message for a device that is off, in seconds. */
const HELD_FOR = 24 * 60 * 60

/** How long one push service may take to answer. The object is awake, and billed, until it does. */
const SEND_TIMEOUT = 10_000

/** Who a push service should ask about our messages. It takes a site or an email address. */
const CONTACT = 'https://open-arcs.dev'

/**
 * One browser that asked to be told, for one seat. The first three are the browser's own
 * `PushSubscription`; the rest say which game a message is about and where to open it.
 */
export interface Device {
  /** Where to send. Anyone who has it could try to, so it is never read back to a client. */
  readonly endpoint: string
  readonly p256dh: string
  readonly auth: string
  /** The origin the player's page was served from. */
  readonly site: string
  readonly gameId: string
}

/** Sends one message to one device. A store without one sends nothing. */
export interface PushService {
  /** The public half of the signing key. A browser needs it to register. */
  readonly key: string
  /** Whether the device still exists. Never throws: a message that fails is only a missed one. */
  send(device: Device, message: string): Promise<boolean>
}

/** The push services of Chrome and the browsers built on it, and of Firefox. */
const HOSTS: readonly string[] = ['fcm.googleapis.com', 'updates.push.services.mozilla.com']

/** Safari's, and Edge's on Windows, which are any host under these. */
const DOMAINS: readonly string[] = ['.push.apple.com', '.notify.windows.com']

/**
 * Whether an address is a browser's push service. The server posts to whatever address a device
 * gives, so without this anyone with a seat could have it post anywhere they liked.
 */
function isPushService(endpoint: string): boolean {
  if (endpoint.length > 2048 || !URL.canParse(endpoint)) return false
  const url = new URL(endpoint)
  const plain = url.protocol === 'https:' && url.port === '' && url.username === '' && url.password === ''
  return plain && (HOSTS.includes(url.hostname) || DOMAINS.some((domain) => url.hostname.endsWith(domain)))
}

/** 65 bytes and 16 bytes, as a browser writes them. */
const P256DH = /^[\w-]{87}=?$/
const AUTH = /^[\w-]{22}(==)?$/

/** A device from a `PushSubscription` as JSON, or `undefined` if it is not one we would send to. */
export function deviceFrom(raw: unknown, site: string, gameId: string): Device | undefined {
  if (typeof raw !== 'object' || raw === null) return undefined
  const { endpoint, keys } = raw as { endpoint?: unknown; keys?: unknown }
  if (typeof endpoint !== 'string' || !isPushService(endpoint)) return undefined
  if (typeof keys !== 'object' || keys === null) return undefined
  const { p256dh, auth } = keys as { p256dh?: unknown; auth?: unknown }
  if (typeof p256dh !== 'string' || !P256DH.test(p256dh)) return undefined
  if (typeof auth !== 'string' || !AUTH.test(auth)) return undefined
  return { endpoint, p256dh, auth, site, gameId }
}

/** A seat's devices with one more, newest last. One it already has moves to the end. */
export function withDevice(devices: readonly Device[], device: Device): readonly Device[] {
  return [...devices.filter((d) => d.endpoint !== device.endpoint), device].slice(-DEVICES_MAX)
}

/**
 * What a device is sent, in the form of Declarative Web Push. Safari shows that by itself. Other
 * browsers hand it to the page's service worker, which shows what `notification` says.
 *
 * The link carries no seat token. The browser that registered remembers its own seat
 * (`apps/web/src/multiplayer/link.ts`), so the credential never leaves it.
 */
export function turnMessage(device: Device, who: string): string {
  return JSON.stringify({
    web_push: 8030,
    notification: {
      title: 'Your turn in Arcs',
      body: `${who.charAt(0).toUpperCase()}${who.slice(1)}, the table is waiting for you.`,
      navigate: `${device.site}/#/g/${encodeURIComponent(device.gameId)}`,
      // One notification per game: a new one takes the last one's place, and still makes a sound.
      tag: device.gameId,
      renotify: true,
    },
  })
}

/** Tell every one of a seat's devices. Answers with those that no longer exist, to be forgotten. */
export async function sendPing(push: PushService, devices: readonly Device[], who: string): Promise<readonly Device[]> {
  const exists = await Promise.all(devices.map((device) => push.send(device, turnMessage(device, who))))
  return devices.filter((_, i) => !exists[i])
}

/**
 * Web Push, signed with `keys`: what `scripts/vapid-keys.ts` writes, a JSON object with a
 * `publicKey` and a `privateKey`. Without them there is no push service and notifications are off,
 * which is also what a malformed value gets: a bad secret must not stop anybody's game.
 */
export function webPush(keys: string | undefined): PushService | undefined {
  if (keys === undefined) return undefined
  let publicKey: unknown
  let privateKey: unknown
  try {
    ;({ publicKey, privateKey } = JSON.parse(keys) as { publicKey?: unknown; privateKey?: unknown })
  } catch {
    /* said below */
  }
  if (typeof publicKey !== 'string' || typeof privateKey !== 'string') {
    console.error('VAPID_KEYS is not a key pair, so notifications are off')
    return undefined
  }
  const vapid = { subject: CONTACT, publicKey, privateKey }
  return {
    key: publicKey,
    async send(device, message) {
      const { endpoint, p256dh, auth } = device
      try {
        const request = await buildPushPayload(
          // A topic is at most 32 characters, which is a game id without its hyphens. A message
          // still waiting for a device that is off is replaced by the next one about the same game.
          { data: message, options: { ttl: HELD_FOR, urgency: 'high', topic: device.gameId.replaceAll('-', '') } },
          { endpoint, expirationTime: null, keys: { p256dh, auth } },
          vapid,
        )
        const res = await fetch(endpoint, { ...request, signal: AbortSignal.timeout(SEND_TIMEOUT) })
        // The host alone: the rest of the address is the device's.
        if (!res.ok) console.error(`${new URL(endpoint).host} answered a push with ${res.status}`)
        return res.status !== 404 && res.status !== 410
      } catch (error) {
        console.error(`A push to ${new URL(endpoint).host} failed: ${String(error)}`)
        return true
      }
    },
  }
}
