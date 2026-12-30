/**
 * The rolled dice, as solid cubes thrown into a tray.
 *
 * The faces are already decided by the engine's seeded roll; this only stages the reveal.
 * `dice-throw.ts` works out how the dice fly, bounce and come to rest, and this draws it: a cube
 * to a die, carrying its type's six face arts, with its shadow on the tray under it. A roll that is
 * not thrown, as it has been watched or the device asks for less motion, is drawn in its places at
 * once.
 */

import { tallyOf } from '@arcs/engine'
import type { DieRoll, DieType, GameState } from '@arcs/engine'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'

import { dieArt } from '../dice-art.js'
import { diceSoundOn, knock, setDiceSound } from '../dice-sound.js'
import {
  DIE,
  FACE_NORMALS,
  VIEW,
  inPlace,
  matrixOf,
  placeBox,
  throwDepth,
  throwDice,
  trayFor,
  trayHeight,
} from '../dice-throw.js'
import type { Pose, RolledAt, Tray } from '../dice-throw.js'

/** The six cube faces, in the order die faces 1..6 are pasted onto them (`FACE_NORMALS`). */
const CUBE_FACES = ['front', 'back', 'right', 'left', 'top', 'bottom'] as const

/**
 * Each die's body colour, sampled as the dominant opaque pixel of its own face art.
 *
 * The art is a disc on a transparent field, covering about π/4 of the square, so a face showing
 * it at natural size leaves the four corners empty and the cube reads as floating discs. Filling
 * the face with the same colour the disc is painted in closes the corners — the earlier fix,
 * scaling the image past the inscribed-circle ratio, spilled it outside the face instead
 * (`overflow: hidden` does not clip inside a `preserve-3d` cube).
 *
 * **These are pixel-exact matches to the art**, sampled from the images themselves — the whole
 * point is that the corner fill and the disc are indistinguishable. The art is perfectly flat:
 * every opaque pixel of `skirmish-die-4` reads `78,125,132`, so an exact fill is achievable and
 * anything else shows a seam at the disc's edge.
 *
 * Tinting these to fake depth was tried in both directions and is the wrong lever. A cube's shape
 * comes from the shade laid over each whole face, which darkens the fill and the art together and
 * so cannot pull them apart.
 */
const DIE_COLOR: Record<DieType, string> = {
  Skirmish: '#4e7d84',
  Assault: '#83271c',
  Raid: '#d07430',
}

// --- one frame ------------------------------------------------------------------

const px = (n: number): string => `${n.toFixed(2)}px`

/** Where the light is: over the player's left shoulder, and high. */
const LIGHT = [-0.342, -0.44, 0.83] as const

/** What a die in this pose looks like: its own place, the shade on each face, and its shadow. */
function look({ at: [x, y, z], turn }: Pose): { die: string; shades: string[]; shadow: CSSProperties } {
  const m = matrixOf(turn)
  const cells = [m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, 0, 0, 0, 1].map((n) => Number(n.toFixed(4)))
  const up = Math.max(0, z - DIE / 2)
  return {
    die: `translate3d(${px(x)}, ${px(y)}, ${px(z)}) matrix3d(${cells.join(', ')})`,
    shades: FACE_NORMALS.map((n) => {
      const lit =
        (m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) * LIGHT[0] +
        (m[3] * n[0] + m[4] * n[1] + m[5] * n[2]) * LIGHT[1] +
        (m[6] * n[0] + m[7] * n[1] + m[8] * n[2]) * LIGHT[2]
      return Math.min(0.62, Math.max(0, 0.52 - 0.62 * lit)).toFixed(3)
    }),
    // It slides off from under the die, spreads and thins as the die goes up.
    shadow: {
      transform: `translate(${px(x + 5 + up * 0.35)}, ${px(y + 7 + up * 0.45)}) scale(${(1 + up / 170).toFixed(3)})`,
      opacity: Math.max(0.12, 0.95 - up / 190).toFixed(3),
    },
  }
}

/** The elements of a tray that a throw moves, found once it is on the page. */
interface Parts {
  stage: HTMLElement
  world: HTMLElement
  dice: { die: HTMLElement; shades: HTMLElement[]; shadow: HTMLElement; ring: HTMLElement }[]
}
function partsOf(stage: HTMLElement): Parts {
  const all = (of: Element, name: string): HTMLElement[] => [...of.querySelectorAll<HTMLElement>(name)]
  const shadows = all(stage, '.dice-shadow')
  const rings = all(stage, '.dice-ring')
  return {
    stage,
    world: stage.querySelector<HTMLElement>('.dice-world')!,
    dice: all(stage, '.die').map((die, i) => ({
      die,
      shades: all(die, '.die-shade'),
      shadow: shadows[i]!,
      ring: rings[i]!,
    })),
  }
}

