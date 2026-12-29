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
 *
 * A campaign uses it between two acts as well: the act's result is the same screen, and its
 * footer begins the next act in place of a new game. Dismissed, the next act is begun from the
 * strip (`surfaces.ts`). A campaign played to its end has a winner, as a base game has, and tells
 * each player's three acts in place of the last act's objective.
 *
 * An act's end can be opened again in the acts after it, from the top bar (`TurnMeta`). It is drawn
 * from the game as it stood then, and has only a way to close it.
 */

import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ACT_NAME, CHAPTERS_IN_ACT, FATE, actPowerOf, nextFateOf, notApplied, resolutionOf } from '@arcs/campaign'
import type { Act, FateId } from '@arcs/campaign'
import { courtCard, heldTokens, parseResourceToken, securedCards, slotsOf } from '@arcs/engine'
import type { Continue, FactionId, GameState } from '@arcs/engine'

import { asset } from '../assets.js'
import { fateArt } from '../campaign-art.js'
import { fateSheet, grandFulfilled } from '../fates.js'
import { named, playerName } from '../names.js'
import { store, useInterlude } from '../store.js'
import { colorOf, figureArt, numberText, textOn } from '../theme.js'
import { FaceArt, faceOf } from './LeaderCardReader.js'
import { FateReader } from './FateReader.js'
import { FactionChip, roman } from './ChapterInterlude.js'
import { havenTold } from './Rumors.js'
import { betweenActs, campaignOver } from '../chapter-report.js'
import type { GameHistory } from '../chapter-report.js'

const RESOURCES = ['Material', 'Fuel', 'Weapon', 'Relic', 'Psionic'] as const

/**
 * What a player did in an ambition that paid them. `share` is a Member's part of the Commonwealth's
 * win.
 */
const WORDS = { first: 'won', second: 'second in', tied: 'tied', share: 'shared' } as const

export function GameOverScreen({
  state,
  cont,
}: {
  state: GameState
  cont: Continue
}): JSX.Element | null {
  useInterlude()
  const it = store.interlude
  // Campaign: the screen between two acts is this one, with the next act begun from it.
  const open = it?.kind === 'gameOver' || it?.kind === 'actOver'

  /*
   * The history is a full journal replay — cheap enough to do once, not per render. Keyed on the
   * journal length so a different finished game (new load, next game) recomputes.
   */
  const history = useMemo(
    () => (open ? store.history() : null),
    [open, state.journal.length],
  )

  // Keyed by act: another act starts at the top, and this one keeps its place as the next is begun.
  if (it?.kind === 'past') return it.shown.kind === 'act' ? <Summary key={it.shown.end.state.act} {...it.shown.end} past /> : null
  return open && history !== null ? <Summary key={state.act} state={state} cont={cont} history={history} /> : null
}

function Summary({
  state,
  cont,
  history,
  past = false,
}: {
  state: GameState
  cont: Continue
  history: GameHistory
  /** Opened again from a later act. */
  past?: boolean
}): JSX.Element {
  const winner = history.winner
  // Campaign, between acts: the game goes on, and the act's leader is named as its end would.
  const between = betweenActs(cont)
  const begin = between && cont.kind === 'ask' ? cont.actions.filter((a) => a.type === 'campaign/act-setup') : []
  const act = state.act === 1 || state.act === 2 || state.act === 3 ? state.act : undefined
  const reason =
    cont.kind === 'gameOver'
      ? cont.reason
      : between && act !== undefined
        ? `Act ${roman(act)} ended after ${CHAPTERS_IN_ACT[act]} chapters; ${playerName(winner)} leads with ${history.standings[0]!.power} power`
        : named(history.reason)
  // Campaign: the act's result is ranked; the Intermission then halved the Power for the next act.
  const intermission = actPowerOf(state) !== undefined
  const ended = campaignOver(state)
  const told = havenTold(state)

  return createPortal(
    <div className="draft interlude gos" role="dialog" aria-label={between ? 'Act over' : 'Game over'}>
      <div className="il-col">
        {/* No borrowed art here — the grand-ambitions strips are score charts, not banners. */}
        <header className="gos-banner">
          {/* An act that ends is not a win: the campaign carries on from it. Base games sit at act 0. */}
          <h1 className="draft-title">
            {state.act >= 1 && !ended ? `Act ${roman(state.act)} complete` : 'Victory'}
          </h1>
          <span className="il-sub">{reason}</span>
          {/* Campaign: the Rumors are shown only as the last act ends, and 10 Power goes by them. */}
          {told === undefined ? null : <span className="il-sub">{told}</span>}
          {intermission ? (
            <span className="il-sub">
              The Intermission cleared the Court, destroyed the damaged pieces and halved the Power, and{' '}
              <span style={{ color: colorOf(state.initiativeOrder[0]!) }}>{playerName(state.initiativeOrder[0]!)}</span> took
              the initiative for Act {roman(state.act + 1)}.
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
            {ended ? <ThreeActs history={history} faction={winner} /> : <FateOutcome state={state} faction={winner} open />}
            <ChapterWins history={history} faction={winner} act={state.act} />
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
                {ended ? <ThreeActs history={history} faction={s.faction} /> : <FateOutcome state={state} faction={s.faction} />}
                <ChapterWins history={history} faction={s.faction} act={state.act} compact />
              </div>
            ))}
          </div>
        ) : null}

        <footer className="il-foot">
          {past ? null : begin.length > 0 ? (
            begin.map((a, i) => (
              <button key={i} className="il-continue" onClick={() => store.apply(a)}>
                {String(a['label'] ?? 'Begin the next act')}
              </button>
            ))
          ) : (
            <button className="il-continue" onClick={() => store.reset()}>
              New game
            </button>
          )}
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
        {playerName(faction)}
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
        Act {roman(state.act + 1)} as the {FATE[fate].name}, from {numberText(state.power[faction] ?? 0)} power
        {state.initiativeOrder[0] === faction ? ', with the initiative' : ''}
      </span>
      {/* A game that ends after Act II plays no Act III: the fate chosen for it is a name alone. */}
      {state.isOver && state.act === 2 ? null : <NextActCards fate={fate} act={(state.act + 1) as Act} />}
    </>
  )
}

