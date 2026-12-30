/**
 * Court-card decisions, as a shelf of readable cards rather than a list of labelled buttons.
 *
 * docs/15 S1. Influence, Secure and Ransack all ask the same question — *which card in the court* —
 * and all three were rendered as text like "Influence Mining Interest", naming a card whose art,
 * body text and agent counts were somewhere else on screen. The decision is which card, so the
 * decision gets the cards.
 *
 * `RaidModal` already proved the shape (a shelf, a magnifier that reads without taking, an
 * irreversible act on the card itself), and this is that shape generalised to the court.
 *
 * ## What it claims, and what it deliberately does not
 *
 * The three slot-picking actions share a payload — `{ faction, slot, then }` — which is what makes
 * one surface right for them. Three of the decisions docs/15 grouped under S1 turned out **not** to
 * share it, and are left in the panel:
 *
 *   - `leaders/beloved` carries no card at all; it is a yes/no, so it belongs to S6's confirm strip.
 *   - `turn/bards-declare` picks an *ambition*, not a card — the same shape as Populist Demands,
 *     which already has the ambition track.
 *   - `leaders/generous-give` picks a card **and** a recipient, so it is a matrix rather than a
 *     shelf and wants its own treatment.
 *
 * **Bold needs no code here.** `leaders/bold` is only the door — the picks it leads to are ordinary
 * `action/influence` actions carrying `then: leaders/bold`, so the shelf draws them like any other
 * influence and the engine re-offers until the player stops. The multi-select variant docs/15
 * anticipated is just the shelf staying open.
 */

import { EATER_HITS, armisticeAt, seatCities, securesEater } from '@arcs/campaign'
import { courtCard } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState } from '@arcs/engine'
import { useState } from 'react'

import { asset } from '../assets.js'
import { courtArt, shelfParts } from '../court-slot.js'
import type { CourtSlot } from '../court-slot.js'
import { courtTokenArt, courtTokenNote, courtTokenWords } from '../feudal-courts.js'
import { callForArmisticeTitle, spiritNote } from '../freedom.js'
import { playerName } from '../names.js'
import { store } from '../store.js'
import { useModalDrag } from '../modal-drag.js'
import { owns } from '../surfaces.js'
import { colorOf, figureArt } from '../theme.js'
import { touchWords } from '../touch-words.js'
import { CardZoom } from './CardZoom.js'

/**
 * Title and footnote per decision, chosen from the actions actually offered.
 *
 * An Ask offers one kind at a time, so the first pick decides. The note says what the act costs,
 * because that is the part a card thumbnail cannot show.
 */
