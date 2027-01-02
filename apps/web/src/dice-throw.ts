/**
 * A throw of the dice, worked out before it is shown.
 *
 * The engine has already rolled. What is worked out here is how the dice get there: each is thrown
 * in from one side, falls, tumbles, and knocks into the others and the edges of the tray, as solid
 * cubes do, until all of them lie flat. Only then is each given its faces, turned so that the one
 * on top is the one the engine rolled. Nothing is steered on its way, and nothing here decides a
 * face.
 *
 * The throw comes from a seed, so one roll is thrown the same way every time it is drawn.
 *
 * Distances are the tray's own pixels, before it is scaled: x to the right, y toward the player,
 * and z up off the tray. Times are seconds.
 */

import { decodeAction } from '@arcs/engine'

export type Vec = readonly [number, number, number]
/** A turn, as a unit quaternion: x, y, z, w. */
export type Quat = readonly [number, number, number, number]

/** Where a die's middle is, and how it is turned from its first face up and upright. */
export interface Pose {
  readonly at: Vec
  readonly turn: Quat
}

/** A die meeting the tray, or another die. `force` runs from 0 to 1. */
export interface Knock {
  readonly t: number
  readonly force: number
  readonly onDie: boolean
}

export interface Throw {
  readonly knocks: readonly Knock[]
  /** When every die lies still, and they start for their places in the row. */
  readonly still: number
  /** When every die is in its place. */
  readonly lands: number
  /** Each thrown die at a time, in the order they were asked for. */
  readonly poses: (t: number) => readonly Pose[]
}

/** Where a roll sits in the journal, and which of its dice were rolled there. */
export interface RolledAt {
  readonly entry: number
  readonly thrown: readonly number[]
}

/**
 * What the journal's entry `entry` rolled, of `count` dice: all of them, or those a reroll took. A
 * reroll that kept them all rolled none.
 */
export function rolledAt(journal: readonly string[], entry: number, count: number): RolledAt {
  const made = journal[entry]
  const again = made?.startsWith('battle/reroll(') === true ? decodeAction(made)['indices'] : undefined
  return { entry, thrown: (again as readonly number[] | undefined) ?? Array.from({ length: count }, (_, i) => i) }
}

/** What a roll is known by: where it sits in the journal, and its faces. */
export const seedOf = (entry: number, dice: readonly { readonly die: string; readonly face: number }[]): string =>
  `${entry}|${dice.map((d) => `${d.die}${d.face}`).join(',')}`

export const DIE = 54
const HALF = DIE / 2
/** One die's share of a row, and of the depth of the tray. */
const PITCH = 74
/** How deep the tray is for a few dice and for more, and the floor a die needs in a narrow one. */
const DEEP = { few: 160, many: 220 }
const FLOOR = 10000

// --- the tray ----------------------------------------------------------------

/** The tray leans back this far, and is seen from this far away. */
const LEAN = (24 * Math.PI) / 180
const EYE = 900
/** Room over the tray's far edge for the top of a die that lies there. */
const HEAD = 10

export interface Tray {
  /** What the whole tray is drawn at: 1, or less where the window is narrow. */
  readonly scale: number
  /** The width the drawing has before it is scaled, and the part of it that is the tray's floor. */
  readonly span: number
  readonly width: number
  /** The depth the dice take once they are in their rows. */
  readonly depth: number
  /** The middle of each die's place, in the dice's order. */
  readonly places: readonly (readonly [number, number])[]
}

/** The smallest the dice are drawn, for their faces to be read. */
export const SMALLEST = 0.6
/** What a tray with `px` of room is drawn at: smaller in a narrow window, and `most` in a wide one. */
export const scaleFor = (px: number, most = 1): number => Math.min(most, Math.max(SMALLEST, px / 560))