/**
 * Campaign: the cards a player sets up and plays the next act with, the Fate card and both sides of
 * its objective card for that act, each opening the fate's reader on that face. A kept fate shows
 * its own card for the act.
 */
export function NextActCards({ fate, act }: { fate: FateId; act: Act }): JSX.Element {
  const faces = [
    { key: 'fate', label: 'Fate card' },
    { key: 'setup', label: `Act ${ACT_NAME[act]} setup` },
    { key: 'objective', label: `Act ${ACT_NAME[act]} objective` },
  ] as const
  const [reading, setReading] = useState<(typeof faces)[number]['key'] | null>(null)
  const art = fateArt(fate, act)
  const name = FATE[fate].name
  return (
    <div className="gos-act-two">
      {faces.map((face) => (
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
      {reading === null ? null : <FateReader fate={fate} act={act} first={reading} onClose={() => setReading(null)} />}
    </div>
  )
}

const upperFirst = (text: string): string => text[0]!.toUpperCase() + text.slice(1)

/**
 * Campaign: how the act left a fate player's objective, and their Resolution card as the
 * Intermission resolved it (`resolution.ts`). A failure's Power is already off the total shown
 * beside it, which can be below 0. The card's steps are listed, and below them why they changed
 * nothing where they did not: the fate's carried cards are not built, or the game began before
 * they were (docs/27 section 2.5). The winner's list is open, the runners-up's folded.
 */
export function FateOutcome({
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
  // This act's card: a player whose fate was inert in it resolved none, and has an older one.
  const resolution = resolutionOf(state, faction, state.act === 2 || state.act === 3 ? state.act : 1)
  const done = sheet.left === 0
  const outcome =
    sheet.left === undefined
      ? 'played inert, with no objective: it counts as failed, and no Power is lost'
      : resolution === undefined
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
              <li key={i}>{upperFirst(named(step))}</li>
            ))}
          </ul>
          {resolution.applied ? null : (
            <p className="gos-resolution-note">{upperFirst(notApplied(resolution.fate, resolution.act))}</p>
          )}
        </details>
      )}
    </>
  )
}

/**
 * Campaign, at its end: a player's three acts, each with the fate they played, how its objective
 * came out and the Power they ended it on. Power is one total, halved between acts, so the last is
 * the player's own and the three are not a sum.
 */
export function ThreeActs({ history, faction }: { history: GameHistory; faction: FactionId }): JSX.Element {
  return (
    <ul className="gos-acts">
      {history.acts.map(({ act, parts }) => {
        const part = parts.find((p) => p.faction === faction)
        if (part === undefined) return null
        const outcome =
          part.short === undefined ? undefined : part.short === 0 ? 'objective complete' : `objective failed by ${part.short}`
        return (
          <li key={act}>
            <span className="gos-ch">Act {ACT_NAME[act]}</span>
            <span className="gos-act-fate">
              {FATE[part.fate].name}
              {outcome === undefined ? null : <em className={part.short === 0 ? 'done' : ''}>{outcome}</em>}
            </span>
            <span className="gos-act-power">{numberText(part.power)} power</span>
          </li>
        )
      })}
    </ul>
  )
}

/** The faction's awards, chapter by chapter — the story of where their power came from. */
export function ChapterWins({
  history,
  faction,
  act,
  compact = false,
}: {
  history: GameHistory
  faction: FactionId
  /** The act that ended: a campaign's screen reads that act's chapters only. */
  act: number
  compact?: boolean
}): JSX.Element | null {
  const lines = history.chapters.filter((ch) => ch.act === act).flatMap((ch) => [
    ...ch.results.flatMap((r) =>
      r.awards
        .filter((a) => a.faction === faction)
        .map((a) => ({
          chapter: ch.chapter,
          text: `${WORDS[a.place]} ${r.ambition} (+${a.power})`,
        })),
    ),
    // Campaign: the grand ambitions of a fate kept into Act III, where any was fulfilled.
    ...ch.grand
      .filter((g) => g.faction === faction && g.power > 0)
      .map((g) => ({
        chapter: ch.chapter,
        text: `${grandFulfilled(g.tests)} (+${g.power})`,
      })),
  ])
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