const COPY: Record<string, { title: string; note: string }> = {
  'action/influence': {
    title: 'Influence',
    note: 'Places an agent. A card is secured only on a strict majority — a tie secures nothing.',
  },
  'action/secure': {
    title: 'Secure',
    note: 'Takes the card and its agents. Rival agents on it become your captives.',
  },
  'action/ransack': {
    title: 'Ransack',
    note: 'Takes a card from the court outright, as spoils of the city you razed.',
  },
  'action/abduct': {
    title: 'Abduct',
    note: 'Court Enforcers: every rival agent on the card becomes your captive.',
  },
  // Campaign: the Steward's Dealmakers. The ringed rival on each card is the one who secures it.
  'campaign/bargain': {
    title: 'Bargain',
    note:
      'Dealmakers: the rival leading on the card secures it and captures nobody. You then ' +
      'influence once for each agent they had on it, and secure once.',
  },
  // Campaign: the Advocate's Guild Investigators. The prompt names the card being recovered.
  'campaign/recover': {
    title: 'Recover',
    note:
      'Guild Investigators: the top Guild card of the Court discard pile is attached to the ' +
      'card you choose. Whoever secures that card takes both.',
  },
  // Campaign: the Advocate's Liaisons, carried into Act II. The prompt names the card and its
  // ambition.
  'campaign/liaison-attach': {
    title: 'Attach',
    note:
      'The Liaison is attached to the card you choose, and you declare its ambition with the ' +
      'highest marker available. Whoever secures that card takes both.',
  },
  // Campaign: the Believer's Spreading the Faith. The prompt names the Faithful card taught.
  'campaign/teach': {
    title: 'Teach',
    note:
      'Spreading the Faith: the top Faithful card of your stack is attached to the Guild card you ' +
      'choose, and whoever secures that card draws it into their hand. Then the bottom card of ' +
      'the action discard pile that is not an Event is scrapped.',
  },
  // Campaign: the Warden's Claims of Nobility, taken as a Tax or by its Crisis.
  'campaign/claim-fief': {
    title: 'Claim Fief',
    note:
      'Claims of Nobility is attached to the card you choose, and whoever secures that card takes ' +
      'both. You then place a Seat above a city you control in a cluster with no Seat, and are ' +
      'Lord there.',
  },
  // Campaign: the kept Caretaker's Librarians, after a secure, and by its Crisis.
  'campaign/librarians-draw': {
    title: 'Librarians',
    note:
      'Click the card to draw 1 lore card at random from the lore deck and attach it there. ' +
      'Whoever secures that card takes both.',
  },
  'campaign/librarians-attach': {
    title: 'Attach',
    note: 'Librarians is attached to the card you choose, and whoever secures that card takes both.',
  },
  // Campaign: the kept Founder's Call for Armistice, and the agents on a card secured with one.
  'campaign/armistice-attach': {
    title: 'Call for Armistice',
    note:
      'An Armistice is attached to the card you choose. While it is in the Court, Members of the ' +
      'Commonwealth cannot harm each other or Free buildings.',
  },
  'campaign/armistice-move': {
    title: 'Armistice',
    note:
      'Every agent on the card you are securing goes to another Court card, one at a time, and you ' +
      'capture nobody. Then you take the card, and the Armistice goes back under its edict.',
  },
  // Campaign: the Gate Wraith's Passage Storms, drawn into the Court.
  'campaign/storms-attach': {
    title: 'Attach',
    note:
      'Passage Storms is attached to the card you choose. Whoever secures that card may move ships ' +
      'from the Twisted Passage to any planets, and in a Court Crisis there it hits each piece in the ' +
      'Twisted Passage.',
  },
  // Campaign: Blight Panic's Crisis. The prompt says how many agents are still to return.
  'campaign/panic-return': {
    title: 'Blight Panic',
    note:
      'Each player returns an agent of theirs from the Court for each Blight where they have a ' +
      'building or their Flagship. Click a card to return one of yours from it.',
  },
  // Campaign: the Steward's Council Insiders, as its holder secures a Guild card.
  'campaign/insiders-flip': {
    title: 'Council Insiders',
    note:
      'Click the Imperial Council to flip it to In Session. It is back in the Court at once, and does ' +
      'not decide anything at the end of this round.',
  },
}

/** The Warden's edict in Act III, whose two answers are an Influence and a Secure. */
const LORDS = {
  title: 'Lords Gain Power',
  note: 'Influence it with an agent from your supply, or secure it with the most agents there.',
}

/**
 * The part of the engine's prompt the header does not already say.
 *
 * Influence and Secure are asked as `"red — Influence"`, which alongside the title and the faction
 * chip rendered "RED — RED — INFLUENCE". Ransack's prompt is `"red destroyed a blue city — ransack
 * the court?"`, which carries something the header genuinely cannot. So the faction prefix and a
 * restatement of the title are stripped, and whatever is left is shown.
 */
function detail(faction: string, prompt: string | undefined, title: string): string {
  // Strips a leading faction name whether it is punctuated off ("red — Influence") or runs straight
  // into the sentence ("white razed a city — ransack the court?"), since the chip has just said it.
  const text = (prompt ?? '').trim()
  const who = playerName(faction)
  const bare = text.startsWith(who) ? text.slice(who.length).replace(/^\s*(?:[—-]\s*)?/, '') : text
  const rest = bare.startsWith(`${title}: `) ? bare.slice(title.length + 2) : bare
  return rest === '' || rest.toLowerCase() === title.toLowerCase() ? '' : ` — ${rest}`
}

/**
 * Where an Influence is one of the Steward's Bargain (`campaign/bargain-influence`, Dealmakers), how
 * many are still to place, this one included. Each Influence is asked on its own, so without this the
 * player cannot tell how many more are coming.
 */
export function bargainInfluences(action: Action): number | undefined {
  const then = action['then'] as Action | undefined
  return then?.type === 'campaign/bargain-influence' ? (then['left'] as number) + 1 : undefined
}

/** " — Bargain: 2 Influences to place, then a Secure", for the header. */
function bargainNote(left: number | undefined): string {
  if (left === undefined) return ''
  return ` — Bargain: ${left} Influence${left === 1 ? '' : 's'} to place, then a Secure`
}

