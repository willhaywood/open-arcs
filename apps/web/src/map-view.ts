/**
 * How much of the map a phone shows, and where fingers take it (docs/10 section 2ca).
 *
 * The map is drawn in a frame that does not change size. Zoomed in, the drawing is `k` times the
 * frame and the frame looks at part of it: `u` and `v` are how far across and down the drawing the
 * frame's top left corner is, from 0 to 1. Being fractions, they hold when the phone is turned.
 */

export interface MapView {
  readonly k: number
  readonly u: number
  readonly v: number
}

export interface Finger {
  readonly x: number
  readonly y: number
}

interface Size {
  readonly width: number
  readonly height: number
}

/** A part of the map, in map units. */
export interface MapArea {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

export const WHOLE_MAP: MapView = { k: 1, u: 0, v: 0 }

/** A system to press is 31 to 46px across on a 390px map, so three times that is a thumb's width. */
export const MAX_ZOOM = 3

const between = (low: number, n: number, high: number): number => Math.min(high, Math.max(low, n))
const middle = (f: readonly Finger[]): Finger => ({
  x: f.reduce((n, p) => n + p.x, 0) / f.length,
  y: f.reduce((n, p) => n + p.y, 0) / f.length,
})
const spread = (f: readonly Finger[]): number => (f.length < 2 ? 0 : Math.hypot(f[0]!.x - f[1]!.x, f[0]!.y - f[1]!.y))

/**
 * The view once one or two fingers have gone from `from` to `to`, in CSS pixels from the frame's
 * top left. What was between the fingers stays between them, and the map never leaves the frame.
 */
export function follow(view: MapView, frame: Size, from: readonly Finger[], to: readonly Finger[]): MapView {
  const apart = spread(from)
  const k = between(1, view.k * (apart > 0 ? spread(to) / apart : 1), MAX_ZOOM)
  const [a, b] = [middle(from), middle(to)]
  const u = view.u + a.x / (view.k * frame.width) - b.x / (k * frame.width)
  const v = view.v + a.y / (view.k * frame.height) - b.y / (k * frame.height)
  return { k, u: between(0, u, 1 - 1 / k), v: between(0, v, 1 - 1 / k) }
}

/** The transform that shows `view` with the drawing laid out at `laidOut` times the frame. */
export function transformOf(view: MapView, laidOut: number): string {
  const s = view.k / laidOut
  return `translate(${-view.u * s * 100}%, ${-view.v * s * 100}%) scale(${s})`
}

/** Map units per CSS pixel. The map is fitted whole into its box, so the tighter side decides. */
export const unitsPerPixel = (box: Size, map: Size): number => Math.max(map.width / box.width, map.height / box.height)

/** The part of the map in view, `box` being the size the drawing is laid out at. */
export function areaSeen(view: MapView, box: Size, map: Size): MapArea {
  if (view.k === 1) return { x: 0, y: 0, ...map }
  const units = unitsPerPixel(box, map)
  // Along one side of the frame: what is seen, less the empty band beside a map that does not fill it.
  const along = (offset: number, length: number, whole: number): readonly [number, number] => {
    const start = offset * length * units - (length * units - whole) / 2
    return [between(0, start, whole), between(0, start + (length * units) / view.k, whole)]
  }
  const [left, right] = along(view.u, box.width, map.width)
  const [top, bottom] = along(view.v, box.height, map.height)
  return { x: left, y: top, width: right - left, height: bottom - top }
}

/**
 * Where a list on the map can go: the part of the map in view, and with the whole map in view the
 * empty band beside it too, which a window much wider than its map has.
 */
export function roomFor(view: MapView, box: Size, map: Size): MapArea {
  if (view.k !== 1) return areaSeen(view, box, map)
  const units = unitsPerPixel(box, map)
  const width = box.width * units
  const height = box.height * units
  return { x: (map.width - width) / 2, y: (map.height - height) / 2, width, height }
}

/**
 * How a list of `rows` goes in `room`, `pad` being the edge around it and the space between two of
 * its columns: the fewest columns that leave its rows nearest their full size, and that size.
 */
export function listColumns(rows: number, row: Size, pad: number, room: Size): { columns: number; size: number } {
  const best = { columns: 1, size: 0 }
  for (let columns = 1; columns <= Math.min(rows, 4); columns++) {
    const width = columns * (row.width + pad) + pad
    const height = Math.ceil(rows / columns) * row.height + 2 * pad
    const size = Math.min(1, room.width / width, room.height / height)
    if (size > best.size) Object.assign(best, { columns, size })
  }
  return best
}
