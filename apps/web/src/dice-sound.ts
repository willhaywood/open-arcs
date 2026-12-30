/**
 * The sound of the dice: a short knock as one meets the tray, and a sharper one as two meet.
 *
 * Made here from noise, so there is nothing to download. Off until a player turns it on, and what
 * they chose is kept on this device.
 */

const KEY = 'arcs:dice-sound'

let on: boolean | undefined
let audio: AudioContext | undefined

export function diceSoundOn(): boolean {
  if (on === undefined) {
    try {
      on = localStorage.getItem(KEY) === 'on'
    } catch {
      // No storage here, as in a private window: off, as it is for anyone new.
      on = false
    }
  }
  return on
}

export function setDiceSound(next: boolean): void {
  on = next
  try {
    if (next) localStorage.setItem(KEY, 'on')
    else localStorage.removeItem(KEY)
  } catch {
    // It holds until the page is closed.
  }
  if (next) {
    wakeDiceSound()
    knock(0.7, false)
  }
}

/**
 * A browser plays nothing until the page has been pressed. Any press on it will do, and a player
 * who watches presses nothing in the battle window.
 */
export function wakeDiceSound(): void {
  if (!diceSoundOn() || typeof AudioContext === 'undefined') return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') void audio.resume()
}
if (typeof window !== 'undefined') window.addEventListener('pointerdown', wakeDiceSound)

/** One knock, `force` from 0 to 1. */
export function knock(force: number, onDie: boolean): void {
  if (!diceSoundOn() || audio === undefined || audio.state !== 'running') return
  const now = audio.currentTime
  const length = Math.floor(audio.sampleRate * 0.07)
  const noise = audio.createBuffer(1, length, audio.sampleRate)
  const samples = noise.getChannelData(0)
  for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * Math.exp(-i / (length * 0.13))
  const source = audio.createBufferSource()
  source.buffer = noise
  const band = audio.createBiquadFilter()
  band.type = 'bandpass'
  band.Q.value = 1.6
  band.frequency.value = (onDie ? 2900 : 1250) * (0.85 + Math.random() * 0.35)
  const loud = audio.createGain()
  loud.gain.value = 0.1 + 0.6 * force * force
  source.connect(band).connect(loud).connect(audio.destination)
  source.start(now)
  // The tray itself, under a hard knock.
  if (onDie || force < 0.35) return
  const thud = audio.createOscillator()
  thud.frequency.setValueAtTime(150, now)
  thud.frequency.exponentialRampToValueAtTime(70, now + 0.08)
  const fade = audio.createGain()
  fade.gain.setValueAtTime(0.3 * force, now)
  fade.gain.exponentialRampToValueAtTime(0.001, now + 0.1)
  thud.connect(fade).connect(audio.destination)
  thud.start(now)
  thud.stop(now + 0.11)
}
