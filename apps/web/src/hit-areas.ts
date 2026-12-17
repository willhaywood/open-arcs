/**
 * The map's click areas, kept apart.
 *
 * A system's target is a circle sized to the pieces in it (`centreOf` in `Board`), from 86 to
 * nearly 300 map units, so a crowded system's circle reaches over its neighbors' centers. Where
 * two targets overlapped, the one drawn last took the click and the hover: a click on one system's
 * reticle could pick the system beside it.
 *
 * So each target is cut back to the points nearer its own center than any other target's center.
 * An overlap is shared down the middle, nothing outside the circle is added, and a target's own
 * center is always its own. The reticles are drawn apart from this and do not change.
 */

export interface HitCircle {
  readonly cx: number
  readonly cy: number
  readonly r: number
}

type Point = readonly [number, number]

/** How many sides the circle is drawn with before it is cut. */
const SIDES = 48

/**
 * A target's click area as a polygon: its circle, cut by the line halfway to each rival center
 * that is near enough to reach it. A rival at the target's own center (a second target in the
 * same place) does not cut it.
 */
export function hitPolygon(target: HitCircle, rivals: readonly Pick<HitCircle, 'cx' | 'cy'>[]): Point[] {
  let polygon: Point[] = Array.from({ length: SIDES }, (_, i) => {
    const a = (2 * Math.PI * i) / SIDES
    return [target.cx + target.r * Math.cos(a), target.cy + target.r * Math.sin(a)] as const
  })
  for (const rival of rivals) {
    const dx = rival.cx - target.cx
    const dy = rival.cy - target.cy
    const d = Math.hypot(dx, dy)
    if (d < 1e-6 || d / 2 >= target.r) continue
    const mx = (target.cx + rival.cx) / 2
    const my = (target.cy + rival.cy) / 2
    // Positive on the rival's side of the halfway line.
    polygon = cut(polygon, (p) => (p[0] - mx) * dx + (p[1] - my) * dy)
  }
  return polygon
}

/** The part of a convex polygon where `side` is not positive. */
function cut(polygon: readonly Point[], side: (p: Point) => number): Point[] {
  const kept: Point[] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]!
    const b = polygon[(i + 1) % polygon.length]!
    const sa = side(a)
    const sb = side(b)
    if (sa <= 0) kept.push(a)
    if (sa <= 0 !== sb <= 0) {
      const t = sa / (sa - sb)
      kept.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])])
    }
  }
  return kept
}

/** The polygon as an SVG path. */
export function hitPath(polygon: readonly Point[]): string {
  return `M${polygon.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`
}
