/**
 * The Prelude: spend resources, before your pips.
 *
 * **A tray, not a modal.** It sits across the bottom of the map column, over the hand — you have
 * already played your card, so the fan is spent for the turn — and leaves the map, the court and
 * your own player board in view. Spending here is a decision you make *looking at the board*:
 * whether a Fuel is worth a Move depends on where your ships are.
 *
 * That is why it is a sibling of `.hand-row` rather than a child: the hand row clips its children
 * to hide the fan's overhang. The tray fits the row's fixed height — the map must not resize when
 * it opens — with the tiles scrolling inside the band on the rare menu that cannot.
 *
 * The most-used decision in the game, and it used to read as a list of sentences —
 * `Fuel: Move`, `Weapon: add Battle option`, `Discard Relic (no effect)`. But the choice is
 * *which token you spend*, so the tokens are the buttons, and what each one buys hangs off it.
 *
 * **One tile per resource type, not per token.** Two Fuel are the same choice; the count on the
 * tile says how many you hold. That mirrors the engine, which offers per type for the same reason.
 *
 * **An outraged type still appears**, dimmed, wearing its outrage art and able to do nothing but
 * be discarded. Hiding it would make the board look wrong — the token is still on it — and the
 * whole cost of outrage is seeing what you cannot spend.
 *
 * Guild cards sit apart because they are not token spends: each one **discards the card** as its
 * cost, which is why none needs a once-per-turn marker.
 *
 * The Prelude is a loop in the engine — every spend returns to this menu — so the screen simply
 * re-renders against whatever it is offered next, and closes when the menu is gone.
 */

import { THE_PRODIGAL_ONE, THE_YOUNG_LIGHT, courtCard, heldTokens, outragedResources, parseResourceToken, slotsOf } from '@arcs/engine'
import type { Action, Continue, FactionId, GameState, Resource } from '@arcs/engine'
import { useState } from 'react'

import { courtArt } from '../court-slot.js'
import { playerName } from '../names.js'
import { store } from '../store.js'
import { colorOf, figureArt } from '../theme.js'
import { CardZoom } from './CardZoom.js'
import { asset } from '../assets.js'
import { golemFace, tokenArt } from '../golems.js'
import type { GolemFace } from '../golems.js'

/** The Guild cards whose Prelude places them, not discards them (`young-light.ts`). */
const PLACERS: readonly string[] = [THE_YOUNG_LIGHT, THE_PRODIGAL_ONE]

/** What each Golem's action does, paraphrasing the Golem Actions law. Taking it is a may. */
const GOLEM_DOES: Record<GolemFace['kind'], string> = {
  warrior: 'Destroy all damaged ships in a system',
  protector: 'Repair any ships',
  seeker: 'Catapult from one system',
  harvester: 'Gain any resource',
}

const iconFor = (r: Resource, outraged: boolean): string =>
  asset(`game-assets/icon/${r.toLowerCase()}${outraged ? '-outrage' : ''}.webp`)

/** The Prelude action each resource buys, as printed on the player board. */
const PRINTED: Record<Resource, string> = {
  Material: 'Build or repair',
  Fuel: 'Move',
  Weapon: 'Lets your card battle',
  Relic: 'Secure',
  Psionic: 'Take an action of the lead card',
}

/** Everything one resource type can buy this Prelude. */
interface Tile {
  resource: Resource
  held: number
  outraged: boolean
  buys: { label: string; action: Action; discard: boolean }[]
}

/** A Loyal card letting this resource be spent as another type, when the engine says so. */
function viaOf(a: Action): { as: string; name: string } | undefined {
  const via = a['via'] as { as: string; card: string } | undefined
  if (via === undefined) return undefined
  return { as: via.as, name: courtCard(via.card).name }
}

/** What a spend of this kind is called on a chip — the verb, not a sentence. */
function chipLabel(a: Action): string {
  switch (a.type) {
    case 'turn/prelude-battle':
      return 'Battle option'
    case 'turn/prelude-discard':
      return 'Discard'
    default: {
      const via = viaOf(a)
      return via === undefined
        ? String(a['action'])
        : `${String(a['action'])} — as ${via.as} (${via.name})`
    }
  }
}

