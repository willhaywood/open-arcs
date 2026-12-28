/**
 * A new key pair for signing turn notifications (docs/17 section 7c), for the `VAPID_KEYS` secret.
 *
 *   npx vite-node scripts/vapid-keys.ts | npx wrangler secret put VAPID_KEYS \
 *     --config packages/server/wrangler.toml --env uat
 *
 * It writes only to a pipe, so the private half is never on a screen or in a file. Nobody needs to
 * keep a copy: if the pair is lost, make another, and each player's page registers again.
 */

if (process.stdout.isTTY) {
  console.error('This prints a private key, so pipe it to wrangler: see the top of scripts/vapid-keys.ts')
  process.exit(1)
}

const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url')
const { d: privateKey } = await crypto.subtle.exportKey('jwk', pair.privateKey)
process.stdout.write(JSON.stringify({ publicKey, privateKey }))
