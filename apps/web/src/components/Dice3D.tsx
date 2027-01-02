/**
 * The rolled dice, as solid cubes thrown into a tray.
 *
 * The faces are already decided by the engine's seeded roll; this only stages the reveal.
 * `dice-throw.ts` works out how the dice fly, bounce and come to rest, and this draws it: a cube
 * to a die, with a picture to a side, and its shadow on the tray under it. A roll that is not
 * thrown, as it has been watched or the device asks for less motion, is drawn in its places at once.
 *
 * The battle dice are here. The campaign's event and number dice are `EventDice.tsx`.
 */

import { tallyOf } from '@arcs/engine'
import type { DieRoll, DieType, GameState } from '@arcs/engine'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'

import { dieArt } from '../dice-art.js'
import { diceSoundOn, knock, setDiceSound } from '../dice-sound.js'
import {
  DIE,
  FACE_NORMALS,
  VIEW,
  inPlace,
  matrixOf,
  placeBox,
  seedOf,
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

/** A die as it is drawn. */
export interface Cube {
  /** Its kind. Dice of one kind line up in the order they land. */
  readonly die: string
  /** The side on top, 1 to 6 (`CUBE_FACES`). */
  readonly face: number
  readonly color: string
  /** What is on each side. */
  readonly sides: readonly ReactNode[]
  /** Whether it is pointed out once it has landed. */
  readonly counts: boolean
}

/** A battle die, pointed out if it did anything for the attacker. */
export function battleCube(d: DieRoll): Cube {
  const { hits, buildings, keys } = tallyOf([d])
  return {
    die: d.die,
    face: d.face,
    color: DIE_COLOR[d.die],
    sides: CUBE_FACES.map((_, f) => <img key={f} src={dieArt(d.die, f + 1)} alt="" />),
    counts: hits + buildings + keys > 0,
  }
}

// --- the solid ------------------------------------------------------------------

const px = (n: number): string => `${n.toFixed(2)}px`
const cells = (matrix: readonly number[]): string => matrix.map((n) => Number(n.toFixed(4))).join(', ')

type Vec = readonly [number, number, number]
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec): Vec => {
  const long = Math.hypot(...a)
  return [a[0] / long, a[1] / long, a[2] / long]
}

/** How much is taken off a die's edges. `styles.css` has the sides that much smaller. */
export const CUT = 5
/** How far each piece goes past the next, so that they close. */
const LAP = 0.7

/** A piece of a die between its sides. */
interface Facet {
  /** Which ways it is lit: a strip goes over from one side to the next, and looks round for it. */
  readonly faces: readonly Vec[]
  readonly style: CSSProperties
}

/**
 * What closes a die between its six sides: a strip along each of the 12 edges, and a triangle at
 * each of the 8 corners. With them it is a solid, all of it flat pieces that meet. Nothing can be
 * seen through it at any turn, and a piece that is not drawn, as it faces away, is edge on as it goes.
 */
const FACETS: readonly Facet[] = [-1, 0, 1]
  .flatMap((x) => [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((z): Vec => [x, y, z])))
  .filter((at) => at.filter((n) => n !== 0).length >= 2)
  .map((at) => {
    const out = unit(at)
    const edge = at.includes(0)
    // An edge's strip runs along it. A corner's triangle points at the side above or under it.
    const down: Vec = edge
      ? cross(out, [1 - Math.abs(at[0]), 1 - Math.abs(at[1]), 1 - Math.abs(at[2])])
      : unit([at[0], at[1], -2 * at[2]])
    const along = cross(down, out)
    const wide = edge ? DIE - 2 * CUT + LAP : ((2 * Math.sqrt(6)) / 3) * CUT + 2 * LAP
    const high = edge ? Math.SQRT2 * CUT + LAP : wide
    const middle = at.map((n) => n * (DIE / 2 - (edge ? CUT / 2 : (2 * CUT) / 3)))
    const toward = (side: Vec): number => side[0] * down[0] + side[1] * down[1] + side[2] * down[2]
    const sides = ([[at[0], 0, 0], [0, at[1], 0], [0, 0, at[2]]] as const)
      .filter((side) => side.some((n) => n !== 0))
      .sort((a, b) => toward(a) - toward(b))
    return {
      faces: edge ? [sides[0]!, out, sides[1]!] : [out, out],
      style: {
        left: px(-wide / 2),
        top: px(-high / 2),
        width: px(wide),
        height: px(high),
        transform: `matrix3d(${cells([...along, 0, ...down, 0, ...out, 0, ...middle, 1])})`,
        ...(edge ? {} : { clipPath: 'polygon(50% 0, 93.3% 75%, 6.7% 75%)' }),
      },
    }
  })

