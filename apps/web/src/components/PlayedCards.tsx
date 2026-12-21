/**
 * The round's card-play area, down the left of the board — mimicking the physical board,
 * which has two gold-framed slots: a tall SURPASS, COPY OR PIVOT slot above a single LEAD
 * slot, with the labels running vertically up the frame edge.
 *
 * Fed by `state.roundPlays`, so it shows the current round only and clears when the next
 * round starts, exactly like the physical board. Copied cards are shown face down, as they
 * are played in the real game.
 */

import { isFaithfulCard } from '@arcs/engine'
import type { GameState, RoundPlay, Suit } from '@arcs/engine'

import { liveFlash, playedCardFlash } from '../bot-events.js'
import { playerName } from '../names.js'
import { store, useBotUi } from '../store.js'
import { colorOf } from '../theme.js'
import { CardFace } from './CardFace.js'
import { asset } from '../assets.js'

export function PlayedCards({ state }: { state: GameState }): JSX.Element {
  const lead = state.roundPlays.find((p) => p.kind === 'lead')
  const follows = state.roundPlays.filter((p) => p.kind !== 'lead')
  // Declaring an ambition zeroes the played card; the zero marker goes on top of it.
  const zeroedCard = state.lead?.zeroed === true ? state.lead.cardId : undefined
  // The side a two-sided card was played on: a pivot names its own, the rest are the lead suit's.
  const sideOf = (p: RoundPlay): Suit | undefined => p.suit ?? state.lead?.suit

  // A bot's lead, surpass, copy or pivot flashes the card it just laid down (see bot-events.ts).
  useBotUi()
  const flash = liveFlash(store.botEvents, performance.now(), playedCardFlash)

  return (
    <div className="play-rail">
      <Slot label="Surpass, Copy or Pivot" plays={follows} tall zeroedCard={zeroedCard} flash={flash} sideOf={sideOf} />
      <Slot label="Lead" plays={lead ? [lead] : []} zeroedCard={zeroedCard} flash={flash} sideOf={sideOf} />
    </div>
  )
}

/**
 * Whether a card in the rail is drawn upside down. A Faithful card's two halves are printed facing
 * opposite ways along its long edges, and the rail lays every card on its side, a quarter turn
 * anticlockwise, which leaves the Wisdom half reading upright. A card played as Zeal is turned
 * over so that its Zeal half does. Where the rail lies flat under the map its cards stand
 * upright instead, and a Faithful card (`.faithful`) is turned the other way up there, which
 * puts the played half's number upright in the top corner.
 */
export function turnedOver(cardId: string, side: Suit | undefined): boolean {
  return isFaithfulCard(cardId) && side === 'Zeal'
}

function Slot({
  label,
  plays,
  tall = false,
  zeroedCard,
  flash,
  sideOf,
}: {
  label: string
  plays: RoundPlay[]
  tall?: boolean
  zeroedCard?: string | undefined
  flash?: { value: string; id: number } | undefined
  sideOf: (p: RoundPlay) => Suit | undefined
}): JSX.Element {
  return (
    <div className={`play-slot${tall ? ' tall' : ''}`}>
      <div className="slot-label">{label}</div>
      <div className="slot-cards">
        {plays.length === 0 ? (
          <div className="slot-empty" />
        ) : (
          plays.map((p) => (
            <div
              key={
                flash?.value === p.cardId
                  ? `${p.faction}-${p.cardId}-evt-${flash.id}`
                  : `${p.faction}-${p.cardId}`
              }
              className={`slot-card${p.kind !== 'copy' && isFaithfulCard(p.cardId) ? ' faithful' : ''}${
                flash?.value === p.cardId ? ' evt-flash' : ''
              }`}
              style={{ borderColor: colorOf(p.faction) }}
              title={`${playerName(p.faction)} — ${p.kind}`}
            >
              {/* Card and token share one rotated frame, so the token sits on the card in
                  its own coordinates — the 0 lands over the printed number. */}
              <div className="slot-card-rot">
                {p.kind === 'copy' ? (
                  <img
                    className="cardface"
                    src={asset('game-assets/action/card-back.webp')}
                    alt="face down"
                  />
                ) : (
                  <CardFace cardId={p.cardId} side={sideOf(p)} turned={turnedOver(p.cardId, sideOf(p))} />
                )}
                {p.cardId === zeroedCard ? (
                  <div
                    className="ambition-token"
                    title="Ambition declared — this card counts as strength 0"
                  >
                    <span className="at-zero" />
                    <span className="at-text">
                      Ambition
                      <br />
                      Declared
                    </span>
                  </div>
                ) : null}
              </div>
              <span className="slot-tag" style={{ background: colorOf(p.faction) }}>
                {p.kind === 'copy' ? 'copy' : p.kind}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  )
}
