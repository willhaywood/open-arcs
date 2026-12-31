/**
 * The round's card-play area, down the left of the board — mimicking the physical board,
 * which has two gold-framed slots: a tall SURPASS, COPY OR PIVOT slot above a single LEAD
 * slot, with the labels running vertically up the frame edge.
 *
 * Fed by `state.roundPlays`, so it shows the current round only and clears when the next
 * round starts, exactly like the physical board. Copied cards are shown face down, as they
 * are played in the real game.
 *
 * Under the slots is the order the players act in (`TurnOrder.tsx`). Where the rail lies flat under
 * the map, on a phone or a tablet held upright, there are no slots: the cards are in one row, each in
 * its player's place in that order (`rowOf`), with the empty places of those still to play.
 *
 * In a campaign whose Believer kept their fate, the Doctrine is under the slots, as its card is
 * tucked beside them on the board: which side Faithful cards are played on. A click reads the card.
 * In Act I the Believer's Faithful stack has that place (`FaithfulStack.tsx`).
 */

import { faithInForce } from '@arcs/campaign'
import { isFaithfulCard } from '@arcs/engine'
import type { FactionId, FaithfulSide, GameState, RoundPlay, Suit } from '@arcs/engine'
import { useState } from 'react'
import type { CSSProperties } from 'react'

import { liveFlash, playedCardFlash } from '../move-events.js'
import { playerName } from '../names.js'
import { store, useMoves } from '../store.js'
import { colorOf } from '../theme.js'
import { rowOf, turnOrder } from '../turn-order.js'
import { CardFace } from './CardFace.js'
import { asset } from '../assets.js'
import { doctrineArt } from '../campaign-art.js'
import { ArtZoom } from './ArtZoom.js'
import { FaithfulStack } from './FaithfulStack.js'
import { FAITH_COLOR } from './Ideal.js'
import { TurnOrder } from './TurnOrder.js'

export function PlayedCards({ state }: { state: GameState }): JSX.Element {
  const lead = state.roundPlays.find((p) => p.kind === 'lead')
  const follows = state.roundPlays.filter((p) => p.kind !== 'lead')
  // Declaring an ambition zeroes the played card; the zero marker goes on top of it.
  const zeroedCard = state.lead?.zeroed === true ? state.lead.cardId : undefined
  // The side a two-sided card was played on: a pivot names its own, the rest are the lead suit's.
  const sideOf = (p: RoundPlay): Suit | undefined => p.suit ?? state.lead?.suit

  // A bot's or another player's play flashes the card they just laid down (see move-events.ts).
  useMoves()
  const flash = liveFlash(store.moveEvents, performance.now(), playedCardFlash)
  const doctrine = faithInForce(state)?.doctrine
  const { places, placeOf } = rowOf(state)
  const acting = turnOrder(state).find((p) => p.turn === 'now')?.who
  const slot = { zeroedCard, flash, sideOf, placeOf, acting, seized: state.seized }

  return (
    <div className="play-rail" style={{ '--places': Math.max(1, places) } as CSSProperties}>
      <Slot label="Surpass, Copy or Pivot" plays={follows} tall {...slot} />
      <Slot label="Lead" plays={lead ? [lead] : []} {...slot} />
      <TurnOrder state={state} />
      {doctrine === undefined ? <FaithfulStack state={state} /> : <Doctrine side={doctrine} />}
    </div>
  )
}

/** The Doctrine card, by its heading and its color: the rail has no room for a card to be read in. */
function Doctrine({ side }: { side: FaithfulSide }): JSX.Element {
  const [reading, setReading] = useState(false)
  return (
    <>
      <button
        type="button"
        className="doctrine"
        style={{ background: FAITH_COLOR[side] }}
        title={`Faithful cards are played on their ${side} side. Click to read.`}
        onClick={() => setReading(true)}
      >
        <span>Doctrine of</span>
        <b>{side}</b>
      </button>
      {reading ? (
        <ArtZoom
          card={{ art: doctrineArt(side), name: `Doctrine of ${side}`, kind: 'Doctrine' }}
          onClose={() => setReading(false)}
        />
      ) : null}
    </>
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
  placeOf,
  acting,
  seized,
}: {
  label: string
  plays: RoundPlay[]
  tall?: boolean
  zeroedCard?: string | undefined
  flash?: { value: string; id: number } | undefined
  sideOf: (p: RoundPlay) => Suit | undefined
  placeOf: (who: FactionId) => number
  acting: FactionId | undefined
  seized: FactionId | undefined
}): JSX.Element {
  const tip = (p: RoundPlay): string =>
    `${playerName(p.faction)} — ${p.kind}${p.faction === seized ? ', and seized the initiative' : ''}`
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
              }${p.faction === acting ? ' acting' : ''}`}
              style={{ borderColor: colorOf(p.faction), '--at': placeOf(p.faction) } as CSSProperties}
              title={tip(p)}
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
