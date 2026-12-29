/**
 * Your hand, fanned along the bottom of the board. Cards are sorted by suit then strength;
 * hovering raises a card into full view; playing happens straight from here.
 *
 * The fan also answers every other ask about your own cards (Phase 3): seize and Farseers put a
 * **Seize** or **Discard** button on the raised card, reusing the play machinery. Deliberately, the
 * card body does *not* act in those modes — seizing costs a card, and a stray click on the fan
 * must never pay it; the explicit button on the raised card is the only trigger. The prompt and
 * every way out (Keep cards, the mulligan's two answers, Farseers' Done, Lattice Spies) live in
 * the board's hint bar, rendered by `Board` from the same ask — well clear of the cards.
 *
 * "Yours" means the current player in a hotseat game and your own seat in a joined one — see the
 * note in the body, which is where the hidden-information boundary is actually drawn.
 *
 * The panel on the right no longer lists card-play buttons — those live here now. A card may
 * map to more than one legal play (a same-suit follow can Surpass or Copy), in which case the
 * raised card shows a button per option; a single-option card plays on click.
 */

import { CardLocation, SUITS, contentsOf, courtCard, isFaithfulCard, isSuitCard, parseCardId } from '@arcs/engine'
import type { Action, Continue, GameState } from '@arcs/engine'
import type { CSSProperties } from 'react'

import { store } from '../store.js'
import { handOwner } from '../multiplayer/seat.js'
import { CardFace } from './CardFace.js'
import { TOUCH_QUERY } from './map-touch.js'

// `campaign/mirror` is the Event card's play: it acts as the lead card does.
const PLAY_TYPES = ['turn/lead', 'turn/surpass', 'turn/copy', 'turn/pivot', 'campaign/mirror']

const PLAY_LABEL: Record<string, string> = {
  'turn/lead': 'Lead',
  'turn/surpass': 'Surpass',
  'turn/copy': 'Copy',
  'turn/pivot': 'Pivot',
  'turn/seize': 'Seize',
  'turn/farseers-pick': 'Discard',
  'campaign/place-discard': 'Discard',
}

/** The picks that cost a hand card: the raised card's button takes them, never the card body. */
const PICK_TYPES = ['turn/seize', 'turn/farseers-pick', 'campaign/place-discard']

/** The hand card an action plays or picks; The Young Light's discard keeps `card` for its own. */
const handCardOf = (a: Action): string => (a.type === 'campaign/place-discard' ? a['discard'] : a['card']) as string

/**
 * What the button on a raised card says. An Event says how many actions it will give, and a
 * Faithful card led or pivoted says which of its two sides it is played on.
 */
export function playLabel(a: Action): string {
  if (a.type === 'campaign/mirror') {
    const pips = a['pips'] as number
    return pips > 0 ? `Mirror (${pips})` : 'Play, no actions'
  }
  const label = PLAY_LABEL[a.type] ?? 'Play'
  const sided = (a.type === 'turn/lead' || a.type === 'turn/pivot') && isFaithfulCard(a['card'] as string)
  return sided ? `${label} as ${String(a['suit'])}` : label
}

/** What the fan is being asked, beyond ordinary card plays. Read by `Board` for the hint bar. */
export type HandMode =
  | { kind: 'plays' }
  | {
      kind: 'seize'
      lattice: Action | undefined
      out: Action | undefined
      // Campaign: the Partisan seizes by Provoking Outrage, one option a resource, and no card.
      provokes: readonly Action[]
    }
  | { kind: 'mulligan'; draw: Action; keep: Action }
  | { kind: 'farseers'; done: Action; picked: readonly string[]; back: Action | undefined }
  // Campaign: the card The Young Light or The Prodigal One is placed for, and the way back to the
  // Prelude (`young-light.ts`).
  | { kind: 'place'; name: string; back: Action | undefined }
  // The lead, while the player holds a card to lead: the cards are on the fan, and passing the
  // initiative instead is a button on the hint bar.
  | { kind: 'lead'; pass: Action }

export function modeOf(cont: Continue): HandMode {
  if (cont.kind !== 'ask') return { kind: 'plays' }
  const find = (t: string): Action | undefined => cont.actions.find((a) => a.type === t)
  const provokes = cont.actions.filter((a) => a.type === 'campaign/partisan-seize')
  if (find('turn/seize') !== undefined || find('turn/lattice-seize') !== undefined || provokes.length > 0) {
    return { kind: 'seize', lattice: find('turn/lattice-seize'), out: find('turn/skip-seize'), provokes }
  }
  const draw = find('turn/mulligan')
  const keep = find('turn/keep-hand')
  if (draw !== undefined && keep !== undefined) return { kind: 'mulligan', draw, keep }
  const done = find('turn/farseers-done')
  if (done !== undefined) {
    return { kind: 'farseers', done, picked: (done['picked'] as readonly string[]) ?? [], back: find('action/back') }
  }
  const placing = find('campaign/place-discard')
  if (placing !== undefined) {
    return { kind: 'place', name: courtCard(placing['card'] as string).name, back: find('action/skip') }
  }
  const pass = find('turn/pass')
  if (pass !== undefined) return { kind: 'lead', pass }
  return { kind: 'plays' }
}

