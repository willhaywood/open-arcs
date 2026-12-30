/**
 * A fate, read: its Fate card, both sides of its objective card and the cards its setup gives.
 *
 * A fate is several cards and one number. The cards are printed rules, so they are shown as the
 * cards, one at a time at a size that can be read, chosen from a list beside them. The number is
 * the objective marker: the space of the Power track it stands on, which is all that says how
 * far a player is from completing their objective.
 *
 * Opened from a player's board, from the Empire sheet and from the start screen. On the start
 * screen there is no game yet, so there is no `sheet`: the reader shows the cards and no progress.
 * Also opened for Act II, from the choice of a fate for it, from the end of Act I and from a board in
 * Act II. There a fate built for Act II is read in full, as an Act I fate is at Act I. An Act I fate
 * kept turns to its Act II objective card, with what it still has from Act I below its Act II
 * cards. Act III is read the same way, and a fate kept for it has two grand ambitions there in place
 * of a marker: each with whether it is fulfilled as the table stands, and what the chapter pays. A
 * fate not built for the act is read by its Fate card and its objective card for that act alone.
 */

import {
  ACT_NAME,
  BREAKING_WORLDS,
  CALL_FOR_ARMISTICE,
  CLOSED_AND_OPEN_ECONOMY,
  CLUES_TO_THE_PORTAL,
  DOCTRINAL_FAITH,
  ECONOMY,
  FATE,
  FATE_ACTS,
  GRAND_POWER,
  MARTIAL_LAW,
  MEMBER_TITLES,
  UNCOVERING_CLUES,
  actDrawnFor,
  fateInfo,
  isBuilt,
} from '@arcs/campaign'
import type { Act, FateActInfo, FateId } from '@arcs/campaign'
import { SPREADING_THE_FAITH, courtCard, parseCardId } from '@arcs/engine'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'

import { asset } from '../assets.js'
import { doctrineArt, faithfulArt, fateArt, fateCardArt } from '../campaign-art.js'
import { FINAL_OBJECTIVE_WINS, GRAND_AMBITIONS_PAY, earlierActs, grandForMarker, grandPays, progressOf, stackLine } from '../fates.js'
import type { FateSheet } from '../fates.js'
import { named, playerName } from '../names.js'
import { colorOf } from '../theme.js'
import { GrandMark } from './ChapterInterlude.js'

interface Face {
  readonly key: string
  readonly label: string
  readonly art: string
  /** Where one of the fate's cards is now, in a game. */
  readonly note: string | undefined
}

/** The abilities of an act that are scrapped before the next. */
const SPENT_ABILITIES: readonly string[] = [SPREADING_THE_FAITH, UNCOVERING_CLUES, CLUES_TO_THE_PORTAL]

/** The act a fate is read for, asked for `act`: none before the one it is drawn for. */
function actReadFor(fate: FateId, act: Act): Act {
  const drawn = actDrawnFor(fate)
  return act < drawn ? drawn : act
}

/**
 * Whether a fate is read in full for `act`: its objective by name, and the cards its setup gives. It
 * must be built for that act.
 */
export function readInFull(fate: FateId, act: Act = 1): boolean {
  return isBuilt(fate, actReadFor(fate, act))
}

/**
 * Everything of a fate there is to read, the objective first: it is what a player comes back to.
 * For a fate not read in full, the two sides of its objective card for the act and its Fate card.
 */
