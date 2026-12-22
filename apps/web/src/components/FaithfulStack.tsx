/**
 * The Believer's Faithful stack in Act I, under the played cards, for every player to see: its top
 * card, how many are left, and what an ambition the Believer wins is worth to them now. The top card
 * is the next one Teach attaches to the Court, and its action pips are that worth.
 *
 * It keeps the place the Doctrine has in Act II (`PlayedCards.tsx`): the stack is gone by then, so
 * the two never want it at once. A click reads every card left, and the two laws the cards are
 * played by.
 */

import { courtCard, parseCardId } from '@arcs/engine'
import type { GameState } from '@arcs/engine'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { faithfulArt, fateCardArt } from '../campaign-art.js'
import { FAITHFUL_LAWS, faithfulDisplay } from '../fates.js'
import type { FaithfulDisplay } from '../fates.js'
import { playerName } from '../names.js'
import { colorOf, textOn } from '../theme.js'

const artOf = (id: string): string => faithfulArt(parseCardId(id).strength)
const left = (stack: readonly string[]): string => `${stack.length} card${stack.length === 1 ? '' : 's'} left`

export function FaithfulStack({ state }: { state: GameState }): JSX.Element | null {
  const [reading, setReading] = useState(false)
  const shown = faithfulDisplay(state)
  if (shown === undefined) return null
  const { stack, worth, believer } = shown
  const top = stack[0]
  return (
    <div className="play-slot stack">
      <div className="slot-label">Faithful</div>
      <button
        type="button"
        className="faith-top"
        title={[
          top === undefined ? 'The Faithful stack is empty' : `Faithful stack: ${left(stack)}, ${courtCard(top).name} on top`,
          `An ambition ${playerName(believer)} wins advances their objective ${worth}`,
          'Click to read the cards.',
        ].join('\n')}
        onClick={() => setReading(true)}
      >
        {top === undefined ? null : (
          <span className="slot-card-rot">
            <img className="cardface" src={artOf(top)} alt={courtCard(top).name} />
          </span>
        )}
        <span className="faith-tags">
          <span>{top === undefined ? 'Empty' : `${stack.length} left`}</span>
          <span style={{ background: colorOf(believer), color: textOn(believer) }}>win +{worth}</span>
        </span>
      </button>
      {reading ? <FaithfulReader shown={shown} onClose={() => setReading(false)} /> : null}
    </div>
  )
}

/** The stack, read: each card left, the top first, then the two laws Faithful cards are played by. */
export function FaithfulReaderBody({
  shown: { stack, believer },
  face,
  onFace,
  onClose,
}: {
  shown: FaithfulDisplay
  face: string | undefined
  onFace: (id: string) => void
  onClose: () => void
}): JSX.Element {
  const faces = [
    ...stack.map((id, i) => ({
      id,
      label: courtCard(id).name,
      note: `${i === 0 ? 'on top, ' : ''}win +${parseCardId(id).pips}`,
      art: artOf(id),
    })),
    ...FAITHFUL_LAWS.map((law) => ({ id: law.id, label: law.name, note: 'law', art: fateCardArt(law.id)! })),
  ]
  const open = faces.find((f) => f.id === face) ?? faces[0]!
  return (
    <div className="court-modal-inner fate-reader" onClick={(e) => e.stopPropagation()}>
      <span className="cm-frame" aria-hidden="true" />
      <img className="court-modal-art" src={open.art} alt={open.label} />
      <div className="court-modal-side fate-side">
        <div className="cm-name">Faithful stack</div>
        <div className="cm-kind">
          <span style={{ color: colorOf(believer) }}>{playerName(believer)}, the Believer</span>
        </div>
        <div className="cm-agents-head">{stack.length === 0 ? 'The stack is empty' : `${left(stack)}, top first`}</div>
        <div className="fate-faces faith-faces">
          {faces.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`fate-face${f.id === open.id ? ' on' : ''}`}
              aria-pressed={f.id === open.id}
              onClick={() => onFace(f.id)}
            >
              <span>{f.label}</span>
              <em>{f.note}</em>
            </button>
          ))}
        </div>
        <div className="cm-note">
          Teach attaches the top card to a Guild card in the Court. Each ambition the Believer wins advances their
          objective by the top card&rsquo;s action pips, or by 10 once the stack is empty.
        </div>
        <button className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

function FaithfulReader({ shown, onClose }: { shown: FaithfulDisplay; onClose: () => void }): JSX.Element {
  const [face, setFace] = useState<string>()
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return createPortal(
    <div className="court-modal" onClick={onClose} role="presentation">
      <FaithfulReaderBody shown={shown} face={face} onFace={setFace} onClose={onClose} />
    </div>,
    document.body,
  )
}
