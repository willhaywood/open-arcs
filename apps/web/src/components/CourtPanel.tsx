/**
 * The court: the face-up cards Influence and Secure act on, stacked down the left of the
 * board beside the played-card rail.
 *
 * Court card art is 744x1039 with real body text on it, so no size that fits in a side rail
 * is readable — the rail is for *state* (who holds how many agents, who leads) and clicking
 * a card opens it full size to actually read. That split is why the cards can stay small
 * here without the panel being useless.
 *
 * Agents are the readable state: a card is securable only on a **strict** majority, so the
 * leader is ringed only when genuinely ahead and a tie is shown as a tie.
 */

import { ARMISTICES, DIPLOMATIC_FIASCO } from '@arcs/campaign'
import { CourtPile, PASSAGE_STORMS, contentsOf, courtSlots, rulesOf } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { useState } from 'react'

import { courtFlashSlot, liveFlash } from '../move-events.js'
import { councilDecided, courtArt, railSlots, readSlot } from '../court-slot.js'
import { courtTokenArt, courtTokenWords, leadWords } from '../feudal-courts.js'
import { playerName } from '../names.js'
import { store, useMoves } from '../store.js'
import { colorOf, figureArt } from '../theme.js'
import { CardZoom } from './CardZoom.js'
import { asset } from '../assets.js'

/**
 * What a card attached to a Court card does there. An Armistice and Passage Storms are not taken
 * with it.
 */
export function attachedNote(id: string, name: string): string {
  if (id === PASSAGE_STORMS) {
    return (
      `${name}: whoever secures this card may move ships from the Twisted Passage to any planets, and it ` +
      'stays in the Court. In a Court Crisis here it hits each piece in the Twisted Passage.'
    )
  }
  if (rulesOf(id) === DIPLOMATIC_FIASCO) {
    return (
      `${name}: whoever secures this card takes it too, and it is buried once each of their Rivals with more Guild ` +
      'cards than agents in supply has discarded Guild cards to match. In a Court Crisis here every player does.'
    )
  }
  return ARMISTICES.includes(id)
    ? `${name}: while it is in the Court, Members of the Commonwealth cannot harm each other or Free buildings. ` +
        'Whoever secures this card moves its agents to other Court cards first, and it goes back under its edict.'
    : `${name}: whoever secures this card takes it too.`
}

