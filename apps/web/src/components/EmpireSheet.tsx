/**
 * The Empire, on one sheet: who is in it, what it holds and the rules it plays under.
 *
 * The campaign adds a fourth party to the table that nobody plays, and until this sheet most of
 * what it is was on screen only while it was being decided. The Policy and the Trust were a
 * tooltip on one player's board; the laws that bind every regent, the title card that says what
 * a regent and an outlaw are, and the edict cards were drawn nowhere; and a plain regent's board
 * said nothing about its standing at all. None of that is hidden information, and a player who
 * cannot find it cannot plan around it.
 *
 * So everything the table may know about the Empire is here, read straight off the game, with
 * each printed card a click from being read at full size. It is a reference and never a
 * decision: nothing on it acts, so it is open to every seat and to anyone watching.
 */

import {
  ADVOCATES_DEMAND,
  BLIGHT_PIECES,
  CALL_FOR_ARMISTICE,
  CAPTIVE_RELEASE,
  CLOSED_AND_OPEN_ECONOMY,
  CAMPAIGN_MODULE,
  CEASEFIRES,
  DOCTRINAL_FAITH,
  DOMINANT_FAITH,
  EMPATHY_FOR_ALL,
  EMPIRE_BALKS_AT_PEACE,
  FATE,
  GAIN_MONOPOLIES,
  GUILDS_DECRY_TERROR,
  GUILD_SUPREMACY,
  GOLEMS_SATE_THEIR_APPETITE,
  IMPERIAL_FOUNDRIES,
  IMPERIAL_QUORUM,
  IMPERIAL_SHIPS,
  IMPERIAL_SPONSOR,
  JUDGE_SETS_AGENDA,
  LORDS_GAIN_POWER,
  MARTIAL_LAW,
  MASS_CALL_FOR_ARMISTICE,
  PEACE_DIVIDENDS,
  POLICIES,
  POLICY_NAME,
  REACH_REJECTS_OVERLORD,
  REBUKE_OF_THE_EMPATHS,
  REBUKE_OF_THE_KEEPERS,
  SET_DOCTRINE,
  SET_LAY_DOCTRINE,
  armisticesLeft,
  boundByMartialLaw,
  campaignState,
  edictInForce,
  faithInForce,
  fateEdictsInForce,
  favorsOf,
  peaceful,
  quorumCount,
  sponsoredAmbition,
  standing,
  theLight,
  trustTokens,
} from '@arcs/campaign'
import type { Standing } from '@arcs/campaign'
import { courtCard, parseResourceToken } from '@arcs/engine'
import type { FactionId, GameState } from '@arcs/engine'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { asset } from '../assets.js'
import {
  COUNCIL_ART,
  ENVOYS_ART,
  LAW_CARDS,
  TITLE_ART,
  doctrineArt,
  empireArt,
  fateCardArt,
  policyArt,
  policyCards,
} from '../campaign-art.js'
import { fateSheet, progressOf } from '../fates.js'
import { useModalDrag } from '../modal-drag.js'
import { playerName } from '../names.js'
import { blightSupply, imperialShips, outOfSupply } from '../piece-supply.js'
import { colorOf, textOn } from '../theme.js'
import { ArtZoom } from './ArtZoom.js'
import type { ArtCard } from './ArtZoom.js'
import { FateReader } from './FateReader.js'
import { economyNote } from './Economy.js'
import { empathyNote } from './Empathy.js'
import { guildSupremacyNote } from './GuildSupremacy.js'
import { martialLawNote } from './MartialLaw.js'

/** Whether this game has an Empire to show. */
export function hasEmpire(state: Pick<GameState, 'ruleChain'>): boolean {
  return state.ruleChain.includes(CAMPAIGN_MODULE)
}

/** The mark each standing wears, here and on the player boards. */
export const STANDING_MARK: Readonly<Record<Standing, string>> = {
  'First Regent': '★',
  Regent: '◆',
  Outlaw: '✕',
}

