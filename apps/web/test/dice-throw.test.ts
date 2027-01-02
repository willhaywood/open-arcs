/**
 * The dice thrown into the battle window's tray (`dice-throw.ts`).
 *
 * The engine has rolled before a die is thrown, so the one thing a throw may never do is show
 * another face. Beyond that it has to look like dice: solid ones, that stay in the tray, do not
 * pass through each other and come to rest flat, within the time a bot waits for them.
 */

import { DICE, encodeAction } from '@arcs/engine'
import type { DieRoll } from '@arcs/engine'
import { describe, expect, it } from 'vitest'

import {
  DIE,
  THROW_LIMIT_MS,
  facesUp,
  inPlace,
  onScreen,
  placeBox,
  rolledAt,
  throwDepth,
  throwDice,
  scaleFor,
  trayFor,
  trayHeight,
} from '../src/dice-throw.js'
import type { Pose, Throw } from '../src/dice-throw.js'

/** The widths a tray gets: a phone's, a watcher's panel and the dialog on a desktop. */
const WIDTHS = [330, 416, 676]

const roll = (count: number, n = 0): DieRoll[] =>
  Array.from({ length: count }, (_, i) => ({ die: DICE[(i + n) % 3]!, face: ((i * 5 + n) % 6) + 1 }))
const all = (count: number): number[] => Array.from({ length: count }, (_, i) => i)

/** Throws of a few sizes at every width, each with what was asked for. */
const throws = WIDTHS.flatMap((px) =>
  [1, 2, 3, 6, 9].flatMap((count) =>
    [0, 1, 2, 3].map((n) => {
      const dice = roll(count, n)
      const tray = trayFor(count, px)
      return { name: `${count} at ${px}, ${n}`, dice, tray, plan: throwDice(dice, all(count), tray, `${n}|${count}`) }
    }),
  ),
)
const planned = (t: (typeof throws)[number]): Throw => {
  if (t.plan === null) throw new Error(`no throw of ${t.name}`)
  return t.plan
}
const apart = (a: Pose, b: Pose): number => Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1], a.at[2] - b.at[2])

describe('a throw of the dice', () => {
  it('comes out for every size of roll at every width', () => {
    expect(throws.filter((t) => t.plan === null).map((t) => t.name)).toEqual([])
  })

  it('leaves each die flat with the face it rolled on top, as it stops and in its place', () => {
    for (const t of throws) {
      const plan = planned(t)
      for (const at of [plan.still, plan.lands, plan.lands + 1]) {
        plan.poses(at).forEach((pose, i) => {
          expect(facesUp(pose.turn, t.dice[i]!.face), `${t.name}, die ${i} at ${at}`).toBeGreaterThan(0.99)
          expect(pose.at[2], t.name).toBeCloseTo(DIE / 2, 0)
        })
      }
    }
  })

  it('puts every die in its own place', () => {
    for (const t of throws) {
      planned(t)
        .poses(planned(t).lands)
        .forEach((pose, i) => expect(pose).toEqual(inPlace(t.tray, i, t.dice[i]!.face)))
    }
  })

  it('has the dice down where the player can see all of them', () => {
    for (const t of throws) {
      const plan = planned(t)
      const deep = throwDepth(t.tray, t.dice.length)
      for (const { at } of plan.poses(plan.still)) {
        expect(at[0], t.name).toBeGreaterThan(DIE / 2 - 2)
        expect(at[0], t.name).toBeLessThan(t.tray.width - DIE / 2 + 2)
        expect(at[1], t.name).toBeGreaterThan(DIE / 2 - 2)
        expect(at[1], t.name).toBeLessThan(deep - DIE / 2 + 2)
      }
    }
  })

  it('does not have two dice in one spot as they come to rest', () => {
    for (const t of throws) {
      const lie = planned(t).poses(planned(t).still)
      lie.forEach((a, i) => lie.slice(i + 1).forEach((b) => expect(apart(a, b), t.name).toBeGreaterThan(DIE)))
    }
  })

  it('has dice of a kind line up without crossing over each other', () => {
    for (const t of throws) {
      const lie = planned(t).poses(planned(t).still)
      for (const kind of DICE) {
        const xs = lie.flatMap((pose, i) => (t.dice[i]!.die === kind ? [pose.at[0]] : []))
        expect([...xs].sort((a, b) => a - b), `${t.name}, ${kind}`).toEqual(xs)
      }
    }
  })

  it('starts with every die off the tray, and has them knock into it and each other', () => {
    for (const t of throws) {
      const plan = planned(t)
      for (const { at } of plan.poses(0)) expect(at[0] < 0 || at[0] > t.tray.width, t.name).toBe(true)
      expect(plan.knocks.some((k) => !k.onDie), t.name).toBe(true)
      if (t.dice.length >= 6) expect(plan.knocks.some((k) => k.onDie), t.name).toBe(true)
      for (const k of plan.knocks) {
        expect(k.t).toBeLessThanOrEqual(plan.still)
        expect(k.force).toBeGreaterThan(0)
        expect(k.force).toBeLessThanOrEqual(1)
      }
    }
  })

  it('is over within the time a bot waits for it', () => {
    for (const t of throws) expect(planned(t).lands * 1000, t.name).toBeLessThanOrEqual(THROW_LIMIT_MS)
  })

  it('is the same throw each time it is drawn, and another for another roll', () => {
    const dice = roll(5)
    const tray = trayFor(5, 676)
    const once = (seed: string): readonly Pose[] => throwDice(dice, all(5), tray, seed)!.poses(0.4)
    expect(once('12|a')).toEqual(once('12|a'))
    expect(once('13|a')).not.toEqual(once('12|a'))
  })

  it('throws only the dice that were rerolled, in front of the ones that were kept', () => {
    const dice = roll(6)
    for (const px of WIDTHS) {
      const tray = trayFor(6, px)
      const plan = throwDice(dice, [1, 4], tray, `again|${px}`)!
      expect(plan.poses(0)).toHaveLength(2)
      for (const { at } of plan.poses(plan.still)) expect(at[1]).toBeGreaterThan(tray.depth)
      expect(plan.poses(plan.lands)).toEqual([1, 4].map((i) => inPlace(tray, i, dice[i]!.face)))
    }
  })
})

