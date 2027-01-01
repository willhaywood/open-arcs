/**
 * The end-of-chapter interlude: scoring, shown where it happens to matter — between chapters,
 * over the whole table.
 *
 * Scoring used to be log lines scrolling past while the board snapped into the next chapter.
 * This screen holds that moment: each declared ambition with its marker values, who won it and
 * for how much (the engine's own demotion and tie language preserved), what everyone was holding
 * when the count was made, and the power standings against the goal.
 *
 * The store pauses the bots while it is up and re-arms them on dismissal; in an all-bot game
 * nobody needs to click, so it dismisses itself after a few seconds and the show keeps rolling.
 * Rendered outside `Watching` — a summary is not a decision, and every seat and spectator gets
 * to read and dismiss it — and portalled to the body so no stacking context can trap it.
 *
 * It can be opened again later from the top bar (`TurnMeta`), and then has only a way to close it.
 */

import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Location, contentsOf, resourcesHad } from '@arcs/engine'
import type { Ambition, FactionId, GameState, Resource } from '@arcs/engine'

import { asset } from '../assets.js'
import { named, playerName } from '../names.js'
import { chaptersIn } from '../progress.js'
import { store, useInterlude } from '../store.js'
import { colorOf, numberText, textOn } from '../theme.js'
import { CommonwealthMark } from './CommonwealthMark.js'
import { Conspiracy } from './Conspiracy.js'
import { FaceArt, faceOf } from './LeaderCardReader.js'
import type { AmbitionResult, ChapterReport, CommonwealthResult, ConspiracyResult } from '../chapter-report.js'

/** How long an all-bot game lingers on the screen before play resumes on its own. */
const ALL_BOT_LINGER_MS = 8000

export function roman(n: number): string {
  return ['I', 'II', 'III', 'IV', 'V'][n - 1] ?? String(n)
}

/** The resources an ambition counts, for the holdings row's icons. */
const AMBITION_RESOURCES: Partial<Record<Ambition, readonly Resource[]>> = {
  Tycoon: ['Material', 'Fuel'],
  Keeper: ['Relic'],
  Empath: ['Psionic'],
}

const PLACE_LABEL = { first: 'Won', second: '2nd', tied: 'Tied', share: 'Share' } as const

