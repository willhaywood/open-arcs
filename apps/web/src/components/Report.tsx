/**
 * The report window: what went wrong, or an idea, in the player's own words (docs/33).
 *
 * It asks for no name and no address to answer to, so it says instead where a report may end up.
 * The game goes along without being asked for, as most reports cannot be looked into without it.
 */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { reportsOn } from '../instrument.js'
import { sendReport } from '../reports.js'
import { store } from '../store.js'

const ISSUES = 'https://github.com/willhaywood/open-arcs/issues'

type Stage = 'writing' | 'sending' | 'failed' | 'sent'

const Issues = (): JSX.Element => (
  <a href={ISSUES} target="_blank" rel="noreferrer noopener">
    GitHub
  </a>
)

interface Props {
  readonly stage: Stage
  readonly text: string
  readonly withGame: boolean
  readonly onText: (text: string) => void
  readonly onSend: () => void
  readonly onClose: () => void
}

export function ReportWindow({ stage, text, withGame, onText, onSend, onClose }: Props): JSX.Element {
  return (
    <div className="da-backdrop">
      <div className="da-modal report" role="dialog" aria-modal="true" aria-labelledby="report-title">
        <h2 id="report-title" className="da-title">
          Report a problem
        </h2>
        {stage === 'sent' ? (
          <>
            <p role="status">Sent. Thanks.</p>
            <div className="report-ways">
              <button type="button" className="da-ghost" autoFocus onClick={onClose}>
                Close
              </button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              onSend()
            }}
          >
            <textarea
              autoFocus
              rows={5}
              maxLength={4000}
              aria-labelledby="report-title"
              placeholder="What went wrong, or could be better?"
              value={text}
              disabled={stage === 'sending'}
              onChange={(e) => onText(e.target.value)}
            />
            <p>
              {withGame ? 'Your game is sent too, without names. ' : null}
              Reports may be raised on <Issues />, which is public, so leave out personal details.
            </p>
            {stage === 'failed' ? (
              <p className="report-failed" role="alert">
                It could not be sent. Try again, or raise it on <Issues />.
              </p>
            ) : null}
            <div className="report-ways">
              <button type="button" className="da-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="il-continue" disabled={stage === 'sending' || text.trim() === ''}>
                {stage === 'sending' ? 'Sending' : 'Send'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

/** For the game's bar, which has no room in its row for one more word. Its menu shows the word. */
export const ReportMark = (): JSX.Element => (
  <>
    <svg className="bar-only" width="13" height="13" viewBox="0 0 13 13" aria-hidden="true">
      <path
        d="M1.5 1.5h10v7.5h-5L3.5 11.8V9h-2z M6.5 3.3v2.5 M6.5 7.1v.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
    <span className="menu-only">Report</span>
  </>
)

interface ButtonProps {
  readonly className: string
  /** What is on the button, and what it says for itself where that is only a mark. */
  readonly children: ReactNode
  readonly title?: string
}

/** The button that opens it, for anywhere on the page. A build that sends no reports has none. */
export function ReportButton({ className, children, title }: ButtonProps): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const [stage, setStage] = useState<Stage>('writing')
  const [text, setText] = useState('')
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (!reportsOn()) return null

  const send = async (): Promise<void> => {
    setStage('sending')
    try {
      await sendReport(text.trim())
      setStage('sent')
      setText('')
    } catch {
      setStage('failed')
    }
  }
  return (
    <>
      <button
        type="button"
        className={className}
        title={title}
        aria-label={title}
        onClick={() => {
          // What was written is kept over a Cancel, and while it is on its way.
          if (stage !== 'sending') setStage('writing')
          setOpen(true)
        }}
      >
        {children}
      </button>
      {/* Out of the menu it opens from, which closes. */}
      {open
        ? createPortal(
            <ReportWindow
              stage={stage}
              text={text}
              withGame={store.toJSON() !== null}
              onText={setText}
              onSend={() => void send()}
              onClose={() => setOpen(false)}
            />,
            document.body,
          )
        : null}
    </>
  )
}