describe('the tray the dice end up in', () => {
  it('fits every place, and the box to press around it, inside the window', () => {
    for (const px of [270, ...WIDTHS]) {
      for (const count of [1, 6, 7, 12, 18]) {
        const tray = trayFor(count, px)
        const tall = trayHeight(tray, tray.depth)
        expect(tray.places).toHaveLength(count)
        tray.places.forEach((_, i) => {
          const box = placeBox(tray, i)
          expect(box.left, `${count} at ${px}`).toBeGreaterThanOrEqual(0)
          expect(box.left + box.width, `${count} at ${px}`).toBeLessThanOrEqual(px)
          expect(box.top + box.height, `${count} at ${px}`).toBeLessThanOrEqual(tall)
        })
      }
    }
  })

  it('has its near corners, which are drawn widest, inside the window', () => {
    for (const px of WIDTHS) {
      const tray = trayFor(6, px)
      const near = throwDepth(tray, 6)
      expect(onScreen(tray, [0, near, 0])[0]).toBeGreaterThanOrEqual(0)
      expect(onScreen(tray, [tray.width, near, 0])[0]).toBeLessThanOrEqual(px)
    }
  })

  it('is drawn smaller where there is less room, to a size that can be read, and no larger than asked', () => {
    expect([1000, 560, 420, 336, 200].map((px) => scaleFor(px))).toEqual([1, 1, 0.75, 0.6, 0.6])
    expect([1000, 476, 420, 200].map((px) => scaleFor(px, 0.85))).toEqual([0.85, 0.85, 0.75, 0.6])
    expect(trayFor(4, 420).scale).toBe(0.75)
  })

  it('keeps a row in the order of the roll, and starts another when one is full', () => {
    const [one, two] = [trayFor(6, 676), trayFor(6, 270)]
    expect(new Set(one.places.map((p) => p[1])).size).toBe(1)
    expect(new Set(two.places.map((p) => p[1])).size).toBe(2)
    const xs = one.places.map((p) => p[0])
    expect([...xs].sort((a, b) => a - b)).toEqual(xs)
  })
})

describe('which dice a journal entry rolled', () => {
  const dice = roll(4)
  const entry = (action: { type: string } & Record<string, unknown>): string => encodeAction(action)

  it('is all of them for a roll', () => {
    const journal = ['turn/pass()', entry({ type: 'battle/roll', faction: 'red', rolls: dice })]
    expect(rolledAt(journal, 1, 4)).toEqual({ entry: 1, thrown: [0, 1, 2, 3] })
  })

  it('is the ones that went back in the cup for a reroll, and none if all were kept', () => {
    const reroll = (indices: number[]): string => entry({ type: 'battle/reroll', faction: 'red', rolls: dice, indices })
    expect(rolledAt([reroll([1, 3])], 0, 4).thrown).toEqual([1, 3])
    expect(rolledAt([reroll([])], 0, 4).thrown).toEqual([])
  })

  it('is all of them for the Galactic Rifles, and where there is no such entry', () => {
    expect(rolledAt([entry({ type: 'rifles/roll', faction: 'red' })], 0, 2).thrown).toEqual([0, 1])
    expect(rolledAt([], -1, 2)).toEqual({ entry: -1, thrown: [0, 1] })
  })
})