export function ChapterInterlude(): JSX.Element | null {
  useInterlude()
  const it = store.interlude
  const open = it?.kind === 'chapter'

  // The all-bot auto-dismiss. Keyed on `open` so a fresh interlude restarts the clock.
  useEffect(() => {
    if (!open || !store.allBots()) return
    const t = setTimeout(() => store.dismissInterlude(), ALL_BOT_LINGER_MS)
    return () => clearTimeout(t)
  }, [open])

  const past = it?.kind === 'past'
  const shown = past ? it.shown : it
  if (shown?.kind !== 'chapter') return null
  const { report, prevState } = shown

  return createPortal(
    // Keyed, so that going from one past chapter to another starts at the top.
    <div
      key={`${report.act}.${report.chapter}`}
      className="draft interlude"
      role="dialog"
      aria-label={`Chapter ${report.chapter} scoring`}
    >
      <div className="il-col">
        <header className="il-head">
          <img className="il-chapter-art" src={asset(`game-assets/chapter-${report.chapter}.webp`)} alt="" />
          <div>
            <h1 className="draft-title">
              Chapter {roman(report.chapter)} <span className="il-of">of {roman(chaptersIn(report.act))}</span>
            </h1>
            <span className="il-sub">Ambitions scored</span>
          </div>
          {/* Campaign: the act the chapter is in, as each act counts its chapters from I. */}
          {report.act >= 1 ? (
            <img className="il-act-art" src={asset(`game-assets/act-${report.act}.webp`)} alt={`Act ${roman(report.act)}`} />
          ) : null}
        </header>

        <div className="il-body">
          {report.results.length === 0 ? (
            <p className="il-none">No ambitions were declared this chapter.</p>
          ) : (
            report.results.map((r) => <AmbitionRow key={r.ambition} r={r} prev={prevState} />)
          )}

          {report.cleanup.trophies || report.cleanup.captives ? (
            <p className="il-cleanup">
              All{' '}
              {[report.cleanup.trophies ? 'trophies' : null, report.cleanup.captives ? 'captives' : null]
                .filter(Boolean)
                .join(' and ')}{' '}
              returned to their owners
              {report.cleanup.kept.map(({ faction, n, by }) => `, except ${n} that ${playerName(faction)} kept (${by})`).join('')}.
            </p>
          ) : null}

          {report.grand.length === 0 ? null : <GrandAmbitions report={report} />}
          <PowerStrip report={report} act={prevState.act} />
          <ObjectiveStrip report={report} />
        </div>

        <footer className="il-foot">
          <button className="il-continue" onClick={() => store.dismissInterlude()}>
            {past ? 'Close' : `Continue to Chapter ${roman(report.chapter + 1)}`}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}

/** A faction's name chip, worn everywhere on these screens. */
export function FactionChip({ faction }: { faction: FactionId }): JSX.Element {
  return (
    <span className="il-chip" style={{ background: colorOf(faction), color: textOn(faction) }}>
      {playerName(faction)}
    </span>
  )
}

/**
 * Campaign: what the Commonwealth Ambition marker made of an ambition, in words. What each player
 * was paid is beside it, as for any other.
 */
export function commonwealthLine({ outcome, total, pot }: CommonwealthResult): string {
  switch (outcome) {
    case 'won':
      return `won with ${total}, and splits ${pot} Power evenly among its Members`
    case 'beaten':
      return `had ${total}. A player outside it won, for twice the Power`
    case 'tied':
      return `had ${total}, tied for first, so it pays nobody`
    case 'none':
      return `had ${total}, and it pays nobody`
  }
}

/**
 * The Commonwealth's line of an ambition's row: its marker, how it did, and who won by their own
 * count.
 */
export function CommonwealthRow({ result }: { result: CommonwealthResult }): JSX.Element {
  return (
    <div className="il-commonwealth">
      <span className="il-commonwealth-mark">
        <CommonwealthMark />
      </span>
      <span>
        <b>The Commonwealth</b> {commonwealthLine(result)}.
      </span>
      {result.ownWin === undefined ? null : (
        <span title="Everything but the ambition's Power reads each player's own count: objectives, and cards that ask who won">
          <FactionChip faction={result.ownWin} /> won it by their own count.
        </span>
      )}
    </div>
  )
}

/**
 * Campaign: the Conspiracies revealed on an ambition, each by the player it named, and whether that
 * player was first or tied for first.
 */
export function ConspiracyRow({ revealed }: { revealed: readonly ConspiracyResult[] }): JSX.Element {
  return (
    <div className="il-conspiracies">
      <b>{revealed.length === 1 ? 'Conspiracy' : 'Conspiracies'}</b>
      {revealed.map(({ color, right }, i) => (
        <span key={i} className={right ? 'right' : 'wrong'}>
          <Conspiracy color={color} /> {playerName(color)}, {right ? 'right' : 'wrong'}
        </span>
      ))}
    </div>
  )
}

/** A grand ambition's mark: fulfilled, or not. */
export const GrandMark = ({ met }: { met: boolean }): JSX.Element => (
  <b className={`grand-mark${met ? ' met' : ''}`} aria-label={met ? 'fulfilled' : 'not fulfilled'}>
    {met ? '✓' : '✗'}
  </b>
)

/**
 * Campaign: the grand ambitions of the fates kept into Act III, under the declared ones they are
 * scored with: each player's two, which were fulfilled and why, and the Power they paid.
 */
export function GrandAmbitions({ report }: { report: ChapterReport }): JSX.Element {
  return (
    <section className="il-ambition-row il-grand">
      <div className="il-ambition">
        <span className="il-ambition-name">Grand ambitions</span>
        <img
          className="il-grand-chart"
          src={asset(`game-assets/grand-ambitions-${report.chapter}.webp`)}
          alt={`What grand ambitions pay in chapter ${report.chapter}: for one, and for both`}
        />
      </div>
      <div className="il-grand-players">
        {report.grand.map(({ faction, fate, tests, power }) => (
          <div key={faction} className="il-grand-player">
            <span className="il-award">
              <FactionChip faction={faction} />
              <span className="il-objective-fate">{fate}</span>
              <span className="il-power">+{power}</span>
            </span>
            {tests.map((t) => (
              <span key={t.asks} className="il-grand-test" title={t.asks}>
                <GrandMark met={t.met} /> {t.asks} <em>({named(t.why)})</em>
              </span>
            ))}
          </div>
        ))}
      </div>
    </section>
  )
}

function AmbitionRow({ r, prev }: { r: AmbitionResult; prev: GameState }): JSX.Element {
  return (
    <section className="il-ambition-row">
      <div className="il-ambition">
        <span className="il-ambition-name">{r.ambition}</span>
        <span className="il-markers">
          {r.markers.map((m, i) => (
            <img
              key={i}
              src={asset(`game-assets/ambition/ambition-values-${m.high}-${m.low}.webp`)}
              alt={`${m.high}/${m.low}`}
            />
          ))}
        </span>
      </div>

      <div className="il-awards">
        {r.commonwealth === undefined ? null : <CommonwealthRow result={r.commonwealth} />}
        {r.noOneScored ? <span className="il-none">No one scored it.</span> : null}
        {r.awards.map((a) => {
          // The leader, or in a campaign the fate. Neither changes while a chapter is scored.
          const face = faceOf(prev, a.faction)
          return (
            <span key={`${a.faction}-${a.place}`} className="il-award">
              {face !== undefined ? <FaceArt face={face} className="il-leader-thumb" /> : null}
              <FactionChip faction={a.faction} />
              <span className="il-place">{PLACE_LABEL[a.place]}</span>
              <span className="il-power">+{a.power}</span>
              {a.demoted ? <span className="il-demoted">(their leader)</span> : null}
              {a.asSecond ? <span className="il-demoted">(Vow of Survival)</span> : null}
            </span>
          )
        })}
        {r.phantom.map((place, i) => (
          <span key={`phantom-${i}`} className="il-award il-phantom">
            out-of-play resources — {PLACE_LABEL[place].toLowerCase()}
          </span>
        ))}
        {r.conspiracies.length === 0 ? null : <ConspiracyRow revealed={r.conspiracies} />}
      </div>

      <Holdings r={r} prev={prev} />
    </section>
  )
}

/**
 * What the count was made over: the resource icons an ambition scores, per faction that held
 * any, or the trophy/captive tallies for Warlord and Tyrant (no icon art exists for those —
 * the number is the figure). A resource is counted wherever the player had it, on their cards and
 * in a supply that was theirs too, and what their Guild cards' suits added is said after it. Under
 * War Profiteering, Warlord counts Weapons past the Trophies. Captives count the resources Green
 * Vault put with them. Edenguard is of planets, and Blightkin of systems.
 */
export function Holdings({ r, prev }: { r: AmbitionResult; prev: GameState }): JSX.Element | null {
  if (r.holdings.length === 0) return null
  const resources = AMBITION_RESOURCES[r.ambition]
  return (
    <div className="il-holdings">
      {r.holdings.map((h) => (
        <span key={h.faction} className="il-holding" title={`${playerName(h.faction)}: ${h.value}`}>
          <i className="il-dot" style={{ background: colorOf(h.faction) }} />
          {r.ambition === 'Warlord' ? (
            <WarlordHolding h={h} prev={prev} />
          ) : r.ambition === 'Edenguard' ? (
            <span>{h.value === 1 ? '1 planet' : `${h.value} planets`}</span>
          ) : r.ambition === 'Blightkin' ? (
            <span>{h.value === 1 ? '1 system' : `${h.value} systems`}</span>
          ) : resources === undefined ? (
            <span>{h.value === 1 ? '1 captive' : `${h.value} captives`}</span>
          ) : (
            <Icons h={h} resources={resources} prev={prev} />
          )}
        </span>
      ))}
    </div>
  )
}

type Holding = AmbitionResult['holdings'][number]

/**
 * A count made of resource icons: the resources the player had, and the rest, which is what their
 * Guild cards added (`metric`). A card adds 1 icon of its suit, or 2 under Guild Supremacy, so the
 * number is of icons and not of cards.
 */
function Icons({ h, resources, prev }: { h: Holding; resources: readonly Resource[]; prev: GameState }): JSX.Element {
  const had = resources.map((resource) => ({ resource, n: resourcesHad(prev, h.faction, resource) }))
  const cards = h.value - had.reduce((sum, { n }) => sum + n, 0)
  return (
    <>
      {had.map(({ resource, n }) =>
        n === 0 ? null : (
          <span key={resource} className="il-res">
            <img src={asset(`game-assets/icon/${resource.toLowerCase()}.webp`)} alt={resource} />×{n}
          </span>
        ),
      )}
      {cards === 0 ? null : <span>{cards} from cards</span>}
    </>
  )
}

/** What a player's Warlord count was made of: Trophies, and by a kept Magnate's law Weapons. */
function WarlordHolding({ h, prev }: { h: Holding; prev: GameState }): JSX.Element {
  const trophies = contentsOf(prev.figures, Location.trophies(h.faction)).length
  // Weapons count only by that law, so with nothing past the Trophies there are none to show.
  const armed = h.value - trophies
  return (
    <>
      {trophies === 0 ? null : <span>{trophies === 1 ? '1 trophy' : `${trophies} trophies`}</span>}
      {armed === 0 ? null : <Icons h={{ ...h, value: armed }} resources={['Weapon']} prev={prev} />}
    </>
  )
}

/**
 * Campaign: where each fate player's objective marker stands after the scoring.
 *
 * Beside the power because it is the same kind of line (a number before, a number after) and
 * because for a fate that advances on ambitions, this scoring is what moved it.
 */
function ObjectiveStrip({ report }: { report: ChapterReport }): JSX.Element | null {
  if (report.objectives.length === 0) return null
  return (
    <div className="il-power-strip il-objectives">
      {report.objectives.map((o) => (
        <span key={o.faction} className="il-power-cell" title={`${playerName(o.faction)}'s objective marker`}>
          <FactionChip faction={o.faction} />
          <span className="il-objective-fate">{o.fate}</span>
          <span className="il-objective-left">
            <img className="il-objective-mark" src={asset('game-assets/icon/objective.webp')} alt="objective" />
            <span className="il-power-nums">
              {o.before}
              {o.after !== o.before ? (
                <>
                  {' → '}
                  <b className="il-delta">{o.after === 0 ? 'complete' : o.after}</b>
                </>
              ) : null}
              {o.after === 0 ? null : <em className="il-objective-togo"> to go</em>}
            </span>
          </span>
        </span>
      ))}
    </div>
  )
}

function PowerStrip({ report, act }: { report: ChapterReport; act: number }): JSX.Element {
  const threshold = 39 - report.factions.length * 3
  return (
    <div className="il-power-strip">
      {report.power.map((p) => (
        <span key={p.faction} className="il-power-cell">
          <FactionChip faction={p.faction} />
          <span className="il-power-nums">
            {numberText(p.before)}
            {p.after !== p.before ? (
              <>
                {' → '}
                <b className="il-delta">{numberText(p.after)}</b>
              </>
            ) : null}
          </span>
        </span>
      ))}
      {/* A campaign act has no power goal. Base games sit at act 0. */}
      {act >= 1 ? null : (
        <img
          className="il-goal"
          src={asset(`game-assets/goal-${threshold}.webp`)}
          alt={`${threshold} power to win`}
          title={`${threshold} power wins the game`}
        />
      )}
    </div>
  )
}