export function fateFaces(fate: FateId, sheet?: FateSheet | undefined, act: Act = sheet?.act ?? 1): Face[] {
  const art = fateArt(fate, act)
  const own: Face[] = [
    { key: 'objective', label: 'Objective', art: art.objective, note: undefined },
    { key: 'fate', label: 'Fate card', art: art.card, note: undefined },
    { key: 'setup', label: 'Setup', art: art.setup, note: undefined },
  ]
  if (!readInFull(fate, act)) return own
  const faces = [...own, ...cardFaces(fate, fateInfo(fate, act), sheet)]
  if (actReadFor(fate, act) === actDrawnFor(fate)) return faces
  // A kept fate completed the objective of each act before: what those acts gave it, less the cards
  // sent into the Court, and with its edicts in the rules booklet for good. An ability of its own
  // that Act II makes a law gives way to the law: the Partisan's Partisan Seizing. And the
  // Believer's Spreading the Faith is scrapped as Act I ends, the Pathfinder's two search cards as
  // the Portal is found or Act II ends, and the Founder's Call for Armistice at the setup of
  // Act III. A law or an edict that comes only with an objective failed never came.
  const earlier = earlierActs(fate, actReadFor(fate, act))
  const laws = [fateInfo(fate, act), ...earlier].flatMap((info) => info.laws ?? [])
  const kept = earlier.map(({ toCourt: _sent, laws: before, edicts, abilities, ...rest }) => ({
    ...rest,
    laws: (before ?? []).filter((l) => l.failed !== true),
    abilities: (abilities ?? []).filter((a) => !SPENT_ABILITIES.includes(a.id) && !laws.some((l) => l.name === a.name)),
    edicts: (edicts ?? []).filter((e) => e.failed !== true && e.id !== CALL_FOR_ARMISTICE).map(({ id, name }) => ({ id, name })),
  }))
  return [...faces, ...kept.flatMap((info) => cardFaces(fate, info, sheet))]
}

/** The cards a fate has in one act, past its Fate card and its objective card. */
function cardFaces(fate: FateId, info: FateActInfo, sheet: FateSheet | undefined): Face[] {
  return [
    // A fate's cards are numbered within its set and drawn from its folder, in a game or before one.
    ...info.cards.map((id) => ({
      key: id,
      label: courtCard(id).name,
      art: fateCardArt(id)!,
      note: sheet?.cards.find((c) => c.id === id)?.where,
    })),
    // Its own abilities, which the fate holds and nothing takes.
    ...(info.abilities ?? []).map((ability) => ({
      key: ability.id,
      label: ability.name,
      art: fateCardArt(ability.id)!,
      note: [
        ability.held === undefined ? `the ${FATE[fate].name}'s own ability` : `held by ${ability.held}`,
        // The pieces on Breaking Worlds, which are out of play.
        ...(ability.id !== BREAKING_WORLDS || sheet?.broken === undefined || sheet.broken.length === 0
          ? []
          : [`On it: ${sheet.broken.join(', ')}`]),
      ].join('. ') as string | undefined,
    })),
    // The laws it brings into force, at its setup or from its Resolution. They bind every player,
    // but for Martial Law, which binds the Regents it names.
    ...(info.laws ?? []).map((law) => ({
      key: law.id,
      label: law.name,
      art: fateCardArt(law.id)!,
      note: `a law in force for ${law.id === MARTIAL_LAW ? 'the Regents it binds' : 'every player'}${law.when === undefined ? '' : ` ${law.when}`}` as string | undefined,
    })),
    // The kept Believer's Doctrine card, which that law reads: the side that is up. Before Act II's
    // setup it has none, and either may come.
    ...(info.laws?.some((law) => law.id === DOCTRINAL_FAITH) !== true
      ? []
      : [
          {
            key: 'doctrine',
            label: 'Doctrine',
            art: doctrineArt(sheet?.doctrine ?? 'Zeal'),
            note: (sheet?.doctrine === undefined
              ? 'Zeal if the Believer has the initiative at the setup, and Wisdom if not'
              : `${sheet.doctrine}, until Set Doctrine turns it over`) as string | undefined,
          },
        ]),
    // And the kept Magnate's Economy card, the side that is up. Before Act III's setup, either may
    // be.
    ...(info.laws?.some((law) => law.id === CLOSED_AND_OPEN_ECONOMY) !== true
      ? []
      : [
          {
            key: 'economy',
            label: 'Economy',
            art: fateCardArt(ECONOMY[sheet?.economy ?? 'closed'].id)!,
            note: (sheet?.economy === undefined
              ? 'Closed while the Magnate is a Regent, and Open while an Outlaw'
              : `${ECONOMY[sheet.economy].name}, as the Magnate is ${sheet.economy === 'closed' ? 'a Regent' : 'an Outlaw'}`) as
              | string
              | undefined,
          },
        ]),
    // The titles one of its laws gives: the Warden's six Lords, each held with its cluster's Seat,
    // and the kept Founder's two, of which a player may lose the Member's.
    ...(info.titles ?? []).map((title) => {
      const members = title.id === MEMBER_TITLES[0] ? sheet?.members : undefined
      const held = members === undefined ? title.held : `by ${members.length === 0 ? 'nobody now' : members.join(', ')}`
      return { key: title.id, label: title.name, art: fateCardArt(title.id)!, note: `held ${held}` as string | undefined }
    }),
    // The Believer's Faithful stack, by its top card: the next one Spreading the Faith's Teach
    // attaches. Before a game it is all nine, the 9 on top; once empty there is nothing to show.
    ...(info.abilities?.some((ability) => ability.id === SPREADING_THE_FAITH) !== true || sheet?.stack?.length === 0
      ? []
      : [
          {
            key: 'stack',
            label: 'Faithful stack',
            art: faithfulArt(sheet?.stack === undefined ? 9 : parseCardId(sheet.stack[0]!).strength),
            note: (sheet?.stack === undefined ? '9 Faithful cards, the 9 on top' : stackLine(sheet.stack)) as
              | string
              | undefined,
          },
        ]),
    // The edicts it adds to the rules booklet, which resolve with the others.
    ...(info.edicts ?? []).map((edict) => ({
      key: edict.id,
      label: edict.name,
      art: fateCardArt(edict.id)!,
      note: ['an edict in the rules booklet', edict.until === undefined ? undefined : `until ${edict.until}`, edict.when]
        .filter((part) => part !== undefined)
        .join(' ') as string | undefined,
    })),
    // The cards it adds to the Summit's rules: the kept Advocate's Guild Negotiations, and the kept
    // Caretaker's Knowledge Set Free.
    ...(info.summits ?? []).map((card) => ({
      key: card.id,
      label: card.name,
      art: fateCardArt(card.id)!,
      note: 'a rule of the Summit, for every player' as string | undefined,
    })),
    // The cards of its set that any player may come to have: the kept Magnate's Monopolies.
    ...(info.shared ?? []).map((card) => {
      const holder = sheet?.monopolies?.[card.id]
      return {
        key: card.id,
        label: card.name,
        art: fateCardArt(card.id)!,
        note: (holder === undefined
          ? 'for whoever has more than half of its resource in play, as the Edicts resolve'
          : holder === 'scrapped'
            ? 'scrapped, out of the game'
            : `held by ${holder}`) as string | undefined,
      }
    }),
    // The cards it gains in play, not at its setup.
    ...(info.gained ?? []).map((card) => ({
      key: card.id,
      label: card.name,
      art: fateCardArt(card.id)!,
      note: `gained ${card.when}` as string | undefined,
    })),
    // The cards it sends into the Court in play.
    ...(info.toCourt ?? []).map((card) => ({
      key: card.id,
      label: card.name,
      art: fateCardArt(card.id)!,
      note: `into the Court ${card.when}` as string | undefined,
    })),
  ]
}