/** What each standing means at the table, in a line. The cards carry the rules themselves. */
export const STANDING_MEANS: Readonly<Record<Standing, string>> = {
  'First Regent':
    'Speaks for the Empire: the systems it controls count as theirs for ambitions, objectives and events, and they govern when the Edicts resolve.',
  Regent: 'Inside the Empire: plays under its laws, and commands its ships where they have pieces of their own.',
  Outlaw: 'Outside the Empire: the laws that bind a regent do not bind them, and they may attack its ships.',
}

/** The same, for one player: a Regent Martial Law binds does not command the Empire's ships. */
export function standingMeans(state: GameState, faction: FactionId): string {
  const s = standing(state, faction) ?? 'Outlaw'
  if (!boundByMartialLaw(state, faction)) return STANDING_MEANS[s]
  return s === 'First Regent'
    ? 'Speaks for the Empire, and governs when the Edicts resolve. By Martial Law they do not command its ships, and no system it controls counts as theirs.'
    : 'Inside the Empire: plays under its laws. By Martial Law they do not command its ships.'
}

const titleCard = (s: Standing): ArtCard => ({
  art: empireArt(s === 'Outlaw' ? TITLE_ART.outlaw : TITLE_ART.regent),
  name: s === 'Outlaw' ? 'Outlaw' : 'Imperial Regent',
  kind: 'Title card',
  note: STANDING_MEANS[s],
})

/** What Ceasefires does now, under its card: the clusters at Peace, and what harm there costs. */
export function ceasefiresNote(state: GameState): string | undefined {
  const calm = peaceful(state)
  if (calm === undefined) return undefined
  if (calm.length === 0) return 'No cluster is at Peace now.'
  const which = calm.length === 1 ? `Cluster ${calm[0]!} is` : `Clusters ${calm.slice(0, -1).join(', ')} and ${calm.at(-1)!} are`
  return `${which} at Peace. Harm there, except to Blight, costs a Weapon and turns the cluster to War.`
}

/** Under Imperial Sponsor's card: what it does, and where the Sponsored token is. */
export const sponsorNote = (state: GameState): string =>
  "The Steward's, resolved after the Policy. The First Regent puts the Sponsored token on an undeclared ambition and may add 1 " +
  `resource to the Imperial Trust. The token is on ${sponsoredAmbition(state) ?? 'the First Regent tile'}.`

/** Who gives an Armistice as Call for Armistice resolves, and how many are left under it. */
const armisticeNote = (state: GameState, then = ''): string =>
  "The Founder's, resolved after the Policy. The Member of the Commonwealth with the least Power may attach an Armistice to a Court " +
  `card${then}. ${armisticesLeft(state).length} left under it.`