// --- one frame ------------------------------------------------------------------

/** Where the light is: over the player's left shoulder, and high. */
const LIGHT: Vec = [-0.342, -0.44, 0.83]

/** What a die in this pose looks like: its own place, the light on each piece of it, and its shadow. */
function look(
  { at: [x, y, z], turn }: Pose,
  color: string,
): { die: string; shades: string[]; edges: string[]; shadow: CSSProperties } {
  const m = matrixOf(turn)
  const lit = (n: Vec): number =>
    (m[0] * n[0] + m[1] * n[1] + m[2] * n[2]) * LIGHT[0] +
    (m[3] * n[0] + m[4] * n[1] + m[5] * n[2]) * LIGHT[1] +
    (m[6] * n[0] + m[7] * n[1] + m[8] * n[2]) * LIGHT[2]
  const shade = (n: Vec): number => Math.min(0.62, Math.max(0, 0.52 - 0.62 * lit(n)))
  const body = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  // The edges shine where they face the light.
  const tone = (n: Vec): string => {
    const dark = 1 - shade(n)
    const shine = 0.5 * Math.max(0, lit(n)) ** 6
    return `rgb(${body.map((c) => Math.round(c * dark * (1 - shine) + 255 * shine)).join(' ')})`
  }
  const turned = [m[0], m[3], m[6], 0, m[1], m[4], m[7], 0, m[2], m[5], m[8], 0, 0, 0, 0, 1]
  const up = Math.max(0, z - DIE / 2)
  return {
    die: `translate3d(${px(x)}, ${px(y)}, ${px(z)}) matrix3d(${cells(turned)})`,
    shades: FACE_NORMALS.map((n) => shade(n).toFixed(3)),
    edges: FACETS.map(({ faces }) => `linear-gradient(${faces.map(tone).join(', ')})`),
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
  dice: { die: HTMLElement; shades: HTMLElement[]; edges: HTMLElement[]; shadow: HTMLElement; ring: HTMLElement }[]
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
      edges: all(die, '.die-edge'),
      shadow: shadows[i]!,
      ring: rings[i]!,
    })),
  }
}

/** Put one die where a pose has it. `swell` is for a die that counts, as it is pointed out. */
function place({ parts, dice }: Pick<Scene, 'parts' | 'dice'>, i: number, pose: Pose, swell = 1): void {
  const { die, shades, edges, shadow } = parts.dice[i]!
  const now = look(pose, dice[i]!.color)
  die.style.transform = swell === 1 ? now.die : `${now.die} scale3d(${swell}, ${swell}, ${swell})`
  shades.forEach((s, f) => {
    s.style.opacity = now.shades[f]!
  })
  edges.forEach((e, f) => {
    e.style.background = now.edges[f]!
  })
  shadow.style.transform = String(now.shadow.transform)
  shadow.style.opacity = String(now.shadow.opacity)
}

// --- the throw --------------------------------------------------------------------

/** How long a die that counts is pointed out for, once all have landed. */
const FLASH = 0.4

/** What a throw is played on. */
interface Scene {
  readonly parts: Parts
  readonly tray: Tray
  readonly dice: readonly Cube[]
  /** How far off the tray a die is in its place: a chosen one is lifted. */
  readonly lift: (i: number) => number
}

