/**
 * A law's reminder card, under the Empire's button: a button with the law's name, which says on
 * hover what it does now and opens the card. For a law whose set prints it a second time, to lie
 * where everyone sees it: Martial Law (`MartialLaw.tsx`), Guild Supremacy (`GuildSupremacy.tsx`)
 * and Empathy for All (`Empathy.tsx`). And for the Magnate's Economy card, by the side that is up
 * (`Economy.tsx`).
 */

import { useState } from 'react'

import { fateCardArt } from '../campaign-art.js'
import { ArtZoom } from './ArtZoom.js'

export function LawPanel({ id, name, note, kind = 'Law' }: { id: string; name: string; note: string; kind?: string }): JSX.Element {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="empire-panel law" title={`${name}. ${note} Click to read.`} onClick={() => setOpen(true)}>
        {name}
      </button>
      {open ? <ArtZoom card={{ art: fateCardArt(id)!, name, kind, note }} onClose={() => setOpen(false)} /> : null}
    </>
  )
}