/** The tray for so many dice in a window with `px` of room, drawn to fit it or at a size of its own. */
export function trayFor(count: number, px: number, scale = scaleFor(px)): Tray {
  const span = px / scale
  // The near edge is drawn wider than the far one, and has to fit.
  const width = Math.floor(span * 0.9)
  const fit = Math.max(1, Math.floor(width / PITCH))
  const rows = Math.max(1, Math.ceil(count / fit))
  const across = Math.ceil(count / rows)
  const places = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / across)
    const inRow = Math.min(across, count - row * across)
    return [width / 2 + ((i % across) - (inRow - 1) / 2) * PITCH, (row + 0.5) * PITCH + 14] as const
  })
  return { scale, span, width, depth: rows * PITCH + 16, places }
}

/** Where a point of the tray is on the screen, from the drawing's top left corner. */
export function onScreen(tray: Tray, [x, y, z]: Vec): readonly [number, number] {
  const near = EYE / (EYE - (y * Math.sin(LEAN) + z * Math.cos(LEAN)))
  return [
    tray.scale * (tray.span / 2 + (x - tray.width / 2) * near),
    tray.scale * (HEAD + (y * Math.cos(LEAN) - z * Math.sin(LEAN)) * near),
  ]
}

/** How deep a tray `count` dice are thrown into. A narrow one is deeper, for all to lie flat. */
export const throwDepth = (tray: Tray, count: number): number =>
  Math.max(count < 4 ? DEEP.few : DEEP.many, Math.ceil((count * FLOOR) / tray.width))

/** How tall the drawing of a tray so deep is. */
export const trayHeight = (tray: Tray, depth: number): number =>
  onScreen(tray, [tray.width / 2, depth, 0])[1] + 4 * tray.scale

/** The box on the screen around a die in its place. */
export function placeBox(tray: Tray, i: number): { left: number; top: number; width: number; height: number } {
  const [x, y] = tray.places[i]!
  const corners = CORNERS.map(([dx, dy, dz]) => onScreen(tray, [x + dx, y + dy, HALF + dz]))
  const xs = corners.map((c) => c[0])
  const ys = corners.map((c) => c[1])
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  return { left, top, width: Math.max(...xs) - left, height: Math.max(...ys) - top }
}

/** What the tray and its dice are drawn with (`Dice3D.tsx`). */
export const VIEW = { lean: '24deg', eye: EYE, head: HEAD } as const

// --- turning -------------------------------------------------------------------

type Matrix = readonly [number, number, number, number, number, number, number, number, number]

const multiply = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
]
function unit([x, y, z, w]: Quat): Quat {
  const l = Math.hypot(x, y, z, w) || 1
  return [x / l, y / l, z / l, w / l]
}
const about = (x: number, y: number, z: number, angle: number): Quat => {
  const s = Math.sin(angle / 2)
  return [x * s, y * s, z * s, Math.cos(angle / 2)]
}
const inverse = ([x, y, z, w]: Quat): Quat => [-x, -y, -z, w]
const alike = (a: Quat, b: Quat): number => Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])
/** Part of the way from one turn to another, the short way round. */
function between(a: Quat, b: Quat, t: number): Quat {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1
  return unit([
    a[0] + (b[0] * s - a[0]) * t,
    a[1] + (b[1] * s - a[1]) * t,
    a[2] + (b[2] * s - a[2]) * t,
    a[3] + (b[3] * s - a[3]) * t,
  ])
}
export function matrixOf([x, y, z, w]: Quat): Matrix {
  return [
    1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w),
    2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w),
    2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y),
  ]
}

/** Which way the faces of an unturned die look, 1 to 6: up, down, right, left, away and near. */
export const FACE_NORMALS: readonly Vec[] = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, -1, 0], [0, 1, 0]]
/** The turn that puts each face on top with its picture upright. */
const FACE_UP: readonly Quat[] = [
  [0, 0, 0, 1],
  about(0, 1, 0, Math.PI),
  about(0, 1, 0, -Math.PI / 2),
  about(0, 1, 0, Math.PI / 2),
  about(1, 0, 0, -Math.PI / 2),
  about(1, 0, 0, Math.PI / 2),
]