/** Everything where it is once no die is moving. */
function rest(scene: Scene): void {
  const { parts, tray, dice, lift } = scene
  dice.forEach((d, i) => {
    place(scene, i, inPlace(tray, i, d.face, lift(i)))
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
    plan.poses(t).forEach((pose, i) => place(scene, thrown[i]!, pose))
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
        if (!dice[i]!.counts) return
        const s = Math.min(1, Math.max(0, after - n * 0.06))
        place(scene, i, inPlace(tray, i, dice[i]!.face, lift(i)), s < 1 ? 1 + 0.16 * Math.sin(Math.PI * s) : 1)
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

export function DiceTray({
  dice,
  thrown,
  seed,
  picks,
  spent,
  scale,
  sought = false,
  onLanded,
}: {
  dice: readonly Cube[]
  /** The dice to throw, by their places in the roll. None, and all are in their places. */
  thrown: readonly number[]
  seed: string
  picks?: DicePicks | undefined
  /** Dice with nothing left to give, by their places: they lie there dimmed. */
  spent?: ReadonlySet<number> | undefined
  /** The size they are drawn at, or what makes it of the room there is, if not as in a battle. */
  scale?: number | ((px: number) => number) | undefined
  /** Whether what it is in scrolls to it for a throw: a panel with words over the dice. */
  sought?: boolean | undefined
  onLanded: () => void
}): JSX.Element {
  const stage = useRef<HTMLDivElement>(null)
  const running = useRef<ReturnType<typeof play>>()
  const chosen = useRef<readonly number[]>([])
  chosen.current = picks?.chosen ?? []
  const [width, setWidth] = useState(USUAL_WIDTH)
  const size = typeof scale === 'function' ? scale(width) : scale
  const tray = useMemo(() => trayFor(dice.length, width, size), [dice.length, width, size])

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
    // It is as tall as it gets now.
    else if (sought) el.scrollIntoView({ block: 'nearest' })
    return () => {
      running.current?.stop()
      running.current = undefined
    }
    // What is thrown empties once it has landed, which must not cut short what follows the landing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, width])

  // Which may not be picked is only shown once they lie there to pick from.
  const locked = (i: number): boolean => thrown.length === 0 && picks !== undefined && !picks.eligible.has(i)
  const poses = dice.map((d, i) => look(inPlace(tray, i, d.face, picks?.chosen.includes(i) === true ? LIFT : 0), d.color))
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
                className={`die${locked(i) || spent?.has(i) === true ? ' locked' : ''}`}
                style={{ transform: poses[i]!.die, ['--die-face' as string]: d.color }}
              >
                {CUBE_FACES.map((side, f) => (
                  <span key={side} className={`die-side ${side}`}>
                    {d.sides[f]}
                    <span className="die-shade" style={{ opacity: poses[i]!.shades[f] }} />
                  </span>
                ))}
                {FACETS.map(({ style }, f) => (
                  <span key={f} className="die-edge" style={{ ...style, background: poses[i]!.edges[f] }} />
                ))}
                {/* A browser softens the edge of each piece, and this is what is behind where they meet. */}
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
/** Whether a roll is still to be thrown on this screen. */
export const toThrow = (seed: string, thrown: readonly number[]): boolean =>
  thrown.length > 0 && !watched.has(seed) && !lessMotion()
export const seenLanding = (seed: string): void => void watched.add(seed)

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
  const dice = useMemo(() => (lastRoll?.dice ?? []).map(battleCube), [lastRoll?.dice])
  return useThrow(dice, at, { picks })
}

/** The same, of any dice. */
export function useThrow(
  dice: readonly Cube[],
  { entry, thrown }: RolledAt,
  {
    picks,
    spent,
    scale,
    sought,
    onLanded,
  }: {
    picks?: DicePicks | undefined
    spent?: ReadonlySet<number>
    scale?: number | ((px: number) => number) | undefined
    sought?: boolean
    onLanded?: (() => void) | undefined
  } = {},
): { rolling: boolean; landed: boolean; row: JSX.Element | null } {
  const seed = seedOf(entry, dice)
  const [landed, setLanded] = useState<string>()
  const rolling = dice.length > 0 && toThrow(seed, thrown)
  const row =
    dice.length === 0 ? null : (
      <DiceTray
        dice={dice}
        thrown={rolling ? thrown : []}
        seed={seed}
        picks={picks}
        spent={spent}
        scale={scale}
        sought={sought}
        onLanded={() => {
          seenLanding(seed)
          setLanded(seed)
          onLanded?.()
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
