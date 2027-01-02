/**
 * Spending raid keys, as a shop rather than a list.
 *
 * Keys buy resources or guild cards off the defender, and the decision is what to spend them on:
 * a guild card is usually worth more than a resource but costs more, and the keys do not carry
 * over. So the two kinds sit side by side with their prices on them, the remaining keys are always
 * visible, and every purchase re-prices the shelf.
 *
 * The engine offers only what the remaining keys can afford, and re-offers after each purchase.
 * This screen renders exactly that and invents nothing — when it runs dry, or the raider stops,
 * the battle settles.
 */

import { courtCard, parseFigureId, tallyOf } from '@arcs/engine'
import type { Action, Continue, DieRoll, GameState } from '@arcs/engine'
import { useState } from 'react'

import { courtArt } from '../court-slot.js'
import { SMALLEST } from '../dice-throw.js'
import { named, playerName } from '../names.js'
import { store } from '../store.js'
import { useModalDrag } from '../modal-drag.js'
import { colorName, colorOf, figureArt } from '../theme.js'
import { faceWords } from './Battle.js'
import { CardZoom } from './CardZoom.js'
import { battleCube, useThrow } from './Dice3D.js'
import { SHORT_QUERY, useMedia } from './map-touch.js'
import { asset } from '../assets.js'
import { tokenArt } from '../golems.js'


/**
 * A price, drawn with the game's own key art — the same `keys-N` image the player board stamps on
 * a resource slot, so a slot's cost reads identically in both places. Anything dearer than the
 * printed set falls back to the `keys-x` plate.
 */
function Price({ n }: { n: number }): JSX.Element {
  const plate = n >= 1 && n <= 4 ? `keys-${n}` : 'keys-x'
  return (
    <img
      className="raid-price"
      src={asset(`game-assets/icon/${plate}.webp`)}
      alt={`${n} key${n === 1 ? '' : 's'}`}
      title={`${n} key${n === 1 ? '' : 's'}`}
    />
  )
}

/**
 * The keys still to spend, shown as the dice that earned them.
 *
 * These are the dice this battle rolled, lying in the tray the battle window had them in, so the
 * purse is the player's own roll rather than a tally of invented tokens. They are not thrown: they
 * were a moment ago, and again would look like another roll. Only the dice that came up keys are
 * here; the rest of the roll has already been spent as damage.
 *
 * A die dims once **all** of its keys are gone, which is why the run is accumulated rather than
 * counted: the two-key face is still worth something after one of its keys has been spent.
 */
function Purse({ dice, keys }: { dice: readonly DieRoll[]; keys: number }): JSX.Element | null {
  const earners = dice.filter((d) => tallyOf([d]).keys > 0)
  let left = keys
  const spent = new Set<number>()
  earners.forEach((d, i) => {
    if (left <= 0) spent.add(i)
    left -= tallyOf([d]).keys
  })
  // A phone on its side has no height to spare over the goods.
  const scale = useMedia(SHORT_QUERY) ? SMALLEST : undefined
  const { row } = useThrow(earners.map(battleCube), { entry: 0, thrown: [] }, { spent, scale })
  if (row === null) return null
  return (
    <div role="img" aria-label={earners.map((d, i) => `${faceWords(d)}${spent.has(i) ? ' (spent)' : ''}`).join('; ')}>
      {row}
    </div>
  )
}

/**
 * The raid's offers, split onto the shelves. Every `battle/raid-take` lands on one: a resource, or
 * a guild card, or in a campaign one of the Trophies and Captives that Vow of Fairness opens to a
 * raid on the Judge. Sworn Guardians is offered as its own kind (`'guardians'`, taken and buried
 * rather than secured), and it goes on the card shelf, where it is the only card while the defender
 * holds it.
 */
export function raidShelves(takes: readonly Action[]): { resources: Action[]; pieces: Action[]; cards: Action[] } {
  return {
    resources: takes.filter((a) => a['kind'] === 'resource'),
    pieces: takes.filter((a) => a['kind'] === 'piece'),
    cards: takes.filter((a) => a['kind'] === 'card' || a['kind'] === 'guardians'),
  }
}

/** What a raid takes of the Judge's, off the offer's words: "blue Ship Trophy". */
export const raidedPiece = (a: Action): string =>
  String(a['label'])
    .replace(/^Take an? /, '')
    .replace(/ \(\d+ keys?\)$/, '')