/** What each edict of a fate's does, under its card. */
export const EDICT_NOTE: Readonly<Record<string, (state: GameState) => string>> = {
  [IMPERIAL_QUORUM]: (state) => `The Steward's, which says who resolves each part of ${policyCards(state)}.`,
  [IMPERIAL_SPONSOR]: sponsorNote,
  [GOLEMS_SATE_THEIR_APPETITE]: () =>
    "The Caretaker's, resolved after the Policy. Each player scraps a Guild card for each Awake Golem they have, or one " +
    'from the Court with agents on it where they have none left. Then every Sleeping Golem wakes.',
  [JUDGE_SETS_AGENDA]: () =>
    "The Judge's, resolved after the Policy. The Judge may declare any ambition, and loses the Power its marker pays for second " +
    "place. Then they give a rival Judge's Chosen, to act with their ships.",
  [GAIN_MONOPOLIES]: () =>
    "The Magnate's, resolved after the Policy. A player with more than half of a resource takes its Monopoly.",
  [CALL_FOR_ARMISTICE]: (state) => armisticeNote(state),
  [MASS_CALL_FOR_ARMISTICE]: (state) => armisticeNote(state, ', and then the Founder may'),
  [EMPIRE_BALKS_AT_PEACE]: () =>
    "The Peacekeeper's, resolved after the Policy. Under the War Policy, with the Peacekeeper an Outlaw, the First " +
    'Regent may turn to War one cluster where the Empire controls 2 systems.',
  [PEACE_DIVIDENDS]: () =>
    "The Peacekeeper's, resolved after the Policy. Each player gains 2 Power for each system they control in a cluster " +
    'at Peace. The First Regent counts the Empire’s only under the Peace Policy.',
  [ADVOCATES_DEMAND]: () => "The Advocate's, resolved after the Policy.",
  [IMPERIAL_FOUNDRIES]: () =>
    "The Admiral's, resolved after the Policy, by whoever has Imperial Officers. At each of their starports they may replace one of " +
    'their ships with an Imperial ship.',
  [REBUKE_OF_THE_EMPATHS]: () =>
    "The Pacifist's, resolved after the Policy. With Empath declared, every player discards the resources that match their Outrage. " +
    'Then each player without Psionic Outrage gains 1 Psionic.',
  [REACH_REJECTS_OVERLORD]: () =>
    "The Overlord's, resolved after the Policy. They lose 1, 3, 6, 8 or 10 Power for 1 to 5 Outrages.",
  [REBUKE_OF_THE_KEEPERS]: () =>
    "The Redeemer's, resolved after the Policy. With Keeper declared and the Redeemer not winning it, they lose Power equal to its " +
    'first place. With Keeper not declared, the player with the most Relics may declare it, but not the Redeemer.',
  [GUILDS_DECRY_TERROR]: () =>
    "The Partisan's, resolved after the Policy. With no Diplomatic Fiasco in the Court, one in the Court deck is " +
    'attached to the Imperial Council, which goes back In Session.',
  [LORDS_GAIN_POWER]: () =>
    "The Warden's, resolved after the Policy. From Cluster 1 on, the Lord of each Fief gains 3 Power, and may then " +
    'influence or secure the card with its Court token.',
  [CAPTIVE_RELEASE]: () =>
    "The Survivalist's, resolved after the Policy. Each player with more Power than the Survivalist, and agents among the " +
    "Survivalist's Captives, may name a Bunker they control. The Survivalist returns those agents, or provokes Outrage of its " +
    "planet's type.",
  [SET_DOCTRINE]: (state) => `The Believer's, resolved last, by whoever has ${courtCard(theLight(state)).name}.`,
  [SET_LAY_DOCTRINE]: () =>
    "The Believer's, resolved last. Every player reveals the Faithful cards in their hand, and whoever has the highest " +
    'may turn the Doctrine over.',
}