/** How far up a face looks, from 1 for the face on top to -1 for the one it lies on. */
export function facesUp(turn: Quat, face: number): number {
  const m = matrixOf(turn)
  const n = FACE_NORMALS[face - 1]!
  return m[6] * n[0] + m[7] * n[1] + m[8] * n[2]
}

/** A die in its place in the row, `lift` off the tray. */
export const inPlace = (tray: Tray, i: number, face: number, lift = 0): Pose => ({
  at: [tray.places[i]![0], tray.places[i]![1], HALF + lift],
  turn: FACE_UP[face - 1]!,
})

/**
 * How a die that came to rest at `end` has to be turned in itself for `face` to be the one on top.
 * Of the four ways round, the one that leaves its picture nearest to upright.
 */
function dress(end: Quat, face: number): Quat {
  const upright = FACE_UP[face - 1]!
  let best = upright
  let score = -1
  for (let top = 1; top <= 6; top++) {
    if (facesUp(end, top) < 0.9) continue
    for (let quarter = 0; quarter < 4; quarter++) {
      const turned = multiply(inverse(FACE_UP[top - 1]!), multiply(about(0, 0, 1, (quarter * Math.PI) / 2), upright))
      const near = alike(multiply(end, turned), upright)
      if (near > score) {
        score = near
        best = turned
      }
    }
  }
  return best
}

// --- the throw -----------------------------------------------------------------

const CORNERS: readonly Vec[] = [-HALF, HALF].flatMap((x) =>
  [-HALF, HALF].flatMap((y) => [-HALF, HALF].map((z) => [x, y, z] as const)),
)
/** From the middle of a die to its corner: any further off, and it cannot be touching. */
const REACH = HALF * Math.sqrt(3)

const GRAVITY = 3400
const STEP = 1 / 480
/** Four steps to a kept frame. */
const FRAMES = 120
/** One over a cube's moment of inertia, at a mass of 1. It is the same about any axis. */
const SPIN = 6 / (DIE * DIE)
/** Dice keep this far apart, middle to middle, which leaves a gap whichever way they are turned. */
const APART = DIE * 1.3
/** What comes back of a knock, from the floor, an edge and another die. */
const BOUNCE = { floor: 0.42, edge: 0.5, die: 0.4 }
const GRIP = { floor: 0.34, edge: 0.1 }
/** Slower than this into something, and there is no bounce. */
const SOFT = 140
/** Steps a die has to lie still for before it counts as landed. */
const SETTLED = 40

type Triple = [number, number, number]
interface Body {
  p: Triple
  v: Triple
  w: Triple
  q: Quat
  /** Whether it has cleared the edge it was thrown over, which holds it in from then on. */
  inside: boolean
  still: number
  knocked: number
}