/**
 * The two grand ambitions of a fate kept into Act III, and the chart of what they pay. In a game,
 * each has a mark for whether it is fulfilled as the table stands, and why, and Portal Seekers adds
 * its own for its holder. None for a "C" fate without that card.
 */
function GrandRows({ fate, sheet }: { fate: FateId; sheet: FateSheet | undefined }): JSX.Element | null {
  const now = sheet?.grand
  const asked = (now?.tests ?? FATE_ACTS[fate][3]?.grandAmbitions ?? []).map(({ asks }) => asks)
  if (asked.length === 0) return null
  const last = now?.last
  return (
    <>
      <ul className="fate-grand">
        {asked.map((asks, i) => {
          const test = now?.tests[i]
          return (
            <li key={asks}>
              {test === undefined ? <b className="grand-mark">•</b> : <GrandMark met={test.met} />}
              <span>
                {asks}
                {test === undefined ? null : <em>Now: {named(test.why)}</em>}
              </span>
            </li>
          )
        })}
      </ul>
      <img
        className="fate-grand-chart"
        src={asset(`game-assets/grand-ambitions-${now?.chapter ?? 1}.webp`)}
        alt={`Grand ambitions chart, one fulfilled and both, by chapter: ${Object.values(GRAND_POWER).map((p) => p.join('/')).join(', ')}`}
      />
      <span className="fate-now">
        {now === undefined ? null : `${grandPays(now)}. `}
        {GRAND_AMBITIONS_PAY}
        {last === undefined ? null : ` The last chapter paid ${last}.`}
      </span>
    </>
  )
}