/**
 * Claim Fief attaches Claims of Nobility whether or not a Seat can follow, and the card is then the
 * Court's: so where no city can take one, the shelf says so before the card is given up.
 */
export function noSeatNote(state: GameState, action: Action): string {
  if (action.type !== 'campaign/claim-fief') return ''
  const open = seatCities(state, action['faction'] as FactionId, action['forced'] === true).length > 0
  return open ? '' : ' You control no city now that can take a Seat, so none would be placed.'
}

/**
 * Securing or ransacking a card with an Armistice captures nobody, so where one is offered the
 * shelf says what happens first.
 */
export function armisticeNote(state: GameState, actions: readonly Action[]): string {
  const warned = actions.some(
    (a) => (a.type === 'action/secure' || a.type === 'action/ransack') && armisticeAt(state, a['slot'] as number) !== undefined,
  )
  return warned
    ? ' From a card with an Armistice you capture nobody: you move its agents to other Court cards first.'
    : ''
}

/** Planet-Eater Loose is rolled for, and may stay, with its agents. */
export function eaterNote(state: GameState, actions: readonly Action[]): string {
  const loose = actions.some((a) => (a.type === 'action/secure' || a.type === 'action/ransack') && securesEater(state, a))
  return loose
    ? ` Planet-Eater Loose is rolled for first, a skirmish die for each agent on it: with fewer than ${EATER_HITS} hits, it and its agents stay.`
    : ''
}