/** The seed's own numbers, from 0 up to 1. */
function numbers(seed: string): () => number {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => {
    h = (h + 0x6d2b79f5) | 0
    let t = Math.imul(h ^ (h >>> 15), 1 | h)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A corner of a die pushed back by what it has run into, along that surface's normal, and held by
 * the grip of it. Gives how fast it was going in, or 0 if it was already on its way out.
 */
function push(
  b: Body,
  rx: number,
  ry: number,
  rz: number,
  nx: number,
  ny: number,
  nz: number,
  bounce: number,
  grip: number,
): number {
  const vx = b.v[0] + b.w[1] * rz - b.w[2] * ry
  const vy = b.v[1] + b.w[2] * rx - b.w[0] * rz
  const vz = b.v[2] + b.w[0] * ry - b.w[1] * rx
  const into = vx * nx + vy * ny + vz * nz
  if (into >= 0) return 0
  const cx = ry * nz - rz * ny
  const cy = rz * nx - rx * nz
  const cz = rx * ny - ry * nx
  const j = (-(1 + (into < -SOFT ? bounce : 0)) * into) / (1 + SPIN * (cx * cx + cy * cy + cz * cz))
  let px = nx * j
  let py = ny * j
  let pz = nz * j
  const sx = vx - into * nx
  const sy = vy - into * ny
  const sz = vz - into * nz
  const slide = Math.hypot(sx, sy, sz)
  if (slide > 1) {
    const dx = sx / slide
    const dy = sy / slide
    const dz = sz / slide
    const tx = ry * dz - rz * dy
    const ty = rz * dx - rx * dz
    const tz = rx * dy - ry * dx
    const drag = Math.min(grip * j, slide / (1 + SPIN * (tx * tx + ty * ty + tz * tz)))
    px -= dx * drag
    py -= dy * drag
    pz -= dz * drag
  }
  b.v[0] += px
  b.v[1] += py
  b.v[2] += pz
  b.w[0] += (ry * pz - rz * py) * SPIN
  b.w[1] += (rz * px - rx * pz) * SPIN
  b.w[2] += (rx * py - ry * px) * SPIN
  return -into
}

interface Tumble {
  readonly frames: readonly (readonly Pose[])[]
  readonly knocks: readonly Knock[]
  readonly still: number
}

/** Longer than this, and the throw is no good: something is caught on something. */
const LONGEST = 3

/** One throw of so many dice between `far` and `near`, or nothing if they do not all lie flat. */
function tumble(count: number, width: number, far: number, near: number, random: () => number): Tumble | null {
  const some = (a: number, b: number): number => a + random() * (b - a)
  const side = random() < 0.5 ? 1 : -1
  const depth = near - far
  const lanes = Math.floor(depth / 54)
  const bodies: Body[] = Array.from({ length: count }, (_, i) => {
    const wave = Math.floor(i / lanes)
    const x = -70 - wave * 74 - some(0, 18)
    return {
      p: [side > 0 ? x : width - x, far + (depth * ((i % lanes) + 1)) / (lanes + 1) + some(-8, 8), some(60, 120)],
      v: [side * (some(820, 1080) + wave * 90), some(-190, 190), some(-60, 200)],
      w: [some(-16, 16), side * some(9, 22), some(-12, 12)],
      q: unit([some(-1, 1), some(-1, 1), some(-1, 1), some(-1, 1)]),
      inside: false,
      still: 0,
      knocked: -1,
    }
  })
  const frames: Pose[][] = []
  const knocks: Knock[] = []
  for (let step = 0; step * STEP < LONGEST; step++) {
    const t = step * STEP
    for (const b of bodies) {
      if (b.still > SETTLED) {
        b.v = [0, 0, 0]
        b.w = [0, 0, 0]
        continue
      }
      b.v[2] -= GRAVITY * STEP
      for (const i of [0, 1, 2] as const) {
        b.p[i] += b.v[i] * STEP
        b.w[i] *= 1 - 0.9 * STEP
      }
      const spin = multiply([b.w[0], b.w[1], b.w[2], 0], b.q)
      const half = STEP / 2
      b.q = unit([b.q[0] + spin[0] * half, b.q[1] + spin[1] * half, b.q[2] + spin[2] * half, b.q[3] + spin[3] * half])
      if (b.p[0] > REACH && b.p[0] < width - REACH) b.inside = true

      const m = matrixOf(b.q)
      const low = b.p[2] < REACH
      const left = b.inside && b.p[0] < REACH
      const right = b.inside && b.p[0] > width - REACH
      const back = b.p[1] < far + REACH
      const front = b.p[1] > near - REACH
      let knock = 0
      if (low || left || right || back || front) {
        let sunk = 0
        let overX = 0
        let overY = 0
        for (let pass = 0; pass < 4; pass++) {
          for (const c of CORNERS) {
            const rx = m[0] * c[0] + m[1] * c[1] + m[2] * c[2]
            const ry = m[3] * c[0] + m[4] * c[1] + m[5] * c[2]
            const rz = m[6] * c[0] + m[7] * c[1] + m[8] * c[2]
            // A knock bounces once. The passes after it only settle what the bounce left.
            const floor = pass === 0 ? BOUNCE.floor : 0
            const edge = pass === 0 ? BOUNCE.edge : 0
            const x = b.p[0] + rx
            const y = b.p[1] + ry
            const z = b.p[2] + rz
            if (low && z < 0) {
              knock = Math.max(knock, push(b, rx, ry, rz, 0, 0, 1, floor, GRIP.floor))
              sunk = Math.min(sunk, z)
            }
            if (left && x < 0) {
              knock = Math.max(knock, push(b, rx, ry, rz, 1, 0, 0, edge, GRIP.edge))
              overX = Math.min(overX, x)
            } else if (right && x > width) {
              knock = Math.max(knock, push(b, rx, ry, rz, -1, 0, 0, edge, GRIP.edge))
              overX = Math.max(overX, x - width)
            }
            if (back && y < far) {
              knock = Math.max(knock, push(b, rx, ry, rz, 0, 1, 0, edge, GRIP.edge))
              overY = Math.min(overY, y - far)
            } else if (front && y > near) {
              knock = Math.max(knock, push(b, rx, ry, rz, 0, -1, 0, edge, GRIP.edge))
              overY = Math.max(overY, y - near)
            }
          }
        }
        b.p[0] -= overX * 0.6
        b.p[1] -= overY * 0.6
        b.p[2] -= sunk * 0.6
      }
      if (knock > 130 && t - b.knocked > 0.045) {
        knocks.push({ t, force: Math.min(1, knock / 900), onDie: false })
        b.knocked = t
      }
      const flat = Math.max(Math.abs(m[6]), Math.abs(m[7]), Math.abs(m[8])) > 0.998
      const slow = Math.hypot(...b.v) < 26 && Math.hypot(...b.w) < 0.7
      b.still = flat && slow && b.inside ? b.still + 1 : 0
    }
    for (let i = 0; i < count; i++) {
      for (let j = i + 1; j < count; j++) {
        const a = bodies[i]!
        const b = bodies[j]!
        const dx = b.p[0] - a.p[0]
        const dy = b.p[1] - a.p[1]
        const dz = b.p[2] - a.p[2]
        const far2 = dx * dx + dy * dy + dz * dz
        if (far2 >= APART * APART) continue
        const l = Math.sqrt(far2) || 1
        const ux = dx / l
        const uy = dy / l
        const uz = dz / l
        const closing = (b.v[0] - a.v[0]) * ux + (b.v[1] - a.v[1]) * uy + (b.v[2] - a.v[2]) * uz
        if (closing < 0) {
          const k = (-(1 + BOUNCE.die) * closing) / 2
          a.v[0] -= ux * k
          a.v[1] -= uy * k
          a.v[2] -= uz * k
          b.v[0] += ux * k
          b.v[1] += uy * k
          b.v[2] += uz * k
          if (closing < -200) knocks.push({ t, force: Math.min(1, -closing / 1300), onDie: true })
        }
        // Eased apart over a few steps, along the tray: a die that lands on another slides off it.
        const along = Math.hypot(dx, dy) || 1
        const apart = Math.min((APART - l) * 0.25, 1.2) / along
        for (const [die, way] of [[a, -apart], [b, apart]] as const) {
          die.p[0] += dx * way
          die.p[1] = Math.min(near - HALF, Math.max(far + HALF, die.p[1] + dy * way))
          if (die.inside) die.p[0] = Math.min(width - HALF, Math.max(HALF, die.p[0]))
        }
        if (APART - l > 2 || closing < -60) a.still = b.still = 0
      }
    }
    if (step % (1 / STEP / FRAMES) === 0) frames.push(bodies.map((b) => ({ at: [b.p[0], b.p[1], b.p[2]], turn: b.q })))
    if (bodies.every((b) => b.still > SETTLED)) {
      const inTray = bodies.every(
        (b) => b.p[0] > HALF - 1 && b.p[0] < width - HALF + 1 && b.p[1] > far + HALF - 1 && b.p[1] < near - HALF + 1,
      )
      return inTray ? { frames, knocks, still: (frames.length - 1) / FRAMES } : null
    }
  }
  return null
}

/** Dice that lie still by now are soon enough. Another throw is tried for if they do not. */
const SOON = 1.55
const TRIES = 6
/** How long the dice lie where they fell, and how long they take to line up. */
const BEAT = 0.12
const LINE_UP = 0.36

/** Longest a throw may take in all, which is what a bot waits for (`store.ts`). */
export const THROW_LIMIT_MS = 2500

/**
 * The throw of `thrown`, some of a roll's dice, which all come to rest in their places in the tray.
 * Dice that are not thrown lie in theirs, and the thrown ones land in front of them.
 *
 * Nothing, if no throw comes out well. The dice are then shown in their places, as they are for a
 * roll already seen.
 */
export function throwDice(
  dice: readonly { readonly die: string; readonly face: number }[],
  thrown: readonly number[],
  tray: Tray,
  seed: string,
): Throw | null {
  const random = numbers(seed)
  const far = thrown.length === dice.length ? 0 : tray.depth
  const near = far + throwDepth(tray, thrown.length)
  let best: Tumble | null = null
  for (let i = 0; i < TRIES && (best === null || best.still > SOON); i++) {
    const next = tumble(thrown.length, tray.width, far, near, random)
    if (next !== null && (best === null || next.still < best.still)) best = next
  }
  if (best === null || (best.still + BEAT + LINE_UP) * 1000 > THROW_LIMIT_MS) return null
  const { frames, knocks, still } = best
  const last = frames[frames.length - 1]!

  /*
   * Which die each tumbling cube is. The kinds are dealt out at random, so that they land mixed.
   * Of one kind, the cube that lands furthest left takes the first place in the row, so that they
   * do not cross over as they line up.
   */
  const deal = thrown.map((die, i) => ({ die, i, by: random() })).sort((a, b) => a.by - b.by)
  const cubeOf = new Array<number>(thrown.length)
  for (const kind of new Set(thrown.map((i) => dice[i]!.die))) {
    const cubes = deal.flatMap((d, cube) => (dice[d.die]!.die === kind ? [cube] : []))
    cubes.sort((a, b) => last[a]!.at[0] - last[b]!.at[0])
    const own = thrown.flatMap((die, i) => (dice[die]!.die === kind ? [i] : []))
    own.forEach((i, n) => {
      cubeOf[i] = cubes[n]!
    })
  }

  const turned = thrown.map((die, i) => dress(last[cubeOf[i]!]!.turn, dice[die]!.face))
  const lying = (t: number): Pose[] => {
    const x = Math.min(frames.length - 1, Math.max(0, t * FRAMES))
    const a = frames[Math.floor(x)]!
    const b = frames[Math.ceil(x)]!
    const part = x % 1
    return thrown.map((_, i) => {
      const from = a[cubeOf[i]!]!
      const to = b[cubeOf[i]!]!
      return {
        at: [
          from.at[0] + (to.at[0] - from.at[0]) * part,
          from.at[1] + (to.at[1] - from.at[1]) * part,
          from.at[2] + (to.at[2] - from.at[2]) * part,
        ],
        turn: multiply(between(from.turn, to.turn, part), turned[i]!),
      }
    })
  }
  const landed = lying(still)
  const home = thrown.map((die) => inPlace(tray, die, dice[die]!.face))
  const lands = still + BEAT + LINE_UP
  return {
    knocks,
    still,
    lands,
    poses: (t) => {
      if (t <= still) return lying(t)
      if (t >= lands) return home
      const s = Math.max(0, (t - still - BEAT) / LINE_UP)
      const eased = 1 - (1 - s) ** 3
      return landed.map((from, i) => {
        const to = home[i]!
        // Off the tray on the way, at three heights, so that two that cross pass over each other.
        const hop = Math.sin(Math.PI * s) * (10 + 26 * (i % 3))
        return {
          at: [
            from.at[0] + (to.at[0] - from.at[0]) * eased,
            from.at[1] + (to.at[1] - from.at[1]) * eased,
            from.at[2] + (to.at[2] - from.at[2]) * eased + hop,
          ],
          turn: between(from.turn, to.turn, eased),
        }
      })
    },
  }
}