/** The reader's contents, apart from the layer it floats in, so they can be drawn without a browser. */
export function FateReaderBody({
  fate,
  sheet,
  act = sheet?.act ?? 1,
  face,
  onFace,
  onClose,
}: {
  fate: FateId
  sheet?: FateSheet | undefined
  /** The act it is read for: 2 shows the fate's Act II cards. In a game, the sheet's. */
  act?: Act
  face: string
  onFace: (key: string) => void
  onClose: () => void
}): JSX.Element {
  const info = FATE[fate]
  const full = readInFull(fate, act)
  const readFor = actReadFor(fate, act)
  const faces = fateFaces(fate, sheet, act)
  const shown = faces.find((f) => f.key === face) ?? faces[0]!
  return (
    <div className="court-modal-inner fate-reader" onClick={(e) => e.stopPropagation()}>
      <span className="cm-frame" aria-hidden="true" />
      <img className="court-modal-art" src={shown.art} alt={`${info.name}: ${shown.label}`} />
      <div className="court-modal-side fate-side">
        <div className="cm-name">{info.name}</div>
        <div className="cm-kind">
          {sheet === undefined ? (
            readFor === 1 ? 'Fate' : `Fate for Act ${ACT_NAME[readFor]}`
          ) : (
            <span style={{ color: colorOf(sheet.faction) }}>{playerName(sheet.faction)}&rsquo;s fate</span>
          )}
        </div>

        <div className="fate-objective">
          <span className="fate-objective-name">
            {full
              ? fateInfo(fate, act).objective
              : `Its Act ${ACT_NAME[readFor]} is not built yet: its rules are on the cards`}
          </span>
          {full && readFor === 3 ? <GrandRows fate={fate} sheet={sheet} /> : null}
          {sheet === undefined || grandForMarker(sheet) !== undefined ? null : (
            <span className={`fate-progress${sheet.left === 0 ? ' done' : ''}`}>
              <img src={asset('game-assets/icon/objective.webp')} alt="Objective marker" />
              <b>{progressOf(sheet)}</b>
              {sheet.left === 0 || sheet.start === undefined ? null : <em>from {sheet.start}</em>}
            </span>
          )}
          {sheet?.standing === undefined ? null : (
            <span className="fate-standing">{sheet.standing}</span>
          )}
          {sheet?.now === undefined ? null : <span className="fate-now">{sheet.now}</span>}
        </div>

        <div className="cm-agents-head">Read</div>
        <div className="fate-faces">
          {faces.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`fate-face${f.key === shown.key ? ' on' : ''}`}
              aria-pressed={f.key === shown.key}
              onClick={() => onFace(f.key)}
            >
              <span>{f.label}</span>
              {f.note !== undefined ? <em>{named(f.note)}</em> : null}
            </button>
          ))}
        </div>

        {/* A fate kept into Act III has no marker there: its card is two grand ambitions. */}
        {readFor === 3 && actDrawnFor(fate) !== 3 ? null : (
          <div className="cm-note">
            The objective marker moves down the Power track as the objective card says.{' '}
            {readFor === 3 ? FINAL_OBJECTIVE_WINS : 'At 0 the objective is complete.'}
          </div>
        )}
        <button className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  )
}

export function FateReader({
  fate,
  sheet,
  act = sheet?.act ?? 1,
  first = 'objective',
  onClose,
}: {
  fate: FateId
  sheet?: FateSheet | undefined
  /** The act it is read for: 2 shows the fate's Act II cards. In a game, the sheet's. */
  act?: Act
  /**
   * The face it opens on. A board's portrait is cropped from the Fate card and opens on that, and
   * Clues to the Portal and a Lord title on a board open on their own cards, by their ids.
   */
  first?: string
  onClose: () => void
}): JSX.Element {
  const [face, setFace] = useState<string>(first)

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return createPortal(
    <div className="court-modal" onClick={onClose} role="presentation">
      <FateReaderBody fate={fate} sheet={sheet} act={act} face={face} onFace={setFace} onClose={onClose} />
    </div>,
    document.body,
  )
}