export function CardShelf({ state, cont }: { state: GameState; cont: Continue }): JSX.Element | null {
  const [reading, setReading] = useState<string | null>(null)
  const drag = useModalDrag()

  if (cont.kind !== 'ask' || !owns('shelf', cont)) return null

  /*
   * Built by `shelfItems` rather than here, so `court-slot.test.ts` can assert against real play
   * that every pick resolves to a drawable card. A pick that did not would render as nothing at
   * all, which is the bug class `surfaces.ts` exists to prevent and which ownership alone cannot
   * catch.
   */
  const { items, others, escape } = shelfParts(state, cont)
  if (items.length === 0) return null

  // The edict Lords Gain Power is one card and what may be done with it, so the card is drawn once
  // with its answers under it.
  const edict = escape?.type === 'campaign/lord-pass'
  const listed = edict ? LORDS : (COPY[items[0]!.action.type] ?? { title: 'Court', note: '' })
  // The Founder's edict for Act III has a name of its own, and asks the same.
  const copy = items[0]!.action.type === 'campaign/armistice-attach' ? { ...listed, title: callForArmisticeTitle(state) } : listed
  const actions = items.map((i) => i.action)

  return (
    <div className={`da-backdrop${drag.dragged ? ' aside' : ''}`}>
      <div ref={drag.ref} className="da-modal shelf-modal" style={drag.style}>
        <div className="da-head" {...drag.handle}>
          <span className="da-title">{copy.title}</span>
          <span className="da-prompt">
            <span style={{ color: colorOf(cont.faction) }}>{playerName(cont.faction)}</span>
            {detail(cont.faction, cont.prompt, copy.title)}
            {bargainNote(bargainInfluences(items[0]!.action))}
          </span>
        </div>

        {edict ? (
          <div className="shelf-items">
            <div className="shelf-slot">
              <div className="shelf-item fixed">
                <CardFace state={state} slot={items[0]!.slot} />
                <div className="shelf-acts">
                  {actions.map((a) => (
                    <button key={a.type} type="button" className="am-act" title={String(a['label'] ?? '')} onClick={() => store.apply(a)}>
                      {a.type === 'action/secure' ? 'Secure it' : 'Influence it'}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="shelf-read" title={`Read ${items[0]!.slot.name}`} onClick={() => setReading(items[0]!.slot.cardId!)}>
                ⌕
              </button>
            </div>
          </div>
        ) : (
          <div className="shelf-items">
            {items.map(({ action, slot }) => {
              const id = slot.cardId!
              return (
                <div key={`${action.type}-${slot.n}`} className="shelf-slot">
                  <button
                    className="shelf-item"
                    title={
                      // A Bargain's label names who secures and how often you then influence, a
                      // Recover's, a Teach's or Librarians' the card it attaches, an Armistice's
                      // whose agent moves, Blight Panic's that an agent comes back, and Council
                      // Insiders' that the Council turns over.
                      action.type === 'campaign/bargain' ||
                      action.type === 'campaign/recover' ||
                      action.type === 'campaign/liaison-attach' ||
                      action.type === 'campaign/teach' ||
                      action.type === 'campaign/claim-fief' ||
                      action.type === 'campaign/librarians-draw' ||
                      action.type === 'campaign/librarians-attach' ||
                      action.type === 'campaign/armistice-attach' ||
                      action.type === 'campaign/armistice-move' ||
                      action.type === 'campaign/storms-attach' ||
                      action.type === 'campaign/panic-return' ||
                      action.type === 'campaign/insiders-flip'
                        ? String(action['label'] ?? `${copy.title} ${slot.name}`)
                        : `${copy.title} ${slot.name}`
                    }
                    onClick={() => store.apply(action)}
                  >
                    <CardFace state={state} slot={slot} />
                  </button>
                  {/*
                   * The magnifier reads; the card itself acts. Court art carries body text no
                   * thumbnail can hold, and securing or ransacking is irreversible — so studying a
                   * card must not be a click on the thing that takes it. Same split as RaidModal.
                   */}
                  <button
                    type="button"
                    className="shelf-read"
                    title={`Read ${slot.name}`}
                    onClick={() => setReading(id)}
                  >
                    ⌕
                  </button>
                </div>
              )
            })}
          </div>
        )}

        {/*
          * Everything else the Ask offers, as labelled buttons: guild alternatives from `withAlts`,
          * a return to the pip menu, a trait follow-up. Not enumerated by type — `shelfParts`
          * partitions the Ask exhaustively, so anything new is drawn here without anyone having to
          * remember to add it. See `court-slot.ts`.
          */}
        {others.length === 0 ? null : (
          <div className="shelf-alts">
            <h3 className="da-force-head">Instead</h3>
            <div className="shelf-alt-row">
              {others.map((a, i) => (
                <button key={`other-${i}`} className="shelf-alt" onClick={() => store.apply(a)}>
                  {String(a['label'] ?? a.type)}
                </button>
              ))}
            </div>
          </div>
        )}

        {escape === undefined ? null : (
          <div className="da-actions">
            <button className="da-ghost" onClick={() => store.apply(escape)}>
              {String(escape['label'] ?? 'Skip')}
            </button>
          </div>
        )}

        <p className="da-note">
          {touchWords(copy.note)}
          {noSeatNote(state, items[0]!.action)}
          {armisticeNote(state, actions)}
          {eaterNote(state, actions)}
          {spiritNote(state, cont.faction, actions)}
          {courtTokenNote(state, cont.faction, actions)} Use the magnifier to read a card without acting on it.
        </p>
      </div>

      {reading !== null ? <CardZoom state={state} cardId={reading} onClose={() => setReading(null)} /> : null}
    </div>
  )
}

/** A card as the shelf draws it: its art, its name, what is on it, and its agents. */
function CardFace({ state, slot }: { state: GameState; slot: CourtSlot }): JSX.Element {
  return (
    <>
      <img src={courtArt(slot.cardId!, state)} alt={slot.name} />
      <span className="shelf-name">{slot.name}</span>
      {/* A card recovered onto this one goes with it to whoever secures it. */}
      {slot.attached.length > 0 ? (
        <span className="shelf-attached">+ {slot.attached.map((a) => a.name).join(', ')}</span>
      ) : null}
      {slot.court === undefined ? null : (
        <span className="shelf-court" title={courtTokenWords(state, slot.court)}>
          <img src={courtTokenArt(slot.court)} alt={`The Court token of Cluster ${slot.court}`} />
        </span>
      )}
      <Agents slot={slot} />
    </>
  )
}

/**
 * Who stands on this card, using the court rail's own representation.
 *
 * Agents are the whole basis of Secure, so showing them here is not decoration: without them the
 * shelf would be asking which card to contest while hiding the contest. The strict-majority leader
 * is ringed, exactly as the rail rings it.
 */
function Agents({ slot }: { slot: CourtSlot }): JSX.Element | null {
  if (slot.agents.length === 0) return null
  return (
    <span className="shelf-agents">
      {slot.agents.map((a) => (
        <span
          key={a.faction}
          className={`shelf-agent${slot.leader === a.faction ? ' leads' : ''}`}
          title={`${playerName(a.faction)}: ${a.count} agent${a.count === 1 ? '' : 's'}${
            slot.leader === a.faction ? ' (leads)' : ''
          }`}
        >
          <img src={figureArt(a.faction, 'agent') ?? undefined} alt="" />
          <em>{a.count}</em>
        </span>
      ))}
    </span>
  )
}