export function CourtPanel({ state }: { state: GameState }): JSX.Element {
  const slots = railSlots(state, courtSlots(state.factions.length)).map((n) => readSlot(state, n))
  // Campaign: the Imperial Council, Decided, is closed to agents until something reopens it.
  const decided = councilDecided(state)
  const deckLeft = contentsOf(state.courtCards, CourtPile.deck()).length
  const [open, setOpen] = useState<number | null>(null)
  // A bot or another player influencing, securing or ransacking flashes the slot (move-events.ts).
  useMoves()
  const flash = liveFlash(store.moveEvents, performance.now(), courtFlashSlot)

  const zoomed = open === null ? undefined : slots.find((s) => s.n === open)

  return (
    <div className="court-rail">
      <div className="court-head">
        <span>Court</span>
      </div>

      {/*
        The draw pile, as a pile: the deck's own back with what is left standing on it. It was a
        bare number beside the heading, which said the same thing without looking like the stack of
        cards it is — and the rail is otherwise all card art.
      */}
      <div
        className={`court-draw${deckLeft === 0 ? ' empty' : ''}`}
        title={
          deckLeft === 0
            ? 'The court deck is exhausted'
            : `${deckLeft} card${deckLeft === 1 ? '' : 's'} left in the court deck`
        }
      >
        {deckLeft > 0 ? (
          <img src={asset('game-assets/court/court-back.webp')} alt="" />
        ) : null}
        <span className="court-draw-n">{deckLeft}</span>
      </div>

      {slots.map((s) => (
        <button
          key={flash?.value === s.n ? `${s.n}-evt-${flash.id}` : s.n}
          type="button"
          className={`court-slot${s.cardId === undefined ? ' empty' : ''}${
            flash?.value === s.n ? ' evt-flash' : ''
          }${s.kind === 'council' && decided ? ' decided' : ''}`}
          style={s.leader ? { borderColor: colorOf(s.leader) } : undefined}
          disabled={s.cardId === undefined}
          onClick={() => setOpen(s.n)}
          title={
            s.cardId === undefined
              ? 'Empty slot'
              : `${
                  s.kind === 'council' ? `${s.name}, ${decided ? 'Decided: closed to agents' : 'In Session'}` : s.name
                }${s.attached.length === 0 ? '' : `, with ${s.attached.map((a) => a.name).join(' and ')} attached`}${
                  s.court === undefined ? '' : `. ${courtTokenWords(state, s.court)}`
                } — click to enlarge`
          }
        >
          {s.cardId !== undefined && (
            <img
              className="court-art"
              src={courtArt(s.cardId, state)}
              alt={s.name}
              onError={(e) => {
                ;(e.target as HTMLImageElement).style.visibility = 'hidden'
              }}
            />
          )}
          {/*
            Campaign: a card attached above this one, drawn small over the art below the name band,
            which is the one part of the card the rail shows legibly.
          */}
          {s.attached.map((a, i) => (
            <img
              key={a.id}
              className="court-attached"
              // A second one, which only a Crisis attaches, is set beside the first.
              style={i === 0 ? undefined : { right: 'auto', left: 3 }}
              src={courtArt(a.id, state)}
              alt={`${a.name}, attached`}
            />
          ))}
          {/* Campaign: a Court token, on the left, as an attached card is on the right. */}
          {s.court === undefined ? null : (
            <img className="court-token" src={courtTokenArt(s.court)} alt={`The Court token of Cluster ${s.court}`} />
          )}
          {/*
            The rail is ~74px wide, so this keeps the count: there is no room to draw one figure
            per agent as the enlarged card does. The agent token replaces the coloured disc that
            used to stand in for it — same piece, same colour, and it says *what* is being
            counted rather than leaving a bare number on the art.
          */}
          <span className="court-agents">
            {s.agents.map((a) => (
              <span
                key={a.faction}
                className={`court-pip${a.faction === s.leader ? ' leads' : ''}`}
                style={{ borderColor: colorOf(a.faction) }}
                title={`${playerName(a.faction)}: ${a.count} agent${a.count === 1 ? '' : 's'}`}
              >
                <img
                  className="court-pip-agent"
                  src={figureArt(a.faction, 'agent') ?? undefined}
                  alt=""
                />
                <b>{a.count}</b>
              </span>
            ))}
          </span>
        </button>
      ))}

      {zoomed?.cardId !== undefined && zoomed !== undefined ? (
        <CardZoom state={state} cardId={zoomed.cardId} onClose={() => setOpen(null)}>
          <div className="cm-agents-head">Agents</div>
          {zoomed.agents.length === 0 ? (
            <div className="cm-none">none yet</div>
          ) : (
            /*
              Just the agents. They carry their faction's colour, so naming it as well was saying
              the same thing twice — and a numeral is redundant once the figures are there to
              count, the same reasoning as fleets on the map. One row per faction keeps the
              grouping; the row's tooltip still names it for anyone hovering.
            */
            zoomed.agents.map((a) => (
              <div
                key={a.faction}
                className="cm-row"
                title={`${playerName(a.faction)}: ${a.count} agent${a.count === 1 ? '' : 's'}`}
              >
                {Array.from({ length: a.count }, (_, i) => (
                  <img
                    key={i}
                    className="cm-agent"
                    src={figureArt(a.faction, 'agent') ?? undefined}
                    alt={i === 0 ? `${playerName(a.faction)}: ${a.count} agents` : ''}
                  />
                ))}
              </div>
            ))
          )}
          <div className="cm-note">
            {leadWords(state, zoomed.n, zoomed.leader)}
          </div>
          {zoomed.court === undefined ? null : (
            <>
              <div className="cm-agents-head">Feudal Courts</div>
              <div className="cm-attached cm-court">
                <img src={courtTokenArt(zoomed.court)} alt="" />
                <span>{courtTokenWords(state, zoomed.court)}</span>
              </div>
            </>
          )}
          {zoomed.attached.length === 0 ? null : (
            <>
              <div className="cm-agents-head">Attached</div>
              {zoomed.attached.map((a) => (
                <div key={a.id} className="cm-attached">
                  <img src={courtArt(a.id, state)} alt="" />
                  <span>{attachedNote(a.id, a.name)}</span>
                </div>
              ))}
            </>
          )}
        </CardZoom>
      ) : null}
    </div>
  )
}
