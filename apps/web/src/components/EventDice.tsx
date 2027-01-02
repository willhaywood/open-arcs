/**
 * The campaign's event die and number die, and their throw across the map.
 *
 * They are drawn after the real ones: black, with white sides. Three sides of the event die are a
 * burst, for the Crises, with a planet symbol cut out of it, and three a scroll, for the Edicts,
 * with the symbol written on it. The number die has its numbers in the game's own lettering.
 *
 * An event's roll is thrown over the map, before its panel opens: the map dims, the dice tumble
 * across it, and what they came to is said in large letters. Then they make way for the panel, which
 * has them lying in it, and the systems about to be hit light up. Every seat sees it, and a press on
 * the map ends it early. The throw itself is `dice-throw.ts`, as for a battle's dice.
 */

import { campaignState } from '@arcs/campaign'
import type { EventRoll } from '@arcs/campaign'
import type { Continue, GameState } from '@arcs/engine'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'

import { seedOf } from '../dice-throw.js'
import { AWAY_MS, EVENT_SIDES, NUMBER_SIDES, SAYS_MS, stopThrow } from '../event-dice.js'
import type { EventSide, StopThrow } from '../event-dice.js'
import { stepShown } from '../event-step.js'
import { DiceTray, seenLanding, toThrow } from './Dice3D.js'
import type { Cube } from './Dice3D.js'

// --- the sides ---------------------------------------------------------------------

/** The burst's points, by how far round and how far out they are. Cut by hand, so not quite even. */
const POINTS = [
  [0, 37], [44, 34.5], [91, 36.5], [137, 35], [180, 37.5], [226, 33.5], [270, 36.5], [316, 35],
] as const
const BURST = (() => {
  const at = (turn: number, out: number): string => {
    const a = (turn * Math.PI) / 180
    return `${(50 + out * Math.sin(a)).toFixed(1)} ${(50 - out * Math.cos(a)).toFixed(1)}`
  }
  const curves = POINTS.map(([from], i) => {
    const [to, out] = POINTS[(i + 1) % POINTS.length]!
    return `Q${at((from + (to < from ? to + 360 : to)) / 2, 18)} ${at(to, out)}`
  })
  return `M${at(...POINTS[0])}${curves.join('')}z`
})()

/** The planet symbols, around the middle of a side. */
const SYMBOL: Readonly<Record<EventSide['symbol'], string>> = {
  Arrow: 'M50 35.5Q58.5 47 63.5 63.5Q57 56.5 50 56.5Q43 56.5 36.5 63.5Q41.5 47 50 35.5z',
  Crescent: 'M57.5 36C46.5 31 37 38.5 37.5 50C38 62 50 68 61 60C53 60.5 47.2 56 46.8 49.5C46.4 43 50.5 38.5 57.5 36z',
  Hex: 'M50 36.5L62 43.3V56.7L50 63.5L38 56.7V43.3z',
}

function EventSideArt({ side }: { side: EventSide }): JSX.Element {
  const symbol = SYMBOL[side.symbol]
  return (
    <svg className="ed-side" viewBox="0 0 100 100" aria-hidden="true">
      {side.outcome === 'crises' ? (
        <>
          <path className="ed-ink" d={BURST} />
          <path className="ed-cut" d={symbol} />
        </>
      ) : (
        <>
          {/* The sheet's edges, then its two rolled ends. */}
          <path
            className="ed-line"
            d="M28 17C21.5 24 21.5 33 25 43C28.5 53.5 35 61 37.5 71C39 77 38.5 80.5 36.5 84C50 86.5 64 86 78 83.5C79 68 75.5 50 68 32"
          />
          <path className="ed-ink" d="M27 16C43 13.5 58 13 73.5 13.5C76.5 20 77 27 75.5 34.5C61 32 46 32 32.5 34C34.5 27 32.5 20.5 27 16z" />
          <path className="ed-ink" d="M23 70.5C27.5 72 31.5 71.5 35.5 69.5C39.5 75 39.5 80 37.5 84.5C32 85.2 27 84 23.5 81C22 77.5 22 74 23 70.5z" />
          <path className="ed-ink" d={symbol} transform="translate(56.5 58) scale(0.88) translate(-50 -50)" />
        </>
      )}
    </svg>
  )
}

const NumberSideArt = ({ number }: { number: number }): JSX.Element => (
  <svg className="ed-side" viewBox="0 0 100 100" aria-hidden="true">
    <text className="ed-number" x="50" y="76.5">
      {number}
    </text>
  </svg>
)

const SIDES: Readonly<Record<string, Cube['sides']>> = {
  Event: EVENT_SIDES.map((side, i) => <EventSideArt key={i} side={side} />),
  Number: NUMBER_SIDES.map((number) => <NumberSideArt key={number} number={number} />),
}