export function RaidModal({ state, cont }: { state: GameState; cont: Continue }): JSX.Element | null {
  const [reading, setReading] = useState<string | null>(null)
  const drag = useModalDrag()

  const takes = cont.kind === 'ask' ? cont.actions.filter((a) => a.type === 'battle/raid-take') : []
  const stop = cont.kind === 'ask' ? cont.actions.find((a) => a.type === 'battle/settle') : undefined
  if (takes.length === 0 || stop === undefined || cont.kind !== 'ask') return null

  const ctx = takes[0]!['ctx'] as {
    faction: string
    enemy: string
    keys: number
    dice?: readonly DieRoll[]
  }
  const { resources, pieces, cards } = raidShelves(takes)
  const guarded = cards.some((a) => a['kind'] === 'guardians')

  const shelf = (label: string, items: readonly Action[], render: (a: Action) => JSX.Element) =>
    items.length === 0 ? null : (
      <section className="raid-shelf">
        <h3 className="da-force-head">{label}</h3>
        <div className="raid-items">{items.map(render)}</div>
      </section>
    )

  return (
    <div className={`da-backdrop${drag.dragged ? ' aside' : ''}`}>
      <div ref={drag.ref} className="da-modal raid-modal" style={drag.style}>
        <div className="da-head" {...drag.handle}>
          <span className="da-title">Raid</span>
          <span className="da-prompt">
            <span style={{ color: colorOf(ctx.faction as never) }}>{playerName(ctx.faction)}</span> is raiding{' '}
            <span style={{ color: colorOf(ctx.enemy as never) }}>{colorName(ctx.enemy)}</span>
          </span>
          <span className="raid-purse">
            <em>
              {ctx.keys} key{ctx.keys === 1 ? '' : 's'} to spend
            </em>
          </span>
        </div>

        <Purse dice={ctx.dice ?? []} keys={ctx.keys} />

        {shelf('Resources', resources, (a) => {
          // A resource by its type, or in a campaign a Golem by the face it shows.
          const art = tokenArt(state, String(a['target']))
          return (
            <button
              key={String(a['target'])}
              className="raid-item"
              title={`Take the ${art.label} for ${String(a['cost'])} keys`}
              onClick={() => store.apply(a)}
            >
              <img src={art.src} alt={art.label} />
              <span className="raid-name">{art.label}</span>
              <Price n={a['cost'] as number} />
            </button>
          )
        })}

        {shelf('Trophies and Captives', pieces, (a) => {
          const { color, piece } = parseFigureId(String(a['target']))
          const cost = a['cost'] as number
          const name = named(raidedPiece(a))
          return (
            <button
              key={String(a['target'])}
              className="raid-item"
              title={`Take the ${name} for ${cost} key${cost === 1 ? '' : 's'} (Vow of Fairness)`}
              onClick={() => store.apply(a)}
            >
              <img className="raid-piece" src={figureArt(color, piece.toLowerCase()) ?? undefined} alt={name} />
              <span className="raid-name">{name}</span>
              <Price n={cost} />
            </button>
          )
        })}

        {shelf('Guild cards', cards, (a) => {
          const id = String(a['target'])
          const cost = a['cost'] as number
          const buried = a['kind'] === 'guardians'
          return (
            /*
             * The magnifier reads; the card itself buys. Court art carries real body text that no
             * thumbnail can hold, and taking a card is an irreversible steal — so studying one must
             * not be a click on the thing that takes it. Same split as the Learned screen.
             */
            <div key={id} className="raid-slot">
              <button
                className="raid-item card"
                title={`Take ${courtCard(id).name} for ${cost} key${cost === 1 ? '' : 's'}${buried ? ': it is buried, not kept' : ''}`}
                onClick={() => store.apply(a)}
              >
                <img src={courtArt(id, state)} alt={courtCard(id).name} />
                <span className="raid-name">{courtCard(id).name}</span>
                <Price n={cost} />
              </button>
              <button
                type="button"
                className="raid-read"
                title={`Read ${courtCard(id).name}`}
                onClick={() => setReading(id)}
              >
                ⌕
              </button>
            </div>
          )
        })}

        <div className="da-actions">
          <button className="da-ghost" onClick={() => store.apply(stop)}>
            Stop raiding
          </button>
        </div>

        {guarded ? (
          <p className="da-note">
            Sworn Guardians shields {pieces.length === 0 ? 'everything else' : 'their resources and other Guild cards'}. Take it
            first, and it is buried; the rest can then be raided with the keys left.
          </p>
        ) : null}

        <p className="da-note">
          Keys do not carry over — anything unspent is lost when the battle settles. Use the
          magnifier to read a card without taking it.
        </p>
      </div>

      {reading !== null ? (
        <CardZoom state={state} cardId={reading} onClose={() => setReading(null)}>
          <div className="cm-note">
            {(() => {
              const cost = courtCard(reading).keys ?? 0
              return `Costs ${cost} key${cost === 1 ? '' : 's'} to raid. Reading it takes nothing.`
            })()}
          </div>
        </CardZoom>
      ) : null}
    </div>
  )
}
