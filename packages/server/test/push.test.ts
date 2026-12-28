/**
 * Web Push itself: which addresses are sent to, and that a browser could read what is sent.
 *
 * The second is done from the browser's side. The test holds the keys a browser would, stands in
 * for the push service, and decrypts the message by RFC 8291, checking the signature a push
 * service checks. So it says the message is right rather than that the library was called.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { deviceFrom, turnMessage, webPush } from '../src/push.js'
import type { Device } from '../src/push.js'
import { subscription } from './contract.js'

const GAME = '0b5cb5a4-6c0f-4b7e-9d53-0d7a3c1f2e88'

const encode = (bytes: ArrayBuffer | Uint8Array): string =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const decode = (text: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const utf8 = new TextEncoder()

/** What `scripts/vapid-keys.ts` makes. */
async function signingKeys(): Promise<string> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
  const publicKey = encode(await crypto.subtle.exportKey('raw', pair.publicKey))
  return JSON.stringify({ publicKey, privateKey: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d })
}

/** A browser: its device as the server holds it, and the reading of what arrives. */
async function browser(): Promise<{ device: Device; read: (body: Uint8Array<ArrayBuffer>) => Promise<string> }> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
  const own = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  const auth = crypto.getRandomValues(new Uint8Array(16))
  const json = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: encode(own), auth: encode(auth) } }

  const hkdf = async (salt: BufferSource, from: BufferSource, info: BufferSource, bytes: number): Promise<ArrayBuffer> => {
    const key = await crypto.subtle.importKey('raw', from, 'HKDF', false, ['deriveBits'])
    return crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8)
  }
  const read = async (body: Uint8Array<ArrayBuffer>): Promise<string> => {
    // RFC 8188's header: 16 bytes of salt, 4 of record size, then the sender's key and its length.
    const salt = body.slice(0, 16)
    const theirs = body.slice(21, 21 + body[20]!)
    const theirKey = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
    const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: theirKey }, pair.privateKey, 256)
    const info = new Uint8Array([...utf8.encode('WebPush: info\0'), ...own, ...theirs])
    const secret = await hkdf(auth, shared, info, 32)
    const key = await hkdf(salt, secret, utf8.encode('Content-Encoding: aes128gcm\0'), 16)
    const iv = await hkdf(salt, secret, utf8.encode('Content-Encoding: nonce\0'), 12)
    const aes = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt'])
    const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, body.slice(21 + body[20]!)))
    // Padding is zeros after a 2, which marks the end of the last record.
    return new TextDecoder().decode(plain.slice(0, plain.lastIndexOf(2)))
  }
  return { device: deviceFrom(json, 'https://arcs.test', GAME)!, read }
}

describe('deviceFrom', () => {
  const { keys } = subscription('x') as { keys: { p256dh: string; auth: string } }
  const at = (endpoint: unknown, its: unknown = keys): unknown =>
    deviceFrom({ endpoint, keys: its }, 'https://arcs.test', GAME)

  it("takes a subscription from each browser's push service", () => {
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc:def',
      'https://fcm.googleapis.com/wp/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/abc',
      'https://wns2-by3p.notify.windows.com/w/?token=abc',
    ]) {
      expect(at(endpoint), endpoint).toBeDefined()
    }
  })

  it('takes no other address, since the server will post to it', () => {
    for (const endpoint of [
      'https://example.com/fcm.googleapis.com',
      'https://fcm.googleapis.com.example.com/x',
      'https://evilpush.apple.com/x',
      'https://push.apple.com.example.com/x',
      'https://web.push-apple.com/x',
      'https://notfcm.googleapis.com/x',
      'http://fcm.googleapis.com/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pass@fcm.googleapis.com/x',
      'https://fcm.googleapis.com@example.com/x',
      `https://fcm.googleapis.com/${'x'.repeat(3000)}`,
      'localhost',
      7,
      undefined,
    ]) {
      expect(at(endpoint), String(endpoint)).toBeUndefined()
    }
  })

  it('takes no subscription whose keys are not keys', () => {
    const url = 'https://fcm.googleapis.com/fcm/send/abc'
    for (const bad of [null, {}, { ...keys, auth: 'short' }, { ...keys, p256dh: `${keys.p256dh}B` }, { p256dh: 1, auth: 2 }]) {
      expect(at(url, bad), JSON.stringify(bad)).toBeUndefined()
    }
    expect(deviceFrom(null, '', GAME)).toBeUndefined()
  })
})

describe('webPush', () => {
  const requests: { url: string; init: RequestInit }[] = []
  let status = 201

  beforeEach(() => {
    requests.length = 0
    status = 201
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      requests.push({ url, init })
      return new Response(null, { status })
    })
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sends a message the browser can read and nobody between them can', async () => {
    const { device, read } = await browser()
    const message = turnMessage(device, 'yellow')
    expect(await webPush(await signingKeys())!.send(device, message)).toBe(true)

    const { url, init } = requests[0]!
    expect(url).toBe(device.endpoint)
    expect(await read(init.body as Uint8Array<ArrayBuffer>)).toBe(message)
    expect(new TextDecoder().decode(init.body as Uint8Array<ArrayBuffer>)).not.toContain('yellow')
    // One topic per game, so a device that was off all evening gets one message and not ten.
    expect(init.headers).toMatchObject({ 'content-encoding': 'aes128gcm', urgency: 'high', ttl: '86400' })
    expect((init.headers as Record<string, string>)['topic']).toBe(GAME.replaceAll('-', ''))
  })

  it('signs it for that push service with the key the browser registered with', async () => {
    const { device } = await browser()
    const push = webPush(await signingKeys())!
    await push.send(device, 'x')
    const [, token, key] = /^vapid t=([^,]+), k=(.+)$/.exec(
      (requests[0]!.init.headers as Record<string, string>)['authorization']!,
    )!
    expect(key).toBe(push.key)

    const [header, claims, signature] = token!.split('.')
    const signer = await crypto.subtle.importKey('raw', decode(key!), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    const signed = utf8.encode(`${header}.${claims}`)
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, signer, decode(signature!), signed)).toBe(true)
    const { aud, sub, exp } = JSON.parse(new TextDecoder().decode(decode(claims!))) as { aud: string; sub: string; exp: number }
    expect(aud).toBe('https://fcm.googleapis.com')
    // Apple refuses a contact that is neither a site nor an address, and a day is the most allowed.
    expect(sub).toMatch(/^https:/)
    expect(exp * 1000 - Date.now()).toBeLessThan(24 * 60 * 60 * 1000)
  })

  it('gives up a device its push service no longer knows, and only then', async () => {
    const { device } = await browser()
    const push = webPush(await signingKeys())!
    const answers: Record<number, boolean> = {}
    for (status of [201, 404, 410, 403, 429, 500]) answers[status] = await push.send(device, 'x')
    expect(answers).toEqual({ 201: true, 404: false, 410: false, 403: true, 429: true, 500: true })
  })

  it('misses a message rather than throwing when nothing answers', async () => {
    const { device } = await browser()
    vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('no network')))
    expect(await webPush(await signingKeys())!.send(device, 'x')).toBe(true)
  })

  it('is off without a key pair, and says so when what it has is not one', () => {
    expect(webPush(undefined)).toBeUndefined()
    expect(console.error).not.toHaveBeenCalled()
    for (const keys of ['', 'nonsense', 'null', '{}', '{"publicKey":"x"}']) expect(webPush(keys), keys).toBeUndefined()
    expect(console.error).toHaveBeenCalledTimes(5)
  })
})
