/** Where fingers take a phone's map, and what of it is then in view (docs/10 section 2ca). */
import { describe, expect, it } from 'vitest'

import { MAX_ZOOM, WHOLE_MAP, areaSeen, follow, listColumns, roomFor, transformOf, unitsPerPixel } from '../src/map-view.js'
import type { Finger, MapView } from '../src/map-view.js'

const FRAME = { width: 400, height: 281 }
const MAP = { width: 2528, height: 1776 }
const at = (x: number, y: number): Finger => ({ x, y })
/** Which part of the drawing is under a point of the frame, from 0 to 1 each way. */
const under = (v: MapView, p: Finger): readonly number[] => [v.u + p.x / (v.k * FRAME.width), v.v + p.y / (v.k * FRAME.height)]
const close = (a: readonly number[], b: readonly number[]): void => a.forEach((n, i) => expect(n).toBeCloseTo(b[i]!, 6))

describe('fingers on the map', () => {
  it('keep what is between them between them', () => {
    const v = follow(WHOLE_MAP, FRAME, [at(150, 100), at(200, 140)], [at(130, 90), at(240, 178)])
    expect(v.k).toBeCloseTo(2.2, 6)
    close(under(v, at(185, 134)), under(WHOLE_MAP, at(175, 120)))
  })

  it('move it with one, and it stays under that one', () => {
    const v = follow({ k: 2, u: 0.2, v: 0.2 }, FRAME, [at(200, 150)], [at(170, 160)])
    expect(v.k).toBe(2)
    close(under(v, at(170, 160)), under({ k: 2, u: 0.2, v: 0.2 }, at(200, 150)))
  })

  it('cannot take it out of its frame, or past its largest', () => {
    expect(follow(WHOLE_MAP, FRAME, [at(200, 150)], [at(90, 20)])).toEqual(WHOLE_MAP)
    expect(follow({ k: 2, u: 0.1, v: 0.1 }, FRAME, [at(50, 50)], [at(390, 270)])).toEqual({ k: 2, u: 0, v: 0 })
    expect(follow({ k: 2, u: 0.4, v: 0.4 }, FRAME, [at(390, 270)], [at(10, 10)])).toEqual({ k: 2, u: 0.5, v: 0.5 })
    expect(follow({ k: 2, u: 0.1, v: 0.1 }, FRAME, [at(190, 100), at(210, 100)], [at(0, 100), at(400, 100)]).k).toBe(MAX_ZOOM)
    expect(follow({ k: 2, u: 0.3, v: 0.3 }, FRAME, [at(0, 100), at(400, 100)], [at(190, 100), at(210, 100)])).toEqual(WHOLE_MAP)
  })
})

describe('the drawing', () => {
  it('is scaled while fingers are down, and only moved once it is laid out at its size', () => {
    expect(transformOf({ k: 2, u: 0.25, v: 0.5 }, 1)).toBe('translate(-50%, -100%) scale(2)')
    expect(transformOf({ k: 2, u: 0.25, v: 0.5 }, 2)).toBe('translate(-25%, -50%) scale(1)')
  })

  it('goes by its tighter side', () => {
    expect(unitsPerPixel({ width: 1264, height: 2000 }, MAP)).toBe(2)
    expect(unitsPerPixel({ width: 5000, height: 444 }, MAP)).toBe(4)
  })
})

describe('the part in view', () => {
  it('is all of it until it is enlarged', () => {
    expect(areaSeen(WHOLE_MAP, { width: 900, height: 300 }, MAP)).toEqual({ x: 0, y: 0, ...MAP })
  })

  it('is the part the frame looks at', () => {
    const seen = areaSeen({ k: 2, u: 0.25, v: 0.5 }, { width: 2528, height: 1776 }, MAP)
    expect(seen).toEqual({ x: 632, y: 888, width: 1264, height: 888 })
  })

  it('leaves out the empty bands beside a map that does not fill its frame', () => {
    // Laid out at twice its width: half of it is bands, a quarter on each side.
    const box = { width: 5056, height: 1776 }
    expect(areaSeen({ k: 2, u: 0, v: 0 }, box, MAP)).toEqual({ x: 0, y: 0, width: 1264, height: 888 })
    expect(areaSeen({ k: 2, u: 0.25, v: 0 }, box, MAP)).toEqual({ x: 0, y: 0, width: 2528, height: 888 })
  })
})

describe('a list on the map', () => {
  it('has the bands beside the whole map too, and only what is in view of an enlarged one', () => {
    const box = { width: 5056, height: 1776 }
    expect(roomFor(WHOLE_MAP, box, MAP)).toEqual({ x: -1264, y: 0, width: 5056, height: 1776 })
    const view = { k: 2, u: 0.25, v: 0 }
    expect(roomFor(view, box, MAP)).toEqual(areaSeen(view, box, MAP))
  })

  const ROW = { width: 100, height: 30 }
  it('is one column while its rows fit at their full size', () => {
    expect(listColumns(6, ROW, 10, { width: 1000, height: 200 })).toEqual({ columns: 1, size: 1 })
  })

  it('takes the fewest columns that keep them at it', () => {
    expect(listColumns(7, ROW, 10, { width: 1000, height: 200 })).toEqual({ columns: 2, size: 1 })
    expect(listColumns(20, ROW, 10, { width: 1000, height: 200 })).toEqual({ columns: 4, size: 1 })
  })

  it('and where none does, those that shrink them least, all in the room', () => {
    for (const room of [{ width: 250, height: 150 }, { width: 120, height: 300 }, { width: 500, height: 90 }]) {
      const { columns, size } = listColumns(20, ROW, 10, room)
      expect(size).toBeLessThan(1)
      expect((columns * 110 + 10) * size).toBeLessThanOrEqual(room.width + 1e-9)
      expect((Math.ceil(20 / columns) * 30 + 20) * size).toBeLessThanOrEqual(room.height + 1e-9)
    }
  })
})
