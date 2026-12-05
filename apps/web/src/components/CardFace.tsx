import { isSuitCard, parseCardId } from '@arcs/engine'
import type { ActionCard, Suit } from '@arcs/engine'
import { useState } from 'react'
import { asset } from '../assets.js'
import { faithfulArt } from '../campaign-art.js'

const SUIT_COLOR: Record<ActionCard['suit'], string> = {
  Administration: '#3f6fd0',
  Aggression: '#d0443a',
  Construction: '#d69a2e',
  Mobilization: '#4f9a52',
  Faithful: '#a08a52',
}

const SUIT_ABBR: Record<ActionCard['suit'], string> = {
  Administration: 'ADM',
  Aggression: 'AGR',
  Construction: 'CON',
  Mobilization: 'MOB',
  Faithful: 'FTH',
}

/** The art of an action card. The Believer's Faithful cards are in its Fate Set (`campaign-art.ts`). */
function actionCardArt(card: ActionCard): string {
  if (card.suit === 'Faithful') return faithfulArt(card.strength)
  return asset(`game-assets/action/${card.suit.toLowerCase()}-${card.strength}.webp`)
}

/**
 * A single action card. Uses the real component art from the local asset mirror when it
 * loads, and falls back to a clean drawn card (suit color, number, pips) otherwise — so the
 * hand is legible with or without the artwork present.
 */
export function CardFace({
  cardId,
  side,
  turned = false,
}: {
  cardId: string
  /** The side a two-sided card was played on, for its name. */
  side?: Suit | undefined
  /** Drawn upside down: the Faithful card's other half up. */
  turned?: boolean
}): JSX.Element {
  // The campaign's Event cards are action cards with no suit, strength or pips of their own.
  if (!isSuitCard(cardId)) return <EventFace />
  return <SuitFace cardId={cardId} side={side} turned={turned} />
}

function EventFace(): JSX.Element {
  const [broken, setBroken] = useState(false)
  if (broken) {
    return (
      <div className="cardface fallback" style={{ background: '#5a4a86' }}>
        <div className="cf-suit">EVENT</div>
        <div className="cf-strength">!</div>
      </div>
    )
  }
  return (
    <img
      className="cardface"
      src={asset('game-assets/action/event.webp')}
      alt="Event"
      draggable={false}
      onError={() => setBroken(true)}
    />
  )
}

function SuitFace({ cardId, side, turned }: { cardId: string; side: Suit | undefined; turned: boolean }): JSX.Element {
  const card = parseCardId(cardId)
  const [broken, setBroken] = useState(false)
  const src = actionCardArt(card)
  const flip = turned ? { transform: 'rotate(180deg)' } : undefined

  if (broken) {
    return (
      <div className="cardface fallback" style={{ background: SUIT_COLOR[card.suit], ...flip }}>
        <div className="cf-suit">{SUIT_ABBR[card.suit]}</div>
        <div className="cf-strength">{card.strength}</div>
        <div className="cf-pips">{'•'.repeat(card.pips)}</div>
      </div>
    )
  }

  return (
    <img
      className="cardface"
      src={src}
      alt={card.suit === 'Faithful' ? `Faithful ${card.strength}${side === undefined ? '' : ` as ${side}`}` : cardId}
      style={flip}
      draggable={false}
      onError={() => setBroken(true)}
    />
  )
}
