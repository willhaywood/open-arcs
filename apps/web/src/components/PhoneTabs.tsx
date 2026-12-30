/**
 * The tabs along the bottom of a phone: what is under the map, one part at a time (docs/10
 * section 2ca). On anything larger they are not drawn, and every part is on the page at once.
 *
 * The first is the player's own: the round's played cards and their hand, with whatever is asked of
 * them over it. A question brings up the tab it is answered on, and from then on a tap is the
 * player's own choice until the next question. Its tab is marked while they look at another.
 *
 * A short screen has no room for the hand under a tray of buttons, so there the two have a tab each
 * for as long as the tray is up.
 */

import type { Continue, GameState } from '@arcs/engine'
import { useLayoutEffect, useRef } from 'react'

import { surfaceFor } from '../surfaces.js'
import { flagshipPicks } from './FlagshipPanel.js'
import { sowPicks } from './PlayerBoards.js'

export type Tab = 'hand' | 'cards' | 'court' | 'ambitions' | 'players'

const TABS: readonly (readonly [Tab, string])[] = [
  ['hand', 'Hand'],
  ['court', 'Court'],
  ['ambitions', 'Ambitions'],
  ['players', 'Players'],
]
const APART: typeof TABS = [TABS[0]!, ['cards', 'Hand'], ...TABS.slice(1)]

/**
 * The tabs a question is answered on, the one to bring up first. There are none for a question on
 * the map or in a window of its own, nor for somebody else's (`mine`), but for an event's stop and
 * the game's end, which are everyone's to read.
 */
export function askedOn(state: GameState, cont: Continue, mine: boolean): readonly Tab[] {
  if (cont.kind === 'gameOver') return ['hand']
  if (cont.kind !== 'ask') return []
  const surface = surfaceFor(cont)
  if (surface === 'event') return ['hand']
  if (!mine) return []
  // Campaign: what is built, repaired or pruned on a Flagship is answered on its player's board,
  // and where Sower of Division's agent goes on a Rival's.
  const boards: readonly Tab[] = state.factions.some((f) => (flagshipPicks(cont, f) ?? sowPicks(cont, f)) !== undefined)
    ? ['players']
    : []
  switch (surface) {
    case 'ambitions':
      return ['ambitions']
    case 'hand':
    case 'tray':
    case 'prelude':
    case 'strip':
    case undefined:
      return ['hand', ...boards]
    default:
      return boards
  }
}

/** Whether what is asked is a tray of buttons over the hand: the Prelude's, the actions', or a list. */
export function inTray(cont: Continue): boolean {
  if (cont.kind !== 'ask') return false
  const surface = surfaceFor(cont)
  return surface === undefined || ['tray', 'prelude', 'strip'].includes(surface)
}

/** The tab that is up: the question's until the player taps one, and then theirs for as long as it is there. */
export function tabUp(
  asked: readonly Tab[],
  cont: Continue | null,
  looked: { tab: Tab; during: Continue | null },
  apart: boolean,
): Tab {
  const tab = asked[0] !== undefined && looked.during !== cont ? asked[0] : looked.tab
  return tab === 'cards' && !apart ? 'hand' : tab
}

export function PhoneTabs({
  tab,
  asked,
  actions,
  apart = false,
  onTab,
}: {
  tab: Tab
  asked: readonly Tab[]
  /** Whether what is asked is a list of buttons over the hand, which the first tab is then named for. */
  actions: boolean
  /** Whether the hand has a tab beside that one's. */
  apart?: boolean
  onTab: (tab: Tab) => void
}): JSX.Element {
  const bar = useRef<HTMLElement>(null)
  /*
   * The parts share one box that scrolls, and each is read from its top. But a board with a question
   * on its Flagship is read from the Flagship, which is a good way down it, and one on the Rivals'
   * Outrage from the first of theirs. The ambitions bring their own rows into view
   * (`AmbitionTrack`), after this: they come later on the page.
   */
  const onBoard = tab === 'players' && asked.includes('players')
  useLayoutEffect(() => {
    const box = bar.current?.parentElement?.querySelector('.board-rest')
    const at = onBoard ? box?.querySelector('.pb-flagship:has(button), .pboard:has(.pb-sow)') : null
    if (!box) return
    box.scrollTop = 0
    if (at) box.scrollTop = at.getBoundingClientRect().top - box.getBoundingClientRect().top - 8
  }, [tab, onBoard])
  return (
    <nav className="phone-tabs" ref={bar}>
      {(apart ? APART : TABS).map(([id, name]) => (
        <button
          key={id}
          type="button"
          className={asked.includes(id) && id !== tab ? 'asked' : undefined}
          aria-pressed={id === tab}
          onClick={() => onTab(id)}
        >
          {id === 'hand' && actions ? 'Actions' : name}
        </button>
      ))}
    </nav>
  )
}