/** The sheet's contents, apart from the dialog they sit in, so they can be drawn without a browser. */
export function EmpireSheetBody({
  state,
  onArt,
  onFate,
}: {
  state: GameState
  onArt: (card: ArtCard) => void
  onFate: (faction: FactionId) => void
}): JSX.Element {
  const held = campaignState(state)
  const trust = trustTokens(state).map((id) => parseResourceToken(id).resource)
  const kinds = [...new Set(trust)]
  const twoPlayer = state.factions.length === 2
  const decided = held.council === 'decided'
  const roll = held.lastEvent
  const ships = imperialShips(state)
  const blight = blightSupply(state)
  const quorum = edictInForce(state, IMPERIAL_QUORUM)
  const doctrine = faithInForce(state)?.doctrine
  // The laws a fate brought into force, by its card: Imperial Protectors by the Steward's Act I
  // Resolution card, Seats & Fiefs and Feudal Law by the Warden's setup, and Partisan Seizing,
  // Doctrinal Faith, War Profiteering and the Commonwealth's two by the setups of a Partisan, a
  // Believer, a Magnate and a Founder kept for Act II, and Martial Law, Breaking the Faith, Feudal
  // Courts and Closed & Open Economy by those of an Admiral, a Believer, a Warden and a Magnate
  // kept for Act III, and the Pacifist's Empathy for All and the Peacekeeper's Ceasefires by
  // theirs. The Believer's Dominant Faith goes over Doctrinal Faith, and is shown in its place. A
  // kept Advocate's Guild Negotiations, a kept Caretaker's Knowledge Set Free, a kept Magnate's
  // Monopoly Consent, a kept Pacifist's Reconcile with the Outraged and a kept Peacekeeper's Peace
  // Accords are held with them, and are cards for the Summit.
  const lawCards = Object.values(FATE).flatMap((f) => [...(f.laws ?? []), ...(f.kept?.laws ?? []), ...(f.last?.laws ?? [])])
  const edictCards = Object.values(FATE).flatMap((f) => [...(f.edicts ?? []), ...(f.kept?.edicts ?? []), ...(f.last?.edicts ?? [])])
  const summitCards = Object.values(FATE).flatMap((f) => [...(f.kept?.summits ?? []), ...(f.last?.summits ?? [])])
  const inForce = held.laws ?? []
  const added = inForce.filter((id) => id !== DOCTRINAL_FAITH || !inForce.includes(DOMINANT_FAITH)).map((id) => {
    const summit = summitCards.find((l) => l.id === id)
    return { id, name: summit?.name ?? lawCards.find((l) => l.id === id)?.name ?? id, kind: summit === undefined ? 'Law' : 'Summit' }
  })

  const thumb = (card: ArtCard, extra = '', tag?: string): JSX.Element => (
    <button
      key={card.name}
      type="button"
      className={`es-card${extra}`}
      title={`${card.name} — click to read`}
      onClick={() => onArt(card)}
    >
      <img src={card.art} alt={card.name} />
      <span className="es-card-name">{card.name}</span>
      {tag !== undefined ? <span className="es-card-tag">{tag}</span> : null}
    </button>
  )

  return (
    <div className="es-body">
      <section className="es-sec">
        <h3 className="es-head">Standing</h3>
        <div className="es-players">
          {state.factions.map((f) => {
            const s = standing(state, f) ?? 'Outlaw'
            const sheet = fateSheet(state, f)
            const favors = favorsOf(state, f).length
            return (
              <div key={f} className="es-player">
                <span className="il-chip" style={{ background: colorOf(f), color: textOn(f) }}>
                  {playerName(f)}
                </span>
                <button
                  type="button"
                  className={`es-standing ${s === 'Outlaw' ? 'outlaw' : s === 'Regent' ? 'regent' : 'first'}`}
                  title={`${standingMeans(state, f)} Click to read the title card.`}
                  onClick={() => onArt(titleCard(s))}
                >
                  <i aria-hidden="true">{STANDING_MARK[s]}</i>
                  {s}
                </button>
                {/* No fate until setup has given every player one. */}
                {sheet === undefined ? null : (
                  <button
                    type="button"
                    className={`pb-guild pb-fate${sheet.left === 0 ? ' done' : ''}`}
                    title={`${sheet.name}: ${sheet.objective}. Click to read.`}
                    onClick={() => onFate(f)}
                  >
                    <span className="pb-guild-name">{sheet.name}</span>
                    <span className="pb-fate-left">{progressOf(sheet)}</span>
                  </button>
                )}
                {favors > 0 ? (
                  <span className="es-favors" title="Rivals' agents, taken for the Imperial Demand or promised at a Summit">
                    {favors} favor{favors === 1 ? '' : 's'}
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
      </section>

      <section className="es-sec">
        <h3 className="es-head">
          Imperial Ships <em>{`${ships.left} of ${IMPERIAL_SHIPS} left`}</em>
        </h3>
        <p className="es-say">
          {`${outOfSupply(ships)}. A card that places Imperial ships places no more than are left.`}
          {ships.trophies > 0 ? ' Trophies come back once Warlord is scored, or the act ends.' : null}
        </p>
      </section>

      <section className="es-sec">
        <h3 className="es-head">
          Blight <em>{`${blight.left} of ${BLIGHT_PIECES} left`}</em>
        </h3>
        <p className="es-say">
          {`${outOfSupply(blight)}. With none left, the next one placed is taken from the player with the most Blight Trophies.`}
        </p>
      </section>

      <section className="es-sec">
        <h3 className="es-head">
          Imperial Policy <em>{POLICY_NAME[held.policy]}</em>
        </h3>
        <p className="es-say">
          {quorum
            ? `The ${policyCards(state)} card on top. When the Edicts resolve, the First Regent collects its Demand. Then the Regent with the most starports built may take its Action, and the Regent with the most cities built may change it. A tie skips either.`
            : `The ${policyCards(state)} card on top. When the Edicts resolve, the First Regent enforces it or changes it.`}
        </p>
        {quorum ? (
          <ul className="es-tally">
            {(['Starport', 'City'] as const).map((piece) => {
              const { regents, most } = quorumCount(state, piece)
              return (
                <li key={piece}>
                  <span>{piece === 'Starport' ? 'Starports built' : 'Cities built'}</span>
                  {regents.length === 0
                    ? 'no Regents'
                    : regents.map((r) => (
                        <b key={r.faction} className={r.faction === most ? 'most' : undefined} style={{ color: colorOf(r.faction) }}>
                          {playerName(r.faction)} {r.built}
                        </b>
                      ))}
                  {regents.length > 0 && most === undefined ? <em>nobody has the most</em> : null}
                </li>
              )
            })}
          </ul>
        ) : null}
        <div className="es-cards">
          {POLICIES.map((p) =>
            thumb(
              { art: policyArt(state, p), name: POLICY_NAME[p], kind: 'Edict' },
              p === held.policy ? ' on' : ' off',
              p === held.policy ? 'in force' : undefined,
            ),
          )}
          {twoPlayer
            ? thumb(
                {
                  art: empireArt(ENVOYS_ART),
                  name: 'Guild Envoys Depart',
                  kind: 'Edict',
                  note: 'In force at two players, and resolved before the Policy.',
                },
                ' on',
                'two players',
              )
            : null}
          {fateEdictsInForce(state).map((id) =>
            thumb(
              { art: fateCardArt(id)!, name: edictCards.find((e) => e.id === id)?.name ?? id, kind: 'Edict', note: EDICT_NOTE[id]?.(state) },
              ' on',
              'in force',
            ),
          )}
        </div>
      </section>

      <section className="es-sec">
        <h3 className="es-head">
          Imperial Trust <em>{trust.length === 0 ? 'empty' : `${trust.length} held`}</em>
        </h3>
        <p className="es-say">
          {held.firstRegent === undefined
            ? 'Held on the First Regent tile.'
            : `Held on the First Regent tile, and counted toward ${playerName(held.firstRegent)}'s ambitions.`}
        </p>
        {trust.length === 0 ? null : (
          <div className="es-trust">
            {kinds.map((r) => (
              <span key={r} className="il-res" title={r}>
                <img src={asset(`game-assets/icon/${r.toLowerCase()}.webp`)} alt={r} />×
                {trust.filter((t) => t === r).length}
              </span>
            ))}
          </div>
        )}
      </section>

      <section className="es-sec">
        <h3 className="es-head">Laws</h3>
        <p className="es-say">
          {added.length === 0
            ? 'Every regent plays under all three.'
            : 'Every regent plays under the first three. A fate brought in the rest, and each card says whom it binds.'}{' '}
          The title card says which side of them a player is on.
        </p>
        <div className="es-cards">
          {LAW_CARDS.map((l) => thumb({ art: empireArt(l.id), name: l.name, kind: 'Law' }))}
          {added.map((l) =>
            thumb({
              art: fateCardArt(l.id)!,
              name: l.name,
              kind: l.kind,
              ...(l.id === MARTIAL_LAW ? { note: martialLawNote(state) } : {}),
              ...(l.id === GUILD_SUPREMACY ? { note: guildSupremacyNote(state) } : {}),
              ...(l.id === EMPATHY_FOR_ALL ? { note: empathyNote(state) } : {}),
              ...(l.id === CEASEFIRES ? { note: ceasefiresNote(state) } : {}),
              ...(l.id === CLOSED_AND_OPEN_ECONOMY ? { note: economyNote(state) } : {}),
            }),
          )}
          {doctrine === undefined
            ? null
            : thumb({
                art: doctrineArt(doctrine),
                name: `Doctrine of ${doctrine}`,
                kind: 'Doctrine',
                note:
                  'The side that is up. Faithful cards are played on it, until ' +
                  `${edictInForce(state, SET_LAY_DOCTRINE) ? 'Set Lay Doctrine' : 'Set Doctrine'} turns it over.`,
              })}
          {thumb(titleCard('Regent'))}
          {thumb(titleCard('Outlaw'))}
        </div>
      </section>

      <section className="es-sec">
        <h3 className="es-head">
          Imperial Council <em>{decided ? 'Decided' : 'In Session'}</em>
        </h3>
        <p className="es-say">
          {decided
            ? 'Closed to agents: it cannot be influenced or secured.'
            : 'May be influenced and secured. Whoever secures it decides for the Crises or the Edicts when the round ends.'}
        </p>
        <div className="es-cards">
          {thumb(
            { art: empireArt(COUNCIL_ART.session), name: 'In Session', kind: 'Imperial Council' },
            decided ? ' off' : ' on',
            decided ? undefined : 'showing',
          )}
          {thumb(
            { art: empireArt(COUNCIL_ART.decided), name: 'Decided', kind: 'Imperial Council' },
            decided ? ' on' : ' off',
            decided ? 'showing' : undefined,
          )}
        </div>
      </section>

      <section className="es-sec">
        <h3 className="es-head">Last event</h3>
        <p className="es-say">
          {roll === undefined
            ? 'The event dice have not been rolled yet.'
            : `Chapter ${roll.chapter}, round ${roll.round}: ${roll.roller} rolled ` +
              `${roll.outcome === 'crises' ? 'Crises' : 'Edicts'}, with cluster ${roll.cluster} ` +
              `and the ${roll.symbol} on the dice.`}
        </p>
      </section>
    </div>
  )
}

export function EmpireSheet({ state, onClose }: { state: GameState; onClose: () => void }): JSX.Element {
  const drag = useModalDrag()
  const [reading, setReading] = useState<ArtCard | null>(null)
  const [fate, setFate] = useState<FactionId | null>(null)
  const sheet = fate === null ? undefined : fateSheet(state, fate)
  const layered = reading !== null || sheet !== undefined

  // Escape closes the sheet, unless a card is open over it: then the card's own handler has it.
  useEffect(() => {
    if (layered) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [layered, onClose])

  /*
   * The card readers are siblings of the sheet, not children of its backdrop. A portal moves the
   * markup and not the event path: a click on a reader's own backdrop would still bubble to this
   * one through the component tree, and closing a card would close the sheet under it.
   */
  return (
    <>
      {createPortal(
        <div
          className={`da-backdrop${drag.dragged ? ' aside' : ''}`}
          onClick={onClose}
          role="presentation"
        >
          <div
            ref={drag.ref}
            className="da-modal es-modal"
            style={drag.style}
            role="dialog"
            aria-label="The Empire"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="da-head" {...drag.handle}>
              <span className="da-title">The Empire</span>
              <button className="da-ghost" onClick={onClose}>
                Close
              </button>
            </div>
            <EmpireSheetBody state={state} onArt={setReading} onFate={setFate} />
          </div>
        </div>,
        document.body,
      )}
      {reading !== null ? <ArtZoom card={reading} onClose={() => setReading(null)} /> : null}
      {sheet !== undefined ? (
        <FateReader fate={sheet.fate} sheet={sheet} onClose={() => setFate(null)} />
      ) : null}
    </>
  )
}