/** Put one die where a pose has it. `swell` is for a die that scored, as it is pointed out. */
function place({ dice }: Parts, i: number, pose: Pose, swell = 1): void {
  const { die, shades, shadow } = dice[i]!
  const now = look(pose)
  die.style.transform = swell === 1 ? now.die : `${now.die} scale3d(${swell}, ${swell}, ${swell})`
  shades.forEach((s, f) => {
    s.style.opacity = now.shades[f]!
  })
  shadow.style.transform = String(now.shadow.transform)
  shadow.style.opacity = String(now.shadow.opacity)
}

// --- the throw --------------------------------------------------------------------

/** How long a die that scored is pointed out for, once all have landed. */
const FLASH = 0.4
/** Whether a die did anything for the attacker, which is what is pointed out. */
const scored = (d: DieRoll): boolean => {
  const { hits, buildings, keys } = tallyOf([d])
  return hits + buildings + keys > 0
}

/** What a throw is played on. */
interface Scene {
  readonly parts: Parts
  readonly tray: Tray
  readonly dice: readonly DieRoll[]
  /** How far off the tray a die is in its place: a chosen one is lifted. */
  readonly lift: (i: number) => number
}

/** Everything where it is once no die is moving. */
function rest({ parts, tray, dice, lift }: Scene): void {
  dice.forEach((d, i) => {
    place(parts, i, inPlace(tray, i, d.face, lift(i)))
    parts.dice[i]!.ring.style.opacity = '0'
  })
  parts.stage.style.height = px(trayHeight(tray, tray.depth))
  parts.world.style.setProperty('--deep', px(tray.depth))
  parts.world.style.translate = ''
}

/**
 * Play a throw. Gives what ends it early, or nothing if there is no throw to play. `landed` is
 * called once, as the last die is in its place, and never if it is stopped first.
 */
function play(
  scene: Scene,
  thrown: readonly number[],
  seed: string,
  landed: () => void,
): { finish: () => void; stop: () => void } | undefined {
  const { parts, tray, dice, lift } = scene
  const plan = throwDice(dice, thrown, tray, seed)
  if (plan === null) return undefined
  const whole = thrown.length === dice.length
  const deep = Math.max(tray.depth, (whole ? 0 : tray.depth) + throwDepth(tray, thrown.length))
  const [tall, short] = [trayHeight(tray, deep), trayHeight(tray, tray.depth)]

  let began: number | undefined
  let before = 0
  let next = 0
  let done = false
  let frame = 0
  // How far the last knocks have the tray down, and how fast it is going.
  let sunk = 0
  let speed = 0

  const draw = (t: number): void => {
    plan.poses(t).forEach((pose, i) => place(parts, thrown[i]!, pose))
    const closed = Math.min(1, Math.max(0, (t - plan.still) / (plan.lands - plan.still)))
    parts.stage.style.height = px(tall + (short - tall) * closed * closed * (3 - 2 * closed))
    parts.world.style.setProperty('--deep', px(deep + (tray.depth - deep) * closed * closed * (3 - 2 * closed)))
  }
  const land = (): void => {
    done = true
    next = plan.knocks.length
    rest(scene)
    landed()
  }
  const step = (now: number): void => {
    began ??= now
    const t = (now - began) / 1000
    const dt = Math.min(0.03, Math.max(0, (now - before) / 1000))
    before = now
    for (; next < plan.knocks.length && plan.knocks[next]!.t <= t; next++) {
      const { force, onDie } = plan.knocks[next]!
      knock(force, onDie)
      if (!onDie) speed += force * 62
    }
    speed += (-sunk * 900 - speed * 26) * dt
    sunk += speed * dt
    parts.world.style.translate = `0 ${px(Math.min(6, sunk))}`
    if (!done) {
      if (t < plan.lands) draw(t)
      else land()
    }
    const after = (t - plan.lands) / FLASH
    if (done) {
      thrown.forEach((i, n) => {
        if (!scored(dice[i]!)) return
        const s = Math.min(1, Math.max(0, after - n * 0.06))
        place(parts, i, inPlace(tray, i, dice[i]!.face, lift(i)), s < 1 ? 1 + 0.16 * Math.sin(Math.PI * s) : 1)
        const { ring } = parts.dice[i]!
        ring.style.opacity = s > 0 && s < 1 ? (0.9 * (1 - s)).toFixed(3) : '0'
        ring.style.scale = (0.7 + 0.6 * s).toFixed(3)
      })
    }
    if (after < 1 + thrown.length * 0.06) frame = requestAnimationFrame(step)
    else rest(scene)
  }
  draw(0)
  frame = requestAnimationFrame(step)
  return {
    // The clock is moved on, so that what follows a landing follows this one too.
    finish: () => {
      if (!done) {
        began = performance.now() - plan.lands * 1000
        land()
      }
    },
    stop: () => cancelAnimationFrame(frame),
  }
}

