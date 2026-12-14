/**
 * The end of the game, given the whole table: the winner presented by their leader card, what
 * they won chapter by chapter, and the field ranked beneath them.
 *
 * The winner's face is their **leader card** — the game's own portrait of who they were — with
 * the runners-up in the same dress at smaller size. In a campaign the face is the **Fate card**.
 * A base game without leaders gets a plaque instead: the faction's flagship on its own color.
 * "What they won" is real data,
 * not ceremony: the per-chapter ambition awards come from replaying the journal
 * (`buildGameHistory`), so a game loaded from a file five minutes ago still tells its whole
 * story.
 *
 * Same shell and reasoning as the chapter interlude: portalled, outside `Watching` (a finished
 * game has nothing left to guard — every seat and spectator gets the screen), dismissable, and
 * reopenable from the side panel's "View summary".
 */

import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { actPowerOf, fateNameAndSet, nextFateOf, resolutionOf } from '@arcs/campaign'
import type { NextFateId } from '@arcs/campaign'
import { courtCard, heldTokens, parseResourceToken, securedCards, slotsOf } from '@arcs/engine'
import type { Continue, FactionId, GameState } from '@arcs/engine'

import { asset } from '../assets.js'
import { actTwoArt } from '../campaign-art.js'
import { fateSheet } from '../fates.js'
import { store, useInterlude } from '../store.js'
import { colorOf, figureArt, numberText, textOn } from '../theme.js'
import { FaceArt, faceOf } from './LeaderCardReader.js'
import { FateReader } from './FateReader.js'
import { FactionChip, roman } from './ChapterInterlude.js'
import type { GameHistory } from '../chapter-report.js'

const RESOURCES = ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'] as const

