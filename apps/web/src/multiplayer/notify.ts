/**
 * Turning this browser's turn notifications on and off (docs/17 section 7c).
 *
 * A browser has one subscription for the whole site, and each game's server is told of it by each
 * seat that asks. What is kept here is which seats asked, so that the button can say so, and so that
 * opening the game sends the subscription again: a browser may replace it, and a new signing key
 * ends it.
 */

import { fromHomeScreen } from '../home-screen.js'
import type { Session } from './session.js'

/** The joined game, as far as this file needs it. */
export type NotifySeat = Pick<Session, 'link' | 'faction' | 'pushKey' | 'notify'>

const KEY = (seat: NotifySeat): string => `arcs:notify:${seat.link.gameId}:${seat.faction}`

/**
 * Whether there is anything to offer: a seat, a server that sends, and a browser that receives. An
 * iPhone or iPad only does once the site is on its Home Screen (`needsHomeScreen`).
 */
export function canNotify(seat: NotifySeat): boolean {
  return (
    seat.faction !== null &&
    seat.pushKey !== undefined &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  )
}

/** Whether this is a tab on an iPhone or iPad, which could be told from its Home Screen. */
export function needsHomeScreen(seat: NotifySeat): boolean {
  return (
    seat.faction !== null &&
    seat.pushKey !== undefined &&
    !('PushManager' in window) &&
    fromHomeScreen() === false
  )
}

/** Whether this browser is told about this seat. Not once its player has withdrawn permission. */
export function isNotified(seat: NotifySeat): boolean {
  if (Notification.permission !== 'granted') return false
  try {
    return localStorage.getItem(KEY(seat)) !== null
  } catch {
    return false
  }
}

function keep(seat: NotifySeat, on: boolean): void {
  try {
    if (on) localStorage.setItem(KEY(seat), 'on')
    else localStorage.removeItem(KEY(seat))
  } catch {
    /* no storage: it works until the browser replaces its subscription */
  }
}

/** The browser's subscription, made if it has none or if the one it has is for another key. */
async function subscribe(key: string): Promise<PushSubscription> {
  await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`)
  const { pushManager } = await navigator.serviceWorker.ready
  const options = { userVisibleOnly: true, applicationServerKey: key }
  try {
    return await pushManager.subscribe(options)
  } catch (e) {
    const old = await pushManager.getSubscription()
    if (old === null) throw e
    await old.unsubscribe()
    return pushManager.subscribe(options)
  }
}

/**
 * Tell this browser about this seat. Answers with the player's permission, and does nothing without
 * it. Throws if the browser or the server cannot.
 *
 * Permission is asked for before anything else, because a browser only lets a page ask while it is
 * still answering a press.
 */
export async function turnOn(seat: NotifySeat): Promise<NotificationPermission> {
  const permission = await Notification.requestPermission()
  if (permission !== 'granted' || seat.pushKey === undefined) return permission
  await seat.notify((await subscribe(seat.pushKey)).toJSON(), true)
  keep(seat, true)
  return permission
}

/** Stop telling this browser about this seat. Its other games are still told of. */
export async function turnOff(seat: NotifySeat): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration()
  const subscription = await registration?.pushManager.getSubscription()
  if (subscription != null) await seat.notify(subscription.toJSON(), false)
  keep(seat, false)
}

/** Take down a game's notification, now that its player is looking at the game. */
export async function dismiss(gameId: string): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  const registration = await navigator.serviceWorker.getRegistration()
  // `turnMessage` tags each notification with its game.
  for (const shown of (await registration?.getNotifications({ tag: gameId })) ?? []) shown.close()
}