// --- the tray ----------------------------------------------------------------------

/** Choosing dice in the tray, for a reroll. */
export interface DicePicks {
  readonly chosen: readonly number[]
  readonly eligible: ReadonlySet<number>
  readonly title: (i: number) => string
  readonly toggle: (i: number) => void
}

/** How far a chosen die is off the tray: "these are the ones going back in the cup". */
const LIFT = 16
/** What a tray is drawn for until it is on the page and can be measured. */
const USUAL_WIDTH = 640

function DiceTray({
  dice,
  thrown,
  seed,
  picks,
  onLanded,
}: {
  dice: readonly DieRoll[]
  /** The dice to throw, by their places in the roll. None, and all are in their places. */
  thrown: readonly number[]
  seed: string
  picks: DicePicks | undefined
  onLanded: () => void
}): JSX.Element {
  const stage = useRef<HTMLDivElement>(null)
  const running = useRef<ReturnType<typeof play>>()
  const chosen = useRef<readonly number[]>([])
  chosen.current = picks?.chosen ?? []
  const [width, setWidth] = useState(USUAL_WIDTH)
  const tray = useMemo(() => trayFor(dice.length, width), [dice.length, width])

  useLayoutEffect(() => {
    const el = stage.current
    if (el === null) return
    const measure = (): void => setWidth(el.clientWidth || USUAL_WIDTH)
    measure()
    // The window may be resized, or go from a watcher's panel to a dialog. A throw is for one size.
    const ro = new ResizeObserver(() => {
      if (el.clientWidth !== 0 && el.clientWidth !== width) running.current?.finish()
      measure()
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [width])

  useLayoutEffect(() => {
    const el = stage.current
    if (el === null) return
    const scene: Scene = { parts: partsOf(el), tray, dice, lift: (i) => (chosen.current.includes(i) ? LIFT : 0) }
    // A throw cut short leaves its dice in the air, and React does not know of it.
    rest(scene)
    if (thrown.length === 0) return
    // Not measured yet, and this runs again once it is. With no width at all it is not on show, and
    // is not waited for.
    if (el.clientWidth !== width && el.clientWidth !== 0) return
    running.current = el.clientWidth === 0 ? undefined : play(scene, thrown, seed, onLanded)
    if (running.current === undefined) onLanded()
    return () => {
      running.current?.stop()
      running.current = undefined
    }
    // What is thrown empties once it has landed, which must not cut short what follows the landing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, width])

  // Which may not be picked is only shown once they lie there to pick from.
  const locked = (i: number): boolean => thrown.length === 0 && picks !== undefined && !picks.eligible.has(i)
  const poses = dice.map((d, i) => look(inPlace(tray, i, d.face, picks?.chosen.includes(i) === true ? LIFT : 0)))
  const world: CSSProperties = {
    width: tray.span,
    transform: `scale(${tray.scale})`,
    perspective: VIEW.eye,
    perspectiveOrigin: `50% ${VIEW.head}px`,
    ['--deep' as string]: px(tray.depth),
  }
  const table: CSSProperties = {
    left: (tray.span - tray.width) / 2,
    top: VIEW.head,
    width: tray.width,
    transform: `rotateX(${VIEW.lean})`,
  }
  return (
    <div className="dice-tray" ref={stage} style={{ height: px(trayHeight(tray, tray.depth)) }}>
      <div className="dice-clip">
        <div className="dice-world" style={world}>
          {/* The floor and what lies on it are a drawing of their own, under the dice: in one with them,
              a browser that sorts whole layers draws a shadow over the die that casts it. */}
          <div className="dice-floor" style={table}>
            {dice.map((_, i) => (
              <span key={i} className="dice-shadow" style={poses[i]!.shadow} />
            ))}
            {tray.places.map(([x, y], i) => (
              <span key={i} className="dice-ring" style={{ left: x, top: y }} />
            ))}
          </div>
          <div className="dice-air" style={table}>
            {dice.map((d, i) => (
              <div
                key={i}
                className={`die${locked(i) ? ' locked' : ''}`}
                style={{ transform: poses[i]!.die, ['--die-face' as string]: DIE_COLOR[d.die] }}
              >
                {CUBE_FACES.map((side, f) => (
                  <span key={side} className={`die-side ${side}`}>
                    <img src={dieArt(d.die, f + 1)} alt="" />
                    <span className="die-shade" style={{ opacity: poses[i]!.shades[f] }} />
                  </span>
                ))}
                {/* The sides have round corners, and this is what is seen through them. */}
                {CUBE_FACES.map((side) => (
                  <span key={side} className={`die-core ${side}`} />
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
      {thrown.length > 0 ? (
        <button
          type="button"
          className="dice-finish"
          title="Finish the roll"
          onClick={() => running.current?.finish()}
        />
      ) : picks !== undefined ? (
        dice.map((_, i) => (
          <button
            key={i}
            type="button"
            className={`dice-pick${picks.chosen.includes(i) ? ' on' : ''}`}
            style={placeBox(tray, i)}
            aria-pressed={picks.chosen.includes(i)}
            aria-label={picks.title(i)}
            title={picks.title(i)}
            disabled={locked(i)}
            onClick={() => picks.toggle(i)}
          />
        ))
      ) : null}
    </div>
  )
}

// --- a roll ------------------------------------------------------------------------

/**
 * Rolls whose throw has already been watched, for this page session.
 *
 * Undoing back into a battle remounts the tray, which would replay the reveal every time and
 * make stepping back through a combat feel like wading. A roll is thrown the first time it is
 * shown and is settled on sight after that.
 *
 * A roll is identified by *where it sits in the journal* as well as its faces. Faces alone are
 * far too weak: a single skirmish die has only six possible outcomes, so unrelated battles would
 * collide constantly and most rolls would never animate at all.
 *
 * Marked as watched when the dice *land*, not when they are thrown — under StrictMode the effect
 * is invoked twice on mount, and marking it up front would let the second pass suppress the very
 * animation the first pass was starting.
 */
const watched = new Set<string>()

/** Whether the device asks for less motion, and the dice are not to be thrown. */
const lessMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A whole roll, in its tray. `rolling` is whether the dice are still on their way, so that callers
 * can hold back what comes of them, and `landed` whether they have just been seen to land.
 */
export function useRoll(
  lastRoll: GameState['lastRoll'],
  at: RolledAt,
  picks?: DicePicks,
): { rolling: boolean; landed: boolean; row: JSX.Element | null } {
  /*
   * No roll at all is a real case, not a guard against a bug: the Railgun Arrays volley assigns
   * its hit *before* the attacker collects dice. There is nothing to throw, so there must be
   * nothing to wait for either — reporting `rolling` here would hide the assignment behind an
   * animation that never arrives.
   */
  const dice = lastRoll?.dice ?? []
  const seed = `${at.entry}|${dice.map((d) => `${d.die}${d.face}`).join(',')}`
  const [landed, setLanded] = useState<string>()
  const rolling = dice.length > 0 && at.thrown.length > 0 && !watched.has(seed) && !lessMotion()
  const row =
    dice.length === 0 ? null : (
      <DiceTray
        dice={dice}
        thrown={rolling ? at.thrown : []}
        seed={seed}
        picks={picks}
        onLanded={() => {
          watched.add(seed)
          setLanded(seed)
        }}
      />
    )
  return { rolling, landed: landed === seed, row }
}

/** Turns the sound of the dice on and off, from the window's header. */
export function DiceSoundButton(): JSX.Element {
  const [on, setOn] = useState(diceSoundOn)
  const title = on ? 'Dice sound is on' : 'Dice sound is off'
  return (
    <button
      type="button"
      className={`da-sound${on ? ' on' : ''}`}
      aria-pressed={on}
      aria-label="Dice sound"
      title={title}
      onClick={() => {
        setDiceSound(!on)
        setOn(!on)
      }}
    >
      <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden="true">
        <path d="M1 5h3l4-4v12l-4-4H1z" fill="currentColor" />
        <path
          d={on ? 'M10.5 4.5a3.5 3.5 0 0 1 0 5M12.5 2.5a6.4 6.4 0 0 1 0 9' : 'M10.5 5l4 4M14.5 5l-4 4'}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </svg>
    </button>
  )
}