interface Props {
  state: GameState
  cont: Continue
}

export function Hand({ state, cont }: Props): JSX.Element | null {
  if (cont.kind !== 'ask') return null

  /*
   * Whose cards these are — the one place the seat boundary shows up in the rendering.
   *
   * Rivals' hands are the largest hidden zone in the base game (`observe.ts` has the full list), and
   * this is their whole visible half. It is not a *guarantee*: every client holds the
   * seed and can replay the journal, which docs/17 section 2 records as a known boundary of the
   * shared-journal design. This stops shoulder-surfing and mis-clicks, not devtools.
   *
   * Bot seats are excluded from "the browser's players": while a bot is asked, the lone human's
   * own hand stays on the table instead of the bot's — see `handOwner`.
   */
  const bots = store.botSeats()
  const humans = state.factions.filter((f) => !bots.includes(f))
  const faction = handOwner(store.seatView(), cont.faction, humans)
  if (faction === null) return null // watching: nobody's hand is yours to see
  const yourTurn = cont.faction === faction

  const hand = contentsOf(state.cards, CardLocation.hand(faction))
  const mode: HandMode = yourTurn ? modeOf(cont) : { kind: 'plays' }
  // A mode ask can outlive its cards (Lattice Spies with an empty hand, Farseers after picking
  // everything); the hint bar carries those exits, so an empty fan simply is not drawn.
  if (hand.length === 0) return null

  /*
   * Which cards act right now, and how. Ordinary plays and the mode picks share one pipeline:
   * seize and Farseers name a `card` exactly as a play does, so the raised card grows one button
   * naming the act and a lone option applies on click. `cont.actions` belong to `cont.faction`,
   * so off your turn there is nothing here and every card renders unplayable.
   */
  const playsByCard = new Map<string, Action[]>()
  if (yourTurn) {
    for (const a of cont.actions) {
      if (!PLAY_TYPES.includes(a.type) && !PICK_TYPES.includes(a.type)) continue
      const id = handCardOf(a)
      const list = playsByCard.get(id) ?? []
      list.push(a)
      playsByCard.set(id, list)
    }
  }

  const cards = [...hand].sort(bySuitThenStrength)
  const n = cards.length
  const spread = Math.min(n * 7, 34) // total fan angle
  const step = n > 1 ? spread / (n - 1) : 0

  return (
    <div className="hand" style={{ '--gaps': Math.max(1, n - 1) } as CSSProperties}>
      {cards.map((cardId, i) => {
        const mid = (n - 1) / 2
        const rot = (i - mid) * step
        const ty = Math.abs(i - mid) ** 2 * 3
        const plays = playsByCard.get(cardId) ?? []
        const playable = plays.length > 0
        const picked = mode.kind === 'farseers' && mode.picked.includes(cardId)

        return (
          <div
            key={cardId}
            className={`hand-card${playable ? ' playable' : ''}${picked ? ' picked' : ''}`}
            style={
              {
                '--rot': `${rot}deg`,
                '--off': i - mid,
                '--ty': `${ty}px`,
                zIndex: i,
              } as CSSProperties
            }
            onClick={() => {
              /*
               * Only an ordinary play applies from the card body. A seize or Farseers discard
               * costs the card, so it takes the explicit button on the raised card — a stray
               * click on the fan must never pay a cost. Nor does a tap play it, which is what
               * raises a card on a touch screen: it would be played before it had been seen.
               */
              if (plays.length !== 1 || !PLAY_TYPES.includes(plays[0]!.type)) return
              if (window.matchMedia(TOUCH_QUERY).matches) return
              store.apply(plays[0]!)
            }}
          >
            <CardFace cardId={cardId} />
            {picked ? <span className="hand-picked">Picked</span> : null}
            {playable ? (
              <div className="card-plays">
                {plays.map((a, j) => (
                  <button
                    key={j}
                    className="play-btn"
                    onClick={(e) => {
                      e.stopPropagation()
                      store.apply(a)
                    }}
                  >
                    {playLabel(a)}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        )
      })}
    </div>
  )
}

function bySuitThenStrength(a: string, b: string): number {
  // Cards with no suit (the campaign's Events) sit together at the end of the fan.
  const suited = Number(isSuitCard(b)) - Number(isSuitCard(a))
  if (suited !== 0 || !isSuitCard(a)) return suited !== 0 ? suited : a.localeCompare(b)
  const ca = parseCardId(a)
  const cb = parseCardId(b)
  // The Believer's Faithful cards, a suit of their own, sit after the four deck suits.
  const order = [...SUITS, 'Faithful'] as const
  const sa = order.indexOf(ca.suit)
  const sb = order.indexOf(cb.suit)
  if (sa !== sb) return sa - sb
  return ca.strength - cb.strength
}