/** The full sentence for the chip's tooltip. */
function spendTitle(resource: string, a: Action, label: string): string {
  if (a.type === 'turn/prelude-discard') return `Spend the ${resource} for nothing, to free its slot`
  const via = viaOf(a)
  return via === undefined
    ? `Spend the ${resource} to ${label}`
    : `Spend the ${resource} as a ${via.as} to ${String(a['action'])} — ${via.name} lets any resource be spent as ${via.as}s`
}

export function PreludeScreen({
  state,
  cont,
}: {
  state: GameState
  cont: Continue
}): JSX.Element | null {
  const [reading, setReading] = useState<string | null>(null)

  const asked = cont.kind === 'ask' ? cont.actions : []
  const done = asked.find((a) => a.type === 'turn/prelude-done')
  // Offered in games begun before the board opened on a gain (`ARRANGE_ON_GAIN_FROM`).
  const arrange = asked.find((a) => a.type === 'turn/prelude-arrange')
  // The campaign's Lesser Regent is discarded to declare, and Rogue Admirals to place Imperial
  // ships, as a Guild card's Prelude is (`steward-cards.ts`, `admiral-cards.ts`).
  const guild = asked.filter(
    (a) => a.type === 'turn/prelude-guild' || a.type === 'campaign/lesser-regent' || a.type === 'campaign/rogue-admirals',
  )
  const golems = asked.filter((a) => a.type === 'campaign/golem-spend')
  const slipstream = asked.find((a) => a.type === 'campaign/slipstream')
  const searches = asked.filter((a) => a.type === 'campaign/pathfinder-search')
  const plant = asked.find((a) => a.type === 'campaign/hegemon-plant')
  const flips = asked.filter((a) => a.type === 'campaign/witness-flip')
  const placings = asked.filter((a) => a.type === 'campaign/place-by')
  const liaisons = asked.filter((a) => a.type === 'campaign/liaison')
  const spends = asked.filter(
    (a) =>
      a.type === 'turn/prelude-spend' ||
      a.type === 'turn/prelude-battle' ||
      a.type === 'turn/prelude-discard',
  )
  // `prelude-done` is the one action always present, so it alone identifies this menu.
  if (done === undefined || cont.kind !== 'ask') return null

  const faction = cont.faction
  const outraged = outragedResources(state, faction)
  const counts = new Map<Resource, number>()
  // Campaign: what the Pirate Hoard or the Well of Empathy holds is spent as what a slot holds is,
  // so a type held only there has its tile too.
  const spendable = [...heldTokens(state.resources, slotsOf(state, faction)), ...(state.hooks.alsoSpendable?.(state, faction) ?? [])]
  for (const token of spendable) {
    const r = parseResourceToken(token).resource
    counts.set(r, (counts.get(r) ?? 0) + 1)
  }

  // A tile per type held, in the board's own order, each carrying what it can buy.
  const tiles: Tile[] = [...counts.entries()].map(([resource, held]) => ({
    resource,
    held,
    outraged: outraged.includes(resource),
    buys: spends
      .filter((a) => a['resource'] === resource)
      .map((a) => ({
        label: chipLabel(a),
        action: a,
        discard: a.type === 'turn/prelude-discard',
      })),
  }))

  /*
   * One horizontal band: identity rail | tiles | the way on. The head used to be its own line
   * above the tiles, which pushed the tray past the fixed hand row and resized the map whenever
   * the Prelude opened. The sub-line ("spend resources before acting") is the rail's tooltip now.
   */
  return (
    <div className="pr-tray">
      <div className="pr-inner">
        <div className="pr-head" title="Spend resources before acting">
          <span className="da-title">Prelude</span>
          <span className="pr-who" style={{ color: colorOf(faction as FactionId) }}>
            {playerName(faction)}
          </span>
        </div>

        <div className="pr-body">
        {tiles.length === 0 ? (
          // A Golem in a slot is spent below, so the slots are not empty of things to spend.
          golems.length > 0 ? null : <p className="pr-empty">Nothing in your slots to spend.</p>
        ) : (
          <div className="pr-tiles">
            {tiles.map((t) => (
              <div key={t.resource} className={`pr-tile${t.outraged ? ' outraged' : ''}`}>
                <div className="pr-token">
                  <img src={iconFor(t.resource, t.outraged)} alt={t.resource} />
                  {t.held > 1 ? <span className="pr-count">×{t.held}</span> : null}
                </div>
                <div className="pr-printed-row">
                  <span className="pr-name">{t.resource}</span>
                  <span className="pr-printed">
                    {t.outraged ? 'outraged — cannot be spent' : PRINTED[t.resource]}
                  </span>
                </div>
                <div className="pr-buys">
                  {t.buys.map((b, i) => (
                    <button
                      key={i}
                      className={`pr-buy${b.discard ? ' discard' : ''}`}
                      onClick={() => store.apply(b.action)}
                      title={spendTitle(t.resource, b.action, b.label)}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {guild.length > 0 ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Guild cards — discarded to use</h3>
            <div className="pr-cards">
              {guild.map((a, i) => {
                const id = String(a['card'])
                return (
                  <div key={i} className="pr-card-slot">
                    <button
                      className="pr-card"
                      onClick={() => store.apply(a)}
                      title={String(a['label'])}
                    >
                      <img src={courtArt(id, state)} alt={courtCard(id).name} />
                      <span>
                        <span className="pr-card-name">{courtCard(id).name}</span>
                        <br />
                        {/* The label repeats the name; only the effect is wanted here. */}
                        <span className="pr-card-what">
                          {String(a['label']).replace(`${courtCard(id).name} — `, '')}
                        </span>
                      </span>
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
            </div>
          </section>
        ) : null}

        {/* Campaign: an Awake Golem is spent like a token, and its action is a may (`caretaker.ts`). */}
        {golems.length > 0 ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Golems — passed on to a rival when spent</h3>
            <div className="pr-cards">
              {golems.map((a) => {
                const golem = String(a['golem'])
                const face = golemFace(state, golem)
                const art = tokenArt(state, golem)
                return (
                  <div key={golem} className="pr-card-slot">
                    <button
                      className="pr-card golem"
                      onClick={() => store.apply(a)}
                      title={`${String(a['label'])}, then you may take its action. It goes, Sleeping, to a rival.`}
                    >
                      <img className={art.ring} src={art.src} alt={art.label} />
                      <span>
                        {/* Under the "Golems" head, and only Awake ones are offered: the kind says it. */}
                        <span className="pr-card-name">{art.label.replace(/^Awake (\w+) Golem$/, '$1')}</span>
                        <br />
                        <span className="pr-card-what">
                          {face === undefined ? '' : GOLEM_DOES[face.kind]}
                        </span>
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}

        {/*
         * Campaign: The Young Light and The Prodigal One, each placed by a played Faithful card for
         * a card from the hand, and back when the round ends (`young-light.ts`). Not discarded.
         */}
        {placings.length > 0 ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Guild cards — placed by a Faithful card until the round ends</h3>
            <div className="pr-cards">
              {placings.map((a, i) => {
                const id = String(a['card'])
                const name = courtCard(id).name
                return (
                  <div key={i} className="pr-card-slot">
                    <button
                      className="pr-card"
                      onClick={() => store.apply(a)}
                      title={`${String(a['label'])}, for a non-Event card from your hand`}
                    >
                      <img src={courtArt(id, state)} alt={name} />
                      <span>
                        <span className="pr-card-name">{name}</span>
                        <br />
                        <span className="pr-card-what">{String(a['label']).replace(`${name}: `, '')}</span>
                      </span>
                    </button>
                    <button type="button" className="raid-read" title={`Read ${name}`} onClick={() => setReading(id)}>
                      ⌕
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}

        {/* Campaign: the Advocate's Liaisons, attached to a Court card to declare (`liaisons.ts`). */}
        {liaisons.length > 0 ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Guild cards — attached to a Court card to declare an ambition</h3>
            <div className="pr-cards">
              {liaisons.map((a, i) => {
                const id = String(a['card'])
                const name = courtCard(id).name
                return (
                  <div key={i} className="pr-card-slot">
                    <button
                      className="pr-card"
                      onClick={() => store.apply(a)}
                      title={`${String(a['label'])}, with the highest marker available`}
                    >
                      <img src={courtArt(id, state)} alt={name} />
                      <span>
                        <span className="pr-card-name">{name}</span>
                        <br />
                        <span className="pr-card-what">{String(a['label']).replace(`${name}: `, '')}</span>
                      </span>
                    </button>
                    <button type="button" className="raid-read" title={`Read ${name}`} onClick={() => setReading(id)}>
                      ⌕
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}

        {/* Campaign: the Pathfinder's Uncovering Clues, a search of the Flagship's planet (`pathfinder.ts`). */}
        {searches.length > 0 ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Uncovering Clues — search {String(searches[0]!['system'])}</h3>
            <div className="pr-cards">
              {searches.map((a) => {
                const r = String(a['resource'])
                return (
                  <div key={r} className="pr-card-slot">
                    <button className="pr-card search" onClick={() => store.apply(a)} title={String(a['label'])}>
                      <img src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt="" />
                      <span>
                        <span className="pr-card-name">Spend {r}</span>
                        <br />
                        <span className="pr-card-what">A Clue or the Portal, then its gains</span>
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          </section>
        ) : null}

        {/* Campaign: the Hegemon's Planting Banners, a Banner at the Flagship's planet (`hegemon.ts`). */}
        {plant !== undefined ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Planting Banners — {String(plant['system'])}</h3>
            <div className="pr-cards">
              <div className="pr-card-slot">
                <button className="pr-card" onClick={() => store.apply(plant)} title={String(plant['label'])}>
                  <img src={figureArt(faction, 'banner') ?? undefined} alt="" />
                  <span>
                    <span className="pr-card-name">Plant a Banner</span>
                    <br />
                    <span className="pr-card-what">At your Flagship's planet, where no rival stands</span>
                  </span>
                </button>
              </div>
            </div>
          </section>
        ) : null}

        {/* Campaign: the Pacifist's Witnesses, each turned to Psionic at a planet they control (`pacifist.ts`). */}
        {flips.length > 0 ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Witnesses — turn one to Psionic</h3>
            <div className="pr-cards">
              {flips.map((a) => (
                <div key={String(a['system'])} className="pr-card-slot">
                  <button className="pr-card" onClick={() => store.apply(a)} title={String(a['label'])}>
                    <img src={figureArt(faction, 'witness') ?? undefined} alt="" />
                    <span>
                      <span className="pr-card-name">At {String(a['system'])}</span>
                      <br />
                      <span className="pr-card-what">May declare Empath</span>
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Campaign: a Flagship's Slipstream Drive, a move of its own once a turn (`flagship-move.ts`). */}
        {slipstream !== undefined ? (
          <section className="pr-guild">
            <h3 className="pr-guild-head">Flagship — once a turn</h3>
            <div className="pr-cards">
              <div className="pr-card-slot">
                <button
                  className="pr-card flagship"
                  onClick={() => store.apply(slipstream)}
                  title={String(slipstream['label'])}
                >
                  <img src={figureArt(faction, 'flagship') ?? undefined} alt="" />
                  <span>
                    <span className="pr-card-name">Slipstream Drive</span>
                    <br />
                    <span className="pr-card-what">A Catapult move: your Flagship alone, or other ships from it</span>
                  </span>
                </button>
              </div>
            </div>
          </section>
        ) : null}
        </div>

        <div className="pr-head-actions">
          {arrange === undefined ? null : (
            <button className="pr-arrange" onClick={() => store.apply(arrange)}>
              Arrange slots
            </button>
          )}
          <button className="sb-done" onClick={() => store.apply(done)}>
            {String(done['label'])}
          </button>
        </div>
      </div>

      {reading !== null ? (
        <CardZoom state={state} cardId={reading} onClose={() => setReading(null)}>
          <div className="cm-note">
            {PLACERS.includes(reading)
              ? 'Using its Prelude ability places this card until the round ends, when it comes back.'
              : 'Using its Prelude ability discards this card.'}
          </div>
        </CardZoom>
      ) : null}
    </div>
  )
}
