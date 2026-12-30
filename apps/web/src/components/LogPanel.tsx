import { useEffect, useRef } from 'react'

import type { TakenBack } from '../multiplayer/take-backs.js'
import { named, playerName } from '../names.js'

interface Row {
  readonly text: string
  readonly className: string
}

/**
 * The game's log, with a joined game's take-backs merged in where they happened (docs/17 7a).
 *
 * The take-backs are not in `state.log`: the state stays a function of the journal alone, so
 * they come from the server's record (`take-backs.ts`) and are only shown here.
 */
export function LogPanel({
  log,
  takenBack = [],
}: {
  log: readonly string[]
  takenBack?: readonly TakenBack[]
}): JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const rows = merged(log, takenBack)
  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [rows.length])

  return (
    <div className="log" ref={ref}>
      {rows.slice(-200).map((row, i) => (
        <div key={i} className={row.className}>
          {named(row.text)}
        </div>
      ))}
    </div>
  )
}

/** How many actions each seat has taken back, for the log's heading. Nothing until one has. */
export function TakeBackTally({ takenBack }: { takenBack: readonly TakenBack[] }): JSX.Element | null {
  if (takenBack.length === 0) return null
  const counts = new Map<string, number>()
  for (const t of takenBack) {
    const who = t.faction ?? 'unknown'
    counts.set(who, (counts.get(who) ?? 0) + 1)
  }
  return (
    <span className="log-tally">
      Taken back: {[...counts].map(([who, n]) => `${playerName(who)} ${n}`).join(' · ')}
    </span>
  )
}

/** The log's lines, each take-back placed before the first line that came after it. */
function merged(log: readonly string[], takenBack: readonly TakenBack[]): Row[] {
  const rows: Row[] = []
  let next = 0
  const placeUpTo = (at: number): void => {
    while (next < takenBack.length && takenBack[next]!.logAt <= at) rows.push(...takeBackRows(takenBack[next++]!))
  }
  log.forEach((line, i) => {
    placeUpTo(i)
    rows.push({ text: line, className: lineClass(line) })
  })
  // In a replay the log is an earlier one, and has the take-backs up to then.
  placeUpTo(log.length)
  return rows
}

function takeBackRows(t: TakenBack): Row[] {
  const rows: Row[] = [{ text: `↶ ${t.faction ?? 'A player'} took back: ${t.label}`, className: 'log-takeback' }]
  // An honest client never sends one of these: it is the table catching one that did.
  if (t.lock !== undefined) rows.push({ text: `⚠ Taken back after ${t.lock}`, className: 'log-takeback flagged' })
  for (const line of t.lines) rows.push({ text: line, className: 'log-takeback-undone' })
  return rows
}

function lineClass(line: string): string {
  if (/won|reached|Game ended|scored/.test(line)) return 'log-score'
  if (/attacks|destroyed|lost|trophy|raided/.test(line)) return 'log-battle'
  if (/declared|Chapter/.test(line)) return 'log-emph'
  return ''
}