export function GameOverScreen({
  state,
  cont,
}: {
  state: GameState
  cont: Continue
}): JSX.Element | null {
  useInterlude()
  const open = store.interlude?.kind === 'gameOver'

  /*
   * The history is a full journal replay — cheap enough to do once, not per render. Keyed on the
   * journal length so a different finished game (new load, next game) recomputes.
   */
  const history = useMemo(
    () => (open ? store.history() : null),
    [open, state.journal.length],
  )

  if (!open || history === null) return null

  const winner = history.winner
  const reason = cont.kind === 'gameOver' ? cont.reason : history.reason
  // Campaign: the act's result is ranked; the Intermission then halved the Power for the next act.
  const intermission = actPowerOf(state) !== undefined

  return createPortal(
    <div className="draft interlude gos" role="dialog" aria-label="Game over">
      <div className="il-col">
        {/* No borrowed art here — the grand-ambitions strips are score charts, not banners. */}
        <header className="gos-banner">
          {/* An act that ends is not a win: the campaign carries on from it. Base games sit at act 0. */}
          <h1 className="draft-title">
            {state.act >= 1 ? `Act ${roman(state.act)} complete` : 'Victory'}
          </h1>
          <span className="il-sub">{reason}</span>
          {intermission ? (
            <span className="il-sub">
              The Intermission cleared the Court, destroyed the damaged pieces and halved the Power, and{' '}
              <span style={{ color: colorOf(state.initiativeOrder[0]!) }}>{state.initiativeOrder[0]}</span> took
              the initiative for Act II.
            </span>
          ) : null}
        </header>

        <div className="gos-hero-row">
          <LeaderPortrait state={state} faction={winner} hero />
          <div className="gos-hero-story">
            <FactionChip faction={winner} />
            <span className="gos-final-power">
              {numberText(history.standings[0]!.power)} <em>power</em>
            </span>
            {intermission ? <NextAct state={state} faction={winner} /> : null}
            <FateOutcome state={state} faction={winner} open />
            <ChapterWins history={history} faction={winner} />
            <FinalHoldings state={state} faction={winner} />
          </div>
        </div>

        {history.standings.length > 1 ? (
          <div className="gos-runners">
            {history.standings.slice(1).map((s, i) => (
              <div key={s.faction} className="gos-runner">
                <span className="gos-rank">{i + 2}</span>
                <LeaderPortrait state={state} faction={s.faction} />
                <FactionChip faction={s.faction} />
                <span className="gos-runner-power">{numberText(s.power)} power</span>
                {intermission ? <NextAct state={state} faction={s.faction} /> : null}
                <FateOutcome state={state} faction={s.faction} />
                <ChapterWins history={history} faction={s.faction} compact />
              </div>
            ))}
          </div>
        ) : null}

        <footer className="il-foot">
          <button className="il-continue" onClick={() => store.reset()}>
            New game
          </button>
          <button className="il-close" onClick={() => store.dismissInterlude()}>
            Close
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}

/**
 * The faction's face: their leader card when the game has leaders, their Fate card in a
 * campaign, else a plaque with their flagship on their colour — the base game's closest thing
 * to a portrait.
 */
function LeaderPortrait({
  state,
  faction,
  hero = false,
}: {
  state: GameState
  faction: FactionId
  hero?: boolean
}): JSX.Element {
  const face = faceOf(state, faction)
  const frame = { boxShadow: `0 0 ${hero ? 34 : 16}px ${colorOf(faction)}66, 0 0 0 2px ${colorOf(faction)}` }
  if (face !== undefined) {
    // The illustration, not the document — with the card's name restored beneath it, since
    // the crop takes the card's own name band away.
    return (
      <span className={`gos-portrait${hero ? ' hero' : ''}`}>
        <FaceArt face={face} className={`gos-leader${hero ? ' hero' : ''}`} style={frame} />
        <span className="gos-leader-name" style={{ color: colorOf(faction) }}>
          {face.name}
        </span>
      </span>
    )
  }
  return (
    <div className={`gos-plaque${hero ? ' hero' : ''}`} style={frame}>
      <img src={figureArt(faction, 'flagship') ?? figureArt(faction, 'city') ?? undefined} alt="" />
      <span style={{ color: colorOf(faction) === '#e8e8ea' ? textOn(faction) : colorOf(faction) }}>
        {faction}
      </span>
    </div>
  )
}

/**
 * Campaign: the fate a player chose for the next act at the Intermission, and the Power they start
 * it with once the Intermission has halved it. Every player chooses one, so a player without one
 * has not reached the choice yet and shows nothing.
 */
function NextAct({ state, faction }: { state: GameState; faction: FactionId }): JSX.Element | null {
  const fate = nextFateOf(state, faction)
  if (fate === undefined) return null
  return (
    <>
      <span className="gos-next-act">
        Act II as the {fateNameAndSet(fate).name}, from {numberText(state.power[faction] ?? 0)} power
        {state.initiativeOrder[0] === faction ? ', with the initiative' : ''}
      </span>
      <ActTwoCards fate={fate} />
    </>
  )
}

const ACT_TWO_FACES = [
  { key: 'fate', label: 'Fate card' },
  { key: 'setup', label: 'Act II setup' },
  { key: 'objective', label: 'Act II objective' },
] as const

/**
 * Campaign: the cards a player sets up and plays Act II with, the Fate card and both sides of its
 * Act II objective card, each opening the fate's reader on that face. A kept Act I fate shows its
 * own Act II card. Act II is not built, so the cards are there to be read.
 */
export function ActTwoCards({ fate }: { fate: NextFateId }): JSX.Element {
  const [reading, setReading] = useState<(typeof ACT_TWO_FACES)[number]['key'] | null>(null)
  const art = actTwoArt(fate)
  const name = fateNameAndSet(fate).name
  return (
    <div className="gos-act-two">
      {ACT_TWO_FACES.map((face) => (
        <button
          key={face.key}
          type="button"
          className="gos-act-two-card"
          title={`The ${name}: ${face.label}. Click to read.`}
          onClick={() => setReading(face.key)}
        >
          <img src={art[face.key === 'fate' ? 'card' : face.key]} alt={`The ${name}: ${face.label}`} />
          <span>{face.label}</span>
        </button>
      ))}
      {reading === null ? null : <FateReader fate={fate} act={2} first={reading} onClose={() => setReading(null)} />}
    </div>
  )
}

/**
 * Campaign: how the act left a fate player's objective, and their Resolution card as the
 * Intermission resolved it (`resolution.ts`). A failure's Power is already off the total shown
 * beside it, which can be below 0. The card's other steps are for Act II, which is not built, so
 * they are listed for the table to read and change nothing yet. The winner's list is open, the
 * runners-up's folded.
 */
function FateOutcome({
  state,
  faction,
  open = false,
}: {
  state: GameState
  faction: FactionId
  open?: boolean
}): JSX.Element | null {
  const sheet = fateSheet(state, faction)
  if (sheet === undefined) return null
  const resolution = resolutionOf(state, faction)
  const done = sheet.left === 0
  const outcome =
    resolution === undefined
      ? done
        ? 'objective complete'
        : `${sheet.left} short of the objective`
      : resolution.completed
        ? 'objective complete'
        : `failed by ${resolution.short}: −${resolution.powerLost} power`
  return (
    <>
      <span className={`gos-fate${done ? ' done' : ''}`}>
        {sheet.name}: {sheet.objective} — {outcome}
      </span>
      {resolution === undefined ? null : (
        <details className="gos-resolution" open={open}>
          <summary>Resolution card</summary>
          <ul>
            {resolution.steps.map((step, i) => (
              <li key={i}>{step[0]!.toUpperCase() + step.slice(1)}</li>
            ))}
          </ul>
        </details>
      )}
    </>
  )
}

/** The faction's awards, chapter by chapter — the story of where their power came from. */
function ChapterWins({
  history,
  faction,
  compact = false,
}: {
  history: GameHistory
  faction: FactionId
  compact?: boolean
}): JSX.Element | null {
  const lines = history.chapters.flatMap((ch) =>
    ch.results.flatMap((r) =>
      r.awards
        .filter((a) => a.faction === faction)
        .map((a) => ({
          chapter: ch.chapter,
          text: `${a.place === 'first' ? 'won' : a.place === 'second' ? 'second in' : 'tied'} ${r.ambition} (+${a.power})`,
        })),
    ),
  )
  if (lines.length === 0) {
    return compact ? null : <p className="gos-wins-none">Never scored an ambition.</p>
  }
  return (
    <ul className={`gos-wins${compact ? ' compact' : ''}`}>
      {lines.map((l, i) => (
        <li key={i}>
          <span className="gos-ch">Chapter {roman(l.chapter)}</span> — {l.text}
        </li>
      ))}
    </ul>
  )
}

/** What is still on their board at the end: resources and secured court cards. */
function FinalHoldings({ state, faction }: { state: GameState; faction: FactionId }): JSX.Element | null {
  const held = heldTokens(state.resources, slotsOf(state, faction))
  const counts = new Map<string, number>()
  for (const t of held) {
    const r = parseResourceToken(t).resource
    counts.set(r, (counts.get(r) ?? 0) + 1)
  }
  const secured = securedCards(state, faction)
  if (counts.size === 0 && secured.length === 0) return null
  return (
    <div className="gos-holdings">
      {RESOURCES.filter((r) => (counts.get(r) ?? 0) > 0).map((r) => (
        <span key={r} className="il-res">
          <img src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt={r} />
          ×{counts.get(r)}
        </span>
      ))}
      {secured.map((id) => (
        <span key={id} className="gos-card-pill" title={courtCard(id).name}>
          {courtCard(id).name}
        </span>
      ))}
    </div>
  )
}