/** The two dice as cubes. Both are pointed out as they land. */
export const eventCubes = (dice: StopThrow['dice']): readonly Cube[] =>
  dice.map(({ die, face }) => ({ die, face, color: '#141417', sides: SIDES[die]!, counts: true }))

// --- across the map ------------------------------------------------------------------

/**
 * How large the dice are over a map of this size. Dice left where they lay for a reroll of the
 * other take more of its height, as what is thrown lands in front of them.
 */
const mapScale = (width: number, height: number, whole: boolean): number =>
  Math.min(2.6, Math.max(0.7, Math.min(width / 300, height / (whole ? 243 : 330))))

/** What was rolled, in large letters. At the Council the Crises were chosen, and not rolled. */
function wordsOf(roll: EventRoll, chosen: boolean): { says: string; under: string | undefined } {
  if (chosen) return { says: `Cluster ${roll.cluster}`, under: roll.symbol }
  return roll.outcome === 'crises'
    ? { says: 'Crises', under: `Cluster ${roll.cluster} · ${roll.symbol}` }
    : { says: 'Edicts', under: undefined }
}

function MapThrow({
  thrown,
  seed,
  roll,
  chosen,
  away,
  onShown,
  onGone,
}: {
  thrown: StopThrow
  seed: string
  roll: EventRoll
  chosen: boolean
  /** Whether it is on its way out, with the panel open. */
  away: boolean
  onShown: () => void
  onGone: () => void
}): JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState<number>()
  const [down, setDown] = useState(false)
  const cubes = useMemo(() => eventCubes(thrown.dice), [thrown.dice])
  const whole = thrown.at.thrown.length === cubes.length
  useLayoutEffect(() => {
    const el = box.current
    if (el !== null) setScale(mapScale(el.clientWidth, el.clientHeight, whole))
    // Its size as it opens. A throw is for one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (!down) return
    const next = setTimeout(away ? onGone : onShown, away ? AWAY_MS : SAYS_MS)
    return () => clearTimeout(next)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [down, away])
  const { says, under } = wordsOf(roll, chosen)
  return (
    <div className={`map-throw${away ? ' away' : ''}`} ref={box} onClick={down && !away ? onShown : undefined}>
      <div className="map-throw-dice">
        {scale === undefined ? null : (
          <DiceTray
            dice={cubes}
            thrown={down ? [] : thrown.at.thrown}
            seed={seed}
            scale={scale}
            onLanded={() => setDown(true)}
          />
        )}
      </div>
      <p className={`map-throw-says ${roll.outcome}${down ? ' on' : ''}`} role="status">
        {down ? (
          <>
            <b>{says}</b>
            {under === undefined ? null : <span>{under}</span>}
          </>
        ) : null}
      </p>
    </div>
  )
}

/** A stop's dice, for the whole screen. */
export interface EventDice {
  /** Where they are in the air, if they are. What they come to is held back until they land. */
  readonly throwing: StopThrow['where'] | undefined
  /** What the map does with the marks they make: nothing yet, or light them up one after another. */
  readonly marks: 'held' | 'in turn' | undefined
  /** The throw over the map, until it has made way for the panel. */
  readonly overlay: JSX.Element | null
  /** For the panel to call when a throw of its own lands. */
  readonly onLanded: () => void
}

export function useEventDice(state: GameState | undefined, cont: Continue | null | undefined): EventDice {
  const [seen, setSeen] = useState<string>()
  const [leaving, setLeaving] = useState(false)
  const thrown = state === undefined || cont === null || cont === undefined ? undefined : stopThrow(state, cont)
  if (state === undefined || cont === null || cont === undefined || thrown === undefined) {
    return { throwing: undefined, marks: undefined, overlay: null, onLanded: () => {} }
  }
  const seed = seedOf(thrown.at.entry, thrown.dice)
  const throwing = toThrow(seed, thrown.at.thrown)
  const step = stepShown(state, cont)
  const roll = campaignState(state).lastEvent
  return {
    throwing: throwing ? thrown.where : undefined,
    marks: throwing ? 'held' : seen === seed ? 'in turn' : undefined,
    onLanded: () => setSeen(seed),
    overlay:
      thrown.where === 'map' && roll !== undefined && (throwing || (leaving && seen === seed)) ? (
        <MapThrow
          key={seed}
          thrown={thrown}
          seed={seed}
          roll={roll}
          chosen={step?.kind === 'roll' && step.from === 'council'}
          away={!throwing}
          onShown={() => {
            seenLanding(seed)
            setSeen(seed)
            setLeaving(true)
          }}
          onGone={() => setLeaving(false)}
        />
      ) : null,
  }
}
