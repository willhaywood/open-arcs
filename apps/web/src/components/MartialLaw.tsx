/**
 * Martial Law's reminder card, by the map (docs/30 section 8.7).
 *
 * The kept Admiral's set prints the law twice: one for the rules booklet, which the Empire sheet
 * is, and one to lie where everyone sees it. This is the second: a button under the Empire's, which
 * says whom the law binds and opens the card. The map's hover says the same of each system
 * (`SystemTip.tsx`), and a bound Regent's standing says it too (`standingMeans`).
 */

import { CAMPAIGN_MODULE, MARTIAL_LAW, boundByMartialLaw, campaignState } from '@arcs/campaign'
import type { GameState } from '@arcs/engine'
import { useState } from 'react'

import { fateCardArt } from '../campaign-art.js'
import { playerName } from '../names.js'
import { ArtZoom } from './ArtZoom.js'

const list = (names: readonly string[]): string =>
  names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`

/** Whom the law binds now, in a sentence, or undefined where it is not in force. */
export function martialLawNote(state: GameState): string | undefined {
  if (!state.ruleChain.includes(CAMPAIGN_MODULE) || campaignState(state).laws?.includes(MARTIAL_LAW) !== true) return undefined
  const bound = state.factions.filter((f) => boundByMartialLaw(state, f)).map(playerName)
  if (bound.length === 0) {
    return 'It binds nobody now: it is for a Regent, other than the Admiral, with neither Imperial Officers nor Rogue Admirals.'
  }
  return `It binds ${list(bound)}: a Regent, other than the Admiral, with neither Imperial Officers nor Rogue Admirals cannot command the Imperial Fleet.`
}

export function MartialLawPanel({ state }: { state: GameState }): JSX.Element | null {
  const [open, setOpen] = useState(false)
  const note = martialLawNote(state)
  if (note === undefined) return null
  return (
    <>
      <button type="button" className="empire-panel law" title={`Martial Law. ${note} Click to read.`} onClick={() => setOpen(true)}>
        Martial Law
      </button>
      {open ? (
        <ArtZoom card={{ art: fateCardArt(MARTIAL_LAW)!, name: 'Martial Law', kind: 'Law', note }} onClose={() => setOpen(false)} />
      ) : null}
    </>
  )
}
