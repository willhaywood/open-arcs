/**
 * A card with no place in the rules' tables, at readable size.
 *
 * `CardZoom` reads a court card and `LeaderCardReader` a leader or lore card, and both find the
 * card by its id. The campaign's reference cards — the laws, the title card, the edicts, a fate's
 * objective — are not cards the engine keeps: they are printed rules, and all there is to show is
 * the art and what it is called. Same frame as `CardZoom`, so a card reads the same wherever it
 * was opened from.
 */

import { useEffect } from 'react'
import { createPortal } from 'react-dom'

export interface ArtCard {
  readonly art: string
  readonly name: string
  /** The line under the name: "Law", "Edict", "Title card". */
  readonly kind: string
  /** Anything worth saying beside the card that the card does not say itself. */
  readonly note?: string | undefined
}

export function ArtZoom({ card, onClose }: { card: ArtCard; onClose: () => void }): JSX.Element {
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Portalled for the reason `CardZoom` gives: opened from inside a stacking context, a fixed
  // child cannot paint above the rest of the app.
  return createPortal(
    <div className="court-modal" onClick={onClose} role="presentation">
      <div className="court-modal-inner" onClick={(e) => e.stopPropagation()}>
        <span className="cm-frame" aria-hidden="true" />
        <img className="court-modal-art" src={card.art} alt={card.name} />
        <div className="court-modal-side">
          <div className="cm-name">{card.name}</div>
          <div className="cm-kind">{card.kind}</div>
          {/* Always drawn, noted or not: it is what holds Close to the foot of the panel. */}
          <div className="cm-note es-zoom-note">{card.note ?? ''}</div>
          <button className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
